/* lie-factor.js — one yearly series from the SFPD incident reports, drawn as bars
   or a line, with the four dials that change the story without changing a number:
   where the y-axis starts, the aspect ratio, the time window, and the mark.

   The readout computes Tufte's lie factor from the drawing itself:

       data effect    = (last − first) / first                 measured in the data
       graphic effect = (H_last − H_first) / H_first           measured in pixels on screen,
                                                               heights taken from the drawn baseline
       lie factor     = graphic effect / data effect           honest when 0.95 … 1.05

   With the axis at zero a bar's height is proportional to its value, so the two effects
   agree and the lie factor is exactly 1. Truncate the axis and the heights shrink by the
   same amount while the values do not — the ratio of heights runs away from the ratio of
   values. That is the whole lesson, and this file is the starting code for Lab 1.3
   ("draw it twice"): change `state`, call `draw()`, read the tiles.

   Data: ../explorables/data/week1.json (frozen by tools/groundtruth/week1.py).
   Chrome: vizkit.js (axes, line, markers, direct labels); colors are read from the CSS
   tokens at draw time so the chart follows prefers-color-scheme. */

"use strict";

/* ---------- the pure part: the three numbers, testable without a browser ---------- */
const LF = (() => {
  // relative change from first to last; null when `first` is zero
  const effect = (first, last) => (first === 0 ? null : (last - first) / first);

  // lie factor from two values and their two drawn heights (any unit: px, mm)
  function lieFactor(v0, v1, h0, h1) {
    const data = effect(v0, v1), graphic = effect(h0, h1);
    if (data === null || graphic === null || data === 0) return { data, graphic, lie: null };
    return { data, graphic, lie: graphic / data };
  }

  const verdict = (lie) =>
    lie === null ? "undefined (no change in the data)"
    : lie >= 0.95 && lie <= 1.05 ? "honest (0.95–1.05)"
    : `lie factor ${lie.toFixed(2)}` + (lie > 1.05 ? " — exaggerates" : " — understates");

  return { effect, lieFactor, verdict };
})();
if (typeof module !== "undefined") module.exports = LF;

