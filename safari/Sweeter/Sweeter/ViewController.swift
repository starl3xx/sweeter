//
//  ViewController.swift
//  Sweeter
//
//  Hosts pro.x.com in a web view and injects the same Sweeter code the Safari
//  extension ships (read from the embedded extension’s own resources), so the
//  app and the extension never drift apart. X Pro keeps the login and fetches
//  the data; Sweeter draws on top of it.
//

import AppIntents
import Cocoa
import QuickLookUI
import SwiftUI
import UniformTypeIdentifiers
import UserNotifications
import WebKit

let xProURL = URL(string: "https://pro.x.com/")!

extension Notification.Name {
    static let sweeterCounts = Notification.Name("SweeterCounts")
    static let sweeterState = Notification.Name("SweeterState")
}

class ViewController: NSViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply, NSWindowDelegate {

    @IBOutlet var webView: WKWebView!

    /// The account in front, for menus, hotkeys and Shortcuts. Whatever acts
    /// for one account (a composer, an alert, Settings) keeps its own
    /// controller instead: the front can change while it works.
    static var shared: ViewController? { Accounts.front }

    let account: Account

    /// The first account's, from the storyboard.
    required init?(coder: NSCoder) {
        account = .first
        super.init(coder: coder)
    }

    init(account: Account) {
        self.account = account
        super.init(nibName: nil, bundle: nil)
    }

