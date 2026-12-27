import Foundation

public enum PNGTextChunkReaderError: Error, Equatable {
    case invalidSignature
    case invalidChunkLength
    case missingEndChunk
}

public struct PNGTextChunkReader {
    private static let signature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]

    /// Reads PNG tEXt metadata without decoding or copying the image pixels.
    /// The first value for a keyword wins, matching MoviePrint's legacy importer.
    public static func readTextChunks(from data: Data) throws -> [[String: String]] {
        let bytes = [UInt8](data)
        guard bytes.count >= signature.count,
              Array(bytes.prefix(signature.count)) == signature else {
            throw PNGTextChunkReaderError.invalidSignature
        }

        var chunks: [[String: String]] = []
        var offset = signature.count
        var foundEndChunk = false

        while offset + 12 <= bytes.count {
            let length = (Int(bytes[offset]) << 24)
                | (Int(bytes[offset + 1]) << 16)
                | (Int(bytes[offset + 2]) << 8)
                | Int(bytes[offset + 3])
            let type = String(bytes: bytes[offset + 4 ..< offset + 8], encoding: .ascii) ?? ""
            let payloadStart = offset + 8
            let payloadEnd = payloadStart + length

            guard payloadEnd <= bytes.count - 4 else {
                throw PNGTextChunkReaderError.invalidChunkLength
            }

            if type == "tEXt" {
                let payload = Array(bytes[payloadStart ..< payloadEnd])
                if let separator = payload.firstIndex(of: 0),
                   let keyword = String(bytes: payload[..<separator], encoding: .isoLatin1),
                   let value = String(bytes: payload[(separator + 1)...], encoding: .isoLatin1),
                   !chunks.contains(where: { $0["keyword"] == keyword }) {
                    chunks.append(["keyword": keyword, "text": value])
                }
            }

            offset = payloadEnd + 4 // skip the chunk CRC
            if type == "IEND" {
                foundEndChunk = true
                break
            }
        }

        guard foundEndChunk else {
            throw PNGTextChunkReaderError.missingEndChunk
        }
        return chunks
    }
}
