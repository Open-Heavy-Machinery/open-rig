# Contributing to open-rig

Pull requests are welcome, from people and from AI agents. A well-argued issue is worth as much: a trace that draws wrong, a frame decoded wrong, with the files attached. The organisation's issue templates ask for what helps.

## Set up

Nothing to install or build: open-rig is a static page, plain JavaScript and CSS with no dependencies. You need Python 3 for a local server and Google Chrome or Chromium for the tests.

```sh
git clone https://github.com/Open-Heavy-Machinery/open-rig.git && cd open-rig
python3 -m http.server 8000      # then open http://localhost:8000
```

## Checks before a pull request

CI runs every one of these on each push ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). How to run the first two is in [docs/guide.md, "Tests"](docs/guide.md#tests).

| # | What | Run it locally | CI job |
|---|---|---|---|
| 1 | The readers, the DBC and J1939 layer, the cluster and the kinematic chain | `tests/index.html` in headless Chrome; it prints `PASS` | `tests` |
| 2 | The cluster and the kinematic view against the examples | `tests/examples.html`, served by `python3 -m http.server` | `tests` |
| 3 | `src/` names no machine and no application | the job's `grep` over `src/` | `generic` |
| 4 | The examples copied from open-crank are byte for byte the files at the commit `docs/guide.md` names | the job's `curl` and `cmp` | `examples` |
| 5 | The page loads each example and draws it | open each one in the page; CI checks seven by their DOM | `page` |

If you change what the page shows, open it with the examples and use it for a minute: the tests check the readers, not how it looks.

## Rules of this repository

1. **open-rig knows formats, not machines.** It reads open-tick's trace, verdict and frame-log formats, a layout and a DBC. Nothing in `src/` names a machine or an application; what a column or a frame means comes from the layout and the DBC the application provides.
2. **A viewer, not a judge.** It draws the oracle's verdicts; it never grades a run itself.
3. **Nothing leaves the user's computer.** No request to another site, no upload, no tracking; every file is read in the browser.
4. **No build step and no dependencies.** The page runs from a clone, as it is served from GitHub Pages.
5. **Readers without the DOM are tested.** Logic that can live outside the DOM does (`src/trace.js`, `src/framelog.js`, `src/dbc.js`, `src/j1939.js`, `src/cluster.js`, `src/kinematics.js`), and gets tests.
6. **An example says where it comes from:** the repository, the commit and the command that wrote it, in [docs/guide.md, "Examples"](docs/guide.md#examples). A copy of an open-crank file is updated together with the commit CI checks it against.
7. **Nothing stronger than the code.** What does not exist yet is marked *(planned)*. Figures in a document or a pull request are copied from the output that holds them.

## Pull requests

- **Description**, in English, with the organisation's template: what changes, the checks above with their results, and the public pages it makes stale (the wiki, the website, the profile).
- **Commits** in English, in the repository's style. If an AI agent helped, say so with an `Assisted by:` trailer naming it.
- **Ready for review** only once CI is green on the last commit.
