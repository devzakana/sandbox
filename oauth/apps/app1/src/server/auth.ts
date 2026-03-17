import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import Redis from "ioredis";
import { db } from "./db/index.js";
import * as schema from "./db/schema.js";

const redis = new Redis(process.env.REDIS_URL || "redis://localhost:6379");

redis.on("error", (err) => {
  console.error("[Redis] Connection error:", err);
});

redis.on("connect", () => {
  console.info("[Redis] Connected");
});

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  secret: process.env.BETTER_AUTH_SECRET || "dev-secret-please-change",
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5173",
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  plugins: [
    bearer(), // Enables Bearer token authentication (x-auth-token header)
  ],
  secondaryStorage: {
    // Redis as session storage (fast KV lookup)
    get: async (key: string) => {
      return redis.get(key);
    },
    set: async (key: string, value: string, ttl?: number) => {
      if (ttl) {
        await redis.setex(key, ttl, value);
      } else {
        await redis.set(key, value);
      }
    },
    delete: async (key: string) => {
      await redis.del(key);
    },
  },
  session: {
    storeSessionInDatabase: true, // Also persist to PostgreSQL for queries
  },
  trustedOrigins: [
    process.env.BETTER_AUTH_URL || "http://localhost:5173",
    "http://localhost:5173",
  ],
});

export type Auth = typeof auth;
