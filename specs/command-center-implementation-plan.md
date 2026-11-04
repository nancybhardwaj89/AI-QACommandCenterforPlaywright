# AI QA Command Center — Implementation Plan

> Planner output. Derived from an inspection of the repository as it actually
> exists, not from assumptions.

## 1. What the repository actually contains

| Concern | Actual state |
| --- | --- |
| Runner | `@playwright/test` ^1.60.0, TypeScript, `"type": "commonjs"` |
| Test dir | `tests/` — 6 files, 14 tests, `PascalCase.Spec.ts` naming |
| Page objects | `pages/` — `LoginPage`, `ProductsPage`, `YourCartPage`, `YourInformationPage`, `OverviewPage`. No `BasePage`. |
| Fixtures | `fixtures/baseFixtures.ts` — extends base test with a logged-in `productsPage` |
| Utils | `utils/elementUtil.ts` — `ElementUtil` wrapper |
| Playwright projects | **exactly one**: `Google Chrome` (`channel: 'chrome'`, maximized, `headless: false`) |
| Reporters | `html` **and `allure-playwright`** — Allure is already wired |
| Allure tooling | `allure-commandline` ^2.42.1, scripts `allure:generate`, `allure:open` |
| npm scripts | `test`, `allure:generate`, `allure:open` |
| Tags | **none** |
| Environments | **none** — `dotenv` is commented out, `baseURL` is hardcoded |
| Credentials | `playwright.config.ts` `metadata.appUsername/appPassword`, read by the fixture |
| CI | `Jenkinsfile` (calls `npm run lint` / `lint:report`, which do not exist — pre-existing gap, out of scope) |

> Note: `AGENTS.md` documents a `src/pages` / `src/fixtures` / `src/utils` layout.
> The repository uses top-level `pages/`, `fixtures/`, `utils/`. The real layout wins;
> nothing is moved.

## 2. Gaps that block the required user journey

1. **No tags** → `Smoke`, `Regression`, `Sanity` cannot resolve to real tests.
2. **No environments** → the environment selector has nothing to select.
3. **`baseURL` is hardcoded** → an environment selection cannot take effect.
4. **Execution options** (video / screenshot / trace) are fixed in config.

## 3. Decisions (least-disruption principle)

| Decision | Rationale |
| --- | --- |
| Tag existing tests with Playwright's **native `{ tag: [...] }` option** | Additive metadata. Does **not** change test titles, bodies, or behaviour. `AGENTS.md` explicitly prescribes `@smoke` / `@regression` tagging. |
| Do **not** add Playwright projects | Only `Google Chrome` exists; the browser selector shows exactly the configured projects. |
| Minimal, default-preserving edits to `playwright.config.ts` | `baseURL`, `screenshot`, `video`, `trace` become `process.env.X ?? <current value>`. With no env vars set, behaviour is byte-for-byte identical. |
| Reuse npm scripts as the execution entry point | New `test:smoke` / `test:regression` / `test:sanity` scripts wrap the existing `npx playwright test`. The Command Center invokes `npm run test:smoke -- <flags>`. |
| Inject reporters on the CLI, always including `allure-playwright` and `html` | Keeps both existing reporters alive while adding a live NDJSON reporter. |
| `node:sqlite` (built into Node 24) | Zero native compilation on Windows; wrapped so `better-sqlite3` can replace it later. |
| Command Center lives entirely under `command-center/` | Nothing in `tests/`, `pages/`, `fixtures/`, `utils/` is restructured. |

## 4. Suite → tag mapping

| Suite | Tag | Meaning |
| --- | --- | --- |
| Smoke | `@smoke` | Fastest critical path |
| Sanity | `@sanity` | Happy-path coverage of each area |
| Regression | `@regression` | Every maintained test |
| Custom | user-supplied grep | Ad-hoc |
| All Tests | none | Whole suite |

Feature tags also applied: `@login`, `@products`, `@cart`, `@checkout`.
`tests/seed.spec.ts` is an empty codegen scaffold and is left untagged.

**Counts are never hardcoded.** They come from `npx playwright test --list --reporter=json`.

## 5. Live execution transport

```
npm run test:<suite> -- --reporter=html,allure-playwright,<live-reporter.cjs> ...
        │
        ├─ allure-results/            (Allure — detailed reporting)
        ├─ playwright-report/         (existing HTML reporter, preserved)
        └─ .command-center/runs/<id>.ndjson
                     │  tailed by backend
                     ▼
              WebSocket  ──►  React dashboard
                     │
                     ▼  on process exit
                  SQLite  (runs, test_results, ai_analyses)
```

The live reporter is a plain `.cjs` file so Playwright loads it with no build step.

## 6. Phases

1. Repository analysis — *this document*
2. Allure verification + tags + guarded config/env plumbing
3. Backend: discovery, execution, result processing, Allure, SQLite history
4. Frontend: dashboard, suites, execution controls, live stream, results
5. History: runs, trends, flaky detection, failure intelligence
6. AI: provider abstraction, grounded failure analysis, run summary, insights
7. Polish: error/empty/loading states, dark mode, demo data, README
