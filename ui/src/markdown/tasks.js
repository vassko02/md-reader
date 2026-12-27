/** The checkbox of this item itself, not of an item nested inside it. */
export function ownCheckbox(item) {
  return [...item.querySelectorAll('input[type="checkbox"]')].find((input) => input.closest('li') === item);
}

/** A checkbox that editing removed leaves the state the item was rendered with. */
export function isTaskDone(item) {
  const checkbox = ownCheckbox(item);
  return checkbox ? checkbox.checked : item.getAttribute('data-task') === 'done';
}

/** Text or a picture of the item itself; nested lists do not count. */
function hasOwnContent(item) {
  return [...item.childNodes].some(
    (node) => !['UL', 'OL'].includes(node.nodeName) && (node.textContent.trim() || node.nodeName === 'IMG' || node.querySelector?.('img')),
  );
}

/**
 * Enter at the start of an item leaves the checkbox on an empty item and moves the text into the
 * copy. The task is its text, so the checkbox goes with it.
 */
function originalOf(items) {
  const holder = items.find(ownCheckbox) ?? items[0];
  const written = items.find(hasOwnContent);
  if (hasOwnContent(holder) || !written) return holder;
  const checkbox = ownCheckbox(holder);
  if (checkbox) (written.querySelector(':scope > p') ?? written).prepend(checkbox);
  written.setAttribute('data-task', holder.getAttribute('data-task'));
  return written;
}

/**
 * Splitting an item (Enter, multi-line paste) makes the browser copy its attributes. The copies are
 * new tasks, so they must not inherit the "done" state.
 */
export function openCopiedTasks(content) {
  const copies = new Map();
  for (const item of content.querySelectorAll('li[data-task-id]')) {
    const id = item.getAttribute('data-task-id');
    copies.set(id, [...(copies.get(id) ?? []), item]);
  }
  for (const items of copies.values()) {
    const original = originalOf(items);
    for (const item of items) {
      if (item === original) continue;
      item.setAttribute('data-task', 'open');
      item.removeAttribute('data-task-id');
    }
  }
}