    /// The second account's view, as the storyboard makes the first one's.
    /// A web view's data store can only be chosen as it is made.
    override func loadView() {
        guard !account.isFirst else { return super.loadView() }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = account.dataStore
        configuration.mediaTypesRequiringUserActionForPlayback = []
        view = NSView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900))
        webView = WKWebView(frame: view.bounds, configuration: configuration)
        view.addSubview(webView)
    }

    /// Sweeter’s scripts run in their own world, like a Safari content script.
    let world = WKContentWorld.world(name: "Sweeter")
    var storage: NativeStorage { account.storage }
    private var cover: LaunchCover?
    /// The web view's edges: beside the 76 pt native AppKit sidebar and flush
    /// with the top edge while Sweeter covers X Pro, or full-width below the
    /// title bar while X Pro's own page shows (⌥X, a hand-off, X's sign-in
    /// pages), so the window buttons don't sit on X Pro's.
    private var webTopFull: NSLayoutConstraint!
    private var webTopBelowTitle: NSLayoutConstraint!
    private var webLeadingSidebar: NSLayoutConstraint!
    private var webLeadingFull: NSLayoutConstraint!
    private let sidebarView = SidebarView()
    private var commandPalette: CommandPaletteController?
    private var mediaLightbox: MediaLightboxController?
    var activeLightbox: MediaLightboxController? { mediaLightbox }
    var activeComposer: ComposeWindowController? { composer }
    var activeWebComposeWindow: NSWindow? { composePanel }
    private var iconPicker: IconPickerController?
    private var xProShown = false
    private var offXPro = false
    private var scriptsInstalled = false
    /// A paid build past its trial, without a license: X Pro alone.
    private var locked = false
    private var unlockBar: NSView?
    /// A drag strip: the title bar still moves and zooms the window.
    private let titleFill = DragStrip()
    /// Last state the page reported (theme, font size, column titles), for menus.
    private(set) var pageState: [String: Any] = [:]
    /// Sweeter is drawn in the page and takes commands (App Intents wait for it).
    private(set) var mounted = false
    private var mountedWaiters: [() -> Void] = []
    nonisolated(unsafe) private var licenseObserver: NSObjectProtocol?
    let quickLook = QuickLookPhotos()
    /// The Share submenus' pickers, alive until the next context menu.
    private var sharePickers: [NSSharingServicePicker] = []

    /// Shared ephemeral session for Sweeter's non-X public lookups and media
    /// saves: no cookies, explicit timeouts.
    nonisolated static let fetchSession: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieAcceptPolicy = .never
        c.httpShouldSetCookies = false
        c.timeoutIntervalForRequest = 15
        c.timeoutIntervalForResource = 30
        c.urlCache = URLCache(memoryCapacity: 8 << 20, diskCapacity: 0)
        return URLSession(configuration: c)
    }()

    /// Weak bridge so WKUserContentController doesn't strongly retain ViewController.
    private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandlerWithReply {
        weak var target: WKScriptMessageHandlerWithReply?
        init(_ target: WKScriptMessageHandlerWithReply) { self.target = target }
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
            if let target {
                target.userContentController(userContentController, didReceive: message, replyHandler: replyHandler)
            } else {
                replyHandler(nil, nil)
            }
        }
    }

    private static var cachedScripts: (version: String, entries: [(mainWorld: Bool, source: String)])?
    private static var cachedAssets: [String: String] = [:]

    /// Runs `body` once Sweeter is drawn and takes commands (after a launch
    /// or a reload, that can take a few seconds); after 20 s the window
    /// comes forward instead, so the reader sees why nothing happened.
    func whenMounted(_ body: @escaping () -> Void) {
        if mounted { return body() }
        let idx = mountedWaiters.count
        var fired = false
        let wrapped = {
            guard !fired else { return }
            fired = true
            body()
        }
        mountedWaiters.append(wrapped)
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self, !fired else { return }
            fired = true
            if idx < self.mountedWaiters.count { self.mountedWaiters[idx] = {} }
            self.showWindow()
        }
    }

    private func flushMountedWaiters() {
        let list = mountedWaiters
        mountedWaiters = []
        for fn in list { fn() }
    }

    deinit {
        if let obs = licenseObserver { NotificationCenter.default.removeObserver(obs) }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        Accounts.opened(self)
        // Native AppKit sidebar (76 pt, dark .sidebar vibrancy): sits beside an
        // opaque WKWebView so WebKit stays fully GPU-composited and the sidebar
        // never stalls on JS layout.
        view.addSubview(sidebarView)
        // The template storyboard gives the web view a fixed frame; pin it
        // beside the sidebar while Sweeter covers X Pro, or full-width below
        // the title bar when X Pro / sign-in shows.
        webView.translatesAutoresizingMaskIntoConstraints = false
        webTopFull = webView.topAnchor.constraint(equalTo: view.topAnchor)
        webTopBelowTitle = webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor)
        webLeadingSidebar = webView.leadingAnchor.constraint(equalTo: sidebarView.trailingAnchor)
        webLeadingFull = webView.leadingAnchor.constraint(equalTo: view.leadingAnchor)
        NSLayoutConstraint.activate([
            sidebarView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            sidebarView.topAnchor.constraint(equalTo: view.topAnchor),
            sidebarView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            sidebarView.widthAnchor.constraint(equalToConstant: SidebarView.width),
            webLeadingSidebar,
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webTopFull,
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        wireSidebar()
        // No title bar: the page runs to the top edge and the window buttons
        // sit over Sweeter’s native sidebar, above the avatar.
        if #available(macOS 26.0, *) { webView.obscuredContentInsets = NSEdgeInsetsZero }
        // The title bar's strip while X Pro's page shows below it: the
        // page's own background color, so it reads as the page's title bar
        // (not the window's background with the sidebar showing through).
        titleFill.wantsLayer = true
        titleFill.isHidden = true
        titleFill.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(titleFill, positioned: .above, relativeTo: webView)
        NSLayoutConstraint.activate([
            titleFill.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            titleFill.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            titleFill.topAnchor.constraint(equalTo: view.topAnchor),
            titleFill.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
        ])
        // Picture in Picture: WebKit leaves it off in an app's web view on
        // the Mac (Safari turns it on for itself), so neither a video's PiP
        // button nor requestPictureInPicture works until it is allowed.
        // WebKit offers it only as _setAllowsPictureInPictureMediaPlayback:
        // (checked on this SDK, off by default); key-value coding reaches it
        // through "allowsPictureInPictureMediaPlayback". Pop-out windows get
        // their configuration from this one, preferences and all.
        let prefs = webView.configuration.preferences
        if prefs.responds(to: NSSelectorFromString("_setAllowsPictureInPictureMediaPlayback:")) {
            prefs.setValue(true, forKey: "allowsPictureInPictureMediaPlayback")
        }

        // Shown at once, before the page exists, so launch never flashes blank.
        let launch = LaunchCover(settings: storage.get(["settings"])["settings"] as? [String: Any] ?? [:])
        launch.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(launch, positioned: .above, relativeTo: webView)
        NSLayoutConstraint.activate([
            launch.leadingAnchor.constraint(equalTo: webView.leadingAnchor),
            launch.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            launch.topAnchor.constraint(equalTo: view.topAnchor),
            launch.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        cover = launch
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in self?.dismissCover() }
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.customUserAgent = Self.safariUserAgent()
        webView.allowsBackForwardNavigationGestures = false
        if #available(macOS 13.3, *) { webView.isInspectable = Licensing.inspectable }
        // Sweeter's view, or, in a paid build past its trial without a
        // license, X Pro alone: Sweeter's scripts aren't even installed, so
        // nothing in the page can turn them on (Licensing.swift).
        if Licensing.entitlement().unlocked { installScripts() } else { lock() }
        licenseObserver = NotificationCenter.default.addObserver(forName: .sweeterLicense, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.licenseChanged() }
        }
        webView.load(URLRequest(url: xProURL))
    }

    private var windowConfigured = false

    func configureDeckWindow(_ window: NSWindow, restored: Bool) {
        guard !windowConfigured else { return }
        windowConfigured = true
        window.delegate = self
        window.isRestorable = true
        window.identifier = account.isFirst ? Accounts.firstWindowID : Accounts.secondWindowID
        window.restorationClass = DeckWindowRestoration.self
        window.styleMask.insert([.resizable, .miniaturizable, .fullSizeContentView])
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.title = Accounts.title(self)
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.tabbingMode = .disallowed
        // Narrow enough for a deck of one column (the sidebar and a column
        // of about 280 points). X Pro keeps its layout at this width
        // (checked 2026-10-06 down to 360), so Sweeter's actions still work.
        window.minSize = NSSize(width: 360, height: 420)
        if !restored, account.isFirst, !window.setFrameUsingName(account.frameName("SweeterMain")) {
            window.setContentSize(NSSize(width: 1440, height: 900))
            window.center()
        }
        window.setFrameAutosaveName(account.frameName("SweeterMain"))
    }

    override func viewDidAppear() {
        super.viewDidAppear()
        guard let window = view.window else { return }
        configureDeckWindow(window, restored: false)
        // Once the window is up: a sheet needs it on screen.
        if let problem = storage.takeProblem() {
            DispatchQueue.main.async { [weak self] in self?.tellUnreadableSettings(problem.file, saves: problem.saves) }
        }
    }

    /// The settings file couldn't be read, so Sweeter started without it.
    private func tellUnreadableSettings(_ file: URL, saves: Bool) {
        guard let window = view.window else { return }
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "Sweeter couldn’t read its settings"
        alert.informativeText = "Sweeter opened with its default settings, without your filters, mutes, and reading positions. Your X account and columns aren’t affected. "
            + (saves ? "The old file is kept as “\(file.lastPathComponent)”." : "The old file is still in its place, so changes you make now won’t be saved.")
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Show in Finder")
        alert.beginSheetModal(for: window) { answer in
            if answer == .alertSecondButtonReturn { NSWorkspace.shared.activateFileViewerSelecting([file]) }
        }
    }

    /// X sees the same browser as Safari on this Mac.
    static func safariUserAgent() -> String {
        let version = Bundle(path: "/Applications/Safari.app")?.infoDictionary?["CFBundleShortVersionString"] as? String ?? "26.6"
        return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/\(version) Safari/605.1.15"
    }

    // MARK: - Scripts

    private static func loadExtensionScripts() -> (version: String, entries: [(mainWorld: Bool, source: String)])? {
        if let cached = cachedScripts { return cached }
        guard let resources = Bundle.main.resourceURL,
              let data = try? Data(contentsOf: resources.appendingPathComponent("manifest.json")),
              let manifest = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let scripts = manifest["content_scripts"] as? [[String: Any]]
        else { return nil }
        let version = manifest["version"] as? String ?? ""
        let entries: [(mainWorld: Bool, source: String)] = scripts.map { entry in
            let files = entry["js"] as? [String] ?? []
            let joined = files
                .compactMap { try? String(contentsOf: resources.appendingPathComponent($0), encoding: .utf8) }
                .joined(separator: "\n;\n")
            // A web view runs user scripts on every page, unlike the
            // extension’s match patterns: keep Sweeter off X’s sign-in pages,
            // and out of its own pop-out windows (named sweeter-…), whose
            // page takes pro.x.com’s address once Sweeter writes into it.
            let source = "if (location.hostname === 'pro.x.com' && !/^sweeter-/.test(window.name)) {\n" + joined + "\n}"
            return ((entry["world"] as? String) == "MAIN", source)
        }
        let bundle = (version, entries)
        cachedScripts = bundle
        return bundle
    }

    func installScripts() {
        guard !scriptsInstalled else { return }
        scriptsInstalled = true
        let controller = webView.configuration.userContentController
        guard let loaded = Self.loadExtensionScripts() else {
            Log.write("extension resources missing")
            return
        }
        for entry in loaded.entries {
            if entry.mainWorld {
                // The recorder must run in X Pro’s own page, before X’s code.
                controller.addUserScript(WKUserScript(source: entry.source, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
            } else {
                controller.addUserScript(WKUserScript(source: Self.bridge(version: loaded.version, second: !account.isFirst) + "\n;\n" + entry.source, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: world))
            }
        }
        controller.addScriptMessageHandler(WeakScriptMessageHandler(self), contentWorld: world, name: "sweeter")
        Log.write("scripts installed, version \(loaded.version)")
    }

    /// Stands in for the WebExtension APIs Sweeter uses (storage, manifest) and
    /// adds the native hooks (counts, notifications, log, sidebar).
    static func bridge(version: String, second: Bool) -> String {
        """
        (function () {
          const post = (m) => window.webkit.messageHandlers.sweeter.postMessage(m);
          globalThis.SweeterNative = {
            second: \(second ? "true" : "false"),
            osVersion: '\(ProcessInfo.processInfo.operatingSystemVersion.majorVersion).\(ProcessInfo.processInfo.operatingSystemVersion.minorVersion).\(ProcessInfo.processInfo.operatingSystemVersion.patchVersion)',
            sidebar: (s) => { post({ type: 'sidebar', json: JSON.stringify(s) }); },
            openPalette: (o) => post({ type: 'openPalette', json: JSON.stringify(o || {}) }),
            closePalette: () => post({ type: 'closePalette' }),
            openLightbox: (o) => post({ type: 'openLightbox', json: JSON.stringify(o || {}) }),
            closeLightbox: () => post({ type: 'closeLightbox' }),
            openIconPicker: (o) => post({ type: 'openIconPicker', json: JSON.stringify(o || {}) }),
            closeIconPicker: (keep) => post({ type: 'closeIconPicker', keep: !!keep }),
            counts: (c) => { post({ type: 'counts', notifications: c.notifications | 0, posts: c.posts | 0, columns: JSON.stringify(c.columns || []) }); },
            state: (s) => { post({ type: 'state', json: JSON.stringify(s) }); },
            menu: (m) => post({ type: 'menu', json: JSON.stringify(m) }),
            act: (a) => post({ type: 'act', json: JSON.stringify(a) }),
            copy: (t) => { post({ type: 'copy', text: String(t || '') }); },
            save: (f) => { post({ type: 'save', name: String(f.name || 'Sweeter.json'), text: String(f.text || '') }); },
            allowPopup: (kind) => post({ type: 'allowPopup', kind: String(kind || '') }),
            composeFront: () => post({ type: 'composeFront' }),
            composeShow: (o) => post({ type: 'composeShow', json: JSON.stringify(o || {}) }),
            composeState: (o) => post({ type: 'composeState', json: JSON.stringify(o || {}) }),
            composeHide: (done) => post({ type: 'composeHide', done: !!done }),
            covered: (on) => post({ type: 'covered', on: !!on }),
            show: () => post({ type: 'show' }),
            dex: (a) => post({ type: 'dex', address: String(a || '') }),
            chain: (c, op, a) => post({ type: 'chain', chain: String(c || ''), op: String(op || ''), addresses: String(a || '') }),
            updates: (what, o) => post(Object.assign({ type: 'updates', do: String(what || '') }, o || {})),
            accounts: (what, id) => post({ type: 'accounts', do: String(what || ''), id: String(id || '') }),
            dexLogo: (u) => post({ type: 'dexLogo', url: String(u || '') }),
            geckoLogo: (n, a) => post({ type: 'geckoLogo', network: String(n || ''), address: String(a || '') }),
            asset: (n) => post({ type: 'asset', name: String(n || '') }),
            linkCard: (u) => post({ type: 'linkCard', url: String(u || '') }),
            charPalette: () => post({ type: 'charPalette' }),
            fitWidth: (w, apply) => post({ type: 'fitWidth', width: Number(w) || 0, apply: !!apply }),
            notifyStatus: () => post({ type: 'notifyStatus' }),
            notifyRequest: () => post({ type: 'notifyRequest' }),
            notifySettings: () => post({ type: 'notifySettings' }),
            notify: (n) => { post({ type: 'notify', title: String(n.title || ''), body: String(n.body || ''), url: String(n.url || ''), subtitle: String(n.subtitle || ''), thread: String(n.thread || ''), key: String(n.key || ''), sound: !!n.sound, post: !!n.post }); },
            quickLook: (o) => post({ type: 'quickLook', json: JSON.stringify(o || {}) }),
            log: (m) => { post({ type: 'log', message: String(m) }); },
            signal: (n, p) => { post({ type: 'signal', name: String(n || ''), json: JSON.stringify(p || {}) }); },
            telemetry: (on) => { post({ type: 'telemetry', on: !!on }); },
            menuBar: (on) => { post({ type: 'menuBar', on: !!on }); },
            alert: (o) => post({ type: 'alert', json: JSON.stringify(o || {}) }),
            openSettings: (tab) => post({ type: 'openSettings', tab: String(tab || '') }),
            prefsChanged: (json) => post({ type: 'prefsChanged', json: String(json || '') }),
            windowDrag: () => post({ type: 'windowDrag' }),
            sound: (cue) => post({ type: 'sound', cue: String(cue || '') }),
            cacheGet: () => post({ type: 'cacheGet' }),
            cacheSet: (t) => { post({ type: 'cacheSet', text: String(t || '') }); },
            cacheClear: () => { post({ type: 'cacheClear' }); },
            cacheEmpty: () => { post({ type: 'cacheEmpty' }); },
          };
          globalThis.browser = {
            runtime: { getManifest: () => ({ version: '\(version)' }) },
            storage: {
              local: {
                get: (keys) => post({ type: 'get', keys: Array.isArray(keys) ? keys : [keys] }).then((v) => v || {}),
                set: (obj) => post({ type: 'set', json: JSON.stringify(obj) }),
              },
            },
          };
        })();
        """
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else {
            replyHandler(nil, "unknown message")
            return
        }
        switch type {
        case "get":
            replyHandler(storage.get(body["keys"] as? [String] ?? []), nil)
        case "set":
            storage.set(json: body["json"] as? String ?? "{}")
            replyHandler(true, nil)
        // The newest posts, saved for the next start (SavedPosts).
        case "cacheGet":
            Task { replyHandler(await account.posts.read(), nil) }
        case "cacheSet":
            // A page that is on its way to X's sign-in has nothing to save.
            if !offXPro { account.posts.write(body["text"] as? String ?? "") }
            replyHandler(nil, nil)
        case "cacheClear":
            account.posts.delete()
            replyHandler(nil, nil)
        case "cacheEmpty":
            Accounts.emptyCache()
            replyHandler(nil, nil)
        case "counts":
            var perColumn: [[String: Any]] = []
            if let d = (body["columns"] as? String)?.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [[String: Any]] { perColumn = o }
            NotificationCenter.default.post(name: .sweeterCounts, object: nil, userInfo: [
                "notifications": body["notifications"] as? Int ?? 0,
                "posts": body["posts"] as? Int ?? 0,
                "columns": perColumn,
                "account": account.id,
            ])
            replyHandler(nil, nil)
        case "notify":
            notify(title: body["title"] as? String ?? "", body: body["body"] as? String ?? "", url: body["url"] as? String ?? "",
                   subtitle: body["subtitle"] as? String ?? "", thread: body["thread"] as? String ?? "", key: body["key"] as? String ?? "", sound: body["sound"] as? Bool ?? true,
                   isPost: body["post"] as? Bool ?? false)
            replyHandler(nil, nil)
        case "log":
            let text = body["message"] as? String ?? ""
            Log.write(text)
            if text == "mounted" {
                mounted = true
                flushMountedWaiters()
                syncWindowActive()
                syncScrollerPrefs()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in self?.dismissCover() }
                if SettingsWindowController.made { SettingsWindowController.shared.pageMounted(self) }
            }
            replyHandler(nil, nil)
        case "sound":
            Sounds.shared.play(body["cue"] as? String ?? "")
            replyHandler(nil, nil)
        case "windowDrag":
            if NSEvent.pressedMouseButtons & 1 != 0,
               let win = view.window as? SweeterWindow,
               let ev = win.lastMouseDown {
                win.performDrag(with: ev)
            }
            replyHandler(nil, nil)
        case "sidebar":
            sidebarView.apply(json: body["json"] as? String ?? "")
            replyHandler(nil, nil)
        case "openPalette":
            let pal = commandPalette ?? {
                let p = CommandPaletteController()
                p.onRun = { [weak self] token, id in self?.command("paletteRun:\(token)\n\(id)") }
                p.onClose = { [weak self] token in self?.command("nativeClosed:palette\n\(token)") }
                commandPalette = p
                return p
            }()
            pal.show(json: body["json"] as? String ?? "", relativeTo: view.window)
            replyHandler(nil, nil)
        case "closePalette":
            commandPalette?.close(notify: false)
            replyHandler(nil, nil)
        case "openLightbox":
            let lb = mediaLightbox ?? {
                let w = MediaLightboxController()
                w.onClose = { [weak self] token in self?.command("nativeClosed:lightbox\n\(token)") }
                w.onPerson = { [weak self] handle in
                    self?.view.window?.makeKeyAndOrderFront(nil)
                    self?.command("lbPerson:\(handle)")
                }
                mediaLightbox = w
                return w
            }()
            lb.show(json: body["json"] as? String ?? "", relativeTo: view.window)
            replyHandler(nil, nil)
        case "closeLightbox":
            mediaLightbox?.close(notify: false)
            replyHandler(nil, nil)
        case "openIconPicker":
            let json = body["json"] as? String ?? ""
            let picker = iconPicker ?? {
                let p = IconPickerController()
                p.onAction = { [weak self] action, token, vid, icon, tint in
                    guard let data = try? JSONSerialization.data(withJSONObject: ["action": action, "token": token, "vid": vid, "icon": icon, "tint": tint]),
                          let text = String(data: data, encoding: .utf8) else { return }
                    self?.command("iconPick:\(text)")
                }
                iconPicker = p
                return p
            }()
            var anchor: NSView = view
            var edge: NSRectEdge = .minY
            if let d = json.data(using: .utf8),
               let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
               let vid = o["vid"] as? String,
               !sidebarView.isHidden,
               let tabView = sidebarView.tabAnchorView(for: vid) {
                anchor = tabView
                edge = .maxX
            }
            picker.show(json: json, anchor: anchor, preferredEdge: edge)
            replyHandler(nil, nil)
        case "closeIconPicker":
            iconPicker?.close(commit: body["keep"] as? Bool ?? false)
            replyHandler(nil, nil)
        case "state":
            if let d = (body["json"] as? String)?.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] {
                let before = pageState["columns"] as? [String]
                pageState = o
                if account.isFirst { Telemetry.noteLook(o) }
                Accounts.named(self, o["handle"] as? String ?? "", avatar: o["avatar"] as? String ?? "")
                NotificationCenter.default.post(name: .sweeterState, object: nil)
                // Shortcuts and Spotlight list the columns (Open Column).
                if (o["columns"] as? [String]) != before, Accounts.front === self { SweeterShortcuts.updateAppShortcutParameters() }
            }
            replyHandler(nil, nil)
        // ⌘Y: a post's photos, videos, or GIFs in Quick Look (downloaded first).
        case "quickLook":
            guard let d = (body["json"] as? String)?.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else {
                replyHandler(nil, "bad request")
                return
            }
            // Only X's media servers (pbs.twimg.com / video.twimg.com), over https.
            let urls = (o["urls"] as? [String] ?? []).compactMap(URL.init(string:)).filter {
                $0.scheme == "https" && ($0.host == "pbs.twimg.com" || $0.host == "video.twimg.com")
            }
            quickLook.show(urls, at: o["index"] as? Int ?? 0)
            replyHandler(true, nil)
        // A question the page asks (a name, a confirmation, the update): a
        // real alert sheet on the window. Replies { button, text }: the
        // button's index (-1 when none) and the text field's value.
        case "alert":
            guard let d = (body["json"] as? String)?.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else {
                replyHandler(nil, "bad alert")
                return
            }
            presentAlert(o) { button, text, emoji in replyHandler(["button": button, "text": text, "emoji": emoji], nil) }
        // Settings is a native window (SettingsWindow.swift); the page opens
        // it and, while it is open, sends every change to it.
        case "openSettings":
            SettingsWindowController.shared.show(tab: body["tab"] as? String ?? "", for: self)
            replyHandler(nil, nil)
        case "prefsChanged":
            if SettingsWindowController.made, SettingsWindowController.shared.deck === self { SettingsWindowController.shared.model.apply(json: body["json"] as? String ?? "") }
            replyHandler(nil, nil)
        // A usage count (Telemetry): a name the page chose and a few short
        // string values, never anything from X.
        case "signal":
            let name = body["name"] as? String ?? ""
            var parameters: [String: String] = [:]
            if let d = (body["json"] as? String)?.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] {
                // 120: room for a warning's key (util.problemKey keeps 100).
                for (k, v) in o.prefix(8) { if let s = v as? String, k.count <= 40, s.count <= 120 { parameters[k] = s } }
            }
            if name.range(of: "^Sweeter\\.[A-Za-z][A-Za-z.]{0,60}$", options: .regularExpression) != nil { Telemetry.signal(name, parameters) }
            replyHandler(nil, nil)
        // Usage data, the menu bar and updates are the app's own: the first
        // account's page has their settings, the second's never changes them.
        case "telemetry":
            if account.isFirst { Telemetry.setEnabled(body["on"] as? Bool ?? false) }
            replyHandler(nil, nil)
        case "menuBar":
            if account.isFirst { (NSApp.delegate as? AppDelegate)?.setMenuBarVisible(body["on"] as? Bool ?? true) }
            replyHandler(nil, nil)
        // Tokens' pairs from DexScreener's public API, for a contract address
        // the reader clicked or ticker cards on screen (up to 30 addresses,
        // comma-separated). Only valid addresses, only that host.
        case "asset":
            let name = body["name"] as? String ?? ""
            guard name == "emoji-data.json" || name == "symbols-picker.json" else {
                replyHandler(nil, "bad asset")
                return
            }
            if let cached = Self.cachedAssets[name] {
                replyHandler(cached, nil)
                return
            }
            guard let url = Bundle.main.resourceURL?.appendingPathComponent("src/ui/" + name) else {
                replyHandler(nil, "missing asset")
                return
            }
            Task {
                let text: String? = await Task.detached(priority: .utility) {
                    try? String(contentsOf: url, encoding: .utf8)
                }.value
                if let text {
                    Self.cachedAssets[name] = text
                    replyHandler(text, nil)
                } else {
                    replyHandler(nil, "missing asset")
                }
            }
        case "dex":
            let address = body["address"] as? String ?? ""
            let one = "(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})"
            guard address.range(of: "^" + one + "(," + one + "){0,29}$", options: .regularExpression) != nil,
                  let url = URL(string: "https://api.dexscreener.com/latest/dex/tokens/" + address) else {
                replyHandler(nil, "bad address")
                return
            }
            Task {
                let text: String? = await Task.detached(priority: .utility) {
                    guard let (data, response) = try? await Self.fetchSession.data(from: url),
                          let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { return nil }
                    return String(data: data, encoding: .utf8)
                }.value
                if let text { replyHandler(text, nil) } else { replyHandler(nil, "lookup failed") }
            }
        // What an address is (lib/chain.js), asked of the chain itself:
        // only ChainProbe's fixed calls, only valid addresses.
        case "chain":
            guard let req = ChainProbe.request(chain: body["chain"] as? String ?? "", op: body["op"] as? String ?? "", addresses: body["addresses"] as? String ?? "") else {
                replyHandler(nil, "bad request")
                return
            }
            Task {
                let text: String? = await Task.detached(priority: .utility) {
                    guard let (data, response) = try? await Self.fetchSession.data(for: req),
                          let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { return nil }
                    return String(data: data, encoding: .utf8)
                }.value
                if let text { replyHandler(text, nil) } else { replyHandler(nil, "lookup failed") }
            }
        // Updates are Sparkle's (Updater.swift): the page asks for a check,
        // changes the two settings, and reads what to show.
        case "updates":
            switch body["do"] as? String {
            case "check": Updater.shared.check()
            case "set" where account.isFirst: Updater.shared.set(checks: body["checks"] as? Bool, installs: body["installs"] as? Bool)
            default: break
            }
            replyHandler(Updater.shared.state, nil)
        // The accounts, for the sidebar and the palette: the page reads them,
        // and asks for the other's window or for a second account.
        case "accounts":
            let id = body["id"] as? String ?? ""
            switch body["do"] as? String {
            case "show": Accounts.with(id: id)?.showWindow()
            case "add": DispatchQueue.main.async { Accounts.add() }
            default: break
            }
            replyHandler(Accounts.list(for: self), nil)
        // A token logo from DexScreener's image server, as a data: URL (X's
        // page allows no other image host). Only https on dexscreener.com,
        // images only, small.
        case "dexLogo":
            guard let url = URL(string: body["url"] as? String ?? ""), url.scheme == "https",
                  let host = url.host, host == "cdn.dexscreener.com" || host == "dd.dexscreener.com" else {
                replyHandler(nil, "bad url")
                return
            }
            Task {
                let encoded: String? = await Task.detached(priority: .utility) {
                    guard let (data, response) = try? await Self.fetchSession.data(from: url),
                          let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                          let type = http.value(forHTTPHeaderField: "Content-Type")?.split(separator: ";").first.map(String.init),
                          type.hasPrefix("image/"), data.count <= 200_000 else { return nil }
                    return "data:" + type + ";base64," + data.base64EncodedString()
                }.value
                if let encoded { replyHandler(encoded, nil) } else { replyHandler(nil, "logo failed") }
            }
        // macOS's Emoji & Symbols viewer, for the focused text (the compose
        // window's text box): the emoji picker's All Emoji & Symbols.
        case "charPalette":
            NSApp.orderFrontCharacterPalette(nil)
            replyHandler(nil, nil)
        // The width the columns need at their own sizes (app.js reportFit),
        // for a double-click on the window's left or right edge.
        // `apply`: a deck switch; the window fits its columns now.
        case "fitWidth":
            let win = view.window as? SweeterWindow
            win?.fitContentWidth = CGFloat((body["width"] as? Double) ?? 0)
            if (body["apply"] as? Bool) == true { win?.fitToColumns() }
            replyHandler(nil, nil)
        // A link's preview card for the compose window (LinkCard.swift): the
        // page's own title and image, never from X's hosts or the local
        // network, with no cookies.
        case "linkCard":
            guard let url = LinkCard.allowed(body["url"] as? String ?? "") else {
                replyHandler(nil, "bad url")
                return
            }
            Task {
                if let card = await LinkCard.fetch(url) { replyHandler(card, nil) } else { replyHandler(nil, "no card") }
            }
        // A token logo when DexScreener has none: GeckoTerminal's public API
        // for that network and address, then CoinGecko's small image, as a
        // data: URL. Only known networks, valid addresses, and those hosts.
        case "geckoLogo":
            let networks: Set<String> = ["eth", "base", "solana", "arbitrum", "optimism", "polygon_pos", "bsc", "avax", "blast", "linea", "zksync", "hyperevm", "unichain", "abstract", "sonic", "robinhood", "ink", "berachain", "mantle", "scroll", "tron", "pulsechain", "world-chain", "apechain", "monad", "megaeth", "plasma"]
            let network = body["network"] as? String ?? ""
            let address = body["address"] as? String ?? ""
            guard networks.contains(network),
                  address.range(of: "^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$", options: .regularExpression) != nil,
                  let api = URL(string: "https://api.geckoterminal.com/api/v2/networks/" + network + "/tokens/" + address) else {
                replyHandler(nil, "bad token")
                return
            }
            Task {
                let encoded: String? = await Task.detached(priority: .utility) {
                    var req = URLRequest(url: api)
                    req.setValue("application/json", forHTTPHeaderField: "Accept")
                    guard let (data, response) = try? await Self.fetchSession.data(for: req),
                          let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                          let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                          let attrs = (j["data"] as? [String: Any])?["attributes"] as? [String: Any],
                          let raw = attrs["image_url"] as? String,
                          let found = URL(string: raw.replacingOccurrences(of: "/large/", with: "/small/")), found.scheme == "https",
                          let host = found.host, host == "coin-images.coingecko.com" || host == "assets.coingecko.com",
                          let (img, imgResponse) = try? await Self.fetchSession.data(from: found),
                          let imgHttp = imgResponse as? HTTPURLResponse, (200..<300).contains(imgHttp.statusCode),
                          let type = imgHttp.value(forHTTPHeaderField: "Content-Type")?.split(separator: ";").first.map(String.init),
                          type.hasPrefix("image/"), img.count <= 200_000 else { return nil }
                    return "data:" + type + ";base64," + img.base64EncodedString()
                }.value
                if let encoded { replyHandler(encoded, nil) } else { replyHandler(nil, "no logo") }
            }
        // Notification permission, asked for when the reader turns alerts on
        // (never at launch, out of context): "on", "off" or "ask".
        case "notifyStatus":
            UNUserNotificationCenter.current().getNotificationSettings { s in
                let v: String
                switch s.authorizationStatus {
                case .notDetermined: v = "ask"
                case .denied: v = "off"
                default: v = s.alertSetting == .disabled ? "off" : "on"
                }
                DispatchQueue.main.async { replyHandler(v, nil) }
            }
        case "notifyRequest":
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
                DispatchQueue.main.async { replyHandler(granted, nil) }
            }
        case "notifySettings":
            // Sweeter’s own page in System Settings ▸ Notifications.
            let id = Bundle.main.bundleIdentifier ?? ""
            if let url = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=" + id) { NSWorkspace.shared.open(url) }
            replyHandler(true, nil)
        case "allowPopup":
            // Sweeter is about to open a pop-out window (a blank page it
            // writes into). Only the next blank window, within two seconds;
            // "compose" makes it the compose window.
            popupAllowedUntil = Date.now + 2
            popupKind = body["kind"] as? String ?? ""
            replyHandler(true, nil)
        case "composeFront":
            composePanel?.makeKeyAndOrderFront(nil)
            replyHandler(nil, nil)
        // The Mac compose window (ComposeWindow.swift): the page opens it on
        // a draft, reports while it posts, and closes it when done.
        case "composeShow":
            showWindow()
            let composer = composer ?? ComposeWindowController(deck: self)
            self.composer = composer
            composer.show(json: body["json"] as? String ?? "")
            replyHandler(nil, nil)
        case "composeState":
            composer?.update(json: body["json"] as? String ?? "")
            replyHandler(nil, nil)
        case "composeHide":
            composer?.closeFromPage(done: body["done"] as? Bool ?? false)
            replyHandler(nil, nil)
        case "covered":
            xProShown = !(body["on"] as? Bool ?? true)
            placeWebView()
            replyHandler(nil, nil)
        case "show":
            showWindow()
            replyHandler(true, nil)
        case "save":
            // A layout export: the person picks where it goes.
            let panel = NSSavePanel()
            panel.nameFieldStringValue = body["name"] as? String ?? "Sweeter.json"
            panel.allowedContentTypes = [.json]
            let text = body["text"] as? String ?? ""
            if let window = view.window {
                panel.beginSheetModal(for: window) { response in
                    if response == .OK, let url = panel.url {
                        do { try text.write(to: url, atomically: true, encoding: .utf8) } catch { Log.write("save failed: \(error.localizedDescription)") }
                    }
                }
            }
            replyHandler(true, nil)
        case "copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(body["text"] as? String ?? "", forType: .string)
            replyHandler(true, nil)
        case "menu":
            // Pop the menu after this callback returns: it runs its own loop.
            let json = body["json"] as? String ?? "{}"
            DispatchQueue.main.async { [weak self] in
                replyHandler(self?.popUpMenu(json: json), nil)
            }
        case "act":
            // Reading List, Copy Image and Save Image As… from the menus.
            guard let d = (body["json"] as? String)?.data(using: .utf8),
                  let a = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
                  let action = a["action"] as? String,
                  let url = URL(string: a["url"] as? String ?? ""),
                  ["http", "https"].contains(url.scheme?.lowercased() ?? "") else {
                replyHandler(nil, "bad request")
                return
            }
            perform(action, url: url) { outcome in
                switch outcome {
                case .done: replyHandler(true, nil)
                case .cancelled: replyHandler(false, nil)
                case .failed: replyHandler(nil, "failed")
                }
            }
        default:
            replyHandler(nil, nil)
        }
    }

    /// Runs code in Sweeter’s world (menus and hotkeys call into the page).
    func run(_ js: String) {
        webView.evaluateJavaScript(js, in: nil, in: world) { _ in }
    }

    /// The page's question as an NSAlert sheet: a title, text, up to three
    /// buttons (the first is the default; a "Cancel" or "Not Now" takes Esc),
    /// and a text field (`input`).
    func presentAlert(_ o: [String: Any], done: @escaping (Int, String, String) -> Void) {
        let alert = NSAlert()
        alert.messageText = o["title"] as? String ?? ""
        alert.informativeText = o["text"] as? String ?? ""
        for (i, title) in (o["buttons"] as? [String] ?? ["OK"]).prefix(3).enumerated() {
            let button = alert.addButton(withTitle: title)
            if i == 0, o["destructive"] as? Bool == true { button.hasDestructiveAction = true }
            if title == "Cancel" || title == "Not Now" { button.keyEquivalent = "\u{1b}" }
        }
        var field: NSTextField?
        var emojiField: NSTextField?
        if let value = o["input"] as? String, let emoji = o["emoji"] as? String {
            // A name with its emoji (a deck): the emoji's own small field
            // first, typed or picked with ⌃⌘Space.
            let e = NSTextField(frame: NSRect(x: 0, y: 0, width: 40, height: 28))
            e.stringValue = emoji
            e.alignment = .center
            e.font = .systemFont(ofSize: 17)
            e.setAccessibilityLabel("Emoji")
            e.toolTip = "An emoji: type one, or press ⌃⌘Space"
            let f = NSTextField(frame: NSRect(x: 48, y: 2, width: 212, height: 24))
            f.stringValue = value
            f.placeholderString = "Name"
            f.lineBreakMode = .byTruncatingTail
            let box = NSView(frame: NSRect(x: 0, y: 0, width: 260, height: 28))
            box.addSubview(e)
            box.addSubview(f)
            alert.accessoryView = box
            alert.window.initialFirstResponder = f
            field = f
            emojiField = e
        } else if let value = o["input"] as? String {
            let f = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
            f.stringValue = value
            f.lineBreakMode = .byTruncatingTail
            alert.accessoryView = f
            alert.window.initialFirstResponder = f
            field = f
        }
        let finish = { (response: NSApplication.ModalResponse) in
            done(response.rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue, field?.stringValue ?? "", emojiField?.stringValue ?? "")
        }
        showWindow()
        guard let window = view.window else { return finish(alert.runModal()) }
        alert.beginSheetModal(for: window, completionHandler: finish)
        field?.selectText(nil)
    }

    /// The page's Settings entry point (app.js prefsDo): a request in, its
    /// JSON reply out (nil when X Pro's page is not open).
    func prefs(_ op: String, _ arg: Any?, done: @escaping (Any?) -> Void) {
        webView.callAsyncJavaScript("return Sweeter.native && Sweeter.native.prefs ? Sweeter.native.prefs(op, arg) : null",
                                    arguments: ["op": op, "arg": arg ?? NSNull()], in: nil, in: world) { result in
            done(try? result.get())
        }
    }

    /// The Mac compose window's requests (app.js cw): an edit, Post, a close
    /// that keeps the draft, and the rest; the reply is the page's state of
    /// the window as JSON, or nil.
    func composeOp(_ op: String, _ arg: Any?, done: @escaping (Any?) -> Void) {
        webView.callAsyncJavaScript("return Sweeter.native && Sweeter.native.cw ? Sweeter.native.cw(op, arg) : null",
                                    arguments: ["op": op, "arg": arg ?? NSNull()], in: nil, in: world) { result in
            done(try? result.get())
        }
    }

    /// Closes a floating native overlay if it is the current key window (⌘W).
    func closeKeyOverlay(_ window: NSWindow) -> Bool {
        if commandPalette?.window === window, commandPalette?.isVisible == true {
            commandPalette?.close(restoreParent: true)
            return true
        }
        if mediaLightbox?.window === window, mediaLightbox?.isVisible == true {
            mediaLightbox?.close()
            return true
        }
        return false
    }

    /// Closes the page's top sheet, if one is open (true then).
    func closeTop(_ done: @escaping (Bool) -> Void) {
        if commandPalette?.isVisible == true {
            commandPalette?.close(restoreParent: true)
            return done(true)
        }
        if iconPicker?.isVisible == true {
            iconPicker?.close(commit: false)
            return done(true)
        }
        webView.evaluateJavaScript("!!(Sweeter.native && Sweeter.native.closeTop && Sweeter.native.closeTop())", in: nil, in: world) { result in
            done((try? result.get()) as? Bool == true)
        }
    }

    /// A command for Sweeter’s page, from a menu item or a hotkey.
    func command(_ name: String) {
        let arg = (try? JSONSerialization.data(withJSONObject: [name])).flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        run("Sweeter.native && Sweeter.native.cmd(\(arg)[0])")
    }

    private func wireSidebar() {
        sidebarView.onProfile = { [weak self] in self?.command("me") }
        sidebarView.onSwitchAccount = { id in Accounts.with(id: id)?.showWindow() }
        sidebarView.onDeckMenu = { [weak self] in self?.command("deckmenu") }
        sidebarView.onFocusColumn = { [weak self] vid in self?.command("focusCol:\(vid)") }
        sidebarView.onColumnMenu = { [weak self] vid in self?.command("colMenu:\(vid)") }
        sidebarView.onReorderColumn = { [weak self] fromVid, toVid in self?.command("reorderCol:\(fromVid)\n\(toVid)") }
        sidebarView.onCompose = { [weak self] in self?.compose() }
        sidebarView.onUpdate = { Updater.shared.check() }
        sidebarView.onSettings = { [weak self] in
            guard let self else { return }
            SettingsWindowController.shared.show(tab: "", for: self)
        }
        sidebarView.onToggleXPro = { [weak self] in self?.command("xpro") }
    }

    private func placeWebView() {
        let below = xProShown || offXPro || locked
        sidebarView.isHidden = below
        titleFill.isHidden = !below
        if below { fillTitleBar() }
        guard webTopBelowTitle.isActive != below else { return }
        NSLayoutConstraint.deactivate([
            below ? webTopFull : webTopBelowTitle,
            below ? webLeadingSidebar : webLeadingFull,
        ])
        NSLayoutConstraint.activate([
            below ? webTopBelowTitle : webTopFull,
            below ? webLeadingFull : webLeadingSidebar,
        ])
    }

    /// Colors the title bar's strip like the page under it: its body's (or
    /// html's) background, as the page draws it; the window's own color when
    /// neither has one.
    private func fillTitleBar() {
        let js = "(() => { for (const el of [document.body, document.documentElement]) { if (!el) continue; const c = getComputedStyle(el).backgroundColor; if (c && c !== 'transparent' && !/^rgba\\(.*,\\s*0\\)$/.test(c)) return c; } return ''; })()"
        webView.evaluateJavaScript(js, in: nil, in: world) { [weak self] result in
            guard let self else { return }
            let css = (try? result.get()) as? String ?? ""
            self.titleFill.layer?.backgroundColor = (Self.cssColor(css) ?? NSColor.windowBackgroundColor).cgColor
        }
    }

    /// "rgb(r, g, b)" or "rgba(r, g, b, a)", as getComputedStyle gives it.
    static func cssColor(_ css: String) -> NSColor? {
        guard css.hasPrefix("rgb") else { return nil }
        let n = css.split(whereSeparator: { !"0123456789.".contains($0) }).compactMap { Double($0) }
        guard n.count >= 3 else { return nil }
        return NSColor(srgbRed: n[0] / 255, green: n[1] / 255, blue: n[2] / 255, alpha: n.count > 3 ? n[3] : 1)
    }

    // MARK: - Licensing (inert while Sweeter is free)

    /// X Pro alone, below the title bar, which offers the way back.
    private func lock() {
        locked = true
        Log.write("locked: trial over, no license")
        DispatchQueue.main.async { [weak self] in self?.dismissCover() }
        let text = NSTextField(labelWithString: "Your Sweeter trial has ended. X Pro works as before.")
        text.font = .systemFont(ofSize: 12)
        text.textColor = .secondaryLabelColor
        let buy = NSButton(title: "Unlock Sweeter…", target: self, action: #selector(unlockSweeter))
        buy.bezelStyle = .push
        buy.controlSize = .small
        buy.keyEquivalent = ""
        let key = NSButton(title: "Enter Key…", target: self, action: #selector(enterLicenseKey))
        key.bezelStyle = .push
        key.controlSize = .small
        let bar = NSStackView(views: [text, buy, key])
        bar.spacing = 8
        bar.translatesAutoresizingMaskIntoConstraints = false
        titleFill.addSubview(bar)
        NSLayoutConstraint.activate([
            bar.trailingAnchor.constraint(equalTo: titleFill.trailingAnchor, constant: -10),
            bar.centerYAnchor.constraint(equalTo: titleFill.centerYAnchor),
        ])
        unlockBar = bar
        placeWebView()
    }

    @objc func unlockSweeter() { Purchase.shared.start() }
    @objc func enterLicenseKey() { Purchase.shared.enterKey() }

    /// A key was activated: Sweeter's view comes back at once.
    private func licenseChanged() {
        guard locked, Licensing.entitlement().unlocked else { return }
        locked = false
        unlockBar?.removeFromSuperview()
        unlockBar = nil
        installScripts()
        placeWebView()
        webView.reload()
    }

    func dismissCover() {
        guard let c = cover else { return }
        cover = nil
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = 0.25
            c.animator().alphaValue = 0
        }, completionHandler: { c.removeFromSuperview() })
    }

    // MARK: - Context menu

    /// A real macOS menu, built from the page’s list of items. An item can
    /// carry a checkmark, a key equivalent (shown, and live while the menu
    /// is open) and a `share` address for the system share picker.
    func popUpMenu(json: String) -> String? {
        guard let d = json.data(using: .utf8),
              let spec = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let items = spec["items"] as? [[String: Any]] else { return nil }
        let target = MenuTarget()
        sharePickers = []
        // Items may carry `children`: a submenu, built the same way.
        func build(_ items: [[String: Any]]) -> NSMenu {
            let menu = NSMenu()
            menu.autoenablesItems = false
            for it in items {
                if it["separator"] as? Bool == true {
                    menu.addItem(.separator())
                    continue
                }
                let children = it["children"] as? [[String: Any]]
                let item = NSMenuItem(title: it["title"] as? String ?? "", action: children == nil ? #selector(MenuTarget.pick(_:)) : nil, keyEquivalent: "")
                item.target = children == nil ? target : nil
                item.representedObject = it["id"] as? String
                item.isEnabled = it["enabled"] as? Bool ?? true
                if it["checked"] as? Bool == true { item.state = .on }
                if let symbol = it["symbol"] as? String {
                    item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
                }
                // A column color: a filled dot of that color (#RRGGBB).
                if let hex = it["color"] as? String, hex.count == 7, hex.hasPrefix("#"), let rgb = UInt32(hex.dropFirst(), radix: 16) {
                    let color = NSColor(srgbRed: CGFloat((rgb >> 16) & 0xFF) / 255, green: CGFloat((rgb >> 8) & 0xFF) / 255, blue: CGFloat(rgb & 0xFF) / 255, alpha: 1)
                    item.image = NSImage(size: NSSize(width: 12, height: 12), flipped: false) { r in
                        color.setFill()
                        NSBezierPath(ovalIn: r.insetBy(dx: 0.5, dy: 0.5)).fill()
                        return true
                    }
                }
                if let key = it["key"] as? String, !key.isEmpty {
                    item.keyEquivalent = key
                    var mods: NSEvent.ModifierFlags = []
                    for m in it["mods"] as? [String] ?? [] {
                        switch m {
                        case "option": mods.insert(.option)
                        case "command": mods.insert(.command)
                        case "shift": mods.insert(.shift)
                        case "control": mods.insert(.control)
                        default: break
                        }
                    }
                    item.keyEquivalentModifierMask = mods
                }
                // Share: the system's own Share submenu (Messages, AirDrop,
                // Notes…), as in Safari's context menus.
                if let share = it["share"] as? String, let url = URL(string: share), ["http", "https"].contains(url.scheme ?? "") {
                    // The item does not keep its picker; Sweeter does, until
                    // the next menu (a service may run after this one closes).
                    let picker = NSSharingServicePicker(items: [url])
                    sharePickers.append(picker)
                    menu.addItem(picker.standardShareMenuItem)
                    continue
                }
                if let children { item.submenu = build(children) }
                menu.addItem(item)
            }
            return menu
        }
        let menu = build(items)
        let mouse = NSEvent.mouseLocation
        let owned = popoutWindows + [view.window].compactMap { $0 }
        let topNum = NSWindow.windowNumber(at: mouse, belowWindowWithWindowNumber: 0)
        let targetWindow = owned.first(where: { $0.windowNumber == topNum })
            ?? owned.first(where: { $0.isVisible && $0.frame.contains(mouse) })
            ?? view.window
        let targetView = targetWindow?.contentView ?? view
        let point = targetView.convert(targetWindow?.convertPoint(fromScreen: mouse) ?? .zero, from: nil)
        menu.popUp(positioning: nil, at: point, in: targetView)
        return target.chosen
    }

    enum Outcome { case done, cancelled, failed }

    func perform(_ action: String, url: URL, done: @escaping (Outcome) -> Void) {
        switch action {
        case "liveVideo":
            // x.com's own player in a window (X Pro has none for live video).
            guard LiveVideoWindow.isBroadcast(url) else { return done(.failed) }
            Log.write("live video: opened in a window")
            LiveVideoWindow.shared.show(url, for: account)
            done(.done)
        case "xPage":
            // x.com's own page for what X Pro doesn't have.
            guard XPageWindow.isXPage(url) else { return done(.failed) }
            Log.write("x.com page: opened in a window")
            XPageWindow.show(url, for: account)
            done(.done)
        case "readingList":
            guard let service = NSSharingService(named: .addToSafariReadingList), service.canPerform(withItems: [url]) else { return done(.failed) }
            service.perform(withItems: [url])
            done(.done)
        case "copyImage":
            Task {
                let image: NSImage? = await Task.detached(priority: .userInitiated) {
                    guard let data = await Self.download(url) else { return nil }
                    return NSImage(data: data)
                }.value
                guard let image else { return done(.failed) }
                NSPasteboard.general.clearContents()
                done(NSPasteboard.general.writeObjects([image]) ? .done : .failed)
            }
        case "saveImage":
            guard let window = view.window else { return done(.failed) }
            let panel = NSSavePanel()
            panel.nameFieldStringValue = Self.fileName(for: url)
            panel.canCreateDirectories = true
            panel.beginSheetModal(for: window) { response in
                guard response == .OK, let dest = panel.url else { return done(.cancelled) }
                Task {
                    let ok: Bool = await Task.detached(priority: .userInitiated) {
                        guard let data = await Self.download(url) else { return false }
                        do {
                            try data.write(to: dest, options: .atomic)
                            return true
                        } catch {
                            return false
                        }
                    }.value
                    done(ok ? .done : .failed)
                }
            }
        default:
            done(.failed)
        }
    }

    /// A public image the reader asked for (pbs.twimg.com), as Safari’s own
    /// Save Image would fetch it. Not an X API request, and only from X’s
    /// public media servers.
    nonisolated static func download(_ url: URL) async -> Data? {
        guard url.scheme == "https", let host = url.host, host == "twimg.com" || host.hasSuffix(".twimg.com") else { return nil }
        guard let (data, response) = try? await Self.fetchSession.data(from: url),
              let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { return nil }
        return data
    }

    /// “G1abc.jpg” from https://pbs.twimg.com/media/G1abc.jpg?name=orig.
    static func fileName(for url: URL) -> String {
        var name = url.lastPathComponent
        if name.isEmpty || name == "/" { name = "image" }
        if (name as NSString).pathExtension.isEmpty {
            let format = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "format" })?.value ?? "jpg"
            name += "." + format
        }
        return name
    }

    // MARK: - Window

    func showWindow() {
        if #available(macOS 14, *) { NSApp.activate() } else { NSApp.activate(ignoringOtherApps: true) }
        view.window?.makeKeyAndOrderFront(nil)
    }

    /// This account's own windows: its deck, its composer, its media viewer, its x.com page, and its pop-outs.
    func owns(_ window: NSWindow) -> Bool {
        window === view.window || window === composer?.window || window === commandPalette?.window || window === mediaLightbox?.window || XPageWindow.isPage(window, of: account) || popoutWindows.contains { $0 === window }
    }

    /// Every window of the account, named by it while there are two.
    func retitle() {
        view.window?.title = Accounts.title(self)
        for window in popoutWindows {
            let page = window === composePanel ? (window.contentView as? WKWebView)?.title ?? "" : ""
            window.title = Accounts.title(self, window !== composePanel ? "Sweeter" : page.isEmpty ? "New post" : page)
        }
        composer?.retitle()
    }

    /// The account is being removed: its windows close and its page ends.
    func shutDown() {
        closePopouts()
        composer = nil
        commandPalette = nil
        mediaLightbox = nil
        iconPicker = nil
        mounted = false
        mountedWaiters = []
        if let obs = licenseObserver {
            NotificationCenter.default.removeObserver(obs)
            licenseObserver = nil
        }
        let controller = webView.configuration.userContentController
        controller.removeAllScriptMessageHandlers()
        controller.removeAllUserScripts()
        webView.stopLoading()
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
        webView.removeFromSuperview()
    }

    func compose() {
        showWindow()
        run("Sweeter.native && Sweeter.native.compose()")
    }

    func reloadXPro() {
        mounted = false
        closePopouts()
        webView.load(URLRequest(url: xProURL))
    }

    /// Pop-out windows draw from the main page: they close when it reloads.
    func closePopouts() {
        for window in popoutWindows { window.close() }
        composer?.closeFromPage(done: false)
        commandPalette?.close()
        mediaLightbox?.close()
        iconPicker?.close(commit: false)
    }

    /// Closing hides the window, so X Pro keeps refreshing for the Dock badge.
    /// The compose window's close button (or ⌘W) asks the page instead: it
    /// brings its sheet home, keeps the draft, and closes the window itself;
    /// if it doesn't within a second, the window closes anyway, unless the
    /// page answered "ask" (it asks to save the draft, in the window).
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender === composePanel {
            var asked = false
            webView.evaluateJavaScript("Sweeter.native && Sweeter.native.composeClosed && Sweeter.native.composeClosed(true)", in: nil, in: world) { result in
                if case .success(let v) = result, v as? String == "ask" { asked = true }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
                guard !asked, let self, let panel = self.composePanel, panel === sender, panel.isVisible else { return }
                panel.close()
            }
            return false
        }
        if sender === view.window {
            DeckSpaces.record(self)
            // Don't persist a hidden (⌘W-closed) deck window into macOS's saved
            // state; SweeterWindow.order re-enables restoration when shown again.
            sender.isRestorable = false
            sender.invalidateRestorableState()
            NSApp.invalidateRestorableState()
        }
        sender.orderOut(nil)
        return false
    }

    /// Pause purely visual JS ticks and video loops while the window is occluded
    /// (behind another full-screen app or hidden), keeping unread counts alive.
    func windowDidChangeOcclusionState(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === view.window else { return }
        if win.isVisible, !win.isMiniaturized {
            if !win.styleMask.contains(.fullScreen) { DeckSpaces.restoreIfPending(self) }
            DeckSpaces.scheduleRecord()
        }
        guard mounted else { return }
        let occluded = !win.occlusionState.contains(.visible)
        run("Sweeter.native && Sweeter.native.occluded && Sweeter.native.occluded(\(occluded ? "true" : "false"))")
    }

    func windowDidMove(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === view.window else { return }
        DeckSpaces.scheduleRecord()
    }

    func windowDidChangeScreen(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === view.window else { return }
        DeckSpaces.scheduleRecord()
    }

    func systemColorsChanged() {
        guard mounted else { return }
        run("Sweeter.native && Sweeter.native.systemColorsChanged && Sweeter.native.systemColorsChanged()")
    }

    private func syncScrollerPrefs() {
        guard mounted else { return }
        let jumpToSpot = UserDefaults.standard.bool(forKey: "AppleScrollerPagingBehavior")
        run("Sweeter.native && Sweeter.native.scrollerPrefs && Sweeter.native.scrollerPrefs({ jumpToSpot: \(jumpToSpot ? "true" : "false") })")
    }

    private func syncWindowActive() {
        let active = view.window?.isMainWindow ?? true
        sidebarView.setWindowActive(active)
        if mounted {
            run("Sweeter.native && Sweeter.native.windowActive && Sweeter.native.windowActive(\(active ? "true" : "false"))")
        }
    }

    func windowDidBecomeMain(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === view.window else { return }
        syncWindowActive()
        syncScrollerPrefs()
    }

    func windowDidResignMain(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === view.window else { return }
        syncWindowActive()
    }

    func windowDidDeminiaturize(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === view.window else { return }
        DeckSpaces.restoreIfPending(self)
    }

    func windowDidExitFullScreen(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === view.window else { return }
        DeckSpaces.restoreIfPending(self)
    }

    // MARK: - Notifications

    /// One alert. The subtitle names the column and the thread groups a
    /// column’s alerts; a column set to Banner comes without a sound.
    func notify(title: String, body: String, url: String, subtitle: String, thread: String, key: String, sound: Bool, isPost: Bool) {
        if NSApp.isActive, view.window?.isKeyWindow == true { return }
        let content = UNMutableNotificationContent()
        content.title = title
        // With two accounts, an alert says whose it is.
        content.subtitle = Accounts.second == nil ? subtitle : [account.name, subtitle].filter { !$0.isEmpty }.joined(separator: " · ")
        content.body = body
        content.threadIdentifier = thread
        content.sound = sound ? .default : nil
        // A post's alert has Like and Reply (AppDelegate registers "post").
        if isPost { content.categoryIdentifier = "post" }
        content.userInfo = ["url": url, "column": thread, "key": key, "account": account.id]
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    }

    // Quick Look takes its items from whoever controls the panel: this
    // window's controller, while Sweeter's window is key.
    override func acceptsPreviewPanelControl(_ panel: QLPreviewPanel!) -> Bool { true }

    override func beginPreviewPanelControl(_ panel: QLPreviewPanel!) {
        panel.dataSource = quickLook
        panel.currentPreviewItemIndex = quickLook.start
    }

    override func endPreviewPanelControl(_ panel: QLPreviewPanel!) {
        panel.dataSource = nil
    }

    // MARK: - Navigation

    static func isX(_ host: String) -> Bool {
        ["x.com", "twitter.com"].contains { host == $0 || host.hasSuffix("." + $0) }
    }

    /// The main frame stays on X Pro and X’s sign-in pages. Every other link
    /// opens in the default browser.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        if navigationAction.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        Log.write("navigate \(url.host ?? "?")\(url.path)")
        if let scheme = url.scheme, ["about", "blob", "data"].contains(scheme) { return decisionHandler(.allow) }
        let host = url.host ?? ""
        if host == "pro.x.com" || host == "pro.twitter.com" { return decisionHandler(.allow) }
        if Self.isX(host) && url.path == "/home" && navigationAction.navigationType != .linkActivated {
            // Signed in but sent to x.com: go to X Pro instead.
            decisionHandler(.cancel)
            reloadXPro()
            return
        }
        // Only a link the person clicked leaves the app. Redirects and
        // scripted navigations (X’s sign-in runs through several x.com
        // paths, such as /i/jf/onboarding/web) stay inside.
        if navigationAction.navigationType == .linkActivated {
            Log.write("opened in browser: \(host)")
            LinkOpener.open(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    /// Pop-out windows Sweeter opened; kept until they close.
    private var popoutWindows: [NSWindow] = []
    private var popupAllowedUntil = Date.distantPast
    private var popupKind = ""
    /// The compose window, while one is open, and its title binding.
    private var composePanel: NSWindow?
    /// The Mac compose window (ComposeWindow.swift), this account's own.
    private var composer: ComposeWindowController?
    private var composeTitle: NSKeyValueObservation?
    private let popoutNav = PopoutNavigation()

    /// Nothing here records: only the x.com window may (XPageWindow.swift).
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        decisionHandler(.deny)
    }

    /// target=_blank and window.open go to the default browser, except a
    /// blank window Sweeter asked for: a pop-out column it draws into.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let blank = navigationAction.request.url.map { $0.absoluteString.isEmpty || $0.absoluteString == "about:blank" } ?? true
        if blank && Date.now < popupAllowedUntil {
            popupAllowedUntil = .distantPast
            if popupKind == "compose" {
                popupKind = ""
                return composeWindow(configuration, size: NSSize(width: windowFeatures.width?.doubleValue ?? 600, height: windowFeatures.height?.doubleValue ?? 460))
            }
            let size = NSSize(width: windowFeatures.width?.doubleValue ?? 440, height: windowFeatures.height?.doubleValue ?? 860)
            let popup = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: configuration)
            popup.uiDelegate = self
            popup.navigationDelegate = popoutNav
            let window = QuietWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.isRestorable = false
            window.contentView = popup
            window.title = Accounts.title(self)
            window.setFrameAutosaveName("")
            window.center()
            window.makeKeyAndOrderFront(nil)
            popoutWindows.append(window)
            var obs: NSObjectProtocol?
            obs = NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: window, queue: .main) { [weak self] note in
                if let obs { NotificationCenter.default.removeObserver(obs) }
                obs = nil
                MainActor.assumeIsolated { self?.popoutWindows.removeAll { $0 === note.object as? NSWindow } }
            }
            Log.write("pop-out window opened")
            return popup
        }
        if let url = navigationAction.request.url, ["http", "https"].contains(url.scheme ?? "") {
            Log.write("opened in browser: \(url.host ?? "?")")
            LinkOpener.open(url)
        }
        return nil
    }

    /// The compose window: a window of its own, like Mail's compose window
    /// (it stays while another app is in front, and shows in Mission
    /// Control, ⌘` and the Window menu), titled by its page, that keeps the
    /// size and place the person gives it. Closing it with its own button keeps the draft
    /// (the page hears of it through Sweeter.native.composeClosed).
    private func composeWindow(_ configuration: WKWebViewConfiguration, size: NSSize) -> WKWebView {
        let popup = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: configuration)
        popup.uiDelegate = self
        popup.navigationDelegate = popoutNav
        // A normal window: a floating panel hid on switching apps and stayed
        // out of Mission Control even when asked in (Jake, 2026-10-14).
        let panel = QuietWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        panel.isReleasedWhenClosed = false
        panel.isRestorable = false
        panel.tabbingMode = .disallowed
        panel.collectionBehavior = [.fullScreenAuxiliary]
        panel.title = Accounts.title(self, "New post")
        panel.contentView = popup
        panel.contentMinSize = NSSize(width: 380, height: 260)
        panel.delegate = self
        if !panel.setFrameUsingName(account.frameName("SweeterCompose")) {
            if let main = view.window?.frame {
                panel.setFrameOrigin(NSPoint(x: main.midX - panel.frame.width / 2, y: main.maxY - panel.frame.height - 120))
            } else {
                panel.center()
            }
        }
        panel.setFrameAutosaveName(account.frameName("SweeterCompose"))
        composeTitle = popup.observe(\.title, options: [.new]) { [weak self, weak panel] web, _ in
            let title = web.title ?? ""
            MainActor.assumeIsolated { if let self { panel?.title = Accounts.title(self, title) } }
        }
        popoutWindows.append(panel)
        composePanel = panel
        var obs: NSObjectProtocol?
        obs = NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: panel, queue: .main) { [weak self] note in
            if let obs { NotificationCenter.default.removeObserver(obs) }
            obs = nil
            MainActor.assumeIsolated {
                self?.popoutWindows.removeAll { $0 === note.object as? NSWindow }
                self?.composeWindowClosed(note.object as? NSWindow)
            }
        }
        panel.makeKeyAndOrderFront(nil)
        Log.write("compose window opened")
        return popup
    }

    /// The compose window closed (its button, ⌘W, or the page): the page
    /// hears of it, and keeps the draft when it didn't close it itself.
    private func composeWindowClosed(_ window: NSWindow?) {
        guard let window, window === composePanel else { return }
        composePanel = nil
        composeTitle = nil
        webView.evaluateJavaScript("Sweeter.native && Sweeter.native.composeClosed && Sweeter.native.composeClosed()", in: nil, in: world) { _ in }
    }

    /// A pop-out window closed from its page (window.close()).
    func webViewDidClose(_ webView: WKWebView) {
        popoutWindows.first { $0.contentView === webView }?.close()
    }

    /// File pickers for photos and video in Sweeter’s compose window.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        // On the window that asked: the compose window has its own.
        guard let window = webView.window ?? view.window else { return completionHandler(nil) }
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        // A new page: X's sign-in pages show as they are; pro.x.com starts
        // covered, and Sweeter's page reports when X Pro shows.
        offXPro = webView.url?.host != "pro.x.com"
        // Signed out (or not signed in): the last person's posts go.
        if offXPro, webView.url?.host != nil { account.posts.delete() }
        xProShown = false
        placeWebView()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Log.write("loaded \(webView.url?.host ?? "?")\(webView.url?.path ?? "")")
        // X’s sign-in pages have no Sweeter to wait for.
        if webView.url?.host != "pro.x.com" { dismissCover() }
        if !titleFill.isHidden { fillTitleBar() }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        Log.write("load failed: \(error.localizedDescription)")
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        Log.write("load failed: \(error.localizedDescription)")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Log.write("web content process ended; reloading")
        reloadXPro()
    }
}

