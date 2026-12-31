import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LockKeyhole } from "lucide-react";
import { SheetDialog } from "./Library";

type Purpose = "new" | "copy" | "unlock" | "restore";
type Answer = string | null;
type Request = {
  purpose: Purpose;
  error?: string;
  resolve: (value: Answer) => void;
};
export function usePassphrase() {
  const [request, set] = useState<Request>();
  function ask(purpose: Purpose, error?: string) {
    return new Promise<Answer>((resolve) => set({ purpose, error, resolve }));
  }
  const dialog =
    request &&
    createPortal(
      <Passphrase
        request={request}
        finish={(value) => {
          set(undefined);
          request.resolve(value);
        }}
      />,
      document.body,
    );
  return { ask, dialog };
}
function Passphrase({
  request,
  finish,
}: {
  request: Request;
  finish: (value: Answer) => void;
}) {
  const { purpose } = request;
  const creating = purpose === "new" || purpose === "copy";
  const [error, warn] = useState(request.error);
  const first = useRef<HTMLInputElement>(null),
    second = useRef<HTMLInputElement>(null);
  return (
    <SheetDialog close={() => finish(null)}>
      <form
        className="exchange passphrase"
        onSubmit={(e) => {
          e.preventDefault();
          const value = first.current!.value;
          if (!value) return warn("Enter your passphrase.");
          if (creating) {
            if (value !== value.trim())
              return warn("Remove leading and trailing spaces.");
            if (Array.from(value.normalize()).length < 15)
              return warn("Use at least 15 characters.");
            if (value.normalize() !== second.current!.value.normalize())
              return warn("The passphrases differ. Try again.");
          }
          e.currentTarget.reset();
          finish(value);
        }}
      >
        <h2>
          <LockKeyhole />{" "}
          {creating
            ? purpose === "new"
              ? "Protect your project"
              : "Save an encrypted copy"
            : purpose === "restore"
              ? "Restore encrypted backup"
              : "Unlock project"}
        </h2>
        {creating ? (
          <>
            <div>
              Use five random words or a unique password from a password manager
              (at least 15 characters). Store it safely.{" "}
              <b>There is no password reset.</b>
            </div>
            <small>
              Ote encrypts project contents and new backups. File names, exports
              and previous files stay as they are. Choose a new file name.
            </small>
          </>
        ) : (
          <div>
            {purpose === "restore"
              ? "Use the backup’s passphrase. You’ll save a new encrypted file."
              : "Enter the passphrase for this project."}
          </div>
        )}
        <label>
          Passphrase
          <input
            ref={first}
            onChange={(e) => {
              const v = e.currentTarget.value;
              warn(
                !creating && v !== v.trim()
                  ? "Includes leading or trailing spaces. Keep them only if they were part of the original."
                  : undefined,
              );
            }}
            type="password"
            autoComplete={creating ? "new-password" : "current-password"}
            required
          />
        </label>
        {creating && (
          <label>
            Confirm passphrase
            <input
              ref={second}
              type="password"
              autoComplete="new-password"
              required
            />
          </label>
        )}
        {error && <div aria-live="polite">{error}</div>}
        <div className="exchange-row">
          {purpose === "new" && (
            <button type="button" onClick={() => finish("")}>
              Use unencrypted file
            </button>
          )}
          <div className="space" />
          <button type="button" onClick={() => finish(null)}>
            Cancel
          </button>
          <button type="submit" className="primary">
            {creating ? "Encrypt & save" : "Unlock"}
          </button>
        </div>
      </form>
    </SheetDialog>
  );
}
