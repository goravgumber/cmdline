import mongoose from "mongoose";
import { env } from "../config/env.js";

let connected = false;

export async function connectDatabase(): Promise<boolean> {
  if (!env.MONGODB_URI) {
    return false;
  }

  try {
    await mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 3000,
    });
    connected = true;
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`MongoDB unavailable (${message}). Running with in-memory fallback store.`);
    connected = false;
    return false;
  }
}

export function isDatabaseConnected(): boolean {
  return connected && mongoose.connection.readyState === 1;
}
