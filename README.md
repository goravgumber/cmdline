# cmdline

A command-driven AI operations workspace built with Next.js, Express, TypeScript, and MongoDB. It turns natural-language prompts into structured multi-step tool executions with live streaming, confidence scoring, and an offline-first response cache.

![cmdline workspace](docs/screenshots/workspace.png)

## Why cmdline

- **Terminal-first workspace**: Interactive shell transcript (`gorav@cmdline ~ %`), built-in slash commands (`/help`, `/offline on|off`, `/cache stats|clear`, `/history`, `/export`, `/clear`), `Tab` autocomplete, `Ctrl+K` command palette, and structured output renderers with raw JSON toggle.
- **Multi-agent pipeline**: Separates task planning (`planner`), parallel tool execution (`executor`), and confidence scoring (`verifier`) into clear, testable TypeScript modules.
- **Offline-first caching**: Combines an in-memory LRU cache (L1) with persistent MongoDB storage (L2) so repeated queries return in under a millisecond without hitting external APIs or LLMs.
- **Live SSE streaming**: Streams execution progress (`planning -> executing -> step_done -> verifying -> completed`) directly to the terminal UI.
- **Zero-config local mode**: Falls back to deterministic intent routing and an in-memory store when OpenRouter or MongoDB credentials are not provided.

## Tech Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Backend**: Node.js, Express, TypeScript, Mongoose, Zod, `lru-cache`, OpenAI SDK (OpenRouter)
- **Database**: MongoDB 7 (with automatic in-memory fallback for local runs)
- **Testing**: Vitest, Supertest

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Start MongoDB (optional)

```bash
docker compose up -d
```

### 3. Configure environment variables

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

### 4. Build shared types and start the apps

```bash
npm run build --workspace=packages/shared
npm run dev --workspace=apps/api
npm run dev --workspace=apps/web
```

- Web workspace: `http://localhost:3000`
- API server: `http://localhost:4000/api/health`

## Running Tests

```bash
npm test
```

## Documentation

- [System Architecture](docs/architecture.md)
- [Offline Caching](docs/caching.md)
- [API Reference](docs/api.md)
- [Contributing Guide](CONTRIBUTING.md)

## License

MIT — see [LICENSE](LICENSE).
