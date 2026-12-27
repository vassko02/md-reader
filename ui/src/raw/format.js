import { formatRange, isInlineFormat, isLineFormat, snippet, wrapInline, VERBATIM_NOTICE } from '../commands.js';

function formatSelectedLines({ view, md, onNotice }, command) {
  const { doc, selection } = view.state;
  const lineIndex = (position) => doc.lineAt(position).number - 1;
  const result = formatRange(md, doc.toString(), lineIndex(selection.main.from), lineIndex(selection.main.to), command);
  if (!result) {
    onNotice(VERBATIM_NOTICE);
    return;
  }
  const from = doc.line(result.first + 1).from;
  const to = doc.line(result.last + 1).to;
  view.dispatch({ changes: { from, to, insert: result.text }, selection: { anchor: from + result.text.length } });
}

function formatInline({ view }, command) {
  const { from, to } = view.state.selection.main;
  const insert = wrapInline(view.state.sliceDoc(from, to), command);
  const inside = from === to ? from + insert.length / 2 : undefined;
  view.dispatch({
    changes: { from, to, insert },
    selection: inside === undefined ? { anchor: from, head: from + insert.length } : { anchor: inside },
  });
}

function insertSnippet({ view }, command, options) {
  const { from, to } = view.state.selection.main;
  if (command === 'link' || command === 'image') {
    const insert = snippet(command, { ...options, label: view.state.sliceDoc(from, to) });
    view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
    return;
  }
  const line = view.state.doc.lineAt(to);
  const before = line.text.trim() ? '\n\n' : '';
  const insert = `${before}${snippet(command)}\n`;
  view.dispatch({ changes: { from: line.to, insert }, selection: { anchor: line.to + insert.length } });
}

/** Applies a toolbar command to the selection of the source editor. */
export function formatSource(context, command, options) {
  if (isLineFormat(command)) formatSelectedLines(context, command);
  else if (isInlineFormat(command)) formatInline(context, command);
  else insertSnippet(context, command, options);
}
