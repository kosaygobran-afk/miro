# MIRO Website

MIRO is a Hebrew-first security and communications storefront built with Next.js and Supabase. It supports bilingual browsing, guest and account shopping, and checkout requests that staff review in the management console.

## Requirements

- Node.js 26 LTS. The website and CI read `engines.node` in `package.json`.
- npm 12.2.3 for development. Clean installs also work with the npm 11 version bundled with Node 26.
- Python 3.14 for the optional [background-removal worker](docs/PRODUCT_IMAGE_BACKGROUND_REMOVAL.md).

## First Run

```bash
npm ci
npm run dev
```

After upgrading Playwright, run `npx playwright install chromium firefox webkit` to match the browser binaries to the lockfile.

For maintenance, run `npm outdated` and `npm audit` before and after dependency changes. Keep Next.js, `@next/env` and `eslint-config-next` on the same release. Check the lint plugins' peer ranges before changing ESLint or TypeScript majors. The unit suite also uses the TypeScript compiler API.

Open:

- Hebrew: `http://localhost:3000/he`
- English: `http://localhost:3000/en`
- Development design preview: `http://localhost:3000/design-system`
- Development catalog preview: `http://localhost:3000/catalog-preview`

## Useful Commands

```bash
npm run typecheck
npm run lint
npm run build
npm run dev
```

## Environment Variables

Copy `.env.example` to `.env.local` when needed.

```bash
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

Public pages work without Supabase credentials through the local fallback catalog. Authentication and live catalog reads require a configured Supabase project; service-role access is server-only.

## Current Status

Start with the [MIRO project plan](docs/PROJECT_PLAN.md) for shipped features, pending work and the pilot checklist. See the [project status log](docs/PROJECT_STATUS.md) for dated verification and deployment details.
