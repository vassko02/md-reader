import createDOMPurify from 'dompurify';

export const DOCUMENT_ASSET_URL = 'https://doc.mdreader.example/img?p=';

const OPEN_HINT = 'Open: Ctrl+click';
let taskCount = 0;

const FORBIDDEN_TAGS = [
  'style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'video', 'audio', 'source', 'track',
  'picture', 'iframe', 'frame', 'object', 'embed', 'base', 'meta', 'link', 'dialog',
];
const FORBIDDEN_ATTRIBUTES = [
  'style', 'srcset', 'action', 'formaction', 'ping', 'autofocus', 'contenteditable', 'tabindex', 'accesskey',
  'id', 'name', 'background', 'poster',
];

/** Moves the document's own title aside, from where the serializer writes it back. */
function stashTitle(element) {
  const title = element.getAttribute('title');
  if (title) element.setAttribute('data-title', title);
  element.removeAttribute('title');
  return title;
}

/**
 * The tooltip always starts with the real address, so a title cannot disguise it: neither the
 * link's own nor that of a picture or other element inside it, which would be shown instead.
 */
export function describeLink(link) {
  const title = stashTitle(link);
  link.querySelectorAll('[title]').forEach(stashTitle);
  link.title = [link.getAttribute('href'), title, OPEN_HINT].filter(Boolean).join('\n');
}

/** Returns a renderer that turns markdown-it tokens into a sanitized, decorated DOM fragment. */
export function createRenderer(window) {
  const purify = createDOMPurify(window);
  // Document-provided classes could imitate or cover the application's own controls.
  purify.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName === 'class' && !/^language-[\w+#.-]*$/.test(data.attrValue)) data.keepAttr = false;
  });

  function sanitize(html) {
    const fragment = purify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: FORBIDDEN_TAGS,
      FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
      RETURN_DOM_FRAGMENT: true,
    });
    fragment.querySelectorAll('img').forEach(rewriteImage);
    fragment.querySelectorAll('li[data-task]').forEach(addCheckbox);
    fragment.querySelectorAll('a[href]').forEach(describeLink);
    return fragment;
  }

  return (md, tokens, env) => sanitize(md.renderer.render(tokens, md.options, env));
}

function rewriteImage(image) {
  const source = image.getAttribute('src') ?? '';
  image.setAttribute('data-src', source);
  if (!image.hasAttribute('alt')) image.setAttribute('alt', '');
  if (source.startsWith('data:image/')) return;
  if (/^([a-z][a-z0-9+.-]*:|\/\/|\\\\)/i.test(source)) {
    // Remote and absolute locations are never fetched; the alt text stands in for the picture.
    image.removeAttribute('src');
    image.setAttribute('class', 'blocked-image');
    return;
  }
  image.setAttribute('src', DOCUMENT_ASSET_URL + encodeURIComponent(safeDecode(source.split(/[?#]/)[0])));
}

function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function addCheckbox(item) {
  const checkbox = item.ownerDocument.createElement('input');
  // A browser-made copy of the item keeps the number, which is how it is told apart.
  item.setAttribute('data-task-id', String(++taskCount));
  checkbox.type = 'checkbox';
  checkbox.checked = item.getAttribute('data-task') === 'done';
  checkbox.setAttribute('contenteditable', 'false');
  checkbox.setAttribute('aria-label', 'Task done');
  const host = item.firstElementChild?.tagName === 'P' ? item.firstElementChild : item;
  host.prepend(checkbox);
}
