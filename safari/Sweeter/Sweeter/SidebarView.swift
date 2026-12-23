//
//  SidebarView.swift
//  Sweeter
//
//  Native AppKit sidebar (76 pt): NSVisualEffectView (.sidebar vibrancy),
//  account avatars, deck switcher, scrollable SF Symbol column tabs with
//  unread dots, active/in-view indicators, right-click menus, vertical
//  drag-to-reorder, and bottom action buttons. Replaces the translucent-WebView
//  HTML sidebar so WKWebView stays opaque and GPU-composited.
//

import Cocoa

// MARK: - SF Symbols table (shared with Command Palette & Icon Picker)

enum SFSymbols {
    struct Spec {
        let symbol: String
        let weight: NSFont.Weight
    }

    static let map: [String: Spec] = [
        "home": Spec(symbol: "house", weight: .semibold),
        "mention": Spec(symbol: "at", weight: .semibold),
        "activity": Spec(symbol: "bolt", weight: .semibold),
        "search": Spec(symbol: "magnifyingglass", weight: .semibold),
        "list": Spec(symbol: "list.bullet", weight: .semibold),
        "profile": Spec(symbol: "person.crop.circle", weight: .semibold),
        "user": Spec(symbol: "person", weight: .semibold),
        "like": Spec(symbol: "heart", weight: .semibold),
        "likeOn": Spec(symbol: "heart.fill", weight: .semibold),
        "reply": Spec(symbol: "arrowshape.turn.up.left", weight: .semibold),
        "repost": Spec(symbol: "arrow.2.squarepath", weight: .semibold),
        "repostOn": Spec(symbol: "arrow.2.squarepath", weight: .heavy),
        "bookmark": Spec(symbol: "bookmark", weight: .semibold),
        "bookmarkOn": Spec(symbol: "bookmark.fill", weight: .semibold),
        "more": Spec(symbol: "ellipsis", weight: .semibold),
        "follow": Spec(symbol: "person.badge.plus", weight: .semibold),
        "quote": Spec(symbol: "quote.bubble", weight: .semibold),
        "bell": Spec(symbol: "bell", weight: .semibold),
        "news": Spec(symbol: "newspaper", weight: .semibold),
        "gear": Spec(symbol: "gearshape", weight: .semibold),
        "seal": Spec(symbol: "checkmark.seal.fill", weight: .semibold),
        "swap": Spec(symbol: "rectangle.split.2x1", weight: .semibold),
        "check": Spec(symbol: "checkmark", weight: .bold),
        "play": Spec(symbol: "play.fill", weight: .semibold),
        "lock": Spec(symbol: "lock.fill", weight: .semibold),
        "link": Spec(symbol: "link", weight: .semibold),
        "mute": Spec(symbol: "speaker.slash", weight: .semibold),
        "photo": Spec(symbol: "photo", weight: .semibold),
        "keyboard": Spec(symbol: "keyboard", weight: .semibold),
        "compose": Spec(symbol: "square.and.pencil", weight: .semibold),
        "poll": Spec(symbol: "chart.bar.xaxis", weight: .semibold),
        "emoji": Spec(symbol: "face.smiling", weight: .semibold),
        "schedule": Spec(symbol: "calendar.badge.clock", weight: .semibold),
        "pin": Spec(symbol: "mappin.and.ellipse", weight: .semibold),
        "calendar": Spec(symbol: "calendar", weight: .semibold),
        "globe": Spec(symbol: "globe", weight: .semibold),
        "chevron": Spec(symbol: "chevron.down", weight: .bold),
        "spark": Spec(symbol: "sparkles", weight: .semibold),
        "bold": Spec(symbol: "bold", weight: .semibold),
        "italic": Spec(symbol: "italic", weight: .semibold),
        "x": Spec(symbol: "xmark", weight: .semibold),
        "open": Spec(symbol: "arrow.up.right.square", weight: .semibold),
        "update": Spec(symbol: "arrow.down.circle", weight: .semibold),
        "filter": Spec(symbol: "line.3.horizontal.decrease.circle", weight: .semibold),
        "filterOn": Spec(symbol: "line.3.horizontal.decrease.circle.fill", weight: .semibold),
        "star": Spec(symbol: "star", weight: .semibold),
        "flame": Spec(symbol: "flame", weight: .semibold),
        "briefcase": Spec(symbol: "briefcase", weight: .semibold),
        "chart": Spec(symbol: "chart.line.uptrend.xyaxis", weight: .semibold),
        "leaf": Spec(symbol: "leaf", weight: .semibold),
        "game": Spec(symbol: "gamecontroller", weight: .semibold),
        "music": Spec(symbol: "music.note", weight: .semibold),
        "sports": Spec(symbol: "sportscourt", weight: .semibold),
        "coin": Spec(symbol: "bitcoinsign.circle", weight: .semibold),
        "wallet": Spec(symbol: "wallet.bifold", weight: .semibold),
        "nft": Spec(symbol: "photo.artframe", weight: .semibold),
        "people": Spec(symbol: "person.2", weight: .semibold),
        "cup": Spec(symbol: "cup.and.saucer", weight: .semibold),
        "camera": Spec(symbol: "camera", weight: .semibold),
        "flag": Spec(symbol: "flag", weight: .semibold),
        "brain": Spec(symbol: "brain", weight: .semibold),
        "decks": Spec(symbol: "square.stack", weight: .semibold),
        "view": Spec(symbol: "square.on.square", weight: .semibold),
        "alert": Spec(symbol: "bell.badge", weight: .semibold),
        "pause": Spec(symbol: "pause.fill", weight: .semibold),
        "clock": Spec(symbol: "clock", weight: .semibold),
        "collapse": Spec(symbol: "arrow.down.right.and.arrow.up.left", weight: .semibold),
        "hide": Spec(symbol: "eye.slash", weight: .semibold),
        "addcol": Spec(symbol: "rectangle.stack.badge.plus", weight: .semibold),
        "group3": Spec(symbol: "person.3", weight: .semibold),
        "chat": Spec(symbol: "bubble.left.and.bubble.right", weight: .semibold),
        "inbox": Spec(symbol: "tray", weight: .semibold),
        "mail": Spec(symbol: "envelope", weight: .semibold),
        "megaphone": Spec(symbol: "megaphone", weight: .semibold),
        "eye": Spec(symbol: "eye", weight: .semibold),
        "live": Spec(symbol: "dot.radiowaves.left.and.right", weight: .semibold),
        "verified": Spec(symbol: "checkmark.seal", weight: .semibold),
        "thumbsup": Spec(symbol: "hand.thumbsup", weight: .semibold),
        "party": Spec(symbol: "party.popper", weight: .semibold),
        "chartbar": Spec(symbol: "chart.bar", weight: .semibold),
        "pie": Spec(symbol: "chart.pie", weight: .semibold),
        "dollar": Spec(symbol: "dollarsign.circle", weight: .semibold),
        "bank": Spec(symbol: "building.columns", weight: .semibold),
        "cart": Spec(symbol: "cart", weight: .semibold),
        "bag": Spec(symbol: "bag", weight: .semibold),
        "card": Spec(symbol: "creditcard", weight: .semibold),
        "city": Spec(symbol: "building.2", weight: .semibold),
        "doc": Spec(symbol: "doc.text", weight: .semibold),
        "folder": Spec(symbol: "folder", weight: .semibold),
        "target": Spec(symbol: "scope", weight: .semibold),
        "trophy": Spec(symbol: "trophy", weight: .semibold),
        "crown": Spec(symbol: "crown", weight: .semibold),
        "diamond": Spec(symbol: "diamond", weight: .semibold),
        "scale": Spec(symbol: "scalemass", weight: .semibold),
        "hourglass": Spec(symbol: "hourglass", weight: .semibold),
        "code": Spec(symbol: "chevron.left.forwardslash.chevron.right", weight: .semibold),
        "terminal": Spec(symbol: "terminal", weight: .semibold),
        "cpu": Spec(symbol: "cpu", weight: .semibold),
        "laptop": Spec(symbol: "laptopcomputer", weight: .semibold),
        "phone": Spec(symbol: "iphone", weight: .semibold),
        "server": Spec(symbol: "server.rack", weight: .semibold),
        "cloud": Spec(symbol: "cloud", weight: .semibold),
        "wifi": Spec(symbol: "wifi", weight: .semibold),
        "bulb": Spec(symbol: "lightbulb", weight: .semibold),
        "hammer": Spec(symbol: "hammer", weight: .semibold),
        "wrench": Spec(symbol: "wrench.and.screwdriver", weight: .semibold),
        "cube": Spec(symbol: "cube", weight: .semibold),
        "key": Spec(symbol: "key", weight: .semibold),
        "shield": Spec(symbol: "shield", weight: .semibold),
        "atom": Spec(symbol: "atom", weight: .semibold),
        "flask": Spec(symbol: "flask", weight: .semibold),
        "bug": Spec(symbol: "ladybug", weight: .semibold),
        "infinity": Spec(symbol: "infinity", weight: .semibold),
        "book": Spec(symbol: "book", weight: .semibold),
        "books": Spec(symbol: "books.vertical", weight: .semibold),
        "grad": Spec(symbol: "graduationcap", weight: .semibold),
        "film": Spec(symbol: "film", weight: .semibold),
        "tv": Spec(symbol: "tv", weight: .semibold),
        "video": Spec(symbol: "video", weight: .semibold),
        "mic": Spec(symbol: "mic", weight: .semibold),
        "headphones": Spec(symbol: "headphones", weight: .semibold),
        "guitar": Spec(symbol: "guitars", weight: .semibold),
        "brush": Spec(symbol: "paintbrush.pointed", weight: .semibold),
        "palette": Spec(symbol: "paintpalette", weight: .semibold),
        "theater": Spec(symbol: "theatermasks", weight: .semibold),
        "dice": Spec(symbol: "dice", weight: .semibold),
        "puzzle": Spec(symbol: "puzzlepiece", weight: .semibold),
        "football": Spec(symbol: "football", weight: .semibold),
        "basketball": Spec(symbol: "basketball", weight: .semibold),
        "baseball": Spec(symbol: "baseball", weight: .semibold),
        "soccer": Spec(symbol: "soccerball", weight: .semibold),
        "tennis": Spec(symbol: "tennis.racket", weight: .semibold),
        "hockey": Spec(symbol: "hockey.puck", weight: .semibold),
        "golf": Spec(symbol: "figure.golf", weight: .semibold),
        "run": Spec(symbol: "figure.run", weight: .semibold),
        "bike": Spec(symbol: "bicycle", weight: .semibold),
        "dumbbell": Spec(symbol: "dumbbell", weight: .semibold),
        "medal": Spec(symbol: "medal", weight: .semibold),
        "mountain": Spec(symbol: "mountain.2", weight: .semibold),
        "tent": Spec(symbol: "tent", weight: .semibold),
        "tree": Spec(symbol: "tree", weight: .semibold),
        "drop": Spec(symbol: "drop", weight: .semibold),
        "sun": Spec(symbol: "sun.max", weight: .semibold),
        "moon": Spec(symbol: "moon", weight: .semibold),
        "snow": Spec(symbol: "snowflake", weight: .semibold),
        "rain": Spec(symbol: "cloud.rain", weight: .semibold),
        "fork": Spec(symbol: "fork.knife", weight: .semibold),
        "wine": Spec(symbol: "wineglass", weight: .semibold),
        "cake": Spec(symbol: "birthday.cake", weight: .semibold),
        "carrot": Spec(symbol: "carrot", weight: .semibold),
        "paw": Spec(symbol: "pawprint", weight: .semibold),
        "bird": Spec(symbol: "bird", weight: .semibold),
        "fish": Spec(symbol: "fish", weight: .semibold),
        "car": Spec(symbol: "car", weight: .semibold),
        "plane": Spec(symbol: "airplane", weight: .semibold),
        "boat": Spec(symbol: "sailboat", weight: .semibold),
        "map": Spec(symbol: "map", weight: .semibold),
        "location": Spec(symbol: "location", weight: .semibold),
        "gift": Spec(symbol: "gift", weight: .semibold),
        "health": Spec(symbol: "cross.case", weight: .semibold),
        "pills": Spec(symbol: "pills", weight: .semibold),
        "family": Spec(symbol: "figure.2.and.child.holdinghands", weight: .semibold),
        "heartcircle": Spec(symbol: "heart.circle", weight: .semibold),
        "bolt2": Spec(symbol: "bolt.circle", weight: .semibold),
        "sparkle": Spec(symbol: "sparkle", weight: .semibold),
        "hash": Spec(symbol: "number", weight: .semibold),
        "tag": Spec(symbol: "tag", weight: .semibold),
        "paperplane": Spec(symbol: "paperplane", weight: .semibold),
        "bubble": Spec(symbol: "bubble.left", weight: .semibold),
        "question": Spec(symbol: "questionmark.bubble", weight: .semibold),
        "wave": Spec(symbol: "hand.wave", weight: .semibold),
        "clap": Spec(symbol: "hands.clap", weight: .semibold),
        "bear": Spec(symbol: "chart.line.downtrend.xyaxis", weight: .semibold),
        "cash": Spec(symbol: "banknote", weight: .semibold),
        "btc": Spec(symbol: "bitcoinsign", weight: .semibold),
        "swaps": Spec(symbol: "arrow.triangle.2.circlepath", weight: .semibold),
        "percent": Spec(symbol: "percent", weight: .semibold),
        "euro": Spec(symbol: "eurosign.circle", weight: .semibold),
        "pound": Spec(symbol: "sterlingsign.circle", weight: .semibold),
        "yen": Spec(symbol: "yensign.circle", weight: .semibold),
        "rupee": Spec(symbol: "indianrupeesign.circle", weight: .semibold),
        "storefront": Spec(symbol: "storefront", weight: .semibold),
        "shipping": Spec(symbol: "shippingbox", weight: .semibold),
        "truck": Spec(symbol: "box.truck", weight: .semibold),
        "signature": Spec(symbol: "signature", weight: .semibold),
        "checklist": Spec(symbol: "checklist", weight: .semibold),
        "notes": Spec(symbol: "note.text", weight: .semibold),
        "pencil": Spec(symbol: "pencil", weight: .semibold),
        "paperclip": Spec(symbol: "paperclip", weight: .semibold),
        "archive": Spec(symbol: "archivebox", weight: .semibold),
        "gauge": Spec(symbol: "gauge.with.dots.needle.67percent", weight: .semibold),
        "braces": Spec(symbol: "curlybraces", weight: .semibold),
        "command": Spec(symbol: "command", weight: .semibold),
        "desktop": Spec(symbol: "desktopcomputer", weight: .semibold),
        "memory": Spec(symbol: "memorychip", weight: .semibold),
        "drive": Spec(symbol: "externaldrive", weight: .semibold),
        "network": Spec(symbol: "network", weight: .semibold),
        "antenna": Spec(symbol: "antenna.radiowaves.left.and.right", weight: .semibold),
        "qr": Spec(symbol: "qrcode", weight: .semibold),
        "battery": Spec(symbol: "battery.100percent", weight: .semibold),
        "evcar": Spec(symbol: "bolt.car", weight: .semibold),
        "wand": Spec(symbol: "wand.and.stars", weight: .semibold),
        "waveform": Spec(symbol: "waveform", weight: .semibold),
        "function": Spec(symbol: "function", weight: .semibold),
        "binoculars": Spec(symbol: "binoculars", weight: .semibold),
        "testtube": Spec(symbol: "testtube.2", weight: .semibold),
        "microbe": Spec(symbol: "microbe", weight: .semibold),
        "playrect": Spec(symbol: "play.rectangle", weight: .semibold),
        "popcorn": Spec(symbol: "popcorn", weight: .semibold),
        "ticket": Spec(symbol: "ticket", weight: .semibold),
        "radio": Spec(symbol: "radio", weight: .semibold),
        "sing": Spec(symbol: "music.mic", weight: .semibold),
        "piano": Spec(symbol: "pianokeys", weight: .semibold),
        "aperture": Spec(symbol: "camera.aperture", weight: .semibold),
        "artframe": Spec(symbol: "photo.artframe", weight: .semibold),
        "arts": Spec(symbol: "theatermask.and.paintbrush", weight: .semibold),
        "dictionary": Spec(symbol: "character.book.closed", weight: .semibold),
        "versus": Spec(symbol: "flag.2.crossed", weight: .semibold),
        "walk": Spec(symbol: "figure.walk", weight: .semibold),
        "hike": Spec(symbol: "figure.hiking", weight: .semibold),
        "climb": Spec(symbol: "figure.climbing", weight: .semibold),
        "ski": Spec(symbol: "figure.skiing.downhill", weight: .semibold),
        "surf": Spec(symbol: "figure.surfing", weight: .semibold),
        "swim": Spec(symbol: "figure.pool.swim", weight: .semibold),
        "yoga": Spec(symbol: "figure.yoga", weight: .semibold),
        "boxing": Spec(symbol: "figure.boxing", weight: .semibold),
        "skate": Spec(symbol: "skateboard", weight: .semibold),
        "volleyball": Spec(symbol: "volleyball", weight: .semibold),
        "cricket": Spec(symbol: "cricket.ball", weight: .semibold),
        "checkered": Spec(symbol: "flag.checkered", weight: .semibold),
        "motorcycle": Spec(symbol: "motorcycle", weight: .semibold),
        "stopwatch": Spec(symbol: "stopwatch", weight: .semibold),
        "beach": Spec(symbol: "beach.umbrella", weight: .semibold),
        "sunrise": Spec(symbol: "sunrise", weight: .semibold),
        "temp": Spec(symbol: "thermometer.medium", weight: .semibold),
        "wind": Spec(symbol: "wind", weight: .semibold),
        "storm": Spec(symbol: "cloud.bolt", weight: .semibold),
        "tornado": Spec(symbol: "tornado", weight: .semibold),
        "hurricane": Spec(symbol: "hurricane", weight: .semibold),
        "globeAm": Spec(symbol: "globe.americas", weight: .semibold),
        "globeEu": Spec(symbol: "globe.europe.africa", weight: .semibold),
        "globeAs": Spec(symbol: "globe.asia.australia", weight: .semibold),
        "mug": Spec(symbol: "mug", weight: .semibold),
        "takeout": Spec(symbol: "takeoutbag.and.cup.and.straw", weight: .semibold),
        "dog": Spec(symbol: "dog", weight: .semibold),
        "cat": Spec(symbol: "cat", weight: .semibold),
        "lizard": Spec(symbol: "lizard", weight: .semibold),
        "teddy": Spec(symbol: "teddybear", weight: .semibold),
        "stroller": Spec(symbol: "stroller", weight: .semibold),
        "sleep": Spec(symbol: "bed.double", weight: .semibold),
        "mindbody": Spec(symbol: "figure.mind.and.body", weight: .semibold),
        "mind": Spec(symbol: "brain.head.profile", weight: .semibold),
        "tshirt": Spec(symbol: "tshirt", weight: .semibold),
        "shoe": Spec(symbol: "shoe", weight: .semibold),
        "handbag": Spec(symbol: "handbag", weight: .semibold),
        "glasses": Spec(symbol: "eyeglasses", weight: .semibold),
        "scissors": Spec(symbol: "scissors", weight: .semibold),
        "bus": Spec(symbol: "bus", weight: .semibold),
        "train": Spec(symbol: "train.side.front.car", weight: .semibold),
        "ferry": Spec(symbol: "ferry", weight: .semibold),
        "departure": Spec(symbol: "airplane.departure", weight: .semibold),
        "suitcase": Spec(symbol: "suitcase", weight: .semibold),
        "fuel": Spec(symbol: "fuelpump", weight: .semibold),
        "signpost": Spec(symbol: "signpost.right", weight: .semibold),
        "cabin": Spec(symbol: "house.lodge", weight: .semibold),
        "warn": Spec(symbol: "exclamationmark.triangle.fill", weight: .semibold),
        "info": Spec(symbol: "info.circle.fill", weight: .semibold),
    ]

