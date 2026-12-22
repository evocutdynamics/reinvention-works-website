/* 2026-12-04 Sign-up source tracking. Ads and social posts link to pages like /programs/?utm_source=facebook...
   The GoHighLevel forms sit in iframes and cannot see those tags, so sign-ups were recorded as "Direct traffic".
   This remembers the utm_ tags for the visit (this tab only) and adds them to every GoHighLevel form address,
   so GoHighLevel records where the sign-up came from. Only utm_ tags are passed, and only to our own forms;
   nothing is sent to Google or any ad platform. */
(function () {
  var KEY = "rw_utm_v1", FORM_HOST = "api.reinventionworksonline.com/widget/form/";
  var tags = {};
  try { tags = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) {}
  try {
    var q = new URLSearchParams(location.search), fresh = {}, found = false;
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) {
      var v = q.get(k); if (v) { fresh[k] = v.slice(0, 100); found = true; }
    });
    if (found) { tags = fresh; sessionStorage.setItem(KEY, JSON.stringify(tags)); }
  } catch (e) {}
  function withTags(url) {
    if (!url || url.indexOf(FORM_HOST) === -1) return url;
    try {
      var u = new URL(url, location.href);
      Object.keys(tags).forEach(function (k) { if (!u.searchParams.has(k)) u.searchParams.set(k, tags[k]); });
      return u.toString();
    } catch (e) { return url; }
  }
  window.rwFormUrl = withTags;
  if (!Object.keys(tags).length) return;
  document.querySelectorAll('iframe[src*="' + FORM_HOST + '"]').forEach(function (f) {
    var n = withTags(f.getAttribute("src")); if (n !== f.getAttribute("src")) f.setAttribute("src", n);
  });
  document.querySelectorAll('a[href*="' + FORM_HOST + '"]').forEach(function (a) { a.href = withTags(a.getAttribute("href")); });
})();

/* 2026-12-18 Sign-up form safety net. GoHighLevel's form_embed.js hides the sign-up frame (moves it
   off screen) until the form reports that it has loaded. If that report never arrives, the form would
   stay invisible. So: a few seconds after the page loads, any sign-up frame that is still hidden is shown
   again at its fallback height. The frames must also stay loading="eager": a lazy frame that has been
   moved off screen never loads, so it never reports, so it never comes back. */
(function () {
  function reveal() {
    document.querySelectorAll('.join-form iframe').forEach(function (f) {
      var st = f.style;
      if (st.visibility === "hidden" || st.opacity === "0" || st.left === "-9999px") {
        ["opacity", "visibility", "pointer-events", "left", "position"].forEach(function (k) { st.removeProperty(k); });
      }
    });
  }
  window.addEventListener("load", function () { setTimeout(reveal, 5000); setTimeout(reveal, 12000); });
})();

