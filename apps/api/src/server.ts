import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase } from "./db/connection.js";

async function bootstrap() {
  const dbConnected = await connectDatabase();
  const app = createApp();

  app.listen(env.PORT, () => {
    console.log(
      `cmdline API listening on http://localhost:${env.PORT} (db: ${
        dbConnected ? "mongodb" : "in-memory-fallback"
      })`
    );
  });
}

bootstrap();
