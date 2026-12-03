/* FaceGrabs strength session analysis from heart rate alone. Pure functions.
   Work shows as rising HR, rest as falling HR. Garmin "set" messages, when present, only add labels. */
(function (root) {
  function grid(dec) {      // 1 Hz heart rate from the records
    var r = dec.records.filter(function (x) { return x.hr > 0 && x.t != null; }); if (r.length < 120) throw new Error("This file has too little heart rate data for a strength breakdown.");
    var t0 = r[0].t, n = Math.floor(r[r.length - 1].t - t0) + 1, hr = new Float64Array(n), p = 0;
    for (var i = 0; i < n; i++) { var s = t0 + i; while (p < r.length - 2 && r[p + 1].t <= s) p++; var a = r[p], b = r[p + 1], f = b.t > a.t ? Math.min(1, Math.max(0, (s - a.t) / (b.t - a.t))) : 0; hr[i] = a.hr + (b.hr - a.hr) * f; }
    return { t0: t0, n: n, hr: hr };
  }
  function smooth(a, w) { var n = a.length, o = new Float64Array(n), ps = new Float64Array(n + 1); for (var i = 0; i < n; i++) ps[i + 1] = ps[i] + a[i]; for (i = 0; i < n; i++) { var lo = Math.max(0, i - w), hi = Math.min(n, i + w + 1); o[i] = (ps[hi] - ps[lo]) / (hi - lo); } return o; }
  function pct(a, p) { var s = Array.prototype.slice.call(a).sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }
  function median(a) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.floor(s.length / 2)]; }
  // zigzag: alternating troughs and peaks, each swing at least `th` bpm
  function extrema(hs, th) {
    var ex = [], dir = 0, lo = 0, hi = 0;
    for (var i = 1; i < hs.length; i++) {
      if (hs[i] < hs[lo]) lo = i; if (hs[i] > hs[hi]) hi = i;
      if (dir >= 0 && hs[hi] - hs[i] >= th && hs[hi] - hs[lo] >= th) { if (dir === 0 && lo < hi) ex.push({ i: lo, type: "t" }); ex.push({ i: hi, type: "p" }); dir = -1; lo = i; hi = i; }
      else if (dir <= 0 && hs[i] - hs[lo] >= th && hs[hi] - hs[lo] >= th) { if (dir === 0 && hi < lo) ex.push({ i: hi, type: "p" }); ex.push({ i: lo, type: "t" }); dir = 1; lo = i; hi = i; }
      if (dir === -1 && hs[i] <= hs[lo]) lo = i; if (dir === 1 && hs[i] >= hs[hi]) hi = i;
      if (dir === -1) { hi = Math.max(hi, i) === i ? i : hi; } 
    }
    return ex;
  }
  function segment(g, opt) {
    opt = opt || {}; var hs = smooth(g.hr, 3), lowP = pct(hs, 0.05), highP = pct(hs, 0.95), th = opt.th || Math.max(10, (highP - lowP) * 0.22);
    // find swings with a clean zigzag over the smoothed series
    var ex = [], i, dir = 0, pk = 0, tr = 0;
    for (i = 1; i < hs.length; i++) {
      if (dir === 0) { if (hs[i] > hs[tr] + th) { dir = 1; pk = i; ex.push({ i: tr, type: "t" }); } else if (hs[i] < hs[pk] - th) { dir = -1; tr = i; ex.push({ i: pk, type: "p" }); } else { if (hs[i] < hs[tr]) tr = i; if (hs[i] > hs[pk]) pk = i; } }
      else if (dir === 1) { if (hs[i] > hs[pk]) pk = i; else if (hs[pk] - hs[i] >= th) { ex.push({ i: pk, type: "p" }); dir = -1; tr = i; } }
      else { if (hs[i] < hs[tr]) tr = i; else if (hs[i] - hs[tr] >= th) { ex.push({ i: tr, type: "t" }); dir = 1; pk = i; } }
    }
    if (dir === 1) ex.push({ i: pk, type: "p" }); else if (dir === -1) ex.push({ i: tr, type: "t" });
    var efforts = [];
    for (i = 0; i < ex.length - 1; i++) {
      if (ex[i].type !== "t" || ex[i + 1].type !== "p") continue;
      var a = ex[i].i, b = ex[i + 1].i, rise = hs[b] - hs[a], s = a; while (s < b && hs[s] < hs[a] + 0.2 * rise) s++;     // effort starts when HR has clearly left the trough
      if (rise >= th) efforts.push({ s: s, e: b, peak: hs[b], from: hs[a], trough: a });
    }
    efforts.forEach(function (e, k) { e.name = "Effort " + (k + 1); });
    return { hs: hs, efforts: efforts, th: th, low: lowP, high: highP };
  }
  function renumber(ef) { ef.forEach(function (e, k) { if (!e.custom) e.name = "Effort " + (k + 1); }); }
  function merge(efforts, k) { var a = efforts[k], b = efforts[k + 1]; if (!b) return; a.e = b.e; a.peak = Math.max(a.peak, b.peak); efforts.splice(k + 1, 1); renumber(efforts); }
  // rests between efforts and the session numbers. floorBpm null = automatic (halfway between the typical effort peak and the typical low point).
  function analyse(g, seg, floorBpm, opt) {
    opt = opt || {}; var hs = seg.hs, ef = seg.efforts, peaks = ef.map(function (e) { return e.peak; }), lows = ef.map(function (e) { return e.from; });
    var mp = median(peaks), ml = median(lows), floor = floorBpm || Math.round(mp - 0.5 * (mp - ml)), longSecs = opt.longSecs || 30, rests = [];
    for (var k = 0; k < ef.length - 1; k++) {
      var a = ef[k], b = ef[k + 1], s = a.e, e = b.s, len = e - s, mn = Infinity, below = 0, ready = null, drop30 = null, i;
      for (i = s; i < e; i++) { if (hs[i] < mn) mn = hs[i]; if (hs[i] < floor) below++; if (ready === null && hs[i] <= floor + 5) ready = i - s; }
      drop30 = hs[s] - hs[Math.min(e, s + 30)];
      var startHr = hs[e], early = startHr > floor + 0.5 * (mp - floor);
      rests.push({ k: k + 1, after: a, before: b, s: s, e: e, len: len, startHr: hs[s], minHr: mn, drop: hs[s] - mn, drop30: drop30, nextHr: startHr, below: below, ready: ready, tooLong: below >= longSecs, early: early, extra: ready != null ? len - ready : 0 });
    }
    var work = ef.reduce(function (a, x) { return a + (x.e - x.s); }, 0), inZone = 0; for (var j = 0; j < g.n; j++) if (hs[j] >= floor) inZone++;
    var half = Math.floor(rests.length / 2), r1 = rests.slice(0, half).map(function (r) { return r.len; }), r2 = rests.slice(rests.length - half).map(function (r) { return r.len; });
    var m1 = r1.length ? r1.reduce(function (a, b) { return a + b; }, 0) / r1.length : NaN, m2 = r2.length ? r2.reduce(function (a, b) { return a + b; }, 0) / r2.length : NaN;
    var d30 = rests.map(function (r) { return r.drop30; }), slow = null;
    if (d30.length >= 5) { var f = d30.slice(0, Math.floor(d30.length / 2)), l = d30.slice(-Math.floor(d30.length / 2)), mf = f.reduce(function (a, b) { return a + b; }, 0) / f.length, ml2 = l.reduce(function (a, b) { return a + b; }, 0) / l.length; slow = { first: mf, last: ml2, diff: ml2 - mf }; }
    var span = ef.length ? ef[ef.length - 1].e - ef[0].s : 0;
    return { hs: hs, efforts: ef, floor: floor, medPeak: mp, medLow: ml, rests: rests, nEfforts: ef.length, workSecs: work, span: span, density: span ? work / span : NaN, zoneSecs: inZone, total: g.n,
      avgRest: rests.length ? rests.reduce(function (a, r) { return a + r.len; }, 0) / rests.length : NaN, restGrowth: m1 > 0 ? (m2 / m1 - 1) * 100 : NaN, restFirst: m1, restLast: m2, slow: slow, tooLong: rests.filter(function (r) { return r.tooLong; }), early: rests.filter(function (r) { return r.early; }) };
  }
  function labelSets(dec, g, efforts) {      // bonus: Garmin set messages, when the watch logged them
    var sets = (dec.sets || []).filter(function (s) { return s.type === 1 && s.start != null && s.dur > 0; }); if (!sets.length) return 0; var used = 0;
    var CAT = { 0: "Bench press", 1: "Calf raise", 5: "Core", 7: "Curl", 8: "Deadlift", 14: "Lateral raise", 15: "Leg curl", 17: "Lunge", 21: "Pull up", 22: "Push up", 23: "Row", 24: "Shoulder press", 28: "Squat", 30: "Triceps extension", 19: "Plank" };
    efforts.forEach(function (e) { var best = null, bo = 0; sets.forEach(function (s) { var a = s.start - g.t0, b = a + s.dur, o = Math.min(b, e.e) - Math.max(a, e.s); if (o > bo) { bo = o; best = s; } }); if (best && bo > 5) { e.set = { name: CAT[best.cat] || "Set", reps: best.reps, kg: best.w }; if (!e.custom) e.name = (CAT[best.cat] || "Set") + (best.reps ? " x" + best.reps : "") + (best.w ? " @ " + Math.round(best.w) + " kg" : ""); used++; } });
    return used;
  }
  function insights(a, fmtT) {      // plain English lines for strength, each with the efforts it refers to
    var out = [], f = fmtT || function (s) { return Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0"); };
    if (!a.nEfforts) return [{ id: "none", text: "We could not find clear work and rest swings in the heart rate. Short or very steady sessions can look flat." }];
    out.push({ id: "overview", text: a.nEfforts + " efforts found from your heart rate, with a typical peak of " + Math.round(a.medPeak) + " bpm. Work time was " + f(a.workSecs) + " of " + f(a.span) + " (" + Math.round(a.density * 100) + "% density)." });
    out.push({ id: "zone", text: "HR was at or above your working floor (" + a.floor + " bpm) for " + f(a.zoneSecs) + " of the session." });
    a.tooLong.slice(0, 3).forEach(function (r) { out.push({ id: "long" + r.k, rest: r.k, text: "Rest " + r.k + " (after " + r.after.name + "): HR was ready again at " + f(r.ready == null ? r.len : r.ready) + ", and the next effort started at " + f(r.len) + ". About " + Math.round(r.below) + " s was spent below " + a.floor + " bpm." }); });
    if (a.tooLong.length > 3) out.push({ id: "longmore", text: a.tooLong.length + " rests in all ran well past the point your HR was ready." });
    a.early.slice(0, 2).forEach(function (r) { out.push({ id: "early" + r.k, rest: r.k, text: "Rest " + r.k + ": you started " + r.before.name + " with HR still at " + Math.round(r.nextHr) + " bpm, only " + Math.round(r.drop) + " bpm down from the peak. That was a short rest for the effort before it." }); });
    if (a.restGrowth >= 25 && a.restLast - a.restFirst >= 10) out.push({ id: "grow", text: "Your rests grew " + Math.round(a.restGrowth) + "% through the session, from about " + f(a.restFirst) + " early to " + f(a.restLast) + " late." });
    if (a.slow && a.slow.diff <= -3) out.push({ id: "slow", text: "Recovery slowed: in the first 30 s of rest HR fell " + Math.round(a.slow.first) + " bpm early on and " + Math.round(a.slow.last) + " bpm late in the session. Fatigue, heat or less rest between sets can all do this." });
    return out;
  }
  var api = { grid: grid, segment: segment, analyse: analyse, merge: merge, renumber: renumber, labelSets: labelSets, insights: insights, smooth: smooth };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else { root.FGRun = root.FGRun || {}; root.FGRun.strength = api; }
})(typeof self !== "undefined" ? self : this);
