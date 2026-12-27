/** Character offset of the caret within an element, used to restore it after a re-render. */
export function caretOffset(root) {
  const selection = window.getSelection();
  if (!selection.rangeCount || !root.contains(selection.focusNode)) return undefined;
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(selection.focusNode, selection.focusOffset);
  return range.toString().length;
}

// Line breaks between elements count in an offset, but typing there would land outside the text.
const isLayout = (node) => node.data.includes('\n') && !node.data.trim();

/** An offset past the end of the text puts the caret after its last character. */
export function placeCaret(root, offset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let last;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!isLayout(node)) {
      if (remaining <= node.length) {
        window.getSelection().collapse(node, Math.max(0, remaining));
        return;
      }
      last = node;
    }
    remaining -= node.length;
  }
  if (last) window.getSelection().collapse(last, last.length);
}