    static func symbolName(for iconName: String) -> String {
        map[iconName]?.symbol ?? iconName
    }

    static func image(named iconName: String, pointSize: CGFloat, weight: NSFont.Weight? = nil) -> NSImage? {
        let spec = map[iconName]
        let symbol = spec?.symbol ?? iconName
        let cfg = NSImage.SymbolConfiguration(pointSize: pointSize, weight: weight ?? spec?.weight ?? .semibold)
        if let img = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)?.withSymbolConfiguration(cfg) {
            img.isTemplate = true
            return img
        }
        let fallback = NSImage(systemSymbolName: "square", accessibilityDescription: nil)?.withSymbolConfiguration(cfg)
        fallback?.isTemplate = true
        return fallback
    }
}

// MARK: - Sidebar State Payload

struct SidebarState: Decodable, Equatable {
    struct Me: Decodable, Equatable {
        let handle: String
        let avatar: String
        let title: String
    }
    struct Other: Decodable, Equatable {
        let id: String
        let name: String
        let avatar: String
        let notes: Int
        let title: String
    }
    struct Deck: Decodable, Equatable {
        let icon: String
        let title: String
    }
    struct Tab: Decodable, Equatable {
        let vid: String
        let icon: String
        let title: String
        let active: Bool
        let inView: Bool
        let hidden: Bool
        let isView: Bool
        let isMerge: Bool
        let unread: Int
        let tint: String?
        let movable: Bool
    }

