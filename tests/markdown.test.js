const M = globalThis.Sweeter.markdown;

test('markdown: a table with bold text, links, alignment and an escaped pipe', () => {
  const src = '\n\n| Plan | Price | [Docs](https://example.com/a_(b)) |\n| :--- | ---: | :-: |\n| **Solo** | $4 \\| $9 | `a \\| b` |\n| 团队 | | x<br>y | extra |\n';
  const link = '<a class="u" href="https://example.com/a_(b)" target="_blank" rel="noopener noreferrer" title="https://example.com/a_(b)">Docs</a>';
  eq(M.blocks(src), [{
    t: 'table',
    align: ['', 'right', 'center', ''],
    head: ['Plan', 'Price', link, ''],
    rows: [['<strong>Solo</strong>', '$4 | $9', '<code>a | b</code>', ''], ['团队', '', 'x<br>y', 'extra']], // a longer row keeps its cell
  }]);
  // No outer pipes; an empty header row is left out.
  eq(M.blocks('a | b\n--- | ---\n1 | 2'), [{ t: 'table', align: ['', ''], head: ['a', 'b'], rows: [['1', '2']] }]);
  eq(M.blocks('| | |\n|---|---|\n| 1 | 2 |')[0].head, null);
});

test('markdown: a fence wins over a table in it, and keeps its language', () => {
  eq(M.blocks('```python\n\nx = 1\n\n\n```'), [{ t: 'code', text: 'x = 1', lang: 'python' }]);
  eq(M.blocks('```\n| a | b |\n|---|---|\n```  '), [{ t: 'code', text: '| a | b |\n|---|---|', lang: '' }]);
  eq(M.blocks('````md title="x"\n```js\n1\n```\n````'), [{ t: 'code', text: '```js\n1\n```', lang: 'md' }]);
  eq(M.blocks('```js\r\nlet a;\r\nlet b;'), [{ t: 'code', text: 'let a;\nlet b;', lang: 'js' }]); // never closed
  eq(M.blocks('Before\n```\nx\n```\nafter').map((b) => b.t), ['p', 'code', 'p']);
});

test('markdown: plain blocks are read; what it doesn’t know stays as written', () => {
  eq(M.blocks('# One\n### Three ###\n\nA line\nand *more*\n\n- a\n- b\n1. c\n> q\n> r\n\n---'), [
    { t: 'h1', html: 'One' }, { t: 'h3', html: 'Three' }, { t: 'p', html: 'A line and <em>more</em>' },
    { t: 'ul', html: 'a' }, { t: 'ul', html: 'b' }, { t: 'ol', html: 'c' }, { t: 'quote', html: 'q<br>r' }, { t: 'hr' },
  ]);
  eq(M.blocks(' - a\n - b\n\ntext\n\n  - c').map((b) => b.t), ['ul', 'ul', 'p', 'ul']);
  eq(M.blocks('- a\n\n# H\n\n  - c\n\n---\n   - d').map((b) => b.t), ['ul', 'h1', 'ul', 'hr', 'ul']);
  for (const src of ['- a\n\n  # H\n\n  - nested', '- a\n  > q\n  - nested', '- a\n\n  more of a\n\n  - nested', '- a\n    - nested', '- a\n  - nested', '- a\n\n  - nested', '1. a\n   - nested\n2. b', '<div>hi</div>', '![pic](https://example.com/p.png)', '| a | b |\n|---|']) eq(M.blocks(src), [{ t: 'code', text: src, lang: '' }]);
  eq(M.blocks(''), []);
  eq(M.blocks(null), []);
  eq(M.blocks('\n \n'), []);
});

