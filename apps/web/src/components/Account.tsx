import { useState } from "react";
export function Account({ provider }: { provider: string }) {
  const label = provider === "github" ? "GitHub" : "Google";
  const [open, setOpen] = useState(false),
    [entry, setEntry] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function finish(erase: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        erase ? "/api/account" : "/api/account/sign-out-all",
        erase
          ? {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ confirmation: "DELETE " + provider }),
            }
          : { method: "POST" },
      );
      if (response.status === 204) {
        location.replace(erase ? "/?deleted=1" : "/");
        return;
      }
      if (response.status === 401) {
        location.replace("/?signin=expired");
        return;
      }
      setError(
        response.status === 409
          ? "Wait for active scans and uploads to finish, then retry."
          : "Could not confirm the change. Refresh and try again.",
      );
    } catch {
      setError("Connection lost. Check your workspace before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card account-panel">
      <small className="eyebrow">Account settings</small>
      <h2>{label} workspace</h2>
      <p>
        Google and GitHub have separate histories, even with the same email.
        Sign in with {label} to return to these reports.
      </p>
      <h3>Active sessions</h3>
      <p>
        End all VAJRA sessions for this workspace, including this browser. Saved
        reports stay available.
      </p>
      <button
        className="btn btn-secondary"
        disabled={busy}
        onClick={() => finish(false)}
      >
        Sign out everywhere
      </button>
      <hr />
      <h3>Delete this VAJRA account</h3>
      <p>
        This permanently removes your {label} workspace, including reports, file
        differences, uploaded archives and watchlist. Export reports from
        History first. Your {label} account, other workspaces and local CLI
        files are unaffected.
      </p>
      {!open ? (
        <button
          className="btn danger-btn"
          disabled={busy}
          onClick={() => setOpen(true)}
        >
          Review deletion
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (entry === "DELETE" && !busy) void finish(true);
          }}
        >
          <label>
            Type <strong>DELETE</strong> to confirm. This cannot be undone.
            <input
              className="text-input"
              autoComplete="off"
              value={entry}
              disabled={busy}
              onChange={(e) => setEntry(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => {
              setEntry("");
              setOpen(false);
              setError("");
            }}
          >
            Cancel
          </button>{" "}
          <button
            className="btn danger-btn"
            disabled={busy || entry !== "DELETE"}
          >
            Permanently delete workspace
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
