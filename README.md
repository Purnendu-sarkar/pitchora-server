# Pitchora Server

Backend REST API for **Pitchora** (*"Find your turf. Book your hour. Play your game."*).

> **Note:** This is the Step 1 foundation. Feature modules (Prisma database schema, auth, turfs, bookings, payments, dashboards, and notifications) will land in later steps.

## Tech Stack

- **Runtime:** Node.js + TypeScript
- **Framework:** Express 5
- **Validation:** Zod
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

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Or build and run the compiled output:

   ```bash
   npm run build
   npm start
   ```

## Environment Variables

| Variable     | Default                 | Description                                  |
| ------------ | ----------------------- | -------------------------------------------- |
| `PORT`       | `5000`                  | Port the HTTP server listens on              |
| `NODE_ENV`   | `development`           | Runtime mode (`development`, `test`, `production`) |
| `CLIENT_URL` | `http://localhost:3000` | Allowed CORS origin with credentials enabled |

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
src/
  server.ts                 # HTTP server startup and graceful shutdown
  app.ts                    # Express app setup, middleware, routes, error handling
  config/
    env.ts                  # Zod-validated environment configuration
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