test('markdown: text styles, and no markup from the author', () => {
  const strip = (s) => s.replace(/ (target|rel|title)="[^"]*"/g, '');
  eq(M.inline('**a** __b__ *c* _d_ ~~e~~ ***f*** **g *h***'), '<strong>a</strong> <strong>b</strong> <em>c</em> <em>d</em> <s>e</s> <em><strong>f</strong></em> <strong>g <em>h</em></strong>');
  eq(M.inline('**a ***b*** c** *d **e** f* **g*h**'), '<strong>a <em><strong>b</strong></em> c</strong> <em>d <strong>e</strong> f</em> <strong>g*h</strong>');
  eq(M.inline('**a** ** b ** *c\\*d* **e'), '<strong>a</strong> ** b ** <em>c*d</em> **e');
  for (const id of ['name_(x)_y', 'a_.b_', 'on_*.js_', 'f_(a_b)']) eq(M.inline(id), id);
  eq(M.inline('_(z)_ _q_!'), '<em>(z)</em> <em>q</em>!');
  eq(M.inline('**a *b c** d'), '<strong>a *b c</strong> d'); // a stray star inside
  eq(M.inline('**a中*文***'), '<strong>a中<em>文</em></strong>');
  eq(M.inline('*a**b* **a**b** ~a~ ~~~~ __init__ _a_b ~~*x*~~'), '<em>a**b</em> <strong>a</strong>b** ~a~ ~~~~ <strong>init</strong> _a_b <s><em>x</em></s>');
  eq(M.inline('snake_case_name 5 * 3 * 2 \\*no\\* **open'), 'snake_case_name 5 * 3 * 2 *no* **open');
  eq(M.inline('中**文**字'), '中<strong>文</strong>字');
  eq(M.inline('``a ` b`` `x'), '<code>a ` b</code> `x');
  eq(strip(M.inline('see https://example.com/x_y_z, or <https://example.org>。')), 'see <a class="u" href="https://example.com/x_y_z">https://example.com/x_y_z</a>, or <a class="u" href="https://example.org">https://example.org</a>。');
  for (const [src, url, after] of [['(https://a.example/x_(y)).', 'https://a.example/x_(y)', ').'], ['(https://a.example/x)', 'https://a.example/x', ')'], ['https://a.example/f(1)?!', 'https://a.example/f(1)', '?!']]) {
    eq(strip(M.inline(src)), (src[0] === '(' ? '(' : '') + '<a class="u" href="' + url + '">' + url + '</a>' + after);
  }
  eq(strip(M.inline('https://example.com/中文')), '<a class="u" href="https://example.com/">https://example.com/</a>中文');
  eq(strip(M.inline('[**a** https://b.example](https://c.example)')), '<a class="u" href="https://c.example"><strong>a</strong> https://b.example</a>');
  eq(M.inline('[x](javascript:alert(1)) <img src=x onerror=1> <b>&amp;'), '[x](javascript:alert(1)) &lt;img src=x onerror=1&gt; &lt;b&gt;&amp;amp;');
  ok(!/<a[^>]* onclick/.test(M.inline('[x](https://e.example/"onclick="1)')), 'a quote can’t leave the address');
  const t = M.blocks('| <script>1</script> |\n|---|\n| "><img> |')[0];
  eq([t.head, t.rows], [['&lt;script&gt;1&lt;/script&gt;'], [['&quot;&gt;&lt;img&gt;']]]);
});

test('markdown: hostile text stays fast', () => {
  const t0 = Date.now();
  for (const s of ['*', '* a', ' *a', '_a', '**a ', '[', '[a](', '`', '~~', '<', 'https://', '(', '\\', '***a']) M.blocks(s.repeat(100000));
  for (const s of ['**a ', ' *a', 'a*', 'https://a.b/)', '[a](https://x(', '<', '`` ` ']) M.inline(s.repeat(4000).slice(0, 4000));
  for (const s of ['|', '-|', ' ', '#', '# ', '- ', '> ', '``` ', '|a\n|-\n']) M.blocks('a|b\n' + s.repeat(50000));
  M.blocks('```' + ' '.repeat(100000) + '`');
  ok(Date.now() - t0 < 3000, Date.now() - t0 + ' ms');
});