/* ---------- the browser part ---------- */
(function () {
  if (typeof document === "undefined") return;
  const $ = (id) => document.getElementById(id);

  const YEARS = d3.range(2018, 2026);                 // whole years in week1.json
  const PLOT_MAX_H = 540;                             // the plot never grows taller than this
  const ASPECT = { "3:1": 1 / 3, "1:1": 1, "1:3": 3 };   // plot height as a multiple of its width
  const MARGIN = { top: 22, right: 18, bottom: 44, left: 64 };

  const fmtInt = d3.format(",");
  const fmtPct = d3.format("+.1%");
  const fmtTick = (v) => (v >= 10000 ? d3.format(".3~s")(v).replace("k", "K") : fmtInt(v));

  // everything the drawing depends on — change it and call draw()
  const state = {
    series: "__total__",   // "__total__" or a focus-crime name
    mark: "bars",          // "bars" | "line"
    yStart: 0,             // where the y-axis begins (data units)
    aspect: "3:1",
    y0: 2018, y1: 2025,    // the visible window, inclusive
    ink: false,            // shade each bar's ink area and print the ink ratio
  };
  let series = null;       // { "__total__": [8 ints], "Larceny Theft": [...], ... }

  const seriesName = (k) => (k === "__total__" ? "All records" : k);
  // the visible [year, value] pairs for the current series and window
  function visible() {
    const vals = series[state.series];
    return YEARS.map((y, i) => [y, vals[i]]).filter(([y]) => y >= state.y0 && y <= state.y1);
  }

  /* --- the y-start slider: 0 … 95 % of the visible minimum, in round steps --- */
  function fitSlider() {
    const min = d3.min(visible(), (d) => d[1]);
    const step = Math.max(1, Math.pow(10, Math.floor(Math.log10(min)) - 2));   // 100 for ~90,000
    const max = Math.floor((0.95 * min) / step) * step;
    const s = $("ystart");
    s.min = 0; s.max = max; s.step = step;
    state.yStart = Math.min(state.yStart, max);
    s.value = state.yStart;
    $("ystart-val").textContent = fmtInt(state.yStart);
  }

  function draw() {
    if (!series) return;
    const pts = visible();
    const years = pts.map((d) => d[0]);
    const svgNode = $("chart");
    const svg = d3.select(svgNode);
    svg.selectAll("*").remove();

    /* --- the plot box: full width for 3:1, capped in height and centered otherwise --- */
    const fullW = (svgNode.clientWidth || 800) - MARGIN.left - MARGIN.right;
    let w = fullW, h = Math.round(fullW * ASPECT[state.aspect]);
    if (h > PLOT_MAX_H) { h = PLOT_MAX_H; w = Math.round(h / ASPECT[state.aspect]); }
    svgNode.style.height = `${h + MARGIN.top + MARGIN.bottom}px`;
    const left = MARGIN.left + (fullW - w) / 2;
    const plot = svg.append("g").attr("transform", `translate(${left},${MARGIN.top})`);
    const c = { svg, plot, w, h };                    // the scaffold vizkit's helpers expect
    const col = VK.colors();

    /* --- scales: years on x (centered slots), rows on y from the chosen start --- */
    const x = d3.scalePoint().domain(years).range([0, w]).padding(0.5);
    const yMax = d3.max(pts, (d) => d[1]);
    const y = d3.scaleLinear().domain([state.yStart, yMax * 1.06]).range([h, 0]);

    // ticks: round numbers inside the range, plus the axis start itself (always labeled)
    const tickGap = h / 5;
    let yTicks = y.ticks(h < 300 ? 4 : 6).filter((t) => Math.abs(y(t) - h) > tickGap * 0.5);
    yTicks = [state.yStart, ...yTicks];
    // x ticks: every year when there is room, else thin them so labels stay ≥ 38 px apart
    // (the last year always stays; the one before it yields if too close)
    const xTicks = [];
    for (const yr of years) {
      const prev = xTicks[xTicks.length - 1];
      if (prev === undefined || x(yr) - x(prev) >= 38) xTicks.push(yr);
      else if (yr === years[years.length - 1]) xTicks.splice(xTicks.length - 1, 1, yr);
    }
    VK.axes(c, x, y, { xTicks, yTicks, yFormat: fmtTick, xFormat: String });
    plot.append("text").attr("class", "axistitle")
      .attr("transform", `translate(${-MARGIN.left + 14},${h / 2}) rotate(-90)`)
      .attr("text-anchor", "middle").text("police records (rows)");

    /* --- the marks --- */
    const tip = $("tip");
    const showTip = (ev, yr, v) => {
      tip.textContent = "";
      const b = document.createElement("b"); b.textContent = fmtInt(v);
      tip.append(b, ` rows in ${yr}`);
      tip.style.display = "block";
      tip.style.left = `${ev.pageX + 12}px`; tip.style.top = `${ev.pageY - 28}px`;
    };
    const hideTip = () => { tip.style.display = "none"; };

    const first = pts[0], last = pts[pts.length - 1];
    const bw = Math.min(40, Math.max(6, x.step() * 0.6));   // bar width: thin, with air between bars
    // a direct value label centered on a mark, nudged so it never runs over the y-tick
    // column on the left; it may spill into the right margin (the svg overflow is visible)
    // column on the left; it may spill into the right margin (the svg overflow is visible).
    // In a narrow plot the last label goes beside its mark, where nothing else is drawn.
    const narrow = w < 300;
    const label = (d, dy, side) => {
      if (narrow && side === "right")
        return VK.directLabel(c, x(d[0]) + (state.mark === "bars" ? bw / 2 : 6) + 3, y(d[1]) + 4, fmtInt(d[1]), "start");
      const t = VK.directLabel(c, x(d[0]), y(d[1]) + dy, fmtInt(d[1]), "middle");
      const bb = t.node().getBBox();
      if (bb.x < 2) t.attr("x", x(d[0]) + (2 - bb.x));
      return t;
    };
    const hFirst = y(state.yStart) - y(first[1]);      // drawn heights, from the drawn baseline
    const hLast = y(state.yStart) - y(last[1]);

    if (state.mark === "bars") {
      let fill = col.s1;
      if (state.ink) {
        // the "ink" view: a hatch so the shaded area reads as area, not as a colored block
        const pat = svg.append("defs").append("pattern")
          .attr("id", "ink-hatch").attr("patternUnits", "userSpaceOnUse")
          .attr("width", 6).attr("height", 6).attr("patternTransform", "rotate(45)");
        pat.append("rect").attr("width", 6).attr("height", 6).attr("fill", VK.cssVar("--series-1-wash"));
        pat.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6)
          .attr("stroke", col.s1).attr("stroke-width", 1.5);
        fill = "url(#ink-hatch)";
      }
      plot.selectAll(".bar").data(pts).join("rect")
        .attr("class", "bar")
        .attr("x", (d) => x(d[0]) - bw / 2).attr("width", bw)
        .attr("y", (d) => y(d[1])).attr("height", (d) => Math.max(0, h - y(d[1])))
        .attr("fill", fill)
        .attr("stroke", state.ink ? col.s1 : "none").attr("stroke-width", state.ink ? 1 : 0)
        .on("pointermove", (ev, d) => showTip(ev, d[0], d[1]))
        .on("pointerleave", hideTip);
      // direct labels on the first and last bar only
      label(first, -6); label(last, -6, "right");
    } else {
      VK.line(c, pts, x, y, col.s1);
      for (const d of pts) {
        VK.marker(c, x(d[0]), y(d[1]), col.s1, 4)
          .on("pointermove", (ev) => showTip(ev, d[0], d[1])).on("pointerleave", hideTip);
      }
      label(first, first[1] >= last[1] ? -11 : 20);
      label(last, last[1] > first[1] ? -11 : 20, "right");
    }

    /* --- title, source --- */
    $("title").textContent = `${seriesName(state.series)} — police records per year, ${state.y0}–${state.y1}`;
    $("source").textContent = `Source: SFPD incident reports, 2018–2025 whole years. Axis starts at ${fmtInt(state.yStart)}; `
      + `plot ${w} × ${h} px (${state.aspect}).`;

    /* --- the readout --- */
    const r = LF.lieFactor(first[1], last[1], hFirst, hLast);
    $("r-data").textContent = r.data === null ? "–" : fmtPct(r.data);
    $("s-data").textContent = `${fmtInt(first[1])} → ${fmtInt(last[1])} rows`;
    const isBars = state.mark === "bars";
    $("t-lie").style.display = isBars ? "" : "none";
    $("t-note").style.display = isBars ? "none" : "";
    $("t-ink").style.display = isBars && state.ink ? "" : "none";
    $("ink-ctl").classList.toggle("off", !isBars);
    $("ink").disabled = !isBars;

    if (isBars) {
      $("l-graphic").textContent = "Graphic effect, drawn heights";
      $("r-graphic").textContent = r.graphic === null ? "–" : fmtPct(r.graphic);
      $("s-graphic").textContent = `${hFirst.toFixed(0)} px → ${hLast.toFixed(0)} px, from the axis start`;
      $("r-lie").textContent = r.lie === null ? "–" : r.lie.toFixed(2);
      const v = LF.verdict(r.lie);
      $("s-lie").textContent = v;
      $("s-lie").classList.toggle("lie", v.startsWith("lie factor"));
      if (state.ink) {
        $("r-ink").textContent = hFirst > 0 ? (hLast / hFirst).toFixed(2) : "–";
        $("s-ink").textContent = `data, last ÷ first: ${(last[1] / first[1]).toFixed(2)} (equal widths, so ink = height)`;
      }
      // sanity check: with the axis at zero the drawing is proportional and the lie factor is 1
      if (state.yStart === 0 && r.lie !== null && Math.abs(r.lie - 1) > 1e-6)
        console.warn("lie factor should be 1.00 with y from 0; got", r.lie);
    } else {
      // a line is read by position: report the slope the eye sees, in pixels and degrees
      const run = x(last[0]) - x(first[0]);
      const rise = y(first[1]) - y(last[1]);          // screen pixels, up is positive
      const perYear = rise / (last[0] - first[0]);
      const deg = (Math.atan2(rise, run) * 180) / Math.PI;
      $("l-graphic").textContent = "Apparent slope, first → last";
      $("r-graphic").textContent = `${perYear >= 0 ? "+" : "−"}${Math.abs(perYear).toFixed(1)} px per year`;
      $("s-graphic").textContent = `${deg >= 0 ? "+" : "−"}${Math.abs(deg).toFixed(0)}° on screen (Cleveland: bank the important slopes near 45°)`;
    }
  }

  /* --- wiring --- */
  function segWire(id, set) {
    const seg = $(id);
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      set(b.dataset.v); draw();
    });
  }
  segWire("mark-seg", (v) => (state.mark = v));
  segWire("aspect-seg", (v) => (state.aspect = v));
  $("ystart").addEventListener("input", () => {
    state.yStart = +$("ystart").value; $("ystart-val").textContent = fmtInt(state.yStart); draw();
  });
  $("zero").addEventListener("click", () => { state.yStart = 0; $("ystart").value = 0; $("ystart-val").textContent = "0"; draw(); });
  $("ink").addEventListener("change", () => { state.ink = $("ink").checked; draw(); });
  $("series").addEventListener("change", () => { state.series = $("series").value; fitSlider(); draw(); });

  // the window: two selects; keep at least two years between them
  const fillYears = (sel, chosen) => {
    sel.innerHTML = "";
    for (const yr of YEARS) { const o = document.createElement("option"); o.value = yr; o.textContent = yr; if (yr === chosen) o.selected = true; sel.append(o); }
  };
  fillYears($("y0"), state.y0); fillYears($("y1"), state.y1);
  $("y0").addEventListener("change", () => {
    state.y0 = +$("y0").value;
    if (state.y1 <= state.y0) { state.y1 = Math.min(2025, state.y0 + 1); $("y1").value = state.y1; }
    fitSlider(); draw();
  });
  $("y1").addEventListener("change", () => {
    state.y1 = +$("y1").value;
    if (state.y0 >= state.y1) { state.y0 = Math.max(2018, state.y1 - 1); $("y0").value = state.y0; }
    fitSlider(); draw();
  });

  // expose for the console and the Lab: LieFactor.state / LieFactor.draw()
  window.LieFactor = { state, draw };

  /* --- data --- */
  fetch("data/week1.json").then((r) => r.json()).then((d) => {
    series = { __total__: YEARS.map((yr) => d.yearly_total[String(yr)]) };
    for (const [name, vals] of Object.entries(d.focus_yearly)) series[name] = vals;
    const sel = $("series");
    const add = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.append(o); };
    add("__total__", "All records (yearly total)");
    for (const name of Object.keys(d.focus_yearly)) add(name, name);
    fitSlider();
    draw();
  }).catch(() => {
    $("chart").outerHTML = '<p style="color: var(--text-muted)">Could not load data/week1.json — is the site running from its server?</p>';
  });
  window.addEventListener("resize", draw);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);
})();
