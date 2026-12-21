# phase-diversity-app

**Web interface for the [phase diversity algorithm by Eric Gendron](https://github.com/ricogendron/phase-diversity)**:
phase retrieval from a series of defocused focal-plane images (FITS or NPY),
interactive configuration of the optical setup, and visualisation of the
retrieved wavefront.

The app runs **on your own machine**: a small local server started by one
command, used from your web browser. Your images never leave your computer.

## Install

Requires Python 3.10 or later (Linux or macOS). In the Python environment of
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

1. **Upload** your defocused images (FITS or NPY)
2. **Setup**: the optical configuration (pupil, wavelength, defocus...), with a
   preview of the pupil
3. **Search**: run the phase retrieval, follow the algorithm's logs live
4. **Results**: phase maps, modal coefficients, model vs data; export as JSON/CSV

Sessions are kept by your browser, for this address (same browser, same port).

### Reading the results

- **Orientation**: every image and map (uploaded images, observed/model/residual
  PSFs, phase, illumination, pupil) is displayed exactly like the figures of
  `diversity.py`, i.e. `imshow(A.T, origin='lower')`: the core's axis 0 (x, *Center X*,
  tip, optical axis x) runs left → right and axis 1 (y, *Center Y*, tilt) bottom → top.
- **Modal coefficients**: the table shows, for each fitted mode, the RMS of its phase
  over the pupil in **nm rms** (weighted by the pupil illumination, the definition of the
  total RMS values; sign = sign of the coefficient), next to the raw basis coefficient.
  CSV/JSON exports contain both, plus the unweighted RMS (`nm_rms_raw`).
- **Continue from run** re-injects the previous run's coefficients. It is refused
  (with an explanation) when the modal basis changed since that run (basis type, Jmax,
  pupil, wavelength, f-ratio, pixel size or computation size), and for runs computed
  before reproducible bases existed: reset to the initial setup and start a new run.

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

The app tells you when a newer version is available. Then:

```bash
pip install -U phase-diversity-app      # or: pipx upgrade phase-diversity-app
```

The update check is one request to pypi.org at start-up; nothing about you or
your images is sent. `--no-update-check` disables it.

## Versions

Each version of the app is tested with a range of versions of the algorithm
(`phase-diversity>=0.1,<0.2` today), which pip installs automatically. Both
versions are shown at the bottom of the About page: please include them when
reporting a problem.

---

## Development

Requires Python 3.10+ and Node.js 22 (20.19+).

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
  core_prompts.py turns the core's input() confirmations into a 409 / "Run anyway"
  core_shims.py   temporary: reproducible eigen / eigenfull bases (see below)
  updates.py      latest release on PyPI
  static/         built frontend (git-ignored, produced by `npm run build`)
backend/tests/    standalone test scripts (python backend/tests/<file>.py)
frontend/         React + TypeScript + Vite + Tailwind + Plotly
docs/audit-2026-12/  audit reports; tools/ = synthetic data generator + API smoke test
```

`core_loader.py` also applies `core_shims.py`, a temporary workaround that makes
the `eigen` / `eigenfull` modal bases reproducible (fixed ARPACK start vector,
canonical signs and degenerate pairs) without editing the core. Remove it once a
core release includes a reproducible eigen basis.

The interface reads internals of the core's `Opticsetup` (`compute.py`): a new
core release can break it. Hence the upper bound on `phase-diversity` in
`pyproject.toml`, raised only after testing a new core release.

### Tests

```bash
.venv/bin/phase-diversity-app --no-browser &
python docs/audit-2026-12/tools/gen_synthetic_data.py --out /tmp/pd-data
python docs/audit-2026-12/tools/api_smoke_test.py --data /tmp/pd-data --quick
cd frontend && npm test                         # vitest: display orientation guard
python backend/tests/test_orientation.py        # core figures vs UI convention (+ fixture)
python backend/tests/test_core_shims.py         # reproducible eigen basis
python backend/tests/test_fit_criterion.py      # chi2 identical to lmfit's
python backend/tests/test_zernike_modes.py
```

CI (`.github/workflows/ci.yml`) builds the wheel, installs it on Linux and
macOS (Python 3.10 and 3.13) and runs this test against it.

### Release

1. Bump `__version__` in `backend/phase_diversity_app/__init__.py` (and, if
   needed, the `phase-diversity` bounds in `pyproject.toml`), commit.
2. `git tag v0.1.1 && git push origin v0.1.1`: `.github/workflows/release.yml`
   builds the frontend and the wheel and publishes them on PyPI (trusted
   publishing).

### Environment variables (set by the command's options)

- `PD_MAX_JOBS`, `PD_MAX_MEMORY_GB`, `PD_NO_UPDATE_CHECK`, `PD_LOG_LEVEL`
- `PD_ALLOWED_HOSTS`: host names the server answers to (default: localhost only)
- `PD_CORS_ORIGINS`: origins allowed to call the API from another address (a
  separate dev frontend using `VITE_API_URL`); none by default
- `PD_MP_START_METHOD`: `forkserver` (default) or `spawn`

## Credits

- **Phase diversity algorithm:** [Eric Gendron](https://github.com/ricogendron/phase-diversity)
- **Web application:** Thomas Gendron

MIT License.
