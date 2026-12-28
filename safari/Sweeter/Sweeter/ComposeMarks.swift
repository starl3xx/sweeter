import AVKit
import Cocoa
import UniformTypeIdentifiers

/// What a post carries besides its text and media (extension/src/lib/text.js
/// marksOf): “Made with AI”, “Paid partnership”, content warnings for its
/// media, and the people tagged in its photos.
struct ComposeMarks: Decodable, Equatable {
    struct Person: Decodable, Equatable {
        let handle: String
        let name: String
    }

    var ai = false
    /// The person turned off a “Made with AI” that the media ask for.
    var aiOff: Bool?
    var paid = false
    var warn: [String] = []
    var tags: [Person] = []

    static let mostTags = 10
    /// X's own three, as its media editor names them.
    static let warnings = [("adult_content", "Nudity"), ("graphic_violence", "Violence"), ("other", "Sensitive")]

    var isEmpty: Bool { !ai && aiOff != true && !paid && warn.isEmpty && tags.isEmpty }

    var dict: [String: Any] {
        ["ai": ai, "aiOff": aiOff == true, "paid": paid, "warn": warn, "tags": tags.map { ["handle": $0.handle, "name": $0.name] }]
    }

    /// Whether the post says “Made with AI”: as the person chose, or else as
    /// its media say (`told`: AIMark).
    func saysAI(told: Bool) -> Bool { ai || (told && aiOff != true) }

    /// The line under the post: only what goes with it as it is now.
    func line(media: Bool, photo: Bool, scheduled: Bool, told: Bool, reply: Bool) -> String {
        var parts: [String] = []
        if saysAI(told: told), media || !reply { parts.append("Made with AI") }
        if paid, !reply { parts.append("Paid partnership") }
        if media, !warn.isEmpty {
            let names = Self.warnings.filter { warn.contains($0.0) }.map(\.1)
            parts.append("Content warning: " + names.map { $0.lowercased() }.formatted(.list(type: .and)))
        }
        if photo, !scheduled, !tags.isEmpty { parts.append(tags.count == 1 ? "@\(tags[0].handle) tagged" : "\(tags.count) people tagged") }
        return parts.joined(separator: " · ")
    }
}

// MARK: - Tag People

/// The people tagged in a post's photos, in a popover: a search of the
/// people Sweeter knows, and the ones chosen, up to ten.
final class ComposeTagController: NSViewController, NSSearchFieldDelegate, NSPopoverDelegate {
    private(set) var tags: [ComposeMarks.Person]
    /// The page's search (app.js macTagged).
    var search: ((String, @escaping ([ComposePeople.Person]) -> Void) -> Void)?
    var onDone: (([ComposeMarks.Person]) -> Void)?
    private let field = NSSearchField()
    private let chosen = NSStackView()
    private let results = NSStackView()
    private let hint = NSTextField(wrappingLabelWithString: "")
    private var rows: [ComposePersonRow] = []
    private var found: [ComposePeople.Person] = []
    private var sel = 0
    private var run = 0
    private weak var popover: NSPopover?
    private static let wide: CGFloat = 300

