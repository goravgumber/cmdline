"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { StreamEvent, TaskExecutionRecord } from "@cmdline/shared";
import {
  Command,
  Database,
  Download,
  HardDrive,
  PanelRight,
  Terminal as TerminalIcon,
  Trash2,
  WifiOff,
} from "lucide-react";
import {
  clearRemoteCache,
  fetchCacheEntries,
  fetchHealth,
  fetchHistory,
  streamTask,
  type CachedEntrySummary,
  type HealthResponse,
} from "@/lib/api";
import { CommandPalette } from "@/components/CommandPalette";
import { RichOutput } from "@/components/RichOutput";

type TranscriptItem =
  | { id: string; kind: "system"; prompt?: string; lines: string[] }
  | { id: string; kind: "run"; record: TaskExecutionRecord };

const SLASH_COMMANDS = ["/help", "/offline on", "/offline off", "/cache stats", "/cache clear", "/history", "/export", "/clear"];

function buildMarkdownExport(record: TaskExecutionRecord): string {
  const steps = record.stepResults
    .map((s) => `- **${s.tool}**: ${s.status} (${s.durationMs} ms)`)
    .join("\n");
  return `# cmdline Execution Report\n\n- **Prompt**: \`${record.prompt}\`\n- **Status**: ${record.status}\n- **Confidence**: ${record.verification.confidenceScore}% (Grade ${record.verification.grade})\n- **Cache**: ${record.cache.hit ? `HIT (${record.cache.tier})` : "LIVE"}\n- **Duration**: ${record.executionTimeMs} ms\n\n## Steps\n${steps}\n\n## Output\n\`\`\`json\n${record.answer}\n\`\`\`\n`;
}

