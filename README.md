# cmdline

A command-driven AI operations workspace built with **Next.js**, **Express**, **TypeScript**, and **MongoDB**. It converts natural-language prompts into structured multi-step tool executions with live streaming, confidence scoring, and an offline-first response cache.

> **Prototype Note:** `cmdline` is an active engineering prototype. It currently integrates Weather, GitHub, News, and Web Search tools to demonstrate the multi-agent orchestration and offline caching architecture. At scale, the same tool-registry contract can be extended to internal microservices, cloud CLIs, and broader web indexing.

![cmdline workspace](docs/screenshots/workspace.png)

## Multi-Agent Task Flow

Every command moves through a deterministic state machine before reaching the terminal:

| Stage | Component | Input | Output / Transition | Failure / Fallback Behavior |
| :--- | :--- | :--- | :--- | :--- |
| 1. Validation | `RunTaskRequestSchema` | Raw prompt & flags | Validated payload (`useCache`, `offlineOnly`, `parallel`) | Returns HTTP `400` with field errors |
| 2. Cache Lookup | `OfflineCacheService` | Normalized prompt key | **Hit:** Returns stored record from L1 (LRU) or L2 (MongoDB) in ~0 ms | **Miss:** Proceeds to Offline Guard |
| 3. Offline Guard | `orchestrator.ts` | `offlineOnly` flag | Allows live execution when `offlineOnly` is `false` | Returns HTTP `503` if `offlineOnly: true` on a cache miss |
| 4. Planning | `planner.ts` | User prompt | `ExecutionPlan` with 1–3 typed tool steps (Zod-validated) | Falls back to deterministic intent routing if no LLM key is set |
| 5. Execution | `executor.ts` | `ExecutionPlan.steps` | `StepResult[]` with per-step latency and retry metadata | Retries each failed step once before marking `failed` |
| 6. Verification | `verifier.ts` | `StepResult[]` | Confidence score (`0–100`), grade (`A–F`), and final summary | Deducts points for retries or partial step failures |
| 7. Persistence | `TaskRun` + `CacheEntry` | Completed `TaskExecutionRecord` | Saves to MongoDB (or in-memory store) and warms L1/L2 cache | Streams `completed` event over SSE to the UI |

## Interactive Reference

<details>
<summary><strong>Built-in Terminal Slash Commands & Shortcuts</strong></summary>

| Command / Key | Action |
| :--- | :--- |
| `/help` | List all available slash commands in the terminal |
| `/offline on` \| `/offline off` | Toggle offline-only mode (serves only cached prompts) |
| `/cache stats` | Display L1 memory and L2 persistent cache entry counts |
| `/cache clear` | Clear both in-memory and MongoDB caches |
| `/history` | Print recent command executions in the transcript |
| `/export` | Download the active execution report as a Markdown file |
| `/clear` or `Ctrl+L` | Clear the terminal transcript |
| `Ctrl+K` / `Cmd+K` | Open the Command Palette |
| `Tab` | Autocomplete slash commands |

</details>

<details>
<summary><strong>Tech Stack & Monorepo Structure</strong></summary>

- **Frontend (`apps/web`)**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, plus same-origin serverless `/api/*` route handlers for standalone Vercel deployments.
- **Backend (`apps/api`)**: Node.js, Express, TypeScript, Mongoose, Zod, `lru-cache`, OpenAI SDK (OpenRouter).
- **Shared (`packages/shared`)**: Shared Zod schemas and TypeScript interfaces.
- **Database**: MongoDB 7 (with automatic in-memory fallback when `MONGODB_URI` is omitted).
- **Testing**: Vitest and Supertest.

</details>

<details>
<summary><strong>Quick Start (Local & Docker)</strong></summary>

1. Install workspace dependencies:
   ```bash
   npm install
   ```
2. Start MongoDB (optional — skips cleanly to in-memory mode if not running):
   ```bash
   docker compose up -d
   ```
3. Configure environment files:
   ```bash
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env.local
   ```
4. Build shared contracts and start both apps:
   ```bash
   npm run build --workspace=packages/shared
   npm run dev --workspace=apps/api
   npm run dev --workspace=apps/web
   ```
5. Run automated tests:
   ```bash
   npm test
   ```

</details>

## Documentation

- [System Architecture](docs/architecture.md)
- [Offline Caching](docs/caching.md)
- [API Reference](docs/api.md)
- [Contributing Guide](CONTRIBUTING.md)

## License

MIT — see [LICENSE](LICENSE).
