import { WindowedList } from "./WindowedList";
import { nodes } from "./memos";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronRight,
  ChevronDown,
  Ellipsis,
  FileText,
  FolderPlus,
  Folder,
  Star,
  SlidersHorizontal,
  Users,
  Trash2,
  X,
} from "lucide-react";
import type { Doc, Project, Attribute } from "./model";
import {
  folders,
  groups,
  normalize,
  matches,
  moveFolder,
  types,
  validAttribute,
} from "./documents";
import "./documents.css";
export type Save = (next: Project, at?: number) => Promise<void>;
export function SheetDialog({
  children,
  close,
}: {
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className="library"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}
function FolderInput({
  p,
  value,
  change,
}: {
  p: Project;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <>
      <input
        aria-label="Folder path"
        list="folders"
        value={value}
        placeholder="Top level"
        onChange={(e) => change(e.target.value)}
      />
      <datalist id="folders">
        {folders(p).map((f) => (
          <option key={f}>{f}</option>
        ))}
      </datalist>
    </>
  );
}
export function Documents({
  p,
  save,
  close,
  selected,
  active = 0,
}: {
  p: Project;
  save: Save;
  close: () => void;
  selected?: number;
  active?: number;
}) {
  const [docs, set] = useState(p.docs);
  const [index, choose] = useState(selected);
  const [remove, ask] = useState(false);
  const [error, fail] = useState("");
  const [saving, lock] = useState(false);
  const doc = index === undefined ? undefined : docs[index];
  const attrs = doc?.attributes ?? [];
  function patch(k: number, values: Partial<Doc>) {
    set(docs.map((d, i) => (k === i ? { ...d, ...values } : d)));
  }
  function attr(k: number, value: Partial<Attribute>) {
    patch(index!, {
      attributes: attrs.map((a, i) => (i === k ? { ...a, ...value } : a)),
    });
  }
  async function submit() {
    lock(true);
    try {
      const next = docs
        .filter((_, k) => !remove || index !== k)
        .map((d) => {
          const attributes = d.attributes?.map((a) => ({
            ...a,
            name: a.name.trim(),
            value: a.value.trim(),
          }));
          if (!d.name.trim()) throw Error("Document names cannot be blank.");
          if (
            attributes?.some((a) => !a.name || !validAttribute(a)) ||
            new Set(attributes?.map((a) => a.name)).size !==
              (attributes?.length ?? 0)
          )
            throw Error(
              "Check attribute names and values for " +
                d.name +
                ". Use unique names, YYYY-MM-DD dates and yes or no for Boolean fields.",
            );
          return {
            ...d,
            attributes,
            name: d.name.trim(),
            participant: d.participant?.trim(),
            group: groups(d).join(", "),
            folder: normalize(d.folder || ""),
          };
        });
      await save(
        { ...p, docs: next, folders: folders({ ...p, docs }) },
        remove ? (index! < active ? active - 1 : active) : undefined,
      );
      close();
    } catch (e) {
      fail(String(e));
      lock(false);
    }
  }
  return (
    <SheetDialog close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="row">
          <h2>
            {remove
              ? "Remove document?"
              : doc
                ? "Document details"
                : "Documents"}
          </h2>
          <div className="space" />
          <button type="button" onClick={close} title="Close">
            <X />
          </button>
        </div>
        {remove && doc ? (
          <div>
            Do you really want to remove “{doc.name}” and its {doc.marks.length}{" "}
            coding and annotation links from this project? The original file
            stays on disk.{" "}
            {p.memos?.some((m) =>
              nodes(m.body).some(
                (n) => n.type === "evidence" && n.attrs?.target === doc.id,
              ),
            ) && (
              <b>
                Quoted text will remain in your memos without its source
                link.{" "}
              </b>
            )}
            {!!doc.quotations?.length && (
              <b>
                This also removes {doc.quotations.length} saved quotation(s).
              </b>
            )}
          </div>
        ) : doc ? (
          <>
            <div className="metadata">
              <label>
                Document name
                <input
                  value={doc.name}
                  onChange={(e) => patch(index!, { name: e.target.value })}
                />
              </label>
              <label>
                Folder
                <FolderInput
                  p={p}
                  value={doc.folder || ""}
                  change={(folder) => patch(index!, { folder })}
                />
              </label>
              <label>
                Participant ID
                <input
                  value={doc.participant || ""}
                  onChange={(e) =>
                    patch(index!, { participant: e.target.value })
                  }
                />
              </label>
              <label>
                Groups
                <input
                  placeholder="Separate with commas"
                  value={doc.group || ""}
                  onChange={(e) => patch(index!, { group: e.target.value })}
                />
              </label>
            </div>
            <div className="row">
              <b>Attributes</b>
              <div className="space" />
              <button
                type="button"
                onClick={() =>
                  patch(index!, {
                    attributes: [
                      ...attrs,
                      { type: "Text", value: "", name: "" },
                    ],
                  })
                }
              >
                + Add attribute
              </button>
            </div>
            {attrs.map((a, k) => (
              <div className="attribute" key={k}>
                <input
                  aria-label="Attribute name"
                  placeholder="Name"
                  value={a.name}
                  onChange={(e) => attr(k, { name: e.target.value })}
                />
                <select
                  aria-label="Attribute type"
                  value={a.type}
                  onChange={(e) =>
                    attr(k, {
                      type: e.target.value as Attribute["type"],
                      value: "",
                    })
                  }
                >
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <input
                  aria-label="Attribute value"
                  type={
                    a.type === "Date"
                      ? "date"
                      : a.type === "Number"
                        ? "number"
                        : "text"
                  }
                  step="any"
                  placeholder={a.type === "Boolean" ? "Yes or no" : "Value"}
                  value={a.value}
                  onChange={(e) => attr(k, { value: e.target.value })}
                />
                <button
                  title="Remove attribute"
                  type="button"
                  onClick={() =>
                    patch(index!, {
                      attributes: attrs.filter((_, j) => j !== k),
                    })
                  }
                >
                  <X />
                </button>
              </div>
            ))}
          </>
        ) : (
          <>
            <small>
              Reuse a participant ID for multiple interviews. Separate groups
              with commas.
            </small>
            <table>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Participant ID</th>
                  <th>Groups</th>
                  <th>Folder</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d, j) => (
                  <tr key={j}>
                    <td>
                      <button type="button" onClick={() => choose(j)}>
                        {d.name}
                      </button>
                    </td>
                    {(["participant", "group", "folder"] as const).map(
                      (field) => (
                        <td key={field}>
                          <input
                            aria-label={field + " for " + d.name}
                            value={d[field] || ""}
                            onChange={(e) =>
                              patch(j, { [field]: e.target.value })
                            }
                          />
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {error && <div className="issue">{error}</div>}
        <div className="row">
          {doc && !remove && (
            <button type="button" onClick={() => ask(true)}>
              <Trash2 />
              Remove document
            </button>
          )}
          <div className="space" />
          <button type="button" onClick={() => (remove ? ask(false) : close())}>
            Cancel
          </button>
          <button disabled={saving} className="primary">
            {remove ? "Remove" : "Save"}
          </button>
        </div>
      </form>
    </SheetDialog>
  );
}
function FolderEditor({
  p,
  save,
  close,
  path,
}: {
  p: Project;
  save: Save;
  close: () => void;
  path: string;
}) {
  const [name, rename] = useState(path);
  const [error, fail] = useState("");
  const [parent, choose] = useState("");
  const next = normalize([parent, name].join("/"));
  async function submit(remove = false) {
    try {
      if (!remove && !next) throw Error("Enter a folder name.");
      if (!path && folders(p).includes(next))
        throw Error("This folder already exists.");
      await save(
        remove
          ? { ...p, folders: folders(p).filter((f) => f !== path) }
          : path
            ? moveFolder(p, path, next)
            : { ...p, folders: [...folders(p), next] },
      );
      close();
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <SheetDialog close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2>{path ? "Edit folder" : "New folder"}</h2>
        {!path && (
          <label>
            Parent folder
            <select value={parent} onChange={(e) => choose(e.target.value)}>
              <option value="">Top level</option>
              {folders(p).map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          {path ? "Folder path" : "Folder name"}
          <input
            autoFocus
            placeholder="Interviews / Week 1"
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <small>Use / to separate nested folders.</small>
        {error && <div className="issue">{error}</div>}
        <div className="row">
          {path &&
            !folders(p).some((f) => f.startsWith(path + "/")) &&
            !p.docs.some((d) => d.folder === path) && (
              <button type="button" onClick={() => submit(true)}>
                Delete empty folder
              </button>
            )}
          <div className="space" />
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary">Save</button>
        </div>
      </form>
    </SheetDialog>
  );
}
export function Library({
  p,
  active,
  open,
  save,
  upload,
}: {
  p: Project;
  active: number;
  open: (i: number) => void;
  save: Save;
  upload: ReactNode;
}) {
  const [panel, show] = useState<number | "all">();
  const [folder, create] = useState<string>();
  const [fold, collapse] = useState<string[]>([]);
  const [query, search] = useState("");
  const [starred, star] = useState(false);
  const [advanced, toggle] = useState(false);
  const [group, filter] = useState("");
  const [field, select] = useState("");
  const [op, compare] = useState("contains");
  const [value, enter] = useState("");
  const [drag, move] = useState<number>();
  const [error, fail] = useState("");
  const all = folders(p);
  const attrs = new Set(
    p.docs.flatMap((d) => d.attributes?.map((a) => a.name) ?? []),
  );
  const visible = p.docs
    .map((d, j) => ({ d, j }))
    .filter(
      ({ d }) =>
        (!starred || d.favourite) &&
        (!group || groups(d).includes(group)) &&
        (!field || matches(d, field, op, value)) &&
        [d.name, d.participant, d.group, d.folder]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    );
  const filtering = !!(query || group || field || starred);
  function patch(j: number, data: Partial<Doc>) {
    void save({
      ...p,
      docs: p.docs.map((x, k) => (k === j ? { ...x, ...data } : x)),
    }).catch((e) => fail(String(e)));
  }
  function drop(path: string) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (drag !== undefined) e.preventDefault();
      },
      onDrop: (e: React.DragEvent) => {
        if (drag !== undefined) {
          e.preventDefault();
          patch(drag, { folder: path });
          move(undefined);
          collapse(fold.filter((f) => f !== path));
        }
      },
    };
  }
  function branch(path: string): ReactNode {
    return (
      <>
        {all
          .filter((f) => f.split("/").slice(0, -1).join("/") === path)
          .map((f) => {
            if (
              filtering &&
              !visible.some(
                ({ d }) => d.folder === f || d.folder?.startsWith(f + "/"),
              )
            )
              return null;
            const hidden = fold.includes(f) && !filtering;
            return (
              <div key={f}>
                <div className="doc-entry" {...drop(f)}>
                  <button
                    className="doc-title"
                    title={f}
                    aria-expanded={!hidden}
                    onClick={() =>
                      collapse(
                        hidden ? fold.filter((x) => x !== f) : [...fold, f],
                      )
                    }
                  >
                    {hidden ? <ChevronRight /> : <ChevronDown />}
                    <Folder />
                    <span>{f.split("/").at(-1)}</span>
                  </button>
                  <button title={"Edit folder " + f} onClick={() => create(f)}>
                    <Ellipsis />
                  </button>
                </div>
                {!hidden && <div className="nested-docs">{branch(f)}</div>}
              </div>
            );
          })}
        <WindowedList
          key={JSON.stringify([path, query, starred, group, field, op, value])}
          label="documents"
          items={visible.filter(({ d }) => (d.folder || "") === path)}
        >
          {({ d, j }) => (
            <div
              key={j}
              className={"doc-entry " + (active === j ? "active" : "")}
            >
              <button
                className="doc-title"
                title={d.name}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", d.name);
                  move(j);
                }}
                onDragEnd={() => move(undefined)}
                onClick={() => open(j)}
              >
                <FileText />
                <span>{d.name}</span>
              </button>
              <button
                title={(d.favourite ? "Unfavourite " : "Favourite ") + d.name}
                aria-pressed={!!d.favourite}
                onClick={() => patch(j, { favourite: !d.favourite })}
              >
                <Star fill={d.favourite ? "currentColor" : "none"} />
              </button>
              <button
                title={"Manage document " + d.name}
                onClick={() => show(j)}
              >
                <Ellipsis />
              </button>
            </div>
          )}
        </WindowedList>
      </>
    );
  }
  return (
    <>
      <h3 {...drop("")}>
        {drag !== undefined ? "Top level" : "Documents"}{" "}
        <small>
          {filtering ? visible.length + "/" : ""}
          {p.docs.length}
        </small>
        <div className="space" />
        <button title="New folder" onClick={() => create("")}>
          <FolderPlus />
        </button>
        <button
          title="Manage documents"
          disabled={!p.docs.length}
          onClick={() => show("all")}
        >
          <Users />
        </button>
      </h3>
      {!!p.docs.length && (
        <div className="doc-search">
          <input
            type="search"
            aria-label="Find documents"
            placeholder="Find documents"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button
            title="Favourites"
            aria-pressed={starred}
            onClick={() => star(!starred)}
          >
            <Star fill={starred ? "currentColor" : "none"} />
          </button>
          <button
            title="Filter documents"
            aria-pressed={advanced || !!group || !!field}
            onClick={() => toggle(!advanced)}
          >
            <SlidersHorizontal />
          </button>
        </div>
      )}
      {advanced && (
        <div className="doc-filters">
          <select
            aria-label="Filter group"
            value={group}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All groups</option>
            {[...new Set(p.docs.flatMap(groups))].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <select
            aria-label="Filter attribute"
            value={field}
            onChange={(e) => {
              select(e.target.value);
              enter("");
              compare("=");
            }}
          >
            <option value="">All attributes</option>
            {[...attrs].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          {field && (
            <>
              <select
                aria-label="Operator"
                value={op}
                onChange={(e) => compare(e.target.value)}
              >
                {["=", "contains", "≥", "≤"].map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
              <input
                aria-label="Filter value"
                list="suggest"
                placeholder="Value"
                value={value}
                onChange={(e) => enter(e.target.value)}
              />
              <datalist id="suggest">
                {[
                  ...new Set(
                    p.docs.flatMap(
                      (d) =>
                        d.attributes
                          ?.filter((a) => a.name === field)
                          .map((a) => a.value) ?? [],
                    ),
                  ),
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </datalist>
            </>
          )}
        </div>
      )}
      {filtering && (
        <button
          onClick={() => {
            search("");
            star(false);
            select("");
            filter("");
          }}
        >
          Clear filters
        </button>
      )}
      {error && <small>{error}</small>}
      {branch("")}
      {upload}
      {panel !== undefined && (
        <Documents
          p={p}
          selected={panel === "all" ? undefined : panel}
          active={active}
          close={() => show(undefined)}
          save={save}
        />
      )}
      {folder !== undefined && (
        <FolderEditor
          p={p}
          path={folder}
          close={() => create(undefined)}
          save={save}
        />
      )}
    </>
  );
}
