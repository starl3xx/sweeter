//
//  SettingsWindow.swift
//  Sweeter
//
//  Settings as a Mac settings window: a toolbar of panes, each a grouped
//  form, drawn from the rows the page describes (app.js PREF_ROWS) and its
//  filters, mutes and layouts. The page stays the owner of every setting:
//  each change goes to it (Sweeter.native.prefs, app.js prefsDo), and while
//  the window is open the page pushes every change back (prefsChanged), so
//  the menus, the palette and this window always agree.
//

import Cocoa
import Combine
import SwiftUI
import UniformTypeIdentifiers

// MARK: - The page's snapshot

/// A setting's value as the page stores it.
enum JValue: Decodable, Equatable {
    case string(String), number(Double), bool(Bool), null

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let n = try? c.decode(Double.self) { self = .number(n) }
        else if let s = try? c.decode(String.self) { self = .string(s) }
        else { self = .null }
    }

    var any: Any {
        switch self {
        case .string(let s): return s
        case .number(let n): return n
        case .bool(let b): return b
        case .null: return NSNull()
        }
    }
}

/// One row of PREF_ROWS: select, tiles, check, range, size, swatches, sep
/// or head.
struct PrefRow: Decodable {
    let k: String
    let key: String?
    let label: String?
    let opts: [[String]]?
    let text: String?
    let note: String?
    let min: Double?
    let max: Double?
    let step: Double?
    let unit: String?
    let btn: [String]?
    /// tiles: the drawings bring their own colors (else they are one ink).
    let color: Bool?
    /// size: a drawing for each step, from min to max (art.js, SVG).
    let arts: [String]?
}

struct Accent: Decodable {
    let id: String
    let name: String
    let color: String
}

struct RuleItem: Codable {
    let k: String
    let not: Bool
}

struct FilterItem: Decodable, Identifiable {
    let id: String
    let name: String
    let desc: String
    let key: String
    let include: String
    let exclude: String
    let match: String
    let rules: [RuleItem]
    /// At least so many: "like", "repost", "reply" (absent before 0.24).
    let min: [String: Int]?
    let langs: String?
}

struct MuteItem: Decodable, Identifiable {
    let id: String
    let label: String
    let expiry: String
    /// Loaded posts it hides now (absent before 0.24).
    let hits: Int?
}

struct LayoutItem: Decodable, Identifiable {
    let name: String
    let date: String
    var id: String { name }
}

struct PrefsSnapshot: Decodable {
    let version: String
    let values: [String: JValue]
    let rows: [String: [PrefRow]]
    let accents: [Accent]
    let hints: [String: String]
    let filters: [FilterItem]
    let criteria: [[String]]
    let mutes: [MuteItem]
    let durations: [[String]]
    let layouts: [LayoutItem]
    let keys: [[String]]
}

// MARK: - Model

/// What the window shows, kept in step with the page.
final class SettingsModel: ObservableObject {
    @Published var snap: PrefsSnapshot?
    @Published var values: [String: JValue] = [:]
    /// Set when the window opens on Mutes (app.js openPrefsTab('mutes')).
    @Published var focusMute = false
    /// Sends one request to the page: (op, arg, reply). The reply is the
    /// page's JSON text, or nil when X Pro's page is not open.
    var send: (String, Any?, @escaping (Any?) -> Void) -> Void = { _, _, done in done(nil) }
    /// With two accounts, whose settings these are ("" with one).
    @Published var account = ""
    /// The first account's name, in the second's Settings, which leaves the
    /// whole app's settings to it ("" in the first's).
    @Published var appSettingsIn = ""
    /// Brings the account's deck forward.
    var showDeck: () -> Void = {}

    func apply(json: String) {
        guard let data = json.data(using: .utf8), let s = try? JSONDecoder().decode(PrefsSnapshot.self, from: data) else { return }
        snap = s
        values = s.values
    }

    /// A change, shown at once and sent to the page, which saves it and
    /// pushes the result back.
    func set(_ key: String, _ value: JValue) {
        values[key] = value
        send("set", ["key": key, "value": value.any]) { _ in }
    }

