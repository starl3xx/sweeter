import AppKit

/// @handle suggestions in the Mac compose window. The page finds the people
/// (extension/src/lib/people.js, from posts it already has); this shows them
/// in a small panel under the @, which never takes the keyboard.
struct ComposePeople: Decodable, Equatable {
    struct Person: Decodable, Equatable {
        let handle: String
        let name: String
        /// “Following” or “Follows you”, or "".
        let note: String
        /// "blue", "gold" or "gray", or "".
        let badge: String
        let square: Bool
        /// A data: URL, or "" (the handle's letter shows).
        let picture: String
        /// The page is still loading the picture.
        let waits: Bool
        /// A #hashtag or $cashtag instead of a person.
        let tag: String?
    }

    /// Where the handle is in the text, in UTF-16 units.
    let start: Int
    let end: Int
    /// The row chosen first; -1 for none (only an @ is typed).
    let sel: Int
    let people: [Person]
}

/// One person in the list.
final class ComposePersonRow: NSView {
    var onPick: (() -> Void)?
    var onHover: (() -> Void)?
    var chosen = false {
        didSet {
            needsDisplay = true
            setAccessibilitySelected(chosen)
        }
    }
    static let height: CGFloat = 42
    static func height(_ p: ComposePeople.Person) -> CGFloat { p.tag == nil ? height : 30 }

    private let avatarView: ComposeMiniAvatar
    private var shownPicture: String

    init(_ p: ComposePeople.Person) {
        let avatar = ComposeMiniAvatar(size: 28)
        self.avatarView = avatar
        self.shownPicture = p.picture
        super.init(frame: NSRect(x: 0, y: 0, width: 280, height: Self.height))
        translatesAutoresizingMaskIntoConstraints = false
        avatar.square = p.square
        avatar.show(dataURL: p.picture, handle: p.handle)
        avatar.isHidden = p.tag != nil
        let name = Self.label(p.name, 13, .semibold, SweeterColor.text)
        let badge = NSImageView()
        let tint: NSColor? = ["blue": .systemBlue, "gold": .systemYellow, "gray": .systemGray][p.badge]
        if let tint { badge.image = ComposeSymbol.image("checkmark.seal.fill", size: 11, weight: .regular, color: tint) }
        badge.isHidden = tint == nil
        let top = NSStackView(views: [name, badge])
        top.spacing = 3
        let handle = Self.label("@" + p.handle, 12, .regular, SweeterColor.secondary)
        handle.isHidden = p.tag != nil
        let text = NSStackView(views: [top, handle])
        text.orientation = .vertical
        text.alignment = .leading
        text.spacing = 1
        let note = Self.label(p.note, 11, .regular, SweeterColor.secondary)
        note.setContentCompressionResistancePriority(.required, for: .horizontal)
        note.setContentHuggingPriority(.required, for: .horizontal)
        let row = NSStackView(views: [avatar, text, note])
        row.spacing = 8
        row.alignment = .centerY
        row.distribution = .fill
        text.setHuggingPriority(NSLayoutConstraint.Priority(1), for: .horizontal)
        top.setHuggingPriority(.defaultHigh, for: .horizontal)
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        NSLayoutConstraint.activate([
            heightAnchor.constraint(equalToConstant: Self.height(p)),
            row.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 7),
            row.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -7),
            row.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        setAccessibilityLabel([p.name, p.tag == nil ? "@" + p.handle : "", p.note].filter { !$0.isEmpty }.joined(separator: ", "))
    }

    required init?(coder: NSCoder) { nil }

    func updatePicture(_ p: ComposePeople.Person) {
        guard p.picture != shownPicture else { return }
        shownPicture = p.picture
        avatarView.square = p.square
        avatarView.show(dataURL: p.picture, handle: p.handle)
    }

    private static func label(_ s: String, _ size: CGFloat, _ weight: NSFont.Weight, _ color: NSColor) -> NSTextField {
        let l = NSTextField(labelWithString: s)
        l.font = .systemFont(ofSize: size, weight: weight)
        l.textColor = color
        l.lineBreakMode = .byTruncatingTail
        l.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return l
    }

    override func draw(_ dirtyRect: NSRect) {
        guard chosen else { return }
        SweeterColor.skyTint.setFill()
        NSBezierPath(roundedRect: bounds, xRadius: 7, yRadius: 7).fill()
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .activeAlways, .inVisibleRect], owner: self))
    }

    override func mouseMoved(with event: NSEvent) { onHover?() }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) {}
    override func mouseUp(with event: NSEvent) {
        if bounds.contains(convert(event.locationInWindow, from: nil)) { onPick?() }
    }

    override func accessibilityPerformPress() -> Bool {
        onPick?()
        return true
    }
}

