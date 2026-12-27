import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatLines, snippet, wrapInline } from '../src/commands.js';
import { toggleTask } from '../src/markdown/parser.js';
import { md } from './dom.js';

test('line formats toggle and replace each other', () => {
  assert.equal(formatLines('a\nb', 'bullet'), '- a\n- b');
  assert.equal(formatLines('- a\n- b', 'bullet'), 'a\nb');
  assert.equal(formatLines('- a\n- b', 'ordered'), '1. a\n2. b');
  assert.equal(formatLines('## a', 'h1'), '# a');
  assert.equal(formatLines('- [x] a', 'paragraph'), 'a');
});

test('inline markers wrap and unwrap', () => {
  assert.equal(wrapInline('a', 'bold'), '**a**');
  assert.equal(wrapInline('**a**', 'bold'), 'a');
});

test('link snippets protect addresses with spaces and unknown names fail', () => {
  assert.equal(snippet('link', { url: 'my file.md', label: 'x' }), '[x](<my file.md>)');
  assert.throws(() => snippet('nope'), /Unknown snippet/);
});

test('task toggling ignores look-alikes inside code and missing items', () => {
  const source = '```\n- [ ] code\n```\n\n- [ ] real';
  assert.equal(toggleTask(md, source, 0), '```\n- [ ] code\n```\n\n- [x] real');
  assert.equal(toggleTask(md, source, 3), source);
});
