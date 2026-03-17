import { useNavigate } from "react-router-dom";
import { sessionAuthClient, tokenAuthClient } from "../lib/auth-client.js";

// --- Sub-components to avoid conditional hook calls ---

function SessionDashboard({ onSignOut }: { onSignOut: () => void }) {
  const { data: session, isPending } = sessionAuthClient.useSession();

  if (isPending) return <Loading />;
  if (!session) return <NotAuthorized />;

  return (
    <DashboardView
      authMode="session"
      name={session.user.name}
      email={session.user.email}
      userId={session.user.id}
      createdAt={session.user.createdAt?.toString()}
      sessionToken={session.session.token}
      sessionExpiresAt={session.session.expiresAt?.toString()}
      onSignOut={onSignOut}
    />
  );
}

function TokenDashboard({ onSignOut }: { onSignOut: () => void }) {
  const { data: session, isPending } = tokenAuthClient.useSession();

  if (isPending) return <Loading />;
  if (!session) return <NotAuthorized />;

  return (
    <DashboardView
      authMode="token"
      name={session.user.name}
      email={session.user.email}
      userId={session.user.id}
      createdAt={session.user.createdAt?.toString()}
      sessionToken={session.session.token}
      sessionExpiresAt={session.session.expiresAt?.toString()}
      onSignOut={onSignOut}
    />
  );
}

// --- Main Dashboard ---

export default function DashboardPage() {
  const navigate = useNavigate();
  const authMode = sessionStorage.getItem("authMode") || "session";

  const handleSignOut = async () => {
    if (authMode === "token") {
      await tokenAuthClient.signOut();
    } else {
      await sessionAuthClient.signOut();
    }
    sessionStorage.removeItem("authMode");
    navigate("/login");
  };

  if (authMode === "token") {
    return <TokenDashboard onSignOut={handleSignOut} />;
  }
  return <SessionDashboard onSignOut={handleSignOut} />;
}

// --- Shared UI Components ---

function Loading() {
  return (
    <div className="container">
      <div className="card">
        <p style={{ textAlign: "center", color: "#666" }}>Loading...</p>
      </div>
    </div>
  );
}

function NotAuthorized() {
  return (
    <div className="container">
      <div className="card">
        <div className="error-msg">Not authenticated. Please sign in.</div>
        <a href="/login">
          <button className="btn btn-secondary" style={{ marginTop: "8px" }}>
            Go to Login
          </button>
        </a>
      </div>
    </div>
  );
}

interface DashboardViewProps {
  authMode: "session" | "token";
  name: string;
  email: string;
  userId: string;
  createdAt?: string;
  sessionToken: string;
  sessionExpiresAt?: string;
  onSignOut: () => void;
}

function DashboardView({
  authMode,
  name,
  email,
  userId,
  createdAt,
  sessionToken,
  sessionExpiresAt,
  onSignOut,
}: DashboardViewProps) {
  return (
    <div className="container">
      <div className="card">
        <div className="app-badge">
          <span>APP 1</span>
        </div>

        <div className="dashboard-header">
          <h1>Dashboard</h1>
          <button
            className="btn btn-danger"
            onClick={onSignOut}
            style={{ width: "auto", padding: "8px 16px" }}
          >
            Sign Out
          </button>
        </div>

        <div style={{ marginBottom: "20px" }}>
          <span className={`auth-mode-badge ${authMode}`}>
            {authMode === "session"
              ? "🍪 Session (Cookie + Redis)"
              : "🔑 Token (Bearer)"}
          </span>
        </div>

        <hr className="divider" />

        <div className="info-grid">
          <div className="info-row">
            <span className="label">Name</span>
            <span className="value">{name}</span>
          </div>
          <div className="info-row">
            <span className="label">Email</span>
            <span className="value">{email}</span>
          </div>
          <div className="info-row">
            <span className="label">User ID</span>
            <span className="value">{userId}</span>
          </div>
          {createdAt && (
            <div className="info-row">
              <span className="label">Registered</span>
              <span className="value">
                {new Date(createdAt).toLocaleString()}
              </span>
            </div>
          )}
        </div>

        <hr className="divider" />

        <div className="token-box">
          <div className="label">
            {authMode === "session"
              ? "Session (stored in Redis)"
              : "Bearer Token"}
          </div>

          {authMode === "session" ? (
            <div className="info-grid" style={{ marginTop: "8px" }}>
              <div className="info-row">
                <span className="label">Session Token</span>
                <span className="value token-value">{sessionToken}</span>
              </div>
              {sessionExpiresAt && (
                <div className="info-row">
                  <span className="label">Expires At</span>
                  <span className="value">
                    {new Date(sessionExpiresAt).toLocaleString()}
                  </span>
                </div>
              )}
              <p style={{ fontSize: "0.75rem", color: "#888", marginTop: "4px" }}>
                Sent via: <code>Cookie: better-auth.session_token=...</code>
              </p>
            </div>
          ) : (
            <div style={{ marginTop: "8px" }}>
              <p className="value token-value">{sessionToken}</p>
              <p
                style={{ fontSize: "0.75rem", color: "#888", marginTop: "8px" }}
              >
                Sent via:{" "}
                <code>Authorization: Bearer {sessionToken.slice(0, 20)}...</code>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
