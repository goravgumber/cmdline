export interface WebSearchResult {
  heading: string;
  abstract: string;
  url: string;
  relatedTopics: Array<{ text: string; url: string }>;
}

export async function runWebSearchTool(params: Record<string, unknown>): Promise<WebSearchResult> {
  const query = String(params.query ?? "").trim();
  if (!query) {
    throw new Error("Search query is empty");
  }

  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Web search returned ${res.status}`);
  }

  const data = (await res.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  };

  const relatedTopics = (data.RelatedTopics ?? [])
    .filter((t) => t.Text && t.FirstURL)
    .slice(0, 4)
    .map((t) => ({ text: t.Text!, url: t.FirstURL! }));

  return {
    heading: data.Heading || query,
    abstract: data.AbstractText || "No instant summary available; see related links.",
    url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
    relatedTopics,
  };
}
