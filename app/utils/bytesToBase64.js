/**
 * Convert browser binary data to base64 without relying on Node's Buffer global.
 * Work in bounded chunks so large 4K MoviePrint canvases do not overflow the
 * argument stack in String.fromCharCode.
 */
export const bytesToBase64 = input => {
  if (input === undefined || input === null) {
    throw new TypeError('Binary image data is required.');
  }

  const bytes = input instanceof Uint8Array
    ? input
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : ArrayBuffer.isView(input)
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : Uint8Array.from(input);

  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, chunk);
  }

  if (typeof btoa !== 'function') {
    throw new Error('This runtime does not provide base64 encoding.');
  }
  return btoa(binary);
};
