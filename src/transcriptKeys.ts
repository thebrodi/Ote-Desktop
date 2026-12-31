import type { KeyboardEvent } from "react";

// Move a native selection without ever putting the transcript in edit mode.
export function moveCaret(e: KeyboardEvent<HTMLElement>, capture: () => void) {
  const el = e.currentTarget,
    sel = window.getSelection();
  if (!sel || !el.firstChild) return;
  if (e.key === "Enter" && !sel.isCollapsed) {
    e.preventDefault();
    el.parentElement
      ?.querySelector<HTMLButtonElement>(".floating button")
      ?.focus();
    return;
  }
  const all = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a";
  if (
    !all &&
    ![
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End",
    ].includes(e.key)
  )
    return;
  e.preventDefault();
  if (!el.contains(sel.anchorNode) || !el.contains(sel.focusNode))
    sel.collapse(el.firstChild.firstChild, 0);
  const anchor = sel.anchorNode!,
    offset = sel.anchorOffset;
  if (all) sel.selectAllChildren(el);
  else {
    const backward = ["Home", "ArrowLeft", "ArrowUp"].includes(e.key);
    const granularity =
      e.key === "Home" || e.key === "End"
        ? e.ctrlKey || e.metaKey
          ? "documentboundary"
          : "lineboundary"
        : e.key === "ArrowUp" || e.key === "ArrowDown"
          ? "line"
          : e.metaKey
            ? "lineboundary"
            : e.altKey || e.ctrlKey
              ? "word"
              : "character";
    sel.modify(
      e.shiftKey ? "extend" : "move",
      backward ? "backward" : "forward",
      granularity,
    );
    if (!el.contains(sel.focusNode)) {
      const boundary = backward ? 0 : el.childNodes.length;
      if (e.shiftKey) sel.setBaseAndExtent(anchor, offset, el, boundary);
      else sel.collapse(el, boundary);
    }
  }
  capture();
  paintCaret(el, true);
}
export function paintCaret(el: HTMLElement, reveal = false) {
  const marker = el.parentElement?.querySelector<HTMLElement>(".reading-caret");
  const sel = window.getSelection();
  if (!marker) return;
  marker.hidden = true;
  if (
    !sel?.focusNode ||
    !el.contains(sel.focusNode) ||
    document.activeElement !== el
  )
    return;
  const cursor = document.createRange();
  cursor.setStart(sel.focusNode, sel.focusOffset);
  cursor.collapse(true);
  const rect = cursor.getBoundingClientRect(),
    box = el.getBoundingClientRect();
  if (!rect.height) return;
  if (reveal && (rect.bottom > box.bottom || rect.top < box.top))
    el.scrollTop += rect.top - box.top - box.height / 2;
  if (!sel.isCollapsed) return;
  const r = cursor.getBoundingClientRect();
  if (r.top < box.top || r.bottom > box.bottom) return;
  marker.hidden = false;
  Object.assign(marker.style, {
    top: r.top - box.top + "px",
    left: r.left - box.left + "px",
    height: r.height + "px",
  });
}
