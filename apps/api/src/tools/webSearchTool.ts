export interface WebSearchResult {
  heading: string;
  abstract: string;
  url: string;
  relatedTopics: Array<{ text: string; url: string }>;
}

async function searchWikipedia(query: string): Promise<WebSearchResult | null> {
  const cleaned = query
    .replace(/^(who is|what is|tell me about|explain|define)\s+/i, "")
    .trim();
  const searchTerm = cleaned || query;

  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchTerm)}&srlimit=3&format=json&origin=*`;
  const searchRes = await fetch(searchUrl, {
    headers: { "User-Agent": "cmdline-ops-agent" },
    signal: AbortSignal.timeout(8000),
  });
  if (!searchRes.ok) return null;

  const searchData = (await searchRes.json()) as {
    query?: { search?: Array<{ title: string; snippet: string }> };
  };
  const hits = searchData.query?.search ?? [];
  if (hits.length === 0) return null;

  const topTitle = hits[0].title;
  const summaryRes = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/ /g, "_"))}`,
    { headers: { "User-Agent": "cmdline-ops-agent" }, signal: AbortSignal.timeout(8000) }
  );

  let extract = hits[0].snippet.replace(/<[^>]+>/g, "");
  let pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(topTitle.replace(/ /g, "_"))}`;

  if (summaryRes.ok) {
    const summaryData = (await summaryRes.json()) as {
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    if (summaryData.extract) extract = summaryData.extract;
    if (summaryData.content_urls?.desktop?.page) pageUrl = summaryData.content_urls.desktop.page;
  }

  return {
    heading: topTitle,
    abstract: extract,
    url: pageUrl,
    relatedTopics: hits.slice(1).map((h) => ({
      text: h.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}`,
    })),
  };
}

export async function runWebSearchTool(params: Record<string, unknown>): Promise<WebSearchResult> {
  const query = String(params.query ?? "").trim();
  if (!query) {
    throw new Error("Search query is empty");
  }

  let data: {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  } = {};

  try {
    const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(ddgUrl, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const text = await res.text();
      if (text.trim()) {
        data = JSON.parse(text);
      }
    }
  } catch {
    // DuckDuckGo may return empty 202 or timeout from cloud IPs; fall through to Wikipedia.
  }

  if (data.AbstractText) {
    const relatedTopics = (data.RelatedTopics ?? [])
      .filter((t) => t.Text && t.FirstURL)
      .slice(0, 4)
      .map((t) => ({ text: t.Text!, url: t.FirstURL! }));

    return {
      heading: data.Heading || query,
      abstract: data.AbstractText,
      url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
      relatedTopics,
    };
  }

  const wiki = await searchWikipedia(query);
  if (wiki) {
    return wiki;
  }

  return {
    heading: data.Heading || query,
    abstract: "No instant summary available; see related links.",
    url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
    relatedTopics: (data.RelatedTopics ?? [])
      .filter((t) => t.Text && t.FirstURL)
      .slice(0, 4)
      .map((t) => ({ text: t.Text!, url: t.FirstURL! })),
  };
}
