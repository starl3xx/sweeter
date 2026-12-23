//
//  MediaLightboxWindow.swift
//  Sweeter
//
//  Native AppKit media viewer window for photos, videos, and GIFs:
//  - Photos: instant large → orig upgrade, native NSScrollView pinch/pan/double-click
//    zoom, Copy Image, Save Image, Share, Open Original, and neighbor preloading.
//  - Videos & GIFs: native AVPlayerView with hardware decode, native PiP, smooth
//    looping for GIFs, and immediate AVPlayer teardown on step/close.
//

import AVFoundation
import AVKit
import Cocoa
import UniformTypeIdentifiers

// MARK: - Payload

struct LightboxPayload: Decodable {
    struct Person: Decodable {
        let name: String
        let handle: String
    }

    struct Item: Decodable {
        let type: String // "photo" | "video" | "gif"
        let url: String
        let origUrl: String
        let poster: String?
        let alt: String?
        /// A video's stream, which has its captions when X has any.
        let hls: String?
        let w: Double?
        let h: Double?
        /// The people tagged in it, and whose video it is.
        let tags: [Person]?
        let from: Person?
    }

    let token: Int
    let items: [Item]
    let index: Int
    /// The second to start the first video from (a time in the post's text).
    let at: Double?
    let authorName: String
    let authorHandle: String
    let text: String
    let postUrl: String?
}

// MARK: - Centered Zoomable Photo Scroll View

private final class LightboxClipView: NSClipView {
    override func constrainBoundsRect(_ proposedBounds: NSRect) -> NSRect {
        var rect = super.constrainBoundsRect(proposedBounds)
        guard let doc = documentView else { return rect }
        let docFrame = doc.frame
        if rect.size.width > docFrame.size.width {
            rect.origin.x = (docFrame.size.width - rect.size.width) / 2
        }
        if rect.size.height > docFrame.size.height {
            rect.origin.y = (docFrame.size.height - rect.size.height) / 2
        }
        return rect
    }
}

private final class LightboxDragSnapshot: NSObject, Sendable {
    let tiff: Data
    let filename: String
    init(tiff: Data, filename: String) {
        self.tiff = tiff
        self.filename = filename
    }
}

private final class LightboxPhotoView: NSScrollView, NSDraggingSource, NSFilePromiseProviderDelegate {
    private let imageView = NSImageView()
    private var naturalSize: NSSize = .zero
    private var dragOrigin: NSPoint?
    private var dragScrollOrigin: NSPoint = .zero
    private var exportOrigin: NSPoint?
    private var swipeAccumX: CGFloat = 0
    private var swipeTriggered = false

    var suggestedFilename = "Photo.png"
    var canSwipe = false
    var onSwipe: ((Int) -> Void)?

    private static let dragQueue: OperationQueue = {
        let q = OperationQueue()
        q.qualityOfService = .userInitiated
        return q
    }()

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        let clip = LightboxClipView()
        clip.drawsBackground = false
        contentView = clip
        drawsBackground = false
        borderType = .noBorder
        hasVerticalScroller = false
        hasHorizontalScroller = false
        allowsMagnification = true
        minMagnification = 1.0
        maxMagnification = 4.0

