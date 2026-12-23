import Foundation

/// A link's preview card for the compose window, read from the linked page
/// itself: its own preview tags (og: and twitter:) from the start of the
/// page, and its image as a data: URL (X's page allows no other image host).
/// No cookies, no cache, and only public web hosts: never X's own hosts
/// (Sweeter sends X nothing of its own) and never the local network.
enum LinkCard {
    nonisolated private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieAcceptPolicy = .never
        c.httpShouldSetCookies = false
        c.urlCache = nil
        c.timeoutIntervalForRequest = 10
        c.timeoutIntervalForResource = 20
        return URLSession(configuration: c)
    }()

    /// The URL, when Sweeter may load it: http(s) to a named public host.
    nonisolated static func allowed(_ s: String) -> URL? {
        guard s.count <= 2000, let url = URL(string: s), let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http", url.user == nil, url.password == nil,
              var host = url.host?.lowercased() else { return nil }
        // "x.com." is x.com: a trailing dot only makes the name absolute.
        while host.hasSuffix(".") { host.removeLast() }
        guard host.contains("."), !host.hasPrefix(".") else { return nil }
        // An address rather than a name (IPv4 in any notation, or IPv6) could
        // be on the local network.
        if host.contains(":") || host.split(separator: ".").allSatisfy({ $0.range(of: "^(0x[0-9a-f]*|[0-9]+)$", options: .regularExpression) != nil }) { return nil }
        for local in ["local", "localhost", "internal", "lan", "home.arpa"] where host.hasSuffix("." + local) { return nil }
        for x in ["x.com", "twitter.com", "t.co"] where host == x || host.hasSuffix("." + x) { return nil }
        return url
    }

    /// The card: url, host, title, site and image (a data: URL or "").
    nonisolated static func fetch(_ url: URL) async -> [String: String]? {
        var req = URLRequest(url: url)
        req.setValue("text/html,application/xhtml+xml", forHTTPHeaderField: "Accept")
        guard let (data, http) = await read(req, limit: 400_000, untilHeadEnds: true),
              (http.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased().contains("html") else { return nil }
        let base = http.url ?? url
        let tags = metaTags(String(decoding: data, as: UTF8.self))
        let title = tags["og:title"] ?? tags["twitter:title"] ?? tags["<title>"] ?? ""
        var image = ""
        if let ref = tags["og:image:secure_url"] ?? tags["og:image"] ?? tags["og:image:url"] ?? tags["twitter:image"] ?? tags["twitter:image:src"],
           let iu = URL(string: ref.trimmingCharacters(in: .whitespaces), relativeTo: base)?.absoluteURL,
           let ok = allowed(iu.absoluteString) {
            image = await dataURL(ok) ?? ""
        }
        if title.isEmpty && image.isEmpty { return nil }
        return [
            "url": base.absoluteString,
            "host": base.host ?? "",
            "title": String(title.prefix(300)),
            "site": String((tags["og:site_name"] ?? "").prefix(100)),
            "image": image,
            // X draws a page that asks for summary_large_image as a big
            // card, the picture across the post; anything else, small.
            "large": (tags["twitter:card"] ?? "").lowercased() == "summary_large_image" ? "1" : "",
        ]
    }

    /// An image, as a data: URL: JPEG, PNG, WebP or GIF, 1.5 MB at most.
    nonisolated private static func dataURL(_ url: URL) async -> String? {
        var req = URLRequest(url: url)
        req.setValue("image/*", forHTTPHeaderField: "Accept")
        guard let (data, http) = await read(req, limit: 1_500_000, untilHeadEnds: false),
              let type = http.value(forHTTPHeaderField: "Content-Type")?.split(separator: ";").first.map({ $0.trimmingCharacters(in: .whitespaces).lowercased() }),
              ["image/jpeg", "image/png", "image/webp", "image/gif"].contains(type) else { return nil }
        return "data:" + type + ";base64," + data.base64EncodedString()
    }

    /// A 2xx response's body, up to `limit` bytes. Over the limit, an HTML
    /// page keeps its start and an image is refused. A redirect is followed
    nonisolated private static let metaRegex = try! NSRegularExpression(pattern: "<meta\\s[^>]*>", options: [.caseInsensitive])
    nonisolated private static let attrRegex = try! NSRegularExpression(pattern: "([a-zA-Z:_-]+)\\s*=\\s*(\"[^\"]*\"|'[^']*'|[^\\s>\"']+)")
    nonisolated private static let titleRegex = try! NSRegularExpression(pattern: "<title[^>]*>([^<]*)</title>", options: [.caseInsensitive])
    nonisolated private static let numEntityRegex = try! NSRegularExpression(pattern: "&#(x?)([0-9a-fA-F]{1,6});")

    /// Reads up to `limit` bytes in network chunks (and stops early at </head>
    /// for HTML), following redirects only to a host `allowed` accepts.
    nonisolated private static func read(_ req: URLRequest, limit: Int, untilHeadEnds: Bool) async -> (Data, HTTPURLResponse)? {
        let reader = ChunkReader(limit: limit, untilHeadEnds: untilHeadEnds)
        return await reader.run(req, on: session)
    }

    /// Streams network chunks instead of byte-by-byte AsyncBytes iteration and
    /// cancels as soon as `limit` or case-insensitive `</head>` is reached.
    private final class ChunkReader: NSObject, URLSessionDataDelegate, @unchecked Sendable {
        private let limit: Int
        private let untilHeadEnds: Bool
        private var response: HTTPURLResponse?
        private var data = Data()
        private var continuation: CheckedContinuation<(Data, HTTPURLResponse)?, Never>?
        private var done = false

        nonisolated init(limit: Int, untilHeadEnds: Bool) {
            self.limit = limit
            self.untilHeadEnds = untilHeadEnds
        }

        nonisolated func run(_ req: URLRequest, on session: URLSession) async -> (Data, HTTPURLResponse)? {
            await withCheckedContinuation { cont in
                self.continuation = cont
                let task = session.dataTask(with: req)
                task.delegate = self
                task.resume()
            }
        }

        nonisolated private func finish(_ result: (Data, HTTPURLResponse)?) {
            guard !done else { return }
            done = true
            let cont = continuation
            continuation = nil
            cont?.resume(returning: result)
        }

        nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            if let url = request.url, LinkCard.allowed(url.absoluteString) != nil {
                var next = request
                next.httpShouldHandleCookies = false
                completionHandler(next)
            } else {
                completionHandler(nil)
            }
        }

        nonisolated func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                completionHandler(.cancel)
                finish(nil)
                return
            }
            if let n = http.value(forHTTPHeaderField: "Content-Length").flatMap(Int.init), n > limit, !untilHeadEnds {
                completionHandler(.cancel)
                finish(nil)
                return
            }
            self.response = http
            completionHandler(.allow)
        }

        nonisolated func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive chunk: Data) {
            guard !done else { return }
            let prevCount = data.count
            data.append(chunk)
            if data.count > limit {
                dataTask.cancel()
                if untilHeadEnds, let http = response {
                    data.removeSubrange(limit..<data.count)
                    finish((data, http))
                } else {
                    finish(nil)
                }
                return
            }
            if untilHeadEnds, let http = response {
                // Only scan the newly arrived window (+7 bytes overlap for "</head>").
                let start = max(0, prevCount - 7)
                if let slice = String(data: data[start..<data.count], encoding: .isoLatin1),
                   slice.range(of: "</head>", options: .caseInsensitive) != nil {
                    dataTask.cancel()
                    finish((data, http))
                }
            }
        }

        nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
            guard !done else { return }
            if error == nil, let http = response {
                finish((data, http))
            } else {
                finish(nil)
            }
        }
    }

    /// The page's <meta property|name content> values, first one wins, keyed
    /// by their lowercased name, plus its <title> as "<title>".
    nonisolated static func metaTags(_ html: String) -> [String: String] {
        var out: [String: String] = [:]
        let ns = html as NSString
        for m in metaRegex.matches(in: html, range: NSRange(location: 0, length: ns.length)) {
            let tag = ns.substring(with: m.range) as NSString
            var a: [String: String] = [:]
            for p in attrRegex.matches(in: tag as String, range: NSRange(location: 0, length: tag.length)) {
                var v = tag.substring(with: p.range(at: 2))
                if v.hasPrefix("\"") || v.hasPrefix("'") { v = String(v.dropFirst().dropLast()) }
                a[tag.substring(with: p.range(at: 1)).lowercased()] = v
            }
            guard let key = (a["property"] ?? a["name"])?.lowercased(), let content = a["content"], out[key] == nil else { continue }
            let v = decode(content).trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty { out[key] = v }
        }
        if let t = titleRegex.firstMatch(in: html, range: NSRange(location: 0, length: ns.length)) {
            let v = decode(ns.substring(with: t.range(at: 1))).trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty { out["<title>"] = v }
        }
        return out
    }

    /// HTML character references in an attribute or a title.
    nonisolated static func decode(_ s: String) -> String {
        guard s.contains("&") else { return s }
        var out = s
        for (k, v) in [("&quot;", "\""), ("&#39;", "'"), ("&#x27;", "'"), ("&apos;", "'"), ("&lt;", "<"), ("&gt;", ">"), ("&nbsp;", " ")] { out = out.replacingOccurrences(of: k, with: v) }
        for m in numEntityRegex.matches(in: out, range: NSRange(location: 0, length: (out as NSString).length)).reversed() {
            let ns = out as NSString
            let hex = ns.substring(with: m.range(at: 1)) == "x"
            if let n = UInt32(ns.substring(with: m.range(at: 2)), radix: hex ? 16 : 10), let u = Unicode.Scalar(n) {
                out = ns.replacingCharacters(in: m.range, with: String(Character(u)))
            }
        }
        return out.replacingOccurrences(of: "&amp;", with: "&")
    }

    /// Follows a redirect only to a host `allowed` accepts.
    private final class Redirects: NSObject, URLSessionTaskDelegate {
        nonisolated static let shared = Redirects()
        nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(request.url.flatMap { LinkCard.allowed($0.absoluteString) } != nil ? request : nil)
        }
    }
}
