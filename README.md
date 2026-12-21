# Phase Diversity - Research Tool

**Web interface for the [phase diversity algorithm by Eric Gendron](https://github.com/ricogendron/phase-diversity).**

This project provides a modern React/TypeScript frontend and FastAPI backend wrapping the original phase diversity Python implementation as a Git submodule (`backend/app/core/`).

## 🔬 Overview

**This is a research tool for astronomers and astrophysicists**, not a production application.

**Purpose:** Provide an experimental web interface where scientists can:

- Iterate on phase diversity algorithms
- Visualize results interactively
- Test different optical configurations
- Analyze defocused focal plane images (FITS/NPY format)

**Philosophy:** Simplicity and flexibility for trusted expert users - no production complexity, no security hardening.

### What it does

Phase retrieval from defocused focal plane images using Levenberg-Marquardt optimization to recover wavefront aberrations in optical systems.

**Features:**

- 🖼️ Upload and analyze images (FITS/NPY format)
- ⚙️ Configure optical parameters (pupil, wavelength, basis)
- 🔍 Run phase diversity analysis
- 📊 Interactive visualization (Plotly.js)
- 💾 Session persistence
- 📡 Real-time logging via WebSocket

## 📋 Prerequisites

- **Python 3.13** (recommended) or **3.11+** (for backend)
  - ✅ Python 3.13 fully supported with pre-built wheels
- **Node.js 22 LTS** (20.19+ minimum, required by Vite 8) (for frontend)
- **Git** (for version control)
- **Docker** (optional, for containerized deployment)

## 🚀 Quick Start

### 1. Clone and Setup

```bash
# Clone with submodules
git clone --recurse-submodules https://github.com/Tomspace900/phase-diversity-monorepo.git
cd phase-diversity-monorepo

# Install dependencies (the core submodule is used unmodified)
./scripts/setup.sh
```

This will:

- Clone the repository with the core algorithm submodule
- Check the core submodule (initialising it if needed); it is never modified
- Create a Python virtual environment
- Install all Python dependencies
- Install all Node.js dependencies

### 2. Start Development Servers

```bash
./scripts/dev.sh
```

This starts:

- **Backend API:** http://localhost:8000
- **API Documentation:** http://localhost:8000/docs
- **Frontend UI:** http://localhost:5173

Press `Ctrl+C` to stop both servers.

### 3. Use the Application

1. Open http://localhost:5173 in your browser
2. Upload your defocused images (FITS or NPY format)
3. Configure optical setup parameters
4. Launch phase search
5. View and analyze results

## 📁 Project Structure

```
phase-diversity/
├── backend/                 # FastAPI backend
│   ├── app/
│   │   ├── main.py         # FastAPI application
│   │   └── core/           # Git submodule → https://github.com/ricogendron/phase-diversity.git
│   │       ├── diversity.py    # Main algorithm (unmodified submodule)
│   │       ├── zernike.py
│   │       ├── utilib.py
│   │       └── ...
│   ├── requirements.txt
│   └── Dockerfile
│
├── frontend/               # React/Vite frontend
│   ├── src/
│   │   ├── pages/         # Main application pages
│   │   ├── components/    # Reusable React components
│   │   ├── api.ts         # Backend API wrapper
│   │   └── App.tsx        # Root component
│   ├── package.json
│   ├── vite.config.ts
│   └── Dockerfile
│
├── scripts/               # Development scripts
│   ├── setup.sh          # Install dependencies
│   ├── dev.sh            # Start dev servers
│   └── clean.sh          # Clean build artifacts
│
├── .gitmodules           # Git submodules configuration
├── docker-compose.yml    # Production Docker config
├── CLAUDE.md             # AI assistant instructions
└── README.md             # This file
```

## 🛠️ Development

### Manual Setup (Alternative to scripts)

**Backend:**

```bash
cd backend
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
./build.sh  # Checks the core submodule and installs dependencies
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

**Frontend:**

```bash
cd frontend
npm install
npm run dev
```

### Using Conda (Alternative to venv)

Edit `scripts/setup.sh` and uncomment the conda lines:

```bash
conda create -n phase-diversity python=3.13 -y
conda activate phase-diversity
pip install -r backend/requirements.txt
```

### Environment Variables

Set them in the shell (or the compose files) before starting the servers.

Frontend (Vite):

- `VITE_API_URL`: Backend URL called by the browser (default: empty = same origin, proxied to the backend by the Vite dev server or nginx)
- `BACKEND_URL`: Backend the Vite dev server proxies `/api`, `/ws` and the API docs to (default: http://localhost:8000)
- `DEV_HOST`: interface the Vite dev server listens on (default: `localhost`). Set
  `DEV_HOST=0.0.0.0` only to open the dev server to other machines of a trusted network.

Backend (computations):

- `PD_MAX_MEMORY_GB`: memory cap for one computation (default 4). A preview or
  search whose estimated memory exceeds it is refused with a 400 explaining how
  to reduce it (crop with `N`, or use the `zernike` basis), even with `force`.
- `PD_MAX_JOBS`: computations run at the same time, each in its own worker
  process (default 2); the others wait. BLAS threads are shared between them.
- `PD_MP_START_METHOD`: `forkserver` (default on Linux/macOS) or `spawn`.

## 🐳 Docker Deployment

### Development Mode

```bash
git submodule update --init --recursive   # the image needs the core
docker compose -f docker-compose.dev.yml up
```

Features:

- Hot reload for both frontend and backend
- Source code mounted as volumes
- Logs visible in terminal

### Production Mode

```bash
git submodule update --init --recursive   # the image needs the core
docker compose up -d
```

Features:

- Optimized builds
- nginx serving frontend
- Automatic restart on failure
- Health checks

Access:

- **Frontend:** http://localhost
- **Backend:** http://localhost:8000

## 📚 API Documentation

Once the backend is running, visit:

- **Interactive API docs:** http://localhost:8000/docs
- **Alternative docs:** http://localhost:8000/redoc

### Main Endpoints

- `POST /api/parse-images` - Parse FITS/NPY images and return as JSON arrays with thumbnails
- `POST /api/preview-config` - Preview optical configuration (pupil, validation) without running search
- `POST /api/search-phase` - Run complete phase diversity search and return results
  (`nb_modes`: number of fitted modes; `force`: run anyway after a 409
  `confirmation_required`; `job_id`: id used to cancel it)
- `POST /api/jobs/{job_id}/cancel` / `GET /api/jobs` - Cancel / list running computations
- `WS /ws/logs` - Real-time logging WebSocket for monitoring algorithm progress

## 🧭 Reading the results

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

## 🧪 Tests

```bash
cd frontend && npm test                         # vitest: display orientation guard
python backend/tests/test_orientation.py        # core figures vs UI convention (+ fixture)
python backend/tests/test_core_shims.py         # reproducible eigen basis
python docs/audit-2026-12/tools/api_smoke_test.py --api http://localhost:8000 --data <dir>
```

## 📖 Scientific Background

The core phase diversity algorithm is based on:

> The phase retrieval consists in iterating on the phase coefficients until the
> produced images become as close as possible to the user's data, in a (weighted)
> least-square sense. The minimization is performed using a Levenberg-Marquardt
> algorithm.

For detailed information about the algorithm and parameters, see:

- [Core Algorithm Documentation](backend/app/core/README.md)
- [Original Repository](https://github.com/ricogendron/phase-diversity)

## 🔗 Git Submodule (Core Algorithm)

The core algorithm lives in `backend/app/core/` as a **Git submodule** pointing to the original research repository by Eric Gendron.

**Why a submodule?**

- Stay synchronized with upstream research developments
- Clear provenance and link to original implementation
- Enable collaboration with the research community

**Working with the submodule:**

```bash
# Update core to latest upstream version
cd backend/app/core
git pull origin main
cd ../../..

git add backend/app/core
git commit -m "Update core submodule to latest upstream"
```

**Note:** the submodule is used **unmodified**. `backend/app/core_loader.py`
selects matplotlib's non-interactive `Agg` backend and adds `backend/app/core`
to `sys.path`, so the core's flat imports (`import zernike`, `from utilib import …`)
resolve as-is. Updating the core is therefore a plain `git pull` in the submodule;
`git status` stays clean. Backend code imports the core with
`from app.core_loader import div`.

(Older checkouts patched `diversity.py` with `sed`; `scripts/setup.sh` /
`backend/build.sh` restore the upstream file automatically.)

`core_loader.py` also applies `backend/app/core_shims.py`, a temporary
workaround that makes the `eigen` / `eigenfull` modal bases reproducible
(fixed ARPACK start vector, canonical signs and degenerate pairs) without editing
the submodule. Remove it once upstream includes a reproducible eigen basis.


## 🤝 Contributing

The core phase diversity code in `backend/app/core/` is managed as a Git submodule and should **NOT** be modified directly. To contribute to the core algorithm, work in the [original repository](https://github.com/ricogendron/phase-diversity).

All development should focus on:

- Backend API improvements (`backend/app/main.py`)
- Frontend features and UI (`frontend/src/`)
- DevOps and deployment configurations

## 📝 Architecture Notes

### Backend Design

- FastAPI provides REST API and WebSocket endpoints; the backend is stateless
- Original Python code wrapped without modification (`app/core_loader.py`)
- Each preview/search runs in a worker process (`app/jobs.py`): the server stays
  responsive, jobs can be cancelled, and the core's output is streamed line by
  line to the logs WebSocket while it runs
- The core's interactive `input()` confirmations are turned into a 409 response
  (UI: "Run anyway") by `app/core_prompts.py`; computations live in `app/compute.py`

### Frontend Design

- React with Vite for fast development
- TailwindCSS for styling
- Plotly.js for interactive visualizations
- Simple fetch-based API client (no heavy dependencies)

### Data Flow

1. User uploads images → Backend parses them and returns the arrays (stored by the browser in IndexedDB)
2. User configures parameters → preview: a worker creates an `Opticsetup` instance
3. User launches search → a worker runs `search_phase()`, logs streamed over `/ws/logs`
4. Results returned in the response → stored and visualized by the frontend

## 🐛 Troubleshooting

### Backend won't start

- Verify Python 3.11+ (3.13 recommended) is installed: `python3 --version`
- Check port 8000 is available: `lsof -i :8000`
- Try recreating virtual environment

### Frontend won't start

- Verify Node 20.19+ (22 LTS recommended) is installed: `node --version`
- Check port 5173 is available: `lsof -i :5173`
- Try removing `node_modules` and reinstalling

### WebSocket connection fails

- Ensure both backend and frontend are running
- Check browser console for CORS errors
- Verify firewall settings

### Docker issues

- Ensure Docker daemon is running
- Try rebuilding images: `docker compose build --no-cache`
- Check logs: `docker compose logs`
- `ModuleNotFoundError`/"core not found" at build: the submodule is not checked out (`git submodule update --init --recursive`)

## 📄 License

[Same license as the original phase diversity code]

## 👥 Credits

- **Core Phase Diversity Algorithm:** [Eric Gendron](https://github.com/ricogendron/phase-diversity)
- **Web Application (Monorepo/Frontend/Backend):** Thomas Gendron

## 📧 Support

For issues related to:

- **Web Application:** Open an issue in this repository
- **Core Algorithm:** Refer to [backend/app/core/README.md](backend/app/core/README.md)
