# Thalassa

Public hotel price finder for resort hotels in Greece and Bulgaria. It scrapes
prices from the hotels' booking engines, scores beach weather with Open-Meteo,
recommends the best stays, and tracks watchlisted stays with deal-alert emails.
It runs on Vercel. Domain model and glossary: `GLOSSARY.md`.

## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui.
- Scraping with axios and Cheerio; validation with Zod; dates with date-fns.
- Neon Postgres (`@neondatabase/serverless`) for tracking only; email through
  the Resend REST API.
- Vitest (jsdom and Testing Library for components) for unit tests; Biome
  through ultracite for lint and format.

## Layout

- `src/app/`: pages (`(marketing)`, `hotels`, `search`, `watchlist`) and API
  routes (`api/scrape`, `api/hotels`, `api/weather`, `api/watchlist`,
  `api/cron/*`).
- `src/domains/`: hotels, locations, scraping, weather, analysis, tracking,
  report.
  Config and pure logic, tests in each `__tests__/`; pages, API routes and
  components keep theirs in a `__tests__/` beside them too.
- `src/components/`: UI grouped by concern; `ui/` holds the shadcn primitives.
- `public/images/`: hotel and location images.
- `scripts/install-git-hooks.mjs`: installs lefthook on `pnpm install`.
- `scripts/price-report.ts`: `pnpm report`, a price comparison PDF for given
  dates.

## Commands

Use pnpm. Node comes from `.nvmrc`.

- `pnpm dev`: dev server with Turbopack.
- `pnpm lint` / `pnpm fix`: ultracite (Biome) check / auto-fix.
- `pnpm typecheck`: `tsc --noEmit`.
- `pnpm test`: Vitest once with coverage; fails below 90% lines, statements,
  branches or functions. `pnpm test:watch` watches, without coverage.
- `pnpm build`: production build.
- `pnpm ci:local`: lint, typecheck, test and build, fail-fast, as CI runs them.
- `pnpm report --checkin <YYYY-MM-DD> [--nights 7] [--adults 2]
  [--child-ages 2,6]`: compare prices across hotels and dates into `reports/`
  as a PDF (`docs/modules/report.md`). Use it when asked which hotels or dates
  are cheap or expensive; pass children by age, not by count.

Git hooks (lefthook): pre-commit runs Biome on staged files (check only),
commit-msg runs commitlint, pre-push runs `pnpm ci:local`. CI runs lint,
typecheck, test and build on every push to `main`, then the release.

## Rules

- Biome via ultracite is the only linter and formatter; do not add ESLint.
- `/api/scrape`, `/api/cron/scrape` and `pnpm report` hit the live booking
  sites. Do not run real scrapes in loops; unit tests stay network-free.
- Coverage stays at 90% or more on all four metrics (`vitest.config.ts`). It
  measures every file under `src/`, except the shadcn primitives in
  `components/ui/`, route layouts and type-only files. Component tests start
  with `// @vitest-environment jsdom`; no coverage-ignore comments.
- `GET /api/cron/scrape` (every 2 hours) and `GET /api/cron/digest` (daily,
  18:00 UTC) are called by cron-job.org with `Bearer CRON_SECRET`, not by
  `vercel.json`. Renaming them or changing their auth silently stops scheduled
  scraping and digests.
- Deal-alert email is off when any Resend variable in `.env.example` is unset;
  prices are still recorded.
- `src/domains/tracking/schema.sql` is the schema's source of truth; keep every
  statement idempotent.
- The 60/40 weather/price weighting in `analysis/combined-scorer.ts` drives
  every recommendation; change it only on purpose, with its tests.

## Workflow

- Branch from `main` as `<type>/<topic>` (e.g. `fix/pr-template-comment`).
- Conventional commits: `<type>(<scope>): <subject>`, imperative, at most 50
  characters. `commitlint.config.js` only relaxes body line length, so the
  format is a convention, not enforced, but it sets the release version.
- Open PRs with `.github/pull_request_template.md`, filling every section.
- Release: semantic-release on every push to `main` that passes CI
  (`release.config.mjs`); breaking changes major, `feat` minor, `fix` and
  `perf` patch. It commits `package.json` and `CHANGELOG.md` with `[skip ci]`.
- Vercel builds from GitHub; merging to `main` deploys production. Vercel
  ignores `[skip ci]`, so a release commit deploys production once more.
- Env vars live in Vercel; local values go in `.env.local` (names in
  `.env.example`).

## Docs

- `GLOSSARY.md`: glossary and persistence.
- `docs/modules/`: one page per domain, with how to add a hotel, location,
  scraping strategy or weather provider, the tracking cron and alerts, and the
  price report.

## Agent commands

Global Claude Code commands (defined in `~/.claude/commands`, not in this repo):

- `/create-commit`: conventional commits split by concern; the git hooks always run.
- `/create-pull-request`: push, open a PR from `.github/pull_request_template.md`, watch CI.
- `/cleanup`: check out main, pull, delete merged branches and their worktrees.
