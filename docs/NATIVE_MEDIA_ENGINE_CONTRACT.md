# Native MediaEngine contract

**Status:** Partial native implementation; feature parity and frame-by-frame parity are not yet verified  
**Target:** `macos-native-arm64`  
**Purpose:** Replace the OpenCV worker and its direct UI dependencies without changing MoviePrint's visible features, saved data or interaction behaviour.

This contract is derived from the current `worker_opencv.js`, `utilsForOpencv.js`, `VideoPlayer.js`, `Scrub.js`, `App.js` and database worker. It distinguishes implemented native services from remaining work. A matching API or successful build does not by itself establish identical decoded frames, scene boundaries, colours or timing.


## Current migration status

Implemented behind the Swift/WebKit bridge:

- AVFoundation media sessions, metadata, frame capture and transformed frame batches.
- Native fade-in/fade-out analysis.
- Native mean-average and histogram scene-frame analysis, using a sequential AVAssetReader.
- Per-frame scan metrics persisted to the original `frameScan_<fileId>` SQLite tables.
- Progress, cancellation and completion events consumed by the existing React scene-detection flow.
- Native SQLite operations for existing Redux and scan/face table schemas.
- The existing face-api.js detector runs against AVFoundation JPEG frames, persists the legacy age/gender/box/128-value descriptor records, and uses the existing face-occurrence matcher through the native database bridge.
- Native source replacement validates a new source movie before updating the saved file path; transform edits and replacement refresh the existing frame cache.
- Native PNG/JPEG MoviePrint export uses the existing React canvas layout, AVFoundation frame capture for individual thumbnails, and the Swift file writer.
- Existing React video player and scrubber can mount without an OpenCV capture object.

Still pending or not yet verified:

- Compare the native decoder and detector against the original OpenCV worker on a representative set of real videos, including variable frame rate, rotated media, unusual codecs and unreadable frames.
- Match the original OpenCV HSV conversion and histogram calculations within an agreed tolerance. The current native detector has contract tests but no golden-frame comparison against OpenCV output.
- Verify live scene-preview ordering and timing against the original worker on long videos. The native scan now emits batches through the existing React scene-queue event, but this still needs runtime comparison.
- Verify that the packaged face-api.js model manifests and shards load from the native WKWebView, and compare face detections, age/gender values and descriptors against the Electron implementation on representative footage. The code path is integrated, but runtime parity is not yet demonstrated.
- Remove remaining renderer and worker dependencies on Electron IPC, Node filesystem APIs, OpenCV, better-sqlite3 and legacy worker windows only after their replacements are integrated and verified.
- Validate native PNG/JPEG export, individual-frame exports, batch completion and embedded PNG metadata round-trips. The PDF/print workflow is still not migrated.

## Non-negotiable compatibility rules

1. Preserve frame indices, timestamp/seek behaviour, metadata fields and the current `useRatio` fallback.
2. Preserve the order of transforms: rotate first, then crop; apply resize and optional aspect-ratio sizing at the same stage as the original operation.
3. Preserve the existing shot-detection algorithms and method identifiers. Do not silently substitute AVFoundation scene detection, Vision, or a different threshold algorithm.
4. Preserve empty-frame behaviour, including the bounded search for a nearby decodable frame and the empty cache record when no usable frame is found.
5. Preserve every frame ID, thumbnail ID, file ID, sheet ID and scene ID used by Redux, SQLite and IndexedDB.
6. Preserve event order, progress and cancellation semantics. A completed progress indicator must mean the same work has completed as in the old application.
7. Keep all video analysis local to the Mac. No upload or cloud processing service is introduced.
8. Keep the Electron implementation available until the native engine passes the media, cache, database and UI regression suites.

## Current worker boundary

The OpenCV worker accepts the following messages:

| Existing operation | Inputs | Required result |
|---|---|---|
| `send-get-file-details` | `fileId, filePath, posterFrameId, onlyReplace, onlyImport` | Frame count, width, height, FPS and FOURCC codec, followed by poster-frame capture. |
| `send-get-poster-frame` | `fileId, filePath, posterFrameId, onlyReplace, onlyImport` | Midpoint poster frame, its actual decoded frame index and `useRatio` fallback flag. |
| `send-get-in-and-outpoint` | `fileId, filePath, useRatio, detectInOutPoint` | Existing fade-in/fade-out frame indices, or full-range endpoints when detection is disabled. |
| `send-get-file-scan` | `fileId, filePath, useRatio, threshold, sheetId, transformObject, shotDetectionMethod` | Scene ranges, per-frame detection metrics, progress, and a completion/cancellation result. |
| `send-get-faces` | File/sheet IDs, source path, requested frame numbers, `useRatio`, cache size, transform, confidence/size/uniqueness thresholds, sort method and update flag | Face detections for the requested frames with the existing stored face schema. |
| `send-get-thumbs` | File/sheet IDs, thumb/frame IDs, requested frame numbers, `useRatio`, output size and transform | Encoded frame images, actual frame numbers, representative colour values and completion event. |
| `recapture-frames` | File list, sheet map, cache frame size, optional file ID and `onlyReplace` | Rebuild selected/all thumbnail cache entries and the midpoint poster frame. |
| `cancelFileScan` | No arguments | Stop the active scan and report cancellation; do not report success. |
| `clear-sceneQueue` / `get-some-scenes-from-sceneQueue` | Requested batch size | Clear or return the next ordered scene batch. |
| `get-some-images-from-imageQueue` | Requested batch size | Return the next ordered group of encoded frame images to the database worker. |

The old worker also owns direct video decoding for the player and scrubber. These are first-class MediaEngine functions, not optional UI conveniences.

## Required native service API

Expose a versioned set of asynchronous bridge operations. Exact Swift type names may evolve, but the semantic operations and returned data must remain stable.

### Source inspection and decoding

- `media.probe(fileId, filePath)`: return `frameCount`, `width`, `height`, `fps`, `fourCC`, duration and any additional metadata already stored/displayed by MoviePrint.
- `media.createSession(fileId, filePath)`: create an owned decoder session with a stable opaque session ID.
- `media.closeSession(sessionId)`: release decoder resources when the active file changes or the host closes.
- `media.readFrame(sessionId, frameNumber, useRatio, transformObject, outputSize)`: decode the requested frame and return the actual frame number plus renderable pixel data.
- `media.readPosterFrame(fileId, filePath, posterFrameId, onlyReplace, onlyImport)`: decode the midpoint frame, encode the same JPEG cache representation, and preserve the original frame-index / `useRatio` reporting.
- `media.getFileInfo(filePath)`: size and modification time for missing-file detection and file replacement.

The session must support repeated scrubbing and sequential frame requests without reopening the movie for every pointer movement. The native implementation must define bounded decoder/session ownership and release resources deterministically.

### Thumbnail cache and recapture

- `media.captureThumbs(request)`: capture a supplied list of frame IDs, thumbnail IDs and frame numbers.
- `media.recapture(request)`: preserve the all-files, one-file and `onlyReplace` modes.
- Maintain the existing format selection (JPG/PNG), JPEG quality, cache size, crop/rotation transform, aspect-ratio option and empty-frame rules.
- Return the actual decoded frame number and colour array for each thumbnail, in the same order used by the current Redux action.
- Persist bytes through the existing cache boundary until the IndexedDB and SQLite migration has been tested. Do not invent new cache IDs or discard existing frames.
- Preserve the database worker's current insertion/update distinction: a replacement updates an existing frame record, while a new frame adds a record. Maintain the `frameId, fileId, frameNumber, imageBytes` relationship.

### Shot detection and scene queue

Keep the existing identifiers:

- `meanAverage`
- `histogram`

The current implementation uses these exact algorithms:

**Mean average:** transform the frame, resize to a maximum dimension of 240, convert BGR to HSV, calculate the HSV mean, compare the current S-channel mean against the previous frame using absolute difference, and mark a cut when the difference reaches the configured threshold. The original source comment says V-channel, but the code reads `frameMean.y`; for OpenCV's HSV scalar that is the saturation channel. The native port follows the executed code rather than that outdated comment. The scene colour value is derived from the HSV mean using the existing HSV-to-RGB conversion.

**Histogram:** resize to maximum dimension 240, convert BGR to HSV, calculate a 32-bin histogram for each of the three channels, normalize it, then compare adjacent frames with OpenCV `HISTCMP_CHISQR_ALT`. Apply the existing threshold. The native service uses the same three-channel, 32-bin layout and alternative chi-square formula; exact OpenCV pixel/rounding parity still needs fixture testing.

Additional current rules:
- Minimum accepted scene length is 15 frames.
- Scene entries are `{ fileId, sheetId, start, length, colorArray }`.
- Detection metrics are stored per frame with `fileId, frameNumber, differenceValue, meanColor`.
- Emit the clear-scenes event before scanning begins.
- Maintain scene queue ordering and incremental batch delivery; the current UI pulls batches during processing.
- On completion, persist frame metrics, return the scan-completed event, then complete progress. On cancellation, do not persist a falsely completed scan or leave the UI in a permanently running state.

### Fade In / Out detection

Preserve the current detector rather than replacing it with a different video-analysis algorithm:
- Search length: 300 frames at each end.
- Threshold: 20.
- Inspect the first and last ranges, resize each decoded frame to one quarter size, convert to HSV and use the V-channel mean.
- Keep the existing threshold-crossing and highest-mean fallback logic and its frame-index conventions.
- When disabled, return frame 0 and the final frame index.

### Face analysis

The existing pipeline is not only face boxes. It loads SSD MobileNet, 68-point landmarks, age/gender and face-recognition models. It stores:
- `frameNumber`, `faceCount`, and optionally `largestSize`;
- per face: confidence `score` in percent, height `size` in percent, normalized `box` coordinates, `gender`, rounded `age`, unique `faceId`, and the numeric `faceDescriptor` vector.

Current defaults are size threshold 10%, confidence threshold 70%, and face uniqueness threshold 0.6. Scanned frame images are capped at 720px for analysis after the configured transform. Face grouping queries the stored descriptors and must preserve face IDs, groups, parent sheets and sorting behaviour.

A Vision/Core ML implementation is acceptable only after it demonstrates comparable output quality and converts its outputs into the same persisted schema. Age/gender and face descriptors/grouping are explicit feature-parity requirements; they cannot be dropped or silently approximated.

## Existing event contracts to preserve

The Swift bridge already supports request/reply and named event delivery. During migration, emit the legacy application event names and positional argument order so the React screen can change incrementally.

| Event name | Existing argument contract / consumer effect |
|---|---|
| `receive-get-file-details` | `fileId, filePath, posterFrameId, frameCount, width, height, fps, fourCC, onlyReplace, onlyImport`; updates file metadata and triggers poster capture. |
| `receive-get-poster-frame` | `fileId, filePath, posterFrameId, frameNumber, useRatio, onlyReplace, onlyImport`; updates `useRatio` and may start fade detection. |
| `receive-get-in-and-outpoint` | `fileId, fadeInPoint, fadeOutPoint`; updates stored In/Out points and import queue state. |
| `clearScenes` | `fileId, sheetId`; clears the active scene list before a new scan. |
| `received-get-file-scan` | `fileId, filePath, useRatio, sheetId`; ends scanning and continues scene-sheet setup. |
| `receive-some-scenes-from-sceneQueue` | One array of scene objects in the established queue order. |
| `update-frameNumber-and-colorArray` | One array containing `fileId, sheetId, thumbId, frameNumber, colorArray` per captured thumbnail. |
| `finished-getting-thumbs` | `fileId, sheetId`; tells batch export that thumbnails are ready. |
| `finished-getting-faces` | `fileId, sheetId, detectionArray, faceSortMethod, updateSheet`; stores/updates face sheet data. |
| `progress` | `fileId, percentage`; update the existing progress UI. |
| `progressMessage` | `status, message, duration, toastId, shouldMessageUpdate, additionalProperties`; retain current toast behaviour. |
| `failed-to-open-file` | `fileId`; removes the failed imported/replaced movie from the pending load flow. |

