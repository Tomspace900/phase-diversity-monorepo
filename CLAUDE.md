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

- ✅ **Simplicity over security** - No .env files, no CORS restrictions, no production complexity
- ✅ **Flexibility over robustness** - Scientists need to experiment freely
- ✅ **Transparency over polish** - Show all logs, expose all internals
- ❌ **NOT for public deployment** - Runs locally or on trusted research networks
- ❌ **NO security hardening** - Users are trusted experts with their own data

**Tensions to know about (December 2026):** the revival added a few guards that go against
these principles: a per-computation memory cap (`PD_MAX_MEMORY_GB`), Pydantic bounds on optical
parameters, NaN/geometry checks on uploads, and the interception of the core's prompts. They
protect a shared server; on a single-user local install they may be relaxed. How the tool is
deployed (local, pip package, shared lab server) is **not decided yet** — don't assume either.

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

- **`develop` is the integration branch**; start work branches from `develop`, not `main`
  (`main` lags behind). Check `git log main..develop` before reviewing "the current state".
- Commit messages: `[FEAT]`, `[FIX]`, `[UPDATE]`, `[REFACTOR]`, `[DOCS]` + short imperative summary.
- Never commit inside `backend/app/core` from this repo; core changes are pull requests to
  `ricogendron/phase-diversity`, then a submodule bump here.

## Overview

This is a **scientific research tool** for phase diversity analysis in optical systems.

### Architecture

- **Backend**: Stateless FastAPI (Python 3.13) - pure compute gateway
- **Frontend**: React with TypeScript - manages ALL state in IndexedDB
- **Core Algorithm**: Pure Python implementation in `backend/app/core/`

**⚠️ CRITICAL: The core algorithm is the RESEARCH SUBJECT - scientists will modify it!**

The application performs phase retrieval from defocused focal plane images using Levenberg-Marquardt optimization to recover wavefront aberrations.

### Key Architecture Decisions

**Backend is STATELESS:**

- No session storage, no database, no file system writes
- Acts as pure compute gateway to Python core algorithm
- All endpoints return complete responses - no state maintained between calls
- Each computation runs in its own worker process (`backend/app/jobs.py`, at most
  `PD_MAX_JOBS`, default 2, in parallel) so the server never freezes; the only
  in-memory state is the list of running jobs (for cancel / live logs)
- WebSocket only for live logging broadcast (core prints streamed in real time)

**Frontend is STATE MANAGER:**

- ALL state stored in browser IndexedDB
- Sessions, images, configurations, analysis runs - everything client-side
- Nothing is shared between users or browsers; clearing the browser loses the sessions
  (JSON/CSV exports exist per run)
- Only `current_session_id` stored in localStorage for quick access
- SessionContext provides React Context API for state management

## Project Structure

### Monorepo Architecture

