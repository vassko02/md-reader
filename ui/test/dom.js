import { JSDOM } from 'jsdom';
import { createParser, splitBlocks, lineOffsets, blockRange } from '../src/markdown/parser.js';
import { createRenderer } from '../src/markdown/render.js';

export const { window } = new JSDOM('<!doctype html><body></body>');
export const md = createParser();
export const render = createRenderer(window);

/** Renders a source and returns its blocks with their source slices and DOM containers. */
export function renderBlocks(source) {
  const { blocks, env } = splitBlocks(md, source);
  const offsets = lineOffsets(source);
  const items = blocks.map((block) => {
    const element = window.document.createElement('div');
    element.append(block.type === 'frontmatter' ? '' : render(md, block.tokens, env));
    const { from, to } = blockRange(source, offsets, block);
    return { block, element, from, to, text: source.slice(from, to) };
  });
  return { env, items };
}
