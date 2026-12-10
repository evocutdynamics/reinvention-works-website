/* What do you want? reflection. Answers never leave the page: no storage, no network.
   "See my answers" shows them back, announced to screen readers; download or print keeps a copy. */
(function () {
  var form = document.getElementById("reflect-form");
  if (!form) return;
  var out = document.getElementById("reflect-result"), sum = document.getElementById("reflect-summary");
  var boxes = Array.prototype.slice.call(form.querySelectorAll("textarea"));
  function decode(s) { var t = document.createElement("textarea"); t.innerHTML = s; return t.value; }
  function answers() { return boxes.map(function (b) { return { q: decode(b.getAttribute("data-q")), a: b.value.trim() }; }); }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    sum.textContent = "";
    var list = document.createElement("dl"), any = false;
    answers().forEach(function (x) {
      var dt = document.createElement("dt"); dt.textContent = x.q;
      var dd = document.createElement("dd"); dd.textContent = x.a || "Skipped";
      if (x.a) any = true;
      list.appendChild(dt); list.appendChild(dd);
    });
    if (!any) { var p = document.createElement("p"); p.textContent = "You skipped every question, and that is fine. They will be here when you want them."; sum.appendChild(p); }
    sum.appendChild(list);
    out.hidden = false; out.focus();
  });
  document.getElementById("reflect-clear").addEventListener("click", function () {
    boxes.forEach(function (b) { b.value = ""; }); out.hidden = true; sum.textContent = ""; boxes[0].focus();
  });
  document.getElementById("reflect-print").addEventListener("click", function () { window.print(); });
  document.getElementById("reflect-download").addEventListener("click", function () {
    var lines = ["What do you want? My reflection", new Date().toLocaleDateString(), ""];
    answers().forEach(function (x) { lines.push(x.q, x.a || "(skipped)", ""); });
    lines.push("Reinvention Works, reinventionworksonline.com/what-do-you-want/");
    var url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/plain" }));
    var a = document.createElement("a"); a.href = url; a.download = "What-do-you-want-reflection.txt";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  });
})();
