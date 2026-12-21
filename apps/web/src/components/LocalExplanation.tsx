import { useEffect, useRef, useState } from "react";
import {
  explanationPrompt,
  readExplanation,
  type AnalysisReport,
} from "@vajra/contracts";

interface OnDeviceModel {
  availability(): Promise<string>;
  create(options: { signal: AbortSignal }): Promise<{
    prompt(input: string, options: { signal: AbortSignal }): Promise<string>;
    destroy(): void;
  }>;
}

export async function explainInBrowser(
  report: AnalysisReport,
  model: OnDeviceModel,
  signal: AbortSignal,
) {
  if ((await model.availability()) !== "available") return null;
  signal.throwIfAborted();
  const session = await model.create({ signal });
  try {
    signal.throwIfAborted();
    return readExplanation(
      await session.prompt(explanationPrompt(report), { signal }),
    );
  } finally {
    session.destroy();
  }
}

export function LocalExplanation({ report }: { report: AnalysisReport }) {
  const [state, setState] = useState<
    "idle" | "working" | "unavailable" | "failed" | "ready"
  >("idle");
  const [text, setText] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  const start = async () => {
    const model = (window as Window & { LanguageModel?: OnDeviceModel })
      .LanguageModel;
    if (!model) {
      setState("unavailable");
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setState("working");
    const timeout = window.setTimeout(() => {
      if (active.current === controller) {
        active.current = null;
        controller.abort();
        setState("failed");
      }
    }, 30000);
    try {
      const result = await explainInBrowser(report, model, controller.signal);
      if (active.current !== controller) return;
      setText(result ?? "");
      setState(result ? "ready" : "unavailable");
    } catch {
      if (active.current === controller) setState("failed");
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  };
  return (
    <section className="local-explanation" aria-label="Optional explanation">
      <div>
        <strong>On-device explanation</strong>
        <p>
          Uses an installed browser model with counts and rule labels only. No
          code or file names are shared. Your verdict stays the same.
        </p>
      </div>
      {state === "working" ? (
        <button
          className="btn btn-secondary"
          onClick={() => {
            active.current?.abort();
            active.current = null;
            setState("idle");
          }}
        >
          Cancel
        </button>
      ) : (
        state !== "unavailable" &&
        state !== "ready" && (
          <button type="button" className="btn btn-secondary" onClick={start}>
            {state === "failed" ? "Retry explanation" : "Explain with AI"}
          </button>
        )
      )}
      <div role="status">
        {state === "working" && "Explaining on this device…"}
        {state === "ready" && (
          <p>
            <strong>AI explanation · unverified</strong>
            <br />
            {text}
          </p>
        )}
        {state === "unavailable" &&
          "No usable browser explanation. Core results are available above. You can also export JSON for local review with Ollama."}
        {state === "failed" &&
          "Explanation unavailable. Core results are unchanged."}
      </div>
    </section>
  );
}