    let accent: String
    let onAccent: String
    let me: Me?
    let other: Other?
    let deck: Deck?
    let tabs: [Tab]
    let updateVersion: String?
}

// MARK: - Color Parsing

private func parseColor(_ raw: String?) -> NSColor? {
    guard let s = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty else { return nil }
    if s.hasPrefix("rgb") { return ViewController.cssColor(s) }
    if s.hasPrefix("#") {
        let hex = String(s.dropFirst())
        guard hex.count == 6, let v = UInt32(hex, radix: 16) else { return nil }
        return NSColor(
            srgbRed: CGFloat((v >> 16) & 0xFF) / 255,
            green: CGFloat((v >> 8) & 0xFF) / 255,
            blue: CGFloat(v & 0xFF) / 255,
            alpha: 1
        )
    }
    return nil
}

// MARK: - Avatar Image Cache

@MainActor
private final class SidebarAvatarCache {
    static let shared = SidebarAvatarCache()
    private let cache = NSCache<NSString, NSImage>()
    private var waiters: [String: [(NSImage?) -> Void]] = [:]

    private init() {
        cache.countLimit = 16
    }

    func load(_ raw: String, completion: @escaping (NSImage?) -> Void) {
        guard !raw.isEmpty,
              let url = URL(string: raw),
              url.scheme == "https",
              let host = url.host,
              host == "twimg.com" || host.hasSuffix(".twimg.com") else {
            completion(nil)
            return
        }
        let key = raw as NSString
        if let cached = cache.object(forKey: key) {
            completion(cached)
            return
        }
        if waiters[raw] != nil {
            waiters[raw]?.append(completion)
            return
        }
        waiters[raw] = [completion]
        Task {
            let image: NSImage? = await Task.detached(priority: .utility) {
                guard let data = await ViewController.download(url) else { return nil }
                return NSImage(data: data)
            }.value
            if let image { cache.setObject(image, forKey: key) }
            let callbacks = waiters.removeValue(forKey: raw) ?? []
            for cb in callbacks { cb(image) }
        }
    }
}

