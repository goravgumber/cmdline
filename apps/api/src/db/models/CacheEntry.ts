import { Schema, model, type Document } from "mongoose";

export interface ICacheEntry extends Document {
  normalizedKey: string;
  prompt: string;
  payload: Record<string, unknown>;
  hitCount: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CacheEntrySchema = new Schema<ICacheEntry>(
  {
    normalizedKey: { type: String, required: true, unique: true, index: true },
    prompt: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    hitCount: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const CacheEntry = model<ICacheEntry>("CacheEntry", CacheEntrySchema);
