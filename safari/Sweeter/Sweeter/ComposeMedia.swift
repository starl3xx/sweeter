//
//  ComposeMedia.swift
//  Sweeter
//
//  Photos, GIFs and video in the Mac compose window: what was added, its
//  thumbnail tile, and the popover for its description (X's alt text).
//  The bytes stay here until Post: then they go to the page in parts
//  (ComposeWindowController.upload), which hands them to X Pro.
//

import AVFoundation
import Cocoa
import UniformTypeIdentifiers

/// One photo, GIF or video, from a file or the clipboard.
final class ComposeMedia {
    let id = UUID().uuidString
    let name: String
    /// Its MIME type, as X Pro's file input takes it.
    let type: String
    let size: Int
    private let url: URL?
    private let data: Data?
    var alt = ""
    var thumb: NSImage?
    /// Kept while it works: a generator let go of never calls back.
    private var generator: AVAssetImageGenerator?

    /// What X takes (app.js ACCEPT): JPEG, PNG, WebP, GIF, MP4 and MOV.
    static let types: [UTType] = [.jpeg, .png, .webP, .gif, .mpeg4Movie, .quickTimeMovie]

    init?(url: URL) {
        let v = try? url.resourceValues(forKeys: [.contentTypeKey, .fileSizeKey, .isRegularFileKey])
        guard v?.isRegularFile != false, let t = v?.contentType ?? UTType(filenameExtension: url.pathExtension) else { return nil }
        let match = Self.types.first { t.conforms(to: $0) }
        self.url = url
        data = nil
        name = url.lastPathComponent
        type = match?.preferredMIMEType ?? t.preferredMIMEType ?? "application/octet-stream"
        size = v?.fileSize ?? 0
    }

    /// An image pasted from the clipboard, as PNG.
    init(png: Data) {
        url = nil
        data = png
        name = "Pasted image.png"
        type = "image/png"
        size = png.count
    }

    var isPhoto: Bool { type.hasPrefix("image/") }
    var badge: String? { type == "image/gif" ? "GIF" : type.hasPrefix("video/") ? "VIDEO" : nil }

    /// The bytes, read when the post goes (a video is mapped, not copied).
    func bytes() throws -> Data {
        if let data { return data }
        guard let url else { throw CocoaError(.fileNoSuchFile) }
        return try Data(contentsOf: url, options: .mappedIfSafe)
    }

    /// A thumbnail: the image itself, or a video's first frame.
    func loadThumb(_ done: @escaping (NSImage?) -> Void) {
        if let thumb { return done(thumb) }
        if !type.hasPrefix("video/") {
            let img = data.flatMap { NSImage(data: $0) } ?? url.flatMap { NSImage(contentsOf: $0) }
            thumb = img
            return done(img)
        }
        guard let url else { return done(nil) }
        let gen = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        gen.appliesPreferredTrackTransform = true
        gen.maximumSize = CGSize(width: 480, height: 480)
        generator = gen
        gen.generateCGImageAsynchronously(for: .zero) { cg, _, error in
            let img = cg.map { NSImage(cgImage: $0, size: NSSize(width: $0.width, height: $0.height)) }
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    self.generator = nil
                    if let error { Log.write("compose window: no video thumbnail: \(error.localizedDescription)") }
                    self.thumb = img
                    done(img)
                }
            }
        }
    }
}

/// One picture of the media row: cropped to fill its place, a GIF or VIDEO
/// badge, ALT for a photo's description, how much X crops, and a remove
/// button. The row places it (ComposeMediaRow). A GIF
/// from X Pro's search shows its still, with no ALT (X Pro gives it its own).
final class ComposeMediaTile: NSView {
    let media: ComposeMedia?
    var onRemove: (() -> Void)?
    var onAlt: ((NSView) -> Void)?
    /// Its width over its height, once the picture has loaded.
    private(set) var aspect: CGFloat?
    var onAspect: (() -> Void)?
    /// The row it can be moved in (nil: it stands alone).
    weak var row: ComposeMediaRow?
    /// The rounded frame that clips the picture.
    private let frameLayer = CALayer()
    private let picture = CALayer()
    private let remove = NSButton()
    private let altButton = ComposePill("ALT", tone: .dark)
    private let badge = NSTextField(labelWithString: "")
    private let crop = NSTextField(labelWithString: "")