// MARK: - Avatar Button

private final class SidebarAvatarButton: NSView {
    private let diameter: CGFloat
    private let ringView = NSView()
    private let imageView = NSImageView()
    private let initialLabel = NSTextField(labelWithString: "")
    private let badgeView = NSView()
    private let badgeLabel = NSTextField(labelWithString: "")
    private var tracking: NSTrackingArea?
    private var hovered = false { didSet { updateAppearance() } }
    private var pressed = false { didSet { updateAppearance() } }
    private var loadedURL = ""
    private var isSubdued = false
    var onClick: (() -> Void)?

    init(diameter: CGFloat, subdued: Bool) {
        self.diameter = diameter
        self.isSubdued = subdued
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        wantsLayer = true
        layer?.masksToBounds = false

        ringView.translatesAutoresizingMaskIntoConstraints = false
        ringView.wantsLayer = true
        ringView.layer?.cornerRadius = diameter / 2
        ringView.layer?.backgroundColor = NSColor(white: 0.33, alpha: 1).cgColor
        ringView.layer?.borderWidth = 2
        ringView.layer?.borderColor = NSColor(white: 1, alpha: 0.15).cgColor
        ringView.layer?.masksToBounds = true
        addSubview(ringView)

        imageView.translatesAutoresizingMaskIntoConstraints = false
        imageView.imageScaling = .scaleProportionallyUpOrDown
        imageView.wantsLayer = true
        ringView.addSubview(imageView)

        initialLabel.translatesAutoresizingMaskIntoConstraints = false
        initialLabel.font = .systemFont(ofSize: diameter >= 36 ? 15 : 12, weight: .bold)
        initialLabel.textColor = .white
        initialLabel.alignment = .center
        ringView.addSubview(initialLabel)

        badgeView.translatesAutoresizingMaskIntoConstraints = false
        badgeView.wantsLayer = true
        badgeView.layer?.cornerRadius = 7
        badgeView.isHidden = true
        addSubview(badgeView)

        badgeLabel.translatesAutoresizingMaskIntoConstraints = false
        badgeLabel.font = .systemFont(ofSize: 10, weight: .bold)
        badgeLabel.alignment = .center
        badgeView.addSubview(badgeLabel)

        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: diameter),
            heightAnchor.constraint(equalToConstant: diameter),
            ringView.leadingAnchor.constraint(equalTo: leadingAnchor),
            ringView.trailingAnchor.constraint(equalTo: trailingAnchor),
            ringView.topAnchor.constraint(equalTo: topAnchor),
            ringView.bottomAnchor.constraint(equalTo: bottomAnchor),
            imageView.leadingAnchor.constraint(equalTo: ringView.leadingAnchor),
            imageView.trailingAnchor.constraint(equalTo: ringView.trailingAnchor),
            imageView.topAnchor.constraint(equalTo: ringView.topAnchor),
            imageView.bottomAnchor.constraint(equalTo: ringView.bottomAnchor),
            initialLabel.centerXAnchor.constraint(equalTo: ringView.centerXAnchor),
            initialLabel.centerYAnchor.constraint(equalTo: ringView.centerYAnchor),
            badgeView.trailingAnchor.constraint(equalTo: trailingAnchor, constant: 9),
            badgeView.topAnchor.constraint(equalTo: topAnchor, constant: -5),
            badgeView.heightAnchor.constraint(equalToConstant: 14),
            badgeView.widthAnchor.constraint(greaterThanOrEqualToConstant: 14),
            badgeLabel.leadingAnchor.constraint(equalTo: badgeView.leadingAnchor, constant: 4),
            badgeLabel.trailingAnchor.constraint(equalTo: badgeView.trailingAnchor, constant: -4),
            badgeLabel.centerYAnchor.constraint(equalTo: badgeView.centerYAnchor),
        ])
        updateAppearance()
    }

    required init?(coder: NSCoder) { fatalError() }

    override var mouseDownCanMoveWindow: Bool { false }
    override var acceptsFirstResponder: Bool { NSApp.isFullKeyboardAccessEnabled }
    override var focusRingType: NSFocusRingType {
        get { .exterior }
        set {}
    }
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() {
        NSBezierPath(ovalIn: bounds).fill()
    }
    override func keyDown(with event: NSEvent) {
        if event.keyCode == 49 || event.keyCode == 36 { onClick?(); return }
        super.keyDown(with: event)
    }
    override func isAccessibilityElement() -> Bool { true }
    override func accessibilityRole() -> NSAccessibility.Role? { .button }
    override func accessibilityPerformPress() -> Bool {
        onClick?()
        return true
    }

    private var accentColor: NSColor = .controlAccentColor
    private var onAccentColor: NSColor = .white
    var windowActive = true { didSet { if windowActive != oldValue { updateAppearance() } } }

    func configure(avatarURL: String, fallbackInitial: String, title: String, unread: Int = 0, accent: NSColor = .controlAccentColor, onAccent: NSColor = .white) {
        toolTip = title
        setAccessibilityRole(.button)
        setAccessibilityLabel(title)
        initialLabel.stringValue = fallbackInitial
        accentColor = accent
        onAccentColor = onAccent

        if avatarURL != loadedURL {
            loadedURL = avatarURL
            if avatarURL.isEmpty {
                imageView.image = nil
                initialLabel.isHidden = false
            } else {
                let target = avatarURL
                SidebarAvatarCache.shared.load(target) { [weak self] img in
                    guard let self, self.loadedURL == target else { return }
                    self.imageView.image = img
                    self.initialLabel.isHidden = img != nil
                }
            }
        }

        if unread > 0 {
            badgeView.isHidden = false
            badgeLabel.stringValue = unread > 99 ? "99+" : String(unread)
        } else {
            badgeView.isHidden = true
        }
        updateAppearance()
    }

    func refreshAccessibility() { updateAppearance() }

    private func updateAppearance() {
        let highContrast = NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
        let baseAlpha: CGFloat = isSubdued ? (hovered ? 1.0 : (highContrast ? 0.86 : 0.72)) : 1.0
        let activeScale: CGFloat = windowActive ? 1.0 : 0.78
        alphaValue = (pressed ? baseAlpha * 0.85 : baseAlpha) * activeScale
        ringView.layer?.borderWidth = highContrast ? 2 : 1.5
        ringView.layer?.borderColor = NSColor(white: 1, alpha: hovered ? 0.45 : (highContrast ? 0.40 : 0.15)).cgColor
        badgeView.layer?.backgroundColor = (windowActive ? accentColor : NSColor(white: 0.48, alpha: 1)).cgColor
        badgeLabel.textColor = windowActive ? onAccentColor : NSColor(white: 0.92, alpha: 1)
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self)
        addTrackingArea(area)
        tracking = area
    }

    override func mouseEntered(with event: NSEvent) { hovered = true }
    override func mouseExited(with event: NSEvent) { hovered = false; pressed = false }
    override func mouseDown(with event: NSEvent) { pressed = true }
    override func mouseUp(with event: NSEvent) {
        let inside = bounds.contains(convert(event.locationInWindow, from: nil))
        pressed = false
        if inside { onClick?() }
    }
}

// MARK: - Deck Button

private final class SidebarDeckButton: NSView {
    private let label = NSTextField(labelWithString: "")
    private var tracking: NSTrackingArea?
    private var hovered = false { didSet { updateStyle() } }
    private var pressed = false { didSet { updateStyle() } }
    var onClick: (() -> Void)?

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        translatesAutoresizingMaskIntoConstraints = false
        wantsLayer = true
        layer?.cornerRadius = 8

