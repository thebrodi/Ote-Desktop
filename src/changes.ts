import { diffChars, diffLines, type Change } from "diff";
import type { Span } from "./model";

type ChangeRange = Span & { from: number; to: number };
// Diff tokens are Unicode code points, but the DOM and Ote store UTF-16 offsets.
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
export function changes(before: string, after: string) {
  const deadline = Date.now() + 1500;
  const options = () => ({
    timeout: Math.max(1, deadline - Date.now()),
    maxEditLength: 5000,
  });
  // Fix identical edges before line matching, especially around repeated words.
  let left = 0,
    oldEnd = before.length,
    newEnd = after.length;
  while (left < oldEnd && left < newEnd && before[left] === after[left]) left++;
  if (left === oldEnd && left === newEnd) return [];
  const low = (s: string, i: number) =>
    s.charCodeAt(i) >= 0xdc00 && s.charCodeAt(i) <= 0xdfff;
  if (left > 0 && (low(before, left) || low(after, left))) left--;
  while (
    oldEnd > left &&
    newEnd > left &&
    before[oldEnd - 1] === after[newEnd - 1]
  ) {
    oldEnd--;
    newEnd--;
  }
  if (low(before, oldEnd) || low(after, newEnd)) {
    oldEnd++;
    newEnd++;
  }
  if (left === oldEnd || left === newEnd)
    return [{ start: left, end: oldEnd, from: left, to: newEnd }];
  const lines = diffLines(
    before.slice(left, oldEnd),
    after.slice(left, newEnd),
    options(),
  );
  const tooLarge = () =>
    new Error(
      "Too many changes to safely update linked passages. Keep the draft and save smaller edits.",
    );
  if (!lines) throw tooLarge();
  return ranges(lines, left, left).flatMap((block) => {
    const { start, end, from, to } = block;
    if (start === end || from === to) return [block];
    if (Date.now() > deadline) throw tooLarge();
    const chars = diffChars(
      before.slice(start, end),
      after.slice(from, to),
      options(),
    );
    if (!chars) throw tooLarge();
    return ranges(chars, start, from);
  });
}
export function remap(m: Span, edits: ChangeRange[], text: string) {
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
    return { start: m.start + shift, end: m.end + shift, affected: false };
  }
  hi = edits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (edits[mid].start < m.end) lo = mid + 1;
    else hi = mid;
  }
  const last = edits[lo - 1];
  let start = first.start <= m.start ? first.from : m.start + shift;
  let end = last.end >= m.end ? last.to : m.end + last.to - last.end;
  // A correction may reuse part of a word (alone → lonely). Include an
  // inserted edge of that same changed word, never an adjacent new word.
  const word = /^[\p{L}\p{N}\p{M}]+$/u;
  const next = edits[lo];
  if (
    next?.start === m.end &&
    next.end === m.end &&
    word.test(text.slice(last.to, next.to))
  )
    end = next.to;
  if (
    previous?.start === m.start &&
    previous.end === m.start &&
    word.test(text.slice(previous.from, first.from))
  )
    start = previous.from;
  return { start, end: m.start === m.end ? start : end, affected: true };
}