/// Collects the item picked from a context menu.
final class MenuTarget: NSObject {
    var chosen: String?
    @objc func pick(_ sender: NSMenuItem) {
        chosen = sender.representedObject as? String
    }
}

/// The launch view: the app icon and a spinner over the column area, shown
/// before the page loads, then faded into Sweeter’s own loading screen.
/// Shown at once, before the page exists, so launch never flashes blank. It
/// draws the page's own loading screen (styles.js .boot: the same sizes and
/// glow) in the saved theme's colors, so the page takes over unseen.
final class LaunchCover: NSView {
    init(settings: [String: Any]) {
        super.init(frame: .zero)
        let look = LaunchLook(settings: settings)
        appearance = NSAppearance(named: look.dark ? .darkAqua : .aqua)
        let host = NSHostingView(rootView: LaunchCoverView(look: look))
        host.translatesAutoresizingMaskIntoConstraints = false
        addSubview(host)
        NSLayoutConstraint.activate([
            host.leadingAnchor.constraint(equalTo: leadingAnchor),
            host.trailingAnchor.constraint(equalTo: trailingAnchor),
            host.topAnchor.constraint(equalTo: topAnchor),
            host.bottomAnchor.constraint(equalTo: bottomAnchor),
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
}

/// The saved theme's background, text, quiet text and divider colors
/// (styles.js: LIGHT, DARK and PALETTES; tests/themes.test.js keeps them
/// the same).
struct LaunchLook {
    static let colors: [String: [UInt32]] = [
        "classic-light": [0xFFFFFF, 0x000000, 0x767676, 0xE6E6E6],
        "classic-dark": [0x262626, 0xFFFFFF, 0x999999, 0x404040],
        "sweeter-light": [0xFFFFFF, 0x1D1726, 0x756B82, 0xE3ECF6],
        "sweeter-dark": [0x1C1825, 0xF7F2FA, 0x9C91A8, 0x2E2738],
        "catppuccin-light": [0xEFF1F5, 0x4C4F69, 0x6C6F85, 0xDCE0E8],
        "catppuccin-dark": [0x1E1E2E, 0xCDD6F4, 0xA6ADC8, 0x313244],
        "nord-light": [0xECEFF4, 0x2E3440, 0x4C566A, 0xD8DEE9],
        "nord-dark": [0x2E3440, 0xECEFF4, 0xA3ADBF, 0x3B4252],
        "dracula-light": [0xFFFBEB, 0x1F1F1F, 0x6C664B, 0xE8E2CC],
        "dracula-dark": [0x282A36, 0xF8F8F2, 0x9AA5CE, 0x44475A],
    ]

    let dark: Bool
    let bg: Color
    let text: Color
    let quiet: Color
    let track: Color

    init(settings: [String: Any]) {
        let skin = settings["skin"] as? String ?? "light"
        dark = skin == "dark" || (skin == "system" && NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua)
        let theme = settings["theme"] as? String ?? "classic"
        let side = dark ? "-dark" : "-light"
        let c = Self.colors[theme + side] ?? Self.colors["classic" + side]!
        let color = { (v: UInt32) in Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255) }
        bg = color(dark && settings["pureBlack"] as? Bool == true ? 0x000000 : c[0])
        text = color(c[1])
        quiet = color(c[2])
        track = color(c[3])
    }
}

struct LaunchCoverView: View {
    let look: LaunchLook
    /// Loaded per cover instance so the 1.84 MB decoded sprite sheet is freed
    /// as soon as `dismissCover()` removes the launch cover.
    private let strip: CGImage?
    @State private var glide = false
    // Reduce Motion: the bird's first pose, and a still, faint, full bar (as
    // .boot draws them).
    private let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion

    init(look: LaunchLook) {
        self.look = look
        if let url = Bundle.main.resourceURL?.appendingPathComponent("src/ui/loader.webp"),
           let src = CGImageSourceCreateWithURL(url as CFURL, nil),
           let img = CGImageSourceCreateImageAtIndex(src, 0, nil), img.height > 0, img.width % img.height == 0 {
            self.strip = img
        } else {
            self.strip = nil
        }
    }

    // The icon's sky and the bird's pink, as in the About window.
    private let sky = Color(red: 0x7E / 255, green: 0xC0 / 255, blue: 0xFA / 255)
    private let pink = Color(red: 0xEE / 255, green: 0x5A / 255, blue: 0x8E / 255)

    var body: some View {
        ZStack {
            look.bg
            RadialGradient(colors: [sky.opacity(look.dark ? 0.22 : 0.30), sky.opacity(0)], center: .center, startRadius: 0, endRadius: 240)
                .frame(width: 480, height: 480)
                .offset(x: -40, y: -60)
            RadialGradient(colors: [pink.opacity(look.dark ? 0.18 : 0.20), pink.opacity(0)], center: .center, startRadius: 0, endRadius: 220)
                .frame(width: 440, height: 440)
                .offset(x: 40, y: -40)
            VStack(spacing: 0) {
                if let strip {
                    FlapView(strip: strip, still: still)
                        .frame(width: 120, height: 120)
                } else {
                    Image(nsImage: NSApp.applicationIconImage)
                        .resizable()
                        .interpolation(.high)
                        .frame(width: 104, height: 104)
                        .shadow(color: pink.opacity(look.dark ? 0.35 : 0.22), radius: 4, y: 8)
                        .padding(.bottom, 16)
                }
                Text("Sweeter")
                    .font(.system(size: 24, weight: .semibold, design: .rounded))
                    .foregroundStyle(look.text)
                    .frame(height: 29)
                Capsule()
                    .fill(look.track)
                    .frame(width: 160, height: 4)
                    .overlay(alignment: .leading) {
                        Capsule()
                            .fill(LinearGradient(colors: [sky, pink], startPoint: .leading, endPoint: .trailing))
                            .frame(width: still ? 160 : 61)
                            .opacity(still ? 0.4 : 1)
                            .offset(x: glide ? 99 : 0)
                    }
                    .clipShape(Capsule())
                    .padding(.top, 18)
                Text("Loading your columns")
                    .font(.system(size: 13))
                    .foregroundStyle(look.quiet)
                    .frame(height: 16)
                    .padding(.top, 12)
            }
        }
        .ignoresSafeArea()
        .onAppear {
            guard !still else { return }
            withAnimation(.easeInOut(duration: 1.5).repeatForever(autoreverses: true)) { glide = true }
        }
    }
}

/// The bird through one flap, 1040 ms and looped, as the page's .boot-bird:
/// the strip's square frames (24 of them) shown one after another. Core
/// Animation steps the strip's contentsRect in the render server, so a busy
/// main thread at launch can't hold a frame too long.
struct FlapView: NSViewRepresentable {
    let strip: CGImage
    let still: Bool

    func makeNSView(context: Context) -> NSView {
        let view = NSView()
        let layer = CALayer()
        let count = max(1, strip.width / max(strip.height, 1))
        let cell = 1 / CGFloat(count)
        layer.contents = strip
        layer.contentsGravity = .resize
        layer.contentsRect = CGRect(x: 0, y: 0, width: cell, height: 1)
        view.layer = layer
        view.wantsLayer = true
        guard !still, count > 1 else { return view }
        let flap = CAKeyframeAnimation(keyPath: "contentsRect")
        flap.values = (0..<count).map { NSValue(rect: NSRect(x: CGFloat($0) * cell, y: 0, width: cell, height: 1)) }
        // Discrete: one more key time than values, from 0 to 1.
        flap.keyTimes = (0...count).map { NSNumber(value: Double($0) / Double(count)) }
        flap.calculationMode = .discrete
        flap.duration = 1.04
        flap.repeatCount = .infinity
        flap.isRemovedOnCompletion = false
        layer.add(flap, forKey: "flap")
        return view
    }

    func updateNSView(_ view: NSView, context: Context) {}
}

/// The top of Sweeter’s sidebar, under the window buttons: drag to move the
/// window, double-click to honor macOS's titlebar double-click preference.
final class DragStrip: NSView {
    override var mouseDownCanMoveWindow: Bool { true }

    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performTitlebarDoubleClick()
        } else {
            window?.performDrag(with: event)
        }
    }
}

