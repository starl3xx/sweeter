//
//  ComposeLook.swift
//  Sweeter
//
//  Sweeter's own look inside the Mac compose window: the window and its
//  toolbar stay the Mac's, and what sits in the box takes the theme's
//  colors (in Sweeter's theme, the icon's sky and the bird's pink) and
//  rounder shapes: pills, chips, lettered circles and a counter ring.
//

import Cocoa

/// The theme as the page shows it (app.js macLook): Light or Dark, and
/// its colors as CSS computes them (rgb(), rgba() or color(srgb …)).
struct ComposeTheme: Decodable, Equatable {
    let dark: Bool
    let bg: String
    let bar: String
    let t1: String
    let t3: String
    let line: String
    let accent: String
    let solid: String
    let onAccent: String
}

/// The window's colors: the theme's own once the page sends it (its
/// background, text and lines, its accent for the soft pills and its solid
/// accent for Post and the chosen chips), and Sweeter's sky and pink until
/// then. Each is read when it is drawn, so a new theme needs only a redraw.
enum SweeterColor {
    struct Resolved {
        let dark: Bool
        let bg, bar, t1, t3, line, accent, solid, onAccent: NSColor

        init?(_ t: ComposeTheme) {
            guard let bg = SweeterColor.css(t.bg), let bar = SweeterColor.css(t.bar), let t1 = SweeterColor.css(t.t1), let t3 = SweeterColor.css(t.t3),
                  let line = SweeterColor.css(t.line), let accent = SweeterColor.css(t.accent), let solid = SweeterColor.css(t.solid), let onAccent = SweeterColor.css(t.onAccent) else { return nil }
            dark = t.dark
            self.bg = bg
            self.bar = bar
            self.t1 = t1
            self.t3 = t3
            self.line = line
            self.accent = accent
            self.solid = solid
            self.onAccent = onAccent
        }
    }

    /// The page's theme; nil until it sends one.
    static var theme: Resolved?
    /// The compose window whose theme it is.
    static weak var shownBy: ComposeWindowController?

    /// A CSS color as WebKit computes it.
    static func css(_ value: String) -> NSColor? {
        let s = value.trimmingCharacters(in: .whitespaces).lowercased()
        guard let open = s.firstIndex(of: "("), s.hasSuffix(")") else { return nil }
        let fn = String(s[..<open])
        let inner = s[s.index(after: open) ..< s.index(before: s.endIndex)]
        let parts = inner.replacingOccurrences(of: ",", with: " ").replacingOccurrences(of: "/", with: " ").split(separator: " ").map(String.init)
        if fn == "rgb" || fn == "rgba" {
            let n = parts.compactMap(Double.init)
            guard n.count >= 3 else { return nil }
            return NSColor(srgbRed: n[0] / 255, green: n[1] / 255, blue: n[2] / 255, alpha: n.count > 3 ? n[3] : 1)
        }
        if fn == "color", parts.first == "srgb" {
            let n = parts.dropFirst().compactMap(Double.init)
            guard n.count >= 3 else { return nil }
            return NSColor(srgbRed: n[0], green: n[1], blue: n[2], alpha: n.count > 3 ? n[3] : 1)
        }
        return nil
    }

