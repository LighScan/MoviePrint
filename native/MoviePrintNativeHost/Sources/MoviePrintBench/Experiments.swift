import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers
import Vision
import MoviePrintCore

/// Isolated probes only. Neither diagnostic writes a sheet or changes project metadata.
enum Experiments {
    static func run(_ frames: [Data], vision: Bool, jpeg: Bool) throws {
        if vision {
            let start = ContinuousClock.now
            var faces = 0
            for data in frames {
                try autoreleasepool {
                    let request = VNDetectFaceLandmarksRequest()
                    try VNImageRequestHandler(data: data).perform([request])
                    faces += request.results?.count ?? 0
                }
            }
            print("vision_frames=\(frames.count) faces=\(faces) duration=\(start.duration(to: .now))")
        }
        if jpeg {
            let start = ContinuousClock.now
            // Measure just the grid rasterization and encoding cost for a 4x4 sheet.
            guard let context = CGContext(data: nil, width: 4096, height: 2304, bitsPerComponent: 8,
                                          bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
            else { throw MoviePrintMediaEngineError.frameEncodingFailed }
            for (index, data) in frames.enumerated() {
                guard let source = CGImageSourceCreateWithData(data as CFData, nil),
                      let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
                else { throw MoviePrintMediaEngineError.frameEncodingFailed }
                context.draw(image, in: CGRect(x: index % 4 * 1024, y: (3 - index / 4) * 576, width: 1024, height: 576))
            }
            let bytes = NSMutableData()
            guard let grid = context.makeImage(),
                  let destination = CGImageDestinationCreateWithData(bytes, UTType.jpeg.identifier as CFString, 1, nil)
            else { throw MoviePrintMediaEngineError.frameEncodingFailed }
            CGImageDestinationAddImage(destination, grid, [kCGImageDestinationLossyCompressionQuality: 0.95] as CFDictionary)
            guard CGImageDestinationFinalize(destination) else { throw MoviePrintMediaEngineError.frameEncodingFailed }
            print("jpeg_frames=\(frames.count) bytes=\(bytes.length) duration=\(start.duration(to: .now))")
        }
    }
}
