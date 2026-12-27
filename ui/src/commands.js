/** Source transforms shared by the toolbar in the raw editor and in the preview. */
import { flattenSetext, touchesVerbatim, wholeHeadings } from './markdown/parser.js';

export const VERBATIM_NOTICE = 'Lines of code blocks, tables and frontmatter cannot be formatted.';

const PREFIXES = /^(\s*)(?:#{1,6}(?:\s+|$)|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;

const LINE_KINDS = {
  paragraph: { test: /^(?!)/, prefix: () => '' },
  h1: { test: /^\s*#\s/, prefix: () => '# ' },
  h2: { test: /^\s*##\s/, prefix: () => '## ' },
  h3: { test: /^\s*###\s/, prefix: () => '### ' },
  bullet: { test: /^\s*[-*+]\s+(?!\[[ xX]\])/, prefix: () => '- ' },
  ordered: { test: /^\s*\d+[.)]\s/, prefix: (index) => `${index + 1}. ` },
  task: { test: /^\s*[-*+]\s+\[[ xX]\]\s/, prefix: () => '- [ ] ' },
  quote: { test: /^\s*>/, prefix: () => '> ' },
};

/** Applies a line-level format to every line, or removes it when all lines already have it. */
export function formatLines(text, kind) {
  const lines = text.split('\n');
  const { test, prefix } = LINE_KINDS[kind];
  const filled = lines.filter((line) => line.trim());
  const remove = filled.length > 0 && filled.every((line) => test.test(line));
  let index = 0;
  return lines
    .map((line) => {
      if (!line.trim() && lines.length > 1) return line;
      const [, padding] = line.match(PREFIXES);
      const content = line.replace(PREFIXES, '');
      return padding + (remove ? '' : prefix(index++)) + content;
    })
    .join('\n');
}

/**
 * Line format for the lines `first`..`last` (zero based) of a document. Returns the range that was
 * actually rewritten and its new text, or null when those lines must not be touched.
 */
export function formatRange(md, source, first, last, kind) {
  const [from, to] = wholeHeadings(md, source, first, last);
  if (touchesVerbatim(md, source, from, to)) return null;
  const selected = source.split('\n').slice(from, to + 1).join('\n');
  return { first: from, last: to, text: formatLines(flattenSetext(md, selected), kind) };
}

export function isLineFormat(command) {
  return Object.hasOwn(LINE_KINDS, command);
}

const INLINE_MARKERS = { bold: '**', italic: '*', strike: '~~', code: '`' };

export function isInlineFormat(command) {
  return Object.hasOwn(INLINE_MARKERS, command);
}

/** Wraps the selected text in inline markers, or unwraps it when they are already there. */
export function wrapInline(text, command) {
  const marker = INLINE_MARKERS[command];
  const wrapped = text.length >= marker.length * 2 && text.startsWith(marker) && text.endsWith(marker);
  return wrapped ? text.slice(marker.length, -marker.length) : `${marker}${text}${marker}`;
}

export function snippet(command, { url = '', label = '' } = {}) {
  const target = /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
  switch (command) {
    case 'table':
      return '| Column 1 | Column 2 |\n| --- | --- |\n| cell | cell |';
    case 'codeblock':
      return '```\ncode\n```';
    case 'hr':
      return '---';
    case 'link':
      return `[${label || url}](${target})`;
    case 'image':
      return `![${label}](${target})`;
    default:
      throw new Error(`Unknown snippet: ${command}`);
  }
}
