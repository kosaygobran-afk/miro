# Continue MIRO on another computer

Updated December 11, 2026.

Start from the remote `0.1.9` branch. When this handoff started, `origin/0.1.9` and `origin/main` both pointed to `96e67a0`, the engineering acceptance commit. The package and lockfile identify the application as `0.1.8`. Use the Git branch to find this handoff and the manifest to identify the package version. The companion guide lists work for the business owner, operations, finance and manual QA. [Owner launch guide](OWNER_LAUNCH_GUIDE.md)

## Open the project

On the other computer, run these commands from the repository after checking `git status`. Preserve any local changes before switching branches. In a fresh clone, `git switch 0.1.9` tracks the remote branch.

```sh
git status --short --branch
git fetch origin --prune
git switch 0.1.9
git pull --ff-only origin 0.1.9
node --version
npm ci
```

Use Node 22 and the committed lockfile. Read [AGENTS.md](../../AGENTS.md), the latest entries in the [project log](../PROJECT_STATUS.md), and the relevant installed Next.js guide in `node_modules/next/dist/docs/` before editing application code. Provision local configuration from the example files through the approved secret store. The Git branch is sufficient for credential-free builds and the disposable test harnesses. Use a separate workspace for fixtures and build output if the owner's server is active. [Local environment example](../../.env.example) · [Commerce environment example](../commerce/integration.env.example)

Give the next AI this instruction.

> Read AGENTS.md and this handoff. Compare the current branch and new evidence with the status below. Take the first unfinished engineering item that can run with disposable data, reproduce it, and continue through implementation and verification. Log the outcome, command, environment, and any remaining decision in PROJECT_STATUS.md. Use OWNER_LAUNCH_GUIDE.md for external dependencies and approvals.

## Baseline and evidence

The December 11 source update builds on handoff commit `395e62f` on `0.1.9`. The working source passed 564 Node 22 tests, an optimized build and the disposable 86-migration rehearsal. The capped catalog benchmark passed at 100, 1,000 and 10,000 products. The settled buyer and management browser runs completed, and iPhone 17 Safari passed the Hebrew and English shopping UI checks in both orientations on the optimized fixture. Use the current matrix and project log to reproduce or extend a specific result. [Current acceptance matrix](CURRENT_ACCEPTANCE_MATRIX.md) · [Project status](../PROJECT_STATUS.md)

