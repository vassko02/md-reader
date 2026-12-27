// End-to-end check of a page that hangs or crashes: node e2e/recovery.mjs [exe]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createReport, executableFromArgs, startApp, stopApp } from './app.mjs';

const executable = executableFromArgs();
const folder = await mkdtemp(join(tmpdir(), 'mdreader-recovery-'));
// Unique, so that only the recovery copies of this run are removed afterwards.
const name = `e2e-recovery-${process.pid}-${Date.now()}`;
const file = join(folder, `${name}.md`);
await writeFile(file, 'first\n\n![broken](a%00.png)\n');
const recovery = join(process.env.LOCALAPPDATA, 'md-reader', 'recovery');
const copies = async () => (await readdir(recovery).catch(() => [])).filter((entry) => entry.startsWith(name));

const app = await startApp(executable, [file], join(folder, 'webview2'));
const helper = fileURLToPath(new URL('ui.ps1', import.meta.url));
const ui = async (action, button = '') => {
  const output = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', helper, String(app.child.pid), action, button],
    { encoding: 'utf8' },
  );
  await sleep(1000);
  return output;
};
const shows = async (pattern) => {
  let output = '';
  for (let attempt = 0; attempt < 8 && !pattern.test(output); attempt++) output = await ui('list');
  assert.match(output, pattern);
};
const editorText = () => app.evaluate(`[...document.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\\n')`);

const report = createReport();
const { check } = report;

try {
  await sleep(1500);
  await check('a picture path with a control character raises no error', async () => {
    assert.doesNotMatch(await ui('list'), /unexpected error/);
  });
  await check('a hanging page stops closing instead of using old text', async () => {
    await app.evaluate(`document.querySelector('.cm-content').focus()`);
    await app.type('unsaved ');
    await sleep(1500);
    await app.evaluate(`void setTimeout(() => { const end = Date.now() + 12000; while (Date.now() < end); }, 0)`);
    await sleep(300);
    await ui('close');
    await shows(/not responding/);
    await ui('click', 'OK');
    assert.equal(app.child.exitCode, null);
    assert.match(await readFile(file, 'utf8'), /^first/);
    await sleep(6000);
  });
  await check('a crashed page gets its text back, three times', async () => {
    for (let crash = 1; crash <= 3; crash++) {
      await app.crash();
      await app.reconnect();
      await sleep(2000);
      assert.match(await editorText(), /^unsaved first/, `after crash ${crash}`);
    }
  });
  await check('the fourth crash keeps the text and stops reloading', async () => {
    await app.crash();
    await shows(/stopped several times/);
    const [copy] = await copies();
    assert.match(await readFile(join(recovery, copy), 'utf8'), /^unsaved first/);
    await ui('click', 'OK');
  });
  await check('closing still offers to save', async () => {
    await ui('close');
    await shows(/has unsaved changes/);
    await ui('click', 'Save');
    await sleep(1500);
    assert.equal(app.child.exitCode, 0);
    assert.match(await readFile(file, 'utf8'), /^unsaved first/);
  });
} finally {
  report.print();
  await stopApp(app, folder);
  for (const copy of await copies()) await rm(join(recovery, copy));
}
