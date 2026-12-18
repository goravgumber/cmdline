import { LRUCache } from "lru-cache";
import type { TaskExecutionRecord } from "@cmdline/shared";
import { isDatabaseConnected } from "../db/connection.js";
import { CacheEntry } from "../db/models/CacheEntry.js";

const DEFAULT_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours for persistent offline reuse

export function normalizePrompt(prompt: string): string {
  return prompt.trim().toLowerCase().replace(/\s+/g, " ");
}

export interface CacheLookupResult {
  record: TaskExecutionRecord;
  tier: "memory" | "mongodb";
}

export class OfflineCacheService {
  private readonly memory = new LRUCache<string, TaskExecutionRecord>({
    max: 500,
    ttl: 1000 * 60 * 15,
    updateAgeOnGet: true,
  });

  // Used only when MongoDB is not connected so offline caching still works locally.
  private readonly fallbackStore = new Map<string, TaskExecutionRecord>();

  async get(prompt: string): Promise<CacheLookupResult | null> {
    const key = normalizePrompt(prompt);

    const memHit = this.memory.get(key);
    if (memHit) {
      return { record: memHit, tier: "memory" };
    }

    if (isDatabaseConnected()) {
      const doc = await CacheEntry.findOneAndUpdate(
        { normalizedKey: key, expiresAt: { $gt: new Date() } },
        { $inc: { hitCount: 1 } },
        { new: true }
      ).lean();

      if (doc?.payload) {
        const record = doc.payload as unknown as TaskExecutionRecord;
        this.memory.set(key, record);
        return { record, tier: "mongodb" };
      }
      return null;
    }

    const fallbackHit = this.fallbackStore.get(key);
    if (fallbackHit) {
      this.memory.set(key, fallbackHit);
      return { record: fallbackHit, tier: "memory" };
    }

    return null;
  }

  async set(prompt: string, record: TaskExecutionRecord, ttlMs = DEFAULT_TTL_MS): Promise<void> {
    const key = normalizePrompt(prompt);
    this.memory.set(key, record);

    if (isDatabaseConnected()) {
      const expiresAt = new Date(Date.now() + ttlMs);
      await CacheEntry.findOneAndUpdate(
        { normalizedKey: key },
        {
          normalizedKey: key,
          prompt: record.prompt,
          payload: record,
          expiresAt,
        },
        { upsert: true, new: true }
      );
      return;
    }

    this.fallbackStore.set(key, record);
  }

  async clear(): Promise<{ memoryCleared: number; dbCleared: number }> {
    const memoryCleared = this.memory.size;
    this.memory.clear();
    this.fallbackStore.clear();

    let dbCleared = 0;
    if (isDatabaseConnected()) {
      const res = await CacheEntry.deleteMany({});
      dbCleared = res.deletedCount ?? 0;
    }

    return { memoryCleared, dbCleared };
  }

  async stats(): Promise<{ memoryEntries: number; persistentEntries: number }> {
    let persistentEntries = this.fallbackStore.size;
    if (isDatabaseConnected()) {
      persistentEntries = await CacheEntry.countDocuments({ expiresAt: { $gt: new Date() } });
    }
    return {
      memoryEntries: this.memory.size,
      persistentEntries,
    };
  }

  async listEntries(limit = 20): Promise<Array<{ normalizedKey: string; prompt: string; hitCount: number; createdAt: string }>> {
    if (isDatabaseConnected()) {
      const docs = await CacheEntry.find({ expiresAt: { $gt: new Date() } })
        .sort({ updatedAt: -1 })
        .limit(limit)
        .select("normalizedKey prompt hitCount createdAt")
        .lean();

      return docs.map((d) => ({
        normalizedKey: d.normalizedKey,
        prompt: d.prompt,
        hitCount: d.hitCount ?? 0,
        createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
      }));
    }

    return Array.from(this.fallbackStore.entries())
      .slice(-limit)
      .reverse()
      .map(([normalizedKey, rec]) => ({
        normalizedKey,
        prompt: rec.prompt,
        hitCount: 0,
        createdAt: rec.createdAt,
      }));
  }
}

export const offlineCache = new OfflineCacheService();
