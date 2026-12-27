import { diffArrays } from 'diff';

const TOKEN = /\n|[^\S\n]+|[\p{L}\p{N}]+|./gu;

/**
 * Three-way merge: applies the user's edit (base -> edited) onto the original source, so that the
 * author's formatting survives wherever the edit did not reach. Where both sides differ from the
 * base in the same place, the edit wins.
 */
export function merge3(base, original, edited) {
  const baseTokens = base.match(TOKEN) ?? [];
  const formatting = hunks(baseTokens, original.match(TOKEN) ?? []);
  const edits = hunks(baseTokens, edited.match(TOKEN) ?? []);
  const kept = formatting.filter((hunk) => !edits.some((edit) => overlaps(hunk, edit)));
  const all = [...kept, ...edits].sort((a, b) => a.start - b.start || a.end - b.end);

  let output = '';
  let position = 0;
  for (const { start, end, insert } of all) {
    output += baseTokens.slice(position, start).join('') + insert;
    position = end;
  }
  return output + baseTokens.slice(position).join('');
}

function hunks(base, other) {
  const result = [];
  let position = 0;
  let current = null;
  for (const part of diffArrays(base, other)) {
    if (!part.added && !part.removed) {
      current = null;
      position += part.value.length;
      continue;
    }
    if (!current) result.push((current = { start: position, end: position, insert: '' }));
    if (part.removed) {
      position += part.value.length;
      current.end = position;
    } else {
      current.insert += part.value.join('');
    }
  }
  return result;
}

function overlaps(a, b) {
  if (a.start === a.end || b.start === b.end) return a.start <= b.end && b.start <= a.end;
  return a.start < b.end && b.start < a.end;
}
