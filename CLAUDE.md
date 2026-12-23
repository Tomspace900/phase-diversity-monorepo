# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 🔬 Project Philosophy

**This is a RESEARCH TOOL, not a production application.**

**Target Users:** Astronomers and astrophysicists who are Python experts and domain specialists.

**Purpose:** Experimental/iterative research environment where scientists can:

- Test and iterate on phase diversity algorithms
- Visualize results in real-time through a web interface
- Modify and experiment with the core algorithm as needed

**Design Principles:**

- ✅ **Simplicity over security** - No .env files, no accounts, no production complexity
- ✅ **Flexibility over robustness** - Scientists need to experiment freely
- ✅ **Transparency over polish** - Show all logs, expose all internals
- ❌ **NOT for public deployment** - Runs locally or on trusted research networks
- ❌ **NO security hardening** - Users are trusted experts with their own data

**Tensions to know about (December 2026):** the revival added a few guards that go against
these principles: a per-computation memory cap (`PD_MAX_MEMORY_GB`), Pydantic bounds on optical
parameters, NaN/geometry checks on uploads, and the confirmation (409) of suspicious configurations. They
also protect the user's own machine; they may be relaxed if they get in the way.

**Distribution (decided December 2026):** a pip package that each user runs on their own machine.
There is no hosted backend. The Vercel project (root `frontend/`, `vercel.json`) only hosts the
interface as a showcase, without a backend (`VITE_NO_BACKEND`); never make the app depend on it.

## People and decisions

- **Eric Gendron** (astronomer, Observatoire de Paris) wrote the core algorithm and owns
  `ricogendron/phase-diversity`. He is the authority on every scientific choice: units,
  display orientation, defaults (number of modes, basis), what a metric means.
- **Thomas Gendron** builds this web interface; he is a developer, not an astronomer.
  Explain optics without jargon, and phrase any scientific question so he can relay it to Eric.
- Never change a scientific convention (units, orientation, defaults, RMS definitions) on your
  own: propose it and ask. Decisions already taken are recorded in
  `docs/audit-2026-12/00-synthese.md` ("Réponses d'Eric Gendron").

## Git workflow

- **`develop` is the integration branch**; start work branches from `develop` and
  open pull requests to it. `develop` is merged into `main` with a merge commit (not squash).
- **Release**: bump `__version__`, merge into `main`, push a `v*` tag (publishes to PyPI).
- Commit messages: `[FEAT]`, `[FIX]`, `[UPDATE]`, `[REFACTOR]`, `[DOCS]` + short imperative summary.
- The core is not in this repo: it is the `phase-diversity` pip package (repository
  `ricogendron/phase-diversity`). Core changes are pull requests there; to try an unreleased
  core here: `PHASE_DIVERSITY_CORE=<path to a clone> ./scripts/setup.sh` (editable install).

## Overview

This is a **scientific research tool** for phase diversity analysis in optical systems.

### Architecture

- **Backend**: Stateless FastAPI (Python 3.11+) - pure compute gateway
- **Frontend**: React with TypeScript - manages ALL state in IndexedDB
- **Core Algorithm**: Pure Python package `phase-diversity` (`from phase_diversity import diversity`),
  a dependency in `pyproject.toml`
- **Distribution**: the app itself is the pip package `phase-diversity-app`; its command starts a
  local server (127.0.0.1:8765) that serves the built frontend and opens the browser

**⚠️ CRITICAL: The core algorithm is the RESEARCH SUBJECT - scientists will modify it!**

The application performs phase retrieval from defocused focal plane images using Levenberg-Marquardt optimization to recover wavefront aberrations.

### Key Architecture Decisions

**Backend is STATELESS:**

- No session storage, no database, no file system writes
- Acts as pure compute gateway to Python core algorithm
- All endpoints return complete responses - no state maintained between calls
- Each computation runs in its own worker process (`backend/phase_diversity_app/jobs.py`, at most
  `PD_MAX_JOBS`, default 2, in parallel) so the server never freezes; the only
  in-memory state is the list of running jobs (for cancel / live logs)
- WebSocket only for live logging broadcast (core prints streamed in real time)

**Frontend is STATE MANAGER:**

- ALL state stored in browser IndexedDB
- Sessions, images, configurations, analysis runs - everything client-side
- Nothing is shared between users or browsers; clearing the browser loses the sessions
  (there is no export)
