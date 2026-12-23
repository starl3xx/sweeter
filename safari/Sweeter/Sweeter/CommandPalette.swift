//
//  CommandPalette.swift
//  Sweeter
//
//  Native floating Spotlight-style Command Palette (⇧⌘P): vibrant NSPanel
//  with fzf-style fuzzy matching, matched-character highlighting, recency
//  ordering, native SF Symbols, and keyboard navigation.
//

import Cocoa

// MARK: - Payload

struct CommandPalettePayload: Decodable {
    struct Item: Decodable {
        let id: String
        let title: String
        let group: String
        let keys: String?
        let icon: String?
        let enabled: Bool?
        let danger: Bool?
        let keywords: [String]?

        var isEnabled: Bool { enabled ?? true }
        var isDanger: Bool { danger ?? false }
    }

    let token: Int
    let dark: Bool
    let accent: String
    let onAccent: String
    let commands: [Item]
}

// MARK: - Fuzzy Matcher (matches extension/src/ui/palette.js tiers)

private enum PaletteRanker {
    struct Ranked {
        let item: CommandPalettePayload.Item
        let score: Double
        let hits: Set<Int>
    }

    private struct Folded {
        let chars: [Character]
        let origOffsets: [Int] // UTF-16 offset in original string
        let bonuses: [Double]
        let flat: String
    }

    private static let matchScore: Double = 16
    private static let gapStart: Double = 3
    private static let gapExtend: Double = 1
    private static let gapCap: Double = 12
    private static let bonusStart: Double = 10
    private static let bonusWord: Double = 8
    private static let bonusCamel: Double = 7
    private static let bonusRun: Double = 4
    private static let firstMult: Double = 2
    private static let leadPenalty: Double = 0.2
    private static let leadMax: Double = 20
    private static let tierExact: Double = 300
    private static let tierPrefix: Double = 200
    private static let tierWord: Double = 100
    private static let tierInside: Double = 50
    private static let keywordWeight: Double = 0.5
    private static let postSynonymRegex = try! NSRegularExpression(pattern: "\\b(re)?post(s|ed|ing)?\\b", options: .caseInsensitive)

    private static func synonymText(_ raw: String) -> String? {
        let ns = raw as NSString
        let matches = postSynonymRegex.matches(in: raw, range: NSRange(location: 0, length: ns.length))
        guard !matches.isEmpty else { return nil }
        let out = NSMutableString(string: raw)
        for m in matches.reversed() {
            let isRepost = m.range(at: 1).location != NSNotFound
            let suffix = m.range(at: 2).location != NSNotFound ? ns.substring(with: m.range(at: 2)) : ""
            out.replaceCharacters(in: m.range, with: (isRepost ? "retweet" : "tweet") + suffix)
        }
        return out as String
    }

    private static func fold(_ raw: String) -> Folded {
        var chars: [Character] = []
        var origOffsets: [Int] = []
        var bonuses: [Double] = []
        var flatParts: [Character] = []
        var offset = 0
        var prevOrig: Character?
        var prevFold: Character?

        for ch in raw {
            let folded = String(ch).folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
            let utf16Len = ch.utf16.count
            var first = true
            for fc in folded {
                var b: Double = 0
                if first {
                    if chars.isEmpty {
                        b = bonusStart
                    } else if let pf = prevFold, !pf.isLetter && !pf.isNumber {
                        b = bonusWord
                    } else if let po = prevOrig,
                              (po.isLowercase && ch.isUppercase) || (po.isLetter && ch.isNumber) {
                        b = bonusCamel
                    }
                    first = false
                }
                chars.append(fc)
                origOffsets.append(offset)
                bonuses.append(b)
                if fc.isLetter || fc.isNumber {
                    flatParts.append(fc)
                } else if flatParts.last != " " && !flatParts.isEmpty {
                    flatParts.append(" ")
                }
                prevFold = fc
            }
            if !folded.isEmpty { prevOrig = ch }
            offset += utf16Len
        }
        while flatParts.last == " " { flatParts.removeLast() }
        return Folded(chars: chars, origOffsets: origOffsets, bonuses: bonuses, flat: String(flatParts))
    }

