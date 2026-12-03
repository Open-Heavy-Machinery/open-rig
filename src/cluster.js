/* SPDX-License-Identifier: Apache-2.0 */
/**
 * The cluster strip's model: what an instrument cluster in the cab would show
 * at a given time, read from the bus only (a frame log and a J1939 DBC). Pure
 * functions, no DOM.
 *
 * - Gauges are chosen by SPN: the layout's "cluster" block lists
 *   {spn, label, min, max, red_from?}, and the DBC's signal attribute SPN says
 *   which signal of which message carries it.
 * - A gauge shows the decode of the last frame at or before the play head,
 *   from one source address (a selector; the default is the first address
 *   that sends EEC1, PGN 61444).
 * - Lamps: one row per source address that sends DM1 (PGN 65226), single
 *   frames and BAM transfers, with the four lamps and the trouble codes.
 * - Stale: a value whose message has been silent for more than 3 x its
 *   GenMsgCycleTime is stale, and says so with its age.
 *
 * Only frames that reached their receiver count: a lost frame never did.
 */
(function (root) {
  'use strict';

  var D = root.RigDbc;
  var J = root.RigJ1939;
  var STALE_FACTOR = 3;
  var PGN_EEC1 = 0xF004;
  var SPN_MAX = 524287;

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  /** Checks a layout's "cluster" block. Returns { gauges, warnings, present }. */
  function parseConfig(raw) {
    var out = { gauges: [], warnings: [], present: raw !== undefined };
    if (raw === undefined) { return out; }
    if (!Array.isArray(raw)) { out.warnings.push('"cluster" must be a list of gauges'); return out; }
    raw.forEach(function (g, i) {
      var where = 'cluster gauge ' + (i + 1);
      if (!g || typeof g !== 'object') { out.warnings.push(where + ' is not an object'); return; }
      if (!Number.isInteger(g.spn) || g.spn < 0 || g.spn > SPN_MAX) { out.warnings.push(where + ': "spn" must be an integer from 0 to ' + SPN_MAX); return; }
      if (!isNum(g.min) || !isNum(g.max) || g.max <= g.min) { out.warnings.push(where + ' (SPN ' + g.spn + '): "min" and "max" must be numbers with min < max'); return; }
      if (g.red_from !== undefined && !isNum(g.red_from)) { out.warnings.push(where + ' (SPN ' + g.spn + '): "red_from" must be a number'); return; }
      out.gauges.push({
        spn: g.spn, label: typeof g.label === 'string' && g.label !== '' ? g.label : 'SPN ' + g.spn,
        min: g.min, max: g.max, redFrom: g.red_from === undefined ? null : g.red_from
      });
    });
    return out;
  }

  /** Every (message, signal) of the DBC whose attribute SPN is `spn`. */
  function signalsWithSpn(db, spn) {
    var out = [];
    db.messages.forEach(function (m) {
      m.signals.forEach(function (s) { if (s.spn === spn) { out.push({ message: m, signal: s }); } });
    });
    return out;
  }

  function dm1Key(d) {
    return [d.redStop, d.amberWarning, d.mil, d.protect].join(',') + '|' +
      d.dtcs.map(function (c) { return c.spn + '.' + c.fmi + '.' + c.oc; }).join(',');
  }

  /**
   * Builds the model once per frame log. `sorted` is the frame log's frames in
   * t order, `analysis` J.analyse(sorted). Returns
   *   { sources, gauges, dm1Sources, dm1, dm1Cycle }
   * gauges[k].bySource[sa] is a list of { t, frame, message, signal }.
   * dm1[sa] is a list of { t, dm1, key, line } in t order.
   */
  function build(db, sorted, analysis, gauges) {
    var model = { sources: [], gauges: [], dm1Sources: [], dm1: {}, dm1Cycle: {} };
    var wanted = {};
    gauges.forEach(function (g, k) {
      var sigs = signalsWithSpn(db, g.spn);
      model.gauges.push({ config: g, signals: sigs, bySource: {}, unit: sigs.length ? sigs[0].signal.unit : '' });
      sigs.forEach(function (x) {
        (wanted[x.message.name] = wanted[x.message.name] || []).push({ k: k, signal: x.signal });
      });
    });
    var eec1Order = [];
    var otherOrder = [];
    var seen = {};
    var byIndex = {};
    sorted.forEach(function (f) {
      byIndex[f.index] = f;
      if (!f.ext || f.lost) { return; }
      var p = J.parts(f.id);
      var sa = p.source;
      if (p.pgn === PGN_EEC1 && !seen['e' + sa]) { seen['e' + sa] = true; eec1Order.push(sa); }
      if (p.pgn === J.PGN_DM1 && f.len >= 6 && f.len <= 8) {
        var d = J.decodeDm1(f.data);
        if (d) { (model.dm1[sa] = model.dm1[sa] || []).push({ t: f.t, dm1: d, key: dm1Key(d), line: f.line }); }
      }
      var msg = J.messageFor(db, f);
      var hits = msg && wanted[msg.name];
      if (!hits) { return; }
      if (!seen['g' + sa]) { seen['g' + sa] = true; otherOrder.push(sa); }
      hits.forEach(function (h) {
        var bs = model.gauges[h.k].bySource;
        (bs[sa] = bs[sa] || []).push({ t: f.t, frame: f, message: msg, signal: h.signal });
      });
    });
    /* a DM1 that travelled as a BAM counts when its last packet arrived */
    var done = [];
    Object.keys(analysis.bam).forEach(function (i) {
      var info = analysis.bam[i];
      if (done.indexOf(info) >= 0) { return; }
      done.push(info);
      if (!info.complete || !info.dm1) { return; }
      var first = byIndex[info.frames[0]];
      var last = byIndex[info.frames[info.frames.length - 1]];
      var sa = J.parts(first.id).source;
      (model.dm1[sa] = model.dm1[sa] || []).push({ t: last.t, dm1: info.dm1, key: dm1Key(info.dm1), line: last.line });
    });
    Object.keys(model.dm1).forEach(function (k) {
      var sa = Number(k);
      model.dm1[k].sort(function (a, b) { return a.t - b.t; });
      model.dm1Sources.push(sa);
      var m = J.messageFor(db, { ext: true, id: 0x18FECA00 | sa });
      model.dm1Cycle[k] = m ? m.cycleMs : null;
    });
    model.dm1Sources.sort(function (a, b) { return a - b; });
    model.sources = eec1Order.concat(otherOrder.filter(function (sa) { return eec1Order.indexOf(sa) < 0; }));
    return model;
  }

  /* Index of the last item with item.t <= t, or -1. */
  function lastAtOrBefore(list, t) {
    var lo = 0, hi = list.length - 1, ans = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (list[mid].t <= t) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return ans;
  }

  function staleness(lastT, t, cycleMs) {
    var age = t - lastT;
    /* 1 ns of slack: the play head and the frame times are seconds in floating point */
    return { ageS: age, cycleMs: cycleMs, stale: cycleMs !== null && age * 1000 > STALE_FACTOR * cycleMs + 1e-6 };
  }

  /**
   * What gauge `gm` (an entry of model.gauges) shows at time t from source sa:
   *   { state: 'unknown' }  the DBC has no signal with this SPN
   *   { state: 'none' }     no frame yet
   *   { state: 'na', ... }  the last value is J1939 "not available" (all ones)
   *   { state: 'value', value, raw, unit, t, line, ageS, stale, cycleMs }
   */
  function gaugeAt(gm, sa, t) {
    if (gm.signals.length === 0) { return { state: 'unknown' }; }
    var list = gm.bySource[sa] || [];
    var i = lastAtOrBefore(list, t);
    if (i < 0) { return { state: 'none' }; }
    var e = list[i];
    var s = staleness(e.t, t, e.message.cycleMs);
    var raw = D.rawValue(e.signal, e.frame.data);
    var out = { t: e.t, line: e.frame.line, ageS: s.ageS, stale: s.stale, cycleMs: s.cycleMs, unit: e.signal.unit, raw: raw };
    var allOnes = raw !== null && !e.signal.signed && e.signal.size >= 2 && raw === (1n << BigInt(e.signal.size)) - 1n;
    if (raw === null || allOnes) { out.state = 'na'; return out; }
    out.state = 'value';
    out.value = Number(raw) * e.signal.factor + e.signal.offset;
    return out;
  }

  /** The DM1 of source sa at time t: { state: 'none' } or { state: 'value', dm1, t, line, ageS, stale, cycleMs }. */
  function lampsAt(model, sa, t) {
    var list = model.dm1[sa] || [];
    var i = lastAtOrBefore(list, t);
    if (i < 0) { return { state: 'none' }; }
    var e = list[i];
    var s = staleness(e.t, t, model.dm1Cycle[sa]);
    return { state: 'value', dm1: e.dm1, t: e.t, line: e.line, ageS: s.ageS, stale: s.stale, cycleMs: s.cycleMs };
  }

  /** The first time after t at which some source's DM1 differs from what it was at t (lamps or codes), or null. */
  function nextDm1Change(model, t) {
    var best = null;
    model.dm1Sources.forEach(function (sa) {
      var list = model.dm1[sa];
      var i = lastAtOrBefore(list, t);
      var key = i < 0 ? null : list[i].key;
      for (var j = i + 1; j < list.length; j++) {
        if (list[j].key !== key) {
          if (best === null || list[j].t < best) { best = list[j].t; }
          return;
        }
      }
    });
    return best;
  }

  var api = {
    parseConfig: parseConfig, build: build, gaugeAt: gaugeAt, lampsAt: lampsAt, nextDm1Change: nextDm1Change,
    signalsWithSpn: signalsWithSpn, STALE_FACTOR: STALE_FACTOR
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  root.RigCluster = api;
}(typeof window !== 'undefined' ? window : globalThis));
