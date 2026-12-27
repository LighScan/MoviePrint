// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "MoviePrintNativeHost",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .executable(name: "MoviePrintNativeHost", targets: ["MoviePrintNativeHost"])
    ],
    targets: [
        .executableTarget(
            name: "MoviePrintNativeHost",
            path: "Sources/MoviePrintNativeHost",
            resources: [
                .copy("Resources/MoviePrintUI")
            ]
        )
    ]
)
