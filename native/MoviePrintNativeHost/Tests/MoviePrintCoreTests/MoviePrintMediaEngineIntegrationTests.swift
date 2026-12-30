import XCTest
@testable import MoviePrintCore

final class MoviePrintMediaEngineIntegrationTests: XCTestCase {
    private var sampleMovieURL: URL {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("resources/test_files/test_movie_1.mp4")
    }

    func testRepeatedOpensKeepTheActiveDecoderAvailable() async throws {
        let engine = MoviePrintMediaEngine()
        let path = sampleMovieURL.path
        let fileId = "concurrent-import"
        try await engine.openSession(fileId: fileId, filePath: path)
        let transform = MoviePrintTransform()
        let request = try MoviePrintFrameCaptureRequest(
            fileId: fileId, frameNumber: 0, useRatio: false, frameSize: 128,
            imageFormat: .jpg, jpegQuality: 85, transformObject: transform, useAspectRatio: false
        )
        try await withThrowingTaskGroup(of: Void.self) { group in
            for _ in 0..<8 {
                group.addTask { _ = try await engine.openSession(fileId: fileId, filePath: path) }
                group.addTask {
                    let frame = try await engine.readFrame(request, transform: transform)
                    XCTAssertFalse(frame.data.isEmpty)
                }
            }
            try await group.waitForAll()
        }
        await engine.closeSession(fileId: fileId)
    }

    func testNativeMediaEngineOpensReadsAndScansTheBundledVideoFixture() async throws {
        XCTAssertTrue(
            FileManager.default.fileExists(atPath: sampleMovieURL.path),
            "The native media integration fixture must be present in the repository."
        )

        let engine = MoviePrintMediaEngine()
        let fileId = "native-media-integration-fixture"
        let metadata = try await engine.openSession(
            fileId: fileId,
            filePath: sampleMovieURL.path
        )

        XCTAssertGreaterThan(metadata.frameCount, 0)
        XCTAssertGreaterThan(metadata.width, 0)
        XCTAssertGreaterThan(metadata.height, 0)
        XCTAssertGreaterThan(metadata.fps, 0)
        XCTAssertGreaterThan(metadata.duration, 0)

        let transform = MoviePrintTransform()
        let request = try MoviePrintFrameCaptureRequest(
            fileId: fileId,
            frameNumber: 0,
            useRatio: false,
            frameSize: 320,
            imageFormat: .jpg,
            jpegQuality: 85,
            transformObject: transform,
            useAspectRatio: false
        )
        let firstFrame = try await engine.readFrame(request, transform: transform)
        XCTAssertFalse(firstFrame.data.isEmpty)
        XCTAssertEqual(firstFrame.mimeType, "image/jpeg")
        XCTAssertGreaterThan(firstFrame.width, 0)
        XCTAssertGreaterThan(firstFrame.height, 0)

        let scan = try await engine.scanScenes(
            fileId: fileId,
            filePath: sampleMovieURL.path,
            sheetId: "native-media-integration-sheet",
            useRatio: false,
            threshold: 6,
            transform: transform,
            detectionMethod: .meanAverage,
            progress: { _ in
                await engine.cancelSceneScan(fileId: fileId)
            }
        )
        XCTAssertTrue(scan.cancelled)
        XCTAssertGreaterThan(scan.frameCount, 0)
        XCTAssertEqual(scan.records.count, scan.frameCount)
        XCTAssertEqual(scan.records.first?.frameNumber, 0)

        await engine.closeSession(fileId: fileId)
    }

    func testClosingSessionCancelsAnInProgressSceneScan() async throws {
        let engine = MoviePrintMediaEngine()
        let fileId = "native-close-active-scene-scan"
        _ = try await engine.openSession(
            fileId: fileId,
            filePath: sampleMovieURL.path
        )

        let result = try await engine.scanScenes(
            fileId: fileId,
            filePath: sampleMovieURL.path,
            sheetId: "native-close-active-scene-scan-sheet",
            useRatio: false,
            threshold: 6,
            transform: MoviePrintTransform(),
            detectionMethod: .meanAverage,
            progress: { _ in
                await engine.closeSession(fileId: fileId)
            }
        )

        XCTAssertTrue(result.cancelled)
        XCTAssertGreaterThan(result.frameCount, 0)
        do {
            _ = try await engine.metadata(fileId: fileId)
            XCTFail("Closing the session should remove its media metadata.")
        } catch MoviePrintMediaEngineError.sessionNotFound {
            // Expected: closing a media session also cancels its active scan.
        }
    }

