import OpenAI from "openai";
import type { TokenUsage } from "@cmdline/shared";
import { env } from "../config/env.js";

const COST_PER_1K_INPUT_USD = 0.00015;
const COST_PER_1K_OUTPUT_USD = 0.0006;

let client: OpenAI | null = null;

export function getLlmClient(): OpenAI | null {
  if (!env.OPENROUTER_API_KEY?.trim()) {
    return null;
  }
  if (!client) {
    client = new OpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: env.OPENROUTER_API_KEY.trim(),
      defaultHeaders: {
        "HTTP-Referer": "https://github.com/goravgumber/cmdline",
        "X-Title": "cmdline",
      },
    });
  }
  return client;
}

export function estimateTokenUsage(promptTokens: number, completionTokens: number): TokenUsage {
  const totalTokens = promptTokens + completionTokens;
  const estimatedCostUsd = Number(
    (
      (promptTokens / 1000) * COST_PER_1K_INPUT_USD +
      (completionTokens / 1000) * COST_PER_1K_OUTPUT_USD
    ).toFixed(6)
  );
  return {
    promptTokens,
    completionTokens,
    totalTokens,
    estimatedCostUsd,
  };
}
