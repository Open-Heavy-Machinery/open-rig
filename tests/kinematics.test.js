/* SPDX-License-Identifier: Apache-2.0 */
/* Tests of src/kinematics.js. Run last in tests/index.html (it reports every test); CI runs it in headless Chrome. */
(function (root) {
  'use strict';
  var K = root.RigKinematics;
  var results = root.RIG_TEST_RESULTS || [];

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); }
    catch (e) { results.push({ name: name, ok: false, message: String(e && e.message || e) }); }
  }
  function eq(actual, expected, what) {
    var a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) { throw new Error((what || 'value') + ': expected ' + e + ', got ' + a); }
  }
  function near(actual, expected, tol, what) {
    if (!(Math.abs(actual - expected) <= tol)) { throw new Error((what || 'value') + ': expected ' + expected + ' ± ' + tol + ', got ' + actual); }
  }

  /* A chain with every kind of link, named as no machine is. */
  var BLOCK = {
    title: 'Arm',
    links: [
      { kind: 'revolute', axis: 'vertical', column: 'turn', unit: 'deg' },
      { kind: 'revolute', axis: 'horizontal', column: 'lift', unit: 'deg', offset_m: [-1, 3] },
      { kind: 'prismatic', column: 'reach', unit: 'm', marker: { column: 'load', from: 90, label: 'load' } },
      { kind: 'rope', column: 'line', unit: 'm', falls: 'parts' }
    ],
    check: { radius: 'r', height: 'h' }
  };
  function getter(o) { return function (n) { return o[n] === undefined ? NaN : o[n]; }; }

  test('a well-formed block gives its chain; unknown keys are ignored', function () {
    var c = K.parseConfig(Object.assign({ colour: 'red' }, BLOCK));
    eq(c.warnings, [], 'warnings');
    eq(c.chain.links.length, 4, 'links');
    eq(K.columnsOf(c.chain), ['turn', 'lift', 'reach', 'load', 'line', 'parts', 'r', 'h'], 'columns read');
  });

  test('a malformed block is reported and gives no chain', function () {
    [
      { links: [] },
      { links: [{ kind: 'hinge', column: 'a' }] },
      { links: [{ kind: 'revolute', column: 'a' }] },
      { links: [{ kind: 'prismatic', column: 'a', unit: 'deg' }] },
      { links: [{ kind: 'prismatic', column: 'a', offset_m: [1] }] },
      { links: [{ kind: 'rope', column: 'a', falls: 0 }] },
      { links: [{ kind: 'prismatic', column: '' }] }
    ].forEach(function (raw, i) {
      var c = K.parseConfig(raw);
      eq([c.chain, c.warnings.length], [null, 1], 'block ' + (i + 1));
    });
    eq(K.parseConfig(undefined).present, false, 'no block');
  });

  test('a column the block names that the trace lacks is reported (exit criterion 2)', function () {
    var c = K.parseConfig(BLOCK).chain;
    eq(K.missingColumns(c, ['turn', 'lift', 'reach', 'load', 'line', 'r', 'h']), ['parts'], 'the falls column');
    eq(K.missingColumns(c, ['turn', 'lift', 'reach', 'load', 'line', 'parts', 'r', 'h']), [], 'none');
  });

  test('the pose against one computed by hand', function () {
    var c = K.parseConfig(BLOCK).chain;
    var p = K.pose(c, getter({ turn: 90, lift: 30, reach: 20, line: 12, parts: 4, load: 50 }));
    var end = p.points[p.points.length - 1];
    var r = -1 + 20 * Math.cos(Math.PI / 6), z = 3 + 20 * Math.sin(Math.PI / 6) - 3;
    near(end.r, r, 1e-9, 'r'); near(end.z, z, 1e-9, 'z');
    near(end.x, 0, 1e-9, 'x at 90°'); near(end.y, r, 1e-9, 'y at 90°');
    eq(p.points.length, 4, 'the base, the offset, the boom\'s end, the rope\'s end: a joint alone adds no point');
    eq(p.marks, [], 'no mark below "from"');
    eq(K.pose(c, getter({ turn: 0, lift: 0, reach: 10, line: 1, parts: 1, load: 90 })).marks.length, 1, 'a mark from "from"');
  });

  test('units: rad and mm', function () {
    var c = K.parseConfig({ links: [
      { kind: 'revolute', axis: 'horizontal', column: 'a', unit: 'rad' },
      { kind: 'prismatic', column: 'l', unit: 'mm' }
    ] }).chain;
    var end = K.pose(c, getter({ a: Math.PI / 2, l: 2500 })).points[1];
    near(end.r, 0, 1e-9, 'r'); near(end.z, 2.5, 1e-9, 'z');
  });

  test('a gap in a joint column gives no pose', function () {
    var c = K.parseConfig(BLOCK).chain;
    eq(K.pose(c, getter({ turn: 0, lift: 10, line: 1, parts: 1 })), null, 'no reach');
  });

  test('a state marker: on when not empty and not "0"', function () {
    var c = K.parseConfig({ links: [{ kind: 'prismatic', column: 'l', marker: { column: 's' } }] }).chain;
    eq(K.pose(c, getter({ l: 1, s: 'STOP' })).marks.length, 1, 'STOP');
    eq(K.pose(c, getter({ l: 1, s: '0' })).marks.length, 0, '"0"');
    eq(K.pose(c, getter({ l: 1, s: 0 })).marks.length, 0, '0');
    eq(K.pose(c, getter({ l: 1, s: 1 })).marks.length, 1, '1');
  });

  test('the views keep one scale on both axes and the ground in sight', function () {
    var v = K.views({ rMin: -1, rMax: 40, zMin: 0, zMax: 20, reach: 40 }, 320, 220);
    var a = v.side.px(0, 0), b = v.side.px(10, 10);
    near(b[0] - a[0], -(b[1] - a[1]), 1e-9, 'side: square pixels');
    var t0 = v.top.px(0, 0), t1 = v.top.px(40, 0);
    near(t1[0] - t0[0], 40 * v.top.scale, 1e-9, 'top: the reach to scale');
    eq(K.scaleBar(10, 80), { metres: 5, px: 50 }, 'scale bar: 1, 2 or 5 × 10^n');
  });

  root.RIG_TEST_RESULTS = results;
  if (typeof document !== 'undefined') {
    var failed = results.filter(function (r) { return !r.ok; });
    var out = document.getElementById('out');
    out.textContent = (failed.length === 0 ? 'PASS' : 'FAIL') + ': ' + (results.length - failed.length) + ' of ' + results.length + ' tests\n' +
      results.map(function (r) { return (r.ok ? '  ok    ' : '  FAIL  ') + r.name + (r.ok ? '' : '\n        ' + r.message); }).join('\n');
  }
}(typeof window !== 'undefined' ? window : globalThis));
