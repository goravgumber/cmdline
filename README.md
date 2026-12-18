# cmdline

A command-driven AI operations workspace built with **Next.js**, **Express**, **TypeScript**, and **MongoDB**. It converts single and multi-clause natural-language prompts into structured tool executions with live streaming, a 5-stage visual pipeline trace, persistent multi-tab sessions, and an offline-first response cache.

**Live Workspace:** [https://cmdline-goravgumber.vercel.app](https://cmdline-goravgumber.vercel.app)

> **Prototype Note:** `cmdline` is an active engineering prototype. It currently integrates GitHub, Weather (OpenWeather / Open-Meteo), News (NewsAPI / Hacker News), and Web Search (DuckDuckGo + Wikipedia fallback) to demonstrate multi-agent orchestration and offline caching. At scale, the same tool-registry contract can be extended to internal microservices, cloud CLIs, and broader web indexing.

![cmdline workspace](docs/screenshots/workspace.png)

## Key Capabilities

- **Visual 5-Stage Pipeline Trace**: The default Inspector panel traces every command through `Cache Lookup -> Planner Agent -> Executor Agent -> Verifier Agent -> Session & Cache Store`, with inline stage breadcrumbs directly in the terminal.
- **Multi-Clause Execution**: Splits compound prompts (joined with `and`, `&`, `then`, or `;`) into parallel tool steps.
- **Three-Tier Offline Cache**: Combines a browser `localStorage` cache (L0), an in-memory LRU cache (L1), and persistent MongoDB storage (L2) so repeated queries return in ~0 ms without outbound requests.
- **Persistent Multi-Tab Sessions**: Saves open tabs, per-tab scrollback ring buffers, command history, and offline mode across page refreshes.
- **Interactive Slash Menu & Palette**: Typing `/` opens a keyboard-navigable command menu (`↑`/`↓`, `Tab`, `Enter`, `Esc`); `Ctrl+K` opens the Command Palette.

## Multi-Agent Task Flow

| Stage | Component | Input | Output / Transition | Failure / Fallback Behavior |
| :--- | :--- | :--- | :--- | :--- |
| 1. Validation | `RunTaskRequestSchema` | Raw prompt & flags | Validated payload (`useCache`, `offlineOnly`, `parallel`) | Returns HTTP `400` with field errors |
| 2. Cache Lookup | `sessionStore` + `OfflineCacheService` | Normalized prompt key | **Hit:** Returns stored record from L0/L1/L2 in ~0 ms | **Miss:** Proceeds to Offline Guard |
| 3. Offline Guard | `orchestrator.ts` | `offlineOnly` flag | Allows live execution when `offlineOnly` is `false` | Returns HTTP `503` if `offlineOnly: true` on a cache miss |
| 4. Planning | `planner.ts` | User prompt | `ExecutionPlan` with 1–4 typed tool steps (Zod-validated) | Splits compound clauses via deterministic intent router if no LLM key is set |
| 5. Execution | `executor.ts` | `ExecutionPlan.steps` | `StepResult[]` with per-step latency and retry metadata | Retries each failed step once; `web_search` falls back to Wikipedia on empty DuckDuckGo responses |
| 6. Verification | `verifier.ts` | `StepResult[]` | Confidence score (`0–100`), grade (`A–F`), and final summary | Deducts points for retries or partial step failures |
| 7. Persistence | `TaskRun` + `CacheEntry` + `sessionStore` | Completed `TaskExecutionRecord` | Saves to MongoDB (or in-memory store), warms L0/L1/L2 cache, and updates tab scrollback | Streams `completed` event over SSE to the UI |

## Interactive Reference

<details>
<summary><strong>Built-in Slash Commands & Keyboard Shortcuts</strong></summary>

| Command / Key | Action |
| :--- | :--- |
| `/` | Open inline slash-command autocomplete menu (`↑`/`↓`, `Tab`, `Enter`, `Esc`) |
| `/help` | List all available slash commands in the terminal |
| `/offline on` \| `/offline off` | Toggle offline-only mode (serves only cached prompts) |
| `/cache stats` | Display browser, memory, and persistent cache entry counts |
| `/cache clear` | Clear browser, in-memory, and MongoDB caches |
| `/history` | Print recent command executions in the active tab |
| `/export` | Download the active execution report as a Markdown file |
| `/clear` or `Ctrl+L` | Clear the active tab scrollback |
| `Ctrl+K` / `Cmd+K` | Open the Command Palette |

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
