import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { groups } from "./documents";
import {
  blankCondition,
  queryError,
  type Query,
  type Condition,
} from "./queries";
import type { Project } from "./model";
import { SheetDialog } from "./Library";

export function QueryEditor({
  p,
  q,
  change,
  save,
}: {
  p: Project;
  q: Query;
  change: (next: Query) => void;
  save: (next: Project) => Promise<void>;
}) {
  const [action, ask] = useState<"save" | "delete">();
  const [error, fail] = useState("");
  const list = p.queries ?? [];
  const [draft, rename] = useState("");
  const exists = list.some(
    (x) => x.name === (action === "save" ? draft : q.name).trim(),
  );
  const attrs = [
    ...new Set(p.docs.flatMap((d) => d.attributes?.map((a) => a.name) ?? [])),
  ];
  const choices = [...new Set(p.docs.flatMap(groups))];
  const message = queryError(p, q);
  function options(items: string[]) {
    return (
      <>
        <option value="">Choose…</option>
        {items.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </>
    );
  }
  function patch(k: number, c: Partial<Condition>) {
    change({
      ...q,
      conditions: q.conditions.map((row, i) =>
        k === i ? { ...row, ...c } : row,
      ),
    });
  }
  async function submit() {
    const name = (action === "save" ? draft : q.name).trim();
    const queries = list.filter((x) => x.name !== name);
    if (action === "save") queries.push({ ...q, name });
    try {
      await save({ ...p, queries });
      change({ ...q, name: action === "delete" ? "" : name });
      ask(undefined);
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <div className="query-builder">
      <div className="query-row">
        <label>
          Find{" "}
          <select
            aria-label="Starting code"
            value={q.code}
            onChange={(e) => change({ ...q, code: e.target.value })}
          >
            {options(p.codes)}
          </select>
        </label>
        <label>
          Match{" "}
          <select
            aria-label="Combine conditions"
            value={q.combine}
            onChange={(e) =>
              change({ ...q, combine: e.target.value as Query["combine"] })
            }
          >
            <option value="All">All conditions</option>
            <option value="Any">Any condition</option>
          </select>
        </label>
        <div className="space" />
        <select
          aria-label="Saved queries"
          value=""
          onChange={(e) => {
            const found = list.find((x) => x.name === e.target.value);
            if (found) change(found);
          }}
        >
          <option value="">Saved queries ({list.length})</option>
          {list.map((x) => (
            <option key={x.name}>{x.name}</option>
          ))}
        </select>
        <button
          disabled={!!message}
          onClick={() => {
            rename(q.name);
            ask("save");
          }}
        >
          Save query
        </button>
        {exists && (
          <button title="Delete query" onClick={() => ask("delete")}>
            <Trash2 />
          </button>
        )}
      </div>
      {q.conditions.map((c, k) => (
        <div key={k} className="query-row">
          <select
            aria-label="Include or exclude"
            value={c.negate ? "Exclude" : "Require"}
            onChange={(e) => patch(k, { negate: e.target.value === "Exclude" })}
          >
            <option>Require</option>
            <option>Exclude</option>
          </select>
          <select
            aria-label="Condition"
            value={c.kind}
            onChange={(e) => {
              const kind = e.target.value as Condition["kind"];
              patch(k, {
                kind,
                value:
                  kind === "Attribute"
                    ? ""
                    : kind === "Group"
                      ? (choices[0] ?? "")
                      : p.codes.includes(c.value)
                        ? c.value
                        : blankCondition(p, q.code).value,
              });
            }}
          >
            {[
              "Overlap",
              "Same paragraph",
              "Same document",
              "Within distance",
              "Containment",
              "Group",
              "Attribute",
            ].map((n) => (
              <option key={n} value={n}>
                {n === "Containment" ? "Contains passage" : n}
              </option>
            ))}
          </select>
          {c.kind === "Within distance" && (
            <label>
              <input
                aria-label="Distance"
                type="number"
                min={0}
                value={c.distance}
                onChange={(e) =>
                  patch(k, {
                    distance: Math.max(0, Math.floor(+e.target.value)),
                  })
                }
              />
              characters
            </label>
          )}
          {c.kind === "Attribute" ? (
            <>
              <select
                aria-label="Attribute"
                value={c.attribute}
                onChange={(e) => patch(k, { attribute: e.target.value })}
              >
                {options(attrs)}
              </select>
              <select
                aria-label="Operator"
                value={c.op}
                onChange={(e) => patch(k, { op: e.target.value })}
              >
                {["=", "contains", "≥", "≤"].map((op) => (
                  <option key={op}>{op}</option>
                ))}
              </select>
              <input
                aria-label="Value"
                placeholder="Value"
                value={c.value}
                onChange={(e) => patch(k, { value: e.target.value })}
              />
            </>
          ) : (
            <select
              aria-label="Condition target"
              value={c.value}
              onChange={(e) => patch(k, { value: e.target.value })}
            >
              {options(c.kind === "Group" ? choices : p.codes)}
            </select>
          )}
          <button
            title="Remove condition"
            onClick={() =>
              change({
                ...q,
                conditions: q.conditions.filter((_, i) => i !== k),
              })
            }
          >
            <X />
          </button>
        </div>
      ))}
      <div className="query-row">
        <button
          onClick={() =>
            change({
              ...q,
              conditions: [...q.conditions, blankCondition(p, q.code)],
            })
          }
        >
          <Plus />
          Condition
        </button>
        <small>{message || q.name}</small>
      </div>
      {action && (
        <SheetDialog close={() => ask(undefined)}>
          <div className="export-preview">
            <h2>
              {action === "save" ? "Save query" : "Delete “" + q.name + "”?"}
            </h2>
            {action === "save" && (
              <>
                <input
                  aria-label="Query name"
                  placeholder="Query name"
                  autoFocus
                  value={draft}
                  onChange={(e) => rename(e.target.value)}
                />
                <small>
                  {exists
                    ? "This replaces the saved query with the same name."
                    : "The current scope and conditions will be saved with the project."}
                </small>
              </>
            )}
            {error && <div>{error}</div>}
            <div className="row">
              <div className="space" />
              <button onClick={() => ask(undefined)}>Cancel</button>
              <button
                className="primary"
                disabled={action === "save" && !draft.trim()}
                onClick={submit}
              >
                {action === "delete" ? "Delete" : exists ? "Replace" : "Save"}
              </button>
            </div>
          </div>
        </SheetDialog>
      )}
    </div>
  );
}