    private static func hex(_ v: UInt32, _ alpha: CGFloat = 1) -> NSColor {
        NSColor(srgbRed: CGFloat(v >> 16 & 0xFF) / 255, green: CGFloat(v >> 8 & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: alpha)
    }

    /// The theme's color, or Sweeter's own for light and dark.
    private static func pick(_ themed: @escaping (Resolved) -> NSColor, _ light: NSColor, _ dark: NSColor) -> NSColor {
        NSColor(name: nil) { a in
            if let t = theme { return themed(t) }
            return a.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light
        }
    }

    /// A color moved toward the text color, so it reads on a soft tint.
    private static func toward(_ c: NSColor, _ f: CGFloat, _ t: Resolved) -> NSColor {
        (c.usingColorSpace(.sRGB) ?? c).blended(withFraction: f, of: t.t1.usingColorSpace(.sRGB) ?? t.t1) ?? c
    }

    /// The box, the text in it, quieter text, and hairlines.
    static let paper: NSColor = pick({ $0.bg }, hex(0xFF_FFFF), hex(0x1E_1E1E))
    static let text: NSColor = pick({ $0.t1 }, hex(0x00_0000), hex(0xFF_FFFF))
    static let secondary: NSColor = pick({ $0.t3 }, hex(0x6E_6E73), hex(0x98_989D))
    static let line: NSColor = pick({ $0.line }, NSColor.black.withAlphaComponent(0.14), NSColor.white.withAlphaComponent(0.16))
    /// A card on the paper (a quoted post): the text color, faintly.
    static let card: NSColor = pick({ $0.t1.withAlphaComponent($0.dark ? 0.05 : 0.035) }, NSColor.black.withAlphaComponent(0.035), NSColor.white.withAlphaComponent(0.05))
    static let link: NSColor = pick({ $0.accent }, hex(0x0A_66D8), hex(0x4D_A3FF))
    /// The solid accent (the bird's pink in Sweeter's theme): Post and a
    /// chosen chip, the text on it, the ring.
    static let pinkFill: NSColor = pick({ $0.solid }, hex(0xC2_3A72), hex(0xD1_4A82))
    static let onPink: NSColor = pick({ $0.onAccent }, .white, .white)
    static let pink: NSColor = pick({ $0.solid }, hex(0xEE_5A8E), hex(0xEE_5A8E))
    /// A soft pill in the solid accent: its text and background.
    static let pinkText: NSColor = pick({ toward($0.solid, 0.3, $0) }, hex(0xB8_336A), hex(0xFF_8FB5))
    static let pinkTint: NSColor = pick({ $0.solid.withAlphaComponent($0.dark ? 0.22 : 0.12) }, hex(0xEE_5A8E, 0.12), hex(0xEE_5A8E, 0.22))
    /// A soft pill in the accent (the icon's sky in Sweeter's theme).
    static let skyTint: NSColor = pick({ $0.accent.withAlphaComponent($0.dark ? 0.20 : 0.16) }, hex(0x7E_C0FA, 0.22), hex(0x7E_C0FA, 0.20))
    static let skyText: NSColor = pick({ toward($0.accent, 0.3, $0) }, hex(0x24_5C8F), hex(0x9F_D0FB))
    /// A lettered circle's colors.
    static let discSky: NSColor = pick({ $0.accent.withAlphaComponent($0.dark ? 0.28 : 0.20) }, hex(0xD6_EBFE), hex(0x7E_C0FA, 0.28))
    static let discSkyText: NSColor = pick({ toward($0.accent, 0.45, $0) }, hex(0x1F_4F7A), hex(0xCF_E7FD))
    static let discPink: NSColor = pick({ $0.solid.withAlphaComponent($0.dark ? 0.28 : 0.16) }, hex(0xFD_E0EA), hex(0xEE_5A8E, 0.28))
    static let discPinkText: NSColor = pick({ toward($0.solid, 0.45, $0) }, hex(0x8A_1F4B), hex(0xFF_D0E0))
}

/// A tool's icon: an SF Symbol, one of Sweeter's own drawings
/// (Assets.xcassets/Compose, made from the page's icons.js by
/// scripts/compose-icons.mjs), or a letter in the Mac's serif face.
enum ComposeIcon {
    case symbol(String)
    case drawing(String)
    case letter(String, italic: Bool)
}

/// An icon in one color. An SF Symbol's shape is drawn as in Light mode:
/// with a palette color, Dark mode filled face.smiling's face, so the bar's
/// Emoji tool was a solid disc.
enum ComposeSymbol {
    static func image(_ name: String, size: CGFloat, weight: NSFont.Weight, color: NSColor) -> NSImage? {
        NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(.init(pointSize: size, weight: weight)).map { tinted($0, color) }
    }

    /// `size` is an SF Symbol's; a drawing and a letter have their own.
    static func image(_ icon: ComposeIcon, size: CGFloat, color: NSColor) -> NSImage? {
        switch icon {
        case .symbol(let name): return image(name, size: size, weight: .medium, color: color)
        case .drawing(let name): return NSImage(named: "compose-" + name).map { tinted($0, color) }
        case .letter(let c, let italic): return tinted(letter(c, italic: italic), color)
        }
    }

    /// A capital in the middle of a 20-point box, by its own outline.
    private static func letter(_ c: String, italic: Bool) -> NSImage {
        let plain = NSFont.systemFont(ofSize: 17, weight: italic ? .semibold : .bold).fontDescriptor
        var face = plain.withDesign(.serif) ?? plain
        if italic { face = face.withSymbolicTraits(face.symbolicTraits.union(.italic)) }
        let font = NSFont(descriptor: face, size: 17) ?? .boldSystemFont(ofSize: 17)
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: c, attributes: [.font: font]))
        let ink = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
        return NSImage(size: NSSize(width: 20, height: 20), flipped: false) { r in
            guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
            ctx.textPosition = CGPoint(x: r.midX - ink.midX, y: r.midY - ink.midY)
            CTLineDraw(line, ctx)
            return true
        }
    }

    private static func tinted(_ img: NSImage, _ color: NSColor) -> NSImage {
        // Resolved now, in the drawing's appearance: the image draws later.
        let cg = color.cgColor
        let solid = cg.copy(alpha: 1) ?? cg
        return NSImage(size: img.size, flipped: false) { r in
            guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
            ctx.setAlpha(cg.alpha)
            ctx.beginTransparencyLayer(auxiliaryInfo: nil)
            NSAppearance(named: .aqua)?.performAsCurrentDrawingAppearance { img.draw(in: r) }
            ctx.setFillColor(solid)
            ctx.setBlendMode(.sourceAtop)
            ctx.fill(r)
            ctx.endTransparencyLayer()
            return true
        }
    }
}

