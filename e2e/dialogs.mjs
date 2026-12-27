// End-to-end check of the data loss guards, through the real dialogs: node e2e/dialogs.mjs [exe]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { CTRL, createReport, executableFromArgs, startApp, stopApp } from './app.mjs';

const executable = executableFromArgs();
const folder = await mkdtemp(join(tmpdir(), 'mdreader-dialogs-'));
const first = join(folder, 'first.md');
const second = join(folder, 'second café.md');
await writeFile(first, 'first\n');
await writeFile(second, 'second\n');

const app = await startApp(executable, [first], join(folder, 'webview2'));
const helper = fileURLToPath(new URL('ui.ps1', import.meta.url));
const ui = async (action, name = '') => {
  const output = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', helper, String(app.child.pid), action, name],
    { encoding: 'utf8' },
  );
  await sleep(1000);
  return output;
};
/** Waits until a window of the application shows the text. */
const shows = async (pattern) => {
  let output = '';
  for (let attempt = 0; attempt < 8 && !pattern.test(output); attempt++) output = await ui('list');
  assert.match(output, pattern);
};
const editorText = () => app.evaluate(`[...document.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\\n')`);
const type = async (text) => {
  await app.evaluate(`document.querySelector('.cm-content').focus()`);
  await app.type(text);
};
const drop = async (path) => {
  const event = { x: 200, y: 300, data: { items: [], files: [path], dragOperationsMask: 1 } };
  for (const kind of ['dragEnter', 'dragOver', 'drop']) await app.call('Input.dispatchDragEvent', { type: kind, ...event });
  await sleep(1500);
};

const report = createReport();
const { check } = report;

try {
  await sleep(1500);
  await check('closing with unsaved text asks, and cancel keeps the window', async () => {
    await type('unsaved ');
    await ui('close');
    await shows(/Discard/);
    await ui('click', 'Cancel');
    assert.equal(app.child.exitCode, null);
    assert.equal(await readFile(first, 'utf8'), 'first\n');
  });
  await check('new document asks before discarding', async () => {
    await app.press('n', 'KeyN', CTRL);
    await shows(/has unsaved changes/);
    await ui('click', 'Cancel');
    assert.match(await editorText(), /unsaved/);
  });
  await check('an external change is not overwritten without consent', async () => {
    await writeFile(first, 'theirs\n');
    await sleep(1500);
    await shows(/changed by another program/);
    await ui('click', 'Keep mine');
    await app.press('s', 'KeyS', CTRL);
    await sleep(500);
    await shows(/Overwrite/);
    await ui('click', 'Cancel');
    assert.equal(await readFile(first, 'utf8'), 'theirs\n');
  });
  await check('dropping another file asks first, then saves and opens it', async () => {
    await drop(second);
    await shows(/has unsaved changes/);
    await ui('click', 'Save');
    await shows(/Overwrite/);
    await ui('click', 'Overwrite');
    assert.equal(await readFile(first, 'utf8'), 'unsaved first\n');
    assert.equal(await editorText(), 'second\n');
  });
  await check('an unchanged document reloads on request', async () => {
    await writeFile(second, 'changed elsewhere\n');
    await shows(/Reload/);
    await ui('click', 'Reload');
    assert.equal(await editorText(), 'changed elsewhere\n');
  });
  await check('a clean document closes without a question', async () => {
    await ui('close');
    await sleep(1500);
    assert.equal(app.child.exitCode, 0);
  });
} finally {
  report.print();
  await stopApp(app, folder);
}
