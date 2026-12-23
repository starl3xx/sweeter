// The Markdown an X Article holds. X's editor stores a table, and a code
// block with a language, as one piece of Markdown (verified 2026-12-22 on
// 29 of them: each was one fenced code block or one table). blocks() turns
// it into the reader's own blocks (normalize.js articleBody). Anything it
// doesn't know stays as written, in a code box, so no text is ever lost.
//
// The text is the author's: every character passes through escapeHtml, and
// only http(s) addresses become links.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});
  const { escapeHtml } = Sweeter.util;

  const link = (url, inner) => '<a class="u" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer" title="' + escapeHtml(url) + '">' + inner + '</a>';

  // ---------- text ----------
  // Longer than any real cell or paragraph: past it, the text is shown as
  // written, so no text makes the marker search slow.
  const INLINE_MAX = 4000;
  const WORD = /[\p{L}\p{N}_]/u;
  const LINK = /\[([^[\]]{1,500})\]\(\s*(https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)(?:\s+"[^"]*")?\s*\)/y;
  // A bare address stops where X's own links do: Latin and Cyrillic
  // letters, so Chinese or Japanese text right after it is not taken in.
  const URL_AT = /https?:\/\/[\w\-.~:/?#[\]@!$&'()*+,;=%\u00C0-\u024F\u0400-\u04FF]+/iy;
  const BR = /<br\s*\/?>/iy;

  const at = (re, s, i) => {
    re.lastIndex = i;
    return re.exec(s);
  };

  // Bold, italic and strikethrough, by CommonMark's own method ("process
  // emphasis"): `parts` holds HTML strings and runs of markers { c, n, open,
  // close }. Each run that can close takes a run before it that can open;
  // what is left over is text. One difference: a run of its own length comes
  // before a nearer one, so a stray star inside bold stays a star.
  function opener(parts, j) {
    const b = parts[j];
    let near = -1;
    for (let i = j - 1; i >= 0; i--) {
      const a = parts[i];
      if (!a.open || a.c !== b.c || !a.n || (b.c === '~' && a.n < 2)) continue;
      if (a.n === b.n) return i;
      // A run that both opens and closes doesn't pair up to three with
      // another (*a**b* is one italic, not two).
      const odd = (a.close || b.open) && (a.n + b.n) % 3 === 0 && (a.n % 3 || b.n % 3);
      if (near < 0 && (!odd || b.c === '~')) near = i;
    }
    return near;
  }
  function emphasis(parts) {
    for (let j = 0; j < parts.length; j++) {
      const b = parts[j];
      while (b.close && b.n >= (b.c === '~' ? 2 : 1)) {
        const i = opener(parts, j);
        if (i < 0) break;
        const a = parts[i];
        const two = a.n > 1 && b.n > 1;
        const tag = b.c === '~' ? 's' : two ? 'strong' : 'em';
        a.after = '<' + tag + '>' + (a.after || '');
        b.before = (b.before || '') + '</' + tag + '>';
        a.n -= two ? 2 : 1;
        b.n -= two ? 2 : 1;
        // Runs between the two can't pair with anything outside them.
        for (let k = i + 1; k < j; k++) if (parts[k].c) parts[k].open = false;
      }
    }
    return parts.map((p) => (typeof p === 'string' ? p : (p.before || '') + p.c.repeat(p.n) + (p.after || ''))).join('');
  }

  // An address without the sentence's own punctuation after it: a closing
  // parenthesis is the address's only when it opened one too.
  function trimUrl(url) {
    let extra = url.split(')').length - url.split('(').length;
    let end = url.length;
    for (; end; end--) {
      if (url[end - 1] === ')' && extra > 0) extra--;
      else if (!".,;:!?'*_~]".includes(url[end - 1])) break;
    }
    return url.slice(0, end);
  }

  // Bold, italic, strikethrough, code, links and line breaks, as HTML.
  function inline(src, depth) {
    const s = String(src == null ? '' : src);
    const level = depth || 0;
    if (s.length > INLINE_MAX || level > 5) return escapeHtml(s);
    const parts = [];
    let text = '';
    const flush = () => {
      if (text) parts.push(escapeHtml(text));
      text = '';
    };
    for (let i = 0; i < s.length; ) {
      const c = s[i];
      if (c === '\\' && /[!-/:-@[-`{-~]/.test(s[i + 1] || '')) {
        text += s[i + 1];
        i += 2;
        continue;
      }
      if (c === '`') {
        let n = 1;
        while (s[i + n] === '`') n++;
        const ticks = '`'.repeat(n);
        let j = s.indexOf(ticks, i + n);
        while (j >= 0 && s[j + n] === '`') {
          let k = j + n;
          while (s[k] === '`') k++;
          j = s.indexOf(ticks, k);
        }
        if (j >= 0) {
          flush();
          const code = s.slice(i + n, j);
          parts.push('<code>' + escapeHtml(/^ .*\S.* $/.test(code) ? code.slice(1, -1) : code) + '</code>');
          i = j + n;
        } else {
          text += ticks;
          i += n;
        }
        continue;
      }
      if (c === '[') {
        const m = at(LINK, s, i);
        if (m) {
          flush();
          // No link inside a link.
          parts.push(link(m[2], inline(m[1], level + 1).replace(/<\/?a\b[^>]*>/g, '')));
          i += m[0].length;
          continue;
        }
      }
      if (c === '<') {
        const m = at(BR, s, i);
        if (m) {
          flush();
          parts.push('<br>');
          i += m[0].length;
          continue;
        }
        // <https://…>: the brackets only mark the address.
        const e = s.indexOf('>', i);
        const url = e > 0 ? s.slice(i + 1, e) : '';
        if (/^https?:\/\/[^\s<]+$/i.test(url)) {
          flush();
          parts.push(link(url, escapeHtml(url)));
          i = e + 1;
          continue;
        }
      }
      if ((c === 'h' || c === 'H') && !(i > 0 && WORD.test(s[i - 1]))) {
        const m = at(URL_AT, s, i);
        if (m) {
          const url = trimUrl(m[0]);
          if (/^https?:\/\/[^/?#]/i.test(url)) {
            flush();
            parts.push(link(url, escapeHtml(url)));
            i += url.length;
            continue;
          }
        }
      }
      if (c === '*' || c === '_' || c === '~') {
        let n = 1;
        while (s[i + n] === c) n++;
        const prev = s[i - 1] || ' ';
        const next = s[i + n] || ' ';
        // An underscore opens only before a word and closes only after one:
        // snake_case and name_(x) keep theirs.
        const under = c === '_';
        flush();
        parts.push({ c, n, open: !/\s/.test(next) && !(under && WORD.test(prev)), close: !/\s/.test(prev) && !(under && WORD.test(next)) });
        i += n;
        continue;
      }
      text += c;
      i++;
    }
    flush();
    return emphasis(parts);
  }

  // ---------- tables ----------
  // One row's cells: split at each | that isn't escaped (as GitHub does,
  // an escaped one is a plain | even inside code).
  function cells(line) {
    const out = [];
    let cur = '';
    const s = line.trim();
    for (let i = s[0] === '|' ? 1 : 0; i < s.length; i++) {
      if (s[i] === '\\' && i + 1 < s.length) {
        cur += s[i + 1] === '|' ? '|' : s[i] + s[i + 1];
        i++;
      } else if (s[i] === '|') {
        out.push(cur.trim());
        cur = '';
        if (i === s.length - 1) return out;
      } else cur += s[i];
    }
    out.push(cur.trim());
    return out;
  }

  const TABLE_MAX = 5000;
  // The table that starts at line i, and the line after it; null when there
  // is none (a header row, then a row of dashes with as many cells).
  function table(lines, i) {
    const head = lines[i];
    const rule = lines[i + 1];
    if (!head.includes('|') || rule === undefined || !/^[\s|:-]+$/.test(rule) || !rule.includes('-')) return null;
    const top = cells(head);
    const dashes = cells(rule);
    if (top.length !== dashes.length || !dashes.every((d) => /^:?-+:?$/.test(d))) return null;
    const rows = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim() && !FENCE.test(lines[j])) rows.push(cells(lines[j++]));
    // A row longer than the header keeps its cells: nothing is left out.
    const width = rows.reduce((w, r) => Math.max(w, r.length), top.length);
    // Too many cells to lay out: as written, and read only once.
    if (width * (rows.length + 1) > TABLE_MAX) return { block: { t: 'code', text: lines.slice(i, j).join('\n'), lang: '' }, next: j };
    const full = (r) => Array.from({ length: width }, (_, k) => inline(r[k] || ''));
    const align = Array.from({ length: width }, (_, k) => {
      const d = dashes[k] || '';
      return d.endsWith(':') ? (d[0] === ':' ? 'center' : 'right') : '';
    });
    return { block: { t: 'table', align, head: top.some(Boolean) ? full(top) : null, rows: rows.map(full) }, next: j };
  }

  // ---------- blocks ----------
  const FENCE = /^ {0,3}(`{3,}|~{3,})([^`]*)$/;
  const trimLines = (list) => {
    let a = 0;
    let b = list.length;
    while (a < b && !list[a].trim()) a++;
    while (b > a && !list[b - 1].trim()) b--;
    return list.slice(a, b);
  };

  // Text around a table or code: headings, flat lists, quotes, rules and
  // paragraphs. Null for anything else (nested lists, HTML, pictures).
  function prose(lines) {
    const out = [];
    let open = null; // the block the next plain line continues
    let item = -1; // how far the list's items are indented
    const add = (t, src) => {
      open = { t, src };
      out.push(open);
    };
    for (const line of lines) {
      if (!line.trim()) {
        open = null;
        continue;
      }
      if (/^(\t| {4})/.test(line) || /^\s*(<[a-z!/]|!\[|\|)/i.test(line)) return null;
      let m;
      const pad = /^ */.exec(line)[0].length;
      const rule = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/.test(line);
      if (!rule && /^ *(?:[-*+]|\d{1,9}[.)])[ \t]/.test(line)) {
        if (item >= 0 && pad >= item + 2) return null; // a list in a list
        item = pad;
      } else if (pad < Math.max(0, item) + 2 && (rule || !open || /^ {0,3}(#{1,6}[ \t]|>)/.test(line))) item = -1; // not in the item: the list ended
      if (rule) {
        out.push({ t: 'hr' });
        open = null;
      } else if ((m = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(line))) {
        add('h' + Math.min(3, m[1].length), m[2].trim().replace(/ #+$/, ''));
        open = null;
      } else if ((m = /^ {0,3}>[ \t]?(.*)$/.exec(line))) {
        if (open && open.t === 'quote') open.src += '\n' + m[1];
        else add('quote', m[1]);
      } else if ((m = /^ {0,3}[-*+][ \t]+(.*)$/.exec(line))) add('ul', m[1]);
      else if ((m = /^ {0,3}\d{1,9}[.)][ \t]+(.*)$/.exec(line))) add('ol', m[1]);
      else if (open) open.src += '\n' + line.trim();
      else add('p', line.trim());
    }
    return out.map((b) => (b.t === 'hr' ? b : { t: b.t, html: b.src.split('\n').map((x) => inline(x)).join(b.t === 'quote' ? '<br>' : ' ') }));
  }

  function blocks(src) {
    const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let rest = [];
    const flush = () => {
      const text = trimLines(rest);
      rest = [];
      if (text.length) out.push(...(prose(text) || [{ t: 'code', text: text.join('\n'), lang: '' }]));
    };
    for (let i = 0; i < lines.length; ) {
      const f = FENCE.exec(lines[i]);
      if (f) {
        flush();
        const code = [];
        const end = (l) => l.trim().length >= f[1].length && l.trim().split('').every((c) => c === f[1][0]);
        i++;
        while (i < lines.length && !end(lines[i])) code.push(lines[i++]);
        i++;
        const body = trimLines(code);
        if (body.length) out.push({ t: 'code', text: body.join('\n'), lang: f[2].trim().split(/[\s,{]/)[0].slice(0, 20) });
        continue;
      }
      const t = table(lines, i);
      if (t) {
        flush();
        out.push(t.block);
        i = t.next;
        continue;
      }
      rest.push(lines[i++]);
    }
    flush();
    return out;
  }

  Sweeter.markdown = { blocks, inline, link };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.markdown;
})(typeof globalThis !== 'undefined' ? globalThis : this);
