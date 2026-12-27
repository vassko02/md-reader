import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { md, renderBlocks, window } from './dom.js';
import { event, key, setup, type } from './preview-setup.js';
import { openBlock, writeBack } from '../src/markdown/writeback.js';
import { formatRange } from '../src/commands.js';
import { debounce } from '../src/debounce.js';

const fragment = (html) => {
  const template = window.document.createElement('template');
  template.innerHTML = html;
  return template.content;
};

/** Writes the block back after its DOM was replaced by what the browser would leave behind. */
function rewrite(source, html) {
  const { env, items } = renderBlocks(source);
  const [{ block, element, text }] = items;
  const session = openBlock(md, env, block, text, element);
  assert.ok(session, 'block should be editable');
  element.replaceChildren(fragment(html));
  return writeBack(md, env, session, element);
}

test('the delayed render after undo leaves the focused block alone', () => {
  const { container, preview } = setup('aaa');
  const content = container.querySelector('.content');
  content.focus();
  content.dispatchEvent(event('focusin'));
  content.dispatchEvent(key('z', { ctrlKey: true }));
  const focused = window.document.activeElement;
  assert.ok(focused.matches('.content'));

  preview.renderIfStale();

  assert.equal(window.document.activeElement, focused);
});

test('a task keeps its state when editing removes its checkbox', () => {
  assert.equal(rewrite('- [x] done', '<ul data-mk="-"><li data-task="done">new</li></ul>').text, '- [x] new');
});

test('a parent task does not take over the checkbox of a nested one', () => {
  const html = `<ul data-mk="-"><li data-task="open">parent<ul data-mk="-">
    <li data-task="done"><input type="checkbox" checked>child</li></ul></li></ul>`;
  assert.equal(rewrite('- [ ] parent\n  - [x] child', html).text, '- [ ] parent\n  - [x] child');
});

test('a task split off a done one starts open', () => {
  const { container, text } = setup('- [x] done');
  type(container, 'li', (item) => {
    const copy = item.cloneNode(false);
    copy.textContent = 'next';
    item.after(copy);
  });
  assert.equal(text(), '- [x] done\n- [ ] next');
});

test('a block holding a reference definition is edited as source only', () => {
  for (const source of ['> see [r]\n>\n> [r]: http://e.com', '- item\n\n  [r]: http://e.com']) {
    const { container, text } = setup(source);
    assert.equal(container.querySelector('.block:not(.block-append) [contenteditable="true"]'), null, source);
    assert.equal(text(), source);
  }
});

for (const [name, source, html, expected] of [
  ['the placeholder after Shift+Enter', 'a', '<p>a<br><br></p>', 'a'],
  ['text typed after Shift+Enter', 'a', '<p>a<br>x<br></p>', 'a\\\nx'],
  ['an empty wrapper behind the placeholder', 'a', '<p>a<br><br><span></span></p>', 'a'],
  ['Shift+Enter at the end of a list item', '- a', '<ul data-mk="-"><li>a<br><br></li></ul>', '- a'],
  ['a break at the end of bold text', '**a** b', '<p><strong>a<br></strong> b</p>', '**a**\\\n b'],
  ['a break ending bold text at the end', '**a**', '<p><strong>a<br><br></strong></p>', '**a**'],
  ['bold ending in punctuation before a word', '**bold** rest', '<p><strong>bold.</strong>rest</p>', '**bold.**&#114;est'],
  ['bold starting with punctuation after a word', 'a **bold**', '<p>a<strong>(bold)</strong></p>', '&#97;**(bold)**'],
  ['bold ending in code before a word', '**b** x', '<p><strong><code>c</code></strong>x</p>', '**`c`**&#120;'],
  ['underscores inside a word', '__bold__ rest', '<p><strong data-mk="__">bold</strong>rest</p>', '__bold__&#114;est'],
]) {
  test(`typed text survives: ${name}`, () => {
    assert.deepEqual(rewrite(source, html), { text: expected, faithful: true });
  });
}

test('the source button of an outdated preview opens the current text of the block', () => {
  const { container, change } = setup('<div>x</div>');
  const button = container.querySelector('.source-button');
  change('new paragraph\n\n<div>x</div>');
  button.click();
  assert.equal(container.querySelector('textarea').value, '<div>x</div>');
});

test('the source button of a block that changed meanwhile does nothing', () => {
  const { container, change, text } = setup('<div>x</div>');
  const button = container.querySelector('.source-button');
  change('<div>y</div>');
  button.click();
  assert.equal(container.querySelector('textarea'), null);
  assert.equal(text(), '<div>y</div>');
});

test('a source field outlived by an outside change writes to the right place', () => {
  const { container, change, text } = setup('<div>x</div>');
  container.querySelector('.source-button').click();
  const area = container.querySelector('textarea');
  change('above\n\n<div>x</div>');
  area.value = '<div>z</div>';
  area.dispatchEvent(event('input'));
  assert.equal(text(), 'above\n\n<div>z</div>');
});

test('a checkbox clicked in an outdated preview toggles the right line', () => {
  const { container, change, text } = setup('- [ ] task');
  const box = container.querySelector('input[type="checkbox"]');
  change('intro\n\n- [ ] task');
  box.checked = true;
  box.dispatchEvent(event('change'));
  assert.equal(text(), 'intro\n\n- [x] task');
});

