# Uncodixify Rules For KwachaAuctions

Use this file as a hard UI constraint before generating or editing frontend code.

## Goal

Build a professional auction product UI that looks intentional and operational, not "AI-generated SaaS".

## Hard Bans

- No gradient-heavy sections as default UI language.
- No glassmorphism panels, glow effects, or frosted shells.
- No oversized radii (`>12px`) on cards, buttons, inputs, or panels.
- No decorative hero copy blocks inside app surfaces.
- No fake KPI cards/charts just to fill layout.
- No floating detached sidebars.
- No pill-style overload for controls.
- No decorative labels (`small`/eyebrow text) that are not product-critical.
- No transform-heavy hover animations (no `translate`, `scale` tricks for basic controls).
- No random color inventions outside project tokens.

## Required Style Direction

- Surfaces are layered and calm: base, elevated, overlay, subtle.
- Border-first hierarchy (clean 1px borders, subtle contrast).
- Compact controls:
  - Buttons/input heights: 36px to 40px
  - Radius: 8px to 10px max
- Typography:
  - Clear hierarchy only (`h1`, `h2`, body, metadata)
  - No decorative headline patterns
- Motion:
  - Keep transitions 100ms to 200ms
  - Use opacity/color transitions by default
- Layout:
  - Predictable responsive grid/flex
  - No ornamental whitespace

## Color Policy

Always use existing project tokens from `frontend/src/app/globals.css`.

Priority:
1. Existing app CSS variables/tokens in this repo.
2. If adding new token groups, extend current palette families only.
3. Never add ad-hoc inline hex colors in components.

## Component Policy

- Use `shadcn/ui` primitives and project wrappers as the default.
- Use `lucide-react` icons only.
- All icon-only actions must have visible tooltip labels.
- Tooltips must stay inside viewport and avoid overlap with fixed headers.

## Auction UX Rules

- Bid amounts and countdown are functional-first, high-contrast, easy to scan.
- Error states must be explicit and actionable.
- Status colors are semantic only (success/warning/error/info), never decorative.
- Dark mode must remain dim and neutral (X-style dim), not blue-neon.

## Pre-merge Checklist (Frontend)

- No banned pattern introduced.
- Light and dark themes both visually consistent.
- Keyboard navigation works for controls/dialog/dropdowns/tooltips.
- No hydration mismatch in dev console.
- Typecheck and build pass:
  - `npm run typecheck --workspace frontend`
  - `npm run build --workspace frontend`