        label.translatesAutoresizingMaskIntoConstraints = false
        label.font = .systemFont(ofSize: 17)
        label.alignment = .center
        label.textColor = .white
        addSubview(label)

        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: 36),
            heightAnchor.constraint(equalToConstant: 30),
            label.centerXAnchor.constraint(equalTo: centerXAnchor),
            label.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
        updateStyle()
    }

    required init?(coder: NSCoder) { fatalError() }

    override var mouseDownCanMoveWindow: Bool { false }
    override var acceptsFirstResponder: Bool { NSApp.isFullKeyboardAccessEnabled }
    override var focusRingType: NSFocusRingType {
        get { .exterior }
        set {}
    }
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() {
        NSBezierPath(roundedRect: bounds, xRadius: 8, yRadius: 8).fill()
    }
    override func keyDown(with event: NSEvent) {
        if event.keyCode == 49 || event.keyCode == 36 { onClick?(); return }
        super.keyDown(with: event)
    }
    override func isAccessibilityElement() -> Bool { true }
    override func accessibilityRole() -> NSAccessibility.Role? { .button }
    override func accessibilityPerformPress() -> Bool {
        onClick?()
        return true
    }

    func configure(icon: String, title: String) {
        label.stringValue = icon.isEmpty ? "★" : icon
        toolTip = title
        setAccessibilityRole(.button)
        setAccessibilityLabel(title)
    }

    func refreshAccessibility() { updateStyle() }

    private func updateStyle() {
        let highContrast = NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
        let a: CGFloat = pressed ? 0.18 : (hovered ? 0.14 : (highContrast ? 0.12 : 0.06))
        layer?.backgroundColor = NSColor(white: 1, alpha: a).cgColor
        layer?.borderWidth = highContrast ? 1 : 0
        layer?.borderColor = highContrast ? NSColor(white: 1, alpha: 0.35).cgColor : nil
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self)
        addTrackingArea(area)
        tracking = area
    }

    override func mouseEntered(with event: NSEvent) { hovered = true }
    override func mouseExited(with event: NSEvent) { hovered = false; pressed = false }
    override func mouseDown(with event: NSEvent) { pressed = true }
    override func mouseUp(with event: NSEvent) {
        let inside = bounds.contains(convert(event.locationInWindow, from: nil))
        pressed = false
        if inside { onClick?() }
    }
}

// MARK: - Column Tab Row (76 × 38)

private final class SidebarTabRow: NSView {
    private(set) var tab: SidebarState.Tab
    private let pill = NSView()
    private let iconView = NSImageView()
    private let unreadDot = NSView()
    private let inViewBar = NSView()
    private let kindBadge = NSView()
    private var tracking: NSTrackingArea?
    private var hovered = false { didSet { updateStyle() } }
    private var pressed = false { didSet { updateStyle() } }
    private var accentColor: NSColor = .controlAccentColor
    private var dragOrigin: NSPoint?
    private var dragging = false

    var onSelect: ((String) -> Void)?
    var onContextMenu: ((String) -> Void)?
    var onDragMoved: ((SidebarTabRow, NSPoint) -> Void)?
    var onDragEnded: ((SidebarTabRow, NSPoint) -> Void)?

    init(tab: SidebarState.Tab, accent: NSColor) {
        self.tab = tab
        self.accentColor = accent
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        wantsLayer = true

        pill.translatesAutoresizingMaskIntoConstraints = false
        pill.wantsLayer = true
        pill.layer?.cornerRadius = 8
        addSubview(pill)

        iconView.translatesAutoresizingMaskIntoConstraints = false
        iconView.imageScaling = .scaleNone
        pill.addSubview(iconView)

        unreadDot.translatesAutoresizingMaskIntoConstraints = false
        unreadDot.wantsLayer = true
        unreadDot.layer?.cornerRadius = 3
        pill.addSubview(unreadDot)

        kindBadge.translatesAutoresizingMaskIntoConstraints = false
        kindBadge.wantsLayer = true
        kindBadge.layer?.borderWidth = 1.5
        kindBadge.isHidden = true
        pill.addSubview(kindBadge)

        inViewBar.translatesAutoresizingMaskIntoConstraints = false
        inViewBar.wantsLayer = true
        inViewBar.layer?.cornerRadius = 1.5
        inViewBar.layer?.backgroundColor = NSColor(white: 1, alpha: 0.45).cgColor
        addSubview(inViewBar)

        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: 76),
            heightAnchor.constraint(equalToConstant: 38),
            pill.centerXAnchor.constraint(equalTo: centerXAnchor),
            pill.centerYAnchor.constraint(equalTo: centerYAnchor),
            pill.widthAnchor.constraint(equalToConstant: 44),
            pill.heightAnchor.constraint(equalToConstant: 38),
            iconView.centerXAnchor.constraint(equalTo: pill.centerXAnchor),
            iconView.centerYAnchor.constraint(equalTo: pill.centerYAnchor),
            unreadDot.leadingAnchor.constraint(equalTo: pill.leadingAnchor, constant: 2),
            unreadDot.centerYAnchor.constraint(equalTo: pill.centerYAnchor),
            unreadDot.widthAnchor.constraint(equalToConstant: 6),
            unreadDot.heightAnchor.constraint(equalToConstant: 6),
            kindBadge.trailingAnchor.constraint(equalTo: pill.trailingAnchor, constant: -5),
            kindBadge.bottomAnchor.constraint(equalTo: pill.bottomAnchor, constant: -6),
            kindBadge.widthAnchor.constraint(equalToConstant: 7),
            kindBadge.heightAnchor.constraint(equalToConstant: 7),
            inViewBar.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -4),
            inViewBar.topAnchor.constraint(equalTo: topAnchor, constant: 3),
            inViewBar.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -3),
            inViewBar.widthAnchor.constraint(equalToConstant: 3),
        ])
        apply(tab, accent: accent)
    }

    required init?(coder: NSCoder) { fatalError() }

    override var mouseDownCanMoveWindow: Bool { false }
    override var acceptsFirstResponder: Bool { NSApp.isFullKeyboardAccessEnabled }
    override var focusRingType: NSFocusRingType {
        get { .exterior }
        set {}
    }
    override var focusRingMaskBounds: NSRect { pill.frame }
    override func drawFocusRingMask() {
        NSBezierPath(roundedRect: pill.frame, xRadius: 8, yRadius: 8).fill()
    }
    override func keyDown(with event: NSEvent) {
        if event.keyCode == 49 || event.keyCode == 36 { onSelect?(tab.vid); return }
        super.keyDown(with: event)
    }
    override func isAccessibilityElement() -> Bool { true }
    override func accessibilityRole() -> NSAccessibility.Role? { .button }
    override func accessibilityPerformPress() -> Bool {
        onSelect?(tab.vid)
        return true
    }
    override func accessibilityPerformShowMenu() -> Bool {
        onContextMenu?(tab.vid)
        return true
    }

    var windowActive = true { didSet { if windowActive != oldValue { updateStyle() } } }

    func apply(_ next: SidebarState.Tab, accent: NSColor) {
        let iconChanged = tab.icon != next.icon || iconView.image == nil
        tab = next
        accentColor = accent
        if iconChanged {
            iconView.image = SFSymbols.image(named: next.icon, pointSize: 18)
        }
        toolTip = next.title
        setAccessibilityRole(.button)
        setAccessibilityLabel(next.title)
        unreadDot.isHidden = next.unread <= 0
        inViewBar.isHidden = !next.inView

        if next.isMerge {
            kindBadge.isHidden = false
            kindBadge.layer?.cornerRadius = 3.5
        } else if next.isView {
            kindBadge.isHidden = false
            kindBadge.layer?.cornerRadius = 2
        } else {
            kindBadge.isHidden = true
        }
        updateStyle()
    }

    func refreshAccessibility() { updateStyle() }

    private func updateStyle() {
        let highContrast = NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
        let diffColor = NSWorkspace.shared.accessibilityDisplayShouldDifferentiateWithoutColor
        let tint = parseColor(tab.tint)
        let fg: NSColor
        if let tint {
            let base = (tab.active || hovered) ? tint : tint.withAlphaComponent(highContrast ? 0.90 : 0.75)
            fg = windowActive ? base : base.withAlphaComponent(0.55)
        } else {
            let activeAlpha: CGFloat = windowActive ? 1.0 : 0.68
            let idleAlpha: CGFloat = windowActive ? (highContrast ? 0.78 : 0.52) : 0.38
            fg = NSColor(white: 1, alpha: (tab.active || hovered) ? activeAlpha : idleAlpha)
        }
        iconView.contentTintColor = fg
        kindBadge.layer?.borderColor = fg.cgColor
        unreadDot.layer?.backgroundColor = (windowActive ? accentColor : NSColor(white: 0.55, alpha: 0.75)).cgColor
        unreadDot.layer?.borderWidth = (diffColor || highContrast) ? 1.25 : 0
        unreadDot.layer?.borderColor = (diffColor || highContrast) ? NSColor(white: 1, alpha: windowActive ? 0.92 : 0.55).cgColor : nil
        inViewBar.layer?.backgroundColor = NSColor(white: 1, alpha: windowActive ? (highContrast ? 0.75 : 0.45) : 0.22).cgColor

        if tab.active {
            let a: CGFloat = windowActive ? (pressed ? 0.14 : (highContrast ? 0.16 : 0.09)) : 0.05
            pill.layer?.backgroundColor = NSColor(white: 1, alpha: a).cgColor
            pill.layer?.borderWidth = highContrast ? 1 : 0
            pill.layer?.borderColor = highContrast ? NSColor(white: 1, alpha: windowActive ? 0.48 : 0.24).cgColor : nil
        } else if pressed {
            pill.layer?.backgroundColor = NSColor(white: 1, alpha: 0.08).cgColor
            pill.layer?.borderWidth = 0
        } else if hovered {
            pill.layer?.backgroundColor = NSColor(white: 1, alpha: highContrast ? 0.09 : 0.04).cgColor
            pill.layer?.borderWidth = 0
        } else {
            pill.layer?.backgroundColor = NSColor.clear.cgColor
            pill.layer?.borderWidth = 0
        }
        alphaValue = dragging ? 0.42 : (tab.hidden ? 0.36 : 1.0)
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self)
        addTrackingArea(area)
        tracking = area
    }

    override func mouseEntered(with event: NSEvent) { hovered = true }
    override func mouseExited(with event: NSEvent) { hovered = false; if !dragging { pressed = false } }

    override func mouseDown(with event: NSEvent) {
        if event.modifierFlags.contains(.control) {
            onContextMenu?(tab.vid)
            return
        }
        pressed = true
        dragOrigin = event.locationInWindow
        dragging = false
    }

    override func mouseDragged(with event: NSEvent) {
        guard tab.movable, let origin = dragOrigin else { return }
        let p = event.locationInWindow
        if !dragging && hypot(p.x - origin.x, p.y - origin.y) >= 5 {
            dragging = true
            updateStyle()
        }
        if dragging {
            onDragMoved?(self, p)
        }
    }

    override func mouseUp(with event: NSEvent) {
        let wasDragging = dragging
        dragging = false
        dragOrigin = nil
        let inside = bounds.contains(convert(event.locationInWindow, from: nil))
        pressed = false
        updateStyle()
        if wasDragging {
            onDragEnded?(self, event.locationInWindow)
        } else if inside {
            onSelect?(tab.vid)
        }
    }

    override func rightMouseDown(with event: NSEvent) {
        onContextMenu?(tab.vid)
    }
}