        imageView.imageScaling = .scaleProportionallyUpOrDown
        imageView.imageAlignment = .alignCenter
        documentView = imageView
    }

    required init?(coder: NSCoder) { fatalError() }

    var currentImage: NSImage? { imageView.image }

    func setImage(_ image: NSImage?, naturalSize hint: NSSize? = nil, preserveZoom: Bool = false) {
        imageView.image = image
        if let image {
            naturalSize = hint.flatMap { $0.width > 0 && $0.height > 0 ? $0 : nil } ?? image.size
        } else {
            naturalSize = .zero
        }
        if !preserveZoom || magnification <= 1.001 {
            magnification = 1.0
            fitToBounds()
        }
    }

    func fitToBounds() {
        let avail = bounds.size
        guard avail.width > 10, avail.height > 10 else { return }
        let imgSize = naturalSize.width > 0 && naturalSize.height > 0 ? naturalSize : avail
        let scale = min(avail.width / imgSize.width, avail.height / imgSize.height, 1.0)
        let w = max(1, floor(imgSize.width * scale))
        let h = max(1, floor(imgSize.height * scale))
        imageView.frame = NSRect(x: 0, y: 0, width: w, height: h)
        if magnification <= 1.001 {
            magnification = 1.0
            contentView.scroll(to: contentView.constrainBoundsRect(contentView.bounds).origin)
            reflectScrolledClipView(contentView)
        }
    }

    func zoom(by factor: CGFloat) {
        let next = max(minMagnification, min(maxMagnification, magnification * factor))
        animator().magnification = next
    }

    func resetZoom() {
        if magnification > 1.05 {
            NSHapticFeedbackManager.defaultPerformer.perform(.levelChange, performanceTime: .now)
        }
        animator().magnification = 1.0
    }

    override func layout() {
        super.layout()
        if magnification <= 1.001 { fitToBounds() }
    }

    override func scrollWheel(with event: NSEvent) {
        if canSwipe, magnification <= 1.05, let onSwipe, event.hasPreciseScrollingDeltas {
            if event.phase == .began {
                swipeAccumX = 0
                swipeTriggered = false
            } else if event.phase == .ended || event.phase == .cancelled {
                swipeAccumX = 0
                swipeTriggered = false
            } else if event.momentumPhase == [], !swipeTriggered,
                      abs(event.scrollingDeltaX) > abs(event.scrollingDeltaY) * 1.2 {
                swipeAccumX += event.scrollingDeltaX
                if abs(swipeAccumX) >= 55 {
                    swipeTriggered = true
                    NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
                    onSwipe(swipeAccumX < 0 ? 1 : -1)
                }
                return
            }
        } else {
            swipeAccumX = 0
            swipeTriggered = false
        }
        super.scrollWheel(with: event)
    }

    override func mouseDown(with event: NSEvent) {
        exportOrigin = nil
        if event.clickCount == 2 {
            let pt = imageView.convert(event.locationInWindow, from: nil)
            NSHapticFeedbackManager.defaultPerformer.perform(.levelChange, performanceTime: .now)
            if magnification > 1.05 {
                animator().magnification = 1.0
            } else {
                let target: CGFloat = naturalSize.width > imageView.frame.width * 1.15
                    ? min(maxMagnification, max(1.8, naturalSize.width / max(1, imageView.frame.width)))
                    : 2.0
                animator().setMagnification(target, centeredAt: pt)
            }
            return
        }
        if magnification > 1.05 {
            dragOrigin = event.locationInWindow
            dragScrollOrigin = contentView.bounds.origin
            NSCursor.closedHand.set()
        } else if imageView.image != nil {
            exportOrigin = event.locationInWindow
        }
    }

    override func mouseDragged(with event: NSEvent) {
        if let origin = dragOrigin, magnification > 1.05 {
            let dx = (event.locationInWindow.x - origin.x) / magnification
            let dy = (event.locationInWindow.y - origin.y) / magnification
            let proposed = NSPoint(x: dragScrollOrigin.x - dx, y: dragScrollOrigin.y - dy)
            let clamped = contentView.constrainBoundsRect(NSRect(origin: proposed, size: contentView.bounds.size))
            contentView.scroll(to: clamped.origin)
            reflectScrolledClipView(contentView)
            return
        }
        if let origin = exportOrigin, magnification <= 1.05,
           hypot(event.locationInWindow.x - origin.x, event.locationInWindow.y - origin.y) >= 6,
           let img = imageView.image,
           let tiff = img.tiffRepresentation {
            exportOrigin = nil
            let provider = NSFilePromiseProvider(fileType: UTType.png.identifier, delegate: self)
            provider.userInfo = LightboxDragSnapshot(tiff: tiff, filename: suggestedFilename)
            let item = NSDraggingItem(pasteboardWriter: provider)
            let sz = img.size
            let scale = min(1, 160 / max(1, max(sz.width, sz.height)))
            let thumbSize = NSSize(width: max(32, floor(sz.width * scale)), height: max(32, floor(sz.height * scale)))
            let loc = convert(event.locationInWindow, from: nil)
            let frame = NSRect(x: loc.x - thumbSize.width / 2, y: loc.y - thumbSize.height / 2, width: thumbSize.width, height: thumbSize.height)
            item.setDraggingFrame(frame, contents: img)
            beginDraggingSession(with: [item], event: event, source: self)
        }
    }

    override func mouseUp(with event: NSEvent) {
        exportOrigin = nil
        if dragOrigin != nil {
            dragOrigin = nil
            NSCursor.arrow.set()
        }
    }

    func draggingSession(_ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext) -> NSDragOperation {
        .copy
    }

    func filePromiseProvider(_ filePromiseProvider: NSFilePromiseProvider, fileNameForType fileType: String) -> String {
        let base = (filePromiseProvider.userInfo as? LightboxDragSnapshot)?.filename ?? suggestedFilename
        let stem = (base as NSString).deletingPathExtension
        return (stem.isEmpty ? "Photo" : stem) + ".png"
    }

    func operationQueue(for filePromiseProvider: NSFilePromiseProvider) -> OperationQueue {
        Self.dragQueue
    }

    nonisolated func filePromiseProvider(_ filePromiseProvider: NSFilePromiseProvider, writePromiseTo url: URL, completionHandler: @escaping (Error?) -> Void) {
        let snapshot = filePromiseProvider.userInfo as? LightboxDragSnapshot
        guard let tiff = snapshot?.tiff,
              let rep = NSBitmapImageRep(data: tiff),
              let png = rep.representation(using: .png, properties: [:]) else {
            completionHandler(CocoaError(.fileWriteUnknown))
            return
        }
        do {
            try png.write(to: url, options: .atomic)
            completionHandler(nil)
        } catch {
            completionHandler(error)
        }
    }
}

// MARK: - A person's name

/// A name to click in the caption. It takes no keys: the arrows and Space
/// stay the viewer's.
private final class PersonButton: NSButton {
    private let run: (NSButton) -> Void

