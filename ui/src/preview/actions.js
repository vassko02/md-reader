import { toggleTask } from '../markdown/parser.js';
import { caretOffset, placeCaret } from '../caret.js';
import { element } from './entries.js';

const LOST_BLOCK = 'The document changed in the meantime, so this change was not applied. Please try again.';

/** Replaces a block with a text field holding its markdown source. */
export function openSource(model, clicked) {
  const entry = model.refresh(clicked);
  if (!entry) return;
  const area = element('textarea', 'source-area');
  area.value = model.sourceOf(entry);
  area.spellcheck = false;
  area.setAttribute('aria-label', 'Block source');
  const resize = () => (area.rows = area.value.split('\n').length + 1);
  resize();
  model.active = null;
  model.lastIndex = model.entries.indexOf(entry);
  entry.wrapper.replaceChildren(area);
  area.addEventListener('input', () => {
    resize();
    writeSource(model, entry, area.value);
  });
  area.focus();
  return area;
}

function writeSource(model, entry, value) {
  const reopen = model.stale;
  const current = model.refresh(entry);
  if (!current) {
    model.onNotice(LOST_BLOCK);
    return;
  }
  model.replaceBlock(current, value);
  if (reopen) openSource(model, current);
}

/** Undo or redo, then puts the focus back where it was so that typing can go on. */
export function stepHistory(model, direction) {
  const restore = rememberFocus(model);
  model.store[direction]();
  restore();
}

function rememberFocus(model) {
  const focused = document.activeElement;
  const entry = model.entryOf(focused);
  const index = entry ? model.entries.indexOf(entry) : model.lastIndex;
  if (focused.matches('.source-area')) return sourceFocus(model, index, focused);
  if (entry && focused.matches('input[type="checkbox"]')) return checkboxFocus(model, index, checkboxesOf(entry).indexOf(focused));
  return blockFocus(model, index);
}

const checkboxesOf = (entry) => [...entry.content.querySelectorAll('input[type="checkbox"]')];

/** The caret follows the change of length: exact when the undone edit ended at the caret. */
const shifted = (caret, before, after) => Math.max(0, Math.min(after, caret + after - before));

function blockFocus(model, index) {
  const content = model.active?.entry.content;
  const caret = content ? caretOffset(content) : undefined;
  const length = content?.textContent.length;
  return () => {
    const target = model.renderAndFocus(index);
    if (target && caret !== undefined) placeCaret(target, shifted(caret, length, target.textContent.length));
  };
}

function sourceFocus(model, index, area) {
  const caret = area.selectionStart;
  const { length } = area.value;
  return () => {
    model.render();
    // The last entry is the append paragraph, which has no source field.
    const entry = model.entries[Math.min(index, model.entries.length - 2)];
    if (!entry) {
      model.renderAndFocus(0);
      return;
    }
    const reopened = openSource(model, entry);
    const position = shifted(caret, length, reopened.value.length);
    reopened.setSelectionRange(position, position);
  };
}

function checkboxFocus(model, index, boxIndex) {
  return () => {
    model.render();
    const entry = model.entries[index];
    const box = entry && checkboxesOf(entry)[boxIndex];
    if (box) box.focus();
    else model.renderAndFocus(index);
  };
}

export function toggleCheckbox(model, box) {
  const clicked = model.entryOf(box);
  const index = [...clicked.content.querySelectorAll('li[data-task]')].indexOf(box.closest('li'));
  const entry = model.refresh(clicked);
  if (!entry) return;
  const source = model.sourceOf(entry);
  const toggled = toggleTask(model.md, source, index);
  if (toggled !== source) model.replaceBlock(entry, toggled);
  model.lastIndex = model.entries.indexOf(entry);
  model.render();
  model.entries.find((other) => other.from === entry.from)?.content.querySelectorAll('input')[index]?.focus();
}
