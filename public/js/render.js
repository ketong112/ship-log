/* Ship Log — shared review renderer.
   Used by both the landing page (app.js) and the share page (share.js).
   Input: normalized review object (see normalizeReview).
   Output: DOM built inside the given container element. No frameworks. */

(function (global) {
  "use strict";

  var MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var MONTH_FULL = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  var LANG_COLORS = {
    JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5",
    Go: "#00ADD8", Rust: "#dea584", Java: "#b07219", "C++": "#f34b7d",
    C: "#555555", "C#": "#178600", Ruby: "#701516", PHP: "#4F5D95",
    HTML: "#e34c26", CSS: "#563d7c", Shell: "#89e051", Kotlin: "#A97BFF",
    Swift: "#F05138", Dart: "#00B4AB", Vue: "#41b883", Svelte: "#ff3e00",
    "Jupyter Notebook": "#DA5B0B", Lua: "#000080", Elixir: "#6e4a7e",
    Haskell: "#5e5086", Zig: "#ec915c", Solidity: "#AA6746"
  };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function num(value) {
    var n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function fmt(n) {
    return num(n).toLocaleString("en-US");
  }

  /* Normalize whatever the function returns into one predictable shape.
     Accepts: { stats: {...} }, { review: {...} }, or a flat stats object. */
  function normalizeReview(raw) {
    if (!raw || typeof raw !== "object") return null;
    var src = raw.stats || raw.review || raw;
    var stats = src.stats || src;

    var monthly = Array.isArray(stats.monthlyActivity) ? stats.monthlyActivity : [];
    // Accept either [{month:"Jan",repos/events/count}] or plain numbers [..12..]
    monthly = monthly.map(function (m, i) {
      if (typeof m === "number") return { month: MONTH_NAMES[i], count: m };
      return { month: m.month || m.name || MONTH_NAMES[i], count: num(m.count != null ? m.count : (m.events != null ? m.events : m.repos)) };
    });
    while (monthly.length < 12) monthly.push({ month: MONTH_NAMES[monthly.length], count: 0 });
    monthly = monthly.slice(0, 12);

    var langs = Array.isArray(stats.languages) ? stats.languages : [];
    langs = langs.map(function (l) {
      if (typeof l === "string") return { name: l, count: 0, pct: 0 };
      return { name: l.name || l.language || "Unknown", count: num(l.count), pct: num(l.pct != null ? l.pct : l.percentage) };
    });
    var langTotal = langs.reduce(function (s, l) { return s + l.count; }, 0);
    if (langTotal > 0) {
      langs.forEach(function (l) { if (!l.pct) l.pct = Math.round((l.count / langTotal) * 100); });
    }

    var topRepos = Array.isArray(stats.topRepos) ? stats.topRepos.slice(0, 5) : [];
    topRepos = topRepos.map(function (r) {
      return {
        name: r.name || r.full_name || "unknown",
        fullName: r.full_name || r.name || "unknown",
        description: r.description || "",
        stars: num(r.stars != null ? r.stars : r.stargazers_count),
        language: r.language || null,
        url: r.url || r.html_url || ("https://github.com/" + (r.full_name || r.name || ""))
      };
    });

    var busiest = stats.busiestMonth;
    if (typeof busiest === "number") busiest = MONTH_FULL[busiest] || MONTH_NAMES[busiest] || "—";
    if (!busiest) {
      var maxIdx = 0;
      monthly.forEach(function (m, i) { if (m.count > monthly[maxIdx].count) maxIdx = i; });
      busiest = monthly[maxIdx].count > 0 ? MONTH_FULL[maxIdx] : "—";
    }

    return {
      slug: raw.slug || src.slug || stats.slug || "",
      username: raw.username || src.username || stats.username || "",
      displayName: raw.displayName || src.displayName || stats.displayName || raw.username || src.username || "",
      avatarUrl: raw.avatar_url || raw.avatarUrl || src.avatar_url || src.avatarUrl || stats.avatar_url || stats.avatarUrl || "",
      profileUrl: "https://github.com/" + (raw.username || src.username || stats.username || ""),
      totalRepos: num(stats.totalRepos != null ? stats.totalRepos : stats.total_repos),
      reposCreated2026: num(stats.reposCreated2026 != null ? stats.reposCreated2026 : stats.repos_created_2026),
      totalStars: num(stats.totalStars != null ? stats.totalStars : stats.total_stars),
      topLanguage: stats.topLanguage || stats.top_language || (langs[0] ? langs[0].name : "—"),
      busiestMonth: busiest,
      longestStreak: num(stats.longestStreak != null ? stats.longestStreak : stats.longest_streak),
      monthlyActivity: monthly,
      topRepos: topRepos,
      languages: langs.slice(0, 8),
      generatedAt: raw.generatedAt || src.generatedAt || stats.generatedAt || null
    };
  }

  var ICONS = {
    repo: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
    spark: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.5 2.5M16.5 16.5L19 19M19 5l-2.5 2.5M7.5 16.5L5 19"/><circle cx="12" cy="12" r="3"/></svg>',
    star: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>',
    code: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/></svg>',
    calendar: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    flame: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22c4 0 7-2.9 7-6.8 0-3-2-5.2-3.5-7C14 6.5 13 4.5 13 2c-3 2-4.5 4.5-4.5 7 0 0-1.5-1-2-2.5C5.6 8.5 5 10.6 5 12.5 5 18 8 22 12 22z"/></svg>',
    starSmall: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>'
  };

  function statCard(icon, value, label, sub) {
    return '<div class="stat">' +
      '<div class="stat-icon">' + icon + '</div>' +
      '<div class="stat-value">' + esc(value) + '</div>' +
      '<div class="stat-label">' + esc(label) + '</div>' +
      (sub ? '<div class="stat-sub">' + esc(sub) + '</div>' : "") +
      '</div>';
  }

  /* Build the review markup. Returns an HTML string. */
  function renderReviewHTML(review) {
    var maxMonth = Math.max.apply(null, review.monthlyActivity.map(function (m) { return m.count; }).concat([1]));

    var timeline = review.monthlyActivity.map(function (m) {
      var height = m.count > 0 ? Math.max(8, Math.round((m.count / maxMonth) * 100)) : 4;
      return '<div class="month">' +
        '<span class="count">' + fmt(m.count) + '</span>' +
        '<div class="bar' + (m.count === 0 ? " zero" : "") + '" style="height:' + height + '%" title="' + esc(m.month) + ': ' + fmt(m.count) + ' aktivitas"></div>' +
        '<span class="name">' + esc(m.month) + '</span>' +
        '</div>';
    }).join("");

    var repos = review.topRepos.length
      ? '<ul class="repo-list">' + review.topRepos.map(function (r, i) {
          return '<li class="repo">' +
            '<span class="rank">' + (i + 1) + '</span>' +
            '<div class="repo-main">' +
              '<div class="repo-name"><a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.fullName) + '</a></div>' +
              (r.description ? '<p class="repo-desc">' + esc(r.description) + '</p>' : "") +
              '<div class="repo-meta">' +
                '<span>' + ICONS.starSmall + ' ' + fmt(r.stars) + '</span>' +
                (r.language ? '<span><span class="lang-dot" style="background:' + esc(LANG_COLORS[r.language] || "#2f6f6a") + '"></span>' + esc(r.language) + '</span>' : "") +
              '</div>' +
            '</div>' +
          '</li>';
        }).join("") + '</ul>'
      : '<p class="timeline-note">Tidak ada repo publik dengan bintang di tahun 2026.</p>';

    var langs = review.languages.length
      ? '<ul class="lang-list">' + review.languages.map(function (l) {
          return '<li class="lang-row">' +
            '<span class="lang-name">' + esc(l.name) + '</span>' +
            '<span class="lang-track"><span class="lang-fill" style="display:block;width:' + Math.min(100, Math.max(2, l.pct)) + '%"></span></span>' +
            '<span class="lang-pct">' + l.pct + '%</span>' +
          '</li>';
        }).join("") + '</ul>'
      : '<p class="timeline-note">Tidak ada data bahasa dari repo publik.</p>';

    var avatar = review.avatarUrl
      ? '<img class="avatar" src="' + esc(review.avatarUrl) + '" alt="Avatar GitHub ' + esc(review.username) + '" loading="lazy">'
      : "";

    return '' +
      '<article class="review-card" id="review-card">' +
        '<header class="review-head">' +
          avatar +
          '<div class="who">' +
            '<h2>' + esc(review.displayName) + ' <em>&middot; 2026 in Review</em></h2>' +
            '<p><a href="' + esc(review.profileUrl) + '" target="_blank" rel="noopener" style="color:#c3cede">@' + esc(review.username) + ' di GitHub</a></p>' +
          '</div>' +
          '<div class="year-badge">2026<small>Year in Review</small></div>' +
        '</header>' +
        '<div class="review-body">' +
          '<h3><span class="rule"></span>Angka besarmu di 2026</h3>' +
          '<div class="stat-grid">' +
            statCard(ICONS.repo, fmt(review.totalRepos), "Total repo publik", "") +
            statCard(ICONS.spark, fmt(review.reposCreated2026), "Repo dibuat di 2026", "") +
            statCard(ICONS.star, fmt(review.totalStars), "Total bintang", "di semua repo publik") +
            statCard(ICONS.code, esc(review.topLanguage), "Bahasa dominan", "") +
            statCard(ICONS.calendar, esc(review.busiestMonth), "Bulan tersibuk", "") +
            statCard(ICONS.flame, fmt(review.longestStreak) + " hari", "Streak terpanjang", "hari aktif berturut-turut") +
          '</div>' +
          '<h3><span class="rule"></span>Perjalanan 12 bulan</h3>' +
          '<div class="timeline">' + timeline + '</div>' +
          '<p class="timeline-note">Jumlah aktivitas publik per bulan (repo dibuat &amp; event tercatat).</p>' +
          '<h3><span class="rule"></span>Repo paling bersinar</h3>' +
          repos +
          '<h3><span class="rule"></span>Bahasa yang paling sering dipakai</h3>' +
          langs +
        '</div>' +
      '</article>';
  }

  function renderReview(container, raw) {
    var review = normalizeReview(raw);
    if (!review || !review.username) return null;
    container.innerHTML = renderReviewHTML(review);
    return review;
  }

  global.ShipLogRender = { normalizeReview: normalizeReview, renderReview: renderReview, renderReviewHTML: renderReviewHTML };
})(window);
