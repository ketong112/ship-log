// db.mjs — Postgres helper for Ship Log (Netlify Database).
//
// The connection string comes from the NETLIFY_DB_URL environment
// variable, which Netlify Database injects at runtime into Functions
// written in the modern format (default-exported Request handler).
// The legacy NETLIFY_DATABASE_URL from the old Neon extension is
// NOT set by Netlify Database — it is kept only as a fallback for
// local dev. No secret is ever written in code.
//
// If the variable is missing (local dev without a linked database, or
// the database is not provisioned yet), every cache function becomes
// a no-op: generate still runs live against the GitHub API and reports
// cached:false, db:false. Nothing here may throw for that reason.
import pg from 'pg';

const { Pool } = pg;

const connectionString = process.env.NETLIFY_DB_URL || process.env.NETLIFY_DATABASE_URL || '';

let pool = null;
if (connectionString) {
  // The hosted database (Neon) requires SSL; the local dev database
  // does not support it, so SSL is only enabled for non-local hosts.
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  pool = new Pool({
    connectionString,
    max: 5,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  pool.on('error', (err) => {
    console.error('[db] idle pool error:', err.message);
  });
}

function isAvailable() {
  return pool !== null;
}

async function query(text, params) {
  if (!pool) return null;
  return pool.query(text, params);
}

// Find a cached review for a username, refreshed within the last 24 hours.
// Returns the row ({ slug, stats, updated_at }) or null.
async function getCachedReview(username) {
  if (!pool) return null;
  try {
    const res = await pool.query(
      `SELECT slug, stats, updated_at
         FROM reviews
        WHERE github_user = $1
          AND updated_at > now() - interval '24 hours'
        ORDER BY updated_at DESC
        LIMIT 1`,
      [username]
    );
    return res.rows[0] || null;
  } catch (err) {
    console.error('[db] getCachedReview failed:', err.message);
    return null;
  }
}

// Save (or refresh) a review and its items. Returns the slug.
async function saveReview({ slug, githubUser, stats, items }) {
  if (!pool) return slug;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `INSERT INTO reviews (slug, github_user, stats)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE
          SET stats = EXCLUDED.stats, updated_at = now()
       RETURNING id`,
      [slug, githubUser, stats]
    );
    const reviewId = res.rows[0].id;
    await client.query('DELETE FROM review_items WHERE review_id = $1', [reviewId]);
    for (const item of items || []) {
      await client.query(
        `INSERT INTO review_items (review_id, kind, label, value, rank)
         VALUES ($1, $2, $3, $4, $5)`,
        [reviewId, item.kind, item.label, item.value != null ? String(item.value) : null, item.rank || 0]
      );
    }
    await client.query('COMMIT');
    return slug;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    console.error('[db] saveReview failed:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

// Look up a review by its share slug. Returns the row or null.
async function getReviewBySlug(slug) {
  if (!pool) return null;
  try {
    const res = await pool.query(
      `SELECT slug, github_user, stats, created_at
         FROM reviews
        WHERE slug = $1
        LIMIT 1`,
      [slug]
    );
    return res.rows[0] || null;
  } catch (err) {
    console.error('[db] getReviewBySlug failed:', err.message);
    return null;
  }
}

export { isAvailable, query, getCachedReview, saveReview, getReviewBySlug };
