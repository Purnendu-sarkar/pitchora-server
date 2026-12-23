# Pitchora Server

Backend REST API for **Pitchora** (*"Find your turf. Book your hour. Play your game."*).

> **Note:** Step 3 adds authentication (`httpOnly` cookie JWT + Google OAuth) and role-based authorization (with admin user management). Turf, booking, payment, dashboard, and notification modules land in later steps.

## Tech Stack

- **Runtime:** Node.js + TypeScript
- **Framework:** Express 5
- **Database & ORM:** PostgreSQL (Neon) + Prisma 7 (`@prisma/adapter-pg` + `pg`)
- **Authentication & Security:** JWT (`jsonwebtoken` in `httpOnly` cookie), `bcryptjs`, Google OAuth 2.0, `express-rate-limit`, Helmet, CORS, Cookie Parser, Zod

## Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local environment file from the example:

   ```bash
   cp .env.example .env
   ```

3. Configure Neon PostgreSQL and `JWT_SECRET` (at least 32 characters) in `.env`, run migrations, and seed demo data.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Or build and run the compiled output:

   ```bash
   npm run build
   npm start
   ```

## Database Setup (Neon + Prisma 7)

1. Create a PostgreSQL project on **Neon** (cloud PostgreSQL so the same database pattern works in deployment).
2. Copy both connection strings into `.env`:
   - `DATABASE_URL` — Neon **pooled** connection string (used at runtime by `@prisma/adapter-pg`).
   - `DIRECT_URL` — Neon **direct** (unpooled) connection string (used by `prisma.config.ts` for migrations and seeding).
3. Generate the Prisma client and apply migrations:

   ```bash
   npm run db:generate
   npm run db:migrate
   ```

4. Populate demo data (safe to run multiple times):

   ```bash
   npm run db:seed
   ```

5. Inspect data in Prisma Studio:

   ```bash
   npm run db:studio
   ```

## Authentication & Authorization

JWTs are stored only in an **`httpOnly` cookie** (`pitchora_token`, `sameSite: "lax"`, `7d` TTL) rather than `localStorage`, so client-side JavaScript and XSS cannot read the token. Browser traffic arrives through the Next.js `/api/v1` rewrite proxy, keeping the cookie first-party across reloads and private routes. The JWT carries only the user `id` (`sub`), and `authenticate` loads the user's `role` and `status` fresh from PostgreSQL on every request so role updates and account blocks take effect immediately.

### Auth & Admin Endpoints

| Method  | Path                               | Access              | Success Status |
| ------- | ---------------------------------- | ------------------- | -------------- |
| `POST`  | `/api/v1/auth/register`            | Public (rate-limited) | `201`        |
| `POST`  | `/api/v1/auth/login`               | Public (rate-limited) | `200`        |
| `POST`  | `/api/v1/auth/logout`              | Public              | `200`          |
| `GET`   | `/api/v1/auth/me`                  | Authenticated       | `200`          |
| `GET`   | `/api/v1/auth/google`              | Public              | `302`          |
| `GET`   | `/api/v1/auth/google/callback`     | Public (OAuth state)| `302`          |
| `GET`   | `/api/v1/admin/users`              | `ADMIN`             | `200`          |
| `PATCH` | `/api/v1/admin/users/:id/role`     | `ADMIN`             | `200`          |
| `PATCH` | `/api/v1/admin/users/:id/status`   | `ADMIN`             | `200`          |

### Google OAuth Setup

1. Open the **Google Cloud Console** → **APIs & Services** → **Credentials** and create an **OAuth 2.0 Client ID** (Web application).
2. Add your frontend origin (e.g. `http://localhost:3000`) under **Authorized JavaScript origins**.
3. Add the **Authorized redirect URI** pointing through the frontend origin's rewrite proxy, e.g. `http://localhost:3000/api/v1/auth/google/callback` (so the auth cookie is set first-party).
4. Copy `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` into `.env`. (When omitted, Google login routes return `503` while email/password auth continues working normally.)

## Demo Accounts (Demo Only)