- Only `current_session_id` stored in localStorage for quick access
- SessionContext provides React Context API for state management

## Project Structure

### Monorepo Architecture

```
phase-diversity/
├── pyproject.toml              # Package phase-diversity-app (backend + built frontend)
├── backend/
│   ├── phase_diversity_app/    # FastAPI backend (Python 3.11+)
│   │   ├── cli.py             # `phase-diversity-app` command (port, browser, options)
│   │   ├── main.py            # Stateless REST API + WebSocket, serves static/
│   │   ├── compute.py         # Opticsetup construction, results packaging, guards
│   │   ├── jobs.py            # One worker process per computation, cancel, live logs
│   │   ├── core_loader.py     # Imports the core package UNMODIFIED (Agg backend)
│   │   ├── updates.py         # Latest release on PyPI (update notice)
│   │   └── static/            # Built frontend (git-ignored, `npm run build`)
│   └── tests/                 # Standalone test scripts (orientation, core integration, Zernike thumbnails, fit criterion)
│
├── frontend/                   # React + TypeScript Frontend
│   ├── src/
│   │   ├── main.tsx           # Entry point
│   │   ├── App.tsx            # Providers, notices, header, routes
│   │   ├── api.ts             # Typed API client (stateless calls)
│   │   ├── types/
│   │   │   └── session.ts     # Complete type definitions
│   │   ├── contexts/
│   │   │   ├── SessionContext.tsx  # State management + IndexedDB, runAnalysis
│   │   │   ├── SetupContext.tsx    # Texts being typed in Configure (memory only), units of the lengths
│   │   │   ├── UploadContext.tsx   # Files being read, problems of Upload (memory only)
│   │   │   ├── SearchContext.tsx   # Opened run, form, running or failed run (memory only)
│   │   │   └── LogsContext.tsx     # Websocket of the core output, one capture per consumer; log kept open
│   │   ├── lib/
│   │   │   ├── indexedDB.ts   # Browser storage: schema, one record per run and image
│   │   │   ├── sessionStore.ts  # Open sessions in memory, queued writes of what changed
│   │   │   ├── sessionLock.ts   # One tab at a time per session
│   │   │   ├── storedArrays.ts  # Nested lists <-> typed arrays (storage only)
│   │   │   ├── sessionSummary.ts  # What a card of Sessions shows, thumbnails included
│   │   │   ├── plotUtils.ts   # Plotly helpers: diversity.py display convention (+ vitest guard)
│   │   │   ├── raster.ts      # Same convention for the small canvas maps (+ vitest guard)
│   │   │   ├── dataset.ts, readImageFiles.ts  # Upload: files, statistics, defocus of the kept images
│   │   │   ├── setupFields.ts # Table of the fields of Configure: label, units, bounds
│   │   │   ├── favorites.ts   # Favorite in use, favorite made for another number of images
│   │   │   ├── runMetrics.ts  # χ² and its wording, mode / Zernike names
│   │   │   ├── runStart.ts    # Start of a run: seed from a run, what the setup changed since
│   │   │   ├── runUtils.ts    # Run nodes: number, parent, mark, lineage, deletion
│   │   │   ├── runTree.ts     # Places of the runs in the Tree view
│   │   │   └── newRun.ts, pythonCall.ts, failure.ts…  # Pure logic of the Search page, tested
│   │   ├── hooks/             # usePanelSizes (remembered widths), useVersionInfo
│   │   ├── pages/             # Sessions, Upload, Setup (Configure), Search, About
│   │   └── components/        # kit/ = design system, maps/ = canvas maps, one folder per page
│   ├── package.json           # React 18.3, TS 5.7, Vite 8, Plotly 4
│   ├── tsconfig.json
│   └── vite.config.ts
│
├── scripts/                   # Development automation
│   ├── setup.sh              # .venv (app editable + core), npm ci, frontend build
│   ├── dev.sh                # Start both servers
│   ├── gen_synthetic_data.py # Test images with known aberrations
│   ├── api_smoke_test.py     # API checks against a running backend
│   ├── generate_about_images.py  # Images of the About page
│   └── generate_zernike_modes.py  # Zernike thumbnails for the modal coefficients chart
│
├── .github/workflows/         # ci.yml (build the wheel, install it, smoke test), release.yml (PyPI)
└── docs/
    ├── design-system/         # Visual reference of the interface: foundations, components, light and dark
    └── audit-2026-12/         # December 2026 revival audit, plan and decisions (00-synthese.md)
```

