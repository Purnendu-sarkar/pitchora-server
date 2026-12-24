# Pitchora Server

Backend REST API for **Pitchora** (*"Find your turf. Book your hour. Play your game."*).

## Live Deployment

- **API Base URL (Render):** https://pitchora-server.onrender.com
- **Health Check:** https://pitchora-server.onrender.com/api/v1/health
- **Client App (Vercel):** https://pitchora-client.vercel.app

> **Deployment Notes:**
> - On Render's free tier, the service spins down after idle periods; allow ~30–50 seconds for the first request after sleep.
> - In production, ensure `CLIENT_URL` (`https://pitchora-client.vercel.app`), `SERVER_PUBLIC_URL` (`https://pitchora-server.onrender.com`), and `GOOGLE_REDIRECT_URI` (`https://pitchora-client.vercel.app/api/v1/auth/google/callback`) are set to the live origins.

## Tech Stack

- **Runtime:** Node.js + TypeScript
- **Framework:** Express 5
- **Database & ORM:** PostgreSQL (Neon) + Prisma 7 (`@prisma/adapter-pg` + `pg`)
- **Authentication & Security:** JWT (`jsonwebtoken` in `httpOnly` cookie), `bcryptjs`, Google OAuth 2.0, `express-rate-limit`, Helmet, CORS, Cookie Parser, Zod
- **Media, Payments & Docs:** Multer + Cloudinary (`cloudinary`), SSLCommerz Hosted Checkout + Validation API, PDFKit, Brevo HTTPS API + Nodemailer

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

### Auth & Admin User Endpoints

| Method  | Path                             | Access                | Success Status |
| ------- | -------------------------------- | --------------------- | -------------- |
| `POST`  | `/api/v1/auth/register`          | Public (rate-limited) | `201`          |
| `POST`  | `/api/v1/auth/login`             | Public (rate-limited) | `200`          |
| `POST`  | `/api/v1/auth/logout`            | Public                | `200`          |
| `GET`   | `/api/v1/auth/me`                | Authenticated         | `200`          |
| `GET`   | `/api/v1/auth/google`            | Public                | `302`          |
| `GET`   | `/api/v1/auth/google/callback`   | Public (OAuth state)  | `302`          |
| `GET`   | `/api/v1/admin/users`            | `ADMIN`               | `200`          |
| `PATCH` | `/api/v1/admin/users/:id/role`   | `ADMIN`               | `200`          |
| `PATCH` | `/api/v1/admin/users/:id/status` | `ADMIN`               | `200`          |

### Google OAuth Setup

1. Open the **Google Cloud Console** → **APIs & Services** → **Credentials** and create an **OAuth 2.0 Client ID** (Web application).
2. Add your frontend origin (e.g. `http://localhost:3000`) under **Authorized JavaScript origins**.
3. Add the **Authorized redirect URI** pointing through the frontend origin's rewrite proxy, e.g. `http://localhost:3000/api/v1/auth/google/callback` (so the auth cookie is set first-party).
4. Copy `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` into `.env`. (When omitted, Google login routes return `503` while email/password auth continues working normally.)

## Turf Endpoints & Rules

| Method   | Path                                 | Who                      | Notes                                                  |
| -------- | ------------------------------------ | ------------------------ | ------------------------------------------------------ |
| `GET`    | `/api/v1/turfs`                      | Public                   | `APPROVED` only; search, filter, sort, and pagination  |
| `GET`    | `/api/v1/turfs/:slug`                | Public                   | Single `APPROVED` turf by slug, else `404`             |
| `GET`    | `/api/v1/turfs/mine`                 | `TURF_OWNER`             | Own turfs across all statuses (`?status=`, paginated)  |
| `GET`    | `/api/v1/turfs/mine/:id`             | `TURF_OWNER`             | Single own turf (`404` if missing or owned by another) |
| `POST`   | `/api/v1/turfs`                      | `TURF_OWNER`             | Creates `PENDING` turf, generates slug, notifies admins|
| `PATCH`  | `/api/v1/turfs/:id`                  | `TURF_OWNER` (own)       | Updates own non-suspended turf (slug stays unchanged)  |
| `DELETE` | `/api/v1/turfs/:id`                  | `TURF_OWNER` (own)/`ADMIN`| Deletes turf + Cloudinary images if no bookings exist  |
| `POST`   | `/api/v1/turfs/:id/images`           | `TURF_OWNER` (own)/`ADMIN`| Multipart (`images`), max 5/req, 5 MB each, cap 8/turf |
| `DELETE` | `/api/v1/turfs/:id/images/:imageId`  | `TURF_OWNER` (own)/`ADMIN`| Deletes Cloudinary asset + `TurfImage` row             |
| `GET`    | `/api/v1/admin/turfs`                | `ADMIN`                  | All turfs with `?status=`, `?search=`, paginated       |
| `PATCH`  | `/api/v1/admin/turfs/:id/status`     | `ADMIN`                  | Approves, rejects (requires reason), or suspends turf  |

