"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { StreamEvent, TaskExecutionRecord } from "@cmdline/shared";
import {
  Command,
  Database,
  Download,
  HardDrive,
  PanelRight,
  Plus,
  Terminal as TerminalIcon,
  Trash2,
  WifiOff,
  X,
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
import {
  clearBrowserCache,
  createDefaultSession,
  getBrowserCachedRecord,
  listBrowserCacheEntries,
  loadSession,
  saveSession,
  setBrowserCachedRecord,
  type PersistedSession,
  type TranscriptItem,
} from "@/lib/sessionStore";
import { CommandPalette } from "@/components/CommandPalette";
import { PipelineTrace } from "@/components/PipelineTrace";
import { RichOutput } from "@/components/RichOutput";

const SLASH_COMMAND_ITEMS = [
  { cmd: "/help", desc: "Show available commands and shortcuts" },
  { cmd: "/offline on", desc: "Enable offline-only cache mode" },
  { cmd: "/offline off", desc: "Allow live tool execution" },
  { cmd: "/cache stats", desc: "Inspect browser, memory, and DB cache counts" },
  { cmd: "/cache clear", desc: "Clear all cached responses" },
  { cmd: "/history", desc: "List recent commands in this tab" },
  { cmd: "/export", desc: "Download active execution as Markdown" },
  { cmd: "/clear", desc: "Clear current tab scrollback" },
];

function buildMarkdownExport(record: TaskExecutionRecord): string {
  const steps = record.stepResults
    .map((s) => `- **${s.tool}**: ${s.status} (${s.durationMs} ms)`)
    .join("\n");
  return `# cmdline Execution Report\n\n- **Prompt**: \`${record.prompt}\`\n- **Status**: ${record.status}\n- **Confidence**: ${record.verification.confidenceScore}% (Grade ${record.verification.grade})\n- **Cache**: ${record.cache.hit ? `HIT (${record.cache.tier})` : "LIVE"}\n- **Duration**: ${record.executionTimeMs} ms\n\n## Steps\n${steps}\n\n## Output\n\`\`\`json\n${record.answer}\n\`\`\`\n`;
}

export function TerminalWorkspace() {
  const [session, setSession] = useState<PersistedSession>(createDefaultSession);
  const [hydrated, setHydrated] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [liveEvents, setLiveEvents] = useState<StreamEvent[]>([]);
  const [runs, setRuns] = useState<TaskExecutionRecord[]>([]);
  const [selectedRun, setSelectedRun] = useState<TaskExecutionRecord | null>(null);
  const [rawRuns, setRawRuns] = useState<Record<string, boolean>>({});
  const [cacheEntries, setCacheEntries] = useState<CachedEntrySummary[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<"trace" | "cache">("trace");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [slashIdx, setSlashIdx] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const slashMatches =
    prompt.startsWith("/") && !slashDismissed
      ? SLASH_COMMAND_ITEMS.filter((item) =>
          item.cmd.toLowerCase().includes(prompt.trim().toLowerCase())
        )
      : [];
  const slashMenuOpen = slashMatches.length > 0;

  const activeTab = session.tabs[session.activeTabIndex] ?? session.tabs[0];
  const transcript = activeTab.scrollback;
  const cmdHistory = activeTab.cmdHistory;

  const refreshMeta = useCallback(async () => {
    try {
      const [h, hist, remoteEntries] = await Promise.all([
        fetchHealth(),
        fetchHistory(15),
        fetchCacheEntries(20),
      ]);
      setHealth(h);
      setRuns(hist);

      const localEntries = listBrowserCacheEntries();
      const merged = new Map<string, CachedEntrySummary>();
      for (const e of [...localEntries, ...remoteEntries]) {
        if (!merged.has(e.normalizedKey)) merged.set(e.normalizedKey, e);
      }
      setCacheEntries(Array.from(merged.values()));
      setSelectedRun((prev) => prev ?? hist[0] ?? null);
    } catch {
      setHealth(null);
      setCacheEntries(listBrowserCacheEntries());
    }
  }, []);

  useEffect(() => {
    const restored = loadSession();
    setSession(restored);
    setHydrated(true);

    const active = restored.tabs[restored.activeTabIndex];
    const lastRun = active?.scrollback
      .slice()
      .reverse()
      .find((item): item is Extract<TranscriptItem, { kind: "run" }> => item.kind === "run");
    if (lastRun) {
      setSelectedRun(lastRun.record);
    }

    refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    if (hydrated) {
      saveSession(session);
    }
  }, [session, hydrated]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setSession((prev) => ({
          ...prev,
          tabs: prev.tabs.map((t, i) =>
            i === prev.activeTabIndex ? { ...t, scrollback: [] } : t
          ),
        }));
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript, liveEvents]);

  const appendToActiveTab = (item: TranscriptItem, commandText?: string) => {
    setSession((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab, idx) =>
        idx === prev.activeTabIndex
          ? {
              ...tab,
              scrollback: [...tab.scrollback, item],
              cmdHistory: commandText
                ? [commandText, ...tab.cmdHistory.filter((c) => c !== commandText)]
                : tab.cmdHistory,
            }
          : tab
      ),
    }));
  };

  const appendSystem = (promptText: string | undefined, lines: string[]) => {
    appendToActiveTab(
      { id: `${Date.now()}-${Math.random()}`, kind: "system", prompt: promptText, lines },
      promptText
    );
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
        "  /cache stats     Show memory & persistent cache counts",
        "  /cache clear     Clear all cached responses",
        "  /history         List recent command executions",
        "  /export          Download active run as Markdown",
        "  /clear           Clear current tab scrollback (Ctrl+L)",
      ]);
      return true;
    }
    if (cmd === "/clear") {
      setSession((prev) => ({
        ...prev,
        tabs: prev.tabs.map((t, i) =>
          i === prev.activeTabIndex ? { ...t, scrollback: [] } : t
        ),
      }));
      return true;
    }
    if (cmd === "/offline on") {
      setSession((prev) => ({ ...prev, offlineOnly: true }));
      appendSystem(raw, ["Offline-only mode enabled. Only cached prompts will execute."]);
      return true;
    }
    if (cmd === "/offline off") {
      setSession((prev) => ({ ...prev, offlineOnly: false }));
      appendSystem(raw, ["Offline-only mode disabled. Live tool execution enabled."]);
      return true;
    }
    if (cmd === "/cache stats") {
      const localCount = listBrowserCacheEntries().length;
      const h = await fetchHealth().catch(() => null);
      if (h) setHealth(h);
      appendSystem(raw, [
        `Browser offline cache: ${localCount}`,
        `Server memory cache: ${h?.cache.memoryEntries ?? 0}`,
        `Server persistent cache: ${h?.cache.persistentEntries ?? 0}`,
        `Database: ${h?.database ?? "offline"}`,
      ]);
      return true;
    }
    if (cmd === "/cache clear") {
      clearBrowserCache();
      await clearRemoteCache().catch(() => null);
      await refreshMeta();
      appendSystem(raw, ["Cleared browser, memory, and persistent caches."]);
      return true;
    }
    if (cmd === "/history") {
      const lines =
        cmdHistory.length === 0
          ? ["No commands in this tab yet."]
          : cmdHistory.slice(0, 10).map((c, i) => `${i + 1}. ${c}`);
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

    setHistoryIdx(-1);
    setPrompt("");

    if (await handleSlashCommand(trimmed)) {
      return;
    }

    // Check browser L0 offline cache first so cached answers survive serverless cold starts & refreshes
    const browserHit = getBrowserCachedRecord(trimmed);
    if (browserHit) {
      appendToActiveTab({ id: `${Date.now()}-${Math.random()}`, kind: "run", record: browserHit }, trimmed);
      setSelectedRun(browserHit);
      inputRef.current?.focus();
      return;
    }

    setRunning(true);
    setLiveEvents([]);

    try {
      const record = await streamTask(
        {
          prompt: trimmed,
          useCache: true,
          offlineOnly: session.offlineOnly,
          parallel: true,
        },
        (event) => {
          setLiveEvents((prev) => [...prev, event]);
        }
      );

      setBrowserCachedRecord(trimmed, record);
      appendToActiveTab({ id: record.id, kind: "run", record }, trimmed);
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
    if (slashMenuOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIdx((prev) => (prev + 1) % slashMatches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIdx((prev) => (prev - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const picked = slashMatches[slashIdx] ?? slashMatches[0];
        if (picked) {
          setPrompt(picked.cmd);
          setSlashIdx(0);
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const exact = slashMatches.find(
          (m) => m.cmd.toLowerCase() === prompt.trim().toLowerCase()
        );
        const picked = exact ?? slashMatches[slashIdx] ?? slashMatches[0];
        if (picked) {
          executePrompt(picked.cmd);
        }
        return;
      }
    }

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

  const addTab = () => {
    setSession((prev) => {
      const nextNum = prev.tabs.length + 1;
      return {
        ...prev,
        tabs: [
          ...prev.tabs,
          { id: `tab-${Date.now()}`, title: `session-${nextNum}`, scrollback: [], cmdHistory: [] },
        ],
        activeTabIndex: prev.tabs.length,
      };
    });
  };

  const closeTab = (idx: number) => {
    setSession((prev) => {
      if (prev.tabs.length <= 1) return prev;
      const nextTabs = prev.tabs.filter((_, i) => i !== idx);
      const nextIdx = Math.min(prev.activeTabIndex, nextTabs.length - 1);
      return { ...prev, tabs: nextTabs, activeTabIndex: nextIdx };
    });
  };

  return (
    <div className="flex h-screen flex-col bg-[#0c0b0a] text-[#e9e3dc]">
      {/* Window Titlebar */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-[#221e1b] bg-[#12100e] px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#e06c5a]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#d9a659]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#6fb57d]" />
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <TerminalIcon className="h-3.5 w-3.5 text-[#f09a7e]" />
            <span className="font-semibold text-[#f3eee8]">cmdline</span>
          </div>
        </div>

        <div className="hidden font-mono text-[11px] text-[#7c736b] md:block">
          ops-shell — multi-agent command workspace
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#cfc7be]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health?.ok ? "bg-[#f09a7e]" : "bg-rose-400"
              }`}
            />
            {health?.ok ? "api:online" : "api:offline"}
          </span>

          <span className="hidden items-center gap-1 text-[#9b9288] sm:inline-flex">
            <Database className="h-3 w-3 text-[#d9a659]" />
            {health?.database === "connected" ? "mongodb" : "memory"}
          </span>

          <button
            type="button"
            onClick={() => setSession((prev) => ({ ...prev, offlineOnly: !prev.offlineOnly }))}
            className={`inline-flex items-center gap-1 transition ${
              session.offlineOnly ? "text-[#f09a7e]" : "text-[#9b9288] hover:text-[#e9e3dc]"
            }`}
          >
            <WifiOff className="h-3 w-3" />
            {session.offlineOnly ? "offline:on" : "offline:off"}
          </button>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden items-center gap-1 text-[#9b9288] transition hover:text-[#e9e3dc] sm:inline-flex"
          >
            <Command className="h-3 w-3" />K
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 transition ${
              inspectorOpen
                ? "border-[#f09a7e]/40 bg-[#f09a7e]/10 text-[#f09a7e]"
                : "border-[#2a2521] text-[#cfc7be] hover:border-[#3d3630]"
            }`}
          >
            <PanelRight className="h-3 w-3" />
            Inspector
          </button>
        </div>
      </header>

      {/* Tab Bar */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#221e1b] bg-[#0e0d0c] px-3 font-mono text-[11px]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {session.tabs.map((tab, idx) => (
            <div
              key={tab.id}
              className={`flex items-center gap-2 border-b-2 px-3 py-1.5 transition ${
                session.activeTabIndex === idx
                  ? "border-[#f09a7e] bg-[#161412] text-[#f3eee8]"
                  : "border-transparent text-[#7c736b] hover:text-[#cfc7be]"
              }`}
            >
              <button
                type="button"
                onClick={() => setSession((prev) => ({ ...prev, activeTabIndex: idx }))}
              >
                {idx + 1}: {tab.title}
              </button>
              {session.tabs.length > 1 && (
                <button
                  type="button"
                  onClick={() => closeTab(idx)}
                  className="text-[#696059] hover:text-[#f09a7e]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addTab}
            title="New terminal tab"
            className="px-2 py-1 text-[#7c736b] hover:text-[#e9e3dc]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <span className="hidden text-[#696059] sm:inline">
          session: persisted · scrollback: {transcript.length}
        </span>
      </div>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div
            className="mx-auto flex w-full max-w-5xl flex-1 flex-col space-y-6 overflow-auto px-5 py-5 md:px-8"
            onClick={() => inputRef.current?.focus()}
          >
            <div className="flex items-center justify-between font-mono text-xs text-[#7c736b]">
              <span>
                Type any command below, press <span className="text-[#cfc7be]">Tab</span> to autocomplete, or click any result to inspect.
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  executePrompt("/help");
                }}
                className="text-[#f09a7e] hover:underline"
              >
                /help
              </button>
            </div>

            {transcript.map((item) => {
              if (item.kind === "system") {
                return (
                  <div key={item.id} className="space-y-1.5 font-mono text-xs">
                    {item.prompt && (
                      <div className="flex items-center gap-2 text-[#e9e3dc]">
                        <span className="text-[#f09a7e]">gorav@cmdline</span>
                        <span className="text-[#696059]">~ %</span>
                        <span>{item.prompt}</span>
                      </div>
                    )}
                    <div className="space-y-0.5 border-l-2 border-[#2a2521] pl-4 text-[#a89f96]">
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
              const isRaw = Boolean(rawRuns[r.id]);
              return (
                <div key={item.id} className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <div className="flex items-center gap-2 text-[#f3eee8]">
                      <span className="text-[#f09a7e]">gorav@cmdline</span>
                      <span className="text-[#696059]">~ %</span>
                      <span className="font-medium">{r.prompt}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-[#9b9288]">
                      <span>
                        {r.executionTimeMs} ms ·{" "}
                        <span className={r.cache.hit ? "text-[#f09a7e]" : ""}>
                          {r.cache.hit ? `cache:${r.cache.tier}` : "live"}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRun(r);
                          setInspectorTab("trace");
                          setInspectorOpen(true);
                        }}
                        className="hover:text-[#e9e3dc]"
                      >
                        trace
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRawRuns((prev) => ({ ...prev, [r.id]: !prev[r.id] }));
                        }}
                        className="hover:text-[#e9e3dc]"
                      >
                        {isRaw ? "formatted" : "raw json"}
                      </button>
                    </div>
                  </div>

                  <div className="font-mono text-[11px] text-[#7c736b]">
                    {r.cache.hit ? (
                      <>
                        stages: <span className="text-[#f09a7e]">cache:hit ({r.cache.tier})</span> → verifier ({r.verification.confidenceScore}% {r.verification.grade})
                      </>
                    ) : (
                      <>
                        stages: cache:miss → planner ({r.plan.steps.length} step{r.plan.steps.length > 1 ? "s" : ""}) → executor ({r.stepResults.map((s) => `${s.tool} ${s.durationMs}ms`).join(", ")}) → verifier ({r.verification.confidenceScore}% {r.verification.grade})
                      </>
                    )}
                  </div>

                  <RichOutput record={r} rawMode={isRaw} />

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#221e1b] bg-[#141210] px-3 py-2 font-mono text-[11px] text-[#9b9288]">
                    <div className="flex flex-wrap items-center gap-4">
                      <span>
                        step: {r.stepResults.map((s) => `${s.tool} · ${s.status}`).join(", ")}
                      </span>
                      <span>
                        confidence: <span className="text-[#e9e3dc]">{r.verification.confidenceScore}% ({r.verification.grade})</span>
                      </span>
                      <span>latency: {r.executionTimeMs} ms</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleExport(r);
                      }}
                      className="inline-flex items-center gap-1 text-[#f09a7e] hover:underline"
                    >
                      <Download className="h-3 w-3" />
                      Export Markdown
                    </button>
                  </div>
                </div>
              );
            })}

            {running && (
              <div className="space-y-1 border-l-2 border-[#f09a7e]/50 pl-4 font-mono text-xs text-[#a89f96]">
                {liveEvents.length === 0 ? (
                  <div>running pipeline...</div>
                ) : (
                  liveEvents.map((ev, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-[#f09a7e]">[{ev.type}]</span>
                      <span>{ev.message}</span>
                    </div>
                  ))
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Bottom Sticky Prompt */}
          <div className="relative shrink-0 border-t border-[#221e1b] bg-[#0e0d0c] px-5 py-3 md:px-8">
            <div className="relative mx-auto max-w-5xl space-y-2">
              {slashMenuOpen && (
                <div className="absolute bottom-full left-0 right-0 z-30 mb-3 overflow-hidden rounded-lg border border-[#2a2521] bg-[#141210] shadow-2xl">
                  <div className="flex items-center justify-between border-b border-[#221e1b] px-3 py-1.5 font-mono text-[10px] text-[#7c736b]">
                    <span>SLASH COMMANDS</span>
                    <span>↑↓ navigate · Tab complete · Enter run · Esc close</span>
                  </div>
                  <div className="max-h-60 divide-y divide-[#1d1a17] overflow-auto">
                    {slashMatches.map((item, idx) => {
                      const active = idx === slashIdx;
                      return (
                        <button
                          key={item.cmd}
                          type="button"
                          onMouseEnter={() => setSlashIdx(idx)}
                          onClick={() => executePrompt(item.cmd)}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left font-mono text-xs transition ${
                            active
                              ? "bg-[#1d1916] text-[#f3eee8]"
                              : "text-[#cfc7be] hover:bg-[#191613]"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={active ? "text-[#f09a7e]" : "text-[#d9a659]"}>
                              {item.cmd}
                            </span>
                            <span className="text-[11px] text-[#8d847b]">{item.desc}</span>
                          </div>
                          {active && (
                            <span className="rounded border border-[#f09a7e]/40 bg-[#f09a7e]/10 px-1.5 py-0.5 text-[10px] text-[#f09a7e]">
                              enter
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#696059]">
                <span>try:</span>
                {[
                  "/help",
                  "Check weather in Jaipur",
                  "Search GitHub repos for fastify",
                  "/clear",
                ].map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    onClick={() => executePrompt(hint)}
                    className="text-[#8d847b] transition hover:text-[#f09a7e]"
                  >
                    {hint}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2.5 font-mono text-xs">
                <span className="shrink-0 text-[#f09a7e]">gorav@cmdline</span>
                <span className="shrink-0 text-[#696059]">~ %</span>
                <input
                  ref={inputRef}
                  type="text"
                  value={prompt}
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    setSlashIdx(0);
                    setSlashDismissed(false);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Type a command or /help (Tab to autocomplete, Ctrl+K for palette)..."
                  className="flex-1 bg-transparent text-[#f3eee8] placeholder-[#5c544d] focus:outline-none"
                  disabled={running}
                />
                <button
                  type="button"
                  disabled={running || !prompt.trim()}
                  onClick={() => executePrompt(prompt)}
                  className="rounded bg-[#f09a7e] px-3 py-1 font-medium text-[#141210] transition hover:bg-[#f4ae97] disabled:opacity-40"
                >
                  {running ? "running..." : "run"}
                </button>
              </div>
            </div>
          </div>
        </main>

        {/* Right Collapsible Inspector */}
        {inspectorOpen && (
          <aside className="hidden w-80 shrink-0 flex-col border-l border-[#221e1b] bg-[#100e0d] lg:flex">
            <div className="flex border-b border-[#221e1b] font-mono text-xs">
              <button
                type="button"
                onClick={() => setInspectorTab("trace")}
                className={`flex-1 py-2.5 text-center transition ${
                  inspectorTab === "trace"
                    ? "border-b-2 border-[#f09a7e] text-[#f3eee8]"
                    : "text-[#7c736b] hover:text-[#cfc7be]"
                }`}
              >
                Trace
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("cache")}
                className={`flex-1 py-2.5 text-center transition ${
                  inspectorTab === "cache"
                    ? "border-b-2 border-[#f09a7e] text-[#f3eee8]"
                    : "text-[#7c736b] hover:text-[#cfc7be]"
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
                      <div className="text-[11px] uppercase tracking-wider text-[#7c736b]">
                        Active Command
                      </div>
                      <div className="text-[#e9e3dc]">{selectedRun.prompt}</div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded border border-[#24201c] bg-[#141210] p-2.5">
                        <div className="text-[10px] text-[#7c736b]">CONFIDENCE</div>
                        <div className="mt-0.5 text-sm text-[#f09a7e]">
                          {selectedRun.verification.confidenceScore}% ({selectedRun.verification.grade})
                        </div>
                      </div>
                      <div className="rounded border border-[#24201c] bg-[#141210] p-2.5">
                        <div className="text-[10px] text-[#7c736b]">LATENCY</div>
                        <div className="mt-0.5 text-sm text-[#e9e3dc]">
                          {selectedRun.executionTimeMs} ms
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] uppercase tracking-wider text-[#7c736b]">
                        Pipeline Stages
                      </div>
                      <PipelineTrace record={selectedRun} />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleExport(selectedRun)}
                      className="mt-auto inline-flex items-center justify-center gap-1.5 rounded border border-[#2a2521] bg-[#161412] px-3 py-2 text-[#e9e3dc] transition hover:border-[#f09a7e]/50 hover:text-[#f09a7e]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Markdown
                    </button>
                  </>
                ) : (
                  <div className="text-[#7c736b]">Run a command to inspect its execution trace.</div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-3 overflow-auto p-4 font-mono text-xs">
                <div className="flex items-center justify-between text-[11px] text-[#7c736b]">
                  <span className="inline-flex items-center gap-1">
                    <HardDrive className="h-3 w-3" />
                    Cached Prompts
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      clearBrowserCache();
                      await clearRemoteCache().catch(() => null);
                      await refreshMeta();
                    }}
                    className="inline-flex items-center gap-1 text-[#9b9288] hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    clear
                  </button>
                </div>

                {cacheEntries.length === 0 ? (
                  <div className="text-[#7c736b]">No cached prompts yet.</div>
                ) : (
                  <div className="space-y-2">
                    {cacheEntries.map((entry) => (
                      <button
                        key={entry.normalizedKey}
                        type="button"
                        onClick={() => executePrompt(entry.prompt)}
                        className="w-full rounded border border-[#24201c] bg-[#141210] p-2.5 text-left transition hover:border-[#f09a7e]/40"
                      >
                        <div className="truncate text-[#e9e3dc]">{entry.prompt}</div>
                        <div className="mt-1 truncate text-[10px] text-[#7c736b]">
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
