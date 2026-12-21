import React from "react";
import type { AnalysisJob, Stage } from "@vajra/contracts";
import { getStageLabel } from "../utils/formatters.js";
import { Button, ErrorBanner } from "./Common.js";

const STAGES: { id: Stage; name: string; description: string }[] = [
  { id: "queued", name: "1. Queued", description: "Waiting for a scan slot" },
  {
    id: "retrieving",
    name: "2. Retrieving",
    description: "Reading the published files",
  },
  {
    id: "resolving",
    name: "3. Resolving",
    description: "Matching the source revision",
  },
  {
    id: "comparing",
    name: "4. Comparing",
    description: "Checking file contents and differences",
  },
  {
    id: "assessing",
    name: "5. Assessing",
    description: "Checking changes for risk signals",
  },
  {
    id: "done",
    name: "6. Report",
    description: "Preparing the report",
  },
];

export interface ProgressViewProps {
  job: AnalysisJob;
  onRetry?: () => void;
  onReset?: () => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  job,
  onRetry,
  onReset,
}) => {
  const currentStageIndex = STAGES.findIndex((s) => s.id === job.stage);
  const isFailed = job.status === "failed";
  const [seconds, setSeconds] = React.useState(0);
  React.useEffect(() => {
    setSeconds(0);
    if (isFailed) return;
    const start = Date.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [job.id, isFailed]);

  return (
    <section className="card progress-card" aria-labelledby="progress-heading">
      <div className="card-header">
        <div>
          <h2 id="progress-heading" className="card-title">
            {isFailed ? "Review stopped" : "Checking package integrity"}
          </h2>
          <p className="card-subtitle">
            Review <code className="font-mono">{job.id.slice(0, 8)}</code> ·{" "}
            <strong className={`status-text-${job.status}`}>
              {job.status.toUpperCase()}
            </strong>
          </p>
        </div>

        {onReset && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            New Analysis
          </Button>
        )}
      </div>

      {!isFailed && (
        <div className="scan-meter">
          <div>
            <strong>
              Step {currentStageIndex + 1} of {STAGES.length} ·{" "}
              {getStageLabel(job.stage)}
            </strong>
            <span>{seconds}s in this view</span>
          </div>
          <progress
            aria-label="Current scan step"
            value={currentStageIndex + 1}
            max={STAGES.length}
          />
          <p>You can leave this view and reopen the scan in History.</p>
        </div>
      )}
      <div
        className="pipeline-container"
        role="region"
        aria-label="Pipeline Stages"
      >
        <div className="pipeline-stages">
          {STAGES.map((s, idx) => {
            let stepState: "completed" | "current" | "pending" | "failed" =
              "pending";
            if (isFailed && idx === currentStageIndex) {
              stepState = "failed";
            } else if (
              idx < currentStageIndex ||
              (job.stage === "done" && idx <= currentStageIndex)
            ) {
              stepState = "completed";
            } else if (idx === currentStageIndex) {
              stepState = "current";
            }

            return (
              <div
                key={s.id}
                className={`pipeline-step step-${stepState}`}
                aria-current={stepState === "current" ? "step" : undefined}
              >
                <div className="step-indicator" aria-hidden="true">
                  {stepState === "completed" && "✓"}
                  {stepState === "current" && <span className="step-pulse" />}
                  {stepState === "failed" && "✕"}
                  {stepState === "pending" && idx + 1}
                </div>
                <div className="step-content">
                  <h3 className="step-title">{s.name}</h3>
                  <p className="step-desc">{s.description}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="stage-live-announcer" role="status" aria-live="polite">
          {isFailed ? "Stopped at" : "Current step"}{" "}
          <strong>{getStageLabel(job.stage)}</strong>
        </div>
      </div>

      {isFailed && job.error && (
        <div className="mt-4">
          <ErrorBanner
            title="Analysis Failed"
            message={job.error.message}
            code={job.error.code}
            retryable={job.error.retryable}
            onRetry={onRetry}
          />
        </div>
      )}
    </section>
  );
};
