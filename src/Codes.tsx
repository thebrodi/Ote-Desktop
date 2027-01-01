import { uniqueMarks } from "./model";
import { useState, useRef, useLayoutEffect, type DragEvent } from "react";
import {
  BookOpen,
  Check,
  Ellipsis,
  Plus,
  Tags,
  ChevronRight,
  ChevronDown,
  X,
} from "lucide-react";
import {
  details,
  change,
  assignments,
  canMove,
  removeCode,
  fork,
  palette,
  type Color,
} from "./codebook";
import type { Project } from "./model";
import "./codes.css";
type Props = {
  p: Project;
  filter?: number;
  apply: (id: number) => void;
  save: (next: Project) => Promise<void>;
  create: () => void;
};
const fields = {
  definition: "Definition",
  inclusion: "Inclusion criteria",
  exclusion: "Exclusion criteria",
  example: "Example",
};
const actions = ["Edit", "Duplicate", "Split", "Merge", "Delete"] as const;
type Action = (typeof actions)[number];
export function Codes({ p, filter, apply, save, create }: Props) {
  const [picker, pick] = useState<number>();
  const [manager, manage] = useState<number | "table">();
  const [folded, fold] = useState<number[]>([]);
  const [drag, dragging] = useState<number>();
  const [over, hover] = useState<number | null>();
  const [query, search] = useState("");
  const counts = p.codes.map(() => ({ segments: 0, docs: 0 }));
  p.docs.forEach((doc) => {
    const seen = new Set<number>();
    for (const m of uniqueMarks(doc.marks))
      if ("code" in m) {
        counts[m.code].segments++;
        seen.add(m.code);
      }
    seen.forEach((k) => counts[k].docs++);
  });
  const children = new Map<number | null, number[]>();
  p.codes.forEach((_, k) => {
    const parent = details(p, k).parent;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(k);
  });
  const order: { k: number; depth: number }[] = [];
  function walk(parent: number | null, depth: number) {
    for (const k of children.get(parent) ?? []) {
      if (p.codes[k].toLowerCase().includes(query.trim().toLowerCase()))
        order.push({ k, depth });
      if (query || !folded.includes(k)) walk(k, depth + 1);
    }
  }
  walk(null, 0);
  function drop(parent: number | null) {
    const valid = drag !== undefined && canMove(p, drag, parent);
    return {
      onDragOver: (e: DragEvent) => {
        if (valid) {
          e.preventDefault();
          hover(parent);
        }
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        hover(undefined);
        dragging(undefined);
        if (valid && details(p, drag).parent !== parent) {
          fold(folded.filter((k) => k !== parent));
          void save(
            change(p, drag, p.codes[drag], { ...details(p, drag), parent }),
          ).catch(() => {});
        }
      },
    };
  }
  return (
    <>
      <h3>
        <Tags />
        Codes
        <div className="space" />
        <button title="Open codebook" onClick={() => manage("table")}>
          <BookOpen />
        </button>
        <button
          title="Create code"
          disabled={p.assignment?.allowNew === false}
          onClick={create}
        >
          <Plus />
        </button>
      </h3>
      {p.codes.length > 0 && drag === undefined && (
        <input
          className="code-search"
          type="search"
          aria-label="Search codes"
          placeholder="Search codes"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {drag !== undefined && (
        <div
          className={"root-target " + (over === null ? "active" : "")}
          {...drop(null)}
        >
          Move to top level
        </div>
      )}
      {order.map(({ k, depth }) => {
        const name = p.codes[k],
          info = details(p, k);
        return (
          <div key={k}>
            <div
              className={
                "code-line " + (over === k || filter === k ? "active" : "")
              }
              style={{ paddingLeft: Math.min(depth * 13, 55) }}
              {...drop(k)}
            >
              {children.has(k) && !query ? (
                <button
                  title={"Toggle subcodes of " + name}
                  aria-expanded={!folded.includes(k)}
                  onClick={() =>
                    fold(
                      folded.includes(k)
                        ? folded.filter((x) => x !== k)
                        : [...folded, k],
                    )
                  }
                >
                  {folded.includes(k) ? <ChevronRight /> : <ChevronDown />}
                </button>
              ) : (
                <span style={{ width: 16 }} />
              )}
              <button
                title={"Change colour of " + name}
                aria-expanded={picker === k}
                onClick={() => pick(picker === k ? undefined : k)}
              >
                <i style={{ background: palette[info.color] }} />
              </button>
              <button
                className="code-label"
                draggable
                onDragStart={(e) => {
                  dragging(k);
                  e.dataTransfer.setData("text/plain", name);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => {
                  dragging(undefined);
                  hover(undefined);
                }}
                onClick={() => {
                  pick(undefined);
                  apply(k);
                }}
                title={info.definition || name}
              >
                {name}
              </button>
              {info.shortcut && (
                <kbd title="Keyboard shortcut">{info.shortcut}</kbd>
              )}
              <small>{counts[k].segments}</small>
              <button
                title={"Manage " + name}
                onClick={() => {
                  pick(undefined);
                  manage(k);
                }}
              >
                <Ellipsis />
              </button>
            </div>
            {picker === k && (
              <div
                className="swatches"
                role="group"
                aria-label="Code colours"
                onKeyDown={(e) => {
                  if (e.key === "Escape") pick(undefined);
                }}
              >
                {(Object.keys(palette) as Color[]).map((color) => (
                  <button
                    key={color}
                    title={color}
                    aria-pressed={info.color === color}
                    style={{ background: palette[color] }}
                    onClick={() => {
                      pick(undefined);
                      if (info.color !== color)
                        void save(change(p, k, name, { ...info, color })).catch(
                          () => {},
                        );
                    }}
                  >
                    {info.color === color && <Check />}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {query && !order.length && <small>No matching codes</small>}
      {manager !== undefined && (
        <Panel key={manager} close={() => manage(undefined)}>
          {manager === "table" ? (
            <>
              <div className="row">
                <h2>Codebook</h2>
                <div className="space" />
                <button title="Close" onClick={() => manage(undefined)}>
                  <X />
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    {[
                      "Code",
                      "Parent",
                      ...Object.values(fields),
                      "Segments",
                      "Documents",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.codes.map((name, k) => {
                    const info = details(p, k);
                    return (
                      <tr key={k}>
                        <td>
                          <button onClick={() => manage(k)}>
                            <i style={{ background: palette[info.color] }} />
                            {name}
                          </button>
                        </td>
                        <td>
                          {info.parent === null ? "—" : p.codes[info.parent]}
                        </td>
                        <td>{info.definition}</td>
                        <td>{info.inclusion}</td>
                        <td>{info.exclusion}</td>
                        <td>{info.example}</td>
                        <td>{counts[k].segments}</td>
                        <td>{counts[k].docs}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!p.codes.length && (
                <small>Use + in Codes to add your first code.</small>
              )}
            </>
          ) : (
            <Editor
              p={p}
              id={manager}
              close={() => manage(undefined)}
              save={async (next) => {
                await save(next);
                fold([]);
                search("");
                manage(undefined);
              }}
            />
          )}
        </Panel>
      )}
    </>
  );
}
function Panel({
  children,
  close,
}: {
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog className="code-panel" ref={ref} onCancel={close}>
      {children}
    </dialog>
  );
}
function Editor({
  p,
  id,
  save,
  close,
}: {
  p: Project;
  id: number;
  save: Props["save"];
  close: () => void;
}) {
  const original = p.codes[id];
  const supplied = !!p.assignment && id < p.assignment.originalCodes.length;
  const [action, choose] = useState<Action>("Edit");
  const [info, set] = useState(details(p, id));
  const [sets, editSets] = useState(info.sets?.join("\n") ?? "");
  const [name, rename] = useState(original);
  const [selected, select] = useState(new Set<string>());
  const [target, to] = useState<number>();
  const [error, fail] = useState("");
  const [saving, busy] = useState(false);
  const links = assignments(p, id);
  const choices = p.codes.map((_, k) => k).filter((k) => canMove(p, id, k));
  async function submit() {
    busy(true);
    try {
      if (action === "Edit")
        await save(
          change(p, id, name, {
            ...info,
            sets: [
              ...new Set(
                sets
                  .split("\n")
                  .map((v) => v.trim())
                  .filter(Boolean),
              ),
            ],
          }),
        );
      else if (action === "Delete") await save(removeCode(p, id));
      else if (action === "Merge") await save(removeCode(p, id, target!));
      else
        await save(
          fork(p, id, name, action === "Split" ? selected : undefined),
        );
    } catch (e) {
      fail(String(e));
      busy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2>{original}</h2>
      <div className="actions">
        {actions.map((a) => (
          <button
            key={a}
            type="button"
            className={action === a ? "active" : ""}
            disabled={
              saving ||
              (supplied &&
                a !== "Edit" &&
                !(p.assignment?.allowNew && a === "Duplicate"))
            }
            onClick={() => {
              if (a === action) return;
              choose(a);
              fail("");
              rename(
                a === "Edit"
                  ? original
                  : a === "Duplicate"
                    ? original + " copy"
                    : "",
              );
            }}
          >
            {a}
          </button>
        ))}
      </div>
      {action !== "Delete" && action !== "Merge" && (
        <label>
          Code name
          <input
            required
            readOnly={supplied && action === "Edit"}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
      )}
      {action === "Edit" && (
        <>
          {p.team && name.trim() !== original && (
            <small role="status">
              Compare uses exact code names, including capital letters. Renaming
              this code can change agreements with imported returns. Each coder
              keeps their original labels.
            </small>
          )}
          <label>
            Parent
            <select
              value={info.parent ?? ""}
              onChange={(e) =>
                set({
                  ...info,
                  parent: e.target.value === "" ? null : Number(e.target.value),
                })
              }
            >
              <option value="">Top level</option>
              {choices.map((k) => (
                <option key={k} value={k}>
                  {p.codes[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Number shortcut
            <select
              value={info.shortcut ?? ""}
              onChange={(e) =>
                set({ ...info, shortcut: Number(e.target.value) || undefined })
              }
            >
              <option value="">Unpinned</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
                const owner = p.codes.findIndex(
                  (_, k) => k !== id && details(p, k).shortcut === n,
                );
                return (
                  <option key={n} disabled={owner >= 0} value={n}>
                    {owner >= 0 ? n + " · " + p.codes[owner] : n}
                  </option>
                );
              })}
            </select>
          </label>
          <label>
            Code sets (one per line)
            <textarea
              rows={2}
              value={sets}
              onChange={(e) => editSets(e.target.value)}
            />
          </label>
          {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
            <label key={key}>
              {fields[key]}
              <textarea
                rows={2}
                value={info[key]}
                onChange={(e) => set({ ...info, [key]: e.target.value })}
              />
            </label>
          ))}
        </>
      )}
      {action === "Delete" && (
        <div>
          Do you really want to remove “{original}” and its {links.length}{" "}
          assignments? Subcodes move up one level. Transcripts and memos stay
          intact.
        </div>
      )}
      {action === "Merge" && (
        <>
          {choices.length ? (
            <label>
              Merge into
              <select
                required
                value={target ?? ""}
                onChange={(e) =>
                  to(e.target.value === "" ? undefined : Number(e.target.value))
                }
              >
                <option value="">Choose a code</option>
                {choices.map((k) => (
                  <option key={k} value={k}>
                    {p.codes[k]}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div>No codes outside this branch.</div>
          )}
          <div>
            This removes “{original}” and its definition. Its assignments and
            subcodes move to the destination. Identical assignments count once.
          </div>
        </>
      )}
      {action === "Duplicate" && (
        <div>
          Copy the definition, criteria, example and {links.length} assignments.
          Subcodes stay with the original.
        </div>
      )}
      {action === "Split" && (
        <>
          <div>
            {links.length
              ? "Select passages to move to the new code."
              : "There are no assignments to move."}
          </div>
          {links.map(({ key, m, doc }) => (
            <label className="excerpt" key={key}>
              <input
                type="checkbox"
                checked={selected.has(key)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(key);
                  else next.delete(key);
                  select(next);
                }}
              />
              <span>
                <small>
                  {doc.name} · Paragraph{" "}
                  {doc.text.slice(0, m.start).split("\n").length}
                </small>
                {doc.text.slice(m.start, m.end)}
              </span>
            </label>
          ))}
        </>
      )}
      {error && <div className="problem">{error}</div>}
      <div className="row">
        <button type="button" disabled={saving} onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={
            saving ||
            (action === "Merge" && target === undefined) ||
            (action === "Split" && !selected.size)
          }
        >
          {action === "Edit" ? "Save" : action + " code"}
        </button>
      </div>
    </form>
  );
}
