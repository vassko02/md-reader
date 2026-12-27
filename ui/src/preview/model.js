import { openBlock, writeBack, separators } from '../markdown/writeback.js';
import { openCopiedTasks } from '../markdown/tasks.js';
import { buildEntries } from './entries.js';

const UNSAFE_EDIT = 'The preview cannot write this change back safely. Use the “Source” button of the block.';

/** The rendered blocks, their source ranges and the block being edited. */
export function createBlockModel({ container, md, renderer, store, onNotice }) {
  const model = { md, store, onNotice, entries: [], env: { references: {} }, active: null, stale: true, lastIndex: -1 };

  model.render = () => {
    const source = store.getText();
    const built = buildEntries({ md, renderer, source, readOnly: store.isReadOnly() });
    Object.assign(model, { entries: built.entries, env: built.env, active: null, stale: false });
    container.replaceChildren(...model.entries.map((entry) => entry.wrapper));
  };

  model.entryOf = (node) => model.entries.find((entry) => entry.wrapper.contains(node));
  model.sourceOf = (entry) => store.getText().slice(entry.from, entry.to);

  /**
   * The ranges of a stale preview point into older text. Returns the same block in a fresh render,
   * or undefined when it no longer exists.
   */
  model.refresh = (entry) => {
    if (!model.stale) return entry;
    const same = (other) => other.text === entry.text && other.block.type === entry.block.type;
    const nth = model.entries.slice(0, model.entries.indexOf(entry)).filter(same).length;
    model.render();
    return model.entries.filter(same)[nth];
  };

  model.startSession = (entry) => {
    const session =
      entry.block.type === 'append' && entry.from === entry.to
        ? { original: '', base: '' }
        : openBlock(md, model.env, { ...entry.block, tokens: [] }, model.sourceOf(entry), entry.content);
    model.active = session && { entry, session };
    model.lastIndex = model.entries.indexOf(entry);
  };

  /** Writes new block source and keeps the ranges of the following blocks valid. */
  model.replaceBlock = (entry, text) => {
    const source = store.getText();
    const { prefix, suffix } = separators(md, model.env, source, entry.from, entry.to, text);
    const insert = prefix + text + suffix;
    const delta = insert.length - (entry.to - entry.from);
    store.replace(entry.from, entry.to, insert);
    entry.from += prefix.length;
    entry.to = entry.from + text.length;
    entry.text = text;
    for (const later of model.entries.slice(model.entries.indexOf(entry) + 1)) {
      later.from += delta;
      later.to += delta;
    }
  };

  model.commit = () => {
    const { entry, session } = model.active;
    openCopiedTasks(entry.content);
    const { text, faithful } = writeBack(md, model.env, session, entry.content);
    if (!faithful) {
      onNotice(UNSAFE_EDIT);
      model.render();
      return;
    }
    if (text !== model.sourceOf(entry)) model.replaceBlock(entry, text);
  };

  /** Returns the focused content, or undefined when the block cannot be edited in place. */
  model.renderAndFocus = (index) => {
    model.render();
    const entry = model.entries[Math.min(index, model.entries.length - 1)];
    if (!entry?.content.matches('[contenteditable="true"]')) return undefined;
    entry.content.focus();
    return entry.content;
  };

  return model;
}
