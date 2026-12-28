//
//  ComposeWindow.swift
//  Sweeter
//
//  The compose window as a Mac window (Settings ▸ Media ▸ Compose, beta):
//  Sweeter's own look on plain paper (your picture and name, a pill for
//  who can reply, the tools in a floating bar at the bottom), a native
//  text view with real bold and italic. The page stays the owner
//  of the post (app.js, “the Mac compose window”): it opens the window
//  with a snapshot of the draft (composeShow), hears every edit
//  (Sweeter.native.cw), saves the draft, counts the text, posts it through
//  X Pro, reports back while it does (composeState), and closes the window
//  when the post is done (composeHide).
//

import Cocoa

// MARK: - The page's side

/// A compose window as the page opens it (app.js nativeSnapshot).
struct ComposeSnapshot: Decodable {
    struct FileRef: Decodable {
        let id: String
        let alt: String
    }

    struct Context: Decodable {
        let label: String
        let name: String
        let handle: String
        let text: String
    }

    let key: String
    let kind: String
    let title: String
    let account: String
    /// The person's display name (app.js macSnapshot); empty when unknown.
    let name: String?
    let placeholder: String
    let context: Context?
    let note: String
    let text: String
    let bold: [[Int]]
    let italic: [[Int]]
    /// The window's own media in this draft, by id, with descriptions.
    let files: [FileRef]
    /// A GIF from X Pro's search.
    let gif: ComposeGif?
    struct PollRef: Decodable {
        let choices: [String]
        let days: Int
        let hours: Int
        let minutes: Int
    }

    struct WhenRef: Decodable {
        let y: Int, mo: Int, d: Int, h: Int, mi: Int
    }

    let poll: PollRef?
    let when: WhenRef?

    /// Every post of a thread (the open one too), and which is open.
    struct PostRef: Decodable {
        let text: String
        let bold: [[Int]]
        let italic: [[Int]]
        let files: [FileRef]
        let gif: ComposeGif?
        let poll: PollRef?
        let marks: ComposeMarks?
    }

    /// Who a reply goes to besides its author, and who is left out (lowercase).
    let others: [ComposeMarks.Person]?
    let leaveOut: [String]?
    /// The Community a post goes to, by name; empty: everyone.
    let community: String?
    let thread: [PostRef]?
    let at: Int?
    let reply: String
    let replyOptions: [String]
    let replyHidden: Bool
    /// The tools this window offers: native ones, and the rest that open
    /// the web window (an edit has only text tools).
    let tools: [String]
    let state: ComposeState
}

/// What the page reports while the window is open (app.js nativeState).
struct ComposeState: Decodable {
    struct Card: Decodable, Equatable {
        let host: String
        let title: String
        let image: String
        /// The page asks for X's big card (summary_large_image).
        let large: Bool?
    }

    let status: String
    let busy: Bool
    let post: String
    let count: String
    let level: String
    let links: [[Int]]
    let invalid: Bool
    /// "alttext" while X Pro's image description reminder waits.
    let ask: String
    let card: Card?
    /// True when the page's link card is unchanged since the last state push.
    let cardKeep: Bool?
    /// The window's title (“New post · 2 of 3”), and, in Post's answer
    /// only, the post a check stopped on.
    let title: String?
    let at: Int?
    /// The theme as Sweeter shows it now (app.js macLook).
    let look: ComposeTheme?
    /// Saved drafts, newest first (app.js draftList), not the open one.
    let drafts: [DraftRef]?
    /// The person's picture as a data: URL, sent once when it changes
    /// ("" when the page can't make one).
    let avatar: String?
    /// The quoted or replied-to author's picture, the same way.
    let contextAvatar: String?
    /// How many posts Split into a Thread would make (0 or none: it can't).
    let split: Int?

    struct DraftRef: Decodable, Equatable {
        let key: String
        let title: String
        let info: String
    }
}

// MARK: - A post of the window

/// One post of a thread, as it waits while another is open.
final class ComposePost {
    var text: NSAttributedString
    var media: [ComposeMedia]
    var gif: ComposeGif?
    var poll: ComposePoll?
    var marks: ComposeMarks

    init(text: NSAttributedString = NSAttributedString(), media: [ComposeMedia] = [], gif: ComposeGif? = nil, poll: ComposePoll? = nil, marks: ComposeMarks = ComposeMarks()) {
        self.marks = marks
        self.text = text
        self.media = media
        self.gif = gif
        self.poll = poll
    }

    var filled: Bool { !text.string.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !media.isEmpty || gif != nil || poll != nil }

    /// What it carries, for its row.
    var carries: String {
        if !media.isEmpty { return ComposeMedia.words(media) }
        return gif != nil ? "GIF" : poll != nil ? "Poll" : ""
    }
}

/// Another post of the thread, above or below the open one: its number,
/// the start of its text, what it carries, and a remove button.
final class ComposeThreadRow: ComposeCapsule, NSGestureRecognizerDelegate {
    var onOpen: (() -> Void)?
    var onRemove: (() -> Void)?
    private var removeButton: NSButton?

    init(number: Int, post: ComposePost) {
        super.init(frame: .zero)
        radius = 10
        let n = ComposeDisc(String(number), tone: .sky, side: 20)
        let words = post.text.string.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let t = NSTextField(labelWithString: words.isEmpty ? "Empty post" : String(words.prefix(200)))
        t.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        t.textColor = words.isEmpty ? .tertiaryLabelColor : .labelColor
        t.lineBreakMode = .byTruncatingTail
        t.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let c = NSTextField(labelWithString: post.carries)
        c.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        c.textColor = .tertiaryLabelColor
        c.isHidden = post.carries.isEmpty
        let x = NSButton(image: NSImage(systemSymbolName: "xmark", accessibilityDescription: "Remove post \(number)") ?? NSImage(), target: nil, action: nil)
        x.isBordered = false
        x.contentTintColor = .tertiaryLabelColor
        x.toolTip = "Remove post \(number)"
        x.target = self
        x.action = #selector(removePressed)
        removeButton = x
        let row = NSStackView(views: [n, t, c, x])
        row.spacing = 8
        row.edgeInsets = NSEdgeInsets(top: 5, left: 6, bottom: 5, right: 8)
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        NSLayoutConstraint.activate([
            row.leadingAnchor.constraint(equalTo: leadingAnchor),
            row.trailingAnchor.constraint(equalTo: trailingAnchor),
            row.topAnchor.constraint(equalTo: topAnchor),
            row.bottomAnchor.constraint(equalTo: bottomAnchor),
        ])
        toolTip = "Edit post \(number)"
        setAccessibilityRole(.button)
        setAccessibilityLabel("Post \(number): " + (words.isEmpty ? "empty" : words))
        let click = NSClickGestureRecognizer(target: self, action: #selector(openPressed))
        click.delegate = self
        addGestureRecognizer(click)
    }

    // A click on the remove button only removes.
    func gestureRecognizer(_ g: NSGestureRecognizer, shouldAttemptToRecognizeWith event: NSEvent) -> Bool {
        guard let x = removeButton else { return true }
        return !x.bounds.contains(x.convert(event.locationInWindow, from: nil))
    }

    required init?(coder: NSCoder) { nil }

    @objc private func openPressed() { onOpen?() }
    @objc private func removePressed() { onRemove?() }
}

// MARK: - The text view

/// The post's text: plain text with real bold and italic (what X shows),
/// links underlined as X will link them, and a placeholder.
final class ComposeTextView: NSTextView {
    var placeholder = "" {
        didSet { needsDisplay = true }
    }

    /// As tall as its text, its last empty line too, and never shorter
    /// than this: the body around it scrolls, the window fits it.
    var minHeight: CGFloat = 0 {
        didSet { invalidateIntrinsicContentSize() }
    }

    override var intrinsicContentSize: NSSize {
        guard let lm = layoutManager, let tc = textContainer else { return super.intrinsicContentSize }
        lm.ensureLayout(for: tc)
        var used = lm.usedRect(for: tc)
        if lm.extraLineFragmentTextContainer === tc, !lm.extraLineFragmentRect.isEmpty { used = used.union(lm.extraLineFragmentRect) }
        return NSSize(width: NSView.noIntrinsicMetric, height: max(minHeight, ceil(used.height + textContainerInset.height * 2)))
    }

    /// The width changed (the text wraps anew, so the window fits again).
    var onWidth: (() -> Void)?

    override func setFrameSize(_ newSize: NSSize) {
        let width = frame.width
        super.setFrameSize(newSize)
        // A new width wraps the text anew.
        if newSize.width != width {
            invalidateIntrinsicContentSize()
            onWidth?()
        }
    }
    var onEscape: (() -> Void)?
    var onStyle: ((ComposeStyle) -> Void)?
    /// Photos or a video pasted or dropped: files, or a pasted image as PNG.
    var onFiles: (([URL], Data?) -> Void)?

    // Files and a copied image become media; rich text from elsewhere
    // comes in as this post's own plain text.
    override func paste(_ sender: Any?) {
        let pb = NSPasteboard.general
        if let onFiles {
            let urls = Self.fileURLs(pb)
            if !urls.isEmpty { return onFiles(urls, nil) }
            if pb.availableType(from: [.string]) == nil, let png = Self.png(pb) { return onFiles([], png) }
        }
        pasteAsPlainText(sender)
    }

    static func fileURLs(_ pb: NSPasteboard) -> [URL] {
        (pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
    }

    static func png(_ pb: NSPasteboard) -> Data? {
        if let d = pb.data(forType: .png) { return d }
        guard let tiff = pb.data(forType: .tiff), let rep = NSBitmapImageRep(data: tiff) else { return nil }
        return rep.representation(using: .png, properties: [:])
    }

    /// Photos and other apps drag a picture as a file promise, which this
    /// view must ask for; NSTextView doesn't register for those itself.
    func acceptPromises() {
        registerForDraggedTypes(registeredDraggedTypes + NSFilePromiseReceiver.readableDraggedTypes.map { NSPasteboard.PasteboardType($0) })
    }

    private func carriesFiles(_ pb: NSPasteboard) -> Bool {
        !Self.fileURLs(pb).isEmpty || pb.canReadObject(forClasses: [NSFilePromiseReceiver.self], options: nil)
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        onFiles != nil && carriesFiles(sender.draggingPasteboard) ? .copy : super.draggingEntered(sender)
    }

    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        onFiles != nil && carriesFiles(sender.draggingPasteboard) ? .copy : super.draggingUpdated(sender)
    }

    /// Promises being read: a receiver let go of never finishes.
    private var receiving: [NSFilePromiseReceiver] = []

    private static let promiseQueue: OperationQueue = {
        let q = OperationQueue()
        q.qualityOfService = .userInitiated
        return q
    }()

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let pb = sender.draggingPasteboard
        guard let onFiles else { return super.performDragOperation(sender) }
        let urls = Self.fileURLs(pb)
        if !urls.isEmpty {
            onFiles(urls, nil)
            return true
        }
        guard let promises = pb.readObjects(forClasses: [NSFilePromiseReceiver.self], options: nil) as? [NSFilePromiseReceiver], !promises.isEmpty else {
            return super.performDragOperation(sender)
        }
        // Each promised file is written to a folder of its own, then they come in together.
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("SweeterDrops", isDirectory: true).appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let group = DispatchGroup()
        let lock = NSLock()
        var got: [URL] = []
        receiving += promises
        for p in promises {
            group.enter()
            p.receivePromisedFiles(atDestination: dir, options: [:], operationQueue: Self.promiseQueue) { url, error in
                if error == nil {
                    lock.lock()
                    got.append(url)
                    lock.unlock()
                }
                group.leave()
            }
        }
        group.notify(queue: .main) { [weak self] in
            MainActor.assumeIsolated {
                self?.receiving.removeAll { r in promises.contains { $0 === r } }
                if !got.isEmpty { onFiles(got, nil) }
            }
        }
        return true
    }

    override func cancelOperation(_ sender: Any?) {
        onEscape?()
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        guard window?.firstResponder === self, event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command else {
            return super.performKeyEquivalent(with: event)
        }
        switch event.charactersIgnoringModifiers?.lowercased() {
        case "b":
            onStyle?(.bold)
            return true
        case "i":
            onStyle?(.italic)
            return true
        default:
            return super.performKeyEquivalent(with: event)
        }
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        guard string.isEmpty, !placeholder.isEmpty else { return }
        let attrs: [NSAttributedString.Key: Any] = [
            .font: font ?? ComposeWindowController.baseFont,
            .foregroundColor: NSColor.placeholderTextColor,
        ]
        let x = textContainerInset.width + (textContainer?.lineFragmentPadding ?? 0)
        (placeholder as NSString).draw(at: NSPoint(x: x, y: textContainerInset.height), withAttributes: attrs)
    }

    override func didChangeText() {
        super.didChangeText()
        invalidateIntrinsicContentSize()
        needsDisplay = true
    }
}

enum ComposeStyle {
    case bold, italic

    var trait: NSFontDescriptor.SymbolicTraits { self == .bold ? .bold : .italic }
}

// MARK: - The window

final class ComposeWindowController: NSWindowController, NSWindowDelegate, NSTextViewDelegate, NSMenuDelegate {
    /// The account it writes for: everything here goes to its page, and only
    /// there, whichever window is in front.
    private weak var deck: ViewController?
    static let baseFont = NSFont.systemFont(ofSize: 16)
    static let minWidth: CGFloat = 620
    /// The count's slot in the bar: as wide as “280 / 280”.
    static let countSlot = ceil(("280 / 280" as NSString).size(withAttributes: [.font: NSFont.monospacedDigitSystemFont(ofSize: NSFont.smallSystemFontSize, weight: .regular)]).width) + 2

    private(set) var isOpen = false
    private var key = ""
    private var kind = "new"
    private var tools: [String] = []
    private var busy = false
    /// The post is on its way: Post itself says so, in place of the count.
    private var sending = false {
        didSet { if sending != oldValue { showSending() } }
    }
    /// Post was pressed while a photo is still being fitted or split.
    private var held = false
    /// Which press waits: one let go never posts, even if Post waits again.
    private var heldRun = 0
    private let countDivider = NSBox()
    /// Bytes are on their way to the page: nothing else may start, whatever
    /// a late state says.
    private var uploading = false
    /// The page is deciding on new media.
    private var adding = false
    /// X Pro's own limits (carousel.js mediaMost, which decides): 20 photos,
    /// or 4 with a video or a GIF among them.
    private static func most(_ list: [ComposeMedia]) -> Int { list.allSatisfy(\.isStill) ? 20 : 4 }
    private static let mostWords = "A post can have up to 20 photos, or up to 4 photos, videos, and GIFs together."
    /// A photo is being fitted or split: what sends or saves the photos
    /// waits for it. A failed change stops what would send them.
    private var changing = false
    private var afterChange: [(sends: Bool, then: () -> Void)] = []
    private func waits(sends: Bool, _ then: @escaping () -> Void) -> Bool {
        if changing { afterChange.append((sends, then)) }
        return changing
    }
    /// Each upload's run: a close or another draft ends the one under way.
    private var uploadRun = 0
    /// The page closed the window: it needs no word back.
    private var closingFromPage = false
    private var asked = ""
    private var syncTimer: Timer?

