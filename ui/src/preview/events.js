import { openSource, stepHistory, toggleCheckbox } from './actions.js';

const SINGLE_LINE = 'td, th, h1, h2, h3, h4, h5, h6';

function handleKey(model, onLink, event) {
  const entry = model.entryOf(event.target);
  if (!entry) return;
  const key = event.key.toLowerCase();
  if (event.ctrlKey && !event.altKey && (key === 'z' || key === 'y')) {
    event.preventDefault();
    stepHistory(model, key === 'y' || event.shiftKey ? 'redo' : 'undo');
  } else if (event.key === 'F2' && !model.store.isReadOnly() && entry.block.type !== 'append') {
    event.preventDefault();
    openSource(model, entry);
  } else if (event.key === 'Escape') {
    event.target.blur();
  } else if (event.key === 'Enter') {
    handleEnter(onLink, event);
  }
}

/** A link reached with Tab is the target itself; inside an editable block the caret tells. */
function enterHost(target) {
  if (target.matches('a[href]')) return target;
  const node = window.getSelection().anchorNode;
  return node?.nodeType === 1 ? node : node?.parentElement;
}

function handleEnter(onLink, event) {
  const host = enterHost(event.target);
  if (!host || event.target.tagName === 'TEXTAREA') return;
  if (event.ctrlKey) {
    const link = host.closest('a[href]');
    if (link) onLink(link.getAttribute('href'));
    event.preventDefault();
  } else if (host.closest(event.shiftKey ? SINGLE_LINE : 'td, th')) {
    event.preventDefault();
  } else if (host.closest('pre')) {
    event.preventDefault();
    document.execCommand('insertText', false, '\n');
  }
}

function handlePaste(event) {
  if (!event.target.closest?.('.content')) return;
  event.preventDefault();
  let text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
  const node = window.getSelection().anchorNode;
  if (node?.parentElement?.closest(SINGLE_LINE)) text = text.replace(/\n+/g, ' ');
  document.execCommand('insertText', false, text);
}

function handleFocusOut(model, container, event) {
  const next = event.relatedTarget;
  if (next?.closest('.toolbar, dialog') || container.contains(next)) return;
  setTimeout(() => {
    const focused = document.activeElement;
    if (!container.contains(focused) && !focused?.closest('.toolbar, dialog')) model.render();
  });
}

/** Links open on Ctrl+click only, in editable and read-only blocks alike. */
function handleClick(model, onLink, event) {
  const link = event.target.closest('a[href]');
  if (link) {
    event.preventDefault();
    if (event.ctrlKey) onLink(link.getAttribute('href'));
    return;
  }
  if (event.target.closest('.source-button')) openSource(model, model.entryOf(event.target));
}

function bindEditing(model, container) {
  container.addEventListener('focusin', (event) => {
    if (!event.target.matches('.content[contenteditable="true"]')) return;
    if (model.stale) model.render();
    else if (model.active?.entry.content !== event.target) model.startSession(model.entryOf(event.target));
  });
  container.addEventListener('input', (event) => {
    if (!event.target.matches('.content')) return;
    if (model.active?.entry.content === event.target) model.commit();
    else model.render();
  });
  container.addEventListener('change', (event) => {
    if (event.target.matches('input[type="checkbox"]')) toggleCheckbox(model, event.target);
  });
}

export function bindPreviewEvents(model, container, onLink) {
  bindEditing(model, container);
  container.addEventListener('focusout', (event) => handleFocusOut(model, container, event));
  container.addEventListener('keydown', (event) => handleKey(model, onLink, event));
  container.addEventListener('paste', handlePaste);
  container.addEventListener('click', (event) => handleClick(model, onLink, event));
  for (const type of ['auxclick', 'dragstart', 'drop']) {
    container.addEventListener(type, (event) => event.preventDefault());
  }
}
