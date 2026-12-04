/* FaceGrabs run analysis. Pure functions, no network, no DOM. Every number on the page comes from here.
   prepare(decoded) -> run (1 Hz arrays). splits(run, unitMeters) -> rows. summary/hills/zones/bests/... see api at the bottom. */
(function (root) {
  var NaNv = NaN;
  function hav(a, b, c, d) { var R = 6371000, r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r, x = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) * Math.sin(dn / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  // Minetti 2002 cost of running (J/kg/m) at gradient g (rise over run). Flat = 3.6. Used for grade-adjusted pace.
  function cost(g) { g = Math.max(-0.45, Math.min(0.45, g)); return 155.4 * Math.pow(g, 5) - 30.4 * Math.pow(g, 4) - 43.3 * Math.pow(g, 3) + 46.3 * g * g + 19.5 * g + 3.6; }
  function ma(a, w, valid) {       // centred moving average ignoring NaN; returns Float64Array
    var n = a.length, o = new Float64Array(n), ps = new Float64Array(n + 1), pc = new Int32Array(n + 1);
    for (var i = 0; i < n; i++) { var ok = a[i] === a[i] && (!valid || valid[i]); ps[i + 1] = ps[i] + (ok ? a[i] : 0); pc[i + 1] = pc[i] + (ok ? 1 : 0); }
    for (i = 0; i < n; i++) { var lo = Math.max(0, i - w), hi = Math.min(n, i + w + 1), c = pc[hi] - pc[lo]; o[i] = c ? (ps[hi] - ps[lo]) / c : NaNv; }
    return o;
  }
  function prepare(dec) {
    var raw = dec.records.filter(function (r) { return r.t != null; }), recs = [];
    for (var i = 0; i < raw.length; i++) { if (recs.length && raw[i].t === recs[recs.length - 1].t) recs[recs.length - 1] = raw[i]; else recs.push(raw[i]); }
    if (recs.length < 30) throw new Error("That file has too few data points to break down.");
    var has = { hr: false, cad: false, gps: false, alt: false, dist: false, vo: false, gct: false, resp: false, vr: false, sl: false, bal: false };
    recs.forEach(function (r) { if (r.hr) has.hr = true; if (r.cad) has.cad = true; if (r.lat != null && r.lon != null) has.gps = true; if (r.alt != null) has.alt = true; if (r.dist != null) has.dist = true; if (r.vo != null) has.vo = true; if (r.resp != null) has.resp = true; if (r.gct != null) has.gct = true; if (r.vr != null) has.vr = true; if (r.sl != null) has.sl = true; if (r.bal != null) has.bal = true; });
    // distance per record
    var rd = new Array(recs.length), last = 0, lastLat = null, lastLon = null, cum = 0;
    for (i = 0; i < recs.length; i++) {
      var r = recs[i];
      if (has.dist) { if (r.dist != null) last = r.dist; rd[i] = last; }
      else if (has.gps && r.lat != null) { if (lastLat != null) cum += hav(lastLat, lastLon, r.lat, r.lon); lastLat = r.lat; lastLon = r.lon; rd[i] = cum; }
      else rd[i] = cum;
    }
    if (!has.dist && !has.gps) throw new Error("This file has no distance or GPS, so it is not a run we can break down.");
    var t0 = recs[0].t, T = recs[recs.length - 1].t - t0, n = Math.floor(T) + 1;
    var run = { n: n, t0: t0, has: has, t: new Float64Array(n), d: new Float64Array(n), alt: new Float64Array(n), hr: new Float64Array(n), cad: new Float64Array(n), lat: new Float64Array(n), lon: new Float64Array(n), resp: new Float64Array(n), vo: new Float64Array(n), gct: new Float64Array(n), vr: new Float64Array(n), sl: new Float64Array(n), bal: new Float64Array(n), mv: new Uint8Array(n), paused: new Uint8Array(n) };
    var p = 0;
    function nn(v, w, a, b) { return v == null ? NaNv : v; }
    for (i = 0; i < n; i++) {
      var s = t0 + i; while (p < recs.length - 2 && recs[p + 1].t <= s) p++;
      var A = recs[p], B = recs[p + 1], gap = B.t - A.t, f = gap > 0 ? Math.min(1, Math.max(0, (s - A.t) / gap)) : 0;
      run.t[i] = i;
      var paused = gap > 15 && s > A.t && s < B.t;
      run.paused[i] = paused ? 1 : 0;
      var dA = rd[p], dB = rd[p + 1]; run.d[i] = paused ? dA : dA + (dB - dA) * f;
      var near = f < 0.5 ? A : B;
      function lin(k) { var a = A[k], b = B[k]; if (a == null && b == null) return NaNv; if (a == null) return b; if (b == null) return a; return a + (b - a) * f; }
      run.alt[i] = lin("alt"); run.lat[i] = lin("lat"); run.lon[i] = lin("lon");
      run.hr[i] = nn(near.hr != null ? near.hr : (A.hr != null ? A.hr : B.hr)); run.cad[i] = nn(near.cad != null ? near.cad : A.cad);
      run.vo[i] = nn(near.vo); run.resp[i] = nn(near.resp); run.gct[i] = nn(near.gct); run.vr[i] = nn(near.vr); run.sl[i] = nn(near.sl); run.bal[i] = nn(near.bal);
      if (run.hr[i] === 0) run.hr[i] = NaNv;
    }
    // speed from distance over +-2 s; moving flag
    run.spd = new Float64Array(n); run.mt = new Float64Array(n + 1);
    for (i = 0; i < n; i++) { var a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); run.spd[i] = b > a ? (run.d[b] - run.d[a]) / (b - a) : 0; run.mv[i] = (!run.paused[i] && run.spd[i] >= 0.8) ? 1 : 0; }
    // short dropouts (under 5 s) are not stops
    for (i = 0; i < n;) { if (run.mv[i] === 0 && !run.paused[i]) { var j = i; while (j < n && run.mv[j] === 0 && !run.paused[j]) j++; if (j - i < 5 && i > 0 && j < n) for (var k = i; k < j; k++) run.mv[k] = 1; i = j; } else i++; }
    for (i = 0; i < n; i++) { run.mt[i + 1] = run.mt[i] + run.mv[i]; if (!run.mv[i]) run.spd[i] = 0; }
    // altitude smoothing, grade, grade-adjusted speed
    run.altS = has.alt ? ma(run.alt, 4) : new Float64Array(n);
    run.gr = new Float64Array(n); run.gapSpd = new Float64Array(n);
    var lo = 0, hi = 0;
    for (i = 0; i < n; i++) {
      if (!has.alt) { run.gr[i] = 0; } else {
        while (lo < i && run.d[i] - run.d[lo + 1] >= 20) lo++;
        if (hi < i) hi = i; while (hi < n - 1 && run.d[hi] - run.d[i] < 20) hi++;
        var span = run.d[hi] - run.d[lo]; var g = span >= 12 ? (run.altS[hi] - run.altS[lo]) / span : 0; run.gr[i] = Math.max(-0.25, Math.min(0.25, g));
      }
      run.gapSpd[i] = run.spd[i] * cost(run.gr[i]) / 3.6;
    }
    // totals
    var tot = { dist: run.d[n - 1] - run.d[0], elapsed: n - 1, moving: run.mt[n], ascent: 0, descent: 0, stops: [] };
    tot.stopped = tot.elapsed - tot.moving;
    if (has.alt) for (i = 1; i < n; i++) { var df = run.altS[i] - run.altS[i - 1]; if (df === df) { if (df > 0) tot.ascent += df; else tot.descent -= df; } }
    for (i = 0; i < n;) { if (!run.mv[i]) { var e = i; while (e < n && !run.mv[e]) e++; if (e - i >= 5) tot.stops.push({ i0: i, i1: e, s: e - i, d: run.d[i], paused: !!run.paused[i + 1] }); i = e; } else i++; }
    run.tot = tot; run.sport = dec.sport; run.session = dec.session;
    // lat/lon fill for route drawing
    if (has.gps) { var ll = null; for (i = 0; i < n; i++) { if (run.lat[i] === run.lat[i]) ll = i; else if (ll != null) { run.lat[i] = run.lat[ll]; run.lon[i] = run.lon[ll]; } } }
    return run;
  }
  function fidx(run, b) {          // fractional index where distance crosses b (meters)
    var d = run.d, lo = 0, hi = run.n - 1;
    if (b <= d[0]) return 0; if (b >= d[hi]) return hi;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (d[m] >= b) hi = m; else lo = m; }
    var dd = d[hi] - d[lo]; return dd > 0 ? lo + (b - d[lo]) / dd : hi;
  }
  function mtAt(run, f) { var i = Math.floor(f); if (i >= run.n) return run.mt[run.n]; return run.mt[i] + (f - i) * run.mv[i]; }
  function mean(a) { var s = 0, c = 0; for (var i = 0; i < a.length; i++) if (a[i] === a[i]) { s += a[i]; c++; } return c ? s / c : NaNv; }
  // stats for the seconds in [i0,i1) (index range). Only moving seconds count.
  function rangeStats(run, i0, i1, ctx) {
    ctx = ctx || {}; i0 = Math.max(0, Math.floor(i0)); i1 = Math.min(run.n, Math.ceil(i1));
    var o = { i0: i0, i1: i1, d0: run.d[i0], d1: run.d[Math.min(run.n - 1, i1)] }, hr = 0, hc = 0, cd = 0, cc = 0, gs = 0, mvn = 0, sp = 0, gain = 0, loss = 0, vo = [0, 0], gct = [0, 0], vr = [0, 0], sl = [0, 0], i;
    for (i = i0; i < i1; i++) {
      if (!run.mv[i]) continue; mvn++; sp += run.spd[i]; gs += run.gapSpd[i];
      if (run.hr[i] === run.hr[i]) { hr += run.hr[i]; hc++; } if (run.cad[i] > 0) { cd += run.cad[i]; cc++; }
      if (run.vo[i] === run.vo[i]) { vo[0] += run.vo[i]; vo[1]++; } if (run.gct[i] === run.gct[i]) { gct[0] += run.gct[i]; gct[1]++; } if (run.vr[i] === run.vr[i]) { vr[0] += run.vr[i]; vr[1]++; } if (run.sl[i] === run.sl[i]) { sl[0] += run.sl[i]; sl[1]++; }
    }
    if (run.has.alt) for (i = i0 + 1; i < i1; i++) { var df = run.altS[i] - run.altS[i - 1]; if (df === df) { if (df > 0) gain += df; else loss -= df; } }
    o.dist = o.d1 - o.d0; o.elapsed = i1 - i0; o.moving = mvn; o.stopped = o.elapsed - mvn;
    o.spd = mvn ? sp / mvn : NaNv; o.pace = o.spd > 0 ? 1000 / o.spd : NaNv; o.gapSpd = mvn ? gs / mvn : NaNv; o.gapPace = o.gapSpd > 0 ? 1000 / o.gapSpd : NaNv;
    var pen = ctx.pen || 0; o.heatPace = o.gapSpd > 0 ? 1000 / (o.gapSpd * (1 + pen)) : NaNv; o.heatOnlyPace = o.spd > 0 ? 1000 / (o.spd * (1 + pen)) : NaNv;
    o.hr = hc ? hr / hc : NaNv; o.cad = cc ? cd / cc : NaNv; o.gain = gain; o.loss = loss; o.net = run.has.alt ? run.altS[Math.min(run.n - 1, i1 - 1)] - run.altS[i0] : NaNv;
    o.ef = o.hr > 0 ? (o.gapSpd * 60) / o.hr : NaNv;
    o.vo = vo[1] ? vo[0] / vo[1] : NaNv; o.gct = gct[1] ? gct[0] / gct[1] : NaNv; o.vr = vr[1] ? vr[0] / vr[1] : NaNv; o.sl = sl[1] ? sl[0] / sl[1] : NaNv;
    o.stride = o.cad > 0 ? o.spd * 60 / o.cad : NaNv;      // meters per step
    return o;
  }
  function splits(run, u, ctx) {
    var rows = [], total = run.d[run.n - 1] - run.d[0], k = 0;
    for (var b = run.d[0]; b < run.d[run.n - 1] - 0.5; b += u) {
      var e = Math.min(b + u, run.d[run.n - 1]), f0 = fidx(run, b), f1 = fidx(run, e);
      var st = rangeStats(run, Math.ceil(f0), Math.floor(f1), ctx), tm = mtAt(run, f1) - mtAt(run, f0), dist = e - b;
      var r = { k: k + 1, full: dist >= u - 1, dist: dist, i0: Math.ceil(f0), i1: Math.floor(f1), time: tm, pace: tm > 0 ? tm / dist * u : NaNv, hr: st.hr, cad: st.cad, gain: st.gain, loss: st.loss, net: st.net, gapPace: st.gapSpd > 0 ? u / st.gapSpd : NaNv, heatPace: st.gapSpd > 0 ? u / (st.gapSpd * (1 + ((ctx && ctx.pen) || 0))) : NaNv, spd: st.spd, stride: st.stride, gct: st.gct, vo: st.vo, stopped: st.stopped, d0: b, d1: e };
      rows.push(r); k++;
    }
    return rows;
  }
  function zones(run, maxHr, i0, i1) {
    var z = [0, 0, 0, 0, 0], cut = [0.6, 0.7, 0.8, 0.9]; i0 = i0 || 0; i1 = i1 == null ? run.n : i1;
    for (var i = i0; i < i1; i++) { if (!run.mv[i] || !(run.hr[i] > 0)) continue; var f = run.hr[i] / maxHr, k = 0; while (k < 4 && f >= cut[k]) k++; z[k]++; }
    return z;
  }
  function zoneOf(hr, maxHr) { var f = hr / maxHr; return f >= 0.9 ? 4 : f >= 0.8 ? 3 : f >= 0.7 ? 2 : f >= 0.6 ? 1 : 0; }
  function guessMaxHr(run) { var s = run.session && run.session.maxHr; var h = []; for (var i = 0; i < run.n; i++) if (run.hr[i] > 0) h.push(run.hr[i]); if (!h.length) return 190; h.sort(function (a, b) { return a - b; }); var obs = h[Math.floor(h.length * 0.995)]; return Math.max(150, Math.round(Math.max(obs, s || 0) + 5)); }
  function decoupling(run, ctx) {
    if (!run.has.hr || run.tot.moving < 20 * 60) return null;
    var half = run.tot.moving / 2, mid = 0; while (mid < run.n && run.mt[mid] < half) mid++;
    var a = rangeStats(run, 0, mid, ctx), b = rangeStats(run, mid, run.n, ctx);
    if (!(a.hr > 0 && b.hr > 0)) return null;
    return { mid: mid, dMid: run.d[mid], a: a, b: b, efA: a.ef, efB: b.ef, decoupling: (a.ef - b.ef) / a.ef * 100, hrDrift: (b.hr / a.hr - 1) * 100 };
  }
  function pacing(run, rows, ctx) {
    var tot = run.d[run.n - 1], f0 = fidx(run, run.d[0]), fm = fidx(run, run.d[0] + (tot - run.d[0]) / 2), f1 = run.n - 1;
    var i0 = 0, im = Math.round(fm), a = rangeStats(run, i0, im, ctx), b = rangeStats(run, im, run.n, ctx);
    var pct = (b.pace / a.pace - 1) * 100, gpct = (b.gapPace / a.gapPace - 1) * 100, use = run.has.alt ? gpct : pct;
    var kind = use > 1.5 ? "positive" : use < -1.5 ? "negative" : "even";
    var full = rows.filter(function (r) { return r.full && r.gapPace === r.gapPace; }), fade = null, base = NaNv;
    if (full.length >= 5) {
      var bs = full.slice(1, Math.max(3, Math.ceil(full.length / 3))).map(function (r) { return r.gapPace; }).sort(function (x, y) { return x - y; }); base = bs[Math.floor(bs.length / 2)];
      for (var i = 2; i < full.length - 1; i++) { var tail = full.slice(i), m = mean(tail.map(function (r) { return r.gapPace; })); if (m > base * 1.04 && full[i].gapPace > base * 1.03 && full[Math.min(i + 1, full.length - 1)].gapPace > base * 1.03) { fade = full[i].k; break; } }
    }
    var gp = full.map(function (r) { return r.gapPace; }), mu = mean(gp), cv = Math.sqrt(mean(gp.map(function (x) { return (x - mu) * (x - mu); }))) / mu * 100;
    return { kind: kind, pctActual: pct, pctGap: gpct, firstHalf: a, secondHalf: b, fadeKm: fade, base: base, cv: cv, midD: run.d[im] };
  }
  function hills(run, ctx) {
    if (!run.has.alt) return { climbs: [], summary: null };
    var n = run.n, ups = [], i = 0;
    while (i < n) { if (run.gr[i] >= 0.03 && run.mv[i]) { var j = i; while (j < n && (run.gr[j] >= 0.02 || run.mv[j] === 0)) j++; ups.push([i, j]); i = j; } else i++; }
    var m = []; ups.forEach(function (u) { var l = m[m.length - 1]; if (l && u[0] - l[1] < 10) l[1] = u[1]; else m.push(u.slice()); });
    var climbs = [];
    m.forEach(function (u) { var st = rangeStats(run, u[0], u[1], ctx), len = run.d[u[1] - 1] - run.d[u[0]], gain = st.gain; if (len >= 100 && gain >= 5) { st.len = len; st.grade = st.net / len * 100; climbs.push(st); } });
    var fl = 0, fc = 0, fs = 0, cs = 0, cc = 0, ch = 0, chc = 0, fh = 0, fhc = 0, cg = 0;
    var inC = new Uint8Array(n); climbs.forEach(function (c) { for (var k = c.i0; k < c.i1; k++) inC[k] = 1; });
    for (i = 0; i < n; i++) { if (!run.mv[i]) continue; if (inC[i]) { cs += run.spd[i]; cg += run.gapSpd[i]; cc++; if (run.hr[i] > 0) { ch += run.hr[i]; chc++; } } else if (Math.abs(run.gr[i]) < 0.02) { fs += run.spd[i]; fc++; if (run.hr[i] > 0) { fh += run.hr[i]; fhc++; } } }
    return { climbs: climbs, summary: { climbPace: cc ? 1000 / (cs / cc) : NaNv, climbGap: cc ? 1000 / (cg / cc) : NaNv, flatPace: fc ? 1000 / (fs / fc) : NaNv, climbHr: chc ? ch / chc : NaNv, flatHr: fhc ? fh / fhc : NaNv, climbSecs: cc } };
  }
  function bests(run, ctx) {
    var out = {}, defs = [["1 km", 1000], ["1 mile", 1609.344], ["5 km", 5000], ["10 km", 10000]], n = run.n;
    defs.forEach(function (df) {
      var D = df[1], best = null, j = 0;
      for (var i = 0; i < n - 1; i++) {
        var target = run.d[i] + D; if (target > run.d[n - 1]) break;
        if (j < i) j = i; while (j < n - 1 && run.d[j] < target) j++;
        var fj = j > 0 && run.d[j] > run.d[j - 1] ? j - 1 + (target - run.d[j - 1]) / (run.d[j] - run.d[j - 1]) : j, tm = mtAt(run, fj) - run.mt[i];
        if (tm > 0 && (!best || tm < best.time)) best = { time: tm, i0: i, i1: Math.round(fj), d0: run.d[i], dist: D };
      }
      if (best) { best.pace = best.time / D * 1000; out[df[0]] = best; }
    });
    return out;
  }
  function cadenceVsPace(run) {      // least squares of cadence on speed over moving seconds
    var sx = 0, sy = 0, sxx = 0, sxy = 0, c = 0;
    for (var i = 0; i < run.n; i++) { if (!run.mv[i] || !(run.cad[i] > 100)) continue; var x = run.spd[i], y = run.cad[i]; sx += x; sy += y; sxx += x * x; sxy += x * y; c++; }
    if (c < 120) return null; var den = c * sxx - sx * sx; if (den < 1e-9) return null; return { slope: (c * sxy - sx * sy) / den, n: c };
  }
  var HEAT = [[100, 0], [110, 0.005], [120, 0.01], [130, 0.02], [140, 0.03], [150, 0.045], [160, 0.06], [170, 0.08]];
  function heatPenalty(tC, dewC) {      // temperature + dew point (in F) rule of thumb. Returns a fraction of slowdown. An estimate, not a measurement.
    if (tC == null) return 0; var sum = tC * 9 / 5 + 32 + (dewC != null ? dewC * 9 / 5 + 32 : tC * 9 / 5 + 32 - 20);
    if (sum <= 100) return 0; for (var i = 1; i < HEAT.length; i++) if (sum <= HEAT[i][0]) { var a = HEAT[i - 1], b = HEAT[i]; return a[1] + (b[1] - a[1]) * (sum - a[0]) / (b[0] - a[0]); } return 0.08;
  }
  function route(run) {      // projected points for the map, in meters east/north of the start. Decimated to at most ~4000 points.
    if (!run.has.gps) return null; var n = run.n, la0 = 0, lo0 = 0, c = 0, i;
    for (i = 0; i < n; i += 10) if (run.lat[i] === run.lat[i]) { la0 += run.lat[i]; lo0 += run.lon[i]; c++; } la0 /= c; lo0 /= c;
    var k = Math.cos(la0 * Math.PI / 180), X = new Float64Array(n), Y = new Float64Array(n);
    for (i = 0; i < n; i++) { X[i] = (run.lon[i] - lo0) * 111320 * k; Y[i] = (run.lat[i] - la0) * 110574; }
    return { x: X, y: Y, lat: la0, lon: lo0 };
  }
  var api = { prepare: prepare, rangeStats: rangeStats, splits: splits, zones: zones, zoneOf: zoneOf, guessMaxHr: guessMaxHr, decoupling: decoupling, pacing: pacing, hills: hills, bests: bests, cadenceVsPace: cadenceVsPace, heatPenalty: heatPenalty, route: route, ma: ma, cost: cost, fidx: fidx, mean: mean };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else { root.FGRun = root.FGRun || {}; for (var k in api) root.FGRun[k] = api[k]; }
})(typeof self !== "undefined" ? self : this);
