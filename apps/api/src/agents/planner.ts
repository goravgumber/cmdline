import { zodResponseFormat } from "openai/helpers/zod";
import { ExecutionPlanSchema, type ExecutionPlan, type TokenUsage } from "@cmdline/shared";
import { env } from "../config/env.js";
import { estimateTokenUsage, getLlmClient } from "../llm/client.js";

export interface PlanOutput {
  plan: ExecutionPlan;
  usage: TokenUsage;
}

function buildFallbackPlan(prompt: string): ExecutionPlan {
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
        params: { query: clause.replace(/news|headlines|latest/gi, "").trim() || "software engineering", limit: 5 },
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

  return {
    intent: prompt.slice(0, 120),
    steps: steps.slice(0, 4),
  };
}

export async function planTask(prompt: string): Promise<PlanOutput> {
  const client = getLlmClient();
  if (!client) {
    return {
      plan: buildFallbackPlan(prompt),
      usage: estimateTokenUsage(0, 0),
    };
  }

  try {
    const completion = await client.chat.completions.create({
      model: env.OPENROUTER_MODEL,
      messages: [
        {
          role: "system",
          content:
            "You are a task planner for an operations CLI. Break the user request into 1 to 3 concrete tool steps using: github, weather, news, web_search, or direct_answer.",
        },
        { role: "user", content: prompt },
      ],
      response_format: zodResponseFormat(ExecutionPlanSchema, "execution_plan"),
    });

    const raw = completion.choices[0]?.message?.content;
    const usage = estimateTokenUsage(
      completion.usage?.prompt_tokens ?? 0,
      completion.usage?.completion_tokens ?? 0
    );

    if (!raw) {
      return { plan: buildFallbackPlan(prompt), usage };
    }

    const parsed = ExecutionPlanSchema.parse(JSON.parse(raw));
    return { plan: parsed, usage };
  } catch {
    return {
      plan: buildFallbackPlan(prompt),
      usage: estimateTokenUsage(0, 0),
    };
  }
}
