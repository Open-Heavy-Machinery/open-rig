# open-rig roadmap

open-rig is a viewer: it reads the files the family writes (traces, verdicts, frame logs) and the files an application owns (its layout and its DBC), and it knows no machine. Each milestone below says what it reads and what it shows. Everything not listed here is not planned yet; what open-rig does not do is in the [README](README.md#what-it-does-not-do).

| Milestone | What | Status |
|---|---|---|
| **v0.1** | Traces: one or two CSV files on a shared time axis, panels from a layout or from column units, A against B | done ([#1](https://github.com/Open-Heavy-Machinery/open-rig/pull/1)) |
| **v0.2** | The acceptance oracle's verdicts over the trace | done ([#2](https://github.com/Open-Heavy-Machinery/open-rig/pull/2)) |
| **v0.3** | The bus: a frame log next to the trace, decoded with a DBC; J1939 matching by PGN, BAM, DM1, TSC1 integrity | done ([#3](https://github.com/Open-Heavy-Machinery/open-rig/pull/3), tag `v0.3`) |
| **v0.4** | The cluster strip and replay: what the cab's instrument cluster shows, read from the bus, at a play head that can be played | done ([#5](https://github.com/Open-Heavy-Machinery/open-rig/pull/5)) |
| *not numbered* | The engine-angle view: crank, cam and the injection pulses over 720° | *(planned)* |
| **v0.5** | The machine's kinematic view: a joint chain from trace columns, with open-crank v0.9 | done ([#9](https://github.com/Open-Heavy-Machinery/open-rig/pull/9)) |
| **v0.6** | The kinematic view in 3D, with primitive shapes, and live from a running bench through open-tick's bridge (Track V) | *(planned)*, deferred until after open-crane v0.1 (the maintainer, 2026-12-07) |

## v0.4: the cluster strip

A strip of gauges and lamps over the plots: what an operator would see in the cab at the play head, read from the bus only (the frame log and the DBC), never from the trace.

**In scope.**
- Gauges chosen by SPN: the DBC's signal attribute `SPN`, and an optional `cluster` block in the application's layout that lists `{spn, label, min, max, red_from?}`.
- The gauges' source address: a selector; the default is the first address that sends EEC1.
- One row of DM1 lamps (red stop, amber warning, MIL, protect) and trouble codes per source address that sends DM1, from single frames and from BAM transfers.
- Stale data shown as stale: a value whose message has been silent for more than 3 × its `GenMsgCycleTime`.
- A persistent play head (a click sets it), Play and Pause at 1×, 2× and 4×, one frame back or forward, and a jump to the next DM1 change.

**Out of scope.** Anything live (a running simulator feeding the page, controls that drive it), the engine-angle view, and the cluster's behaviour with several engines beyond the source selector.

**Exit criteria.**
- [x] 1. With `hoist_step`'s frame log and DBC, the strip shows engine speed, coolant and oil pressure by SPN, and a test checks that each value equals the DBC decode of the last frame at or before the play head. *`tests/examples.html`: 1101 values at 367 play heads.*
- [x] 2. With `engine_dtc_red_and_amber`, the engine's row lights red stop and amber with both codes at frame 2874. *`tests/examples.html`, and CI's page load with `frame=2874`.*
- [x] 3. A message silent for longer than 3 × its `GenMsgCycleTime` is marked stale (a test). *`tests/cluster.test.js`: EEC1, ET1 and DM1 at the boundary.*
- [x] 4. No machine name appears in open-rig's code (a grep check in CI). *CI job `generic`.*

## Toward the family's v1.0 *(planned)*

The family's v1.0 (open-crank's [ROADMAP](https://github.com/Open-Heavy-Machinery/open-crank/blob/main/ROADMAP.md), decided on 2026-12-05) puts your firmware at Level 1 and Level 2 in the loop at once, and shows the machine's kinematic view at the same time as the cluster and the other views. open-rig draws those views from the family's own plant. They have no numbers, and each needs its own design.

- **The engine-angle view:** crank, cam and the six injection pulses over 720°, for an ECU at Level 1 or Level 2. First to decide: in which file the Level 2 captures reach open-rig.
- **The machine's kinematic view,** with open-crank v0.9 (specified on 2026-12-06, done in #9; see below). It is drawn in the browser from what the application's files describe, with no manufacturer meshes and no machine name in open-rig's code (v0.4's criterion 4 still holds).

## v0.5: the machine's kinematic view

A side and a top view of the machine at the play head, drawn as a chain of joints. open-rig knows joints, not machines: open-crank v0.9's crane is the first chain, and it must be describable without a word of crane in open-rig's code.

**What it reads.**
- **The trace:** one column per joint. For open-crank's `crane` these are the slew angle, the luffing angle, the boom length and the rope paid out, with the radius and the hook height beside them as a check.
- **A `kinematics` block in the application's layout** (as the `cluster` block is): a list of links from a fixed base. Each link has a kind, its column, its unit and its fixed offsets:
  - `revolute` about the vertical axis (slew);
  - `revolute` about a horizontal axis (luffing);
  - `prismatic` along the last link (telescoping);
  - `rope`, a vertical segment hanging from the end, with the count of falls given by a column or a constant.
- An optional marker per link from a 0/1 or state column, for example the load moment limiter's state shown on the boom. Keys open-rig does not know are ignored, as everywhere in the layout.

**In scope.**
- The two views follow the play head and Play.
- With trace B loaded, its chain is drawn dashed over A's.
- A column the block names that the trace does not have is reported and the chain is not drawn.
- Lengths are drawn to scale, with a scale bar.

**Out of scope.** 3D, meshes, sway, anything live, and the engine-angle view.

**Exit criteria.**
- [x] 1. With an open-crank `crane` trace and its layout, the hook's position drawn at the play head equals the one computed from the trace's own radius and hook-height columns, within a pixel, at every row of the example (a test). *`tests/examples.html`: 3600 rows of `movements_light`, in the side and the top view, at the page's canvas size.*
- [x] 2. A layout naming a missing column reports it and draws no chain (a test). *`tests/kinematics.test.js`, and CI's page load of `hoist_step` with the crane's layout.*
- [x] 3. No machine name appears in open-rig's code (CI's `generic` job, extended to the new files). *The job greps all of `src/`, `src/kinematics.js` included.*
- [x] 4. open-crank's layout with its `kinematics` block and a `crane` trace are copied into `examples/` at an open-crank commit, as `hoist_step` is. *`examples/movements_light.layout.json` (open-crank's `viewer-crane.json`, compared byte for byte by CI's `examples` job) and `examples/movements_light.csv`, at open-crank `5bc0c0b`.*

**After the family's v1.0:** a 3D engine (MuJoCo first) may draw the machine too, first only as a viewer and then in co-simulation. That work lives in open-crank and in separate repositories. The cluster reads the bus, so it does not depend on who draws the machine.

- **First, MuJoCo (planned on 2026-12-07):** [open-crane](https://github.com/Open-Heavy-Machinery/open-crane) v0.1 poses its MuJoCo crane from open-crank's crane, live from the bus or from a trace (its [ROADMAP](https://github.com/Open-Heavy-Machinery/open-crane/blob/main/ROADMAP.md)). open-rig does not change for it.
- **Then, v0.6, deferred and not dropped (the maintainer, 2026-12-07):** the kinematic view in 3D with primitive shapes (cylinders, boxes, the rope), still from the layout's `kinematics` block and with no machine name in open-rig's code, and a live source: a small bridge from open-tick that reads the bus of a running bench and serves the page on `localhost` (Track V). It needs its own design: the transport, its versioned contract, and its clock. It runs in a browser, which MuJoCo does not.

