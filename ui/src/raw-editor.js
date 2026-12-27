import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { redo, undo } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { editorExtensions } from './raw/setup.js';
import { formatSource } from './raw/format.js';

const fromPreview = Annotation.define();

/** Dispatches only the characters that differ, so undo steps and cursors stay precise. */
function replaceRange(view, from, to, insert) {
  const current = view.state.sliceDoc(from, to);
  const limit = Math.min(current.length, insert.length);
  let start = 0;
  while (start < limit && current[start] === insert[start]) start++;
  let end = 0;
  while (end < limit - start && current.at(-1 - end) === insert.at(-1 - end)) end++;
  view.dispatch({
    changes: { from: from + start, to: to - end, insert: insert.slice(start, insert.length - end) },
    annotations: [fromPreview.of(true), Transaction.userEvent.of('input.type.preview')],
  });
}

export function createRawEditor({ parent, md, onChange, onSelection, onNotice }) {
  const editable = new Compartment();
  const listener = EditorView.updateListener.of((update) => {
    if (update.docChanged) onChange(update.transactions.every((transaction) => transaction.annotation(fromPreview)));
    if (update.selectionSet || update.docChanged) onSelection();
  });
  const createState = (text, readOnly) =>
    EditorState.create({
      doc: text,
      extensions: [editable.of(EditorState.readOnly.of(readOnly)), ...editorExtensions(), listener],
    });

  const view = new EditorView({ parent, state: createState('', false) });

  return {
    view,
    replace: (from, to, insert) => replaceRange(view, from, to, insert),
    getText: () => view.state.doc.toString(),
    isReadOnly: () => view.state.readOnly,
    load: (text, readOnly) => view.setState(createState(text, readOnly)),
    undo: () => undo(view),
    redo: () => redo(view),
    openSearch: () => openSearchPanel(view),
    format(command, options) {
      if (view.state.readOnly) return;
      formatSource({ view, md, onNotice }, command, options);
      view.focus();
    },
    cursor() {
      const { head } = view.state.selection.main;
      const line = view.state.doc.lineAt(head);
      return { line: line.number, column: head - line.from + 1 };
    },
    topLine: () => view.state.doc.lineAt(view.lineBlockAtHeight(view.scrollDOM.scrollTop).from).number - 1,
    offsetOfLine(line) {
      const number = Math.min(Math.max(line + 1, 1), view.state.doc.lines);
      return view.lineBlockAt(view.state.doc.line(number).from).top;
    },
  };
}