    init(tags: [ComposeMarks.Person]) {
        self.tags = tags
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func loadView() {
        let title = NSTextField(labelWithString: "Tag people")
        title.font = .boldSystemFont(ofSize: NSFont.systemFontSize)
        field.placeholderString = "Name or @handle"
        field.delegate = self
        field.sendsSearchStringImmediately = true
        field.setAccessibilityLabel("Search people")
        hint.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        hint.textColor = .secondaryLabelColor
        for s in [chosen, results] {
            s.orientation = .vertical
            s.alignment = .leading
            s.spacing = s === chosen ? 4 : 0
        }
        let done = NSButton(title: "Done", target: self, action: #selector(finish))
        done.keyEquivalent = "\r"
        done.keyEquivalentModifierMask = [.command]
        done.bezelColor = .controlAccentColor
        let foot = NSStackView(views: [NSView(), done])
        let stack = NSStackView(views: [title, chosen, field, results, hint, foot])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 8
        stack.edgeInsets = NSEdgeInsets(top: 12, left: 12, bottom: 12, right: 12)
        for v in [field, results, hint, foot] as [NSView] {
            v.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -24).isActive = true
        }
        stack.widthAnchor.constraint(equalToConstant: Self.wide).isActive = true
        view = stack
        showChosen()
        find()
    }

    func show(from anchor: NSView) {
        let p = NSPopover()
        p.behavior = .transient
        p.contentViewController = self
        p.delegate = self
        popover = p
        p.show(relativeTo: anchor.bounds, of: anchor, preferredEdge: .maxY)
        view.window?.makeFirstResponder(field)
    }

    private func showChosen() {
        chosen.arrangedSubviews.forEach { $0.removeFromSuperview() }
        for t in tags {
            let pill = ComposePill("@" + t.handle, tone: .sky, target: self, action: #selector(removePressed(_:)))
            pill.trailingSymbol = "xmark"
            pill.toolTip = "Remove @\(t.handle)"
            pill.setAccessibilityLabel("Remove @\(t.handle)")
            pill.identifier = NSUserInterfaceItemIdentifier(t.handle)
            chosen.addArrangedSubview(pill)
        }
        chosen.isHidden = tags.isEmpty
        let full = tags.count >= ComposeMarks.mostTags
        field.isEnabled = !full
        showHint()
    }

    private func showHint() {
        let q = field.stringValue.trimmingCharacters(in: .whitespaces)
        if tags.count >= ComposeMarks.mostTags {
            hint.stringValue = "X takes up to 10 people."
        } else if found.isEmpty, !q.isEmpty {
            hint.stringValue = Self.handle(q) != nil ? "Press Return to tag @\(Self.handle(q)!)." : "Nobody Sweeter knows matches. Type a whole @handle."
        } else {
            hint.stringValue = "Some people don’t let others tag them. X says so when you post."
        }
    }

    /// A handle typed whole, if it can be one.
    private static func handle(_ q: String) -> String? {
        let h = q.hasPrefix("@") ? String(q.dropFirst()) : q
        return h.range(of: "^[A-Za-z0-9_]{1,15}$", options: .regularExpression) != nil ? h : nil
    }

    private func find() {
        run += 1
        let now = run
        search?(field.stringValue) { [weak self] list in
            guard let self, self.run == now else { return }
            self.showResults(list.filter { p in !self.tags.contains { $0.handle.lowercased() == p.handle.lowercased() } })
        }
    }

    private func showResults(_ list: [ComposePeople.Person]) {
        found = tags.count >= ComposeMarks.mostTags ? [] : list
        rows.forEach { $0.removeFromSuperview() }
        rows = found.enumerated().map { i, p in
            let r = ComposePersonRow(p)
            r.onHover = { [weak self] in self?.choose(i) }
            r.onPick = { [weak self] in self?.pick(.init(handle: p.handle, name: p.name)) }
            results.addArrangedSubview(r)
            r.widthAnchor.constraint(equalTo: results.widthAnchor).isActive = true
            return r
        }
        results.isHidden = rows.isEmpty
        choose(0)
        showHint()
    }

    private func choose(_ i: Int) {
        sel = i
        for (k, r) in rows.enumerated() { r.chosen = k == i }
    }

    private func pick(_ p: ComposeMarks.Person) {
        guard tags.count < ComposeMarks.mostTags, !tags.contains(where: { $0.handle.lowercased() == p.handle.lowercased() }) else { return }
        tags.append(p)
        field.stringValue = ""
        showChosen()
        find()
        view.window?.makeFirstResponder(field)
    }

    @objc private func removePressed(_ sender: NSButton) {
        tags.removeAll { $0.handle == sender.identifier?.rawValue }
        showChosen()
        find()
    }

    func controlTextDidChange(_ obj: Notification) { find() }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy command: Selector) -> Bool {
        switch command {
        case #selector(NSResponder.moveDown(_:)):
            if !rows.isEmpty { choose((sel + 1) % rows.count) }
            return true
        case #selector(NSResponder.moveUp(_:)):
            if !rows.isEmpty { choose((sel + rows.count - 1) % rows.count) }
            return true
        case #selector(NSResponder.insertNewline(_:)):
            let q = field.stringValue.trimmingCharacters(in: .whitespaces)
            if q.isEmpty {
                finish()
            } else if found.indices.contains(sel) {
                pick(.init(handle: found[sel].handle, name: found[sel].name))
            } else if let h = Self.handle(q) {
                pick(.init(handle: h, name: ""))
            }
            return true
        default:
            return false
        }
    }

    @objc private func finish() { popover?.close() }

    func popoverDidClose(_ notification: Notification) { onDone?(tags) }
}

// MARK: - Crop

/// A photo with a frame to move and resize over it. The frame is kept as
/// parts of the photo, from its top left corner.
final class ComposeCropView: NSView {
    private let image: NSImage
    private(set) var part: CGRect
    /// Width over height the frame keeps, in the photo's own pixels; nil: free.
    private(set) var shape: CGFloat?
    var onChange: (() -> Void)?
    private static let least: CGFloat = 40
    private static let grip: CGFloat = 12

