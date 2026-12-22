# Pitchora Server

Backend REST API for **Pitchora** (*"Find your turf. Book your hour. Play your game."*).

> **Note:** Step 2 adds the PostgreSQL + Prisma 7 schema, initial migration, and idempotent seed data. Feature modules (auth, turfs, bookings, payments, dashboards, and notifications) land in later steps.

## Tech Stack

- **Runtime:** Node.js + TypeScript
- **Framework:** Express 5
- **Database & ORM:** PostgreSQL (Neon) + Prisma 7 (`@prisma/adapter-pg` + `pg`)
- **Validation & Auth Helpers:** Zod, bcryptjs
- **Security & Middleware:** Helmet, CORS, Cookie Parser, dotenv

## Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local environment file from the example:

   ```bash
   cp .env.example .env
   ```

3. Configure Neon PostgreSQL in `.env` (see [Database Setup](#database-setup)), run migrations, and seed demo data.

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

## Demo Accounts (Demo Only)

Seeded accounts can have their passwords overridden via `SEED_ADMIN_PASSWORD`, `SEED_OWNER_PASSWORD`, and `SEED_PLAYER_PASSWORD` in `.env`.

| Role         | Email                | Default Demo Password |
| ------------ | -------------------- | --------------------- |
| `ADMIN`      | `admin@pitchora.com` | `Admin@123`           |
| `TURF_OWNER` | `owner@pitchora.com` | `Owner@123`           |
| `PLAYER`     | `player@pitchora.com`| `Player@123`          |

*(Additional realistic Bangladeshi player and owner accounts are also seeded for dashboard and admin views.)*

## Environment Variables

| Variable       | Default                 | Description                                                |
| -------------- | ----------------------- | ---------------------------------------------------------- |
| `PORT`         | `5000`                  | Port the HTTP server listens on                            |
| `NODE_ENV`     | `development`           | Runtime mode (`development`, `test`, `production`)         |
| `CLIENT_URL`   | `http://localhost:3000` | Allowed CORS origin with credentials enabled               |
| `DATABASE_URL` | *Required*              | Pooled PostgreSQL URL (`postgres://` / `postgresql://`)    |
| `DIRECT_URL`   | *Required*              | Direct PostgreSQL URL for Prisma migrations and seeding    |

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
prisma.config.ts            # Prisma 7 CLI config (schema path, seed command, DIRECT_URL)
prisma/
  schema.prisma             # Models, enums, indexes, and slotKey unique constraint
  seed.ts                   # Idempotent demo dataset seeder
  migrations/               # Versioned SQL migrations
src/
  server.ts                 # HTTP server startup and graceful shutdown
  app.ts                    # Express app setup, middleware, routes, error handling
  config/
    env.ts                  # Zod-validated environment configuration
  lib/
    prisma.ts               # PrismaClient singleton using @prisma/adapter-pg
  routes/
    index.ts                # Mounts feature routers under /api/v1
    health.route.ts         # GET /api/v1/health
  middlewares/
    error-handler.ts        # Normalized JSON error formatter (Zod, ApiError, 500)
    not-found.ts            # 404 handler for unknown routes
  utils/
    api-error.ts            # ApiError class with statusCode
    api-response.ts         # Standard { success, message, data } envelope helper
    async-handler.ts        # Async route wrapper forwarding errors to Express
```
