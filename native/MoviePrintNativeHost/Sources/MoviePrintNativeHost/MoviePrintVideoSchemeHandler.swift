import Foundation
import MoviePrintCore
import UniformTypeIdentifiers
import WebKit

/// Streams only media URLs that the native host has explicitly registered for
/// a MoviePrint file ID. Range support is required for Safari's video seeking.
final class MoviePrintVideoSchemeHandler: NSObject, WKURLSchemeHandler {
    private let lock = NSLock()
    private var sourceURLs: [String: URL] = [:]
    private var activeTasks = Set<ObjectIdentifier>()
    private var cancelledTasks = Set<ObjectIdentifier>()

    func setSourceURL(_ url: URL, for fileId: String) {
        lock.lock()
        sourceURLs[fileId] = url
        lock.unlock()
    }

    func removeSourceURL(for fileId: String) {
        lock.lock()
        sourceURLs.removeValue(forKey: fileId)
        lock.unlock()
    }

    func removeAllSourceURLs() {
        lock.lock()
        sourceURLs.removeAll()
        lock.unlock()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let taskId = ObjectIdentifier(urlSchemeTask as AnyObject)
        let requestURL = urlSchemeTask.request.url
        guard let requestURL,
              requestURL.scheme == "movieprint-video",
              requestURL.host == "media",
              let fileId = requestURL.pathComponents.last,
              !fileId.isEmpty else {
            respond(statusCode: 404, url: requestURL, task: urlSchemeTask, headers: ["Content-Length": "0"])
            return
        }

        lock.lock()
        let sourceURL = sourceURLs[fileId]
        activeTasks.insert(taskId)
        cancelledTasks.remove(taskId)
        lock.unlock()

        guard let sourceURL else {
            respond(statusCode: 404, url: requestURL, task: urlSchemeTask, headers: ["Content-Length": "0"])
            finish(taskId)
            return
        }

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.stream(sourceURL: sourceURL, request: urlSchemeTask.request, task: urlSchemeTask, taskId: taskId)
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        let taskId = ObjectIdentifier(urlSchemeTask as AnyObject)
        lock.lock()
        if activeTasks.contains(taskId) {
            cancelledTasks.insert(taskId)
        }
        lock.unlock()
    }

    private func stream(sourceURL: URL, request: URLRequest, task: WKURLSchemeTask, taskId: ObjectIdentifier) {
        defer { finish(taskId) }
        guard !isCancelled(taskId) else { return }

        do {
            let attributes = try FileManager.default.attributesOfItem(atPath: sourceURL.path)
            guard let sizeNumber = attributes[.size] as? NSNumber else {
                throw CocoaError(.fileReadUnknown)
            }
            let resourceSize = sizeNumber.int64Value
            guard resourceSize > 0 else {
                respond(statusCode: 404, url: request.url, task: task, headers: ["Content-Length": "0"])
                return
            }

            let range: MoviePrintByteRange?
            do {
                range = try MoviePrintByteRange.parse(
                    request.value(forHTTPHeaderField: "Range"),
                    resourceSize: resourceSize
                )
            } catch {
                respond(
                    statusCode: 416,
                    url: request.url,
                    task: task,
                    headers: [
                        "Content-Range": "bytes */\(resourceSize)",
                        "Content-Length": "0",
                        "Accept-Ranges": "bytes"
                    ]
                )
                return
            }

            let start = range?.start ?? 0
            let end = range?.end ?? (resourceSize - 1)
            let responseLength = end - start + 1
            let mimeType = UTType(filenameExtension: sourceURL.pathExtension)?.preferredMIMEType ?? "video/mp4"
            var headers = [
                "Content-Type": mimeType,
                "Content-Length": String(responseLength),
                "Accept-Ranges": "bytes",
                "Cache-Control": "no-store"
            ]
            if range != nil {
                headers["Content-Range"] = "bytes \(start)-\(end)/\(resourceSize)"
            }
            let statusCode = range == nil ? 200 : 206
            guard let requestURL = request.url,
                  let response = HTTPURLResponse(
                    url: requestURL,
                    statusCode: statusCode,
                    httpVersion: "HTTP/1.1",
                    headerFields: headers
                  ) else {
                throw CocoaError(.fileReadUnknown)
            }
            guard !isCancelled(taskId) else { return }
            task.didReceive(response)

            let handle = try FileHandle(forReadingFrom: sourceURL)
            defer { try? handle.close() }
            try handle.seek(toOffset: UInt64(start))
            var remaining = responseLength

            while remaining > 0 {
                guard !isCancelled(taskId) else { return }
                let requestedCount = Int(min(remaining, 1024 * 1024))
                guard let chunk = try handle.read(upToCount: requestedCount), !chunk.isEmpty else {
                    throw CocoaError(.fileReadUnexpectedEOF)
                }
                task.didReceive(chunk)
                remaining -= Int64(chunk.count)
            }

            if !isCancelled(taskId) {
                task.didFinish()
            }
        } catch {
            if !isCancelled(taskId) {
                task.didFailWithError(error)
            }
        }
    }

    private func respond(
        statusCode: Int,
        url: URL?,
        task: WKURLSchemeTask,
        headers: [String: String]
    ) {
        guard let url else {
            task.didFailWithError(CocoaError(.fileReadUnknown))
            return
        }
        guard let response = HTTPURLResponse(
            url: url,
            statusCode: statusCode,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        ) else {
            task.didFailWithError(CocoaError(.fileReadUnknown))
            return
        }
        task.didReceive(response)
        task.didFinish()
    }

    private func isCancelled(_ taskId: ObjectIdentifier) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return cancelledTasks.contains(taskId)
    }

    private func finish(_ taskId: ObjectIdentifier) {
        lock.lock()
        activeTasks.remove(taskId)
        cancelledTasks.remove(taskId)
        lock.unlock()
    }
}
