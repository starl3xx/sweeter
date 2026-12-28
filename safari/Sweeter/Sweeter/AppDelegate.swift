//
//  AppDelegate.swift
//  Sweeter
//
//  The native shell around Sweeter: menu bar item, global hotkeys, Dock badge,
//  notifications and Open at Login, the things Tweetbot had and a Safari tab
//  cannot do. The window itself is ViewController.
//

import Carbon.HIToolbox
import Cocoa
import os
import ServiceManagement
import TelemetryDeck
import UserNotifications

extension Notification.Name {
    static let sweeterHotKey = Notification.Name("SweeterHotKey")
}

/// Carbon calls this for a registered global hotkey, off the main actor.
private func hotKeyHandler(_ next: EventHandlerCallRef?, _ event: EventRef?, _ userData: UnsafeMutableRawPointer?) -> OSStatus {
    var id = EventHotKeyID()
    GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
    let which = id.id
    DispatchQueue.main.async {
        NotificationCenter.default.post(name: .sweeterHotKey, object: nil, userInfo: ["id": which])
    }
    return noErr
}

@main
class AppDelegate: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {

    var statusItem: NSStatusItem?
    var hotKeyRefs: [EventHotKeyRef?] = []
    var loginItem: NSMenuItem?
    private var systemAccentItem: NSMenuItem?

    // Global hotkeys, like Tweetbot’s “Global Show/Hide Key” and
    // “Global New Tweet Key”.
    static let showHideHotKey: (key: Int, mods: Int, label: String) = (kVK_ANSI_X, controlKey | optionKey | cmdKey, "⌃⌥⌘X")
    static let newPostHotKey: (key: Int, mods: Int, label: String) = (kVK_ANSI_N, controlKey | optionKey | cmdKey, "⌃⌥⌘N")

    /// Back from the browser: a checkout paid for there (inert while free).
    func applicationDidBecomeActive(_ notification: Notification) {
        Purchase.shared.resume()
    }

    func applicationWillFinishLaunching(_ notification: Notification) {
        // Keep deck window Spaces across ⌘Q and updates even when macOS's
        // global "Close windows when quitting an application" is on. Writing to
        // the app domain overrides NSGlobalDomain while still honoring an
        // explicit per-app defaults override.
        if let bid = Bundle.main.bundleIdentifier,
           UserDefaults.standard.persistentDomain(forName: bid)?["NSQuitAlwaysKeepsWindows"] == nil {
            UserDefaults.standard.set(true, forKey: "NSQuitAlwaysKeepsWindows")
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Permission is asked for when alerts are turned on (the page calls
        // notifyRequest), not here: a prompt at launch has no context.
        UNUserNotificationCenter.current().delegate = self
        // A checkout paid for after Sweeter quit (inert while free).
        Purchase.shared.resume()
        // A post's alert: Like (in the background) and Reply (opens Sweeter).
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: "post", actions: [
                UNNotificationAction(identifier: "like", title: "Like", options: []),
                UNNotificationAction(identifier: "reply", title: "Reply", options: [.foreground]),
            ], intentIdentifiers: [], options: []),
        ])
        Telemetry.start()
        Updater.shared.start()
        setUpStatusItem()
        setUpMenus()
        registerHotKeys()
        Accounts.start()
        NotificationCenter.default.addObserver(self, selector: #selector(countsChanged(_:)), name: .sweeterCounts, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(hotKeyPressed(_:)), name: .sweeterHotKey, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(systemColorsChanged(_:)), name: NSColor.systemColorsDidChangeNotification, object: nil)
        // Clean leftover temporary drag-drop, Quick Look, and video-trim files from prior sessions.
        Task.detached(priority: .background) {
            let tmp = FileManager.default.temporaryDirectory
            for name in ["SweeterDrops", "Quick Look", "SweeterTrims"] {
                try? FileManager.default.removeItem(at: tmp.appendingPathComponent(name, isDirectory: true))
            }
        }
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        DeckSpaces.recordAll()
        return .terminateNow
    }

    func applicationWillTerminate(_ notification: Notification) {
        DeckSpaces.recordAll()
        NativeStorage.flushAll()
        SavedPosts.finish()
        Log.flush()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    /// The Dock menu: each column with its unread count, and Next Unread.
    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        let menu = NSMenu()
        menu.addItem(menuItem("Next Unread", "nextUnread", "", [], nil))
        let two = Accounts.second != nil
        for vc in Accounts.all {
            guard let columns = columnCounts[vc.account.id], !columns.isEmpty else { continue }
            menu.addItem(.separator())
            if two { menu.addItem(.sectionHeader(title: vc.account.name)) }
            for (i, c) in columns.prefix(12).enumerated() {
                let n = c["n"] as? Int ?? 0
                let title = (c["title"] as? String ?? "Column") + (n > 0 ? " (\(n > 999 ? "999+" : String(n)))" : "")
                let item = menuItem(title, "column:\(i + 1)", "", [], nil)
                // The account it's in, whichever is in front (runCommand).
                item.identifier = NSUserInterfaceItemIdentifier(vc.account.id)
                menu.addItem(item)
            }
        }
        return menu
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        ViewController.shared?.showWindow()
        return true
    }

    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool {
        true
    }

    // MARK: - Counts

    /// By account: each page reports its own.
    private var columnCounts: [String: [[String: Any]]] = [:]
    private var noteCounts: [String: Int] = [:]

    @objc func countsChanged(_ note: Notification) {
        let account = note.userInfo?["account"] as? String ?? ""
        columnCounts[account] = note.userInfo?["columns"] as? [[String: Any]] ?? []
        noteCounts[account] = note.userInfo?["notifications"] as? Int ?? 0
        Accounts.noted(account, noteCounts[account] ?? 0)
        let notes = noteCounts.values.reduce(0, +)
        // Only a change reaches the Dock and the menu bar.
        let label: String? = notes > 0 ? String(notes) : nil
        if NSApp.dockTile.badgeLabel != label { NSApp.dockTile.badgeLabel = label }
        let title = notes > 0 ? " \(notes)" : ""
        if statusItem?.button?.title != title { statusItem?.button?.title = title }
    }

    // MARK: - Menu bar item

