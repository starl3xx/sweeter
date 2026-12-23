//
//  Accounts.swift
//  Sweeter
//
//  A second X account, in a window of its own. Each account has its own
//  web data (so its own X sign-in), its own settings file, its own compose
//  window and its own alerts. What one account's page asks for is done for
//  that account: only the menus, the hotkeys and Shortcuts follow the
//  window in front.
//

import AppIntents
import Cocoa
import WebKit

/// One X account's place on this Mac. The first is Sweeter's own from the
/// start: WebKit's default web data and the settings file where it always
/// was. The second has an id, which names its web data and its folder.
@MainActor
final class Account {
    static let first = Account(id: "", storage: .shared, dataStore: .default())

    /// "" for the first account.
    let id: String
    let storage: NativeStorage
    let dataStore: WKWebsiteDataStore
    var isFirst: Bool { id.isEmpty }
    /// A name for a window's saved frame, apart from the other account's.
    func frameName(_ name: String) -> String { isFirst ? name : name + "Second" }

    /// Who is signed in, as X Pro's page last said (kept, so the menus name
    /// the account before its page has loaded); "" when nobody is yet.
    var handle: String {
        didSet { if handle != oldValue { UserDefaults.standard.set(handle, forKey: handleKey) } }
    }
    private var handleKey: String { isFirst ? "SweeterFirstHandle" : "SweeterSecondHandle" }
    /// The profile picture X Pro's page showed, for the other account's
    /// sidebar; X's image host only.
    var avatar: String {
        didSet { if avatar != oldValue { UserDefaults.standard.set(avatar, forKey: avatarKey) } }
    }
    private var avatarKey: String { isFirst ? "SweeterFirstAvatar" : "SweeterSecondAvatar" }
    var name: String { handle.isEmpty ? (isFirst ? "First Account" : "Second Account") : "@" + handle }

    private init(id: String, storage: NativeStorage, dataStore: WKWebsiteDataStore) {
        self.id = id
        self.storage = storage
        self.dataStore = dataStore
        handle = UserDefaults.standard.string(forKey: id.isEmpty ? "SweeterFirstHandle" : "SweeterSecondHandle") ?? ""
        avatar = UserDefaults.standard.string(forKey: id.isEmpty ? "SweeterFirstAvatar" : "SweeterSecondAvatar") ?? ""
    }

    convenience init(second id: UUID) {
        self.init(id: id.uuidString, storage: NativeStorage(folder: Self.folder(id), app: .shared), dataStore: WKWebsiteDataStore(forIdentifier: id))
    }

    static func folder(_ id: UUID) -> URL {
        NativeStorage.folder.appendingPathComponent("Account-" + id.uuidString, isDirectory: true)
    }
}

@objc(SweeterDeckWindowRestoration)
@MainActor
final class DeckWindowRestoration: NSObject, NSWindowRestoration {
    static func restoreWindow(
        withIdentifier identifier: NSUserInterfaceItemIdentifier,
        state: NSCoder,
        completionHandler: @escaping (NSWindow?, Error?) -> Void
    ) {
        completionHandler(Accounts.restoreDeckWindow(identifier: identifier), nil)
    }
}

@MainActor
enum Accounts {
    private static let idKey = "SweeterSecondAccount"
    private static let removedKey = "SweeterRemovedAccounts"

    static let firstWindowID = NSUserInterfaceItemIdentifier("SweeterDeckFirst")
    static let secondWindowID = NSUserInterfaceItemIdentifier("SweeterDeckSecond")
    private static var restoredIDs: Set<NSUserInterfaceItemIdentifier> = []

    /// The first account's window, from the storyboard.
    private(set) static weak var first: ViewController?
    /// The second account's, while there is one.
    private(set) static var second: ViewController?
    private static var secondWindow: NSWindow?
    private static weak var last: ViewController?

