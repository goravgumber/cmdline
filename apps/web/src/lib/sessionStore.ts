import type { TaskExecutionRecord } from "@cmdline/shared";

export type TranscriptItem =
  | { id: string; kind: "system"; prompt?: string; lines: string[] }
  | { id: string; kind: "run"; record: TaskExecutionRecord };

export interface TerminalTab {
  id: string;
  title: string;
  scrollback: TranscriptItem[];
  cmdHistory: string[];
}

export interface PersistedSession {
  tabs: TerminalTab[];
  activeTabIndex: number;
  offlineOnly: boolean;
}

const SESSION_KEY = "cmdline.session.v1";
const CACHE_KEY = "cmdline.offlineCache.v1";
const MAX_SCROLLBACK = 100;
const MAX_CMD_HISTORY = 50;

export function normalizePromptKey(prompt: string): string {
  return prompt.trim().toLowerCase().replace(/\s+/g, " ");
}

export function createDefaultSession(): PersistedSession {
  return {
    tabs: [{ id: "tab-1", title: "ops-shell", scrollback: [], cmdHistory: [] }],
    activeTabIndex: 0,
    offlineOnly: false,
  };
}

export function loadSession(): PersistedSession {
  if (typeof window === "undefined") return createDefaultSession();
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return createDefaultSession();
    const parsed = JSON.parse(raw) as PersistedSession;
    if (!Array.isArray(parsed.tabs) || parsed.tabs.length === 0) {
      return createDefaultSession();
    }
    return {
      tabs: parsed.tabs.map((t) => ({
        id: t.id,
        title: t.title,
        scrollback: Array.isArray(t.scrollback) ? t.scrollback.slice(-MAX_SCROLLBACK) : [],
        cmdHistory: Array.isArray(t.cmdHistory) ? t.cmdHistory.slice(0, MAX_CMD_HISTORY) : [],
      })),
      activeTabIndex: Math.min(Math.max(0, parsed.activeTabIndex ?? 0), parsed.tabs.length - 1),
      offlineOnly: Boolean(parsed.offlineOnly),
    };
  } catch {
    return createDefaultSession();
  }
}

export function saveSession(session: PersistedSession): void {
  if (typeof window === "undefined") return;
  try {
    const bounded: PersistedSession = {
      ...session,
      tabs: session.tabs.map((t) => ({
        ...t,
        scrollback: t.scrollback.slice(-MAX_SCROLLBACK),
        cmdHistory: t.cmdHistory.slice(0, MAX_CMD_HISTORY),
      })),
    };
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(bounded));
  } catch {
    // Ignore storage quota errors
  }
}

export function getBrowserCachedRecord(prompt: string): TaskExecutionRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, TaskExecutionRecord>;
    const hit = map[normalizePromptKey(prompt)];
    if (!hit) return null;
    return {
      ...hit,
      cache: {
        hit: true,
        tier: "memory",
        offline: true,
        normalizedKey: normalizePromptKey(prompt),
      },
      executionTimeMs: 0,
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function setBrowserCachedRecord(prompt: string, record: TaskExecutionRecord): void {
  if (typeof window === "undefined" || record.status !== "completed") return;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, TaskExecutionRecord>) : {};
    map[normalizePromptKey(prompt)] = record;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function listBrowserCacheEntries(): Array<{ normalizedKey: string; prompt: string; hitCount: number; createdAt: string }> {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, TaskExecutionRecord>;
    return Object.entries(map)
      .reverse()
      .map(([normalizedKey, rec]) => ({
        normalizedKey,
        prompt: rec.prompt,
        hitCount: 1,
        createdAt: rec.createdAt,
      }));
  } catch {
    return [];
  }
}

export function clearBrowserCache(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(CACHE_KEY);
}