    convenience init(media: ComposeMedia) {
        self.init(media: media, badge: media.badge, alt: media.isPhoto)
        media.loadThumb { [weak self] img in self?.show(img) }
    }

    convenience init(gif: ComposeGif) {
        self.init(media: nil, badge: "GIF", alt: false)
        toolTip = gif.alt.isEmpty ? nil : gif.alt
        GiphyImages.load(gif.still) { [weak self] img in self?.show(img) }
    }

    private init(media: ComposeMedia?, badge text: String?, alt: Bool) {
        self.media = media
        super.init(frame: .zero)
        wantsLayer = true
        frameLayer.cornerRadius = 10
        frameLayer.masksToBounds = true
        frameLayer.borderWidth = 0.5
        picture.contentsGravity = .resizeAspectFill
        picture.masksToBounds = true
        frameLayer.addSublayer(picture)
        layer?.addSublayer(frameLayer)

        let config = NSImage.SymbolConfiguration(pointSize: 17, weight: .regular).applying(.init(paletteColors: [NSColor(white: 0.22, alpha: 1), NSColor.white.withAlphaComponent(0.94)]))
        remove.image = NSImage(systemSymbolName: "xmark.circle.fill", accessibilityDescription: "Remove")?.withSymbolConfiguration(config)
        remove.isBordered = false
        remove.toolTip = "Remove"
        remove.target = self
        remove.action = #selector(removePressed)

        altButton.pillHeight = 20
        altButton.pillFont = .systemFont(ofSize: 10, weight: .bold)
        altButton.target = self
        altButton.action = #selector(altPressed)
        altButton.isHidden = !alt

        for label in [badge, crop] {
            label.font = .boldSystemFont(ofSize: label === crop ? 10 : 9)
            label.textColor = .white
            label.drawsBackground = true
            label.backgroundColor = NSColor.black.withAlphaComponent(0.72)
            label.wantsLayer = true
            label.layer?.cornerRadius = 4
            label.layer?.masksToBounds = true
        }
        crop.isHidden = true
        badge.stringValue = text.map { " \($0) " } ?? ""
        badge.isHidden = text == nil

        for v in [remove, altButton, badge, crop] as [NSView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            addSubview(v)
        }
        NSLayoutConstraint.activate([
            remove.topAnchor.constraint(equalTo: topAnchor, constant: 6),
            remove.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -6),
            altButton.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -7),
            altButton.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 7),
            crop.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -8),
            crop.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8),
            badge.topAnchor.constraint(equalTo: topAnchor, constant: 7),
            badge.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 7),
        ])
        refresh()
    }

    required init?(coder: NSCoder) { nil }

    private func show(_ img: NSImage?) {
        guard let img else { return }
        picture.contents = img.layerContents(forContentsScale: window?.backingScaleFactor ?? 2)
        if img.size.width > 0, img.size.height > 0 { aspect = img.size.width / img.size.height }
        onAspect?()
    }

    /// The whole picture, with room beside it if its place has another shape
    /// (one alone), or filling its place, as in X's row.
    var showsWhole = false {
        didSet { picture.contentsGravity = showsWhole ? .resizeAspect : .resizeAspectFill }
    }

    /// How much of the photo's width X leaves out in the feed, 0 to 1.
    func showCrop(_ cut: Double) {
        let percent = Int((cut * 100).rounded())
        crop.isHidden = percent < 1
        crop.stringValue = " \(percent)% cropped "
        crop.toolTip = "In the feed, X shows the middle of this photo and leaves \(percent)% of its width out. Opened, it shows whole."
    }

    // Moving it in the row: a drag, or ⇧← and ⇧→ while it has the keyboard.
    // (The window moves by its background, so not from here.)
    override var mouseDownCanMoveWindow: Bool { false }
    override var acceptsFirstResponder: Bool { row != nil }
    // A press on a label is a press on the picture.
    override func hitTest(_ point: NSPoint) -> NSView? {
        let hit = super.hitTest(point)
        return hit === crop || hit === badge ? self : hit
    }
    override var focusRingMaskBounds: NSRect { bounds }
    // Inside the picture: the row's edge would cut a ring around it.
    override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds.insetBy(dx: 5, dy: 5), xRadius: 6, yRadius: 6).fill() }

    override func mouseDown(with event: NSEvent) {
        guard let row else { return super.mouseDown(with: event) }
        window?.makeFirstResponder(self)
        row.drag(self, from: event)
    }

    override func keyDown(with event: NSEvent) {
        let mods = event.modifierFlags.intersection([.shift, .command, .option, .control])
        guard let row, mods == .shift, let key = event.specialKey, key == .leftArrow || key == .rightArrow else { return super.keyDown(with: event) }
        row.step(self, by: key == .leftArrow ? -1 : 1)
    }

    /// The description button: “ALT”, with a check once there is one.
    func refresh() {
        let alt = media?.alt ?? ""
        let set = !alt.isEmpty
        altButton.trailingSymbol = set ? "checkmark" : nil
        altButton.toolTip = set ? alt : "Add a description"
        altButton.setAccessibilityLabel(set ? "Edit the description" : "Add a description")
    }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        frameLayer.frame = bounds
        picture.frame = frameLayer.bounds
        CATransaction.commit()
    }

    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        frameLayer.backgroundColor = NSColor.quaternaryLabelColor.cgColor
        frameLayer.borderColor = NSColor.separatorColor.cgColor
    }

    @objc private func removePressed() { onRemove?() }
    @objc private func altPressed() { onAlt?(altButton) }
}

