<div align="center">
  <img src="design/icon-1024.png" alt="Sweeter" width="120" />

  <h1>Sweeter</h1>

  <p><strong>X Pro reimagined. Clean, customizable, keyboard-friendly, and Mac-native.</strong></p>

  <p>
    <a href="https://github.com/starl3xx/sweeter/releases/latest"><img src="https://img.shields.io/github/v/release/starl3xx/sweeter?style=flat-square&label=release" alt="Latest release" /></a>
    <img src="https://img.shields.io/badge/macOS-14%2B-000?style=flat-square&logo=apple&logoColor=white" alt="macOS 14 or later" />
    <img src="https://img.shields.io/badge/X_Pro-required-000?style=flat-square&logo=x&logoColor=white" alt="X Pro required" />
    <img src="https://img.shields.io/badge/Swift-F05138?style=flat-square&logo=swift&logoColor=white" alt="Swift" />
    <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript" />
    <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-PolyForm_Noncommercial-555?style=flat-square" alt="PolyForm Noncommercial license" /></a>
  </p>

  <p>
    <a href="https://github.com/starl3xx/sweeter/releases/latest"><strong>Download</strong></a> &middot;
    <a href="https://starl3xx.fun/sweeter">Website</a> &middot;
    <a href="#settings">Settings</a> &middot;
    <a href="#how-sweeter-compares">Compare</a> &middot;
    <a href="#install">Install</a> &middot;
    <a href="PRIVACY.md">Privacy</a> &middot;
    <a href="https://x.com/starl3xx">@starl3xx</a>
  </p>
</div>

<p align="center"><img src="design/sweeter-screenshot.png" alt="Sweeter on a Mac: Notifications, two Lists, and Home side by side, with a native sidebar, quoted posts, link cards, video, and view counts" width="1000" /></p>

---