extension NSWindow {
    /// Honors macOS System Settings ▸ Desktop & Dock ▸ "Double-click a window's title bar to".
    func performTitlebarDoubleClick() {
        switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
        case "Minimize":
            performMiniaturize(nil)
        case "None":
            break
        default:
            performZoom(nil)
        }
    }
}

/// Links leave the app for the browser chosen in Settings ▸ General
/// (linkBrowser; xLinkBrowser for x.com and twitter.com links, '' meaning
/// the same as other links), or the default browser when none is chosen or
/// the chosen one is gone.
@MainActor
enum LinkOpener {
    static func open(_ url: URL) {
        // Only web pages go to the chosen browser: mailto:, tel: and the
        // rest keep their usual app.
        guard ["http", "https"].contains(url.scheme?.lowercased() ?? "") else {
            NSWorkspace.shared.open(url)
            return
        }
        // For the whole app: the first account's Settings has them.
        let settings = NativeStorage.shared.get(["settings"])["settings"] as? [String: Any] ?? [:]
        let host = (url.host ?? "").lowercased()
        let isX = ["x.com", "twitter.com"].contains { host == $0 || host.hasSuffix("." + $0) }
        let chosen = { (key: String) -> String in (settings[key] as? String) ?? "" }
        let id = isX && !chosen("xLinkBrowser").isEmpty ? chosen("xLinkBrowser") : chosen("linkBrowser")
        if !id.isEmpty, let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) {
            NSWorkspace.shared.open([url], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration()) { _, error in
                // The chosen app refused: the default browser instead.
                if error != nil { DispatchQueue.main.async { NSWorkspace.shared.open(url) } }
            }
            return
        }
        NSWorkspace.shared.open(url)
    }

    /// The apps that open web pages, for Settings: bundle id and name.
    static let browsers: [(id: String, name: String)] = {
        guard let probe = URL(string: "https://example.com") else { return [] }
        var seen = Set<String>()
        var out: [(id: String, name: String)] = []
        for app in NSWorkspace.shared.urlsForApplications(toOpen: probe) {
            guard let id = Bundle(url: app)?.bundleIdentifier, id != Bundle.main.bundleIdentifier, seen.insert(id).inserted else { continue }
            out.append((id, FileManager.default.displayName(atPath: app.path).replacingOccurrences(of: ".app", with: "")))
        }
        // Two apps of one name (a web app wrapped twice) show their ids.
        let names = Dictionary(grouping: out, by: \.name)
        out = out.map { names[$0.name, default: []].count > 1 ? ($0.id, $0.name + " (" + $0.id + ")") : $0 }
        return out.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }()
}

