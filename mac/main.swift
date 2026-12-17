// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit
import CryptoKit
import IOKit
import WebKit

private typealias JSON = [String: Any]
private let appName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "LiLi!"
private let resources = Bundle.main.resourceURL!
private let indexFile = resources.appendingPathComponent("ui/index.html")
private let dataDir: URL = {
    let support = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support", isDirectory: true)
    for name in ["拾屏", "APPseat"] {
        let legacy = support.appendingPathComponent(name, isDirectory: true)
        if FileManager.default.fileExists(atPath: legacy.path) { return legacy }
    }
    return support.appendingPathComponent("LiLi!", isDirectory: true)
}()
private let remote = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Biome/streams/restricted/App.InFocus/remote", isDirectory: true)
private let engineActions: Set<String> = ["read", "apply"]
private let focusHint = "暂时无法读取，请重新选择使用记录。"

private struct Problem: Error {
    let message: String
    init(_ text: String) { message = text }
}

private func prepareDirectory() throws {
    let fm = FileManager.default
    try fm.createDirectory(at: dataDir, withIntermediateDirectories: true,
                           attributes: [.posixPermissions: 0o700])
    guard try fm.attributesOfItem(atPath: dataDir.path)[.type] as? FileAttributeType == .typeDirectory else {
        throw Problem("本地数据路径不是独立文件夹。")
    }
    try fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: dataDir.path)
}

private func object(_ bytes: Data) throws -> JSON {
    guard let data = try? JSONSerialization.jsonObject(with: bytes) as? JSON else {
        throw Problem("无法识别返回的数据，请检查本地文件。")
    }
    return data
}

private func preferences(_ request: JSON, save: Bool) throws -> JSON {
    let fm = FileManager.default
    let target = dataDir.appendingPathComponent("prefs.json")
    var value: JSON
    if save {
        guard let settings = request["value"] as? JSON else { throw Problem("设置内容无效。") }
        value = settings
    } else {
        // Discard only the obsolete files owned by the old layout engine.
        for name in ["current.plist", "icons.json"] {
            let file = dataDir.appendingPathComponent(name)
            if fm.fileExists(atPath: file.path),
               try fm.attributesOfItem(atPath: file.path)[.type] as? FileAttributeType == .typeRegular {
                try fm.removeItem(at: file)
            }
        }
        guard fm.fileExists(atPath: target.path) else { return [:] }
        guard try fm.attributesOfItem(atPath: target.path)[.type] as? FileAttributeType == .typeRegular else {
            throw Problem("设置文件类型异常。")
        }
        value = try object(Data(contentsOf: target))
    }
    var changed = false
    if var profiles = value["byDevice"] as? [String: JSON] {
        for device in profiles.keys where profiles[device]?["custom"] != nil {
            profiles[device]?.removeValue(forKey: "custom")
            changed = true
        }
        value["byDevice"] = profiles
    }
    if save || changed {
        try JSONSerialization.data(withJSONObject: value).write(to: target, options: .atomic)
        try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: target.path)
    }
    return save ? [:] : value
}

