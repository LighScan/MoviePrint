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
        .systemLibrary(
            name: "CSQLite",
            path: "Sources/CSQLite"
        ),
        .target(
            name: "MoviePrintCore",
            dependencies: ["CSQLite"],
            path: "Sources/MoviePrintCore"
        ),
        .executableTarget(
            name: "MoviePrintNativeHost",
            dependencies: ["MoviePrintCore"],
            path: "Sources/MoviePrintNativeHost"
        ),
        .executableTarget(name: "MoviePrintBench", dependencies: ["MoviePrintCore"]),
        .executableTarget(name: "MoviePrintGridLab", dependencies: ["MoviePrintCore"]),
        .testTarget(
            name: "MoviePrintCoreTests",
            dependencies: ["MoviePrintCore", "CSQLite"],
            path: "Tests/MoviePrintCoreTests"
        )
    ]
)
