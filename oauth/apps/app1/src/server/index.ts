import "dotenv/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { auth } from "./auth.js";
import api from "./routes/api.js";

const app = new Hono();

// Logger middleware
app.use("*", logger());

// CORS - allow frontend origin with credentials for session cookies
app.use(
  "*",
  cors({
    origin: [
      process.env.BETTER_AUTH_URL || "http://localhost:5173",
      "http://localhost:5173",
    ],
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["x-auth-token"], // Expose bearer token header
    credentials: true, // Required for session cookies
  })
);

// better-auth routes: /api/auth/*
// Handles: sign-in, sign-up, sign-out, get-session, etc.
app.on(["GET", "POST"], "/api/auth/**", (c) => auth.handler(c.req.raw));

// Protected API routes
app.route("/api", api);

export default app;
