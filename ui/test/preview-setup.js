import { md, render, window } from './dom.js';

for (const name of ['window', 'document', 'NodeFilter']) globalThis[name] = name === 'window' ? window : window[name];
window.document.execCommand = () => true;
const { createPreview } = await import('../src/preview.js');

/** A preview over an in-memory store; `change` edits the text from outside, like the source editor. */
export function setup(source) {
  let text = source;
  const container = window.document.createElement('article');
  window.document.body.replaceChildren(container);
  const notices = [];
  const links = [];
  const past = [];
  const store = {
    getText: () => text,
    isReadOnly: () => false,
    replace(from, to, insert) {
      past.push(text);
      text = text.slice(0, from) + insert + text.slice(to);
    },
    undo() {
      text = past.pop() ?? text;
      preview.invalidate();
    },
  };
  const preview = createPreview({
    container,
    md,
    renderer: render,
    store,
    onNotice: (notice) => notices.push(notice),
    onLink: (href) => links.push(href),
  });
  preview.render();
  const change = (next) => {
    text = next;
    preview.invalidate();
  };
  return { container, preview, store, notices, links, change, text: () => text };
}

export const event = (type) => new window.Event(type, { bubbles: true });

export const key = (name, options = {}) =>
  new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options });

/** Focuses the block around `selector`, changes its DOM and reports the edit. */
export function type(container, selector, change) {
  const target = container.querySelector(selector);
  const content = target.closest('.content');
  content.dispatchEvent(event('focusin'));
  change(target);
  content.dispatchEvent(event('input'));
}
