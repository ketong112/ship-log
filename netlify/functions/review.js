// review.js — GET /.netlify/functions/review?slug=<slug>
//
// Returns a previously generated review for its share page.
// 404 if the slug is unknown; 503 if no database is configured/available
// (without a database there is nothing stored to look up).
const db = require('./db');

function json(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') {
    return json(405, { error: 'method_not_allowed' });
  }

  const slug = (event.queryStringParameters && event.queryStringParameters.slug) || '';
  if (!slug) {
    return json(400, { error: 'missing_slug' });
  }

  if (!db.isAvailable()) {
    return json(503, { error: 'db_unavailable' });
  }

  const review = await db.getReviewBySlug(slug);
  if (!review) {
    return json(404, { error: 'not_found' });
  }

  return json(200, {
    username: review.github_user,
    avatar_url: (review.stats && review.stats.avatar_url) || null,
    displayName: (review.stats && review.stats.displayName) || review.github_user,
    stats: review.stats,
    github_user: review.github_user,
    slug: review.slug,
    created_at: review.created_at,
  });
};