    func setUpStatusItem() {
        let status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        let image = NSImage(systemSymbolName: "bird.fill", accessibilityDescription: "Sweeter")
        image?.isTemplate = true
        status.button?.image = image
        status.button?.imagePosition = .imageLeading

        let menu = NSMenu()
        menu.addItem(item(title: "Show Sweeter", action: #selector(showMain), hint: Self.showHideHotKey.label))
        menu.addItem(item(title: "New Post", action: #selector(newPost), hint: Self.newPostHotKey.label))
        menu.addItem(item(title: "Reload X Pro", action: #selector(reloadXPro), hint: nil))
        menu.addItem(accountsItem())
        menu.addItem(.separator())
        let login = item(title: "Open at Login", action: #selector(toggleLogin), hint: nil)
        loginItem = login
        menu.addItem(login)
        menu.addItem(.separator())
        menu.addItem(item(title: "Quit Sweeter", action: #selector(NSApplication.terminate(_:)), hint: nil))
        menu.delegate = self
        status.menu = menu
        statusItem = status
        refreshLoginState()
        // Settings ▸ General ▸ Menu bar (the page's menuBar setting).
        let settings = NativeStorage.shared.get(["settings"])["settings"] as? [String: Any] ?? [:]
        setMenuBarVisible(settings["menuBar"] as? Bool != false)
    }

    func setMenuBarVisible(_ on: Bool) {
        statusItem?.isVisible = on
    }

    private func item(title: String, action: Selector, hint: String?) -> NSMenuItem {
        let i = NSMenuItem(title: hint.map { "\(title)    \($0)" } ?? title, action: action, keyEquivalent: "")
        i.target = action == #selector(NSApplication.terminate(_:)) ? NSApp : self
        return i
    }

    // MARK: - Main menu

    /// Native menus for everything Sweeter does, with Tweetbot’s shortcuts
    /// where they fit: Settings… (⌘,), a Post menu, a View menu with the
    /// theme and text size, and a Go menu for columns (⌘1 to ⌘9).
    func setUpMenus() {
        guard let main = NSApp.mainMenu else { return }
        let appMenu = main.items.first?.submenu
        // About shows where updates live; Check for Updates… sits under it.
        if let about = appMenu?.items.first(where: { $0.action == #selector(NSApplication.orderFrontStandardAboutPanel(_:)) }), let menu = appMenu {
            about.action = #selector(showAbout)
            about.target = self
            // Straight to Sparkle, not through the page: an update may be
            // what mends the page.
            let updates = NSMenuItem(title: "Check for Updates…", action: #selector(checkForUpdates), keyEquivalent: "")
            updates.target = self
            updates.image = NSImage(systemSymbolName: "arrow.down.circle", accessibilityDescription: nil)
            menu.insertItem(updates, at: menu.index(of: about) + 1)
            // A paid Sweeter: buying and entering a key (Licensing.swift).
            // Not shown while Sweeter is free, or to who keeps it free.
            if Licensing.enforced, Licensing.entitlement() != .early {
                let at = menu.index(of: about) + 2
                let buy = NSMenuItem(title: "Unlock Sweeter…", action: #selector(unlockSweeter), keyEquivalent: "")
                buy.target = self
                let key = NSMenuItem(title: "Enter License Key…", action: #selector(enterLicenseKey), keyEquivalent: "")
                key.target = self
                menu.insertItem(buy, at: at)
                menu.insertItem(key, at: at + 1)
            }
        }
        // Settings… (⌘,) and Services, where every Mac app has them: the
        // template's app menu has neither.
        if let menu = appMenu, !menu.items.contains(where: { $0.keyEquivalent == "," }) {
            let at = (menu.items.firstIndex { $0.action == #selector(checkForUpdates) } ?? 0) + 1
            let settings = NSMenuItem(title: "Settings…", action: #selector(openSettings), keyEquivalent: ",")
            settings.target = self
            settings.image = NSImage(systemSymbolName: "gearshape", accessibilityDescription: nil)
            let services = NSMenu(title: "Services")
            let servicesItem = NSMenuItem(title: "Services", action: nil, keyEquivalent: "")
            servicesItem.submenu = services
            // With the menu bar bird hidden, these are still here.
            let login = NSMenuItem(title: "Open at Login", action: #selector(toggleLogin), keyEquivalent: "")
            login.target = self
            login.image = NSImage(systemSymbolName: "sunrise", accessibilityDescription: nil)
            for (i, item) in [NSMenuItem.separator(), settings, login, NSMenuItem.separator(), servicesItem].enumerated() {
                menu.insertItem(item, at: at + i)
            }
            NSApp.servicesMenu = services
        }
        // The template’s Format and Help menus do nothing in Sweeter.
        for title in ["Format", "Help"] {
            if let m = main.items.first(where: { $0.submenu?.title == title }) { main.removeItem(m) }
        }
        // The template storyboard has no File, Edit or Window menu. Edit
        // matters most: ⌘C, ⌘V, ⌘Z and ⌘A reach the web view through it.
        let file = NSMenu(title: "File")
        file.addItem(menuItem("New Post", "newPost", "n", [.command], "square.and.pencil"))
        let save = NSMenuItem(title: "Save Draft", action: #selector(saveActiveDocument(_:)), keyEquivalent: "s")
        save.target = self
        save.image = NSImage(systemSymbolName: "square.and.arrow.down", accessibilityDescription: nil)
        file.addItem(save)
        file.addItem(.separator())
        file.addItem(accountsItem())
        let other = NSMenuItem(title: Self.switchTitle, action: #selector(switchAccount), keyEquivalent: "a")
        other.keyEquivalentModifierMask = [.control, .command]
        other.target = self
        other.image = NSImage(systemSymbolName: "arrow.left.arrow.right", accessibilityDescription: nil)
        file.addItem(other)
        file.addItem(.separator())
        let close = NSMenuItem(title: "Close", action: #selector(closeFront(_:)), keyEquivalent: "w")
        close.target = self
        close.image = NSImage(systemSymbolName: "xmark", accessibilityDescription: nil)
        file.addItem(close)
        main.insertItem(wrap(file), at: min(1, main.items.count))

        let edit = NSMenu(title: "Edit")
        edit.addItem(standard("Undo", Selector(("undo:")), "z", [.command]))
        edit.addItem(standard("Redo", Selector(("redo:")), "z", [.command, .shift]))
        edit.addItem(.separator())
        edit.addItem(standard("Cut", #selector(NSText.cut(_:)), "x", [.command]))
        edit.addItem(standard("Copy", #selector(NSText.copy(_:)), "c", [.command]))
        edit.addItem(standard("Paste", #selector(NSText.paste(_:)), "v", [.command]))
        edit.addItem(standard("Paste and Match Style", #selector(NSTextView.pasteAsPlainText(_:)), "v", [.command, .option, .shift]))
        edit.addItem(standard("Delete", #selector(NSText.delete(_:)), "", []))
        edit.addItem(standard("Select All", #selector(NSText.selectAll(_:)), "a", [.command]))
        edit.addItem(.separator())
        let findSub = NSMenu(title: "Find")
        let findOpen = NSMenuItem(title: "Find…", action: #selector(performFind(_:)), keyEquivalent: "f")
        findOpen.target = self
        findOpen.tag = Int(NSFindPanelAction.showFindPanel.rawValue)
        findOpen.image = NSImage(systemSymbolName: "magnifyingglass", accessibilityDescription: nil)
        let findNext = NSMenuItem(title: "Find Next", action: #selector(performFindNext(_:)), keyEquivalent: "g")
        findNext.target = self
        findNext.tag = Int(NSFindPanelAction.next.rawValue)
        let findPrev = NSMenuItem(title: "Find Previous", action: #selector(performFindPrevious(_:)), keyEquivalent: "g")
        findPrev.keyEquivalentModifierMask = [.command, .shift]
        findPrev.target = self
        findPrev.tag = Int(NSFindPanelAction.previous.rawValue)
        let findSel = NSMenuItem(title: "Use Selection for Find", action: #selector(performFindSelection(_:)), keyEquivalent: "e")
        findSel.target = self
        findSel.tag = Int(NSFindPanelAction.setFindString.rawValue)
        for fi in [findOpen, findNext, findPrev, findSel] { findSub.addItem(fi) }
        let findItem = wrap(findSub)
        findItem.image = NSImage(systemSymbolName: "magnifyingglass", accessibilityDescription: nil)
        edit.addItem(findItem)

        let spelling = NSMenu(title: "Spelling and Grammar")
        spelling.addItem(standard("Show Spelling and Grammar", #selector(NSText.showGuessPanel(_:)), ":", [.command]))
        spelling.addItem(standard("Check Document Now", #selector(NSText.checkSpelling(_:)), ";", [.command]))
        spelling.addItem(.separator())
        spelling.addItem(standard("Check Spelling While Typing", #selector(NSTextView.toggleContinuousSpellChecking(_:)), "", []))
        spelling.addItem(standard("Check Grammar With Spelling", #selector(NSTextView.toggleGrammarChecking(_:)), "", []))
        spelling.addItem(standard("Correct Spelling Automatically", #selector(NSTextView.toggleAutomaticSpellingCorrection(_:)), "", []))
        edit.addItem(wrap(spelling))

        let substitutions = NSMenu(title: "Substitutions")
        substitutions.addItem(standard("Show Substitutions", #selector(NSTextView.orderFrontSubstitutionsPanel(_:)), "", []))
        substitutions.addItem(.separator())
        substitutions.addItem(standard("Smart Copy/Paste", #selector(NSTextView.toggleSmartInsertDelete(_:)), "", []))
        substitutions.addItem(standard("Smart Quotes", #selector(NSTextView.toggleAutomaticQuoteSubstitution(_:)), "", []))
        substitutions.addItem(standard("Smart Dashes", #selector(NSTextView.toggleAutomaticDashSubstitution(_:)), "", []))
        substitutions.addItem(standard("Smart Links", #selector(NSTextView.toggleAutomaticLinkDetection(_:)), "", []))
        substitutions.addItem(standard("Text Replacement", #selector(NSTextView.toggleAutomaticTextReplacement(_:)), "", []))
        edit.addItem(wrap(substitutions))

        let transformations = NSMenu(title: "Transformations")
        transformations.addItem(standard("Make Upper Case", #selector(NSResponder.uppercaseWord(_:)), "", []))
        transformations.addItem(standard("Make Lower Case", #selector(NSResponder.lowercaseWord(_:)), "", []))
        transformations.addItem(standard("Capitalize", #selector(NSResponder.capitalizeWord(_:)), "", []))
        edit.addItem(wrap(transformations))

        let speech = NSMenu(title: "Speech")
        speech.addItem(standard("Start Speaking", #selector(NSTextView.startSpeaking(_:)), "", []))
        speech.addItem(standard("Stop Speaking", #selector(NSTextView.stopSpeaking(_:)), "", []))
        edit.addItem(wrap(speech))
        main.insertItem(wrap(edit), at: min(2, main.items.count))

        let format = NSMenu(title: "Format")
        let boldItem = NSMenuItem(title: "Bold", action: #selector(toggleComposeBold(_:)), keyEquivalent: "b")
        boldItem.target = self
        boldItem.image = NSImage(systemSymbolName: "bold", accessibilityDescription: nil)
        let italicItem = NSMenuItem(title: "Italic", action: #selector(toggleComposeItalic(_:)), keyEquivalent: "i")
        italicItem.target = self
        italicItem.image = NSImage(systemSymbolName: "italic", accessibilityDescription: nil)
        format.addItem(boldItem)
        format.addItem(italicItem)
        insert(format, after: "Edit", in: main)

        let post = NSMenu(title: "Post")
        post.addItem(menuItem("Reply", "reply", "r", [.command], "arrowshape.turn.up.left"))
        post.addItem(menuItem("Repost…", "repost", "", [], "arrow.2.squarepath"))
        post.addItem(menuItem("Quote…", "quote", "", [], "quote.bubble"))
        post.addItem(menuItem("Like", "like", "l", [.command], "heart"))
        post.addItem(menuItem("Bookmark", "bookmark", "d", [.command], "bookmark"))
        post.addItem(.separator())
        post.addItem(menuItem("Open Conversation", "open", "o", [.command], "bubble.left.and.bubble.right"))
        post.addItem(menuItem("Open in Browser", "browser", "t", [.command], "safari"))
        post.addItem(menuItem("Quick Look", "quicklook", "y", [.command], "eye"))
        post.addItem(menuItem("Copy Link to Post", "copyLink", "c", [.command, .shift], "link"))
        post.addItem(.separator())
        post.addItem(menuItem("View Profile", "profile", "u", [.command, .shift], "person.crop.circle"))
        insert(post, after: "Format", in: main)

        // Columns: adding and removing change X Pro's deck on every device;
        // widths are Sweeter's own.
        let column = NSMenu(title: "Column")
        column.addItem(menuItem("Add Column…", "addColumn", "n", [.command, .option], "plus.rectangle.on.rectangle"))
        column.addItem(menuItem("Remove Column…", "removeColumn", String(Character(UnicodeScalar(NSBackspaceCharacter)!)), [.command, .option], "minus.rectangle"))
        column.addItem(.separator())
        let width = NSMenu(title: "Width")
        for (title, px) in [("Narrow", 300), ("Medium", 400), ("Wide", 600), ("Default Width", 0)] {
            if px == 0 { width.addItem(.separator()) }
            let wi = menuItem(title, "colWidth:\(px)", "", [], nil)
            wi.tag = 8
            width.addItem(wi)
        }
        let widthItem = NSMenuItem(title: "Width", action: nil, keyEquivalent: "")
        widthItem.submenu = width
        widthItem.image = NSImage(systemSymbolName: "arrow.left.and.right", accessibilityDescription: nil)
        column.addItem(widthItem)
        column.addItem(menuItem("Column Menu", "colMenu", "", [], "ellipsis.circle"))
        column.addItem(.separator())
        column.addItem(menuItem("Move Left", "moveCol:left", String(Character(UnicodeScalar(NSLeftArrowFunctionKey)!)), [.command, .option], "arrow.left"))
        column.addItem(menuItem("Move Right", "moveCol:right", String(Character(UnicodeScalar(NSRightArrowFunctionKey)!)), [.command, .option], "arrow.right"))
        column.addItem(.separator())
        column.addItem(menuItem("Clear All Columns", "clearAll", "k", [.command, .option], "clear"))
        let mute = menuItem("Mute All Alerts", "muteAlerts", "", [], "bell.slash")
        mute.tag = 5
        column.addItem(mute)
        insert(column, after: "Post", in: main)

        let view = main.items.first(where: { $0.submenu?.title == "View" })?.submenu ?? {
            let m = NSMenu(title: "View")
            insert(m, after: "Column", in: main)
            return m
        }()
        // Drop the template’s toolbar and sidebar items; keep Enter Full Screen.
        for item in view.items where [#selector(NSWindow.toggleToolbarShown(_:)), #selector(NSWindow.runToolbarCustomizationPalette(_:)), NSSelectorFromString("toggleSidebar:")].contains(item.action) {
            view.removeItem(item)
        }
        // The themes (styles.js PALETTES, each with its own color), then
        // the appearance they show in.
        let theme = NSMenu(title: "Theme")
        for (title, value, hex) in [("Classic", "classic", 0x4590E6), ("Sweeter", "sweeter", 0xEE5A8E), ("Catppuccin", "catppuccin", 0x8839EF),
                                    ("Nord", "nord", 0x5E81AC), ("Dracula", "dracula", 0xBD93F9)] {
            let i = menuItem(title, "theme:" + value, "", [], nil)
            i.tag = 7
            i.image = swatch(NSColor(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1))
            theme.addItem(i)
        }
        theme.addItem(.separator())
        for (title, value) in [("Match System", "system"), ("Light", "light"), ("Dark", "dark")] {
            let i = menuItem(title, "skin:" + value, "", [], nil)
            i.tag = 1
            theme.addItem(i)
        }
        let themeItem = NSMenuItem(title: "Theme", action: nil, keyEquivalent: "")
        themeItem.submenu = theme
        themeItem.image = NSImage(systemSymbolName: "paintpalette", accessibilityDescription: nil)
        // The same colors as the page’s accent swatches (app.js ACCENTS).
        let accent = NSMenu(title: "Accent Color")
        for (title, value, hex) in [("Blue", "blue", 0x4590E6), ("Purple", "purple", 0x8A56D6), ("Pink", "pink", 0xD63F7A), ("Red", "red", 0xD9443A),
                                    ("Orange", "orange", 0xC8650F), ("Yellow", "yellow", 0xA67C00), ("Green", "green", 0x2B8F48), ("Teal", "teal", 0x1A8A96),
                                    ("Graphite", "graphite", 0x6E6E73), ("Match macOS", "system", -1)] {
            let i = menuItem(title, "accent:" + value, "", [], nil)
            i.tag = 2
            i.image = swatch(hex < 0 ? .controlAccentColor : NSColor(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1))
            if hex < 0 { systemAccentItem = i }
            accent.addItem(i)
        }
        let accentItem = NSMenuItem(title: "Accent Color", action: nil, keyEquivalent: "")
        accentItem.submenu = accent
        accentItem.image = NSImage(systemSymbolName: "circle.lefthalf.filled", accessibilityDescription: nil)
        // The selected column’s filters. No key equivalents here: ⌥1 to ⌥9
        // reach the page, so they still type ¡ ™ £ in a text field.
        let filter = NSMenu(title: "Filter")
        filter.delegate = self
        filterMenu = filter
        let filterItem = NSMenuItem(title: "Filter", action: nil, keyEquivalent: "")
        filterItem.submenu = filter
        filterItem.image = NSImage(systemSymbolName: "line.3.horizontal.decrease.circle", accessibilityDescription: nil)
        let layout = NSMenu(title: "Column Layout")
        for (title, value) in [("Fill the Window", "fill"), ("Equal Widths", "equal"), ("Fixed Width", "fixed"), ("Fit 2", "fit2"), ("Fit 3", "fit3"), ("Fit 4", "fit4"), ("Fit 5", "fit5")] {
            let i = menuItem(title, "fit:" + value, "", [], nil)
            i.tag = 4
            layout.addItem(i)
        }
        layout.addItem(.separator())
        let snap = menuItem("Snap Columns", "snap", "", [], nil)
        snap.tag = 6
        layout.addItem(snap)
        let layoutItem = NSMenuItem(title: "Column Layout", action: nil, keyEquivalent: "")
        layoutItem.submenu = layout
        layoutItem.image = NSImage(systemSymbolName: "rectangle.split.3x1", accessibilityDescription: nil)
        var at = 0
        for item in [themeItem, accentItem, .separator(), filterItem, layoutItem, .separator(),
                     menuItem("Bigger", "bigger", "+", [.command], "textformat.size.larger"),
                     menuItem("Smaller", "smaller", "-", [.command], "textformat.size.smaller"),
                     menuItem("Actual Size", "actual", "0", [.command], "textformat.size"),
                     .separator(),
                     menuItem("Mark All as Read", "markRead", "k", [.command], "checkmark.circle"),
                     menuItem("Scroll to Top", "top", String(Character(UnicodeScalar(NSUpArrowFunctionKey)!)), [.command], "arrow.up.to.line"),
                     .separator(),
                     menuItem("Command Palette…", "palette", "p", [.command, .shift], "command"),
                     menuItem("Show X Pro", "xpro", "x", [.command, .option], "rectangle.2.swap"),
                     menuItem("Reload X Pro", "reload", "r", [.command, .shift], "arrow.clockwise"),
                     .separator()] {
            view.insertItem(item, at: at)
            at += 1
        }

        view.addItem(standard("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]))

        let go = NSMenu(title: "Go")
        go.delegate = self
        insert(go, after: "View", in: main)
        goMenu = go

        let window = NSMenu(title: "Window")
        window.addItem(standard("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m", [.command]))
        window.addItem(standard("Zoom", #selector(NSWindow.performZoom(_:)), "", []))
        let fitCols = NSMenuItem(title: "Fit to Columns", action: #selector(fitWindowToColumns), keyEquivalent: "")
        fitCols.target = self
        fitCols.image = NSImage(systemSymbolName: "arrow.left.and.right.square", accessibilityDescription: nil)
        window.addItem(fitCols)
        window.addItem(.separator())
        window.addItem(standard("Bring All to Front", #selector(NSApplication.arrangeInFront(_:)), "", []))
        insert(window, after: "Go", in: main)
        NSApp.windowsMenu = window

        // Help: the welcome, shortcuts, release notes, log, and GitHub.
        let help = NSMenu(title: "Help")
        help.addItem(menuItem("Welcome to Sweeter", "welcome", "", [], "hand.wave"))
        help.addItem(menuItem("Show a Tip", "tip", "", [], "lightbulb"))
        help.addItem(menuItem("Keyboard Shortcuts…", "prefs:keys", "", [], "keyboard"))
        help.addItem(.separator())
        let notes = NSMenuItem(title: "Release Notes", action: #selector(showReleaseNotes), keyEquivalent: "")
        notes.target = self
        notes.image = NSImage(systemSymbolName: "doc.text", accessibilityDescription: nil)
        let acks = NSMenuItem(title: "Acknowledgments", action: #selector(showAcknowledgments), keyEquivalent: "")
        acks.target = self
        acks.image = NSImage(systemSymbolName: "heart.text.square", accessibilityDescription: nil)
        let logItem = NSMenuItem(title: "Reveal Diagnostic Log in Finder", action: #selector(revealLog), keyEquivalent: "")
        logItem.target = self
        logItem.image = NSImage(systemSymbolName: "doc.text.magnifyingglass", accessibilityDescription: nil)
        help.addItem(notes)
        help.addItem(acks)
        help.addItem(logItem)
        help.addItem(.separator())
        help.addItem(menuItem("Report a Problem…", "report", "", [], "exclamationmark.bubble"))
        help.addItem(menuItem("Sweeter on GitHub", "github", "", [], "arrow.up.right.square"))
        insert(help, after: "Window", in: main)
        NSApp.helpMenu = help
    }

    /// A standard item sent down the responder chain (target nil).
    private func standard(_ title: String, _ action: Selector, _ key: String, _ mods: NSEvent.ModifierFlags) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.keyEquivalentModifierMask = mods
        return item
    }

    private func wrap(_ menu: NSMenu) -> NSMenuItem {
        let item = NSMenuItem(title: menu.title, action: nil, keyEquivalent: "")
        item.submenu = menu
        return item
    }

    /// The Accounts submenu (File, and the menu bar's bird): who is signed
    /// in, and adding or removing the second one. Filled as it opens.
    private var accountMenus: [NSMenu] = []
    private func accountsItem() -> NSMenuItem {
        let menu = NSMenu(title: "Accounts")
        menu.delegate = self
        accountMenus.append(menu)
        let item = NSMenuItem(title: "Accounts", action: nil, keyEquivalent: "")
        item.image = NSImage(systemSymbolName: "person.2", accessibilityDescription: nil)
        item.submenu = menu
        return item
    }

    private func fillAccounts(_ menu: NSMenu) {
        menu.removeAllItems()
        for vc in Accounts.all {
            let item = NSMenuItem(title: vc.account.name, action: #selector(showAccount(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = vc.account.id
            item.state = vc === Accounts.front ? .on : .off
            menu.addItem(item)
        }
        menu.addItem(.separator())
        let change = Accounts.second == nil
            ? NSMenuItem(title: "Open a Second Account…", action: #selector(addAccount), keyEquivalent: "")
            : NSMenuItem(title: "Remove \(Accounts.second?.account.name ?? "")…", action: #selector(removeAccount), keyEquivalent: "")
        change.target = self
        menu.addItem(change)
    }

    @objc private func showAccount(_ sender: NSMenuItem) {
        (sender.representedObject as? String).flatMap { Accounts.with(id: $0) }?.showWindow()
    }

    private static let switchTitle = "Switch Account"
    @objc private func switchAccount() { Accounts.switchOver() }
    @objc private func addAccount() { Accounts.add() }
    @objc private func removeAccount() { Accounts.remove() }

    private var goMenu: NSMenu?
    private var filterMenu: NSMenu?

    /// A small round color sample for a menu item.
    private func swatch(_ color: NSColor) -> NSImage {
        NSImage(size: NSSize(width: 12, height: 12), flipped: false) { rect in
            color.setFill()
            NSBezierPath(ovalIn: rect.insetBy(dx: 0.5, dy: 0.5)).fill()
            NSColor.black.withAlphaComponent(0.15).setStroke()
            let ring = NSBezierPath(ovalIn: rect.insetBy(dx: 0.5, dy: 0.5))
            ring.lineWidth = 1
            ring.stroke()
            return true
        }
    }

    @objc func unlockSweeter() { Purchase.shared.start() }
    @objc func enterLicenseKey() { Purchase.shared.enterKey() }

    @objc private func checkForUpdates() {
        Updater.shared.check()
    }

    private static let xAreas = [
        ("Explore", "/explore", "magnifyingglass"),
        ("Trending", "/explore/tabs/trending", "flame"),
        ("Chat", "/i/chat", "bubble.left.and.bubble.right"),
        ("Grok", "/i/grok", "sparkles"),
        ("Write an Article", "/compose/articles", "doc.text"),
        ("Find Lists", "/i/lists/suggested", "list.bullet"),
        ("Find Communities", "/i/communities/suggested", "person.3"),
        ("Who to Follow", "/i/connect_people", "person.badge.plus"),
    ]

    private func menuItem(_ title: String, _ command: String, _ key: String, _ mods: NSEvent.ModifierFlags, _ symbol: String?) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: #selector(runCommand(_:)), keyEquivalent: key)
        item.keyEquivalentModifierMask = mods
        item.representedObject = command
        item.target = self
        if let symbol { item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil) }
        return item
    }

    private func insert(_ menu: NSMenu, after title: String, in main: NSMenu) {
        let item = NSMenuItem(title: menu.title, action: nil, keyEquivalent: "")
        item.submenu = menu
        let index = main.items.firstIndex(where: { $0.submenu?.title == title }).map { $0 + 1 } ?? main.items.count
        main.insertItem(item, at: index)
    }

    /// Sweeter's own About window (AboutWindow.swift).
    @objc func showAbout() {
        AboutWindowController.shared.show()
    }

    @objc func runCommand(_ sender: NSMenuItem) {
        guard let command = sender.representedObject as? String else { return }
        if command == "reload" {
            ViewController.shared?.reloadXPro()
            return
        }
        if command == "newPost" {
            ViewController.shared?.compose()
            return
        }
        let vc = sender.identifier.flatMap { Accounts.with(id: $0.rawValue) } ?? ViewController.shared
        vc?.showWindow()
        vc?.command(command)
    }

    /// ⌘W: in Sweeter's window, its top sheet (Settings, the composer, a
    /// profile…) closes first, as a Mac sheet would; then the window.
    @objc func closeFront(_ sender: Any?) {
        guard let window = NSApp.keyWindow else { return }
        if Accounts.all.contains(where: { $0.closeKeyOverlay(window) }) { return }
        guard let vc = Accounts.all.first(where: { $0.view.window === window }) else { return window.performClose(sender) }
        vc.closeTop { closed in
            if !closed { window.performClose(sender) }
        }
    }

    @objc func openSettings() {
        SettingsWindowController.shared.show(tab: "", for: Accounts.front)
    }

    @objc func fitWindowToColumns() {
        (NSApp.keyWindow as? SweeterWindow)?.fitToColumns()
    }

    @objc func showReleaseNotes() {
        ReleaseNotesWindowController.shared.show()
    }

    @objc func showAcknowledgments() {
        AcknowledgmentsWindowController.shared.show()
    }

    @objc func revealLog() {
        Log.flush()
        NSWorkspace.shared.activateFileViewerSelecting([Log.url])
    }

    @objc private func systemColorsChanged(_ note: Notification) {
        systemAccentItem?.image = swatch(.controlAccentColor)
        for vc in Accounts.all { vc.systemColorsChanged() }
    }

    private func keyDeck() -> ViewController? {
        guard let key = NSApp.keyWindow else { return nil }
        return Accounts.all.first { $0.view.window === key }
    }

    private func keyCompose() -> ComposeWindowController? {
        guard let key = NSApp.keyWindow else { return nil }
        return Accounts.all.compactMap(\.activeComposer).first { $0.isOpen && $0.window === key }
    }

    private func keyLightbox() -> MediaLightboxController? {
        guard let key = NSApp.keyWindow else { return nil }
        return Accounts.all.compactMap(\.activeLightbox).first { $0.isVisible && $0.window === key }
    }

    private func keyWebComposeDeck() -> ViewController? {
        if let deck = keyDeck(), deck.pageState["composing"] as? Bool == true { return deck }
        if let key = NSApp.keyWindow,
           let deck = Accounts.all.first(where: { $0.activeWebComposeWindow === key }),
           deck.pageState["webComposing"] as? Bool == true {
            return deck
        }
        return nil
    }

    @objc func saveActiveDocument(_ sender: Any?) {
        if let lb = keyLightbox() {
            lb.saveCurrent()
        } else if let compose = keyCompose() {
            compose.saveDraft(sender)
        } else if let deck = keyWebComposeDeck() {
            deck.command("saveDraft")
        }
    }

    @objc func toggleComposeBold(_ sender: Any?) {
        if let compose = keyCompose() {
            compose.toggleBold(sender)
        } else if let deck = keyWebComposeDeck(), deck.pageState["composeTextFocused"] as? Bool == true {
            deck.command("style:bold")
        }
    }

    @objc func toggleComposeItalic(_ sender: Any?) {
        if let compose = keyCompose() {
            compose.toggleItalic(sender)
        } else if let deck = keyWebComposeDeck(), deck.pageState["composeTextFocused"] as? Bool == true {
            deck.command("style:italic")
        }
    }

    @objc func performFind(_ sender: Any?) {
        if let deck = keyDeck() {
            deck.command("find")
        } else {
            NSApp.sendAction(#selector(NSTextView.performFindPanelAction(_:)), to: nil, from: sender)
        }
    }

    @objc func performFindNext(_ sender: Any?) {
        if let deck = keyDeck() {
            deck.command("findNext")
        } else {
            NSApp.sendAction(#selector(NSTextView.performFindPanelAction(_:)), to: nil, from: sender)
        }
    }

    @objc func performFindPrevious(_ sender: Any?) {
        if let deck = keyDeck() {
            deck.command("findPrev")
        } else {
            NSApp.sendAction(#selector(NSTextView.performFindPanelAction(_:)), to: nil, from: sender)
        }
    }

    @objc func performFindSelection(_ sender: Any?) {
        if let deck = keyDeck() {
            deck.command("findSelection")
        } else {
            NSApp.sendAction(#selector(NSTextView.performFindPanelAction(_:)), to: nil, from: sender)
        }
    }

    private static let postSelectionCommands: Set<String> = [
        "reply", "repost", "quote", "like", "bookmark", "open", "browser", "copyLink", "profile",
    ]
    private static let deckOnlyCommands: Set<String> = [
        "reply", "repost", "quote", "like", "bookmark", "open", "browser", "quicklook", "copyLink", "profile",
        "addColumn", "removeColumn", "colMenu", "moveCol:left", "moveCol:right", "clearAll", "muteAlerts",
        "bigger", "smaller", "actual", "markRead", "top",
    ]

    /// Theme checkmarks and context-sensitive menu validation follow the key
    /// window and what the page reports.
    @objc func validateMenuItem(_ item: NSMenuItem) -> Bool {
        if item.action == #selector(checkForUpdates) { return Updater.shared.canCheck }
        if item.action == #selector(saveActiveDocument(_:)) {
            if keyLightbox() != nil {
                item.title = "Save Media…"
                return true
            }
            item.title = "Save Draft"
            if let compose = keyCompose() { return compose.canSaveDraft }
            return keyWebComposeDeck() != nil
        }
        if item.action == #selector(toggleComposeBold(_:)) || item.action == #selector(toggleComposeItalic(_:)) {
            let style: ComposeStyle = item.action == #selector(toggleComposeBold(_:)) ? .bold : .italic
            if let compose = keyCompose() {
                let enabled = compose.canFormat(style)
                item.state = enabled && compose.hasStyle(style) ? .on : .off
                return enabled
            }
            item.state = .off
            return keyWebComposeDeck()?.pageState["composeTextFocused"] as? Bool == true
        }
        if item.action == #selector(fitWindowToColumns) {
            guard let win = NSApp.keyWindow as? SweeterWindow else { return false }
            return win.fitContentWidth > 0 && !win.styleMask.contains(.fullScreen)
        }
        if item.action == #selector(performFind(_:)) || item.action == #selector(performFindNext(_:))
            || item.action == #selector(performFindPrevious(_:)) || item.action == #selector(performFindSelection(_:)) {
            if let deck = keyDeck() {
                if item.action == #selector(performFindNext(_:)) || item.action == #selector(performFindPrevious(_:)) {
                    return deck.pageState["finding"] as? Bool == true
                }
                return true
            }
            guard let target = NSApp.target(forAction: #selector(NSTextView.performFindPanelAction(_:)), to: nil, from: item) else {
                return false
            }
            if let validator = target as? NSUserInterfaceValidations {
                return validator.validateUserInterfaceItem(item)
            }
            if let validator = target as? NSMenuItemValidation {
                return validator.validateMenuItem(item)
            }
            return true
        }
        if item.action == #selector(switchAccount) {
            item.title = Accounts.other.map { "Switch to " + $0.account.name } ?? Self.switchTitle
            return Accounts.other != nil
        }
        if item.action == #selector(toggleLogin) { item.state = SMAppService.mainApp.status == .enabled ? .on : .off }
        if item.tag == 1, let command = item.representedObject as? String {
            let skin = ViewController.shared?.pageState["skin"] as? String
            item.state = command == "skin:" + (skin ?? "") ? .on : .off
        }
        if item.tag == 2, let command = item.representedObject as? String {
            let accent = ViewController.shared?.pageState["accent"] as? String ?? "blue"
            item.state = command == "accent:" + accent ? .on : .off
            // Accent colors belong to the Classic theme.
            return (ViewController.shared?.pageState["theme"] as? String ?? "classic") == "classic"
        }
        if item.tag == 7, let command = item.representedObject as? String {
            let theme = ViewController.shared?.pageState["theme"] as? String ?? "classic"
            item.state = command == "theme:" + theme ? .on : .off
        }
        if item.tag == 3 {
            guard let deck = keyDeck() else { return false }
            return deck.pageState["filtersEnabled"] as? Bool ?? false
        }
        if item.tag == 4, let command = item.representedObject as? String {
            let fit = ViewController.shared?.pageState["fit"] as? String ?? "fill"
            item.state = command == "fit:" + fit ? .on : .off
        }
        if item.tag == 5 { item.state = ViewController.shared?.pageState["alertsMuted"] as? Bool == true ? .on : .off }
        if item.tag == 6 { item.state = ViewController.shared?.pageState["snap"] as? Bool == true ? .on : .off }
        if item.tag == 8, let command = item.representedObject as? String {
            guard let deck = keyDeck() else { item.state = .off; return false }
            let cur = deck.pageState["colWidth"] as? Int ?? 0
            item.state = command == "colWidth:\(cur)" ? .on : .off
            return deck.pageState["filtersEnabled"] as? Bool ?? false
        }
        if let command = item.representedObject as? String, Self.deckOnlyCommands.contains(command) {
            guard let deck = keyDeck() else { return false }
            if Self.postSelectionCommands.contains(command) {
                return deck.pageState["hasSelection"] as? Bool ?? false
            }
            if command == "quicklook" {
                return deck.pageState["hasQuickLook"] as? Bool ?? false
            }
            return true
        }
        return true
    }

    @IBAction func newDocument(_ sender: Any?) {
        newPost()
    }

    @objc func showMain() {
        ViewController.shared?.showWindow()
    }

    @objc func newPost() {
        ViewController.shared?.compose()
    }

    @objc func reloadXPro() {
        ViewController.shared?.reloadXPro()
    }

    // MARK: - Open at Login

    @objc func toggleLogin() {
        do {
            if SMAppService.mainApp.status == .enabled {
                try SMAppService.mainApp.unregister()
            } else {
                try SMAppService.mainApp.register()
            }
        } catch {
            Log.write("open at login: \(error.localizedDescription)")
        }
        refreshLoginState()
    }

    func refreshLoginState() {
        loginItem?.state = SMAppService.mainApp.status == .enabled ? .on : .off
    }

    // MARK: - Global hotkeys

    func registerHotKeys() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), hotKeyHandler, 1, &spec, nil, nil)
        register(Self.showHideHotKey, id: 1)
        register(Self.newPostHotKey, id: 2)
    }

    private func register(_ hk: (key: Int, mods: Int, label: String), id: UInt32) {
        var ref: EventHotKeyRef?
        let hotKeyID = EventHotKeyID(signature: OSType(0x5357_5452), id: id) // 'SWTR'
        let status = RegisterEventHotKey(UInt32(hk.key), UInt32(hk.mods), hotKeyID, GetApplicationEventTarget(), 0, &ref)
        if status != noErr { Log.write("hotkey \(hk.label) not registered (\(status))") }
        hotKeyRefs.append(ref)
    }

    @objc func hotKeyPressed(_ note: Notification) {
        switch note.userInfo?["id"] as? UInt32 {
        case 1: Accounts.toggle()
        case 2: ViewController.shared?.compose()
        default: break
        }
    }

    // MARK: - Notifications

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        let info = response.notification.request.content.userInfo.reduce(into: [String: String]()) { out, pair in
            if let k = pair.key as? String, let v = pair.value as? String { out[k] = v }
        }
        let action = response.actionIdentifier
        DispatchQueue.main.async { Self.answer(info, action) }
        completionHandler()
    }

    /// An alert was clicked, or its Like or Reply: done by the account that
    /// alerted, whichever is in front (an alert from before accounts had
    /// names is the first's). An account removed since does nothing.
    static func answer(_ info: [String: String], _ action: String) {
        let url = info["url"] ?? ""
        let key = info["key"] ?? ""
        // The column that alerted and the post’s block, then its URL.
        let target = (info["column"] ?? "") + "\n" + key + "\n" + url
        guard let vc = Accounts.with(id: info["account"] ?? "") else { return }
        if action != "like" { vc.showWindow() }
        // After a quit or a reload the page needs a moment first.
        vc.whenMounted {
            switch action {
            case "like": vc.command("notifyLike:" + target)
            case "reply": vc.command("notifyReply:" + target)
            default: if !url.isEmpty || !key.isEmpty { vc.command("openPost:" + target) }
            }
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}

extension AppDelegate: NSMenuDelegate {
    func menuWillOpen(_ menu: NSMenu) {
        if menu === statusItem?.menu { refreshLoginState() }
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        if accountMenus.contains(where: { $0 === menu }) { return fillAccounts(menu) }
        if menu === filterMenu {
            menu.removeAllItems()
            let filters = ViewController.shared?.pageState["filters"] as? [[String: Any]] ?? []
            for (i, f) in filters.enumerated() {
                let item = menuItem(f["title"] as? String ?? "Filter", "filter:\(i + 1)", "", [], nil)
                item.tag = 3
                item.state = f["on"] as? Bool == true ? .on : .off
                menu.addItem(item)
            }
            menu.addItem(.separator())
            let clear = menuItem("Clear Filters", "filter:0", "", [], nil)
            clear.tag = 3
            menu.addItem(clear)
            menu.addItem(menuItem("Edit Filters…", "prefs:filters", "", [], nil))
            return
        }
        guard menu === goMenu else { return }
        menu.removeAllItems()
        menu.addItem(menuItem("Back", "back", "[", [.command], "chevron.backward"))
        menu.addItem(.separator())
        menu.addItem(menuItem("Next Unread", "nextUnread", "j", [.command], "arrow.down.circle"))
        menu.addItem(menuItem("Previous Unread", "nextUnread:back", "j", [.command, .shift], "arrow.up.circle"))
        menu.addItem(.separator())
        // x.com's own pages, in a window (app.js X_AREAS has the same list).
        for (title, path, symbol) in Self.xAreas { menu.addItem(menuItem(title, "xpage:" + path, "", [], symbol)) }
        menu.addItem(.separator())
        // Decks, from X Pro’s own deck list (⌥⌘1 to ⌥⌘9).
        let decks = ViewController.shared?.pageState["decks"] as? [[String: Any]] ?? []
        if !decks.isEmpty {
            menu.addItem(.sectionHeader(title: "Decks"))
            for (i, deck) in decks.prefix(9).enumerated() {
                let item = menuItem(deck["title"] as? String ?? "Deck", "deck:\(i + 1)", String(i + 1), [.command, .option], nil)
                item.state = deck["active"] as? Bool == true ? .on : .off
                menu.addItem(item)
            }
            menu.addItem(menuItem("New Deck…", "deckAction:new", "", [], "plus.square.on.square"))
            menu.addItem(menuItem("Edit Deck…", "deckAction:edit", "", [], "pencil"))
            menu.addItem(menuItem("Manage Decks…", "deckAction:manage", "", [], "square.stack"))
            menu.addItem(menuItem("All Decks…", "overview", "", [], "rectangle.3.group"))
            menu.addItem(.separator())
        }
        // Groups of this deck’s columns (Sweeter only), ⌃⌘0 to ⌃⌘9.
        let groups = ViewController.shared?.pageState["groups"] as? [[String: Any]] ?? []
        if groups.count > 1 {
            menu.addItem(.sectionHeader(title: "Groups"))
            for (i, g) in groups.prefix(10).enumerated() {
                let item = menuItem(g["title"] as? String ?? "Group", "group:\(i)", String(i), [.command, .control], nil)
                item.state = g["active"] as? Bool == true ? .on : .off
                menu.addItem(item)
            }
            menu.addItem(.separator())
        }
        let titles = ViewController.shared?.pageState["columns"] as? [String] ?? []
        if titles.isEmpty {
            let empty = NSMenuItem(title: "No Columns Yet", action: nil, keyEquivalent: "")
            empty.isEnabled = false
            menu.addItem(empty)
            return
        }
        menu.addItem(.sectionHeader(title: "Columns"))
        for (i, title) in titles.prefix(9).enumerated() {
            menu.addItem(menuItem(title, "column:\(i + 1)", String(i + 1), [.command], nil))
        }
    }
}

/// Anonymous usage counts through TelemetryDeck. Only a build made with an
/// App ID sends anything (scripts/local.env sets it; a source build has
/// none), and nothing while Usage Data is off in Settings. The SDK counts
/// new installs and sessions; the page adds a few named events (signal).
enum Telemetry {
    private static let appID = (Bundle.main.object(forInfoDictionaryKey: "SweeterTelemetryAppID") as? String ?? "").trimmingCharacters(in: .whitespaces)
    /// The organization's namespace (Dashboard ▸ Set Up App, next to the App
    /// ID): where TelemetryDeck stores the app's signals.
    private static let namespace = (Bundle.main.object(forInfoDictionaryKey: "SweeterTelemetryNamespace") as? String ?? "").trimmingCharacters(in: .whitespaces)

    /// At launch, unless the saved settings turned it off.
    static func start() {
        let settings = NativeStorage.shared.get(["settings"])["settings"] as? [String: Any] ?? [:]
        noteLook(settings)
        setEnabled(settings["telemetry"] as? Bool != false)
    }

    /// Sent with every signal (the SDK's defaultParameters): the theme and
    /// appearance, from the saved settings at launch, then from each state
    /// the page reports. The SDK reads them off the main thread.
    nonisolated private static let look = OSAllocatedUnfairLock(initialState: [String: String]())

    static func noteLook(_ settings: [String: Any]) {
        let now = ["theme": settings["theme"] as? String ?? "classic", "appearance": settings["skin"] as? String ?? "light"]
        look.withLock { $0 = now }
    }

    /// The SDK's live settings: the same object it was given, so turning
    /// Usage Data off later silences it (its own signals too).
    private static var config: TelemetryDeck.Config?

    static func setEnabled(_ on: Bool) {
        guard !appID.isEmpty else { return }
        if let config {
            config.analyticsDisabled = !on
            return
        }
        guard on else { return }
        let c = TelemetryDeck.Config(appID: appID, namespace: namespace.isEmpty ? nil : namespace)
        c.defaultParameters = { look.withLock { $0 } }
        // The build-safari.sh install (the developer’s own) counts as a test.
        if (Bundle.main.object(forInfoDictionaryKey: "SweeterTelemetryTestMode") as? String) == "YES" { c.testMode = true }
        config = c
        TelemetryDeck.initialize(config: c)
    }

    static func signal(_ name: String, _ parameters: [String: String]) {
        guard let config, !config.analyticsDisabled else { return }
        // A warning Sweeter showed (its key, without names or links) goes to
        // TelemetryDeck's Errors view.
        if name == "Sweeter.problem" {
            guard let id = parameters["id"], !id.isEmpty else { return }
            TelemetryDeck.errorOccurred(id: id, category: .appState)
            return
        }
        TelemetryDeck.signal(name, parameters: parameters)
    }
}
