## Agent Notes for KwachaAuctions

### Current Phase
- **Focus**: Frontend integration and auth UX.
- **Backend**: Core features implemented (auth, auctions, bidding, proxy/anti-sniping, Socket.IO, Redis, Supabase, Cloudinary, Resend).
- **Frontend**: Next.js + Tailwind app scaffolded in `frontend/`; Uncodixify rules in `uncodixify.md`.

### Last Completed Work
- Implemented real-time bidding with:
  - Proxy/max-bid engine.
  - Anti-sniping end-time extensions.
  - Rate limiting + deduplication via Redis.
  - Socket.IO rooms per auction with `bid:placed` broadcasts.
- Configured Google OAuth:
  - `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET`, `OAUTH_GOOGLE_REDIRECT_URI` set in `backend/.env`.
  - `GET /api/v1/auth/providers` returns `google` as `enabled: true`.

### Next Recommended Steps
- **Auth UI (frontend)**:
  - Build `/auth` page with:
    - Email/password register + login calling `/api/v1/auth/register` and `/api/v1/auth/login`.
    - “Continue with Google” button that:
      - Calls `GET /api/v1/auth/providers`.
      - If `google.enabled`, calls `POST /api/v1/auth/providers/google/link` (with Bearer access token).
      - Redirects browser to the returned `authorizationUrl`.
  - Parse query params on redirect back (e.g. `?oauth=google&status=linked`) and show clear status messages.
- **Auction UI**:
  - `/auctions`: list view using `GET /api/v1/auctions`.
  - `/auctions/[id]`: detail view using `GET /api/v1/auctions/:id` and bid history endpoint.
  - Wire Socket.IO client to join `auction:{id}` room and live-update current price + bid feed.

### Design & UX Rules
- Always apply `uncodixify.md`:
  - No gradients, glassmorphism, glow effects, or oversized radii.
  - Neutral, professional palette; one accent color only.
  - Flat, border-first components; minimal motion.
- Use existing tokens from `frontend/src/app/globals.css` for colors/spacing.
- Layout should feel like a serious product dashboard, not a marketing site.

### Environment & Commands
- **Backend dev**:
  - `npm install`
  - `npm run prisma:generate --workspace backend`
  - `npm run dev:backend`
- **Frontend dev**:
  - `npm run dev:frontend`
  - Env: `frontend/.env.local` with:
    - `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000/api/v1`
    - `NEXT_PUBLIC_SOCKET_URL=http://localhost:4000`
- **Typecheck & build**:
  - `npm run typecheck`
  - `npm run build --workspace backend`

