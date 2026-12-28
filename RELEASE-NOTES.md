# Sweeter release notes

Every version, newest first. The app shows this file in **Sweeter ▸ About Sweeter ▸ Release Notes**. `scripts/release.sh` checks that it has the version being released.

## 0.31.0 (2026-12-28)

Put a post in a bookmark folder without leaving Sweeter, write X Articles from the Go menu, and bookmark without losing your place.

### What’s new
**Bookmark folders, right in Sweeter.** After you bookmark a post, the “Bookmarked” message has **Add to Folder** for a few seconds. It opens a menu of your folders, with a check on each one the post is in: choose one to add the post, or a checked one to take it out. **New Folder…** makes a folder and puts the post in it. **Bookmark to Folder**, in X Pro’s menu for a post, opens the same menu.

**Write an Article.** The Go menu and the command palette (⇧⌘P) open your X Articles, with X’s own editor, in a Sweeter window.

**Fixed.**
- After you bookmark a reply, X Pro keeps its conversation open, so sorting its replies and loading more of them still work.
- Resting the pointer on a name shows one popup, not two.

## 0.30.0 (2026-12-24)

Your columns show their last posts as soon as Sweeter opens, older posts load before you reach the end, and the first post you write waits less for X Pro.

### What’s new
**Your last posts at once.** Sweeter saves the 15 newest posts of each column on your Mac and shows them when it opens, marked “Saved”, until X Pro has loaded new ones. You can read, scroll, and copy them right away; liking, replying, and opening a post wait for X Pro. Your place stays put when the new posts arrive. Saved posts never leave your Mac, ones saved more than a day ago are never shown, and signing out of X deletes them.

**Empty Cache.** **Settings ▸ General ▸ Saved posts** turns saved posts off, and its **Empty Cache** button deletes them for both accounts, with the pictures and files kept from X. You stay signed in, and your settings and drafts stay.

**Older posts, sooner.** Columns, conversations, lists, and profiles ask X Pro for older posts before you reach the end, so you wait less as you scroll.

**A quicker first post.** The first time you open the compose window, Sweeter also opens X Pro’s own composer, empty and out of sight, and closes it again, so X Pro has it ready when you post. Nothing is written in it.

**Fixed.**
- A GIF search no longer runs in the middle of saving a draft, and an unexpected error while posting no longer leaves **Post** locked: everything that uses X Pro’s composer now takes turns.
- A long post folded at a blank line no longer ends with “…” alone on a row.

## 0.29.0 (2026-12-23)

More of X opens right inside Sweeter, the native compose window is now the default, deck windows remember their macOS Spaces, and clicking into posts is much faster.

### What’s new
**More of X in Sweeter.** Hashtags, cashtags, quotes, reposts, likes, edit history, followers, and posts from notifications open inside your column. Hover a name for a quick person card. Sort replies by Relevance, Recency, or Likes, translate a post or bio on demand, turn on video captions in the media viewer, and open Explore, Chat, Grok, Spaces, and other x.com pages in a clean Sweeter window. Posts and profiles also show tagged people, video credits, inner quotes, AI and paid labels, image descriptions, held-back replies, search spelling fixes, and found Lists and Communities.

**Richer composing, native by default.** The native Mac compose window is now on by default. Choose who a reply goes to, tag people in photos, add content warnings and AI/paid labels, crop photos, trim videos, attach `.srt` captions, and post to Communities. **Post** shows live progress while sending, handles highlight as you type, and **Format ▸ Bold/Italic** and **File ▸ Save Draft** work from the menu bar.

**More Mac-native feel.**
- **Remembered Spaces:** Account deck windows return to their previous macOS Spaces when Sweeter relaunches.
- **Trackpad & haptics:** Two-finger swipe back across conversations, profiles, and the article reader; swipe between items in the media viewer; and feel subtle Force Touch detents when dragging tabs, reordering compose media, zooming, or fitting columns.
- **Liquid Glass & live system polish:** On macOS 26 and later, floating panels use Liquid Glass. Sweeter now follows macOS accent color changes live, dims chrome cleanly when inactive, shows a Safari-style hover URL pill and offline banner, supports `⌘F` / `⌘G` / `⇧⌘G` / `⌘E` Find, previews videos and GIFs in Quick Look, drags photos out of the media viewer to Finder or other apps, and offers instant shortcut tooltips.
- **Optional sound effects:** Turn on subtle Tapbots-style tactile sound cues under **Settings ▸ General ▸ Sounds** (off by default).