/// How X lays several photos out, as the page says it (lib/carousel.js, the
/// one place with X's rule): the row's height is k of its width, plus px;
/// each photo's box, as width over height; and how much of each X cuts off.
struct ComposeRowLayout: Decodable {
    let k: Double
    let px: Double
    let shapes: [Double]
    let cuts: [Double]
}

/// The post's media. One picture shows whole; several show as the row X will
/// make of them, smaller, and a drag changes their order. The scroll view
/// around it is as wide as the row in the feed, so its edge cuts the same
/// photo at the same place. (After Post Preview for X.)
final class ComposeMediaRow: NSView {
    static let tallest: CGFloat = 320
    static let gap: CGFloat = 4
    private(set) var tiles: [ComposeMediaTile] = []
    var layoutOfX: ComposeRowLayout?
    var onMove: ((Int, Int) -> Void)?
    /// A drag is under way: what would draw the row again waits for its end
    /// (true: something was dragged, not only clicked).
    private(set) var dragging = false
    var onDragEnd: ((Bool) -> Void)?

    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }

    func show(_ new: [ComposeMediaTile]) {
        // Until the page answers for these, the photos that stay keep the
        // boxes they had: a new order doesn't blink.
        var had: [String: (shape: Double, cut: Double)] = [:]
        if let x = layoutOfX, x.shapes.count == tiles.count {
            for (i, t) in tiles.enumerated() { if let id = t.media?.id { had[id] = (x.shapes[i], x.cuts[i]) } }
        }
        let boxes = new.map { $0.media.flatMap { had[$0.id] } }
        layoutOfX = layoutOfX.flatMap { x in
            boxes.contains { $0 != nil } ? ComposeRowLayout(k: x.k, px: x.px, shapes: boxes.map { $0?.shape ?? 1 }, cuts: boxes.map { $0?.cut ?? 0 }) : nil
        }
        tiles.forEach { $0.removeFromSuperview() }
        tiles = new
        // Other pictures end a drag of the old ones (its loop sees this).
        dragging = false
        for (i, t) in new.enumerated() {
            t.row = new.count > 1 ? self : nil
            t.showsWhole = new.count == 1
            t.setAccessibilityElement(true)
            t.setAccessibilityRole(.group)
            t.setAccessibilityLabel(new.count > 1 ? "Photo \(i + 1) of \(new.count). Shift and the arrow keys move it." : "Attached media")
            if new.count > 1, t.toolTip == nil { t.toolTip = "Drag to change the order" }
            addSubview(t)
        }
    }

    /// Places every tile for a post `width` wide; the size its scroll view
    /// needs.
    func place(width: CGFloat) -> NSSize {
        guard !tiles.isEmpty, width > 0 else { return .zero }
        guard tiles.count > 1 else {
            // Whole, up to 260 points high; never too small for its buttons.
            let shape = tiles[0].aspect ?? 1
            let w = min(width, 260 * shape)
            let size = NSSize(width: max(110, w).rounded(), height: max(84, w / shape).rounded())
            tiles[0].frame = NSRect(origin: .zero, size: size)
            tiles[0].showCrop(0)
            frame = tiles[0].frame
            return size
        }
        // Until the page answers: squares, as X draws a photo it doesn't know.
        let x = layoutOfX.flatMap { $0.shapes.count == tiles.count ? $0 : nil }
        let k = x?.k ?? 0.68
        let w = min(width, Self.tallest / k).rounded(.down)
        let h = max(60, (w * k + (x?.px ?? 0)).rounded())
        var left: CGFloat = 0
        for (i, t) in tiles.enumerated() {
            let tw = (h * (x?.shapes[i] ?? 1)).rounded()
            t.frame = NSRect(x: left, y: 0, width: tw, height: h)
            t.showCrop(x?.cuts[i] ?? 0)
            left += tw + Self.gap
        }
        frame = NSRect(x: 0, y: 0, width: left - Self.gap, height: h)
        return NSSize(width: w, height: h)
    }

    func step(_ tile: ComposeMediaTile, by: Int) {
        guard let i = tiles.firstIndex(where: { $0 === tile }), tiles.indices.contains(i + by) else { return }
        onMove?(i, i + by)
        let moved = tiles[i + by]
        window?.makeFirstResponder(moved)
        moved.scrollToVisible(moved.bounds)
    }

    /// Follows the pointer until it lets go: the others slide aside, the row
    /// scrolls on at its edges, and Esc puts it back. Other keys wait for the
    /// end. If the row gets other pictures meanwhile, nothing moves.
    func drag(_ tile: ComposeMediaTile, from event: NSEvent) {
        guard let window, let from = tiles.firstIndex(where: { $0 === tile }) else { return }
        let mine = tiles
        let spots = mine.map(\.frame)
        var keys: [NSEvent] = []
        let start = convert(event.locationInWindow, from: nil).x
        var to = from
        var lifted = false
        var last = event
        dragging = true
        NSEvent.startPeriodicEvents(afterDelay: 0.1, withPeriod: 0.03)
        var going = true
        while going, let e = window.nextEvent(matching: [.leftMouseDragged, .leftMouseUp, .periodic, .keyDown]) {
            if e.type == .keyDown, e.keyCode != 53 {
                keys.append(e)
                continue
            }
            guard dragging, window.isVisible else { break }
            switch e.type {
            case .leftMouseUp:
                going = false
                continue
            case .keyDown:
                (to, going) = (from, false)
                continue
            case .periodic:
                guard lifted, let clip = enclosingScrollView?.contentView else { continue }
                let x = clip.convert(last.locationInWindow, from: nil).x
                let by: CGFloat = x > clip.bounds.maxX - 28 ? 12 : x < clip.bounds.minX + 28 ? -12 : 0
                let most = max(0, frame.width - clip.bounds.width)
                let next = min(most, max(0, clip.bounds.minX + by))
                guard by != 0, next != clip.bounds.minX else { continue }
                clip.scroll(to: NSPoint(x: next, y: 0))
                enclosingScrollView?.reflectScrolledClipView(clip)
            default:
                last = e
            }
            let dx = convert(last.locationInWindow, from: nil).x - start
            if !lifted {
                guard abs(dx) >= 4 else { continue }
                lifted = true
                addSubview(tile, positioned: .above, relativeTo: nil)
                tile.alphaValue = 0.92
            }
            tile.setFrameOrigin(NSPoint(x: spots[from].minX + dx, y: 0))
            to = Self.landing(from, by: dx, spots)
            NSAnimationContext.runAnimationGroup { context in
                context.duration = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0 : 0.16
                for (i, t) in mine.enumerated() where i != from {
                    let step = spots[from].width + Self.gap
                    let by = i > from && i <= to ? -step : i < from && i >= to ? step : 0
                    t.animator().setFrameOrigin(NSPoint(x: spots[i].minX + by, y: 0))
                }
            }
        }
        NSEvent.stopPeriodicEvents()
        for e in keys.reversed() { NSApp.postEvent(e, atStart: true) }
        guard dragging else { return }
        dragging = false
        tile.alphaValue = 1
        for (i, t) in mine.enumerated() { t.frame = spots[i] }
        if to != from, window.isVisible { onMove?(from, to) }
        onDragEnd?(lifted)
    }

    /// The place whose middle the dragged one has passed.
    static func landing(_ from: Int, by dx: CGFloat, _ spots: [NSRect]) -> Int {
        let mid = spots[from].midX + dx
        var to = from
        while to < spots.count - 1, mid > spots[to + 1].midX { to += 1 }
        while to > 0, mid < spots[to - 1].midX { to -= 1 }
        return to
    }
}

