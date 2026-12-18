import { Schema, model, type Document } from "mongoose";
import type { TaskExecutionRecord } from "@cmdline/shared";

export interface ITaskRun extends Omit<TaskExecutionRecord, "id">, Document {}

const TaskRunSchema = new Schema<ITaskRun>(
  {
    sessionId: { type: String, required: true, index: true },
    prompt: { type: String, required: true },
    normalizedPrompt: { type: String, required: true, index: true },
    status: { type: String, enum: ["completed", "failed"], required: true },
    plan: { type: Schema.Types.Mixed, required: true },
    stepResults: { type: Schema.Types.Mixed, default: [] },
    answer: { type: String, required: true },
    verification: { type: Schema.Types.Mixed, required: true },
    cache: { type: Schema.Types.Mixed, required: true },
    usage: { type: Schema.Types.Mixed, required: true },
    executionTimeMs: { type: Number, required: true },
  },
  { timestamps: true }
);

export const TaskRun = model<ITaskRun>("TaskRun", TaskRunSchema);
