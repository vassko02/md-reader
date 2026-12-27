import { formatRange, isInlineFormat, isLineFormat, snippet, VERBATIM_NOTICE } from '../commands.js';
import { describeLink } from '../markdown/render.js';

const INLINE_COMMANDS = { bold: 'bold', italic: 'italic', strike: 'strikeThrough' };

/** Toolbar commands of the preview. `getSelectionRange` yields the last selection made inside it. */
export function createFormatter(model, getSelectionRange) {
  function formatInline(command, url) {
    const range = getSelectionRange();
    if (!model.active || !range || !model.active.entry.content.contains(range.startContainer)) return false;
    const selection = window.getSelection();
    model.active.entry.content.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    if (INLINE_COMMANDS[command]) return document.execCommand(INLINE_COMMANDS[command]);
    const holder = document.createElement(command === 'code' ? 'code' : 'a');
    holder.textContent = selection.toString() || url || 'code';
    if (command === 'link') {
      holder.setAttribute('href', url);
      describeLink(holder);
    }
    return document.execCommand('insertHTML', false, holder.outerHTML);
  }

  /** Block-level toolbar commands work on the source of the last focused block. */
  function formatBlock(command, options) {
    const { entries, lastIndex } = model;
    if (!entries.length) return;
    const index = lastIndex >= 0 && lastIndex < entries.length ? lastIndex : entries.length - 1;
    const entry = entries[index];
    const source = model.sourceOf(entry);
    if (isLineFormat(command)) {
      if (!source) return;
      const result = formatRange(model.md, source, 0, Infinity, command);
      if (!result) {
        model.onNotice(VERBATIM_NOTICE);
        return;
      }
      model.replaceBlock(entry, result.text);
      model.renderAndFocus(index);
    } else {
      const inserted = snippet(command, options);
      model.replaceBlock(entry, source ? `${source}\n\n${inserted}` : inserted);
      model.renderAndFocus(index + 1);
    }
  }

  return function format(command, options = {}) {
    if (model.store.isReadOnly()) return;
    if (model.stale) model.render();
    if (isInlineFormat(command) || command === 'link') {
      if (!formatInline(command, options.url)) model.onNotice('First select some text in an editable block.');
      return;
    }
    formatBlock(command, options);
  };
}