    init(_ title: String, tip: String, run: @escaping (NSButton) -> Void) {
        self.run = run
        super.init(frame: .zero)
        isBordered = false
        refusesFirstResponder = true
        toolTip = tip
        setButtonType(.momentaryChange)
        lineBreakMode = .byTruncatingTail
        self.title = title
        paint(under: false)
        // Long names share the row: each gives way, and none disappears.
        setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        widthAnchor.constraint(lessThanOrEqualToConstant: 200).isActive = true
        let least = widthAnchor.constraint(greaterThanOrEqualToConstant: min(56, ceil(intrinsicContentSize.width)))
        least.priority = .init(999)
        least.isActive = true
        target = self
        action = #selector(pressed)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self))
    }

    required init?(coder: NSCoder) { fatalError() }

    private func paint(under: Bool) {
        let style = NSMutableParagraphStyle()
        style.lineBreakMode = .byTruncatingTail
        attributedTitle = NSAttributedString(string: title, attributes: [
            .font: NSFont.systemFont(ofSize: 12, weight: .semibold),
            .foregroundColor: NSColor(white: 1, alpha: 0.92),
            .underlineStyle: under ? NSUnderlineStyle.single.rawValue : 0,
            .paragraphStyle: style,
        ])
    }

    @objc private func pressed() { run(self) }
    override func mouseEntered(with event: NSEvent) { paint(under: true) }
    override func mouseExited(with event: NSEvent) { paint(under: false) }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
}

// MARK: - Lightbox Window

private final class LightboxNSWindow: NSWindow {
    var onKey: ((NSEvent) -> Bool)?

    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }

    override func keyDown(with event: NSEvent) {
        if onKey?(event) == true { return }
        super.keyDown(with: event)
    }

    override func cancelOperation(_ sender: Any?) {
        close()
    }
}

// MARK: - Lightbox Window Controller

@MainActor
final class MediaLightboxController: NSObject, NSWindowDelegate {
    private static let photoCache: NSCache<NSString, NSImage> = {
        let c = NSCache<NSString, NSImage>()
        c.countLimit = 16
        return c
    }()

    private let panel: LightboxNSWindow
    private let photoView = LightboxPhotoView()
    private let playerView = AVPlayerView()
    private let spinner = NSProgressIndicator()
    private let topBar: NSView
    private let topBarContent: NSView
    private let countLabel = NSTextField(labelWithString: "")
    private let captionBar: NSView
    private let captionBarContent: NSView
    private let captionLabel = NSTextField(wrappingLabelWithString: "")
    private let peopleRow = NSStackView()
    private let dotsStack = NSStackView()

    private var prevBtnRef: NSButton!
    private var nextBtnRef: NSButton!
    private var copyBtnRef: NSButton!
    private var saveBtnRef: NSButton!
    private var shareBtnRef: NSButton!
    private var openBtnRef: NSButton!
    private var ccBtnRef: NSButton!

    private var payload: LightboxPayload?
    private var startAt: Double = 0
    /// Where the video is going, until it is there.
    private var seeking: CMTime?
    private var activeToken = 0
    private var currentIndex = 0
    private var loadToken = 0
    private var player: AVPlayer?
    private var looper: AVPlayerLooper?
    /// The video's stream, once it is known to have captions.
    private var captioned: URL?
    private var captionsOn = false
    private var sharePicker: NSSharingServicePicker?

    var onClose: ((Int) -> Void)?
    /// A name was clicked: whose profile to open.
    var onPerson: ((String) -> Void)?
    var window: NSWindow { panel }
    var isVisible: Bool { panel.isVisible }