    /// The open post's media, and every draft's this session (its bytes
    /// stay here until Post).
    private var media: [ComposeMedia] = []
    private var mediaByKey: [String: [ComposeMedia]] = [:]
    private var gif: ComposeGif?
    private var poll: ComposePoll?
    private var when: ComposeWhen?
    /// What the open post carries: labels, warnings, tagged people.
    private var marks = ComposeMarks()
    private let marksLabel = NSTextField(wrappingLabelWithString: "")
    /// Who a reply goes to besides its author, and who is left out.
    private var others: [ComposeMarks.Person] = []
    private var leaveOut: Set<String> = []
    private let recipientsPill = ComposePill("", tone: .sky)
    /// The Community a new post goes to; empty: everyone.
    private var community = ""
    private let communityPill = ComposePill("", tone: .pink, symbol: "person.3")
    private var askingCommunities = false
    /// The crop or trim sheet while it is up.
    private var mediaSheet: NSWindowController?
    private var captionsFor: (ComposeMedia, ComposeMediaTile)?
    /// Every post of the window; the open one (at) is live in the text
    /// view and the media, GIF and poll above, and stash() copies it back.
    private var thread: [ComposePost] = [ComposePost()]
    private var at = 0
    private static let threadMax = 25
    private let prevRows = NSStackView()
    private let nextRows = NSStackView()
    private let pollView = ComposePollView()
    private let whenPill = ComposePill("", tone: .pink, symbol: "calendar")
    private let whenRow = NSStackView()
    private let mediaRow = ComposeMediaRow()
    private let mediaScroll = NSScrollView()
    private var mediaWidth: NSLayoutConstraint!
    private var mediaHeight: NSLayoutConstraint!
    private let textView = ComposeTextView(usingTextLayoutManager: false)
    /// The body's scroll view, and the stack it scrolls.
    private let scroll = NSScrollView()
    private var bodyStack: NSStackView?
    private let noteLabel = NSTextField(wrappingLabelWithString: "")
    private let contextLabel = NSTextField(labelWithString: "")
    private let quoteAvatar = ComposeMiniAvatar(size: 20)
    private let quoteName = NSTextField(labelWithString: "")
    private let quoteHandle = NSTextField(labelWithString: "")
    private let quoteText = NSTextField(wrappingLabelWithString: "")
    private let quoteBox = ComposeOutline()
    private var contextHandle = ""
    private let cardBox = ComposeOutline()
    /// X's big card: the picture across the post, its title on it, and
    /// where it's from under it.
    private let cardBig = NSStackView()
    private let cardBigImage = ComposeFillImage()
    private let cardBigPill = NSView()
    private let cardBigTitle = NSTextField(labelWithString: "")
    private let cardBigFrom = NSTextField(labelWithString: "")
    private let cardImage = NSImageView()
    private let cardHost = NSTextField(labelWithString: "")
    private let cardTitle = NSTextField(labelWithString: "")
    /// Who can reply: a sky pill that opens a menu of X Pro's choices.
    private let replyPill = ComposePill("", tone: .sky, symbol: "globe")
    private var reply = "Everyone"
    private var replyOptions: [String] = []
    private let replyRow = NSStackView()
    private let spinner = NSProgressIndicator()
    private let statusLabel = NSTextField(labelWithString: "")
    private let countRing = ComposeCountRing()
    private let countLabel = NSTextField(labelWithString: "")
    private let postButton = ComposeAccentButton(title: "Post", target: nil, action: nil)
    /// Where a thread grows: right under the post being written.
    private let addRow = ComposeAddRow("Add another post")
    /// Who is posting: the picture, the name and the handle.
    private let avatarView = ComposeAvatar()
    private let nameLabel = NSTextField(labelWithString: "")
    private let handleLabel = NSTextField(labelWithString: "")
    private let draftsPill = ComposePill("Drafts", tone: .chip, symbol: "tray.full")
    private var draftsMenu = NSMenu()
    private let statusRow = NSStackView()
    /// The floating bar: the tools, X Pro's, the count and Post.
    private let dock = ComposeDockView()
    private var dockButtons: [Tool: ComposeDockButton] = [:]
    private let moreButton = ComposeDockButton(symbol: "ellipsis", label: "More", tip: "Tags, labels, warnings, and X Pro’s own composer")
    private let moreMenu = NSMenu()
    /// Split into a Thread: shown while the page says a lone long post can split.
    private let splitItem = NSMenuItem(title: "Split into a Thread", action: nil, keyEquivalent: "")
    private let fitAllItem = NSMenuItem(title: "Fit All Photos", action: nil, keyEquivalent: "")
    private let tagItem = NSMenuItem(title: "Tag People…", action: nil, keyEquivalent: "")
    private let warnItem = NSMenuItem(title: "Content Warning", action: nil, keyEquivalent: "")
    private let aiItem = NSMenuItem(title: "Made with AI", action: nil, keyEquivalent: "")
    private let paidItem = NSMenuItem(title: "Paid Partnership", action: nil, keyEquivalent: "")
    private let communityItem = NSMenuItem(title: "Post to a Community…", action: nil, keyEquivalent: "")

    init(deck: ViewController) {
        self.deck = deck
        // A window like Mail's compose window: it stays while another app is
        // in front, shows in Mission Control, ⌘` and the Window menu, and
        // goes behind Sweeter's window like any other (a floating panel hid
        // on switching apps and was left out of Mission Control).
        let panel = QuietWindow(contentRect: NSRect(x: 0, y: 0, width: 660, height: 460), styleMask: [.titled, .closable, .resizable, .miniaturizable, .fullSizeContentView], backing: .buffered, defer: true)
        panel.isReleasedWhenClosed = false
        panel.isRestorable = false
        panel.tabbingMode = .disallowed
        panel.collectionBehavior = [.fullScreenAuxiliary]
        // Wide enough for the floating bar's every tool.
        panel.contentMinSize = NSSize(width: Self.minWidth, height: 320)
        // Plain paper to the top: the window's buttons sit on it, and the
        // title stays in the Window menu and Mission Control.
        panel.titlebarAppearsTransparent = true
        panel.titleVisibility = .hidden
        panel.isMovableByWindowBackground = true
        super.init(window: panel)
        panel.delegate = self
        build()
        let frame = deck.account.frameName("SweeterComposeMac")
        if !panel.setFrameUsingName(frame) { panel.center() }
        panel.setFrameAutosaveName(frame)
    }

    required init?(coder: NSCoder) { nil }

    // MARK: Layout

