import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// Bound the number of mounted controls, including for variable-height excerpts.
// Paging keeps keyboard navigation predictable and the full result available for export.
export function useWindow(
  count: number,
  label: string,
  scope: string,
  size = 60,
) {
  const [position, move] = useState({ scope, start: 0 });
  const last = Math.max(0, Math.floor((count - 1) / size) * size);
  const start = scope === position.scope ? Math.min(last, position.start) : 0;
  if (scope !== position.scope || start !== position.start)
    move({ scope, start });
  const end = Math.min(count, start + size);
  const controls = count > size && (
    <div className="list-pages">
      <button
        type="button"
        aria-label={"Previous " + label}
        disabled={!start}
        onClick={() => move({ scope, start: start - size })}
      >
        <ChevronLeft />
      </button>
      <small aria-live="polite">
        {start + 1}–{end} of {count}
      </small>
      <button
        type="button"
        aria-label={"Next " + label}
        disabled={end === count}
        onClick={() => move({ scope, start: end })}
      >
        <ChevronRight />
      </button>
    </div>
  );
  return { start, end, controls };
}
export function WindowedList<T>({
  items,
  label,
  children,
}: {
  items: T[];
  label: string;
  children: (item: T, index: number) => ReactNode;
}) {
  const { start, end, controls } = useWindow(items.length, label, label);
  return (
    <>
      {controls}
      {items.slice(start, end).map((item, i) => children(item, i + start))}
    </>
  );
}
