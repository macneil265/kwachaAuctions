# KwachaAuctions Frontend

Next.js (App Router) + TypeScript + Tailwind CSS.

## Setup

1. Install dependencies from repo root:

```bash
npm install
```

2. Create env file:

```bash
cp frontend/.env.local.example frontend/.env.local
```

3. Start frontend:

```bash
npm run dev:frontend
```

## Implemented (Phase 0 + Phase 1)

- Professional base layout (header, footer, neutral styling)
- Landing page
- Auctions listing page (`/auctions`)
- Auction detail page (`/auctions/[id]`)
- Bid history table on detail page
- Typed API layer for backend integration

## Next

- Phase 2: real-time countdown + live bid feed + bid form via Socket.IO

## UI Guardrails

- Follow [uncodixify.md](/home/mackiee/Documents/applications/auction/uncodixify.md) for all frontend UI work.
- This is a hard rulebook to prevent generic AI-style UI patterns and keep a professional product look.