    private func build() {
        let content = ComposeBackdrop()
        content.onSave = { [weak self] in self?.saveNow() }

        noteLabel.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        noteLabel.textColor = SweeterColor.secondary

        contextLabel.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        contextLabel.textColor = SweeterColor.secondary
        // The quoted or replied-to post as a card: the author's picture,
        // name, and handle, then the text.
        quoteName.font = .systemFont(ofSize: 13, weight: .semibold)
        quoteName.textColor = SweeterColor.text
        quoteName.lineBreakMode = .byTruncatingTail
        quoteName.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        quoteHandle.font = .systemFont(ofSize: 13)
        quoteHandle.textColor = SweeterColor.secondary
        quoteHandle.lineBreakMode = .byTruncatingTail
        quoteHandle.setContentCompressionResistancePriority(NSLayoutConstraint.Priority(249), for: .horizontal)
        let quoteHead = NSStackView(views: [quoteAvatar, quoteName, quoteHandle])
        quoteHead.spacing = 5
        quoteHead.alignment = .centerY
        quoteHead.setCustomSpacing(8, after: quoteAvatar)
        quoteText.font = .systemFont(ofSize: 13)
        quoteText.textColor = SweeterColor.text
        // Up to four lines, the last one cut short (a tail truncation
        // alone would make it one line).
        quoteText.maximumNumberOfLines = 4
        quoteText.cell?.truncatesLastVisibleLine = true
        let quoteStack = NSStackView(views: [quoteHead, quoteText])
        quoteStack.orientation = .vertical
        quoteStack.alignment = .leading
        quoteStack.spacing = 6
        quoteText.widthAnchor.constraint(equalTo: quoteStack.widthAnchor).isActive = true
        quoteHead.widthAnchor.constraint(lessThanOrEqualTo: quoteStack.widthAnchor).isActive = true
        quoteBox.filled = true
        quoteBox.radius = 12
        quoteBox.hold(quoteStack, margins: NSSize(width: 12, height: 10))

        textView.delegate = self
        textView.font = Self.baseFont
        textView.typingAttributes = [.font: Self.baseFont, .foregroundColor: SweeterColor.text]
        textView.isRichText = true
        textView.importsGraphics = false
        textView.allowsUndo = true
        textView.isContinuousSpellCheckingEnabled = true
        textView.drawsBackground = false
        textView.textContainerInset = NSSize(width: 0, height: 4)
        // The text starts at the column's edge, under the name and the reply pill.
        textView.textContainer?.lineFragmentPadding = 0
        // As tall as its text (ComposeTextView.intrinsicContentSize); the
        // body around it scrolls.
        textView.isVerticallyResizable = false
        textView.isHorizontallyResizable = false
        textView.translatesAutoresizingMaskIntoConstraints = false
        textView.minHeight = Self.textMin
        textView.textContainer?.containerSize = NSSize(width: 500, height: CGFloat.greatestFiniteMagnitude)
        textView.textContainer?.widthTracksTextView = true
        textView.onEscape = { [weak self] in self?.window?.performClose(nil) }
        textView.onStyle = { [weak self] style in self?.toggle(style) }
        textView.onFiles = { [weak self] urls, png in self?.add(urls: urls, png: png) }
        textView.onWidth = { [weak self] in
            self?.placeMedia()
            self?.fitSoon()
        }
        textView.acceptPromises()
        mediaRow.onMove = { [weak self] from, to in self?.moveMedia(from, to) }
        mediaRow.onDragEnd = { [weak self] dragged in
            guard let self else { return }
            self.askRow()
            // After a drag, on with the writing.
            if dragged { self.window?.makeFirstResponder(self.textView) }
        }
        // Wider than the window: the row scrolls sideways.
        mediaScroll.documentView = mediaRow
        mediaScroll.hasHorizontalScroller = false
        mediaScroll.hasVerticalScroller = false
        mediaScroll.drawsBackground = false
        mediaScroll.borderType = .noBorder
        mediaScroll.verticalScrollElasticity = .none
        mediaWidth = mediaScroll.widthAnchor.constraint(equalToConstant: 100)
        mediaHeight = mediaScroll.heightAnchor.constraint(equalToConstant: 100)
        NSLayoutConstraint.activate([mediaWidth, mediaHeight])
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.drawsBackground = false
        scroll.borderType = .noBorder

        cardImage.imageScaling = .scaleProportionallyUpOrDown
        cardImage.wantsLayer = true
        cardImage.layer?.cornerRadius = 4
        cardImage.layer?.masksToBounds = true
        cardHost.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        cardHost.textColor = SweeterColor.secondary
        cardTitle.font = .systemFont(ofSize: NSFont.smallSystemFontSize, weight: .medium)
        cardTitle.lineBreakMode = .byTruncatingTail
        let cardText = NSStackView(views: [cardHost, cardTitle])
        cardText.orientation = .vertical
        cardText.alignment = .leading
        cardText.spacing = 1
        let cardRow = NSStackView(views: [cardImage, cardText])
        cardRow.spacing = 8
        cardImage.widthAnchor.constraint(equalToConstant: 44).isActive = true
        cardImage.heightAnchor.constraint(equalToConstant: 44).isActive = true
        cardBox.hold(cardRow, margins: NSSize(width: 8, height: 6))
        cardBox.toolTip = "A preview of the page. X makes the card itself when you post."
        cardBigTitle.font = .systemFont(ofSize: 12, weight: .medium)
        cardBigTitle.textColor = .white
        cardBigTitle.lineBreakMode = .byTruncatingTail
        cardBigTitle.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        cardBigTitle.translatesAutoresizingMaskIntoConstraints = false
        cardBigPill.wantsLayer = true
        cardBigPill.layer?.backgroundColor = NSColor.black.withAlphaComponent(0.62).cgColor
        cardBigPill.layer?.cornerRadius = 4
        cardBigPill.translatesAutoresizingMaskIntoConstraints = false
        cardBigPill.addSubview(cardBigTitle)
        cardBigImage.addSubview(cardBigPill)
        cardBigFrom.font = .systemFont(ofSize: 12)
        cardBigFrom.textColor = SweeterColor.secondary
        cardBigFrom.lineBreakMode = .byTruncatingTail
        cardBig.orientation = .vertical
        cardBig.alignment = .leading
        cardBig.spacing = 5
        cardBig.addArrangedSubview(cardBigImage)
        cardBig.addArrangedSubview(cardBigFrom)
        cardBig.isHidden = true
        cardBig.toolTip = cardBox.toolTip
        NSLayoutConstraint.activate([
            cardBigTitle.leadingAnchor.constraint(equalTo: cardBigPill.leadingAnchor, constant: 6),
            cardBigTitle.trailingAnchor.constraint(equalTo: cardBigPill.trailingAnchor, constant: -6),
            cardBigTitle.topAnchor.constraint(equalTo: cardBigPill.topAnchor, constant: 2),
            cardBigTitle.bottomAnchor.constraint(equalTo: cardBigPill.bottomAnchor, constant: -2),
            cardBigPill.leadingAnchor.constraint(equalTo: cardBigImage.leadingAnchor, constant: 10),
            cardBigPill.trailingAnchor.constraint(lessThanOrEqualTo: cardBigImage.trailingAnchor, constant: -10),
            cardBigPill.bottomAnchor.constraint(equalTo: cardBigImage.bottomAnchor, constant: -10),
            // X's big card is 1.91 to 1.
            cardBigImage.widthAnchor.constraint(equalTo: cardBig.widthAnchor),
            cardBigImage.heightAnchor.constraint(equalTo: cardBigImage.widthAnchor, multiplier: 1 / 1.91),
        ])

        replyPill.trailingSymbol = "chevron.down"
        replyPill.target = self
        replyPill.action = #selector(replyPressed)
        replyPill.toolTip = "Who can reply"
        replyRow.addArrangedSubview(replyPill)
        communityPill.trailingSymbol = "chevron.down"
        communityPill.target = self
        communityPill.action = #selector(communityPressed)
        communityPill.toolTip = "Where this goes"
        communityPill.isHidden = true
        replyRow.addArrangedSubview(communityPill)
        replyRow.spacing = 6
        recipientsPill.trailingSymbol = "chevron.down"
        recipientsPill.target = self
        recipientsPill.action = #selector(recipientsPressed)
        recipientsPill.toolTip = "Who this reply goes to"
        marksLabel.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        marksLabel.textColor = SweeterColor.secondary
        spinner.style = .spinning
        spinner.controlSize = .small
        spinner.isDisplayedWhenStopped = false
        statusLabel.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
        statusLabel.textColor = SweeterColor.secondary
        statusLabel.lineBreakMode = .byTruncatingTail
        statusLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        statusLabel.allowsExpansionToolTips = true
        for v in [spinner, statusLabel] as [NSView] { statusRow.addArrangedSubview(v) }
        statusRow.spacing = 6
        countLabel.font = .monospacedDigitSystemFont(ofSize: NSFont.smallSystemFontSize, weight: .regular)
        countLabel.textColor = SweeterColor.secondary
        // As wide as “280 / 280”, so the count never moves the ring or the divider.
        countLabel.widthAnchor.constraint(equalToConstant: Self.countSlot).isActive = true
        // A long “Schedule for …” shortens (…) before the bar outgrows the window.
        postButton.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        countRing.setContentHuggingPriority(.required, for: .horizontal)

        pollView.onChange = { [weak self] p in
            guard let self else { return }
            self.poll = p
            if p == nil { self.pollView.isHidden = true }
            self.refreshDock()
            self.fitSoon()
            self.sync()
        }
        whenPill.target = self
        whenPill.action = #selector(changeWhen(_:))
        whenPill.toolTip = "Change the time"
        let clearWhen = ComposePill("", tone: .pink, symbol: "xmark", target: self, action: #selector(clearWhen))
        clearWhen.pillHeight = 22
        clearWhen.toolTip = "Send now instead"
        clearWhen.setAccessibilityLabel("Clear the time")
        for v in [whenPill, clearWhen] as [NSView] { whenRow.addArrangedSubview(v) }
        whenRow.spacing = 4

        for rows in [prevRows, nextRows] {
            rows.orientation = .vertical
            rows.alignment = .leading
            rows.spacing = 4
        }
        addRow.target = self
        addRow.action = #selector(addPostPressed)
        addRow.toolTip = "Add a post after this one, to make a thread"

        // Who is posting, and the Drafts pill at the right.
        nameLabel.font = .systemFont(ofSize: 15, weight: .semibold)
        nameLabel.textColor = SweeterColor.text
        nameLabel.lineBreakMode = .byTruncatingTail
        nameLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        handleLabel.font = .systemFont(ofSize: 14)
        handleLabel.textColor = SweeterColor.secondary
        handleLabel.lineBreakMode = .byTruncatingTail
        handleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        draftsPill.trailingSymbol = "chevron.down"
        draftsPill.target = self
        draftsPill.action = #selector(draftsPressed)
        draftsPill.toolTip = "Your saved drafts"
        let spacer = NSView()
        spacer.setContentHuggingPriority(.defaultLow, for: .horizontal)
        let nameRow = NSStackView(views: [nameLabel, handleLabel, spacer, draftsPill])
        nameRow.spacing = 6
        nameRow.alignment = .centerY

        // The body: the thread's rows, the text, media, a poll, a card and
        // Add another post, scrolling as one when it outgrows the window.
        let body = NSStackView(views: [prevRows, textView, mediaScroll, marksLabel, pollView, cardBox, cardBig, addRow, nextRows])
        body.orientation = .vertical
        body.alignment = .leading
        body.spacing = 10
        body.translatesAutoresizingMaskIntoConstraints = false
        for v in [prevRows, textView, marksLabel, pollView, cardBox, cardBig, addRow, nextRows] as [NSView] {
            v.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true
        }
        let page = ComposeFlippedView()
        page.translatesAutoresizingMaskIntoConstraints = false
        page.addSubview(body)
        scroll.documentView = page
        NSLayoutConstraint.activate([
            body.leadingAnchor.constraint(equalTo: page.leadingAnchor),
            body.trailingAnchor.constraint(equalTo: page.trailingAnchor),
            body.topAnchor.constraint(equalTo: page.topAnchor),
            body.bottomAnchor.constraint(equalTo: page.bottomAnchor, constant: -4),
            page.leadingAnchor.constraint(equalTo: scroll.contentView.leadingAnchor),
            page.trailingAnchor.constraint(equalTo: scroll.contentView.trailingAnchor),
            page.topAnchor.constraint(equalTo: scroll.contentView.topAnchor),
        ])
        bodyStack = body

        // The post: its column beside the picture.
        let column = NSStackView(views: [nameRow, replyRow, noteLabel, contextLabel, recipientsPill, quoteBox, scroll, whenRow, statusRow])
        column.orientation = .vertical
        column.alignment = .leading
        column.spacing = 10
        column.setCustomSpacing(6, after: nameRow)
        column.translatesAutoresizingMaskIntoConstraints = false
        // The column fills its height with its gaps at their size: the body
        // (the loosest part) takes what is left. While fitting, the body asks
        // for its own height (505, above the window keeping its size), so
        // the window shrinks to fit; a window sized by hand gives the body
        // the room and keeps that size.
        column.distribution = .fill
        // Every other part holds its height above the window keeping its
        // size (500): otherwise a fit leaves the window tall and stretches
        // a loose part instead. A row holds only as tightly as its parts, so
        // each part holds too (ComposePill hugs its height).
        for v in [nameRow, replyRow, whenRow, statusRow] { v.setHuggingPriority(NSLayoutConstraint.Priority(506), for: .vertical) }
        for v in [noteLabel, contextLabel, quoteBox] as [NSView] { v.setContentHuggingPriority(NSLayoutConstraint.Priority(506), for: .vertical) }
        for v in [nameRow, noteLabel, quoteBox, scroll, statusRow] as [NSView] {
            v.widthAnchor.constraint(equalTo: column.widthAnchor).isActive = true
        }
        scroll.setContentHuggingPriority(NSLayoutConstraint.Priority(1), for: .vertical)
        scroll.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: 80).isActive = true
        content.addSubview(avatarView)
        content.addSubview(column)

        // The floating bar: the tools in three groups, X Pro's, the count and Post.
        dock.translatesAutoresizingMaskIntoConstraints = false
        let bar = NSStackView()
        bar.spacing = 2
        bar.alignment = .centerY
        bar.translatesAutoresizingMaskIntoConstraints = false
        for group in [[Tool.photo, .gif, .emoji], [.bold, .italic], [.poll, .schedule]] {
            if !bar.arrangedSubviews.isEmpty { bar.setCustomSpacing(8, after: bar.arrangedSubviews[bar.arrangedSubviews.count - 1]) }
            for t in group {
                let b = ComposeDockButton(icon: t.icon, label: t.label, tip: t.tip)
                b.identifier = NSUserInterfaceItemIdentifier(t.rawValue)
                b.target = self
                b.action = #selector(dockPressed(_:))
                dockButtons[t] = b
                bar.addArrangedSubview(b)
            }
        }
        splitItem.target = self
        splitItem.action = #selector(splitPressed)
        splitItem.isHidden = true
        moreMenu.addItem(splitItem)
        fitAllItem.target = self
        fitAllItem.action = #selector(fitAllPressed)
        fitAllItem.toolTip = "Show every photo whole in the feed, with plain bands above and below"
        moreMenu.addItem(fitAllItem)
        moreMenu.autoenablesItems = false
        moreMenu.delegate = self
        for m in [tagItem, warnItem, aiItem, paidItem, communityItem] { moreMenu.addItem(m) }
        for (m, action) in [(tagItem, #selector(tagPressed)), (aiItem, #selector(labelPressed(_:))), (paidItem, #selector(labelPressed(_:))), (communityItem, #selector(communityPressed))] {
            m.target = self
            m.action = action
        }
        let warnings = NSMenu()
        warnings.autoenablesItems = false
        for (id, name) in ComposeMarks.warnings {
            let m = NSMenuItem(title: name, action: #selector(warnPressed(_:)), keyEquivalent: "")
            m.target = self
            m.representedObject = id
            warnings.addItem(m)
        }
        warnItem.submenu = warnings
        moreMenu.addItem(.separator())
        for (title, tool) in [("Open in X Pro", "xpro"), ("Tag a Location in X Pro", "location"), ("Make an Image with Grok in X Pro", "grok")] {
            let m = NSMenuItem(title: title, action: #selector(xpro(_:)), keyEquivalent: "")
            m.target = self
            m.representedObject = tool
            moreMenu.addItem(m)
        }
        moreButton.target = self
        moreButton.action = #selector(morePressed)
        let divider = countDivider
        divider.boxType = .separator
        divider.translatesAutoresizingMaskIntoConstraints = false
        divider.heightAnchor.constraint(equalToConstant: 24).isActive = true
        divider.widthAnchor.constraint(equalToConstant: 1).isActive = true
        // The bar spans the column, its edges under Add another post's: the
        // tools at the left, the count and Post at the right, room between.
        let room = NSView()
        room.translatesAutoresizingMaskIntoConstraints = false
        room.setContentHuggingPriority(NSLayoutConstraint.Priority(1), for: .horizontal)
        room.setContentCompressionResistancePriority(NSLayoutConstraint.Priority(1), for: .horizontal)
        for v in [moreButton, room, divider, countRing, countLabel, postButton] as [NSView] { bar.addArrangedSubview(v) }
        bar.distribution = .fill
        bar.setHuggingPriority(NSLayoutConstraint.Priority(200), for: .horizontal)
        bar.setCustomSpacing(8, after: moreButton)
        bar.setCustomSpacing(0, after: room)
        bar.setCustomSpacing(10, after: divider)
        bar.setCustomSpacing(6, after: countRing)
        bar.setCustomSpacing(12, after: countLabel)
        let dockHost = dock.contentHost
        dockHost.addSubview(bar)
        content.addSubview(dock)
        // Post sits as far in from the bar's end as from its top and bottom,
        // so its curve follows the bar's (the tools' circles sit 9 in, all round).
        let end = NSLayoutGuide()
        let over = NSLayoutGuide()
        dockHost.addLayoutGuide(end)
        dockHost.addLayoutGuide(over)

        NSLayoutConstraint.activate([
            avatarView.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 24),
            avatarView.topAnchor.constraint(equalTo: content.topAnchor, constant: 40),
            column.leadingAnchor.constraint(equalTo: avatarView.trailingAnchor, constant: 14),
            column.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -24),
            column.topAnchor.constraint(equalTo: content.topAnchor, constant: 40),
            column.bottomAnchor.constraint(equalTo: dock.topAnchor, constant: -12),
            nameRow.heightAnchor.constraint(greaterThanOrEqualToConstant: 26),
            bar.leadingAnchor.constraint(equalTo: dockHost.leadingAnchor, constant: 9),
            bar.centerYAnchor.constraint(equalTo: dockHost.centerYAnchor),
            end.leadingAnchor.constraint(equalTo: bar.trailingAnchor),
            end.trailingAnchor.constraint(equalTo: dockHost.trailingAnchor),
            end.topAnchor.constraint(equalTo: dockHost.topAnchor),
            end.bottomAnchor.constraint(equalTo: dockHost.bottomAnchor),
            over.leadingAnchor.constraint(equalTo: dockHost.leadingAnchor),
            over.trailingAnchor.constraint(equalTo: dockHost.trailingAnchor),
            over.topAnchor.constraint(equalTo: dockHost.topAnchor),
            over.bottomAnchor.constraint(equalTo: postButton.topAnchor),
            end.widthAnchor.constraint(equalTo: over.heightAnchor),
            dock.heightAnchor.constraint(equalToConstant: 54),
            dock.trailingAnchor.constraint(equalTo: column.trailingAnchor),
            // Below Post holding its title (250): a long “Schedule for …”
            // grows the bar leftward, past the column, before Post shortens.
            {
                let c = dock.leadingAnchor.constraint(equalTo: column.leadingAnchor)
                c.priority = NSLayoutConstraint.Priority(240)
                return c
            }(),
            dock.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -16),
            dock.leadingAnchor.constraint(greaterThanOrEqualTo: content.leadingAnchor, constant: 12),
            dock.trailingAnchor.constraint(lessThanOrEqualTo: content.trailingAnchor, constant: -12),
        ])
        window?.contentView = content

        postButton.bezelStyle = .push
        postButton.controlSize = .large
        postButton.font = .systemFont(ofSize: NSFont.systemFontSize(for: .large), weight: .semibold)
        postButton.repaint()
        postButton.keyEquivalent = "\r"
        postButton.keyEquivalentModifierMask = [.command]
        postButton.target = self
        postButton.action = #selector(post)
        postButton.toolTip = "Post (⌘Return)"
    }

    // MARK: The page opens, updates and closes it

    /// Opens the window on a draft, or puts another draft in the open one.
    func show(json: String) {
        guard let data = json.data(using: .utf8), let snap = try? JSONDecoder().decode(ComposeSnapshot.self, from: data) else {
            Log.write("compose window: bad snapshot")
            return
        }
        // An edit still waiting to reach the page goes first.
        flushSync()
        endUpload(sameDraft: isOpen && snap.key == key)
        // It opens in front, so the colors are its own from here on.
        takeColors()
        key = snap.key
        kind = snap.kind
        tools = snap.tools
        asked = ""
        titleShown = snap.title
        retitle()
        window?.subtitle = ""
        textView.placeholder = snap.placeholder
        noteLabel.stringValue = snap.note
        noteLabel.isHidden = snap.note.isEmpty
        if let c = snap.context {
            contextLabel.stringValue = c.label
            quoteName.stringValue = c.name.isEmpty ? c.handle : c.name
            quoteHandle.stringValue = c.name.isEmpty ? "" : c.handle
            quoteHandle.isHidden = c.name.isEmpty
            quoteText.stringValue = c.text
            quoteText.isHidden = c.text.isEmpty
            // The letter until the page sends the picture (contextAvatar).
            contextHandle = c.handle
            quoteAvatar.show(dataURL: "", handle: c.handle)
            contextLabel.isHidden = c.label.isEmpty
            quoteBox.isHidden = false
        } else {
            contextLabel.isHidden = true
            quoteBox.isHidden = true
        }
        others = snap.others ?? []
        leaveOut = Set((snap.leaveOut ?? []).map { $0.lowercased() })
        // X Pro schedules nothing for a Community (communityPicked, schedule).
        community = snap.when == nil ? snap.community ?? "" : ""
        showRecipients()
        let known = mediaByKey[snap.key] ?? []
        let post = { (text: String, bold: [[Int]], italic: [[Int]], files: [ComposeSnapshot.FileRef], gif: ComposeGif?, poll: ComposeSnapshot.PollRef?, marks: ComposeMarks?) -> ComposePost in
            ComposePost(
                text: Self.styled(text, bold: bold, italic: italic),
                media: files.compactMap { f in
                    guard let m = known.first(where: { $0.id == f.id }) else { return nil }
                    m.alt = f.alt
                    return m
                },
                gif: gif,
                poll: poll.map { ComposePoll(choices: $0.choices, days: $0.days, hours: $0.hours, minutes: $0.minutes) },
                marks: marks ?? ComposeMarks()
            )
        }
        if let list = snap.thread, !list.isEmpty {
            thread = list.prefix(Self.threadMax).map { post($0.text, $0.bold, $0.italic, $0.files, $0.gif, $0.poll, $0.marks) }
            at = max(0, min(thread.count - 1, snap.at ?? 0))
        } else {
            thread = [post(snap.text, snap.bold, snap.italic, snap.files, snap.gif, snap.poll, nil)]
            at = 0
        }
        mediaByKey[snap.key] = thread.flatMap(\.media)
        load(at)
        when = snap.when.flatMap { ComposeWhen(["y": $0.y, "mo": $0.mo, "d": $0.d, "h": $0.h, "mi": $0.mi]) }
        showWhen()
        replyOptions = snap.replyOptions
        reply = snap.replyOptions.contains(snap.reply) ? snap.reply : snap.replyOptions.first ?? "Everyone"
        replyPill.title = reply + " can reply"
        replyRow.isHidden = snap.replyHidden
        showCommunity()
        addRow.isHidden = !snap.tools.contains("thread")
        let handle = snap.account
        nameLabel.stringValue = (snap.name ?? "").isEmpty ? String(handle.drop { $0 == "@" }) : snap.name ?? ""
        handleLabel.stringValue = handle
        handleLabel.isHidden = handle.isEmpty
        avatarHandle = handle
        avatarView.show(dataURL: nil, handle: handle)
        refreshTools()
        // Another draft's link card goes: apply() skips a card it has shown,
        // and "no card" is what it starts with.
        lastCard = nil
        cardToken += 1
        hideCard()
        apply(snap.state)
        isOpen = true
        closingFromPage = false
        // A size saved before the minimum grew: wide enough again.
        if let w = window {
            let inner = w.contentRect(forFrameRect: w.frame).width
            if inner < Self.minWidth {
                var f = w.frame
                f.size.width += Self.minWidth - inner
                // Still on its screen (the one most of the saved frame is on; a
                // hidden window has no screen yet): by the right edge, it grows leftward.
                let size = { (s: NSScreen) -> CGFloat in
                    let r = s.frame.intersection(w.frame)
                    return r.isNull ? 0 : r.width * r.height
                }
                let home = NSScreen.screens.filter { size($0) > 0 }.max { size($0) < size($1) } ?? NSScreen.main
                if let area = home?.visibleFrame {
                    f.origin.x = max(area.minX, min(f.origin.x, area.maxX - f.width))
                }
                w.setFrame(f, display: false)
            }
        }
        // Fitted before it shows (no tall flash), and again once it has laid out.
        fitHeight()
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
        fitSoon()
        window?.makeFirstResponder(textView)
        textView.setSelectedRange(NSRange(location: (textView.string as NSString).length, length: 0))
    }

