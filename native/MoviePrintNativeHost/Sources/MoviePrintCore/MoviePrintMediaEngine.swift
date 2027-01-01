import AVFoundation
import CoreImage
import CoreMedia
import CoreVideo
import Foundation
import ImageIO
import UniformTypeIdentifiers

public struct MoviePrintProbedMedia: Codable, Equatable, Sendable {
    public let frameCount: Int
    public let width: Int
    public let height: Int
    public let fps: Double
    public let fourCC: String
    public let duration: Double

    public init(
        frameCount: Int,
        width: Int,
        height: Int,
        fps: Double,
        fourCC: String,
        duration: Double
    ) {
        self.frameCount = frameCount
        self.width = width
        self.height = height
        self.fps = fps
        self.fourCC = fourCC
        self.duration = duration
    }
}



public struct MoviePrintSceneScanResult: Sendable {
    public let frameCount: Int
    public let records: [MoviePrintFrameScanRecord]
    public let cancelled: Bool

    public init(frameCount: Int, records: [MoviePrintFrameScanRecord], cancelled: Bool) {
        self.frameCount = frameCount
        self.records = records
        self.cancelled = cancelled
    }
}

public struct MoviePrintFadePoints: Codable, Equatable, Sendable {
    public let fadeInPoint: Int
    public let fadeOutPoint: Int

    public init(fadeInPoint: Int, fadeOutPoint: Int) {
        self.fadeInPoint = fadeInPoint
        self.fadeOutPoint = fadeOutPoint
    }
}

public struct MoviePrintCapturedFrame: Sendable {
    public let requestedFrameNumber: Int
    public let actualFrameNumber: Int
    public let width: Int
    public let height: Int
    public let data: Data
    public let mimeType: String
    public let colorArray: [Int]
}

public enum MoviePrintMediaEngineError: Error, Equatable, LocalizedError {
    case emptyFileIdentifier
    case fileNotFound
    case noVideoTrack
    case invalidDuration
    case invalidFrameRate
    case sessionNotFound
    case frameOutOfRange
    case invalidTransform
    case invalidThumbnailBatch
    case frameEncodingFailed
    case frameUnavailable(String)

    public var errorDescription: String? {
        switch self {
        case .emptyFileIdentifier: return "A non-empty MoviePrint file ID is required."
        case .fileNotFound: return "The selected video file could not be found."
        case .noVideoTrack: return "The selected file does not contain a video track."
        case .invalidDuration: return "The selected video has no valid duration."
        case .invalidFrameRate: return "The selected video does not expose a valid frame rate."
        case .sessionNotFound: return "The native video session is not open."
        case .frameOutOfRange: return "The requested frame is outside the video."
        case .invalidThumbnailBatch: return "A thumbnail batch requires up to six frames from one session at the same size (1–1280 pixels)."
        case .invalidTransform: return "The requested crop or transform is invalid."
        case .frameEncodingFailed: return "The native video frame could not be encoded."
        case .frameUnavailable(let message): return message
        }
    }
}

