# Sweeter Privacy Policy

Last updated: December 24, 2026

Sweeter is a Mac app that gives X Pro a different interface. Starl3xx Labs LLC (“we”, “us”) makes it. Sweeter runs on your Mac, inside the X Pro page you are signed in to. We run no server for Sweeter and have no accounts, so we never see who you are.

## In short

- What you read and post on X stays between your Mac and X. Sweeter never sends it to us.
- Sweeter sends anonymous usage counts through TelemetryDeck. You can turn them off. Sweeter built from source sends none.
- A few features ask other services for public information: GitHub for updates, DexScreener and GeckoTerminal for token prices and logos, PublicNode to tell a wallet from a token, X’s media servers for photos and videos you open and images you save, GIPHY for GIF images, and a page you link in a post, for its preview.
- No ads, no tracking across apps or websites, and we never sell or share data.

## What stays on your Mac

- **Your X sign-in.** You sign in on X’s own pages. Sweeter never reads your password, cookies, or tokens, and never sends them anywhere.
- **A second X account.** If you open one, its sign-in is kept apart from the first account’s, and so are its settings and drafts. So that the menus can name your accounts, Sweeter also saves the @handle of each, on your Mac only. Removing the second account signs it out and deletes all of this for it.
- **What X Pro shows you.** Sweeter reads the timelines the X Pro page loads in your window and draws them in its own columns. That content stays in memory on your Mac, except for the last posts of each column (next point).
- **Your last posts.** So that your columns aren’t empty while X Pro loads, Sweeter saves the 15 newest posts or notifications of each column on your Mac: their text, their authors’ names and @handles, their counts, and the addresses of their pictures and videos. They are in a file in `~/Library/Containers/fun.starl3xx.Sweeter`, and they are never sent anywhere. Sweeter never shows posts saved more than a day ago, and deletes them the next time it opens. Signing out of X deletes them too, and so does removing the second account. To turn this off and delete them: Settings ▸ General ▸ Saved posts.
- **Copies of pictures and files from X.** The part of macOS that shows X Pro in Sweeter keeps them for a while, as a browser does, so they don’t load again each time. To delete them, and the saved posts of every account: Settings ▸ General ▸ Saved posts ▸ Empty Cache. You stay signed in, and your settings and drafts stay.
- **Your drafts on X.** Sweeter reads the drafts X Pro loads into the Drafts column of your deck and lists them in its own Drafts, keeping them in memory only. When you save a draft, Sweeter saves it to X through X Pro’s own composer, as you could there, and adds a Drafts column to your deck if it has none. To turn it off: Settings ▸ Media ▸ Drafts.
- **The people you follow.** So that typing @ in a post can suggest them, Sweeter saves their names, @handles, picture addresses and badges, and whether they follow you, on your Mac only. About once a week, while you are away from the keyboard and mouse, it has X Pro open your Following list and reads it there; X receives that as it would when you open the list yourself. To turn it off and delete the saved list: Settings ▸ Media ▸ @ suggestions.
- **Your settings and drafts.** Settings, filters, mute filters, saved and recent searches, layouts, where you stopped reading in each column, and drafts of posts you haven’t sent (their text, for up to 30 days; attached photos and videos are not saved) are saved on your Mac, in `~/Library/Containers/fun.starl3xx.Sweeter`. Sweeter also keeps a small log of errors there. Neither is sent anywhere.
- **The microphone.** Only X’s own page, in the window Sweeter opens for chats and other x.com pages, can use it, for example to record a voice message or speak in a Space. macOS asks you first, and the page has to ask too. The recording goes to X, as it would from your browser. Sweeter never hears or keeps it.
- **Alerts, Shortcuts, and Spotlight.** Banners for new posts are made on your Mac and shown by macOS. Your column titles are offered to Shortcuts and Spotlight on your Mac.

## Usage counts