- The public checkout remains request-only. In Chromium, seven synthetic guest, customer and worker requests across both languages were saved with one creation audit each. The management replay passed 56 route renders and 11 workflow/access checks. The document browser suite passed 32 HTML/PDF/native-print combinations. [Customer journey](CUSTOMER_JOURNEY.md) · [Management and POS report](MANAGEMENT_WORKSPACE_ACCEPTANCE.md)
- GitHub Actions reported success for `96e67a0`, and Vercel reported that its deployment completed. On December 9 the public health endpoint returned HTTP 200 with database readiness true and both commerce configuration and official issuance false. Refresh release status before a rollout. [GitHub Actions run](https://github.com/kosaygobran-afk/miro/actions/runs/47699513377) · [Production health](https://miro-one-omega.vercel.app/api/health)
- The original clean Node 22.23.5 install and production build passed at the published baseline. The two outbox tests that cancelled at that checkpoint pass in the combined local tree. Keep the timeout and lease recovery tests in the release run.
- Treat the older “uncommitted” statements and snapshots in the readiness records as evidence for their original dates. Ignored screenshots, test reports, generated builds and local binaries must be regenerated on the other computer. Use synthetic customer, financial and catalog fixtures for QA. [Progress ledger](PROGRESS.md) · [Project log](../PROJECT_STATUS.md)

## Engineering work to pick up

| Order | Work                                                 | Where to start and what to verify                                                                                                                                                                                                                                                                       |
| ----- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Finish iOS and accessibility acceptance              | Use [iOS evidence](IOS_ACCEPTANCE.md) and the [simulator runbook](../tooling/IOS_SIMULATOR.md). Check the same-data storefront in Safari, then continue bilingual portrait and landscape shopping, authenticated management and POS, keyboard, VoiceOver and TalkBack.                                  |
| 2     | Prepare the approved database and security rehearsal | Use the local 86-migration evidence as a baseline. Refresh the read-only ledger and compare grants, policies and functions. Rehearse worker privacy and private access on approved restored staging before the rollout. [Database rollout](DATABASE_ROLLOUT.md) · [Security review](SECURITY_REPORT.md) |
| 3     | Complete management workflows                        | Preserve the seven persisted request-only cases and the supplier update regression. Exercise the flagged create, update, reopen, authorization, pagination and recovery paths. [Management and POS report](MANAGEMENT_WORKSPACE_ACCEPTANCE.md)                                                          |
| 4     | Review catalog findings and large data behavior      | Run `npm run audit:catalog -- --details` with approved read credentials and review links with the catalog owner. Use local database and browser evidence to check scale and loading behavior. [Performance report](PERFORMANCE_REPORT.md)                                                               |
| 5     | Complete POS, finance and document acceptance        | Use the workspace report to fill the remaining browser, expense, report and document gaps. Verify physical scanners, printers and cash drawer with QA. [POS acceptance](../commerce/POS_AND_ACCEPTANCE.md) · [Document layouts](../commerce/DOCUMENT_LAYOUTS.md)                                        |
| 6     | Extend browser and production-route measurement      | Cover authenticated account, management and POS routes and representative catalog photo loads. Reproduce cold and warm timings locally. Record platform, image, interaction and device differences. [Performance report](PERFORMANCE_REPORT.md)                                                         |
| 7     | Verify integration gates in the approved environment | Retain request-only checkout and mock-only local payment and email evidence. Stage hosted provider, email, job monitoring and fiscal acceptance with the appropriate owners. [Integration readiness](INTEGRATION_READINESS.md) · [Owner launch guide](OWNER_LAUNCH_GUIDE.md)                            |

## Commands and working rules

```sh
npm run lint
npm run typecheck
npm run format:check
npm run test:unit
npm run test:database
npm run test:restore
python3 scripts/verify-database.py --rehearse-018-rollout
npm run scan:secrets
NEXT_PUBLIC_SITE_URL=https://miro.example npm run build
npx playwright test --config=playwright.recovery.config.ts
git diff --check
```

Run the database checks with local PostgreSQL server binaries. Install the lockfile's Playwright browser before browser QA. Run the recovery fixture from an isolated checkout with ports 3100 and 54331 available. The shopper acceptance harness uses local PostgREST. Set `MIRO_POSTGREST_BIN` to a trusted installed executable if it is outside `PATH`. The simulator path requires a Mac with the prerequisites in its runbook. [Database rehearsal](../../scripts/verify-database.py) · [Commerce fixture](../../scripts/verify-commerce-integration.py) · [Recovery configuration](../../playwright.recovery.config.ts)

```sh
SHOPPING_REVIEW=1 python3 scripts/verify-commerce-integration.py
POS_REVIEW=1 POS_ENGINES=chromium python3 scripts/verify-commerce-integration.py
DOCUMENT_PREVIEW_REVIEW=1 COMMERCE_PRODUCTION=1 python3 scripts/verify-commerce-integration.py
```

Keep hosted migration application, provider trials, real emails, fiscal issuance, live financial actions and commercial activation in their owner-approved workflows. Preserve incompatible-migration ordering, server-priced checkout, role isolation, request/audit atomicity and idempotency. Keep environment exports, session transcripts, credentials, private history and generated evidence out of Git. Use [AGENTS.md](../../AGENTS.md) for the feature contracts and [OWNER_LAUNCH_GUIDE.md](OWNER_LAUNCH_GUIDE.md) for the approval and configuration checklist.
