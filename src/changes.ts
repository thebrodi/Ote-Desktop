import { diffArrays, diffLines, type Change } from "diff";
import type { Span } from "./model";

export type ChangeRange = Span & {
  from: number;
  to: number;
  possibleStart?: number;
  possibleEnd?: number;
};

// For direct replacements the selection tells us exactly which occurrence
// changed. Track offsets only. If the browser did not describe the change,
// or the user pasted a whole revision, use the document comparison instead.
export function recordReplacement(
  edits: ChangeRange[] | undefined,
  selection: Span | undefined,
  before: string,
  after: string,
) {
  if (!edits || !selection) return;
  const { start, end } = selection;
  const delta = after.length - before.length;
  const to = end + delta;
  if (
    to < start ||
    (start === 0 && end === before.length) ||
    before.slice(0, start) !== after.slice(0, start) ||
    before.slice(end) !== after.slice(to)
  )
    return;
  if (before === after) return edits;
  const result: ChangeRange[] = [];
  let inserted = false,
    shift = 0;
  function insert() {
    if (!inserted)
      result.push({ start: start - shift, end: end - shift, from: start, to });
    inserted = true;
  }
  for (const old of edits) {
    if (old.to < start) {
      result.push(old);
      shift = old.to - old.end;
    } else if (old.from > end) {
      insert();
      result.push({ ...old, from: old.from + delta, to: old.to + delta });
    } else if (!inserted && start >= old.from && end <= old.to) {
      // Subsequent keystrokes complete the same replacement.
      result.push({ ...old, to: old.to + delta });
      inserted = true;
    } else return;
  }
  insert();
  return result;
}

export function exactReplacements(
  edits: ChangeRange[] | undefined,
  boundaries: Set<number>,
) {
  if (!edits?.length) return;
  // A pasted block may contain several separate links. Compare its words.
  for (const point of boundaries) {
    let lo = 0,
      hi = edits.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (edits[mid].end <= point) lo = mid + 1;
      else hi = mid;
    }
    const change = edits[lo];
    if (change && change.from !== change.to && change.start < point) return;
  }
  return edits;
}
function ranges(parts: Change[], start = 0, from = 0) {
  const result: ChangeRange[] = [];
  let pending: ChangeRange | undefined;
  for (const part of parts) {
    if (!part.added && !part.removed) {
      pending = undefined;
      start += part.value.length;
      from += part.value.length;
      continue;
    }
    if (!pending) {
      pending = { start, end: start, from, to: from };
      result.push(pending);
    }
    if (part.removed) pending.end = start += part.value.length;
    else pending.to = from += part.value.length;
  }
  return result;
}

