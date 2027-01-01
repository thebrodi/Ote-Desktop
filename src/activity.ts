import type { Project } from "./model";
import { sameReturn } from "./collaboration";

// Identify the affected item without copying transcript passages or memo bodies.
export function activity(before: Project, after: Project, dir = 0): string {
  const verb = dir < 0 ? "Undo · " : dir > 0 ? "Redo · " : "";
  const summary = (label: string, names: string[]) =>
    verb +
    label +
    (names.length
      ? " · " +
        names.slice(0, 3).join(", ") +
        (names.length > 3 ? " +" + (names.length - 3) : "")
      : "");
  // Reopening reconstructs the previous revision with fresh object references.
  // A transcript edit or deletion may also detach returns in the same save.
  if (
    before.team !== after.team &&
    (before.docs === after.docs ||
      (dir !== 0 &&
        before.docs.length === after.docs.length &&
        before.docs.every(
          (d, i) => d.id === after.docs[i].id && d.text === after.docs[i].text,
        )))
  ) {
    const [old, next] = dir < 0 ? [after, before] : [before, after];
    const prior = old.team?.returns ?? [],
      current = next.team?.returns ?? [];
    const ids = new Set(current.map((r) => r.coder.id));
    const removed = prior.find((r) => !ids.has(r.coder.id));
    if (removed) return summary("Coding return removal", [removed.coder.name]);
    const previous = new Map(prior.map((r) => [r.coder.id, r]));
    const changed = current.find((r) => {
      const old = previous.get(r.coder.id);
      return !old || !sameReturn(old, r);
    });
    if (changed)
      return summary(
        current.length === prior.length
          ? "Coding replacement"
          : "Coding import",
        [changed.coder.name],
      );
  }
  if (after.assignment?.coder && !before.assignment?.coder)
    return summary("Started coding", [after.assignment.coder.name]);
  if (before.docs.length !== after.docs.length) {
    const added = after.docs.length > before.docs.length;
    const [larger, smaller] = added ? [after, before] : [before, after];
    const existing = new Set(smaller.docs.map((d) => d.id ?? d.name));
    return summary(
      added ? "Document import" : "Document removal",
      larger.docs
        .filter((d) => !existing.has(d.id ?? d.name))
        .map((d) => d.name),
    );
  }
  if (before.codes !== after.codes) {
    const old = new Set(before.codes),
      next = new Set(after.codes);
    const removed = before.codes.filter((c) => !next.has(c)),
      added = after.codes.filter((c) => !old.has(c));
    if (removed.length || added.length)
      return summary(
        removed.length && added.length
          ? "Code change"
          : removed.length
            ? "Code removal"
            : "Code creation",
        [...removed, ...added],
      );
  }
  const changed = after.docs.filter((d, j) => d !== before.docs[j]);
  if (changed.length) {
    const j = after.docs.indexOf(changed[0]),
      old = before.docs[j],
      doc = changed[0];
    const label =
      doc.text !== old.text
        ? "Transcript edit"
        : doc.marks !== old.marks
          ? "Passage or annotation change"
          : doc.quotations !== old.quotations
            ? "Quotation change"
            : "Document change";
    return summary(
      label,
      changed.map((d) => d.name),
    );
  }
  if (after.memos !== before.memos) {
    const old = new Map(before.memos?.map((m) => [m.id, m]));
    const touched = after.memos?.filter((m) => old.get(m.id) !== m) ?? [];
    return summary(
      "Memo change",
      (touched.length
        ? touched
        : (before.memos?.filter(
            (m) => !after.memos?.some((n) => n.id === m.id),
          ) ?? [])
      ).map((m) => m.title),
    );
  }
  if (after.details !== before.details)
    return summary(
      "Codebook revision",
      after.codes.filter((_, k) => before.details?.[k] !== after.details?.[k]),
    );
  return verb + "Project change";
}
