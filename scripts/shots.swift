// The two pictures of Sweeter the public sees, taken from the Sweeter that is
// running: its window as Sweeter draws it, and the same window a moment later
// as X Pro draws it. Run by scripts/shots.sh; see there.
//
//   swift scripts/shots.swift <desktop.png> <out folder> [account]
//
// Nothing comes to the front: the window is read by its number, wherever it
// is. For about ten seconds that window shows X Pro (View ▸ Show X Pro), so it
// first waits until the keyboard and mouse are still, and always puts Sweeter
// back. Needs Screen Recording and Accessibility for the terminal it runs in.
import AppKit
import ApplicationServices

let W = 3024, H = 1964 // a MacBook Pro 14's screen
let TOP = 66 // the menu bar, in pixels
let SIZE = CGSize(width: 1512, height: 894) // the window, in points

func fail(_ s: String) -> Never {
    FileHandle.standardError.write(Data((s + "\n").utf8))
    exit(1)
}
setvbuf(stdout, nil, _IOLBF, 0)
let args = CommandLine.arguments
guard args.count >= 3 else { fail("usage: swift scripts/shots.swift <desktop.png> <out folder> [account]") }
let desktop = args[1], out = args[2]
let account = args.count > 3 ? args[3] : ""

guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "fun.starl3xx.Sweeter").first else { fail("Sweeter is not open.") }
guard CGPreflightScreenCaptureAccess() else { fail("Allow Screen Recording for this terminal (System Settings ▸ Privacy & Security).") }
guard AXIsProcessTrusted() else { fail("Allow Accessibility for this terminal (System Settings ▸ Privacy & Security).") }

// The deck window: "Sweeter", or "Sweeter – @name" with two accounts.
struct Deck { let id: Int, title: String, size: CGSize }
let decks: [Deck] = (CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap { w in
    guard w[kCGWindowOwnerPID as String] as? Int32 == app.processIdentifier, w[kCGWindowLayer as String] as? Int == 0,
          let title = w[kCGWindowName as String] as? String, title == "Sweeter" || title.hasPrefix("Sweeter – @"),
          let id = w[kCGWindowNumber as String] as? Int, let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b) else { return nil }
    return Deck(id: id, title: title, size: r.size)
}
let mine = account.isEmpty ? decks : decks.filter { $0.title == "Sweeter – @" + account }
guard mine.count == 1, let deck = mine.first else {
    fail(decks.isEmpty ? "Sweeter has no window open." : "Which window? Name its account: " + decks.map(\.title).joined(separator: ", "))
}
guard deck.size == SIZE else { fail("Make the window \(Int(SIZE.width)) × \(Int(SIZE.height)) points first; it is \(Int(deck.size.width)) × \(Int(deck.size.height)).") }

func capture() -> CGImage {
    let file = NSTemporaryDirectory() + "sweeter-shot-\(getpid()).png"
    defer { try? FileManager.default.removeItem(atPath: file) }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", "-o", "-l", String(deck.id), file]
    try? p.run()
    p.waitUntilExit()
    // Read whole: the file is gone before the picture is first drawn.
    guard let data = try? Data(contentsOf: URL(fileURLWithPath: file)), let src = CGImageSourceCreateWithData(data as CFData, nil), let image = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fail("The window could not be captured.") }
    guard image.width == W, image.height == Int(SIZE.height) * 2 else { fail("The window is not on a Retina screen (\(image.width) × \(image.height)).") }
    return image
}

let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!
func canvas(_ w: Int, _ h: Int) -> CGContext {
    CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
}
// How different two captures are, 0 to 1, on a small copy.
func difference(_ a: CGImage, _ b: CGImage) -> Double {
    func small(_ i: CGImage) -> [UInt8] {
        let c = canvas(252, 149)
        c.interpolationQuality = .medium
        c.draw(i, in: CGRect(x: 0, y: 0, width: 252, height: 149))
        return Array(UnsafeBufferPointer(start: c.data!.assumingMemoryBound(to: UInt8.self), count: 252 * 149 * 4))
    }
    let (x, y) = (small(a), small(b))
    return zip(x, y).reduce(0.0) { $0 + Double(abs(Int($1.0) - Int($1.1))) } / Double(x.count) / 255
}

// The foot of Sweeter's sidebar (New Post, Settings, the X Pro button). It
// looks the same whatever the columns load meanwhile, and X Pro has no such
// thing, so it tells which of the two a capture shows.
func foot(_ i: CGImage) -> CGImage { i.cropping(to: CGRect(x: 8, y: 1480, width: 136, height: 280))! }

// View ▸ Show X Pro, pressed in the menu itself: that works for an app in the
// background, and does not bring it forward.
func children(_ e: AXUIElement) -> [AXUIElement] {
    var v: CFTypeRef?
    AXUIElementCopyAttributeValue(e, kAXChildrenAttribute as CFString, &v)
    return v as? [AXUIElement] ?? []
}
func title(_ e: AXUIElement) -> String {
    var v: CFTypeRef?
    AXUIElementCopyAttributeValue(e, kAXTitleAttribute as CFString, &v)
    return v as? String ?? ""
}
let axApp = AXUIElementCreateApplication(app.processIdentifier)
var barRef: CFTypeRef?
AXUIElementCopyAttributeValue(axApp, kAXMenuBarAttribute as CFString, &barRef)
guard let bar = barRef, let view = children(bar as! AXUIElement).first(where: { title($0) == "View" }),
      let item = children(view).flatMap(children).first(where: { title($0) == "Show X Pro" }) else { fail("Sweeter’s View menu has no Show X Pro.") }