## Technology Stack

**Backend:** Python 3.11+, FastAPI, NumPy/SciPy, Pydantic, astropy (see `pyproject.toml`)

**Frontend:** React 18.3, TypeScript 5.7, Vite 8, TailwindCSS 4, Plotly.js (see `frontend/package.json`)

## Quick Start

Users: `pip install phase-diversity-app`, then `phase-diversity-app` (see README.md).

Contributors:

1. `./scripts/setup.sh` - `.venv` with the app in editable mode + the core (PyPI, or
   `PHASE_DIVERSITY_CORE=<clone>`), `npm ci`, frontend build
2. `./scripts/dev.sh` - Starts both servers: backend http://localhost:8000, frontend http://localhost:5173
   (the frontend calls the API same-origin through the Vite proxy; `BACKEND_URL` to change its target)

**Environment variables:** `PD_MAX_MEMORY_GB` (memory cap per computation, default 4),
`PD_MAX_JOBS` (parallel computations, default 2), `BACKEND_URL` (Vite proxy target),
`DEV_HOST` (Vite listen address,
default `localhost`). The command's options set the `PD_*` ones.

**Tests:**

```bash
cd frontend && npm test              # vitest (orientation guard, run tree, storage)
cd frontend && npm run check         # type-check + lint (0 warnings) + prettier
MPLBACKEND=Agg python backend/tests/test_orientation.py      # from the repo root, in .venv
MPLBACKEND=Agg python backend/tests/test_core_integration.py  # bases, confirmations
MPLBACKEND=Agg python backend/tests/test_zernike_modes.py
MPLBACKEND=Agg python backend/tests/test_fit_criterion.py   # χ² returned == lmfit's
python backend/tests/test_updates.py   # update check, without network
python backend/tests/test_parse_images.py  # reading files, at least 2 images to compute
python scripts/api_smoke_test.py --data <dir>  # images from gen_synthetic_data.py, against a running backend
```

## Core Algorithm (pip package `phase-diversity`)

The core algorithm is Eric Gendron's repository https://github.com/ricogendron/phase-diversity,
installed as the `phase-diversity` package (imported as `phase_diversity`). `pyproject.toml`
pins its **exact version**: the interface reads `Opticsetup` internals, and the core's author does
not know what can break the interface. A new core release reaches users only through a new release
of the app, after testing them together. Do not loosen the pin to a range.

The core is imported **unmodified**: edits to its functions take effect in the web app.

- **`core_loader.py`** selects the non-interactive `Agg` matplotlib backend before the core
  imports pyplot, and imports `phase_diversity`. Every backend module, worker process and tool
  imports the core through it: `from phase_diversity_app.core_loader import div`.
- **Confirmations**: `Opticsetup` is built with `interactive=False, assume_yes=force`. Its
  `ConfirmationRequired` becomes a 409 `confirmation_required` and the UI offers "Run anyway"
  (`force: true`); the confirmed messages are read from `opticsetup.warnings`.
- **Starting a run from another one** ("Continue", `lib/runStart.ts`) re-injects coefficients, which needs the same modal basis:
  `compute.basis_fingerprint` identifies it (409 `basis_mismatch` otherwise). **Bump
  `BASIS_VERSION`** in `compute.py` if a core release (or a local edit) changes the basis built
  for a given configuration, mode signs included.
  A continued run can fit more modes (`nb_modes` larger than `initial_phase`): its coefficients
  are kept, the added modes start at zero. Fewer modes is refused (400).
