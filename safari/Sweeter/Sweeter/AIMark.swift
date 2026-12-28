//
//  AIMark.swift
//  Sweeter
//
//  Whether a photo or video says it was made with AI: its Content Credentials
//  (a C2PA manifest), as extension/src/lib/aimark.js reads them for the web
//  window. The rules and their reasons are there; the two must agree.
//

import Foundation

nonisolated enum AIMark {
    private static let sources = ["algorithmicMedia", "compositeSynthetic", "compositeWithTrainedAlgorithmicMedia", "trainedAlgorithmicMedia"].map { Data(("digitalsourcetype/" + $0).utf8) }
    /// Tools X lets by, in lower case.
    private static let letBy = ["adobe photoshop", "adobe firefly", "canva ai"]
    private static let store = Data("jumdc2pa".utf8)
    private static let videoMost = 0x9600000
    private static let videoHead = 0x1000000

    static func told(_ source: (data: Data?, url: URL?), video: Bool, size: Int) -> Bool {
        if video, size > videoMost { return false }
        guard let b = try? ComposeMedia.readBytes(data: source.data, url: source.url) else { return false }
        return told(video ? Data(b.prefix(videoHead)) : b)
    }

    static func told(_ file: Data) -> Bool {
        let jpeg = file.starts(with: [0xff, 0xd8])
        guard let m = manifest(jpeg ? jpegBoxes(file) : file), sources.contains(where: { m.range(of: $0) != nil }) else { return false }
        var from = m.startIndex
        while let r = m.range(of: Data("softwareAgent".utf8), in: from ..< m.endIndex) {
            let next = String(decoding: m[r.upperBound ..< min(m.endIndex, r.upperBound + 140)], as: UTF8.self).lowercased()
            if letBy.contains(where: next.contains) { return false }
            from = r.upperBound
        }
        return true
    }

    private static func u32(_ b: Data, _ at: Data.Index) -> Int {
        b[at ..< at + 4].reduce(0) { $0 << 8 | Int($1) }
    }

    /// A JPEG holds it in pieces (APP11), each with a header of its own: joined.
    private static func jpegBoxes(_ b: Data) -> Data {
        var out = Data()
        var at = b.startIndex + 2
        while at + 4 <= b.endIndex, b[at] == 0xff {
            let mark = b[at + 1]
            if mark == 0xff {
                at += 1
                continue
            }
            if mark == 0xda || mark == 0xd9 { break }
            let end = max(at + 4, min(b.endIndex, at + 2 + Int(b[at + 2]) << 8 + Int(b[at + 3])))
            if mark == 0xeb, end - at > 20, b[at + 4] == 0x4a, b[at + 5] == 0x50 {
                out.append(b[(at + (u32(b, at + 8) == 1 ? 12 : 20)) ..< end])
            }
            at = end
        }
        return out
    }

    private static func manifest(_ b: Data) -> Data? {
        var from = b.startIndex
        while let r = b.range(of: store, in: from ..< b.endIndex) {
            let at = r.lowerBound
            if at - b.startIndex >= 12, b[at - 8 ..< at - 4].elementsEqual("jumb".utf8) {
                return b[at - 12 ..< min(b.endIndex, at - 12 + max(12, u32(b, at - 12)))]
            }
            from = r.upperBound
        }
        return nil
    }
}
