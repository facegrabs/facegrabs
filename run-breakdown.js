/* FaceGrabs run breakdown page. Everything is computed in the browser from the FIT file(s) you drop in. Canvas charts, brush selection, synced hover. */
(function () {
  "use strict";
  var R = window.FGRun, I = R.insight, S = R.strength, RP = R.report, $ = function (id) { return document.getElementById(id); };
  var host = location.hostname, API = (host === "localhost" || host === "127.0.0.1") ? location.origin : "https://fg-banter.facegrabs-dev.workers.dev";
  var DPR = Math.min(2, window.devicePixelRatio || 1);
  var st = { files: [], unit: 1000, x: "d", pm: "pace", sm: 6, maxHr: 0, lanes: [], route: "pace", tgt: "A", A: null, B: null, view: null, hover: -1, wx: true, weather: null, pen: 0, hidden: {}, mode: "run", prof: Object.assign({}, I.PROF), scat: ["pace", "hr"], offsets: {} };
  var cache = {}, C = null, inv = null, agr = {}, strS = null;
  function V(n) { return getComputedStyle($("rb")).getPropertyValue(n).trim() || "#888"; }
  function say(t, e) { var n = $("rb-note"); n.textContent = t; n.className = "note" + (e ? " err" : ""); }
  function nn(x) { return x === x && x !== Infinity && x !== -Infinity; }
  var uname = function () { return st.unit > 1000 ? "mi" : "km"; };
  function fmtX(x) { return st.x === "d" ? x.toFixed(x < 10 ? 2 : 1) + " " + uname() : I.fmtT(x); }

  // ---------- metrics ----------
  var META = {
    pace: { label: function () { return { pace: "Pace", gap: "Grade-adjusted pace", heat: "Heat-adjusted pace" }[st.pm]; }, unit: function () { return "per " + uname(); }, fmt: I.fmtT, invert: true, col: "--s1", has: function () { return true; } },
    hr: { label: function () { return "Heart rate"; }, unit: function () { return "bpm"; }, fmt: function (v) { return Math.round(v); }, col: "--s2", has: function (r) { return r.has.hr; } },
    cad: { label: function () { return "Cadence"; }, unit: function () { return "spm"; }, fmt: function (v) { return Math.round(v); }, col: "--s3", has: function (r) { return r.has.cad; } },
    alt: { label: function () { return "Elevation"; }, unit: function () { return "m"; }, fmt: function (v) { return Math.round(v); }, col: "--v-mute", area: true, has: function (r) { return r.has.alt; } },
    grade: { label: function () { return "Grade"; }, unit: function () { return "%"; }, fmt: function (v) { return v.toFixed(1); }, col: "--s5", has: function (r) { return r.has.alt; } },
    resp: { label: function () { return "Breathing rate"; }, unit: function () { return "per min"; }, fmt: function (v) { return v.toFixed(0); }, col: "--s7", has: function (r) { return r.has.resp; } },
    gct: { label: function () { return "Ground contact"; }, unit: function () { return "ms"; }, fmt: function (v) { return Math.round(v); }, col: "--s4", has: function (r) { return r.has.gct; } },
    vo: { label: function () { return "Bounce"; }, unit: function () { return "mm"; }, fmt: function (v) { return v.toFixed(0); }, col: "--s5", has: function (r) { return r.has.vo; } },
    vr: { label: function () { return "Vertical ratio"; }, unit: function () { return "%"; }, fmt: function (v) { return v.toFixed(1); }, col: "--s7", has: function (r) { return r.has.vr; } },
    sl: { label: function () { return "Step length"; }, unit: function () { return "mm"; }, fmt: function (v) { return Math.round(v); }, col: "--s3", has: function (r) { return r.has.cad; } },
    effort: { label: function () { return "Effort (% of max HR)"; }, unit: function () { return "%"; }, fmt: function (v) { return Math.round(v); }, col: "--s2", has: function (r) { return r.has.hr; } },
    drift: { label: function () { return "HR against early baseline"; }, unit: function () { return "bpm"; }, fmt: function (v) { return (v >= 0 ? "+" : "") + Math.round(v); }, col: "--s2", has: function (r) { return r.has.hr; }, div: true }
  };
  function avail(run) { return Object.keys(META).filter(function (k) { return META[k].has(run); }); }
  function disp(run, key) {
    var ck = [run.id, key, st.sm, st.pm, st.unit, st.pen, st.maxHr].join("|"); if (cache[ck]) return cache[ck];
    var n = run.n, mv = run.mv, w = st.sm, o = new Float64Array(n), i, m;
    function masked(arr) { var a2 = new Float64Array(n); for (var j0 = 0; j0 < n; j0++) a2[j0] = arr[j0] > 0 ? arr[j0] : NaN; var q = R.ma(a2, w, mv); for (var j = 0; j < n; j++) o[j] = mv[j] && nn(q[j]) ? q[j] : NaN; }
    function topace(arr) { var q = R.ma(arr, w, mv); for (var j = 0; j < n; j++) o[j] = mv[j] && q[j] > 0.3 ? st.unit / q[j] : NaN; }
    switch (key) {
      case "pace": if (st.pm === "pace") topace(run.spd); else if (st.pm === "gap") topace(run.gapSpd); else { var h = new Float64Array(n); for (i = 0; i < n; i++) h[i] = run.gapSpd[i] * (1 + st.pen); topace(h); } break;
      case "hr": masked(run.hr); break; case "cad": masked(run.cad); break; case "resp": masked(run.resp); break; case "gct": masked(run.gct); break; case "vo": masked(run.vo); break; case "vr": masked(run.vr); break;
      case "alt": m = R.ma(run.altS, Math.min(w, 8)); for (i = 0; i < n; i++) o[i] = m[i]; break;
      case "grade": m = R.ma(run.gr, Math.max(w, 5), mv); for (i = 0; i < n; i++) o[i] = mv[i] ? m[i] * 100 : NaN; break;
      case "sl": var s = new Float64Array(n); for (i = 0; i < n; i++) s[i] = run.cad[i] > 100 ? run.spd[i] * 60 / run.cad[i] * 1000 : NaN; masked(s); break;
      case "effort": masked(run.hr); for (i = 0; i < n; i++) o[i] = o[i] / st.maxHr * 100; break;
      case "drift": masked(run.hr); var base = C ? C.T1.hr : 0; for (i = 0; i < n; i++) o[i] -= base; break;
    }
    cache[ck] = o; return o;
  }
  function xsOf(run, role) {
    var k = run.id + "|xs|" + st.x + "|" + st.unit + "|" + (role ? role.off : "p"); if (cache[k]) return cache[k]; var n = run.n, o = new Float64Array(n), i;
    if (st.x === "d") for (i = 0; i < n; i++) o[i] = run.d[i] / st.unit; else { var sh = role && role.dev ? run.t0 + role.off - st.files[0].run.t0 : 0; for (i = 0; i < n; i++) o[i] = i + sh; }
    cache[k] = o; return o;
  }
  function lb(xs, x) { var lo = 0, hi = xs.length - 1; while (lo < hi) { var m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; } return lo; }
  function niceTicks(a, b, n) { var span = b - a, raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p, step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p, t = [], v = Math.ceil(a / step) * step; for (; v <= b + 1e-9; v += step) t.push(v); return t; }
  function paceTicks(a, b) { var span = b - a, st2 = span > 240 ? 60 : span > 120 ? 30 : span > 60 ? 15 : span > 24 ? 10 : 5, t = [], v = Math.ceil(a / st2) * st2; for (; v <= b; v += st2) t.push(v); return t; }
  function setup(cv, w, h) { cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); cv.style.height = h + "px"; var g = cv.getContext("2d"); g.setTransform(DPR, 0, 0, DPR, 0, 0); return g; }
  function alpha(hex, a) { var c = hex.replace("#", ""); if (c.length === 3) c = c.split("").map(function (x) { return x + x; }).join(""); return "rgba(" + parseInt(c.slice(0, 2), 16) + "," + parseInt(c.slice(2, 4), 16) + "," + parseInt(c.slice(4, 6), 16) + "," + a + ")"; }
  function mix(a, b, t) { function p(h) { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map(function (x) { return x + x; }).join(""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; } var x = p(a), y = p(b); return "rgb(" + Math.round(x[0] + (y[0] - x[0]) * t) + "," + Math.round(x[1] + (y[1] - x[1]) * t) + "," + Math.round(x[2] + (y[2] - x[2]) * t) + ")"; }
  function seq(t) { t = Math.max(0, Math.min(1, t)); var z = [V("--z1"), V("--z2"), V("--z3"), V("--z4"), V("--z5")], k = t * 4, i = Math.min(3, Math.floor(k)); return mix(z[i], z[i + 1], k - i); }
  function div(t) { t = Math.max(-1, Math.min(1, t)); return t < 0 ? mix(V("--div-mid"), V("--div-lo"), -t) : mix(V("--div-mid"), V("--div-hi"), t); }
  var devCols = ["--s1", "--s2", "--s3", "--s5", "--s7"];

  // ---------- your report + report memory ----------
  var mem = RP.memory(function () { return window.localStorage; }), repKey = null, repCtx = null, nowFeel = null;
  function dstr(t) { try { return new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" }); } catch (e) { return ""; } }
  function pLines(a) { return a.map(function (l) { return "<p>" + esc(l) + "</p>"; }).join(""); }
  function renderReport() {
    var box = $("rb-report"), P = st.files[0]; if (!P) { box.hidden = true; return; }
    try {
      var F, hist = mem.all();
      if (st.mode === "run") F = RP.factsRun(P.run, C, { age: st.prof.age, rangeBpm: rangeBpm() });
      else { var a = sg.a; if (!a) { box.hidden = true; return; } F = RP.factsStrength(P.g, a, { age: st.prof.age, rangeBpm: rangeBpm(), sport: P.sdec && P.sdec.sport, subSport: P.sdec && P.sdec.subSport }); RP.addPartTrust(F, P.parts); }
      var rep = RP.build(F, hist, {}); repKey = F.key; repCtx = { key: F.key, type: F.type, start: F.start, prev: (hist.filter(function (e) { return e.type === F.type && e.key !== F.key && e.start < F.start; }).sort(function (x, y) { return y.start - x.start; })[0] || {}).dyk || [] };
      var saved = true; if (!st.noSave) saved = mem.upsert(rep.entry); nowFeel = rep.entry.feel;
      var strip = rep.strip, m = strip ? strip.mins : null, h = "<div class='rp-head'><h2>Your report</h2><span class='small'>" + esc(F.typeName) + ", " + dstr(F.start) + ", " + Math.round(F.durSec / 60) + " min</span></div>";
      if (strip) {
        h += "<div class='rp-strip' role='img' aria-label='Heart rate through the session: " + m.g + " minutes in range, " + m.y + " just over, " + m.r + " over, " + m.b + " below'>" + strip.buckets.map(function (b) { return "<i class='" + (b || "") + "'></i>"; }).join("") + "</div>";
        h += "<div class='rp-key'><span><i class='g'></i>In " + (rep.generic ? "generic " : "") + "range " + m.g + " min</span><span><i class='y'></i>Within 10% over " + m.y + " min</span><span><i class='r'></i>Over " + m.r + " min</span><span><i class='b'></i>Below range " + m.b + " min</span></div>";
        h += "<p class='small rp-rng" + (rep.generic ? " generic" : "") + "'>" + esc(rep.rangeNote) + "</p>";
      }
      h += "<div class='rp-parts'><section><h3>TRENDING</h3>" + pLines(rep.trend) + (rep.recent.length ? "<div class='rp-recent' aria-label='Your last sessions'>" + rep.recent.map(function (r) { return "<span>" + dstr(r.start) + (r.avgHr ? " HR " + r.avgHr : "") + "</span>"; }).join("") + "</div>" : "") + "</section>"
        + "<section><h3>LOST GROUND</h3>" + pLines(rep.lost) + "</section><section><h3>THE FIX</h3>" + pLines(rep.fix) + "</section><section><h3>EXPECT</h3>" + pLines(rep.expect) + "</section></div>";
      if (rep.balance) h += "<p class='rp-bal'>" + esc(rep.balance) + "</p>";
      h += "<div class='rp-feel' role='group' aria-label='How do you feel'><span>How do you feel after this one?</span>" + [1, 2, 3, 4, 5].map(function (v) { return "<button data-v='" + v + "' aria-pressed='" + (nowFeel === v) + "' title='" + ["rough", "tired", "okay", "good", "great"][v - 1] + "'>" + v + "</button>"; }).join("") + "<span class='small' id='rp-feel-s'>" + (nowFeel ? "Saved with this session." : "1 is rough, 5 is great. One tap.") + "</span></div>";
      h += "<p class='small rp-mem'><span id='rp-mem-t'>" + esc(memNote(saved)) + "</span><button id='rp-clear' type='button'>Clear my history</button></p>";
      box.innerHTML = h; box.hidden = false;
      Array.prototype.forEach.call(box.querySelectorAll(".rp-feel button"), function (b) { b.onclick = function () { var v = +b.dataset.v; nowFeel = v; var ok = st.noSave ? false : mem.setFeel(repKey, v); Array.prototype.forEach.call(box.querySelectorAll(".rp-feel button"), function (x) { x.setAttribute("aria-pressed", +x.dataset.v === v ? "true" : "false"); }); $("rp-feel-s").textContent = ok && mem.usable() ? "Saved with this session." : "Noted for now. This browser is not keeping history."; }; });
      $("rp-clear").onclick = function () { mem.clear(); st.noSave = true; renderReport(); $("rp-mem-t").textContent = "History cleared. This report is no longer being saved."; };
    } catch (e) { box.hidden = true; if (window.console) console.warn("report", e); }
  }
  function memNote(saved) { var n = mem.count(); return mem.usable() && saved !== false ? "History is saved in this browser on this computer. " + n + " session" + (n === 1 ? "" : "s") + " saved." + (st.noSave ? " This one is not being saved." : "") : "This browser is not letting the page keep history (private window or blocked storage). Your report still works."; }

  function readProf() { return { w: +$("rb-w").value || null, age: +$("rb-age").value || null, sex: $("rb-sex").value || null, hrRest: 60 }; }
  var RKEY = "fg-run-range-v1";
  function rangeBpm() { var lo = +$("rb-lo").value, hi = +$("rb-hi").value; return lo > 0 && hi > lo ? { lo: lo, hi: hi } : null; }
  function loadRange() { try { var j = JSON.parse(window.localStorage.getItem(RKEY) || "null"); if (j && j.hi > j.lo) { $("rb-lo").value = j.lo; $("rb-hi").value = j.hi; } } catch (e) { } }
  function saveRange() { try { var r = rangeBpm(); if (r) window.localStorage.setItem(RKEY, JSON.stringify(r)); else window.localStorage.removeItem(RKEY); } catch (e) { } }
  // ---------- loading ----------
  function classify(dec, name) {
    var isStr = dec.session && (dec.session.subSport === 20 || dec.session.sport === 10) || dec.sets.length > 0;
    var hasDist = dec.records.some(function (r) { return r.dist != null || r.lat != null; });
    if (isStr || !hasDist) return "strength"; return "run";
  }
  var uid = 0;
  function loadBuffers(list) {
    var out = [];
    list.forEach(function (f) {
      try { var dec = R.decodeFit(f.buf), kind = classify(dec, f.name), e = { name: f.name, dec: dec, kind: kind };
        if (kind === "run") { try { e.run = R.prepare(dec); e.run.id = "r" + (++uid); } catch (x) { if (dec.records.some(function (r) { return r.hr > 0; })) { e.kind = "strength"; } else throw x; } }
        if (e.kind === "strength") { var sdec = RP.segmentDec(dec, -1); e.sdec = sdec; e.g = S.grid(sdec); e.seg = S.segment(e.g); S.labelSets(sdec, e.g, e.seg.efforts); var age0 = +$("rb-age").value || 35; e.parts = []; for (var pk = 0; pk < (dec.sessions || []).length - 1; pk++) { try { e.parts.push(RP.segmentTrust(dec, pk, age0)); } catch (x2) { } } }
        out.push(e);
      } catch (x) { say(f.name + ": " + (x.message || "could not read this file"), true); }
    });
    if (!out.length) return;
    st.files = out; var p = out[0]; st.mode = p.kind; $("rb-app").hidden = p.kind !== "run"; $("rb-str").hidden = p.kind !== "strength";
    say("");
    st.noSave = false; if (p.kind === "run") startRun(); else startStrength();
  }
  function readFiles(files) {
    var list = Array.prototype.slice.call(files).filter(function (f) { return /\.fit$/i.test(f.name); }).slice(0, 5);
    if (!list.length) { say("Please choose a .fit file. If you downloaded a zip from Garmin Connect, unzip it first.", true); return; }
    say("Reading " + list.length + " file" + (list.length > 1 ? "s" : "") + "...");
    Promise.all(list.map(function (f) { return f.arrayBuffer().then(function (b) { return { name: f.name, buf: b }; }); })).then(function (l) { var t0 = performance.now(); loadBuffers(l); if (st.files.length) say("Done in " + Math.round(performance.now() - t0) + " ms."); });
  }

  // ---------- run mode ----------
  function startRun() {
    cache = {}; var runs = st.files.filter(function (f) { return f.kind === "run"; }), P = runs[0], run = P.run;
    P.role = { primary: true }; st.devs = []; st.cmp = null;
    runs.slice(1).forEach(function (f) { if (I.sameSession(run, f.run)) { var off = I.bestOffset(run, f.run); st.offsets[f.run.id] = off; f.role = { dev: true, off: off, ci: st.devs.length + 1 }; st.devs.push(f); } else if (!st.cmp) { f.role = { cmp: true, off: 0 }; st.cmp = f; } });
    P.role.ci = 0; st.unit = parseFloat($("rb-unit").value); st.maxHr = st.maxHr || R.guessMaxHr(run); $("c-max").value = st.maxHr;
    st.prof = readProf();
    st.weather = null; st.pen = 0; st.A = st.B = null; st.view = null; st.x = st.devs.length ? "t" : "d"; setSeg("c-x", st.x); st.pm = "pace"; setSeg("c-pm", "pace");
    st.hidden = {}; st.lanes = defaultLanes(run); fillSelects(run); compute(); renderAll();
    if (st.wx && run.has.gps) fetchWeather(run);
  }
  function defaultLanes(run) { var l = [["pace"]]; if (run.has.hr) l.push(["hr"]); if (run.has.alt) l.push(["alt"]); var f4 = run.has.cad ? "cad" : (run.has.resp ? "resp" : null); if (f4) l.push([f4]); return l; }
  function fillSelects(run) {
    var a = avail(run), opt = function (k) { return "<option value='" + k + "'>" + META[k].label() + "</option>"; };
    $("c-l4").innerHTML = a.filter(function (k) { return k !== "pace" && k !== "alt" && k !== "hr"; }).map(opt).join("") + "<option value='none'>(none)</option>";
    $("c-ov").innerHTML = "<option value='none'>none</option>" + a.filter(function (k) { return k !== "pace"; }).map(opt).join("");
    $("c-route").innerHTML = a.map(function (k) { return "<option value='" + k + "'>" + META[k].label() + "</option>"; }).join(""); $("c-route").value = st.route = "pace";
    $("sc-x").innerHTML = $("sc-y").innerHTML = a.map(opt).join(""); st.scat = [a.indexOf("pace") >= 0 ? "pace" : a[0], a.indexOf("hr") >= 0 ? "hr" : a[1] || a[0]]; $("sc-x").value = st.scat[0]; $("sc-y").value = st.scat[1];
    syncSelects();
  }
  function syncSelects() { var l4 = st.lanes[3] ? st.lanes[3][0] : "none"; if ($("c-l4").querySelector("option[value='" + l4 + "']")) $("c-l4").value = l4; var o = st.lanes[0] && st.lanes[0][1] ? st.lanes[0][1] : "none"; $("c-ov").value = $("c-ov").querySelector("option[value='" + o + "']") ? o : "none"; }
  function setSeg(id, v) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false"); }); }
  function compute() {
    var P = st.files[0], run = P.run; C = I.ctxOf(run, { unit: st.unit, pen: st.pen, maxHr: st.maxHr, weather: st.weather }); C.prof = st.prof;
    st.cC = st.cmp ? (function () { var c2 = I.ctxOf(st.cmp.run, { unit: st.unit, pen: st.pen, maxHr: st.maxHr }); c2.prof = st.prof; return c2; })() : null;
    inv = null; try { inv = I.investigate(C); } catch (e) { inv = []; }
    agr = {}; st.devs.forEach(function (f) { agr[f.run.id] = I.agree(run, f.run, st.offsets[f.run.id] || 0); });
  }
  function renderAll() { renderReport(); renderTiles(); renderDyk(); renderFind(); renderInv(); renderDev(); renderSel(); drawAll(); }
  function drawAll() { drawMain(); drawMap(); drawSplits(); drawScatter(); }

  function renderTiles() {
    var c = C, t = c.run.tot, a = c.all, T = [["Distance", (t.dist / st.unit).toFixed(2) + " " + uname(), "pace"], ["Moving time", I.fmtT(t.moving), "pace"], ["Avg pace", c.pm(a.pace) + " /" + uname(), "pace"]];
    if (st.pm !== "pace" || true) T.push(["Grade adjusted", c.pm(a.gapPace) + " /" + uname(), "gap"]);
    if (nn(a.hr)) T.push(["Avg HR", Math.round(a.hr) + " bpm", "hr"]); if (nn(a.cad)) T.push(["Cadence", Math.round(a.cad) + " spm", "cad"]);
    if (c.run.has.alt) T.push(["Climbing", Math.round(t.ascent) + " m", "alt"]); if (c.dc) T.push(["Efficiency change", (-c.dc.decoupling).toFixed(1) + "%", "hr"]);
    if (st.weather) T.push(["Temperature", Math.round(st.weather.temp) + " C", "pace"]);
    $("rb-tiles").innerHTML = T.map(function (x, i) { return "<button class='tile' data-k='" + x[2] + "'><small>" + x[0] + "</small><b>" + x[1] + "</b></button>"; }).join("");
    Array.prototype.forEach.call($("rb-tiles").querySelectorAll(".tile"), function (b) { b.onclick = function () { explainMetric(b.dataset.k, 0, C.run.n); }; });
  }
  function impactHtml(im) { if (!im) return ""; return "<div class='big'>" + im.big + "</div><div class='lab'>" + im.label + "</div>"; }
  function methodHtml(im) { return im ? "<details><summary>How we worked this out</summary>" + esc(im.method) + "</details>" : ""; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function renderDyk() {
    var o = st.cC && st.cC.run ? st.cC : null, all = I.discover(C, o, 8), seen = {}, d = [], prev = repCtx && repCtx.prev || [];
    all.forEach(function (r) { var k = r.impact && r.impact.big ? r.impact.big : r.id; if (!seen[k]) { seen[k] = 1; r.again = prev.indexOf(r.id) >= 0; d.push(r); } });      // one card per number
    d = d.filter(function (r) { return !r.again; }).concat(d.filter(function (r) { return r.again; })).slice(0, 3);                                                  // new first, repeats last
    if (repCtx) { try { mem.setDyk(repCtx.key, d.map(function (r) { return r.id; })); } catch (e) { } }
    $("rb-dyk-card").hidden = !d.length;
    $("rb-dyk").innerHTML = d.map(function (r, i) { return "<div class='ins'>" + (r.again ? "<div class='lab'>Again, same as last time</div>" : "") + impactHtml(r.impact) + "<p>" + esc(r.text) + "</p><button class='btn sm primary' data-i='" + i + "'>Show me</button>" + methodHtml(r.impact) + "</div>"; }).join("");
    Array.prototype.forEach.call($("rb-dyk").querySelectorAll("button"), function (b) { b.onclick = function () { applyView(d[+b.dataset.i].view); $("cw-main").scrollIntoView({ behavior: "smooth", block: "center" }); }; });
  }
  function applyView(v) {
    if (!v) return; if (v.x) { st.x = v.x; setSeg("c-x", st.x); } if (v.paceMode) { st.pm = v.paceMode; setSeg("c-pm", st.pm); }
    if (v.lanes) st.lanes = v.lanes.map(function (l) { return l.filter(function (k) { return k === "pace" || k === "gap" || META[k]; }).map(function (k) { return k === "gap" ? "pace" : k; }); }); if (v.lanes && v.lanes.some(function (l) { return l[0] === "gap"; })) { st.pm = "gap"; setSeg("c-pm", "gap"); }
    if (v.scatter) { st.scat = v.scatter.slice(); $("sc-x").value = st.scat[0]; $("sc-y").value = st.scat[1]; }
    st.A = v.A ? v.A.slice() : null; st.B = v.B ? v.B.slice() : null; st.view = null; cache = {}; syncSelects(); renderSel(); drawAll();
  }
  function renderFind() {
    var f = I.findings(C); $("rb-find").innerHTML = f.map(function (x) { return "<div class='ins'>" + impactHtml(x.impact) + "<p>" + esc(x.text) + "</p>" + methodHtml(x.impact) + "</div>"; }).join("");
  }
  // investigation: step through candidate causes
  function renderInv() {
    $("rb-inv-card").hidden = !inv || !inv.length; if (!inv || !inv.length) return;
    $("rb-inv").innerHTML = inv.map(function (x, k) { return "<div class='ins' data-k='" + k + "'><p><b>Here is what we noticed.</b> " + esc(x.notice) + "</p><canvas class='mini' height='120'></canvas><div class='steps'></div><button class='btn sm primary go'>Check the first cause</button></div>"; }).join("");
    Array.prototype.forEach.call($("rb-inv").querySelectorAll(".ins"), function (el) {
      var x = inv[+el.dataset.k], i = -1, btn = el.querySelector(".go"), cv = el.querySelector("canvas"), steps = el.querySelector(".steps");
      drawMini(cv, x, null);
      btn.onclick = function () {
        i++; if (i < x.tests.length) { var t = x.tests[i]; steps.insertAdjacentHTML("beforeend", "<div class='step'>Checking " + esc(t.name) + ": " + (t.strength >= 0.55 ? "matches strongly" : t.strength >= 0.35 ? "matches moderately" : "weak match") + " (" + Math.round(t.strength * 100) + " out of 100).</div>"); drawMini(cv, x, t); btn.textContent = i < x.tests.length - 1 ? "Check the next cause" : "See the conclusion"; }
        else { steps.insertAdjacentHTML("beforeend", "<div class='step'><b>" + esc(x.conclusion) + "</b></div>"); btn.hidden = true; if (x.best && x.best.key2) { var b2 = document.createElement("button"); b2.className = "btn sm"; b2.textContent = "Show this on the main chart"; b2.onclick = function () { st.lanes = [[x.an.key === "spd" ? "pace" : x.an.key], [x.best.key2 === "spd" ? "pace" : x.best.key2], ["alt"]].filter(function (l, j, a) { return a.findIndex(function (q) { return q[0] === l[0]; }) === j && (l[0] === "pace" || META[l[0]]); }); st.A = [x.an.i0, x.an.i1]; syncSelects(); renderSel(); drawAll(); $("cw-main").scrollIntoView({ behavior: "smooth", block: "center" }); }; el.appendChild(b2); } }
      };
    });
  }
  function drawMini(cv, x, t) {
    var w = cv.clientWidth || 600, h = 120, g = setup(cv, w, h), run = C.run, a = x.an, pad = 120, i0 = Math.max(0, a.i0 - pad), i1 = Math.min(run.n, a.i1 + pad), L = 6, W = w - 12;
    g.fillStyle = V("--v-surface"); g.fillRect(0, 0, w, h);
    g.fillStyle = alpha(V("--sel-b"), 0.16); g.fillRect(L + (a.i0 - i0) / (i1 - i0) * W, 4, (a.i1 - a.i0) / (i1 - i0) * W, h - 8);
    function line(arr, col, lw, dash) { var mn = Infinity, mx = -Infinity, i; for (i = i0; i < i1; i++) if (nn(arr[i])) { mn = Math.min(mn, arr[i]); mx = Math.max(mx, arr[i]); } if (!(mx > mn)) return; g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.beginPath(); var on = false; for (i = i0; i < i1; i += 2) { if (!nn(arr[i])) { on = false; continue; } var px = L + (i - i0) / (i1 - i0) * W, py = h - 10 - (arr[i] - mn) / (mx - mn) * (h - 20); if (on) g.lineTo(px, py); else { g.moveTo(px, py); on = true; } } g.stroke(); g.setLineDash([]); }
    line(x.an.m, V("--s2"), 2.2); if (t) line(t.arr === undefined ? [] : t.arr, V("--s1"), 2, [5, 4]);
    g.font = "11px system-ui,sans-serif"; g.fillStyle = V("--v-ink2"); g.fillText(x.an.name + " (solid)" + (t ? " against " + t.name + " (dashed), both scaled to fit" : ""), L + 2, 12);
  }
  function renderDev() {
    $("rb-dev-card").hidden = !st.devs.length; if (!st.devs.length) return; var P = st.files[0], html = "";
    html += "<p class='small'>Lines are aligned by timestamp. Nudge a device if its clock is off.</p>";
    st.devs.forEach(function (f) {
      var ag = agr[f.run.id], ms = ag.metrics; html += "<div class='ins'><b><span style='color:" + V(devCols[f.role.ci]) + "'>&#9632;</span> " + esc(f.name) + " against " + esc(P.name) + "</b><label class='small'>Clock offset <input type='number' class='off' data-id='" + f.run.id + "' value='" + (st.offsets[f.run.id] || 0) + "' min='-60' max='60' style='width:64px'> s</label>";
      html += "<table class='cmp'><tr><th>Measure</th><th>Mean difference</th><th>Typical gap</th><th>Within tolerance</th></tr>" + Object.keys(ms).map(function (k) { var m = ms[k]; return "<tr><td>" + m.name + "</td><td>" + (m.mean >= 0 ? "+" : "") + m.mean.toFixed(m.unit === "m/s" ? 2 : 1) + " " + m.unit + "</td><td>" + m.mad.toFixed(m.unit === "m/s" ? 2 : 1) + "</td><td>" + m.within.toFixed(0) + "% (within " + m.tol + " " + m.unit + ")</td></tr>"; }).join("") + "</table>";
      html += ag.zones.length ? "<p class='small' style='margin-top:6px'>Where they disagree (click to see):</p>" + ag.zones.slice(0, 6).map(function (z, i) { return "<button class='btn sm zone' data-id='" + f.run.id + "' data-i='" + i + "'>" + esc(z.name) + " at " + I.fmtT(z.i0) + ", " + z.s + " s" + (z.dropout ? ", no reading" : ", off by " + Math.abs(z.mean).toFixed(z.unit === "m/s" ? 1 : 0) + " " + z.unit) + "</button> "; }).join("") : "<p class='small'>No stretch where they disagree by more than the limits.</p>";
      html += "</div>";
    }); $("rb-dev").innerHTML = html;
    Array.prototype.forEach.call($("rb-dev").querySelectorAll(".off"), function (inp) { inp.onchange = function () { st.offsets[inp.dataset.id] = +inp.value || 0; st.files.forEach(function (f) { if (f.run && f.run.id === inp.dataset.id) f.role.off = +inp.value || 0; }); cache = {}; agr[inp.dataset.id] = I.agree(P.run, st.files.find(function (f) { return f.run.id === inp.dataset.id; }).run, +inp.value || 0); renderDev(); drawAll(); }; });
    Array.prototype.forEach.call($("rb-dev").querySelectorAll(".zone"), function (b) { b.onclick = function () { var z = agr[b.dataset.id].zones[+b.dataset.i]; st.x = "t"; setSeg("c-x", "t"); st.A = [Math.max(0, z.i0 - 5), z.i1 + 5]; st.B = null; st.lanes = [[z.key === "spd" ? "pace" : (z.key === "gps" ? "pace" : z.key)], ["alt"]].filter(function (l) { return META[l[0]]; }); if (z.key === "hr" || z.key === "cad") st.lanes = [[z.key], ["pace"]]; syncSelects(); zoomTo(st.A); renderSel(); drawAll(); $("cw-main").scrollIntoView({ behavior: "smooth", block: "center" }); }; });
  }

  // ---------- main chart ----------
  var G = { L: 52, R: 10, laneH: 108, top: 6, W: 800 };
  function viewRange() { var P = st.files[0].run, xs = xsOf(P, null); if (st.view) return st.view; return [Math.max(0, st.x === "t" ? 0 : xs[0]), xs[P.n - 1] + (st.x === "d" ? 0 : 0)]; }
  function laneKeys() { return st.lanes.map(function (l) { return l.filter(function (k) { return META[k] && META[k].has(st.files[0].run); }); }).filter(function (l) { return l.length; }); }
  function agg(xs, arr, x0, x1, W) { var sum = new Float64Array(W), cnt = new Uint16Array(W), k = W / (x1 - x0), i = lb(xs, x0); for (; i < xs.length; i++) { var x = xs[i]; if (x > x1) break; var v = arr[i]; if (!nn(v)) continue; var c = Math.min(W - 1, Math.max(0, ((x - x0) * k) | 0)); sum[c] += v; cnt[c]++; } var o = new Float64Array(W); for (var j = 0; j < W; j++) o[j] = cnt[j] ? sum[j] / cnt[j] : NaN; return o; }
  function aggPts(xs, arr, x0, x1, W) {      // points to draw: raw samples when zoomed in, per-pixel means when zoomed out
    var i0 = Math.max(0, lb(xs, x0) - 1), i1 = Math.min(xs.length - 1, lb(xs, x1) + 1), px = [], pv = [], i;
    if (i1 - i0 <= 2 * W) { for (i = i0; i <= i1; i++) { px.push(xs[i]); pv.push(arr[i]); } return { x: px, v: pv, cols: false }; }
    var a = agg(xs, arr, x0, x1, W); for (i = 0; i < W; i++) if (nn(a[i])) { px.push(x0 + (i + 0.5) / W * (x1 - x0)); pv.push(a[i]); } return { x: px, v: pv, cols: true };
  }
  function lanesOf() { return laneKeys(); }
  function mainSize() { var n = lanesOf().length; return { lanes: n, h: G.top + n * (G.laneH + 10) + 44 + 20 }; }
  function drawMain() {
    var P = st.files[0], run = P.run, cv = $("cv-main"), w = cv.parentNode.clientWidth || 800, lanes = lanesOf(), sz = mainSize(); G.W = w - G.L - G.R;
    var g = setup(cv, w, sz.h); setup($("ov-main"), w, sz.h); $("ov-main").style.width = "100%";
    g.fillStyle = V("--v-surface"); g.fillRect(0, 0, w, sz.h); var vr = viewRange(), x0 = vr[0], x1 = vr[1]; if (!(x1 > x0)) return; var W = Math.floor(G.W), xs = xsOf(run, null), px = function (x) { return G.L + (x - x0) / (x1 - x0) * G.W; };
    g.font = "11px system-ui,sans-serif"; var legend = [], y = G.top; lane_geo = [];
    lanes.forEach(function (keys, li) {
      var top = y, h = G.laneH, key = keys[0], m = META[key], two = keys.length > 1;
      // series list: primary file, devices, compare run
      var series = [{ run: run, xs: xs, role: P.role, col: st.devs.length ? V(devCols[0]) : V(m.col), key: key }];
      st.devs.forEach(function (f) { if (!st.hidden[f.run.id]) series.push({ run: f.run, xs: xsOf(f.run, f.role), role: f.role, col: V(devCols[f.role.ci]), key: key, dev: true }); });
      if (st.cmp && !st.hidden[st.cmp.run.id] && st.devs.length === 0) series.push({ run: st.cmp.run, xs: xsOf(st.cmp.run, st.cmp.role), col: V(m.col), key: key, cmp: true });
      series.forEach(function (s) { if (!META[key].has(s.run)) s.skip = true; else s.agg = aggPts(s.xs, disp(s.run, key), x0, x1, W); });
      var vals = []; series.forEach(function (s) { if (!s.skip) s.agg.v.forEach(function (v) { if (nn(v)) vals.push(v); }); });
      if (!vals.length) { g.fillStyle = V("--v-mute"); g.fillText(m.label() + ": no data", G.L, top + 14); y += h + 10; return; }
      vals.sort(function (a, b) { return a - b; }); var lo = vals[Math.floor(vals.length * (m.area || m.div ? 0 : 0.02))], hi = vals[Math.min(vals.length - 1, Math.floor(vals.length * (m.area || m.div ? 0.999 : 0.98)))], pd = (hi - lo) * 0.1 || 1; lo -= pd; hi += pd; if (m.div) { var ab = Math.max(Math.abs(lo), Math.abs(hi)); lo = -ab; hi = ab; }
      var cl = function (t) { return Math.max(-0.02, Math.min(1.02, t)); }, py = function (v) { return top + h - cl((v - lo) / (hi - lo)) * h; }; if (m.invert) py = function (v) { return top + cl((v - lo) / (hi - lo)) * h; };
      // grid + y labels
      g.strokeStyle = V("--v-grid"); g.lineWidth = 1; g.fillStyle = V("--v-ink2"); g.textAlign = "right";
      (m.invert ? paceTicks(lo, hi) : niceTicks(lo, hi, 3)).forEach(function (t) { var yy = Math.round(py(t)) + 0.5; g.beginPath(); g.moveTo(G.L, yy); g.lineTo(G.L + G.W, yy); g.stroke(); g.fillText(m.fmt(t), G.L - 6, yy + 4); });
      g.textAlign = "left";
      // stops (time axis) and selections
      if (st.x === "t") { g.fillStyle = alpha(V("--v-mute"), 0.18); run.tot.stops.forEach(function (s) { g.fillRect(px(s.i0), top, Math.max(1, px(s.i1) - px(s.i0)), h); }); }
      [["A", st.A, V("--sel-a")], ["B", st.B, V("--sel-b")]].forEach(function (q) { if (!q[1]) return; var a = px(xs[Math.min(run.n - 1, q[1][0])]), b = px(xs[Math.min(run.n - 1, Math.max(0, q[1][1] - 1))]); g.fillStyle = alpha(q[2], 0.15); g.fillRect(a, top, Math.max(2, b - a), h); g.fillStyle = q[2]; g.font = "bold 11px system-ui,sans-serif"; g.fillText(q[0], a + 3, top + 11); g.font = "11px system-ui,sans-serif"; });
      // lines
      function plot(a, col, lw, dash, fill, yfn) { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.lineJoin = "round"; g.beginPath(); var on = false, lastx = -1e9, cw = (x1 - x0) / W; for (var c = 0; c < a.v.length; c++) { var v = a.v[c]; if (!nn(v)) { on = false; continue; } var xv = a.x[c]; if (xv < x0 - cw * 2 || xv > x1 + cw * 2) { on = false; continue; } if (a.cols && xv - lastx > cw * 3.5) on = false; lastx = xv; var xx = G.L + (xv - x0) / (x1 - x0) * G.W, yy = yfn(v); if (on) g.lineTo(xx, yy); else { g.moveTo(xx, yy); on = true; } } g.stroke(); g.setLineDash([]); }
      if (m.area) { g.beginPath(); var started = false, A0 = series[0].agg, lastxx = G.L; for (var c = 0; c < A0.v.length; c++) { var v = A0.v[c]; if (!nn(v)) continue; var axx = G.L + (A0.x[c] - x0) / (x1 - x0) * G.W; if (axx < G.L || axx > G.L + G.W) continue; if (!started) { g.moveTo(axx, top + h); started = true; } g.lineTo(axx, py(v)); lastxx = axx; } if (started) { g.lineTo(lastxx, top + h); g.closePath(); g.fillStyle = alpha(V(m.col), 0.18); g.fill(); } }
      series.forEach(function (s) { if (s.skip) return; plot(s.agg, s.cmp ? alpha(s.col, 0.7) : s.col, s.cmp ? 1.6 : 2, s.cmp ? [6, 4] : null, false, py); });
      // overlay metric, indexed to its own range
      if (two) { var k2 = keys[1], m2 = META[k2], a2 = aggPts(xs, disp(run, k2), x0, x1, W), v2 = a2.v.filter(nn).sort(function (a, b) { return a - b; }); if (v2.length) { var l2 = v2[Math.floor(v2.length * 0.02)], h2 = v2[Math.floor(v2.length * 0.98)] || l2 + 1, py2 = function (v) { return top + h - Math.max(0, Math.min(1, (v - l2) / (h2 - l2 || 1))) * h; }; if (m2.invert) py2 = function (v) { return top + Math.max(0, Math.min(1, (v - l2) / (h2 - l2 || 1))) * h; }; plot(a2, V(m2.col), 2, [2, 2], false, py2); legend.push([m2.label() + " (scaled to fit)", V(m2.col)]); } }
      g.fillStyle = V("--v-ink2"); g.font = "600 11px system-ui,sans-serif"; g.fillText(m.label() + (two ? " and " + META[keys[1]].label() : "") + " (" + m.unit() + ")", G.L + 4, top + 11); g.font = "11px system-ui,sans-serif";
      y += h + 10; lane_geo[li] = { top: top, h: h, lo: lo, hi: hi, key: key, inv: m.invert };
    });
    // zone ribbon and effort strip
    var zy = y + 2; g.fillStyle = V("--v-ink2"); g.fillText("HR zone", 4, zy + 10); g.fillText("Effort", 4, zy + 25);
    if (run.has.hr) { var ha = agg(xs, run.hr, x0, x1, W); for (var c2 = 0; c2 < W; c2++) if (nn(ha[c2])) { var z = R.zoneOf(ha[c2], st.maxHr); g.fillStyle = V("--z" + (z + 1)); g.fillRect(G.L + c2, zy, 1.2, 12); } }
    var pa = agg(xs, run.spd, x0, x1, W), med = (function () { var v = pa.filter(nn).sort(function (a, b) { return a - b; }); return v[v.length >> 1] || 1; })(); for (var c3 = 0; c3 < W; c3++) if (nn(pa[c3]) && pa[c3] > 0.3) { g.fillStyle = div(Math.max(-1, Math.min(1, (pa[c3] / med - 1) * 4))); g.fillRect(G.L + c3, zy + 15, 1.2, 12); }
    // x axis
    var ay = zy + 34; g.fillStyle = V("--v-ink2"); g.textAlign = "center"; (st.x === "d" ? niceTicks(x0, x1, 8) : niceTicks(x0, x1, 8)).forEach(function (t) { var xx = px(t); g.strokeStyle = V("--v-axis"); g.beginPath(); g.moveTo(xx + 0.5, zy + 28); g.lineTo(xx + 0.5, zy + 32); g.stroke(); g.fillText(st.x === "d" ? (t % 1 ? t.toFixed(1) : t) + "" : I.fmtT(t), xx, ay + 8); }); g.textAlign = "left"; g.fillText(st.x === "d" ? uname() : "time", G.L + G.W - 24, ay + 22);
    // legend
    var lg = []; if (st.devs.length) { lg.push({ id: run.id, name: P.name, col: V(devCols[0]) }); st.devs.forEach(function (f) { lg.push({ id: f.run.id, name: f.name, col: V(devCols[f.role.ci]) }); }); }
    if (st.cmp && !st.devs.length) lg.push({ id: st.cmp.run.id, name: st.cmp.name + " (dashed)", col: V("--v-ink2") });
    $("rb-leg").innerHTML = lg.map(function (l) { return "<button data-id='" + l.id + "' aria-pressed='" + (!st.hidden[l.id]) + "'><i style='background:" + l.col + "'></i>" + esc(l.name) + "</button>"; }).join("") + legend.map(function (l) { return "<span><i style='display:inline-block;width:14px;height:3px;background:" + l[1] + ";margin-right:5px'></i>" + esc(l[0]) + "</span>"; }).join("") + (run.has.hr ? "<span>Zones: <i style='display:inline-block;width:10px;height:10px;background:" + V("--z1") + "'></i>1 <i style='display:inline-block;width:10px;height:10px;background:" + V("--z3") + "'></i>3 <i style='display:inline-block;width:10px;height:10px;background:" + V("--z5") + "'></i>5</span>" : "");
    Array.prototype.forEach.call($("rb-leg").querySelectorAll("button"), function (b) { b.onclick = function () { st.hidden[b.dataset.id] = !st.hidden[b.dataset.id]; drawMain(); }; });
  }
  var lane_geo = [];
  function idxAtPx(ev) { var cv = $("ov-main"), r = cv.getBoundingClientRect(), x = ev.clientX - r.left, vr = viewRange(), xv = vr[0] + (x - G.L) / G.W * (vr[1] - vr[0]); if (x < G.L || x > G.L + G.W) return -1; return Math.max(0, Math.min(st.files[0].run.n - 1, lb(xsOf(st.files[0].run, null), xv))); }
  function laneAt(ev) { var r = $("ov-main").getBoundingClientRect(), y = ev.clientY - r.top; for (var i = 0; i < lane_geo.length; i++) if (lane_geo[i] && y >= lane_geo[i].top && y <= lane_geo[i].top + lane_geo[i].h) return lane_geo[i]; return null; }
  function drawHover(i, drag) {
    var cv = $("ov-main"), w = cv.parentNode.clientWidth, sz = mainSize(), g = setup(cv, w, sz.h), P = st.files[0], run = P.run, xs = xsOf(run, null), vr = viewRange(), tip = $("tip");
    if (drag) { var a = Math.min(drag[0], drag[1]), b = Math.max(drag[0], drag[1]); g.fillStyle = alpha(st.tgt === "A" ? V("--sel-a") : V("--sel-b"), 0.2); g.fillRect(G.L + (xs[a] - vr[0]) / (vr[1] - vr[0]) * G.W, 0, (xs[b] - xs[a]) / (vr[1] - vr[0]) * G.W, sz.h - 40); }
    if (i < 0) { tip.hidden = true; drawMapMarker(-1); return; }
    var x = G.L + (xs[i] - vr[0]) / (vr[1] - vr[0]) * G.W; g.strokeStyle = V("--v-ink"); g.globalAlpha = 0.5; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, sz.h - 40); g.stroke(); g.globalAlpha = 1;
    var rows = ["<b>" + fmtX(xs[i]) + "</b> &middot; " + I.fmtT(i) + " elapsed"];
    lane_geo.forEach(function (lg, li) { if (!lg) return; var keys = lanesOf()[li], k = keys[0], v = disp(run, k)[i], m = META[k]; if (nn(v)) { var yy = lg.top + (m.invert ? (v - lg.lo) / (lg.hi - lg.lo) : 1 - (v - lg.lo) / (lg.hi - lg.lo)) * lg.h; g.fillStyle = V(m.col); g.beginPath(); g.arc(x, yy, 4, 0, 7); g.fill(); g.strokeStyle = V("--v-surface"); g.lineWidth = 2; g.stroke(); rows.push("<i style='background:" + V(m.col) + "'></i>" + m.label() + " <b>" + m.fmt(v) + "</b> " + m.unit()); } else rows.push("<i style='background:" + V(m.col) + "'></i>" + m.label() + " -"); if (keys[1]) { var v2 = disp(run, keys[1])[i]; if (nn(v2)) rows.push("<i style='background:" + V(META[keys[1]].col) + "'></i>" + META[keys[1]].label() + " <b>" + META[keys[1]].fmt(v2) + "</b> " + META[keys[1]].unit()); } });
    st.devs.forEach(function (f) { var j = Math.round(run.t0 + i - f.run.t0 - (f.role.off || 0)); var k = lanesOf()[0][0]; var v = j >= 0 && j < f.run.n ? disp(f.run, k)[j] : NaN; if (nn(v)) rows.push("<i style='background:" + V(devCols[f.role.ci]) + "'></i>" + esc(f.name.slice(0, 22)) + " <b>" + META[k].fmt(v) + "</b>"); });
    tip.innerHTML = rows.join("<br>"); tip.hidden = false; var tw = tip.offsetWidth; tip.style.left = Math.min(w - tw - 4, Math.max(G.L, x + 12)) + "px"; tip.style.top = "10px";
    drawMapMarker(i); st.hover = i;
  }
  function setupMainEvents() {
    var ov = $("ov-main"), down = null;
    ov.addEventListener("pointermove", function (e) { var i = idxAtPx(e); if (down) { down.cur = i < 0 ? down.cur : i; drawHover(down.cur, [down.i, down.cur]); } else drawHover(i); });
    ov.addEventListener("pointerleave", function () { if (!down) drawHover(-1); });
    ov.addEventListener("pointerdown", function (e) { var i = idxAtPx(e); if (i < 0) return; down = { i: i, cur: i, x: e.clientX, lane: laneAt(e) }; ov.setPointerCapture(e.pointerId); });
    ov.addEventListener("pointerup", function (e) {
      if (!down) return; var d = down; down = null; ov.releasePointerCapture(e.pointerId);
      if (Math.abs(e.clientX - d.x) < 5) { var k = d.lane ? d.lane.key : "pace"; explainMetric(k, Math.max(0, d.i - 10), d.i + 10); drawHover(d.i); return; }
      var a = Math.min(d.i, d.cur), b = Math.max(d.i, d.cur) + 1; st[st.tgt] = [a, b]; if (st.tgt === "A" && !st.B) { /* ready for B */ } renderSel(); drawAll(); drawHover(-1);
    });
    ov.addEventListener("dblclick", function () { st.view = null; drawAll(); });
    ov.addEventListener("wheel", function (e) { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); var i = idxAtPx(e); if (i < 0) return; var vr = viewRange(), xs = xsOf(st.files[0].run, null), c = xs[i], f = e.deltaY > 0 ? 1.2 : 0.8; st.view = [Math.max(0, c - (c - vr[0]) * f), c + (vr[1] - c) * f]; drawAll(); }, { passive: false });
  }
  function zoomTo(sel) { var xs = xsOf(st.files[0].run, null); if (!sel) return; var a = xs[sel[0]], b = xs[Math.min(xs.length - 1, sel[1] - 1)], pd = (b - a) * 0.05 + 1e-6; st.view = [a - pd, b + pd]; }

  // ---------- selection panel and "what does this mean" ----------
  function renderSel() {
    var el = $("rb-sel"), run = st.files[0].run; if (!st.A && !st.B) { el.innerHTML = "<p class='small'>Drag on the chart to pick a stretch (A), then switch to B and pick another to compare them.</p>"; return; }
    var a = st.A ? R.rangeStats(run, st.A[0], st.A[1], C.ctx) : null, b = st.B ? R.rangeStats(run, st.B[0], st.B[1], C.ctx) : null, W = C.all;
    var rows = [["Distance", function (s) { return (s.dist / st.unit).toFixed(2) + " " + uname(); }], ["Moving time", function (s) { return I.fmtT(s.moving); }], ["Pace", function (s) { return C.pm(s.pace); }, "pace"], ["Grade adjusted", function (s) { return C.pm(s.gapPace); }, "pace"], ["Heart rate", function (s) { return nn(s.hr) ? Math.round(s.hr) : "-"; }, "num", "hr"], ["Cadence", function (s) { return nn(s.cad) ? Math.round(s.cad) : "-"; }, "num", "cad"], ["Climb / drop", function (s) { return Math.round(s.gain) + " / " + Math.round(s.loss) + " m"; }], ["Efficiency", function (s) { return nn(s.ef) ? s.ef.toFixed(2) : "-"; }, "num", "ef"], ["Ground contact", function (s) { return nn(s.gct) ? Math.round(s.gct) + " ms" : "-"; }]];
    var h = "<table class='cmp'><tr><th></th>" + (a ? "<th class='swa'>A</th>" : "") + (b ? "<th class='swb'>B</th>" : "") + "<th>Run</th>" + (a && b ? "<th>B - A</th>" : "") + "</tr>";
    rows.forEach(function (r) { var f = r[1]; h += "<tr><td>" + r[0] + "</td>" + (a ? "<td>" + f(a) + "</td>" : "") + (b ? "<td>" + f(b) + "</td>" : "") + "<td>" + f(W) + "</td>" + (a && b ? "<td>" + (r[2] === "pace" ? delta(b.pace, a.pace, r[0] === "Pace" ? "pace" : "gap", a, b) : (r[2] === "num" ? dnum(r[3], a, b) : "")) + "</td>" : "") + "</tr>"; });
    h += "</table><div class='bar' style='margin-top:8px'><button class='btn sm' id='s-clr'>Clear</button><button class='btn sm' id='s-explain'>What does this mean?</button></div>"; el.innerHTML = h;
    $("s-clr").onclick = function () { st.A = st.B = null; renderSel(); drawAll(); }; $("s-explain").onclick = function () { var s = st.A || st.B; explainMetric("pace", s[0], s[1]); };
  }
  function delta(b, a) { var d = b - a; return (d >= 0 ? "+" : "-") + I.fmtT(Math.abs(d)); }
  function dnum(k, a, b) { var d = k === "hr" ? b.hr - a.hr : k === "cad" ? b.cad - a.cad : k === "ef" ? b.ef - a.ef : NaN; return nn(d) ? (d >= 0 ? "+" : "") + (k === "ef" ? d.toFixed(2) : Math.round(d)) : ""; }
  function explainMetric(key, i0, i1) {
    var lines = I.meaning(C, key === "ef" ? "hr" : key, i0, i1), box = $("rb-mean"); box.hidden = false;
    $("rb-mean-t").innerHTML = "<p class='small' style='margin:0 0 4px'><b>" + (META[key] ? META[key].label() : "This") + "</b> " + (i1 - i0 > 30 ? "from " + I.fmtT(i0) + " to " + I.fmtT(i1) : "at " + I.fmtT(i0 + 10)) + "</p>" + lines.map(function (l) { return "<p style='margin:6px 0'>" + esc(l) + "</p>"; }).join("");
  }

  // ---------- map ----------
  var mapGeo = null;
  function drawMap() {
    var run = st.files[0].run, cv = $("cv-map"), w = cv.parentNode.clientWidth || 340, h = Math.round(Math.min(380, w * 0.9)); var g = setup(cv, w, h); setup($("ov-map"), w, h);
    g.fillStyle = V("--v-surface2"); g.fillRect(0, 0, w, h); if (!run.has.gps) { g.fillStyle = V("--v-ink2"); g.fillText("This file has no GPS track.", 16, 24); return; }
    var rt = R.route(run), tracks = [{ rt: rt, run: run }]; st.devs.forEach(function (f) { tracks.push({ rt: R.route(f.run), run: f.run, f: f }); }); if (st.cmp) tracks.push({ rt: R.route(st.cmp.run), run: st.cmp.run, cmp: true });
    // common projection (relative to primary centre)
    var k = Math.cos(rt.lat * Math.PI / 180); tracks.forEach(function (t) { if (t.rt && t !== tracks[0]) { var dx = (t.rt.lon - rt.lon) * 111320 * k, dy = (t.rt.lat - rt.lat) * 110574; t.dx = dx; t.dy = dy; } else { t.dx = 0; t.dy = 0; } });
    var mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity; tracks.forEach(function (t) { if (!t.rt) return; for (var i = 0; i < t.run.n; i += 5) { var x = t.rt.x[i] + t.dx, y = t.rt.y[i] + t.dy; if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; } });
    var pad = 22, sc = Math.min((w - 2 * pad) / (mxx - mnx || 1), (h - 2 * pad) / (mxy - mny || 1)), ox = pad + ((w - 2 * pad) - (mxx - mnx) * sc) / 2, oy = pad + ((h - 2 * pad) - (mxy - mny) * sc) / 2;
    var P = function (t, i) { return [ox + (t.rt.x[i] + t.dx - mnx) * sc, h - oy - (t.rt.y[i] + t.dy - mny) * sc]; }; mapGeo = { P0: function (i) { return P(tracks[0], i); }, n: run.n };
    var step = Math.max(1, Math.floor(run.n / 2500));
    function stroke(t, col, lw, dash, a, b) { var g2 = g; g2.strokeStyle = col; g2.lineWidth = lw; g2.setLineDash(dash || []); g2.lineJoin = g2.lineCap = "round"; g2.beginPath(); for (var i = a; i < b; i += step) { var p = P(t, i); if (i === a) g2.moveTo(p[0], p[1]); else g2.lineTo(p[0], p[1]); } g2.stroke(); g2.setLineDash([]); }
    tracks.forEach(function (t, ti) { if (ti === 0 || !t.rt) return; if (t.cmp) stroke(t, alpha(V("--v-ink2"), 0.6), 2, [5, 4], 0, t.run.n); else if (!st.hidden[t.run.id]) stroke(t, V(devCols[t.f.role.ci]), 2.4, null, 0, t.run.n); });
    // primary: surface casing then metric colour
    stroke(tracks[0], V("--v-surface"), 8, null, 0, run.n);
    if (st.devs.length) stroke(tracks[0], V(devCols[0]), 2.4, null, 0, run.n);
    else {
      var key = st.route, arr = disp(run, key), vals = []; for (var i = 0; i < run.n; i += 4) if (nn(arr[i])) vals.push(arr[i]); vals.sort(function (a, b) { return a - b; }); var lo = vals[Math.floor(vals.length * 0.03)], hi = vals[Math.floor(vals.length * 0.97)] || lo + 1, dv = META[key].div || key === "grade"; if (dv) { var ab = Math.max(Math.abs(lo), Math.abs(hi)) || 1; lo = -ab; hi = ab; }
      var inv2 = META[key].invert; g.lineWidth = 4; g.lineCap = "round";
      for (i = 0; i + step < run.n; i += step) { var v = arr[i]; var p0 = P(tracks[0], i), p1 = P(tracks[0], i + step); var t = nn(v) ? (v - lo) / (hi - lo || 1) : null; var col = t === null ? V("--v-mute") : (dv ? div(t * 2 - 1) : seq(inv2 ? 1 - t : t)); g.strokeStyle = col; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
      $("map-leg").innerHTML = "<span>" + META[key].label() + (META[key].invert ? ": slower</span><span style='display:inline-block;width:120px;height:8px;border-radius:4px;background:linear-gradient(90deg," + seq(1) + "," + seq(0) + ")'></span><span>faster" : ": " + META[key].fmt(lo) + "</span><span style='display:inline-block;width:120px;height:8px;border-radius:4px;background:linear-gradient(90deg," + (dv ? div(-1) + "," + div(0) + "," + div(1) : seq(0) + "," + seq(1)) + ")'></span><span>" + META[key].fmt(hi)) + "</span>";
    }
    [["A", st.A, V("--sel-a")], ["B", st.B, V("--sel-b")]].forEach(function (q) { if (!q[1]) return; g.strokeStyle = q[2]; g.lineWidth = 7; g.globalAlpha = 0.55; g.lineCap = "round"; g.beginPath(); for (var i = q[1][0]; i < q[1][1]; i += step) { var p = P(tracks[0], i); if (i === q[1][0]) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); } g.stroke(); g.globalAlpha = 1; });
    var s0 = P(tracks[0], 0), e0 = P(tracks[0], run.n - 1); g.fillStyle = V("--s3"); g.beginPath(); g.arc(s0[0], s0[1], 5, 0, 7); g.fill(); g.strokeStyle = V("--v-surface"); g.lineWidth = 2; g.stroke(); g.fillStyle = V("--v-ink"); g.beginPath(); g.rect(e0[0] - 4, e0[1] - 4, 8, 8); g.fill(); g.stroke();
    var ov = $("ov-map"); ov.onpointermove = function (e) { var r = ov.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = -1, bd = 1e9; for (var i = 0; i < run.n; i += step) { var p = mapGeo.P0(i), d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (d < bd) { bd = d; best = i; } } if (bd < 900) drawHover(best); }; ov.onpointerleave = function () { drawHover(-1); };
  }
  function drawMapMarker(i) { var cv = $("ov-map"), w = cv.clientWidth, h = parseInt($("cv-map").style.height, 10) || 300, g = setup(cv, w, h); if (i < 0 || !mapGeo) return; var p = mapGeo.P0(i); g.fillStyle = V("--v-ink"); g.beginPath(); g.arc(p[0], p[1], 7, 0, 7); g.fill(); g.fillStyle = V("--v-surface"); g.beginPath(); g.arc(p[0], p[1], 3.5, 0, 7); g.fill(); }

  // ---------- splits ----------
  var splitGeo = [];
  function drawSplits() {
    var cv = $("cv-split"), w = cv.parentNode.clientWidth || 400, h = 220, g = setup(cv, w, h), rows = C.rows, run = C.run; g.fillStyle = V("--v-surface"); g.fillRect(0, 0, w, h); splitGeo = [];
    var n = rows.length, bw = Math.min(46, (w - 50) / n - 3), L = 30, base = h - 28, top = 40, spd = rows.map(function (r) { return r.spd; }).filter(nn), mx = Math.max.apply(null, spd), mn = Math.min.apply(null, spd), hrs = rows.map(function (r) { return r.hr; }).filter(nn), hmn = Math.min.apply(null, hrs), hmx = Math.max.apply(null, hrs);
    g.font = "10px system-ui,sans-serif"; g.textAlign = "center";
    rows.forEach(function (r, i) {
      var x = L + i * (bw + 3), t = (r.spd - mn * 0.9) / (mx - mn * 0.9 || 1), bh = Math.max(14, t * (base - top)), y = base - bh, col = nn(r.hr) ? seq((r.hr - hmn) / (hmx - hmn || 1)) : V("--v-mute");
      g.fillStyle = col; var rr = 4; g.beginPath(); g.moveTo(x, base); g.lineTo(x, y + rr); g.quadraticCurveTo(x, y, x + rr, y); g.lineTo(x + bw - rr, y); g.quadraticCurveTo(x + bw, y, x + bw, y + rr); g.lineTo(x + bw, base); g.closePath(); g.fill();
      if (!r.full) { g.fillStyle = alpha(V("--v-surface"), 0.5); g.fillRect(x, y, bw, bh); }
      if (nn(r.gapPace) && run.has.alt) { var gs = st.unit / r.gapPace, gt = (gs - mn * 0.9) / (mx - mn * 0.9 || 1), gy = base - Math.max(14, gt * (base - top)); g.strokeStyle = V("--v-ink"); g.lineWidth = 2; g.beginPath(); g.moveTo(x - 1, gy); g.lineTo(x + bw + 1, gy); g.stroke(); }
      g.fillStyle = V("--v-ink"); g.fillText(I.fmtT(r.pace * (1)), x + bw / 2, y - 5); g.fillStyle = V("--v-ink2"); g.fillText(r.k + (r.full ? "" : "*"), x + bw / 2, base + 13);
      [["A", st.A, V("--sel-a")], ["B", st.B, V("--sel-b")]].forEach(function (q) { if (q[1] && q[1][0] <= r.i0 + 2 && q[1][1] >= r.i1 - 2) { g.fillStyle = q[2]; g.fillRect(x, base + 17, bw, 3); } });
      splitGeo.push({ x: x, w: bw, r: r });
    }); g.textAlign = "left"; g.fillStyle = V("--v-ink2"); g.fillText("Taller = faster" + (run.has.alt ? ". White line = grade adjusted pace." : "."), 6, 12);
    $("sp-leg").innerHTML = "<span>Bar colour is heart rate: " + Math.round(hmn) + " bpm</span><span style='display:inline-block;width:110px;height:8px;border-radius:4px;background:linear-gradient(90deg," + seq(0) + "," + seq(1) + ")'></span><span>" + Math.round(hmx) + " bpm</span>";
    cv.onclick = function (e) { var s = hitSplit(e); if (s) { st[e.shiftKey ? "B" : st.tgt] = [s.r.i0, s.r.i1]; renderSel(); drawAll(); } };
    cv.onpointermove = function (e) { var s = hitSplit(e), tip = $("tip2"); if (!s) { tip.hidden = true; return; } var r = s.r; tip.innerHTML = "<b>" + uname() + " " + r.k + "</b><br>Pace " + I.fmtT(r.pace) + "<br>Grade adjusted " + I.fmtT(r.gapPace) + "<br>HR " + (nn(r.hr) ? Math.round(r.hr) : "-") + " &middot; cadence " + (nn(r.cad) ? Math.round(r.cad) : "-") + "<br>Climb " + Math.round(r.gain) + " m, drop " + Math.round(r.loss) + " m"; tip.hidden = false; tip.style.left = Math.min(w - 160, s.x) + "px"; tip.style.top = "30px"; };
    cv.onpointerleave = function () { $("tip2").hidden = true; };
  }
  function hitSplit(e) { var r = $("cv-split").getBoundingClientRect(), x = e.clientX - r.left; return splitGeo.find(function (s) { return x >= s.x - 1 && x <= s.x + s.w + 1; }); }

  // ---------- scatter ----------
  function drawScatter() {
    var cv = $("cv-sc"), w = cv.parentNode.clientWidth || 400, h = 240, g = setup(cv, w, h), run = st.files[0].run, kx = st.scat[0], ky = st.scat[1]; g.fillStyle = V("--v-surface"); g.fillRect(0, 0, w, h);
    var ax = disp(run, kx), ay = disp(run, ky), pts = [], step = Math.max(1, Math.floor(run.n / 2500)), L = 48, B = 28, T = 8, R2 = 10;
    for (var i = 0; i < run.n; i += step) if (nn(ax[i]) && nn(ay[i])) pts.push(i); if (!pts.length) { g.fillStyle = V("--v-ink2"); g.fillText("No data for this pair.", 12, 20); return; }
    function dom(a) { var v = pts.map(function (i) { return a[i]; }).sort(function (p, q) { return p - q; }), lo = v[Math.floor(v.length * 0.01)], hi = v[Math.floor(v.length * 0.99)], pd = (hi - lo) * 0.08 || 1; return [lo - pd, hi + pd]; }
    var dx = dom(ax), dy = dom(ay), mx = META[kx], my = META[ky], X = function (v) { var t = (v - dx[0]) / (dx[1] - dx[0]); return L + (mx.invert ? 1 - t : t) * (w - L - R2); }, Y = function (v) { var t = (v - dy[0]) / (dy[1] - dy[0]); return T + (my.invert ? t : 1 - t) * (h - T - B); };
    g.strokeStyle = V("--v-grid"); g.fillStyle = V("--v-ink2"); g.font = "10px system-ui,sans-serif"; g.textAlign = "right"; (my.invert ? paceTicks(dy[0], dy[1]) : niceTicks(dy[0], dy[1], 4)).forEach(function (t) { g.beginPath(); g.moveTo(L, Math.round(Y(t)) + 0.5); g.lineTo(w - R2, Math.round(Y(t)) + 0.5); g.stroke(); g.fillText(my.fmt(t), L - 4, Y(t) + 3); }); g.textAlign = "center"; (mx.invert ? paceTicks(dx[0], dx[1]) : niceTicks(dx[0], dx[1], 5)).forEach(function (t) { g.fillText(mx.fmt(t), X(t), h - B + 13); });
    $("sc-leg").innerHTML = "<span>Early in the run</span><span style='display:inline-block;width:110px;height:8px;border-radius:4px;background:linear-gradient(90deg," + seq(0) + "," + seq(1) + ")'></span><span>Late. Rings are your A and B selections.</span>";
    g.fillText(mx.label() + " (" + mx.unit() + ")", L + (w - L) / 2, h - 3); g.save(); g.translate(10, T + (h - T - B) / 2); g.rotate(-Math.PI / 2); g.fillText(my.label() + " (" + my.unit() + ")", 0, 0); g.restore();
    pts.forEach(function (i) { g.fillStyle = alpha(mixRaw(seq(i / run.n)), 0.75); g.beginPath(); g.arc(X(ax[i]), Y(ay[i]), 3, 0, 7); g.fill(); });
    [["A", st.A, V("--sel-a")], ["B", st.B, V("--sel-b")]].forEach(function (q) { if (!q[1]) return; g.strokeStyle = q[2]; g.lineWidth = 2; pts.forEach(function (i) { if (i >= q[1][0] && i < q[1][1]) { g.beginPath(); g.arc(X(ax[i]), Y(ay[i]), 4.5, 0, 7); g.stroke(); } }); });
  }
  function mixRaw(rgb) { var m = rgb.match(/\d+/g); return "#" + m.slice(0, 3).map(function (x) { return (+x).toString(16).padStart(2, "0"); }).join(""); }

  // ---------- weather ----------
  function fetchWeather(run) {
    var la = 0, lo = 0, c = 0; for (var i = 0; i < run.n; i += 30) if (nn(run.lat[i])) { la += run.lat[i]; lo += run.lon[i]; c++; } if (!c) return; la = (la / c).toFixed(2); lo = (lo / c).toFixed(2);
    var mid = run.t0 + run.n / 2, d0 = new Date((run.t0 - 86400) * 1000).toISOString().slice(0, 10), d1 = new Date((run.t0 + run.n + 86400) * 1000).toISOString().slice(0, 10), recent = Date.now() / 1000 - run.t0 < 6 * 86400;
    var url = recent ? "https://api.open-meteo.com/v1/forecast?latitude=" + la + "&longitude=" + lo + "&hourly=temperature_2m,dew_point_2m&past_days=7&forecast_days=1&timezone=GMT" : "https://archive-api.open-meteo.com/v1/archive?latitude=" + la + "&longitude=" + lo + "&start_date=" + d0 + "&end_date=" + d1 + "&hourly=temperature_2m,dew_point_2m&timezone=GMT";
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var tm = j.hourly.time.map(function (s) { return Date.parse(s + "Z") / 1000; }), k = tm.findIndex(function (x) { return x > mid; }); if (k < 1) throw new Error("none"); var f = (mid - tm[k - 1]) / (tm[k] - tm[k - 1]), T = j.hourly.temperature_2m, D = j.hourly.dew_point_2m;
      if (T[k - 1] == null || T[k] == null) throw new Error("none"); st.weather = { temp: T[k - 1] + (T[k] - T[k - 1]) * f, dew: D[k - 1] != null && D[k] != null ? D[k - 1] + (D[k] - D[k - 1]) * f : null }; st.pen = R.heatPenalty(st.weather.temp, st.weather.dew); cache = {}; compute(); renderAll();
    }).catch(function () { st.weather = null; });
  }

  // ---------- AI paragraph ----------
  function aiExplain() {
    var b = $("rb-ai"), s = $("rb-ai-s"), t = $("rb-ai-t"); b.disabled = true; s.textContent = "Thinking..."; var facts = I.facts(C);
    fetch(API + "/api/run/explain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ facts: facts, u: uname() }) }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) { if (x.ok && x.j.text) { t.textContent = x.j.text; s.textContent = "Written from the numbers above only (no GPS is sent). Check it against the charts."; } else { s.textContent = x.j.message || "The extra explanation is not available right now."; } b.disabled = false; }).catch(function () { s.textContent = "Could not reach the explainer just now."; b.disabled = false; });
  }
  // ---------- export ----------
  function exportImage() {
    var run = st.files[0].run, main = $("cv-main"), map = $("cv-map"), W = 1200, mw = main.width / DPR, mh = main.height / DPR, mpw = map.width / DPR, mph = map.height / DPR, sc = (W - 40) / mw, H = 120 + mph + mh * sc + 40, cv = document.createElement("canvas"); cv.width = W * 2; cv.height = H * 2; var g = cv.getContext("2d"); g.scale(2, 2);
    g.fillStyle = V("--v-surface"); g.fillRect(0, 0, W, H); g.fillStyle = V("--v-ink"); g.font = "700 28px system-ui,sans-serif"; g.fillText((C.run.tot.dist / st.unit).toFixed(2) + " " + uname() + " in " + I.fmtT(C.run.tot.moving) + " (" + C.pm(C.all.pace) + " per " + uname() + ")", 20, 44); g.font = "16px system-ui,sans-serif"; g.fillStyle = V("--v-ink2"); g.fillText(new Date(run.t0 * 1000).toDateString() + (nn(C.all.hr) ? "   Avg HR " + Math.round(C.all.hr) : "") + (nn(C.all.cad) ? "   Cadence " + Math.round(C.all.cad) : "") + (C.run.has.alt ? "   Climb " + Math.round(C.run.tot.ascent) + " m" : ""), 20, 72);
    g.drawImage(map, 20, 92, mpw, mph); var sx = 20 + mpw + 10; g.drawImage(main, 0, 0, main.width, main.height, 20, 100 + mph, W - 40, mh * sc); g.fillStyle = V("--v-mute"); g.font = "13px system-ui,sans-serif"; g.fillText("facegrabs.com/run-breakdown.html", 20, H - 14);
    cv.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "run-breakdown.png"; document.body.appendChild(a); a.click(); a.remove(); }, "image/png");
  }

  // ---------- strength mode ----------
  var sg = { floor: null, A: null }, strGeo = null;
  function startStrength() {
    var P = st.files[0]; var hs = P.seg.hs, mx = st.maxHr || Math.round(Math.max.apply(null, Array.prototype.slice.call(hs)) + 5); st.maxHr = mx; $("rs-max").value = mx; sg.floor = null; renderStrength();
  }
  function strCtx() { var P = st.files[0]; var a = S.analyse(P.g, P.seg, sg.floor); a.maxHr = st.maxHr; return a; }
  function renderStrength() {
    var P = st.files[0], a = strCtx(); sg.a = a; $("rs-floor").value = a.floor; var c = { sa: a, prof: st.prof, run: { n: 1 }, uname: "km", unit: 1000, all: {}, rows: [], pc: {} };
    var other = st.files.slice(1).find(function (f) { return f.kind === "strength"; }), oa = null; if (other) { oa = S.analyse(other.g, other.seg); oa.maxHr = st.maxHr; }
    var tiles = [["Efforts", a.nEfforts], ["Average rest", I.fmtT(a.avgRest)], ["Density", Math.round(a.density * 100) + "%"], ["Working zone", I.fmtT(a.zoneSecs)], ["Floor", a.floor + " bpm"], ["Duration", I.fmtT(a.total)]];
    $("rs-tiles").innerHTML = tiles.map(function (x) { return "<div class='tile' style='cursor:default'><small>" + x[0] + "</small><b>" + x[1] + "</b></div>"; }).join("");
    var d = I.discover(c, oa ? { sa: oa } : null, 3); $("rs-dyk-card").hidden = !d.length; $("rs-dyk").innerHTML = d.map(function (r) { return "<div class='ins'>" + impactHtml(r.impact) + "<p>" + esc(r.text) + "</p>" + methodHtml(r.impact) + "</div>"; }).join("");
    var tl = a.tooLong.map(function (r) { var im = I.impactFor("s-long-rests", { sa: { hs: a.hs, efforts: a.efforts, floor: a.floor, tooLong: [r], maxHr: st.maxHr }, prof: st.prof, uname: "km", rows: [], unit: 1000, run: { n: 1 }, all: {}, pc: {} }); return { r: r, im: im }; });
    $("rs-find").innerHTML = S.insights(a).map(function (x) { var hit = x.rest ? tl.find(function (q) { return q.r.k === x.rest; }) : null; return "<div class='ins'>" + (hit && hit.im ? impactHtml(hit.im) : "") + "<p>" + esc(x.text) + "</p>" + (hit && hit.im ? methodHtml(hit.im) : "") + "</div>"; }).join("");
    var h = "<tr><th>Rest after</th><th>Length</th><th>HR drop</th><th>Ready at</th><th>Below floor</th><th>Next starts at HR</th><th></th></tr>"; a.rests.forEach(function (r, i) { h += "<tr><td><input class='ename' data-k='" + i + "' value='" + esc(r.after.name) + "' aria-label='Rename effort'></td><td>" + I.fmtT(r.len) + "</td><td>" + Math.round(r.drop) + " bpm</td><td>" + (r.ready == null ? "not reached" : I.fmtT(r.ready)) + "</td><td class='" + (r.tooLong ? "flag" : "") + "'>" + Math.round(r.below) + " s" + (r.tooLong ? " (too long)" : "") + (r.early ? " <span class='flag'>(started early)</span>" : "") + "</td><td>" + Math.round(r.nextHr) + "</td><td><button class='btn sm mg' data-k='" + i + "'>Merge with next</button></td></tr>"; });
    $("rs-tbl").innerHTML = h;
    Array.prototype.forEach.call($("rs-tbl").querySelectorAll(".ename"), function (inp) { inp.onchange = function () { var e = P.seg.efforts[+inp.dataset.k]; e.name = inp.value || e.name; e.custom = true; renderStrength(); }; });
    Array.prototype.forEach.call($("rs-tbl").querySelectorAll(".mg"), function (b) { b.onclick = function () { S.merge(P.seg.efforts, +b.dataset.k); renderStrength(); }; });
    if (oa) { $("rs-cmp").hidden = false; var rowc = function (n, x, y, f) { return "<tr><td>" + n + "</td><td>" + f(x) + "</td><td>" + f(y) + "</td></tr>"; }; $("rs-cmp-t").innerHTML = "<table class='cmp'><tr><th></th><th>This session</th><th>Other session</th></tr>" + rowc("Efforts", a.nEfforts, oa.nEfforts, function (v) { return v; }) + rowc("Average rest", a.avgRest, oa.avgRest, I.fmtT) + rowc("Rest growth", a.restGrowth, oa.restGrowth, function (v) { return Math.round(v) + "%"; }) + rowc("Density", a.density, oa.density, function (v) { return Math.round(v * 100) + "%"; }) + rowc("Typical peak HR", a.medPeak, oa.medPeak, Math.round) + "</table>"; } else $("rs-cmp").hidden = true;
    drawStrength();
    renderReport();
  }
  function drawStrength() {
    var P = st.files[0], a = sg.a, cv = $("cv-str"), w = cv.parentNode.clientWidth || 800, h = 300, g = setup(cv, w, h); setup($("ov-str"), w, h); var hs = a.hs, n = hs.length, L = 46, Rr = 10, T = 14, B = 34, mn = Infinity, mx = -Infinity; for (var i = 0; i < n; i++) { mn = Math.min(mn, hs[i]); mx = Math.max(mx, hs[i]); } mn = Math.floor(mn / 10) * 10 - 5; mx = Math.ceil(mx / 10) * 10 + 5;
    var X = function (t) { return L + t / n * (w - L - Rr); }, Y = function (v) { return T + (1 - (v - mn) / (mx - mn)) * (h - T - B); }; strGeo = { X: X, Y: Y, n: n };
    g.fillStyle = V("--v-surface"); g.fillRect(0, 0, w, h); g.font = "11px system-ui,sans-serif"; g.strokeStyle = V("--v-grid"); g.fillStyle = V("--v-ink2"); g.textAlign = "right"; niceTicks(mn, mx, 5).forEach(function (t) { g.beginPath(); g.moveTo(L, Math.round(Y(t)) + 0.5); g.lineTo(w - Rr, Math.round(Y(t)) + 0.5); g.stroke(); g.fillText(Math.round(t), L - 5, Y(t) + 4); });
    g.textAlign = "center"; niceTicks(0, n / 60, 8).forEach(function (t) { g.fillText(Math.round(t * 10) / 10 + " min", X(t * 60), h - 14); });
    a.efforts.forEach(function (e, k) { g.fillStyle = alpha(V("--s1"), 0.16); g.fillRect(X(e.s), T, Math.max(2, X(e.e) - X(e.s)), h - T - B); g.fillStyle = V("--v-ink2"); g.fillText("E" + (k + 1), (X(e.s) + X(e.e)) / 2, T + 10); });
    a.rests.forEach(function (r) { if (r.ready != null && r.tooLong) { g.fillStyle = alpha(V("--s2"), 0.2); g.fillRect(X(r.s + r.ready), T, Math.max(2, X(r.e) - X(r.s + r.ready)), h - T - B); } });
    g.strokeStyle = V("--v-ink2"); g.setLineDash([6, 4]); g.beginPath(); g.moveTo(L, Y(a.floor)); g.lineTo(w - Rr, Y(a.floor)); g.stroke(); g.setLineDash([]); g.textAlign = "left"; g.fillStyle = V("--v-ink2"); g.fillText("working floor " + a.floor, L + 4, Y(a.floor) - 4);
    g.strokeStyle = V("--s2"); g.lineWidth = 2; g.lineJoin = "round"; g.beginPath(); var step = Math.max(1, Math.floor(n / 1500)); for (i = 0; i < n; i += step) { if (i === 0) g.moveTo(X(i), Y(hs[i])); else g.lineTo(X(i), Y(hs[i])); } g.stroke();
    var ov = $("ov-str"); ov.onpointermove = function (e) { var r = ov.getBoundingClientRect(), x = e.clientX - r.left, t = Math.max(0, Math.min(n - 1, Math.round((x - L) / (w - L - Rr) * n))), og = setup(ov, w, h), tip = $("tip3"); og.strokeStyle = V("--v-ink"); og.globalAlpha = 0.5; og.beginPath(); og.moveTo(X(t) + 0.5, 0); og.lineTo(X(t) + 0.5, h - B); og.stroke(); og.globalAlpha = 1; og.fillStyle = V("--s2"); og.beginPath(); og.arc(X(t), Y(hs[t]), 4, 0, 7); og.fill();
      var inE = a.efforts.findIndex(function (q) { return t >= q.s && t <= q.e; }), inR = a.rests.find(function (q) { return t >= q.s && t < q.e; }); tip.innerHTML = "<b>" + I.fmtT(t) + "</b> &middot; HR <b>" + Math.round(hs[t]) + "</b>" + (inE >= 0 ? "<br>" + esc(a.efforts[inE].name) : "") + (inR ? "<br>Rest " + inR.k + ": " + I.fmtT(t - inR.s) + " of " + I.fmtT(inR.len) + (inR.ready != null && t - inR.s >= inR.ready ? "<br><span class='flag'>HR was ready at " + I.fmtT(inR.ready) + "</span>" : "") : ""); tip.hidden = false; tip.style.left = Math.min(w - 220, X(t) + 12) + "px"; tip.style.top = "30px"; }; ov.onpointerleave = function () { setup(ov, w, h); $("tip3").hidden = true; };
  }

  // ---------- wiring ----------
  function init() {
    var drop = $("rb-drop"), file = $("rb-file");
    drop.onclick = function () { file.click(); }; drop.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } };
    file.onchange = function () { readFiles(file.files); };
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); }); ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
    drop.addEventListener("drop", function (e) { readFiles(e.dataTransfer.files); });
    $("rb-wx").onchange = function () { st.wx = this.checked; };
    $("rb-unit").onchange = function () { st.unit = parseFloat(this.value); if (st.files.length && st.mode === "run") { cache = {}; st.A = st.B = null; compute(); renderAll(); } };
    ["rb-lo", "rb-hi"].forEach(function (id) { $(id).onchange = function () { saveRange(); if (st.files.length) renderReport(); }; }); loadRange();
    ["rb-w", "rb-age", "rb-sex"].forEach(function (id) { $(id).onchange = function () { st.prof = readProf(); if (st.files.length) { if (st.mode === "run") { compute(); renderAll(); } else renderStrength(); } }; });
    function seg(id, fn) { $(id).onclick = function (e) { var b = e.target.closest("button"); if (!b) return; setSeg(id, b.dataset.v); fn(b.dataset.v); }; }
    seg("c-x", function (v) { st.x = v; st.view = null; drawAll(); }); seg("c-pm", function (v) { st.pm = v; if (v === "heat" && !st.weather) say("Heat adjustment needs the weather lookup. Turn it on above and load the file again.", true); drawAll(); }); seg("c-tg", function (v) { st.tgt = v; });
    $("c-sm").oninput = function () { st.sm = +this.value; $("c-smv").textContent = st.sm + " s"; drawMain(); drawMap(); drawScatter(); };
    $("c-max").onchange = function () { st.maxHr = +this.value || st.maxHr; cache = {}; compute(); renderAll(); };
    $("c-l4").onchange = function () { var l = st.lanes.slice(); if (this.value === "none") l.splice(3, 1); else l[3] = [this.value]; st.lanes = l.filter(Boolean); drawMain(); };
    $("c-ov").onchange = function () { var l = st.lanes.map(function (x) { return x.slice(); }); l[0] = [l[0][0]]; if (this.value !== "none") l[0].push(this.value); st.lanes = l; drawMain(); };
    $("c-route").onchange = function () { st.route = this.value; drawMap(); };
    $("sc-x").onchange = function () { st.scat[0] = this.value; drawScatter(); }; $("sc-y").onchange = function () { st.scat[1] = this.value; drawScatter(); };
    $("c-zoom").onclick = function () { zoomTo(st.A || st.B); drawAll(); }; $("c-reset").onclick = function () { st.view = null; st.A = st.B = null; renderSel(); drawAll(); }; $("c-export").onclick = exportImage; $("rb-ai").onclick = aiExplain;
    $("rs-floor").onchange = function () { sg.floor = +this.value || null; renderStrength(); }; $("rs-max").onchange = function () { st.maxHr = +this.value || st.maxHr; renderStrength(); };
    setupMainEvents();
    var rz; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (!st.files.length) return; if (st.mode === "run") drawAll(); else drawStrength(); }, 120); });
    if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { if (!st.files.length) return; if (st.mode === "run") { renderTiles(); drawAll(); } else drawStrength(); });
  }
  init();
  window.FGBreakdown = { loadBuffers: loadBuffers, state: st, get C() { return C; }, drawAll: drawAll, applyView: applyView, setSel: function (a, b) { st.A = a; st.B = b; renderSel(); drawAll(); } };
})();
