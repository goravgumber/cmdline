import { z } from "zod";

export const ToolNameSchema = z.enum([
  "github",
  "weather",
  "news",
  "web_search",
  "direct_answer",
]);

export type ToolName = z.infer<typeof ToolNameSchema>;

export const PlanStepSchema = z.object({
  id: z.string(),
  tool: ToolNameSchema,
  description: z.string(),
  params: z.record(z.unknown()).default({}),
});

export type PlanStep = z.infer<typeof PlanStepSchema>;

export const ExecutionPlanSchema = z.object({
  intent: z.string(),
  steps: z.array(PlanStepSchema).min(1),
});

export type ExecutionPlan = z.infer<typeof ExecutionPlanSchema>;

export const StepResultSchema = z.object({
  stepId: z.string(),
  tool: ToolNameSchema,
  status: z.enum(["completed", "failed", "skipped"]),
  output: z.unknown().optional(),
  error: z.string().optional(),
  durationMs: z.number(),
  retried: z.boolean().default(false),
});

export type StepResult = z.infer<typeof StepResultSchema>;

export const VerificationResultSchema = z.object({
  passed: z.boolean(),
  confidenceScore: z.number().min(0).max(100),
  grade: z.enum(["A", "B", "C", "D", "F"]),
  summary: z.string(),
  notes: z.array(z.string()).default([]),
});

export type VerificationResult = z.infer<typeof VerificationResultSchema>;

export const CacheMetadataSchema = z.object({
  hit: z.boolean(),
  tier: z.enum(["memory", "mongodb", "none"]),
  offline: z.boolean(),
  normalizedKey: z.string(),
});

export type CacheMetadata = z.infer<typeof CacheMetadataSchema>;

export const TokenUsageSchema = z.object({
  promptTokens: z.number().default(0),
  completionTokens: z.number().default(0),
  totalTokens: z.number().default(0),
  estimatedCostUsd: z.number().default(0),
});

export type TokenUsage = z.infer<typeof TokenUsageSchema>;

export const RunTaskRequestSchema = z.object({
  prompt: z.string().trim().min(1, "Command prompt is required").max(2000),
  sessionId: z.string().trim().optional(),
  useCache: z.boolean().default(true),
  offlineOnly: z.boolean().default(false),
  parallel: z.boolean().default(true),
});

export type RunTaskRequest = z.infer<typeof RunTaskRequestSchema>;

export interface TaskExecutionRecord {
  id: string;
  sessionId: string;
  prompt: string;
  normalizedPrompt: string;
  status: "completed" | "failed";
  plan: ExecutionPlan;
  stepResults: StepResult[];
  answer: string;
  verification: VerificationResult;
  cache: CacheMetadata;
  usage: TokenUsage;
  executionTimeMs: number;
  createdAt: string;
}

export interface StreamEvent {
  type: "planning" | "executing" | "step_done" | "verifying" | "completed" | "error";
  message: string;
  data?: unknown;
}