- On a circular pupil many eigen modes come in degenerate pairs (e.g. 20-21): fitting a number of
  modes that splits a pair makes the result depend on the core's convention inside the pair. The
  UI warns before the run and the API after it (Eric Gendron's decision), it is never blocked:
  `compute.pair_splitting_mode_counts`, `config_info.pair_splitting_modes`.
- A fit on aberrant input may never converge: no timeout (Eric Gendron's decision), the user
  cancels it.

**Update the core:** change the pinned version in `pyproject.toml`, `pip install -e .` in `.venv`, run
every test and the API smoke test, then release the app. For an unreleased version:
`PHASE_DIVERSITY_CORE=<clone> ./scripts/setup.sh`. Restart the backend.

## Backend Architecture

### API Endpoints ([backend/phase_diversity_app/main.py](backend/phase_diversity_app/main.py))

**All endpoints are STATELESS - they receive all data, compute, and return results:**

```
POST /api/parse-images        # Parse FITS / .npy → JSON arrays
POST /api/preview-config      # Preview pupil WITHOUT search_phase (worker process)
POST /api/search-phase        # Full analysis WITH search_phase (worker process)
GET  /api/version             # Versions, latest release on PyPI (?refresh=true asks PyPI again)
GET  /api/jobs                # Running computations
POST /api/jobs/{job_id}/cancel  # Cancel a computation (kills its worker process)
WS   /ws/logs                 # Real-time logging broadcast
```

Error contract: 400 invalid input (NaN, geometry, `memory_limit` from `PD_MAX_MEMORY_GB`),
409 `confirmation_required` (core prompt, retry with `force: true`) or `basis_mismatch`
(start from a run of a different basis), 422 Pydantic bounds.

### Endpoint Details

**POST /api/parse-images**

- Accepts: FITS files (single with multiple HDUs or multiple files), NumPy `.npy` (2D or 3D cube). A single image is
  enough: the minimum of 2 images is checked by preview and search (`compute.validate_geometry`), there is no
  maximum but the memory
- Returns: Images as nested JSON arrays, metadata (source file, HDU index or null for `.npy`, header)
- Stateless: Does NOT store anything - frontend receives data and stores in IndexedDB

**POST /api/preview-config**

- Purpose: Real-time preview for configuration UI (500ms debounce)
- Receives: Images + OpticalConfig
- Creates: Opticsetup instance
- Returns: Pupil/illumination previews, validation info, warnings
- Does NOT run: search_phase (fast preview only)

**POST /api/search-phase**

- Purpose: Complete phase diversity search
- Receives: Images + OpticalConfig + SearchFlags
- Creates: Opticsetup instance
- Runs: search_phase() with all flags
- Returns: Complete results (phase maps, coefficients, `phase_nm_rms` per mode,
  `fit_criterion` (χ²), fitted
  parameters, warnings, `config_info.basis_fingerprint`)
- Stateless: Does NOT store anything - frontend receives and stores results

### Core Algorithm (`phase-diversity` package)

**⚠️ THIS IS THE RESEARCH CODE - Scientists WILL modify it!**

The modules of the `phase-diversity` package contain the phase diversity algorithm that researchers are actively working on.

**Core files:**

- `diversity.py` - Opticsetup class, search_phase()
- `zernike.py` - Zernike polynomials (Noll indexing)
- `lmfit_thiebaut.py` - Levenberg-Marquardt optimizer
- `utilib.py`, `elt_pupil_simplified.py`, `long_messages.py`

**For AI assistants:**

- Help scientists understand, debug, and improve the algorithm
- Suggest optimizations and refactorings when relevant
- Explain the math and physics when asked
- Don't assume the algorithm is "frozen" - it's meant to evolve!

**Phase Basis Options:**

- `'eigen'` - Eigenmodes (preferred, fast for <1000 pixels)
- `'eigenfull'` - Full eigenmodes
- `'zernike'` - Classical Zernike polynomials
- `'zonal'` - Direct pixel representation (experimental)

**Key Conventions:**

- Image indexing: `[x, y]` (x=horizontal, y=vertical)
- Display with matplotlib: `.T` and `origin='lower'` — **the web UI follows exactly the same
  convention** (decision of the core's author): use the `plotUtils` helpers (`toDisplay`,
  `applyFFTShift`, `createBasicSquareLayout`, `createPhaseMapLayout`) for any new 2D view, never
  reversed y axes; `npm test` and `backend/tests/test_orientation.py` guard it
- Units: SI (meters for λ, distances, pixel sizes)
- Saturation limit: ADU on the raw image, background included; entered by hand (no reliable
  FITS keyword, it depends on the camera)
- FFT: Images FFT-shifted (center at corners)
- Phase: Radians RMS internally, nm for display. Modal coefficients are shown in **nm rms per
  mode** (`results.phase_nm_rms.per_mode`, frontend `modeNmRms()`); raw coefficients are
  "basis units" (what the next run starts from). Decisions of the core's author:
  - modes ≥ 4: RMS of the mode over the pupil **weighted by the pupil illumination** (the core's
    "Weighted" RMS, `phase_nm_rms.weighted`; `raw` = `np.std` is not shown);
  - modes 1-3 (tip, tilt, defocus): **the core's own values**, Zernike-normalised
    (`self.convert * self.phase[0:3]`, its printed tip/tilt/defocus table, =
    `tiptilt_defocus_stats.*.nm_rms`), not our projection. `weighted`/`raw` keep the projection
    for every mode; label the normalisation wherever per-mode values are shown.
- Fit criterion (run comparison): the quantity `search_phase` minimises, lmfit's
  χ² = Σ w·(data − model)² over all pixels, w = `opt.weight` after the search (None → 1,
  1/variance with `estimate_snr`, 0 above `saturation_limit`); the UI shows the reduced χ² =
  χ² / nfree, nfree = count(w ≠ 0) − nfit (what lmfit prints). `results.fit_criterion`, read
  from the core (`opt.chi2`, `opt.nfree`) in **one place**, `compute.search_criterion`. χ² only
  compares with the same weighting: a run with `estimate_snr` is labelled "SNR" next to its value
  (`chi2Label`, `chi2Unit`). No change from the parent run is shown (Thomas Gendron's decision).
- Fitted modes: 10 by default (`nb_modes`), mode 1-3 = tip, tilt, defocus; in the `zernike`
  basis fitted mode k is Noll Z(k+1) (the basis starts at Z2)

## Frontend Architecture (TypeScript)

### State Management Architecture

**SessionContext** ([frontend/src/contexts/SessionContext.tsx](frontend/src/contexts/SessionContext.tsx)):

- Central state manager using React Context API
- Persists everything to IndexedDB (sessions, configs, runs, favorites), see "Browser storage"
- `sessions` holds summaries (`SessionSummary`: no images, no maps); only `currentSession` is entirely in
  memory (about 20 MB per run of 10 images of 256 × 256), read when it is opened
- Only `current_session_id` stored in localStorage for quick access
- Provides hooks: `useSession()` for all pages
- The name of a session is typed when it is created (`is_named`), and then never changes. Left empty, the
  session is `untitled` until its first file gives it its name (`nameAfterChange`)
- All state update methods are async (await pattern)
- `isUnsaved`: the browser refused to store the last changes of a session, open or not (quota). They stay in
  memory and are tried again with the next change, and after each deletion of a session or of runs
- **A session is open in one tab at a time** (`lib/sessionLock.ts`, Web Locks): each tab has its own copy of
  it, run numbers included. Another tab can neither open nor delete it. No lock over plain http from another
  machine (the browser has none there)

**Browser storage** (`lib/indexedDB.ts`):

- `sessions`: one light record (setup, preview, marks of the runs, information about the images, and
  `summary` = the card of
  the Sessions page with its two small maps: the list never reads a run or an image); `images`: one record per
  uploaded image; `runs`: one record per run, key `[session_id, id]` (deleting a session
  deletes a range of keys), ordered by timestamp. Chromium refuses a record above about 130 MB: never put
  runs or pixels back in the session record.
- `saveSession(before, after)` writes what differs **by reference** from the last state that was really
  written: never change a session, a run or an image in place. Go through `SessionStore`.
- Typed arrays exist only in the database; the app and the API get plain nested lists.
  Maps and images of the **results** (`RUN_ARRAY_KEYS`) are Float32: displayed only,
  relative error 6e-8. **Uploaded images** go back to the core at each run: Float32 only when it changes
  no value, else Float64. Everything else (coefficients, fitted values, statistics) stays as is, in
  double precision. A new large array of the results must be added to `RUN_ARRAY_KEYS`.
- **No migration** while the app has no users: after a change of the schema or of the stored data,
  increment `DB_VERSION`, everything stored is erased. No code for data or files of earlier versions, no
  optional field for "old runs".

### React Pages

**Workflow:** Sessions → Upload → Configure → Search. Configure and Search need 2 images
(`components/OpenSession.tsx`).

### Sessions and Upload pages

- The Sessions page closes the open session: the other steps are then disabled in the header.
- Adding files is the first cell of the grid of images (`UploadPage`), the whole left side takes dropped files.
  "Files" = what the user adds, "images" = what the files contain.
- Files are read one by one by the backend (`lib/readImageFiles.ts`), so that a bad file is named and does not
  hide the good ones. `UploadContext` keeps the reading above the routes: leaving Upload loses no file.
- Adding and removing files is pure logic (`lib/dataset.ts`): kept images keep their defocus, added ones repeat
  the last one, statistics have the backend's definitions.
- **The images of a session are fixed from its first run on**, and while a run is computed: all its runs have
  the same images, nothing else checks it. Upload says so and offers a new session; deleting every run frees them.

### Configure page (`pages/SetupPage.tsx`, `components/setup/`)

- **Units** (Eric and Thomas Gendron's decision): wavelength in nm, pixel size in µm, defocus in mm, or all in
  meters. A choice of display ("Units" in the header, shown when a session is open), global, kept in localStorage (`length_units`),
  read with `useSetup().units`; it
  applies to Search too (`lengthText`, `defocusText`). The setup, the favorites, the API and the Python calls
  are **always in SI**. A conversion moves the decimal point in the text (never a multiplication), so that
  switching never changes a value. Label, units and bounds of each field are in **one table**, `FIELDS` in
  `lib/setupFields.ts`.
- **Defocus** (`DefocusSection`, `lib/defocusSeries.ts`): by a step (0 on the middle image, one more image at the end of
  an even series), between the first and the last image, or one by one. The images are filled while typing; changing
  the entry changes no value.
- Widths and offsets of the spider arms are fractions of the pupil diameter ("/ D"), as the core reads them.
- Three levels: `refused` (the server would refuse it: never written to the setup, blocks Search), `error` (red,
  but the core accepts it: never blocking), `note`.
- **The preview always comes from the core** (`usePreview`), never from a pupil drawn in TypeScript. It is
  computed 500 ms after a change listed in `lib/configUtils.ts`; a request for an older setup is aborted, which
  also stops its computation. None is sent during a run: its lines would be mixed into the log of the run.
- The `Opticsetup(...)` call (`lib/pythonCall.ts`) is checked by a test against `compute.build_opticsetup`.
- Order of the form: crop first (it is about the images), then defocus, optics, object; pupil,
  spider arms, illumination (the three describe the pupil), phase basis.
- **Favorites exist only in its top bar.** The one shown is found by comparing values (`lib/favorites.ts`).

### Search page (`pages/SearchPage.tsx`, `components/search/`)

- **One opened run**: displaying a run AND starting the next one from it is the same thing (band,
  Compare, Tree). Default: the latest; "Initial setup", first card of the band = no run opened. It lives in
  `SearchContext`, in memory: opening a run never writes the session.
- **Start of a run**: `runAnalysis(flags, { startRunId })` seeds the config **at launch**
  (`seedFromRun`: the `initial_*` fields, basis fingerprint included) and sets `parent_run_id`.
  `Session.currentConfig` is the setup alone, it never holds `initial_*` values.
- The fitted values of the opened run **replace** defocus, illumination and object size typed in
  Configure: `checkStart` finds it and New run says it. Never let a typed value be ignored silently.
- **Settings of New run** (flags, tolerance, saturation) are those of the opened run, or the default ones for the
  initial setup (`formOfRun`). Changes are kept until another run is opened; during a run, its own settings are shown.
- **Cards of the band**: χ²/nfree large, then the number of modes, and the mark. The wavefront error (nm rms) is
  only in Phase and Parameters: it hardly differs between runs.
- **Runs**: `run.number` is given once (`Session.next_run_number`) and never given again; use `node.index` for a
  position. Good / bad marks are in the session record (`Session.marks`), so that marking a run does not write
  its maps again. Deleting a run (bottom of Parameters) deletes every run started from it; never during a run.
- **Tree** (`lib/runTree.ts`): one column per generation. A click selects the run, "Open detail" opens it.
- **Log**: it opens when a run starts and closes with the results; it stays open when there are none, or with "Keep open".
  The lines received during a run are stored with it (`AnalysisRun.log`, optional).
  `LogCapture` waits for a quiet moment after the response so that the last ones are not lost. The
  websocket has no job id: another tab running meanwhile mixes its lines in.
- **Python call** of the ActionBar = what `compute.run_search` really executes; change
  `lib/pythonCall.ts` with it.
- **Text over a map** (name, state, pixel under the pointer): always `MapTag` of the kit, in the top left corner, one
  text per line. No Plotly tooltip on a map.
- **Maps**: `PlotArea` (Plotly: hover, zoom) for the large viewer, `MapCanvas` for the small ones. Both
  only take arrays prepared by `plotUtils` (images of a run: `applyFFTShift`; uploaded images and pupil
  maps: `toDisplay`). Scales are symmetric around 0, with their bounds written; observed and model
  share one grey scale.
- When the browser has no space left for the session, every page says "Session not saved" (`UnsavedNotice`).

### Styling

- **Visual reference**: `docs/design-system/` (`foundations.html`, `components.html`, and their captures). Look at it
  before any new page or component: it also gives the text sizes and the dimensions. The app is right when they
  differ; update the page and its capture when a token or a component of the kit changes.
- **Tokens**: `frontend/src/index.css`, light in `:root`, dark in `.dark`, exposed as Tailwind colours. Theme: auto
  (system, nothing stored), light or dark, `ThemeSwitcher` and the script of `index.html`.
  Violet (`primary`) = an action, the current page, the open run; `success`, `running`, `error` = a
  state, never decoration, always with a word or a number. Text on violet, green and blue is
  `primary-foreground` (black). As text or link colour, use `ring`: `primary` and `success` are
  unreadable on white.
- **Two line levels**, both 1 px: `border-rule` between panels and big sections, `border-border` inside
  them.
- Square shapes, no shadow, no gradient (except data scales), **no icon** (only the logo, `public/icon.svg`, in the header): a word, or a typographic
  sign (‹ › − +).
- **Fonts** bundled in `src/fonts.css` (the app runs offline, no font CDN): `font-sans` (default),
  `font-display` (titles, main figures), `font-mono` (values, units, code, logs). They have no Greek
  letters: χ, λ, α, Σ come from system fallbacks.
- **Components**: `frontend/src/components/kit/` (import from `@/components/kit`). They are presentational: no
  scientific decision, no context. Use them before writing new markup; a pattern written twice goes there.
- **The window never scrolls**: every page is an `h-full` flex column whose panels or lists scroll inside. No minimum
  height on a page, never `calc(100vh…)` (notices take room above). About fits its figures to the height left; it only
  scrolls in a very low window.
- **`ActionBar`** at the bottom of Upload, Configure and Search: a click elsewhere closes its log, unless "Keep open"
  was chosen (`logPinned` of `LogsContext`, for every page, kept in localStorage).
  Widths of the panels: `usePanelSizes`.
- **Small maps**: `components/maps/MapCanvas`, with arrays prepared by `plotUtils`.
- Deletions are confirmed inline ("Delete for good?"), no dialog, no `alert`.
- Never "server", "backend" or "connection" in a UI text: the app runs on the user's machine. What can be stopped is
  `phase-diversity-app`, named as the command they started.
- UI texts in English, short, nothing implicit: say what is outdated, ignored, adapted or refused.

## Code Style

### Backend (Python)

- PEP 8 compliance
- Type hints (Python 3.11+)
- Minimal comments - code should be self-documenting

### Frontend (TypeScript)

- TypeScript strict mode
- Interfaces for all data structures
- Functional components (React.FC)
- Arrow functions, const over let

### Comment Policy

- ❌ NO redundant comments explaining obvious code
- ❌ NO commented-out code (use git history)
- ✅ Brief docstrings for key functions only
- ✅ Comments for non-obvious algorithms or workarounds

## Debugging

**Backend:** Terminal logs, `/docs` for API testing, `logger.info()` for diagnostics

**Frontend:** Browser DevTools (F12), React DevTools, IndexedDB inspector (DevTools → Application)

**WebSocket:** Browser console, test at `ws://localhost:8000/ws/logs`

**State updates:** never call the API or other side effects inside a `setState` updater
(StrictMode runs updaters twice in dev → duplicated runs); see `runAnalysis` in SessionContext.

## Troubleshooting

- `phase-diversity-app` says the core is not installed: `pip install phase-diversity` in the
  same environment (or `PHASE_DIVERSITY_CORE=<clone> ./scripts/setup.sh`).
- Port 8765 in use: `phase-diversity-app --port 8766` (sessions are stored per address).

**Last updated:** December 2026 (revival audit: see `docs/audit-2026-12/00-synthese.md`)