    /// The page's report: status, progress, the count, links and the card.
    func update(json: String) {
        guard isOpen, let data = json.data(using: .utf8), let s = try? JSONDecoder().decode(ComposeState.self, from: data) else { return }
        inOwnColors { apply(s) }
    }

    /// The page closes the window. done: the post was sent or handed on
    /// with its bytes, so its media are done here; otherwise the draft
    /// keeps them for when it opens again.
    func closeFromPage(done: Bool) {
        guard isOpen else { return }
        if done { mediaByKey[key] = nil }
        syncTimer?.invalidate()
        syncTimer = nil
        closingFromPage = true
        window?.close()
    }

    private func apply(_ s: ComposeState) {
        if let look = s.look { applyTheme(look) }
        if let d = s.drafts { showDrafts(d) }
        defer { fitSoon() }
        if let a = s.avatar, a != avatarShown {
            avatarShown = a
            avatarView.show(dataURL: a, handle: avatarHandle)
        }
        if let a = s.contextAvatar { quoteAvatar.show(dataURL: a, handle: contextHandle) }
        let parts = s.split ?? 0
        splitItem.isHidden = parts < 2
        if parts >= 2 { splitItem.title = "Split into \(parts) Posts" }
        lastPost = s.post.isEmpty ? "Post" : s.post
        showPostTitle()
        if let t = s.title, !t.isEmpty {
            titleShown = t
            retitle()
        }
        if let a = s.at, a != at, a >= 0, a < thread.count, !uploading {
            stash()
            load(a)
        }
        // While bytes go to the page, the window stays as the upload set it.
        if uploading { return }
        busy = s.busy
        // X Pro's image question holds the post until it is answered.
        sending = held || (busy && s.ask.isEmpty)
        statusLabel.stringValue = s.status
        statusLabel.textColor = s.invalid ? .systemRed : SweeterColor.secondary
        statusLabel.toolTip = s.status.isEmpty ? nil : s.status
        statusRow.isHidden = s.status.isEmpty
        spinner.stopAnimation(nil)
        postButton.isEnabled = !busy || sending
        for b in dockButtons.values { b.isEnabled = !busy }
        moreButton.isEnabled = !busy
        draftsPill.isEnabled = !busy
        textView.isEditable = !busy
        replyPill.isEnabled = !busy
        recipientsPill.isEnabled = !busy
        communityPill.isEnabled = !busy
        addRow.isEnabled = !busy
        whenRow.arrangedSubviews.forEach { ($0 as? NSControl)?.isEnabled = !busy }
        // Past 280 the slot shows the length alone; the tooltip has it all.
        countLabel.stringValue = s.level.isEmpty ? s.count : ComposeCountRing.number(s.count)
        countLabel.toolTip = s.count
        // VoiceOver reads the page's whole count (“1,204 · long post”), as before.
        countLabel.setAccessibilityValue(s.count)
        countRing.show(s.count, level: s.level)
        if sending { countRing.isHidden = true }
        countLabel.textColor = s.level == "over" ? .systemRed : s.level == "long" ? .systemOrange : SweeterColor.secondary
        underline(s.links)
        if s.cardKeep != true { showCard(s.card) }
        if s.ask != asked {
            asked = s.ask
            if s.ask == "alttext" { askAltText() }
        }
    }

    // MARK: The theme

    private var themeShown: ComposeTheme?

    /// Sweeter's Light or Dark (not the Mac's), and the theme's colors: the
    /// window draws again, and the text takes the new text color.
    private func applyTheme(_ t: ComposeTheme) {
        guard t != themeShown, let resolved = SweeterColor.Resolved(t) else { return }
        themeShown = t
        colors = resolved
        SweeterColor.theme = resolved
        paint(resolved)
    }

    private var colors: SweeterColor.Resolved?

    /// The colors are the app's, not a window's: with a composer open for
    /// each account, they are the front one's, and the other borrows them
    /// only while it changes (update).
    func windowDidBecomeKey(_ notification: Notification) {
        postButton.dimmed = false
        guard SweeterColor.shownBy !== self else { return }
        takeColors()
        if let colors { paint(colors) }
    }

    private func takeColors() {
        SweeterColor.shownBy = self
        if let colors { SweeterColor.theme = colors }
    }

    /// Runs `body`, and draws what it changed, in this window's colors, then
    /// gives the front composer its own back.
    private func inOwnColors(_ body: () -> Void) {
        guard let front = SweeterColor.shownBy, front !== self, front.isOpen else {
            SweeterColor.shownBy = self
            return body()
        }
        let theirs = SweeterColor.theme
        if let colors { SweeterColor.theme = colors }
        body()
        window?.displayIfNeeded()
        SweeterColor.theme = theirs
    }

    /// With two accounts, the title says whose post it is.
    private var titleShown = "New post"
    func retitle() {
        if let deck { window?.title = Accounts.title(deck, titleShown) }
    }

    private func paint(_ resolved: SweeterColor.Resolved) {
        window?.appearance = NSAppearance(named: resolved.dark ? .darkAqua : .aqua)
        window?.backgroundColor = resolved.bar
        func redraw(_ v: NSView) {
            v.needsDisplay = true
            v.subviews.forEach(redraw)
        }
        if let v = window?.contentView { redraw(v) }
        if let storage = textView.textStorage, storage.length > 0 {
            storage.addAttribute(.foregroundColor, value: SweeterColor.text, range: NSRange(location: 0, length: storage.length))
        }
        textView.typingAttributes[.foregroundColor] = SweeterColor.text
        textView.insertionPointColor = SweeterColor.pinkFill
        postButton.repaint()
    }

    // MARK: Text, bold and italic

    private func setText(_ text: NSAttributedString) {
        textView.textStorage?.setAttributedString(text)
        textView.typingAttributes = [.font: Self.baseFont, .foregroundColor: SweeterColor.text]
        textView.undoManager?.removeAllActions()
        tint()
        textView.invalidateIntrinsicContentSize()
        textView.needsDisplay = true
    }

    /// A post's text with its bold and italic, as the text view keeps it.
    static func styled(_ text: String, bold: [[Int]], italic: [[Int]]) -> NSAttributedString {
        let s = NSMutableAttributedString(string: text, attributes: [.font: Self.baseFont, .foregroundColor: SweeterColor.text])
        let n = s.length
        for (ranges, style) in [(bold, ComposeStyle.bold), (italic, .italic)] {
            for r in ranges where r.count == 2 {
                let a = max(0, min(n, r[0])), b = max(a, min(n, r[1]))
                guard b > a else { continue }
                s.enumerateAttribute(.font, in: NSRange(location: a, length: b - a)) { v, sub, _ in
                    s.addAttribute(.font, value: Self.font(v as? NSFont, style, on: true), range: sub)
                }
            }
        }
        return s
    }

    static func font(_ f: NSFont?, _ style: ComposeStyle, on: Bool) -> NSFont {
        var traits = (f ?? baseFont).fontDescriptor.symbolicTraits.intersection([.bold, .italic])
        if on { traits.insert(style.trait) } else { traits.remove(style.trait) }
        return face(traits)
    }

    private static var faces: [UInt32: NSFont] = [:]

    /// The system font at the post's size, bold, italic, both or neither:
    /// only those two traits, and both kept when a face lacks one.
    static func face(_ traits: NSFontDescriptor.SymbolicTraits) -> NSFont {
        let t = traits.intersection([.bold, .italic])
        if let f = faces[t.rawValue] { return f }
        var f = NSFont(descriptor: baseFont.fontDescriptor.withSymbolicTraits(t), size: baseFont.pointSize) ?? baseFont
        if !f.fontDescriptor.symbolicTraits.isSuperset(of: t) {
            f = baseFont
            if t.contains(.bold) { f = NSFontManager.shared.convert(f, toHaveTrait: .boldFontMask) }
            if t.contains(.italic) { f = NSFontManager.shared.convert(f, toHaveTrait: .italicFontMask) }
        }
        faces[t.rawValue] = f
        return f
    }

    /// Whether File ▸ Save Draft (⌘S) is available for this composer.
    var canSaveDraft: Bool { isOpen && !busy }

    /// Whether Format ▸ Bold / Italic apply to the focused post text view.
    func canFormat(_ style: ComposeStyle) -> Bool {
        let name = style == .bold ? "bold" : "italic"
        return isOpen && !busy && textView.isEditable && window?.firstResponder === textView && tools.contains(name)
    }

    /// Whether the current selection (or typing attributes) carries `style`.
    func hasStyle(_ style: ComposeStyle) -> Bool {
        guard let storage = textView.textStorage else { return false }
        let range = textView.selectedRange()
        if range.length == 0 {
            let f = textView.typingAttributes[.font] as? NSFont ?? Self.baseFont
            return f.fontDescriptor.symbolicTraits.contains(style.trait)
        }
        var all = true
        storage.enumerateAttribute(.font, in: range) { v, _, stop in
            if !((v as? NSFont) ?? Self.baseFont).fontDescriptor.symbolicTraits.contains(style.trait) {
                all = false
                stop.pointee = true
            }
        }
        return all
    }

    @objc func toggleBold(_ sender: Any?) {
        guard canFormat(.bold) else { return }
        toggle(.bold)
    }

    @objc func toggleItalic(_ sender: Any?) {
        guard canFormat(.italic) else { return }
        toggle(.italic)
    }

    @objc func saveDraft(_ sender: Any?) {
        saveNow()
    }

    /// ⌘B, ⌘I and the toolbar: the selection becomes bold (italic) unless
    /// all of it already is; with nothing selected, what is typed next.
    private func toggle(_ style: ComposeStyle) {
        guard textView.isEditable, let storage = textView.textStorage else { return }
        let range = textView.selectedRange()
        if range.length == 0 {
            var attrs = textView.typingAttributes
            let f = attrs[.font] as? NSFont ?? Self.baseFont
            attrs[.font] = Self.font(f, style, on: !f.fontDescriptor.symbolicTraits.contains(style.trait))
            textView.typingAttributes = attrs
            return
        }
        var all = true
        storage.enumerateAttribute(.font, in: range) { v, _, _ in
            if !((v as? NSFont) ?? Self.baseFont).fontDescriptor.symbolicTraits.contains(style.trait) { all = false }
        }
        guard textView.shouldChangeText(in: range, replacementString: nil) else { return }
        storage.beginEditing()
        storage.enumerateAttribute(.font, in: range) { v, sub, _ in
            storage.addAttribute(.font, value: Self.font(v as? NSFont, style, on: !all), range: sub)
        }
        storage.endEditing()
        textView.didChangeText()
    }

    /// Bold and italic runs as the page keeps them: [start, end) in UTF-16
    /// units, which NSString counts too.
    private static func styles(_ storage: NSAttributedString) -> (bold: [[Int]], italic: [[Int]]) {
        var bold: [[Int]] = [], italic: [[Int]] = []
        storage.enumerateAttribute(.font, in: NSRange(location: 0, length: storage.length)) { v, r, _ in
            let t = ((v as? NSFont) ?? Self.baseFont).fontDescriptor.symbolicTraits
            if t.contains(.bold) { bold.append([r.location, r.location + r.length]) }
            if t.contains(.italic) { italic.append([r.location, r.location + r.length]) }
        }
        return (bold, italic)
    }

    /// Only the system font, in bold and italic or not: text dropped in from
    /// elsewhere keeps its words and loses its looks.
    private func normalizeLooks() {
        guard let storage = textView.textStorage, storage.length > 0 else { return }
        let all = NSRange(location: 0, length: storage.length)
        var odd = false
        storage.enumerateAttributes(in: all) { attrs, _, stop in
            let f = attrs[.font] as? NSFont
            if attrs.keys.contains(where: { $0 != .font && $0 != .foregroundColor && $0 != .paragraphStyle }) || f?.familyName != Self.baseFont.familyName || f?.pointSize != Self.baseFont.pointSize {
                odd = true
                stop.pointee = true
            }
        }
        guard odd else { return }
        storage.beginEditing()
        storage.enumerateAttribute(.font, in: all) { v, r, _ in
            let f = Self.face(((v as? NSFont) ?? Self.baseFont).fontDescriptor.symbolicTraits)
            storage.setAttributes([.font: f, .foregroundColor: SweeterColor.text], range: r)
        }
        storage.endEditing()
    }

    private func underline(_ links: [[Int]]) {
        guard let lm = textView.layoutManager else { return }
        let n = (textView.string as NSString).length
        lm.removeTemporaryAttribute(.underlineStyle, forCharacterRange: NSRange(location: 0, length: n))
        lm.removeTemporaryAttribute(.foregroundColor, forCharacterRange: NSRange(location: 0, length: n))
        for l in links where l.count == 2 {
            let a = max(0, min(n, l[0])), b = max(a, min(n, l[1]))
            guard b > a else { continue }
            let r = NSRange(location: a, length: b - a)
            lm.addTemporaryAttribute(.underlineStyle, value: NSUnderlineStyle.single.rawValue, forCharacterRange: r)
        }
        tint()
    }

    /// Links and @handles in the link color, as X will show them. The page
    /// sends the links a moment after each edit (their underlines move with
    /// the text meanwhile); handles are found here, so they color as typed.
    private func tint() {
        guard let lm = textView.layoutManager else { return }
        let text = textView.string
        let all = NSRange(location: 0, length: (text as NSString).length)
        lm.removeTemporaryAttribute(.foregroundColor, forCharacterRange: all)
        var links: [NSRange] = []
        var i = 0
        while i < all.length {
            var r = NSRange()
            let on = lm.temporaryAttribute(.underlineStyle, atCharacterIndex: i, longestEffectiveRange: &r, in: all) != nil
            if on { links.append(r) }
            i = max(i + 1, NSMaxRange(r))
        }
        let handles = [Self.mention, Self.hashtag, Self.cashtag].flatMap { $0?.matches(in: text, range: all).map(\.range) ?? [] }.filter { h in !links.contains { NSIntersectionRange($0, h).length > 0 } }
        for r in links + handles { lm.addTemporaryAttribute(.foregroundColor, value: SweeterColor.link, forCharacterRange: r) }
    }
    /// The page's rule for a mention (people.js mentionRanges): not after a
    /// letter, unless that is a repost's “RT”.
    private static let mention = try? NSRegularExpression(pattern: "(?:(?<![A-Za-z0-9_!#$%&*@＠])|(?<=(?:^|[^A-Za-z0-9_+~.-])[Rr][Tt]))[@＠][A-Za-z0-9_]{1,15}(?![A-Za-z0-9_@＠À-ÖØ-öø-ɏ]|://)")

    /// And for a #hashtag and a $cashtag (people.js tagRanges).
    private static let hashtag = try? NSRegularExpression(pattern: "(?<![&\\p{L}\\p{M}\\p{N}_/#＃])[#＃](?=[\\p{N}_]*\\p{L})[\\p{L}\\p{M}\\p{N}_]+(?![#＃\\p{L}\\p{M}\\p{N}_]|://)")
    private static let cashtag = try? NSRegularExpression(pattern: "(?<!\\S)\\$[A-Za-z]{1,6}(?:[._][A-Za-z]{1,2})?(?=$|\\s|[.,;:!?)\"'’”](?![A-Za-z0-9]))")

