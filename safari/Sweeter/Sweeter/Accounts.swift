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
    /// Its newest posts, saved for the next start.
    let posts: SavedPosts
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
        posts = SavedPosts(account: id)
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

/// Saves and restores each account deck window's Mission Control Space UUID
/// across quits and updates. macOS 15+ AppKit state restoration no longer
/// persists per-window Space assignments across manual quits/relaunches, so
/// Sweeter queries and moves its own deck windows through SkyLight's
/// per-connection Space APIs (which work inside the App Sandbox for an app's
/// own windows). All symbols load dynamically and fail silently if unavailable.
@MainActor
enum DeckSpaces {
    private typealias MainConnectionFn = @convention(c) () -> Int32
    private typealias CopyManagedDisplaySpacesFn = @convention(c) (Int32) -> Unmanaged<CFArray>?
    private typealias CopySpacesForWindowsFn = @convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?
    private typealias MoveWindowsToManagedSpaceFn = @convention(c) (Int32, CFArray, UInt64) -> Void

    private struct API {
        let mainConnection: MainConnectionFn
        let copyManagedDisplaySpaces: CopyManagedDisplaySpacesFn
        let copySpacesForWindows: CopySpacesForWindowsFn
        let moveWindowsToManagedSpace: MoveWindowsToManagedSpaceFn
    }

    private struct Snapshot {
        let userSpaces: [(id: UInt64, uuid: String)]
        let activeSpaceIDs: Set<UInt64>
    }

