import XCTest
@testable import MoviePrintCore

final class MoviePrintSceneDetectionTests: XCTestCase {
    private func pixels(bgra: [UInt8], count: Int = 16) -> [UInt8] {
        Array(repeating: bgra, count: count).flatMap { $0 }
    }

    func testMeanAverageComparesSaturationRatherThanHue() throws {
        var detector = MoviePrintSceneDetector()
        let red = pixels(bgra: [0, 0, 255, 255])
        let blue = pixels(bgra: [255, 0, 0, 255])

        let first = try detector.analyze(
            bgraPixels: red, width: 4, height: 4, method: .meanAverage, threshold: 20
        )
        let second = try detector.analyze(
            bgraPixels: blue, width: 4, height: 4, method: .meanAverage, threshold: 20
        )

        XCTAssertEqual(first.differenceValue, 255, accuracy: 0.001)
        XCTAssertEqual(second.differenceValue, 0, accuracy: 0.001)
        XCTAssertEqual(first.colorArray, [255, 0, 0])
        XCTAssertFalse(second.isCut)
    }

    func testMeanAverageDetectsSaturationChange() throws {
        var detector = MoviePrintSceneDetector()
        _ = try detector.analyze(
            bgraPixels: pixels(bgra: [0, 0, 255, 255]),
            width: 4, height: 4, method: .meanAverage, threshold: 20
        )
        let grayscale = try detector.analyze(
            bgraPixels: pixels(bgra: [128, 128, 128, 255]),
            width: 4, height: 4, method: .meanAverage, threshold: 20
        )

        XCTAssertEqual(grayscale.differenceValue, 255, accuracy: 0.001)
        XCTAssertTrue(grayscale.isCut)
        XCTAssertEqual(grayscale.colorArray, [128, 128, 128])
    }

    func testHistogramComparesTheCombinedThreeChannelHSVHistogram() throws {
        var detector = MoviePrintSceneDetector()
        let first = try detector.analyze(
            bgraPixels: pixels(bgra: [0, 255, 0, 255]),
            width: 4, height: 4, method: .histogram, threshold: 1
        )
        let repeated = try detector.analyze(
            bgraPixels: pixels(bgra: [0, 255, 0, 255]),
            width: 4, height: 4, method: .histogram, threshold: 1
        )
        let changed = try detector.analyze(
            bgraPixels: pixels(bgra: [0, 0, 255, 255]),
            width: 4, height: 4, method: .histogram, threshold: 1
        )

        XCTAssertEqual(first.differenceValue, 0, accuracy: 0.001)
        XCTAssertEqual(repeated.differenceValue, 0, accuracy: 0.001)
        XCTAssertGreaterThan(changed.differenceValue, 1)
        XCTAssertTrue(changed.isCut)
        XCTAssertEqual(changed.colorArray, [255, 0, 0])
    }

    func testRejectsMismatchedPixelBufferAndNonFiniteThreshold() {
        var detector = MoviePrintSceneDetector()
        XCTAssertThrowsError(try detector.analyze(
            bgraPixels: [0, 0, 0, 255],
            width: 4,
            height: 4,
            method: .meanAverage,
            threshold: 20
        ))
        XCTAssertThrowsError(try detector.analyze(
            bgraPixels: pixels(bgra: [0, 0, 0, 255]),
            width: 4,
            height: 4,
            method: .meanAverage,
            threshold: .infinity
        ))
    }
}
