# API Reference

Base URL: `http://localhost:4000/api`

## Endpoints

### `GET /health`
Returns service health, database connection mode (`connected` or `in-memory-fallback`), and cache entry counts.

### `POST /tasks`
Executes a command synchronously and returns a `TaskExecutionRecord`.

Request body:
```json
{
  "prompt": "Search GitHub repos for fastify",
  "useCache": true,
  "offlineOnly": false,
  "parallel": true
}
```

### `POST /tasks/stream`
Executes the same pipeline over Server-Sent Events (`text/event-stream`), emitting `planning`, `executing`, `step_done`, `verifying`, and `completed` events.

### `GET /history?limit=20`
Returns recent `TaskRun` records ordered by newest first (max 50).

### `GET /cache/stats`
Returns `{ "memoryEntries": number, "persistentEntries": number }`.

### `GET /cache/entries?limit=20`
Returns cached prompt keys and metadata (`normalizedKey`, `prompt`, `hitCount`, `createdAt`) for offline inspection.

### `DELETE /cache`
Clears both the L1 LRU memory cache and L2 MongoDB `CacheEntry` collection.
