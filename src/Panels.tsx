import { useState, useLayoutEffect } from "react";
import { PanelLeft, PanelRight } from "lucide-react";
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
export function usePanels() {
  const [width, resize] = useState(innerWidth);
  const [sizes, set] = useState(() => [
    clamp(innerWidth * 0.19, 170, 285),
    clamp(innerWidth * 0.23, 215, 370),
  ]);
  const [hidden, hide] = useState([false, false]);
  useLayoutEffect(() => {
    const measure = () => resize(innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  // Keep enough space for the editing controls at minimum window width.
  const available = width - 426;
  const left = hidden[0]
    ? 0
    : clamp(sizes[0], 160, available - (hidden[1] ? 0 : 210));
  const right = hidden[1] ? 0 : clamp(sizes[1], 210, available - left);
  const style = {
    gridTemplateColumns: [
      left + "px",
      "4px",
      "minmax(0,1fr)",
      "4px",
      right + "px",
    ].join(" "),
  };
  const buttons = [PanelLeft, PanelRight].map((Icon, k) => {
    const label = (hidden[k] ? "Show " : "Hide ") + (k ? "codes" : "documents");
    return (
      <button
        key={k}
        title={label}
        aria-label={label}
        aria-expanded={!hidden[k]}
        onClick={() => hide(hidden.map((v, j) => (j === k ? !v : v)))}
      >
        <Icon />
      </button>
    );
  });
  function divider(k: number) {
    const min = k ? 210 : 160,
      max = available - (k ? left : right),
      current = k ? right : left;
    const move = (n: number) =>
      set(
        k
          ? [left || sizes[0], clamp(n, min, max)]
          : [clamp(n, min, max), right || sizes[1]],
      );
    if (hidden[k]) return <div />;
    return (
      <div
        role="separator"
        aria-label={k ? "Resize codes" : "Resize documents"}
        aria-orientation="vertical"
        aria-valuenow={Math.round(current)}
        aria-valuemin={min}
        aria-valuemax={Math.floor(max)}
        className="divider"
        tabIndex={0}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            move(k ? innerWidth - e.clientX : e.clientX);
        }}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
            move(current + (e.key === "ArrowRight" ? 16 : -16) * (k ? -1 : 1));
          }
        }}
      />
    );
  }
  return {
    buttons,
    style,
    divider,
    hidden,
    compact: width - left - right < 575,
  };
}
