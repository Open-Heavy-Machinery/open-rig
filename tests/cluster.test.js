/* SPDX-License-Identifier: Apache-2.0 */
/* Tests of src/cluster.js and of the DBC's signal attributes. Run after bus.test.js, in tests/index.html; CI runs it in headless Chrome. */
(function (root) {
  'use strict';
  var F = root.RigFrames;
  var D = root.RigDbc;
  var J = root.RigJ1939;
  var C = root.RigCluster;
  var results = root.RIG_TEST_RESULTS || [];

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); }
    catch (e) { results.push({ name: name, ok: false, message: String(e && e.message || e) }); }
  }
  function eq(actual, expected, what) {
    var a = JSON.stringify(actual, function (k, v) { return typeof v === 'bigint' ? v.toString() + 'n' : v; });
    var e = JSON.stringify(expected, function (k, v) { return typeof v === 'bigint' ? v.toString() + 'n' : v; });
    if (a !== e) { throw new Error((what || 'value') + ': expected ' + e + ', got ' + a); }
  }

  var DBC = [
    'VERSION ""',
    'BU_: Engine Controller',
    'BO_ 2364539904 EEC1: 8 Engine',
    ' SG_ EngineTorqueMode : 0|4@1+ (1,0) [0|15] "" Controller',
    ' SG_ EngineSpeed : 24|16@1+ (0.125,0) [0|8031.875] "rpm" Controller',
    'BO_ 2566843904 ET1: 8 Engine',
    ' SG_ EngineCoolantTemperature : 0|8@1+ (1,-40) [-40|210] "degC" Controller',
    'BO_ 2566834688 DM1: 8 Engine',
    ' SG_ RedStopLampStatus : 4|2@1+ (1,0) [0|3] "" Controller',
    'BO_ 2566834727 DM1_CTRL: 8 Controller',
    ' SG_ RedStopLampStatus : 4|2@1+ (1,0) [0|3] "" Engine',
    'BA_DEF_ "ProtocolType" STRING ;',
    'BA_DEF_ BO_ "GenMsgCycleTime" INT 0 65535;',
    'BA_DEF_ SG_ "SPN" INT 0 524287;',
    'BA_DEF_DEF_ "GenMsgCycleTime" 0;',
    'BA_DEF_DEF_ "SPN" 0;',
    'BA_ "ProtocolType" "J1939";',
    'BA_ "GenMsgCycleTime" BO_ 2364539904 10;',
    'BA_ "GenMsgCycleTime" BO_ 2566843904 1000;',
    'BA_ "GenMsgCycleTime" BO_ 2566834688 1000;',
    'BA_ "GenMsgCycleTime" BO_ 2566834727 1000;',
    'BA_ "SPN" SG_ 2364539904 EngineSpeed 190;',
    'BA_ "SPN" SG_ 2364539904 EngineTorqueMode 0;',
    'BA_ "SPN" SG_ 2566843904 EngineCoolantTemperature 110;',
    ''
  ].join('\n');

  var META = '# otk-frame-log 1; step_ns=10000000; bus_clock=sim; bus_clock_err_ns=0; source=test\n';
  var HEAD = 't_s,t_bus_s,dir,link,id,flags,len,data,fault\n';
  function frameRows(rows) { return F.parseFrameLog(META + HEAD + rows.join('\n') + '\n'); }
  function model(rows, gauges) {
    var db = D.parseDbc(DBC);
    var p = frameRows(rows);
    if (p.error) { throw new Error('frame log: line ' + p.error.line + ': ' + p.error.message); }
    return C.build(db, p.sorted, J.analyse(p.sorted), gauges || C.parseConfig([
      { spn: 190, label: 'Engine speed', min: 0, max: 2800, red_from: 2300 },
      { spn: 110, label: 'Coolant', min: 0, max: 120 }
    ]).gauges);
  }
  function row(t, id, data, fault) { return t + ',' + t + ',to_dut,engine,' + id + ',x,8,' + data + ',' + (fault || ''); }

  /* EEC1 with 1000 rpm (8000 = 0x1F40), 1500 rpm (0x2EE0), and speed "not available" (0xFFFF) */
  var RPM1000 = 'F07D7D401F00FFFF';
  var RPM1500 = 'F07D7DE02E00FFFF';
  var RPM_NA = 'F07D7DFFFF00FFFF';

  test('reads signal attributes (BA_ "x" SG_): SPN, and 0 as no SPN', function () {
    var db = D.parseDbc(DBC);
    eq(db.error, null, 'error');
    var eec1 = db.messages[0];
    eq([eec1.signals[1].attributes.SPN, eec1.signals[1].spn], ['190', 190], 'EngineSpeed');
    eq(eec1.signals[0].spn, null, 'an SPN of 0 is none');
    eq(db.messages[2].signals[0].spn, null, 'no attribute is none');
    eq(db.attributes.SPN, undefined, 'a signal attribute is not a database attribute');
    eq(C.signalsWithSpn(db, 110).map(function (x) { return x.message.name + '.' + x.signal.name; }), ['ET1.EngineCoolantTemperature'], 'by SPN');
    var bad = D.parseDbc(DBC + 'BA_ "SPN" SG_ 2364539904 NoSuchSignal 91;\n');
    eq(bad.warnings, ['line 25: attribute SPN for an unknown signal NoSuchSignal'], 'unknown signal');
  });

  test('reads the layout\'s cluster block, and says what is wrong in it', function () {
    var c = C.parseConfig([{ spn: 190, label: 'Engine speed', min: 0, max: 2800, red_from: 2300 }, { spn: 110, min: 0, max: 120 }]);
    eq(c.warnings, [], 'warnings');
    eq(c.gauges, [{ spn: 190, label: 'Engine speed', min: 0, max: 2800, redFrom: 2300 }, { spn: 110, label: 'SPN 110', min: 0, max: 120, redFrom: null }], 'gauges');
    eq([C.parseConfig(undefined).present, C.parseConfig(undefined).gauges.length], [false, 0], 'no block');
    eq(C.parseConfig({ spn: 1 }).warnings, ['"cluster" must be a list of gauges'], 'not a list');
    var bad = C.parseConfig([{ spn: 'x', min: 0, max: 1 }, { spn: 1, min: 5, max: 5 }, { spn: 2, min: 0, max: 1, red_from: 'hot' }, { spn: 600000, min: 0, max: 1 }]);
    eq(bad.gauges.length, 0, 'none valid');
    eq(bad.warnings.length, 4, 'four warnings');
  });

  test('a gauge is the decode of the last frame at or before the play head, from the chosen source', function () {
    var m = model([
      row('0.000000000', '0CF00400', RPM1000),
      row('0.010000000', '0CF00401', RPM1500),
      row('0.010000000', '0CF00400', RPM1500),
      row('0.020000000', '0CF00400', RPM1000, 'drop')
    ]);
    eq(m.sources, [0x00, 0x01], 'sources, in the order they first send EEC1');
    var g = m.gauges[0];
    eq(g.unit, 'rpm', 'unit from the DBC');
    eq(C.gaugeAt(g, 0x00, 0.005).value, 1000, 'between two frames');
    eq(C.gaugeAt(g, 0x00, 0.010).value, 1500, 'at a frame');
    eq(C.gaugeAt(g, 0x00, 0.025).value, 1500, 'a lost frame never arrived');
    eq(C.gaugeAt(g, 0x01, 0.005).state, 'none', 'nothing from 0x01 yet');
    eq(C.gaugeAt(g, 0x01, 0.010).value, 1500, 'from 0x01');
    eq(C.gaugeAt(m.gauges[1], 0x00, 1).state, 'none', 'no ET1 at all');
  });

  test('J1939 "not available" is shown as such, not as a value', function () {
    var m = model([row('0.000000000', '0CF00400', RPM_NA)]);
    eq(C.gaugeAt(m.gauges[0], 0x00, 0).state, 'na', 'all ones');
  });

  test('a gauge whose SPN is in no signal of the DBC says so', function () {
    var m = model([row('0.000000000', '0CF00400', RPM1000)], C.parseConfig([{ spn: 91, min: 0, max: 100 }]).gauges);
    eq(C.gaugeAt(m.gauges[0], 0x00, 0).state, 'unknown', 'SPN 91');
  });

  test('stale: silent for more than 3 x the message\'s GenMsgCycleTime (exit criterion 3)', function () {
    var m = model([
      row('0.010000000', '0CF00400', RPM1000),
      row('1.000000000', '18FEEE00', '5AFFFFFFFFFFFFFF')
    ]);
    var rpm = m.gauges[0];
    var cool = m.gauges[1];
    eq([C.gaugeAt(rpm, 0, 0.030).stale, C.gaugeAt(rpm, 0, 0.040).stale, C.gaugeAt(rpm, 0, 0.0401).stale], [false, false, true], 'EEC1, 10 ms: 30 ms');
    eq(C.gaugeAt(cool, 0, 3.999).value, 50, 'ET1 value');
    eq([C.gaugeAt(cool, 0, 3.999).stale, C.gaugeAt(cool, 0, 4.0).stale, C.gaugeAt(cool, 0, 4.001).stale], [false, false, true], 'ET1, 1000 ms: 3 s');
    var r = C.gaugeAt(cool, 0, 4.5);
    eq([r.state, r.value, r.cycleMs, +r.ageS.toFixed(6)], ['value', 50, 1000, 3.5], 'a stale value keeps its value and age');
  });

  /* the engine's DM1 with two codes as a BAM (red stop and amber), and the controller's single-frame DM1 */
  var BAM = [
    row('1.000000000', '18ECFF00', '200A0002FFCAFE00'),
    row('1.050000000', '18EBFF00', '0114FF64000101FF'),
    row('1.100000000', '18EBFF00', '02FFF07EFFFFFFFF')
  ];
  var CTRL_RED = row('0.500000000', '18FECA27', '10FF01F0FF01FFFF');
  var CTRL_OFF = row('2.000000000', '18FECA27', '00FF00000000FFFF');

  test('lamps: one row per source that sends DM1, from single frames and from a BAM', function () {
    var m = model(BAM.concat([CTRL_RED, CTRL_OFF]));
    eq(m.dm1Sources, [0x00, 0x27], 'rows');
    eq(C.lampsAt(m, 0x00, 1.09).state, 'none', 'the BAM is not complete before its last packet');
    var e = C.lampsAt(m, 0x00, 1.10);
    eq([e.dm1.redStop, e.dm1.amberWarning, e.dm1.mil, e.dm1.protect], ['on', 'on', 'off', 'off'], 'engine lamps');
    eq(e.dm1.dtcs.map(function (c) { return c.spn + '/' + c.fmi; }), ['100/1', '524287/16'], 'engine codes');
    var c = C.lampsAt(m, 0x27, 1.10);
    eq([c.dm1.redStop, c.dm1.dtcs[0].spn, c.dm1.dtcs[0].fmi], ['on', 520193, 31], 'the controller lit its own red lamp');
    eq(C.lampsAt(m, 0x27, 2.0).dm1.dtcs, [], 'then cleared it');
  });

  test('a DM1 that stopped arriving shows as old, not as current', function () {
    var m = model([CTRL_RED]);
    eq([C.lampsAt(m, 0x27, 3.5).stale, C.lampsAt(m, 0x27, 3.51).stale], [false, true], '1000 ms period: 3 s');
    eq(C.lampsAt(m, 0x27, 3.51).dm1.redStop, 'on', 'the lamp is still shown, as old');
  });

  test('the next DM1 change: lamps or codes of any source', function () {
    var m = model(BAM.concat([CTRL_RED, row('1.500000000', '18FECA27', '10FF01F0FF01FFFF'), CTRL_OFF]));
    eq(C.nextDm1Change(m, 0), 0.5, 'the controller\'s first');
    eq(C.nextDm1Change(m, 0.5), 1.1, 'the engine\'s BAM');
    eq(C.nextDm1Change(m, 1.1), 2.0, 'a repeat of the same DM1 is not a change');
    eq(C.nextDm1Change(m, 2.0), null, 'none after the last');
  });

  root.RIG_TEST_RESULTS = results;
  if (typeof document !== 'undefined') {
    var failed = results.filter(function (r) { return !r.ok; });
    var out = document.getElementById('out');
    out.textContent = (failed.length === 0 ? 'PASS' : 'FAIL') + ': ' + (results.length - failed.length) + ' of ' + results.length + ' tests\n' +
      results.map(function (r) { return (r.ok ? '  ok    ' : '  FAIL  ') + r.name + (r.ok ? '' : '\n        ' + r.message); }).join('\n');
  }
}(typeof window !== 'undefined' ? window : globalThis));