// MARK: - Bottom Round Button

private final class SidebarRoundButton: NSView {
    private let diameter: CGFloat
    private let isPrimary: Bool
    private let iconView = NSImageView()
    private let badgeDot = NSView()
    private var tracking: NSTrackingArea?
    private var hovered = false { didSet { updateStyle() } }
    private var pressed = false { didSet { updateStyle() } }
    private var accentColor: NSColor = NSColor(srgbRed: 0.27, green: 0.56, blue: 0.90, alpha: 1)
    private var onAccentColor: NSColor = .white
    private var useAccentIcon = false
    var onClick: (() -> Void)?

    init(diameter: CGFloat, symbol: String, pointSize: CGFloat, primary: Bool = false, showDot: Bool = false, title: String) {
        self.diameter = diameter
        self.isPrimary = primary
        self.useAccentIcon = showDot
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        wantsLayer = true
        layer?.cornerRadius = diameter / 2
        if primary {
            shadow = NSShadow()
            shadow?.shadowColor = NSColor(white: 0, alpha: 0.35)
            shadow?.shadowBlurRadius = 10
            shadow?.shadowOffset = NSSize(width: 0, height: -3)
        }

        iconView.translatesAutoresizingMaskIntoConstraints = false
        iconView.image = SFSymbols.image(named: symbol, pointSize: pointSize)
        iconView.imageScaling = .scaleNone
        addSubview(iconView)

        badgeDot.translatesAutoresizingMaskIntoConstraints = false
        badgeDot.wantsLayer = true
        badgeDot.layer?.cornerRadius = 4.5
        badgeDot.layer?.borderWidth = 2
        badgeDot.layer?.borderColor = NSColor(srgbRed: 0.11, green: 0.11, blue: 0.12, alpha: 1).cgColor
        badgeDot.isHidden = !showDot
        addSubview(badgeDot)

        toolTip = title
        setAccessibilityRole(.button)
        setAccessibilityLabel(title)

        NSLayoutConstraint.activate([
            widthAnchor.constraint(equalToConstant: diameter),
            heightAnchor.constraint(equalToConstant: diameter),
            iconView.centerXAnchor.constraint(equalTo: centerXAnchor),
            iconView.centerYAnchor.constraint(equalTo: centerYAnchor),
            badgeDot.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -1),
            badgeDot.topAnchor.constraint(equalTo: topAnchor, constant: 1),
            badgeDot.widthAnchor.constraint(equalToConstant: 9),
            badgeDot.heightAnchor.constraint(equalToConstant: 9),
        ])
        updateStyle()
    }

    required init?(coder: NSCoder) { fatalError() }

    override var mouseDownCanMoveWindow: Bool { false }
    override var acceptsFirstResponder: Bool { NSApp.isFullKeyboardAccessEnabled }
    override var focusRingType: NSFocusRingType {
        get { .exterior }
        set {}
    }
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() {
        NSBezierPath(ovalIn: bounds).fill()
    }
    override func keyDown(with event: NSEvent) {
        if event.keyCode == 49 || event.keyCode == 36 { onClick?(); return }
        super.keyDown(with: event)
    }
    override func isAccessibilityElement() -> Bool { true }
    override func accessibilityRole() -> NSAccessibility.Role? { .button }
    override func accessibilityPerformPress() -> Bool {
        onClick?()
        return true
    }

    var windowActive = true { didSet { if windowActive != oldValue { updateStyle() } } }

    func updateColors(accent: NSColor, onAccent: NSColor) {
        accentColor = accent
        onAccentColor = onAccent
        updateStyle()
    }

    func refreshAccessibility() { updateStyle() }

    private func updateStyle() {
        let highContrast = NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
        if isPrimary {
            let base = windowActive ? accentColor : NSColor(white: 0.34, alpha: 1)
            let bg = (pressed || hovered) ? (base.blended(withFraction: pressed ? 0.22 : 0.12, of: .black) ?? base) : base
            layer?.backgroundColor = bg.cgColor
            layer?.shadowOpacity = windowActive ? 0.38 : 0.15
            layer?.borderWidth = highContrast ? 1.5 : 0
            layer?.borderColor = highContrast ? NSColor(white: 1, alpha: windowActive ? 0.55 : 0.25).cgColor : nil
            iconView.contentTintColor = windowActive ? onAccentColor : NSColor(white: 0.85, alpha: 1)
        } else {
            let a: CGFloat = pressed ? 0.28 : (hovered ? 0.22 : (windowActive ? (highContrast ? 0.18 : 0.12) : 0.07))
            layer?.backgroundColor = NSColor(white: 1, alpha: a).cgColor
            layer?.borderWidth = highContrast ? 1 : 0
            layer?.borderColor = highContrast ? NSColor(white: 1, alpha: windowActive ? 0.36 : 0.18).cgColor : nil
            let activeTint = useAccentIcon ? (windowActive ? accentColor : NSColor(white: 0.62, alpha: 1)) : (hovered ? .white : NSColor(white: 1, alpha: windowActive ? (highContrast ? 0.94 : 0.78) : 0.48))
            iconView.contentTintColor = activeTint
            badgeDot.layer?.backgroundColor = (windowActive ? accentColor : NSColor(white: 0.55, alpha: 1)).cgColor
        }
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self)
        addTrackingArea(area)
        tracking = area
    }

    override func mouseEntered(with event: NSEvent) { hovered = true }
    override func mouseExited(with event: NSEvent) { hovered = false; pressed = false }
    override func mouseDown(with event: NSEvent) { pressed = true }
    override func mouseUp(with event: NSEvent) {
        let inside = bounds.contains(convert(event.locationInWindow, from: nil))
        pressed = false
        if inside { onClick?() }
    }
}