- **Public listing query parameters:** `search` (case-insensitive across name/area/address/description), `area`, `sportType` (`FOOTBALL | CRICKET | BADMINTON | MULTI_SPORT`), `minPrice`, `maxPrice`, `sort` (`newest | price_asc | price_desc | name_asc`), `page` (default `1`), `limit` (default `9`, max `50`).
- **Re-approval rule:** Editing an `APPROVED` turf resets its status to `PENDING`, clears `rejectionReason`, and notifies admins before it can appear publicly again.
- **Delete rule:** Deleting a turf with any existing bookings is rejected with `409 Conflict` so booking history is preserved (use `SUSPENDED` instead).

## Booking Lifecycle & Endpoints

```text
Player requests slot -> PENDING_APPROVAL -> (owner approves) -> APPROVED -> (Step 8 payment) -> CONFIRMED -> COMPLETED
                                  |                                |
                             (owner rejects)                (past holdExpiresAt)
                                  v                                v
                               REJECTED                         EXPIRED
           (active booking cancelled by player/owner/admin) -> CANCELLED
```

- **Slot lock & expiry:** Active bookings (`PENDING_APPROVAL`, `APPROVED`, `CONFIRMED`) hold a unique `slotKey` (`<turfId>:<YYYY-MM-DD>:<startHour>`), preventing concurrent double bookings at the database level (`409 Conflict` on `P2002`). Pending holds expire after 6 hours (or slot start, whichever is sooner); approved unpaid holds expire after 30 minutes (or slot start). Lazy expiry runs automatically on availability, create, list, detail, and transition calls using **Asia/Dhaka** time.

| Method  | Path                                | Who                         | Notes                                                        |
| ------- | ----------------------------------- | --------------------------- | ------------------------------------------------------------ |
| `GET`   | `/api/v1/turfs/:slug/availability`  | Public                      | Query `date=YYYY-MM-DD`; returns `AVAILABLE \| BOOKED \| PAST` |
| `POST`  | `/api/v1/bookings`                  | `PLAYER`                    | Requests 1-hour slot, snapshots price, notifies turf owner   |
| `GET`   | `/api/v1/bookings/mine`             | `PLAYER`                    | Own bookings (`?status=`, paginated newest first)            |
| `GET`   | `/api/v1/bookings/owner`            | `TURF_OWNER`                | Own turfs' queue (`?status=`, `?date=`, pending first)       |
| `GET`   | `/api/v1/bookings/:id`              | Player / Owner / `ADMIN`    | Single booking (`404` for unrelated users)                   |
| `PATCH` | `/api/v1/bookings/:id/approve`      | `TURF_OWNER` (own)          | `PENDING_APPROVAL` → `APPROVED` (30-min payment hold)        |
| `PATCH` | `/api/v1/bookings/:id/reject`       | `TURF_OWNER` (own)          | `PENDING_APPROVAL` → `REJECTED`, clears `slotKey`            |
| `PATCH` | `/api/v1/bookings/:id/cancel`       | Player / Owner / `ADMIN`    | Active booking → `CANCELLED`, clears `slotKey`               |
| `PATCH` | `/api/v1/bookings/:id/complete`     | `TURF_OWNER` (own)/`ADMIN`  | `CONFIRMED` after slot end → `COMPLETED`                     |
| `GET`   | `/api/v1/admin/bookings`            | `ADMIN`                     | All bookings (`?status=`, `?search=`, paginated)             |

