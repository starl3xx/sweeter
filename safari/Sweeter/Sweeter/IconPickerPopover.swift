//
//  IconPickerPopover.swift
//  Sweeter
//
//  Native AppKit NSPopover for Column Icon & Color: renders all 267 SF Symbols
//  natively via SFSymbols (no SVG JSON needed), with word-prefix search, color
//  swatches, live preview on the column & sidebar, Use Defaults, Cancel/Done.
//

import Cocoa

// MARK: - Payload

struct IconPickerPayload: Decodable {
    struct Tint: Decodable {
        let id: String
        let label: String
        let light: String
        let dark: String
    }
    struct IconItem: Decodable {
        let id: String
        let label: String
        let keywords: String
    }
    struct Group: Decodable {
        let name: String
        let items: [IconItem]
    }

    let token: Int
    let vid: String
    let title: String
    let defaultIcon: String
    let icon: String
    let tint: String
    let dark: Bool
    let accent: String
    let tints: [Tint]
    let groups: [Group]
}

// MARK: - Color Helper

private func hexNSColor(_ hex: String) -> NSColor? {
    let s = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    if s.hasPrefix("rgb") { return ViewController.cssColor(s) }
    guard s.hasPrefix("#"), s.count == 7, let v = UInt32(s.dropFirst(), radix: 16) else { return nil }
    return NSColor(
        srgbRed: CGFloat((v >> 16) & 0xFF) / 255,
        green: CGFloat((v >> 8) & 0xFF) / 255,
        blue: CGFloat(v & 0xFF) / 255,
        alpha: 1
    )
}

// MARK: - Flipped Grid Container

private final class FlippedView: NSView {
    override var isFlipped: Bool { true }
}

private final class TopIconClipView: NSClipView {
    override var isFlipped: Bool { true }
}

// MARK: - Popover Content Controller

@MainActor
private final class IconPickerViewController: NSViewController, NSSearchFieldDelegate {
    private let payload: IconPickerPayload
    private let accentColor: NSColor
    private var selectedIcon: String
    private var selectedTint: String
    private var query = ""

    private let previewIcon = NSImageView()
    private let previewTitle = NSTextField(labelWithString: "")
    private let searchField = NSSearchField()
    private let swatchesStack = NSStackView()
    private let scrollView = NSScrollView()
    private let gridHost = FlippedView()

    private var swatchButtons: [(id: String, button: NSButton)] = []
    private var iconButtons: [(id: String, button: NSButton)] = []
    private var firstMatchingIconId: String?

    var onPreview: ((String, String) -> Void)?
    var onCommit: ((String, String) -> Void)?
    var onCancel: (() -> Void)?