    /// A request whose reply is { ok, msg }.
    func run(_ op: String, _ arg: Any?, done: @escaping (Bool, String) -> Void = { _, _ in }) {
        send(op, arg) { reply in
            guard let text = reply as? String, let data = text.data(using: .utf8),
                  let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return done(false, "") }
            done(o["ok"] as? Bool ?? false, o["msg"] as? String ?? "")
        }
    }

    func bool(_ key: String) -> Binding<Bool> {
        Binding(get: { if case .bool(let b) = self.values[key] { return b } else { return false } },
                set: { self.set(key, .bool($0)) })
    }

    func string(_ key: String) -> Binding<String> {
        Binding(get: { if case .string(let s) = self.values[key] { return s } else { return "" } },
                set: { self.set(key, .string($0)) })
    }

    /// Rounded to `step` here, as the page would, so a dragged thumb never
    /// jumps back to the page's rounding.
    func number(_ key: String, fallback: Double, step: Double = 1) -> Binding<Double> {
        Binding(get: { if case .number(let n) = self.values[key] { return n } else { return fallback } },
                set: { v in
                    let rounded = step > 0 ? (v / step).rounded() * step : v
                    if case .number(let n) = self.values[key], n == rounded { return }
                    self.set(key, .number(rounded))
                })
    }

    var hint: [String: String] { snap?.hints ?? [:] }
}

// MARK: - Window

/// The Settings window (⌘,, the sidebar's gear, and every "Settings ▸ …"
/// link in the page): one per app, reopened where it was.
final class SettingsWindowController: NSWindowController, NSWindowDelegate {
    static let shared = SettingsWindowController()
    /// The window exists (so a page reload may need to reach it).
    private(set) static var made = false
    let model = SettingsModel()
    /// The account whose settings are shown: changes go to its page only.
    private(set) weak var deck: ViewController?
    private static let panes: [(id: String, title: String, symbol: String)] = [
        ("general", "General", "gearshape"),
        ("media", "Media", "photo"),
        ("filters", "Filters & Mutes", "line.3.horizontal.decrease.circle"),
        ("layouts", "Layouts", "rectangle.3.group"),
        ("keys", "Keyboard", "keyboard"),
        ("extras", "Extras", "sparkles"),
    ]

    private final class SettingsTabs: NSTabViewController {
        var onSelect: ((String) -> Void)?
        override func tabView(_ tabView: NSTabView, didSelect tabViewItem: NSTabViewItem?) {
            super.tabView(tabView, didSelect: tabViewItem)
            if let title = tabViewItem?.label { onSelect?(title) }
        }
    }

    private let tabs = SettingsTabs()

    private init() {
        tabs.tabStyle = .toolbar
        let window = NSWindow(contentViewController: tabs)
        super.init(window: window)
        for p in Self.panes {
            let host = NSHostingController(rootView: SettingsPane(pane: p.id, model: model))
            host.sizingOptions = [.preferredContentSize]
            let item = NSTabViewItem(viewController: host)
            item.label = p.title
            item.image = NSImage(systemSymbolName: p.symbol, accessibilityDescription: p.title)
            item.identifier = p.id
            tabs.addTabViewItem(item)
        }
        tabs.onSelect = { [weak window] title in
            window?.title = title
        }
        window.title = Self.panes.first?.title ?? "Settings"
        window.styleMask = [.titled, .closable, .miniaturizable]
        window.toolbarStyle = .preference
        window.tabbingMode = .disallowed
        window.isRestorable = false
        window.setFrameAutosaveName("SweeterSettings")
        window.delegate = self
        Self.made = true
        model.send = { op, arg, done in
            guard let vc = SettingsWindowController.shared.deck else { return done(nil) }
            vc.prefs(op, arg, done: done)
        }
        model.showDeck = { SettingsWindowController.shared.deck?.showWindow() }
    }

    required init?(coder: NSCoder) { nil }

    /// Opens on a pane ("" keeps the last one; "mutes" is Filters & Mutes,
    /// with the mute field ready).
    func show(tab: String, for vc: ViewController?) {
        if deck !== vc {
            model.send("watch", false) { _ in }
            deck = vc
            // Nothing of the other account's stays to be changed by mistake.
            model.snap = nil
            model.values = [:]
        }
        nameOwner()
        let id = tab == "mutes" ? "filters" : tab
        if let i = Self.panes.firstIndex(where: { $0.id == id }) {
            tabs.selectedTabViewItemIndex = i
            window?.title = Self.panes[i].title
        }
        model.send("watch", true) { _ in }
        model.send("snapshot", nil) { [weak self] reply in
            guard let self, self.deck === vc else { return }
            if let text = reply as? String { self.model.apply(json: text) }
            if tab == "mutes" { self.model.focusMute = true }
            if #available(macOS 14, *) { NSApp.activate() } else { NSApp.activate(ignoringOtherApps: true) }
            self.showWindow(nil)
            self.window?.makeKeyAndOrderFront(nil)
        }
    }