/// Sweeter’s settings, mutes and reading positions (browser.storage.local in
/// the Safari extension), kept as one JSON file in the app’s container.
///
/// A file that is there but can't be read is never written over: it is
/// renamed and kept, Sweeter starts with its defaults, and `setAside` says
/// where it went. If it can't be renamed either, nothing is saved this time.
final class NativeStorage {
    static let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Sweeter", isDirectory: true)
    /// The first account's, where the app's own settings are too.
    static let shared = NativeStorage(folder: folder)
    /// Settings for the whole app, not for one account (app.js PREF_ROWS,
    /// `whole`; tests/accounts.test.js keeps the two the same).
    static let wholeApp = ["menuBar", "soundEffects", "linkBrowser", "xLinkBrowser", "updateCheck", "updateInstall", "telemetry"]

    private var data: [String: Any] = [:]
    private let url: URL
    private var writable = true
    /// The unreadable file under its new name, or where it still is.
    private(set) var setAside: URL?

    /// Where the whole app's settings are, for the second account.
    private let app: NativeStorage?

    init(folder: URL, app: NativeStorage? = nil) {
        self.app = app
        let files = FileManager.default
        try? files.createDirectory(at: folder, withIntermediateDirectories: true)
        url = folder.appendingPathComponent("storage.json")
        guard files.fileExists(atPath: url.path) else { return }
        if let d = try? Data(contentsOf: url), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] {
            data = o
            return
        }
        // A name of its own each time: an earlier kept file may be the good one.
        let kept = folder.appendingPathComponent("storage-unreadable-\(Int(Date.now.timeIntervalSince1970 * 1000)).json")
        do {
            try files.moveItem(at: url, to: kept)
            setAside = kept
        } catch {
            writable = false
            setAside = url
        }
        Log.write("settings file unreadable: \(writable ? "kept as \(kept.lastPathComponent)" : "left in place, nothing is saved")")
    }

    func get(_ keys: [String]) -> [String: Any] {
        var out: [String: Any] = [:]
        for k in keys { if let v = data[k] { out[k] = v } }
        // The second account reads the app's own settings from the first:
        // usage data turned off there is off here.
        if let app, keys.contains("settings") {
            var settings = out["settings"] as? [String: Any] ?? [:]
            let own = app.get(["settings"])["settings"] as? [String: Any] ?? [:]
            for k in Self.wholeApp { settings[k] = own[k] }
            out["settings"] = settings
        }
        return out
    }

    private let writeQueue = DispatchQueue(label: "fun.starl3xx.Sweeter.storage", qos: .utility)
    private var pendingWrite: DispatchWorkItem?
    private var dirty = false
    private var writeGeneration = 0

    func set(json: String, immediate: Bool = false) {
        guard let d = json.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return }
        for (k, v) in o { data[k] = v }
        guard writable else { return }
        dirty = true
        writeGeneration += 1
        let gen = writeGeneration
        if immediate {
            flush()
            return
        }
        pendingWrite?.cancel()
        // Snapshot JSON serialization off the main thread after a short coalesce window.
        let snapshot = data
        let targetURL = url
        let item = DispatchWorkItem { [weak self] in
            if let out = try? JSONSerialization.data(withJSONObject: snapshot) {
                try? out.write(to: targetURL, options: .atomic)
            }
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard let self, self.writeGeneration == gen else { return }
                    self.dirty = false
                }
            }
        }
        pendingWrite = item
        writeQueue.asyncAfter(deadline: .now() + 0.2, execute: item)
    }

    /// Synchronously flushes any pending write (used on quit and account seeding).
    func flush() {
        pendingWrite?.cancel()
        pendingWrite = nil
        guard writable, dirty || !FileManager.default.fileExists(atPath: url.path) else { return }
        writeGeneration += 1
        dirty = false
        let snapshot = data
        let targetURL = url
        writeQueue.sync {
            if let out = try? JSONSerialization.data(withJSONObject: snapshot) {
                try? out.write(to: targetURL, options: .atomic)
            }
        }
    }

    static func flushAll() {
        shared.flush()
        for vc in Accounts.all { vc.account.storage.flush() }
    }

    /// What to tell the person, once.
    func takeProblem() -> (file: URL, saves: Bool)? {
        guard let file = setAside else { return nil }
        setAside = nil
        return (file, writable)
    }
}

