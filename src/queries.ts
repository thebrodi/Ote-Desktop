import { groups, matches } from "./documents";
import type { Project } from "./model";
import { related, type Analysis, type Rule } from "./analysis";
export type Condition = {
  kind: Rule | "Group" | "Attribute";
  negate: boolean;
  value: string;
  attribute: string;
  op: string;
  distance: number;
};
export type Query = {
  name: string;
  code: string;
  combine: "All" | "Any";
  conditions: Condition[];
  scope: string;
};
export function blankCondition(p: Project, code: string): Condition {
  return {
    kind: "Overlap",
    negate: false,
    value: p.codes.find((n) => n !== code) ?? "",
    distance: 20,
    attribute: "",
    op: "=",
  };
}
export function relabel(
  queries: Query[] | undefined,
  was: string,
  next: string,
) {
  if (!queries || was === next) return queries;
  return queries.map((q) => ({
    ...q,
    code: q.code === was ? next : q.code,
    conditions: q.conditions.map((c) =>
      c.kind !== "Attribute" && c.kind !== "Group" && c.value === was
        ? { ...c, value: next }
        : c,
    ),
  }));
}
export function queryError(p: Project, q: Query) {
  if (!p.codes.includes(q.code)) return "Choose a starting code.";
  for (const c of q.conditions) {
    if (c.kind === "Attribute") {
      if (
        !c.attribute ||
        !c.value.trim() ||
        !p.docs.some((d) => d.attributes?.some((a) => a.name === c.attribute))
      )
        return "Choose an attribute and enter a value.";
    } else if (c.kind === "Group") {
      if (!p.docs.some((d) => groups(d).includes(c.value)))
        return "Choose a group.";
    } else if (!p.codes.includes(c.value))
      return "Choose a code for each condition.";
  }
  return "";
}
export function evaluate(p: Project, data: Analysis, q: Query) {
  if (queryError(p, q)) return [];
  const k = p.codes.indexOf(q.code);
  return data.columns.flatMap(({ doc, cells }) =>
    cells[k].hits.filter((x) => {
      const test = (c: Condition) => {
        let ok: boolean;
        if (c.kind === "Group") ok = groups(doc).includes(c.value);
        else if (c.kind === "Attribute") {
          if (
            !doc.attributes?.find((a) => a.name === c.attribute)?.value.trim()
          )
            return false;
          ok = matches(doc, c.attribute, c.op, c.value);
        } else {
          const rule = c.kind;
          ok = cells[p.codes.indexOf(c.value)].hits.some(
            (y) => y !== x && related(doc.text, x, y, rule, c.distance, doc),
          );
        }
        return c.negate ? !ok : ok;
      };
      return (
        !q.conditions.length ||
        (q.combine === "All"
          ? q.conditions.every(test)
          : q.conditions.some(test))
      );
    }),
  );
}