Sweeter redraws X Pro ([pro.x.com](https://pro.x.com)) as Tweetbot-inspired Mac columns: unread markers that remember where you stopped, filters and mutes, merged columns, column groups, pop-out windows, a media viewer, and a command palette for everything. Free during early testing ($12 one-time for v1, no subscription).

> *Things will break when X changes X Pro. Press **⌥X** anytime to reveal X Pro underneath.*

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Every command, by typing (<code>⇧⌘P</code>)</strong><br />
      Draggable native command palette with fuzzy matching (type “tweet” or “retweet” too) and recency ordering for every column, deck, filter, theme, and saved search.
    </td>
    <td width="50%" valign="top">
      <strong>Pick up where you stopped (<code>j</code> / <code>k</code>, <code>1–9</code>)</strong><br />
      Per-column unread markers remember your place across sessions. Navigate completely from the keyboard, remap single keys in Settings, and press <code>⌥X</code> to toggle X Pro.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Columns that keep up (<code>⌥⌘←</code> / <code>→</code>)</strong><br />
      Native AppKit sidebar with 267 SF Symbols, merged columns without duplicates, column groups (<code>⌃⌘1–9</code>), pop-out windows, snap-fit edge double-click, and saved layouts.
    </td>
    <td width="50%" valign="top">
      <strong>Write and read without X’s clutter (<code>n</code>)</strong><br />
      Floating native compose window with threads, polls, scheduling, synced drafts, and Fit/Split uncropped photos, plus a clean reader for X Articles and full threads.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Quiet timelines, zero spam (<code>⌥1–⌥8</code>)</strong><br />
      Per-column filters by words, likes, or language; timed or forever regex and keyword mutes; automatic reply-spam shield; and a notification digest that collapses like/repost bursts.
    </td>
    <td width="50%" valign="top">
      <strong>Mac-native everywhere (<code>⌘Y</code>, <code>p</code>)</strong><br />
      Quick Look for photos, videos, and GIFs, Picture in Picture, two-finger swipe-back and haptics, Liquid Glass on macOS 26+, remembered Spaces, optional sound effects, actionable Like/Reply alerts, two X accounts (<code>⌃⌘A</code>), global hotkeys (<code>⌃⌥⌘X</code> / <code>⌃⌥⌘N</code>), Shortcuts &amp; Spotlight (<code>New Post</code>, <code>Next Unread</code>, <code>Open Column</code>, <code>Show Sweeter</code>), and five themes (Classic, Sweeter, Catppuccin, Nord, Dracula) in light and dark.
    </td>
  </tr>
</table>

## Settings

Every switch lives in Sweeter’s native macOS Settings window (<code>⌘,</code>), with live visual tiles for themes, density, media height, link previews, filters, layouts, and remappable keycaps.

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="design/shots/settings-general.webp" alt="Sweeter General Settings: five themes, appearance, accent colors, pure black OLED mode, font size, density, and column width" width="460" /><br />
      <sub><strong>General</strong>: themes, accents, OLED black, density, sounds, accounts, browsers &amp; saved posts</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="design/shots/settings-media.webp" alt="Sweeter Media Settings: Row/Grid/Small/None media styles, live photo/video height slider, autoplay, link previews, and native compose" width="460" /><br />
      <sub><strong>Media</strong>: media layouts, live height slider, link previews &amp; native compose</sub>
    </td>
  </tr>
</table>

<details>
  <summary><strong>More Settings panes</strong>: Filters &amp; Mutes, Layouts, Keyboard, and Extras</summary>
  <br />
  <table>
    <tr>
      <td width="50%" align="center" valign="top">
        <img src="design/shots/settings-filters.webp" alt="Sweeter Filters and Mutes Settings: built-in Option-1 to Option-8 filters, custom rules, and keyword/regex/handle mutes" width="460" /><br />
        <sub><strong>Filters &amp; Mutes</strong>: ⌥1–⌥8 filters, custom rules &amp; timed regex mutes</sub>
      </td>
      <td width="50%" align="center" valign="top">
        <img src="design/shots/settings-keys.webp" alt="Sweeter Keyboard Settings: remappable single-key shortcuts and keycap badges" width="460" /><br />
        <sub><strong>Keyboard</strong>: every shortcut in one list with one-click remapping</sub>
      </td>
    </tr>
    <tr>
      <td width="50%" align="center" valign="top">
        <img src="design/shots/settings-layouts.webp" alt="Sweeter Layouts Settings: save, switch, export, and import column arrangements" width="460" /><br />
        <sub><strong>Layouts</strong>: save, switch, and export column setups across Macs</sub>
      </td>
      <td width="50%" align="center" valign="top">
        <img src="design/shots/settings-extras.webp" alt="Sweeter Extras Settings: optional on-chain contract lookups and DexScreener token prices" width="460" /><br />
        <sub><strong>Extras</strong>: optional on-chain contract lookups &amp; token price cards</sub>
      </td>
    </tr>
  </table>
</details>

## How Sweeter compares

| Feature | **Sweeter** | X Pro (web) | SweetDeck |
| --- | --- | --- | --- |
| **Interface** | **Native Mac app, custom timelines** | X’s web UI in a browser | Trimmed x.com in web views |
| **Unread markers and reading position** | **Yes** | No | No |
| **Keyboard navigation and command palette** | **Full, with `⇧⌘P` palette** | Partial | Web shortcuts only |
| **Merged columns and column groups** | **Yes** | No | No |
| **Per-column filters, mutes, and spam shield** | **Yes** | Basic | No |
| **Pop-out windows and saved layouts** | **Yes** | No | No |
| **Mac integration (Quick Look, PiP, Shortcuts, Spotlight)** | **Yes** | No | Limited |
| **Themes, density, and column icons** | **Five themes, light and dark** | Light, Dim, and Dark | X’s themes |
| **Decks, scheduled posts, and search builder** | **Yes, plus saved searches** | Yes | Separate web columns |
| **No X API keys, stays local** | **Yes** | Official X site | Yes |
| **Works without X Pro** | No (Premium and up) | No | **Yes** |
| **Other networks and platforms** | X only, macOS 14+ | X only, any browser | **Multi-network, Mac / Win / Linux** |

*X Pro is included in The X Subscription starting with Premium ($30 a month), plus Super and Ultra, as well as grandfathered Premium+ accounts. Use X Pro in a browser on any system, SweetDeck if you want multiple networks without X Pro, or Sweeter if you live on X on a Mac.*

## Before you install

1. **You need X Pro.** Sweeter is a new face for pro.x.com, not a separate service. If you can’t open [pro.x.com](https://pro.x.com) with your X account (X includes X Pro in The X Subscription starting with Premium at $30 a month, plus Super and Ultra, as well as grandfathered Premium+ accounts), Sweeter has nothing to show.
2. **Mac only.** macOS 14 Sonoma or later (Apple silicon and Intel). Built and tested on macOS 26 Tahoe and macOS 27 Golden Gate; earlier versions are untested.
3. **No X API.** Sweeter makes no API calls and has no API keys. It reads the timelines the X Pro page already loads in your own window, and when you like, reply, or bookmark, it presses X Pro’s own button for you, once. Two things it asks of X Pro a little early, so you wait less: older posts, before your scrolling reaches the end of a column, and X Pro’s empty composer, opened out of sight and closed again the first time you open the compose window (nothing is written in it). It never sends a request of its own to X and never reads your cookies, passwords, or tokens.
4. **Local by default.** No accounts and no servers of its own. Your settings, filters, reading positions, and the last posts of each column stay on your Mac. See [Privacy Policy](PRIVACY.md) and [Terms of Use](TERMS.md) for full details.

<details>
  <summary><strong>What Sweeter contacts on the network (and how to turn each off)</strong></summary>

Besides X Pro itself, Sweeter contacts only:
- **X’s public media servers**, without your X sign-in, for a photo or video you open, an image you copy, save, share, or preview, and your accounts’ pictures in the sidebar;
- **[TelemetryDeck](https://telemetrydeck.com)**: anonymous counts of opens, of the welcome and its Follow button, of tips turned off, and of the warnings Sweeter shows (with names and links taken out), with the Sweeter version, the theme and appearance you use, and facts about the Mac such as its macOS version, model, and language. TelemetryDeck gets a hash of a random ID made on your Mac, never your name, your X account, or anything from X. Turn it off in Settings ▸ General ▸ Usage data. Sweeter built from source sends none;
- **GitHub**, to check for a newer version of Sweeter: once a day (you can turn this off in Settings) and when you choose Check for Updates;
- **A page you link in a post**: when you type or paste a link in the compose window, Sweeter loads that page once, without cookies, to show its title and image as X’s card will. The site sees that visit. Never for links to X. Turn it off in Settings ▸ Media ▸ Compose;
- **GIPHY’s image servers**, for the GIFs X Pro’s GIF search finds when you search in the compose window (the search itself goes to X, as in X Pro);
- **[PublicNode](https://www.publicnode.com)’s public RPC**, to ask the chain itself whether a crypto address on screen is a wallet, a token, an NFT collection, or another contract: only that address, with fixed questions, on the chain X names (or, untagged, Base, Ethereum, Arbitrum, Optimism, Polygon, BNB Chain, and Robinhood Chain; Solana for a Solana address). Turn it off with token details, in Settings ▸ Extras;
- **[DexScreener](https://dexscreener.com)’s public API**, for token prices and logos: when you click a crypto contract address, and for ticker cards ($RSR) on screen, every few minutes at most. When DexScreener has no logo for a token, [GeckoTerminal](https://www.geckoterminal.com)’s public API is asked for it (that token’s chain and address), and the logo loads from CoinGecko. They see those requests like any website visit. Turn both off in Settings ▸ Extras.

</details>

## Install

1. Download `Sweeter-x.y.z.zip` from [starl3xx.fun/sweeter](https://starl3xx.fun/sweeter) or the [latest release](https://github.com/starl3xx/sweeter/releases/latest) and unzip it.
2. Drag **Sweeter.app** into your Applications folder.
3. Open it. macOS stops it the first time, because this test build isn’t notarized by Apple. Open **System Settings ▸ Privacy & Security**, scroll down to “Sweeter was blocked”, and click **Open Anyway** (or run `xattr -dr com.apple.quarantine /Applications/Sweeter.app`).
4. Sign in to X inside the Sweeter window. Sweeter opens X Pro and draws over it.

**Updating:** Sweeter checks once a day and installs updates in one click through [Sparkle](https://sparkle-project.org) (or choose **Sweeter ▸ Check for Updates…**, or enable **Install updates automatically** in Settings ▸ General). Coming from 0.25.3 or earlier, download once and replace the app in Applications. Your settings and X sign-in carry over.

**The Safari extension:** Sweeter 0.26.1 was the last version that included one. Sweeter is now only a Mac app.

## Complete guide

<details>
  <summary><strong>Keyboard, command palette, sidebar &amp; window controls</strong></summary>

- **Welcome, tips, and updates:** The first time it opens, Sweeter shows a short welcome; after that, a tip when it opens (at most every few hours). Turn tips off in the tip itself or in Settings. **Help ▸ Welcome to Sweeter** shows the welcome again.
- **Your last posts at once:** Sweeter saves the newest posts of each column on your Mac and shows them when it opens, marked “Saved”, until X Pro has loaded new ones. You can read, scroll, and copy them; liking, replying, and opening wait for X Pro. They never leave your Mac, and ones older than a day are deleted. Settings ▸ General ▸ **Saved posts** turns this off, and **Empty Cache** there deletes them, with the pictures and files kept from X.
- **⌥X** shows or hides Sweeter over X Pro. Anything Sweeter doesn’t do yet is one key away in X Pro itself. Sweeter always opens in Sweeter’s view; signing in to X happens on X’s own pages, before Sweeter appears.
- **j / k** move through posts, **1–9** jump to a column, **n** writes a post, **/** finds in a column, **,** opens Settings, and **?** lists every key. Settings ▸ Keyboard ▸ **Change** moves a single key (j, k, l, t, r, b, and the rest) to one you choose; the chord keys (c, g, d), the digits, f, [ ], and the size keys (− + =) stay put. X Pro’s own keys work too: **c n** adds a column, **g h** goes to Home, **d 1** switches to your first deck, and so on.
- **⇧⌘P** opens the draggable command palette: every command, found by typing (typing “tweet” or “retweet” also matches post and repost commands).
- **From any app:** **⌃⌥⌘X** shows or hides Sweeter, and **⌃⌥⌘N** starts a new post. The bird in the menu bar does the same and counts your unread notifications (Settings ▸ General ▸ Menu bar hides it), and **Sweeter ▸ Open at Login** starts Sweeter with your Mac.
- **The sidebar** has an icon for each column: click one to go to its column, or drag it to move the column. When the deck is wider than the window, a line beside the icons marks the columns on screen.
- Each column’s **…** menu holds its filters, width, Icon & Color, merge, groups and pop-out window, and starts with the column’s health: when X Pro last refreshed it and about how often it does (every 30 s for most columns, longer for searches and Top). A clock in the header means a column has missed a few refreshes, or that X refused the last one (too many requests: X Pro backs off and tries again by itself); point at it for which.
- Double-click the window’s left or right edge to fit it to your columns, and switching to a deck with more or fewer columns fits it too; a deck of one column can be as narrow as one column. Account deck windows return to their previous macOS Spaces on relaunch. **⌘Y** shows a post’s photos, videos, or GIFs in Quick Look, two-finger swipe navigates back across conversations, profiles, and the reader, an alert for a post has **Like** and **Reply** buttons, every **Share** menu is the Mac’s own, a post’s or a link’s right-click menu has **Add to Reading List** (Safari’s read-later list), **Settings ▸ General ▸ Sounds** turns on optional tactile sound effects, and Shortcuts and Spotlight have **New Post**, **Next Unread**, **Open Column**, and **Show Sweeter**.

</details>

<details>
  <summary><strong>Compose window, threads, X Articles, conversations &amp; media</strong></summary>

- **The compose window** (**n**) is a window of its own, like Mail’s (it stays put when you switch apps and shows in Mission Control, ⌘`, and the Window menu), that keeps the size and place you give it (Settings ▸ Media ▸ Compose turns that off). By default, **Use native Mac compose window** draws it in Sweeter’s own look and your theme (its colors, Light or Dark, and accent), on plain paper: your picture and name at the top, with a pill for who can reply and **Drafts**; a native text box with real bold and italic and the Mac’s spelling; and every tool in a floating bar at the bottom: photos and videos (the bar, paste, or drop; up to 20 photos, or up to 4 photos, videos, and GIFs together), each photo with **ALT** for its description, GIFs from X Pro’s own search in a popover, macOS’s Emoji & Symbols, **B** and **I**, a poll with lettered choices and its length as chips (1 hour, 1 day, 3 days, 7 days, or Custom), a send time from Sweeter’s own calendar and time field, in your theme’s colors (the next 9 PM or 9 AM in one click; type, scroll, or use the arrow keys on the hour, minute, or AM/PM), X Pro’s own tools (…), a ring that fills as you write beside the count (past 280, the length alone, in orange), and **Post**, which says what it will do (“Schedule for Thu 9:05 PM”), then shows its own progress (“Posting…”) until X has the post. Threads grow with **Add another post** under the post (the other posts show as rows above and below the one you’re writing), and the window opens to fit what it holds, grows as you write (until you size it yourself), and stays wide enough for the whole bar. Either way, several photos and videos show as the row X will make of them in the feed, smaller: the same shapes, the same photo cut at the edge, and **12% cropped** on a photo whose sides X leaves out there (opened, it shows whole). Drag a photo to change the order, or select it and press ⇧← or ⇧→. **Fit**, on a photo X would crop, shows all of it: Sweeter adds a band above and below, in the photo’s own edge color if that is one flat color, or else white (black in Dark). **Fit All Photos** (in the Mac window, in its **…** menu) does that for every photo X would crop. **Split**, on a panorama (not a screenshot), cuts it into photos that run on as you swipe, if the post has room for them. **Undo**, on the photo, brings the original back. Links are underlined, with a preview card, the emoji button searches every emoji, in your skin tone (Return inserts one), and the GIF button searches X Pro’s own GIFs (from GIPHY) right there, and **B** and **I** (⌘B, ⌘I) make real bold and italic, the formatting X shows, not look-alike letters. **+** adds a post after the one you’re writing, for a thread of up to 25 posts: the others show as rows above and below it, a click edits one, and × removes it. **Post all** sends them through X Pro, in order; if X refuses one partway, the posts before it are already live, and Sweeter shows X Pro’s composer with the rest. A post over 280 characters offers **Split into N posts** beside the count (in the Mac window, in its **…** menu): it becomes a thread, cut at blank lines first and then at sentence ends, each part ending “1/3” (Settings ▸ Media turns the numbers off); its media stay with the first part, and bold and italic are left out. The poll button adds a poll under your text, which is its question: two to four choices of up to 25 characters and a length from 5 minutes to 7 days, as X Pro allows; a poll can’t go with media or in a quote. **ALT** on a photo adds its description for people who can’t see it (up to 1,000 characters, as X takes), and Sweeter types it into X Pro’s own description editor when you post. The schedule button sets a date and time for the post, or for the whole thread, in your Mac’s time zone (an hour from now at first; up to 18 months ahead, as X Pro allows); **Schedule** hands it to X Pro’s own schedule. X Pro can’t schedule a poll, a post not everyone can reply to, or a reply over 280 characters, and it schedules a reply without bold or italic, so Sweeter says so first. Location and Grok images open X Pro’s own composer with your text; Open in X Pro takes a poll and a time there filled in. X Pro can’t add a Grok image to a poll. If you turned on X’s reminder to add image descriptions, Sweeter asks the same question when you post: **Describe in X Pro** opens X Pro’s own description editor, **Not This Time** posts without them, and **Cancel** keeps your post here. **Edit post** in X Pro’s menu for one of your posts (… ▸ X Pro’s Menu for This Post…) opens the compose window with the post’s text, links in full: change the text, bold, or italic, and **Update** sends it through X Pro’s own Edit, which keeps the media and the quoted post. The window says until when X lets you edit and when it’s your last edit, and the new version takes the old one’s place in your columns. When X takes the post, the “Posted” message has **View** for a few seconds: it shows the post in a column that has it, or opens it on X. What you write is saved as a draft as you go, on your Mac, so a quit or a crash loses nothing; **⌘S** saves at any time. Closing a window that holds something asks **Save**, **Cancel**, or **Delete Draft**. **New Post** always starts empty, and **Drafts** (a pill with a count at the top of the compose window) lists your saved posts, replies, and quotes, newest first: choose one to go on with it, or delete it (×, or hold ⌥ in the Mac window). A reply or quote comes back when you open the same post’s Reply or Quote again too. Drafts stay 30 days (the newest 50), and attached files stay only until Sweeter closes. Your drafts on X are in **Drafts** too, marked “On X” (**g f** opens the list), and **Save** (⌘S, or Save when you close) also saves a new post to your drafts on X, with its photos, video, or GIF, so X’s other apps have it; saved again after a change, the copy on X is replaced. A poll, a thread, a reply, a send time, and who can reply stay on your Mac only. Sweeter does this through a Drafts column in your X Pro deck, which it adds if needed and keeps out of sight (Settings ▸ Media ▸ Drafts). A draft on X with only text opens in the compose window, and one with media, a reply, a quote, or a thread opens in X Pro’s own composer, with what X holds. Posting or deleting a draft deletes its copy on X too.
- **What a post carries, as on X** (in the Mac window): a reply says everyone it goes to (“Replying to @a, @b, and 2 others”), and a click leaves people out. **…** has **Tag People…** (up to 10, in a post with a photo), **Content Warning** (nudity, violence, or sensitive), **Made with AI**, **Paid Partnership** (for a new post; X Pro has no such switch for a reply or a quote), and **Post to a Community…**; a line under the media says what is on. **Made with AI** turns itself on when a photo or video says it was made with AI (in its Content Credentials, which X reads too), so you see the label before you post, and a photo you crop, fit, or split keeps it. A photo has a crop button (free, original, wide, or square), and a video has **Trim** and **CC**, which takes an .srt file of captions. X Pro can put a content warning on only one video in a post, so Sweeter says so first. **Undo** brings the original back. #hashtags and $cashtags are colored as you type, like @handles, and suggested from the posts Sweeter already has. Sweeter sets each of these with X Pro’s own controls when you post; if X Pro refuses one, nothing is posted, and Sweeter says which one. X doesn’t schedule a post to a Community or tag people in a scheduled post. Adding a location still happens in X Pro’s own composer.
- **@handles:** type **@** in a post and Sweeter suggests people, by handle or by name: first those in the post you’re answering, then people you mentioned before, then people you follow. **↑** and **↓** choose, **Return** or **Tab** picks, and **Esc** closes the list. It knows everyone you follow, the people in the posts and notifications X Pro has loaded, and the ones you mentioned before. For your Following list, about once a week, after a minute without a key or the mouse, Sweeter has X Pro open the list over one of its columns, reads it, and closes it again (a key or the mouse ends that at once, and it goes on later). X Pro links to your profile only in posts by you or to you, so until your columns have one, Sweeter suggests the people you follow as it sees their posts. The list is saved on your Mac only; **Settings ▸ Media ▸ @ suggestions** turns it off and deletes it. For anyone else, type the whole handle; once you’ve posted it, it is suggested too. A handle turns the link color as you write it, as it will in the post.
- **Conversations:** click a post to open its conversation in its column. Open a reply from there and **Back** returns to the post before, one step at a time, as on X. When the author keeps replying to themselves, **Read Thread** at the top opens the whole run in Sweeter’s reader as one page: the first line as its title, then every post’s text, pictures and videos, quoted posts, and links. **Show replies** under a thread opens the rest of it, and the replies X holds back wait behind its own button at the end. **Relevant** above the replies sorts them (Relevant, Recent, or Likes). A reply you post shows in the open conversation at once, under the post it answers. Replies from accounts under a month old, from accounts with no profile picture, or that one of your mutes matches fold behind **Show hidden replies** at the end, which says why (Settings ▸ General ▸ Reply spam sets the age, or turns it off). You, the post’s author, and people you follow never fold.
- **Lists of posts and people** open in the same column: click a #hashtag or $cashtag for its posts (Top, Latest, People, and Media), and **Reposts** or **Quotes** under an opened post for who shared it, **Likes** too when the post is yours (X shows nobody else who liked a post), and **See edits** for a post’s earlier versions. A hashtag’s list can become a column with **Open as Column**. The post in a notification opens there too, with its replies. On a profile, **Following** and **Followers** open as lists. ⌘-click any of these links for x.com.
- **A person’s card** shows when the pointer rests on a name, picture, or @mention: who they are, whether they follow you, their numbers, and **Follow** when the post is theirs. It shows what Sweeter already has, so someone no column has loaded gets none.
- **What X adds to a post** shows as X shows it: a pencil after the time marks an edited post (an older version links to the latest), Community Notes appear under the post, and organizations keep their square avatars. When the author limits who can reply and you aren’t one of them, the reply button dims and says who can. A poll offers its choices until you vote or it ends, as X does: a click votes through X Pro’s own poll, and then the results show, with your vote checked and the time left. One quiet line under the media says whose video it is, who is tagged in the photo, and whether the post was made with AI or is a paid partnership; parody, commentary, fan, and automated accounts say so by their name. A quoted post shows two lines of the post it quotes, and a sensitive picture in it stays covered until you click it. **ALT** on a picture shows its description, and a time in a long post (“4:11”) plays its video from there. A post you can’t see says why.
- **Translations:** when X sends a post already translated into your language, Sweeter shows the translation, with **Translated from Chinese · Show original** above it; a quoted post has its own. The button switches between the two, in every column at once, and **Read Thread** switches the whole thread. Words you filter, mute, or find match in both languages. X decides which posts to translate, by your settings on X. For any other post X can translate, open it and press **Translate post**; a profile has **Translate bio**. X Pro translates, with its own button. Settings ▸ General ▸ **Translations** (on at first) turns them off.
- **X Articles** show as a card whose cover fades into the cover’s own color, as on X (with Link previews set to Medium or Large), and open in Sweeter’s reader, with the post’s own like, repost, reply, and bookmark buttons under them. **−** and **+** change the text size, and the reader offers four typefaces: sans serif, serif (Iowan Old Style), rounded, and monospace, plus Söhne when it’s installed. Posts the article embeds show in it too. Tables show as tables (a wide one scrolls sideways), and code blocks have their language, light coloring for common languages, and a **Copy** button. A mention opens the person’s profile, and closing the profile brings the article back where you were (someone X Pro shows nowhere else opens on x.com); hashtags, cashtags, and web addresses in the text are links. X Pro loads an article’s text with its conversation, so Sweeter opens that conversation in the post’s column and closes it again. ⌘-click an article to open it on x.com, or turn the reader off in Settings ▸ Media.
- **X Pro’s menu for a post:** the **…** button in the action bar (or **X Pro’s Menu for This Post** when you right-click a post) shows what X Pro offers that post right now: Delete, Pin, and Edit on your own posts; Follow, Mute, Block, Report, Mute this conversation, Bookmark to Folder, and the rest on others’. **Send via Chat** opens X’s chat page with the post, and a reply has **Downvote** if X gives your account one. Delete, Pin, Block, and Unfollow ask first. A report, the lists, an edit, or anything else X Pro opens shows in X Pro, and Sweeter comes back when it closes. After you bookmark a post, the “Bookmarked” message has **Add to Folder** for a few seconds: a menu of your bookmark folders, with a check on each one the post is in, and **New Folder…**. **Bookmark to Folder** opens the same menu. **u** mutes and **x** blocks a post’s author, as in X Pro.
- **Profiles:** beside Posts, Replies, Photos, and Videos, a person’s profile has their Reposts, Highlights, and Articles when X Pro shows them, and yours has your Likes. The bell turns on notifications of their new posts, and **Joined…** opens what X says about the account: where it is based, its name changes, and how it connects.
- **X’s own pages, in a window:** X Pro has no chats, no profile settings, no subscriptions, and no list of follower requests. **Message**, **Edit profile**, **Subscribe**, and **Follower requests** on a profile open x.com’s own page for them in a window of Sweeter’s, signed in as the account you use. A button in its title bar opens the page in your browser. The **Go** menu and the command palette open more of them the same way: **Explore**, **Trending**, **Chat**, **Grok**, **Write an Article** (your X Articles, with X’s own editor), **Find Lists**, **Find Communities**, and **Who to Follow**. A click on a Space’s card opens it there too. A voice note in a chat, a Space you speak in, and Grok’s voice mode can use your microphone, once you allow it.
- **Search results as X shows them:** when X corrects a search, the results say so, with a link to search for the words as you typed them (or for the spelling X suggests). Lists and Communities show among the results, and a click opens one in a window. **View hidden replies**, in a post’s menu, shows the replies its author hid, over the column.
- **Captions:** when X has captions for a video, the viewer shows a captions button (or press **c**), and remembers your choice for the next video.
- **Live video on X:** click a live video’s card (LIVE) and it plays in a window of its own, in x.com’s own player and chat, without x.com’s navigation bar (X Pro has no player for live video); **p**, or the button in the window’s title bar, puts it in Picture in Picture. With ⌘-click, the video opens on x.com.
- **Picture in Picture:** press **p** on a post with a video (or its quoted post’s), or use **Picture in Picture** in the viewer or the video’s right-click menu, and the video plays in the Mac’s own floating window, above every app, while you read on. The window’s close button (or **p** again) stops it; its return button shows it in Sweeter’s viewer again.
- **The action bar** under each post shows how many times X counted the post seen, beside the likes. Settings ▸ General ▸ Action bar picks which buttons it holds; the keys (**r**, **t**, **l**, **b**) work either way. Settings ▸ General ▸ **Engagement counts** (on at first; also in the command palette) turns the numbers off in columns: the buttons stay, and a post you open still shows its counts.
- **Posts with many photos:** X takes up to 20 photos and videos in a post. Several show as one row, sized as X sizes it: swipe sideways, or point at it and click its arrows, for the rest. Settings ▸ Media ▸ **Photos and videos** has a cropped grid instead (the first four, with **+N** on the last), and Small (one thumbnail that says how many there are). **Photo and video size**, under it, makes the row, the grid, and a single photo, video, or GIF shorter, so more posts fit in a column; each photo keeps its shape in the row, and more of them show at once. A post you open shows them at full size. **Smaller Photos and Videos** and **Larger Photos and Videos** in the command palette do the same.

</details>

<details>
  <summary><strong>Filters, mutes, themes, alerts, layouts &amp; notification digest</strong></summary>

- **Filters** (the funnel in a column header, or ⌥1 to ⌥9) show only some of a column’s loaded posts: media, links, no reposts or replies, mutuals, and more built in. Your own (Settings ▸ Filters & Mutes) take words to include or hide, rules matched All or Any, at least so many likes, reposts, or replies, and languages (X’s codes, like en or ja; a post with no words, like a photo alone, still shows). X Pro offers minimum counts and a language only inside a search.
- **Mutes** (Settings ▸ Filters & Mutes) hide posts by word, `/regex/`, `@user`, `#hashtag`, or `via:Client`, for a day, a week, a month, or forever. A word or regex also checks image descriptions, poll choices, link card titles, Article titles, and the post a post quotes, and `@user` and `#hashtag` check the quoted post too. Each mute says how many loaded posts it hides now, and **Show** brings them back for a moment, each marked with the mute, until **Hide Again**. Sweeter’s mutes stay on this Mac; X’s own Mute (in a post’s or profile’s menu) works everywhere.
- **Choices you can see:** Settings shows what a theme, an appearance, a density, a column layout, an image style, and a link preview look like as small drawings.
- **Themes:** Classic (Tweetbot’s colors), Sweeter, Catppuccin, Nord, and Dracula, each in light and dark, in Settings ▸ General ▸ Theme. Appearance follows macOS or stays light or dark.
- **Alerts:** a column’s **…** menu ▸ **Alerts** shows a banner, or a banner with a sound, for its new posts. Notifications columns start with both on, and every other column with none.
- **Media grid, views, and repeats:** a column’s **…** menu also has **Show as Media Grid**, which shows only its photos and videos, and **Duplicate as View**, which shows the same timeline twice, each copy with its own filters. Settings ▸ General ▸ **Seen elsewhere** dims or hides a post you already saw in another column.
- **Layouts** (Settings ▸ Layouts) save how you arranged Sweeter (filters, widths, titles, icons, colors, alerts, merged columns, and groups) under a name, so you can switch between arrangements, or export one to a file for another Mac. A layout never changes your X Pro decks.
- A notification column’s **…** menu has **Digest Likes and Reposts**: likes and reposts of one post within an hour become one row (“Ann and 3 others liked your post, and Cat reposted it”), and its filters add **From people you follow**, which narrows whichever types are on.

</details>

<details>
  <summary><strong>Decks, search builder, saved searches, second account, browsers &amp; crypto</strong></summary>

- **A second X account:** **File ▸ Accounts ▸ Open a Second Account…** opens another window where you sign in to another X account, which needs X Pro too. Each account keeps its own sign-in, columns, filters, mutes, drafts, and settings; the second starts with the first one’s look. The windows, Settings, alerts, and the compose window name the account they belong to, and a post, a Like from an alert, or a changed setting always goes to that account. To switch, click the other account’s picture in the sidebar, which also counts its unread notifications, or press ⌃⌘A. The menus, hotkeys, and Shortcuts use the account whose window you used last, and the Dock badge counts both. The menu bar bird, the browsers links open in, updates, and usage data are for the whole app, in the first account’s Settings. **Remove…**, in the same menu, signs the second account out and deletes what Sweeter kept for it on your Mac.
- Settings ▸ General ▸ **Open links in** picks the browser links open in (any app on your Mac that opens web pages), and **Open X links in** can pick another one for x.com and twitter.com links.
- Crypto addresses in posts are links, and each shows what it is, asked of the chain itself: a coin for a token, a wallet, a picture frame for an NFT collection, a cube for another contract. A wallet is an address that has sent a transaction or holds coins; an unused address with no contract keeps the coin, since it may be a token on a chain Sweeter doesn’t ask. Click a token for its price, liquidity, and market cap, a wallet or an NFT collection for what the chain says and its block explorer, and again to close it (⌘-click opens DexScreener). Tickers X tags, like $RSR, get a price card under the post.

Columns are X Pro’s own columns. When you add, remove, rename, or reorder one in Sweeter (drag a column by its title or its sidebar icon, or press ⌥⌘← and ⌥⌘→), Sweeter does it with X Pro’s own controls, so the change follows you to every device. Decks work the same way: **New Deck** and **Edit Deck**, in the deck menu, ask for a name and an emoji, and **All Decks** (or **Manage Decks**) moves a deck up or down, pins or unpins it, edits it, or deletes it, after asking. A search column takes X’s search syntax (`from:`, `url:`, `-filter:replies`, and more), and Add a column ▸ Search has the same filters as X Pro’s search, as a form: words, an exact phrase, any or none of some words, hashtags, a language, the accounts it is from, replies to, or mentions, only verified accounts or accounts you follow, replies, reposts, quotes, and links (include, only, or leave out), a site it links to, photos or videos, at least so many replies, likes, or reposts, and dates. Each field writes the query, and typing the query fills the fields; anything the form doesn’t cover stays in the query as you typed it. Edit Search…, in a search column’s … menu, changes its query in the same sheet. The bookmark beside the query saves a search, and the searches you add or change stay under it as Recent: click one to use it again. A search column’s … menu has **Saved Searches**, which runs one in that column, and the command palette lists them too. Saved and recent searches stay on this Mac. Add a column ▸ List… has **New List…**, which opens X Pro’s own Create List, and a list column’s … menu opens **Edit List** (your own lists) and **List Members** on x.com, since X Pro has no list editor of its own. Sweeter’s own touches (colors, icons, filters, merged columns, groups) stay on this Mac. Communities, your Communities, bookmark folders, lists ordered by Top, and Verified or Priority notifications show as columns too, and a search on the People tab, Followers, or Following shows people. A Scheduled posts column (Add a column ▸ Scheduled posts) lists your scheduled posts, soonest first, with when each sends and which X couldn’t send: **Edit in X Pro** opens one in X Pro’s own composer, and **Delete…** deletes it after asking. A post’s quotes, its hidden replies, and its edit history are columns too. A column Sweeter can’t show yet (Explore, Trends, and others) keeps its place, with a button that opens the page in a window and one that shows X Pro. One exception to “X Pro as it is”: X has started moving Bookmarks to a History page that X Pro can’t show in a column, so Sweeter turns that one change off in X Pro’s page, and Bookmarks columns keep loading as before.

</details>

## Report a problem

Choose **Help ▸ Report a Problem…**, or find it in the command palette (⇧⌘P). It opens a [GitHub issue](https://github.com/starl3xx/sweeter/issues/new?template=bug_report.yml) already filled in with Sweeter’s version, your macOS version, X’s language, and the last error Sweeter showed. Nothing else is included, and nothing is sent until you submit it. Issues are public, so leave out anything private.

## Build from source

Needs Xcode 26 or later and Node.js.

```sh
node tests/run.js            # the tests
node license/test.mjs        # the license server (license/README.md)
scripts/build-safari.sh      # builds and installs /Applications/Sweeter.app
```

Without a Team ID the build is signed ad hoc. To sign with your own Apple Development certificate, put `SWEETER_TEAM=<your Team ID>` in `scripts/local.env` (git ignores it). `RELEASE-NOTES.md` has every version’s notes, and the app shows it in **About Sweeter ▸ Release Notes**: add a new version’s part when you raise the version. `scripts/release.sh notes.md` checks that `notes.md` says the same, and makes the downloadable zip and `appcast.xml`, the feed the app reads for updates, with the zip’s signature; both go on the GitHub release.

`scripts/public.js` checks that this page, the GitHub page, and [starl3xx.fun/sweeter](https://starl3xx.fun/sweeter) stay in parity with the source: the macOS it needs, themes, settings, keys, and pictures. The tests run the part about this page, `release.sh` runs all of it before a release, and a workflow runs it each day and keeps one issue open while something is out of date. After a change people can see, update both this README and `starl3xx.fun/sweeter`, then run `node scripts/public.js --reviewed`. `scripts/shots.sh` takes new pictures.

How it works: `extension/src/page/recorder.js` listens to the responses X Pro’s page receives (it never sends anything); `extension/src/lib` turns them into timelines; `extension/src/ui` draws Sweeter; `extension/src/content/xpro.js` presses X Pro’s buttons. `safari/Sweeter` is the Mac app, which runs the same scripts in its own web view.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). Free to use, change, and share for any noncommercial purpose. Selling Sweeter or a version of it is not allowed.

Sweeter is independent. It is not made, endorsed, or sponsored by X Corp., and it is not affiliated with X, X Pro, or TweetDeck. X, X Pro, and TweetDeck are trademarks of X Corp.; Tweetbot is a trademark of Tapbots. The work of others that Sweeter includes, and its licenses, are in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) (in the app: **About Sweeter ▸ Acknowledgments**). See the [Terms of Use](TERMS.md) and the [Privacy Policy](PRIVACY.md).