/* Reinvention Works — nav toggle + newsletter pop-up (First Move GHL form). Storage wrapped in try/catch. */
(function () {
  var FORM = "https://api.reinventionworksonline.com/widget/form/5P9QEHNjigDUcJymygdV";
  var KEY = "rw_nl_dismissed_v1", DAYS = 14, DELAY_MS = 3500;

  // mobile nav
  var btn = document.querySelector(".menu-btn"), nav = document.getElementById("site-nav");
  if (btn && nav) btn.addEventListener("click", function () {
    var o = nav.classList.toggle("open"); btn.setAttribute("aria-expanded", o ? "true" : "false");
  });

  // pop-up
  var bd = document.getElementById("nl-backdrop");
  if (!bd) return;
  var dlg = bd.querySelector(".nl"), closeBtn = bd.querySelector(".nl-close"), lastFocus = null, loaded = false;

  function dismissedRecently() {
    try { var t = parseInt(localStorage.getItem(KEY), 10); return t && (Date.now() - t) < DAYS * 864e5; } catch (e) { return false; }
  }
  function remember() { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} }
  function focusables() { return dlg.querySelectorAll('a[href],button,iframe,input,select,textarea,[tabindex]:not([tabindex="-1"])'); }

  function open() {
    if (bd.classList.contains("show")) return;
    lastFocus = document.activeElement;
    if (!loaded) {
      var f = document.getElementById("nl-frame"), st = document.getElementById("nl-status");
      f.addEventListener("load", function () { st.textContent = ""; });
      f.src = window.rwFormUrl ? window.rwFormUrl(FORM) : FORM; loaded = true;
      setTimeout(function () { if (st.textContent) st.textContent = "The form is taking a moment. If it does not appear, use the link below to open it in a new tab."; }, 6000);
    }
    bd.classList.add("show"); document.body.style.overflow = "hidden";
    closeBtn.focus();
  }
  function close() {
    bd.classList.remove("show"); document.body.style.overflow = ""; remember();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  closeBtn.addEventListener("click", close);
  var skip = document.getElementById("nl-skip"); if (skip) skip.addEventListener("click", close);
  bd.addEventListener("click", function (e) { if (e.target === bd) close(); });
  document.addEventListener("keydown", function (e) {
    if (!bd.classList.contains("show")) return;
    if (e.key === "Escape") { close(); return; }
    if (e.key === "Tab") {
      var f = focusables(); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // "Join the newsletter" links anywhere can reopen it
  document.querySelectorAll("[data-open-newsletter]").forEach(function (a) {
    a.addEventListener("click", function (e) { e.preventDefault(); open(); });
  });

  // Don't stack the sign-up pop-up on top of the cookie banner: wait until a cookie choice is made.
  // Pages that carry their own sign-up offer (e.g. /reset/) opt out of the automatic pop-up with
  // <body data-no-auto-popup>. "Join the newsletter" links still open it on request.
  function schedule() {
    if (document.body.hasAttribute("data-no-auto-popup")) return;
    if (!dismissedRecently()) setTimeout(open, DELAY_MS);
  }
  if (!window.rwConsentDecided || window.rwConsentDecided()) schedule();
  else document.addEventListener("rw:consent", schedule, { once: true });
})();

/* 2026-11-30 Privacy rule (Shay): Google is never told who signs up or books.
   The sign-up and booking events that used to go to Google Analytics were removed.
   Sign-ups and bookings are counted inside GoHighLevel only (the Monday growth report),
   never in Google or any ad platform. Do not add them back. */

/* Click-to-play YouTube (interviews page). Nothing loads from YouTube until the visitor presses Play. */
(function () {
  document.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest(".yt-play") : null;
    if (!btn) return;
    var box = btn.parentNode, id = box.getAttribute("data-yt"), title = box.getAttribute("data-title");
    if (!/^[\w-]{11}$/.test(id || "")) return;
    var f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
    f.title = title;
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.allowFullscreen = true;
    f.setAttribute("tabindex", "0");
    box.innerHTML = "";
    box.appendChild(f);
    box.classList.add("yt-on");
    f.focus();
    if (window.gtag) window.gtag("event", "video_play", { video_title: title });
  });
})();

/* 2026-11-28 Scroll reveal for [data-reveal] blocks. Off for reduced-motion visitors and old browsers,
   so content is never hidden unless this script is running and can show it again. */
(function () {
  var els = document.querySelectorAll("[data-reveal]");
  if (!els.length || !("IntersectionObserver" in window)) return;
  if (!window.matchMedia || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
  document.documentElement.classList.add("rw-reveal");
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -8% 0px" });
  els.forEach(function (el) { io.observe(el); });
})();

/* Reset explainer video: load the YouTube (no-cookie) player only when someone presses play.
   Nothing is requested from YouTube before that. Without JavaScript the link opens YouTube. */
(function(){
  document.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('a.video-facade[data-yt]');
    if(!a)return;
    e.preventDefault();
    var f=document.createElement('iframe');
    f.src='https://www.youtube-nocookie.com/embed/'+a.getAttribute('data-yt')+'?autoplay=1&rel=0';
    f.title=a.getAttribute('data-title')||'Video';
    f.setAttribute('allow','autoplay; encrypted-media; picture-in-picture; fullscreen');
    f.setAttribute('allowfullscreen','');
    f.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
    a.parentNode.replaceChild(f,a);
    f.focus();
  });
})();

/* 2026-12-22 Participant story video (Reset page). A standard HTML5 player with a clearly labelled
   play button. The video file is not requested until someone presses play (preload="none").
   Without JavaScript the browser's own controls are used. */
