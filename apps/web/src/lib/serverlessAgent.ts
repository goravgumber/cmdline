import crypto from "node:crypto";
import type {
  ExecutionPlan,
  RunTaskRequest,
  StepResult,
  StreamEvent,
  TaskExecutionRecord,
} from "@cmdline/shared";

const cacheStore = new Map<string, TaskExecutionRecord>();
const historyStore: TaskExecutionRecord[] = [];

export function normalizeKey(prompt: string): string {
  return prompt.trim().toLowerCase().replace(/\s+/g, " ");
}

export function getServerlessStats() {
  return {
    memoryEntries: cacheStore.size,
    persistentEntries: cacheStore.size,
  };
}

export function getServerlessHistory(limit = 20) {
  return historyStore.slice(0, limit);
}

export function getServerlessCacheEntries(limit = 20) {
  return Array.from(cacheStore.entries())
    .slice(-limit)
    .reverse()
    .map(([normalizedKey, rec]) => ({
      normalizedKey,
      prompt: rec.prompt,
      hitCount: 0,
      createdAt: rec.createdAt,
    }));
}

export function clearServerlessCache() {
  const count = cacheStore.size;
  cacheStore.clear();
  return { memoryCleared: count, dbCleared: 0 };
}

function buildPlan(prompt: string): ExecutionPlan {
  const clauses = prompt
    .split(/\s+(?:and|&|then)\s+|;\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const steps: ExecutionPlan["steps"] = [];

  for (const clause of clauses.length > 0 ? clauses : [prompt]) {
    const lower = clause.toLowerCase();

    if (lower.includes("weather") || lower.includes("temperature") || lower.includes("forecast")) {
      const cityMatch = clause.match(/(?:in|for|at)\s+([a-zA-Z\s]{2,30})/i);
      steps.push({
        id: `step-${steps.length + 1}`,
        tool: "weather",
        description: "Fetch current weather conditions",
        params: { city: cityMatch?.[1]?.trim() || "Jaipur" },
      });
      continue;
    }

    if (lower.includes("github") || lower.includes("repo") || lower.includes("repository")) {
      steps.push({
        id: `step-${steps.length + 1}`,
        tool: "github",
        description: "Search GitHub repositories",
        params: { query: clause.replace(/github|repos?|search|find/gi, "").trim() || "typescript", limit: 5 },
      });
      continue;
    }

    if (lower.includes("news") || lower.includes("headlines") || lower.includes("latest")) {
      steps.push({
        id: `step-${steps.length + 1}`,
        tool: "news",
        description: "Fetch recent news articles",
        params: { query: clause.replace(/news|headlines|latest/gi, "").trim() || "typescript", limit: 5 },
      });
      continue;
    }

    steps.push({
      id: `step-${steps.length + 1}`,
      tool: "web_search",
      description: "Look up answer on the web",
      params: { query: clause },
    });
  }

  return { intent: prompt.slice(0, 120), steps: steps.slice(0, 4) };
}

async function runTool(tool: ExecutionPlan["steps"][number]["tool"], params: Record<string, unknown>) {
  if (tool === "github") {
    const q = String(params.query ?? "typescript");
    const res = await fetch(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=5`,
      { headers: { Accept: "application/vnd.github+json", "User-Agent": "cmdline" }, signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const data = (await res.json()) as { items?: Array<{ full_name: string; description: string | null; stargazers_count: number; language: string | null; html_url: string }> };
    return (data.items ?? []).map((i) => ({
      name: i.full_name,
      description: i.description,
      stars: i.stargazers_count,
      language: i.language,
      url: i.html_url,
    }));
  }

  if (tool === "weather") {
    const city = String(params.city ?? "Jaipur");
    const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`, { signal: AbortSignal.timeout(8000) });
    const geo = (await geoRes.json()) as { results?: Array<{ name: string; latitude: number; longitude: number }> };
    const m = geo.results?.[0];
    if (!m) throw new Error(`City not found: ${city}`);
    const wxRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${m.latitude}&longitude=${m.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`, { signal: AbortSignal.timeout(8000) });
    const wx = (await wxRes.json()) as { current?: { temperature_2m: number; relative_humidity_2m: number; wind_speed_10m: number } };
    return {
      city: m.name,
      temperatureC: wx.current?.temperature_2m ?? 0,
      condition: "Live forecast (Open-Meteo)",
      humidity: wx.current?.relative_humidity_2m ?? 0,
      windSpeedKmh: wx.current?.wind_speed_10m ?? 0,
    };
  }

  if (tool === "news") {
    const q = String(params.query ?? "typescript");
    const res = await fetch(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=5`, { signal: AbortSignal.timeout(8000) });
    const data = (await res.json()) as { hits?: Array<{ title: string; url: string | null; objectID: string; created_at: string }> };
    return (data.hits ?? []).map((h) => ({
      title: h.title,
      source: "Hacker News",
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      publishedAt: h.created_at,
    }));
  }

  const q = String(params.query ?? "");
  let data: {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  } = {};

  try {
    const res = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (res.ok) {
      const text = await res.text();
      if (text.trim()) {
        data = JSON.parse(text);
      }
    }
  } catch {
    // DuckDuckGo may return empty 202 from cloud IPs; fall through to Wikipedia.
  }

  if (data.AbstractText) {
    return {
      heading: data.Heading || q,
      abstract: data.AbstractText,
      url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
      relatedTopics: (data.RelatedTopics ?? []).filter((t) => t.Text && t.FirstURL).slice(0, 4).map((t) => ({ text: t.Text!, url: t.FirstURL! })),
    };
  }

  const cleaned = q.replace(/^(who is|what is|tell me about|explain|define)\s+/i, "").trim() || q;
  const wikiRes = await fetch(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleaned)}&srlimit=3&format=json&origin=*`,
    { headers: { "User-Agent": "cmdline" }, signal: AbortSignal.timeout(8000) }
  );
  if (wikiRes.ok) {
    const wiki = (await wikiRes.json()) as { query?: { search?: Array<{ title: string; snippet: string }> } };
    const hits = wiki.query?.search ?? [];
    if (hits.length > 0) {
      const top = hits[0].title;
      const sumRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(top.replace(/ /g, "_"))}`, { signal: AbortSignal.timeout(8000) });
      const sum = sumRes.ok ? ((await sumRes.json()) as { extract?: string; content_urls?: { desktop?: { page?: string } } }) : null;
      return {
        heading: top,
        abstract: sum?.extract || hits[0].snippet.replace(/<[^>]+>/g, ""),
        url: sum?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(top.replace(/ /g, "_"))}`,
        relatedTopics: hits.slice(1).map((h) => ({ text: h.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}` })),
      };
    }
  }

  return {
    heading: data.Heading || q,
    abstract: "No instant summary available; see related links.",
    url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
    relatedTopics: (data.RelatedTopics ?? []).filter((t) => t.Text && t.FirstURL).slice(0, 4).map((t) => ({ text: t.Text!, url: t.FirstURL! })),
  };
}