/// The newest posts of each column, saved for the next start, which shows
/// them while X Pro loads (extension/src/lib/cache.js has the format). One
/// file for each account, in the Caches folder: Time Machine leaves it out,
/// and macOS may delete it when the disk is full.
nonisolated final class SavedPosts: Sendable {
    static let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("Sweeter", isDirectory: true)
    /// One at a time, in the order asked: a file deleted stays deleted.
    private static let queue = DispatchQueue(label: "fun.starl3xx.Sweeter.posts", qos: .userInitiated)
    private static let maxAge: TimeInterval = 24 * 60 * 60
    private static let maxBytes = 8 * 1024 * 1024
    private let url: URL

    init(account id: String) {
        url = Self.folder.appendingPathComponent(id.isEmpty ? "posts.json" : "posts-\(id).json")
    }

    /// "" when there are none, or only old ones (deleted).
    func read() async -> String {
        await withCheckedContinuation { done in
            Self.queue.async { [url] in
                let saved = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date
                guard let saved else { return done.resume(returning: "") }
                guard abs(saved.timeIntervalSinceNow) < Self.maxAge, let text = try? String(contentsOf: url, encoding: .utf8) else {
                    try? FileManager.default.removeItem(at: url)
                    return done.resume(returning: "")
                }
                done.resume(returning: text)
            }
        }
    }

    func write(_ text: String) {
        guard !text.isEmpty, text.utf8.count <= Self.maxBytes else { return }
        Self.queue.async { [url] in
            let files = FileManager.default
            try? files.createDirectory(at: Self.folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            try? Data(text.utf8).write(to: url, options: .atomic)
            try? files.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
        }
    }

    func delete() {
        Self.queue.async { [url] in try? FileManager.default.removeItem(at: url) }
    }

    /// Every account's.
    static func deleteAll() {
        queue.async { try? FileManager.default.removeItem(at: folder) }
    }

    /// Before Sweeter quits: what was asked is done.
    static func finish() { queue.sync {} }
}

/// The main window. macOS answers a double-click on a window's left or
/// right edge by stretching that edge to the screen; here it fits the
/// window to its columns instead (the width the page reports), keeping
/// the other edge where it is.
/// A key the page didn't handle (no shortcut, no text field, or Delete in
/// an empty box) comes back from the web view and ends at the window, which
/// beeps for an unhandled keyDown. Safari doesn't beep for keys a page
/// ignores, and Sweeter's windows don't either (a user's report,
/// 2026-10-07: "it randomly beeps when I type").
private func quietNoResponder(_ selector: Selector) -> Bool {
    selector == #selector(NSResponder.keyDown(with:))
}

final class QuietWindow: NSWindow {
    override func noResponder(for eventSelector: Selector) {
        if quietNoResponder(eventSelector) { return }
        super.noResponder(for: eventSelector)
    }
}

final class SweeterWindow: NSWindow {
    override func awakeFromNib() {
        super.awakeFromNib()
        isRestorable = true
        identifier = Accounts.firstWindowID
        restorationClass = DeckWindowRestoration.self
    }

    override func order(_ place: NSWindow.OrderingMode, relativeTo otherWin: Int) {
        let isDeck = identifier == Accounts.firstWindowID || identifier == Accounts.secondWindowID
        if place != .out, !isRestorable, isDeck {
            isRestorable = true
            invalidateRestorableState()
            NSApp.invalidateRestorableState()
        }
        super.order(place, relativeTo: otherWin)
        if place != .out, isDeck, let vc = contentViewController as? ViewController {
            DeckSpaces.restoreIfPending(vc)
        }
    }

    /// The sidebar and the columns at their own widths, in points (0: not
    /// reported yet).
    var fitContentWidth: CGFloat = 0
    private var fittingNow = false
    /// Most recent left mouse-down event for native drag hand-off from the web view.
    private(set) var lastMouseDown: NSEvent?

    override func noResponder(for eventSelector: Selector) {
        if quietNoResponder(eventSelector) { return }
        super.noResponder(for: eventSelector)
    }

    /// The double-click itself, before AppKit stretches the edge: a window
    /// already as wide as the screen gets no frame change from AppKit at
    /// all, so it would never shrink to its columns. Clicks inside the
    /// content go to the page as ever.
    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown {
            lastMouseDown = event
        } else if event.type == .leftMouseUp {
            lastMouseDown = nil
        }
        if event.type == .leftMouseDown, event.clickCount == 2, fitContentWidth > 0, !styleMask.contains(.fullScreen) {
            // On the left, the sidebar: up to 4 points in, or past the edge.
            // On the right, just inside is the last column's resize handle,
            // whose own double-click resets the column's width, so only past
            // the edge; unless the window meets the screen's edge, which
            // leaves no margin past it: then its outermost 2 points.
            let x = event.locationInWindow.x
            let y = event.locationInWindow.y
            let atRight = screen.map { frame.maxX >= $0.visibleFrame.maxX - 1 } ?? false
            let left = x <= 4
            let right = x > frame.width || (atRight && x >= frame.width - 2)
            if left || right, y > 6, y < frame.height - 6 {
                setFrame(fittedFrame(left: left), display: true, animate: true)
                return
            }
        }
        super.sendEvent(event)
    }

    override func setFrame(_ frameRect: NSRect, display flag: Bool) {
        super.setFrame(fitted(frameRect), display: flag)
    }

    override func setFrame(_ frameRect: NSRect, display displayFlag: Bool, animate animateFlag: Bool) {
        super.setFrame(fitted(frameRect), display: displayFlag, animate: animateFlag)
    }

    /// The frame for a width change that comes from a double-click on the
    /// left or right edge; any other frame as it is.
    private func fitted(_ r: NSRect) -> NSRect {
        // The type first: clickCount on any other event (a key, an
        // app-defined event) throws, which crashed a deck switch's fit.
        guard !fittingNow, fitContentWidth > 0, !inLiveResize, !styleMask.contains(.fullScreen),
              let e = NSApp.currentEvent, e.type == .leftMouseDown || e.type == .leftMouseUp,
              e.window === self, e.clickCount == 2,
              abs(r.height - frame.height) < 1, abs(r.width - frame.width) >= 1 else { return r }
        let x = e.locationInWindow.x
        let left = x <= 6
        guard left || x >= frame.width - 6 else { return r }
        var out = fittedFrame(left: left)
        out.origin.y = r.origin.y
        out.size.height = r.height
        return out
    }

    /// Fits the window to its columns now (a deck switch), its left edge
    /// kept; not in full screen.
    func fitToColumns() {
        guard fitContentWidth > 0, !styleMask.contains(.fullScreen), isVisible else { return }
        let f = fittedFrame(left: false)
        guard abs(f.width - frame.width) >= 1 || abs(f.minX - frame.minX) >= 1 else { return }
        // Already the frame wanted: setFrame's double-click handling stays out.
        fittingNow = true
        NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
        defer { fittingNow = false }
        setFrame(f, display: true, animate: true)
    }

    /// The window fitted to its columns, the edge opposite the clicked one
    /// kept in place, within the screen and the minimum size.
    private func fittedFrame(left: Bool) -> NSRect {
        let chrome = frame.width - (contentView?.frame.width ?? frame.width)
        var width = max(minSize.width, ceil(fitContentWidth + chrome))
        let visible = screen?.visibleFrame
        if let v = visible { width = min(width, v.width) }
        var out = frame
        out.size.width = width
        out.origin.x = left ? frame.maxX - width : frame.minX
        if let v = visible { out.origin.x = min(max(out.origin.x, v.minX), v.maxX - width) }
        return out
    }
}

