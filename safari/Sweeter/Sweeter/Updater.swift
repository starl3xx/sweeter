//
//  Updater.swift
//  Sweeter
//
//  Updates, through Sparkle: it reads the feed attached to the latest GitHub
//  release (SUFeedURL), checks that a download carries Sweeter's signature
//  (SUPublicEDKey), replaces the app and opens it again. The windows are
//  Sparkle's own. The page draws the settings and the sidebar's update
//  button; Sparkle keeps the choices, so the page asks for them (state).
//  Safari has no part in this: the extension there checks for itself.
//

import Cocoa
import Sparkle

final class Updater: NSObject, SPUUpdaterDelegate {
    static let shared = Updater()

    private lazy var controller = SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: self, userDriverDelegate: nil)
    private var updater: SPUUpdater { controller.updater }
    private var watch: NSKeyValueObservation?
    /// The newer version this launch's last check found, "" for none; nil
    /// before a check (the page then keeps what it knew).
    private var latest: String?

    /// At launch. The daily check starts out as it was set before Sparkle
    /// (the page's updateCheck); from then on Sparkle remembers it.
    func start() {
        let defaults = UserDefaults.standard
        if !defaults.bool(forKey: "SweeterUpdaterStarted") {
            defaults.set(true, forKey: "SweeterUpdaterStarted")
            let settings = NativeStorage.shared.get(["settings"])["settings"] as? [String: Any] ?? [:]
            if settings["updateCheck"] as? Bool == false { updater.automaticallyChecksForUpdates = false }
        }
        controller.startUpdater()
        // Sparkle's own window has a box for this too.
        watch = updater.observe(\.automaticallyDownloadsUpdates) { _, _ in
            Task { @MainActor in Updater.shared.tellPage() }
        }
    }

    /// Check for Updates…: Sparkle's window, whatever it finds.
    func check() {
        NSApp.activate()
        controller.checkForUpdates(nil)
    }

    var canCheck: Bool { updater.canCheckForUpdates }

    func set(checks: Bool?, installs: Bool?) {
        if let checks, checks != updater.automaticallyChecksForUpdates { updater.automaticallyChecksForUpdates = checks }
        if let installs, installs != updater.automaticallyDownloadsUpdates { updater.automaticallyDownloadsUpdates = installs }
    }

    /// What the page shows.
    var state: [String: Any] {
        var out: [String: Any] = ["checks": updater.automaticallyChecksForUpdates, "installs": updater.automaticallyDownloadsUpdates]
        if let latest { out["latest"] = latest }
        return out
    }

    private func tellPage() {
        guard let data = try? JSONSerialization.data(withJSONObject: state), let json = String(data: data, encoding: .utf8) else { return }
        for vc in Accounts.all { vc.command("updates:" + json) }
    }

    // MARK: - SPUUpdaterDelegate

    func updater(_ updater: SPUUpdater, didFindValidUpdate item: SUAppcastItem) {
        Log.write("update found: \(item.displayVersionString)")
        latest = item.displayVersionString
        tellPage()
    }

    func updaterDidNotFindUpdate(_ updater: SPUUpdater, error: Error) {
        latest = ""
        tellPage()
    }

    func updater(_ updater: SPUUpdater, didAbortWithError error: Error) {
        // "No update" ends here as well, and is not a problem.
        guard (error as NSError).code != Int(SUError.noUpdateError.rawValue) else { return }
        Log.write("update stopped: \(error.localizedDescription)")
    }
}