    init(image: NSImage, part: CGRect) {
        self.image = image
        self.part = part
        super.init(frame: .zero)
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel("Photo to crop. Arrow keys move the frame; with Shift they resize it.")
    }

    required init?(coder: NSCoder) { nil }

    override var isFlipped: Bool { true }
    override var acceptsFirstResponder: Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }

    /// Where the photo is drawn.
    private var place: CGRect {
        let s = image.size
        guard s.width > 0, s.height > 0 else { return bounds }
        let room = bounds.insetBy(dx: Self.grip / 2, dy: Self.grip / 2)
        let k = min(room.width / s.width, room.height / s.height)
        let size = CGSize(width: s.width * k, height: s.height * k)
        return CGRect(x: room.midX - size.width / 2, y: room.midY - size.height / 2, width: size.width, height: size.height)
    }

    var frameInView: CGRect {
        let p = place
        return CGRect(x: p.minX + part.minX * p.width, y: p.minY + part.minY * p.height, width: part.width * p.width, height: part.height * p.height)
    }

    /// The largest frame of this shape, centered where the frame is.
    func use(shape: CGFloat?) {
        self.shape = shape
        if let shape {
            let size = image.size
            let ratio = shape * size.height / size.width // of the parts
            let w = min(1, ratio), h = w / ratio
            let x = max(0, min(1 - w, part.midX - w / 2)), y = max(0, min(1 - h, part.midY - h / 2))
            part = CGRect(x: x, y: y, width: w, height: h)
        }
        changed()
    }

    private func changed() {
        needsDisplay = true
        onChange?()
    }

    override func draw(_ dirtyRect: NSRect) {
        let p = place, f = frameInView
        image.draw(in: p, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [.interpolation: NSImageInterpolation.high.rawValue])
        let shade = NSBezierPath(rect: p)
        shade.append(NSBezierPath(rect: f))
        shade.windingRule = .evenOdd
        NSColor.black.withAlphaComponent(0.55).setFill()
        shade.fill()
        NSColor.white.withAlphaComponent(0.45).setStroke()
        for i in 1 ... 2 {
            let t = CGFloat(i) / 3
            let l = NSBezierPath()
            l.move(to: NSPoint(x: f.minX + f.width * t, y: f.minY))
            l.line(to: NSPoint(x: f.minX + f.width * t, y: f.maxY))
            l.move(to: NSPoint(x: f.minX, y: f.minY + f.height * t))
            l.line(to: NSPoint(x: f.maxX, y: f.minY + f.height * t))
            l.lineWidth = 0.5
            l.stroke()
        }
        NSColor.white.setStroke()
        let edge = NSBezierPath(rect: f)
        edge.lineWidth = 1.5
        edge.stroke()
        for c in [CGPoint(x: f.minX, y: f.minY), CGPoint(x: f.maxX, y: f.minY), CGPoint(x: f.minX, y: f.maxY), CGPoint(x: f.maxX, y: f.maxY)] {
            NSColor.white.setFill()
            NSBezierPath(ovalIn: CGRect(x: c.x - 5, y: c.y - 5, width: 10, height: 10)).fill()
        }
    }

    /// Which edges a point takes hold of: (-1, 0, or 1) across and down.
    private func hold(_ p: CGPoint) -> (x: Int, y: Int)? {
        let f = frameInView, g = Self.grip
        guard f.insetBy(dx: -g, dy: -g).contains(p) else { return nil }
        let x = abs(p.x - f.minX) < g ? -1 : abs(p.x - f.maxX) < g ? 1 : 0
        let y = abs(p.y - f.minY) < g ? -1 : abs(p.y - f.maxY) < g ? 1 : 0
        return (x, y)
    }

    override func mouseDown(with event: NSEvent) {
        window?.makeFirstResponder(self)
        guard let window, let on = hold(convert(event.locationInWindow, from: nil)) else { return }
        let start = convert(event.locationInWindow, from: nil), was = frameInView
        while let e = window.nextEvent(matching: [.leftMouseDragged, .leftMouseUp]), e.type != .leftMouseUp {
            let now = convert(e.locationInWindow, from: nil)
            drag(from: was, on: on, by: CGSize(width: now.x - start.x, height: now.y - start.y))
        }
    }

