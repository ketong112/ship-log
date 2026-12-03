# Ship Log — Your 2026 in Review

A Netlify Unwrapped Track 2 entry (year in review). Type any GitHub
username and get a shareable "2026 in Review" of their public GitHub
activity — repos created in 2026, stars, top languages, busiest month,
recent public commits, and more — as a share page at `/r/<slug>`.

- **Primitive:** Netlify Database (Postgres) — caches generated reviews for
  24 hours and serves share pages by slug.
- **Display name:** ardi ketong

## How it works

- `POST /.netlify/functions/generate` with `{ "username": "octocat" }`
  validates the username, checks the 24-hour cache in the database, fetches
  public GitHub data (no token), computes the stats, stores the review, and
  returns `{ slug, stats, cached, url: "/r/<slug>" }`.
- `GET /.netlify/functions/review?slug=<slug>` returns a stored review for
  the share page. Without a database it returns 503 (`db_unavailable`).
- All GitHub data comes from the unauthenticated public REST API, so stats
  are limited to public repos (max 100) and public events (max 100, last
  90 days). The response says so honestly via `dataNote` and the streak /
  commit labels.

## Run locally

```bash
npm install
netlify dev
```

Open http://localhost:8888. Without a linked database, `generate` still
works live against GitHub and reports `cached: false, db: false`; `review`
returns 503 until a database is linked.

## Provision the database (manual steps, after linking the repo to Netlify)

1. `netlify link` — link this repo to the Netlify site.
2. `netlify db init` — interactive setup: provisions the Netlify Database
   for the site (this injects `NETLIFY_DATABASE_URL` at runtime; nothing is
   hardcoded in the code).
3. Apply the schema once:
   `psql "$NETLIFY_DATABASE_URL" -f schema.sql`
   (or run the contents of `schema.sql` in the Netlify Database dashboard
   SQL editor).
4. `netlify deploy --build` to deploy a **draft (Deploy Preview)**.
   ⚠️ DO NOT use `--prod` until 13–14 Dec — production deploy + submit
   happen only then, and no new production deploys are allowed after the
   15 Dec deadline until winners are announced (18 Dec).

## Files

- `netlify.toml` — build settings + `/r/*` SPA-style redirect for share pages.
- `netlify/functions/db.js` — Postgres helper; no-op when
  `NETLIFY_DATABASE_URL` is unset (never crashes).
- `netlify/functions/github.js` — public GitHub REST fetching + stats.
- `netlify/functions/generate.js` — POST generate endpoint.
- `netlify/functions/review.js` — GET review-by-slug endpoint.
- `schema.sql` — `reviews` + `review_items` tables.