// MARK: - Flipped Clip View for Top-Aligned Scrollable Tabs

private final class TopClipView: NSClipView {
    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performTitlebarDoubleClick()
        } else {
            window?.performDrag(with: event)
        }
    }
}

private final class DraggableScrollView: NSScrollView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performTitlebarDoubleClick()
        } else {
            window?.performDrag(with: event)
        }
    }
}

private final class FlippedStackHost: NSView {
    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performTitlebarDoubleClick()
        } else {
            window?.performDrag(with: event)
        }
    }
}

// MARK: - Native AppKit Sidebar View

final class SidebarView: NSVisualEffectView {
    static let width: CGFloat = 76

    var onProfile: (() -> Void)?
    var onSwitchAccount: ((String) -> Void)?
    var onDeckMenu: (() -> Void)?
    var onFocusColumn: ((String) -> Void)?
    var onColumnMenu: ((String) -> Void)?
    var onReorderColumn: ((String, String) -> Void)?
    var onCompose: (() -> Void)?
    var onUpdate: (() -> Void)?
    var onSettings: (() -> Void)?
    var onToggleXPro: (() -> Void)?

    private let meButton = SidebarAvatarButton(diameter: 40, subdued: false)
    private let otherButton = SidebarAvatarButton(diameter: 28, subdued: true)
    private let deckButton = SidebarDeckButton()
    private let tabsScroll = DraggableScrollView()
    private let tabsHost = FlippedStackHost()
    private let tabsStack = NSStackView()
    private let dropIndicator = NSView()
    private let composeButton = SidebarRoundButton(diameter: 46, symbol: "compose", pointSize: 19, primary: true, title: "New post (n)")
    private let updateButton = SidebarRoundButton(diameter: 36, symbol: "update", pointSize: 17, showDot: true, title: "Update available")
    private let settingsButton = SidebarRoundButton(diameter: 36, symbol: "gear", pointSize: 17, title: "Settings (,)")
    private let xProButton = SidebarRoundButton(diameter: 36, symbol: "swap", pointSize: 17, title: "Show X Pro (⌥⌘X)")
    private let divider = NSView()

    private var currentState: SidebarState?
    private var tabRows: [SidebarTabRow] = []
    private var otherAccountId = ""
    private var dropTargetVid: String?
    private var windowActive = true
    nonisolated(unsafe) private var accessibilityObserver: NSObjectProtocol?