    /// The page (re)mounted: X Pro finished loading after the window
    /// opened, or Reload X Pro started a new page that knows nothing of it.
    /// An open window asks again for the snapshot and the changes.
    func pageMounted(_ vc: ViewController) {
        guard window?.isVisible == true, vc === deck else { return }
        model.send("watch", true) { _ in }
        model.send("snapshot", nil) { [weak self] reply in
            if let text = reply as? String, self?.deck === vc { self?.model.apply(json: text) }
        }
    }

    func nameOwner() {
        guard let deck else { return }
        let label = Accounts.second == nil ? "" : deck.account.name
        model.account = label
        model.appSettingsIn = deck.account.isFirst ? "" : Account.first.name
        window?.subtitle = label
    }

    /// Its account is being removed.
    func forget(_ vc: ViewController) {
        guard deck === vc else { return }
        window?.close()
        deck = nil
        model.snap = nil
        model.values = [:]
    }

    func windowWillClose(_ notification: Notification) {
        model.send("watch", false) { _ in }
    }
}

// MARK: - Panes

struct SettingsPane: View {
    let pane: String
    @ObservedObject var model: SettingsModel

    var body: some View {
        VStack(spacing: 0) {
            pane(model.snap != nil)
        }
        .frame(width: 600, height: Self.height[pane] ?? 460)
    }

    private func pane(_ ready: Bool) -> some View {
        Group {
            if !ready {
                Text("Settings are here once X Pro is open in Sweeter.")
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                switch pane {
                case "filters": FiltersPane(model: model)
                case "layouts": LayoutsPane(model: model)
                case "keys": KeysPane(model: model)
                default: RowsPane(model: model, rows: model.snap?.rows[pane] ?? [], appSettings: pane == "general")
                }
            }
        }
    }

    static let height: [String: CGFloat] = ["general": 660, "media": 660, "filters": 620, "layouts": 420, "keys": 600, "extras": 260]
}

/// General, Media and Extras: PREF_ROWS as grouped sections (a "sep"
/// starts a new one, a "head" a titled one).
struct RowsPane: View {
    @ObservedObject var model: SettingsModel
    let rows: [PrefRow]
    var appSettings = false

    private var sections: [(title: String?, rows: [PrefRow])] {
        var out: [(title: String?, rows: [PrefRow])] = [(nil, [])]
        for r in rows {
            if r.k == "sep" || r.k == "head" {
                out.append((r.k == "head" ? r.label : nil, []))
            } else {
                out[out.count - 1].rows.append(r)
            }
        }
        return out.filter { !$0.rows.isEmpty }
    }

    var body: some View {
        Form {
            ForEach(Array(sections.enumerated()), id: \.offset) { _, section in
                Section {
                    ForEach(Array(section.rows.enumerated()), id: \.offset) { _, row in
                        PrefRowView(model: model, row: row)
                    }
                } header: {
                    if let title = section.title { Text(title) }
                }
            }
            if appSettings, !model.appSettingsIn.isEmpty {
                Text("The menu bar, the browsers links open in, updates, and usage data are for the whole app. They’re in Settings for \(model.appSettingsIn).")
                    .foregroundStyle(.secondary)
            }
        }
        .formStyle(.grouped)
    }
}

/// A title, and the row's note under it as macOS draws a subtitle.
@ViewBuilder func titled(_ title: String, _ note: String?) -> some View {
    Text(title)
    if let note, !note.isEmpty { Text(note) }
}

/// A row's own button, and what the page says it did (if anything).
struct RunButton: View {
    let model: SettingsModel
    let title: String
    let command: String
    @State private var said = ""

    var body: some View {
        HStack {
            Button(title) {
                model.run("run", command) { ok, msg in
                    guard ok, !msg.isEmpty else { return }
                    said = msg
                    AccessibilityNotification.Announcement(msg).post()
                }
            }
            Text(said).foregroundStyle(.secondary)
        }
        .task(id: said) {
            guard !said.isEmpty else { return }
            try? await Task.sleep(for: .seconds(4))
            if !Task.isCancelled { said = "" }
        }
    }
}