/// A view whose content starts at the top (a scroll view's page).
final class ComposeFlippedView: NSView {
    override var isFlipped: Bool { true }
}

/// A rounded card around what it holds (the quoted post, a link's card),
/// as tall as that plus its margins. An NSBox can't be: it sizes its
/// content view, never the other way round, so a box that holds its height
/// shrank to nothing and its text spilled over the label above it. The
/// content holds its own height too (a stack view hugs loosely, so the card
/// took a tall window's spare room); filled, it is a soft tint on the paper.
final class ComposeOutline: NSView {
    var filled = false {
        didSet { needsDisplay = true }
    }
    var radius: CGFloat = 8 {
        didSet { needsDisplay = true }
    }

    func hold(_ content: NSView, margins: NSSize) {
        content.translatesAutoresizingMaskIntoConstraints = false
        addSubview(content)
        // Every stack in the card holds its height, the ones inside it too
        // (a quote's name row): any one left at the default (250) takes
        // the room when the window is taller than what it holds, and the
        // card grows with it, the row's names floating in the middle.
        func hug(_ v: NSView) {
            if let stack = v as? NSStackView {
                stack.setHuggingPriority(NSLayoutConstraint.Priority(506), for: .vertical)
                stack.arrangedSubviews.forEach(hug)
            }
        }
        hug(content)
        content.setContentHuggingPriority(NSLayoutConstraint.Priority(506), for: .vertical)
        NSLayoutConstraint.activate([
            content.leadingAnchor.constraint(equalTo: leadingAnchor, constant: margins.width),
            content.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -margins.width),
            content.topAnchor.constraint(equalTo: topAnchor, constant: margins.height),
            content.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -margins.height),
        ])
    }

    override func draw(_ dirtyRect: NSRect) {
        let path = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: radius, yRadius: radius)
        if filled {
            SweeterColor.card.setFill()
            path.fill()
        }
        path.lineWidth = 1
        (filled ? SweeterColor.line : NSColor.separatorColor).setStroke()
        path.stroke()
    }
}

/// A small round picture (a quoted post's author), or its letter.
final class ComposeMiniAvatar: NSView {
    private let picture = CALayer()
    private let letter = NSTextField(labelWithString: "")
    /// An organization's picture: a rounded square.
    var square = false {
        didSet { needsLayout = true }
    }

    init(size: CGFloat) {
        super.init(frame: NSRect(x: 0, y: 0, width: size, height: size))
        wantsLayer = true
        picture.contentsGravity = .resizeAspectFill
        picture.masksToBounds = true
        layer?.addSublayer(picture)
        letter.font = .systemFont(ofSize: size * 0.5, weight: .semibold)
        letter.alignment = .center
        letter.translatesAutoresizingMaskIntoConstraints = false
        addSubview(letter)
        translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: size),
            heightAnchor.constraint(equalToConstant: size),
            letter.centerXAnchor.constraint(equalTo: centerXAnchor),
            letter.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
        setAccessibilityElement(false)
    }

    required init?(coder: NSCoder) { nil }

    /// A data: URL of the picture, or "" for the handle's letter.
    func show(dataURL: String, handle: String) {
        letter.stringValue = String(handle.drop { $0 == "@" }.prefix(1)).uppercased()
        var image: NSImage?
        if let comma = dataURL.firstIndex(of: ","), dataURL.hasPrefix("data:image/"), let data = Data(base64Encoded: String(dataURL[dataURL.index(after: comma)...])) {
            image = NSImage(data: data)
        }
        picture.contents = image?.layerContents(forContentsScale: window?.backingScaleFactor ?? 2)
        letter.isHidden = image != nil
        needsLayout = true
    }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        let r = bounds.width * (square ? 0.2 : 0.5)
        picture.frame = bounds
        picture.cornerRadius = r
        layer?.cornerRadius = r
        CATransaction.commit()
    }

    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        layer?.backgroundColor = SweeterColor.discSky.cgColor
        letter.textColor = SweeterColor.discSkyText
    }
}