export async function runServerlessTask(
  input: RunTaskRequest,
  onEvent?: (event: StreamEvent) => void
): Promise<TaskExecutionRecord> {
  const started = Date.now();
  const key = normalizeKey(input.prompt);

  if (input.useCache) {
    const hit = cacheStore.get(key);
    if (hit) {
      const cachedRecord: TaskExecutionRecord = {
        ...hit,
        id: crypto.randomUUID(),
        cache: { hit: true, tier: "memory", offline: true, normalizedKey: key },
        executionTimeMs: Date.now() - started,
        createdAt: new Date().toISOString(),
      };
      onEvent?.({ type: "completed", message: "Served from memory cache", data: cachedRecord });
      return cachedRecord;
    }
  }

  if (input.offlineOnly) {
    throw new Error("Offline mode enabled and no cached answer exists for this prompt.");
  }

  onEvent?.({ type: "planning", message: "Planner Agent: decomposing prompt into tool steps..." });
  const plan = buildPlan(input.prompt);

  onEvent?.({
    type: "executing",
    message: `Executor Agent: running ${plan.steps.length} step(s) (${plan.steps.map((s) => s.tool).join(", ")})...`,
    data: plan,
  });

  const stepResults: StepResult[] = await Promise.all(
    plan.steps.map(async (step) => {
      const s0 = Date.now();
      try {
        const output = await runTool(step.tool, step.params);
        const result: StepResult = {
          stepId: step.id,
          tool: step.tool,
          status: "completed",
          output,
          durationMs: Date.now() - s0,
          retried: false,
        };
        onEvent?.({
          type: "step_done",
          message: `Executor Agent: ${step.tool} completed (${result.durationMs} ms)`,
          data: result,
        });
        return result;
      } catch (err) {
        const result: StepResult = {
          stepId: step.id,
          tool: step.tool,
          status: "failed",
          error: err instanceof Error ? err.message : "Failed",
          durationMs: Date.now() - s0,
          retried: false,
        };
        onEvent?.({
          type: "step_done",
          message: `Executor Agent: ${step.tool} failed (${result.error})`,
          data: result,
        });
        return result;
      }
    })
  );

  onEvent?.({ type: "verifying", message: "Verifier Agent: scoring confidence and validating outputs..." });

  const okCount = stepResults.filter((s) => s.status === "completed").length;
  const score = Math.round((okCount / stepResults.length) * 100);
  const record: TaskExecutionRecord = {
    id: crypto.randomUUID(),
    sessionId: input.sessionId || crypto.randomUUID(),
    prompt: input.prompt,
    normalizedPrompt: key,
    status: okCount > 0 ? "completed" : "failed",
    plan,
    stepResults,
    answer: JSON.stringify(stepResults.map((s) => s.output), null, 2),
    verification: {
      passed: okCount > 0,
      confidenceScore: score,
      grade: score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D",
      summary: `${okCount}/${stepResults.length} steps completed`,
      notes: [],
    },
    cache: { hit: false, tier: "none", offline: false, normalizedKey: key },
    usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0 },
    executionTimeMs: Date.now() - started,
    createdAt: new Date().toISOString(),
  };

  if (record.status === "completed") {
    cacheStore.set(key, record);
  }
  historyStore.unshift(record);
  if (historyStore.length > 30) historyStore.pop();
  return record;
}
