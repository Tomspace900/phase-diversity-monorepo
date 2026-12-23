# phase-diversity-app

**Web interface for the [phase diversity algorithm by Eric Gendron](https://github.com/ricogendron/phase-diversity)**:
phase retrieval from a series of defocused focal-plane images (FITS or NPY),
interactive configuration of the optical setup, and visualisation of the
retrieved wavefront.

The app runs **on your own machine**: a small local server started by one
command, used from your web browser. Your images never leave your computer.

## Install

Requires Python 3.11 or later (Linux or macOS). In the Python environment of
your choice (venv, conda, mamba...):

```bash
pip install phase-diversity-app
```

or, to keep it isolated from your other Python environments:

```bash
pipx install phase-diversity-app
```

This also installs the algorithm itself, the
[`phase-diversity`](https://github.com/ricogendron/phase-diversity) package.

## Use

```bash
phase-diversity-app
```

The browser opens on http://127.0.0.1:8765. Press `Ctrl+C` in the terminal to
stop the app.

1. **Sessions**: open a previous session, or start a new one, with the name of your choice or the one
   of its first file
2. **Upload** your defocused images (FITS or NPY), 2 or more, of the same size. They are fixed from
   the first run on: use a new session for other images, or delete every run
3. **Configure**: the optical setup (defocus, wavelength, pupil...), with a preview of the pupil made by the
   algorithm. Lengths are typed in nm, µm, mm or all in metres, as you prefer. A setup can be kept
   as a favorite
4. **Search**: run the phase retrieval, follow the algorithm's logs live, and read the results:
   phase map, modal coefficients, model vs data; compare the runs, mark them good or bad, and see
   in the Tree which run each one started from. Deleting a run also deletes the runs started from it;
   the others keep their number

Sessions are kept by your browser, for this address (same browser, same port).

### Reading the results

- **Orientation**: every image and map (uploaded images, observed/model/residual
  PSFs, phase, illumination, pupil) is displayed exactly like the figures of
  `diversity.py`, i.e. `imshow(A.T, origin='lower')`: the core's axis 0 (x, *Centre x*,
  tip, optical axis x) runs left → right and axis 1 (y, *Centre y*, tilt) bottom → top.
- **Modal coefficients**: the table shows, for each fitted mode, the RMS of its phase
  over the pupil in **nm rms** (weighted by the pupil illumination, the definition of the
  total RMS values; sign = sign of the coefficient), next to the raw basis coefficient.
- **The opened run is the start of the next one**: its coefficients and fitted values are
  re-injected ("Start from the initial setup" starts again from zero phase). It is
  refused (with an explanation) when the modal basis changed since that run (basis type, Jmax,
  pupil, wavelength, f-ratio, pixel size or computation size), and for runs computed
  before reproducible bases existed: start again from the initial setup.

Options (`phase-diversity-app --help`):

| Option | Default | |
|---|---|---|
| `--port` | 8765 | port of the local server |
| `--no-browser` | | do not open the browser |
| `--max-jobs` | 2 | computations run at the same time (the others wait) |
| `--max-memory-gb` | 4 | a computation estimated above this is refused (crop with N, or use the zernike basis) |
| `--no-update-check` | | do not ask PyPI whether a newer version exists |
| `--host` | 127.0.0.1 | listen on another interface: **exposes the app and your images to the network** |

## Update

The app tells you when a newer version is available, in the terminal and in the
browser, with the command that matches your installation:

```bash
pip install -U phase-diversity-app      # installed with pip
pipx upgrade phase-diversity-app        # installed with pipx
```

The update check is one request to pypi.org at start-up, and one each time you press
"Check for updates" on the About page; nothing about you or
your images is sent. `--no-update-check` disables it.

## Versions

Each version of the app is tested with one version of the algorithm, which pip
installs automatically: updating the app also updates the algorithm. To use your
own copy of the algorithm, install it after the app (`pip install -e <clone>`),
and again after each update of the app.

Both versions are shown on the About page and in the terminal: please include
them when reporting a problem. A modified copy has the same version number as
the released package: the terminal says when a local copy is used, and shows its
folder.

---

## Development

Requires Python 3.11+ and Node.js 22 (20.19+).

```bash
git clone https://github.com/Tomspace900/phase-diversity-monorepo.git
cd phase-diversity-monorepo
./scripts/setup.sh    # .venv with the app in editable mode + the core, npm ci, frontend build
./scripts/dev.sh      # FastAPI :8000 + Vite :5173 with hot reload → http://localhost:5173
```

To work against a local clone of the algorithm (e.g. an unreleased change):
`PHASE_DIVERSITY_CORE=../phase-diversity ./scripts/setup.sh` installs it in
editable mode.

### Layout

```
backend/phase_diversity_app/   Python package (published as phase-diversity-app)
  cli.py          the `phase-diversity-app` command (port, browser, options)
  main.py         FastAPI: REST API, /ws/logs, serves the built frontend
  compute.py      preview / phase search on top of the core's Opticsetup
  jobs.py         one worker process per computation, cancellation, live logs
  core_loader.py  imports the core (phase_diversity) with matplotlib's Agg backend
  updates.py      latest release on PyPI
  static/         built frontend (git-ignored, produced by `npm run build`)
backend/tests/    standalone test scripts (python backend/tests/<file>.py)
frontend/         React + TypeScript + Vite + Tailwind + Plotly
scripts/          setup, dev servers, synthetic data generator, API smoke test
docs/audit-2026-12/  audit reports
```

The interface reads internals of the core's `Opticsetup` (`compute.py`): a new
core release can break it. Hence the exact version of `phase-diversity` in
`pyproject.toml`, changed only after testing a new core release.

### Tests

```bash
.venv/bin/phase-diversity-app --no-browser &
python scripts/gen_synthetic_data.py --out /tmp/pd-data
python scripts/api_smoke_test.py --data /tmp/pd-data --quick
cd frontend && npm test                         # vitest: display orientation guard
python backend/tests/test_orientation.py        # core figures vs UI convention (+ fixture)
python backend/tests/test_core_integration.py   # reproducible bases, confirmations
python backend/tests/test_fit_criterion.py      # chi2 identical to lmfit's
python backend/tests/test_zernike_modes.py
python backend/tests/test_updates.py            # update check
```

CI (`.github/workflows/ci.yml`) builds the wheel, installs it on Linux and
macOS (Python 3.11 and 3.13) and runs this test against it.

### Release

1. Bump `__version__` in `backend/phase_diversity_app/__init__.py` (and, if
   needed, the `phase-diversity` bounds in `pyproject.toml`), commit.
2. `git tag v0.1.1 && git push origin v0.1.1`: `.github/workflows/release.yml`
   builds the frontend and the wheel and publishes them on PyPI (trusted
   publishing).

### Environment variables (set by the command's options)

- `PD_MAX_JOBS`, `PD_MAX_MEMORY_GB`, `PD_NO_UPDATE_CHECK`, `PD_LOG_LEVEL`
- `PD_ALLOWED_HOSTS`: host names the server answers to (default: localhost only)
- `PD_MP_START_METHOD`: `forkserver` (default) or `spawn`

## Credits

- **Phase diversity algorithm:** [Eric Gendron](https://github.com/ricogendron/phase-diversity)
- **Web application:** Thomas Gendron

MIT License.
