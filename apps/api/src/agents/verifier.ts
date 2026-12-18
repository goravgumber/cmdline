import type { StepResult, TokenUsage, VerificationResult } from "@cmdline/shared";
import { env } from "../config/env.js";
import { estimateTokenUsage, getLlmClient } from "../llm/client.js";

function gradeFromScore(score: number): VerificationResult["grade"] {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}

function formatFallbackAnswer(prompt: string, results: StepResult[]): string {
  const completed = results.filter((r) => r.status === "completed");
  if (completed.length === 0) {
    const errors = results.map((r) => `${r.tool}: ${r.error ?? "failed"}`).join("; ");
    return `Unable to complete "${prompt}". Errors: ${errors}`;
  }

  return completed
    .map((r) => `[${r.tool}]\n${JSON.stringify(r.output, null, 2)}`)
    .join("\n\n");
}

export async function verifyAndSummarize(
  prompt: string,
  results: StepResult[]
): Promise<{ verification: VerificationResult; answer: string; usage: TokenUsage }> {
  const completedCount = results.filter((r) => r.status === "completed").length;
  const retriedCount = results.filter((r) => r.retried).length;
  const ratio = results.length > 0 ? completedCount / results.length : 0;

  let score = Math.round(ratio * 100) - retriedCount * 5;
  score = Math.max(0, Math.min(100, score));

  const notes: string[] = [];
  if (retriedCount > 0) {
    notes.push(`${retriedCount} step(s) required a retry.`);
  }
  if (completedCount < results.length) {
    notes.push(`${results.length - completedCount} step(s) failed.`);
  }

  const verification: VerificationResult = {
    passed: completedCount > 0,
    confidenceScore: score,
    grade: gradeFromScore(score),
    summary: `${completedCount}/${results.length} steps completed`,
    notes,
  };

  const client = getLlmClient();
  if (!client || completedCount === 0) {
    return {
      verification,
      answer: formatFallbackAnswer(prompt, results),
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
            "Summarize the tool outputs into a concise, accurate terminal-friendly answer. Cite concrete numbers or links from the data without inventing anything.",
        },
        {
          role: "user",
          content: `Prompt: ${prompt}\n\nTool outputs:\n${JSON.stringify(results, null, 2)}`,
        },
      ],
    });

    const usage = estimateTokenUsage(
      completion.usage?.prompt_tokens ?? 0,
      completion.usage?.completion_tokens ?? 0
    );
    const answer = completion.choices[0]?.message?.content?.trim() || formatFallbackAnswer(prompt, results);
    return { verification, answer, usage };
  } catch {
    return {
      verification,
      answer: formatFallbackAnswer(prompt, results),
      usage: estimateTokenUsage(0, 0),
    };
  }
}
