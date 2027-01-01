// The player displays overlapping strips. Keep compressed images for the strip
// and reuse decoded images while they fit the device's memory budget.
const decodeImage = async frame => {
  const url = frame.blob ? URL.createObjectURL(frame.blob) : undefined;
  try {
    const image = new Image();
    image.src = url || `data:${frame.mimeType || 'image/jpeg'};base64,${frame.base64}`;
    await image.decode();
    return image;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
};

const createPlayerFrameCache = (runtime, decode = decodeImage) => {
  const frames = new Map();
  const images = new Map();
  let budget = 32 * 1024 * 1024;
  let generation = 0;
  let sequence = 0;
  let source;
  let previousCenter;
  let pending;
  let running = false;
  let prefetch;
  let underPressure = false;

  const trim = (cache, limit) => {
    let bytes = 0;
    cache.forEach(entry => { bytes += entry.bytes; });
    while (bytes > limit || cache.size > 48) {
      const oldest = cache.keys().next().value;
      bytes -= cache.get(oldest).bytes;
      cache.delete(oldest);
    }
  };

  const clear = () => {
    generation += 1;
    sequence += 1;
    clearTimeout(prefetch);
    if (pending) pending.resolve([]);
    pending = undefined;
    previousCenter = undefined;
    frames.clear();
    images.clear();
  };

  const capture = async (job, numbers) => {
    const batch = await runtime.readMediaFrames(job.fileId, numbers, job.options);
    if (job.generation !== generation) return [];
    return batch.filter(frame => frame && (frame.blob || frame.base64)).map(frame => {
      const number = frame.requestedFrameNumber;
      const bytes = frame.blob ? frame.blob.size : frame.base64.length * 2;
      frames.set(number, { frame, bytes });
      return frame;
    });
  };

  const render = async job => {
    const { numbers, center, direction, count, id } = job;
    const available = new Map();
    const missing = numbers.filter(number => {
      const entry = frames.get(number);
      if (!entry) return true;
      frames.delete(number);
      frames.set(number, entry);
      available.set(number, entry.frame);
      return false;
    });
    missing.sort((left, right) => Math.abs(left - center) - Math.abs(right - center));
    const loadNext = async () => {
      if (id !== sequence || !missing.length) return;
      const batch = await capture(job, missing.splice(0, 6));
      batch.forEach(frame => available.set(frame.requestedFrameNumber, frame));
      trim(frames, budget / 4);
      await loadNext();
    };
    await loadNext();
    if (id !== sequence) return [];
    const result = await Promise.all(Array.from(available.values(), async frame => {
      const number = frame.requestedFrameNumber;
      const cached = images.get(number);
      const image = cached ? cached.image : await decode(frame).catch(() => undefined);
      if (!image || job.generation !== generation) return undefined;
      images.delete(number);
      images.set(number, { image, bytes: image.naturalWidth * image.naturalHeight * 4 });
      trim(images, budget);
      return { requestedFrameNumber: number, image };
    }));
    if (direction && id === sequence && !underPressure) {
      const edge = direction > 0 ? numbers[numbers.length - 1] : numbers[0];
      const ahead = [edge + direction, edge + 2 * direction]
        .filter(number => number >= 0 && number < count && !frames.has(number));
      if (ahead.length) {
        prefetch = setTimeout(() => {
          if (id !== sequence) return;
          capture(job, ahead).then(() => trim(frames, budget / 4)).catch(() => undefined);
        }, 80);
      }
    }
    return result.filter(Boolean);
  };

  const drain = async () => {
    if (running || !pending) return;
    running = true;
    const job = pending;
    pending = undefined;
    try {
      job.resolve(await render(job));
    } catch (error) {
      job.reject(error);
    } finally {
      running = false;
      if (pending) drain();
    }
  };

  return {
    clear,
    setBudget(megabytes, pressure = false) {
      underPressure = pressure;
      budget = megabytes * 1024 * 1024;
      if (pressure) {
        clearTimeout(prefetch);
        images.clear();
        frames.clear();
      }
      trim(images, budget);
      trim(frames, budget / 4);
    },
    read(file, numbers, center, options) {
      const key = JSON.stringify([file.id, file.path, file.frameCount, file.lastModified, options]);
      if (source !== key) {
        clear();
        source = key;
      }
      clearTimeout(prefetch);
      const step = center - previousCenter;
      previousCenter = center;
      const direction = Math.abs(step) === 1 ? step : 0;
      sequence += 1;
      if (pending) pending.resolve([]);
      return new Promise((resolve, reject) => {
        pending = {
          id: sequence, generation, fileId: file.id, count: file.frameCount, numbers,
          center, options: { ...options, delivery: 'resource', preview: true }, direction, resolve, reject,
        };
        drain();
      });
    },
  };
};

export default createPlayerFrameCache;
