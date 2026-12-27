// Drives the built application through the WebView2 DevTools protocol.
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 9339;

export async function startApp(executable, args, userDataFolder) {
  const child = spawn(executable, args, {
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
      WEBVIEW2_USER_DATA_FOLDER: userDataFolder,
    },
  });
  let connection = await connect();

  const call = (method, params) => connection.call(method, params);
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const press = async (key, code, modifiers = 0, keyCode = key.toUpperCase().charCodeAt(0)) => {
    const event = { key, code, modifiers, windowsVirtualKeyCode: keyCode };
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    await sleep(400);
  };
  const type = async (text) => {
    await call('Input.insertText', { text });
    await sleep(400);
  };
  /** Crashes the renderer; no reply ever comes, so none is awaited. */
  const crash = async () => {
    call('Page.crash').catch(() => {});
    await sleep(2000);
    connection.close();
  };
  const reconnect = async () => (connection = await connect());
  return { child, call, evaluate, press, type, crash, reconnect, close: () => connection.close() };
}

async function connect() {
  const page = await findPage();
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }));

  let nextId = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    pending.get(message.id)?.(message);
  };
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, (reply) => (reply.error ? reject(new Error(reply.error.message)) : resolve(reply.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  return { call, close: () => socket.close() };
}

async function findPage() {
  for (let attempt = 0; attempt < 100; attempt++) {
    await sleep(200);
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((target) => target.url.startsWith('https://app.mdreader.example/'));
      if (page) return page;
    } catch {
      // The browser process is still starting.
    }
  }
  throw new Error('The application page did not appear.');
}

export const CTRL = 2;

export const executableFromArgs = () => resolve(process.argv[2] ?? 'dist/MdReader.exe');

export function createReport() {
  const results = [];
  return {
    async check(name, action) {
      try {
        await action();
        results.push(`ok    ${name}`);
      } catch (error) {
        results.push(`FAIL  ${name}: ${error.message}`);
        process.exitCode = 1;
      }
    },
    print: () => console.log(results.join('\n')),
  };
}

/** Stops only the process started by the script and removes its temporary folder. */
export async function stopApp(app, folder) {
  app.close();
  if (app.child.exitCode === null) app.child.kill();
  await sleep(1500);
  await rm(folder, { recursive: true, force: true }).catch(() => console.log(`left behind: ${folder}`));
}
