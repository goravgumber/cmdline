"use client";

import React from "react";
import type { TaskExecutionRecord } from "@cmdline/shared";
import { CheckCircle2, CircleDot, SkipForward, XCircle } from "lucide-react";

interface StageRowProps {
  index: number;
  title: string;
  subtitle: string;
  state: "done" | "skipped" | "failed" | "active";
  detail?: React.ReactNode;
  isLast?: boolean;
}

function StageRow({ index, title, subtitle, state, detail, isLast }: StageRowProps) {
  const Icon =
    state === "done"
      ? CheckCircle2
      : state === "failed"
      ? XCircle
      : state === "skipped"
      ? SkipForward
      : CircleDot;

  const iconColor =
    state === "done"
      ? "text-[#f09a7e]"
      : state === "failed"
      ? "text-rose-400"
      : state === "skipped"
      ? "text-[#696059]"
      : "text-[#d9a659]";

  return (
    <div className="relative flex gap-3 pb-4">
      {!isLast && (
        <span className="absolute left-[7px] top-5 h-[calc(100%-14px)] w-px bg-[#26221e]" />
      )}
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-medium text-[#e9e3dc]">
            {index}. {title}
          </span>
          <span className="font-mono text-[10px] uppercase text-[#7c736b]">{state}</span>
        </div>
        <div className="font-mono text-[11px] text-[#9b9288]">{subtitle}</div>
        {detail && <div className="pt-1">{detail}</div>}
      </div>
    </div>
  );
}

export function PipelineTrace({ record }: { record: TaskExecutionRecord }) {
  const isCacheHit = record.cache.hit;

  return (
    <div className="space-y-1">
      <StageRow
        index={1}
        title="Cache Lookup"
        subtitle={
          isCacheHit
            ? `HIT (${record.cache.tier}) · key "${record.cache.normalizedKey}"`
            : `MISS · key "${record.cache.normalizedKey}"`
        }
        state="done"
      />

      <StageRow
        index={2}
        title="Planner Agent"
        subtitle={
          isCacheHit
            ? "Bypassed (served directly from cache)"
            : `Planned ${record.plan.steps.length} step(s) for intent`
        }
        state={isCacheHit ? "skipped" : "done"}
        detail={
          !isCacheHit && (
            <div className="space-y-1 rounded border border-[#24201c] bg-[#141210] p-2 font-mono text-[10px] text-[#a89f96]">
              {record.plan.steps.map((s) => (
                <div key={s.id} className="truncate">
                  {s.id}: {s.tool}({JSON.stringify(s.params)})
                </div>
              ))}
            </div>
          )
        }
      />

      <StageRow
        index={3}
        title="Executor Agent"
        subtitle={
          isCacheHit
            ? "Bypassed (no outbound tool calls)"
            : `Ran ${record.stepResults.length} tool call(s)`
        }
        state={
          isCacheHit
            ? "skipped"
            : record.stepResults.every((s) => s.status === "completed")
            ? "done"
            : "failed"
        }
        detail={
          !isCacheHit && (
            <div className="space-y-1">
              {record.stepResults.map((s) => (
                <div
                  key={s.stepId}
                  className="flex items-center justify-between rounded border border-[#24201c] bg-[#141210] px-2 py-1 font-mono text-[10px]"
                >
                  <span className={s.status === "completed" ? "text-[#e9e3dc]" : "text-rose-400"}>
                    {s.tool} · {s.status}
                  </span>
                  <span className="text-[#7c736b]">{s.durationMs} ms</span>
                </div>
              ))}
            </div>
          )
        }
      />

      <StageRow
        index={4}
        title="Verifier Agent"
        subtitle={
          isCacheHit
            ? `Verified cached grade ${record.verification.grade} (${record.verification.confidenceScore}%)`
            : `${record.verification.summary} · ${record.verification.confidenceScore}% (Grade ${record.verification.grade})`
        }
        state={record.verification.passed ? "done" : "failed"}
      />

      <StageRow
        index={5}
        title="Session & Cache Store"
        subtitle={
          record.status === "completed"
            ? "Saved to session scrollback & offline cache"
            : "Recorded failed execution in scrollback"
        }
        state="done"
        isLast
      />
    </div>
  );
}