/// The list itself: a borderless panel, a child of the compose window.
final class ComposePeoplePanel: NSPanel {
    private(set) var shown: ComposePeople?
    private(set) var sel = -1
    private var rows: [ComposePersonRow] = []
    private let stack = NSStackView()
    private let back = ComposePeopleBack()
    var onPick: ((ComposePeople.Person) -> Void)?
    private static let wide: CGFloat = 300
    private static let edge: CGFloat = 5

    init() {
        super.init(contentRect: NSRect(x: 0, y: 0, width: Self.wide, height: 60), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        isReleasedWhenClosed = false
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        hidesOnDeactivate = false
        animationBehavior = .none
        stack.orientation = .vertical
        stack.spacing = 0
        stack.translatesAutoresizingMaskIntoConstraints = false
        back.addSubview(stack)
        contentView = back
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: back.topAnchor, constant: Self.edge),
            stack.leadingAnchor.constraint(equalTo: back.leadingAnchor, constant: Self.edge),
            stack.trailingAnchor.constraint(equalTo: back.trailingAnchor, constant: -Self.edge),
        ])
        setAccessibilityLabel("People")
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }

    /// Shows the people under `anchor` (the @, in screen points), or above
    /// it where the screen ends.
    func show(_ list: ComposePeople, at anchor: NSRect, over parent: NSWindow) {
        // The same person stays chosen while only pictures arrive.
        let same = shown.map { $0.start == list.start && $0.people.map { $0.tag ?? $0.handle } == list.people.map { $0.tag ?? $0.handle } } ?? false
        let keep = same ? sel : list.sel
        if shown != list {
            shown = list
            if same && rows.count == list.people.count {
                // Only avatars updated: patch in place instead of rebuilding views.
                for (r, p) in zip(rows, list.people) { r.updatePicture(p) }
            } else {
                rows.forEach { $0.removeFromSuperview() }
                rows = list.people.enumerated().map { i, p in
                    let r = ComposePersonRow(p)
                    r.onHover = { [weak self] in if self?.sel != i { self?.choose(i) } }
                    r.onPick = { [weak self] in self?.onPick?(p) }
                    stack.addArrangedSubview(r)
                    r.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
                    return r
                }
            }
        }
        choose(keep)
        appearance = parent.appearance
        back.needsDisplay = true
        let size = NSSize(width: Self.wide, height: list.people.reduce(0) { $0 + ComposePersonRow.height($1) } + Self.edge * 2)
        let screen = (parent.screen ?? NSScreen.main)?.visibleFrame ?? parent.frame
        var y = anchor.minY - 4 - size.height
        if y < screen.minY { y = anchor.maxY + 4 }
        let x = max(screen.minX + 4, min(anchor.minX - 14, screen.maxX - size.width - 4))
        setFrame(NSRect(origin: NSPoint(x: x, y: y), size: size), display: true)
        invalidateShadow()
        if self.parent !== parent { parent.addChildWindow(self, ordered: .above) }
    }

    func hide() {
        shown = nil
        sel = -1
        guard isVisible || parent != nil else { return }
        parent?.removeChildWindow(self)
        orderOut(nil)
    }

    func choose(_ i: Int) {
        sel = i
        for (k, r) in rows.enumerated() { r.chosen = k == i }
    }

    func step(_ by: Int) {
        guard !rows.isEmpty else { return }
        choose(sel < 0 ? (by > 0 ? 0 : rows.count - 1) : (sel + by + rows.count) % rows.count)
        if let r = shown?.people[sel] {
            NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: r.tag ?? "\(r.name), @\(r.handle)", .priority: NSAccessibilityPriorityLevel.high.rawValue])
        }
    }

    var chosen: ComposePeople.Person? {
        guard let shown, shown.people.indices.contains(sel) else { return nil }
        return shown.people[sel]
    }
}

/// The panel's rounded background, in the window's colors.
final class ComposePeopleBack: NSView {
    override func draw(_ dirtyRect: NSRect) {
        let r = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 10, yRadius: 10)
        SweeterColor.paper.setFill()
        r.fill()
        SweeterColor.line.setStroke()
        r.stroke()
    }
}
