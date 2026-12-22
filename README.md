# open-rig

A viewer for [open-tick](https://github.com/Open-Heavy-Machinery/open-tick) traces: open one or two CSV files, plot them on a shared time axis and compare them, see where each acceptance criterion passed or failed, see the CAN frames of the run, decoded, and see the machine move as a chain of joints. It runs in the browser. No file is uploaded and nothing is installed: one HTML page, plain JavaScript, no external scripts or fonts. It is part of [Open Heavy Machinery](https://open-heavy-machinery.github.io).

![open-rig with open-crank's example of two engine faults: the files loaded, the cluster with the red stop and amber warning lamps and two trouble codes, six criteria passed, and the bus with the frame that completes a DM1 chosen](docs/images/dm1-in-open-rig.png)

*open-crank's example "two engine faults", at frame 2874. The cluster is read from the bus alone: the engine's red stop and amber warning lamps, and its two trouble codes. The oracle passed all six criteria. On the bus, the chosen frame is the last packet of a DM1 sent over BAM, which open-rig reassembles.*

## Try it

Open **[open-rig on GitHub Pages](https://open-heavy-machinery.github.io/open-rig/)** and press an example; *hoist step, with its bus and cluster* shows the most. Or run it from a clone:

```sh
git clone https://github.com/Open-Heavy-Machinery/open-rig.git && cd open-rig
python3 -m http.server 8000      # then open http://localhost:8000
```

Then choose or drop your own trace, verdicts, frame log, layout and DBC. The wiki's demo [A run, replayed in open-rig](https://open-heavy-machinery.github.io/open-wiki/demos/#1-a-run-replayed-in-open-rig) says what to expect. Every control is in [docs/guide.md](docs/guide.md#use-it).

## How it fits

```mermaid
flowchart LR
    fw["<b>Your firmware</b><br/>you write this"]
    bus(["<b>CAN bus</b>, J1939<br/>virtual or real wires"])
    subgraph sim ["The simulated machine, on the PC"]
        engine["Diesel engine + hydraulics<br/><i>open-crank</i>"]
        crane["Crane physics in MuJoCo<br/><i>open-crane</i>"]
        clock["Clock, scenarios, faults<br/><i>open-tick</i>"]
    end
    cab["Cab in the browser<br/><i>open-crane</i>"]
    oracle["Oracle: PASS or FAIL<br/><i>open-tick</i>"]
    rig["Replay in the browser<br/><i>open-rig</i>"]
    fw <-- "run at 1500 rpm / running at 1500 rpm" --> bus
    bus <--> engine
    engine <-. "lockstep, every 10 ms" .-> crane
    clock -.- engine
    cab <--> bus
    bus -. listens .-> oracle
    oracle -- files --> rig
    classDef yours fill:#f0883e33,stroke:#f0883e,stroke-width:3px
    classDef here stroke:#8b949e,stroke-width:4px
    class fw yours
    class rig here
    style sim fill:#4493f811,stroke:#4493f8,stroke-dasharray:6 6
```

*Your firmware (orange) against the simulated machine (blue). The box with the thick grey border is this repository.*

open-rig knows formats, not machines, so it draws any machine its siblings simulate:

- **[open-tick](https://github.com/Open-Heavy-Machinery/open-tick)** defines the three files it reads: the [trace](https://github.com/Open-Heavy-Machinery/open-tick/blob/v0.6.0/docs/trace-format.md), the oracle's [verdicts](https://github.com/Open-Heavy-Machinery/open-tick/blob/v0.6.0/docs/verdict-format.md) and the [frame log](https://github.com/Open-Heavy-Machinery/open-tick/blob/v0.6.0/docs/frame-log-format.md). Every application built on open-tick writes them, so open-rig can show what the oracle decided and why. It draws the verdicts and does not grade anything itself.
- **[open-crank](https://github.com/Open-Heavy-Machinery/open-crank)** owns what its files mean. It provides:
  - a layout (`viewer.json`): its panels and its cluster's gauges by SPN;
  - a crane layout (`viewer-crane.json`): the crane as a chain of joints;
  - its DBC (`open-crank.dbc`), from which open-rig learns J1939.

  The examples here are copies of those files, and CI checks them byte for byte against the open-crank commit they name. CI also checks that `src/` names no machine and no application.

## Documents

| To… | Read |
|---|---|
| use every control, and know how it reads traces, verdicts, the bus, the cluster, the kinematic view and layouts | [docs/guide.md](docs/guide.md) |
| know what it does not do | [docs/guide.md](docs/guide.md#what-it-does-not-do) |
| know where the examples come from | [docs/guide.md](docs/guide.md#examples) |
| run the tests, follow the milestones | [docs/README.md](docs/README.md#for-developers) |

**Status:** the latest version is the tag [v0.5](https://github.com/Open-Heavy-Machinery/open-rig/tree/v0.5), the kinematic view; GitHub Pages serves `main`. In [OHM 1.0](https://github.com/Open-Heavy-Machinery/.github/blob/main/releases/ohm-1.0.md) *(planned)* the viewer is *tested*: CI opens a real run's files in it. Anything marked *(planned)* does not exist yet. Apache-2.0 ([LICENSE](LICENSE)).
