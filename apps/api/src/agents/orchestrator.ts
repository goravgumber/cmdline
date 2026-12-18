import crypto from "node:crypto";
import type { RunTaskRequest, StreamEvent, TaskExecutionRecord, TokenUsage } from "@cmdline/shared";
import { normalizePrompt, offlineCache } from "../cache/offlineCache.js";
import { isDatabaseConnected } from "../db/connection.js";
import { TaskRun } from "../db/models/TaskRun.js";
import { executePlan } from "./executor.js";
import { planTask } from "./planner.js";
import { verifyAndSummarize } from "./verifier.js";

const inMemoryHistory: TaskExecutionRecord[] = [];

function mergeUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    completionTokens: a.completionTokens + b.completionTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    estimatedCostUsd: Number((a.estimatedCostUsd + b.estimatedCostUsd).toFixed(6)),
  };
}

async function persistTaskRun(record: TaskExecutionRecord): Promise<void> {
  if (isDatabaseConnected()) {
    await TaskRun.create({
      sessionId: record.sessionId,
      prompt: record.prompt,
      normalizedPrompt: record.normalizedPrompt,
      status: record.status,
      plan: record.plan,
      stepResults: record.stepResults,
      answer: record.answer,
      verification: record.verification,
      cache: record.cache,
      usage: record.usage,
      executionTimeMs: record.executionTimeMs,
    });
    return;
  }

  inMemoryHistory.unshift(record);
  if (inMemoryHistory.length > 50) {
    inMemoryHistory.pop();
  }
}

export async function getTaskHistory(limit = 20): Promise<TaskExecutionRecord[]> {
  if (isDatabaseConnected()) {
    const docs = await TaskRun.find().sort({ createdAt: -1 }).limit(limit).lean();
    return docs.map((d) => ({
      id: String(d._id),
      sessionId: d.sessionId,
      prompt: d.prompt,
      normalizedPrompt: d.normalizedPrompt,
      status: d.status,
      plan: d.plan,
      stepResults: d.stepResults,
      answer: d.answer,
      verification: d.verification,
      cache: d.cache,
      usage: d.usage,
      executionTimeMs: d.executionTimeMs,
      createdAt: d.createdAt ? new Date(d.createdAt as unknown as string).toISOString() : new Date().toISOString(),
    }));
  }

  return inMemoryHistory.slice(0, limit);
}

export async function runTaskPipeline(
  input: RunTaskRequest,
  onEvent?: (event: StreamEvent) => void
): Promise<TaskExecutionRecord> {
  const startedAt = Date.now();
  const sessionId = input.sessionId || crypto.randomUUID();
  const normalized = normalizePrompt(input.prompt);

  if (input.useCache) {
    const cached = await offlineCache.get(input.prompt);
    if (cached) {
      const cachedRecord: TaskExecutionRecord = {
        ...cached.record,
        id: crypto.randomUUID(),
        sessionId,
        cache: {
          hit: true,
          tier: cached.tier,
          offline: true,
          normalizedKey: normalized,
        },
        executionTimeMs: Date.now() - startedAt,
        createdAt: new Date().toISOString(),
      };
      onEvent?.({ type: "completed", message: `Served from ${cached.tier} cache`, data: cachedRecord });
      return cachedRecord;
    }
  }

  if (input.offlineOnly) {
    throw new Error("Offline mode enabled and no cached answer exists for this prompt.");
  }

  onEvent?.({ type: "planning", message: "Analyzing prompt and building execution plan..." });
  const { plan, usage: planUsage } = await planTask(input.prompt);

  onEvent?.({ type: "executing", message: `Executing ${plan.steps.length} step(s)...`, data: plan });
  const stepResults = await executePlan(plan.steps, input.parallel, (stepResult) => {
    onEvent?.({ type: "step_done", message: `Step ${stepResult.stepId} (${stepResult.tool}): ${stepResult.status}`, data: stepResult });
  });

  onEvent?.({ type: "verifying", message: "Verifying outputs and calculating confidence..." });
  const { verification, answer, usage: verifyUsage } = await verifyAndSummarize(input.prompt, stepResults);

  const record: TaskExecutionRecord = {
    id: crypto.randomUUID(),
    sessionId,
    prompt: input.prompt,
    normalizedPrompt: normalized,
    status: verification.passed ? "completed" : "failed",
    plan,
    stepResults,
    answer,
    verification,
    cache: {
      hit: false,
      tier: "none",
      offline: false,
      normalizedKey: normalized,
    },
    usage: mergeUsage(planUsage, verifyUsage),
    executionTimeMs: Date.now() - startedAt,
    createdAt: new Date().toISOString(),
  };

  if (record.status === "completed") {
    await offlineCache.set(input.prompt, record);
  }
  await persistTaskRun(record);

  onEvent?.({ type: "completed", message: "Task completed", data: record });
  return record;
}
