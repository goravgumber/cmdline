import { env } from "../config/env.js";

export interface GitHubRepoSummary {
  name: string;
  description: string | null;
  stars: number;
  language: string | null;
  url: string;
}

export async function runGithubTool(params: Record<string, unknown>): Promise<GitHubRepoSummary[]> {
  const query = String(params.query ?? "typescript").trim();
  const limit = Math.min(Number(params.limit ?? 5), 10);

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "cmdline-ops-agent",
  };
  if (env.GITHUB_TOKEN?.trim()) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN.trim()}`;
  }

  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${limit}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });

  if (!res.ok) {
    throw new Error(`GitHub API returned ${res.status}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      full_name: string;
      description: string | null;
      stargazers_count: number;
      language: string | null;
      html_url: string;
    }>;
  };

  return (data.items ?? []).map((item) => ({
    name: item.full_name,
    description: item.description,
    stars: item.stargazers_count,
    language: item.language,
    url: item.html_url,
  }));
}
