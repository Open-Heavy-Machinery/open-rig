/* SPDX-License-Identifier: Apache-2.0 */
/**
 * The machine's kinematic view's model: a chain of joints from a fixed base,
 * read from a trace's columns. Pure functions, no DOM. open-rig knows joints,
 * not machines: the chain is the application's layout's "kinematics" block.
 *
 *   "kinematics": {
 *     "title": "...",                       optional
 *     "links": [ { "kind": ..., "column": ..., "unit": ..., ... }, ... ],
 *     "check": { "radius": column, "height": column }   optional
 *   }
 *
 * Each link moves the chain's end, in order, from the base at (0, 0, 0):
 *   - "revolute" with "axis": "vertical": turns the heading by the column's
 *     angle (anticlockwise seen from above);
 *   - "revolute" with "axis": "horizontal": sets the elevation above the
 *     horizontal by the column's angle (added to the elevation so far);
 *   - "prismatic": extends along the current heading and elevation by the
 *     column's length;
 *   - "rope": hangs straight down from the end by the column's length over
 *     its falls; "falls" is a column or a number (default 1).
 * A link's optional "offset_m": [along, up] is a fixed step before its joint:
 * along the heading, horizontally, and up. Units: "deg" or "rad" for angles,
 * "m" or "mm" for lengths (defaults "deg" and "m").
 * A link's optional "marker": { "column", "from"?, "label"? } marks the link
 * when the column's value is at least "from", or without "from" when it is
 * not 0 (a 0/1 column) or not empty and not "0" (a state column).
 * "check" names columns that hold the chain end's horizontal distance from
 * the base axis and its height, as the application computed them.
 *
 * Keys open-rig does not know are ignored, as everywhere in the layout.
 */