    private static func match(query: [Character], qFlat: String, target: Folded) -> (score: Double, hits: Set<Int>)? {
        let m = query.count
        let n = target.chars.count
        guard m > 0, m <= n else { return nil }

        // Fast subsequence gate before DP
        var qi = 0
        for tc in target.chars where tc == query[qi] {
            qi += 1
            if qi == m { break }
        }
        guard qi == m else { return nil }

        let negInf = -Double.infinity
        var prev = Array(repeating: negInf, count: n)
        var prevRun = Array(repeating: 0.0, count: n)
        var back: [[Int]] = []
        back.reserveCapacity(max(0, m - 1))

        for j in 0..<n where target.chars[j] == query[0] {
            prev[j] = matchScore + target.bonuses[j] * firstMult - min(Double(j), leadMax) * leadPenalty
            prevRun[j] = target.bonuses[j]
        }

        let far = Int(ceil((gapCap - gapStart) / gapExtend)) + 1
        for i in 1..<m {
            var cur = Array(repeating: negInf, count: n)
            var run = Array(repeating: 0.0, count: n)
            var from = Array(repeating: -1, count: n)
            var farVal = negInf
            var farIdx = -1

            for j in 1..<n {
                let kf = j - 1 - far
                if kf >= 0 && prev[kf] > farVal {
                    farVal = prev[kf]
                    farIdx = kf
                }
                guard target.chars[j] == query[i] else { continue }
                var best = negInf
                if prev[j - 1] > negInf {
                    let r = max(prevRun[j - 1], target.bonuses[j])
                    best = prev[j - 1] + matchScore + max(r, bonusRun)
                    from[j] = j - 1
                    run[j] = r
                }
                var g = farIdx >= 0 ? farVal - gapCap : negInf
                var gk = farIdx
                let lo = max(0, j - far)
                if lo <= j - 2 {
                    for k in lo...(j - 2) where prev[k] > negInf {
                        let cost = min(gapStart + Double(j - k - 2) * gapExtend, gapCap)
                        let v = prev[k] - cost
                        if v > g {
                            g = v
                            gk = k
                        }
                    }
                }
                if gk >= 0 && g + matchScore + target.bonuses[j] > best {
                    best = g + matchScore + target.bonuses[j]
                    from[j] = gk
                    run[j] = target.bonuses[j]
                }
                cur[j] = best
            }
            back.append(from)
            prev = cur
            prevRun = run
        }

        var end = -1
        for j in 0..<n where prev[j] > negInf {
            if end < 0 || prev[j] > prev[end] { end = j }
        }
        guard end >= 0 else { return nil }

        var score = prev[end]
        var pos = Array(repeating: 0, count: m)
        pos[m - 1] = end
        if m > 1 {
            for i in stride(from: m - 1, through: 1, by: -1) {
                pos[i - 1] = back[i - 1][pos[i]]
            }
        }
        var hits = Set<Int>()
        for j in pos { hits.insert(target.origOffsets[j]) }

        if !qFlat.isEmpty {
            if target.flat == qFlat { score += tierExact }
            else if target.flat.hasPrefix(qFlat) { score += tierPrefix }
            else if (" " + target.flat).contains(" " + qFlat) { score += tierWord }
            else if target.flat.contains(qFlat) { score += tierInside }
        }
        return (score, hits)
    }