    /// The account in front: the one whose window (its deck, composer, a
    /// pop-out, or its Settings) was used last.
    static var front: ViewController? { last ?? first }
    static var all: [ViewController] { [first, second].compactMap { $0 } }
    static func with(id: String) -> ViewController? { all.first { $0.account.id == id } }

    static func opened(_ vc: ViewController) {
        if vc.account.isFirst { first = vc }
    }

    // MARK: Launch

    static func start() {
        NotificationCenter.default.addObserver(forName: NSWindow.didBecomeKeyNotification, object: nil, queue: .main) { note in
            MainActor.assumeIsolated {
                guard let window = note.object as? NSWindow, let vc = owner(of: window), vc !== front else { return }
                last = vc
                SweeterShortcuts.updateAppShortcutParameters()
            }
        }
        for id in UserDefaults.standard.stringArray(forKey: removedKey) ?? [] { if let id = UUID(uuidString: id) { erase(id) } }
        // If AppKit restored the first deck while it was hidden (orderOut via ⌘W),
        // bring it back so launch never leaves the app with no visible window.
        if let firstWin = first?.view.window, !firstWin.isVisible, !firstWin.isMiniaturized {
            firstWin.makeKeyAndOrderFront(nil)
        }
        guard let id = UserDefaults.standard.string(forKey: idKey).flatMap(UUID.init(uuidString:)) else { return }
        let firstVisible = first?.view.window?.isVisible == true
        if second == nil {
            _ = open(id, restored: false, makeKey: !firstVisible)
            // Keep the first account in front on a fresh open, without pulling
            // a restored first window off its saved Space.
            if firstVisible, !restoredIDs.contains(firstWindowID) {
                first?.view.window?.makeKeyAndOrderFront(nil)
            }
        } else {
            if let win = secondWindow, !win.isVisible, !win.isMiniaturized {
                if firstVisible {
                    win.orderFront(nil)
                    if !restoredIDs.contains(firstWindowID) {
                        first?.view.window?.makeKeyAndOrderFront(nil)
                    }
                } else {
                    win.makeKeyAndOrderFront(nil)
                }
            }
            retitle()
        }
    }

    /// Hands AppKit an account deck window so macOS places it back into its
    /// previous Mission Control Space and fullscreen state on relaunch.
    static func restoreDeckWindow(identifier: NSUserInterfaceItemIdentifier) -> NSWindow? {
        if identifier == firstWindowID {
            let win = first?.view.window ?? NSApp.windows.first { $0.identifier == firstWindowID }
            guard let win else { return nil }
            let vc = first ?? (win.contentViewController as? ViewController)
            restoredIDs.insert(firstWindowID)
            vc?.configureDeckWindow(win, restored: true)
            return win
        }
        if identifier == secondWindowID {
            guard let id = UserDefaults.standard.string(forKey: idKey).flatMap(UUID.init(uuidString:)) else { return nil }
            restoredIDs.insert(secondWindowID)
            return open(id, restored: true)
        }
        return nil
    }

    /// Whose window it is: nil for About, an update's window, a panel.
    static func owner(of window: NSWindow) -> ViewController? {
        if let vc = all.first(where: { $0.owns(window) }) { return vc }
        return SettingsWindowController.made && window === SettingsWindowController.shared.window ? SettingsWindowController.shared.deck : nil
    }

    // MARK: Adding and removing

    @discardableResult
    private static func open(_ id: UUID, restored: Bool = false, makeKey: Bool = true) -> NSWindow {
        if let existing = secondWindow { return existing }
        let vc = ViewController(account: Account(second: id))
        let window = SweeterWindow(contentViewController: vc)
        window.isReleasedWhenClosed = false
        window.isRestorable = true
        window.identifier = secondWindowID
        window.restorationClass = DeckWindowRestoration.self
        second = vc
        secondWindow = window
        if !restored {
            // Its first time: beside the first account's window, not over it.
            if !window.setFrameUsingName(vc.account.frameName("SweeterMain")) {
                if let home = first?.view.window {
                    window.setFrame(home.frame.offsetBy(dx: 32, dy: -32), display: false)
                } else {
                    window.setContentSize(NSSize(width: 1440, height: 900))
                    window.center()
                }
                window.saveFrame(usingName: vc.account.frameName("SweeterMain"))
            }
        }
        vc.configureDeckWindow(window, restored: restored)
        if !restored {
            if makeKey {
                window.makeKeyAndOrderFront(nil)
            } else {
                window.orderFront(nil)
            }
        }
        retitle()
        return window
    }

