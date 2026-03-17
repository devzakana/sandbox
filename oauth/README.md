# OAuth Monorepo

A pnpm monorepo built with **Vite+** containing two full-stack applications demonstrating **session-based** and **token-based** authentication using **better-auth**.

## Architecture

```
oauth/
├── apps/
│   ├── app1/   → http://localhost:5173  (DB: app1_db)
│   └── app2/   → http://localhost:5174  (DB: app2_db)
├── docker-compose.yml   (PostgreSQL 15 + Redis 7)
└── pnpm-workspace.yaml
```

## Tech Stack

| Layer        | Technology                    |
|--------------|-------------------------------|
| Frontend     | React 18 + Vite 8 + TypeScript|
| Backend      | HonoJS (served via Vite dev)  |
| Auth         | better-auth v1.5              |
| ORM          | Drizzle ORM + postgres.js     |
| Database     | PostgreSQL 15 (Docker)        |
| Sessions     | Redis 7 (Docker)              |
| Toolchain    | Vite+ (`vp`)                  |
| Tests        | Vitest 4                      |

## Quick Start

### 1. Start Docker services

```bash
docker compose up -d
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment

```bash
cp apps/app1/.env.example apps/app1/.env
cp apps/app2/.env.example apps/app2/.env
# Edit .env files with your BETTER_AUTH_SECRET
```

### 4. Run database migrations

```bash
pnpm db:push
```

### 5. Start apps

```bash
# Both apps in parallel
pnpm dev

# Or individually
pnpm dev:app1   # → http://localhost:5173
pnpm dev:app2   # → http://localhost:5174
```

## Authentication Flows

### Session-based (Cookie)

1. User signs in → better-auth creates a session
2. Session stored in **Redis** (`secondaryStorage`) + **PostgreSQL** (`storeSessionInDatabase: true`)
3. Response sets an `HttpOnly` session cookie
4. Subsequent requests automatically include the cookie
5. Server validates via `auth.api.getSession({ headers })`

### Token-based (Bearer)

1. User signs in → better-auth returns `x-auth-token` header (via `bearer` plugin)
2. Client (`bearerClient` plugin) stores token in memory
3. Subsequent requests include `Authorization: Bearer <token>` header
4. Server validates via `auth.api.getSession({ headers })` (same API, different transport)

## API Endpoints

| Method | Path              | Auth Required | Description                |
|--------|-------------------|---------------|----------------------------|
| POST   | /api/auth/sign-up/email | No    | Register with email/password |
| POST   | /api/auth/sign-in/email | No    | Sign in (session or token) |
| POST   | /api/auth/sign-out      | Yes   | Sign out                   |
| GET    | /api/auth/get-session   | No    | Get current session info   |
| GET    | /api/me                 | Yes   | Get authenticated user     |

## Tests

```bash
# Run all tests
pnpm test

# Run per app
pnpm test:app1
pnpm test:app2

# With coverage
pnpm --filter @oauth/app1 test:coverage
```

## Docker Services

| Service    | Port | Credentials         |
|------------|------|---------------------|
| PostgreSQL | 5432 | postgres/postgres   |
| Redis      | 6379 | (no auth)           |

```bash
# Start
docker compose up -d

# Stop
docker compose down

# Reset (delete all data)
docker compose down -v && docker compose up -d
```
