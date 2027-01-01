import Foundation
import Testing
@testable import MoviePrintCore

@Test func asynchronousThumbnailParity() async throws {
    let path = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("resources/test_files/test_movie_1.mp4").path
    let engine = MoviePrintMediaEngine()
    let info = try await engine.openSession(fileId: "batch", filePath: path)
    let transform = MoviePrintTransform(rotationFlag: .clockwise90, cropTop: 1)
    let requests = try [2, 0, 2, info.frameCount, 1].map {
        try MoviePrintFrameCaptureRequest(fileId: "batch", frameNumber: $0, useRatio: false,
                                          frameSize: 320, imageFormat: .jpg, transformObject: transform)
    }
    let frames = try await engine.readThumbnails(requests)
    #expect(frames.count == requests.count)
    for (index, request) in requests.enumerated() {
        if index == 3 {
            #expect(throws: MoviePrintMediaEngineError.frameOutOfRange) { try frames[index].get() }
            continue
        }
        let reference = try await engine.readFrame(request, transform: transform)
        let frame = try frames[index].get()
        #expect(frame.actualFrameNumber == reference.actualFrameNumber)
        #expect(frame.data == reference.data)
        #expect(frame.colorArray == reference.colorArray)
    }
    let preview = try await engine.readThumbnails([requests[0]], preview: true)[0].get()
    #expect(preview.colorArray.isEmpty)
    #expect(try preview.data == frames[0].get().data)
    await #expect(throws: MoviePrintMediaEngineError.invalidThumbnailBatch) {
        try await engine.readThumbnails(Array(repeating: requests[0], count: 7))
    }
    let finalRequest = try MoviePrintFrameCaptureRequest(
        fileId: "batch", frameNumber: info.frameCount - 1, useRatio: true,
        frameSize: 160, imageFormat: .png
    )
    let last = try await engine.readThumbnails([finalRequest])[0].get()
    let reference = try await engine.readFrame(finalRequest, transform: MoviePrintTransform())
    #expect(last.actualFrameNumber == reference.actualFrameNumber)
    #expect(last.width == reference.width)
    #expect(last.height == reference.height)
    #expect(last.mimeType == "image/png")
    await engine.closeSession(fileId: "batch")
    await #expect(throws: MoviePrintMediaEngineError.sessionNotFound) {
        try await engine.readThumbnails(requests)
    }
}