/// A photo's description, in a popover by its ALT button: up to 1,000
/// characters, as X takes. ⌘Return or Done closes it.
final class ComposeAltController: NSViewController, NSTextViewDelegate, NSPopoverDelegate {
    static let max = 1000
    private let media: ComposeMedia
    private let done: () -> Void
    private let text = NSTextView(usingTextLayoutManager: false)
    private let count = NSTextField(labelWithString: "")
    private weak var popover: NSPopover?

    init(media: ComposeMedia, done: @escaping () -> Void) {
        self.media = media
        self.done = done
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func loadView() {
        let title = NSTextField(labelWithString: "Description")
        title.font = .boldSystemFont(ofSize: NSFont.systemFontSize)
        let help = NSTextField(wrappingLabelWithString: "Describe this image for people who can’t see it.")
        help.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        help.textColor = .secondaryLabelColor

        text.isRichText = false
        text.font = .systemFont(ofSize: NSFont.systemFontSize)
        text.allowsUndo = true
        text.isContinuousSpellCheckingEnabled = true
        text.delegate = self
        text.string = media.alt
        text.textContainerInset = NSSize(width: 2, height: 4)
        text.isVerticallyResizable = true
        text.autoresizingMask = [.width]
        text.textContainer?.widthTracksTextView = true
        let scroll = NSScrollView()
        scroll.documentView = text
        scroll.hasVerticalScroller = true
        scroll.borderType = .bezelBorder
        scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.heightAnchor.constraint(equalToConstant: 96).isActive = true

        count.font = .monospacedDigitSystemFont(ofSize: NSFont.smallSystemFontSize, weight: .regular)
        count.textColor = .secondaryLabelColor
        let doneButton = NSButton(title: "Done", target: self, action: #selector(finish))
        doneButton.keyEquivalent = "\r"
        doneButton.keyEquivalentModifierMask = [.command]
        doneButton.bezelColor = .controlAccentColor
        let foot = NSStackView(views: [count, NSView(), doneButton])

        let stack = NSStackView(views: [title, help, scroll, foot])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 6
        stack.edgeInsets = NSEdgeInsets(top: 12, left: 12, bottom: 12, right: 12)
        for v in [help, scroll, foot] as [NSView] {
            v.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -24).isActive = true
        }
        stack.widthAnchor.constraint(equalToConstant: 320).isActive = true
        view = stack
        updateCount()
    }

    func show(from anchor: NSView) {
        let p = NSPopover()
        p.behavior = .transient
        p.contentViewController = self
        p.delegate = self
        popover = p
        p.show(relativeTo: anchor.bounds, of: anchor, preferredEdge: .maxY)
        view.window?.makeFirstResponder(text)
    }

    private func updateCount() {
        count.stringValue = "\((text.string as NSString).length.formatted()) / 1,000"
    }

    func textView(_ textView: NSTextView, shouldChangeTextIn range: NSRange, replacementString: String?) -> Bool {
        let now = (textView.string as NSString).length
        let incoming = (replacementString as NSString?)?.length ?? 0
        return now - range.length + incoming <= Self.max || incoming == 0
    }

    func textDidChange(_ notification: Notification) {
        updateCount()
    }

    @objc private func finish() {
        popover?.close()
    }

    func popoverDidClose(_ notification: Notification) {
        let t = text.string.trimmingCharacters(in: .whitespacesAndNewlines)
        media.alt = t.isEmpty ? "" : String(text.string.prefix(Self.max))
        done()
    }
}
