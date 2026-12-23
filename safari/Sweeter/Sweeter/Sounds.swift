//
//  Sounds.swift
//  Sweeter
//
//  Optional Tapbots-style tactile sound cues, synthesized lazily in memory as
//  tiny 44.1 kHz 16-bit PCM WAV buffers and played via NSSound so they follow
//  macOS's Sound Effects output device, volume, and mute state with zero disk
//  I/O and zero memory overhead until enabled.
//

import Cocoa
import Foundation

@MainActor
final class Sounds {
    static let shared = Sounds()

    enum Cue: String, CaseIterable {
        case postSent
        case like
        case bookmark
        case tick
        case alert
    }

    private var cache: [Cue: Data] = [:]
    private var lastPlayed: [Cue: TimeInterval] = [:]
    private var active: [NSSound] = []

    func play(_ name: String) {
        guard let cue = Cue(rawValue: name) else { return }
        play(cue)
    }

    func play(_ cue: Cue) {
        let now = ProcessInfo.processInfo.systemUptime
        if let prev = lastPlayed[cue], now - prev < 0.045 { return }
        lastPlayed[cue] = now

        let data = cache[cue] ?? {
            let built = Self.synthesize(cue)
            cache[cue] = built
            return built
        }()
        guard let sound = NSSound(data: data) else { return }
        // Keep playing instances alive briefly until finished, capped cleanly.
        active.removeAll { !$0.isPlaying }
        if active.count >= 4 { active.removeFirst() }
        sound.volume = Self.gain(for: cue)
        sound.play()
        active.append(sound)
    }

    private static func gain(for cue: Cue) -> Float {
        switch cue {
        case .postSent: return 0.42
        case .like: return 0.34
        case .bookmark: return 0.32
        case .tick: return 0.24
        case .alert: return 0.36
        }
    }

    // MARK: - Lightweight PCM Synthesis

    private static let sampleRate: Double = 44_100

    private static func synthesize(_ cue: Cue) -> Data {
        switch cue {
        case .postSent:
            // Warm ascending marimba two-note chirp (C6 -> G6).
            return wavData(duration: 0.21) { t in
                let n1 = tone(t, start: 0.0, freq: 1046.5, decay: 26, overtone: 0.22)
                let n2 = tone(t, start: 0.055, freq: 1567.98, decay: 18, overtone: 0.18)
                return (n1 * 0.75 + n2 * 0.95) * 0.65
            }
        case .like:
            // Soft upward bubble-pop detent.
            return wavData(duration: 0.075) { t in
                let env = exp(-t * 58) * min(1, t / 0.003)
                let phase = 2 * .pi * (580 * t + 420 * (t - (1 - exp(-t * 55)) / 55))
                return (sin(phase) + 0.18 * sin(phase * 2)) * env * 0.72
            }
        case .bookmark:
            // Warm wooden tap-chime.
            return wavData(duration: 0.095) { t in
                let n1 = tone(t, start: 0.0, freq: 740, decay: 42, overtone: 0.25)
                let n2 = tone(t, start: 0.022, freq: 1108.73, decay: 34, overtone: 0.14)
                return (n1 * 0.65 + n2 * 0.7) * 0.65
            }
        case .tick:
            // Whisper-quiet tactile wood tick.
            return wavData(duration: 0.036) { t in
                let env = exp(-t * 135) * min(1, t / 0.0015)
                let s = sin(2 * .pi * 920 * t) * 0.7 + sin(2 * .pi * 1840 * t) * 0.3
                return s * env * 0.55
            }
        case .alert:
            // Gentle crystalline two-tone chime (E6 -> B6).
            return wavData(duration: 0.24) { t in
                let n1 = tone(t, start: 0.0, freq: 1318.51, decay: 20, overtone: 0.15)
                let n2 = tone(t, start: 0.075, freq: 1975.53, decay: 16, overtone: 0.12)
                return (n1 * 0.7 + n2 * 0.85) * 0.55
            }
        }
    }

    private static func tone(_ t: Double, start: Double, freq: Double, decay: Double, overtone: Double) -> Double {
        let dt = t - start
        guard dt >= 0 else { return 0 }
        let attack = min(1.0, dt / 0.0035)
        let env = attack * exp(-dt * decay)
        let w = 2 * .pi * freq * dt
        return (sin(w) + overtone * sin(w * 2) * exp(-dt * decay * 0.6)) * env
    }

    private static func wavData(duration: Double, sample: (Double) -> Double) -> Data {
        let count = Int(duration * sampleRate)
        let dataBytes = count * 2
        var data = Data(capacity: 44 + dataBytes)

        func put(_ s: String) { data.append(contentsOf: s.utf8) }
        func put32(_ v: UInt32) {
            var le = v.littleEndian
            withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
        }
        func put16(_ v: UInt16) {
            var le = v.littleEndian
            withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
        }

        put("RIFF")
        put32(UInt32(36 + dataBytes))
        put("WAVE")
        put("fmt ")
        put32(16)
        put16(1) // PCM
        put16(1) // mono
        put32(UInt32(sampleRate))
        put32(UInt32(sampleRate) * 2)
        put16(2)
        put16(16)
        put("data")
        put32(UInt32(dataBytes))

        for i in 0..<count {
            let t = Double(i) / sampleRate
            // Smooth 2 ms tail fade to guarantee zero click at buffer end.
            let rem = duration - t
            let tail = rem < 0.002 ? max(0, rem / 0.002) : 1.0
            let v = max(-1.0, min(1.0, sample(t) * tail))
            let pcm = Int16((v * 32767.0).rounded())
            put16(UInt16(bitPattern: pcm))
        }
        return data
    }
}