    static func add() {
        if let second { return second.showWindow() }
        let alert = NSAlert()
        alert.messageText = "Open a second X account?"
        alert.informativeText = "It opens in a window of its own, where you sign in to X. Its sign-in, columns, filters, and drafts stay apart from the first account’s. Like the first, it needs X Pro."
        alert.addButton(withTitle: "Open")
        alert.addButton(withTitle: "Cancel")
        NSApp.activate()
        if alert.runModal() == .alertFirstButtonReturn { create() }
    }

    static func create() {
        guard second == nil else { return }
        let id = UUID()
        seed(Account.folder(id))
        UserDefaults.standard.set(id.uuidString, forKey: idKey)
        open(id)
        second?.showWindow()
    }

    /// The second account starts with the first one's look and reading
    /// settings, but nothing of its columns, filters, mutes or searches. It
    /// has seen the welcome, and tips and the star card stay with the first.
    static func seed(_ folder: URL) {
        let from = NativeStorage.shared.get(["settings"])["settings"] as? [String: Any] ?? [:]
        var settings = from.filter { key, value in key == "keyMap" || value is String || value is NSNumber }
        settings["group"] = nil
        settings["alertsMuted"] = nil
        settings["welcomed"] = 1
        settings["starClosed"] = 1
        settings["tips"] = false
        guard let data = try? JSONSerialization.data(withJSONObject: ["settings": settings]), let json = String(data: data, encoding: .utf8) else { return }
        NativeStorage(folder: folder).set(json: json, immediate: true)
    }

    static func remove() {
        guard let vc = second else { return }
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = vc.account.handle.isEmpty ? "Remove the second account from Sweeter?" : "Remove @\(vc.account.handle) from Sweeter?"
        alert.informativeText = "This signs it out in Sweeter and deletes its settings, filters, and unsent drafts from this Mac. Nothing changes on X."
        alert.addButton(withTitle: "Remove").hasDestructiveAction = true
        alert.addButton(withTitle: "Cancel").keyEquivalent = "\u{1b}"
        NSApp.activate()
        if alert.runModal() == .alertFirstButtonReturn { discard() }
    }

