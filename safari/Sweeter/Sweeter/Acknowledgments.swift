//
//  Acknowledgments.swift
//  Sweeter
//
//  About ▸ Acknowledgments: the work of others in Sweeter, a card for each:
//  what it does here, who made it, its page, and its license, which it asks
//  to go with every copy. The text is THIRD-PARTY-NOTICES.txt, a resource
//  of the app.
//

import Cocoa
import SwiftUI

final class AcknowledgmentsWindowController: NSWindowController {
    static let shared = AcknowledgmentsWindowController()

    private init() {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 520, height: 628), styleMask: [.titled, .closable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        let host = NSHostingView(rootView: AcknowledgmentsView(notices: Notice.all))
        // The window has its own size; the cards scroll in it.
        host.sizingOptions = []
        window.contentView = host
        window.title = "Acknowledgments"
        // The glow goes up behind the title.
        window.titlebarAppearsTransparent = true
        // One window, reused: closing hides it.
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.tabbingMode = .disallowed
        window.minSize = NSSize(width: 420, height: 320)
        // Wider than this, the lines get too long to read.
        window.maxSize = NSSize(width: 720, height: CGFloat.greatestFiniteMagnitude)
        super.init(window: window)
    }

    required init?(coder: NSCoder) { nil }

    func show() {
        window?.centerWithKeyWindow()
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
    }
}

extension NSWindow {
    /// Before it shows: the middle of the screen the key window (About) is on.
    func centerWithKeyWindow() {
        guard !isVisible, let area = (NSApp.keyWindow?.screen ?? NSScreen.main)?.visibleFrame else { return }
        setFrameOrigin(NSPoint(x: (area.midX - frame.width / 2).rounded(), y: (area.midY - frame.height / 2).rounded()))
    }
}

/// One entry of THIRD-PARTY-NOTICES.txt: three lines between two rules
/// ("Name (address)", what it does in Sweeter, who made it and the license's
/// name), then the license itself.
struct Notice: Identifiable {
    let name: String
    let url: URL
    let use: String
    let credit: String
    let license: AttributedString
    var id: String { name }

    static let all: [Notice] = {
        let file = Bundle.main.url(forResource: "THIRD-PARTY-NOTICES", withExtension: "txt").flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        return read(file ?? "")
    }()

    static func read(_ text: String) -> [Notice] {
        // The file's rule is 72 wide; Sparkle's license has shorter ones.
        let parts = text.components(separatedBy: "\n" + String(repeating: "=", count: 72) + "\n")
        return stride(from: 1, to: parts.count - 1, by: 2).compactMap { i in
            let head = parts[i].components(separatedBy: "\n")
            guard head.count == 3, let open = head[0].range(of: " (", options: .backwards), head[0].hasSuffix(")"),
                  let url = URL(string: String(head[0][open.upperBound...].dropLast())) else { return nil }
            return Notice(name: String(head[0][..<open.lowerBound]), url: url, use: head[1], credit: head[2], license: flowed(parts[i + 1]))
        }
    }

