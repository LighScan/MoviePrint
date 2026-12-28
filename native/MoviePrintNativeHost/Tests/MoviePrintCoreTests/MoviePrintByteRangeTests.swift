import XCTest
@testable import MoviePrintCore

final class MoviePrintByteRangeTests: XCTestCase {
    func testMissingRangeRepresentsTheCompleteResource() throws {
        XCTAssertNil(try MoviePrintByteRange.parse(nil, resourceSize: 100))
    }

    func testParsesClosedRange() throws {
        XCTAssertEqual(
            try MoviePrintByteRange.parse("bytes=10-29", resourceSize: 100),
            MoviePrintByteRange(start: 10, end: 29)
        )
    }

    func testParsesOpenEndedRange() throws {
        XCTAssertEqual(
            try MoviePrintByteRange.parse("bytes=40-", resourceSize: 100),
            MoviePrintByteRange(start: 40, end: 99)
        )
    }

    func testParsesSuffixRange() throws {
        XCTAssertEqual(
            try MoviePrintByteRange.parse("bytes=-12", resourceSize: 100),
            MoviePrintByteRange(start: 88, end: 99)
        )
    }

    func testClampsRangeEndToResourceSize() throws {
        XCTAssertEqual(
            try MoviePrintByteRange.parse("bytes=90-120", resourceSize: 100),
            MoviePrintByteRange(start: 90, end: 99)
        )
    }

    func testRejectsInvalidAndMultipleRanges() {
        for value in ["items=0-1", "bytes=-0", "bytes=100-101", "bytes=20-10", "bytes=1-2,4-5", "bytes=abc-def"] {
            XCTAssertThrowsError(try MoviePrintByteRange.parse(value, resourceSize: 100), value)
        }
    }

    func testRejectsAnEmptyResource() {
        XCTAssertThrowsError(try MoviePrintByteRange.parse(nil, resourceSize: 0))
    }
}
