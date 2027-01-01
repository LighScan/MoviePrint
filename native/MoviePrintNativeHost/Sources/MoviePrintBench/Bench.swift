import Foundation
import MoviePrintCore
import OSLog

@main
struct MoviePrintBench {
    static let log = OSSignposter(subsystem: "org.movieprint.benchmark", category: "Media")

    static func main() async {
        do {
            try await run()
        } catch {
            FileHandle.standardError.write(Data("Benchmark failed: \(error)\n".utf8))
            exit(1)
        }
    }

    private static func run() async throws {
        let arguments = CommandLine.arguments
        guard arguments.count >= 2 else {
            print("MoviePrintBench movie [thumbnail count] [repeats] [--serial] [--scan] [--vision] [--jpeg]")
            return
        }
        let path = URL(fileURLWithPath: arguments[1]).standardizedFileURL.path
        let count = arguments.count > 2 ? Int(arguments[2]) ?? 64 : 64
        let repeats = arguments.count > 3 ? Int(arguments[3]) ?? 3 : 3
        guard (1...1024).contains(count), (1...20).contains(repeats) else { throw CocoaError(.fileReadInvalidFileName) }
        let serial = arguments.contains("--serial")
        let vision = arguments.contains("--vision")
        let jpeg = arguments.contains("--jpeg")
        let transform = MoviePrintTransform()
        let engine = MoviePrintMediaEngine()
        for iteration in 1...repeats {
            let start = ProcessInfo.processInfo.systemUptime
            func elapsed() -> Double { (ProcessInfo.processInfo.systemUptime - start) * 1000 }
            let info = try await engine.openSession(fileId: "bench", filePath: path)
            let opened = elapsed()
            for preview in [false, true] {
                let interval = log.beginInterval("Capture")
                var times = [Double]()
                var bytes = 0
                let samples = preview ? 64 : count
                var probes = [Data]()
                var pending = [MoviePrintFrameCaptureRequest]()
                for index in 0..<samples {
                    let number = preview ? (info.frameCount / 3 + index) % info.frameCount
                        : index * (info.frameCount - 1) / max(1, count - 1)
                    let request = try MoviePrintFrameCaptureRequest(
                        fileId: "bench", frameNumber: number, useRatio: false, frameSize: 640,
                        imageFormat: .jpg, jpegQuality: preview ? 78 : 95,
                        transformObject: transform, useAspectRatio: false
                    )
                    pending.append(request)
                    let limit = preview || serial ? 1 : 6
                    if pending.count == limit || index == samples - 1 {
                        let before = elapsed()
                        let frames: [MoviePrintCapturedFrame]
                        if serial {
                            frames = [try await engine.readFrame(request, transform: transform)]
                        } else {
                            let results = try await engine.readThumbnails(pending, preview: preview)
                            frames = try results.map { try $0.get() }
                        }
                        for frame in frames {
                            bytes += frame.data.count
                            if !preview, vision || jpeg, probes.count < 16 { probes.append(frame.data) }
                        }
                        times.append(elapsed() - before)
                        pending.removeAll(keepingCapacity: true)
                    }
                }
                log.endInterval("Capture", interval)
                let sorted = times.sorted()
                print("run=\(iteration) preview=\(preview) n=\(samples) open_ms=\(Int(opened)) first_batch_ms=\(Int(times[0])) total_ms=\(Int(times.reduce(0,+))) batch_median_ms=\(sorted[times.count/2]) batch_p95_ms=\(sorted[(times.count*95-1)/100]) bytes=\(bytes)")
                if !probes.isEmpty { try Experiments.run(probes, vision: vision, jpeg: jpeg) }
            }
            if arguments.contains("--scan") {
                let before = elapsed()
                let result = try await engine.scanScenes(fileId: "bench", filePath: path, sheetId: "bench", useRatio: false, threshold: 6, transform: transform, detectionMethod: .meanAverage)
                print("scan_ms=\(Int(elapsed()-before)) frames=\(result.frameCount)")
            }
            await engine.closeAllSessions()
        }
    }
}