    /// The frame `was`, held at `on`, after a drag of `by` points.
    func drag(from was: CGRect, on: (x: Int, y: Int), by d: CGSize) {
        let p = place
        var f = was
        if on.x == 0, on.y == 0 {
            f.origin.x = max(p.minX, min(p.maxX - f.width, was.minX + d.width))
            f.origin.y = max(p.minY, min(p.maxY - f.height, was.minY + d.height))
        } else {
            var l = was.minX, r = was.maxX, t = was.minY, b = was.maxY
            if on.x < 0 { l = max(p.minX, min(r - Self.least, l + d.width)) }
            if on.x > 0 { r = min(p.maxX, max(l + Self.least, r + d.width)) }
            if on.y < 0 { t = max(p.minY, min(b - Self.least, t + d.height)) }
            if on.y > 0 { b = min(p.maxY, max(t + Self.least, b + d.height)) }
            if let shape {
                // The held corner or edge leads; the opposite one stays.
                var w = r - l, h = b - t
                if on.x == 0 { w = h * shape } else if on.y == 0 { h = w / shape } else if w / h > shape { w = h * shape } else { h = w / shape }
                let left = on.x < 0, up = on.y < 0
                let most = min((left ? was.maxX - p.minX : p.maxX - was.minX) / w, (up ? was.maxY - p.minY : p.maxY - was.minY) / h, 1)
                w *= most
                h *= most
                l = left ? was.maxX - w : was.minX
                t = up ? was.maxY - h : was.minY
                r = l + w
                b = t + h
            }
            f = CGRect(x: l, y: t, width: r - l, height: b - t)
        }
        part = CGRect(x: (f.minX - p.minX) / p.width, y: (f.minY - p.minY) / p.height, width: f.width / p.width, height: f.height / p.height)
        changed()
    }

    override func keyDown(with event: NSEvent) {
        let step: CGFloat = 8
        let by: CGSize
        switch event.specialKey {
        case .leftArrow: by = CGSize(width: -step, height: 0)
        case .rightArrow: by = CGSize(width: step, height: 0)
        case .upArrow: by = CGSize(width: 0, height: -step)
        case .downArrow: by = CGSize(width: 0, height: step)
        default: return super.keyDown(with: event)
        }
        let resize = event.modifierFlags.contains(.shift)
        drag(from: frameInView, on: resize ? (by.width != 0 ? 1 : 0, by.height != 0 ? 1 : 0) : (0, 0), by: by)
    }

    override func resetCursorRects() {
        addCursorRect(frameInView, cursor: .openHand)
    }
}

/// The crop sheet: the photo, X's own shapes, and Crop.
final class ComposeCropSheet: NSWindowController {
    let crop: ComposeCropView
    private let size: NSSize
    private let shapes = NSSegmentedControl(labels: ["Free", "Original", "Wide", "Square"], trackingMode: .selectOne, target: nil, action: nil)
    private let done: (CGRect?) -> Void

    init(image: NSImage, part: CGRect?, done: @escaping (CGRect?) -> Void) {
        crop = ComposeCropView(image: image, part: part ?? CGRect(x: 0, y: 0, width: 1, height: 1))
        size = image.size
        self.done = done
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 560, height: 480), styleMask: [.titled], backing: .buffered, defer: true)
        w.title = "Crop photo"
        w.isReleasedWhenClosed = false
        super.init(window: w)
        shapes.target = self
        shapes.action = #selector(shapePicked)
        shapes.selectedSegment = 0
        shapes.setAccessibilityLabel("Shape")
        let cancel = NSButton(title: "Cancel", target: self, action: #selector(cancelPressed))
        cancel.keyEquivalent = "\u{1b}"
        let ok = NSButton(title: "Crop", target: self, action: #selector(cropPressed))
        ok.keyEquivalent = "\r"
        let foot = NSStackView(views: [shapes, NSView(), cancel, ok])
        let stack = NSStackView(views: [crop, foot])
        stack.orientation = .vertical
        stack.spacing = 14
        stack.edgeInsets = NSEdgeInsets(top: 16, left: 16, bottom: 16, right: 16)
        foot.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -32).isActive = true
        crop.widthAnchor.constraint(equalTo: foot.widthAnchor).isActive = true
        crop.setContentHuggingPriority(.defaultLow, for: .vertical)
        w.contentView = stack
        w.initialFirstResponder = crop
    }

    required init?(coder: NSCoder) { nil }

    @objc private func shapePicked() {
        crop.use(shape: [nil, size.width / max(1, size.height), 16.0 / 9, 1][max(0, shapes.selectedSegment)])
    }

    private func end(_ part: CGRect?) {
        if let w = window { w.sheetParent?.endSheet(w) }
        done(part)
    }

    @objc private func cancelPressed() { end(nil) }
    @objc private func cropPressed() { end(crop.part) }
}

