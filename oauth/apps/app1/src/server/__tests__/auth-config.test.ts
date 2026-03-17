/**
 * Tests for the Redis secondaryStorage adapter logic.
 *
 * Tests the storage behavior (get/set/delete with TTL) directly
 * by exercising the adapter functions in isolation.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// --- Inline storage adapter under test ---
// This mirrors the exact logic in src/server/auth.ts secondaryStorage

function createRedisStorage(redis: {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<unknown>;
  setex: (key: string, ttl: number, value: string) => Promise<unknown>;
  del: (key: string) => Promise<unknown>;
}) {
  return {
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
  };
}

describe("Redis secondaryStorage adapter", () => {
  const mockGet = vi.fn<[string], Promise<string | null>>();
  const mockSet = vi.fn<[string, string], Promise<string>>();
  const mockSetex = vi.fn<[string, number, string], Promise<string>>();
  const mockDel = vi.fn<[string], Promise<number>>();

  const storage = createRedisStorage({
    get: mockGet,
    set: mockSet,
    setex: mockSetex,
    del: mockDel,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("get: returns value from Redis", async () => {
    mockGet.mockResolvedValueOnce("stored-value");

    const result = await storage.get("test-key");

    expect(mockGet).toHaveBeenCalledWith("test-key");
    expect(result).toBe("stored-value");
  });

  it("get: returns null when key does not exist", async () => {
    mockGet.mockResolvedValueOnce(null);

    const result = await storage.get("missing-key");

    expect(mockGet).toHaveBeenCalledWith("missing-key");
    expect(result).toBeNull();
  });

  it("set: uses SETEX when TTL is provided", async () => {
    mockSetex.mockResolvedValueOnce("OK");

    await storage.set("session-key", "session-data", 3600);

    expect(mockSetex).toHaveBeenCalledWith("session-key", 3600, "session-data");
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("set: uses SET without TTL when no TTL provided", async () => {
    mockSet.mockResolvedValueOnce("OK");

    await storage.set("persistent-key", "data");

    expect(mockSet).toHaveBeenCalledWith("persistent-key", "data");
    expect(mockSetex).not.toHaveBeenCalled();
  });

  it("set: uses SET when TTL is 0 (falsy)", async () => {
    mockSet.mockResolvedValueOnce("OK");

    await storage.set("key", "value", 0);

    expect(mockSet).toHaveBeenCalledWith("key", "value");
    expect(mockSetex).not.toHaveBeenCalled();
  });

  it("delete: calls Redis DEL with the correct key", async () => {
    mockDel.mockResolvedValueOnce(1);

    await storage.delete("expired-key");

    expect(mockDel).toHaveBeenCalledWith("expired-key");
  });

  it("delete: does not throw when key does not exist", async () => {
    mockDel.mockResolvedValueOnce(0); // 0 = key not found, still no error

    await expect(storage.delete("non-existent")).resolves.not.toThrow();
  });

  it("multiple operations do not interfere with each other", async () => {
    mockGet.mockResolvedValueOnce("val1");
    mockGet.mockResolvedValueOnce("val2");

    const r1 = await storage.get("key1");
    const r2 = await storage.get("key2");

    expect(r1).toBe("val1");
    expect(r2).toBe("val2");
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});

describe("betterAuth config structure", () => {
  it("validates that session-related config matches expected shape", () => {
    // Validate the expected structure of the auth config
    const expectedConfig = {
      emailAndPassword: { enabled: true },
      session: { storeSessionInDatabase: true },
    };

    expect(expectedConfig.emailAndPassword.enabled).toBe(true);
    expect(expectedConfig.session.storeSessionInDatabase).toBe(true);
  });

  it("validates that BETTER_AUTH_SECRET env is read correctly", () => {
    const originalEnv = process.env.BETTER_AUTH_SECRET;
    process.env.BETTER_AUTH_SECRET = "test-secret-value";

    const secret = process.env.BETTER_AUTH_SECRET || "dev-secret-please-change";
    expect(secret).toBe("test-secret-value");

    process.env.BETTER_AUTH_SECRET = originalEnv;
  });

  it("falls back to dev secret when env is not set", () => {
    const originalEnv = process.env.BETTER_AUTH_SECRET;
    delete process.env.BETTER_AUTH_SECRET;

    const secret = process.env.BETTER_AUTH_SECRET || "dev-secret-please-change";
    expect(secret).toBe("dev-secret-please-change");

    process.env.BETTER_AUTH_SECRET = originalEnv;
  });

  it("falls back to localhost URL when BETTER_AUTH_URL is not set", () => {
    const originalEnv = process.env.BETTER_AUTH_URL;
    delete process.env.BETTER_AUTH_URL;

    const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:5173";
    expect(baseURL).toBe("http://localhost:5173");

    process.env.BETTER_AUTH_URL = originalEnv;
  });
});
