//
//  ReleaseNotes.swift
//  Sweeter
//
//  About ▸ Release Notes: what changed in every version, newest first. The
//  text is RELEASE-NOTES.md, a resource of the app, so the window opens at
//  once, works offline, and asks no server for anything. A newer version's
//  notes are in the update window (Updater.swift).
//

import Cocoa

final class ReleaseNotesWindowController: NSWindowController, NSTextViewDelegate {
    static let shared = ReleaseNotesWindowController()
    private let scroll = NSTextView.scrollableTextView()

    private init() {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 560, height: 640), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        window.contentView = scroll
        window.title = "Release Notes"
        // One window, reused: closing hides it.
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 400, height: 300)
        // Wider than this, the lines get too long to read.
        window.maxSize = NSSize(width: 760, height: CGFloat.greatestFiniteMagnitude)
        super.init(window: window)
        guard let text = scroll.documentView as? NSTextView else { return }
        ReleaseNotes.fill(text)
        text.delegate = self
    }

    required init?(coder: NSCoder) { nil }

    func show() {
        if let window, !window.isVisible {
            // From the newest version, in the middle of the screen the About
            // window is on.
            scroll.documentView?.scroll(.zero)
            if let area = (NSApp.keyWindow?.screen ?? NSScreen.main)?.visibleFrame {
                let size = window.frame.size
                window.setFrameOrigin(NSPoint(x: (area.midX - size.width / 2).rounded(), y: (area.midY - size.height / 2).rounded()))
            }
        }
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
    }

    /// In the browser chosen in Settings, as every other link.
    func textView(_ textView: NSTextView, clickedOnLink link: Any, at charIndex: Int) -> Bool {
        guard let url = link as? URL else { return false }
        LinkOpener.open(url)
        return true
    }
}

/// RELEASE-NOTES.md as styled text. The file uses little of Markdown: "## "
/// starts a version, "### " a heading in it, "- " a list item, and every
/// other line is a paragraph; bold, italic, code and links inside them.
enum ReleaseNotes {
    static let page = "https://github.com/starl3xx/sweeter/releases"

    static func fill(_ text: NSTextView) {
        text.isEditable = false
        text.textContainerInset = NSSize(width: 27, height: 24)
        text.linkTextAttributes = [.foregroundColor: NSColor.linkColor, .cursor: NSCursor.pointingHand]
        text.setAccessibilityLabel("Release Notes")
        let file = Bundle.main.url(forResource: "RELEASE-NOTES", withExtension: "md").flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        text.textStorage?.setAttributedString(styled(file ?? "The release notes are at [GitHub](\(page))."))
    }

    static func styled(_ markdown: String) -> NSAttributedString {
        let out = NSMutableAttributedString()
        var lines = markdown.components(separatedBy: "\n")
        // What comes before the first version is about the file, for GitHub.
        if let first = lines.firstIndex(where: { $0.hasPrefix("## ") }) { lines.removeFirst(first) }
        for line in lines where !line.trimmingCharacters(in: .whitespaces).isEmpty {
            let piece: NSAttributedString
            if line.hasPrefix("## ") {
                piece = version(String(line.dropFirst(3)), first: out.length == 0)
            } else if line.hasPrefix("### ") {
                piece = inline(String(line.dropFirst(4)), font: .systemFont(ofSize: 15, weight: .semibold), paragraph: paragraph(before: 10, after: 6))
            } else if line.hasPrefix("- ") {
                let style = paragraph(before: 0, after: 5)
                style.headIndent = 16
                style.tabStops = [NSTextTab(textAlignment: .left, location: 16)]
                piece = inline("•\t" + line.dropFirst(2), font: body, paragraph: style)
            } else {
                piece = inline(line, font: body, paragraph: paragraph(before: 0, after: 9))
            }
            if out.length > 0 { out.append(NSAttributedString(string: "\n")) }
            out.append(piece)
        }
        return out
    }

    private static let body = NSFont.systemFont(ofSize: 13)

    private static func paragraph(before: CGFloat, after: CGFloat) -> NSMutableParagraphStyle {
        let p = NSMutableParagraphStyle()
        p.lineSpacing = 3
        p.paragraphSpacingBefore = before
        p.paragraphSpacing = after
        return p
    }

    /// "0.27.0 (2026-12-22)": the version large, and its date beside it as
    /// the Mac writes dates.
    private static func version(_ line: String, first: Bool) -> NSAttributedString {
        let parts = line.split(separator: " ", maxSplits: 1).map(String.init)
        let style = paragraph(before: first ? 0 : 30, after: 6)
        let rounded = NSFont.systemFont(ofSize: 24, weight: .semibold)
        let title = NSFont(descriptor: rounded.fontDescriptor.withDesign(.rounded) ?? rounded.fontDescriptor, size: 24) ?? rounded
        let out = NSMutableAttributedString(string: parts.first ?? line, attributes: [.font: title, .foregroundColor: NSColor.labelColor, .paragraphStyle: style])
        if parts.count > 1 {
            let day = parts[1].trimmingCharacters(in: CharacterSet(charactersIn: "()"))
            let read = DateFormatter()
            read.locale = Locale(identifier: "en_US_POSIX")
            read.dateFormat = "yyyy-MM-dd"
            let shown = read.date(from: day)?.formatted(date: .long, time: .omitted) ?? day
            out.append(NSAttributedString(string: "   " + shown, attributes: [.font: body, .foregroundColor: NSColor.secondaryLabelColor, .paragraphStyle: style]))
        }
        return out
    }

    private static func inline(_ source: String, font: NSFont, paragraph: NSParagraphStyle) -> NSAttributedString {
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        let parsed = (try? AttributedString(markdown: source, options: options)) ?? AttributedString(source)
        let out = NSMutableAttributedString()
        for run in parsed.runs {
            var used = font
            let intent = run.inlinePresentationIntent ?? []
            if intent.contains(.code) { used = .monospacedSystemFont(ofSize: font.pointSize - 1, weight: .regular) }
            if intent.contains(.stronglyEmphasized) { used = .systemFont(ofSize: font.pointSize, weight: .semibold) }
            if intent.contains(.emphasized) { used = NSFontManager.shared.convert(used, toHaveTrait: .italicFontMask) }
            var look: [NSAttributedString.Key: Any] = [.font: used, .foregroundColor: NSColor.labelColor, .paragraphStyle: paragraph]
            if let link = run.link { look[.link] = link }
            out.append(NSAttributedString(string: String(parsed[run.range].characters), attributes: look))
        }
        return out
    }
}
