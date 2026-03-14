# Service Accounts Checklist (Current Step)

Mark each account as you finish setup.

- [ ] Supabase (Postgres + Auth + Storage)

## Credential Mapping (for later .env)

- Supabase -> `DATABASE_URL` (required now)
- Supabase -> `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (reserved for next steps)

## Startup Mode

Before external credentials are ready, keep:

```env
SKIP_EXTERNAL_SERVICES=true
```

When credentials are ready, switch to:

```env
SKIP_EXTERNAL_SERVICES=false
```

## Payments (PayChangu)

- Configure a PayChangu account (sandbox first) and copy the webhook secret presented at https://developer.paychangu.com/docs/welcome.
- Add the following to `backend/.env` (or your Render dashboard):
  - `PAYCHANGU_CHECKOUT_URL` — sandbox/production checkout endpoint (`https://sandbox.paychangu.com/checkout`).
  - `PAYCHANGU_RETURN_URL` — the buyer route we redirect to after payment (e.g. `https://kwacha-auctions-frontend.vercel.app/dashboard`).
  - `PAYCHANGU_SECRET_KEY` (preferred) or `PAYCHANGU_API_KEY` — used by the webhook to verify the checkout.
  - `PAYCHANGU_WEBHOOK_SECRET` — used to verify the `Signature` header on `/api/v1/paychangu/webhook`.
  - `PAYCHANGU_API_URL` is optional unless you need to override the platform endpoint.
- Make sure your Vercel frontend has `NEXT_PUBLIC_API_BASE_URL` (or `NEXT_PUBLIC_API_URL`) pointing to `https://<your-render-app>.onrender.com/api/v1` so the UI does not default to `http://localhost:4000`.
