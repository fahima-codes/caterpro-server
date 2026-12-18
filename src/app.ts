import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/error";
import aiRouter from "./routes/ai";
import analyticsRouter from "./routes/analytics";
import bookingsRouter from "./routes/bookings";
import categoriesRouter from "./routes/categories";
import packagesRouter from "./routes/packages";
import paymentsRouter, { stripeWebhookHandler } from "./routes/payments";
import reviewsRouter from "./routes/reviews";
import usersRouter from "./routes/users";
import wishlistRouter from "./routes/wishlist";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/$/, "");
        if (env.clientUrls.includes(normalized) || env.clientUrls.includes("*")) {
          return callback(null, true);
        }
        return callback(new Error(`CORS policy blocked origin: ${origin}`));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  // Stripe webhook requires raw Buffer body before express.json()
  app.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json" }),
    stripeWebhookHandler
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(morgan(env.nodeEnv === "production" ? "combined" : "dev"));

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      service: "CaterPro API",
      version: "1.0.0",
      status: "operational",
    });
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      status: "healthy",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/categories", categoriesRouter);
  app.use("/api/packages", packagesRouter);
  app.use("/api/bookings", bookingsRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/reviews", reviewsRouter);
  app.use("/api/wishlist", wishlistRouter);
  app.use("/api/ai", aiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
