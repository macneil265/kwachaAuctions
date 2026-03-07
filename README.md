# KwachaAuctions Backend (Step-by-Step)

Current focus: **backend only**.

For this step, the goal is to verify service connectivity with clear startup logs:
1. Socket.IO
2. Supabase Postgres
3. Upstash Redis
4. Cloudinary
5. Resend

## Project Structure (Current)

```text
backend/
  src/
    core/
      config/
        env.ts
        prisma.ts
    app.ts
    server.ts
  prisma/
    schema.prisma
docs/
  setup/
    service-accounts-checklist.md
```

## Required Accounts for This Step

- Supabase

## Environment Setup

1. Copy env file:
```bash
cp backend/.env.example backend/.env
```

2. For local startup without external connections yet:
```env
SKIP_EXTERNAL_SERVICES=true
```

3. When ready to test real Supabase connection:
```env
SKIP_EXTERNAL_SERVICES=false
DATABASE_URL=postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres
```

## Run Backend

```bash
npm install
npm run prisma:generate --workspace backend
npm run dev:backend
```

## Local Error Logging

- Logs are written to `backend/<LOG_DIR>` (default: `backend/logs`)
- Combined logs: `backend/logs/backend.log`
- Error-only logs: `backend/logs/error.log`

## Test Endpoints

- `GET /health` -> backend alive
- `POST /api/v1/auth/register` -> create user account
- `POST /api/v1/auth/login` -> login and get JWT access token
- `POST /api/v1/auth/refresh` -> rotate access/refresh tokens
- `POST /api/v1/auth/logout` -> revoke refresh token session
- `GET /api/v1/auth/me` -> current user (Bearer token)
- `GET /api/v1/users/me` -> current user (Bearer token)
- `POST /api/v1/auctions` -> create auction (seller/admin only)
- `GET /api/v1/auctions` -> list auctions (public)
- `GET /api/v1/auctions/:id` -> get auction by id (public)
- `POST /api/v1/auctions/:id/bids` -> place bid (authenticated, non-seller, active auction)
- `GET /api/v1/admin/auctions/pending` -> pending moderation queue (admin)
- `PATCH /api/v1/admin/auctions/:id/approve` -> approve pending auction (admin)
- `PATCH /api/v1/admin/auctions/:id/reject` -> reject pending auction (admin)
- `GET /health/socket` -> Socket.IO initialized + connected client count
- `GET /health/db` -> checks Supabase Postgres connection
- `GET /health/db/ping` -> returns DB timestamp/version
- `GET /health/redis` -> checks Upstash Redis connectivity
- `GET /health/cloudinary` -> checks Cloudinary connectivity
- `GET /health/resend` -> checks Resend connectivity

Expected `GET /health/db` responses:
- `SKIP_EXTERNAL_SERVICES=true` -> skipped
- `SKIP_EXTERNAL_SERVICES=false` + valid `DATABASE_URL` -> connected
