// generate.mjs — POST /.netlify/functions/generate { username }
//
// Builds a "2026 in Review" for a GitHub username: checks the Netlify
// Database cache first (fresh < 24h), otherwise fetches GitHub live,
// computes stats, stores the review under a short share slug, and returns it.
//
// If no database is configured, the cache is skipped and the review is
// generated live every time (cached:false, db:false) — never an error.
//
// Modern Netlify Functions format (default-exported Request handler).
// This matters: only this format gets NETLIFY_DB_URL auto-injected by
// Netlify Database. The old Lambda-compatibility format
// (exports.handler) does NOT receive the connection string.
import crypto from 'node:crypto';
import { getCachedReview, isAvailable, saveReview } from '../shared/db.mjs';
import { getUserStats, GitHubError } from '../shared/github.mjs';

const USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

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

export default async (req) => {
  if (req.method !== 'POST') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }

  let body;
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch (_) {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  const username = typeof body.username === 'string' ? body.username.trim() : '';
  if (!USERNAME_RE.test(username)) {
    return Response.json({ error: 'invalid_username' }, { status: 400 });
  }

  const dbAvailable = isAvailable();

  // 1. Cache lookup (only when a database is configured).
  if (dbAvailable) {
    const cached = await getCachedReview(username);
    if (cached) {
      return Response.json(
        {
          slug: cached.slug,
          username: (cached.stats && cached.stats.username) || username,
          avatar_url: (cached.stats && cached.stats.avatar_url) || null,
          displayName: (cached.stats && cached.stats.displayName) || username,
          stats: cached.stats,
          cached: true,
          db: true,
          url: `/r/${cached.slug}`,
        },
        { status: 200 }
      );
    }
  }

  // 2. Fetch GitHub live.
  let stats;
  try {
    stats = await getUserStats(username);
  } catch (err) {
    if (err instanceof GitHubError && err.status === 404) {
      return Response.json({ error: 'user_not_found' }, { status: 404 });
    }
    if (err instanceof GitHubError && err.status === 403) {
      return Response.json({ error: 'rate_limited' }, { status: 429 });
    }
    console.error('[generate] GitHub fetch failed:', err.message);
    return Response.json({ error: 'github_unavailable' }, { status: 502 });
  }

  // 3. Store under a unique slug (retry on the rare slug collision).
  let slug = newSlug();
  if (dbAvailable) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await saveReview({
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

  return Response.json(
    {
      slug,
      username,
      avatar_url: stats.avatar_url || null,
      displayName: stats.displayName || username,
      stats,
      cached: false,
      db: dbAvailable,
      url: `/r/${slug}`,
    },
    { status: 200 }
  );
};
