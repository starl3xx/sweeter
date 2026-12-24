// Draws the pages of Settings for the README and the website, from the app's
// own code: the rows come from extension/src/ui/app.js in a page of its own,
// and SettingsWindow.swift draws them. scripts/settings-shots.sh compiles the
// two together and runs this:
//
//   settings-shots <the page's scripts, joined> <folder for the PNGs>
//
// Nothing shows on a screen and nothing comes to the front: the windows are
// far outside every display, and each draws itself into a picture. No account,
// no settings of this Mac, and no network: X Pro is never opened.
import Cocoa
import SwiftUI
import WebKit

// What the pictures show: Sweeter as it comes, but for these.
let SHOWN = #"{"theme":"sweeter","skin":"system","fontSize":13,"fit":"equal","mediaSize":50,"autoplayGifs":true,"gifsV2":true,"obscureSensitive":false}"#

// The little of the rest of the app that SettingsWindow.swift names.
final class Account { static let first = Account(); let name = ""; let isFirst = true }
enum Accounts { static let second: Account? = nil }
enum LinkOpener { static let browsers: [(id: String, name: String)] = [("com.apple.Safari", "Safari")] }
final class ViewController: NSViewController {
    let account = Account()
    func prefs(_ op: String, _ arg: Any?, done: @escaping (Any?) -> Void) { done(nil) }
    func showWindow() {}
}

// Switches, sliders, and buttons in the colors of the window in use, though
// the app never becomes the active one.
final class ActiveWindow: NSWindow {
    override var isKeyWindow: Bool { true }
    override var isMainWindow: Bool { true }
    @objc var hasKeyAppearance: Bool { true }
    @objc var hasMainAppearance: Bool { true }
    @objc func _hasActiveAppearance() -> Bool { true }
    @objc func _hasActiveControls() -> Bool { true }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

func fail(_ why: String) -> Never {
    FileHandle.standardError.write(Data(("error: " + why + "\n").utf8))
    exit(1)
}

final class Page: NSObject, WKNavigationDelegate {
    let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1200, height: 800))
    let scripts: String
    let done: (String) -> Void
    init(scripts: String, done: @escaping (String) -> Void) {
        self.scripts = scripts
        self.done = done
        super.init()
        view.navigationDelegate = self
        view.loadHTMLString("<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:\"><body></body>", baseURL: nil)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let js = scripts + """
        ;(() => {
          const ui = Sweeter.ui.mount({ store: Sweeter.createStore({}), xpro: Sweeter.xpro, settings: \(SHOWN), mutes: [], save() {}, version: '',
            native: { counts() {}, notify() {}, log() {}, asset: () => Promise.resolve(null) } });
          const text = ui.prefs('snapshot');
          return typeof text === 'string' ? text : JSON.stringify(text);
        })()
        """
        view.evaluateJavaScript(js, in: nil, in: .world(name: "Sweeter")) { result in
            switch result {
            case .success(let text as String): self.done(text)
            case .success: fail("the page has no settings to show")
            case .failure(let error): fail("the page: \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error)")
            }
        }
    }
}

func draw(_ json: String, into folder: String) {
    // A name this program does not know would leave the picture as before.
    let shown = (try? JSONSerialization.jsonObject(with: Data(SHOWN.utf8)) as? [String: Any]) ?? [:]
    let values = ((try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])?["values"] as? [String: Any]) ?? [:]
    for (key, want) in shown where key != "gifsV2" && (values[key] as? NSObject) != (want as? NSObject) { fail("Settings has no “\(key)”, or not that value") }
    let model = SettingsModel()
    model.apply(json: json)
    guard model.snap != nil else { fail("SettingsWindow.swift cannot read the settings") }
    let windows = SettingsPane.height.keys.sorted().enumerated().map { i, pane in
        let frame = NSRect(x: -30000 + i * 800, y: -30000, width: 600, height: Int(SettingsPane.height[pane]!))
        let window = ActiveWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.ignoresMouseEvents = true
        window.contentView = NSHostingView(rootView: SettingsPane(pane: pane, model: model).background(Color(nsColor: .windowBackgroundColor)))
        window.setFrame(frame, display: true)
        window.orderBack(nil)
        return (pane, window)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
        for (pane, window) in windows {
            guard let view = window.contentView,
                  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(view.bounds.width) * 2, pixelsHigh: Int(view.bounds.height) * 2, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .calibratedRGB, bytesPerRow: 0, bitsPerPixel: 0)?.retagging(with: .sRGB)
            else { fail("no picture of " + pane) }
            rep.size = view.bounds.size
            view.cacheDisplay(in: view.bounds, to: rep)
            guard let png = rep.representation(using: .png, properties: [:]) else { fail("no picture of " + pane) }
            do { try png.write(to: URL(fileURLWithPath: folder).appendingPathComponent(pane + ".png")) } catch { fail(error.localizedDescription) }
        }
        exit(0)
    }
}

@main
enum Shots {
    static func main() {
        let args = CommandLine.arguments
        guard args.count == 3, let scripts = try? String(contentsOfFile: args[1], encoding: .utf8) else { fail("usage: settings-shots <scripts> <folder>") }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        app.appearance = NSAppearance(named: .aqua)
        let page = Page(scripts: scripts) { draw($0, into: args[2]) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) { fail("no picture after a minute") }
        withExtendedLifetime(page) { app.run() }
    }
}
