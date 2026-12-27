import { containsRawHtml, definesReferences } from './parser.js';
import { serialize, UnsupportedContent } from './serializer.js';
import { merge3 } from './merge.js';

/** Rendered HTML with insignificant whitespace removed, used to compare the meaning of two sources. */
export function canonical(md, source, env) {
  const html = md.render(source, { references: env.references });
  return html
    .split(/(<pre[\s\S]*?<\/pre>)/)
    .map((part, index) => (index % 2 ? part : part.replace(/\s+/g, ' ').replace(/ ?(<[^>]+>) ?/g, '$1')))
    .join('')
    .trim();
}

function serializerOptions(source) {
  return { keepNbsp: /\u00a0|&nbsp;/.test(source) };
}

/**
 * Starts an editing session for a rendered block. Returns null when the block cannot be edited in
 * place without changing its meaning.
 */
export function openBlock(md, env, block, source, element) {
  if (block.type === 'frontmatter' || containsRawHtml(block.tokens) || source.includes('[^')) return null;
  // A reference definition inside a quote or list is invisible here and would be dropped.
  if (definesReferences(md, source)) return null;
  try {
    const base = serialize(element, serializerOptions(source));
    return canonical(md, source, env) === canonical(md, base, env) ? { original: source, base } : null;
  } catch (error) {
    if (error instanceof UnsupportedContent) return null;
    throw error;
  }
}

/**
 * Computes the new source of an edited block. `faithful` is false when the result does not show the
 * same text as the edited preview, in which case the caller must not trust it silently.
 */
export function writeBack(md, env, session, element) {
  let edited;
  try {
    edited = serialize(element, serializerOptions(session.original));
  } catch (error) {
    if (error instanceof UnsupportedContent) return { text: session.original, faithful: false };
    throw error;
  }
  if (edited === session.base) return { text: session.original, faithful: true };

  let text = merge3(session.base, session.original, edited);
  if (canonical(md, text, env) !== canonical(md, edited, env)) text = edited;
  return { text, faithful: showsSameText(md, env, text, element) };
}

function showsSameText(md, env, source, element) {
  const rendered = element.ownerDocument.createElement('template');
  rendered.innerHTML = md.render(source, { references: env.references });
  const visible = (node) => node.textContent.replace(/\s+/g, '');
  return visible(rendered.content) === visible(element);
}

/**
 * Newlines that must surround a replaced block so that it does not merge with its neighbours,
 * for example when Enter splits a heading that is directly followed by a paragraph.
 */
export function separators(md, env, source, from, to, text) {
  const before = source.slice(0, from);
  const after = source.slice(to);
  return { prefix: prefixFor(md, env, before, text), suffix: suffixFor(md, env, after, text) };
}

function prefixFor(md, env, before, text) {
  if (!text || !before || before.endsWith('\n\n')) return '';
  const previous = before.replace(/\n$/, '').split(/\n[ \t]*\n/).pop();
  const missing = before.endsWith('\n') ? '\n' : '\n\n';
  return independent(md, env, previous, text) && before.endsWith('\n') ? '' : missing;
}

function suffixFor(md, env, after, text) {
  if (!text || !after || after === '\n' || after.startsWith('\n\n')) return '';
  const next = after.replace(/^\n/, '').split(/\n[ \t]*\n/)[0];
  const missing = after.startsWith('\n') ? '\n' : '\n\n';
  return independent(md, env, text, next) && after.startsWith('\n') ? '' : missing;
}

function independent(md, env, first, second) {
  return canonical(md, `${first}\n${second}`, env) === canonical(md, `${first}\n\n${second}`, env);
}
