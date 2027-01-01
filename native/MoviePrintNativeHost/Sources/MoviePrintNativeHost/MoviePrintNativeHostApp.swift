import AppKit
import SwiftUI
import UniformTypeIdentifiers
import MoviePrintCore
import WebKit

private extension Notification.Name {
    static let moviePrintMenuCommand = Notification.Name("org.movieprint.menu-command")
}

private let moviePrintBackground = NSColor(
    calibratedRed: 30.0 / 255.0,
    green: 30.0 / 255.0,
    blue: 30.0 / 255.0,
    alpha: 1.0
)

private func diagnosticLogDirectory() throws -> URL {
    let fileManager = FileManager.default
    let library = try fileManager.url(for: .libraryDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let directory = library.appending(path: "Logs/MoviePrint", directoryHint: .isDirectory)
    try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
}

@main
struct MoviePrintNativeHostApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        Window("MoviePrint", id: MoviePrintWindow.id) {
            MoviePrintWindow(delegate: appDelegate)
                .frame(minWidth: 960, minHeight: 640)
                .background(Color(nsColor: moviePrintBackground))
        }
        .defaultSize(width: 1366, height: 768)
        .commands {
            CommandGroup(replacing: .appInfo) {
                Button("About MoviePrint") {
                    NSApp.orderFrontStandardAboutPanel(options: [
                        .applicationName: "MoviePrint",
                        .applicationVersion: "v5.0.3",
                        .version: "Apple Silicon native macOS app"
                    ])
                }
            }

            CommandGroup(replacing: .newItem) {}

            CommandGroup(after: .windowArrangement) {
                Button("Main window") {
                    appDelegate.showMainWindow?()
                }
            }

            CommandGroup(replacing: .undoRedo) {
                Button("Undo") {
                    NotificationCenter.default.post(name: .moviePrintMenuCommand, object: nil, userInfo: ["command": "undo"])
                }
                .keyboardShortcut("z", modifiers: .command)

                Button("Redo") {
                    NotificationCenter.default.post(name: .moviePrintMenuCommand, object: nil, userInfo: ["command": "redo"])
                }
                .keyboardShortcut("z", modifiers: [.command, .shift])
            }

            CommandMenu("View") {
                Button("Toggle Full Screen") {
                    NSApp.keyWindow?.toggleFullScreen(nil)
                }
                .keyboardShortcut("f", modifiers: [.control, .command])

                Divider()

                Button("Fit MoviePrint") {
                    NotificationCenter.default.post(name: .moviePrintMenuCommand, object: nil, userInfo: ["command": "resetZoom"])
                }
                .keyboardShortcut("0", modifiers: .command)

                Button("Zoom In") {
                    NotificationCenter.default.post(name: .moviePrintMenuCommand, object: nil, userInfo: ["command": "zoomIn"])
                }
                .keyboardShortcut("=", modifiers: .command)

                Button("Zoom Out") {
                    NotificationCenter.default.post(name: .moviePrintMenuCommand, object: nil, userInfo: ["command": "zoomOut"])
                }
                .keyboardShortcut("-", modifiers: .command)

                Divider()

                Button("Reload application") {
                    NotificationCenter.default.post(name: .moviePrintMenuCommand, object: nil, userInfo: ["command": "reload"])
                }
                .keyboardShortcut("r", modifiers: .command)

                Button("Reset application") {
                    let alert = NSAlert()
                    alert.messageText = "Reset MoviePrint?"
                    alert.informativeText = "This removes MoviePrint's local settings, saved project state and thumbnail cache. This action cannot be undone."
                    alert.alertStyle = .warning
                    alert.addButton(withTitle: "Reset")
                    alert.addButton(withTitle: "Cancel")
                    if alert.runModal() == .alertFirstButtonReturn {
                        NotificationCenter.default.post(name: .moviePrintMenuCommand, object: nil, userInfo: ["command": "resetApplication"])
                    }
                }
            }

            CommandGroup(replacing: .help) {
                Button("Help") {
                    if let url = URL(string: "https://movieprint.org/help/") { NSWorkspace.shared.open(url) }
                }
                Divider()
                Button("Show Logs in Finder") {
                    do {
                        let directory = try diagnosticLogDirectory()
                        guard NSWorkspace.shared.open(directory) else {
                            throw MoviePrintBridgeError.operationFailed(
                                String(localized: "Finder could not open the MoviePrint logs folder.")
                            )
                        }
                    } catch {
                        NSApp.presentError(error)
                    }
                }
                Divider()
                Button("Development") {
                    if let url = URL(string: "https://github.com/LighScan/MoviePrint") { NSWorkspace.shared.open(url) }
                }
                Button("Search Issues") {
                    if let url = URL(string: "https://github.com/LighScan/MoviePrint/issues") { NSWorkspace.shared.open(url) }
                }
                Divider()
                Button("MoviePrint version: 5.0.3") {}
                    .disabled(true)
                Button("Changelog") {
                    if let url = URL(string: "https://movieprint.org/download/") { NSWorkspace.shared.open(url) }
                }
                Button("Credits") {
                    if let url = URL(string: "https://movieprint.org/credits/") { NSWorkspace.shared.open(url) }
                }
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    var showMainWindow: (() -> Void)?

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        guard let showMainWindow else { return true }
        showMainWindow()
        return false
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }
}

struct MoviePrintWindow: View {
    static let id = "movieprint-main"
    @Environment(\.openWindow) private var openWindow
    let delegate: AppDelegate

    var body: some View {
        MoviePrintWebView()
            .onAppear { [openWindow] in
                delegate.showMainWindow = { openWindow(id: Self.id) }
            }
            .background(Color(nsColor: moviePrintBackground))
    }
}

private func isSupportedMovieURL(_ url: URL) -> Bool {
    let fileExtension = url.pathExtension.lowercased()
    if ["divx", "mkv", "ogg", "vob"].contains(fileExtension) {
        return true
    }
    guard let contentType = UTType(filenameExtension: fileExtension) else {
        return false
    }
    return contentType.conforms(to: .movie) || contentType.conforms(to: .video)
}

final class MoviePrintDropWebView: WKWebView {
    weak var fileDropHandler: MoviePrintBridge?

    override init(frame: CGRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frame, configuration: configuration)
        registerForDraggedTypes([.fileURL])
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        registerForDraggedTypes([.fileURL])
    }

    private func droppedFileURLs(_ sender: NSDraggingInfo) -> [URL] {
        sender.draggingPasteboard.readObjects(
            forClasses: [NSURL.self],
            options: [.urlReadingFileURLsOnly: true]
        ) as? [URL] ?? []
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        guard droppedFileURLs(sender).contains(where: isSupportedMovieURL) else {
            return []
        }
        fileDropHandler?.handleFileDragEntered()
        return .copy
    }

    override func draggingExited(_ sender: NSDraggingInfo?) {
        fileDropHandler?.handleFileDragExited()
    }

    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
        droppedFileURLs(sender).contains(where: isSupportedMovieURL)
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = droppedFileURLs(sender).filter(isSupportedMovieURL)
        guard !urls.isEmpty, let fileDropHandler else {
            return false
        }
        fileDropHandler.handleDroppedFiles(urls)
        fileDropHandler.handleFileDragExited()
        return true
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

        // Keep click authorization outside the page's JavaScript environment.
        contentController.addUserScript(WKUserScript(
            source: """
            let pendingClick;
            window.addEventListener('click', event => {
              if (!event.isTrusted) return;
              const button = event.target.closest('[data-tid]');
              pendingClick = { id: button?.dataset.tid, at: performance.now() };
            }, true);
            globalThis.consumeClick = id => {
              const click = pendingClick;
              pendingClick = undefined;
              return click?.id === id && performance.now() - click.at < 1500;
            };
            """,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true,
            in: .defaultClient
        ))
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = contentController
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        let videoSchemeHandler = MoviePrintVideoSchemeHandler()
        configuration.setURLSchemeHandler(videoSchemeHandler, forURLScheme: "movieprint-video")
        bridge.videoSchemeHandler = videoSchemeHandler
        configuration.setURLSchemeHandler(bridge.frameHandler, forURLScheme: "movieprint-frame")

        let webView = MoviePrintDropWebView(frame: .zero, configuration: configuration)
        webView.fileDropHandler = bridge
        webView.navigationDelegate = context.coordinator
        webView.underPageBackgroundColor = moviePrintBackground
        webView.setValue(false, forKey: "drawsBackground")
        bridge.webView = webView

        if let uiDirectory = MoviePrintWebView.uiDirectoryURL(),
           let indexURL = MoviePrintWebView.indexURL(in: uiDirectory) {
            // Install the block before loading any renderer code. Never fall back to an unfiltered page.
            let rules = """
            [{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},
             {"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]
            """
            WKContentRuleListStore.default().compileContentRuleList(
                forIdentifier: "MoviePrintLocalOnly", encodedContentRuleList: rules
            ) { [weak webView] list, error in
                guard let webView else { return }
                guard let list else {
                    NSLog("MoviePrint network policy failed: %@", error?.localizedDescription ?? "Unknown error")
                    webView.loadHTMLString("<p>MoviePrint could not enable network protection.</p>", baseURL: nil)
                    return
                }
                contentController.add(list)
                webView.loadFileURL(indexURL, allowingReadAccessTo: uiDirectory)
            }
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

private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

final class NavigationCoordinator: NSObject, WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard navigationAction.targetFrame?.isMainFrame == true,
              let url = navigationAction.request.url,
              url.isFileURL || url.absoluteString == "about:blank" else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}

@MainActor
final class MoviePrintBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    private var securityScopedURLs: [URL] = []
    private var database: MoviePrintSQLiteDatabase?
    private let mediaEngine = MoviePrintMediaEngine()
    let frameHandler = MoviePrintFrameSchemeHandler()
    var videoSchemeHandler: MoviePrintVideoSchemeHandler?
    private var menuCommandObserver: NSObjectProtocol?
    private let pressure = DispatchSource.makeMemoryPressureSource(
        eventMask: [.normal, .warning, .critical], queue: .main
    )
    private var previewBudgetMB = normalPreviewBudgetMB
    // Allow four MiB of decoded player images per GiB of physical memory.
    private static let normalPreviewBudgetMB = min(96, max(24, Int(ProcessInfo.processInfo.physicalMemory >> 30) * 4))

    override init() {
        super.init()
        pressure.setEventHandler { [weak self] in
            guard let self else { return }
            let event = self.pressure.data
            let critical = event.contains(.critical)
            let constrained = critical || event.contains(.warning)
            self.previewBudgetMB = constrained ? (critical ? 4 : 12) : Self.normalPreviewBudgetMB
            if constrained {
                Task { await self.mediaEngine.releaseIdleResources() }
            }
            self.emit(event: "memory-pressure", arguments: [
                critical ? "critical" : (constrained ? "warning" : "normal"), self.previewBudgetMB
            ])
        }
        pressure.activate()
        menuCommandObserver = NotificationCenter.default.addObserver(
            forName: .moviePrintMenuCommand,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let command = notification.userInfo?["command"] as? String else { return }
            Task { @MainActor in
                self?.handleMenuCommand(command)
            }
        }
    }

    private func handleMenuCommand(_ command: String) {
        switch command {
        case "undo", "redo":
            emit(event: command)
        case "resetZoom", "zoomIn", "zoomOut":
            emit(event: "send-zoom-level", arguments: [command])
        case "reload":
            webView?.reload()
        case "resetApplication":
            Task { await resetApplicationData() }
        default:
            NSLog("MoviePrint received an unknown menu command: %@", command)
        }
    }

    private func resetApplicationData() async {
        guard let webView else { return }
        await mediaEngine.closeAllSessions()
        frameHandler.clear()
        do {
            try MoviePrintFFmpegProxy.clearCache()
        } catch {
            NSLog("MoviePrint could not clear cached video proxies during reset: %@", error.localizedDescription)
        }

        do {
            let localDatabase = try databaseInstance()
            try localDatabase.deleteReduxStateTable()
            try localDatabase.createReduxStateTable()
            try localDatabase.deleteFrameScanTables(fileId: nil)
        } catch {
            NSLog("MoviePrint could not clear local project data during reset: %@", error.localizedDescription)
            return
        }

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            webView.configuration.websiteDataStore.removeData(
                ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(),
                modifiedSince: .distantPast
            ) {
                continuation.resume()
            }
        }
        webView.reload()
    }

    static var bootstrapScript: String {
        let fileManager = FileManager.default
        let desktopURL = fileManager.urls(for: .desktopDirectory, in: .userDomainMask).first
            ?? fileManager.homeDirectoryForCurrentUser.appendingPathComponent("Desktop", isDirectory: true)
        let supportURL = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fileManager.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support", isDirectory: true)
        let userDataURL = supportURL.appendingPathComponent("MoviePrint_v004", isDirectory: true)
        try? fileManager.createDirectory(at: userDataURL, withIntermediateDirectories: true)
        let paths = ["desktop": desktopURL.path, "userData": userDataURL.path]
        let jsonData = try! JSONSerialization.data(withJSONObject: paths, options: [.sortedKeys])
        let pathsJSON = String(data: jsonData, encoding: .utf8)!
        let databaseURL = userDataURL.appendingPathComponent("moviePrint_frames.db")
        let initialStateScript: String
        do {
            let database = try MoviePrintSQLiteDatabase(path: databaseURL.path)
            if let row = try database.loadReduxState(),
               let stateData = row.state.data(using: .utf8),
               let stateObject = try? JSONSerialization.jsonObject(with: stateData, options: [.fragmentsAllowed]),
               let safeData = try? JSONSerialization.data(withJSONObject: stateObject, options: [.fragmentsAllowed, .sortedKeys]),
               let safeJSON = String(data: safeData, encoding: .utf8) {
                initialStateScript = "window.MoviePrintPersistedReduxState = \(safeJSON);"
            } else {
                initialStateScript = ""
            }
        } catch {
            NSLog("MoviePrint could not load its existing SQLite state: \(error.localizedDescription)")
            initialStateScript = ""
        }

        return """
        window.MoviePrintNativePaths = Object.freeze(\(pathsJSON));
        \(initialStateScript)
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
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.frameInfo.isMainFrame, message.name == "moviePrint",
              let body = message.body as? [String: Any],
              let requestID = body["id"] as? String,
              let method = body["method"] as? String else {
            return
        }

        let parameters = body["params"] as? [String: Any] ?? [:]

        Task { @MainActor in
            do {
                let value = try await self.handle(method: method, parameters: parameters)
                self.reply(id: requestID, succeeded: true, value: value)
            } catch {
                self.reply(id: requestID, succeeded: false, error: error.localizedDescription)
            }
        }
    }

    private func requireClick(_ button: String) async throws {
        guard let webView,
              let allowed = try await webView.callAsyncJavaScript(
                "return globalThis.consumeClick(button)",
                arguments: ["button": button], in: nil, contentWorld: .defaultClient
              ) as? Bool, allowed else {
            throw MoviePrintBridgeError.operationFailed("This action requires a user click.")
        }
    }

    private func frameResponse(_ frame: MoviePrintCapturedFrame, fileId: String, resource: Bool) -> [String: Any] {
        var response: [String: Any] = [
            "requestedFrameNumber": frame.requestedFrameNumber, "frameNumber": frame.actualFrameNumber,
            "width": frame.width, "height": frame.height, "mimeType": frame.mimeType, "colorArray": frame.colorArray
        ]
        if resource, let url = frameHandler.offer(frame, fileId: fileId) {
            response["resourceURL"] = url
        } else {
            response["base64"] = frame.data.base64EncodedString()
        }
        return response
    }

    private func handle(method: String, parameters: [String: Any]) async throws -> Any {
        switch method {
        case "app.latestRelease":
            try await requireClick("checkForUpdatesBtn")
            guard let url = URL(string: "https://api.github.com/repos/LighScan/MoviePrint/releases/latest") else {
                throw MoviePrintBridgeError.invalidParameters("Invalid release URL.")
            }
            let configuration = URLSessionConfiguration.ephemeral
            configuration.httpCookieStorage = nil
            configuration.urlCredentialStorage = nil
            configuration.urlCache = nil
            let session = URLSession(configuration: configuration)
            defer { session.invalidateAndCancel() }
            let (data, response) = try await session.data(
                for: URLRequest(url: url, timeoutInterval: 15), delegate: RejectRedirects()
            )
            if (response as? HTTPURLResponse)?.statusCode == 404 { return NSNull() }
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let release = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let tag = release["tag_name"] as? String else {
                throw MoviePrintBridgeError.operationFailed("Could not read the latest GitHub release.")
            }
            return ["tag_name": tag]

        case "app.info":
            #if arch(arm64)
            let architecture = "arm64"
            #else
            let architecture = "unsupported"
            #endif
            return [
                "name": "MoviePrint",
                "version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "5.0.3",
                "buildCommit": Bundle.main.infoDictionary?["MoviePrintGitCommit"] as? String ?? "unknown",
                "platform": "darwin",
                "architecture": architecture,
                "systemVersion": ProcessInfo.processInfo.operatingSystemVersionString,
                "previewBudgetMB": previewBudgetMB,
                "bridgeVersion": 1
            ]

        case "database.saveReduxState":
            guard let timeStamp = parameters["timeStamp"] as? String,
                  let state = parameters["state"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("Redux state timestamp and serialized state are required.")
            }
            try databaseInstance().saveReduxState(
                id: parameters["stateId"] as? String ?? MoviePrintSQLiteDatabase.reduxStateID,
                timeStamp: timeStamp,
                state: state
            )
            return ["saved": true]

        case "database.deleteReduxState":
            try databaseInstance().deleteReduxStateTable()
            try databaseInstance().createReduxStateTable()
            return ["saved": true]

        case "database.deleteFrameScanTables":
            try databaseInstance().deleteFrameScanTables(fileId: parameters["fileId"] as? String)
            return ["deleted": true]

        case "database.insertFrameScanArray":
            guard let fileId = parameters["fileId"] as? String,
                  let input = parameters["records"] as? [[String: Any]] else {
                throw MoviePrintBridgeError.invalidParameters("A file ID and frame-scan records are required.")
            }
            let records = try input.map { item -> MoviePrintFrameScanRecord in
                guard let frameNumber = item["frameNumber"] as? Int else {
                    throw MoviePrintBridgeError.invalidParameters("Each frame-scan record requires a frame number.")
                }
                let differenceValue = (item["differenceValue"] as? NSNumber)?.doubleValue
                return MoviePrintFrameScanRecord(
                    frameNumber: frameNumber,
                    differenceValue: differenceValue,
                    meanColor: item["meanColor"] as? String
                )
            }
            try databaseInstance().insertFrameScanArray(records, fileId: fileId)
            return ["saved": records.count]

        case "database.insertFaceScanArray":
            guard let fileId = parameters["fileId"] as? String,
                  let records = parameters["records"] as? [[String: Any]] else {
                throw MoviePrintBridgeError.invalidParameters("A file ID and face-scan records are required.")
            }
            try databaseInstance().insertFaceScanArray(records, fileId: fileId)
            return ["saved": records.count]

        case "database.getFrameScanByFileId":
            guard let fileId = parameters["fileId"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID is required.")
            }
            return try databaseInstance().getFrameScanByFileId(fileId).map { record in
                [
                    "frameNumber": record.frameNumber,
                    "differenceValue": record.differenceValue.map { $0 as Any } ?? NSNull(),
                    "meanColor": record.meanColor.map { $0 as Any } ?? NSNull()
                ]
            }

        case "database.getFaceScanByFileId":
            guard let fileId = parameters["fileId"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID is required.")
            }
            return try databaseInstance().getFaceScanByFileId(
                fileId,
                frameNumbers: parameters["frameNumbers"] as? [Int]
            )

        case "database.getFrameScanCount":
            guard let fileId = parameters["fileId"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID is required.")
            }
            if let count = try databaseInstance().getFrameScanCount(fileId) {
                return count
            }
            return NSNull()

        case "app.dataDirectory":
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

        case "files.chooseMovieReplacement":
            guard let defaultPath = parameters["defaultPath"] as? String,
                  !defaultPath.isEmpty else {
                throw MoviePrintBridgeError.invalidParameters("An existing movie path is required to open the replacement dialog.")
            }
            return chooseMovieReplacement(defaultPath: defaultPath) ?? NSNull()

        case "media.openSession":
            guard let fileId = parameters["fileId"] as? String,
                  let filePath = parameters["filePath"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID and video path are required.")
            }
            let metadata = try await mediaEngine.openSession(fileId: fileId, filePath: filePath)
            return [
                "fileId": fileId,
                "frameCount": metadata.frameCount,
                "width": metadata.width,
                "height": metadata.height,
                "fps": metadata.fps,
                "fourCC": metadata.fourCC,
                "duration": metadata.duration
            ]

        case "media.playbackURL":
            guard let fileId = parameters["fileId"] as? String,
                  let filePath = parameters["filePath"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID and video path are required for HTML5 playback.")
            }
            guard let videoSchemeHandler else {
                throw MoviePrintBridgeError.operationFailed("The native video stream handler is unavailable.")
            }
            let sourceURL = try await mediaEngine.playbackURL(fileId: fileId, filePath: filePath)
            videoSchemeHandler.setSourceURL(sourceURL, for: fileId)
            return ["url": "movieprint-video://media/\(fileId)"]

        case "media.scanScenes":
            guard let fileId = parameters["fileId"] as? String,
                  let filePath = parameters["filePath"] as? String,
                  let sheetId = parameters["sheetId"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID, video path and sheet ID are required.")
            }
            let transformDictionary = parameters["transformObject"] as? [String: Any] ?? [:]
            let transformData = try JSONSerialization.data(withJSONObject: transformDictionary)
            let transform = try JSONDecoder().decode(MoviePrintTransform.self, from: transformData)
            let detectionMethod = MoviePrintShotDetectionMethod(
                rawValue: parameters["detectionMethod"] as? String ?? "meanAverage"
            ) ?? .meanAverage
            let useRatio = parameters["useRatio"] as? Bool ?? false
            let threshold = parameters["threshold"] as? Double ?? 6.0

            emit(event: "clearScenes", arguments: [fileId, sheetId])
            emit(event: "start-requestIdleCallback-for-sceneQueue")
            let startedAt = Date()
            let result = try await mediaEngine.scanScenes(
                fileId: fileId,
                filePath: filePath,
                sheetId: sheetId,
                useRatio: useRatio,
                threshold: threshold,
                transform: transform,
                detectionMethod: detectionMethod,
                progress: { [bridge = self] percentage in
                    await MainActor.run {
                        bridge.emit(event: "progress", arguments: [fileId, percentage])
                    }
                },
                previewScenes: { [bridge = self] scenes in
                    await MainActor.run {
                        let batch = scenes.map { scene in
                            [
                                "fileId": scene.fileId,
                                "sheetId": scene.sheetId,
                                "start": scene.start,
                                "length": scene.length,
                                "colorArray": scene.colorArray
                            ] as [String: Any]
                        }
                        bridge.emit(event: "receive-some-scenes-from-sceneQueue", arguments: [batch])
                    }
                }
            )

            if result.cancelled {
                emit(
                    event: "progressMessage",
                    arguments: ["error", "File scanning cancelled at frame \(result.frameCount)", 6000]
                )
                return ["cancelled": true, "frameCount": result.frameCount]
            }

            try databaseInstance().insertFrameScanArray(result.records, fileId: fileId)
            let elapsed = max(0.001, Date().timeIntervalSince(startedAt))
            let scanDuration = elapsed > 180
                ? "\(Int(elapsed / 60)) minutes"
                : "\(Int(elapsed)) seconds"
            let framesPerSecond = Int(Double(result.frameCount) / elapsed)
            let message = "File scanning took \(scanDuration) (\(framesPerSecond) fps)"

            emit(
                event: "received-get-file-scan",
                arguments: [fileId, filePath, useRatio, sheetId]
            )
            emit(event: "progress", arguments: [fileId, 100])
            emit(event: "progressMessage", arguments: ["info", message, 5000])
            return [
                "cancelled": false,
                "frameCount": result.frameCount,
                "savedFrameMetrics": result.records.count
            ]

        case "media.cancelSceneScan":
            guard let fileId = parameters["fileId"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID is required.")
            }
            await mediaEngine.cancelSceneScan(fileId: fileId)
            return ["cancelled": true]

        case "media.detectInOutPoints":
            guard let fileId = parameters["fileId"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID is required.")
            }
            let points = try await mediaEngine.detectInOutPoints(
                fileId: fileId,
                useRatio: parameters["useRatio"] as? Bool ?? false,
                searchLength: parameters["searchLength"] as? Int ?? 300,
                threshold: parameters["threshold"] as? Double ?? 20
            )
            return [
                "fadeInPoint": points.fadeInPoint,
                "fadeOutPoint": points.fadeOutPoint
            ]

        case "media.closeSession":
            guard let fileId = parameters["fileId"] as? String else {
                throw MoviePrintBridgeError.invalidParameters("A file ID is required.")
            }
            await mediaEngine.closeSession(fileId: fileId)
            frameHandler.clear(fileId: fileId)
            videoSchemeHandler?.removeSourceURL(for: fileId)
            return ["closed": true]

        case "media.readFrames":
            guard let fileId = parameters["fileId"] as? String,
                  let frameNumbers = parameters["frameNumbers"] as? [Int] else {
                throw MoviePrintBridgeError.invalidParameters("A file ID and list of frame numbers are required.")
            }
            let transformDictionary = parameters["transformObject"] as? [String: Any] ?? [:]
            let transformData = try JSONSerialization.data(withJSONObject: transformDictionary)
            let transform = try JSONDecoder().decode(MoviePrintTransform.self, from: transformData)
            let format = MoviePrintImageFormat(rawValue: parameters["imageFormat"] as? String ?? "jpg") ?? .jpg
            let requests = frameNumbers.map { frameNumber in
                Result {
                    try MoviePrintFrameCaptureRequest(
                        fileId: fileId,
                        frameNumber: frameNumber,
                        useRatio: parameters["useRatio"] as? Bool ?? false,
                        frameSize: parameters["frameSize"] as? Int ?? 0,
                        imageFormat: format,
                        jpegQuality: parameters["jpegQuality"] as? Int ?? 90,
                        transformObject: transform,
                        useAspectRatio: parameters["useAspectRatio"] as? Bool ?? false
                    )
                }
            }
            let valid = requests.compactMap { try? $0.get() }
            let resource = parameters["delivery"] as? String == "resource"
            var batch: [Result<MoviePrintCapturedFrame, Error>] = []
            if let first = valid.first, (1...1280).contains(first.frameSize), valid.count <= 6 {
                batch = try await mediaEngine.readThumbnails(valid, preview: parameters["preview"] as? Bool == true)
            }
            var iterator = batch.makeIterator()
            var capturedFrames: [[String: Any]] = []
            for (frameNumber, result) in zip(frameNumbers, requests) {
                do {
                    let request = try result.get()
                    let captured: MoviePrintCapturedFrame
                    if let frame = iterator.next() {
                        captured = try frame.get()
                    } else {
                        captured = try await mediaEngine.readFrame(request, transform: transform)
                    }
                    capturedFrames.append(frameResponse(captured, fileId: fileId, resource: resource))
                } catch {
                    // A single damaged/unseekable frame must not discard the
                    // rest of this thumbnail batch. The renderer keeps an
                    // empty placeholder and shows a consolidated warning.
                    NSLog(
                        "MoviePrint thumbnail decode failed for %@ at frame %d: %@",
                        fileId,
                        frameNumber,
                        error.localizedDescription
                    )
                    capturedFrames.append([
                        "requestedFrameNumber": frameNumber,
                        "frameNumber": frameNumber,
                        "width": 0,
                        "height": 0,
                        "mimeType": format == .jpg ? "image/jpeg" : "image/png",
                        "colorArray": [0, 0, 0],
                        "base64": "",
                        "error": error.localizedDescription
                    ])
                }
            }
            return capturedFrames

        case "media.readFrame":
            guard let fileId = parameters["fileId"] as? String,
                  let frameNumber = parameters["frameNumber"] as? Int else {
                throw MoviePrintBridgeError.invalidParameters("A file ID and frame number are required.")
            }
            let transformDictionary = parameters["transformObject"] as? [String: Any] ?? [:]
            let transformData = try JSONSerialization.data(withJSONObject: transformDictionary)
            let transform = try JSONDecoder().decode(MoviePrintTransform.self, from: transformData)
            let format = MoviePrintImageFormat(rawValue: parameters["imageFormat"] as? String ?? "jpg") ?? .jpg
            let request = try MoviePrintFrameCaptureRequest(
                fileId: fileId,
                frameNumber: frameNumber,
                useRatio: parameters["useRatio"] as? Bool ?? false,
                frameSize: parameters["frameSize"] as? Int ?? 0,
                imageFormat: format,
                jpegQuality: parameters["jpegQuality"] as? Int ?? 95,
                transformObject: transform,
                useAspectRatio: parameters["useAspectRatio"] as? Bool ?? false
            )
            let captured: MoviePrintCapturedFrame
            if parameters["preview"] as? Bool == true, (1...640).contains(request.frameSize) {
                let frames = try await mediaEngine.readThumbnails([request], preview: true)
                captured = try frames[0].get()
            } else {
                captured = try await mediaEngine.readFrame(request, transform: transform)
            }
            return frameResponse(captured, fileId: fileId, resource: parameters["delivery"] as? String == "resource")

        case "media.closeAllSessions":
            await mediaEngine.closeAllSessions()
            frameHandler.clear()
            videoSchemeHandler?.removeAllSourceURLs()
            return ["closed": true]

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

        case "files.writeBase64File":
            return try writeBase64File(parameters)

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
            guard let value = parameters["url"] as? String, let url = URL(string: value) else {
                throw MoviePrintBridgeError.invalidParameters("Invalid external link.")
            }
            switch value {
            case "https://github.com/LighScan/MoviePrint/releases":
                try await requireClick("openReleasesBtn")
            case "mailto:lighscan.mm@gmail.com?subject=MoviePrint%3A%20feedback%2Fsuggestion%2Fquestion":
                try await requireClick("onOpenFeedbackFormBtn")
            default:
                throw MoviePrintBridgeError.invalidParameters("External link is not permitted.")
            }
            NSWorkspace.shared.open(url)
            return ["opened": true]

        case "app.log":
            let level = parameters["level"] as? String ?? "info"
            let message = parameters["message"] as? String ?? ""
            NSLog("[MoviePrint][%@] %@", level, message)
            let logURL = try appendDiagnosticLog(level: level, message: message)
            return ["logged": true, "path": logURL.path]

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
                "textChunks": try PNGTextChunkReader.readTextChunks(from: data)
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

    private func databaseInstance() throws -> MoviePrintSQLiteDatabase {
        if let database {
            return database
        }

        let supportDirectory = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        let userDataDirectory = supportDirectory.appendingPathComponent("MoviePrint_v004", isDirectory: true)
        try FileManager.default.createDirectory(at: userDataDirectory, withIntermediateDirectories: true)
        let databaseURL = userDataDirectory.appendingPathComponent("moviePrint_frames.db")
        let database = try MoviePrintSQLiteDatabase(path: databaseURL.path)
        self.database = database
        return database
    }

    private func movieFileDescriptor(for url: URL) -> [String: Any] {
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

    private func chooseMovieReplacement(defaultPath: String) -> [String: Any]? {
        let originalURL = URL(fileURLWithPath: defaultPath)
        let panel = NSOpenPanel()
        panel.title = "Replace movie"
        panel.message = "Choose the video file that should replace the selected movie."
        panel.prompt = "Replace with"
        let additionalTypes = ["divx", "mkv", "ogg", "vob"]
            .compactMap { UTType(filenameExtension: $0) }
        panel.allowedContentTypes = [.movie, .video] + additionalTypes
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.canChooseFiles = true

        let originalDirectory = originalURL.deletingLastPathComponent()
        var isDirectory: ObjCBool = false
        if FileManager.default.fileExists(atPath: originalDirectory.path, isDirectory: &isDirectory),
           isDirectory.boolValue {
            panel.directoryURL = originalDirectory
        }
        panel.nameFieldStringValue = originalURL.lastPathComponent

        guard panel.runModal() == .OK, let selectedURL = panel.url else {
            return nil
        }
        return movieFileDescriptor(for: selectedURL)
    }

    func handleFileDragEntered() {
        emit(event: "native-files-drag-entered")
    }

    func handleFileDragExited() {
        emit(event: "native-files-drag-exited")
    }

    func handleDroppedFiles(_ urls: [URL]) {
        let descriptors = urls.filter(isSupportedMovieURL).map { movieFileDescriptor(for: $0) }
        guard !descriptors.isEmpty else { return }
        emit(event: "native-files-dropped", arguments: [descriptors])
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
        return panel.urls.map { movieFileDescriptor(for: $0) }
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

    private func writeBase64File(_ parameters: [String: Any]) throws -> Any {
        guard let id = parameters["id"] as? String, !id.isEmpty,
              let path = parameters["path"] as? String, !path.isEmpty,
              let base64 = parameters["base64"] as? String,
              let data = Data(base64Encoded: base64) else {
            throw MoviePrintBridgeError.invalidParameters("A file ID, destination path and valid base64 image are required.")
        }

        let overwrite = parameters["overwrite"] as? Bool ?? false
        let requestedURL = URL(fileURLWithPath: path)
        let parentDirectory = requestedURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(
            at: parentDirectory,
            withIntermediateDirectories: true
        )

        var destinationURL = requestedURL
        if !overwrite && FileManager.default.fileExists(atPath: destinationURL.path) {
            let baseName = requestedURL.deletingPathExtension().lastPathComponent
            let fileExtension = requestedURL.pathExtension
            var foundAlternative = false
            for index in 1...999 {
                let name = "\(baseName) edit \(index)"
                let candidate = parentDirectory
                    .appendingPathComponent(name)
                    .appendingPathExtension(fileExtension)
                if !FileManager.default.fileExists(atPath: candidate.path) {
                    destinationURL = candidate
                    foundAlternative = true
                    break
                }
            }
            guard foundAlternative else {
                throw MoviePrintBridgeError.operationFailed("No unused filename was available for the exported frame.")
            }
        }

        do {
            try data.write(to: destinationURL, options: .atomic)
        } catch {
            throw MoviePrintBridgeError.operationFailed(
                "Could not save frame: \(error.localizedDescription)"
            )
        }

        let isSingleThumb = parameters["isSingleThumb"] as? Bool ?? true
        let emitSavedEvent = parameters["emitSavedEvent"] as? Bool ?? true
        if emitSavedEvent {
            emit(event: "received-saved-file", arguments: [id, destinationURL.path, isSingleThumb])
        }
        return ["saved": true, "path": destinationURL.path]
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

    private func appendDiagnosticLog(level: String, message: String) throws -> URL {
        let fileManager = FileManager.default
        let logURL = try diagnosticLogDirectory().appendingPathComponent("MoviePrint-Error.log", isDirectory: false)

        if !fileManager.fileExists(atPath: logURL.path) {
            let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "unknown"
            let buildCommit = Bundle.main.infoDictionary?["MoviePrintGitCommit"] as? String ?? "unknown"
            let systemVersion = ProcessInfo.processInfo.operatingSystemVersionString
            let header = """
            MoviePrint diagnostic log
            Version: \(version)
            Build: \(buildCommit)
            macOS: \(systemVersion)
            ----------------------------------------

            """
            guard fileManager.createFile(atPath: logURL.path, contents: Data(header.utf8)) else {
                throw MoviePrintBridgeError.operationFailed(String(localized: "The MoviePrint diagnostic log could not be created."))
            }
        }

        let timestamp = ISO8601DateFormatter().string(from: Date())
        let entry = "\(timestamp) [\(level.uppercased())] \(message)\n"
        let handle = try FileHandle(forWritingTo: logURL)
        defer { try? handle.close() }
        try handle.seekToEnd()
        try handle.write(contentsOf: Data(entry.utf8))
        return logURL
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
        pressure.cancel()
        if let menuCommandObserver { NotificationCenter.default.removeObserver(menuCommandObserver) }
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
