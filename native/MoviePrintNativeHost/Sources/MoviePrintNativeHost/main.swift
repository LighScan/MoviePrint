import AppKit
import SwiftUI
import UniformTypeIdentifiers
import WebKit

private let moviePrintBackground = NSColor(
    calibratedRed: 30.0 / 255.0,
    green: 30.0 / 255.0,
    blue: 30.0 / 255.0,
    alpha: 1.0
)

@main
struct MoviePrintNativeHostApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup("MoviePrint") {
            MoviePrintWindow()
                .frame(minWidth: 960, minHeight: 640)
                .background(Color(nsColor: moviePrintBackground))
        }
        .defaultSize(width: 1366, height: 768)
        .commands {
            CommandGroup(replacing: .appInfo) {
                Button("About MoviePrint") {
                    NSApp.orderFrontStandardAboutPanel()
                }
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }
}

struct MoviePrintWindow: View {
    var body: some View {
        MoviePrintWebView()
            .background(Color(nsColor: moviePrintBackground))
    }
}

struct MoviePrintWebView: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView {
        let contentController = WKUserContentController()
        let bridge = MoviePrintBridge()
        contentController.add(bridge, name: "moviePrint")
        contentController.addUserScript(
            WKUserScript(
                source: MoviePrintBridge.bootstrapScript,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            )
        )

        let configuration = WKWebViewConfiguration()
        configuration.userContentController = contentController
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.underPageBackgroundColor = moviePrintBackground
        webView.setValue(false, forKey: "drawsBackground")
        bridge.webView = webView

        if let uiDirectory = MoviePrintWebView.uiDirectoryURL(),
           let indexURL = MoviePrintWebView.indexURL(in: uiDirectory) {
            webView.loadFileURL(indexURL, allowingReadAccessTo: uiDirectory)
        } else {
            webView.loadHTMLString(MoviePrintWebView.missingUIHTML, baseURL: nil)
        }

        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {}

    func makeCoordinator() -> NavigationCoordinator {
        NavigationCoordinator()
    }

    private static func uiDirectoryURL() -> URL? {
        let arguments = ProcessInfo.processInfo.arguments
        if let flagIndex = arguments.firstIndex(of: "--ui-dir"),
           arguments.indices.contains(flagIndex + 1) {
            return URL(fileURLWithPath: arguments[flagIndex + 1], isDirectory: true)
        }

        return Bundle.main.resourceURL?.appendingPathComponent("MoviePrintUI", isDirectory: true)
    }

    private static func indexURL(in directory: URL) -> URL? {
        let url = directory.appendingPathComponent("index.html")
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    private static let missingUIHTML = """
    <!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>MoviePrint</title>
      <style>
        :root { color-scheme: dark; font: -apple-system-body; }
        body { margin: 0; min-height: 100vh; display: grid; place-items: center;
               background: #1e1e1e; color: #f2f2f2; }
        main { max-width: 640px; padding: 32px; line-height: 1.55; }
        h1 { font-size: 24px; font-weight: 600; }
        p { color: #c5c5c5; }
        code { color: #ff9365; }
      </style>
    </head>
    <body>
      <main>
        <h1>MoviePrint native host</h1>
        <p>The Swift/WebKit host is running, but the migrated MoviePrint UI has not
        been packaged yet. The original Electron application remains unchanged.</p>
        <p>Build the React renderer and provide its packaged UI directory with
        <code>--ui-dir</code> when running the host.</p>
      </main>
    </body>
    </html>
    """
}

final class NavigationCoordinator: NSObject, WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard navigationAction.targetFrame?.isMainFrame == true,
              let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }

        if url.isFileURL || url.scheme == "about" {
            decisionHandler(.allow)
            return
        }

        if url.scheme == "https" || url.scheme == "http" {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }
}