    static func rank(query: String, commands: [CommandPalettePayload.Item], recent: [String]) -> [Ranked] {
        var recency: [String: Int] = [:]
        for (idx, id) in recent.enumerated() where recency[id] == nil { recency[id] = idx }

        let foldedQuery = fold(query)
        let qChars = foldedQuery.chars.filter { !$0.isWhitespace }

        if qChars.isEmpty {
            return commands.enumerated().sorted { a, b in
                let ra = recency[a.element.id] ?? Int.max
                let rb = recency[b.element.id] ?? Int.max
                return ra != rb ? ra < rb : a.offset < b.offset
            }.map { Ranked(item: $0.element, score: 0, hits: []) }
        }

        var out: [(item: CommandPalettePayload.Item, score: Double, hits: Set<Int>, index: Int)] = []
        for (idx, cmd) in commands.enumerated() {
            let titleMatch = match(query: qChars, qFlat: foldedQuery.flat, target: fold(cmd.title))
            var bestScore = titleMatch?.score ?? -Double.infinity
            var kws = cmd.keywords ?? []
            if let titleAlt = synonymText(cmd.title) { kws.append(titleAlt) }
            for kw in cmd.keywords ?? [] {
                if let kwAlt = synonymText(kw) { kws.append(kwAlt) }
            }
            for kw in kws {
                if let km = match(query: qChars, qFlat: foldedQuery.flat, target: fold(kw)),
                   km.score * keywordWeight > bestScore {
                    bestScore = km.score * keywordWeight
                }
            }
            guard bestScore > -Double.infinity else { continue }
            out.append((cmd, bestScore, titleMatch?.hits ?? [], idx))
        }
        out.sort { a, b in
            if a.score != b.score { return a.score > b.score }
            let ra = recency[a.item.id] ?? Int.max
            let rb = recency[b.item.id] ?? Int.max
            if ra != rb { return ra < rb }
            return a.index < b.index
        }
        return out.map { Ranked(item: $0.item, score: $0.score, hits: $0.hits) }
    }
}

// MARK: - Floating Keyable Panel

private final class PalettePanel: NSPanel {
    var onCloseRequested: (() -> Void)?
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
    override func performClose(_ sender: Any?) {
        onCloseRequested?()
    }
}

private final class PaletteSurfaceView: NSView {
    var onResetPosition: (() -> Void)?
    override var mouseDownCanMoveWindow: Bool { true }

    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            onResetPosition?()
        } else {
            window?.performDrag(with: event)
        }
    }
}

private final class PaletteDragIconView: NSImageView {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

private final class PaletteDragLabel: NSTextField {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

// MARK: - Command Row Cell

private final class PaletteRowCell: NSTableCellView {
    private let iconView = NSImageView()
    private let titleLabel = NSTextField(labelWithString: "")
    private let groupLabel = NSTextField(labelWithString: "")
    private let keyPill = NSView()
    private let keyLabel = NSTextField(labelWithString: "")

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)

        iconView.translatesAutoresizingMaskIntoConstraints = false
        iconView.imageScaling = .scaleNone
        addSubview(iconView)

        titleLabel.translatesAutoresizingMaskIntoConstraints = false
        titleLabel.lineBreakMode = .byTruncatingTail
        titleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        addSubview(titleLabel)

        groupLabel.translatesAutoresizingMaskIntoConstraints = false
        groupLabel.font = .systemFont(ofSize: 11.5, weight: .regular)
        groupLabel.lineBreakMode = .byTruncatingTail
        groupLabel.setContentHuggingPriority(.required, for: .horizontal)
        groupLabel.setContentCompressionResistancePriority(.defaultHigh, for: .horizontal)
        groupLabel.widthAnchor.constraint(lessThanOrEqualToConstant: 140).isActive = true

        keyPill.translatesAutoresizingMaskIntoConstraints = false
        keyPill.wantsLayer = true
        keyPill.layer?.cornerRadius = 5

        keyLabel.translatesAutoresizingMaskIntoConstraints = false
        keyLabel.font = .monospacedSystemFont(ofSize: 11, weight: .medium)
        keyLabel.alignment = .center
        keyLabel.setContentHuggingPriority(.required, for: .horizontal)
        keyLabel.setContentCompressionResistancePriority(.required, for: .horizontal)
        keyPill.addSubview(keyLabel)

        let rightStack = NSStackView(views: [groupLabel, keyPill])
        rightStack.orientation = .horizontal
        rightStack.alignment = .centerY
        rightStack.spacing = 8
        rightStack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(rightStack)