    static func discard() {
        guard let vc = second, let id = UUID(uuidString: vc.account.id) else { return }
        let store = vc.account.dataStore
        let main = vc.account.frameName("SweeterMain")
        // Written down first: whatever is left after a quit goes at launch.
        var removed = UserDefaults.standard.stringArray(forKey: removedKey) ?? []
        removed.append(id.uuidString)
        UserDefaults.standard.set(removed, forKey: removedKey)
        UserDefaults.standard.removeObject(forKey: idKey)
        UserDefaults.standard.removeObject(forKey: "SweeterSecondHandle")
        UserDefaults.standard.removeObject(forKey: "SweeterSecondAvatar")
        notes[vc.account.id] = nil
        told[vc.account.id] = nil
        if SettingsWindowController.made { SettingsWindowController.shared.forget(vc) }
        LiveVideoWindow.shared.close(for: vc.account)
        vc.shutDown()
        secondWindow?.isRestorable = false
        secondWindow?.setFrameAutosaveName("")
        secondWindow?.delegate = nil
        secondWindow?.close()
        secondWindow?.contentViewController = nil
        secondWindow = nil
        second = nil
        if last === vc { last = nil }
        hidden = []
        NSWindow.removeFrame(usingName: main)
        NotificationCenter.default.post(name: .sweeterCounts, object: nil, userInfo: ["account": vc.account.id])
        retitle()
        first?.showWindow()
        // The sign-in goes at once; the emptied store itself once WebKit
        // has let go of it.
        store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { erase(id) }
        }
    }

    /// Deletes a removed account's folder and web data. WebKit refuses while
    /// the data is in use: it stays on the list, for the next launch.
    private static func erase(_ id: UUID) {
        let folder = Account.folder(id)
        if FileManager.default.fileExists(atPath: folder.path) { try? FileManager.default.removeItem(at: folder) }
        WKWebsiteDataStore.remove(forIdentifier: id) { error in
            DispatchQueue.main.async {
                if let error { return Log.write("removed account: web data still there (\(error.localizedDescription))") }
                guard !FileManager.default.fileExists(atPath: folder.path) else { return }
                let left = (UserDefaults.standard.stringArray(forKey: removedKey) ?? []).filter { $0 != id.uuidString }
                UserDefaults.standard.set(left, forKey: removedKey)
                Log.write("removed account: its data is deleted")
            }
        }
    }

    // MARK: Windows

    /// The page said who is signed in.
    static func named(_ vc: ViewController, _ handle: String, avatar: String) {
        // X's handles only: it goes into menus and window titles.
        guard handle.range(of: "^[A-Za-z0-9_]{1,20}$", options: .regularExpression) != nil else { return }
        let picture = URL(string: avatar).flatMap { $0.scheme == "https" && $0.host == "pbs.twimg.com" ? avatar : nil }
        let new = handle != vc.account.handle
        // Another person's picture never stays with a new name.
        if let picture, picture != vc.account.avatar { vc.account.avatar = picture } else if new, picture == nil { vc.account.avatar = "" }
        if new { vc.account.handle = handle }
        if new { retitle() } else { tell() }
    }

    // MARK: Switching

    /// The other account's window comes forward (File, ⌃⌘A, the sidebar).
    static var other: ViewController? { all.first { $0 !== front } }
    static func switchOver() { other?.showWindow() }

    /// Unread notifications by account, for the other one's sidebar.
    private static var notes: [String: Int] = [:]
    static func noted(_ id: String, _ count: Int) {
        guard notes[id] ?? 0 != count, with(id: id) != nil else { return }
        notes[id] = count
        tell()
    }

    /// What a page shows of the accounts: its own and the other.
    static func list(for vc: ViewController) -> [[String: Any]] {
        all.map { ["id": $0.account.id, "name": $0.account.name, "avatar": $0.account.avatar, "notes": notes[$0.account.id] ?? 0, "me": $0 === vc] }
    }

    private static var told: [String: Data] = [:]
    static func tell() {
        for vc in all {
            guard let data = try? JSONSerialization.data(withJSONObject: list(for: vc), options: .sortedKeys), told[vc.account.id] != data,
                  let json = String(data: data, encoding: .utf8) else { continue }
            told[vc.account.id] = data
            vc.command("accounts:" + json)
        }
    }

    /// With two accounts, the Window menu and Mission Control say whose
    /// window it is.
    static func retitle() {
        for vc in all { vc.retitle() }
        tell()
        if SettingsWindowController.made { SettingsWindowController.shared.nameOwner() }
    }

    static func title(_ vc: ViewController, _ title: String = "Sweeter") -> String {
        second == nil ? title : title + " – " + vc.account.name
    }

    private static var hidden: [ViewController] = []

    /// The show/hide hotkey: every deck window goes, and those come back.
    static func toggle() {
        let shown = all.filter { $0.view.window?.isVisible == true }
        if NSApp.isActive, !shown.isEmpty {
            hidden = shown
            for vc in shown { vc.view.window?.orderOut(nil) }
            return
        }
        let front = front
        for vc in all where shown.isEmpty && vc !== front && hidden.contains(where: { $0 === vc }) { vc.view.window?.orderFront(nil) }
        hidden = []
        front?.showWindow()
    }
}