    private static let api: API? = {
        guard let handle = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY),
              let sMain = dlsym(handle, "SLSMainConnectionID"),
              let sDisplays = dlsym(handle, "SLSCopyManagedDisplaySpaces"),
              let sWinSpaces = dlsym(handle, "SLSCopySpacesForWindows"),
              let sMove = dlsym(handle, "SLSMoveWindowsToManagedSpace") else { return nil }
        return API(
            mainConnection: unsafeBitCast(sMain, to: MainConnectionFn.self),
            copyManagedDisplaySpaces: unsafeBitCast(sDisplays, to: CopyManagedDisplaySpacesFn.self),
            copySpacesForWindows: unsafeBitCast(sWinSpaces, to: CopySpacesForWindowsFn.self),
            moveWindowsToManagedSpace: unsafeBitCast(sMove, to: MoveWindowsToManagedSpaceFn.self)
        )
    }()

    /// Mask for SLSCopySpacesForWindows covering current, other, and all user Spaces.
    private static let allSpacesMask: Int32 = 0x7

    private enum State: Equatable {
        /// Waiting for initial placement on a desktop Space (launching, hidden,
        /// minimized, or in native full screen).
        case pendingRestore
        /// A SkyLight Space move was just issued and is awaiting confirmation.
        case verifyingMove
        /// Saved Space UUID was unavailable or unchanged at restore; keep it
        /// until the window actually moves to a Space other than `fallbackUUID`.
        case preserved(fallbackUUID: String)
        /// Restored and tracking Space changes normally.
        case ready
    }

    private static var observing = false
    private static var states: [String: State] = [:]
    private static var retrying: Set<String> = []
    private static var recordWork: DispatchWorkItem?

    private static func spaceKey(for account: Account) -> String {
        account.frameName("SweeterDeckSpace")
    }

    private static func snapshot() -> Snapshot? {
        guard let api else { return nil }
        let cid = api.mainConnection()
        guard cid != 0,
              let displays = api.copyManagedDisplaySpaces(cid)?.takeRetainedValue() as? [[String: Any]] else { return nil }
        var userSpaces: [(id: UInt64, uuid: String)] = []
        var activeSpaceIDs: Set<UInt64> = []
        for display in displays {
            if let current = display["Current Space"] as? [String: Any],
               let curID = (current["ManagedSpaceID"] as? NSNumber)?.uint64Value {
                activeSpaceIDs.insert(curID)
            }
            guard let spaces = display["Spaces"] as? [[String: Any]] else { continue }
            for space in spaces {
                // Only normal desktop Spaces (type 0); skip fullscreen/system Spaces.
                guard (space["type"] as? NSNumber)?.intValue == 0,
                      let sid = (space["ManagedSpaceID"] as? NSNumber)?.uint64Value,
                      let uuid = space["uuid"] as? String, !uuid.isEmpty else { continue }
                userSpaces.append((sid, uuid))
            }
        }
        return Snapshot(userSpaces: userSpaces, activeSpaceIDs: activeSpaceIDs)
    }

    private static func userSpaceIDs(of window: NSWindow, validIDs: Set<UInt64>) -> [UInt64] {
        guard let api, window.windowNumber > 0 else { return [] }
        let cid = api.mainConnection()
        guard cid != 0 else { return [] }
        let wids = [NSNumber(value: window.windowNumber)] as CFArray
        guard let raw = api.copySpacesForWindows(cid, allSpacesMask, wids)?.takeRetainedValue() as? [NSNumber] else { return [] }
        return raw.map(\.uint64Value).filter { validIDs.contains($0) }
    }

    static func startObserving() {
        guard !observing else { return }
        observing = true
        NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.activeSpaceDidChangeNotification,
            object: nil,
            queue: .main
        ) { _ in
            MainActor.assumeIsolated { scheduleRecord() }
        }
        NotificationCenter.default.addObserver(
            forName: NSApplication.willResignActiveNotification,
            object: nil,
            queue: .main
        ) { _ in
            MainActor.assumeIsolated { recordAll() }
        }
    }

    static func markReady(_ account: Account) {
        retrying.remove(account.id)
        states[account.id] = .ready
    }

    static func clear(for account: Account) {
        recordWork?.cancel()
        recordWork = nil
        retrying.remove(account.id)
        states.removeValue(forKey: account.id)
        UserDefaults.standard.removeObject(forKey: spaceKey(for: account))
    }

    private static var canRecordAny: Bool {
        states.values.contains { isRecordable($0) }
    }

    private static func isRecordable(_ state: State?) -> Bool {
        switch state {
        case .ready, .preserved: return true
        case .pendingRestore, .verifyingMove, nil: return false
        }
    }

    static func scheduleRecord() {
        guard canRecordAny else { return }
        recordWork?.cancel()
        let work = DispatchWorkItem {
            MainActor.assumeIsolated { recordAll() }
        }
        recordWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: work)
    }

    private static func record(_ vc: ViewController, snap: Snapshot, validIDs: Set<UInt64>) {
        let id = vc.account.id
        guard let state = states[id], isRecordable(state),
              let win = vc.view.window,
              win.isVisible,
              !win.isMiniaturized,
              !win.styleMask.contains(.fullScreen),
              !win.collectionBehavior.contains(.canJoinAllSpaces),
              win.windowNumber > 0 else { return }
        let ids = userSpaceIDs(of: win, validIDs: validIDs)
        let key = spaceKey(for: vc.account)
        if ids.count > 1 {
            // Pinned to All Desktops: clear any prior single-Space assignment.
            UserDefaults.standard.removeObject(forKey: key)
            states[id] = .ready
            return
        }
        guard ids.count == 1, let match = snap.userSpaces.first(where: { $0.id == ids[0] }) else { return }
        if case .preserved(let fallbackUUID) = state {
            // Incidental moves/resizes on the same fallback Space keep the
            // preserved Space UUID; relocating to a different Space resumes
            // normal recording.
            guard match.uuid != fallbackUUID else { return }
            states[id] = .ready
        }
        if UserDefaults.standard.string(forKey: key) != match.uuid {
            UserDefaults.standard.set(match.uuid, forKey: key)
        }
    }

    static func record(_ vc: ViewController) {
        guard isRecordable(states[vc.account.id]), let snap = snapshot() else { return }
        record(vc, snap: snap, validIDs: Set(snap.userSpaces.map(\.id)))
    }

    static func recordAll() {
        recordWork?.cancel()
        recordWork = nil
        guard canRecordAny, let snap = snapshot() else { return }
        let validIDs = Set(snap.userSpaces.map(\.id))
        for vc in Accounts.all {
            record(vc, snap: snap, validIDs: validIDs)
        }
    }

    private enum ApplyOutcome {
        case skipped(canRetrySoon: Bool)
        case allDesktops
        case noSavedSpace(spaceID: UInt64)
        case savedSpaceMissing(spaceID: UInt64, fallbackUUID: String)
        case alreadyOnTarget(spaceID: UInt64)
        case movedToTarget(spaceID: UInt64, previousUUID: String)
    }

    private static func applySavedSpace(for vc: ViewController, api: API, cid: Int32, snap: Snapshot, validIDs: Set<UInt64>) -> ApplyOutcome {
        guard let win = vc.view.window,
              win.isVisible,
              !win.isMiniaturized,
              !win.styleMask.contains(.fullScreen),
              !win.collectionBehavior.contains(.canJoinAllSpaces),
              win.windowNumber > 0 else { return .skipped(canRetrySoon: false) }
        let currentIDs = userSpaceIDs(of: win, validIDs: validIDs)
        if currentIDs.count > 1 { return .allDesktops }
        guard currentIDs.count == 1,
              let current = snap.userSpaces.first(where: { $0.id == currentIDs[0] }) else {
            return .skipped(canRetrySoon: true)
        }
        guard let savedUUID = UserDefaults.standard.string(forKey: spaceKey(for: vc.account)) else {
            return .noSavedSpace(spaceID: current.id)
        }
        guard let target = snap.userSpaces.first(where: { $0.uuid == savedUUID }) else {
            return .savedSpaceMissing(spaceID: current.id, fallbackUUID: current.uuid)
        }
        if current.id == target.id {
            return .alreadyOnTarget(spaceID: target.id)
        }
        let wids = [NSNumber(value: win.windowNumber)] as CFArray
        api.moveWindowsToManagedSpace(cid, wids, target.id)
        return .movedToTarget(spaceID: target.id, previousUUID: current.uuid)
    }

    private static func finalizeOutcome(_ outcome: ApplyOutcome, for vc: ViewController, snap: Snapshot, validIDs: Set<UInt64>, retriesLeft: Int = 3) {
        let id = vc.account.id
        switch outcome {
        case .skipped(let canRetrySoon):
            if canRetrySoon {
                if retriesLeft > 0 {
                    restoreIfPending(vc, delay: 0.25, retriesLeft: retriesLeft - 1)
                } else {
                    // Visible window never resolved a Space ID: stop retrying so
                    // a later event can't yank it, while allowing future moves
                    // to record once WindowServer responds.
                    states[id] = .ready
                }
            }
        case .allDesktops:
            UserDefaults.standard.removeObject(forKey: spaceKey(for: vc.account))
            states[id] = .ready
        case .noSavedSpace:
            states[id] = .ready
            record(vc, snap: snap, validIDs: validIDs)
        case .savedSpaceMissing(_, let fallbackUUID):
            states[id] = .preserved(fallbackUUID: fallbackUUID)
        case .alreadyOnTarget:
            states[id] = .ready
        case .movedToTarget(let targetID, let previousUUID):
            states[id] = .verifyingMove
            // Wait briefly for WindowServer to commit the move before enabling
            // recording so a stale pre-move query can't overwrite the saved UUID.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                MainActor.assumeIsolated {
                    guard states[id] == .verifyingMove, let live = Accounts.with(id: id) else { return }
                    guard let win = live.view.window, let followSnap = snapshot() else {
                        states[id] = .preserved(fallbackUUID: previousUUID)
                        return
                    }
                    let ids = userSpaceIDs(of: win, validIDs: Set(followSnap.userSpaces.map(\.id)))
                    if ids == [targetID] {
                        states[id] = .ready
                    } else {
                        let liveUUID = ids.count == 1 ? followSnap.userSpaces.first(where: { $0.id == ids[0] })?.uuid : nil
                        states[id] = .preserved(fallbackUUID: liveUUID ?? previousUUID)
                    }
                }
            }
        }
    }

    static func restoreOnLaunch() {
        var launched: [String] = []
        for vc in Accounts.all where states[vc.account.id] == nil {
            let id = vc.account.id
            states[id] = .pendingRestore
            retrying.insert(id)
            launched.append(id)
        }
        // First pass: immediately move already-ordered restored windows.
        if let api, let snap = snapshot() {
            let cid = api.mainConnection()
            if cid != 0 {
                let validIDs = Set(snap.userSpaces.map(\.id))
                for vc in Accounts.all where states[vc.account.id] == .pendingRestore {
                    _ = applySavedSpace(for: vc, api: api, cid: cid, snap: snap, validIDs: validIDs)
                }
            }
        }
        // Follow-up pass once WindowServer has registered freshly ordered
        // windows and AppKit launch activation finishes.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
            MainActor.assumeIsolated {
                for id in launched { retrying.remove(id) }
                guard let api, let snap = snapshot(), case let cid = api.mainConnection(), cid != 0 else {
                    for vc in Accounts.all where states[vc.account.id] == .pendingRestore {
                        states[vc.account.id] = .ready
                    }
                    return
                }
                let validIDs = Set(snap.userSpaces.map(\.id))
                var onActive: [NSWindow] = []
                for vc in Accounts.all where states[vc.account.id] == .pendingRestore {
                    let outcome = applySavedSpace(for: vc, api: api, cid: cid, snap: snap, validIDs: validIDs)
                    finalizeOutcome(outcome, for: vc, snap: snap, validIDs: validIDs)
                    let effectiveID: UInt64?
                    switch outcome {
                    case .noSavedSpace(let sid), .savedSpaceMissing(let sid, _), .alreadyOnTarget(let sid), .movedToTarget(let sid, _):
                        effectiveID = sid
                    case .skipped, .allDesktops:
                        effectiveID = nil
                    }
                    if let sid = effectiveID, snap.activeSpaceIDs.contains(sid), let win = vc.view.window {
                        onActive.append(win)
                    }
                }
                // If moving the other deck off this Space left one deck on the
                // active Space, focus it so keyboard input matches what's on
                // screen without stealing focus from a modal or tool window.
                let keyWin = NSApp.keyWindow
                let keyIsDeckOrNone = keyWin == nil || Accounts.all.contains { $0.view.window === keyWin }
                if NSApp.isActive, onActive.count == 1, NSApp.modalWindow == nil, keyIsDeckOrNone, !onActive[0].isKeyWindow {
                    onActive[0].makeKeyAndOrderFront(nil)
                }
            }
        }
    }

    /// Re-applies a deck's saved Space if it was skipped at launch (e.g.
    /// hidden, minimized in the Dock, in full screen, or still registering).
    static func restoreIfPending(_ vc: ViewController, delay: TimeInterval = 0.15, retriesLeft: Int = 3) {
        let id = vc.account.id
        guard states[id] == .pendingRestore, !retrying.contains(id) else { return }
        retrying.insert(id)
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            MainActor.assumeIsolated {
                retrying.remove(id)
                guard states[id] == .pendingRestore, let live = Accounts.with(id: id) else { return }
                guard let api, let snap = snapshot(), case let cid = api.mainConnection(), cid != 0 else {
                    states[id] = .ready
                    return
                }
                let validIDs = Set(snap.userSpaces.map(\.id))
                let outcome = applySavedSpace(for: live, api: api, cid: cid, snap: snap, validIDs: validIDs)
                finalizeOutcome(outcome, for: live, snap: snap, validIDs: validIDs, retriesLeft: retriesLeft)
            }
        }
    }
}

