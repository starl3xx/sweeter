const { codeHtml, codeLabel } = globalThis.Sweeter.code;
const { escapeHtml } = globalThis.Sweeter.util;
const parts = (html) => Array.from(html.matchAll(/<span class="k(\w)">([\s\S]*?)<\/span>/g), (m) => m[1] + ':' + m[2]);

test('code: comments, strings, keywords and numbers are colored', () => {
  eq(parts(codeHtml('def f(x): # "no"\n  return x + 0.5 if x else None', 'python')), ['k:def', 'c:# &quot;no&quot;', 'k:return', 'n:0.5', 'k:if', 'k:else', 'n:None']);
  eq(parts(codeHtml('const a1 = `x ${y}`; // it’s', 'ts')), ['k:const', 's:`x ${y}`', 'c:// it’s']);
  eq(parts(codeHtml('{"a": "b", "n": [1, true]}', 'json')), ['k:&quot;a&quot;', 's:&quot;b&quot;', 'k:&quot;n&quot;', 'n:1', 'n:true']);
  eq(parts(codeHtml('echo "hi" # done\ncurl http://a.example/#top', 'bash')), ['k:echo', 's:&quot;hi&quot;', 'c:# done']);
  eq(parts(codeHtml('SELECT id FROM t -- all', 'sql')), ['k:SELECT', 'k:FROM', 'c:-- all']);
  eq(parts(codeHtml('fn f<\'a>(c: char) { \'x\' }', 'rust')), ['k:fn', 's:&#39;x&#39;'].map((x) => x.replace('&#39;x&#39;', escapeHtml("'x'"))));
  eq(parts(codeHtml('url: https://a.example\nwhy: don\'t # c', 'yaml')), ['k:url', 'k:why', 'c:# c']);
  eq(parts(codeHtml('<!-- c --><a href="x">don\'t</a>', 'html')), ['c:&lt;!-- c --&gt;', 'k:a', 's:&quot;x&quot;', 'k:a']);
  eq(parts(codeHtml('--- a\n@@ 1 @@\n-x\n+y\n z', 'diff')), ['c:--- a', 'k:@@ 1 @@', 'n:-x', 's:+y']);
});

test('code: no color without a known language, and names for the header', () => {
  for (const l of ['', undefined, 'constructor', '__proto__', 'brainf']) eq(codeHtml('if (a < 1) "b"', l), escapeHtml('if (a < 1) "b"'));
  eq(['py', 'TSX', 'c++', 'brainf', '', undefined, 'constructor'].map(codeLabel), ['Python', 'TypeScript', 'C++', 'brainf', 'Code', 'Code', 'constructor']);
  eq(codeHtml('if 1 '.repeat(9000), 'js').includes('<span'), false); // very long
});

test('code: the colored text is the code, whatever it holds, and stays fast', () => {
  const nasty = ['/* open', '"open\nnext', '`${`', "'", '\\', '"\\', '"""', "'''a", '<', '</', '<a "', '<!--', '&lt;', '#', '$a', '0x', '1e', '1_000.5e-3kg', '🚀"é"', '@media', '-- x', 'key: v', '\r\n\t', ''];
  const all = nasty.join(' ') + nasty.slice().reverse().join('\n');
  const t0 = Date.now();
  for (const l of ['js', 'ts', 'py', 'json', 'sh', 'swift', 'go', 'rust', 'java', 'kotlin', 'c', 'cpp', 'cs', 'rb', 'php', 'sql', 'css', 'yaml', 'toml', 'sol', 'html', 'xml', 'diff', 'text', 'md', 'latex']) {
    for (const s of nasty.concat(all)) eq(codeHtml(s, l).replace(/<\/?span[^>]*>/g, ''), escapeHtml(s), l);
    for (const s of ['/*', '"', "'", '`', '<a ', '<!--', '"""', '\\"', '1', ' ', '#', 'a:']) codeHtml(s.repeat(13000), l);
  }
  ok(Date.now() - t0 < 5000, Date.now() - t0 + ' ms');
});