/// What an address is (a wallet, a token, an NFT, another contract), asked
/// of the chain itself through PublicNode's public RPC. The only requests
/// it makes: eth_getCode ("code"); eth_getCode and seven fixed eth_calls
/// ("evm", in lib/chain.js's order, ids 8 per address);
/// eth_getTransactionCount and eth_getBalance ("account", ids 2 per
/// address); Solana's getAccountInfo ("solana"). Ten valid addresses at
/// most; no cookies.
enum ChainProbe {
    static let endpoints: [String: String] = [
        "base": "https://base-rpc.publicnode.com",
        "ethereum": "https://ethereum-rpc.publicnode.com",
        "arbitrum": "https://arbitrum-one-rpc.publicnode.com",
        "optimism": "https://optimism-rpc.publicnode.com",
        "polygon": "https://polygon-bor-rpc.publicnode.com",
        "bsc": "https://bsc-rpc.publicnode.com",
        "robinhood": "https://robinhood-rpc.publicnode.com",
        "solana": "https://solana-rpc.publicnode.com",
    ]
    /// supportsInterface(ERC-721), supportsInterface(ERC-1155), entryPoint(),
    /// getThreshold(), decimals(), symbol(), name().
    static let calls = [
        "0x01ffc9a780ac58cd00000000000000000000000000000000000000000000000000000000",
        "0x01ffc9a7d9b67a2600000000000000000000000000000000000000000000000000000000",
        "0xb0d691fe", "0xe75235b8", "0x313ce567", "0x95d89b41", "0x06fdde03",
    ]