export function TerminalWorkspace() {
  const [prompt, setPrompt] = useState("");
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [running, setRunning] = useState(false);
  const [liveEvents, setLiveEvents] = useState<StreamEvent[]>([]);
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [runs, setRuns] = useState<TaskExecutionRecord[]>([]);
  const [selectedRun, setSelectedRun] = useState<TaskExecutionRecord | null>(null);
  const [cacheEntries, setCacheEntries] = useState<CachedEntrySummary[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<"trace" | "cache">("trace");
  const [paletteOpen, setPaletteOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const refreshMeta = useCallback(async () => {
    try {
      const [h, hist, entries] = await Promise.all([
        fetchHealth(),
        fetchHistory(15),
        fetchCacheEntries(20),
      ]);
      setHealth(h);
      setRuns(hist);
      setCacheEntries(entries);
      setTranscript((prev) => {
        if (prev.length > 0) return prev;
        if (hist.length === 0) return prev;
        return hist
          .slice(0, 3)
          .reverse()
          .map((record) => ({ id: record.id, kind: "run" as const, record }));
      });
      setSelectedRun((prev) => prev ?? hist[0] ?? null);
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setTranscript([]);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript, liveEvents]);

  const appendSystem = (promptText: string | undefined, lines: string[]) => {
    setTranscript((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, kind: "system", prompt: promptText, lines },
    ]);
  };

  const handleExport = (record: TaskExecutionRecord | null) => {
    if (!record) {
      appendSystem("/export", ["No execution selected to export."]);
      return;
    }
    const md = buildMarkdownExport(record);
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cmdline-${record.id.slice(0, 8)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    appendSystem("/export", [`Exported report for "${record.prompt}"`]);
  };

  const handleSlashCommand = async (raw: string): Promise<boolean> => {
    const cmd = raw.trim().toLowerCase();
    if (!cmd.startsWith("/")) return false;

    if (cmd === "/help") {
      appendSystem(raw, [
        "Available commands:",
        "  /help            Show this command list",
        "  /offline on|off  Toggle offline-only cache mode",
        "  /cache stats     Show L1 memory & persistent cache counts",
        "  /cache clear     Clear all cached responses",
        "  /history         List recent command executions",
        "  /export          Download active run as Markdown",
        "  /clear           Clear terminal output (Ctrl+L)",
      ]);
      return true;
    }
    if (cmd === "/clear") {
      setTranscript([]);
      return true;
    }
    if (cmd === "/offline on") {
      setOfflineOnly(true);
      appendSystem(raw, ["Offline-only mode enabled. Only cached prompts will execute."]);
      return true;
    }
    if (cmd === "/offline off") {
      setOfflineOnly(false);
      appendSystem(raw, ["Offline-only mode disabled. Live tool execution enabled."]);
      return true;
    }
    if (cmd === "/cache stats") {
      const h = await fetchHealth();
      setHealth(h);
      appendSystem(raw, [
        `L1 memory entries: ${h.cache.memoryEntries}`,
        `L2 persistent entries: ${h.cache.persistentEntries}`,
        `Database: ${h.database}`,
      ]);
      return true;
    }
    if (cmd === "/cache clear") {
      await clearRemoteCache();
      await refreshMeta();
      appendSystem(raw, ["Cleared L1 and persistent caches."]);
      return true;
    }
    if (cmd === "/history") {
      const lines =
        runs.length === 0
          ? ["No executions recorded yet."]
          : runs.slice(0, 8).map((r, i) => `${i + 1}. ${r.prompt} (${r.executionTimeMs} ms, ${r.cache.hit ? "cache" : "live"})`);
      appendSystem(raw, lines);
      return true;
    }
    if (cmd === "/export") {
      handleExport(selectedRun);
      return true;
    }

    appendSystem(raw, [`Unknown command "${raw}". Type /help for options.`]);
    return true;
  };

  const executePrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || running) return;

    setCmdHistory((prev) => [trimmed, ...prev.slice(0, 29)]);
    setHistoryIdx(-1);
    setPrompt("");

    if (await handleSlashCommand(trimmed)) {
      return;
    }

    setRunning(true);
    setLiveEvents([]);

    try {
      const record = await streamTask(
        {
          prompt: trimmed,
          useCache: true,
          offlineOnly,
          parallel: true,
        },
        (event) => {
          setLiveEvents((prev) => [...prev, event]);
        }
      );

      setTranscript((prev) => [...prev, { id: record.id, kind: "run", record }]);
      setRuns((prev) => [record, ...prev]);
      setSelectedRun(record);
      await refreshMeta();
    } catch (err) {
      appendSystem(trimmed, [
        `error: ${err instanceof Error ? err.message : "Command failed"}`,
      ]);
    } finally {
      setRunning(false);
      setLiveEvents([]);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      executePrompt(prompt);
    } else if (e.key === "Tab" && prompt.startsWith("/")) {
      e.preventDefault();
      const match = SLASH_COMMANDS.find((c) => c.startsWith(prompt.toLowerCase()));
      if (match) setPrompt(match);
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

  return (
    <div className="flex h-screen flex-col bg-[#0a0c10] text-zinc-100">
      {/* Window Titlebar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#1f242d] bg-[#0e1116] px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
          </div>
          <div className="flex items-center gap-2 font-mono text-xs text-zinc-300">
            <TerminalIcon className="h-3.5 w-3.5 text-sky-400" />
            <span className="font-semibold text-zinc-100">cmdline</span>
            <span className="text-zinc-600">—</span>
            <span className="text-zinc-500">ops-shell</span>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 ${
              health?.ok
                ? "border-[#1f242d] bg-[#141820] text-sky-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health?.ok ? "bg-sky-400" : "bg-rose-400"
              }`}
            />
            {health?.ok ? "api:online" : "api:offline"}
          </span>

          <span className="hidden items-center gap-1 rounded border border-[#1f242d] bg-[#141820] px-2 py-0.5 text-zinc-400 sm:inline-flex">
            <Database className="h-3 w-3 text-zinc-500" />
            {health?.database === "connected" ? "mongodb" : "memory"}
          </span>

          <button
            type="button"
            onClick={() => setOfflineOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 transition ${
              offlineOnly
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-[#1f242d] bg-[#141820] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <WifiOff className="h-3 w-3" />
            {offlineOnly ? "offline:on" : "offline:off"}
          </button>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden items-center gap-1 rounded border border-[#1f242d] bg-[#141820] px-2 py-0.5 text-zinc-400 transition hover:text-zinc-200 sm:inline-flex"
          >
            <Command className="h-3 w-3" />K
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 transition ${
              inspectorOpen
                ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                : "border-[#1f242d] bg-[#141820] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <PanelRight className="h-3 w-3" />
            inspector
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Terminal Viewport */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div
            className="flex-1 space-y-5 overflow-auto p-4 md:p-6"
            onClick={() => inputRef.current?.focus()}
          >
            {transcript.length === 0 && !running && (
              <div className="space-y-3 rounded-lg border border-[#1f242d] bg-[#0e1116] p-4 font-mono text-xs text-zinc-400">
                <div className="text-zinc-200">
                  cmdline v1.0.0 — type a task or{" "}
                  <span className="text-sky-300">/help</span> to inspect commands.
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Search GitHub repos for fastify",
                    "Check weather in Jaipur",
                    "Latest news on TypeScript",
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        executePrompt(sample);
                      }}
                      className="rounded border border-[#252b36] bg-[#141820] px-2.5 py-1 text-zinc-300 transition hover:border-sky-500/40 hover:text-sky-300"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {transcript.map((item) => {
              if (item.kind === "system") {
                return (
                  <div key={item.id} className="space-y-1.5 font-mono text-xs">
                    {item.prompt && (
                      <div className="flex items-center gap-2 text-zinc-300">
                        <span className="text-sky-400">gorav@cmdline</span>
                        <span className="text-zinc-600">~ %</span>
                        <span>{item.prompt}</span>
                      </div>
                    )}
                    <div className="space-y-0.5 pl-4 text-zinc-400">
                      {item.lines.map((line, i) => (
                        <div key={i} className="whitespace-pre-wrap">
                          {line}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }

              const r = item.record;
              return (
                <div
                  key={item.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRun(r);
                  }}
                  className="space-y-2.5 rounded-lg border border-transparent p-2 transition hover:border-[#1f242d]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <div className="flex items-center gap-2 text-zinc-200">
                      <span className="text-sky-400">gorav@cmdline</span>
                      <span className="text-zinc-600">~ %</span>
                      <span className="font-medium">{r.prompt}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="text-zinc-500">{r.executionTimeMs} ms</span>
                      <span
                        className={`rounded border px-1.5 py-0.5 ${
                          r.cache.hit
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                            : "border-[#252b36] bg-[#141820] text-zinc-400"
                        }`}
                      >
                        {r.cache.hit ? `cache:${r.cache.tier}` : "live"}
                      </span>
                    </div>
                  </div>

                  <div className="pl-2 md:pl-4">
                    <RichOutput record={r} />
                  </div>
                </div>
              );
            })}

            {running && (
              <div className="space-y-1 rounded-lg border border-[#1f242d] bg-[#0e1116] p-3 font-mono text-xs text-zinc-400">
                {liveEvents.length === 0 ? (
                  <div>running pipeline...</div>
                ) : (
                  liveEvents.map((ev, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-sky-400">[{ev.type}]</span>
                      <span>{ev.message}</span>
                    </div>
                  ))
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Bottom Sticky Prompt */}
          <div className="shrink-0 border-t border-[#1f242d] bg-[#0e1116] px-4 py-3">
            <div className="flex items-center gap-2.5 font-mono text-xs">
              <span className="shrink-0 text-sky-400">gorav@cmdline</span>
              <span className="shrink-0 text-zinc-600">~ %</span>
              <input
                ref={inputRef}
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type a command or /help (Tab to autocomplete, Ctrl+K for palette)..."
                className="flex-1 bg-transparent text-zinc-100 placeholder-zinc-600 focus:outline-none"
                disabled={running}
              />
              <button
                type="button"
                disabled={running || !prompt.trim()}
                onClick={() => executePrompt(prompt)}
                className="rounded border border-[#2a313d] bg-[#161b22] px-3 py-1 text-zinc-200 transition hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-40"
              >
                {running ? "running..." : "run"}
              </button>
            </div>
          </div>
        </main>

        {/* Right Collapsible Inspector */}
        {inspectorOpen && (
          <aside className="hidden w-80 shrink-0 flex-col border-l border-[#1f242d] bg-[#0d1015] lg:flex">
            <div className="flex border-b border-[#1f242d] font-mono text-xs">
              <button
                type="button"
                onClick={() => setInspectorTab("trace")}
                className={`flex-1 py-2.5 text-center transition ${
                  inspectorTab === "trace"
                    ? "border-b-2 border-sky-400 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                Trace
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("cache")}
                className={`flex-1 py-2.5 text-center transition ${
                  inspectorTab === "cache"
                    ? "border-b-2 border-sky-400 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                Offline Cache ({cacheEntries.length})
              </button>
            </div>

            {inspectorTab === "trace" ? (
              <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 font-mono text-xs">
                {selectedRun ? (
                  <>
                    <div className="space-y-1">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                        Active Command
                      </div>
                      <div className="text-zinc-200">{selectedRun.prompt}</div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded border border-[#1f242d] bg-[#11151c] p-2.5">
                        <div className="text-[10px] text-zinc-500">CONFIDENCE</div>
                        <div className="mt-0.5 text-sm text-sky-300">
                          {selectedRun.verification.confidenceScore}% ({selectedRun.verification.grade})
                        </div>
                      </div>
                      <div className="rounded border border-[#1f242d] bg-[#11151c] p-2.5">
                        <div className="text-[10px] text-zinc-500">LATENCY</div>
                        <div className="mt-0.5 text-sm text-zinc-200">
                          {selectedRun.executionTimeMs} ms
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                        Step Breakdown
                      </div>
                      {selectedRun.stepResults.map((step) => (
                        <div
                          key={step.stepId}
                          className="rounded border border-[#1f242d] bg-[#11151c] p-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-zinc-200">{step.tool}</span>
                            <span className="text-zinc-500">{step.durationMs} ms</span>
                          </div>
                          <div className="mt-1 text-[11px] text-zinc-400">
                            status: {step.status}
                            {step.retried ? " (retried)" : ""}
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleExport(selectedRun)}
                      className="mt-auto inline-flex items-center justify-center gap-1.5 rounded border border-[#252b36] bg-[#141820] px-3 py-2 text-zinc-300 transition hover:border-sky-500/40 hover:text-sky-300"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Markdown
                    </button>
                  </>
                ) : (
                  <div className="text-zinc-500">Run a command to inspect its execution trace.</div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-3 overflow-auto p-4 font-mono text-xs">
                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <HardDrive className="h-3 w-3" />
                    Cached Prompts
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await clearRemoteCache();
                      await refreshMeta();
                    }}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    clear
                  </button>
                </div>

                {cacheEntries.length === 0 ? (
                  <div className="text-zinc-500">No cached prompts yet.</div>
                ) : (
                  <div className="space-y-2">
                    {cacheEntries.map((entry) => (
                      <button
                        key={entry.normalizedKey}
                        type="button"
                        onClick={() => executePrompt(entry.prompt)}
                        className="w-full rounded border border-[#1f242d] bg-[#11151c] p-2.5 text-left transition hover:border-amber-500/40"
                      >
                        <div className="truncate text-zinc-200">{entry.prompt}</div>
                        <div className="mt-1 truncate text-[10px] text-zinc-500">
                          key: {entry.normalizedKey}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelect={(cmd) => executePrompt(cmd)}
      />
    </div>
  );
}
