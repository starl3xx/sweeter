// The Sweeter overlay: a shadow root that covers X Pro and draws its own
// columns from the store. X Pro keeps running underneath and keeps
// refreshing every column; Sweeter never sends a request.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});
  const { escapeHtml: h, compareSort, safeUrl } = Sweeter.util;
  const icon = Sweeter.icon;
  const composeIcon = Sweeter.composeIcon;
  const R = Sweeter.render;

  const DEFAULTS = {
    theme: 'classic', // or a palette in styles.js PALETTES
    skin: 'light', // the appearance: 'system' | 'light' | 'dark'
    fontSize: 14,
    names: 'both',
    media: 'full', // one image whole, several in a row to swipe, as on x.com
    mediaSize: 100, // % of that height: 100 is X's own
    autoplayVideo: false,
    autoplayGifs: false, // looping GIFs redraw constantly; on in Settings ▸ Media
    cards: 'medium', // link previews at two-thirds width save vertical space
    links: 'short',
    quoteMedia: true,
    badges: true,
    longPosts: 'collapsed',
    translations: true, // a post X translated shows the translation, with “Show original”
    repostLabel: 'above',
    actions: 'hover',
    // The action bar's items (Settings ▸ General ▸ Action bar).
    barReply: true,
    barRepost: true,
    barLike: true,
    barViews: true,
    barBookmark: true,
    barMore: true,
    barCopy: true,
    barOpen: true,
    round: true,
    tokenLookup: true, // a click on a contract address shows DexScreener's numbers
    tickerPrices: true, // ticker cards on screen show DexScreener's price
    updateCheck: true, // look for a newer release on GitHub once a day
    updateInstall: false, // Mac app: and install it when Sweeter quits (Sparkle keeps this one: showUpdates)
    savePosts: true, // Mac app: each column's newest posts are saved, for the next start (lib/cache.js)
    tips: true, // a tip when Sweeter opens (at most every few hours: tips.js)
    telemetry: true, // Mac app: anonymous usage counts through TelemetryDeck
    menuBar: true, // Mac app: the bird in the menu bar
    dateFormat: 'relative',
    pinToTop: true,
    counts: true, // engagement counts in columns (an opened post always has them)
    obscureSensitive: true,
    visible: true,
    colWidth: 345,
    accent: 'blue',
    contrast: 'standard',
    pureBlack: false,
    // Per column, by view id (see vidOf). Sweeter only; X Pro never sees them.
    colFilters: {}, // view id (before 0.15: source key) -> ids of the filters that are on
    colDigest: {}, // view id -> true: a notification column's likes and reposts, one row per post per hour
    keyMap: {}, // a default single key -> the key pressed for it instead (Settings ▸ Keyboard)
    colWidths: {}, // view id -> width in px
    colTitles: {}, // view id -> the person’s own title
    colIcons: {}, // view id -> icon name (COL_ICON_GROUPS)
    colTints: {}, // view id -> color id (TINTS)
    colModes: {}, // view id -> 'collapsed' | 'hidden'
    views: [], // Sweeter-only views: { id: 'v:…', src: source key }
    colCleared: {}, // view id -> time (ms): posts from then or before are cleared (Sweeter only)
    colAlerts: {}, // view id -> 'off' | 'banner' | 'sound' (Mac app)
    alertsMuted: false,
    pauseOnHover: true, // a pinned column holds still under the pointer
    dedupe: 'off', // a post already seen in one column: 'dim' | 'hide' | 'off' in the others
    linkBrowser: '', // Mac app: the bundle id of the browser links open in ('' the default one)
    xLinkBrowser: '', // and for x.com and twitter.com links ('' the same as other links)
    replyShield: '30', // conversations: fold replies from accounts newer than this many days ('off': never)
    threadNumbers: true, // a post split into a thread ends each part “ 1/3”
    fit: 'fill', // 'fill' | 'equal' | 'fixed' | 'fit2' … 'fit5'
    snap: false, // columns snap into place when scrolled sideways
    muteNotes: false, // mutes hide notifications too (Tweetbot left them alone)
    density: 'comfortable', // or 'compact'
    colMedia: {}, // view id -> media mode for that column ('full' | 'cropped' | 'small' | 'none')
    colGrid: {}, // view id -> true: the column shows its media as a grid
    merges: [], // merged columns: { id: 'm:…', srcs: [2 to 5 source keys], anchor: view id }
    groups: [], // column groups: { id: 'g:…', name, vids: [view ids] }
    group: '', // the group on screen ('' is every column)
    layouts: [], // saved layouts: { name, at, data: { LAYOUT_KEYS… } }
    composePos: null, // the compose window moved from its usual place: { x, y } in px
    composeHeight: 0, // the compose text box’s least height in px (0: the usual 120)
    composeCards: true, // Mac app: a link in the compose window shows its page’s preview card
    composeWindow: true, // Mac app: the compose window is a window of its own, above Sweeter
    composeNative: true, // Mac app: native AppKit compose window (ComposeWindow.swift)
    composeNativeGraduated: 1, // one-time migration from beta default (false) to default (true)
    soundEffects: false, // Mac app: optional Tapbots-style tactile sound cues (Sounds.swift)
    atFollows: true, // @ suggestions know everyone the reader follows (followsRead)
    xDrafts: true, // drafts on X show in Drafts, from X Pro's Drafts column, which stays out of sight
    articleReader: true, // an X Article opens in Sweeter’s reader (⌘-click: x.com)
    readerSize: 18, // the reader’s text size, in px (READER_SIZES)
    readerFont: 'sans', // the reader’s typeface (READER_FONTS)
    atRecent: [], // people mentioned in posts written here, newest first, for @handle suggestions
    emojiRecent: [], // the emoji picker’s Frequently used, newest first (no skin tone)
    emojiTone: 0, // the emoji picker’s skin tone: 0 (none) to 5 (dark)
  };
  Sweeter.DEFAULTS = DEFAULTS;

  // Within this many pixels of the top, a column counts as “at the top”.
  const PIN_SLOP = 8;
  // For You never follows its newest post. X keeps adding to it, out of
  // time order, so a For You column pinned to the top never held still
  // (reported 2026-10-07: a new post every half second pushed the rest
  // down). New posts wait above, and the count shows how many.
  const follows = (c) => c.key !== 'home-foryou';
  // A closed window has faded by then (styles.js, [hidden]).
  const GONE = 200;
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const KIND_ICON = { merged: 'decks', home: 'home', notifications: 'bell', list: 'list', search: 'search', user: 'profile', likes: 'like', bookmarks: 'bookmark', conversation: 'reply', community: 'people', people: 'people', quotes: 'quote', hidden: 'hide', history: 'pencil', placeholder: 'open' };
  // A source whose title is a stand-in ('List', 'Community', a folder): the
  // column's own title in X Pro's page says it better.
  const standIn = (s) => (s.kind === 'list' && s.title === 'List') || s.kind === 'user' || s.kind === 'conversation' || (s.kind === 'community' && s.key !== 'communities') || /^folder:/.test(s.key) || s.kind === 'people';
  // X Pro column types Sweeter shows only as a placeholder: [title, icon].
  // (Scheduled draws X Pro's list of scheduled posts: renderScheduled.)
  // The key is x:<type>, or x:<type>:<path> (decks.js keyFor).
  const PLACEHOLDERS = {
    explore: ['Explore', 'search'], grok: ['Grok', 'spark'], drafts: ['Drafts', 'doc'], scheduled: ['Scheduled posts', 'schedule'],
    communities: ['Communities', 'people'], community: ['Community', 'people'], folder: ['Bookmark folder', 'folder'], chat: ['Chat', 'chat'],
    trends: ['Trends', 'flame'], topic: ['Topic', 'tag'], event: ['Event', 'calendar'],
    similar: ['Related posts', 'sparkle'], following: ['Following', 'people'], followers: ['Followers', 'people'],
    analytics: ['Account Analytics', 'chartbar'], notes: ['Community Notes', 'people'], place: ['Place', 'location'], broadcast: ['Broadcast', 'live'],
  };
  // Its page on x.com, or '' for what X Pro has and x.com doesn't.
  const pageOf = (key) => {
    const [type, path] = String(key).slice(2).split(/:(.*)/s);
    return { explore: path || '/explore', grok: path || '/i/grok' }[type] || (type === 'other' ? '' : path || '');
  };
  // X's areas that X Pro has no column for, or one Sweeter can't draw: [title,
  // path, icon, search words]. The Mac app's Go menu lists them too.
  const X_AREAS = [
    ['Explore', '/explore', 'search', 'discover for you news sports entertainment'],
    ['Trending', '/explore/tabs/trending', 'flame', 'trends hashtags topics'],
    ['Chat', '/i/chat', 'chat', 'messages dm direct message inbox'],
    ['Grok', '/i/grok', 'spark', 'ai ask'],
    // Its list of drafts, with a Write button: ?action=create would leave an
    // empty draft on X each time (X's code, read 2026-12-28).
    ['Write an Article', '/compose/articles', 'doc', 'articles long post drafts publish'],
    ['Find Lists', '/i/lists/suggested', 'list', 'discover new lists'],
    ['Find Communities', '/i/communities/suggested', 'people', 'discover join community'],
    ['Who to Follow', '/i/connect_people', 'follow', 'suggested people accounts connect'],
  ];
  const placeholderOf = (key) => PLACEHOLDERS[String(key).slice(2).split(':')[0]] || ['X Pro column', 'open'];
  // A column's icon before the person picks one: its kind's, or its placeholder type's.
  const kindIcon = (s) => (s && s.kind === 'placeholder' ? placeholderOf(s.key)[1] : KIND_ICON[s ? s.kind : '']) || 'home';
  // A column’s own icon, chosen in the Icon & Color picker: [name, label, search words].
  const COL_ICON_GROUPS = [
    ['Columns', [
      ['home', 'Home', 'house timeline following'],
      ['bell', 'Notifications', 'bell alerts'],
      ['alert', 'Alert', 'bell badge'],
      ['mention', 'Mentions', 'at replies'],
      ['list', 'List', ''],
      ['search', 'Search', 'magnifying glass'],
      ['user', 'Person', 'profile'],
      ['profile', 'Profile', 'person circle account'],
      ['people', 'People', 'friends two'],
      ['group3', 'Group', 'people team community three'],
      ['like', 'Likes', 'heart love'],
      ['bookmark', 'Bookmarks', 'saved'],
      ['chat', 'Conversation', 'chat bubbles replies'],
      ['inbox', 'Inbox', 'tray'],
      ['mail', 'Mail', 'envelope messages dm'],
      ['megaphone', 'Announcements', 'megaphone loud'],
      ['live', 'Live', 'broadcast radio waves'],
      ['eye', 'Watching', 'eye see'],
      ['verified', 'Verified', 'seal check'],
      ['star', 'Star', 'favorite'],
      ['flag', 'Flag', ''],
      ['pin', 'Place', 'pin map location'],
      ['hash', 'Topic', 'number hashtag'],
      ['tag', 'Tag', 'label'],
      ['paperplane', 'Sent', 'paper plane send'],
      ['reply', 'Replies', 'reply answers'],
      ['repost', 'Reposts', 'retweet share'],
      ['bubble', 'Comments', 'bubble talk'],
      ['question', 'Questions', 'ask help'],
      ['poll', 'Polls', 'vote survey'],
      ['compose', 'Drafts', 'write compose'],
      ['wave', 'Hello', 'wave intros greetings'],
      ['clap', 'Kudos', 'applause clap praise'],
    ]],
    ['Work and Money', [
      ['briefcase', 'Work', 'job briefcase'],
      ['chart', 'Markets', 'stocks trend line'],
      ['chartbar', 'Stats', 'chart bar analytics'],
      ['pie', 'Data', 'pie chart analytics'],
      ['coin', 'Crypto', 'bitcoin btc coin'],
      ['dollar', 'Money', 'dollar finance'],
      ['bank', 'Government', 'bank building columns politics'],
      ['city', 'Companies', 'city buildings office'],
      ['cart', 'Shopping', 'cart buy'],
      ['bag', 'Store', 'bag shop'],
      ['card', 'Payments', 'credit card'],
      ['doc', 'Docs', 'document text'],
      ['folder', 'Folder', ''],
      ['calendar', 'Calendar', 'events date'],
      ['clock', 'Time', 'clock'],
      ['hourglass', 'Hourglass', 'time wait'],
      ['target', 'Target', 'scope goal'],
      ['trophy', 'Trophy', 'win award'],
      ['crown', 'Crown', 'king vip'],
      ['diamond', 'Diamond', 'gem'],
      ['scale', 'Law', 'scale justice weight'],
      ['bear', 'Down', 'bear market decline chart'],
      ['cash', 'Cash', 'banknote money bills'],
      ['btc', 'Bitcoin', 'btc crypto'],
      ['swaps', 'Trading', 'swap exchange trade'],
      ['percent', 'Rates', 'percent interest yield'],
      ['euro', 'Euro', 'eur europe currency'],
      ['pound', 'Pound', 'gbp sterling uk currency'],
      ['yen', 'Yen', 'jpy japan currency'],
      ['rupee', 'Rupee', 'inr india currency'],
      ['storefront', 'Shops', 'storefront retail small business'],
      ['shipping', 'Shipping', 'box package delivery'],
      ['truck', 'Logistics', 'truck freight supply chain'],
      ['signature', 'Deals', 'signature contract sign'],
      ['checklist', 'Tasks', 'checklist todo'],
      ['notes', 'Notes', 'note text memo'],
      ['pencil', 'Writing', 'pencil edit writers'],
      ['paperclip', 'Attachments', 'paperclip files'],
      ['archive', 'Archive', 'archive box saved'],
      ['gauge', 'Dashboard', 'gauge speed metrics'],
    ]],
    ['Tech and Science', [
      ['code', 'Code', 'developer programming'],
      ['terminal', 'Terminal', 'shell cli'],
      ['cpu', 'Chips', 'cpu hardware'],
      ['laptop', 'Laptop', 'computer mac'],
      ['phone', 'Phone', 'iphone mobile'],
      ['server', 'Servers', 'rack infrastructure'],
      ['cloud', 'Cloud', ''],
      ['wifi', 'Internet', 'wifi network'],
      ['activity', 'Bolt', 'lightning energy fast'],
      ['bolt2', 'Power', 'bolt circle energy'],
      ['spark', 'AI', 'sparkles magic'],
      ['sparkle', 'Sparkle', 'star shine'],
      ['brain', 'Ideas', 'brain mind'],
      ['bulb', 'Idea', 'lightbulb'],
      ['atom', 'Science', 'atom physics'],
      ['flask', 'Lab', 'flask chemistry'],
      ['bug', 'Bugs', 'ladybug'],
      ['hammer', 'Build', 'hammer tools'],
      ['wrench', 'Tools', 'wrench screwdriver'],
      ['gear', 'Settings', 'gear'],
      ['cube', 'Cube', '3d block'],
      ['key', 'Keys', 'key'],
      ['lock', 'Private', 'lock security'],
      ['shield', 'Security', 'shield'],
      ['link', 'Links', 'link url'],
      ['infinity', 'Infinity', 'forever loop'],
      ['globe', 'World', 'globe earth international'],
      ['braces', 'APIs', 'curly braces json developer'],
      ['command', 'Mac', 'command key apple'],
      ['desktop', 'Desktop', 'computer imac'],
      ['memory', 'Memory', 'ram chip'],
      ['drive', 'Storage', 'drive disk'],
      ['network', 'Network', 'nodes graph'],
      ['antenna', 'Signal', 'antenna radio waves wireless'],
      ['qr', 'QR Code', 'qr scan'],
      ['battery', 'Battery', 'charge power'],
      ['evcar', 'EVs', 'electric car charging'],
      ['wand', 'Generative', 'wand magic stars ai'],
      ['waveform', 'Voice', 'waveform audio speech'],
      ['function', 'Math', 'function formula'],
      ['binoculars', 'Research', 'binoculars explore'],
      ['testtube', 'Biotech', 'test tubes biology lab'],
      ['microbe', 'Microbes', 'microbe virus germs'],
    ]],
    ['Media and Culture', [
      ['news', 'News', 'newspaper'],
      ['book', 'Book', 'reading'],
      ['books', 'Library', 'books'],
      ['grad', 'Education', 'school graduation'],
      ['photo', 'Photos', 'image picture'],
      ['camera', 'Camera', ''],
      ['video', 'Video', 'camera'],
      ['film', 'Film', 'movies cinema'],
      ['tv', 'TV', 'television shows'],
      ['music', 'Music', 'note song'],
      ['mic', 'Podcasts', 'microphone audio'],
      ['headphones', 'Audio', 'headphones listen'],
      ['guitar', 'Guitars', 'band'],
      ['brush', 'Art', 'paintbrush draw'],
      ['palette', 'Design', 'palette color'],
      ['theater', 'Theater', 'masks drama arts'],
      ['game', 'Games', 'gaming controller'],
      ['dice', 'Dice', 'games luck'],
      ['puzzle', 'Puzzle', 'games piece'],
      ['party', 'Party', 'popper celebrate'],
      ['quote', 'Quotes', 'quote bubble'],
      ['emoji', 'Fun', 'smile face emoji memes'],
      ['playrect', 'Streaming', 'play video youtube'],
      ['popcorn', 'Movies', 'popcorn cinema'],
      ['ticket', 'Events', 'ticket concerts shows'],
      ['radio', 'Radio', 'radio broadcast'],
      ['sing', 'Singing', 'microphone karaoke vocals'],
      ['piano', 'Piano', 'keys music'],
      ['aperture', 'Photography', 'aperture lens'],
      ['artframe', 'Gallery', 'art frame nft collectibles'],
      ['arts', 'Arts', 'masks paintbrush culture'],
      ['dictionary', 'Words', 'dictionary language'],
      ['versus', 'Rivalry', 'flags crossed versus competition'],
    ]],
    ['Sports and Outdoors', [
      ['sports', 'Sports', 'court'],
      ['football', 'Football', 'nfl'],
      ['basketball', 'Basketball', 'nba hoops'],
      ['baseball', 'Baseball', 'mlb'],
      ['soccer', 'Soccer', 'football fifa'],
      ['tennis', 'Tennis', 'racket'],
      ['hockey', 'Hockey', 'nhl puck'],
      ['golf', 'Golf', ''],
      ['run', 'Running', 'fitness'],
      ['bike', 'Cycling', 'bicycle bike'],
      ['dumbbell', 'Fitness', 'gym workout dumbbell'],
      ['medal', 'Medal', 'award olympics'],
      ['mountain', 'Mountains', 'outdoors hiking'],
      ['tent', 'Camping', 'tent outdoors'],
      ['tree', 'Tree', 'nature'],
      ['leaf', 'Nature', 'leaf green climate'],
      ['flame', 'Flame', 'hot fire trending'],
      ['drop', 'Water', 'drop'],
      ['sun', 'Sun', 'weather summer'],
      ['moon', 'Night', 'moon'],
      ['snow', 'Winter', 'snowflake cold'],
      ['rain', 'Weather', 'rain cloud'],
      ['walk', 'Walking', 'walk steps'],
      ['hike', 'Hiking', 'hike trail'],
      ['climb', 'Climbing', 'climb bouldering'],
      ['ski', 'Skiing', 'ski snow'],
      ['surf', 'Surfing', 'surf waves'],
      ['swim', 'Swimming', 'swim pool'],
      ['yoga', 'Yoga', 'yoga stretch'],
      ['boxing', 'Boxing', 'boxing fight mma'],
      ['skate', 'Skating', 'skateboard'],
      ['volleyball', 'Volleyball', ''],
      ['cricket', 'Cricket', ''],
      ['checkered', 'Racing', 'checkered flag f1 motorsport'],
      ['motorcycle', 'Motorcycles', 'motorbike'],
      ['stopwatch', 'Stopwatch', 'time race'],
      ['beach', 'Beach', 'umbrella summer'],
      ['sunrise', 'Morning', 'sunrise dawn'],
      ['temp', 'Temperature', 'thermometer heat'],
      ['wind', 'Wind', 'breeze'],
      ['storm', 'Storms', 'lightning thunder'],
      ['tornado', 'Tornado', ''],
      ['hurricane', 'Hurricane', 'tropical storm'],
      ['globeAm', 'Americas', 'globe americas us'],
      ['globeEu', 'Europe and Africa', 'globe europe africa'],
      ['globeAs', 'Asia and Oceania', 'globe asia australia'],
    ]],
    ['Life', [
      ['cup', 'Coffee', 'cup tea'],
      ['fork', 'Food', 'fork knife restaurant'],
      ['wine', 'Wine', 'drinks'],
      ['cake', 'Birthday', 'cake'],
      ['carrot', 'Cooking', 'carrot vegetables'],
      ['paw', 'Pets', 'paw dog cat animals'],
      ['bird', 'Birds', 'bird'],
      ['fish', 'Fish', 'fishing'],
      ['car', 'Cars', 'auto driving'],
      ['plane', 'Travel', 'airplane flights'],
      ['boat', 'Sailing', 'boat'],
      ['map', 'Map', 'travel'],
      ['location', 'Local', 'location arrow nearby'],
      ['gift', 'Gifts', 'present'],
      ['health', 'Health', 'medical cross'],
      ['pills', 'Medicine', 'pills pharma'],
      ['family', 'Family', 'kids parents'],
      ['heartcircle', 'Love', 'heart'],
      ['thumbsup', 'Thumbs Up', 'good like'],
      ['mug', 'Tea', 'mug coffee hot drink'],
      ['takeout', 'Takeout', 'takeout delivery fast food'],
      ['dog', 'Dogs', 'dog puppy'],
      ['cat', 'Cats', 'cat kitten'],
      ['lizard', 'Reptiles', 'lizard'],
      ['teddy', 'Kids', 'teddy bear toys'],
      ['stroller', 'Parenting', 'stroller baby'],
      ['sleep', 'Sleep', 'bed rest'],
      ['mindbody', 'Wellness', 'meditation mind body'],
      ['mind', 'Psychology', 'brain head mental'],
      ['tshirt', 'Fashion', 'tshirt clothes'],
      ['shoe', 'Sneakers', 'shoes kicks'],
      ['handbag', 'Style', 'handbag accessories'],
      ['glasses', 'Glasses', 'eyeglasses reading'],
      ['scissors', 'Crafts', 'scissors diy'],
      ['bus', 'Transit', 'bus public transport'],
      ['train', 'Trains', 'rail'],
      ['ferry', 'Ferry', 'boat crossing'],
      ['departure', 'Departures', 'airport takeoff'],
      ['suitcase', 'Trips', 'suitcase luggage vacation'],
      ['fuel', 'Fuel', 'gas pump prices'],
      ['signpost', 'Directions', 'signpost way'],
      ['cabin', 'Cabin', 'lodge house getaway'],
    ]],
  ];
  // Settings rows for General, Media and Extras: the Mac app’s native Settings
  // window (SettingsWindow.swift) draws this list via prefsSnapshot(). k:
  // select, check, range, swatches, sep (a divider) or head (a titled group).
  // lbl: the row’s label names a checkbox. tiles: a select whose choices are
  // drawings (art.js), as [value, short name, whole name]; size: a range with
  // a drawing of what it does. `whole` rows are for the whole app, not one
  // account: with two accounts, the first one's Settings has them (Accounts.swift).
  const PREF_ROWS = {
    general: [
      { k: 'tiles', key: 'theme', label: 'Theme', opts: [['classic', 'Classic']].concat(Object.entries(Sweeter.PALETTES || {}).map(([id, p]) => [id, p.name])) },
      { k: 'tiles', key: 'skin', label: 'Appearance', opts: [['system', 'System', 'Match system'], ['light', 'Light'], ['dark', 'Dark']] },
      { k: 'swatches', key: 'accent', label: 'Accent color', note: 'For the Classic theme; the others bring their own.' },
      { k: 'select', key: 'contrast', label: 'Contrast', opts: [['low', 'Low'], ['standard', 'Standard'], ['high', 'High']] },
      { k: 'check', key: 'pureBlack', label: 'Dark mode', text: 'Pure black background', note: 'For OLED displays and dark rooms.' },
      { k: 'sep' },
      { k: 'range', key: 'fontSize', label: 'Font size', min: 11, max: 21, step: 1, unit: 'pt' },
      { k: 'tiles', key: 'density', label: 'Density', opts: [['comfortable', 'Comfortable'], ['compact', 'Compact']] },
      { k: 'range', key: 'colWidth', label: 'Column width', min: 280, max: 520, step: 5, unit: 'px' },
      { k: 'tiles', key: 'fit', label: 'Columns', opts: [['fill', 'Fill', 'Fill the window'], ['equal', 'Equal', 'Equal widths, fill the window'], ['fixed', 'Fixed', 'Fixed width, scroll sideways'], ['fit2', 'Fit 2', 'Two on screen, scroll for the rest'], ['fit3', 'Fit 3', 'Three on screen, scroll for the rest'], ['fit4', 'Fit 4', 'Four on screen, scroll for the rest'], ['fit5', 'Fit 5', 'Five on screen, scroll for the rest']], note: 'Fit ignores widths set on single columns.' },
      { k: 'check', key: 'snap', label: '', text: 'Snap columns into place when scrolling sideways' },
      { k: 'sep' },
      { k: 'select', key: 'names', label: 'Display name', opts: [['full', 'Full name'], ['user', 'Username'], ['both', 'Both']] },
      { k: 'select', key: 'dateFormat', label: 'Date format', opts: [['relative', 'Relative'], ['absolute', 'Absolute']] },
      { k: 'select', key: 'repostLabel', label: 'Reposts', opts: [['above', '“Name reposted” above, like X Pro'], ['below', '“Reposted by” below, like Tweetbot']] },
      { k: 'select', key: 'longPosts', label: 'Long posts', opts: [['collapsed', 'Fold after a few lines'], ['expanded', 'Show in full']], note: 'Posts longer than 280 characters. “Show more” opens one.' },
      { k: 'check', key: 'translations', label: 'Translations', text: 'Show X’s translations of posts', note: 'X sends some posts already translated into your language, by your settings on X. “Show original” above one switches it back.' },
      { k: 'select', key: 'actions', label: 'Post action buttons', opts: [['always', 'Show always'], ['hover', 'Show on mouseover']] },
      { k: 'sep' },
      { k: 'check', key: 'round', label: 'Avatars', text: 'Round avatars' },
      { k: 'check', key: 'menuBar', label: 'Menu bar', text: 'Show Sweeter in the menu bar', lbl: true, app: true, whole: true },
      { k: 'check', key: 'soundEffects', label: 'Sounds', text: 'Play subtle sound effects', note: 'Soft tactile sounds for posting, likes, bookmarks, and navigation. Follows your Mac’s Sound Effects volume.', app: true, whole: true },
      // The Mac app lists the browsers installed (SettingsWindow.swift); the
      // one option is what '' means.
      { k: 'browser', key: 'linkBrowser', label: 'Open links in', opts: [['', 'Default browser']], app: true, whole: true },
      { k: 'browser', key: 'xLinkBrowser', label: 'Open X links in', opts: [['', 'Same as other links']], note: 'Links to x.com and twitter.com, such as a post opened on x.com.', app: true, whole: true },
      { k: 'check', key: 'updateCheck', label: 'Updates', text: 'Check for updates once a day', btn: ['Check Now', 'check-updates'], note: 'Asks GitHub for the latest release.', lbl: true, whole: true },
      { k: 'check', key: 'updateInstall', text: 'Install updates automatically', note: 'Downloads a new version when a check finds one, and installs it when you quit Sweeter. Off: Sweeter asks first.', app: true, whole: true },
      { k: 'check', key: 'tips', label: 'Tips', text: 'Show a tip when Sweeter opens', btn: ['Show One Now', 'tip-show'], lbl: true },
      { k: 'check', key: 'telemetry', label: 'Usage data', text: 'Send anonymous usage counts', note: 'Anonymous counts, through TelemetryDeck, of opens, the welcome and its Follow button, tips turned off, and the warnings Sweeter shows (without names or links), with the Sweeter version, the theme and appearance you use, and facts about the Mac such as its macOS version, model, and language. Never anything from X.', lbl: true, app: true, whole: true },
      { k: 'check', key: 'badges', label: 'Checkmarks', text: 'Show verified checkmarks and organization badges' },
      { k: 'check', key: 'counts', label: 'Engagement counts', text: 'Show engagement counts in columns', note: 'Replies, reposts, likes, and views under each post, and followers in a list of people. Off, the buttons stay, and a post you open still shows its counts.' },
      { k: 'check', key: 'pinToTop', label: 'Timeline', text: 'Pin timeline to top when at top', note: 'Clicking a column header also jumps to the newest post and keeps it pinned. For You never pins: X adds to it all the time.' },
      { k: 'check', key: 'pauseOnHover', label: '', text: 'Hold a pinned column still under the pointer', note: 'New posts wait above; the count shows how many.' },
      { k: 'check', key: 'savePosts', label: 'Saved posts', text: 'Show your last posts while X Pro loads', btn: ['Empty Cache', 'cache-empty'], note: 'Sweeter saves the newest posts of each column on this Mac and shows them when it opens, until X Pro has loaded new ones. They never leave this Mac. Posts older than a day are deleted when Sweeter opens, and signing out of X deletes them too. Empty Cache deletes them now, with the pictures and files kept from X, for every account. You stay signed in.', lbl: true, app: true },
      { k: 'select', key: 'dedupe', label: 'Seen elsewhere', opts: [['off', 'Show every post as usual'], ['dim', 'Dim posts you saw earlier in another column'], ['hide', 'Hide them']], note: 'A post counts as seen after a second on screen. Two copies on screen together are never dimmed.' },
      { k: 'select', key: 'replyShield', label: 'Reply spam', opts: [['off', 'Show every reply'], ['7', 'Fold replies from accounts under a week old'], ['30', 'Fold replies from accounts under a month old'], ['90', 'Fold replies from accounts under 3 months old']], note: 'In a conversation. Replies from accounts with no profile picture, or that one of your mutes matches, fold too. You, the post’s author, and people you follow never fold. “Show hidden replies” at the end brings them back.' },
      { k: 'head', label: 'Action bar' },
      { k: 'check', key: 'barReply', label: 'Show', text: 'Reply' },
      { k: 'check', key: 'barRepost', label: '', text: 'Repost' },
      { k: 'check', key: 'barLike', label: '', text: 'Like' },
      { k: 'check', key: 'barViews', label: '', text: 'Views', note: 'How many times X counted the post seen. Needs Engagement counts on, except in a post you open.' },
      { k: 'check', key: 'barBookmark', label: '', text: 'Bookmark' },
      { k: 'check', key: 'barMore', label: '', text: 'More: X Pro’s menu for the post' },
      { k: 'check', key: 'barCopy', label: '', text: 'Copy link' },
      { k: 'check', key: 'barOpen', label: '', text: 'Open on x.com', note: 'In a narrow column, Open on x.com, then Copy link, then views step aside, only as many as the room needs: turning one off makes room for the others. The keys work either way: r, t, l, and b.' },
    ],
    media: [
      { k: 'tiles', key: 'media', label: 'Photos and videos', opts: [['full', 'Row', 'A row to swipe, like X'], ['cropped', 'Grid', 'Cropped grid'], ['small', 'Small', 'A thumbnail beside the text'], ['none', 'None', 'No photos or videos']], note: 'In the row, each photo or video keeps its own shape, up to 80% of the post’s width; the viewer shows it whole. One alone is never cropped.' },
      { k: 'size', key: 'mediaSize', label: 'Photo and video size', min: 30, max: 100, step: 5, unit: '%', note: 'Smaller photos, videos, and GIFs fit more posts in a column. Full size is as tall as on x.com. A post you open shows them at full size.' },
      { k: 'check', key: 'autoplayVideo', label: 'Videos', text: 'Auto-play videos in the timeline, muted' },
      { k: 'check', key: 'autoplayGifs', label: 'GIFs', text: 'Auto-play and loop GIFs' },
      { k: 'check', key: 'obscureSensitive', label: 'Sensitive media', text: 'Obscure possibly sensitive media' },
      { k: 'sep' },
      { k: 'tiles', key: 'cards', label: 'Link previews', opts: [['large', 'Large', 'Large, full width'], ['medium', 'Medium', 'Medium, two-thirds width'], ['compact', 'Compact'], ['none', 'None']] },
      { k: 'check', key: 'composeWindow', label: 'Compose', text: 'Write posts in a window of their own', note: 'Like Mail’s compose window: it keeps the size and place you give it, shows in Mission Control, and needs no room in the columns.', app: true },
      { k: 'check', key: 'composeNative', label: '', text: 'Use native Mac compose window', note: 'Native text, bold and italic, photos and video, GIFs, polls, scheduling, threads, and a toolbar in the title bar. Turn off to use the web composer instead.', app: true },
      { k: 'check', key: 'threadNumbers', label: '', text: 'Number the posts of a split thread (1/3)', note: 'A post over 280 characters offers to split into a thread, cut at sentence ends.' },
      { k: 'check', key: 'composeCards', label: '', text: 'Preview a link while you write a post', note: 'Loads that page once, without cookies, for its title and image, so the site sees the visit. Never for links to X.', app: true },
      { k: 'check', key: 'atFollows', label: '@ suggestions', text: 'Suggest everyone you follow', note: 'When you type @ in a post. About once a week, while you’re away from the keyboard and mouse, Sweeter has X Pro open your Following list, reads it, and closes it again. The list is saved on this Mac only. Off, that list is deleted, and Sweeter suggests people from the posts it has loaded and those you mentioned.' },
      { k: 'check', key: 'xDrafts', label: 'Drafts', text: 'Keep drafts on X too', note: 'Drafts lists your drafts on X, and Save also saves a new post to them, with its photos, video, or GIF (a poll, a thread, a reply, a send time, and who can reply stay on this Mac). Sweeter uses a Drafts column in your X Pro deck, adds one if needed, and keeps it out of sight. A draft on X with only text opens here; one with media, a reply, a quote, or a thread opens in X Pro’s composer.' },
      { k: 'select', key: 'links', label: 'Links', opts: [['short', 'Short, as X shows them'], ['domain', 'Domain only'], ['full', 'Full address']] },
      { k: 'check', key: 'quoteMedia', label: 'Quoted posts', text: 'Show a thumbnail of the media in quoted posts' },
      { k: 'check', key: 'articleReader', label: 'X Articles', text: 'Open X Articles in Sweeter’s reader', note: 'X Pro loads an article’s text with its conversation, which Sweeter opens in the post’s column and closes again. ⌘-click opens x.com.' },
    ],
    extras: [
      { k: 'head', label: 'Crypto' },
      { k: 'check', key: 'tokenLookup', label: 'Contract addresses', text: 'Show token details when you click a contract address', note: 'Asks the chain (PublicNode) whether an address on screen is a wallet, a token, or an NFT, and DexScreener only when you click an address or ticker card (GeckoTerminal for a logo DexScreener lacks). Off: they open DexScreener.', lbl: true },
      { k: 'check', key: 'tickerPrices', label: 'Ticker cards', text: 'Show prices on ticker cards', note: 'Asks DexScreener for the prices of ticker cards on screen, every few minutes at most, and GeckoTerminal for a logo DexScreener lacks.', lbl: true },
    ],
  };

  // The article reader’s typefaces (data-font on .rd, styles.js) and text
  // sizes, in px.
  // Söhne is not part of macOS: it shows only where it is installed (and
  // the page may use it; Safari keeps most installed fonts from pages).
  const READER_FONTS = [['sans', 'Sans serif'], ['sohne', 'Söhne'], ['serif', 'Serif (Iowan Old Style)'], ['rounded', 'Rounded'], ['mono', 'Monospace']];
  const READER_SIZES = [14, 16, 18, 20, 22, 25, 28];
  // The Keyboard page’s list (the Settings sheet and the Mac app’s window).
  const KEY_LIST = [
    ['j', 'Next post'], ['k', 'Previous post'], ['l', 'Like or unlike'],
    ['t', 'Repost or quote'], ['⌥ t', 'Quote'],
    ['r', 'Reply'], ['n', 'New post'],
    ['b', 'Bookmark or remove bookmark'],
    ['u', 'Mute the author on X'], ['x', 'Block the author on X (asks first)'],
    ['⌘ Return', 'Send from the compose window'], ['⌘ S', 'Save the post as a draft'], ['Esc', 'Close compose (it asks to save a draft)'],
    ['⌘ B', 'Bold selected text'], ['⌘ I', 'Italic selected text'],
    ['o', 'Open media or link'], ['Return  →', 'Open the conversation here'],
    ['⌘ Y', 'Quick Look the post’s photos (Mac app)'], ['p', 'Picture in Picture for the post’s video'],
    ['←', 'Back from a conversation'], ['← →', 'Previous, next photo in the viewer'],
    ['Tab', 'Next column'], ['1 to 9', 'Jump to a column'],
    ['Space', 'Page down'], ['⌘ ↑  ⌘ ↓', 'Top (pins), bottom'],
    ['⌘ K', 'Mark column as read'], ['.', 'Newest posts (top of the column)'],
    ['s', 'Copy the link to the post'], ['?', 'Keyboard shortcuts'], [',  ⌘ ,', 'Settings'],
    ['⌘ F  /', 'Find in the column'], ['⌥ 1', 'Filter 1 on or off (⌥2 to ⌥9: the others)'],
    ['⌥ 0', 'All filters off'], ['Return', 'From Find to the results'],
    ['c  n', 'Add a column (also ⌥⌘N)'], ['c  ⌫', 'Remove the column (asks first)'],
    ['c  u', 'Undo removing a column'], ['c  o', 'Column menu'],
    ['c  1', 'Column 1 (c 0: the last one)'], ['c  d', 'Copy the column in X Pro'], [']  [', 'Next, previous column'],
    ['g  h', 'Go to Home (g n Notifications, g r Mentions, g i a list, g b Bookmarks, g l Likes)'],
    ['g  e', 'Go to Explore (g t Scheduled, g g Grok) when the deck has one'], ['g  f', 'Drafts, with your drafts on X'],
    ['g  p', 'Your profile (g s Settings, g d Display, g m X Chat on x.com)'], ['⌘ [', 'Back from a conversation or profile (Mac app)'],
    ['⌘ J', 'Next column with unread posts (⇧⌘J: previous)'], ['⌥ ⌘ K', 'Clear every column (Sweeter only)'],
    ['⌥ ⌘ ←', 'Move the column left in X Pro (⌥⌘→: right)'], ['d  1', 'Deck 1 (d n new, d e edit, d m manage)'],
    ['⇧ ⌘ P', 'Command palette: every command, by typing'], ['⌥ ⌘ 1', 'Deck 1 (to ⌥⌘9)'], ['⌃ ⌘ 1', 'Group 1 (⌃⌘0: every column)'],
    ['⌃ ⌘ A', 'Switch to your other account (Mac app)'],
    ['Esc', 'Deselect, close'], ['⌥ X', 'Switch to X Pro'],
  ];
  // What a layout holds: Sweeter’s own arrangement, never X Pro’s decks.
  const LAYOUT_KEYS = ['colDigest', 'colFilters', 'colWidths', 'colTitles', 'colIcons', 'colTints', 'colModes', 'colAlerts', 'colMedia', 'colGrid', 'views', 'merges', 'groups', 'group', 'fit', 'snap', 'density'];
  const REBUILD = new Set(['density', 'barReply', 'barRepost', 'barLike', 'barViews', 'barBookmark', 'barMore', 'barCopy', 'barOpen', 'actions', 'tickerPrices', 'muteNotes', 'dedupe', 'repostLabel', 'longPosts', 'translations', 'badges', 'dateFormat', 'counts', 'obscureSensitive', 'media', 'autoplayVideo', 'autoplayGifs', 'cards', 'quoteMedia']);
  const REPLY_OPTIONS = ['Everyone', 'Accounts you follow', 'Accounts you follow and who they follow', 'Only accounts you mention', 'Verified accounts'];
  // The picker’s categories (emoji-test.txt’s groups), each with its symbol.
  const EMO_TABS = [['recent', 'clock', 'Frequently used'], ['Smileys & Emotion', 'emoji'], ['People & Body', 'people'], ['Animals & Nature', 'paw'], ['Food & Drink', 'fork'], ['Travel & Places', 'plane'], ['Activities', 'football'], ['Objects', 'bulb'], ['Symbols', 'hash'], ['Flags', 'flag']];
  const EMO_TONES = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];
  // Frequently used, before the person has used any.
  const EMOJI = '😂 ❤️ 🔥 👀 🙏 😭 🫡 💯 🚀 ✅ 👍 👏 🤝 🎉 😅 🤔 🙌 😎 🥲 😬 💀 🤯 🫠 ✨ ⚡️ 🧠 📈 📉 💰 🪙 🎯 🛠️ 🤖 🙃 ☕️ 🍿 ⚾️ 🏈 🐐 👋'.split(' ');
  const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime'];
  const DURATION_LABEL = { day: '1 Day', week: '1 Week', month: '1 Month', forever: 'Forever' };
  const XF = Sweeter.filters;
  // Accent colors: [id, name, light-theme color, dark-theme color]. Blue is
  // Tweetbot’s own pair. The others keep at least Tweetbot’s 3.4:1 contrast
  // on white. “Match macOS” follows the Mac’s accent color setting.
  const SYS_ACCENT = '-apple-system-control-accent';
  const ACCENTS = [
    ['blue', 'Blue', '#4590E6', '#B2D6FF'],
    ['purple', 'Purple', '#8A56D6', '#CDB4FF'],
    ['pink', 'Pink', '#D63F7A', '#FFB3D0'],
    ['red', 'Red', '#D9443A', '#FFB4AD'],
    ['orange', 'Orange', '#C8650F', '#FFC894'],
    ['yellow', 'Yellow', '#A67C00', '#FFE08A'],
    ['green', 'Green', '#2B8F48', '#A8E6B8'],
    ['teal', 'Teal', '#1A8A96', '#9EE3EA'],
    ['graphite', 'Graphite', '#6E6E73', '#C7C7CC'],
    ['system', 'Match macOS', SYS_ACCENT, 'color-mix(in srgb, ' + SYS_ACCENT + ' 45%, #fff)'],
  ];
  // A column’s color: the accent colors, less Match macOS.
  const TINTS = ACCENTS.filter((a) => a[0] !== 'system');

  function mount(opts) {
    const { store, xpro } = opts;
    const settings = Object.assign({}, DEFAULTS, opts.settings);
    // 0.1 stored “thumbs” (large, small, none); 0.2 calls it “media”.
    if (opts.settings && opts.settings.thumbs && !opts.settings.media) settings.media = { large: 'full', small: 'small', none: 'none' }[opts.settings.thumbs] || 'full';
    delete settings.thumbs;
    // 0.15 dimmed posts “read” elsewhere by default, and a column pinned to
    // the top counted everything it had loaded as read: off, once, for all.
    if (!settings.dedupeV2) settings.dedupe = 'off';
    settings.dedupeV2 = 1;
    // 0.20 retired the Winamp Classic theme: its readers get Dark.
    if (settings.skin === 'winamp') settings.skin = 'dark';
    // 0.18.3 turned GIF autoplay off by default (energy): off once for
    // everyone, after which a choice is kept.
    if (!settings.gifsV2) settings.autoplayGifs = false;
    settings.gifsV2 = 1;
    const version = opts.version || '';
    // Present only inside the native Sweeter app (a bridge to Swift).
    const native = opts.native || null;
    // The Mac app starts in Sweeter's view at every launch: X Pro shown with
    // ⌥X is for the moment, not for good. (Signed out, pro.x.com sends the
    // page to x.com/login, where Sweeter doesn't run, so signing in never
    // needs X Pro shown.) Someone left in X Pro by an old ⌥X saw only X Pro
    // at every launch (a user's report, 2026-10-07).
    if (native) settings.visible = true;
    let rules = (opts.mutes || []).filter((r) => !r.expires || r.expires > Date.now());
    let match = Sweeter.mutes.compile(rules);
    // A mute lifted for a moment (Settings ▸ Mutes ▸ Show): { id, label, test }.
    let peek = null;
    let noteMatch = Sweeter.mutes.compileNote ? Sweeter.mutes.compileNote(rules) : null;
    // Saved custom filters (Ivory’s “create your own”), shared by every column.
    let custom = (opts.filters || []).filter((f) => f && f.id);
    const save = opts.save || (() => {});
    const T = Sweeter.tips;
    // The Mac app's Settings window is open and follows changes (prefsDo).
    // Here, because persist() runs from the start.
    let prefsWatch = false;
    let prefsPush = 0;
    let persistTimer = 0; // persistSoon

    // Anonymous usage counts (Mac app only, through TelemetryDeck): a name
    // and a few short values Sweeter chooses, never anything from X.
    function signal(name, params) {
      if (native && native.signal && settings.telemetry !== false) native.signal('Sweeter.' + name, params || {});
    }
    // The first open: the welcome shows once the columns load, and stays
    // due until it is closed. Installs from before it existed skip it.
    const welcome = T.welcomeState(opts.settings);
    if (welcome === 'new') {
      settings.firstOpenAt = Date.now();
      persist();
      signal('firstOpen');
    } else if (welcome === 'old') {
      settings.welcomed = 1;
      persist();
    }
    if (native && (!opts.settings || !opts.settings.composeNativeGraduated)) {
      settings.composeNative = true;
      settings.composeNativeGraduated = 1;
      persist();
    }

    // ---------- shell ----------
    const host = document.createElement('div');
    host.id = 'sweeter-host';
    host.dataset.version = opts.version || '';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;';
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    {
      // X Pro's page keeps running under Sweeter. visibility:hidden stops it
      // painting and decoding images nobody sees (its layout, polls and
      // buttons still work); xpro.js lifts it ('sweeter-acting') only while
      // it types into X Pro, since focus and innerText need it visible. The
      // page never scrolls under Sweeter: when the last of x.com's dialogs
      // closes (a sheet or picker Sweeter drove), x.com sets the root to
      // overflow-y:scroll until X Pro's next route change, which drew a
      // scrollbar down Sweeter's right edge.
      const pageStyle = document.createElement('style');
      pageStyle.textContent =
        'html.sweeter-cover{overflow:hidden !important}' +
        'html.sweeter-cover:not(.sweeter-acting) body>*:not(#sweeter-host){visibility:hidden !important}' +
        'html.sweeter-cover:not(.sweeter-acting) body>*:not(#sweeter-host),html.sweeter-cover:not(.sweeter-acting) body>*:not(#sweeter-host) *{animation:none !important;transition:none !important}';
      (document.head || document.documentElement).appendChild(pageStyle);
    }
    if ('adoptedStyleSheets' in shadow && typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(Sweeter.css + (Sweeter.paletteCss || ''));
      shadow.adoptedStyleSheets = [sheet];
    } else {
      const st = document.createElement('style');
      st.textContent = Sweeter.css + (Sweeter.paletteCss || '');
      shadow.appendChild(st);
    }
    const wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="app" tabindex="-1">' +
      '<button class="skip" type="button" data-cmd="skip">Skip to the timeline</button>' +
      '<nav class="side"><button type="button" class="me" data-cmd="me" title="Your profile" aria-label="Your profile"></button><button type="button" class="me other" data-cmd="account" hidden></button><button class="deck" type="button" data-cmd="deckmenu" hidden></button><div class="tabs"></div><span class="spacer"></span>' +
      '<button class="round post" type="button" data-cmd="compose" title="New post (n)" aria-label="New post">' + icon('compose') + '</button>' +
      '<button class="round upd" type="button" data-cmd="update-show" hidden>' + icon('update') + '</button>' +
      '<button class="round" type="button" data-cmd="settings" title="Settings (,)" aria-label="Settings">' + icon('gear') + '</button>' +
      '<button class="round" type="button" data-cmd="xpro" title="Show X Pro (⌥X)" aria-label="Show X Pro">' + icon('swap') + '</button></nav>' +
      (opts.late ? '<div class="banner"><span>Sweeter started after X Pro loaded, so these columns only show new posts.</span><button type="button" data-cmd="reload">Reload</button><button class="x" type="button" data-cmd="banner-close" aria-label="Dismiss">×</button></div>' : '') +
      '<div class="cols hold"><div class="nocols" hidden><div class="nocols-in"><b></b><span></span>' +
      '<div class="nocols-b"><button type="button" class="done" data-cmd="add-open">Add Column…</button><button type="button" data-cmd="xpro-setup">Set Up in X Pro</button></div></div></div></div>' +
      '<div class="boot" role="status"><div class="boot-in">' + (Sweeter.LOADER ? '<div class="boot-bird" aria-hidden="true"><i style="background-image:url(' + Sweeter.LOADER + ')"></i></div>' : '<img class="boot-mark" src="' + (Sweeter.MARK || '') + '" alt="">') +
      '<div class="boot-t">Sweeter</div><div class="boot-bar" aria-hidden="true"><i></i></div><div class="boot-s">Loading your columns</div></div></div>' +
      '<div class="prof-back" hidden><div class="prof" role="dialog" aria-modal="true" aria-label="Profile">' +
      '<button class="x pf-close" type="button" data-cmd="prof-close" aria-label="Close profile (Esc)" title="Close (Esc)">' + icon('x') + '</button>' +
      '<div class="pf-scroll" tabindex="-1"><div class="pf-head"></div><div class="pf-tabs" role="tablist" aria-label="Profile sections"></div><div class="pf-list"></div><div class="pf-foot"></div></div>' +
      '</div></div>' +
      '<div class="rd-back" hidden><div class="rd" role="dialog" aria-modal="true" aria-label="Article">' +
      '<div class="rd-top"><button class="x rd-close" type="button" data-cmd="rd-close" aria-label="Close article (Esc)" title="Close (Esc)">' + icon('x') + '</button>' +
      '<div class="rd-tools" role="toolbar" aria-label="Reader">' +
      '<button class="rd-sz s" type="button" data-cmd="rd-smaller" title="Smaller text (−)" aria-label="Smaller text">A</button>' +
      '<button class="rd-sz l" type="button" data-cmd="rd-bigger" title="Larger text (+)" aria-label="Larger text">A</button><i class="rd-sep"></i>' +
      READER_FONTS.map(([id, label]) => '<button class="rd-f" type="button" data-cmd="rd-font" data-font="' + id + '" title="' + label + '" aria-label="' + label + '" aria-pressed="false">Aa</button>').join('') +
      '</div><button class="rd-xo" type="button" data-cmd="rd-open" title="Open on x.com" aria-label="Open on x.com">' + icon('open') + '</button></div>' +
      '<div class="rd-scroll" tabindex="-1"><article class="rd-page"></article></div><div class="rd-foot"></div>' +
      '</div></div>' +
      '<div class="hc" hidden></div>' +
      '<div class="pop" hidden role="menu"></div>' +
      '<div class="cmp-back" hidden><div class="cmp" role="dialog" aria-modal="true" aria-label="Compose">' +
      '<div class="cmp-head" title="Drag to move. Double-click to put it back."><button class="cmp-dr" type="button" data-cmd="cmp-drafts" aria-haspopup="menu" aria-expanded="false" title="Your saved drafts" hidden>Drafts<span class="cmp-dr-n"></span></button><span class="cmp-title">New post</span><button class="x" type="button" data-cmd="cmp-cancel" aria-label="Close" title="Close (Esc)">×</button></div>' +
      // Saved drafts (renderDrafts), newest first, under the Drafts button.
      '<div class="cmp-dl" hidden role="menu" aria-label="Drafts"></div>' +
      '<div class="cmp-ctx"></div>' +
      // A thread's other posts (renderThread): those before this one, then after.
      '<div class="cmp-prev"></div>' +
      // A rich text box (editor.js): real bold and italic, links underlined.
      '<div class="cmp-body"><div class="cmp-av"></div><div class="cmp-field"><div id="cmp-text" class="cmp-ed" contenteditable="plaintext-only" role="textbox" aria-multiline="true" spellcheck="true" aria-label="Post text" aria-describedby="cmp-status" data-placeholder="What’s happening?"></div></div></div>' +
      '<div class="cmp-card" hidden></div>' +
      '<div class="cmp-media"></div>' +
      // One image's description (openDesc), as X calls alt text.
      '<div class="cmp-desc" hidden role="group" aria-label="Image description"><img class="cd-img" alt=""><div class="cd-f">' +
      '<textarea class="cd-t" rows="3" maxlength="1000" spellcheck="true" placeholder="Describe this image for people who can’t see it" aria-label="Image description"></textarea>' +
      '<div class="cd-foot"><span class="cd-n"></span><button class="cd-done" type="button" data-cmd="cmp-desc-done">Done</button></div></div></div>' +
      // A poll (renderPoll): X Pro's choices and length, filled in at Post.
      '<div class="cmp-poll" hidden role="group" aria-label="Poll"><div class="pl-cs"></div>' +
      '<div class="pl-len"><span class="pl-l">Poll length</span>' +
      [['d', 'Days'], ['h', 'Hours'], ['m', 'Minutes']].map(([k, label]) => '<label><span>' + label + '</span><select class="pl-' + k + '" aria-label="Poll length: ' + label.toLowerCase() + '"></select></label>').join('') +
      '</div><button class="pl-rm" type="button" data-cmd="cmp-poll-remove">Remove poll</button></div>' +
      '<div class="cmp-next"></div>' +
      // When X Pro sends it (renderWhen): for the whole thread.
      '<div class="cmp-when" hidden role="group" aria-label="Schedule">' + icon('schedule') + '<span class="wh-l">Send on</span>' +
      '<input class="wh-d" type="date" aria-label="Date"><input class="wh-t" type="time" aria-label="Time">' +
      '<span class="wh-s"></span><button class="wh-x" type="button" data-cmd="cmp-when-clear">Clear</button></div>' +
      // Who can reply, on its own line under the text, as X shows it.
      // A select is as wide as its longest option, so the chosen one shows as
      // text and a transparent select lies over it.
      '<label class="cmp-who">' + icon('globe') + '<span class="who-t">Everyone can reply</span>' + icon('chevron', 'chev') + '<select id="cmp-reply" aria-label="Who can reply">' + REPLY_OPTIONS.map((o) => '<option value="' + o + '">' + o + ' can reply</option>').join('') + '</select></label>' +
      // What Sweeter does itself comes first; after the divider, the tools
      // that hand the post to X Pro’s own composer, in gray.
      '<div class="cmp-tools">' +
      '<button class="tb" type="button" data-cmd="cmp-photo" title="Add photos or a video. Paste or drop works too." aria-label="Add photos or a video. Paste or drop works too.">' + composeIcon('media') + '</button>' +
      '<button class="tb" type="button" data-cmd="cmp-gif" title="Add a GIF" aria-label="Add a GIF">' + composeIcon('gif') + '</button>' +
      '<button class="tb" type="button" data-cmd="cmp-emoji" title="Emoji" aria-label="Emoji">' + composeIcon('emoji') + '</button>' +
      '<button class="tb" type="button" data-cmd="cmp-bold" title="Bold (⌘B)" aria-label="Bold (⌘B)">' + composeIcon('bold') + '</button>' +
      '<button class="tb" type="button" data-cmd="cmp-italic" title="Italic (⌘I)" aria-label="Italic (⌘I)">' + composeIcon('italic') + '</button>' +
      '<button class="tb" type="button" data-cmd="cmp-poll" title="Add a poll" aria-label="Add a poll" aria-pressed="false">' + composeIcon('poll') + '</button>' +
      '<button class="tb" type="button" data-cmd="cmp-schedule" title="Schedule" aria-label="Schedule" aria-pressed="false">' + composeIcon('schedule') + '</button>' +
      '<button class="tb tb-add" type="button" data-cmd="cmp-thread-add" title="Add a post to make a thread" aria-label="Add a post to make a thread"><span aria-hidden="true">+</span></button>' +
      '<span class="sepv"></span>' +
      '<span class="xp-l" title="These open X Pro’s own composer with your text">X Pro' + icon('open') + '</span>' +
      [['location', 'pin', 'Tag a location'], ['grok', 'spark', 'Make an image with Grok']]
        .map(([cmd, ic, label]) => '<button class="tb xp" type="button" data-cmd="cmp-' + cmd + '" title="' + label + ': opens X Pro’s composer" aria-label="' + label + ': opens X Pro’s composer">' + icon(ic) + '</button>')
        .join('') +
      '</div>' +
      '<div class="cmp-drop">Drop photos or a video</div>' +
      '<input type="file" id="cmp-file" accept="' + ACCEPT.join(',') + '" multiple hidden>' +
      // X Pro's image description reminder, asked here (askAltText).
      '<div class="cmp-ask" hidden role="group" aria-label="Image descriptions"><span class="cmp-ask-t">X Pro reminds you to describe your images for people who can’t see them.</span><button class="cmp-ask-b" type="button" data-cmd="cmp-alt-back">Cancel</button><button class="cmp-ask-b" type="button" data-cmd="cmp-alt-post">Not This Time</button><button class="cmp-ask-go" type="button" data-cmd="cmp-alt-add">Describe in X Pro</button></div>' +
      // Closing a window that holds something (askClose).
      '<div class="cmp-ask cmp-save" hidden role="alertdialog" aria-label="Save draft"><span class="cmp-ask-t">Save this post as a draft? You can open it again from Drafts.</span><button class="cmp-ask-b cmp-save-del" type="button" data-cmd="cmp-save-delete">Delete Draft</button><button class="cmp-ask-b" type="button" data-cmd="cmp-save-cancel">Cancel</button><button class="cmp-ask-go" type="button" data-cmd="cmp-save-keep">Save</button></div>' +
      '<div class="cmp-foot"><button class="cmp-xpro" type="button" data-cmd="cmp-xpro" title="Finish in X Pro’s own composer, for a location, a Grok image, and more">Open in X Pro</button>' +
      '<span class="cmp-status" id="cmp-status" role="status"></span><span class="grow"></span><button class="cmp-split" type="button" data-cmd="cmp-split" hidden title="Make this long post a thread, cut at sentence ends"></button><span class="cmp-count"></span>' +
      '<button class="cmp-post" type="button" data-cmd="cmp-post" title="Post (⌘Return)">Post</button></div>' +
      '<div class="cmp-grip" title="Drag for a taller text box. Double-click to reset." aria-hidden="true"></div>' +
      '</div>' +
      // The emoji picker sits beside the compose window, so the window never clips it.
      '<div class="cmp-at" id="cmp-at" hidden role="listbox" aria-label="People"></div>' +
      '<div class="emo" hidden role="dialog" aria-label="Emoji">' +
      '<div class="emo-top"><input id="emo-q" type="text" placeholder="Search emoji" autocomplete="off" spellcheck="false" aria-label="Search emoji">' +
      '<button class="emo-tone" type="button" title="Skin tone" aria-label="Skin tone" aria-expanded="false"></button></div>' +
      '<div class="emo-tones" hidden>' + EMO_TONES.map((e, i) => '<button type="button" data-tone="' + i + '" aria-label="' + ['No skin tone', 'Light skin tone', 'Medium-light skin tone', 'Medium skin tone', 'Medium-dark skin tone', 'Dark skin tone'][i] + '">' + e + '</button>').join('') + '</div>' +
      '<div class="emo-tabs">' + EMO_TABS.map(([g, ic, label]) => '<button type="button" data-g="' + h(g) + '" title="' + h(label || g) + '" aria-label="' + h(label || g) + '">' + icon(ic) + '</button>').join('') + '</div>' +
      '<div class="emo-grid"></div>' +
      '<div class="emo-foot"><span class="ef-e"></span><span class="ef-n"></span>' + (native ? '<button class="ef-sys" type="button" title="macOS’s own emoji picker (⌃⌘Space)">All Emoji & Symbols</button>' : '<span class="ef-k">⌃⌘Space: macOS’s picker</span>') + '</div>' +
      '</div>' +
      '<div class="gifp" hidden role="dialog" aria-label="GIFs">' +
      '<div class="emo-top"><input id="gif-q" type="text" placeholder="Search GIFs" autocomplete="off" spellcheck="false" aria-label="Search GIFs"></div>' +
      '<div class="gif-grid"></div>' +
      '<div class="emo-foot"><span class="gif-note">GIFs from GIPHY, through X Pro’s GIF search</span></div>' +
      '</div></div>' +
      '<div class="lb" hidden role="dialog" aria-label="Media viewer">' +
      '<div class="lb-top"><span class="lb-count"></span><span class="grow"></span><a class="lb-orig" href="#" target="_blank" rel="noopener noreferrer">Open original</a>' +
      '<button class="lb-pip" type="button" data-cmd="lb-pip" hidden title="Play in a window above every app (p)">Picture in Picture</button>' +
      '<button class="lb-close" type="button" data-cmd="lb-close" aria-label="Close (Esc)">' + icon('x') + '</button></div>' +
      '<div class="lb-stage"><button class="lb-nav lb-prev" type="button" data-cmd="lb-prev" aria-label="Previous (←)">‹</button><div class="lb-media"></div>' +
      '<button class="lb-nav lb-next" type="button" data-cmd="lb-next" aria-label="Next (→)">›</button></div>' +
      '<div class="lb-cap"></div></div>' +
      '<div class="add-back" hidden><div class="addsheet" role="dialog" aria-modal="true" aria-label="Add a column">' +
      '<div class="ptitle"><button class="x aback" type="button" data-cmd="add-back" aria-label="Back" hidden>‹</button><span class="atitle">Add a column</span><button class="x aclose" type="button" data-cmd="add-close" aria-label="Close">×</button></div>' +
      '<div class="add-body"></div>' +
      '<div class="pfoot"><span class="afoot">Sweeter adds it through X Pro, so it appears on all your devices.</span></div>' +
      '</div></div>' +
      '<div class="ask-back" hidden><form class="ask" role="dialog" aria-modal="true"><div class="ask-t"></div><div class="ask-row"><input class="ask-emo" type="text" autocomplete="off" spellcheck="false" maxlength="16" aria-label="Emoji" title="An emoji: type or paste one (⌃⌘Space)" hidden><input class="ask-in" type="text" autocomplete="off" spellcheck="false" maxlength="40"></div><div class="ask-b"><button type="button" class="ask-x" data-cmd="ask-x" hidden></button><button type="button" data-cmd="ask-no">Cancel</button><button type="submit" class="done">OK</button></div></form></div>' +
      '<div class="ov-back" hidden><div class="ov" role="dialog" aria-modal="true" aria-label="All decks"><div class="ptitle">All decks<button class="x" type="button" data-cmd="ov-close" aria-label="Close">×</button></div><div class="ov-body"></div><div class="pfoot"><span>Only the deck on screen loads posts. A click switches X Pro to that deck; Up, Down, Pin, Edit, and Delete change it in X Pro. Both reach all your devices.</span></div></div></div>' +
      '<div class="ip-back" hidden><div class="ip" role="dialog" aria-modal="true" aria-label="Icon and color"><div class="ptitle">Icon &amp; Color<button class="x" type="button" data-cmd="ip-cancel" aria-label="Cancel">×</button></div>' +
      '<div class="ip-head"><span class="ip-prev"></span><input class="ip-q" type="search" placeholder="Search icons" aria-label="Search icons" autocomplete="off" spellcheck="false"></div>' +
      '<div class="ip-colors" role="radiogroup" aria-label="Color"></div><div class="ip-body" role="radiogroup" aria-label="Icon"></div>' +
      '<div class="ip-foot"><button type="button" data-cmd="ip-reset">Use Defaults</button><span class="grow"></span><button type="button" data-cmd="ip-cancel">Cancel</button><button type="button" class="done" data-cmd="ip-done">Done</button></div></div></div>' +
      '<div class="nt-back" hidden><div class="ask nt" role="alertdialog" aria-modal="true" aria-labelledby="nt-t" aria-describedby="nt-b"><div class="nt-head"><span class="nt-ic"></span><div class="ask-t" id="nt-t">Turn on notifications for Sweeter</div></div><p class="nt-b" id="nt-b"></p><div class="ask-b"><button type="button" data-cmd="nt-no">Not Now</button><button type="button" class="done" data-cmd="nt-go">Open Notification Settings</button></div></div></div>' +
      '<div class="wc-back" hidden><div class="wc" role="dialog" aria-modal="true" aria-labelledby="wc-t">' +
      '<button class="x wc-x" type="button" data-cmd="wc-close" aria-label="Close (Esc)">' + icon('x') + '</button>' +
      '<div class="wc-slide"></div>' +
      '<div class="wc-foot"><div class="wc-dots" aria-hidden="true"></div><span class="grow"></span><button type="button" data-cmd="wc-prev">Back</button><button type="button" class="done" data-cmd="wc-next">Continue</button></div>' +
      '</div></div>' +
      '<div class="tip" hidden role="region" aria-label="Tip"><div class="tip-h"><span class="tip-ic">' + icon('bulb') + '</span><b>Tip</b><span class="grow"></span>' +
      '<button class="x" type="button" data-cmd="tip-close" aria-label="Close the tip (Esc)">' + icon('x') + '</button></div>' +
      '<p class="tip-b" aria-live="polite"></p>' +
      '<div class="tip-f"><label><input type="checkbox" class="tip-on">Show a tip when Sweeter opens</label><span class="grow"></span>' +
      '<button type="button" data-cmd="tip-act" hidden></button><button type="button" data-cmd="tip-next">Next Tip</button></div></div>' +
      '<div class="tip star" hidden role="region" aria-label="' + h(T.STAR.title) + '"><div class="tip-h"><span class="tip-ic">' + icon('star') + '</span><b>' + h(T.STAR.title) + '</b><span class="grow"></span>' +
      '<button class="x" type="button" data-cmd="star-close" aria-label="Close (Esc)">' + icon('x') + '</button></div>' +
      '<p class="tip-b" aria-live="polite"></p>' +
      '<div class="tip-f"><span class="grow"></span><button type="button" data-cmd="star-close">Dismiss</button><button type="button" class="done" data-cmd="star-go">Star on GitHub</button></div></div>' +
      '<div class="utoast" hidden role="status" aria-live="polite"></div>' +
      '<div class="peekbar" hidden role="status"><span class="peek-t"></span><button type="button" data-cmd="peek-end">Hide Again</button></div>' +
      '<div class="netbar" hidden role="status" aria-live="polite"></div>' +
      '<div class="toast" hidden role="status" aria-live="polite"></div>' +
      '<div class="urlbar" hidden aria-hidden="true"></div>' +
      '<div class="htip" hidden role="tooltip"></div></div>' +
      '<button class="fab" type="button" hidden title="Show Sweeter (⌥X)"><i></i>Sweeter</button>';
    while (wrap.firstChild) shadow.appendChild(wrap.firstChild);

    const app = shadow.querySelector('.app');
    const colsEl = shadow.querySelector('.cols');
    const urlBarEl = shadow.querySelector('.urlbar');
    const htipEl = shadow.querySelector('.htip');
    const netBarEl = shadow.querySelector('.netbar');
    function playSound(cue) {
      if (native && native.sound && settings.soundEffects) native.sound(cue);
    }
    let scrollerJumpToSpot = false;
    const otherEl = shadow.querySelector('.me.other');
    const nocolsEl = shadow.querySelector('.nocols');
    const tabsEl = shadow.querySelector('.tabs');
    const meEl = shadow.querySelector('.me');
    const deckEl = shadow.querySelector('.deck');
    const pop = shadow.querySelector('.pop');
    const profBack = shadow.querySelector('.prof-back');
    const profBox = shadow.querySelector('.prof');
    const profScroll = shadow.querySelector('.pf-scroll');
    const profHead = shadow.querySelector('.pf-head');
    const profTabs = shadow.querySelector('.pf-tabs');
    const profList = shadow.querySelector('.pf-list');
    const rdBack = shadow.querySelector('.rd-back');
    const rdBox = shadow.querySelector('.rd');
    const rdScroll = shadow.querySelector('.rd-scroll');
    const rdPage = shadow.querySelector('.rd-page');
    const rdFoot = shadow.querySelector('.rd-foot');
    const profFoot = shadow.querySelector('.pf-foot');
    const cmpBack = shadow.querySelector('.cmp-back');
    // Where the compose sheet lives in Sweeter, for when it comes back from
    // a compose window (Mac app).
    const cmpHome = cmpBack.parentNode;
    const cmpHomeNext = cmpBack.nextSibling;
    let cmpWin = null;
    // The compose window is open in the main window (not a window of its own).
    const cmpHere = () => !cmpBack.hidden && !cmpWin;
    const cmpTitle = shadow.querySelector('.cmp-title');
    const cmpCtx = shadow.querySelector('.cmp-ctx');
    const cmpAv = shadow.querySelector('.cmp-av');
    const cmpText = shadow.querySelector('#cmp-text');
    Sweeter.editor.textbox(cmpText);
    const cmpTextFocused = () => !cmpBack.hidden && !macCmp && cmpText === (cmpWin && !cmpWin.closed ? cmpWin.document.activeElement : shadow.activeElement);
    cmpText.addEventListener('focus', () => native && setTimeout(reportState, 0));
    cmpText.addEventListener('blur', () => native && setTimeout(reportState, 0));
    const cmpCount = shadow.querySelector('.cmp-count');
    const cmpSplit = shadow.querySelector('.cmp-split');
    const cmpStatus = shadow.querySelector('.cmp-status');
    const cmpAsk = shadow.querySelector('.cmp-ask');
    const cmpSave = shadow.querySelector('.cmp-save');
    const cmpDr = shadow.querySelector('.cmp-dr');
    const cmpDrN = shadow.querySelector('.cmp-dr-n');
    const cmpDl = shadow.querySelector('.cmp-dl');
    const atEl = shadow.querySelector('.cmp-at');
    const cmpPost = shadow.querySelector('.cmp-post');
    const cmpBox = shadow.querySelector('.cmp');
    const cmpMedia = shadow.querySelector('.cmp-media');
    const cmpDesc = shadow.querySelector('.cmp-desc');
    const cmpPoll = shadow.querySelector('.cmp-poll');
    const cmpPollBtn = shadow.querySelector('[data-cmd="cmp-poll"]');
    const cmpPrev = shadow.querySelector('.cmp-prev');
    const cmpNext = shadow.querySelector('.cmp-next');
    const cmpAddPost = shadow.querySelector('[data-cmd="cmp-thread-add"]');
    const cmpWhen = shadow.querySelector('.cmp-when');
    const cmpWhenBtn = shadow.querySelector('[data-cmd="cmp-schedule"]');
    const cmpReply = shadow.querySelector('#cmp-reply');
    const cmpFile = shadow.querySelector('#cmp-file');
    const cmpHead = shadow.querySelector('.cmp-head');
    const cmpGrip = shadow.querySelector('.cmp-grip');
    const cmpCard = shadow.querySelector('.cmp-card');
    const emoEl = shadow.querySelector('.emo');
    const emoQ = shadow.querySelector('#emo-q');
    const emoGrid = shadow.querySelector('.emo-grid');
    const emoTabs = shadow.querySelector('.emo-tabs');
    const emoToneBtn = shadow.querySelector('.emo-tone');
    const emoTones = shadow.querySelector('.emo-tones');
    const emoName = shadow.querySelector('.ef-n');
    const emoGlyph = shadow.querySelector('.ef-e');
    const gifEl = shadow.querySelector('.gifp');
    const gifQ = shadow.querySelector('#gif-q');
    const gifGrid = shadow.querySelector('.gif-grid');
    const lbEl = shadow.querySelector('.lb');
    const lbMedia = shadow.querySelector('.lb-media');
    const bootEl = shadow.querySelector('.boot');
    const bootStart = Date.now();
    let booting = true;
    const ntChecked = new Set(); // view ids whose alerts were checked (checkNewAlerts)
    const toastEl = shadow.querySelector('.toast');
    const utoast = shadow.querySelector('.utoast');
    const addBack = shadow.querySelector('.add-back');
    const addBody = shadow.querySelector('.add-body');
    const askBack = shadow.querySelector('.ask-back');
    const ovBack = shadow.querySelector('.ov-back');
    const ipBack = shadow.querySelector('.ip-back');
    const ntBack = shadow.querySelector('.nt-back');
    const wcBack = shadow.querySelector('.wc-back');
    const tipEl = shadow.querySelector('.tip:not(.star)');
    const starEl = shadow.querySelector('.tip.star');
    const fab = shadow.querySelector('.fab');

    // Column identity: every column on screen has a view id. An X Pro
    // column’s is 'c:' + its server id (or its source key until X Pro’s deck
    // model names it); a Sweeter-only view’s is 'v:' + an id of its own.
    // c.key is the source (the store timeline) it draws. Actions on a post
    // go through the X Pro column that shows that source.
    const cols = new Map(); // view id -> column UI state
    let mapping = []; // X Pro’s columns (xpro.order), each with its vid
    let layout = []; // what Sweeter shows: { vid, key, m, view } in order
    let mapSig = '';
    let focusVid = null;
    let viewer = null;
    let toastTimer = 0;
    // Long posts the reader opened (they stay open across redraws).
    const expanded = new Set();
    // Translated posts the reader switched back to the author’s own words.
    const originals = new Set();
    const wordsOf = (p) => R.words(p, { settings, originals });
    const gridTitle = (p) => p.author.name + ': ' + (wordsOf(p).plain || '').slice(0, 140);
    // True while X Pro’s own composer is on screen: keys and clicks go to X Pro.
    let passthrough = false;
    // True while Sweeter has a conversation open in X Pro for a moment (to
    // bookmark): the column shows that, so leave the mapping alone.
    // Why the column mapping is frozen right now: 'profile', 'bookmark',
    // 'columnOp'… Each owner adds and removes only its own reason, so one
    // operation finishing never unfreezes another’s.
    const holds = new Set();

    let lastCovered = true; // the app starts with X Pro covered
    // The Mac compose window hears of a new theme (set by its code below).
    let onLook = null;
    // Images' height, as a share of what it would be (Settings ▸ Media).
    const mediaScale = () => Math.min(100, Math.max(30, Number(settings.mediaSize) || 100)) / 100;
    // Lazy loader for large static UI data files (symbols-picker.json, emoji-data.json)
    // kept out of document_start so boot parses only the core UI.
    const assetPromises = new Map();
    function loadAsset(name) {
      if (assetPromises.has(name)) return assetPromises.get(name);
      const fn = (native && native.asset) || opts.asset;
      if (!fn) return Promise.resolve(null);
      const p = Promise.resolve()
        .then(() => fn(name))
        .then(
          (v) => {
            if (!v) assetPromises.delete(name);
            return v || null;
          },
          () => {
            assetPromises.delete(name);
            return null;
          },
        );
      assetPromises.set(name, p);
      return p;
    }
    let pickerSymbolsLoaded = !!Sweeter.SYMBOLS_PICKER_LOADED;
    let pickerSymbolsPromise = null;
    function ensurePickerSymbols() {
      if (pickerSymbolsLoaded) return Promise.resolve(true);
      if (pickerSymbolsPromise) return pickerSymbolsPromise;
      pickerSymbolsPromise = loadAsset('symbols-picker.json').then((raw) => {
        if (!raw) {
          pickerSymbolsPromise = null;
          return false;
        }
        try {
          const extra = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (extra && typeof extra === 'object') {
            Object.assign(Sweeter.SYMBOLS || (Sweeter.SYMBOLS = {}), extra);
            pickerSymbolsLoaded = true;
            Sweeter.SYMBOLS_PICKER_LOADED = true;
            return true;
          }
        } catch (e) {}
        pickerSymbolsPromise = null;
        return false;
      });
      return pickerSymbolsPromise;
    }
    function ensureCustomIcons() {
      if (pickerSymbolsLoaded) return;
      const map = settings.colIcons;
      if (!map) return;
      const syms = Sweeter.SYMBOLS || {};
      for (const k of Object.keys(map)) {
        const ic = map[k];
        if (ic && !syms[ic]) {
          ensurePickerSymbols().then((ok) => {
            if (!ok) return;
            for (const c of cols.values()) applyLook(c);
            renderTabs();
          });
          return;
        }
      }
    }

    function applySettings() {
      app.dataset.skin = settings.skin;
      ensureCustomIcons();
      // A palette theme (styles.js PALETTES), or Classic: no attribute.
      if (settings.theme !== 'classic' && Sweeter.PALETTES && Sweeter.PALETTES[settings.theme]) app.dataset.palette = settings.theme;
      else delete app.dataset.palette;
      app.dataset.round = String(settings.round);
      app.dataset.names = settings.names;
      app.dataset.media = settings.media;
      app.dataset.density = settings.density;
      app.dataset.links = settings.links;
      app.dataset.actions = settings.actions;
      app.style.setProperty('--fs', settings.fontSize + 'px');
      app.style.setProperty('--ms', String(mediaScale()));
      app.style.setProperty('--colw', settings.colWidth + 'px');
      app.dataset.fit = settings.fit;
      reportFit();
      if (settings.snap) app.dataset.snap = '';
      else delete app.dataset.snap;
      requestAnimationFrame(fitWidth);
      // Blue keeps Tweetbot’s exact tokens; the other themes bring their own.
      const ac = !app.dataset.palette && settings.accent !== 'blue' ? ACCENTS.find((a) => a[0] === settings.accent) : null;
      if (ac) {
        app.dataset.accent = ac[0];
        app.style.setProperty('--al', ac[2]);
        app.style.setProperty('--ad', ac[3]);
      } else delete app.dataset.accent;
      if (settings.contrast !== 'standard') app.dataset.contrast = settings.contrast;
      else delete app.dataset.contrast;
      if (settings.pureBlack) app.dataset.black = '';
      else delete app.dataset.black;
      app.hidden = !settings.visible || passthrough;
      fab.hidden = settings.visible || passthrough;
      document.documentElement.classList.toggle('sweeter-cover', settings.visible && !passthrough);
      // The Mac app moves X Pro's page below the window's title bar while
      // it shows, so the window's buttons don't sit on X Pro's own.
      const covered = !!settings.visible && !passthrough;
      if (covered && !lastCovered) {
        // Pause any muted X Pro previews already playing before Sweeter covered it.
        for (const v of document.querySelectorAll('video,audio')) {
          if (v.muted && !host.contains(v)) {
            if (!v.paused) v.pause();
            if (v.preload !== 'none') v.preload = 'none';
          }
        }
      }
      if (native && native.covered && covered !== lastCovered) native.covered(covered);
      lastCovered = covered;
      if (native) reportState();
      if (onLook) onLook();
    }

    // Equal widths: no column keeps a width of its own, and every column
    // shares the window equally (the last one included).
    function equalWidths() {
      settings.colWidths = {};
      for (const c of cols.values()) applyWidth(c);
      setOne('fit', 'equal');
      toast('Columns share the window equally');
    }

    // Fit N: each column is a 1/N share of the space beside the sidebar.
    function fitWidth() {
      const n = /^fit(\d)$/.exec(settings.fit || '');
      if (!n || !colsEl || !colsEl.clientWidth) return; // hidden: measured when it shows
      const k = Number(n[1]);
      const cs = getComputedStyle(colsEl);
      const space = colsEl.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - (k - 1) * (parseFloat(cs.columnGap) || 0);
      app.style.setProperty('--fitw', Math.floor(space / k) + 'px');
    }
    window.addEventListener('resize', () => fitWidth());
    if ('ResizeObserver' in window) new ResizeObserver(() => fitWidth()).observe(colsEl);

    function persist() {
      if (persistTimer) {
        clearTimeout(persistTimer);
        persistTimer = 0;
      }
      save({ settings: Object.assign({}, settings) });
      pushPrefs();
    }
    function persistSoon() {
      clearTimeout(persistTimer);
      persistTimer = setTimeout(persist, 250);
    }
    window.addEventListener('pagehide', () => {
      if (persistTimer) persist();
    });

    // The signed-in account, from X Pro’s account button. X Pro draws the
    // button before its picture, so this looks again until it has both; a
    // picture from a loaded post stands in meanwhile.
    function paintMe() {
      if (viewer && viewer.handle && viewer.avatar && !viewer.stand) return;
      const v = xpro.viewer();
      if (!v || !v.handle) return;
      let avatar = v.avatar;
      let stand = false;
      if (!avatar) {
        const u = personOf(v.handle);
        avatar = (u && u.avatar) || '';
        stand = !!avatar;
      }
      if (viewer && viewer.handle === v.handle && viewer.avatar === avatar) return;
      viewer = { handle: v.handle, avatar, stand };
      if (avatar) meEl.style.backgroundImage = 'url("' + safeUrl(avatar.replace(/_(normal|bigger|mini|x96)\./, '_200x200.')) + '")';
      meEl.title = 'Your profile (@' + v.handle + ')';
      if (native) reportState();
      pushSidebarSoon();
    }

    // The last problem Sweeter showed, for Report a Problem (an hour).
    let lastProblem = null;

    // Done (the default, with a check or the icon named), 'info' or 'warn'.
    // Each kind of warning counts once every ten minutes at most (usage
    // counts, Mac app): TelemetryDeck's Errors view, for triage.
    const problemSent = new Map();
    function noteProblem(msg) {
      const id = Sweeter.util.problemKey(msg);
      if (!id || Date.now() - (problemSent.get(id) || 0) < 600000) return;
      problemSent.set(id, Date.now());
      signal('problem', { id });
    }
    // `act` ({ label, title, run }) puts a button in it, and it stays longer:
    // as long as the pointer or the keyboard is busy on it. A page can go on
    // seeing a pointer that left with a switch to another app (:hover holds
    // there), so one that hasn't moved for a while doesn't count.
    let toastAct = null;
    let toastUsed = 0;
    const TOAST_HOLD = 6000;
    // Keys come by way of onWindowKey, which keeps them from X's page.
    for (const ev of ['pointermove', 'focusin']) toastEl.addEventListener(ev, () => (toastUsed = Date.now()));
    // The check that draws itself once: a post went out.
    const DRAWN = '<svg class="drawn" viewBox="0 0 16 16" aria-hidden="true"><path pathLength="1" d="M3 8.6 6.6 12 13 4.6"/></svg>';
    function toast(msg, kind, act) {
      const k = kind === 'warn' || kind === 'info' ? kind : 'ok';
      if (k === 'warn') {
        lastProblem = { msg: String(msg), at: Date.now() };
        noteProblem(msg);
      }
      toastEl.dataset.kind = k;
      toastEl.innerHTML = (kind === 'sent' ? DRAWN : icon(k === 'ok' ? (kind && Sweeter.SYMBOLS && Sweeter.SYMBOLS[kind] ? kind : 'check') : k)) + '<span>' + h(msg) + '</span>' + (act ? '<button type="button" data-cmd="toast-act" title="' + h(act.title || act.label) + '">' + h(act.label) + '</button>' : '');
      toastAct = act || null;
      toastEl.classList.toggle('acts', !!act);
      toastEl.setAttribute('aria-live', k === 'warn' ? 'assertive' : 'polite');
      toastEl.hidden = false;
      // A problem stays long enough to read, by its length.
      const read = k === 'warn' ? Math.min(10000, Math.max(5000, 2000 + 60 * String(msg).length)) : 1800;
      toastFor(act ? Math.max(7000, read) : read);
    }
    function toastFor(ms) {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (toastAct && Date.now() - toastUsed < TOAST_HOLD && (toastEl.matches(':hover') || toastEl.contains(shadow.activeElement))) return toastFor(1500);
        toastEl.hidden = true;
        toastAct = null;
      }, ms);
    }

    // ---------- contract addresses ----------
    // A click on an address (text.js links them) opens a card from
    // DexScreener's public API: fetched only then, cached two minutes.
    const dexCache = new Map(); // address -> { at, body: { pairs } }
    const DEX_FRESH = 180000;
    const DEX_MAX = 300;
    const dexCacheSet = (a, entry) => {
      dexCache.delete(a);
      dexCache.set(a, entry);
      while (dexCache.size > DEX_MAX) dexCache.delete(dexCache.keys().next().value);
    };
    const dexFresh = (a) => {
      const hit = dexCache.get(a);
      return hit && Date.now() - hit.at < DEX_FRESH ? hit.body : null;
    };
    // Up to 30 addresses in one request; each address keeps its own pairs.
    // Callers pass at most 30 (fillTickers splits longer lists). Deduplicates
    // overlapping in-flight requests and buckets pairs in O(P).
    const dexPending = new Map(); // address -> Promise
    async function dexLookupMany(list) {
      const uniq = [...new Set(list)];
      const joined = [];
      const toFetch = [];
      for (const a of uniq) {
        if (dexFresh(a)) continue;
        const inFlight = dexPending.get(a);
        if (inFlight) joined.push(inFlight);
        else if (toFetch.length < 30) toFetch.push(a);
      }
      let ownReq = null;
      if (toFetch.length) {
        ownReq = (async () => {
          let body;
          if (native && native.dex) body = await native.dex(toFetch.join(','));
          else if (opts.dex) body = await opts.dex(toFetch.join(','));
          else throw new Error('no lookup');
          if (typeof body === 'string') body = JSON.parse(body);
          const pairs = (body && body.pairs) || [];
          const byAddr = new Map();
          const addPair = (addr, pr) => {
            if (!addr) return;
            const k = addr.startsWith('0x') ? addr.toLowerCase() : addr;
            let arr = byAddr.get(k);
            if (!arr) byAddr.set(k, (arr = []));
            arr.push(pr);
          };
          for (const pr of pairs) {
            if (!pr) continue;
            const b = pr.baseToken && pr.baseToken.address;
            const q = pr.quoteToken && pr.quoteToken.address;
            addPair(b, pr);
            if (q && q !== b) addPair(q, pr);
          }
          const at = Date.now();
          for (const a of toFetch) {
            const k = a.startsWith('0x') ? a.toLowerCase() : a;
            dexCacheSet(a, { at, body: { pairs: byAddr.get(k) || [] } });
          }
        })().finally(() => {
          for (const a of toFetch) if (dexPending.get(a) === ownReq) dexPending.delete(a);
        });
        for (const a of toFetch) dexPending.set(a, ownReq);
      }
      const [ownRes, joinedRes] = await Promise.all([
        ownReq ? ownReq.then(() => ({ ok: true }), (err) => ({ ok: false, err })) : Promise.resolve(null),
        joined.length ? Promise.allSettled(joined) : Promise.resolve([]),
      ]);
      if (ownRes && !ownRes.ok) throw ownRes.err;
      if (!ownReq && joinedRes.length && joinedRes.every((r) => r.status === 'rejected')) throw joinedRes[0].reason;
      return list.map((a) => dexFresh(a) || (dexCache.get(a) || {}).body || { pairs: [] });
    }
    async function dexLookup(a) {
      return (await dexLookupMany([a]))[0];
    }
    // The most liquid pair where the address is the token itself (else one
    // where it is the quote side, with no price of its own).
    function dexPick(body, a, chain) {
      let pairs = (body && body.pairs) || [];
      // A ticker card names its chain: the same address can be on several.
      if (chain && pairs.some((x) => x && x.chainId === chain)) pairs = pairs.filter((x) => x && x.chainId === chain);
      const same = (x) => !!x && (a.startsWith('0x') ? x.toLowerCase() === a.toLowerCase() : x === a);
      const base = pairs.filter((p) => p && p.baseToken && same(p.baseToken.address));
      const pool = base.length ? base : pairs.filter((p) => p && p.quoteToken && same(p.quoteToken.address));
      pool.sort((x, y) => ((y.liquidity || {}).usd || 0) - ((x.liquidity || {}).usd || 0));
      if (!pool[0]) return null;
      // A logo, if DexScreener has one for this token (on any of its pairs).
      const art = (base.length ? base : pool).find((x) => x.info && x.info.imageUrl);
      return { pair: pool[0], token: base.length ? pool[0].baseToken : pool[0].quoteToken, priced: base.length > 0, logo: art ? art.info.imageUrl : '' };
    }
    const CHAIN_NAMES = { ethereum: 'Ethereum', base: 'Base', solana: 'Solana', arbitrum: 'Arbitrum', optimism: 'Optimism', polygon: 'Polygon', bsc: 'BNB Chain', avalanche: 'Avalanche', blast: 'Blast', linea: 'Linea', zksync: 'zkSync', hyperevm: 'HyperEVM', unichain: 'Unichain', abstract: 'Abstract', sonic: 'Sonic', robinhood: 'Robinhood Chain', ink: 'Ink', berachain: 'Berachain', mantle: 'Mantle', scroll: 'Scroll', sei: 'Sei', tron: 'TRON', ton: 'TON', sui: 'Sui', aptos: 'Aptos', pulsechain: 'PulseChain', worldchain: 'World Chain', apechain: 'ApeChain', monad: 'Monad', megaeth: 'MegaETH', plasma: 'Plasma' };
    const chainName = (id) => CHAIN_NAMES[id] || String(id || '').replace(/(^|[-_ ])([a-z])/g, (x, s, c) => (s ? ' ' : '') + c.toUpperCase());

    // Token logos: DexScreener's image, fetched small (64 px) from outside
    // X's page (its CSP allows only data: images from elsewhere) when the
    // token's prices are fetched, cached by address. When DexScreener has
    // none, GeckoTerminal's for that chain and address (CoinGecko's small
    // image). A token with neither keeps its letter.
    const logoCache = new Map(); // address -> data: URL, or '' for none
    const logoPending = new Set();
    const logoFailedAt = new Map(); // address -> ms of last transient failure
    const LOGO_RETRY_MS = 120000;
    const logoQueue = [];
    let logoActive = 0;
    let geckoChain = Promise.resolve();
    function drainLogos() {
      while (logoActive < 3 && logoQueue.length) {
        const job = logoQueue.shift();
        logoActive++;
        job().finally(() => {
          logoActive--;
          drainLogos();
        });
      }
    }
    function logoUrl(u) {
      try {
        const x = new URL(u);
        // DexScreener's two image servers (both in the Safari manifest).
        if (x.protocol !== 'https:' || !/^(cdn|dd)\.dexscreener\.com$/.test(x.hostname)) return '';
        x.searchParams.set('width', '64');
        x.searchParams.set('height', '64');
        return x.toString();
      } catch (e) {
        return '';
      }
    }
    // DexScreener's chain ids to GeckoTerminal's networks (its own list,
    // 2026-10-05). Sei's EVM id could not be matched, so it is left out.
    const GECKO_NETS = { ethereum: 'eth', base: 'base', solana: 'solana', arbitrum: 'arbitrum', optimism: 'optimism', polygon: 'polygon_pos', bsc: 'bsc', avalanche: 'avax', blast: 'blast', linea: 'linea', zksync: 'zksync', hyperevm: 'hyperevm', unichain: 'unichain', abstract: 'abstract', sonic: 'sonic', robinhood: 'robinhood', ink: 'ink', berachain: 'berachain', mantle: 'mantle', scroll: 'scroll', tron: 'tron', pulsechain: 'pulsechain', worldchain: 'world-chain', apechain: 'apechain', monad: 'monad', megaeth: 'megaeth', plasma: 'plasma' };
    const isData = (d) => /^data:image\/[a-z+.-]+;base64,/.test(d);
    async function tokenLogo(a, imageUrl, chain) {
      if (logoCache.has(a) || logoPending.has(a)) return paintLogo(a);
      if (Date.now() - (logoFailedAt.get(a) || 0) < LOGO_RETRY_MS) return;
      const u = logoUrl(imageUrl || '');
      const dex = native && native.dexLogo ? native.dexLogo : opts.dexLogo;
      const gecko = native && native.geckoLogo ? native.geckoLogo : opts.geckoLogo;
      const net = Object.prototype.hasOwnProperty.call(GECKO_NETS, chain) ? GECKO_NETS[chain] : null;
      if (!(u && dex) && !(net && gecko)) return logoCache.set(a, '');
      logoPending.add(a);
      logoQueue.push(async () => {
        let data = '';
        let transient = false;
        try {
          if (u && dex) data = String((await dex(u)) || '');
        } catch (e) {
          transient = true;
        }
        if (!isData(data) && net && gecko) {
          // Serialize GeckoTerminal lookups with short spacing to avoid 429 bursts.
          const askGecko = () => gecko(net, a).then((res) => String(res || ''), () => { transient = true; return ''; });
          const p = geckoChain.then(askGecko, askGecko);
          geckoChain = p.then(() => new Promise((r) => setTimeout(r, 150)));
          data = await p;
        }
        logoPending.delete(a);
        if (isData(data)) {
          logoFailedAt.delete(a);
          logoCache.set(a, data);
          while (logoCache.size > 400) logoCache.delete(logoCache.keys().next().value);
          paintLogo(a);
        } else {
          // Cooldown before retrying instead of permanently caching empty on 429/network errors.
          logoFailedAt.set(a, Date.now());
          while (logoFailedAt.size > 400) logoFailedAt.delete(logoFailedAt.keys().next().value);
        }
      });
      drainLogos();
    }
    // Every element showing this token (ticker cards, $TICKER pills, the
    // token card) takes the logo.
    function paintLogo(a) {
      const data = logoCache.get(a);
      if (!data) return;
      const sel = '[data-ca="' + CSS.escape(a) + '"]';
      for (const root of tickerRoots()) {
        for (const el of root.querySelectorAll(sel + ' .tkc-l, ' + sel + '.tkl, .tok[data-ca="' + CSS.escape(a) + '"] .tk-l')) {
          if (el.classList.contains('has-logo')) continue;
          el.style.setProperty('--logo', 'url("' + data + '")');
          el.classList.add('has-logo');
        }
      }
    }
    const EXPLORERS = { ethereum: 'https://etherscan.io/token/', base: 'https://basescan.org/token/', arbitrum: 'https://arbiscan.io/token/', optimism: 'https://optimistic.etherscan.io/token/', polygon: 'https://polygonscan.com/token/', bsc: 'https://bscscan.com/token/', avalanche: 'https://snowtrace.io/token/', blast: 'https://blastscan.io/token/', linea: 'https://lineascan.build/token/', solana: 'https://solscan.io/token/' };
    function explorerUrl(a, chain) {
      if (EXPLORERS[chain]) return EXPLORERS[chain] + a;
      return a.startsWith('0x') ? 'https://blockscan.com/address/' + a : 'https://solscan.io/account/' + a;
    }
    // A pair's age: 40m, 5h, 12d, 4mo, 3y.
    function ageLabel(ms) {
      const m = Math.max(0, (Date.now() - ms) / 60000);
      if (m < 60) return Math.round(m) + 'm';
      if (m < 1440) return Math.round(m / 60) + 'h';
      if (m < 1440 * 60) return Math.round(m / 1440) + 'd';
      if (m < 1440 * 730) return Math.round(m / 43800) + 'mo';
      return Math.round(m / 525600) + 'y';
    }
    function usd(n) {
      if (n == null || !isFinite(n)) return '–';
      const v = Number(n);
      if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
      if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
      if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
      if (v >= 1) return '$' + v.toFixed(2);
      return '$' + Number(v.toPrecision(3)).toString();
    }
    // ---------- what an address is ----------
    // A wallet, a token, an NFT collection, or another contract, asked of
    // the chain itself (lib/chain.js, through PublicNode's public RPC) once
    // an address is on screen or clicked, with Contract addresses on. X's
    // tag names the chain; an untagged 0x address is checked on seven
    // chains and is a wallet only if no chain has a contract there and it
    // has been used on one. Kept for the session: null when it can't be
    // told (no answer, no such account, or an unused address).
    const kindCache = new Map();
    const kindWant = new Map(); // address -> X's chain ('' when untagged)
    const kindBusy = new Set();
    let kindTimer = 0;
    function chainAsk(chain, op, list) {
      const ask = native && native.chain ? native.chain : opts.chain;
      if (!ask) return Promise.reject(new Error('no lookup'));
      return Promise.resolve(ask(chain, op, list.join(','))).then((b) => {
        const r = typeof b === 'string' ? JSON.parse(b) : b;
        if (!Array.isArray(r)) throw new Error('bad answer');
        // id -> result; undefined for a call that failed (a revert).
        const by = new Map();
        for (const x of r) if (x && x.id != null) by.set(x.id, x.error ? undefined : x.result);
        return by;
      });
    }
    const tens = (arr) => Array.from({ length: Math.ceil(arr.length / 10) }, (_, i) => arr.slice(i * 10, i * 10 + 10));
    // entries: [[address, chain]]. Fills kindCache.
    async function kindsFor(entries) {
      const C = Sweeter.chain;
      const chainsOf = (c) => (C.EVM.includes(c) ? [c] : c ? [] : C.EVM);
      const evm = entries.filter(([a]) => a.startsWith('0x'));
      const group = (pick) => {
        const m = new Map();
        for (const [a, c] of evm) for (const ch of chainsOf(c)) if (pick(ch, a)) (m.get(ch) || m.set(ch, []).get(ch)).push(a);
        return m;
      };
      // Each chain's code at each address, then a closer look where a contract is.
      const codes = new Map();
      await Promise.all([...group(() => true)].flatMap(([ch, list]) => tens(list).map((part) => chainAsk(ch, 'code', part).then((by) => part.forEach((a, i) => codes.set(ch + ' ' + a, by.get(i))), () => {}))));
      const infos = new Map();
      await Promise.all([...group((ch, a) => C.isContractCode(codes.get(ch + ' ' + a)))].flatMap(([ch, list]) => tens(list).map((part) => chainAsk(ch, 'evm', part).then((by) => part.forEach((a, i) => infos.set(ch + ' ' + a, C.evmKind(C.PROBE.map((_, j) => by.get(i * 8 + j))))), () => {}))));
      // No contract on any chain (and not already classified via EIP-7702 delegation):
      // check whether the address has been used, probing Base + Ethereum first so
      // active wallets avoid 5 unnecessary RPC POSTs across smaller L2s.
      const bare = new Set(
        evm
          .filter(([a, c]) => {
            const chs = chainsOf(c);
            return chs.every((ch) => typeof codes.get(ch + ' ' + a) === 'string' && !C.isContractCode(codes.get(ch + ' ' + a))) &&
              !chs.some((ch) => C.isDelegation(codes.get(ch + ' ' + a)));
          })
          .map(([a]) => a),
      );
      const uses = new Map();
      const PRIMARY_EVM = new Set(['base', 'ethereum']);
      const probeAccount = (pick) =>
        Promise.all(
          [...group(pick)].flatMap(([ch, list]) =>
            tens(list).map((part) =>
              chainAsk(ch, 'account', part).then(
                (by) => part.forEach((a, i) => uses.set(ch + ' ' + a, C.used([by.get(i * 2), by.get(i * 2 + 1)]))),
                () => {},
              ),
            ),
          ),
        );
      await probeAccount((ch, a) => bare.has(a) && PRIMARY_EVM.has(ch));
      const stillUnused = new Set([...bare].filter((a) => !uses.get('base ' + a) && !uses.get('ethereum ' + a)));
      if (stillUnused.size) await probeAccount((ch, a) => stillUnused.has(a) && !PRIMARY_EVM.has(ch));
      for (const [a, c] of evm) {
        const chs = chainsOf(c);
        const per = chs.map((ch) => ({ chain: ch, code: codes.get(ch + ' ' + a), info: infos.get(ch + ' ' + a), used: uses.get(ch + ' ' + a) }));
        const decided = C.decide(per);
        // Only cache null when every queried chain actually answered (don't freeze transient RPC timeouts).
        if (decided || !per.some((p) => typeof p.code !== 'string')) kindCache.set(a, decided);
      }
      // Solana (base58, untagged or tagged solana).
      const sol = entries.filter(([a, c]) => !a.startsWith('0x') && (!c || c === 'solana')).map(([a]) => a);
      await Promise.all(tens(sol).map((part) => chainAsk('solana', 'solana', part).then((by) => part.forEach((a, i) => {
        const r = by.get(i);
        if (r !== undefined) kindCache.set(a, C.solanaKind(r && r.value));
      }), () => {})));
      while (kindCache.size > 500) kindCache.delete(kindCache.keys().next().value);
    }
    const listOr = (xs) => (xs.length < 3 ? xs.join(' or ') : xs.slice(0, -1).join(', ') + ', or ' + xs[xs.length - 1]);
    function kindLabel(info) {
      const on = info.chain ? ' on ' + chainName(info.chain) : '';
      if (info.kind === 'wallet') return (info.smart === 'Safe' ? 'A Safe (smart wallet)' : info.smart ? 'A smart wallet' : 'A wallet') + on;
      if (info.kind === 'nft') return 'An NFT collection' + (info.name ? ', ' + info.name : '') + on;
      if (info.kind === 'token') return 'A token' + (info.symbol ? ', $' + info.symbol : '') + on;
      return (info.program ? 'A program' : 'A contract') + on;
    }
    // Every chip showing this address takes its kind: its glyph and title.
    function paintKind(a) {
      const info = kindCache.get(a);
      if (!info) return;
      for (const root of tickerRoots()) {
        for (const el of root.querySelectorAll('a.ca:not(.tkl)[data-ca="' + CSS.escape(a) + '"]')) {
          el.dataset.kind = info.kind;
          el.title = a + '\n' + kindLabel(info);
        }
      }
    }
    async function fillKinds() {
      kindTimer = 0;
      const list = [...kindWant];
      kindWant.clear();
      for (const [a] of list) kindBusy.add(a);
      try {
        await kindsFor(list);
      } catch (e) {}
      for (const [a] of list) {
        kindBusy.delete(a);
        paintKind(a);
      }
    }
    function queueKind(a, chain) {
      if (!a || kindCache.has(a) || kindBusy.has(a)) return;
      kindWant.set(a, chain);
      if (!kindTimer) kindTimer = setTimeout(fillKinds, 300);
    }
    const kindIO = 'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
          for (const en of entries) {
            if (!en.isIntersecting) continue;
            kindIO.unobserve(en.target);
            queueKind(en.target.dataset.ca, en.target.dataset.chain || '');
          }
        })
      : null;
    // eager: a pop-out window, whose viewport this window can't watch.
    function watchKinds(root, eager) {
      if (!settings.tokenLookup || !root || !(native && native.chain) && !opts.chain) return;
      for (const el of root.querySelectorAll('a.ca:not(.tkl):not([data-kobs])')) {
        el.dataset.kobs = '1';
        const a = el.dataset.ca;
        if (kindCache.get(a)) paintKind(a);
        else if (eager || !kindIO) queueKind(a, el.dataset.chain || '');
        else kindIO.observe(el);
      }
    }
    // A wallet's or an NFT collection's card (no DexScreener pairs to find).
    function addressCard(a, info) {
      const wallet = info.kind === 'wallet';
      const chains = info.chains || [];
      const sub = wallet && !info.smart && chains.length > 1
        ? 'No contract at this address on ' + listOr(chains.map(chainName)) + (info.delegated ? '. It uses an EIP-7702 delegation.' : '.')
        : wallet
          ? (info.smart === 'Safe' ? 'A Safe' : info.smart ? 'A smart account (ERC-4337)' : 'An ordinary wallet') + (info.chain ? ' on ' + chainName(info.chain) : '') + '.'
          : [info.symbol ? '$' + info.symbol : '', info.standard || '', info.chain ? chainName(info.chain) : ''].filter(Boolean).join(' · ');
      const title = wallet ? (info.smart ? 'Smart wallet' : 'Wallet') : info.name || 'NFT collection';
      const scan = wallet ? addressUrl(a, info.smart || chains.length === 1 ? info.chain || chains[0] : '') : explorerUrl(a, info.chain);
      return '<div class="tok" role="dialog" data-ca="' + h(a) + '" aria-label="' + h(title) + '">' +
        '<div class="tk-h"><i class="tk-l tk-k" data-kind="' + h(info.kind) + '">' + icon(wallet ? 'wallet' : 'nft') + '</i><b>' + h(title) + '</b>' + (wallet ? '' : '<span class="tk-sym">NFT</span>') + '</div>' +
        '<div class="tk-sub">' + h(sub) + '</div>' +
        '<span class="tk-a" role="button" tabindex="-1" data-cmd="tk-copy-a" data-v="' + h(a) + '" title="Copy the address">' + h(a) + '</span>' +
        '<div class="tk-b"><button type="button" data-cmd="tk-scan" data-v="' + h(scan) + '">' + icon('search') + 'Block Explorer</button>' +
        '<button type="button" data-cmd="tk-copy" data-v="' + h(a) + '">' + icon('link') + 'Copy Address</button></div>' +
        '<div class="tk-src">From the chain itself (PublicNode), asked when it came on screen.</div></div>';
    }
    // An address's page (not a token's) on a chain's explorer.
    function addressUrl(a, chain) {
      if (chain === 'solana' || (!chain && !a.startsWith('0x'))) return 'https://solscan.io/account/' + a;
      if (EXPLORERS[chain]) return EXPLORERS[chain].replace(/\/token\/$/, '/address/') + a;
      return 'https://blockscan.com/address/' + a;
    }
    // info: what the chain says the address is, if known.
    function tokenCard(a, state, data, info) {
      const short = a.slice(0, 6) + '…' + a.slice(-4);
      const foot = '<div class="tk-b">' +
        '<button type="button" data-cmd="tk-open" data-v="' + h(data && data.pair ? data.pair.url : 'https://dexscreener.com/search?q=' + encodeURIComponent(a)) + '">' + icon('open') + 'Open on DexScreener</button>' +
        '<button type="button" data-cmd="tk-scan" data-v="' + h(explorerUrl(a, data && data.pair ? data.pair.chainId : (info && info.chain) || '')) + '">' + icon('search') + 'Block Explorer</button>' +
        '<button type="button" data-cmd="tk-copy" data-v="' + h(a) + '">' + icon('link') + 'Copy Address</button></div>';
      let body;
      if (state === 'loading') body = '<div class="tk-msg">Looking up ' + h(short) + '…</div>';
      else if (state === 'error') body = '<div class="tk-msg">DexScreener didn’t answer. Try again, or open it there.</div>';
      else if (!data) body = '<div class="tk-msg">DexScreener has no trading pairs for ' + h(short) + (info ? '. ' + h(kindLabel(info)) + ', not one it lists.' : '. It may be a wallet or an unlisted token.') + '</div>';
      else {
        const p = data.pair;
        const chg = p.priceChange && p.priceChange.h24 != null ? Number(p.priceChange.h24) : null;
        const age = p.pairCreatedAt ? ageLabel(p.pairCreatedAt) : '';
        const dex = p.dexId ? String(p.dexId).replace(/(^|[-_ ])([a-z])/g, (x, s, c) => (s ? ' ' : '') + c.toUpperCase()) : '';
        body = '<div class="tk-h"><i class="tk-l">' + h((data.token.symbol || '?').slice(0, 1).toUpperCase()) + '</i><b>' + h(data.token.name || 'Token') + '</b><span class="tk-sym">$' + h(data.token.symbol || '') + '</span></div>' +
          '<div class="tk-sub">' + h([chainName(p.chainId), dex, age ? 'pair ' + age + ' old' : ''].filter(Boolean).join(' · ')) + '</div>' +
          (data.priced ? '<div class="tk-price">' + h(usd(p.priceUsd)) + (chg != null ? ' <span class="' + (chg >= 0 ? 'up' : 'down') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(1) + '% 24h</span>' : '') + '</div>' : '') +
          '<div class="tk-grid"><span>Market cap</span><b>' + h(usd(p.marketCap != null ? p.marketCap : p.fdv)) + '</b><span>Liquidity</span><b>' + h(usd((p.liquidity || {}).usd)) + '</b><span>24h volume</span><b>' + h(usd((p.volume || {}).h24)) + '</b></div>';
      }
      return '<div class="tok" role="dialog" data-ca="' + h(a) + '" aria-label="Token ' + h(short) + '">' + body + '<span class="tk-a" role="button" tabindex="-1" data-cmd="tk-copy-a" data-v="' + h(a) + '" title="Copy the address">' + h(a) + '</span>' + foot + '<div class="tk-src">Data from DexScreener, fetched when you clicked.</div></div>';
    }
    let tokenFor = null;
    let tokenAnchor = null; // the address or ticker that opened the card
    async function openToken(el) {
      const a = el.dataset.ca;
      const chain = el.dataset.chain || '';
      closePop();
      tokenFor = a;
      tokenAnchor = el;
      pop.innerHTML = tokenCard(a, 'loading');
      placePop(el);
      // What the chain says it is decides the card: a wallet or an NFT
      // collection has no DexScreener pairs to look for. Six seconds at most.
      // Only for a plain address: a ticker X tagged is a token on the chain
      // it names, whatever an untagged check of that address found.
      const plain = el.matches('a.ca:not(.tkl)');
      let info = plain ? kindCache.get(a) || null : null;
      if (!info && plain && ((native && native.chain) || opts.chain)) {
        await Promise.race([kindsFor([[a, chain]]).catch(() => {}), new Promise((r) => setTimeout(r, 6000))]);
        info = kindCache.get(a) || null;
        paintKind(a);
        if (tokenFor !== a || pop.hidden) return;
      }
      if (info && (info.kind === 'wallet' || info.kind === 'nft')) {
        pop.innerHTML = addressCard(a, info);
        placePop(el);
        return;
      }
      let html;
      let picked = null;
      try {
        picked = dexPick(await dexLookup(a), a, chain);
        html = tokenCard(a, 'done', picked, info);
      } catch (e) {
        html = tokenCard(a, 'error');
      }
      // Still showing this address: fill it in (and keep it on screen).
      if (tokenFor !== a || pop.hidden) return;
      pop.innerHTML = html;
      placePop(el);
      if (picked) tokenLogo(a, picked.logo, picked.pair.chainId);
    }

    // Ticker cards: filled from DexScreener once on screen (if the reader
    // allows it), batched and cached, in the main window and pop-outs.
    const tkWant = new Set();
    let tkTimer = 0;
    const tkIO = 'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
          for (const en of entries) {
            if (!en.isIntersecting) continue;
            tkIO.unobserve(en.target);
            tkWant.add(en.target.dataset.ca);
          }
          if (tkWant.size && !tkTimer) tkTimer = setTimeout(fillTickers, 250);
        })
      : null;
    function paintTicker(el) {
      const a = el.dataset.ca;
      const hit = dexFresh(a);
      if (!hit) return false;
      const d = dexPick(hit, a, el.dataset.chain);
      el.dataset.filled = '1';
      if (!d) return true;
      if (d.token.symbol) el.querySelector('.tkc-s').textContent = '$' + d.token.symbol;
      el.querySelector('.tkc-n').textContent = d.token.name || '';
      const lt = el.querySelector('.tkc-l');
      if (lt && d.token.symbol) lt.textContent = d.token.symbol.slice(0, 1).toUpperCase();
      tokenLogo(a, d.logo, d.pair.chainId);
      if (d.priced) {
        el.querySelector('.tkc-p').textContent = usd(d.pair.priceUsd);
        const chg = d.pair.priceChange && d.pair.priceChange.h24 != null ? Number(d.pair.priceChange.h24) : null;
        const c = el.querySelector('.tkc-c');
        c.textContent = chg != null ? (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%' : '';
        c.className = 'tkc-c' + (chg == null ? '' : chg >= 0 ? ' up' : ' down');
      }
      return true;
    }
    function tickerRoots() {
      const roots = [shadow];
      for (const rec of popouts.values()) if (!rec.w.closed) roots.push(rec.root);
      return roots;
    }
    // eager: a pop-out window (this window's observer can't see its
    // viewport): every card it shows loads at once.
    function watchTickers(root, eager) {
      watchKinds(root, eager);
      if (!settings.tickerPrices || !root) return;
      for (const el of root.querySelectorAll('.tkc:not([data-filled]):not([data-obs])')) {
        if (paintTicker(el)) continue;
        el.dataset.obs = '1';
        if (eager || !tkIO) tkWant.add(el.dataset.ca);
        else tkIO.observe(el);
      }
      if (tkWant.size && !tkTimer) tkTimer = setTimeout(fillTickers, 250);
    }
    // Every queued address, 30 per request. A failed request frees its
    // cards to be watched again, and one retry follows a minute later.
    let tkRetry = 0;
    async function fillTickers() {
      tkTimer = 0;
      const list = [...tkWant];
      tkWant.clear();
      const failed = [];
      // Each batch paints as soon as it returns, so a slow later batch
      // never holds back prices already in hand.
      const paint = (part) => {
        for (const root of tickerRoots()) {
          for (const el of root.querySelectorAll('.tkc:not([data-filled])')) {
            if (!part.includes(el.dataset.ca)) continue;
            if (!paintTicker(el)) {
              delete el.dataset.obs;
              failed.push(el.dataset.ca);
            }
          }
        }
      };
      for (let i = 0; i < list.length; i += 30) {
        const part = list.slice(i, i + 30);
        try {
          await dexLookupMany(part);
        } catch (e) {}
        paint(part);
      }
      if (failed.length && !tkRetry) {
        tkRetry = setTimeout(() => {
          tkRetry = 0;
          watchTickers(shadow);
          for (const rec of popouts.values()) if (!rec.w.closed) watchTickers(rec.root, true);
        }, 60000);
      }
    }

    // Report a Problem: a GitHub issue, filled in with the version, client,
    // system, X's language and the last error shown. Nothing personal.
    function openReport() {
      const client = native ? 'Mac app' : 'Safari extension';
      const safari = (/Version\/([\d.]+)/.exec(navigator.userAgent) || [])[1];
      const system = native && native.osVersion ? 'macOS ' + native.osVersion : safari ? 'Safari ' + safari : '';
      const err = lastProblem && Date.now() - lastProblem.at < 3600000 ? lastProblem.msg : '';
      const q = new URLSearchParams({ template: 'bug_report.yml', title: 'Problem: ' + (err ? err.slice(0, 70) : ''), version, client, system, xlang: document.documentElement.lang || '', error: err });
      openUrl('https://github.com/starl3xx/sweeter/issues/new?' + q.toString());
    }

    function openUrl(url) {
      const u = safeUrl(url);
      if (u !== '#') window.open(u, '_blank', 'noopener,noreferrer');
    }

    // ---------- columns ----------

    function makeCol(e) {
      reportFit();
      const key = e.key;
      const el = document.createElement('section');
      el.className = 'col' + (e.view ? ' isview' : '') + (e.merge ? ' ismerge' : '');
      el.dataset.key = key;
      el.dataset.vid = e.vid;
      el.innerHTML =
        '<header class="ch" title="Click: where you stopped reading. Click again: the top, and stay there.' + (e.view || e.merge ? '' : ' Drag: move the column.') + '"><span class="cic" hidden></span><span class="ct"></span><input class="ren" type="text" hidden aria-label="Column title" autocomplete="off" spellcheck="false"><span class="live" title="Pinned to the top: new posts stream in"></span><span class="stl" hidden>' + icon('clock') + '</span><span class="cs"></span>' +
        '<button class="fchip" type="button" data-cmd="filter" hidden title="Filters on. Click to change them."></button>' +
        '<input class="find" type="search" placeholder="Find in loaded posts" aria-label="Find in this column’s loaded posts" autocomplete="off" spellcheck="false" hidden>' +
        '<span class="fnum" hidden></span>' +
        '<button class="pill" type="button" data-cmd="jump" hidden title="Jump to where you stopped reading"></button>' +
        '<button class="mini flt" type="button" data-cmd="filter" title="Filter this column (⌥1 to ⌥9)" aria-label="Filter this column" aria-haspopup="menu">' + icon('filter') + '</button>' +
        '<button class="mini" type="button" data-cmd="markread" title="Mark all as read (⌘K)" aria-label="Mark all as read">' + icon('check') + '</button>' +
        '<button class="mini cmenu" type="button" data-cmd="colmenu" title="Column menu" aria-label="Column menu" aria-haspopup="menu">' + icon('more') + '</button></header>' +
        '<div class="scroll"><div class="list"></div><div class="foot"></div></div>' +
        '<div class="rsz" title="Drag to resize. Double-click to reset." aria-hidden="true"></div>';
      const c = {
        key,
        vid: e.vid,
        view: !!e.view,
        merge: e.merge || null,
        el,
        scroll: el.querySelector('.scroll'),
        list: el.querySelector('.list'),
        foot: el.querySelector('.foot'),
        pill: el.querySelector('.pill'),
        title: el.querySelector('.ct'),
        cic: el.querySelector('.cic'),
        stl: el.querySelector('.stl'),
        renEl: el.querySelector('.ren'),
        sub: el.querySelector('.cs'),
        chip: el.querySelector('.fchip'),
        fbtn: el.querySelector('.flt'),
        findEl: el.querySelector('.find'),
        fnum: el.querySelector('.fnum'),
        pred: null, // the column’s filters, as one test
        find: '',
        findPred: null,
        nodes: new Map(),
        marker: null,
        markerSort: null,
        visSorts: [],
        ticking: false,
        full: true,
        saved: false, // it shows the last session's posts (savedFor)
        madeAt: Date.now(),
        pager: null, // older posts, as the reader scrolls (columnPager)
        dpager: null, // and an open conversation's or list's (detailPager)
        pinned: settings.pinToTop && key !== 'home-foryou',
      };
      c.pager = columnPager(c);
      c.dpager = detailPager(c);
      c.scroll.style.position = 'relative';
      c.scroll.addEventListener('scroll', () => onScroll(c), { passive: true });
      c.scroll.addEventListener('pointerenter', () => {
        c.hover = true;
        c.hoverAt = Date.now();
      });
      c.scroll.addEventListener('pointerleave', () => {
        c.hover = false;
        if (!c.paused) return;
        // Leaving a paused column resumes the stream at the newest post.
        c.paused = false;
        c.el.classList.remove('paused');
        if (c.pinned) {
          c.scroll.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
          setTimeout(() => renderColumn(c, false), 400);
        }
      });
      c.sb = overlayBar(c.scroll, el, 'var(--chh)', c.list);
      watchFolds(c.list, window);
      c.findEl.addEventListener('input', () => setFind(c, c.findEl.value));
      // Leaving the field saves Sweeter’s own title; a title in X Pro (on
      // every device) is sent only with Return.
      c.renEl.addEventListener('blur', () => endRename(c, !c.renX));
      buildPreds(c);
      paintFilterUI(c);
      return c;
    }

    // Overlay scroll bar: the native one is hidden so posts keep the full
    // column width. The thumb shows while scrolling or hovering and drags.
    function overlayBar(scroller, host, top, content) {
      const bar = document.createElement('div');
      bar.className = 'sbar';
      bar.style.top = top;
      bar.innerHTML = '<div class="sthumb"></div>';
      host.appendChild(bar);
      const thumb = bar.firstChild;
      let hideTimer = 0;
      let raf = 0;
      let shown = false;
      let drag = null;
      let ch = 0;
      let sh = 0;
      const measure = () => {
        ch = scroller.clientHeight;
        sh = scroller.scrollHeight;
      };
      const paint = () => {
        raf = 0;
        if (sh <= ch + 1) {
          if (!bar.hidden) bar.hidden = true;
          return;
        }
        if (bar.hidden) bar.hidden = false;
        const th = Math.max(28, (ch * ch) / sh);
        thumb.style.height = th + 'px';
        thumb.style.transform = 'translateY(' + (scroller.scrollTop / (sh - ch)) * (ch - th) + 'px)';
      };
      const update = () => {
        measure();
        paint();
      };
      const show = () => {
        if (!raf) raf = requestAnimationFrame(paint);
        if (!shown) {
          shown = true;
          bar.classList.add('on');
        }
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
          if (!drag && !bar.matches(':hover')) {
            shown = false;
            bar.classList.remove('on');
          }
        }, 1000);
      };
      const onEnter = () => {
        measure();
        show();
      };
      scroller.addEventListener('scroll', show, { passive: true });
      host.addEventListener('pointerenter', onEnter);
      bar.addEventListener('pointerleave', show);
      thumb.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        thumb.setPointerCapture(e.pointerId);
        measure();
        drag = { y: e.clientY, top: scroller.scrollTop };
        bar.classList.add('drag');
      });
      thumb.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const h = ch || scroller.clientHeight;
        const H = sh || scroller.scrollHeight;
        scroller.scrollTop = drag.top + ((e.clientY - drag.y) * (H - h)) / Math.max(1, h - thumb.offsetHeight);
      });
      const end = () => {
        drag = null;
        bar.classList.remove('drag');
        show();
      };
      thumb.addEventListener('pointerup', end);
      thumb.addEventListener('pointercancel', end);
      // A click on the track honors macOS’s "Click in the scroll bar to"
      // preference (Option-click flips it, as macOS does).
      bar.addEventListener('pointerdown', (e) => {
        if (e.target !== bar) return;
        measure();
        const r = thumb.getBoundingClientRect();
        if (scrollerJumpToSpot !== e.altKey) {
          const br = bar.getBoundingClientRect();
          const th = thumb.offsetHeight || 28;
          const frac = Math.max(0, Math.min(1, (e.clientY - br.top - th / 2) / Math.max(1, br.height - th)));
          scroller.scrollTop = frac * Math.max(0, sh - ch);
        } else {
          scroller.scrollBy({ top: (e.clientY < r.top ? -1 : 1) * (scroller.clientHeight - 60) });
        }
      });
      let ro = null;
      if ('ResizeObserver' in window) {
        ro = new ResizeObserver(update);
        ro.observe(scroller);
        if (content) ro.observe(content);
      }
      const destroy = () => {
        clearTimeout(hideTimer);
        if (raf) cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        scroller.removeEventListener('scroll', show);
        host.removeEventListener('pointerenter', onEnter);
      };
      return { update, bar, destroy };
    }

    // The column’s own title in X Pro (a rename), then what the data says
    // (a list’s name), then the title on X Pro’s header when the data has
    // only a generic one (“List”, “Profile”).
    function columnTitle(key, s, own) {
      const m = own || mapping.find((x) => x.key === key);
      if (m && m.col && m.col.title) return m.col.title;
      const generic = standIn(s);
      const was = generic && keptPosts && keptPosts.cols[key];
      return (generic && m && m.dom && m.dom.title) || (was && was.title) || s.title || (m && m.dom && m.dom.title) || '';
    }

    const vidOf = (m) => (m.colId ? 'c:' + m.colId : m.key);
    const entryOf = (vid) => layout.find((e) => e.vid === vid) || null;
    // The column on screen for a source: its X Pro column first, else a view.
    function colOfSrc(key) {
      const m = mappingFor(key);
      return (m && cols.get(m.vid)) || Array.from(cols.values()).find((c) => c.key === key) || null;
    }
    // What a column is called: the person’s own title, then X Pro’s.
    function titleOf(vid) {
      const own = (settings.colTitles || {})[vid];
      if (own) return own;
      const e = entryOf(vid);
      if (e && e.merge) return e.merge.srcs.map((k) => (store.get(k) ? columnTitle(k, store.get(k)) : '')).filter(Boolean).join(' + ') || 'Merged';
      const s = e && store.get(e.key);
      return s ? columnTitle(e.key, s, e.m || (entryOf(e.base) || {}).m) : '';
    }
    // A title inside a menu item: a long search query is cut at a word.
    function clipTitle(t) {
      t = String(t || '');
      if (t.length <= 40) return t;
      const cut = t.slice(0, 40);
      const sp = cut.lastIndexOf(' ');
      return (sp > 24 ? cut.slice(0, sp) : cut).trimEnd() + '…';
    }
    const menuTitleOf = (vid) => clipTitle(titleOf(vid));
    const modeOf = (vid) => (settings.colModes || {})[vid] || null;
    // The settings a column renders with: its own media mode, if it has one.
    function colSettings(c) {
      const md = c && (settings.colMedia || {})[c.vid];
      return md && md !== settings.media ? Object.assign({}, settings, { media: md }) : settings;
    }
    // A column made this session is known by X Pro’s local-<uuid> until the
    // deck model names it: carry it, and its settings, to its real id.
    function moveVid(from, to) {
      const c = cols.get(from);
      cols.delete(from);
      c.vid = to;
      c.el.dataset.vid = to;
      cols.set(to, c);
      if (focusVid === from) focusVid = to;
      if (ntChecked.delete(from)) ntChecked.add(to);
      let changed = false;
      for (const n of OWN) {
        if (settings[n] && from in settings[n]) {
          const next = Object.assign({}, settings[n]);
          next[to] = next[from];
          delete next[from];
          settings[n] = next;
          changed = true;
        }
      }
      if ((settings.views || []).some((v) => v.col === from)) {
        settings.views = settings.views.map((v) => (v.col === from ? Object.assign({}, v, { col: to }) : v));
        changed = true;
      }
      if (changed) persist();
    }
    // The layout: X Pro’s columns in deck order, each followed by the
    // Sweeter views of its source (a view shows only with its column).
    // A view follows its column’s id (so it survives an Edit Search or a
    // Home tab change in X Pro); a view saved without one, the source.
    // A merged column shows after the column it was made from (or after
    // the first of its sources), and only while two of its sources are here.
    function buildLayout(maps) {
      const out = [];
      const merges = (settings.merges || []).filter((r) => r.srcs.filter((k) => maps.some((m) => m.key === k)).length >= 2);
      const placed = new Set();
      for (const m of maps) {
        out.push({ vid: m.vid, key: m.key, m, view: null, base: m.vid });
        for (const v of settings.views || []) if (v.col ? v.col === m.vid : v.src === m.key) out.push({ vid: v.id, key: m.key, m: null, view: v, base: m.vid });
        for (const r of merges) {
          if (placed.has(r.id)) continue;
          const here = maps.some((x) => x.vid === r.anchor) ? r.anchor === m.vid : r.srcs.includes(m.key);
          if (!here) continue;
          placed.add(r.id);
          out.push({ vid: r.id, key: mergeKey(r), m: null, view: null, merge: r, base: r.id });
        }
      }
      return out;
    }
    // ---------- merged columns ----------
    const mergeKey = (r) => 'merge:' + r.id.slice(2);
    // Sources a merged column can take: time-ordered ones Sweeter acts from.
    function mergeable(e) {
      if (!e || e.view || e.merge || !e.m || actingAs(e.vid) !== null) return false;
      const s = store.get(e.key);
      if (!s) return false;
      return e.key === 'home' || (s.kind === 'list' && !e.key.startsWith('listtop:')) || s.kind === 'user' || (s.kind === 'search' && /:Latest!?$/.test(e.key));
    }
    // The newest post id in a block: its time, as X numbers posts.
    function idOf(b) {
      // A profile’s pinned post sits outside time order: never counted.
      if (b.pinned) return null;
      let best = null;
      for (const p of b.kind === 'post' ? [b.post] : b.kind === 'thread' ? b.posts : []) {
        const id = p && !p.unavailable ? p.repostId || p.id : null;
        if (id && (!best || compareSort(id, best) > 0)) best = id;
      }
      return best;
    }
    const mergeCopies = new Map(); // merge id -> Map(block key -> { src, copy })
    const mergeBelow = new Map(); // merge id -> { n, by }: posts older than the horizon
    // The merged list: every source’s posts once, by post time (never by
    // sortIndex, which X numbers per fetch), down to the horizon: the
    // oldest post every source still reaches, so no source leaves a gap.
    function feedMerge(r) {
      const key = mergeKey(r);
      if (!store.get(key)) store.declare({ key, kind: 'merged', title: 'Merged' });
      // Only sources on this deck (a removed column’s posts would go stale).
      const feeders = r.srcs.filter((k) => mappingFor(k)).map((k) => store.get(k)).filter((s) => s && s.sorted.length);
      let horizon = null;
      let by = null;
      for (const s of feeders) {
        let oldest = null;
        for (const b of s.sorted) {
          const id = idOf(b);
          if (id && (!oldest || compareSort(id, oldest) < 0)) oldest = id;
        }
        if (oldest && (!horizon || compareSort(oldest, horizon) > 0)) {
          horizon = oldest;
          by = s.key;
        }
      }
      let below = 0;
      const cache = mergeCopies.get(r.id) || new Map();
      const next = new Map();
      const seenIds = new Set();
      const out = [];
      for (const s of feeders) {
        for (const b of s.sorted) {
          const id = idOf(b);
          if (!id) continue;
          if (horizon && feeders.length > 1 && compareSort(id, horizon) < 0) {
            below++;
            continue;
          }
          const ps = b.kind === 'post' ? [b.post] : b.posts;
          if (ps.every((x) => seenIds.has(x.id))) continue;
          for (const x of ps) seenIds.add(x.id);
          let hit = cache.get(b.key);
          if (!hit || hit.src !== b) hit = { src: b, copy: Object.assign({}, b, { sortIndex: id }) };
          next.set(b.key, hit);
          out.push(hit.copy);
        }
      }
      mergeCopies.set(r.id, next);
      mergeBelow.set(r.id, below ? { n: below, by } : null);
      store.feed(key, out);
    }
    function createMerge(c, other) {
      const id = 'm:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      settings.merges = (settings.merges || []).concat([{ id, srcs: [c.key, other.key], anchor: (entryOf(c.vid) || {}).base || c.vid }]);
      persist();
      joinGroup(id);
      remap(true);
      for (const cc of cols.values()) renderColumn(cc, false);
      goCol(id);
      toast('Merged “' + titleOf(c.vid) + '” and “' + titleOf(other.vid) + '”');
    }
    function setMergeSource(vid, key, on) {
      const r = (settings.merges || []).find((x) => x.id === vid);
      if (!r) return;
      if (on && r.srcs.length >= 5) return toast('A merged column takes at most five columns.', 'warn');
      if (!on && r.srcs.length <= 2) return toast('A merged column needs two columns. “Unmerge” removes it.', 'warn');
      if (!on && mappingFor(key) && r.srcs.filter((k) => k !== key && mappingFor(k)).length < 2) return toast('A merged column needs two columns here. “Unmerge” removes it.', 'warn');
      const srcs = on ? r.srcs.concat([key]) : r.srcs.filter((k) => k !== key);
      settings.merges = settings.merges.map((x) => (x.id === vid ? Object.assign({}, x, { srcs }) : x));
      persist();
      mergeCopies.delete(vid);
      remap(true);
      const e = entryOf(vid);
      if (e && e.merge) feedMerge(e.merge);
    }
    function removeMerge(vid) {
      const r = (settings.merges || []).find((x) => x.id === vid);
      if (!r) return;
      const title = titleOf(vid);
      const saved = {};
      for (const n of OWN) {
        if (settings[n] && vid in settings[n]) {
          saved[n] = settings[n][vid];
          const next = Object.assign({}, settings[n]);
          delete next[vid];
          settings[n] = next;
        }
      }
      settings.merges = settings.merges.filter((x) => x.id !== vid);
      persist();
      remap(true);
      if (pendingRemove) commitRemove(pendingRemove);
      showUndo('Merged column “' + title + '” removed', () => {
        settings.merges = (settings.merges || []).concat([r]);
        for (const n of Object.keys(saved)) settings[n] = Object.assign({}, settings[n], { [vid]: saved[n] });
        persist();
        remap(true);
        for (const cc of cols.values()) renderColumn(cc, false);
        goCol(vid);
      }, 6000);
    }

    // ---------- groups ----------
    // A group is a named set of this deck’s columns; while one is on, only
    // those columns show (the rest stay in X Pro and keep loading).
    // A group belongs to the deck it was made on; on another deck (or with
    // none of its columns here) every column shows.
    function activeGroup() {
      const g = settings.group && (settings.groups || []).find((x) => x.id === settings.group);
      if (!g) return null;
      const d = store.decks.activeDeck();
      if (g.deck && d && g.deck !== d.id) return null;
      if (layout.length && !g.vids.some((v) => layout.some((e) => e.vid === v))) return null;
      return g;
    }
    const deckGroups = () => {
      const d = store.decks.activeDeck();
      return (settings.groups || []).filter((g) => !g.deck || !d || g.deck === d.id);
    };
    function inGroup(vid) {
      const g = activeGroup();
      return !g || g.vids.includes(vid);
    }
    function setGroup(id) {
      settings.group = id || '';
      persist();
      for (const c of cols.values()) applyLook(c);
      renderTabs();
      const s = shown();
      if (!focusVid || !s.some((e) => e.vid === focusVid)) setFocus(s.length ? s[0].vid : null);
      const g = activeGroup();
      toast(g ? 'Group: ' + g.name : 'All columns', 'decks');
      reportState();
    }
    function saveGroups(groups) {
      settings.groups = groups;
      persist();
      for (const c of cols.values()) applyLook(c);
      renderTabs();
      reportState();
    }
    function joinGroup(vid) {
      const g = activeGroup();
      if (g && !g.vids.includes(vid)) saveGroups((settings.groups || []).map((x) => (x.id === g.id ? Object.assign({}, x, { vids: x.vids.concat([vid]) }) : x)));
    }
    function newGroup(vids) {
      askText('Name the new group', '', (name) => {
        const id = 'g:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        const d = store.decks.activeDeck();
        saveGroups((settings.groups || []).concat([{ id, name, vids: vids.slice(), deck: d ? d.id : null }]));
        setGroup(id);
      });
    }
    function toggleInGroup(gid, vid) {
      const groups = (settings.groups || []).map((g) => (g.id !== gid ? g : Object.assign({}, g, { vids: g.vids.includes(vid) ? g.vids.filter((v) => v !== vid) : g.vids.concat([vid]) })));
      saveGroups(groups);
      if (!shown().some((e) => e.vid === focusVid)) setFocus(shown().length ? shown()[0].vid : null);
    }
    function groupByNumber(n) {
      const gs = deckGroups();
      if (n === 0) return setGroup('');
      if (gs[n - 1]) setGroup(gs[n - 1].id);
      else toast('No group ' + n, 'info');
    }

    // A small sheet that asks for a name.
    let askDone = null;
    let askExtra = null; // the sheet's left button (Delete Deck…), when it has one
    // In the Mac app Sweeter’s questions are real macOS alert sheets on the
    // window (Return, Esc and VoiceOver work as in every Mac app); Safari
    // draws its own. Resolves { button: index, -1 for none, text }, or null
    // where there are no native sheets.
    function macAlert(o) {
      if (!native || !native.alert) return null;
      closePop();
      return Promise.resolve(native.alert(o)).then((r) => (r && typeof r.button === 'number' ? r : { button: -1, text: '' }), () => ({ button: -1, text: '' }));
    }
    function askText(title, value, onOk) {
      const a = macAlert({ title, input: value || '', buttons: ['OK', 'Cancel'] });
      if (a) {
        a.then((r) => {
          app.focus({ preventScroll: true });
          const v = String(r.text || '').trim().slice(0, 40);
          if (r.button === 0 && v) onOk(v);
        });
        return;
      }
      askBack.querySelector('.ask-t').textContent = title;
      askBack.querySelector('.ask-emo').hidden = true;
      askBack.querySelector('.ask-x').hidden = true;
      askExtra = null;
      askBack.querySelector('.ask-b .done').textContent = 'OK';
      const input = askBack.querySelector('.ask-in');
      input.value = value || '';
      input.placeholder = '';
      askDone = onOk;
      askBack.hidden = false;
      input.focus();
      input.select();
    }
    function closeAsk() {
      askBack.hidden = true;
      askDone = null;
      askExtra = null;
      app.focus({ preventScroll: true });
    }
    askBack.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = askBack.querySelector('.ask-in').value.trim();
      const emo = askBack.querySelector('.ask-emo');
      const em = emo.hidden ? '' : emo.value.trim();
      const fn = askDone;
      closeAsk();
      if (v && fn) fn(v, em);
    });

    // ---------- icon and color picker ----------
    // Changes show at once on the column; Cancel (or Esc) puts back what was
    // there when the picker opened.
    let ipSeq = 0;
    let ipState = null; // { token, vid, icon0, tint0, native }
    function openIconPicker(c) {
      closePop();
      if (ipState) closePicker(false);
      const token = ++ipSeq;
      ipState = { token, vid: c.vid, icon0: (settings.colIcons || {})[c.vid] || '', tint0: (settings.colTints || {})[c.vid] || '', native: !!(native && native.openIconPicker) };
      if (ipState.native) {
        const s = store.get(c.key);
        const look = typeof macLook === 'function' ? macLook() : { dark: true, solid: '#4590E6' };
        native.openIconPicker({
          token,
          vid: c.vid,
          title: titleOf(c.vid),
          defaultIcon: kindIcon(s),
          icon: ipState.icon0,
          tint: ipState.tint0,
          dark: !!look.dark,
          accent: look.solid || '#4590E6',
          tints: TINTS.map(([id, label, light, dark]) => ({ id, label, light, dark })),
          groups: COL_ICON_GROUPS.map(([name, items]) => ({
            name,
            items: items.map(([id, label, keywords]) => ({ id, label, keywords: keywords || '' })),
          })),
        });
        return;
      }
      ipBack.querySelector('.ip-q').value = '';
      ipBack.querySelector('.ip-colors').innerHTML =
        '<button type="button" role="radio" class="ipsw" data-ipt="" aria-label="No color" title="No color"><i class="none"></i></button>' +
        TINTS.map(([id, label, lc, dc]) => '<button type="button" role="radio" class="ipsw" data-ipt="' + id + '" aria-label="' + h(label) + '" title="' + h(label) + '" style="--cl:' + lc + ';--cd:' + dc + '"><i></i></button>').join('');
      drawPickerIcons();
      ipBack.hidden = false;
      ipBack.querySelector('.ip-q').focus({ preventScroll: true });
      const on = ipBack.querySelector('.ipi[aria-checked="true"]');
      if (on) on.scrollIntoView({ block: 'nearest' });
      if (!pickerSymbolsLoaded) {
        ensurePickerSymbols().then((ok) => {
          if (!ok || !ipState || ipBack.hidden) return;
          drawPickerIcons();
          const sel = ipBack.querySelector('.ipi[aria-checked="true"]');
          if (sel) sel.scrollIntoView({ block: 'nearest' });
        });
      }
    }
    function drawPickerIcons() {
      const c = ipState && cols.get(ipState.vid);
      if (!c) return closePicker(true);
      const s = store.get(c.key);
      const def = kindIcon(s);
      const words = ipBack.querySelector('.ip-q').value.toLowerCase().split(/\s+/).filter(Boolean);
      // Each typed word starts a word of the icon’s name or search words
      // (“bell” finds Notifications, not Fitness through “dumbbell”).
      const hit = (name, label, kw) => {
        const hay = (label + ' ' + kw + ' ' + name).toLowerCase().split(/\s+/);
        return words.every((w) => hay.some((x) => x.startsWith(w)));
      };
      const cell = (name, label, ic) => '<button type="button" role="radio" class="ipi" data-ipi="' + name + '" aria-label="' + h(label) + '" title="' + h(label) + '">' + icon(ic) + '</button>';
      let html = '';
      for (const [g, items] of COL_ICON_GROUPS) {
        const list = items.filter(([n, l, kw]) => hit(n, l, kw)).map(([n, l]) => cell(n, l, n));
        if (g === 'Columns' && hit('', 'Default', 'reset usual')) list.unshift(cell('', 'Default', def));
        if (list.length) html += '<div class="ip-lab">' + h(g) + '</div><div class="ip-grid">' + list.join('') + '</div>';
      }
      ipBack.querySelector('.ip-body').innerHTML = html || '<p class="ip-none">No icons match.</p>';
      paintPicker();
    }
    // Marks the choices and colors the icons, without redrawing them.
    function paintPicker() {
      const c = ipState && cols.get(ipState.vid);
      if (!c) return;
      const ic = (settings.colIcons || {})[c.vid] || '';
      const tint = (settings.colTints || {})[c.vid] || '';
      const t = TINTS.find((x) => x[0] === tint);
      const ip = ipBack.querySelector('.ip');
      if (t) {
        ip.dataset.tint = t[0];
        ip.style.setProperty('--cl', t[2]);
        ip.style.setProperty('--cd', t[3]);
      } else {
        delete ip.dataset.tint;
        ip.style.removeProperty('--cl');
        ip.style.removeProperty('--cd');
      }
      for (const b of ipBack.querySelectorAll('.ipi')) b.setAttribute('aria-checked', String(b.dataset.ipi === ic));
      for (const b of ipBack.querySelectorAll('.ipsw')) b.setAttribute('aria-checked', String(b.dataset.ipt === tint));
      const s = store.get(c.key);
      ipBack.querySelector('.ip-prev').innerHTML = '<i class="ip-pi">' + icon(ic || kindIcon(s)) + '</i><b>' + h(titleOf(c.vid)) + '</b>';
    }
    function pickInPicker(b) {
      if (!ipState || !b) return;
      if (b.dataset.ipi != null) setOwn('colIcons', ipState.vid, b.dataset.ipi);
      else setOwn('colTints', ipState.vid, b.dataset.ipt);
      paintPicker();
    }
    function closePicker(keep) {
      if (!ipState) return;
      const { vid, icon0, tint0, native: isNative } = ipState;
      ipState = null;
      if (isNative && native && native.closeIconPicker) {
        native.closeIconPicker(!!keep);
      } else {
        ipBack.hidden = true;
      }
      if (!keep && cols.get(vid)) {
        if (((settings.colIcons || {})[vid] || '') !== icon0) setOwn('colIcons', vid, icon0);
        if (((settings.colTints || {})[vid] || '') !== tint0) setOwn('colTints', vid, tint0);
      }
      app.focus({ preventScroll: true });
    }
    // Arrow keys: left and right in order, up and down to the nearest cell
    // in the row above or below; from the top row on to the colors, then
    // the search field.
    function pickerNext(from, key) {
      const q = ipBack.querySelector('.ip-q');
      const icons = Array.from(ipBack.querySelectorAll('.ipi'));
      const sws = Array.from(ipBack.querySelectorAll('.ipsw'));
      const swOn = ipBack.querySelector('.ipsw[aria-checked="true"]') || sws[0];
      const iconOn = ipBack.querySelector('.ipi[aria-checked="true"]') || icons[0];
      if (!from || from === q) return key === 'ArrowDown' ? swOn : null;
      const isSw = from.classList.contains('ipsw');
      const row = isSw ? sws : icons;
      const i = row.indexOf(from);
      if (key === 'ArrowLeft') return row[i - 1] || null;
      if (key === 'ArrowRight') return row[i + 1] || null;
      if (isSw) return key === 'ArrowUp' ? q : iconOn;
      const r = from.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      let best = null;
      let bdy = Infinity;
      let bdx = Infinity;
      for (const x of icons) {
        const xr = x.getBoundingClientRect();
        const dy = key === 'ArrowDown' ? xr.top - r.top : r.top - xr.top;
        if (dy < 4) continue;
        const dx = Math.abs(xr.left + xr.width / 2 - cx);
        if (dy < bdy - 4 || (Math.abs(dy - bdy) <= 4 && dx < bdx)) {
          bdy = dy;
          bdx = dx;
          best = x;
        }
      }
      return best || (key === 'ArrowUp' ? swOn : null);
    }
    function pickerKey(e, t) {
      const q = ipBack.querySelector('.ip-q');
      const inQ = t === q;
      const k = e.key;
      if (k === 'Escape') {
        if (inQ && q.value) {
          q.value = '';
          drawPickerIcons();
        } else closePicker(false);
        return true;
      }
      if (inQ) {
        if (k === 'ArrowDown') {
          const n = pickerNext(q, k);
          if (n) n.focus();
          return true;
        }
        if (k === 'Enter') {
          // Type a word and press Return: the first icon that matches.
          if (q.value.trim()) pickInPicker(ipBack.querySelector('.ipi:not([data-ipi=""])'));
          closePicker(true);
          return true;
        }
        return false;
      }
      const cell = t && t.closest ? t.closest('.ipi, .ipsw') : null;
      if (k === 'Enter') {
        if (cell) pickInPicker(cell);
        closePicker(true);
        return true;
      }
      if (k === ' ' && cell) {
        pickInPicker(cell);
        return true;
      }
      if (k.startsWith('Arrow')) {
        const n = pickerNext(cell, k);
        if (n) n.focus();
        return true;
      }
      // Typing anywhere in the picker searches.
      if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) q.focus();
      return false;
    }
    ipBack.querySelector('.ip-q').addEventListener('input', drawPickerIcons);
    ipBack.addEventListener('dblclick', (e) => {
      if (e.target.closest('.ipi')) closePicker(true);
    });

    // ---------- all decks ----------
    // Every deck from X Pro’s model, with its columns. Only the deck on
    // screen loads posts, so the others show names, not counts.
    function colLabel(col) {
      if (col.title) return col.title;
      const k = Sweeter.decks.keyFor(col, () => false, (h) => store.userId(h));
      if (!k) {
        const path = (col.pathname || '').split('?')[0];
        if (/^\/i\/bookmarks\//.test(path)) return 'Bookmarks';
        if (/^\/i\/communities\//.test(path)) return 'Community';
        const likes = /^\/([A-Za-z0-9_]{1,15})\/likes$/.exec(path);
        if (likes) return '@' + likes[1] + ' Likes';
        const m = /^\/([A-Za-z0-9_]{1,15})$/.exec(path);
        return m && !['i', 'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'compose'].includes(m[1].toLowerCase()) ? '@' + m[1] : 'Column';
      }
      if (k === 'home') return 'Home';
      if (k === 'home-foryou') return 'For You';
      if (k === 'mentions') return 'Mentions';
      if (k.startsWith('notifications:')) return 'Notifications';
      if (/^list(top)?:/.test(k)) return store.listName(k.slice(k.indexOf(':') + 1)) || 'List';
      if (k.startsWith('search:')) return k.split(':').slice(1, -1).join(':');
      if (k === 'bookmarks') return 'Bookmarks';
      if (k.startsWith('folder:')) return 'Bookmark folder';
      if (k === 'communities') return 'Communities';
      if (k.startsWith('community:')) return 'Community';
      if (k.startsWith('verifiedfollowers:')) return 'Verified followers';
      if (k.startsWith('followers:')) return 'Followers';
      if (k.startsWith('following:')) return 'Following';
      if (k.startsWith('conv:')) return 'Conversation';
      if (k.startsWith('x:')) return placeholderOf(k)[0];
      const s = store.get(k);
      return s ? columnTitle(k, s) : 'Column';
    }
    function openOverview() {
      const { all, act } = decksNow();
      // Each deck's controls do what X Pro's Manage Decks does (xpro.manageDeck).
      const pinnedN = all.filter((d) => d.pinned).length;
      const ctl = (d, i) => {
        const name = d.title || 'Untitled';
        const b = (cmd, label, aria, off, extra) => '<button type="button" data-cmd="' + cmd + '" data-v="' + h(d.id) + '"' + (extra || '') + ' aria-label="' + h(aria) + '"' + (off ? ' disabled' : '') + '>' + h(label) + '</button>';
        return '<div class="ov-ctl">' + b('ov-move', 'Up', 'Move “' + name + '” up', i === 0, ' data-d="-1"') + b('ov-move', 'Down', 'Move “' + name + '” down', i === all.length - 1, ' data-d="1"') + b('ov-pin', d.pinned ? 'Unpin' : 'Pin', (d.pinned ? 'Unpin “' : 'Pin “') + name + '”', d.pinned && pinnedN < 2) + b('ov-edit', 'Edit…', 'Edit “' + name + '”') + b('ov-del', 'Delete…', 'Delete “' + name + '”', all.length < 2) + '</div>';
      };
      ovBack.querySelector('.ov-body').innerHTML = all.length
        ? all.map((d, i) => '<div class="ov-deck' + (act && act.id === d.id ? ' on' : '') + '"><div class="ov-head"><button type="button" class="ov-dt" data-cmd="ov-deck" data-v="' + h(d.id) + '"><span class="ov-ic">' + h(d.icon || '★') + '</span><b>' + h(d.title || 'Untitled') + '</b>' + (act && act.id === d.id ? '<span class="ov-now">On screen</span>' : '') + (d.pinned ? '' : '<span class="ov-now">Unpinned</span>') + '</button>' + ctl(d, i) + '</div>' +
            '<div class="ov-cols">' + (d.columns.length ? d.columns.filter((c) => !/^\/i\/columns\/picker/.test(c.pathname || '')).map((c) => '<button type="button" class="ov-col" data-cmd="ov-col" data-v="' + h(d.id) + '" data-c="' + h(c.id) + '">' + h(colLabel(c)) + '</button>').join('') : '<span class="ov-none">No columns</span>') + '</div></div>').join('')
        : '<p class="anote">X Pro hasn’t sent its decks yet.</p>';
      closePop();
      ovBack.hidden = false;
      const first = ovBack.querySelector('button.ov-dt');
      if (first) first.focus({ preventScroll: true });
    }
    function closeOverview() {
      ovBack.hidden = true;
      app.focus({ preventScroll: true });
    }
    async function overviewGo(deckId, colId) {
      closeOverview();
      const { all, act } = decksNow();
      const d = all.find((x) => x.id === deckId);
      if (!d) return;
      if (!act || act.id !== d.id) await switchDeckTo(d);
      if (!colId) return;
      // After a switch, wait for the column to arrive.
      const t0 = Date.now();
      const tick = () => {
        const vid = 'c:' + colId;
        if (cols.has(vid)) return goCol(vid, true);
        if (Date.now() - t0 < 8000) setTimeout(tick, 400);
      };
      tick();
    }

    // Columns on screen, in order, that the keyboard moves through.
    const shown = () => layout.filter((e) => !removing.has(e.vid) && modeOf(e.vid) !== 'hidden' && inGroup(e.vid));

    // A column X Pro shows as another account (a delegate): Sweeter shows it
    // but never acts from it, so nothing can go out as the wrong account.
    // null: the person’s own column. '': X Pro’s signed-in account isn’t
    // on the page yet, so Sweeter can’t tell. Otherwise the other account.
    function actingAs(key) {
      const m = key ? target(key).m : null;
      if (!m || !xpro.delegated(m)) return null;
      if (!xpro.viewerHandle()) return '';
      return (m.dom && m.dom.actingAs) || (m.col && m.col.creator) || 'another account';
    }
    function refuseDelegated(key) {
      const who = actingAs(key);
      if (who === null) return false;
      if (!who) toast('Sweeter can’t see which account X Pro is signed in as yet, so it did nothing.', 'warn');
      else toast('This column acts as ' + (who === 'another account' ? who : '@' + who) + ' in X Pro. Sweeter doesn’t act from it.', 'warn');
      return true;
    }

    // Mutes hide first; then the column’s filters and Find choose what to
    // show from what is left. Notifications take Find but no filters.
    let postMutVer = 0;

    function visibleBlocks(s, c) {
      // Post filters fit posts: notifications and people have their own Find.
      const filter = s.kind !== 'notifications' && s.kind !== 'people';
      const pred = filter && c ? c.pred : null;
      const fp = c ? c.findPred : null;
      const hideSeen = c && settings.dedupe === 'hide' && filter ? (p) => seenElsewhere(p, c) : null;
      // A clear is a time, not a sortIndex: X renumbers entries on every load.
      const cv = c ? (settings.colCleared || {})[c.vid] : null;
      const cleared = !cv ? 0 : String(cv).length >= 16 ? Sweeter.util.snowflakeMs(String(cv)) || 0 : Number(cv) || 0;
      const np = c && !filter ? c.notePred : null;
      const nm = !filter && settings.muteNotes ? noteMatch : null;
      const digest = !!(c && s.kind === 'notifications' && (settings.colDigest || {})[c.vid]);
      const cache = c && !hideSeen ? c._visCache : null;
      if (
        cache &&
        cache.sorted === s.sorted &&
        cache.readSort === s.readSort &&
        cache.postMutVer === postMutVer &&
        cache.match === match &&
        cache.nm === nm &&
        cache.muteNotes === !!settings.muteNotes &&
        cache.pred === pred &&
        cache.fp === fp &&
        cache.np === np &&
        cache.findNote === c.findNote &&
        cache.findTerms === c.findTerms &&
        cache.cleared === cleared &&
        cache.digest === digest
      ) {
        return cache.out;
      }
      const out = [];
      const keep = (p) => !(filter && match(p)) && (!pred || pred(p)) && (!fp || fp(p)) && !(hideSeen && hideSeen(p));
      for (const b of s.sorted) {
        // Another spelling, a List or a Community: not a post, so no filter
        // asks for one. Find looks at its words.
        if (b.kind === 'spell' || b.kind === 'found') {
          if (pred || (b.kind === 'spell' && fp)) continue;
          if (fp && !(c.findTerms && c.findTerms.length && b.items.some((f) => foundFits(f, c.findTerms)))) continue;
          out.push({ b, posts: null });
          continue;
        }
        // What “Unread only” asks about (the post’s block, in this column).
        if (c) c.unreadNow = !!s.readSort && compareSort(b.sortIndex, s.readSort) > 0;
        if (np && !np(b)) continue;
        if (nm && b.kind === 'notification' && nm(b.n)) continue;
        if (!filter && settings.muteNotes && b.kind === 'post' && match(b.post)) continue;
        if (cleared) {
          const t = store.timeOf(s.key, b);
          if (t != null && t <= cleared) continue;
        }
        if (b.kind === 'post') {
          if (!keep(b.post)) continue;
          out.push({ b, posts: null });
        } else if (b.kind === 'thread') {
          const ps = filter || fp ? b.posts.filter(keep) : b.posts;
          if (ps.length) out.push({ b, posts: ps });
        } else {
          if (c && c.findNote && b.kind === 'notification' && !c.findNote(b.n)) continue;
          if (c && c.findTerms && c.findTerms.length && b.kind === 'person' && !findPerson(b.person, c.findTerms)) continue;
          out.push({ b, posts: null });
        }
      }
      // Digest (the column's … menu): likes and reposts per post per hour.
      const res = digest ? XF.digestNotes(out) : out;
      if (c && !hideSeen) {
        c._visCache = {
          sorted: s.sorted,
          readSort: s.readSort,
          postMutVer,
          match,
          nm,
          muteNotes: !!settings.muteNotes,
          pred,
          fp,
          np,
          findNote: c.findNote,
          findTerms: c.findTerms,
          cleared,
          digest,
          out: res,
        };
      } else if (c) c._visCache = null;
      return res;
    }

    // What counts as unread and new: not X's own lines among the posts.
    const sortsOf = (vis) => vis.filter((x) => x.b.kind !== 'spell' && x.b.kind !== 'found').map((x) => x.b.sortIndex);
    const foundFits = (f, terms) => {
      const hay = (f.name + ' ' + f.about + (f.owner ? ' ' + f.owner.name + ' @' + f.owner.handle : '')).toLowerCase();
      return terms.every((t) => hay.includes(t));
    };

    // Find in a people column: name, handle and bio.
    function findPerson(u, terms) {
      const hay = (u.name + ' @' + u.handle + ' \n ' + (u.bioPlain || '')).toLowerCase();
      return terms.every((t) => hay.includes(t));
    }

    // Autoplaying videos play only while at least half visible.
    const io =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              for (const en of entries) {
                const v = en.target;
                if (en.isIntersecting && en.intersectionRatio >= 0.5 && settings.visible && !passthrough) {
                  const pr = v.play();
                  if (pr && pr.catch) pr.catch(() => {});
                } else v.pause();
              }
            },
            { threshold: [0, 0.5] },
          )
        : null;

    // Manually played / unmuted videos still pause when scrolled completely off-screen.
    const pauseOffIO =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              for (const en of entries) {
                const v = en.target;
                if (!en.isIntersecting && !v.paused && (!pip || pip.v !== v)) v.pause();
              }
            },
            { threshold: 0 },
          )
        : null;

    function observeVideos(rootEl) {
      if (!io) return;
      for (const v of rootEl.querySelectorAll('.m[data-auto] video:not([data-obs])')) {
        v.dataset.obs = '1';
        io.observe(v);
      }
    }

    // ---------- a post's row of photos ----------
    // Which way there is more (styles.js shows that arrow).
    function markRow(row) {
      const end = row.scrollWidth - row.clientWidth;
      row.parentElement.dataset.at = end <= 2 ? 'none' : row.scrollLeft <= 2 ? 'start' : row.scrollLeft >= end - 2 ? 'end' : 'mid';
    }
    function onRowScroll(e) {
      if (e.target.classList && e.target.classList.contains('mrow')) markRow(e.target);
    }
    function stepRow(btn) {
      const row = btn.parentElement.querySelector('.mrow');
      const kids = Array.from(row.children);
      const x = kids.map((k) => k.offsetLeft - kids[0].offsetLeft); // each photo's place in the row
      const room = btn.parentElement.clientWidth;
      const first = Math.max(0, x.findIndex((v) => v >= row.scrollLeft - 2));
      let to;
      if (btn.dataset.mnav === 'next') {
        // The first photo the edge cuts, past the one in front.
        to = kids.findIndex((k, i) => i > first && x[i] + k.offsetWidth > row.scrollLeft + room + 2);
        if (to < 0) to = kids.length - 1;
      } else {
        // As far back as still shows the photo before the one in front.
        to = Math.max(0, first - 1);
        while (to > 0 && x[first] - x[to - 1] <= room) to--;
      }
      row.scrollTo({ left: x[to], behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    }
    // A post drawn again (X counted another like) keeps its row's place.
    function rowsAt(el) {
      const at = new Map();
      for (const row of el.querySelectorAll('.mrow')) if (row.scrollLeft > 0) at.set(row.closest('.cell').dataset.id, row.scrollLeft);
      return at;
    }
    function rowsTo(el, at) {
      if (!at.size) return;
      for (const row of el.querySelectorAll('.mrow')) {
        const x = at.get(row.closest('.cell').dataset.id);
        if (!x) continue;
        row.scrollLeft = x;
        markRow(row);
      }
    }

    // Folded text (a long post, a quoted post) is cut after six rows. When
    // the sixth is a blank line, the cut moves up to the last row with words:
    // otherwise the “…” stood alone on a row of its own. Where rows break
    // depends on the column's width, so they are measured: text drawn since
    // the last call or, with again, all of it. Reads come before writes.
    const HAS_WORDS = /[^\s\u200b-\u200f\u2060\u2800\ufeff]/;
    function blankRows(el) {
      const out = [];
      if (!el.querySelector('br')) return out;
      const walk = el.ownerDocument.createTreeWalker(el, 5 /* elements and text */);
      let words = true;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (n.nodeName === 'BR') {
          if (!words) out.push(n);
          words = false;
        } else if (n.nodeName === 'IMG' || (n.nodeType === 3 && HAS_WORDS.test(n.data))) words = true;
      }
      return out;
    }
    function fitFolds(root, again) {
      const todo = [];
      for (const el of root.querySelectorAll('.tx.long:not(.open), .quote .tx')) {
        if (el.__fitted && !again) continue;
        const blanks = blankRows(el);
        if (!blanks.length) {
          el.__fitted = true;
          continue;
        }
        el.style.removeProperty('--fold');
        todo.push([el, blanks]);
      }
      const cuts = [];
      for (const [el, blanks] of todo) {
        const box = el.getBoundingClientRect();
        el.__fitted = !!box.height; // hidden: measured when it shows (watchFolds)
        if (!box.height) continue;
        let rows = 6;
        let end = box.bottom;
        for (let i = blanks.length - 1; i >= 0; i--) {
          const r = blanks[i].getBoundingClientRect();
          if (r.top >= end - 1) continue; // below the cut
          if (r.bottom < end - r.height / 2) break; // words come after it
          rows--;
          end = r.top;
        }
        if (rows < 6 && rows > 0) cuts.push([el, rows]);
      }
      for (const [el, rows] of cuts) el.style.setProperty('--fold', rows);
    }
    // A list that changes width or text size, or shows again, is measured
    // anew once it settles. win: the window it is in.
    function watchFolds(list, win) {
      if (!win.ResizeObserver) return;
      let look = '';
      let timer = 0;
      new win.ResizeObserver(() => {
        if (!list.clientWidth) look = '';
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!list.isConnected || !list.clientWidth) return;
          const cs = win.getComputedStyle(list);
          const now = list.clientWidth + '|' + cs.fontSize + '|' + cs.fontFamily;
          if (now === look) return;
          look = now;
          const places = readingPlaces();
          fitFolds(list, true);
          places();
        }, 80);
      }).observe(list);
    }
    watchFolds(profList, window);
    watchFolds(rdPage, window);

    function dropNode(node) {
      for (const v of node.querySelectorAll('video')) {
        if (io && v.dataset.obs) io.unobserve(v);
        if (pauseOffIO && v.dataset.poff) pauseOffIO.unobserve(v);
        if (!pip || pip.v !== v) {
          v.pause();
          v.removeAttribute('src');
          try {
            v.load();
          } catch (e) {}
        }
      }
      if (tkIO) for (const el of node.querySelectorAll('.tkc[data-obs]')) tkIO.unobserve(el);
      if (kindIO) for (const el of node.querySelectorAll('a.ca[data-kobs]')) kindIO.unobserve(el);
      if (seenIO && node.__seenObs) {
        clearTimeout(node.__visT);
        seenIO.unobserve(node);
      }
    }

    const tplEl = document.createElement('template');
    function build(b, posts, ctx) {
      tplEl.innerHTML = R.block(b, ctx, posts || (b.kind === 'thread' ? b.posts : null));
      const node = tplEl.content.firstElementChild;
      if (b.kind === 'post') noteTranslation(b.post);
      node.dataset.key = b.key;
      node.dataset.sort = b.sortIndex;
      node.__b = b;
      node.__n = posts ? posts.length : 0;
      if (peek) markPeek(node);
      return node;
    }

    function firstVisible(c) {
      const kids = c.list.children;
      const n = kids.length;
      if (!n) return null;
      const st = c.scroll.scrollTop + 1;
      let lo = 0;
      let hi = n - 1;
      let ans = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const node = kids[mid];
        if (node.offsetTop + node.offsetHeight > st) {
          ans = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      if (ans < 0) return null;
      if (kids[ans] === c.marker) {
        for (let i = ans + 1; i < n; i++) if (kids[i] !== c.marker) return kids[i];
        return null;
      }
      return kids[ans];
    }

    // Where each column, open conversation, pop-out window, profile and
    // article is read, and back there once heights have changed. One at its
    // top stays there.
    function readingPlaces() {
      const at = [];
      const note = (scroll, list, rows) => {
        if (!scroll || !list || scroll.scrollTop <= PIN_SLOP) return;
        const top = scroll.getBoundingClientRect().top;
        for (const cell of list.querySelectorAll(rows || '.cell')) {
          const r = cell.getBoundingClientRect();
          if (!r.height || r.bottom <= top + 1) continue;
          // A share of a post the top edge cuts. One that starts lower (under
          // a profile's or an article's header) keeps its distance instead.
          return at.push([scroll, cell, Math.max(0, top - r.top) / r.height, Math.max(0, r.top - top)]);
        }
      };
      for (const c of cols.values()) {
        if (modeOf(c.vid)) continue;
        note(c.scroll, c.list);
        if (c.detail) note(c.dscroll, c.dlist);
      }
      for (const rec of popouts.values()) if (!rec.w.closed) note(rec.scroll, rec.list);
      note(profScroll, profList);
      note(rdScroll, rdPage, '.rd-body > *');
      return () => {
        // Batch all layout reads before writing scrollTop to avoid N-column thrash.
        const deltas = [];
        for (const [scroll, cell, part, gap] of at) {
          if (!cell.isConnected) continue;
          const r = cell.getBoundingClientRect();
          deltas.push([scroll, r.top + part * r.height - gap - scroll.getBoundingClientRect().top]);
        }
        for (const [scroll, dy] of deltas) scroll.scrollTop += dy;
      };
    }

    // ---------- saved posts ----------
    // The newest posts of each column are saved on this Mac (lib/cache.js,
    // Settings ▸ General ▸ Saved posts), and the next start shows them at
    // once, marked as saved, until X Pro has loaded the column. They are
    // never in the store, so nothing counts, marks or alerts by them, and
    // nothing is done on them: X Pro has no such post to press yet.
    let keptPosts = opts.cache || null; // Sweeter.cache.open
    const SLOW = 20000; // ms after which a column that hasn't loaded says so
    // X Pro has answered for this source, if only to say it is empty.
    const answered = (s) => !!s && (s.sorted.length > 0 || !!s.refreshed);
    function savedFor(c, s) {
      if (!keptPosts || s.kind === 'placeholder' || answered(s)) return null;
      // A merged column numbers posts its own way: saved ones never mix in.
      if (c.merge && c.merge.srcs.every((k) => answered(store.get(k)))) return null;
      return keptPosts.cols[c.key] || null;
    }
    // Read from disk after the columns were drawn (main.js): they show now,
    // in every column X Pro hasn't loaded, unless they were erased meanwhile.
    let erased = false;
    function lateSaved(cache) {
      if (keptPosts || erased || !settings.savePosts) return;
      keptPosts = cache;
      // A save since the start left these columns out.
      keepDirty = true;
      remap(!Array.from(cols.values()).some((c) => c.detail));
      for (const c of cols.values()) renderColumn(c, false);
      if (booting && savedOn()) finishBoot(true);
    }
    const savedOn = () => !!keptPosts && Array.from(cols.values()).some((c) => c.saved);
    // The post an event is on, if it is a saved one.
    function savedCell(el) {
      const cell = el && el.closest ? el.closest('.col.saved .cell') : null;
      const c = cell && cols.get(cell.closest('.col').dataset.vid);
      return c && c.list.contains(cell) ? cell : null;
    }
    const notYet = () => toast('X Pro is still loading this column. Try again in a moment.', 'info');
    function savedAgo(at) {
      const m = Math.round((Date.now() - at) / 60000);
      return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago';
    }
    // What a column says at its end until X Pro has loaded it.
    function waitText(c, s, kept) {
      const err = s.lastError && s.lastError.status;
      const slow = Date.now() - c.madeAt > SLOW;
      const reload = '<br><button class="more" type="button" data-cmd="reload">Reload X Pro</button>';
      const what = err
        ? 'X refused X Pro’s request for this column (' + (err === 429 ? 'too many requests' : 'HTTP ' + err) + '). X Pro tries again by itself.' + (slow ? reload : '')
        : slow ? 'X Pro hasn’t loaded this column yet.' + reload : '';
      return kept ? 'You saw these posts last time. ' + (what || 'X Pro is loading new ones.') : what || 'Loading posts…';
    }
    // X Pro's posts are here: the saved ones go. Returns where they were read.
    function leaveSaved(c) {
      const place = { top: null, rows: [] };
      const first = firstNode(c);
      if (first) place.top = first.dataset.key;
      if (!modeOf(c.vid) && c.scroll.scrollTop > PIN_SLOP) {
        const y = c.scroll.getBoundingClientRect().top;
        for (const cell of c.list.querySelectorAll('.cell[data-id], .cell[data-note], .cell[data-person]')) {
          const r = cell.getBoundingClientRect();
          if (r.height && r.bottom > y + 1) place.rows.push([cellId(cell), r.top - y, cell.classList.contains('gt') ? tileKey(cell) : null]);
        }
      }
      startOver(c);
      return place;
    }
    // Back to the first of the posts that were on screen and are here again.
    // With none, time decides: they are older than every post here. (For You
    // isn't in time order: it starts at its top.)
    function toPlace(c, place) {
      for (const [id, gap, tile] of place.rows) {
        const cell = tile ? Array.from(c.list.children).find((t) => tileKey(t) === tile) : cellFor(c, id);
        if (!cell) continue;
        c.scroll.scrollTop += cell.getBoundingClientRect().top - c.scroll.getBoundingClientRect().top - gap;
        return;
      }
      if (follows(c)) c.scroll.scrollTop = c.scroll.scrollHeight;
    }
    // Another account's page, Saved posts turned off, or an emptied cache.
    function dropSaved(erase) {
      erased = true;
      if (erase && native && native.cacheClear) native.cacheClear();
      if (!keptPosts) return;
      keptPosts = null;
      for (const c of cols.values()) if (c.saved) renderColumn(c, false);
    }
    // Now and then, and when the window goes out of sight, for the next start.
    let keepDirty = false;
    let keptAt = 0;
    function keepPosts() {
      if (!keepDirty || !settings.savePosts || !native || !native.cacheSet) return;
      // Only posts known to be this account's.
      const me = xpro.viewerHandle();
      if (!me || !store.decks.synced() || store.decks.viewer() !== me) return;
      keepDirty = false;
      keptAt = Date.now();
      const out = [];
      const ids = {};
      const lists = {};
      for (const e of layout) {
        const c = cols.get(e.vid);
        const s = store.get(e.key);
        if (!c || !s || s.kind === 'placeholder' || removing.has(e.vid)) continue;
        const who = /^(?:user|likes|(?:verified)?followers|following):(\d+)$/.exec(e.key);
        const path = who && /^\/([A-Za-z0-9_]{1,15})(\/|$)/.exec((e.m && e.m.col && e.m.col.pathname) || '');
        if (path) ids[path[1].toLowerCase()] = who[1];
        if (s.listId && store.listName(s.listId)) lists[s.listId] = store.listName(s.listId);
        const old = c.saved && keptPosts ? keptPosts.cols[e.key] : null;
        // Without the column's Find, which the next start doesn't open.
        const blocks = old ? old.sorted : visibleBlocks(s, Object.assign(Object.create(c), { findPred: null, findNote: null, findTerms: null })).slice(0, Sweeter.cache.KEEP).map((x) => x.b);
        out.push({ key: e.key, kind: s.kind, title: columnTitle(e.key, s, e.m), at: old ? old.at : keptAt, blocks });
      }
      const text = Sweeter.cache.pack({ viewer: me, now: keptAt, ids, lists, cols: out });
      if (text) native.cacheSet(text);
    }
    const keepSoon = () => Date.now() - keptAt > 5000 && keepPosts();
    setInterval(() => {
      if (Date.now() - keptAt > 110000) keepPosts();
      if (keptPosts && Date.now() - bootStart > 60000 && !savedOn()) keptPosts = null;
    }, 30000);
    window.addEventListener('pagehide', keepSoon);
    // Settings and the command palette: every account's saved posts, and the
    // pictures and files WebKit keeps from X (SavedPosts, ViewController.swift).
    function emptyCache() {
      if (!native || !native.cacheEmpty) return false;
      dropSaved(false);
      keepDirty = false;
      keptAt = Date.now();
      native.cacheEmpty();
      return true;
    }

    // Everything drawn in the column goes: the next draw is its first.
    function startOver(c) {
      for (const node of c.nodes.values()) dropNode(node);
      c.nodes.clear();
      c.list.textContent = '';
      c.marker = null;
      c.markerSort = null;
      c.gridCut = null;
      c.notifiedSort = null;
      c.lastUnread = 0;
      c.full = true;
    }

    function renderColumn(c, dataChanged) {
      const own = store.get(c.key);
      if (!own) return;
      const kept = savedFor(c, own);
      const place = c.saved && !kept ? leaveSaved(c) : null;
      if (c.saved !== !!kept) {
        c.saved = !!kept;
        c.el.classList.toggle('saved', c.saved);
      }
      const s = kept || own;
      c.title.textContent = titleOf(c.vid);
      c.title.title = c.title.textContent;
      const kindWord = s.kind === 'list' ? 'List' : s.kind === 'search' ? 'Search' : s.kind === 'community' && s.key !== 'communities' ? 'Community' : /^folder:/.test(s.key) ? 'Folder' : '';
      c.sub.textContent = c.merge ? 'Merged' : kindWord + (c.view ? (kindWord ? ' view' : 'View') : '');
      const who = actingAs(c.vid);
      c.el.classList.toggle('delegated', !!who);
      if (who) c.sub.textContent = who === 'another account' ? 'as ' + who : 'as @' + who;
      if (kept) c.sub.textContent = 'Saved ' + savedAgo(kept.at);
      c.el.dataset.kind = s.kind;
      if (c.predFor !== s.kind) {
        buildPreds(c);
        paintFilterUI(c);
      }
      c.el.dataset.media = colSettings(c).media;
      const grid = !!(settings.colGrid || {})[c.vid] && s.kind !== 'notifications' && s.kind !== 'placeholder';
      c.el.classList.toggle('grid', grid);
      if (grid) {
        renderGrid(c, s, dataChanged && !kept, place);
        if (kept || !answered(own)) c.foot.innerHTML = waitText(c, own, kept);
        return;
      }
      if (c.wasGrid) {
        // Back from the grid: the list is drawn from nothing.
        c.wasGrid = false;
        c.list.textContent = '';
        c.nodes.clear();
        c.marker = null;
        c.full = true;
      }
      if (s.kind === 'placeholder') {
        c.list.textContent = '';
        c.nodes.clear();
        // X Pro itself sends messages to X Chat on x.com (its Messages column says so).
        const type = s.key.slice(2).split(':')[0];
        if (type === 'scheduled') return renderScheduled(c);
        const page = pageOf(s.key);
        const button = (cmd, label) => '<button class="more" type="button" data-cmd="' + cmd + '">' + label + '</button>';
        if (type === 'chat') c.foot.innerHTML = 'X Pro no longer shows messages. X moved them to X Chat.<br>' + button('xpage" data-path="/i/chat', 'Open X Chat');
        else
          c.foot.innerHTML = (type === 'other' ? 'Sweeter can’t show this kind of X Pro column yet.' : 'Sweeter can’t show X’s ' + h(s.title) + ' in a column yet.') + ' It stays in your X Pro deck.<br>' +
            (page ? button('xpage" data-path="' + h(page), native && native.act ? 'Open in a window' : 'Open on x.com') + ' ' : '') + button('xpro', 'Show X Pro');
        c.rendered = true;
        return;
      }
      const vis = visibleBlocks(s, c);

      const st = c.scroll.scrollTop;
      if (!follows(c)) c.pinned = false;
      // Pinned: the column follows the newest post, a constant stream.
      // Pause on hover: a pinned column keeps still under the pointer (up to
      // three minutes); new posts wait above and the pill counts them.
      const paused = !!(c.hover && settings.pauseOnHover && c.pinned && Date.now() - c.hoverAt < 180000);
      c.paused = paused;
      // Collapsed or hidden: nothing is on screen to scroll or pin, so the
      // posts are drawn and the scroll state is left as it is.
      const frozen = !!modeOf(c.vid);
      const away = !!place && place.rows.length > 0;
      const pinned = !frozen && !paused && !away && follows(c) && (c.pinned || (settings.pinToTop && st <= PIN_SLOP));
      const anchor = pinned || frozen ? null : firstVisible(c);
      const delta = anchor ? anchor.offsetTop - st : 0;

      if (dataChanged || c.markerSort == null) c.markerSort = s.readSort;
      if (dataChanged && !kept) notifyNew(c, s);
      if (c.marker) c.marker.remove();
      // Long columns draw a window: the newest blocks (WIN, more as the
      // reader scrolls down, onScroll), always covering the read marker, the
      // selection and the post on screen, so nothing near the reader is ever
      // dropped. Unread counts and alerts use the whole list (visSorts).
      let limit = c.findPred ? Infinity : c.limit || WIN;
      if (limit < vis.length) {
        const at = (pred) => {
          for (let k = 0; k < vis.length; k++) if (pred(vis[k].b)) return k;
          return -1;
        };
        if (c.markerSort) limit = Math.max(limit, at((b) => compareSort(b.sortIndex, c.markerSort) <= 0) + 50);
        if (c.selId) limit = Math.max(limit, at((b) => blockHas(b, c.selId)) + 50);
        if (anchor && anchor.dataset.key) limit = Math.max(limit, at((b) => b.key === anchor.dataset.key) + 100);
        if (away) limit = Math.max(limit, at((b) => place.rows.some(([id]) => blockHas(b, id))) + 100);
      }
      const drawn = limit < vis.length ? vis.slice(0, limit) : vis;
      c.drawnCount = drawn.length;
      c.visCount = vis.length;
      // The post that was on top before this refresh; new posts land above it.
      const prevFirst = pinned && dataChanged && c.rendered ? firstNode(c) : null;

      const ctx = { settings: colSettings(c), now: Date.now(), viewer, expanded, originals };
      const wanted = new Set();
      let prev = null;
      let boundary = null;
      const restoreRows = [];
      const freshList = c.list.childNodes.length === 0;
      const frag = freshList ? document.createDocumentFragment() : null;
      c.visSorts = sortsOf(vis);
      for (const { b, posts } of drawn) {
        wanted.add(b.key);
        let node = c.nodes.get(b.key);
        if (!node || c.full || node.__b !== b || (posts && node.__n !== posts.length)) {
          const fresh = build(b, posts, ctx);
          if (node) {
            const at = rowsAt(node);
            dropNode(node);
            node.replaceWith(fresh);
            if (at.size) restoreRows.push([fresh, at]);
          }
          node = fresh;
          c.nodes.set(b.key, node);
        }
        if (frag) frag.appendChild(node);
        else {
          const next = prev ? prev.nextSibling : c.list.firstChild;
          if (next !== node) c.list.insertBefore(node, next);
        }
        prev = node;
        markSeen(node, b, c);
        if (seenIO && settings.dedupe !== 'off' && !node.__seenObs && b.kind !== 'notification') {
          node.__seenObs = true;
          seenIO.observe(node);
        }
        if (!boundary && c.markerSort && compareSort(b.sortIndex, c.markerSort) <= 0) boundary = node;
      }
      if (frag) c.list.appendChild(frag);
      for (const [k, node] of c.nodes) {
        if (!wanted.has(k)) {
          dropNode(node);
          node.remove();
          c.nodes.delete(k);
        }
      }
      if (restoreRows.length) for (const [el, at] of restoreRows) rowsTo(el, at);
      if (!frozen) fitFolds(c.list);
      c.full = false;

      if (!pinned && boundary && boundary !== c.list.firstChild) {
        if (!c.marker) {
          const mk = document.createElement('div');
          // .fresh draws it in once; a redraw that moves it doesn’t replay.
          mk.className = 'marker fresh';
          mk.setAttribute('role', 'separator');
          mk.innerHTML = '<span>You were here</span>';
          setTimeout(() => mk.classList.remove('fresh'), 1800);
          c.marker = mk;
        }
        // Each redraw takes the marker out and puts it back, which would
        // restart its animation: only its first placing draws it in.
        if (c.marker.__placed) c.marker.classList.remove('fresh');
        c.list.insertBefore(c.marker, boundary);
        c.marker.__placed = true;
      }

      if (pinned) {
        c.pinned = true;
        c.scroll.scrollTop = 0;
        // (X Pro's posts come in over the saved ones the same way.)
        const was = prevFirst || (place && c.nodes.get(place.top));
        if (was && was.isConnected && was.offsetTop > 0) {
          for (let n = c.list.firstChild; n && n !== was; n = n.nextSibling) n.classList.add('enter');
          slideIn(c, was.offsetTop);
        }
      } else if (anchor && anchor.isConnected) {
        c.scroll.scrollTop = anchor.offsetTop - delta;
        c.progTop = c.scroll.scrollTop;
      } else if (away) toPlace(c, place);
      if (!frozen) c.pager.drawn(c.scroll.scrollTop - st);
      c.el.classList.toggle('pinned', !!c.pinned);
      c.el.classList.toggle('paused', paused && c.scroll.scrollTop > PIN_SLOP);
      c.rendered = true;

      const below = c.merge && mergeBelow.get(c.merge.id);
      const clearedAt = (settings.colCleared || {})[c.vid];
      const belowText = () => {
        const bs = store.get(below.by);
        return below.n + (below.n === 1 ? ' older post waits' : ' older posts wait') + ' until “' + (bs ? columnTitle(below.by, bs) : 'a column') + '” loads that far back. Scroll down to load more.';
      };
      if (kept && vis.length) c.foot.innerHTML = waitText(c, own, kept);
      else if (vis.length && !clearedAt) c.foot.textContent = c.pager.busy() ? OLDER : below ? belowText() : store.full(c.key) ? 'Sweeter keeps the newest ' + s.sorted.length + ' posts of a column.' : '';
      else if (clearedAt) c.foot.innerHTML = (vis.length ? '' : 'Cleared. New posts show up here as they arrive.<br>') + '<button class="more" type="button" data-cmd="uncleared">Show Cleared Posts</button>';
      else if (s.sorted.length && c.findPred) c.foot.innerHTML = 'No loaded post has “' + h(c.find.trim()) + '”. Find searches only what this column has loaded.<br><button class="more" type="button" data-cmd="find-close">Clear Find</button>';
      else if (s.sorted.length && (c.pred || c.notePred)) c.foot.innerHTML = 'Nothing loaded matches “' + h(activeLabel(c)) + '”.<br><button class="more" type="button" data-cmd="flt-clear">Show everything</button>';
      else if (s.sorted.length) c.foot.innerHTML = 'Your mute filters hide every post here.<br><button class="more" type="button" data-cmd="edit-mutes">Edit mute filters</button>';
      else if (!answered(own)) c.foot.innerHTML = waitText(c, own, null);
      else c.foot.innerHTML = 'No posts here yet. X Pro checks for new ones every 30 seconds.<br><button class="more" type="button" data-cmd="reload">Reload X Pro</button>';
      reselect(c);
      watchTickers(c.el);
      fillActs(c.list.querySelector('.cell[data-id]:hover'));
      checkRead(c);
      updatePill(c);
      observeVideos(c.list);
      if (c.findPred) {
        c.fnum.hidden = false;
        c.fnum.textContent = String(c.list.querySelectorAll('.cell[data-id], .cell[data-note], .cell[data-person]').length);
        highlightFinds();
      }
    }

    // Media grid: every photo, video and GIF the column shows, as tiles.
    // A tile is the post’s cell (so j, k, o and the viewer work as usual).
    const tileKey = (t) => {
      const g = t.querySelector('[data-i]');
      return t.dataset.id + ':' + (g ? g.dataset.i : '');
    };
    // place: where saved posts were read, when X Pro's take over (leaveSaved).
    function renderGrid(c, s, dataChanged, place) {
      // The grid draws everything: no list window to extend (onScroll then
      // asks X Pro for older posts as usual).
      c.drawnCount = c.visCount = 0;
      if (!c.wasGrid) {
        for (const node of c.nodes.values()) dropNode(node);
        c.nodes.clear();
        c.marker = null;
        c.wasGrid = true;
        c.gridCut = null;
      }
      if (dataChanged) notifyNew(c, s);
      const st = c.scroll.scrollTop;
      if (!follows(c)) c.pinned = false;
      const away = !!place && place.rows.length > 0;
      const pinned = !modeOf(c.vid) && !away && follows(c) && (c.pinned || (settings.pinToTop && st <= PIN_SLOP));
      // A reveal (the header's click, a new view, the grid's first draw)
      // starts at the top with every tile. A grid with no tiles on screen
      // has nothing to hold still (after Clear, or a filter that matches
      // nothing), so it shows what arrives.
      if (!c.list.querySelector('.cell.gt')) c.gridCut = null;
      const reveal = c.gridCut == null;
      // Not following: the first tile on screen stays put, as in the list
      // (the grid is drawn anew each time, new tiles first).
      let anchor = null;
      if (!pinned && !reveal) {
        for (const t of c.list.children) {
          if (t.offsetTop + t.offsetHeight > st) {
            anchor = { key: tileKey(t), delta: t.offsetTop - st };
            break;
          }
        }
      }
      // Not following: newer tiles wait. A wrapping grid can't hold still
      // while tiles are added before the others (each one moves the rest a
      // place sideways), so they stay out, the count shows them, and a
      // click on the column header (pinTop) brings them in. The cut is the
      // column's newest post when it was drawn, whatever Find and the
      // filters show, so only posts that arrive later wait.
      const blocks = visibleBlocks(s, c);
      if (pinned || c.gridCut == null) c.gridCut = s.sorted.length ? s.sorted[0].sortIndex : null;
      let html = '';
      let n = 0;
      c.visSorts = [];
      for (const { b, posts } of blocks) {
        if (b.kind === 'spell' || b.kind === 'found') continue;
        if (!pinned && c.gridCut != null && compareSort(b.sortIndex, c.gridCut) > 0) {
          c.visSorts.push(b.sortIndex);
          continue;
        }
        const ps = b.kind === 'post' ? [b.post] : b.kind === 'thread' ? posts || b.posts : [];
        for (const p of ps) {
          if (!p || p.unavailable) continue;
          const own = (p.media || []).map((m, i) => [p, m, i]);
          for (const [host, m, i] of own) {
            const vid = m.type !== 'photo';
            const attr = vid ? ' data-video="' + h(safeUrl(m.videoUrl || '')) + '" data-i="' + i + '"' : ' data-photo="' + h(sized(m.url, 'orig')) + '" data-i="' + i + '"';
            html += '<div class="cell gt" data-id="' + h(host.id) + '" data-sort="' + h(b.sortIndex) + '" data-url="' + h(safeUrl(host.url)) + '" title="' + h(gridTitle(host)) + '">' +
              '<div class="gph' + (vid ? ' gv' : '') + '"' + attr + '><img src="' + h(sized(m.url, 'small')) + '" alt="' + h(m.alt || '') + '" loading="lazy" decoding="async">' + (vid ? icon('play') : '') + '</div></div>';
            n++;
          }
        }
        c.visSorts.push(b.sortIndex);
      }
      c.list.innerHTML = html;
      c.foot.textContent = n ? '' : 'No media here yet.';
      const at = anchor && Array.from(c.list.children).find((t) => tileKey(t) === anchor.key);
      if (pinned) {
        c.pinned = true;
        c.scroll.scrollTop = 0;
      } else if (at) c.scroll.scrollTop = at.offsetTop - anchor.delta;
      else if (away) toPlace(c, place);
      else c.scroll.scrollTop = st;
      if (!modeOf(c.vid)) c.pager.drawn(c.scroll.scrollTop - st);
      c.el.classList.toggle('pinned', !!c.pinned);
      c.rendered = true;
      reselect(c);
      watchTickers(c.el);
      updatePill(c);
    }

    function firstNode(c) {
      for (const n of c.list.children) if (n !== c.marker) return n;
      return null;
    }

    // New posts push the old ones down: the list starts shifted up by the
    // height of what arrived and glides back to rest. Transform only, so the
    // scroll position and every measurement stay untouched.
    function slideIn(c, height) {
      if (reduceMotion.matches) return;
      const list = c.list;
      const dist = Math.min(height, c.scroll.clientHeight);
      const dur = Math.round(Math.min(700, 300 + dist * 0.6));
      clearTimeout(c.slideTimer);
      list.style.willChange = 'transform';
      list.style.transition = 'none';
      list.style.transform = 'translateY(' + -dist + 'px)';
      void list.offsetHeight; // commit the start position before animating
      list.style.transition = 'transform ' + dur + 'ms cubic-bezier(.2,.85,.25,1)';
      list.style.transform = 'translateY(0)';
      c.el.dataset.slide = dist + '/' + dur;
      c.slideTimer = setTimeout(() => {
        list.style.transition = '';
        list.style.transform = '';
        list.style.willChange = '';
        // Moving a node later would replay its fade; drop the class once it has run.
        for (const n of list.querySelectorAll('.enter')) n.classList.remove('enter');
      }, dur + 60);
    }

    function unreadCount(c) {
      const s = store.get(c.key);
      if (!s || !s.readSort) return 0;
      let n = 0;
      for (const si of c.visSorts) {
        if (compareSort(si, s.readSort) > 0) n++;
        else break;
      }
      return n;
    }

    // Native app: with two accounts, the other one's picture stands under
    // this one's, with its unread notifications; a click brings it forward.
    let accounts = [];
    function showAccounts(list) {
      accounts = Array.isArray(list) ? list : [];
      const o = accounts.find((a) => !a.me);
      otherEl.hidden = !o;
      if (o) {
        const n = Number(o.notes) || 0;
        otherEl.dataset.id = o.id;
        otherEl.style.backgroundImage = o.avatar ? 'url("' + safeUrl(o.avatar.replace(/_(normal|bigger|mini|x96)\./, '_200x200.')) + '")' : '';
        otherEl.innerHTML = (o.avatar ? '' : h(o.name.replace('@', '').slice(0, 1).toUpperCase())) + (n ? '<span class="num">' + (n > 99 ? '99+' : n) + '</span>' : '');
        otherEl.title = 'Switch to ' + o.name + ' (⌃⌘A)';
        otherEl.setAttribute('aria-label', 'Switch to ' + o.name + (n ? ', ' + n + ' unread notification' + (n === 1 ? '' : 's') : ''));
      }
      pushSidebarSoon();
    }

    // Native AppKit sidebar state push (rAF-coalesced, diffed by JSON).
    let sidebarRaf = 0;
    let lastSidebarJson = '';
    function pushSidebarSoon() {
      if (!native || !native.sidebar || sidebarRaf) return;
      sidebarRaf = requestAnimationFrame(() => {
        sidebarRaf = 0;
        pushSidebar();
      });
    }
    function pushSidebar() {
      if (!native || !native.sidebar) return;
      const look = typeof macLook === 'function' ? macLook() : null;
      const o = accounts.find((a) => !a.me);
      const { act } = decksNow();
      const shownCols = shown().map((x) => cols.get(x.vid)).filter(Boolean);
      const wide = !!viewIO && shownCols.some((c) => c.inView === false);
      const inViewSet = new Set(wide ? shownCols.filter((c) => c.inView).map((c) => c.vid) : []);
      let n = 0;
      const tabs = [];
      for (const e of layout) {
        if (removing.has(e.vid) || !inGroup(e.vid)) continue;
        const s = store.get(e.key);
        if (!s) continue;
        const c = cols.get(e.vid);
        const hid = modeOf(e.vid) === 'hidden';
        const i = hid ? -1 : n++;
        const label = titleOf(e.vid) + (hid ? ' (hidden: click to show)' : i < 9 ? ' (' + (i + 1) + ')' : '');
        const tint = TINTS.find((t) => t[0] === (settings.colTints || {})[e.vid]);
        const movable = !!(c && !c.view && !c.merge && actingAs(c.vid) === null && removable(mapOf(c)));
        tabs.push({
          vid: e.vid,
          icon: (settings.colIcons || {})[e.vid] || kindIcon(s),
          title: label,
          active: e.vid === focusVid,
          inView: inViewSet.has(e.vid),
          hidden: hid,
          isView: !!e.view,
          isMerge: !!e.merge,
          unread: c ? unreadCount(c) : 0,
          tint: tint ? tint[3] : null,
          movable,
        });
      }
      const v = settings.updateLatest;
      const payload = {
        accent: (look && look.solid) || '#4590E6',
        onAccent: (look && look.onAccent) || '#FFFFFF',
        me: viewer && viewer.handle
          ? {
              handle: viewer.handle,
              avatar: viewer.avatar ? safeUrl(viewer.avatar.replace(/_(normal|bigger|mini|x96)\./, '_200x200.')) : '',
              title: 'Your profile (@' + viewer.handle + ')',
            }
          : null,
        other: o
          ? {
              id: String(o.id || ''),
              name: String(o.name || ''),
              avatar: o.avatar ? safeUrl(o.avatar.replace(/_(normal|bigger|mini|x96)\./, '_200x200.')) : '',
              notes: Number(o.notes) || 0,
              title: 'Switch to ' + o.name + ' (⌃⌘A)',
            }
          : null,
        deck: act
          ? {
              icon: act.icon || '★',
              title: 'Deck: ' + (act.title || 'Untitled') + ' (click for decks)',
            }
          : null,
        tabs,
        updateVersion: v && version && isNewer(v, version) ? v : null,
      };
      const json = JSON.stringify(payload);
      if (json === lastSidebarJson) return;
      lastSidebarJson = json;
      native.sidebar(payload);
    }

    // Native app: what the menus need (theme checkmark, column names, context validation).
    let lastStateJson = '';
    function reportState() {
      if (!native || !native.state) return;
      const fc = focusCol();
      const on = fc ? filterIds(fc) : [];
      const sp = selectedPost();
      const p = sp ? findPost(sp.id) : null;
      const qlPost = lb ? lb.post : p;
      const hasQuickLook = quickLookMedia(qlPost).length > 0;
      const payload = {
        // Who is signed in: with two accounts, the menus and windows say so.
        handle: xpro.viewerHandle() ? (viewer && viewer.handle) || xpro.viewerHandle() : '',
        avatar: (viewer && viewer.handle && viewer.avatar) || '',
        skin: settings.skin,
        theme: settings.theme,
        accent: settings.accent,
        filters: (fc ? filterList(fc) : XF.all(custom)).map((f) => ({ title: f.name, on: on.includes(f.id) })),
        filtersEnabled: !!fc,
        fontSize: settings.fontSize,
        fit: settings.fit,
        snap: !!settings.snap,
        groups: [{ title: 'All Columns', active: !activeGroup() }].concat(deckGroups().map((g) => ({ title: g.name, active: !!activeGroup() && activeGroup().id === g.id }))),
        decks: store.decks.decks().map((d) => ({ title: (d.icon ? d.icon + '  ' : '') + (d.title || 'Untitled'), active: !!store.decks.activeDeck() && store.decks.activeDeck().id === d.id })),
        alertsMuted: !!settings.alertsMuted,
        columns: shown().map((e) => titleOf(e.vid)), // Go ▸ ⌘1 to ⌘9, in the order the keys count
        hasSelection: !!sp,
        hasQuickLook,
        finding: !!(fc && fc.el.classList.contains('finding')),
        composing: cmpHere(),
        webComposing: !cmpBack.hidden && !macCmp,
        composeTextFocused: cmpTextFocused(),
        colWidth: fc ? (settings.colWidths || {})[fc.vid] || 0 : 0,
      };
      const json = JSON.stringify(payload);
      if (json === lastStateJson) return;
      lastStateJson = json;
      native.state(payload);
    }

    // Native app: Dock badge and menu bar count, throttled.
    let countsTimer = 0;
    function reportCounts() {
      if (countsTimer) return;
      countsTimer = setTimeout(() => {
        countsTimer = 0;
        let notes = 0;
        let posts = 0;
        const perCol = [];
        for (const e of shown()) {
          const c = cols.get(e.vid);
          const s = c && store.get(c.key);
          if (!s) continue;
          const n = unreadCount(c);
          perCol.push({ title: titleOf(c.vid), n });
          if (c.view || c.merge) continue;
          if (s.kind === 'notifications') notes += n;
          else posts += n;
        }
        // Only a change goes to the Dock and the menu bar.
        const sig = JSON.stringify([notes, posts, perCol]);
        if (native && sig !== lastCounts) {
          lastCounts = sig;
          native.counts({ notifications: notes, posts, columns: perCol });
        }
      }, 800);
    }
    let lastCounts = '';

    // Native app: a system notification for each new notification-column
    // item (at most three per refresh; nothing on the first load).
    function notifyNew(c, s) {
      if (!native) return;
      const newest = s.sorted.length ? s.sorted[0].sortIndex : null;
      if (c.notifiedSort == null) {
        c.notifiedSort = newest;
        return;
      }
      const mode = alertOf(c);
      const since = c.notifiedSort;
      if (newest) c.notifiedSort = newest;
      if (mode === 'off' || settings.alertsMuted) return;
      // What this column shows (its filters and mutes apply), at most three.
      const fresh = visibleBlocks(s, c)
        .map((x) => x.b)
        .filter((b) => compareSort(b.sortIndex, since) > 0)
        .slice(0, 3);
      const base = { subtitle: titleOf(c.vid), thread: c.vid, sound: mode === 'sound' };
      const at = (b) => Object.assign({ key: b.key }, base);
      for (const b of fresh) {
        if (b.kind === 'notification') native.notify(Object.assign({ title: b.n.plain, body: b.n.target && !b.n.target.unavailable ? wordsOf(b.n.target).plain : '', url: b.n.target ? b.n.target.url : b.n.url }, at(b)));
        else if (b.kind === 'post') native.notify(Object.assign({ title: b.post.author.name + ' (@' + b.post.author.handle + ')', body: wordsOf(b.post).plain, url: b.post.url, post: true }, at(b)));
        else if (b.kind === 'thread' && b.posts[0]) native.notify(Object.assign({ title: b.posts[0].author.name + ' (@' + b.posts[0].author.handle + ')', body: wordsOf(b.posts[0]).plain, url: b.posts[0].url, post: true }, at(b)));
      }
      if (fresh.length) playSound('alert');
    }

    function updatePill(c) {
      reportCounts();
      const n = unreadCount(c);
      c.pill.hidden = n === 0;
      c.pill.textContent = n > 999 ? '1K+' : String(n);
      // A small bump when more unread posts arrive below the fold.
      if (n > (c.lastUnread || 0) && !reduceMotion.matches) {
        c.pill.classList.remove('bump');
        void c.pill.offsetWidth;
        c.pill.classList.add('bump');
      }
      c.lastUnread = n;
      c.el.dataset.unread = n > 999 ? '1K+' : n ? String(n) : '';
      const tab = tabsEl.querySelector('[data-vid="' + CSS.escape(c.vid) + '"]');
      if (tab) {
        const dot = tab.querySelector('.dot');
        if (dot) dot.hidden = n === 0;
      }
      pushSidebarSoon();
    }

    function checkRead(c) {
      // A filtered or searched view skips posts, so it never moves the
      // reading position: posts it hides are still unread afterward.
      if (!settings.visible || booting || c.saved || c.pred || c.notePred || c.findPred || modeOf(c.vid)) return;
      const node = firstVisible(c);
      if (node && node.dataset.sort && store.markRead(c.key, node.dataset.sort)) updatePill(c);
    }

    // ---------- seen in another column (cross-column dedupe) ----------
    // A post counts as seen in a column once it has been on screen there for
    // a second (not when a read line passes it: a column pinned to the top
    // passes everything it loads). A copy is dimmed only when another column
    // showed it clearly earlier, so two copies on screen together never dim
    // each other. Ids only, kept for this session.
    const seen = new Map(); // post id -> Map(source key -> first time on screen)
    const SEEN_GAP = 3000;
    const seenIO = 'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
          for (const en of entries) {
            const node = en.target;
            clearTimeout(node.__visT);
            // Mostly on screen: 60% of the post, or 240 px of a tall one.
            if (!en.isIntersecting || en.intersectionRect.height < Math.min(en.boundingClientRect.height * 0.6, 240)) continue;
            node.__visT = setTimeout(() => {
              const colEl = node.isConnected && node.closest('.col');
              const c = colEl && cols.get(colEl.dataset.vid);
              if (!c || !node.__b || !settings.visible || document.hidden || modeOf(c.vid)) return;
              noteOnScreen(node.__b, c);
              seenIO.unobserve(node);
            }, 1000);
          }
        }, { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] })
      : null;
    function noteOnScreen(b, c) {
      let added = false;
      for (const p of b.kind === 'post' ? [b.post] : b.kind === 'thread' ? b.posts : []) {
        if (!p) continue;
        let m = seen.get(p.id);
        if (!m) seen.set(p.id, (m = new Map()));
        if (!m.has(c.key)) {
          m.set(c.key, Date.now());
          added = true;
        }
      }
      while (seen.size > 5000) seen.delete(seen.keys().next().value);
      if (added) paintSeenSoon();
    }
    function seenElsewhere(p, c) {
      const m = p && seen.get(p.id);
      if (!m) return false;
      const mine = m.get(c.key);
      for (const [k, t] of m) if (k !== c.key && (mine == null || t < mine - SEEN_GAP)) return true;
      return false;
    }
    function markSeen(node, b, c) {
      const on = settings.dedupe === 'dim' && b.kind !== 'notification' && (b.kind === 'post' ? seenElsewhere(b.post, c) : b.kind === 'thread' && b.posts.every((p) => seenElsewhere(p, c)));
      node.classList.toggle('seen', on);
    }
    let seenTimer = 0;
    function paintSeenSoon() {
      if (seenTimer) return;
      seenTimer = setTimeout(() => {
        seenTimer = 0;
        for (const c of cols.values()) {
          if (settings.dedupe === 'hide') renderColumn(c, false);
          else for (const node of c.nodes.values()) if (node.__b) markSeen(node, node.__b, c);
        }
      }, 400);
    }

    function onScroll(c) {
      if (c.ticking) return;
      c.ticking = true;
      requestAnimationFrame(() => {
        c.ticking = false;
        // Scrolling away from the top unpins; scrolling back re-pins when the
        // “Pin timeline to top when at top” setting is on (Tweetbot’s default).
        const top = c.scroll.scrollTop <= PIN_SLOP;
        const was = c.pinned;
        const prog = c.paused && c.progTop != null && Math.abs(c.scroll.scrollTop - c.progTop) < 2;
        if (!prog) c.pinned = top && follows(c) && (c.pinned || settings.pinToTop);
        if (was !== c.pinned) c.el.classList.toggle('pinned', !!c.pinned);
        checkRead(c);
        // Back at the top: the window shrinks again at the next redraw
        // (only posts below the screen go, so nothing moves).
        if (top && c.limit) c.limit = 0;
        const sc = c.scroll;
        const nearEnd = sc.scrollTop + sc.clientHeight > sc.scrollHeight - 900;
        if (nearEnd && c.drawnCount < c.visCount) {
          c.limit = c.drawnCount + 100;
          renderColumn(c, false);
        } else c.pager.scrolled();
      });
    }

    // ---------- older posts ----------
    // X Pro loads the next page once its own column is scrolled to its end
    // (xpro.loadOlder). lib/pager.js says when: early enough that a reader
    // seldom waits, and one page for one scroll.
    const OLDER = 'Loading older posts…';
    const OLDER_REPLIES = 'Loading more replies…';
    const lastKey = (blocks) => (blocks && blocks.length ? blocks.length + ':' + blocks[blocks.length - 1].key : '');
    // “Loading…” at the end, unless something else is said there.
    function sayLoading(foot, text, on) {
      if (on && !foot.textContent) foot.textContent = text;
      else if (!on && foot.textContent === text) foot.textContent = '';
    }
    // The X Pro column whose next page a column needs. In a merged one, the
    // source whose oldest post is newest holds the rest back.
    function olderFrom(c) {
      if (!c.merge) return mapOf(c);
      let best = null;
      for (const k of c.merge.srcs.filter((x) => mappingFor(x) && !store.full(x))) {
        const s = store.get(k);
        let oldest = null;
        for (const b of s ? s.sorted : []) {
          const id = idOf(b);
          if (id && (!oldest || compareSort(id, oldest) < 0)) oldest = id;
        }
        if (oldest && (!best || compareSort(oldest, best.oldest) > 0)) best = { k, oldest };
      }
      return best ? mappingFor(best.k) : null;
    }
    const columnPager = (c) => Sweeter.pager.createPager({
      floor: 900,
      most: 4600,
      wait: 5000,
      box: () => c.scroll,
      id: () => c.key + (c.saved ? ' saved' : ''),
      // Every loaded post is drawn, and Sweeter would keep an older one.
      can: () => !c.saved && c.drawnCount >= c.visCount && !store.full(c.key),
      sure: () => true,
      // (Not the count: new posts come at the top.)
      mark: () => (c.merge ? c.merge.srcs : [c.key]).map((k) => lastKey((store.get(k) || { sorted: [] }).sorted.slice(-1))).join(' '),
      ask: () => xpro.loadOlder(olderFrom(c)),
      show: (on) => {
        if (!on) sayLoading(c.foot, OLDER, false);
        else if (!c.foot.querySelector('button')) c.foot.textContent = OLDER;
      },
    });
    const detailPager = (c) => Sweeter.pager.createPager({
      floor: 700,
      most: 2500,
      wait: 4000,
      box: () => c.dscroll,
      id: () => c.detail && c.detail.n + ':' + c.detail.id,
      can: () => {
        const data = c.detail && !c.detail.failed && store.detail(c.detail.id);
        return !!data && data.bottom !== '';
      },
      sure: () => !!store.detail(c.detail.id).bottom,
      mark: () => lastKey((store.detail(c.detail.id) || {}).blocks),
      ask: () => xpro.loadOlder(detailMap(c)),
      show: (on) => c.dfoot && sayLoading(c.dfoot, c.detail && c.detail.list ? OLDER : OLDER_REPLIES, on),
    });

    // A list the signed-in account made (ListByRestId names its owner).
    function listMine(id) {
      const owner = store.listOwner(id);
      const me = xpro.viewerHandle();
      return !!(owner && me && owner.toLowerCase() === me.toLowerCase());
    }
    // Columns X Pro keeps that Sweeter shows another way.
    const offStage = (key) => key === 'x:drafts' && settings.xDrafts !== false;

    // While an icon is dragged, and until its drop is done, the icons are
    // left alone: drawn again, they would drop the drag.
    let tabsHeld = false;
    let tabsLate = false;
    function heldTabs(on) {
      tabsHeld = on;
      if (on || !tabsLate) return;
      tabsLate = false;
      renderTabs();
    }

    // The icons of the columns on screen get a line beside them, when the
    // deck is wider than the window. (Half a column counts.)
    const viewIO = 'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
          for (const e of entries) {
            const c = cols.get(e.target.dataset.vid);
            if (c && c.el === e.target) c.inView = e.isIntersecting && e.intersectionRatio > 0.49;
          }
          markTabs();
        }, { root: colsEl, threshold: [0, 0.5] })
      : null;
    function markTabs() {
      const list = shown().map((x) => cols.get(x.vid)).filter(Boolean);
      const wide = !!viewIO && list.some((c) => c.inView === false);
      const seen = new Set(wide ? list.filter((c) => c.inView).map((c) => c.vid) : []);
      for (const t of tabsEl.querySelectorAll('.tab')) t.classList.toggle('inview', seen.has(t.dataset.vid));
      pushSidebarSoon();
    }

    function renderTabs() {
      if (tabsHeld) {
        tabsLate = true;
        return;
      }
      let n = 0;
      tabsEl.innerHTML = layout
        .filter((e) => !removing.has(e.vid) && inGroup(e.vid))
        .map((e) => {
          const s = store.get(e.key);
          if (!s) return '';
          const hid = modeOf(e.vid) === 'hidden';
          const i = hid ? -1 : n++;
          const label = titleOf(e.vid) + (hid ? ' (hidden: click to show)' : i < 9 ? ' (' + (i + 1) + ')' : '');
          const tint = TINTS.find((t) => t[0] === (settings.colTints || {})[e.vid]);
          return '<button class="tab' + (e.vid === focusVid ? ' on' : '') + (hid ? ' off' : '') + (e.view ? ' isview' : '') + (e.merge ? ' ismerge' : '') + '" type="button" data-cmd="col" data-vid="' + h(e.vid) + '" data-key="' + h(e.key) + '"' +
            (tint ? ' data-tint style="--cl:' + tint[2] + ';--cd:' + tint[3] + '"' : '') + ' title="' + h(label) + '" aria-label="' + h(label) + '">' +
            icon((settings.colIcons || {})[e.vid] || kindIcon(s)) + '<i class="dot" hidden></i></button>';
        })
        .join('');
      for (const c of cols.values()) updatePill(c);
      markTabs();
    }

    function remap(force) {
      // Another account's page: its columns never show this one's saved posts.
      const me = keptPosts && xpro.viewerHandle();
      if (me && me !== keptPosts.viewer) dropSaved(true);
      // While a conversation is open, X Pro’s column shows the stack, not the
      // timeline, so matching by post IDs would go wrong: keep the mapping.
      if (holds.size || (!force && Array.from(cols.values()).some((c) => c.detail))) return false;
      let next = xpro.order(store);
      noteCols(next);
      // While saved posts stand in, X Pro's half-drawn page takes no column
      // away: its own deck, or time, settles that.
      if (!force && next.length < mapping.length && !store.decks.synced() && Date.now() - bootStart < 15000 && savedOn() && deckKnown()) return false;
      // A new account's page can load posts, but it has no columns.
      if (isNew(next)) next = next.filter(isReal);
      for (const m of next) {
        m.vid = vidOf(m);
        // A column X Pro’s model names exists before its first posts do (a
        // conversation’s and a placeholder’s data come another way, or never).
        if (m.bound && !store.get(m.key)) {
          const d = declared(m.key);
          if (d) store.declare(d);
        }
      }
      // X Pro's Drafts column feeds the Drafts list (xDraftList) and stays
      // out of sight; Sweeter still acts in it (xpro.js, drafts).
      const onStage = next.filter((m) => !offStage(m.key));
      paintNoCols(onStage.length);
      for (const m of onStage) {
        const old = m.id && m.colId && m.colId !== m.id ? 'c:' + m.id : null;
        if (old && cols.has(old) && !cols.has(m.vid)) moveVid(old, m.vid);
      }
      const lay = buildLayout(onStage);
      const sig = lay.map((e) => e.vid + '=' + e.key).join('|');
      if (!force && sig === mapSig) {
        mapping = next;
        layout = lay;
        return false;
      }
      mapping = next;
      layout = lay;
      mapSig = sig;
      releaseDrop(true);

      let prev = null;
      const redraw = [];
      for (const e of layout) {
        let c = cols.get(e.vid);
        if (!c) {
          // Drawn now: its source may already hold posts and not change
          // again soon (X Pro serves a column it remounts from its cache).
          c = makeCol(e);
          cols.set(e.vid, c);
          if (viewIO) viewIO.observe(c.el);
          redraw.push(c);
        } else if (c.key !== e.key) {
          // The same X Pro column now shows another source (its route
          // changed in X Pro): start it over.
          if (c.detail) dropDetail(c);
          c.key = e.key;
          c.el.dataset.key = e.key;
          startOver(c);
          c.selId = null;
          c.saved = false;
          c.el.classList.remove('saved');
          c.madeAt = Date.now();
          c.slow = false;
          if ((settings.colCleared || {})[c.vid]) {
            const nc = Object.assign({}, settings.colCleared);
            delete nc[c.vid];
            settings.colCleared = nc;
            persist();
          }
          redraw.push(c);
        }
        const next2 = prev ? prev.nextSibling : colsEl.firstChild;
        if (next2 !== c.el) colsEl.insertBefore(c.el, next2);
        prev = c.el;
        applyWidth(c);
        applyLook(c);
      }
      for (const [k, c] of cols) {
        if (!layout.some((e) => e.vid === k)) {
          if (c.sb && c.sb.destroy) c.sb.destroy();
          dropDetail(c);
          for (const node of c.nodes.values()) dropNode(node);
          c.el.remove();
          if (viewIO) viewIO.unobserve(c.el);
          reportFit();
          cols.delete(k);
          redrawPopFor(k);
        }
      }
      for (const e of layout) {
        if (!e.merge) continue;
        const c = cols.get(e.vid);
        if (c) c.merge = e.merge;
        feedMerge(e.merge);
      }
      for (const c of redraw) renderColumn(c, false);
      if (!focusVid || !cols.has(focusVid)) setFocus(shown().length ? shown()[0].vid : null);
      renderTabs();
      reportState();
      paintMe();
      return true;
    }

    // ---------- no columns ----------
    // The deck is known and holds nothing Sweeter can show, or X Pro has
    // shown neither a deck nor a column for a while (an account new to X
    // Pro). Such an account sets up its first columns in X Pro itself, so
    // where X Pro has no place to add one, Sweeter offers only that.
    const NEW_WAIT = 12000; // ms before a page without a deck counts as new
    let noColsTimer = 0;
    let goneAt = bootStart; // since when X Pro has had no column at all; 0: it has one
    // One of X Pro's columns, not a stand-in for loaded posts (xpro.order).
    const isReal = (m) => !!(m.dom || m.bound);
    const isShown = (m) => isReal(m) && !offStage(m.key);
    // Any column on X Pro's page counts: Drafts, or one not matched yet.
    function noteCols(ms) {
      goneAt = ms.some(isReal) || xpro.domColumns().some((d) => !d.picker) ? 0 : goneAt || Date.now();
    }
    // A saved deck of another account says nothing about this one.
    function deckKnown() {
      const d = store.decks;
      if (!d.ready()) return false;
      const me = xpro.viewerHandle();
      return d.synced() || !me || !d.viewer() || d.viewer() === me;
    }
    // Every account looks new until X Pro has had time to draw its deck.
    // Without a deck, columns that go may only be redrawn: wait again.
    const hadTime = () => (deckKnown() ? Date.now() - bootStart > NEW_WAIT : !!goneAt && Date.now() - goneAt > NEW_WAIT && !!xpro.viewerHandle());
    const isNew = (ms) => !ms.some(isShown) && hadTime() && !xpro.canAdd();
    const onStageNow = () => mapping.filter((m) => !offStage(m.key)).length;
    function checkNoCols() {
      noteCols(mapping);
      // The stand-ins go once the account is known to be new.
      if (!mapping.every(isReal) && isNew(mapping) && remap(false)) return;
      paintNoCols(onStageNow());
    }
    function paintNoCols(n) {
      const none = !n && (hadTime() || (deckKnown() && xpro.canAdd()));
      nocolsEl.hidden = !none;
      clearTimeout(noColsTimer);
      if (goneAt ? booting && !none : n) return;
      // X Pro draws its deck after its data: what it offers may change.
      noColsTimer = setTimeout(checkNoCols, 1500);
      if (!none) return;
      const add = xpro.canAdd();
      if (nocolsEl.dataset.add === String(add)) return;
      nocolsEl.dataset.add = String(add);
      nocolsEl.querySelector('b').textContent = add ? 'No columns yet' : 'Set up your first columns';
      nocolsEl.querySelector('span').textContent = add ? 'Add one here, or set up this deck in X Pro.' : 'X Pro shows no columns for this account yet. An account new to X Pro sets them up there first. Sweeter comes back when they’re there.';
      nocolsEl.querySelector('[data-cmd="add-open"]').hidden = !add;
      nocolsEl.querySelector('[data-cmd="xpro-setup"]').classList.toggle('done', !add);
    }
    // X Pro has the screen until its first columns are there and stay as
    // they are for a moment (it may add several), with nothing open over them.
    function setUpInXPro() {
      const now = () => {
        const all = xpro.domColumns();
        return all.some((d) => d.picker) || xpro.dialogOpen() ? '' : all.map((d) => d.id || d.title).join('|');
      };
      const first = now();
      let last = '';
      let since = 0;
      xproHandoff(() => true, () => {
        const x = now();
        if (x !== last) {
          last = x;
          since = Date.now();
        }
        return !x || x === first || Date.now() - since < 2500;
      }, () => {
        if (remap(false)) for (const c of cols.values()) renderColumn(c, false);
        toast('Your columns are here' + (native ? '. ⌥⌘N adds more.' : '.'));
      });
    }

    // ---------- loading screen ----------
    // Columns stay hidden until every X Pro column has data (or 10 s pass),
    // then arrive one after another. The count leaves out the columns Sweeter
    // keeps out of sight (X Pro's Drafts column): “5 columns” and then 4 on
    // screen read as one gone missing.
    function checkBoot() {
      if (!booting) return;
      const total = xpro.domColumns().filter((d) => !d.picker).length - mapping.filter((m) => m.dom && offStage(m.key)).length;
      const loaded = mapping.filter((m) => m.dom && !offStage(m.key) && store.get(m.key) && (store.get(m.key).sorted.length || store.get(m.key).kind === 'placeholder')).length;
      const s = bootEl.querySelector('.boot-s');
      if (total) {
        s.textContent = loaded + ' of ' + total + (total === 1 ? ' column' : ' columns');
        const bar = bootEl.querySelector('.boot-bar');
        bar.classList.add('known');
        bar.style.setProperty('--p', Math.round(Math.min(1, loaded / total) * 100) + '%');
      }
      const waited = Date.now() - bootStart;
      // The deck can be known before X Pro draws its columns.
      if (!total) checkNoCols();
      // Stand-ins wait until the account is known to be new, or not.
      const most = !goneAt || !xpro.viewerHandle() ? 10000 : NEW_WAIT + 1500;
      if ((total && loaded >= total) || (mapping.length && waited > most) || (!nocolsEl.hidden && waited > 1500)) finishBoot();
    }

    // now: saved posts are there to show, so nothing needs to arrive.
    function finishBoot(now) {
      booting = false;
      setTimeout(checkNewAlerts, 1500);
      setTimeout(greet, 1200);
      setTimeout(autoCheckUpdates, 8000);
      colsEl.classList.remove('hold');
      if (now) {
        bootEl.remove();
        Sweeter.LOADER = null;
        return;
      }
      let i = 0;
      for (const el of colsEl.children) {
        if (el === nocolsEl) continue;
        el.style.setProperty('--d', i++ * 70 + 'ms');
        el.classList.add('arrive');
        // The arrival plays once: a column moved later must not replay it.
        el.addEventListener('animationend', function done(e) {
          if (e.target !== el || e.animationName !== 'sweeter-col') return;
          el.classList.remove('arrive');
          el.removeEventListener('animationend', done);
        });
      }
      bootEl.classList.add('done');
      setTimeout(() => {
        bootEl.remove();
        // Free the 112 KB base64 boot sprite string once the splash is gone.
        Sweeter.LOADER = null;
      }, 600);
      for (const c of cols.values()) checkRead(c);
    }

    // ---------- scheduling ----------

    const dirty = new Set();
    let frame = 0;
    // Hidden (the Mac app's window closed or covered, a background tab,
    // Sweeter toggled off): nothing is drawn, and the page's frames stop
    // anyway. Alerts and the Dock badge still follow the data through a
    // light pass without layout (dataTick); the first visible frame draws
    // what changed meanwhile.
    let macOccluded = false;
    const live = () => settings.visible && !document.hidden && !macOccluded;
    const dataDirty = new Set();
    let dataT = 0;
    function schedule(key) {
      if (key) {
        keepDirty = true;
        dirty.add(key);
        dataDirty.add(key);
      }
      if (!live()) {
        if (native && !dataT && dataDirty.size) dataT = setTimeout(dataTick, 250);
        return;
      }
      if (frame) return;
      frame = requestAnimationFrame(() => {
        // -1 while flushing: feedMerge emits re-enter schedule(), handled below.
        frame = -1;
        if (!live()) {
          frame = 0;
          return schedule(null);
        }
        remap(false);
        for (const e of layout) if (e.merge && e.merge.srcs.some((k) => dirty.has(k))) feedMerge(e.merge);
        for (const c of cols.values()) if (dirty.has(c.key)) renderColumn(c, true);

        dirty.clear();
        dataDirty.clear();
        frame = 0;
        checkBoot();
      });
    }
    function dataTick() {
      // -1 while running: feedMerge emits re-enter schedule(), handled below.
      dataT = -1;
      for (const e of layout) if (e.merge && e.merge.srcs.some((k) => dataDirty.has(k))) feedMerge(e.merge);
      for (const c of cols.values()) {
        if (!dataDirty.has(c.key)) continue;
        const s = store.get(c.key);
        if (!s || s.kind === 'placeholder') continue;
        notifyNew(c, s);
        c.visSorts = sortsOf(visibleBlocks(s, c));
      }
      dataDirty.clear();
      dataT = 0;
      reportCounts();
    }
    // Back on screen: draw what changed, refresh the clocks, look again.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        keepSoon();
        return pauseLoops();
      }
      if (!settings.visible) return;
      wake();
    });
    let wokeAt = 0;
    function wake() {
      wokeAt = Date.now();
      schedule(null);
      refreshStamps(true);
      paintStale();
      resumeLoops();
    }
    // Videos stop while nobody can see them (except active Picture-in-Picture),
    // and autoplaying loops resume where the half-visible rule allows.
    function pauseLoops() {
      for (const v of shadow.querySelectorAll('video')) if (!v.paused && (!pip || pip.v !== v)) v.pause();
    }
    function resumeLoops() {
      if (!io) return;
      for (const v of shadow.querySelectorAll('video[data-obs]')) {
        io.unobserve(v);
        io.observe(v);
      }
    }
    // X Pro's own muted previews under Sweeter: paused as they start (a
    // sound the reader started is never touched; Sweeter's own videos are
    // in its shadow root, and media events don't leave it).
    document.addEventListener(
      'play',
      (e) => {
        const v = e.target;
        if (v instanceof HTMLMediaElement && v.muted && settings.visible && !passthrough && !host.contains(v)) v.pause();
      },
      true,
    );

    // “Show original” or “Show translation” on a post, a quoted post, or a
    // thread in the reader: every copy on screen changes, in place, and the
    // columns keep the reader's place.
    function switchWords(btn) {
      const id = btn.dataset.tr;
      const whole = id === 'thread' && rd && rd.chain;
      const ids = whole ? rd.chain.filter((p) => p.tr).map((p) => p.id) : [id];
      const own = !ids.every((x) => originals.has(x));
      for (const x of ids) {
        if (own) originals.add(x);
        else originals.delete(x);
      }
      // Focused only from the keyboard: a click leaves the keys with the app.
      const focused = btn.getRootNode().activeElement === btn;
      const places = readingPlaces();
      const wanted = new Set(ids);
      const roots = [app, ...[...popouts.values()].filter((rec) => !rec.w.closed).map((rec) => rec.root)];
      for (const root of roots) {
        for (const el of root.querySelectorAll('.wds[data-w]')) {
          if (!wanted.has(el.dataset.w)) continue;
          const cell = el.closest('.cell[data-id]');
          const inQuote = !!el.closest('.quote');
          const host = cell && findPost(cell.dataset.id);
          const p = [host, host && host.quote, findPost(el.dataset.w), rd && rd.find && rd.find(el.dataset.w)].find((x) => x && x.id === el.dataset.w && x.tr);
          if (!p) continue;
          const had = focused && el.contains(btn);
          const ctx = { settings, originals, expanded, focal: !inQuote && !!cell && cell.classList.contains('focal') };
          const t = el.ownerDocument.createElement('template');
          t.innerHTML = inQuote ? R.quoteText(p, ctx) : R.text(p, ctx);
          const fresh = t.content.firstElementChild;
          if (!fresh) continue;
          el.replaceWith(fresh);
          if (fresh.parentElement) fitFolds(fresh.parentElement);
          if (had) fresh.querySelector('[data-act="tr"]').focus({ preventScroll: true });
        }
        // The post in a notification, and a photo grid's titles: words alone.
        for (const el of root.querySelectorAll('.snip[data-w], .cell.gt[data-id]')) {
          const pid = el.dataset.w || el.dataset.id;
          if (!wanted.has(pid)) continue;
          const row = el.closest('[data-key]');
          const target = row && row.__b && row.__b.n && row.__b.n.target;
          const p = target && target.id === pid ? target : findPost(pid);
          if (!p || !p.tr) continue;
          if (el.dataset.w) el.textContent = wordsOf(p).plain;
          else el.title = gridTitle(p);
        }
      }
      // Also when the switch was in a column's own window.
      if (rd && rd.chain && rd.chain.some((p) => wanted.has(p.id))) refreshReader();
      if (whole) {
        const again = rdPage.querySelector('[data-tr="thread"]');
        if (focused && again) again.focus({ preventScroll: true });
      }
      places();
      highlightFinds();
    }
    // The open reader again, in the words that show now: a thread's page is
    // made of its posts' words, an article embeds posts.
    function refreshReader() {
      if (!rd) return;
      if (rd.chain) rd.post = threadArticle(rd.chain).post;
      renderReader(false);
    }

    // A translation asked for under an opened post, by post: X Pro's own
    // button gets it, and its words are read from X Pro's page. Every later
    // copy of the post has it too.
    const trAsked = new Map();
    function withAsked(p) {
      const t = trAsked.get(p.id);
      if (!t || p.tr) return p;
      if (t.tr) p.tr = t.tr;
      p.trAsk = t.state;
      return p;
    }
    async function askTranslation(id) {
      const c = Array.from(cols.values()).find((x) => x.detail && !x.detail.list && x.detail.id === id);
      if (!c || (trAsked.get(id) || {}).state === 'wait') return;
      const d = c.detail;
      const set = (t) => {
        trAsked.set(id, t);
        if (trAsked.size > 300) trAsked.delete(trAsked.keys().next().value);
        eachPost((p) => p.id === id && withAsked(p));
        if (d.post) withAsked(d.post);
        for (const x of cols.values()) {
          if (x.detail && !x.detail.list) renderDetail(x, false);
          else if (t.tr && x.list.querySelector('.cell[data-id="' + CSS.escape(id) + '"]')) {
            x.full = true;
            renderColumn(x, false);
          }
        }
      };
      set({ state: 'wait' });
      await d.asked;
      const r = c.detail === d ? await xpro.translatePost(id, d.colMap || mapOf(c)) : { ok: false, reason: 'closed' };
      const tr = r.ok ? Sweeter.normalize.asked(r.pieces, r.from) : null;
      if (!tr && native) native.log('translation asked: ' + (r.reason || 'no words'));
      if (tr) postMutVer++;
      set(tr ? { state: '', tr } : { state: r.reason === 'closed' ? '' : 'failed' });
    }

    // For the app's log, once each: that a translation came, or that X sent
    // one in fields Sweeter doesn't read (their names only).
    const trSeen = new Set();
    function noteTranslation(p) {
      if (!p || p.unavailable) return;
      withAsked(p);
      const what = p.tr ? 'shown' : p.trOdd ? 'not read: ' + p.trOdd : '';
      if (what && !trSeen.has(what) && native && native.log) {
        trSeen.add(what);
        native.log('translation ' + what);
      }
      if (p.quote) noteTranslation(p.quote);
    }

    function rebuildAll() {
      postMutVer++;
      for (const c of cols.values()) {
        c.full = true;
        renderColumn(c, false);
        if (c.detail) renderDetail(c, false);
      }
      for (const rec of popouts.values()) {
        rec.full = true;
        drawPop(rec);
      }
      // Its list is compared by length alone, which a setting can leave as is.
      if (prof) {
        profList.dataset.sig = '';
        renderProfile();
      }
    }

    // A Space's card shows what X Pro learned about it (AudioSpaceById).
    R.useSpaces((id) => store.space(id));
    const hasSpace = (p, id) => !!p && ((p.card && p.card.kind === 'space' && p.card.id === id) || (!!p.quote && hasSpace(p.quote, id)));
    const showsSpace = (key, id) => {
      const s = store.get(key);
      return !!s && s.sorted.some((b) => (b.kind === 'post' ? [b.post] : b.kind === 'thread' ? b.posts : []).some((p) => hasSpace(p, id)));
    };

    store.subscribe((key) => {
      // A Space changed: redraw the columns and windows whose posts show it.
      if (key && key.startsWith('space:')) {
        const id = key.slice(6);
        for (const c of cols.values()) {
          if (c.detail) {
            const d = store.detail(c.detail.id);
            if (hasSpace(c.detail.post, id) || (d && d.blocks.some((b) => (b.kind === 'post' ? [b.post] : b.posts || []).some((p) => hasSpace(p, id))))) renderDetail(c, false);
          }
          if (!showsSpace(c.key, id)) continue;
          c.full = true;
          renderColumn(c, false);
        }
        // Same-length news (a listener count) must redraw the sheet too.
        if (prof) {
          profList.dataset.sig = '';
          renderProfile();
        }
        for (const rec of popouts.values()) {
          if (!showsSpace(rec.c.key, id)) continue;
          rec.full = true;
          drawPop(rec);
        }
        return;
      }
      // X's drafts changed: the Drafts list and the Mac window's menu.
      if (key === 'xdrafts') {
        renderDrafts();
        if (macCmp && compose) native.composeState(macState());
        return;
      }
      if (key === 'xscheduled') return renderScheduledCols();
      // A post the reader made: the app's log says whether its reply
      // showed in an open conversation, and if not, why (field names only).
      if (key === 'posted') {
        const lp = store.lastPosted();
        if (native && lp) native.log('posted: ' + (lp.shown ? 'reply shown' : 'not shown, ' + lp.why) + '; ' + lp.shape);
        return;
      }
      if (key && popouts.size) {
        // With the main window hidden its frames stop; merged columns are fed here then.
        if (document.hidden) for (const e of layout) if (e.merge && e.merge.srcs.includes(key)) feedMerge(e.merge);
        for (const rec of popouts.values()) if (rec.c.key === key) redrawPop(rec);
      }
      if (key && (key.startsWith('profile:') || key.startsWith('timeline:'))) {
        if (prof) renderProfile();
        return;
      }
      if (key && key.startsWith('detail:')) {
        for (const c of cols.values()) if (c.detail && 'detail:' + c.detail.id === key) renderDetail(c, false);
        if (prof && prof.list && 'detail:' + peopleId(prof) === key) renderProfile();
        readerDetail(key.slice(7));
        return;
      }
      // Posts X Pro looked up by id: the reader’s body or its embedded posts.
      if (key === 'posts') {
        if (rd && rd.state !== 'ready') readerDetail(rd.id);
        else if (rd && rd.post.article && (rd.post.article.body || []).some((b) => b.t === 'post')) renderReader(false);
        return;
      }
      if (key === 'decks') {
        // X Pro’s deck model changed: remap, then refresh titles and tabs.
        host.dataset.decks = store.decks.synced() ? 'sync' : store.decks.ready() ? 'saved' : 'none';
        paintDeck();
        reportState();
        for (const c of cols.values()) applyLook(c);
        schedule(null);
        requestAnimationFrame(() => {
          for (const c of cols.values()) if (store.get(c.key)) c.title.textContent = titleOf(c.vid);
          renderTabs();
        });
      } else if (key) schedule(key);
      else {
        for (const c of cols.values()) if (store.get(c.key)) c.title.textContent = titleOf(c.vid);
        renderTabs();
      }
    });

    // ---------- selection and focus ----------

    // A click's highlight slides from the old tab to the new one; the keys
    // (a click without e.detail is one) and Reduce Motion move it at once.
    // `change` picks the new tab, and may draw the tabs again.
    let tabMark = null;
    let slid = null;
    function endMark() {
      if (tabMark) tabMark.remove();
      tabMark = null;
      tabsEl.classList.remove('sliding');
    }
    function endSlide() {
      if (!slid) return;
      clearTimeout(slid.timer);
      slid.tab.classList.remove('slid');
      slid = null;
    }
    function slideTo(e, box, sel, change) {
      const old = box.querySelector(sel);
      const side = box === tabsEl;
      const a = old && e.detail && !reduceMotion.matches && (side && tabMark ? tabMark : old).getBoundingClientRect();
      change();
      const now = box.querySelector(sel);
      // A second click on the same tab leaves its slide to finish.
      if (!side && now !== old) endSlide();
      if (!a || !now) return;
      const b = now.getBoundingClientRect();
      if (!b.width || (a.left === b.left && a.top === b.top)) return;
      if (!side) {
        // Settings fills the tab; a profile's line keeps its width and sits
        // in the middle.
        const line = now.classList.contains('pf-tab');
        now.style.setProperty('--from', a.left - b.left + (line ? (a.width - b.width) / 2 : 0) + 'px');
        now.style.setProperty('--was', a.width + 'px');
        now.classList.add('slid');
        slid = { tab: now, timer: setTimeout(endSlide, 200) };
        return;
      }
      // The sidebar's tabs are drawn again at any time, so its highlight is
      // a piece of its own, under them.
      endMark();
      const m = (tabMark = document.createElement('i'));
      const at = app.getBoundingClientRect();
      m.className = 'tabmark';
      m.style.cssText = 'left:' + (b.left - at.left) + 'px;top:' + (b.top - at.top) + 'px;width:' + b.width + 'px;height:' + b.height + 'px;--from:' + (a.top - b.top) + 'px';
      tabsEl.before(m);
      tabsEl.classList.add('sliding');
      setTimeout(() => {
        if (tabMark === m) endMark();
      }, 180);
    }
    function setFocus(vid) {
      const changed = focusVid !== vid;
      // A slide still on its way goes to the tab before this one.
      if (changed) endMark();
      focusVid = vid;
      if (changed && native) setTimeout(reportState, 0);
      for (const c of cols.values()) c.el.classList.toggle('focus', c.vid === vid);
      for (const t of tabsEl.querySelectorAll('.tab')) t.classList.toggle('on', t.dataset.vid === vid);
      pushSidebarSoon();
    }

    function focusCol() {
      return cols.get(focusVid) || null;
    }

    const WIN = 200;
    // Does this block show the post (or notification) with this id?
    function blockHas(b, id) {
      if (!b || !id) return false;
      if (b.key === id || (b.post && b.post.id === id) || (b.n && b.n.id === id)) return true;
      // A person row's selection is '@' and the handle (selectCell).
      if (b.person && id === '@' + b.person.handle) return true;
      return !!(b.posts && b.posts.some((x) => x && x.id === id));
    }
    function postOfCell(cell) {
      const id = cell && cell.dataset ? cell.dataset.id : null;
      if (!id) return null;
      const b = cell.__b || (cell.parentElement && cell.parentElement.__b);
      if (b) {
        if (b.kind === 'post' && b.post && b.post.id === id) return b.post;
        if (b.kind === 'thread' && b.posts) {
          for (let i = 0; i < b.posts.length; i++) if (b.posts[i] && b.posts[i].id === id) return b.posts[i];
        }
      }
      return findPost(id);
    }
    // A post's action bar, built when the pointer or the selection reaches
    // it (hover mode draws an empty placeholder; render.js acts).
    function fillActs(cell) {
      if (!cell || !cell.dataset || !cell.dataset.id) return;
      const box = cell.querySelector('.acts[data-lazy]');
      if (!box || box.closest('.cell') !== cell) return;
      const p = postOfCell(cell);
      if (!p) return;
      const colEl = cell.closest('.col');
      const c = colEl && colEl.dataset.vid ? cols.get(colEl.dataset.vid) : null;
      const t = cell.ownerDocument.createElement('template');
      t.innerHTML = R.acts(p, { settings: c ? colSettings(c) : settings, now: Date.now(), viewer, expanded, originals });
      box.replaceWith(t.content.firstElementChild);
    }
    // ---------- a person's card ----------
    // The pointer resting on a name, a picture or an @mention shows who it
    // is, as X does, from what Sweeter already has. Someone it knows only by
    // handle gets the link's tooltip instead: never both, so the tooltips
    // leave a link to cardOver whenever a card may open on it. Follow is for a
    // post's own author: X Pro offers it in that post's menu.
    const WHO = 'a.avl, a.nm, a.hd, .tx a.m, .minis a, a.who, .rtop a';
    const cardEl = shadow.querySelector('.hc');
    let card = null; // { at, handle, post, key }
    let whoTimer = 0;
    function hideCard() {
      clearTimeout(whoTimer);
      if (!card) return;
      card = null;
      cardEl.hidden = true;
    }
    function drawCard() {
      const u = card && personOf(card.handle);
      if (!u) return hideCard();
      const me = viewer && viewer.handle && viewer.handle.toLowerCase() === u.handle.toLowerCase();
      const fans = u.followers != null ? u.followers : u.fans;
      const follows = u.followingCount != null ? u.followingCount : u.follows;
      const bio = u.bio || h(u.about || '');
      const pic = u.avatar ? safeUrl(String(u.avatar).replace(/_(normal|mini|x96)\./, '_bigger.')) : '';
      const btn = me || !card.post || u.blocking ? '' : u.requested ? '<span class="hc-rel">Requested</span>' : '<button type="button" class="pf-btn ' + (u.following ? 'on' : 'solid') + '" data-cmd="card-follow">' + (u.following ? '<span class="a">Following</span><span class="b">Unfollow</span>' : 'Follow') + '</button>';
      cardEl.innerHTML =
        '<div class="hc-top"><img class="av' + (u.square ? ' sq' : '') + '" src="' + h(pic) + '" alt="">' + btn + '</div>' +
        '<div class="hc-name"><span>' + h(u.name || u.handle) + '</span>' + R.badges(u, { settings }) + (u.protected ? icon('lock', 'lock') : '') + '</div>' +
        '<div class="hc-handle">@' + h(u.handle) + (u.followedBy ? '<span class="pf-fy">Follows you</span>' : '') + '</div>' +
        (u.label ? '<div class="hc-label">' + icon('info') + h(u.label) + '</div>' : '') +
        (bio ? '<div class="hc-bio tx">' + bio + '</div>' : '') +
        (fans != null || follows != null ? '<div class="hc-n">' + (follows != null ? '<span><b>' + fmtCount(follows) + '</b> Following</span>' : '') + (fans != null ? '<span><b>' + fmtCount(fans) + '</b> ' + (fans === 1 ? 'Follower' : 'Followers') + '</span>' : '') + '</div>' : '');
      cardEl.hidden = false;
      const r = card.at.getBoundingClientRect();
      const w = cardEl.offsetWidth;
      const hgt = cardEl.offsetHeight;
      const below = r.bottom + 6 + hgt < window.innerHeight - 8;
      cardEl.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
      cardEl.style.top = Math.max(8, below ? r.bottom + 6 : r.top - hgt - 6) + 'px';
    }
    // The person's link at an element, if this pointer may open a card there.
    const cardAt = (t, e) => ((!e.pointerType || e.pointerType === 'mouse') && !e.buttons && pop.hidden && t.closest ? t.closest(WHO) : null);
    function cardOver(e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const t = e.target;
      if (cardEl.contains(t)) return clearTimeout(whoTimer);
      const at = cardAt(t, e);
      if (card && at === card.at) return clearTimeout(whoTimer);
      clearTimeout(whoTimer);
      if (!at) {
        if (card) whoTimer = setTimeout(hideCard, 220);
        return;
      }
      whoTimer = setTimeout(() => {
        hideCard();
        const handle = at.dataset.user || handleOf(at.getAttribute('href'));
        if (!at.matches(':hover')) return;
        const u = pop.hidden && !lb && !nativeLbOpen && !savedCell(at) && handle && personOf(handle);
        // Only a name to say: the row says it already.
        if (!u || (u.fans == null && u.followers == null && !u.about && !u.bio)) return tooltips.show(at);
        const cell = at.closest('.cell[data-id]');
        const col = at.closest('.col');
        const p = cell && col && findPost(cell.dataset.id);
        card = { at, handle, post: p && !p.unavailable && p.author.handle.toLowerCase() === handle.toLowerCase() ? p : null, key: col ? col.dataset.vid : null };
        drawCard();
      }, 450);
    }
    async function cardFollow() {
      const k = card;
      if (!k || !k.post) return;
      const off = !!personOf(k.handle).following;
      hideCard();
      await runPostX(k.post, k.key, 'more', off ? /^Unfollow @/ : /^Follow @/, xRule(off ? 'Unfollow @x' : 'Follow @x'));
    }
    app.addEventListener('pointerover', cardOver, { passive: true });
    app.addEventListener('pointerleave', () => card && (whoTimer = setTimeout(hideCard, 220)), { passive: true });
    app.addEventListener('pointerdown', (e) => !cardEl.contains(e.target) && hideCard(), { passive: true, capture: true });
    app.addEventListener('scroll', (e) => !cardEl.contains(e.target) && hideCard(), { passive: true, capture: true });
    app.addEventListener('keydown', hideCard, { passive: true, capture: true });

    let lastOverRow = null;
    function overCell(cell, at) {
      fillActs(cell);
      // A smaller row (Photo and video size) may hold every photo: no arrow then.
      const row = at.closest('.media.row');
      if (row && row !== lastOverRow) {
        lastOverRow = row;
        markRow(row.querySelector('.mrow'));
      } else if (!row) lastOverRow = null;
    }
    app.addEventListener(
      'pointerover',
      (e) => {
        const cell = e.target.closest && e.target.closest('.cell[data-id]');
        if (cell) overCell(cell, e.target);
      },
      { passive: true },
    );

    function rootOf(c) {
      return c.detail && c.dlist ? c.dlist : c.list;
    }

    function cellsOf(c) {
      return Array.from(rootOf(c).querySelectorAll('.cell[data-id], .cell[data-note], .cell[data-person]'));
    }

    function selectCell(cell, scroll) {
      fillActs(cell);
      for (const s of shadow.querySelectorAll('.cell.sel')) s.classList.remove('sel');
      // One selection at a time. A column that loses it forgets it, or its
      // next redraw (every poll) would select the post again.
      for (const x of cols.values()) {
        x.selId = null;
        if (x.detail) x.detail.selId = null;
      }
      if (!cell) {
        if (native) setTimeout(reportState, 0);
        return;
      }
      cell.classList.add('sel');
      const col = cell.closest('.col');
      if (col) {
        const c = cols.get(col.dataset.vid);
        if (c.detail && cell.closest('.dpane')) c.detail.selId = cell.dataset.id;
        else c.selId = cellId(cell);
        setFocus(col.dataset.vid);
      }
      if (native) setTimeout(reportState, 0);
      if (scroll) cell.scrollIntoView({ block: 'nearest' });
    }

    // A row's name in its column: its post's or notification's id, or '@'
    // and the person's handle.
    const cellId = (cell) => cell.dataset.id || cell.dataset.note || (cell.dataset.person ? '@' + cell.dataset.person : null);
    const cellFor = (c, id) => c.list.querySelector(id[0] === '@' ? '.cell[data-person="' + CSS.escape(id.slice(1)) + '"]' : '.cell[data-id="' + CSS.escape(id) + '"], .cell[data-note="' + CSS.escape(id) + '"]');
    function reselect(c) {
      if (!c.selId) return;
      const cell = cellFor(c, c.selId);
      if (cell) {
        cell.classList.add('sel');
        fillActs(cell);
      }
    }

    function move(dir) {
      const c = focusCol();
      if (!c) return;
      let cells = cellsOf(c);
      if (!cells.length) return;
      const cur = rootOf(c).querySelector('.cell.sel');
      let i = cur ? cells.indexOf(cur) : -1;
      // At the end of the drawn window: draw more first.
      if (dir > 0 && !c.detail && i >= cells.length - 2 && c.drawnCount < c.visCount) {
        c.limit = c.drawnCount + 100;
        renderColumn(c, false);
        cells = cellsOf(c);
        i = cur ? cells.indexOf(cur) : -1;
      }
      if (i < 0 && c.detail) {
        selectCell(rootOf(c).querySelector('.cell.focal') || cells[0], true);
        return;
      }
      if (i < 0) {
        // Nothing selected yet: start at the first post on screen.
        const fv = firstVisible(c);
        const start = fv ? cells.findIndex((x) => fv === x || fv.contains(x)) : 0;
        selectCell(cells[Math.max(0, start)], true);
        return;
      }
      selectCell(cells[Math.max(0, Math.min(cells.length - 1, i + dir))], true);
    }

    function moveCol(dir) {
      const list = shown();
      if (!list.length) return;
      const i = list.findIndex((e) => e.vid === focusVid);
      const next = list[i < 0 ? 0 : (i + dir + list.length) % list.length];
      goCol(next.vid);
    }

    function page(dir) {
      const c = focusCol();
      if (!c) return;
      const sc = c.detail && c.dscroll ? c.dscroll : c.scroll;
      sc.scrollBy({ top: dir * (sc.clientHeight - 60) });
    }

    function toEdge(end) {
      const c = focusCol();
      if (!c) return;
      if (c.detail && c.dscroll) {
        c.dscroll.scrollTop = end ? c.dscroll.scrollHeight : 0;
        return;
      }
      if (end) {
        c.pinned = false;
        if (c.drawnCount < c.visCount) {
          c.limit = Infinity;
          renderColumn(c, false);
        }
        c.scroll.scrollTop = c.scroll.scrollHeight;
      } else pinTop(c);
    }

    // o: Tweetbot’s “Open Link/Media”. Media opens in the viewer.
    function openSelected() {
      const c = focusCol();
      const cell = c && rootOf(c).querySelector('.cell.sel');
      if (!cell) return;
      if (savedCell(cell)) return notYet();
      if (cell.dataset.person) return openProfile(cell.dataset.person, { key: c.key });
      const p = cell.dataset.id ? findPost(cell.dataset.id) : null;
      if (p && p.media.length) return openLightbox(p, 0);
      const a = cell.querySelector('.tx a.u, .card[href]');
      openUrl(a ? a.getAttribute('href') : cell.dataset.url);
    }

    // ---------- lightbox ----------

    let lb = null;
    const sized = (u, n) => {
      const x = safeUrl(u);
      return x === '#' ? x : x + (x.includes('?') ? '&' : '?') + 'name=' + n;
    };

    function quickLookMedia(post) {
      if (!post || post.unavailable) return [];
      const out = [];
      for (const m of post.media || []) {
        if (m.type === 'photo' && safeUrl(m.url) !== '#') out.push({ m, url: sized(m.url, 'orig') });
        else if ((m.type === 'video' || m.type === 'gif') && m.videoUrl && safeUrl(m.videoUrl) !== '#') out.push({ m, url: safeUrl(m.videoUrl) });
      }
      return out;
    }

    // ⌘Y (Mac app): the photos, videos, or GIFs of the post in the viewer, or
    // of the selected post, in Quick Look, as in Finder.
    function quickLook() {
      if (!native || !native.quickLook) return;
      let post = null;
      let first = null;
      if (lb) {
        post = lb.post;
        first = lb.items[lb.i];
      } else {
        const sp = selectedPost();
        post = sp ? findPost(sp.id) : null;
      }
      const items = quickLookMedia(post);
      if (!items.length) return toast('Select a post with media first.', 'info');
      const idx = first ? items.findIndex((x) => x.m === first) : 0;
      native.quickLook({ urls: items.map((x) => x.url), index: Math.max(0, idx) });
    }

    // index is the position in post.media (photos and videos together).
    // ---------- a live video ----------
    // X Pro can't play a live video: its client never asks X for a stream
    // and has no player for one (checked 2026-10-15), and Sweeter never
    // asks X itself. So the Mac app opens x.com's own player in a window of
    // its own, where p puts the video in Picture in Picture; if it can't,
    // the video opens on x.com, as before.
    function playBroadcast(a) {
      const page = a.getAttribute('href');
      native.act({ action: 'liveVideo', url: page }).then((r) => r || openUrl(page), () => openUrl(page));
    }

    // What X Pro has no page for (a chat, X's own settings), in a window of
    // the Mac app with x.com's page, signed in as this account; else in the
    // browser.
    function xPage(url) {
      if (!native || !native.act) return openUrl(url);
      native.act({ action: 'xPage', url }).then((r) => r || openUrl(url), () => openUrl(url));
    }

    // Someone tagged in a photo, or whose video it is. X Pro links only to
    // its list of them, whose links open nothing (seen 2026-12-23), so who
    // it doesn't name elsewhere opens as x.com's own page.
    function openTagged(handle) {
      if (xpro.linksTo(handle)) openProfile(handle);
      else xPage('https://x.com/' + handle);
    }

    // An image's description over the image itself, as X's ALT badge shows it.
    function showAlt(btn) {
      const tile = btn.closest('.m');
      const cell = btn.closest('.cell[data-id]');
      const post = cell && findPost(cell.dataset.id);
      const m = tile && post && post.media[Number(tile.dataset.i) || 0];
      if (!m || !m.alt) return;
      const box = document.createElement('div');
      box.className = 'altx';
      box.setAttribute('role', 'note');
      box.title = 'Click to close';
      box.textContent = m.alt;
      tile.appendChild(box);
    }

    // at: the second to start the video from (a time in the post's text).
    function openLightbox(post, index, at0) {
      const items = (post.media || []).filter((m) => m.type === 'photo' || (m.videoUrl && safeUrl(m.videoUrl) !== '#'));
      if (!items.length) return;
      closePop();
      for (const v of shadow.querySelectorAll('.m[data-auto] video')) v.pause();
      const at = items.indexOf((post.media || [])[index || 0]);
      const startIndex = at < 0 ? 0 : at;
      if (native && native.openLightbox) {
        const token = ++lbSeq;
        lbToken = token;
        nativeLbOpen = true;
        const said = wordsOf(post).plain;
        const text = said.length > 280 ? said.slice(0, 280) + '…' : said;
        native.openLightbox({
          token,
          items: items.map((m) => ({
            type: m.type,
            url: m.type === 'photo' ? sized(m.url, 'large') : safeUrl(m.videoUrl),
            origUrl: m.type === 'photo' ? sized(m.url, 'orig') : safeUrl(m.videoUrl),
            poster: m.type === 'photo' ? '' : sized(m.url, 'small'),
            alt: m.alt || '',
            hls: (m.hls && safeUrl(m.hls)) || '',
            w: m.w || 0,
            h: m.h || 0,
            // Who is in it, and whose video it is (render.js mediaNotes).
            tags: (m.tags || []).map((t) => ({ name: t.name, handle: t.handle })),
            from: m.from ? { name: m.from.name, handle: m.from.handle } : null,
          })),
          index: startIndex,
          at: at0 || 0,
          authorName: (post.author && post.author.name) || '',
          authorHandle: (post.author && post.author.handle) || '',
          text,
          postUrl: post.url || '',
        });
        return;
      }
      lb = { post, items, i: startIndex, at: at0 || 0 };
      lbEl.hidden = false;
      showLightbox();
      if (native) setTimeout(reportState, 0);
    }

    // Photos work like Preview: the whole image fits the window, a click
    // shows actual size at that spot, drag or scroll moves it, pinch or +/-
    // scales it, 0 fits it again. The layout uses the original’s size from
    // X’s data; the large copy shows at once and the original replaces it.
    const LB_PAD = { l: 64, r: 64, t: 44, b: 10 };
    function lbView() {
      const r = lbMedia.getBoundingClientRect();
      return { w: r.width, h: r.height, l: r.left, t: r.top };
    }
    function lbFit() {
      const v = lbView();
      return Math.min(1, (v.w - LB_PAD.l - LB_PAD.r) / lb.nw, (v.h - LB_PAD.t - LB_PAD.b) / lb.nh);
    }
    // Centered while it fits (inside the padding, then the whole view);
    // edge to edge once it is larger than the view.
    function lbPlace(size, view, a, b, pos) {
      const box = view - a - b;
      if (size <= box) return a + (box - size) / 2;
      if (size <= view) return (view - size) / 2;
      return Math.min(0, Math.max(view - size, pos));
    }
    function lbApply(animate) {
      const img = lbMedia.querySelector('.lb-img');
      if (!img || !lb || !lb.nw) return;
      const v = lbView();
      lb.x = lbPlace(lb.nw * lb.s, v.w, LB_PAD.l, LB_PAD.r, lb.x);
      lb.y = lbPlace(lb.nh * lb.s, v.h, LB_PAD.t, LB_PAD.b, lb.y);
      img.style.width = lb.nw + 'px';
      img.style.height = lb.nh + 'px';
      img.style.transition = animate && !reduceMotion.matches ? 'transform .24s cubic-bezier(.2,.85,.25,1)' : 'none';
      img.style.transform = 'translate(' + lb.x + 'px,' + lb.y + 'px) scale(' + lb.s + ')';
      const fit = lbFit();
      lbEl.classList.toggle('zoomable', fit < 0.999);
      lbEl.classList.toggle('zoomed', lb.s > fit + 0.001);
    }
    function lbFitNow(animate) {
      if (!lb || !lb.nw) return;
      lb.s = lbFit();
      lbApply(animate);
    }
    // Scale about a point on screen, which stays under the pointer.
    function lbZoomAt(s, px, py, animate) {
      if (!lb || !lb.nw) return;
      const v = lbView();
      const ns = Math.max(lbFit(), Math.min(4, s));
      const cx = px - v.l;
      const cy = py - v.t;
      lb.x = cx - (cx - lb.x) * (ns / lb.s);
      lb.y = cy - (cy - lb.y) * (ns / lb.s);
      lb.s = ns;
      lbApply(animate);
    }
    function lbZoomBy(f) {
      const v = lbView();
      lbZoomAt(lb.s * f, v.l + v.w / 2, v.t + v.h / 2, true);
    }
    function lbToggle(e) {
      if (!lb || !lb.nw) return;
      const fit = lbFit();
      if (lb.s > fit + 0.001) lbFitNow(true);
      else if (fit < 0.999) lbZoomAt(1, e.clientX, e.clientY, true);
    }

    lbMedia.addEventListener('pointerdown', (e) => {
      if (!lb || !e.target.classList.contains('lb-img') || !lbEl.classList.contains('zoomed')) return;
      e.preventDefault();
      e.target.setPointerCapture(e.pointerId);
      lb.drag = { x: e.clientX, y: e.clientY, ox: lb.x, oy: lb.y, moved: false };
      lbEl.classList.add('dragging');
    });
    lbMedia.addEventListener('pointermove', (e) => {
      const d = lb && lb.drag;
      if (!d) return;
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true;
      lb.x = d.ox + e.clientX - d.x;
      lb.y = d.oy + e.clientY - d.y;
      lbApply(false);
    });
    const lbDragEnd = () => {
      if (!lb || !lb.drag) return;
      lb.dragged = lb.drag.moved;
      lb.drag = null;
      lbEl.classList.remove('dragging');
    };
    lbMedia.addEventListener('pointerup', lbDragEnd);
    lbMedia.addEventListener('pointercancel', lbDragEnd);
    // Trackpad: two fingers move a zoomed photo; a pinch (⌃-wheel) scales.
    lbMedia.addEventListener('wheel', (e) => {
      if (!lb || !lb.nw || !lbMedia.querySelector('.lb-img')) return;
      if (e.ctrlKey) {
        e.preventDefault();
        lbZoomAt(lb.s * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY, false);
      } else if (lbEl.classList.contains('zoomed')) {
        e.preventDefault();
        lb.x -= e.deltaX;
        lb.y -= e.deltaY;
        lbApply(false);
      }
    }, { passive: false });
    // Safari reports a trackpad pinch as gesture events.
    lbMedia.addEventListener('gesturestart', (e) => {
      if (!lb || !lb.nw) return;
      e.preventDefault();
      lb.g = lb.s;
    });
    lbMedia.addEventListener('gesturechange', (e) => {
      if (!lb || !lb.nw || lb.g == null) return;
      e.preventDefault();
      lbZoomAt(lb.g * e.scale, e.clientX, e.clientY, false);
    });
    lbMedia.addEventListener('gestureend', (e) => {
      if (lb) lb.g = null;
      e.preventDefault();
    });
    window.addEventListener('resize', () => {
      if (!lb || !lb.nw) return;
      if (lbEl.classList.contains('zoomed')) lbApply(false);
      else lbFitNow(false);
    });

    function showLightbox() {
      const m = lb.items[lb.i];
      lbEl.classList.remove('zoomed', 'zoomable', 'dragging');
      lb.s = 1;
      lb.x = 0;
      lb.y = 0;
      lb.nw = m.w || 0;
      lb.nh = m.h || 0;
      lbMedia.classList.toggle('video', m.type !== 'photo');
      if (m.type === 'photo') {
        lbMedia.innerHTML = '<img class="lb-img" src="' + h(sized(m.url, 'large')) + '" alt="' + h(m.alt) + '" draggable="false">';
        const img = lbMedia.firstChild;
        // No size in X’s data: measure the copy once it arrives.
        if (!lb.nw) {
          img.addEventListener('load', () => {
            if (!lb || lb.items[lb.i] !== m) return;
            lb.nw = img.naturalWidth;
            lb.nh = img.naturalHeight;
            lbFitNow(false);
          }, { once: true });
        }
        const full = new Image();
        full.onload = () => {
          if (lb && lb.items[lb.i] === m && img.isConnected) img.src = full.src;
        };
        full.src = sized(m.url, 'orig');
      } else {
        const gif = m.type === 'gif';
        lbMedia.innerHTML = '<video src="' + h(safeUrl(m.videoUrl)) + '" poster="' + h(sized(m.url, 'small')) + '" playsinline autoplay' + (gif ? ' loop muted' : ' controls') + '></video>';
      }
      shadow.querySelector('.lb-pip').hidden = true;
      if (m.type === 'video') {
        const v = lbMedia.querySelector('video');
        const at = lb.at;
        if (at) v.addEventListener('loadedmetadata', () => (v.currentTime = at), { once: true });
        lbWatch(v);
      }
      lb.at = 0; // only the video it was opened for
      const many = lb.items.length > 1;
      shadow.querySelector('.lb-count').textContent = many ? lb.i + 1 + ' of ' + lb.items.length : '';
      shadow.querySelector('.lb-prev').hidden = !many;
      shadow.querySelector('.lb-next').hidden = !many;
      shadow.querySelector('.lb-orig').href = m.type === 'photo' ? sized(m.url, 'orig') : safeUrl(m.videoUrl);
      const p = lb.post;
      const said = wordsOf(p).plain;
      const text = said.length > 280 ? said.slice(0, 280) + '…' : said;
      shadow.querySelector('.lb-cap').innerHTML =
        '<b>' + h(p.author.name) + '</b> @' + h(p.author.handle) + (text ? ' · ' + h(text) : '') +
        (m.alt ? '<span class="alt">ALT  ' + h(m.alt) + '</span>' : '') +
        (many ? '<div class="lb-dots">' + lb.items.map((_, i) => '<i class="' + (i === lb.i ? 'on' : '') + '"></i>').join('') + '</div>' : '');
      // Fit only now: the caption above sets how tall the stage is.
      if (m.type === 'photo') lbFitNow(false);
      // Warm the neighbors so arrowing through is instant.
      for (const d of [1, -1]) {
        const n = lb.items[(lb.i + d + lb.items.length) % lb.items.length];
        if (n && n.type === 'photo') new Image().src = sized(n.url, 'large');
      }
    }

    function stepLightbox(d) {
      if (!lb || lb.items.length < 2) return;
      lb.i = (lb.i + d + lb.items.length) % lb.items.length;
      showLightbox();
    }

    let lbSeq = 0;
    let lbToken = 0;
    let nativeLbOpen = false;
    function closeLightbox() {
      lbToken = ++lbSeq;
      nativeLbOpen = false;
      if (native && native.closeLightbox) native.closeLightbox();
      lbEl.hidden = true;
      lb = null;
      if (native) setTimeout(reportState, 0);
      // A video stops now and releases its decoder; a photo goes once faded.
      for (const v of lbMedia.querySelectorAll('video')) {
        v.pause();
        v.removeAttribute('src');
        try {
          v.load();
        } catch (e) {}
        v.remove();
      }
      setTimeout(() => {
        if (!lb) lbMedia.innerHTML = '';
      }, GONE);
    }

    // ---------- conversations, pushed into the column ----------

    function detailMap(c) {
      return (c && c.detail && c.detail.colMap) || mapOf(c);
    }

    // What opens over what is open (a post, or a list of them) goes back to
    // it: one level here is one level of X Pro's stack.
    let detailsOpened = 0;
    function pushDetail(c, d) {
      d.n = ++detailsOpened;
      closePop();
      hideCard();
      // A view and its column share one X Pro column, and X Pro shows one
      // stack there: close a conversation another of them has open.
      const mine = d.colMap || mapOf(c);
      for (const o of cols.values()) if (o !== c && o.detail && detailMap(o) && mine && detailMap(o).id === mine.id) dropDetail(o);
      if (c.detail) c.detail.top = c.dscroll.scrollTop;
      d.back = c.detail || null;
      c.detail = d;
      if (d.list) for (const t of d.list.tabs) store.openList(t.id);
      else store.pinDetail(d.id);
      ensurePane(c);
      renderDetail(c, true);
      return d;
    }
    function letDetailGo(d) {
      if (d.list) for (const t of d.list.tabs) store.closeList(t.id);
      else store.unpinDetail(d.id);
    }

    // note: how X Pro finds the notification the post was opened from.
    async function openDetail(c, post, parentId, note) {
      if (!c || !post || post.unavailable) return;
      // Again: X Pro couldn't, or it is what the column shows.
      if (c.detail && c.detail.id === post.id) {
        if (!c.detail.failed) return;
        await goBack(c);
        if (!c.el.isConnected) return;
      }
      const existingMap = c.detail && c.detail.colMap;
      const srcKey = (existingMap && existingMap.key) || sourceKeyFor(c, parentId || post.id);
      const colMap = existingMap || mapOf(c) || (srcKey ? mappingFor(srcKey) : null);
      const hint = note ? note.hint : hintFor(parentId || post.id, srcKey || c.key);
      const t0 = Date.now();
      const d = pushDetail(c, { id: post.id, post, parentId: parentId || null, failed: false, scrolled: false, colMap });
      // Closed before X Pro found the post: X Pro opens nothing (still).
      const still = () => c.detail === d;
      const loaded = () => (store.detail(post.id) || { updated: 0 }).updated > t0;
      const ask = () => (note ? xpro.openNotified({ id: post.id, who: note.who, line: note.line, text: note.text, mapping: colMap, hint, still, loaded }) : xpro.openDetail({ id: post.id, handle: post.author.handle, parentId: parentId || null, mapping: colMap, hint, still }));
      const go = async () => {
        await c.leaving;
        let r = await ask();
        // X Pro may still be redrawing a column it just closed: try once more.
        // Only for this view: one closed or opened again since has its own.
        if (!r.ok && !r.pushed && c.detail === d) {
          await new Promise((res) => setTimeout(res, 700));
          r = await ask();
        }
        return r;
      };
      const r = await (d.asked = go());
      d.openedAt = Date.now();
      if (c.detail === d && !r.ok) {
        c.detail.failed = r.reason || 'unknown';
        if (native) native.log('conversation failed: ' + c.detail.failed + (parentId ? ' (quote)' : ''));
        renderDetail(c, false);
      }
    }

    function ensurePane(c) {
      if (c.dpane) return;
      const el = document.createElement('div');
      el.className = 'dpane';
      el.innerHTML =
        '<div class="dhead"><button class="dback" type="button" data-cmd="back" title="' + h('Back to ' + (c.title.textContent || 'the column') + ' (←)') + '">‹ <span class="dbl">' + h(c.title.textContent || 'Back') + '</span></button><span class="dtitle">Post</span>' +
        '<button class="dthread" type="button" data-cmd="readThread" hidden title="Read the author’s thread as one page">Read Thread</button>' +
        '<button class="dcol" type="button" data-cmd="asColumn" title="Open this as a column of its own, in X Pro on all your devices">Open as Column</button></div>' +
        '<div class="dtabs" role="tablist" hidden></div>' +
        '<div class="dscroll"><div class="dlist"></div><div class="dfoot"></div></div>';
      c.el.appendChild(el);
      c.dpane = el;
      c.dlist = el.querySelector('.dlist');
      c.dfoot = el.querySelector('.dfoot');
      c.dscroll = el.querySelector('.dscroll');
      c.dscroll.addEventListener('scroll', () => onDetailScroll(c), { passive: true });
      c.dsb = overlayBar(c.dscroll, el, '28px', c.dlist);
      watchFolds(c.dlist, window);
    }

    // ---------- reply shield ----------
    // In a conversation, a reply folds when its author’s account is newer
    // than settings.replyShield days (X sends each author’s created_at), keeps
    // X’s default picture, or one of the reader’s mutes matches it. The
    // reader, the post’s author, and people the reader follows never fold.
    // What it folded waits behind one row at the end, as X’s own “Show
    // additional replies” does.
    // The reader, the post’s author, and people the reader follows.
    function shieldExempt(p, focal) {
      const a = p && p.author;
      if (!a) return false;
      const me = viewer && viewer.handle ? viewer.handle.toLowerCase() : '';
      return !!a.following || a.handle.toLowerCase() === me || !!(focal && focal.author && a.handle.toLowerCase() === focal.author.handle.toLowerCase());
    }
    function shieldWhy(p, focal, now) {
      const days = Number(settings.replyShield);
      if (!days || !p || p.unavailable || !p.author || shieldExempt(p, focal)) return null;
      const a = p.author;
      if (match(p)) return 'muted';
      if (a.defaultAvatar) return 'nopic';
      if (a.createdMs && now - a.createdMs < days * 864e5) return 'new';
      return null;
    }
    function shieldRow(folded, shown) {
      // Replies, not blocks: a folded thread counts each of its posts.
      const size = (x) => (x.b.kind === 'thread' ? x.b.posts.length : 1);
      const n = (k) => folded.filter((x) => x.why === k).reduce((t, x) => t + size(x), 0);
      const parts = [[n('new'), 'from a new account', 'from new accounts'], [n('nopic'), 'with no profile picture'], [n('muted'), 'muted']].filter(([k]) => k).map(([k, one, many]) => k + ' ' + (k > 1 && many ? many : one));
      const all = folded.reduce((t, x) => t + size(x), 0);
      const what = all === 1 ? '1 hidden reply' : all + ' hidden replies';
      return '<div class="shield-row"><button type="button" class="lnk" data-cmd="shield-toggle">' + (shown ? 'Fold ' + what + ' again' : 'Show ' + what) + '</button><span class="shield-why">' + h(parts.join(' · ')) + '</span></div>';
    }

    // The bar on top: what is open, and what Back goes to.
    function paintPane(c) {
      const d = c.detail;
      const to = !d.back ? c.title.textContent || 'Back' : d.back.list ? d.back.list.title : 'Post';
      c.dpane.querySelector('.dbl').textContent = to;
      c.dpane.querySelector('.dback').title = 'Back to ' + (d.back ? (d.back.list ? d.back.list.title : 'the post before') : to) + ' (←)';
      c.dpane.querySelector('.dtitle').textContent = d.list ? d.list.title : 'Post';
      c.dpane.querySelector('.dtitle').classList.toggle('alone', !!d.list && !d.list.column);
      c.dpane.querySelector('.dcol').hidden = !!d.list && !d.list.column;
      const tabs = c.dpane.querySelector('.dtabs');
      const html = d.list && d.list.tabs.length > 1 ? d.list.tabs.map((t, i) => '<button class="pf-tab" type="button" role="tab" aria-selected="' + (t.id === d.id) + '" data-cmd="list-tab" data-i="' + i + '">' + h(t.label) + '</button>').join('') : '';
      tabs.hidden = !html;
      if (tabs.dataset.sig !== html) {
        tabs.innerHTML = html;
        tabs.dataset.sig = html;
      }
    }

    // ---------- lists, in the same pane ----------
    // A hashtag's posts, who reposted, a post's quotes, likes or edits: X Pro
    // opens each over the column, and Sweeter draws what X Pro got.
    // spec: { title, url, empty, column, tabs: [{ id, label, x }], open }.
    async function openList(c, spec, at) {
      if (!c || (c.detail && c.detail.list && c.detail.list.tabs.some((t) => t.id === spec.tabs[0].id))) return;
      const colMap = spec.colMap || detailMap(c);
      const d = pushDetail(c, { id: spec.tabs[at || 0].id, list: spec, post: null, failed: false, scrolled: true, colMap });
      c.dscroll.scrollTop = 0;
      const go = async () => {
        await c.leaving;
        return spec.open(colMap, () => c.detail === d);
      };
      const r = await (d.asked = go());
      d.openedAt = Date.now();
      if (c.detail !== d) return;
      if (!r.ok) return listFailed(c, d, r.reason);
      listWaits(c, d);
    }
    function listFailed(c, d, why) {
      d.failed = why || 'unknown';
      if (native) native.log('list failed: ' + d.failed + ' (' + d.id.split(':')[0] + ')');
      renderDetail(c, false);
    }
    // X sent nothing for it: said, not “Loading…” for good.
    function listWaits(c, d) {
      const id = d.id;
      setTimeout(() => {
        if (c.detail === d && d.id === id && !store.detail(id) && !d.failed) listFailed(c, d, 'silent');
      }, 12000);
    }
    async function listTab(c, i) {
      const d = c && c.detail;
      const tab = d && d.list && d.list.tabs[i];
      if (!tab || tab.id === d.id) return;
      d.id = tab.id;
      d.failed = false;
      renderDetail(c, true);
      c.dscroll.scrollTop = 0;
      await d.asked;
      if (c.detail !== d || d.id !== tab.id) return;
      const ok = await (d.turned = xpro.listTab(d.colMap || mapOf(c), tab.x, 0, d.list.search));
      if (c.detail !== d || d.id !== tab.id) return;
      if (!ok) return listFailed(c, d, 'notab');
      listWaits(c, d);
    }

    function renderList(c, first) {
      const d = c.detail;
      const data = store.detail(d.id);
      const ctx = { settings, now: Date.now(), viewer, expanded, originals };
      const blocks = data ? data.blocks.filter((b) => !(b.kind === 'post' && match(b.post))) : [];
      const keep = c.dscroll.scrollTop;
      const at = rowsAt(c.dlist);
      c.dlist.innerHTML = blocks.map((b) => R.block(b, ctx, b.kind === 'thread' ? b.posts : null)).join('');
      rowsTo(c.dlist, at);
      fitFolds(c.dlist);
      watchTickers(c.dlist);
      c.dpane.querySelector('.dthread').hidden = true;
      c.dpane.querySelector('.dcol').disabled = !!d.failed;
      paintPane(c);
      const failed = d.failed && !data;
      c.dfoot.dataset.reason = failed ? d.failed : '';
      c.dfoot.innerHTML = failed
        ? 'X Pro couldn’t open this here. <a href="' + h(safeUrl(d.list.url)) + '" target="_blank" rel="noopener noreferrer">Open on x.com</a>'
        : !data
          ? 'Loading…'
          : blocks.length
            ? c.dpager.busy() ? OLDER : ''
            : h(d.list.empty || 'Nothing here.');
      if (!first) c.dscroll.scrollTop = keep;
      c.dpager.drawn(c.dscroll.scrollTop - keep);
      if (d.selId) {
        const v = CSS.escape(d.selId);
        const cell = c.dlist.querySelector('.cell[data-id="' + v + '"]');
        if (cell) cell.classList.add('sel');
        fillActs(cell);
      }
      fillActs(c.dlist.querySelector('.cell[data-id]:hover'));
      observeVideos(c.dlist);
    }

    // A hashtag or cashtag of a post, as X's own search of it.
    // under: the person whose profile it is in, the levels of X Pro's stack
    // that profile keeps under the search, and when X Pro is back on it
    // (their followers may still be closing).
    function openTag(c, tag, postId, under) {
      const tabs = [['Top', 'Top'], ['Latest', 'Latest'], ['People', 'People'], ['Media', 'Media']].map(([x, label]) => ({ id: 'search:' + tag.toLowerCase() + ':' + x, label, x }));
      const srcKey = postId ? sourceKeyFor(c, postId) : null;
      const colMap = detailMap(c) || (srcKey ? mappingFor(srcKey) : null);
      const hint = postId ? hintFor(postId, (colMap && colMap.key) || srcKey || c.key) : null;
      openList(c, {
        title: tag,
        url: 'https://x.com/search?q=' + encodeURIComponent(tag),
        empty: 'No results for ' + tag + '.',
        column: true,
        colMap,
        search: { words: tag, exact: false },
        tabs,
        open: async (mapping, still) => {
          if (under) await under.ready;
          const r = await xpro.openTag({ id: postId, who: under && under.who, tag, mapping, hint, still });
          return under ? Object.assign(r, { levels: under.stack.levels + (r.ok ? 1 : 0), pushed: true }) : r;
        },
      });
    }

    // “Did you mean”: X's search for the other spelling, over the column (or
    // over the search it stands in). `exact`: for the words as typed, which X
    // had corrected.
    function openSpelling(c, words, exact) {
      const tabs = ['Top', 'Latest', 'People', 'Media'].map((x) => ({ id: 'search:' + words.trim().toLowerCase() + ':' + x + (exact ? '!' : ''), label: x, x }));
      openList(c, {
        title: words,
        url: 'https://x.com/search?q=' + encodeURIComponent(words) + (exact ? '&src=spelling_expansion_revert_click' : ''),
        empty: 'No results for ' + words + '.',
        column: true,
        search: { words, exact: !!exact },
        tabs,
        open: (mapping, still) => xpro.openSpelling({ words, mapping, still }),
      });
    }

    // A tag in a profile: the sheet closes, and the search opens over the
    // column the profile came from. X Pro's profile stays under it (its link
    // is there) until Back.
    function tagFromProfile(tag, postId) {
      const p = prof;
      const ps = profStack;
      if (!p || !p.xpro || p.list || !ps) return false;
      const own = (x) => x && x.el.isConnected && x.el.offsetWidth > 0 && (ps.col ? (mapOf(x) || {}).id === ps.col : x.key === ps.key);
      const c = [cols.get(p.key)].concat(Array.from(cols.values())).find(own);
      if (!c) return false;
      profStack = null;
      p.stack = ps;
      closeProfile(true);
      setFocus(c.vid);
      openTag(c, tag, postId, { who: p.handle, stack: ps, ready: p.leaving });
      return true;
    }

    // Who reposted, liked or quoted a post, or its earlier versions.
    function openActivity(c, p, what) {
      if (!c || !p) return;
      const url = 'https://x.com/' + p.author.handle + '/status/' + p.id;
      const end = '/status/' + p.id + '/';
      const mine = viewer && viewer.handle && viewer.handle.toLowerCase() === p.author.handle.toLowerCase();
      // One list alone: its versions, or the replies its author hid.
      const alone = { history: ['Edits', 'Nothing here.'], hidden: ['Hidden replies', 'No hidden replies.'] }[what];
      const tabs = alone
        ? [{ id: what + ':' + p.id, label: alone[0], x: '' }]
        : [
            { id: 'quotes:' + p.id, label: 'Quotes', x: end + 'quotes' },
            { id: 'reposters:' + p.id, label: 'Reposts', x: end + 'retweets' },
            mine ? { id: 'likers:' + p.id, label: 'Likes', x: end + 'likes' } : null,
          ].filter(Boolean);
      const t = target(c.vid, p.id);
      const colMap = detailMap(c) || t.m;
      const hint = hintFor(p.id, (colMap && colMap.key) || t.key);
      openList(
        c,
        { title: alone ? alone[0] : 'Activity', url: url + '/' + what, empty: alone ? alone[1] : '', colMap, tabs, open: (mapping, still) => xpro.openActivity({ id: p.id, what, mapping, hint, still }) },
        Math.max(0, tabs.findIndex((t) => t.x === end + what)),
      );
    }

    // How the replies are sorted, above them. X Pro sorts: its own menu under
    // the post is used, and it asks X again (each choice is one more level of
    // its stack: d.over).
    const SORTS = [['Relevance', 'Relevant', 'sparkles'], ['Recency', 'Recent', 'clock'], ['Likes', 'Likes', 'heart']];
    const sortOf = (d, data) => d.sort || (data && data.rank) || 'Relevance';
    function sortRow(d, data) {
      if (d.gone || d.failed || (data.blocks.length < 3 && !d.sort && sortOf(d, data) === 'Relevance')) return '';
      const now = SORTS.find((x) => x[0] === sortOf(d, data)) || SORTS[0];
      return '<div class="dsort"><button type="button" data-cmd="sort-replies" aria-haspopup="menu" title="Sort replies"' + (d.sorting ? ' disabled' : '') + '>' + h(now[1]) + icon('chevron') + '</button></div>';
    }
    function showSortMenu(c, anchor) {
      const d = c && c.detail;
      if (!d || d.sorting) return;
      const now = sortOf(d, store.detail(d.id));
      const items = SORTS.map(([id, title, symbol]) => ({ id, title, symbol, checked: id === now }));
      const run = (id) => id && id !== now && sortReplies(c, d, id);
      if (native && native.menu) return native.menu({ items }).then(run);
      pop.innerHTML = items.map((it) => '<button type="button" role="menuitemradio" aria-checked="' + it.checked + '" data-cmd="pop-run" data-v="' + it.id + '"><span class="ck">' + (it.checked ? icon('check') : '') + '</span><span class="pl2">' + h(it.title) + '</span></button>').join('');
      pop.dataset.kind = 'sort';
      pop.__run = run;
      placePop(anchor);
    }
    async function sortReplies(c, d, want) {
      const was = d.sort;
      d.sort = want;
      d.sorting = true;
      renderDetail(c, false);
      await d.asked;
      if (c.detail !== d) return;
      const r = await (d.turned = xpro.sortReplies(d.id, d.colMap || mapOf(c), (SORTS.find((x) => x[0] === want) || SORTS[0])[1]));
      if (r.pushed) d.over = (d.over || 0) + 1;
      d.sorting = false;
      if (c.detail !== d) return;
      if (!r.ok) {
        d.sort = was;
        if (native) native.log('sort replies: ' + r.reason);
        toast('X Pro didn’t sort the replies. Nothing changed.', 'warn');
      }
      renderDetail(c, false);
    }

    function renderDetail(c, first) {
      const d = c.detail;
      if (!d || !c.dpane) return;
      if (d.list) return renderList(c, first);
      paintPane(c);
      const data = store.detail(d.id);
      const ctx = { settings, now: Date.now(), viewer, expanded, originals };
      const focalCtx = Object.assign({}, ctx, { focal: true });
      let html = '';
      let focalSeen = false;
      // A post deleted (or dismissed) while open: a note in its place.
      const gone = d.gone ? '<article class="cell gone-cell"><div></div><div class="main gone">' + h(d.gone) + '</div></article>' : '';
      // Replies the shield folds: drawn after the rest once shown.
      const folded = [];
      for (const b of data ? data.blocks : []) {
        if (b.kind === 'post' && b.post.id === d.id) {
          html += (gone || R.post(withAsked(b.post), focalCtx)) + sortRow(d, data);
          focalSeen = true;
        } else if (b.kind === 'post' && !focalSeen) {
          html += R.post(b.post, ctx, 'ancestor'); // what the post replies to
        } else {
          // A thread folds by its first reply, unless someone who never
          // folds (the reader, say, just now) replied further down it.
          const why = b.kind === 'thread' && b.posts.some((q) => shieldExempt(q, d.post)) ? null : shieldWhy(b.kind === 'post' ? b.post : b.kind === 'thread' ? b.posts[0] : null, d.post, ctx.now);
          if (why) folded.push({ b, why });
          else html += R.block(b, ctx, b.kind === 'thread' ? b.posts : null);
        }
      }
      if (!focalSeen) html = (gone || R.post(withAsked(d.post), focalCtx)) + html;
      if (folded.length) {
        html += shieldRow(folded, d.showFolded);
        if (d.showFolded) html += '<div class="shielded">' + folded.map((x) => R.block(x.b, ctx, x.b.kind === 'thread' ? x.b.posts : null)).join('') + '</div>';
      }
      const keep = c.dscroll.scrollTop;
      const sel = d.selId;
      const at = rowsAt(c.dlist);
      c.dlist.innerHTML = html;
      rowsTo(c.dlist, at);
      fitFolds(c.dlist);
      watchTickers(c.dlist);
      c.dfoot.dataset.reason = d.failed || '';
      // An author's run of replies to themselves reads as one page.
      c.dpane.querySelector('.dthread').hidden = threadChain(d.id, data).length < 2;
      const dcol = c.dpane.querySelector('.dcol');
      if (dcol) dcol.disabled = !!d.failed;
      c.dfoot.innerHTML = d.failed
        ? 'X Pro couldn’t open this conversation. <a href="' + h(safeUrl(d.post.url)) + '" target="_blank" rel="noopener noreferrer">Open on x.com</a>'
        : !data
          ? 'Loading the conversation…'
          : data.blocks.length <= 1
            ? 'No replies yet.'
            : c.dpager.busy() ? OLDER_REPLIES : '';
      // The replies X holds back behind a button of its own.
      if (data && data.more && !d.failed) {
        c.dfoot.innerHTML = (data.more.label ? '<div>' + h(data.more.label) + '</div>' : '') + '<button type="button" class="lnk" data-cmd="more-replies"' + (d.moreAsked === data.more ? ' disabled' : '') + '>' + h(d.moreAsked === data.more ? 'Loading…' : data.more.action) + '</button>';
      }
      if (data && !d.scrolled) {
        // Land on the opened post, with what it replies to above.
        const f = c.dlist.querySelector('.cell.focal');
        c.dscroll.scrollTop = f ? Math.max(0, f.offsetTop - 6) : 0;
        d.scrolled = true;
      } else if (!first) c.dscroll.scrollTop = keep;
      c.dpager.drawn(c.dscroll.scrollTop - keep);
      if (sel) {
        const cell = c.dlist.querySelector('.cell[data-id="' + CSS.escape(sel) + '"]');
        if (cell) {
          cell.classList.add('sel');
          fillActs(cell);
        }
      }
      // Rebuilt cells start with empty bars: fill the one under the pointer.
      fillActs(c.dlist.querySelector('.cell[data-id]:hover'));
      observeVideos(c.dlist);
    }

    // More replies: X Pro’s own stack scrolls, and loads the next page.
    function onDetailScroll(c) {
      if (c.detail) c.dpager.scrolled();
    }

    // Presses X Pro's own button for them; its answer redraws the pane.
    async function moreReplies(c) {
      const d = c.detail;
      const data = store.detail(d.id);
      const more = data && data.more;
      if (!more || d.moreAsked === more) return;
      d.moreAsked = more;
      renderDetail(c, false);
      const ok = await xpro.moreReplies(d.colMap || mapOf(c), more.action);
      if (ok) await new Promise((r) => setTimeout(r, 8000));
      const now = store.detail(d.id);
      if (c.detail !== d || !now || now.more !== more) return;
      d.moreAsked = null;
      renderDetail(c, false);
      toast('X Pro didn’t load more replies. Try again, or open the post on x.com.', 'warn');
    }

    // Sweeter’s pane only; X Pro’s stack is left for the caller.
    function dropDetail(c) {
      hideCard();
      for (let d = c.detail; d; d = d.back) letDetailGo(d);
      c.detail = null;
      if (c.dsb && c.dsb.destroy) {
        c.dsb.destroy();
        c.dsb = null;
      }
      if (c.dpane) {
        dropNode(c.dpane);
        c.dpane.remove();
        c.dpane = null;
      }
    }

    // One level back, here and in X Pro: to the post or list before, or to
    // the column. What opens next waits until X Pro is back too (leaving).
    function goBack(c) {
      const d = c && c.detail;
      if (!d) return Promise.resolve();
      if (!d.back) return closeDetail(c);
      hideCard();
      letDetailGo(d);
      const to = (c.detail = d.back);
      renderDetail(c, true);
      c.dscroll.scrollTop = to.top || 0;
      c.dpager.rest();
      return (c.leaving = Promise.all([d.asked, c.leaving])
        .then(([r]) => r && (r.ok || r.pushed) && xpro.backTo(d.colMap || mapOf(c), (r.levels || 1) + (d.over || 0)))
        .catch(() => {}));
    }

    // Everything open over the column closes, here and in X Pro. What opens
    // next waits for that (leaving), or X Pro would close it too.
    function closeDetail(c) {
      if (!c || !c.detail) return Promise.resolve();
      const d = c.detail;
      const closedAt = Date.now();
      dropDetail(c);
      const at = d.colMap || mapOf(c);
      const closedNow = at ? xpro.closeDetail(at) : false;
      c.leaving = Promise.all([at && d.asked, c.leaving])
        .then(async ([r]) => {
          if (!at) return;
          if (closedNow) {
            await xpro.unstacked(at);
            return;
          }
          // If the user closed Sweeter's pane before X Pro finished pushing
          // the stack, wait briefly for it to appear and close it cleanly
          // before any next conversation starts (its openDetail awaits leaving).
          if (!r || !(r.ok || r.pushed) || (d.openedAt && closedAt - d.openedAt > 600)) return;
          if (!(await xpro.stackedSoon(at, 400))) return;
          xpro.closeDetail(at);
          await xpro.unstacked(at);
        })
        .catch(() => {});
      setTimeout(() => {
        if (remap(true)) for (const cc of cols.values()) renderColumn(cc, false);
      }, 700);
      return c.leaving;
    }

    function markAllRead(c) {
      if (!c) return;
      if (store.markAllRead(c.key)) {
        c.markerSort = store.get(c.key).readSort;
        renderColumn(c, false);
        playSound('tick');
        toast('Marked as read');
      }
    }

    // A click on the column header: go to the newest post and stay there.
    function pinTop(c) {
      if (!c) return;
      const wasDown = c.scroll.scrollTop > 40;
      c.pinned = follows(c);
      c.gridCut = null;
      c.scroll.scrollTop = 0;
      if (wasDown) playSound('tick');
      store.markAllRead(c.key);
      const s = store.get(c.key);
      c.markerSort = s ? s.readSort : null;
      renderColumn(c, false);
    }

    function jumpToMarker(c) {
      if (!c) return;
      if (c.marker && c.marker.isConnected) c.scroll.scrollTop = Math.max(0, c.marker.offsetTop - c.scroll.clientHeight + 80);
    }

    // ---------- filters and Find (from Ivory) ----------

    function filterIds(c) {
      const f = settings.colFilters || {};
      if (!c) return [];
      if (Object.prototype.hasOwnProperty.call(f, c.vid)) return f[c.vid] || [];
      return (!c.view && f[c.key]) || []; // before 0.15: by source, shared by every deck
    }

    // A notification column’s filters are notification types; a post
    // column’s are the post filters (Unread only asks the column).
    const filterList = (c) => (isNotes(c) ? XF.NOTE_QUICK || [] : XF.all(custom));
    function buildPreds(c) {
      const ids = filterIds(c);
      c.predFor = (store.get(c.key) || {}).kind || null;
      if (isNotes(c)) {
        c.pred = null;
        c.notePred = XF.buildNote ? XF.buildNote(ids) : null;
      } else {
        c.notePred = null;
        c.pred = XF.build(ids, custom, c.fctx || (c.fctx = { unread: () => !!c.unreadNow }));
      }
    }

    function activeLabel(c) {
      const ids = filterIds(c);
      return filterList(c)
        .filter((f) => ids.includes(f.id))
        .map(XF.label)
        .join(' · ');
    }

    // The header says what is on: a chip with the filter names, and the
    // funnel fills (Ivory’s cue that a timeline is filtered).
    function paintFilterUI(c) {
      const label = c.pred || c.notePred ? activeLabel(c) : '';
      c.chip.hidden = !label;
      c.chip.textContent = label;
      c.fbtn.classList.toggle('on', !!label);
      c.fbtn.innerHTML = icon(label ? 'filterOn' : 'filter');
      c.fbtn.title = label ? 'Filters on: ' + label + '. ⌥0 turns them off.' : 'Filter this column (⌥1 to ⌥9)';
      c.el.classList.toggle('filtered', !!label);
    }

    function isNotes(c) {
      const s = c && store.get(c.key);
      return !!s && s.kind === 'notifications';
    }

    function setFilters(c, ids) {
      if (!c) return;
      const next = Object.assign({}, settings.colFilters);
      // An empty list is kept while a pre-0.15 entry for the source exists,
      // so “none” here is not read as that older choice.
      if (ids.length || (!c.view && c.key !== c.vid && next[c.key])) next[c.vid] = ids;
      else delete next[c.vid];
      settings.colFilters = next;
      persist();
      buildPreds(c);
      paintFilterUI(c);
      redrawPopFor(c.vid);
      // A new view of the column starts at its top.
      c.pinned = settings.pinToTop && follows(c);
      c.gridCut = null; // a new view: every tile
      c.scroll.scrollTop = 0;
      renderColumn(c, false);
      reportState();
    }

    function toggleFilter(c, id, say) {
      if (!c) return;
      const ids = filterIds(c);
      const on = !ids.includes(id);
      setFilters(c, on ? ids.concat([id]) : ids.filter((x) => x !== id));
      const f = filterList(c).find((x) => x.id === id);
      if (say && f) toast('“' + f.name + '” ' + (on ? 'on' : 'off'));
    }

    // The nth filter in menu order; 0 turns every filter off.
    function filterByNumber(c, n, say) {
      if (!c) return;
      if (n === 0) {
        if (filterIds(c).length) {
          setFilters(c, []);
          if (say) toast('Filters off');
        }
        return;
      }
      const f = filterList(c)[n - 1];
      if (f) toggleFilter(c, f.id, say);
    }

    function placePop(anchor) {
      undoPop(); // the menu it takes the place of
      pop.hidden = false;
      const r = anchor.getBoundingClientRect();
      const w = pop.offsetWidth;
      const hgt = pop.offsetHeight;
      pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
      const top = r.bottom + hgt + 8 > window.innerHeight ? r.top - hgt - 4 : r.bottom + 4;
      pop.style.top = Math.max(8, Math.min(window.innerHeight - hgt - 8, top)) + 'px';
      const first = pop.querySelector('button:not([disabled])');
      if (first) first.focus();
    }

    function showFilterMenu(c, anchor) {
      if (!c) return;
      closePop();
      const on = filterIds(c);
      const list = filterList(c);
      const notes = isNotes(c);
      if (native && native.menu) {
        const items = list.map((f, i) => ({ id: f.id, title: f.name, checked: on.includes(f.id), key: i < 9 ? String(i + 1) : '', mods: ['option'] }));
        items.push({ separator: true }, { id: 'clear', title: 'Clear Filters', enabled: on.length > 0, key: '0', mods: ['option'] }, notes ? null : { id: 'edit', title: 'Edit Filters…' });
        native.menu({ items: tidy(items) }).then((choice) => {
          if (choice === 'clear') setFilters(c, []);
          else if (choice === 'edit') openPrefsTab('filters');
          else if (choice) toggleFilter(c, choice);
        });
        return;
      }
      const item = (cmd, label, checked, key, attrs) =>
        '<button type="button" role="' + (checked == null ? 'menuitem' : 'menuitemcheckbox') + '"' + (checked == null ? '' : ' aria-checked="' + checked + '"') + ' data-cmd="' + cmd + '"' + (attrs || '') + '>' +
        '<span class="ck">' + (checked ? icon('check') : '') + '</span><span class="pl2">' + h(label) + '</span>' + (key ? '<kbd>' + key + '</kbd>' : '') + '</button>';
      pop.innerHTML =
        list.map((f, i) => item('flt-toggle', f.name, on.includes(f.id), i < 9 ? '⌥' + (i + 1) : '', ' data-fid="' + h(f.id) + '"')).join('') +
        '<div class="psep" role="separator"></div>' +
        item('flt-clear', 'Clear filters', null, '⌥0', on.length ? '' : ' disabled') +
        (notes ? '' : item('flt-prefs', 'Edit filters…', null, ''));
      pop.dataset.kind = 'filter';
      pop.dataset.vid = c.vid;
      placePop(anchor);
    }

    // Find (⌘F): only the posts this column has loaded, as in Ivory.
    function openFind(c, q) {
      if (!c) return;
      if (c.detail) closeDetail(c);
      setFocus(c.vid);
      c.el.classList.add('finding');
      c.findEl.hidden = false;
      if (q != null) {
        c.findEl.value = q;
        setFind(c, q, true);
      }
      c.findEl.focus({ preventScroll: true });
      c.findEl.select();
      if (native) setTimeout(reportState, 0);
    }

    // Typing redraws after a short pause; a search set from a menu at once.
    function setFind(c, q, now) {
      c.find = q;
      c.findPred = XF.find(q);
      c.findNote = XF.findNote(q);
      c.findTerms = XF.terms(q);
      clearTimeout(c.findTimer);
      const draw = () => {
        c.pinned = settings.pinToTop && follows(c);
        c.gridCut = null; // a new view: every tile
        c.scroll.scrollTop = 0;
        renderColumn(c, false);
        if (!c.findPred) {
          c.fnum.hidden = true;
          highlightFinds();
        }
      };
      if (now) draw();
      else c.findTimer = setTimeout(draw, 60);
    }

    function closeFind(c) {
      if (!c || !c.el.classList.contains('finding')) return;
      clearTimeout(c.findTimer);
      c.findEl.value = '';
      c.findEl.hidden = true;
      c.fnum.hidden = true;
      c.el.classList.remove('finding');
      c.find = '';
      c.findPred = null;
      c.findNote = null;
      c.findTerms = null;
      renderColumn(c, false);
      highlightFinds();
      app.focus({ preventScroll: true });
      if (native) setTimeout(reportState, 0);
    }

    function findStep(dir) {
      const fc = focusCol();
      if (!fc || !fc.el.classList.contains('finding')) return;
      const cells = cellsOf(fc);
      if (!cells.length) return;
      const cur = rootOf(fc).querySelector('.cell.sel');
      const i = cur ? cells.indexOf(cur) : -1;
      const next = i < 0 ? (dir > 0 ? 0 : cells.length - 1) : (i + dir + cells.length) % cells.length;
      app.focus({ preventScroll: true });
      selectCell(cells[next], true);
    }

    function selectedTextString() {
      const hasShadowSel = typeof shadow.getSelection === 'function';
      const sel = hasShadowSel ? shadow.getSelection() : document.getSelection ? document.getSelection() : null;
      if (!sel) return '';
      const { ranges, resolved } = selectionRanges(sel, !hasShadowSel ? shadow : null);
      if (!resolved) {
        const anchor = sel.anchorNode;
        return anchor && shadow.contains(anchor) ? String(sel).trim() : '';
      }
      for (const sr of ranges) {
        if (!sr || sr.collapsed) continue;
        if (!sr.startContainer || !sr.endContainer || !shadow.contains(sr.startContainer) || !shadow.contains(sr.endContainer)) continue;
        try {
          let r = sr;
          if (typeof sr.getClientRects !== 'function') {
            r = document.createRange();
            r.setStart(sr.startContainer, sr.startOffset);
            r.setEnd(sr.endContainer, sr.endOffset);
          }
          const txt = String(r).trim();
          if (txt) return txt;
        } catch (err) {}
      }
      return '';
    }

    function overlayOpen() {
      return !pop.hidden || !!lb || nativeLbOpen || !wcBack.hidden || !ntBack.hidden || !askBack.hidden || !!ipState || !ipBack.hidden || !ovBack.hidden || !addBack.hidden || cmpHere() || !profBack.hidden || !rdBack.hidden || nativePaletteOpen || !!(palette && palette.isOpen());
    }

    function findSelection() {
      if (overlayOpen()) return false;
      const fc = focusCol();
      if (!fc) return false;
      const raw = selectedTextString().split(/\r?\n/)[0].trim().slice(0, 120);
      if (!raw) return false;
      openFind(fc, raw);
      return true;
    }

    // Matches glow in the text (the CSS Custom Highlight API, Safari 17.2
    // and later): no markup changes, so nothing redraws.
    function highlightFinds() {
      if (!(window.CSS && CSS.highlights && typeof Highlight === 'function')) return;
      try {
        const ranges = [];
        for (const c of cols.values()) {
          if (!c.findTerms || !c.findTerms.length) continue;
          for (const el of c.list.querySelectorAll('.tx, .nm, .hd, .atx, .snip')) {
            const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let n = walk.nextNode(); n && ranges.length < 500; n = walk.nextNode()) {
              const text = n.data.toLowerCase();
              for (const t of c.findTerms) {
                for (let i = text.indexOf(t); i >= 0 && ranges.length < 500; i = text.indexOf(t, i + t.length)) {
                  const r = new Range();
                  r.setStart(n, i);
                  r.setEnd(n, i + t.length);
                  ranges.push(r);
                }
              }
            }
          }
        }
        if (ranges.length) CSS.highlights.set('sweeter-find', new Highlight(...ranges));
        else CSS.highlights.delete('sweeter-find');
      } catch (e) {}
    }

    // ---------- profile sheet ----------
    // Clicking a person opens their profile over the columns, the size of
    // Settings. X Pro opens the same profile underneath (as a stack in
    // the column), so the data comes from X Pro’s own responses and Follow,
    // Mute and the rest press X Pro’s own buttons.

    const PTABS = [
      ['posts', 'Posts', ['UserOriginalsTimeline', 'UserTweets']],
      ['replies', 'Replies', ['UserRepliesTimeline', 'UserTweetsAndReplies']],
      // These only when X Pro shows them for this person (tabsOf), by how
      // their link ends.
      ['reposts', 'Reposts', ['UserRepostsTimeline'], '/reposts'],
      ['highlights', 'Highlights', ['UserHighlightsTweets'], '/highlights'],
      ['articles', 'Articles', ['UserArticlesTweets'], '/articles'],
      // X Pro's media tab is Photos or Videos, from a menu (xpro.profileTab).
      ['photos', 'Photos', ['UserPhotoTimeline', 'UserMedia']],
      ['videos', 'Videos', ['UserVideoTimeline']],
      ['likes', 'Likes', ['Likes'], '/likes'],
    ];
    const isMe = (handle) => !!viewer && !!viewer.handle && viewer.handle.toLowerCase() === String(handle).toLowerCase();
    // The new design keeps Highlights in a menu, and shows it when it has
    // Reposts; the reader's own likes X Pro may not have (X's page does).
    function tabsOf(p) {
      const has = (p.offers && p.offers.tabs) || [];
      return PTABS.filter((t) => !t[3] || has.includes(t[3].slice(1)) || (t[0] === 'highlights' && has.includes('reposts') && !p.noHighlights) || (t[0] === 'likes' && isMe(p.handle) && !!p.offers));
    }
    let prof = null; // { handle, id, key, postId, tab, status, xpro, confirm, token, back }
    let profStack = null; // { handle, key, col, levels } while X Pro has profile stacks open for Sweeter
    let profToken = 0;
    let settleTimer = 0; // settleAfterProfile
    let profOpening = 0; // how many profiles X Pro is still opening

    // The best copy of the person Sweeter has: X Pro’s profile, or the
    // author record of any loaded post.
    function personOf(handle) {
      const pr = store.profile(handle);
      if (pr) return pr;
      const hl = handle.toLowerCase();
      let found = null;
      // The first copy that says the most: counts, then a bio, then a name.
      const says = (u) => (u.fans != null || u.followers != null ? 2 : u.about || u.bio ? 1 : 0);
      const see = (u) => {
        if (u && u.handle && u.handle.toLowerCase() === hl && (!found || says(u) > says(found))) found = u;
      };
      eachPost((p) => {
        if (p.unavailable) return;
        see(p.author);
        see(p.repostedBy);
      });
      if (found && says(found) === 2) return found;
      // Who a notification names, and rows of people.
      const rows = (blocks) => {
        for (const b of blocks || []) {
          if (b.kind === 'person') see(b.person);
          else if (b.kind === 'notification' && b.n) {
            for (const u of b.n.users || []) see(u);
            for (const x of b.n.parts || []) see(x.user);
          }
        }
      };
      for (const s of store.all()) rows(s.sorted);
      const lists = Array.from(cols.values(), (c) => c.detail && c.detail.list && c.detail.id).concat(prof && prof.list ? peopleId(prof) : null);
      for (const id of lists) if (id) rows((store.detail(id) || {}).blocks);
      return found;
    }

    function openProfile(handle, from) {
      if (!handle) return;
      closePop();
      const f = from || {};
      const u = personOf(handle);
      const token = ++profToken;
      // The profile shows under the reader, so the reader goes first, and
      // comes back at the same line when the profile closes. One person’s
      // profile after another keeps the way back.
      let back = (prof && prof.back) || null;
      if (rd) {
        dropReader(back);
        back = { rd, top: rdScroll.scrollTop };
        store.pinDetail(rd.id);
        closeReader();
      }
      hideCard();
      letPeopleGo(prof);
      prof = { handle, id: (u && u.id) || null, key: f.key || (profStack && profStack.key) || null, postId: f.postId || null, tab: 'posts', status: 'loading', xpro: !!profStack, confirm: null, token, back };
      store.watch(handle, prof.id);
      holds.add('profile');
      profBack.hidden = false;
      profScroll.scrollTop = 0;
      renderProfile();
      profScroll.focus({ preventScroll: true });
      const still = () => !!prof && prof.token === token;
      profOpening++;
      const p = prof;
      // A conversation X Pro is still closing would take the profile with it.
      const pt = p.key ? target(p.key, p.postId) : null;
      const pMap = (pt && pt.m) || (p.key ? mappingFor(p.key) : null);
      const pHintKey = (pt && pt.key) || p.key;
      Promise.all(Array.from(cols.values(), (c) => c.leaving))
        .then(() => (still() ? xpro.openProfile({ handle, postId: p.postId, mapping: pMap, hint: p.postId && pHintKey ? hintFor(p.postId, pHintKey) : null, still }) : { ok: false, reason: 'closed' }))
        .then((r) => {
        if (r.pushed) {
          if (profStack) profStack.levels++;
          else profStack = { handle, key: prof ? prof.key : f.key || null, col: r.col || null, levels: 1 };
        }
        // The sheet closed while X Pro was still opening the person: close
        // X Pro’s stack now, or the column under it stops refreshing.
        if (!prof) {
          if (profStack) {
            holds.add('profile');
            settleAfterProfile(closeProfileStack());
          }
          return;
        }
        if (prof.token !== token) return;
        if (r.col) prof.col = r.col;
        prof.xpro = r.ok;
        prof.status = r.ok ? 'ready' : 'failed';
        renderProfile();
        if (r.ok) knownFollowers(prof);
        if (r.ok) readOffers(prof);
        if (r.ok && prof.addAfter) {
          prof.addAfter = false;
          addProfileColumn();
        }
      }).finally(() => {
        profOpening--;
        scheduleProfileSettle(120);
      });
    }

    // ---------- a person's followers and following, in their sheet ----------
    // X Pro opens the list over the profile; Back goes to the profile again.

    const PEOPLE = [
      ['following', 'Following', 'following:'],
      ['followers', 'Followers', 'followers:'],
      ['verified_followers', 'Verified', 'verifiedfollowers:'],
      ['followers_you_follow', 'You know', 'known:'],
    ];
    const peopleId = (p) => PEOPLE.find((t) => t[0] === p.list)[2] + p.uid;
    const profCol = (p) => ({ id: (p && p.col) || (profStack && profStack.col) || (mappingFor(p && p.key) || {}).id || null });
    async function openPeople(which) {
      const p = prof;
      if (!p || p.list === which || !PEOPLE.some((t) => t[0] === which)) return;
      const pr = store.profile(p.handle);
      if (!p.xpro || !pr) return toast('Opening the profile in X Pro first…', 'info');
      const was = p.list;
      p.list = which;
      p.listFailed = '';
      if (!was) {
        p.uid = pr.id;
        p.top = profScroll.scrollTop;
        for (const t of PEOPLE) store.openList(t[2] + p.uid);
      }
      renderProfile();
      profScroll.scrollTop = 0;
      const now = () => prof === p && p.list === which;
      let ok;
      if (was) {
        await p.asked;
        if (!now()) return;
        ok = await xpro.listTab(profCol(p), '/' + p.handle + '/' + which);
      } else {
        await p.leaving;
        if (!now()) return;
        const r = await (p.asked = xpro.openPeople(p.handle, which));
        ok = r.ok;
        if (r.col) p.col = r.col;
        if (r.pushed) {
          p.pushed = true;
          // A tag in the profile kept its levels (tagFromProfile): this is one
          // more of them, until closePeople goes back.
          if (p.stack) p.stack.levels++;
          else if (profStack) profStack.levels++;
          else profStack = { handle: p.handle, key: p.key, col: r.col || null, levels: 1 };
          // The sheet closed while X Pro was still opening the list.
          if (!prof && !p.stack) {
            holds.add('profile');
            settleAfterProfile(closeProfileStack());
          }
        }
      }
      if (!now()) return;
      const id = peopleId(p);
      if (ok) await new Promise((r) => setTimeout(r, 12000));
      if (!now() || store.detail(id)) return;
      p.listFailed = ok ? 'silent' : 'nobutton';
      if (native) native.log('list failed: ' + p.listFailed + ' (' + which + ')');
      renderProfile();
    }
    function letPeopleGo(p) {
      if (!p || !p.list) return;
      for (const t of PEOPLE) store.closeList(t[2] + p.uid);
      p.list = null;
    }
    function closePeople() {
      const p = prof;
      if (!p || !p.list) return;
      letPeopleGo(p);
      renderProfile();
      profScroll.scrollTop = p.top || 0;
      profPager.rest();
      p.leaving = Promise.resolve(p.asked).then(async () => {
        // p.stack: the levels a tag in the profile took over (tagFromProfile).
        const stack = p.stack || (prof === p ? profStack : null);
        if (!p.pushed || (prof !== p && !p.stack)) return;
        p.pushed = false;
        if (stack) stack.levels--;
        await xpro.backTo(profCol(p), 1);
      });
    }
    // Further down the sheet: X Pro's own copy scrolls too, and loads more.
    // What the sheet shows of it: the open tab's posts, or a list of people.
    const profData = () => (!prof ? null : prof.list ? store.detail(peopleId(prof)) : prof.id ? store.timeline(prof.id, (PTABS.find((t) => t[0] === prof.tab) || PTABS[0])[2]) : null);
    const profPager = Sweeter.pager.createPager({
      floor: 700,
      most: 2500,
      wait: 4000,
      box: () => profScroll,
      id: () => prof && prof.handle + '/' + (prof.list || prof.tab),
      can: () => !!prof && !!prof.xpro && (profData() || {}).bottom !== '',
      sure: () => !!(profData() || {}).bottom,
      mark: () => {
        const t = profData() || {};
        return lastKey(t.sorted || t.blocks);
      },
      ask: () => {
        const m = profCol(prof);
        return !!m.id && xpro.stacked(m) && xpro.loadOlder(m);
      },
      show: (on) => sayLoading(profFoot, OLDER, on),
    });
    profScroll.addEventListener('scroll', () => prof && profPager.scrolled(), { passive: true });

    // What X Pro's page of this person has: its tabs, the bell, Message, the
    // bio's translation, and “About this account”.
    async function readOffers(p, waits) {
      for (const ms of waits || [250, 700, 1500, 3000]) {
        await new Promise((r) => setTimeout(r, ms));
        if (prof !== p) return;
        const o = !p.list && xpro.profileOffers(p.handle);
        if (!o || JSON.stringify(o) === JSON.stringify(p.offers)) continue;
        p.offers = o;
        renderProfile();
      }
    }
    async function toggleBell() {
      const p = prof;
      if (!p || !p.offers || !p.offers.bell || p.belling) return;
      const want = p.offers.bell !== 'on';
      p.belling = true;
      p.offers.bell = want ? 'on' : 'off';
      renderProfile();
      const r = await xpro.setBell(p.handle, want);
      p.belling = false;
      if (r.ok) toast(want ? 'You’ll be told when @' + p.handle + ' posts' : 'Post notifications from @' + p.handle + ' are off');
      else {
        p.offers.bell = want ? 'off' : 'on';
        toast('X Pro didn’t confirm that. Nothing changed.', 'warn');
      }
      if (prof === p) renderProfile();
    }
    // A chat with them: X's own page. Its link names both people; without
    // the reader's own id, X's compose page finds the chat.
    function messagePerson() {
      const u = prof && store.profile(prof.handle);
      if (!u) return;
      const me = viewer && viewer.handle && personOf(viewer.handle);
      if (!me || !me.id) return xPage('https://x.com/messages/compose?recipient_id=' + u.id);
      const ids = [String(me.id), String(u.id)].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
      xPage('https://x.com/i/chat/' + ids.join('-'));
    }
    async function translateBio() {
      const p = prof;
      if (!p || p.bioTr === 'wait') return;
      if (p.bioTr && p.bioTr.html) {
        p.bioOwn = !p.bioOwn;
        return renderProfile();
      }
      p.bioTr = 'wait';
      renderProfile();
      const r = await xpro.translateBio(p.handle);
      p.bioTr = (r.ok && Sweeter.normalize.asked(r.pieces, r.from)) || 'failed';
      p.bioOwn = false;
      if (prof === p) renderProfile();
    }
    // “About this account”: X Pro opens it over the profile and goes back.
    async function showAbout() {
      const p = prof;
      if (!p || p.about === 'wait') return;
      if (p.about) {
        p.about = '';
        return renderProfile();
      }
      if (!store.about(p.handle)) {
        p.about = 'wait';
        renderProfile();
        const r = await xpro.readAbout(p.handle, () => !!store.about(p.handle));
        if (prof !== p) return;
        if (!store.about(p.handle)) {
          p.about = '';
          renderProfile();
          if (native) native.log('about account: ' + (r.reason || 'nothing'));
          return xPage('https://x.com/' + p.handle + '/about');
        }
      }
      p.about = 'open';
      renderProfile();
    }

    // “Followed by” people the reader follows: X Pro asks X for them after
    // the profile, so its line is looked for a few times.
    async function knownFollowers(p) {
      for (const ms of [600, 1500, 3000, 5000]) {
        await new Promise((r) => setTimeout(r, ms));
        if (prof !== p) return;
        const known = xpro.knownFollowers(p.handle);
        if (!known) continue;
        p.known = known;
        return renderProfile();
      }
    }

    // Add as Column: X Pro’s profile stack becomes a column next to the
    // one it opened in. Its posts then belong to that column, not the sheet.
    async function addProfileColumn() {
      const p0 = prof;
      if (!p0) return;
      if (!p0.xpro) {
        p0.addAfter = true;
        return toast('Opening the profile in X Pro first…', 'info');
      }
      if (colOp) return toast(XOP_FAIL.busy, 'warn');
      const pr = store.profile(p0.handle);
      const uid = p0.id || (pr && pr.id);
      // The new column’s first posts must reach the column, not the sheet.
      store.unwatch(p0.handle, uid, true);
      const r = await xproOp(() => xpro.profileToColumn(p0.handle), null);
      if (!r.ok) {
        store.watch(p0.handle, uid);
        return;
      }
      // X Pro closed that stack level itself (a profile X Pro already
      // showed was not one Sweeter opened, so it is not counted).
      if (profStack && --profStack.levels <= 0) profStack = null;
      if (prof === p0) closeProfile(true);
      toast('@' + p0.handle + ' is a column now');
    }

    // From a menu: open the person’s profile, then add it as a column.
    function addColumnFor(handle, from) {
      openProfile(handle, from);
      if (prof) prof.addAfter = true;
    }

    // stay: the columns are what to look at next, not the article the
    // profile was opened from.
    function closeProfile(stay) {
      if (!prof) return;
      const p = prof;
      letPeopleGo(p);
      prof = null;
      profBack.hidden = true;
      const pr = store.profile(p.handle);
      store.unwatch(p.handle, p.id || (pr && pr.id));
      settleAfterProfile(closeProfileStack());
      app.focus({ preventScroll: true });
      if (stay) dropReader(p.back);
      else returnToReader(p.back);
      resumeWelcome();
    }

    // The profile stacks Sweeter opened in X Pro close with the sheet. One
    // left open covers the column’s own timeline in X Pro, which then stops
    // refreshing it, and Sweeter’s column goes stale. They close in the X Pro
    // column they opened in; a conversation Sweeter shows there stays.
    let profClosing = 0;
    function closeProfileStack() {
      if (!profStack) return null;
      const ps = profStack;
      profStack = null;
      const below = Array.from(cols.values()).some((x) => x.detail && (ps.col ? (detailMap(x) || {}).id === ps.col : x.key === ps.key));
      const targetMap = ps.col ? { id: ps.col } : mappingFor(ps.key);
      const done = Promise.resolve(xpro.closeProfile(ps.handle, targetMap, below, ps.levels));
      return { done, targetMap, below };
    }

    // The columns map again once every profile open/close has settled (each
    // unstack wait is capped at 900 ms so a stuck stack never holds forever).
    function finishProfileSettle() {
      clearTimeout(settleTimer);
      settleTimer = null;
      if (prof || profOpening > 0 || profClosing > 0 || profStack) return;
      holds.delete('profile');
      // A conversation or a search still open keeps the mapping (remap); the
      // columns map again when it closes (closeDetail).
      if (remap(!Array.from(cols.values()).some((c) => c.detail))) for (const cc of cols.values()) renderColumn(cc, false);
    }
    function scheduleProfileSettle(ms) {
      clearTimeout(settleTimer);
      settleTimer = null;
      if (prof || profOpening > 0 || profClosing > 0 || profStack) return;
      settleTimer = setTimeout(finishProfileSettle, ms);
    }
    function settleAfterProfile(closing) {
      if (closing) {
        profClosing++;
        clearTimeout(settleTimer);
        settleTimer = null;
        Promise.race([
          closing.done
            .then(() => (!closing.below && closing.targetMap ? xpro.unstacked(closing.targetMap) : null))
            .catch(() => {}),
          new Promise((r) => setTimeout(r, 900)),
        ]).finally(() => {
          profClosing--;
          scheduleProfileSettle(120);
        });
      } else {
        scheduleProfileSettle(120);
      }
    }

    // ---------- the article reader ----------
    // An X Article opens in a sheet like a profile’s: cover, title, byline,
    // the body, and the post’s own action bar. The body comes only with the
    // post’s conversation: unless Sweeter has it already, X Pro opens the
    // conversation in the post’s column and closes it again
    // (xpro.loadArticle). Text size and typeface are settings of their own.
    let rd = null;
    let rdToken = 0;
    // One article load at a time: each opens and pops a level of an X Pro
    // stack, so two at once could close each other’s conversation.
    let rdLoads = Promise.resolve();
    // Articles whose conversation X Pro opened and drew for them this
    // session: an embedded post that still never arrived (deleted,
    // withheld) is not asked for again on every open. A load that failed
    // is not counted.
    const rdTried = new Set();
    // Reader-bar actions waiting for an article load, by reader and action:
    // one each.
    const rdQueued = new Set();

    // The post as its conversation (or X Pro’s lookup by id) carries it,
    // with the article’s body.
    function articleOf(id) {
      const d = store.detail(id);
      for (const b of d ? d.blocks : []) if (b.kind === 'post' && b.post.id === id && b.post.article && b.post.article.body) return b.post;
      const one = store.post(id);
      return one && one.article && one.article.body ? one : null;
    }

    // A post an article embeds: one Sweeter shows, or one X Pro looked up.
    const embedded = (id) => findPost(id) || store.post(id);
    function embedsLoaded(post) {
      const body = post && post.article && post.article.body;
      return !body || body.every((b) => b.t !== 'post' || !!embedded(b.id));
    }

    function setReader(next) {
      if (rd) store.unpinDetail(rd.id);
      rd = next;
      if (rd) store.pinDetail(rd.id);
    }

    // The reader a profile was opened from: its own state, kept as it was
    // (a thread’s page can’t be made again from the store). What it still
    // waited for (the body, or posts it embeds) goes on loading.
    function returnToReader(back) {
      if (!back) return;
      if (!rd) {
        setReader(back.rd);
        // The body may have come while the profile was in front.
        const full = rd.state === 'ready' ? null : articleOf(rd.id);
        if (full) Object.assign(rd, { post: full, state: 'ready' });
        rdBack.hidden = false;
        applyReaderStyle();
        refreshReader();
        rdScroll.scrollTop = back.top;
        rdScroll.focus({ preventScroll: true });
        if (rd.state !== 'failed' && !rd.find) loadReader(rd, true);
      }
      dropReader(back);
    }
    function dropReader(back) {
      if (back) store.unpinDetail(back.rd.id);
    }

    function openReader(post, key) {
      if (!post || !post.article) return;
      closePop();
      const token = ++rdToken;
      const full = articleOf(post.id);
      setReader({ id: post.id, post: full || post, key: key || null, state: full ? 'ready' : 'loading', token });
      rdBack.hidden = false;
      applyReaderStyle();
      renderReader(true);
      rdScroll.focus({ preventScroll: true });
      loadReader(rd, false);
    }

    // What the open reader still needs from X Pro. `settle`: first let X Pro
    // finish opening and closing the profile that was in front, however long
    // it takes (settleAfterProfile): both open and close levels of a stack.
    function loadReader({ post, key, token }, settle) {
      const full = articleOf(post.id);
      // The body and every embedded post: nothing to load.
      if (full && embedsLoaded(full)) return;
      // X Pro loaded this conversation without the body: asking again won’t
      // bring it, and its stack is the conversation Sweeter shows.
      if (!full && store.detail(post.id)) return readerFailed(token, 'nobody');
      // The body, but not every embedded post (X Pro asks for those only
      // while it draws the article): open the conversation again for them,
      // unless Sweeter shows it now. That stack is the conversation pane’s,
      // and a level opened and closed over it would close the pane’s too.
      if (full && Array.from(cols.values()).some((c) => c.detail && c.detail.id === post.id)) return;
      if (full && rdTried.has(post.id)) return;
      // Only the last load asked for counts: one queued before a profile
      // came in front would start too soon after it.
      const load = (rd.load = (rd.load || 0) + 1);
      const current = () => !!rd && rd.token === token && rd.load === load;
      rdLoads = rdLoads.then(async () => {
        while (settle && current() && (profOpening || holds.has('profile'))) await new Promise((done) => setTimeout(done, 100));
        // Closed, or another article, while it waited; or all there now.
        if (!current()) return;
        const now = articleOf(post.id);
        if (now && (embedsLoaded(now) || rdTried.has(post.id))) return rd.state === 'ready' ? renderReader(false) : readerDetail(post.id);
        const hold = 'article:' + token + ':' + load; // its own: an earlier load lets go of its hold late
        holds.add(hold);
        try {
          const rt = target(key, post.id);
          const r = await xpro.loadArticle({ id: post.id, handle: post.author.handle, mapping: rt.m, hint: hintFor(post.id, rt.key), ready: () => !!articleOf(post.id), settled: () => embedsLoaded(articleOf(post.id)) });
          if (r.ok) rdTried.add(post.id);
          else if (current()) readerFailed(token, r.reason);
        } catch (e) {
          if (current()) readerFailed(token, 'error');
        } finally {
          setTimeout(() => holds.delete(hold), 900);
        }
      });
    }

    // Once nothing loads for this reader and no profile opened from it is in
    // front (nor another article opened from that profile), opening or
    // closing: an action of its bar can act in X Pro.
    async function readerIdle(token) {
      const saved = () => !!prof && !!prof.back && prof.back.rd.token === token;
      const settling = () => !!rd && rd.token === token && !prof && (profOpening > 0 || holds.has('profile'));
      const away = () => saved() || settling();
      for (let seen = null; seen !== rdLoads; ) {
        seen = rdLoads;
        await seen;
        while (away()) await new Promise((done) => setTimeout(done, 100));
      }
    }

    // ---------- a thread as an article ----------
    // The author's run of replies to themselves around the open post: the
    // posts of theirs just above it, the post, and the reply thread that
    // continues it while it stays theirs. That is the first reply block
    // whose first post is theirs and answers the open post: X sends it
    // first, but a reply the reader just posted shows above it.
    function threadChain(focalId, data) {
      if (!data) return [];
      const blocks = data.blocks;
      const i = blocks.findIndex((b) => b.kind === 'post' && b.post.id === focalId);
      if (i < 0) return [];
      const focal = blocks[i].post;
      const who = focal.author ? focal.author.handle.toLowerCase() : '';
      const same = (p) => !!p && !p.unavailable && !!p.author && p.author.handle.toLowerCase() === who;
      const up = [];
      for (let k = i - 1; k >= 0 && blocks[k].kind === 'post' && same(blocks[k].post); k--) up.unshift(blocks[k].post);
      const runOf = (b) => (b.kind === 'thread' ? b.posts : b.kind === 'post' ? [b.post] : []);
      const next = blocks.slice(i + 1).find((b) => {
        const p = runOf(b)[0];
        return same(p) && (!p.replyToId || p.replyToId === focal.id);
      });
      const down = [];
      for (const p of next ? runOf(next) : []) {
        if (!same(p)) break;
        down.push(p);
      }
      return up.concat([focal], down);
    }
    // The reader's article for a thread: the first line as the title, then
    // every post's paragraphs, pictures and videos, quoted post, or link.
    function threadArticle(chain) {
      const first = chain[0];
      const line = String(wordsOf(first).plain || '').trim().split('\n')[0];
      const title = !line ? 'A thread by ' + first.author.name : line.length > 100 ? line.slice(0, 100).replace(/\s+\S*$/, '') + '…' : line;
      const body = [];
      const quotes = new Map();
      // The title is the first line in full: it isn't said twice.
      const plainOf = (html) => { const el = document.createElement('div'); el.innerHTML = html; return el.textContent.trim(); };
      let skip = title === line;
      for (const p of chain) {
        for (const para of String(wordsOf(p).html || '').split(/(?:<br>\s*){2,}/)) {
          if (!para.replace(/<br>/g, '').trim()) continue;
          if (skip && plainOf(para) === title) {
            skip = false;
            continue;
          }
          skip = false;
          body.push({ t: 'p', html: para });
        }
        const media = (p.media || []).filter((m) => m.type === 'photo' || safeUrl(m.videoUrl || '') !== '#');
        if (media.length) body.push({ t: 'media', items: media });
        if (p.quote && !p.quote.unavailable) {
          quotes.set(p.quote.id, p.quote);
          body.push({ t: 'post', id: p.quote.id });
        } else if (p.card && p.card.url) body.push({ t: 'link', url: p.card.url });
      }
      // One line under the title switches the whole thread.
      const abroad = settings.translations ? chain.filter((p) => p.tr) : [];
      const tr = abroad.length ? R.trLine('thread', abroad[0].tr.from, abroad.every((p) => originals.has(p.id))) : '';
      return { post: Object.assign({}, first, { article: { title, body, image: null, preview: '', line: tr } }), quotes };
    }
    function openThreadReader(c) {
      const d = c && c.detail;
      const chain = d ? threadChain(d.id, store.detail(d.id)) : [];
      if (chain.length < 2) return;
      closePop();
      const t = threadArticle(chain);
      setReader({ id: chain[0].id, post: t.post, key: c.vid, state: 'ready', token: ++rdToken, chain, find: (id) => t.quotes.get(id) || embedded(id) });
      rdBack.hidden = false;
      applyReaderStyle();
      renderReader(true);
      rdScroll.focus({ preventScroll: true });
    }

    function readerFailed(token, reason) {
      if (!rd || rd.token !== token || rd.state === 'ready') return;
      rd.state = 'failed';
      if (native) native.log('article failed: ' + (reason || 'unknown'));
      renderReader(false);
    }

    // The store has a conversation: the reader’s body, if it was waiting.
    function readerDetail(id) {
      if (!rd || rd.id !== id || rd.state === 'ready') return;
      const full = articleOf(id);
      if (!full) return;
      rd.post = full;
      rd.state = 'ready';
      renderReader(false);
    }

    function renderReader(first) {
      if (!rd) return;
      const ctx = { settings, now: Date.now(), viewer, expanded, originals };
      // A detached element of this document, not a template: a template's
      // content is another document, and moving a loading picture there
      // and back could restart it.
      const fresh = rdPage.ownerDocument.createElement('div');
      fresh.innerHTML = R.articlePage(rd.post, ctx, { state: rd.state, find: rd.find || embedded });
      keepMedia(rdPage, fresh);
      rdPage.replaceChildren(...fresh.childNodes);
      fitFolds(rdPage);
      if (first) rdScroll.scrollTop = 0;
      renderReaderBar();
    }

    // A redraw keeps the pictures and videos already there. A new <img>
    // for the same address could drop the one still loading, and X sends
    // progressive JPEGs, which show a blocky first pass until a load
    // finishes: the reader redraws when the body and the embedded posts
    // arrive, so a cover kept restarting and looked blocky (Jake,
    // 2026-10-07). Each new element takes the place of the old one with the
    // same address, which gets the new element's other attributes.
    function keepMedia(from, into) {
      const old = new Map();
      for (const el of from.querySelectorAll('img[src], video[src]')) {
        const k = el.tagName + ' ' + el.getAttribute('src');
        if (!old.has(k)) old.set(k, []);
        old.get(k).push(el);
      }
      for (const el of into.querySelectorAll('img[src], video[src]')) {
        const list = old.get(el.tagName + ' ' + el.getAttribute('src'));
        const keep = list && list.shift();
        if (!keep) continue;
        // Never src itself: setting it again can start the load over.
        for (const a of Array.from(keep.attributes)) if (a.name !== 'src' && !el.hasAttribute(a.name)) keep.removeAttribute(a.name);
        for (const a of Array.from(el.attributes)) if (a.name !== 'src' && keep.getAttribute(a.name) !== a.value) keep.setAttribute(a.name, a.value);
        el.replaceWith(keep);
      }
    }

    // The post’s action bar, always shown. It is a cell, so the buttons, the
    // keys and every change of state reach it as they reach the post in a
    // column; data-vid names the column it acts through.
    function renderReaderBar() {
      if (!rd) return;
      const p = findPost(rd.id) || rd.post;
      rdFoot.innerHTML = '<div class="cell rd-cell" data-id="' + h(p.id) + '" data-url="' + h(safeUrl(p.url)) + '" data-vid="' + h(rd.key || '') + '">' + R.acts(p, { settings, focal: true }) + '</div>';
    }

    // Whether the page can draw a font: text in it measures differently
    // from both fallbacks. Checked once.
    const fontOk = new Map();
    function hasFont(family) {
      if (!fontOk.has(family)) {
        let ok = false;
        try {
          const ctx = document.createElement('canvas').getContext('2d');
          const w = (f) => {
            ctx.font = '72px ' + f;
            return ctx.measureText('mmmmmmmmmmlliWQ@ 0123').width;
          };
          ok = ['monospace', 'serif'].every((fb) => w('"' + family + '", ' + fb) !== w(fb));
        } catch (e) {
          ok = false;
        }
        fontOk.set(family, ok);
      }
      return fontOk.get(family);
    }

    function applyReaderStyle() {
      const sohne = hasFont('Söhne');
      const known = READER_FONTS.some((f) => f[0] === settings.readerFont);
      const font = known && (settings.readerFont !== 'sohne' || sohne) ? settings.readerFont : 'sans';
      const sb = rdBox.querySelector('.rd-f[data-font="sohne"]');
      if (sb) sb.hidden = !sohne;
      const size = Number(settings.readerSize) || 18;
      rdBox.dataset.font = font;
      rdBox.style.setProperty('--rd-size', size + 'px');
      for (const b of rdBox.querySelectorAll('.rd-f')) b.setAttribute('aria-pressed', String(b.dataset.font === font));
      rdBox.querySelector('.rd-sz.s').disabled = size <= READER_SIZES[0];
      rdBox.querySelector('.rd-sz.l').disabled = size >= READER_SIZES[READER_SIZES.length - 1];
    }

    // One step larger or smaller (0: the default), keeping the reading place.
    function readerSize(step) {
      const cur = Number(settings.readerSize) || 18;
      const next = step === 0 ? 18 : step > 0 ? READER_SIZES.find((x) => x > cur) || cur : READER_SIZES.slice().reverse().find((x) => x < cur) || cur;
      if (next === cur) return;
      const at = rdScroll.scrollTop / Math.max(1, rdScroll.scrollHeight);
      settings.readerSize = next;
      persist();
      applyReaderStyle();
      rdScroll.scrollTop = at * rdScroll.scrollHeight;
    }

    function readerFont(font) {
      if (!READER_FONTS.some((f) => f[0] === font) || settings.readerFont === font) return;
      const at = rdScroll.scrollTop / Math.max(1, rdScroll.scrollHeight);
      settings.readerFont = font;
      persist();
      applyReaderStyle();
      rdScroll.scrollTop = at * rdScroll.scrollHeight;
    }

    function closeReader() {
      if (!rd) return;
      setReader(null);
      rdToken++;
      rdBack.hidden = true;
      for (const v of rdPage.querySelectorAll('video')) v.pause();
      // Emptied once the sheet has faded.
      setTimeout(() => {
        if (rd) return;
        rdPage.innerHTML = '';
        rdFoot.innerHTML = '';
      }, GONE);
      (profBack.hidden ? app : profScroll).focus({ preventScroll: true });
    }

    // A reader key: Esc and ⌘W close; − and + change the text size, 0 resets
    // it; r, t, l and b press the bar’s buttons, s copies the link. Arrows
    // and Space scroll.
    function readerKey(e) {
      if (e.key === 'Escape' || (e.metaKey && e.key.toLowerCase() === 'w')) {
        closeReader();
        return true;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (e.key === '-' || e.key === '_') return readerSize(-1), true;
      if (e.key === '=' || e.key === '+') return readerSize(1), true;
      if (e.key === '0') return readerSize(0), true;
      // Your own keys (Settings ▸ Keyboard) here too.
      const key = keyOf(e.key);
      if (key === null) return false;
      // s: the article's post link, as everywhere else (X Pro's Share post).
      if (key === 's') return copyText(rd.post.url, 'Link copied'), true;
      const act = { r: 'reply', t: 'repost', l: 'like', b: 'bookmark' }[key];
      const btn = act && rdFoot.querySelector('[data-act="' + act + '"]');
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    }

    function fmtCount(n) {
      return n == null ? '–' : Number(n).toLocaleString();
    }

    function profileHead(u, p) {
      const me = isMe(p.handle);
      const o = p.offers || {};
      const big = u.avatar ? safeUrl(String(u.avatar).replace(/_(normal|bigger|mini|x96|200x200)\./, '_400x400.')) : '';
      let follow = '';
      if (me) follow = '<button class="pf-btn" type="button" data-cmd="prof-page" data-v="settings/profile">Edit profile</button>';
      else if (!p.xpro) follow = '<button class="pf-btn" type="button" disabled title="Follow works once X Pro has opened this profile.">Follow</button>';
      else if (u.blocking) follow = '<button class="pf-btn danger" type="button" data-cmd="prof-ask" data-v="unblock">Blocked</button>';
      else if (u.requested) follow = '<button class="pf-btn" type="button" disabled>Requested</button>';
      else if (u.following) follow = '<button class="pf-btn on" type="button" data-cmd="prof-ask" data-v="unfollow"><span class="a">Following</span><span class="b">Unfollow</span></button>';
      else follow = '<button class="pf-btn solid" type="button" data-cmd="prof-follow">Follow</button>';
      const meta = [];
      if (u.label) meta.push('<span>' + icon('info') + h(u.label) + '</span>');
      if (u.category) meta.push('<span>' + icon('briefcase') + h(u.category) + '</span>');
      if (u.location) meta.push('<span>' + icon('pin') + h(u.location) + '</span>');
      if (u.website) meta.push('<a href="' + h(safeUrl(u.website)) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + h(u.websiteLabel || u.website) + '</a>');
      if (u.joinedMs) {
        const joined = icon('calendar') + 'Joined ' + h(new Date(u.joinedMs).toLocaleDateString([], { month: 'long', year: 'numeric' }));
        meta.push(o.about ? '<button type="button" data-cmd="prof-about" aria-expanded="' + (p.about === 'open') + '" title="About this account">' + joined + icon('chevron') + '</button>' : '<span>' + joined + '</span>');
      }
      if (u.born) meta.push('<span>' + icon('cake') + h(u.born) + '</span>');
      const known = p.known && p.known.text && !me
        ? '<button type="button" class="pf-known" data-cmd="prof-people" data-v="followers_you_follow">' + (p.known.pics.length ? '<span class="pf-kp">' + p.known.pics.map((src) => '<img src="' + h(safeUrl(src)) + '" alt="">').join('') + '</span>' : '') + '<span>' + h(p.known.text) + '</span></button>'
        : '';
      const counts = u.followers != null || u.followingCount != null
        ? '<div class="pf-counts"><button type="button" data-cmd="prof-people" data-v="following"><b>' + fmtCount(u.followingCount) + '</b> Following</button><button type="button" data-cmd="prof-people" data-v="followers"><b>' + fmtCount(u.followers) + '</b> Followers</button>' + (u.posts != null ? '<span><b>' + fmtCount(u.posts) + '</b> Posts</span>' : '') + (me && u.protected ? '<button type="button" data-cmd="prof-page" data-v="follower_requests">Follower requests</button>' : '') + '</div>'
        : '';
      let note = '';
      if (p.status === 'loading' && !store.profile(p.handle)) note = '<div class="pf-note">Opening the profile in X Pro…</div>';
      else if (p.status === 'failed') note = '<div class="pf-note">X Pro couldn’t open this profile from here, so Follow and posts aren’t available. <button class="lnk" type="button" data-cmd="prof-web">Open on X</button></div>';
      let confirm = '';
      if (p.confirm && !p.confirm.native) {
        const q = profQuestion(p.confirm.kind, p.handle);
        confirm = '<div class="pf-confirm" role="alertdialog" aria-label="' + h(q[0]) + '"><div><b>' + h(q[0]) + '</b><span>' + h(q[1]) + '</span></div>' +
          '<button type="button" data-cmd="prof-cancel">Cancel</button><button class="danger" type="button" data-cmd="prof-do">' + h(q[2]) + '</button></div>';
      }
      const told = p.about === 'open' && store.about(p.handle);
      const about = p.about === 'wait'
        ? '<div class="pf-note" role="status">Asking X about this account…</div>'
        : told
          ? '<dl class="pf-about">' + told.rows.map(([k, v]) => '<div><dt>' + h(k) + '</dt><dd>' + h(v) + '</dd></div>').join('') + (told.unsure ? '<p>X says the country may be wrong: the account may connect through a proxy or VPN, or its owner may be traveling.</p>' : '') + '</dl>'
          : '';
      const tr = settings.translations !== false && p.bioTr && p.bioTr.html ? p.bioTr : null;
      const bioLine = !u.bio || settings.translations === false || !(tr || p.bioTr === 'wait' || p.bioTr === 'failed' || o.bio === 'ask')
        ? ''
        : '<div class="trl pf-trl">' + icon('translate') + (p.bioTr === 'wait' ? '<span role="status">Translating…</span>' : (tr && !p.bioOwn ? '<span>Translated' + (tr.from ? ' from ' + h(tr.from) : '') + '</span><span aria-hidden="true">·</span>' : p.bioTr === 'failed' ? '<span>X Pro couldn’t translate this.</span>' : '') +
          '<button type="button" data-cmd="prof-bio">' + (tr ? (p.bioOwn ? 'Show translation' : 'Show original') : p.bioTr === 'failed' ? 'Try again' : 'Translate bio') + '</button>') + '</div>';
      const bell = o.bell && !me ? '<button class="pf-icon' + (o.bell === 'on' ? ' on' : '') + '" type="button" data-cmd="prof-bell" aria-pressed="' + (o.bell === 'on') + '" title="' + (o.bell === 'on' ? 'Turn off post notifications' : 'Turn on post notifications') + '" aria-label="Post notifications">' + icon('bell') + '</button>' : '';
      const message = o.message && !me ? '<button class="pf-icon" type="button" data-cmd="prof-message" title="Message" aria-label="Message @' + h(p.handle) + '">' + icon('chat') + '</button>' : '';
      const subscribe = u.subscribe && !me && p.xpro ? '<button class="pf-btn" type="button" data-cmd="prof-page" data-v="' + h(p.handle) + '/creator-subscriptions/subscribe">Subscribe</button>' : '';
      return '<div class="pf-banner"' + (u.banner ? ' style="background-image:url(&quot;' + h(safeUrl(u.banner)) + '&quot;)"' : '') + '></div>' +
        '<div class="pf-top">' + (big ? '<img class="pf-av' + (u.square ? ' sq' : '') + '" src="' + h(big) + '" alt="">' : '<div class="pf-av"></div>') +
        '<div class="pf-btns">' + (p.xpro ? '<button class="pf-icon" type="button" data-cmd="prof-addcol" title="Add as a column, in X Pro on all your devices" aria-label="Add as a column">' + icon('addcol') + '</button>' : '') +
        (p.xpro && !me ? '<button class="pf-icon" type="button" data-cmd="prof-more" title="More" aria-label="More" aria-haspopup="menu">' + icon('more') + '</button>' : '') + message + bell + subscribe + follow + '</div></div>' +
        confirm +
        '<div class="pf-name"><span>' + h(u.name || p.handle) + '</span>' + R.badges(u, { settings }) + (u.protected ? icon('lock', 'lock') : '') + '</div>' +
        '<div class="pf-handle">@' + h(u.handle || p.handle) + (u.followedBy ? '<span class="pf-fy">Follows you</span>' : '') + '</div>' +
        (u.bio ? '<div class="pf-bio tx">' + (tr && !p.bioOwn ? tr.html : u.bio) + '</div>' + bioLine : '') +
        (meta.length ? '<div class="pf-meta">' + meta.join('') + '</div>' : '') +
        about + counts + known + note;
    }

    function profileList(p, pr) {
      const tab = PTABS.find((t) => t[0] === p.tab) || PTABS[0];
      const id = pr ? pr.id : p.id;
      const t = id ? store.timeline(id, tab[2]) : null;
      if (!t || !t.sorted.length) {
        const msg = p.status === 'failed' ? '' : p.tabFailed === tab[0] ? 'X Pro has nothing here.' : p.xpro ? 'Loading ' + tab[1].toLowerCase() + ' from X Pro…' : '';
        return { html: '', foot: msg };
      }
      const ctx = { settings, now: Date.now(), viewer, expanded, originals };
      return { html: t.sorted.map((b) => R.block(b, ctx, b.kind === 'thread' ? b.posts : null)).join(''), foot: '' };
    }

    function renderProfile() {
      if (!prof) return;
      const p = prof;
      const pr = store.profile(p.handle);
      if (pr && !p.id) p.id = pr.id;
      const u = pr || personOf(p.handle) || { handle: p.handle, name: p.handle };
      // Follow from the welcome: once X Pro has the profile open, unless
      // it is the reader’s own or already followed (or asked, or blocked).
      if (p.followAfter && p.xpro && pr && pr.id) {
        p.followAfter = false;
        const me = viewer && viewer.handle && viewer.handle.toLowerCase() === p.handle.toLowerCase();
        if (!me && !pr.following && !pr.requested && !pr.blocking) return void profFollow(true);
      }
      if (p.list) {
        profHead.innerHTML = '<div class="pf-lhead"><button type="button" class="pf-lback" data-cmd="prof-people-back" title="Back to the profile (Esc)">‹ <span>' + h(u.name || p.handle) + '</span></button></div>';
        const tabs = PEOPLE.map(([id, label]) => '<button class="pf-tab" type="button" role="tab" aria-selected="' + (p.list === id) + '" data-cmd="prof-people" data-v="' + id + '">' + label + '</button>').join('');
        if (profTabs.innerHTML !== tabs) profTabs.innerHTML = tabs;
        const data = store.detail(peopleId(p));
        const sig = 'list|' + peopleId(p) + '|' + (data ? data.updated : 0) + '|' + postMutVer;
        if (profList.dataset.sig !== sig) {
          const ctx = { settings, now: Date.now(), viewer, expanded, originals };
          const st = profScroll.scrollTop;
          profList.innerHTML = data ? data.blocks.map((b) => R.block(b, ctx, null)).join('') : '';
          profList.dataset.sig = sig;
          profPager.drawn(profScroll.scrollTop - st);
        }
        if (p.listFailed && !data) profFoot.innerHTML = 'X Pro couldn’t open this list here. <a href="' + h(safeUrl('https://x.com/' + p.handle + '/' + p.list)) + '" target="_blank" rel="noopener noreferrer">Open on x.com</a>';
        else profFoot.textContent = !data ? 'Loading…' : data.blocks.length ? (profPager.busy() ? OLDER : '') : 'Nobody here.';
        return;
      }
      profHead.innerHTML = profileHead(u, p);
      profTabs.innerHTML = p.xpro
        ? tabsOf(p).map(([id, label]) => '<button class="pf-tab" type="button" role="tab" aria-selected="' + (p.tab === id) + '" data-cmd="prof-tab" data-tab="' + id + '">' + label + '</button>').join('')
        : '';
      const l = profileList(p, pr);
      if (profList.dataset.sig !== p.tab + '|' + l.html.length + '|' + (pr ? pr.id : '')) {
        const at = rowsAt(profList);
        const st = profScroll.scrollTop;
        profList.innerHTML = l.html;
        rowsTo(profList, at);
        fitFolds(profList);
        profList.dataset.sig = p.tab + '|' + l.html.length + '|' + (pr ? pr.id : '');
        profPager.drawn(profScroll.scrollTop - st);
      }
      profFoot.textContent = l.foot || (l.html && profPager.busy() ? OLDER : '');
      profBox.setAttribute('aria-label', (u.name || p.handle) + ', profile');
    }

    async function profFollow(want) {
      const p = prof;
      const u = p && store.profile(p.handle);
      if (!u) return;
      p.confirm = null;
      const flip = (on) => {
        u.following = on;
        if (u.followers != null) u.followers = Math.max(0, u.followers + (on ? 1 : -1));
        markFollowing(u, on);
      };
      const hl = u.handle.toLowerCase();
      if (want) followsAsked.add(hl);
      flip(want);
      renderProfile();
      const r = await xpro.setFollowing(u.id, want).finally(() => followsAsked.delete(hl));
      if (r.requested) {
        // A protected account: not followed until they say so.
        flip(false);
        // X may have sent the profile again meanwhile: the copy of now.
        (store.profile(u.handle) || u).requested = true;
        toast('Asked to follow @' + u.handle, 'follow');
      } else if (!r.ok) {
        flip(!want);
        toast(want ? 'X Pro didn’t confirm the follow.' : 'X Pro didn’t confirm the unfollow.', 'warn');
      } else {
        followChanged(u, want);
        toast((want ? 'Following @' : 'Unfollowed @') + u.handle, 'follow');
      }
      renderProfile();
    }

    // Runs one item of X Pro’s More menu. Lists and Report open X Pro’s own
    // dialog: Sweeter steps aside until it closes (⌥X also returns).
    async function profMenuAction(text, opts) {
      const p = prof;
      if (!p) return;
      const r = await xpro.profileAction(p.handle, text, opts.confirm);
      if (!r.ok) return toast('X Pro didn’t do that. Try again in X Pro (⌥X).', 'warn');
      if (opts.dialog) {
        passthrough = true;
      closePalette();
        applySettings();
        const timer = setInterval(() => {
          if (!passthrough) return clearInterval(timer);
          if (!xpro.dialogOpen()) {
            clearInterval(timer);
            endPassthrough();
          }
        }, 400);
        return;
      }
      const u = store.profile(p.handle);
      if (u && opts.set) Object.assign(u, opts.set);
      if (u && opts.set && opts.set.following === false) followChanged(u, false);
      if (opts.done) toast(opts.done);
      renderProfile();
    }

    async function showProfileMenu(anchor) {
      const p = prof;
      if (!p) return;
      const items = (await xpro.readProfileMenu(p.handle)) || [];
      if (!prof || prof !== p) return;
      const find = (re) => items.find((i) => re.test(i.text));
      const handle = p.handle;
      const url = 'https://x.com/' + handle;
      const x = {
        reposts: find(/^Turn (off|on) reposts/i),
        lists: find(/^Add\/remove from Lists/i),
        mute: find(/^(Mute|Unmute)\b/i),
        remove: find(/^Remove this follower/i),
        block: find(/^(Block|Unblock) @/i),
        report: find(/^Report @/i),
      };
      const list = tidy([
        x.reposts ? { id: 'reposts', title: x.reposts.text, symbol: 'arrow.2.squarepath' } : null,
        x.lists ? { id: 'lists', title: 'Add or Remove from Lists…', symbol: 'list.bullet' } : null,
        { separator: true },
        { id: 'copy', title: 'Copy Link to Profile', symbol: 'link' },
        { id: 'web', title: 'Open on X', symbol: 'safari' },
        { id: 'share', title: 'Share…', symbol: 'square.and.arrow.up', share: url },
        { separator: true },
        x.mute ? { id: 'mute', title: x.mute.text, symbol: /^Unmute/i.test(x.mute.text) ? 'speaker.wave.2' : 'speaker.slash' } : null,
        x.remove ? { id: 'remove', title: 'Remove This Follower…', symbol: 'person.badge.minus' } : null,
        x.block ? { id: 'block', title: x.block.text + (/^Block/i.test(x.block.text) ? '…' : ''), symbol: 'hand.raised' } : null,
        x.report ? { id: 'report', title: x.report.text + '…', symbol: 'exclamationmark.bubble' } : null,
      ]);
      const run = (choice) => {
        switch (choice) {
          case 'reposts':
            return profMenuAction(x.reposts.text, { done: /off/i.test(x.reposts.text) ? 'Reposts from @' + handle + ' are off' : 'Reposts from @' + handle + ' are on' });
          case 'lists':
            return profMenuAction(x.lists.text, { dialog: true });
          case 'copy':
            return copyText(url, 'Link copied');
          case 'web':
            return openUrl(url);
          case 'mute': {
            const on = !/^Unmute/i.test(x.mute.text);
            return profMenuAction(x.mute.text, { set: { muting: on }, done: (on ? 'Muted @' : 'Unmuted @') + handle });
          }
          case 'remove':
            return profAsk('remove', x.remove.text);
          case 'block':
            if (/^Unblock/i.test(x.block.text)) return profMenuAction(x.block.text, { confirm: true, set: { blocking: false }, done: 'Unblocked @' + handle });
            return profAsk('block', x.block.text);
          case 'report':
            return profMenuAction(x.report.text, { dialog: true });
          default:
        }
      };
      if (native && native.menu) return native.menu({ items: list }).then((c) => c && run(c));
      // Share… needs the Mac app’s share sheet.
      pop.innerHTML = tidy(list.filter((it) => !it.share)).map((it) => (it.separator ? '<div class="psep" role="separator"></div>' : '<button type="button" role="menuitem" data-cmd="prof-menu" data-v="' + h(it.id) + '"><span class="pl2">' + h(it.title) + '</span></button>')).join('');
      pop.dataset.kind = 'profile';
      pop.__run = run;
      placePop(anchor);
    }

    // Unfollow, block, unblock and remove-follower ask first, inside the sheet.
    function profQuestion(kind, handle) {
      return {
        unfollow: ['Unfollow @' + handle + '?', 'Their posts will no longer show in your Home timeline.', 'Unfollow'],
        block: ['Block @' + handle + '?', 'They can’t follow you or see your posts, and you won’t see their posts.', 'Block'],
        unblock: ['Unblock @' + handle + '?', 'They can follow you and see your posts again.', 'Unblock'],
        remove: ['Remove @' + handle + ' as a follower?', 'They won’t be told. They can follow you again.', 'Remove'],
      }[kind];
    }
    // Unfollow, block, unblock and remove ask first: a sheet on the Mac
    // app’s window, or a bar inside the profile in Safari.
    function profAsk(kind, text) {
      const p = prof;
      if (!p) return;
      const q = profQuestion(kind, p.handle);
      const a = macAlert({ title: q[0], text: q[1], buttons: [q[2], 'Cancel'], destructive: true });
      p.confirm = { kind, text, native: !!a };
      if (!a) return renderProfile();
      a.then((r) => {
        if (prof !== p || !p.confirm || p.confirm.kind !== kind) return;
        if (r.button === 0) profConfirmed();
        else p.confirm = null;
      });
    }
    function profConfirmed() {
      const p = prof;
      if (!p || !p.confirm) return;
      const c = p.confirm;
      p.confirm = null;
      if (c.kind === 'unfollow') return profFollow(false);
      if (c.kind === 'block') return profMenuAction(c.text, { confirm: true, set: { blocking: true, following: false }, done: 'Blocked @' + p.handle });
      if (c.kind === 'remove') return profMenuAction(c.text, { confirm: true, set: { followedBy: false }, done: 'Removed @' + p.handle + ' as a follower' });
      if (c.kind === 'unblock') return profMenuAction('Unblock @' + p.handle, { confirm: true, set: { blocking: false }, done: 'Unblocked @' + p.handle });
    }

    function setProfileTab(tab) {
      if (!prof || prof.tab === tab) return;
      const p = prof;
      // X Pro's new design has no tab for the reader's own likes: x.com's,
      // in a window, and the tab here stays as it was.
      if (tab === 'likes' && !((p.offers && p.offers.tabs) || []).includes('likes')) return xPage('https://x.com/' + p.handle + '/likes');
      p.tab = tab;
      p.tabFailed = '';
      const t = PTABS.find((x) => x[0] === tab);
      if (t && p.xpro) {
        Promise.resolve(xpro.profileTab(p.handle, t[3] || t[1])).then(async (ok) => {
          if (ok !== false) await new Promise((r) => setTimeout(r, 9000));
          if (prof !== p || p.tab !== tab || !t[3]) return;
          p.tabFailed = tab;
          renderProfile();
        });
      }
      renderProfile();
    }

    // ---------- column management (Release 1) ----------

    const WIDTHS = [
      [300, 'Narrow'],
      [400, 'Medium'],
      [600, 'Wide'],
    ]; // X Pro’s own base widths, as Sweeter-only choices

    function applyWidth(c) {
      reportFit();
      const w = (settings.colWidths || {})[c.vid];
      c.el.classList.toggle('sized', !!w);
      if (w) c.el.style.setProperty('--w', w + 'px');
      else c.el.style.removeProperty('--w');
    }

    function setColWidth(vid, w) {
      const next = Object.assign({}, settings.colWidths);
      if (w) next[vid] = Math.round(Math.max(240, Math.min(800, w)));
      else delete next[vid];
      settings.colWidths = next;
      persist();
      const c = cols.get(vid);
      if (c) applyWidth(c);
      if (native) setTimeout(reportState, 0);
    }

    // Drag a column’s right edge to resize it; double-click it to reset.
    // Sweeter only: X Pro keeps its own three widths.
    colsEl.addEventListener('pointerdown', (e) => {
      const hnd = e.target.closest && e.target.closest('.rsz');
      if (!hnd || e.button !== 0) return;
      const colEl = hnd.closest('.col');
      if (!colEl || !cols.has(colEl.dataset.vid)) return;
      e.preventDefault();
      hnd.setPointerCapture(e.pointerId);
      const x0 = e.clientX;
      const w0 = colEl.getBoundingClientRect().width;
      let w = w0;
      let frame = 0;
      let moved = false;
      colEl.classList.add('sized', 'resizing');
      colEl.style.setProperty('--w', Math.round(w0) + 'px');
      const move = (ev) => {
        if (Math.abs(ev.clientX - x0) > 3) moved = true;
        w = Math.round(Math.max(240, Math.min(800, w0 + ev.clientX - x0)));
        if (!frame)
          frame = requestAnimationFrame(() => {
            frame = 0;
            colEl.style.setProperty('--w', w + 'px');
          });
      };
      // A click, or a cancelled drag, leaves the width as it was.
      const up = (ev) => {
        hnd.removeEventListener('pointermove', move);
        hnd.removeEventListener('pointerup', up);
        hnd.removeEventListener('pointercancel', up);
        cancelAnimationFrame(frame);
        colEl.classList.remove('resizing');
        const c = cols.get(colEl.dataset.vid);
        if (moved && ev.type === 'pointerup') setColWidth(colEl.dataset.vid, w);
        else if (c) applyWidth(c);
      };
      hnd.addEventListener('pointermove', move);
      hnd.addEventListener('pointerup', up);
      hnd.addEventListener('pointercancel', up);
    });
    // Drag an X Pro column by its title bar, or its icon in the sidebar, to
    // move it: X Pro gets the new order, as with Move Left and Right, so
    // every device follows. Views and merged columns ride along after their
    // column. The others slide aside to show where it lands. Let go, it
    // glides into that place and is done there; X Pro gets its keys only
    // then, so its work never holds up the glide. They stay there until X
    // Pro has the new order (or slide back when it doesn't take it). A press
    // that doesn’t move stays a click.
    let colDragEnd = 0;
    let colDragCancel = null; // while a drag is on: Esc ends it (onWindowKey)
    let dropHold = null; // after a drop, until X Pro's order is drawn
    const EDGE = 48; // near an edge of the deck, the columns scroll
    const PACE = 1100; // px a second, with the pointer at the edge itself
    // How long a glide of d px takes: a short way is quick, a long one no rush.
    const glideMs = (d) => (reduceMotion.matches ? 0 : Math.round(Math.min(420, 240 + Math.abs(d) * 0.3)));
    function glide(d) {
      const ms = glideMs(d);
      app.style.setProperty('--glide', ms + 'ms');
      return ms + 20;
    }
    // With columns that snap, an edge may have scrolled the deck off its stop:
    // it goes to the nearest one as the column lands, not in a jump when
    // snapping comes back. True when it has some way to go.
    function toStop() {
      if (!settings.snap) return false;
      const x = colsEl.scrollLeft;
      const most = colsEl.scrollWidth - colsEl.clientWidth;
      if (x >= most - 1) return false;
      let best = null;
      for (const c of shown()) {
        const el = (cols.get(c.vid) || {}).el;
        if (!el || !el.offsetWidth) continue;
        const d = parseFloat((/translateX\((.*)px\)/.exec(el.style.transform) || [])[1]) || 0;
        const at = Math.min(most, el.offsetLeft - (el.offsetParent === colsEl ? 0 : colsEl.offsetLeft) + d);
        if (best === null || Math.abs(at - x) < Math.abs(best - x)) best = at;
      }
      if (best === null || Math.abs(best - x) < 1) return false;
      colsEl.scrollTo({ left: best, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      return true;
    }
    // `now`: the new order is being drawn, so nothing slides. Until it is
    // done no other drag starts.
    function releaseDrop(now) {
      const hold = dropHold;
      if (!hold || (hold.going && !now)) return;
      const done = () => {
        if (dropHold !== hold) return;
        dropHold = null;
        app.classList.remove('settling');
        for (const el of hold.els) el.classList.remove('landing');
        heldTabs(false);
      };
      if (now) {
        for (const el of hold.els) el.style.transform = '';
        return done();
      }
      hold.going = true;
      const ms = glide(hold.far);
      for (const el of hold.els) el.style.transform = '';
      setTimeout(done, !hold.down && toStop() ? Math.max(ms, 500) : ms);
    }
    // `strip` holds the handles' columns or icons, `elOf` finds one by its
    // view id, and `down` is true for the sidebar, which runs top to bottom.
    function dragMove(e, c, hnd, strip, elOf, down) {
      if (!c || c.view || c.merge || dropHold || colDragCancel || removing.has(c.vid) || actingAs(c.vid) !== null || !removable(mapOf(c))) return;
      e.preventDefault();
      hnd.setPointerCapture(e.pointerId);
      const x0 = e.clientX;
      const y0 = e.clientY;
      const scroll0 = strip.scrollLeft;
      let p = down ? y0 : x0;
      let on = false;
      let target = null;
      let frame = 0;
      let slot = 0; // where the lifted one lands, from its own place
      let off = 0; // where it is now, from there too
      let last = 0; // when the deck last scrolled at an edge
      const gap = parseFloat(getComputedStyle(strip)[down ? 'rowGap' : 'columnGap']) || 0;
      const touched = new Set();
      const shift = (el, d) => {
        touched.add(el);
        el.style.transform = d ? (down ? 'translateY(' : 'translateX(') + d + 'px)' : '';
      };
      // Each X Pro column with the views or merged column that follow it
      // (buildLayout puts them right after it), as far as they are on
      // screen, in order. A hidden column whose view shows still owns that
      // view’s place; a follower of one that can’t move has none. Offsets
      // leave the slide's own transforms out, but are whole pixels; `size`
      // is exact, so a slot is just where the new order will draw it.
      const spans = () => {
        const out = [];
        let cur = null;
        for (const x of layout) {
          if (!x.view && !x.merge) {
            cur = x.m && x.m.id && !removing.has(x.vid) ? { e: x, els: [], from: Infinity, to: -Infinity, size: -gap } : null;
            if (cur) out.push(cur);
          }
          const el = cur && elOf(x.vid);
          const size = el && el.isConnected ? (down ? el.offsetHeight : el.offsetWidth) : 0;
          if (!size) continue;
          const at = down ? el.offsetTop : el.offsetLeft;
          cur.els.push(el);
          cur.from = Math.min(cur.from, at);
          cur.to = Math.max(cur.to, at + size);
          // (An icon is whole pixels, and smaller while it is pressed.)
          cur.size += (down ? size : el.getBoundingClientRect().width) + gap;
        }
        return out.filter((sp) => sp.els.length);
      };
      const place = () => {
        frame = 0;
        if (!on) return;
        const box = strip.getBoundingClientRect();
        // Faster the nearer the edge, and as fast on any display.
        const edge = down ? 0 : p < box.left + EDGE ? -Math.min(1, (box.left + EDGE - p) / EDGE) : p > box.right - EDGE ? Math.min(1, (p - box.right + EDGE) / EDGE) : 0;
        const t = performance.now();
        if (edge) {
          const step = edge * PACE * (last ? Math.min(50, t - last) / 1000 : 0.016);
          strip.scrollLeft += Math.sign(step) * Math.max(1, Math.round(Math.abs(step)));
        }
        last = edge ? t : 0;
        const all = spans();
        const a = all.findIndex((s) => s.e.vid === c.vid);
        if (a < 0) return end(null);
        const me = all[a];
        const others = all.filter((s) => s !== me);
        // The pointer, in the offsets' own coordinates.
        const par = me.els[0].offsetParent || strip;
        const pr = par.getBoundingClientRect();
        const at = down ? p - pr.top - par.clientTop : p - pr.left - par.clientLeft + strip.scrollLeft;
        const k = others.filter((s) => (s.from + s.to) / 2 < at).length;
        target = k === a ? null : k < a ? others[k].e : others[k - 1].e;
        const size = me.size + gap;
        slot = 0;
        others.forEach((s, i) => {
          const d = i >= a && i < k ? -size : i < a && i >= k ? size : 0;
          if (d) slot -= Math.sign(d) * (s.size + gap);
          for (const el of s.els) shift(el, d);
        });
        off = p - (down ? y0 : x0) + (down ? 0 : strip.scrollLeft - scroll0);
        for (const el of me.els) {
          el.classList.add('lifted');
          shift(el, off);
        }
        if (edge) frame = requestAnimationFrame(place);
      };
      const move = (ev) => {
        p = down ? ev.clientY : ev.clientX;
        if (!on) {
          if (Math.abs(ev.clientX - x0) < 6 && Math.abs(ev.clientY - y0) < 6) return;
          on = true;
          closePop();
          if (down) heldTabs(true);
          app.classList.add('reordering');
        }
        if (!frame) frame = requestAnimationFrame(place);
      };
      const end = (ev) => {
        hnd.removeEventListener('pointermove', move);
        hnd.removeEventListener('pointerup', end);
        hnd.removeEventListener('pointercancel', end);
        hnd.removeEventListener('lostpointercapture', end);
        // The last move may not be placed yet.
        if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
          if (ev && ev.type === 'pointerup') place();
          cancelAnimationFrame(frame);
        }
        colDragCancel = null;
        if (!on) return;
        on = false;
        colDragEnd = Date.now();
        const to = ev && ev.type === 'pointerup' ? target : null;
        app.classList.remove('reordering');
        app.classList.add('settling');
        // Its lift goes as it glides, and it stays above the ones it passes.
        const mine = Array.from(touched).filter((el) => el.classList.contains('lifted'));
        for (const el of mine) el.classList.replace('lifted', 'landing');
        const hold = (dropHold = { els: touched, going: false, far: to ? slot : off, down });
        if (!to) return releaseDrop(false);
        setFocus(c.vid);
        const ms = glide(slot - off);
        for (const el of mine) shift(el, slot);
        if (!down) toStop();
        const back = () => dropHold === hold && releaseDrop(false);
        setTimeout(() => {
          // Let go meanwhile (X Pro's columns changed), and another drag is
          // on: that one counts.
          if (dropHold !== hold && (dropHold || colDragCancel)) return;
          // Taken: drawing the new order lets go of them (remap). Should that
          // not come, they don't wait for ever.
          Promise.resolve(moveTo(c, to, true)).then((r) => (r && r.ok ? setTimeout(back, 3000) : back()), back);
        }, ms);
      };
      // Esc puts it back where it was.
      colDragCancel = () => {
        if (!on) return false;
        end(null);
        return true;
      };
      hnd.addEventListener('pointermove', move);
      hnd.addEventListener('pointerup', end);
      hnd.addEventListener('pointercancel', end);
      hnd.addEventListener('lostpointercapture', end);
    }
    let stopWindowDrag = null;
    function startWindowDrag(e, isHeader) {
      if (!native || !native.windowDrag || e.button !== 0 || e.ctrlKey) return;
      if (stopWindowDrag) stopWindowDrag();
      const pid = e.pointerId;
      const x0 = e.clientX;
      const y0 = e.clientY;
      const stop = () => {
        if (stopWindowDrag === stop) stopWindowDrag = null;
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        window.removeEventListener('blur', stop);
      };
      const up = (ev) => {
        if (ev.pointerId === pid) stop();
      };
      const move = (ev) => {
        if (ev.pointerId !== pid) return;
        if ((ev.buttons & 1) === 0) return stop();
        if (Math.abs(ev.clientX - x0) < 5 && Math.abs(ev.clientY - y0) < 5) return;
        stop();
        if (isHeader) colDragEnd = Date.now();
        native.windowDrag();
      };
      stopWindowDrag = stop;
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
      window.addEventListener('blur', stop);
    }
    colsEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.ctrlKey) return;
      if (e.target === colsEl || (e.target.closest && e.target.closest('.nocols') && !e.target.closest('button, a, input'))) {
        startWindowDrag(e, false);
        return;
      }
      const head = e.target.closest && e.target.closest('.col > .ch');
      if (!head || e.target.closest('button, input')) return;
      const c = cols.get(head.parentElement.dataset.vid);
      if (c && !c.view && !c.merge && !dropHold && !colDragCancel && !removing.has(c.vid) && actingAs(c.vid) === null && removable(mapOf(c))) {
        dragMove(e, c, head, colsEl, (vid) => (cols.get(vid) || {}).el, false);
      } else {
        startWindowDrag(e, true);
      }
    });
    tabsEl.addEventListener('pointerdown', (e) => {
      const tab = e.target.closest && e.target.closest('.tab[data-vid]');
      if (!tab || e.button !== 0 || e.ctrlKey) return;
      dragMove(e, cols.get(tab.dataset.vid), tab, tabsEl, (vid) => tabsEl.querySelector('.tab[data-vid="' + CSS.escape(vid) + '"]'), true);
    });
    colsEl.addEventListener('dblclick', (e) => {
      const hnd = e.target.closest && e.target.closest('.rsz');
      if (!hnd) return;
      e.stopPropagation();
      setColWidth(hnd.closest('.col').dataset.vid, 0);
    });

    // The column menu: “…” on the header, or right-click a header or tab.
    function columnMenu(c) {
      const s = store.get(c.key);
      const m = mapOf(c);
      const w = (settings.colWidths || {})[c.vid] || 0;
      const on = filterIds(c);
      const collapsed = modeOf(c.vid) === 'collapsed';
      const cleared = !!(settings.colCleared || {})[c.vid];
      const own = removable(m) && !removing.has(c.vid); // X Pro shows it and its model names it
      const local = !!(c.view || c.merge);
      const me = entryOf(c.vid);
      const others = layout.filter((x) => x.vid !== c.vid && mergeable(x));
      const mine = actingAs(c.vid) === null;
      const health = healthLine(c);
      const items = [
        health ? { id: 'health', title: health, enabled: false, label: true } : null,
        health ? { separator: true } : null,
        { id: 'read', title: 'Mark All as Read', symbol: 'checkmark.circle' },
        { id: 'find', title: 'Find in Column…', symbol: 'magnifyingglass', main: true },
        s && s.kind !== 'people' ? { id: 'filters', title: 'Filters', symbol: 'line.3.horizontal.decrease.circle', children: filterList(c).map((f) => ({ id: 'f:' + f.id, title: f.name, checked: on.includes(f.id) })).concat([{ separator: true }, { id: 'fclear', title: 'Clear Filters', enabled: on.length > 0 }]) } : null,
        { separator: true },
        { id: 'width', title: 'Width', symbol: 'arrow.left.and.right', children: WIDTHS.map(([n, label]) => ({ id: 'w:' + n, title: label, checked: w === n })).concat([{ separator: true }, { id: 'w:0', title: 'Default Width', checked: !w }, { id: 'equal', title: 'Make All Columns Equal', checked: settings.fit === 'equal' && !Object.keys(settings.colWidths || {}).length }]) },
        { id: 'look', title: 'Icon & Color…', symbol: 'paintpalette', main: true },
        { id: 'media', title: 'Media', symbol: 'photo', children: [['', 'As in Settings'], ['full', 'A Row, Like X'], ['cropped', 'Cropped Grid'], ['small', 'Small'], ['none', 'None']].map(([v, label]) => ({ id: 'm:' + v, title: label, checked: ((settings.colMedia || {})[c.vid] || '') === v })) },
        s && s.kind === 'notifications' ? { id: 'digest', title: 'Digest Likes and Reposts', symbol: 'square.stack.3d.up', checked: !!(settings.colDigest || {})[c.vid] } : null,
        s && s.kind !== 'notifications' && s.kind !== 'people' ? { id: 'grid', title: (settings.colGrid || {})[c.vid] ? 'Show as Posts' : 'Show as Media Grid', symbol: 'square.grid.3x3' } : null,
        { id: 'rename', title: 'Rename…', symbol: 'pencil', main: true },
        { id: 'collapse', title: collapsed ? 'Expand' : 'Collapse', symbol: collapsed ? 'arrow.up.left.and.arrow.down.right' : 'arrow.down.right.and.arrow.up.left' },
        { id: 'hide', title: 'Hide Column', symbol: 'eye.slash' },
        { id: 'popout', title: 'Open in New Window', symbol: 'macwindow.badge.plus' },
        { id: 'groups', title: 'Groups', symbol: 'rectangle.3.group', children: deckGroups().map((g) => ({ id: 'gi:' + g.id, title: g.name, checked: g.vids.includes(c.vid) })).concat([{ separator: true }, { id: 'gnew1', title: 'New Group With This Column…', main: true }]) },
        c.merge ? null : { id: 'dup', title: 'Duplicate as View', symbol: 'square.on.square' },
        c.view ? { id: 'rmview', title: 'Remove View', symbol: 'minus.square', main: true } : null,
        mergeable(me) && others.length ? { id: 'mergeWith', title: 'Merge With', symbol: 'arrow.triangle.merge', children: others.map((x) => ({ id: 'mw:' + x.vid, title: menuTitleOf(x.vid) })) } : null,
        c.merge ? { id: 'msrc', title: 'Merged Columns', symbol: 'arrow.triangle.merge', children: layout.filter((x) => mergeable(x)).map((x) => ({ id: 'ms:' + x.key, title: menuTitleOf(x.vid), checked: c.merge.srcs.includes(x.key) })).concat(c.merge.srcs.filter((k) => !mappingFor(k)).map((k) => ({ id: 'ms:' + k, title: clipTitle(store.get(k) ? columnTitle(k, store.get(k)) : k) + ' (not in this deck)', checked: true }))) } : null,
        c.merge ? { id: 'unmerge', title: 'Unmerge', symbol: 'minus.square', main: true } : null,
        { separator: true },
        cleared ? { id: 'uncleared', title: 'Show Cleared Posts', symbol: 'arrow.uturn.backward' } : { id: 'clear', title: 'Clear', symbol: 'clear' },
        native ? { id: 'alerts', title: 'Alerts', symbol: 'bell.badge', children: [['off', 'Off'], ['banner', 'Banner'], ['sound', 'Banner and Sound']].map(([v, label]) => ({ id: 'a:' + v, title: label, checked: alertOf(c) === v })) } : null,
        { separator: true },
        { id: 'note', title: 'These change X Pro on all your devices:', enabled: false, label: true },
        { id: 'add', title: 'Add Column…', symbol: 'plus.rectangle.on.rectangle', main: true },
        local ? null : { id: 'left', title: 'Move Left', symbol: 'arrow.left', enabled: own && mine && neighbor(c, -1) != null },
        local ? null : { id: 'right', title: 'Move Right', symbol: 'arrow.right', enabled: own && mine && neighbor(c, 1) != null },
        local || (s && s.kind === 'list') ? null : { id: 'xrename', title: 'Rename in X Pro…', symbol: 'pencil.line', enabled: own && mine, main: true },
        local || !xpro.canClear(m) ? null : { id: 'xclear', title: 'Clear in X Pro Too…', symbol: 'clear', enabled: own && mine, main: true },
        !local && m && m.col && m.col.cleared ? { id: 'xlatest', title: 'Show Latest Posts in X Pro', symbol: 'arrow.uturn.backward', enabled: own && mine } : null,
        !local && s && s.kind === 'search' ? { id: 'xsearch', title: 'Edit Search…', symbol: 'magnifyingglass', enabled: own && mine, main: true } : null,
        !local && s && s.kind === 'search' && searchList('searchSaved').length ? { id: 'xsaved', title: 'Saved Searches', symbol: 'bookmark', enabled: own && mine, children: searchList('searchSaved').map((q, i) => ({ id: 'xs:' + i, title: clipTitle(q), checked: q === searchQuery(c.key), enabled: own && mine })) } : null,
        local ? null : { id: 'xcopy', title: 'Make a Copy in X Pro', symbol: 'plus.square.on.square', enabled: own && mine },
        !local && s && s.kind === 'list' ? { id: 'xconvert', title: 'Convert to Search Column…', symbol: 'magnifyingglass', enabled: own && mine, main: true } : null,
        local || decksNow().all.length < 2 ? null : { id: 'xmove', title: 'Move to Deck', symbol: 'rectangle.portrait.and.arrow.right', children: decksNow().all.filter((d) => !decksNow().act || d.id !== decksNow().act.id).map((d) => ({ id: 'xm:' + d.id, title: (d.icon ? d.icon + '  ' : '') + (d.title || 'Untitled'), enabled: own && mine, main: true })) },
        !local && s && s.kind === 'list' ? { id: 'xreport', title: 'Report List in X Pro…', symbol: 'exclamationmark.bubble', enabled: own && mine, main: true } : null,
        // X Pro has no list editor of its own: x.com's.
        s && s.kind === 'list' && s.listId && listMine(s.listId) ? { id: 'xlistedit', title: 'Edit List on x.com…', symbol: 'pencil' } : null,
        s && s.kind === 'list' && s.listId ? { id: 'xlistmembers', title: 'List Members on x.com…', symbol: 'person.2' } : null,
        s && s.kind === 'notifications' ? { id: 'nsettings', title: 'Notification Settings…', symbol: 'gear' } : null,
        local ? null : { id: 'remove', title: 'Remove “' + menuTitleOf(c.vid) + '”…', symbol: 'minus.rectangle', enabled: removable(m) && !removing.has(c.vid) && mine, main: true },
      ];
      const run = (choice) => {
        if (!choice) return;
        if (choice === 'read') return markAllRead(c);
        if (choice === 'find') return openFind(c);
        if (choice === 'fclear') return setFilters(c, []);
        if (choice.startsWith('f:')) return toggleFilter(c, choice.slice(2));
        if (choice.startsWith('w:')) return setColWidth(c.vid, Number(choice.slice(2)));
        if (choice === 'equal') return equalWidths();
        if (choice === 'look') return openIconPicker(c);
        if (choice.startsWith('i:')) return setOwn('colIcons', c.vid, choice.slice(2));
        if (choice.startsWith('t:')) return setOwn('colTints', c.vid, choice.slice(2));
        if (choice === 'rename') return startRename(c);
        if (choice.startsWith('m:')) {
          setOwn('colMedia', c.vid, choice.slice(2));
          c.full = true;
          return renderColumn(c, false);
        }
        if (choice === 'grid') {
          setOwn('colGrid', c.vid, (settings.colGrid || {})[c.vid] ? '' : true);
          c.scroll.scrollTop = 0;
          return renderColumn(c, false);
        }
        if (choice === 'collapse') return setMode(c.vid, collapsed ? null : 'collapsed');
        if (choice === 'hide') return setMode(c.vid, 'hidden');
        if (choice === 'popout') return popOut(c);
        if (choice.startsWith('gi:')) return toggleInGroup(choice.slice(3), c.vid);
        if (choice === 'gnew1') return newGroup([c.vid]);
        if (choice === 'dup') return duplicateView(c);
        if (choice === 'rmview') return removeView(c.vid);
        if (choice.startsWith('mw:')) return createMerge(c, cols.get(choice.slice(3)));
        if (choice.startsWith('ms:')) return setMergeSource(c.vid, choice.slice(3), !c.merge.srcs.includes(choice.slice(3)));
        if (choice === 'unmerge') return removeMerge(c.vid);
        if (choice === 'clear') return clearCol(c, true);
        if (choice === 'digest') {
          const d = Object.assign({}, settings.colDigest || {});
          if (d[c.vid]) delete d[c.vid];
          else d[c.vid] = true;
          settings.colDigest = d;
          persist();
          c.full = true;
          renderColumn(c, false);
          redrawPopFor(c.vid);
          return toast(d[c.vid] ? 'Likes and reposts of a post, one row an hour' : 'Every notification, as X sends it', 'info');
        }
        if (choice === 'uncleared') return clearCol(c, false);
        if (choice.startsWith('a:')) return setAlert(c, choice.slice(2));
        if (choice === 'add') return openAddSheet();
        if (choice === 'remove') return removeColumnAsk(c.vid, false);
        if (choice === 'left' || choice === 'right') return moveBy(c, choice === 'left' ? -1 : 1);
        if (choice === 'xrename') return startRename(c, true);
        if (choice === 'xclear') return clearInXPro(c);
        if (choice === 'xlatest') return xproOp(() => xpro.showLatestInXPro(m.id), 'Showing the latest posts again in X Pro');
        if (choice === 'xsearch') return editSearch(c);
        if (choice.startsWith('xs:')) {
          const q = searchList('searchSaved')[Number(choice.slice(3))];
          return q && runSavedSearch(c, q);
        }
        if (choice === 'xcopy') return xproOp(() => xpro.makeCopy(m.id), 'Copied in X Pro, on all your devices');
        if (choice === 'xconvert') return convertToSearch(c);
        if (choice.startsWith('xm:')) return moveToDeck(c, choice.slice(3));
        if (choice === 'xlistedit' && s && s.listId) return openUrl('https://x.com/i/lists/' + encodeURIComponent(s.listId) + '/info');
        if (choice === 'xlistmembers' && s && s.listId) return openUrl('https://x.com/i/lists/' + encodeURIComponent(s.listId) + '/members');
        if (choice === 'xreport') {
          if (refuseDelegated(c.vid)) return;
          if (pendingRemove) commitRemove(pendingRemove);
          let opened = null;
          return xproHandoff(async () => {
            const r = await xpro.openReportList(m.id);
            opened = r.opened;
            return r;
          }, () => xpro.dialogOpen(), () => {
            if (opened === 'opened') xpro.closeDrawer(m.id);
          });
        }
        if (choice === 'nsettings') return openUrl('https://x.com/settings/notifications');
      };
      return { items, run };
    }

    // The source a model-named column will have, from its key alone.
    function declared(key) {
      if (key.startsWith('conv:')) return { key, kind: 'conversation', title: 'Conversation' };
      if (key.startsWith('x:')) return { key, kind: 'placeholder', title: placeholderOf(key)[0] };
      if (key === 'home') return { key, kind: 'home', title: 'Home' };
      if (key === 'home-foryou') return { key, kind: 'home', title: 'For You' };
      if (key === 'mentions') return { key, kind: 'notifications', title: 'Mentions' };
      if (key.startsWith('notifications:')) return { key, kind: 'notifications', title: key === 'notifications:all' ? 'Notifications' : key.slice(14).replace(/^./, (x) => x.toUpperCase()) };
      if (/^list(top)?:/.test(key)) return { key, kind: 'list', title: 'List', listId: key.slice(key.indexOf(':') + 1) };
      if (key.startsWith('search:')) return { key, kind: 'search', title: key.split(':').slice(1, -1).join(':') };
      if (key === 'bookmarks') return { key, kind: 'bookmarks', title: 'Bookmarks' };
      if (key.startsWith('folder:')) return { key, kind: 'bookmarks', title: 'Bookmark folder' };
      if (key === 'communities') return { key, kind: 'community', title: 'Communities' };
      if (key.startsWith('community:')) return { key, kind: 'community', title: 'Community' };
      if (/^(verified)?followers:/.test(key)) return { key, kind: 'people', title: key.startsWith('verified') ? 'Verified followers' : 'Followers' };
      if (key.startsWith('following:')) return { key, kind: 'people', title: 'Following' };
      if (key.startsWith('user:')) return { key, kind: 'user', title: 'Profile' };
      if (key.startsWith('quotes:')) return { key, kind: 'quotes', title: 'Quotes' };
      if (key.startsWith('hidden:')) return { key, kind: 'hidden', title: 'Hidden replies' };
      if (key.startsWith('history:')) return { key, kind: 'history', title: 'Edit history' };
      return null;
    }

    // ---------- X Pro column operations (Release 2) ----------

    const XOP_FAIL = {
      busy: 'Another column change is still running. Try again in a moment.',
      delegated: 'That column acts as another account in X Pro, so nothing changed.',
      nohandle: 'X Pro shows no handle to move that column. Nothing changed.',
      nomove: 'X Pro didn’t move the column. Nothing changed.',
      nooptions: 'X Pro’s column options didn’t open. Nothing changed.',
      norename: 'X Pro can’t rename that kind of column.',
      nocopy: 'X Pro shows no “Make a copy” for that column.',
      noconvert: 'X Pro can’t convert that column.',
      nodeck: 'X Pro’s Move list doesn’t show that deck.',
      ambiguous: 'Two decks share that name. Move it in X Pro (⌥X).',
      noclear: 'X Pro can’t clear that kind of column.',
      notcleared: 'That column isn’t cleared in X Pro.',
      nostack: 'X Pro has nothing open there to make a column of.',
    };
    async function xproOp(fn, done) {
      const r = await runColumnOp(fn);
      if (r.ok) {
        if (done) toast(done);
      } else toast(XOP_FAIL[r.reason] || 'X Pro didn’t do that. Nothing changed.', 'warn');
      return r;
    }
    // The next X Pro column Sweeter shows, to the left or right.
    function neighbor(c, dir) {
      const own = layout.filter((e) => !e.view && e.m && e.m.id && !removing.has(e.vid));
      const i = own.findIndex((e) => e.vid === c.vid);
      const n = own[i + dir];
      return i < 0 || !n ? null : n;
    }
    // Move Left / Right: past the neighbor Sweeter shows (X Pro may hold
    // columns Sweeter does not show between them, so count X Pro’s own).
    function moveBy(c, dir) {
      moveTo(c, neighbor(c, dir));
    }
    // To the place of n, another X Pro column (a drag ends here too, and
    // waits for the answer; `placed`: the column is seen in its new place
    // already, so nothing scrolls to it or points it out).
    function moveTo(c, n, placed) {
      if (refuseDelegated(c.key)) return;
      const m = mapOf(c);
      if (!m || !n || !n.m || n.vid === c.vid || !removable(m)) return;
      const order = xpro.wrappers().map((w) => w.id);
      const a = order.indexOf(m.id);
      const b = order.indexOf(n.m.id);
      if (a < 0 || b < 0) return toast('X Pro hasn’t shown both columns yet.', 'warn');
      return xproOp(async () => {
        const r = await xpro.moveColumn(m.id, b - a);
        return r.ok ? { ok: true, id: m.id, placed } : r;
      });
    }
    function clearInXPro(c) {
      const m = mapOf(c);
      if (!m || refuseDelegated(c.key)) return;
      if (pendingRemove) commitRemove(pendingRemove);
      showConfirm('Clear “' + titleOf(c.vid) + '” in X Pro on all your devices too?', 'Clear', () => {
        const r = xpro.clearInXPro(m.id);
        if (!r.ok) return toast(XOP_FAIL[r.reason] || 'X Pro didn’t clear it.', 'warn');
        clearCol(c, true, true);
        // X Pro empties its own column too, so Sweeter shows the same.
        for (const v of cols.values()) if (v !== c && v.view && (entryOf(v.vid) || {}).base === c.vid && !(settings.colCleared || {})[v.vid]) clearCol(v, true, true);
        toast('Cleared in X Pro too');
      });
    }
    // Hand X Pro the screen for one of its own dialogs or drawers; Sweeter
    // comes back when it closes (or on ⌥X).
    async function xproHandoff(start, stillOpen, onEnd) {
      closePop();
      passthrough = true;
      closePalette();
      applySettings();
      let r;
      try {
        r = await start();
      } catch (e) {
        r = false;
      }
      if (!r || r.ok === false) {
        endPassthrough();
        return toast((r && r.msg) || 'X Pro didn’t open that. Nothing changed.', 'warn');
      }
      const t0 = Date.now();
      const timer = setInterval(() => {
        if (!passthrough) return clearInterval(timer);
        if (Date.now() - t0 > 1200 && !stillOpen()) {
          clearInterval(timer);
          endPassthrough();
          if (onEnd) onEnd();
        }
      }, 400);
    }
    // Convert to search: the list column becomes a search of that list, on
    // every device. X Pro offers “Change back” for a few seconds.
    function convertToSearch(c) {
      const m = mapOf(c);
      if (!m || refuseDelegated(c.key)) return;
      if (pendingRemove) commitRemove(pendingRemove);
      showConfirm('Convert “' + titleOf(c.vid) + '” to a search column on all your devices? The list column is replaced.', 'Convert', async () => {
        const r = await xproOp(() => xpro.convertToSearch(m.id), null);
        if (r.ok) showUndo('Converted to a search column', () => {
          if (!xpro.changeBack()) toast('X Pro’s Change back is gone. Convert it back in X Pro (⌥X).', 'warn');
        }, 5000);
      });
    }
    // Move to Deck: X Pro makes the column anew in that deck, removes it
    // here, and shows that deck on every device.
    function moveToDeck(c, deckId) {
      const m = mapOf(c);
      const d = decksNow().all.find((x) => x.id === deckId);
      if (!m || !d || refuseDelegated(c.key)) return;
      if (pendingRemove) commitRemove(pendingRemove);
      const label = (d.icon || '') + (d.title || '');
      if (decksNow().all.filter((x) => (x.icon || '') + (x.title || '') === label).length > 1) return toast('Two decks share that name. Move it in X Pro (⌥X).', 'warn');
      showConfirm('Move “' + titleOf(c.vid) + '” to ' + (d.icon ? d.icon + ' ' : '') + '“' + d.title + '”? X Pro then shows that deck on all your devices.', 'Move', () => xproOp(() => xpro.moveToDeck(m.id, label), 'Moved to “' + d.title + '”'));
    }

    // Edit Search…: the add sheet’s search step, with this column’s query
    // and the cheat sheet. Save types it into X Pro’s own field and checks
    // X Pro saved it; if not, X Pro’s editor is handed over (with the old
    // query back in it when the text came out wrong) to finish there.
    const searchQuery = (key) => String(key || '').split(':').slice(1, -1).join(':');
    function editSearch(c) {
      const m = mapOf(c);
      if (!m || refuseDelegated(c.key)) return;
      if (addState && addState.step === 'busy') return;
      if (addState && addState.pickerId) xpro.removePicker(addState.pickerId);
      closePop();
      addState = { step: 'search', edit: { vid: c.vid, id: m.id, key: c.key }, q: searchQuery(c.key) };
      addBack.hidden = false;
      renderAdd();
      const q = addBody.querySelector('#add-q');
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }
    async function saveSearch(ed, q) {
      addState = { step: 'busy', label: 'Changing the search in X Pro…', editing: true };
      renderAdd();
      const deckCol = () => {
        for (const d of store.decks.decks()) for (const col of d.columns || []) if (String(col.id) === String(ed.id)) return col;
        return null;
      };
      const savedQ = () => {
        const col = deckCol();
        return col ? new URLSearchParams((col.pathname || '').split('?')[1] || '').get('q') : null;
      };
      let opened = null;
      const r = await runColumnOp(async () => {
        const t = await xpro.editSearch(ed.id, q);
        opened = t.opened || null;
        if (!t.ok) return t;
        for (let i = 0; i < 40 && savedQ() !== q; i++) await new Promise((res) => setTimeout(res, 150));
        // The id: runColumnOp remaps at once (the column’s key is the query)
        // and shows the column.
        return savedQ() === q ? { ok: true, id: ed.id } : { ok: false, reason: 'nochange' };
      });
      addState = null;
      addBack.hidden = true;
      if (r.ok) {
        if (opened === 'opened' && xpro.drawerOpen(ed.id)) xpro.closeDrawer(ed.id);
        return toast('Search changed');
      }
      // X Pro’s editor, open (with the new text, or the old query when the
      // text came out wrong).
      toast('X Pro didn’t take the change from Sweeter. Finish it in X Pro’s editor.', 'warn');
      xproHandoff(() => (xpro.drawerOpen(ed.id) ? { ok: true } : xpro.openSearchEditor(ed.id)), () => xpro.drawerOpen(ed.id));
    }
    // Open as Column: the conversation open in this column becomes a column.
    async function conversationToColumn(c) {
      if (!c || !c.detail) return;
      if (c.detail.failed) return toast('X Pro doesn’t have this open, so nothing changed.', 'warn');
      const m = detailMap(c);
      if (refuseDelegated((m && m.key) || c.key)) return;
      const id = c.detail.id;
      const r = await xproOp(() => (c.detail && c.detail.list ? xpro.listToColumn(m) : xpro.conversationToColumn(m, id)), null);
      if (r.ok) {
        // X Pro closed that stack level itself, and the rest is closed too.
        dropDetail(c);
        toast('Opened as a column');
      }
    }

    // ---------- decks ----------

    function decksNow() {
      const all = store.decks.decks();
      const act = store.decks.activeDeck();
      return { all, act, pinned: all.filter((d) => d.pinned) };
    }
    let paintedDeck = null;
    function paintDeck() {
      const { act } = decksNow();
      deckEl.hidden = !act;
      if (!act) {
        pushSidebarSoon();
        return;
      }
      // Another deck than the last one painted (not the first): fit the
      // window to it (Mac app), if it shows another number of columns.
      if (paintedDeck && act.id !== paintedDeck) {
        // A switch before the last one settled still compares with the
        // deck it started from.
        if (!fitApplyPending) {
          fitFromCount = fitCount;
          fitSwitchFit = false;
        }
        fitDeckUntil = Date.now() + 5000;
        reportFit();
      }
      paintedDeck = act.id;
      deckEl.textContent = act.icon || '★';
      deckEl.title = 'Deck: ' + (act.title || 'Untitled') + ' (click for decks)';
      deckEl.setAttribute('aria-label', deckEl.title);
      pushSidebarSoon();
    }
    // A deck change waits for any column change, and drops the Add
    // sheet’s placeholder column first (it belongs to this deck).
    let deckPrep = false;
    function deckBusy() {
      if (colOp || deckPrep || passthrough || (addState && addState.step === 'busy')) {
        toast('Finish the column change first.', 'info');
        return true;
      }
      if (addState) closeAddSheet();
      return false;
    }
    async function switchDeckTo(d) {
      const { act } = decksNow();
      if (!d || (act && act.id === d.id) || deckBusy()) return;
      if (!d.pinned) return xproHandoff(() => ({ ok: xpro.manageDecks() }), () => xpro.deckDialogOpen());
      // A deck switch ends a pending removal’s undo window, in X Pro too.
      if (pendingRemove) await commitRemove(pendingRemove);
      const r = xpro.switchDeck(d.title);
      if (!r.ok) return toast(r.reason === 'ambiguous' ? 'Two decks share that name. Switch in X Pro (⌥X).' : 'X Pro shows no button for that deck.', 'warn');
      toast('Deck: ' + (d.icon ? d.icon + ' ' : '') + d.title, 'decks');
    }
    function showDeckMenu(anchor) {
      const { all, act } = decksNow();
      const items = all.map((d, i) => ({ id: 'd:' + d.id, title: (d.icon ? d.icon + '  ' : '') + (d.title || 'Untitled') + (d.pinned ? '' : ' (unpinned)'), checked: !!act && act.id === d.id, key: i < 9 ? String(i + 1) : '', mods: ['option', 'command'] }));
      for (const it of items) it.kbd = it.key ? '⌥⌘' + it.key : '';
      items.push({ id: 'overview', title: 'All Decks…', symbol: 'rectangle.3.group' });
      items.push({ separator: true }, { id: 'new', title: 'New Deck…', symbol: 'plus.square.on.square' }, { id: 'edit', title: 'Edit Deck…', symbol: 'pencil' }, { id: 'manage', title: 'Manage Decks…', symbol: 'square.stack' });
      // Groups of this deck’s columns (Sweeter only).
      const gs = deckGroups();
      const allGroups = settings.groups || [];
      const g = activeGroup();
      items.push({ separator: true }, { id: 'groupsLabel', title: 'Groups (Sweeter only)', enabled: false, label: true });
      items.push({ id: 'g:', title: 'All Columns', checked: !g, key: '0', mods: ['control', 'command'], kbd: '⌃⌘0' });
      gs.forEach((x, i) => items.push({ id: 'g:' + x.id, title: x.name + ' (' + x.vids.filter((v) => cols.has(v)).length + ')', checked: !!g && g.id === x.id, key: i < 9 ? String(i + 1) : '', mods: ['control', 'command'], kbd: i < 9 ? '⌃⌘' + (i + 1) : '' }));
      items.push({ id: 'gnew', title: 'New Group From These Columns…', symbol: 'rectangle.stack.badge.plus' });
      if (g) items.push({ id: 'gren', title: 'Rename “' + g.name + '”…', symbol: 'pencil' }, { id: 'gdel', title: 'Delete “' + g.name + '”', symbol: 'trash' });
      const run = (v) => {
        if (!v) return;
        if (v.startsWith('d:')) return switchDeckTo(all.find((d) => d.id === v.slice(2)));
        if (v === 'overview') return openOverview();
        if (v.startsWith('g:')) return setGroup(v.slice(2));
        if (v === 'gnew') return newGroup(shown().map((e) => e.vid));
        if (v === 'gren' && g) return askText('Rename the group', g.name, (name) => saveGroups(allGroups.map((x) => (x.id === g.id ? Object.assign({}, x, { name }) : x))));
        if (v === 'gdel' && g) {
          const before = allGroups;
          saveGroups(allGroups.filter((x) => x.id !== g.id));
          setGroup('');
          return showUndo('Group “' + g.name + '” deleted', () => {
            saveGroups(before);
            setGroup(g.id);
          }, 6000);
        }
        deckAction(v);
      };
      closePop();
      if (native && native.menu) return native.menu({ items }).then(run);
      pop.innerHTML = items
        .map((it) => (it.separator ? '<div class="psep" role="separator"></div>' : it.label ? '<div class="plabel">' + h(it.title) + '</div>' : '<button type="button" role="' + (it.checked == null ? 'menuitem' : 'menuitemradio') + '"' + (it.checked == null ? '' : ' aria-checked="' + it.checked + '"') + ' data-cmd="pop-run" data-v="' + h(it.id) + '"><span class="ck">' + (it.checked ? icon('check') : '') + '</span><span class="pl2">' + h(it.title) + '</span>' + (it.kbd ? '<kbd>' + h(it.kbd) + '</kbd>' : '') + '</button>'))
        .join('');
      pop.dataset.kind = 'deck';
      pop.__run = run;
      placePop(anchor);
    }
    // New and Edit Deck are Sweeter's own sheets, and Manage Decks is All
    // Decks with each deck's controls; Sweeter makes each change through
    // X Pro's deck pages (xpro.saveDeck, deleteDeck, manageDeck), so it
    // reaches every device. Deleting a deck asks first.
    function deckAction(v) {
      if (v === 'new') return askDeck(null);
      if (v === 'edit') {
        const { act } = decksNow();
        return act ? askDeck(act) : toast('X Pro hasn’t said which deck is open yet.', 'info');
      }
      if (v === 'manage') return openOverview();
    }
    const DECK_FAIL = {
      busy: 'X Pro is busy with a dialog. Try again in a moment.',
      noopen: 'X Pro’s deck page didn’t open. Nothing changed.',
      noemoji: 'X Pro’s emoji picker didn’t have that emoji. Nothing changed.',
      notyped: 'X Pro didn’t take the name. Nothing changed.',
      nodone: 'X Pro didn’t let the change be saved. Nothing changed.',
      noconfirm: 'X Pro didn’t ask to delete the deck. Nothing was deleted.',
      lastpinned: 'X Pro keeps at least one deck pinned.',
      nopin: 'X Pro didn’t offer to pin that deck.',
      nomove: 'X Pro didn’t move the deck.',
      nochange: 'X Pro didn’t confirm the change. Check X Pro (⌥X).',
    };
    // One deck change at a time, as column changes are; the deck model
    // X Pro sends back (CreateDeck, UpdateDeck, …) redraws Sweeter.
    async function runDeckOp(fn, done) {
      if (deckBusy()) return { ok: false };
      if (pendingRemove) await commitRemove(pendingRemove);
      colOp = true;
      holds.add('deck');
      let r;
      try {
        r = await fn();
      } catch (e) {
        r = { ok: false };
      } finally {
        holds.delete('deck');
        colOp = false;
      }
      if (remap(true)) for (const c of cols.values()) renderColumn(c, false);
      if (r && r.ok) {
        if (done) toast(done, 'decks');
      } else toast(DECK_FAIL[r && r.reason] || 'X Pro didn’t make that change. Nothing changed.', 'warn');
      if (!ovBack.hidden) openOverview();
      return r;
    }
    // The first emoji of what was typed, and words X Pro's picker finds it by.
    function firstEmoji(t) {
      const v = String(t || '').trim();
      if (!v) return '';
      try {
        const it = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(v)[Symbol.iterator]().next();
        return it.done ? '' : it.value.segment;
      } catch (e) {
        return Array.from(v)[0] || '';
      }
    }
    function emojiWords(e) {
      const d = emojiData();
      const i = d.byChar.get(noVS(e));
      return i == null ? null : [d.all[i].name].concat(d.all[i].keys.slice(0, 4));
    }
    async function saveDeckFrom(d, name, emoji) {
      if (deckBusy()) return;
      const title = String(name || '').trim().slice(0, 40);
      if (!title) return toast('A deck needs a name.', 'info');
      // X Pro's deck emoji come without skin tones: the base emoji.
      const e = (firstEmoji(emoji) || (d && d.icon) || '').replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '');
      if (e && !emo && !Sweeter.EMOJI_JSON) {
        let loaded = null;
        deckPrep = true;
        try {
          loaded = await ensureEmojiData();
        } finally {
          deckPrep = false;
        }
        if (!loaded) {
          toast('Couldn’t load the emoji list right now.', 'warn');
          askDeck(d, { title, emoji: e });
          return;
        }
      }
      const words = e ? emojiWords(e) : [];
      if (e && !words) return toast('Choose one emoji for the deck, or leave it as it is.', 'warn');
      if (d && title === (d.title || '') && noVS(e) === noVS(d.icon || '')) return;
      runDeckOp(() => xpro.saveDeck({ id: d ? d.id : null, title, emoji: e, words }), d ? 'Deck saved' : 'Deck “' + title + '” added');
    }
    function askDeleteDeck(d) {
      showConfirm('Delete the deck “' + (d.title || 'Untitled') + '”? Its columns go with it, on every device.', 'Delete Deck', () => runDeckOp(() => xpro.deleteDeck(d.id), 'Deck deleted'));
    }
    // New Deck, or Edit Deck: a name and an emoji. A sheet on the Mac app's
    // window; in Safari, Sweeter's own.
    function askDeck(d, initial) {
      if (deckBusy()) return;
      ensureEmojiData();
      const title = d ? 'Edit Deck' : 'New Deck';
      const initTitle = initial && initial.title != null ? initial.title : d ? d.title || '' : '';
      const initEmoji = initial && initial.emoji != null ? initial.emoji : (d && d.icon) || '⭐️';
      const a = macAlert({ title, text: 'The emoji shows beside its name. Sweeter saves it in X Pro, so it appears on all your devices.', input: initTitle, emoji: initEmoji, buttons: d ? ['Save', 'Cancel', 'Delete Deck…'] : ['Add Deck', 'Cancel'] });
      if (a) {
        a.then((r) => {
          app.focus({ preventScroll: true });
          if (r.button === 0) saveDeckFrom(d, r.text, r.emoji);
          else if (r.button === 2 && d) askDeleteDeck(d);
        });
        return;
      }
      askBack.querySelector('.ask-t').textContent = title;
      const askEmo = askBack.querySelector('.ask-emo');
      askEmo.hidden = false;
      askEmo.value = initEmoji;
      const extra = askBack.querySelector('.ask-x');
      extra.hidden = !d;
      extra.textContent = 'Delete Deck…';
      askExtra = d ? () => askDeleteDeck(d) : null;
      askBack.querySelector('.ask-b .done').textContent = d ? 'Save' : 'Add Deck';
      const input = askBack.querySelector('.ask-in');
      input.value = initTitle;
      input.placeholder = 'Name';
      askDone = (v, e) => saveDeckFrom(d, v, e);
      askBack.hidden = false;
      input.focus();
      input.select();
    }
    function deckByNumber(n) {
      const { all } = decksNow();
      const d = n === 0 ? all[all.length - 1] : all[n - 1];
      if (d) switchDeckTo(d);
      else toast('No deck ' + n, 'info');
    }

    // ---------- the local layer: clear, catch-up, alerts ----------

    // Clear (Sweeter only): hide everything loaded so far; new posts still
    // arrive. “Show Cleared Posts” brings them back. X Pro is not touched.
    function clearCol(c, on, quiet) {
      if (!c) return;
      if (on && c.saved) return quiet ? undefined : notYet();
      const s = store.get(c.key);
      const next = Object.assign({}, settings.colCleared);
      if (on && s && s.sorted.length) {
        next[c.vid] = Math.max(0, ...s.sorted.slice(0, 50).map((b) => store.timeOf(c.key, b) || 0)) || Date.now();
        store.markAllRead(c.key);
        c.markerSort = s.readSort;
      } else delete next[c.vid];
      settings.colCleared = next;
      persist();
      c.full = true;
      c.pinned = settings.pinToTop && follows(c);
      c.gridCut = null; // a new view: every tile
      c.scroll.scrollTop = 0;
      renderColumn(c, false);
      redrawPopFor(c.vid);
      if (!quiet) toast(on ? 'Cleared “' + titleOf(c.vid) + '”' : 'Cleared posts are back');
    }
    function clearAll() {
      let n = 0;
      for (const e of shown()) {
        const c = cols.get(e.vid);
        if (c && !(settings.colCleared || {})[c.vid]) {
          clearCol(c, true, true);
          n++;
        }
      }
      toast(n ? 'Cleared ' + n + (n === 1 ? ' column' : ' columns') : 'Every column is clear');
    }

    // Next unread (⌘J): the next column, to the right, with unread posts,
    // at its “You were here” line. ⇧⌘J goes left.
    function nextUnread(dir) {
      const list = shown();
      if (!list.length) return;
      const i = Math.max(0, list.findIndex((e) => e.vid === focusVid));
      for (let k = 1; k <= list.length; k++) {
        const e = list[(i + dir * k + list.length * 2) % list.length];
        const c = cols.get(e.vid);
        if (c && unreadCount(c) > 0) {
          if (modeOf(e.vid)) return goCol(e.vid, true); // opens at the marker
          goCol(e.vid);
          if (c.marker && c.marker.isConnected) jumpToMarker(c);
          return;
        }
      }
      toast('Nothing unread', 'info');
    }

    // Alerts (Mac app): per column. A notifications column alerts with sound
    // unless it is set otherwise; every other column is off by default.
    function alertOf(c) {
      const a = (settings.colAlerts || {})[c.vid];
      if (a) return a;
      const s = store.get(c.key);
      return s && s.kind === 'notifications' && !c.view ? 'sound' : 'off';
    }
    function setAlert(c, v) {
      settings.colAlerts = Object.assign({}, settings.colAlerts, { [c.vid]: v });
      persist();
      toast(v === 'off' ? 'Alerts off for “' + titleOf(c.vid) + '”' : 'Alerts on for “' + titleOf(c.vid) + '”', 'bell');
      if (v !== 'off') {
        ntChecked.add(c.vid);
        checkNotify([c], true);
      }
    }

    // Notification permission (Mac app). macOS is asked when alerts are
    // turned on, the first time. If notifications are off for Sweeter in
    // System Settings, a sheet says so (always after turning alerts on; at
    // launch, once a week) and opens the right page.
    let ntWaiting = false;
    const alertCols = () => shown().map((e) => cols.get(e.vid)).filter((c) => c && alertOf(c) !== 'off');
    async function checkNotify(list, fromUser) {
      if (!native || !native.notifyStatus || settings.alertsMuted) return;
      // Unasked, nothing that would alert asks nothing.
      const l = list || alertCols();
      if (!l.length && !fromUser) return;
      const st = await native.notifyStatus();
      if (st === 'ask') {
        // macOS shows its own prompt; a no there is respected until the
        // next launch.
        await native.notifyRequest();
        return;
      }
      if (st !== 'off') return;
      if (!fromUser) {
        if (Date.now() - (settings.notifyNagAt || 0) < 7 * 864e5) return;
        settings.notifyNagAt = Date.now();
        persist();
      }
      const what = l.length === 1 ? '“' + titleOf(l[0].vid) + '”' : l.length ? l.length + ' columns' : 'Sweeter';
      const why = 'Alerts are on for ' + what + ', but notifications for Sweeter are turned off in macOS, so none can show. Turn on Allow Notifications for Sweeter in System Settings.';
      const a = macAlert({ title: 'Turn on notifications for Sweeter', text: why, buttons: ['Open Notification Settings', 'Not Now'] });
      if (a) {
        a.then((r) => {
          app.focus({ preventScroll: true });
          if (r.button !== 0) return;
          ntWaiting = true;
          native.notifySettings();
        });
        return;
      }
      ntBack.querySelector('.nt-ic').innerHTML = icon('bell');
      ntBack.querySelector('.nt-b').textContent = why;
      closePop();
      ntBack.hidden = false;
      ntBack.querySelector('[data-cmd="nt-go"]').focus({ preventScroll: true });
    }
    // Columns that alert, checked once each (ntChecked, by view id): after
    // loading, then as they arrive (a notifications column alerts by
    // default, and its kind is known only once its posts are).
    function checkNewAlerts() {
      if (booting || !native || !native.notifyStatus) return;
      const fresh = alertCols().filter((c) => !ntChecked.has(c.vid));
      if (!fresh.length) return;
      for (const c of fresh) ntChecked.add(c.vid);
      checkNotify(fresh, false);
    }
    function closeNotify() {
      ntBack.hidden = true;
      app.focus({ preventScroll: true });
    }
    // ---------- updates ----------
    // Sparkle (Updater.swift) checks, installs and persists update preferences;
    // here are only the synced state and the sidebar's update badge.
    const isNewer = (a, b) => {
      const pa = String(a).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
      const pb = String(b).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
      return false;
    };
    function showUpdates(u) {
      if (!u) return;
      const was = [settings.updateCheck, settings.updateInstall, settings.updateLatest || ''].join();
      settings.updateCheck = u.checks !== false;
      settings.updateInstall = !!u.installs;
      if (typeof u.latest === 'string') {
        if (u.latest) settings.updateLatest = u.latest;
        else delete settings.updateLatest;
      }
      if ([settings.updateCheck, settings.updateInstall, settings.updateLatest || ''].join() === was) return;
      persist();
      paintUpdate();
    }
    const askUpdates = (what, o) => (native && native.updates ? Promise.resolve(native.updates(what, o)).then(showUpdates, () => {}) : Promise.resolve());
    function checkUpdates(manual) {
      if (native && native.updates) return void askUpdates(manual ? 'check' : '');
      if (manual) toast('Updates can’t be checked from here.', 'info');
    }
    function paintUpdate() {
      const b = shadow.querySelector('.round.upd');
      const v = settings.updateLatest;
      b.hidden = !(v && version && isNewer(v, version));
      if (!b.hidden) {
        b.title = 'Sweeter ' + v + ' is available';
        b.setAttribute('aria-label', b.title);
      }
      pushSidebarSoon();
    }
    paintUpdate();
    function autoCheckUpdates() {
      if (native && native.updates) checkUpdates(false);
    }

    // ---------- welcome and tips ----------
    // The welcome: a few slides on the first open (Help ▸ Welcome to
    // Sweeter shows it again). A tip: a card in the corner when Sweeter
    // opens, next to the columns, so reading goes on around it.
    let wcAt = 0;
    let wcPaused = false; // stepped aside for the developer’s profile
    const keyRows = (keys) => keys.map(([k, d]) => '<span class="k">' + T.markup(k).replace(/ (to|then) /g, ' <i>$1</i> ') + '</span><span class="d">' + h(d) + '</span>').join('');
    function paintWelcome() {
      const list = T.slides(!!native);
      const s = list[wcAt];
      const last = wcAt === list.length - 1;
      wcBack.querySelector('.wc-slide').innerHTML =
        (s.mark ? '<img class="wc-mark" src="' + (Sweeter.MARK || '') + '" alt="">' : '<span class="wc-ic">' + icon(s.icon) + '</span>') +
        '<h2 class="wc-t" id="wc-t">' + h(s.title) + '</h2><p class="wc-p">' + h(s.text) + '</p>' +
        (s.keys.length ? '<div class="wc-keys">' + keyRows(s.keys) + '</div>' : '') +
        (s.by ? '<div class="wc-by"><span>Developed by ' + h(T.DEVELOPER) + '</span><button type="button" data-cmd="wc-follow">' + icon('follow') + 'Follow @' + h(T.DEVELOPER) + '</button></div>' : '') +
        (last ? '<label class="wc-tips"><input type="checkbox" class="tip-on"' + (settings.tips !== false ? ' checked' : '') + '>Show a tip when Sweeter opens</label>' : '');
      wcBack.querySelector('.wc-dots').innerHTML = list.map((x, i) => '<i' + (i === wcAt ? ' class="on"' : '') + '></i>').join('');
      wcBack.querySelector('[data-cmd="wc-prev"]').hidden = wcAt === 0;
      const next = wcBack.querySelector('[data-cmd="wc-next"]');
      next.textContent = last ? 'Start Reading' : 'Continue';
      next.focus({ preventScroll: true });
    }
    function openWelcome() {
      closePop();
      closeTip();
      closePalette();
      greeted = true;
      wcPaused = false;
      wcAt = 0;
      paintWelcome();
      wcBack.hidden = false;
      wcBack.querySelector('[data-cmd="wc-next"]').focus({ preventScroll: true });
    }
    function stepWelcome(d) {
      const n = T.slides(!!native).length;
      if (wcAt + d >= n) return closeWelcome(true);
      wcAt = Math.max(0, wcAt + d);
      paintWelcome();
    }
    function closeWelcome(finished) {
      wcBack.hidden = true;
      // Counted once: the first time it closes.
      if (!settings.welcomed) {
        settings.welcomed = 1;
        persist();
        signal('welcomeClosed', { slide: String(wcAt + 1), finished: finished ? 'yes' : 'no' });
      }
      app.focus({ preventScroll: true });
    }

    // Follow the developer: the welcome steps aside for their profile sheet,
    // which presses X Pro’s own Follow button once the profile loads
    // (renderProfile), and comes back when the sheet closes (closeProfile).
    function followDeveloper() {
      signal('followTapped');
      wcPaused = true;
      wcBack.hidden = true;
      openProfile(T.DEVELOPER);
      if (prof) prof.followAfter = true;
    }
    function resumeWelcome() {
      if (!wcPaused) return;
      wcPaused = false;
      wcBack.hidden = false;
      wcBack.querySelector('[data-cmd="wc-next"]').focus({ preventScroll: true });
    }

    let tipNow = null;
    // The next tip, after the one shown last. `due`: the one that comes
    // with opening Sweeter (it starts the wait for the next).
    function showTip(due) {
      greeted = true;
      tipNow = T.nextTip(T.tipsFor(!!native), settings.tipLast);
      settings.tipLast = tipNow.id;
      if (due) settings.tipAt = Date.now();
      persist();
      tipEl.querySelector('.tip-b').innerHTML = T.markup(tipNow.text);
      const act = tipEl.querySelector('[data-cmd="tip-act"]');
      act.hidden = !tipNow.act;
      act.textContent = tipNow.act ? tipNow.act[0] : '';
      tipEl.querySelector('.tip-on').checked = settings.tips !== false;
      starEl.hidden = true; // the same corner; unanswered, it asks after the next launch
      tipEl.hidden = false;
    }
    function closeTip() {
      if (tipEl.hidden) return;
      tipEl.hidden = true;
      if (tipEl.contains(shadow.activeElement)) app.focus({ preventScroll: true });
    }
    function tipAction(a) {
      closeTip();
      if (a === 'palette') return openPalette();
      if (a.startsWith('prefs:')) return openPrefsTab(a.slice(6));
      if (a === 'find') return openFind(focusCol());
      if (a === 'nextUnread') return nextUnread(1);
      if (a === 'report') return openReport();
      if (a === 'colMenu') {
        const fc = focusCol() || cols.get((shown()[0] || {}).vid);
        if (!fc) return toast('Add a column first.', 'info');
        setFocus(fc.vid);
        return showColumnMenu(fc, fc.el.querySelector('.cmenu'));
      }
    }
    // After the columns arrive: the welcome on a first open, otherwise a tip
    // when one is due.
    // Once a launch, never over something else. Opened with X Pro showing,
    // it waits for Sweeter to show (toggle); with a sheet, the palette or the
    // composer open, it tries again a little later. The welcome or a tip
    // opened by hand counts as this launch’s greeting.
    let greeted = false;
    let greetTimer = 0;
    const sheetOpen = () => !wcBack.hidden || cmpHere() || !profBack.hidden || !rdBack.hidden || !addBack.hidden || !askBack.hidden || !ovBack.hidden || !!ipState || !ipBack.hidden || !ntBack.hidden || nativePaletteOpen || !!(palette && palette.isOpen()) || nativeLbOpen || !!lb || passthrough;
    function greet() {
      clearTimeout(greetTimer);
      if (greeted || booting || !settings.visible) return;
      if (sheetOpen() || (savedOn() && Date.now() - bootStart < SLOW)) {
        greetTimer = setTimeout(greet, 3000);
        return;
      }
      greeted = true;
      if (!settings.welcomed && settings.firstOpenAt) openWelcome();
      else if (T.tipDue(settings, Date.now())) showTip(true);
    }

    // The star card (its rules: tips.js), in the tip's corner. It waits for
    // a pause in the reading, so a run of input sets one timer, not many.
    // Any answer closes it for good: the button, Dismiss, × or Esc.
    const STAR_INPUT = ['pointerdown', 'keydown', 'wheel', 'focus'];
    let inputAt = 0;
    let idleTimer = 0;
    const countInput = () => {
      if (T.countDay(settings, inputAt)) persist();
    };
    function onInput() {
      if (!settings.visible) return;
      inputAt = Date.now();
      if (idleTimer) return;
      idleTimer = setTimeout(onIdle, T.STAR_IDLE);
      countInput();
    }
    function onIdle() {
      countInput(); // again here: reading can run past midnight
      const left = inputAt + T.STAR_IDLE - Date.now();
      idleTimer = left > 0 ? setTimeout(onIdle, left) : 0;
      // Not over something else, nor while another window or app has the
      // keys: the next input here starts the wait again.
      if (idleTimer || !T.starDue(settings) || booting || !settings.visible || !document.hasFocus() || !tipEl.hidden || sheetOpen()) return;
      for (const type of STAR_INPUT) window.removeEventListener(type, onInput, true);
      starEl.querySelector('.tip-b').textContent = T.STAR.text;
      starEl.hidden = false;
    }
    if (!settings.starClosed) for (const type of STAR_INPUT) window.addEventListener(type, onInput, { capture: true, passive: true });
    function closeStar() {
      if (starEl.hidden) return;
      starEl.hidden = true;
      settings.starClosed = 1;
      persist();
      if (starEl.contains(shadow.activeElement)) app.focus({ preventScroll: true });
    }

    // The “Show a tip” boxes (the tip card and the welcome’s last slide).
    for (const el of [tipEl, wcBack]) {
      el.addEventListener('change', (e) => {
        if (!e.target.classList.contains('tip-on')) return;
        setOne('tips', e.target.checked);
      });
    }

    // Back from System Settings: say so once notifications are on.
    window.addEventListener('focus', async () => {
      if (!ntWaiting || !native || !native.notifyStatus) return;
      if ((await native.notifyStatus()) !== 'on') return;
      ntWaiting = false;
      toast('Notifications are on', 'bell');
    });

    // Column health. X Pro refreshes a column every 30 s, or 60 or 120 s
    // for searches and ranked columns (Top lists, For You); the store
    // measures each one's rhythm (store.cadence). A clock shows in the
    // header when a column misses 2.5 of its refreshes (75 s at least), and
    // at once when X refuses one (429: X Pro is backing off). The column's
    // … menu says when it last refreshed and how often it does.
    const ago = (ms) => (ms < 60000 ? Math.max(1, Math.round(ms / 1000)) + ' s' : Math.round(ms / 60000) + ' min');
    function healthLine(c) {
      const s = store.get(c.key);
      // An older page the reader scrolled to isn't a refresh: s.refreshed.
      const last = s && (s.refreshed || s.updated);
      if (!last || c.merge || s.kind === 'placeholder' || s.kind === 'conversation') return '';
      const now = Date.now();
      const err = s.lastError && s.lastError.at > last ? s.lastError.status : 0;
      if (err) return 'X refused the last refresh (' + (err === 429 ? 'too many requests' : 'HTTP ' + err) + ') · the last good one was ' + ago(now - last) + ' ago';
      const every = store.cadence(c.key);
      return 'Refreshed ' + ago(now - last) + ' ago' + (every ? ' · about every ' + ago(Math.round(every / 5000) * 5000 || every) : '');
    }
    function paintStale() {
      const now = Date.now();
      for (const c of cols.values()) {
        const s = store.get(c.key);
        if (s && !c.slow && now - c.madeAt > SLOW) {
          c.slow = true;
          if (s.kind !== 'placeholder' && !answered(s)) renderColumn(c, false);
        }
        const last = s && (s.refreshed || s.updated);
        const age = last && s.kind !== 'placeholder' && s.kind !== 'conversation' ? now - last : 0;
        const err = age && s.lastError && s.lastError.at > last ? s.lastError.status : 0;
        const limit = Math.max(75000, 2.5 * (store.cadence(c.key) || 0));
        // Just back on screen: X Pro was throttled meanwhile; give it a
        // moment to refresh before calling a column stale.
        const stale = (age > limit || !!err) && now - wokeAt > 40000;
        if (c.stl.hidden !== !stale) c.stl.hidden = !stale;
        // Not "stale": that is the edited-post link (styles.js), whose
        // margin and smaller text a stale column took on too.
        c.el.classList.toggle('stalecol', stale);
        if (stale) {
          const t = err
            ? 'X refused X Pro’s last refresh of this column (HTTP ' + err + (err === 429 ? ', too many requests: X Pro is backing off' : '') + '). Last good refresh ' + ago(age) + ' ago; X Pro tries again by itself.'
            : 'X Pro last refreshed this column ' + ago(age) + ' ago. It may be off screen in X Pro, or X is slow.';
          if (c.stl.title !== t) c.stl.title = t;
        }
      }
    }

    // ---------- the window's natural width (Mac app) ----------
    // What the window needs to show its columns at their own widths: the
    // sidebar, each column on show (collapsed, a custom width, or the
    // column width setting; Fill only stretches them past it), and the
    // 1 px gaps. The Mac app fits the window to it when its left or right
    // edge is double-clicked.
    let fitSent = 0;
    let fitTimer = 0;
    // After a deck switch, the window fits the new deck's columns once they
    // settle (they arrive over several redraws): until fitDeckUntil, each
    // new width re-arms a short wait, and the last one is applied.
    let fitDeckUntil = 0;
    let fitApplyTimer = 0;
    let fitApplyPending = false;
    // Columns on show, as last measured outside a deck switch, and as the
    // switch found them: a deck with as many columns keeps the window's
    // size (Jake, 2026-10-07: only another number of columns resizes it).
    let fitCount = -1;
    let fitFromCount = -1;
    // Once a switch has resized the window (a passing count, as when a
    // group's hidden columns show for a moment), every later settle in it
    // applies too, so the window ends at the deck's own width, not there.
    let fitSwitchFit = false;
    function reportFit() {
      if (!native || !native.fitWidth) return;
      clearTimeout(fitTimer);
      // A newer measurement is coming: an apply still waiting would use a
      // width from before it, so it moves to that one. Whether one is due is
      // settled now, not when the measurement runs (which may be past the
      // deck switch's 5 s).
      clearTimeout(fitApplyTimer);
      const apply = fitApplyPending || Date.now() < fitDeckUntil;
      // Marked now, so a newer call during this one's wait inherits it.
      if (apply) fitApplyPending = true;
      fitTimer = setTimeout(() => {
        const side = shadow.querySelector('.side');
        let w = native && native.sidebar ? 76 : side ? side.getBoundingClientRect().width : 76;
        let n = 0;
        for (const el of colsEl.children) {
          if (!el.classList.contains('col') || el.classList.contains('hiddencol')) continue;
          // Its own width in every fit mode (Fit 2–5 size columns from the
          // window, which would make this circular).
          const own = el.classList.contains('sized') ? parseFloat(el.style.getPropertyValue('--w')) : NaN;
          w += el.classList.contains('collapsed') ? 34 : isFinite(own) && own > 0 ? own : settings.colWidth;
          n++;
        }
        if (!n) w += settings.colWidth;
        w = Math.ceil(w + Math.max(0, n - 1));
        if (apply) {
          fitApplyTimer = setTimeout(() => {
            fitApplyPending = false;
            if (n !== fitFromCount || fitSwitchFit) {
              native.fitWidth(w, true);
              fitSwitchFit = true;
            }
            fitCount = n;
          }, 500);
        } else fitCount = n;
        if (w === fitSent) return;
        fitSent = w;
        native.fitWidth(w);
      }, 250);
    }

    // ---------- the local layer: looks, modes, titles and views ----------

    function applyLook(c) {
      reportFit();
      const mode = modeOf(c.vid);
      c.el.classList.toggle('collapsed', mode === 'collapsed');
      c.el.classList.toggle('hiddencol', mode === 'hidden' || !inGroup(c.vid));
      const t = TINTS.find((x) => x[0] === (settings.colTints || {})[c.vid]);
      if (t) {
        c.el.dataset.tint = t[0];
        c.el.style.setProperty('--cl', t[2]);
        c.el.style.setProperty('--cd', t[3]);
      } else {
        delete c.el.dataset.tint;
        c.el.style.removeProperty('--cl');
        c.el.style.removeProperty('--cd');
      }
      const ic = (settings.colIcons || {})[c.vid];
      if (ic && !(Sweeter.SYMBOLS && Sweeter.SYMBOLS[ic])) ensureCustomIcons();
      c.cic.hidden = !ic;
      c.cic.innerHTML = ic ? icon(ic) : '';
    }

    // One per-column setting (colTitles, colIcons, colTints); '' clears it.
    function setOwn(name, vid, value) {
      const next = Object.assign({}, settings[name]);
      if (value) next[vid] = value;
      else delete next[vid];
      settings[name] = next;
      persist();
      const c = cols.get(vid);
      if (name === 'colIcons' && value) ensureCustomIcons();
      if (c) {
        applyLook(c);
        c.title.textContent = titleOf(vid);
        c.title.title = c.title.textContent;
      }
      redrawPopFor(vid, true);
      renderTabs();
      reportState();
    }

    // Collapsed: a narrow strip with the title and the unread count.
    // Hidden: off screen, its tab dimmed (a click on it shows it again).
    // Either way the X Pro column stays, so its posts keep arriving.
    function setMode(vid, mode) {
      const next = Object.assign({}, settings.colModes);
      if (mode) next[vid] = mode;
      else delete next[vid];
      settings.colModes = next;
      persist();
      const c = cols.get(vid);
      if (c) applyLook(c);
      if (mode === 'hidden' && focusVid === vid) {
        const s = shown();
        setFocus(s.length ? s[0].vid : null);
        toast('Column hidden. Its tab shows it again.', 'info');
      }
      renderTabs();
      if (c && !mode) {
        // With unread posts, open at “You were here”, not the top.
        if (unreadCount(c) > 0) c.pinned = false;
        renderColumn(c, false);
        goCol(vid);
        requestAnimationFrame(() => jumpToMarker(c));
      }
    }

    // Rename: Sweeter’s own title for the column (X Pro keeps its own).
    function startRename(c, inXPro) {
      if (!c) return;
      setFocus(c.vid);
      c.renX = !!inXPro;
      c.el.classList.add('renaming');
      c.renEl.hidden = false;
      c.renEl.maxLength = inXPro ? 25 : 60;
      c.renEl.title = inXPro ? 'X Pro’s own title (25 characters, on every device). Empty goes back to the usual title.' : 'Sweeter’s title for this column. Empty goes back to X Pro’s.';
      c.renEl.value = inXPro ? (mapOf(c) && mapOf(c).col && mapOf(c).col.title) || '' : titleOf(c.vid);
      c.renEl.placeholder = (() => {
        const s = store.get(c.key);
        return s ? columnTitle(c.key, s) : '';
      })();
      c.renEl.focus({ preventScroll: true });
      c.renEl.select();
    }
    function endRename(c, save) {
      if (!c || c.renEl.hidden) return;
      const v = c.renEl.value.trim();
      c.renEl.hidden = true;
      c.el.classList.remove('renaming');
      if (save && c.renX) {
        const m = mapOf(c);
        // The usual name, from the data (X Pro’s own default title).
        const s = store.get(c.key);
        const usual = s && !standIn(s) ? s.title : '';
        if (m && m.id) xproOp(() => xpro.renameColumn(m.id, v, usual), v ? 'Renamed in X Pro' : 'X Pro’s title is back');
      } else if (save) {
        const s = store.get(c.key);
        const base = s ? columnTitle(c.key, s) : '';
        setOwn('colTitles', c.vid, v && v !== base ? v.slice(0, 60) : '');
      }
      app.focus({ preventScroll: true });
    }

    // A view: a second column over the same timeline, with its own filters,
    // title, icon and color. It costs X Pro nothing (no column, no fetch).
    function duplicateView(c) {
      if (!c) return;
      const id = 'v:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const base = (entryOf(c.vid) || {}).base || c.vid;
      settings.views = (settings.views || []).concat([{ id, src: c.key, col: base }]);
      const f = filterIds(c);
      if (f.length) settings.colFilters = Object.assign({}, settings.colFilters, { [id]: f.slice() });
      persist();
      joinGroup(id);
      remap(true);
      for (const cc of cols.values()) renderColumn(cc, false);
      goCol(id);
      const el = cols.get(id) && cols.get(id).el;
      if (el) {
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1400);
      }
      toast('A view of “' + titleOf(c.vid) + '”: the same posts, with its own filters.', 'info');
    }
    const OWN = ['colFilters', 'colWidths', 'colTitles', 'colIcons', 'colTints', 'colModes', 'colCleared', 'colAlerts', 'colMedia', 'colGrid', 'colDigest'];
    function removeView(vid) {
      const v = (settings.views || []).find((x) => x.id === vid);
      if (!v) return;
      const title = titleOf(vid);
      const saved = { view: v, own: {} };
      for (const n of OWN) {
        if (settings[n] && vid in settings[n]) {
          saved.own[n] = settings[n][vid];
          const next = Object.assign({}, settings[n]);
          delete next[vid];
          settings[n] = next;
        }
      }
      settings.views = settings.views.filter((x) => x.id !== vid);
      persist();
      remap(true);
      if (pendingRemove) commitRemove(pendingRemove);
      showUndo('View “' + title + '” removed', () => {
        settings.views = (settings.views || []).concat([saved.view]);
        for (const n of Object.keys(saved.own)) settings[n] = Object.assign({}, settings[n], { [vid]: saved.own[n] });
        persist();
        remap(true);
        for (const cc of cols.values()) renderColumn(cc, false);
        goCol(vid);
      }, 6000);
    }

    function showColumnMenu(c, anchor) {
      if (!c) return;
      closePop();
      setFocus(c.vid);
      const m = columnMenu(c);
      if (native && native.menu) return native.menu({ items: tidy(m.items) }).then(m.run);
      // Safari: Sweeter’s own popover; a submenu becomes a labeled section.
      const btn = (it, sub) =>
        '<button type="button" role="' + (it.checked == null ? 'menuitem' : 'menuitemcheckbox') + '"' + (it.checked == null ? '' : ' aria-checked="' + it.checked + '"') + ' data-cmd="pop-run" data-v="' + h(it.id) + '"' + (it.enabled === false ? ' disabled' : '') + (sub ? ' class="sub"' : '') + '>' +
        '<span class="ck">' + (it.checked ? icon('check') : '') + '</span><span class="pl2">' + h(it.title) + '</span></button>';
      const cell = (k) =>
        '<button type="button" role="menuitemradio" aria-checked="' + !!k.checked + '" data-cmd="pop-run" data-v="' + h(k.id) + '" title="' + h(k.title) + '" aria-label="' + h(k.title) + '">' +
        (k.icon ? icon(k.icon) : k.color ? '<i style="background:' + h(k.color) + '"></i>' : '<i class="none"></i>') + '</button>';
      pop.innerHTML = tidy(m.items)
        .map((it) => {
          if (it.separator) return '<div class="psep" role="separator"></div>';
          if (it.grid) return '<div class="plabel">' + h(it.title) + '</div><div class="pgrid ' + it.grid + '">' + it.children.map(cell).join('') + '</div>';
          if (it.children) return '<div class="plabel">' + h(it.title) + '</div>' + it.children.filter((k) => !k.separator).map((k) => btn(k, true)).join('');
          if (it.label) return '<div class="plabel">' + h(it.title) + '</div>';
          return btn(it);
        })
        .join('');
      pop.dataset.kind = 'column';
      pop.__run = m.run;
      placePop(anchor);
    }

    // An undo toast (and a confirm bar, the same element with two buttons).
    let undoTimer = 0;
    let undoAct = null;
    let utoastKind = null; // 'undo' or 'confirm'
    // A bar that replaces an Undo bar runs that bar’s expiry first (a
    // pending column removal then commits instead of being stranded).
    let undoExpire = null;
    function endUndo() {
      const f = utoastKind === 'undo' ? undoExpire : null;
      undoExpire = null;
      if (f) f();
    }
    function showUndo(msg, onUndo, ms, onExpire) {
      endUndo();
      clearTimeout(undoTimer);
      utoastKind = 'undo';
      undoExpire = onExpire || null;
      utoast.innerHTML = '<span class="um"></span><button type="button" data-cmd="utoast-yes">Undo</button>';
      utoast.querySelector('.um').textContent = msg;
      utoast.hidden = false;
      undoAct = onUndo;
      undoTimer = setTimeout(() => {
        utoast.hidden = true;
        undoAct = null;
        utoastKind = null;
        undoExpire = null;
        if (onExpire) onExpire();
      }, ms);
    }
    function showConfirm(msg, yes, onYes) {
      // A pending removal is committed now, whichever way this is asked.
      endUndo();
      const a = macAlert({ title: msg, buttons: [yes, 'Cancel'], destructive: true });
      if (a) {
        a.then((r) => {
          app.focus({ preventScroll: true });
          if (r.button === 0) onYes();
        });
        return;
      }
      endUndo();
      clearTimeout(undoTimer);
      utoastKind = 'confirm';
      utoast.innerHTML = '<span class="um"></span><button type="button" data-cmd="utoast-no">Cancel</button><button type="button" class="danger" data-cmd="utoast-yes">' + h(yes) + '</button>';
      utoast.querySelector('.um').textContent = msg;
      utoast.hidden = false;
      undoAct = onYes;
      undoTimer = setTimeout(() => {
        utoast.hidden = true;
        undoAct = null;
        utoastKind = null;
      }, 12000);
      utoast.querySelector('.danger').focus({ preventScroll: true });
    }
    function utoastYes() {
      const fn = undoAct;
      undoExpire = null; // undone (or confirmed): nothing left to expire
      clearTimeout(undoTimer);
      utoast.hidden = true;
      undoAct = null;
      utoastKind = null;
      if (fn) fn();
      return !!fn;
    }
    function utoastNo() {
      undoExpire = null;
      clearTimeout(undoTimer);
      utoast.hidden = true;
      undoAct = null;
      utoastKind = null;
    }
    // Undo the pending removal, whatever the bar shows now.
    function undoRemove() {
      if (!pendingRemove) return false;
      const p = pendingRemove;
      if (utoastKind === 'undo') utoastNo();
      keepColumn(p);
      return true;
    }

    // Removing a column: Sweeter hides it at once and waits ~9 s for an
    // Undo; only then does it press X Pro’s own delete (which X Pro commits
    // about 6 s later). Nothing reaches X Pro while Undo is on screen.
    let pendingRemove = null;
    const removing = new Set(); // keys hidden while their removal is pending
    // Only a column the deck model named, and that X Pro shows now: a
    // column matched by guesswork is never deleted.
    const removable = (m) => !!(m && m.bound && m.id && xpro.columnWrap(m.id));
    function removeColumnAsk(vid, confirmFirst) {
      const e = entryOf(vid);
      if (e && e.view) return removeView(vid);
      if (e && e.merge) return removeMerge(vid);
      if (removing.has(vid)) return toast('That column is already being removed.', 'warn');
      const m = e && e.m;
      if (!cols.has(vid) || !removable(m)) return toast('Sweeter can’t remove this column yet: X Pro hasn’t confirmed which column it is.', 'warn');
      if (refuseDelegated(m.key)) return;
      const title = titleOf(vid);
      if (confirmFirst) {
        // A new removal ends the last one’s undo window.
        if (pendingRemove) commitRemove(pendingRemove);
        return showConfirm('Remove “' + title + '” from X Pro on all your devices?', 'Remove', () => removeColumnSoft(vid));
      }
      removeColumnSoft(vid);
    }
    function removeColumnSoft(vid) {
      if (removing.has(vid)) return;
      if (pendingRemove) commitRemove(pendingRemove);
      const e = entryOf(vid);
      const m = e && e.m;
      const c = cols.get(vid);
      if (!c || !removable(m)) return;
      const deck = store.decks.activeDeck();
      const p = { vid, key: m.key, id: m.id, deckId: deck ? deck.id : null, title: titleOf(vid), focused: focusVid === vid };
      pendingRemove = p;
      // Its views go with it (they show only with their column).
      const gone = layout.filter((x) => x.vid === vid || (x.view && x.base === vid)).map((x) => x.vid);
      p.gone = gone;
      for (const g of gone) {
        removing.add(g);
        if (cols.get(g)) cols.get(g).el.classList.add('removing');
      }
      renderTabs();
      if (p.focused || gone.includes(focusVid)) {
        // Focus the neighbor on the right, or on the left for the last one.
        const i = layout.findIndex((x) => x.vid === vid);
        const ok = (x) => !removing.has(x.vid) && modeOf(x.vid) !== 'hidden';
        const next = layout.slice(i + 1).find(ok) || layout.slice(0, i).reverse().find(ok);
        setFocus(next ? next.vid : null);
      }
      showUndo('Column “' + p.title + '” removed', () => keepColumn(p), 9000, () => commitRemove(p));
    }
    function keepColumn(p) {
      if (pendingRemove === p) pendingRemove = null;
      for (const g of p.gone || [p.vid]) {
        removing.delete(g);
        const cg = cols.get(g);
        if (cg) cg.el.classList.remove('removing');
      }
      renderTabs();
      if (cols.get(p.vid) && p.focused) goCol(p.vid);
    }
    async function commitRemove(p) {
      if (pendingRemove !== p) return;
      pendingRemove = null;
      // Never while an Add is pressing X Pro’s controls.
      for (let i = 0; colOp && i < 60; i++) await new Promise((r) => setTimeout(r, 250));
      const deck = store.decks.activeDeck();
      const sameDeck = !p.deckId || (deck && deck.id === p.deckId);
      const m = mapping.find((x) => x.id === p.id);
      if (colOp || !settings.visible || passthrough || !sameDeck || !m || m.key !== p.key || !removable(m) || xpro.delegated(m)) {
        keepColumn(p);
        return toast('Column kept: X Pro’s deck changed in the meantime.', 'warn');
      }
      const hold = 'remove:' + p.id;
      holds.add(hold);
      colOp = true;
      let r;
      try {
        r = await xpro.removeColumn(p.id);
      } catch (e) {
        r = { ok: false };
      }
      colOp = false;
      if (!r.ok) {
        holds.delete(hold);
        keepColumn(p);
        return toast(r.opened ? 'X Pro didn’t delete the column, so it’s still there.' : 'X Pro didn’t remove the column. Nothing changed.', 'warn');
      }
      // X Pro commits RemoveColumn about 6 s after its own toast appears.
      // If the column is still there then (X Pro’s own Undo), it shows again.
      setTimeout(() => {
        holds.delete(hold);
        for (const g of p.gone || [p.vid]) {
          removing.delete(g);
          const cg = cols.get(g);
          if (cg) cg.el.classList.remove('removing');
        }
        if (remap(true)) for (const cc of cols.values()) renderColumn(cc, false);
        renderTabs();
      }, 7500);
    }

    // One column operation at a time; the mapping stays frozen while X Pro
    // works, then the new column is found by its id and focused.
    let colOp = false;
    async function runColumnOp(fn) {
      if (colOp) return { ok: false, reason: 'busy' };
      colOp = true;
      holds.add('add');
      let r;
      try {
        r = await fn();
      } catch (e) {
        r = { ok: false, reason: 'error' };
      }
      holds.delete('add');
      colOp = false;
      if (r && r.ok && r.id) {
        const t0 = Date.now();
        const tick = () => {
          if (remap(true)) for (const cc of cols.values()) renderColumn(cc, false);
          const m = mapping.find((x) => x.id === r.id || x.colId === r.id);
          const g = activeGroup();
          if (m && g && !g.vids.includes(m.vid)) saveGroups((settings.groups || []).map((x) => (x.id === g.id ? Object.assign({}, x, { vids: x.vids.concat([m.vid]) }) : x)));
          if (m && cols.has(m.vid)) {
            if (r.placed) return;
            goCol(m.vid);
            const el = cols.get(m.vid).el;
            el.classList.add('flash');
            setTimeout(() => el.classList.remove('flash'), 1400);
            return;
          }
          if (Date.now() - t0 < 12000) setTimeout(tick, 700);
          else toast('X Pro added the column, but Sweeter can’t show that kind of column yet.', 'warn');
        };
        tick();
      }
      return r || { ok: false };
    }

    // `reveal`: the caller will show posts, so a collapsed column opens too.
    function goCol(vid, reveal) {
      const c = cols.get(vid);
      if (!c) return;
      if (modeOf(vid) === 'hidden' || (reveal && modeOf(vid))) return setMode(vid, null);
      setFocus(vid);
      c.el.scrollIntoView({ inline: settings.snap ? 'start' : 'nearest', block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    }

    // ---------- Add Column sheet ----------
    let addState = null; // { step: 'menu' | 'lists' | 'search' | 'busy', pickerId, names, error }
    const ADD_FAIL = {
      busy: 'Another column change is still running. Try again in a moment.',
      nopicker: 'X Pro didn’t open its column picker. Nothing changed.',
      nobase: 'That needs its base column in view first.',
      notab: 'X Pro shows no tab for that in the base column.',
      nosearch: 'X Pro’s search field didn’t open. Nothing changed.',
      notyped: 'X Pro’s search field didn’t take the text. Nothing changed.',
      ambiguous: 'Two lists have that name, so Sweeter stopped. Pick it in X Pro (⌥X).',
      nolist: 'That list is gone from X Pro’s chooser.',
    };
    const hasCol = (key) => mapping.some((m) => m.key === key && !removing.has(m.vid));
    // Either key: X Pro's Priority and Verified routes share one (decks.js keyFor).
    const hasPriority = () => hasCol('notifications:priority') || hasCol('notifications:verified');
    // By the list’s own name (a column can be renamed in X Pro).
    const hasListNamed = (n) => mapping.some((m) => {
      if (!/^list(top)?:/.test(m.key) || removing.has(m.vid)) return false;
      const own = store.listName(m.key.slice(m.key.indexOf(':') + 1));
      return own ? own === n : !!(m.dom && m.dom.title === n);
    });

    function openAddSheet() {
      if (addState && addState.step === 'busy') return;
      // An account new to X Pro has no place for a column yet.
      if (isNew(mapping)) return setUpInXPro();
      // The list step’s placeholder column is Sweeter’s to remove.
      if (addState && addState.pickerId) xpro.removePicker(addState.pickerId);
      closePop();
      addState = { step: 'menu' };
      addBack.hidden = false;
      renderAdd();
      const first = addBody.querySelector('button:not([disabled])');
      if (first) first.focus({ preventScroll: true });
    }
    function closeAddSheet() {
      if (!addState || addState.step === 'busy') return;
      // A list chooser left open is a placeholder column Sweeter made.
      if (addState.pickerId) xpro.removePicker(addState.pickerId);
      addState = null;
      addBack.hidden = true;
      app.focus({ preventScroll: true });
    }
    function renderAdd() {
      const s = addState;
      if (!s) return;
      const row = (id, ic, title, sub, disabled, cmd) =>
        '<button type="button" class="arow" data-cmd="' + (cmd || 'add-pick') + '" data-v="' + h(id) + '"' + (disabled ? ' disabled' : '') + '>' + icon(ic) + '<span class="at"><b>' + h(title) + '</b><span>' + h(sub) + '</span></span></button>';
      let body = '';
      if (s.step === 'menu') {
        const took = 'Already a column';
        body =
          '<div class="alist">' +
          row('home', 'home', 'Home', hasCol('home') ? took : 'Following: people you follow, newest first', hasCol('home')) +
          row('foryou', 'spark', 'For you', hasCol('home-foryou') ? took : hasCol('home') ? 'X’s recommended posts' : 'Needs a Home column first', hasCol('home-foryou') || !hasCol('home')) +
          row('notifications', 'bell', 'Notifications', hasCol('notifications:all') ? took : 'Likes, reposts, follows and mentions', hasCol('notifications:all')) +
          row('mentions', 'mention', 'Mentions', hasCol('mentions') ? took : hasCol('notifications:all') ? 'Only posts that mention you' : 'Needs a Notifications column first', hasCol('mentions') || !hasCol('notifications:all')) +
          // X Pro's other notification tabs, made columns the way Mentions is.
          // X Pro's Priority tab, made a column the way Mentions is. (Its
          // Verified tab is hidden for most accounts, and keyFor can't yet
          // tell the two routes' columns apart, so only Priority is offered.)
          row('priority', 'star', 'Priority notifications', hasPriority() ? took : hasCol('notifications:all') ? 'The ones X ranks first (X shows this tab to larger accounts)' : 'Needs a Notifications column first', hasPriority() || !hasCol('notifications:all')) +
          row('list', 'list', 'List…', 'One of your lists', false) +
          row('search', 'search', 'Search…', 'Words, a #hashtag, or from:someone', false) +
          row('bookmarks', 'bookmark', 'Bookmarks', hasCol('bookmarks') ? took : 'Every post you bookmarked', hasCol('bookmarks')) +
          row('scheduled', 'schedule', 'Scheduled posts', hasCol('x:scheduled') ? took : 'Posts waiting for their time, to edit or delete', hasCol('x:scheduled')) +
          '</div>';
      } else if (s.step === 'lists') {
        body = !s.names
          ? '<p class="anote">Opening your lists in X Pro…</p>'
          : s.names.length
            ? '<div class="alist">' + s.names.map((n) => row(n, 'list', n, hasListNamed(n) ? 'Already a column' : '', hasListNamed(n), 'add-list')).join('') + row('', 'addcol', 'New List…', 'Make one in X Pro, then add it here', false, 'add-newlist') + '</div>'
            : '<p class="anote">You have no lists yet.</p><div class="alist">' + row('', 'addcol', 'New List…', 'Make one in X Pro, then add it here', false, 'add-newlist') + '</div>';
      } else if (s.step === 'search') {
        body = '<form class="asearch"><input id="add-q" type="search" value="' + h(s.q || '') + '" placeholder="sweeter from:starl3xx -filter:replies" autocomplete="off" spellcheck="false" aria-label="Search for"><button type="button" class="as-save" data-cmd="as-save"></button><button type="submit" class="done">' + (s.edit ? 'Save' : 'Add Column') + '</button></form>' + searchChips() + '<p class="anote">A search column shows the newest posts first. Write the query, or fill in what you want below.</p>' + searchForm(s.q || '');
      } else {
        body = '<p class="anote busy">' + h(s.label || 'Adding the column in X Pro…') + '</p>';
      }
      if (s.error) body += '<p class="anote err" role="alert">' + h(s.error) + '</p>';
      addBody.innerHTML = body;
      if (s.step === 'search') paintSaveSearch();
      const editing = !!(s.edit || s.editing);
      addBack.querySelector('.atitle').textContent = editing ? 'Edit search' : 'Add a column';
      addBack.querySelector('.addsheet').setAttribute('aria-label', editing ? 'Edit search' : 'Add a column');
      addBack.querySelector('.afoot').textContent = editing ? 'Sweeter changes it in X Pro, so it changes on all your devices.' : 'Sweeter adds it through X Pro, so it appears on all your devices.';
      addBack.querySelector('.aback').hidden = s.step === 'menu' || s.step === 'busy' || editing;
      addBack.querySelector('.aclose').disabled = s.step === 'busy';
    }
    // X’s search syntax, a click away. Each adds its operator after the
    // cursor, with the part to change ({…}) selected.
    // ---------- the search form ----------
    // X's search filters as fields (Sweeter.text.searchParse/searchBuild):
    // changing one writes the query above, and typing the query fills them
    // in. What no field holds stays in the query as typed (addState.rest).
    const SEARCH_LANGS = [['', 'Any language'], ['en', 'English'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['nl', 'Dutch'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'], ['ar', 'Arabic'], ['hi', 'Hindi'], ['tr', 'Turkish'], ['ru', 'Russian'], ['in', 'Indonesian']];
    const SEARCH_TRI_OPTS = [['', 'Include'], ['only', 'Only'], ['none', 'Leave out']];
    function searchForm(q) {
      const f = Sweeter.text.searchParse(q);
      addState.rest = f.rest;
      const text = (k, label, ph, type) => '<label class="sf-row"><span>' + h(label) + '</span><input data-sf="' + k + '" type="' + (type || 'text') + '" value="' + h(f[k]) + '" placeholder="' + h(ph || '') + '" autocomplete="off" spellcheck="false"' + (type === 'number' ? ' min="0" inputmode="numeric"' : '') + '></label>';
      const pick = (k, label, opts) => {
        const list = opts.some((o) => o[0] === f[k]) ? opts : opts.concat([[f[k], f[k]]]);
        return '<label class="sf-row"><span>' + h(label) + '</span><select data-sf="' + k + '">' + list.map(([v, t]) => '<option value="' + h(v) + '"' + (v === f[k] ? ' selected' : '') + '>' + h(t) + '</option>').join('') + '</select></label>';
      };
      const check = (k, label) => '<label class="sf-check"><input data-sf="' + k + '" type="checkbox"' + (f[k] ? ' checked' : '') + '><span>' + h(label) + '</span></label>';
      const group = (name, rows) => '<fieldset class="sf-g"><legend>' + h(name) + '</legend>' + rows.join('') + '</fieldset>';
      return (
        '<div class="sform">' +
        group('Words', [text('all', 'All of these', 'mac app'), text('exact', 'This exact phrase', 'release notes'), text('any', 'Any of these', 'swift swiftui'), text('none', 'None of these', 'ios'), text('tags', 'Hashtags', '#wwdc'), pick('lang', 'Language', SEARCH_LANGS)]) +
        group('Accounts', [text('from', 'From', 'starl3xx'), text('to', 'Replying to', 'starl3xx'), text('mention', 'Mentioning', 'starl3xx'), '<div class="sf-checks">' + check('verified', 'Only verified accounts') + check('follows', 'Only accounts you follow') + '</div>']) +
        group('Posts', [pick('replies', 'Replies', SEARCH_TRI_OPTS), pick('reposts', 'Reposts', SEARCH_TRI_OPTS), pick('quotes', 'Quotes', SEARCH_TRI_OPTS), pick('links', 'Links', SEARCH_TRI_OPTS), text('site', 'Links to', 'sixcolors.com'), pick('media', 'Media', [['', 'Any'], ['media', 'Photos or videos'], ['images', 'Photos'], ['videos', 'Videos']])]) +
        group('At least', [text('minReplies', 'Replies', '0', 'number'), text('minLikes', 'Likes', '0', 'number'), text('minReposts', 'Reposts', '0', 'number')]) +
        group('Dates', [text('since', 'On or after', '', 'date'), text('until', 'Before', '', 'date')]) +
        '</div>'
      );
    }
    // A field changed: the query, from every field and what they don't hold.
    function searchFromForm() {
      const q = addBody.querySelector('#add-q');
      if (!q || !addState) return;
      const f = Object.assign({}, Sweeter.text.SEARCH_FIELDS, { rest: addState.rest || '' });
      for (const el of addBody.querySelectorAll('[data-sf]')) f[el.dataset.sf] = el.type === 'checkbox' ? el.checked : el.value;
      q.value = Sweeter.text.searchBuild(f);
      addState.q = q.value;
    }
    // The query typed: the fields, but not the one being typed in.
    function searchToForm() {
      const q = addBody.querySelector('#add-q');
      if (!q || !addState) return;
      const f = Sweeter.text.searchParse(q.value);
      addState.rest = f.rest;
      addState.q = q.value;
      for (const el of addBody.querySelectorAll('[data-sf]')) {
        const v = f[el.dataset.sf];
        if (el.type === 'checkbox') el.checked = !!v;
        else if (el.tagName === 'SELECT' && !Array.from(el.options).some((o) => o.value === v)) el.add(new Option(v, v, true, true));
        else el.value = v;
      }
    }
    addBody.addEventListener('input', (e) => {
      if (!addState || addState.step !== 'search') return;
      if (e.target.id === 'add-q') searchToForm();
      else if (e.target.closest('[data-sf]')) searchFromForm();
      paintSaveSearch();
    });
    addBody.addEventListener('change', (e) => {
      if (addState && addState.step === 'search' && e.target.closest('[data-sf]')) {
        searchFromForm();
        paintSaveSearch();
      }
    });
    async function doAdd(fn, onFail) {
      addState = { step: 'busy' };
      renderAdd();
      const r = await runColumnOp(fn);
      if (r.ok) {
        addState = null;
        addBack.hidden = true;
        return;
      }
      if (onFail) onFail(r);
      if (r.pickerId) xpro.removePicker(r.pickerId);
      addState = { step: 'menu', error: ADD_FAIL[r.reason] || 'X Pro didn’t add the column. Nothing changed.' };
      renderAdd();
    }
    async function addPick(v) {
      if (v === 'search') {
        addState = { step: 'search' };
        renderAdd();
        addBody.querySelector('#add-q').focus();
        return;
      }
      if (v === 'list') {
        addState = { step: 'lists' };
        renderAdd();
        const r = await runColumnOp(() => xpro.openListPicker());
        if (!addState || addState.step !== 'lists') {
          if (r.ok) xpro.removePicker(r.pickerId);
          return;
        }
        if (!r.ok) {
          addState = { step: 'menu', error: ADD_FAIL[r.reason] || 'X Pro didn’t open its list chooser. Nothing changed.' };
          return renderAdd();
        }
        addState.pickerId = r.pickerId;
        addState.names = r.names;
        return renderAdd();
      }
      const fn = {
        home: () => xpro.addColumn('home'),
        notifications: () => xpro.addColumn('notifications'),
        foryou: () => xpro.addFromTab(mappingFor('home'), 'For you'),
        mentions: () => xpro.addFromTab(mappingFor('notifications:all'), 'Mentions'),
        priority: () => xpro.addFromTab(mappingFor('notifications:all'), 'Priority'),
        bookmarks: () => xpro.addBookmarks(),
        scheduled: () => xpro.addColumn('scheduled'),
      }[v];
      if (fn) doAdd(fn);
    }
    addBack.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (addBody.querySelector('#add-q').value || '').trim();
      if (!q) return;
      submitSearch(addState.edit, q);
    });
    // The sheet’s query: a new search column (ed null), or column ed’s.
    function submitSearch(ed, q) {
      if (ed && q === searchQuery(ed.key)) return closeAddSheet();
      if (hasCol('search:' + q + ':Latest')) {
        addState.error = 'A search column for “' + q + '” is already in this deck.';
        addState.q = q;
        return renderAdd();
      }
      noteSearch(q);
      if (ed) return saveSearch(ed, q);
      doAdd(() => xpro.addSearch(q));
    }
    // A saved search from a search column’s … menu, run in that column
    // with Edit Search’s checks. An open sheet closes first (with any list
    // chooser it left in X Pro).
    function runSavedSearch(c, q) {
      const m = mapOf(c);
      if (!m || refuseDelegated(c.key)) return;
      if (addState && addState.step === 'busy') return;
      if (addState) closeAddSheet();
      if (q === searchQuery(c.key)) return;
      if (hasCol('search:' + q + ':Latest')) return toast('A search column for “' + q + '” is already in this deck.', 'info');
      noteSearch(q);
      saveSearch({ vid: c.vid, id: m.id, key: c.key }, q);
    }

    // ---------- saved and recent searches ----------
    // X Pro keeps neither: its only saved search is a whole column. Sweeter
    // keeps both on this Mac, with its settings. The bookmark beside the
    // query saves it, and each search a column gets (added or changed) goes
    // to the front of Recent. A click puts one in the query, to run in a new
    // column (Add a column) or in this one (Edit Search); a search column’s
    // … menu runs a saved one in that column at once.
    const SEARCH_RECENT_MAX = 10;
    const searchList = (k) => (Array.isArray(settings[k]) ? settings[k].filter((q) => typeof q === 'string' && q) : []);
    function noteSearch(q) {
      settings.searchRecent = [q].concat(searchList('searchRecent').filter((x) => x !== q)).slice(0, SEARCH_RECENT_MAX);
      persist();
    }
    function toggleSavedSearch(q) {
      const saved = searchList('searchSaved');
      settings.searchSaved = saved.includes(q) ? saved.filter((x) => x !== q) : [q].concat(saved);
      persist();
    }
    function searchChips() {
      const saved = searchList('searchSaved');
      const recent = searchList('searchRecent').filter((q) => !saved.includes(q));
      if (!saved.length && !recent.length) return '';
      const chip = (q, own) =>
        '<span class="as-chip"><button type="button" class="as-use" data-cmd="as-use" data-v="' + h(q) + '" title="' + h(q) + '">' + h(clipTitle(q)) + '</button>' +
        (own ? '<button type="button" class="as-x" data-cmd="as-unsave" data-v="' + h(q) + '" title="Remove from saved searches" aria-label="Remove “' + h(q) + '” from saved searches">×</button>' : '') + '</span>';
      return '<div class="asaved">' +
        (saved.length ? '<div class="as-row"><span class="as-l">' + icon('bookmarkOn') + 'Saved</span>' + saved.map((q) => chip(q, true)).join('') + '</div>' : '') +
        (recent.length ? '<div class="as-row"><span class="as-l">' + icon('clock') + 'Recent</span>' + recent.map((q) => chip(q, false)).join('') + '<button type="button" class="lnk as-clear" data-cmd="as-clear">Clear</button></div>' : '') +
        '</div>';
    }
    // The bookmark beside the query: filled while the query is saved.
    function paintSaveSearch() {
      const b = addBody.querySelector('.as-save');
      const q = addBody.querySelector('#add-q');
      if (!b || !q) return;
      const v = q.value.trim();
      const on = !!v && searchList('searchSaved').includes(v);
      b.innerHTML = icon(on ? 'bookmarkOn' : 'bookmark');
      b.disabled = !v;
      b.setAttribute('aria-pressed', String(on));
      b.title = on ? 'Remove from saved searches' : 'Save this search';
      b.setAttribute('aria-label', b.title);
    }
    // The chips changed: draw the step again with the query as typed.
    function redrawSearchStep() {
      const q = addBody.querySelector('#add-q');
      if (q) addState.q = q.value;
      renderAdd();
      const nq = addBody.querySelector('#add-q');
      if (nq) {
        nq.focus();
        nq.setSelectionRange(nq.value.length, nq.value.length);
      }
    }
    // A saved search from the command palette: the search step, filled in.
    function openSearchStep(q) {
      if (addState && addState.step === 'busy') return;
      openAddSheet();
      if (isNew(mapping)) return; // X Pro has the screen
      addState = { step: 'search', q };
      redrawSearchStep();
    }

    function toggle(show) {
      settings.visible = show == null ? !settings.visible : !!show;
      if (settings.visible) setTimeout(wake, 0);
      else pauseLoops();
      if (!settings.visible) {
        closePalette();
        closePicker(true);
      }
      applySettings();
      persist();
      if (settings.visible) {
        app.focus({ preventScroll: true });
        schedule(null);
        if (!greeted) greetTimer = setTimeout(greet, 600);
      }
    }

    // ---------- actions (through X Pro’s own buttons) ----------

    // Every post record Sweeter holds, each once: an open conversation’s
    // post and the reader’s are often a record a column holds too, and
    // updatePost’s count flips must not run twice on one record.
    function eachPost(visit) {
      const seen = new Set();
      // quoted: the copy inside another post, which carries less of it.
      const fn = (p, quoted) => {
        if (!p || seen.has(p)) return;
        seen.add(p);
        visit(p, !!quoted);
      };
      for (const s of store.all()) {
        for (const b of s.sorted) {
          if (b.kind === 'post') {
            fn(b.post);
            if (b.post.quote) fn(b.post.quote, true);
          } else if (b.kind === 'thread') b.posts.forEach((p) => fn(p));
          else if (b.kind === 'notification' && b.n.target) fn(b.n.target);
        }
      }
      for (const c of cols.values()) {
        if (!c.detail) continue;
        fn(c.detail.post);
        const d = store.detail(c.detail.id);
        for (const b of d ? d.blocks : []) {
          if (b.kind === 'post') {
            fn(b.post);
            if (b.post.quote) fn(b.post.quote, true);
          } else if (b.kind === 'thread') b.posts.forEach((p) => fn(p));
        }
      }
      if (rd) fn(rd.post);
    }

    // whole: not a quoted copy (which has no quote of its own).
    // Preserves eachPost's search order (timelines, then open conversations,
    // then reader) while short-circuiting immediately on the first match.
    function findPost(id, whole) {
      if (!id) return null;
      const check = (p, quoted) => (p && p.id === id && !(whole && quoted) ? p : null);
      for (const s of store.all()) {
        for (const b of s.sorted) {
          if (b.kind === 'post') {
            const hit = check(b.post, false) || check(b.post.quote, true);
            if (hit) return hit;
          } else if (b.kind === 'thread') {
            for (const p of b.posts) {
              const hit = check(p, false);
              if (hit) return hit;
            }
          } else if (b.kind === 'notification' && b.n.target) {
            const hit = check(b.n.target, false);
            if (hit) return hit;
          }
        }
      }
      for (const c of cols.values()) {
        if (!c.detail) continue;
        let hit = check(c.detail.post, false);
        if (hit) return hit;
        const d = store.detail(c.detail.id);
        for (const b of d ? d.blocks : []) {
          if (b.kind === 'post') {
            hit = check(b.post, false) || check(b.post.quote, true);
            if (hit) return hit;
          } else if (b.kind === 'thread') {
            for (const p of b.posts) {
              hit = check(p, false);
              if (hit) return hit;
            }
          }
        }
      }
      if (rd) {
        const hit = check(rd.post, false);
        if (hit) return hit;
      }
      return null;
    }

    // Shows a post in the first column that has it, `vid` before the others,
    // with its conversation open. False when no column has it.
    function showPost(vid, bkey, url) {
      const sid = (/\/status\/(\d+)/.exec(url || '') || [])[1];
      const order = layout.filter((e) => !removing.has(e.vid)).sort((a, b) => (a.vid === vid ? -1 : b.vid === vid ? 1 : 0));
      for (const e of order) {
        const c = cols.get(e.vid);
        if (!c) continue;
        // A reply in the conversation it was written in is on screen there.
        const here = !bkey && sid && c.detail && c.dlist && c.dlist.querySelector('.cell[data-id="' + sid + '"]');
        if (here) {
          goCol(e.vid, true);
          requestAnimationFrame(() => selectCell(here, true));
          return true;
        }
        let node = (e.vid === vid && bkey && c.nodes.get(bkey)) || (sid && c.list.querySelector('.cell[data-id="' + sid + '"]'));
        if (!node && c.drawnCount < c.visCount) {
          // Beyond the drawn window: draw down to it.
          const s2 = store.get(c.key);
          const k = s2 ? visibleBlocks(s2, c).findIndex((x) => (e.vid === vid && x.b.key === bkey) || blockHas(x.b, sid)) : -1;
          if (k >= 0) {
            c.limit = k + 50;
            renderColumn(c, false);
            node = (e.vid === vid && bkey && c.nodes.get(bkey)) || (sid && c.list.querySelector('.cell[data-id="' + sid + '"]'));
          }
        }
        if (!node) continue;
        goCol(e.vid, true);
        const cell = node.matches('.cell') ? node : node.querySelector('.cell[data-id], .cell[data-note], .cell[data-person]');
        requestAnimationFrame(() => {
          if (cell) selectCell(cell, true);
          const p = sid && findPost(sid);
          if (p && cell && cell.dataset.id === sid) openDetail(c, p);
        });
        return true;
      }
      return false;
    }

    // Change a post everywhere it appears, then redraw only those cells.
    function updatePost(id, fn) {
      postMutVer++;
      eachPost((p) => {
        if (p && p.id === id) fn(p);
      });
      for (const c of cols.values()) {
        let hit = false;
        for (const node of c.nodes.values()) {
          if (node.querySelector('.cell[data-id="' + CSS.escape(id) + '"]') || (node.dataset && node.dataset.id === id)) {
            node.__b = null;
            hit = true;
          }
        }
        if (hit) renderColumn(c, false);
        if (c.detail) renderDetail(c, false);
      }
      for (const rec of popouts.values()) {
        if (rec.w.closed || !rec.nodes) continue;
        let hit = false;
        for (const node of rec.nodes.values()) {
          if (node.querySelector('.cell[data-id="' + CSS.escape(id) + '"]') || node.dataset.id === id) {
            node.__b = null;
            hit = true;
          }
        }
        if (hit) redrawPop(rec);
      }
      if (rd && rd.id === id) renderReaderBar();
    }

    function copyText(text, done) {
      const ic = /^Link /.test(done) ? 'link' : 'check';
      if (native && native.copy) {
        native.copy(text);
        toast(done, ic);
        return;
      }
      navigator.clipboard.writeText(text).then(() => toast(done, ic), () => toast('Copy failed', 'warn'));
    }

    const actButtons = (id, act) => shadow.querySelectorAll('.cell[data-id="' + CSS.escape(id) + '"] [data-act="' + act + '"]');
    // The person's own like, repost or bookmark: the post changes at once,
    // the new icon scales in, and the number rolls up or down, once. Numbers
    // X sends change without motion.
    function flipPost(id, act, fn, up) {
      const old = new Map(Array.from(actButtons(id, act), (b) => [b.closest('.col'), b.querySelector('.cnt.roll b') || b.querySelector('.cnt')]).filter((x) => x[1]).map(([c, n]) => [c, n.textContent]));
      updatePost(id, fn);
      for (const b of actButtons(id, act)) {
        b.classList.add('swap');
        const n = b.querySelector('.cnt');
        const was = old.get(b.closest('.col'));
        if (!n || was == null || was === n.textContent || reduceMotion.matches) continue;
        const now = n.textContent;
        n.className = 'cnt roll' + (up ? '' : ' down');
        n.innerHTML = '<i aria-hidden="true">' + h(was) + '</i><b>' + h(now) + '</b>';
        const mine = n.lastChild;
        setTimeout(() => {
          if (n.lastChild !== mine) return;
          n.className = 'cnt';
          n.textContent = now;
        }, 240);
      }
    }

    // The X Pro column a Sweeter column acts through: its own, a view’s or
    // merge’s base, else the first X Pro column with that timeline (two of
    // the person’s own columns may share one).
    function mapOf(c) {
      const e = c && entryOf(c.vid);
      if (e && e.m) return e.m;
      const b = e && e.base && entryOf(e.base);
      if (b && b.m) return b.m;
      return c ? mappingFor(c.key) : null;
    }

    // Post actions name where they happened: a column’s view id (so each
    // of two copies acts through its own X Pro column) or a source key.
    // When `postId` is given for a merged column, resolve its underlying
    // X Pro source column (or active detail stack) so reveal jumps straight
    // there instead of scanning every column.
    function target(ref, postId) {
      const byVid = ref ? cols.get(ref) : null;
      const col = byVid || (ref ? colOfSrc(ref) : null);
      if (col && col.merge && postId) {
        const dm = col.detail && col.detail.colMap;
        if (dm && (col.detail.id === postId || (store.detail(col.detail.id) && store.detail(col.detail.id).blocks.some((b) => blockHas(b, postId))))) {
          return { col, key: dm.key, m: dm };
        }
        const srcKey = sourceKeyFor(col, postId);
        return { col, key: srcKey || col.key, m: srcKey ? mappingFor(srcKey) : null };
      }
      if (byVid) return { col: byVid, key: byVid.key, m: mapOf(byVid) };
      return { col, key: ref, m: ref ? mappingFor(ref) : null };
    }

    function mappingFor(key) {
      return mapping.find((m) => m.key === key) || null;
    }

    // For a merged column, find the underlying X Pro source column holding `id`
    // so openDetail / reveal jumps straight to that column instead of scanning all columns.
    function sourceKeyFor(c, id) {
      if (!c) return null;
      if (!c.merge) return c.key;
      const srcs = c.merge.srcs || [];
      if (id) {
        let fallback = null;
        for (const k of srcs) {
          const s = store.get(k);
          if (s && s.sorted && s.sorted.some((b) => blockHas(b, id))) {
            if (mappingFor(k)) return k;
            if (!fallback) fallback = k;
          }
        }
        if (fallback) return fallback;
      }
      return srcs.find((k) => mappingFor(k)) || srcs[0] || null;
    }

    // Where the post sits in X Pro’s unfiltered timeline, from 0 (top) to 1
    // (bottom): uses the raw store order so filters, Views, and WIN caps stay accurate.
    function hintFor(id, key) {
      const s = key && store.get(key);
      if (s && s.sorted && s.sorted.length) {
        const idx = s.sorted.findIndex((b) => blockHas(b, id));
        if (idx >= 0) return idx / s.sorted.length;
      }
      const c = (key && cols.get(key)) || colOfSrc(key);
      if (!c) return null;
      const cells = cellsOf(c);
      const i = cells.findIndex((x) => x.dataset.id === id);
      return i < 0 || !cells.length ? null : i / cells.length;
    }

    const FAIL = {
      notfound: 'X Pro doesn’t have this post loaded, so nothing changed.',
      nobutton: 'X Pro shows no button for that on this post.',
      nomenu: 'X Pro’s repost menu didn’t open. Nothing changed.',
      behind: 'X Pro doesn’t show this conversation, so nothing changed. Close it and try again.',
      delegated: 'That column acts as another account in X Pro, so nothing changed.',
    };

    // A vote in a post's poll, pressed in X Pro's own card. It shows at
    // once, as X Pro's does, and goes back if X Pro doesn't take it.
    const VOTE_FAIL = {
      nopoll: 'X Pro doesn’t show this poll, so nothing was voted.',
      closed: 'X Pro shows this poll’s results: it has ended, or you voted elsewhere.',
      nochoice: 'X Pro’s poll doesn’t match this one any more, so nothing was voted.',
    };
    async function doVote(id, key, i) {
      if (refuseDelegated(key)) return;
      const p = findPost(id);
      const c = p && !p.unavailable && p.card;
      if (!c || c.kind !== 'poll' || c.selected || !c.choices[i - 1]) return;
      const label = c.choices[i - 1].label;
      const base = c.choices[i - 1].count;
      // Absolute, so a post that shares its card with a copy counts once.
      const set = (on) => (q) => {
        if (!q.card || q.card.kind !== 'poll' || !q.card.choices[i - 1]) return;
        q.card.selected = on ? i : null;
        q.card.choices[i - 1].count = base + (on ? 1 : 0);
      };
      updatePost(id, set(true));
      const t = target(key, id);
      const r = await xpro.votePoll(id, t.m, i, label, hintFor(id, t.key));
      if (!r.ok) {
        updatePost(id, set(false));
        toast(VOTE_FAIL[r.reason] || FAIL[r.reason] || 'X Pro didn’t take that vote. Try again.', 'warn');
      }
    }

    async function doLike(id, key) {
      if (refuseDelegated(key)) return;
      const p = findPost(id);
      if (!p || p.unavailable) return;
      const want = !p.state.liked;
      const flip = (on) => (q) => {
        q.state.liked = on;
        q.counts.like = Math.max(0, q.counts.like + (on ? 1 : -1));
      };
      flipPost(id, 'like', flip(want), want);
      if (want) playSound('like');
      const t = target(key, id);
      const r = await xpro.setLiked(id, t.m, want, hintFor(id, t.key));
      if (!r.ok) {
        updatePost(id, flip(!want));
        toast(FAIL[r.reason] || 'X Pro didn’t confirm that. Try again.', 'warn');
      }
      return r.ok;
    }

    // How many bookmarks X Pro is working on: each opens and closes a
    // conversation in its column, so what presses there next waits for them.
    let bookmarking = 0;
    async function addToFolder(p, key, open) {
      while (bookmarking) await new Promise((done) => setTimeout(done, 100));
      // A reply is only in its conversation: with that closed, X Pro has no
      // such post to press.
      const t = target(key, p.id);
      const now = t.col && t.col.detail;
      const has = (blocks) => (blocks || []).some((b) => blockHas(b, p.id));
      const here = (now && (now.id === p.id || has((store.detail(now.id) || {}).blocks))) || has((store.get(t.key) || {}).sorted);
      if (open && !here) return toast('Open the conversation again to add this post to a folder.', 'info');
      const item = 'Bookmark to Folder';
      return runPostX(p, key, 'share', item, xRule(item));
    }

    // What X Pro has open in the post's column for what Sweeter shows there (a
    // view and its column share one), once it has finished opening and closing:
    // how many levels, and whether the top one is this post's conversation.
    async function stackUnder(t, id) {
      const c = Array.from(cols.values()).find((x) => x.detail && t.m && t.m.id && (detailMap(x) || {}).id === t.m.id) || t.col;
      if (!c) return {};
      const top = c.detail;
      let levels = 0;
      let focal = false;
      await Promise.resolve(c.leaving).catch(() => {});
      for (let d = top; d; d = d.back) {
        const r = await Promise.resolve(d.asked).catch(() => null);
        await Promise.resolve(d.turned).catch(() => {}); // sorted, or another tab
        if (!r || !(r.ok || r.pushed)) continue;
        levels += (r.levels || 1) + (d.over || 0);
        if (d === top) focal = d.id === id;
      }
      // Opened or closed while this waited: once more.
      return c.detail === top ? { levels, focal } : stackUnder(t, id);
    }

    // X Pro bookmarks only from an opened conversation, so this takes a
    // second: the icon fills at once and goes back if X Pro says no.
    async function doBookmark(id, key) {
      if (refuseDelegated(key)) return;
      const p = findPost(id);
      if (!p || p.unavailable) return;
      const want = !p.state.bookmarked;
      const flip = (on) => (q) => {
        q.state.bookmarked = on;
        q.counts.bookmark = Math.max(0, q.counts.bookmark + (on ? 1 : -1));
      };
      flipPost(id, 'bookmark', flip(want), want);
      if (want) playSound('bookmark');
      holds.add('bookmark');
      let r;
      const t = target(key, id);
      const open = t.col && t.col.detail; // the conversation it was in, if any
      bookmarking++;
      try {
        r = await xpro.setBookmarked(id, t.m, want, hintFor(id, t.key), await stackUnder(t, id));
      } finally {
        bookmarking--;
        setTimeout(() => holds.delete('bookmark'), 900);
      }
      if (!r.ok) {
        updatePost(id, flip(!want));
        toast(FAIL[r.reason] || 'X Pro didn’t confirm that. Try again.', 'warn');
      } else if (want) {
        // X's own message has this button too. Its menu offers the folders for
        // a post already bookmarked (X Pro's module 617250, read 2026-12-28).
        toast('Bookmarked', 'bookmark', { label: 'Add to Folder', title: 'Choose a bookmark folder', run: () => addToFolder(p, key, open) });
      } else toast('Bookmark removed', 'bookmark');
    }

    async function doRepost(id, key) {
      if (refuseDelegated(key)) return;
      const p = findPost(id);
      if (!p || p.unavailable) return;
      const want = !p.state.reposted;
      const flip = (on) => (q) => {
        q.state.reposted = on;
        q.counts.repost = Math.max(0, q.counts.repost + (on ? 1 : -1));
      };
      flipPost(id, 'repost', flip(want), want);
      const t = target(key, id);
      const r = await xpro.setReposted(id, t.m, want, hintFor(id, t.key));
      if (!r.ok) {
        updatePost(id, flip(!want));
        toast(FAIL[r.reason] || 'X Pro didn’t confirm that. Try again.', 'warn');
      } else toast(want ? 'Reposted' : 'Repost removed', 'repost');
    }

    // ---------- compose ----------
    //
    // Sweeter’s own compose window. Posting opens X Pro’s composer out of
    // sight, pastes the text, checks that it arrived intact, and presses X
    // Pro’s Post (or Reply) button: one press, because the person pressed Post.

    let compose = null;
    let posting = false;
    let postWord = 'Post'; // the button's word while nothing is being sent
    let postHeld = null; // the compose whose post waits for a photo still being fitted or split
    let altAsk = null; // the compose waiting on X Pro's image description reminder
    // Drafts: one per reply or quote target, and as many new posts as you
    // keep (each New Post starts its own). Saved on this Mac as you write,
    // so a quit, a reload or a crash keeps them; closing a window that holds
    // something asks to Save or Delete it, and Drafts lists the rest. X Pro
    // saves a draft only when asked (its autosave is off). Attached files
    // stay in memory only. A draft is kept 30 days, the newest 50 at most.
    const DRAFT_DAYS = 30;
    const DRAFT_MAX = 50;
    const THREAD_MAX = 25; // posts in a thread, as X Pro allows (module 89438)
    const drafts = new Map(
      Object.entries(opts.drafts || {})
        .filter(([, d]) => d && typeof d.text === 'string' && Date.now() - (d.at || 0) < DRAFT_DAYS * 864e5)
        .map(([k, d]) => [k, { text: d.text, styles: d.styles || null, reply: d.reply || 'Everyone', gif: d.gif || null, poll: draftPoll(d.poll), marks: Sweeter.text.marksOf(d.marks), leaveOut: draftLeft(d.leaveOut), community: draftCommunity(d.community), more: draftMore(d.more), when: d.when || null, files: [], at: d.at, saved: true, xid: d.xid || null, xtext: typeof d.xtext === 'string' ? d.xtext : null, xsig: typeof d.xsig === 'string' ? d.xsig : null, xmedia: d.xmedia | 0 }]),
    );
    // X Pro has one composer, so what opens it takes turns, each to its end:
    // a post (with the question X Pro may ask first), an edit, Open in X
    // Pro, a draft on X saved, opened or deleted, a GIF search, the list of
    // Communities. Resolves to what the step returned, or undefined when it
    // threw. Every wait in xpro.js has its own limit, so a step ends by
    // itself; one cut off would still be pressing X Pro's buttons as the
    // next began. A step never waits for one queued after it.
    let xWork = Promise.resolve();
    const xStep = (fn) =>
      (xWork = xWork.then(fn).catch((e) => {
        if (native) native.log('composer step failed: ' + ((e && e.message) || e));
      }));
    // X Pro's composer still closes for a moment after the step before.
    const composerGone = (ms) => until(() => !xpro.composerOpen() && !xpro.dialogOpen(), ms);
    // The drafts on X being deleted, out of the list already.
    const xGoing = new Set();
    // A new post's key carries its own id ('new:' alone is a draft from
    // before there were many).
    const draftKey = (c) => c.kind + ':' + ((c.kind === 'new' ? c.draftId : c.id) || '');
    const newDraftId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    // A saved poll, as far as it still makes sense: up to four choices of
    // text, and a length inside X Pro's rules.
    function draftPoll(p) {
      if (!p || !Array.isArray(p.choices)) return null;
      const choices = p.choices.slice(0, 4).map((c) => String(c || '').slice(0, Sweeter.text.POLL_CHOICE_MAX));
      while (choices.length < 2) choices.push('');
      const L = Sweeter.text.pollLength(p);
      return { choices, days: L.days, hours: L.hours, minutes: L.minutes };
    }
    // Who a reply leaves out (handles), and the Community a post goes to.
    function draftLeft(list) {
      return Array.from(new Set((Array.isArray(list) ? list : []).filter((h) => /^\w{1,15}$/.test(h)).map((h) => h.toLowerCase()))).slice(0, 50);
    }
    function draftCommunity(name) {
      return typeof name === 'string' ? name.trim().slice(0, 100) : '';
    }
    // A thread's later posts in a saved draft (its first is the draft
    // itself): up to 24 more, each with text, styles, a GIF, and a poll.
    function draftMore(list) {
      return (Array.isArray(list) ? list : [])
        .filter((p) => p && typeof p.text === 'string')
        .slice(0, THREAD_MAX - 1)
        .map((p) => ({ text: p.text, styles: p.styles || null, gif: p.gif || null, poll: draftPoll(p.poll), marks: Sweeter.text.marksOf(p.marks), files: [] }));
    }
    // Written at once: typing reaches here at most every 600 ms (draftSoon),
    // and a close, a post or a hand-off must be on disk before a quit. Only
    // what can come back is written: a draft that is only attachments isn't.
    function storeDrafts() {
      const out = {};
      const kept = Array.from(drafts.entries()).filter(([, d]) => [d].concat(d.more || []).some((p) => (p.text || '').trim() || p.gif || p.poll));
      const slim = (p) => Object.assign({ text: p.text, styles: p.styles || null, gif: p.gif || null, poll: p.poll || null }, p.marks ? { marks: p.marks } : null);
      for (const [k, d] of kept.sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, DRAFT_MAX)) out[k] = Object.assign(slim(d), d.leaveOut && d.leaveOut.length ? { leaveOut: d.leaveOut } : null, d.community ? { community: d.community } : null, { reply: d.reply || 'Everyone', more: (d.more || []).map(slim), when: d.when || null, at: d.at || Date.now() }, d.xid ? { xid: d.xid, xtext: d.xtext || '', xsig: d.xsig || '', xmedia: d.xmedia | 0 } : null);
      save({ drafts: out });
      renderDrafts();
    }
    // The open compose window's posts become its draft (or, emptied, drop it).
    // stash false: the text box is not to be trusted (pagehide).
    function keepDraft(c, stash) {
      const key = draftKey(c);
      if (c === compose && stash !== false) stashPost();
      const t = c.thread;
      const unchanged = c.kind === 'edit' && editUnchanged(c, t[0]);
      if (!unchanged && t.some((p) => postFilled(p) || (p.held && p.held.length))) {
        const old = drafts.get(key);
        // Media only the Mac window can show (held) go back with their post.
        const one = (p) => ({ text: p.text, files: (p.files || []).concat(p.held || []), gif: p.gif, styles: p.styles, poll: p.poll ? draftPoll(p.poll) : null, marks: p.marks || null });
        const d = Object.assign(one(t[0]), { reply: cmpReply.value, leaveOut: c.leaveOut || [], community: c.community || '', more: t.slice(1).map(one), when: c.when || null }, c.xid ? { xid: c.xid, xtext: c.xtext, xsig: old && old.xid === c.xid ? old.xsig : null, xmedia: old && old.xid === c.xid ? old.xmedia | 0 : 0 } : null);
        const sig = (x) => JSON.stringify([x].concat(x.more || []).map((p) => [p.text, p.gif || null, p.styles || null, p.poll || null, p.marks || null]).concat([x.reply, x.when || null, x.leaveOut || [], x.community || '']));
        const same = old && sig(old) === sig(d);
        const files = (x) => [x.files].concat((x.more || []).map((p) => p.files));
        if (same && files(old).length === files(d).length && files(old).every((f, i) => f === files(d)[i])) return;
        drafts.set(key, Object.assign(d, { at: same ? old.at : Date.now() }));
      } else if (!drafts.delete(key)) return;
      storeDrafts();
    }

    // ---------- the Drafts list ----------
    // Every kept draft but the open one and edits (an edit's draft is the
    // post itself), newest first: its first words, and when, what it
    // answers, and what it holds.
    const draftFilled = (d) => [d].concat(d.more || []).some((p) => (p.text || '').trim() || p.gif || p.poll || (p.files && p.files.length));
    function draftList() {
      const open = compose ? draftKey(compose) : '';
      const mine = Array.from(drafts.entries())
        .filter(([k, d]) => k !== open && !k.startsWith('edit:') && draftFilled(d))
        .map(([k, d]) => ({ key: k, title: draftTitle(d), info: draftInfo(k, d), at: d.at || 0 }));
      const onX = xDraftList().map((d) => ({ key: 'xd:' + d.id, title: xDraftTitle(d), info: xDraftInfo(d), at: d.at }));
      return mine
        .concat(onX)
        .sort((a, b) => b.at - a.at)
        .map(({ key, title, info }) => ({ key, title, info }));
    }

    // ---------- drafts on X ----------
    // X's own drafts (X Pro's Drafts column, store.xDrafts) beside the ones
    // on this Mac. One opened here becomes a draft here that remembers it
    // (xid, and xtext, its text on X then): X's copy is left out of the
    // list while X still holds that text, and goes when this one is posted
    // or deleted. An edit made on X since shows X's copy again.
    function xDraftList() {
      const list = settings.xDrafts !== false && store.xDrafts();
      if (!list) return [];
      const linked = new Map();
      for (const d of drafts.values()) if (d.xid) linked.set(d.xid, d.xtext);
      if (compose && compose.xid) linked.set(compose.xid, compose.xtext);
      return list.filter((d) => !xGoing.has(d.id) && !(linked.has(d.id) && linked.get(d.id) === d.text));
    }
    // A draft Sweeter's window can hold: text, with bold and italic, alone.
    // X keeps the rest (its media, the post it answers or quotes, a thread)
    // in its own composer.
    const xDraftHere = (d) => !d.media.length && !d.reply && !d.quote && !d.more.length;
    function xDraftTitle(d) {
      const line = (d.text.trim().split('\n')[0] || '').trim();
      if (line) return line.length > 60 ? line.slice(0, 59).trimEnd() + '…' : line;
      return d.reply ? 'A reply' : d.media.length ? (d.media[0].type === 'video' ? 'A video' : d.media[0].type === 'gif' ? 'A GIF' : 'Photos') : 'A post';
    }
    function xDraftInfo(d) {
      const parts = ['On X'];
      const t = new Date(d.at || Date.now());
      const today = new Date();
      parts.push(t.toDateString() === today.toDateString() ? 'Today, ' + t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : t.toLocaleDateString([], { month: 'short', day: 'numeric' }));
      if (d.reply) parts.push('Reply to ' + (d.replyTo ? '@' + d.replyTo : 'a post'));
      else if (d.quote) parts.push('Quote');
      if (d.more.length) parts.push('Thread of ' + (1 + d.more.length));
      else if (d.media.length) parts.push(Sweeter.text.mediaWords(d.media.map((m) => m.type)));
      return parts.join(' · ');
    }
    // How xpro.js finds a draft in the column: its place in X's list.
    function xDraftRef(id) {
      const list = store.xDrafts() || [];
      const at = list.findIndex((d) => d.id === id);
      return at < 0 ? null : { at, text: list[at].text, replyTo: list[at].replyTo };
    }
    const X_DRAFT_FAIL = {
      busy: 'X Pro is busy with another post or dialog. Try again in a moment.',
      nodraft: 'Sweeter can’t find that draft in X Pro’s Drafts column. Nothing changed.',
      noopen: 'X Pro’s composer didn’t open that draft.',
      noload: 'X Pro opened that draft empty, so Sweeter closed it again. It’s still in your drafts on X.',
      noedit: 'X Pro’s Drafts column didn’t start choosing. Nothing was deleted.',
      notick: 'X Pro’s Drafts column didn’t take the choice. Nothing was deleted.',
      noconfirm: 'X Pro didn’t ask to delete. Nothing was deleted.',
      nochange: 'X Pro didn’t confirm the delete. Check Drafts in X Pro (⌥X).',
      nocolumn: 'This deck has no Drafts column now.',
    };
    // A draft on X: text into Sweeter's window; anything else into X Pro's
    // composer, where it opens with what X holds, as Open in X Pro does.
    function openXDraft(id) {
      const d = (store.xDrafts() || []).find((x) => x.id === id);
      if (!d) return renderDrafts();
      if (xDraftHere(d)) {
        const draftId = newDraftId();
        const styles = d.styles.bold.length || d.styles.italic.length ? { bold: d.styles.bold, italic: d.styles.italic } : null;
        const entry = { text: d.text, styles, reply: 'Everyone', gif: null, poll: null, more: [], when: null, files: [], at: Date.now(), xid: d.id, xtext: d.text };
        drafts.set('new:' + draftId, Object.assign(entry, { xsig: xSig(entry) }));
        storeDrafts();
        return openCompose('new', null, null, draftId);
      }
      const m = mappingFor('x:drafts');
      const ref = xDraftRef(id);
      if (!m || !m.id || !ref) return toast(X_DRAFT_FAIL.nocolumn, 'warn');
      if (compose && cmpOpen()) closeCompose(true);
      openInXPro(m.id, () => xDraftRef(id), X_DRAFT_FAIL);
    }
    // A draft or a scheduled post into X Pro's composer, for the person to
    // go on with there. ref(): its place in the column, once its turn comes.
    function openInXPro(colId, ref, fail) {
      return xproHandoff(async () => {
        const r = await xStep(async () => {
          await composerGone(2000);
          const at = ref();
          return at ? xpro.openXDraft(colId, at) : { ok: false, reason: 'nodraft' };
        });
        return r && r.ok ? r : { ok: false, msg: fail[r && r.reason] || fail.noopen };
      }, () => xpro.composerOpen() || xpro.dialogOpen());
    }
    // ---------- saving to X ----------
    // Save (⌘S, the close sheet's Save, the Mac window's) also saves a new
    // post's draft to X, so X's other apps have it: its text with bold and
    // italic, and its photos, video, or GIF. X keeps no poll, send time, or
    // who can reply, and Sweeter sends no thread or reply there: those stay
    // on this Mac only. Saved again after a change, the copy on X is
    // replaced: a new draft, then the old one deleted. A deck with no Drafts
    // column gets one first (kept out of sight). It waits its turn (xStep).
    const xSig = (d) => {
      const st = d.styles && ((d.styles.bold || []).length || (d.styles.italic || []).length) ? [d.styles.bold || [], d.styles.italic || []] : null;
      return JSON.stringify([d.text || '', st, d.gif ? d.gif.id || d.gif.url || '' : null, (d.files || []).map((f) => [f.name || '', f.size || 0, f.type || '', f.__alt || ''])]);
    };
    const X_SAVE_FAIL = {
      held: 'X Pro’s composer holds a post you started there, so Sweeter left it alone.',
      busy: 'X Pro was busy with another post or dialog.',
      noopen: 'X Pro’s composer didn’t open.',
      upload: 'X Pro didn’t take the media.',
      nosave: 'X Pro didn’t offer to save it.',
      unsaved: 'X didn’t confirm the save.',
      nocolumn: 'X Pro didn’t add a Drafts column to this deck.',
    };
    const xListed = (id) => (store.xDrafts() || []).some((x) => x.id === id);
    async function until(check, ms) {
      for (const end = Date.now() + ms; Date.now() < end; ) {
        if (check()) return true;
        await new Promise((r) => setTimeout(r, 200));
      }
      return check();
    }
    function saveToX(key) {
      if (settings.xDrafts === false || !key || !key.startsWith('new:')) return;
      const d = drafts.get(key);
      if (!d || (d.more || []).length || d.poll || !((d.text || '').trim() || d.gif || (d.files || []).length)) return;
      const sig = xSig(d);
      // X has this one already.
      if (d.xid && d.xsig === sig && xListed(d.xid)) return;
      // Media live here only until Sweeter quits: a copy on X saved with
      // some keeps them, rather than give way to one without.
      const files = d.files || [];
      if (d.xid && d.xmedia && !d.gif && !files.length) return;
      const say = (msg) => toast('Your draft is saved on this Mac. ' + msg, 'warn');
      // The Mac window sends its media's bytes before Save; without them
      // (it couldn't read a file) there is nothing to give X.
      if (files.some((f) => !(f instanceof Blob))) return say('Sweeter didn’t get the media from its window, so it isn’t on X.');
      const snap = { text: d.text || '', styles: d.styles || null, files: files.slice(), gif: d.gif || null };
      xStep(async () => {
        if (!mappingFor('x:drafts') && !(await addDraftsColumn())) return say(X_SAVE_FAIL.nocolumn);
        // The copy it replaces must be found in X's list, which X Pro asks
        // for as the column opens.
        if (d.xid && !(await until(() => store.xDrafts(), 6000))) return say('X Pro hasn’t listed your drafts on X yet. Try again in a moment.');
        await composerGone(2000);
        const r = await xpro.saveXDraft(snap);
        if (!r.ok) return say(X_SAVE_FAIL[r.reason] || 'X Pro didn’t save it to X.');
        const now = drafts.get(key);
        const old = now ? now.xid : d.xid;
        // The copy it replaces leaves the list now, before X deletes it.
        if (old && old !== r.id) xGoing.add(old);
        if (now) {
          Object.assign(now, { xid: r.id, xtext: snap.text, xsig: sig, xmedia: snap.files.length + (snap.gif ? 1 : 0) });
          storeDrafts();
          if (compose && draftKey(compose) === key) {
            Object.assign(compose, { xid: r.id, xtext: snap.text });
            if (cmpStatus.textContent === 'Draft saved') cmpStatus.textContent = 'Draft saved, on X too';
          }
        }
        // Sweeter finds a draft in X Pro's column by X's list, which X
        // Pro asks for again after the save.
        await until(() => xListed(r.id), 6000);
        // Posted or deleted while X saved it: the new copy goes too.
        if (!now || !drafts.has(key)) await deleteXDraftsNow([r.id]);
        if (old && old !== r.id) await deleteXDraftsNow([old]);
      });
    }

    // A Drafts column for the deck, out of sight: X Pro's picker as Add
    // Column uses it, without what a column the person adds gets (its
    // place in a group, Sweeter moving to it).
    async function addDraftsColumn() {
      for (let i = 0; i < 40 && colOp; i++) await new Promise((r) => setTimeout(r, 250));
      if (colOp) return false;
      colOp = true;
      holds.add('add');
      let r;
      try {
        r = await xpro.addColumn('drafts');
      } catch (e) {
        r = { ok: false };
      } finally {
        holds.delete('add');
        colOp = false;
      }
      if (!r.ok) {
        if (r.pickerId) xpro.removePicker(r.pickerId);
        return false;
      }
      return until(() => {
        remap(true);
        return !!mappingFor('x:drafts');
      }, 6000);
    }

    // A post is on its way (sent, partly sent, or going on in X Pro's
    // composer to be sent) or its draft deleted: the X copy it came from goes.
    function xCopyGone(c) {
      const was = drafts.get(draftKey(c));
      const xid = c.xid || (was && was.xid);
      if (xid) deleteXDrafts([xid]);
    }
    // Deletes drafts from X; a failure is said, and the list shows them still.
    function deleteXDrafts(ids) {
      return xStep(() => deleteXDraftsNow(ids));
    }
    async function deleteXDraftsNow(ids) {
      for (const id of ids) xGoing.add(id);
      renderDrafts();
      try {
        return await deleteXDraftsRun(ids);
      } finally {
        for (const id of ids) xGoing.delete(id);
        renderDrafts();
      }
    }
    async function deleteXDraftsRun(ids) {
      await composerGone(6000);
      const m = mappingFor('x:drafts');
      const refs = ids.map(xDraftRef).filter(Boolean);
      if (!refs.length) return;
      if (!m || !m.id) return toast(X_DRAFT_FAIL.nocolumn, 'warn');
      const r = await xpro.deleteXDrafts(m.id, refs);
      if (!r.ok) toast('Your draft on X is still there. ' + (X_DRAFT_FAIL[r.reason] || ''), 'warn');
    }
    // ---------- scheduled posts ----------
    // X Pro's Scheduled column, drawn from what it last listed
    // (store.xScheduled), soonest first. Edit opens one in X Pro's own
    // composer, where Update saves it; Delete asks here, then goes through
    // the column's Edit, as Drafts does (xpro.js).
    const schedGoing = new Set();
    // The column's list and foot, for the column or its own window.
    function scheduledView(c) {
      const list = store.xScheduled();
      const ctx = { settings: colSettings(c), now: Date.now(), viewer, expanded, originals };
      const shown = (list || []).filter((d) => !schedGoing.has(d.id));
      return {
        html: shown.map((d) => R.scheduled(d, ctx)).join(''),
        foot: !list ? 'X Pro hasn’t listed your scheduled posts yet.<br><button class="more" type="button" data-cmd="xpro">Show X Pro</button>' : !shown.length ? 'You have no scheduled posts. To schedule one, choose a time in the composer.' : '',
      };
    }
    function renderScheduled(c) {
      const v = scheduledView(c);
      c.list.innerHTML = v.html;
      c.foot.innerHTML = v.foot;
      c.rendered = true;
    }
    function renderScheduledCols() {
      for (const c of cols.values()) if (c.key === 'x:scheduled') renderColumn(c, false);
      for (const rec of popouts.values()) if (rec.c.key === 'x:scheduled') drawPop(rec);
    }
    // How xpro.js finds a scheduled post in the column: its place in X's
    // list, and what it says.
    function schedRef(id) {
      const list = store.xScheduled() || [];
      const at = list.findIndex((d) => d.id === id);
      return at < 0 ? null : { at, text: list[at].text, replyTo: list[at].replyTo };
    }
    const X_SCHED_FAIL = {
      busy: 'X Pro is busy with another post or dialog. Try again in a moment.',
      nodraft: 'Sweeter can’t find that post in X Pro’s Scheduled column. Nothing changed.',
      noopen: 'X Pro’s composer didn’t open that post.',
      noload: 'X Pro opened that post empty, so Sweeter closed it again. It’s still scheduled.',
      noedit: 'X Pro’s Scheduled column didn’t start choosing. Nothing was deleted.',
      notick: 'X Pro’s Scheduled column didn’t take the choice. Nothing was deleted.',
      noconfirm: 'X Pro didn’t ask to delete. Nothing was deleted.',
      nochange: 'X Pro didn’t confirm the delete. Check Scheduled in X Pro (⌥X).',
      nocolumn: 'This deck has no Scheduled column now.',
    };
    function openScheduled(id) {
      const m = mappingFor('x:scheduled');
      const ref = schedRef(id);
      if (!m || !m.id || !ref) return toast(X_SCHED_FAIL.nocolumn, 'warn');
      if (compose && cmpOpen()) closeCompose(true);
      openInXPro(m.id, () => schedRef(id), X_SCHED_FAIL);
    }
    function askDeleteScheduled(id) {
      const d = (store.xScheduled() || []).find((x) => x.id === id);
      if (!d) return;
      const T = Sweeter.text;
      const when = d.when ? T.whenLabel(T.whenOf(new Date(d.when)), Date.now()) : '';
      showConfirm('Delete this scheduled post' + (when && !d.failed ? ', due ' + when : '') + '? X won’t send it, and this can’t be undone.', 'Delete Post', () => xStep(() => deleteScheduled(id)));
    }
    async function deleteScheduled(id) {
      await composerGone(6000);
      const m = mappingFor('x:scheduled');
      const ref = schedRef(id);
      if (!ref) return;
      if (!m || !m.id) return toast(X_SCHED_FAIL.nocolumn, 'warn');
      schedGoing.add(id);
      renderScheduledCols();
      try {
        const r = await xpro.deleteXDrafts(m.id, [ref]);
        if (r.ok) toast('Scheduled post deleted', 'info');
        else toast('Your post is still scheduled. ' + (X_SCHED_FAIL[r.reason] || ''), 'warn');
      } finally {
        schedGoing.delete(id);
        renderScheduledCols();
      }
    }

    function draftTitle(d) {
      const line = ((d.text || '').trim().split('\n')[0] || '').trim();
      if (line) return line.length > 60 ? line.slice(0, 59).trimEnd() + '…' : line;
      return d.poll ? 'A poll' : d.gif ? 'A GIF' : d.files && d.files.length ? 'Photos' : 'A thread';
    }
    function draftInfo(k, d) {
      const parts = [];
      const t = new Date(d.at || Date.now());
      const today = new Date();
      const yest = new Date(today.getTime() - 864e5);
      const same = (a, b) => a.toDateString() === b.toDateString();
      parts.push(same(t, today) ? 'Today, ' + t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : same(t, yest) ? 'Yesterday' : t.toLocaleDateString([], { month: 'short', day: 'numeric' }));
      const kind = k.slice(0, k.indexOf(':'));
      if (kind === 'reply' || kind === 'quote') {
        const p = findPost(k.slice(k.indexOf(':') + 1));
        parts.push((kind === 'reply' ? 'Reply to ' : 'Quote of ') + (p ? '@' + p.author.handle : 'a post'));
      }
      const n = 1 + (d.more || []).length;
      if (n > 1) parts.push('Thread of ' + n);
      else if (d.poll) parts.push('Poll');
      else if (d.gif) parts.push('GIF');
      else if (d.files && d.files.length) parts.push(Sweeter.text.mediaWords(d.files.map((f) => f.type)));
      const due = Sweeter.text.whenDate(d.when);
      if (due && due.getTime() > Date.now()) parts.push('Sends ' + due.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }));
      return parts.join(' · ');
    }
    // The Drafts button's count, and the open list, as the drafts are now.
    function renderDrafts() {
      const list = draftList();
      cmpDr.hidden = !compose || compose.kind === 'edit' || !list.length;
      cmpDrN.textContent = list.length ? ' ' + list.length : '';
      if (cmpDr.hidden) closeDraftList();
      if (cmpDl.hidden) return;
      cmpDl.innerHTML =
        list
          .map((d) => '<div class="dl-row"><button class="dl-open" type="button" role="menuitem" data-cmd="cmp-draft-open" data-key="' + h(d.key) + '"><span class="dl-t">' + h(d.title) + '</span><span class="dl-i">' + h(d.info) + '</span></button><button class="dl-x" type="button" data-cmd="cmp-draft-del" data-key="' + h(d.key) + '" title="Delete this draft" aria-label="Delete draft: ' + h(d.title) + '">×</button></div>')
          .join('') + '<div class="dl-foot">Drafts stay on this Mac for ' + DRAFT_DAYS + ' days. ⌘S saves the open post' + (settings.xDrafts !== false ? ', here and on X.' : '.') + '</div>';
    }
    // g f: a compose window with its Drafts list open (the Mac window's
    // Drafts are its pill's menu).
    function showDraftList() {
      if (!compose || !cmpOpen()) openCompose('new');
      if (compose && !macCmp && cmpDl.hidden && draftList().length) toggleDraftList();
    }
    function toggleDraftList() {
      if (!cmpDl.hidden) return closeDraftList();
      cmpDl.hidden = false;
      cmpDr.setAttribute('aria-expanded', 'true');
      renderDrafts();
      const first = cmpDl.querySelector('.dl-open');
      if (first) first.focus();
    }
    function closeDraftList() {
      cmpDl.hidden = true;
      cmpDr.setAttribute('aria-expanded', 'false');
    }
    // A draft from the list into the window; the open one is kept first.
    function openDraft(key) {
      closeDraftList();
      const i = key.indexOf(':');
      const kind = key.slice(0, i);
      const rest = key.slice(i + 1);
      if (kind === 'xd') return openXDraft(rest);
      if (!drafts.has(key)) return renderDrafts();
      if (kind === 'new') return openCompose('new', null, null, rest);
      if (!findPost(rest)) return toast('Sweeter can’t find the post this draft ' + (kind === 'reply' ? 'replies to' : 'quotes') + '. Scroll to it in a column, then open the draft again.', 'warn');
      openCompose(kind, rest);
    }
    function deleteDraft(key) {
      if (key.startsWith('xd:')) return deleteXDrafts([key.slice(3)]);
      const d = drafts.get(key);
      if (!d) return renderDrafts();
      if (d.xid) deleteXDrafts([d.xid]);
      drafts.delete(key);
      dropFiles(d.files || []);
      for (const p of d.more || []) dropFiles(p.files || []);
      storeDrafts();
      renderDrafts();
    }
    // ⌘S: the open post is kept now, and the window says so.
    function saveDraftNow() {
      if (!compose) return;
      if (photoWork) return afterPhoto(false, saveDraftNow);
      keepDraft(compose);
      cmpStatus.textContent = 'Draft saved';
      saveToX(draftKey(compose));
    }
    // Closing a window that holds something asks first (Save, Cancel, or
    // Delete Draft), as a Mac app asks about a document; an empty one, or an
    // edit (its draft is the post itself), just closes. Asked again while
    // asking: Cancel. true while it asks.
    function askClose() {
      if (!compose) return false;
      if (!cmpSave.hidden) {
        closeSave();
        return true;
      }
      stashPost();
      const filled = compose.kind !== 'edit' && compose.thread.some((p) => postFilled(p) || (p.held && p.held.length));
      if (!filled) {
        closeCompose(true);
        return false;
      }
      closeDraftList();
      cmpSave.hidden = false;
      cmpSave.querySelector('.cmp-ask-go').focus();
      return true;
    }
    function closeSave() {
      saveWaits = null;
      cmpSave.hidden = true;
      if (compose) cmpText.focus();
    }

    // ---------- a thread ----------
    // compose.thread holds every post of the window; the one at compose.at
    // is live (its text in the text box, its media, GIF, poll and styles on
    // compose), and stashPost copies it back before anything reads the list.
    // X Pro takes up to THREAD_MAX posts in a thread (module 89438).
    const emptyPost = () => ({ text: '', styles: { bold: [], italic: [] }, files: [], gif: null, poll: null });
    const postFilled = (p) => !!(p && ((p.text || '').trim() || (p.files && p.files.length) || p.gif || p.poll));
    // held: the Mac window's media this post keeps while the web window shows it.
    function livePost() {
      const was = compose.thread && compose.thread[compose.at];
      return { text: cmpText.value, styles: syncedStyles(), files: compose.files, gif: compose.gif, poll: compose.poll, held: (was && was.held) || null, marks: (was && was.marks) || null };
    }
    function stashPost() {
      if (compose && compose.thread) compose.thread[compose.at] = livePost();
    }
    // Post i into the window, as openCompose does with a draft.
    function loadPost(i) {
      const c = compose;
      const p = c.thread[i];
      closeDesc(false);
      c.at = i;
      cmpText.value = p.text;
      c.styles = { bold: (p.styles && p.styles.bold) || [], italic: (p.styles && p.styles.italic) || [] };
      c.prev = p.text;
      c.files = p.files.slice();
      c.gif = p.gif || null;
      c.poll = p.poll && !(c.kind === 'quote' && i === 0) ? draftPoll(p.poll) : null;
      cmpText.removeAttribute('aria-invalid');
      atReset();
      emoEl.hidden = true;
      closeGifs(false);
      renderMedia();
      renderPoll();
      renderThread();
      updateCount();
      cmpText.focus();
    }
    // The other posts, as rows above and below the one being written: its
    // number, the start of its text, what it carries, and a remove button.
    function renderThread() {
      const c = compose;
      const t = (c && c.thread) || [];
      const many = t.length > 1;
      const base = c && c.kind === 'reply' ? 'Reply' : c && c.kind === 'quote' ? 'Quote post' : c && c.kind === 'edit' ? 'Edit post' : 'New post';
      if (c) cmpTitle.textContent = many ? base + ' · ' + (c.at + 1) + ' of ' + t.length : base;
      if (cmpWin && !cmpWin.closed) cmpWin.document.title = cmpTitle.textContent;
      postLabel();
      const carries = (p) => {
        return p.files.length ? Sweeter.text.mediaWords(p.files.map((f) => f.type)) : p.gif ? 'GIF' : p.poll ? 'Poll' : '';
      };
      const row = (p, i) => {
        const text = String(p.text || '').replace(/\s+/g, ' ').trim();
        const what = carries(p);
        return '<div class="cmp-tp" role="button" tabindex="0" data-cmd="cmp-thread-go" data-i="' + i + '" title="Edit post ' + (i + 1) + '"><span class="cmp-tp-n">' + (i + 1) + '</span><span class="cmp-tp-t' + (text ? '' : ' none') + '">' + h(text ? text.slice(0, 200) : 'Empty post') + '</span>' + (what ? '<span class="cmp-tp-m">' + h(what) + '</span>' : '') + '<button class="cmp-tp-x" type="button" data-cmd="cmp-thread-rm" data-i="' + i + '" title="Remove post ' + (i + 1) + '" aria-label="Remove post ' + (i + 1) + '">' + icon('x') + '</button></div>';
      };
      cmpPrev.innerHTML = many ? t.slice(0, c.at).map(row).join('') : '';
      cmpNext.innerHTML = many ? t.slice(c.at + 1).map((p, j) => row(p, c.at + 1 + j)).join('') : '';
      cmpBox.classList.toggle('thread', many);
      cmpAddPost.disabled = t.length >= THREAD_MAX;
      // A quote's own post takes no poll; the posts after it can.
      if (c) cmpPollBtn.hidden = c.kind === 'quote' && c.at === 0;
      fitCompose();
    }
    // A row is a button: Return or Space opens its post too.
    for (const box of [cmpPrev, cmpNext]) {
      box.addEventListener('keydown', (e) => {
        if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.classList || !e.target.classList.contains('cmp-tp')) return;
        e.preventDefault();
        run('cmp-thread-go', e.target);
      });
    }
    function addThreadPost() {
      const c = compose;
      if (!c || c.kind === 'edit') return;
      stashPost();
      // X Pro adds no post after an empty one.
      if (!postFilled(c.thread[c.at])) return toast('Write this post first.', 'info');
      if (c.thread.length >= THREAD_MAX) return toast('A thread can have up to ' + THREAD_MAX + ' posts.', 'warn');
      c.thread.splice(c.at + 1, 0, emptyPost());
      loadPost(c.at + 1);
      draftSoon();
    }
    // ---------- a long post into a thread ----------
    // A lone post over 280 can become a thread instead (Sweeter.text.
    // splitThread), its parts numbered “1/3” unless Settings ▸ Media says
    // not. Its media, GIF, and poll stay with the first part; bold and
    // italic don't survive the cut.
    function splitParts() {
      const c = compose;
      if (!c || c.kind === 'edit' || !c.thread || c.thread.length !== 1) return [];
      const text = cmpText.value.trim();
      if (weighted(text) <= 280) return [];
      return Sweeter.text.splitThread(text, { numbered: settings.threadNumbers !== false });
    }
    function splitPost() {
      const c = compose;
      const parts = splitParts();
      if (parts.length < 2) return false;
      if (parts.length > THREAD_MAX) {
        toast('That makes ' + parts.length + ' posts; X takes up to ' + THREAD_MAX + ' in a thread.', 'warn');
        return false;
      }
      stashPost();
      const p = c.thread[c.at];
      const styled = (p.styles && ((p.styles.bold || []).length || (p.styles.italic || []).length)) > 0;
      const posts = parts.map((text, i) => Object.assign(emptyPost(), { text }, i === 0 ? { files: p.files, gif: p.gif, poll: p.poll, held: p.held || null, marks: p.marks || null } : {}));
      c.thread.splice(c.at, 1, ...posts);
      loadPost(c.at);
      draftSoon();
      toast('Split into ' + parts.length + ' posts' + (styled ? '; bold and italic were left out' : ''), 'info');
      return true;
    }
    function removeThreadPost(i) {
      const c = compose;
      if (!c || !c.thread[i]) return;
      stashPost();
      const [gone] = c.thread.splice(i, 1);
      dropFiles(gone.files);
      if (!c.thread.length) c.thread.push(emptyPost());
      loadPost(Math.min(c.thread.length - 1, i < c.at || (i === c.at && i > 0) ? c.at - 1 : c.at));
      draftSoon();
    }
    let draftSoonTimer = 0;
    function draftSoon() {
      clearTimeout(draftSoonTimer);
      draftSoonTimer = setTimeout(() => {
        if (compose && cmpOpen()) keepDraft(compose);
      }, 600);
    }
    // The last keystrokes, when the page goes (a reload, a closed tab).
    // Never a deletion here: on a quit, the Mac app's compose window can go
    // first and leave its text box empty, which is not the person clearing it.
    // An empty text box leaves the open post as last stashed, and the rest
    // of a thread is still kept.
    window.addEventListener('pagehide', () => {
      if (!compose || !cmpOpen()) return;
      if (cmpText.value.trim()) keepDraft(compose);
      else if (compose.thread.some((p, i) => i !== compose.at && postFilled(p))) keepDraft(compose, false);
    });

    // X’s weighted length: links (draftLinks: with https:// or a bare
    // domain) count 23; most characters outside Latin and common punctuation
    // (emoji, CJK) count 2.
    // X's count for a post (links 23, wide characters 2): Sweeter.text.weight.
    const weighted = (text) => Sweeter.text.weight(text);

    // Real bold and italic (compose.styles: ranges in UTF-16 units) follow
    // every change to the text, however it came: typing, paste, an emoji,
    // undo. Each change is one edit, found by comparing with the last text.
    function syncStyles() {
      if (!compose || !compose.styles) return;
      const now = cmpText.value;
      if (compose.prev === now) return;
      const ed = Sweeter.text.textEdit(compose.prev || '', now);
      compose.styles = { bold: Sweeter.text.shiftRanges(compose.styles.bold, ed), italic: Sweeter.text.shiftRanges(compose.styles.italic, ed) };
      compose.prev = now;
    }
    function syncedStyles() {
      syncStyles();
      return compose && compose.styles ? { bold: compose.styles.bold.slice(), italic: compose.styles.italic.slice() } : { bold: [], italic: [] };
    }

    function updateCount() {
      syncStyles();
      draftSoon();
      const n = weighted(cmpText.value);
      cmpCount.textContent = n > 280 ? n.toLocaleString() + ' · long post' : n + ' / 280';
      const parts = n > 280 ? splitParts().length : 0;
      cmpSplit.hidden = parts < 2;
      if (parts >= 2) cmpSplit.textContent = 'Split into ' + parts + ' posts';
      cmpCount.className = 'cmp-count' + (n > 25000 ? ' over' : n > 280 ? ' long' : '');
      showPosting();
      if (cmpText.getAttribute('aria-invalid') === 'true' && (cmpText.value.trim() || (compose && (compose.files.length || compose.gif))) && n <= 25000) {
        cmpText.removeAttribute('aria-invalid');
        cmpStatus.textContent = '';
      }
      queueCard();
      fitCompose();
    }

    // ---------- a link’s preview card (Mac app) ----------
    // The last link in the text, as X picks the link for its card, once the
    // typing stops; none when the post has media (X shows no card then).
    // The Mac app loads the page (LinkCard.swift); a card is kept per link
    // for this session, and a failed one is tried again next time.
    const cards = new Map();
    let cardTimer = 0;
    let cardFor = '';
    function queueCard() {
      const links = Sweeter.text.draftLinks(cmpText.value);
      const last = links.length ? links[links.length - 1].url : '';
      const want = native && native.linkCard && settings.composeCards !== false && compose && !compose.files.length && !compose.gif ? last : '';
      if (want === cardFor) return;
      clearTimeout(cardTimer);
      cardFor = want;
      showCard(null);
      if (!want) return;
      cardTimer = setTimeout(() => {
        // The window closed, or the switch went off, in the meantime.
        if (cardFor !== want || !compose || settings.composeCards === false) return;
        if (!cards.has(want)) cards.set(want, Promise.resolve(native.linkCard(want)).catch(() => null));
        cards.get(want).then((card) => {
          if (!card) cards.delete(want);
          if (cardFor === want) showCard(card);
        });
      }, 700);
    }
    function showCard(card) {
      // large: the page asks for X's big card (twitter:card summary_large_image).
      macCard = card && (card.title || card.image) ? { host: String(card.host || ''), title: String(card.title || ''), image: String(card.image || ''), large: card.large === '1' && !!card.image } : null;
      if (!card || !(card.title || card.image)) {
        if (!cmpCard.hidden) {
          cmpCard.hidden = true;
          cmpCard.innerHTML = '';
        }
        return;
      }
      const img = /^data:image\/(jpeg|png|webp|gif);base64,/.test(card.image || '') ? '<img src="' + h(card.image) + '" alt="">' : '';
      cmpCard.innerHTML = img + '<div class="cc-t"><span class="cc-d">' + h(String(card.host || '').replace(/^www\./, '')) + '</span>' + (card.title ? '<span class="cc-n">' + h(card.title) + '</span>' : '') + '</div>';
      cmpCard.title = 'A preview from ' + (card.host || 'the page') + '. X makes the card itself when you post.';
      cmpCard.hidden = false;
    }

    // ---------- the compose window’s place and size ----------

    // The text box shows the draft's bold and italic as its own spans,
    // redrawn only when they no longer match (editor.js), and underlines
    // links and colors handles without touching the text.
    function paintLinks() {
      const st = compose && compose.styles ? compose.styles : { bold: [], italic: [] };
      cmpText.syncStyles(st);
      const links = Sweeter.text.draftLinks(cmpText.value);
      cmpText.underline(links, Sweeter.people.mentionRanges(cmpText.value, links).concat(Sweeter.people.tagRanges(cmpText.value, links)));
    }

    // Where the person put the window (settings.composePos: px from its
    // usual place), kept inside Sweeter. cmpAt is where it is now.
    let cmpAt = { x: 0, y: 0 };
    function placeCompose(pos) {
      if (cmpBack.hidden) return;
      if (cmpWin) {
        cmpBox.style.transform = '';
        placeEmoji();
        placeGifs();
        return;
      }
      pos = pos || settings.composePos || { x: 0, y: 0 };
      cmpBox.style.transform = '';
      const b = cmpBack.getBoundingClientRect();
      const r = cmpBox.getBoundingClientRect();
      const fit = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
      const x = Math.round(fit(pos.x || 0, b.left + 8 - r.left, b.right - 8 - r.right));
      const y = Math.round(fit(pos.y || 0, b.top + 8 - r.top, b.bottom - 8 - r.bottom));
      cmpAt = { x, y };
      if (x || y) cmpBox.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      placeEmoji();
      placeGifs();
    }

    // The text box grows with the text until the window meets the bottom of
    // Sweeter; then it scrolls. The window’s bottom edge sets a taller least
    // height (settings.composeHeight).
    const CMP_MIN = 120;
    function fitCompose() {
      if (cmpBack.hidden) return;
      // In a window of its own the layout gives the text box the window's
      // height (styles.js .cmpwin); the person sizes the window.
      if (cmpWin) {
        paintLinks();
        placeCompose();
        return;
      }
      const st = cmpText.scrollTop;
      cmpText.style.height = 'auto';
      const chrome = cmpBox.offsetHeight - cmpText.offsetHeight;
      const room = cmpBack.clientHeight - 16 - chrome;
      const want = Math.max(settings.composeHeight || CMP_MIN, cmpText.scrollHeight);
      cmpText.style.height = Math.max(60, Math.min(want, room)) + 'px';
      cmpText.scrollTop = st;
      paintLinks();
      placeCompose();
    }

    // Move the window by its title bar; a double-click puts it back.
    cmpHead.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      cmpHead.setPointerCapture(e.pointerId);
      const from = cmpAt;
      const x0 = e.clientX;
      const y0 = e.clientY;
      let moved = false;
      const move = (ev) => {
        const dx = ev.clientX - x0;
        const dy = ev.clientY - y0;
        // A click is not a move.
        if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
        moved = true;
        cmpBox.classList.add('moving');
        placeCompose({ x: from.x + dx, y: from.y + dy });
      };
      const up = () => {
        cmpHead.removeEventListener('pointermove', move);
        cmpHead.removeEventListener('pointerup', up);
        cmpHead.removeEventListener('pointercancel', up);
        cmpBox.classList.remove('moving');
        // Save only the axes the drag moved: a window raised to fit long
        // text keeps the place the person chose in the other one.
        const p = settings.composePos || { x: 0, y: 0 };
        const next = { x: cmpAt.x !== from.x ? cmpAt.x : p.x || 0, y: cmpAt.y !== from.y ? cmpAt.y : p.y || 0 };
        if (!moved || (next.x === (p.x || 0) && next.y === (p.y || 0))) return;
        settings.composePos = next.x || next.y ? next : null;
        persist();
      };
      cmpHead.addEventListener('pointermove', move);
      cmpHead.addEventListener('pointerup', up);
      cmpHead.addEventListener('pointercancel', up);
    });
    cmpHead.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      settings.composePos = null;
      persist();
      placeCompose();
    });

    // Drag the bottom edge for a taller text box; a double-click resets it.
    cmpGrip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      cmpGrip.setPointerCapture(e.pointerId);
      const y0 = e.clientY;
      const h0 = cmpText.offsetHeight;
      cmpBox.classList.add('sizing');
      const move = (ev) => {
        settings.composeHeight = Math.max(CMP_MIN, Math.round(h0 + ev.clientY - y0));
        fitCompose();
      };
      const up = () => {
        cmpGrip.removeEventListener('pointermove', move);
        cmpGrip.removeEventListener('pointerup', up);
        cmpGrip.removeEventListener('pointercancel', up);
        cmpBox.classList.remove('sizing');
        if (settings.composeHeight <= CMP_MIN) settings.composeHeight = 0;
        persist();
      };
      cmpGrip.addEventListener('pointermove', move);
      cmpGrip.addEventListener('pointerup', up);
      cmpGrip.addEventListener('pointercancel', up);
    });
    cmpGrip.addEventListener('dblclick', () => {
      settings.composeHeight = 0;
      persist();
      fitCompose();
    });
    window.addEventListener('resize', () => fitCompose());
    // A status line, a quoted post, or media can change the window’s height.
    if ('ResizeObserver' in window) {
      let queued = false;
      new ResizeObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          fitCompose();
        });
      }).observe(cmpBox);
    }

    // ---------- media in the compose window ----------

    function addFiles(list) {
      if (!compose) return;
      const incoming = Array.from(list || []).filter((f) => f && f.type);
      const r = mediaCheck(compose.files, incoming);
      if (r.msg) toast(r.msg, r.info ? 'info' : 'warn');
      if (!r.take.length) return;
      const good = r.take.map((i) => incoming[i]);
      for (const f of good) {
        f.__url = URL.createObjectURL(f);
        // Said under the media as soon as it is known (aiLine).
        f.__aiRead = f.__aiRead || Sweeter.aiMarkOf(f).then((ai) => {
          f.__ai = ai;
          if (ai && compose && compose.files.includes(f)) showAi();
        });
      }
      compose.files = compose.files.concat(good);
      renderMedia();
      updateCount();
    }
    // Which of the incoming files ({ type }) the open post can take, as X
    // allows: up to 20 photos, or 4 with a video or a GIF among them, and no
    // media with a poll, a GIF from search, or in an edit. take: their indexes; msg:
    // what to say about the rest. The Mac window asks it too.
    function mediaCheck(have, incoming) {
      const c = compose;
      if (c.kind === 'edit') return { take: [], msg: 'An edit keeps the post’s media as it is.', info: true };
      if (c.poll) return { take: [], msg: 'A post can have a poll or media, not both.' };
      if (c.gif) return { take: [], msg: 'A GIF from the search goes alone. Remove it to add photos or videos.' };
      const good = [];
      incoming.forEach((f, i) => {
        if (f && ACCEPT.includes(f.type)) good.push(i);
      });
      const all = have.concat(good.map((i) => incoming[i]));
      if (all.length > Sweeter.mediaMost(all.map((f) => f.type))) return { take: [], msg: MEDIA_MOST };
      return { take: good, msg: good.length < incoming.length ? 'X takes JPEG, PNG, WebP, GIF, MP4 or MOV.' : '' };
    }

    const MEDIA_MOST = 'A post can have up to 20 photos, or up to 4 photos, videos, and GIFs together.';
    // How X will lay these files out, and what can be done about it.
    const planOf = (files) => Sweeter.photoRow(files.map((f) => f.__shape || null), Sweeter.mediaMost(files.map((f) => f.type)), (i) => canFit(files[i]));

    // One photo shows whole. Several show as the row X will make of them
    // (lib/carousel.js), smaller, in their order: a drag, or ⇧← and ⇧→ on a
    // photo, changes it. After Post Preview for X.
    function renderMedia() {
      const g = compose && compose.gif;
      const files = compose ? compose.files : [];
      const plan = files.length ? planOf(files) : null;
      const row = files.length > 1 ? plan : null;
      const some = heldHere();
      const was = cmpMedia.querySelector('.cm-row');
      const at = was ? was.scrollLeft : 0;
      // The keyboard stays with the photo that had it, or goes to the text.
      const held = cmpMedia.getRootNode().activeElement;
      const had = held && cmpMedia.contains(held) ? held.closest('.cm') : null;
      const tiles = files.map((f, i) => {
        const video = /^video\//.test(f.type);
        const preview = video ? '<video src="' + h(f.__url) + '" muted playsinline></video><span class="kind">VIDEO</span>' : '<img draggable="false" src="' + h(f.__url) + '" alt="' + h(f.__alt || '') + '">' + (f.type === 'image/gif' ? '<span class="kind">GIF</span>' : '');
        const alt = /^image\//.test(f.type) ? '<button class="cm-alt' + (f.__alt ? ' on' : '') + '" type="button" data-cmd="cmp-desc" data-i="' + i + '" title="' + h(f.__alt || 'Add a description') + '" aria-label="' + (f.__alt ? 'Edit the description' : 'Add a description') + '">' + (f.__alt ? '✓ ALT' : 'ALT') + '</button>' : '';
        const cut = row ? Math.round(row.cuts[i] * 100) : 0;
        const label = cut >= 1 ? '<span class="cm-cut" title="In the feed, X shows the middle of this and leaves ' + cut + '% of its width out. Opened, it shows whole.">' + cut + '% cropped</span>' : f.__made === 'split' ? '<span class="cm-cut">' + f.__part + ' of ' + f.__parts + '</span>' : '';
        const act = (cmd, name, tip) => '<button class="cm-act" type="button" data-cmd="' + cmd + '" data-i="' + i + '" title="' + tip + '" aria-label="' + name + ' photo ' + (i + 1) + '. ' + tip + '">' + name + '</button>';
        const acts =
          (!some && canFit(f) && plan.fits[i] ? act('cmp-fit', 'Fit', 'Show all of it in the feed, with a plain band above and below') : '') +
          (!some && canSplit(f) && plan.splits[i] ? act('cmp-slice', 'Split', 'Cut it into ' + plan.splits[i].length + ' photos to swipe through') : '') +
          (f.__from ? act('cmp-unmake', 'Undo', 'Bring the original photo back') : '');
        const crop = label || acts ? '<div class="cm-do">' + label + acts + '</div>' : '';
        const place = row ? ' data-i="' + i + '" tabindex="0" role="group" aria-label="' + (video ? 'Video ' : f.type === 'image/gif' ? 'GIF ' : 'Photo ') + (i + 1) + ' of ' + files.length + '. Shift and the arrow keys move it." title="Drag to change the order" style="--r:' + row.shapes[i].toFixed(4) + '"' : '';
        return '<div class="cm"' + place + '>' + preview + alt + crop + '<button type="button" data-cmd="cmp-unfile" data-i="' + i + '" title="Remove" aria-label="Remove">' + icon('x') + '</button></div>';
      }).join('');
      cmpMedia.innerHTML = (row ? '<div class="cm-view" style="--k:' + row.k.toFixed(4) + '"><div class="cm-box" style="padding-bottom:' + row.height + '"><div class="cm-row">' + tiles + '</div></div></div>' : tiles) +
        (files.length ? '<div class="cm-foot">' + (row && row.all && !some ? '<button type="button" class="cm-all" data-cmd="cmp-fit-all" title="Show every photo whole in the feed, with plain bands above and below">Fit all photos</button>' : '') + '<span class="cm-ai" hidden></span></div>' : '') +
        (g ? '<div class="cm" title="' + h(g.alt) + '"><img src="' + h(g.url) + '" alt="' + h(g.alt) + '"><span class="kind">GIF</span><button type="button" data-cmd="cmp-ungif" title="Remove" aria-label="Remove the GIF">' + icon('x') + '</button></div>' : '');
      const now = cmpMedia.querySelector('.cm-row');
      if (now) now.scrollLeft = at;
      const all = Array.from(cmpMedia.querySelectorAll('.cm'));
      all.forEach((t, i) => (t.__file = files[i]));
      if (had) {
        const same = had.__file && all.find((t) => t.__file === had.__file);
        const cmd = held.dataset.cmd;
        // The same button of the same photo; the photo itself, in a row.
        const to = same && ((cmd && same.querySelector('[data-cmd="' + cmd + '"]')) || (now && same));
        (to || cmpText).focus({ preventScroll: true });
      }
      showAi();
      files.forEach(measure);
    }
    // What the media make the post say (postMarks), before it is sent.
    function showAi() {
      const el = cmpMedia.querySelector('.cm-ai');
      const p = compose && compose.thread[compose.at];
      if (!el || !p) return;
      const marks = postMarks({ files: compose.files, marks: p.marks }, compose);
      el.hidden = !(marks && marks.ai);
      el.textContent = el.hidden ? '' : compose.files.some((f) => f.__ai) ? 'X will label this post “Made with AI”: its media say so.' : 'Labeled “Made with AI”.';
      cmpMedia.querySelector('.cm-foot').hidden = el.hidden && !cmpMedia.querySelector('.cm-all');
    }
    // A photo's shape, once: the row waits for none (an unknown one is
    // square until then, as X's own is).
    function measure(f) {
      if (f.__shape || f.__measured || !f.__url) return;
      f.__measured = true;
      const known = (w, h) => {
        if (!w || !h) return;
        f.__shape = w / h;
        // One alone needs no row, but a panorama can be split.
        if (!compose || !compose.files.includes(f) || (compose.files.length < 2 && !planOf([f]).splits[0])) return;
        // Not under a drag: it draws again when it ends.
        if (cmDrag) cmDrag.late = true;
        else renderMedia();
        fitCompose();
      };
      if (/^video\//.test(f.type)) {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.muted = true;
        v.onloadedmetadata = () => {
          known(v.videoWidth, v.videoHeight);
          v.removeAttribute('src');
          v.load();
        };
        v.src = f.__url;
        return;
      }
      const img = new Image();
      img.onload = () => {
        f.__edge = edgeColor(img);
        known(img.naturalWidth, img.naturalHeight);
      };
      img.src = f.__url;
    }
    function moveMedia(from, to) {
      const n = compose ? compose.files.length : 0;
      if (posting || from === to || from < 0 || to < 0 || from >= n || to >= n) return false;
      const files = compose.files.slice();
      files.splice(to, 0, files.splice(from, 1)[0]);
      compose.files = files;
      renderMedia();
      fitCompose();
      updateCount();
      return true;
    }

    // ---------- a photo X would crop: Fit, Split, Undo ----------
    // Each makes new files here, on this Mac, and keeps the original with
    // them (f.__from) for Undo. After Post Preview for X.
    const STILL = ['image/jpeg', 'image/png', 'image/webp'];
    const LONGEST = 4096; // px: X keeps no more of a photo
    const HEAVIEST = 5 * 1024 * 1024; // bytes, X's limit for a photo
    // What would send or save the photos waits for it: true once it is done,
    // false when the photo couldn't be changed, or why it wasn't.
    let photoWork = null;
    let saveWaits = null; // a Save of the close question that waits for it
    const PHOTO_FAIL = 'Sweeter couldn’t change this photo.';
    const PHOTO_FULL = MEDIA_MOST + ' This one wasn’t split.';
    // Photos of this post that stay in the Mac window: X's row has them too,
    // in shapes unknown here, so there is no telling what it would crop.
    const heldHere = () => !!(compose && compose.thread[compose.at] && (compose.thread[compose.at].held || []).length);
    // Does `then` once no photo is being changed, if the same post is still
    // open; a failed change stops what would send it (`sends`).
    function afterPhoto(sends, then) {
      const c = compose;
      if (!photoWork) return then();
      photoWork.then((ok) => {
        if (compose !== c || posting) return;
        if (ok === true || !sends) then();
        else toast((ok || PHOTO_FAIL) + ' Nothing was sent.', 'warn');
      });
    }
    const canFit = (f) => STILL.includes(f.type) && f.__made !== 'split';
    // Not a screenshot (one flat color along its edges): its lines of text
    // would be cut.
    const canSplit = (f) => STILL.includes(f.type) && !f.__made && f.__edge === '';
    // The color along a photo's top and bottom edges if it is one flat color
    // (a screenshot's); '' if not.
    function edgeColor(img) {
      try {
        const c = document.createElement('canvas');
        c.width = 64;
        c.height = 2;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, img.naturalWidth, 1, 0, 0, 64, 1);
        g.drawImage(img, 0, img.naturalHeight - 1, img.naturalWidth, 1, 0, 1, 64, 1);
        return Sweeter.flatColor(g.getImageData(0, 0, 64, 2).data);
      } catch (e) {
        return '';
      }
    }
    function seeThrough(c) {
      const s = document.createElement('canvas');
      s.width = s.height = 64;
      const g = s.getContext('2d', { willReadFrequently: true });
      g.drawImage(c, 0, 0, 64, 64);
      return g.getImageData(0, 0, 64, 64).data.some((v, i) => i % 4 === 3 && v < 250);
    }
    async function photoImage(f) {
      const img = new Image();
      const url = URL.createObjectURL(f);
      try {
        img.src = url;
        await img.decode();
        return img;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    // A part of the picture (px) on a canvas w by h, over `pad`; as a file no
    // larger than X takes.
    async function photoFile(f, img, part, w, h, pad, tag) {
      const s = Math.min(1, LONGEST / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(h * s));
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      if (pad) {
        g.fillStyle = pad;
        g.fillRect(0, 0, c.width, c.height);
      }
      const tall = part.h * s;
      g.drawImage(img, part.x, 0, part.w, part.h, 0, Math.round((c.height - tall) / 2), c.width, tall);
      const blob = (type, q) => new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('no image'))), type, q));
      // What shows through stays so, but for a JPEG, which is over white.
      let out = f.type === 'image/png' || (f.type === 'image/webp' && seeThrough(c)) ? await blob('image/png') : null;
      if (!out || out.size > HEAVIEST) {
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
      }
      for (const q of [0.92, 0.85, 0.75, 0.6]) if (!out || out.size > HEAVIEST) out = await blob('image/jpeg', q);
      const base = String(f.name || 'photo').replace(/\.\w+$/, '');
      const made = new File([out], base + '-' + tag + (out.type === 'image/png' ? '.png' : '.jpg'), { type: out.type });
      made.__url = URL.createObjectURL(made);
      made.__shape = c.width / c.height;
      made.__edge = f.__edge;
      made.__measured = true;
      // The new file has no Content Credentials; what they said still holds.
      await f.__aiRead;
      made.__ai = !!f.__ai;
      return made;
    }
    // Photos `was` each become what `make` returns for them, all at once, in
    // their own post of the thread, which need not be the open one by then.
    function changePhotos(was, make) {
      const c = compose;
      if (!c || posting || photoWork || cmDrag || !was.length) return;
      photoWork = (async () => {
        const by = new Map();
        const made = () => Array.from(by.values()).flat();
        try {
          // One after another: each can be large.
          for (const f of was) by.set(f, await make(f));
          if (compose === c) stashPost();
          const p = compose === c && !posting ? c.thread.find((x) => x.files && was.every((f) => x.files.includes(f))) : null;
          // Gone, or the window is closed: nothing changes.
          if (!p) return dropFiles(made()), true;
          const files = p.files.flatMap((f) => by.get(f) || [f]);
          // Photos were added meanwhile.
          const all = files.concat(p.held || []);
          if (all.length > Sweeter.mediaMost(all.map((f) => f.type))) {
            dropFiles(made());
            toast(PHOTO_FULL, 'warn');
            return PHOTO_FULL;
          }
          if (was.includes(descFile)) closeDesc(false);
          p.files = files;
          dropFiles(was);
          for (const f of was) f.__url = '';
          if (p === c.thread[c.at]) c.files = p.files;
          else renderThread();
          renderMedia();
          fitCompose();
          updateCount();
          return true;
        } catch (e) {
          dropFiles(made());
          toast(PHOTO_FAIL, 'warn');
          return false;
        } finally {
          photoWork = null;
        }
      })();
    }
    function fitPhoto(i) {
      const f = compose && compose.files[i];
      const shape = f && !heldHere() && planOf(compose.files).fits[i];
      if (shape) fitTo(new Map([[f, shape]]));
    }
    // Every photo X would crop, in one step.
    function fitAllPhotos() {
      const all = compose && !heldHere() && compose.files.length && planOf(compose.files).all;
      if (all) fitTo(new Map(compose.files.map((f, i) => [f, all[i]]).filter(([, shape]) => shape)));
    }
    function fitTo(shapes) {
      const dark = macLook().dark;
      changePhotos(Array.from(shapes.keys()), async (f) => {
        // One fitted before, and cropped again in a new order: from the original.
        const from = f.__from || f;
        const img = await photoImage(from);
        const [w, h] = [img.naturalWidth, img.naturalHeight];
        const made = await photoFile(from, img, { x: 0, w, h }, w, Math.ceil(w / shapes.get(f)), from.__edge || (dark ? '#000' : '#fff'), 'fit');
        return [Object.assign(made, { __from: from, __made: 'fit', __alt: f.__alt || '' })];
      });
    }
    function splitPhoto(i) {
      const f = compose && compose.files[i];
      const parts = f && canSplit(f) && !heldHere() && planOf(compose.files).splits[i];
      if (!parts) return;
      changePhotos([f], async () => {
        const img = await photoImage(f);
        const [w, h] = [img.naturalWidth, img.naturalHeight];
        const made = [];
        for (let k = 0; k < parts.length; k++) {
          const x = Math.round(parts[k].x * w);
          const pw = Math.min(Math.round(parts[k].w * w), w - x);
          const one = await photoFile(f, img, { x, w: pw, h }, pw, h, '', k + 1 + 'of' + parts.length);
          const alt = f.__alt ? f.__alt.slice(0, 975).replace(/[\ud800-\udbff]$/, '') + ' (part ' + (k + 1) + ' of ' + parts.length + ')' : '';
          made.push(Object.assign(one, { __from: f, __made: 'split', __part: k + 1, __parts: parts.length, __alt: alt }));
        }
        return made;
      });
    }
    // The original again, in place of the photo made from it, or of the
    // first of its pieces still here.
    function unmakePhoto(i) {
      const c = compose;
      const f = c && c.files[i];
      if (!f || !f.__from || posting || photoWork || cmDrag) return;
      const from = f.__from;
      const mine = c.files.filter((x) => x.__from === from);
      if (mine.includes(descFile)) closeDesc(false);
      if (f.__made === 'fit') from.__alt = f.__alt || '';
      from.__url = URL.createObjectURL(from);
      const at = c.files.indexOf(mine[0]);
      const files = c.files.filter((x) => !mine.includes(x));
      files.splice(at, 0, from);
      c.files = files;
      dropFiles(mine);
      renderMedia();
      fitCompose();
      updateCount();
    }

    let cmDrag = null;
    cmpMedia.addEventListener('pointerdown', (e) => {
      const tile = e.target.closest('.cm-row > .cm');
      if (!tile || e.button !== 0 || e.ctrlKey || cmDrag || !compose || e.target.closest('button')) return;
      const row = tile.parentElement;
      const tiles = Array.from(row.children);
      const from = tiles.indexOf(tile);
      const c = compose;
      const x0 = e.clientX;
      const at0 = row.scrollLeft;
      const spots = tiles.map((t) => ({ x: t.offsetLeft, w: t.offsetWidth }));
      const drag = (cmDrag = { late: false, cancel: () => end({ type: 'cancel' }) });
      let x = x0;
      let to = from;
      let lifted = false;
      let timer = 0;
      const place = () => {
        const dx = x - x0 + row.scrollLeft - at0;
        const mid = spots[from].x + spots[from].w / 2 + dx;
        // The place whose middle it has passed.
        to = from;
        while (to < tiles.length - 1 && mid > spots[to + 1].x + spots[to + 1].w / 2) to++;
        while (to > 0 && mid < spots[to - 1].x + spots[to - 1].w / 2) to--;
        const step = spots[from].w + 4;
        tiles.forEach((t, i) => {
          const by = i === from ? dx : i > from && i <= to ? -step : i < from && i >= to ? step : 0;
          t.style.transform = by ? 'translateX(' + by + 'px)' : '';
        });
      };
      const move = (ev) => {
        x = ev.clientX;
        if (!lifted) {
          if (Math.abs(x - x0) < 5) return;
          lifted = true;
          row.classList.add('moving');
          tile.classList.add('lifted');
          // At an edge the row scrolls on.
          timer = setInterval(() => {
            const r = row.getBoundingClientRect();
            const by = x > r.right - 28 ? 8 : x < r.left + 28 ? -8 : 0;
            if (by) row.scrollLeft += by;
            if (by) place();
          }, 16);
        }
        place();
      };
      const end = (ev) => {
        clearInterval(timer);
        tile.removeEventListener('pointermove', move);
        for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) tile.removeEventListener(t, end);
        cmDrag = null;
        row.classList.remove('moving');
        tile.classList.remove('lifted');
        for (const t of tiles) t.style.transform = '';
        const same = compose === c && c.files.length === tiles.length && row.isConnected;
        if (!(lifted && ev.type === 'pointerup' && same && moveMedia(from, to)) && drag.late && compose) renderMedia();
        // After a drag, on with the writing.
        if (lifted && same) cmpText.focus({ preventScroll: true });
      };
      tile.setPointerCapture(e.pointerId);
      tile.addEventListener('pointermove', move);
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) tile.addEventListener(t, end);
    });
    // Esc while a photo is dragged puts it back, and does nothing else.
    function mediaDragCancel() {
      if (!cmDrag) return false;
      cmDrag.cancel();
      return true;
    }
    // ⇧← and ⇧→ on a photo of the row.
    function mediaKey(e, t) {
      if (!e.shiftKey || e.metaKey || e.altKey || e.ctrlKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return false;
      if (!t || !t.matches || !t.matches('.cm-row > .cm')) return false;
      const to = Number(t.dataset.i) + (e.key === 'ArrowLeft' ? -1 : 1);
      if (!cmDrag && moveMedia(Number(t.dataset.i), to)) {
        const now = cmpMedia.querySelectorAll('.cm-row > .cm')[to];
        now.focus({ preventScroll: true });
        now.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      return true;
    }

    // ---------- a poll ----------
    // X Pro's poll in Sweeter's window: 2 to 4 choices and a length, with
    // X Pro's limits (Sweeter.text.pollLength). The post's text is its
    // question. The fields are drawn again only when their number or the
    // length's choices change, so typing keeps its place.
    function renderPoll() {
      const p = compose && compose.poll;
      cmpPoll.hidden = !p;
      cmpPollBtn.setAttribute('aria-pressed', p ? 'true' : 'false');
      cmpPollBtn.classList.toggle('on', !!p);
      if (p) {
        cmpPoll.querySelector('.pl-cs').innerHTML =
          p.choices.map((c, i) => '<input class="pl-c" type="text" data-i="' + i + '" maxlength="' + Sweeter.text.POLL_CHOICE_MAX + '" placeholder="Choice ' + (i + 1) + (i > 1 ? ' (optional)' : '') + '" aria-label="Choice ' + (i + 1) + (i > 1 ? ' (optional)' : '') + '" spellcheck="true">').join('') +
          (p.choices.length < 4 ? '<button class="pl-add" type="button" data-cmd="cmp-poll-add">Add a choice</button>' : '');
        cmpPoll.querySelectorAll('.pl-c').forEach((el, i) => (el.value = p.choices[i]));
        renderPollLength();
      }
      fitCompose();
    }
    function renderPollLength() {
      const p = compose && compose.poll;
      if (!p) return;
      const L = Sweeter.text.pollLength(p);
      Object.assign(p, { days: L.days, hours: L.hours, minutes: L.minutes });
      const opts = (lo, hi, v) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((n) => '<option value="' + n + '"' + (n === v ? ' selected' : '') + '>' + n + '</option>').join('');
      cmpPoll.querySelector('.pl-d').innerHTML = opts(0, 7, L.days);
      cmpPoll.querySelector('.pl-h').innerHTML = opts(0, L.hoursMax, L.hours);
      cmpPoll.querySelector('.pl-m').innerHTML = opts(L.minutesMin, L.minutesMax, L.minutes);
    }
    cmpPoll.addEventListener('input', (e) => {
      const p = compose && compose.poll;
      if (!p || !e.target.classList.contains('pl-c')) return;
      p.choices[Number(e.target.dataset.i)] = e.target.value;
      // A note about the choices goes once they change.
      if (/choice/.test(cmpStatus.textContent)) cmpStatus.textContent = '';
      draftSoon();
    });
    cmpPoll.addEventListener('change', (e) => {
      const p = compose && compose.poll;
      const k = p && e.target.tagName === 'SELECT' && { 'pl-d': 'days', 'pl-h': 'hours', 'pl-m': 'minutes' }[e.target.className];
      if (!k) return;
      p[k] = Number(e.target.value);
      renderPollLength();
      draftSoon();
    });
    function addPoll() {
      const c = compose;
      if (!c) return;
      if (c.poll) return cmpPoll.querySelector('.pl-c').focus();
      if (c.kind === 'edit') return;
      if (c.kind === 'quote' && c.at === 0) return toast('A quote post can’t have a poll.', 'warn');
      if (c.files.length || c.gif) return toast('A post can have a poll or media, not both.', 'warn');
      if (c.when) return toast('X Pro can’t schedule a post with a poll. Clear the time first.', 'warn');
      closeGifs(false);
      // X Pro's default length: one day.
      c.poll = { choices: ['', ''], days: 1, hours: 0, minutes: 0 };
      renderPoll();
      draftSoon();
      cmpPoll.querySelector('.pl-c').focus();
    }

    function dropFiles(files) {
      for (const f of files || []) if (f.__url) URL.revokeObjectURL(f.__url);
    }

    // ---------- image descriptions ----------
    // A description for each image (X's alt text), kept on its file
    // (f.__alt) as its preview is, so it goes with the file through a
    // thread and to X Pro: its media editor gets them at Post (xpro.js
    // setAltTexts). Up to 1,000 characters, as X Pro takes. Files stay in
    // memory only, and their descriptions with them.
    const cdText = cmpDesc.querySelector('.cd-t');
    let descFile = null;
    function openDesc(i) {
      const f = compose && compose.files[i];
      if (!f || !/^image\//.test(f.type)) return;
      descFile = f;
      cmpDesc.querySelector('.cd-img').src = f.__url;
      cdText.value = f.__alt || '';
      descCount();
      cmpDesc.hidden = false;
      fitCompose();
      cdText.focus();
    }
    function closeDesc(focusText) {
      if (cmpDesc.hidden) return;
      cmpDesc.hidden = true;
      descFile = null;
      cmpDesc.querySelector('.cd-img').removeAttribute('src');
      if (compose) renderMedia();
      fitCompose();
      if (focusText) cmpText.focus();
    }
    function descCount() {
      cmpDesc.querySelector('.cd-n').textContent = cdText.value.length.toLocaleString() + ' / 1,000';
    }
    cdText.addEventListener('input', () => {
      if (!descFile) return;
      descFile.__alt = cdText.value.trim() ? cdText.value : '';
      descCount();
    });

    // ---------- a scheduled post ----------
    // A date and a time in this Mac's time zone (compose.when), for the
    // whole thread, kept with the draft; X Pro's schedule dialog gets them
    // at Post (xpro.js setSchedule). The fields are written only when the
    // time is set or loaded, so typing keeps its place.
    const pad2 = (n) => String(n).padStart(2, '0');
    const whD = cmpWhen.querySelector('.wh-d');
    const whT = cmpWhen.querySelector('.wh-t');
    function postLabel() {
      const c = compose;
      if (!c) return;
      const many = c.thread && c.thread.length > 1;
      postWord = c.kind === 'edit' ? 'Update' : c.when ? 'Schedule' : c.kind === 'reply' ? (many ? 'Reply all' : 'Reply') : many ? 'Post all' : 'Post';
      showPosting();
    }
    const sendingNow = () => posting || !!(postHeld && postHeld === compose);
    // The button itself says that the post is on its way (the Mac window
    // draws its own: ComposeAccentButton). X Pro's image question holds the
    // post until it is answered.
    function showPosting() {
      const sending = sendingNow() && !altAsk;
      const going = { Update: 'Updating…', Schedule: 'Scheduling…', Reply: 'Replying…', 'Reply all': 'Replying…' };
      cmpPost.textContent = sending ? going[postWord] || 'Posting…' : postWord;
      cmpPost.classList.toggle('busy', sending);
      cmpPost.disabled = sendingNow();
    }
    // Beside it, only what the button can't say, or that X Pro is slow.
    let slowTimer = 0;
    function postingNote(c, text) {
      cmpStatus.textContent = text;
      clearTimeout(slowTimer);
      if (text) return;
      slowTimer = setTimeout(() => {
        if (posting && compose === c && cmpAsk.hidden && !cmpStatus.textContent) cmpStatus.textContent = 'X Pro is taking longer than usual…';
      }, 5000);
    }
    function renderWhen() {
      const w = compose && compose.when;
      cmpWhen.hidden = !w;
      cmpWhenBtn.setAttribute('aria-pressed', w ? 'true' : 'false');
      cmpWhenBtn.classList.toggle('on', !!w);
      if (w) {
        const t = Sweeter.text.whenDate(w);
        whD.value = t ? w.y + '-' + pad2(w.mo) + '-' + pad2(w.d) : '';
        whT.value = t ? pad2(w.h) + ':' + pad2(w.mi) : '';
        // X Pro's range: today to 18 months ahead.
        const now = new Date();
        const max = new Date(now.getTime());
        max.setMonth(max.getMonth() + 18);
        const day = (x) => x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
        whD.min = day(now);
        whD.max = day(max);
      }
      whenSummary();
      postLabel();
      fitCompose();
    }
    function whenSummary() {
      const w = compose && compose.when;
      const label = w ? Sweeter.text.whenLabel(w, Date.now()) : '';
      cmpWhen.querySelector('.wh-s').textContent = label ? 'Will send on ' + label : '';
    }
    // The Mac window says the same (ComposeWindow.swift, schedule).
    const NO_BOTH = 'X doesn’t schedule posts to a Community. Choose Everyone first.';
    function setWhen() {
      const c = compose;
      if (!c || c.kind === 'edit') return;
      if (c.when) return whD.focus();
      stashPost();
      if (c.thread.some((p) => p.poll)) return toast('X Pro can’t schedule a post with a poll. Remove the poll first.', 'warn');
      if (c.community) return toast(NO_BOTH, 'warn');
      // X Pro's own first choice: an hour from now.
      c.when = Sweeter.text.whenOf(new Date(Date.now() + 36e5));
      renderWhen();
      draftSoon();
      whD.focus();
    }
    function clearWhen() {
      if (!compose || !compose.when) return;
      compose.when = null;
      if (/schedule|time|past|months/i.test(cmpStatus.textContent)) cmpStatus.textContent = '';
      renderWhen();
      draftSoon();
      cmpText.focus();
    }
    // What the fields hold, as a time (NaN parts when one is incomplete).
    function readWhen() {
      const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(whD.value);
      const t = /^(\d{2}):(\d{2})/.exec(whT.value);
      return { y: d ? +d[1] : NaN, mo: d ? +d[2] : NaN, d: d ? +d[3] : NaN, h: t ? +t[1] : NaN, mi: t ? +t[2] : NaN };
    }
    for (const type of ['input', 'change']) {
      cmpWhen.addEventListener(type, (e) => {
        if (!compose || !compose.when || (e.target !== whD && e.target !== whT)) return;
        compose.when = readWhen();
        if (/schedule|time|past|months/i.test(cmpStatus.textContent)) cmpStatus.textContent = '';
        whenSummary();
        draftSoon();
      });
    }

    // ---------- bold and italic ----------
    // X has no text formatting of its own; like most X apps, Sweeter swaps in
    // Unicode’s mathematical sans-serif letters. Screen readers may spell
    // them out, so use them sparingly.
    function applyStyle(style) {
      const a = cmpText.selectionStart;
      const b = cmpText.selectionEnd;
      if (a === b) {
        toast('Select some text first.', 'info');
        return;
      }
      // X's real formatting: the range goes to X Pro's editor at posting
      // (xpro.js applyStyles), and the post carries it as richtext.
      syncStyles();
      compose.styles[style] = Sweeter.text.toggleRange(compose.styles[style], a, b);
      cmpText.focus();
      paintLinks();
      cmpText.setSelectionRange(a, b);
      updateCount();
    }

    function insertText(t) {
      const a = cmpText.selectionStart;
      cmpText.setRangeText(t, a, cmpText.selectionEnd, 'end');
      cmpText.focus();
      updateCount();
    }

    // ---------- an edit ----------
    // Sweeter's window holds the new text; Update opens X Pro's own Edit
    // for the post (xpro.js openEdit), puts the text in, and presses its
    // Update. X counts edits and closes them after a time (edit_control).
    function editNote(c) {
      const ctl = c.editCtl || {};
      const until = ctl.until ? new Date(ctl.until) : null;
      const bits = [c.media && c.quotes ? 'Its media and the post it quotes stay as they are.' : c.media ? 'Its media stay as they are.' : c.quotes ? 'The post it quotes stays as it is.' : ''];
      if (until && until.getTime() > Date.now()) bits.push('You can edit until ' + until.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '.');
      if (c.lastEdit) bits.push('This is your last edit: after it, the post can’t be updated again.');
      const text = bits.filter(Boolean).join(' ');
      return text ? '<div class="rto edn">' + h(text) + '</div>' : '';
    }
    // The post as it was: the same text, bold and italic.
    function editUnchanged(c, p) {
      const st = (x) => JSON.stringify([Sweeter.text.normRanges((x && x.bold) || []), Sweeter.text.normRanges((x && x.italic) || [])]);
      return p.text === (c.orig || '') && st(p.styles) === st(c.origStyles);
    }
    async function submitEdit(c) {
      const p = c.thread[0];
      const styled = (x) => (x.styles && (x.styles.bold.length || x.styles.italic.length) ? x.styles : null);
      const until = c.editCtl && c.editCtl.until;
      let problem = null;
      if (!p.text.trim() && !c.media && !c.quotes) problem = 'Write something first.';
      else if (editUnchanged(c, p)) problem = 'Change something first: each edit makes a new version of the post.';
      else if (weighted(p.text) > 25000) problem = 'This post is over 25,000 characters.';
      else if (until && Date.now() > until) problem = 'The time to edit this post is over.';
      if (problem) {
        cmpStatus.textContent = problem;
        cmpText.setAttribute('aria-invalid', 'true');
        cmpText.focus();
        return;
      }
      posting = true;
      updateCount();
      postingNote(c, '');
      const { text } = p;
      const styles = styled(p);
      sendPost(c, async () => {
        const t = target(c.key, c.id);
        let r = await xpro.openComposer('edit', c.id, t.m, hintFor(c.id, t.key));
        if (r.ok) r = await xpro.fillAndPost(text, { styles, edit: true, lastEdit: !!c.lastEdit });
        // X Pro knew it was the last edit before Sweeter did: the next Update confirms it.
        if (r.reason === 'lastedit' && !c.lastEdit) {
          c.lastEdit = true;
          if (compose === c) cmpCtx.innerHTML = editNote(c);
        }
        return r;
      });
    }

    function contextHTML(kind, p) {
      const box = '<div class="qbox"><span class="nm">' + h(p.author.name) + '</span> <span class="hd">@' + h(p.author.handle) + '</span><div>' + (wordsOf(p).html || '') + '</div></div>';
      return kind === 'reply' ? '<div class="rto">Replying to <b>@' + h(p.author.handle) + '</b></div>' + box : box;
    }

    // draftId: a saved new post to go on with (from Drafts); without one,
    // New Post starts empty.
    function openCompose(kind, id, key, draftId) {
      if (key && refuseDelegated(key)) return;
      closePop();
      const p = id ? findPost(id, kind === 'edit') : null;
      if (id && (!p || p.unavailable)) return;
      // X limits who can reply and this account isn't one of them: X Pro's
      // own Reply would refuse, so say who can instead.
      if (kind === 'reply' && p.replyLimit && !p.replyLimit.canReply) {
        toast('Who can reply? ' + R.replyLimitText(p.replyLimit), 'info');
        return;
      }
      // A compose window already open keeps its text as a draft, and an
      // open image description reminder goes back to X Pro's composer.
      if (compose && cmpOpen()) keepDraft(compose);
      if (altAsk) answerAltText('back');
      compose = { kind, id: id || null, key: key || null, files: [] };
      if (kind === 'new') compose.draftId = draftId != null ? draftId : newDraftId();
      const saved = drafts.get(draftKey(compose));
      if (saved && saved.xid) Object.assign(compose, { xid: saved.xid, xtext: saved.xtext || '' });
      cmpSave.hidden = true;
      closeDraftList();
      // An edit starts from the post's own text; its media and quoted post
      // stay as they are (X Pro's Edit keeps them).
      if (kind === 'edit') Object.assign(compose, { orig: (p.editable && p.editable.text) || '', origStyles: { bold: (p.editable && p.editable.bold) || [], italic: (p.editable && p.editable.italic) || [] }, media: !!(p.media && p.media.length), quotes: !!p.quote, editCtl: p.editCtl || null, lastEdit: !!(p.editCtl && p.editCtl.left === 1) });
      cmpTitle.textContent = kind === 'reply' ? 'Reply' : kind === 'quote' ? 'Quote post' : kind === 'edit' ? 'Edit post' : 'New post';
      postWord = kind === 'reply' ? 'Reply' : 'Post';
      showPosting();
      cmpCtx.innerHTML = kind === 'edit' ? editNote(compose) : p ? contextHTML(kind, p) : '';
      cmpBox.classList.toggle('editing', kind === 'edit');
      if (viewer && viewer.avatar) cmpAv.style.backgroundImage = 'url("' + safeUrl(viewer.avatar.replace(/_(normal|bigger|mini|x96)\./, '_200x200.')) + '")';
      cmpText.placeholder = kind === 'reply' ? 'Post your reply' : kind === 'quote' ? 'Add a comment' : kind === 'edit' ? 'Edit your post' : 'What’s happening?';
      const draft = drafts.get(draftKey(compose)) || { text: kind === 'edit' ? compose.orig : '', styles: kind === 'edit' ? compose.origStyles : null, files: [], reply: 'Everyone' };
      // A draft from an earlier session says so once.
      const restored = !!draft.saved;
      delete draft.saved;
      cmpText.value = draft.text;
      compose.styles = { bold: (draft.styles && draft.styles.bold) || [], italic: (draft.styles && draft.styles.italic) || [] };
      compose.prev = draft.text;
      compose.files = draft.files.slice();
      compose.gif = draft.gif || null;
      compose.poll = kind !== 'quote' && kind !== 'edit' && draft.poll ? draftPoll(draft.poll) : null;
      // A saved time that has passed is dropped.
      const due = Sweeter.text.whenDate(draft.when);
      compose.when = kind !== 'edit' && due && due.getTime() > Date.now() ? draft.when : null;
      // A thread's later posts, as the draft kept them; this window starts on its first.
      compose.at = 0;
      compose.thread = [null].concat((draft.more || []).map((p) => Object.assign({}, p, { files: (p.files || []).slice() })));
      compose.thread[0] = Object.assign(livePost(), { marks: kind === 'edit' ? null : draft.marks || null });
      compose.leaveOut = kind === 'reply' ? (draft.leaveOut || []).slice() : [];
      compose.community = kind === 'new' && !compose.when ? draft.community || '' : '';
      cmpReply.value = draft.reply;
      syncWho();
      cmpReply.closest('.cmp-who').hidden = kind === 'reply' || kind === 'edit';
      atReset();
      emoEl.hidden = true;
      closeGifs(false);
      closeDesc(false);
      renderMedia();
      renderPoll();
      renderThread();
      renderWhen();
      cmpStatus.textContent = restored ? 'Your saved draft' : '';
      updateCount();
      renderDrafts();
      showCompose();
    }

    // ---------- the compose window as a window of its own (Mac app) ----------
    // With Settings ▸ Media ▸ Compose on, the compose sheet (the window, its
    // emoji and GIF pickers) moves into a blank window Sweeter writes into,
    // as a pop-out column does; the app shows it as a panel above Sweeter
    // that keeps its size and place. Its controls keep their listeners, and
    // the posting itself still happens in X Pro, in the main window.
    async function showCompose() {
      const c = compose;
      if (macFits(c)) {
        if (cmpWin) releaseComposeWindow();
        macCmp = true;
        cmpBack.hidden = true;
        native.composeShow(macSnapshot(c));
        warmComposer();
        return;
      }
      // A draft the Mac window can't hold yet: the web window, and the Mac
      // one closes (keeping the draft it showed, and that draft's media).
      if (macCmp) {
        macCmp = false;
        native.composeHide(false);
      }
      // Media the Mac window holds (its bytes are there) stay in the draft
      // but not in this window, which says so.
      // Each post holds its own (held), so they move with it.
      const held = c ? c.thread.map((p, i) => (i === c.at ? c.files : p.files || []).filter((f) => !(f instanceof File))) : [];
      const nHeld = held.reduce((n, h) => n + h.length, 0);
      if (nHeld) {
        c.files = webFiles(c.files);
        c.thread = c.thread.map((p, i) => Object.assign({}, p, { files: i === c.at ? c.files : webFiles(p.files), held: (p.held || []).concat(held[i]) }));
        renderMedia();
        renderThread();
        const one = nHeld === 1;
        cmpStatus.textContent = 'This draft’s ' + (one ? 'photo is' : 'photos are') + ' in the Mac compose window. Turn it on in Settings ▸ Media ▸ Compose to post ' + (one ? 'it' : 'them') + '.';
      }
      if (native && native.allowPopup && settings.composeWindow !== false) {
        const w = await composeWindow();
        // Closed or replaced while the window opened.
        if (compose !== c) return;
        if (w) w.document.title = cmpTitle.textContent;
      }
      cmpBack.hidden = false;
      fitCompose();
      cmpText.focus();
      cmpText.setSelectionRange(cmpText.value.length, cmpText.value.length);
      if (native) setTimeout(reportState, 0);
    }

    async function composeWindow() {
      if (cmpWin && !cmpWin.closed) {
        if (native.composeFront) native.composeFront();
        return cmpWin;
      }
      cmpWin = null;
      await native.allowPopup('compose');
      // The name keeps Sweeter's own scripts out of this window (main.js).
      const w = window.open('', 'sweeter-compose', 'popup,width=600,height=460');
      if (!w) return null;
      const d = w.document;
      d.open();
      d.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>New post</title></head><body style="margin:0"></body></html>');
      d.close();
      const st = d.createElement('style');
      st.textContent = Sweeter.css;
      d.head.appendChild(st);
      const root = d.createElement('div');
      root.className = 'app cmpwin' + (native ? ' native' : '');
      d.body.appendChild(root);
      w.addEventListener('blur', () => root.classList.add('inactive'));
      w.addEventListener('focus', () => root.classList.remove('inactive'));
      popLook({ root });
      root.appendChild(cmpBack);
      root.addEventListener('click', (e) => {
        const cmd = e.target.closest && e.target.closest('[data-cmd]');
        if (cmd) run(cmd.dataset.cmd, cmd);
      });
      w.addEventListener('keydown', composeWinKey, true);
      w.addEventListener('resize', () => fitCompose());
      cmpWin = w;
      return w;
    }
    // A reload ends the page whose listeners the sheet carries: the window
    // closes with it, as pop-out columns do.
    window.addEventListener('pagehide', () => {
      if (cmpWin && !cmpWin.closed) cmpWin.close();
    });

    // The sheet goes home to Sweeter and the window closes.
    // done: the post is finished with (posted, or handed on with its
    // bytes), so the Mac window can let go of its media too.
    function releaseComposeWindow(done) {
      if (macCmp) {
        macCmp = false;
        native.composeHide(done !== false);
      }
      macFiles.clear();
      macParts.clear();
      macGifsClose();
      if (!cmpWin) return;
      const w = cmpWin;
      cmpWin = null;
      cmpBack.hidden = true;
      cmpHome.insertBefore(cmpBack, cmpHomeNext && cmpHomeNext.parentNode === cmpHome ? cmpHomeNext : null);
      dropEmoIO();
      try {
        if (!w.closed) w.close();
      } catch (e) {}
    }

    // The person asked to close the window (its close button, or ⌘W from
    // the app's menu), or the app closed it: the sheet comes home first and
    // the draft stays, as with Esc. Called by the app.
    // The compose window's close button (mayAsk: it may still stay open)
    // or the window gone. 'ask' while it asks to save; the app then leaves
    // it open. A window already gone keeps the draft.
    function composeWindowClosed(mayAsk) {
      if (!cmpWin) return '';
      if (compose) {
        if (mayAsk === true) return askClose() ? 'ask' : '';
        closeCompose(true);
        return '';
      }
      releaseComposeWindow();
      return '';
    }

    // Keys in the compose window: the compose window's own, nothing else.
    function composeWinKey(e) {
      if (!e.isTrusted) return;
      const t = e.target;
      let handled = false;
      if (e.key === 'Escape' && mediaDragCancel()) {
        handled = true;
      } else if (t.id === 'cmp-text' && atKey(e)) {
        handled = true;
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && t.id === 'cmp-text') {
        submitCompose();
        handled = true;
      } else if (e.metaKey && t.id === 'cmp-text' && (e.key === 'b' || e.key === 'i')) {
        applyStyle(e.key === 'b' ? 'bold' : 'italic');
        handled = true;
      } else if (mediaKey(e, t)) {
        handled = true;
      } else if (t.id === 'emo-q' && emojiKey(e)) {
        handled = true;
      } else if (t.id === 'gif-q' && gifKey(e)) {
        handled = true;
      } else if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        saveDraftNow();
        handled = true;
      } else if (e.key === 'Escape' || (e.metaKey && e.key.toLowerCase() === 'w')) {
        if (!gifEl.hidden) closeGifs(true);
        else if (!emoEl.hidden) closeEmoji(true);
        else if (e.key === 'Escape' && !cmpDesc.hidden) closeDesc(true);
        else if (e.key === 'Escape' && !cmpDl.hidden) closeDraftList();
        else askClose();
        handled = true;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    }

    function closeCompose(keep) {
      // Nothing was sent: X Pro's reminder goes back to its composer.
      if (altAsk) answerAltText('back');
      if (compose) {
        if (keep) keepDraft(compose);
        else {
          xCopyGone(compose);
          drafts.delete(draftKey(compose));
          storeDrafts();
          dropFiles(compose.files);
          for (const p of compose.thread || []) if (p.files !== compose.files) dropFiles(p.files);
        }
      }
      atReset();
      emoEl.hidden = true;
      closeGifs(false);
      closeDesc(false);
      cmpSave.hidden = true;
      closeDraftList();
      compose = null;
      queueCard();
      cmpBack.hidden = true;
      releaseComposeWindow(!keep);
      app.focus({ preventScroll: true });
      if (native) setTimeout(reportState, 0);
    }

    const COMPOSE_FAIL = {
      notfound: 'X Pro doesn’t have that post loaded. Your text is still here.',
      nobutton: 'X Pro’s compose button isn’t there. Your text is still here.',
      stuck: 'X Pro still has another post open. Press ⌥X to finish or close it there, then try again. Nothing was posted; your text is still here.',
      noopen: 'X Pro’s composer didn’t open. Nothing was posted; your text is still here.',
      nomenu: 'X Pro’s quote option didn’t open. Your text is still here.',
      mismatch: 'X Pro’s composer didn’t take the text. Nothing was posted.',
      nostyle: 'X Pro’s composer didn’t take the bold or italic. Nothing was posted; your text is still here.',
      disabled: 'X Pro didn’t enable its Post button. Nothing was posted.',
      unsent: 'X Pro didn’t confirm the post. Check X Pro before trying again.',
      xerror: 'X didn’t accept the post. Nothing was posted; your text is still here.',
      upload: 'X Pro didn’t finish uploading the media. Nothing was posted.',
      nofileinput: 'X Pro’s composer has no place for media here. Nothing was posted.',
      nogif: 'X Pro’s GIF search didn’t open. Nothing was posted.',
      gifgone: 'X Pro’s GIF search no longer shows that GIF. Nothing was posted. Pick a GIF again.',
      noreply: 'X Pro’s reply setting didn’t open. Nothing was posted.',
      nopoll: 'X Pro’s poll didn’t open or didn’t take the choices and length. Nothing was posted.',
      nothread: 'X Pro didn’t add the next post of the thread. Nothing was posted.',
      noalt: 'X Pro’s image description editor didn’t take the descriptions. Nothing was posted.',
      noschedule: 'X Pro’s schedule didn’t open for this post. Nothing was scheduled.',
      badtime: 'X Pro’s schedule didn’t take that date and time. Nothing was scheduled.',
      noedit: 'X Pro doesn’t offer Edit for this post now. Nothing changed; your text is still here.',
      expired: 'The time to edit this post is over. Nothing changed.',
      nolabel: 'X Pro didn’t take the “Made with AI” or “Paid partnership” label. Turn it off to post without it. Nothing was posted; your text is still here.',
      mediacount: 'X Pro didn’t take every photo and video of this post. Nothing was posted; your text is still here.',
      heldmedia: 'X Pro’s own composer still holds photos or a video from another post. Open X Pro (⌥X), remove them there, and post again. Nothing was posted.',
      nowarn: 'X Pro didn’t take the content warning. Nothing was posted; your text is still here.',
      notag: 'X Pro didn’t tag everyone you chose. Nothing was posted; your text is still here.',
      norecipients: 'X Pro’s list of who this reply goes to didn’t open or didn’t take your choices. Nothing was posted; your text is still here.',
      nocommunity: 'X Pro doesn’t show that Community in its composer. Nothing was posted; your text is still here.',
      nocaptions: 'X Pro didn’t take the captions file. Nothing was posted; your text is still here.',
      lastedit: 'X Pro says this is your last edit: after it, the post can’t be updated again. Press Update again to send it.',
    };

    // What a post carries, as far as X takes it with this media and time.
    const postMarks = (p, c) => Sweeter.text.marksFor(p.marks, { reply: !!c && c.kind !== 'new', media: !!(p.files && p.files.length), photo: (p.files || []).some((f) => Sweeter.plainPhoto(f.type)), when: !!(c && c.when), ai: (p.files || []).some((f) => f.__ai) });

    async function submitCompose() {
      if (!compose || posting) return;
      const c = compose;
      // A photo being fitted or split: post what it becomes.
      if (photoWork) {
        if (postHeld === c) return;
        postHeld = c;
        showPosting();
        // Before afterPhoto's own: the post goes on, or Post is back.
        photoWork.then(() => {
          postHeld = null;
          showPosting();
        });
        return afterPhoto(true, submitCompose);
      }
      // Every post as it is now, styles with their text: typing while X Pro
      // opens would move them against a text that is no longer the one sent.
      // Empty posts in a thread are left out, as X Pro leaves them out.
      stashPost();
      if (c.kind === 'edit') return submitEdit(c);
      const at = c.thread.map((p, i) => (postFilled(p) ? i : -1)).filter((i) => i >= 0);
      const posts = at.map((i) => c.thread[i]);
      const many = posts.length > 1;
      let problem = posts.length ? null : 'Write something or add a photo or GIF first.';
      let where = c.at;
      for (let k = 0; k < posts.length && !problem; k++) {
        const p = posts[k];
        const why = Sweeter.text.pollProblem(p.text, p.poll, { quote: c.kind === 'quote' && at[k] === 0, media: !!(p.files.length || p.gif) }) || (weighted(p.text) > 25000 ? 'This post is over 25,000 characters.' : null) || ((postMarks(p, c.when) || { warn: [] }).warn.length && p.files.filter((f) => /^video\//.test(f.type)).length > 1 ? 'X Pro can put a content warning on only one video in a post.' : null);
        if (why) {
          problem = many ? 'Post ' + (at[k] + 1) + ': ' + why : why;
          where = at[k];
        }
      }
      const styled = (p) => (p.styles && (p.styles.bold.length || p.styles.italic.length) ? p.styles : null);
      if (!problem && c.when) {
        const reply = c.kind === 'reply';
        problem = (c.community && NO_BOTH) || Sweeter.text.scheduleProblem(c.when, Date.now(), { poll: posts.some((p) => p.poll), reply: reply ? null : cmpReply.value, styledReply: reply && !!styled(posts[0]), longReply: reply && weighted(posts[0].text) > 280 });
        if (problem) {
          cmpStatus.textContent = problem;
          whD.focus();
          return;
        }
      }
      if (problem && where !== c.at) loadPost(where);
      if (problem) {
        cmpStatus.textContent = problem;
        // A poll's choices are fixed in the poll; anything else, in the text.
        const choice = c.poll && /choice/.test(problem) && Array.from(cmpPoll.querySelectorAll('.pl-c')).find((x) => !x.value.trim() || x.value.length > Sweeter.text.POLL_CHOICE_MAX);
        if (choice) return choice.focus();
        cmpText.setAttribute('aria-invalid', 'true');
        cmpText.focus();
        return;
      }
      posting = true;
      updateCount();
      closeGifs(false);
      const first = posts[0];
      const marks = (p) => postMarks(p, c);
      c.threadNote = many ? (c.when ? 'Scheduling ' : 'Sending ') + posts.length + ' posts through X Pro…' : '';
      postingNote(c, many ? c.threadNote : first.files.length ? 'Uploading through X Pro…' : first.gif ? 'Adding the GIF through X Pro…' : '');
      const { text } = first;
      const what = { files: first.files, gif: first.gif, poll: first.poll, reply: c.kind === 'reply' ? null : cmpReply.value, styles: styled(first), when: c.when, marks: marks(first), leaveOut: c.leaveOut, community: c.community, more: posts.slice(1).map((p) => ({ text: p.text, files: p.files, gif: p.gif, poll: p.poll, styles: styled(p), marks: marks(p) })) };
      sendPost(c, async () => {
        const t = target(c.key, c.id);
        const r = await xpro.openComposer(c.kind, c.id, t.m, c.id ? hintFor(c.id, t.key) : null);
        if (native && r.ms != null && (r.ms > 2000 || !openedOnce)) native.log('compose: X Pro’s composer took ' + r.ms + ' ms to open' + (openedOnce ? '' : ', the first time' + (warmed ? ' (opened once before)' : '')));
        if (r.ok) openedOnce = true;
        return r.ok ? xpro.fillAndPost(text, what) : r;
      });
    }
    // A post's or an edit's turn with X Pro's composer, until X has answered,
    // with the question about image descriptions in between: nothing else
    // opens the composer meanwhile. send(): opens it, fills it and posts.
    let altDone = null; // ends the turn of the post altAsk waits on
    function sendPost(c, send) {
      return xStep(async () => {
        let r;
        try {
          r = await send();
        } catch (e) {
          // It may be out: X Pro is where to look (COMPOSE_FAIL.unsent).
          if (native) native.log('compose error: ' + ((e && e.message) || e));
          r = { ok: false, reason: 'unsent' };
        }
        if (r.reason !== 'alttext') return composeResult(c, r);
        await new Promise((done) => {
          altDone = done;
          askAltText(c);
        });
      });
    }

    // X Pro downloads its composer the first time one opens in a page, which
    // the first post would wait for. So the first time the Mac window opens,
    // X Pro's opens too, empty and out of sight, and closes again (once a
    // page). Not for the compose sheet, or while a field of Sweeter's has
    // the cursor: X Pro's text box, opening, would move it.
    let warmed = false;
    let openedOnce = false; // a post has opened it
    let warmSoon = 0;
    function warmComposer() {
      if (warmed || openedOnce) return;
      clearTimeout(warmSoon);
      warmSoon = setTimeout(() => {
        xStep(async () => {
          const at = shadow.activeElement;
          if (warmed || openedOnce || posting || passthrough || !settings.visible || !macCmp || (at && at.matches('input, textarea, [contenteditable]'))) return;
          const r = await xpro.warmComposer(() => posting || passthrough || !settings.visible);
          warmed = r.ok;
          if (native && r.ms) native.log('compose: X Pro’s composer, opened ahead of the first post, took ' + r.ms + ' ms' + (r.ok ? '' : ' and didn’t load'));
        });
      }, 600);
    }

    // View, in the “Posted” toast: the new post (a thread's first) in a
    // column that has it already, or on X. X's answer names its id.
    function viewAct(r) {
      const id = String((r.ids && r.ids[0]) || r.id || '');
      if (!/^\d+$/.test(id)) return null;
      const url = 'https://x.com/' + (xpro.viewerHandle() || 'i') + '/status/' + id;
      return { label: 'View', title: 'View your post', run: () => showPost(null, null, url) || openUrl(url) };
    }

    // Resolves once X Pro's composer has let go of a post that failed.
    function composeResult(c, r) {
      posting = false;
      clearTimeout(slowTimer);
      showPosting();
      if (r.ok) {
        const thread = r.ids && r.ids.length > 1;
        atKeep(Sweeter.people.handlesIn((c.thread || []).map((p) => p.text).join('\n')).slice(0, 20));
        closeCompose(false);
        playSound('postSent');
        if (c.when) return toast('Scheduled for ' + Sweeter.text.whenLabel(c.when, Date.now()), 'schedule');
        if (c.kind === 'edit') return toast('Post updated', 'pencil');
        toast(c.kind === 'reply' ? (thread ? 'Replies sent' : 'Reply sent') : thread ? 'Thread posted' : 'Posted', 'sent', viewAct(r));
        return;
      }
      // X refused a post partway through a thread: the posts before it are
      // live, and the rest wait in X Pro's composer, which Sweeter shows.
      if (r.reason === 'partial') {
        if (native) native.log('compose partial: ' + r.posted + ' of ' + r.of);
        const msg = 'X posted ' + r.posted + ' of ' + r.of + ' posts, then stopped' + (r.detail ? ': “' + r.detail + '”.' : '.') + ' The rest are in X Pro’s composer.';
        lastProblem = { msg: msg + ' [' + c.kind + ': partial]', at: Date.now() };
        noteProblem(lastProblem.msg);
        xCopyGone(c);
        drafts.delete(draftKey(c));
        storeDrafts();
        if (compose === c) {
          compose = null;
          queueCard();
          cmpBack.hidden = true;
          releaseComposeWindow();
        }
        // Said when Sweeter comes back from X Pro (endPassthrough).
        afterPassthrough = msg;
        return xproHandoff(async () => ({ ok: true }), () => xpro.dialogOpen() || xpro.composerOpen());
      }
      let emptied = null;
      if (r.reason !== 'unsent' && !r.keep) emptied = emptyComposer();
      else xpro.composeEnd();
      if (native) native.log('compose failed: ' + c.kind + ' ' + (r.reason || 'unknown') + (r.step ? ' (' + r.step + ')' : ''));
      // X's own words, when it gave a reason (xerror), or X Pro's message.
      const failMsg = (r.reason === 'notag' && r.who ? 'X doesn’t let you tag ' + r.who + ' in photos, or can’t find them. Nothing was posted; your text is still here.' : COMPOSE_FAIL[r.reason] || 'X Pro didn’t post it. Your text is still here.') + (r.detail ? ' X says: “' + r.detail + '”' : '');
      // Shown in the compose window, not a toast: Report a Problem needs it
      // too, with the step that failed.
      lastProblem = { msg: failMsg + ' [' + c.kind + ': ' + (r.reason || 'unknown') + ']', at: Date.now() };
      noteProblem(lastProblem.msg);
      if (compose === c) {
        cmpStatus.textContent = failMsg;
        updateCount();
      }
      return emptied;
    }
    const emptyComposer = () => Promise.all([xpro.clearEditor(), xpro.closePanel(true)]);

    // X Pro's reminder to describe images (on when the person turned it on
    // in X's settings) stopped the post, and its sheet waits under the cover.
    // The compose window asks the same question; Post stays locked until an
    // answer, and closing the window answers Cancel.
    function askAltText(c) {
      if (compose !== c) {
        altAsk = c;
        return answerAltText('back');
      }
      altAsk = c;
      cmpStatus.textContent = '';
      showPosting();
      cmpAsk.hidden = false;
      cmpAsk.querySelector('[data-cmd="cmp-alt-add"]').focus();
    }
    async function answerAltText(choice) {
      const c = altAsk;
      if (!c) return;
      const done = altDone;
      altAsk = altDone = null;
      cmpAsk.hidden = true;
      try {
        await altAnswered(c, choice);
      } finally {
        // The post's turn with X Pro's composer ends here (sendPost).
        if (done) done();
      }
    }
    async function altAnswered(c, choice) {
      if (choice === 'post') {
        showPosting();
        // The media are up by now; a thread still has its posts to send.
        if (compose === c) postingNote(c, c.threadNote || '');
        return composeResult(c, await xpro.answerAltPrompt('post').catch(() => ({ ok: false, reason: 'unsent' })));
      }
      if (choice === 'add') {
        const r = await xpro.answerAltPrompt('add').catch(() => ({ ok: false }));
        posting = false;
        if (!r.ok) {
          const emptied = emptyComposer();
          if (compose === c) {
            cmpStatus.textContent = 'X Pro’s media editor didn’t open. Nothing was posted; your text is still here.';
            updateCount();
          }
          return emptied;
        }
        // As Open in X Pro does: the post goes on in X Pro (its media editor,
        // then its composer), and Sweeter comes back when both close.
        xCopyGone(c);
        drafts.delete(draftKey(c));
        storeDrafts();
        if (compose === c) {
          compose = null;
          queueCard();
          cmpBack.hidden = true;
          releaseComposeWindow();
        }
        return xproHandoff(async () => ({ ok: true }), () => xpro.dialogOpen() || xpro.composerOpen());
      }
      await xpro.answerAltPrompt('back').catch(() => {});
      const emptied = emptyComposer();
      posting = false;
      if (compose === c) {
        cmpStatus.textContent = 'Not posted. Your text is still here.';
        updateCount();
        cmpText.focus();
      }
      return emptied;
    }

    // ---------- the Mac compose window (ComposeWindow.swift, beta) ----------
    // With Settings ▸ Media ▸ Compose ▸ Make it a Mac window, the window is
    // native and this page stays the owner of the post: the sheet stays
    // hidden and holds the open post as before (each edit from the window
    // writes it: macSync), so the drafts, the count, the checks, posting and
    // X Pro's questions run as they do for the web window, and the window
    // hears what the sheet would show (macState).
    let macCmp = false; // the Mac window shows the open post
    // The Mac window's colors: the theme as Sweeter shows it now (Light or
    // Dark, the accent, contrast and pure black), resolved to rgb by a
    // hidden probe inside the app, where the theme's tokens live.
    let lookProbe = null;
    let macLookNow = null;
    function macLook() {
      if (!lookProbe) {
        lookProbe = document.createElement('i');
        lookProbe.hidden = true;
        app.appendChild(lookProbe);
      }
      const read = (v) => {
        lookProbe.style.color = 'var(--' + v + ')';
        return getComputedStyle(lookProbe).color;
      };
      const dark = settings.skin === 'dark' || (settings.skin === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      macLookNow = { dark, bg: read('bg'), bar: read('sub'), t1: read('t1'), t3: read('t3'), line: read('div'), accent: read('accent'), solid: read('accent-solid'), onAccent: read('on-accent') };
      return macLookNow;
    }
    onLook = () => {
      const was = JSON.stringify(macLookNow);
      const changed = JSON.stringify(macLook()) !== was;
      if (changed) pushSidebarSoon();
      if (!macCmp || !native || !native.composeState || !changed) return;
      native.composeState(macState());
    };
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => onLook());
    let macCard = null; // the link card the sheet shows
    let macCardSent = undefined; // last link card sent to the Mac compose window
    let macMediaMsg = ''; // what the last add didn't take, while it shows
    let macMediaIds = ''; // the media that add left, until they change
    let macNote = ''; // the window's own note, while it shows
    let macNoteSig = ''; // the posts as they were when it came
    const cmpOpen = () => !cmpBack.hidden || macCmp;
    function macFits(c) {
      if (!c || c.web || !native || !native.composeShow || settings.composeWindow === false || settings.composeNative !== true) return false;
      return c.files.every((f) => f.__mac) && c.thread.every((p) => (p.files || []).every((f) => f.__mac));
    }
    // The person's picture for the Mac window, as a small data: URL the page
    // draws from the picture it already shows (the app never loads X's
    // images itself). '' when it can't (the picture isn't shared with
    // pages), and the window shows the handle's first letter.
    let macAvatarUrl = '';
    let macAvatarNow = null;
    let macAvatarSent = null;
    // The quoted or replied-to author's picture for the window's card, a
    // small data: URL drawn through a canvas, as the reader's own is.
    const macPics = new Map(); // url → data: URL ('' when it failed); null while loading
    let macCtxPic = '';
    let macCtxPicSent = null;
    const macPicUrl = (avatar) => {
      const url = avatar ? safeUrl(avatar.replace(/_(normal|mini|x96)\./, '_bigger.')) : '';
      return url === '#' ? '' : url;
    };
    const macPicWaits = (avatar) => macPics.get(macPicUrl(avatar)) === null;
    const macPicReady = new Map(); // url → who waits for it
    // The picture, or '' while it loads (then tells `ready`) or when it can't.
    function macPic(avatar, ready) {
      const url = macPicUrl(avatar);
      if (!url) return '';
      if (macPics.get(url) != null) return macPics.get(url);
      if (ready) macPicReady.set(url, ready);
      if (macPics.has(url)) return '';
      macPics.set(url, null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const done = (data) => {
        macPics.set(url, data);
        const tell = macPicReady.get(url);
        macPicReady.delete(url);
        if (tell) tell(data, url);
      };
      img.onload = () => {
        try {
          const cv = document.createElement('canvas');
          cv.width = cv.height = 48;
          cv.getContext('2d').drawImage(img, 0, 0, 48, 48);
          done(cv.toDataURL('image/png'));
        } catch (e) {
          done('');
        }
      };
      img.onerror = () => done('');
      img.src = url;
      return '';
    }
    function macCtxAvatar(p) {
      return (macCtxPic = macPic(p && p.author && p.author.avatar, (data, url) => {
        const c = compose;
        const now = c && c.id ? findPost(c.id, c.kind === 'edit') : null;
        if (!now || !now.author || macPicUrl(now.author.avatar) !== url) return;
        macCtxPic = data;
        if (macCmp && native && native.composeState) native.composeState(macState());
      }));
    }
    function macAvatar() {
      const url = viewer && viewer.avatar ? viewer.avatar.replace(/_(normal|bigger|mini|x96)\./, '_200x200.') : '';
      if (url === macAvatarUrl) return;
      macAvatarUrl = url;
      // Another account (or none): its letter until its picture is drawn.
      macAvatarNow = '';
      if (!url) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (url !== macAvatarUrl) return;
        try {
          const cv = document.createElement('canvas');
          cv.width = cv.height = 96;
          cv.getContext('2d').drawImage(img, 0, 0, 96, 96);
          macAvatarNow = cv.toDataURL('image/png');
        } catch (e) {
          macAvatarNow = '';
        }
        if (macCmp && native && native.composeState) native.composeState(macState());
      };
      img.onerror = () => {
        if (url === macAvatarUrl) macAvatarNow = '';
      };
      img.src = url;
    }
    function macSnapshot(c) {
      macLook(); // the theme may have changed while the window was closed
      macAvatar();
      const p = c.id ? findPost(c.id, c.kind === 'edit') : null;
      const quoted = p && (c.kind === 'reply' || c.kind === 'quote');
      // A new window or post: its card's picture goes again.
      macCtxPicSent = null;
      if (quoted) macCtxAvatar(p);
      else macCtxPic = '';
      return {
        key: draftKey(c),
        kind: c.kind,
        title: cmpTitle.textContent,
        account: viewer && viewer.handle ? '@' + viewer.handle : '',
        name: (viewer && viewer.handle && (personOf(viewer.handle) || {}).name) || '',
        placeholder: c.kind === 'reply' ? 'Post your reply' : c.kind === 'quote' ? 'Add a comment' : c.kind === 'edit' ? 'Edit your post' : 'What’s happening?',
        context: quoted ? { label: (c.kind === 'reply' ? 'Replying to @' : 'Quoting @') + p.author.handle, name: p.author.name || '', handle: '@' + p.author.handle, text: wordsOf(p).plain || '' } : null,
        note: c.kind === 'edit' ? cmpCtx.textContent.trim() : '',
        text: cmpText.value,
        bold: c.styles.bold,
        italic: c.styles.italic,
        files: c.files.filter((f) => f.__mac).map((f) => ({ id: f.__mac, alt: f.__alt || '' })),
        gif: c.gif || null,
        poll: c.poll || null,
        when: c.when || null,
        thread: c.thread.map((p) => ({
          text: p.text,
          bold: (p.styles && p.styles.bold) || [],
          italic: (p.styles && p.styles.italic) || [],
          files: (p.files || []).filter((f) => f.__mac).map((f) => ({ id: f.__mac, alt: f.__alt || '' })),
          gif: p.gif || null,
          poll: p.poll || null,
          marks: p.marks || null,
        })),
        at: c.at,
        // Who a reply goes to besides its author, and who of them is left out.
        others: c.kind === 'reply' && p ? repliedTo(p) : [],
        leaveOut: c.leaveOut || [],
        community: c.community || '',
        reply: cmpReply.value,
        replyOptions: REPLY_OPTIONS,
        replyHidden: c.kind === 'reply' || c.kind === 'edit',
        // A quote's own post takes no poll, but the posts after it can (the window says so).
        tools: c.kind === 'edit' ? ['emoji', 'bold', 'italic'] : ['photo', 'gif', 'emoji', 'bold', 'italic', 'poll', 'schedule', 'thread', 'xpro'],
        state: ((macCardSent = undefined), macState()),
      };
    }
    // The people a reply to this post goes to besides its author: those it
    // mentions, as X counts them, but never the reader.
    function repliedTo(p) {
      const me = String((viewer && viewer.handle) || '').toLowerCase();
      const author = p.author.handle.toLowerCase();
      const had = new Set([me, author]);
      return (p.tagged || []).filter((u) => !had.has(u.handle.toLowerCase()) && had.add(u.handle.toLowerCase())).slice(0, 50).map((u) => ({ handle: u.handle, name: u.name || u.handle }));
    }
    // What the sheet shows now. Progress ends in “…”; any other note but
    // the restored draft's is a problem.
    function macState() {
      const status = cmpStatus.textContent || '';
      const sameCard = macCardSent !== undefined && macCard === macCardSent;
      if (!sameCard) macCardSent = macCard;
      return {
        look: macLookNow || macLook(),
        // Saved drafts for the window's Drafts menu (not the open one).
        drafts: draftList(),
        // The picture, once, when it changes (the window keeps it).
        avatar: macAvatarNow !== null && macAvatarNow !== macAvatarSent ? (macAvatarSent = macAvatarNow) : undefined,
        // How many posts Split into a Thread would make (0: it can't now).
        split: splitParts().length,
        // The quoted or replied-to author's picture, once it is drawn.
        contextAvatar: macCtxPic !== macCtxPicSent ? (macCtxPicSent = macCtxPic) : undefined,
        status,
        busy: sendingNow(),
        post: postWord,
        count: cmpCount.textContent || '',
        level: cmpCount.classList.contains('over') ? 'over' : cmpCount.classList.contains('long') ? 'long' : '',
        links: Sweeter.text.draftLinks(cmpText.value).map((l) => [l.start, l.end]),
        invalid: !!status && !/…$/.test(status) && status !== 'Your saved draft',
        ask: cmpAsk.hidden ? '' : 'alttext',
        card: sameCard ? undefined : macCard,
        cardKeep: sameCard ? true : undefined,
        title: cmpTitle.textContent,
      };
    }
    // The window's draft into the sheet: its text, bold and italic (UTF-16
    // ranges, as the sheet keeps them), and who can reply. false when it is
    // another draft's (the window moved on).
    function macSync(d) {
      const c = compose;
      if (d && c && d.key !== draftKey(c)) macLate(d);
      if (!c || !macCmp || !d || d.key !== draftKey(c)) return false;
      // The window's media keep their stand-ins (or the Files their bytes became).
      const was = new Map();
      for (const p of c.thread.concat([{ files: c.files }])) for (const f of p.files || []) if (f.__mac) was.set(f.__mac, f);
      // Every post of a thread, or (an older window) the open one.
      const list = Array.isArray(d.thread) && d.thread.length ? d.thread.slice(0, THREAD_MAX) : null;
      const at = list ? Math.max(0, Math.min(list.length - 1, d.at | 0)) : c.at;
      const open = list ? list[at] : d;
      if (macMediaMsg && cmpStatus.textContent === macMediaMsg && (Array.isArray(open.files) ? open.files : []).map((m) => m && m.id).join() !== macMediaIds) cmpStatus.textContent = '';
      if (list) c.thread = list.map((p, i) => macPostOf(p, c.kind, was, i, c.thread[i]));
      else c.thread[c.at] = macPostOf(d, c.kind, was, c.at, c.thread[c.at]);
      c.at = at;
      // The open post into the sheet, which the shared code reads.
      const p = c.thread[at];
      cmpText.value = p.text;
      c.prev = p.text;
      c.styles = { bold: p.styles.bold.slice(), italic: p.styles.italic.slice() };
      c.files = p.files;
      c.gif = p.gif;
      c.poll = p.poll;
      if (REPLY_OPTIONS.includes(d.reply) && cmpReply.value !== d.reply) {
        cmpReply.value = d.reply;
        syncWho();
      }
      if (c.kind === 'reply' && Array.isArray(d.leaveOut)) c.leaveOut = draftLeft(d.leaveOut);
      if (c.kind === 'new' && typeof d.community === 'string') c.community = draftCommunity(d.community);
      // A send time, inside X Pro's rules (an edit has none).
      if ('when' in d) {
        const w = d.when && Sweeter.text.whenDate(d.when) ? Sweeter.text.whenOf(Sweeter.text.whenDate(d.when)) : null;
        if (JSON.stringify(w) !== JSON.stringify(c.when || null)) {
          c.when = c.kind === 'edit' ? null : w;
          renderWhen();
        }
      }
      renderThread();
      updateCount();
      // A note of the window's own (“Write this post first.”) stays in the
      // status line until the posts change.
      const sig = JSON.stringify([c.at, c.thread.map((q) => [q.text, q.files.length, !!q.gif, !!q.poll, q.marks]), c.when || null, cmpReply.value, c.leaveOut, c.community]);
      if (typeof d.note === 'string' && d.note) {
        cmpStatus.textContent = macNote = d.note.slice(0, 300);
        macNoteSig = sig;
      } else if (macNote && cmpStatus.textContent === macNote && sig !== macNoteSig) {
        cmpStatus.textContent = '';
        macNote = '';
      }
      return true;
    }
    // One post from the window, as the sheet keeps it: text with bold and
    // italic (UTF-16 ranges), the media as stand-ins (the bytes come only at
    // Post: macFile) with their descriptions, a GIF (GIPHY's only), and a
    // poll (none in an edit or a quote's own post). A part the window didn't
    // send stays as it was (prev).
    function macPostOf(p, kind, was, i, prev) {
      const text = String((p && p.text) || '');
      const fit = (l) => Sweeter.text.normRanges((Array.isArray(l) ? l : []).filter((r) => Array.isArray(r) && r.length === 2).map((r) => [Math.max(0, r[0] | 0), Math.min(text.length, r[1] | 0)]));
      const files = Array.isArray(p.files)
        ? p.files
            .filter((m) => m && typeof m.id === 'string')
            .slice(0, 20)
            .map((m) => {
              const f = macFiles.get(m.id) || was.get(m.id) || { name: String(m.name || ''), type: String(m.type || ''), size: m.size | 0 };
              f.__mac = m.id;
              f.__alt = String(m.alt || '').slice(0, 1000);
              // It says it was made with AI (AIMark.swift), and whether Fit,
              // Split, Crop or Trim made it from another file.
              f.__ai = m.ai === true;
              f.__made = m.made === true ? 'mac' : '';
              // Its captions come as a file of their own at Post (macFile).
              f.__srt = m.srt ? macFiles.get(m.id + '.srt') || 'waiting' : null;
              return f;
            })
        : (prev && prev.files) || [];
      const pollOk = kind !== 'edit' && !(kind === 'quote' && i === 0);
      return {
        text,
        styles: { bold: fit(p.bold), italic: fit(p.italic) },
        files,
        gif: 'gif' in p ? macGifOf(p.gif) : (prev && prev.gif) || null,
        poll: 'poll' in p ? (p.poll && pollOk ? draftPoll(p.poll) : null) : (prev && prev.poll) || null,
        marks: kind === 'edit' ? null : 'marks' in p ? Sweeter.text.marksOf(p.marks) : (prev && prev.marks) || null,
      };
    }
    // The last edit of a draft the window has just left (another post
    // opened before its pause ended): it goes into that draft, which was
    // saved from the sheet a moment before.
    function macLate(d) {
      if (typeof d.key !== 'string' || !/^(new|reply|quote|edit):/.test(d.key) || typeof d.text !== 'string') return;
      const kind = d.key.split(':')[0];
      let old = drafts.get(d.key);
      const was = new Map();
      for (const p of old ? [old].concat(old.more || []) : []) for (const f of p.files || []) if (f.__mac) was.set(f.__mac, f);
      const list = Array.isArray(d.thread) && d.thread.length ? d.thread.slice(0, THREAD_MAX) : [d];
      const prevs = old ? [old].concat(old.more || []) : [];
      const posts = list.map((p, i) => macPostOf(p, kind, was, i, prevs[i]));
      // Emptied, it is no draft, as keepDraft has it: an edit then opens on
      // the post's own text again.
      if (!posts.some(postFilled)) {
        if (drafts.delete(d.key)) storeDrafts();
        return;
      }
      // A post that wasn't a draft yet becomes one.
      if (!old) {
        old = { text: '', styles: null, reply: 'Everyone', gif: null, poll: null, more: [], files: [] };
        drafts.set(d.key, old);
      }
      const one = (p) => ({ text: p.text, styles: p.styles, files: p.files, gif: p.gif, poll: p.poll, marks: p.marks });
      Object.assign(old, one(posts[0]), { more: posts.slice(1).map(one), at: Date.now() });
      if (REPLY_OPTIONS.includes(d.reply)) old.reply = d.reply;
      if (kind === 'reply' && Array.isArray(d.leaveOut)) old.leaveOut = draftLeft(d.leaveOut);
      if (kind === 'new' && typeof d.community === 'string') old.community = draftCommunity(d.community);
      if ('when' in d && kind !== 'edit') old.when = d.when && Sweeter.text.whenDate(d.when) ? Sweeter.text.whenOf(Sweeter.text.whenDate(d.when)) : null;
      storeDrafts();
    }
    // A file's bytes from the window, in base64 parts, in order; the last
    // makes it a File the post can take.
    const macFiles = new Map(); // window id -> File
    const macParts = new Map(); // window id -> the parts so far
    function macFile(a) {
      if (!a || typeof a.id !== 'string' || !(a.parts > 0) || !(a.part >= 0)) return null;
      const bin = atob(String(a.b64 || ''));
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const parts = a.part === 0 ? [] : macParts.get(a.id);
      if (!parts) return null;
      parts.push(u8);
      if (a.part + 1 < a.parts) {
        macParts.set(a.id, parts);
        return 'more';
      }
      macParts.delete(a.id);
      macFiles.set(a.id, new File(parts, String(a.name || 'media'), { type: String(a.type || '') }));
      return 'done';
    }
    // A GIF from the window, as the sheet keeps it: GIPHY's only.
    function macGifOf(g) {
      return g && typeof g.id === 'string' && /^https:\/\/media\d?\.giphy\.com\//.test(String(g.url || '')) ? { query: String(g.query || ''), id: g.id, alt: String(g.alt || ''), url: String(g.url), still: String(g.still || ''), w: g.w | 0, h: g.h | 0 } : null;
    }
    // The Mac window's GIF picker: X Pro's own GIF search, one query after
    // another (xStep, as the web picker's), and closed again when the
    // picker closes. The answer is JSON: the GIFs and what to say if none;
    // stale when a newer query came first.
    let macGifs = null; // { opened, query }
    function macGifSearch(q) {
      if (!macGifs) macGifs = { opened: false, query: '' };
      const s = macGifs;
      s.query = q;
      return new Promise((resolve) => {
        xStep(async () => {
          if (macGifs !== s || s.query !== q) return resolve(JSON.stringify({ stale: true }));
          const r = await xpro.gifSearchOnce(q);
          if (r.opened) s.opened = true;
          if (r.ok) resolve(JSON.stringify({ items: r.items, empty: q ? 'No GIFs for “' + q + '”.' : 'No trending GIFs right now.' }));
          else resolve(JSON.stringify({ items: [], empty: r.reason === 'noanswer' ? 'X Pro’s GIF search didn’t answer. Try again.' : 'X Pro’s GIF search didn’t open.' }));
        }).then(() => resolve(JSON.stringify({ stale: true })));
      });
    }
    function macGifsClose() {
      const s = macGifs;
      macGifs = null;
      if (s) xStep(() => xpro.gifClose(s.opened));
    }
    // Only real files for the web window: the window's stand-ins have no bytes.
    function webFiles(list) {
      return (list || []).filter((f) => f instanceof File).map((f) => {
        if (!f.__url) f.__url = URL.createObjectURL(f);
        return f;
      });
    }
    // The window's requests (ViewController composeOp): its reply is the
    // state, as JSON, or null.
    function macRequest(op, arg) {
      const reply = () => JSON.stringify(macState());
      if (!compose || !macCmp) return null;
      if (op === 'alt') {
        answerAltText(arg && (arg.choice === 'add' || arg.choice === 'post') ? arg.choice : 'back');
        return reply();
      }
      if (op === 'file') return macFile(arg);
      // How X will lay the open post's media out: { shape, type, fixed } in
      // (fixed: Fit can't change it).
      if (op === 'row') {
        const list = (Array.isArray(arg) ? arg : []).filter((m) => m && typeof m === 'object').slice(0, 20);
        return JSON.stringify(Sweeter.photoRow(list.map((m) => Number(m.shape) || null), Sweeter.mediaMost(list.map((m) => String(m.type || ''))), (i) => !list[i].fixed));
      }
      if (op === 'people') return macPeople(arg);
      if (op === 'tagged') return macTagged(String((arg && arg.q) || ''));
      if (op === 'communities') return macCommunities();
      if (op === 'gifs') return macGifSearch(String((arg && arg.q) || '').trim());
      if (op === 'gifsClose') {
        macGifsClose();
        return null;
      }
      if (!macSync(arg)) return null;
      switch (op) {
        case 'edit':
          return reply();
        case 'add': {
          const incoming = (Array.isArray(arg.incoming) ? arg.incoming : []).map((f) => ({ type: String((f && f.type) || '') }));
          const r = mediaCheck(compose.files, incoming);
          // Said in the status line, which the window shows, until the
          // media change from what this add leaves.
          if (r.msg) {
            cmpStatus.textContent = macMediaMsg = r.msg;
            const ids = compose.files.map((f) => f.__mac).concat(r.take.map((i) => String((arg.incoming[i] && arg.incoming[i].id) || '')));
            macMediaIds = ids.join();
          } else if (macMediaMsg && cmpStatus.textContent === macMediaMsg) cmpStatus.textContent = '';
          return JSON.stringify({ take: r.take, msg: r.msg });
        }
        case 'post':
          // The window sends every file's bytes first.
          if (!compose.thread.every((p) => p.files.every((f) => f instanceof File && f.__srt !== 'waiting'))) {
            cmpStatus.textContent = 'Sweeter didn’t get the media from its window. Nothing was posted.';
            return reply();
          }
          cmpStatus.textContent = '';
          submitCompose();
          // A check that stopped on another post names it, for the window to open.
          return JSON.stringify(Object.assign(macState(), { at: compose ? compose.at : 0 }));
        case 'close':
          // The window is closing itself (Save, or nothing to keep).
          macCmp = false;
          {
            const k = draftKey(compose);
            closeCompose(true);
            saveToX(k);
          }
          return null;
        case 'discard':
          // Closing with Delete Draft.
          macCmp = false;
          closeCompose(false);
          return null;
        case 'save':
          saveDraftNow();
          return reply();
        case 'split':
          // The window shows the new thread from a fresh snapshot.
          if (splitPost()) native.composeShow(macSnapshot(compose));
          return reply();
        case 'openDraft':
          // The window's draft is kept first; the other one opens in it.
          openDraft(String(arg.target || ''));
          return null;
        case 'deleteDraft':
          deleteDraft(String(arg.target || ''));
          return reply();
        case 'xpro':
          run({ location: 'cmp-location', grok: 'cmp-grok' }[arg.tool] || 'cmp-xpro', cmpBox);
          return null;
        default:
          return null;
      }
    }
    // The sheet's changes reach the window as one state per turn.
    let macPush = false;
    new MutationObserver(() => {
      if (!macCmp || macPush) return;
      macPush = true;
      queueMicrotask(() => {
        macPush = false;
        if (macCmp) native.composeState(macState());
      });
    }).observe(cmpBox, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-invalid', 'class'] });

    // “Open in X Pro”: Sweeter steps aside and shows X Pro’s own composer with
    // the text already in it, then comes back when that composer closes.
    async function handoff(kind, id, key, text, files, tool, gif, styles, poll, more, reply, when, extra) {
      closePop();
      passthrough = true;
      closePalette();
      applySettings();
      let pf = null;
      const r = await xStep(async () => {
        const t = target(key, id);
        const open = await xpro.openComposer(kind, id, t.m, id ? hintFor(id, t.key) : null);
        // Open, it stays: what it took of the post is the person's now.
        if (open.ok) pf = await xpro.prefill(text, files, tool, gif, styles, poll, more, when, extra).catch(() => null);
        return open;
      });
      if (!r || !r.ok) {
        endPassthrough();
        toast(COMPOSE_FAIL[r && r.reason] || 'X Pro’s composer didn’t open.', 'warn');
        return;
      }
      const say = (msg) => {
        // Sweeter may already be back (⌥X): then now, not after a later hand-off.
        if (passthrough) afterPassthrough = afterPassthrough ? afterPassthrough + ' ' + msg : msg;
        else toast(msg, 'warn');
      };
      if (pf && pf.styled === false) say('X Pro’s composer didn’t take the bold or italic, so that text went to X Pro without it.');
      if (pf && pf.missed && pf.missed.length) say('X Pro’s composer didn’t take ' + pf.missed.map((x) => ({ nolabel: 'the AI or paid label', nowarn: 'the content warning', notag: 'the tagged people', norecipients: 'who the reply goes to', nocommunity: 'the Community', nocaptions: 'the captions' })[x]).filter(Boolean).join(' or ') + '. Set it there before you post.');
      // Posts of a thread X Pro's composer didn't take stay here, as the draft.
      if (pf && pf.of > pf.posts && more && more.length) {
        const rest = more.slice(pf.posts - 1);
        const one = (p) => ({ text: p.text, styles: p.styles || null, gif: p.gif || null, poll: p.poll ? draftPoll(p.poll) : null, marks: p.marks || null, files: p.files || [] });
        drafts.set(draftKey({ kind, id, draftId: newDraftId() }), Object.assign(one(rest[0]), { reply: reply || 'Everyone', more: rest.slice(1).map(one), when: when || null, leaveOut: (extra && extra.leaveOut) || [], community: (extra && extra.community) || '', at: Date.now() }));
        storeDrafts();
        say('X Pro’s composer took ' + pf.posts + ' of ' + pf.of + ' posts. The rest are your draft in Sweeter.');
      }
      const timer = setInterval(() => {
        if (!passthrough) return clearInterval(timer);
        if (!xpro.composerOpen()) {
          clearInterval(timer);
          endPassthrough();
        }
      }, 400);
    }

    function syncWho() {
      const o = cmpReply.selectedOptions[0];
      // Looked up in the sheet: in a compose window it isn't in Sweeter's tree.
      cmpBack.querySelector('.who-t').textContent = o ? o.textContent : '';
    }
    cmpReply.addEventListener('change', syncWho);
    // Who can reply is part of the draft too.
    cmpReply.addEventListener('change', draftSoon);

    cmpText.addEventListener('input', updateCount);
    atWire();
    // A pasted image arrives as a file; keep it out of the text.
    cmpText.addEventListener('paste', (e) => {
      const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
      if (files.length) {
        e.preventDefault();
        addFiles(files);
      }
    });
    cmpBox.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      cmpBox.classList.add('dragging');
    });
    cmpBox.addEventListener('dragleave', (e) => {
      if (!cmpBox.contains(e.relatedTarget)) cmpBox.classList.remove('dragging');
    });
    cmpBox.addEventListener('drop', (e) => {
      cmpBox.classList.remove('dragging');
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      addFiles(e.dataTransfer.files);
    });
    cmpFile.addEventListener('change', () => {
      addFiles(cmpFile.files);
      cmpFile.value = '';
    });
    // ---------- @handle suggestions ----------
    // Typing @ in a post lists people (lib/people.js): those in the post
    // being answered and its conversation, mentioned before, then followed.
    // They are the people Sweeter has seen and everyone the reader follows
    // (followsRead). It asks X for no one else, so a stranger isn't listed;
    // a handle typed in full posts as ever, and is remembered.
    let at = null; // the open list: { start, end, q, list, sel }
    // The @ whose list stays closed: { start, q }. Esc closed it (q null), or
    // q was just picked there, until that handle is edited.
    let atOff = null;
    let atKnown = null; // knownPeople(), kept while a handle is typed
    const AT_FRESH = 10e3; // and how long, as posts keep loading
    const AT_KEEP = 60;

    function knownPeople() {
      const all = new Map();
      const seen = new Map();
      // The fullest copy: one with a picture, and with who follows whom.
      const add = (u, weak) => {
        if (!u || !/^\w{1,15}$/.test(u.handle || '')) return;
        const hl = u.handle.toLowerCase();
        if (!weak) seen.set(hl, (seen.get(hl) || 0) + 1);
        const old = all.get(hl);
        if (!old || (!old.avatar && u.avatar) || (!weak && u.following && !old.following)) all.set(hl, u);
      };
      eachPost((p) => {
        if (p.unavailable) return;
        add(p.author);
        add(p.repostedBy);
        for (const u of p.tagged || []) add(u);
      });
      for (const s of store.all()) {
        for (const b of s.sorted) {
          if (b.kind === 'notification' && b.n) for (const u of b.n.users || []) add(u);
          else if (b.kind === 'person') add(b.person);
        }
      }
      for (const u of store.people()) add(u);
      for (const u of settings.atRecent || []) add(u, true);
      const mine = followsMine();
      if (mine) for (const u of mine.list.values()) add(u, true);
      return { all: Array.from(all.values()), byHandle: all, seen, at: Date.now() };
    }
    // The people in what this post answers, nearest first.
    function atHere() {
      const p = compose && compose.id ? findPost(compose.id) : null;
      if (!p || p.unavailable) return [];
      const out = [p.author.handle].concat(p.mentions || []);
      const d = store.detail(p.conversationId || p.id) || store.detail(p.id);
      for (const b of d ? d.blocks : []) for (const q of b.kind === 'post' ? [b.post] : b.kind === 'thread' ? b.posts : []) if (q && !q.unavailable) out.push(q.author.handle);
      return Array.from(new Set(out.map((x) => x.toLowerCase())));
    }
    // The handle at the caret and who matches it (nobody: an empty list);
    // null where no handle is typed.
    function atFind(text, caret) {
      const f = Sweeter.people.handleAt(text, caret);
      if (!f) return null;
      if (!atKnown || Date.now() - atKnown.at > AT_FRESH) atKnown = knownPeople();
      f.list = Sweeter.people.suggest(atKnown.all, f.q, { here: atHere(), recent: (settings.atRecent || []).map((u) => u.handle), me: viewer && viewer.handle, seen: atKnown.seen });
      // Nothing is chosen until a letter is typed: Return is still a new line.
      f.sel = f.q ? 0 : -1;
      return f;
    }
    function atKeep(handles) {
      const known = handles.length ? atKnown || knownPeople() : null;
      for (const x of handles) {
        const hl = x.toLowerCase();
        const u = (known.byHandle && known.byHandle.get(hl)) || known.all.find((k) => k.handle.toLowerCase() === hl) || { handle: x, name: x };
        const kept = { handle: u.handle, name: u.name || u.handle, avatar: u.avatar || '', badge: u.badge || null, square: !!u.square, following: !!u.following, followedBy: !!u.followedBy };
        settings.atRecent = [kept].concat((settings.atRecent || []).filter((k) => k.handle.toLowerCase() !== hl)).slice(0, AT_KEEP);
      }
      if (handles.length) persist();
    }
    // ---------- the people you follow, for those suggestions ----------
    // Saved per account (lib/people.js). They come from the posts X Pro
    // loads and, about once a week, from the reader's Following list, which
    // X Pro opens over one of its columns (xpro.readFollowing). That column
    // is X Pro's own, under Sweeter, but it can't be used meanwhile: so only
    // after a minute without a key or the mouse, and either one ends it, and
    // not in the first minutes, which X Pro needs to load its columns.
    const followLists = Sweeter.people.unpackFollows(opts.follows);
    const FOLLOWS_IDLE = 60e3;
    const FOLLOWS_PAGES = 50; // 50 people each, about a second a page
    const FOLLOWS_AGAIN = { read: 7 * 864e5, short: 864e5, failed: 6 * 36e5, closed: 10 * 6e4 };
    let lastInput = Date.now();
    let followsBusy = false;
    let followsTries = 0;
    // Unfollowed or blocked in Sweeter a moment ago (handle -> when): what
    // X Pro asked for just before can still say otherwise.
    const followsLeft = new Map();
    const FOLLOWS_LEFT = 2 * 6e4;
    // Shown as followed while X Pro is still asking X: not saved yet.
    const followsAsked = new Set();
    let followsLookAt = 0; // when to look further down for a way in again
    const FOLLOWS_START = 5 * 6e4;
    let followsTryAt = Date.now() + FOLLOWS_START; // and at all
    let followsTimer = 0;

    function followsMine() {
      const me = settings.atFollows !== false && viewer && viewer.handle && viewer.handle.toLowerCase();
      return me ? followLists[me] || (followLists[me] = { next: 0, at: 0, list: new Map() }) : null;
    }
    function followsSave() {
      clearTimeout(followsTimer);
      followsTimer = setTimeout(() => {
        const mine = followsMine();
        if (mine) mine.at = Date.now();
        save({ follows: Sweeter.people.packFollows(followLists) });
      }, 2000);
    }
    function sameFollowed(a, b) {
      return a.handle === b.handle && a.name === b.name && a.avatar === b.avatar && a.badge === b.badge && a.square === b.square && a.following === b.following && a.followedBy === b.followedBy;
    }
    // One person on the list, or off it.
    function followsSet(u, on, skipSave) {
      const mine = followsMine();
      if (!mine || !u || !/^\w{1,15}$/.test(u.handle || '')) return false;
      const hl = u.handle.toLowerCase();
      const old = mine.list.get(hl);
      if (!on) {
        if (mine.list.delete(hl)) {
          if (!skipSave) followsSave();
          return true;
        }
        return false;
      }
      if (followsAsked.has(hl) || Date.now() - (followsLeft.get(hl) || 0) < FOLLOWS_LEFT) return false;
      const now = Sweeter.people.followed(u);
      if (!now.avatar && old) now.avatar = old.avatar;
      if (old ? sameFollowed(old, now) : mine.list.size >= Sweeter.people.FOLLOWS_MAX) return false;
      mine.list.set(hl, now);
      if (!skipSave) followsSave();
      return true;
    }
    // Every loaded copy of a person says the same (the Mutuals filter and @
    // suggestions read it): posts, who reposted them, and rows of people.
    function markFollowing(u, on) {
      postMutVer++;
      const hl = u.handle.toLowerCase();
      const set = (x) => {
        if (x && x.handle && x.handle.toLowerCase() === hl) x.following = on;
      };
      set(store.profile(u.handle));
      eachPost((q) => {
        if (!q || q.unavailable) return;
        set(q.author);
        set(q.repostedBy);
      });
      for (const s of store.all()) {
        for (const b of s.sorted) {
          if (b.kind === 'person') set(b.person);
          else if (b.kind === 'notification' && b.n) for (const x of b.n.users || []) set(x);
        }
      }
      atKnown = null;
    }
    // X took a follow, an unfollow or a block made in Sweeter.
    function followChanged(u, on) {
      markFollowing(u, on);
      if (on) followsLeft.delete(u.handle.toLowerCase());
      else {
        followsLeft.set(u.handle.toLowerCase(), Date.now());
        store.leaveFollowing(u.handle);
      }
      followsSet(u, on);
    }
    function followsSeen() {
      if (document.hidden || macOccluded) return;
      const seen = new Set();
      let dirty = false;
      const add = (u) => {
        if (!u || !u.following || seen.has(u.handle)) return;
        seen.add(u.handle);
        if (followsSet(u, true, true)) dirty = true;
      };
      eachPost((p) => {
        if (p.unavailable) return;
        add(p.author);
        add(p.repostedBy);
      });
      for (const s of store.all()) for (const b of s.sorted) if (b.kind === 'person') add(b.person);
      for (const u of store.people()) add(u);
      if (dirty) followsSave();
    }
    const followsFree = () => settings.visible && !document.hidden && settings.atFollows !== false && !prof && !compose && !macCmp && !rd && !colOp && !passthrough;
    // Loaded posts that name the reader, by them or to them: X Pro links to
    // their profile there. One a column, the newest, is enough.
    function followsNear(me) {
      const hl = me.toLowerCase();
      const names = (p) => p && !p.unavailable && (p.author.handle.toLowerCase() === hl || (p.mentions || []).some((x) => String(x).toLowerCase() === hl));
      const out = [];
      for (const s of store.all()) {
        const m = mappingFor(s.key);
        if (!m) continue;
        const p = s.sorted.flatMap((b) => (b.kind === 'post' ? [b.post] : b.kind === 'thread' ? b.posts : [])).find(names);
        if (p) out.push({ id: p.id, mapping: m, hint: hintFor(p.id, s.key) });
      }
      return out.slice(0, 3);
    }
    async function followsRead() {
      const mine = followsMine();
      if (!mine || followsBusy || Date.now() < Math.max(mine.next, followsTryAt) || Date.now() - lastInput < FOLLOWS_IDLE) return;
      if (!followsFree() || holds.size || Array.from(cols.values()).some((c) => c.detail)) return;
      const me = viewer.handle;
      const from = lastInput;
      const got = store.gatherFollowing(me);
      followsBusy = true;
      holds.add('follows');
      const known = store.profile(me);
      store.watch(me, known && known.id);
      // Scrolling X Pro's columns for a way in takes seconds: now and then.
      const look = Date.now() > followsLookAt;
      if (look) followsLookAt = Date.now() + FOLLOWS_AGAIN.closed;
      const r = await xpro.readFollowing({ handle: me, max: FOLLOWS_PAGES, near: look ? followsNear(me) : [], got: () => got, still: () => lastInput === from && followsFree() });
      store.gatherFollowing(null);
      const pr = store.profile(me);
      if (!prof || prof.handle.toLowerCase() !== me.toLowerCase()) store.unwatch(me, pr && pr.id);
      // X Pro's columns are read again once the list has closed.
      setTimeout(() => {
        followsBusy = false;
        holds.delete('follows');
        if (remap(true)) for (const c of cols.values()) renderColumn(c, false);
      }, 900);
      // Nothing on X Pro's page leads to the list yet: look again later.
      if (r.reason === 'notfound') followsTryAt = Date.now() + 6e4;
      if (r.reason === 'notfound' || settings.atFollows === false) return;
      // From X's first page to its last, and none missed (X counts a few it
      // doesn't list, such as suspended accounts): this is the list, and
      // who isn't on it is followed no more. Anything less only adds to it,
      // and so does a read of days ago, which X Pro shows again as it was.
      const { people, whole } = store.followingOf(pr && pr.id);
      const all = r.ok && got.done && (people.size >= Sweeter.people.FOLLOWS_MAX || (!!pr && people.size >= (pr.followingCount || 0) * 0.9));
      if (all && Date.now() - whole < 864e5) mine.list = new Map();
      for (const u of people.values()) followsSet(u, true, true);
      // A long list takes a few goes: the next goes on from here.
      const more = r.reason === 'closed' || (r.ok && r.capped && ++followsTries < 3);
      mine.next = Date.now() + FOLLOWS_AGAIN[all ? 'read' : more ? 'closed' : r.ok ? 'short' : 'failed'];
      if (all) followsTries = 0;
      followsSave();
      if (native && native.log) native.log('following list: ' + (r.ok ? 'read' : r.reason) + ', ' + got.pages + ' pages' + (all ? ', all' : ''));
    }
    const followsInput = (e) => {
      if (e && !e.isTrusted) return;
      const now = Date.now();
      if (e && e.type === 'pointermove' && now - lastInput < 2000) return;
      lastInput = now;
    };
    for (const type of ['pointermove', 'pointerdown', 'wheel']) window.addEventListener(type, followsInput, { capture: true, passive: true });
    setInterval(() => {
      if (settings.atFollows === false) return;
      followsRead();
    }, 15000);
    setInterval(() => settings.atFollows !== false && followsSeen(), 60000);
    const atNote = (u) => (u.following ? 'Following' : u.followedBy ? 'Follows you' : '');

    function atClose() {
      if (!at && atEl.hidden) return;
      at = null;
      atEl.hidden = true;
      atEl.innerHTML = '';
      cmpText.removeAttribute('aria-activedescendant');
      cmpText.removeAttribute('aria-controls');
    }
    // Another post or window: nothing is remembered from the last one.
    function atReset() {
      atOff = null;
      atKnown = null;
      atClose();
    }
    function atUpdate() {
      const a = cmpText.selectionStart;
      const f = compose && !macCmp && a === cmpText.selectionEnd ? atFind(cmpText.value, a) : null;
      if (!f || !atOff || f.start !== atOff.start || (atOff.q !== null && atOff.q !== f.q)) atOff = null;
      if (!f || atOff || !f.list.length) return atClose();
      // The same person stays chosen while the list only narrows.
      const was = at && at.start === f.start && at.q === f.q && at.sel >= 0 ? at.list[at.sel] : null;
      if (was) f.sel = Math.max(f.sel, f.list.findIndex((u) => u.handle === was.handle));
      at = f;
      atEl.innerHTML = f.list
        .map((u, i) => {
          const src = u.avatar ? R.avatar(u.avatar, true) : '';
          return '<div class="at-row" role="option" id="cmp-at-' + i + '" data-i="' + i + '"><span class="at-av' + (u.square ? ' sq' : '') + '">' + h(u.handle[0].toUpperCase()) + (src ? '<img src="' + h(src) + '" alt="">' : '') + '</span>' +
            '<span class="at-t"><span class="at-n"><span>' + h(u.name || u.handle) + '</span>' + R.badges(u, { settings }) + '</span><span class="at-h">@' + h(u.handle) + '</span></span>' +
            (atNote(u) ? '<span class="at-f">' + atNote(u) + '</span>' : '') + '</div>';
        })
        .join('');
      // A picture that doesn't load leaves the letter.
      for (const img of atEl.querySelectorAll('.at-av img')) img.addEventListener('error', () => img.remove());
      atEl.hidden = false;
      cmpText.setAttribute('aria-controls', 'cmp-at');
      atChoose(f.sel);
      atPlace();
    }
    function atChoose(i) {
      at.sel = i;
      Array.from(atEl.children).forEach((row, k) => row.setAttribute('aria-selected', String(k === i)));
      const row = atEl.children[i];
      if (row) {
        row.scrollIntoView({ block: 'nearest' });
        cmpText.setAttribute('aria-activedescendant', row.id);
      } else cmpText.removeAttribute('aria-activedescendant');
    }
    // Under the @, or above it where there is more room.
    function atPlace() {
      if (!at) return;
      atEl.style.maxHeight = '';
      const b = cmpBack.getBoundingClientRect();
      const r = cmpText.rectOf(at.start, at.start + 1);
      const below = b.bottom - r.bottom - 12;
      const above = r.top - b.top - 12;
      const up = atEl.offsetHeight > below && above > below;
      atEl.style.maxHeight = Math.max(48, up ? above : below) + 'px';
      const hh = atEl.offsetHeight;
      atEl.style.left = Math.round(Math.max(8, Math.min(b.width - atEl.offsetWidth - 8, r.left - b.left - 14))) + 'px';
      atEl.style.top = Math.round(up ? r.top - b.top - hh - 4 : r.bottom - b.top + 4) + 'px';
    }
    function atPick(i) {
      const f = at;
      const u = f && f.list[i];
      if (!u) return;
      atClose();
      // One space after it, unless something already follows.
      const next = cmpText.value[f.end];
      const text = '@' + u.handle + (next && /[\s.,;:!?)\]'’”]/.test(next) ? '' : ' ');
      atOff = { start: f.start, q: u.handle };
      cmpText.setRangeText(text, f.start, f.end, 'end');
      atKeep([u.handle]);
      updateCount();
    }
    // Keys while the list is open. True when handled.
    function atKey(e) {
      if (!at || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return false;
      const n = at.list.length;
      if (e.key === 'ArrowDown' && !e.shiftKey) return atChoose((at.sel + 1) % n), true;
      if (e.key === 'ArrowUp' && !e.shiftKey) return atChoose(at.sel <= 0 ? n - 1 : at.sel - 1), true;
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && at.sel >= 0) return atPick(at.sel), true;
      if (e.key === 'Escape') {
        atOff = { start: at.start, q: null };
        atClose();
        return true;
      }
      return false;
    }
    function atWire() {
      cmpText.addEventListener('input', (e) => {
        if (!e.isComposing) atUpdate();
      });
      cmpText.addEventListener('compositionend', () => atUpdate());
      // The caret moved: the list follows its handle, or closes.
      const moved = () => at && atUpdate();
      cmpText.addEventListener('keyup', (e) => /^(Arrow(Left|Right)|Home|End)$/.test(e.key) && moved());
      cmpText.addEventListener('click', moved);
      cmpText.addEventListener('scroll', atPlace, { passive: true });
      cmpText.addEventListener('blur', atClose);
      // A press keeps the caret in the text.
      atEl.addEventListener('mousedown', (e) => e.preventDefault());
      const rowOf = (e) => e.target.closest && e.target.closest('.at-row');
      atEl.addEventListener('mousemove', (e) => {
        const row = rowOf(e);
        if (row && at && at.sel !== Number(row.dataset.i)) atChoose(Number(row.dataset.i));
      });
      atEl.addEventListener('click', (e) => {
        const row = rowOf(e);
        e.stopPropagation();
        if (row) atPick(Number(row.dataset.i));
      });
    }
    // The Mac window's list: { text, caret } in, the people out, or the
    // handle picked there.
    function macPeople(arg) {
      if (arg && typeof arg.picked === 'string') {
        if (/^\w{1,15}$/.test(arg.picked)) atKeep([arg.picked]);
        return null;
      }
      const f = arg && typeof arg.text === 'string' ? atFind(arg.text, Number(arg.caret) || 0) : null;
      if (!f) return arg && typeof arg.text === 'string' ? macTags(arg.text, Number(arg.caret) || 0) : '';
      return JSON.stringify({ start: f.start, end: f.end, sel: f.sel, people: macRows(f.list) });
    }
    // The #hashtags and $cashtags in the posts Sweeter has, for the same
    // panel; none is chosen until an arrow, so Return stays a new line.
    let tagsKnown = null;
    function macTags(text, caret) {
      const f = Sweeter.people.tagAt(text, caret);
      if (!f) return '';
      if (!tagsKnown || Date.now() - tagsKnown.at > AT_FRESH) {
        const texts = [];
        eachPost((p) => p.unavailable || texts.push(p.plain));
        tagsKnown = { all: Sweeter.people.countTags(texts), at: Date.now() };
      }
      return JSON.stringify({ start: f.start, end: f.end, sel: -1, people: Sweeter.people.suggestTags(tagsKnown.all, f.q).map((t) => ({ handle: '', tag: t.tag, name: t.tag, note: t.n === 1 ? '1 post here' : t.n + ' posts here', badge: '', square: false, picture: '', waits: false })) });
    }
    // The people for “Tag People…”: the same search, by name or handle.
    function macTagged(q) {
      if (!atKnown || Date.now() - atKnown.at > AT_FRESH) atKnown = knownPeople();
      return JSON.stringify(macRows(Sweeter.people.suggest(atKnown.all, q.replace(/^@/, '').trim(), { here: atHere(), recent: (settings.atRecent || []).map((u) => u.handle), me: null, seen: atKnown.seen })));
    }
    // The person's Communities, as X Pro's composer lists them, once a
    // session (again when there were none). Not while X Pro is posting.
    let communities = null;
    async function macCommunities() {
      if (communities && communities.length) return JSON.stringify({ names: communities });
      if (posting) return JSON.stringify({ names: [], failed: true });
      let r = null;
      await xStep(async () => {
        r = posting ? null : await xpro.readCommunities();
      });
      if (r && r.ok) communities = r.names;
      return JSON.stringify({ names: (r && r.names) || [], failed: !r || !r.ok });
    }
    function macRows(list) {
      return list.map((u) => ({ handle: u.handle, name: u.name || u.handle, note: atNote(u), badge: (settings.badges && u.badge) || '', square: !!u.square, picture: macPic(u.avatar), waits: macPicWaits(u.avatar) }));
    }

    // ---------- the emoji picker ----------
    // Every emoji (emoji-data.json: Unicode’s list, CLDR’s names and keywords), by
    // category or by search, Frequently used first, in the chosen skin tone.
    // Emoji newer than this Mac can draw are left out. The search field keeps
    // the focus: arrows move the highlight, Return inserts it and closes,
    // a click inserts and stays open, Esc closes.
    let emo = null;
    const noVS = (t) => t.replace(/️/g, '');
    // A version this Mac’s emoji font lacks draws as a box: one sample per
    // version (12.0 and newer) must come out in color, and as one glyph.
    function emojiVersions(d) {
      const sample = new Map();
      for (const [, list] of d.g) for (const x of list) if (x[3] >= 12 && (!sample.has(x[3]) || (Array.from(noVS(sample.get(x[3]))).length > 1 && Array.from(noVS(x[0])).length === 1))) sample.set(x[3], x[0]);
      let ctx = null;
      try {
        ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      } catch (e) {}
      if (!ctx) return 99;
      ctx.canvas.width = 40;
      ctx.canvas.height = 32;
      ctx.font = '24px "Apple Color Emoji", sans-serif';
      ctx.textBaseline = 'top';
      const one = ctx.measureText('😀').width;
      const drawn = (e) => {
        if (ctx.measureText(e).width > one * 1.4) return false;
        ctx.clearRect(0, 0, 40, 32);
        ctx.fillStyle = '#000';
        ctx.fillText(e, 0, 2);
        const px = ctx.getImageData(0, 0, 40, 32).data;
        for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 40 && (Math.abs(px[i] - px[i + 1]) > 24 || Math.abs(px[i + 1] - px[i + 2]) > 24)) return true;
        return false;
      };
      // Once one version is missing, every later one is too.
      let max = 11;
      for (const v of [...sample.keys()].sort((a, b) => a - b)) {
        if (!drawn(sample.get(v))) break;
        max = v;
      }
      return max;
    }
    // The newest Emoji version this Mac draws, measured and kept
    // (settings.emojiMax) per system and emoji data version, and again after
    // a week, so a newer Sweeter or a misread is never kept for good. The
    // canvas reads wait on WebKit’s graphics process, which X Pro keeps
    // busy, so they never run on a click.
    function emojiMax(d) {
      const key = ((native && native.osVersion) || navigator.userAgent) + ' | ' + (d.v || '');
      const c = settings.emojiMax;
      if (c && c.key === key && typeof c.max === 'number' && Date.now() - (c.at || 0) < 7 * 864e5) return c.max;
      const max = emojiVersions(d);
      settings.emojiMax = { key, max, at: Date.now() };
      persist();
      return max;
    }
    let emoPromise = null;
    function ensureEmojiData() {
      if (emo) return Promise.resolve(emo);
      if (Sweeter.EMOJI_JSON) return Promise.resolve(emojiData());
      if (emoPromise) return emoPromise;
      emoPromise = loadAsset('emoji-data.json').then((raw) => {
        if (raw) {
          Sweeter.EMOJI_JSON = typeof raw === 'string' ? raw : JSON.stringify(raw);
          return emojiData();
        }
        emoPromise = null;
        return null;
      });
      return emoPromise;
    }
    function emojiData() {
      if (emo) return emo;
      let d = { g: [] };
      try {
        d = JSON.parse(Sweeter.EMOJI_JSON || '{"g":[]}');
      } catch (e) {}
      const max = emojiMax(d);
      const ok = (v) => v <= max;
      const all = [];
      const groups = [];
      for (const [g, list] of d.g) {
        const idx = [];
        for (const [e, name, keys, ver, tones] of list) {
          if (!ok(ver)) continue;
          idx.push(all.length);
          const low = name.toLowerCase();
          all.push({ e, name, low, words: low.split(/[^a-z0-9’']+/).filter(Boolean), keys: keys ? keys.split('|') : [], tones: tones || 0 });
        }
        groups.push([g, idx]);
      }
      emo = { all, groups, byChar: new Map(all.map((x, i) => [noVS(x.e), i])), sections: [], at: null };
      return emo;
    }
    // In the chosen skin tone, when the emoji has them.
    function toned(x) {
      const t = settings.emojiTone | 0;
      if (!t || !x.tones) return x.e;
      if (Array.isArray(x.tones)) return x.tones[t - 1] || x.e;
      const cps = Array.from(x.e);
      const rest = cps.slice(1);
      if (rest[0] === '️') rest.shift();
      return cps[0] + String.fromCodePoint(0x1f3fa + t) + rest.join('');
    }
    function emojiSearch(q) {
      const words = q.split(/\s+/).filter(Boolean);
      const hits = [];
      emo.all.forEach((x, i) => {
        let score = 0;
        for (const w of words) {
          const s = x.low.startsWith(w) ? 0 : x.words.some((n) => n.startsWith(w)) ? 1 : x.keys.some((k) => k.startsWith(w)) ? 2 : x.low.includes(w) ? 3 : x.keys.some((k) => k.includes(w)) ? 4 : -1;
          if (s < 0) return;
          score += s;
        }
        hits.push([score, i]);
      });
      hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return hits.slice(0, 200).map((x) => x[1]);
    }
    function recentEmoji() {
      const list = (settings.emojiRecent || []).length ? settings.emojiRecent : EMOJI;
      const seen = new Set();
      return list.map((e) => emo.byChar.get(noVS(e))).filter((i) => i != null && !seen.has(i) && seen.add(i)).slice(0, 45);
    }
    const emoCell = (i) => '<button type="button" data-i="' + i + '" aria-label="' + h(emo.all[i].name) + '">' + h(toned(emo.all[i])) + '</button>';
    function renderEmoji() {
      if (!emo && !Sweeter.EMOJI_JSON) return;
      emojiData();
      const q = emoQ.value.trim().toLowerCase().replace(/^:/, '');
      const sections = q ? [['Results', emojiSearch(q)]] : [['recent', recentEmoji()]].concat(emo.groups.filter(([, idx]) => idx.length));
      emo.sections = sections.filter(([, idx]) => idx.length);
      emoGrid.innerHTML = emo.sections.length
        ? emo.sections.map(([g, idx], k) => '<section class="emo-s" data-g="' + h(g) + '" data-k="' + k + '"' + (k < 2 || q ? '' : ' style="min-height:' + emoHeight(idx) + 'px"') + '><div class="emo-h">' + h(g === 'recent' ? 'Frequently used' : g) + '</div><div class="emo-row">' + (k < 2 || q ? idx.map(emoCell).join('') : '') + '</div></section>').join('')
        : '<div class="emo-empty">No emoji match “' + h(q) + '”.</div>';
      emoGrid.scrollTop = 0;
      // The rest fill in as they near the view (a tab or the arrows fill
      // theirs at once); their height is held meanwhile, so tabs land right.
      emoIO().disconnect();
      for (const sec of emoGrid.querySelectorAll('.emo-s[style]')) emoIO().observe(sec);
      emoTabs.classList.toggle('off', !!q);
      emo.at = null;
      moveEmoji(emo.sections.length ? [0, 0] : null);
      spyEmoji();
    }
    // A category is a 26 px header and 36 px rows of 9 (styles.js), so its
    // height is known before its buttons exist. Building all 1,954 at once
    // took 1.25 s in the Mac app; a screenful takes a fraction of that.
    const emoHeight = (idx) => 26 + Math.ceil(idx.length / 9) * 36;
    function fillEmoji(k) {
      const sec = emoGrid.querySelector('.emo-s[data-k="' + k + '"]');
      if (!sec || !sec.hasAttribute('style')) return;
      emoIO().unobserve(sec);
      sec.querySelector('.emo-row').innerHTML = emo.sections[k][1].map(emoCell).join('');
      sec.removeAttribute('style');
    }
    // Made in the window that holds the grid (a compose window has its own:
    // an observer can't watch another document), and again when it moves.
    let emoIOWin = null;
    let emoIOObj = null;
    // An observer from a compose window that has closed may not answer.
    function dropEmoIO() {
      try {
        if (emoIOObj) emoIOObj.disconnect();
      } catch (e) {}
      emoIOObj = null;
      emoIOWin = null;
    }
    function emoIO() {
      const win = emoGrid.ownerDocument.defaultView;
      if (emoIOObj && emoIOWin === win) return emoIOObj;
      dropEmoIO();
      emoIOWin = win;
      emoIOObj = win && 'IntersectionObserver' in win
        ? new win.IntersectionObserver((entries) => {
            for (const en of entries) if (en.isIntersecting) fillEmoji(Number(en.target.dataset.k));
          }, { root: emoGrid, rootMargin: '360px 0px' })
        : { observe: (sec) => fillEmoji(Number(sec.dataset.k)), unobserve() {}, disconnect() {} };
      return emoIOObj;
    }
    // The highlight: [section, position]. It shows in the footer too.
    function moveEmoji(at) {
      if (at) fillEmoji(at[0]);
      const old = emoGrid.querySelector('button.on');
      if (old) old.classList.remove('on');
      emo.at = at;
      const i = at ? emo.sections[at[0]][1][at[1]] : null;
      const b = i != null ? emoGrid.querySelector('button[data-i="' + i + '"]') : null;
      if (b) {
        // A recent emoji is also in its own category: the section decides which.
        const rows = emoGrid.querySelectorAll('.emo-row');
        const mine = rows[at[0]] && rows[at[0]].children[at[1]];
        (mine || b).classList.add('on');
        if (emo.scrollIt) (mine || b).scrollIntoView({ block: 'nearest' });
      }
      nameEmoji(i);
    }
    function nameEmoji(i) {
      const x = i != null ? emo.all[i] : null;
      emoGlyph.textContent = x ? toned(x) : '';
      emoName.textContent = x ? x.name.charAt(0).toUpperCase() + x.name.slice(1) : '';
    }
    function stepEmoji(key) {
      if (!emo || !emo.at) return;
      const [s, p] = emo.at;
      const len = (k) => emo.sections[k][1].length;
      const COLS = 9;
      let next = null;
      if (key === 'ArrowRight') next = p + 1 < len(s) ? [s, p + 1] : s + 1 < emo.sections.length ? [s + 1, 0] : null;
      else if (key === 'ArrowLeft') next = p > 0 ? [s, p - 1] : s > 0 ? [s - 1, len(s - 1) - 1] : null;
      else if (key === 'ArrowDown') next = p + COLS < len(s) ? [s, p + COLS] : Math.floor(p / COLS) < Math.floor((len(s) - 1) / COLS) ? [s, len(s) - 1] : s + 1 < emo.sections.length ? [s + 1, Math.min(p % COLS, len(s + 1) - 1)] : null;
      else if (key === 'ArrowUp') {
        if (p - COLS >= 0) next = [s, p - COLS];
        else if (s > 0) {
          const n = len(s - 1);
          const lastRow = Math.floor((n - 1) / COLS) * COLS;
          next = [s - 1, Math.min(lastRow + (p % COLS), n - 1)];
        }
      }
      if (next) {
        emo.scrollIt = true;
        moveEmoji(next);
        emo.scrollIt = false;
      }
    }
    // The category tab for what is at the top of the grid.
    function spyEmoji() {
      const top = emoGrid.scrollTop + 6;
      let g = null;
      // Sections, not their sticky headers: a stuck header reports where it sticks.
      for (const sec of emoGrid.querySelectorAll('.emo-s')) {
        if (sec.offsetTop > top) break;
        g = sec.dataset.g;
      }
      for (const b of emoTabs.children) b.classList.toggle('on', b.dataset.g === g);
    }
    // A picker above its button when it fits, else below; in a short window
    // its grid gets shorter (to 140 px) on the side with more room.
    const placeEmoji = () => placePanel(emoEl, emoGrid, 'cmp-emoji');
    function placePanel(emoEl, emoGrid, cmd) {
      if (emoEl.hidden) return;
      emoGrid.style.height = '';
      const b = cmpBack.getBoundingClientRect();
      const btn = cmpBox.querySelector('[data-cmd="' + cmd + '"]').getBoundingClientRect();
      const w = emoEl.offsetWidth;
      let hh = emoEl.offsetHeight;
      const above = btn.top - b.top - 14;
      const below = b.bottom - btn.bottom - 14;
      const up = hh <= above || (hh > below && above >= below);
      const room = up ? above : below;
      if (hh > room) {
        const grid = emoGrid.offsetHeight;
        emoGrid.style.height = Math.max(140, grid - (hh - room)) + 'px';
        hh = emoEl.offsetHeight;
      }
      emoEl.style.left = Math.round(Math.max(8, Math.min(b.width - w - 8, btn.left - b.left - 14))) + 'px';
      emoEl.style.top = Math.round(Math.max(8, up ? btn.top - b.top - hh - 6 : btn.bottom - b.top + 6)) + 'px';
    }
    function openEmoji() {
      const t0 = performance.now();
      closeGifs(false);
      emoQ.value = '';
      emoTones.hidden = true;
      emoToneBtn.textContent = EMO_TONES[settings.emojiTone | 0];
      emoEl.hidden = false;
      const fresh = !emo;
      if (!emo && !Sweeter.EMOJI_JSON) {
        emoGrid.innerHTML = '<div class="emo-empty">Loading emoji…</div>';
        placeEmoji();
        emoQ.focus();
        ensureEmojiData().then((loaded) => {
          if (emoEl.hidden) return;
          if (loaded) {
            const t1 = performance.now();
            renderEmoji();
            const t2 = performance.now();
            placeEmoji();
            tracePicker('emoji', emoQ, emoEl, { data: t1 - t0, render: t2 - t1, place: performance.now() - t2, fresh });
          } else {
            emoGrid.innerHTML = '<div class="emo-empty">Couldn’t load emoji right now.</div>';
          }
        });
        return;
      }
      emojiData();
      const t1 = performance.now();
      renderEmoji();
      const t2 = performance.now();
      placeEmoji();
      emoQ.focus();
      tracePicker('emoji', emoQ, emoEl, { data: t1 - t0, render: t2 - t1, place: performance.now() - t2, fresh });
    }
    // The Mac app’s log gets one line per picker opened: how long each step
    // took, until the next paint, and where the focus is a moment later
    // (the Mac app’s window has the key focus; a test window does not).
    function tracePicker(name, field, panel, steps) {
      if (!native || !native.log) return;
      const t0 = performance.now();
      const sel = () => {
        const g = document.getSelection();
        const n = g && g.anchorNode;
        return n ? (n.nodeType === 1 ? n : n.parentElement) : null;
      };
      const selAt = () => {
        const e = sel();
        return !e ? 'none' : e === host || host.contains(e) ? 'sweeter' : e.closest && e.closest('[data-testid]') ? 'page:' + e.closest('[data-testid]').dataset.testid : 'page:' + e.tagName;
      };
      const where = () => 'selection ' + selAt() + ', ' + (document.activeElement === host ? 'sweeter:' + ((shadow.activeElement && (shadow.activeElement.id || shadow.activeElement.className || shadow.activeElement.tagName)) || '-') : document.activeElement ? 'page:' + ((document.activeElement.dataset && document.activeElement.dataset.testid) || document.activeElement.tagName) : 'none');
      requestAnimationFrame(() =>
        setTimeout(() => {
          const paint = performance.now() - t0;
          setTimeout(() => {
            const at300 = where();
            setTimeout(() => {
              const ms = Object.entries(steps).map(([k, v]) => k + ' ' + (typeof v === 'number' ? Math.round(v) + ' ms' : v)).join(', ');
              native.log(name + ' picker: ' + ms + ', paint ' + Math.round(paint) + ' ms; focus 0.3 s ' + at300 + ', 1.5 s ' + where() + ', key window ' + document.hasFocus() + (panel.hidden ? ' (closed)' : ''));
            }, 1200);
          }, 300);
        }, 0)
      );
    }
    function caretTo(field) {
      field.focus({ preventScroll: true });
      const n = field.value.length;
      try {
        field.setSelectionRange(n, n);
      } catch (e) {}
    }
    // While a picker is open its search field keeps the focus: if anything
    // outside Sweeter takes it (X Pro, behind the cover), it comes back, a
    // few times a second at most, so it can never fight another script.
    function keepFocus(field, panel) {
      let last = 0;
      field.addEventListener('blur', (e) => {
        // In a compose window the field's own document is that window's.
        const doc = field.ownerDocument;
        const ours = (n) => n && (shadow.contains(n) || (doc !== document && doc.contains(n)));
        if (panel.hidden || ours(e.relatedTarget) || !doc.hasFocus()) return;
        const now = Date.now();
        if (now - last < 250) return;
        last = now;
        setTimeout(() => {
          if (!panel.hidden && (doc !== document || document.activeElement !== host)) field.focus({ preventScroll: true });
        }, 0);
      });
    }
    keepFocus(emoQ, emoEl);
    function closeEmoji(focusText) {
      if (emoEl.hidden) return;
      emoEl.hidden = true;
      if (focusText) cmpText.focus();
    }
    function insertEmoji(i, close) {
      const x = emo.all[i];
      if (!x) return;
      insertText(toned(x));
      const base = noVS(x.e);
      settings.emojiRecent = [x.e].concat((settings.emojiRecent || []).filter((e) => noVS(e) !== base)).slice(0, 45);
      persist();
      if (close) closeEmoji(true);
    }
    // Keys while the search field has the focus. True when handled.
    function emojiKey(e) {
      if (e.key === 'Escape') return closeEmoji(true), true;
      if (/^Arrow(Up|Down)$/.test(e.key) || (/^Arrow(Left|Right)$/.test(e.key) && !emoQ.value)) return stepEmoji(e.key), true;
      if (e.key === 'Enter') {
        if (emo && emo.at) insertEmoji(emo.sections[emo.at[0]][1][emo.at[1]], true);
        return true;
      }
      return false;
    }
    emoQ.addEventListener('input', renderEmoji);
    emoGrid.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) insertEmoji(Number(b.dataset.i), false);
    });
    emoGrid.addEventListener('mouseover', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) nameEmoji(Number(b.dataset.i));
    });
    emoGrid.addEventListener('mouseleave', () => {
      if (emo) moveEmoji(emo.at);
    });
    emoGrid.addEventListener('scroll', () => requestAnimationFrame(spyEmoji), { passive: true });
    emoTabs.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-g]');
      if (!b || !emo) return;
      if (emoQ.value) {
        emoQ.value = '';
        renderEmoji();
      }
      const sec = emoGrid.querySelector('.emo-s[data-g="' + CSS.escape(b.dataset.g) + '"]');
      // The grid is the sections’ offset parent.
      if (sec) {
        fillEmoji(Number(sec.dataset.k));
        emoGrid.scrollTop = sec.offsetTop;
      }
      const s = emo.sections.findIndex(([g]) => g === b.dataset.g);
      if (s >= 0) moveEmoji([s, 0]);
      emoQ.focus();
    });
    emoToneBtn.addEventListener('click', () => {
      emoTones.hidden = !emoTones.hidden;
      emoToneBtn.setAttribute('aria-expanded', String(!emoTones.hidden));
      for (const b of emoTones.children) b.classList.toggle('on', Number(b.dataset.tone) === (settings.emojiTone | 0));
      placeEmoji();
    });
    emoTones.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tone]');
      if (!b) return;
      settings.emojiTone = Number(b.dataset.tone);
      persist();
      emoToneBtn.textContent = EMO_TONES[settings.emojiTone];
      emoTones.hidden = true;
      emoToneBtn.setAttribute('aria-expanded', 'false');
      const at = emo && emo.at;
      const top = emoGrid.scrollTop;
      renderEmoji();
      emoGrid.scrollTop = top;
      if (at) moveEmoji(at);
      placeEmoji();
      emoQ.focus();
    });
    // The Mac’s own picker (Character Viewer), into the compose window.
    const emoSys = shadow.querySelector('.ef-sys');
    if (emoSys)
      emoSys.addEventListener('click', () => {
        closeEmoji(true);
        if (native && native.charPalette) native.charPalette();
      });
    // A click elsewhere in the compose window closes the picker.
    cmpBox.addEventListener('pointerdown', (e) => {
      if (!emoEl.hidden && !e.target.closest('[data-cmd="cmp-emoji"]')) closeEmoji(false);
    });

    // ---------- GIFs, through X Pro’s own GIF search ----------
    // Sweeter’s picker shows what X Pro’s GIF search finds: X Pro’s picker
    // opens out of sight and gets the query; the recorder brings the results
    // (GIPHY’s, through X). A pick is posted by the same search in the
    // composer X Pro opens for the post, with that GIF pressed (xpro.js).
    // Stills show until the pointer is on one, so only one GIF moves.
    let gifSession = null;
    let gifItems = [];
    let gifTimer = 0;
    const placeGifs = () => placePanel(gifEl, gifGrid, 'cmp-gif');
    function renderGifs(items, msg) {
      gifItems = items || [];
      gifGrid.innerHTML = gifItems.length
        ? '<div class="gif-cols">' + gifItems.map((g, i) => '<button type="button" data-i="' + i + '" title="' + h(g.alt) + '" aria-label="' + h(g.alt || 'GIF') + '"><img src="' + h(g.still) + '" alt="" loading="lazy" style="aspect-ratio:' + (g.w || 200) + '/' + (g.h || 200) + '"></button>').join('') + '</div>'
        : '<div class="emo-empty">' + h(msg || 'No GIFs found.') + '</div>';
      gifGrid.scrollTop = 0;
    }
    // One query: X Pro’s picker opens, gets it, and closes again (xpro.js),
    // in its turn (xStep). A newer query, or a closed picker, skips a step
    // still waiting.
    function gifRun(s, q) {
      xStep(async () => {
        if (gifSession !== s || s.query !== q) return;
        const r = await xpro.gifSearchOnce(q);
        // Read by the close step queued after this one.
        if (r.opened) s.opened = true;
        if (gifSession !== s || s.query !== q) return;
        if (r.ok) renderGifs(r.items, q ? 'No GIFs for “' + q + '”.' : 'No trending GIFs right now.');
        else renderGifs(null, r.reason === 'noanswer' ? 'X Pro’s GIF search didn’t answer. Try again, or use Open in X Pro.' : 'X Pro’s GIF search didn’t open. Try Open in X Pro.');
        // X Pro stays hidden and cannot take the focus, but its composer’s
        // editor, opening, moves the page’s selection, and the field’s cursor
        // with it (Mac app, 2026-10-05): the field gets both back, unless
        // the person has moved on within Sweeter.
        if (!gifEl.hidden && (document.activeElement !== host || shadow.activeElement === gifQ || !shadow.activeElement)) caretTo(gifQ);
      });
    }
    function openGifs() {
      if (!compose) return;
      if (compose.files.length) return toast('A GIF from the search goes alone. Remove the photos and videos first.', 'warn');
      closeEmoji(false);
      gifQ.value = '';
      gifEl.hidden = false;
      renderGifs(null, 'Loading GIFs…');
      placeGifs();
      gifQ.focus();
      const s = (gifSession = { opened: false, query: '' });
      gifRun(s, '');
      tracePicker('GIF', gifQ, gifEl, {});
    }
    keepFocus(gifQ, gifEl);
    function closeGifs(focusText) {
      if (gifEl.hidden && !gifSession) return;
      gifEl.hidden = true;
      clearTimeout(gifTimer);
      const s = gifSession;
      gifSession = null;
      // Read when the step runs, after any search still in flight.
      if (s) xStep(() => xpro.gifClose(s.opened));
      if (focusText) cmpText.focus();
    }
    function pickGif(i) {
      const g = gifItems[i];
      if (!g || !compose || !gifSession) return;
      compose.gif = Object.assign({ query: gifSession.query }, g);
      closeGifs(true);
      renderMedia();
      updateCount();
    }
    function gifKey(e) {
      if (e.key === 'Escape') return closeGifs(true), true;
      if (e.key === 'Enter') {
        if (gifItems.length) pickGif(0);
        return true;
      }
      return false;
    }
    gifQ.addEventListener('input', () => {
      clearTimeout(gifTimer);
      gifTimer = setTimeout(() => {
        const s = gifSession;
        if (!s) return;
        s.query = gifQ.value.trim();
        renderGifs(null, 'Searching…');
        gifRun(s, s.query);
      }, 350);
    });
    gifGrid.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) pickGif(Number(b.dataset.i));
    });
    // The pointer’s GIF plays; the others stay still.
    gifGrid.addEventListener('mouseover', (e) => {
      const b = e.target.closest('button[data-i]');
      const g = b && gifItems[Number(b.dataset.i)];
      const img = b && b.querySelector('img');
      if (img && g && img.getAttribute('src') !== g.url) img.setAttribute('src', g.url);
    });
    gifGrid.addEventListener('mouseout', (e) => {
      const b = e.target.closest('button[data-i]');
      if (!b || b.contains(e.relatedTarget)) return;
      const g = gifItems[Number(b.dataset.i)];
      const img = b.querySelector('img');
      if (img && g) img.setAttribute('src', g.still);
    });
    cmpBox.addEventListener('pointerdown', (e) => {
      if (!gifEl.hidden && !e.target.closest('[data-cmd="cmp-gif"]')) closeGifs(false);
    });

    // A word for when Sweeter shows again: while X Pro has the screen,
    // Sweeter and its toasts are hidden.
    let afterPassthrough = null;
    function endPassthrough() {
      passthrough = false;
      xpro.composeEnd();
      applySettings();
      if (settings.visible) app.focus({ preventScroll: true });
      if (afterPassthrough) {
        toast(afterPassthrough, 'warn');
        afterPassthrough = null;
      }
    }

    function selectedPost() {
      const c = focusCol();
      const cell = c && rootOf(c).querySelector('.cell.sel[data-id]');
      return cell && !savedCell(cell) ? { id: cell.dataset.id, key: c.vid, cell, c } : null;
    }

    function showRepostMenu(anchor, id, key) {
      const p = findPost(id);
      if (!p) return;
      pop.innerHTML =
        '<button type="button" role="menuitem" data-cmd="pop-repost">' + icon('repost') + (p.state.reposted ? 'Undo repost' : 'Repost') + '</button>' +
        '<button type="button" role="menuitem" data-cmd="pop-quote">' + icon('quote') + 'Quote</button>';
      pop.dataset.id = id;
      pop.dataset.key = key;
      pop.dataset.kind = 'repost';
      placePop(anchor);
    }

    // `pop.__undo`: what a menu left open in X Pro, if nothing is chosen.
    function closePop() {
      pop.hidden = true;
      undoPop();
    }
    function undoPop() {
      const undo = pop.__undo;
      pop.__undo = null;
      if (undo) undo();
    }

    // ---------- media ----------

    function playVideo(m) {
      if (m.dataset.auto) {
        const v = m.querySelector('video');
        if (!v) return;
        if (m.dataset.auto === 'gif') {
          if (v.paused) v.play().catch(() => {});
          else v.pause();
        } else {
          // First click on an autoplaying video: sound and controls.
          v.muted = false;
          v.controls = true;
          v.play().catch(() => {});
          m.removeAttribute('data-auto');
          if (io) io.unobserve(v);
          if (pauseOffIO && !v.dataset.poff) {
            v.dataset.poff = '1';
            pauseOffIO.observe(v);
          }
        }
        return;
      }
      const url = m.dataset.video;
      if (!url || url === '#') {
        const cell = m.closest('[data-url]');
        return cell && openUrl(cell.dataset.url);
      }
      const v = document.createElement('video');
      v.src = url;
      v.playsInline = true;
      v.autoplay = true;
      if (m.dataset.gif) {
        v.loop = true;
        v.muted = true;
      } else v.controls = true;
      m.textContent = '';
      m.appendChild(v);
      m.removeAttribute('data-video');
      if (pauseOffIO) {
        v.dataset.poff = '1';
        pauseOffIO.observe(v);
      }
    }

    // ---------- Picture in Picture ----------
    // The Mac’s floating video window, above every app. WebKit starts it
    // only within a few seconds of a click or a key press, and only for a
    // video loaded far enough to know its size. A post’s video plays from a
    // holder outside the columns, so a redraw of the post can’t end it, and
    // the viewer’s video moves there when it starts, so the viewer can
    // close. The window’s close button pauses the video and ends it; its
    // return button shows it in the viewer again, playing or paused.
    let pip = null; // { v, post, index, closing }: the video in the window now
    let pipStarting = false;
    function pipHold(doc) {
      const root = doc === document ? shadow : doc.body;
      let el = root.querySelector('.pip-hold');
      if (!el) {
        el = doc.createElement('div');
        el.className = 'pip-hold';
        el.setAttribute('aria-hidden', 'true');
        el.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none';
        root.appendChild(el);
      }
      return el;
    }
    // WebKit says once a video has loaded; before that, only whether the
    // page may ask at all (the Mac app turns PiP on in ViewController).
    function pipAble(v) {
      if (!v || typeof v.requestPictureInPicture !== 'function' || v.ownerDocument.pictureInPictureEnabled === false) return false;
      return v.readyState < 1 || typeof v.webkitSupportsPresentationMode !== 'function' || v.webkitSupportsPresentationMode('picture-in-picture');
    }
    // The post’s first video, else its quoted post’s: [post, index].
    function videoAt(p) {
      for (const q of [p, p && p.quote]) {
        const i = q && !q.unavailable ? (q.media || []).findIndex((m) => m.type === 'video' && safeUrl(m.videoUrl || '') !== '#') : -1;
        if (i >= 0) return [q, i];
      }
      return null;
    }
    // A post’s video, from p on the post or its menu. cell: the post on
    // screen, whose own player (if it has started) sets where PiP starts.
    async function pipPost(p, i, cell) {
      const m = p && (p.media || [])[i];
      const url = m && m.type === 'video' ? safeUrl(m.videoUrl || '') : '#';
      if (url === '#') return toast('This post has no video.', 'info');
      if (pipStarting) return;
      // p again closes the window, as its close button does (paused, so
      // the viewer doesn't open with it).
      if (pip && pip.post.id === p.id && pip.index === i) {
        pip.closing = true;
        pip.v.pause();
        pip.v.ownerDocument.exitPictureInPicture().catch(() => {});
        return;
      }
      const doc = cell ? cell.ownerDocument : document;
      const own = cell && cell.dataset.id === p.id ? cell.querySelector('.media .m[data-i="' + i + '"] video') : null;
      const v = doc.createElement('video');
      v.playsInline = true;
      v.preload = 'auto';
      v.poster = sized(m.url, 'small');
      v.src = url;
      if (own && own.currentTime) v.currentTime = own.currentTime;
      pipHold(doc).appendChild(v);
      // Started in the key press itself, when WebKit lets a video play
      // with its sound.
      const played = v.play();
      if (played && played.catch) played.catch(() => {});
      pipStarting = true;
      try {
        if (v.readyState < 1) {
          await new Promise((ok, no) => {
            v.addEventListener('loadedmetadata', ok, { once: true });
            v.addEventListener('error', no, { once: true });
            setTimeout(no, 4000);
          });
        }
        await v.requestPictureInPicture();
      } catch (e) {
        pipDrop(v);
        toast('Picture in Picture didn’t start. Open the video and try its Picture in Picture button.', 'info');
        return;
      } finally {
        pipStarting = false;
      }
      if (own) own.pause();
      watchPip(v, p, i);
    }
    function watchPip(v, post, index) {
      const me = { v, post, index, closing: false };
      pip = me;
      v.removeAttribute('data-obs');
      if (io) io.unobserve(v);
      // WebKit’s close button pauses the video just before the window goes
      // (its return button doesn’t), so a pause in the last moment is a
      // close. One paused earlier, from the window’s own play button or at
      // the end, comes back to the viewer like a playing one.
      let pausedAt = 0;
      const paused = () => (pausedAt = Date.now());
      const left = () => {
        v.removeEventListener('leavepictureinpicture', left);
        // A moment later: the close button’s pause has arrived by then, and
        // so has another video that took the window.
        setTimeout(() => {
          v.removeEventListener('pause', paused);
          if (pip === me) pip = null;
          if (!v.closest('.pip-hold')) return;
          const closed = me.closing || (v.paused && Date.now() - pausedAt < 1500);
          if (!closed && !pip && !pipStarting && v.ownerDocument === document) pipBack(v, post, index);
          else pipDrop(v);
        }, 300);
      };
      v.addEventListener('pause', paused);
      v.addEventListener('leavepictureinpicture', left);
    }
    // The return button: the viewer opens on the post with this video, as
    // it was in the window.
    function pipBack(v, post, index) {
      openLightbox(post, index);
      const fresh = lb && lb.items[lb.i] === post.media[index] ? lbMedia.querySelector('video') : null;
      if (!fresh) return pipDrop(v);
      fresh.removeAttribute('src');
      fresh.load();
      fresh.replaceWith(v);
      v.controls = true;
      lbWatch(v);
    }
    function pipDrop(v) {
      v.pause();
      v.removeAttribute('src');
      v.load();
      v.remove();
    }
    // The viewer’s video: its button, p, or its own controls’ PiP button.
    function lbWatch(v) {
      const btn = shadow.querySelector('.lb-pip');
      const m = lb && lb.items[lb.i];
      btn.hidden = !m || m.type !== 'video' || !pipAble(v);
      if (!btn.hidden && v.readyState < 1) {
        v.addEventListener('loadedmetadata', () => {
          if (lbMedia.contains(v)) btn.hidden = !pipAble(v);
        }, { once: true });
      }
      if (v.__pipWatched) return;
      v.__pipWatched = true;
      v.addEventListener('enterpictureinpicture', () => {
        if (!lb || !lbMedia.contains(v)) return;
        const post = lb.post;
        const index = (post.media || []).indexOf(lb.items[lb.i]);
        // Moved in one step, so it plays on; then the viewer can close.
        pipHold(document).appendChild(v);
        closeLightbox();
        watchPip(v, post, index);
      });
    }
    function lbPip() {
      const v = lb && lbMedia.querySelector('video');
      if (!v || lb.items[lb.i].type !== 'video') return;
      if (!pipAble(v)) return toast('Picture in Picture isn’t available here.', 'info');
      v.requestPictureInPicture().catch(() => toast('Picture in Picture didn’t start. Try its button in the video’s controls.', 'info'));
    }

    // ---------- clicks ----------

    function run(cmd, el) {
      const col = el.closest('.col');
      const c = col ? cols.get(col.dataset.vid) : null;
      switch (cmd) {
        case 'settings':
          openPrefs();
          break;
        case 'compose':
          openCompose('new');
          break;
        case 'pop-repost':
          closePop();
          doRepost(pop.dataset.id, pop.dataset.key);
          break;
        case 'pop-quote':
          openCompose('quote', pop.dataset.id, pop.dataset.key);
          break;
        case 'lb-close':
          closeLightbox();
          break;
        case 'lb-pip':
          lbPip();
          break;
        case 'cmp-split':
          splitPost();
          break;
        case 'as-use': {
          const q = addBody.querySelector('#add-q');
          if (!q) break;
          q.value = el.dataset.v;
          searchToForm();
          paintSaveSearch();
          q.focus();
          q.setSelectionRange(q.value.length, q.value.length);
          break;
        }
        case 'as-save': {
          const q = addBody.querySelector('#add-q');
          const v = q ? q.value.trim() : '';
          if (!v) break;
          toggleSavedSearch(v);
          redrawSearchStep();
          break;
        }
        case 'as-unsave':
          toggleSavedSearch(el.dataset.v);
          redrawSearchStep();
          break;
        case 'as-clear':
          settings.searchRecent = [];
          persist();
          redrawSearchStep();
          break;
        // “Show replies”: the last reply shown, opened, has the rest.
        case 'thread-more': {
          const last = findPost(el.dataset.id);
          if (c && last) openDetail(c, last);
          break;
        }
        case 'sort-replies':
          showSortMenu(c, el);
          break;
        case 'more-replies':
          if (c && c.detail) moreReplies(c);
          break;
        case 'shield-toggle':
          if (!c || !c.detail) break;
          c.detail.showFolded = !c.detail.showFolded;
          renderDetail(c, false);
          break;
        case 'lb-prev':
          stepLightbox(-1);
          break;
        case 'lb-next':
          stepLightbox(1);
          break;
        case 'back':
          goBack(c);
          break;
        case 'list-tab':
          listTab(c, Number(el.dataset.i));
          break;
        case 'activity': {
          const cell = el.closest('.cell[data-id]');
          const p = cell && findPost(cell.dataset.id);
          if (p && c) openActivity(c, p, el.dataset.v);
          else if (p) openUrl(p.url + '/' + el.dataset.v);
          break;
        }
        case 'prof-people':
          openPeople(el.dataset.v);
          break;
        case 'prof-people-back':
          closePeople();
          break;
        case 'card-follow':
          cardFollow();
          break;
        case 'cmp-cancel':
          askClose();
          break;
        case 'cmp-save-keep': {
          // Cancel, or a new question, takes a waiting Save back.
          if (photoWork) {
            const mine = (saveWaits = {});
            return afterPhoto(false, () => saveWaits === mine && run(cmd, el));
          }
          const k = compose && draftKey(compose);
          closeCompose(true);
          saveToX(k);
          break;
        }
        case 'cmp-save-delete':
          closeCompose(false);
          break;
        case 'cmp-save-cancel':
          closeSave();
          break;
        case 'cmp-drafts':
          toggleDraftList();
          break;
        case 'cmp-draft-open':
          openDraft(el.dataset.key || '');
          break;
        case 'cmp-draft-del':
          deleteDraft(el.dataset.key || '');
          break;
        case 'cmp-post':
          submitCompose();
          break;
        case 'cmp-alt-post':
          answerAltText('post');
          break;
        case 'cmp-alt-add':
          answerAltText('add');
          break;
        case 'cmp-alt-back':
          answerAltText('back');
          break;
        case 'cmp-schedule':
          setWhen();
          break;
        case 'cmp-when-clear':
          clearWhen();
          break;
        case 'cmp-xpro':
        case 'cmp-location':
        case 'cmp-grok': {
          if (photoWork) return afterPhoto(true, () => run(cmd, el));
          const c = compose;
          if (c) stashPost();
          // The thread's filled posts (or the one post, even empty), each
          // with what X Pro's composer takes.
          const filled = c ? c.thread.filter(postFilled) : [];
          const posts = filled.length ? filled : c ? [c.thread[c.at]] : [];
          const styled = (p) => (p.styles && (p.styles.bold.length || p.styles.italic.length) ? p.styles : null);
          const usable = (p) => (p.poll && Sweeter.text.pollChoices(p.poll).length >= 2 ? p.poll : null);
          const tool = cmd === 'cmp-xpro' ? null : cmd.slice(4);
          // A Grok image is media, which a poll excludes (it goes on the
          // last post, where X Pro's tools open).
          const last = posts[posts.length - 1];
          if (tool === 'grok' && last && last.poll) {
            toast('A post can have a poll or media, not both.', 'warn');
            break;
          }
          if (c && c.when && c.community) {
            toast(NO_BOTH, 'warn');
            break;
          }
          const p0 = posts[0] || emptyPost();
          const text = p0.text;
          const styles = styled(p0);
          const files = p0.files.slice();
          const gif = p0.gif;
          const poll = usable(p0);
          const more = posts.slice(1).map((p) => ({ text: p.text, files: p.files.slice(), gif: p.gif, poll: usable(p), styles: styled(p), marks: postMarks(p, c) }));
          const extra = c ? { marks: postMarks(p0, c), leaveOut: c.leaveOut, community: c.community } : null;
          closeGifs(false);
          if (c) {
            drafts.delete(draftKey(c));
            storeDrafts();
          }
          compose = null;
          queueCard();
          cmpBack.hidden = true;
          releaseComposeWindow();
          const reply = cmpReply.value;
          const when = c ? c.when : null;
          const go = () => c && handoff(c.kind, c.id, c.key, text, files, tool, gif, styles, poll, more, reply, when, extra);
          // An open image description reminder goes back to X Pro's
          // composer first, so the hand-off starts from a clean one.
          if (altAsk) answerAltText('back').then(go);
          else go();
          break;
        }
        case 'cmp-photo':
          cmpFile.click();
          break;
        case 'cmp-emoji':
          if (emoEl.hidden) openEmoji();
          else closeEmoji(true);
          break;
        case 'cmp-bold':
          applyStyle('bold');
          break;
        case 'cmp-italic':
          applyStyle('italic');
          break;
        case 'cmp-ungif':
          if (compose) {
            compose.gif = null;
            renderMedia();
            updateCount();
          }
          break;
        case 'cmp-poll':
          addPoll();
          break;
        case 'cmp-thread-add':
          addThreadPost();
          break;
        case 'cmp-thread-go':
          if (compose && Number(el.dataset.i) !== compose.at) {
            stashPost();
            loadPost(Number(el.dataset.i));
          }
          break;
        case 'cmp-thread-rm':
          removeThreadPost(Number(el.dataset.i));
          break;
        case 'cmp-poll-add':
          if (compose && compose.poll && compose.poll.choices.length < 4) {
            compose.poll.choices.push('');
            renderPoll();
            cmpPoll.querySelectorAll('.pl-c')[compose.poll.choices.length - 1].focus();
            draftSoon();
          }
          break;
        case 'cmp-poll-remove':
          if (compose && compose.poll) {
            compose.poll = null;
            renderPoll();
            draftSoon();
            cmpText.focus();
          }
          break;
        case 'cmp-gif':
          if (compose && compose.kind === 'edit') break;
          if (gifEl.hidden && compose && compose.poll) toast('A post can have a poll or media, not both.', 'warn');
          else if (gifEl.hidden) openGifs();
          else closeGifs(true);
          break;
        case 'cmp-desc':
          if (compose) openDesc(Number(el.dataset.i));
          break;
        case 'cmp-desc-done':
          closeDesc(true);
          break;
        case 'cmp-fit':
          fitPhoto(Number(el.dataset.i));
          break;
        case 'cmp-fit-all':
          fitAllPhotos();
          break;
        case 'cmp-slice':
          splitPhoto(Number(el.dataset.i));
          break;
        case 'cmp-unmake':
          unmakePhoto(Number(el.dataset.i));
          break;
        case 'cmp-unfile':
          if (compose) {
            const [f] = compose.files.splice(Number(el.dataset.i), 1);
            if (f && f === descFile) closeDesc(false);
            dropFiles([f]);
            renderMedia();
            updateCount();
          }
          break;
        case 'xpro':
          toggle(false);
          toast('X Pro. Press ⌥X to come back.', 'info');
          break;
        case 'markread':
          markAllRead(c);
          break;
        case 'sched-open':
          openScheduled(el.dataset.id);
          break;
        case 'sched-del':
          askDeleteScheduled(el.dataset.id);
          break;
        case 'xpage':
          xPage('https://x.com' + el.dataset.path);
          break;
        case 'jump':
          jumpToMarker(c);
          break;
        case 'col': {
          // A hidden column’s tab shows it again.
          const vid = el.dataset.vid;
          if (modeOf(vid) === 'hidden') setMode(vid, null);
          setFocus(vid);
          const cc = cols.get(vid);
          if (cc) cc.el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
          break;
        }
        case 'reload':
          location.reload();
          break;
        case 'edit-mutes':
          openPrefsTab('mutes');
          break;
        case 'skip': {
          const first = shown().length && cols.get(shown()[0].vid);
          const cell = first && cellsOf(first)[0];
          if (cell) selectCell(cell, true);
          app.focus({ preventScroll: true });
          break;
        }
        case 'banner-close':
          el.closest('.banner').remove();
          break;
        case 'peek-end':
          endPeek();
          break;
        case 'filter':
          showFilterMenu(c, el);
          break;
        case 'flt-toggle':
          closePop();
          toggleFilter(cols.get(pop.dataset.vid), el.dataset.fid);
          break;
        case 'flt-clear': {
          const cc = el.closest('.pop') ? cols.get(pop.dataset.vid) : c;
          closePop();
          setFilters(cc, []);
          break;
        }
        case 'flt-prefs':
          closePop();
          openPrefsTab('filters');
          break;
        case 'find-close':
          closeFind(c);
          break;
        case 'prof-close':
          closeProfile();
          break;
        case 'rd-close':
          closeReader();
          break;
        case 'rd-copy':
          copyText(el.closest('.rd-code').querySelector('code').textContent, 'Code copied');
          break;
        case 'rd-smaller':
          readerSize(-1);
          break;
        case 'rd-bigger':
          readerSize(1);
          break;
        case 'rd-font':
          readerFont(el.dataset.font);
          break;
        case 'rd-open':
          if (rd) openUrl(rd.post.url);
          break;
        case 'prof-follow':
          profFollow(true);
          break;
        case 'prof-ask':
          profAsk(el.dataset.v);
          break;
        case 'prof-cancel':
          if (prof) {
            prof.confirm = null;
            renderProfile();
          }
          break;
        case 'prof-do':
          profConfirmed();
          break;
        case 'prof-more':
          showProfileMenu(el);
          break;
        case 'prof-menu':
        case 'pop-run': {
          const fn = pop.__run;
          pop.__undo = null;
          closePop();
          if (fn) fn(el.dataset.v);
          break;
        }
        case 'colmenu':
          showColumnMenu(c, el);
          break;
        case 'toast-act': {
          const act = toastAct;
          toastEl.hidden = true;
          toastAct = null;
          if (act) act.run();
          break;
        }
        case 'utoast-yes':
          utoastYes();
          break;
        case 'utoast-no':
          utoastNo();
          break;
        case 'add-close':
          closeAddSheet();
          break;
        case 'add-open':
          openAddSheet();
          break;
        case 'xpro-setup':
          setUpInXPro();
          break;
        case 'account':
          if (el.dataset.id != null) native.accounts('show', el.dataset.id);
          break;
        case 'deckmenu':
          showDeckMenu(el);
          break;
        case 'ask-no':
          closeAsk();
          break;
        case 'ask-x': {
          const fn = askExtra;
          closeAsk();
          if (fn) fn();
          break;
        }
        case 'lay-save':
          saveLayout();
          break;
        case 'lay-restore':
          restoreLayout(el.dataset.v);
          break;
        case 'lay-del':
          deleteLayout(el.dataset.v);
          break;
        case 'lay-export':
          exportLayout();
          break;
        case 'lay-import':
          importLayout();
          break;
        case 'ov-close':
          closeOverview();
          break;
        case 'report':
          openReport();
          break;
        case 'tk-open':
        case 'tk-scan':
          closePop();
          openUrl(el.dataset.v);
          break;
        case 'tk-copy':
          closePop();
          copyText(el.dataset.v, 'Address copied');
          break;
        // The address itself: a click copies it, and the card stays. (Not a
        // <button>, so the card's first focus and arrow keys stay on its
        // actions.)
        case 'tk-copy-a':
          copyText(el.dataset.v, 'Address copied');
          el.classList.add('copied');
          setTimeout(() => el.classList.remove('copied'), 900);
          break;
        case 'me':
          paintMe();
          if (viewer && viewer.handle) openProfile(viewer.handle);
          else toast('X Pro hasn’t shown which account is signed in yet.', 'info');
          break;
        case 'nt-no':
          closeNotify();
          break;
        case 'wc-close':
          closeWelcome(false);
          break;
        case 'wc-prev':
          stepWelcome(-1);
          break;
        case 'wc-next':
          stepWelcome(1);
          break;
        case 'wc-follow':
          followDeveloper();
          break;
        case 'tip-close':
          closeTip();
          break;
        case 'star-close':
          closeStar();
          break;
        case 'star-go':
          closeStar();
          openUrl(T.STAR.url);
          break;
        case 'tip-next':
          showTip(false);
          break;
        case 'tip-act':
          if (tipNow && tipNow.act) tipAction(tipNow.act[1]);
          break;
        case 'tip-show':
          showTip(false);
          break;
        case 'update-show':
        case 'check-updates':
          checkUpdates(true);
          break;
        case 'nt-go':
          closeNotify();
          ntWaiting = true;
          if (native && native.notifySettings) native.notifySettings();
          break;
        case 'ip-cancel':
          closePicker(false);
          break;
        case 'ip-done':
          closePicker(true);
          break;
        case 'ip-reset':
          if (ipState) {
            setOwn('colIcons', ipState.vid, '');
            setOwn('colTints', ipState.vid, '');
            paintPicker();
          }
          break;
        case 'ov-deck':
          overviewGo(el.dataset.v, null);
          break;
        case 'ov-col':
          overviewGo(el.dataset.v, el.dataset.c);
          break;
        case 'ov-move':
        case 'ov-pin':
        case 'ov-edit':
        case 'ov-del': {
          const d = decksNow().all.find((x) => x.id === el.dataset.v);
          if (!d) break;
          if (cmd === 'ov-edit') {
            closeOverview();
            askDeck(d);
          } else if (cmd === 'ov-del') askDeleteDeck(d);
          else if (cmd === 'ov-pin') runDeckOp(() => xpro.manageDeck(d.id, d.pinned ? 'unpin' : 'pin'), d.pinned ? 'Deck unpinned' : 'Deck pinned');
          else runDeckOp(() => xpro.manageDeck(d.id, 'move', +el.dataset.d), 'Deck moved');
          break;
        }
        case 'readThread':
          openThreadReader(c);
          break;
        case 'asColumn':
          conversationToColumn(c);
          break;
        case 'prof-addcol':
          addProfileColumn();
          break;
        case 'uncleared':
          clearCol(c, false);
          break;
        case 'add-back':
          if (addState && addState.pickerId) xpro.removePicker(addState.pickerId);
          addState = { step: 'menu' };
          renderAdd();
          break;
        case 'add-pick':
          addPick(el.dataset.v);
          break;
        case 'add-newlist': {
          // X Pro's own Create List (closing the sheet removes the list
          // chooser's placeholder column first).
          closeAddSheet();
          xproHandoff(() => ({ ok: xpro.openListCreate() }), () => xpro.dialogOpen() || /^\/i\/lists\/(create|\d+\/members)/.test(location.pathname));
          break;
        }
        case 'add-list': {
          const pid = addState && addState.pickerId;
          if (!pid) break;
          addState.pickerId = null;
          const name = el.dataset.v;
          doAdd(() => xpro.chooseList(pid, name), () => xpro.removePicker(pid));
          break;
        }
        case 'prof-tab':
          setProfileTab(el.dataset.tab);
          break;
        case 'prof-page':
          xPage('https://x.com/' + el.dataset.v);
          break;
        case 'prof-bell':
          toggleBell();
          break;
        case 'prof-message':
          messagePerson();
          break;
        case 'prof-bio':
          translateBio();
          break;
        case 'prof-about':
          showAbout();
          break;
        case 'prof-web':
          if (prof) xPage('https://x.com/' + prof.handle);
          break;
        default:
          break;
      }
    }

    // On a saved post: what needs nothing from X Pro (its links, its text,
    // selecting it).
    function savedClick(t, e) {
      const act = t.closest('[data-act]');
      if (act) return ['alt', 'copy', 'more-text', 'open'].includes(act.dataset.act);
      const a = t.closest('a[href]');
      if (a) return e.metaKey || e.ctrlKey || e.shiftKey || !a.matches(WHO + ', .tx a.h, a[data-spell], a.card.article');
      return !t.closest('[data-cmd], .media:not(.sensitive), .quote, .snip, .vt, .cell[data-person]');
    }
    app.addEventListener('scroll', onRowScroll, { capture: true, passive: true });
    app.addEventListener('click', (e) => {
      const t = e.target;
      const nav = t.closest('.mnav');
      if (nav) return stepRow(nav);
      // The click that ends a sidebar icon's drag is not a click on it.
      if (Date.now() - colDragEnd < 400 && t.closest('.tab')) return;
      if (savedCell(t) && !savedClick(t, e)) {
        e.preventDefault();
        return notYet();
      }
      const cmd = t.closest('[data-cmd]');
      if (cmd) {
        const go = () => run(cmd.dataset.cmd, cmd);
        if (cmd.dataset.cmd === 'col') slideTo(e, tabsEl, '.tab.on', go);
        else if (cmd.dataset.cmd === 'prof-tab') slideTo(e, cmd.parentNode, '.pf-tab[aria-selected="true"]', go);
        else go();
        return;
      }
      // A second click on the address or ticker that opened the token card
      // closes it (and opens nothing).
      // A modified click still goes on to open DexScreener.
      const again = !pop.hidden && !!pop.querySelector('.tok') && !!tokenAnchor && tokenAnchor.contains(t) && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
      if (!pop.hidden && !t.closest('.pop')) closePop();
      if (again) {
        e.preventDefault();
        return;
      }
      if (t.closest('.lb')) {
        if (t.classList && t.classList.contains('lb-img')) {
          if (lb && lb.dragged) lb.dragged = false;
          else lbToggle(e);
        } else if (!t.closest('.lb-top') && !t.closest('video') && !t.closest('a')) closeLightbox();
        return;
      }
      if (t.closest('.add-back')) {
        if (!t.closest('.addsheet')) closeAddSheet();
        return;
      }
      if (t.closest('.ask-back')) {
        if (!t.closest('.ask')) closeAsk();
        return;
      }
      if (t.closest('.ov-back')) {
        if (!t.closest('.ov')) closeOverview();
        return;
      }
      if (t.closest('.nt-back')) {
        if (!t.closest('.nt')) closeNotify();
        return;
      }
      if (t.closest('.ip-back')) {
        if (!t.closest('.ip')) closePicker(false);
        else pickInPicker(t.closest('.ipi, .ipsw'));
        return;
      }
      if (t.closest('.rd-back') && !t.closest('.rd')) {
        closeReader();
        return;
      }
      // Before the rules below: a post an article embeds opens x.com.
      const swap = t.closest('[data-act="tr"]');
      if (swap) return switchWords(swap);
      const ask = t.closest('[data-act="tr-ask"]');
      if (ask) return askTranslation(ask.closest('.cell[data-id]').dataset.id);
      // A photo in an article: the lightbox, through the article’s media.
      const rdm = t.closest('.rd-page [data-rd-m]');
      if (rdm && rd) return openLightbox({ ...rd.post, media: R.articleMediaList(rd.post.article) }, Number(rdm.dataset.rdM) || 0);
      // A post the article embeds: on x.com (the reader has no column for it).
      const rdq = t.closest('.rd-post .quote[data-url]');
      if (rdq && !t.closest('a[href]')) return openUrl(rdq.dataset.url);
      if (t.closest('.prof-back') && !t.closest('.prof')) {
        closeProfile();
        return;
      }
      if (t.closest('.wc-back') || t.closest('.tip')) return;
      if (t.closest('.cmp-back') && !t.closest('.cmp') && !t.closest('.emo') && !t.closest('.gifp')) {
        // The first click outside closes a picker, the next the window.
        if (!gifEl.hidden) closeGifs(true);
        else if (!emoEl.hidden) closeEmoji(true);
        else if (!cmpDl.hidden) closeDraftList();
        else askClose();
        return;
      }
      if (t.closest('.pop') || t.closest('.cmp') || t.closest('.emo') || t.closest('.gifp') || t.closest('.find')) return;
      // The click that ends a column drag is not a click.
      if (Date.now() - colDragEnd < 400 && t.closest('.col > .ch')) return;
      // A collapsed column opens again on a click anywhere on it.
      const strip = t.closest('.col.collapsed');
      if (strip) {
        setMode(strip.dataset.vid, null);
        return;
      }
      // A header click: first to your last unread post (where you stopped),
      // then, on the next click, to the top.
      const head = t.closest('.ch');
      if (head && !t.closest('.ren')) {
        const hc = cols.get(head.parentElement.dataset.vid);
        setFocus(hc.vid);
        if (!hc.atMarker && unreadCount(hc) > 0 && hc.marker && hc.marker.isConnected) {
          hc.atMarker = true;
          hc.pinned = false;
          jumpToMarker(hc);
        } else {
          hc.atMarker = false;
          pinTop(hc);
        }
        return;
      }
      // A person row, outside its links: their profile sheet too.
      const pr = t.closest('.cell[data-person]');
      if (pr && !t.closest('a') && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        const pcol = pr.closest('.col');
        selectCell(pr, false);
        return openProfile(pr.dataset.person, { key: pcol ? pcol.dataset.key : null });
      }
      // A person (avatar, name, handle, @mention, a notification’s faces)
      // opens their profile sheet; ⌘-click still opens x.com.
      const who = t.closest('a.avl, a.nm, a.hd, .tx a.m, .rd-body a.m, .minis a, a.who, .rtop a');
      if (who && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        const handle = who.dataset.user || handleOf(who.getAttribute('href'));
        // Someone only an article names: X Pro has no link to open them by,
        // and Sweeter nothing to show, so theirs is a link to x.com.
        if (handle && who.closest('.rd-body') && !personOf(handle) && !xpro.linksTo(handle)) return;
        if (handle) {
          e.preventDefault();
          const pc = who.closest('.cell[data-id]');
          const pcol = who.closest('.col');
          if (pc) selectCell(pc, false);
          if (who.closest('.mnote')) return openTagged(handle);
          openProfile(handle, { postId: pc ? pc.dataset.id : null, key: pcol ? pcol.dataset.key : null });
          return;
        }
      }
      // A contract address: the token card (⌘-click opens DexScreener).
      const ca = t.closest('a.ca, .tkc');
      if (ca && settings.tokenLookup && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        return openToken(ca);
      }
      if (ca && ca.classList.contains('tkc')) return openUrl('https://dexscreener.com/search?q=' + encodeURIComponent(ca.dataset.ca));
      // An X Article opens in the reader (⌘-click: x.com).
      const artCard = t.closest('a.card.article');
      if (artCard && settings.articleReader && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        const ac = artCard.closest('.cell[data-id]');
        const ap = ac && findPost(ac.dataset.id);
        if (ap && ap.article) {
          e.preventDefault();
          const acol = ac.closest('.col');
          if (!ac.closest('.rd')) selectCell(ac, false);
          openReader(ap, acol ? acol.dataset.vid : null);
          return;
        }
      }
      // A live video on X, in the Mac app: x.com's player in a window of
      // its own (⌘-click: x.com in the browser).
      const bcard = t.closest('a.card[data-bkey]');
      if (bcard && native && native.act && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        return playBroadcast(bcard);
      }
      // A Space, a List or a Community: x.com's page, in a window of the Mac
      // app (⌘-click: the browser).
      const xlink = t.closest('a.card.space, a[data-xpage]');
      if (xlink && native && native.act && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        return xPage(xlink.href);
      }
      // Another spelling of a search: its results, over the column.
      const spell = t.closest('a[data-spell]');
      const spcol = spell && spell.closest('.col') && cols.get(spell.closest('.col').dataset.vid);
      if (spcol && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        return openSpelling(spcol, spell.dataset.spell, !!spell.closest('[data-exact]'));
      }
      // A hashtag or cashtag in a column's post: its posts, over the column
      // (⌘-click: x.com).
      const tag = t.closest('.tx a.h');
      if (tag && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        const tcell = tag.closest('.col .cell[data-id]');
        const tcol = tcell && cols.get(tcell.closest('.col').dataset.vid);
        const said = (tag.textContent || '').trim().replace(/^＃/, '#');
        if (tcol && /^[#$][^\s]+$/.test(said)) {
          e.preventDefault();
          selectCell(tcell, false);
          return openTag(tcol, said, tcell.dataset.id);
        }
        const sheet = tag.closest('.prof');
        const scell = tag.closest('.cell[data-id]');
        if (sheet && /^[#$][^\s]+$/.test(said) && tagFromProfile(said, scell && scell.dataset.id)) return e.preventDefault();
      }
      if (t.closest('a[href]')) return; // links open in a new tab by themselves
      const prof = t.closest('[data-profile]');
      if (prof) return openUrl('https://x.com/' + encodeURIComponent(prof.dataset.profile));
      // An image's description, open over it: a click closes it.
      const said = t.closest('.altx');
      if (said) return said.remove();
      const act = t.closest('[data-act]');
      if (act && act.dataset.act === 'alt') return showAlt(act);
      if (act) {
        const cell = act.closest('.cell[data-id]');
        if (!cell) return;
        const colEl = cell.closest('.col');
        const inReader = cell.classList.contains('rd-cell');
        const key = colEl ? colEl.dataset.vid : inReader ? cell.dataset.vid || null : null;
        if (!inReader) selectCell(cell, false);
        // The reader’s bar acts after an article load in progress: both
        // open and close levels of an X Pro stack.
        const runAct = () => {
          switch (act.dataset.act) {
            case 'like':
              doLike(cell.dataset.id, key);
              break;
            case 'bookmark':
              doBookmark(cell.dataset.id, key);
              break;
            case 'repost':
              showRepostMenu(act, cell.dataset.id, key);
              break;
            case 'reply':
              openCompose('reply', cell.dataset.id, key);
              break;
            case 'copy':
              copyText(cell.dataset.url, 'Link copied');
              break;
            case 'xmenu':
              showPostXMenu(cell.dataset.id, key, act);
              break;
            case 'vote':
              doVote(cell.dataset.id, key, Number(act.dataset.i));
              break;
            case 'more-text': {
              const id = cell.dataset.id;
              const open = !expanded.has(id);
              if (open) expanded.add(id);
              else expanded.delete(id);
              const tx = act.previousElementSibling;
              if (tx) tx.classList.toggle('open', open);
              if (!open) fitFolds(cell, true); // the width may have changed while it was open
              act.textContent = open ? 'Show less' : 'Show more';
              break;
            }
            default:
              openUrl(cell.dataset.url);
          }
        };
        const name = act.dataset.act;
        if (inReader && name !== 'copy' && name !== 'open') {
          // Once that load is done, and only while this reader is open (or
          // comes back from a profile); a redrawn bar acts through its
          // current button.
          const tok = rd && rd.token;
          const slot = tok + ':' + name; // per reader: a closed one blocks nothing
          if (rdQueued.has(slot)) return;
          rdQueued.add(slot);
          readerIdle(tok).then(() => {
            rdQueued.delete(slot);
            if (!rd || rd.token !== tok) return;
            if (act.isConnected) return runAct();
            const fresh = rdFoot.querySelector('[data-act="' + name + '"]');
            if (fresh) fresh.click();
          });
        } else runAct();
        return;
      }
      const mediaBox = t.closest('.media');
      if (mediaBox && mediaBox.classList.contains('sensitive')) {
        mediaBox.classList.remove('sensitive');
        return;
      }
      const hostCell = t.closest('.cell[data-id]');
      const hostPost = hostCell ? findPost(hostCell.dataset.id) : null;
      const colEl = t.closest('.col');
      const hostCol = colEl ? cols.get(colEl.dataset.vid) : null;
      // A time in the text: its post's video from there.
      const vt = t.closest('.vt');
      if (vt && hostPost) {
        const vp = vt.closest('.quote') && hostPost.quote ? hostPost.quote : hostPost;
        return openLightbox(vp, (vp.media || []).findIndex((m) => m.type === 'video'), Number(vt.dataset.vt));
      }
      const cover = t.closest('.quote .qm.cover');
      if (cover) {
        cover.classList.remove('cover');
        cover.removeAttribute('title');
        return;
      }
      // An Article's cover (a quote with no media) opens the quote, below.
      if (t.closest('.quote .qm') && hostPost && hostPost.quote && hostPost.quote.media && hostPost.quote.media.length) return openLightbox(hostPost.quote, 0);
      const ph = t.closest('[data-photo]');
      if (ph) return hostPost ? openLightbox(hostPost, Number(ph.dataset.i) || 0) : openUrl(ph.dataset.photo);
      const vd = t.closest('[data-video]');
      if (vd && hostPost && vd.dataset.i != null) return openLightbox(hostPost, Number(vd.dataset.i) || 0);
      if (vd) return playVideo(vd);
      // A quoted post opens in this column, with its replies, like Tweetbot.
      const quote = t.closest('.quote[data-url]');
      if (quote && hostPost && hostPost.quote && !hostPost.quote.unavailable) return hostCol ? openDetail(hostCol, hostPost.quote, hostPost.id) : openUrl(quote.dataset.url);
      const q = t.closest('.snip[data-url]');
      if (q) {
        // The post a notification is about, in this column with its replies.
        const row = q.closest('.cell[data-note]');
        const s = hostCol && row && store.get(hostCol.key);
        const nbIdx = s ? s.sorted.findIndex((b) => b.kind === 'notification' && String(b.n.id) === row.dataset.note) : -1;
        const nb = nbIdx >= 0 ? s.sorted[nbIdx] : null;
        if (!nb || !nb.n.target || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return openUrl(q.dataset.url);
        selectCell(row, false);
        const hint = s && s.sorted.length ? nbIdx / s.sorted.length : 0;
        return openDetail(hostCol, nb.n.target, null, { who: nb.n.users[0] && nb.n.users[0].handle, line: nb.n.plain, text: nb.n.target.plain || q.textContent, hint });
      }
      const cell = t.closest('.cell');
      if (cell) selectCell(cell, false);
      const col = t.closest('.col');
      if (col) setFocus(col.dataset.vid);
    });

    fab.addEventListener('click', () => toggle(true));

    // Mac app: right-click anything for a real macOS menu about that thing,
    // like Ivory’s press-and-hold menus: a person, a link, a hashtag, an
    // image, a video, the repost button, or else the whole post. Text fields
    // and selected text keep the system’s own menu (Copy, Look Up, spelling).
    const RESERVED = new Set(['i', 'search', 'home', 'hashtag', 'explore', 'settings', 'intent', 'share', 'notifications', 'messages']);
    function handleOf(href) {
      const m = /^https:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?(?:[?#]|$)/.exec(href || '');
      return m && !RESERVED.has(m[1].toLowerCase()) ? m[1] : null;
    }

    function muteRule(token) {
      const r = Sweeter.mutes.parse(token);
      if (!r) return;
      rules = rules.concat([r]);
      mutesChanged();
      toast('Muted ' + Sweeter.mutes.label(r), 'mute');
    }

    function nativeAct(a, ok, fail) {
      if (!native || !native.act) return;
      native.act(a).then((r) => r && toast(ok), () => fail && toast(fail, 'warn'));
    }

    function userMenu(handle, c, from) {
      const url = 'https://x.com/' + handle;
      return {
        items: [
          { id: 'sheet', title: 'Show Profile', symbol: 'person.crop.rectangle', main: true },
          { id: 'addcol', title: 'Add Column for @' + handle, symbol: 'rectangle.stack.badge.plus', main: true },
          { id: 'profile', title: 'View @' + handle + ' on X', symbol: 'safari' },
          c ? { id: 'find', title: 'Find @' + handle + ' in This Column', symbol: 'magnifyingglass', main: true } : null,
          { separator: true },
          { id: 'copyHandle', title: 'Copy @' + handle, symbol: 'at' },
          { id: 'copyLink', title: 'Copy Profile Link', symbol: 'link' },
          { id: 'share', title: 'Share…', symbol: 'square.and.arrow.up', share: url },
          { separator: true },
          { id: 'mute', title: 'Mute @' + handle, symbol: 'speaker.slash' },
        ],
        run: {
          sheet: () => openProfile(handle, from),
          addcol: () => addColumnFor(handle, from),
          profile: () => openUrl(url),
          find: () => openFind(c, '@' + handle),
          copyHandle: () => copyText('@' + handle, 'Handle copied'),
          copyLink: () => copyText(url, 'Link copied'),
          mute: () => muteRule('@' + handle),
        },
      };
    }

    function tagMenu(tag, href, c) {
      return {
        items: [
          { id: 'search', title: 'Search ' + tag + ' on X', symbol: 'magnifyingglass' },
          c ? { id: 'find', title: 'Find ' + tag + ' in This Column', symbol: 'text.magnifyingglass', main: true } : null,
          { separator: true },
          { id: 'copy', title: 'Copy ' + tag, symbol: 'doc.on.doc' },
          tag.charAt(0) === '#' ? { id: 'mute', title: 'Mute ' + tag, symbol: 'speaker.slash' } : null,
        ],
        run: {
          search: () => openUrl(href),
          find: () => openFind(c, tag),
          copy: () => copyText(tag, 'Copied'),
          mute: () => muteRule(tag),
        },
      };
    }

    function linkMenu(url) {
      return {
        items: [
          { id: 'open', title: 'Open Link', symbol: 'arrow.up.right.square' },
          { separator: true },
          { id: 'copy', title: 'Copy Link', symbol: 'link' },
          { id: 'later', title: 'Add to Reading List', symbol: 'eyeglasses' },
          { id: 'share', title: 'Share…', symbol: 'square.and.arrow.up', share: url },
        ],
        run: {
          open: () => openUrl(url),
          copy: () => copyText(url, 'Link copied'),
          later: () => nativeAct({ action: 'readingList', url }, 'Added to Reading List', 'Reading List is not available'),
        },
      };
    }

    function imageMenu(p, index, url) {
      return {
        items: [
          p ? { id: 'view', title: 'View Image', symbol: 'photo' } : null,
          { separator: true },
          { id: 'copyImage', title: 'Copy Image', symbol: 'doc.on.doc' },
          { id: 'save', title: 'Save Image As…', symbol: 'square.and.arrow.down' },
          { separator: true },
          { id: 'copyUrl', title: 'Copy Image Address', symbol: 'link' },
          p && p.url ? { id: 'copyPost', title: 'Copy Link to Post', symbol: 'link' } : null,
          { id: 'open', title: 'Open Image in Browser', symbol: 'safari' },
          { id: 'share', title: 'Share Image…', symbol: 'square.and.arrow.up', share: url },
        ],
        run: {
          view: () => openLightbox(p, index),
          copyImage: () => nativeAct({ action: 'copyImage', url }, 'Image copied', 'The image did not copy'),
          save: () => nativeAct({ action: 'saveImage', url }, 'Image saved', 'The image did not save'),
          copyUrl: () => copyText(url, 'Image address copied'),
          copyPost: () => p && p.url && copyText(p.url, 'Link copied'),
          open: () => openUrl(url),
        },
      };
    }

    function videoMenu(p, index, url, cell) {
      return {
        items: [
          { id: 'play', title: 'Play Video', symbol: 'play.rectangle' },
          p.media[index] && p.media[index].type === 'video' ? { id: 'pip', title: 'Picture in Picture', symbol: 'pip.enter' } : null,
          { separator: true },
          url && url !== '#' ? { id: 'copyUrl', title: 'Copy Video Address', symbol: 'link' } : null,
          p && p.url ? { id: 'copyPost', title: 'Copy Link to Post', symbol: 'link' } : null,
          { id: 'browser', title: 'Open Post in Browser', symbol: 'safari' },
        ],
        run: {
          play: () => openLightbox(p, index),
          pip: () => pipPost(p, index, cell),
          copyUrl: () => copyText(url, 'Video address copied'),
          copyPost: () => p && p.url && copyText(p.url, 'Link copied'),
          browser: () => openUrl(p.url),
        },
      };
    }

    function postMenu(p, key, cell, c) {
      const ref = c ? c.vid : key;
      const link = cell.querySelector('.tx a.u, .card[href]');
      const handle = p.author.handle;
      return {
        items: [
          { id: 'reply', title: 'Reply', symbol: 'arrowshape.turn.up.left', main: true },
          { id: 'repost', title: p.state.reposted ? 'Undo Repost' : 'Repost', symbol: 'arrow.2.squarepath' },
          { id: 'quote', title: 'Quote', symbol: 'quote.bubble', main: true },
          { id: 'like', title: p.state.liked ? 'Unlike' : 'Like', symbol: p.state.liked ? 'heart.slash' : 'heart' },
          { id: 'bookmark', title: p.state.bookmarked ? 'Remove Bookmark' : 'Bookmark', symbol: p.state.bookmarked ? 'bookmark.slash' : 'bookmark' },
          { separator: true },
          { id: 'open', title: 'Open Conversation', symbol: 'bubble.left.and.bubble.right', main: true },
          p.media.length ? { id: 'media', title: p.media.length > 1 ? 'View Media' : p.media[0].type === 'photo' ? 'View Image' : 'Play Video', symbol: 'photo' } : null,
          videoAt(p) ? { id: 'pip', title: 'Picture in Picture', symbol: 'pip.enter' } : null,
          link ? { id: 'link', title: 'Open Link', symbol: 'arrow.up.right.square' } : null,
          { separator: true },
          { id: 'copyLink', title: 'Copy Link to Post', symbol: 'link' },
          { id: 'copyText', title: 'Copy Post Text', symbol: 'doc.on.doc' },
          { id: 'browser', title: 'Open in Browser', symbol: 'safari' },
          { id: 'share', title: 'Share…', symbol: 'square.and.arrow.up', share: p.url },
          { id: 'later', title: 'Add to Reading List', symbol: 'eyeglasses' },
          { separator: true },
          { id: 'xmenu', title: 'X Pro’s Menu for This Post…', symbol: 'ellipsis.circle', main: true },
          { separator: true },
          { id: 'profile', title: 'Show @' + handle + '’s Profile', symbol: 'person.crop.circle', main: true },
          { id: 'addcol', title: 'Add Column for @' + handle, symbol: 'rectangle.stack.badge.plus', main: true },
          { id: 'muteUser', title: 'Mute @' + handle + ' in Sweeter', symbol: 'speaker.slash' },
          p.source ? { id: 'muteClient', title: 'Mute “' + p.source + '”', symbol: 'nosign' } : null,
        ],
        run: {
          reply: () => openCompose('reply', p.id, ref),
          repost: () => doRepost(p.id, ref),
          quote: () => openCompose('quote', p.id, ref),
          like: () => doLike(p.id, ref),
          bookmark: () => doBookmark(p.id, ref),
          open: () => openDetail(c || colOfSrc(key), p),
          media: () => openLightbox(p, 0),
          pip: () => {
            const at = videoAt(p);
            if (at) pipPost(at[0], at[1], cell);
          },
          link: () => openUrl(link.getAttribute('href')),
          copyLink: () => copyText(p.url, 'Link copied'),
          copyText: () => copyText(wordsOf(p).plain, 'Text copied'),
          browser: () => openUrl(p.url),
          later: () => nativeAct({ action: 'readingList', url: p.url }, 'Added to Reading List', 'Reading List is not available'),
          xmenu: () => showPostXMenu(p.id, ref),
          profile: () => openProfile(handle, { postId: p.id, key }),
          addcol: () => addColumnFor(handle, { postId: p.id, key }),
          muteUser: () => muteRule('@' + handle),
          muteClient: () => muteRule('via:' + p.source),
        },
      };
    }

    // ---------- X Pro's own menu for a post ----------
    // The More and Share post menus X Pro shows for a post, read when asked
    // (xpro.readPostMenu), so the items are the ones X offers this post right
    // now: Delete and Pin only on your own, Unmute once muted. What Sweeter
    // does with each: [pattern, how, SF Symbol, toast, question]. How: 'ask'
    // in Sweeter first, then X's own confirmation is pressed too; 'now' at
    // once; 'xpro' X Pro shows what it opens (a report, the lists, an edit)
    // until it closes; 'embed' Sweeter opens X's embed page itself (X Pro's
    // own new window is blocked while Sweeter covers it); 'skip' Sweeter has
    // its own; 'edit' Sweeter's compose window, sent through X Pro's Edit.
    // An item no pattern knows is pressed as 'now', and anything it
    // opens shows in X Pro. 'chat': X's own chat page, in a window; 'down'
    // and 'undown': the downvote X Pro has beside a reply's buttons.
    const author = (p) => '@' + p.author.handle;
    const XPOST = [
      [/^Delete$/, 'ask', 'trash', 'Post deleted', ['Delete post?', 'This can’t be undone, and it will be removed from your profile, the timeline of any accounts that follow you, and from search results.', 'Delete']],
      [/^Pin to your profile$/, 'ask', 'pin', 'Pinned to your profile', ['Pin post to profile?', 'This will appear at the top of your profile and replace any previously pinned post.', 'Pin']],
      [/^Unpin from profile$/, 'ask', 'pin.slash', 'Unpinned from your profile', ['Unpin post from profile?', 'This will no longer appear automatically at the top of your profile.', 'Unpin']],
      [/^Edit( post)?$/, 'edit', 'pencil'],
      [/^Change who can reply$/, 'xpro', 'bubble.left.and.bubble.right'],
      [/content disclosure/i, 'xpro', 'info.circle'],
      [/Highlights?\b/, 'xpro', 'sparkles'],
      [/^Follow @/, 'now', 'person.badge.plus', (p) => 'Following ' + author(p)],
      [/^Unfollow @/, 'ask', 'person.badge.minus', (p) => 'Unfollowed ' + author(p), (p) => ['Unfollow ' + author(p) + '?', 'Their posts will no longer show in your Home timeline.', 'Unfollow']],
      [/^Subscribe to @/, 'xpro', 'star'],
      [/^Add\/remove .*Lists$/, 'xpro', 'list.bullet'],
      [/^Mute\b(?! this conversation)/, 'now', 'speaker.slash', (p) => 'Muted ' + author(p) + ' on X'],
      [/^Unmute\b(?! this conversation)/, 'now', 'speaker.wave.2', (p) => 'Unmuted ' + author(p) + ' on X'],
      [/^Mute this conversation$/, 'now', 'bell.slash', 'Notifications muted for this conversation'],
      [/^Unmute this conversation$/, 'now', 'bell', 'Notifications unmuted for this conversation'],
      [/^Leave this conversation$/, 'now', 'rectangle.portrait.and.arrow.right', 'You’ve left this conversation'],
      [/^Block @/, 'ask', 'hand.raised', (p) => 'Blocked ' + author(p), (p) => ['Block ' + author(p) + '?', 'They can’t follow you or see your posts, and you won’t see their posts.', 'Block']],
      [/^Unblock @/, 'ask', 'hand.raised.slash', (p) => 'Unblocked ' + author(p), (p) => ['Unblock ' + author(p) + '?', 'They can follow you and see your posts again.', 'Unblock']],
      [/^Hide reply$/, 'now', 'eye.slash', 'Reply hidden'],
      [/^Unhide reply$/, 'now', 'eye', 'Reply unhidden'],
      [/^Not interested in this post$/, 'now', 'hand.thumbsdown', 'You’ll see fewer posts like this'],
      [/^View hidden replies$/i, 'hidden', 'eye.slash'],
      [/^View .*(activity|analytics)/i, 'xpro', 'chart.bar'],
      [/^Embed post$/, 'embed', 'chevron.left.forwardslash.chevron.right'],
      [/^Report /, 'xpro', 'exclamationmark.bubble'],
      [/^Request Community Note$/, 'now', 'person.2', 'Community Note requested'],
      [/^Bookmark to Folder$/, 'folders', 'folder.badge.plus'],
      [/^Downvote reply$/, 'down', 'arrow.down.circle'],
      [/^Undo downvote$/, 'undown', 'arrow.uturn.backward'],
      [/^Send via/, 'chat', 'bubble.left'],
      [/^(Copy link|Share post via)/, 'skip'],
      [/^Download video$/, 'skip'],
    ];
    const XPOST_FAIL = {
      notfound: FAIL.notfound,
      nomenu: 'X Pro’s menu for this post didn’t open. Nothing changed.',
      nobutton: 'X Pro’s menu doesn’t offer that for this post now.',
      noconfirm: 'X Pro didn’t ask to confirm, so nothing changed. Check in X Pro (⌥X).',
    };
    const xRule = (text) => XPOST.find((r) => r[0].test(text)) || [null, 'now', null];

    async function showPostXMenu(id, key, anchor) {
      const p = findPost(id);
      if (!p || p.unavailable || refuseDelegated(key)) return;
      const t = target(key, p.id);
      const items = await xpro.readPostMenu(p.id, t.m, hintFor(p.id, t.key));
      if (!items) return toast(XPOST_FAIL.nomenu, 'warn');
      const rows = [];
      let last = null;
      items.forEach((it, i) => {
        const r = xRule(it.text);
        if (r[1] === 'skip') return;
        if (last && last !== it.menu) rows.push({ separator: true });
        last = it.menu;
        rows.push({ id: 'x' + i, title: it.text + (['ask', 'xpro', 'edit', 'chat', 'down', 'folders'].includes(r[1]) ? '…' : ''), symbol: r[2] || 'ellipsis' });
      });
      if (!rows.length) return toast('X Pro offers nothing more for this post.', 'info');
      const run = (choice) => {
        const it = /^x\d+$/.test(String(choice)) ? items[Number(choice.slice(1))] : null;
        if (it) runPostX(p, key, it.menu, it.text, xRule(it.text));
      };
      if (native && native.menu) return native.menu({ items: tidy(rows) }).then((c) => c && run(c));
      // Safari: the page's own menu, beside the button that opened it.
      pop.innerHTML = tidy(rows).map((it) => (it.separator ? '<div class="psep" role="separator"></div>' : '<button type="button" role="menuitem" data-cmd="pop-run" data-v="' + h(it.id) + '"><span class="pl2">' + h(it.title) + '</span></button>')).join('');
      pop.dataset.kind = 'xpost';
      pop.__run = run;
      placePop(anchor || app);
    }

    // `match` is the item's text, or a pattern (the u and x keys).
    async function runPostX(p, key, menu, match, rule) {
      const how = rule[1];
      const say = (x) => (typeof x === 'function' ? x(p) : x);
      if (how === 'embed') return openUrl('https://publish.twitter.com/?url=' + encodeURIComponent(p.url));
      if (how === 'edit') return openCompose('edit', p.id, key);
      if (how === 'chat') return xPage('https://x.com/messages/compose?text=' + encodeURIComponent(p.url));
      if (how === 'down') return downvote(p, key);
      if (how === 'folders') return showFolders(p, key);
      const t = target(key, p.id);
      if (how === 'hidden') return openActivity(t.col, p, 'hidden');
      if (how === 'undown') {
        const r = await xpro.undoDownvote(p.id, t.m, hintFor(p.id, t.key));
        return toast(r.ok ? 'Downvote removed' : 'X Pro didn’t confirm that.', r.ok ? undefined : 'warn');
      }
      const press = (confirmed) => xpro.postAction(p.id, t.m, hintFor(p.id, t.key), menu, match, confirmed);
      const still = () => xpro.dialogOpen() || xpro.composerOpen();
      if (how === 'xpro') return xproHandoff(() => press(false), still);
      const go = async (confirmed) => {
        const r = await press(confirmed);
        if (!r.ok) return toast(XPOST_FAIL[r.reason] || 'X Pro didn’t do that. Try again in X Pro (⌥X).', 'warn');
        // X Pro asked something Sweeter didn't, or opened a dialog: show it there.
        if (r.step !== 'done') return xproHandoff(async () => ({ ok: true }), still);
        // Gone for this person: out of every column now. A conversation open
        // on it stays (closing it would pop X Pro's stack, and a profile
        // opened on top of it), with a note where the post was; an article
        // open on it closes.
        if (match === 'Delete' || match === 'Not interested in this post') {
          const open = Array.from(cols.values()).filter((c) => c.detail && c.detail.post && c.detail.post.id === p.id);
          for (const c of open) c.detail.gone = match === 'Delete' ? 'You deleted this post.' : 'You said you’re not interested in this post.';
          store.forget(p.id);
          setTimeout(keepPosts, 1000);
          for (const c of open) renderDetail(c, false);
          if (rd && rd.post && rd.post.id === p.id) closeReader();
        }
        const did = (text) => !!rule[0] && rule[0].test(text);
        // A protected account is only asked (see profFollow).
        const asked = did('Follow @x') && p.author.protected;
        if (asked) return toast('Asked to follow @' + p.author.handle, 'follow');
        if (did('Follow @x')) followChanged(p.author, true);
        else if (did('Unfollow @x') || did('Block @x')) followChanged(p.author, false);
        toast(say(rule[3]) || 'Done: ' + (typeof match === 'string' ? match : 'X Pro'));
      };
      if (how !== 'ask') return go(false);
      const q = say(rule[4]);
      const a = macAlert({ title: q[0], text: q[1], buttons: [q[2], 'Cancel'], destructive: true });
      if (a) {
        return a.then((res) => {
          app.focus({ preventScroll: true });
          if (res.button === 0) go(true);
        });
      }
      showConfirm(q[0], q[2], () => go(true));
    }

    // The reader's bookmark folders, from X Pro's own dialog, in Sweeter's
    // menu. A dialog Sweeter can't read shows in X Pro instead.
    const FOLDERS_BUSY = 'Getting your folders…';
    const foldersQuiet = () => toastEl.textContent === FOLDERS_BUSY && (toastEl.hidden = true);
    async function readFolders(p, key) {
      toast(FOLDERS_BUSY, 'info');
      toastFor(15000);
      const t = target(key, p.id);
      const from = Date.now();
      const f = await xpro.openFolders(p.id, t.m, hintFor(p.id, t.key), () => store.folders(p.id, from));
      if (f.ok) return f;
      foldersQuiet();
      if (f.open) xproHandoff(async () => ({ ok: true }), () => xpro.dialogOpen());
      else toast(XPOST_FAIL[f.reason] || 'X Pro didn’t show your folders. Try again.', 'warn');
      return null;
    }
    async function showFolders(p, key) {
      const f = await readFolders(p, key);
      if (!f) return;
      const say = (r, text) => toast(r.ok ? text : 'X Pro didn’t confirm that. Look in your bookmarks.', r.ok ? 'bookmark' : 'warn');
      const items = tidy(f.items.map((it, i) => ({ id: 'f' + i, title: it.name, checked: it.on })).concat([{ separator: true }, { id: 'new', title: 'New Folder…' }, f.more ? { id: 'all', title: 'More Folders in X Pro…' } : null]));
      const run = async (id) => {
        const it = /^f\d+$/.test(String(id)) && f.items[Number(id.slice(1))];
        if (it) return say(await f.pick(Number(id.slice(1))), (it.on ? 'Removed from ' : 'Saved to ') + it.name);
        if (id === 'all') return xproHandoff(async () => ({ ok: true }), () => xpro.dialogOpen());
        await f.close();
        if (id !== 'new') return;
        // X allows 25 characters, and no name twice.
        askText('Name the new bookmark folder', '', async (text) => {
          const name = text.replace(/\s+/g, ' ').slice(0, 25).trim();
          if (f.items.some((x) => x.name.toLowerCase() === name.toLowerCase())) return toast('You already have a folder named ' + name + '.', 'warn');
          const g = await readFolders(p, key);
          if (g) say(await g.create(name), 'Saved to ' + name);
        });
      };
      if (native && native.menu) {
        foldersQuiet();
        return native.menu({ items }).then(run);
      }
      pop.innerHTML = items.map((it) => (it.separator ? '<div class="psep" role="separator"></div>' : '<button type="button" role="' + (it.checked == null ? 'menuitem' : 'menuitemcheckbox" aria-checked="' + it.checked) + '" data-cmd="pop-run" data-v="' + it.id + '"><span class="ck">' + (it.checked ? icon('check') : '') + '</span><span class="pl2">' + h(it.title) + '</span></button>')).join('');
      pop.dataset.kind = 'xpost';
      pop.__run = run;
      placePop(toastEl.hidden ? app : toastEl);
      pop.__undo = f.close;
      foldersQuiet();
    }

    // X Pro asks what is wrong with the reply, in a menu of its own: its
    // choices show in Sweeter's.
    async function downvote(p, key) {
      const t = target(key, p.id);
      const r = await xpro.openDownvote(p.id, t.m, hintFor(p.id, t.key));
      if (!r.ok) return toast('X Pro’s downvote didn’t open. Nothing changed.', 'warn');
      const items = [{ id: 'why', title: 'What is wrong with this reply? Your answer is private.', enabled: false, label: true }].concat(r.items.map((it) => ({ id: it.id, title: it.text })));
      const run = async (id) => {
        if (!r.items.some((it) => it.id === id)) return r.close();
        const done = await r.pick(id);
        if (done.dialog) return xproHandoff(async () => ({ ok: true }), () => xpro.dialogOpen());
        toast(done.ok ? 'Reply downvoted' : 'X Pro didn’t confirm the downvote.', done.ok ? undefined : 'warn');
      };
      if (native && native.menu) return native.menu({ items }).then(run);
      pop.innerHTML = items.map((it) => (it.label ? '<div class="plabel">' + h(it.title) + '</div>' : '<button type="button" role="menuitem" data-cmd="pop-run" data-v="' + h(it.id) + '"><span class="pl2">' + h(it.title) + '</span></button>')).join('');
      pop.dataset.kind = 'xpost';
      pop.__run = run;
      placePop(app);
      pop.__undo = r.close;
    }

    // u and x: X Pro's own keys, mute and block the post's author on X.
    function postXKey(p, key, which) {
      const me = viewer && viewer.handle && viewer.handle.toLowerCase() === p.author.handle.toLowerCase();
      if (me) return toast('That’s your own post.', 'info');
      const re = which === 'mute' ? /^Mute\b(?! this conversation)/ : /^Block @/;
      runPostX(p, key, 'more', re, XPOST.find((r) => String(r[0]) === String(re)));
    }

    // No separator at either end or twice in a row.
    function tidy(items) {
      const out = [];
      for (const it0 of items) {
        if (!it0) continue;
        const it = it0.children ? Object.assign({}, it0, { children: tidy(it0.children) }) : it0;
        if (it.separator && (!out.length || out[out.length - 1].separator)) continue;
        out.push(it);
      }
      while (out.length && out[out.length - 1].separator) out.pop();
      return out;
    }

    function menuFor(t, popCol) {
      const colEl = t.closest('.col');
      const c = popCol || (colEl ? cols.get(colEl.dataset.vid) : null);
      const key = popCol ? popCol.key : colEl ? colEl.dataset.key : null;
      const ref = popCol ? popCol.vid : colEl ? colEl.dataset.vid : null;
      const pcell = t.closest('.cell[data-person]');
      const sv = savedCell(t);
      if (sv) {
        const words = postOfCell(sv);
        const link = sv.dataset.url;
        return !link ? null : {
          items: [{ id: 'copy', title: 'Copy Link', symbol: 'link' }].concat(words ? [{ id: 'words', title: 'Copy Text', symbol: 'doc.on.doc' }] : [], [{ id: 'open', title: 'Open on x.com', symbol: 'safari' }]),
          run: { copy: () => copyText(link, 'Link copied'), words: () => copyText(wordsOf(words).plain.trim(), 'Text copied'), open: () => openUrl(link) },
        };
      }
      if (pcell && !t.closest('a.u')) return userMenu(pcell.dataset.person, c, { key });
      const cell = t.closest('.cell[data-id]');
      const p = cell ? postOfCell(cell) : null;
      if (p && p.unavailable) return null;
      const rp = t.closest('[data-act="repost"]');
      if (rp && p) {
        return {
          items: [
            { id: 'repost', title: p.state.reposted ? 'Undo Repost' : 'Repost', symbol: 'arrow.2.squarepath' },
            { id: 'quote', title: 'Quote…', symbol: 'quote.bubble', main: true },
          ],
          run: { repost: () => doRepost(p.id, ref), quote: () => openCompose('quote', p.id, ref) },
        };
      }
      const lbImg = t.closest('.lb-media img');
      if (lbImg) return imageMenu(null, 0, lbImg.currentSrc || lbImg.src);
      const ph = t.closest('[data-photo]');
      if (ph && p) return imageMenu(p, Number(ph.dataset.i) || 0, ph.dataset.photo);
      if (t.closest('.quote .qm') && p && p.quote && p.quote.media.length && p.quote.media[0].type === 'photo') return imageMenu(p.quote, 0, p.quote.media[0].url + '?name=orig');
      const vd = t.closest('.media .m[data-video], .media .m[data-auto]');
      if (vd && p) return videoMenu(p, Number(vd.dataset.i) || 0, vd.dataset.video, cell);
      const a = t.closest('a[href]');
      if (a) {
        const href = a.getAttribute('href');
        const handle = a.dataset.user || handleOf(href);
        if (handle) return userMenu(handle, c, { postId: cell ? cell.dataset.id : null, key });
        if (a.classList.contains('h')) return tagMenu(a.textContent, href, c);
        if (!a.classList.contains('tm') && /^https?:/.test(href)) return linkMenu(href);
      }
      if (p) return postMenu(p, key, cell, c);
      const note = t.closest('.cell[data-note]');
      if (note && note.dataset.url) {
        const url = note.dataset.url;
        return {
          items: [
            { id: 'browser', title: 'Open in Browser', symbol: 'safari' },
            { id: 'copy', title: 'Copy Link', symbol: 'link' },
          ],
          run: { browser: () => openUrl(url), copy: () => copyText(url, 'Link copied') },
        };
      }
      return null;
    }

    function selectionRanges(sel, rootShadow) {
      if (!sel) return { ranges: [], resolved: true };
      if (rootShadow && typeof sel.getComposedRanges === 'function') {
        try {
          const list = sel.getComposedRanges({ shadowRoots: [rootShadow] });
          return { ranges: list ? Array.from(list) : [], resolved: true };
        } catch (err) {
          try {
            const list = sel.getComposedRanges(rootShadow);
            return { ranges: list ? Array.from(list) : [], resolved: true };
          } catch (err2) {}
        }
      }
      const out = [];
      for (let i = 0; i < (sel.rangeCount || 0); i++) out.push(sel.getRangeAt(i));
      return { ranges: out, resolved: !rootShadow };
    }

    function clickOnSelection(e, doc, scope, target) {
      const d = doc || document;
      const rootNode = scope || shadow;
      const isShadow = rootNode === shadow;
      const hasShadowSel = isShadow && typeof shadow.getSelection === 'function';
      const sel = hasShadowSel ? shadow.getSelection() : d.getSelection ? d.getSelection() : null;
      if (!sel) return false;
      const { ranges, resolved } = selectionRanges(sel, isShadow && !hasShadowSel ? shadow : null);
      if (isShadow && !resolved) {
        return !!(String(sel).trim() && target && target.closest && target.closest('.tx, .fmeta'));
      }
      const hasPointer = e.button >= 0 && (e.clientX !== 0 || e.clientY !== 0);
      for (const sr of ranges) {
        if (!sr || sr.collapsed) continue;
        if (!sr.startContainer || !sr.endContainer || !rootNode.contains(sr.startContainer) || !rootNode.contains(sr.endContainer)) continue;
        try {
          let r = sr;
          if (typeof sr.getClientRects !== 'function') {
            r = d.createRange();
            r.setStart(sr.startContainer, sr.startOffset);
            r.setEnd(sr.endContainer, sr.endOffset);
          }
          if (!String(r).trim()) continue;
          if (!hasPointer) {
            if (target && typeof r.intersectsNode === 'function' && r.intersectsNode(target)) return true;
            continue;
          }
          for (const rect of r.getClientRects()) {
            if (rect.width > 0 && rect.height > 0 && e.clientX >= rect.left - 4 && e.clientX <= rect.right + 4 && e.clientY >= rect.top - 4 && e.clientY <= rect.bottom + 4) {
              return true;
            }
          }
        } catch (err) {}
      }
      return false;
    }

    app.addEventListener('contextmenu', (e) => {
      const raw = e.composedPath()[0];
      const t = raw && raw.nodeType === 3 ? raw.parentElement : raw;
      const head = t && t.closest && (t.closest('.col > .ch') || t.closest('.tab[data-vid]') || t.closest('.col.collapsed'));
      if (head && !t.closest('input')) {
        e.preventDefault();
        const vid = head.dataset.vid || head.closest('.col').dataset.vid;
        return showColumnMenu(cols.get(vid), head);
      }
      if (!native || !native.menu) return;
      if (!t || !t.closest) return;
      if (t.closest('textarea, input, select, .prefs, .cmp')) return;
      if (clickOnSelection(e, document, shadow, t)) return;
      e.preventDefault();
      const m = menuFor(t);
      if (!m) return;
      const cell = t.closest('.cell[data-id], .cell[data-note], .cell[data-person]');
      if (cell) selectCell(cell, false);
      native.menu({ items: tidy(m.items) }).then((choice) => {
        if (choice && m.run[choice]) m.run[choice]();
      });
    });
    // Double-click a post to open its conversation in the column.
    app.addEventListener('dblclick', (e) => {
      const t = e.target;
      if (t.closest('a, button, .media, .quote, .card, .prefs, .cmp, .lb')) return;
      if (savedCell(t)) return notYet();
      const cell = t.closest('.cell[data-id]');
      const colEl = cell && cell.closest('.col');
      if (!cell || !colEl) return;
      const p = findPost(cell.dataset.id);
      if (p) openDetail(cols.get(colEl.dataset.vid), p);
    });

    // ---------- command palette (⇧⌘P) ----------
    // Every command Sweeter has, found by typing: the focused column’s menu
    // (the same items, so the two never differ), the columns, decks and
    // groups, layouts, and the app’s own commands.
    function paletteCommands() {
      const out = [];
      const add = (id, title, group, run, more) => out.push(Object.assign({ id, title, group, run }, more || {}));
      for (const [i, e] of shown().entries()) add('go:' + e.vid, 'Go to ' + titleOf(e.vid), 'Columns', () => goCol(e.vid, true), { keys: i < 9 ? (native ? '⌘' : '') + (i + 1) : '', icon: (settings.colIcons || {})[e.vid] || kindIcon(store.get(e.key)) });
      // Each column’s own menu: the focused column’s first, as written;
      // the others with “in “Name”” so “wl hide” finds Hide in WL.
      const fc = focusCol();
      const order = (fc ? [fc] : []).concat(shown().map((e) => cols.get(e.vid)).filter((x) => x && x !== fc));
      for (const col of order) {
        const m = columnMenu(col);
        const name = titleOf(col.vid);
        const tail = col === fc ? '' : ' in “' + name + '”';
        const walk = (items, prefix) => {
          for (const it of items) {
            if (!it || it.separator || it.label) continue;
            if (it.children) walk(it.children, (prefix ? prefix + ': ' : '') + it.title);
            else {
              // Removing asks first here, as ⌥⌘⌫ does.
              const run = it.id === 'remove' ? () => removeColumnAsk(col.vid, true) : () => m.run(it.id);
              const base = (prefix ? prefix + ': ' : '') + it.title.replace(/…$/, '');
              add('col:' + col.vid + ':' + it.id, base + (it.checked ? ' (on)' : '') + tail, name, run, { enabled: it.enabled !== false, danger: it.id === 'remove' || it.id.startsWith('xm:'), keywords: [name + ' ' + base] });
            }
          }
        };
        walk(m.items, '');
      }
      const { all, act } = decksNow();
      all.forEach((d, i) => {
        if (!act || d.id !== act.id) add('deck:' + d.id, 'Switch to Deck ' + (d.icon ? d.icon + ' ' : '') + (d.title || 'Untitled'), 'Decks', () => switchDeckTo(d), { keys: i < 9 ? '⌥⌘' + (i + 1) : '', keywords: ['deck'] });
      });
      add('overview', 'All Decks', 'Decks', openOverview);
      add('deck-new', 'New Deck', 'Decks', () => deckAction('new'));
      add('deck-manage', 'Manage Decks', 'Decks', () => deckAction('manage'));
      for (const a of accounts) if (!a.me) add('account:' + a.id, 'Switch to ' + a.name, 'Accounts', () => native.accounts('show', a.id), { keys: '⌃⌘A', keywords: ['account switch other window'] });
      if (accounts.length === 1) add('account-add', 'Open a Second Account…', 'Accounts', () => native.accounts('add'), { keywords: ['account add switch sign in'] });
      add('group:', 'Show All Columns', 'Groups', () => setGroup(''), { keys: '⌃⌘0' });
      deckGroups().forEach((g, i) => add('group:' + g.id, 'Show Group ' + g.name, 'Groups', () => setGroup(g.id), { keys: i < 9 ? '⌃⌘' + (i + 1) : '' }));
      add('group-new', 'New Group From These Columns', 'Groups', () => newGroup(shown().map((e) => e.vid)));
      add('compose', 'New Post', 'Sweeter', () => openCompose('new'), { keys: 'n', icon: 'compose', keywords: ['compose', 'write'] });
      add('add', 'Add Column', 'Sweeter', openAddSheet, { keys: '⌥⌘N' });
      for (const [title, path, sym, words] of X_AREAS) add('x:' + path, title, 'X', () => xPage('https://x.com' + path), { icon: sym, keywords: [words] });
      add('unread', 'Next Unread', 'Sweeter', () => nextUnread(1), { keys: '⌘J' });
      add('clearall', 'Clear All Columns', 'Sweeter', clearAll, { keys: '⌥⌘K' });
      add('equal', 'Make All Columns Equal', 'Sweeter', equalWidths);
      for (const [v, label] of [['fill', 'Fill the Window'], ['equal', 'Equal Widths'], ['fixed', 'Fixed Width'], ['fit2', 'Fit 2'], ['fit3', 'Fit 3'], ['fit4', 'Fit 4'], ['fit5', 'Fit 5']]) add('fit:' + v, 'Column Layout: ' + label + (settings.fit === v ? ' (on)' : ''), 'Sweeter', () => (v === 'equal' ? equalWidths() : setOne('fit', v)));
      add('snap', 'Snap Columns: ' + (settings.snap ? 'Off' : 'On'), 'Sweeter', () => setOne('snap', !settings.snap));
      add('counts', 'Engagement Counts: ' + (settings.counts ? 'Off' : 'On'), 'Sweeter', () => setOne('counts', !settings.counts), { keywords: ['hide show likes reposts replies views numbers'] });
      if (sizedMode()) {
        const to = (v) => () => {
          setOne('mediaSize', v);
          toast('Photo and video size: ' + (v >= 100 ? 'full' : v + '%'), 'info');
        };
        if (settings.mediaSize > 30) add('img-smaller', 'Smaller Photos and Videos', 'Sweeter', to(Math.max(30, settings.mediaSize - 15)), { icon: 'photo', keywords: ['image images size photos videos media row height shorter compact'] });
        if (settings.mediaSize < 100) add('img-larger', 'Larger Photos and Videos', 'Sweeter', to(Math.min(100, settings.mediaSize + 15)), { icon: 'photo', keywords: ['image images size photos videos media row height taller'] });
      }
      add('density', 'Density: ' + (settings.density === 'compact' ? 'Comfortable' : 'Compact'), 'Sweeter', () => setOne('density', settings.density === 'compact' ? 'comfortable' : 'compact'));
      for (const [v, label] of [['system', 'Match System'], ['light', 'Light'], ['dark', 'Dark']]) add('skin:' + v, 'Appearance: ' + label + (settings.skin === v ? ' (on)' : ''), 'Sweeter', () => setOne('skin', v));
      for (const [v, label] of [['classic', 'Classic']].concat(Object.entries(Sweeter.PALETTES || {}).map(([id, p]) => [id, p.name]))) add('theme:' + v, 'Theme: ' + label + (settings.theme === v ? ' (on)' : ''), 'Sweeter', () => setOne('theme', v), { keywords: ['color theme'] });
      add('lay-save', 'Save Current Layout', 'Layouts', saveLayout);
      for (const l of settings.layouts || []) add('lay:' + l.name, 'Restore Layout ' + l.name, 'Layouts', () => restoreLayout(l.name));
      add('lay-export', 'Export Layout', 'Layouts', exportLayout);
      add('lay-import', 'Import Layout', 'Layouts', importLayout);
      add('prefs', 'Settings', 'Sweeter', openPrefs, { keys: ',', icon: 'gear', keywords: ['preferences'] });
      add('report', 'Report a Problem…', 'Sweeter', openReport, { icon: 'warn' });
      add('updates', 'Check for Updates…', 'Sweeter', () => checkUpdates(true), { icon: 'open' });
      if (native && native.cacheEmpty) add('cache', 'Empty Cache', 'Sweeter', () => emptyCache() && toast('Cache emptied. You’re still signed in.'), { keywords: ['saved posts pictures clear delete'] });
      // Saved searches: the search step, filled in, for a new column.
      for (const q of searchList('searchSaved')) add('ss:' + q, 'Search: ' + q, 'Saved Searches', () => openSearchStep(q), { icon: 'bookmarkOn', keywords: ['saved search ' + q] });
      add('keys', 'Keyboard Shortcuts', 'Sweeter', () => openPrefsTab('keys'), { icon: 'keyboard' });
      add('welcome', 'Welcome to Sweeter', 'Sweeter', openWelcome, { icon: 'sparkle', keywords: ['tour onboarding help'] });
      add('tip', 'Show a Tip', 'Sweeter', () => showTip(false), { icon: 'bulb', keywords: ['tips hint help'] });
      add('mutes', 'Edit Mute Filters', 'Sweeter', () => openPrefsTab('mutes'));
      add('filters', 'Edit Filters', 'Sweeter', () => openPrefsTab('filters'));
      add('xpro', 'Show X Pro', 'Sweeter', () => toggle(false), { keys: '⌥X' });
      add('reload', 'Reload X Pro', 'Sweeter', () => location.reload());
      return out;
    }
    let paletteSeq = 0;
    let paletteToken = 0;
    let palettePending = null;
    let nativePaletteOpen = false;
    const palette = Sweeter.palette ? Sweeter.palette.create({ root: app, icon, commands: paletteCommands, onClose: () => {
      if (!shadow.activeElement) app.focus({ preventScroll: true });
    } }) : null;
    function closePalette() {
      paletteToken = ++paletteSeq;
      nativePaletteOpen = false;
      palettePending = null;
      if (native && native.closePalette) native.closePalette();
      if (palette && palette.isOpen()) palette.close();
    }
    function openPalette() {
      closePop();
      if (native && native.openPalette) {
        const cmds = paletteCommands();
        const token = ++paletteSeq;
        paletteToken = token;
        palettePending = new Map(cmds.map((c) => [c.id, c.run]));
        nativePaletteOpen = true;
        const look = typeof macLook === 'function' ? macLook() : { dark: true, solid: '#4590E6', onAccent: '#FFFFFF' };
        native.openPalette({
          token,
          dark: !!look.dark,
          accent: look.solid || '#4590E6',
          onAccent: look.onAccent || '#FFFFFF',
          commands: cmds.map((c) => ({
            id: c.id,
            title: c.title,
            group: c.group || '',
            keys: c.keys || '',
            icon: c.icon || '',
            enabled: c.enabled !== false,
            danger: !!c.danger,
            keywords: Array.isArray(c.keywords) ? c.keywords : c.keywords ? [String(c.keywords)] : [],
          })),
        });
        return;
      }
      if (!palette) return;
      palette.open();
    }

    // ---------- pop-out windows ----------
    // A column in a window of its own. The window is a blank page Sweeter
    // writes into (never a second X Pro page); it draws the column’s posts
    // as they arrive and sends every action back to this window.
    const popouts = new Map(); // view id -> { w, c, root, list, scroll, title }
    // A reload ends the page that draws them: they close with it.
    window.addEventListener('pagehide', () => {
      for (const rec of popouts.values()) if (!rec.w.closed) rec.w.close();
    });
    async function popOut(c) {
      if (!c) return;
      const old = popouts.get(c.vid);
      if (old && !old.w.closed) return old.w.focus();
      // The Mac app opens a window only right after Sweeter asks for one.
      if (native && native.allowPopup) await native.allowPopup();
      // The name keeps Sweeter’s own scripts out of this window (main.js).
      const w = window.open('', 'sweeter-' + Math.random().toString(36).slice(2, 10), 'popup,width=440,height=860');
      if (!w) return toast('The window didn’t open. Allow pop-up windows for pro.x.com.', 'warn');
      const d = w.document;
      d.open();
      d.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sweeter</title></head><body style="margin:0"></body></html>');
      d.close();
      const st = d.createElement('style');
      st.textContent = Sweeter.css;
      d.head.appendChild(st);
      const root = d.createElement('div');
      root.className = 'app popout' + (native ? ' native' : '');
      d.body.appendChild(root);
      w.addEventListener('blur', () => root.classList.add('inactive'));
      w.addEventListener('focus', () => root.classList.remove('inactive'));
      root.innerHTML = '<section class="col focus"><header class="ch"><span class="cic" hidden></span><span class="ct"></span><span class="cs"></span></header><div class="scroll"><div class="list"></div><div class="foot"></div></div></section><div class="urlbar" hidden aria-hidden="true"></div><div class="htip" hidden role="tooltip"></div>';
      const rec = { w, c, root, list: root.querySelector('.list'), scroll: root.querySelector('.scroll'), title: root.querySelector('.ct'), sub: root.querySelector('.cs'), cic: root.querySelector('.cic'), col: root.querySelector('.col') };
      wireUrlBar(root, root.querySelector('.urlbar'), w);
      wireTooltips(root, root.querySelector('.htip'), w);
      wireMediaDrag(root);
      watchFolds(rec.list, w);
      popouts.set(c.vid, rec);
      root.addEventListener('scroll', onRowScroll, { capture: true, passive: true });
      root.addEventListener('click', (e) => popClick(rec, e));
      root.addEventListener(
        'pointerover',
        (e) => {
          const cell = e.target.closest && e.target.closest('.cell[data-id]');
          if (cell) overCell(cell, e.target);
        },
        { passive: true },
      );
      root.addEventListener('contextmenu', (e) => {
        if (!native || !native.menu) return;
        const raw = e.target;
        const t = raw && raw.nodeType === 3 ? raw.parentElement : raw;
        if (!t || !t.closest) return;
        if (t.closest('textarea, input, select')) return;
        const needsMain = (list, id) => (list || []).some((it) => it && (it.id === id ? !!it.main : it.children && needsMain(it.children, id)));
        const head = t.closest('.col > .ch');
        if (head) {
          e.preventDefault();
          const m = columnMenu(cols.get(c.vid) || c);
          if (!m) return;
          return native.menu({ items: tidy(m.items) }).then((choice) => {
            if (!choice) return;
            if (needsMain(m.items, choice)) showMain();
            m.run(choice);
          });
        }
        if (clickOnSelection(e, d, root, t)) return;
        e.preventDefault();
        const m = menuFor(t, cols.get(c.vid) || c);
        if (!m) return;
        native.menu({ items: tidy(m.items) }).then((choice) => {
          if (!choice || !m.run[choice]) return;
          if (needsMain(m.items, choice)) showMain();
          m.run[choice]();
        });
      });
      root.addEventListener('dblclick', (e) => {
        const cell = e.target.closest('.cell[data-id]');
        const p = cell && postOfCell(cell);
        if (p && cols.get(c.vid)) {
          showMain();
          openDetail(cols.get(c.vid), p);
        }
      });
      w.addEventListener('pagehide', () => popouts.delete(c.vid));
      drawPop(rec);
    }
    // The look follows the main window (skin, accent, size, density).
    function popLook(rec) {
      for (const k of ['skin', 'palette', 'round', 'names', 'media', 'links', 'actions', 'accent', 'contrast', 'black', 'density']) {
        if (app.dataset[k] != null) rec.root.dataset[k] = app.dataset[k];
        else delete rec.root.dataset[k];
      }
      rec.root.setAttribute('style', app.getAttribute('style') || '');
    }
    // A pop-out redraws in its own window’s next frame, once per frame.
    function redrawPop(rec) {
      if (!rec || rec.pending || rec.w.closed) return;
      rec.pending = true;
      rec.w.requestAnimationFrame(() => {
        rec.pending = false;
        drawPop(rec);
      });
    }
    // full: the column's look changed, so every post is built again.
    const redrawPopFor = (vid, full) => {
      const rec = popouts.get(vid);
      if (rec && full) rec.full = true;
      redrawPop(rec);
    };

    function drawPop(rec) {
      if (rec.w.closed) return popouts.delete(rec.c.vid);
      const c = cols.get(rec.c.vid);
      if (!c) {
        rec.list.innerHTML = '';
        rec.root.querySelector('.foot').textContent = 'This column is no longer in the deck.';
        return;
      }
      rec.c = c;
      const s = store.get(c.key);
      if (!s) return;
      popLook(rec);
      rec.title.textContent = titleOf(c.vid);
      rec.sub.textContent = c.sub.textContent;
      rec.cic.hidden = c.cic.hidden;
      rec.cic.innerHTML = c.cic.innerHTML;
      if (c.el.dataset.tint) {
        rec.col.dataset.tint = c.el.dataset.tint;
        rec.col.style.setProperty('--cl', c.el.style.getPropertyValue('--cl'));
        rec.col.style.setProperty('--cd', c.el.style.getPropertyValue('--cd'));
      } else delete rec.col.dataset.tint;
      rec.col.dataset.media = colSettings(c).media;
      rec.w.document.title = titleOf(c.vid) + ' · Sweeter';
      // Scheduled posts aren't blocks: the column's own list.
      if (c.key === 'x:scheduled') {
        const v = scheduledView(c);
        rec.nodes = null;
        rec.list.innerHTML = v.html;
        rec.root.querySelector('.foot').innerHTML = v.foot;
        return;
      }
      // Keep the reader’s place: the first block on screen stays put. At
      // the top the pop-out follows the newest post, except For You.
      const top = follows(c) && rec.scroll.scrollTop <= PIN_SLOP;
      let anchor = null;
      let delta = 0;
      if (!top) {
        for (const n of rec.list.children) {
          if (n.offsetTop + n.offsetHeight > rec.scroll.scrollTop) {
            anchor = n.dataset.key;
            delta = n.offsetTop - rec.scroll.scrollTop;
            break;
          }
        }
      }
      const ctx = { settings: colSettings(c), now: Date.now(), viewer, expanded, originals };
      // The main column’s Find is not the pop-out’s (and its Unread only
      // state is the column’s own, kept off the main column).
      const vis = visibleBlocks(s, Object.assign(Object.create(c), { findPred: null, findNote: null }));
      // Reuse each post's node, as the main column does: only new or changed
      // blocks are built (a redraw used to re-parse the whole column).
      if (!rec.nodes) rec.nodes = new Map();
      const doc = rec.w.document;
      const wanted = new Set();
      let prev = null;
      for (const { b, posts } of vis) {
        wanted.add(b.key);
        const n = posts ? posts.length : 0;
        let node = rec.nodes.get(b.key);
        if (!node || rec.full || node.__b !== b || node.__n !== n) {
          const t = doc.createElement('template');
          t.innerHTML = R.block(b, ctx, posts || (b.kind === 'thread' ? b.posts : null));
          const fresh = t.content.firstElementChild;
          fresh.dataset.key = b.key;
          fresh.__b = b;
          fresh.__n = n;
          if (peek) markPeek(fresh);
          if (node) {
            const at = rowsAt(node);
            node.replaceWith(fresh);
            rowsTo(fresh, at);
          }
          node = fresh;
          rec.nodes.set(b.key, node);
        }
        const next = prev ? prev.nextSibling : rec.list.firstChild;
        if (next !== node) rec.list.insertBefore(node, next);
        prev = node;
      }
      for (const [k, node] of rec.nodes) {
        if (!wanted.has(k)) {
          node.remove();
          rec.nodes.delete(k);
        }
      }
      rec.full = false;
      fitFolds(rec.list);
      // Rebuilt cells start with empty bars: fill the one under the pointer.
      fillActs(rec.list.querySelector('.cell[data-id]:hover'));
      rec.root.querySelector('.foot').textContent = vis.length ? '' : 'No posts here yet.';
      if (anchor) {
        const n = Array.from(rec.list.children).find((x) => x.dataset.key === anchor);
        if (n) rec.scroll.scrollTop = n.offsetTop - delta;
      } else rec.scroll.scrollTop = 0;
      watchTickers(rec.root, true);
    }
    // The main window comes forward (the Mac app raises its window).
    function showMain() {
      if (native && native.show) native.show();
      else window.focus();
    }
    // Repost or Quote, as the main window asks (never a one-click repost).
    function popRepostMenu(rec, anchor, id) {
      const p = findPost(id);
      if (!p) return;
      const d = rec.w.document;
      let m = rec.root.querySelector('.pop');
      if (!m) {
        m = d.createElement('div');
        m.className = 'pop';
        m.setAttribute('role', 'menu');
        rec.root.appendChild(m);
      }
      m.innerHTML = '<button type="button" role="menuitem" data-pcmd="repost">' + icon('repost') + (p.state.reposted ? 'Undo repost' : 'Repost') + '</button><button type="button" role="menuitem" data-pcmd="quote">' + icon('quote') + 'Quote</button>';
      m.dataset.id = id;
      m.hidden = false;
      const r = anchor.getBoundingClientRect();
      m.style.left = Math.max(8, Math.min(rec.w.innerWidth - 180, r.left)) + 'px';
      m.style.top = Math.min(rec.w.innerHeight - 90, r.bottom + 4) + 'px';
    }
    function popClick(rec, e) {
      const t = e.target;
      const nav = t.closest('.mnav');
      if (nav) return stepRow(nav);
      const ref = rec.c.vid;
      const menu = rec.root.querySelector('.pop');
      const pc = t.closest('[data-pcmd]');
      if (menu && !menu.hidden) {
        menu.hidden = true;
        if (pc) {
          e.preventDefault();
          if (pc.dataset.pcmd === 'repost') return doRepost(menu.dataset.id, ref);
          showMain();
          return openCompose('quote', menu.dataset.id, ref);
        }
      }
      // A ticker card or contract address: DexScreener's page (the token
      // card is anchored in the main window, which may be elsewhere).
      const tok = t.closest('.tkc, a.ca');
      if (tok) {
        e.preventDefault();
        return openUrl('https://dexscreener.com/search?q=' + encodeURIComponent(tok.dataset.ca));
      }
      // A scheduled post's Edit and Delete, and Show X Pro: in the main window.
      const sc = t.closest('[data-cmd="sched-open"], [data-cmd="sched-del"], [data-cmd="xpro"]');
      if (sc) {
        e.preventDefault();
        showMain();
        return run(sc.dataset.cmd, sc);
      }
      // Its photo opens as it does in the main column (no post to show it in).
      const sph = t.closest('.cell.sched [data-photo]');
      if (sph) {
        e.preventDefault();
        return openUrl(sph.dataset.photo);
      }
      const cell = t.closest('.cell[data-id]');
      const act = t.closest('[data-act]');
      if (act && act.dataset.act === 'tr') {
        e.preventDefault();
        return switchWords(act);
      }
      if (act && cell) {
        e.preventDefault();
        const id = cell.dataset.id;
        const a = act.dataset.act;
        if (a === 'like') return doLike(id, ref);
        if (a === 'bookmark') return doBookmark(id, ref);
        if (a === 'repost') return popRepostMenu(rec, act, id);
        if (a === 'reply') {
          showMain();
          return openCompose('reply', id, ref);
        }
        if (a === 'copy') return copyText(cell.dataset.url, 'Link copied');
        if (a === 'vote') return doVote(id, ref, Number(act.dataset.i));
        if (a === 'more-text') {
          if (expanded.has(id)) expanded.delete(id);
          else expanded.add(id);
          const own = cell.closest('[data-key]');
          if (own) own.__b = null;
          return drawPop(rec);
        }
        return openUrl(cell.dataset.url);
      }
      // Photos and videos open in the main window’s viewer.
      const media = t.closest('[data-photo], [data-video]');
      const p = cell && findPost(cell.dataset.id);
      if (media && p && media.dataset.i != null) {
        e.preventDefault();
        showMain();
        return openLightbox(p, Number(media.dataset.i) || 0);
      }
      // Links open in the browser by themselves (target=_blank).
    }

    // ---------- layouts ----------

    function layoutData() {
      const d = {};
      for (const k of LAYOUT_KEYS) d[k] = JSON.parse(JSON.stringify(settings[k] == null ? DEFAULTS[k] : settings[k]));
      return d;
    }
    // Only known keys, each of the type it should be.
    const str = (x) => typeof x === 'string' && x.length > 0 && x.length < 400;
    const strs = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max && a.every(str);
    const ITEM_OK = {
      merges: (r) => r && str(r.id) && r.id.startsWith('m:') && strs(r.srcs, 2, 5) && (r.anchor == null || str(r.anchor)),
      views: (v) => v && str(v.id) && v.id.startsWith('v:') && str(v.src) && (v.col == null || str(v.col)),
      groups: (g) => g && str(g.id) && g.id.startsWith('g:') && str(g.name) && strs(g.vids, 0, 200) && (g.deck == null || str(g.deck)),
    };
    function cleanLayout(d) {
      if (!d || typeof d !== 'object') return null;
      const out = {};
      for (const k of LAYOUT_KEYS) {
        if (!(k in d)) continue;
        const want = DEFAULTS[k];
        let v = d[k];
        if (!(Array.isArray(want) ? Array.isArray(v) : typeof want === 'object' ? v && typeof v === 'object' && !Array.isArray(v) : typeof v === typeof want)) continue;
        // Each entry is checked too; one that is not whole is dropped.
        if (ITEM_OK[k]) v = v.filter(ITEM_OK[k]);
        out[k] = v;
      }
      return Object.keys(out).length ? out : null;
    }
    function applyLayout(d) {
      const before = layoutData();
      Object.assign(settings, JSON.parse(JSON.stringify(d)));
      try {
        applySettings();
        mergeCopies.clear();
        remap(true);
      } catch (e) {
        // Never keep a layout Sweeter cannot draw.
        Object.assign(settings, before);
        persist();
        applySettings();
        remap(true);
        toast('That layout can’t be used here. Nothing changed.', 'warn');
        return;
      }
      persist();
      for (const c of cols.values()) {
        buildPreds(c);
        paintFilterUI(c);
        applyWidth(c);
        applyLook(c);
        c.title.textContent = titleOf(c.vid);
        c.full = true;
        renderColumn(c, false);
      }
      renderTabs();
      reportState();
    }
    function saveLayout() {
      askText('Name this layout', '', saveLayoutNamed);
    }
    function saveLayoutNamed(name) {
      const rest = (settings.layouts || []).filter((l) => l.name !== name);
      settings.layouts = rest.concat([{ name, at: Date.now(), data: layoutData() }]);
      persist();
      toast('Layout “' + name + '” saved');
    }
    function deleteLayout(name) {
      settings.layouts = (settings.layouts || []).filter((l) => l.name !== name);
      persist();
    }
    function restoreLayout(name) {
      const l = (settings.layouts || []).find((x) => x.name === name);
      const d = l && cleanLayout(l.data);
      if (!d) return;
      const before = layoutData();
      applyLayout(d);
      showUndo('Layout “' + name + '” restored', () => applyLayout(before), 8000);
    }
    const layoutFile = () => ({ name: 'Sweeter layout ' + new Date().toISOString().slice(0, 10) + '.json', text: JSON.stringify({ sweeterLayout: 1, version, exported: new Date().toISOString(), settings: layoutData() }, null, 2) });
    function exportLayout() {
      const { name, text } = layoutFile();
      if (native && native.save) return native.save({ name, text });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = name;
      shadow.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    // A layout file's text: applied, with Undo; or why not.
    function importLayoutText(t) {
      let j = null;
      try {
        j = JSON.parse(t);
      } catch (e) {}
      const d = j && j.sweeterLayout === 1 ? cleanLayout(j.settings) : null;
      if (!d) return 'That file isn’t a Sweeter layout.';
      const before = layoutData();
      applyLayout(d);
      showUndo('Layout imported', () => applyLayout(before), 8000);
      return '';
    }
    function importLayout() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.addEventListener('change', () => {
        const f = input.files && input.files[0];
        if (!f) return;
        f.text().then((t) => {
          const m = importLayoutText(t);
          if (m) toast(m, 'warn');
        });
      });
      input.click();
    }

    // ---------- Settings (native SettingsWindow.swift) ----------
    const optName = (o) => (o ? o[2] || o[1] : '');
    const sizedMode = () => [settings.media, ...Object.values(settings.colMedia || {})].find((m) => m === 'full' || m === 'cropped') || '';
    const rowIdle = (r) => r.k === 'size' && !sizedMode();
    const rowHere = (r) => !(r.whole && native && native.second);

    function expiry(r) {
      if (!r.expires) return 'Forever';
      const d = Math.max(0, r.expires - Date.now());
      if (d < 3600e3) return Math.ceil(d / 60e3) + 'm left';
      if (d < 86400e3) return Math.ceil(d / 3600e3) + 'h left';
      return Math.ceil(d / 86400e3) + 'd left';
    }

    function describe(f) {
      const parts = [];
      if (f.include) parts.push('with ' + f.include);
      if (f.exclude) parts.push('without ' + f.exclude);
      const rs = (f.rules || []).map((r) => (r.not ? 'no ' : '') + ((XF.CRITERIA.find((x) => x[0] === r.k) || [0, r.k])[1]).toLowerCase());
      if (rs.length) parts.push(rs.join(f.match === 'any' ? ' or ' : ' and '));
      const least = XF.mins(f);
      const at = XF.MINS.filter(([k]) => least[k]).map(([k, word]) => least[k].toLocaleString() + ' ' + word);
      if (at.length) parts.push('at least ' + at.join(', '));
      const ls = XF.langs(f.langs);
      if (ls.length) parts.push('in ' + ls.join(', '));
      return parts.join(' · ') || 'Every post';
    }

    function filtersHint() {
      const quick = XF.QUICK.map((f, i) => h(f.name) + ' <kbd>⌥' + (i + 1) + '</kbd>').join(', ');
      return 'A filter shows only some of a column’s loaded posts. Click the funnel in a column header, or press <kbd>⌥1</kbd> to <kbd>⌥9</kbd> for the selected column; <kbd>⌥0</kbd> turns them all off. With several on, a post must match all of them. Built in: ' + quick + '. Your own can also ask for at least so many likes, reposts, or replies, or for some languages.';
    }
    const MUTES_HINT = 'Keywords, <kbd>/regex/</kbd>, <kbd>@user</kbd>, <kbd>#hashtag</kbd>, or <kbd>via:Client</kbd>. Separate several with commas. Mutes hide posts in Home, lists, and searches, and fold replies in conversations (Settings ▸ General ▸ Reply spam). Words and regexes also check image descriptions, poll choices, link card titles, Article titles, and the post a post quotes; @user and #hashtag check the quoted post too.';
    const MUTE_NOTES_NOTE = 'A like, repost, or follow from a muted account, or on a muted post, is hidden. Tweetbot left notifications alone.';
    const LAYOUTS_HINT = 'A layout is Sweeter’s own arrangement: views, merged columns, groups, widths, filters, titles, icons, colors, media and the column layout. X Pro’s decks and columns stay as they are, so a layout fits the decks it was made with.';

    function muteHits() {
      const out = new Map();
      if (!rules.length) return out;
      const tests = rules.map((r) => [r.id, Sweeter.mutes.compile([r])]);
      const seen = new Set();
      for (const s of store.all()) {
        if (s.kind === 'notifications' || s.kind === 'people') continue;
        for (const b of s.sorted) {
          for (const p of b.kind === 'post' ? [b.post] : b.kind === 'thread' ? b.posts : []) {
            if (!p || p.unavailable || seen.has(p.id)) continue;
            seen.add(p.id);
            for (const [id, t] of tests) if (t(p)) out.set(id, (out.get(id) || 0) + 1);
          }
        }
      }
      return out;
    }

    function openPrefsTab(tab) {
      closePop();
      if (native && native.openSettings) native.openSettings(tab || '');
    }

    // A custom filter, new (no id) or edited: saved, or why not.
    function storeFilter(e) {
      const rs = (Array.isArray(e.rules) ? e.rules : []).filter((r) => r && XF.CRITERIA.some((c) => c[0] === r.k)).map((r) => ({ k: r.k, not: !!r.not }));
      const f = { id: e.id || 'f:' + Date.now().toString(36), name: String(e.name || '').trim() || 'Filter ' + (custom.length + 1), include: String(e.include || '').trim(), exclude: String(e.exclude || '').trim(), match: e.match === 'any' ? 'any' : 'all', rules: rs };
      const least = XF.mins(e);
      if (Object.keys(least).length) f.min = least;
      const typed = String(e.langs || '').trim();
      const ls = XF.langs(typed);
      if (typed && !ls.length) return 'Use X’s language codes, like en or ja.';
      if (ls.length) f.langs = ls.join(', ');
      if (!f.include && !f.exclude && !rs.length && !f.min && !f.langs) return 'Add words, a rule, a count, or a language first.';
      custom = e.id && custom.some((x) => x.id === e.id) ? custom.map((x) => (x.id === f.id ? f : x)) : custom.concat([f]);
      filtersChanged();
      toast('Saved “' + f.name + '”');
      return '';
    }
    function deleteFilter(id) {
      custom = custom.filter((f) => f.id !== id);
      filtersChanged();
    }

    function filtersChanged() {
      save({ filters: custom });
      // A deleted filter is off everywhere.
      const known = new Set(XF.all(custom).concat(XF.NOTE_QUICK || []).map((f) => f.id));
      const next = {};
      for (const [k, v] of Object.entries(settings.colFilters || {})) next[k] = v.filter((x) => known.has(x));
      settings.colFilters = next;
      persist();
      for (const c of cols.values()) {
        buildPreds(c);
        paintFilterUI(c);
        renderColumn(c, false);
      }
      reportState();
    }

    function openPrefs() {
      openPrefsTab('');
    }

    // from: what changed it, for the log (text size only).
    function setOne(key, val, from, deferPersist) {
      if (key === 'soundEffects' && val && !settings.soundEffects && native && native.sound) native.sound('postSent');
      if (key === 'fontSize' && val !== settings.fontSize && native && native.log) native.log('text size ' + settings.fontSize + ' to ' + val + ' (' + (from || 'Settings') + ')');
      if (key === 'skin' || key === 'theme' || key === 'accent' || key === 'contrast' || key === 'pureBlack') {
        app.classList.add('switching');
        requestAnimationFrame(() => requestAnimationFrame(() => app.classList.remove('switching')));
      }
      // Text size and density pick the avatar size: redraw when it flips.
      const avBefore = R.avatarSmall(settings);
      // New heights above the post being read would push it away.
      const places = key === 'mediaSize' ? readingPlaces() : null;
      settings[key] = val;
      applySettings();
      if (places) {
        for (const rec of popouts.values()) if (!rec.w.closed) popLook(rec);
        places();
        // Which rows still have more to see (batch reads before writes).
        const roots = [app, ...[...popouts.values()].filter((rec) => !rec.w.closed).map((rec) => rec.root)];
        const marks = [];
        for (const root of roots) {
          for (const el of root.querySelectorAll('.media.row[data-at]')) {
            const row = el.querySelector('.mrow');
            if (!row) continue;
            const end = row.scrollWidth - row.clientWidth;
            marks.push([el, end <= 2 ? 'none' : row.scrollLeft <= 2 ? 'start' : row.scrollLeft >= end - 2 ? 'end' : 'mid']);
          }
        }
        for (const [el, state] of marks) el.dataset.at = state;
      }
      if (deferPersist) persistSoon();
      else persist();
      if (REBUILD.has(key) || R.avatarSmall(settings) !== avBefore) rebuildAll();
      if (key === 'translations') refreshReader();
      if (key === 'fit' || key === 'snap' || key === 'alertsMuted') reportState();
      if (key === 'tips' && !val) signal('tipsOff');
      if (key === 'telemetry' && native && native.telemetry) native.telemetry(!!val);
      if (key === 'menuBar' && native && native.menuBar) native.menuBar(!!val);
      if (key === 'updateCheck' && native && native.updates) askUpdates('set', { checks: !!val });
      if (key === 'updateInstall' && native && native.updates) askUpdates('set', { installs: !!val });
      if (key === 'composeCards') queueCard();
      if (key === 'savePosts') {
        if (!val) dropSaved(true);
        else {
          keepDirty = true;
          keepPosts();
        }
      }
      if (key === 'atFollows' && !val) {
        for (const me of Object.keys(followLists)) delete followLists[me];
        clearTimeout(followsTimer);
        save({ follows: '' });
        atKnown = null;
      }
      if (key === 'xDrafts') {
        remap(true);
        renderDrafts();
      }
    }

    // Mutes from text (commas between several) for a duration: { ok, msg }.
    function addMuteText(text, dur) {
      const added = [];
      for (const tok of String(text || '').split(',')) {
        const r = Sweeter.mutes.parse(tok, DURATION_LABEL[dur] ? dur : 'forever');
        if (r) added.push(r);
      }
      if (!added.length) return { ok: false, msg: 'Nothing to mute. Check the pattern.' };
      rules = rules.concat(added);
      mutesChanged();
      return { ok: true, msg: added.length === 1 ? 'Muted ' + Sweeter.mutes.label(added[0]) : 'Added ' + added.length + ' mute filters' };
    }
    function deleteMute(id) {
      rules = rules.filter((r) => r.id !== id);
      mutesChanged();
    }

    function mutesChanged() {
      pushPrefs();
      if (peek && !rules.some((r) => r.id === peek.id)) peek = null;
      compileMatch();
      paintPeekBar();
      save({ mutes: rules });
      rebuildAll();
    }

    // ---------- what a mute hides ----------
    // Settings ▸ Mutes ▸ Show lifts one mute for a moment: what it hides
    // comes back in its columns, each post marked with the mute, under a
    // bar that names it, until Hide Again (or the mute is removed).
    function compileMatch() {
      const live = peek ? rules.filter((r) => r.id !== peek.id) : rules;
      match = Sweeter.mutes.compile(live);
      noteMatch = Sweeter.mutes.compileNote ? Sweeter.mutes.compileNote(live) : null;
    }
    function peekMute(id) {
      const r = rules.find((x) => x.id === id);
      if (!r) return;
      peek = { id, label: Sweeter.mutes.label(r), test: Sweeter.mutes.compile([r]) };
      compileMatch();
      paintPeekBar();
      rebuildAll();
    }
    function endPeek() {
      if (!peek) return;
      peek = null;
      compileMatch();
      paintPeekBar();
      rebuildAll();
    }
    function paintPeekBar() {
      const bar = shadow.querySelector('.peekbar');
      bar.hidden = !peek;
      if (peek) bar.querySelector('.peek-t').textContent = 'Showing what “' + peek.label + '” hides';
    }
    // The posts in a freshly built node that the lifted mute matches.
    function markPeek(node) {
      const cells = node.matches('.cell[data-id]') ? [node] : Array.from(node.querySelectorAll('.cell[data-id]'));
      for (const cell of cells) {
        const p = findPost(cell.dataset.id);
        const main = cell.querySelector(':scope > .main');
        if (!p || !main || !peek.test(p)) continue;
        cell.classList.add('peeked');
        main.dataset.peek = 'Muted: ' + peek.label;
      }
    }

    // ---------- the Mac app's Settings window ----------
    // In the Mac app Settings is a native window (SettingsWindow.swift) that
    // draws the same rows. It reads prefsSnapshot(), changes things through
    // prefsDo(), and while it is open every change here is pushed to it.
    const plain = (html) => {
      const t = document.createElement('template');
      t.innerHTML = html;
      return t.content.textContent;
    };
    const prefRowList = () => [].concat(PREF_ROWS.general, PREF_ROWS.media, PREF_ROWS.extras).filter((r) => r.key && rowHere(r));
    function prefsSnapshot() {
      const hits = muteHits();
      const values = { muteNotes: !!settings.muteNotes };
      for (const r of prefRowList()) values[r.key] = settings[r.key];
      const n0 = XF.QUICK.length;
      // The Mac window draws the same pictures: a card's comes after its
      // names, and a size's are one for each step.
      const keep = (rows) => rows.filter((r) => rowHere(r) && !rowIdle(r)).map((r) =>
        r.k === 'tiles' ? Object.assign({}, r, { opts: r.opts.map((o) => [o[0], o[1], optName(o), Sweeter.art(r.key, o[0])]), color: Sweeter.ART_COLOR.has(r.key) })
        : r.k === 'size' ? Object.assign({}, r, { arts: Array.from({ length: Math.round((r.max - r.min) / r.step) + 1 }, (_, i) => Sweeter.sizeArt((r.min + i * r.step) / 100, sizedMode())) })
        : r);
      return {
        version,
        values,
        rows: { general: keep(PREF_ROWS.general), media: keep(PREF_ROWS.media), extras: keep(PREF_ROWS.extras) },
        accents: ACCENTS.map(([id, name, light]) => ({ id, name, color: id === 'system' ? '' : light })),
        hints: { filters: plain(filtersHint()), mutes: plain(MUTES_HINT), muteNotes: MUTE_NOTES_NOTE, layouts: LAYOUTS_HINT },
        filters: custom.map((f, i) => ({ id: f.id, name: f.name, desc: describe(f), key: n0 + i < 9 ? '⌥' + (n0 + i + 1) : '', include: f.include || '', exclude: f.exclude || '', match: f.match === 'any' ? 'any' : 'all', rules: (f.rules || []).map((r) => ({ k: r.k, not: !!r.not })), min: XF.mins(f), langs: XF.langs(f.langs).join(', ') })),
        criteria: XF.CRITERIA,
        mutes: rules.map((r) => ({ id: r.id, label: Sweeter.mutes.label(r), expiry: expiry(r), hits: hits.get(r.id) || 0 })),
        durations: Object.entries(DURATION_LABEL),
        layouts: (settings.layouts || []).map((l) => ({ name: l.name, date: new Date(l.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) })),
        // [keys as shown, what they do, the default key a person may move].
        keys: keyListShown(),
      };
    }
    function pushPrefs() {
      if (!prefsWatch || prefsPush || !native || !native.prefsChanged) return;
      prefsPush = setTimeout(() => {
        prefsPush = 0;
        if (prefsWatch) native.prefsChanged(JSON.stringify(prefsSnapshot()));
      }, 30);
    }
    // One change from the window. Returns JSON: { ok, msg } (msg: what
    // happened, or why not), or the snapshot, or a layout file to save.
    function prefsDo(op, arg) {
      const a = arg == null ? {} : arg;
      const ok = (msg) => JSON.stringify({ ok: true, msg: msg || '' });
      const no = (msg) => JSON.stringify({ ok: false, msg });
      switch (op) {
        case 'watch':
          prefsWatch = !!arg;
          return ok();
        case 'snapshot':
          return JSON.stringify(prefsSnapshot());
        case 'set': {
          if (a.key === 'muteNotes') return setOne('muteNotes', !!a.value), ok();
          const r = prefRowList().find((x) => x.key === a.key);
          if (!r) return no('Unknown setting.');
          let v = a.value;
          if (r.k === 'check') v = !!v;
          else if (r.k === 'range' || r.k === 'size') v = Math.min(r.max, Math.max(r.min, Math.round(Number(v) / r.step) * r.step));
          else if ((r.k === 'select' || r.k === 'tiles') && !r.opts.some((o) => o[0] === v)) return no('Unknown value.');
          else if (r.k === 'swatches' && !ACCENTS.some((x) => x[0] === v)) return no('Unknown value.');
          else if (r.k === 'browser' && (typeof v !== 'string' || !/^[\w.-]{0,200}$/.test(v))) return no('Unknown value.');
          setOne(a.key, v, 'Settings window');
          return ok();
        }
        case 'run':
          if (a === 'check-updates') checkUpdates(true);
          else if (a === 'tip-show') showTip(false);
          else if (a === 'cache-empty') return emptyCache() ? ok('Emptied') : no('Unknown command.');
          else return no('Unknown command.');
          return ok();
        case 'filter-save': {
          const m = storeFilter(a);
          return m ? no(m) : ok();
        }
        case 'filter-delete':
          deleteFilter(String(a));
          return ok();
        case 'mute-add': {
          const m = addMuteText(a.text, a.dur);
          return m.ok ? ok(m.msg) : no(m.msg);
        }
        case 'mute-delete':
          deleteMute(String(a));
          return ok();
        case 'mute-show':
          peekMute(String(a));
          return ok();
        // The Mac app's Keyboard pane: a key moved, or every key back.
        case 'key-set': {
          const def = String((a && a.def) || '');
          const to = normKey(String((a && a.to) || ''));
          const why = keyProblem(def, to);
          if (why) return no(why);
          setKey(def, to);
          return ok(to === def ? '“' + def + '” is back to itself' : '“' + to + '” now does what “' + def + '” did');
        }
        case 'key-reset':
          settings.keyMap = {};
          persist();
          return ok('Every key is back to its own');
        case 'layout-save': {
          const name = String(a).trim().slice(0, 40);
          if (!name) return no('Name the layout first.');
          saveLayoutNamed(name);
          return ok('Layout “' + name + '” saved');
        }
        case 'layout-restore':
          restoreLayout(String(a));
          return ok();
        case 'layout-delete':
          deleteLayout(String(a));
          return ok();
        case 'layout-export':
          return JSON.stringify(layoutFile());
        case 'layout-import': {
          const m = importLayoutText(String(a));
          return m ? no(m) : ok('Layout imported');
        }
      }
      return no('Unknown request.');
    }

    // ---------- keyboard ----------

    let chord = null;
    let chordTimer = 0;

    // ---------- your own keys ----------
    // The single keys a person may move (Settings ▸ Keyboard), each by its
    // default key. settings.keyMap holds the moved ones: default → new.
    // The chord keys (c, g, d), digits, and f (X Pro's like) stay put.
    const REBIND = { j: 'next post', k: 'previous post', l: 'like', t: 'repost', r: 'reply', b: 'bookmark', u: 'mute', x: 'block', n: 'new post', s: 'copy link', o: 'open', p: 'Picture in Picture', '.': 'newest posts', '/': 'find', '?': 'the key list', ',': 'Settings' };
    const keyMap = () => (settings.keyMap && typeof settings.keyMap === 'object' ? settings.keyMap : {});
    // The default key a pressed key stands for: itself, the one moved to it,
    // or null when its own command moved to another key.
    function keyOf(pressed) {
      const m = keyMap();
      for (const def in m) if (m[def] === pressed && REBIND[def]) return def;
      return REBIND[pressed] && m[pressed] && m[pressed] !== pressed ? null : pressed;
    }
    // A letter is kept as its lowercase key, as the defaults are (Shift or
    // Caps Lock while recording shouldn't make it a capital).
    const normKey = (k) => (typeof k === 'string' && /^[A-Za-z]$/.test(k) ? k.toLowerCase() : k);
    // Keys Sweeter reads before the movable ones: the chords, X Pro's like,
    // the column keys [ ], and the reader's and viewer's size keys.
    const KEY_HELD = ['c', 'g', 'd', 'f', '[', ']', '-', '_', '=', '+'];
    function keyProblem(def, now) {
      if (!REBIND[def]) return 'That key can’t be changed.';
      now = normKey(now);
      if (typeof now !== 'string' || Array.from(now).length !== 1 || /\s/.test(now)) return 'Press one key, a letter or a sign.';
      if (/^[0-9]$/.test(now) || KEY_HELD.includes(now)) return '“' + now + '” stays Sweeter’s own.';
      for (const d in REBIND) if (d !== def && (keyMap()[d] || d) === now) return '“' + now + '” is already ' + REBIND[d] + '.';
      return null;
    }
    function setKey(def, now) {
      const m = Object.assign({}, keyMap());
      if (now === def) delete m[def];
      else m[def] = now;
      settings.keyMap = m;
      persist();
    }
    // The Keyboard list as it is now: moved keys shown, and each row that
    // holds one movable key names it (the third item).
    function keyListShown() {
      const m = keyMap();
      return KEY_LIST.map(([keys, d]) => {
        const groups = keys.split(/\s{2}/);
        if (['c', 'g', 'd'].includes(groups[0])) return [keys, d, ''];
        let def = '';
        const shown = groups.map((g) => (/[⌘⌥⇧⌃]/.test(g) ? g : g.split(' ').map((x) => {
          if (!REBIND[x]) return x;
          def = def ? '-' : x;
          return m[x] || x;
        }).join(' '))).join('  ');
        return [shown, d, def === '-' ? '' : def];
      });
    }
    function handleKey(e) {
      if (palette && palette.isOpen()) return palette.handleKey(e) || e.key.length === 1;
      if (e.altKey && e.code === 'KeyX') {
        toggle();
        return true;
      }
      if (e.metaKey && e.shiftKey && e.code === 'KeyP') {
        openPalette();
        return true;
      }
      if (!settings.visible) return false;
      // The welcome: arrows step, Esc closes; Return and Space press the
      // focused button.
      if (!wcBack.hidden) {
        if (e.key === 'Escape') closeWelcome(false);
        else if (e.key === 'ArrowRight') stepWelcome(1);
        else if (e.key === 'ArrowLeft') stepWelcome(-1);
        else return false;
        return true;
      }
      if (!askBack.hidden || !ovBack.hidden || !ipBack.hidden || !ntBack.hidden) {
        if (e.key === 'Escape') {
          if (!ntBack.hidden) closeNotify();
          else if (!askBack.hidden) closeAsk();
          else if (!ipBack.hidden) closePicker(false);
          else closeOverview();
          return true;
        }
        return false;
      }
      if (!addBack.hidden) {
        if (e.key === 'Escape') {
          if (addState && addState.step !== 'menu' && addState.step !== 'busy') run('add-back', addBack);
          else closeAddSheet();
          return true;
        }
        return false;
      }
      // The confirm bar: Return confirms, Esc cancels.
      if (!utoast.hidden && utoast.querySelector('[data-cmd="utoast-no"]')) {
        if (e.key === 'Escape') {
          utoastNo();
          return true;
        }
        if (e.key === 'Enter') {
          utoastYes();
          return true;
        }
      }
      if (!rdBack.hidden && pop.hidden && !lb && !cmpHere()) return readerKey(e);
      if (!profBack.hidden && pop.hidden && !lb) {
        if (e.key === 'Escape' || (e.metaKey && e.key.toLowerCase() === 'w')) {
          if (prof && prof.confirm) {
            prof.confirm = null;
            renderProfile();
          } else if (e.key === 'Escape' && prof && prof.list) closePeople();
          else closeProfile();
          return true;
        }
        return false;
      }
      if (!pop.hidden) {
        const items = Array.from(pop.querySelectorAll('button:not([disabled])'));
        const i = items.indexOf(shadow.activeElement);
        if (e.key === 'Escape') closePop();
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
        else if (e.key === 'Enter' || e.key === ' ') (items[i] || items[0]).click();
        else if (e.key === 't' && pop.dataset.kind === 'repost') items[0].click();
        else if (e.altKey && /^Digit[0-9]$/.test(e.code) && pop.dataset.kind === 'filter') {
          closePop();
          filterByNumber(cols.get(pop.dataset.vid), Number(e.code.slice(5)), true);
        } else return false;
        return true;
      }
      if (cmpHere()) {
        if (e.key === 'Escape') {
          if (!gifEl.hidden) closeGifs(true);
          else if (!emoEl.hidden) closeEmoji(true);
          else if (!cmpDesc.hidden) closeDesc(true);
          else if (!cmpDl.hidden) closeDraftList();
          else askClose();
          return true;
        }
        if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
          saveDraftNow();
          return true;
        }
        return false;
      }
      if (lb) {
        if (e.key === 'ArrowRight') stepLightbox(1);
        else if (e.key === 'ArrowLeft') stepLightbox(-1);
        else if (e.key === 'Escape' || e.key === ' ') closeLightbox();
        else if (keyOf(e.key) === 'p') lbPip();
        else if (e.key === '=' || e.key === '+') lbZoomBy(1.5);
        else if (e.key === '-') lbZoomBy(1 / 1.5);
        else if (e.key === '0') lbFitNow(true);
        else if (e.key === '1' && lb.nw) lbZoomBy(1 / lb.s);
        return true;
      }
      // Two-key chords, X Pro’s own column keys, run in Sweeter only (never
      // forwarded: X Pro’s single keys act on its own selected post).
      if (chord) {
        const pre = chord;
        chord = null;
        clearTimeout(chordTimer);
        // The hint toast goes; an outcome toast below may replace it.
        if (toastEl.textContent.startsWith(pre + ': ')) toastEl.hidden = true;
        const list = shown();
        if (pre === 'c') {
          if (e.key === 'n') openAddSheet();
          else if (e.key === 'Backspace' || e.key === 'Delete') {
            if (focusCol()) removeColumnAsk(focusVid, true);
          } else if (e.key === 'u') {
            if (!undoRemove()) toast('Nothing to undo.', 'info');
          } else if (e.key === 'o') {
            const fc = focusCol();
            if (fc) showColumnMenu(fc, fc.el.querySelector('.cmenu'));
          } else if (e.key === 'd') {
            // X Pro's “Duplicate column”: Make a Copy in X Pro.
            const fc = focusCol();
            const m = fc && columnMenu(fc);
            const it = m && m.items.find((x) => x && x.id === 'xcopy');
            if (it && it.enabled !== false) m.run('xcopy');
            else if (fc) toast('X Pro can’t copy this column.', 'info');
          } else if (e.key === 'r') {
            toast('Move a column with ⌥⌘← and ⌥⌘→, or drag it by its title.', 'info');
          } else if (/^[0-9]$/.test(e.key)) {
            const m = e.key === '0' ? list[list.length - 1] : list[Number(e.key) - 1];
            if (m) goCol(m.vid);
          }
        } else if (pre === 'd') {
          if (/^[0-9]$/.test(e.key)) deckByNumber(Number(e.key));
          else if (e.key === 'n') deckAction('new');
          else if (e.key === 'e') deckAction('edit');
          else if (e.key === 'm') deckAction('manage');
        } else if (pre === 'g') {
          // X Pro's own g keys. Those that name a page go there; the rest
          // go to the first such column (hidden ones count: going shows them).
          if (e.key === 'p') {
            paintMe();
            if (viewer && viewer.handle) openProfile(viewer.handle);
            else toast('X Pro hasn’t shown which account is signed in yet.', 'info');
            return true;
          }
          if (e.key === 's') return openPrefs(), true;
          if (e.key === 'd') return openPrefsTab('general'), true;
          if (e.key === 'm') return openUrl('https://x.com/i/chat'), true;
          // Drafts, X's too, are in the compose window's Drafts list.
          if (e.key === 'f' && settings.xDrafts !== false) return showDraftList(), true;
          const kindOf = (x) => (store.get(x.key) || {}).kind;
          const place = (type) => (x) => x.key === 'x:' + type || x.key.startsWith('x:' + type + ':');
          const want = {
            h: (x) => x.key === 'home',
            n: (x) => /^notifications:(all|priority|verified)$/.test(x.key),
            r: (x) => x.key === 'mentions',
            b: (x) => x.key === 'bookmarks',
            i: (x) => kindOf(x) === 'list',
            l: (x) => kindOf(x) === 'likes',
            e: place('explore'),
            f: place('drafts'),
            t: place('scheduled'),
            g: place('grok'),
          }[e.key];
          const m = want ? layout.filter((x) => !removing.has(x.vid)).find(want) : null;
          if (m) goCol(m.vid);
          else toast('No such column in this deck.', 'info');
        }
        return true;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'c' || e.key === 'g' || e.key === 'd')) {
        chord = e.key;
        clearTimeout(chordTimer);
        chordTimer = setTimeout(() => (chord = null), 1200);
        toast({ c: 'c: n add · ⌫ remove · u undo · o menu · d copy · 1–9 go', g: 'g: h Home · n Notifications · r Mentions · i List · b Bookmarks · l Likes · e Explore · f Drafts · t Scheduled · p Profile · s Settings · m Chat', d: 'd: 1–9 deck · n new · e edit · m manage' }[e.key], 'keyboard');
        return true;
      }
      if (e.metaKey && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const fc = focusCol();
        if (fc && !fc.view) moveBy(fc, e.key === 'ArrowLeft' ? -1 : 1);
        return true;
      }
      if (e.metaKey && e.altKey && /^Digit[1-9]$/.test(e.code)) {
        deckByNumber(Number(e.code.slice(5)));
        return true;
      }
      if (e.metaKey && e.ctrlKey && /^Digit[0-9]$/.test(e.code)) {
        groupByNumber(Number(e.code.slice(5)));
        return true;
      }
      if (!e.metaKey && !e.ctrlKey && (e.key === ']' || e.key === '[')) {
        moveCol(e.key === ']' ? 1 : -1);
        return true;
      }
      if (e.metaKey && e.altKey && e.code === 'KeyN') {
        openAddSheet();
        return true;
      }
      if (e.metaKey && !e.altKey && !e.ctrlKey && e.code === 'KeyJ') {
        nextUnread(e.shiftKey ? -1 : 1);
        return true;
      }
      if (e.metaKey && e.altKey && e.code === 'KeyK') {
        clearAll();
        return true;
      }
      if (e.metaKey && e.altKey && (e.key === 'Backspace' || e.key === 'Delete')) {
        if (focusCol()) removeColumnAsk(focusVid, true);
        return true;
      }
      // ⌥1 to ⌥9: the filters in menu order; ⌥0 turns them off (Ivory).
      if (e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[0-9]$/.test(e.code)) {
        filterByNumber(focusCol(), Number(e.code.slice(5)), true);
        return true;
      }
      if (e.altKey && e.code === 'KeyT') {
        const sp = selectedPost();
        if (sp) openCompose('quote', sp.id, sp.key);
        return true;
      }
      if (e.metaKey || e.ctrlKey) {
        if (e.metaKey && e.key.toLowerCase() === 'k') {
          markAllRead(focusCol());
          return true;
        }
        if (e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'f') return openFind(focusCol()), true;
        if (e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'g') {
          const fc = focusCol();
          if (fc && fc.el.classList.contains('finding')) return findStep(e.shiftKey ? -1 : 1), true;
          return false;
        }
        if (e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'e') {
          return findSelection();
        }
        if (e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'c') {
          if (selectedTextString() || overlayOpen()) return false;
          const sp = selectedPost();
          if (!sp) return false;
          const p = findPost(sp.id);
          const txt = p ? wordsOf(p).plain.trim() : '';
          if (txt) return copyText(txt, 'Text copied'), true;
          const url = (p && p.url) || sp.cell.dataset.url;
          if (url) return copyText(url, 'Link copied'), true;
          return false;
        }
        if (e.metaKey && e.key === 'ArrowUp') return toEdge(false), true;
        if (e.metaKey && e.key === 'ArrowDown') return toEdge(true), true;
        return false;
      }
      // Your own keys (Settings ▸ Keyboard): a key moved elsewhere does
      // nothing, and its new key does what it did.
      const key = keyOf(e.key);
      if (key === null) return false;
      if (['Enter', 'ArrowRight', 'l', 'f', 't', 'r', 'b', 'p', 'u', 'x', 's'].includes(key)) {
        const fc = focusCol();
        if (fc && fc.saved && savedCell(rootOf(fc).querySelector('.cell.sel'))) return notYet(), true;
      }
      switch (key) {
        case 'j':
        case 'ArrowDown':
          move(1);
          return true;
        case 'k':
        case 'ArrowUp':
          move(-1);
          return true;
        case 'Tab':
          moveCol(e.shiftKey ? -1 : 1);
          return true;
        case ' ':
          page(e.shiftKey ? -1 : 1);
          return true;
        case 'PageDown':
          page(1);
          return true;
        case 'PageUp':
          page(-1);
          return true;
        case 'Home':
          toEdge(false);
          return true;
        case 'End':
          toEdge(true);
          return true;
        case 'Enter':
        case 'ArrowRight': {
          // Tweetbot’s → “View Details”: the conversation, in this column.
          const sp = selectedPost();
          const p = sp && findPost(sp.id);
          if (p) openDetail(sp.c, p);
          return true;
        }
        case 'ArrowLeft':
        case 'Backspace': {
          const c = focusCol();
          if (c && c.detail) goBack(c);
          return true;
        }
        case 'o':
          openSelected();
          return true;
        case 'l':
        case 'f': {
          const sp = selectedPost();
          if (sp) doLike(sp.id, sp.key);
          return true;
        }
        case 't': {
          const sp = selectedPost();
          const btn = sp && sp.cell.querySelector('[data-act="repost"]');
          if (sp) showRepostMenu(btn && btn.offsetParent ? btn : sp.cell, sp.id, sp.key);
          return true;
        }
        case 'r': {
          const sp = selectedPost();
          if (sp) openCompose('reply', sp.id, sp.key);
          return true;
        }
        case 'b': {
          const sp = selectedPost();
          if (sp) doBookmark(sp.id, sp.key);
          return true;
        }
        case 'p': {
          const sp = selectedPost();
          // p again closes the window for this post's video.
          if (sp && pip && pip.post && pip.post.id === sp.id) {
            pip.closing = true;
            pip.v.pause();
            pip.v.ownerDocument.exitPictureInPicture().catch(() => {});
            return true;
          }
          const at = sp && videoAt(findPost(sp.id));
          if (at) pipPost(at[0], at[1], sp.cell);
          else if (sp) toast('This post has no video.', 'info');
          return true;
        }
        // X Pro's own: mute (u) and block (x) the author, on X.
        case 'u':
        case 'x': {
          const sp = selectedPost();
          const p = sp && findPost(sp.id);
          if (p && !refuseDelegated(sp.key)) postXKey(p, sp.key, key === 'u' ? 'mute' : 'block');
          return true;
        }
        case 'n':
          openCompose('new');
          return true;
        // X Pro's “Share post” starts with Copy link: Sweeter copies it (a
        // notification's own link, the one o opens, when one is selected).
        case 's': {
          const sp = selectedPost();
          const p = sp && findPost(sp.id);
          const c = focusCol();
          const cell = !p && c ? rootOf(c).querySelector('.cell.sel[data-note]') : null;
          const url = p ? p.url : cell && cell.dataset.url;
          if (url) copyText(url, 'Link copied');
          return true;
        }
        // X Pro's “Load new posts”: the newest posts, at the top.
        case '.':
          toEdge(false);
          return true;
        case '?':
          openPrefsTab('keys');
          return true;
        case '/':
          openFind(focusCol());
          return true;
        case ',':
          openPrefs();
          return true;
        case 'Escape': {
          const c = focusCol();
          if (!tipEl.hidden) closeTip();
          else if (!starEl.hidden) closeStar();
          else if (c && c.detail) goBack(c);
          else if (c && c.find) closeFind(c);
          else selectCell(null);
          return true;
        }
        default:
          if (/^[1-9]$/.test(e.key) && shown()[Number(e.key) - 1]) {
            goCol(shown()[Number(e.key) - 1].vid);
            return true;
          }
          return false;
      }
    }

    // Called from a window capture listener registered at document_start,
    // so it runs before any of X Pro’s own keyboard shortcuts.
    function onWindowKey(e) {
      followsInput(e);
      // Synthetic events (such as the Escape Sweeter sends to close an X Pro
      // menu) pass straight through.
      if (!e.isTrusted) return;
      if (passthrough) {
        // X Pro’s composer is open: every key belongs to it, except ⌥X.
        if (e.type === 'keydown' && e.altKey && e.code === 'KeyX') {
          e.preventDefault();
          e.stopImmediatePropagation();
          endPassthrough();
        }
        return;
      }
      const path = e.composedPath ? e.composedPath() : [];
      const inHost = path.includes(host);
      if (toastAct && toastEl.contains(shadow.activeElement)) toastUsed = Date.now();
      if (!settings.visible && !inHost) {
        if (e.type === 'keydown' && e.altKey && e.code === 'KeyX') {
          e.preventDefault();
          e.stopImmediatePropagation();
          toggle(true);
        }
        return;
      }
      const t = path[0];
      const typing = inHost && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.type === 'keydown' && e.key === 'Escape' && ((colDragCancel && colDragCancel()) || mediaDragCancel())) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      // A video's time in a post's text works from the keyboard as a button.
      if (e.type === 'keydown' && (e.key === 'Enter' || e.key === ' ') && shadow.activeElement && shadow.activeElement.classList.contains('vt')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return shadow.activeElement.click();
      }
      if (e.type === 'keydown') {
        let handled = false;
        if (palette && palette.isOpen()) handled = palette.handleKey(e);
        else if (!ipBack.hidden) handled = pickerKey(e, t);
        else if (typing) {
          const findCol = t.classList && t.classList.contains('find') ? cols.get(t.closest('.col').dataset.vid) : null;
          const renCol = t.classList && t.classList.contains('ren') ? cols.get(t.closest('.col').dataset.vid) : null;
          if (renCol && (e.key === 'Enter' || e.key === 'Escape')) {
            endRename(renCol, e.key === 'Enter');
            handled = true;
          } else if (findCol && e.key === 'Escape') {
            closeFind(findCol);
            handled = true;
          } else if (findCol && (e.key === 'Enter' || e.key === 'ArrowDown')) {
            // Leave the field for the results: j and k move through them.
            app.focus({ preventScroll: true });
            const first = cellsOf(findCol)[0];
            if (first) selectCell(first, true);
            handled = true;
          } else if (findCol && e.metaKey && e.key.toLowerCase() === 'f') {
            t.select();
            handled = true;
          } else if (findCol && e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'g') {
            findStep(e.shiftKey ? -1 : 1);
            handled = true;
          } else if (t.id === 'cmp-text' && atKey(e)) {
            handled = true;
          } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && t.id === 'cmp-text') {
            submitCompose();
            handled = true;
          } else if (e.metaKey && t.id === 'cmp-text' && (e.key === 'b' || e.key === 'i')) {
            applyStyle(e.key === 'b' ? 'bold' : 'italic');
            handled = true;
          } else if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's' && compose && t.closest('.cmp')) {
            // ⌘S in any of the compose window's fields.
            saveDraftNow();
            handled = true;
          } else if (t.id === 'emo-q' && emojiKey(e)) {
            handled = true;
          } else if (t.id === 'gif-q' && gifKey(e)) {
            handled = true;
          } else if (e.key === 'Escape') handled = handleKey(e);
        } else handled = mediaKey(e, t) || handleKey(e);
        if (handled) e.preventDefault();
      }
      // While Sweeter is showing, X Pro must not act on keys it cannot see.
      e.stopImmediatePropagation();
    }

    // ---------- timers ----------

    // Timestamps: only where someone can see them, and only labels that
    // changed (each write re-lays-out its post). Absolute dates change at
    // midnight only.
    let stampDay = '';
    function refreshStamps(force) {
      const now = Date.now();
      const today = new Date(now).toDateString();
      if (settings.dateFormat === 'absolute' && !force && today === stampDay) return;
      stampDay = today;
      const roots = [];
      if (settings.visible && !document.hidden) roots.push(shadow);
      for (const rec of popouts.values()) if (!rec.w.closed && !rec.w.document.hidden) roots.push(rec.root);
      for (const root of roots) {
        for (const el of root.querySelectorAll('.tm[data-ts]')) {
          const ms = Number(el.dataset.ts);
          if (!ms) continue;
          const label = R.timeLabel(ms, { settings, now });
          if (el.textContent !== label) el.textContent = label;
        }
      }
    }
    setInterval(() => refreshStamps(false), 30000);
    // Watch X Pro's column container directly instead of forcing a full hidden-
    // DOM layout via getBoundingClientRect() every 3 s while idle.
    let deckObs = null;
    let deckBox = null;
    let deckRemapT = 0;
    function watchDeckBox() {
      const box = document.querySelector('[data-rfd-droppable-id="deck-columns"]');
      if (box === deckBox && box && box.isConnected) return true;
      if (deckObs) {
        deckObs.disconnect();
        deckObs = null;
      }
      deckBox = box;
      if (!box || !('MutationObserver' in window)) return false;
      deckObs = new MutationObserver(() => {
        if (deckRemapT || !live()) return;
        deckRemapT = setTimeout(() => {
          deckRemapT = 0;
          if (live() && remap(false)) for (const c of cols.values()) renderColumn(c, false);
        }, 120);
      });
      deckObs.observe(box, { childList: true });
      return true;
    }
    let lastIdleRemap = 0;
    setInterval(() => {
      // Hidden or occluded: skip layout scans.
      if (document.hidden || macOccluded) return;
      const attached = watchDeckBox();
      const now = Date.now();
      if (settings.visible && (!attached || now - lastIdleRemap >= 15000)) {
        lastIdleRemap = now;
        if (remap(false)) for (const c of cols.values()) renderColumn(c, false);
      }
      paintMe();
      checkNewAlerts();
    }, 3000);
    setInterval(() => live() && paintStale(), 5000);
    let bootTimer = setInterval(bootTick, 500);
    function bootTick() {
      // (Saved posts end the loading screen early: X Pro still draws its deck.)
      if (!booting && !(savedOn() && Date.now() - bootStart < SLOW)) return clearInterval(bootTimer);
      remap(false);
      checkBoot();
      // X Pro shows no columns (an error page, signed out, rate limited):
      // stop the animation, say so, and look less often. A slow X Pro still
      // finishes loading through checkBoot.
      if (booting && Date.now() - bootStart > 20000 && !mapping.length && !(store.decks && store.decks.ready()) && !bootEl.classList.contains('stuck')) {
        bootEl.classList.add('stuck');
        const st = bootEl.querySelector('.boot-s');
        if (st) st.innerHTML = 'X Pro hasn’t shown any columns yet. <button class="lnk" type="button" data-cmd="xpro">Show X Pro</button> <button class="lnk" type="button" data-cmd="reload">Reload</button>';
        clearInterval(bootTimer);
        bootTimer = setInterval(bootTick, 2000);
      }
    }

    applySettings();
    remap(true);
    paintDeck();
    for (const c of cols.values()) renderColumn(c, true);
    if (savedOn()) finishBoot(true);
    if (settings.visible) app.focus({ preventScroll: true });

    // Safari-style bottom-left URL preview pill on link hover/focus (zero extra DOM per post).
    function formatHoverUrl(a) {
      if (!a || !a.getAttribute) return '';
      const raw = a.getAttribute('href') || '';
      if (!raw || raw === '#' || raw.startsWith('javascript:')) return '';
      let href = a.href || raw;
      try {
        const u = new URL(href);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
        let out = (u.protocol === 'https:' ? '' : u.protocol + '//') + u.host + (u.pathname === '/' && !u.search && !u.hash ? '' : u.pathname + u.search + u.hash);
        try {
          out = decodeURI(out);
        } catch (err) {}
        return out;
      } catch (err) {
        return '';
      }
    }
    function wireUrlBar(scope, bar, winObj) {
      if (!scope || !bar) return;
      let timer = 0;
      let current = null;
      const hide = () => {
        clearTimeout(timer);
        timer = 0;
        current = null;
        bar.hidden = true;
      };
      const linkOf = (node) => {
        const el = node && node.nodeType === 3 ? node.parentElement : node;
        return el && el.closest ? el.closest('a[href]') : null;
      };
      const showFor = (a) => {
        if (a === current) return;
        clearTimeout(timer);
        timer = 0;
        const text = formatHoverUrl(a);
        if (!text) return hide();
        current = a;
        if (!bar.hidden) {
          bar.textContent = text;
          return;
        }
        timer = setTimeout(() => {
          timer = 0;
          if (current !== a || !a.isConnected) return hide();
          bar.textContent = text;
          bar.hidden = false;
        }, 90);
      };
      scope.addEventListener(
        'pointerover',
        (e) => {
          const a = linkOf(e.target);
          if (a && !a.closest('.lb-top')) showFor(a);
          else if (current) hide();
        },
        { passive: true },
      );
      scope.addEventListener(
        'pointerout',
        (e) => {
          if (!current) return;
          const next = linkOf(e.relatedTarget);
          if (next === current) return;
          if (next && scope.contains(next) && !next.closest('.lb-top')) showFor(next);
          else hide();
        },
        { passive: true },
      );
      scope.addEventListener('focusin', (e) => {
        const a = linkOf(e.target);
        if (a && !a.closest('.lb-top')) showFor(a);
      });
      scope.addEventListener('focusout', () => hide());
      scope.addEventListener('pointerdown', () => hide(), { passive: true });
      scope.addEventListener('scroll', () => { if (current || timer) hide(); }, { capture: true, passive: true });
      if (winObj) {
        winObj.addEventListener('blur', hide);
        winObj.addEventListener('pagehide', hide);
      }
    }
    wireUrlBar(shadow, urlBarEl, window);

    // Instant delegated tooltips with keycap badges (replaces slow browser title="").
    // left(el, e): this one's tooltip waits for show(), because something else
    // may open over it (cardAt).
    function wireTooltips(scope, tip, winObj, left) {
      let timer = 0;
      let target = null;
      let lastHiddenAt = 0;
      const KEY_RE = /^(.+?)\s+\(([⌘⌥⌃⇧←→↑↓↩⎋]?[A-Za-z0-9,./?←→↑↓↩⎋⌘⌥⌃⇧+-]{1,6}|Esc|Space|Tab|Enter)\)$/;
      const tipOf = (node) => {
        const el = node && node.nodeType === 3 ? node.parentElement : node;
        if (!el || !el.closest) return null;
        const found = el.closest('[title], [data-tip]');
        if (!found || found.tagName === 'INPUT' || found.tagName === 'TEXTAREA') return null;
        return found;
      };
      const hide = () => {
        clearTimeout(timer);
        timer = 0;
        if (!tip.hidden) lastHiddenAt = Date.now();
        target = null;
        tip.hidden = true;
      };
      const renderAndPlace = (el, text) => {
        if (target !== el || !el.isConnected) return hide();
        const m = KEY_RE.exec(text);
        if (m) tip.innerHTML = '<span>' + h(m[1]) + '</span><kbd>' + h(m[2]) + '</kbd>';
        else tip.textContent = text;
        tip.style.left = '-9999px';
        tip.style.top = '-9999px';
        tip.hidden = false;
        const r = el.getBoundingClientRect();
        const tr = tip.getBoundingClientRect();
        const vw = (winObj || window).innerWidth || 800;
        const vh = (winObj || window).innerHeight || 600;
        const pad = 8;
        let x = Math.round(r.left + r.width / 2 - tr.width / 2);
        x = Math.max(pad, Math.min(vw - tr.width - pad, x));
        let y = Math.round(r.bottom + 7);
        if (y + tr.height > vh - pad) y = Math.max(pad, Math.round(r.top - tr.height - 7));
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
      };
      // The words, out of the title so that the system's own never shows.
      const wordsOf = (el) => {
        if (el.hasAttribute('title')) {
          const raw = el.getAttribute('title');
          if (raw) el.dataset.tip = raw;
          el.removeAttribute('title');
        }
        return (el.dataset.tip || '').trim();
      };
      const show = (el) => {
        const text = wordsOf(el);
        hide();
        if (!text) return;
        target = el;
        renderAndPlace(el, text);
      };
      const showFor = (el, e) => {
        const text = wordsOf(el);
        if (!text) return hide();
        if (el === target) return;
        if (left && left(el, e)) return hide();
        clearTimeout(timer);
        timer = 0;
        target = el;
        // Never at once beside a card, which stays a moment after the pointer.
        const warm = cardEl.hidden && (!tip.hidden || Date.now() - lastHiddenAt < 600);
        if (warm) renderAndPlace(el, text);
        else {
          timer = setTimeout(() => {
            timer = 0;
            renderAndPlace(el, text);
          }, 350);
        }
      };
      scope.addEventListener(
        'pointerover',
        (e) => {
          const el = tipOf(e.target);
          if (el) showFor(el, e);
          else if (target) hide();
        },
        { passive: true },
      );
      scope.addEventListener(
        'pointerout',
        (e) => {
          if (!target) return;
          const next = tipOf(e.relatedTarget);
          if (next === target) return;
          if (next && scope.contains(next)) showFor(next, e);
          else hide();
        },
        { passive: true },
      );
      scope.addEventListener('pointerdown', hide, { passive: true });
      scope.addEventListener('scroll', () => { if (target || timer) hide(); }, { capture: true, passive: true });
      if (winObj) {
        winObj.addEventListener('keydown', hide, { capture: true, passive: true });
        winObj.addEventListener('blur', hide);
        winObj.addEventListener('pagehide', hide);
      }
      return { show };
    }
    const tooltips = wireTooltips(shadow, htipEl, window, cardAt);

    // Outbound image drag from feed columns / reader: hand over the clean full-res URL.
    function wireMediaDrag(scope) {
      if (!scope) return;
      scope.addEventListener('dragstart', (e) => {
        const img = e.target && e.target.closest && e.target.closest('.media img, .rd-m img');
        if (!img || !e.dataTransfer) return;
        const tile = img.closest('[data-photo]');
        const raw = (tile && tile.dataset.photo) || img.currentSrc || img.src || '';
        const url = safeUrl(raw);
        if (url === '#') return;
        const full = url.includes('pbs.twimg.com') ? sized(url.replace(/[?&]name=[^&]+/, ''), 'orig') : url;
        e.dataTransfer.setData('text/uri-list', full);
        e.dataTransfer.setData('text/plain', full);
      });
    }
    wireMediaDrag(shadow);

    // Two-finger trackpad swipe-right to pop conversation detail, profile sheet, or article reader.
    let swipeState = null;
    let swipeCooldownUntil = 0;
    function hasHorizontalScrollLeft(node, stopAt) {
      let cur = node && node.nodeType === 3 ? node.parentElement : node;
      while (cur && cur !== stopAt && cur !== shadow) {
        if (cur.scrollWidth > cur.clientWidth + 2 && cur.scrollLeft > 1) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    function resetSwipeVisual(el, animate) {
      if (!el) return;
      el.classList.remove('swiping');
      if (animate && !reduceMotion.matches) {
        el.classList.add('swipe-snap');
        el.style.transform = '';
        setTimeout(() => el.classList.remove('swipe-snap'), 200);
      } else {
        el.classList.remove('swipe-snap');
        el.style.transform = '';
      }
    }
    shadow.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey || Date.now() < swipeCooldownUntil) return;
        const ax = Math.abs(e.deltaX);
        const ay = Math.abs(e.deltaY);
        if (ax < 1 || ax <= ay * 1.4) return;
        // Identify dismissible surface under the pointer.
        let kind = null;
        let surface = null;
        let col = null;
        if (!rdBack.hidden) {
          kind = 'reader';
          surface = rdBack.querySelector('.rd');
        } else if (!profBack.hidden) {
          kind = 'profile';
          surface = profBox;
        } else if (!overlayOpen()) {
          const t = e.target && e.target.nodeType === 3 ? e.target.parentElement : e.target;
          const dp = t && t.closest && t.closest('.dpane');
          const colEl = dp && dp.closest('.col');
          col = colEl && cols.get(colEl.dataset.vid);
          if (dp && col && col.detail) {
            kind = 'detail';
            surface = dp;
          }
        }
        if (!kind || !surface) return;
        if (hasHorizontalScrollLeft(e.target, surface)) return;
        // On macOS natural scrolling, two-finger swipe right produces negative deltaX.
        if (!swipeState || swipeState.surface !== surface) {
          if (e.deltaX >= 0) return;
          if (swipeState) {
            clearTimeout(swipeState.endTimer);
            resetSwipeVisual(swipeState.surface, false);
          }
          swipeState = { kind, surface, col, dx: 0, endTimer: 0 };
        }
        swipeState.dx = Math.max(0, swipeState.dx - e.deltaX);
        if (swipeState.dx > 0) e.preventDefault();
        if (!reduceMotion.matches) {
          surface.classList.add('swiping');
          const shift = Math.min(115, swipeState.dx * 0.55);
          surface.style.transform = shift > 1 ? 'translateX(' + shift.toFixed(1) + 'px)' : '';
        }
        clearTimeout(swipeState.endTimer);
        if (swipeState.dx >= 90) {
          const st = swipeState;
          swipeState = null;
          swipeCooldownUntil = Date.now() + 450;
          resetSwipeVisual(st.surface, false);
          if (st.kind === 'reader') closeReader();
          else if (st.kind === 'profile') prof && prof.list ? closePeople() : closeProfile();
          else if (st.kind === 'detail' && st.col) goBack(st.col);
          return;
        }
        const active = swipeState;
        active.endTimer = setTimeout(() => {
          if (swipeState === active) {
            swipeState = null;
            resetSwipeVisual(active.surface, true);
          }
        }, 140);
      },
      { passive: false },
    );

    // Instant online/offline network status pill (event-driven, zero polling).
    let wasOffline = false;
    function syncOnline(fromEvent) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (offline) {
        wasOffline = true;
        netBarEl.textContent = 'You’re offline — timeline updates will resume automatically';
        netBarEl.hidden = false;
      } else {
        netBarEl.hidden = true;
        if (fromEvent && wasOffline) {
          wasOffline = false;
          toast('Back online');
        }
      }
    }
    window.addEventListener('offline', () => syncOnline(true));
    window.addEventListener('online', () => syncOnline(true));
    syncOnline(false);

    if (native) app.classList.add('native');
    else {
      if (!document.hasFocus()) app.classList.add('inactive');
      window.addEventListener('blur', () => app.classList.add('inactive'));
      window.addEventListener('focus', () => app.classList.remove('inactive'));
    }
    if (native && native.sidebar) {
      app.classList.add('native-side');
      pushSidebar();
    }
    if (native && native.accounts) Promise.resolve(native.accounts()).then(showAccounts, () => {});
    return {
      onWindowKey,
      toggle,
      host,
      prefs: prefsDo,
      // The Mac app: the compose window was closed with its own button.
      composeClosed: composeWindowClosed,
      // The Mac compose window's requests (ComposeWindow.swift).
      cw: macRequest,
      // ⌘W in the Mac app: the top sheet closes first, as on a Mac; false
      // when nothing was open, and the window closes instead.
      closeTop() {
        if (palette && palette.isOpen()) return closePalette(), true;
        if (!pop.hidden) return closePop(), true;
        if (lb) return closeLightbox(), true;
        if (!wcBack.hidden) return closeWelcome(false), true;
        if (!ntBack.hidden) return closeNotify(), true;
        if (!askBack.hidden) return closeAsk(), true;
        if (!ipBack.hidden) return closePicker(false), true;
        if (!ovBack.hidden) return closeOverview(), true;
        if (!addBack.hidden) return closeAddSheet(), true;
        if (!gifEl.hidden) return closeGifs(true), true;
        if (!emoEl.hidden) return closeEmoji(true), true;
        if (cmpHere() && !cmpDesc.hidden) return closeDesc(true), true;
        if (cmpHere()) return askClose(), true;
        if (!rdBack.hidden) return closeReader(), true;
        if (!profBack.hidden) return prof && prof.list ? closePeople() : closeProfile(), true;
        return false;
      },
      compose() {
        if (!settings.visible) toggle(true);
        openCompose('new');
      },
      // Commands from the Mac app’s menus.
      cmd(name) {
        followsInput();
        // The argument is everything after the first colon (a URL has more).
        const i = String(name).indexOf(':');
        const c = i < 0 ? String(name) : String(name).slice(0, i);
        const arg = i < 0 ? undefined : String(name).slice(i + 1);
        const sp = selectedPost();
        const needPost = ['reply', 'quote', 'repost', 'like', 'bookmark', 'open', 'browser', 'copyLink', 'profile'];
        if (needPost.includes(c) && !sp) return toast('Select a post first (j and k move).', 'info');
        const p = sp ? findPost(sp.id) : null;
        switch (c) {
          case 'reply':
            return openCompose('reply', sp.id, sp.key);
          case 'quote':
            return openCompose('quote', sp.id, sp.key);
          case 'repost': {
            const btn = sp.cell.querySelector('[data-act="repost"]');
            return showRepostMenu(btn && btn.offsetParent ? btn : sp.cell, sp.id, sp.key);
          }
          case 'like':
            return doLike(sp.id, sp.key);
          case 'bookmark':
            return doBookmark(sp.id, sp.key);
          case 'open':
            return p && openDetail(sp.c, p);
          case 'browser':
            return openUrl(sp.cell.dataset.url);
          case 'copyLink':
            return copyText(sp.cell.dataset.url, 'Link copied');
          case 'profile':
            return p && openProfile(p.author.handle, { postId: p.id, key: sp.c.key });
          case 'prefs':
            return arg ? openPrefsTab(arg) : openPrefs();
          case 'report':
            return openReport();
          case 'updates':
            return showUpdates(JSON.parse(arg));
          case 'accounts':
            return showAccounts(JSON.parse(arg));
          // About ▸ @starl3xx: the profile in front. What sits above it
          // closes (closeTop’s order; a draft is kept), and the welcome
          // steps aside and comes back, as for its own Follow.
          case 'developer':
            if (!settings.visible) toggle(true);
            if (nativePaletteOpen || (palette && palette.isOpen())) closePalette();
            if (!pop.hidden) closePop();
            if (nativeLbOpen || lb) closeLightbox();
            if (!ntBack.hidden) closeNotify();
            if (!askBack.hidden) closeAsk();
            if (ipState || !ipBack.hidden) closePicker(false);
            if (!ovBack.hidden) closeOverview();
            if (!addBack.hidden) closeAddSheet();
            if (cmpHere()) closeCompose(true);
            if (!rdBack.hidden) closeReader();
            if (!wcBack.hidden) {
              wcPaused = true;
              wcBack.hidden = true;
            }
            return openProfile(T.DEVELOPER);
          // Go ▸ Explore, Chat, and the rest: x.com's page, in a window.
          case 'xpage':
            return X_AREAS.some((x) => x[1] === arg) ? xPage('https://x.com' + arg) : undefined;
          case 'welcome':
            if (!settings.visible) toggle(true);
            return openWelcome();
          // Go ▸ Back (⌘[): out of the media viewer, a profile, or the
          // focused column’s conversation.
          case 'back': {
            if (!pop.hidden) return closePop();
            // Only what is in front: under a sheet, Back would close
            // something the reader cannot see.
            if (nativePaletteOpen || (palette && palette.isOpen()) || cmpHere() || !wcBack.hidden || !ntBack.hidden || !askBack.hidden || !ovBack.hidden || !!ipState || !ipBack.hidden || !addBack.hidden) return;
            if (nativeLbOpen || lb) return closeLightbox();
            if (!rdBack.hidden) return closeReader();
            if (!profBack.hidden) return prof && prof.list ? closePeople() : closeProfile();
            const fc = focusCol();
            return fc && fc.detail ? goBack(fc) : undefined;
          }
          case 'tip':
            if (!settings.visible) toggle(true);
            return showTip(false);
          case 'github':
            return openUrl('https://github.com/starl3xx/sweeter');
          case 'skin':
            return setOne('skin', arg);
          case 'theme':
            return arg === 'classic' || (Sweeter.PALETTES && Sweeter.PALETTES[arg]) ? setOne('theme', arg) : undefined;
          case 'bigger':
          case 'smaller':
          case 'actual': {
            // Said aloud, so a stray ⌘+ or ⌘− is seen.
            const n = c === 'actual' ? 14 : Math.min(21, Math.max(11, settings.fontSize + (c === 'bigger' ? 1 : -1)));
            setOne('fontSize', n, 'View menu');
            return toast('Text size ' + n + ' pt');
          }
          case 'markRead':
            return markAllRead(focusCol());
          case 'top':
            return toEdge(false);
          case 'column': {
            const m = shown()[Number(arg) - 1];
            return m && goCol(m.vid);
          }
          case 'xpro':
            return toggle();
          case 'saveDraft':
            if (!cmpBack.hidden && !macCmp) saveDraftNow();
            return;
          case 'style':
            if (cmpTextFocused() && (arg === 'bold' || arg === 'italic')) applyStyle(arg);
            return;
          case 'find':
            if (overlayOpen()) return;
            if (!settings.visible) toggle(true);
            return openFind(focusCol());
          case 'findNext':
            return findStep(1);
          case 'findPrev':
            return findStep(-1);
          case 'findSelection':
            if (overlayOpen()) return;
            if (!settings.visible) toggle(true);
            return findSelection();
          case 'filter':
            return filterByNumber(focusCol(), Number(arg) || 0, true);
          case 'accent':
            return setOne('accent', arg);
          case 'addColumn':
            if (!settings.visible) toggle(true);
            return openAddSheet();
          case 'removeColumn':
            return focusCol() ? removeColumnAsk(focusVid, true) : toast('Select a column first.', 'info');
          case 'colWidth':
            return focusCol() && setColWidth(focusVid, Number(arg) || 0);
          case 'me':
            paintMe();
            if (viewer && viewer.handle) return openProfile(viewer.handle);
            return toast('X Pro hasn’t shown which account is signed in yet.', 'info');
          case 'deckmenu':
            return showDeckMenu(deckEl);
          case 'focusCol': {
            const vid = arg;
            if (!vid) return;
            if (modeOf(vid) === 'hidden') setMode(vid, null);
            setFocus(vid);
            const cc = cols.get(vid);
            if (cc) cc.el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
            return;
          }
          case 'reorderCol': {
            const [fromVid, toVid] = String(arg || '').split('\n');
            const col = fromVid && cols.get(fromVid);
            const target = toVid && layout.find((x) => x.vid === toVid);
            if (col && target && !col.view && !col.merge && !target.view && !target.merge) return moveTo(col, target);
            return;
          }
          // A name in the photo viewer.
          case 'lbPerson':
            return /^\w{1,15}$/.test(arg || '') ? openTagged(arg) : undefined;
          case 'nativeClosed': {
            const [kind, tok] = String(arg || '').split('\n');
            const n = Number(tok);
            if (kind === 'palette' && n === paletteToken) {
              nativePaletteOpen = false;
              palettePending = null;
            } else if (kind === 'lightbox' && n === lbToken) {
              nativeLbOpen = false;
            }
            return;
          }
          case 'paletteRun': {
            const raw = String(arg || '');
            const nl = raw.indexOf('\n');
            if (nl < 0) return;
            const tok = Number(raw.slice(0, nl));
            const id = raw.slice(nl + 1);
            if (!nativePaletteOpen || tok !== paletteToken) return;
            nativePaletteOpen = false;
            const fn = palettePending && palettePending.get(id);
            palettePending = null;
            if (fn) fn();
            return;
          }
          case 'iconPick': {
            let msg;
            try {
              msg = JSON.parse(arg || '{}');
            } catch (e) {
              return;
            }
            const { action, token, vid, icon: ic, tint } = msg;
            if (!ipState || ipState.token !== token || ipState.vid !== vid) return;
            if (!vid || !cols.get(vid)) {
              ipState = null;
              return;
            }
            if (action === 'preview' || action === 'done') {
              if (((settings.colIcons || {})[vid] || '') !== (ic || '')) setOwn('colIcons', vid, ic || '');
              if (((settings.colTints || {})[vid] || '') !== (tint || '')) setOwn('colTints', vid, tint || '');
              if (action === 'done') ipState = null;
            } else if (action === 'cancel') {
              const { icon0, tint0 } = ipState;
              ipState = null;
              if (((settings.colIcons || {})[vid] || '') !== icon0) setOwn('colIcons', vid, icon0);
              if (((settings.colTints || {})[vid] || '') !== tint0) setOwn('colTints', vid, tint0);
            }
            return;
          }
          case 'colMenu': {
            const fc = arg ? cols.get(arg) : focusCol();
            return fc && showColumnMenu(fc, fc.el.querySelector('.cmenu'));
          }
          case 'nextUnread':
            return nextUnread(arg === 'back' ? -1 : 1);
          case 'deck':
            if (!settings.visible) toggle(true);
            return deckByNumber(Number(arg) || 0);
          case 'deckAction':
            return deckAction(arg);
          case 'group':
            return groupByNumber(Number(arg) || 0);
          case 'overview':
            if (!settings.visible) toggle(true);
            return openOverview();
          case 'palette':
            if (!settings.visible) toggle(true);
            return openPalette();
          case 'moveCol': {
            const fc = focusCol();
            return fc && !fc.view ? moveBy(fc, arg === 'left' ? -1 : 1) : toast('Select a column first.', 'info');
          }
          case 'clearAll':
            return clearAll();
          case 'fit':
            return arg === 'equal' ? equalWidths() : setOne('fit', arg);
          case 'snap':
            return setOne('snap', !settings.snap);
          case 'muteAlerts':
            setOne('alertsMuted', !settings.alertsMuted);
            if (!settings.alertsMuted) checkNotify(null, true);
            return toast(settings.alertsMuted ? 'Alerts muted' : 'Alerts on', 'bell');
          // An alert's Like and Reply buttons: the post it showed, through
          // the column that alerted (Like never unlikes).
          case 'notifyLike':
          case 'notifyReply': {
            const [vid, , url] = String(arg || '').split('\n');
            const sid = (/\/status\/(\d+)/.exec(url || '') || [])[1];
            const p = sid && findPost(sid);
            // Like runs in the background: anything that goes wrong brings
            // the window forward, so its message is seen.
            const seen = () => {
              if (!settings.visible) toggle(true);
              if (native && native.show) native.show();
            };
            if (!p || p.unavailable) {
              seen();
              return toast('That post isn’t loaded any more.', 'info');
            }
            const e = layout.find((x) => x.vid === vid) || layout.find((x) => store.get(x.key) && store.get(x.key).sorted.some((b) => blockHas(b, sid)));
            const key = e ? e.key : null;
            if (c === 'notifyReply') {
              if (!settings.visible) toggle(true);
              return openCompose('reply', sid, key);
            }
            if (!p.state.liked) doLike(sid, key).then((ok) => ok || seen());
            return;
          }
          case 'quicklook':
            return quickLook();
          case 'openPost': {
            // A click on an alert: “<column>\n<block key>\n<url>” (the URL
            // alone from older builds). The column that alerted comes first.
            const [vid, bkey, url] = String(arg || '').split('\n').length === 3 ? String(arg).split('\n') : [null, null, arg];
            showPost(vid, bkey, url);
            return;
          }
          default:
        }
      },
      // Called by the Mac app on windowDidChangeOcclusionState so purely visual
      // updates pause when occluded while background badge/alert tracking runs.
      occluded(hidden) {
        const next = !!hidden;
        if (next === macOccluded) return;
        macOccluded = next;
        if (next) {
          keepSoon();
          pauseLoops();
        }
        else if (settings.visible && !document.hidden) wake();
      },
      lateSaved,
      windowActive(on) {
        app.classList.toggle('inactive', !on);
      },
      systemColorsChanged() {
        if (onLook) onLook();
        for (const rec of popouts.values()) if (!rec.w.closed) popLook(rec);
      },
      scrollerPrefs(o) {
        if (!o) return;
        scrollerJumpToSpot = !!o.jumpToSpot;
      },
      // For the local harness only.
      debug: {
        openDetail: (key, post) => openDetail(cols.get(key) || colOfSrc(key), post), openLightbox, cols, layout: () => layout, setFilters: (key, ids) => setFilters(cols.get(key) || colOfSrc(key), ids), openFind: (key, q) => openFind(cols.get(key) || colOfSrc(key), q), menuFor: (el) => menuFor(el), setOne, key: (key, o) => handleKey(Object.assign({ key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, preventDefault() {}, stopPropagation() {} }, o || {})) },
    };
  }

  Sweeter.ui = { mount };
})(typeof globalThis !== 'undefined' ? globalThis : this);
