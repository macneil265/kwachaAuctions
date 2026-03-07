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