        NSLayoutConstraint.activate([
            iconView.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 16),
            iconView.centerYAnchor.constraint(equalTo: centerYAnchor),
            iconView.widthAnchor.constraint(equalToConstant: 20),
            iconView.heightAnchor.constraint(equalToConstant: 20),

            titleLabel.leadingAnchor.constraint(equalTo: iconView.trailingAnchor, constant: 10),
            titleLabel.centerYAnchor.constraint(equalTo: centerYAnchor),

            rightStack.leadingAnchor.constraint(greaterThanOrEqualTo: titleLabel.trailingAnchor, constant: 10),
            rightStack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -18),
            rightStack.centerYAnchor.constraint(equalTo: centerYAnchor),

            keyPill.heightAnchor.constraint(equalToConstant: 20),
            keyLabel.leadingAnchor.constraint(equalTo: keyPill.leadingAnchor, constant: 6),
            keyLabel.trailingAnchor.constraint(equalTo: keyPill.trailingAnchor, constant: -6),
            keyLabel.centerYAnchor.constraint(equalTo: keyPill.centerYAnchor),
        ])
    }

    required init?(coder: NSCoder) { fatalError() }

    func configure(ranked: PaletteRanker.Ranked, selected: Bool, accent: NSColor, onAccent: NSColor) {
        let cmd = ranked.item
        let enabled = cmd.isEnabled

        if let iconName = cmd.icon, !iconName.isEmpty {
            iconView.image = SFSymbols.image(named: iconName, pointSize: 14)
        } else {
            iconView.image = SFSymbols.image(named: "command", pointSize: 13)
        }

        let baseColor: NSColor
        if !enabled {
            baseColor = .tertiaryLabelColor
        } else if selected {
            baseColor = onAccent
        } else if cmd.isDanger {
            baseColor = .systemRed
        } else {
            baseColor = .labelColor
        }

        iconView.contentTintColor = selected ? onAccent : (cmd.isDanger ? .systemRed : (enabled ? .secondaryLabelColor : .tertiaryLabelColor))

        let attr = NSMutableAttributedString(string: cmd.title, attributes: [
            .font: NSFont.systemFont(ofSize: 13.5, weight: .regular),
            .foregroundColor: baseColor,
        ])
        let highlightColor: NSColor = selected ? onAccent : (cmd.isDanger ? .systemRed : accent)
        let ns = cmd.title as NSString
        for idx in ranked.hits where idx >= 0 && idx < ns.length {
            let range = ns.rangeOfComposedCharacterSequence(at: idx)
            attr.addAttributes([
                .font: NSFont.systemFont(ofSize: 13.5, weight: .semibold),
                .foregroundColor: highlightColor,
            ], range: range)
        }
        titleLabel.attributedStringValue = attr

        groupLabel.stringValue = cmd.group
        groupLabel.textColor = selected ? onAccent.withAlphaComponent(0.78) : .secondaryLabelColor

        if let keys = cmd.keys, !keys.isEmpty {
            keyPill.isHidden = false
            keyLabel.stringValue = keys
            keyLabel.textColor = selected ? onAccent : .secondaryLabelColor
            keyPill.layer?.backgroundColor = (selected ? onAccent.withAlphaComponent(0.20) : NSColor.labelColor.withAlphaComponent(0.08)).cgColor
        } else {
            keyPill.isHidden = true
        }
    }
}

private final class PaletteRowView: NSTableRowView {
    var accentColor: NSColor = .controlAccentColor

    override func drawSelection(in dirtyRect: NSRect) {
        guard selectionHighlightStyle != .none else { return }
        let rect = bounds.insetBy(dx: 8, dy: 1)
        let path = NSBezierPath(roundedRect: rect, xRadius: 7, yRadius: 7)
        accentColor.setFill()
        path.fill()
    }

    override var isEmphasized: Bool {
        get { true }
        set {}
    }
}

// MARK: - Command Palette Controller

@MainActor
final class CommandPaletteController: NSObject, NSTableViewDataSource, NSTableViewDelegate, NSTextFieldDelegate, NSWindowDelegate {
    private static let maxRows = 50
    private static let maxRecent = 20
    private static let panelWidth: CGFloat = 560
    private static let rowHeight: CGFloat = 34

