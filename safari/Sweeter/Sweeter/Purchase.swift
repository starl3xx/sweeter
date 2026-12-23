//
//  Purchase.swift
//  Sweeter
//
//  Buying Sweeter: Stripe Checkout in the browser (Apple Pay doesn't work in
//  an app's own web view), then the license key, which only this Mac can
//  fetch. Nothing here runs while Sweeter is free (Licensing.enforced is
//  false): its menu items aren't shown.
//
//  No accounts. The Mac makes a secret (the nonce) and gives the server
//  only its SHA-256 (the claim), which rides through Checkout as the
//  session's client_reference_id. When Stripe reports the payment, the
//  server signs a key and files it under the claim; the Mac asks for it
//  with the nonce, which nobody else has (license/worker.js).
//

import AppKit
import CryptoKit

@MainActor
final class Purchase {
    static let shared = Purchase()

    /// The checkout open in the browser, while its key is awaited.
    private var checkout: URL?
    private var polling: Task<Void, Never>?
    /// Asking the store for a checkout: a second Unlock waits, so two
    /// sessions (two charges) can't open for one purchase.
    private var starting = false
    /// No cookies, no cache: the store sees a new visitor each time.
    private let session = URLSession(configuration: .ephemeral)

    // MARK: - Buy

    func start() {
        // Unlock again goes back to the same checkout, never a second one.
        if let url = checkout {
            NSWorkspace.shared.open(url)
            return
        }
        guard !starting else { return }
        starting = true
        // A checkout from an earlier launch may still be paid for: keep its
        // nonce, so its key can still be claimed.
        let nonce = Licensing.Keychain.get(Licensing.Keychain.pending) ?? Self.newNonce()
        Licensing.Keychain.set(Licensing.Keychain.pending, nonce)
        Task {
            defer { starting = false }
            do {
                switch try await askForCheckout(claim: Self.claim(nonce)) {
                case .open(let url):
                    checkout = url
                    NSWorkspace.shared.open(url)
                case .paid:
                    break
                case .processing:
                    alert("Your payment is still being confirmed", "Your bank hasn’t finished it yet. Sweeter unlocks on its own once it does.")
                }
                poll(nonce, until: Date().addingTimeInterval(30 * 60))
            } catch {
                Log.write("checkout failed: \(error.localizedDescription)")
                alert("Sweeter couldn’t reach its store", "Check your connection and try again.")
            }
        }
    }

    /// At launch, and when Sweeter comes forward: a checkout paid for after
    /// Sweeter quit, or after it stopped asking, gets its key.
    func resume() {
        guard Licensing.enforced, polling == nil, let nonce = Licensing.Keychain.get(Licensing.Keychain.pending) else { return }
        switch Licensing.entitlement() {
        case .licensed, .early: return
        default: break
        }
        poll(nonce, until: Date().addingTimeInterval(5))
    }

    /// What the store says about this Mac's purchase.
    private enum Answer {
        /// A checkout to pay in: the one opened before, if it's still open.
        case open(URL)
        /// Paid already: the key is waiting.
        case paid
        case processing
    }

    private func askForCheckout(claim: String) async throws -> Answer {
        var req = URLRequest(url: Licensing.server.appendingPathComponent("checkout"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: ["claim": claim])
        let (data, response) = try await session.data(for: req)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let o = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { throw URLError(.badServerResponse) }
        if o["paid"] as? Bool == true { return .paid }
        if o["processing"] as? Bool == true { return .processing }
        guard let s = o["url"] as? String, let url = URL(string: s), Self.isCheckout(url) else { throw URLError(.badServerResponse) }
        return .open(url)
    }

    /// Stripe's own pages (Link is Stripe's, and the seller there).
    static func isCheckout(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
        return ["stripe.com", "link.com"].contains { host == $0 || host.hasSuffix("." + $0) }
    }

    private func poll(_ nonce: String, until: Date) {
        polling?.cancel()
        polling = Task { [weak self] in
            while !Task.isCancelled, Date() < until {
                if let key = await self?.claim(nonce), !Task.isCancelled {
                    self?.received(key)
                    return
                }
                try? await Task.sleep(nanoseconds: 3_000_000_000)
            }
            // Replaced by a newer wait: that one owns these now.
            guard !Task.isCancelled else { return }
            self?.polling = nil
            self?.checkout = nil
        }
    }

    private func claim(_ nonce: String) async -> String? {
        var c = URLComponents(url: Licensing.server.appendingPathComponent("claim"), resolvingAgainstBaseURL: false)
        c?.queryItems = [URLQueryItem(name: "nonce", value: nonce)]
        guard let url = c?.url, let (data, response) = try? await session.data(from: url),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return nil }
        return o["key"] as? String
    }

