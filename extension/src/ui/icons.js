// Icons: Apple’s SF Symbols (Sweeter.SYMBOLS, generated from macOS by
// scripts/sf-symbols.swift), inlined per use so they render the same inside
// a shadow root on every Safari version. They fill with currentColor.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  // The compose window's tools, drawn for Sweeter on a 20-unit box: one line
  // width, round corners, one size. The Mac's compose window shows the same
  // drawings: after a change here, run node scripts/compose-icons.mjs.
  const line = (body, w) => '<g fill="none" stroke="currentColor" stroke-width="' + (w || 1.5) + '" stroke-linecap="round" stroke-linejoin="round">' + body + '</g>';
  const dot = (x, y, r) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="currentColor"/>';
  const bar = (y, w) => '<rect x="2.9" y="' + y + '" width="' + w + '" height="3" rx="1.4"/>';
  const DRAWN = {
    // A photo with a play sign in its corner: photos or a video.
    media:
      line('<path d="M9.2 16.25H5.75A3.25 3.25 0 0 1 2.5 13V7a3.25 3.25 0 0 1 3.25-3.25h8.5A3.25 3.25 0 0 1 17.5 7v2.2"/><path d="M3 13.6l3.05-2.95a1.75 1.75 0 0 1 2.45.02l.9.9"/>') +
      dot(12.9, 7.6, 1.3) +
      '<path d="M12.9 11.75v4.9l4.2-2.45z" fill="currentColor" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
    gif:
      line('<rect x="2.5" y="3.75" width="15" height="12.5" rx="3.25"/>') +
      line('<path d="M8.6 8.45A2.15 2.15 0 1 0 9.05 10.15H7.6"/><path d="M11.1 7.85v4.3"/><path d="M13.1 12.15v-4.3h2M13.1 10.05h1.6"/>', 1.3),
    emoji: line('<circle cx="10" cy="10" r="7.25"/><path d="M6.9 11.7c.6 1.25 1.75 2 3.1 2s2.5-.75 3.1-2"/>') + dot(7.55, 8.35, 1) + dot(12.45, 8.35, 1),
    // Bars on their side, as X shows a poll's results.
    poll: line(bar(2.85, 9.5) + bar(8.5, 14.2) + bar(14.15, 6)),
    // A calendar with a clock's hands.
    schedule: line('<rect x="2.75" y="4" width="14.5" height="13" rx="3.25"/><path d="M6.6 2.5v2.9M13.4 2.5v2.9"/><path d="M10 8.6v2.7l1.85 1.15"/>'),
  };
  Sweeter.COMPOSE_ICONS = DRAWN;
  // B and I are letters in Apple's serif face, as in a word processor (the
  // Mac's window sets the same ones: ComposeSymbol.letter).
  const letter = (c, face) => '<text x="10" y="16" text-anchor="middle" fill="currentColor" font-family="ui-serif,Georgia,serif" font-size="17" ' + face + '>' + c + '</text>';
  const LETTERS = { bold: letter('B', 'font-weight="700"'), italic: letter('I', 'font-weight="600" font-style="italic"') };

  // The verified seal’s checkmark is a cut-out; a white disc behind it
  // makes the check white on any background, as X draws it.
  const SEAL_UNDER = '<circle cx="22" cy="22" r="11" fill="#fff"/>';

  // Monochrome feed icons rendered via CSS mask-image (styles.js defines one
  // shared SVG data URI per icon instead of inlining ~1 KB of <path> per post).
  const MASK_ICONS = new Set(['reply', 'repost', 'repostOn', 'like', 'likeOn', 'chartbar', 'bookmark', 'bookmarkOn', 'more', 'link', 'open', 'pencil', 'lock']);
  Sweeter.MASK_ICONS = MASK_ICONS;

  Sweeter.icon = function icon(name, cls) {
    const box = Sweeter.SYMBOL_BOX || 44;
    const d = Sweeter.SYMBOLS && Sweeter.SYMBOLS[name];
    const body = d ? (name === 'seal' ? SEAL_UNDER : '') + '<path d="' + d + '"/>' : '';
    return '<svg viewBox="0 0 ' + box + ' ' + box + '" fill="currentColor" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + body + '</svg>';
  };

  Sweeter.feedIcon = function feedIcon(name, cls) {
    if (MASK_ICONS.has(name)) return '<i class="ic ic-' + name + (cls ? ' ' + cls : '') + '" aria-hidden="true"></i>';
    return Sweeter.icon(name, cls);
  };

  Sweeter.composeIcon = (name) => '<svg viewBox="0 0 20 20" aria-hidden="true">' + (DRAWN[name] || LETTERS[name] || '') + '</svg>';
})(typeof globalThis !== 'undefined' ? globalThis : this);
