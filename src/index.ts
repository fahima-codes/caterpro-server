import { createApp } from "./app";
import { connectDB } from "./config/db";
import { env } from "./config/env";

async function startServer() {
  try {
    await connectDB();
    console.log("Connected to MongoDB successfully");

    const app = createApp();
    app.listen(env.port, () => {
      console.log(`CaterPro API server listening on port ${env.port} (${env.nodeEnv})`);
    });
  } catch (err) {
    console.error("Failed to start CaterPro API server:", err);
    process.exit(1);
  }
}

startServer();