    private let panel: PalettePanel
    private let surfaceView = PaletteSurfaceView()
    private let searchIcon = PaletteDragIconView()
    private let searchField = NSTextField()
    private let divider = NSView()
    private let scrollView = NSScrollView()
    private let tableView = NSTableView()
    private let emptyLabel = PaletteDragLabel(labelWithString: "No matching commands")
    private let footerDivider = NSView()
    private let footerLabel = PaletteDragLabel(labelWithString: "↑↓ Navigate   ↩ Run   Esc Close")

    private var commands: [CommandPalettePayload.Item] = []
    private var ranked: [PaletteRanker.Ranked] = []
    private var recentIds: [String] = []
    private var accentColor: NSColor = .controlAccentColor
    private var onAccentColor: NSColor = .white
    private var closing = false
    private var positioning = false
    private var userTopLeft: NSPoint?
    private var activeToken = 0
    private weak var parentWindow: NSWindow?

    var onRun: ((Int, String) -> Void)?
    var onClose: ((Int) -> Void)?
    var isVisible: Bool { panel.isVisible }
    var window: NSWindow { panel }

    override init() {
        panel = PalettePanel(
            contentRect: NSRect(x: 0, y: 0, width: Self.panelWidth, height: 380),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        super.init()
        configurePanel()
        buildUI()
    }

    private func configurePanel() {
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.isMovable = true
        panel.isMovableByWindowBackground = true
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = true
        panel.isReleasedWhenClosed = false
        panel.isRestorable = false
        panel.hidesOnDeactivate = true
        panel.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        panel.delegate = self
        panel.onCloseRequested = { [weak self] in self?.close(restoreParent: true) }
    }

    private static func roundedMask(radius: CGFloat) -> NSImage {
        let edge = radius * 2 + 1
        let img = NSImage(size: NSSize(width: edge, height: edge), flipped: false) { rect in
            NSColor.black.setFill()
            NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
            return true
        }
        img.capInsets = NSEdgeInsets(top: radius, left: radius, bottom: radius, right: radius)
        img.resizingMode = .stretch
        return img
    }

    private func buildUI() {
        surfaceView.onResetPosition = { [weak self] in self?.resetPosition() }
        surfaceView.translatesAutoresizingMaskIntoConstraints = false
        if #available(macOS 26.0, *) {
            let glass = NSGlassEffectView()
            glass.style = .regular
            glass.cornerRadius = 16
            glass.contentView = surfaceView
            panel.contentView = glass
        } else {
            let vfx = NSVisualEffectView()
            vfx.material = .hudWindow
            vfx.blendingMode = .behindWindow
            vfx.state = .active
            vfx.maskImage = Self.roundedMask(radius: 14)
            vfx.wantsLayer = true
            vfx.layer?.cornerRadius = 14
            vfx.layer?.masksToBounds = true
            vfx.layer?.borderWidth = 1
            vfx.layer?.borderColor = NSColor.labelColor.withAlphaComponent(0.12).cgColor
            vfx.addSubview(surfaceView)
            NSLayoutConstraint.activate([
                surfaceView.leadingAnchor.constraint(equalTo: vfx.leadingAnchor),
                surfaceView.trailingAnchor.constraint(equalTo: vfx.trailingAnchor),
                surfaceView.topAnchor.constraint(equalTo: vfx.topAnchor),
                surfaceView.bottomAnchor.constraint(equalTo: vfx.bottomAnchor),
            ])
            panel.contentView = vfx
        }

        searchIcon.translatesAutoresizingMaskIntoConstraints = false
        searchIcon.image = SFSymbols.image(named: "search", pointSize: 16, weight: .medium)
        searchIcon.contentTintColor = .secondaryLabelColor
        surfaceView.addSubview(searchIcon)

        searchField.translatesAutoresizingMaskIntoConstraints = false
        searchField.isBordered = false
        searchField.drawsBackground = false
        searchField.focusRingType = .none
        searchField.font = .systemFont(ofSize: 16, weight: .regular)
        searchField.placeholderString = "Type a command…"
        searchField.delegate = self
        searchField.setAccessibilityLabel("Command palette search")
        surfaceView.addSubview(searchField)

        divider.translatesAutoresizingMaskIntoConstraints = false
        divider.wantsLayer = true
        divider.layer?.backgroundColor = NSColor.separatorColor.cgColor
        surfaceView.addSubview(divider)

        let col = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("cmd"))
        col.width = Self.panelWidth
        col.resizingMask = .autoresizingMask
        tableView.addTableColumn(col)
        tableView.style = .plain
        tableView.columnAutoresizingStyle = .firstColumnOnlyAutoresizingStyle
        tableView.headerView = nil
        tableView.backgroundColor = .clear
        tableView.intercellSpacing = NSSize(width: 0, height: 0)
        tableView.rowHeight = Self.rowHeight
        tableView.selectionHighlightStyle = .regular
        tableView.allowsEmptySelection = true
        tableView.allowsMultipleSelection = false
        tableView.dataSource = self
        tableView.delegate = self
        tableView.target = self
        tableView.action = #selector(rowClicked)

