import { endsLine, protectDelimiters } from './lines.js';
import { isTaskDone } from './tasks.js';

/** Thrown for content that has no faithful markdown form; such blocks stay source-only. */
export class UnsupportedContent extends Error {}

const BLOCK_TAGS = new Set(['P', 'DIV', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const LINE_TAGS = new Set([...BLOCK_TAGS, 'TD', 'TH']);
const TRANSPARENT_TAGS = new Set(['SPAN', 'FONT']);
const EMPHASIS = { EM: '*', I: '*', STRONG: '**', B: '**', S: '~~', DEL: '~~', STRIKE: '~~' };

/** Converts the children of a preview block back to markdown. */
export function serialize(root, { keepNbsp = false } = {}) {
  return serializeChildren(root, { keepNbsp }, '\n\n');
}

function serializeChildren(parent, context, separator) {
  const parts = [];
  let inlineRun = [];
  const flush = () => {
    const text = escapeLineStarts(inlineRun.map((node) => inlineNode(node, context)).join('')).trim();
    if (text) parts.push(text);
    inlineRun = [];
  };
  for (const node of parent.childNodes) {
    if (node.nodeType === 1 && BLOCK_TAGS.has(node.tagName)) {
      flush();
      const block = blockNode(node, context);
      if (block) parts.push(block);
    } else {
      inlineRun.push(node);
    }
  }
  flush();
  return parts.join(separator);
}

function blockNode(element, context) {
  const tag = element.tagName;
  if (/^H[1-6]$/.test(tag)) return heading(element, context);
  if (tag === 'P' || tag === 'DIV') return serializeChildren(element, context, '\n\n');
  if (tag === 'UL' || tag === 'OL') return list(element, context);
  if (tag === 'BLOCKQUOTE') return quote(serializeChildren(element, context, '\n\n'));
  if (tag === 'PRE') return codeBlock(element);
  if (tag === 'TABLE') return table(element, context);
  if (tag === 'HR') return element.getAttribute('data-mk') || '---';
  throw new UnsupportedContent(tag);
}

function heading(element, context) {
  const text = inlineContent(element, context).replace(/\\?\n/g, ' ').trim();
  const marker = element.getAttribute('data-mk');
  if (marker === '=' || marker === '-') return `${text}\n${marker.repeat(Math.max(3, text.length))}`;
  const hashes = '#'.repeat(Number(element.tagName[1]));
  return text ? `${hashes} ${text.replace(/(\s)(#+)$/, '$1\\$2')}` : hashes;
}

function quote(body) {
  return body
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n');
}

function list(element, context) {
  const items = [...element.children];
  const loose = items.some((item) => [...item.children].some((child) => child.tagName === 'P'));
  const separator = loose ? '\n\n' : '\n';
  const start = Number(element.getAttribute('start') ?? 1);
  const delimiter = element.getAttribute('data-mk') || (element.tagName === 'OL' ? '.' : '-');
  let number = start;
  const output = [];
  for (const item of items) {
    // Indenting inside contenteditable nests a list next to its item rather than inside it.
    if (item.tagName === 'UL' || item.tagName === 'OL') {
      output.push(indent(list(item, context), '  '));
      continue;
    }
    if (item.tagName !== 'LI') throw new UnsupportedContent(item.tagName);
    const marker = element.tagName === 'OL' ? `${number++}${delimiter}` : delimiter;
    output.push(listItem(item, marker, context, separator));
  }
  return output.join(separator);
}

function listItem(item, marker, context, separator) {
  let body = serializeChildren(item, context, separator);
  if (item.hasAttribute('data-task')) {
    const marker = isTaskDone(item) ? '[x]' : '[ ]';
    body = body ? `${marker} ${body}` : marker;
  }
  if (!body) return marker;
  const [first, ...rest] = body.split('\n');
  const continuation = indent(rest.join('\n'), ' '.repeat(marker.length + 1));
  return rest.length ? `${marker} ${first}\n${continuation}` : `${marker} ${first}`;
}

function indent(text, padding) {
  return text
    .split('\n')
    .map((line) => (line ? padding + line : line))
    .join('\n');
}

function codeText(node) {
  if (node.nodeType === 3) return node.data;
  if (node.tagName === 'BR') return '\n';
  const inner = [...node.childNodes].map(codeText).join('');
  return node.tagName === 'DIV' ? `\n${inner}` : inner;
}

function codeBlock(pre) {
  const code = pre.querySelector('code') ?? pre;
  const text = codeText(pre).replace(/\n$/, '');
  const hint = code.getAttribute('data-mk') ?? pre.getAttribute('data-mk');
  if (hint === 'indent') return indent(text, '    ');
  const longest = Math.max(0, ...[...text.matchAll(/^ {0,3}(`{3,}|~{3,})/gm)].map((match) => match[1].length));
  const character = hint?.[0] ?? '`';
  const fence = character.repeat(Math.max(hint?.length ?? 3, longest + 1));
  const info = code.getAttribute('data-info') ?? code.className.replace(/^language-/, '');
  return `${fence}${info}\n${text ? `${text}\n` : ''}${fence}`;
}

function table(element, context) {
  const rows = [...element.querySelectorAll('tr')].map((row) => [...row.children]);
  if (!rows.length) return '';
  const toLine = (cells) => `| ${cells.join(' | ')} |`;
  const cellText = (cell) =>
    inlineContent(cell, context).replace(/\\?\n/g, ' ').replace(/(?<!\\)\|/g, '\\|').trim();
  const rules = rows[0].map((cell) => {
    const align = cell.getAttribute('align');
    return { left: ':---', right: '---:', center: ':---:' }[align] ?? '---';
  });
  const [header, ...body] = rows.map((cells) => toLine(cells.map(cellText)));
  return [header, toLine(rules), ...body].join('\n');
}

function inlineContent(element, context) {
  return [...element.childNodes].map((node) => inlineNode(node, context)).join('');
}

function inlineNode(node, context) {
  if (node.nodeType === 3) return textNode(node, context);
  if (node.nodeType === 8) return '';
  const tag = node.tagName;
  if (EMPHASIS[tag]) return emphasis(node, context);
  if (TRANSPARENT_TAGS.has(tag)) return inlineContent(node, context);
  if (tag === 'CODE') return codeSpan(node.textContent);
  if (tag === 'A') return link(node, context);
  if (tag === 'IMG') return image(node);
  if (tag === 'BR') return lineBreak(node);
  if (tag === 'INPUT' && node.type === 'checkbox') return '';
  throw new UnsupportedContent(tag);
}

function textNode(node, context) {
  // Rendered HTML has a newline after every <br>, which the break itself already stands for.
  const data = node.previousSibling?.tagName === 'BR' ? node.data.replace(/^\n/, '') : node.data;
  const text = escapeText(context.keepNbsp ? data : data.replace(/\u00a0/g, ' '));
  return protectDelimiters(node, text, emphasisMarker);
}

function emphasisMarker(element) {
  return EMPHASIS[element.tagName] && (element.getAttribute('data-mk') || EMPHASIS[element.tagName]);
}

function emphasis(element, context) {
  const marker = emphasisMarker(element);
  // Delimiters may not touch whitespace or a hard break, so both stay outside.
  const [, lead, core, trail] = inlineContent(element, context).match(
    /^((?:\s|\\\n)*)([\s\S]*?)((?:\s|(?<!\\)\\\n)*)$/,
  );
  return core ? `${lead}${marker}${core}${marker}${trail}` : lead + trail;
}

function lineBreak(element) {
  // Editors keep <br> elements at the end of a line only to give the caret somewhere to sit.
  return endsLine(element, LINE_TAGS) ? '' : '\\\n';
}

function codeSpan(text) {
  if (!text) return '';
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const padding = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${padding}${text}${padding}${fence}`;
}

function link(element, context) {
  const href = element.getAttribute('href');
  const text = element.textContent;
  const style = element.getAttribute('data-mk');
  if (style === 'linkify' && /^(https?:\/\/|mailto:)\S+$/i.test(text)) return text;
  if (style === 'autolink' && text && !/[\s<>]/.test(text)) return `<${text}>`;
  const inner = inlineContent(element, context);
  if (!href || !inner) return inner;
  return `[${inner}](${destination(href)}${titlePart(element.getAttribute('data-title'))})`;
}

function image(element) {
  const source = element.getAttribute('data-src') ?? element.getAttribute('src') ?? '';
  const alt = escapeText(element.getAttribute('alt') ?? '');
  const title = element.getAttribute('data-title') ?? element.getAttribute('title');
  return `![${alt}](${destination(source)}${titlePart(title)})`;
}

function titlePart(title) {
  if (!title) return '';
  return ` "${title.replace(/["\\]/g, '\\$&')}"`;
}

function destination(url) {
  let readable = url;
  try {
    readable = decodeURI(url);
  } catch {
    // A malformed escape is written back exactly as it was.
  }
  return /[\s()<>]/.test(readable) ? `<${readable.replace(/[<>]/g, encodeURIComponent)}>` : readable;
}

function escapeText(text) {
  return text
    .replace(/[\\`*[\]]/g, '\\$&')
    .replace(/_/g, (match, index, all) => (isWord(all[index - 1]) && isWord(all[index + 1]) ? match : '\\_'))
    .replace(/~(?=~)|(?<=~)~/g, '\\~')
    .replace(/<(?=[A-Za-z!?/])/g, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&');
}

function isWord(character) {
  return character !== undefined && /[\p{L}\p{N}]/u.test(character);
}

/** Escapes characters that would start a heading, quote or list if left at the start of a line. */
function escapeLineStarts(text) {
  return text
    .split('\n')
    .map((line) =>
      line
        .replace(/^(\s*)(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|=+\s*$|-{2,}\s*$)/, '$1\\$2')
        .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, '$1\\$2'),
    )
    .join('\n');
}