    init(payload: IconPickerPayload) {
        self.payload = payload
        self.selectedIcon = payload.icon
        self.selectedTint = payload.tint
        self.accentColor = hexNSColor(payload.accent) ?? .controlAccentColor
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    override func loadView() {
        let root = NSView(frame: NSRect(x: 0, y: 0, width: 348, height: 432))
        root.appearance = NSAppearance(named: payload.dark ? .darkAqua : .aqua)
        view = root

        // Header: live preview + Use Defaults
        previewIcon.translatesAutoresizingMaskIntoConstraints = false
        previewIcon.imageScaling = .scaleNone
        root.addSubview(previewIcon)

        previewTitle.translatesAutoresizingMaskIntoConstraints = false
        previewTitle.stringValue = payload.title
        previewTitle.font = .systemFont(ofSize: 13.5, weight: .semibold)
        previewTitle.lineBreakMode = .byTruncatingTail
        previewTitle.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        root.addSubview(previewTitle)

        let resetBtn = NSButton(title: "Use Defaults", target: self, action: #selector(resetDefaults))
        resetBtn.translatesAutoresizingMaskIntoConstraints = false
        resetBtn.bezelStyle = .rounded
        resetBtn.controlSize = .small
        root.addSubview(resetBtn)

        // Search
        searchField.translatesAutoresizingMaskIntoConstraints = false
        searchField.placeholderString = "Search icons…"
        searchField.delegate = self
        searchField.setAccessibilityLabel("Search icons")
        root.addSubview(searchField)

        // Swatches
        swatchesStack.orientation = .horizontal
        swatchesStack.alignment = .centerY
        swatchesStack.spacing = 7
        swatchesStack.translatesAutoresizingMaskIntoConstraints = false
        buildSwatches()
        root.addSubview(swatchesStack)

        let sep1 = NSBox()
        sep1.boxType = .separator
        sep1.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(sep1)

        // Scrollable native SF Symbol grid
        let clip = TopIconClipView()
        clip.drawsBackground = false
        scrollView.contentView = clip
        scrollView.drawsBackground = false
        scrollView.borderType = .noBorder
        scrollView.hasVerticalScroller = true
        scrollView.autohidesScrollers = true
        scrollView.translatesAutoresizingMaskIntoConstraints = false
        gridHost.translatesAutoresizingMaskIntoConstraints = true
        scrollView.documentView = gridHost
        root.addSubview(scrollView)

        let sep2 = NSBox()
        sep2.boxType = .separator
        sep2.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(sep2)

        // Footer
        let cancelBtn = NSButton(title: "Cancel", target: self, action: #selector(cancelTapped))
        cancelBtn.translatesAutoresizingMaskIntoConstraints = false
        cancelBtn.bezelStyle = .rounded
        cancelBtn.keyEquivalent = "\u{1b}"

        let doneBtn = NSButton(title: "Done", target: self, action: #selector(doneTapped))
        doneBtn.translatesAutoresizingMaskIntoConstraints = false
        doneBtn.bezelStyle = .rounded
        doneBtn.keyEquivalent = "\r"

        root.addSubview(cancelBtn)
        root.addSubview(doneBtn)

        NSLayoutConstraint.activate([
            previewIcon.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 14),
            previewIcon.topAnchor.constraint(equalTo: root.topAnchor, constant: 14),
            previewIcon.widthAnchor.constraint(equalToConstant: 22),
            previewIcon.heightAnchor.constraint(equalToConstant: 22),

            previewTitle.leadingAnchor.constraint(equalTo: previewIcon.trailingAnchor, constant: 8),
            previewTitle.centerYAnchor.constraint(equalTo: previewIcon.centerYAnchor),
            previewTitle.trailingAnchor.constraint(lessThanOrEqualTo: resetBtn.leadingAnchor, constant: -8),

            resetBtn.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -14),
            resetBtn.centerYAnchor.constraint(equalTo: previewIcon.centerYAnchor),

            searchField.topAnchor.constraint(equalTo: previewIcon.bottomAnchor, constant: 10),
            searchField.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 14),
            searchField.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -14),

            swatchesStack.topAnchor.constraint(equalTo: searchField.bottomAnchor, constant: 10),
            swatchesStack.centerXAnchor.constraint(equalTo: root.centerXAnchor),
            swatchesStack.heightAnchor.constraint(equalToConstant: 24),

            sep1.topAnchor.constraint(equalTo: swatchesStack.bottomAnchor, constant: 10),
            sep1.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            sep1.trailingAnchor.constraint(equalTo: root.trailingAnchor),

            scrollView.topAnchor.constraint(equalTo: sep1.bottomAnchor, constant: 4),
            scrollView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            scrollView.bottomAnchor.constraint(equalTo: sep2.topAnchor, constant: -4),

            sep2.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            sep2.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            sep2.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -44),

            doneBtn.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -14),
            doneBtn.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -10),

