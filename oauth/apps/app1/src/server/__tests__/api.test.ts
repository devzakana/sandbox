/**
 * API route tests for /api/me
 *
 * These tests verify the HonoJS route behavior using in-process HTTP requests.
 * better-auth is mocked to avoid requiring a running PostgreSQL/Redis.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";

// Mock better-auth before importing routes
vi.mock("../auth.js", () => ({
  auth: {
    handler: vi.fn(),
    api: {
      getSession: vi.fn(),
    },
  },
}));

// Mock DB and Redis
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

import { auth } from "../auth.js";
import api from "../routes/api.js";

const mockAuth = vi.mocked(auth);

// Build a minimal app wrapping the api routes
function buildApp() {
  const app = new Hono();
  app.route("/api", api);
  return app;
}

describe("GET /api/me", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when no session exists", async () => {
    vi.mocked(mockAuth.api.getSession).mockResolvedValueOnce(null);

    const app = buildApp();
    const res = await app.request("/api/me");

    expect(res.status).toBe(401);
    const body = await res.json() as { error: string };
    expect(body.error).toBe("Unauthorized");
  });

  it("returns user and session data when authenticated via cookie session", async () => {
    const mockSession = {
      user: {
        id: "user-123",
        name: "Test User",
        email: "test@example.com",
        createdAt: new Date("2024-01-01"),
        updatedAt: new Date("2024-01-01"),
        emailVerified: true,
        image: null,
      },
      session: {
        id: "session-456",
        expiresAt: new Date("2025-01-01"),
        token: "session-token-abc",
        createdAt: new Date("2024-01-01"),
        updatedAt: new Date("2024-01-01"),
        ipAddress: "127.0.0.1",
        userAgent: "vitest",
        userId: "user-123",
      },
    };

    vi.mocked(mockAuth.api.getSession).mockResolvedValueOnce(mockSession as never);

    const app = buildApp();
    const res = await app.request("/api/me", {
      headers: {
        Cookie: "better-auth.session_token=session-token-abc",
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { user: { id: string; name: string; email: string }; session: { token: string } };
    expect(body.user.id).toBe("user-123");
    expect(body.user.name).toBe("Test User");
    expect(body.user.email).toBe("test@example.com");
    expect(body.session.token).toBe("session-token-abc");
  });

  it("returns user and session data when authenticated via Bearer token", async () => {
    const mockSession = {
      user: {
        id: "user-789",
        name: "Token User",
        email: "token@example.com",
        createdAt: new Date("2024-06-01"),
        updatedAt: new Date("2024-06-01"),
        emailVerified: true,
        image: null,
      },
      session: {
        id: "session-token-xyz",
        expiresAt: new Date("2025-06-01"),
        token: "bearer-token-xyz",
        createdAt: new Date("2024-06-01"),
        updatedAt: new Date("2024-06-01"),
        ipAddress: null,
        userAgent: null,
        userId: "user-789",
      },
    };

    vi.mocked(mockAuth.api.getSession).mockResolvedValueOnce(mockSession as never);

    const app = buildApp();
    const res = await app.request("/api/me", {
      headers: {
        Authorization: "Bearer bearer-token-xyz",
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json() as { user: { email: string }; session: { token: string } };
    expect(body.user.email).toBe("token@example.com");
    expect(body.session.token).toBe("bearer-token-xyz");
  });

  it("does not expose sensitive fields (password, etc.)", async () => {
    const mockSession = {
      user: {
        id: "user-safe",
        name: "Safe User",
        email: "safe@example.com",
        createdAt: new Date(),
        updatedAt: new Date(),
        emailVerified: true,
        image: null,
      },
      session: {
        id: "session-safe",
        expiresAt: new Date("2025-01-01"),
        token: "safe-token",
        createdAt: new Date(),
        updatedAt: new Date(),
        ipAddress: null,
        userAgent: null,
        userId: "user-safe",
      },
    };

    vi.mocked(mockAuth.api.getSession).mockResolvedValueOnce(mockSession as never);

    const app = buildApp();
    const res = await app.request("/api/me");

    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    // Response should only contain user and session top-level keys
    expect(Object.keys(body)).toEqual(["user", "session"]);
    // User should not expose internal fields
    const user = body.user as Record<string, unknown>;
    expect(user).not.toHaveProperty("password");
    expect(user).not.toHaveProperty("emailVerified");
  });
});
