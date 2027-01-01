import SwiftUI
import UniformTypeIdentifiers
import MoviePrintCore

/// Standalone experiment. It never writes to the production project database.
@main
struct GridLab: App {
    var body: some Scene {
        Window("MoviePrint Grid Lab", id: "lab") {
            GridLabView()
                .frame(minWidth: 720, minHeight: 540)
        }
        .defaultSize(width: 1200, height: 850)
    }
}

private struct Sample: Identifiable {
    let id: Int
    let frame: Int
    let image: NSImage
}

private struct GridLabView: View {
    @State private var movie = CommandLine.arguments.dropFirst().first(where: { $0.hasPrefix("/") }).map(URL.init(fileURLWithPath:))
    @State private var importing = false
    @State private var failure: String?

    var body: some View {
        Group {
            if let movie {
                SampleGrid(movie: movie)
                    .id(movie)
            } else {
                ContentUnavailableView("Open a movie to benchmark the grid", systemImage: "film")
            }
        }
        .toolbar {
            Button("Open Movie", systemImage: "folder") { importing = true }
            if let failure { Text(failure) }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.movie, .video]) { result in
            do {
                movie = try result.get()
                failure = nil
            } catch {
                failure = error.localizedDescription
            }
        }
    }
}

private struct SampleGrid: View {
    let movie: URL
    @State private var engine = MoviePrintMediaEngine()
    @State private var samples: [Sample] = []
    @State private var selected = 0.0
    @State private var count = 0
    @State private var preview: NSImage?
    @State private var failure: String?

    var body: some View {
        VStack {
            if let failure { Text(failure).foregroundStyle(.red) }
            if let preview {
                Image(nsImage: preview).resizable().scaledToFit().frame(height: 230)
            }
            if count > 1 {
                Slider(value: $selected, in: 0...Double(count - 1), step: 1) {
                    Text("Frame")
                }
                .task(id: Int(selected)) { await showFrame(Int(selected)) }
            }
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 210))]) {
                    ForEach(samples) { sample in
                        Button {
                            selected = Double(sample.frame)
                        } label: {
                            Image(nsImage: sample.image)
                                .resizable().scaledToFit()
                                .overlay {
                                    if sample.frame == Int(selected) {
                                        Rectangle().stroke(.orange, lineWidth: 3)
                                    }
                                }
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Frame \(sample.frame)")
                    }
                }
            }
        }
        .padding()
        .task { await loadGrid() }
        .onDisappear {
            let session = engine
            Task { await session.closeAllSessions() }
        }
    }

    private func request(_ number: Int, quality: Int) throws -> MoviePrintFrameCaptureRequest {
        try MoviePrintFrameCaptureRequest(fileId: "grid", frameNumber: number, useRatio: false,
                                         frameSize: 640, imageFormat: .jpg, jpegQuality: quality)
    }

    private func loadGrid() async {
        let start = ContinuousClock.now
        do {
            let metadata = try await engine.openSession(fileId: "grid", filePath: movie.path)
            try Task.checkCancellation()
            count = metadata.frameCount
            let total = min(64, count)
            for offset in stride(from: 0, to: total, by: 6) {
                try Task.checkCancellation()
                let requests = try (offset..<min(offset + 6, total)).map {
                    try request($0 * (count - 1) / max(1, total - 1), quality: 95)
                }
                let results = try await engine.readThumbnails(requests)
                try Task.checkCancellation()
                for (index, result) in results.enumerated() {
                    let frame = try result.get()
                    if let image = NSImage(data: frame.data) {
                        samples.append(Sample(id: offset + index, frame: frame.actualFrameNumber, image: image))
                    }
                }
                if offset == 0 { print("First batch ready", start.duration(to: .now)) }
            }
            print("Grid ready", start.duration(to: .now))
        } catch {
            if !Task.isCancelled { failure = error.localizedDescription }
        }
    }

    private func showFrame(_ number: Int) async {
        do {
            try await Task.sleep(for: .milliseconds(12))
            let frames = try await engine.readThumbnails([request(number, quality: 78)], preview: true)
            try Task.checkCancellation()
            preview = try NSImage(data: frames[0].get().data)
        } catch {
            if !Task.isCancelled { failure = error.localizedDescription }
        }
    }
}
