import AVFoundation
import CoreImage
import CoreMedia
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

public struct MoviePrintCapturedFrame: Sendable {
    public let requestedFrameNumber: Int
    public let actualFrameNumber: Int
    public let width: Int
    public let height: Int
    public let data: Data
    public let mimeType: String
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
        case .invalidTransform: return "The requested crop or transform is invalid."
        case .frameEncodingFailed: return "The native video frame could not be encoded."
        case .frameUnavailable(let message): return message
        }
    }
}

/// AVFoundation-backed decoder sessions. Each MoviePrint file ID owns one
/// AVAssetImageGenerator, and actor isolation serialises seeks/reads so a
/// scrub request cannot race another request against the same asset.
public actor MoviePrintMediaEngine {
    private struct Session {
        let asset: AVURLAsset
        let track: AVAssetTrack
        let generator: AVAssetImageGenerator
        let metadata: MoviePrintProbedMedia
    }

    private var sessions: [String: Session] = [:]
    private let imageContext = CIContext(options: [.useSoftwareRenderer: false])

    public init() {}

    @discardableResult
    public func openSession(fileId: String, filePath: String) async throws -> MoviePrintProbedMedia {
        guard !fileId.isEmpty else {
            throw MoviePrintMediaEngineError.emptyFileIdentifier
        }
        let url = URL(fileURLWithPath: filePath)
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw MoviePrintMediaEngineError.fileNotFound
        }

        let asset = AVURLAsset(url: url)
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
        generator.requestedTimeToleranceBefore = .zero
        generator.requestedTimeToleranceAfter = .zero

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
            metadata: metadata
        )
        return metadata
    }

    public func closeSession(fileId: String) {
        guard let session = sessions.removeValue(forKey: fileId) else {
            return
        }
        session.generator.cancelAllCGImageGeneration()
    }

    public func closeAllSessions() {
        for session in sessions.values {
            session.generator.cancelAllCGImageGeneration()
        }
        sessions.removeAll()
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

        let lastFrameIndex = max(1, session.metadata.frameCount - 1)
        let seconds = request.useRatio
            ? session.metadata.duration * Double(request.frameNumber) / Double(lastFrameIndex)
            : Double(request.frameNumber) / session.metadata.fps
        let requestedTime = CMTime(seconds: seconds, preferredTimescale: 60_000)
        var actualTime = CMTime.zero

        let sourceCGImage: CGImage
        do {
            sourceCGImage = try session.generator.copyCGImage(at: requestedTime, actualTime: &actualTime)
        } catch {
            throw MoviePrintMediaEngineError.frameUnavailable(error.localizedDescription)
        }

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
        let actualFrame = Int((actualTime.seconds * session.metadata.fps).rounded())

        return MoviePrintCapturedFrame(
            requestedFrameNumber: request.frameNumber,
            actualFrameNumber: actualFrame,
            width: processedCGImage.width,
            height: processedCGImage.height,
            data: encoded,
            mimeType: request.imageFormat == .jpg ? "image/jpeg" : "image/png"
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