    static func request(chain: String, op: String, addresses: String) -> URLRequest? {
        guard let endpoint = endpoints[chain], let url = URL(string: endpoint) else { return nil }
        let list = addresses.split(separator: ",", omittingEmptySubsequences: false).map(String.init)
        guard (1...10).contains(list.count) else { return nil }
        let valid = { (pattern: String) in list.allSatisfy { $0.range(of: pattern, options: .regularExpression) != nil } }
        let rpc = { (id: Int, method: String, params: [Any]) -> [String: Any] in ["jsonrpc": "2.0", "id": id, "method": method, "params": params] }
        var batch: [[String: Any]] = []
        if op == "solana", chain == "solana", valid("^[1-9A-HJ-NP-Za-km-z]{32,44}$") {
            for (i, a) in list.enumerated() { batch.append(rpc(i, "getAccountInfo", [a, ["encoding": "jsonParsed"]])) }
        } else if op == "code" || op == "evm" || op == "account", chain != "solana", valid("^0x[0-9a-fA-F]{40}$") {
            for (i, a) in list.enumerated() {
                if op == "code" {
                    batch.append(rpc(i, "eth_getCode", [a, "latest"]))
                    continue
                }
                if op == "account" {
                    batch.append(rpc(i * 2, "eth_getTransactionCount", [a, "latest"]))
                    batch.append(rpc(i * 2 + 1, "eth_getBalance", [a, "latest"]))
                    continue
                }
                batch.append(rpc(i * 8, "eth_getCode", [a, "latest"]))
                for (j, data) in calls.enumerated() { batch.append(rpc(i * 8 + j + 1, "eth_call", [["to": a, "data": data], "latest"])) }
            }
        } else {
            return nil
        }
        guard let json = try? JSONSerialization.data(withJSONObject: batch) else { return nil }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpShouldHandleCookies = false
        req.timeoutInterval = 15
        req.httpBody = json
        return req
    }
}

/// A short diagnostic log (no post content) in the app’s container.
enum Log {
    nonisolated static let url: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Sweeter", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("sweeter.log")
    }()

    nonisolated private static let queue = DispatchQueue(label: "fun.starl3xx.Sweeter.log", qos: .background)
    nonisolated private static let maxBytes: UInt64 = 512 * 1024

    nonisolated static func write(_ message: String) {
        let line = Date.now.ISO8601Format() + "  " + message + "\n"
        guard let bytes = line.data(using: .utf8) else { return }
        queue.async {
            let fm = FileManager.default
            if let attrs = try? fm.attributesOfItem(atPath: url.path),
               let size = attrs[.size] as? UInt64, size > maxBytes {
                let old = url.deletingLastPathComponent().appendingPathComponent("sweeter.log.old")
                try? fm.removeItem(at: old)
                try? fm.moveItem(at: url, to: old)
            }
            if let h = try? FileHandle(forWritingTo: url) {
                h.seekToEndOfFile()
                h.write(bytes)
                try? h.close()
            } else {
                try? bytes.write(to: url)
            }
        }
    }

    nonisolated static func flush() {
        queue.sync {}
    }
}


/// A pop-out window shows only the blank page Sweeter writes into; any
/// link in it opens in the default browser.
final class PopoutNavigation: NSObject, WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        if let scheme = url.scheme, ["about", "blob", "data"].contains(scheme) { return decisionHandler(.allow) }
        if ["http", "https"].contains(url.scheme ?? "") { LinkOpener.open(url) }
        decisionHandler(.cancel)
    }
}

/// A live video on X, in x.com's own player. X Pro has no player for live
/// video (its client never asks X for a stream: checked 2026-10-15), and
/// Sweeter never asks X itself, so this window shows X's own page, as the
/// sign-in pages do, signed in the same way. p, or the button in the title
/// bar, puts the video in Picture in Picture. One window: another live
/// video takes its place, and closing it ends the video.
@MainActor
final class LiveVideoWindow: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    static let shared = LiveVideoWindow()
    private var window: NSWindow?
    private var web: WKWebView?
    /// Whose sign-in the window has.
    private var account = Account.first

    /// https://x.com/i/broadcasts/<id> (or twitter.com).
    static func isBroadcast(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https", let host = url.host?.lowercased(), ViewController.isX(host) else { return false }
        let parts = url.path.split(separator: "/")
        return parts.count == 3 && parts[0] == "i" && parts[1] == "broadcasts" && parts[2].allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }

    func close(for account: Account) {
        guard account === self.account else { return }
        window?.close()
        self.account = .first
    }

    func show(_ url: URL, for account: Account) {
        // The other account's video: a new window, with this one's sign-in.
        if account !== self.account { window?.close() }
        self.account = account
        if let web, let window {
            web.load(URLRequest(url: url))
            window.makeKeyAndOrderFront(nil)
            return
        }
        let config = WKWebViewConfiguration()
        // The account's website data, where X's sign-in left its cookies.
        config.websiteDataStore = account.dataStore
        config.mediaTypesRequiringUserActionForPlayback = []
        // As for the main window: WebKit keeps PiP off in an app's web view.
        let prefs = config.preferences
        if prefs.responds(to: NSSelectorFromString("_setAllowsPictureInPictureMediaPlayback:")) {
            prefs.setValue(true, forKey: "allowsPictureInPictureMediaPlayback")
        }
        // In a world of its own: x.com's scripts can't see or call it.
        config.userContentController.addUserScript(WKUserScript(source: Self.pipScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient))
        config.userContentController.addUserScript(WKUserScript(source: Self.railScript, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
        let size = NSSize(width: 960, height: 600)
        let web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
        web.customUserAgent = ViewController.safariUserAgent()
        web.navigationDelegate = self
        web.uiDelegate = self
        let window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.title = "Live Video"
        window.tabbingMode = .disallowed
        // Beside Sweeter in full screen too, as the compose window is.
        window.collectionBehavior = [.fullScreenAuxiliary]
        window.contentView = web
        window.delegate = self
        window.minSize = NSSize(width: 480, height: 320)
        let button = NSButton(image: NSImage(systemSymbolName: "pip.enter", accessibilityDescription: "Picture in Picture") ?? NSImage(), target: self, action: #selector(pipPressed))
        button.isBordered = false
        button.toolTip = "Picture in Picture (p)"
        button.frame = NSRect(x: 0, y: 0, width: 36, height: 22)
        let accessory = NSTitlebarAccessoryViewController()
        accessory.view = button
        accessory.layoutAttribute = .trailing
        window.addTitlebarAccessoryViewController(accessory)
        if !window.setFrameUsingName("SweeterLive") { window.center() }
        window.setFrameAutosaveName("SweeterLive")
        self.window = window
        self.web = web
        web.load(URLRequest(url: url))
        window.makeKeyAndOrderFront(nil)
    }

    @objc private func pipPressed() {
        web?.evaluateJavaScript("sweeterPip()", in: nil, in: .defaultClient) { _ in }
    }

    func windowWillClose(_ notification: Notification) {
        // Stop playback and tear down WebView cleanly so its media decoder exits.
        web?.pauseAllMediaPlayback()
        web?.stopLoading()
        web?.navigationDelegate = nil
        web?.uiDelegate = nil
        window?.contentView = nil
        web = nil
        window = nil
    }

    /// The page stays on x.com: a link clicked in it opens in the browser
    /// (another live video stays), and x.com's own redirects stay inside.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        if navigationAction.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        if let scheme = url.scheme, ["about", "blob", "data"].contains(scheme) { return decisionHandler(.allow) }
        let x = ViewController.isX(url.host?.lowercased() ?? "")
        if navigationAction.navigationType == .linkActivated ? Self.isBroadcast(url) : x { return decisionHandler(.allow) }
        if ["http", "https"].contains(url.scheme?.lowercased() ?? "") {
            Log.write("opened in browser: \(url.host ?? "?")")
            LinkOpener.open(url)
        }
        decisionHandler(.cancel)
    }

    /// Nothing here records: only the x.com window may (XPageWindow.swift).
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        decisionHandler(.deny)
    }

    /// target=_blank and window.open: the browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, ["http", "https"].contains(url.scheme?.lowercased() ?? "") {
            Log.write("opened in browser: \(url.host ?? "?")")
            LinkOpener.open(url)
        }
        return nil
    }

    /// x.com's navigation rail (Home, Search, Notifications…) would only
    /// wander off the video, so it is hidden and the player takes its width
    /// (834 → 922 pt at a 1280 pt window; the chat keeps its own). It was a
    /// banner; in X's new site (seen 2026-12-23) it is the block beside the
    /// page that holds the navigation with Home.
    static let railScript = """
    (() => {
      const style = document.createElement('style');
      style.textContent = 'header[role="banner"],body:has(main) div:has(nav a[href="/home"]):not(:has(main)){display:none!important}';
      (document.head || document.documentElement).appendChild(style);
    })();
    """

    /// p (outside a text field) or the title bar button: the video into
    /// Picture in Picture, or back.
    static let pipScript = """
    (() => {
      const video = () => {
        const all = Array.from(document.querySelectorAll('video'));
        return all.find((v) => !v.paused) || all.find((v) => v.readyState > 0) || all[0] || null;
      };
      // In the window by either API: the standard one, or WebKit's own
      // presentation mode (which pictureInPictureElement doesn't report).
      const inWindow = () => Array.from(document.querySelectorAll('video')).find((v) => v.webkitPresentationMode === 'picture-in-picture');
      const toggle = () => {
        if (document.pictureInPictureElement) return void document.exitPictureInPicture().catch(() => {});
        const shown = inWindow();
        if (shown) return void shown.webkitSetPresentationMode('inline');
        const v = video();
        if (!v) return;
        const fallback = () => { if (v.webkitSetPresentationMode) v.webkitSetPresentationMode('picture-in-picture'); };
        if (v.requestPictureInPicture) v.requestPictureInPicture().catch(fallback);
        else fallback();
      };
      window.sweeterPip = toggle;
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'p' || e.metaKey || e.ctrlKey || e.altKey) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
        e.preventDefault();
        e.stopPropagation();
        toggle();
      }, true);
    })();
    """
}

/// Photos for Quick Look: downloaded into the app's temporary folder (the
/// panel previews files), then shown starting at the chosen one.
final class QuickLookPhotos: NSObject, QLPreviewPanelDataSource {
    private var files: [URL] = []
    private(set) var start = 0
    private var token = 0

    func show(_ urls: [URL], at index: Int) {
        guard !urls.isEmpty else { return }
        token += 1
        let mine = token
        let batch = Array(urls.prefix(4))
        Task {
            let saved: [(Int, URL)] = await Task.detached(priority: .userInitiated) {
                let dir = FileManager.default.temporaryDirectory.appendingPathComponent("Quick Look", isDirectory: true)
                try? FileManager.default.removeItem(at: dir)
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                return await withTaskGroup(of: (Int, URL)?.self) { group in
                    for (i, url) in batch.enumerated() {
                        group.addTask {
                            guard let (data, response) = try? await ViewController.fetchSession.data(from: url),
                                  let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                                  data.count <= 25 * 1024 * 1024,
                                  let rawType = http.value(forHTTPHeaderField: "Content-Type"),
                                  rawType.hasPrefix("image/") || rawType.hasPrefix("video/") else { return nil }
                            let mime = rawType.split(separator: ";").first.map(String.init) ?? ""
                            let fallbackExt = rawType.hasPrefix("video/") ? "mp4" : "jpg"
                            let ext = UTType(mimeType: mime)?.preferredFilenameExtension ?? fallbackExt
                            let file = dir.appendingPathComponent("Media \(i + 1).\(ext)")
                            guard (try? data.write(to: file)) != nil else { return nil }
                            return (i, file)
                        }
                    }
                    var list: [(Int, URL)] = []
                    for await item in group {
                        if let item { list.append(item) }
                    }
                    return list.sorted { $0.0 < $1.0 }
                }
            }.value
            guard mine == self.token, !saved.isEmpty, let panel = QLPreviewPanel.shared() else { return }
            self.files = saved.map(\.1)
            let clamped = max(0, index)
            self.start = saved.firstIndex(where: { $0.0 >= clamped }) ?? (saved.count - 1)
            if panel.isVisible {
                panel.reloadData()
                panel.currentPreviewItemIndex = self.start
            } else {
                panel.makeKeyAndOrderFront(nil)
            }
        }
    }

    func numberOfPreviewItems(in panel: QLPreviewPanel!) -> Int { files.count }

    func previewPanel(_ panel: QLPreviewPanel!, previewItemAt index: Int) -> QLPreviewItem! { files[index] as NSURL }
}
