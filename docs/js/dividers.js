// Section dividers drawn from the crime data (Sune, 14 Dec 2026).
// Each h2's top rule becomes a thin strip: a year of days, a week of hours, or 96 months,
// chosen by a seed from the page and the section id, so every divider is different and
// the same one always comes back. Decoration: no axes, no labels; hover gives a one-line title.
// Without this script (or its data) the plain 1px rule stays.
(function () {
  var script = document.currentScript;
  var heads = Array.prototype.slice.call(document.querySelectorAll("main h2[id]:not(.essentials)"));
  if (!heads.length || !window.fetch) return;
  var NS = "http://www.w3.org/2000/svg", W = 712, H = 20;

  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function norm(v) {
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), imax = v.indexOf(hi);
    return { n: v.map(function (x) { return hi > lo ? (x - lo) / (hi - lo) : 0; }), imax: imax };
  }
  function pick(arr, seed) { return arr[seed % arr.length]; }
  var INK = { stroke: "var(--text-primary)", "vector-effect": "non-scaling-stroke", fill: "none" };
  function ink(extra) { var o = {}; for (var k in INK) o[k] = INK[k]; for (var j in extra) o[j] = extra[j]; return o; }

  // a year of days as a waveform: one tick per day, centered, length by count
  function wave(svg, d, seed) {
    var y = pick(Object.keys(d.daily), seed), v = norm(d.daily[y]), n = v.n.length, a = "", r = "";
    v.n.forEach(function (x, i) {
      var px = (i + 0.5) * W / n, h = 1.5 + x * (H - 3), seg = "M" + px.toFixed(1) + " " + ((H - h) / 2).toFixed(1) + "v" + h.toFixed(1);
      if (i === v.imax) r = seg; else a += seg;
    });
    el("path", ink({ d: a, "stroke-width": 1, opacity: 0.8 }), svg);
    el("path", ink({ d: r, "stroke-width": 1.5, stroke: "var(--accent)" }), svg);
    return "Every day of " + y + ", all reports. The red day had the most.";
  }
  // a year of days as dots: height by count
  function dots(svg, d, seed) {
    var y = pick(Object.keys(d.daily), seed >>> 3), v = norm(d.daily[y]), n = v.n.length, a = "", r = "";
    v.n.forEach(function (x, i) {
      var seg = "M" + ((i + 0.5) * W / n).toFixed(1) + " " + (H - 2 - x * (H - 4)).toFixed(1) + "h0";
      if (i === v.imax) r = seg; else a += seg;
    });
    el("path", ink({ d: a, "stroke-width": 1.7, "stroke-linecap": "round", opacity: 0.75 }), svg);
    el("path", ink({ d: r, "stroke-width": 3.4, "stroke-linecap": "round", stroke: "var(--accent)" }), svg);
    return "Every day of " + y + " as a dot, higher for more reports.";
  }
  // a week of hours as a ridge
  function ridge(svg, d, seed) {
    var c = pick(Object.keys(d.hourweek), seed >>> 5), v = norm(d.hourweek[c]), n = v.n.length;
    var pts = v.n.map(function (x, i) { return ((i + 0.5) * W / n).toFixed(1) + " " + (H - 1.5 - x * (H - 4)).toFixed(1); });
    el("path", { d: "M0 " + (H - 0.5) + "L" + pts.join("L") + "L" + W + " " + (H - 0.5) + "Z", fill: "var(--text-primary)", opacity: 0.1 }, svg);
    el("path", ink({ d: "M" + pts.join("L"), "stroke-width": 1.1, "stroke-linejoin": "round" }), svg);
    el("path", ink({ d: "M" + pts[v.imax] + "h0", "stroke-width": 4.5, "stroke-linecap": "round", stroke: "var(--accent)" }), svg);
    return "One week, hour by hour, Monday to Sunday: " + (c === "All" ? "all reports" : c) + ".";
  }
  // 96 months as stripes, darker for more
  function stripes(svg, d, seed) {
    var c = pick(Object.keys(d.monthly), seed >>> 7), v = norm(d.monthly[c]), n = v.n.length, w = W / n;
    v.n.forEach(function (x, i) {
      el("rect", { x: (i * w + 0.6).toFixed(1), y: 6, width: (w - 1.2).toFixed(1), height: 8,
        fill: i === v.imax ? "var(--accent)" : "var(--text-primary)", opacity: i === v.imax ? 1 : (0.08 + 0.8 * x).toFixed(2) }, svg);
    });
    return "Ninety-six months, 2018 to 2025, darker for more: " + (c === "All" ? "all reports" : c) + ".";
  }
  var KINDS = [wave, ridge, stripes, dots];

  fetch(new URL("../explorables/data/dividers.json", script.src))
    .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
    .then(function (d) {
      var page = location.pathname.split("/").pop() || "index", last = -1;
      var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
      }, { rootMargin: "0px 0px -8% 0px" }) : null;
      // front page: a small mark on each week's line. Week N gets the Nth year of the data, as 26 two-week ticks.
      var years = Object.keys(d.daily), list = document.querySelector(".weeks");
      Array.prototype.forEach.call(document.querySelectorAll(".weeks .week-card"), function (card, i) {
        var y = years[i % years.length], days = d.daily[y], wk = [];
        for (var w = 0; w < 26; w++) wk.push(days.slice(w * 14, w * 14 + 14).reduce(function (p, q) { return p + q; }, 0));
        var v = norm(wk), svg = el("svg", { "class": "week-mark", viewBox: "0 0 104 14", role: "img" }), a = "", r = "";
        v.n.forEach(function (x, j) {
          var len = 1.5 + x * 11, seg = "M" + (j * 4 + 2) + " " + ((14 - len) / 2).toFixed(1) + "v" + len.toFixed(1);
          if (j === v.imax) r = seg; else a += seg;
        });
        el("path", ink({ d: a, "stroke-width": 1.5, opacity: 0.85 }), svg);
        el("path", ink({ d: r, "stroke-width": 1.5, stroke: "var(--accent)" }), svg);
        el("title", {}, svg).textContent = y + ", two weeks per tick";
        card.insertBefore(svg, card.querySelector(".status"));
        list.classList.add("has-marks");
      });
      heads.forEach(function (h) {
        var seed = hash(page + "#" + h.id), k = seed % KINDS.length;
        if (k === last) k = (k + 1) % KINDS.length;
        last = k;
        var svg = el("svg", { "class": "divider", viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", role: "img" });
        var title = el("title", {}, svg);
        title.textContent = KINDS[k](svg, d, seed);
        svg.setAttribute("aria-label", title.textContent);
        h.parentNode.insertBefore(svg, h);
        h.classList.add("has-divider");
        if (io) io.observe(svg); else svg.classList.add("in");
      });
    })
    .catch(function () {});
})();
