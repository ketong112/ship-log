/* Ship Log — landing page logic.
   POST /.netlify/functions/generate { username } -> review JSON.
   Renders the review, share link, copy button, and download-as-image. */
(function () {
  "use strict";

  var form = document.getElementById("generate-form");
  var input = document.getElementById("username");
  var generateBtn = document.getElementById("generate-btn");
  var exampleBtn = document.getElementById("example-btn");
  var statusEl = document.getElementById("status");
  var section = document.getElementById("review-section");
  var output = document.getElementById("review-output");
  var actions = document.getElementById("review-actions");
  var shareInput = document.getElementById("share-url");
  var copyBtn = document.getElementById("copy-btn");
  var downloadBtn = document.getElementById("download-btn");
  var copyFeedback = document.getElementById("copy-feedback");

  var EXAMPLE_USERNAME = "ketong112";
  var currentSlug = "";
  var currentUsername = "";
  var html2canvasLoaded = false;

  function showStatus(html) {
    statusEl.innerHTML = html;
    statusEl.hidden = false;
  }

  function hideStatus() {
    statusEl.innerHTML = "";
    statusEl.hidden = true;
  }

  function showLoading(username) {
    showStatus(
      '<div class="loading" role="status" aria-live="polite">' +
        '<span class="spinner" aria-hidden="true"></span>' +
        "<span>Menghitung 2026-nya <strong>&nbsp;@" + escapeHtml(username) + "</strong>&nbsp;&mdash; mengambil repo &amp; aktivitas publik dari GitHub&hellip;</span>" +
      "</div>"
    );
  }

  function showError(title, detail) {
    showStatus(
      '<div class="notice notice-error" role="alert"><strong>' + escapeHtml(title) + "</strong>" + escapeHtml(detail) + "</div>"
    );
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function setBusy(busy) {
    generateBtn.disabled = busy;
    exampleBtn.disabled = busy;
    input.disabled = busy;
    generateBtn.innerHTML = busy ? "Menghitung&hellip;" : generateBtn.dataset.label || "Buat review-ku";
  }

  async function generate(username) {
    username = String(username || "").trim().replace(/^@/, "");
    if (!username) {
      showError("Username kosong.", "Masukkan dulu username GitHub yang mau dibuat review-nya.");
      input.focus();
      return;
    }
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(username)) {
      showError("Username tidak valid.", "Username GitHub hanya boleh berisi huruf, angka, dan tanda hubung (maks. 39 karakter).");
      return;
    }

    setBusy(true);
    hideStatus();
    section.hidden = true;
    actions.hidden = true;
    output.innerHTML = "";
    copyFeedback.textContent = "";
    showLoading(username);

    try {
      var res = await fetch("/.netlify/functions/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username })
      });

      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }

      if (!res.ok) {
        if (res.status === 404) {
          showError(
            "Username tidak ditemukan.",
            "GitHub tidak mengenal @" + username + ". Periksa ejaannya, lalu coba lagi."
          );
        } else if (res.status === 429 || res.status === 403) {
          showError(
            "Rate limit GitHub tercapai.",
            "Terlalu banyak permintaan ke API GitHub saat ini. Tunggu beberapa menit lalu coba lagi."
          );
        } else if (res.status >= 500) {
          showError(
            "Server sedang bermasalah.",
            "Fungsi generate gagal merespons (" + res.status + "). Coba lagi sebentar lagi."
          );
        } else {
          showError(
            "Gagal membuat review.",
            (data && data.error) || ("Server merespons dengan status " + res.status + ".")
          );
        }
        return;
      }

      var review = window.ShipLogRender.renderReview(output, data);
      if (!review) {
        showError("Data tidak lengkap.", "Server mengembalikan respons yang tidak bisa dibaca. Coba lagi sebentar lagi.");
        return;
      }

      currentSlug = review.slug || "";
      currentUsername = review.username;
      hideStatus();
      section.hidden = false;

      if (currentSlug) {
        shareInput.value = window.location.origin + "/r/" + currentSlug;
        actions.hidden = false;
      } else {
        actions.hidden = true;
      }

      document.getElementById("review-card").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      showError(
        "Tidak bisa terhubung ke server.",
        "Periksa koneksi internetmu, lalu coba lagi. (" + (err && err.message ? err.message : "network error") + ")"
      );
    } finally {
      setBusy(false);
    }
  }

  function copyShareLink() {
    var url = shareInput.value;
    if (!url) return;
    function done() {
      copyFeedback.textContent = "Link tersalin.";
      setTimeout(function () { copyFeedback.textContent = ""; }, 3000);
    }
    function fallback() {
      shareInput.select();
      try {
        document.execCommand("copy");
        done();
      } catch (e) {
        copyFeedback.textContent = "Gagal menyalin — salin manual dari kolom di atas.";
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, fallback);
    } else {
      fallback();
    }
  }

  function loadHtml2Canvas() {
    if (html2canvasLoaded) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
      s.onload = function () { html2canvasLoaded = true; resolve(); };
      s.onerror = function () { reject(new Error("CDN html2canvas tidak bisa dimuat")); };
      document.head.appendChild(s);
    });
  }

  async function downloadImage() {
    var card = document.getElementById("review-card");
    if (!card) return;
    downloadBtn.disabled = true;
    var originalLabel = downloadBtn.innerHTML;
    downloadBtn.textContent = "Menyiapkan gambar\u2026";
    try {
      await loadHtml2Canvas();
      var canvas = await window.html2canvas(card, { backgroundColor: "#ffffff", scale: 2, useCORS: true });
      var a = document.createElement("a");
      a.download = "ship-log-2026-" + (currentUsername || "review") + ".png";
      a.href = canvas.toDataURL("image/png");
      a.click();
    } catch (err) {
      copyFeedback.textContent = "Gagal membuat gambar: " + err.message + ". Coba lagi.";
    } finally {
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = originalLabel;
    }
  }

  // Keep the original button label so setBusy() can restore it.
  generateBtn.dataset.label = generateBtn.innerHTML;

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    generate(input.value);
  });

  exampleBtn.addEventListener("click", function () {
    input.value = EXAMPLE_USERNAME;
    generate(EXAMPLE_USERNAME);
  });

  copyBtn.addEventListener("click", copyShareLink);
  downloadBtn.addEventListener("click", downloadImage);
})();