```
phase-diversity/
├── backend/                    # FastAPI Backend (Python 3.13)
│   ├── app/
│   │   ├── main.py            # Stateless REST API + WebSocket
│   │   ├── compute.py         # Opticsetup construction, results packaging, guards
│   │   ├── jobs.py            # One worker process per computation, cancel, live logs
│   │   ├── core_loader.py     # Imports the core UNMODIFIED (sys.path + Agg backend)
│   │   ├── core_prompts.py    # Turns the core's input() prompts into 409 confirmations
│   │   ├── core_shims.py      # TEMPORARY: reproducible eigen basis until upstream fix
│   │   └── core/              # Research algorithm - scientists modify this
│   │       ├── diversity.py   # Main Opticsetup class
│   │       ├── zernike.py
│   │       ├── lmfit_thiebaut.py
│   │       └── ...
│   ├── tests/                 # Standalone test scripts (orientation, shims, Zernike thumbnails, fit criterion)
│   ├── requirements.txt       # Python dependencies
│   └── Dockerfile
│
├── frontend/                   # React + TypeScript Frontend
│   ├── src/
│   │   ├── main.tsx           # Entry point
│   │   ├── App.tsx            # Root with SessionProvider + routing
│   │   ├── api.ts             # Typed API client (stateless calls)
│   │   ├── types/
│   │   │   └── session.ts     # Complete type definitions
│   │   ├── contexts/
│   │   │   └── SessionContext.tsx  # State management + IndexedDB
│   │   ├── lib/
│   │   │   ├── indexedDB.ts   # IndexedDB wrapper utilities
│   │   │   ├── plotUtils.ts   # Plotly helpers: diversity.py display convention (+ vitest guard)
│   │   │   ├── runMetrics.ts  # WFE (nm), mode / Zernike names
│   │   │   └── runUtils.ts    # Run tree (Continue), filters, sort, session stats
│   │   ├── pages/             # TypeScript pages
│   │   │   ├── UploadPage.tsx
│   │   │   ├── SetupPage.tsx
│   │   │   ├── SearchPage.tsx
│   │   │   ├── ResultsPage.tsx
│   │   │   └── SessionsPage.tsx
│   │   └── components/        # Reusable React components
│   ├── package.json           # React 18.3, TS 5.7, Vite 8, Plotly 4
│   ├── tsconfig.json
│   └── vite.config.ts
│
├── scripts/                   # Development automation
│   ├── setup.sh              # Install all dependencies (calls backend/build.sh first)
│   ├── dev.sh                # Start both servers
│   └── generate_zernike_modes.py  # Zernike thumbnails for the modal coefficients chart
│
└── docs/audit-2026-12/        # December 2026 revival audit, plan (00-synthese.md) and tools

Note: backend/build.sh checks the submodule and installs the backend (can run standalone)
```

## Technology Stack

**Backend:** Python 3.13 (3.10+ works), FastAPI, NumPy/SciPy, Pydantic, astropy (see `backend/requirements.txt`)

**Frontend:** React 18.3, TypeScript 5.7, Vite 8, TailwindCSS 4, shadcn/ui, Plotly.js (see `frontend/package.json`)

## Quick Start

See [QUICKSTART.md](QUICKSTART.md) for detailed setup.

**TL;DR:**

1. `./scripts/setup.sh` - Installs dependencies (checks the core submodule)
2. `./scripts/dev.sh` - Starts both servers: backend http://localhost:8000, frontend http://localhost:5173
   (the frontend calls the API same-origin through the Vite proxy; `BACKEND_URL` / `VITE_API_URL` to change it)

**Environment variables:** `PD_MAX_MEMORY_GB` (memory cap per computation, default 4),
`PD_MAX_JOBS` (parallel computations, default 2), `BACKEND_URL` (Vite proxy target),
`VITE_API_URL` (absolute API URL, empty = same origin), `DEV_HOST` (Vite listen address,
default `localhost`).

**Docker:** `docker-compose.yml` (nginx + backend) and `docker-compose.dev.yml` exist from the
original project and were repaired in December 2026, but have **never been run** since.

**Tests:**

```bash
cd frontend && npm test              # vitest (orientation guard, run tree, mode names)
cd frontend && npm run check         # type-check + lint (0 warnings) + prettier
MPLBACKEND=Agg python backend/tests/test_orientation.py      # from the repo root, in the backend venv
MPLBACKEND=Agg python backend/tests/test_core_shims.py
MPLBACKEND=Agg python backend/tests/test_zernike_modes.py
MPLBACKEND=Agg python backend/tests/test_fit_criterion.py   # χ² returned == lmfit's
python docs/audit-2026-12/tools/api_smoke_test.py            # against a running backend
```

## Core Algorithm (Git Submodule)

The core algorithm in `backend/app/core/` is managed as a **Git submodule** pointing to the original research repository:

**Original Repository:** https://github.com/ricogendron/phase-diversity.git

### Why a Submodule?

- **Stay synchronized** with upstream research developments
- **Track provenance** - clear link to original implementation
- **No modifications** - the submodule is used as-is
- **Enable collaboration** - can contribute back to original repo

