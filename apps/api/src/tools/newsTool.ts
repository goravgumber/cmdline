import { env } from "../config/env.js";

export interface NewsArticle {
  title: string;
  source: string;
  url: string;
  publishedAt: string;
}

export async function runNewsTool(params: Record<string, unknown>): Promise<NewsArticle[]> {
  const query = String(params.query ?? "technology").trim();
  const limit = Math.min(Number(params.limit ?? 5), 10);
  const apiKey = env.NEWSAPI_KEY?.trim();

  if (!apiKey) {
    // Hacker News Algolia API fallback when NEWSAPI_KEY is not configured.
    const hnUrl = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${limit}`;
    const res = await fetch(hnUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      throw new Error(`Hacker News search returned ${res.status}`);
    }
    const data = (await res.json()) as {
      hits?: Array<{ title: string; url: string | null; objectID: string; created_at: string }>;
    };
    return (data.hits ?? []).map((h) => ({
      title: h.title,
      source: "Hacker News",
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      publishedAt: h.created_at,
    }));
  }

  const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}&pageSize=${limit}&sortBy=publishedAt&apiKey=${apiKey}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`NewsAPI returned ${res.status}`);
  }
  const data = (await res.json()) as {
    articles?: Array<{
      title: string;
      source: { name: string };
      url: string;
      publishedAt: string;
    }>;
  };
  return (data.articles ?? []).map((a) => ({
    title: a.title,
    source: a.source?.name ?? "Unknown",
    url: a.url,
    publishedAt: a.publishedAt,
  }));
}