            cancelBtn.trailingAnchor.constraint(equalTo: doneBtn.leadingAnchor, constant: -8),
            cancelBtn.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -10),
        ])

        rebuildGrid()
        updateSelectionVisuals()
    }

    override func viewDidAppear() {
        super.viewDidAppear()
        view.window?.makeFirstResponder(searchField)
    }

    private func currentTintColor() -> NSColor? {
        guard !selectedTint.isEmpty,
              let t = payload.tints.first(where: { $0.id == selectedTint }) else { return nil }
        return hexNSColor(payload.dark ? t.dark : t.light)
    }

    private func buildSwatches() {
        let noneBtn = makeSwatchButton(id: "", label: "No color", color: nil)
        swatchesStack.addArrangedSubview(noneBtn)
        swatchButtons.append(("", noneBtn))

        for t in payload.tints {
            let color = hexNSColor(payload.dark ? t.dark : t.light) ?? .labelColor
            let btn = makeSwatchButton(id: t.id, label: t.label, color: color)
            swatchesStack.addArrangedSubview(btn)
            swatchButtons.append((t.id, btn))
        }
    }

    private func makeSwatchButton(id: String, label: String, color: NSColor?) -> NSButton {
        let btn = NSButton()
        btn.translatesAutoresizingMaskIntoConstraints = false
        btn.isBordered = false
        btn.title = ""
        btn.wantsLayer = true
        btn.layer?.cornerRadius = 11
        btn.toolTip = label
        btn.setAccessibilityLabel(label)
        btn.target = self
        btn.action = #selector(swatchTapped(_:))
        btn.identifier = NSUserInterfaceItemIdentifier(id)

        if let color {
            btn.layer?.backgroundColor = color.cgColor
        } else {
            btn.layer?.backgroundColor = NSColor.clear.cgColor
            btn.image = NSImage(systemSymbolName: "circle.slash", accessibilityDescription: "No color")?
                .withSymbolConfiguration(.init(pointSize: 16, weight: .regular))
            btn.contentTintColor = .secondaryLabelColor
        }

        NSLayoutConstraint.activate([
            btn.widthAnchor.constraint(equalToConstant: 22),
            btn.heightAnchor.constraint(equalToConstant: 22),
        ])
        return btn
    }

    private func matches(_ item: IconPickerPayload.IconItem, words: [String]) -> Bool {
        guard !words.isEmpty else { return true }
        let hay = "\(item.label) \(item.keywords) \(item.id)".lowercased().split(whereSeparator: \.isWhitespace)
        return words.allSatisfy { w in hay.contains { $0.hasPrefix(w) } }
    }

    private func rebuildGrid() {
        for v in gridHost.subviews { v.removeFromSuperview() }
        iconButtons = []
        firstMatchingIconId = nil

        let words = query.lowercased().split(whereSeparator: \.isWhitespace).map(String.init)
        let padX: CGFloat = 14
        let cols = 8
        let cellSize: CGFloat = 36
        let gap: CGFloat = 4
        var y: CGFloat = 6

        for group in payload.groups {
            var items: [(id: String, label: String, symbolKey: String)] = []
            if group.name == "Columns" {
                let defItem = IconPickerPayload.IconItem(id: "", label: "Default", keywords: "reset usual")
                if matches(defItem, words: words) {
                    items.append(("", "Default", payload.defaultIcon))
                }
            }
            for it in group.items where matches(it, words: words) {
                items.append((it.id, it.label, it.id))
                if firstMatchingIconId == nil { firstMatchingIconId = it.id }
            }
            guard !items.isEmpty else { continue }

            let header = NSTextField(labelWithString: group.name)
            header.font = .systemFont(ofSize: 11, weight: .semibold)
            header.textColor = .secondaryLabelColor
            header.frame = NSRect(x: padX, y: y, width: 320, height: 16)
            gridHost.addSubview(header)
            y += 20

            for (idx, it) in items.enumerated() {
                let col = idx % cols
                let row = idx / cols
                let x = padX + CGFloat(col) * (cellSize + gap)
                let iy = y + CGFloat(row) * (cellSize + gap)

                let btn = NSButton(frame: NSRect(x: x, y: iy, width: cellSize, height: cellSize))
                btn.isBordered = false
                btn.title = ""
                btn.wantsLayer = true
                btn.layer?.cornerRadius = 7
                btn.image = SFSymbols.image(named: it.symbolKey, pointSize: 16)
                btn.imagePosition = .imageOnly
                btn.toolTip = it.label
                btn.setAccessibilityLabel(it.label)
                btn.identifier = NSUserInterfaceItemIdentifier(it.id)
                btn.target = self
                btn.action = #selector(iconTapped(_:))
                gridHost.addSubview(btn)
                iconButtons.append((it.id, btn))
            }
            let rowCount = (items.count + cols - 1) / cols
            y += CGFloat(rowCount) * (cellSize + gap) + 10
        }

        if iconButtons.isEmpty {
            let none = NSTextField(labelWithString: "No icons match.")
            none.font = .systemFont(ofSize: 12.5)
            none.textColor = .secondaryLabelColor
            none.alignment = .center
            none.frame = NSRect(x: 14, y: 36, width: 320, height: 20)
            gridHost.addSubview(none)
            y = 90
        }

        gridHost.frame = NSRect(x: 0, y: 0, width: 348, height: max(y + 8, 220))
        updateSelectionVisuals()
    }

    private func updateSelectionVisuals() {
        let tint = currentTintColor()
        let iconColor = tint ?? .labelColor
        previewIcon.image = SFSymbols.image(named: selectedIcon.isEmpty ? payload.defaultIcon : selectedIcon, pointSize: 17)
        previewIcon.contentTintColor = iconColor

        for (id, btn) in swatchButtons {
            let on = id == selectedTint
            btn.layer?.borderWidth = on ? 2.5 : 0
            btn.layer?.borderColor = (on ? NSColor.labelColor : NSColor.clear).cgColor
        }

        for (id, btn) in iconButtons {
            let on = id == selectedIcon
            btn.contentTintColor = on ? (tint ?? accentColor) : (tint?.withAlphaComponent(0.85) ?? .labelColor)
            btn.layer?.backgroundColor = (on ? accentColor.withAlphaComponent(0.18) : NSColor.clear).cgColor
            btn.layer?.borderWidth = on ? 1.5 : 0
            btn.layer?.borderColor = (on ? accentColor : NSColor.clear).cgColor
        }
    }

    @objc private func swatchTapped(_ sender: NSButton) {
        selectedTint = sender.identifier?.rawValue ?? ""
        updateSelectionVisuals()
        onPreview?(selectedIcon, selectedTint)
    }

    @objc private func iconTapped(_ sender: NSButton) {
        selectedIcon = sender.identifier?.rawValue ?? ""
        updateSelectionVisuals()
        onPreview?(selectedIcon, selectedTint)
    }

    @objc private func resetDefaults() {
        selectedIcon = ""
        selectedTint = ""
        updateSelectionVisuals()
        onPreview?(selectedIcon, selectedTint)
    }

    @objc private func cancelTapped() {
        onCancel?()
    }

    @objc private func doneTapped() {
        onCommit?(selectedIcon, selectedTint)
    }

    // MARK: - NSSearchFieldDelegate

    func controlTextDidChange(_ obj: Notification) {
        query = searchField.stringValue
        rebuildGrid()
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy commandSelector: Selector) -> Bool {
        if commandSelector == #selector(NSResponder.insertNewline(_:)) {
            if !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, let first = firstMatchingIconId {
                selectedIcon = first
                updateSelectionVisuals()
                onPreview?(selectedIcon, selectedTint)
            }
            onCommit?(selectedIcon, selectedTint)
            return true
        }
        if commandSelector == #selector(NSResponder.cancelOperation(_:)) {
            if !searchField.stringValue.isEmpty {
                searchField.stringValue = ""
                query = ""
                rebuildGrid()
            } else {
                onCancel?()
            }
            return true
        }
        return false
    }
}

