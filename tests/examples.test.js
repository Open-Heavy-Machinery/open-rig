/* SPDX-License-Identifier: Apache-2.0 */
/*
 * The cluster against the examples in examples/: exit criteria 1 and 2 of
 * open-rig v0.4. The page fetches the files, so it must be served over HTTP
 * (python3 -m http.server, then open tests/examples.html); CI does that.
 */
(function (root) {
  'use strict';
  var F = root.RigFrames;
  var D = root.RigDbc;
  var J = root.RigJ1939;
  var C = root.RigCluster;
  var results = [];

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); }
    catch (e) { results.push({ name: name, ok: false, message: String(e && e.message || e) }); }
  }
  function eq(actual, expected, what) {
    var a = JSON.stringify(actual);
    var e = JSON.stringify(expected);
    if (a !== e) { throw new Error((what || 'value') + ': expected ' + e + ', got ' + a); }
  }
  function get(url) {
    return fetch(url).then(function (r) { if (!r.ok) { throw new Error(url + ': HTTP ' + r.status); } return r.text(); });
  }
  function report() {
    var failed = results.filter(function (r) { return !r.ok; });
    document.getElementById('out').textContent = (failed.length === 0 ? 'PASS' : 'FAIL') + ': ' + (results.length - failed.length) + ' of ' + results.length + ' tests\n' +
      results.map(function (r) { return (r.ok ? '  ok    ' : '  FAIL  ') + r.name + (r.ok ? '' : '\n        ' + r.message); }).join('\n');
  }

  /*
   * The value a gauge must show, found the slow way: every frame of the log,
   * in file order; the last one at or before t, from `sa`, that reached its
   * receiver and has the PGN of a message with a signal of that SPN, decoded
   * with the DBC.
   */
  function expected(db, frames, spn, sa, t) {
    var sigs = C.signalsWithSpn(db, spn);
    var best = null;
    frames.forEach(function (f) {
      if (f.lost || !f.ext || f.t > t) { return; }
      var p = J.parts(f.id);
      if (p.source !== sa) { return; }
      sigs.forEach(function (x) {
        if (J.parts(x.message.id).pgn !== p.pgn) { return; }
        if (!best || f.t >= best.f.t) { best = { f: f, x: x }; }
      });
    });
    if (!best) { return null; }
    var d = D.decodeSignals(best.x.message, best.f.data).filter(function (s) { return s.name === best.x.signal.name; })[0];
    return d.value;
  }

  Promise.all([
    get('../examples/open-crank.dbc'), get('../examples/hoist_step.layout.json'), get('../examples/hoist_step.frames.csv'),
    get('../examples/engine_dtc_red_and_amber.frames.csv')
  ]).then(function (texts) {
    var db = D.parseDbc(texts[0]);
    var layout = JSON.parse(texts[1]);
    var cfg = C.parseConfig(layout.cluster);
    var hoist = F.parseFrameLog(texts[2]);
    var dtc = F.parseFrameLog(texts[3]);

    test('the examples load: the DBC with SPNs, the layout with its cluster block, both frame logs', function () {
      eq([db.error, hoist.error, dtc.error, cfg.warnings], [null, null, null, []], 'errors');
      eq(cfg.gauges.map(function (g) { return g.spn; }), [190, 110, 100], 'gauges');
      eq([190, 110, 100].map(function (spn) {
        return C.signalsWithSpn(db, spn).map(function (x) { return x.message.name + '.' + x.signal.name; }).join();
      }), ['EEC1.EngineSpeed', 'ET1.EngineCoolantTemperature', 'EFLP1.EngineOilPressure'], 'signals');
    });

    test('criterion 1: hoist_step, every gauge equals the DBC decode of the last frame at or before the play head', function () {
      var m = C.build(db, hoist.sorted, J.analyse(hoist.sorted), cfg.gauges);
      eq(m.sources, [0x00], 'sources');
      var end = hoist.sorted[hoist.sorted.length - 1].t;
      var heads = [];
      for (var t = 0; t <= end + 1e-9; t += 0.137) { heads.push(t); }
      /* and exactly at, and just before, frames of each gauge's message */
      for (var i = 0; i < hoist.sorted.length; i += 97) { heads.push(hoist.sorted[i].t, hoist.sorted[i].t - 1e-6); }
      var checked = 0;
      var withValue = 0;
      heads.forEach(function (h) {
        m.gauges.forEach(function (gm) {
          var want = expected(db, hoist.frames, gm.config.spn, 0x00, h);
          var got = C.gaugeAt(gm, 0x00, h);
          if (want === null) { eq(got.state, 'none', 'SPN ' + gm.config.spn + ' at ' + h); }
          else { eq([got.state, got.value], ['value', want], 'SPN ' + gm.config.spn + ' at ' + h); withValue++; }
          checked++;
        });
      });
      if (withValue < checked * 0.9) { throw new Error('too few heads with a value: ' + withValue + ' of ' + checked); }
    });

    test('criterion 2: engine_dtc_red_and_amber, the engine\'s row lights red stop and amber with both codes at frame 2874', function () {
      var m = C.build(db, dtc.sorted, J.analyse(dtc.sorted), cfg.gauges);
      var f = dtc.frames.filter(function (x) { return x.line === 2874; })[0];
      var r = C.lampsAt(m, 0x00, f.t);
      eq([r.state, r.stale, r.t], ['value', false, f.t], 'the DM1 completed by frame 2874');
      eq([r.dm1.redStop, r.dm1.amberWarning, r.dm1.mil, r.dm1.protect], ['on', 'on', 'off', 'off'], 'lamps');
      eq(r.dm1.dtcs.map(function (c) { return 'SPN ' + c.spn + ' FMI ' + c.fmi; }), ['SPN 100 FMI 1', 'SPN 110 FMI 16'], 'codes');
      var before = C.lampsAt(m, 0x00, f.t - 0.01);
      eq([before.dm1.redStop, before.dm1.amberWarning, before.dm1.dtcs.length], ['off', 'off', 0], 'one step before: the last DM1 had no code');
    });

    report();
  }).catch(function (e) {
    results.push({ name: 'fetch the examples', ok: false, message: e.message });
    report();
  });
}(typeof window !== 'undefined' ? window : globalThis));