struct PrefRowView: View {
    @ObservedObject var model: SettingsModel
    let row: PrefRow

    var body: some View {
        let key = row.key ?? ""
        switch row.k {
        case "select":
            Picker(selection: model.string(key)) {
                ForEach(row.opts ?? [], id: \.self) { o in Text(o.count > 1 ? o[1] : o[0]).tag(o[0]) }
            } label: {
                titled(row.label ?? "", row.note)
            }
        case "browser":
            // The browsers on this Mac; the row's one option names ''.
            let chosen = model.string(key).wrappedValue
            Picker(selection: model.string(key)) {
                Text(row.opts?.first?.last ?? "Default browser").tag("")
                Divider()
                ForEach(LinkOpener.browsers, id: \.id) { b in Text(b.name).tag(b.id) }
                if !chosen.isEmpty && !LinkOpener.browsers.contains(where: { $0.id == chosen }) {
                    Text(chosen + " (not found)").tag(chosen)
                }
            } label: {
                titled(row.label ?? "", row.note)
            }
        case "check":
            Toggle(isOn: model.bool(key)) {
                titled(row.text ?? row.label ?? "", row.note)
            }
            .toggleStyle(.switch)
            if let btn = row.btn, btn.count == 2 { RunButton(model: model, title: btn[0], command: btn[1]) }
        case "range":
            let lo = row.min ?? 0, hi = row.max ?? 100, step = row.step ?? 1
            LabeledContent {
                HStack {
                    // Ticks only where they can be told apart (font size's
                    // 11); the page rounds column width to its 5 px anyway.
                    if (hi - lo) / step <= 12 {
                        Slider(value: model.number(key, fallback: lo, step: step), in: lo...hi, step: step)
                    } else {
                        Slider(value: model.number(key, fallback: lo, step: step), in: lo...hi)
                    }
                    Text("\(Int(model.number(key, fallback: lo).wrappedValue)) \(row.unit ?? "")")
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                        .frame(width: 56, alignment: .trailing)
                }
                .frame(width: 260)
            } label: {
                Text(row.label ?? "")
            }
        case "tiles":
            // Beside its name, as System Settings ▸ Appearance has them.
            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(row.label ?? "")
                    if let note = row.note, !note.isEmpty { Text(note).font(.callout).foregroundStyle(.secondary) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Tiles(model: model, row: row, key: key)
            }
        case "size":
            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(row.label ?? "")
                    if let note = row.note, !note.isEmpty { Text(note).font(.callout).foregroundStyle(.secondary) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                SizePicker(model: model, row: row, key: key)
            }
        case "swatches":
            LabeledContent {
                Swatches(model: model, key: key)
            } label: {
                titled(row.label ?? "", row.note)
            }
        default:
            EmptyView()
        }
    }
}

/// The page's small drawings (art.js), as images; each is made once.
enum Art {
    private static var made: [String: NSImage] = [:]
    static func image(_ svg: String, color: Bool) -> NSImage? {
        if let i = made[svg] { return i }
        guard let i = NSImage(data: Data(svg.replacingOccurrences(of: "currentColor", with: "#000000").utf8)) else { return nil }
        i.isTemplate = !color
        if made.count > 200 { made = [:] }
        made[svg] = i
        return i
    }
}

/// Choices as drawings, the chosen one's whole name under them.
struct Tiles: View {
    @ObservedObject var model: SettingsModel
    let row: PrefRow
    let key: String

