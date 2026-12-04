// review.mjs — GET /.netlify/functions/review?slug=<slug>
//
// Returns a previously generated review for its share page.
// 404 if the slug is unknown; 503 if no database is configured/available
// (without a database there is nothing stored to look up).
//
// Modern Netlify Functions format (default-exported Request handler).
// Only this format gets NETLIFY_DB_URL auto-injected by Netlify Database.
import { getReviewBySlug, isAvailable } from '../shared/db.mjs';

export default async (req) => {
  if (req.method !== 'GET') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }

  const slug = new URL(req.url).searchParams.get('slug') || '';
  if (!slug) {
    return Response.json({ error: 'missing_slug' }, { status: 400 });
  }

  if (!isAvailable()) {
    return Response.json({ error: 'db_unavailable' }, { status: 503 });
  }

  const review = await getReviewBySlug(slug);
  if (!review) {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }

  return Response.json(
    {
      username: review.github_user,
      avatar_url: (review.stats && review.stats.avatar_url) || null,
      displayName: (review.stats && review.stats.displayName) || review.github_user,
      stats: review.stats,
      github_user: review.github_user,
      slug: review.slug,
      created_at: review.created_at,
    },
    { status: 200 }
  );
};
