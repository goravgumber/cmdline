import type { ToolName } from "@cmdline/shared";
import { runGithubTool } from "./githubTool.js";
import { runNewsTool } from "./newsTool.js";
import { runWeatherTool } from "./weatherTool.js";
import { runWebSearchTool } from "./webSearchTool.js";

export async function executeTool(
  tool: ToolName,
  params: Record<string, unknown>
): Promise<unknown> {
  switch (tool) {
    case "github":
      return runGithubTool(params);
    case "weather":
      return runWeatherTool(params);
    case "news":
      return runNewsTool(params);
    case "web_search":
      return runWebSearchTool(params);
    case "direct_answer":
      return { note: String(params.answer ?? params.query ?? "Handled directly.") };
  }
}