/// A picture that fills its frame, cropped to it, with rounded corners (a
/// link's big card).
final class ComposeFillImage: NSView {
    var image: NSImage? {
        didSet { layer?.contents = image?.layerContents(forContentsScale: window?.backingScaleFactor ?? 2) }
    }

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.contentsGravity = .resizeAspectFill
        layer?.masksToBounds = true
        layer?.cornerRadius = 12
        translatesAutoresizingMaskIntoConstraints = false
    }

    required init?(coder: NSCoder) { nil }

    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        layer?.backgroundColor = SweeterColor.card.cgColor
        layer?.borderColor = SweeterColor.line.cgColor
        layer?.borderWidth = 1
    }
}

/// The box's own background: the theme's, as a sheet of paper in the
/// window.
final class ComposeBackdrop: NSView {
    /// ⌘S anywhere in the window.
    var onSave: (() -> Void)?

    override var wantsUpdateLayer: Bool { true }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command, event.charactersIgnoringModifiers?.lowercased() == "s", let onSave {
            onSave()
            return true
        }
        return super.performKeyEquivalent(with: event)
    }

    override func updateLayer() {
        layer?.backgroundColor = SweeterColor.paper.cgColor
    }
}

/// A capsule button: a pill (who can reply, a send time), a chip (a poll
/// length), or a small dark tag (ALT).
final class ComposePill: NSButton {
    enum Tone {
        case sky, pink, chip, chipOn, danger, dark
    }

    var tone: Tone = .chip {
        didSet { needsDisplay = true }
    }

    /// An SF Symbol before the title, and one after it (a chevron).
    var symbol: String? {
        didSet { invalidateIntrinsicContentSize(); needsDisplay = true }
    }

    var trailingSymbol: String? {
        didSet { invalidateIntrinsicContentSize(); needsDisplay = true }
    }

    var pillHeight: CGFloat = 26 {
        didSet { invalidateIntrinsicContentSize() }
    }

    var pillFont = NSFont.systemFont(ofSize: 12, weight: .medium) {
        didSet { invalidateIntrinsicContentSize(); needsDisplay = true }
    }

    override var title: String {
        didSet { invalidateIntrinsicContentSize(); needsDisplay = true }
    }

    convenience init(_ title: String, tone: Tone, symbol: String? = nil, target: AnyObject? = nil, action: Selector? = nil) {
        self.init(frame: .zero)
        isBordered = false
        setButtonType(.momentaryPushIn)
        self.title = title
        self.tone = tone
        self.symbol = symbol
        self.target = target
        self.action = action
        translatesAutoresizingMaskIntoConstraints = false
        setContentHuggingPriority(.required, for: .horizontal)
        // Never taller than its capsule: a button hugs its height loosely (below
        // the window keeping its size, 500), so a fit stretched the reply pill
        // into an oval instead of shrinking the compose window.
        setContentHuggingPriority(.required, for: .vertical)
    }

    private var gap: CGFloat { 5 }
    private var symbolSide: CGFloat { (pillFont.pointSize - 1).rounded() }

    private func titleSize() -> NSSize {
        title.isEmpty ? .zero : (title as NSString).size(withAttributes: [.font: pillFont])
    }

    private var innerWidth: CGFloat {
        var w = ceil(titleSize().width)
        if symbol != nil { w += symbolSide + (title.isEmpty ? 0 : gap) }
        if trailingSymbol != nil { w += symbolSide - 2 + gap }
        return w
    }

    override var intrinsicContentSize: NSSize {
        NSSize(width: innerWidth + pillHeight * 0.85, height: pillHeight)
    }

    private func colors() -> (bg: NSColor, fg: NSColor, line: NSColor?) {
        switch tone {
        case .sky: return (SweeterColor.skyTint, SweeterColor.skyText, nil)
        case .pink: return (SweeterColor.pinkTint, SweeterColor.pinkText, nil)
        case .chip: return (SweeterColor.paper, SweeterColor.text, SweeterColor.line)
        case .chipOn: return (SweeterColor.pinkFill, SweeterColor.onPink, nil)
        case .danger: return (NSColor.systemRed.withAlphaComponent(0.10), .systemRed, nil)
        case .dark: return (NSColor.black.withAlphaComponent(0.72), .white, nil)
        }
    }