**Faster everywhere.** Eliminated the 1.5-second stall when opening a post right after closing another, switched X Pro bridge waits to frame-paced polling, routed merged-column actions straight to their source column, halved post `⋯` menu latency, and made opening profiles and notifications much snappier.

**Fixed.**
- Profiles of people who follow you open reliably again after X Pro’s layout change, and the photo viewer shows tagged people and video credits.
- Non-deck windows (like the x.com window) no longer reopen unexpectedly on the next launch.
- Column scrollbars honor macOS’s “Click in the scroll bar to jump” preference while staying clean auto-hiding overlays.

## 0.28.1 (2026-12-23)

The loading bird flaps smoothly, the app icon follows the Dark, Tinted, and Clear icon styles, and the command palette can be moved.

### What’s new
**A livelier bird.** The loading screen’s bird flaps in 24 frames instead of 8. Its body rises and falls with each flap, and its tail, head, and crest follow. In **About Sweeter** it also blinks.

**An icon for every icon style.** On macOS 26 and later, Sweeter’s icon follows the Dark, Tinted, and Clear icon styles, with a night sky in Dark.

**Move the command palette.** Drag the palette anywhere on the screen. It opens there the next time.

**Fixed.**
- The first post after Sweeter opened could fail with no reason given, while X Pro was still loading its composer. Sweeter now waits for it, and says what went wrong if it can’t post.
- The command palette finds Post and Repost when you type “tweet” or “retweet”.
- The bird had a pale outline on dark backgrounds.

## 0.28.0 (2026-12-23)

Sweeter shows X’s translations of posts, and the release notes and acknowledgments open in windows of their own.

### What’s new
**Translated posts.** When X sends a post already translated into your language, Sweeter shows the translation, with **Show original** above it to switch back. Quoted posts have their own switch, and **Read Thread** switches the whole thread. Filters, mutes, and Find match both languages. X decides which posts to translate, and Sweeter asks for none itself. To turn this off: Settings ▸ General ▸ Translations.

**Release notes in the app.** **Sweeter ▸ About Sweeter ▸ Release Notes** opens a window with every version’s notes, instead of GitHub.

**New Acknowledgments window.** Each project Sweeter builds on has a card, with its license a click away.

**Fixed.**
- The compose window could show an empty box when a post had no link, or keep the link card of the draft you had open before.
- The command palette has clean rounded corners, and its shortcuts are no longer cut off at the right.

## 0.27.0 (2026-12-22)

Sweeter is now only a Mac app. The sidebar, the command palette, and the media viewer are native, and articles show tables and code blocks.

### The Safari extension is gone
Version 0.26.1 was the last one with the Safari extension. If you used Sweeter in Safari, updating removes it: use the Sweeter app instead. Settings and drafts you kept in Safari don’t move to the app.

### What’s new
**More of the Mac.** The sidebar is a real Mac sidebar. The command palette (⇧⌘P) floats above the window, like Spotlight. Photos and videos open in a window of their own, where you can zoom, copy, save, and share. The icon and color picker opens beside the column’s icon.

**Richer X Articles.** Tables show as tables, and code blocks have their language, light coloring, and a **Copy** button. Mentions, hashtags, cashtags, and web addresses in the text are links. Click a mention to see the person’s profile, and close it to go back to where you were in the article.

**Faster.** Scrolling, column updates, and @ suggestions do less work, and Sweeter keeps the Mac less busy in the background.

