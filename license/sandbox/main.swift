// The app's own Licensing.swift and Purchase.swift, without the app: run.sh
// points them at this Mac, a test Keychain entry and no windows.
import AppKit
setvbuf(stdout, nil, _IONBF, 0)
enum Log { static func write(_ s: String) { print("LOG", s) } }
enum Test { @MainActor static func shown(_ a: NSAlert) -> Bool { print("ALERT", a.messageText); return false } }
func nap(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
Task { @MainActor in
  let K = Licensing.Keychain.self; let all = [K.license, K.trial, K.pending, K.early]; for a in all { K.remove(a) }
  func check(_ n: String, _ v: Bool) { print(v ? "ok   " : "WRONG", n) }
  // Existing users.
  let day = 86400.0, now = Date(), cut = now
  let ms = { (d: Date) -> [String: Any] in ["firstOpenAt": d.timeIntervalSince1970 * 1000] }
  check("no settings: new", !Licensing.usedWhileFree(nil, until: cut) && !Licensing.usedWhileFree([:], until: cut))
  check("opened before the paid release", Licensing.usedWhileFree(ms(now - day), until: cut))
  check("opened after it", !Licensing.usedWhileFree(ms(now + day), until: cut))
  check("from before 0.19", Licensing.usedWhileFree(["welcomed": 1], until: cut))
  check("a new user gets the trial", !Licensing.early(edition: 1, settings: { nil }))
  if case .trial = Licensing.trial(now: now) {} else { print("WRONG no trial") }
  check("in the trial, own settings don't make it free", !Licensing.early(edition: 1, settings: { ms(now) }))
  K.remove(K.trial)
  check("an existing user is recognized", Licensing.early(edition: 1, settings: { ms(now - day) }))
  check("and stays so without settings", Licensing.early(edition: 1, settings: { nil }) && Licensing.entitlement() == .early && Licensing.entitlement().unlocked)
  check("not for version 2", !Licensing.early(edition: 2, settings: { ms(now - day) }))
  for a in all { K.remove(a) }
  // A purchase.
  let P = Purchase.shared
  P.start(); P.start()
  for _ in 0..<60 { await nap(1); if case .licensed = Licensing.entitlement() { break } }
  if case .licensed(let l) = Licensing.entitlement() { print("LICENSED edition", l.edition, "id", l.id.count) } else { print("NOT LICENSED") }
  check("nothing pending", K.get(K.pending) == nil)
  for a in all { K.remove(a) }; exit(0)
}
RunLoop.main.run()
