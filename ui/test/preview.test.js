import { test } from 'node:test';
import assert from 'node:assert/strict';
import { window } from './dom.js';
import { event, setup, type } from './preview-setup.js';

const DOCUMENT = '---\ntitle: T\n---\n\n# Head\n\n*   one\n*   two\n\n<div align="center">raw</div>\n\nNote[^1]\n\n[^1]: a footnote\n\n- [ ] task\n';

test('rendering never changes the source', () => {
  const { text } = setup(DOCUMENT);
  assert.equal(text(), DOCUMENT);
});

test('editing one block leaves every other byte alone', () => {
  const { container, text } = setup(DOCUMENT);
  type(container, 'h1', (heading) => (heading.textContent = 'Changed'));
  assert.equal(text(), DOCUMENT.replace('# Head', '# Changed'));
});

test('consecutive edits in different blocks use up-to-date ranges', () => {
  const { container, text } = setup(DOCUMENT);
  type(container, 'h1', (heading) => (heading.textContent = 'A much longer heading than before'));
  type(container, 'li', (item) => (item.textContent = 'first'));
  assert.equal(text(), DOCUMENT.replace('# Head', '# A much longer heading than before').replace('one', 'first'));
});

test('clicking a checkbox flips only its marker', () => {
  const { container, text } = setup(DOCUMENT);
  const box = container.querySelector('input[type="checkbox"]');
  box.checked = true;
  box.dispatchEvent(event('change'));
  assert.equal(text(), DOCUMENT.replace('- [ ] task', '- [x] task'));
});

test('unsafe blocks are read-only and offer their source', () => {
  const { container, text } = setup(DOCUMENT);
  const raw = [...container.querySelectorAll('.block-html_block')][0];
  assert.equal(raw.querySelector('[contenteditable="true"]'), null);
  raw.querySelector('.source-button').click();
  const area = raw.querySelector('textarea');
  assert.equal(area.value, '<div align="center">raw</div>');
  area.value = '<div>new</div>';
  area.dispatchEvent(event('input'));
  assert.equal(text(), DOCUMENT.replace('<div align="center">raw</div>', '<div>new</div>'));
});

test('the trailing block appends a new paragraph', () => {
  const { container, text } = setup('# Head\n');
  type(container, '.block-append p', (paragraph) => (paragraph.textContent = 'tail'));
  assert.equal(text(), '# Head\n\ntail\n');
});

test('typing into an empty document creates its first paragraph', () => {
  const { container, text } = setup('');
  type(container, '.block-append p', (paragraph) => (paragraph.textContent = 'hello'));
  assert.equal(text(), 'hello');
});

test('block formatting applies to the last focused block only', () => {
  const { container, preview, text } = setup('alpha\n\nbeta');
  container.querySelector('.content').dispatchEvent(event('focusin'));
  preview.format('h2');
  assert.equal(text(), '## alpha\n\nbeta');
});

test('a stale preview re-renders instead of writing over newer text', () => {
  const { container, preview, text } = setup('alpha');
  const content = container.querySelector('.content');
  content.dispatchEvent(event('focusin'));
  preview.invalidate();
  content.querySelector('p').textContent = 'overwrite';
  content.dispatchEvent(event('input'));
  assert.equal(text(), 'alpha');
});