private func folderTag(_ folder: URL) -> String? {
    let id = folder.lastPathComponent.uppercased()
    guard UUID(uuidString: id) != nil else { return nil }
    return SHA256.hash(data: Data(id.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
}

private func knownFolder(_ request: JSON) -> URL? {
    guard let id = request["folder"] as? String, let uuid = UUID(uuidString: id) else { return nil }
    let path = remote.appendingPathComponent(uuid.uuidString, isDirectory: true)
    return folderTag(path) == request["tag"] as? String ? path : nil
}

private func focusFiles(_ request: JSON, chosen: URL?) throws -> JSON {
    let tag = request["tag"] as? String ?? ""
    let fm = FileManager.default
    let excluded = Set(request["exclude"] as? [String] ?? [])
    let folder: URL
    var scopedURL: URL?
    defer { scopedURL?.stopAccessingSecurityScopedResource() }
    if let chosen {
        folder = chosen
    } else {
        // Biome UUIDs and USB IDs are unrelated. Offer a single unclaimed source
        // for confirmation, but never read its events or bind it without a choice.
        if tag.isEmpty {
            let candidates = try fm.contentsOfDirectory(at: remote, includingPropertiesForKeys: [.isDirectoryKey, .isSymbolicLinkKey]).filter {
                guard let key = folderTag($0), !excluded.contains(key),
                      let info = try? $0.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey]) else { return false }
                return info.isDirectory == true && info.isSymbolicLink != true
            }
            guard candidates.count == 1, let path = candidates.first, let key = folderTag(path) else {
                throw Problem("请选择这台 iPhone 的使用记录。")
            }
            return ["candidate": ["tag": key, "folder": path.lastPathComponent]]
        }
        var saved: URL?
        if let id = request["folder"] as? String, UUID(uuidString: id) != nil {
            let location = dataDir.appendingPathComponent(id + ".bookmark")
            if let bytes = try? Data(contentsOf: location) {
                var stale = false
                if let u = try? URL(resolvingBookmarkData: bytes, options: [.withSecurityScope, .withoutUI, .withoutMounting], relativeTo: nil, bookmarkDataIsStale: &stale),
                   !stale, folderTag(u) == tag, u.standardizedFileURL == knownFolder(request)?.standardizedFileURL,
                   u.startAccessingSecurityScopedResource() {
                    scopedURL = u; saved = u
                }
            }
        }
        if let known = saved ?? knownFolder(request) {
            folder = known
        } else {
            guard let match = try fm.contentsOfDirectory(at: remote, includingPropertiesForKeys: nil)
                .first(where: { folderTag($0) == tag }) else { throw Problem(focusHint) }
            folder = match
        }
    }
    guard let actual = folderTag(folder) else {
        throw Problem("请选择这台 iPhone 的记录文件夹。")
    }
    guard !excluded.contains(actual), tag.isEmpty || actual == tag else { throw Problem("记录与当前 iPhone 不符。") }
    let info = try folder.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
    guard info.isDirectory == true, info.isSymbolicLink != true else { throw Problem("请选择实际的设备文件夹。") }
    var files: [String] = []
    var total = 0
    let items = try fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
        .filter { $0.lastPathComponent.range(of: "^[0-9]{14,17}$", options: .regularExpression) != nil }
        .sorted { $0.lastPathComponent < $1.lastPathComponent }
    guard !items.isEmpty else { throw Problem("该文件夹内没有使用记录，请检查屏幕时间同步。") }
    for url in items {
        let attrs = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard attrs.isRegularFile == true, attrs.isSymbolicLink != true,
              let size = attrs.fileSize, size > 0, size <= 16_000_000, total + size <= 96_000_000 else {
            throw Problem("使用记录大小或文件类型异常，已停止读取。")
        }
        let bytes = try Data(contentsOf: url)
        guard bytes.count == size else { throw Problem("使用记录正在同步，请稍后重试。") }
        files.append(bytes.base64EncodedString())
        total += size
    }
    let id = folder.lastPathComponent.uppercased()
    if chosen != nil, folder.deletingLastPathComponent().standardizedFileURL.path == remote.standardizedFileURL.path,
       let data = try? folder.bookmarkData(options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess], includingResourceValuesForKeys: nil, relativeTo: nil) {
        try? data.write(to: dataDir.appendingPathComponent(id + ".bookmark"), options: .atomic)
    }
    return ["files": files, "tag": actual, "folder": id]
}

// The pipes are drained concurrently. No request or raw engine response is left on disk.
private func runEngine(_ request: JSON, action: String) throws -> JSON {
    guard engineActions.contains(action), JSONSerialization.isValidJSONObject(request) else {
        throw Problem("无效的整理操作。")
    }
    let input = try JSONSerialization.data(withJSONObject: request)
    let process = Process(), stdin = Pipe(), stdout = Pipe()
    process.executableURL = resources.appendingPathComponent("engine/engine")
    process.arguments = [dataDir.path]
    process.currentDirectoryURL = dataDir
    process.standardInput = stdin
    process.standardOutput = stdout
    process.standardError = FileHandle.nullDevice
    do { try process.run() } catch { throw Problem("无法启动本地整理引擎，请检查应用是否完整。") }
    let seconds = action == "apply" ? 300 : 180
    let expiry = DispatchWorkItem {
        guard process.isRunning else { return }
        process.terminate()
        DispatchQueue.global().asyncAfter(deadline: .now() + 10) {
            if process.isRunning { kill(process.processIdentifier, SIGKILL) }
        }
    }
    let started = DispatchTime.now()
    DispatchQueue.global().asyncAfter(deadline: started + .seconds(seconds), execute: expiry)
    defer { expiry.cancel() }
    let writer = stdin.fileHandleForWriting
    DispatchQueue.global(qos: .userInitiated).async {
        defer { try? writer.close() }
        _ = fcntl(writer.fileDescriptor, F_SETNOSIGPIPE, 1)
        try? writer.write(contentsOf: input)
    }
    let result = try stdout.fileHandleForReading.readToEnd() ?? Data()
    process.waitUntilExit()
    if DispatchTime.now() >= started + .seconds(seconds) {
        throw Problem(action == "apply" ? "写入超时，请重新读取并核对手机，勿重复写入。" : "整理引擎响应超时，请重试。")
    }
    if let obj = try? object(result), process.terminationStatus == 0 || obj["error"] is String {
        return obj
    }
    throw Problem("整理引擎未能完成操作，请检查本地数据与设备连接。")
}

