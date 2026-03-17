/**
 * Integration tests for the main Hono app (src/server/index.ts).
 *
 * Tests:
 * - CORS headers are set correctly
 * - better-auth routes (/api/auth/*) are handled
 * - Unknown routes return 404
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock dependencies before importing the app
vi.mock("../auth.js", () => ({
  auth: {
    handler: vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })),
    api: {
      getSession: vi.fn().mockResolvedValue(null),
    },
  },
}));

vi.mock("../db/index.js", () => ({ db: {} }));
vi.mock("ioredis", () => {
  const Redis = vi.fn().mockImplementation(() => ({
    get: vi.fn(),
    set: vi.fn(),
    setex: vi.fn(),
    del: vi.fn(),
    on: vi.fn(),
  }));
  return { default: Redis };
});
vi.mock("dotenv/config", () => ({}));

import app from "../index.js";

describe("Hono app", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 for unknown routes", async () => {
    const res = await app.request("/unknown-route-xyz");
    expect(res.status).toBe(404);
  });

  it("routes /api/auth/* requests to better-auth handler", async () => {
    const { auth } = await import("../auth.js");
    vi.mocked(auth.handler).mockResolvedValueOnce(
      new Response(JSON.stringify({ session: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await app.request("/api/auth/get-session", {
      method: "GET",
    });

    expect(vi.mocked(auth.handler)).toHaveBeenCalled();
    expect(res.status).toBe(200);
  });

  it("returns CORS headers on API requests", async () => {
    const res = await app.request("/api/me", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "GET",
      },
    });

    // CORS headers should be present
    const allowOrigin = res.headers.get("access-control-allow-origin");
    expect(allowOrigin).toBeTruthy();
  });

  it("GET /api/me returns 401 without auth credentials", async () => {
    const res = await app.request("/api/me");
    expect(res.status).toBe(401);
  });
});
