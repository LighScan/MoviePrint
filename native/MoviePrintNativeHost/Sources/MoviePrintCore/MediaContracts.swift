import Foundation

/// Rotation values are persisted in existing Redux MoviePrint projects.
/// Do not renumber these cases.
public enum MoviePrintRotationFlag: Int, Codable, Equatable, Sendable {
    case clockwise90 = 0
    case rotate180 = 1
    case counterClockwise90 = 2
    case none = 3
}

/// Matches the transformObject shape stored in Redux and embedded PNG/JSON exports.
public struct MoviePrintTransform: Codable, Equatable, Sendable {
    public var rotationFlag: MoviePrintRotationFlag
    public var cropTop: Double
    public var cropBottom: Double
    public var cropLeft: Double
    public var cropRight: Double
    public var aspectRatioInv: Double?

    public init(
        rotationFlag: MoviePrintRotationFlag = .none,
        cropTop: Double = 0,
        cropBottom: Double = 0,
        cropLeft: Double = 0,
        cropRight: Double = 0,
        aspectRatioInv: Double? = nil
    ) {
        self.rotationFlag = rotationFlag
        self.cropTop = cropTop
        self.cropBottom = cropBottom
        self.cropLeft = cropLeft
        self.cropRight = cropRight
        self.aspectRatioInv = aspectRatioInv
    }

    private enum CodingKeys: String, CodingKey {
        case rotationFlag
        case cropTop
        case cropBottom
        case cropLeft
        case cropRight
        case aspectRatioInv
    }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        rotationFlag = try values.decodeIfPresent(MoviePrintRotationFlag.self, forKey: .rotationFlag) ?? .none
        cropTop = try values.decodeIfPresent(Double.self, forKey: .cropTop) ?? 0
        cropBottom = try values.decodeIfPresent(Double.self, forKey: .cropBottom) ?? 0
        cropLeft = try values.decodeIfPresent(Double.self, forKey: .cropLeft) ?? 0
        cropRight = try values.decodeIfPresent(Double.self, forKey: .cropRight) ?? 0
        aspectRatioInv = try values.decodeIfPresent(Double.self, forKey: .aspectRatioInv)
    }
}

/// Keep the exact method identifiers written into user settings.
/// Converts the legacy OpenCV mean-HSV tuple (H in 0...180, S/V in 0...255)
/// into the RGB array stored on MoviePrint thumbnails.
public enum MoviePrintLegacyHSVColor {
    public static func rgb(hue: Double, saturation: Double, value: Double) -> [Int] {
        let clampedHue = min(180.0, max(0.0, hue))
        let clampedSaturation = min(255.0, max(0.0, saturation))
        let clampedValue = min(255.0, max(0.0, value))
        let sector = floor((clampedHue / 180.0) * 6.0)
        let fraction = (clampedHue / 180.0) * 6.0 - sector
        let p = (clampedValue / 255.0) * (1.0 - clampedSaturation / 255.0)
        let q = (clampedValue / 255.0) * (1.0 - fraction * (clampedSaturation / 255.0))
        let t = (clampedValue / 255.0) * (1.0 - (1.0 - fraction) * (clampedSaturation / 255.0))

        let red: Double
        let green: Double
        let blue: Double
        switch Int(sector).quotientAndRemainder(dividingBy: 6).remainder {
        case 0:
            red = clampedValue / 255.0; green = t; blue = p
        case 1:
            red = q; green = clampedValue / 255.0; blue = p
        case 2:
            red = p; green = clampedValue / 255.0; blue = t
        case 3:
            red = p; green = q; blue = clampedValue / 255.0
        case 4:
            red = t; green = p; blue = clampedValue / 255.0
        case 5:
            red = clampedValue / 255.0; green = p; blue = q
        default:
            red = 0; green = 0; blue = 0
        }
        return [
            Int((red * 255.0).rounded()),
            Int((green * 255.0).rounded()),
            Int((blue * 255.0).rounded())
        ]
    }
}

public enum MoviePrintShotDetectionMethod: String, Codable, Equatable, Sendable {
    case meanAverage
    case histogram
}

public enum MoviePrintImageFormat: String, Codable, Equatable, Sendable {
    case jpg
    case png
}

/// Frame sizes retain the legacy convention: 0 means no resize (original pixels).
public struct MoviePrintFrameCaptureRequest: Codable, Equatable, Sendable {
    public let fileId: String
    public let frameNumber: Int
    public let useRatio: Bool
    public let frameSize: Int
    public let imageFormat: MoviePrintImageFormat
    public let jpegQuality: Int
    public let transformObject: MoviePrintTransform
    public let useAspectRatio: Bool

    public init(
        fileId: String,
        frameNumber: Int,
        useRatio: Bool,
        frameSize: Int,
        imageFormat: MoviePrintImageFormat,
        jpegQuality: Int = 95,
        transformObject: MoviePrintTransform = MoviePrintTransform(),
        useAspectRatio: Bool = false
    ) throws {
        guard !fileId.isEmpty else {
            throw MoviePrintMediaContractError.emptyFileIdentifier
        }
        guard frameNumber >= 0 else {
            throw MoviePrintMediaContractError.negativeFrameNumber
        }
        guard frameSize >= 0 else {
            throw MoviePrintMediaContractError.negativeFrameSize
        }
        guard (1...100).contains(jpegQuality) else {
            throw MoviePrintMediaContractError.invalidJPEGQuality
        }
        self.fileId = fileId
        self.frameNumber = frameNumber
        self.useRatio = useRatio
        self.frameSize = frameSize
        self.imageFormat = imageFormat
        self.jpegQuality = jpegQuality
        self.transformObject = transformObject
        self.useAspectRatio = useAspectRatio
    }
}

public struct MoviePrintSourceMetadata: Codable, Equatable, Sendable {
    public let frameCount: Int
    public let width: Int
    public let height: Int
    public let fps: Double
    public let fourCC: String

    public init(frameCount: Int, width: Int, height: Int, fps: Double, fourCC: String) throws {
        guard frameCount >= 0, width > 0, height > 0, fps.isFinite, fps >= 0 else {
            throw MoviePrintMediaContractError.invalidSourceMetadata
        }
        self.frameCount = frameCount
        self.width = width
        self.height = height
        self.fps = fps
        self.fourCC = fourCC
    }
}

public struct MoviePrintScene: Codable, Equatable, Sendable {
    public let fileId: String
    public let sheetId: String
    public let start: Int
    public let length: Int
    public let colorArray: [Int]

    public init(fileId: String, sheetId: String, start: Int, length: Int, colorArray: [Int]) throws {
        guard !fileId.isEmpty, !sheetId.isEmpty else {
            throw MoviePrintMediaContractError.emptyFileIdentifier
        }
        guard start >= 0, length > 0 else {
            throw MoviePrintMediaContractError.invalidSceneRange
        }
        guard colorArray.count == 3, colorArray.allSatisfy({ (0...255).contains($0) }) else {
            throw MoviePrintMediaContractError.invalidColor
        }
        self.fileId = fileId
        self.sheetId = sheetId
        self.start = start
        self.length = length
        self.colorArray = colorArray
    }
}

public enum MoviePrintMediaContractError: Error, Equatable {
    case emptyFileIdentifier
    case negativeFrameNumber
    case negativeFrameSize
    case invalidJPEGQuality
    case invalidSourceMetadata
    case invalidSceneRange
    case invalidColor
}