    deinit {
        if let obs = accessibilityObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(obs)
        }
    }

    func setWindowActive(_ active: Bool) {
        guard windowActive != active else { return }
        windowActive = active
        meButton.windowActive = active
        otherButton.windowActive = active
        deckButton.alphaValue = active ? 1.0 : 0.65
        composeButton.windowActive = active
        updateButton.windowActive = active
        settingsButton.windowActive = active
        xProButton.windowActive = active
        for row in tabRows { row.windowActive = active }
    }

    private func refreshAccessibility() {
        let highContrast = NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast
        divider.layer?.backgroundColor = (highContrast ? NSColor(white: 1, alpha: 0.28) : NSColor(white: 0, alpha: 0.45)).cgColor
        meButton.refreshAccessibility()
        otherButton.refreshAccessibility()
        deckButton.refreshAccessibility()
        composeButton.refreshAccessibility()
        updateButton.refreshAccessibility()
        settingsButton.refreshAccessibility()
        xProButton.refreshAccessibility()
        for row in tabRows { row.refreshAccessibility() }
    }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        material = .sidebar
        blendingMode = .behindWindow
        state = .followsWindowActiveState
        appearance = NSAppearance(named: .darkAqua)
        translatesAutoresizingMaskIntoConstraints = false
        setAccessibilityRole(.group)
        setAccessibilityLabel("Sidebar")

        buildLayout()
        wireCallbacks()
        refreshAccessibility()
        accessibilityObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.refreshAccessibility() }
        }
    }

    required init?(coder: NSCoder) { fatalError() }

    override var mouseDownCanMoveWindow: Bool { true }

    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performTitlebarDoubleClick()
        } else {
            window?.performDrag(with: event)
        }
    }

    private func buildLayout() {
        let topStack = NSStackView(views: [meButton, otherButton, deckButton])
        topStack.orientation = .vertical
        topStack.alignment = .centerX
        topStack.spacing = 6
        topStack.setCustomSpacing(8, after: meButton)
        topStack.setCustomSpacing(8, after: otherButton)
        topStack.translatesAutoresizingMaskIntoConstraints = false
        otherButton.isHidden = true
        deckButton.isHidden = true
        addSubview(topStack)

        let clip = TopClipView()
        clip.drawsBackground = false
        tabsScroll.contentView = clip
        tabsScroll.drawsBackground = false
        tabsScroll.hasVerticalScroller = false
        tabsScroll.hasHorizontalScroller = false
        tabsScroll.autohidesScrollers = true
        tabsScroll.borderType = .noBorder
        tabsScroll.translatesAutoresizingMaskIntoConstraints = false

        tabsHost.translatesAutoresizingMaskIntoConstraints = false
        tabsStack.orientation = .vertical
        tabsStack.alignment = .centerX
        tabsStack.spacing = 4
        tabsStack.translatesAutoresizingMaskIntoConstraints = false
        tabsHost.addSubview(tabsStack)

        dropIndicator.translatesAutoresizingMaskIntoConstraints = true
        dropIndicator.wantsLayer = true
        dropIndicator.layer?.cornerRadius = 1
        dropIndicator.isHidden = true
        tabsHost.addSubview(dropIndicator)

        tabsScroll.documentView = tabsHost
        addSubview(tabsScroll)

        let bottomStack = NSStackView(views: [composeButton, updateButton, settingsButton, xProButton])
        bottomStack.orientation = .vertical
        bottomStack.alignment = .centerX
        bottomStack.spacing = 6
        bottomStack.setCustomSpacing(10, after: composeButton)
        bottomStack.setCustomSpacing(10, after: updateButton)
        bottomStack.translatesAutoresizingMaskIntoConstraints = false
        updateButton.isHidden = true
        addSubview(bottomStack)

        divider.translatesAutoresizingMaskIntoConstraints = false
        divider.wantsLayer = true
        divider.layer?.backgroundColor = NSColor(white: 0, alpha: 0.45).cgColor
        addSubview(divider)

        NSLayoutConstraint.activate([
            topStack.topAnchor.constraint(equalTo: topAnchor, constant: 38),
            topStack.centerXAnchor.constraint(equalTo: centerXAnchor),

            tabsScroll.topAnchor.constraint(equalTo: topStack.bottomAnchor, constant: 8),
            tabsScroll.leadingAnchor.constraint(equalTo: leadingAnchor),
            tabsScroll.trailingAnchor.constraint(equalTo: trailingAnchor),
            tabsScroll.bottomAnchor.constraint(equalTo: bottomStack.topAnchor, constant: -10),

            tabsHost.leadingAnchor.constraint(equalTo: clip.leadingAnchor),
            tabsHost.trailingAnchor.constraint(equalTo: clip.trailingAnchor),
            tabsHost.topAnchor.constraint(equalTo: clip.topAnchor),
            tabsHost.widthAnchor.constraint(equalToConstant: Self.width),

            tabsStack.topAnchor.constraint(equalTo: tabsHost.topAnchor, constant: 2),
            tabsStack.leadingAnchor.constraint(equalTo: tabsHost.leadingAnchor),
            tabsStack.trailingAnchor.constraint(equalTo: tabsHost.trailingAnchor),
            tabsStack.bottomAnchor.constraint(equalTo: tabsHost.bottomAnchor, constant: -4),

            bottomStack.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -12),
            bottomStack.centerXAnchor.constraint(equalTo: centerXAnchor),

            divider.topAnchor.constraint(equalTo: topAnchor),
            divider.bottomAnchor.constraint(equalTo: bottomAnchor),
            divider.trailingAnchor.constraint(equalTo: trailingAnchor),
            divider.widthAnchor.constraint(equalToConstant: 1),
        ])
    }

    private func wireCallbacks() {
        meButton.onClick = { [weak self] in self?.onProfile?() }
        otherButton.onClick = { [weak self] in
            guard let self, !self.otherAccountId.isEmpty else { return }
            self.onSwitchAccount?(self.otherAccountId)
        }
        deckButton.onClick = { [weak self] in self?.onDeckMenu?() }
        composeButton.onClick = { [weak self] in self?.onCompose?() }
        updateButton.onClick = { [weak self] in self?.onUpdate?() }
        settingsButton.onClick = { [weak self] in self?.onSettings?() }
        xProButton.onClick = { [weak self] in self?.onToggleXPro?() }
    }

    func tabAnchorView(for vid: String) -> NSView? {
        tabRows.first(where: { $0.tab.vid == vid })
    }

    func apply(json: String) {
        guard let data = json.data(using: .utf8),
              let state = try? JSONDecoder().decode(SidebarState.self, from: data) else { return }
        apply(state)
    }

    func apply(_ state: SidebarState) {
        guard state != currentState else { return }
        currentState = state

        let accent = parseColor(state.accent) ?? NSColor(srgbRed: 0.27, green: 0.56, blue: 0.90, alpha: 1)
        let onAccent = parseColor(state.onAccent) ?? .white

        composeButton.updateColors(accent: accent, onAccent: onAccent)
        updateButton.updateColors(accent: accent, onAccent: onAccent)
        dropIndicator.layer?.backgroundColor = accent.cgColor

        if let me = state.me {
            let initial = me.handle.first.map { String($0).uppercased() } ?? ""
            meButton.configure(avatarURL: me.avatar, fallbackInitial: initial, title: me.title)
        } else {
            meButton.configure(avatarURL: "", fallbackInitial: "", title: "Your profile")
        }

        if let other = state.other {
            otherAccountId = other.id
            otherButton.isHidden = false
            let cleaned = other.name.replacingOccurrences(of: "@", with: "")
            let initial = cleaned.first.map { String($0).uppercased() } ?? ""
            otherButton.configure(avatarURL: other.avatar, fallbackInitial: initial, title: other.title, unread: other.notes, accent: accent, onAccent: onAccent)
        } else {
            otherAccountId = ""
            otherButton.isHidden = true
        }

        if let deck = state.deck {
            deckButton.isHidden = false
            deckButton.configure(icon: deck.icon, title: deck.title)
        } else {
            deckButton.isHidden = true
        }

        if let ver = state.updateVersion, !ver.isEmpty {
            updateButton.isHidden = false
            let label = "Sweeter \(ver) is available"
            updateButton.toolTip = label
            updateButton.setAccessibilityLabel(label)
        } else {
            updateButton.isHidden = true
        }

        reconcileTabs(state.tabs, accent: accent)
    }

    private func reconcileTabs(_ tabs: [SidebarState.Tab], accent: NSColor) {
        let sameOrder = tabRows.count == tabs.count && zip(tabRows, tabs).allSatisfy { $0.tab.vid == $1.vid }
        if sameOrder {
            for (row, tab) in zip(tabRows, tabs) {
                row.apply(tab, accent: accent)
            }
            return
        }

        var existingByVid: [String: SidebarTabRow] = [:]
        for row in tabRows {
            existingByVid[row.tab.vid] = row
            tabsStack.removeArrangedSubview(row)
            row.removeFromSuperview()
        }

        var nextRows: [SidebarTabRow] = []
        for tab in tabs {
            let row: SidebarTabRow
            if let reused = existingByVid[tab.vid] {
                reused.apply(tab, accent: accent)
                row = reused
            } else {
                row = SidebarTabRow(tab: tab, accent: accent)
                row.windowActive = windowActive
                row.onSelect = { [weak self] vid in self?.onFocusColumn?(vid) }
                row.onContextMenu = { [weak self] vid in self?.onColumnMenu?(vid) }
                row.onDragMoved = { [weak self] src, pt in self?.handleTabDragMoved(src, windowPoint: pt) }
                row.onDragEnded = { [weak self] src, pt in self?.handleTabDragEnded(src, windowPoint: pt) }
            }
            tabsStack.addArrangedSubview(row)
            nextRows.append(row)
        }
        tabRows = nextRows
    }

    // MARK: - Tab Drag Reorder

    private func movableDrop(for source: SidebarTabRow, windowPoint: NSPoint) -> (targetVid: String, indicatorY: CGFloat)? {
        let pt = tabsHost.convert(windowPoint, from: nil)
        let movables = tabRows.filter { $0.tab.movable }
        guard movables.count > 1, let srcIdx = movables.firstIndex(where: { $0 === source }) else { return nil }

        // Insertion slot in 0...movables.count using row frames converted into
        // flipped tabsHost coordinates (tabsStack itself is unflipped).
        let frames = movables.map { $0.convert($0.bounds, to: tabsHost) }
        var insertIdx = movables.count
        for (i, r) in frames.enumerated() {
            if pt.y < r.midY {
                insertIdx = i
                break
            }
        }
        // Dropping right above or below itself is a no-op.
        if insertIdx == srcIdx || insertIdx == srcIdx + 1 { return nil }

        let targetRow = insertIdx > srcIdx ? movables[insertIdx - 1] : movables[insertIdx]
        let indicatorY: CGFloat
        if insertIdx < frames.count {
            indicatorY = frames[insertIdx].minY - 2
        } else {
            indicatorY = frames[frames.count - 1].maxY + 1
        }
        return (targetRow.tab.vid, indicatorY)
    }

    private func handleTabDragMoved(_ source: SidebarTabRow, windowPoint: NSPoint) {
        guard let drop = movableDrop(for: source, windowPoint: windowPoint) else {
            dropTargetVid = nil
            dropIndicator.isHidden = true
            return
        }
        if dropTargetVid != drop.targetVid {
            NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
        }
        dropTargetVid = drop.targetVid
        dropIndicator.frame = NSRect(x: 16, y: drop.indicatorY, width: 44, height: 2)
        dropIndicator.isHidden = false
    }

    private func handleTabDragEnded(_ source: SidebarTabRow, windowPoint: NSPoint) {
        let drop = movableDrop(for: source, windowPoint: windowPoint)
        dropIndicator.isHidden = true
        let targetVid = drop?.targetVid
        dropTargetVid = nil
        guard let targetVid, targetVid != source.tab.vid else { return }
        onReorderColumn?(source.tab.vid, targetVid)
    }
}