// MARK: - Icon Picker Popover Controller

@MainActor
final class IconPickerController: NSObject, NSPopoverDelegate {
    private var popover: NSPopover?
    private var activeToken: Int?
    private var activeVid: String?
    private var committed = false

    var onAction: ((String, Int, String, String, String) -> Void)? // action, token, vid, icon, tint
    var isVisible: Bool { popover?.isShown == true }

    func show(json: String, anchor: NSView, preferredEdge: NSRectEdge) {
        guard let data = json.data(using: .utf8),
              let payload = try? JSONDecoder().decode(IconPickerPayload.self, from: data) else { return }

        if let old = popover {
            let oldToken = activeToken
            let oldVid = activeVid
            let oldCommitted = committed
            popover = nil
            activeToken = nil
            activeVid = nil
            committed = false
            old.delegate = nil
            old.performClose(nil)
            if !oldCommitted, let oldToken, let oldVid {
                onAction?("cancel", oldToken, oldVid, "", "")
            }
        }
        committed = false
        activeToken = payload.token
        activeVid = payload.vid

        let vc = IconPickerViewController(payload: payload)
        vc.onPreview = { [weak self] icon, tint in
            self?.onAction?("preview", payload.token, payload.vid, icon, tint)
        }
        vc.onCommit = { [weak self] icon, tint in
            guard let self else { return }
            self.committed = true
            self.onAction?("done", payload.token, payload.vid, icon, tint)
            self.popover?.performClose(nil)
        }
        vc.onCancel = { [weak self] in
            self?.close(commit: false)
        }

        let pop = NSPopover()
        pop.behavior = .transient
        pop.contentViewController = vc
        pop.contentSize = NSSize(width: 348, height: 432)
        pop.delegate = self
        popover = pop
        pop.show(relativeTo: anchor.bounds, of: anchor, preferredEdge: preferredEdge)
    }

    func close(commit: Bool) {
        if commit { committed = true }
        popover?.performClose(nil)
    }

    func popoverDidClose(_ notification: Notification) {
        guard (notification.object as? NSPopover) === popover else { return }
        let token = activeToken
        let vid = activeVid
        let didCommit = committed
        activeToken = nil
        activeVid = nil
        popover = nil
        committed = false
        if !didCommit, let token, let vid {
            onAction?("cancel", token, vid, "", "")
        }
    }
}