**Privacy.** The media viewer and the sidebar now load photos, videos, and your accounts’ pictures from X’s public media servers themselves, without your X sign-in. The [Privacy Policy](https://github.com/starl3xx/sweeter/blob/main/PRIVACY.md) says so.

## 0.26.1 (2026-12-22)

Counts are easy to read in every theme, windows close with a short fade, and the compose window has new icons.

### What’s new
**Easier to read.** Like, repost, and reply counts are clear in every theme, and the icons beside them stay soft. (Low contrast, in Settings, still makes them faint.) Posts are no taller. Warnings stay on screen longer, and post times and **Open as Column** are easier to click.

**Quiet motion.** Windows, photos, and messages fade as they close, and you can click what’s behind them at once. Counts roll when you like or repost, a sent post draws its check mark, and the highlight slides to the column or tab you click. The keyboard moves things instantly, and so does everything else when Reduce Motion is on in your Mac’s settings.

**New compose icons.** The compose window’s tools are drawn for Sweeter: a photo with a play sign for media, GIF, a smiley, **B** and *I*, sideways bars for a poll, and a calendar with a clock’s hands for a send time.

## 0.26.0 (2026-12-22)

Posts look more like they do on X, a second X account gets a window of its own, and Sweeter suggests people as you type @. From this version on, the Mac app updates itself.

### What’s new
**Updates install themselves (Mac app).** Sweeter checks once a day and shows what’s new. Click **Install Update**, and it replaces itself and opens again. To skip the question, turn on **Install updates automatically** in Settings ▸ General. This is the last version to install by hand.

**Posts look more like X’s.** Several photos and videos show as one row to swipe, up to the 20 X allows. An X Article’s cover fades into a card of its own color.

**Photo and video size.** Settings ▸ Media has a slider that makes photos, videos, and GIFs shorter, so more posts fit in a column. Theme, appearance, density, and more are now small drawings to click.

**A second X account (Mac app).** **File ▸ Accounts ▸ Open a Second Account…** opens another window, with its own sign-in, columns, filters, drafts, and settings. Switch by clicking its picture in the sidebar, or press ⌃⌘A. The account needs X Pro too.

**@ suggestions.** Type **@** in a post and pick a person by handle or name. Sweeter knows the people whose posts have loaded and the people you follow. About once a week, while you’re away from the keyboard, it has X Pro open your Following list, reads it, and closes it. The list stays on your Mac. To turn this off: Settings ▸ Media ▸ @ suggestions.

**Photos in the compose window.** Two to four photos show as the row X will make of them, and drag to change their order. **Fit** keeps X from cropping a photo, and **Split** cuts a panorama into photos to swipe.

**Moving columns.** Drag a column by its title, or its icon in the sidebar, and the others slide aside to show where it lands.

**View** opens the post or reply you just sent.

**Fixed.**
- X Pro could freeze for seconds, and Sweeter with it, when videos in your columns failed to load.
- A column could stop refreshing after you closed a profile or a conversation.
- An account that never used X Pro couldn’t add a column. Sweeter now offers **Set Up in X Pro**.
- The Live Video window no longer shows x.com’s navigation bar.
- If the Mac app can’t read its settings file, it keeps the file and tells you, instead of writing over it.

Once, after more than five days of use, a small card asks for a star on GitHub. Close it and it doesn’t come back.

## 0.25.3 (2026-10-18)

Live video plays in a window of its own, with Picture in Picture, and crypto address chips say whether an address is a wallet, a token, an NFT, or a contract. Plus a fix for deck text that shrank on its own.

### What’s new
**Live video, in its own window (Mac app).** Click a live video’s card (LIVE) and it plays in a Live Video window, in x.com’s own player and signed in as you. **p** or the title bar button puts it in Picture in Picture. In Safari, or with ⌘-click, it opens on x.com as before.

**Addresses say what they are.** A crypto address chip shows whether the address is a wallet, a token, an NFT, or another contract. Sweeter asks the chain itself, through PublicNode’s public nodes for Base, Ethereum, Arbitrum, Optimism, Polygon, BNB Chain, Robinhood Chain, and Solana. An address counts as a wallet only once it has been used. A token or contract still opens DexScreener; a wallet or NFT gets its own card. To turn it off: Settings ▸ Extras ▸ Contract addresses.

**Fixed.**
- The deck’s text no longer shrinks, with a strip across the top of the columns, when X Pro is slow to refresh them.
- ⌘+, ⌘−, and ⌘0 change the deck’s text size only while the deck’s window is in front, and a note says the new size.
- In the Mac compose window, the count no longer moves the bar as you type, the text and the bar line up with the column, and the emoji tool is no longer a solid disc in Dark mode.
- The loading screen counts only the columns Sweeter will show.

## 0.25.2 (2026-10-15)

A notification column can fold likes and reposts into one row per post, and single-key shortcuts can move. Plus Reading List for posts and a tighter reply card.

### What’s new
**Live video (correction).** This version doesn’t play live video in Sweeter after all: X Pro has no player for it, so a LIVE card opens the video on x.com after a short wait. A fix that plays it in a window of its own is on the way.

**Notification digest.** A notification column’s **…** menu has **Digest Likes and Reposts**: likes and reposts of one post within an hour become one row (“Ann and 3 others liked your post, and Cat reposted it”). Its filters add **From people you follow**, which narrows whichever types are on.

**Your own keys.** Settings ▸ Keyboard ▸ **Change** moves a single key (j, k, l, t, r, b, and the rest) to one you choose, and **Reset All Keys** puts them back. The chord keys (c, g, d), the digits, f, [ ], and the size keys stay put.

**Reading List (Mac app).** A post’s right-click menu has **Add to Reading List**, as a link’s already did.

**Fixed.** In the Mac compose window, a quoted or replied-to post’s card no longer opens tall with the name floating in the middle.

## 0.25.1 (2026-10-15)

Spam replies fold away, threads read as one page, a long post splits into a thread, and the Mac compose window shows quotes and link previews as X will. Plus column health, a browser choice, and Show for mutes.

### What’s new
**Reply-spam shield.** In a conversation, replies from accounts under a month old, from accounts with no profile picture, or that one of your mutes matches fold behind **Show hidden replies** at the end, which says why. You, the post’s author, and people you follow never fold. Settings ▸ General ▸ Reply spam sets the age (a week, a month, 3 months) or turns it off.

**Read Thread.** When an author keeps replying to themselves, **Read Thread** at the top of the conversation opens the whole run in Sweeter’s reader as one page.

**Split into a thread.** A post over 280 characters offers **Split into N posts** beside the count (in the Mac window, in its **…** menu): it becomes a thread, cut at blank lines and sentence ends, each part numbered “1/3” (Settings ▸ Media turns the numbers off).

**The Mac compose window.** A quoted or replied-to post is now a card with the author’s picture, name, and handle, and it no longer stretches into a tall empty box. A link to a page that asks for X’s big card shows it as X will: the picture across the post, with its title on it.

**Column health.** A column’s **…** menu says when X Pro last refreshed it and about how often it does. The clock in the header waits for the column’s own rhythm (Top lists refresh less often), and shows at once when X refuses a refresh.

**Open links in (Mac app).** Settings ▸ General picks the browser links open in, and another one for x.com links if you like.

**Show what a mute hides.** In Settings ▸ Mutes, **Show** brings a mute’s posts back for a moment, each marked with the mute, until **Hide Again**.

## 0.25.0 (2026-10-15)

Watch a post’s video in Picture in Picture while you read on, and keep the searches you use: saved and recent searches, a click away. Quotes look right again in the Mac compose window.

### What’s new
**Picture in Picture.** Press **p** on a post with a video, or click **Picture in Picture** in the viewer or in a video’s right-click menu, and the video plays in the Mac’s floating window, above every app. The window’s close button (or **p** again) stops it; its return button shows it in Sweeter’s viewer again.

**Saved and recent searches.** In **Add a column ▸ Search…** and **Edit Search…**, the bookmark beside the query saves it, and the searches you add or change stay under it as Recent. Click one to use it again. A search column’s **…** menu has **Saved Searches**, which runs one in that column, and the command palette lists them too. They stay on your Mac.

**Fixed:** in the Mac compose window, a quoted post’s name and text spilled over the “Quoting” line above it.

## 0.24.0 (2026-10-15)

Write threads, polls, and scheduled posts, edit a post, and vote in polls, all in Sweeter. X Pro’s own menu for a post, more kinds of columns, decks and lists, and your drafts and scheduled posts on X are here too.

### What’s new
**Write more in Sweeter.** **+** adds a post to make a thread (up to 25), the poll button adds a poll, the schedule button sets a send time, and **ALT** describes a photo. Sweeter sends each one through X Pro’s own composer. **Edit post** (in X Pro’s menu for one of your posts) changes a post you already sent.

**Drafts.** What you write is saved on your Mac as you go, so a quit loses nothing; **⌘S** saves at any time, and **Drafts** lists what you saved. Your drafts on X are there too, and Save also puts a new post in your drafts on X, so X’s other apps have it. Sweeter does this through a Drafts column it adds to your X Pro deck and keeps out of sight (turn it off in Settings ▸ Media ▸ Drafts).

**A Mac compose window (beta, app).** Settings ▸ Media ▸ Compose ▸ **Make it a Mac window** draws the compose window in Sweeter’s look and your theme, with a native text box, photos and video, GIFs, polls, a calendar for the send time, and threads.

**X Pro’s menu for a post.** The **…** button in the action bar shows X Pro’s own menu: Delete, Pin, and Edit on your posts; Mute, Block, Report, Bookmark to Folder, and more on others’. Delete, Pin, Block, and Unfollow ask first. **u** mutes and **x** blocks the author.

**More columns.** Communities, bookmark folders, lists ordered by Top, Priority notifications, and people (a People search, Followers, and Following). **Add a column ▸ Scheduled posts** lists your scheduled posts, with Edit in X Pro and Delete. A column Sweeter can’t show yet keeps its place, with a Show X Pro button.

**Decks, lists, and search.** **New Deck…**, **Edit Deck…**, and **All Decks…** in the deck menu, made through X Pro, so they follow you everywhere. **New List…** opens X Pro’s Create List. **Add a column ▸ Search** has X Pro’s search filters as a form.

**Posts show what X adds.** Edits, Community Notes, reply limits, and square avatars for organizations. Spaces show their title, host, and listeners; live videos and video pages show a play mark. Click a poll choice to vote, then see your vote and the time left. Profiles load Replies, Photos, and Videos again.

**Filters and mutes.** A filter can ask for at least so many likes, reposts, or replies, and for languages. Mutes also check image descriptions, poll choices, link card titles, Article titles, and quoted posts, and each mute says how many loaded posts it hides.

**Keys.** **?** lists every key, and X Pro’s own keys work too: **c n** adds a column, **g h** goes to Home, **d 1** switches to your first deck, and more.

**Also:** a column’s **…** button always shows now, not only when the pointer is over its header.

**Fixed:** X Pro’s page could scroll under Sweeter and show a scrollbar on the right.

## 0.23.2 (2026-10-07)

A reply you post now shows at once in the conversation you have open, the app always opens in Sweeter’s view, and a deck switch resizes the window only when it needs to.

### What’s new
**Your replies, right away.** Reply to a post whose conversation is open, and your reply shows there at once, under the post it answers, as on X. It works in a conversation column too.

**Sweeter’s view at every launch (app).** ⌥X shows X Pro for the moment; the next launch opens in Sweeter again. Signing in to X still happens on X’s own pages, before Sweeter appears.

**Deck switches (app).** Switching to a deck with the same number of columns keeps the window as it is. Another number of columns still fits the window to them.

**Fixed:** an X Article’s cover could look blocky in the reader while the article loaded.

## 0.23.1 (2026-10-07)

For You holds still instead of streaming, the app no longer beeps at keys it ignores, and X Pro’s own page sits below the window’s buttons.

### What’s fixed
**For You holds still.** X Pro updates For You live for some people, and a For You column at the top followed every new post, pushing the rest down. Now new posts wait above, the column stays where you are, and the count shows how many are waiting. Scroll up, or click the column header, to see them. A For You column in its own window holds still too, and so does a media grid, until you click its header.

**No more beeps (app).** A key press that Sweeter didn’t use could make the Mac beep. Sweeter’s windows now ignore such keys quietly, as Safari does.

**X Pro below the window’s buttons (app).** When Sweeter shows X Pro itself (⌥X, X Pro’s own tools, or X’s sign-in page), its page ran up under the window’s buttons. It now starts below them, under a strip in the page’s own color that still moves the window.

## 0.23.0 (2026-10-06)

Write with real bold and italic in a compose window of its own, see posts’ real formatting, and let the window fit your columns. Articles show the posts they embed, and there are 102 more column icons.

### What’s new
**Real bold and italic.** **B** and **I** (⌘B, ⌘I) now make X’s own formatting, the bold and italic X shows, not look-alike letters, and the text box shows real bold and italic as you write. Long posts written with formatting show it in your columns too.

**A compose window of its own (app).** The compose window floats above Sweeter as a window of its own, keeps the size and place you give it, and needs no room in your columns. Settings ▸ Media ▸ Compose turns that off.

**A window that fits (app).** Double-click the window’s left or right edge to fit it to your columns, and switching to a deck with more or fewer columns fits it too. A deck of one column can be as narrow as one column.

**Articles.** A quote of an X Article now shows its title, preview, and cover, and the posts an article embeds show in the reader. Serif is now Iowan Old Style, and Söhne joins the typefaces in the app when it’s installed.

**And more.** 102 more column icons in Icon & Color. A new “You were here” line. In narrow columns, the action bar sets aside only as many buttons as it must, counting only the ones you show, so turning one off makes room for the rest.

**Fixed:** a long post with a photo or video could lose some text from its middle.

## 0.22.0 (2026-10-06)

X Articles open in Sweeter’s own reader, posts show their view count, and you choose what the action bar holds. The bar fits narrow columns, and Bookmarks columns load again.

### What’s new
**Article reader.** Click an X Article and it opens in Sweeter: the cover, title, headings, lists, images, and embedded posts, with the post’s own reply, repost, like, and bookmark buttons under it. **−** and **+** change the text size, and the toolbar offers four typefaces: sans serif, serif, rounded, and monospace. X Pro loads an article’s text with its conversation, so Sweeter opens that conversation in the post’s column and closes it again. ⌘-click opens x.com, and Settings ▸ Media ▸ X Articles turns the reader off.

**View counts.** The action bar shows how many times X counted each post seen.

**Your action bar.** Settings ▸ General ▸ Action bar picks which buttons it holds. The keys (**r**, **t**, **l**, **b**) work either way.

**Narrow columns.** The action bar fits any column width. It spreads across the post, and in the narrowest columns Open on x.com, then Copy link, then the view count step aside.

**Bookmarks columns load again.** X has started moving Bookmarks to a History page that X Pro can’t show in a column, so Bookmarks columns stayed empty, and loading a deck with one opened that page in your browser. Sweeter turns that one change off in X Pro’s page, and blocks any window X Pro tries to open while Sweeter covers it.

**Fixed:** a like or bookmark on a post whose conversation was open could count twice.

## 0.21.0 (2026-10-05)

Write in Sweeter’s own compose window with GIFs, every emoji, and link previews, and put it wherever you like. Token cards get more logos and copy on a click, and About Sweeter plays the new bird.

### What’s new
**A better compose window.** Drag it by its title to put it where you like; it opens there next time. The text box grows as you write, and links are underlined, bare ones like starl3xx.fun/sweeter too. Photos, GIFs, emoji, bold, and italic come first in the toolbar; the tools that open X Pro’s own composer (polls, scheduling, location, and Grok images) sit apart, in gray.

**GIFs.** The GIF button searches X Pro’s own GIFs, from GIPHY, right in the compose window, and they post as X’s own GIFs.

**Every emoji.** The emoji button opens a full picker: search by name, browse by category, set your skin tone, and find the ones you use first. In the app, All Emoji & Symbols opens macOS’s own picker.

**Link previews (app).** A link in the compose window shows its preview card, as X will. Sweeter loads that page once, without cookies. Turn it off in Settings ▸ Media.

**Token cards.** Click a contract address to copy it, and click the ticker or address again to close its card. A token DexScreener has no logo for gets one from GeckoTerminal, when it has one.

**A new bird.** The loading screen’s bird is rebuilt from the icon’s own painting, with a feather fan, and About Sweeter plays it settling into the icon. The icon loses its white edge.

**What Sweeter sends.** New in this version: in the app, a page you link in a post, for its preview; GIPHY’s image servers, for the GIFs you search (the search itself goes to X, as in X Pro); and GeckoTerminal, for a token logo DexScreener lacks. The [Privacy Policy](https://github.com/starl3xx/sweeter/blob/main/PRIVACY.md) has the details.

## 0.20.4 (2026-10-05)

Edit a search column in Sweeter’s own sheet, a flapping bird while your columns load, an option to hide the menu bar icon, and Sweeter’s Privacy Policy and Terms of Use.

### What’s new
**Edit Search… in Sweeter.** The column menu’s Edit Search… opens the same sheet as Add Column, with your query and the search cheat sheet. Save changes the search in X Pro on all your devices. If X Pro doesn’t take the change, X Pro’s own editor opens with your old query, so a half-typed search is never saved.

**A flapping bird.** starl3xx’s bird now flaps on the loading screen, in the app and in Safari. With Reduce Motion on, it holds still.

**Hide the menu bar icon.** Settings ▸ General ▸ Menu bar turns off the bird in the menu bar. Open at Login and Safari Extension Settings… are now in the Sweeter menu too.

**Long titles fit.** A long search query no longer wraps across an opened post’s bar or stretches the column menu: it ends in “…”. Hover the back button to read the whole title.

**Privacy Policy and Terms of Use.** Both are linked from the README: what Sweeter stores, what it sends, and where.

## 0.20.3 (2026-10-05)

A new icon, the fluffy candy bird, and a new loading screen: the bird floats on a soft glow while a line fills as your columns load.

### What’s new
**New icon.** Sweeter’s bird is now fluffy, with the same lollipop swirl on its wing. It’s in the Dock, the Safari extension, and the welcome. If your Dock still shows the old bird, quit Sweeter and open it again.

**New loading screen.** The icon floats on a glow of sky and pink, and a slim line fills as each column loads (“1 of 2 columns”). The Mac app’s first screen matches it, in your theme’s colors, so nothing flashes on launch. With Reduce Motion on, it stays still.

## 0.20.2 (2026-10-05)

Drag a column by its title to move it, and a cheat sheet of X’s search operators when you add a search column.

### What’s new
**Drag to reorder.** Drag a column by its title bar: a bar shows where it lands, the columns scroll near the edge, and Esc puts it back. X Pro keeps the new order on all your devices, and views and merged columns move with their column. ⌥⌘← and ⌥⌘→ still work.

**Search cheat sheet.** **Add a column ▸ Search** lists X’s common operators (`from:`, `url:`, `-filter:replies`, `min_faves:`, and more). Click one to add it, with the part to change already selected.

**Usage data** now includes the theme and appearance you use, so we can see which themes people pick. Turn it off in **Settings ▸ General ▸ Usage data**.

## 0.20.1 (2026-10-04)

A new About window: the icon on a soft sky-and-pink glow, the version and build, Check for Updates… and Release Notes buttons, and a link to follow @starl3xx.

### What’s new
**About Sweeter** (in the Sweeter menu) is now Sweeter’s own window instead of the standard panel. **Check for Updates…** and **Release Notes** are right there, and **@starl3xx** opens the profile in Sweeter, with its Follow button.

## 0.20.0 (2026-10-04)

Four new themes (Sweeter, Catppuccin, Nord, and Dracula), a real Mac Settings window and sheets, the Mac’s Share menu and Quick Look, Like and Reply on alerts, Shortcuts, and an update button in the sidebar.

### What’s new
**Themes.** Sweeter (drawn from its icon), Catppuccin, Nord, and Dracula join Classic, each with a light and a dark side: **Settings ▸ General ▸ Theme**, with **Appearance** set to Match system, Light, or Dark. In the Mac app they are also in **View ▸ Theme**. Winamp Classic is retired; if you used it, you now have Dark.

**More at home on the Mac.**
- Settings is a real Mac settings window (⌘,, now in the Sweeter menu too), and “Preferences” is now “Settings” everywhere.
- Questions such as Remove Column, Unfollow, and naming a layout are macOS sheets.
- Every Share item is the Mac’s own Share menu (Messages, AirDrop, Notes).
- **Post ▸ Quick Look (⌘Y)** shows a post’s photos in Quick Look.
- An alert for a new post has **Like** and **Reply** buttons.
- Shortcuts and Spotlight have New Post, Next Unread, Open Column, and Show Sweeter.
- **Go ▸ Back (⌘[)** leaves a conversation, a profile, or the media viewer; ⌘W closes the top sheet before the window.
- Sweeter follows macOS’s Increase Contrast and Reduce Transparency.

**Updates.** A button above the gear shows when a newer version is out, until you install it, and the update window’s notes scroll instead of being cut off. About now shows a build number (0.20.0 (28)).

## 0.19.1 (2026-10-03)

Usage counts now reach TelemetryDeck reliably, the warnings Sweeter shows are counted (without names or links) so problems get fixed sooner, and the update window’s notes scroll instead of being cut off.

### What’s new
**Usage data** now names Sweeter’s TelemetryDeck namespace, which TelemetryDeck’s current setup asks for. It also counts each kind of warning Sweeter shows, at most once every ten minutes, with @handles, quoted names, and links taken out. Never anything from X. Turn it off in **Preferences ▸ General ▸ Usage data**.

The update window now shows the whole summary of a new version’s notes, and longer notes scroll.

## 0.19.0 (2026-10-03)

A welcome on the first open, a tip when Sweeter opens, Filters & Mutes on one Preferences page, a new Extras tab, anonymous usage counts in the Mac app (off in Preferences ▸ General), and a fix for Open in New Window.

### What’s new
A welcome on the first open: five short slides on reading with the keyboard, acting on posts, making the columns yours, and the command palette, with a Follow button for Sweeter’s developer, starl3xx. **Help ▸ Welcome to Sweeter** shows it again.

After that, a tip in the corner when Sweeter opens (at most every few hours), each with a button that does what it describes. Turn tips off in the tip itself or in **Preferences ▸ General**.

Preferences has two new tabs. **Filters & Mutes** puts both on one page. **Extras** is the place for optional things, starting with the crypto settings (token details and ticker prices), which moved there from General.

**Usage data:** the Mac app now sends anonymous counts through [TelemetryDeck](https://telemetrydeck.com): opens, the welcome and its Follow button, and tips turned off, with the Sweeter version and facts about the Mac such as its macOS version, model, and language. Never anything from X. Turn it off in **Preferences ▸ General ▸ Usage data**. The Safari extension sends nothing.

Fixed: **Open in New Window** showed a second, empty Sweeter instead of the column.

## 0.18.3 (2026-10-02)

GIFs no longer autoplay by default: looping GIFs redraw constantly and were the largest remaining battery cost in a busy timeline. Click a GIF to play it, or turn autoplay back on in **Preferences ▸ Media ▸ GIFs** (that choice is kept).

## 0.18.2 (2026-10-02)

**Check for Updates.** From this version on, Sweeter tells you when a new version is out.

- Mac app: **Sweeter ▸ Check for Updates…**. In Safari: the command palette (⇧⌘P) or Preferences ▸ General ▸ Check Now.
- Sweeter also checks once a day (you can turn that off in Preferences). When there’s a new version, it shows what changed and a Download button.
- To install an update: unzip it and drag Sweeter to Applications, replacing the old one. Your settings and X sign-in carry over.
- About Sweeter now shows where updates and release notes live.

The check asks GitHub for the latest release; nothing is downloaded until you choose Download.

## 0.18.1 (2026-10-02)

Lighter still, for long sessions:

- Long columns draw the newest 200 posts and more as you scroll down, always keeping the posts you’re near. Unread counts and alerts still cover everything.
- A post’s action bar (reply, repost, like…) is built when you hover or select it, in the default hover mode.
- Pop-out windows update only the posts that changed.

Measured on the Mac app at about 11 minutes (0.18.0 vs 0.17): total CPU ~4–5% → 2.8%, GPU work 2.1 → 0.1 ms/s, memory ~1.2 GB → 0.93 GB.

## 0.18.0 (2026-10-02)

Much lighter on battery and memory.

Measured on a Safari tab about 15–20 minutes old, visible: average CPU from ~5% to ~0%, peaks from ~15% to 0.3%, memory from ~1.1 GB to ~0.6 GB. Older sessions used to spike every 30 seconds; that pattern is gone.

- Sweeter’s layout no longer re-measures every post when anything changes.
- Timestamps update only where you can see them, and only when they change.
- X Pro’s refreshes with nothing new no longer redraw anything.
- With the window closed or hidden, nothing is drawn. In the Mac app, alerts and the Dock badge now keep working while the window is closed (they used to wait until you opened it).
- X Pro’s own page underneath Sweeter stops drawing and decoding images nobody can see.
- Smaller avatars where the larger ones weren’t needed.
- If X refuses a column’s refresh (for example, too many requests), the column’s stale clock now says so.

## 0.17.6 (2026-10-02)

Token logos and pills: tickers and contract addresses in posts are now tinted pills with a coin (or the token’s logo), so they stand apart from links. Ticker cards and the token card show the token’s logo when DexScreener has one.

In Safari, logos need Sweeter allowed on cdn.dexscreener.com and dd.dexscreener.com (Safari ▸ Settings ▸ Extensions ▸ Sweeter ▸ Edit Websites). The Mac app needs nothing.

## 0.17.5 (2026-10-02)

Posting: when you post or reply, Sweeter now waits for X’s own answer. It says “Posted” as soon as X confirms, and if X refuses a post it shows X’s reason (“X says: …”) instead of a vague “didn’t confirm” after a long wait. That reason is also included in Report a Problem.

## 0.17.4 (2026-10-02)

**Report a Problem…** If something fails, choose Help ▸ Report a Problem… (Mac app), or Report a Problem… in the command palette (⇧⌘P) or at the bottom of Preferences. It opens a GitHub issue filled in with Sweeter’s version, your macOS or Safari version, X’s language and the last error Sweeter showed (including which step of posting failed). Nothing personal is included, and nothing is sent until you submit it.

## 0.17.3 (2026-10-02)

Crypto in the timeline:
- **Contract addresses** in posts link to DexScreener. Click one for its price, 24-hour change, market cap and liquidity (⌘-click opens DexScreener).
- **Tickers** X tags, like $RSR, read as $RSR (not `ethereum:0x…`) and get a price card under the post.

Prices come from DexScreener’s public API: only for an address you click, and for ticker cards on screen. Both can be turned off in Preferences ▸ General.

## 0.17.2 (2026-10-02)

Notifications: Sweeter asks for permission only when a column has alerts on (never at launch otherwise), and the once-a-week reminder only counts when it actually shows.

## 0.17.1 (2026-10-02)

Notifications: Sweeter now asks for permission when you turn on alerts for a column, and if notifications are off for Sweeter in System Settings, it tells you and opens the right page.

## 0.17.0 (2026-10-02)

The first public test build of Sweeter.
