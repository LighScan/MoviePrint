import CryptoKit
import Foundation

public enum MoviePrintFFmpegProxyError: Error, LocalizedError {
    case executableMissing
    case sourceMissing
    case transcodeFailed(String)

    public var errorDescription: String? {
        switch self {
        case .executableMissing:
            return "MoviePrint's bundled FFmpeg decoder is missing."
        case .sourceMissing:
            return "The selected video file could not be found for format conversion."
        case .transcodeFailed(let details):
            return "MoviePrint could not prepare this video format: \(details)"
        }
    }
}

/// Creates a cached H.264 proxy for containers/codecs that AVFoundation cannot
/// decode. The original source is never modified. Compatible streams are
/// remuxed first (no quality loss); transcoding is only used when necessary.
public enum MoviePrintFFmpegProxy {
    private static let supportedFallbackExtensions: Set<String> = [
        "divx", "mkv", "ogg", "ogv", "vob"
    ]

    public static func requiresProxy(for url: URL) -> Bool {
        supportedFallbackExtensions.contains(url.pathExtension.lowercased())
    }

    public static func prepareProxy(
        for sourceURL: URL,
        fileId: String,
        forceTranscode: Bool = false
    ) throws -> URL {
        guard FileManager.default.fileExists(atPath: sourceURL.path) else {
            throw MoviePrintFFmpegProxyError.sourceMissing
        }

        let ffmpegURL = try executableURL()
        let cacheDirectory = try proxyCacheDirectory()
        let cacheKey = cacheKey(for: sourceURL)
        let mode = forceTranscode ? "h264" : "remux"
        let outputURL = cacheDirectory.appendingPathComponent("\(cacheKey)-\(mode).mp4")

        if isUsableProxy(outputURL) {
            return outputURL
        }
        try? FileManager.default.removeItem(at: outputURL)

        // A failed remux is discarded before creating the H.264 fallback.
        // Reuse that fallback for later preview and export sessions.
        let transcodedURL = cacheDirectory.appendingPathComponent("\(cacheKey)-h264.mp4")
        if !forceTranscode, isUsableProxy(transcodedURL) {
            return transcodedURL
        }

        if !forceTranscode {
            do {
                try run(
                    ffmpegURL: ffmpegURL,
                    arguments: [
                        "-y", "-hide_banner", "-loglevel", "error", "-noautorotate",
                        "-protocol_whitelist", "file", "-i", sourceURL.path,
                        "-map", "0:v:0", "-map", "0:a?",
                        "-c", "copy", "-movflags", "+faststart",
                        outputURL.path
                    ]
                )
                if isUsableProxy(outputURL) {
                    return outputURL
                }
            } catch {
                try? FileManager.default.removeItem(at: outputURL)
            }
        }

        try? FileManager.default.removeItem(at: transcodedURL)

        do {
            try run(
                ffmpegURL: ffmpegURL,
                arguments: [
                    "-y", "-hide_banner", "-loglevel", "error", "-noautorotate",
                    "-protocol_whitelist", "file", "-i", sourceURL.path,
                    "-map", "0:v:0", "-map", "0:a?",
                    "-c:v", "h264_videotoolbox", "-b:v", "30M",
                    "-pix_fmt", "yuv420p", "-fps_mode", "passthrough",
                    "-c:a", "aac", "-b:a", "192k",
                    "-movflags", "+faststart",
                    transcodedURL.path
                ]
            )
        } catch {
            try? FileManager.default.removeItem(at: transcodedURL)
            throw MoviePrintFFmpegProxyError.transcodeFailed(error.localizedDescription)
        }

        guard isUsableProxy(transcodedURL) else {
            try? FileManager.default.removeItem(at: transcodedURL)
            throw MoviePrintFFmpegProxyError.transcodeFailed("FFmpeg did not create a usable MP4 proxy.")
        }
        return transcodedURL
    }

    public static func clearCache() throws {
        let directory = try proxyCacheDirectory()
        if FileManager.default.fileExists(atPath: directory.path) {
            try FileManager.default.removeItem(at: directory)
        }
    }

    public static func invalidateProxies(for sourceURL: URL, fileId: String) throws {
        let directory = try proxyCacheDirectory()
        let key = cacheKey(for: sourceURL)
        for mode in ["remux", "h264"] {
            let cachedURL = directory.appendingPathComponent("\(key)-\(mode).mp4")
            if FileManager.default.fileExists(atPath: cachedURL.path) {
                try FileManager.default.removeItem(at: cachedURL)
            }
        }
    }


    private static func executableURL() throws -> URL {
        if let configuredPath = ProcessInfo.processInfo.environment["MOVIEPRINT_FFMPEG_PATH"],
           FileManager.default.isExecutableFile(atPath: configuredPath) {
            return URL(fileURLWithPath: configuredPath)
        }

        if let resourceURL = Bundle.main.resourceURL {
            let bundledExecutable = resourceURL
                .appendingPathComponent("ffmpeg", isDirectory: true)
                .appendingPathComponent("ffmpeg", isDirectory: false)
            if FileManager.default.isExecutableFile(atPath: bundledExecutable.path) {
                return bundledExecutable
            }
        }

        throw MoviePrintFFmpegProxyError.executableMissing
    }

    private static func proxyCacheDirectory() throws -> URL {
        guard let cachesURL = FileManager.default.urls(
            for: .cachesDirectory,
            in: .userDomainMask
        ).first else {
            throw MoviePrintFFmpegProxyError.transcodeFailed("The macOS cache directory is unavailable.")
        }
        let directory = cachesURL
            .appendingPathComponent("MoviePrint", isDirectory: true)
            .appendingPathComponent("MediaProxies", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory
    }

    private static func cacheKey(for url: URL) -> String {
        let attributes = try? FileManager.default.attributesOfItem(atPath: url.path)
        let size = (attributes?[.size] as? NSNumber)?.stringValue ?? "0"
        let modified = (attributes?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
        // Proxy data belongs to the source file, not to an ephemeral decoder
        // session ID. Exports create temporary sessions per frame, so including
        // fileId here would transcode the same movie again for every thumbnail.
        let source = "\(url.standardizedFileURL.path)|\(size)|\(modified)"
        let digest = SHA256.hash(data: Data(source.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    private static func isUsableProxy(_ url: URL) -> Bool {
        guard let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
              let size = attributes[.size] as? NSNumber else {
            return false
        }
        return size.intValue > 0
    }

    private static func run(ffmpegURL: URL, arguments: [String]) throws {
        let process = Process()
        let errorPipe = Pipe()
        process.executableURL = ffmpegURL
        process.arguments = arguments
        process.standardOutput = FileHandle.nullDevice
        process.standardError = errorPipe

        do {
            try process.run()
        } catch {
            throw MoviePrintFFmpegProxyError.transcodeFailed(error.localizedDescription)
        }

        let errorData = errorPipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else {
            let details = String(data: errorData, encoding: .utf8)?
                .trimmingCharacters(in: .whitespacesAndNewlines)
            throw MoviePrintFFmpegProxyError.transcodeFailed(
                details?.isEmpty == false ? details! : "FFmpeg exited with status \(process.terminationStatus)."
            )
        }
    }
}