    private var lastCard: ComposeState.Card?
    private var cardToken = 0

    private func hideCard() {
        cardBox.isHidden = true
        cardBig.isHidden = true
        cardImage.image = nil
        cardBigImage.image = nil
    }

    private func showCard(_ card: ComposeState.Card?) {
        let normalized = (card != nil && !(card!.title.isEmpty && card!.image.isEmpty)) ? card : nil
        if normalized == lastCard { return }
        lastCard = normalized
        cardToken += 1
        let mine = cardToken
        guard let card = normalized else {
            hideCard()
            return
        }
        let host = card.host.hasPrefix("www.") ? String(card.host.dropFirst(4)) : card.host
        let applyImage: (NSImage?) -> Void = { [weak self] img in
            guard let self, self.cardToken == mine else { return }
            // A page that asks for the big card gets it, as X will draw it.
            if card.large == true, let img {
                self.cardBigImage.image = img
                self.cardBigTitle.stringValue = card.title
                self.cardBigPill.isHidden = card.title.isEmpty
                self.cardBigFrom.stringValue = "From " + host
                self.cardBig.isHidden = false
                self.cardBox.isHidden = true
                self.fitSoon()
                return
            }
            self.cardHost.stringValue = host
            self.cardTitle.stringValue = card.title
            self.cardTitle.isHidden = card.title.isEmpty
            self.cardImage.image = img
            self.cardImage.isHidden = img == nil
            self.cardBox.isHidden = false
            self.cardBig.isHidden = true
            self.fitSoon()
        }
        if let comma = card.image.firstIndex(of: ","), card.image.hasPrefix("data:image/") {
            let b64 = String(card.image[card.image.index(after: comma)...])
            Task {
                let img: NSImage? = await Task.detached(priority: .userInitiated) {
                    guard let data = Data(base64Encoded: b64) else { return nil }
                    return NSImage(data: data)
                }.value
                applyImage(img)
            }
        } else {
            applyImage(nil)
        }
    }

    // MARK: Edits go to the page

    func textDidChange(_ notification: Notification) {
        normalizeLooks()
        tint()
        scheduleSync()
        fitSoon()
        schedulePeople()
    }

    // MARK: @handle suggestions

    private lazy var people: ComposePeoplePanel = {
        let p = ComposePeoplePanel()
        p.onPick = { [weak self] in self?.pickPerson($0) }
        return p
    }()
    /// Each question to the page; only the last one's answer counts.
    private var peopleRun = 0
    private var peopleTimer: Timer?
    /// The @ whose list stays closed: Escape closed it (no handle), or the
    /// handle was just picked there, until it is edited.
    private var peopleOff: (start: Int, handle: String?)?