        scrollView.translatesAutoresizingMaskIntoConstraints = false
        scrollView.drawsBackground = false
        scrollView.borderType = .noBorder
        scrollView.scrollerStyle = .overlay
        scrollView.hasVerticalScroller = true
        scrollView.autohidesScrollers = true
        scrollView.documentView = tableView
        surfaceView.addSubview(scrollView)

        emptyLabel.translatesAutoresizingMaskIntoConstraints = false
        emptyLabel.font = .systemFont(ofSize: 13)
        emptyLabel.textColor = .secondaryLabelColor
        emptyLabel.alignment = .center
        emptyLabel.isHidden = true
        surfaceView.addSubview(emptyLabel)

        footerDivider.translatesAutoresizingMaskIntoConstraints = false
        footerDivider.wantsLayer = true
        footerDivider.layer?.backgroundColor = NSColor.separatorColor.cgColor
        surfaceView.addSubview(footerDivider)

        footerLabel.translatesAutoresizingMaskIntoConstraints = false
        footerLabel.font = .systemFont(ofSize: 11)
        footerLabel.textColor = .tertiaryLabelColor
        surfaceView.addSubview(footerLabel)

        NSLayoutConstraint.activate([
            searchIcon.leadingAnchor.constraint(equalTo: surfaceView.leadingAnchor, constant: 16),
            searchIcon.topAnchor.constraint(equalTo: surfaceView.topAnchor, constant: 15),
            searchIcon.widthAnchor.constraint(equalToConstant: 20),
            searchIcon.heightAnchor.constraint(equalToConstant: 20),

            searchField.leadingAnchor.constraint(equalTo: searchIcon.trailingAnchor, constant: 10),
            searchField.trailingAnchor.constraint(equalTo: surfaceView.trailingAnchor, constant: -16),
            searchField.centerYAnchor.constraint(equalTo: searchIcon.centerYAnchor),

            divider.topAnchor.constraint(equalTo: surfaceView.topAnchor, constant: 49),
            divider.leadingAnchor.constraint(equalTo: surfaceView.leadingAnchor),
            divider.trailingAnchor.constraint(equalTo: surfaceView.trailingAnchor),
            divider.heightAnchor.constraint(equalToConstant: 1),

            scrollView.topAnchor.constraint(equalTo: divider.bottomAnchor, constant: 4),
            scrollView.leadingAnchor.constraint(equalTo: surfaceView.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: surfaceView.trailingAnchor),
            scrollView.bottomAnchor.constraint(equalTo: footerDivider.topAnchor, constant: -4),

            emptyLabel.centerXAnchor.constraint(equalTo: scrollView.centerXAnchor),
            emptyLabel.centerYAnchor.constraint(equalTo: scrollView.centerYAnchor),

            footerDivider.leadingAnchor.constraint(equalTo: surfaceView.leadingAnchor),
            footerDivider.trailingAnchor.constraint(equalTo: surfaceView.trailingAnchor),
            footerDivider.bottomAnchor.constraint(equalTo: surfaceView.bottomAnchor, constant: -28),
            footerDivider.heightAnchor.constraint(equalToConstant: 1),

            footerLabel.leadingAnchor.constraint(equalTo: surfaceView.leadingAnchor, constant: 14),
            footerLabel.centerYAnchor.constraint(equalTo: surfaceView.bottomAnchor, constant: -14),
        ])
    }

    func show(json: String, relativeTo parent: NSWindow?) {
        guard let data = json.data(using: .utf8),
              let payload = try? JSONDecoder().decode(CommandPalettePayload.self, from: data) else { return }

        panel.appearance = NSAppearance(named: payload.dark ? .darkAqua : .aqua)
        if let vfx = panel.contentView as? NSVisualEffectView {
            vfx.layer?.borderColor = (payload.dark ? NSColor.white.withAlphaComponent(0.14) : NSColor.black.withAlphaComponent(0.12)).cgColor
        }
        accentColor = ViewController.cssColor(payload.accent) ?? .controlAccentColor
        onAccentColor = ViewController.cssColor(payload.onAccent) ?? .white
        commands = payload.commands
        searchField.stringValue = ""
        refreshResults()

        let visibleRows = min(10, max(1, ranked.count))
        let height: CGFloat = 50 + CGFloat(visibleRows) * Self.rowHeight + 12 + 29
        let origin = targetOrigin(height: height, parent: parent)

        closing = false
        activeToken = payload.token
        parentWindow = parent
        positioning = true
        panel.setFrame(NSRect(origin: origin, size: NSSize(width: Self.panelWidth, height: height)), display: true)
        positioning = false
        tableView.sizeLastColumnToFit()
        panel.invalidateShadow()
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(searchField)
    }

    private func clamp(_ origin: NSPoint, height: CGFloat, to screen: NSScreen?) -> NSPoint {
        guard let vf = screen?.visibleFrame else { return origin }
        return NSPoint(
            x: max(vf.minX + 12, min(origin.x, vf.maxX - Self.panelWidth - 12)),
            y: max(vf.minY + 12, min(origin.y, vf.maxY - height - 12))
        )
    }

    private func centeredOrigin(height: CGFloat, parent: NSWindow?) -> NSPoint {
        if let parent {
            let pf = parent.frame
            let raw = NSPoint(x: pf.midX - Self.panelWidth / 2, y: pf.maxY - height - min(110, pf.height * 0.14))
            return clamp(raw, height: height, to: parent.screen ?? NSScreen.main)
        }
        if let screen = NSScreen.main {
            let vf = screen.visibleFrame
            return clamp(NSPoint(x: vf.midX - Self.panelWidth / 2, y: vf.maxY - height - 140), height: height, to: screen)
        }
        return .zero
    }

    private func targetOrigin(height: CGFloat, parent: NSWindow?) -> NSPoint {
        if let saved = userTopLeft {
            let topBar = NSRect(x: saved.x, y: saved.y - 50, width: Self.panelWidth, height: 50)
            let screen = NSScreen.screens
                .map { screen -> (NSScreen, CGFloat) in
                    let overlap = screen.frame.intersection(topBar)
                    let area = overlap.isNull ? 0 : overlap.width * overlap.height
                    return (screen, area)
                }
                .filter { $0.1 > 0 }
                .max(by: { $0.1 < $1.1 })?.0
            if let screen {
                let raw = NSPoint(x: saved.x, y: saved.y - height)
                return clamp(raw, height: height, to: screen)
            }
        }
        return centeredOrigin(height: height, parent: parent)
    }

    private func resetPosition() {
        userTopLeft = nil
        let origin = centeredOrigin(height: panel.frame.height, parent: parentWindow)
        positioning = true
        panel.setFrameOrigin(origin)
        positioning = false
    }

    func close(restoreParent: Bool = false, notify: Bool = true) {
        guard !closing else { return }
        let wasVisible = panel.isVisible
        let tok = activeToken
        closing = true
        panel.orderOut(nil)
        if restoreParent, let p = parentWindow, p.isVisible {
            p.makeKeyAndOrderFront(nil)
        }
        closing = false
        if wasVisible && notify && tok > 0 { onClose?(tok) }
    }

    private func refreshResults() {
        let all = PaletteRanker.rank(query: searchField.stringValue, commands: commands, recent: recentIds)
        ranked = Array(all.prefix(Self.maxRows))
        let empty = ranked.isEmpty
        emptyLabel.isHidden = !empty
        scrollView.isHidden = empty
        tableView.reloadData()
        if let first = ranked.firstIndex(where: { $0.item.isEnabled }) {
            tableView.selectRowIndexes(IndexSet(integer: first), byExtendingSelection: false)
            tableView.scrollRowToVisible(first)
        } else {
            tableView.deselectAll(nil)
        }
    }

    private func moveSelection(by delta: Int) {
        guard !ranked.isEmpty else { return }
        let start = tableView.selectedRow
        let count = ranked.count
        var idx = start < 0 ? (delta > 0 ? 0 : count - 1) : start
        for _ in 0..<count {
            idx = (idx + delta + count) % count
            if ranked[idx].item.isEnabled {
                tableView.selectRowIndexes(IndexSet(integer: idx), byExtendingSelection: false)
                tableView.scrollRowToVisible(idx)
                return
            }
        }
    }

    private func runSelected() {
        let row = tableView.selectedRow
        guard row >= 0, row < ranked.count else { return }
        let item = ranked[row].item
        guard item.isEnabled else { return }
        recentIds.removeAll { $0 == item.id }
        recentIds.insert(item.id, at: 0)
        if recentIds.count > Self.maxRecent { recentIds.removeLast() }
        let tok = activeToken
        close(restoreParent: true, notify: false)
        if tok > 0 { onRun?(tok, item.id) }
    }

    @objc private func rowClicked() {
        let row = tableView.clickedRow
        guard row >= 0, row < ranked.count, ranked[row].item.isEnabled else { return }
        tableView.selectRowIndexes(IndexSet(integer: row), byExtendingSelection: false)
        runSelected()
    }

    // MARK: - NSTextFieldDelegate

    func controlTextDidChange(_ obj: Notification) {
        refreshResults()
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy commandSelector: Selector) -> Bool {
        switch commandSelector {
        case #selector(NSResponder.moveDown(_:)):
            moveSelection(by: 1)
            return true
        case #selector(NSResponder.moveUp(_:)):
            moveSelection(by: -1)
            return true
        case #selector(NSResponder.insertNewline(_:)):
            runSelected()
            return true
        case #selector(NSResponder.cancelOperation(_:)):
            close(restoreParent: true)
            return true
        case #selector(NSResponder.insertTab(_:)), #selector(NSResponder.insertBacktab(_:)):
            return true
        default:
            return false
        }
    }

    // MARK: - NSWindowDelegate

    func windowDidMove(_ notification: Notification) {
        guard !positioning, panel.isVisible else { return }
        userTopLeft = NSPoint(x: panel.frame.minX, y: panel.frame.maxY)
    }

    func windowDidResignKey(_ notification: Notification) {
        close()
    }

    // MARK: - NSTableViewDataSource / Delegate

    func numberOfRows(in tableView: NSTableView) -> Int {
        ranked.count
    }

    func tableView(_ tableView: NSTableView, rowViewForRow row: Int) -> NSTableRowView? {
        let rv = PaletteRowView()
        rv.accentColor = accentColor
        return rv
    }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        let id = NSUserInterfaceItemIdentifier("PaletteRowCell")
        let cell = (tableView.makeView(withIdentifier: id, owner: nil) as? PaletteRowCell) ?? {
            let c = PaletteRowCell()
            c.identifier = id
            return c
        }()
        let isSelected = tableView.selectedRow == row
        cell.configure(ranked: ranked[row], selected: isSelected, accent: accentColor, onAccent: onAccentColor)
        return cell
    }

    func tableView(_ tableView: NSTableView, shouldSelectRow row: Int) -> Bool {
        row >= 0 && row < ranked.count && ranked[row].item.isEnabled
    }

    func tableViewSelectionDidChange(_ notification: Notification) {
        for row in 0..<ranked.count {
            if let cell = tableView.view(atColumn: 0, row: row, makeIfNecessary: false) as? PaletteRowCell {
                cell.configure(ranked: ranked[row], selected: tableView.selectedRow == row, accent: accentColor, onAccent: onAccentColor)
            }
        }
    }
}
