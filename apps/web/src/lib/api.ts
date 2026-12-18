import type { RunTaskRequest, StreamEvent, TaskExecutionRecord } from "@cmdline/shared";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export interface HealthResponse {
  ok: boolean;
  service: string;
  database: "connected" | "in-memory-fallback";
  cache: {
    memoryEntries: number;
    persistentEntries: number;
  };
  timestamp: string;
}

export interface CachedEntrySummary {
  normalizedKey: string;
  prompt: string;
  hitCount: number;
  createdAt: string;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json();
}

export async function fetchHistory(limit = 20): Promise<TaskExecutionRecord[]> {
  const res = await fetch(`${API_BASE}/api/history?limit=${limit}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`History fetch failed (${res.status})`);
  }
  const data = (await res.json()) as { items: TaskExecutionRecord[] };
  return data.items;
}

export async function fetchCacheEntries(limit = 20): Promise<CachedEntrySummary[]> {
  const res = await fetch(`${API_BASE}/api/cache/entries?limit=${limit}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Cache entries fetch failed (${res.status})`);
  }
  const data = (await res.json()) as { entries: CachedEntrySummary[] };
  return data.entries;
}

export async function clearRemoteCache(): Promise<void> {
  const res = await fetch(`${API_BASE}/api/cache`, { method: "DELETE" });
  if (!res.ok) {
    throw new Error(`Cache clear failed (${res.status})`);
  }
}

export async function streamTask(
  payload: RunTaskRequest,
  onEvent: (event: StreamEvent) => void
): Promise<TaskExecutionRecord> {
  const res = await fetch(`${API_BASE}/api/tasks/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalRecord: TaskExecutionRecord | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n\n");
    buffer = lines.pop() ?? "";

    for (const chunk of lines) {
      const dataLine = chunk
        .split("\n")
        .find((line) => line.startsWith("data: "));
      if (!dataLine) continue;

      const event = JSON.parse(dataLine.slice(6)) as StreamEvent;
      onEvent(event);

      if (event.type === "error") {
        throw new Error(event.message);
      }
      if (event.type === "completed" && event.data) {
        finalRecord = event.data as TaskExecutionRecord;
      }
    }
  }

  if (!finalRecord) {
    throw new Error("Stream ended without a final execution record");
  }
  return finalRecord;
}
