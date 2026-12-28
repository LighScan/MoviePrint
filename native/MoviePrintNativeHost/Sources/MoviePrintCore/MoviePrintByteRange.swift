import Foundation

public struct MoviePrintByteRange: Equatable, Sendable {
    public let start: Int64
    public let end: Int64

    public var length: Int64 { end - start + 1 }

    public init(start: Int64, end: Int64) {
        self.start = start
        self.end = end
    }

    /// Parses one HTTP byte range. A nil header means the complete resource.
    /// Multiple ranges are intentionally rejected; HTML5 video playback only
    /// requires single-range seeking.
    public static func parse(_ headerValue: String?, resourceSize: Int64) throws -> MoviePrintByteRange? {
        guard resourceSize > 0 else {
            throw MoviePrintByteRangeError.invalidRange
        }
        guard let headerValue else { return nil }

        let header = headerValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let separator = header.firstIndex(of: "="),
              header[..<separator].lowercased() == "bytes" else {
            throw MoviePrintByteRangeError.invalidRange
        }

        let specification = header[header.index(after: separator)...]
        guard !specification.contains(",") else {
            throw MoviePrintByteRangeError.invalidRange
        }

        let parts = specification.split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 2 else {
            throw MoviePrintByteRangeError.invalidRange
        }

        if parts[0].isEmpty {
            guard let suffixLength = Int64(parts[1]), suffixLength > 0 else {
                throw MoviePrintByteRangeError.invalidRange
            }
            return MoviePrintByteRange(
                start: max(0, resourceSize - suffixLength),
                end: resourceSize - 1
            )
        }

        guard let start = Int64(parts[0]), start >= 0, start < resourceSize else {
            throw MoviePrintByteRangeError.invalidRange
        }

        if parts[1].isEmpty {
            return MoviePrintByteRange(start: start, end: resourceSize - 1)
        }

        guard let requestedEnd = Int64(parts[1]), requestedEnd >= start else {
            throw MoviePrintByteRangeError.invalidRange
        }

        return MoviePrintByteRange(start: start, end: min(requestedEnd, resourceSize - 1))
    }
}

public enum MoviePrintByteRangeError: Error, Equatable {
    case invalidRange
}
