import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { LockKeyhole } from "lucide-react";

const events = ["keydown", "pointerdown", "pointermove", "wheel", "input"];
export function trackComparisonActivity() {
  const channel = new BroadcastChannel("ote-activity");
  let last = 0;
  for (const name of events)
    window.addEventListener(
      name,
      (event) => {
        if (!event.isTrusted) return;
        if (Date.now() - last > 1000) {
          last = Date.now();
          channel.postMessage("active");
        }
      },
      true,
    );
}
export function useIdleLock(encrypted: boolean, session: number) {
  const [minutes, change] = useState(5);
  const [locked, set] = useState(false);
  useLayoutEffect(() => {
    if (!encrypted || locked || !minutes) return;
    const channel = new BroadcastChannel("ote-activity");
    let last = Date.now();
    const expired = () =>
      Date.now() - last >= minutes * 60000 || Date.now() < last;
    const check = () => {
      if (expired()) set(true);
    };
    function activity(e: Event) {
      if (!e.isTrusted) return;
      if (expired()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        set(true);
      } else last = Date.now();
    }
    channel.onmessage = activity;
    for (const name of events) window.addEventListener(name, activity, true);
    window.addEventListener("focus", check, true);
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 1000);
    return () => {
      clearInterval(timer);
      channel.close();
      for (const name of events)
        window.removeEventListener(name, activity, true);
      window.removeEventListener("focus", check, true);
      document.removeEventListener("visibilitychange", check);
    };
  }, [encrypted, session, locked, minutes]);
  return {
    lockNow: () => set(true),
    locked,
    menu: encrypted && (
      <>
        <button onClick={() => set(true)}>
          <LockKeyhole /> Lock now
        </button>
        <label className="idle-setting">
          Auto-lock
          <select
            value={minutes}
            onChange={(e) => change(Number(e.target.value))}
          >
            {[1, 5, 15, 30].map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
            <option value={0}>Off</option>
          </select>
        </label>
      </>
    ),
    screen:
      locked &&
      createPortal(<Screen resume={() => set(false)} />, document.body),
  };
}

function Screen({ resume }: { resume: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, wait] = useState(true),
    [error, fail] = useState(""),
    [ready, set] = useState(false);
  async function secure() {
    wait(true);
    fail("");
    try {
      await invoke("lock_project");
      set(true);
    } catch (e) {
      fail("Could not finish locking. " + String(e));
    } finally {
      wait(false);
    }
  }
  useLayoutEffect(() => {
    const el = dialog.current!;
    document.body.classList.add("project-locked");
    el.showModal();
    void secure();
    return () => {
      el.close();
      document.body.classList.remove("project-locked");
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="library lock-screen"
      onCancel={(e) => e.preventDefault()}
    >
      <form
        className="exchange passphrase"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          if (!ready) return secure();
          const field = e.currentTarget.elements.namedItem(
            "password",
          ) as HTMLInputElement;
          const password = field.value;
          field.value = "";
          wait(true);
          fail("");
          try {
            await invoke("resume_project", { password });
            resume();
          } catch (e) {
            fail(String(e));
            wait(false);
          }
        }}
      >
        <h2>
          <LockKeyhole /> Project locked
        </h2>
        <small>
          Unsaved drafts are kept in this window. Enter your project passphrase
          to continue.
        </small>
        {ready && (
          <label>
            Passphrase
            <input
              name="password"
              autoFocus
              required
              type="password"
              autoComplete="off"
            />
          </label>
        )}
        {error && <small role="status">{error}</small>}
        <button className="primary" disabled={busy}>
          {ready ? "Unlock" : "Retry lock"}
        </button>
      </form>
    </dialog>
  );
}
