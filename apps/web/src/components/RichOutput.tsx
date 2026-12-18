"use client";

import React from "react";
import type { StepResult, TaskExecutionRecord } from "@cmdline/shared";
import { Star } from "lucide-react";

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
      <div className="space-y-3 border-l-2 border-[#2a2521] pl-4">
        {repos.map((repo) => (
          <div
            key={repo.name}
            className="flex items-start justify-between gap-4 text-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <a
                href={repo.url}
                target="_blank"
                rel="noreferrer"
                className="font-mono font-medium text-[#f09a7e] hover:underline"
              >
                {repo.name}
              </a>
              {repo.description && (
                <p className="truncate text-[#a89f96]">{repo.description}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-[#9b9288]">
              {repo.language && <span>{repo.language}</span>}
              <span className="inline-flex items-center gap-1 text-[#f09a7e]">
                <Star className="h-3 w-3 fill-[#f09a7e]" />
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
      <div className="grid grid-cols-2 gap-4 border-l-2 border-[#2a2521] pl-4 font-mono text-xs sm:grid-cols-4">
        <div>
          <div className="text-[11px] text-[#7c736b]">Location</div>
          <div className="mt-0.5 text-sm font-semibold text-[#f3eee8]">{w.city}</div>
        </div>
        <div>
          <div className="text-[11px] text-[#7c736b]">Temperature</div>
          <div className="mt-0.5 text-sm font-semibold text-[#f09a7e]">{w.temperatureC} °C</div>
        </div>
        <div>
          <div className="text-[11px] text-[#7c736b]">Humidity</div>
          <div className="mt-0.5 text-sm font-semibold text-[#e9e3dc]">{w.humidity}%</div>
        </div>
        <div>
          <div className="text-[11px] text-[#7c736b]">Wind</div>
          <div className="mt-0.5 text-sm font-semibold text-[#e9e3dc]">{w.windSpeedKmh} km/h</div>
        </div>
      </div>
    );
  }

  if (step.tool === "news" && Array.isArray(step.output)) {
    const articles = step.output as NewsArticle[];
    return (
      <div className="space-y-2 border-l-2 border-[#2a2521] pl-4">
        {articles.map((a, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3 text-xs">
            <a
              href={a.url}
              target="_blank"
              rel="noreferrer"
              className="truncate font-medium text-[#e9e3dc] hover:text-[#f09a7e]"
            >
              {a.title}
            </a>
            <span className="shrink-0 font-mono text-[11px] text-[#7c736b]">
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
      <div className="space-y-2 border-l-2 border-[#2a2521] pl-4 text-xs">
        <div className="font-mono font-medium text-[#f09a7e]">{s.heading}</div>
        <p className="leading-relaxed text-[#cfc7be]">{s.abstract}</p>
        {s.relatedTopics?.length > 0 && (
          <div className="space-y-1 pt-1">
            {s.relatedTopics.map((t, i) => (
              <a
                key={i}
                href={t.url}
                target="_blank"
                rel="noreferrer"
                className="block truncate font-mono text-[11px] text-[#8d847b] hover:text-[#f09a7e]"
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
    <pre className="overflow-auto border-l-2 border-[#2a2521] pl-4 font-mono text-xs text-[#cfc7be]">
      {JSON.stringify(step.output, null, 2)}
    </pre>
  );
}

export function RichOutput({
  record,
  rawMode,
}: {
  record: TaskExecutionRecord;
  rawMode: boolean;
}) {
  if (rawMode) {
    return (
      <pre className="max-h-80 overflow-auto rounded-md border border-[#24201c] bg-[#12100e] p-3 font-mono text-xs text-[#cfc7be]">
        {record.answer}
      </pre>
    );
  }

  return (
    <div className="space-y-3">
      {record.stepResults.map((step) => (
        <div key={step.stepId}>{renderStepOutput(step)}</div>
      ))}
    </div>
  );
}
