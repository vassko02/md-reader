import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBlocks, window } from './dom.js';
import { DOCUMENT_ASSET_URL } from '../src/markdown/render.js';

function html(source) {
  const host = window.document.createElement('div');
  host.append(...renderBlocks(source).items.map((item) => item.element));
  return host;
}

test('scripts, event handlers and embedding elements are removed', () => {
  const rendered = html(
    [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '<iframe src="https://example.com"></iframe>',
      '<form action="https://example.com"><input name=a><button>go</button></form>',
      '<svg><script>alert(2)</script></svg>',
      '<style>body{display:none}</style>',
      '<a href="javascript:alert(3)" onclick="alert(4)">x</a>',
      '<meta http-equiv="refresh" content="0;url=https://example.com">',
    ].join('\n\n'),
  );
  assert.equal(rendered.querySelector('script, iframe, form, input, button, svg, style, meta'), null);
  assert.doesNotMatch(rendered.innerHTML, /onerror|onclick|javascript:/i);
});

test('document markup cannot imitate the application controls', () => {
  const rendered = html('<div class="toolbar source-button" style="position:fixed" id="notice">x</div>');
  const element = rendered.querySelector('div > div');
  assert.equal(element.getAttribute('class'), null);
  assert.equal(element.getAttribute('style'), null);
  assert.equal(element.getAttribute('id'), null);
});

test('markdown links with script protocols stay plain text', () => {
  assert.equal(html('[x](javascript:alert(1)) [y](file:///c:/secret)').querySelector('a'), null);
});

test('relative images load through the document host', () => {
  const image = html('![a](img/%C3%A9%20x.png)').querySelector('img');
  assert.equal(image.getAttribute('src'), DOCUMENT_ASSET_URL + encodeURIComponent('img/é x.png'));
});

test('remote, protocol-relative and absolute images are not fetched', () => {
  for (const source of ['https://example.com/t.png', '//example.com/t.png', '\\\\\\\\server\\\\share\\\\a.png']) {
    const image = html(`![tracker](${source})`).querySelector('img');
    const loaded = image?.getAttribute('src') ?? '';
    assert.ok(!loaded || loaded.startsWith(DOCUMENT_ASSET_URL), `${source} -> ${loaded}`);
  }
  assert.equal(html('<img src="http://example.com/t.png" srcset="http://example.com/u.png 2x">').querySelector('img').getAttribute('src'), null);
});