@MainActor
enum Accounts {
    private static let idKey = "SweeterSecondAccount"
    private static let removedKey = "SweeterRemovedAccounts"

    static let firstWindowID = NSUserInterfaceItemIdentifier("SweeterDeckFirst")
    static let secondWindowID = NSUserInterfaceItemIdentifier("SweeterDeckSecond")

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

    private enum LaunchOrder {
        case frontKey
        case frontPassive
        case below(NSWindow)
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
        DeckSpaces.startObserving()
        // Ensure the first deck is visible on launch if it wasn't minimized.
        if let firstWin = first?.view.window, !firstWin.isVisible, !firstWin.isMiniaturized {
            firstWin.makeKeyAndOrderFront(nil)
        }
        if let id = UserDefaults.standard.string(forKey: idKey).flatMap(UUID.init(uuidString:)) {
            if second == nil {
                let placement: LaunchOrder
                if let firstWin = first?.view.window, firstWin.isVisible {
                    if firstWin.windowNumber > 0, firstWin.isOnActiveSpace, !firstWin.styleMask.contains(.fullScreen) {
                        placement = .below(firstWin)
                    } else {
                        placement = .frontPassive
                    }
                } else {
                    placement = .frontKey
                }
                _ = open(id, restored: false, placement: placement)
            } else {
                retitle()
            }
        }
        DeckSpaces.restoreOnLaunch()
    }