### No Local Modifications

> ⚠️ **While `core_shims.py` exists, edits to `make_modal_basis` / `make_full_modal_basis` in
> `diversity.py` have NO effect in the web app** (the shim replaces them at import). Tell any
> scientist editing those functions. An upstream PR (branch
> `reproducible-basis-and-noninteractive-mode`) brings the reproducible basis and an
> `interactive=False` mode; once merged and the submodule bumped, delete `core_shims.py`, bump
> the shim version in the fingerprint, and replace `core_prompts.py` with the upstream option.

The submodule is imported **unmodified** (the former `sed` patching is gone):

- **`backend/app/core_loader.py`** puts `backend/app/core/` on `sys.path` (so the core's flat
  imports `import zernike as zer` resolve) and selects the non-interactive `Agg` matplotlib
  backend before the core imports pyplot. Every backend module, worker process and tool imports
  the core through it: `from app.core_loader import div`.
- **`backend/app/core_prompts.py`** routes the core's `input()` confirmation prompts: the API
  answers 409 `confirmation_required` and the UI offers "Run anyway" (`force: true`). To be
  replaced by a non-interactive option upstream.
- **`backend/app/core_shims.py`** (temporary) makes the `eigen` basis reproducible
  (`eigsh` without `v0` gives sign-flipped modes between calls) so that "Continue from run"
  re-injects coefficients into the same basis (`basis_fingerprint`, 409 `basis_mismatch`).
  To be removed once the upstream fix is merged.
- **`backend/build.sh`** only checks the submodule (and removes the old sed patch if a
  checkout still carries it), then installs the Python dependencies
  (`SKIP_PIP_INSTALL=1` when called by `scripts/setup.sh`).

### Working with the Submodule

**Update to latest:**

```bash
cd backend/app/core && git pull origin main && cd ../../..

# Nothing to re-apply: restart the backend (worker processes import the new code)
```

**Important:** DO NOT commit changes inside the submodule from this repository. Contribute to the core algorithm via the original repository (pull requests to ricogendron/phase-diversity).

## Backend Architecture

### API Endpoints ([backend/app/main.py](backend/app/main.py))

**All endpoints are STATELESS - they receive all data, compute, and return results:**

```
POST /api/parse-images        # Parse FITS / .npy → JSON arrays
POST /api/preview-config      # Preview pupil WITHOUT search_phase (worker process)
POST /api/search-phase        # Full analysis WITH search_phase (worker process)
GET  /api/jobs                # Running computations
POST /api/jobs/{job_id}/cancel  # Cancel a computation (kills its worker process)
WS   /ws/logs                 # Real-time logging broadcast
```

Error contract: 400 invalid input (NaN, geometry, `memory_limit` from `PD_MAX_MEMORY_GB`),
409 `confirmation_required` (core prompt, retry with `force: true`) or `basis_mismatch`
(Continue into a different basis), 422 Pydantic bounds.

### Endpoint Details

**POST /api/parse-images**

- Accepts: FITS files (single with multiple HDUs or multiple files), NumPy `.npy` (2D or 3D cube)
- Returns: Images as nested JSON arrays, metadata (source file, HDU index, header)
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

### Core Algorithm (backend/app/core/)

**⚠️ THIS IS THE RESEARCH CODE - Scientists WILL modify it!**

The files in `backend/app/core/` contain the phase diversity algorithm that researchers are actively working on.

**Core files:**

- `diversity.py` - Opticsetup class, search_phase() (line ~1074 at submodule 0f0ce79)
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
  "basis units" (what Continue re-injects). Decisions of the core's author:
  - modes ≥ 4: RMS of the mode over the pupil **weighted by the pupil illumination** (the core's
    "Weighted" RMS, `phase_nm_rms.weighted`; `raw` = `np.std` is exported, not shown);
  - modes 1-3 (tip, tilt, defocus): **the core's own values**, Zernike-normalised
    (`self.convert * self.phase[0:3]`, its printed tip/tilt/defocus table, =
    `tiptilt_defocus_stats.*.nm_rms`), not our projection. `weighted`/`raw` keep the projection
    for every mode; label the normalisation wherever per-mode values are shown.