The legacy Electron database worker additionally mediates `send-base64-frame`, `update-base64-frame`, `receive-some-images-from-imageQueue`, `send-arrayOfObjectUrls` and `receive-find-face`. The native face lookup now reads persisted face records through the runtime adapter, applies the shared face-occurrence matcher and emits the same `receive-find-face` event. Remaining image-cache and object-URL responsibilities still need to be mapped and verified.

## Image and transform compatibility

The existing transform model includes:
- `rotationFlag`: 0 = 90° clockwise, 1 = 180°, 2 = 90° counter-clockwise, 3 = no rotation.
- `cropTop`, `cropBottom`, `cropLeft`, `cropRight` in the post-rotation coordinate system.
- `aspectRatioInv` for optional aspect-ratio sizing.
- `useRatio` controls the decoder's position fallback when exact frame seeking does not land on the requested frame.

The engine must match how crop geometry is calculated from rotated video dimensions. Output-size handling is not interchangeable between preview, face analysis, thumbnail cache and exported MoviePrint images; each caller's current maximum size and encoding choice must remain explicit.

## Performance, concurrency and cancellation

- Use serial ownership for each decoder session; never concurrently seek/read the same decoder instance from multiple tasks.
- Permit independent files to be processed concurrently only with bounded resource use.
- Make thumbnail and scene queue ordering deterministic. The current worker uses incremental queues so a long scan can display progress and scenes before every frame has been processed.
- Cancellation must interrupt loops and release decoder handles, queued image data and temporary files.
- Keep large image buffers out of repeated JSON serialization where possible. If the bridge initially transfers base64 data, benchmark it with large source files and consider a native-managed frame/cache API before relying on it for full-resolution workloads.
- Report progress at compatible points and only emit completion after cache writes / metadata persistence required by the UI has succeeded.

## Required regression fixtures and acceptance

Before enabling the native engine by default, collect a set of licensed/test videos and old database copies covering:
1. Constant-frame-rate and variable-frame-rate media.
2. Different codecs/containers, unusual frame rates, portrait/rotated sources, and long files.
3. Empty/corrupt frames, damaged media and failed decoder-open cases.
4. Videos with a fade at the start/end, no fade, and hard-cut scenes under both detection methods.
5. Transform combinations: no transform, each rotation, each crop edge, combined crop/rotation, and aspect-ratio sizing.
6. Face samples with no faces, one/few faces, small/low-confidence faces and repeated identities across frames.
7. Recapture of all files, one file, one sheet and replacement of a missing source movie.
8. Existing non-empty SQLite scan data and IndexedDB cache records.

Compare, rather than merely inspect for success:
- metadata and frame counts;
- exact requested/actual frame indices and seek error;
- pixel output and cache encoding;
- scene boundaries, colours and per-frame metrics;
- In/Out point indices;
- face records, descriptors and grouping;
- progress, cancellation, queue order and UI state;
- MoviePrint PNG/JSON re-import and existing project persistence.

## Migration order

1. Implement a native decoder session and metadata probing with tests.
2. Port midpoint poster capture, cache writes and missing/failed-media handling.
3. Port the UI preview and scrub path while keeping the same controls and layout.
4. Port interval and grid thumbnail capture/recapture.
5. Port both shot-detection algorithms, scene queues, progress and cancellation.
6. Port fade In/Out detection.
7. Port the complete face pipeline and descriptor grouping, or prove an equivalent native ML implementation.
8. Replace remaining database and worker transport dependencies only after the new services pass the parity fixtures.
