import React, { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AnalysisJob,
  AnalysisRequest,
  EvidenceRef,
  FileDetail,
} from "@vajra/contracts";
import { HttpVajraClient } from "./api/client.js";
import { Header, type NavTab } from "./components/Header.js";
import { Account } from "./components/Account.js";
import { AnalysisInput } from "./components/AnalysisInput.js";
import { ProgressView } from "./components/ProgressView.js";
import { ReportOverview } from "./components/ReportOverview.js";
import {
  SearchableFileList,
  type FileStatusFilter,
} from "./components/SearchableFileList.js";
import { DiffViewer } from "./components/DiffViewer.js";
import { EvidenceReview } from "./components/EvidenceReview.js";
import { ExportActions } from "./components/ExportActions.js";
import { HistoryView } from "./components/HistoryView.js";
import { WatchlistView } from "./components/WatchlistView.js";
import { Button, LoadingState } from "./components/Common.js";

export function Dashboard({ provider }: { provider: string }) {
  const [activeTab, setActiveTab] = useState<NavTab>("review");
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);

  // Active transports
  const httpClient = useMemo(() => new HttpVajraClient(), []);
  const activeTransport = httpClient;

  // Analysis State
  const [currentJob, setCurrentJob] = useState<AnalysisJob | null>(null);
  const [isLoadingJob, setIsLoadingJob] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);

  // File Review & Diff State
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [fileDetail, setFileDetail] = useState<FileDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [highlightRange, setHighlightRange] = useState<
    | { side: "package" | "source"; startLine?: number; endLine?: number }
    | undefined
  >(undefined);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FileStatusFilter>("all");
  const [findingsOnly, setFindingsOnly] = useState(false);

  // Check live API health periodically
  useEffect(() => {
    let isMounted = true;
    const checkServerHealth = async () => {
      try {
        await httpClient.checkHealth();
        if (isMounted) setServerOnline(true);
      } catch {
        if (isMounted) setServerOnline(false);
      }
    };

    checkServerHealth();
    const interval = setInterval(checkServerHealth, 10000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [httpClient]);

  // Load File Detail whenever selectedFileId changes
  useEffect(() => {
    let isCancelled = false;
    if (!currentJob || !selectedFileId) {
      setFileDetail(null);
      return;
    }

    const loadDetail = async () => {
      setIsLoadingDetail(true);
      setDetailError(null);
      try {
        const detail = await activeTransport.getFileDetail(
          currentJob.id,
          selectedFileId,
        );
        if (!isCancelled) {
          setFileDetail(detail);
        }
      } catch (err: any) {
        if (!isCancelled) {
          setDetailError(err.message || "Failed to load file diff.");
        }
      } finally {
        if (!isCancelled) {
          setIsLoadingDetail(false);
        }
      }
    };

    loadDetail();
    return () => {
      isCancelled = true;
    };
  }, [currentJob?.id, selectedFileId, activeTransport]);

  // Wait for each response before scheduling another poll.
  useEffect(() => {
    if (
      !currentJob ||
      (currentJob.status !== "queued" && currentJob.status !== "running")
    ) {
      return;
    }

    let isCancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let delay = 1000;
      try {
        const updated = await httpClient.getAnalysis(currentJob.id);
        if (!isCancelled) {
          setJobError(null);
          setCurrentJob(updated);
          if (updated.status === "completed" || updated.status === "partial") {
            const firstFile = updated.report?.files[0];
            if (firstFile) setSelectedFileId(firstFile.id);
          }
        }
      } catch (err: any) {
        if (!isCancelled) {
          if (err.status === 404) {
            setJobError("This review is no longer available.");
            setCurrentJob(null);
            return;
          }
          delay = err.status === 429 ? 15000 : 4000;
          setJobError("Live updates interrupted. Retrying automatically…");
        }
      }
      if (!isCancelled) timer = setTimeout(poll, delay);
    };
    timer = setTimeout(poll, 350);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [currentJob?.id, currentJob?.status, httpClient]);

  // Handle Analysis Submission
  const handleSubmitAnalysis = async (request: AnalysisRequest) => {
    setIsSubmitting(true);
    setJobError(null);
    try {
      const submission = await activeTransport.submitAnalysis(request);
      // In live mode, set queued state and begin polling
      setCurrentJob({
        id: submission.id,
        status: "queued",
        stage: "queued",
      });
      setActiveTab("review");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Analysis by ID (from History or Watchlist)
  const handleOpenAnalysis = useCallback(
    async (id: string) => {
      setIsLoadingJob(true);
      setJobError(null);
      setActiveTab("review");
      try {
        const job = await activeTransport.getAnalysis(id);
        setCurrentJob(job);
        const firstFile = job.report?.files[0];
        if (firstFile) setSelectedFileId(firstFile.id);
      } catch (err: any) {
        setJobError(err.message || `Failed to load analysis ${id}`);
      } finally {
        setIsLoadingJob(false);
      }
    },
    [activeTransport],
  );

  const handleSelectEvidence = (ev: EvidenceRef) => {
    setSelectedFileId(ev.fileId);
    setHighlightRange({
      side: ev.side,
      startLine: ev.startLine,
      endLine: ev.endLine,
    });
  };

  const handleRetryJob = async () => {
    if (currentJob?.report?.request) {
      await handleSubmitAnalysis(currentJob.report.request);
    } else {
      setCurrentJob(null);
    }
  };

  const handleResetAnalysis = () => {
    setJobError(null);
    setSearchQuery("");
    setStatusFilter("all");
    setFindingsOnly(false);
    setHighlightRange(undefined);
    setCurrentJob(null);
    setSelectedFileId(null);
    setFileDetail(null);
  };

  const selectedFileSummary = useMemo(() => {
    if (!currentJob?.report || !selectedFileId) return null;
    return currentJob.report.files.find((f) => f.id === selectedFileId) ?? null;
  }, [currentJob?.report, selectedFileId]);

  return (
    <div className="vajra-app">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        provider={provider}
        serverOnline={serverOnline}
      />

      <main id="main-content" className="app-main-container">
        {activeTab === "account" && provider !== "local" && (
          <Account provider={provider} />
        )}
        {activeTab === "review" && (
          <div className="tab-pane review-tab-pane">
            {/* If no job is loaded, show the input form */}
            {!currentJob && (
              <AnalysisInput
                transport={activeTransport}
                onSubmit={handleSubmitAnalysis}
                isSubmitting={isSubmitting}
              />
            )}

            {/* If job is running or failed without a report, show ProgressView */}
            {currentJob &&
              (currentJob.status === "queued" ||
                currentJob.status === "running" ||
                (currentJob.status === "failed" && !currentJob.report)) && (
                <ProgressView
                  job={currentJob}
                  onRetry={handleRetryJob}
                  onReset={handleResetAnalysis}
                />
              )}

            {/* If job has a terminal report (completed or partial), show full review UI */}
            {currentJob?.report && (
              <div className="report-workspace">
                <div className="workspace-top-bar">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleResetAnalysis}
                  >
                    ← New Analysis
                  </Button>
                  <ExportActions
                    report={currentJob.report}
                    transport={activeTransport}
                  />
                </div>

                <ReportOverview report={currentJob.report} isMock={false} />

                {/* Split Review Workspace: Left = Searchable File List, Right = Diff & Evidence */}
                <div className="review-split-layout">
                  <aside
                    className="split-aside-panel"
                    aria-label="File Navigation"
                  >
                    <SearchableFileList
                      files={currentJob.report.files}
                      findings={currentJob.report.findings}
                      selectedFileId={selectedFileId}
                      onSelectFile={(id) => {
                        setSelectedFileId(id);
                        setHighlightRange(undefined);
                      }}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      statusFilter={statusFilter}
                      onStatusFilterChange={setStatusFilter}
                      findingsOnly={findingsOnly}
                      onFindingsOnlyChange={setFindingsOnly}
                      isMock={false}
                    />
                  </aside>

                  <section
                    className="split-main-panel"
                    aria-label="Diff and Evidence Workspace"
                  >
                    <DiffViewer
                      fileSummary={selectedFileSummary}
                      detail={fileDetail}
                      isLoading={isLoadingDetail}
                      error={detailError}
                      highlightRange={highlightRange}
                      isMock={false}
                    />

                    <EvidenceReview
                      findings={currentJob.report.findings}
                      files={currentJob.report.files}
                      selectedFileId={selectedFileId}
                      onSelectEvidence={handleSelectEvidence}
                      onSelectFile={(id) => {
                        setSelectedFileId(id);
                        setHighlightRange(undefined);
                      }}
                    />
                  </section>
                </div>
              </div>
            )}

            {isLoadingJob && (
              <LoadingState message="Loading analysis report…" />
            )}
            {jobError && (
              <div className="banner banner-error mt-4" role="alert">
                {jobError}
              </div>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <div className="tab-pane history-tab-pane">
            <HistoryView
              transport={activeTransport}
              onOpenAnalysis={handleOpenAnalysis}
            />
          </div>
        )}

        {activeTab === "watchlist" && (
          <div className="tab-pane watchlist-tab-pane">
            <WatchlistView
              transport={activeTransport}
              onOpenAnalysis={handleOpenAnalysis}
              onAnalyzePackage={async (id) => {
                const receipt = await httpClient.analyzeWatch(id);
                handleResetAnalysis();
                setCurrentJob({ ...receipt, stage: "queued" });
                setActiveTab("review");
              }}
            />
          </div>
        )}
      </main>
      <footer className="license-footer">
        <span>VAJRA · Earlier MIT code retains its original permissions.</span>
        <nav aria-label="Software licenses">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/LICENSE-MIT.txt">MIT notice</a>
          <a href="/LICENSE.txt">Terms for new work</a>
          {import.meta.env.PROD && (
            <a href="/third-party-notices.txt">Third-party notices</a>
          )}
        </nav>
      </footer>
    </div>
  );
}