// The menus act on the account whose window was used last, and only that window
// has its buttons in color.
func inUse() -> Bool {
    var w: CFTypeRef?
    AXUIElementCopyAttributeValue(axApp, kAXMainWindowAttribute as CFString, &w)
    return w.map { title($0 as! AXUIElement) == deck.title } ?? false
}
func toggle() { AXUIElementPerformAction(item, kAXPressAction as CFString) }

func idle() -> Double {
    CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!)
}
var waited = 0.0
while idle() < 20 {
    if waited == 0 { print("Waiting until the keyboard and mouse are still for 20 seconds…") }
    if waited > 1500 { fail("The Mac stayed busy. Try again later.") }
    Thread.sleep(forTimeInterval: 2)
    waited += 2
}

guard inUse() else { fail("Click the window “\(deck.title)” once, so that Sweeter’s menus act on it, then run this again.") }
let after = capture()
var before = after
let when = Date()
for s in [SIGINT, SIGTERM, SIGHUP, SIGALRM] { signal(s, SIG_IGN) } // until Sweeter is back
toggle()
// Whatever happens from here, Sweeter comes back.
func back(_ why: String?) {
    toggle()
    var home = false
    for _ in 0..<5 where !home {
        Thread.sleep(forTimeInterval: 1)
        let now = foot(capture())
        home = difference(now, foot(after)) < difference(now, foot(before))
    }
    if !home { fail((why.map { $0 + " " } ?? "") + "Check Sweeter’s window: press ⌥X if it shows X Pro.") }
    if let why { fail(why) }
}
Thread.sleep(forTimeInterval: 3)
before = capture()
if difference(foot(before), foot(after)) < 0.03 { back("X Pro did not show.") }
var still = false
for _ in 0..<6 where !still {
    Thread.sleep(forTimeInterval: 1.2)
    let next = capture()
    still = difference(before, next) < 0.004
    before = next
}
back(still ? nil : "X Pro did not hold still (a video may be playing).")

// Each on the same desktop, in sRGB, with the time it was taken in the menu
// bar (the desktop picture's own clock is taken out).
guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: desktop) as CFURL, nil), let desk = CGImageSourceCreateImageAtIndex(src, 0, nil), desk.width == W, desk.height == H else { fail("\(desktop) is not \(W) × \(H).") }
let clock = DateFormatter()
clock.locale = Locale(identifier: "en_US")
clock.dateFormat = "EEE MMM d  h:mm a"
for (name, shot) in [("before", before), ("after", after)] {
    let c = canvas(W, H)
    c.draw(desk, in: CGRect(x: 0, y: 0, width: W, height: H))
    c.draw(shot, in: CGRect(x: 0, y: H - TOP - shot.height, width: shot.width, height: shot.height))
    // The menu bar is Sweeter's, so the window is the one in front: its three
    // buttons in color, not gray as they are behind another app.
    for (x, color) in [(32, 0xFF5F57), (78, 0xFEBC2E), (124, 0x28C840)] {
        let part = { (n: Int) in CGFloat((color >> n) & 255) / 255 }
        let box = CGRect(x: x - 14, y: H - TOP - 46, width: 28, height: 28)
        c.setFillColor(CGColor(colorSpace: sRGB, components: [part(16), part(8), part(0), 1])!)
        c.fillEllipse(in: box)
        c.setStrokeColor(CGColor(colorSpace: sRGB, components: [0, 0, 0, 0.12])!)
        c.strokeEllipse(in: box.insetBy(dx: 0.5, dy: 0.5))
    }
    NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
    let text = NSAttributedString(string: clock.string(from: when), attributes: [.font: NSFont.systemFont(ofSize: 26, weight: .regular), .foregroundColor: NSColor(white: 1, alpha: 0.95)])
    text.draw(at: NSPoint(x: 2984 - text.size().width, y: CGFloat(H) - 48))
    let url = URL(fileURLWithPath: out).appendingPathComponent(name + ".png")
    guard let to = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { fail("Can’t write \(url.path).") }
    CGImageDestinationAddImage(to, c.makeImage()!, nil)
    guard CGImageDestinationFinalize(to) else { fail("Can’t write \(url.path).") }
    print(url.path)
}
// The version in the picture, for the record (scripts/shots.sh use).
let version = app.bundleURL.flatMap { Bundle(url: $0) }?.infoDictionary?["CFBundleShortVersionString"] as? String
guard let version else { fail("Sweeter does not say which version it is.") }
do { try (version + "\n").write(toFile: out + "/version", atomically: true, encoding: .utf8) } catch { fail("Can’t write \(out)/version.") }
