import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().optional(),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().default("openai/gpt-4o-mini"),
  GITHUB_TOKEN: z.string().optional(),
  OPENWEATHER_API_KEY: z.string().optional(),
  NEWSAPI_KEY: z.string().optional(),
});

export const env = EnvSchema.parse(process.env);