(function (root) {
  'use strict';

  var ANGLE = { deg: Math.PI / 180, rad: 1 };
  var VIEW_W = 320, VIEW_H = 220; /* each view's canvas, in CSS pixels */
  var LENGTH = { m: 1, mm: 0.001 };

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isName(v) { return typeof v === 'string' && v !== ''; }

  /** Checks a layout's "kinematics" block. Returns { chain, warnings, present }; chain is null if unusable. */
  function parseConfig(raw) {
    var out = { chain: null, warnings: [], present: raw !== undefined };
    if (raw === undefined) { return out; }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.links) || raw.links.length === 0) {
      out.warnings.push('"kinematics" must be an object with a non-empty list "links"');
      return out;
    }
    var links = [];
    for (var i = 0; i < raw.links.length; i++) {
      var l = raw.links[i];
      var where = 'kinematics link ' + (i + 1);
      if (!l || typeof l !== 'object') { out.warnings.push(where + ' is not an object'); return out; }
      var kind = l.kind;
      var angular = kind === 'revolute';
      if (kind !== 'revolute' && kind !== 'prismatic' && kind !== 'rope') {
        out.warnings.push(where + ': "kind" must be "revolute", "prismatic" or "rope"'); return out;
      }
      if (angular && l.axis !== 'vertical' && l.axis !== 'horizontal') {
        out.warnings.push(where + ': a revolute link needs "axis": "vertical" or "horizontal"'); return out;
      }
      if (!isName(l.column)) { out.warnings.push(where + ': "column" must name a trace column'); return out; }
      var unit = l.unit === undefined ? (angular ? 'deg' : 'm') : l.unit;
      var scale = angular ? ANGLE[unit] : LENGTH[unit];
      if (scale === undefined) {
        out.warnings.push(where + ': "unit" must be ' + (angular ? '"deg" or "rad"' : '"m" or "mm"')); return out;
      }
      var off = [0, 0];
      if (l.offset_m !== undefined) {
        if (!Array.isArray(l.offset_m) || l.offset_m.length !== 2 || !isNum(l.offset_m[0]) || !isNum(l.offset_m[1])) {
          out.warnings.push(where + ': "offset_m" must be [along, up] in metres'); return out;
        }
        off = [l.offset_m[0], l.offset_m[1]];
      }
      var falls = 1;
      if (kind === 'rope' && l.falls !== undefined) {
        if (isName(l.falls) || (isNum(l.falls) && l.falls >= 1)) { falls = l.falls; }
        else { out.warnings.push(where + ': "falls" must be a column or a number from 1'); return out; }
      }
      var marker = null;
      if (l.marker !== undefined) {
        if (!l.marker || !isName(l.marker.column) || (l.marker.from !== undefined && !isNum(l.marker.from))) {
          out.warnings.push(where + ': "marker" must be { "column", "from"?, "label"? }'); return out;
        }
        marker = { column: l.marker.column, from: l.marker.from === undefined ? null : l.marker.from,
          label: isName(l.marker.label) ? l.marker.label : l.marker.column };
      }
      links.push({ kind: kind, axis: angular ? l.axis : null, column: l.column, scale: scale, offset: off,
        falls: falls, marker: marker });
    }
    var check = null;
    if (raw.check !== undefined) {
      if (!raw.check || !isName(raw.check.radius) || !isName(raw.check.height)) {
        out.warnings.push('kinematics "check" must be { "radius": column, "height": column }; ignored');
      } else {
        check = { radius: raw.check.radius, height: raw.check.height };
      }
    }
    out.chain = { title: isName(raw.title) ? raw.title : 'Kinematics', links: links, check: check };
    return out;
  }

  /** Every column the chain reads (joints, falls, markers, check), once each, in order. */
  function columnsOf(chain) {
    var seen = {}, out = [];
    function add(n) { if (isName(n) && !seen[n]) { seen[n] = true; out.push(n); } }
    chain.links.forEach(function (l) {
      add(l.column);
      if (typeof l.falls === 'string') { add(l.falls); }
      if (l.marker) { add(l.marker.column); }
    });
    if (chain.check) { add(chain.check.radius); add(chain.check.height); }
    return out;
  }

  /** The columns the chain reads that `names` (a trace's header) lacks. */
  function missingColumns(chain, names) {
    return columnsOf(chain).filter(function (n) { return names.indexOf(n) < 0; });
  }

  /**
   * The chain's points for one row: `get(name)` returns the column's value
   * there (NaN for a gap). Returns { points, heading, marks } or null when a
   * value is missing. points[0] is the base; each link adds the point after
   * its offset, if it has one, then the point after its joint. A point is
   * { x, y, z, r }: x and y in the horizontal plane, z up, r the horizontal
   * distance from the base along the final heading (the side view's abscissa).
   */
  function pose(chain, get) {
    var x = 0, y = 0, z = 0, heading = 0, elev = 0;
    var raw = [{ x: 0, y: 0, z: 0, link: -1 }];
    var marks = [];
    for (var i = 0; i < chain.links.length; i++) {
      var l = chain.links[i];
      var v = get(l.column);
      if (!isNum(v)) { return null; }
      if (l.offset[0] !== 0 || l.offset[1] !== 0) {
        x += l.offset[0] * Math.cos(heading); y += l.offset[0] * Math.sin(heading); z += l.offset[1];
        raw.push({ x: x, y: y, z: z, link: i, fixed: true });
      }
      if (l.kind === 'revolute') {
        if (l.axis === 'vertical') { heading += v * l.scale; } else { elev += v * l.scale; }
        continue;
      }
      if (l.kind === 'prismatic') {
        var d = v * l.scale;
        x += d * Math.cos(elev) * Math.cos(heading); y += d * Math.cos(elev) * Math.sin(heading); z += d * Math.sin(elev);
      } else {
        var n = typeof l.falls === 'string' ? get(l.falls) : l.falls;
        if (!isNum(n) || n < 1) { return null; }
        z -= (v * l.scale) / n;
      }
      raw.push({ x: x, y: y, z: z, link: i });
      if (l.marker) {
        var m = get(l.marker.column);
        var on = isNum(m) ? (l.marker.from === null ? m !== 0 : m >= l.marker.from)
          : (l.marker.from === null && typeof m === 'string' && m !== '' && m !== '0');
        if (on) { marks.push({ link: i, label: l.marker.label, value: m }); }
      }
    }
    var c = Math.cos(heading), s = Math.sin(heading);
    var points = raw.map(function (p) { return { x: p.x, y: p.y, z: p.z, r: p.x * c + p.y * s, link: p.link, fixed: !!p.fixed }; });
    return { points: points, heading: heading, marks: marks };
  }

  /** The chain's end, and the check columns' values, for one row. */
  function endAndCheck(chain, get) {
    var p = pose(chain, get);
    if (!p) { return null; }
    var end = p.points[p.points.length - 1];
    var chk = chain.check ? { r: get(chain.check.radius), z: get(chain.check.height) } : null;
    return { end: end, check: chk };
  }

  /**
   * The largest extent of the chain over every row: the bounds the views are
   * scaled to, so that the scale does not change while the play head moves.
   * `rows` is a count and `getAt(i, name)` a row's value.
   */
  function extent(chain, rows, getAt) {
    var b = { rMin: 0, rMax: 0, zMin: 0, zMax: 0, reach: 0 };
    for (var i = 0; i < rows; i++) {
      var p = pose(chain, function (n) { return getAt(i, n); });
      if (!p) { continue; }
      p.points.forEach(function (q) {
        b.rMin = Math.min(b.rMin, q.r); b.rMax = Math.max(b.rMax, q.r);
        b.zMin = Math.min(b.zMin, q.z); b.zMax = Math.max(b.zMax, q.z);
        b.reach = Math.max(b.reach, Math.sqrt(q.x * q.x + q.y * q.y));
      });
    }
    return b;
  }

  /**
   * A view's mapping from metres to pixels: the same scale on both axes, the
   * bounds fitted inside w × h with `pad` pixels around them. Returns
   * { scale, px(u, v) } with v up (the canvas's y down).
   */
  function fit(uMin, uMax, vMin, vMax, w, h, pad) {
    var du = Math.max(uMax - uMin, 1e-6), dv = Math.max(vMax - vMin, 1e-6);
    var scale = Math.min((w - 2 * pad) / du, (h - 2 * pad) / dv);
    var ou = pad + ((w - 2 * pad) - du * scale) / 2, ov = pad + ((h - 2 * pad) - dv * scale) / 2;
    return {
      scale: scale,
      px: function (u, v) { return [ou + (u - uMin) * scale, h - (ov + (v - vMin) * scale)]; }
    };
  }

  /**
   * The two views' mappings for a canvas of w × h pixels each: the side view
   * (r across, z up, the ground at z = 0 always in sight) and the top view (x
   * across, y up, a circle of the largest reach around the base). The page
   * draws with these, and the tests check the drawn chain's end with them.
   */
  function views(b, w, h) {
    var pad = 16;
    var reach = Math.max(b.reach, 1e-3);
    return {
      side: fit(Math.min(b.rMin, 0), Math.max(b.rMax, 0), Math.min(b.zMin, 0), Math.max(b.zMax, 0), w, h, pad),
      top: fit(-reach, reach, -reach, reach, w, h, pad)
    };
  }

  /** A scale bar's length: 1, 2 or 5 times a power of ten metres, at most `maxPx` pixels at `scale` px/m. */
  function scaleBar(scale, maxPx) {
    var m = maxPx / scale;
    var p = Math.pow(10, Math.floor(Math.log10(m)));
    var best = p;
    [1, 2, 5].forEach(function (k) { if (k * p <= m) { best = k * p; } });
    return { metres: best, px: best * scale };
  }

  root.RigKinematics = {
    parseConfig: parseConfig, columnsOf: columnsOf, missingColumns: missingColumns,
    pose: pose, endAndCheck: endAndCheck, extent: extent, fit: fit, views: views, scaleBar: scaleBar,
    VIEW_W: VIEW_W, VIEW_H: VIEW_H
  };
}(typeof window !== 'undefined' ? window : globalThis));