test('line formats leave code, tables and frontmatter untouched', () => {
  for (const source of ['```\ncode\n```', '    indented', '| a |\n|---|\n| b |', '---\nt: x\n---', '- item\n\n  ```\n  c\n  ```']) {
    const { container, preview, notices, text } = setup(source);
    // Opening the source makes it the block the toolbar works on, even when it is not editable in place.
    container.querySelector('.source-button').click();
    preview.format('h2');
    preview.format('bullet');
    assert.equal(text(), source);
    assert.ok(notices.length >= 1, source);
  }
  assert.equal(formatRange(md, 'a\n\n```\nb\n```', 3, 3, 'quote'), null);
  assert.deepEqual(formatRange(md, 'a\n\n```\nb\n```', 0, 0, 'h1'), { first: 0, last: 0, text: '# a' });
});

test('line formats handle underlined headings as one heading', () => {
  assert.equal(formatRange(md, 'Title\n=====', 0, Infinity, 'h2').text, '## Title');
  assert.equal(formatRange(md, 'Title\n=====', 0, Infinity, 'h1').text, 'Title');
  assert.equal(formatRange(md, 'Title\n---', 0, 0, 'paragraph').text, 'Title');
  assert.equal(formatRange(md, '> Title\n> ===', 0, Infinity, 'quote').text, '# Title');
  assert.deepEqual(formatRange(md, 'x\n\nTitle\n===\ny', 3, 3, 'bullet'), { first: 2, last: 3, text: '- Title' });
});

test('link tooltips show the address and keep the title of the document', () => {
  const { container, links, text } = setup('[x](http://e.com "http://safe.example") and [y](http://f.com)\n\n<a href="http://g.com">raw</a>');
  const [first, second, raw] = container.querySelectorAll('a');
  assert.equal(first.title, 'http://e.com\nhttp://safe.example\nOpen: Ctrl+click');
  assert.equal(second.title, 'http://f.com\nOpen: Ctrl+click');
  type(container, 'p', (paragraph) => paragraph.append('!'));
  assert.equal(text().split('\n')[0], '[x](http://e.com "http://safe.example") and [y](http://f.com)!');

  raw.click();
  assert.deepEqual(links, []);
  raw.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  raw.dispatchEvent(key('Enter', { ctrlKey: true }));
  assert.deepEqual(links, ['http://g.com', 'http://g.com']);
});

test('the debounced report cannot be postponed for ever', async () => {
  let calls = 0;
  const report = debounce(() => calls++, 60, 150);
  for (let repeat = 0; repeat < 30; repeat++) {
    report.schedule();
    await sleep(10);
  }
  assert.ok(calls >= 1, 'continuous calls must still be reported');
  await sleep(150);
  const settled = calls;
  report.schedule();
  report.flush();
  await sleep(150);
  assert.equal(calls, settled + 1);
});

const activeElement = () => window.document.activeElement;
const undo = () => activeElement().dispatchEvent(key('z', { ctrlKey: true }));

/** Focuses the first paragraph, types `typed` at `offset` and leaves the caret behind it. */
function typeAt(container, offset, typed) {
  const content = container.querySelector('.content');
  content.focus();
  content.dispatchEvent(event('focusin'));
  const node = content.querySelector('p').firstChild;
  node.insertData(offset, typed);
  window.getSelection().collapse(node, offset + typed.length);
  content.dispatchEvent(event('input'));
}

for (const [name, offset, typed] of [['at the end', 3, '123456'], ['in the middle', 1, 'xy']]) {
  test(`undo puts the caret back where the typing was: ${name}`, () => {
    const { container, text } = setup('aaa');
    typeAt(container, offset, typed);
    undo();
    const { focusNode, focusOffset } = window.getSelection();
    assert.equal(text(), 'aaa');
    assert.deepEqual([focusNode.data, focusOffset], ['aaa', offset]);
  });
}

test('undo in a source field keeps the field and its caret', () => {
  const { container, text } = setup('<div>x</div>');
  container.querySelector('.source-button').click();
  const area = activeElement();
  area.value = '<div>x1</div>';
  area.setSelectionRange(7, 7);
  area.dispatchEvent(event('input'));

  undo();

  assert.equal(text(), '<div>x</div>');
  assert.ok(activeElement().matches('.source-area'));
  assert.equal(activeElement().value, '<div>x</div>');
  assert.equal(activeElement().selectionStart, 6);
});

test('undo after ticking a task keeps the focus on its checkbox', () => {
  const { container, text } = setup('text\n\n- [ ] a\n- [ ] b');
  const box = container.querySelectorAll('input')[1];
  box.focus();
  box.checked = true;
  box.dispatchEvent(event('change'));

  undo();

  assert.equal(text(), 'text\n\n- [ ] a\n- [ ] b');
  assert.equal(activeElement(), container.querySelectorAll('input')[1]);
});

test('Enter at the start of a done task keeps the state with its text', () => {
  const { container, text } = setup('- [x] done');
  type(container, 'li', (item) => {
    const copy = item.cloneNode(false);
    copy.append(item.lastChild);
    item.append(window.document.createElement('br'));
    item.after(copy);
  });
  assert.equal(text(), '- [ ]\n- [x] done');
});

test('a newly loaded document forgets the block last worked on', () => {
  const { container, preview, change, text } = setup('alpha\n\nbeta');
  container.querySelector('.content').dispatchEvent(event('focusin'));
  change('one\n\ntwo');
  preview.reset();
  preview.format('h2');
  assert.equal(text(), 'one\n\ntwo');
});

test('a title inside a link cannot hide its address', () => {
  const source = '[![a](p.png "http://safe.example")](http://e.com) end\n\n<a href="http://f.com"><span title="http://safe.example">x</span></a>';
  const { container, text } = setup(source);
  for (const link of container.querySelectorAll('a')) {
    assert.equal(link.querySelector('[title]'), null);
    assert.ok(link.title.startsWith(link.getAttribute('href')));
  }
  type(container, 'p', (paragraph) => paragraph.append('!'));
  assert.equal(text(), source.replace(' end', ' end!'));
});
