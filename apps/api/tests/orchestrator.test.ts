import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { offlineCache } from "../src/cache/offlineCache.js";
import * as registry from "../src/tools/registry.js";

describe("cmdline API and offline cache", () => {
  const app = createApp();

  beforeEach(async () => {
    await offlineCache.clear();
    vi.restoreAllMocks();
  });

  it("returns health status", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe("cmdline-api");
  });

  it("caches completed tasks and serves normalized repeats offline", async () => {
    const spy = vi.spyOn(registry, "executeTool").mockResolvedValue({
      city: "Jaipur",
      temperatureC: 28,
      condition: "Clear sky",
      humidity: 35,
      windSpeedKmh: 9,
    });

    const first = await request(app)
      .post("/api/tasks")
      .send({ prompt: "Check weather in Jaipur", useCache: true });

    expect(first.status).toBe(200);
    expect(first.body.status).toBe("completed");
    expect(first.body.cache.hit).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);

    // Repeat with extra whitespace and different casing in offlineOnly mode
    const second = await request(app)
      .post("/api/tasks")
      .send({ prompt: "  check   WEATHER in jaipur ", useCache: true, offlineOnly: true });

    expect(second.status).toBe(200);
    expect(second.body.cache.hit).toBe(true);
    expect(second.body.cache.offline).toBe(true);
    expect(second.body.cache.tier).toBe("memory");
    // Tool must not be called again on cache hit
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("returns 503 when offlineOnly is enabled and no cache entry exists", async () => {
    const res = await request(app)
      .post("/api/tasks")
      .send({ prompt: "Uncached question", offlineOnly: true });

    expect(res.status).toBe(503);
    expect(res.body.error).toContain("Offline mode enabled");
  });

  it("clears cache via DELETE /api/cache", async () => {
    vi.spyOn(registry, "executeTool").mockResolvedValue({ note: "ok" });

    await request(app).post("/api/tasks").send({ prompt: "Find github repos for nextjs" });
    const statsBefore = await request(app).get("/api/cache/stats");
    expect(statsBefore.body.memoryEntries).toBe(1);

    const cleared = await request(app).delete("/api/cache");
    expect(cleared.status).toBe(200);
    expect(cleared.body.cleared).toBe(true);

    const statsAfter = await request(app).get("/api/cache/stats");
    expect(statsAfter.body.memoryEntries).toBe(0);
  });

  it("lists cached entries via GET /api/cache/entries", async () => {
    vi.spyOn(registry, "executeTool").mockResolvedValue({ note: "cached-item" });

    await request(app).post("/api/tasks").send({ prompt: "Check weather in Jaipur" });
    const res = await request(app).get("/api/cache/entries");

    expect(res.status).toBe(200);
    expect(res.body.entries).toHaveLength(1);
    expect(res.body.entries[0].normalizedKey).toBe("check weather in jaipur");
  });

  it("plans multiple steps for compound prompts with 'and'", async () => {
    const spy = vi.spyOn(registry, "executeTool").mockImplementation(async (tool) => {
      if (tool === "weather") {
        return { city: "Jaipur", temperatureC: 21, condition: "Clear", humidity: 33, windSpeedKmh: 9 };
      }
      return { heading: "Prime Minister of India", abstract: "Head of government of India.", url: "https://en.wikipedia.org/wiki/Prime_Minister_of_India", relatedTopics: [] };
    });

    const res = await request(app)
      .post("/api/tasks")
      .send({ prompt: "tell me about today weather and who is the prime minister of india" });

    expect(res.status).toBe(200);
    expect(res.body.stepResults).toHaveLength(2);
    expect(res.body.stepResults.map((s: { tool: string }) => s.tool)).toEqual(["weather", "web_search"]);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
