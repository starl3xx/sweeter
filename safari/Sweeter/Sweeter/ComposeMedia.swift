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
import ImageIO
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
    /// Made from another photo by Fit or Split (ComposePicture): the
    /// original, which Undo brings back, and which piece this is.
    private(set) var from: ComposeMedia?
    /// The part of `from` a crop kept (ComposeCropView); nil: not cropped.
    private(set) var crop: CGRect?
    /// The part of `from` a trim kept; nil: not trimmed.
    private(set) var cut: CMTimeRange?
    /// A video's captions, as an .srt file: its name and its text.
    var captions: (name: String, data: Data)?
    private(set) var piece: (number: Int, of: Int)?
    /// The color along its top and bottom edges if that is one flat color (a
    /// screenshot's); nil if not, or not known. Computed off-main-thread when
    /// the downsampled thumbnail loads.
    private(set) var edge: CGColor?
    /// Its Content Credentials say it was made with AI (AIMark), or those of
    /// the file it was made from do. Read as the thumbnail loads.
    var toldAI: Bool { told || from?.toldAI == true }
    private var told = false
    private var reading: Task<Bool, Never>?
    var onToldAI: (() -> Void)?
    /// Kept while it works: a generator let go of never calls back.
    private var generator: AVAssetImageGenerator?
    private var loadingThumb = false
    private var thumbWaiters: [(NSImage?) -> Void] = []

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

    /// A trimmed video, which Undo makes the whole one again.
    convenience init?(trimmed url: URL, from: ComposeMedia, cut: CMTimeRange) {
        self.init(url: url)
        self.from = from
        self.cut = cut
        captions = from.captions
    }

    /// A photo made from `from`.
    init(made: ComposePicture.Made, from: ComposeMedia, tag: String, piece: (number: Int, of: Int)? = nil, crop: CGRect? = nil) {
        self.crop = crop
        url = nil
        data = made.data
        type = made.png ? "image/png" : "image/jpeg"
        name = (from.name as NSString).deletingPathExtension + "-" + tag + (made.png ? ".png" : ".jpg")
        size = made.data.count
        self.from = from
        self.piece = piece
    }

    var isPhoto: Bool { type.hasPrefix("image/") }
    var isVideo: Bool { type.hasPrefix("video/") }
    /// The file of a video, for its trim sheet.
    var file: URL? { isVideo ? url : nil }
    /// A photo Fit and Split can work with (a GIF would stop moving).
    var isStill: Bool { isPhoto && type != "image/gif" }
    /// “Photo”, “GIF”, or “Video”.
    var kindName: String { isStill ? "Photo" : isVideo ? "Video" : "GIF" }
    /// “3 photos”, “1 video”, “2 photos, 1 GIF” (text.js mediaWords).
    static func words(_ list: [ComposeMedia]) -> String {
        [("Photo", "photo"), ("Video", "video"), ("GIF", "GIF")].compactMap { kind, word in
            let n = list.count { $0.kindName == kind }
            return n == 0 ? nil : "\(n) \(word)\(n == 1 ? "" : "s")"
        }.joined(separator: ", ")
    }
    var badge: String? { type == "image/gif" ? "GIF" : type.hasPrefix("video/") ? "VIDEO" : nil }

    /// The bytes, read when the post goes (a video is mapped, not copied).
    nonisolated static func readBytes(data: Data?, url: URL?) throws -> Data {
        if let data { return data }
        guard let url else { throw CocoaError(.fileNoSuchFile) }
        return try Data(contentsOf: url, options: .mappedIfSafe)
    }

    func bytes() throws -> Data {
        try Self.readBytes(data: data, url: url)
    }

    /// Snapshot of backing storage so off-main-thread tasks can read bytes safely.
    var byteSource: (data: Data?, url: URL?) { (data, url) }

    /// Returns once `toldAI` is known: read once, from the file it was all
    /// made from. A post waits for it, so a changed photo can't go without.
    func readAI() async {
        if let from { return await from.readAI() }
        let source = byteSource, video = isVideo, size = size
        let read = reading ?? Task.detached(priority: .userInitiated) { AIMark.told(source, video: video, size: size) }
        reading = read
        guard await read.value, !told else { return }
        told = true
        onToldAI?()
    }

    /// A downsampled thumbnail (max 640 px) decoded off the main thread, or a
    /// video's first frame.
    func loadThumb(_ done: @escaping (NSImage?) -> Void) {
        if let thumb { return done(thumb) }
        thumbWaiters.append(done)
        guard !loadingThumb else { return }
        loadingThumb = true
        Task { await readAI() }
        let finish: (NSImage?, CGColor?) -> Void = { [weak self] img, edgeColor in
            guard let self else { return }
            self.loadingThumb = false
            self.thumb = img
            if edgeColor != nil { self.edge = edgeColor }
            let waiters = self.thumbWaiters
            self.thumbWaiters = []
            for cb in waiters { cb(img) }
        }
        if !type.hasPrefix("video/") {
            let srcData = data
            let srcURL = url
            Task.detached(priority: .userInitiated) {
                let src: CGImageSource? = srcData.flatMap { CGImageSourceCreateWithData($0 as CFData, nil) }
                    ?? srcURL.flatMap { CGImageSourceCreateWithURL($0 as CFURL, nil) }
                let opts: [CFString: Any] = [
                    kCGImageSourceCreateThumbnailFromImageAlways: true,
                    kCGImageSourceCreateThumbnailWithTransform: true,
                    kCGImageSourceThumbnailMaxPixelSize: 640,
                    kCGImageSourceShouldCacheImmediately: true,
                ]
                let cg = src.flatMap { CGImageSourceCreateThumbnailAtIndex($0, 0, opts as CFDictionary) }
                let edgeColor = cg.flatMap(ComposePicture.edge)
                let img = cg.map { NSImage(cgImage: $0, size: NSSize(width: $0.width, height: $0.height)) }
                await MainActor.run { finish(img, edgeColor) }
            }
            return
        }
        guard let url else { return finish(nil, nil) }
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
                    finish(img, nil)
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
    /// Fit (true), Split (false), and Undo of either.
    var onChange: ((Bool) -> Void)?
    var onUndo: (() -> Void)?
    /// Crop a photo, trim a video, and a video's captions.
    var onCrop: (() -> Void)?
    var onTrim: (() -> Void)?
    var onCaptions: ((NSView) -> Void)?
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
    private let fit = ComposePill("Fit", tone: .chip)
    private let split = ComposePill("Split", tone: .chip)
    private let undo = ComposePill("Undo", tone: .chip)
    private let tools = NSStackView()
    private let cropButton = ComposePill("", tone: .dark, symbol: "crop")
    private let trimButton = ComposePill("Trim", tone: .dark)
    private let captionsButton = ComposePill("CC", tone: .dark)
    /// At the left: the description, the crop, or a video's own.
    private let own = NSStackView()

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
        for (pill, action, tip) in [(cropButton, #selector(cropPressed), "Crop"), (trimButton, #selector(trimPressed), "Trim the video"), (captionsButton, #selector(captionsPressed), "Add captions")] {
            pill.pillHeight = 20
            pill.pillFont = .systemFont(ofSize: 10, weight: .bold)
            pill.target = self
            pill.action = action
            pill.toolTip = tip
            pill.setAccessibilityLabel(tip)
        }
        cropButton.isHidden = !(media?.isStill == true && media?.piece == nil)
        trimButton.isHidden = media?.file == nil
        captionsButton.isHidden = media?.isVideo != true
        own.spacing = 4
        own.setViews([altButton, cropButton, trimButton, captionsButton], in: .leading)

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

        for pill in [fit, split, undo] {
            pill.pillHeight = 20
            pill.pillFont = .systemFont(ofSize: 10, weight: .bold)
            pill.target = self
            pill.action = #selector(toolPressed(_:))
            pill.isHidden = true
        }
        fit.toolTip = "Show all of it in the feed, with a plain band above and below"
        undo.toolTip = "Bring the original photo back"
        tools.spacing = 4
        tools.setViews([crop, fit, split, undo], in: .trailing)

        for v in [remove, own, badge, tools] as [NSView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            addSubview(v)
        }
        NSLayoutConstraint.activate([
            remove.topAnchor.constraint(equalTo: topAnchor, constant: 6),
            remove.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -6),
            own.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -7),
            own.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 7),
            tools.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -7),
            tools.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -7),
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

    /// How much of the photo's width X leaves out in the feed, 0 to 1, and
    /// what can be done about it: Fit, or Split into so many pieces.
    func showCrop(_ cut: Double, fits: Bool = false, pieces: Int = 0) {
        let percent = Int((cut * 100).rounded())
        if percent >= 1 {
            crop.stringValue = " \(percent)% cropped "
            crop.toolTip = "In the feed, X shows the middle of this photo and leaves \(percent)% of its width out. Opened, it shows whole."
        } else if let p = media?.piece {
            crop.stringValue = " \(p.number) of \(p.of) "
            crop.toolTip = nil
        }
        crop.isHidden = percent < 1 && media?.piece == nil
        let still = media?.isStill == true
        fit.isHidden = !(fits && still && media?.piece == nil)
        // Not a screenshot: its lines of text would be cut.
        split.isHidden = !(pieces > 1 && still && (media?.from == nil || media?.crop != nil) && aspect != nil && media?.edge == nil)
        split.toolTip = "Cut it into \(pieces) photos to swipe through"
        undo.isHidden = media?.from == nil
    }

    @objc private func toolPressed(_ sender: NSButton) {
        if sender === undo { onUndo?() } else { onChange?(sender === fit) }
    }

    // Moving it in the row: a drag, or ⇧← and ⇧→ while it has the keyboard.
    // (The window moves by its background, so not from here.)
    override var mouseDownCanMoveWindow: Bool { false }
    override var acceptsFirstResponder: Bool { row != nil }
    // A press on a label is a press on the picture.
    override func hitTest(_ point: NSPoint) -> NSView? {
        let hit = super.hitTest(point)
        return hit === crop || hit === badge || hit === tools || hit === own ? self : hit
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
        captionsButton.trailingSymbol = media?.captions != nil ? "checkmark" : nil
        captionsButton.toolTip = media?.captions?.name ?? "Add captions"
        captionsButton.setAccessibilityLabel(media?.captions != nil ? "Captions added" : "Add captions")
        cropButton.toolTip = media?.crop != nil ? "Crop again" : "Crop"
        if media?.isVideo == true { undo.isHidden = media?.from == nil }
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
    @objc private func cropPressed() { onCrop?() }
    @objc private func trimPressed() { onTrim?() }
    @objc private func captionsPressed() { onCaptions?(captionsButton) }
}

