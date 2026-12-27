import { createBlockModel } from './preview/model.js';
import { createFormatter } from './preview/formatting.js';
import { bindPreviewEvents } from './preview/events.js';

/** Keeps the last selection made in the preview: toolbar and dialog take the live one away. */
function trackSelection(container) {
  let saved = null;
  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection();
    if (selection.rangeCount && container.contains(selection.anchorNode)) saved = selection.getRangeAt(0).cloneRange();
  });
  return () => saved;
}

/**
 * The editable preview. `store` owns the markdown text; the preview only ever replaces the
 * character range of the block being edited.
 */
export function createPreview({ container, md, renderer, store, onLink, onNotice }) {
  const model = createBlockModel({ container, md, renderer, store, onNotice });
  const format = createFormatter(model, trackSelection(container));
  bindPreviewEvents(model, container, onLink);
  document.execCommand('defaultParagraphSeparator', false, 'p');

  return {
    render: model.render,
    format,
    /** Renders only if nothing did since the last invalidate, so a focused block is not thrown away. */
    renderIfStale() {
      if (model.stale) model.render();
    },
    /** Called when the text changed outside the preview: the block ranges are no longer valid. */
    invalidate() {
      model.stale = true;
      model.active = null;
    },
    /** Another document was loaded: the block last worked on belongs to the previous one. */
    reset() {
      this.invalidate();
      model.lastIndex = -1;
    },
    topLine(scrollTop) {
      const entry = model.entries.find((item) => item.wrapper.offsetTop + item.wrapper.offsetHeight > scrollTop);
      return Number(entry?.wrapper.dataset.line ?? 0);
    },
    offsetOfLine(line) {
      const entry = model.entries.findLast((item) => Number(item.wrapper.dataset.line) <= line);
      return entry?.wrapper.offsetTop ?? 0;
    },
  };
}
