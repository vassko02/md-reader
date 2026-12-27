import { createParser } from './markdown/parser.js';
import { createRenderer } from './markdown/render.js';
import { createRawEditor } from './raw-editor.js';
import { createPreview } from './preview.js';
import { createSplitter, syncScrolling } from './layout.js';
import { createLinkDialog } from './dialog.js';
import { debounce } from './debounce.js';

const VIEWS = ['raw', 'split', 'preview'];
const SYNC_DELAY = 200;
// The host saves what it was last told, so continuous typing must not postpone the report for ever.
const SYNC_MAX_WAIT = 1000;
const RENDER_DELAY = 150;
const EXTERNAL_LINK = /^(https?:|mailto:)/i;

const $ = (selector) => document.querySelector(selector);
const host = window.chrome?.webview;
const send = (message) => host?.postMessage(message);

const state = { docId: 0, savedText: '' };
let renderTimer;
let noticeTimer;

function notify(text) {
  const notice = $('#notice');
  notice.textContent = text;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.hidden = true), 8000);
}

const md = createParser();
const sync = debounce(sendChanged, SYNC_DELAY, SYNC_MAX_WAIT);
const raw = createRawEditor({ parent: $('#raw'), md, onChange: handleTextChange, onSelection: updateStatus, onNotice: notify });
const preview = createPreview({
  container: $('#preview-content'),
  md,
  renderer: createRenderer(window),
  store: raw,
  onNotice: notify,
  onLink(href) {
    if (EXTERNAL_LINK.test(href)) send({ type: 'openExternal', url: href });
    else notify('Only http, https and mailto links can be opened.');
  },
});
const askLink = createLinkDialog($('#link-dialog'));

const currentView = () => document.body.dataset.view;

function handleTextChange(viaPreview) {
  if (!viaPreview) {
    preview.invalidate();
    clearTimeout(renderTimer);
    if (currentView() !== 'raw') renderTimer = setTimeout(preview.renderIfStale, RENDER_DELAY);
  }
  sync.schedule();
  updateStatus();
}

/**
 * Half of a surrogate pair cannot be stored in a file and the host drops a message holding one,
 * which would block saving. It is replaced, and the user is told.
 */
function outgoingText() {
  const text = raw.getText();
  if (text.isWellFormed()) return text;
  notify('The text contains an invalid character; it is replaced with \uFFFD when saved.');
  return text.toWellFormed();
}

function sendChanged() {
  send({ type: 'changed', docId: state.docId, text: outgoingText() });
}

function updateStatus() {
  // The editor reports its first selection while it is still being constructed.
  if (!raw) return;
  const { line, column } = raw.cursor();
  $('#status-cursor').textContent = `Ln ${line}, Col ${column}`;
  $('#status-state').textContent = raw.isReadOnly()
    ? 'Read-only'
    : raw.getText() === state.savedText ? 'Saved' : 'Unsaved changes';
}

function setView(view) {
  document.body.dataset.view = VIEWS.includes(view) ? view : 'split';
  localStorage.setItem('view', currentView());
  document.querySelectorAll('[data-view-button]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.viewButton === currentView()));
  });
  if (currentView() !== 'raw') preview.render();
  raw.view.requestMeasure();
}

function load({ docId, text, savedText, readOnly, fileName, path, format, message }) {
  state.docId = docId;
  state.savedText = savedText;
  raw.load(text, readOnly);
  $('#status-file').textContent = path || fileName;
  $('#status-format').textContent = format;
  document.querySelectorAll('[data-format], [data-command="save"]').forEach((button) => (button.disabled = readOnly));
  preview.reset();
  if (currentView() !== 'raw') preview.render();
  $('#preview').scrollTop = 0;
  updateStatus();
  if (message) notify(message);
}

function handleHostMessage(message) {
  if (message.type === 'load') load(message);
  else if (message.type === 'requestContent') {
    send({ type: 'content', docId: state.docId, requestId: message.requestId, text: outgoingText() });
  } else if (message.type === 'saved') {
    state.savedText = message.savedText;
    $('#status-file').textContent = message.path;
    $('#status-format').textContent = message.format;
    updateStatus();
  } else if (message.type === 'notice') notify(message.message);
}

function command(name) {
  sync.flush();
  send({ type: 'command', name });
}

const previewHasFocus = () => currentView() === 'preview' || $('#preview').contains(document.activeElement);
let formatTargetIsPreview = false;

async function format(name) {
  const toPreview = currentView() === 'preview' || (currentView() === 'split' && formatTargetIsPreview);
  const target = toPreview ? preview : raw;
  if (name !== 'link' && name !== 'image') return target.format(name);
  const url = await askLink(name === 'link' ? 'Insert link' : 'Insert image');
  if (url) target.format(name, { url });
}

const SHORTCUTS = {
  s: (event) => command(event.shiftKey ? 'saveAs' : 'save'),
  o: () => command('open'),
  n: () => command('new'),
  1: () => setView('raw'),
  2: () => setView('split'),
  3: () => setView('preview'),
  b: () => format('bold'),
  i: () => format('italic'),
  k: () => format('link'),
  f: () => {
    if (currentView() === 'preview') setView('split');
    raw.openSearch();
  },
};

function handleShortcut(event) {
  // AltGr arrives as Ctrl+Alt and types characters on the Hungarian layout.
  if (!event.ctrlKey || event.altKey) return;
  const key = event.code.startsWith('Digit') ? event.code.slice(5) : event.key.toLowerCase();
  // The source editor has its own Ctrl+F binding.
  const leftToEditor = key === 'f' && !previewHasFocus();
  if (!Object.hasOwn(SHORTCUTS, key) || leftToEditor) return;
  event.preventDefault();
  event.stopPropagation();
  if (!$('#link-dialog').open) SHORTCUTS[key](event);
}

function handleFileDrag(event) {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.type !== 'drop') return;
  sync.flush();
  host?.postMessageWithAdditionalObjects({ type: 'drop' }, [event.dataTransfer.files[0]]);
}

function bindToolbar() {
  const toolbar = $('.toolbar');
  // Keeping focus in the editor preserves the selection the button should act on.
  toolbar.addEventListener('mousedown', (event) => event.preventDefault());
  toolbar.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.command) command(button.dataset.command);
    else if (button.dataset.viewButton) setView(button.dataset.viewButton);
    else if (button.dataset.format) format(button.dataset.format);
  });
}

document.addEventListener('focusin', (event) => {
  if ($('#preview').contains(event.target)) formatTargetIsPreview = true;
  else if ($('#raw').contains(event.target)) formatTargetIsPreview = false;
});
window.addEventListener('keydown', handleShortcut, true);
for (const type of ['dragenter', 'dragover', 'drop']) window.addEventListener(type, handleFileDrag, true);

bindToolbar();
createSplitter($('main'), $('#splitter'));
syncScrolling({ raw, preview, rawScroller: () => raw.view.scrollDOM, previewScroller: $('#preview') });
setView(localStorage.getItem('view') ?? 'split');
host?.addEventListener('message', (event) => handleHostMessage(event.data));
send({ type: 'ready' });
