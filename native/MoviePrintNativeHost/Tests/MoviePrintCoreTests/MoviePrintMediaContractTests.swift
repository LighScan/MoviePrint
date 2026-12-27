import Foundation
import XCTest
@testable import MoviePrintCore

final class MoviePrintMediaContractTests: XCTestCase {
    func testDecodesLegacyTransformObjectAndPreservesRotationValues() throws {
        let source = """
        {
          "rotationFlag": 0,
          "cropTop": 12,
          "cropBottom": 5,
          "cropLeft": 8,
          "cropRight": 3,
          "aspectRatioInv": 0.5625
        }
        """.data(using: .utf8)!

        let transform = try JSONDecoder().decode(MoviePrintTransform.self, from: source)
        XCTAssertEqual(transform, MoviePrintTransform(
            rotationFlag: .clockwise90,
            cropTop: 12,
            cropBottom: 5,
            cropLeft: 8,
            cropRight: 3,
            aspectRatioInv: 0.5625
        ))
        XCTAssertEqual(MoviePrintRotationFlag.none.rawValue, 3)
        XCTAssertEqual(MoviePrintRotationFlag.rotate180.rawValue, 1)
        XCTAssertEqual(MoviePrintRotationFlag.counterClockwise90.rawValue, 2)
    }

    func testMissingTransformValuesUseLegacyDefaults() throws {
        let transform = try JSONDecoder().decode(
            MoviePrintTransform.self,
            from: Data("{}".utf8)
        )
        XCTAssertEqual(transform, MoviePrintTransform())
    }

    func testFrameRequestUsesOriginalSizeZeroConventionAndRoundTrips() throws {
        let request = try MoviePrintFrameCaptureRequest(
            fileId: "file-1",
            frameNumber: 145,
            useRatio: true,
            frameSize: 0,
            imageFormat: .jpg,
            jpegQuality: 95,
            transformObject: MoviePrintTransform(rotationFlag: .rotate180),
            useAspectRatio: true
        )
        let data = try JSONEncoder().encode(request)
        XCTAssertEqual(try JSONDecoder().decode(MoviePrintFrameCaptureRequest.self, from: data), request)
        XCTAssertEqual(request.frameSize, 0)
    }

    func testLegacyHSVThumbnailColorConversionMatchesPrimaryColors() {
        XCTAssertEqual(MoviePrintLegacyHSVColor.rgb(hue: 0, saturation: 255, value: 255), [255, 0, 0])
        XCTAssertEqual(MoviePrintLegacyHSVColor.rgb(hue: 60, saturation: 255, value: 255), [0, 255, 0])
        XCTAssertEqual(MoviePrintLegacyHSVColor.rgb(hue: 120, saturation: 255, value: 255), [0, 0, 255])
        XCTAssertEqual(MoviePrintLegacyHSVColor.rgb(hue: 0, saturation: 0, value: 128), [128, 128, 128])
    }

    func testPreservesSavedShotDetectionMethodNames() {
        XCTAssertEqual(MoviePrintShotDetectionMethod.meanAverage.rawValue, "meanAverage")
        XCTAssertEqual(MoviePrintShotDetectionMethod.histogram.rawValue, "histogram")
    }

    func testRejectsInvalidFrameRequests() {
        XCTAssertThrowsError(try MoviePrintFrameCaptureRequest(
            fileId: "file-1",
            frameNumber: -1,
            useRatio: false,
            frameSize: 160,
            imageFormat: .jpg
        ))
        XCTAssertThrowsError(try MoviePrintFrameCaptureRequest(
            fileId: "file-1",
            frameNumber: 10,
            useRatio: false,
            frameSize: -1,
            imageFormat: .jpg
        ))
        XCTAssertThrowsError(try MoviePrintFrameCaptureRequest(
            fileId: "file-1",
            frameNumber: 10,
            useRatio: false,
            frameSize: 160,
            imageFormat: .jpg,
            jpegQuality: 0
        ))
    }

    func testSourceMetadataAndSceneRangesAreValidated() throws {
        XCTAssertEqual(
            try MoviePrintSourceMetadata(frameCount: 100, width: 1920, height: 1080, fps: 25, fourCC: "avc1").width,
            1920
        )
        XCTAssertThrowsError(
            try MoviePrintSourceMetadata(frameCount: -1, width: 1920, height: 1080, fps: 25, fourCC: "avc1")
        )
        XCTAssertEqual(
            try MoviePrintScene(fileId: "file-1", sheetId: "sheet-1", start: 5, length: 10, colorArray: [255, 80, 6]).length,
            10
        )
        XCTAssertThrowsError(
            try MoviePrintScene(fileId: "file-1", sheetId: "sheet-1", start: 5, length: 0, colorArray: [0, 0, 0])
        )
        XCTAssertThrowsError(
            try MoviePrintScene(fileId: "file-1", sheetId: "sheet-1", start: 5, length: 10, colorArray: [256, 0, 0])
        )
    }
}
