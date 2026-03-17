import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { sessionAuthClient, tokenAuthClient } from "../lib/auth-client.js";

type AuthMode = "session" | "token";

export default function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>("session");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSessionLogin = async () => {
    const { error: authError } = await sessionAuthClient.signIn.email({
      email,
      password,
    });

    if (authError) {
      setError(authError.message || "Login failed");
      return false;
    }
    return true;
  };

  const handleTokenLogin = async () => {
    // bearerClient plugin automatically:
    // 1. Reads x-auth-token from response headers
    // 2. Stores it in memory
    // 3. Adds Authorization: Bearer <token> to subsequent requests
    const { error: authError } = await tokenAuthClient.signIn.email({
      email,
      password,
    });

    if (authError) {
      setError(authError.message || "Login failed");
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const success =
        mode === "session"
          ? await handleSessionLogin()
          : await handleTokenLogin();

      if (success) {
        // Store the auth mode so Dashboard can show it
        sessionStorage.setItem("authMode", mode);
        navigate("/dashboard");
      }
    } catch (err) {
      setError("An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container">
      <div className="card">
        <div className="app-badge">
          <span>APP 1</span>
        </div>
        <h1>Sign In</h1>
        <p className="subtitle">Choose your authentication method</p>

        {/* Auth mode tabs */}
        <div className="tabs">
          <button
            type="button"
            className={`tab ${mode === "session" ? "active" : ""}`}
            onClick={() => {
              setMode("session");
              setError("");
            }}
          >
            Session
            <span className="tab-badge session">Cookie</span>
          </button>
          <button
            type="button"
            className={`tab ${mode === "token" ? "active" : ""}`}
            onClick={() => {
              setMode("token");
              setError("");
            }}
          >
            Token
            <span className="tab-badge token">Bearer</span>
          </button>
        </div>

        {/* Mode description */}
        {mode === "session" ? (
          <div className="success-msg">
            🍪 <strong>Session Auth:</strong> better-auth sets an HttpOnly
            session cookie. Redis stores the session data for fast lookup.
          </div>
        ) : (
          <div className="success-msg">
            🔑 <strong>Token Auth:</strong> Server returns{" "}
            <code>x-auth-token</code> header. The Bearer token is stored in
            memory and sent via <code>Authorization</code> header.
          </div>
        )}

        {error && <div className="error-msg">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </div>
          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              required
              autoComplete="current-password"
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading
              ? "Signing in..."
              : mode === "session"
                ? "Sign in with Session"
                : "Sign in with Token"}
          </button>
        </form>

        <p className="link-text">
          Don&apos;t have an account? <Link to="/register">Sign up</Link>
        </p>
      </div>
    </div>
  );
}