@MainActor private final class LiLiApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    private var window: NSWindow!
    private var web: WKWebView!
    private let queue = DispatchQueue(label: "app.lili.local", qos: .userInitiated)
    private var engineBusy = false
    private var previewClick: (plan: NSDictionary, time: TimeInterval)?
    private var writes = 0
    private var smokePath: URL?
    private var smokeStarted = false
    private var activity: NSObjectProtocol?

    private var usbPort: IONotificationPortRef?
    private var arrivals: io_iterator_t = 0
    private var departures: io_iterator_t = 0
    private var session = 0
    private var currentBase: String?
    private var pendingRead: DispatchWorkItem?

    private func watchConnections() {
        guard let port = IONotificationPortCreate(kIOMainPortDefault) else { return }
        usbPort = port
        IONotificationPortSetDispatchQueue(port, .main)
        let match: [String: Any] = [kIOProviderClassKey: "IOUSBHostDevice",
            kIOPropertyMatchKey: ["idVendor": 0x05ac, "USB Product Name": "iPhone"] as [String: Any]]
        let result = IOServiceAddMatchingNotification(port, kIOFirstMatchNotification, match as CFDictionary, { context, iterator in
            guard let context else { return }
            let app = Unmanaged<LiLiApp>.fromOpaque(context).takeUnretainedValue()
            app.drainConnections(iterator, notify: true)
        }, Unmanaged.passUnretained(self).toOpaque(), &arrivals)
        if result == KERN_SUCCESS { drainConnections(arrivals, notify: false) }
        let removed = IOServiceAddMatchingNotification(port, kIOTerminatedNotification, match as CFDictionary, { context, iterator in
            guard let context else { return }
            let app = Unmanaged<LiLiApp>.fromOpaque(context).takeUnretainedValue()
            app.drainConnections(iterator, notify: true)
        }, Unmanaged.passUnretained(self).toOpaque(), &departures)
        if removed == KERN_SUCCESS { drainConnections(departures, notify: false) }
    }

    private func drainConnections(_ iterator: io_iterator_t, notify: Bool) {
        var found = false
        while true {
            let device = IOIteratorNext(iterator)
            if device == 0 { break }
            IOObjectRelease(device)
            found = true
        }
        guard notify && found else { return }
        pendingRead?.cancel()
        if iterator == departures {
            session += 1
            currentBase = nil
            previewClick = nil
            web.evaluateJavaScript("window.dispatchEvent(new Event('iphone-disconnected'))")
            return
        }
        let read = DispatchWorkItem { [weak self] in
            self?.web.evaluateJavaScript("window.dispatchEvent(new Event('iphone-connected'))")
        }
        pendingRead = read
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: read)
    }

    func applicationWillTerminate(_ notification: Notification) {
        pendingRead?.cancel()
        if arrivals != 0 { IOObjectRelease(arrivals) }
        if departures != 0 { IOObjectRelease(departures) }
        if let usbPort { IONotificationPortDestroy(usbPort) }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let args = CommandLine.arguments
        if let i = args.firstIndex(of: "--smoke") {
            guard i + 1 < args.count else { fail("缺少截图路径") }
            smokePath = URL(fileURLWithPath: args[i + 1])
            DispatchQueue.main.asyncAfter(deadline: .now() + 50) { self.fail("离线测试超时，未生成截图") }
        }
        makeMenus()
        let style: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable]
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1220, height: 835)
        let room = NSWindow.contentRect(forFrameRect: visible, styleMask: style).size
        let size = NSSize(width: min(1270, room.width), height: min(828, room.height))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: style, backing: .buffered, defer: false)
        window.title = appName + "    ·    iPhone 桌面编辑器"
        window.appearance = NSAppearance(named: .aqua)
        window.backgroundColor = NSColor(srgbRed: 252/255, green: 252/255, blue: 245/255, alpha: 1)
        window.titlebarSeparatorStyle = .none
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.contentMinSize = NSSize(width: min(1000, size.width), height: min(680, size.height))
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        window.setFrame(window.constrainFrameRect(window.frame, to: NSScreen.main), display: false)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "bridge")
        // Only an actual click on the visible preview can approve that exact layout.
        config.userContentController.addScriptMessageHandler(self, contentWorld: .defaultClient, name: "pearTap")
        let preview = """
        window.addEventListener('click', event => {
            const button = event.target.closest('button#pear:enabled');
            if (!event.isTrusted || !button?.dataset.plan || !button.getClientRects().length) return;
            window.webkit.messageHandlers.pearTap.postMessage(JSON.parse(button.dataset.plan));
        }, true);
        """
        config.userContentController.addUserScript(WKUserScript(source: preview, injectionTime: .atDocumentStart,
                                                                forMainFrameOnly: true, in: .defaultClient))
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
        web.navigationDelegate = self
        web.underPageBackgroundColor = window.backgroundColor
        web.allowsMagnification = true
        window.contentView = web
        window.makeFirstResponder(web)
        window.makeKeyAndOrderFront(nil)
        if smokePath == nil { watchConnections(); NSApp.activate(ignoringOtherApps: true) }
        guard FileManager.default.fileExists(atPath: indexFile.path) else { fail("缺少本地界面文件") }
        let block = #"[{"trigger":{"url-filter":".*"},"action":{"type":"block"}},{"trigger":{"url-filter":"^file:"},"action":{"type":"ignore-previous-rules"}},{"trigger":{"url-filter":"^data:"},"action":{"type":"ignore-previous-rules"}},{"trigger":{"url-filter":"^blob:"},"action":{"type":"ignore-previous-rules"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "PickOffline", encodedContentRuleList: block) { rule, _ in
            guard let rule else { self.fail("无法启动离线网络限制") }
            self.web.configuration.userContentController.add(rule)
            self.web.loadFileURL(indexFile, allowingReadAccessTo: indexFile.deletingLastPathComponent())
        }
    }

    private func makeMenus() {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            let child = NSMenu(title: title)
            bar.addItem(item)
            item.submenu = child
            return child
        }
        let app = menu(appName)
        app.addItem(withTitle: "关于 " + appName, action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "隐藏 " + appName, action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "退出 " + appName, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = menu("文件")
        file.addItem(withTitle: "关闭", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = menu("编辑")
        for (name, event, key) in [("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),
                                  ("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            if key == "x" { edit.addItem(.separator()) }
            edit.addItem(withTitle: name, action: Selector(event), keyEquivalent: key)
        }
        let view = menu("显示")
        for (name, key, sign) in [("放大","=",1),("缩小","-",-1),("实际大小","0",0)] {
            let item = view.addItem(withTitle: name, action: #selector(zoom(_:)), keyEquivalent: key)
            item.tag = sign
            item.target = self
        }
        let windows = menu("窗口")
        windows.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }

    @objc private func zoom(_ sender: NSMenuItem) {
        web.magnification = 1
        web.pageZoom = sender.tag == 0 ? 1 : min(1.75, max(0.65, web.pageZoom + 0.1 * CGFloat(sender.tag)))
    }

    private func confirm() -> Bool {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "将预览中的布局写入 iPhone？"
        alert.informativeText = "只调整图标和页面，不会删除 App。写入后无法用撤销键还原手机。隐藏页面、专注模式关联的页面和图标空位可能受到影响。写入期间请保持连接。"
        alert.addButton(withTitle: "取消")
        alert.addButton(withTitle: "写入 iPhone")
        return alert.runModal() == .alertSecondButtonReturn
    }

    private func pickFolder(_ request: JSON) -> URL? {
        let panel = NSOpenPanel()
        panel.message = "选择这台 iPhone 的使用记录文件夹。"
        panel.prompt = "读取"
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = false
        panel.allowsMultipleSelection = false
        panel.directoryURL = knownFolder(request) ?? remote
        return panel.runModal() == .OK ? panel.url : nil
    }

    private func isIndex(_ url: URL?) -> Bool {
        guard let url, url.isFileURL else { return false }
        return url.standardizedFileURL.path == indexFile.standardizedFileURL.path
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.targetFrame?.isMainFrame == true && isIndex(navigationAction.request.url) ? .allow : .cancel)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
        func reply(_ obj: JSON) { replyHandler(obj, nil) }
        guard message.webView === web, message.frameInfo.isMainFrame, isIndex(message.frameInfo.request.url),
              isIndex(web.url), let req = message.body as? JSON, let action = req["action"] as? String,
              engineActions.contains(action) || ["prefs", "save", "show", "focus"].contains(action) else {
            reply(["error": "不支持的请求"]); return
        }
        let readTest = CommandLine.arguments.contains("--connected") &&
            (action == "read" || (action == "focus" && req["manual"] as? Bool == false))
        if smokePath != nil && !readTest && action == "prefs" { reply([:]); return }
        if smokePath != nil && !readTest && ["read","apply","focus","save"].contains(action) {
            reply(["error": "离线测试"]); return
        }
        if action == "apply" {
            guard let currentBase, req["base"] as? String == currentBase else {
                reply(["error": "请重新读取当前 iPhone 的桌面。"]); return
            }
        }
        let connection = session
        if message.name == "pearTap" {
            guard action == "apply", !engineBusy else { reply(["cancelled": true]); return }
            previewClick = (req as NSDictionary, ProcessInfo.processInfo.systemUptime)
            reply([:]); return
        }
        let engine = engineActions.contains(action)
        if engine && engineBusy { reply(["error": "上一个整理操作尚未完成，请稍候。"]); return }
        if engine { engineBusy = true }
        if action == "apply" {
            let approved = previewClick.map {
                ProcessInfo.processInfo.systemUptime - $0.time < 1 && $0.plan.isEqual(req as NSDictionary)
            } ?? false
            previewClick = nil
            if !approved && !confirm() { engineBusy = false; reply(["cancelled": true]); return }
        }
        if engine {
            guard session == connection else {
                engineBusy = false; reply(["error": "iPhone 已断开。"]); return
            }
            currentBase = nil
            previewClick = nil
        }
        var folder: URL?
        if action == "focus" && (req["manual"] as? Bool == true) {
            guard let choice = pickFolder(req) else { reply(["cancelled": true]); return }
            folder = choice
        }
        let selected = folder
        let writing = ["save","apply"].contains(action)
        if writing {
            if writes == 0 { activity = ProcessInfo.processInfo.beginActivity(options: .userInitiated, reason: "\(appName) 正在保存数据") }
            writes += 1
        }
        queue.async {
            let result: JSON
            do {
                if action != "focus" { try prepareDirectory() }
                switch action {
                case "read","apply": result = try runEngine(req, action: action)
                case "prefs","save": result = try preferences(req, save: action == "save")
                case "focus": result = try focusFiles(req, chosen: selected)
                case "show": result = [:]
                default: result = ["error": "不支持的操作"]
                }
            } catch let error as Problem { result = ["error": error.message] }
            catch { result = ["error": action == "focus" ? focusHint : "无法访问本地数据，请检查文件权限和磁盘空间。"] }
            DispatchQueue.main.async {
                if engine { self.engineBusy = false }
                if writing {
                    self.writes -= 1
                    if self.writes == 0, let activity = self.activity {
                        ProcessInfo.processInfo.endActivity(activity)
                        self.activity = nil
                    }
                }
                if engine {
                    guard connection == self.session else {
                        reply(["error": "iPhone 已断开。"]); return
                    }
                    self.currentBase = (result["snapshot"] as? JSON)?["base"] as? String
                }
                if action == "show" && result["error"] == nil && !NSWorkspace.shared.open(dataDir) {
                    reply(["error": "无法在访达中打开数据文件夹。"]); return
                }
                reply(result)
            }
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if writes > 0 { NSSound.beep(); return false }
        return true
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        windowShouldClose(window) ? .terminateNow : .terminateCancel
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    private func fail(_ message: String) -> Never {
        FileHandle.standardError.write(Data((message + "\n").utf8))
        if smokePath == nil {
            let alert = NSAlert()
            alert.messageText = message
            alert.runModal()
        }
        exit(1)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fail("本地页面加载失败，\(error.localizedDescription)")
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail("本地页面无法启动，\(error.localizedDescription)")
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { fail("本地网页进程已退出。") }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let target = smokePath, !smokeStarted else { return }
        smokeStarted = true
        Task {
            do {
                while try await web.evaluateJavaScript("window.smokeReady === true") as? Bool != true {
                    try await Task.sleep(nanoseconds: 150_000_000)
                }
                if CommandLine.arguments.contains("--exercise") {
                    _ = try await web.evaluateJavaScript("window.exercise(); true")
                }
                try await Task.sleep(nanoseconds: 450_000_000)
                let image = try await web.takeSnapshot(configuration: nil)
                guard let tiff = image.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?
                    .representation(using: .png, properties: [:]) else { fail("截图编码失败") }
                try png.write(to: target, options: .atomic)
                exit(0)
            } catch {
                let err = error as NSError
                fail("离线测试失败，\(err.userInfo["WKJavaScriptExceptionMessage"] as? String ?? err.localizedDescription)")
            }
        }
    }
}

umask(0o077)
MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = LiLiApp()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    withExtendedLifetime(delegate) { app.run() }
}