    func testRatioBasedFadeDetectionCanReadTheFinalDecodableFrame() async throws {
        let engine = MoviePrintMediaEngine()
        let fileId = "native-ratio-fade-detection-fixture"
        let metadata = try await engine.openSession(
            fileId: fileId,
            filePath: sampleMovieURL.path
        )

        let points = try await engine.detectInOutPoints(
            fileId: fileId,
            useRatio: true,
            searchLength: 300,
            threshold: 20
        )

        XCTAssertGreaterThanOrEqual(points.fadeInPoint, 0)
        XCTAssertLessThan(points.fadeInPoint, metadata.frameCount)
        XCTAssertGreaterThanOrEqual(points.fadeOutPoint, 0)
        XCTAssertLessThan(points.fadeOutPoint, metadata.frameCount)
        await engine.closeSession(fileId: fileId)
    }

    func testFFmpegFallbackOpensAndReadsMatroskaVideo() async throws {
        let matroskaURL = sampleMovieURL
            .deletingLastPathComponent()
            .appendingPathComponent("test_movie_1.mkv")
        try XCTSkipUnless(
            FileManager.default.fileExists(atPath: matroskaURL.path),
            "The workflow generates the Matroska fixture with the bundled FFmpeg binary."
        )

        let engine = MoviePrintMediaEngine()
        let fileId = "native-matroska-integration-fixture"
        let metadata = try await engine.openSession(
            fileId: fileId,
            filePath: matroskaURL.path
        )

        XCTAssertGreaterThan(metadata.frameCount, 0)
        XCTAssertGreaterThan(metadata.width, 0)
        XCTAssertGreaterThan(metadata.height, 0)
        XCTAssertGreaterThan(metadata.duration, 0)
        let playbackURL = try await engine.playbackURL(fileId: fileId, filePath: matroskaURL.path)
        XCTAssertEqual(playbackURL.pathExtension.lowercased(), "mp4")
        XCTAssertTrue(FileManager.default.fileExists(atPath: playbackURL.path))

        let transform = MoviePrintTransform()
        let request = try MoviePrintFrameCaptureRequest(
            fileId: fileId,
            frameNumber: 0,
            useRatio: false,
            frameSize: 320,
            imageFormat: .jpg,
            jpegQuality: 85,
            transformObject: transform,
            useAspectRatio: false
        )
        let frame = try await engine.readFrame(request, transform: transform)
        XCTAssertFalse(frame.data.isEmpty)
        XCTAssertEqual(frame.mimeType, "image/jpeg")

        // Import requests a full-resolution midpoint poster immediately after opening.
        let posterRequest = try MoviePrintFrameCaptureRequest(
            fileId: fileId, frameNumber: metadata.frameCount / 2, useRatio: false,
            frameSize: 0, imageFormat: .jpg, jpegQuality: 95,
            transformObject: transform, useAspectRatio: false
        )
        let poster = try await engine.readFrame(posterRequest, transform: transform)
        XCTAssertFalse(poster.data.isEmpty)

        // Reusing a MoviePrint file ID for a replacement movie must not return
        // the first movie's stale registered HTML5 playback URL.
        let replacementPlaybackURL = try await engine.playbackURL(
            fileId: fileId,
            filePath: sampleMovieURL.path
        )
        XCTAssertEqual(replacementPlaybackURL.standardizedFileURL, sampleMovieURL.standardizedFileURL)

        await engine.closeSession(fileId: fileId)
    }


    func testProxyCacheIsSharedAcrossTemporarySessionIdentifiers() throws {
        let matroskaURL = sampleMovieURL
            .deletingLastPathComponent()
            .appendingPathComponent("test_movie_1.mkv")
        try XCTSkipUnless(
            FileManager.default.fileExists(atPath: matroskaURL.path),
            "The workflow generates the Matroska fixture with the bundled FFmpeg binary."
        )

        defer {
            try? MoviePrintFFmpegProxy.invalidateProxies(
                for: matroskaURL,
                fileId: "native-proxy-cache-first-session"
            )
        }

        let firstProxy = try MoviePrintFFmpegProxy.prepareProxy(
            for: matroskaURL,
            fileId: "native-proxy-cache-first-session"
        )
        let secondProxy = try MoviePrintFFmpegProxy.prepareProxy(
            for: matroskaURL,
            fileId: "native-proxy-cache-second-session"
        )

        XCTAssertEqual(
            firstProxy.standardizedFileURL,
            secondProxy.standardizedFileURL,
            "Temporary per-frame export sessions must reuse the same source proxy."
        )
    }

