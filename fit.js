/* FaceGrabs FIT decoder (own code, no libraries). Reads a Garmin .fit file in the browser and returns the messages the run breakdown needs.
   decodeFit(ArrayBuffer) -> { records:[{t,lat,lon,alt,hr,cad,dist,spd,temp,vo,gct,vr,sl,pw}], session:{}, laps:[], sport, subSport, startTime, userMaxHr, warnings:[] }
   t is unix seconds. Handles definition/data messages, compressed timestamps, big and little endian, developer fields (skipped), and chained FIT files. */
(function (root) {
  var FIT_EPOCH = 631065600;
  // base type number (low 5 bits) -> [size, reader, invalid]
  var BT = {
    0: [1, "u8", 0xFF], 1: [1, "s8", 0x7F], 2: [1, "u8", 0xFF], 3: [2, "s16", 0x7FFF], 4: [2, "u16", 0xFFFF], 5: [4, "s32", 0x7FFFFFFF], 6: [4, "u32", 0xFFFFFFFF],
    7: [1, "str", 0], 8: [4, "f32", null], 9: [8, "f64", null], 10: [1, "u8", 0], 11: [2, "u16", 0], 12: [4, "u32", 0], 13: [1, "u8", 0xFF], 14: [8, "s64", null], 15: [8, "u64", null], 16: [8, "u64", null]
  };
  function readVal(dv, off, size, bt, le) {
    var kind = BT[bt] ? BT[bt][1] : "u8", inv = BT[bt] ? BT[bt][2] : 0xFF, n = BT[bt] ? BT[bt][0] : 1;
    if (kind === "str") { var s = ""; for (var i = 0; i < size; i++) { var c = dv.getUint8(off + i); if (!c) break; s += String.fromCharCode(c); } return s; }
    if (size > n && size % n === 0 && n < 8) { var arr = []; for (var j = 0; j < size / n; j++) arr.push(readVal(dv, off + j * n, n, bt, le)); return arr; }
    var v;
    switch (kind) {
      case "u8": v = dv.getUint8(off); break; case "s8": v = dv.getInt8(off); break;
      case "u16": v = dv.getUint16(off, le); break; case "s16": v = dv.getInt16(off, le); break;
      case "u32": v = dv.getUint32(off, le); break; case "s32": v = dv.getInt32(off, le); break;
      case "f32": v = dv.getFloat32(off, le); return isNaN(v) ? null : v; case "f64": v = dv.getFloat64(off, le); return isNaN(v) ? null : v;
      default: return null;
    }
    return v === inv ? null : v;
  }
  function decodeOne(buf, start, W) {
    var dv = new DataView(buf), hs = dv.getUint8(start);
    if (hs !== 12 && hs !== 14) throw new Error("This does not look like a FIT file.");
    var sig = String.fromCharCode(dv.getUint8(start + 8), dv.getUint8(start + 9), dv.getUint8(start + 10), dv.getUint8(start + 11));
    if (sig !== ".FIT") throw new Error("This does not look like a FIT file.");
    var dsz = dv.getUint32(start + 4, true), p = start + hs, end = Math.min(p + dsz, buf.byteLength);
    var defs = {}, lastTs = 0, out = W.out;
    while (p < end) {
      var h = dv.getUint8(p++), local, def;
      if (h & 0x80) {                       // compressed timestamp header
        local = (h >> 5) & 3; def = defs[local]; if (!def) break;
        var off5 = h & 0x1F, base = lastTs - (lastTs & 0x1F), tsNow = base + off5; if (off5 < (lastTs & 0x1F)) tsNow += 32; lastTs = tsNow;
        var r = readData(dv, p, def); p += def.total; r.f[253] = tsNow; handle(def.gnum, r.f, out);
        continue;
      }
      local = h & 0x0F;
      if (h & 0x40) {                       // definition
        var hasDev = !!(h & 0x20), arch = dv.getUint8(p + 1), le = arch === 0, gnum = dv.getUint16(p + 2, le), nf = dv.getUint8(p + 4); p += 5;
        var fields = [], total = 0;
        for (var i = 0; i < nf; i++) { fields.push({ num: dv.getUint8(p), size: dv.getUint8(p + 1), bt: dv.getUint8(p + 2) & 0x1F }); total += dv.getUint8(p + 1); p += 3; }
        var dev = [];
        if (hasDev) { var nd = dv.getUint8(p++); for (var k = 0; k < nd; k++) { dev.push({ size: dv.getUint8(p + 1) }); total += dv.getUint8(p + 1); p += 3; } }
        defs[local] = { le: le, gnum: gnum, fields: fields, dev: dev, total: total };
      } else {
        def = defs[local]; if (!def) { W.warnings.push("Skipped part of the file."); break; }
        var rr = readData(dv, p, def); p += def.total;
        if (rr.f[253] != null) lastTs = rr.f[253];
        handle(def.gnum, rr.f, out);
      }
    }
    return start + hs + dsz + 2;
  }
  function readData(dv, p, def) {
    var f = {}, q = p;
    for (var i = 0; i < def.fields.length; i++) { var fd = def.fields[i]; f[fd.num] = readVal(dv, q, fd.size, fd.bt, def.le); q += fd.size; }
    return { f: f };
  }
  var deg = 180 / 2147483648;
  function handle(g, f, out) {
    if (g === 20) {                          // record
      var r = { t: f[253] != null ? f[253] + FIT_EPOCH : null };
      r.lat = f[0] != null ? f[0] * deg : null; r.lon = f[1] != null ? f[1] * deg : null;
      var alt = f[78] != null ? f[78] / 5 - 500 : (f[2] != null ? f[2] / 5 - 500 : null); r.alt = alt;
      r.hr = f[3]; var cad = f[4]; if (cad != null) cad = (cad + (f[53] != null ? f[53] / 128 : 0)) * 2; r.cad = cad;    // record cadence is per foot: double it for steps per minute
      r.dist = f[5] != null ? f[5] / 100 : null; var sp = f[73] != null ? f[73] : f[6]; r.spd = sp != null ? sp / 1000 : null;
      r.temp = f[13]; r.pw = f[7];
      r.vo = f[39] != null ? f[39] / 10 : null;            // vertical oscillation, mm
      r.gct = f[41] != null ? f[41] / 10 : null;           // ground contact time, ms
      r.vr = f[83] != null ? f[83] / 100 : null;           // vertical ratio, %
      r.sl = f[85] != null ? f[85] / 10 : null;            // step length, mm
      r.bal = f[84] != null ? f[84] / 100 : null;          // left/right stance time balance, percent (stance_time_balance); absent on most files
      r.resp = f[108] != null ? f[108] / 100 : (f[99] != null ? f[99] : null);   // breaths per minute (newer watches)
      if (r.t != null) out.records.push(r);
    } else if (g === 18) {                   // session
      var s = out.session; out.sessions.push({ start: f[2] != null ? f[2] + FIT_EPOCH : null, elapsed: f[7] != null ? f[7] / 1000 : null, sport: f[5], subSport: f[6] }); s.sport = f[5]; s.subSport = f[6]; s.start = f[2] != null ? f[2] + FIT_EPOCH : null; s.elapsed = f[7] != null ? f[7] / 1000 : null; s.timer = f[8] != null ? f[8] / 1000 : null;
      s.dist = f[9] != null ? f[9] / 100 : null; s.avgHr = f[16]; s.maxHr = f[17]; s.ascent = f[22]; s.descent = f[23]; s.avgCad = f[18] != null ? f[18] * 2 : null; s.calories = f[11];
    } else if (g === 19) {                   // lap
      out.laps.push({ start: f[2] != null ? f[2] + FIT_EPOCH : null, elapsed: f[7] != null ? f[7] / 1000 : null, dist: f[9] != null ? f[9] / 100 : null });
    } else if (g === 225) {                 // set (strength training): type 1 = active, 0 = rest
      var cat = Array.isArray(f[7]) ? f[7][0] : f[7];
      out.sets.push({ end: f[253] != null ? f[253] + FIT_EPOCH : null, start: f[6] != null ? f[6] + FIT_EPOCH : null, dur: f[0] != null ? f[0] / 1000 : null, reps: f[3], w: f[4] != null ? f[4] / 16 : null, type: f[5], cat: cat, idx: f[10] });
    } else if (g === 3) {                    // user profile
      if (f[8] != null && !out.userMaxHr) out.userMaxHr = null; // not reliable; max HR zones come from the activity
    } else if (g === 12 || g === 8) { /* zones target, hr zones: ignored */ }
  }
  function decodeFit(buf) {
    var out = { records: [], session: {}, laps: [], sets: [], sessions: [], warnings: [], userMaxHr: null }, W = { out: out, warnings: out.warnings }, p = 0, n = 0;
    if (buf.byteLength < 14) throw new Error("This file is too small to be a FIT file.");
    while (p + 12 < buf.byteLength && n < 5) { p = decodeOne(buf, p, W); n++; }
    var sp = out.session.sport; out.sport = sp; out.subSport = out.session.subSport; out.startTime = out.session.start || (out.records[0] && out.records[0].t);
    out.records.sort(function (a, b) { return a.t - b.t; });
    return out;
  }
  var api = { decodeFit: decodeFit };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else { root.FGRun = root.FGRun || {}; root.FGRun.decodeFit = decodeFit; }
})(typeof self !== "undefined" ? self : this);
