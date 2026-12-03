// generate.js — POST /.netlify/functions/generate { username }
//
// Builds a "2026 in Review" for a GitHub username: checks the Netlify
// Database cache first (fresh < 24h), otherwise fetches GitHub live,
// computes stats, stores the review under a short share slug, and returns it.
//
// If no database is configured, the cache is skipped and the review is
// generated live every time (cached:false, db:false) — never an error.
const crypto = require('crypto');
const db = require('./db');
const { getUserStats, GitHubError } = require('./github');

const USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

function json(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function newSlug() {
  // 8 hex characters, e.g. "a3f9c1e7".
  return crypto.randomBytes(4).toString('hex');
}

function buildItems(stats) {
  const items = [];
  (stats.topRepos || []).forEach((repo, i) => {
    items.push({ kind: 'top_repo', label: repo.name, value: String(repo.stars), rank: i + 1 });
  });
  (stats.languages || []).forEach((lang, i) => {
    items.push({ kind: 'language', label: lang.language, value: String(lang.count), rank: i + 1 });
  });
  return items;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'method_not_allowed' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (_) {
    return json(400, { error: 'invalid_json' });
  }

  const username = typeof body.username === 'string' ? body.username.trim() : '';
  if (!USERNAME_RE.test(username)) {
    return json(400, { error: 'invalid_username' });
  }

  const dbAvailable = db.isAvailable();

  // 1. Cache lookup (only when a database is configured).
  if (dbAvailable) {
    const cached = await db.getCachedReview(username);
    if (cached) {
      return json(200, {
        slug: cached.slug,
        username: (cached.stats && cached.stats.username) || username,
        avatar_url: (cached.stats && cached.stats.avatar_url) || null,
        displayName: (cached.stats && cached.stats.displayName) || username,
        stats: cached.stats,
        cached: true,
        db: true,
        url: `/r/${cached.slug}`,
      });
    }
  }

  // 2. Fetch GitHub live.
  let stats;
  try {
    stats = await getUserStats(username);
  } catch (err) {
    if (err instanceof GitHubError && err.status === 404) {
      return json(404, { error: 'user_not_found' });
    }
    if (err instanceof GitHubError && err.status === 403) {
      return json(429, { error: 'rate_limited' });
    }
    console.error('[generate] GitHub fetch failed:', err.message);
    return json(502, { error: 'github_unavailable' });
  }

  // 3. Store under a unique slug (retry on the rare slug collision).
  let slug = newSlug();
  if (dbAvailable) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await db.saveReview({
          slug,
          githubUser: username,
          stats,
          items: buildItems(stats),
        });
        break;
      } catch (err) {
        // Unique-violation on slug (23505) → try a fresh slug; anything
        // else → keep going without a stored copy rather than failing.
        if (err.code === '23505' && attempt < 4) {
          slug = newSlug();
          continue;
        }
        console.error('[generate] save failed, continuing without cache:', err.message);
        break;
      }
    }
  }

  return json(200, {
    slug,
    username,
    avatar_url: stats.avatar_url || null,
    displayName: stats.displayName || username,
    stats,
    cached: false,
    db: dbAvailable,
    url: `/r/${slug}`,
  });
};
