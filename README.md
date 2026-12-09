# MIRO Website

MIRO is a Hebrew-first security and communications storefront built with Next.js and Supabase. It supports bilingual browsing, guest and account shopping, and checkout requests that staff review in the management console.

## Requirements

- Node.js 22, the version used in CI
- npm, using the committed `package-lock.json`

## First Run

```bash
npm ci
npm run dev
```

Open:

- Hebrew: `http://localhost:3000/he`
- English: `http://localhost:3000/en`
- Development design preview: `http://localhost:3000/design-system`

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

The app can build without Supabase credentials. Catalog and authentication flows require a configured project or a disposable fixture. Service-role access is server-only.

## Current Status

Use the [engineering handoff](docs/production-readiness/NEXT_ENGINEERING_HANDOFF.md) to continue on another computer. The [owner launch guide](docs/production-readiness/OWNER_LAUNCH_GUIDE.md) covers manual tasks, provider setup and approvals. The [project status log](docs/PROJECT_STATUS.md) records verification and deployments.
