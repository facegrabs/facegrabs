/* FaceGrabs "Your report": four short parts (TRENDING, LOST GROUND, THE FIX, EXPECT), a colour strip, an optional balance line, and REPORT MEMORY.
   Pure functions, no DOM. Rules compute everything from the file's own numbers and the browser's saved history. Plain words, no medical claims.
   facts   = factsRun(run, c, o) | factsStrength(g, a, o)       what this file says
   report  = build(facts, history, o)                           the words, using earlier reports for the 14-day roll and anti-repetition
   Mem     = memory(storageGetter)                              localStorage in try/catch with an in-memory fallback, so the page works without it */
(function (root) {
  var isn = function (x) { return x === x && x !== Infinity && x !== -Infinity && x != null; };
  var DAY = 86400, KEY = "fg-run-reports-v1", MAXKEEP = 60, NEED = 5;
  var RANGE = { run: { lo: 0.70, hi: 0.88 }, strength: { lo: 0.60, hi: 0.85 } };
  function fmtT(s) { if (!isn(s)) return "-"; s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return h ? h + ":" + String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0") : m + ":" + String(r).padStart(2, "0"); }
  function ord(n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function mean(a) { var s = 0, c = 0; for (var i = 0; i < a.length; i++) if (isn(a[i])) { s += a[i]; c++; } return c ? s / c : NaN; }
  function median(a) { var s = a.filter(isn).sort(function (x, y) { return x - y; }); return s.length ? s[Math.floor(s.length / 2)] : NaN; }
  function ma(arr, w) { var n = arr.length, o = new Float64Array(n), ps = new Float64Array(n + 1), pc = new Int32Array(n + 1), i; for (i = 0; i < n; i++) { var v = arr[i]; ps[i + 1] = ps[i] + (isn(v) ? v : 0); pc[i + 1] = pc[i] + (isn(v) ? 1 : 0); } for (i = 0; i < n; i++) { var a = Math.max(0, i - w), b = Math.min(n, i + w + 1), c = pc[b] - pc[a]; o[i] = c >= Math.max(1, (b - a) / 3) && isn(arr[i]) ? (ps[b] - ps[a]) / c : NaN; } return o; }
  function typeKey(sport, sub) { return (sport == null ? "x" : sport) + "/" + (sub == null ? 0 : sub); }
  function typeName(kind, sport, sub) { if (sport === 4 && sub === 15) return "elliptical"; if (sport === 4 && sub === 14) return "stair climber"; if (kind === "strength") return "strength"; if (sport === 1 && sub === 1) return "treadmill run"; if (sport === 1 && sub === 6) return "track run"; if (sport === 1 && sub === 3) return "trail run"; return "run"; }

  // ---------- heart rate trust ----------
  // flags: reading sitting on cadence, over the age limit, a 45 bpm climb in a minute with steady cadence, and (runs) a sudden fall that is not followed by slowing down
  function hrTrust(hr, cad, spd, o) {
    var n = hr.length, bad = new Uint8Array(n), ev = [], i, lim = o.limit || 215, run = o.kind === "run";
    function add(kind, i0, i1, txt, extra) { for (var k = i0; k < i1 && k < n; k++) bad[k] = 1; ev.push(Object.assign({ kind: kind, t0: i0, t1: i1, txt: txt }, extra || {})); }
    // 1. sits on cadence for 45 s or more: within 3 bpm for 90% of the window, and either follows every cadence wiggle or sits at a high number
    function lockAt(i) {
      var near = 0, k, dh = [], dc = []; for (k = i; k < i + 45; k++) { if (hr[k] > 0 && cad[k] > 60 && Math.abs(hr[k] - cad[k]) <= 3) near++; if (k > i && hr[k] > 0 && hr[k - 1] > 0) { dh.push(hr[k] - hr[k - 1]); dc.push(cad[k] - cad[k - 1]); } }
      if (near < 41) return false; var mc = mean(dc), sc = 0; for (k = 0; k < dc.length; k++) sc += (dc[k] - mc) * (dc[k] - mc); sc = Math.sqrt(sc / Math.max(1, dc.length));
      if (sc >= 0.8) { var mh = mean(dh), sh = 0, cv = 0; for (k = 0; k < dh.length; k++) { sh += (dh[k] - mh) * (dh[k] - mh); cv += (dh[k] - mh) * (dc[k] - mc); } sh = Math.sqrt(sh / dh.length); return sh > 0 && cv / dh.length / (sh * sc) >= 0.4; }
      return mean(Array.prototype.slice.call(hr, i, i + 45)) >= 160;
    }
    function lockOk(i) { return mean(Array.prototype.slice.call(hr, i, i + 45)) >= 120 && lockAt(i); }
    if (cad) for (i = 0; i + 45 <= n;) {
      if (lockOk(i)) { var j = i + 45; while (j < n && hr[j] > 0 && cad[j] > 60 && Math.abs(hr[j] - cad[j]) <= 4) j++; add("lock", i, j, "your heart rate reading sat on your cadence", { hr: Math.round(mean(Array.prototype.slice.call(hr, i, j))) }); i = j; } else i++;
    }
    // 2. far over the limit for 10 s or more
    for (i = 0; i < n;) { if (hr[i] > lim) { var e = i; while (e < n && hr[e] > lim) e++; if (e - i >= 10) add("over", i, e, "your heart rate read " + Math.round(Math.max.apply(null, Array.prototype.slice.call(hr, i, e))) + ", which is over what is possible for you", {}); i = e; } else i++; }
    // 3. 45+ bpm up in 60 s while cadence is steady
    if (cad) for (i = 60; i < n; i++) { if (i > 180 && hr[i] > lim - 15 && hr[i] > 0 && hr[i - 60] > 0 && hr[i] - hr[i - 60] >= 45 && cad[i] > 60 && cad[i - 60] > 60 && Math.abs(cad[i] - cad[i - 60]) < 10 && !bad[i]) { add("jump", i - 60, i + 20, "your heart rate jumped 45 or more in a minute with steady effort", {}); i += 80; } }
    // 4. runs: a fall of 25+ in 10 s that stays low while speed did not drop
    if (run && spd) for (i = 10; i < n - 25; i++) {
      if (!(hr[i - 10] > 0) || !(hr[i] > 0) || hr[i - 10] - hr[i] < 25 || bad[i]) continue;
      var lo = hr[i], stay = true; for (k = i; k < i + 20; k++) if (!(hr[k] > 0) || Math.abs(hr[k] - lo) > 15) { stay = false; break; }
      var s0 = mean(Array.prototype.slice.call(spd, i - 30 > 0 ? i - 30 : 0, i - 5)), s1 = mean(Array.prototype.slice.call(spd, i, i + 20));
      if (stay && s1 > 0.8 && s1 >= 0.85 * s0) { var j2 = i + 20; while (j2 < n && hr[j2] > 0 && Math.abs(hr[j2] - lo) <= 20) j2++; add("drop", i, j2, "your heart rate dropped to " + Math.round(lo) + " at " + fmtT(i) + " while you kept moving", { lo: Math.round(lo) }); i = j2; }
    }
    var cnt = 0; for (i = 0; i < n; i++) cnt += bad[i];
    var havehr = 0; for (i = 0; i < n; i++) if (hr[i] > 0) havehr++;
    ev.sort(function (a, b) { return a.t0 - b.t0; });
    return { bad: bad, events: ev, badSecs: cnt, pct: havehr ? cnt / havehr * 100 : 0, unreliable: cnt >= 20 };
  }

  // ---------- colour strip ----------
  function strip(hrS, bad, maxHr, rng, offsets) {
    var lo = rng.lo * maxHr, hi = rng.hi * maxHr, n = hrS.length, secs = { g: 0, y: 0, r: 0, b: 0 }, cls = new Array(n), i;
    for (i = 0; i < n; i++) { var h = hrS[i]; if (!isn(h) || bad[i]) { cls[i] = null; continue; } var c = h < lo ? "b" : h <= hi ? "g" : h <= hi * 1.1 ? "y" : "r"; cls[i] = c; secs[c]++; }
    var NB = Math.max(1, Math.min(120, Math.floor(n / 10))), buckets = [];
    for (var b = 0; b < NB; b++) { var a0 = Math.floor(b * n / NB), a1 = Math.floor((b + 1) * n / NB), cc = { g: 0, y: 0, r: 0, b: 0 }, best = null, bn = 0; for (i = a0; i < a1; i++) if (cls[i]) cc[cls[i]]++; ["r", "y", "g", "b"].forEach(function (k) { if (cc[k] > bn || (cc[k] === bn && bn > 0 && k === "r")) { bn = cc[k]; best = k; } }); buckets.push(best); }
    return { cls: cls, secs: secs, mins: { g: Math.round(secs.g / 60 * 10) / 10, y: Math.round(secs.y / 60 * 10) / 10, r: Math.round(secs.r / 60 * 10) / 10, b: Math.round(secs.b / 60 * 10) / 10 }, buckets: buckets, lo: Math.round(lo), hi: Math.round(hi), top: Math.round(hi * 1.1), n: n };
  }
  function stretches(cls, code, minLen, gapMax, from, to) {
    var out = [], i = from || 0, n = to == null ? cls.length : to;
    while (i < n) {
      if (cls[i] !== code) { i++; continue; }
      var s = i, last = i, k = i + 1;
      while (k < n) { if (cls[k] === code) last = k; else if (k - last > gapMax) break; k++; }
      if (last + 1 - s >= minLen) out.push({ t0: s, t1: last + 1, s: last + 1 - s });
      i = last + 1;
    }
    return out;
  }

  // climbs for the report: a steady rise of 6 m or more over a minute or more (dips under 1.5 m allowed). Gentler than the chart's 3% rule, so rolling routes count.
  function findClimbs(run) {
    var a = run.altS, n = run.n, out = [], i = 0; if (!run.has.alt) return out;
    while (i < n - 60) {
      var lo = i, mn = a[i]; if (!(a[i] === a[i])) { i++; continue; }
      var pk = i, mx = a[i], k = i + 1;
      while (k < n) { if (!(a[k] === a[k])) { k++; continue; } if (a[k] > mx) { mx = a[k]; pk = k; } if (a[k] < mn && pk === lo) { mn = a[k]; lo = k; mx = a[k]; pk = k; } else if (mx - a[k] > 1.5 && pk > lo) break; else if (a[k] < mn - 1.5) break; k++; }
      if (pk - lo >= 60 && mx - mn >= 6) { out.push({ i0: lo, i1: pk }); i = pk + 1; } else i = Math.max(i + 1, Math.min(k, i + 30));
    }
    return out;
  }
  // ---------- facts ----------
  function baseFacts(kind, o, dec) {
    var sport = dec && dec.sport, sub = dec && dec.subSport;
    return { kind: kind, start: o.start || 0, sport: sport, sub: sub, type: kind + ":" + typeKey(sport, sub), typeName: typeName(kind, sport, sub), unit: o.unit || 1000, uname: (o.unit || 1000) > 1000 ? "mi" : "km", maxHr: o.maxHr, age: o.age || 35, issues: [], evaluable: [], balance: null, hrOk: false };
  }
  function rangeOf(o, maxHr, dflt) { var r = o.rangeBpm; if (r && r.lo > 0 && r.hi > r.lo && maxHr > 0) return { lo: r.lo / maxHr, hi: r.hi / maxHr }; return dflt; }
  function ageMax(age) { return Math.round(208 - 0.7 * (age || 35)); }
  function factsRun(run, c, o) {
    o = o || {}; var F = baseFacts("run", { start: run.t0, unit: c.unit, maxHr: c.maxHr, age: o.age }, { sport: run.sport, subSport: run.session && run.session.subSport });
    F.key = Math.round(run.t0) + "|" + F.type; F.durSec = run.n - 1; F.dist = run.tot.dist; F.moving = run.tot.moving; var n = run.n, i, ageLim = ageMax(F.age) + 12;
    F.hrOk = !!run.has.hr;
    var hrRaw = run.hr, cadA = run.has.cad ? run.cad : null, tr = run.has.hr ? hrTrust(hrRaw, cadA, run.spd, { kind: "run", limit: Math.max(ageLim, 205) }) : { bad: new Uint8Array(n), events: [], badSecs: 0, pct: 0, unreliable: false };
    F.trust = tr;
    var hrM = new Float64Array(n); for (i = 0; i < n; i++) hrM[i] = tr.bad[i] ? NaN : hrRaw[i];
    var hrS = ma(hrM, 5); F.hrS = hrS;
    var rng = rangeOf(o, c.maxHr, RANGE.run); F.generic = !o.rangeBpm; F.rng = rng; if (run.has.hr) { F.strip = strip(hrS, tr.bad, c.maxHr, rng); }
    var good = []; for (i = 0; i < n; i++) if (run.mv[i] && isn(hrM[i]) && hrM[i] > 0) good.push(hrM[i]);
    var paceKm = run.tot.moving > 0 ? run.tot.moving / (run.tot.dist / 1000) : NaN;
    var load = null; if (F.strip) { var s = F.strip.secs; load = Math.round((s.b * 1 + s.g * 2 + s.y * 3 + s.r * 4) / 60 * 10) / 10; }
    F.stats = { avgHr: good.length ? Math.round(mean(good)) : null, paceKm: isn(paceKm) ? Math.round(paceKm) : null, ef: isn(c.all.ef) && !tr.unreliable ? Math.round(c.all.ef * 1000) / 1000 : null, dc: c.dc && !tr.unreliable ? Math.round(c.dc.decoupling * 10) / 10 : null, load: load, redMin: F.strip ? F.strip.mins.r : null, durMin: Math.round((n - 1) / 60) };
    var U = c.unit, ev = F.evaluable, iss = F.issues;
    // HR trouble
    if (run.has.hr) { ev.push("hr-unreliable"); if (tr.unreliable) { var worst = tr.events.slice().sort(function (a, b) { return (b.t1 - b.t0) - (a.t1 - a.t0); })[0]; iss.push({ id: "hr-unreliable", n: Math.round(tr.badSecs / 60 * 10) / 10, t0: worst.t0, t1: worst.t1, events: tr.events.slice(0, 3), txt: worst.txt }); } }
    var trusted = run.has.hr && tr.pct < 15;      // enough good readings to judge heart rate stretches
    // too high / too low (trusted HR only)
    if (trusted && F.strip) {
      ev.push("too-high"); ev.push("too-low"); var cls = F.strip.cls;
      var hi = stretches(cls, "r", 120, 15), tot = 0; hi.forEach(function (h) { tot += h.s; });
      if (hi.length) { hi.sort(function (a, b) { return b.s - a.s; }); iss.push({ id: "too-high", n: Math.round(tot / 60 * 10) / 10, t0: hi[0].t0, t1: hi[0].t1, count: hi.length, top: F.strip.hi }); }
      var allIn = F.strip.secs.g + F.strip.secs.y + F.strip.secs.r, tl = F.strip.secs.b + allIn;
      if (allIn >= 0.25 * tl) { var lowS = stretches(cls, "b", 180, 10, 300, Math.max(300, n - 180)).filter(function (h) { var mvs = 0; for (var q = h.t0; q < h.t1; q++) mvs += run.mv[q]; return mvs >= 0.8 * h.s; }); var lt = 0; lowS.forEach(function (h) { lt += h.s; }); if (lowS.length) { lowS.sort(function (a, b) { return b.s - a.s; }); iss.push({ id: "too-low", n: Math.round(lt / 60 * 10) / 10, t0: lowS[0].t0, t1: lowS[0].t1, low: F.strip.lo }); } }
    }
    // hills that steal from later
    if (run.has.alt && trusted) {
      ev.push("hill"); var best = null, cl = findClimbs(run);
      cl.forEach(function (cm, ci) {
        var i0 = cm.i0, i1 = cm.i1; if (i0 < 90) return;
        var pre = []; for (i = i0 - 60; i < i0; i++) if (run.mv[i] && isn(hrS[i])) pre.push(hrS[i]); if (pre.length < 25) return; var preHr = median(pre);
        var nextStart = ci + 1 < cl.length ? cl[ci + 1].i0 : n, j = i1, lim = Math.min(n, nextStart, i1 + 480);
        var peak = 0; for (i = Math.max(i0, i1 - 20); i < i1; i++) if (isn(hrS[i])) peak = Math.max(peak, hrS[i]); if (peak < preHr + 8) return;
        while (j < lim && !(isn(hrS[j]) && hrS[j] <= preHr + 5)) j++;
        var elev = j - i1; if (elev < 60) return;
        var a = 0, ac = 0, b = 0, bc = 0; for (i = i0 - 90; i < i0; i++) if (run.mv[i] && run.gapSpd[i] > 0.5) { a += run.gapSpd[i]; ac++; } for (i = i1; i < Math.min(n, j + 30); i++) if (run.mv[i] && run.gapSpd[i] > 0.5) { b += run.gapSpd[i]; bc++; }
        if (ac < 30 || bc < 20) return; var pa = U / (a / ac), pb = U / (b / bc), cost = pb - pa; if (cost < 8) return;
        var distAfter = (run.d[Math.min(n - 1, j + 30)] - run.d[i1]) / U, item = { id: "hill", n: Math.round(cost), t0: i0, t1: i1, upTo: j, elev: elev, preHr: Math.round(preHr), peak: Math.round(peak), distAfter: distAfter, totalSecs: Math.round(cost * distAfter) };
        if (!best || item.n * item.elev > best.n * best.elev) best = item;
      });
      if (best) iss.push(best);
    }
    // late fade
    var pc = c.pc;
    if (pc && pc.fadeKm != null) {
      ev.push("fade"); var row = c.rows.filter(function (r) { return r.k === pc.fadeKm; })[0];
      if (row) { var tail = c.rows.filter(function (r) { return r.k >= pc.fadeKm && r.full; }), tp = mean(tail.map(function (r) { return r.gapPace; })), cost2 = Math.round(tp - pc.base); if (cost2 >= 6) iss.push({ id: "fade", n: cost2, t0: row.i0, t1: run.n - 1, km: pc.fadeKm, totalSecs: Math.round(cost2 * (run.d[n - 1] - row.d0) / U) }); }
    }
    // heart rate drift
    if (c.dc && trusted) { ev.push("drift"); if (c.dc.decoupling >= 5) { var mid = c.dc.mid; iss.push({ id: "drift", n: Math.round(c.dc.decoupling * 10) / 10, t0: mid, t1: run.n - 1, hrUp: Math.round(c.dc.hrDrift * 10) / 10, secsPerUnit: Math.round(U / (run.tot.dist / run.tot.moving) * (c.dc.decoupling - 5) / 100) }); } }
    F.balance = balanceOf(run);
    return F;
  }
  // left/right balance (stance_time_balance). Absent field says nothing.
  function balanceOf(run) {
    if (!run.has || !run.has.bal) return null; var n = run.n, i, blocks = [];
    for (var b = 0; b + 60 <= n; b += 60) { var s = 0, c = 0; for (i = b; i < b + 60; i++) if (run.mv[i] && isn(run.bal[i])) { s += run.bal[i]; c++; } blocks.push(c >= 30 ? s / c : NaN); }
    var valid = blocks.filter(isn); if (valid.length < 6) return null;
    var first = blocks.slice(0, 10).filter(isn); var m0 = first.length >= 4 ? mean(first) : median(valid), overall = mean(valid), shift = null;
    for (var k = 0; k + 3 <= blocks.length; k++) {
      var w = mean(blocks.slice(k, k + 3)); if (!isn(w) || Math.abs(w - m0) < 2.5) continue;
      var rest = mean(blocks.slice(k)), sign = w > m0 ? 1 : -1; if (Math.abs(rest - m0) < 2 || (rest - m0) * sign <= 0) continue;
      var j0 = k; while (j0 < k + 3 && Math.abs(blocks[j0] - m0) < Math.abs(rest - m0) / 2) j0++; shift = { minute: j0, v: Math.round(rest * 10) / 10 }; break;
    }
    return { start: Math.round(m0 * 10) / 10, mean: Math.round(overall * 10) / 10, shift: shift };
  }
  function balanceLine(F, hist) {      // the FIT field does not say which side the percentage belongs to, so no side is named
    var b = F.balance; if (!b || !b.shift) return null;
    var prior = hist.map(function (e) { return e.stats && e.stats.balStart; }).filter(isn), usual = prior.length ? mean(prior) : b.start, v = b.shift.v, share = v >= 50 ? v : 100 - v;
    return "Your balance shifted to " + Math.round(share) + "% on one side from minute " + b.shift.minute + ". Your usual is " + Math.round(usual >= 50 ? usual : 100 - usual) + "%. Worth noticing how that leg feels.";
  }

  function factsStrength(g, a, o) {
    o = o || {}; var F = baseFacts("strength", { start: g.t0, unit: 1000, maxHr: a.maxHr, age: o.age }, { sport: o.sport, subSport: o.subSport });
    F.key = Math.round(g.t0) + "|" + F.type; F.durSec = g.n - 1; F.hrOk = true; var n = g.n, i;
    var cadNone = null, tr = hrTrust(g.hr, cadNone, null, { kind: "strength", limit: Math.max(ageMax(F.age) + 12, 205) });
    // a strength grid carries heart rate only: cadence-lock checks are done by the caller with record data (o.cad)
    if (o.cad) { var t2 = hrTrust(g.hr, o.cad, null, { kind: "strength", limit: Math.max(ageMax(F.age) + 12, 205) }); tr = t2; }
    F.trust = tr; var hrM = new Float64Array(n); for (i = 0; i < n; i++) hrM[i] = tr.bad[i] ? NaN : g.hr[i];
    var hrS = ma(hrM, 3); F.hrS = hrS; var rg = rangeOf(o, a.maxHr, RANGE.strength); F.generic = !o.rangeBpm; F.rng = rg; F.strip = strip(hrS, tr.bad, a.maxHr, rg);
    var s = F.strip.secs, load = Math.round((s.b * 1 + s.g * 2 + s.y * 3 + s.r * 4) / 60 * 10) / 10;
    var trusted = tr.pct < 15, ev = F.evaluable, iss = F.issues;
    F.stats = { avgHr: Math.round(mean(Array.prototype.slice.call(hrM))), load: load, redMin: F.strip.mins.r, durMin: Math.round((n - 1) / 60), restAvg: isn(a.avgRest) ? Math.round(a.avgRest) : null, density: isn(a.density) ? Math.round(a.density * 100) : null, nEfforts: a.nEfforts };
    ev.push("hr-unreliable"); if (tr.unreliable) { var w = tr.events.slice().sort(function (x, y) { return (y.t1 - y.t0) - (x.t1 - x.t0); })[0]; iss.push({ id: "hr-unreliable", n: Math.round(tr.badSecs / 60 * 10) / 10, t0: w.t0, t1: w.t1, events: tr.events.slice(0, 3), txt: w.txt }); }
    if (trusted && a.rests && a.rests.length) {
      ev.push("rest-long"); ev.push("rest-early"); ev.push("recovery");
      var longR = a.tooLong.slice().sort(function (x, y) { return y.extra - x.extra; }), extra = 0; a.tooLong.forEach(function (r) { extra += Math.max(0, r.extra); });
      if (longR.length && extra >= 30) iss.push({ id: "rest-long", n: Math.round(extra), t0: longR[0].s, t1: longR[0].e, count: longR.length, floor: a.floor });
      var early = a.early.slice().sort(function (x, y) { return y.nextHr - x.nextHr; }); if (early.length >= 2) iss.push({ id: "rest-early", n: early.length, t0: early[0].s, t1: early[0].e, floor: a.floor });
      if (a.slow && a.slow.diff <= -3) iss.push({ id: "recovery", n: Math.round(-a.slow.diff * 10) / 10, t0: a.rests[Math.floor(a.rests.length / 2)].s, t1: a.rests[a.rests.length - 1].e });
    }
    return F;
  }

  // ---------- words ----------
  var FIX = {
    "hr-unreliable": { first: function () { return "Change your sensor location (upper arm or inner calf) or use a chest strap."; }, smaller: ["Wet the sensor and make sure it sits snug before you start.", "Wear the watch one finger higher on your arm, tight enough not to slide."], esc: "Use a chest strap for this kind of workout. The wrist readings stayed unreliable." },
    "too-high": { first: function (x) { return "Start about 10 beats under " + x.top + " and let the pace follow your heart rate for the first 10 minutes."; }, smaller: [function (x) { return "Check your heart rate at each mile or km marker and ease off when it is over " + x.top + "."; }, "Spend a bit longer on the warm up jog before the first push."], esc: function (x) { return "Take a 30 second walk each time your heart rate goes over " + x.top + ". The over-range time did not shrink."; } },
    "too-low": { first: function (x) { return "Once your heart rate falls under " + x.low + ", pick the pace up a little so the stretch still counts."; }, smaller: ["Use a pace alert for the quiet stretches.", "Plan the easy parts on purpose and the hard parts on purpose."], esc: function (x) { return "Set a target pace for the middle of the run and hold it. The low stretch did not shrink."; } },
    "hill": { first: function () { return "Take climbs a touch slower and steady to the top, then give yourself an easy minute at the crest."; }, smaller: ["Shorten your stride and keep your breathing smooth in the first third of each climb.", "Hold the same effort over the top before you speed up again."], esc: "Walk the steepest part of the climb next time. The cost after the hill did not shrink." },
    "fade": { first: function () { return "Start the first mile 10 to 15 seconds slower than you want, so there is some left late."; }, smaller: ["Take a drink or a gel near halfway.", "Run the first third by feel, not by the watch."], esc: "Plan your first mile 20 seconds slower than this run and hold that until halfway. The fade did not shrink." },
    "drift": { first: function () { return "Keep the early pace easy enough that your heart rate stays flat, and drink before and during the run."; }, smaller: ["Take a few sips about every 15 minutes.", "Try a cooler time of day for your longer runs."], esc: "Slow the middle third by 10 seconds per mile or km until your drift stays under 5 percent." },
    "rest-long": { first: function (x) { return "Start the next set once your heart rate is within 5 beats of " + x.floor + " instead of waiting longer."; }, smaller: ["Set a rest timer a little shorter than your average rest.", "Keep moving lightly between sets so you do not cool off."], esc: "Cap every rest at your ready time. The extra waiting did not shrink." },
    "rest-early": { first: function (x) { return "Wait until your heart rate is under " + (x.floor + 10) + " before you start the next set."; }, smaller: ["Breathe slowly for the first 20 seconds of each rest.", "Add 10 seconds to the rests that follow your biggest sets."], esc: "Add 15 seconds to every rest on the big lifts. Starting early did not improve." },
    "recovery": { first: function () { return "Breathe slowly through the first 30 seconds of each rest and keep your hands off your knees."; }, smaller: ["Walk lightly during rests instead of standing still.", "Sip water between sets."], esc: "Take one extra minute rest every fourth set. Recovery kept slowing." }
  };
  function pick(v, x) { return typeof v === "function" ? v(x) : v; }
  function whenSpan(x) { return fmtT(x.t0) + " to " + fmtT(x.t1); }
  function lostFull(x, F) {
    var u = F.uname;
    switch (x.id) {
      case "hr-unreliable": return x.events.length > 1 || x.events[0] ? "Heart rate looked unreliable: " + x.events.map(function (e) { return e.txt + (e.kind === "drop" ? "" : " from " + whenSpan(e)); }).slice(0, 2).join("; ") + "." : "Heart rate looked unreliable.";
      case "too-high": return "Heart rate was too high " + whenSpan(x) + (x.count > 1 ? " (and " + (x.count - 1) + " more stretch" + (x.count > 2 ? "es" : "") + ")" : "") + ": " + x.n + " minutes over the range.";
      case "too-low": return "Heart rate was too low " + whenSpan(x) + ", under " + x.low + " while you kept moving.";
      case "hill": return "Climb at minute " + Math.floor(x.t0 / 60) + " to " + Math.ceil(x.t1 / 60) + ": heart rate stayed elevated until " + Math.round(x.upTo / 60) + " and cost about " + x.n + " s/" + u + " after.";
      case "fade": return "You faded from " + u + " " + x.km + " (about " + fmtT(x.t0) + "): " + x.n + " s/" + u + " slower than your early pace.";
      case "drift": return "Heart rate drifted up " + x.hrUp + "% for the same pace from minute " + Math.round(x.t0 / 60) + ": effort cost went up " + x.n + "%.";
      case "rest-long": return "Rests ran long, for example " + whenSpan(x) + " (" + x.count + " in all): about " + fmtT(x.n) + " of extra waiting in total.";
      case "rest-early": return "You started " + x.n + " sets early, for example at " + fmtT(x.t1) + ", before your heart rate settled.";
      case "recovery": return "Recovery slowed: your heart rate fell " + x.n + " bpm less in the first 30 seconds of late rests.";
    }
    return "";
  }
  function lostShort(x, streak, prev, F) {
    var u = F.uname, names = { "hr-unreliable": "Heart rate looked unreliable", "too-high": "Heart rate too high", "too-low": "Heart rate too low", "hill": "A climb took more than it gave", "fade": "A late fade", "drift": "Heart rate drift", "rest-long": "Long rests", "rest-early": "Early set starts", "recovery": "Slower recovery" };
    var unitTxt = { "hr-unreliable": " min", "too-high": " min", "too-low": " min", "hill": " s/" + u, "fade": " s/" + u, "drift": "%", "rest-long": " s", "rest-early": "", "recovery": " bpm" }[x.id], move = prev == null ? "" : (x.n < prev * 0.95 ? ", smaller (" + prev + " to " + x.n + unitTxt + ")" : x.n > prev * 1.05 ? ", bigger (" + prev + " to " + x.n + unitTxt + ")" : ", about the same (" + x.n + unitTxt + ")");
    return names[x.id] + " again, " + ord(streak) + " session in a row" + move + ".";
  }
  function fixLine(x, F, streak, prev) {
    var f = FIX[x.id]; if (!f) return ""; var ctx = Object.assign({ floor: 0, top: 0, low: 0 }, x);
    if (streak <= 1) return pick(f.first, ctx);
    if (prev != null && x.n >= prev * 0.95) return pick(f.esc, ctx);
    return pick(f.smaller[(streak - 2) % f.smaller.length], ctx);
  }
  function expectLine(x, F, learning) {
    var u = F.uname;
    switch (x.id) {
      case "hill": return x.totalSecs >= 5 ? "A steadier climb could win back about " + x.totalSecs + " seconds on a route like this" : null;
      case "fade": return x.totalSecs >= 5 ? "Holding your early pace longer could be worth about " + Math.round(x.totalSecs / 2) + " seconds over this distance" : null;
      case "drift": return x.secsPerUnit > 0 ? "Keeping drift under 5% could take about " + x.secsPerUnit + " s/" + u + " off your second half" : null;
      case "too-high": return "Bringing half of the " + x.n + " over-range minutes back into range is realistic";
      case "too-low": return "Closing that dip could add about " + Math.round(x.n / 2) + " minutes in your range";
      case "rest-long": return "Trimming half of the extra waiting could save about " + Math.max(1, Math.round(x.n / 120)) + " minutes per session";
      case "rest-early": return "Fewer early starts should make your later sets feel steadier";
      case "recovery": return "Better breathing in rests could bring your recovery back toward your early-session level";
      case "hr-unreliable": return "Cleaner heart rate numbers, so the stretches and scores here can be trusted";
    }
    return null;
  }

  // ---------- history helpers ----------
  function sameType(hist, F) { return hist.filter(function (e) { return e.type === F.type && e.key !== F.key; }); }
  function build(F, hist, o) {
    o = o || {}; var allHist = hist || []; hist = allHist.filter(function (e) { return e && e.key !== F.key; });
    var same = sameType(hist, F).sort(function (a, b) { return b.start - a.start; });
    var prior = same.filter(function (e) { return e.start < F.start; });            // earlier files
    var roll = prior.filter(function (e) { return F.start - e.start <= 14 * DAY; });  // the 14-day roll
    var nRoll = roll.length, learning = nRoll < NEED, learnTag = learning ? " (learning you, " + nRoll + " of " + NEED + ")" : "";
    var R = { key: F.key, kind: F.kind, nRoll: nRoll, learning: learning, need: NEED, issues: F.issues, strip: F.strip || null, unreliable: !!(F.trust && F.trust.unreliable), recent: roll.slice(0, 6).map(function (e) { return { start: e.start, avgHr: e.stats && e.stats.avgHr, paceKm: e.stats && e.stats.paceKm }; }) };
    var prev = prior[0] || null, shown = [], trend = [], fixes = [], expect = [], praise = [];
    // classify each issue as new / repeat / fixed
    var cur = {}; F.issues.forEach(function (x) { cur[x.id] = x; });
    F.issues.forEach(function (x) {
      var streak = 1, prevN = null;
      if (prev && prev.issues && prev.issues[x.id]) { streak = 2; prevN = prev.issues[x.id].n; for (var k = 1; k < prior.length && prior[k].issues && prior[k].issues[x.id]; k++) streak++; }
      x.streak = streak; x.prevN = prevN; x.state = streak === 1 ? "new" : "again"; x.changed = prevN != null && Math.abs(x.n - prevN) >= 0.1 * Math.max(1, prevN);
    });
    // fixed: in the last file, evaluated now, not present now
    var fixed = [];
    if (prev && prev.issues) Object.keys(prev.issues).forEach(function (id) { if (!cur[id] && F.evaluable.indexOf(id) >= 0) fixed.push({ id: id, was: prev.issues[id].n, streak: 1 }); });
    var rank = function (x) { return x.state === "new" ? 0 : x.changed ? 1 : 2; };
    var ordered = F.issues.slice().sort(function (a, b) { return (a.id === "hr-unreliable" ? -1 : 0) - (b.id === "hr-unreliable" ? -1 : 0) || rank(a) - rank(b) || b.n - a.n; });
    shown = ordered.slice(0, 3); R.shown = shown;
    // LOST GROUND
    var lost = shown.map(function (x) { return x.state === "new" ? lostFull(x, F) : lostShort(x, x.streak, x.prevN, F); });
    if (F.issues.length > 3) lost.push("Plus " + (F.issues.length - 3) + " smaller thing" + (F.issues.length > 4 ? "s" : "") + " that did not make the top 3.");
    if (!shown.length) lost = [F.strip ? "Nothing stood out. You spent " + F.strip.mins.g + " of " + Math.round(F.strip.n / 60) + " minutes in your range." : "Nothing stood out in this file."];
    var G = F.generic ? " (generic guide)" : "", dep = { "too-high": 1, "too-low": 1 };
    if (F.generic) shown.forEach(function (x, k) { if (dep[x.id]) lost[k] += G; });
    R.lost = lost;
    // THE FIX
    shown.forEach(function (x) { if (fixes.length < 3) fixes.push(fixLine(x, F, x.streak, x.prevN) + (F.generic && dep[x.id] ? G : "")); });
    if (!shown.length) fixes.push(F.kind === "strength" ? "Keep your rests where they are. No change needed." : "No change needed. Keep doing what you did.");
    R.fix = fixes;
    // TRENDING
    var S = F.stats, base = {}, keys = F.kind === "run" ? ["avgHr", "paceKm", "ef", "dc", "load"] : ["avgHr", "restAvg", "load", "density"];
    keys.forEach(function (k) { var vals = roll.map(function (e) { return e.stats && e.stats[k]; }).filter(isn); base[k] = vals.length >= 1 ? mean(vals) : NaN; });
    R.base = base;
    var pm = function (sKm) { return fmtT(sKm * (F.unit / 1000)) + "/" + F.uname; };
    if (nRoll >= 1) {
      var bits = [], todayBits = [];
      if (F.kind === "run") { if (isn(base.avgHr) && S.avgHr) { bits.push("HR " + Math.round(base.avgHr)); todayBits.push("HR " + S.avgHr); } if (isn(base.paceKm) && S.paceKm) { bits.push(pm(base.paceKm)); todayBits.push(pm(S.paceKm)); } }
      else { if (isn(base.avgHr) && S.avgHr) { bits.push("HR " + Math.round(base.avgHr)); todayBits.push("HR " + S.avgHr); } if (isn(base.restAvg) && S.restAvg) { bits.push("rests of " + Math.round(base.restAvg) + " s"); todayBits.push(S.restAvg + " s"); } }
      var diffs = [];
      if (F.kind === "run") { if (isn(base.avgHr) && S.avgHr) diffs.push(Math.abs(S.avgHr / base.avgHr - 1)); if (isn(base.paceKm) && S.paceKm) diffs.push(Math.abs(S.paceKm / base.paceKm - 1)); if (isn(base.ef) && S.ef) diffs.push(Math.abs(S.ef / base.ef - 1)); }
      else { if (isn(base.avgHr) && S.avgHr) diffs.push(Math.abs(S.avgHr / base.avgHr - 1)); if (isn(base.restAvg) && S.restAvg) diffs.push(Math.abs(S.restAvg / base.restAvg - 1)); }
      var steady = diffs.length > 0 && Math.max.apply(null, diffs) < 0.03;
      if (bits.length && steady) trend.push("Steady: today matches your 14-day average (" + todayBits.join(", ") + ")." + learnTag);
      else if (bits.length) {
        trend.push("Your history shows " + bits.join(" at ") + (F.kind === "run" ? " (" + nRoll + " run" + (nRoll > 1 ? "s" : "") + " in 14 days)" : " (" + nRoll + " session" + (nRoll > 1 ? "s" : "") + ")") + ". You are at " + todayBits.join(" at ") + "." + learnTag);
        if (F.kind === "run" && isn(base.ef) && S.ef) { var d = (S.ef / base.ef - 1) * 100; if (Math.abs(d) >= 3) trend.push("That is about " + Math.abs(Math.round(d)) + "% " + (d > 0 ? "more" : "less") + " speed for each heartbeat than usual."); }
        else if (F.kind === "run" && !S.ef) trend.push("Heart rate was unreliable, so we cannot judge efficiency today.");
      } else trend.push("Not enough comparable numbers in your history yet." + learnTag);
    } else trend.push("No earlier " + F.typeName + " in the last 14 days is saved here yet." + learnTag);
    // benchmark: only when we really know it. We hold no age table, so we say what we use
    R.rangeNote = F.generic ? "No range set: using a generic guide (about " + Math.round(F.rng.lo * 100) + " to " + Math.round(F.rng.hi * 100) + "% of your max, " + (F.strip ? F.strip.lo + " to " + F.strip.hi : "") + " bpm)." : "Your range: " + (F.strip ? F.strip.lo + " to " + F.strip.hi : "") + " bpm."; R.generic = !!F.generic;
    fixed.forEach(function (f) { if (trend.length < 4) trend.push("Fixed: " + fixedName(f.id) + " is gone. It was " + f.was + fixedUnit(f.id, F) + " last time. Nice work." + (F.generic && dep[f.id] ? G : "")); });
    R.trend = trend.slice(0, 4); R.fixed = fixed;
    // EXPECT
    var ex = []; shown.forEach(function (x) { var l = expectLine(x, F, learning); if (l && ex.length < 2) ex.push(l + (F.generic && dep[x.id] ? G : "")); });
    if (!ex.length) ex.push("More of the same if you keep this up");
    ex = ex.map(function (l, i) { return (i === 0 ? "Estimate: " : "") + l + (i === ex.length - 1 ? "." : ";"); }); ex[ex.length - 1] = ex[ex.length - 1].replace(/;$/, ".");
    if (learning) ex.push("Estimates are rough while we are learning you, " + nRoll + " of " + NEED + ".");
    if (nRoll >= 3 && isn(base.load) && S.load && S.load >= 1.3 * base.load) ex.push("That was a heavy workout" + G + ". Check your watch's recovery numbers, and most important, how you feel.");
    R.expect = ex;
    R.balance = balanceLine(F, same);
    R.entry = entryOf(F, allHist);
    return R;
  }
  function fixedName(id) { return { "hr-unreliable": "the heart rate trouble", "too-high": "the over-range stretch", "too-low": "the low stretch", "hill": "the hill cost", "fade": "the late fade", "drift": "the heart rate drift", "rest-long": "the long rests", "rest-early": "the early starts", "recovery": "the slow recovery" }[id] || id; }
  function fixedUnit(id, F) { return { "hr-unreliable": " minutes", "too-high": " minutes", "too-low": " minutes", "hill": " s/" + F.uname, "fade": " s/" + F.uname, "drift": "%", "rest-long": " seconds", "rest-early": " sets", "recovery": " bpm" }[id] || ""; }
  function entryOf(F, hist) {
    var issues = {}; F.issues.forEach(function (x) { issues[x.id] = { n: x.n, t0: x.t0, t1: x.t1 }; });
    var st = Object.assign({}, F.stats); if (F.balance) { st.balStart = F.balance.start; st.balMean = F.balance.mean; }
    var old = (hist || []).filter(function (e) { return e.key === F.key; })[0];
    return { key: F.key, start: F.start, type: F.type, kind: F.kind, name: F.typeName, saved: Math.round(Date.now() / 1000), stats: st, issues: issues, checked: F.evaluable.slice(), feel: old && old.feel != null ? old.feel : null, dyk: old && old.dyk ? old.dyk : [] };
  }

  // ---------- memory ----------
  function memory(getStore) {
    var mem = [], usable = null;
    function store() { try { var s = getStore ? getStore() : null; if (!s) return null; var k = "__fgprobe"; s.setItem(k, "1"); s.removeItem(k); return s; } catch (e) { return null; } }
    function readAll() { var s = store(); usable = !!s; if (!s) return mem.slice(); try { var j = JSON.parse(s.getItem(KEY) || "null"); if (j && j.v === 1 && Array.isArray(j.e)) { mem = j.e; return j.e.slice(); } } catch (e) { } return mem.slice(); }
    function writeAll(list) { mem = list.slice(); var s = store(); usable = !!s; if (!s) return false; try { s.setItem(KEY, JSON.stringify({ v: 1, e: list })); return true; } catch (e) { usable = false; return false; } }
    return {
      all: readAll,
      usable: function () { if (usable === null) readAll(); return !!usable; },
      upsert: function (entry) { var l = readAll().filter(function (e) { return e.key !== entry.key; }); l.push(entry); l.sort(function (a, b) { return b.start - a.start; }); if (l.length > MAXKEEP) l = l.slice(0, MAXKEEP); return writeAll(l); },
      setFeel: function (key, v) { var l = readAll(), hit = false; l.forEach(function (e) { if (e.key === key) { e.feel = v; hit = true; } }); if (hit) writeAll(l); return hit; },
      clear: function () { mem = []; var s = store(); if (s) { try { s.removeItem(KEY); } catch (e) { } } return true; },
      setDyk: function (key, ids) { var l = readAll(), hit = false; l.forEach(function (e) { if (e.key === key) { e.dyk = ids; hit = true; } }); if (hit) writeAll(l); return hit; },
      count: function () { return readAll().length; }
    };
  }
  // multi-sport files (elliptical, treadmill, strength saved as one activity): cut out one segment so a strength report is about the strength part
  function segmentDec(dec, k) {
    var ss = (dec.sessions || []).filter(function (x) { return x.start != null && x.elapsed != null; }); if (ss.length < 2) return dec;
    var q = ss[k < 0 ? ss.length + k : k]; if (!q) return dec; var a = q.start - 1, b = q.start + q.elapsed + 1;
    return Object.assign({}, dec, { records: dec.records.filter(function (r) { return r.t >= a && r.t <= b; }), sets: (dec.sets || []).filter(function (x) { return x.end == null || (x.end >= a && x.end <= b + 5); }), session: Object.assign({}, dec.session, { sport: q.sport, subSport: q.subSport, start: q.start }), sport: q.sport, subSport: q.subSport, startTime: q.start });
  }
  function segmentTrust(dec, k, age) {      // heart rate trust for one part of a multi-part file (1 Hz heart rate and cadence from its records)
    var d = segmentDec(dec, k); if (d === dec) return null; var r = d.records.filter(function (x) { return x.t != null; }); if (r.length < 30) return null;
    var t0 = r[0].t, n = Math.floor(r[r.length - 1].t - t0) + 1, hr = new Float64Array(n), cad = new Float64Array(n), p = 0, i;
    for (i = 0; i < n; i++) { while (p < r.length - 1 && r[p + 1].t <= t0 + i) p++; hr[i] = r[p].hr > 0 ? r[p].hr : NaN; cad[i] = r[p].cad > 0 ? r[p].cad : NaN; }
    var kind = d.sport === 1 ? "run" : "strength", t = hrTrust(hr, cad, null, { kind: kind, limit: Math.max(ageMax(age) + 12, 205) });
    return { unreliable: t.unreliable, events: t.events, badSecs: t.badSecs, name: typeName(d.sport === 1 ? "run" : "strength", d.sport, d.subSport), sport: d.sport };
  }
  function addPartTrust(F, parts) {      // parts: segmentTrust results for the other parts of the file; the worst one is reported
    var bad = (parts || []).filter(function (p) { return p && p.unreliable; }).sort(function (x, y) { return y.badSecs - x.badSecs; })[0];
    if (bad && !F.issues.some(function (x) { return x.id === "hr-unreliable"; })) { var w = bad.events[0]; F.issues.push({ id: "hr-unreliable", n: Math.round(bad.badSecs / 60 * 10) / 10, t0: w.t0, t1: w.t1, events: [{ kind: w.kind, t0: w.t0, t1: w.t1, txt: w.txt + " in the " + bad.name + " part" }], txt: w.txt }); if (F.evaluable.indexOf("hr-unreliable") < 0) F.evaluable.push("hr-unreliable"); }
    return F;
  }
  var api = { segmentTrust: segmentTrust, addPartTrust: addPartTrust, findClimbs: findClimbs, segmentDec: segmentDec, factsRun: factsRun, factsStrength: factsStrength, build: build, memory: memory, hrTrust: hrTrust, strip: strip, balanceOf: balanceOf, balanceLine: balanceLine, fmtT: fmtT, ord: ord, RANGE: RANGE, NEED: NEED, KEY: KEY };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else { root.FGRun = root.FGRun || {}; root.FGRun.report = api; }
})(typeof self !== "undefined" ? self : this);