    func testInvalidCachedProxyIsRegenerated() async throws {
        let matroskaURL = sampleMovieURL
            .deletingLastPathComponent()
            .appendingPathComponent("test_movie_1.mkv")
        try XCTSkipUnless(
            FileManager.default.fileExists(atPath: matroskaURL.path),
            "The workflow generates the Matroska fixture with the bundled FFmpeg binary."
        )

        let engine = MoviePrintMediaEngine()
        let fileId = "native-invalid-proxy-cache-fixture"
        defer {
            try? MoviePrintFFmpegProxy.invalidateProxies(for: matroskaURL, fileId: fileId)
        }

        _ = try await engine.openSession(fileId: fileId, filePath: matroskaURL.path)
        let cachedProxyURL = try await engine.playbackURL(fileId: fileId, filePath: matroskaURL.path)
        await engine.closeSession(fileId: fileId)

        // Simulate an interrupted conversion leaving a non-empty but invalid MP4.
        try Data("incomplete".utf8).write(to: cachedProxyURL, options: .atomic)

        let metadata = try await engine.openSession(fileId: fileId, filePath: matroskaURL.path)
        XCTAssertGreaterThan(metadata.frameCount, 0)
        let rebuiltProxyURL = try await engine.playbackURL(fileId: fileId, filePath: matroskaURL.path)
        let rebuiltData = try Data(contentsOf: rebuiltProxyURL)
        XCTAssertGreaterThan(rebuiltData.count, "incomplete".utf8.count)

        let transform = MoviePrintTransform()
        let request = try MoviePrintFrameCaptureRequest(
            fileId: fileId,
            frameNumber: 0,
            useRatio: false,
            frameSize: 320,
            imageFormat: .jpg,
            jpegQuality: 85,
            transformObject: transform,
            useAspectRatio: false
        )
        let frame = try await engine.readFrame(request, transform: transform)
        XCTAssertFalse(frame.data.isEmpty)
        await engine.closeSession(fileId: fileId)
    }

    func testFFmpegFallbackOpensAndReadsLegacyVideoContainers() async throws {
        let fixtureDirectory = sampleMovieURL.deletingLastPathComponent()
        let engine = MoviePrintMediaEngine()

        for fileExtension in ["ogg", "vob", "divx"] {
            let videoURL = fixtureDirectory.appendingPathComponent("test_movie_1.\(fileExtension)")
            XCTAssertTrue(
                FileManager.default.fileExists(atPath: videoURL.path),
                "The workflow must generate the .\(fileExtension) integration fixture."
            )
            XCTAssertTrue(MoviePrintFFmpegProxy.requiresProxy(for: videoURL))

            let fileId = "native-\(fileExtension)-integration-fixture"
            let metadata = try await engine.openSession(fileId: fileId, filePath: videoURL.path)
            XCTAssertGreaterThan(metadata.frameCount, 0)
            XCTAssertGreaterThan(metadata.width, 0)
            XCTAssertGreaterThan(metadata.height, 0)
            XCTAssertGreaterThan(metadata.duration, 0)

            let transform = MoviePrintTransform()
            let request = try MoviePrintFrameCaptureRequest(
                fileId: fileId,
                frameNumber: 0,
                useRatio: false,
                frameSize: 320,
                imageFormat: .jpg,
                jpegQuality: 85,
                transformObject: transform,
                useAspectRatio: false
            )
            let frame = try await engine.readFrame(request, transform: transform)
            XCTAssertFalse(frame.data.isEmpty, "The .\(fileExtension) fixture must yield a decoded frame.")
            await engine.closeSession(fileId: fileId)
        }
    }

    func testFFmpegCanTranscodeMatroskaToAVFoundationCompatibleVideo() async throws {
        let matroskaURL = sampleMovieURL
            .deletingLastPathComponent()
            .appendingPathComponent("test_movie_1.mkv")
        try XCTSkipUnless(
            FileManager.default.fileExists(atPath: matroskaURL.path),
            "The workflow generates the Matroska fixture with the bundled FFmpeg binary."
        )

        let proxyURL = try MoviePrintFFmpegProxy.prepareProxy(
            for: matroskaURL,
            fileId: "native-matroska-transcode-fixture",
            forceTranscode: true
        )
        XCTAssertTrue(FileManager.default.fileExists(atPath: proxyURL.path))
        XCTAssertGreaterThan(
            (try FileManager.default.attributesOfItem(atPath: proxyURL.path)[.size] as? NSNumber)?.intValue ?? 0,
            0
        )

        let engine = MoviePrintMediaEngine()
        let metadata = try await engine.openSession(
            fileId: "native-matroska-transcoded-session",
            filePath: proxyURL.path
        )
        XCTAssertGreaterThan(metadata.frameCount, 0)
        let transform = MoviePrintTransform()
        let request = try MoviePrintFrameCaptureRequest(
            fileId: "native-matroska-transcoded-session",
            frameNumber: 0,
            useRatio: false,
            frameSize: 320,
            imageFormat: .jpg,
            jpegQuality: 85,
            transformObject: transform,
            useAspectRatio: false
        )
        let frame = try await engine.readFrame(request, transform: transform)
        XCTAssertFalse(frame.data.isEmpty)
        await engine.closeSession(fileId: "native-matroska-transcoded-session")
    }
}