// MARK: - Trim

/// A video's trim sheet: the Mac's own player and its trim controls, then
/// the part kept, copied into a new file without making it again.
final class ComposeTrimSheet: NSWindowController {
    private let player: AVPlayer
    private let playerView = AVPlayerView()
    private let asset: AVURLAsset
    private let done: (Result<(url: URL, range: CMTimeRange)?, Error>) -> Void
    private var watch: NSKeyValueObservation?
    private var export: AVAssetExportSession?

    struct Failed: Error {}

    /// `at`: the part an earlier trim kept, where this one starts.
    init(url: URL, at range: CMTimeRange? = nil, done: @escaping (Result<(url: URL, range: CMTimeRange)?, Error>) -> Void) {
        asset = AVURLAsset(url: url)
        player = AVPlayer(playerItem: AVPlayerItem(asset: asset))
        self.done = done
        if let range {
            player.currentItem?.reversePlaybackEndTime = range.start
            player.currentItem?.forwardPlaybackEndTime = range.end
        }
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 640, height: 420), styleMask: [.titled], backing: .buffered, defer: true)
        w.title = "Trim video"
        w.isReleasedWhenClosed = false
        super.init(window: w)
        playerView.player = player
        playerView.controlsStyle = .inline
        w.contentView = playerView
    }

    required init?(coder: NSCoder) { nil }

    /// Once the video is ready, the trim controls, which end the sheet.
    func begin() {
        watch = player.currentItem?.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
            let status = item.status
            DispatchQueue.main.async {
                guard let self, self.watch != nil, status != .unknown else { return }
                self.watch = nil
                guard status == .readyToPlay else { return self.end(.failure(Failed())) }
                self.trim(until: Date.now.addingTimeInterval(4))
            }
        }
    }

    /// The player view can trim a moment after the video is ready.
    private func trim(until limit: Date) {
        guard playerView.canBeginTrimming else {
            guard Date.now < limit else { return end(.failure(Failed())) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in self?.trim(until: limit) }
            return
        }
        playerView.beginTrimming { [weak self] result in
            if result == .okButton { self?.save() } else { self?.end(.success(nil)) }
        }
    }

    private func save() {
        guard let item = player.currentItem else { return end(.failure(Failed())) }
        player.pause()
        let from = item.reversePlaybackEndTime.isValid ? item.reversePlaybackEndTime : .zero
        let to = item.forwardPlaybackEndTime.isValid ? item.forwardPlaybackEndTime : item.duration
        let range = CMTimeRange(start: from, end: to)
        Self.cut(asset, range, keep: { self.export = $0 }) { [weak self] url in
            self?.end(url.map { .success((url: $0, range: range)) } ?? .failure(Failed()))
        }
    }

    /// The part of a video, in a file of its own beside the other temporary ones.
    static func cut(_ asset: AVURLAsset, _ range: CMTimeRange, keep: (AVAssetExportSession) -> Void, done: @escaping (URL?) -> Void) {
        let mov = asset.url.pathExtension.lowercased() == "mov"
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("SweeterTrims", isDirectory: true).appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let out = dir.appendingPathComponent(asset.url.deletingPathExtension().lastPathComponent + "-trimmed." + (mov ? "mov" : "mp4"))
        guard let e = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetPassthrough) else { return done(nil) }
        e.outputURL = out
        e.outputFileType = mov ? .mov : .mp4
        e.timeRange = range
        keep(e)
        e.exportAsynchronously {
            DispatchQueue.main.async { done(e.status == .completed ? out : nil) }
        }
    }

    private func end(_ result: Result<(url: URL, range: CMTimeRange)?, Error>) {
        player.pause()
        if let w = window { w.sheetParent?.endSheet(w) }
        done(result)
    }
}

// MARK: - Captions

enum ComposeCaptions {
    static let type = UTType(filenameExtension: "srt") ?? .plainText
    /// The file's text, if it reads as captions: a time line, and no more
    /// than a megabyte.
    static func read(_ url: URL) -> Data? {
        guard let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 1_048_576, let data = try? Data(contentsOf: url) else { return nil }
        let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .utf16) ?? String(data: data, encoding: .isoLatin1) ?? ""
        guard text.range(of: #"\d\d:\d\d:\d\d[,.]\d{3}\s*-->\s*\d\d:\d\d:\d\d"#, options: .regularExpression) != nil else { return nil }
        // X reads it as UTF-8.
        return Data(text.utf8)
    }
}
