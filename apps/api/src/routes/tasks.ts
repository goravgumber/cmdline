import { Router } from "express";
import { RunTaskRequestSchema } from "@cmdline/shared";
import { getTaskHistory, runTaskPipeline } from "../agents/orchestrator.js";
import { offlineCache } from "../cache/offlineCache.js";
import { isDatabaseConnected } from "../db/connection.js";

export const tasksRouter = Router();

tasksRouter.get("/health", async (_req, res) => {
  const cache = await offlineCache.stats();
  res.json({
    ok: true,
    service: "cmdline-api",
    database: isDatabaseConnected() ? "connected" : "in-memory-fallback",
    cache,
    timestamp: new Date().toISOString(),
  });
});

tasksRouter.post("/tasks", async (req, res, next) => {
  try {
    const parsed = RunTaskRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }

    const record = await runTaskPipeline(parsed.data);
    res.json(record);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Task execution failed";
    if (message.includes("Offline mode enabled")) {
      res.status(503).json({ error: message });
      return;
    }
    next(err);
  }
});

tasksRouter.post("/tasks/stream", async (req, res) => {
  const parsed = RunTaskRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten().fieldErrors });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const send = (payload: unknown) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    await runTaskPipeline(parsed.data, (event) => send(event));
  } catch (err) {
    send({
      type: "error",
      message: err instanceof Error ? err.message : "Stream execution failed",
    });
  } finally {
    res.end();
  }
});

tasksRouter.get("/history", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 20), 50);
    const items = await getTaskHistory(limit);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

tasksRouter.get("/cache/stats", async (_req, res, next) => {
  try {
    const stats = await offlineCache.stats();
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

tasksRouter.get("/cache/entries", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 20), 50);
    const entries = await offlineCache.listEntries(limit);
    res.json({ entries });
  } catch (err) {
    next(err);
  }
});

tasksRouter.delete("/cache", async (_req, res, next) => {
  try {
    const result = await offlineCache.clear();
    res.json({ cleared: true, ...result });
  } catch (err) {
    next(err);
  }
});