/// How X lays several photos out, as the page says it (lib/carousel.js, the
/// one place with X's rule): the row's height is k of its width, plus px;
/// each photo's box, as width over height; and how much of each X cuts off.
struct ComposeRowLayout: Decodable {
    let k: Double
    let px: Double
    let shapes: [Double]
    let cuts: [Double]
    /// For each photo, the shape Fit pads it to, and the pieces Split cuts it
    /// into (shares of its width), when they can help.
    var fits: [Double?] = []
    var splits: [[ComposePicture.Part]?] = []
    /// Every photo X would crop, fitted at once: the shape for each, nil
    /// where it stays; nil when fewer than two can be.
    var all: [Double?]?
}

/// Fit and Split's work on a photo's bytes, off the main thread. The numbers
/// come from the page (lib/carousel.js). After Post Preview for X.
nonisolated enum ComposePicture {
    struct Part: Decodable, Sendable {
        let x: Double
        let w: Double
    }
    struct Made: Sendable {
        let data: Data
        let png: Bool
    }
    /// X keeps no more pixels of a photo, and takes no more bytes.
    static let longest = 4096.0
    static let heaviest = 5 * 1024 * 1024

    /// Upright, at its full size.
    private static func open(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let w = props[kCGImagePropertyPixelWidth] as? Int, let h = props[kCGImagePropertyPixelHeight] as? Int else { return nil }
        return CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(w, h),
        ] as CFDictionary)
    }

    /// All of it, on a band of its edge's color (else black or white) above
    /// and below that makes it `shape` wide for its height.
    static func fitted(_ data: Data, png: Bool, shape: Double, dark: Bool) -> Made? {
        guard shape > 0, let img = open(data) else { return nil }
        let w = Double(img.width), h = Double(img.height)
        return draw(img, x: 0, w: w, tall: max(h, (w / shape).rounded(.up)), pad: edge(img) ?? CGColor(gray: dark ? 0 : 1, alpha: 1), png: png)
    }

    /// The part of it a crop keeps, in parts from its top left corner.
    static func cropped(_ data: Data, png: Bool, webp: Bool, part: CGRect) -> Made? {
        guard let img = open(data) else { return nil }
        let w = Double(img.width), h = Double(img.height)
        let r = CGRect(x: (part.minX * w).rounded(), y: (part.minY * h).rounded(), width: max(1, (part.width * w).rounded()), height: max(1, (part.height * h).rounded()))
        guard let cut = img.cropping(to: r) else { return nil }
        return draw(cut, x: 0, w: Double(cut.width), tall: Double(cut.height), pad: nil, png: png || (webp && seeThrough(cut)))
    }

    static func pieces(_ data: Data, png: Bool, webp: Bool, parts: [Part]) -> [Made]? {
        guard let img = open(data) else { return nil }
        let w = Double(img.width)
        let png = png || (webp && seeThrough(img))
        var made: [Made] = []
        for p in parts {
            let x = (p.x * w).rounded()
            guard let one = draw(img, x: x, w: min((p.w * w).rounded(), w - x), tall: Double(img.height), pad: nil, png: png) else { return nil }
            made.append(one)
        }
        return made
    }

    private static func draw(_ img: CGImage, x: Double, w: Double, tall: Double, pad: CGColor?, png: Bool) -> Made? {
        let s = min(1, longest / max(w, tall))
        let width = max(1, Int((w * s).rounded())), height = max(1, Int((tall * s).rounded()))
        let rgb = img.colorSpace.flatMap { $0.model == .rgb && $0.supportsOutput ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)!
        let alpha = pad == nil && png ? CGImageAlphaInfo.premultipliedLast : .noneSkipLast
        guard width <= 16384, let g = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: rgb, bitmapInfo: alpha.rawValue) else { return nil }
        if let pad {
            g.setFillColor(pad)
            g.fill(CGRect(x: 0, y: 0, width: width, height: height))
        } else if !png {
            g.setFillColor(CGColor(gray: 1, alpha: 1))
            g.fill(CGRect(x: 0, y: 0, width: width, height: height))
        }
        g.interpolationQuality = .high
        let high = Double(img.height) * s
        g.draw(img, in: CGRect(x: -x * s, y: ((Double(height) - high) / 2).rounded(), width: Double(img.width) * s, height: high))
        guard let out = g.makeImage() else { return nil }
        if png, let data = encode(out, .png, 1), data.count <= heaviest { return Made(data: data, png: true) }
        // A JPEG has nothing to see through: that is white.
        var flat = out
        if alpha == .premultipliedLast {
            g.setBlendMode(.destinationOver)
            g.setFillColor(CGColor(gray: 1, alpha: 1))
            g.fill(CGRect(x: 0, y: 0, width: width, height: height))
            flat = g.makeImage() ?? out
        }
        for q in [0.92, 0.85, 0.75, 0.6] {
            guard let data = encode(flat, .jpeg, q) else { return nil }
            if data.count <= heaviest || q == 0.6 { return Made(data: data, png: false) }
        }
        return nil
    }

    private static func seeThrough(_ img: CGImage) -> Bool {
        guard let rgb = CGColorSpace(name: CGColorSpace.sRGB),
              let g = CGContext(data: nil, width: 64, height: 64, bitsPerComponent: 8, bytesPerRow: 256, space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        g.draw(img, in: CGRect(x: 0, y: 0, width: 64, height: 64))
        guard let bytes = g.data?.assumingMemoryBound(to: UInt8.self) else { return false }
        return (0 ..< 4096).contains { bytes[$0 * 4 + 3] < 250 }
    }

    /// A piece's description: the photo's, with room for which part it is
    /// (X counts UTF-16 units).
    static func partAlt(_ alt: String, _ k: Int, of n: Int) -> String {
        var cut = alt
        while cut.utf16.count > 975 { cut.removeLast() }
        return cut + " (part \(k) of \(n))"
    }

    private static func encode(_ img: CGImage, _ type: UTType, _ quality: Double) -> Data? {
        let data = NSMutableData()
        guard let to = CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(to, img, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
        return CGImageDestinationFinalize(to) ? data as Data : nil
    }

    /// The one color of its top and bottom edges, or nil (carousel.js
    /// flatColor's rule).
    static func edge(_ img: CGImage) -> CGColor? {
        guard img.width > 0, img.height > 0, let rgb = CGColorSpace(name: CGColorSpace.sRGB),
              let g = CGContext(data: nil, width: 64, height: 2, bitsPerComponent: 8, bytesPerRow: 256, space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        for (row, y) in [(1, 0), (0, img.height - 1)] {
            guard let line = img.cropping(to: CGRect(x: 0, y: y, width: img.width, height: 1)) else { return nil }
            g.draw(line, in: CGRect(x: 0, y: row, width: 64, height: 1))
        }
        guard let bytes = g.data?.assumingMemoryBound(to: UInt8.self) else { return nil }
        // Find per-channel medians via 256-bucket histograms (zero heap array churn).
        var hist = [Int](repeating: 0, count: 256)
        var mid = (0, 0, 0, 0)
        func median(_ channel: Int) -> Int {
            for i in 0 ..< 256 { hist[i] = 0 }
            for i in 0 ..< 128 { hist[Int(bytes[i * 4 + channel])] += 1 }
            var acc = 0
            for v in 0 ..< 256 {
                acc += hist[v]
                if acc > 64 { return v }
            }
            return 255
        }
        mid.0 = median(0)
        mid.1 = median(1)
        mid.2 = median(2)
        mid.3 = median(3)
        guard mid.3 > 250 else { return nil }
        var off = 0
        for i in 0 ..< 128 {
            let base = i * 4
            if abs(Int(bytes[base]) - mid.0) > 12 ||
               abs(Int(bytes[base + 1]) - mid.1) > 12 ||
               abs(Int(bytes[base + 2]) - mid.2) > 12 ||
               abs(Int(bytes[base + 3]) - mid.3) > 12 {
                off += 1
            }
        }
        guard off * 10 <= 128 else { return nil }
        return CGColor(srgbRed: Double(mid.0) / 255, green: Double(mid.1) / 255, blue: Double(mid.2) / 255, alpha: 1)
    }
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
            t.setAccessibilityLabel(new.count > 1 ? "\(t.media?.kindName ?? "GIF") \(i + 1) of \(new.count). Shift and the arrow keys move it." : "Attached media")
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
            tiles[0].showCrop(0, pieces: layoutOfX?.splits.first??.count ?? 0)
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
            let pieces = x.flatMap { $0.splits.indices.contains(i) ? $0.splits[i]?.count : nil }
            t.showCrop(x?.cuts[i] ?? 0, fits: x.map { $0.fits.indices.contains(i) && $0.fits[i] != nil } ?? false, pieces: pieces ?? 0)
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
            let nextTo = Self.landing(from, by: dx, spots)
            if nextTo != to {
                NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
            }
            to = nextTo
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