- Fit criterion (run comparison): the quantity `search_phase` minimises, lmfit's
  χ² = Σ w·(data − model)² over all pixels, w = `opt.weight` after the search (None → 1,
  1/variance with `estimate_snr`, 0 above `saturation_limit`); the UI shows the reduced χ² =
  χ² / nfree, nfree = count(w ≠ 0) − nfit (what lmfit prints). `results.fit_criterion`, computed
  in **one place**, `compute.search_criterion` (temporary until the core exposes it). Runs are
  only compared (Δ%, improved/degraded) with the same weighting; runs without it show "n/a" —
  never substitute another metric.
- Fitted modes: 10 by default (`nb_modes`), mode 1-3 = tip, tilt, defocus; in the `zernike`
  basis fitted mode k is Noll Z(k+1) (the basis starts at Z2)

## Frontend Architecture (TypeScript)

### State Management Architecture

**SessionContext** ([frontend/src/contexts/SessionContext.tsx](frontend/src/contexts/SessionContext.tsx)):

- Central state manager using React Context API
- Persists everything to IndexedDB (sessions, configs, runs, favorites)
- Only `current_session_id` stored in localStorage for quick access
- Provides hooks: `useSession()` for all pages
- All state update methods are async (await pattern)
- Handles quota exceeded errors gracefully

### React Pages

**Workflow:** SessionsPage → UploadPage → SetupPage → SearchPage → ResultsPage

### Styling

The project uses shadcn/ui for accessible, customizable UI components. Components are installed locally in `frontend/src/components/ui/`.

To add components:

```bash
cd frontend
npx shadcn@latest add <component-name>
```

### UI Component Guidelines

**IMPORTANT: Always use existing components before writing raw HTML/CSS.**

**Reusable Components** (`frontend/src/components/common/`):

- `StatsGrid` - Display key-value statistics in grid layout
- `DataTable` - Tabular data with consistent styling
- `EmptyState` - Empty state placeholders with icons
- `LoadingState` - Loading indicators
- `SquarePlot` - Plotly.js wrapper for scientific plots
- `ColorbarLegend` - Colorbar legends for heatmaps

**shadcn/ui Components** (`frontend/src/components/ui/`):

- `Card`, `CardHeader`, `CardTitle`, `CardContent` - Container cards
- `Button`, `Badge`, `Label` - Interactive elements
- `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` - Tab navigation
- `ScrollArea`, `Separator` - Layout utilities
- And many more (see directory)

**Rules:**

1. ✅ **Use existing components** - Check `components/common/` and `components/ui/` before creating new markup
2. ✅ **Preserve component structure** - Keep Card/CardHeader/CardTitle patterns
3. ✅ **Maintain accent color system** - Use `border-accent-{color}/20`, `bg-accent-{color}/5`, `text-accent-{color}`
4. ✅ **Create reusable components** - If you write the same HTML pattern 2+ times, extract to a component
5. ❌ **Avoid raw HTML tables** - Use `DataTable` or `StatsGrid` for structured data
6. ❌ **Don't reinvent styling** - shadcn/ui provides most UI patterns needed

**When to create a new component:**

- You're repeating the same HTML structure 2+ times
- You're writing complex nested divs with many Tailwind classes
- The pattern could be reused elsewhere in the app
- It improves readability and maintainability

## Code Style

### Backend (Python)

- PEP 8 compliance
- Type hints (Python 3.10+)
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

See [QUICKSTART.md](QUICKSTART.md) for detailed troubleshooting.

**Last updated:** December 2026 (revival audit: see `docs/audit-2026-12/00-synthese.md`)