    private static func makeFloatingCapsule(glassRadius: CGFloat, fallbackRadius: CGFloat) -> (container: NSView, content: NSView) {
        if #available(macOS 26.0, *) {
            let glass = NSGlassEffectView()
            glass.translatesAutoresizingMaskIntoConstraints = false
            glass.style = .regular
            glass.cornerRadius = glassRadius
            glass.tintColor = NSColor(srgbRed: 0.08, green: 0.08, blue: 0.10, alpha: 0.35)
            let content = NSView()
            content.translatesAutoresizingMaskIntoConstraints = false
            glass.contentView = content
            return (glass, content)
        }
        let vfx = NSVisualEffectView()
        vfx.translatesAutoresizingMaskIntoConstraints = false
        vfx.material = .hudWindow
        vfx.blendingMode = .withinWindow
        vfx.state = .followsWindowActiveState
        vfx.wantsLayer = true
        vfx.layer?.cornerRadius = fallbackRadius
        vfx.layer?.masksToBounds = true
        return (vfx, vfx)
    }

    override init() {
        panel = LightboxNSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 960, height: 720),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        let top = Self.makeFloatingCapsule(glassRadius: 14, fallbackRadius: 10)
        topBar = top.container
        topBarContent = top.content
        let cap = Self.makeFloatingCapsule(glassRadius: 14, fallbackRadius: 10)
        captionBar = cap.container
        captionBarContent = cap.content
        super.init()
        configureWindow()
        buildUI()
    }

    private func configureWindow() {
        panel.appearance = NSAppearance(named: .darkAqua)
        panel.backgroundColor = NSColor(srgbRed: 0.05, green: 0.05, blue: 0.06, alpha: 1)
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.titlebarSeparatorStyle = .none
        panel.isReleasedWhenClosed = false
        panel.isRestorable = false
        panel.tabbingMode = .disallowed
        panel.setFrameAutosaveName("SweeterMediaLightbox")
        panel.minSize = NSSize(width: 480, height: 360)
        panel.collectionBehavior = [.fullScreenAuxiliary]
        panel.delegate = self
        panel.onKey = { [weak self] event in self?.handleKey(event) ?? false }
    }

    private func makeBarButton(symbol: String, title: String, action: Selector) -> NSButton {
        let btn = NSButton()
        btn.translatesAutoresizingMaskIntoConstraints = false
        btn.isBordered = false
        btn.wantsLayer = true
        btn.layer?.cornerRadius = 6
        btn.layer?.backgroundColor = NSColor(white: 1, alpha: 0.08).cgColor
        btn.image = NSImage(systemSymbolName: symbol, accessibilityDescription: title)?
            .withSymbolConfiguration(.init(pointSize: 13, weight: .semibold))
        btn.contentTintColor = .white
        btn.toolTip = title
        btn.setAccessibilityLabel(title)
        btn.target = self
        btn.action = action
        NSLayoutConstraint.activate([
            btn.widthAnchor.constraint(equalToConstant: 28),
            btn.heightAnchor.constraint(equalToConstant: 26),
        ])
        return btn
    }

    private func buildUI() {
        let root = NSView()
        root.wantsLayer = true
        root.layer?.backgroundColor = NSColor(srgbRed: 0.05, green: 0.05, blue: 0.06, alpha: 1).cgColor
        panel.contentView = root

        photoView.translatesAutoresizingMaskIntoConstraints = false
        photoView.onSwipe = { [weak self] dir in
            guard let self, let count = self.payload?.items.count, count > 1 else { return }
            if dir > 0 { self.stepNext() } else { self.stepPrev() }
        }
        root.addSubview(photoView)

        playerView.translatesAutoresizingMaskIntoConstraints = false
        playerView.controlsStyle = .floating
        playerView.allowsPictureInPicturePlayback = true
        playerView.showsFullScreenToggleButton = true
        playerView.isHidden = true
        root.addSubview(playerView)

        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.style = .spinning
        spinner.controlSize = .regular
        spinner.isDisplayedWhenStopped = false
        root.addSubview(spinner)

        root.addSubview(topBar)

        countLabel.translatesAutoresizingMaskIntoConstraints = false
        countLabel.font = .monospacedDigitSystemFont(ofSize: 12, weight: .semibold)
        countLabel.textColor = NSColor(white: 1, alpha: 0.85)

        let pBtn = makeBarButton(symbol: "chevron.left", title: "Previous (←)", action: #selector(stepPrev))
        let nBtn = makeBarButton(symbol: "chevron.right", title: "Next (→)", action: #selector(stepNext))
        let cBtn = makeBarButton(symbol: "doc.on.doc", title: "Copy Image (⌘C)", action: #selector(copyCurrent))
        let sBtn = makeBarButton(symbol: "square.and.arrow.down", title: "Save… (⌘S)", action: #selector(saveCurrent))
        let shBtn = makeBarButton(symbol: "square.and.arrow.up", title: "Share", action: #selector(shareCurrent))
        let oBtn = makeBarButton(symbol: "arrow.up.right.square", title: "Open Original", action: #selector(openOriginal))

        let ccBtn = makeBarButton(symbol: "captions.bubble", title: "Captions (C)", action: #selector(toggleCaptions))
        ccBtn.isHidden = true
        ccBtnRef = ccBtn

        let topStack = NSStackView(views: [pBtn, countLabel, nBtn, ccBtn, cBtn, sBtn, shBtn, oBtn])
        topStack.orientation = .horizontal
        topStack.alignment = .centerY
        topStack.spacing = 6
        topStack.translatesAutoresizingMaskIntoConstraints = false
        topBarContent.addSubview(topStack)

        prevBtnRef = pBtn
        nextBtnRef = nBtn
        copyBtnRef = cBtn
        saveBtnRef = sBtn
        shareBtnRef = shBtn
        openBtnRef = oBtn

        root.addSubview(captionBar)

        captionLabel.translatesAutoresizingMaskIntoConstraints = false
        captionLabel.font = .systemFont(ofSize: 12.5)
        captionLabel.textColor = NSColor(white: 1, alpha: 0.88)
        captionLabel.alignment = .center
        captionLabel.maximumNumberOfLines = 4

        dotsStack.orientation = .horizontal
        dotsStack.alignment = .centerY
        dotsStack.spacing = 6
        dotsStack.translatesAutoresizingMaskIntoConstraints = false

        peopleRow.orientation = .horizontal
        peopleRow.alignment = .firstBaseline
        peopleRow.spacing = 0
        peopleRow.translatesAutoresizingMaskIntoConstraints = false

        let capStack = NSStackView(views: [captionLabel, peopleRow, dotsStack])
        capStack.orientation = .vertical
        capStack.alignment = .centerX
        capStack.spacing = 6
        capStack.translatesAutoresizingMaskIntoConstraints = false
        captionBarContent.addSubview(capStack)

        NSLayoutConstraint.activate([
            topBar.topAnchor.constraint(equalTo: root.topAnchor, constant: 10),
            topBar.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -14),
            topStack.leadingAnchor.constraint(equalTo: topBarContent.leadingAnchor, constant: 8),
            topStack.trailingAnchor.constraint(equalTo: topBarContent.trailingAnchor, constant: -8),
            topStack.topAnchor.constraint(equalTo: topBarContent.topAnchor, constant: 5),
            topStack.bottomAnchor.constraint(equalTo: topBarContent.bottomAnchor, constant: -5),

            photoView.topAnchor.constraint(equalTo: root.topAnchor, constant: 50),
            photoView.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 16),
            photoView.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -16),
            photoView.bottomAnchor.constraint(equalTo: captionBar.topAnchor, constant: -10),

            playerView.topAnchor.constraint(equalTo: root.topAnchor, constant: 50),
            playerView.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 16),
            playerView.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -16),
            playerView.bottomAnchor.constraint(equalTo: captionBar.topAnchor, constant: -10),

            spinner.centerXAnchor.constraint(equalTo: root.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: root.centerYAnchor),

            captionBar.leadingAnchor.constraint(greaterThanOrEqualTo: root.leadingAnchor, constant: 20),
            captionBar.trailingAnchor.constraint(lessThanOrEqualTo: root.trailingAnchor, constant: -20),
            captionBar.centerXAnchor.constraint(equalTo: root.centerXAnchor),
            captionBar.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -14),
            captionBar.widthAnchor.constraint(lessThanOrEqualToConstant: 720),

            peopleRow.widthAnchor.constraint(lessThanOrEqualTo: capStack.widthAnchor),
            capStack.leadingAnchor.constraint(equalTo: captionBarContent.leadingAnchor, constant: 14),
            capStack.trailingAnchor.constraint(equalTo: captionBarContent.trailingAnchor, constant: -14),
            capStack.topAnchor.constraint(equalTo: captionBarContent.topAnchor, constant: 8),
            capStack.bottomAnchor.constraint(equalTo: captionBarContent.bottomAnchor, constant: -8),
        ])
    }

    private static func allowedMediaURL(_ raw: String) -> URL? {
        guard let url = URL(string: raw),
              url.scheme == "https",
              let host = url.host,
              host == "twimg.com" || host.hasSuffix(".twimg.com") else { return nil }
        return url
    }

    func show(json: String, relativeTo parent: NSWindow?) {
        guard let data = json.data(using: .utf8),
              let p = try? JSONDecoder().decode(LightboxPayload.self, from: data),
              !p.items.isEmpty else { return }

        payload = p
        activeToken = p.token
        startAt = p.at ?? 0
        currentIndex = max(0, min(p.index, p.items.count - 1))

        let hasSavedFrame = UserDefaults.standard.object(forKey: "NSWindow Frame SweeterMediaLightbox") != nil
            && NSScreen.screens.contains(where: { $0.visibleFrame.intersects(panel.frame) })
        if !panel.isVisible && !hasSavedFrame {
            let screen = parent?.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1200, height: 800)
            let w = min(1040, screen.width - 80)
            let h = min(780, screen.height - 80)
            let origin: NSPoint
            if let pf = parent?.frame {
                origin = NSPoint(
                    x: max(screen.minX + 20, min(pf.midX - w / 2, screen.maxX - w - 20)),
                    y: max(screen.minY + 20, min(pf.midY - h / 2, screen.maxY - h - 20))
                )
            } else {
                origin = NSPoint(x: screen.midX - w / 2, y: screen.midY - h / 2)
            }
            panel.setFrame(NSRect(origin: origin, size: NSSize(width: w, height: h)), display: false)
        }

        panel.makeKeyAndOrderFront(nil)
        renderCurrent()
    }

    func close(notify: Bool = true) {
        let wasVisible = panel.isVisible
        let tok = activeToken
        activeToken = 0
        teardownVideo()
        loadToken += 1
        panel.orderOut(nil)
        if wasVisible && notify && tok > 0 { onClose?(tok) }
    }

    private func teardownVideo() {
        player?.pause()
        looper = nil
        captioned = nil
        captionsOn = false
        ccBtnRef.isHidden = true
        player?.replaceCurrentItem(with: nil)
        player = nil
        playerView.player = nil
    }

    private func renderCurrent() {
        guard let payload, currentIndex >= 0, currentIndex < payload.items.count else { return }
        let item = payload.items[currentIndex]
        loadToken += 1
        let token = loadToken
        teardownVideo()

        panel.title = payload.authorHandle.isEmpty ? "Media" : "@\(payload.authorHandle)"
        let many = payload.items.count > 1
        prevBtnRef.isHidden = !many
        nextBtnRef.isHidden = !many
        countLabel.isHidden = !many
        countLabel.stringValue = many ? "\(currentIndex + 1) of \(payload.items.count)" : ""

        let isPhoto = item.type == "photo"
        copyBtnRef.isHidden = !isPhoto
        photoView.isHidden = !isPhoto
        photoView.canSwipe = many
        playerView.isHidden = isPhoto
        if isPhoto, let url = Self.allowedMediaURL(item.origUrl) ?? Self.allowedMediaURL(item.url) {
            photoView.suggestedFilename = ViewController.fileName(for: url)
        }

        // Caption
        let cap = NSMutableAttributedString()
        if !payload.authorName.isEmpty {
            cap.append(NSAttributedString(string: payload.authorName, attributes: [.font: NSFont.systemFont(ofSize: 12.5, weight: .semibold), .foregroundColor: NSColor.white]))
        }
        if !payload.authorHandle.isEmpty {
            cap.append(NSAttributedString(string: " @\(payload.authorHandle)", attributes: [.font: NSFont.systemFont(ofSize: 12.5), .foregroundColor: NSColor(white: 1, alpha: 0.65)]))
        }
        if !payload.text.isEmpty {
            cap.append(NSAttributedString(string: " · \(payload.text)", attributes: [.font: NSFont.systemFont(ofSize: 12.5), .foregroundColor: NSColor(white: 1, alpha: 0.88)]))
        }
        if let alt = item.alt, !alt.isEmpty {
            cap.append(NSAttributedString(string: "\nALT  \(alt)", attributes: [.font: NSFont.systemFont(ofSize: 11.5), .foregroundColor: NSColor(white: 1, alpha: 0.68)]))
        }
        captionLabel.attributedStringValue = cap
        showPeople(item)
        captionBar.isHidden = cap.length == 0 && !many && peopleRow.isHidden

        // Dots
        for v in dotsStack.arrangedSubviews {
            dotsStack.removeArrangedSubview(v)
            v.removeFromSuperview()
        }
        dotsStack.isHidden = !many
        if many {
            for i in 0..<payload.items.count {
                let dot = NSView()
                dot.translatesAutoresizingMaskIntoConstraints = false
                dot.wantsLayer = true
                dot.layer?.cornerRadius = 3
                dot.layer?.backgroundColor = NSColor(white: 1, alpha: i == currentIndex ? 0.95 : 0.30).cgColor
                NSLayoutConstraint.activate([
                    dot.widthAnchor.constraint(equalToConstant: 6),
                    dot.heightAnchor.constraint(equalToConstant: 6),
                ])
                dotsStack.addArrangedSubview(dot)
            }
        }

        if isPhoto {
            loadPhoto(item, token: token)
            preloadNeighbors()
        } else {
            loadVideo(item)
        }
        // Only the video it was opened for.
        startAt = 0
    }

    /// “With Amy, Bob and 5 others” under the words, as a post says it in its
    /// column (render.js mediaNotes): up to three by name, else two.
    private func showPeople(_ item: LightboxPayload.Item) {
        for v in peopleRow.arrangedSubviews {
            peopleRow.removeArrangedSubview(v)
            v.removeFromSuperview()
        }
        let tags = item.tags ?? []
        peopleRow.isHidden = tags.isEmpty && item.from == nil
        if let from = item.from {
            peopleRow.addArrangedSubview(quiet("From "))
            peopleRow.addArrangedSubview(PersonButton(from.name, tip: "@\(from.handle)") { [weak self] _ in self?.open(from) })
            if !tags.isEmpty { peopleRow.addArrangedSubview(quiet("  ·  ")) }
        }
        guard !tags.isEmpty else { return }
        let some = tags.count <= 3 ? tags : Array(tags.prefix(2))
        let rest = Array(tags.dropFirst(some.count))
        peopleRow.addArrangedSubview(quiet("With "))
        for (i, person) in some.enumerated() {
            if i > 0 {
                let last = rest.isEmpty && i == some.count - 1
                // The comma sits against the name: both have a margin.
                if !last, let name = peopleRow.arrangedSubviews.last { peopleRow.setCustomSpacing(-4, after: name) }
                peopleRow.addArrangedSubview(quiet(last ? "and " : ", "))
            }
            peopleRow.addArrangedSubview(PersonButton(person.name, tip: "@\(person.handle)") { [weak self] _ in self?.open(person) })
        }
        guard !rest.isEmpty else { return }
        peopleRow.addArrangedSubview(quiet("and "))
        let others = PersonButton("\(rest.count) others", tip: "Everyone tagged in this photo") { [weak self] button in
            let menu = NSMenu()
            for person in rest {
                let item = NSMenuItem(title: "\(person.name)  @\(person.handle)", action: #selector(MediaLightboxController.pickPerson(_:)), keyEquivalent: "")
                item.target = self
                item.representedObject = person.handle
                menu.addItem(item)
            }
            menu.popUp(positioning: nil, at: NSPoint(x: 0, y: button.bounds.maxY + 4), in: button)
        }
        others.setContentCompressionResistancePriority(.required, for: .horizontal)
        peopleRow.addArrangedSubview(others)
    }

    private func quiet(_ text: String) -> NSTextField {
        let label = NSTextField(labelWithString: text)
        label.font = .systemFont(ofSize: 12)
        label.textColor = NSColor(white: 1, alpha: 0.6)
        label.setContentCompressionResistancePriority(.required, for: .horizontal)
        return label
    }

    @objc private func pickPerson(_ sender: NSMenuItem) {
        guard let handle = sender.representedObject as? String else { return }
        open(LightboxPayload.Person(name: "", handle: handle))
    }

    /// Their profile is in Sweeter's window, so the viewer makes way.
    private func open(_ person: LightboxPayload.Person) {
        close()
        onPerson?(person.handle)
    }

    private func loadPhoto(_ item: LightboxPayload.Item, token: Int) {
        let hint = NSSize(width: item.w ?? 0, height: item.h ?? 0)
        photoView.setImage(nil, naturalSize: hint)

        if let cachedOrig = Self.photoCache.object(forKey: item.origUrl as NSString) {
            spinner.stopAnimation(nil)
            photoView.setImage(cachedOrig, naturalSize: hint)
            return
        }
        if let cachedLarge = Self.photoCache.object(forKey: item.url as NSString) {
            spinner.stopAnimation(nil)
            photoView.setImage(cachedLarge, naturalSize: hint)
        } else {
            spinner.startAnimation(nil)
        }

        Task {
            if Self.photoCache.object(forKey: item.url as NSString) == nil,
               let largeURL = Self.allowedMediaURL(item.url) {
                let largeImg: NSImage? = await Task.detached(priority: .userInitiated) {
                    guard let data = await ViewController.download(largeURL) else { return nil }
                    return NSImage(data: data)
                }.value
                if let largeImg {
                    Self.photoCache.setObject(largeImg, forKey: item.url as NSString)
                    if self.loadToken == token && self.photoView.currentImage == nil {
                        self.spinner.stopAnimation(nil)
                        self.photoView.setImage(largeImg, naturalSize: hint)
                    }
                }
            }

            if let origURL = Self.allowedMediaURL(item.origUrl), item.origUrl != item.url {
                let origImg: NSImage? = await Task.detached(priority: .utility) {
                    guard let data = await ViewController.download(origURL) else { return nil }
                    return NSImage(data: data)
                }.value
                if let origImg {
                    Self.photoCache.setObject(origImg, forKey: item.origUrl as NSString)
                    if self.loadToken == token {
                        self.spinner.stopAnimation(nil)
                        self.photoView.setImage(origImg, naturalSize: hint, preserveZoom: true)
                    }
                }
            }
            if self.loadToken == token { self.spinner.stopAnimation(nil) }
        }
    }

    private func preloadNeighbors() {
        guard let items = payload?.items, items.count > 1 else { return }
        for d in [-1, 1] {
            let idx = (currentIndex + d + items.count) % items.count
            let neighbor = items[idx]
            guard neighbor.type == "photo",
                  Self.photoCache.object(forKey: neighbor.url as NSString) == nil,
                  let url = Self.allowedMediaURL(neighbor.url) else { continue }
            Task {
                let img: NSImage? = await Task.detached(priority: .background) {
                    guard let data = await ViewController.download(url) else { return nil }
                    return NSImage(data: data)
                }.value
                if let img { Self.photoCache.setObject(img, forKey: neighbor.url as NSString) }
            }
        }
    }

    private func loadVideo(_ item: LightboxPayload.Item) {
        spinner.stopAnimation(nil)
        guard let url = Self.allowedMediaURL(item.url) else { return }
        let assetItem = AVPlayerItem(url: url)
        if item.type == "gif" {
            let queue = AVQueuePlayer()
            looper = AVPlayerLooper(player: queue, templateItem: assetItem)
            queue.isMuted = true
            player = queue
            playerView.controlsStyle = .none
            playerView.player = queue
            queue.play()
        } else {
            let av = AVPlayer(playerItem: assetItem)
            player = av
            playerView.controlsStyle = .floating
            playerView.player = av
            seeking = startAt > 0 ? CMTime(seconds: startAt, preferredTimescale: 600) : nil
            if let to = seeking {
                // There, or cut short by the reader's own seek, which counts.
                av.seek(to: to) { [weak self] _ in
                    DispatchQueue.main.async { if let self, self.player === av { self.seeking = nil } }
                }
            }
            av.play()
            findCaptions(item, token: loadToken)
        }
    }

    // MARK: - Captions

    /// Whether captions were on for the last video that had them.
    private static let captionsKey = "SweeterVideoCaptions"

    /// The MP4 file has no captions; X's stream of the same video does, when
    /// X has any. Its playlist says so. The button shows then.
    private func findCaptions(_ item: LightboxPayload.Item, token: Int) {
        guard let raw = item.hls, let url = Self.allowedMediaURL(raw) else { return }
        Task {
            guard let data = await ViewController.download(url), let list = String(data: data, encoding: .utf8), list.contains("TYPE=SUBTITLES") else { return }
            guard token == self.loadToken, self.player != nil else { return }
            self.captioned = url
            self.ccBtnRef.isHidden = false
            self.showCaptions(UserDefaults.standard.bool(forKey: Self.captionsKey))
        }
    }

    @objc private func toggleCaptions() {
        guard captioned != nil else { return }
        UserDefaults.standard.set(!captionsOn, forKey: Self.captionsKey)
        showCaptions(!captionsOn)
    }

    private func showCaptions(_ on: Bool) {
        captionsOn = on
        ccBtnRef.image = NSImage(systemSymbolName: on ? "captions.bubble.fill" : "captions.bubble", accessibilityDescription: "Captions")?
            .withSymbolConfiguration(.init(pointSize: 13, weight: .semibold))
        ccBtnRef.toolTip = on ? "Turn Captions Off (C)" : "Turn Captions On (C)"
        ccBtnRef.setAccessibilityLabel(ccBtnRef.toolTip)
        guard let player, let url = captioned else { return }
        // The stream takes the file's place, at the same second.
        if on, (player.currentItem?.asset as? AVURLAsset)?.url != url {
            let at = seeking ?? player.currentTime()
            seeking = nil
            player.appliesMediaSelectionCriteriaAutomatically = false
            player.replaceCurrentItem(with: AVPlayerItem(url: url))
            player.seek(to: at, toleranceBefore: .zero, toleranceAfter: .zero)
        }
        guard let now = player.currentItem, (now.asset as? AVURLAsset)?.url == url else { return }
        Task {
            guard let group = try? await now.asset.loadMediaSelectionGroup(for: .legible), self.captionsOn == on else { return }
            // In the reader's language when X has it, or the first.
            let mine = AVMediaSelectionGroup.mediaSelectionOptions(from: group.options, filteredAndSortedAccordingToPreferredLanguages: Locale.preferredLanguages)
            now.select(on ? mine.first ?? group.options.first : nil, in: group)
        }
    }

    // MARK: - Actions

    @objc private func stepPrev() {
        guard let count = payload?.items.count, count > 1 else { return }
        currentIndex = (currentIndex - 1 + count) % count
        renderCurrent()
    }

    @objc private func stepNext() {
        guard let count = payload?.items.count, count > 1 else { return }
        currentIndex = (currentIndex + 1) % count
        renderCurrent()
    }

    @objc private func copyCurrent() {
        guard let item = payload?.items[safe: currentIndex], item.type == "photo" else { return }
        if let img = photoView.currentImage {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.writeObjects([img])
            flashCopyCheck()
            return
        }
        guard let url = Self.allowedMediaURL(item.origUrl) else { return }
        Task {
            let img: NSImage? = await Task.detached(priority: .userInitiated) {
                guard let data = await ViewController.download(url) else { return nil }
                return NSImage(data: data)
            }.value
            if let img {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.writeObjects([img])
                self.flashCopyCheck()
            }
        }
    }

    private func flashCopyCheck() {
        let orig = copyBtnRef.image
        copyBtnRef.image = NSImage(systemSymbolName: "checkmark", accessibilityDescription: "Copied")?
            .withSymbolConfiguration(.init(pointSize: 13, weight: .bold))
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in
            self?.copyBtnRef.image = orig
        }
    }

    @objc func saveCurrent() {
        guard let item = payload?.items[safe: currentIndex],
              let url = Self.allowedMediaURL(item.origUrl) ?? Self.allowedMediaURL(item.url) else { return }
        let save = NSSavePanel()
        save.nameFieldStringValue = ViewController.fileName(for: url)
        save.canCreateDirectories = true
        save.beginSheetModal(for: panel) { response in
            guard response == .OK, let dest = save.url else { return }
            Task {
                await Task.detached(priority: .userInitiated) {
                    guard let data = await ViewController.download(url) else { return }
                    try? data.write(to: dest, options: .atomic)
                }.value
            }
        }
    }

    @objc private func shareCurrent() {
        guard let item = payload?.items[safe: currentIndex] else { return }
        var shareItems: [Any] = []
        if item.type == "photo", let img = photoView.currentImage {
            shareItems.append(img)
        } else if let url = Self.allowedMediaURL(item.origUrl) ?? Self.allowedMediaURL(item.url) {
            shareItems.append(url)
        }
        guard !shareItems.isEmpty else { return }
        let picker = NSSharingServicePicker(items: shareItems)
        sharePicker = picker
        picker.show(relativeTo: shareBtnRef.bounds, of: shareBtnRef, preferredEdge: .minY)
    }

    @objc private func openOriginal() {
        guard let item = payload?.items[safe: currentIndex],
              let url = Self.allowedMediaURL(item.origUrl) ?? Self.allowedMediaURL(item.url) else { return }
        LinkOpener.open(url)
    }

    private func handleKey(_ event: NSEvent) -> Bool {
        let mods = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        if mods == .command {
            switch event.charactersIgnoringModifiers?.lowercased() {
            case "c": copyCurrent(); return true
            case "s": saveCurrent(); return true
            case "0": photoView.resetZoom(); return true
            case "=", "+": photoView.zoom(by: 1.35); return true
            case "-": photoView.zoom(by: 1 / 1.35); return true
            default: return false
            }
        }
        switch event.keyCode {
        case 53: // Esc
            close()
            return true
        case 123: // Left
            stepPrev()
            return true
        case 124: // Right
            stepNext()
            return true
        case 49: // Space
            if let player {
                if player.timeControlStatus == .playing { player.pause() } else { player.play() }
            } else {
                close()
            }
            return true
        default:
            break
        }
        switch event.charactersIgnoringModifiers?.lowercased() {
        case "c":
            if captioned != nil { toggleCaptions(); return true }
        case "m":
            if let player { player.isMuted.toggle(); return true }
        case "+", "=":
            photoView.zoom(by: 1.35); return true
        case "-":
            photoView.zoom(by: 1 / 1.35); return true
        case "0":
            photoView.resetZoom(); return true
        default:
            break
        }
        return false
    }

    // MARK: - NSWindowDelegate

    func windowWillClose(_ notification: Notification) {
        let tok = activeToken
        activeToken = 0
        teardownVideo()
        loadToken += 1
        if tok > 0 { onClose?(tok) }
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
