/* Ship Log — share page logic.
   Route: /r/<slug>  ->  GET /.netlify/functions/review?slug=<slug>
   Read-only render of the same review. No form here. */
(function () {
  "use strict";

  var statusEl = document.getElementById("status");
  var section = document.getElementById("review-section");
  var output = document.getElementById("review-output");
  var downloadBtn = document.getElementById("download-btn");
  var downloadFeedback = document.getElementById("download-feedback");

  var currentUsername = "";
  var html2canvasLoaded = false;

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function slugFromPath() {
    // /r/<slug> — also tolerate a trailing slash or query string.
    var parts = window.location.pathname.split("/").filter(Boolean);
    if (parts.length >= 2 && parts[0] === "r") return decodeURIComponent(parts[1]);
    return "";
  }

  function showError(title, detail) {
    statusEl.innerHTML =
      '<div class="notice notice-error" role="alert"><strong>' + escapeHtml(title) + "</strong>" + escapeHtml(detail) + "</div>";
  }

  function showInfo(title, detail) {
    statusEl.innerHTML =
      '<div class="notice notice-info" role="status"><strong>' + escapeHtml(title) + "</strong>" + escapeHtml(detail) + "</div>";
  }

  async function load() {
    var slug = slugFromPath();
    if (!slug) {
      showInfo("Incomplete link.", "This URL has no review slug. Create a new review from the homepage.");
      return;
    }

    try {
      var res = await fetch("/.netlify/functions/review?slug=" + encodeURIComponent(slug));
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }

      if (res.status === 404) {
        showError("Review not found.", "This link may have been deleted or the slug mistyped.");
        return;
      }
      if (res.status === 429 || res.status === 403) {
        showError("GitHub rate limit reached.", "Too many requests to the GitHub API right now. Try again in a few minutes.");
        return;
      }
      if (!res.ok) {
        showError("Failed to load review.", (data && data.error) || ("The server responded with status " + res.status + "."));
        return;
      }

      var review = window.ShipLogRender.renderReview(output, data);
      if (!review) {
        showError("Incomplete data.", "The server returned a response that could not be read.");
        return;
      }

      currentUsername = review.username;
      document.title = "Ship Log — " + review.username + " · 2026 in Review";
      statusEl.hidden = true;
      section.hidden = false;
      downloadBtn.hidden = false;
    } catch (err) {
      showError(
        "Could not connect to the server.",
        "Check your internet connection, then reload this page. (" + (err && err.message ? err.message : "network error") + ")"
      );
    }
  }

  function loadHtml2Canvas() {
    if (html2canvasLoaded) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
      s.onload = function () { html2canvasLoaded = true; resolve(); };
      s.onerror = function () { reject(new Error("html2canvas CDN could not be loaded")); };
      document.head.appendChild(s);
    });
  }

  downloadBtn.addEventListener("click", async function () {
    var card = document.getElementById("review-card");
    if (!card) return;
    downloadBtn.disabled = true;
    var originalLabel = downloadBtn.innerHTML;
    downloadBtn.textContent = "Preparing image\u2026";
    try {
      await loadHtml2Canvas();
      var canvas = await window.html2canvas(card, { backgroundColor: "#ffffff", scale: 2, useCORS: true });
      var a = document.createElement("a");
      a.download = "ship-log-2026-" + (currentUsername || "review") + ".png";
      a.href = canvas.toDataURL("image/png");
      a.click();
    } catch (err) {
      downloadFeedback.textContent = "Failed to create image: " + err.message + ". Try again.";
    } finally {
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = originalLabel;
    }
  });

  load();
})();
