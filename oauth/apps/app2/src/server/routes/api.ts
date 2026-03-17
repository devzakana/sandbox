import { Hono } from "hono";
import { auth } from "../auth.js";

const api = new Hono();

/**
 * GET /api/me
 * Protected endpoint - works with both session (cookie) and bearer token.
 * better-auth automatically checks:
 *   1. Authorization: Bearer <token>  (token auth)
 *   2. Session cookie                 (session auth)
 */
api.get("/me", async (c) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });

  if (!session) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  return c.json({
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      createdAt: session.user.createdAt,
    },
    session: {
      id: session.session.id,
      expiresAt: session.session.expiresAt,
      token: session.session.token,
    },
  });
});

export default api;
