// End-to-end check of preview editing in the real browser engine: node e2e/editing.mjs [exe]
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CTRL, createReport, executableFromArgs, startApp, stopApp } from './app.mjs';

const executable = executableFromArgs();
const folder = await mkdtemp(join(tmpdir(), 'mdreader-editing-'));
const file = join(folder, 'edit.md');
await writeFile(file, '');
const app = await startApp(executable, [file], join(folder, 'webview2'));

/** Loads new text through the raw editor, then returns to the preview. */
async function start(text) {
  await app.press('1', 'Digit1', CTRL);
  await app.evaluate(`document.querySelector('.cm-content').focus()`);
  await app.press('a', 'KeyA', CTRL);
  await app.press('Delete', 'Delete', 0, 46);
  // Typed line by line so that the editor's own newline handling is bypassed.
  await app.evaluate(`(() => { const data = new DataTransfer(); data.setData('text/plain', ${JSON.stringify(text)});
    document.querySelector('.cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); })()`);
  await sleep(300);
  await app.press('3', 'Digit3', CTRL);
}

const source = async () => {
  await app.press('s', 'KeyS', CTRL);
  return readFile(file, 'utf8').then((text) => text.replaceAll('\r\n', '\n'));
};

/** Focuses the block around `selector` and selects `word` in it, or puts the caret after it. */
const select = async (selector, word, collapse = false) => {
  await app.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(`#preview-content ${selector}`)});
    root.closest('.content').focus();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (!node.data.includes(${JSON.stringify(word)})) node = walker.nextNode();
    const start = node.data.indexOf(${JSON.stringify(word)});
    getSelection().setBaseAndExtent(node, ${collapse} ? start + ${word.length} : start, node, start + ${word.length});
  })()`);
  await sleep(200);
};
const click = async (selector) => {
  const box = await app.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await app.call('Input.dispatchMouseEvent', { type, ...box, button: 'left', clickCount: 1 });
  }
  await sleep(500);
};
const enter = async () => {
  await app.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await app.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(300);
};

const shiftEnter = async () => {
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8 };
  await app.call('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r' });
  await app.call('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await sleep(300);
};
const inPreview = (expression) => app.evaluate(`(() => { const root = document.querySelector('#preview-content'); return ${expression}; })()`);

const report = createReport();
const check = (name, text, action, expected) =>
  report.check(name, async () => {
    await start(text);
    await action();
    assert.equal(await source(), expected);
  });

try {
  await sleep(1500);
  for (const [name, format, expected] of [
    ['bold', 'bold', 'one **two** three'],
    ['italic', 'italic', 'one *two* three'],
    ['strikethrough', 'strike', 'one ~~two~~ three'],
    ['inline code', 'code', 'one `two` three'],
  ]) {
    await check(`toolbar ${name}`, 'one two three', async () => {
      await select('p', 'two');
      await click(`[data-format="${format}"]`);
    }, expected);
  }
  await check('Ctrl+B', 'one two', async () => {
    await select('p', 'two');
    await app.press('b', 'KeyB', CTRL);
  }, 'one **two**');
  await check('link through the dialog', 'see docs', async () => {
    await select('p', 'docs');
    await click('[data-format="link"]');
    await app.type('https://example.com/a');
    await enter();
  }, 'see [docs](https://example.com/a)');
  await check('toolbar heading and list on the focused block', 'alpha\n\nbeta', async () => {
    await select('p', 'alpha', true);
    await click('[data-format="h2"]');
  }, '## alpha\n\nbeta');
  await check('table insertion', 'alpha', async () => {
    await select('p', 'alpha', true);
    await click('[data-format="table"]');
  }, 'alpha\n\n| Column 1 | Column 2 |\n| --- | --- |\n| cell | cell |');
  await check('table cell typing keeps the alignment', '| A   | B   |\n|:----|----:|\n| one | two |', async () => {
    await select('td', 'one', true);
    await app.type(' more');
    await enter();
  }, '| A   | B   |\n|:----|----:|\n| one more | two |');
  await check('Enter adds a list item with the same marker', '* a\n* b\n\ntail', async () => {
    await select('li:last-child', 'b', true);
    await enter();
    await app.type('c');
  }, '* a\n* b\n* c\n\ntail');
  await check('Enter adds a task', '- [x] done\n\ntail', async () => {
    await select('li', 'done', true);
    await enter();
    await app.type('next');
  }, '- [x] done\n- [ ] next\n\ntail');
  await check('Enter inside a code block adds a line', '```js\nlet a;\n```\n\ntail', async () => {
    await select('pre', 'let a;', true);
    await enter();
    await app.type('let b;');
  }, '```js\nlet a;\nlet b;\n```\n\ntail');
  await check('Enter after a heading directly followed by text', '# Title\nbody', async () => {
    await select('h1', 'Title', true);
    await enter();
    await app.type('new');
  }, '# Title\n\nnew\n\nbody');
  await check('typing trailing spaces and punctuation', 'word', async () => {
    await select('p', 'word', true);
    for (const character of ' and * _x_ [1] # <b>') await app.type(character);
  }, 'word and \\* \\_x\\_ \\[1\\] # \\<b>');
  await check('typing into the empty document', '', async () => {
    await app.evaluate(`document.querySelector('.block-append .content').focus()`);
    await app.type('first');
    await enter();
    await app.type('second');
  }, 'first\n\nsecond');
  await check('editing the block source', 'a\n\n<div>x</div>\n\nb', async () => {
    await click('#preview-content .block-html_block .source-button');
    await app.press('a', 'KeyA', CTRL);
    await app.type('<div>y</div>');
  }, 'a\n\n<div>y</div>\n\nb');

  await check('Ctrl+Z twice keeps the focus in the block', 'aaa', async () => {
    await select('p', 'aaa', true);
    await app.type('1');
    await sleep(700);
    await app.type('2');
    for (let step = 0; step < 2; step++) await app.press('z', 'KeyZ', CTRL);
    assert.equal(await inPreview(`document.activeElement.matches('.content') && root.contains(document.activeElement)`), true);
  }, 'aaa');
  await check('typing goes on after Ctrl+Z', 'aaa', async () => {
    await select('p', 'aaa', true);
    await app.type('1');
    await app.press('z', 'KeyZ', CTRL);
    await app.type('b');
  }, 'aaab');
  await check('the caret stays in place after Ctrl+Z', 'aaa', async () => {
    await select('p', 'aaa', true);
    await app.type('123456');
    await app.press('z', 'KeyZ', CTRL);
    await app.type('b');
  }, 'aaab');
  await check('Ctrl+Z in a source field keeps the field', '<div>x</div>', async () => {
    await click('#preview-content .source-button');
    await app.type('1');
    await app.press('z', 'KeyZ', CTRL);
    assert.equal(await inPreview(`document.activeElement.matches('.source-area')`), true);
  }, '<div>x</div>');
  await check('Ctrl+Z after ticking a task keeps the focus on it', '- [ ] t', async () => {
    await inPreview(`(root.querySelector('input').focus(), root.querySelector('input').click())`);
    await sleep(400);
    await app.press('z', 'KeyZ', CTRL);
    assert.equal(await inPreview(`document.activeElement.matches('input')`), true);
  }, '- [ ] t');
  await check('Enter at the start of a done task keeps it done', '- [x] done\n\ntail', async () => {
    await inPreview(`(() => { root.querySelector('.content').focus();
      getSelection().collapse(root.querySelector('li').lastChild, 0); })()`);
    await enter();
  }, '- [ ]\n- [x] done\n\ntail');
  await check('half a surrogate pair does not block saving', 'abc', async () => {
    await app.press('1', 'Digit1', CTRL);
    await app.evaluate(`(() => { const data = new DataTransfer(); data.setData('text/plain', String.fromCharCode(0xD800));
      const editor = document.querySelector('.cm-content'); editor.focus();
      editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); })()`);
    await sleep(1500);
  }, 'abc\uFFFD');
  await check('retyping a whole done task keeps it done', '- [x] done', async () => {
    await inPreview(`(root.querySelector('.content').focus(), getSelection().selectAllChildren(root.querySelector('li')))`);
    await app.type('new');
  }, '- [x] new');
  await check('a quote with a reference definition is not editable in place', '> see [r]\n>\n> [r]: http://e.com', async () => {
    assert.equal(await inPreview(`root.querySelector('blockquote').isContentEditable`), false);
  }, '> see [r]\n>\n> [r]: http://e.com');
  await check('Shift+Enter at the end of a paragraph', 'a\n\ntail', async () => {
    await select('p', 'a', true);
    await shiftEnter();
    await app.type('x');
  }, 'a\\\nx\n\ntail');
  await check('Shift+Enter at the end of a list item', '- a\n- b', async () => {
    await select('li:last-child', 'b', true);
    await shiftEnter();
    await app.type('c');
  }, '- a\n- b\\\n  c');
  await check('bold ending in punctuation loses no text', '**bold** rest', async () => {
    await select('strong', 'bold', true);
    await app.type('.');
    await inPreview(`(() => { const node = root.querySelector('strong').nextSibling;
      getSelection().setBaseAndExtent(node, 0, node, 1); })()`);
    await app.press('Delete', 'Delete', 0, 46);
    assert.equal(await inPreview(`root.querySelector('p').textContent`), 'bold.rest');
  }, '**bold.**&#114;est');
  await check('line format leaves a code block alone', '```\ncode\n```', async () => {
    await select('pre', 'code', true);
    await click('[data-format="h2"]');
    assert.equal(await app.evaluate(`document.querySelector('#notice').hidden`), false);
  }, '```\ncode\n```');
  await check('line format on an underlined heading', 'Title\n=====', async () => {
    await select('h1', 'Title', true);
    await click('[data-format="h2"]');
  }, '## Title');
  await check('line format in the source editor leaves code alone', '```\ncode\n```', async () => {
    await app.press('1', 'Digit1', CTRL);
    await app.evaluate(`document.querySelector('.cm-content').focus()`);
    await app.press('End', 'End', CTRL, 35);
    await click('[data-format="bullet"]');
  }, '```\ncode\n```');
  await check('the tooltip of a link shows its address', '[x](http://example.com/a "Docs")', async () => {
    assert.equal(await inPreview(`root.querySelector('a').title`), 'http://example.com/a\nDocs\nOpen: Ctrl+click');
  }, '[x](http://example.com/a "Docs")');
} finally {
  report.print();
  await stopApp(app, folder);
}
