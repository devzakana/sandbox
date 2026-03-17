import { createAuthClient } from "better-auth/react";
import { bearerClient } from "better-auth/client/plugins";

const baseURL =
  (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL || "";

/**
 * Session-based auth client (cookie sessions).
 * After sign-in, better-auth sets an HttpOnly session cookie.
 * All subsequent requests automatically include the cookie.
 */
export const sessionAuthClient = createAuthClient({
  baseURL,
});

/**
 * Token-based auth client (Bearer token).
 * After sign-in, bearerClient plugin captures the x-auth-token response header,
 * stores it in memory, and automatically adds Authorization: Bearer <token>
 * to all subsequent requests.
 */
export const tokenAuthClient = createAuthClient({
  baseURL,
  plugins: [bearerClient()],
});

export type SessionUser = (typeof sessionAuthClient.$Infer)["Session"]["user"];
