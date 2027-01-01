import Foundation
import MoviePrintCore
import WebKit

/// Short-lived, single-use transfers to the local renderer. Never resolves a file path.
@MainActor
final class MoviePrintFrameSchemeHandler: NSObject, WKURLSchemeHandler {
    private struct Entry {
        let created = ContinuousClock.now
        let fileId: String
        let frame: MoviePrintCapturedFrame
    }

    private var entries: [String: Entry] = [:]
    private var bytes = 0

    func offer(_ frame: MoviePrintCapturedFrame, fileId: String) -> String? {
        // A reload can abandon an unclaimed URL. Reclaim stale transfers before
        // applying the cap, without a timer or background wakeups.
        if entries.count >= 96 || bytes + frame.data.count > 16 * 1024 * 1024 {
            entries = entries.filter { $0.value.created.duration(to: .now) < .seconds(30) }
            bytes = entries.values.reduce(0) { $0 + $1.frame.data.count }
        }
        // Apply backpressure by falling back to inline delivery, never evict a live batch.
        guard entries.count < 96, bytes + frame.data.count <= 16 * 1024 * 1024 else { return nil }
        let url = "movieprint-frame://image/\(UUID().uuidString)"
        entries[url] = Entry(fileId: fileId, frame: frame)
        bytes += frame.data.count
        return url
    }

    func clear(fileId: String? = nil) {
        entries = entries.filter { fileId != nil && $0.value.fileId != fileId }
        bytes = entries.values.reduce(0) { $0 + $1.frame.data.count }
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard task.request.httpMethod == "GET", let url = task.request.url,
              let entry = entries.removeValue(forKey: url.absoluteString) else {
            task.didFailWithError(URLError(.resourceUnavailable))
            return
        }
        let frame = entry.frame
        bytes -= frame.data.count
        let headers = [
            "Content-Type": frame.mimeType, "Content-Length": String(frame.data.count),
            "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: headers) else {
            task.didFailWithError(URLError(.badServerResponse))
            return
        }
        task.didReceive(response)
        task.didReceive(frame.data)
        task.didFinish()
    }

    // All callbacks finish synchronously on the main actor.
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