    private func schedulePeople() {
        peopleTimer?.invalidate()
        let t = Timer.scheduledTimer(withTimeInterval: 0.06, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.findPeople() }
        }
        t.tolerance = 0.02
        peopleTimer = t
    }

    private func hidePeople() {
        peopleTimer?.invalidate()
        peopleTimer = nil
        peopleRun += 1
        if people.shown != nil { people.hide() }
    }

    /// Another post or window: nothing is remembered from the last one.
    private func resetPeople() {
        peopleOff = nil
        hidePeople()
    }

    /// Asks the page who matches the @handle at the caret.
    private func findPeople(again: Bool = false) {
        peopleRun += 1
        let run = peopleRun
        let caret = textView.selectedRange()
        let text = textView.string as NSString
        let from = max(0, caret.location - 52)
        // An @, #, or $ close enough before the caret, or there is nothing to ask.
        let near = text.substring(with: NSRange(location: from, length: caret.location - from))
        guard isOpen, !busy, !uploading, let deck, caret.length == 0, !textView.hasMarkedText(), near.contains(where: { "@#＃$".contains($0) }) else {
            // Escape's choice stays while its word is still there.
            if caret.length == 0, !near.contains(where: { "@#＃$".contains($0) }) { peopleOff = nil }
            return hidePeople()
        }
        let asked = textView.string
        deck.composeOp("people", ["text": asked, "caret": caret.location]) { [weak self] reply in
            guard let self, self.peopleRun == run, self.isOpen, self.textView.string == asked, self.textView.selectedRange() == caret else { return }
            guard let json = (reply as? String)?.data(using: .utf8), let list = try? JSONDecoder().decode(ComposePeople.self, from: json),
                  list.start >= 0, list.end <= (asked as NSString).length, list.start < list.end else {
                self.peopleOff = nil
                return self.hidePeople()
            }
            if let off = self.peopleOff {
                let typed = (asked as NSString).substring(with: NSRange(location: list.start + 1, length: list.end - list.start - 1))
                if off.start == list.start, off.handle == nil || off.handle == typed { return self.hidePeople() }
                self.peopleOff = nil
            }
            // Nobody matches: closed, and an @ that Escape closed stays so.
            guard !list.people.isEmpty, let window = self.window, window.firstResponder === self.textView else { return self.hidePeople() }
            let at = self.textView.firstRect(forCharacterRange: NSRange(location: list.start, length: 1), actualRange: nil)
            self.inOwnColors { self.people.show(list, at: at, over: window) }
            // Once more for pictures that were still loading.
            if !again, list.people.contains(where: \.waits) {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
                    guard let self, self.peopleRun == run, self.people.shown != nil else { return }
                    self.findPeople(again: true)
                }
            }
        }
    }

    private func pickPerson(_ p: ComposePeople.Person) {
        guard let list = people.shown else { return }
        hidePeople()
        let text = textView.string as NSString
        guard list.end <= text.length else { return }
        // One space after it, unless something already follows.
        let next = list.end < text.length ? text.substring(with: NSRange(location: list.end, length: 1)) : ""
        let follows = !next.isEmpty && next.rangeOfCharacter(from: CharacterSet(charactersIn: ".,;:!?)]'’”").union(.whitespacesAndNewlines)) != nil
        window?.makeFirstResponder(textView)
        // One step to undo, apart from the typing around it.
        textView.breakUndoCoalescing()
        let word = p.tag ?? "@" + p.handle
        peopleOff = (list.start, String(word.dropFirst()))
        textView.insertText(word + (follows ? "" : " "), replacementRange: NSRange(location: list.start, length: list.end - list.start))
        textView.breakUndoCoalescing()
        if p.tag == nil { deck?.composeOp("people", ["picked": p.handle]) { _ in } }
    }

    func textViewDidChangeSelection(_ notification: Notification) {
        // The caret moved: the list follows its handle, or closes.
        if people.shown != nil { findPeople() }
    }

    func textDidEndEditing(_ notification: Notification) {
        hidePeople()
    }

    func windowDidResignKey(_ notification: Notification) {
        postButton.dimmed = true
        hidePeople()
    }

    /// The Mac's autocorrection leaves handles alone: a corrected one is
    /// another account (it made “@zoe” “@Zoe”, and “@teh…” would be worse).
    func textView(_ view: NSTextView, didCheckTextIn range: NSRange, types: NSTextCheckingTypes, options: [NSSpellChecker.OptionKey: Any], results: [NSTextCheckingResult], orthography: NSOrthography, wordCount: Int) -> [NSTextCheckingResult] {
        guard view === textView, !results.isEmpty, let handle = Self.handle else { return results }
        let text = view.string
        let handles = handle.matches(in: text, range: NSRange(location: 0, length: (text as NSString).length)).map(\.range)
        let kinds: NSTextCheckingResult.CheckingType = [.correction, .replacement, .spelling]
        return results.filter { r in !kinds.contains(r.resultType) || !handles.contains { NSIntersectionRange($0, r.range).length > 0 } }
    }
    private static let handle = try? NSRegularExpression(pattern: "(?<![A-Za-z0-9_@])@[A-Za-z0-9_]{1,15}")

    /// The keys the open list takes.
    func textView(_ textView: NSTextView, doCommandBy selector: Selector) -> Bool {
        guard textView === self.textView, let list = people.shown else { return false }
        switch selector {
        case #selector(NSResponder.moveDown(_:)):
            people.step(1)
        case #selector(NSResponder.moveUp(_:)):
            people.step(-1)
        case #selector(NSResponder.insertNewline(_:)), #selector(NSResponder.insertTab(_:)):
            guard let p = people.chosen else { return false }
            pickPerson(p)
        case #selector(NSResponder.cancelOperation(_:)):
            peopleOff = (list.start, nil)
            hidePeople()
        default:
            return false
        }
        return true
    }

    // MARK: The window's height

    /// The window fits what it holds (the text, media, a poll, a thread's
    /// rows, a quote, a card), opening compact and growing as you write, up
    /// to most of the screen, until you size it yourself (then until it
    /// closes). The text area asks for its text's height at a priority just
    /// above the window keeping its size (500) and below a person dragging
    /// it (510), so Auto Layout sizes the window around everything in it.
    private var userSized = false
    private var fitQueued = false
    private static let textMin: CGFloat = 96
    /// The body asks for its whole height at a priority just above the
    /// window keeping its size (500) and below a person dragging it (510).
    private lazy var textHeight: NSLayoutConstraint = {
        let c = scroll.heightAnchor.constraint(equalToConstant: Self.textMin)
        c.priority = NSLayoutConstraint.Priority(505)
        return c
    }()

    // A drag sizes the window by hand from its start: the body takes the room.
    func windowWillStartLiveResize(_ notification: Notification) {
        userSized = true
        textHeight.isActive = false
    }

    func windowDidEndLiveResize(_ notification: Notification) {
        userSized = true
        textHeight.isActive = false
    }

    private func fitSoon() {
        guard !fitQueued else { return }
        fitQueued = true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.fitQueued = false
            self.fitHeight()
        }
    }

    private func fitHeight() {
        guard isOpen, let w = window, !w.inLiveResize, let body = bodyStack else { return }
        if userSized {
            textHeight.isActive = false
            return
        }
        // The screen most of the window is on (a hidden one has no screen yet).
        let size = { (s: NSScreen) -> CGFloat in
            let r = s.frame.intersection(w.frame)
            return r.isNull ? 0 : r.width * r.height
        }
        let screen = w.screen ?? NSScreen.screens.filter { size($0) > 0 }.max { size($0) < size($1) } ?? NSScreen.main
        let area = screen?.visibleFrame ?? w.frame
        w.contentView?.layoutSubtreeIfNeeded()
        // The whole body, up to what keeps the window within 80% of the
        // screen with the rest of it (the header, the send time, the bar):
        // beyond that the body scrolls.
        let others = w.frame.height - scroll.frame.height
        let want = max(80, min(ceil(body.frame.height) + 4, area.height * 0.8 - others))
        if abs(textHeight.constant - want) > 0.5 { textHeight.constant = want }
        textHeight.isActive = true
        // The top stays where it was; the window grows down, and up only at the screen's bottom.
        let top = w.frame.maxY
        w.layoutIfNeeded()
        var f = w.frame
        f.origin.y = top - f.height
        if f.minY < area.minY { f.origin.y = min(area.minY, area.maxY - f.height) }
        if f.origin != w.frame.origin { w.setFrameOrigin(f.origin) }
    }

    @objc private func replyPressed() {
        guard !busy else { return }
        let menu = NSMenu()
        for o in replyOptions {
            let m = NSMenuItem(title: o + " can reply", action: #selector(replyPicked(_:)), keyEquivalent: "")
            m.target = self
            m.representedObject = o
            m.state = o == reply ? .on : .off
            menu.addItem(m)
        }
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: replyPill.isFlipped ? replyPill.bounds.height + 4 : -4), in: replyPill)
    }

    @objc private func replyPicked(_ sender: NSMenuItem) {
        guard let o = sender.representedObject as? String else { return }
        reply = o
        replyPill.title = o + " can reply"
        sync()
    }

    private func scheduleSync() {
        syncTimer?.invalidate()
        syncTimer = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.sync() }
        }
    }

    private func flushSync() {
        guard syncTimer != nil else { return }
        sync()
    }

    /// The draft as it is now, for the page.
    private func draft() -> [String: Any] {
        stash()
        let s = Self.styles(textView.textStorage ?? NSAttributedString())
        let note = pendingNote ?? ""
        pendingNote = nil
        return [
            "note": note,
            "thread": thread.map { Self.dict($0) },
            "at": at,
            "key": key,
            "text": textView.string,
            "bold": s.bold,
            "italic": s.italic,
            "files": media.map(Self.dict),
            "marks": marks.dict,
            "leaveOut": leaveOut.sorted(),
            "community": community,
            "gif": gif?.dict ?? NSNull(),
            "poll": poll?.dict ?? NSNull(),
            "when": when?.dict ?? NSNull(),
            "reply": reply,
        ]
    }

    private func sync() {
        syncTimer?.invalidate()
        syncTimer = nil
        guard isOpen else { return }
        send("edit", draft())
    }

    /// One request to the page; its reply, when it has one, is a state.
    private func send(_ op: String, _ arg: Any?) {
        guard let vc = deck else { return }
        vc.composeOp(op, arg) { [weak self] reply in
            guard let self, self.isOpen, let text = reply as? String, !text.isEmpty else { return }
            self.update(json: text)
        }
    }

    private static func dict(_ m: ComposeMedia) -> [String: Any] {
        ["id": m.id, "name": m.name, "type": m.type, "size": m.size, "alt": m.alt, "srt": m.captions != nil, "ai": m.toldAI, "made": m.from != nil]
    }

    private static func dict(_ p: ComposePost) -> [String: Any] {
        let s = styles(p.text)
        return [
            "text": p.text.string,
            "bold": s.bold,
            "italic": s.italic,
            "files": p.media.map { dict($0) },
            "marks": p.marks.dict,
            "gif": p.gif?.dict ?? NSNull(),
            "poll": p.poll?.dict ?? NSNull(),
        ]
    }

    // MARK: A thread

    /// The open post back into the thread.
    private func stash() {
        guard at < thread.count, let storage = textView.textStorage else { return }
        let p = thread[at]
        p.text = NSAttributedString(attributedString: storage)
        p.media = media
        p.gif = gif
        p.poll = poll
        p.marks = marks
    }

    /// Post i into the text view, the media row and the poll.
    private func load(_ i: Int) {
        resetPeople()
        at = max(0, min(thread.count - 1, i))
        let p = thread[at]
        setText(p.text)
        media = p.media
        gif = p.gif
        poll = p.poll
        marks = p.marks
        rebuildMediaRow()
        if let poll { pollView.show(poll) }
        pollView.isHidden = poll == nil
        refreshDock()
        rebuildRows()
        fitSoon()
        window?.makeFirstResponder(textView)
        textView.setSelectedRange(NSRange(location: (textView.string as NSString).length, length: 0))
    }

    private func rebuildRows() {
        for rows in [prevRows, nextRows] {
            for v in rows.arrangedSubviews {
                rows.removeArrangedSubview(v)
                v.removeFromSuperview()
            }
        }
        let many = thread.count > 1
        if many {
            for (i, p) in thread.enumerated() where i != at {
                let row = ComposeThreadRow(number: i + 1, post: p)
                row.onOpen = { [weak self] in self?.open(i) }
                row.onRemove = { [weak self] in self?.removePost(i) }
                let rows = i < at ? prevRows : nextRows
                rows.addArrangedSubview(row)
                row.widthAnchor.constraint(equalTo: rows.widthAnchor).isActive = true
            }
        }
        prevRows.isHidden = prevRows.arrangedSubviews.isEmpty
        nextRows.isHidden = nextRows.arrangedSubviews.isEmpty
    }

    private func open(_ i: Int) {
        guard !busy, i != at, i < thread.count else { return }
        stash()
        load(i)
        sync()
    }

    /// Add Post: a new empty post after the open one, as X Pro's own.
    private func addPost() {
        stash()
        guard thread[at].filled else { return say("Write this post first.") }
        guard thread.count < Self.threadMax else { return say("A thread can have up to \(Self.threadMax) posts.") }
        thread.insert(ComposePost(), at: at + 1)
        load(at + 1)
        sync()
    }

    @objc private func addPostPressed() {
        guard !busy else { return }
        addPost()
    }

    private func removePost(_ i: Int) {
        guard !busy, i < thread.count else { return }
        stash()
        thread.remove(at: i)
        if thread.isEmpty { thread = [ComposePost()] }
        // A quote's own post takes no poll: one that has moved up loses it, and says so.
        let lost = kind == "quote" && thread[0].poll != nil
        if lost { thread[0].poll = nil }
        load(i < at || (i == at && i > 0) ? at - 1 : at)
        if lost { say("A quote post can’t have a poll, so the poll of the post that is now first was removed.") } else { sync() }
    }

    /// The held post isn't going out: Post is back.
    private func letGo() {
        guard held else { return }
        held = false
        heldRun += 1
        sending = false
    }

    @objc private func post() {
        guard isOpen, !busy else { return }
        guard !held else { return }
        let run = heldRun
        if waits(sends: true, { [weak self] in
            // Let go meanwhile (another draft, or a move to X Pro): not sent.
            guard let self, self.held, self.heldRun == run else { return }
            self.held = false
            self.post()
        }) {
            held = true
            sending = true
            return
        }
        withMedia("post", draft())
    }

    /// A request that needs the media's bytes on the page first (Post, and
    /// a move to the web window or X Pro): they go, then the request.
    private func withMedia(_ op: String, _ d: [String: Any]) {
        guard !uploading else { return }
        syncTimer?.invalidate()
        syncTimer = nil
        busy = true
        // At once, before the page answers.
        if op == "post" {
            sending = true
        } else {
            // A post pressed after this one waits no longer: the draft goes to X Pro.
            letGo()
            postButton.isEnabled = false
        }
        textView.isEditable = false
        replyPill.isEnabled = false
        recipientsPill.isEnabled = false
        communityPill.isEnabled = false
        addRow.isEnabled = false
        for b in dockButtons.values { b.isEnabled = false }
        moreButton.isEnabled = false
        draftsPill.isEnabled = false
        let all = thread.flatMap(\.media)
        guard !all.isEmpty else { return send(op, d) }
        uploading = true
        uploadRun += 1
        let run = uploadRun
        if !sending { spinner.startAnimation(nil) }
        statusLabel.stringValue = all.contains { $0.type.hasPrefix("video/") } ? "Preparing the video…" : "Preparing the media…"
        statusRow.isHidden = false
        statusLabel.textColor = SweeterColor.secondary
        let key = self.key
        upload(all, run: run) { [weak self] problem in
            guard let self, self.uploadRun == run else { return }
            self.uploading = false
            guard self.isOpen, self.key == key else { return }
            guard let problem else {
                // As it is now: whether its media say “Made with AI” may have
                // been read only since (upload).
                var now = d.merging(self.draft()) { $1 }
                now["note"] = d["note"]
                return self.send(op, now)
            }
            self.busy = false
            self.sending = false
            self.postButton.isEnabled = true
            self.textView.isEditable = true
            self.replyPill.isEnabled = true
            self.recipientsPill.isEnabled = true
            self.communityPill.isEnabled = true
            self.addRow.isEnabled = true
            for b in self.dockButtons.values { b.isEnabled = true }
            self.moreButton.isEnabled = true
            self.draftsPill.isEnabled = true
            self.spinner.stopAnimation(nil)
            self.statusLabel.stringValue = problem
            self.statusRow.isHidden = false
            self.statusLabel.textColor = .systemRed
        }
    }

    private static let partSize = 1_500_000

    private func endUpload(sameDraft: Bool = false) {
        // What waits belongs to the draft that was open. The same draft again
        // (split into a thread) keeps only what waits for a photo's change
        // still under way; what waited for bytes ends with them. A held post
        // never goes on.
        afterBytes = []
        if !(sameDraft && changing) {
            afterChange = []
            savingToClose = false
        }
        letGo()
        guard uploading else { return }
        uploadRun += 1
        uploading = false
        busy = false
        sending = false
        spinner.stopAnimation(nil)
    }

    /// Each file's bytes to the page in base64 parts, in order (app.js
    /// macFile); nil when all arrived, or what went wrong. Reads and base64-
    /// encodes chunks off the main thread so large videos don't stall typing/UI.
    private func upload(_ items: [ComposeMedia], run: Int, done: @escaping (String?) -> Void) {
        guard let vc = deck else { return done("X Pro’s page isn’t open. Nothing was posted.") }
        // A video's captions go with it as a file of their own (X takes them
        // only as plain text).
        let specs: [(id: String, name: String, type: String, src: (data: Data?, url: URL?))] = items.flatMap { m in
            [(m.id, m.name, m.type, m.byteSource)] + (m.captions.map { [(m.id + ".srt", $0.name, "text/plain", ($0.data as Data?, nil as URL?))] } ?? [])
        }
        let chunkSize = Self.partSize
        Task { [weak self] in
            for m in items { await m.readAI() }
            var loaded: [(id: String, name: String, type: String, data: Data)] = []
            for s in specs {
                let data: Data? = await Task.detached(priority: .userInitiated) {
                    try? ComposeMedia.readBytes(data: s.src.data, url: s.src.url)
                }.value
                guard let self, self.uploadRun == run else { return }
                guard let data else { return done("Sweeter couldn’t read “\(s.name)”. Nothing was posted.") }
                loaded.append((s.id, s.name, s.type, data))
            }
            for item in loaded {
                let parts = max(1, (item.data.count + chunkSize - 1) / chunkSize)
                for part in 0 ..< parts {
                    let b64: String = await Task.detached(priority: .userInitiated) {
                        let lo = part * chunkSize
                        let hi = min(item.data.count, lo + chunkSize)
                        return item.data[lo ..< hi].base64EncodedString()
                    }.value
                    guard let self, self.uploadRun == run else { return }
                    let arg: [String: Any] = ["id": item.id, "name": item.name, "type": item.type, "part": part, "parts": parts, "b64": b64]
                    let ok: Bool = await withCheckedContinuation { cont in
                        vc.composeOp("file", arg) { reply in
                            let r = reply as? String
                            cont.resume(returning: r == "more" || r == "done")
                        }
                    }
                    guard self.uploadRun == run else { return }
                    if !ok { return done("X Pro’s page didn’t take the media. Nothing was posted.") }
                }
            }
            done(nil)
        }
    }

    // MARK: Photos and video

    private func choosePhotos() {
        guard let window else { return }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = false
        panel.allowedContentTypes = ComposeMedia.types
        panel.message = "Up to 20 photos, or up to 4 photos, videos, and GIFs together."
        panel.beginSheetModal(for: window) { [weak self] response in
            guard response == .OK else { return }
            self?.add(urls: panel.urls, png: nil)
        }
    }

    /// New media, as far as X allows (the page decides: app.js mediaCheck).
    private func add(urls: [URL], png: Data?) {
        guard isOpen, !busy, !adding else { return NSSound.beep() }
        var items = urls.compactMap { ComposeMedia(url: $0) }
        if let png { items.append(ComposeMedia(png: png)) }
        guard !items.isEmpty else { return }
        syncTimer?.invalidate()
        syncTimer = nil
        var d = draft()
        d["incoming"] = items.map { ["id": $0.id, "name": $0.name, "type": $0.type, "size": $0.size] as [String: Any] }
        let key = self.key
        guard let vc = deck else { return }
        // Its own post, whichever is open once the page has answered.
        let post = thread[at]
        adding = true
        vc.composeOp("add", d) { [weak self] reply in
            guard let self else { return }
            self.adding = false
            guard self.isOpen, self.key == key, let text = reply as? String, let data = text.data(using: .utf8),
                  let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            let take = (o["take"] as? [Int]) ?? []
            self.stash()
            guard self.thread.contains(where: { $0 === post }) else { return }
            // A split may have finished since the page counted.
            let new = take.filter(items.indices.contains).map { items[$0] }
            let room = max(0, Self.most(post.media + new) - post.media.count)
            post.media += new.prefix(room)
            self.media = self.thread[self.at].media
            self.mediaByKey[key] = self.thread.flatMap(\.media)
            self.rebuildMediaRow()
            self.rebuildRows()
            // The page's status line says what it didn't take; the sync's state carries it.
            self.sync()
            if new.count > room {
                let n = new.count - room
                self.say(Self.mostWords + (n == 1 ? " One wasn’t added." : " \(n) weren’t added."))
            }
        }
    }

    private func removeMedia(_ id: String) {
        guard !busy else { return }
        media.removeAll { $0.id == id }
        stash()
        mediaByKey[key] = thread.flatMap(\.media)
        rebuildMediaRow()
        sync()
    }

    private func rebuildMediaRow() {
        var tiles: [ComposeMediaTile] = []
        for m in media {
            let tile = ComposeMediaTile(media: m)
            tile.onRemove = { [weak self] in self?.removeMedia(m.id) }
            tile.onAlt = { [weak self, weak tile] anchor in
                guard let self, !self.busy else { return }
                ComposeAltController(media: m) { [weak self] in
                    tile?.refresh()
                    self?.sync()
                }.show(from: anchor)
            }
            tile.onChange = { [weak self, weak tile] fit in tile.map { self?.change($0, fit: fit) } }
            m.onToldAI = { [weak self] in
                guard let self else { return }
                self.showMarks()
                // A post on its way says so itself (withMedia).
                if !self.busy { self.sync() }
            }
            tile.onUndo = { [weak self] in self?.undoChange(m) }
            tile.onCrop = { [weak self] in self?.crop(m) }
            tile.onTrim = { [weak self] in self?.trim(m) }
            tile.onCaptions = { [weak self, weak tile] anchor in tile.map { self?.captions(m, $0, from: anchor) } }
            tiles.append(tile)
        }
        if let gif {
            let tile = ComposeMediaTile(gif: gif)
            tile.onRemove = { [weak self] in
                guard let self, !self.busy else { return }
                self.gif = nil
                self.rebuildMediaRow()
                self.sync()
            }
            tiles.append(tile)
        }
        // A photo that has the keyboard leaves with its tile: the text gets it
        // (a move by the keys gives it back to the photo).
        let had = (window?.firstResponder as? NSView)?.isDescendant(of: mediaRow) == true
        mediaRow.show(tiles)
        if had { window?.makeFirstResponder(textView) }
        for t in tiles { t.onAspect = { [weak self] in self?.askRow() } }
        mediaScroll.isHidden = tiles.isEmpty
        showMarks()
        askRow()
    }

    /// Asks the page how X lays these photos out (it has X's rule), and
    /// places them so. One photo needs asking only if it may be a panorama.
    private func askRow() {
        placeMedia()
        fitSoon()
        let tiles = mediaRow.tiles
        guard tiles.count > 1 || (tiles.first?.aspect ?? 0) > 2, !mediaRow.dragging else { return }
        let shapes: [[String: Any]] = tiles.map {
            ["shape": $0.aspect.map { Double($0) as Any } ?? NSNull(), "type": $0.media?.type ?? "image/gif", "fixed": $0.media.map { !$0.isStill || $0.piece != nil } ?? true]
        }
        deck?.composeOp("row", shapes) { [weak self] reply in
            guard let self, !self.mediaRow.dragging, self.mediaRow.tiles.elementsEqual(tiles, by: ===),
                  let text = reply as? String, let data = text.data(using: .utf8),
                  let x = try? JSONDecoder().decode(ComposeRowLayout.self, from: data) else { return }
            self.mediaRow.layoutOfX = x
            self.placeMedia()
            self.fitSoon()
        }
    }

    private func placeMedia() {
        guard !mediaRow.tiles.isEmpty, !mediaRow.dragging, let width = bodyStack?.frame.width, width > 0 else { return }
        let size = mediaRow.place(width: width)
        if mediaWidth.constant != size.width { mediaWidth.constant = size.width }
        if mediaHeight.constant != size.height { mediaHeight.constant = size.height }
    }

    /// A photo's new place: the order they are posted in.
    private func moveMedia(_ from: Int, _ to: Int) {
        guard !busy, gif == nil, media.indices.contains(from), media.indices.contains(to) else { return }
        media.insert(media.remove(at: from), at: to)
        stash()
        mediaByKey[key] = thread.flatMap(\.media)
        rebuildMediaRow()
        sync()
    }

    /// Fit or Split: the photo's new files take its place, and keep it for
    /// Undo. The page said how (askRow); the bytes are here.
    private func change(_ tile: ComposeMediaTile, fit: Bool) {
        guard isOpen, !busy, !uploading, !adding, !changing, let m = tile.media, let i = mediaRow.tiles.firstIndex(where: { $0 === tile }), let x = mediaRow.layoutOfX else { return }
        let shape = fit && x.fits.indices.contains(i) ? x.fits[i] : nil
        let parts = !fit && x.splits.indices.contains(i) ? x.splits[i] : nil
        if let shape { change([(m, shape, nil)]) } else if let parts { change([(m, nil, parts)]) }
    }

    /// Every photo X would crop, fitted in one step.
    @objc private func fitAllPressed() {
        guard isOpen, !busy, !uploading, !adding, !changing, let all = mediaRow.layoutOfX?.all, all.count == media.count else { return }
        change(zip(media, all).compactMap { m, shape in shape.map { (m, $0, nil) } })
    }

    private func change(_ list: [(m: ComposeMedia, shape: Double?, parts: [ComposePicture.Part]?)]) {
        let dark = window?.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        let key = self.key
        // One fitted before, and cut by X again in a new order: from the
        // original, or from the part of it the person kept.
        let sources = list.map { $0.m.crop != nil ? $0.m : $0.m.from ?? $0.m }
        changing = true
        Task { [weak self] in
            var all: [[ComposePicture.Made]]? = []
            // One after another: each can be large.
            for (one, source) in zip(list, sources) {
                let png = source.type == "image/png", webp = source.type == "image/webp"
                let src = source.byteSource, shape = one.shape, parts = one.parts
                let made = await Task.detached(priority: .userInitiated) { () -> [ComposePicture.Made]? in
                    guard let data = try? ComposeMedia.readBytes(data: src.data, url: src.url) else { return nil }
                    if let shape { return ComposePicture.fitted(data, png: png, shape: shape, dark: dark).map { [$0] } }
                    return ComposePicture.pieces(data, png: png, webp: webp, parts: parts ?? [])
                }.value
                guard let made else {
                    all = nil
                    break
                }
                all?.append(made)
            }
            guard let self else { return }
            self.changing = false
            let after = self.afterChange
            self.afterChange = []
            // One at a time: the rest wait for the bytes a Save sends.
            let go = { (sends: Bool) in
                if !sends { self.letGo() }
                for next in after where sends || !next.sends {
                    if self.uploading { self.afterBytes.append(next.then) } else { next.then() }
                }
            }
            // The photo's draft isn't open now. What waited is the open one's
            // (endUpload), and goes on in its order.
            guard self.isOpen, self.key == key else { return go(true) }
            guard let all else {
                self.say("Sweeter couldn’t change this photo." + (after.contains { $0.sends } ? " Nothing was sent." : ""))
                return go(false)
            }
            // In their own post of the thread, which need not be the open one
            // by now; unless one was removed.
            self.stash()
            if !self.busy, let post = self.thread.first(where: { p in list.allSatisfy { one in p.media.contains { $0 === one.m } } }) {
                var new: [ComposeMedia] = []
                for m in post.media {
                    guard let i = list.firstIndex(where: { $0.m === m }) else {
                        new.append(m)
                        continue
                    }
                    let made = all[i], fit = list[i].shape != nil
                    for (k, one) in made.enumerated() {
                        let c = fit ? ComposeMedia(made: one, from: sources[i], tag: "fit") : ComposeMedia(made: one, from: sources[i], tag: "\(k + 1)of\(made.count)", piece: (k + 1, made.count))
                        if !m.alt.isEmpty { c.alt = fit ? m.alt : ComposePicture.partAlt(m.alt, k + 1, of: made.count) }
                        new.append(c)
                    }
                }
                // Photos were added meanwhile.
                if new.count > Self.most(new) {
                    self.say(Self.mostWords + " This one wasn’t split." + (after.contains { $0.sends } ? " Nothing was sent." : ""))
                    return go(false)
                } else {
                    post.media = new
                    self.media = self.thread[self.at].media
                    self.rebuildRows()
                    self.mediaChanged()
                }
            }
            go(true)
        }
    }

    /// The original again, in place of the photo made from it, or of the
    /// first of its pieces still here.
    private func undoChange(_ m: ComposeMedia) {
        guard !busy, !uploading, !changing, let from = m.from, let at = media.firstIndex(where: { $0.from === from }) else { return }
        if m.piece == nil { from.alt = m.alt }
        if m.isVideo { from.captions = m.captions }
        media.removeAll { $0.from === from }
        media.insert(from, at: at)
        mediaChanged()
    }

    private func mediaChanged() {
        stash()
        mediaByKey[key] = thread.flatMap(\.media)
        rebuildMediaRow()
        sync()
    }

    // MARK: A poll and a send time

    private func addPoll() {
        if let _ = poll { return pollView.focusFirstChoice() }
        if kind == "quote" && at == 0 { return say("A quote post can’t have a poll.") }
        if !media.isEmpty || gif != nil { return say("A post can have a poll or media, not both.") }
        if when != nil { return say("X Pro can’t schedule a post with a poll. Clear the time first.") }
        poll = .fresh
        pollView.show(.fresh)
        pollView.isHidden = false
        refreshDock()
        fitSoon()
        pollView.focusFirstChoice()
        sync()
    }

    private func schedule(from view: NSView) {
        if poll != nil { return say("X Pro can’t schedule a post with a poll. Remove the poll first.") }
        if !community.isEmpty { return say("X doesn’t schedule posts to a Community. Choose Everyone first.") }
        // X Pro's own first choice, an hour from now, on the next 5 minutes.
        let hour = (Date.now.timeIntervalSince1970 + 3600) / 300
        let picker = ComposeSchedulePicker(start: when?.date ?? Date(timeIntervalSince1970: hour.rounded(.up) * 300), had: when != nil)
        let key = self.key
        picker.onSet = { [weak self] w in
            guard let self, self.isOpen, self.key == key, !self.busy else { return }
            self.when = w
            self.showWhen()
            self.sync()
        }
        picker.show(from: view)
    }

    private func showWhen() {
        whenPill.title = when.map { "Sends " + $0.label } ?? ""
        whenRow.isHidden = when == nil
        showMarks()
        refreshDock()
        fitSoon()
        showPostTitle()
    }

    @objc private func changeWhen(_ sender: NSButton) {
        guard !busy else { return }
        schedule(from: sender)
    }

    @objc private func clearWhen() {
        guard !busy else { return }
        when = nil
        showWhen()
        sync()
    }

    // MARK: GIFs

    /// A note of the window's own: shown now, and sent at once with the
    /// draft as it is, so the page keeps it in its status line until the
    /// draft changes from that.
    private var pendingNote: String?
    private func say(_ s: String) {
        statusLabel.stringValue = s
        statusRow.isHidden = false
        statusLabel.textColor = .systemRed
        statusLabel.toolTip = s
        pendingNote = s
        sync()
    }

    private func chooseGif(from view: NSView) {
        guard media.isEmpty else { return say("A GIF from the search goes alone. Remove the photos and videos first.") }
        guard poll == nil else { return say("A post can have a poll or media, not both.") }
        let picker = ComposeGifPicker()
        let key = self.key
        picker.search = { [weak deck] q, done in
            deck?.composeOp("gifs", ["q": q]) { reply in
                guard let text = reply as? String, let data = text.data(using: .utf8),
                      let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any], o["stale"] == nil else { return }
                let list = (o["items"] as? [[String: Any]]) ?? []
                let gifs = list.compactMap { g -> ComposeGif? in
                    guard let id = g["id"] as? String, let url = g["url"] as? String, let still = g["still"] as? String else { return nil }
                    return ComposeGif(id: id, alt: g["alt"] as? String ?? "", url: url, still: still, w: g["w"] as? Int ?? 0, h: g["h"] as? Int ?? 0, query: q)
                }
                done(gifs, o["empty"] as? String ?? "No GIFs found.")
            }
        }
        picker.onPick = { [weak self] g in
            guard let self, self.isOpen, self.key == key, !self.busy, self.media.isEmpty else { return }
            self.gif = g
            self.rebuildMediaRow()
            self.sync()
        }
        picker.onClose = { [weak deck] in
            deck?.composeOp("gifsClose", nil) { _ in }
        }
        picker.show(from: view)
    }

    // MARK: Closing

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if closingFromPage || closeDecided { return true }
        // Save chose to close once the media's bytes are with the page.
        if savingToClose { return false }
        syncTimer?.invalidate()
        syncTimer = nil
        guard isOpen else { return true }
        // A window that holds something asks, as a Mac document does; an
        // empty one, an edit (its draft is the post) or one posting closes.
        stash()
        if kind != "edit", !busy, thread.contains(where: \.filled) {
            if sender.attachedSheet == nil { askSave(sender) }
            return false
        }
        // The page keeps the draft; the window closes whether or not it answers.
        deck?.composeOp("close", draft()) { _ in }
        return true
    }

    /// Save (the page keeps it), Cancel, or Delete Draft.
    private var closeDecided = false
    private func askSave(_ w: NSWindow) {
        let alert = NSAlert()
        alert.messageText = "Save this post as a draft?"
        alert.informativeText = "You can open it again from Drafts."
        alert.addButton(withTitle: "Save")
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Delete Draft").hasDestructiveAction = true
        alert.beginSheetModal(for: w) { [weak self] response in
            guard let self, self.isOpen, response != .alertSecondButtonReturn else { return }
            guard response == .alertFirstButtonReturn else {
                self.mediaByKey[self.key] = nil
                self.deck?.composeOp("discard", self.draft()) { _ in }
                self.closeDecided = true
                return w.close()
            }
            self.savingToClose = true
            self.withBytes {
                self.savingToClose = false
                self.deck?.composeOp("close", self.draft()) { _ in }
                self.closeDecided = true
                w.close()
            }
        }
    }

    /// ⌘S: the page keeps the draft now and says so.
    private func saveNow() {
        guard isOpen, !busy else { return }
        syncTimer?.invalidate()
        syncTimer = nil
        withBytes { [weak self] in
            guard let self, self.isOpen else { return }
            self.send("save", self.draft())
        }
    }

    /// Save: the media's bytes go to the page first, as for Post, so the
    /// draft can go to X with them (app.js saveToX). A failure still saves
    /// the draft here; the page then says why X didn't get it.
    private var afterBytes: [() -> Void] = []
    private var savingToClose = false
    private func withBytes(_ then: @escaping () -> Void) {
        // A Save while the bytes go: after them, in turn.
        if uploading { return afterBytes.append(then) }
        if waits(sends: false, { [weak self] in self?.withBytes(then) }) { return }
        let all = thread.flatMap(\.media)
        guard !all.isEmpty else { return then() }
        uploading = true
        uploadRun += 1
        let run = uploadRun
        spinner.startAnimation(nil)
        statusLabel.stringValue = "Saving the media…"
        statusLabel.textColor = SweeterColor.secondary
        statusRow.isHidden = false
        upload(all, run: run) { [weak self] _ in
            guard let self, self.uploadRun == run else { return }
            self.uploading = false
            self.spinner.stopAnimation(nil)
            let rest = self.afterBytes
            self.afterBytes = []
            then()
            rest.forEach { $0() }
        }
    }

    /// Escape anywhere in the window closes it and keeps the draft.
    override func cancelOperation(_ sender: Any?) {
        window?.performClose(nil)
    }

    func windowWillClose(_ notification: Notification) {
        resetPeople()
        endUpload()
        isOpen = false
        closingFromPage = false
        closeDecided = false
        busy = false
        held = false
        sending = false
        userSized = false
        textHeight.isActive = false
        if let sheet = window?.attachedSheet { window?.endSheet(sheet) }
    }

    // MARK: X Pro's image description reminder

    private func askAltText() {
        guard let window else { return }
        let alert = NSAlert()
        alert.messageText = "Describe your images?"
        alert.informativeText = "X Pro reminds you to describe your images for people who can’t see them."
        alert.addButton(withTitle: "Describe in X Pro")
        alert.addButton(withTitle: "Not This Time")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { [weak self] response in
            guard let self, self.isOpen else { return }
            let choice = response == .alertFirstButtonReturn ? "add" : response == .alertSecondButtonReturn ? "post" : "back"
            self.send("alt", ["choice": choice])
        }
    }

    // MARK: The toolbar

    private enum Tool: String, CaseIterable {
        case photo, gif, emoji, bold, italic, poll, schedule, thread

        var icon: ComposeIcon {
            switch self {
            case .photo: return .drawing("media")
            case .gif: return .drawing("gif")
            case .emoji: return .drawing("emoji")
            case .bold: return .letter("B", italic: false)
            case .italic: return .letter("I", italic: true)
            case .poll: return .drawing("poll")
            case .schedule: return .drawing("schedule")
            case .thread: return .symbol("plus.square.on.square")
            }
        }

        var label: String {
            switch self {
            case .photo: return "Photos or Video"
            case .gif: return "GIF"
            case .emoji: return "Emoji"
            case .bold: return "Bold"
            case .italic: return "Italic"
            case .poll: return "Poll"
            case .schedule: return "Schedule"
            case .thread: return "Add Post"
            }
        }

        var tip: String {
            switch self {
            case .photo: return "Add photos or a video"
            case .gif: return "Add a GIF"
            case .emoji: return "Emoji & Symbols (⌃⌘Space)"
            case .bold: return "Bold (⌘B)"
            case .italic: return "Italic (⌘I)"
            case .poll: return "Add a poll"
            case .schedule: return "Schedule the post"
            case .thread: return "Add a post to make a thread"
            }
        }
    }

    private var avatarShown: String?
    private var avatarHandle = ""
    /// The page's word for Post (Post, Reply, Post all, Schedule, Update).
    private var lastPost = "Post"

    /// Post says what it will do: “Schedule for Thu 9:05 PM”.
    private func showPostTitle() {
        postButton.title = if sending {
            switch lastPost {
            case "Update": "Updating…"
            case "Schedule": "Scheduling…"
            case "Reply", "Reply all": "Replying…"
            default: "Posting…"
            }
        } else if lastPost == "Schedule", let w = when {
            "Schedule for " + w.short
        } else {
            lastPost
        }
    }

    /// Post turns to its progress. The wider button takes the count's place,
    /// so nothing beside it is seen to move.
    private func showSending() {
        postButton.isEnabled = !busy || sending
        postButton.working = sending
        showPostTitle()
        let count: [NSView] = [countDivider, countRing, countLabel]
        for v in count {
            v.isHidden = sending || (v === countRing && countLabel.stringValue.isEmpty)
            v.alphaValue = sending || !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0 : 1
        }
        if !sending {
            NSAnimationContext.runAnimationGroup { c in
                c.duration = 0.2
                for v in count { v.animator().alphaValue = 1 }
            }
        }
        if sending, let window {
            NSAccessibility.post(element: window, notification: .announcementRequested, userInfo: [.announcement: postButton.title, .priority: NSAccessibilityPriorityLevel.medium.rawValue])
        }
    }

    /// The bar's tools for this draft (an edit has only its text tools),
    /// and X Pro's and Drafts where they apply.
    private func refreshTools() {
        for (t, b) in dockButtons { b.isHidden = !tools.contains(t.rawValue) }
        moreButton.isHidden = !tools.contains("xpro")
        draftsPill.isHidden = !tools.contains("thread")
        refreshDock()
    }

    /// The poll and schedule tools show when they're on.
    private func refreshDock() {
        dockButtons[.poll]?.on = poll != nil
        dockButtons[.schedule]?.on = when != nil
    }

    @objc private func dockPressed(_ sender: ComposeDockButton) {
        guard !busy, let id = sender.identifier?.rawValue, let tool = Tool(rawValue: id) else { return }
        switch tool {
        case .bold:
            window?.makeFirstResponder(textView)
            toggle(.bold)
        case .italic:
            window?.makeFirstResponder(textView)
            toggle(.italic)
        case .emoji:
            window?.makeFirstResponder(textView)
            NSApp.orderFrontCharacterPalette(textView)
        case .photo:
            choosePhotos()
        case .gif:
            chooseGif(from: sender)
        case .poll:
            addPoll()
        case .schedule:
            schedule(from: sender)
        case .thread:
            addPost()
        }
    }

    // MARK: What the post carries

    /// X tags people in photos, not in a GIF.
    private var hasPhoto: Bool { media.contains(where: \.isStill) }
    /// A photo or video of the post says it was made with AI.
    private var toldAI: Bool { media.contains(where: \.toldAI) }

    /// The line under the media, and who can reply or where it goes above.
    private func showMarks() {
        // X Pro's Edit keeps the post's own labels, and changes none.
        marksLabel.stringValue = kind == "edit" ? "" : marks.line(media: !media.isEmpty, photo: hasPhoto, scheduled: when != nil, told: toldAI, reply: kind != "new")
        marksLabel.isHidden = marksLabel.stringValue.isEmpty
        marksLabel.toolTip = toldAI && marks.saysAI(told: true) ? "The media say so (their Content Credentials), and X labels the post for it." : nil
        fitSoon()
    }

    private func marksChanged() {
        showMarks()
        sync()
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        guard menu === moreMenu else { return }
        for i in menu.items { i.isEnabled = true }
        for i in [tagItem, warnItem, aiItem, paidItem] { i.isHidden = kind == "edit" }
        aiItem.state = marks.saysAI(told: toldAI) ? .on : .off
        aiItem.toolTip = toldAI ? "This post’s media say they were made with AI. X can add the label even when it is off here." : nil
        // X Pro has these for a new post; for a reply or a quote, only the
        // first, with its media (text.js marksFor).
        let fresh = kind == "new"
        if !fresh, media.isEmpty {
            aiItem.isEnabled = false
            aiItem.state = .off
            aiItem.toolTip = "Add a photo or video first."
        }
        paidItem.isEnabled = fresh
        paidItem.toolTip = fresh ? nil : "X Pro has this only for a new post, not for a reply or a quote."
        fitAllItem.isHidden = mediaRow.layoutOfX?.all == nil || kind == "edit"
        paidItem.state = fresh && marks.paid ? .on : .off
        tagItem.isEnabled = hasPhoto && when == nil
        tagItem.toolTip = tagItem.isEnabled ? nil : when != nil ? "X doesn’t tag people in a scheduled post." : "Add a photo first."
        tagItem.state = tagItem.isEnabled && !marks.tags.isEmpty ? .on : .off
        warnItem.isEnabled = !media.isEmpty
        warnItem.toolTip = media.isEmpty ? "Add a photo or video first." : nil
        warnItem.state = !media.isEmpty && !marks.warn.isEmpty ? .on : .off
        for i in warnItem.submenu?.items ?? [] { i.state = marks.warn.contains(i.representedObject as? String ?? "") ? .on : .off }
        communityItem.isHidden = kind != "new"
        communityItem.state = community.isEmpty ? .off : .on
    }

    @objc private func labelPressed(_ sender: NSMenuItem) {
        guard isOpen, !busy else { return }
        if sender === aiItem {
            let on = !marks.saysAI(told: toldAI)
            marks.ai = on
            marks.aiOff = !on && toldAI ? true : nil
        } else {
            marks.paid.toggle()
        }
        marksChanged()
    }

    @objc private func warnPressed(_ sender: NSMenuItem) {
        guard isOpen, !busy, let id = sender.representedObject as? String else { return }
        if marks.warn.contains(id) { marks.warn.removeAll { $0 == id } } else { marks.warn.append(id) }
        marksChanged()
    }

    @objc private func tagPressed() {
        guard isOpen, !busy, hasPhoto, when == nil else { return }
        stash()
        let post = thread[at]
        let c = ComposeTagController(tags: marks.tags)
        c.search = { [weak deck] q, done in
            deck?.composeOp("tagged", ["q": q]) { reply in
                guard let json = (reply as? String)?.data(using: .utf8), let list = try? JSONDecoder().decode([ComposePeople.Person].self, from: json) else { return done([]) }
                done(list)
            }
        }
        c.onDone = { [weak self] tags in
            guard let self, self.isOpen, !self.busy, self.thread.contains(where: { $0 === post }) else { return }
            // Its own post, which need not be the open one by now.
            self.stash()
            post.marks.tags = tags
            self.marks = self.thread[self.at].marks
            self.marksChanged()
        }
        inOwnColors { c.show(from: mediaScroll) }
    }

    /// “Replying to @a, @b, and 2 others”: a menu of who the reply goes to.
    private func showRecipients() {
        let some = kind == "reply" && !others.isEmpty
        recipientsPill.isHidden = !some
        if some { contextLabel.isHidden = true }
        guard some else { return }
        let left = [contextHandle] + others.filter { !leaveOut.contains($0.handle.lowercased()) }.map { "@" + $0.handle }
        let shown = left.count > 3 ? Array(left.prefix(2)) + ["\(left.count - 2) others"] : left
        recipientsPill.title = "Replying to " + shown.formatted(.list(type: .and))
        recipientsPill.toolTip = "Goes to " + left.formatted(.list(type: .and))
    }

    @objc private func recipientsPressed() {
        guard isOpen, !busy else { return }
        let menu = NSMenu()
        menu.autoenablesItems = false
        let author = NSMenuItem(title: contextHandle, action: nil, keyEquivalent: "")
        author.state = .on
        author.isEnabled = false
        menu.addItem(author)
        menu.addItem(.sectionHeader(title: "Others in This Conversation"))
        for p in others {
            let m = NSMenuItem(title: p.name.isEmpty || p.name == p.handle ? "@" + p.handle : p.name + "  @" + p.handle, action: #selector(recipientPicked(_:)), keyEquivalent: "")
            m.target = self
            m.representedObject = [p.handle.lowercased()]
            m.state = leaveOut.contains(p.handle.lowercased()) ? .off : .on
            menu.addItem(m)
        }
        if others.count > 1 {
            menu.addItem(.separator())
            let all = NSMenuItem(title: leaveOut.isEmpty ? "Only \(contextHandle)" : "Everyone", action: #selector(recipientPicked(_:)), keyEquivalent: "")
            all.target = self
            all.representedObject = [String]()
            menu.addItem(all)
        }
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: recipientsPill.isFlipped ? recipientsPill.bounds.height + 4 : -4), in: recipientsPill)
    }

    @objc private func recipientPicked(_ sender: NSMenuItem) {
        guard isOpen, !busy, let who = sender.representedObject as? [String] else { return }
        if let h = who.first {
            if leaveOut.contains(h) { leaveOut.remove(h) } else { leaveOut.insert(h) }
        } else {
            leaveOut = leaveOut.isEmpty ? Set(others.map { $0.handle.lowercased() }) : []
        }
        showRecipients()
        sync()
    }

    /// A Community takes the place of who can reply: its members do.
    private func showCommunity() {
        communityPill.isHidden = community.isEmpty
        communityPill.title = community
        replyPill.isHidden = !community.isEmpty
        fitSoon()
    }

    /// The person's Communities, from X Pro's own composer, as a menu.
    @objc private func communityPressed() {
        guard isOpen, !busy, !askingCommunities, let deck else { return }
        let key = self.key
        askingCommunities = true
        statusLabel.stringValue = "Asking X Pro for your Communities…"
        statusLabel.textColor = SweeterColor.secondary
        statusRow.isHidden = false
        spinner.startAnimation(nil)
        fitSoon()
        deck.composeOp("communities", [:]) { [weak self] reply in
            guard let self else { return }
            self.askingCommunities = false
            guard self.isOpen, self.key == key, !self.busy else { return }
            self.spinner.stopAnimation(nil)
            self.statusLabel.stringValue = ""
            self.statusRow.isHidden = true
            self.fitSoon()
            let o = (reply as? String)?.data(using: .utf8).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
            let names = (o?["names"] as? [String]) ?? []
            if names.isEmpty, self.community.isEmpty {
                return self.say(o?["failed"] as? Bool == false ? "X Pro lists no Communities you can post to." : "X Pro didn’t show your Communities. Try again.")
            }
            let menu = NSMenu()
            for name in [""] + names {
                let m = NSMenuItem(title: name.isEmpty ? "Everyone" : name, action: #selector(self.communityPicked(_:)), keyEquivalent: "")
                m.target = self
                m.representedObject = name
                m.state = name == self.community ? .on : .off
                menu.addItem(m)
                if name.isEmpty { menu.addItem(.sectionHeader(title: "My Communities")) }
            }
            let from: NSView = self.communityPill.isHidden ? self.replyPill : self.communityPill
            menu.popUp(positioning: nil, at: NSPoint(x: 0, y: from.isFlipped ? from.bounds.height + 4 : -4), in: from)
        }
    }

    @objc private func communityPicked(_ sender: NSMenuItem) {
        guard isOpen, !busy, let name = sender.representedObject as? String else { return }
        // X Pro schedules nothing for a Community.
        let had = !name.isEmpty && when != nil
        community = name
        if had {
            when = nil
            showWhen()
        }
        showCommunity()
        if had { say("X doesn’t schedule posts to a Community, so the time was removed.") } else { sync() }
    }

    // MARK: Crop, trim, and captions

    /// The photo's new version takes its place, wherever its post is by now.
    private func replace(_ m: ComposeMedia, with new: ComposeMedia) {
        stash()
        guard let post = thread.first(where: { $0.media.contains { $0 === m } }), let i = post.media.firstIndex(where: { $0 === m }) else { return }
        new.alt = m.alt
        post.media[i] = new
        media = thread[at].media
        rebuildRows()
        mediaChanged()
    }

    private func crop(_ m: ComposeMedia) {
        guard isOpen, !busy, !uploading, !adding, !changing, mediaSheet == nil, let window else { return }
        // Cropped before: from what it was cut from, with the frame where it
        // was. A fitted photo, or a piece of a split one, is cropped as shown.
        let source = m.crop != nil ? m.from ?? m : m
        let src = source.byteSource, key = self.key
        guard let data = try? ComposeMedia.readBytes(data: src.data, url: src.url), let image = Self.upright(data) else { return say("Sweeter couldn’t open this photo.") }
        let sheet = ComposeCropSheet(image: image, part: m.crop) { [weak self] part in
            guard let self else { return }
            self.mediaSheet = nil
            guard self.isOpen, self.key == key, !self.busy else { return }
            guard let part else { return }
            // The whole photo is no crop: an earlier one is undone.
            if part.width > 0.995, part.height > 0.995 {
                if m.crop != nil { self.undoChange(m) }
                return
            }
            self.changing = true
            let png = source.type == "image/png", webp = source.type == "image/webp"
            Task { [weak self] in
                let made = await Task.detached(priority: .userInitiated) { ComposePicture.cropped(data, png: png, webp: webp, part: part) }.value
                guard let self else { return }
                let ok = made != nil && self.isOpen && self.key == key
                if let made, ok { self.replace(m, with: ComposeMedia(made: made, from: source, tag: "crop", crop: part)) }
                self.changed(ok || self.key != key, "Sweeter couldn’t crop this photo.")
            }
        }
        mediaSheet = sheet
        if let w = sheet.window { window.beginSheet(w) }
    }

    private static func upright(_ data: Data) -> NSImage? {
        guard let s = CGImageSourceCreateWithData(data as CFData, nil),
              let cg = CGImageSourceCreateThumbnailAtIndex(s, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 1600] as CFDictionary) else { return nil }
        return NSImage(cgImage: cg, size: NSSize(width: cg.width, height: cg.height))
    }

    private func trim(_ m: ComposeMedia) {
        guard isOpen, !busy, !uploading, !adding, !changing, mediaSheet == nil, let window else { return }
        let source = m.from ?? m, key = self.key
        guard let url = source.file else { return }
        changing = true
        let sheet = ComposeTrimSheet(url: url, at: m.cut) { [weak self] result in
            guard let self else { return }
            self.mediaSheet = nil
            var ok = true
            switch result {
            case .success(let made):
                if let made, self.isOpen, self.key == key, let new = ComposeMedia(trimmed: made.url, from: source, cut: made.range) {
                    new.captions = m.captions
                    self.replace(m, with: new)
                }
            case .failure:
                ok = false
            }
            self.changed(ok || self.key != key, "Sweeter couldn’t trim this video.")
        }
        mediaSheet = sheet
        if let w = sheet.window { window.beginSheet(w) }
        sheet.begin()
    }

    /// A crop or a trim is over: what waited for it goes on (as after Fit),
    /// or, when it failed, is let go.
    private func changed(_ ok: Bool, _ problem: String) {
        changing = false
        let after = afterChange
        afterChange = []
        if !ok {
            letGo()
            say(problem + (after.contains { $0.sends } ? " Nothing was sent." : ""))
        }
        for next in after where ok || !next.sends {
            if uploading { afterBytes.append(next.then) } else { next.then() }
        }
    }

    /// Captions: an .srt file to pick, or, when there is one, to change or remove.
    private func captions(_ m: ComposeMedia, _ tile: ComposeMediaTile, from anchor: NSView) {
        guard isOpen, !busy, !uploading else { return }
        guard m.captions != nil else { return chooseCaptions(m, tile) }
        let menu = NSMenu()
        captionsFor = (m, tile)
        for (title, action) in [("Choose Another File…", #selector(captionsAgain)), ("Remove Captions", #selector(captionsRemoved))] {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: "")
            i.target = self
            menu.addItem(i)
        }
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: anchor.isFlipped ? anchor.bounds.height + 4 : -4), in: anchor)
    }

    @objc private func captionsAgain() {
        if let (m, tile) = captionsFor { chooseCaptions(m, tile) }
    }

    @objc private func captionsRemoved() {
        guard let (m, tile) = captionsFor, !busy else { return }
        m.captions = nil
        tile.refresh()
        sync()
    }

    private func chooseCaptions(_ m: ComposeMedia, _ tile: ComposeMediaTile) {
        guard let window else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [ComposeCaptions.type]
        panel.message = "Captions for this video, as an .srt file."
        panel.beginSheetModal(for: window) { [weak self, weak tile] response in
            guard response == .OK, let self, self.isOpen, !self.busy, let url = panel.url else { return }
            guard let data = ComposeCaptions.read(url) else { return self.say("“\(url.lastPathComponent)” doesn’t read as captions. X takes .srt files.") }
            m.captions = (url.lastPathComponent, data)
            tile?.refresh()
            self.sync()
        }
    }

    @objc private func morePressed() {
        guard !busy else { return }
        moreMenu.popUp(positioning: nil, at: NSPoint(x: 0, y: moreButton.isFlipped ? -4 : moreButton.bounds.height + 4), in: moreButton)
    }

    @objc private func draftsPressed() {
        guard !busy else { return }
        draftsMenu.popUp(positioning: nil, at: NSPoint(x: 0, y: draftsPill.isFlipped ? draftsPill.bounds.height + 4 : -4), in: draftsPill)
    }

    // MARK: Drafts

    private var draftsShown: [ComposeState.DraftRef]?

    /// The Drafts menu: Save Draft, then each saved one (⌥ turns it into
    /// Delete), and the count on the pill.
    private func showDrafts(_ list: [ComposeState.DraftRef]) {
        guard list != draftsShown else { return }
        draftsShown = list
        // Prune media buffers belonging to deleted/expired drafts.
        var keep = Set(list.map(\.key))
        keep.insert(key)
        for k in mediaByKey.keys where !keep.contains(k) { mediaByKey[k] = nil }
        let menu = NSMenu()
        let save = NSMenuItem(title: "Save Draft", action: #selector(saveDraftPicked), keyEquivalent: "s")
        save.target = self
        menu.addItem(save)
        menu.addItem(.separator())
        if list.isEmpty {
            let none = NSMenuItem(title: "No Saved Drafts", action: nil, keyEquivalent: "")
            none.isEnabled = false
            menu.addItem(none)
        }
        for d in list {
            let open = NSMenuItem(title: d.title, action: #selector(openDraftPicked(_:)), keyEquivalent: "")
            open.target = self
            open.representedObject = d.key
            // A pair with its ⌥ alternate: the same (empty) key, masks differing only by ⌥.
            open.keyEquivalentModifierMask = []
            if #available(macOS 14.4, *) { open.subtitle = d.info } else { open.toolTip = d.info }
            menu.addItem(open)
            let del = NSMenuItem(title: "Delete “" + d.title + "”", action: #selector(deleteDraftPicked(_:)), keyEquivalent: "")
            del.target = self
            del.representedObject = d.key
            del.isAlternate = true
            del.keyEquivalentModifierMask = [.option]
            menu.addItem(del)
        }
        if !list.isEmpty {
            menu.addItem(.separator())
            let hint = NSMenuItem(title: "Hold ⌥ to delete a draft.", action: nil, keyEquivalent: "")
            hint.isEnabled = false
            menu.addItem(hint)
        }
        draftsMenu = menu
        draftsPill.title = list.isEmpty ? "Drafts" : "Drafts \(list.count)"
        draftsPill.toolTip = list.isEmpty ? "Your saved drafts" : list.count == 1 ? "1 saved draft" : "\(list.count) saved drafts"
    }

    @objc private func saveDraftPicked() {
        saveNow()
    }

    @objc private func openDraftPicked(_ sender: NSMenuItem) {
        guard isOpen, !busy, let key = sender.representedObject as? String else { return }
        var d = draft()
        d["target"] = key
        send("openDraft", d)
    }

    @objc private func deleteDraftPicked(_ sender: NSMenuItem) {
        guard isOpen, let key = sender.representedObject as? String else { return }
        mediaByKey[key] = nil
        var d = draft()
        d["target"] = key
        send("deleteDraft", d)
    }

    /// The page cuts the post at sentence ends and sends the thread back.
    @objc private func splitPressed() {
        guard !busy, !uploading, !held else { return }
        syncTimer?.invalidate()
        syncTimer = nil
        stash()
        send("split", draft())
    }

    @objc private func xpro(_ sender: NSMenuItem) {
        guard !busy, let tool = sender.representedObject as? String else { return }
        if waits(sends: true, { [weak self] in self?.xpro(sender) }) { return }
        var d = draft()
        d["tool"] = tool
        withMedia("xpro", d)
    }
}
