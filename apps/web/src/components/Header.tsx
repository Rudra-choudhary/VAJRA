import React from "react";
export type NavTab = "review" | "history" | "watchlist" | "account";

export interface HeaderProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  provider: string;
  serverOnline: boolean | null;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  provider,
  serverOnline,
}) => {
  return (
    <header className="app-header">
      <div className="header-top">
        <div className="brand">
          <div className="brand-logo" aria-hidden="true">
            <svg width="30" height="34" viewBox="0 0 32 36">
              <path d="M16 1 30 6v11q0 10-14 18Q2 27 2 17V6z" fill="#11665b" />
              <path d="M19 5 8 20h7l-2 10 11-15h-7z" fill="#dbff94" />
            </svg>
          </div>
          <div className="brand-titles">
            <h1 className="brand-name">VAJRA</h1>
            <span className="brand-tagline">Package integrity</span>
          </div>
        </div>

        <div className="header-controls">
          <span className="transport-status">
            <span
              className={
                serverOnline
                  ? "status-dot dot-online"
                  : "status-dot dot-offline"
              }
            />
            {serverOnline === null
              ? "Checking API"
              : serverOnline
                ? "Connected"
                : "Offline"}
          </span>
          {provider === "local" ? (
            <span>Local workspace</span>
          ) : (
            <button
              className="btn btn-outline btn-sm"
              onClick={async () => {
                try {
                  const res = await fetch("/api/logout", { method: "POST" });
                  if (res.ok || res.status === 401) {
                    location.replace("/");
                    return;
                  }
                } catch {}
                alert("Sign-out failed. Check your connection and retry.");
              }}
            >
              Sign out · {provider === "github" ? "GitHub" : "Google"}
            </button>
          )}
        </div>
      </div>
      <nav className="header-nav" aria-label="Main Navigation">
        <div className="nav-tabs" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === "review"}
            className={`nav-tab ${activeTab === "review" ? "active" : ""}`}
            onClick={() => onTabChange("review")}
            id="tab-review"
          >
            <span>Review</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "history"}
            className={`nav-tab ${activeTab === "history" ? "active" : ""}`}
            onClick={() => onTabChange("history")}
            id="tab-history"
          >
            <span>History</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "watchlist"}
            className={`nav-tab ${activeTab === "watchlist" ? "active" : ""}`}
            onClick={() => onTabChange("watchlist")}
            id="tab-watchlist"
          >
            <span>Watchlist</span>
          </button>
          {provider !== "local" && (
            <button
              role="tab"
              id="tab-account"
              aria-selected={activeTab === "account"}
              className={activeTab === "account" ? "nav-tab active" : "nav-tab"}
              onClick={() => onTabChange("account")}
            >
              Account
            </button>
          )}
        </div>
      </nav>
    </header>
  );
};
