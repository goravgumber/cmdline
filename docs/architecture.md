# Architecture

`cmdline` is organized as a TypeScript monorepo with clear boundaries between shared contracts, backend orchestration, and the frontend workspace.

## Monorepo Layout

```text
cmdline/
├── apps/
│   ├── api/                 # Express + TypeScript + MongoDB backend
│   │   ├── src/agents/      # Planner, Executor, Verifier, Orchestrator
│   │   ├── src/cache/       # Two-tier L1 LRU + L2 MongoDB offline cache
│   │   ├── src/db/          # Mongoose connection and models
│   │   ├── src/llm/         # OpenRouter-compatible OpenAI client
│   │   ├── src/tools/       # GitHub, Weather, News, Web Search integrations
│   │   └── src/routes/      # REST and SSE endpoints
│   └── web/                 # Next.js App Router + TypeScript + Tailwind UI
└── packages/
    └── shared/              # Zod schemas and shared TypeScript types
```

## Execution Lifecycle

When a command is submitted to `POST /api/tasks` or `POST /api/tasks/stream`:

1. **Validation**: The payload is validated against `RunTaskRequestSchema` from `@cmdline/shared`.
2. **Cache Lookup**: `OfflineCacheService` normalizes the prompt and checks L1 (in-memory LRU) and L2 (MongoDB `CacheEntry`). On a hit, the response is returned immediately without network calls.
3. **Offline Guard**: If `offlineOnly` is `true` and no cache entry exists, the API returns `503` instead of making outbound requests.
4. **Planning (`planner.ts`)**: Generates an `ExecutionPlan` with 1-3 tool steps using structured Zod output via OpenRouter, or falls back to deterministic intent routing when no LLM key is configured.
5. **Execution (`executor.ts`)**: Runs the planned tool steps in parallel (or sequentially) with one automatic retry per step on transient failure.
6. **Verification (`verifier.ts`)**: Scores the run (`0-100`, grade `A-F`) based on step completion and retries, then formats or summarizes the final answer.
7. **Persistence**: Completed results are written to both `OfflineCacheService` and the `TaskRun` MongoDB collection.