    /// The license's lines, cut at 80 characters in the file, as paragraphs
    /// that fit the window. Every word stays; only rules ("====", "--") go,
    /// and the line after one, which names the part it is about, is bold.
    static func flowed(_ text: String) -> AttributedString {
        var out: [(line: String, bold: Bool, gap: Bool)] = []
        var gap = false, rule = false, join = false
        for raw in text.components(separatedBy: "\n") {
            let line = raw.trimmingCharacters(in: .whitespaces)
            if line.isEmpty { gap = true; join = false; continue }
            if line.allSatisfy({ $0 == "=" || $0 == "-" }) { gap = true; rule = true; join = false; continue }
            let copyright = line.range(of: #"^(Copyright (\(c\)|©|\d)|All rights reserved)"#, options: .regularExpression) != nil
            let starts = copyright || line.range(of: #"^\d+\. "#, options: .regularExpression) != nil
            if join, !starts, let last = out.indices.last {
                out[last].line += " " + line
            } else {
                out.append((line, rule, gap && !out.isEmpty))
            }
            // A copyright line is whole; what follows it is not its end.
            join = !copyright
            gap = false
            rule = false
        }
        var all = AttributedString()
        for (i, p) in out.enumerated() {
            if i > 0 { all += AttributedString(p.gap ? "\n\n" : "\n") }
            var piece = AttributedString(p.line)
            if p.bold { piece.font = .system(size: 11, weight: .semibold) }
            all += piece
        }
        return all
    }
}

struct AcknowledgmentsView: View {
    let notices: [Notice]
    /// The licenses shown, by name.
    @State var open: Set<String> = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Thank you")
                        .font(.system(size: 24, weight: .semibold, design: .rounded))
                        .accessibilityAddTraits(.isHeader)
                    Text("Sweeter includes the work of these people and projects.")
                        .foregroundStyle(.secondary)
                }
                .padding(.leading, 4)
                .padding(.bottom, 8)
                ForEach(notices) { notice in
                    NoticeCard(notice: notice, open: Binding(
                        get: { open.contains(notice.id) },
                        set: { if $0 { open.insert(notice.id) } else { open.remove(notice.id) } }
                    ))
                }
                Link("Sweeter’s own license", destination: URL(string: "https://github.com/starl3xx/sweeter/blob/main/LICENSE.md")!)
                    .font(.footnote)
                    .padding(.leading, 4)
                    .padding(.top, 4)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 24)
            .padding(.top, 14)
            .padding(.bottom, 24)
        }
        // Off the title bar by a point, or the cards would scroll up under
        // the title; the glow alone goes there.
        .clipped()
        .padding(.top, 1)
        .background(alignment: .top) {
            // As tall as the About window, however tall this one is.
            IconGlow()
                .frame(height: 440)
                .frame(maxHeight: .infinity, alignment: .top)
                .ignoresSafeArea()
        }
        // In the browser chosen in Settings, as every other link.
        .environment(\.openURL, OpenURLAction { url in
            LinkOpener.open(url)
            return .handled
        })
    }
}

struct NoticeCard: View {
    let notice: Notice
    @Binding var open: Bool
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var still

    /// What each one does here, drawn. A new one gets the box until it has
    /// a symbol of its own.
    private static let symbols = [
        "Sparkle 2": "arrow.triangle.2.circlepath",
        "TelemetryDeck Swift SDK": "chart.bar.fill",
        "Post Preview for X": "photo.on.rectangle.angled",
        "Unicode emoji data and CLDR": "face.smiling",
    ]

    var body: some View {
        let accent = IconColors.text(scheme)
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: Self.symbols[notice.name] ?? "shippingbox.fill")
                    .font(.system(size: 16, weight: .medium))
                    .foregroundStyle(accent)
                    .frame(width: 36, height: 36)
                    .background(IconColors.pink.opacity(scheme == .dark ? 0.20 : 0.12), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(notice.name)
                        .font(.system(size: 14, weight: .semibold))
                        .accessibilityAddTraits(.isHeader)
                    Text(notice.use)
                    Text(notice.credit)
                        .font(.callout)
                        .foregroundStyle(.secondary)
                    HStack(spacing: 16) {
                        Button {
                            withAnimation(still ? nil : .easeOut(duration: 0.18)) { open.toggle() }
                        } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 9, weight: .bold))
                                    .rotationEffect(.degrees(open ? 90 : 0))
                                Text("License")
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(accent)
                        .accessibilityLabel("License of \(notice.name)")
                        .accessibilityValue(open ? "Shown" : "Hidden")
                        Link(destination: notice.url) { Text(Self.site(notice.url)) }
                            .foregroundStyle(accent)
                            .help(notice.url.absoluteString)
                            .accessibilityLabel("\(notice.name) on the web")
                    }
                    .font(.callout.weight(.medium))
                    .padding(.top, 6)
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            if open {
                Divider().padding(.vertical, 12)
                Text(notice.license)
                    .font(.system(size: 11))
                    .lineSpacing(2)
                    .foregroundStyle(.secondary)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
                    .transition(.opacity)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .textBackgroundColor).opacity(scheme == .dark ? 0.45 : 0.75), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color(nsColor: .separatorColor)))
    }

    static func site(_ url: URL) -> String {
        let host = url.host ?? ""
        return host == "github.com" ? "GitHub" : host.replacingOccurrences(of: "www.", with: "")
    }
}