/// Single-frame reads use the session generator. Each asynchronous batch
/// borrows a separate generator so suspended reads cannot race its settings.
public actor MoviePrintMediaEngine {
    private struct Session {
        let asset: AVURLAsset
        let track: AVAssetTrack
        let generator: AVAssetImageGenerator
        let metadata: MoviePrintProbedMedia
        let sourceURL: URL
        let playbackURL: URL
        let sourceModificationDate: Date?
    }

    // A batch owns its generator while suspended. Closing a file cancels only its work.
    // Retain at most one idle decoder across all files. Never share a generator
    // with an in-flight batch or with full-resolution export and fade detection.
    private var idleGenerator: (id: String, generator: AVAssetImageGenerator)?
    private var captures: [String: [UUID: AVAssetImageGenerator]] = [:]

    private func cancelCaptures(_ fileId: String) {
        if idleGenerator?.id == fileId { idleGenerator = nil }
        captures.removeValue(forKey: fileId)?.values.forEach { $0.cancelAllCGImageGeneration() }
    }

    private var sessions: [String: Session] = [:]
    private var activeSceneScanIDs: [String: UUID] = [:]
    private var cancelledSceneScanIDs = Set<UUID>()
    private var activeSceneReaders: [String: AVAssetReader] = [:]
    private let imageContext = CIContext(options: [.useSoftwareRenderer: false])

    public init() {}

    @discardableResult
    public func openSession(fileId: String, filePath: String) async throws -> MoviePrintProbedMedia {
        guard !fileId.isEmpty else {
            throw MoviePrintMediaEngineError.emptyFileIdentifier
        }
        let sourceURL = URL(fileURLWithPath: filePath)
        guard FileManager.default.fileExists(atPath: sourceURL.path) else {
            throw MoviePrintMediaEngineError.fileNotFound
        }

        // Import, playback and thumbnail capture can request the same movie
        // concurrently. Removing its decoder before an await strands pending reads.
        if let current = sessions[fileId],
           current.sourceURL == sourceURL.standardizedFileURL,
           let modified = current.sourceModificationDate,
           modified == (try? sourceURL.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate),
           FileManager.default.fileExists(atPath: current.playbackURL.path) {
            return current.metadata
        }

        if sessions[fileId] != nil {
            cancelActiveSceneScan(fileId: fileId)
        }
        if let previousSession = sessions.removeValue(forKey: fileId) {
            cancelCaptures(fileId)
            previousSession.generator.cancelAllCGImageGeneration()
        }

        if MoviePrintFFmpegProxy.requiresProxy(for: sourceURL) {
            let remuxURL = try MoviePrintFFmpegProxy.prepareProxy(for: sourceURL, fileId: fileId)
            do {
                return try await openAVFoundationSession(fileId: fileId, url: remuxURL, sourceURL: sourceURL)
            } catch {
                // A failed AVFoundation open can indicate an interrupted or stale
                // non-empty proxy. Discard both cached variants before retrying.
                try MoviePrintFFmpegProxy.invalidateProxies(for: sourceURL, fileId: fileId)
                let transcodedURL = try MoviePrintFFmpegProxy.prepareProxy(
                    for: sourceURL,
                    fileId: fileId,
                    forceTranscode: true
                )
                return try await openAVFoundationSession(fileId: fileId, url: transcodedURL, sourceURL: sourceURL)
            }
        }

        do {
            return try await openAVFoundationSession(fileId: fileId, url: sourceURL, sourceURL: sourceURL)
        } catch {
            let remuxURL = try MoviePrintFFmpegProxy.prepareProxy(for: sourceURL, fileId: fileId)
            do {
                return try await openAVFoundationSession(fileId: fileId, url: remuxURL, sourceURL: sourceURL)
            } catch {
                // A failed AVFoundation open can indicate an interrupted or stale
                // non-empty proxy. Discard both cached variants before retrying.
                try MoviePrintFFmpegProxy.invalidateProxies(for: sourceURL, fileId: fileId)
                let transcodedURL = try MoviePrintFFmpegProxy.prepareProxy(
                    for: sourceURL,
                    fileId: fileId,
                    forceTranscode: true
                )
                return try await openAVFoundationSession(fileId: fileId, url: transcodedURL, sourceURL: sourceURL)
            }
        }
    }

    private func openAVFoundationSession(
        fileId: String,
        url: URL,
        sourceURL: URL
    ) async throws -> MoviePrintProbedMedia {
        guard url.isFileURL else { throw MoviePrintMediaEngineError.noVideoTrack }
        let asset = AVURLAsset(url: url, options: [
            AVURLAssetReferenceRestrictionsKey: AVAssetReferenceRestrictions.forbidLocalReferenceToRemote.rawValue
        ])
        let tracks = try await asset.loadTracks(withMediaType: .video)
        guard let track = tracks.first else {
            throw MoviePrintMediaEngineError.noVideoTrack
        }

        let durationTime = try await asset.load(.duration)
        let duration = durationTime.seconds
        guard duration.isFinite, duration > 0 else {
            throw MoviePrintMediaEngineError.invalidDuration
        }

        let nominalFrameRate = Double(try await track.load(.nominalFrameRate))
        guard nominalFrameRate.isFinite, nominalFrameRate > 0 else {
            throw MoviePrintMediaEngineError.invalidFrameRate
        }

        let naturalSize = try await track.load(.naturalSize)
        let width = Int(abs(naturalSize.width).rounded())
        let height = Int(abs(naturalSize.height).rounded())
        guard width > 0, height > 0 else {
            throw MoviePrintMediaEngineError.noVideoTrack
        }

        let descriptions = try await track.load(.formatDescriptions)
        let fourCC = Self.fourCC(from: descriptions.first)

        // OpenCV's CAP_PROP_FRAME_COUNT represents the number of frames, not
        // the last frame index. Duration × nominal rate is the AVFoundation
        // estimate; parity fixtures will determine any codec-specific offset.
        let frameCount = max(1, Int((duration * nominalFrameRate).rounded()))

        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = false

        let frameSeekTolerance = CMTime(
            seconds: 0.5 / nominalFrameRate,
            preferredTimescale: 60_000
        )
        generator.requestedTimeToleranceBefore = frameSeekTolerance
        generator.requestedTimeToleranceAfter = frameSeekTolerance

        // Verify that the first frame is genuinely decodable before accepting
        // this asset. Some containers expose metadata through AVFoundation even
        // when their video codec cannot be decoded; those files need FFmpeg.
        var firstFrameActualTime = CMTime.zero
        do {
            _ = try generator.copyCGImage(at: .zero, actualTime: &firstFrameActualTime)
            // A remux can decode its first keyframe yet fail the seek used for
            // the import poster. Reject it here while transcoding is available.
            if url != sourceURL, url.lastPathComponent.hasSuffix("-remux.mp4"), frameCount > 1 {
                let posterTime = CMTime(seconds: Double(frameCount / 2) / nominalFrameRate, preferredTimescale: 60_000)
                _ = try generator.copyCGImage(at: posterTime, actualTime: nil)
            }
        } catch {
            throw MoviePrintMediaEngineError.frameUnavailable(error.localizedDescription)
        }

        let metadata = MoviePrintProbedMedia(
            frameCount: frameCount,
            width: width,
            height: height,
            fps: nominalFrameRate,
            fourCC: fourCC,
            duration: duration
        )
        sessions[fileId] = Session(
            asset: asset,
            track: track,
            generator: generator,
            metadata: metadata,
            sourceURL: sourceURL.standardizedFileURL,
            playbackURL: url.standardizedFileURL,
            sourceModificationDate: try? sourceURL.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
        )
        return metadata
    }

    /// Returns the authorised source or FFmpeg proxy URL used by this media session.
    public func playbackURL(fileId: String, filePath: String) async throws -> URL {
        let requestedSourceURL = URL(fileURLWithPath: filePath).standardizedFileURL
        if let session = sessions[fileId] {
            if session.sourceURL != requestedSourceURL {
                _ = try await openSession(fileId: fileId, filePath: filePath)
            }
        } else {
            _ = try await openSession(fileId: fileId, filePath: filePath)
        }
        guard let session = sessions[fileId] else {
            throw MoviePrintMediaEngineError.sessionNotFound
        }
        return session.playbackURL
    }

    public func closeSession(fileId: String) {
        cancelCaptures(fileId)
        cancelActiveSceneScan(fileId: fileId)
        guard let session = sessions.removeValue(forKey: fileId) else {
            return
        }
        session.generator.cancelAllCGImageGeneration()
    }

    public func releaseIdleResources() {
        idleGenerator = nil
        imageContext.clearCaches()
    }

    public func closeAllSessions() {
        idleGenerator = nil
        for id in Array(captures.keys) { cancelCaptures(id) }
        for fileId in Array(activeSceneScanIDs.keys) {
            cancelActiveSceneScan(fileId: fileId)
        }
        for session in sessions.values {
            session.generator.cancelAllCGImageGeneration()
        }
        sessions.removeAll()
    }

    private func cancelActiveSceneScan(fileId: String) {
        if let scanID = activeSceneScanIDs[fileId] {
            cancelledSceneScanIDs.insert(scanID)
        }
        activeSceneReaders[fileId]?.cancelReading()
    }

    /// Reads the movie sequentially and records the legacy per-frame metrics
    /// used by MoviePrint's existing scene-list and chart logic.
    public func scanScenes(
        fileId: String,
        filePath: String,
        sheetId: String,
        useRatio: Bool,
        threshold: Double,
        transform: MoviePrintTransform,
        detectionMethod: MoviePrintShotDetectionMethod,
        progress: (@Sendable (Double) async -> Void)? = nil,
        previewScenes: (@Sendable ([MoviePrintScene]) async -> Void)? = nil
    ) async throws -> MoviePrintSceneScanResult {
        // Each scan owns a token and reader. Closing a movie can therefore
        // cancel the actual AVAssetReader, including while a callback yields
        // control back to the WebKit bridge.
        cancelActiveSceneScan(fileId: fileId)
        let scanID = UUID()
        activeSceneScanIDs[fileId] = scanID
        var reader: AVAssetReader?
        defer {
            if activeSceneScanIDs[fileId] == scanID {
                activeSceneScanIDs.removeValue(forKey: fileId)
                if let reader, activeSceneReaders[fileId] === reader {
                    activeSceneReaders.removeValue(forKey: fileId)
                }
            }
            cancelledSceneScanIDs.remove(scanID)
        }

        // A scene scan may be the first native media operation after importing
        // a saved MoviePrint. Open the source if thumbnails have not opened it.
        if sessions[fileId] == nil {
            _ = try await openSession(fileId: fileId, filePath: filePath)
        }
        if cancelledSceneScanIDs.contains(scanID) {
            return MoviePrintSceneScanResult(frameCount: 0, records: [], cancelled: true)
        }
        guard let session = sessions[fileId] else {
            throw MoviePrintMediaEngineError.sessionNotFound
        }
        guard threshold.isFinite else {
            throw MoviePrintSceneDetectorError.invalidPixelBuffer
        }

        let activeReader = try AVAssetReader(asset: session.asset)
        reader = activeReader
        activeSceneReaders[fileId] = activeReader
        let output = AVAssetReaderTrackOutput(
            track: session.track,
            outputSettings: [
                kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA)
            ]
        )
        output.alwaysCopiesSampleData = false
        guard activeReader.canAdd(output) else {
            throw MoviePrintMediaEngineError.frameUnavailable("AVFoundation cannot create a frame-scan reader for this video.")
        }
        activeReader.add(output)
        guard activeReader.startReading() else {
            throw MoviePrintMediaEngineError.frameUnavailable(
                activeReader.error?.localizedDescription ?? "AVFoundation could not start reading this video."
            )
        }

        var detector = MoviePrintSceneDetector()
        var records: [MoviePrintFrameScanRecord] = []
        records.reserveCapacity(session.metadata.frameCount)
        var frameNumber = 0
        var lastSceneCut: Int?
        var lastSceneColorArray = [128, 128, 128]
        // The original worker prepends scenes and removes batches from the end.
        // Keep the same reverse queue order because the React listener reverses
        // each incoming batch before dispatching it to Redux.
        var previewQueue: [MoviePrintScene] = []

        while let sampleBuffer = output.copyNextSampleBuffer() {
            if cancelledSceneScanIDs.contains(scanID) || activeReader.status == .cancelled {
                activeReader.cancelReading()
                return MoviePrintSceneScanResult(frameCount: frameNumber, records: records, cancelled: true)
            }

            var record = MoviePrintFrameScanRecord(
                frameNumber: frameNumber,
                differenceValue: nil,
                meanColor: nil
            )

            if let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) {
                let sourceImage = CIImage(cvPixelBuffer: pixelBuffer)
                if let sourceCGImage = imageContext.createCGImage(sourceImage, from: sourceImage.extent),
                   let transformedImage = process(
                    sourceCGImage,
                    transform: transform,
                    frameSize: 240,
                    useAspectRatio: false
                   ) {
                    let pixels = try bgraPixels(from: transformedImage)
                    let analysis = try detector.analyze(
                        bgraPixels: pixels,
                        width: transformedImage.width,
                        height: transformedImage.height,
                        method: detectionMethod,
                        threshold: threshold
                    )
                    record = MoviePrintFrameScanRecord(
                        frameNumber: frameNumber,
                        differenceValue: analysis.differenceValue,
                        meanColor: analysis.meanColorJSON
                    )
                    lastSceneColorArray = analysis.colorArray
                    if lastSceneCut == nil {
                        lastSceneCut = frameNumber
                    }
                    if analysis.isCut,
                       let sceneStart = lastSceneCut,
                       frameNumber - sceneStart >= 15,
                       let scene = try? MoviePrintScene(
                        fileId: fileId,
                        sheetId: sheetId,
                        start: sceneStart,
                        length: frameNumber - sceneStart,
                        colorArray: analysis.colorArray
                       ) {
                        previewQueue.insert(scene, at: 0)
                        lastSceneCut = frameNumber
                        if previewQueue.count >= 10 {
                            let batch = Array(previewQueue.suffix(10))
                            previewQueue.removeLast(10)
                            await previewScenes?(batch)
                        }
                    }
                }
            }

            records.append(record)
            frameNumber += 1

            if frameNumber == 1 || frameNumber % 100 == 0 {
                let percentage = min(
                    99.0,
                    Double(frameNumber) / Double(max(1, session.metadata.frameCount)) * 100.0
                )
                await progress?(percentage)
            }

            // Yield periodically so a cancel request can enter this actor and
            // stop the sequential reader without blocking the WebKit UI.
            if frameNumber % 8 == 0 {
                await Task.yield()
            }
        }

        if cancelledSceneScanIDs.contains(scanID) || activeReader.status == .cancelled {
            return MoviePrintSceneScanResult(frameCount: frameNumber, records: records, cancelled: true)
        }
        if activeReader.status == .failed {
            throw MoviePrintMediaEngineError.frameUnavailable(
                activeReader.error?.localizedDescription ?? "AVFoundation failed while scanning the video."
            )
        }
        if let sceneStart = lastSceneCut, frameNumber > sceneStart,
           let finalScene = try? MoviePrintScene(
            fileId: fileId,
            sheetId: sheetId,
            start: sceneStart,
            length: frameNumber - sceneStart,
            colorArray: lastSceneColorArray
           ) {
            previewQueue.insert(finalScene, at: 0)
        }
        if !previewQueue.isEmpty {
            await previewScenes?(previewQueue)
        }
        if cancelledSceneScanIDs.contains(scanID) || activeReader.status == .cancelled {
            return MoviePrintSceneScanResult(frameCount: frameNumber, records: records, cancelled: true)
        }
        return MoviePrintSceneScanResult(frameCount: frameNumber, records: records, cancelled: false)
    }

    public func cancelSceneScan(fileId: String) {
        cancelActiveSceneScan(fileId: fileId)
    }

    private func bgraPixels(from image: CGImage) throws -> [UInt8] {
        let rowBytes = image.width * 4
        var pixels = [UInt8](repeating: 0, count: rowBytes * image.height)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        let rendered = pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard let baseAddress = buffer.baseAddress else { return false }
            imageContext.render(
                CIImage(cgImage: image),
                toBitmap: baseAddress,
                rowBytes: rowBytes,
                bounds: CGRect(x: 0, y: 0, width: image.width, height: image.height),
                format: .BGRA8,
                colorSpace: colorSpace
            )
            return true
        }
        guard rendered else {
            throw MoviePrintMediaEngineError.frameEncodingFailed
        }
        return pixels
    }


    public func detectInOutPoints(
        fileId: String,
        useRatio: Bool,
        searchLength: Int = 300,
        threshold: Double = 20
    ) throws -> MoviePrintFadePoints {
        guard let session = sessions[fileId] else {
            throw MoviePrintMediaEngineError.sessionNotFound
        }

        let videoLength = max(0, session.metadata.frameCount - 1)
        guard videoLength > 0 else {
            return MoviePrintFadePoints(fadeInPoint: 0, fadeOutPoint: 0)
        }

        let effectiveSearchLength = min(max(1, searchLength), videoLength / 2)
        guard effectiveSearchLength > 0 else {
            return MoviePrintFadePoints(fadeInPoint: 0, fadeOutPoint: videoLength)
        }

        // Match the old OpenCV worker: inspect the beginning until its HSV
        // saturation mean reaches >= 20 or the first 300 frames are exhausted.
        var fadeInSamples: [(frame: Int, mean: Double)] = []
        for frameNumber in 0..<effectiveSearchLength {
            let mean = try meanSaturation(fileId: fileId, frameNumber: frameNumber, useRatio: useRatio)
            fadeInSamples.append((frameNumber, mean))
            if mean >= threshold {
                break
            }
        }

        // The legacy worker starts at videoLength - searchLength and walks
        // forward to the end; its reduceRight logic chooses the latest
        // above-threshold frame, or the lowest-index maximum on a tie.
        let outStart = max(0, videoLength - effectiveSearchLength)
        var fadeOutSamples: [(frame: Int, mean: Double)] = []
        for frameNumber in outStart...videoLength {
            let mean = try meanSaturation(fileId: fileId, frameNumber: frameNumber, useRatio: useRatio)
            fadeOutSamples.append((frameNumber, mean))
        }

        let fadeInPoint: Int
        if let thresholdSample = fadeInSamples.first(where: { $0.mean > threshold }) {
            fadeInPoint = thresholdSample.frame
        } else {
            fadeInPoint = fadeInSamples.reduce((frame: 0, mean: -Double.infinity)) { best, sample in
                sample.mean >= best.mean ? sample : best
            }.frame
        }

        let fadeOutPoint: Int
        if let thresholdSample = fadeOutSamples.reversed().first(where: { $0.mean > threshold }) {
            fadeOutPoint = thresholdSample.frame
        } else {
            fadeOutPoint = fadeOutSamples.reversed().reduce((frame: videoLength, mean: -Double.infinity)) { best, sample in
                sample.mean >= best.mean ? sample : best
            }.frame
        }

        return MoviePrintFadePoints(fadeInPoint: fadeInPoint, fadeOutPoint: fadeOutPoint)
    }

    private func meanSaturation(
        fileId: String,
        frameNumber: Int,
        useRatio: Bool
    ) throws -> Double {
        guard let session = sessions[fileId] else {
            throw MoviePrintMediaEngineError.sessionNotFound
        }
        let lastFrameIndex = max(1, session.metadata.frameCount - 1)
        let frameDuration = 1.0 / session.metadata.fps
        let lastFrameTime = max(0, session.metadata.duration - frameDuration)
        let requestedSeconds = useRatio
            ? session.metadata.duration * Double(frameNumber) / Double(lastFrameIndex)
            : Double(frameNumber) / session.metadata.fps
        // Ratio-based positioning maps the final index to the asset duration,
        // which is beyond the final frame's presentation timestamp.
        let seconds = min(max(0, requestedSeconds), lastFrameTime)
        let requestedTime = CMTime(seconds: seconds, preferredTimescale: 60_000)
        let frameSeekTolerance = CMTime(
            seconds: 0.5 / session.metadata.fps,
            preferredTimescale: 60_000
        )
        session.generator.requestedTimeToleranceBefore = frameSeekTolerance
        session.generator.requestedTimeToleranceAfter = frameSeekTolerance
        var actualTime = CMTime.zero
        let cgImage: CGImage
        do {
            cgImage = try session.generator.copyCGImage(at: requestedTime, actualTime: &actualTime)
        } catch {
            // Variable-frame-rate media may not have a frame within half of
            // the nominal interval. Retry with AVFoundation's nearest frame.
            session.generator.requestedTimeToleranceBefore = .positiveInfinity
            session.generator.requestedTimeToleranceAfter = .positiveInfinity
            actualTime = .zero
            do {
                cgImage = try session.generator.copyCGImage(at: requestedTime, actualTime: &actualTime)
            } catch {
                session.generator.requestedTimeToleranceBefore = frameSeekTolerance
                session.generator.requestedTimeToleranceAfter = frameSeekTolerance
                throw MoviePrintMediaEngineError.frameUnavailable(error.localizedDescription)
            }
            session.generator.requestedTimeToleranceBefore = frameSeekTolerance
            session.generator.requestedTimeToleranceAfter = frameSeekTolerance
        }

        let scaledWidth = max(1, cgImage.width / 4)
        let scaledHeight = max(1, cgImage.height / 4)
        let scaledImage = CIImage(cgImage: cgImage).transformed(
            by: CGAffineTransform(
                scaleX: CGFloat(scaledWidth) / CGFloat(cgImage.width),
                y: CGFloat(scaledHeight) / CGFloat(cgImage.height)
            )
        )
        guard let quarterImage = imageContext.createCGImage(
            scaledImage,
            from: CGRect(x: 0, y: 0, width: scaledWidth, height: scaledHeight)
        ) else {
            throw MoviePrintMediaEngineError.frameEncodingFailed
        }

        let rowBytes = scaledWidth * 4
        var pixels = [UInt8](repeating: 0, count: rowBytes * scaledHeight)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        pixels.withUnsafeMutableBytes { buffer in
            guard let baseAddress = buffer.baseAddress else { return }
            imageContext.render(
                CIImage(cgImage: quarterImage),
                toBitmap: baseAddress,
                rowBytes: rowBytes,
                bounds: CGRect(x: 0, y: 0, width: scaledWidth, height: scaledHeight),
                format: .BGRA8,
                colorSpace: colorSpace
            )
        }

        var totalSaturation = 0.0
        let pixelCount = scaledWidth * scaledHeight
        for offset in stride(from: 0, to: pixels.count, by: 4) {
            let blue = Double(pixels[offset + 0])
            let green = Double(pixels[offset + 1])
            let red = Double(pixels[offset + 2])
            let maximum = max(red, green, blue)
            let minimum = min(red, green, blue)
            let saturation = maximum > 0 ? ((maximum - minimum) / maximum) * 255 : 0
            totalSaturation += saturation
        }
        return totalSaturation / Double(max(1, pixelCount))
    }

    public func metadata(fileId: String) throws -> MoviePrintProbedMedia {
        guard let session = sessions[fileId] else {
            throw MoviePrintMediaEngineError.sessionNotFound
        }
        return session.metadata
    }

    public func readFrame(
        _ request: MoviePrintFrameCaptureRequest,
        transform: MoviePrintTransform
    ) throws -> MoviePrintCapturedFrame {
        guard let session = sessions[request.fileId] else {
            throw MoviePrintMediaEngineError.sessionNotFound
        }
        guard request.frameNumber >= 0, request.frameNumber < session.metadata.frameCount else {
            throw MoviePrintMediaEngineError.frameOutOfRange
        }

        let requestedTime = captureTime(request, session: session)
        let frameSeekTolerance = CMTime(
            seconds: 0.5 / session.metadata.fps,
            preferredTimescale: 60_000
        )
        session.generator.requestedTimeToleranceBefore = frameSeekTolerance
        session.generator.requestedTimeToleranceAfter = frameSeekTolerance
        var actualTime = CMTime.zero

        // Ask AVFoundation to decode near the requested preview size. Scrubbing
        // does not need a full-resolution source image before it is downscaled.
        if request.frameSize > 0 {
            let maximumDimension = CGFloat(request.frameSize)
            session.generator.maximumSize = CGSize(
                width: maximumDimension,
                height: maximumDimension
            )
        } else {
            // Restore full-resolution decoding for requests that explicitly ask for it.
            session.generator.maximumSize = .zero
        }

        let sourceCGImage: CGImage
        do {
            sourceCGImage = try session.generator.copyCGImage(at: requestedTime, actualTime: &actualTime)
        } catch {
            // Variable-frame-rate media may not have a frame within half of
            // the nominal interval. Retry using AVFoundation's default
            // nearest-frame tolerance rather than failing the whole capture.
            session.generator.requestedTimeToleranceBefore = .positiveInfinity
            session.generator.requestedTimeToleranceAfter = .positiveInfinity
            actualTime = .zero
            do {
                sourceCGImage = try session.generator.copyCGImage(at: requestedTime, actualTime: &actualTime)
            } catch {
                session.generator.requestedTimeToleranceBefore = frameSeekTolerance
                session.generator.requestedTimeToleranceAfter = frameSeekTolerance
                throw MoviePrintMediaEngineError.frameUnavailable(error.localizedDescription)
            }
            session.generator.requestedTimeToleranceBefore = frameSeekTolerance
            session.generator.requestedTimeToleranceAfter = frameSeekTolerance
        }

        return try finishCapture(sourceCGImage, actualTime, request, transform, session, includeColor: true)
    }

    private func captureTime(_ request: MoviePrintFrameCaptureRequest, session: Session) -> CMTime {
        let lastFrameIndex = max(1, session.metadata.frameCount - 1)
        let frameDuration = 1.0 / session.metadata.fps
        let lastFrameTime = max(0, session.metadata.duration - frameDuration)
        let requestedSeconds = request.useRatio
            ? session.metadata.duration * Double(request.frameNumber) / Double(lastFrameIndex)
            : Double(request.frameNumber) / session.metadata.fps
        // The ratio calculation maps its final index to the asset's duration,
        // which is just beyond the final decodable frame. Clamp it to the
        // nominal start time of the final frame.
        let seconds = min(max(0, requestedSeconds), lastFrameTime)
        return CMTime(seconds: seconds, preferredTimescale: 60_000)
    }

    /// Keep a batch small so decoded images stay bounded. The result order matches
    /// the request even when AVFoundation returns out of order or times coincide.
    public func readThumbnails(
        _ requests: [MoviePrintFrameCaptureRequest], preview: Bool = false
    ) async throws -> [Result<MoviePrintCapturedFrame, Error>] {
        guard let first = requests.first else { return [] }
        let id = first.fileId
        guard let session = sessions[id] else { throw MoviePrintMediaEngineError.sessionNotFound }
        guard requests.count <= 6, first.frameSize > 0, first.frameSize <= 1280,
              requests.allSatisfy({ $0.fileId == id && $0.frameSize == first.frameSize }) else {
            throw MoviePrintMediaEngineError.invalidThumbnailBatch
        }
        try Task.checkCancellation()
        let token = UUID()
        let generator: AVAssetImageGenerator
        if let idle = idleGenerator, idle.id == id {
            generator = idle.generator
            idleGenerator = nil
        } else {
            generator = AVAssetImageGenerator(asset: session.asset)
        }
        generator.maximumSize = CGSize(width: first.frameSize, height: first.frameSize)
        let tolerance = CMTime(seconds: 0.5 / session.metadata.fps, preferredTimescale: 60_000)
        generator.requestedTimeToleranceBefore = tolerance
        generator.requestedTimeToleranceAfter = tolerance
        captures[id, default: [:]][token] = generator
        defer {
            captures[id]?[token] = nil
            if captures[id]?.isEmpty == true { captures[id] = nil }
            if Task.isCancelled { generator.cancelAllCGImageGeneration() }
        }
        var groups: [CMTimeValue: [Int]] = [:]
        var results = [Result<MoviePrintCapturedFrame, Error>?](repeating: nil, count: requests.count)
        for (index, request) in requests.enumerated() {
            if request.frameNumber >= session.metadata.frameCount {
                results[index] = .failure(MoviePrintMediaEngineError.frameOutOfRange)
            } else {
                groups[captureTime(request, session: session).value, default: []].append(index)
            }
        }
        let times = groups.keys.sorted().map { CMTime(value: $0, timescale: 60_000) }
        if !times.isEmpty {
            for await result in generator.images(for: times) {
                try Task.checkCancellation()
                guard captures[id]?[token] != nil else { throw CancellationError() }
                guard case let .success(requestedTime, image, actualTime) = result else { continue }
                for index in groups[requestedTime.convertScale(60_000, method: .default).value] ?? [] {
                    let request = requests[index]
                    results[index] = Result {
                        try finishCapture(image, actualTime, request, request.transformObject, session, includeColor: !preview)
                    }
                }
            }
        }
        try Task.checkCancellation()
        guard captures[id]?[token] != nil else { throw CancellationError() }
        idleGenerator = (id, generator)
        // Preserve the single-frame VFR retry and per-frame error semantics.
        return requests.enumerated().map { index, request in
            results[index] ?? Result { try readFrame(request, transform: request.transformObject) }
        }
    }

    private func finishCapture(
        _ sourceCGImage: CGImage, _ actualTime: CMTime, _ request: MoviePrintFrameCaptureRequest,
        _ transform: MoviePrintTransform, _ session: Session, includeColor: Bool
    ) throws -> MoviePrintCapturedFrame {
        guard let processedCGImage = process(
            sourceCGImage,
            transform: transform,
            frameSize: request.frameSize,
            useAspectRatio: request.useAspectRatio
        ) else {
            throw MoviePrintMediaEngineError.invalidTransform
        }

        let encoded = try encode(
            processedCGImage,
            format: request.imageFormat,
            quality: request.jpegQuality
        )
        let colorArray = includeColor ? averageHSVColorArray(processedCGImage) : []
        let actualFrame = min(
            session.metadata.frameCount - 1,
            max(0, Int((actualTime.seconds * session.metadata.fps).rounded()))
        )

        return MoviePrintCapturedFrame(
            requestedFrameNumber: request.frameNumber,
            actualFrameNumber: actualFrame,
            width: processedCGImage.width,
            height: processedCGImage.height,
            data: encoded,
            mimeType: request.imageFormat == .jpg ? "image/jpeg" : "image/png",
            colorArray: colorArray
        )
    }

    private func process(
        _ source: CGImage,
        transform: MoviePrintTransform,
        frameSize: Int,
        useAspectRatio: Bool
    ) -> CGImage? {
        guard
            transform.cropTop >= 0,
            transform.cropBottom >= 0,
            transform.cropLeft >= 0,
            transform.cropRight >= 0
        else {
            return nil
        }

        var image = CIImage(cgImage: source)
        switch transform.rotationFlag {
        case .clockwise90:
            image = image.oriented(.right)
        case .rotate180:
            image = image.oriented(.down)
        case .counterClockwise90:
            image = image.oriented(.left)
        case .none:
            break
        }

        // Normalise the CIImage origin before applying MoviePrint's pixel crop
        // values, which are measured from the top/left edges of the rotated image.
        let rotatedExtent = image.extent
        image = image.transformed(
            by: CGAffineTransform(translationX: -rotatedExtent.minX, y: -rotatedExtent.minY)
        )
        let normalisedExtent = image.extent.integral

        let cropTop = CGFloat(transform.cropTop)
        let cropBottom = CGFloat(transform.cropBottom)
        let cropLeft = CGFloat(transform.cropLeft)
        let cropRight = CGFloat(transform.cropRight)
        let cropWidth = normalisedExtent.width - cropLeft - cropRight
        let cropHeight = normalisedExtent.height - cropTop - cropBottom
        guard cropWidth >= 1, cropHeight >= 1 else {
            return nil
        }

        if cropTop > 0 || cropBottom > 0 || cropLeft > 0 || cropRight > 0 {
            // Core Image's origin is bottom-left; convert the original UI's
            // top-origin crop values into that coordinate system.
            let cropRect = CGRect(
                x: normalisedExtent.minX + cropLeft,
                y: normalisedExtent.minY + cropBottom,
                width: cropWidth,
                height: cropHeight
            )
            image = image.cropped(to: cropRect).transformed(
                by: CGAffineTransform(translationX: -cropRect.minX, y: -cropRect.minY)
            )
        }

        if frameSize > 0 {
            let extent = image.extent
            let factor = min(
                CGFloat(frameSize) / extent.width,
                CGFloat(frameSize) / extent.height
            )
            if factor.isFinite, factor > 0, factor < 1 {
                image = image.transformed(
                    by: CGAffineTransform(scaleX: factor, y: factor)
                )
            }
        }

        if useAspectRatio, let storedInverseRatio = transform.aspectRatioInv, storedInverseRatio > 0 {
            let inverseRatio = CGFloat(storedInverseRatio)
            let extent = image.extent
            var targetWidth = extent.width
            var targetHeight = extent.height
            if inverseRatio <= 1 {
                targetHeight = targetWidth * inverseRatio
            } else {
                targetWidth = targetHeight * inverseRatio
            }
            guard targetWidth > 0, targetHeight > 0 else {
                return nil
            }
            image = image.transformed(
                by: CGAffineTransform(
                    scaleX: targetWidth / extent.width,
                    y: targetHeight / extent.height
                )
            )
        }

        return imageContext.createCGImage(image, from: image.extent.integral)
    }

    /// Reproduces MoviePrint's legacy mean-HSV thumbnail colour:
    /// resize the transformed output to a 240px maximum, average H/S/V, then
    /// apply the same HSV-to-RGB conversion used by the original worker.
    private func averageHSVColorArray(_ image: CGImage) -> [Int] {
        let factor = min(1.0, 240.0 / Double(max(image.width, image.height)))
        let width = max(1, Int((Double(image.width) * factor).rounded()))
        let height = max(1, Int((Double(image.height) * factor).rounded()))
        let scaledImage = CIImage(cgImage: image).transformed(
            by: CGAffineTransform(
                scaleX: CGFloat(width) / CGFloat(image.width),
                y: CGFloat(height) / CGFloat(image.height)
            )
        )
        guard let resized = imageContext.createCGImage(
            scaledImage,
            from: CGRect(x: 0, y: 0, width: width, height: height)
        ) else {
            return [0, 0, 0]
        }

        let rowBytes = width * 4
        var pixels = [UInt8](repeating: 0, count: rowBytes * height)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        pixels.withUnsafeMutableBytes { buffer in
            guard let baseAddress = buffer.baseAddress else { return }
            imageContext.render(
                CIImage(cgImage: resized),
                toBitmap: baseAddress,
                rowBytes: rowBytes,
                bounds: CGRect(x: 0, y: 0, width: width, height: height),
                format: .BGRA8,
                colorSpace: colorSpace
            )
        }

        var hueTotal = 0.0
        var saturationTotal = 0.0
        var valueTotal = 0.0
        let pixelCount = width * height
        for offset in stride(from: 0, to: pixels.count, by: 4) {
            let blue = Double(pixels[offset]) / 255.0
            let green = Double(pixels[offset + 1]) / 255.0
            let red = Double(pixels[offset + 2]) / 255.0
            let maximum = max(red, green, blue)
            let minimum = min(red, green, blue)
            let delta = maximum - minimum

            var hueDegrees = 0.0
            if delta > 0 {
                if maximum == red {
                    hueDegrees = 60.0 * ((green - blue) / delta).truncatingRemainder(dividingBy: 6.0)
                } else if maximum == green {
                    hueDegrees = 60.0 * (((blue - red) / delta) + 2.0)
                } else {
                    hueDegrees = 60.0 * (((red - green) / delta) + 4.0)
                }
                if hueDegrees < 0 {
                    hueDegrees += 360.0
                }
            }

            hueTotal += hueDegrees / 2.0
            saturationTotal += (maximum == 0 ? 0 : delta / maximum * 255.0)
            valueTotal += maximum * 255.0
        }

        let count = Double(max(1, pixelCount))
        let hue = hueTotal / count
        let saturation = saturationTotal / count
        let value = valueTotal / count
        return MoviePrintLegacyHSVColor.rgb(
            hue: hue,
            saturation: saturation,
            value: value
        )
    }

    private func encode(
        _ image: CGImage,
        format: MoviePrintImageFormat,
        quality: Int
    ) throws -> Data {
        let output = NSMutableData()
        let typeIdentifier = format == .jpg ? UTType.jpeg.identifier : UTType.png.identifier
        guard let destination = CGImageDestinationCreateWithData(
            output,
            typeIdentifier as CFString,
            1,
            nil
        ) else {
            throw MoviePrintMediaEngineError.frameEncodingFailed
        }

        var options: [CFString: Any] = [:]
        if format == .jpg {
            options[kCGImageDestinationLossyCompressionQuality] = Double(quality) / 100.0
        }
        CGImageDestinationAddImage(destination, image, options as CFDictionary)
        guard CGImageDestinationFinalize(destination) else {
            throw MoviePrintMediaEngineError.frameEncodingFailed
        }
        return output as Data
    }

    private static func fourCC(from description: CMFormatDescription?) -> String {
        guard let description else {
            return "????"
        }
        let code = CMFormatDescriptionGetMediaSubType(description)
        let bytes: [UInt8] = [
            UInt8((code >> 24) & 0xff),
            UInt8((code >> 16) & 0xff),
            UInt8((code >> 8) & 0xff),
            UInt8(code & 0xff)
        ]
        return String(bytes: bytes, encoding: .ascii) ?? "????"
    }
}