Sweeter sends anonymous usage counts to [TelemetryDeck](https://telemetrydeck.com), an analytics service built for privacy, run by TelemetryDeck GmbH, Von-der-Tann-Str. 54, 86159 Augsburg, Germany. They tell us how many people use Sweeter, which features and themes they pick, and what goes wrong.

What is sent:

- **Events:** Sweeter opened, and for how long (counted by TelemetryDeck); the first open; the welcome closed (on which slide, and whether it was finished); the welcome’s Follow button pressed; tips turned off; and a warning Sweeter showed, with @handles, quoted text, and links taken out.
- **With each event:** the Sweeter version, the theme and appearance you use, and facts TelemetryDeck’s software adds: your Mac’s model and chip, the macOS version, screen size, language, region, and time zone, light or dark mode, some accessibility settings (such as Reduce Motion and Bold Text), the time of day and day of the week, how many sessions and days you have used Sweeter, and the date of your first session.
- **An anonymous ID:** a random ID made on your Mac. Only a one-way hash of it is sent, so it can’t be traced back to you. It is not linked to your X account, your name, or your email.

What is never sent: anything from X (posts, profiles, handles, or your account), and anything you type.

TelemetryDeck receives each request over the internet, as any server does. TelemetryDeck says it stores no IP addresses, in its logs or its database, uses no cookies or other tracking, keeps no identifier that can be traced back to a person, and rounds the time of each event to the hour. Its software is open source [on GitHub](https://github.com/TelemetryDeck), and [TelemetryDeck’s privacy policy](https://telemetrydeck.com/privacy/) and [privacy FAQ](https://telemetrydeck.com/docs/guides/privacy-faq/) give the details.

**To turn it off:** Settings ▸ General ▸ Usage data. It stops at once, and nothing more is sent.

## Services Sweeter contacts for you

- **X.** Sweeter shows X Pro, so X receives what it always receives when you use X Pro, under [X’s privacy policy](https://x.com/en/privacy). When you open a photo or video, or copy, save, share, or preview an image, Sweeter downloads it from X’s public media servers, and it loads your accounts’ pictures for the sidebar from there too. Those requests don’t carry your X sign-in. When you search for a GIF in the compose window, Sweeter types your search into X Pro’s own GIF search, so X receives it as it would from X Pro. The first time you open the compose window after Sweeter starts or reloads, it also opens X Pro’s own composer, empty and out of sight, and closes it again, so your first post doesn’t wait for it to load. Sweeter writes and posts nothing there; X receives what it would if you pressed Compose in X Pro yourself. As you scroll, Sweeter has X Pro load older posts shortly before you reach the end.
- **GitHub.** To check for a newer version, Sweeter reads a small file on its latest GitHub release: once a day, and when you choose Check for Updates. Sweeter downloads an update from GitHub too, when you choose to install it, or on its own if you turned on Install updates automatically. The request names the Sweeter version you have, and nothing else about you or your Mac. GitHub receives that request under [GitHub’s privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement). We see only the overall traffic counts GitHub shows every repository owner. To turn the daily check off: Settings ▸ General ▸ Updates.
- **DexScreener.** For crypto price cards, Sweeter sends a token’s contract address to [DexScreener](https://dexscreener.com)’s public API, and loads token logos from DexScreener: when you click a contract address in a post, and for ticker cards on screen, every few minutes at most. DexScreener receives those requests as it would a visit to its website. When DexScreener has no logo for a token, Sweeter asks [GeckoTerminal](https://www.geckoterminal.com)’s public API for that token’s logo (sending its chain and contract address) and loads the image from CoinGecko’s image server; they receive those requests the same way. To turn either off: Settings ▸ Extras.
- **PublicNode.** To tell a wallet from a token or an NFT collection, Sweeter asks the chain itself, through [PublicNode](https://www.publicnode.com)’s public RPC: when a crypto address in a post comes on screen, and when you click one. It sends only that address, with fixed questions (whether it holds code; whether it answers as a token, an NFT collection, or a smart wallet; and, where it holds no code, whether it has sent a transaction or holds the chain’s coin), to the chain X names, or, for an untagged address, to Base, Ethereum, Arbitrum, Optimism, Polygon, BNB Chain, and Robinhood Chain (Solana for a Solana address). PublicNode receives those requests as it would from a crypto wallet app, under [its privacy policy](https://www.publicnode.com/privacy). To turn it off: Settings ▸ Extras ▸ Contract addresses.
- **GIPHY.** The GIFs X Pro’s GIF search finds are GIPHY’s, and Sweeter shows them from GIPHY’s image servers, as X Pro does. GIPHY receives those image requests, not your search, under [GIPHY’s privacy policy](https://support.giphy.com/hc/en-us/articles/360032872931-GIPHY-Privacy-Policy).
- **Pages you link in a post.** When you type or paste a link in the compose window, Sweeter loads that page once to show its title and image, as X’s card will look. It reads only the start of the page and its preview image, sends no cookies, and keeps nothing after Sweeter quits. The site receives that request as it would a visit from your browser, so it learns your IP address and that the page was opened. Links to X itself, and to addresses on your own network, are never loaded. To turn it off: Settings ▸ Media ▸ Compose, “Preview a link while you write a post”.
- **Report a Problem.** Help ▸ Report a Problem opens a GitHub issue form in your browser, filled in with the Sweeter version, that you use the Mac app, your macOS version, X’s language, and the last warning Sweeter showed in the past hour. Nothing is sent until you submit the form, and you can change or delete any of it first. Issues on GitHub are public.
- **Links** you click open in your browser.

## Your choices

- Turn off saved posts, usage counts, update checks, price lookups, and link previews in the compose window in Settings at any time.
- Empty Sweeter’s cache at any time: Settings ▸ General ▸ Saved posts ▸ Empty Cache.
- To delete everything Sweeter saved, delete the app and the folder `~/Library/Containers/fun.starl3xx.Sweeter`.
- Sweeter 0.26.1 and earlier also came with a Safari extension. It keeps its settings and drafts in Safari’s storage, sends no usage counts, and asks GitHub’s public API for new versions. Updating or deleting the app removes it.
- Usage counts are anonymous, so we can’t find the counts of any one person. You can still write to us with any question or request about your data, including requests under laws such as the GDPR or the CCPA.

## Children

Sweeter is for people old enough to use X under X’s terms. We don’t knowingly collect information from children, and Sweeter collects nothing that identifies anyone.

## Changes

When this policy changes, we update this page and the date at the top. If a change affects what Sweeter sends, the release notes for that version say so.

## Contact

Starl3xx Labs LLC: [gm@starl3xx.fun](mailto:gm@starl3xx.fun)
