# Offline-First Caching

`cmdline` uses a two-tier cache (`apps/api/src/cache/offlineCache.ts`) so repeated questions return instantaneously without calling external APIs or LLMs.

## How It Works

1. **Prompt Normalization**: Prompts are trimmed, lowercased, and collapsed to single spaces (`"  Check   WEATHER in Jaipur "` and `"check weather in jaipur"` map to the same key).
2. **L1 Cache (In-Memory LRU)**: Powered by `lru-cache` (max 500 entries, 15-minute TTL). Serves hot queries in sub-millisecond time.
3. **L2 Cache (MongoDB `CacheEntry`)**: Persists completed responses across server restarts with a 24-hour TTL index (`expiresAt`) and tracks `hitCount`.
4. **Fallback Store**: When `MONGODB_URI` is not configured or MongoDB is unreachable, `OfflineCacheService` keeps an in-memory map so local development and tests still support offline hits.

## Offline Mode

Setting `offlineOnly: true` in the request (or toggling **Offline Mode: ON** in the UI) guarantees zero outbound network calls:
- **Cache Hit**: Returns the stored response with `cache.hit = true` and `cache.offline = true`.
- **Cache Miss**: Fails fast with HTTP `503` and an explicit message rather than falling back to the internet.
