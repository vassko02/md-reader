import { splitBlocks, lineOffsets, blockRange } from '../markdown/parser.js';
import { openBlock } from '../markdown/writeback.js';

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function makeEditable(content, label = 'Editable block') {
  content.setAttribute('contenteditable', 'true');
  content.spellcheck = false;
  content.setAttribute('role', 'textbox');
  content.setAttribute('aria-multiline', 'true');
  content.setAttribute('aria-label', label);
}

function sourceButton() {
  const button = element('button', 'source-button', 'Source');
  button.type = 'button';
  button.title = 'Edit the source of this block (F2)';
  return button;
}

const disableCheckboxes = (content) => content.querySelectorAll('input').forEach((box) => (box.disabled = true));

function buildEntry({ md, renderer, env, readOnly }, block, range, source) {
  const wrapper = element('div', `block block-${block.type}`);
  wrapper.dataset.line = block.start;
  const content = element('div', 'content');
  const text = source.slice(range.from, range.to);
  if (block.type === 'frontmatter') content.append(element('pre', 'frontmatter', text));
  else content.append(renderer(md, block.tokens, env));
  if (!content.textContent.trim() && !content.querySelector('img, hr, input, table')) {
    content.append(element('p', 'placeholder', 'Hidden content (for example an HTML comment)'));
  }
  wrapper.append(content);
  const entry = { ...range, text, block, wrapper, content };
  if (readOnly) {
    disableCheckboxes(content);
    return entry;
  }
  if (block.type !== 'hr' && openBlock(md, env, block, text, content)) makeEditable(content);
  else disableCheckboxes(content);
  wrapper.append(sourceButton());
  return entry;
}

/** The empty paragraph after the last block, where new text can be started. */
function buildAppendEntry(source) {
  const end = source.endsWith('\n') ? source.length - 1 : source.length;
  const wrapper = element('div', 'block block-append');
  wrapper.dataset.line = source.split('\n').length - 1;
  const content = element('div', 'content');
  const paragraph = element('p');
  paragraph.append(element('br'));
  content.append(paragraph);
  makeEditable(content, 'New paragraph');
  wrapper.append(content);
  return { from: end, to: end, text: '', block: { type: 'append', tokens: [] }, wrapper, content };
}

/** One entry per top-level block: its source range and its DOM. */
export function buildEntries({ md, renderer, source, readOnly }) {
  const { blocks, env } = splitBlocks(md, source);
  const offsets = lineOffsets(source);
  const context = { md, renderer, env, readOnly };
  const entries = blocks.map((block) => buildEntry(context, block, blockRange(source, offsets, block), source));
  if (!readOnly) entries.push(buildAppendEntry(source));
  return { entries, env };
}