    override func draw(_ dirtyRect: NSRect) {
        let (bg, fg, line) = colors()
        let r = bounds.insetBy(dx: 0.5, dy: 0.5)
        let path = NSBezierPath(roundedRect: r, xRadius: r.height / 2, yRadius: r.height / 2)
        var fill = bg
        if isHighlighted { fill = bg.blended(withFraction: 0.15, of: tone == .dark || tone == .chipOn ? .black : .labelColor) ?? bg }
        fill.setFill()
        path.fill()
        if let line {
            line.setStroke()
            path.lineWidth = 1
            path.stroke()
        }
        let alpha: CGFloat = isEnabled ? 1 : 0.45
        var x = (bounds.width - innerWidth) / 2
        let side = symbolSide
        func drawSymbol(_ name: String, side: CGFloat) {
            guard let img = ComposeSymbol.image(name, size: side, weight: .semibold, color: fg.withAlphaComponent(alpha)) else { return }
            let s = img.size
            let rect = NSRect(x: x, y: (bounds.height - s.height) / 2, width: s.width, height: s.height)
            img.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
            x += s.width
        }
        if let symbol {
            drawSymbol(symbol, side: side * 0.85)
            x = max(x, (bounds.width - innerWidth) / 2 + side)
            if !title.isEmpty { x += gap }
        }
        if !title.isEmpty {
            let attrs: [NSAttributedString.Key: Any] = [.font: pillFont, .foregroundColor: fg.withAlphaComponent(alpha)]
            let t = titleSize()
            (title as NSString).draw(at: NSPoint(x: x, y: (bounds.height - t.height) / 2), withAttributes: attrs)
            x += ceil(t.width)
        }
        if let trailingSymbol {
            x += gap
            drawSymbol(trailingSymbol, side: (side - 2) * 0.8)
        }
    }

    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        needsDisplay = true
    }

    // Keyboard focus rings the capsule.
    override var focusRingMaskBounds: NSRect { bounds }

    override func drawFocusRingMask() {
        let r = bounds.insetBy(dx: 0.5, dy: 0.5)
        NSBezierPath(roundedRect: r, xRadius: r.height / 2, yRadius: r.height / 2).fill()
    }
}

/// “Add another post” under the post: a dashed row where the thread
/// grows, in the theme's quiet text color, and its accent while pointed at.
final class ComposeAddRow: NSButton {
    private var hovering = false {
        didSet { needsDisplay = true }
    }

    convenience init(_ title: String) {
        self.init(frame: .zero)
        isBordered = false
        setButtonType(.momentaryPushIn)
        self.title = title
        translatesAutoresizingMaskIntoConstraints = false
        heightAnchor.constraint(equalToConstant: 36).isActive = true
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for t in trackingAreas { removeTrackingArea(t) }
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self))
    }

    override func mouseEntered(with event: NSEvent) { hovering = true }
    override func mouseExited(with event: NSEvent) { hovering = false }

    override func draw(_ dirtyRect: NSRect) {
        let lit = (hovering || isHighlighted) && isEnabled
        let r = bounds.insetBy(dx: 0.75, dy: 0.75)
        let path = NSBezierPath(roundedRect: r, xRadius: 12, yRadius: 12)
        if lit {
            SweeterColor.pinkTint.setFill()
            path.fill()
        }
        let color = lit ? SweeterColor.pinkText : SweeterColor.secondary
        path.lineWidth = 1.5
        path.setLineDash([5, 4], count: 2, phase: 0)
        (lit ? color : color.withAlphaComponent(0.45)).setStroke()
        path.stroke()
        let alpha: CGFloat = isEnabled ? 1 : 0.45
        var x: CGFloat = 14
        if let img = ComposeSymbol.image("plus", size: 12, weight: .semibold, color: color.withAlphaComponent(alpha)) {
            img.draw(in: NSRect(x: x, y: (bounds.height - img.size.height) / 2, width: img.size.width, height: img.size.height), from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
            x += img.size.width + 8
        }
        let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 13, weight: .medium), .foregroundColor: color.withAlphaComponent(alpha)]
        let t = (title as NSString).size(withAttributes: attrs)
        (title as NSString).draw(at: NSPoint(x: x, y: (bounds.height - t.height) / 2), withAttributes: attrs)
    }

    override var focusRingMaskBounds: NSRect { bounds }

    override func drawFocusRingMask() {
        NSBezierPath(roundedRect: bounds.insetBy(dx: 0.75, dy: 0.75), xRadius: 12, yRadius: 12).fill()
    }
}