    var body: some View {
        let opts = (row.opts ?? []).filter { $0.count > 3 }
        let current = model.string(key).wrappedValue
        VStack(alignment: .leading, spacing: 7) {
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(72), spacing: 10, alignment: .top), count: 4), alignment: .leading, spacing: 9) {
                ForEach(opts, id: \.[0]) { o in tile(o, on: o[0] == current) }
            }
            if let o = opts.first(where: { $0[0] == current }), o[2] != o[1] {
                Text(o[2]).font(.callout).foregroundStyle(.secondary)
            }
        }
        .frame(width: 318)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(row.label ?? "")
    }

    private func tile(_ o: [String], on: Bool) -> some View {
        Button {
            model.set(key, .string(o[0]))
        } label: {
            VStack(spacing: 5) {
                Group {
                    if let art = Art.image(o[3], color: row.color == true) { Image(nsImage: art) } else { Color.clear }
                }
                .foregroundStyle(on ? Color.accentColor : Color.secondary)
                .frame(width: 72, height: 48)
                .background(Color(nsColor: .textBackgroundColor))
                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(Color.primary.opacity(0.14)))
                .overlay(RoundedRectangle(cornerRadius: 9.5, style: .continuous).strokeBorder(Color.accentColor, lineWidth: 2.5).padding(-3.5).opacity(on ? 1 : 0))
                Text(o[1])
                    .font(.callout.weight(on ? .semibold : .regular))
                    .foregroundStyle(on ? Color.primary : Color.secondary)
                    .lineLimit(1)
                    .fixedSize()
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(o[2])
        .accessibilityLabel(o[2])
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A slider between a small and a large picture, and a column drawn at
/// that size: more of its posts come into view as the pictures shrink.
struct SizePicker: View {
    @ObservedObject var model: SettingsModel
    let row: PrefRow
    let key: String

    var body: some View {
        let lo = row.min ?? 30, hi = row.max ?? 100, step = row.step ?? 5
        let size = model.number(key, fallback: hi, step: step)
        let arts = row.arts ?? []
        let at = Int(((size.wrappedValue - lo) / step).rounded())
        let name = size.wrappedValue >= hi ? "Full size" : "\(Int(size.wrappedValue))\(row.unit ?? "")"
        VStack(alignment: .leading, spacing: 9) {
            Group {
                if arts.indices.contains(at), let art = Art.image(arts[at], color: false) { Image(nsImage: art) } else { Color.clear }
            }
            .foregroundStyle(.secondary)
            .frame(width: 220, height: 150)
            .background(Color(nsColor: .textBackgroundColor))
            .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 9, style: .continuous).strokeBorder(Color.primary.opacity(0.14)))
            .accessibilityHidden(true)
            HStack(spacing: 7) {
                Image(systemName: "photo").font(.system(size: 9)).foregroundStyle(.secondary).accessibilityHidden(true)
                Slider(value: size, in: lo ... hi)
                    .labelsHidden()
                    .frame(width: 176)
                    .accessibilityLabel(row.label ?? "")
                    .accessibilityValue(name)
                Image(systemName: "photo").font(.system(size: 15)).foregroundStyle(.secondary).accessibilityHidden(true)
                Text(name).monospacedDigit().foregroundStyle(.secondary).fixedSize()
            }
        }
        .frame(width: 318, alignment: .leading)
    }
}

/// Accent colors as round swatches, like System Settings ▸ Appearance.
struct Swatches: View {
    @ObservedObject var model: SettingsModel
    let key: String

