// End-to-end check of the built application: node e2e/smoke.mjs [path\to\MdReader.exe]
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CTRL, createReport, executableFromArgs, startApp, stopApp } from './app.mjs';

const executable = executableFromArgs();
const folder = await mkdtemp(join(tmpdir(), 'mdreader e2e café '));
const file = join(folder, 'naïve document.md');
const source = [
  '---', 'title: Sample', '---', '', 'Title', '===', '', 'A long paragraph that', 'is wrapped over lines.', '',
  '*   first', '*   second', '', '- [ ] task', '', '| A   | B |', '|-----|---|', '| one | 2 |', '',
  '![dot](dot.png) ![remote](https://example.com/x.png)', '', '<div onclick="window.pwned=1">raw</div>', '',
  '<img src="x" onerror="window.pwned=1">', '', '<script>window.pwned=1</script>', '', '```js', 'const a = 1;', '```', '',
].join('\r\n');
const original = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(source)]);
await writeFile(file, original);
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
await writeFile(join(folder, 'dot.png'), Buffer.from(PIXEL, 'base64'));

const app = await startApp(executable, [file], join(folder, 'webview2'));
const report = createReport();
const { check } = report;
const saved = async () => (await readFile(file)).subarray(3).toString();
const focusEnd = (selector) =>
  app.evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)});
    node.closest('.content').focus(); getSelection().collapse(node.firstChild, node.firstChild.length); })()`);
const shot = async (name) => {
  const { data } = await app.call('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(process.env.E2E_SHOTS ?? folder, `${name}.png`), Buffer.from(data, 'base64'));
};

try {
  await sleep(1500);
  await check('opens the file given on the command line', async () => {
    assert.equal(await app.evaluate(`document.querySelector('#status-file').textContent`), file);
    assert.match(await app.evaluate(`document.querySelector('.cm-content').textContent`), /A long paragraph/);
  });
  await check('loads relative images and blocks remote ones', async () => {
    assert.equal(await app.evaluate(`document.querySelector('img[alt="dot"]').naturalWidth`), 1);
    assert.equal(await app.evaluate(`document.querySelector('img[alt="remote"]').hasAttribute('src')`), false);
  });
  await check('runs nothing from the document', async () => {
    assert.equal(await app.evaluate(`window.pwned ?? null`), null);
  });
  await check('switching views and saving without edits keeps every byte', async () => {
    for (const [key, view] of [['1', 'raw'], ['3', 'preview'], ['2', 'split']]) {
      await app.press(key, `Digit${key}`, CTRL);
      assert.equal(await app.evaluate(`document.body.dataset.view`), view);
    }
    await focusEnd('#preview-content p');
    await app.press('s', 'KeyS', CTRL);
    assert.deepEqual(await readFile(file), original);
  });
  await shot('split');
  await check('typing in the preview rewrites only that block and follows in the source', async () => {
    await focusEnd('#preview-content li');
    await app.type(' item');
    assert.match(await app.evaluate(`document.querySelector('.cm-content').textContent`), /first item/);
    assert.match(await app.evaluate(`document.querySelector('#status-state').textContent`), /Unsaved/);
    await app.press('s', 'KeyS', CTRL);
    assert.equal(await saved(), source.replace('*   first', '*   first item'));
  });
  await check('Ctrl+Z in the preview undoes the edit', async () => {
    await app.press('z', 'KeyZ', CTRL);
    await app.press('s', 'KeyS', CTRL);
    assert.equal(await saved(), source);
  });
  await check('the checkbox flips one character', async () => {
    await app.evaluate(`document.querySelector('#preview-content input[type=checkbox]').click()`);
    await sleep(400);
    await app.press('s', 'KeyS', CTRL);
    assert.equal(await saved(), source.replace('- [ ]', '- [x]'));
  });
  await check('Enter in the preview starts a new paragraph', async () => {
    await focusEnd('#preview-content .block-paragraph_open p');
    await app.press('Enter', 'Enter', 0, 13);
    await app.call('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
    await app.type('New paragraph');
    await app.press('s', 'KeyS', CTRL);
    assert.match(await saved(), /is wrapped over lines\.\r\n\r\nNew paragraph\r\n\r\n\*   first/);
  });
  await check('typing in the raw editor updates the preview', async () => {
    await app.press('1', 'Digit1', CTRL);
    await app.evaluate(`document.querySelector('.cm-content').focus()`);
    await app.press('End', 'End', CTRL, 35);
    await app.press('Enter', 'Enter', 0, 13);
    await app.type('Raw line');
    await app.press('3', 'Digit3', CTRL);
    assert.match(await app.evaluate(`document.querySelector('#preview-content').textContent`), /Raw line/);
    await app.press('s', 'KeyS', CTRL);
    assert.ok((await saved()).endsWith('```\r\n\r\nRaw line'));
    assert.deepEqual((await readFile(file)).subarray(0, 3), original.subarray(0, 3));
  });
  await shot('preview');
  await app.press('2', 'Digit2', CTRL);
} finally {
  report.print();
  await stopApp(app, folder);
}
