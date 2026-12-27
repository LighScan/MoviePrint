import Foundation
import XCTest
@testable import MoviePrintCore

final class PNGTextChunkReaderTests: XCTestCase {
    func testReadsTextChunksAndPreservesFirstDuplicateKeyword() throws {
        let data = makePNG([
            makeChunk(type: "tEXt", text: "filePath", value: "%2FMovies%2FFilm.mov"),
            makeChunk(type: "tEXt", text: "filePath", value: "ignored duplicate"),
            makeChunk(type: "tEXt", text: "columnCount", value: "4"),
            makeChunk(type: "IEND", payload: [])
        ])

        XCTAssertEqual(
            try PNGTextChunkReader.readTextChunks(from: data),
            [
                ["keyword": "filePath", "text": "%2FMovies%2FFilm.mov"],
                ["keyword": "columnCount", "text": "4"]
            ]
        )
    }

    func testRejectsAnInvalidPNGSignature() {
        let data = Data([0, 1, 2, 3, 4, 5, 6, 7, 0, 0, 0, 0])
        XCTAssertThrowsError(try PNGTextChunkReader.readTextChunks(from: data)) { error in
            guard case PNGTextChunkReaderError.invalidSignature = error else {
                return XCTFail("Expected invalidSignature, got \(error)")
            }
        }
    }

    func testRejectsAChunkWhoseLengthExceedsTheFile() {
        let signature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
        let truncatedChunk: [UInt8] = [0, 0, 0, 12, 116, 69, 88, 116, 1, 2, 3, 4]
        XCTAssertThrowsError(
            try PNGTextChunkReader.readTextChunks(from: Data(signature + truncatedChunk))
        ) { error in
            guard case PNGTextChunkReaderError.invalidChunkLength = error else {
                return XCTFail("Expected invalidChunkLength, got \(error)")
            }
        }
    }

    func testRejectsPNGWithoutIEND() {
        let data = makePNG([
            makeChunk(type: "tEXt", text: "columnCount", value: "4")
        ])
        XCTAssertThrowsError(try PNGTextChunkReader.readTextChunks(from: data)) { error in
            guard case PNGTextChunkReaderError.missingEndChunk = error else {
                return XCTFail("Expected missingEndChunk, got \(error)")
            }
        }
    }

    private func makePNG(_ chunks: [[UInt8]]) -> Data {
        let signature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
        return Data(signature + chunks.flatMap { $0 })
    }

    private func makeChunk(type: String, text: String, value: String) -> [UInt8] {
        makeChunk(type: type, payload: Array((text + "\0" + value).utf8))
    }

    private func makeChunk(type: String, payload: [UInt8]) -> [UInt8] {
        let length = UInt32(payload.count)
        let typeBytes = Array(type.utf8)
        return [
            UInt8((length >> 24) & 0xff),
            UInt8((length >> 16) & 0xff),
            UInt8((length >> 8) & 0xff),
            UInt8(length & 0xff)
        ] + typeBytes + payload + [0, 0, 0, 0] // test CRC bytes; parser validates bounds only
    }
}