Seeded accounts can have their passwords overridden via `SEED_ADMIN_PASSWORD`, `SEED_OWNER_PASSWORD`, and `SEED_PLAYER_PASSWORD` in `.env`.

| Role         | Email                 | Default Demo Password |
| ------------ | --------------------- | --------------------- |
| `ADMIN`      | `admin@pitchora.com`  | `Admin@123`           |
| `TURF_OWNER` | `owner@pitchora.com`  | `Owner@123`           |
| `PLAYER`     | `player@pitchora.com` | `Player@123`          |

*(Additional realistic Bangladeshi player and owner accounts are also seeded for dashboard and admin views.)*

## Environment Variables

| Variable               | Default                 | Description                                                |
| ---------------------- | ----------------------- | ---------------------------------------------------------- |
| `PORT`                 | `5000`                  | Port the HTTP server listens on                            |
| `NODE_ENV`             | `development`           | Runtime mode (`development`, `test`, `production`)         |
| `CLIENT_URL`           | `http://localhost:3000` | Allowed CORS origin with credentials enabled               |
| `DATABASE_URL`         | *Required*              | Pooled PostgreSQL URL (`postgres://` / `postgresql://`)    |
| `DIRECT_URL`           | *Required*              | Direct PostgreSQL URL for Prisma migrations and seeding    |
| `JWT_SECRET`           | *Required*              | Secret key used to sign auth JWTs (minimum 32 characters)  |
| `GOOGLE_CLIENT_ID`     | *Optional*              | Google OAuth 2.0 client ID                                 |
| `GOOGLE_CLIENT_SECRET` | *Optional*              | Google OAuth 2.0 client secret                             |
| `GOOGLE_REDIRECT_URI`  | *Optional*              | OAuth callback URI via frontend origin (`/api/v1/auth/google/callback`) |

## Health & Root Endpoints

- `GET /` — Returns basic API identification (`name` and `version`).
- `GET /api/v1/health` — Health check returning:

  ```json
  {
    "success": true,
    "message": "Pitchora API is running",
    "data": {
      "status": "ok",
      "uptime": 12.34,
      "timestamp": "2026-12-22T00:00:00.000Z"
    }
  }
  ```

## Folder Structure

```text
prisma.config.ts            # Prisma 7 CLI config (prisma/schema, seed command, DIRECT_URL)
prisma/
  schema/                   # Multi-file Prisma schema (models, enums, slotKey unique constraint)
  seed.ts                   # Idempotent demo dataset seeder
  migrations/               # Versioned SQL migrations
src/
  server.ts                 # HTTP server startup and graceful shutdown
  app.ts                    # Express app setup, middleware, routes, error handling
  config/
    env.ts                  # Zod-validated environment configuration
  lib/
    prisma.ts               # PrismaClient singleton using @prisma/adapter-pg
  modules/
    auth/                   # Register, login, logout, /me, Google OAuth flow
    admin/                  # Admin user listing, role & status management
  routes/
    index.ts                # Mounts feature routers under /api/v1
    health.route.ts         # GET /api/v1/health
  middlewares/
    authenticate.ts         # Verifies httpOnly JWT cookie and loads fresh user from DB
    authorize.ts            # Role guard middleware (authorize(...roles))
    validate.ts             # Zod request body/query/params validation middleware
    rate-limit.ts           # Rate limiter for register/login endpoints
    error-handler.ts        # Normalized JSON error formatter (Zod, ApiError, 500)
    not-found.ts            # 404 handler for unknown routes
  utils/
    api-error.ts            # ApiError class with statusCode
    api-response.ts         # Standard { success, message, data } envelope helper
    async-handler.ts        # Async route wrapper forwarding errors to Express
    jwt.ts                  # JWT sign/verify and cookie set/clear helpers
    password.ts             # bcryptjs hash/compare helpers (cost 10)
    serialize-user.ts       # Safe public user shape (excludes passwordHash/googleId)
  types/
    express.d.ts            # Express Request augmentation for user & validated inputs
```
