"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { StreamEvent, TaskExecutionRecord } from "@cmdline/shared";
import {
  Activity,
  CheckCircle2,
  Clock,
  Database,
  HardDrive,
  Send,
  ShieldCheck,
  Terminal as TerminalIcon,
  Trash2,
  WifiOff,
  XCircle,
} from "lucide-react";
import {
  clearRemoteCache,
  fetchHealth,
  fetchHistory,
  streamTask,
  type HealthResponse,
} from "@/lib/api";

const QUICK_COMMANDS = [
  "Check weather in Jaipur",
  "Search GitHub repos for fastify",
  "Latest news on TypeScript",
  "Search web for Model Context Protocol",
];

export function TerminalWorkspace() {
  const [prompt, setPrompt] = useState("");
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [useCache, setUseCache] = useState(true);
  const [running, setRunning] = useState(false);
  const [liveEvents, setLiveEvents] = useState<StreamEvent[]>([]);
  const [runs, setRuns] = useState<TaskExecutionRecord[]>([]);
  const [selectedRun, setSelectedRun] = useState<TaskExecutionRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const refreshMeta = useCallback(async () => {
    try {
      const [h, hist] = await Promise.all([fetchHealth(), fetchHistory(15)]);
      setHealth(h);
      setRuns(hist);
      setSelectedRun((prev) => prev ?? hist[0] ?? null);
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  const executePrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || running) return;

    setRunning(true);
    setErrorMsg(null);
    setLiveEvents([]);
    setCmdHistory((prev) => [trimmed, ...prev.slice(0, 29)]);
    setHistoryIdx(-1);
    setPrompt("");

    try {
      const record = await streamTask(
        {
          prompt: trimmed,
          useCache,
          offlineOnly,
          parallel: true,
        },
        (event) => {
          setLiveEvents((prev) => [...prev, event]);
        }
      );

      setRuns((prev) => [record, ...prev]);
      setSelectedRun(record);
      await refreshMeta();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Command failed");
    } finally {
      setRunning(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      executePrompt(prompt);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const next = Math.min(historyIdx + 1, cmdHistory.length - 1);
      setHistoryIdx(next);
      setPrompt(cmdHistory[next] ?? "");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setPrompt("");
        return;
      }
      const next = historyIdx - 1;
      setHistoryIdx(next);
      setPrompt(cmdHistory[next] ?? "");
    }
  };

  const handleClearCache = async () => {
    await clearRemoteCache();
    await refreshMeta();
  };

  const cacheHits = runs.filter((r) => r.cache.hit).length;
  const totalTokens = runs.reduce((acc, r) => acc + r.usage.totalTokens, 0);

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col gap-4 p-4 md:p-6">
      {/* Top Status Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/30">
            <TerminalIcon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-mono text-base font-semibold tracking-tight text-zinc-100">
              cmdline
            </h1>
            <p className="text-xs text-zinc-400">
              Multi-agent ops workspace with offline-first caching
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono ${
              health?.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            {health?.ok ? "API Online" : "API Offline"}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 font-mono text-zinc-300">
            <Database className="h-3.5 w-3.5 text-sky-400" />
            {health?.database === "connected" ? "MongoDB" : "In-Memory"}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 font-mono text-zinc-300">
            <HardDrive className="h-3.5 w-3.5 text-amber-400" />
            Cached: {health?.cache.persistentEntries ?? 0}
          </span>

          <button
            type="button"
            onClick={() => setOfflineOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono transition ${
              offlineOnly
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                : "border-zinc-700 bg-zinc-800/60 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <WifiOff className="h-3.5 w-3.5" />
            {offlineOnly ? "Offline Mode: ON" : "Offline Mode: OFF"}
          </button>

          <button
            type="button"
            onClick={handleClearCache}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800/60 px-2.5 py-1 font-mono text-zinc-300 transition hover:border-rose-500/40 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Cache
          </button>
        </div>
      </header>

      {/* Main Workspace Grid */}
      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left/Center: Command Terminal & Execution Output */}
        <section className="flex flex-col gap-4 lg:col-span-8">
          {/* Quick Commands & Prompt Input */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-zinc-500">Quick run:</span>
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={running}
                  onClick={() => executePrompt(cmd)}
                  className="rounded-md border border-zinc-800 bg-zinc-950/70 px-2.5 py-1 font-mono text-xs text-zinc-300 transition hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
                >
                  {cmd}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 focus-within:border-emerald-500/60">
              <span className="font-mono text-sm font-semibold text-emerald-400">
                $
              </span>
              <input
                ref={inputRef}
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Enter an operations command (e.g. Check weather in Jaipur)..."
                className="flex-1 bg-transparent font-mono text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none"
                disabled={running}
              />
              <label className="hidden items-center gap-1.5 font-mono text-xs text-zinc-400 sm:flex">
                <input
                  type="checkbox"
                  checked={useCache}
                  onChange={(e) => setUseCache(e.target.checked)}
                  className="accent-emerald-500"
                />
                Cache
              </label>
              <button
                type="button"
                disabled={running || !prompt.trim()}
                onClick={() => executePrompt(prompt)}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 font-mono text-xs font-medium text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                {running ? "Running" : "Run"}
              </button>
            </div>

            {errorMsg && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300">
                <XCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {running && liveEvents.length > 0 && (
              <div className="mt-3 space-y-1 rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-400">
                {liveEvents.map((ev, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-emerald-400">[{ev.type}]</span>
                    <span>{ev.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Execution Result */}
          {selectedRun ? (
            <div className="flex flex-1 flex-col gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                <div>
                  <div className="font-mono text-sm font-medium text-zinc-100">
                    $ {selectedRun.prompt}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {selectedRun.executionTimeMs} ms
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Confidence {selectedRun.verification.confidenceScore}% (Grade{" "}
                      {selectedRun.verification.grade})
                    </span>
                  </div>
                </div>

                <span
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs ${
                    selectedRun.cache.hit
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                      : "border-sky-500/40 bg-sky-500/10 text-sky-300"
                  }`}
                >
                  {selectedRun.cache.hit
                    ? `CACHE HIT (${selectedRun.cache.tier})`
                    : "LIVE EXECUTION"}
                </span>
              </div>

              {/* Pipeline Steps */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {selectedRun.stepResults.map((step) => (
                  <div
                    key={step.stepId}
                    className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/80 px-3 py-2 font-mono text-xs"
                  >
                    <div className="flex items-center gap-2">
                      {step.status === "completed" ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-400" />
                      )}
                      <span className="text-zinc-200">{step.tool}</span>
                      {step.retried && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                          retried
                        </span>
                      )}
                    </div>
                    <span className="text-zinc-500">{step.durationMs} ms</span>
                  </div>
                ))}
              </div>

              {/* Formatted Output */}
              <div className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-4">
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-zinc-200">
                  {selectedRun.answer}
                </pre>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center">
              <div className="max-w-sm space-y-2">
                <p className="font-mono text-sm text-zinc-300">
                  Ready for commands
                </p>
                <p className="text-xs text-zinc-500">
                  Run a prompt above. Completed answers are cached in memory and
                  MongoDB so repeated queries work offline.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Right Sidebar: Session Metrics & History */}
        <aside className="flex flex-col gap-4 lg:col-span-4">
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-center">
            <div className="rounded-lg bg-zinc-950/70 p-2.5">
              <div className="font-mono text-lg font-semibold text-zinc-100">
                {runs.length}
              </div>
              <div className="text-[11px] text-zinc-500">Runs</div>
            </div>
            <div className="rounded-lg bg-zinc-950/70 p-2.5">
              <div className="font-mono text-lg font-semibold text-amber-300">
                {cacheHits}
              </div>
              <div className="text-[11px] text-zinc-500">Cache Hits</div>
            </div>
            <div className="rounded-lg bg-zinc-950/70 p-2.5">
              <div className="font-mono text-lg font-semibold text-emerald-300">
                {totalTokens}
              </div>
              <div className="text-[11px] text-zinc-500">Tokens</div>
            </div>
          </div>

          <div className="flex flex-1 flex-col rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <h2 className="mb-3 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Execution History
            </h2>
            <div className="flex-1 space-y-2 overflow-auto">
              {runs.length === 0 ? (
                <p className="text-xs text-zinc-500">No executions yet.</p>
              ) : (
                runs.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedRun(run)}
                    className={`w-full rounded-lg border p-2.5 text-left transition ${
                      selectedRun?.id === run.id
                        ? "border-emerald-500/50 bg-emerald-500/10"
                        : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                    }`}
                  >
                    <div className="truncate font-mono text-xs text-zinc-200">
                      {run.prompt}
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-zinc-500">
                      <span>{run.executionTimeMs} ms</span>
                      <span>
                        {run.cache.hit ? `cache:${run.cache.tier}` : "live"}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