    /// Hands AppKit an account deck window so macOS places it back into its
    /// previous Mission Control Space and fullscreen state on relaunch.
    static func restoreDeckWindow(identifier: NSUserInterfaceItemIdentifier) -> NSWindow? {
        if identifier == firstWindowID {
            let win = first?.view.window ?? NSApp.windows.first { $0.identifier == firstWindowID }
            guard let win else { return nil }
            let vc = first ?? (win.contentViewController as? ViewController)
            vc?.configureDeckWindow(win, restored: true)
            return win
        }
        if identifier == secondWindowID {
            guard let id = UserDefaults.standard.string(forKey: idKey).flatMap(UUID.init(uuidString:)) else { return nil }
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
    private static func open(_ id: UUID, restored: Bool = false, placement: LaunchOrder = .frontKey) -> NSWindow {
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
            switch placement {
            case .below(let anchor) where anchor.windowNumber > 0:
                window.order(.below, relativeTo: anchor.windowNumber)
            case .frontPassive:
                window.orderFront(nil)
            case .frontKey, .below:
                window.makeKeyAndOrderFront(nil)
            }
        }
        retitle()
        return window
    }

    private static var presentingPrompt = false
    private static weak var promptHost: NSWindow?

    static func add() {
        if let second { return second.showWindow() }
        guard !presentingPrompt else {
            promptHost?.makeKeyAndOrderFront(nil)
            return
        }
        presentingPrompt = true
        let alert = NSAlert()
        alert.messageText = "Open a second X account?"
        alert.informativeText = "It opens in a window of its own, where you sign in to X. Its sign-in, columns, filters, and drafts stay apart from the first account’s. Like the first, it needs X Pro."
        alert.addButton(withTitle: "Open")
        alert.addButton(withTitle: "Cancel")
        NSApp.activate()
        if let host = first?.view.window, host.isVisible, host.attachedSheet == nil {
            promptHost = host
            alert.beginSheetModal(for: host) { response in
                presentingPrompt = false
                promptHost = nil
                if response == .alertFirstButtonReturn { create() }
            }
        } else {
            defer { presentingPrompt = false }
            if alert.runModal() == .alertFirstButtonReturn {
                create()
            }
        }
    }

    static func create() {
        guard second == nil else { return }
        let id = UUID()
        seed(Account.folder(id))
        UserDefaults.standard.set(id.uuidString, forKey: idKey)
        open(id)
        second?.showWindow()
        if let second {
            DeckSpaces.markReady(second.account)
            DeckSpaces.scheduleRecord()
        }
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
        let candidates = [vc.view.window, first?.view.window].compactMap { $0 }
        guard !presentingPrompt else {
            promptHost?.makeKeyAndOrderFront(nil)
            return
        }
        presentingPrompt = true
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = vc.account.handle.isEmpty ? "Remove the second account from Sweeter?" : "Remove @\(vc.account.handle) from Sweeter?"
        alert.informativeText = "This signs it out in Sweeter and deletes its settings, filters, saved posts, and unsent drafts from this Mac. Nothing changes on X."
        alert.addButton(withTitle: "Remove").hasDestructiveAction = true
        alert.addButton(withTitle: "Cancel").keyEquivalent = "\u{1b}"
        NSApp.activate()
        if let host = candidates.first(where: { $0.isVisible && $0.attachedSheet == nil }) {
            promptHost = host
            alert.beginSheetModal(for: host) { response in
                presentingPrompt = false
                promptHost = nil
                if response == .alertFirstButtonReturn { discard() }
            }
        } else {
            defer { presentingPrompt = false }
            if alert.runModal() == .alertFirstButtonReturn {
                discard()
            }
        }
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
        XPageWindow.close(for: vc.account)
        vc.shutDown()
        vc.account.posts.delete()
        DeckSpaces.clear(for: vc.account)
        secondWindow?.isRestorable = false
        secondWindow?.identifier = nil
        secondWindow?.invalidateRestorableState()
        secondWindow?.setFrameAutosaveName("")
        secondWindow?.delegate = nil
        secondWindow?.close()
        secondWindow?.contentViewController = nil
        NSApp.invalidateRestorableState()
        secondWindow = nil
        second = nil
        if last === vc { last = nil }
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
        SavedPosts(account: id.uuidString).delete()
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

    /// Settings ▸ General ▸ Empty Cache: every account's saved posts, and the
    /// pictures and files WebKit keeps from X and other sites. Sign-ins,
    /// settings, and drafts stay.
    static func emptyCache() {
        SavedPosts.deleteAll()
        for vc in all {
            vc.account.dataStore.removeData(ofTypes: [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache], modifiedSince: .distantPast) {}
        }
        URLCache.shared.removeAllCachedResponses()
        Log.write("cache emptied")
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

    /// The show/hide hotkey: hide Sweeter without discarding deck Spaces, or
    /// bring the active account back to the front.
    static func toggle() {
        let shown = all.filter { $0.view.window?.isVisible == true }
        if NSApp.isActive, !shown.isEmpty {
            DeckSpaces.recordAll()
            NSApp.hide(nil)
            return
        }
        if NSApp.isHidden { NSApp.unhide(nil) }
        front?.showWindow()
    }
}
