"use client";

import React, { useState } from "react";
import type { StepResult, TaskExecutionRecord } from "@cmdline/shared";
import { ExternalLink, Star } from "lucide-react";

interface GitHubRepo {
  name: string;
  description: string | null;
  stars: number;
  language: string | null;
  url: string;
}

interface WeatherData {
  city: string;
  temperatureC: number;
  condition: string;
  humidity: number;
  windSpeedKmh: number;
}

interface NewsArticle {
  title: string;
  source: string;
  url: string;
  publishedAt: string;
}

interface WebSearchData {
  heading: string;
  abstract: string;
  url: string;
  relatedTopics: Array<{ text: string; url: string }>;
}

function renderStepOutput(step: StepResult) {
  if (step.status !== "completed" || !step.output) {
    return (
      <div className="font-mono text-xs text-rose-400">
        {step.error || "Step produced no output"}
      </div>
    );
  }

  if (step.tool === "github" && Array.isArray(step.output)) {
    const repos = step.output as GitHubRepo[];
    return (
      <div className="divide-y divide-[#1f242d] rounded-md border border-[#1f242d] bg-[#0a0c10]">
        {repos.map((repo) => (
          <div
            key={repo.name}
            className="flex items-start justify-between gap-4 px-3 py-2.5 text-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <a
                href={repo.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-mono font-medium text-sky-300 hover:underline"
              >
                {repo.name}
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
              {repo.description && (
                <p className="truncate text-zinc-400">{repo.description}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-zinc-400">
              {repo.language && (
                <span className="rounded bg-[#161b22] px-1.5 py-0.5 text-zinc-300">
                  {repo.language}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Star className="h-3 w-3" />
                {repo.stars.toLocaleString()}
              </span>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (step.tool === "weather" && typeof step.output === "object") {
    const w = step.output as WeatherData;
    return (
      <div className="grid grid-cols-2 gap-2 rounded-md border border-[#1f242d] bg-[#0a0c10] p-3 font-mono text-xs sm:grid-cols-4">
        <div>
          <div className="text-[11px] text-zinc-500">Location</div>
          <div className="text-zinc-100">{w.city}</div>
        </div>
        <div>
          <div className="text-[11px] text-zinc-500">Temperature</div>
          <div className="text-sky-300">{w.temperatureC} °C</div>
        </div>
        <div>
          <div className="text-[11px] text-zinc-500">Humidity</div>
          <div className="text-zinc-200">{w.humidity}%</div>
        </div>
        <div>
          <div className="text-[11px] text-zinc-500">Wind</div>
          <div className="text-zinc-200">{w.windSpeedKmh} km/h</div>
        </div>
      </div>
    );
  }

  if (step.tool === "news" && Array.isArray(step.output)) {
    const articles = step.output as NewsArticle[];
    return (
      <div className="divide-y divide-[#1f242d] rounded-md border border-[#1f242d] bg-[#0a0c10]">
        {articles.map((a, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
            <a
              href={a.url}
              target="_blank"
              rel="noreferrer"
              className="truncate font-medium text-zinc-200 hover:text-sky-300"
            >
              {a.title}
            </a>
            <span className="shrink-0 font-mono text-[11px] text-zinc-500">
              {a.source}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (step.tool === "web_search" && typeof step.output === "object") {
    const s = step.output as WebSearchData;
    return (
      <div className="space-y-2 rounded-md border border-[#1f242d] bg-[#0a0c10] p-3 text-xs">
        <div className="font-mono font-medium text-sky-300">{s.heading}</div>
        <p className="leading-relaxed text-zinc-300">{s.abstract}</p>
        {s.relatedTopics?.length > 0 && (
          <div className="space-y-1 pt-1">
            {s.relatedTopics.map((t, i) => (
              <a
                key={i}
                href={t.url}
                target="_blank"
                rel="noreferrer"
                className="block truncate font-mono text-[11px] text-zinc-400 hover:text-sky-300"
              >
                - {t.text}
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <pre className="overflow-auto rounded-md border border-[#1f242d] bg-[#0a0c10] p-3 font-mono text-xs text-zinc-300">
      {JSON.stringify(step.output, null, 2)}
    </pre>
  );
}

export function RichOutput({ record }: { record: TaskExecutionRecord }) {
  const [rawMode, setRawMode] = useState(false);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
        <span>
          {record.verification.summary} · confidence {record.verification.confidenceScore}% ({record.verification.grade})
        </span>
        <button
          type="button"
          onClick={() => setRawMode((v) => !v)}
          className="rounded border border-[#1f242d] px-2 py-0.5 text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
        >
          {rawMode ? "formatted" : "raw json"}
        </button>
      </div>

      {rawMode ? (
        <pre className="max-h-80 overflow-auto rounded-md border border-[#1f242d] bg-[#0a0c10] p-3 font-mono text-xs text-zinc-300">
          {record.answer}
        </pre>
      ) : (
        <div className="space-y-2">
          {record.stepResults.map((step) => (
            <div key={step.stepId}>{renderStepOutput(step)}</div>
          ))}
        </div>
      )}
    </div>
  );
}