(function(){
  var v=document.querySelector('video.story-player');
  if(!v)return;
  var b=v.parentNode.querySelector('button.story-play');
  if(!b)return;
  v.removeAttribute('controls');
  b.hidden=false;
  b.addEventListener('click',function(){
    v.setAttribute('controls','');
    v.setAttribute('tabindex','0');
    b.hidden=true;
    v.focus();
    var p=v.play();
    if(p&&p.catch)p.catch(function(){});
    if(window.gtag)window.gtag('event','video_play',{video_title:v.getAttribute('data-title')||'Video'});
  });
})();

/* 2026-12-18 "Listen to this article". Adds a Listen button to every article and guide. It reads the
   article aloud with the visitor's own device voice (the browser's built-in speech), the same way Max
   reads answers aloud. Privacy: only voices stored on the device are used, so no article text is sent
   to any outside service. If the device has no such voice, no button is shown. */
(function () {
  var body = document.querySelector(".article-body");
  var meta = document.querySelector(".article-meta");
  if (!body || !meta || !("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return;
  var synth = window.speechSynthesis, queue = [], idx = 0, state = "idle", built = false;
  function voice() {
    var vs = synth.getVoices() || [];
    var en = vs.filter(function (v) { return /^en/i.test(v.lang) && v.localService; });
    return en.filter(function (v) { return /en-US/i.test(v.lang); })[0] || en[0] || null;
  }
  function parts() {
    var out = [], title = document.querySelector("h1");
    if (title) out.push(title.textContent.trim());
    body.querySelectorAll("p,li,h2,h3,h4,blockquote").forEach(function (n) {
      if (n.closest("aside,nav,figure,.listen-bar") || (n.tagName !== "LI" && n.querySelector("p"))) return;
      var t = n.textContent.replace(/\s+/g, " ").trim();
      if (!t) return;
      /* Short pieces keep the browser's speech from cutting out part-way through long passages. */
      (t.match(/[^.!?]+[.!?]+["')\u201d\u2019]*\s*|[^.!?]+$/g) || [t]).forEach(function (sn) {
        sn = sn.trim(); if (!sn) return;
        var last = out.length ? out[out.length - 1] : "";
        if (last && (last + " " + sn).length < 220 && out._open) out[out.length - 1] = last + " " + sn;
        else { out.push(sn); out._open = true; }
      });
      out._open = false;
    });
    return out;
  }
  function build() {
    if (built || !voice()) return;
    built = true;
    var bar = document.createElement("div"); bar.className = "listen-bar";
    var play = document.createElement("button"); play.type = "button"; play.className = "btn btn-ghost listen-btn";
    var stop = document.createElement("button"); stop.type = "button"; stop.className = "btn btn-ghost listen-btn"; stop.textContent = "Stop"; stop.hidden = true;
    var status = document.createElement("span"); status.className = "sr-only"; status.setAttribute("role", "status");
    function label() { play.textContent = state === "playing" ? "Pause" : state === "paused" ? "Resume" : "Listen to this article"; stop.hidden = state === "idle"; }
    function next() {
      if (state !== "playing") return;
      if (idx >= queue.length) { state = "idle"; idx = 0; label(); status.textContent = "Finished reading."; return; }
      var u = new SpeechSynthesisUtterance(queue[idx]), v = voice();
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
      u.onend = function () { if (state === "playing") { idx++; next(); } };
      u.onerror = function () { if (state === "playing") { idx++; next(); } };
      synth.speak(u);
    }
    play.addEventListener("click", function () {
      if (state === "idle") { queue = parts(); idx = 0; synth.cancel(); state = "playing"; status.textContent = "Reading aloud."; next(); }
      else if (state === "playing") { state = "paused"; synth.cancel(); status.textContent = "Paused."; }
      else { state = "playing"; status.textContent = "Reading aloud."; next(); }
      label();
    });
    stop.addEventListener("click", function () { state = "idle"; idx = 0; synth.cancel(); label(); status.textContent = "Stopped."; play.focus(); });
    window.addEventListener("pagehide", function () { synth.cancel(); });
    label(); bar.appendChild(play); bar.appendChild(stop); bar.appendChild(status);
    meta.parentNode.insertBefore(bar, meta.nextSibling);
  }
  build();
  if (!built && synth.addEventListener) synth.addEventListener("voiceschanged", build);
  if (!built) setTimeout(build, 1500);
})();
