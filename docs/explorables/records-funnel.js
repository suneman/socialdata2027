/* records-funnel.js — a row is a police record, not a crime.

   Two crime types side by side. For each, the RECORDED 2018–2025 count from the
   SF incident file (docs/explorables/data/week1.json) is the one fixed, known
   number and sits at the bottom of a funnel. The explorable works UPWARD from it:

       reported  = recorded / recording rate      (rows the police wrote down)
       incidents = reported / reporting rate      (what happened in the world)
       dark figure = 1 − recorded / incidents     (share of incidents never recorded)

   The two reporting-rate presets are survey figures; the recording rate has no
   survey and defaults to 100 %. Enforcement-driven categories (drugs, prostitution,
   weapons, disorderly conduct, stolen property) have no victim who reports, so for
   them the reporting slider is replaced by an "enforcement intensity" slider that
   scales the recorded count directly: the same city, more officers, more rows.

   Both charts share one linear x scale so the two sides compare at a glance.
   No animation. Colors are read from the CSS tokens at draw time, so the chart
   follows prefers-color-scheme. This file doubles as Lab starting code:
   everything that could be a constant is one, near the top. */

"use strict";

(function () {

  /* ----------------------------------------------------------------------
     1 · Constants (the only hand-typed numbers in this explorable)
     ---------------------------------------------------------------------- */

  // The 16 focus crimes, in the order the menus list them (= week1.json's order).
  const FOCUS = [
    "Larceny Theft", "Assault", "Burglary", "Motor Vehicle Theft", "Fraud",
    "Drug Offense", "Missing Person", "Robbery", "Disorderly Conduct",
    "Weapons Offense", "Stolen Property", "Arson", "Traffic Collision",
    "Vandalism", "Sex Offense", "Prostitution",
  ];

  // Categories with no victim to report them: their counts measure police activity.
  const ENFORCEMENT = new Set([
    "Drug Offense", "Prostitution", "Weapons Offense", "Disorderly Conduct", "Stolen Property",
  ]);

  // Reporting-rate presets: share of incidents that victims say they reported to
  // the police. Rounded US-wide figures from the Bureau of Justice Statistics'
  // National Crime Victimization Survey; not San Francisco figures. Where no
  // survey exists the preset is 1.00 and the note says so.
  const REPORTING = {
    "Larceny Theft":       { rate: 0.30, note: "survey estimate, US-wide (NCVS)" },
    "Assault":             { rate: 0.50, note: "survey estimate, US-wide (NCVS); simple ≈ 40 %, aggravated ≈ 60 %" },
    "Burglary":            { rate: 0.50, note: "survey estimate, US-wide (NCVS)" },
    "Motor Vehicle Theft": { rate: 0.75, note: "survey estimate, US-wide (NCVS); insurance requires a report" },
    "Fraud":               { rate: 0.15, note: "survey estimate, US-wide (NCVS supplements); very uncertain" },
    "Missing Person":      { rate: 1.00, note: "no survey exists; left at 100 % — the count is the report itself" },
    "Robbery":             { rate: 0.55, note: "survey estimate, US-wide (NCVS)" },
    "Arson":               { rate: 0.60, note: "weak evidence; arson is not an NCVS crime" },
    "Traffic Collision":   { rate: 1.00, note: "no survey exists; left at 100 %" },
    "Vandalism":           { rate: 0.35, note: "survey estimate, US-wide (NCVS)" },
    "Sex Offense":         { rate: 0.25, note: "survey estimate, US-wide (NCVS)" },
  };

  const ENFORCEMENT_NOTE =
    "No victim reports these: rows exist because officers acted. " +
    "More officers or a new priority: more rows.";

  // The two default sides (the brief's example pair). A slide or page can preset the
  // pair in the URL: records-funnel.html?a=Drug%20Offense&b=Fraud
  const QUERY = new URLSearchParams(location.search);
  const pick = (k, fallback) => (FOCUS.includes(QUERY.get(k)) ? QUERY.get(k) : fallback);
  const DEFAULTS = { a: pick("a", "Larceny Theft"), b: pick("b", "Motor Vehicle Theft") };

  // Chart geometry (px): three rows per side, each a small label above a thin bar.
  const ROW_PITCH = 50, BAR_H = 22, LABEL_DY = 10, BAR_DY = 16, GAP = 2, ROUND = 4;

  /* ----------------------------------------------------------------------
     2 · State and data
     ---------------------------------------------------------------------- */

  const $ = (sel, root = document) => root.querySelector(sel);
  const fmtInt = d3.format(",");                     // 294,508
  const fmtPct = (v) => `${Math.round(v * 100)}%`;    // 0.704 → 70%
  const fmtTick = (v) =>                              // compact axis ticks: 250K, 1M
    v >= 1e6 ? `${d3.format("~r")(v / 1e6)}M` : v >= 1e3 ? `${d3.format("~r")(v / 1e3)}K` : `${v}`;

  let recordedCount = null;   // {category: rows 2018–2025}, from week1.json

  // One state object per side; `color` names the token read at draw time.
  const isEnforcement = (crime) => ENFORCEMENT.has(crime);
  const presetRate = (crime) => (isEnforcement(crime) ? 1 : REPORTING[crime].rate);

  const sides = {
    a: { key: "a", crime: DEFAULTS.a, reporting: presetRate(DEFAULTS.a), recording: 1, intensity: 1,
         color: "--series-1", wash: "--series-1-wash", hatchAngle: 45,  panel: $("#panel-a") },
    b: { key: "b", crime: DEFAULTS.b, reporting: presetRate(DEFAULTS.b), recording: 1, intensity: 1,
         color: "--series-2", wash: "--series-2-wash", hatchAngle: 135, panel: $("#panel-b") },
  };

  /* The funnel arithmetic for one side. Returns the three numbers that are drawn.
     For enforcement-driven crimes `incidents` is null: nothing to estimate. */
  function model(s) {
    const base = recordedCount[s.crime];
    if (isEnforcement(s.crime)) {
      const recorded = base * s.intensity;
      return { enforcement: true, base, recorded, reported: recorded / s.recording, incidents: null, dark: null };
    }
    const reported = base / s.recording;
    const incidents = reported / s.reporting;
    return { enforcement: false, base, recorded: base, reported, incidents, dark: 1 - base / incidents };
  }

  /* ----------------------------------------------------------------------
     3 · Drawing one side
     ---------------------------------------------------------------------- */

  // A horizontal bar from x0 to x1; the data end is 4px-rounded, the baseline end square.
  function barPath(x0, x1, y, h, roundEnd) {
    const r = roundEnd ? Math.min(ROUND, (x1 - x0) / 2, h / 2) : 0;
    return `M${x0},${y} H${x1 - r} ${r ? `a${r},${r} 0 0 1 ${r},${r}` : ""} V${y + h - r} ` +
           `${r ? `a${r},${r} 0 0 1 ${-r},${r}` : ""} H${x0} Z`;
  }

  // Text ink for a label placed INSIDE a colored fill: white or near-black by luminance.
  function inkOn(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map((c) => {
      c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35 ? "#111111" : "#ffffff";
  }

  function drawSide(s, x) {
    const svg = $("svg.chart", s.panel);
    const c = VK.chart(svg, { margin: { top: 4, right: 10, bottom: 24, left: 1 } });
    const color = VK.cssVar(s.color), wash = VK.cssVar(s.wash), surface = VK.cssVar("--surface-1");
    const m = model(s);
    const xw = (v) => Math.max(0, x(v));

    // Hatch pattern for the dark figure: one directional fill at 45° (side A) or 135° (side B).
    const pid = `hatch-${s.key}`;
    const pat = c.svg.append("defs").append("pattern")
      .attr("id", pid).attr("patternUnits", "userSpaceOnUse")
      .attr("width", 6).attr("height", 6).attr("patternTransform", `rotate(${s.hatchAngle})`);
    pat.append("rect").attr("width", 6).attr("height", 6).attr("fill", wash);
    pat.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6)
      .attr("stroke", color).attr("stroke-width", 1.2);

    // Axis: vertical hairline gridlines at the shared ticks, tick text below the rows.
    const ticks = x.ticks(4);
    const rowsBottom = 3 * ROW_PITCH - 6;
    c.plot.selectAll(".gridline").data(ticks).join("line").attr("class", "gridline")
      .attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", 0).attr("y2", rowsBottom);
    c.plot.append("line").attr("class", "axisline")
      .attr("x1", 0).attr("x2", 0).attr("y1", 0).attr("y2", rowsBottom);
    c.plot.selectAll(".xtick").data(ticks).join("text").attr("class", "ticktext xtick")
      .attr("x", (d) => x(d)).attr("y", rowsBottom + 14)
      .attr("text-anchor", (d) => (d === 0 ? "start" : "middle")).text(fmtTick);

    // A row label that never runs past the plot: `variants` are the label texts from the
    // fullest to the shortest; the first that fits is shown, and when a shorter one is
    // used the fullest text goes to a native tooltip so nothing is lost.
    function fitLabel(textSel, variants) {
      for (const v of variants) {
        textSel.text(v);
        if (textSel.node().getComputedTextLength() <= c.w - 6) break;
      }
      if (textSel.text() !== variants[0]) textSel.append("title").text(variants[0]);
      return textSel;
    }

    // One row = a small label above a thin bar made of 1–2 segments (2px surface gap between).
    // `label` is a string or an array of variants (see fitLabel); `segments`: [{v0, v1, fill,
    // title}] in data units. Returns {g, valueLeft}: the row group and the left edge of the
    // value label when it had to go inside the bar (else null).
    function row(i, label, segments, valueText) {
      const y = i * ROW_PITCH;
      const g = c.plot.append("g").attr("class", "row");
      fitLabel(g.append("text").attr("class", "ticktext rowlabel").attr("x", 3).attr("y", y + LABEL_DY),
               [].concat(label));
      let valueLeft = null;
      if (!segments.length) return { g, valueLeft };
      const yb = y + BAR_DY;
      segments.forEach((seg, k) => {
        const last = k === segments.length - 1;
        const x0 = k === 0 ? 0 : xw(seg.v0) + GAP, x1 = xw(seg.v1);
        if (x1 - x0 <= 0.5) return;                               // a zero-width part draws nothing
        g.append("path").attr("d", barPath(x0, x1, yb, BAR_H, last)).attr("fill", seg.fill)
          .append("title").text(seg.title);
      });
      // Value at the tip: outside the bar if it fits, else inside the data end. Inside a
      // solid fill the ink is chosen by the fill's luminance (an inline style, since the
      // .directlabel class sets fill); inside a hatch or wash it keeps the text ink and a halo.
      const last = segments[segments.length - 1];
      const tip = xw(last.v1);
      const t = g.append("text").attr("class", "directlabel").attr("y", yb + BAR_H / 2 + 4).text(valueText);
      const len = t.node().getComputedTextLength();
      if (tip + 6 + len <= c.w) t.attr("x", tip + 6);
      else {
        t.attr("x", tip - 6).attr("text-anchor", "end");
        valueLeft = tip - 6 - len;
        if (last.fill === color) t.style("fill", inkOn(color));
        else t.attr("paint-order", "stroke").attr("stroke", surface).attr("stroke-width", 3);
      }
      return { g, valueLeft };
    }

    if (m.enforcement) {
      // No victim, no survey: the top of the funnel cannot be estimated.
      row(0, "incidents in the world", [], "").g
        .append("text").attr("class", "ticktext").attr("x", 3).attr("y", BAR_DY + BAR_H / 2 + 4)
        .text("unknown — no victim reports these, no survey counts them");
      row(1, [`officer encounters · recorded ÷ ${fmtPct(s.recording)} recording`, "officer encounters"],
        [{ v0: 0, v1: m.recorded, fill: color, title: `recorded: ${fmtInt(Math.round(m.recorded))}` },
         { v0: m.recorded, v1: m.reported, fill: wash, title: `encountered but not recorded: ${fmtInt(Math.round(m.reported - m.recorded))}` }],
        fmtInt(Math.round(m.reported)));
      row(2, [`recorded · ${fmtInt(m.base)} rows in the data × ${s.intensity.toFixed(2)} intensity`,
              `recorded · ${fmtInt(m.base)} × ${s.intensity.toFixed(2)}`, "recorded"],
        [{ v0: 0, v1: m.recorded, fill: color, title: `recorded at ×${s.intensity.toFixed(2)}: ${fmtInt(Math.round(m.recorded))}` }],
        fmtInt(Math.round(m.recorded)));
      return;
    }

    // Victim-reported: incidents (with the dark figure hatched) → reported → recorded.
    const darkText = `dark figure: ${fmtPct(m.dark)}`;
    const formula = `recorded ÷ (${fmtPct(s.reporting)} × ${fmtPct(s.recording)})`;
    const top = row(0, [`estimated incidents · ${formula}`, "estimated incidents"],
      [{ v0: 0, v1: m.recorded, fill: color, title: `recorded: ${fmtInt(m.recorded)}` },
       { v0: m.recorded, v1: m.incidents, fill: `url(#${pid})`, title: `${darkText} — ${fmtInt(Math.round(m.incidents - m.recorded))} incidents never recorded` }],
      fmtInt(Math.round(m.incidents)));
    // Label the hatched part inside it when it fits (left of the value label, if that had
    // to go inside too); otherwise say it in the row label.
    const hx0 = xw(m.recorded) + GAP, hx1 = top.valueLeft === null ? xw(m.incidents) : top.valueLeft - 6;
    const dl = top.g.append("text").attr("class", "directlabel darklabel")
      .attr("x", (hx0 + hx1) / 2).attr("y", BAR_DY + BAR_H / 2 + 4).attr("text-anchor", "middle")
      .attr("paint-order", "stroke").attr("stroke", surface).attr("stroke-width", 3).text(darkText);
    if (dl.node().getComputedTextLength() + 14 > hx1 - hx0) {
      dl.remove();
      // Re-fit the row label with the dark figure appended; the formula is the first thing
      // to give way when the panel is narrow (it stays in the tooltip).
      fitLabel(top.g.select(".rowlabel"),   // .text() in fitLabel also clears an earlier <title>
               [`estimated incidents · ${formula} · ${darkText}`, `estimated incidents · ${darkText}`, darkText]);
    }

    row(1, [`reported to police · recorded ÷ ${fmtPct(s.recording)} recording`, "reported to police"],
      [{ v0: 0, v1: m.recorded, fill: color, title: `recorded: ${fmtInt(m.recorded)}` },
       { v0: m.recorded, v1: m.reported, fill: wash, title: `reported but not recorded: ${fmtInt(Math.round(m.reported - m.recorded))}` }],
      fmtInt(Math.round(m.reported)));
    row(2, ["recorded · SFPD incident rows, 2018–2025", "recorded"],
      [{ v0: 0, v1: m.recorded, fill: color, title: `recorded: ${fmtInt(m.recorded)}` }],
      fmtInt(m.recorded));
  }

  /* ----------------------------------------------------------------------
     4 · The whole view: shared scale, both charts, readout
     ---------------------------------------------------------------------- */

  function topOfFunnel(m) { return m.enforcement ? m.reported : m.incidents; }

  function draw() {
    if (!recordedCount) return;
    const mA = model(sides.a), mB = model(sides.b);
    // One shared linear scale: the same domain in both charts, so bars compare across sides.
    const plotW = Math.max(60, ($("svg.chart", sides.a.panel).clientWidth || 400) - 11);
    const x = d3.scaleLinear().domain([0, Math.max(topOfFunnel(mA), topOfFunnel(mB))]).nice().range([0, plotW]);
    drawSide(sides.a, x);
    drawSide(sides.b, x);
    readout(mA, mB);
  }

  function readout(mA, mB) {
    const A = sides.a.crime, B = sides.b.crime;
    const est = (m) => (m.enforcement ? "n/a" : fmtInt(Math.round(m.incidents)));
    const dark = (m) => (m.enforcement ? "n/a" : fmtPct(m.dark));
    $("#r-est-a").textContent = est(mA);
    $("#r-est-b").textContent = est(mB);
    $("#r-dark-a").textContent = dark(mA);
    $("#r-dark-b").textContent = dark(mB);

    // "By records: A > B. By estimate: B > A." (or "same order"), always with both names.
    const cmp = (va, vb) => (va > vb ? `<b>${A}</b> > <b>${B}</b>` : vb > va ? `<b>${B}</b> > <b>${A}</b>` : `<b>${A}</b> = <b>${B}</b>`);
    let sentence;
    if (A === B) {
      sentence = `Same crime on both sides — move the sliders to see how the estimate depends on the rates.`;
    } else {
      const byRecords = cmp(mA.recorded, mB.recorded);
      let byEstimate;
      if (mA.enforcement || mB.enforcement) {
        const who = [mA.enforcement ? A : null, mB.enforcement ? B : null].filter(Boolean).join(" and ");
        byEstimate = `not comparable — ${who} ${who.includes(" and ") ? "have" : "has"} no victim-reported incidents to estimate.`;
      } else {
        const sameOrder = Math.sign(mA.recorded - mB.recorded) === Math.sign(mA.incidents - mB.incidents);
        byEstimate = sameOrder ? "same order." : `${cmp(mA.incidents, mB.incidents)}.`;
      }
      sentence = `By records: ${byRecords}. By estimate: ${byEstimate}`;
    }
    $("#r-sentence").innerHTML = sentence;
  }

  /* ----------------------------------------------------------------------
     5 · Controls
     ---------------------------------------------------------------------- */

  // Reflect one side's state into its panel chrome: title, which sliders show, values, hint.
  function syncPanel(s) {
    const p = s.panel, enf = isEnforcement(s.crime);
    $("h2 .title", p).textContent = `${s.key.toUpperCase()} · ${s.crime}`;
    $("label.reporting", p).hidden = enf;
    $("label.enforcement", p).hidden = !enf;
    $("label.reporting input", p).value = Math.round(s.reporting * 100);
    $("label.reporting .val", p).textContent = fmtPct(s.reporting);
    $("label.enforcement input", p).value = s.intensity;
    $("label.enforcement .val", p).textContent = `${s.intensity.toFixed(2)}×`;
    $("label.recording input", p).value = Math.round(s.recording * 100);
    $("label.recording .val", p).textContent = fmtPct(s.recording);
    $(".hint", p).textContent = enf ? ENFORCEMENT_NOTE : `Reporting rate preset ${fmtPct(REPORTING[s.crime].rate)}: ${REPORTING[s.crime].note}.`;
  }

  // Choosing a crime resets that side's sliders to the presets.
  function setCrime(s, crime) {
    s.crime = crime;
    s.reporting = presetRate(crime);
    s.recording = 1;
    s.intensity = 1;
    syncPanel(s);
    draw();
  }

  function wireSide(s) {
    const sel = $(`#sel-${s.key}`);
    FOCUS.forEach((name) => sel.append(new Option(name, name, false, name === s.crime)));
    sel.addEventListener("change", () => setCrime(s, sel.value));
    const p = s.panel;
    $("label.reporting input", p).addEventListener("input", (e) => { s.reporting = +e.target.value / 100; syncPanel(s); draw(); });
    $("label.recording input", p).addEventListener("input", (e) => { s.recording = +e.target.value / 100; syncPanel(s); draw(); });
    $("label.enforcement input", p).addEventListener("input", (e) => { s.intensity = +e.target.value; syncPanel(s); draw(); });
    syncPanel(s);
  }

  wireSide(sides.a);
  wireSide(sides.b);
  window.addEventListener("resize", draw);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);

  // The frozen counts: {category: rows 2018–2025}, produced by tools/groundtruth/week1.py.
  fetch("data/week1.json")
    .then((r) => r.json())
    .then((d) => { recordedCount = d.by_category; draw(); })
    .catch((err) => { $("#r-sentence").textContent = `Could not load data/week1.json (${err.message}).`; });
})();
