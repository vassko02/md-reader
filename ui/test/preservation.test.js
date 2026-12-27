import { test } from 'node:test';
import assert from 'node:assert/strict';
import { md, renderBlocks, window } from './dom.js';
import { openBlock, writeBack, separators } from '../src/markdown/writeback.js';
import { merge3 } from '../src/markdown/merge.js';

const FIXTURES = {
  'setext heading': 'Title\n=====',
  'closed ATX heading': '## Title ##',
  'hard wrapped paragraph': 'one two\nthree four\nfive',
  'two-space hard break': 'one  \ntwo',
  'underscore emphasis': 'a __strong__ and _soft_ ~~gone~~ word',
  'reference link': 'see [the docs][ref] now\n\n[ref]: https://example.com/a "Docs"',
  'bare and angle links': 'go to https://example.com/x or <https://example.com/y>',
  'entities and escapes': '&copy; 2026 \\* not emphasis \\_ 1\\. item',
  'star list': '*   first\n*   second\n    * nested',
  'lazy ordered list': '1. one\n1. two\n1. three',
  'loose list': '- a\n\n- b',
  'task list': '- [ ] open\n- [x] done',
  'aligned table': '| Name    |   Qty |\n|:--------|------:|\n| apple   |     1 |',
  'quote': '> quoted **text**\n> second line',
  'tilde fence': '~~~js title\nconst a = `b`;\n~~~',
  'indented code': '    indented\n      more',
  'image': '![logo](images/my%20logo.png "Logo")',
  'angle destination': '[file](<my file.md>)',
  'accented text': 'Crème **brûlée**',
  'non-breaking space': 'a\u00a0b and c&nbsp;d',
};

function open(source) {
  const { env, items } = renderBlocks(source);
  const item = items[0];
  return { env, ...item, session: openBlock(md, env, item.block, item.text, item.element) };
}

for (const [name, source] of Object.entries(FIXTURES)) {
  test(`editable without change keeps the source: ${name}`, () => {
    const { env, element, text, session } = open(source);
    assert.ok(session, 'block should be editable in place');
    assert.deepEqual(writeBack(md, env, session, element), { text, faithful: true });
  });
}

function editText(element, from, to) {
  const walker = window.document.createTreeWalker(element, window.NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.data.includes(from)) continue;
    node.data = node.data.replace(from, to);
    return;
  }
  assert.fail(`text not found: ${from}`);
}

const EDITS = [
  ['setext heading', 'Title', 'Heading', 'Heading\n======='],
  ['hard wrapped paragraph', 'three', '3', 'one two\n3 four\nfive'],
  ['two-space hard break', 'two', '2', 'one  \n2'],
  ['underscore emphasis', 'word', 'term', 'a __strong__ and _soft_ ~~gone~~ term'],
  ['reference link', 'the docs', 'the manual', 'see [the manual][ref] now'],
  ['star list', 'second', '2nd', '*   first\n*   2nd\n    * nested'],
  ['lazy ordered list', 'two', '2', '1. one\n1. 2\n1. three'],
  ['aligned table', 'apple', 'pear', '| Name    |   Qty |\n|:--------|------:|\n| pear   |     1 |'],
  ['tilde fence', 'const', 'let', '~~~js title\nlet a = `b`;\n~~~'],
  ['accented text', 'Crème', 'Crêpe', 'Crêpe **brûlée**'],
];

for (const [name, from, to, expected] of EDITS) {
  test(`edit keeps surrounding formatting: ${name}`, () => {
    const { env, element, session } = open(FIXTURES[name]);
    editText(element, from, to);
    assert.deepEqual(writeBack(md, env, session, element), { text: expected, faithful: true });
  });
}

test('typed markdown characters stay literal text', () => {
  const { env, element, session } = open('plain');
  editText(element, 'plain', '# not *a* [heading](x) <b> a_b &amp;');
  const { text, faithful } = writeBack(md, env, session, element);
  assert.ok(faithful);
  const html = md.render(text);
  assert.doesNotMatch(html, /<(h1|em|a|b)\b/);
});

test('raw HTML, frontmatter and footnotes are not editable in place', () => {
  for (const source of ['<div>x</div>', 'a <sub>b</sub>', '---\ntitle: x\n---', 'note[^1]']) {
    assert.equal(open(source).session, null, source);
  }
});

test('a task item that was just created stays a task', () => {
  const { env, element, session } = open('- [ ] one');
  const item = window.document.createElement('li');
  item.setAttribute('data-task', 'open');
  element.querySelector('ul').append(item);
  assert.deepEqual(writeBack(md, env, session, element), { text: '- [ ] one\n- [ ]', faithful: true });
});

test('unsupported content is rejected instead of being dropped', () => {
  const { env, element, session, text } = open('plain');
  element.firstElementChild.append(window.document.createElement('video'));
  assert.deepEqual(writeBack(md, env, session, element), { text, faithful: false });
});

test('a split heading does not merge with the paragraph that follows it', () => {
  const source = '# Title\ntext';
  const { env } = renderBlocks(source);
  assert.deepEqual(separators(md, env, source, 0, 7, '# Title\n\nnew'), { prefix: '', suffix: '\n' });
  assert.deepEqual(separators(md, env, source, 0, 7, '# Other'), { prefix: '', suffix: '' });
});

test('text appended to a document is separated from the last block', () => {
  const source = 'para\n';
  const { env } = renderBlocks(source);
  assert.deepEqual(separators(md, env, source, 4, 4, 'new'), { prefix: '\n\n', suffix: '' });
});

test('merge prefers the edit where formatting and edit collide', () => {
  assert.equal(merge3('a b c', 'a   b c', 'a x c'), 'a   x c');
  assert.equal(merge3('- a', '* a', '+ a'), '+ a');
});
