import React from "react";
export type NavTab = "review" | "history" | "watchlist";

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
            ⚡
          </div>
          <div className="brand-titles">
            <h1 className="brand-name">VAJRA</h1>
            <span className="brand-tagline">
              Compare package files with their source
            </span>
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
        </div>
      </nav>
    </header>
  );
};
