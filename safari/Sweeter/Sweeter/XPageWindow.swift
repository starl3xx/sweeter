import AppKit
import WebKit

/// A page of x.com's own that X Pro doesn't have (a chat, a Space, Explore,
/// Grok, a profile's settings, a subscription), in a window of Sweeter's, signed in as the
/// account it was opened from. Sweeter reads nothing in it and presses
/// nothing: it is X's page, for the person to use. One window for each
/// account; another page takes its place.
@MainActor
final class XPageWindow: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    private static var open: [String: XPageWindow] = [:]

    private let account: Account
    private let window: NSWindow
    private let web: WKWebView
    private let back = NSButton()
    private var watches: [NSKeyValueObservation] = []

    /// Any https page of x.com (or twitter.com).
    static func isXPage(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" && ViewController.isX(url.host?.lowercased() ?? "")
    }

    static func show(_ url: URL, for account: Account) {
        let page = open[account.id] ?? XPageWindow(account)
        open[account.id] = page
        page.web.load(URLRequest(url: url))
        page.window.makeKeyAndOrderFront(nil)
    }

    static func isPage(_ window: NSWindow, of account: Account) -> Bool { open[account.id]?.window === window }

    static func close(for account: Account) { open[account.id]?.window.close() }

    init(_ account: Account) {
        self.account = account
        let config = WKWebViewConfiguration()
        // The account's website data, where X's sign-in left its cookies.
        config.websiteDataStore = account.dataStore
        // A Space starts a moment after “Start listening” is clicked: too late
        // for WebKit to count the click.
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addUserScript(WKUserScript(source: LiveVideoWindow.railScript, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
        let size = NSSize(width: 760, height: 780)
        web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: true)
        super.init()
        web.customUserAgent = ViewController.safariUserAgent()
        web.allowsBackForwardNavigationGestures = true
        web.navigationDelegate = self
        web.uiDelegate = self
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.title = "X"
        window.tabbingMode = .disallowed
        // Beside Sweeter in full screen too, as the compose window is.
        window.collectionBehavior = [.fullScreenAuxiliary]
        window.contentView = web
        window.delegate = self
        window.minSize = NSSize(width: 420, height: 400)
        bar(back, "chevron.left", "Back", #selector(goBack), .leading)
        bar(NSButton(), "safari", "Open in Browser", #selector(openInBrowser), .trailing)
        back.isEnabled = false
        watches = [
            web.observe(\.canGoBack) { [weak self] _, _ in
                DispatchQueue.main.async { if let self { self.back.isEnabled = self.web.canGoBack } }
            },
            web.observe(\.title) { [weak self] _, _ in
                DispatchQueue.main.async { self?.showTitle() }
            },
        ]
        let name = account.frameName("SweeterXPage")
        if !window.setFrameUsingName(name) { window.center() }
        window.setFrameAutosaveName(name)
    }

    private func bar(_ button: NSButton, _ symbol: String, _ title: String, _ action: Selector, _ side: NSLayoutConstraint.Attribute) {
        button.image = NSImage(systemSymbolName: symbol, accessibilityDescription: title)
        button.isBordered = false
        button.toolTip = title
        button.target = self
        button.action = action
        button.frame = NSRect(x: 0, y: 0, width: 36, height: 22)
        let accessory = NSTitlebarAccessoryViewController()
        accessory.view = button
        accessory.layoutAttribute = side
        window.addTitlebarAccessoryViewController(accessory)
    }

    /// “(3) Messages / X” is “Messages”.
    private func showTitle() {
        var t = web.title ?? ""
        if let r = t.range(of: #"^\(\d+\+?\) "#, options: .regularExpression) { t.removeSubrange(r) }
        if t.hasSuffix(" / X") { t.removeLast(4) }
        window.title = t.isEmpty ? "X" : t
    }

    @objc private func goBack() { web.goBack() }

    @objc private func openInBrowser() {
        guard let url = web.url, Self.isXPage(url) else { return }
        LinkOpener.open(url)
    }

    func windowWillClose(_ notification: Notification) {
        watches = []
        web.pauseAllMediaPlayback()
        web.stopLoading()
        web.setMicrophoneCaptureState(.none)
        web.navigationDelegate = nil
        web.uiDelegate = nil
        window.contentView = nil
        if Self.open[account.id] === self { Self.open[account.id] = nil }
    }

    /// x.com stays here; any other page opens in the browser.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        if navigationAction.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        if let scheme = url.scheme, ["about", "blob", "data"].contains(scheme) { return decisionHandler(.allow) }
        if Self.isXPage(url) { return decisionHandler(.allow) }
        outside(url)
        decisionHandler(.cancel)
    }

    /// target=_blank and window.open: an x.com page here, others outside.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if Self.isXPage(url) { webView.load(URLRequest(url: url)) } else { outside(url) }
        return nil
    }

    private func outside(_ url: URL) {
        guard ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return }
        Log.write("opened in browser: \(url.host ?? "?")")
        LinkOpener.open(url)
    }

    /// A photo for a message, or for the profile.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    /// The microphone, for a voice note in a chat, a Space, or Grok: X's own
    /// page only, and WebKit asks each time the page starts to use it. Never
    /// the camera.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        let x = origin.protocol == "https" && ViewController.isX(origin.host.lowercased())
        decisionHandler(x && frame.isMainFrame && type == .microphone ? .prompt : .deny)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}
