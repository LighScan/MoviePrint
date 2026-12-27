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
        .target(
            name: "MoviePrintCore",
            path: "Sources/MoviePrintCore"
        ),
        .executableTarget(
            name: "MoviePrintNativeHost",
            dependencies: ["MoviePrintCore"],
            path: "Sources/MoviePrintNativeHost"
        ),
        .testTarget(
            name: "MoviePrintCoreTests",
            dependencies: ["MoviePrintCore"],
            path: "Tests/MoviePrintCoreTests"
        )
    ]
)