@MainActor
final class MoviePrintBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    private var securityScopedURLs: [URL] = []

    static let bootstrapScript = """
    (() => {
      const pending = new Map();
      const listeners = new Map();
      let nextRequestId = 0;

      window.__moviePrintNativeReceive = (message) => {
        const request = pending.get(message.id);
        if (!request) return;
        pending.delete(message.id);
        if (message.ok) request.resolve(message.value);
        else request.reject(new Error(message.error || 'Native request failed'));
      };

      window.__moviePrintNativeEmit = (message) => {
        const eventListeners = listeners.get(message.event);
        if (!eventListeners || eventListeners.size === 0) return;
        const args = Array.isArray(message.arguments) ? message.arguments : [];
        const event = Object.freeze({ type: "movieprint-native-event", name: message.event });
        Array.from(eventListeners).forEach((listener) => {
          try { listener(event, ...args); }
          catch (error) { console.error('MoviePrint native event listener failed:', error); }
        });
      };

      window.MoviePrintNative = Object.freeze({
        request(method, params = {}) {
          return new Promise((resolve, reject) => {
            const id = String(++nextRequestId);
            pending.set(id, { resolve, reject });
            window.webkit.messageHandlers.moviePrint.postMessage({ id, method, params });
          });
        },
        subscribe(eventName, listener) {
          if (typeof eventName !== 'string' || typeof listener !== 'function') {
            throw new TypeError('A native event name and listener function are required.');
          }
          if (!listeners.has(eventName)) listeners.set(eventName, new Set());
          const eventListeners = listeners.get(eventName);
          eventListeners.add(listener);
          return () => {
            eventListeners.delete(listener);
            if (eventListeners.size === 0) listeners.delete(eventName);
          };
        }
      });
    })();
    """

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == "moviePrint",
              let body = message.body as? [String: Any],
              let requestID = body["id"] as? String,
              let method = body["method"] as? String else {
            return
        }

        let parameters = body["params"] as? [String: Any] ?? [:]

        Task { @MainActor in
            do {
                let value = try self.handle(method: method, parameters: parameters)
                self.reply(id: requestID, succeeded: true, value: value)
            } catch {
                self.reply(id: requestID, succeeded: false, error: error.localizedDescription)
            }
        }
    }

    private func handle(method: String, parameters: [String: Any]) throws -> Any {
        switch method {
        case "app.info":
            #if arch(arm64)
            let architecture = "arm64"
            #else
            let architecture = "unsupported"
            #endif
            return [
                "name": "MoviePrint",
                "version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0.3.0",
                "platform": "macOS",
                "architecture": architecture,
                "bridgeVersion": 1
            ]

        case "app.dataDirectory":
            // Keep the legacy Electron product name so the new host uses the
            // same Application Support folder as the existing MoviePrint app.
            let supportDirectory = try FileManager.default.url(
                for: .applicationSupportDirectory,
                in: .userDomainMask,
                appropriateFor: nil,
                create: true
            )
            let userDataDirectory = supportDirectory.appendingPathComponent("MoviePrint_v004", isDirectory: true)
            try FileManager.default.createDirectory(
                at: userDataDirectory,
                withIntermediateDirectories: true
            )
            return ["path": userDataDirectory.path]

        case "files.chooseVideos":
            return chooseVideos()

        case "files.readMoviePrint":
            return try readMoviePrint()

        case "files.getFileInfo":
            guard let path = parameters["path"] as? String, !path.isEmpty else {
                throw MoviePrintBridgeError.invalidParameters("A file path is required.")
            }
            return fileInfo(atPath: path)

        case "files.chooseExportDirectory":
            guard let directory = chooseExportDirectory() else {
                return NSNull()
            }
            return directory

        case "files.saveTextFile":
            return try saveTextFile(parameters)

        case "files.startAccess":
            guard let path = parameters["path"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file path is required.")
            }
            let url = URL(fileURLWithPath: path)
            let didStartAccess = url.startAccessingSecurityScopedResource()
            if didStartAccess {
                securityScopedURLs.append(url)
            }
            return ["path": path, "accessGranted": didStartAccess || !isAppSandboxed]

        case "files.stopAccess":
            guard let path = parameters["path"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file path is required.")
            }
            stopAccess(to: URL(fileURLWithPath: path))
            return ["stopped": true]

        case "files.revealInFinder":
            guard let path = parameters["path"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file path is required.")
            }
            NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)])
            return ["opened": true]

        case "files.openInFinder":
            guard let path = parameters["path"] as? String, !path.isEmpty else {
                throw MoviePrintBridgeError.invalidParameters("A file path is required.")
            }
            let url = URL(fileURLWithPath: path)
            let isFolder = parameters["isFolder"] as? Bool ?? false
            if isFolder {
                guard NSWorkspace.shared.open(url) else {
                    throw MoviePrintBridgeError.operationFailed("Finder could not open the selected folder.")
                }
            } else {
                NSWorkspace.shared.activateFileViewerSelecting([url])
            }
            return ["opened": true]

        case "app.openExternal":
            guard let value = parameters["url"] as? String,
                  let url = URL(string: value),
                  url.scheme == "https" || url.scheme == "http" else {
                throw MoviePrintBridgeError.invalidParameters("Only HTTP and HTTPS URLs can be opened.")
            }
            NSWorkspace.shared.open(url)
            return ["opened": true]

        case "app.log":
            let level = parameters["level"] as? String ?? "info"
            let message = parameters["message"] as? String ?? ""
            NSLog("[MoviePrint][%@] %@", level, message)
            return ["logged": true]

        default:
            throw MoviePrintBridgeError.notImplemented(method)
        }
    }

    private func readMoviePrint() throws -> Any {
        let panel = NSOpenPanel()
        panel.title = "Import MoviePrint"
        panel.message = "Select a MoviePrint PNG or JSON file to import."
        panel.allowedContentTypes = [.png, .json]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.prompt = "Import"

        guard panel.runModal() == .OK, let url = panel.url else {
            return NSNull()
        }

        let didStartAccess = url.startAccessingSecurityScopedResource()
        defer {
            if didStartAccess {
                url.stopAccessingSecurityScopedResource()
            }
        }

        let data: Data
        do {
            data = try Data(contentsOf: url, options: [.mappedIfSafe])
        } catch {
            throw MoviePrintBridgeError.operationFailed(
                "Could not read the selected MoviePrint file: \(error.localizedDescription)"
            )
        }

        let fileExtension = url.pathExtension.lowercased()
        if fileExtension == "png" {
            return [
                "path": url.path,
                "fileExtension": fileExtension,
                "textChunks": try pngTextChunks(from: data)
            ]
        }

        guard fileExtension == "json",
              let jsonText = String(data: data, encoding: .utf8) else {
            throw MoviePrintBridgeError.operationFailed("The selected MoviePrint file is not valid UTF-8 JSON or PNG.")
        }

        return [
            "path": url.path,
            "fileExtension": fileExtension,
            "jsonText": jsonText
        ]
    }

    private func pngTextChunks(from data: Data) throws -> [[String: String]] {
        let bytes = [UInt8](data)
        let pngSignature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
        guard bytes.count >= pngSignature.count,
              Array(bytes.prefix(pngSignature.count)) == pngSignature else {
            throw MoviePrintBridgeError.operationFailed("The selected file is not a valid PNG image.")
        }

        var chunks: [[String: String]] = []
        var offset = pngSignature.count

        while offset + 12 <= bytes.count {
            let length = (Int(bytes[offset]) << 24)
                | (Int(bytes[offset + 1]) << 16)
                | (Int(bytes[offset + 2]) << 8)
                | Int(bytes[offset + 3])
            let type = String(bytes: bytes[offset + 4 ..< offset + 8], encoding: .ascii) ?? ""
            let payloadStart = offset + 8
            let payloadEnd = payloadStart + length
            guard length >= 0, payloadEnd <= bytes.count - 4 else {
                throw MoviePrintBridgeError.operationFailed("The selected PNG contains an invalid chunk length.")
            }

            if type == "tEXt" {
                let payload = Array(bytes[payloadStart ..< payloadEnd])
                if let separator = payload.firstIndex(of: 0),
                   let keyword = String(bytes: payload[..<separator], encoding: .isoLatin1),
                   let value = String(bytes: payload[(separator + 1)...], encoding: .isoLatin1) {
                    // Preserve the first occurrence, matching the original PNG importer's find() behaviour.
                    if !chunks.contains(where: { $0["keyword"] == keyword }) {
                        chunks.append(["keyword": keyword, "text": value])
                    }
                }
            }

            offset = payloadEnd + 4 // skip the chunk CRC
            if type == "IEND" {
                break
            }
        }

        return chunks
    }

    private func fileInfo(atPath path: String) -> Any {
        guard let attributes = try? FileManager.default.attributesOfItem(atPath: path) else {
            return NSNull()
        }

        var result: [String: Any] = [:]
        if let size = attributes[.size] as? NSNumber {
            result["size"] = size.int64Value
        }
        if let modified = attributes[.modificationDate] as? Date {
            result["lastModified"] = Int64(modified.timeIntervalSince1970 * 1000)
        }
        if result.isEmpty {
            return NSNull()
        }
        return result
    }

    private func chooseVideos() -> [[String: Any]] {
        let panel = NSOpenPanel()
        panel.title = "Choose Movies"
        panel.message = "Select one or more video files to add to MoviePrint."
        let additionalTypes = ["divx", "mkv", "ogg", "vob"]
            .compactMap { UTType(filenameExtension: $0) }
        panel.allowedContentTypes = [.movie, .video] + additionalTypes
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = false
        panel.canChooseFiles = true

        guard panel.runModal() == .OK else { return [] }

        return panel.urls.map { url in
            let didStartAccess = url.startAccessingSecurityScopedResource()
            if didStartAccess {
                securityScopedURLs.append(url)
            }

            let attributes = try? FileManager.default.attributesOfItem(atPath: url.path)
            let fileSize = (attributes?[.size] as? NSNumber)?.int64Value ?? 0
            let modifiedDate = (attributes?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
            let fileExtension = url.pathExtension.lowercased()
            let mimeType = UTType(filenameExtension: fileExtension)?.preferredMIMEType
                ?? "video/\(fileExtension.isEmpty ? "unknown" : fileExtension)"

            return [
                "name": url.lastPathComponent,
                "path": url.path,
                "url": url.absoluteString,
                "type": mimeType,
                "size": fileSize,
                "lastModified": Int64(modifiedDate * 1000)
            ]
        }
    }

    private func saveTextFile(_ parameters: [String: Any]) throws -> Any {
        guard let defaultPath = parameters["defaultPath"] as? String,
              let text = parameters["text"] as? String else {
            throw MoviePrintBridgeError.invalidParameters("A default export path and text contents are required.")
        }

        let defaultURL = URL(fileURLWithPath: defaultPath)
        let panel = NSSavePanel()
        panel.title = "Export MoviePrint"
        panel.prompt = "Export"
        panel.canCreateDirectories = true
        panel.isExtensionHidden = false
        panel.nameFieldStringValue = defaultURL.lastPathComponent
        panel.directoryURL = defaultURL.deletingLastPathComponent()

        guard panel.runModal() == .OK, let url = panel.url else {
            return NSNull()
        }

        let didStartAccess = url.startAccessingSecurityScopedResource()
        defer {
            if didStartAccess {
                url.stopAccessingSecurityScopedResource()
            }
        }

        do {
            try Data(text.utf8).write(to: url, options: .atomic)
        } catch {
            throw MoviePrintBridgeError.operationFailed(
                "Could not export file: \(error.localizedDescription)"
            )
        }

        return ["saved": true, "path": url.path]
    }

    private func chooseExportDirectory() -> [String: String]? {
        let panel = NSOpenPanel()
        panel.title = "Choose Export Folder"
        panel.message = "Choose where MoviePrint should save exported images."
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.allowsMultipleSelection = false
        panel.prompt = "Choose"

        guard panel.runModal() == .OK, let url = panel.url else { return nil }

        let didStartAccess = url.startAccessingSecurityScopedResource()
        if didStartAccess {
            securityScopedURLs.append(url)
        }
        return ["path": url.path, "url": url.absoluteString]
    }

    private var isAppSandboxed: Bool {
        ProcessInfo.processInfo.environment["APP_SANDBOX_CONTAINER_ID"] != nil
    }

    private func stopAccess(to url: URL) {
        if let index = securityScopedURLs.firstIndex(of: url) {
            securityScopedURLs.remove(at: index).stopAccessingSecurityScopedResource()
        }
    }

    private func reply(id: String, succeeded: Bool, value: Any? = nil, error: String? = nil) {
        guard let webView,
              let data = try? JSONSerialization.data(
                withJSONObject: [
                    "id": id,
                    "ok": succeeded,
                    "value": value ?? NSNull(),
                    "error": error ?? NSNull()
                ],
                options: [.fragmentsAllowed, .sortedKeys]
              ),
              let json = String(data: data, encoding: .utf8) else {
            return
        }

        webView.evaluateJavaScript("window.__moviePrintNativeReceive(\(json));")
    }

    // Native services can publish ordered progress/results to the React renderer
    // without recreating Electron's hidden worker windows.
    func emit(event: String, arguments: [Any] = []) {
        guard let webView,
              let data = try? JSONSerialization.data(
                withJSONObject: [
                    "event": event,
                    "arguments": arguments
                ],
                options: [.fragmentsAllowed, .sortedKeys]
              ),
              let json = String(data: data, encoding: .utf8) else {
            return
        }

        webView.evaluateJavaScript("window.__moviePrintNativeEmit(\(json));")
    }

    deinit {
        securityScopedURLs.forEach { $0.stopAccessingSecurityScopedResource() }
    }
}

enum MoviePrintBridgeError: LocalizedError {
    case invalidParameters(String)
    case notImplemented(String)
    case operationFailed(String)

    var errorDescription: String? {
        switch self {
        case .invalidParameters(let message):
            return message
        case .notImplemented(let method):
            return "The native bridge method '\(method)' has not been migrated yet."
        case .operationFailed(let message):
            return message
        }
    }
}