// Match unchanged words first. Spaces and individual letters inside a
// replacement are poor anchors ("Li" → "Participant 1", "alone" → "lonely").
// Offsets in both versions, like textarea selections, are UTF-16 indices.
export function changes(
  before: string,
  after: string,
  boundaries: Set<number>,
) {
  if (before === after) return [];
  const deadline = Date.now() + 1500;
  const tooLarge = () =>
    new Error(
      "Too many changes to safely update linked passages. Keep the draft and save smaller edits.",
    );
  function options() {
    const timeout = deadline - Date.now();
    if (timeout <= 0) throw tooLarge();
    return { timeout, maxEditLength: 5000 };
  }

  // Trim only complete code points. Preserve unchanged parts of a word
  // (a link may end in the middle of a word).
  function trim(start: number, end: number, from: number, to: number) {
    const low = (s: string, i: number) => /[\uDC00-\uDFFF]/.test(s[i] ?? "");
    const initial = start,
      limit = end;
    while (start < end && from < to && before[start] === after[from]) {
      start++;
      from++;
    }
    if (start > initial && (low(before, start) || low(after, from))) {
      start--;
      from--;
    }
    while (start < end && from < to && before[end - 1] === after[to - 1]) {
      end--;
      to--;
    }
    if (end < limit && (low(before, end) || low(after, to))) {
      end++;
      to++;
    }
    return { start, end, from, to };
  }
  // Learn recurring multi-word replacements in this edit only. In
  // "Lee Sam Taylor" the space inside "Sam Taylor" is a poor split if
  // elsewhere the whole name was replaced with a single pseudonym.
  const pairs = new Set<string>();
  const pending: ChangeRange[] = [];
  const spacesIn = (s: string, re: RegExp) =>
    Array.from(s.matchAll(re), (m) => m.index);
  function gap(start: number, end: number, from: number, to: number) {
    if (before.slice(start, end) === after.slice(from, to)) return;
    const r = trim(start, end, from, to);
    if (
      r.start === r.end ||
      r.from === r.to ||
      !/\s/u.test(before.slice(r.start, r.end) + after.slice(r.from, r.to))
    ) {
      pending.push(r);
      return;
    }
    // Leave shared spaces and surrounding punctuation outside the edit.
    while (
      start < end &&
      from < to &&
      before[start] === after[from] &&
      /[\s\p{P}]/u.test(before[start])
    ) {
      start++;
      from++;
    }
    while (
      start < end &&
      from < to &&
      before[end - 1] === after[to - 1] &&
      /[\s\p{P}]/u.test(before[end - 1])
    ) {
      end--;
      to--;
    }
    const a = before.slice(start, end),
      b = after.slice(from, to);
    if (/^\S+ \S+$/u.test(a) && /^\S+(?: \p{N}+)?$/u.test(b)) pairs.add(a);
    pending.push({ start, end, from, to });
  }
  function split(r: ChangeRange) {
    const { start, end, from, to } = r;
    const a = before.slice(start, end),
      b = after.slice(from, to);
    if (!a.includes(" ") || !b.includes(" ")) return [r];
    const words = a.split(" ");
    const spaces = spacesIn(a, / /g).filter(
      (i, k) =>
        boundaries.has(start + i) ||
        boundaries.has(start + i + 1) ||
        (!words[k].endsWith(".") && !pairs.has(words[k] + " " + words[k + 1])),
    );
    const target = spacesIn(b, / (?!\p{N}+(?:\s|$))/gu);
    const source = spaces.filter(
      (i) => boundaries.has(start + i) || boundaries.has(start + i + 1),
    );
    if (!source.length || source.length > target.length) return [r];
    // Map only spaces used by an existing boundary. If several adjacent
    // replacements could fit, propose the nearest ordered boundary. Each
    // intersecting link still goes through review before it is saved.
    const result: ChangeRange[] = [];
    let x = start,
      y = from,
      k = -1,
      previous = -1;
    for (let i = 0; i < source.length; i++) {
      const right = start + source[i];
      while (spaces[k] !== source[i]) k++;
      const candidate =
        Math.round(((k + 1) * (target.length + 1)) / (spaces.length + 1)) - 1;
      const j = Math.min(
        target.length - source.length + i,
        Math.max(previous + 1, candidate),
      );
      previous = j;
      const next = from + target[j];
      result.push({ start: x, end: right, from: y, to: next });
      x = right + 1;
      y = next + 1;
    }
    result.push({ start: x, end, from: y, to });
    return result;
  }
  const edges = trim(0, before.length, 0, after.length);
  // Both "Lee " and " Lee" can explain "Lee Lee" → "Lee". Include
  // links on either occurrence in review if no selection was recorded.
  function includeAlternatives(result: ChangeRange[]) {
    for (const [i, change] of result.entries()) {
      if (change.start !== change.end && change.from !== change.to) continue;
      const min = result[i - 1]?.end ?? 0,
        max = result[i + 1]?.start ?? before.length;
      let left = 0,
        right = 0;
      while (
        change.start - left > min &&
        before[change.end - left - 1] === after[change.to - left - 1]
      )
        left++;
      while (
        change.end + right < max &&
        before[change.start + right] === after[change.from + right]
      )
        right++;
      change.possibleStart = change.start - left;
      change.possibleEnd = change.end + right;
    }
    return result;
  }
  if (edges.start === edges.end || edges.from === edges.to)
    return includeAlternatives([edges]);
  const lines = diffLines(before, after, options());
  if (!lines) throw tooLarge();
  function align(block: ChangeRange) {
    let { start, from, end, to } = trim(
      block.start,
      block.end,
      block.from,
      block.to,
    );
    if (start === end || from === to) {
      gap(start, end, from, to);
      return;
    }
    const words = (s: string, offset: number) =>
      Array.from(s.matchAll(/\S+|\n/gu), (m) => ({
        value: m[0],
        at: offset + m.index,
      }));
    const a = words(before.slice(start, end), start),
      b = words(after.slice(from, to), from);
    const parts = diffArrays(
      a.map((t) => t.value),
      b.map((t) => t.value),
      options(),
    );
    if (!parts) throw tooLarge();
    function anchor(i: number, j: number) {
      gap(start, a[i].at, from, b[j].at);
      start = a[i].at + a[i].value.length;
      from = b[j].at + b[j].value.length;
    }
    // A name reused as a pseudonym can match an earlier or later person.
    // Prefer matches in place when they preserve as many whole words.
    const matched = parts.reduce(
      (n, part) => n + (part.added || part.removed ? 0 : part.value.length),
      0,
    );
    if (
      a.length === b.length &&
      a.filter((v, i) => v.value === b[i].value).length >= matched
    ) {
      for (let i = 0; i < a.length; i++)
        if (a[i].value === b[i].value) anchor(i, i);
    } else {
      let i = 0,
        j = 0;
      for (const part of parts) {
        if (part.added) j += part.value.length;
        else if (part.removed) i += part.value.length;
        else for (let k = 0; k < part.value.length; k++) anchor(i++, j++);
      }
    }
    gap(start, end, from, to);
  }
  for (const block of ranges(lines)) {
    const a = before.slice(block.start, block.end).split("\n");
    const b = after.slice(block.from, block.to).split("\n");
    if (a.length !== b.length) {
      align(block);
      continue;
    }
    let { start, from } = block;
    for (let i = 0; i < a.length; i++) {
      const end = start + a[i].length,
        to = from + b[i].length;
      align({ start, end, from, to });
      start = end + 1;
      from = to + 1;
    }
  }
  return includeAlternatives(pending.flatMap(split));
}
export function remap(m: Span, edits: ChangeRange[]) {
  // An insertion just before or after a passage is outside that passage.
  let lo = 0,
    hi = edits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (edits[mid].end <= m.start) lo = mid + 1;
    else hi = mid;
  }
  const previous = edits[lo - 1];
  const shift = previous ? previous.to - previous.end : 0;
  const first = edits[lo];
  if (!first || first.start >= m.end) {
    // An unchanged word between a deletion and insertion could be a
    // different occurrence (e.g. "A B" → "B C"). Always show it for review.
    const ambiguous =
      (first?.possibleStart !== undefined && first.possibleStart < m.end) ||
      (previous?.possibleEnd !== undefined && previous.possibleEnd > m.start) ||
      !!(
        previous &&
        first &&
        ((previous.start === previous.end && first.from === first.to) ||
          (previous.from === previous.to && first.start === first.end) ||
          (m.start - previous.end <= 1 &&
            first.start - m.end <= 1 &&
            (first.start === first.end ||
              previous.start === previous.end ||
              first.from === first.to ||
              previous.from === previous.to)))
      );
    return { start: m.start + shift, end: m.end + shift, affected: ambiguous };
  }
  hi = edits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (edits[mid].start < m.end) lo = mid + 1;
    else hi = mid;
  }
  const last = edits[lo - 1];
  const start = first.start <= m.start ? first.from : m.start + shift;
  const end = last.end >= m.end ? last.to : m.end + last.to - last.end;
  return { start, end: m.start === m.end ? start : end, affected: true };
}
