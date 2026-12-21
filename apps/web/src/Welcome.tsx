import { useEffect, useState } from "react";
import { Dashboard } from "./App.js";
import "./welcome.css";
const repo = "https://github.com/Rudra-choudhary/VAJRA";
const install =
  "npm install -g --ignore-scripts https://raw.githubusercontent.com/Rudra-choudhary/VAJRA/distribution/v0.1.0/vajra-guard-0.1.0.tgz";
function Brand() {
  return (
    <a className="wordmark" href="/">
      <svg viewBox="0 0 32 36" width="32" height="36" aria-hidden="true">
        <path d="M16 1 30 6v11q0 10-14 18Q2 27 2 17V6z" fill="#11665b" />
        <path d="M19 5 8 20h7l-2 10 11-15h-7z" fill="#dbff94" />
      </svg>
      VAJRA
    </a>
  );
}
function Links() {
  return (
    <footer className="welcome-links">
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/LICENSE.txt">Source license</a>
      <a href="/LICENSE-MIT.txt">MIT notice</a>
      {import.meta.env.PROD && (
        <a href="/third-party-notices.txt">Third-party notices</a>
      )}
    </footer>
  );
}
function Policy({ privacy }: { privacy: boolean }) {
  return (
    <main className="policy">
      <Brand />
      <h1>{privacy ? "Privacy notice" : "Terms of use"}</h1>
      {privacy ? (
        <>
          <h2>Sign-in and storage</h2>
          <p>
            Google or GitHub confirms your identity. We use a provider-specific
            account identifier to separate workspaces. We discard the provider
            access token after looking up that identifier. An essential sign-in
            cookie lasts up to ten minutes. Your session expires after eight
            hours or when you sign out.
          </p>
          <h2>What a review sends</h2>
          <p>
            We process package names, repository references and archives you
            submit. Selecting an archive uploads it immediately. Public lookups
            go to npm and GitHub. Vercel and Render handle requests and may log
            technical information such as IP addresses. Hosted reviews use Core
            checks without an external AI model. Optional on-device explanations
            use only counts and predefined labels in a supported browser. VAJRA
            does not save these explanations.
          </p>
          <h2>Retention and control</h2>
          <p>
            Reports, source excerpts, file differences and watchlists are stored
            in MongoDB. You can export a report or remove a watch. Hosted
            archives are scheduled for removal after one hour. Delete your
            signed-in workspace in Account to remove saved data and sign out
            across devices. Backups may retain earlier copies. Local CLI scans
            use your machine separately.
          </p>
        </>
      ) : (
        <>
          <h2>Review packages responsibly</h2>
          <p>
            Use this service only with material you are authorized to inspect.
            Do not submit credentials, private keys or sensitive personal data.
            You retain your rights to submitted material and permit VAJRA to
            process and store it to provide the service.
          </p>
          <h2>Understand the result</h2>
          <p>
            Checks can miss harmful behavior or flag legitimate changes. Inspect
            the source, coverage and findings before installing. Do not disrupt
            the service or access another user's workspace. Service availability
            and limits can change.
          </p>
          <h2>Software rights</h2>
          <p>
            The software licenses linked below govern code reuse. These service
            terms do not change existing MIT permissions.
          </p>
        </>
      )}
      <h2>Contact</h2>
      <p>
        For support or data removal, contact the{" "}
        <a href="https://github.com/Rudra-choudhary">project maintainer</a> to
        arrange a private request. Never post account details or uploaded code
        in a public issue.
      </p>
      <Links />
    </main>
  );
}
export function App() {
  const [status, setStatus] = useState("checking");
  const [copied, setCopied] = useState("Copy command");
  const path = location.pathname;
  useEffect(() => {
    if (path === "/privacy" || path === "/terms") return;
    let mounted = true;
    fetch("/api/session", {
      cache: "no-store",
      signal: AbortSignal.timeout(90000),
    })
      .then(async (res) => {
        if (res.status === 401) return "guest";
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!["github", "google", "local"].includes(data.provider))
          throw Error();
        return data.provider;
      })
      .then((p) => {
        if (mounted) setStatus(p);
      })
      .catch(() => {
        if (mounted) setStatus("offline");
      });
    const refresh = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pageshow", refresh);
    return () => {
      mounted = false;
      window.removeEventListener("pageshow", refresh);
    };
  }, [path]);
  if (path === "/privacy" || path === "/terms")
    return <Policy privacy={path === "/privacy"} />;
  if (["local", "github", "google"].includes(status))
    return <Dashboard provider={status} />;
  return (
    <div className="welcome">
      <header>
        <Brand />
        <nav>
          <a href="#install">Install CLI</a>
          <a href={repo + "/tree/codex/cli-guard#readme"}>Documentation ↗</a>
        </nav>
      </header>
      <main>
        <section className="intro">
          <div>
            <small>NPM PACKAGE INTEGRITY</small>
            <h1>
              See what changed
              <br />
              before you <em>install.</em>
            </h1>
            <p>
              Compare a published npm package with its source. Review changed
              files, unexpected scripts and missing evidence in one place.
            </p>
            {status === "guest" ? (
              <>
                {location.search === "?deleted=1" && (
                  <p role="status">
                    Workspace deleted. Signing in again creates an empty
                    workspace.
                  </p>
                )}
                {location.search.includes("signin=") && (
                  <p role="alert">
                    Your session expired or sign-in failed. Please try again.
                  </p>
                )}
                <div className="providers">
                  <a href="/api/auth/github">Continue with GitHub</a>
                  <a href="/api/auth/google">Continue with Google</a>
                </div>
                <p className="note">
                  Each provider opens a separate private workspace.{" "}
                  <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a>
                </p>
              </>
            ) : status === "checking" ? (
              <p role="status">Checking your session…</p>
            ) : (
              <p role="alert">
                Workspace unavailable.{" "}
                <button onClick={() => location.reload()}>
                  Retry connection
                </button>
              </p>
            )}
          </div>
          <aside aria-label="Review workflow">
            <small>HOW A REVIEW WORKS</small>
            {[
              [
                "Resolve the release",
                "Verify the archive digest and identify the source revision.",
              ],
              [
                "Compare the files",
                "Inspect added code, changed files and installation hooks.",
              ],
              [
                "Read the evidence",
                "Check flagged lines and see which files could not be inspected.",
              ],
            ].map(([name, text], i) => (
              <article key={name}>
                <b>0{i + 1}</b>
                <div>
                  <h2>{name}</h2>
                  <p>{text}</p>
                </div>
              </article>
            ))}
          </aside>
        </section>
        <section id="install">
          <h2>Prefer the terminal?</h2>
          <p>
            Use Node.js 22+ and npm. Local scans work without signing in or
            downloading a model.
          </p>
          <div>
            <code>{install}</code>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(install);
                  setCopied("Copied");
                } catch {
                  setCopied("Select and copy manually");
                }
              }}
            >
              {copied}
            </button>
          </div>
          <p>
            Try <code>vajra scan is-number@7.0.0 --core</code> or see{" "}
            <a href={repo + "/tree/distribution"}>
              Homebrew and Scoop instructions ↗
            </a>
            .
          </p>
        </section>
      </main>
      <Links />
    </div>
  );
}
