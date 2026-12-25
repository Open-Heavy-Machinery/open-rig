# open-rig's documents

The [README](../README.md) says what open-rig is and how to try it. This page lists everything else.

## Using open-rig

[guide.md](guide.md) holds the whole guide:
- every control;
- what it reads: traces, [verdicts](guide.md#verdicts), [the bus](guide.md#the-bus), [the cluster](guide.md#the-cluster), [the kinematic view](guide.md#the-kinematic-view) and [layouts](guide.md#layouts);
- what it does not do;
- where each example comes from;
- how to run the tests.

## For developers

What changed, what is next and why, for whoever works on open-rig. None of it is needed to use it.

Before a pull request: [CONTRIBUTING.md](../CONTRIBUTING.md), how to set up, the checks CI runs and how to run them locally, and the rules of this repository.

| Document | What it holds |
|---|---|
| [ROADMAP.md](../ROADMAP.md) | the milestones, done and planned, with their exit criteria |
| [guide.md, "Tests"](guide.md#tests) | the tests, what they cover and what CI checks |

open-rig has no CHANGELOG or ARCHITECTURE file yet: its milestones are in the ROADMAP, and the code is in `src/`: seven scripts and a stylesheet. The findings (what broke, what was learnt, and the trap each one left) are in the family's [wiki](https://open-heavy-machinery.github.io/open-wiki/findings/).

### Where it stands

The README's former status paragraph, as it was at v0.5:

**Status: tested, in [OHM 1.0](https://github.com/Open-Heavy-Machinery/.github/blob/main/releases/ohm-1.0.md) *(planned)*. v0.2 draws the acceptance oracle's verdicts over the trace; v0.3 shows the bus: a frame log next to the trace, decoded with a DBC (J1939 included); v0.4 adds the cluster strip, what the cab's instrument cluster shows, read from the bus, and a play head to replay the run; v0.5 adds the kinematic view, which draws the machine from its trace as a chain of joints described by the application's layout.** It is still a static page. Everything marked *(planned)* does not exist yet; the milestones are in [ROADMAP.md](../ROADMAP.md).
