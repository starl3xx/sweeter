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
  const MARKS = [['***', 'em', 'strong'], ['**', 'strong'], ['__', 'strong'], ['~~', 's'], ['*', 'em'], ['_', 'em']];

  const at = (re, s, i) => {
    re.lastIndex = i;
    return re.exec(s);
  };

  // Where the stars that open at i close, or -1. Stars come in runs, read
  // whole: one after a space opens emphasis inside this one, and a later
  // run closes the inner ones first (**a ***b*** c**, **g *h***).
  function closingStars(s, i, n) {
    const inner = [];
    let j = i + n;
    if (j >= s.length || /\s/.test(s[j])) return -1;
    while ((j = s.indexOf('*', j)) >= 0) {
      if (s[j - 1] === '\\') {
        j++;
        continue;
      }
      let end = j;
      while (s[end] === '*') end++;
      const before = /\s/.test(s[j - 1]);
      const after = end >= s.length || /\s/.test(s[end]);
      let left = end - j;
      if (before && !after) inner.push(left);
      else if (!before) {
        while (inner.length && left >= inner[inner.length - 1]) left -= inner.pop();
        // Two stars never close one: they are a pair of their own.
        if (!inner.length && left >= n && !(n === 1 && left === 2)) return end - left;
      }
      j = end;
    }
    return -1;
  }

  // Where the marker that opens at i closes, or -1.
  function closing(s, i, mark) {
    if (mark[0] === '*') return closingStars(s, i, mark.length);
    const n = mark.length;
    const from = i + n;
    if (from >= s.length || /\s/.test(s[from])) return -1;
    // An underscore inside a word is part of it (snake_case).
    if (mark[0] === '_' && i > 0 && WORD.test(s[i - 1])) return -1;
    for (let j = s.indexOf(mark, from + 1); j >= 0; j = s.indexOf(mark, j + 1)) {
      if (/\s/.test(s[j - 1]) || s[j - 1] === '\\') continue;
      // One underscore inside a pair of them is the pair's.
      if (n === 1 && (s[j + 1] === mark || s[j - 1] === mark)) continue;
      if (mark[0] === '_' && j + n < s.length && WORD.test(s[j + n])) continue;
      return j;
    }
    return -1;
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
    let out = '';
    let text = '';
    const flush = () => {
      out += escapeHtml(text);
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
          out += '<code>' + escapeHtml(/^ .*\S.* $/.test(code) ? code.slice(1, -1) : code) + '</code>';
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
          out += link(m[2], inline(m[1], level + 1).replace(/<\/?a\b[^>]*>/g, ''));
          i += m[0].length;
          continue;
        }
      }
      if (c === '<') {
        const m = at(BR, s, i);
        if (m) {
          flush();
          out += '<br>';
          i += m[0].length;
          continue;
        }
        // <https://…>: the brackets only mark the address.
        const e = s.indexOf('>', i);
        const url = e > 0 ? s.slice(i + 1, e) : '';
        if (/^https?:\/\/[^\s<]+$/i.test(url)) {
          flush();
          out += link(url, escapeHtml(url));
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
            out += link(url, escapeHtml(url));
            i += url.length;
            continue;
          }
        }
      }
      const mark = MARKS.find((m) => s.startsWith(m[0], i));
      if (mark) {
        const j = closing(s, i, mark[0]);
        if (j > 0) {
          flush();
          const tags = mark.slice(1);
          out += tags.map((t) => '<' + t + '>').join('') + inline(s.slice(i + mark[0].length, j), level + 1) + tags.reverse().map((t) => '</' + t + '>').join('');
          i = j + mark[0].length;
        } else {
          text += mark[0];
          i += mark[0].length;
        }
        continue;
      }
      text += c;
      i++;
    }
    flush();
    return out;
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
      } else if (!open) item = -1;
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