/// The person's picture (the page sends a small copy; Sweeter never loads
/// X's images itself), or the first letter of the handle, in a white ring
/// with a soft shadow of the solid accent.
final class ComposeAvatar: NSView {
    private let picture = CALayer()
    private let letter = NSTextField(labelWithString: "")
    private var image: NSImage?

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.shadowOpacity = 1
        layer?.shadowRadius = 9
        layer?.shadowOffset = NSSize(width: 0, height: -3)
        picture.contentsGravity = .resizeAspectFill
        picture.masksToBounds = true
        layer?.addSublayer(picture)
        letter.font = .systemFont(ofSize: 18, weight: .semibold)
        letter.alignment = .center
        letter.translatesAutoresizingMaskIntoConstraints = false
        addSubview(letter)
        translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: 44),
            heightAnchor.constraint(equalToConstant: 44),
            letter.centerXAnchor.constraint(equalTo: centerXAnchor),
            letter.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
        setAccessibilityElement(false)
    }

    required init?(coder: NSCoder) { nil }

    /// A data: URL of the picture, or nothing (the letter shows).
    func show(dataURL: String?, handle: String) {
        letter.stringValue = String(handle.drop { $0 == "@" }.prefix(1)).uppercased()
        if let s = dataURL, let comma = s.firstIndex(of: ","), s.hasPrefix("data:image/"), let data = Data(base64Encoded: String(s[s.index(after: comma)...])), let img = NSImage(data: data) {
            image = img
        } else if dataURL != nil {
            image = nil
        }
        picture.contents = image?.layerContents(forContentsScale: window?.backingScaleFactor ?? 2)
        letter.isHidden = image != nil
        needsLayout = true
    }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        picture.frame = bounds.insetBy(dx: 2.5, dy: 2.5)
        picture.cornerRadius = picture.frame.width / 2
        layer?.cornerRadius = bounds.width / 2
        layer?.shadowPath = CGPath(ellipseIn: bounds, transform: nil)
        CATransaction.commit()
    }

    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        let dark = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        layer?.backgroundColor = SweeterColor.paper.cgColor
        layer?.shadowColor = SweeterColor.pink.withAlphaComponent(dark ? 0.35 : 0.28).cgColor
        picture.backgroundColor = SweeterColor.discSky.cgColor
        letter.textColor = SweeterColor.discSkyText
    }
}

/// A round tool in the floating bar: its symbol in the text color, a soft
/// circle while pointed at, and the solid accent's tint while on (a poll,
/// a send time).
final class ComposeDockButton: NSButton {
    var on = false {
        didSet { needsDisplay = true }
    }

    private var hovering = false {
        didSet { needsDisplay = true }
    }

    private var icon = ComposeIcon.symbol("")
    private var pointSize: CGFloat = 15

    convenience init(symbol: String, label: String, tip: String, side: CGFloat = 36) {
        self.init(icon: .symbol(symbol), label: label, tip: tip, side: side)
    }

    convenience init(icon: ComposeIcon, label: String, tip: String, side: CGFloat = 36) {
        self.init(frame: .zero)
        pointSize = max(8, (side * 0.42).rounded())
        isBordered = false
        setButtonType(.momentaryPushIn)
        title = ""
        self.icon = icon
        toolTip = tip
        setAccessibilityLabel(label)
        translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: side),
            heightAnchor.constraint(equalToConstant: side),
        ])
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for t in trackingAreas { removeTrackingArea(t) }
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self))
    }

    override func mouseEntered(with event: NSEvent) { hovering = true }
    override func mouseExited(with event: NSEvent) { hovering = false }

    override func draw(_ dirtyRect: NSRect) {
        let circle = NSBezierPath(ovalIn: bounds.insetBy(dx: 1, dy: 1))
        if on {
            SweeterColor.pinkTint.setFill()
            circle.fill()
        } else if (hovering || isHighlighted) && isEnabled {
            SweeterColor.text.withAlphaComponent(0.07).setFill()
            circle.fill()
        }
        // Idle tools at 72% of the text color, on ones in full; a third while disabled.
        let color = (on ? SweeterColor.pinkText : SweeterColor.text).withAlphaComponent((on ? 1 : 0.72) * (isEnabled ? 1 : 0.35))
        guard let img = ComposeSymbol.image(icon, size: pointSize, color: color) else { return }
        let r = NSRect(x: (bounds.width - img.size.width) / 2, y: (bounds.height - img.size.height) / 2, width: img.size.width, height: img.size.height)
        img.draw(in: r, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
    }

    override var focusRingMaskBounds: NSRect { bounds }

    override func drawFocusRingMask() {
        NSBezierPath(ovalIn: bounds.insetBy(dx: 1, dy: 1)).fill()
    }
}

/// A push button on the theme's solid accent (Post, Set): its title in
/// the color the theme puts on that accent (dark on Catppuccin's and
/// Dracula's light ones), dimmed while disabled.
final class ComposeAccentButton: NSButton {
    private var painting = false

    /// The post is on its way: a turning arc before the title. The button
    /// keeps its color and stays enabled (disabled, it would fade to gray),
    /// so a click does nothing here, and the window ignores ⌘Return itself.
    var working = false {
        didSet {
            guard working != oldValue else { return }
            image = working ? Self.room : nil
            imagePosition = working ? .imageLeading : .noImage
            arc.isHidden = !working
            arc.turning = working
            needsLayout = true
        }
    }
    private static let arcSide: CGFloat = 13
    /// Holds the arc's place, so the button lays out and centers both.
    private static let room = NSImage(size: NSSize(width: arcSide + 3, height: arcSide), flipped: false) { _ in true }
    private lazy var arc: ComposeArc = {
        let a = ComposeArc(frame: NSRect(x: 0, y: 0, width: Self.arcSide, height: Self.arcSide))
        a.isHidden = true
        addSubview(a)
        return a
    }()

