import MarkdownIt from 'markdown-it';

const TASK_MARKER = /^\[([ xX])\](\s+|$)/;
const FRONTMATTER = /^---[ \t]*\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*(?:\n|$)/;

export function createParser() {
  const md = new MarkdownIt({ html: true, linkify: true });
  // Fuzzy matching would turn file names such as "README.md" into web links.
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  md.core.ruler.push('task-lists', markTaskItems);
  md.core.ruler.push('style-hints', addStyleHints);
  return md;
}

/** Lets the serializer reproduce the author's marker style from the rendered DOM. */
function addStyleHints(state) {
  const annotate = (token) => {
    if (token.nesting >= 0 && token.markup) token.attrSet('data-mk', token.markup);
    if (token.type === 'code_block') token.attrSet('data-mk', 'indent');
    if (token.type === 'fence' && token.info) token.attrSet('data-info', token.info);
    replaceAlignmentStyle(token);
    token.children?.forEach(annotate);
  };
  state.tokens.forEach(annotate);
}

function replaceAlignmentStyle(token) {
  const style = token.attrGet?.('style');
  const align = style?.match(/^text-align:(left|right|center)$/)?.[1];
  if (!align) return;
  token.attrs = token.attrs.filter(([name]) => name !== 'style');
  token.attrSet('align', align);
}

function markTaskItems(state) {
  const { tokens } = state;
  for (let i = 0; i + 2 < tokens.length; i++) {
    if (tokens[i].type !== 'list_item_open' || tokens[i + 1].type !== 'paragraph_open') continue;
    const inline = tokens[i + 2];
    const first = inline.children?.[0];
    const match = first?.type === 'text' && first.content.match(TASK_MARKER);
    // A marker without a space is only a task when nothing else follows it (an item still being typed).
    if (!match || (!match[2] && inline.children.length > 1)) continue;
    first.content = first.content.slice(match[0].length);
    tokens[i].attrSet('data-task', match[1] === ' ' ? 'open' : 'done');
  }
}

/**
 * Splits a document into top-level blocks with their line ranges. Lines outside every block
 * (blank lines, link reference definitions) are never touched by preview editing.
 */
export function splitBlocks(md, source) {
  const env = {};
  const lines = source.split('\n');
  const frontmatter = source.match(FRONTMATTER)?.[0] ?? '';
  const frontmatterLines = frontmatter ? frontmatter.replace(/\n$/, '').split('\n').length : 0;
  const body = lines.map((line, index) => (index < frontmatterLines ? '' : line)).join('\n');
  const tokens = md.parse(body, env);

  const blocks = frontmatterLines ? [{ type: 'frontmatter', start: 0, end: frontmatterLines, tokens: [] }] : [];
  for (let i = 0; i < tokens.length; i++) {
    const first = i;
    if (tokens[first].nesting === 1) {
      while (!(tokens[i].nesting === -1 && tokens[i].level === 0)) i++;
    }
    const [start, mapEnd] = tokens[first].map;
    let end = mapEnd;
    while (end > start + 1 && lines[end - 1].trim() === '') end--;
    blocks.push({ type: tokens[first].type, start, end, tokens: tokens.slice(first, i + 1) });
  }
  return { blocks, env };
}

/** Converts line ranges to character offsets in the same source. */
export function lineOffsets(source) {
  const offsets = [0];
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) offsets.push(i + 1);
  return offsets;
}

export function blockRange(source, offsets, block) {
  const from = offsets[block.start];
  const to = block.end < offsets.length ? offsets[block.end] - 1 : source.length;
  return { from, to };
}

export function containsRawHtml(tokens) {
  return tokens.some(
    (token) =>
      token.type === 'html_block' || token.type === 'html_inline' || (token.children && containsRawHtml(token.children)),
  );
}

export function definesReferences(md, source) {
  const env = {};
  md.parse(source, env);
  return Object.keys(env.references ?? {}).length > 0;
}

// Line prefixes would become part of the code, break the table or destroy the frontmatter.
const VERBATIM = new Set(['fence', 'code_block', 'table_open']);
const overlaps = (map, first, last) => map[0] <= last && map[1] > first;

/** True when the line range reaches into content whose lines must not be reformatted. */
export function touchesVerbatim(md, source, first, last) {
  return splitBlocks(md, source).blocks.some((block) =>
    block.type === 'frontmatter'
      ? first < block.end
      : block.tokens.some((token) => VERBATIM.has(token.type) && overlaps(token.map, first, last)),
  );
}

function setextHeadings(md, source) {
  return splitBlocks(md, source).blocks.flatMap((block) =>
    block.tokens
      .map((token, index) => ({ token, inline: block.tokens[index + 1] }))
      .filter(({ token }) => token.type === 'heading_open' && (token.markup === '=' || token.markup === '-')),
  );
}

/** Widens a line range so that it never cuts a setext heading from its underline. */
export function wholeHeadings(md, source, first, last) {
  return setextHeadings(md, source)
    .map(({ token }) => token.map)
    .filter((map) => overlaps(map, first, last))
    .reduce(([from, to], map) => [Math.min(from, map[0]), Math.max(to, map[1] - 1)], [first, last]);
}

/** Rewrites underlined headings as "#" headings, which line formats can work with. */
export function flattenSetext(md, source) {
  const lines = source.split('\n');
  for (const { token, inline } of setextHeadings(md, source).reverse()) {
    const [start, end] = token.map;
    const [title] = inline.content.split('\n');
    const container = lines[start].slice(0, lines[start].indexOf(title));
    const hashes = token.markup === '=' ? '#' : '##';
    lines.splice(start, end - start, `${container}${hashes} ${inline.content.replace(/\s*\n\s*/g, ' ')}`);
  }
  return lines.join('\n');
}

/** Toggles the n-th task marker of a block's source; returns the source unchanged if there is none. */
export function toggleTask(md, blockSource, taskIndex) {
  const item = md
    .parse(blockSource, {})
    .filter((token) => token.type === 'list_item_open' && token.attrGet('data-task'))[taskIndex];
  if (!item) return blockSource;
  const lines = blockSource.split('\n');
  const line = item.map[0];
  lines[line] = lines[line].replace(/\[([ xX])\]/, (_, mark) => (mark === ' ' ? '[x]' : '[ ]'));
  return lines.join('\n');
}
