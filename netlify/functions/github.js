// github.js — Public GitHub REST fetching for Ship Log (no token).
//
// Only unauthenticated public endpoints are used, so the data is limited to
// what GitHub exposes publicly: the user's public repos and their public
// events (last 90 days, up to 100 events). Stats derived from that data are
// labelled honestly in the response (see dataNote / labels below).

const API_BASE = 'https://api.github.com';
const HEADERS = {
  'User-Agent': 'ship-log',
  Accept: 'application/vnd.github+json',
};

class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

async function fetchJson(path) {
  const res = await fetch(`${API_BASE}${path}`, { headers: HEADERS });
  if (res.status === 404) throw new GitHubError(404, 'GitHub user not found');
  if (res.status === 403) throw new GitHubError(403, 'GitHub rate limit exceeded');
  if (!res.ok) throw new GitHubError(res.status, `GitHub API error: ${res.status}`);
  return res.json();
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Indonesian month names — the frontend renders busiestMonth as a plain
// string and the UI is in Indonesian.
const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function monthIndex(dateStr) {
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? -1 : d.getMonth();
}

async function getUserStats(username) {
  const [profile, repos, events] = await Promise.all([
    fetchJson(`/users/${username}`),
    fetchJson(`/users/${username}/repos?per_page=100&sort=updated`),
    fetchJson(`/users/${username}/events/public?per_page=100`),
  ]);

  const repos2026 = repos.filter((r) => {
    const created = new Date(r.created_at);
    return created.getFullYear() === 2026;
  });

  const totalStars = repos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);
  const totalForks = repos.reduce((sum, r) => sum + (r.forks_count || 0), 0);

  const topRepos = [...repos]
    .sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0))
    .slice(0, 5)
    .map((r) => ({
      name: r.name,
      stars: r.stargazers_count || 0,
      language: r.language,
      description: r.description,
      url: r.html_url,
    }));

  const langCounts = {};
  for (const r of repos) {
    if (r.language) langCounts[r.language] = (langCounts[r.language] || 0) + 1;
  }
  const languages = Object.entries(langCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([language, count]) => ({ language, count }));

  // Per-month activity for 2026: repos created + repo pushes + public events.
  const dataMonths = MONTH_NAMES.map((month) => ({ month, reposCreated: 0, activity: 0 }));
  for (const r of repos) {
    const ci = monthIndex(r.created_at);
    if (new Date(r.created_at).getFullYear() === 2026 && ci >= 0) {
      dataMonths[ci].reposCreated += 1;
      dataMonths[ci].activity += 1;
    }
    const pi = monthIndex(r.pushed_at);
    if (new Date(r.pushed_at).getFullYear() === 2026 && pi >= 0) {
      dataMonths[pi].activity += 1;
    }
  }
  for (const e of events) {
    const ei = monthIndex(e.created_at);
    if (new Date(e.created_at).getFullYear() === 2026 && ei >= 0) {
      dataMonths[ei].activity += 1;
    }
  }

  const busiest = dataMonths.reduce(
    (best, m, i) => (m.activity > best.count ? { month: m.month, monthIndex: i, count: m.activity } : best),
    { month: null, monthIndex: -1, count: 0 }
  );
  // Frontend expects a plain month-name string (Indonesian, matching the UI),
  // or null when there is no activity at all.
  const busiestMonth = busiest.count > 0 ? MONTH_NAMES_ID[busiest.monthIndex] : null;

  // Public commits in the last 90 days (PushEvent payload.size).
  let recentPublicCommits = 0;
  const eventDates = new Set();
  for (const e of events) {
    eventDates.add(new Date(e.created_at).toISOString().slice(0, 10));
    if (e.type === 'PushEvent' && e.payload && typeof e.payload.size === 'number') {
      recentPublicCommits += e.payload.size;
    }
  }

  // Longest run of consecutive days with at least one public event.
  // Honest label: this only covers the public events GitHub returns
  // (last 90 days, up to 100 events), not the full year.
  const sortedDays = [...eventDates].sort();
  let longestStreakDays = 0;
  let current = 0;
  let prev = null;
  for (const day of sortedDays) {
    const d = new Date(`${day}T00:00:00Z`);
    if (prev && d - prev === 24 * 60 * 60 * 1000) {
      current += 1;
    } else {
      current = 1;
    }
    longestStreakDays = Math.max(longestStreakDays, current);
    prev = d;
  }

  const firstRepo2026 = repos2026.length
    ? (() => {
        const first = [...repos2026].sort(
          (a, b) => new Date(a.created_at) - new Date(b.created_at)
        )[0];
        return { name: first.name, created_at: first.created_at, url: first.html_url };
      })()
    : null;

  return {
    // Flat identity fields — the frontend normalizer reads these directly
    // (stats.username / stats.avatar_url / stats.displayName).
    username: profile.login,
    displayName: profile.name || profile.login,
    avatar_url: profile.avatar_url,
    profile: {
      login: profile.login,
      name: profile.name,
      avatar_url: profile.avatar_url,
      public_repos: profile.public_repos,
      followers: profile.followers,
      created_at: profile.created_at,
    },
    totalRepos: repos.length,
    reposCreated2026: repos2026.length,
    totalStars,
    totalForks,
    topRepos,
    languages,
    busiestMonth,
    // Frontend expects a 12-number array for the timeline.
    monthlyActivity: dataMonths.map((m) => m.activity),
    recentPublicCommits,
    recentPublicCommitsLabel: '90 hari terakhir',
    longestStreak: longestStreakDays,
    longestStreakDays,
    longestStreakDaysLabel: 'berdasarkan aktivitas publik 90 hari terakhir',
    firstRepo2026,
    dataMonths,
    dataNote:
      'Data dari API publik GitHub tanpa token: repo publik (maks. 100, diurutkan terakhir diperbarui) ' +
      'dan event publik (maks. 100, 90 hari terakhir). Bulan tanpa data = 0 — itu bisa berarti ' +
      'tidak ada aktivitas publik, atau aktivitasnya di luar jangkauan data publik ini.',
  };
}

module.exports = { getUserStats, GitHubError };
