import Foundation

public enum MoviePrintSceneDetectorError: Error, Equatable {
    case invalidPixelBuffer
}

public struct MoviePrintSceneFrameAnalysis: Equatable, Sendable {
    public let differenceValue: Double
    public let colorArray: [Int]
    public let isCut: Bool

    public var meanColorJSON: String {
        "[\(colorArray[0]),\(colorArray[1]),\(colorArray[2])]"
    }
}

/// Stateful port of MoviePrint's two existing shot-detection methods.
///
/// Frames must be transformed and resized to a 240px maximum before being
/// passed in. Pixel bytes are BGRA8, matching the native Core Image pipeline.
public struct MoviePrintSceneDetector {
    private static let histogramBins = 32
    private static let histogramBinCount = histogramBins * histogramBins * histogramBins

    private var previousSaturationMean: Double?
    private var previousHistogram: [Double]?

    public init() {}

    public mutating func analyze(
        bgraPixels: [UInt8],
        width: Int,
        height: Int,
        method: MoviePrintShotDetectionMethod,
        threshold: Double
    ) throws -> MoviePrintSceneFrameAnalysis {
        guard width > 0, height > 0,
              width <= Int.max / height,
              width * height <= Int.max / 4,
              bgraPixels.count == width * height * 4,
              threshold.isFinite else {
            throw MoviePrintSceneDetectorError.invalidPixelBuffer
        }

        let pixelCount = width * height
        var hueTotal = 0.0
        var saturationTotal = 0.0
        var valueTotal = 0.0
        var blueTotal = 0.0
        var greenTotal = 0.0
        var redTotal = 0.0
        var histogram = method == .histogram
            ? [Double](repeating: 0, count: Self.histogramBinCount)
            : []

        for offset in stride(from: 0, to: bgraPixels.count, by: 4) {
            let blue = Int(bgraPixels[offset])
            let green = Int(bgraPixels[offset + 1])
            let red = Int(bgraPixels[offset + 2])
            blueTotal += Double(blue)
            greenTotal += Double(green)
            redTotal += Double(red)

            let hsv = Self.openCVHSV(blue: blue, green: green, red: red)
            hueTotal += Double(hsv.hue)
            saturationTotal += Double(hsv.saturation)
            valueTotal += Double(hsv.value)

            if method == .histogram {
                let hueBin = min(Self.histogramBins - 1, hsv.hue / 8)
                let saturationBin = min(Self.histogramBins - 1, hsv.saturation / 8)
                let valueBin = min(Self.histogramBins - 1, hsv.value / 8)
                let index = (hueBin * Self.histogramBins + saturationBin) * Self.histogramBins + valueBin
                histogram[index] += 1
            }
        }

        let count = Double(pixelCount)
        let meanHue = hueTotal / count
        let meanSaturation = saturationTotal / count
        let meanValue = valueTotal / count

        let differenceValue: Double
        let colorArray: [Int]
        switch method {
        case .meanAverage:
            // The original uses HSV mean().y, i.e. saturation, not hue or value.
            // Its first-frame comparison is against a zero-initialised Vec.
            differenceValue = abs(meanSaturation - (previousSaturationMean ?? 0))
            previousSaturationMean = meanSaturation
            colorArray = MoviePrintLegacyHSVColor.rgb(
                hue: meanHue,
                saturation: meanSaturation,
                value: meanValue
            )

        case .histogram:
            let squaredNorm = histogram.reduce(0.0) { $0 + ($1 * $1) }
            let norm = sqrt(squaredNorm)
            let normalizedHistogram = norm > 0
                ? histogram.map { $0 / norm }
                : histogram

            if let previousHistogram {
                var chiSquareAlternative = 0.0
                for index in 0..<Self.histogramBinCount {
                    let current = normalizedHistogram[index]
                    let previous = previousHistogram[index]
                    let denominator = current + previous
                    if denominator > 0 {
                        let difference = current - previous
                        chiSquareAlternative += 2.0 * difference * difference / denominator
                    }
                }
                differenceValue = chiSquareAlternative
            } else {
                // OpenCV compares the first histogram with itself.
                differenceValue = 0
            }
            previousHistogram = normalizedHistogram

            // Store an RGB colour for the timeline. The original histogram
            // branch read the BGR Scalar members in a non-RGB order.
            // Preserve the original histogram branch's colour tuple:
            // the legacy code stored OpenCV Scalar.y, Scalar.x and Scalar.w
            // from a BGR mean (including the zero alpha member).
            colorArray = [
                Int((greenTotal / count).rounded()),
                Int((blueTotal / count).rounded()),
                0
            ]
        }

        return MoviePrintSceneFrameAnalysis(
            differenceValue: differenceValue,
            colorArray: colorArray,
            isCut: differenceValue >= threshold
        )
    }

    private static func openCVHSV(blue: Int, green: Int, red: Int) -> (hue: Int, saturation: Int, value: Int) {
        let redValue = Double(red)
        let greenValue = Double(green)
        let blueValue = Double(blue)
        let maximum = max(redValue, greenValue, blueValue)
        let minimum = min(redValue, greenValue, blueValue)
        let delta = maximum - minimum

        var hueDegrees = 0.0
        if delta > 0 {
            if maximum == redValue {
                hueDegrees = 60.0 * ((greenValue - blueValue) / delta).truncatingRemainder(dividingBy: 6.0)
            } else if maximum == greenValue {
                hueDegrees = 60.0 * (((blueValue - redValue) / delta) + 2.0)
            } else {
                hueDegrees = 60.0 * (((redValue - greenValue) / delta) + 4.0)
            }
            if hueDegrees < 0 {
                hueDegrees += 360.0
            }
        }

        // OpenCV's 8-bit BGR-to-HSV representation stores H in 0...179.
        let hue = Int((hueDegrees / 2.0).rounded()) % 180
        let saturation = maximum > 0
            ? Int(((delta / maximum) * 255.0).rounded())
            : 0
        return (hue, saturation, Int(maximum.rounded()))
    }
}
