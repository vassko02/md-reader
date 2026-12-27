/**
 * Where the browser's editing DOM needs a second look: line ends and the borders of emphasis.
 */
const PUNCTUATION = /[\p{P}\p{S}]/u;
// Neither whitespace nor punctuation: next to such a character a delimiter may stop working.
const FIRST_WORD_CHARACTER = /^[^\s\p{P}\p{S}]/u;
const LAST_WORD_CHARACTER = /[^\s\p{P}\p{S}]$/u;

const VOID_TAGS = 'br, img, input, hr';

function showsNothing(node) {
  if (node.nodeType !== 1) return node.nodeType === 8 || !node.data;
  return !node.textContent && !node.matches(VOID_TAGS) && !node.querySelector(VOID_TAGS);
}

/** The neighbouring node that actually shows something; editors leave empty nodes around. */
function neighbour(node, side) {
  let next = node[side];
  while (next && showsNothing(next)) next = next[side];
  return next;
}

/** True when nothing visible follows the node on its line. */
export function endsLine(node, lineTags) {
  const next = neighbour(node, 'nextSibling');
  if (next) {
    if (next.nodeType !== 1) return false;
    return lineTags.has(next.tagName) || (next.tagName === 'BR' && endsLine(next, lineTags));
  }
  const parent = node.parentNode;
  return !parent || parent.nodeType !== 1 || lineTags.has(parent.tagName) || endsLine(parent, lineTags);
}

function edgeIsPunctuation(node, child) {
  if (node.nodeType === 3) {
    const characters = [...node.data];
    return PUNCTUATION.test(child === 'firstChild' ? characters[0] : characters.at(-1));
  }
  // These end in punctuation in markdown, whatever their visible text is.
  if (['A', 'CODE', 'IMG'].includes(node.tagName)) return true;
  let edge = node[child];
  while (edge && edge.nodeType === 3 && !edge.data) edge = edge[child === 'firstChild' ? 'nextSibling' : 'previousSibling'];
  return Boolean(edge) && edgeIsPunctuation(edge, child);
}

/**
 * "**bold.**rest" does not close: a delimiter between punctuation and a letter is literal text, and
 * underscores never work inside a word. Writing the letter as a character reference keeps both the
 * text and the formatting.
 */
export function protectDelimiters(node, escaped, markerOf) {
  const reference = (character) => `&#${character.codePointAt(0)};`;
  const fragile = (side, edge, space) => {
    const element = neighbour(node, side);
    const marker = element?.nodeType === 1 && markerOf(element);
    if (!marker || !element.textContent.trim() || space.test(element.textContent)) return false;
    return marker.startsWith('_') || edgeIsPunctuation(element, edge);
  };
  let result = escaped;
  if (fragile('previousSibling', 'lastChild', /\s$/)) result = result.replace(FIRST_WORD_CHARACTER, reference);
  if (fragile('nextSibling', 'firstChild', /^\s/)) result = result.replace(LAST_WORD_CHARACTER, reference);
  return result;
}