    private func received(_ key: String) {
        polling = nil
        checkout = nil
        guard Licensing.activate(key) != nil else {
            Log.write("claimed key did not verify")
            return
        }
        Licensing.Keychain.remove(Licensing.Keychain.pending)
        // The buyer is in the browser: the thanks, and the key, come forward.
        if #available(macOS 14, *) { NSApp.activate() } else { NSApp.activate(ignoringOtherApps: true) }
        showKey(key, title: "Thank you! Sweeter is unlocked.",
                text: "This is your license key. It’s saved on this Mac; keep a copy to unlock Sweeter on your other Macs.")
    }

    // MARK: - A key from elsewhere

    private var presentingKeySheet = false

    private func preferredHost() -> NSWindow? {
        if let key = NSApp.keyWindow, key.isVisible { return key }
        if let deck = Accounts.front?.view.window, deck.isVisible { return deck }
        return nil
    }

    private func sheetHost() -> NSWindow? {
        guard let host = preferredHost(), host.attachedSheet == nil else { return nil }
        return host
    }

    func enterKey() {
        guard !presentingKeySheet else {
            preferredHost()?.makeKeyAndOrderFront(nil)
            return
        }
        let host = preferredHost()
        if let host, host.attachedSheet != nil {
            host.makeKeyAndOrderFront(nil)
            return
        }
        presentingKeySheet = true
        let a = NSAlert()
        a.messageText = "Enter License Key"
        a.informativeText = "Paste the key you got when you bought Sweeter."
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.placeholderString = "SWEETER-…"
        a.accessoryView = field
        a.addButton(withTitle: "Unlock")
        a.addButton(withTitle: "Cancel")
        a.window.initialFirstResponder = field
        let handle: (NSApplication.ModalResponse) -> Void = { [weak self] response in
            self?.presentingKeySheet = false
            guard response == .alertFirstButtonReturn else { return }
            if Licensing.activate(field.stringValue) == nil {
                DispatchQueue.main.async {
                    self?.alert("That key doesn’t unlock this version of Sweeter", "Check that it was pasted whole, from SWEETER- to the end.")
                }
            }
        }
        if let host {
            a.beginSheetModal(for: host, completionHandler: handle)
        } else {
            handle(a.runModal())
        }
    }

    // MARK: - Helpers

    private func showKey(_ key: String, title: String, text: String) {
        let a = NSAlert()
        a.messageText = title
        a.informativeText = text
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.stringValue = key
        field.isEditable = false
        field.isSelectable = true
        a.accessoryView = field
        a.addButton(withTitle: "Copy Key")
        a.addButton(withTitle: "Done")
        let handle: (NSApplication.ModalResponse) -> Void = { response in
            if response == .alertFirstButtonReturn {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(key, forType: .string)
            }
        }
        if let host = sheetHost() {
            a.beginSheetModal(for: host, completionHandler: handle)
        } else {
            handle(a.runModal())
        }
    }

    private func alert(_ title: String, _ text: String) {
        let a = NSAlert()
        a.messageText = title
        a.informativeText = text
        if let host = sheetHost() {
            a.beginSheetModal(for: host)
        } else {
            a.runModal()
        }
    }

    static func newNonce() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    /// What the server files the key under: SHA-256 of the nonce, in hex.
    static func claim(_ nonce: String) -> String {
        SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}
