import type { PlanStep, StepResult } from "@cmdline/shared";
import { executeTool } from "../tools/registry.js";

async function runSingleStep(step: PlanStep): Promise<StepResult> {
  const startedAt = Date.now();
  let retried = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const output = await executeTool(step.tool, step.params);
      return {
        stepId: step.id,
        tool: step.tool,
        status: "completed",
        output,
        durationMs: Date.now() - startedAt,
        retried,
      };
    } catch (err) {
      if (attempt === 0) {
        retried = true;
        continue;
      }
      return {
        stepId: step.id,
        tool: step.tool,
        status: "failed",
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - startedAt,
        retried,
      };
    }
  }

  return {
    stepId: step.id,
    tool: step.tool,
    status: "failed",
    error: "Step exhausted retries",
    durationMs: Date.now() - startedAt,
    retried,
  };
}

export async function executePlan(
  steps: PlanStep[],
  parallel: boolean,
  onStepDone?: (result: StepResult) => void
): Promise<StepResult[]> {
  if (parallel) {
    return Promise.all(
      steps.map(async (step) => {
        const result = await runSingleStep(step);
        onStepDone?.(result);
        return result;
      })
    );
  }

  const results: StepResult[] = [];
  for (const step of steps) {
    const result = await runSingleStep(step);
    results.push(result);
    onStepDone?.(result);
  }
  return results;
}
