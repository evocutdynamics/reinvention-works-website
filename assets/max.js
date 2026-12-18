/* Reinvention Works - Max, the AI help assistant (beta).
   Accessible chat: a labelled dialog with focus kept inside, full keyboard use, Escape to close,
   answers announced to screen readers once complete, each message under its own heading,
   text size buttons, optional read-aloud using the device's own voices, and save-as-text.
   The chat is kept only in this browser tab (sessionStorage) and is cleared when the tab closes.
   Storage is wrapped in try/catch so the chat still works where storage is blocked. */
(function () {
  "use strict";
  var API = "/api/max";
  var CHAT_KEY = "rw_max_chat_v1", PREF_KEY = "rw_max_prefs_v1";
  var SIZES = [{ id: "standard", label: "Standard" }, { id: "large", label: "Large" }, { id: "largest", label: "Largest" }];
  var RATES = { slower: 0.8, normal: 1, faster: 1.25 };
  var STARTERS = ["When is the next 3-Day Reset?", "How much does it cost?", "Is it accessible if I use a screen reader?", "How can an organization refer someone?"];
  var GREETING = "Hi, I'm Max, the Reinvention Works AI help assistant. I can answer questions about the 3-Day Reinvention Reset, our other programs, prices, schedule and accessibility. I'm an AI, I'm still in beta, and I can make mistakes, so please check important details on the page I point you to.";
  var UNAVAILABLE = "Sorry, I can't answer right now. You can find most answers on the FAQ page (/faq/), or email Shay at shay@reinventionworksonline.com.";

  function load(store, key, fallback) { try { var v = JSON.parse(store.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function save(store, key, val) { try { store.setItem(key, JSON.stringify(val)); } catch (e) {} }
  var prefs = load(localStorage, PREF_KEY, {}) || {};
  if (!prefs.size) prefs.size = "standard";
  if (!prefs.rate) prefs.rate = "normal";
  var chat = load(sessionStorage, CHAT_KEY, []) || [];
  var busy = false, lastFocus = null, uid = 0;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "class") n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  /* ---------- build the interface ---------- */
  var launch = el("button", { type: "button", class: "max-launch", "aria-haspopup": "dialog", "aria-controls": "max-panel", "aria-expanded": "false" },
    [el("span", { class: "max-launch-dot", "aria-hidden": "true" }), el("span", { text: "Ask Max" })]);

  var title = el("h2", { id: "max-title", class: "max-title", text: "Ask Max" });
  var sub = el("p", { class: "max-sub", text: "AI help assistant (beta)" });
  var closeBtn = el("button", { type: "button", class: "max-close", "aria-label": "Close Max" }, [el("span", { "aria-hidden": "true", text: "×" })]);

  var sizeGroup = el("div", { class: "max-tools-group", role: "group", "aria-label": "Text size" }, [el("span", { class: "max-tools-label", "aria-hidden": "true", text: "Text size" })]);
  var sizeBtns = SIZES.map(function (s) {
    var b = el("button", { type: "button", class: "max-size-btn max-size-btn-" + s.id, "data-size": s.id, "aria-pressed": "false", text: s.label });
    b.addEventListener("click", function () { setSize(s.id); });
    sizeGroup.appendChild(b); return b;
  });

  var speakOK = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  var autoId = "max-auto", rateId = "max-rate";
  var autoBox = el("input", { type: "checkbox", id: autoId });
  var rateSel = el("select", { id: rateId });
  ["slower", "normal", "faster"].forEach(function (r) { rateSel.appendChild(el("option", { value: r, text: r.charAt(0).toUpperCase() + r.slice(1) })); });
  var stopBtn = el("button", { type: "button", class: "max-btn-quiet", text: "Stop reading" });
  var voiceGroup = el("div", { class: "max-tools-group", role: "group", "aria-label": "Read aloud" }, [
    el("span", { class: "max-check" }, [autoBox, el("label", { for: autoId, text: "Read answers aloud" })]),
    el("span", { class: "max-rate" }, [el("label", { for: rateId, text: "Speed" }), rateSel]),
    stopBtn
  ]);
  if (!speakOK) voiceGroup.hidden = true;

  var log = el("div", { class: "max-log", id: "max-log", tabindex: "-1", "aria-label": "Conversation" });
  var status = el("div", { class: "max-sr", "aria-live": "polite", "aria-atomic": "true" });
  var thinking = el("p", { class: "max-thinking", hidden: "hidden", text: "Max is thinking…" });
  var starters = el("div", { class: "max-starters", role: "group", "aria-label": "Suggested questions" });
  STARTERS.forEach(function (q) {
    var b = el("button", { type: "button", class: "max-starter", text: q });
    b.addEventListener("click", function () { ask(q); });
    starters.appendChild(b);
  });

  var input = el("textarea", { id: "max-input", rows: "2", maxlength: "1200", "aria-describedby": "max-hint", autocomplete: "off" });
  var sendBtn = el("button", { type: "submit", class: "max-send", text: "Send" });
  var form = el("form", { class: "max-form" }, [
    el("label", { for: "max-input", class: "max-label", text: "Your question" }),
    el("div", { class: "max-row" }, [input, sendBtn]),
    el("p", { id: "max-hint", class: "max-hint", text: "Press Enter to send. Press Shift and Enter for a new line. You can also use your device's dictation." })
  ]);

  var saveBtn = el("button", { type: "button", class: "max-btn-quiet", text: "Save this chat" });
  var resetBtn = el("button", { type: "button", class: "max-btn-quiet", text: "Start over" });
  var foot = el("div", { class: "max-foot" }, [
    el("p", { text: "Max is an AI and can make mistakes. Please don't share health details. Your chat stays only in this browser tab and is cleared when you close it. In a crisis, call or text 988, or call 911 in an emergency." }),
    el("div", { class: "max-foot-btns" }, [saveBtn, resetBtn])
  ]);

  var panel = el("div", { id: "max-panel", class: "max-panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "max-title", "aria-describedby": "max-desc", hidden: "hidden" }, [
    el("div", { class: "max-head" }, [el("div", {}, [title, sub]), closeBtn]),
    el("p", { id: "max-desc", class: "max-sr", text: "Ask questions about Reinvention Works programs. Answers are read out when they are ready. Press Escape to close." }),
    el("div", { class: "max-scroll" }, [el("div", { class: "max-tools" }, [sizeGroup, voiceGroup]), log, thinking, starters, foot]),
    form, status
  ]);

  /* ---------- rendering ---------- */
  function pageName(path) {
    var known = { "/reset/": "3-Day Reset page", "/reset/#join": "join the Reset", "/faq/": "FAQ page", "/programs/": "Programs page",
      "/discovery-call/": "discovery call page", "/contact/": "Contact page", "/organizations/": "For Organizations page",
      "/organizations/#sponsor": "sponsorship section", "/about/": "About Shay page", "/first-move/": "Your First Move page",
      "/accessibility-statement/": "Accessibility Statement", "/privacy-policy/": "Privacy Policy",
      "/refund-cancellation-policy/": "Refund and Cancellation Policy", "/referral-partnership/": "Referral and Partnership page" };
    if (known[path]) return known[path];
    var parts = path.split("#"), slug = parts[0].replace(/^\/|\/$/g, "").split("/").pop() || "home";
    var name = slug.replace(/-/g, " "); name = name.charAt(0).toUpperCase() + name.slice(1) + " page";
    return parts[1] ? name + ", " + parts[1].replace(/-/g, " ") + " section" : name;
  }
  function addInline(node, text) {
    var re = /\((\/[a-z0-9\-\/]*\/?(?:#[a-z0-9\-]+)?)\)|([a-z0-9._%+\-]+@reinventionworksonline\.com)/gi, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) node.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[1]) { node.appendChild(document.createTextNode("(")); node.appendChild(el("a", { href: m[1], text: pageName(m[1]) })); node.appendChild(document.createTextNode(")")); }
      else node.appendChild(el("a", { href: "mailto:" + m[2], text: m[2] }));
      last = re.lastIndex;
    }
    if (last < text.length) node.appendChild(document.createTextNode(text.slice(last)));
  }
  function renderBody(text) {
    var box = el("div", { class: "max-body" }), list = null;
    text.split(/\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) { list = null; return; }
      var li = /^[-*•]\s+/.test(t);
      if (li) {
        if (!list) { list = el("ul"); box.appendChild(list); }
        var item = el("li"); addInline(item, t.replace(/^[-*•]\s+/, "")); list.appendChild(item);
      } else { list = null; var p = el("p"); addInline(p, t.replace(/\*\*/g, "")); box.appendChild(p); }
    });
    return box;
  }
  function plain(text) { return text.replace(/\((\/[^)]*)\)/g, function (_, p) { return "(" + pageName(p) + ")"; }).replace(/^[-*]\s+/gm, "").replace(/\*\*/g, ""); }

  function addMessage(role, text) {
    var id = "max-m" + (++uid);
    var who = role === "user" ? "You said" : "Max said";
    var msg = el("div", { class: "max-msg max-msg-" + role, id: id }, [el("h3", { class: "max-who", text: who }), renderBody(text)]);
    if (role === "assistant" && speakOK) {
      var b = el("button", { type: "button", class: "max-btn-quiet max-read", text: "Read aloud" });
      b.addEventListener("click", function () { speak(text); });
      msg.appendChild(b);
    }
    log.appendChild(msg);
    msg.scrollIntoView({ block: "nearest" });
    return msg;
  }
  function renderAll() {
    log.textContent = "";
    addMessage("assistant", GREETING);
    chat.forEach(function (m) { addMessage(m.role, m.content); });
    starters.hidden = chat.length > 0;
  }

  /* ---------- speech (device voices only) ---------- */
  function pickVoice() {
    var vs = window.speechSynthesis.getVoices() || [];
    var en = vs.filter(function (v) { return /^en(-|_|$)/i.test(v.lang); });
    var local = en.filter(function (v) { return v.localService; });
    return local.filter(function (v) { return v.default; })[0] || local[0] || null;
  }
  function speak(text) {
    if (!speakOK) return;
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(plain(text));
    var v = pickVoice(); if (v) u.voice = v;
    u.rate = RATES[prefs.rate] || 1; u.lang = (v && v.lang) || "en-US";
    window.speechSynthesis.speak(u);
  }
  function stopSpeaking() { if (speakOK) window.speechSynthesis.cancel(); }

  /* ---------- preferences ---------- */
  function setSize(id) {
    prefs.size = id; save(localStorage, PREF_KEY, prefs);
    SIZES.forEach(function (s) { panel.classList.toggle("max-size-" + s.id, s.id === id); });
    sizeBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-size") === id ? "true" : "false"); });
  }
  autoBox.addEventListener("change", function () { prefs.auto = autoBox.checked; save(localStorage, PREF_KEY, prefs); if (!autoBox.checked) stopSpeaking(); });
  rateSel.addEventListener("change", function () { prefs.rate = rateSel.value; save(localStorage, PREF_KEY, prefs); });
  stopBtn.addEventListener("click", stopSpeaking);

  /* ---------- asking ---------- */
  function setBusy(on) {
    busy = on; thinking.hidden = !on; sendBtn.disabled = on;
    log.setAttribute("aria-busy", on ? "true" : "false");
    if (on) status.textContent = "Max is thinking.";
  }
  function ask(q) {
    q = (q || "").trim();
    if (!q || busy) return;
    stopSpeaking();
    chat.push({ role: "user", content: q.slice(0, 1200) });
    save(sessionStorage, CHAT_KEY, chat);
    addMessage("user", q); starters.hidden = true; input.value = "";
    setBusy(true);
    var finished = false;
    var timer = setTimeout(function () { if (!finished) done(UNAVAILABLE, true); }, 30000);
    function done(reply, failed) {
      if (finished) return; finished = true; clearTimeout(timer);
      setBusy(false);
      if (!failed) { chat.push({ role: "assistant", content: reply }); save(sessionStorage, CHAT_KEY, chat); }
      addMessage("assistant", reply);
      status.textContent = "";
      setTimeout(function () { status.textContent = "Max said: " + plain(reply); }, 60);
      if (prefs.auto) speak(reply);
      input.focus();
    }
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: chat.slice(-12) }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { done(d && d.reply ? d.reply : UNAVAILABLE, !(d && d.reply)); })
      .catch(function () { done(UNAVAILABLE, true); });
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(input.value); }
  });

  saveBtn.addEventListener("click", function () {
    var lines = ["Conversation with Max, Reinvention Works AI help assistant", new Date().toLocaleString(), ""];
    lines.push("Max: " + plain(GREETING), "");
    chat.forEach(function (m) { lines.push((m.role === "user" ? "You: " : "Max: ") + plain(m.content), ""); });
    lines.push("Max is an AI assistant and can make mistakes. Check details at reinventionworksonline.com.");
    var url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/plain" }));
    var a = el("a", { href: url, download: "Max-chat-Reinvention-Works.txt" });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    status.textContent = "Chat saved as a text file.";
  });
  resetBtn.addEventListener("click", function () {
    stopSpeaking(); chat = []; save(sessionStorage, CHAT_KEY, chat); renderAll();
    status.textContent = "Started a new chat."; input.focus();
  });

  /* ---------- open, close, focus ---------- */
  function focusables() {
    return Array.prototype.filter.call(panel.querySelectorAll("a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex='-1'])"),
      function (n) { return n.offsetParent !== null; });
  }
  function open() {
    lastFocus = document.activeElement;
    panel.hidden = false; launch.setAttribute("aria-expanded", "true"); launch.hidden = true;
    document.documentElement.classList.add("max-open");
    var last = log.lastElementChild; if (last) last.scrollIntoView({ block: "end" });
    input.focus();
  }
  function close() {
    stopSpeaking();
    panel.hidden = true; launch.hidden = false; launch.setAttribute("aria-expanded", "false");
    document.documentElement.classList.remove("max-open");
    (lastFocus && document.body.contains(lastFocus) && lastFocus !== document.body ? lastFocus : launch).focus();
  }
  launch.addEventListener("click", open);
  closeBtn.addEventListener("click", close);
  panel.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key !== "Tab") return;
    var f = focusables(); if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* The button never floats over the page, so it can never cover a link or a form control
     (Shay, 2026-12-18). It lives in the site header at every screen size:
       - phones (640 px and narrower): its own full-width row under the logo and Menu button;
       - tablets (up to 1180 px, where the Menu button shows): in the header row, just before Menu;
       - computers: in the header row, after the navigation links.
     A page without a site header falls back to the old floating button. */
  var mqPhone = window.matchMedia ? window.matchMedia("(max-width:640px)") : null;
  var mqMenu = window.matchMedia ? window.matchMedia("(max-width:1180px)") : null;
  function placeLaunch() {
    var header = document.querySelector(".site-header");
    var row = header && header.querySelector(".header-in");
    var mode = !header || !mqPhone ? "float" : mqPhone.matches || !row ? "row" : mqMenu.matches ? "inline-menu" : "inline-nav";
    if (launch.getAttribute("data-max-place") === mode && launch.parentNode) return;
    var hadFocus = document.activeElement === launch;
    launch.setAttribute("data-max-place", mode);
    launch.classList.toggle("max-launch-docked", mode === "row");
    launch.classList.toggle("max-launch-inline", mode === "inline-menu" || mode === "inline-nav");
    if (mode === "row") header.appendChild(launch);
    else if (mode === "inline-menu") row.insertBefore(launch, row.querySelector(".menu-btn"));
    else if (mode === "inline-nav") row.appendChild(launch);
    else document.body.insertBefore(launch, panel.parentNode === document.body ? panel : null);
    if (hadFocus) launch.focus();
  }

  function start() {
    placeLaunch();
    [mqPhone, mqMenu].forEach(function (m) {
      if (m) { if (m.addEventListener) m.addEventListener("change", placeLaunch); else if (m.addListener) m.addListener(placeLaunch); }
    });
    document.body.appendChild(panel);
    autoBox.checked = !!prefs.auto; rateSel.value = prefs.rate;
    setSize(prefs.size);
    renderAll();
    if (/[?&]max=open\b/.test(location.search)) open();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
