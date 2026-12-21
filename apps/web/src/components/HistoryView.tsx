import React, { useEffect, useState } from "react";
import type { AnalysisSummary } from "@vajra/contracts";
import type { VajraTransport } from "../api/transport.js";
import { formatDate, getJobStatusBadge } from "../utils/formatters.js";
import { Button, EmptyState, ErrorBanner, LoadingState } from "./Common.js";

export interface HistoryViewProps {
  transport: VajraTransport;
  onOpenAnalysis: (id: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  transport,
  onOpenAnalysis,
}) => {
  const [items, setItems] = useState<AnalysisSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [next, setNext] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  async function loadOlder() {
    if (!next || more) return;
    setMore(true);
    setMoreError(false);
    try {
      const page = await transport.listAnalyses({ cursor: next });
      setItems((prev) => [...prev, ...page.items]);
      setNext(page.nextCursor);
    } catch {
      setMoreError(true);
    } finally {
      setMore(false);
    }
  }
  const fetchHistory = async () => {
    setMoreError(false);
    setNext(null);
    setIsLoading(true);
    setError(null);
    try {
      const res = await transport.listAnalyses();
      setItems(res.items);
      setNext(res.nextCursor);
    } catch (err: any) {
      setError(err.message || "Failed to load analysis history.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [transport]);

  return (
    <section className="card history-card" aria-labelledby="history-heading">
      <div className="card-header">
        <div>
          <h2 id="history-heading" className="card-title">
            Analysis History
          </h2>
          <p className="card-subtitle">
            Open a saved report or check a scan in progress.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={fetchHistory}
          disabled={isLoading || more}
        >
          Refresh
        </Button>
      </div>

      {isLoading ? (
        <LoadingState message="Loading analysis history…" />
      ) : error ? (
        <ErrorBanner
          title="History Unavailable"
          message={error}
          retryable={true}
          onRetry={fetchHistory}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon="🕒"
          title="No Past Analyses Found"
          description="Submit an analysis from the Review tab to begin inspecting npm releases."
        />
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Status</th>
                <th scope="col">Package / Identifier</th>
                <th scope="col">Version</th>
                <th scope="col">Findings</th>
                <th scope="col">Analyzed At</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const statusMeta = getJobStatusBadge(item.status);
                return (
                  <tr key={item.id}>
                    <td data-label="Status">
                      <span
                        className={`status-badge-pill ${statusMeta.className}`}
                      >
                        {statusMeta.symbol} {statusMeta.label}
                      </span>
                    </td>
                    <td data-label="Package">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        <strong>{item.name ?? "unnamed"}</strong>
                        {item.id.startsWith("fixture_") && (
                          <span className="status-badge-pill status-skipped">
                            FIXTURE
                          </span>
                        )}
                      </div>
                      <div className="cell-id font-mono text-muted">
                        {item.id}
                      </div>
                    </td>
                    <td data-label="Version">
                      <code className="font-mono">{item.version ?? "—"}</code>
                    </td>
                    <td data-label="Findings">
                      <span className="findings-count-tag">
                        {item.findingCount}{" "}
                        {item.findingCount === 1 ? "finding" : "findings"}
                      </span>
                    </td>
                    <td data-label="Reviewed">{formatDate(item.createdAt)}</td>
                    <td data-label="">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => onOpenAnalysis(item.id)}
                        title="Load and inspect report"
                      >
                        {item.status === "running" || item.status === "queued"
                          ? "View progress"
                          : "Open review"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {moreError && (
        <p role="alert">Could not load older reports. Try again.</p>
      )}
      {next && (
        <button
          className="btn btn-secondary"
          disabled={more}
          onClick={loadOlder}
        >
          {more ? "Loading…" : "Load older reports"}
        </button>
      )}
    </section>
  );
};
