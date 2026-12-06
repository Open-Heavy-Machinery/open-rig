# open-rig

A viewer for [open-tick](https://github.com/Open-Heavy-Machinery/open-tick) traces: open one or two CSV files, plot them on a shared time axis and compare them, see where each acceptance criterion passed or failed, see the CAN frames of the run, decoded, and see the machine move as a chain of joints. Part of [Open Heavy Machinery](https://open-heavy-machinery.github.io).

**Status: pre-alpha. v0.2 draws the acceptance oracle's verdicts over the trace; v0.3 shows the bus: a frame log next to the trace, decoded with a DBC (J1939 included); v0.4 adds the cluster strip, what the cab's instrument cluster shows, read from the bus, and a play head to replay the run; v0.5 adds the kinematic view, which draws the machine from its trace as a chain of joints described by the application's layout.** It is still a static page. Everything marked *(planned)* does not exist yet; the milestones are in [ROADMAP.md](ROADMAP.md).

It runs in the browser. No file is uploaded and nothing is installed: one HTML page, plain JavaScript, no external scripts or fonts.

## Use it

Serve the folder and open it:

```bash
python3 -m http.server 8000      # then open http://localhost:8000
```

Choose or drop a trace as **A**, and optionally another as **B** (drawn dashed). The examples need the page to be served as above; opening `index.html` straight from the disk works for files you choose by hand.

- **Wheel** zooms, **drag** pans, **double-click** resets. With the plots focused: arrow keys, `+`, `-`, `0`.
- Click a signal in a legend to hide it. Hovering shows each signal's value at that time.
- With A and B loaded, a table gives, for every column they share, the largest difference, when it happens and the rms. *B time offset* shifts B in time, for a board trace that starts later than the simulator's.
- With a **verdict file** loaded next to trace A, a list of criteria and a strip of their windows appear above the plots. Choose a criterion to zoom to it and draw it over every plot (see [Verdicts](#verdicts)).
- With a **frame log** (and optionally a **DBC**), a bus panel appears under the criteria: one lane per message, source and direction, on the same axis and cursor as the plots. Choose a frame to decode it (see [The bus](#the-bus)).
- A **click** on any plot sets the **play head**, which stays where it was put. **Play** moves it at 1×, 2× or 4× real time, *frame* steps one frame of the bus (one row of the trace without a frame log), and *next DM1 change* jumps to the next change of any source's lamps or trouble codes. With the plots focused: space, comma and period. The legends show the values at the play head when the pointer is not over a plot.
- With a frame log, a J1939 DBC and a layout with a `cluster` block, the **cluster** shows gauges and lamps at the play head (see [The cluster](#the-cluster)).
- With a layout that has a `kinematics` block, the **kinematic view** draws the machine as a chain of joints from the side and from above, at the play head (see [The kinematic view](#the-kinematic-view)).
- Links can name the files: `index.html?a=examples/hoist_step.csv&layout=examples/hoist_step.layout.json` (`a`, `b`, `layout`, `verdicts`, `frames` and `dbc`; same-origin, or a server that allows it). `criterion=F1` selects a criterion once loaded, `frame=2837` the frame on that line of the frame log (and puts the play head on it), `head=8.11` puts the play head at that time, and `latency=1` shows the latency strip.

## What it reads

The CSV that open-tick writes; the format is in [open-tick's `docs/trace-format.md`](https://github.com/Open-Heavy-Machinery/open-tick/blob/main/docs/trace-format.md). open-rig knows nothing else about the machine: it depends on that format, never on an application.

The header carries names, not types or units, so:

- a column is a number column if every non-empty cell is a number, and a text column otherwise; empty cells are gaps;
- without a layout, number columns are grouped into panels by the unit their name ends in (`rpm`, `_nm`, `_pct`, `_bar`, `_kpa`, `_c`, `_frac`), and text columns and 0/1 columns are drawn as state strips.

### Verdicts

open-tick's acceptance oracle can write its verdicts as a file, one row per criterion. The format is in [open-tick's `docs/verdict-format.md`](https://github.com/Open-Heavy-Machinery/open-tick/blob/main/docs/verdict-format.md) (since open-tick v0.2.1), and open-rig reads it by column name. Load it as **Verdicts**, or drop a file whose name ends in `verdicts.csv`:

- each criterion's window is shaded, green if it passed and red if it failed;
- ▼ marks the event a reaction is timed from, ● where the reaction ended (`event_s + reaction_ms`), ✕ the first violation;
- the list says, for each criterion, its window and what happened: the reaction time, "not holding", the first violation, or a window the run did not reach or did not cover.

The verdicts' times are on trace A's time axis. open-rig draws them as the oracle wrote them, and does not grade anything itself.

### The bus

open-tick writes a **frame log** (since open-tick v0.3.1; `--frames` in open-crank's runners): every CAN frame of a run, one row each. The format is in [open-tick's `docs/frame-log-format.md`](https://github.com/Open-Heavy-Machinery/open-tick/blob/main/docs/frame-log-format.md). Load it as **Frames**, or drop a file whose name ends in `frames.csv`. It works with a trace or on its own.

Each frame has two times. **`t_s` places it on the axis**: the step in which it crossed the simulated machine's side, the same axis as the trace and the verdicts. **`t_bus_s`** is when it was on the bus, measured by the clock the file names (`sim`, `kernel`, `host`, `bridge`). It is shown as a measurement, never used to move the frame: in the frame's table, and in a strip of `t_bus − t_s` you can turn on.

In the bus panel:

- one lane per message (or identifier), source address and direction, with a tick per frame;
- ▯ a frame the link lost before it reached its receiver (`drop`, `drop_one_in`, `bus_off`, `overflow`);
- red: a corrupted frame, or a TSC1 that is not intact;
- a red line under a lane: more than twice the message's period (the DBC's `GenMsgCycleTime`) without a frame;
- shade: a step in which a link fault touched the lane.

Choose a frame and a table below the panel decodes it: both times, direction, link and fault, identifier and data, and every signal of its DBC message with its value, raw value and meaning (value tables; "not available" for a J1939 all-ones value; a value outside the DBC's range). *Previous* and *next* walk the lane.

A **DBC** (Vector's CAN dictionary format, also read by cantools and SavvyCAN) names the frames and their signals. Load it as **Bus dictionary**, or drop a `.dbc`. The application owns it, as it owns its layout: [`examples/open-crank.dbc`](examples/open-crank.dbc) is open-crank's. open-rig reads messages, signals (Intel and Motorola, signed and unsigned), value tables, comments, the attributes `ProtocolType`, `VFrameFormat` and `GenMsgCycleTime`, and the signal attribute `SPN` (`BA_ "SPN" SG_ <id> <signal> <spn>;`, the usual way a J1939 DBC says which SPN a signal is). Multiplexed signals and other sections are skipped with a warning.

When the DBC says `ProtocolType "J1939"`, a small J1939 layer (`src/j1939.js`) adds what a DBC cannot say:

- frames are matched with messages by PGN (and source address), with priority, source and destination shown;
- BAM transfers (TP.CM and TP.DT) are reassembled, and an incomplete one says why (a packet out of order, more than 750 ms between packets);
- DM1 is read: the four lamps and every trouble code, with SPN, FMI and the FMI's J1939-73 text;
- each TSC1's checksum (SPN 4207) and counter (SPN 4206) are checked, as open-crank's `tsc1_intact` does.

Without a DBC, lanes are by identifier and frames are shown raw. open-rig knows no machine: everything J1939 comes from the DBC's attribute, and plain CAN works the same way.

### The cluster

The cluster is what an instrument cluster in the cab would show at the play head. **It reads the bus only, the frame log and the DBC, never the trace**: it is what the machine said on the bus, and open-rig still knows no machine. Without a frame log it says "no bus" and shows nothing.

- **Gauges, chosen by SPN.** The layout's `cluster` block lists them, and the DBC's signal attribute `SPN` says which signal of which message carries each one. A gauge shows the DBC decode of the last frame at or before the play head that reached its receiver, on a round scale with its red zone (`red_from`); "not available" for a J1939 all-ones value.
- **Source.** A gauge reads one source address. The default is the first address that sends EEC1 (PGN 61444); when several send, a selector appears.
- **Lamps.** One row per source address that sends DM1, from single frames and from BAM transfers (counted when their last packet arrives): red stop, amber warning, MIL and protect, and the trouble codes as SPN and FMI. The rows are not merged as a real cab would, so you can see who lit what.
- **Stale.** Every gauge and lamp row gives the age of its value. When its message has been silent for more than 3 × its `GenMsgCycleTime`, it is marked stale: the value stays, greyed, with its age. A lamp from a DM1 that stopped arriving shows as old, not as current.

```json
"cluster": [
  { "spn": 190, "label": "Engine speed", "min": 0, "max": 2800, "red_from": 2300 },
  { "spn": 110, "label": "Coolant", "min": 0, "max": 120 },
  { "spn": 100, "label": "Oil pressure", "min": 0, "max": 600 }
]
```

The scales are the application's: a DBC's ranges are the encoding's, not the machine's (engine speed goes to 8031.875 rpm).

![The cluster at frame 2874 of engine_dtc_red_and_amber: engine speed, coolant and oil pressure by SPN, and the engine's row with the red stop and amber warning lamps on and two trouble codes](docs/cluster-light.png)

*The cluster at frame 2874 of `engine_dtc_red_and_amber` (the example "two engine faults"); [the same in the dark theme](docs/cluster-dark.png).*

### The kinematic view

The kinematic view draws the machine at the play head as a chain of joints, from the side and from above. **It reads the trace only**, one column per joint, and the chain is described by the layout's `kinematics` block: open-rig knows joints, not machines. Lengths are to scale, with a scale bar, and the scale stays fixed over the run. With trace B loaded, B's chain is drawn dashed over A's.

```json
"kinematics": {
  "title": "Crane",
  "links": [
    { "kind": "revolute", "axis": "vertical", "column": "crane.slew_deg", "unit": "deg" },
    { "kind": "revolute", "axis": "horizontal", "column": "crane.luff_deg", "unit": "deg", "offset_m": [-1, 3] },
    { "kind": "prismatic", "column": "crane.boom_m", "unit": "m",
      "marker": { "column": "crane.lmb_pct", "from": 90, "label": "load moment %" } },
    { "kind": "rope", "column": "crane.rope_m", "unit": "m", "falls": "crane.reeving" }
  ],
  "check": { "radius": "crane.radius_m", "height": "crane.hook_m" }
}
```

- **Links,** in order from a fixed base: a `revolute` about the vertical axis turns the heading; a `revolute` about a horizontal axis raises the elevation; a `prismatic` link extends along the heading and elevation; a `rope` hangs straight down from the end, its length over its falls (a column or a number). Units are `deg` or `rad`, `m` or `mm`.
- **`offset_m`:** `[along, up]`, a fixed step before the link's joint, along the heading and up (above: the boom's pivot is 1 m behind the slewing axis and 3 m up).
- **`marker`:** draws the link in red while its column is at least `from`, or, without `from`, while it is not 0 (a 0/1 column) or not empty and not `0` (a state column).
- **`check`:** columns with the chain end's horizontal distance from the base axis and its height, as the application computed them. They are shown next to the drawn end, as a check of the layout.
- A column the block names that the trace does not have is reported, and no chain is drawn. Keys open-rig does not know are ignored.

The side view is drawn in the plane of the last heading, with the ground at height 0; the top view has a circle at the largest reach in the run.

### Layouts

A **layout** is a small JSON file that says which columns go in which panel. It belongs to the application, next to its scenarios, not to open-rig. [`examples/hoist_step.layout.json`](examples/hoist_step.layout.json) is open-crank's:

```json
{
  "version": 1,
  "time": "t_s",
  "panels": [
    { "title": "Engine speed", "unit": "rpm", "columns": ["rpm", "ecu_target_rpm"] }
  ],
  "states": ["ecu_state", "mc_state"]
}
```

A column the layout names that the trace does not have is reported and skipped. An optional `cluster` block lists the cluster's gauges (see [The cluster](#the-cluster)); keys open-rig does not know are ignored.

## What it does not do

- **The kinematic view is a stick drawing:** joints from a fixed base, in two flat views. No 3D, no meshes, no sway, nothing the trace does not hold.
- **No live view yet.** *(planned)* A WebSocket view, fed by a small bridge from a running simulator. The bus view and the cluster replay recorded frame logs only; the cluster has no controls that drive anything.
- **No J1939 transport beyond BAM.** RTS/CTS transfers are not reassembled, and SPNs are shown by number, not by name.
- **The cluster does not read the governor's state** (normal, limp, trip): it is not on the bus. The trace's state strips show it.
- **Play does not stop at a failing verdict.**
- **The gauges show one source at a time**; with several engines, choose one in the selector.
- It is a viewer, not a judge: the comparison table shows differences, and does not say whether they are acceptable. The verdicts it draws are the oracle's, not open-rig's.

## Examples

[`examples/`](examples) has traces written by open-tick and open-crank, so the page works out of the box:

| File | What it is |
|---|---|
| `flywheel.csv` | open-tick's `otk-flywheel` example with `examples/flywheel/step.csv` |
| `flywheel-heavier-load.csv` | the same, with a load of 1.2 N·m instead of 0.3 and no loss of the speed frames |
| `hoist_step.csv` | open-crank's `scenarios/hoist_step.csv`, from `open-crank-run` |
| `flywheel.verdicts.csv` | the oracle's verdicts for `flywheel.csv`: open-tick's `examples/flywheel/step.verdicts.csv` at open-tick `b75c484`, byte for byte (3 of 3 PASS) |
| `flywheel-strict.verdicts.csv` | the same run graded with F1 tightened from 200 ms to 100 ms (`fault.speed_lost=1+100ms`): the controller needs 110 ms, so F1 fails, not holding at 4.10 s |
| `hoist_step.frames.csv`, `hoist_step.verdicts.csv` | the frames and verdicts of that run: `open-crank-accept-loop scenarios/hoist_step.csv --frames … --verdicts …` at open-crank `5aa1232` (8 of 8 PASS) |
| `speed_command_corrupt.csv`, `.frames.csv`, `.verdicts.csv` | open-crank's `scenarios/speed_command_corrupt.csv` at open-crank `5aa1232`: the trace from `open-crank-run`, the frames and verdicts from `open-crank-accept-loop` (8 of 8 PASS). From 8 s to 14 s the `mc` link flips byte 3 (`fault.link.mc.corrupt=3`) of every frame from the controller: 600 TSC1 with a wrong checksum, which the engine refuses |
| `engine_dtc_red_and_amber.csv`, `.frames.csv`, `.verdicts.csv` | open-crank's `scenarios/engine_dtc_red_and_amber.csv` at open-crank `bc8ea3b`: the trace and the frames from one run of `open-crank-run --trace … --frames …`, the verdicts from `open-crank-accept-loop --verdicts …` (6 of 6 PASS). From 8 s the engine has two faults, so its DM1 carries two codes, is 10 bytes long and travels as a BAM: a TP.CM and two TP.DT, 50 ms apart, once a second. Choose a TP.DT (for example `frame=2874`) to see the DM1 reassembled: red stop and amber warning lamps on, SPN 100 FMI 1 and SPN 110 FMI 16. The last TP.CM, at 14.00 s, is the run's last step: its packets were never sent, so it is shown as incomplete |
| `open-crank.dbc` | open-crank's bus dictionary, `open-crank.dbc` at open-crank `219317c` (`v0.9.0`), byte for byte: with the `SPN` signal attributes, the controller's own DM1 (`DM1_MC`, from 0x27), J1939-81's address claims (v0.5), the two-stroke's `OC_ME_*` messages (v0.6) the power management interface `OC_EP_*` (v0.7) and the crane's levers, valves and sensors `OC_CRANE_*` (v0.9), none of which the example frame logs, older, carry |
| `hoist_step.layout.json` | open-crank's `viewer.json` at the same commit, byte for byte, with its `cluster` block |
| `movements_light.csv` | open-crank's `scenarios/crane/movements_light.csv` (v0.9, machine `crane`) at open-crank `219317c` (`v0.9.0`), from `open-crank-run --machine crane --trace …`: each of the crane's four movements in turn, with a light hook |
| `movements_light.layout.json` | open-crank's `viewer-crane.json` at open-crank `219317c`, byte for byte, with its `kinematics` block |

The trace (`open-crank-run`) and the frames (`open-crank-accept-loop`) come from two runners on the same in-memory loop and scenario. They are the same run: the requested speed of every TSC1 in the frame log equals the trace's `mc_request_rpm` at the same `t_s` (2351 of 2351 in `hoist_step`, 1649 of 1649 intact TSC1 in `speed_command_corrupt`). `hoist_step.csv` is byte-identical to the one at that commit. `engine_dtc_red_and_amber` needs no such check: since open-crank `bc8ea3b` (#41), `open-crank-run --frames` writes the trace and the frames in the same run (`source=open-crank-run` in the frame log's header).

## Tests

```bash
google-chrome --headless=new --no-sandbox --virtual-time-budget=3000 --dump-dom tests/index.html | grep -E "PASS|FAIL"
python3 -m http.server 8000 &      # tests/examples.html fetches the examples
google-chrome --headless=new --no-sandbox --virtual-time-budget=10000 --dump-dom http://localhost:8000/tests/examples.html | grep -E "PASS|FAIL"
```

`src/trace.js`, `src/framelog.js`, `src/dbc.js`, `src/j1939.js`, `src/cluster.js` and `src/kinematics.js` have no DOM, and are what the tests cover: the trace, verdict and frame log readers, the DBC reader and decoder (Intel and Motorola, signed, 32 bits, signal attributes), the J1939 layer (identifiers, PGN matching, BAM reassembly and its failures, DM1, the TSC1 checksum and counter, checked against open-crank's own frames), and the cluster (gauges by SPN and source, "not available", stale values and lamps, DM1 rows per source from single frames and BAM, the next DM1 change), and the kinematic chain (its block's checks, a pose computed by hand, units, markers, missing columns, the views' scale). `tests/examples.html` checks the cluster against the examples: every gauge of `hoist_step` against a slow, independent decode of the frame log at hundreds of play head positions, and the engine's lamps and codes at frame 2874 of `engine_dtc_red_and_amber`, and the kinematic view against `movements_light`: at every row, the chain's end drawn in both views is within a pixel of the trace's own radius and height. CI runs both, checks that `src/` names no machine or application, and loads the page seven times to check that it draws: the hoist step with its layout, where the cluster says "no bus"; the flywheel with a verdict file in which one criterion fails; a corrupted TSC1 chosen on the bus and decoded with open-crank's DBC; a DM1 reassembled from a BAM, with its two trouble codes, and the cluster's lamps and gauges at that frame; a frame log on its own; the crane's side and top views at 26 s; and a layout whose chain names columns the trace lacks, which draws no chain.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