    override func layout() {
        super.layout()
        guard working, let r = (cell as? NSButtonCell)?.imageRect(forBounds: bounds) else { return }
        arc.frame = backingAlignedRect(NSRect(x: r.minX, y: r.midY - Self.arcSide / 2, width: Self.arcSide, height: Self.arcSide), options: .alignAllEdgesNearest)
    }

    override func mouseDown(with event: NSEvent) {
        if !working { super.mouseDown(with: event) }
    }

    override var title: String {
        didSet { repaint() }
    }

    override var isEnabled: Bool {
        didSet { repaint() }
    }

    var dimmed = false {
        didSet { if dimmed != oldValue { repaint() } }
    }

    func repaint() {
        guard !painting else { return }
        painting = true
        defer { painting = false }
        bezelColor = dimmed ? .unemphasizedSelectedContentBackgroundColor : SweeterColor.pinkFill
        arc.needsDisplay = true
        let p = NSMutableParagraphStyle()
        p.alignment = .center
        p.lineBreakMode = .byTruncatingTail
        let fg = dimmed ? SweeterColor.secondary : SweeterColor.onPink.withAlphaComponent(isEnabled ? 1 : 0.55)
        attributedTitle = NSAttributedString(string: title, attributes: [
            .font: font ?? .systemFont(ofSize: NSFont.systemFontSize),
            .foregroundColor: fg,
            .paragraphStyle: p,
        ])
    }

    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        repaint()
    }
}

/// A turning arc on the accent, like the count's ring.
final class ComposeArc: NSView {
    private let track = CAShapeLayer()
    private let sweep = CAShapeLayer()

    var turning = false {
        didSet { turn() }
    }

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        for l in [track, sweep] {
            l.fillColor = nil
            l.lineWidth = 2
            l.lineCap = .round
            layer?.addSublayer(l)
        }
        sweep.strokeEnd = 0.3
        setAccessibilityElement(false)
    }

    required init?(coder: NSCoder) { nil }

    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        track.strokeColor = SweeterColor.onPink.withAlphaComponent(0.35).cgColor
        sweep.strokeColor = SweeterColor.onPink.cgColor
    }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        let r = CGRect(origin: .zero, size: bounds.size)
        for l in [track, sweep] {
            l.frame = r
            l.path = CGPath(ellipseIn: r.insetBy(dx: 1, dy: 1), transform: nil)
        }
        CATransaction.commit()
    }

    /// Clicks are the button's.
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    /// A window that closes or hides drops its animations.
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        turn()
    }

    private func turn() {
        sweep.removeAnimation(forKey: "turn")
        guard turning, window != nil else { return }
        let a = CABasicAnimation(keyPath: "transform.rotation.z")
        a.byValue = -2 * CGFloat.pi
        a.duration = 0.8
        a.repeatCount = .infinity
        a.isRemovedOnCompletion = false
        sweep.add(a, forKey: "turn")
    }
}

/// A small round label: a poll choice's letter, a thread post's number.
final class ComposeDisc: NSView {
    enum Tone { case sky, pink }

    private let label = NSTextField(labelWithString: "")
    private let tone: Tone

    init(_ text: String, tone: Tone, side: CGFloat = 24) {
        self.tone = tone
        super.init(frame: .zero)
        wantsLayer = true
        layer?.cornerRadius = side / 2
        label.stringValue = text
        label.font = .systemFont(ofSize: (side * 0.48).rounded(), weight: .bold)
        label.alignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: side),
            heightAnchor.constraint(equalToConstant: side),
            label.centerXAnchor.constraint(equalTo: centerXAnchor),
            label.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
        setAccessibilityElement(false)
    }

    required init?(coder: NSCoder) { nil }

    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        layer?.backgroundColor = (tone == .sky ? SweeterColor.discSky : SweeterColor.discPink).cgColor
        label.textColor = tone == .sky ? SweeterColor.discSkyText : SweeterColor.discPinkText
    }
}

/// A rounded row on the paper: a poll choice, or another post of a thread.
class ComposeCapsule: NSView {
    var radius: CGFloat = 18 {
        didSet { needsDisplay = true }
    }

    /// Its field is being edited: the hairline turns pink.
    var focused = false {
        didSet { needsDisplay = true }
    }

