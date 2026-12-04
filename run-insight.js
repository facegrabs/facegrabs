/* FaceGrabs insight engine. Deterministic rules only: what happened, what a point means, "Did you know?" overlays, guided investigations,
   device agreement, strength recipes. Every sentence is built from numbers computed in run-analysis.js / run-strength.js. */
(function (root) {
  var A = (typeof require !== "undefined" && typeof module !== "undefined") ? require("./run-analysis.js") : root.FGRun;
  var S = (typeof require !== "undefined" && typeof module !== "undefined") ? require("./run-strength.js") : root.FGRun.strength;
  var nan = NaN, isn = function (x) { return x === x && x !== Infinity && x !== -Infinity; };
  function fmtT(s) { if (!isn(s)) return "-"; s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return h ? h + ":" + String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0") : m + ":" + String(r).padStart(2, "0"); }
  function pace(s) { return isn(s) && s > 0 ? fmtT(s) : "-"; }
  function mean(a) { return A.mean(a); }
  function corr(x, y, i0, i1, step, mv) {
    var n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0; step = step || 3;
    for (var i = i0; i < i1; i += step) { if (mv && !mv[i]) continue; var a = x[i], b = y[i]; if (!isn(a) || !isn(b)) continue; n++; sx += a; sy += b; sxx += a * a; syy += b * b; sxy += a * b; }
    if (n < 30) return { r: 0, n: n }; var dx = n * sxx - sx * sx, dy = n * syy - sy * sy; if (dx < 1e-9 || dy < 1e-9) return { r: 0, n: n };
    return { r: (n * sxy - sx * sy) / Math.sqrt(dx * dy), n: n, slope: (n * sxy - sx * sy) / dx };
  }
  function thirds(run) { var m = run.tot.moving, a = 0, b = 0; while (a < run.n && run.mt[a] < m / 3) a++; b = a; while (b < run.n && run.mt[b] < 2 * m / 3) b++; return [0, a, b, run.n]; }
  function ctxOf(run, o) {
    o = o || {}; var pen = o.pen || 0, u = o.unit || 1000, mx = o.maxHr || A.guessMaxHr(run), rows = A.splits(run, u, { pen: pen });
    var c = { run: run, unit: u, uname: u > 1000 ? "mi" : "km", maxHr: mx, pen: pen, weather: o.weather || null, rows: rows, ctx: { pen: pen } };
    c.pc = A.pacing(run, rows, c.ctx); c.dc = A.decoupling(run, c.ctx); c.hl = A.hills(run, c.ctx); c.bests = A.bests(run, c.ctx); c.zones = A.zones(run, mx); c.th = thirds(run);
    c.T1 = A.rangeStats(run, c.th[0], c.th[1], c.ctx); c.T3 = A.rangeStats(run, c.th[2], c.th[3], c.ctx); c.all = A.rangeStats(run, 0, run.n, c.ctx);
    c.pm = function (s) { return pace(s * (c.unit / 1000)); }; return c;
  }
  function km(c, m) { var v = m / c.unit; return (Math.round(v * 10) / 10) + ""; }
  function kmr(c, r) { return c.uname + " " + r.k; }
  function span(c, a, b) { return a === b ? c.uname + " " + a : c.uname + " " + a + " to " + b; }
  function splitRange(c, i0, i1) { var r = c.rows.filter(function (x) { return x.i1 > i0 && x.i0 < i1; }); return r.length ? [r[0].k, r[r.length - 1].k] : null; }

  // ---------- "what happened" ----------
  function findings(c) {
    var fo = findings0(c); fo.forEach(function (f) { f.impact = impactFor(f.id, c); }); return fo;
  }
  function findings0(c) {
    var out = [], run = c.run, t = run.tot, R = c.rows, full = R.filter(function (r) { return r.full; });
    out.push({ id: "overview", text: (t.dist / c.unit).toFixed(2) + " " + c.uname + " in " + fmtT(t.moving) + " of moving time (average " + c.pm(c.all.pace) + " per " + c.uname + (t.stopped >= 10 ? ", " + fmtT(t.stopped) + " stopped and left out" : "") + ")." });
    var pc = c.pc;
    if (full.length >= 3) {
      if (pc.kind === "negative") out.push({ id: "pacing", text: "Negative split: the second half was " + Math.abs(Math.round((run.has.alt ? pc.pctGap : pc.pctActual) * 10) / 10) + "% faster than the first" + (run.has.alt ? " after adjusting for hills" : "") + ". Splits behind this: " + span(c, 1, Math.ceil(full.length / 2)) + " against " + span(c, Math.ceil(full.length / 2) + 1, full.length) + "." });
      else if (pc.kind === "positive") out.push({ id: "pacing", text: "Positive split: the second half was " + Math.round((run.has.alt ? pc.pctGap : pc.pctActual) * 10) / 10 + "% slower than the first" + (run.has.alt ? " after adjusting for hills" : "") + (pc.fadeKm ? ", and the slowing starts around " + c.uname + " " + pc.fadeKm : "") + "." });
      else out.push({ id: "pacing", text: "Even pacing: the two halves were within " + Math.round(Math.abs(run.has.alt ? pc.pctGap : pc.pctActual) * 10) / 10 + "% of each other. Split to split, pace varied by " + pc.cv.toFixed(1) + "%." });
    }
    if (c.dc) {
      var d = c.dc, w = d.hrDrift, hrs = splitRange(c, d.a.i0, d.b.i1);
      out.push({ id: "drift", text: "Heart rate averaged " + Math.round(d.a.hr) + " in the first half and " + Math.round(d.b.hr) + " in the second (" + (w >= 0 ? "up " : "down ") + Math.abs(w).toFixed(1) + "%), while grade-adjusted pace went from " + c.pm(d.a.gapPace) + " to " + c.pm(d.b.gapPace) + ". Efficiency (speed per heartbeat) changed by " + (-d.decoupling).toFixed(1) + "%" + (d.decoupling >= 5 ? ". Over 5% is often called aerobic decoupling: " + (c.weather && c.pen >= 0.015 ? "heat (" + Math.round(c.weather.temp) + " C) is a likely part of it, along with a fast start." : "a fast start, heat, hydration or building fatigue are the usual causes.") : (d.decoupling <= 3 ? " That is steady, a sign of solid aerobic fitness for this effort." : ".")) });
    }
    var T1 = c.T1, T3 = c.T3;
    if (isn(T1.cad) && isn(T3.cad) && T1.cad - T3.cad >= 3) out.push({ id: "cad", text: "Cadence fell " + Math.round(T1.cad - T3.cad) + " steps per minute from the first third (" + Math.round(T1.cad) + ") to the last third (" + Math.round(T3.cad) + "). Shorter, slower steps late in a run usually mean tired legs." });
    if (c.hl.climbs.length) { var cl = c.hl.climbs.slice().sort(function (a, b) { return b.gain - a.gain; })[0], sr = splitRange(c, cl.i0, cl.i1), hs = c.hl.summary; out.push({ id: "hills", text: c.hl.climbs.length + " climb" + (c.hl.climbs.length > 1 ? "s" : "") + ". The biggest rises " + Math.round(cl.gain) + " m over " + Math.round(cl.len) + " m (" + cl.grade.toFixed(1) + "%)" + (sr ? " in " + span(c, sr[0], sr[1]) : "") + ". On climbs you ran " + c.pm(hs.climbPace) + " per " + c.uname + ", which is worth " + c.pm(hs.climbGap) + " on the flat" + (isn(hs.climbHr) && isn(hs.flatHr) ? ", with heart rate " + Math.round(hs.climbHr) + " against " + Math.round(hs.flatHr) + " on the flat" : "") + "." }); }
    if (c.zones.reduce(function (a, b) { return a + b; }, 0) > 0) { var zt = c.zones, tot = zt.reduce(function (a, b) { return a + b; }, 0), best = zt.indexOf(Math.max.apply(null, zt)); out.push({ id: "zones", text: "Most time (" + Math.round(zt[best] / tot * 100) + "%) was in zone " + (best + 1) + ", using an estimated max heart rate of " + c.maxHr + " (editable)." }); }
    var bk = c.bests; var parts = []; ["1 km", "1 mile", "5 km"].forEach(function (k) { if (bk[k]) parts.push(k + " " + fmtT(bk[k].time)); }); if (parts.length) out.push({ id: "bests", text: "Best efforts inside this run: " + parts.join(", ") + "." });
    if (t.stops.length) out.push({ id: "stops", text: t.stops.length + " stop" + (t.stops.length > 1 ? "s" : "") + " (" + fmtT(t.stops.reduce(function (a, s) { return a + s.s; }, 0)) + " in all) were removed, so pace and splits use moving time." });
    if (c.weather) out.push({ id: "weather", text: "Weather at the start area: " + Math.round(c.weather.temp) + " C" + (isn(c.weather.dew) ? ", dew point " + Math.round(c.weather.dew) + " C" : "") + ". " + (c.pen >= 0.005 ? "Heat likely cost about " + (c.pen * 100).toFixed(1) + "%, so your heat-adjusted pace is " + c.pm(c.all.heatOnlyPace) + " against " + c.pm(c.all.pace) + " actual (an estimate)." : "That is mild, so no heat adjustment is applied.") });
    if (run.has.vo && isn(T1.gct) && isn(T3.gct) && T3.gct - T1.gct >= 5) out.push({ id: "gct", text: "Ground contact time rose from " + Math.round(T1.gct) + " ms to " + Math.round(T3.gct) + " ms by the last third, another sign of fatigue." });
    return out;
  }

  // ---------- "Did you know?" recipes (each: detect -> {s: strength >= 1 passes, text, view}) ----------
  function view(o) { return o; }
  var RUN_RECIPES = [
    { id: "cardiac-drift", name: "Cardiac drift", min: "HR up 5% or more, last third against first, with grade-adjusted pace within 3%", detect: function (c) { if (!c.run.has.hr) return null; var a = c.T1, b = c.T3; if (!(a.hr > 0 && b.hr > 0)) return null; var up = (b.hr / a.hr - 1) * 100, pd = Math.abs(b.gapPace / a.gapPace - 1) * 100; if (up < 5 || pd > 3) return null; return { s: up / 5, text: "Overlay HR with pace: your HR climbed " + up.toFixed(0) + "% (" + Math.round(a.hr) + " to " + Math.round(b.hr) + ") while pace stayed within " + pd.toFixed(1) + "%. That is cardiac drift.", view: view({ lanes: [["pace"], ["hr"]], scatter: ["pace", "hr"], A: [c.th[0], c.th[1]], B: [c.th[2], c.th[3]] }) }; } },
    { id: "ef-drop", name: "Efficiency drop", min: "Efficiency factor down 5% or more, second half against first", detect: function (c) { if (!c.dc || c.dc.decoupling < 5) return null; return { s: c.dc.decoupling / 5, text: "Your speed per heartbeat fell " + c.dc.decoupling.toFixed(1) + "% from the first half to the second. Compare the halves side by side.", view: view({ lanes: [["gap"], ["hr"]], A: [0, c.dc.mid], B: [c.dc.mid, c.run.n] }) }; } },
    { id: "cad-fatigue", name: "Cadence fade", min: "Cadence 4 spm or more lower in the last third, with pace not faster", detect: function (c) { var a = c.T1, b = c.T3; if (!(a.cad > 0 && b.cad > 0)) return null; var d = a.cad - b.cad; if (d < 4 || b.pace < a.pace * 0.99) return null; return { s: d / 4, text: "Your cadence fell " + Math.round(d) + " spm (" + Math.round(a.cad) + " to " + Math.round(b.cad) + ") by the last third. Overlay it with pace.", view: view({ lanes: [["cad"], ["pace"]], A: [c.th[0], c.th[1]], B: [c.th[2], c.th[3]] }) }; } },
    { id: "cad-climbs", name: "Cadence on climbs", min: "Cadence 5 spm or more lower on climbs over 4% than on flat, 200+ s of each", detect: function (c) { var r = c.run, cs = [0, 0], fs = [0, 0]; if (!r.has.cad || !r.has.alt) return null; for (var i = 0; i < r.n; i++) { if (!r.mv[i] || !(r.cad[i] > 100)) continue; if (r.gr[i] >= 0.04) { cs[0] += r.cad[i]; cs[1]++; } else if (Math.abs(r.gr[i]) < 0.015) { fs[0] += r.cad[i]; fs[1]++; } } if (cs[1] < 200 || fs[1] < 200) return null; var d = fs[0] / fs[1] - cs[0] / cs[1]; if (d < 5) return null; return { s: d / 5, text: "Your cadence drops " + Math.round(d) + " spm on climbs over 4%. Try shorter, quicker steps uphill.", view: view({ scatter: ["grade", "cad"], lanes: [["cad"], ["alt"]] }) }; } },
    { id: "stride-climbs", name: "Shorter stride on climbs", min: "Step length 8% or more shorter on climbs, cadence within 3 spm", detect: function (c) { var r = c.run; if (!r.has.cad || !r.has.alt) return null; var cl = [0, 0, 0], fl = [0, 0, 0]; for (var i = 0; i < r.n; i++) { if (!r.mv[i] || !(r.cad[i] > 100)) continue; var st = r.spd[i] * 60 / r.cad[i]; if (r.gr[i] >= 0.04) { cl[0] += st; cl[1] += r.cad[i]; cl[2]++; } else if (Math.abs(r.gr[i]) < 0.015) { fl[0] += st; fl[1] += r.cad[i]; fl[2]++; } } if (cl[2] < 200 || fl[2] < 200) return null; var d = (cl[0] / cl[2]) / (fl[0] / fl[2]) - 1, dc = cl[1] / cl[2] - fl[1] / fl[2]; if (d > -0.08 || dc < -3) return null; return { s: -d / 0.08, text: "On climbs your stride shortens by " + Math.round(-d * 100) + "% while cadence holds: you shorten your stride instead of slowing down.", view: view({ scatter: ["grade", "sl"], lanes: [["sl"], ["alt"]] }) }; } },
    { id: "climb-hr", name: "Climb heart rate cost", min: "HR on climbs 8 bpm or more above flat running", detect: function (c) { var h = c.hl.summary; if (!h || !isn(h.climbHr) || !isn(h.flatHr) || h.climbSecs < 90) return null; var d = h.climbHr - h.flatHr; if (d < 8) return null; var cl = c.hl.climbs.slice().sort(function (a, b) { return b.gain - a.gain; })[0]; return { s: d / 8, text: "Climbs cost you " + Math.round(d) + " bpm more than flat running (" + Math.round(h.climbHr) + " against " + Math.round(h.flatHr) + "). See the biggest climb.", view: view({ lanes: [["hr"], ["alt"]], A: [cl.i0, cl.i1] }) }; } },
    { id: "fade-point", name: "Fade point", min: "A split where grade-adjusted pace stays 3% or more slower than your early baseline", detect: function (c) { if (!c.pc.fadeKm) return null; var k = c.pc.fadeKm, f = c.rows.filter(function (r) { return r.full; }), last = f[f.length - 1]; var row = c.rows[k - 1]; var slow = (mean(f.slice(k - 1).map(function (r) { return r.gapPace; })) / c.pc.base - 1) * 100; return { s: slow / 4, text: "Your fade starts around " + c.uname + " " + k + ": from there pace averages " + slow.toFixed(0) + "% slower than your early baseline.", view: view({ lanes: [["gap"], ["hr"]], A: [c.rows[1].i0, row.i0], B: [row.i0, c.run.n] }) }; } },
    { id: "fast-start", name: "Fast start", min: "First split 5% or more faster than the median of splits 2 to 4", detect: function (c) { var f = c.rows.filter(function (r) { return r.full; }); if (f.length < 5) return null; var med = f.slice(1, 4).map(function (r) { return r.gapPace; }).sort()[1], d = (1 - f[0].gapPace / med) * 100; if (d < 5) return null; return { s: d / 5, text: "You opened " + d.toFixed(0) + "% faster than your next few " + c.uname + "s (" + c.pm(f[0].gapPace) + " against " + c.pm(med) + ").", view: view({ lanes: [["pace"], ["hr"]], A: [f[0].i0, f[0].i1] }) }; } },
    { id: "negative", name: "Strong negative split", min: "Second half 3% or more faster (grade adjusted)", detect: function (c) { var p = c.pc; var v = c.run.has.alt ? p.pctGap : p.pctActual; if (v > -3) return null; return { s: -v / 3, text: "You ran the second half " + (-v).toFixed(1) + "% faster than the first. Compare the halves.", view: view({ lanes: [["gap"], ["hr"]], A: [0, p.firstHalf.i1], B: [p.secondHalf.i0, c.run.n] }) }; } },
    { id: "heat", name: "Heat cost", min: "Heat adjustment of 1.5% or more (needs the weather lookup)", detect: function (c) { if (!c.weather || c.pen < 0.015) return null; return { s: c.pen / 0.015, text: "It was " + Math.round(c.weather.temp) + " C. Heat probably cost you about " + (c.pen * 100).toFixed(1) + "%, so your heat-adjusted pace is " + c.pm(c.all.heatOnlyPace) + ".", view: view({ paceMode: "heat", lanes: [["pace"], ["hr"]] }) }; } },
    { id: "gray-zone", name: "Gray zone", min: "45% or more of moving time in zone 3", detect: function (c) { var z = c.zones, t = z.reduce(function (a, b) { return a + b; }, 0); if (!t) return null; var s = z[2] / t * 100; if (s < 45) return null; return { s: s / 45, text: s.toFixed(0) + "% of your run was in zone 3, the middle gear that is hard to recover from yet not hard enough for the biggest gains.", view: view({ lanes: [["hr"], ["pace"]], zones: true }) }; } },
    { id: "stops", name: "Stopped time", min: "Stops of 60 s or more in all, or 3% of elapsed time", detect: function (c) { var t = c.run.tot, st = t.stops.reduce(function (a, s) { return a + s.s; }, 0); if (st < 60 && st < 0.03 * t.elapsed) return null; return { s: Math.max(st / 60, st / (0.03 * t.elapsed)), text: t.stops.length + " stops added up to " + fmtT(st) + ". They are left out of pace, but they still cool your HR and lengthen the day.", view: view({ x: "t", lanes: [["pace"], ["hr"]] }) }; } },
    { id: "hidden-best", name: "Fastest kilometre", min: "Best 1 km at least 6% faster than the whole-run pace, in a run of 5 km or more", detect: function (c) { var b = c.bests["1 km"]; if (!b || c.run.tot.dist < 5000) return null; var d = (1 - b.pace / c.all.pace) * 100; if (d < 6) return null; return { s: d / 6, text: "Your fastest 1 km (" + fmtT(b.time) + ") was " + d.toFixed(0) + "% quicker than your pace for the whole run, starting at " + (b.d0 / c.unit).toFixed(1) + " " + c.uname + ".", view: view({ lanes: [["pace"], ["hr"]], A: [b.i0, b.i1] }) }; } },
    { id: "gct-rise", name: "Ground contact rise", min: "Ground contact time 4% or more longer in the last third", detect: function (c) { var a = c.T1.gct, b = c.T3.gct; if (!(a > 0 && b > 0)) return null; var d = (b / a - 1) * 100; if (d < 4) return null; return { s: d / 4, text: "Ground contact time grew " + d.toFixed(0) + "% (" + Math.round(a) + " to " + Math.round(b) + " ms): your feet stay down longer as you tire.", view: view({ lanes: [["gct"], ["pace"]], A: [c.th[0], c.th[1]], B: [c.th[2], c.th[3]] }) }; } },
    { id: "vo-rise", name: "Bounce rise", min: "Vertical oscillation 6% or more higher in the last third", detect: function (c) { var a = c.T1.vo, b = c.T3.vo; if (!(a > 0 && b > 0)) return null; var d = (b / a - 1) * 100; if (d < 6) return null; return { s: d / 6, text: "You bounced " + d.toFixed(0) + "% more vertically late in the run (" + a.toFixed(0) + " to " + b.toFixed(0) + " mm), wasted motion that tends to show up with fatigue.", view: view({ lanes: [["vo"], ["pace"]], A: [c.th[0], c.th[1]], B: [c.th[2], c.th[3]] }) }; } },
    { id: "resp-rise", name: "Breathing climb", min: "Respiration 12% or more higher in the last third with pace within 3%", detect: function (c) { var r = c.run; if (!r.has.resp) return null; var a = A.rangeStats(r, c.th[0], c.th[1], c.ctx), b = A.rangeStats(r, c.th[2], c.th[3], c.ctx); var ra = mean(Array.prototype.slice.call(r.resp, c.th[0], c.th[1])), rb = mean(Array.prototype.slice.call(r.resp, c.th[2], c.th[3])); if (!(ra > 0 && rb > 0)) return null; var d = (rb / ra - 1) * 100, pd = Math.abs(b.gapPace / a.gapPace - 1) * 100; if (d < 12 || pd > 3) return null; return { s: d / 12, text: "Your breathing rate rose " + d.toFixed(0) + "% (" + ra.toFixed(0) + " to " + rb.toFixed(0) + " breaths a minute) at the same pace.", view: view({ lanes: [["resp"], ["hr"]] }) }; } },
    { id: "resp-grade", name: "Breathing and hills", min: "Correlation of respiration with grade of 0.4 or more", detect: function (c) { var r = c.run; if (!r.has.resp || !r.has.alt) return null; var rs = A.ma(r.resp, 7, r.mv), gs = A.ma(r.gr, 7, r.mv), k = corr(gs, rs, 0, r.n, 3, r.mv); if (k.r < 0.4 || k.n < 200) return null; return { s: k.r / 0.4, text: "Your breathing follows the hills: about " + (k.slope * 0.05).toFixed(1) + " more breaths a minute for every 5% of climb (correlation " + k.r.toFixed(2) + ").", view: view({ scatter: ["grade", "resp"], lanes: [["resp"], ["alt"]] }) }; } },
    { id: "finish-kick", name: "Finish kick", min: "Last split 4% or more faster than the three before", detect: function (c) { var f = c.rows.filter(function (r) { return r.full; }); if (f.length < 5) return null; var l = f[f.length - 1], p = mean(f.slice(-4, -1).map(function (r) { return r.gapPace; })), d = (1 - l.gapPace / p) * 100; if (d < 4) return null; return { s: d / 4, text: "You finished " + d.toFixed(0) + "% faster than the " + c.uname + "s before, with plenty left.", view: view({ lanes: [["pace"], ["hr"]], A: [l.i0, l.i1] }) }; } },
    { id: "uneven", name: "Uneven splits", min: "Split-to-split variation of 5% or more", detect: function (c) { if (c.rows.length < 5 || !isn(c.pc.cv) || c.pc.cv < 5) return null; return { s: c.pc.cv / 5, text: "Your splits wandered by " + c.pc.cv.toFixed(1) + "%. Steadier pacing usually saves energy.", view: view({ lanes: [["gap"], ["hr"]], splits: true }) }; } },
    { id: "same-pace-hr", name: "Same pace, higher HR", min: "First 3 and last 3 splits within 2% in pace, HR 6 bpm or more higher", detect: function (c) { var f = c.rows.filter(function (r) { return r.full; }); if (f.length < 7 || !c.run.has.hr) return null; var a = f.slice(0, 3), b = f.slice(-3), pa = mean(a.map(function (r) { return r.gapPace; })), pb = mean(b.map(function (r) { return r.gapPace; })), ha = mean(a.map(function (r) { return r.hr; })), hb = mean(b.map(function (r) { return r.hr; })); if (!(ha > 0 && hb > 0) || Math.abs(pb / pa - 1) > 0.02 || hb - ha < 6) return null; return { s: (hb - ha) / 6, text: "Compare " + span(c, 1, 3) + " against " + span(c, f.length - 2, f.length) + ": same pace, " + Math.round(hb - ha) + " bpm higher.", view: view({ lanes: [["pace"], ["hr"]], A: [a[0].i0, a[2].i1], B: [b[0].i0, b[2].i1] }) }; } },
    { id: "power-hr", name: "Power per heartbeat", min: "Power-to-HR efficiency down 5% or more, last third against first", detect: function (c) { var r = c.run; var ok = false; for (var i = 0; i < r.n; i += 50) if (r.pw && r.pw[i] > 0) ok = true; return null; } },
    { id: "hr-lag-recovery", name: "Quick recovery after stops", min: "HR falls 12 bpm or more within 15 s of a stop of 10 s or more", detect: function (c) { var r = c.run, best = null; if (!r.has.hr) return null; r.tot.stops.forEach(function (s) { if (s.s < 10 || s.i0 < 5) return; var a = r.hr[s.i0 - 1], b = r.hr[Math.min(r.n - 1, s.i0 + 15)]; if (a > 0 && b > 0 && a - b >= 12 && (!best || a - b > best.d)) best = { d: a - b, i0: s.i0, i1: s.i0 + 20, a: a, b: b }; }); if (!best) return null; return { s: best.d / 12, text: "After a stop your HR dropped " + Math.round(best.d) + " bpm in 15 s (" + Math.round(best.a) + " to " + Math.round(best.b) + "), a sign of good recovery.", view: view({ lanes: [["hr"], ["pace"]], A: [Math.max(0, best.i0 - 30), best.i1 + 30] }) }; } }
  ];
  var STRENGTH_RECIPES = [
    { id: "s-long-rests", name: "Rests past ready", min: "3 or more rests with HR below the floor for 30 s or longer", detect: function (c) { var a = c.sa; if (!a || a.tooLong.length < 3) return null; var w = a.tooLong.reduce(function (x, r) { return x + r.below; }, 0); return { s: a.tooLong.length / 3, text: a.tooLong.length + " of " + a.rests.length + " rests ran past the point your HR was ready, " + Math.round(w) + " s below " + a.floor + " bpm in total.", view: view({ strength: "rests" }) }; } },
    { id: "s-rest-growth", name: "Rests growing", min: "Rests 25% or more longer in the second half, by 10 s or more", detect: function (c) { var a = c.sa; if (!a || !isn(a.restGrowth) || a.restGrowth < 25 || a.restLast - a.restFirst < 10) return null; return { s: a.restGrowth / 25, text: "Your rests grew " + Math.round(a.restGrowth) + "% in the second half, from " + fmtT(a.restFirst) + " to " + fmtT(a.restLast) + ".", view: view({ strength: "rests" }) }; } },
    { id: "s-recovery-slow", name: "Recovery slowing", min: "HR drop in the first 30 s of rest 3 bpm or more smaller late than early", detect: function (c) { var a = c.sa; if (!a || !a.slow || a.slow.diff > -3) return null; return { s: -a.slow.diff / 3, text: "Your HR recovery slowed: it fell " + Math.round(a.slow.first) + " bpm in the first 30 s of early rests and " + Math.round(a.slow.last) + " bpm late.", view: view({ strength: "recovery" }) }; } },
    { id: "s-early-start", name: "Started before recovery", min: "2 or more efforts started with HR above the halfway point to the peak", detect: function (c) { var a = c.sa; if (!a || a.early.length < 2) return null; return { s: a.early.length / 2, text: a.early.length + " times you started the next effort before HR came down.", view: view({ strength: "rests" }) }; } },
    { id: "s-rest-vs-peak", name: "Rest length against next effort", min: "At least 6 rests, correlation of 0.5 or more, next peak 4% or more lower after longer rests", detect: function (c) { var a = c.sa; if (!a || a.rests.length < 6) return null; var L = a.rests.map(function (r) { return r.len; }), P = a.rests.map(function (r) { return r.before.peak; }), n = L.length, ml = mean(L), mp = mean(P), sxy = 0, sxx = 0, syy = 0; for (var i = 0; i < n; i++) { sxy += (L[i] - ml) * (P[i] - mp); sxx += (L[i] - ml) * (L[i] - ml); syy += (P[i] - mp) * (P[i] - mp); } var r = sxy / Math.sqrt(sxx * syy), med = L.slice().sort(function (x, y) { return x - y; })[Math.floor(n / 2)], lo = [], hi = []; a.rests.forEach(function (x) { (x.len > med ? hi : lo).push(x.before.peak); }); var d = (mean(hi) / mean(lo) - 1) * 100; if (!(r <= -0.5) || d > -4) return null; return { s: -r / 0.5, text: "When your rests go past " + fmtT(med) + ", the next effort's peak HR is " + Math.abs(d).toFixed(0) + "% lower (" + Math.round(mean(hi)) + " against " + Math.round(mean(lo)) + " bpm). Shorter rests keep the work harder.", view: view({ strength: "rests" }) }; } },
    { id: "s-density", name: "Low density", min: "Work is under 20% of the session", detect: function (c) { var a = c.sa; if (!a || a.nEfforts < 4 || a.density >= 0.2) return null; return { s: 0.2 / a.density, text: "Only " + Math.round(a.density * 100) + "% of your session was work. Tighter rests would pack in more.", view: view({ strength: "rests" }) }; } }
  ];
  var CROSS_RECIPES = [
    { id: "x-fitness-trend", name: "Fitness trend on the same route", min: "Two runs starting within 150 m with distances within 10%, efficiency changed by 3% or more", detect: function (c, o) { if (!o) return null; var a = c, b = o; if (Math.abs(a.run.tot.dist / b.run.tot.dist - 1) > 0.1) return null; var d = (a.all.ef / b.all.ef - 1) * 100; if (!isn(d) || Math.abs(d) < 3) return null; return { s: Math.abs(d) / 3, text: "Against your other run on this route, speed per heartbeat is " + (d > 0 ? "up " : "down ") + Math.abs(d).toFixed(0) + "% (" + c.pm(c.all.pace) + " at " + Math.round(c.all.hr) + " bpm, against " + c.pm(b.all.pace) + " at " + Math.round(b.all.hr) + " bpm).", view: view({ compare: true }) }; } },
    { id: "x-rest-trend", name: "Rest length trend", min: "Average rest 20% or more different from the other session", detect: function (c, o) { if (!c.sa || !o || !o.sa) return null; var d = (c.sa.avgRest / o.sa.avgRest - 1) * 100; if (!isn(d) || Math.abs(d) < 20) return null; return { s: Math.abs(d) / 20, text: "Your average rest is " + fmtT(c.sa.avgRest) + " here against " + fmtT(o.sa.avgRest) + " in the other session (" + (d > 0 ? "up " : "down ") + Math.abs(d).toFixed(0) + "%).", view: view({ compare: true }) }; } }
  ];
  function discover(c, other, max) {
    var list = c.sa ? STRENGTH_RECIPES : RUN_RECIPES, out = [];
    list.concat(other ? CROSS_RECIPES : []).forEach(function (r) { var d; try { d = r.detect(c, other); } catch (e) { d = null; } if (d && d.s >= 1) out.push({ id: r.id, name: r.name, s: d.s, text: d.text, view: d.view, impact: impactFor(r.id, c, other) }); });
    out.sort(function (a, b) { return b.s - a.s; }); return out.slice(0, max || 3);
  }

  // ---------- "What does this mean?" ----------
  var LABEL = { pace: "Pace", gap: "Grade-adjusted pace", heat: "Heat-adjusted pace", hr: "Heart rate", cad: "Cadence", alt: "Elevation", grade: "Grade", resp: "Breathing rate", gct: "Ground contact", vo: "Bounce", vr: "Vertical ratio", sl: "Step length", spd: "Speed" };
  function meaning(c, key, i0, i1) {
    var run = c.run, st = A.rangeStats(run, i0, i1, c.ctx), whole = c.all, T1 = c.T1, T3 = c.T3, lines = [], mid = (i0 + i1) / 2, late = mid > c.th[2], early = mid < c.th[1], pm = c.pm;
    var where = i1 - i0 > 20 ? "In this stretch" : "Here";
    switch (key) {
      case "pace": case "gap": case "heat": lines.push(where + " you ran " + pm(st.pace) + " per " + c.uname + (isn(st.gapPace) && Math.abs(st.gapPace / st.pace - 1) > 0.03 ? ", which is worth " + pm(st.gapPace) + " on the flat" : "") + ", against " + pm(whole.pace) + " for the whole run." + (st.gain - st.loss > 3 ? " The ground was rising here, so slower is expected." : (st.net < -3 ? " The ground was falling here, so faster is expected." : "")));
        if (isn(st.hr) && isn(whole.hr)) lines.push("Heart rate was " + Math.round(st.hr) + ", " + (st.hr >= whole.hr ? Math.round(st.hr - whole.hr) + " above" : Math.round(whole.hr - st.hr) + " below") + " your average."); break;
      case "hr": lines.push("Heart rate " + Math.round(st.hr) + " here is zone " + (A.zoneOf(st.hr, c.maxHr) + 1) + " (" + Math.round(st.hr / c.maxHr * 100) + "% of the max you set), against " + Math.round(whole.hr) + " for the run.");
        if (c.dc && late && c.dc.hrDrift > 3) lines.push("Late in the run HR is " + c.dc.hrDrift.toFixed(0) + "% higher than in the first half for similar effort, which is normal drift from heat, fatigue and fluid loss."); else if (early) lines.push("Early in a run HR takes a few minutes to settle, so a lower number here is normal."); break;
      case "cad": lines.push("Cadence " + Math.round(st.cad) + " here" + (isn(T1.cad) ? ", against " + Math.round(T1.cad) + " in the first third and " + Math.round(T3.cad) + " in the last" : "") + ".");
        if (isn(T1.cad) && st.cad < T1.cad - 3) lines.push("Shorter, slower steps usually mean tired legs, a climb, or an easier pace. Check pace and grade to tell which."); else lines.push("Around 170 to 185 is common for steady running. Yours is a personal number: what matters is how it changes."); break;
      case "alt": lines.push("Elevation " + Math.round(run.altS[Math.round(mid)]) + " m. " + (st.gain > 3 || st.loss > 3 ? "This stretch climbs " + Math.round(st.gain) + " m and drops " + Math.round(st.loss) + " m." : "This stretch is flat.")); break;
      case "grade": lines.push("Grade " + (run.gr[Math.round(mid)] * 100).toFixed(1) + "%. Every 1% of climb costs about 3 to 4% of pace at the same effort, which is why grade-adjusted pace is shown."); break;
      case "resp": var rr = mean(Array.prototype.slice.call(run.resp, i0, i1)), rw = mean(Array.prototype.slice.call(run.resp)); lines.push("Breathing rate " + rr.toFixed(0) + " per minute here against " + rw.toFixed(0) + " for the run. It climbs with effort, so compare it with pace, grade and HR."); break;
      case "gct": lines.push("Ground contact " + Math.round(st.gct) + " ms. Shorter contact usually goes with a quicker, springier stride, and it tends to lengthen as you tire."); break;
      case "vo": lines.push("Bounce " + st.vo.toFixed(0) + " mm. Less up-and-down for the same speed usually means a more efficient stride."); break;
      case "vr": lines.push("Vertical ratio " + st.vr.toFixed(1) + "%: bounce compared with step length. Lower is generally more efficient."); break;
      case "sl": lines.push("Step length " + Math.round(st.stride * 1000) + " mm. Speed is cadence times step length, so you can see which one you change when pace changes."); break;
      default: lines.push("From " + (st.d0 / c.unit).toFixed(2) + " to " + (st.d1 / c.unit).toFixed(2) + " " + c.uname + ": " + pm(st.pace) + " per " + c.uname + ", HR " + Math.round(st.hr) + ", cadence " + Math.round(st.cad) + ".");
    }
    return lines;
  }

  // ---------- guided investigations ----------
  var MET = { resp: { name: "breathing rate", sd: 1.5 }, hr: { name: "heart rate", sd: 3 }, cad: { name: "cadence", sd: 2 }, spd: { name: "pace", sd: 0.25 }, pw: { name: "power", sd: 15 }, gct: { name: "ground contact time", sd: 8 }, vr: { name: "vertical ratio", sd: 0.3 }, sl: { name: "step length", sd: 40 } };
  function series(run, k) { if (k === "sl") { var o = new Float64Array(run.n); for (var i = 0; i < run.n; i++) o[i] = run.cad[i] > 100 ? run.spd[i] * 60 / run.cad[i] * 1000 : nan; return o; } return run[k]; }
  function findAnomalies(c) {
    var run = c.run, out = []; var keys = ["resp", "hr", "cad", "spd", "pw", "gct", "vr", "sl"];
    keys.forEach(function (k) {
      var raw = series(run, k); if (!raw) return; var ok = 0; for (var i = 0; i < run.n; i += 20) if (isn(raw[i]) && raw[i] > 0) ok++; if (ok < 30) return;
      var sm = A.ma(raw, 5, run.mv), vals = []; for (i = 0; i < run.n; i++) if (run.mv[i] && isn(sm[i]) && i > 90) vals.push(sm[i]); if (vals.length < 300) return;
      vals.sort(function (a, b) { return a - b; }); var med = vals[vals.length >> 1], dev = vals.map(function (v) { return Math.abs(v - med); }).sort(function (a, b) { return a - b; }), sig = Math.max(1.4826 * dev[dev.length >> 1], MET[k].sd);
      for (i = 90; i < run.n;) { if (run.mv[i] && isn(sm[i]) && Math.abs(sm[i] - med) > 2.5 * sig) { var j = i, sgn = Math.sign(sm[i] - med), gap = 0; while (j < run.n && gap < 6) { if (run.mv[j] && isn(sm[j]) && Math.sign(sm[j] - med) === sgn && Math.abs(sm[j] - med) > 2 * sig) gap = 0; else gap++; j++; } j -= gap; if (j - i >= 30) { var pk = 0, ar = 0; for (var q = i; q < j; q++) { var z = Math.abs(sm[q] - med) / sig; ar += z; if (z > pk) pk = z; } out.push({ key: k, name: MET[k].name, i0: i, i1: j, sign: sgn, med: med, sig: sig, peak: pk, area: ar, mean: mean(Array.prototype.slice.call(sm, i, j)) }); } i = j + 1; } else i++; }
    });
    out.sort(function (a, b) { return b.area - a.area; }); var chosen = []; out.forEach(function (a) { if (chosen.length < 2 && !chosen.some(function (b) { return b.key === a.key; })) chosen.push(a); }); return chosen;
  }
  function explainers(c, an) {
    var run = c.run, n = run.n, ex = [];
    ex.push({ id: "alt", name: "altitude", arr: A.ma(run.altS, 7, run.mv), unit: "m" });
    ex.push({ id: "grade", name: "grade", arr: A.ma(run.gr, 7, run.mv), unit: "" });
    var s8 = A.ma(run.spd, 4, run.mv), s60 = A.ma(run.spd, 30, run.mv), sg = new Float64Array(n); for (var i = 0; i < n; i++) sg[i] = s8[i] - s60[i];
    if (an.key !== "spd") ex.push({ id: "surge", name: "a pace surge", arr: sg, unit: "" });
    var tm = new Float64Array(n); for (i = 0; i < n; i++) tm[i] = i; ex.push({ id: "time", name: "time into the run", arr: tm, unit: "" });
    if (c.weather && c.weather.temp >= 18) ex.push({ id: "heat", name: "heat (" + Math.round(c.weather.temp) + " C)", arr: tm, unit: "", heat: true });
    if (an.key !== "hr" && run.has.hr) ex.push({ id: "hr", name: "heart rate", arr: A.ma(run.hr, 7, run.mv), unit: "" });
    return ex;
  }
  function testExplainer(c, an, ex) {
    var run = c.run, m = A.ma(series(run, an.key), 7, run.mv), r0 = Math.max(0, an.i0 - 60), r1 = Math.min(run.n, an.i1 + 5), best = 0, bl = 0, i;
    var rg = corr(ex.arr, m, 90, run.n, 4, run.mv).r;
    for (var lag = 0; lag <= 20; lag += 4) { var sh = new Float64Array(run.n); for (i = lag; i < run.n; i++) sh[i] = ex.arr[i - lag]; var r = corr(sh, m, Math.max(90, r0), r1, 2, run.mv).r; if (Math.abs(r) > Math.abs(best)) { best = r; bl = lag; } }
    var inn = [], out = []; for (i = 90; i < run.n; i++) { if (!run.mv[i] || !isn(ex.arr[i])) continue; (i >= an.i0 && i < an.i1 ? inn : out).push(ex.arr[i]); }
    var mo = mean(out), so = Math.sqrt(mean(out.map(function (v) { return (v - mo) * (v - mo); }))) || 1, d = (mean(inn) - mo) / so;
    var str = ex.id === "time" ? Math.min(1, Math.abs(rg) * 1.1) : ex.heat ? Math.min(1, Math.abs(rg) * 0.9) : Math.min(1, 0.4 * Math.abs(best) + 0.6 * Math.min(1, Math.abs(d) / 1.2));
    if (ex.id === "time" && an.i1 - an.i0 < 0.25 * run.n && Math.abs(rg) < 0.6) str *= 0.6;       // a short event is not a whole-run trend
    return { id: ex.id, name: ex.name, strength: str, label: str >= 0.55 ? "strongly" : str >= 0.35 ? "moderately" : "weakly", r: rg, rLag: best, lag: bl, arr: ex.arr, exId: ex.id, d: d, key2: ex.id === "alt" ? "alt" : ex.id === "grade" ? "grade" : ex.id === "hr" ? "hr" : ex.id === "surge" ? "spd" : null, up: d > 0 };
  }
  function investigate(c) {
    var out = [];
    findAnomalies(c).forEach(function (an) {
      var tests = explainers(c, an).map(function (ex) { return testExplainer(c, an, ex); }), best = tests.slice().sort(function (a, b) { return b.strength - a.strength; })[0];
      var when = (c.run.d[an.i0] / c.unit).toFixed(1) + " to " + (c.run.d[an.i1] / c.unit).toFixed(1) + " " + c.uname, hi = an.sign > 0;
      var notice = (hi ? "Your " + an.name + " was high" : "Your " + an.name + " was low") + " from " + when + " (" + (an.key === "spd" ? c.pm(1000 / an.mean) : an.mean.toFixed(an.key === "vr" ? 1 : 0)) + " against a usual " + (an.key === "spd" ? c.pm(1000 / an.med) : an.med.toFixed(an.key === "vr" ? 1 : 0)) + "). Let's test what might explain it.";
      var concl = best.strength >= 0.35 ? "Best fit: " + best.name + " (" + best.label + ", confidence " + (best.strength >= 0.55 ? "high" : "medium") + "). " + (best.id === "time" ? "It built up across the run rather than starting suddenly, which points to fatigue, heat or fluid." : best.id === "heat" ? "It crept up with time on a warm day." : best.id === "alt" || best.id === "grade" ? "It lines up with the terrain." : best.id === "surge" ? "It followed a change of pace." : "It moved together with heart rate.") : "No clear cause in this run's data. None of the candidates lined up strongly, so this may just be natural variation or something the watch cannot see.";
      an.m = A.ma(series(c.run, an.key), 7, c.run.mv); out.push({ an: an, notice: notice, tests: tests, best: best.strength >= 0.35 ? best : null, conclusion: concl });
    });
    return out;
  }

  // ---------- several devices from the same session ----------
  var DEV = { hr: { name: "Heart rate", thr: 10, tol: 5, unit: "bpm" }, cad: { name: "Cadence", thr: 12, tol: 5, unit: "spm" }, spd: { name: "Speed", thr: 0.6, tol: 0.3, unit: "m/s" }, alt: { name: "Elevation", thr: 8, tol: 3, unit: "m" }, resp: { name: "Breathing", thr: 5, tol: 3, unit: "per min" } };
  function agree(base, other, offset, minRun) {      // base, other: prepared runs. offset seconds added to other's clock.
    minRun = minRun || 20; var res = { zones: [], metrics: {} }, nb = base.n;
    function at(run, t) { var i = Math.round(t - run.t0 - offset * (run === other ? 1 : 0)); return i >= 0 && i < run.n ? i : -1; }
    Object.keys(DEV).forEach(function (k) {
      var D = DEV[k], diffs = [], within = 0, cnt = 0, sum = 0, abs = 0, zs = [], cur = null;
      for (var i = 0; i < nb; i++) { var t = base.t0 + i, j = Math.round(t - other.t0 - offset); if (j < 0 || j >= other.n) continue; var a = base[k][i], b = other[k][j]; if (!isn(a) || !isn(b) || !(base.mv[i] || k === "alt")) continue; var d = b - a; cnt++; sum += d; abs += Math.abs(d); if (Math.abs(d) <= D.tol) within++;
        if (Math.abs(d) > D.thr) { if (!cur) cur = { i0: i, i1: i, s: 0, sum: 0 }; cur.i1 = i; cur.s++; cur.sum += d; } else if (cur && i - cur.i1 > 4) { if (cur.s >= minRun) zs.push(cur); cur = null; } }
      if (cur && cur.s >= minRun) zs.push(cur);
      if (cnt > 60) { res.metrics[k] = { name: D.name, unit: D.unit, n: cnt, mean: sum / cnt, mad: abs / cnt, within: within / cnt * 100, tol: D.tol }; zs.forEach(function (z) { res.zones.push({ key: k, name: D.name, i0: z.i0, i1: z.i1, s: z.s, mean: z.sum / z.s, thr: D.thr, unit: D.unit }); }); }
    });
    ["hr", "cad"].forEach(function (k) {      // dropouts: base has a reading, the other device has none for 20 s or more
      var cur = null, miss = 0; if (!other.has[k]) return;
      for (var i = 0; i < nb; i++) { var j = Math.round(base.t0 + i - other.t0 - offset); if (j < 0 || j >= other.n) continue; var a = base[k][i], b = other[k][j], gone = isn(a) && a > 0 && base.mv[i] && !isn(b);
        if (gone) { miss++; if (!cur) cur = { i0: i, i1: i, s: 0 }; cur.i1 = i; cur.s++; } else if (cur && i - cur.i1 > 4) { if (cur.s >= minRun) res.zones.push({ key: k, name: DEV[k].name + " dropout", i0: cur.i0, i1: cur.i1, s: cur.s, mean: 0, thr: 0, unit: "none", dropout: true }); cur = null; } }
      if (cur && cur.s >= minRun) res.zones.push({ key: k, name: DEV[k].name + " dropout", i0: cur.i0, i1: cur.i1, s: cur.s, mean: 0, thr: 0, unit: "none", dropout: true });
      if (res.metrics[k]) res.metrics[k].missing = miss;
    });
    if (base.has.gps && other.has.gps) {      // position difference
      var cnt2 = 0, within2 = 0, sum2 = 0, cur2 = null, zs2 = [];
      for (var i2 = 0; i2 < nb; i2 += 1) { var t2 = base.t0 + i2, j2 = Math.round(t2 - other.t0 - offset); if (j2 < 0 || j2 >= other.n || !isn(base.lat[i2]) || !isn(other.lat[j2])) continue; var dm = Math.sqrt(Math.pow((base.lat[i2] - other.lat[j2]) * 110574, 2) + Math.pow((base.lon[i2] - other.lon[j2]) * 111320 * Math.cos(base.lat[i2] * Math.PI / 180), 2)); cnt2++; sum2 += dm; if (dm <= 10) within2++;
        if (dm > 15) { if (!cur2) cur2 = { i0: i2, i1: i2, s: 0, sum: 0 }; cur2.i1 = i2; cur2.s++; cur2.sum += dm; } else if (cur2 && i2 - cur2.i1 > 4) { if (cur2.s >= 10) zs2.push(cur2); cur2 = null; } }
      if (cur2 && cur2.s >= 10) zs2.push(cur2);
      if (cnt2 > 60) { res.metrics.gps = { name: "GPS position", unit: "m", n: cnt2, mean: sum2 / cnt2, mad: sum2 / cnt2, within: within2 / cnt2 * 100, tol: 10 }; zs2.forEach(function (z) { res.zones.push({ key: "gps", name: "GPS position", i0: z.i0, i1: z.i1, s: z.s, mean: z.sum / z.s, thr: 15, unit: "m" }); }); }
    }
    res.zones.sort(function (a, b) { return b.s - a.s; }); return res;
  }
  function bestOffset(base, other) {      // timestamps are the first choice. Only nudge when speed lines up clearly better at another offset (within 10 s).
    function err(off) { var sum = 0, c = 0; for (var i = 0; i < base.n; i += 2) { var j = Math.round(base.t0 + i - other.t0 - off); if (j < 0 || j >= other.n) continue; var a = base.spd[i], b = other.spd[j]; if (isn(a) && isn(b)) { sum += Math.abs(a - b); c++; } } return c > 100 ? sum / c : Infinity; }
    var e0 = err(0), best = 0, be = e0; for (var off = -10; off <= 10; off++) { var e = err(off); if (e < be) { be = e; best = off; } }
    return be < e0 * 0.85 ? best : 0;
  }
  function sameSession(a, b) { var lo = Math.max(a.t0, b.t0), hi = Math.min(a.t0 + a.n, b.t0 + b.n), ov = hi - lo; return ov > 0.6 * Math.min(a.n, b.n); }


  // ---------- impact in concrete units (every number is an estimate and carries its method) ----------
  var PROF = { w: 75, age: 35, sex: "m", hrRest: 60 };
  function kcalMin(hr, p) { p = p || PROF; var v = p.sex === "f" ? (-20.4022 + 0.4472 * hr - 0.1263 * p.w + 0.074 * p.age) / 4.184 : (-55.0969 + 0.6309 * hr + 0.1988 * p.w + 0.2017 * p.age) / 4.184; return Math.max(0.5, v); }
  function trimp(hrs, secs, max, rest) { var r = Math.max(0, Math.min(1, (hrs - rest) / (max - rest))); return secs / 60 * r * 0.64 * Math.exp(1.92 * r); }
  var KEYTEL = "Calories use the Keytel formula (heart rate, weight, age, sex). Weight, age and sex are the editable values on this page; the result is a rough guide, often within about 10 to 20%.";
  function round5(x) { return Math.round(x / 5) * 5; }
  function imp(big, label, method) { return { big: big, label: label, method: method }; }
  function impactFor(id, c, o) {
    var run = c.run, p = c.prof || PROF, u = c.uname, full = c.rows.filter(function (r) { return r.full; });
    try {
      switch (id) {
        case "heat": { var s = c.pen * c.all.pace; return imp("about " + Math.round(s) + " s per " + u, "slower from the heat, about " + fmtT(c.pen * run.tot.moving) + " over the run", "Temperature plus dew point (in Fahrenheit) sets a slowdown from 0% (at or under 100) up to 8% (over 160), a published rule of thumb. Here that is about " + (c.pen * 100).toFixed(1) + "% of your pace. It is an estimate for a typical runner."); }
        case "pacing": case "fade-point": case "fast-start": case "uneven": case "negative": { if (full.length < 5) return null; var base = c.pc.base, lost = 0, k0 = c.pc.fadeKm || 0; full.forEach(function (r) { if (r.gapPace > base * 1.01 && r.k >= (k0 || 2)) lost += (r.gapPace - base) * r.dist / c.unit; }); if (id === "negative") { var g = (c.pc.firstHalf.gapPace - c.pc.secondHalf.gapPace) * (run.tot.dist / 2 / 1000); return imp("about " + Math.round(g) + " s", "gained by running the second half faster", "Second half moving pace against first half moving pace (grade adjusted), times the half distance."); } if (lost < 8) return null; return imp("about " + Math.round(lost) + " s", "lost to slowing, compared with holding your early pace", "Your early baseline is the median grade-adjusted pace of splits 2 to 4. For each full " + u + " after the fade starts, the amount it was slower than that baseline, times its length, added up."); }
        case "ef-drop": case "cardiac-drift": case "drift": { var d = c.dc; if (!d) return null; var bA = d.a.hr * d.a.gapPace / 60, bB = d.b.hr * d.b.gapPace / 60, perKm = (bB - bA) * (1000 / c.unit * 1) , tot = (bB - bA) * (d.b.dist / 1000); if (perKm < 5) return null; return imp("about " + Math.round(perKm) + " extra beats per " + u, "to run the same effort in the second half (about " + Math.round(tot / 10) * 10 + " in all)", "Beats per kilometre = heart rate times minutes per kilometre (grade adjusted). Second half minus first half, times the second half distance."); }
        case "climb-hr": { var h = c.hl.summary; if (!h) return null; var ex = (h.climbHr - h.flatHr) * h.climbSecs / 60; return imp("about " + Math.round(ex / 10) * 10 + " extra beats", "spent on the climbs compared with flat running", "Climb HR minus flat HR, times minutes spent climbing (" + Math.round(h.climbSecs / 60 * 10) / 10 + " min)."); }
        case "stops": { var st = run.tot.stops.reduce(function (a, x) { return a + x.s; }, 0); return imp(fmtT(st), "spent stopped, left out of your pace", "Seconds with speed under 0.8 m/s for 5 s or more, plus any watch pauses."); }
        case "hidden-best": { var b = c.bests["1 km"]; var g2 = (c.all.pace - b.pace) * b.dist / 1000; return imp("about " + Math.round(g2) + " s", "faster than your average pace over that kilometre", "Whole-run moving pace minus your best 1 km pace, times 1 km."); }
        case "finish-kick": { var l = full[full.length - 1], pr = mean(full.slice(-4, -1).map(function (r) { return r.gapPace; })); return imp("about " + Math.round((pr - l.gapPace) * l.dist / c.unit) + " s", "gained in the last " + u, "Average of the three splits before minus the last split, grade adjusted."); }
        case "gray-zone": { var z = c.zones, t = z[2] / 60; return imp(Math.round(t) + " min", "in zone 3, the middle gear", "Moving minutes with HR between 70% and 80% of the max you set (" + c.maxHr + ")."); }
        case "cad-fatigue": case "cadence": { var a = c.T1.cad, b2 = c.T3.cad; return imp(Math.round(a - b2) + " spm lower", "late in the run (about " + Math.round((a - b2) / a * 100) + "% fewer steps a minute)", "Average cadence of the last third against the first third, moving time only."); }
        case "gct-rise": case "gct": return imp("+" + Math.round(c.T3.gct - c.T1.gct) + " ms per step", "on the ground, last third against first", "Average ground contact time of the last third minus the first third.");
        case "s-long-rests": { var a1 = c.sa; if (!a1) return null; if (!(p.w > 0 && p.age > 0 && (p.sex === "m" || p.sex === "f"))) return null; var wk = mean(a1.efforts.map(function (e) { return mean(Array.prototype.slice.call(a1.hs, e.s, e.e + 1)); })), kc = 0, mins = 0, tr = 0, mr = a1.maxHr || 190; a1.tooLong.forEach(function (r) { if (r.ready == null) return; var ex2 = r.len - r.ready, rest = mean(Array.prototype.slice.call(a1.hs, r.s + r.ready, r.e)); kc += ex2 / 60 * (kcalMin(wk, p) - kcalMin(rest, p)); mins += ex2 / 60; tr += trimp(wk, ex2, mr, p.hrRest) - trimp(rest, ex2, mr, p.hrRest); }); if (kc < 5) return null; return imp("about " + round5(kc) + " calories", "left unburned: " + Math.round(mins * 10) / 10 + " min past your ready point, about " + Math.round(tr) + " TRIMP points of training load", "For each rest, the time after your HR was ready again (at " + (a1.floor + 5) + " bpm) is extra rest. Calories = that time times the difference between your average working rate (HR " + Math.round(wk) + ") and your resting rate in the extra time. " + KEYTEL + " TRIMP is the Banister training load: minutes times heart rate reserve times 0.64 times e to the 1.92 times reserve."); }
        case "s-rest-growth": { var a2 = c.sa; if (!a2) return null; var halfN = Math.floor(a2.rests.length / 2), exs = (a2.restLast - a2.restFirst) * halfN; return imp("about " + fmtT(exs), "of extra rest in the second half", "Average rest of the later half minus the earlier half, times the number of rests in the half."); }
        case "s-density": { var a3 = c.sa; return imp(Math.round(a3.density * 100) + "% work", "of the " + fmtT(a3.span) + " from first to last effort", "Time from effort start to effort end, added up, divided by the time from the first effort to the last."); }
        case "s-recovery-slow": { var a4 = c.sa; return imp(Math.abs(Math.round(a4.slow.diff)) + " bpm less", "recovery in the first 30 s of rest, late against early", "Average HR drop in the first 30 s of the early half of rests against the later half."); }
        case "s-early-start": { var a5 = c.sa; return imp(a5.early.length + " efforts", "started with HR still high", "HR at the start of the next effort was above the halfway point between your working floor and your typical peak."); }
        case "s-rest-vs-peak": return null;
      }
    } catch (e) { return null; }
    return null;
  }

  // ---------- facts for the optional AI paragraph (numbers only, never raw GPS) ----------
  function facts(c) {
    var f = [], t = c.run.tot, u = c.uname; f.push("Distance " + (t.dist / c.unit).toFixed(1) + " " + u + ", moving time " + fmtT(t.moving) + ", average pace " + c.pm(c.all.pace) + " per " + u + ".");
    if (isn(c.all.hr)) f.push("Average heart rate " + Math.round(c.all.hr) + " bpm, estimated max " + c.maxHr + " bpm.");
    f.push("Pacing was " + c.pc.kind + ".");
    if (c.dc) f.push("Heart rate went from " + Math.round(c.dc.a.hr) + " to " + Math.round(c.dc.b.hr) + " bpm between the first and second half, efficiency change " + (-c.dc.decoupling).toFixed(1) + " percent.");
    if (isn(c.T1.cad) && isn(c.T3.cad)) f.push("Cadence " + Math.round(c.T1.cad) + " in the first third and " + Math.round(c.T3.cad) + " in the last third.");
    if (c.pc.fadeKm) f.push("Pace slowed from " + u + " " + c.pc.fadeKm + ".");
    if (c.hl.climbs.length) f.push(c.hl.climbs.length + " climbs, " + Math.round(c.run.tot.ascent) + " m total climbing.");
    if (c.weather) f.push("Temperature " + Math.round(c.weather.temp) + " C.");
    c.rows.filter(function (r) { return r.full; }).slice(0, 20).forEach(function (r) { f.push(u + " " + r.k + ": " + c.pm(r.pace) + ", heart rate " + Math.round(r.hr) + ", cadence " + Math.round(r.cad) + "."); });
    return f.map(function (s) { return s.replace(/[^A-Za-z0-9 .,:%+-]/g, "").slice(0, 150); }).slice(0, 30);
  }
  var api = { impactFor: impactFor, kcalMin: kcalMin, trimp: trimp, PROF: PROF, ctxOf: ctxOf, findings: findings, discover: discover, meaning: meaning, investigate: investigate, agree: agree, bestOffset: bestOffset, sameSession: sameSession, facts: facts, fmtT: fmtT, pace: pace, RUN_RECIPES: RUN_RECIPES, STRENGTH_RECIPES: STRENGTH_RECIPES, CROSS_RECIPES: CROSS_RECIPES, LABEL: LABEL, corr: corr, strengthInsights: S.insights };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else { root.FGRun = root.FGRun || {}; root.FGRun.insight = api; }
})(typeof self !== "undefined" ? self : this);
