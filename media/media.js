/* Media page for bookers. Everything it shows comes from content.js (SITE.media). */
(function () {
  "use strict";
  var S = window.SITE || {};
  var M = S.media || {};
  var $ = function (sel) { return document.querySelector(sel); };
  var esc = function (v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  // Paths in content.js are written from the site root; this page sits one folder down.
  var up = function (p) { return /^(https?:)?\/\//.test(p) ? p : "../" + p; };

  document.querySelectorAll("[data-bind]").forEach(function (el) {
    var v = S[el.getAttribute("data-bind")];
    if (v != null) el.textContent = v;
  });
  $("#year").textContent = new Date().getFullYear();

  /* Booking line: the inbox, or Instagram DMs while there isn't one. */
  var mail = $("#booking-mail");
  if (S.bookingEmail) { mail.href = "mailto:" + S.bookingEmail; mail.textContent = S.bookingEmail; }
  else if (S.instagramDm) { mail.href = S.instagramDm; mail.textContent = "DM @billwernickicomedy"; mail.target = "_blank"; mail.rel = "noopener"; }
  else $("#fact-booking").hidden = true;

  /* Rooms: every venue on the Shows list, newest first, once each. */
  var seen = {}, rooms = [];
  (S.shows || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (s) {
    var key = s.venue.replace(/ at .*/, "").toLowerCase(); // "Comix Roadhouse" = "Comix Roadhouse at Mohegan Sun"
    if (!seen[key]) { seen[key] = 1; rooms.push(s.venue); }
  });
  if (rooms.length) { $("#rooms").textContent = rooms.join(" · "); $("#fact-rooms").hidden = false; }

  /* Headshot, or a slot that says it's on the way. */
  var hs = $("#headshot");
  if (M.headshot) {
    hs.innerHTML = '<a href="' + esc(up(M.headshot)) + '" download><img src="' + esc(up(M.headshot)) + '" alt="Bill Wernicki headshot"></a>' +
      '<figcaption>Headshot · tap to download</figcaption>';
  } else {
    hs.classList.add("media-headshot--empty");
    hs.innerHTML = '<div class="media-headshot__slot"><span>Headshot</span><small>Coming soon</small></div>';
  }

  /* Clips: the compilation up top, then set clips (or the newest Shorts). */
  function tile(c, i, tall) {
    var thumb = c.thumb ? up(c.thumb) : c.youtubeId ? "https://i.ytimg.com/vi/" + encodeURIComponent(c.youtubeId) + "/hqdefault.jpg" : "";
    var len = c.minutes ? c.minutes + " min" : (c.venue || "");
    var frame;
    if (c.file) {
      frame = '<div class="clip__frame clip__frame--playing"><video src="' + esc(up(c.file)) + '"' + (thumb ? ' poster="' + esc(thumb) + '"' : "") +
        ' controls preload="metadata" playsinline></video></div>';
    } else {
      frame = '<button class="clip__frame" type="button" data-i="' + i + '" aria-label="Play ' + esc(c.title) + '"' + (c.youtubeId ? "" : " disabled") + '>' +
        (thumb ? '<img src="' + thumb + '" alt="" loading="lazy">' : "") +
        (c.youtubeId ? '<span class="clip__play"></span>' : '<span class="clip__soon">Coming soon</span>') + '</button>';
    }
    return '<figure class="clip' + (tall ? " clip--tall" : " clip--featured") + '">' + frame +
      '<figcaption><span class="clip__title">' + esc(c.title) + '</span><span class="clip__len">' + esc(len) + '</span></figcaption></figure>';
  }
  var all = [];
  if (M.compilation && M.compilation.youtubeId) {
    all.push(M.compilation);
    $("#media-reel").innerHTML = tile(M.compilation, 0, false);
  } else $("#media-reel").hidden = true;

  var setClips = (M.clips && M.clips.length) ? M.clips
    : (S.clips || []).filter(function (c) { return c.vertical && c.youtubeId; }).slice(0, 4);
  $("#media-clips").innerHTML = setClips.map(function (c) { all.push(c); return tile(c, all.length - 1, true); }).join("");
  if (!setClips.length) $("#media-clips").hidden = true;

  document.addEventListener("click", function (e) {
    var b = e.target.closest(".clip__frame[data-i]");
    if (!b || b.disabled) return;
    var c = all[+b.dataset.i];
    var box = document.createElement("div");
    box.className = "clip__frame clip__frame--playing";
    box.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(c.youtubeId) +
      '?autoplay=1&rel=0&playsinline=1" title="' + esc(c.title) + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
    b.replaceWith(box);
  });

  /* Photos, each a download link. */
  $("#media-photos").innerHTML = (M.photos || []).map(function (p) {
    var src = esc(up(p.src));
    return '<a class="media-photo" href="' + src + '" download><img src="' + src + '" alt="' + esc(p.alt) + '" loading="lazy"><span>Download</span></a>';
  }).join("");
})();