    /// How far it floats: its shadow's strength and size.
    var lift: (alpha: CGFloat, blur: CGFloat, drop: CGFloat) = (0.05, 3, 1) {
        didSet { needsDisplay = true }
    }

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.shadowOpacity = 1
    }

    required init?(coder: NSCoder) { nil }

    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        guard let layer else { return }
        layer.cornerRadius = radius
        layer.backgroundColor = SweeterColor.paper.cgColor
        layer.borderColor = (focused ? SweeterColor.pinkText : SweeterColor.line).cgColor
        layer.borderWidth = focused ? 1.5 : 1
        let dark = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        layer.shadowColor = NSColor(srgbRed: 0.12, green: 0.08, blue: 0.24, alpha: dark ? lift.alpha * 2.5 : lift.alpha).cgColor
        layer.shadowRadius = lift.blur
        layer.shadowOffset = NSSize(width: 0, height: -lift.drop)
    }
}

/// The floating compose dock capsule: Liquid Glass (`NSGlassEffectView`) on
/// macOS 26+ with a subtle theme tint, falling back to `ComposeCapsule` on
/// macOS 14–15.
final class ComposeDockView: NSView {
    let contentHost: NSView
    private var glassTintTarget: NSView?

    override init(frame: NSRect) {
        if #available(macOS 26.0, *) {
            let glass = NSGlassEffectView()
            glass.translatesAutoresizingMaskIntoConstraints = false
            glass.style = .regular
            glass.cornerRadius = 27
            let inner = NSView()
            inner.translatesAutoresizingMaskIntoConstraints = false
            glass.contentView = inner
            contentHost = inner
            glassTintTarget = glass
            super.init(frame: frame)
            wantsLayer = true
            addSubview(glass)
            NSLayoutConstraint.activate([
                glass.leadingAnchor.constraint(equalTo: leadingAnchor),
                glass.trailingAnchor.constraint(equalTo: trailingAnchor),
                glass.topAnchor.constraint(equalTo: topAnchor),
                glass.bottomAnchor.constraint(equalTo: bottomAnchor),
            ])
        } else {
            let capsule = ComposeCapsule()
            capsule.radius = 27
            capsule.lift = (0.14, 15, 6)
            capsule.translatesAutoresizingMaskIntoConstraints = false
            contentHost = capsule
            super.init(frame: frame)
            addSubview(capsule)
            NSLayoutConstraint.activate([
                capsule.leadingAnchor.constraint(equalTo: leadingAnchor),
                capsule.trailingAnchor.constraint(equalTo: trailingAnchor),
                capsule.topAnchor.constraint(equalTo: topAnchor),
                capsule.bottomAnchor.constraint(equalTo: bottomAnchor),
            ])
        }
    }

    required init?(coder: NSCoder) { nil }

    override var wantsUpdateLayer: Bool { glassTintTarget != nil }

    override func updateLayer() {
        if #available(macOS 26.0, *), let glass = glassTintTarget as? NSGlassEffectView {
            glass.tintColor = SweeterColor.paper.withAlphaComponent(0.18)
        }
    }
}

/// The count as a ring: how much of 280 is used, pink, then orange for a
/// long post and red past what X takes.
final class ComposeCountRing: NSView {
    var used: CGFloat = 0 {
        didSet { needsDisplay = true }
    }

    var level = "" {
        didSet { needsDisplay = true }
    }

    override var intrinsicContentSize: NSSize { NSSize(width: 18, height: 18) }

    override func draw(_ dirtyRect: NSRect) {
        let c = NSPoint(x: bounds.midX, y: bounds.midY)
        let r = min(bounds.width, bounds.height) / 2 - 2
        let color: NSColor = level == "over" ? .systemRed : level == "long" ? .systemOrange : SweeterColor.pink
        let track = NSBezierPath()
        track.appendArc(withCenter: c, radius: r, startAngle: 0, endAngle: 360)
        track.lineWidth = 2.4
        color.withAlphaComponent(0.2).setStroke()
        track.stroke()
        let f = level.isEmpty ? max(0, min(1, used)) : 1
        guard f > 0 else { return }
        let arc = NSBezierPath()
        arc.appendArc(withCenter: c, radius: r, startAngle: 90, endAngle: 90 - 360 * f, clockwise: true)
        arc.lineWidth = 2.4
        arc.lineCapStyle = .round
        color.setStroke()
        arc.stroke()
    }

    /// The number in the page's count (“116 / 280”, “1,204 · long post”),
    /// as the page wrote it: some locales group thousands with a space.
    static func number(_ count: String) -> String {
        let end = count.range(of: " / ")?.lowerBound ?? count.range(of: " · ")?.lowerBound ?? count.endIndex
        return String(count[..<end])
    }

    /// The page's count as a share of 280.
    func show(_ count: String, level: String) {
        let n = Double(Self.number(count).filter(\.isNumber)) ?? 0
        used = CGFloat(n / 280)
        self.level = level
        isHidden = count.isEmpty
    }
}
