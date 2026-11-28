# Little Spartans web app (`web/`)

React 18 · TypeScript · Vite · Tailwind 3 · React Router 6 · TanStack Query 5

```bash
npm install
npm run dev     # http://localhost:5173, /api is proxied to the API on :3000
npm test
npm run build
```

## Structure
```
src/
  app/          router (role-based routes, lazy pages), query client
  config/       navigation.ts: menu per role (+ requirement IDs per item)
  features/     one folder per module: api.ts (TanStack Query hooks) + components
  layouts/      AppShell: desktop sidebar, mobile drawer, bottom nav (coach/parent)
  components/ui Button, Card, PageHeader, Spinner, Empty/Error states
  lib/api.ts    fetch wrapper → ApiError (problem+json)
```

## Principles
- **Server is the authority.** Route guards only improve UX; the API enforces permissions.
- **Every page has a URL** (deep links, back button work).
- **Accessible by default:** 44px tap targets, 16px base text, visible focus, labelled inputs, `#C93D04` for orange text/buttons (WCAG AA; the logo orange `#F4510B` is decoration only).
- **Mobile-first** for coaches and parents (bottom nav ≤ 4 items + More).
- **Lazy-loaded pages:** a parent never downloads admin code.
