// Light coloring for the code in an X Article: comments, strings, keywords
// and numbers, in the languages people write about most. Not a parser: one
// pass over the text finds those four and leaves the rest as it is, so the
// colored code always reads the same as the code (tests/code.test.js).
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});
  const { escapeHtml: h } = Sweeter.util;

  const words = (s) => new Set(s.split(' '));
  const VALUES = words('true false null nil None True False undefined NaN Infinity');

  // Pieces of the patterns below. Each is one plain run, so a long text
  // takes one pass whatever it holds.
  const SLASH = '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)';
  const HASH = '(?<![^\\s;(])#[^\\n]*';
  const DQ = '"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?';
  const SQ = "'(?:[^'\\\\\\n]|\\\\[\\s\\S])*'?";
  const TICK = '`(?:[^`\\\\]|\\\\[\\s\\S])*`?';
  // A quote inside a word is an apostrophe.
  const LOOSE = '(?<!\\w)(?:' + DQ + '|' + SQ + ')';
  const TRIPLE = '"""[\\s\\S]*?(?:"""|$)|\'\'\'[\\s\\S]*?(?:\'\'\'|$)';
  // 'a' is a character and 'a (Rust) a lifetime.
  const CHAR = "'(?:[^'\\\\\\n]|\\\\[^\\n][^'\\n]{0,8})'";
  const NUMBER = '\\b(?:0[xXbBoO][\\da-fA-F_]+|\\d[\\d_]*(?:\\.\\d[\\d_]*)?(?:[eE][+-]?\\d+)?)\\w*';
  const NAME = '[A-Za-z_$][\\w$]*';

  const lang = (label, comment, string, keywords, o) => Object.assign({ label, re: new RegExp('(' + comment + ')|(' + string + ')|(' + NUMBER + ')|(' + ((o && o.name) || NAME) + ')', 'g'), keywords: words(keywords) }, o);

  const JS = 'async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield';
  const C = 'auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while bool';
  const LANGS = {
    js: lang('JavaScript', SLASH, DQ + '|' + SQ + '|' + TICK, JS),
    ts: lang('TypeScript', SLASH, DQ + '|' + SQ + '|' + TICK, JS + ' abstract any as boolean declare enum implements interface keyof namespace never number private protected public readonly satisfies string type unknown'),
    py: lang('Python', '#[^\\n]*', TRIPLE + '|' + DQ + '|' + SQ, 'and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield self'),
    json: lang('JSON', SLASH, DQ, '', { keyAt: /^\s*:/ }),
    sh: lang('Shell', HASH, '(?<!\\w)(?:"(?:[^"\\\\]|\\\\[\\s\\S])*"?|\'[^\']*\'?)', 'if then else elif fi for in do done while until case esac function select return exit export local readonly set unset source alias echo cd sudo', { name: '[A-Za-z_][\\w-]*' }),
    swift: lang('Swift', SLASH, TRIPLE + '|' + DQ, 'actor any as associatedtype async await break case catch class continue convenience default defer deinit didSet do else enum extension fallthrough final for func get guard if import in indirect init inout internal is isolated lazy let mutating nonisolated open operator override private protocol public repeat required rethrows return self Self set some static struct subscript super switch throw throws try typealias unowned var weak where while willSet'),
    go: lang('Go', SLASH, DQ + '|' + TICK + '|' + CHAR, 'any bool break byte case chan const continue default defer else error fallthrough float32 float64 for func go goto if import int int32 int64 interface map package range return rune select string struct switch type uint uint64 var'),
    rust: lang('Rust', SLASH, '"(?:[^"\\\\]|\\\\[\\s\\S])*"?|' + CHAR, 'as async await bool break const continue crate dyn else enum extern f32 f64 fn for i32 i64 if impl in let loop match mod move mut pub ref return self Self static str struct super trait type u8 u32 u64 unsafe use usize where while'),
    java: lang('Java', SLASH, TRIPLE + '|' + DQ + '|' + CHAR, 'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long new package private protected public record return short static super switch synchronized this throw throws try var void volatile while'),
    kotlin: lang('Kotlin', SLASH, TRIPLE + '|' + DQ + '|' + CHAR, 'abstract as break by catch class companion const continue data do else enum finally for fun if import in inline interface internal is lateinit object open override package private protected public return sealed super suspend this throw try typealias val var when while'),
    c: lang('C', SLASH, DQ + '|' + CHAR, C),
    cpp: lang('C++', SLASH, DQ + '|' + CHAR, C + ' catch class constexpr delete explicit final friend namespace new noexcept nullptr operator override private protected public template this throw try typename using virtual'),
    cs: lang('C#', SLASH, DQ + '|' + CHAR, C + ' abstract as async await base byte catch class decimal delegate event finally foreach get in interface internal is lock namespace new object out override params private protected public readonly record ref sealed set string this throw try using var virtual where yield'),
    rb: lang('Ruby', HASH, DQ + '|' + SQ, 'alias and attr_accessor attr_reader begin break case class def do else elsif end ensure for if in include module next not or private raise redo require rescue retry return self super then undef unless until when while yield'),
    php: lang('PHP', SLASH + '|' + HASH, DQ + '|' + SQ, 'abstract array as break case catch class const continue default do echo else elseif extends final finally fn for foreach function global if implements interface match namespace new private protected public readonly return static switch this throw trait try use var while yield'),
    sql: lang('SQL', '--[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)', "'(?:[^']|'')*'?|" + '"[^"\\n]*"?', 'add all alter and as asc begin between by case check column commit constraint create cross database default delete desc distinct drop else end exists foreign from full group having if in index inner insert into is join key left like limit not null on or order outer primary references returning right rollback select set table then to union unique update using values view when where with', { fold: true }),
    css: lang('CSS', '\\/\\*[\\s\\S]*?(?:\\*\\/|$)', DQ + '|' + SQ, '@media @import @supports @keyframes @layer @container @property @font-face !important', { keyAt: /^:(?=[ \t])/, name: '@[a-z-]+|![a-z]+|#?[A-Za-z_-][\\w-]*' }),
    yaml: lang('YAML', HASH, LOOSE, 'yes no on off', { keyAt: /^[ \t]*:(?!\S)/, name: '[A-Za-z_][\\w.-]*' }),
    toml: lang('TOML', HASH, TRIPLE + '|' + DQ + '|' + SQ, '', { keyAt: /^[ \t]*=/, name: '[A-Za-z_][\\w.-]*' }),
    sol: lang('Solidity', SLASH, DQ + '|' + SQ, 'abstract address assembly bool break bytes bytes32 calldata constant constructor continue contract delete do else emit enum error event external fallback for function if immutable import indexed interface internal is library mapping memory modifier new override payable pragma private public pure receive require return returns revert storage string struct uint uint8 uint256 int int256 unchecked using view virtual while'),
    html: { label: 'HTML', markup: true },
    xml: { label: 'XML', markup: true },
    diff: { label: 'Diff', lines: true },
    text: { label: 'Text' },
    md: { label: 'Markdown' },
    latex: { label: 'LaTeX' },
  };
  const ALIASES = {
    javascript: 'js', jsx: 'js', mjs: 'js', cjs: 'js', node: 'js', typescript: 'ts', tsx: 'ts', python: 'py', python3: 'py', jsonc: 'json', json5: 'json', jsonl: 'json',
    bash: 'sh', zsh: 'sh', shell: 'sh', console: 'sh', terminal: 'sh', 'shell-session': 'sh', golang: 'go', rs: 'rust', kt: 'kotlin', h: 'c', 'c++': 'cpp', cc: 'cpp', hpp: 'cpp', csharp: 'cs', 'c#': 'cs',
    ruby: 'rb', scss: 'css', less: 'css', yml: 'yaml', solidity: 'sol', htm: 'html', svg: 'xml', patch: 'diff', txt: 'text', plaintext: 'text', plain: 'text', markdown: 'md', tex: 'latex', postgresql: 'sql', postgres: 'sql', mysql: 'sql', sqlite: 'sql',
  };
  const find = (name) => {
    const n = String(name || '').toLowerCase();
    const id = Object.prototype.hasOwnProperty.call(ALIASES, n) ? ALIASES[n] : n;
    return Object.prototype.hasOwnProperty.call(LANGS, id) ? LANGS[id] : null;
  };

  // The language's name for the code's header: ours, or the author's word.
  const codeLabel = (name) => (find(name) || {}).label || String(name || '') || 'Code';

  const span = (k, s) => '<span class="k' + k + '">' + h(s) + '</span>';
  // Longer code shows without color: thousands of colored pieces would make
  // the page slow to scroll.
  const COLOR_MAX = 40000;

  function scan(text, l) {
    let out = '';
    let last = 0;
    l.re.lastIndex = 0;
    for (let m; (m = l.re.exec(text)); ) {
      if (!m[0]) {
        l.re.lastIndex++;
        continue;
      }
      let k = '';
      if (m[1] !== undefined) k = 'c';
      else if (m[3] !== undefined) k = 'n';
      else {
        // A key: the name before a colon (JSON, YAML, CSS) or an equals sign.
        const key = !!l.keyAt && l.keyAt.test(text.slice(m.index + m[0].length, m.index + m[0].length + 40));
        if (m[2] !== undefined) k = key ? 'k' : 's';
        else if (VALUES.has(m[0])) k = 'n';
        else if (key || l.keywords.has(l.fold ? m[0].toLowerCase() : m[0])) k = 'k';
      }
      if (!k) continue;
      out += h(text.slice(last, m.index)) + span(k, m[0]);
      last = m.index + m[0].length;
    }
    return out + h(text.slice(last));
  }

  // HTML and XML: comments, tag names, and the values inside a tag.
  function markup(text) {
    let out = '';
    let last = 0;
    for (const m of text.matchAll(/<!--[\s\S]*?(?:-->|$)|<\/?[A-Za-z][\w:.-]*[^<>]*>?/g)) {
      out += h(text.slice(last, m.index));
      last = m.index + m[0].length;
      if (m[0].startsWith('<!--')) {
        out += span('c', m[0]);
        continue;
      }
      const name = /^<\/?[\w:.-]+/.exec(m[0])[0];
      const open = name.startsWith('</') ? 2 : 1;
      out += h(name.slice(0, open)) + span('k', name.slice(open)) + m[0].slice(name.length).split(/("[^"]*"|'[^']*')/).map((s, i) => (i % 2 ? span('s', s) : h(s))).join('');
    }
    return out + h(text.slice(last));
  }

  const diff = (text) => text.split('\n').map((l) => (/^(\+\+\+|---|diff |index )/.test(l) ? span('c', l) : l[0] === '+' ? span('s', l) : l[0] === '-' ? span('n', l) : l.startsWith('@@') ? span('k', l) : h(l))).join('\n');

  // The code as HTML: the same characters, some of them in a colored span.
  function codeHtml(text, name) {
    const s = String(text == null ? '' : text);
    const l = find(name);
    if (!l || s.length > COLOR_MAX) return h(s);
    return l.re ? scan(s, l) : l.markup ? markup(s) : l.lines ? diff(s) : h(s);
  }

  Sweeter.code = { codeHtml, codeLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.code;
})(typeof globalThis !== 'undefined' ? globalThis : this);