    var body: some View {
        let current = model.string(key).wrappedValue
        HStack(spacing: 7) {
            ForEach(model.snap?.accents ?? [], id: \.id) { a in
                let on = a.id == current || (current.isEmpty && a.id == "blue")
                Button {
                    model.set(key, .string(a.id))
                } label: {
                    Circle()
                        .fill(a.id == "system" ? AnyShapeStyle(AngularGradient(colors: [.red, .orange, .yellow, .green, .blue, .purple, .pink, .red], center: .center)) : AnyShapeStyle(Color(hex: a.color)))
                        .frame(width: 16, height: 16)
                        .overlay(Circle().strokeBorder(Color.primary.opacity(0.18)))
                        .overlay(Circle().fill(.white).frame(width: 6, height: 6).opacity(on ? 1 : 0))
                }
                .buttonStyle(.plain)
                .help(a.name)
                .accessibilityLabel(a.name)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

extension Color {
    /// "#RRGGBB" (anything else is gray).
    init(hex: String) {
        let v = UInt32(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0x888888
        self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
}

// MARK: Filters & Mutes

/// A filter being written or edited (FilterEditor).
struct FilterDraft: Identifiable {
    let id = UUID()
    var filterID = ""
    var name = ""
    var include = ""
    var exclude = ""
    var match = "all"
    var rules: [String: String] = [:] // criterion -> "yes" | "no"
    var min: [String: String] = [:] // "like" | "repost" | "reply" -> typed count
    var langs = ""

    init() {}

    init(_ f: FilterItem) {
        filterID = f.id
        name = f.name
        include = f.include
        exclude = f.exclude
        match = f.match
        for r in f.rules { rules[r.k] = r.not ? "no" : "yes" }
        for (k, n) in f.min ?? [:] where n > 0 { min[k] = String(n) }
        langs = f.langs ?? ""
    }

    var request: [String: Any] {
        ["id": filterID, "name": name, "include": include, "exclude": exclude, "match": match,
         "rules": rules.compactMap { k, v in v.isEmpty ? nil : ["k": k, "not": v == "no"] as [String: Any] },
         "min": min, "langs": langs]
    }
}

struct FiltersPane: View {
    @ObservedObject var model: SettingsModel
    @State private var draft: FilterDraft?
    @State private var muteText = ""
    @State private var muteFor = "forever"
    @State private var muteNote = ""
    @FocusState private var muteFocused: Bool

    var body: some View {
        let filters = model.snap?.filters ?? []
        let mutes = model.snap?.mutes ?? []
        Form {
            Section {
                ForEach(filters) { f in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(f.name)
                            Text(f.desc).font(.callout).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if !f.key.isEmpty { Text(f.key).foregroundStyle(.secondary).monospacedDigit() }
                        Button("Edit…") { draft = FilterDraft(f) }
                        Button { model.run("filter-delete", f.id) } label: { Image(systemName: "minus.circle") }
                            .buttonStyle(.borderless)
                            .help("Delete “\(f.name)”")
                            .accessibilityLabel("Delete \(f.name)")
                    }
                }
                if filters.isEmpty { Text("No custom filters yet.").foregroundStyle(.secondary) }
                Button("New Filter…") { draft = FilterDraft() }
            } header: {
                Text("Filters")
            } footer: {
                Text(model.hint["filters"] ?? "").font(.footnote).foregroundStyle(.secondary)
            }

            Section {
                Toggle(isOn: model.bool("muteNotes")) {
                    titled("Mutes hide notifications too", model.hint["muteNotes"])
                }
                .toggleStyle(.switch)
                HStack {
                    TextField("Mute", text: $muteText, prompt: Text("airdrop, /^gm\\b/i, @someone"))
                        .labelsHidden()
                        .textFieldStyle(.roundedBorder)
                        .focused($muteFocused)
                        .onSubmit(addMute)
                    Picker("For", selection: $muteFor) {
                        ForEach(model.snap?.durations ?? [], id: \.self) { d in Text(d.count > 1 ? d[1] : d[0]).tag(d[0]) }
                    }
                    .labelsHidden()
                    .fixedSize()
                    Button("Mute", action: addMute)
                        .disabled(muteText.trimmingCharacters(in: .whitespaces).isEmpty)
                }
                if !muteNote.isEmpty { Text(muteNote).font(.callout).foregroundStyle(.secondary) }
                ForEach(mutes) { m in
                    HStack {
                        Text(m.label).font(.body.monospaced()).lineLimit(1).truncationMode(.tail)
                        Spacer()
                        Text(m.expiry + ((m.hits ?? 0) > 0 ? " · hides \(m.hits ?? 0) \(m.hits == 1 ? "post" : "posts")" : ""))
                            .foregroundStyle(.secondary)
                        // Lifts this mute for a moment in the main window,
                        // which shows what it hides (app.js peekMute).
                        if (m.hits ?? 0) > 0 {
                            Button("Show") {
                                model.run("mute-show", m.id)
                                model.showDeck()
                            }
                            .buttonStyle(.link)
                            .help("Show what this mute hides, for a moment")
                        }
                        Button { model.run("mute-delete", m.id) } label: { Image(systemName: "minus.circle") }
                            .buttonStyle(.borderless)
                            .help("Remove")
                            .accessibilityLabel("Remove \(m.label)")
                    }
                }
                if mutes.isEmpty { Text("No mute filters yet.").foregroundStyle(.secondary) }
            } header: {
                Text("Mutes")
            } footer: {
                Text(model.hint["mutes"] ?? "").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .formStyle(.grouped)
        .sheet(item: $draft) { d in
            FilterEditor(model: model, draft: d) { draft = nil }
        }
        .onChange(of: model.focusMute) { _, on in
            if on {
                muteFocused = true
                model.focusMute = false
            }
        }
        .onAppear {
            if model.focusMute {
                muteFocused = true
                model.focusMute = false
            }
        }
    }

    private func addMute() {
        let text = muteText
        model.run("mute-add", ["text": text, "dur": muteFor]) { ok, msg in
            muteNote = msg
            if ok { muteText = "" }
        }
    }
}

struct FilterEditor: View {
    @ObservedObject var model: SettingsModel
    @State var draft: FilterDraft
    let close: () -> Void
    @State private var problem = ""

    var body: some View {
        VStack(spacing: 0) {
            Form {
                Section {
                    TextField("Name", text: $draft.name, prompt: Text("Links from mutuals"))
                    TextField(text: $draft.include, prompt: Text("macstories.net OR sixcolors.com")) {
                        titled("Only posts with", "Words, names or link domains. Separate choices with OR or commas. Empty means any post.")
                    }
                    TextField("Hide posts with", text: $draft.exclude, prompt: Text("tiktok"))
                }
                Section("Rules") {
                    ForEach(model.snap?.criteria ?? [], id: \.self) { c in
                        Picker(c.count > 1 ? c[1] : c[0], selection: Binding(get: { draft.rules[c[0]] ?? "" }, set: { draft.rules[c[0]] = $0 })) {
                            Text("Doesn’t matter").tag("")
                            Text("Yes").tag("yes")
                            Text("No").tag("no")
                        }
                    }
                    Picker("Match", selection: $draft.match) {
                        Text("All rules").tag("all")
                        Text("Any rule").tag("any")
                    }
                }
                Section {
                    ForEach([("like", "Likes"), ("repost", "Reposts"), ("reply", "Replies")], id: \.0) { k, label in
                        TextField(label, text: Binding(get: { draft.min[k] ?? "" }, set: { draft.min[k] = $0.filter(\.isNumber) }), prompt: Text("0"))
                            .multilineTextAlignment(.trailing)
                    }
                } header: {
                    Text("At least")
                } footer: {
                    Text("X’s counts, as the post last loaded. Empty or 0 means any.").foregroundStyle(.secondary)
                }
                Section {
                    TextField("Languages", text: $draft.langs, prompt: Text("en, ja"))
                } footer: {
                    Text("X’s language codes, separated by commas. Posts with no words, like a photo alone, still show.").foregroundStyle(.secondary)
                }
            }
            .formStyle(.grouped)
            HStack {
                if !problem.isEmpty { Text(problem).foregroundStyle(.secondary) }
                Spacer()
                Button("Cancel", role: .cancel, action: close).keyboardShortcut(.cancelAction)
                Button("Save") {
                    model.run("filter-save", draft.request) { ok, msg in
                        if ok { close() } else { problem = msg }
                    }
                }
                .keyboardShortcut(.defaultAction)
            }
            .padding()
        }
        .frame(width: 460, height: 600)
    }
}

// MARK: Layouts

struct LayoutsPane: View {
    @ObservedObject var model: SettingsModel
    @State private var asking = false
    @State private var name = ""
    @State private var note = ""

    var body: some View {
        let layouts = model.snap?.layouts ?? []
        Form {
            Section {
                ForEach(layouts) { l in
                    HStack {
                        Text(l.name)
                        Spacer()
                        Text(l.date).foregroundStyle(.secondary)
                        Button("Restore") { model.run("layout-restore", l.name) }
                        Button { model.run("layout-delete", l.name) } label: { Image(systemName: "minus.circle") }
                            .buttonStyle(.borderless)
                            .help("Delete “\(l.name)”")
                            .accessibilityLabel("Delete \(l.name)")
                    }
                }
                if layouts.isEmpty { Text("No saved layouts yet.").foregroundStyle(.secondary) }
            } footer: {
                Text(model.hint["layouts"] ?? "").font(.footnote).foregroundStyle(.secondary)
            }
            Section {
                HStack {
                    Button("Save Current Layout…") {
                        name = ""
                        asking = true
                    }
                    Button("Export…", action: export)
                    Button("Import…", action: importFile)
                }
                if !note.isEmpty { Text(note).font(.callout).foregroundStyle(.secondary) }
            }
        }
        .formStyle(.grouped)
        .alert("Name this layout", isPresented: $asking) {
            TextField("Name", text: $name)
            Button("Save") { model.run("layout-save", name) { _, msg in note = msg } }
            Button("Cancel", role: .cancel) {}
        }
    }

    /// The page writes the file's text; a save panel on this window puts it
    /// where the reader chooses.
    private func export() {
        model.send("layout-export", nil) { reply in
            guard let text = reply as? String, let data = text.data(using: .utf8),
                  let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let body = o["text"] as? String else { return }
            let panel = NSSavePanel()
            panel.nameFieldStringValue = o["name"] as? String ?? "Sweeter layout.json"
            panel.allowedContentTypes = [.json]
            let save = { (r: NSApplication.ModalResponse) in
                guard r == .OK, let url = panel.url else { return }
                do { try body.write(to: url, atomically: true, encoding: .utf8) } catch { note = error.localizedDescription }
            }
            if let w = SettingsWindowController.shared.window { panel.beginSheetModal(for: w, completionHandler: save) } else { save(panel.runModal()) }
        }
    }

    private func importFile() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        panel.allowsMultipleSelection = false
        let open = { (r: NSApplication.ModalResponse) in
            guard r == .OK, let url = panel.url, let text = try? String(contentsOf: url, encoding: .utf8) else { return }
            model.run("layout-import", text) { _, msg in note = msg }
        }
        if let w = SettingsWindowController.shared.window { panel.beginSheetModal(for: w, completionHandler: open) } else { open(panel.runModal()) }
    }
}

// MARK: Keyboard

struct KeysPane: View {
    @ObservedObject var model: SettingsModel
    /// The default key being moved: the next key pressed is its new one.
    @State private var recording: String?
    @State private var note = ""
    @FocusState private var listening: Bool

    var body: some View {
        Form {
            Section {
                ForEach(Array((model.snap?.keys ?? []).enumerated()), id: \.offset) { _, k in
                    // The third item names the single key a row may move.
                    let def = k.count > 2 ? k[2] : ""
                    LabeledContent {
                        HStack(spacing: 8) {
                            if let r = recording, r == def {
                                Text("Press a key… (Esc cancels)")
                                    .foregroundStyle(.tint)
                                    .focusable()
                                    .focused($listening)
                                    .onKeyPress(phases: .down) { press in record(press) }
                            } else {
                                KeyCaps(text: k.first ?? "")
                            }
                            if !def.isEmpty {
                                Button("Change") {
                                    recording = def
                                    note = ""
                                    DispatchQueue.main.async { listening = true }
                                }
                                .buttonStyle(.link)
                            }
                        }
                    } label: {
                        Text(k.count > 1 ? k[1] : "")
                    }
                }
            } footer: {
                Text("Change moves a single key to one you choose. The chord keys (c, g, d), the digits, f, [ ], and the size keys (− + =) stay put.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            Section {
                HStack {
                    Button("Reset All Keys") {
                        recording = nil
                        model.run("key-reset", nil) { _, msg in note = msg }
                    }
                    if !note.isEmpty { Text(note).foregroundStyle(.secondary) }
                }
            }
        }
        .formStyle(.grouped)
    }

    private func record(_ press: KeyPress) -> KeyPress.Result {
        guard let def = recording else { return .ignored }
        if press.key == .escape {
            recording = nil
            return .handled
        }
        let chars = press.characters
        guard chars.count == 1, press.modifiers.subtracting(.shift).isEmpty else { return .handled }
        model.run("key-set", ["def": def, "to": chars]) { ok, msg in
            note = msg
            if ok { recording = nil }
        }
        return .handled
    }
}

/// "⌘ ↑  ⌘ ↓" as key caps: two spaces between shortcuts, one between keys;
/// "to" and "then" stay words.
struct KeyCaps: View {
    let text: String

    var body: some View {
        HStack(spacing: 8) {
            ForEach(Array(text.components(separatedBy: "  ").enumerated()), id: \.offset) { _, group in
                HStack(spacing: 3) {
                    ForEach(Array(group.split(separator: " ").map(String.init).enumerated()), id: \.offset) { _, key in
                        if key == "to" || key == "then" {
                            Text(key).foregroundStyle(.secondary)
                        } else {
                            Text(key)
                                .font(.system(.callout, design: .rounded).weight(.medium))
                                .padding(.horizontal, 5)
                                .padding(.vertical, 1)
                                .background(RoundedRectangle(cornerRadius: 4).fill(Color.secondary.opacity(0.12)))
                                .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(Color.secondary.opacity(0.3)))
                        }
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
