/* marks-channels — one table, many charts.
   02806 week 1, topic b (the anatomy of a chart).

   The data is one small table: the 16 focus crimes of the SFPD incident
   reports, 2018–2025, one row per category, one count per row (plus the eight
   yearly counts behind it). Everything on screen is a MAPPING of that table:
   a MARK per row (bar, dot, text, cell, wedge) and a CHANNEL of the mark that
   carries the count (length, position, area, lightness, angle). The controls
   change the mapping; the chart redraws; the code block under it shows the
   D3 lines that *are* that mapping. Nothing else changes — same rows, same
   numbers.

   View 2 is the same table with the yearly counts kept: 16 small line charts,
   one design repeated (Tufte's small multiples). Lab 1b.2 asks you to rebuild
   that grid from your own CSV — the function `drawSmallMultiples` below is
   written to be lifted as-is; see the LAB 1b.2 banner.

   House rules (DESIGN.md §3/§6): colors are read from the CSS tokens at draw
   time, the quantity is always one hue (never a rainbow), categories are
   identified by position and label, never by color; redraw on resize and on
   a color-scheme change. Data: data/week1.json (tools/groundtruth/week1.py). */

"use strict";

(function () {
  if (typeof document === "undefined") return;
  const $ = (id) => document.getElementById(id);

  /* ------------------------------------------------------------------ state */
  const state = {
    view: "one",      // "one" | "grid"
    mark: "bar",      // bar | dot | text | cell | wedge
    chan: "length",   // length (or position) | area | lightness | angle
    sort: "count",    // count | alpha
    axis: "linear",   // linear | log
    yMode: "shared",  // shared | independent   (view 2)
  };

  // Which channels each mark can carry. This coupling is part of the lesson:
  // a wedge has an angle but no length; a cell has lightness but no position.
  const CAN = {
    bar:   ["length"],
    dot:   ["length", "area"],
    text:  ["length"],          // "length or position" here means: no channel — the number itself
    cell:  ["lightness"],
    wedge: ["angle"],
  };
  const MARK_FOR = { length: "bar", area: "dot", lightness: "cell", angle: "wedge" };

  /* ------------------------------------------------------------------- data */
  let rows = [];   // [{ category, count, values: [8 ints] }]
  let years = [];  // [2018 … 2025]

  const fmt = d3.format(",");                      // 294,508
  const fmtK = (v) =>                              // 295K · 7.2K · 309
    v >= 10000 ? Math.round(v / 1000) + "K" : v >= 1000 ? (v / 1000).toFixed(1) + "K" : String(v);
  const pct = (v, total) => (100 * v / total < 1 ? "<1%" : Math.round(100 * v / total) + "%");

  function sorted() {
    const r = rows.slice();
    if (state.sort === "count") r.sort((a, b) => d3.descending(a.count, b.count));
    else r.sort((a, b) => d3.ascending(a.category, b.category));
    return r;
  }

  /* ----------------------------------------------------------------- colors */
  const isDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

  // Sequential ramp of --series-1: one hue, light → dark on a light surface;
  // the anchor flips in dark mode (dark surface tint → the bright series blue).
  function ramp() {
    const col = VK.colors();
    const light = d3.interpolateLab(col.surface, col.s1)(isDark() ? 0.26 : 0.14);   // palest cell still visible
    const deep = isDark() ? col.s1 : d3.lab(col.s1).darker(0.7).formatHex();
    return d3.interpolateLab(light, deep);
  }

  /* ---------------------------------------------------------------- tooltip */
  const tip = $("tip");
  function showTip(ev, value, name) {
    tip.querySelector(".v").textContent = value;
    tip.querySelector(".nm").textContent = name;
    tip.style.display = "block";
    const w = tip.offsetWidth;
    const x = ev.clientX + 14 + w > window.innerWidth ? ev.clientX - w - 10 : ev.clientX + 14;
    tip.style.left = x + "px";
    tip.style.top = (ev.clientY + 14) + "px";
  }
  const hideTip = () => (tip.style.display = "none");

  // transparent hit area → tooltip; the mark it covers dims on hover (CSS .row:hover)
  function wireHover(sel, label) {
    sel.on("pointermove", (ev, d) => showTip(ev, fmt(d.count), label(d)))
       .on("pointerleave", hideTip);
  }

  /* ============================================================ VIEW 1 ==== */
  // One svg, six renderings. Each draw* function gets the chart scaffold `c`
  // (c.plot is the <g> inside the margins, c.w × c.h the plot area) and the
  // rows in display order; it returns nothing — the code block is built
  // separately from the same state (codeLines).

  function frame(svgNode, height, margin) {
    svgNode.style.height = height + "px";
    return VK.chart(svgNode, { margin });
  }

  const ROW = 22;              // row pitch for bar / dot / text
  const BAR = 14;              // bar thickness (≤ 24px; the rest of the row is air)

  // x scale for the length/position marks: the axis control, as code
  function xScale(w) {
    const max = d3.max(rows, (d) => d.count);
    return state.axis === "log"
      ? d3.scaleLog().domain([800, 400000]).range([0, w])
      : d3.scaleLinear().domain([0, max]).nice().range([0, w]);
  }
  function xTicks(x) {
    return state.axis === "log" ? [1000, 10000, 100000] : x.ticks(4);
  }

  // vertical hairline grid + bottom axis for the row charts
  function xAxis(c, x) {
    const ticks = xTicks(x);
    c.plot.selectAll(".gridline").data(ticks).join("line").attr("class", "gridline")
      .attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", 0).attr("y2", c.h);
    c.plot.append("line").attr("class", "axisline")
      .attr("x1", 0).attr("x2", c.w).attr("y1", c.h).attr("y2", c.h);
    c.plot.selectAll(".xtick").data(ticks).join("text").attr("class", "ticktext xtick")
      .attr("x", (d) => x(d)).attr("y", c.h + 15).attr("text-anchor", "middle")
      .text((d) => (d === 0 ? "0" : fmtK(d)));
    c.plot.append("text").attr("class", "axistitle")
      .attr("x", c.w).attr("y", c.h + 30).attr("text-anchor", "end")
      .text(`report rows, 2018–2025 (${state.axis} axis)`);
  }

  // category labels down the left, one per row
  function rowLabels(c, data, y) {
    c.plot.selectAll(".cat").data(data).join("text").attr("class", "cat")
      .attr("x", -10).attr("y", (d) => y(d.category) + y.bandwidth() / 2 + 4)
      .attr("text-anchor", "end").text((d) => d.category);
  }

  // a bar with a 4px rounded data-end and a square base at the baseline
  function barPath(w, h, r = 4) {
    if (w < r) return `M0,0 h${w} v${h} h${-w} z`;
    return `M0,0 h${w - r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 ${-r},${r} H0 z`;
  }

  // --- bar: category → y position, count → LENGTH from a zero baseline
  function drawBars(svgNode, data) {
    const c = frame(svgNode, data.length * ROW + 6 + 36, { top: 6, right: 78, bottom: 36, left: 150 });
    const col = VK.colors();
    const x = xScale(c.w);
    const y = d3.scaleBand().domain(data.map((d) => d.category)).range([0, c.h]);
    xAxis(c, x);
    rowLabels(c, data, y);
    const g = c.plot.selectAll(".row").data(data).join("g").attr("class", "row")
      .attr("transform", (d) => `translate(0,${y(d.category)})`);
    g.append("rect").attr("class", "hit").attr("x", -150).attr("width", c.w + 228).attr("height", ROW);
    g.append("path").attr("class", "mark")
      .attr("transform", `translate(0,${(ROW - BAR) / 2})`)
      .attr("d", (d) => barPath(x(d.count), BAR)).attr("fill", col.s1);
    g.append("text").attr("class", "num")
      .attr("x", (d) => x(d.count) + 6).attr("y", ROW / 2 + 4).text((d) => fmt(d.count));
    wireHover(g, (d) => d.category);
  }

  // --- dot: category → y position, count → POSITION on the x axis (linear or log)
  function drawDots(svgNode, data) {
    const c = frame(svgNode, data.length * ROW + 6 + 36, { top: 6, right: 78, bottom: 36, left: 150 });
    const col = VK.colors();
    const x = xScale(c.w);
    const y = d3.scaleBand().domain(data.map((d) => d.category)).range([0, c.h]);
    xAxis(c, x);
    rowLabels(c, data, y);
    const g = c.plot.selectAll(".row").data(data).join("g").attr("class", "row")
      .attr("transform", (d) => `translate(0,${y(d.category) + ROW / 2})`);
    g.append("rect").attr("class", "hit").attr("x", -150).attr("y", -ROW / 2).attr("width", c.w + 228).attr("height", ROW);
    g.append("line").attr("class", "gridline").attr("x1", 0).attr("x2", c.w);   // row guide
    g.append("circle").attr("cx", (d) => x(d.count)).attr("r", 7).attr("fill", col.surface); // 2px surface ring
    g.append("circle").attr("class", "mark").attr("cx", (d) => x(d.count)).attr("r", 5).attr("fill", col.s1);
    g.append("text").attr("class", "num").attr("x", (d) => x(d.count) + 11).attr("y", 4).text((d) => fmt(d.count));
    wireHover(g, (d) => d.category);
  }

  // --- text: the degenerate chart — no channel carries the count, the reader reads it
  function drawText(svgNode, data) {
    const c = frame(svgNode, data.length * ROW + 6 + 10, { top: 6, right: 16, bottom: 10, left: 150 });
    const y = d3.scaleBand().domain(data.map((d) => d.category)).range([0, c.h]);
    rowLabels(c, data, y);
    const g = c.plot.selectAll(".row").data(data).join("g").attr("class", "row")
      .attr("transform", (d) => `translate(0,${y(d.category)})`);
    g.append("rect").attr("class", "hit").attr("x", -150).attr("width", 150 + 90).attr("height", ROW);
    g.append("text").attr("class", "num mono mark").attr("x", 64).attr("y", ROW / 2 + 4)
      .attr("text-anchor", "end").text((d) => fmt(d.count));
    wireHover(g, (d) => d.category);
  }

  // rotated category labels under a strip of marks (cells, bubbles)
  function stripLabels(c, data, cx, y0) {
    c.plot.selectAll(".cat").data(data).join("text").attr("class", "cat")
      .attr("transform", (d) => `translate(${cx(d)},${y0}) rotate(-60)`)
      .attr("text-anchor", "end").text((d) => d.category);
  }

  // --- cell: category → x position, count → LIGHTNESS of one hue
  function drawCells(svgNode, data) {
    const gap = 4;
    const W = (svgNode.clientWidth || 800) - 70 - 16;
    const s = Math.min(64, (W - (data.length - 1) * gap) / data.length);
    const c = frame(svgNode, 24 + s + 122, { top: 24, right: 16, bottom: 122, left: 70 });
    const max = d3.max(rows, (d) => d.count);
    const color = (state.axis === "log"
      ? d3.scaleSequentialLog(ramp()).domain([800, max])
      : d3.scaleSequential(ramp()).domain([0, max]));
    const x = (i) => i * (s + gap);
    const g = c.plot.selectAll(".row").data(data).join("g").attr("class", "row")
      .attr("transform", (d, i) => `translate(${x(i)},0)`);
    g.append("rect").attr("class", "mark").attr("width", s).attr("height", s).attr("fill", (d) => color(d.count));
    g.append("text").attr("class", "num").attr("x", s / 2).attr("y", -7).attr("text-anchor", "middle")
      .text((d) => fmtK(d.count));
    const idx = new Map(data.map((d, i) => [d.category, i]));
    stripLabels(c, data, (d) => x(idx.get(d.category)) + s / 2, s + 12);
    wireHover(g, (d) => d.category);
  }

  // --- bubble: count → AREA, so radius ∝ √count (d3.scaleSqrt is exactly this)
  function drawBubbles(svgNode, data) {
    const gap = 6;
    const W = (svgNode.clientWidth || 800) - 32;
    const max = d3.max(rows, (d) => d.count);
    const sumSqrt = d3.sum(rows, (d) => Math.sqrt(d.count));
    // pack the 16 circles side by side; cap the largest at r = 90 on wide screens
    const k = Math.min((W - (data.length - 1) * gap - 16 * 4) / (2 * sumSqrt), 90 / Math.sqrt(max));
    const r = d3.scaleSqrt().domain([0, max]).range([0, k * Math.sqrt(max)]);
    const rmax = r(max);
    const c = frame(svgNode, 22 + 2 * rmax + 122, { top: 22, right: 16, bottom: 122, left: 16 });
    const col = VK.colors();
    const slot = (d) => Math.max(2 * r(d.count), 16);      // tiny circles still get a 16px slot (label room)
    const stripW = d3.sum(data, slot) + (data.length - 1) * gap;
    let cursor = (c.w - stripW) / 2;
    const cx = new Map();
    for (const d of data) { cx.set(d.category, cursor + slot(d) / 2); cursor += slot(d) + gap; }
    const base = 2 * rmax;                               // all circles stand on one baseline
    const g = c.plot.selectAll(".row").data(data).join("g").attr("class", "row")
      .attr("transform", (d) => `translate(${cx.get(d.category)},${base - r(d.count)})`);
    g.append("circle").attr("class", "hit").attr("r", (d) => Math.max(r(d.count), 12));
    g.append("circle").attr("class", "mark").attr("r", (d) => r(d.count)).attr("fill", col.s1);
    // label selectively: only where the value fits above its circle; the rest is hover
    g.filter((d) => 2 * r(d.count) + gap >= 30).append("text").attr("class", "num")
      .attr("y", (d) => -r(d.count) - 6).attr("text-anchor", "middle").text((d) => fmtK(d.count));
    c.plot.append("line").attr("class", "axisline").attr("x1", 0).attr("x2", c.w).attr("y1", base).attr("y2", base);
    stripLabels(c, data, (d) => cx.get(d.category), base + 12);
    wireHover(g, (d) => d.category);
  }

  // --- wedge: count → ANGLE (a share of the whole); no axis at all
  function drawPie(svgNode, data) {
    const W = (svgNode.clientWidth || 800) - 32;
    const R = Math.max(90, Math.min(150, (W - 330) / 2));
    const c = frame(svgNode, 2 * R + 60, { top: 30, right: 16, bottom: 30, left: 16 });
    const col = VK.colors();
    const total = d3.sum(rows, (d) => d.count);
    const pie = d3.pie().value((d) => d.count).sort(null)(data);   // keep the chosen order
    const arc = d3.arc().innerRadius(0).outerRadius(R);
    const g = c.plot.append("g").attr("transform", `translate(${c.w / 2},${R})`);
    g.selectAll(".slice").data(pie).join("path").attr("class", "slice mark")
      .attr("d", arc).attr("fill", col.s1).attr("stroke", col.surface).attr("stroke-width", 2)  // 2px surface gap
      .on("pointermove", (ev, d) => showTip(ev, fmt(d.data.count), `${d.data.category} · ${pct(d.data.count, total)}`))
      .on("pointerleave", hideTip);

    // direct labels for slices ≥ 2.5 %, pushed apart per side, leader lines back to the arc
    const labels = pie.filter((d) => d.endAngle - d.startAngle >= 0.025 * 2 * Math.PI).map((d) => {
      const a = (d.startAngle + d.endAngle) / 2 - Math.PI / 2;
      const side = Math.cos(a) >= 0 ? 1 : -1;
      return { d, a, side, y: Math.sin(a) * R * 1.14, x: side * (R + 38) };
    });
    for (const side of [1, -1]) {
      const L = labels.filter((l) => l.side === side).sort((p, q) => p.y - q.y);
      for (let i = 1; i < L.length; i++) L[i].y = Math.max(L[i].y, L[i - 1].y + 14);   // no overlap
      for (let i = L.length - 2; i >= 0; i--) L[i].y = Math.min(L[i].y, L[i + 1].y - 14);
    }
    g.selectAll(".leader").data(labels).join("polyline").attr("class", "leader")
      .attr("points", (l) => [
        [Math.cos(l.a) * R * 1.02, Math.sin(l.a) * R * 1.02],
        [Math.cos(l.a) * R * 1.1, l.y],
        [l.x - l.side * 4, l.y],
      ].map((p) => p.join(",")).join(" "));
    g.selectAll(".cat").data(labels).join("text").attr("class", "cat")
      .attr("x", (l) => l.x).attr("y", (l) => l.y + 4).attr("text-anchor", (l) => (l.side > 0 ? "start" : "end"))
      .text((l) => `${l.d.data.category} ${pct(l.d.data.count, total)}`);
  }

  /* ----------------------------------------------- the code block (live D3) */
  // Each line is [code, comment]. Comments say which theory word the line is.
  function codeLines() {
    const sortLine = state.sort === "count"
      ? ["rows.sort((a, b) => d3.descending(a.count, b.count));", "sort: order carries information"]
      : ["rows.sort((a, b) => d3.ascending(a.category, b.category));", "sort: alphabetical, order carries nothing"];
    const scaleX = state.axis === "log"
      ? ["const x = d3.scaleLog().domain([800, 400000]).range([0, width]);", "equal steps = equal ratios"]
      : ["const x = d3.scaleLinear().domain([0, max]).range([0, width]);", "equal steps = equal differences"];
    const scaleY = ["const y = d3.scaleBand().domain(categories).range([0, height]);", "category → position"];

    switch (state.mark) {
      case "bar": return [sortLine, scaleX, scaleY,
        ["svg.selectAll(\"rect\").data(rows).join(\"rect\")", "mark: one rect per row"],
        ["   .attr(\"y\", d => y(d.category)).attr(\"height\", 14)", ""],
        ["   .attr(\"x\", 0).attr(\"width\", d => x(d.count));", "channel: LENGTH from a zero baseline"]];
      case "dot": if (state.chan === "area") return [sortLine,
        ["const r = d3.scaleSqrt().domain([0, max]).range([0, rmax]);", "area ∝ count ⇒ radius ∝ √count"],
        ["svg.selectAll(\"circle\").data(rows).join(\"circle\")", "mark: one circle per row"],
        ["   .attr(\"cx\", (d, i) => cx[i]).attr(\"cy\", d => base - r(d.count))", "position is packing, not data"],
        ["   .attr(\"r\", d => r(d.count));", "channel: AREA"]];
      return [sortLine, scaleX, scaleY,
        ["svg.selectAll(\"circle\").data(rows).join(\"circle\")", "mark: one circle per row"],
        ["   .attr(\"cy\", d => y(d.category) + y.bandwidth() / 2).attr(\"r\", 5)", ""],
        ["   .attr(\"cx\", d => x(d.count));", "channel: POSITION on a common scale"]];
      case "text": return [sortLine, scaleY,
        ["", "no x scale: nothing maps the count to a visual property"],
        ["svg.selectAll(\"text\").data(rows).join(\"text\")", "mark: one text per row"],
        ["   .attr(\"y\", d => y(d.category) + 15)", ""],
        ["   .text(d => d3.format(\",\")(d.count));", "no channel: the reader does the mapping"]];
      case "cell": return [sortLine,
        state.axis === "log"
          ? ["const color = d3.scaleSequentialLog(ramp).domain([800, max]);", "lightness, log: pale cells spread out"]
          : ["const color = d3.scaleSequential(ramp).domain([0, max]);", "one hue, light → dark"],
        ["svg.selectAll(\"rect\").data(rows).join(\"rect\")", "mark: one square per row"],
        ["   .attr(\"x\", (d, i) => i * (s + 4)).attr(\"width\", s).attr(\"height\", s)", "equal size: position = identity"],
        ["   .attr(\"fill\", d => color(d.count));", "channel: LIGHTNESS"]];
      case "wedge": return [sortLine,
        ["const pie = d3.pie().value(d => d.count).sort(null);", "count → a share of 360°"],
        ["const arc = d3.arc().innerRadius(0).outerRadius(R);", "the wedge geometry"],
        ["svg.selectAll(\"path\").data(pie(rows)).join(\"path\")", "mark: one wedge per row"],
        ["   .attr(\"d\", arc);", "channel: ANGLE; no axis to read a value from"]];
    }
    return [];
  }

  function renderCode() {
    const pre = $("code-one");
    pre.textContent = "";
    const lines = codeLines();
    // comments share a column when the code is short enough; long lines get two spaces
    const pad = Math.min(60, Math.max(...lines.map((l) => l[0].length)) + 2);
    for (const [code, comment] of lines) {
      pre.appendChild(document.createTextNode(code === "" ? "" : code.length + 2 > pad ? code + "  " : code.padEnd(pad)));
      if (comment) {
        const span = document.createElement("span");
        span.className = "cm";
        span.textContent = "// " + comment;
        pre.appendChild(span);
      }
      pre.appendChild(document.createTextNode("\n"));
    }
  }

  /* ---------------------------------------------------- titles and the note */
  const MARK_WORD = { bar: "bars", dot: "dots", text: "numbers only", cell: "cells", wedge: "a pie" };
  function titleOne() {
    let what = MARK_WORD[state.mark];
    if (state.mark === "dot") what = state.chan === "area" ? "circles sized by area" : `dots on a ${state.axis} axis`;
    if (state.mark === "bar" || state.mark === "cell") what += state.axis === "log" ? ", log scale" : "";
    return `16 focus crimes, 2018–2025 · ${what}, ${state.sort === "count" ? "sorted by count" : "alphabetical"}`;
  }

  const NOTES = {
    bar: "Position encodes the category; length from a zero baseline encodes the count. Sorting makes the order carry information too.",
    dot_linear: "Position on a common scale — the best channel for a quantity. The bar's length is gone; the position stays, and so does the reading.",
    dot_log: "Equal steps are equal ratios: 1K → 10K → 100K. Dots, not bars — a bar on a log axis has no length to read.",
    dot_area: "Area ∝ count, so radius ∝ √count. Readers under-read large areas: judge Assault against Larceny Theft, then hover. Small circles: hover.",
    text: "The degenerate chart: no channel carries the count, you read every number. Exact, slow, no comparison at a glance.",
    cell: "One hue, light → dark. Big versus small is readable; 55K versus 65K is not. Switch the axis to log to spread the thirteen pale cells.",
    cell_log: "A log lightness scale: the pale cells spread out, and the gap between the top four and the rest shrinks on screen. Which is honest depends on the question.",
    wedge: "Angle, or arc length — a share of 360°. The big slices read as shares; the seven under 2.5% carry no label — hover them.",
  };
  function noteOne(extra) {
    let key = state.mark;
    if (state.mark === "dot") key = state.chan === "area" ? "dot_area" : state.axis === "log" ? "dot_log" : "dot_linear";
    if (state.mark === "cell" && state.axis === "log") key = "cell_log";
    const el = $("note-one");
    el.textContent = "";
    if (extra) {
      const s = document.createElement("strong");
      s.textContent = extra + " ";
      el.appendChild(s);
    }
    el.appendChild(document.createTextNode(NOTES[key]));
  }

  let pendingNote = "";   // set by a control that had to move another control

  function drawOne() {
    const svgNode = $("chart-one");
    const data = sorted();
    ({ bar: drawBars, dot: state.chan === "area" ? drawBubbles : drawDots, text: drawText, cell: drawCells, wedge: drawPie })[state.mark](svgNode, data);
    $("title-one").textContent = titleOne();
    noteOne(pendingNote);
    pendingNote = "";
    renderCode();
  }

  /* ============================================================ VIEW 2 ==== */

  /* ======================= LAB 1b.2 — lift from here ======================
     drawSmallMultiples(svgNode, series, opts)
       svgNode  an <svg> element (its CSS width decides the layout; height is set here)
       series   [{ name, points: [{ x, y }, …] }]  — one panel per entry, in panel order
       opts     { cols: 4, shared: true, color: "#2f3eea", surface: "#fff",
                  panelHeight: undefined (auto from width),
                  fmt: v => String(v) (scale labels), fmtHover: fmt (the hovered value) }
     returns  { setHover(i), clearHover(), nearestIndex(pointerX) }
     The grid is one <svg>; each panel is a <g> translated into its cell.
     Shared y: one scale, 0 → max over all panels, a hairline at zero in every panel.
     Independent y: 0 → the panel's own max, printed top-right so the panel says
     which scale it uses. The hover layer (a hairline, a bigger dot, a value) is
     created once per panel and moved by setHover(i), so hovering never redraws. */
  function drawSmallMultiples(svgNode, series, opts = {}) {
    const cols = opts.cols || 4;
    const nRows = Math.ceil(series.length / cols);
    const W = svgNode.clientWidth || 800;
    const colW = W / cols;
    const panelH = opts.panelHeight || Math.max(112, Math.min(150, Math.round(colW * 0.62)));
    const pad = { top: 22, right: 12, bottom: 18, left: 12 };     // inside each panel
    const pw = colW - pad.left - pad.right, ph = panelH - pad.top - pad.bottom;
    const color = opts.color || "#2f3eea", surface = opts.surface || "#fff";
    const fmtV = opts.fmt || ((v) => String(v));
    const fmtH = opts.fmtHover || fmtV;

    svgNode.style.height = nRows * panelH + "px";
    const svg = d3.select(svgNode);
    svg.selectAll("*").remove();

    const xs = series[0].points.map((p) => p.x);
    const x = d3.scaleLinear().domain(d3.extent(xs)).range([0, pw]);
    const yMaxAll = d3.max(series, (s) => d3.max(s.points, (p) => p.y));
    const yFor = (s) => d3.scaleLinear()
      .domain([0, opts.shared === false ? d3.max(s.points, (p) => p.y) : yMaxAll]).nice()
      .range([ph, 0]);
    const line = (y) => d3.line().x((p) => x(p.x)).y((p) => y(p.y));

    const hover = [];   // per panel: { g, line, ring, dot, label, y, s }
    series.forEach((s, i) => {
      const y = yFor(s);
      const g = svg.append("g")
        .attr("transform", `translate(${(i % cols) * colW + pad.left},${Math.floor(i / cols) * panelH + pad.top})`);
      // title = the category; identity by label, never by color
      g.append("text").attr("class", "paneltitle").attr("x", 0).attr("y", -9).text(s.name);
      // independent y: say which scale this panel uses
      if (opts.shared === false)
        g.append("text").attr("class", "small").attr("x", pw).attr("y", -9).attr("text-anchor", "end")
          .text("0–" + fmtV(y.domain()[1]));
      // shared y: one hairline at zero so levels are comparable across panels
      if (opts.shared !== false)
        g.append("line").attr("class", "gridline").attr("x1", 0).attr("x2", pw).attr("y1", y(0)).attr("y2", y(0));
      // x extent, both ends, small and muted
      g.append("text").attr("class", "small").attr("x", 0).attr("y", ph + 13).text(xs[0]);
      g.append("text").attr("class", "small").attr("x", pw).attr("y", ph + 13).attr("text-anchor", "end").text(xs[xs.length - 1]);
      // the line (2px, round joins) and a dot per point (r 3, with a 2px surface ring)
      g.append("path").attr("d", line(y)(s.points)).attr("fill", "none").attr("stroke", color)
        .attr("stroke-width", 2).attr("stroke-linejoin", "round").attr("stroke-linecap", "round");
      g.selectAll(".ring").data(s.points).join("circle").attr("class", "ring")
        .attr("cx", (p) => x(p.x)).attr("cy", (p) => y(p.y)).attr("r", 5).attr("fill", surface);
      g.selectAll(".pt").data(s.points).join("circle").attr("class", "pt")
        .attr("cx", (p) => x(p.x)).attr("cy", (p) => y(p.y)).attr("r", 3).attr("fill", color);
      // hover layer, hidden until setHover
      const h = g.append("g").style("display", "none");
      hover.push({
        g: h, s, y,
        line: h.append("line").attr("class", "hoverline").attr("y1", -4).attr("y2", ph),
        ring: h.append("circle").attr("r", 7).attr("fill", surface),
        dot: h.append("circle").attr("r", 5).attr("fill", color),
        label: h.append("text").attr("class", "num"),
      });
    });

    function setHover(i) {
      for (const h of hover) {
        const p = h.s.points[i];
        const px = x(p.x), py = h.y(p.y);
        h.g.style("display", null);
        h.line.attr("x1", px).attr("x2", px);
        h.ring.attr("cx", px).attr("cy", py);
        h.dot.attr("cx", px).attr("cy", py);
        const above = py > 16;                       // label above the dot unless it would hit the title
        h.label.attr("x", px).attr("y", above ? py - 9 : py + 17)
          .attr("text-anchor", i === 0 ? "start" : i === xs.length - 1 ? "end" : "middle")
          .text(fmtH(p.y));
      }
    }
    function clearHover() { for (const h of hover) h.g.style("display", "none"); }
    // pointer x (relative to the svg) → index of the nearest x value, in any column
    function nearestIndex(mx) {
      const inPanel = ((mx % colW) + colW) % colW - pad.left;
      const v = x.invert(Math.max(0, Math.min(pw, inPanel)));
      let best = 0;
      xs.forEach((xv, i) => { if (Math.abs(xv - v) < Math.abs(xs[best] - v)) best = i; });
      return best;
    }
    return { setHover, clearHover, nearestIndex };
  }
  /* ======================= LAB 1b.2 — lift to here ======================== */

  let grid = null;      // the handle returned by drawSmallMultiples
  let hoverYear = -1;   // index into years, or -1

  function drawGrid() {
    const svgNode = $("chart-grid");
    const col = VK.colors();
    const series = rows.slice().sort((a, b) => d3.descending(a.count, b.count))     // panels by total, descending
      .map((d) => ({ name: d.category, points: years.map((yr, i) => ({ x: yr, y: d.values[i] })) }));
    grid = drawSmallMultiples(svgNode, series, {
      cols: 4, shared: state.yMode === "shared", color: col.s1, surface: col.surface, fmt: fmtK, fmtHover: fmt,
    });
    const yTop = d3.scaleLinear().domain([0, d3.max(rows, (d) => d3.max(d.values))]).nice().domain()[1];
    $("title-grid").textContent = `16 focus crimes, reports per year · ${state.yMode} y-axis`;
    $("note-grid").textContent = state.yMode === "shared"
      ? `Every panel runs 0 → ${fmtK(yTop)}: levels are comparable, and the twelve small crimes flatten into the baseline.`
      : "Each panel runs 0 → its own maximum (top-right): shapes are comparable, and nothing says one panel is a hundred times another.";
    if (hoverYear >= 0) grid.setHover(hoverYear);
  }

  function wireGridHover() {
    const svgNode = $("chart-grid");
    svgNode.addEventListener("pointermove", (ev) => {
      if (!grid) return;
      const mx = ev.clientX - svgNode.getBoundingClientRect().left;
      const i = grid.nearestIndex(mx);
      if (i === hoverYear) return;
      hoverYear = i;
      grid.setHover(i);
      readoutYear();
    });
    svgNode.addEventListener("pointerleave", () => {
      hoverYear = -1;
      if (grid) grid.clearHover();
      readoutYear();
    });
  }

  /* ---------------------------------------------------------------- readout */
  function readoutStatic() {
    const max = d3.greatest(rows, (d) => d.count), min = d3.least(rows, (d) => d.count);
    $("ro-max").textContent = max.category;
    $("ro-max-sub").textContent = fmt(max.count) + " report rows";
    $("ro-min").textContent = min.category;
    $("ro-min-sub").textContent = fmt(min.count) + " report rows";
    $("ro-ratio").textContent = Math.round(max.count / min.count) + "×";
  }
  function readoutYear() {
    if (hoverYear < 0) {
      $("ro-year").textContent = "–";
      $("ro-year-sub").textContent = "move over a panel";
      return;
    }
    const total = d3.sum(rows, (d) => d.values[hoverYear]);
    $("ro-year").textContent = `${years[hoverYear]} · ${fmt(total)}`;
    $("ro-year-sub").textContent = "report rows across the 16 focus crimes";
  }

  /* --------------------------------------------------------------- controls */
  function syncControls() {
    const setSeg = (id, v) => $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    setSeg("view-seg", state.view);
    setSeg("mark-seg", state.mark);
    setSeg("chan-seg", state.chan);
    setSeg("sort-seg", state.sort);
    setSeg("axis-seg", state.axis);
    setSeg("y-seg", state.yMode);
    // bars are impossible on a log axis
    const barBtn = $("mark-seg").querySelector("[data-v=bar]");
    barBtn.disabled = state.axis === "log";
    barBtn.title = state.axis === "log" ? "a bar on a log axis has no length to read" : "";
    // area, angle and plain text have no axis to choose
    $("axis-label").classList.toggle("inert", state.chan === "area" || state.chan === "angle" || state.mark === "text");
    // show the active view, its controls and its readout tile
    const one = state.view === "one";
    $("view-one").hidden = !one;
    $("view-grid").hidden = one;
    document.querySelectorAll(".controls label[data-view]").forEach((l) => (l.hidden = l.dataset.view !== state.view));
    $("ro-year-tile").hidden = one;
  }

  function setMark(m) {
    state.mark = m;
    if (!CAN[m].includes(state.chan)) {
      state.chan = CAN[m][0];
      pendingNote = `A ${m} carries ${state.chan === "length" ? "length or position" : state.chan}: channel followed.`;
    }
  }
  function setChan(ch) {
    state.chan = ch;
    if (!CAN[state.mark].includes(ch)) {
      state.mark = MARK_FOR[ch];
      if (state.mark === "bar" && state.axis === "log") state.mark = "dot";
      pendingNote = `A ${state.mark} carries ${ch === "length" ? "length or position" : ch}: mark followed.`;
    }
  }
  function setAxis(a) {
    state.axis = a;
    if (a === "log" && state.mark === "bar") {
      state.mark = "dot";
      pendingNote = "Bars switched to dots: a bar on a log axis has no length to read.";
    }
  }

  function segWire(segId, set) {
    $(segId).addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      set(b.dataset.v);
      syncControls();
      drawActive();
    });
  }
  segWire("view-seg", (v) => (state.view = v));
  segWire("mark-seg", setMark);
  segWire("chan-seg", setChan);
  segWire("sort-seg", (v) => (state.sort = v));
  segWire("axis-seg", setAxis);
  segWire("y-seg", (v) => (state.yMode = v));

  function drawActive() {
    hideTip();
    if (state.view === "one") drawOne(); else drawGrid();
  }

  /* ------------------------------------------------------------------- boot */
  fetch("data/week1.json").then((r) => r.json()).then((d) => {
    years = d.meta.years;
    rows = Object.entries(d.focus_yearly).map(([category, values]) => ({
      category, values, count: d3.sum(values),
    }));
    readoutStatic();
    wireGridHover();
    syncControls();
    drawActive();
    window.addEventListener("resize", drawActive);
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", drawActive);
  });
})();