### Cloudinary Image Upload Setup

1. Create a free account at **Cloudinary** and open the Dashboard.
2. Copy your **Cloud Name**, **API Key**, and **API Secret** into `.env` (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`).
3. If any of the three variables is missing, `POST /api/v1/turfs/:id/images` returns `503 Image upload is not configured` while all other turf routes keep working.

## Payments (SSLCommerz), PDF Invoices & Email

- **Server-side verification:** Browser redirects never confirm a booking. Both `POST /api/v1/payments/success` and `POST /api/v1/payments/ipn` call a shared idempotent validator that queries SSLCommerz's `validationserverAPI.php` with `val_id` and verifies `VALID`/`VALIDATED`, `tran_id`, integer `totalPrice`, and `BDT` currency before marking the payment `SUCCESS` and the booking `CONFIRMED` + `PAID`.
- **Local vs deployed IPN:** SSLCommerz's server-to-server IPN cannot reach `http://localhost:5000`, so locally the `success` callback + validation API path confirms the booking; once deployed with a public `SERVER_PUBLIC_URL`, both IPN and `success` work through the same idempotent function.
- **PDF Invoice:** `GET /api/v1/bookings/:id/invoice` streams an `application/pdf` invoice (`pdfkit`) for `PAID` bookings to the booking's player, turf owner, or admin.
- **Transactional Email (Brevo HTTPS API + SMTP fallback):** Uses the Brevo HTTPS API (`BREVO_API_KEY`) as primary transport (needed because Render blocks outbound SMTP), falls back to Nodemailer SMTP (`SMTP_*` + `MAIL_FROM`) for local development, and logs-and-skips cleanly without failing requests when neither is configured. Sends a welcome email on registration (email/password or first-time Google sign-up), a confirmation email on any admin role transition (`PLAYER`, `TURF_OWNER`, or `ADMIN`), and booking payment confirmation emails.

| Method | Path                             | Who                    | Notes                                                       |
| ------ | -------------------------------- | ---------------------- | ----------------------------------------------------------- |
| `POST` | `/api/v1/payments/initiate`      | `PLAYER` (own)         | Validates `APPROVED` + unpaid hold; creates `INITIATED` row |
| `POST` | `/api/v1/payments/success`       | SSLCommerz callback    | Runs shared `val_id` validation, redirects to client result |
| `POST` | `/api/v1/payments/fail`          | SSLCommerz callback    | Marks attempt `FAILED` (booking stays retryable)            |
| `POST` | `/api/v1/payments/cancel`        | SSLCommerz callback    | Marks attempt `CANCELLED` (booking stays retryable)         |
| `POST` | `/api/v1/payments/ipn`           | SSLCommerz IPN         | Same idempotent `val_id` validation; returns `200` JSON     |
| `GET`  | `/api/v1/payments/mine`          | `PLAYER`               | Own payment attempts with booking + turf summary            |
| `GET`  | `/api/v1/payments/owner`         | `TURF_OWNER`           | Turf payments + `totalEarned` summary                       |
| `GET`  | `/api/v1/admin/payments`         | `ADMIN`                | All payments (`?status=`, `?search=`) + totals summary      |
| `GET`  | `/api/v1/bookings/:id/invoice`   | Player / Owner / Admin | Streams PDF invoice for `PAID` bookings (`400` if unpaid)   |

## Dashboard Analytics Endpoints

All dashboard endpoints run `expireStaleBookings()` first and return real aggregated counts, `bookingsByStatus`, `revenueLast7Days` / `last7Days` (Asia/Dhaka dates, zero-filled), and recent serialized items.

| Method | Path                       | Who          | Response Highlights                                                |
| ------ | -------------------------- | ------------ | ------------------------------------------------------------------ |
| `GET`  | `/api/v1/dashboard/player` | `PLAYER`     | Booking counts, `totalSpent`, 7-day bookings series, recent 5      |
| `GET`  | `/api/v1/dashboard/owner`  | `TURF_OWNER` | Turf/booking counts, `totalEarned`, `thisMonthEarned`, `topTurfs`  |
| `GET`  | `/api/v1/dashboard/admin`  | `ADMIN`      | User/turf/booking/revenue totals, `usersByRole`, recent 5 lists    |

## Reviews, Wishlist & Notifications Endpoints

| Method   | Path                                   | Who                   | Success / Notes                                              |
| -------- | -------------------------------------- | --------------------- | ------------------------------------------------------------ |
| `GET`    | `/api/v1/turfs/:slug/reviews`          | Public (optional auth)| `200` paginated reviews, rating distribution & `isMine`      |
| `GET`    | `/api/v1/turfs/:slug/reviews/eligibility`| `PLAYER`            | `200` `{ canReview, reason, myReview }`                      |
| `POST`   | `/api/v1/turfs/:slug/reviews`          | `PLAYER` (`COMPLETED`)| `201` creates review once per turf (`403` no booking, `409` dup) |
| `PATCH`  | `/api/v1/reviews/:id`                  | `PLAYER` (own)        | `200` updates own rating/comment (`404` otherwise)           |
| `DELETE` | `/api/v1/reviews/:id`                  | `PLAYER` (own)        | `200` deletes own review (`404` otherwise)                   |
| `GET`    | `/api/v1/wishlist`                     | `PLAYER`              | `200` paginated approved wishlisted turfs                    |
| `GET`    | `/api/v1/wishlist/ids`                 | `PLAYER`              | `200` `{ turfIds }` for fast card heart state                |
| `POST`   | `/api/v1/wishlist/:turfId`             | `PLAYER`              | `200` idempotent add (`404` if not approved/missing)         |
| `DELETE` | `/api/v1/wishlist/:turfId`             | `PLAYER`              | `200` idempotent remove                                      |
| `GET`    | `/api/v1/notifications`                | Any authenticated     | `200` paginated own notifications (`?unreadOnly=true`)       |
| `GET`    | `/api/v1/notifications/unread-count`   | Any authenticated     | `200` `{ count }`                                            |
| `PATCH`  | `/api/v1/notifications/:id/read`       | Any authenticated     | `200` idempotent mark-read (`404` if not own)                |
| `PATCH`  | `/api/v1/notifications/read-all`       | Any authenticated     | `200` `{ updated }` marks all own unread as read             |

## Demo Accounts (Demo Only)

Hero demo accounts (plus supporting seeded accounts, passwords overridable via `HERO_*_PASSWORD` / `SEED_*_PASSWORD` in `.env`):

| Role         | Email                              | Default Demo Password |
| ------------ | ---------------------------------- | --------------------- |
| `ADMIN`      | `dsr102.purnendu@gmail.com`        | `HeroAdmin@123`       |
| `TURF_OWNER` | `hellopurnendusarkar590@gmail.com` | `HeroOwner@123`       |
| `PLAYER`     | `saikat21112@gmail.com`            | `HeroPlayer@123`      |

*(Additional supporting Bangladeshi accounts are seeded including `admin@pitchora.com` / `Admin@123`, `owner@pitchora.com` / `Owner@123`, and `player@pitchora.com` / `Player@123`.)*

## Environment Variables

| Variable                | Default                 | Description                                                            |
| ----------------------- | ----------------------- | ---------------------------------------------------------------------- |
| `PORT`                  | `5000`                  | Port the HTTP server listens on                                        |
| `NODE_ENV`              | `development`           | Runtime mode (`development`, `test`, `production`)                     |
| `CLIENT_URL`            | `http://localhost:3000` | Allowed CORS origin with credentials enabled                           |
| `DATABASE_URL`          | *Required*              | Pooled PostgreSQL URL (`postgres://` / `postgresql://`)                |
| `DIRECT_URL`            | *Required*              | Direct PostgreSQL URL for Prisma migrations and seeding                |
| `JWT_SECRET`            | *Required*              | Secret key used to sign auth JWTs (minimum 32 characters)              |
| `GOOGLE_CLIENT_ID`      | *Optional*              | Google OAuth 2.0 client ID                                             |
| `GOOGLE_CLIENT_SECRET`  | *Optional*              | Google OAuth 2.0 client secret                                         |
| `GOOGLE_REDIRECT_URI`   | *Optional*              | OAuth callback URI via frontend origin (`/api/v1/auth/google/callback`)|
| `CLOUDINARY_CLOUD_NAME` | *Optional*              | Cloudinary cloud name for turf image uploads                           |
| `CLOUDINARY_API_KEY`    | *Optional*              | Cloudinary API key for turf image uploads                              |
| `CLOUDINARY_API_SECRET` | *Optional*              | Cloudinary API secret for turf image uploads                           |
| `SERVER_PUBLIC_URL`     | `http://localhost:5000` | Public API base URL used for SSLCommerz callback/IPN URLs              |
| `SSLCOMMERZ_STORE_ID`   | *Optional*              | SSLCommerz store ID (payment init returns `503` if missing)            |
| `SSLCOMMERZ_STORE_PASSWORD` | *Optional*          | SSLCommerz store password                                              |
| `SSLCOMMERZ_IS_SANDBOX` | `true`                  | Uses `sandbox.sslcommerz.com` when `true`, `securepay` when `false`    |
| `BREVO_API_KEY`         | *Optional*              | Primary Brevo HTTPS API key for email delivery (recommended on Render) |
| `SMTP_HOST`             | *Optional*              | SMTP fallback hostname for local email delivery                        |
| `SMTP_PORT`             | *Optional*              | SMTP server port (e.g. `587` or `465`)                                 |
| `SMTP_USER`             | *Optional*              | SMTP username                                                          |
| `SMTP_PASS`             | *Optional*              | SMTP password                                                          |
| `MAIL_FROM`             | *Optional*              | Sender address for confirmation emails                                 |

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
    cloudinary.ts           # Cloudinary upload_stream and asset delete helpers
    mailer.ts               # Brevo HTTPS API + Nodemailer SMTP mailer helper
  modules/
    auth/                   # Register, login, logout, /me, Google OAuth flow
    admin/                  # Admin user, turf moderation, booking, and payment routes
    booking/                # Availability, booking lifecycle, lazy expiry, slotKey concurrency
    dashboard/              # Role-specific analytics (counts, 7-day Dhaka charts, top turfs)
    notification/           # Unified createNotification helpers, unread count, mark-read APIs
    payment/                # SSLCommerz checkout, validation/IPN, PDF invoices, emails
    review/                 # Completed-booking-gated reviews, eligibility, distributions
    turf/                   # Public listing/detail, owner CRUD, image upload, ratings
    wishlist/               # Idempotent wishlist add/remove, IDs lookup, approved cards
  routes/
    index.ts                # Mounts feature routers under /api/v1
    health.route.ts         # GET /api/v1/health
  middlewares/
    authenticate.ts         # Verifies httpOnly JWT cookie (required & optional variants)
    authorize.ts            # Role guard middleware (authorize(...roles))
    upload.ts               # Multer memory storage + image mime/size/count limits
    validate.ts             # Zod request body/query/params validation middleware
    rate-limit.ts           # Rate limiter for register/login endpoints
    error-handler.ts        # Normalized JSON error formatter (Zod, Multer, ApiError, 500)
    not-found.ts            # 404 handler for unknown routes
  utils/
    api-error.ts            # ApiError class with statusCode
    api-response.ts         # Standard { success, message, data, meta? } envelope helper
    async-handler.ts        # Async route wrapper forwarding errors to Express
    dhaka-time.ts           # Asia/Dhaka date/hour calculations independent of server TZ
    jwt.ts                  # JWT sign/verify and cookie set/clear helpers
    password.ts             # bcryptjs hash/compare helpers (cost 10)
    serialize-user.ts       # Safe public user shape (excludes passwordHash/googleId)
  types/
    express.d.ts            # Express Request augmentation for user & validated inputs
```
