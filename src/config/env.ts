import dotenv from "dotenv";

dotenv.config();

const parseOrigins = (raw: string | undefined): string[] => {
  if (!raw) return ["http://localhost:3000"];
  return raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
};

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || "development",
  mongodbUri: process.env.MONGODB_URI || "",
  mongodbDbName: process.env.MONGODB_DB_NAME || "caterpro",
  clientUrls: parseOrigins(process.env.CLIENT_URL),
  betterAuthUrl: (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, ""),
  jwtIssuer: (process.env.JWT_ISSUER || process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, ""),
  jwtAudience: (process.env.JWT_AUDIENCE || process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, ""),
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
};
