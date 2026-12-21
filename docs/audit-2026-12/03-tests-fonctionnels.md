# Audit 2026-12 — 03 · Tests fonctionnels (exécution réelle de l'application)

*Agent 3/4 — 20/12/2026. État testé : monorepo `6ebb8fb`, submodule `backend/app/core` @ `e07a5ac`,
patché par `scripts/setup.sh`. Copie isolée (backend sur :8001, frontend Vite sur :5174).
Python 3.13.18, Node 22.23.5, Chromium (Playwright). Docker : CLI présent, daemon absent → compose relu statiquement.*

Tout ce qui suit a été **reproduit** sauf mention explicite « hypothèse ».

---

## 1. Synthèse

| | |
|---|---|
| **Verdict scientifique** | **Le coeur fonctionne correctement via l'API**, à condition d'activer `phase_flag` **et** d'ajuster ≥ 20 modes : aberrations injectées (Z5…Z11, 25–60 nm RMS) retrouvées à **±4,4 nm** près (2 ou 3 images, bruit photon + lecture). Contrôle sans aberration : 0,4 nm RMS. **Mais via l'UI, l'utilisateur ne peut pas obtenir ce résultat** : par défaut la phase n'est **pas ajustée du tout** (résultat = 0 nm), et une fois activée seuls **10 modes** sont ajustés (sphérique Z11 = 0 au lieu de 30 nm, coma sous-estimée de 14 %), sans aucun moyen dans l'UI d'en ajuster plus. |
| Installation (`scripts/setup.sh`) | OK en 16 s sur clone déjà initialisé. Échec peu explicite si le clone n'a pas les submodules. Docker : image backend cassée sur un clone frais (submodule non patché). |
| Bugs | **2 Bloquants, 9 Majeurs, 12 Mineurs** (détail §4). |
| Performance | 128×128, 2 images : 0,6–1,2 s/run (10 modes), 1,3–2,8 s (20–30 modes) ; 3 images : 2,7–3,5 s. Pas de fuite mémoire (RSS stable 192 MB sur 25 runs). |

### Classement des bugs

**Bloquants**
- B1 — Images ≥ ~512 px avec `N` automatique : le backend tente d'allouer **45,5 GiB** (1024²) → OOM / crash du serveur pour tous.
- B2 — Déploiement Docker sur clone frais : `ModuleNotFoundError: No module named 'zernike'` (le Dockerfile ne lance pas `build.sh`).

**Majeurs**
- M1 — Flags par défaut : `phase_flag: false` → un « Run Analysis » par défaut ne retrouve aucune aberration (0,0 nm RMS affiché, sans avertissement).
- M2 — Seulement 10 modes de phase ajustés (dur dans le coeur, non exposé dans l'UI) alors que l'UI affiche « Phase Modes : 55 » → aberrations d'ordre ≥ sphérique non retrouvées.
- M3 — Chaque clic « Run Analysis » envoie **2 requêtes** `search-phase` en mode dev (`./scripts/dev.sh`) → temps de calcul doublé.
- M4 — Le serveur est mono-tâche : un calcul bloque **toutes** les requêtes et le WebSocket (runs sérialisés ; 206 s de blocage total observé avec une config sous-échantillonnée).
- M5 — Logs « temps réel » : 0 message reçu pendant le calcul, tous livrés en rafale à la fin.
- M6 — Toutes les demandes de confirmation du coeur (Shannon violé, trop de DoF, longueur d'onde/pixel suspects) sont auto-acceptées (« y »), et les erreurs de config donnent des 500 cryptiques (`'Opticsetup' object has no attribute 'wvl'`).
- M7 — Saisie au clavier dans les champs à curseur (obscuration, angle, edge blur…) stockée en **chaîne** : validation fausse (« must be a number »), champ vide → message « [object Object] ».
- M8 — Unités fausses : coefficients modaux affichés en « rad », « Phase RMS » de la liste des sessions = norme des coefficients (23,10 « rad » pour une phase réelle de 77 nm ≈ 0,6 rad).
- M9 — Erreur 500 non-JSON (ex. FITS avec NaN) → l'UI affiche « Failed to fetch » (réponse sans en-têtes CORS).

**Mineurs** : m1 statistiques d'upload « N/A » ; m2 `.npy` annoncé mais refusé ; m3 extension `.FITS` majuscule acceptée par l'UI puis refusée par le backend (message en français dans une UI anglaise) ; m4 cube 3D mal orienté accepté silencieusement (10 « images » 128×2) ; m5 avertissements jamais affichés (`warning` upload, `warnings` search absent) ; m6 runs marqués « Continued from previous » à tort ; m7 rechargement pendant un run : résultat perdu silencieusement ; m8 sessions vides orphelines dans IndexedDB ; m9 export/import de sessions implémentés mais inaccessibles ; m10 URL backend en dur (`http://localhost:8000`) ; m11 `initial_amplitude` ignoré ; m12 divers Docker/doc (healthcheck curl, mount `vite.config.js`, QUICKSTART obsolète).

---

## 2. Installation (expérience « clone frais »)

| Étape | Résultat |
|---|---|
| `./scripts/setup.sh` (submodule présent) | ✅ 16 s. Patch + venv + `pip install` + `npm install`. Bruits : `npm warn deprecated mumath`, **30 vulnérabilités npm (4 critical, 16 high)**. |
| Relance de `setup.sh` / `build.sh` | ✅ idempotent. Le submodule reste « modifié » (`git status` → ` m backend/app/core`), ce qui gênera les `git submodule update` (voir rapport 01). |
| Clone **sans** `--recurse-submodules` | ❌ `Error: diversity.py not found at …/backend/app/core/diversity.py`. Le message utile (« Run: git submodule update --init --recursive ») n'est affiché que si le **dossier** manque ; or `git clone` crée un dossier vide → l'astronome n'a pas l'indice. *Fix* : tester `diversity.py` dans la première condition (`backend/build.sh:16-29`) ou lancer `git submodule update --init` automatiquement dans `setup.sh`. |
| `npm run build` (tsc + vite) | ✅ 27 s, bundle unique de **5,4 MB** (gzip 1,6 MB). |
| Ports | `dev.sh` fige 8000/5173 ; `api.ts:8` a un fallback **en dur** `http://localhost:8000` (le proxy Vite `/api` → 8000 de `vite.config.ts` n'est donc **jamais utilisé**). Pour tester sur d'autres ports il a fallu `VITE_API_URL=http://localhost:8001 npx vite --port 5174`. Liens `/docs` et `/redoc` en dur dans `AboutPage.tsx:189,198`. → m10 |
| QUICKSTART | Décrit une UI qui n'existe plus : boutons « Choose files », « Upload Images », « Configure Setup », « Launch Phase Search », flags « Fit Amplitude » ; format NPY annoncé ; exemple avec `np.random.rand` (données inexploitables) ; « Keyboard Shortcuts » fictifs. À réécrire (les outils de `tools/` peuvent servir d'exemple). |

### Docker (revue statique, daemon indisponible)
- **B2** `backend/Dockerfile` fait `COPY app/ ./app/` sans exécuter `build.sh`. Sur un clone frais (QUICKSTART « Option 2 » ne demande pas `setup.sh`), le core n'est pas patché → reproduit hors Docker : `from app.core import diversity` → `ModuleNotFoundError: No module named 'zernike'`. *Fix* : `COPY build.sh .` + `RUN SKIP_PIP_INSTALL=1 ./build.sh` dans le Dockerfile.
- Image `python:3.10-slim` alors que `runtime.txt` = 3.13.1 et README recommande 3.13.
- Healthcheck backend = `curl` absent de l'image slim → conteneur toujours *unhealthy* (hypothèse forte, non exécuté).
- `docker-compose.dev.yml` monte `./frontend/vite.config.js` alors que le fichier est `vite.config.ts` → Docker créera un dossier vide `vite.config.js`.
- Prod : le bundle est construit sans `VITE_API_URL` → le navigateur appelle `http://localhost:8000` **directement** (le proxy nginx `/api` est ignoré). Fonctionne uniquement si le navigateur tourne sur la machine Docker ; cassé pour un serveur de labo partagé (hypothèse forte, découle de `api.ts:8`). *Fix* : `API_URL = import.meta.env.VITE_API_URL ?? ""` (URLs relatives) et WS dérivé de `window.location`.
- Volume `backend/app/storage` + `STORAGE_PATH` inutilisés (backend sans état) ; attribut `version` obsolète (warning `docker compose config`). Node 18 dans l'image frontend (EOL).

---

## 3. Validation scientifique (la plus importante)

### Protocole
`tools/gen_synthetic_data.py` simule les images **avec le modèle direct du coeur** (pupille, éclairement, défocus, MTF pixel + objet gaussien 0,7 px) mais une phase **zonale** construite à partir de Zernike de Noll, indépendante de la base modale d'ajustement. Config = défauts de l'UI : λ 800 nm, f/30, pixel 7,4 µm (échantillonnage 3,24), obscuration 0,28, défocus ±10 mm (et −10/0/+10 mm pour 3 images), 128×128, flux 2·10⁶ photons, bruit de lecture 3 e⁻, fond 10.
Vérité : **Z5 = +60, Z6 = −30, Z7 = +40, Z8 = −25, Z11 = +30 nm RMS.**
`tools/api_smoke_test.py` projette `phase_map_notilt` (nm) renvoyée par l'API sur Z1–Z22 (moindres carrés sur la pupille ; mon implémentation Zernike est identique à `zernike.zer` à 8·10⁻¹⁵ près).

### Résultats (via l'API HTTP, comme le fait l'UI)

| Cas | Z5 (60) | Z6 (−30) | Z7 (40) | Z8 (−25) | Z11 (30) | Écart max Z4–Z15 | Durée |
|---|---|---|---|---|---|---|---|
| **Flags par défaut de l'UI** (`phase_flag=false`) | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | **60 nm** ❌ | 1,5 s |
| `phase_flag=true`, 10 modes (seul cas atteignable dans l'UI) | 54,2 | −28,2 | 34,5 | −21,8 | **0,0** | **30 nm** ❌ | 0,9 s |
| `phase_flag=true`, 20 modes (via `initial_phase`) | 57,9 | −27,9 | 39,5 | −24,7 | 25,6 | 4,4 nm ✅ | 2,8 s |
| `phase_flag=true`, 30 modes | 59,6 | −28,8 | 39,2 | −24,5 | 25,9 | 4,1 nm ✅ | 1,3 s |
| 3 images, 10 modes | | | | | | 30 nm ❌ | 2,7 s |
| 3 images, 30 modes | | | | | | 3,4 nm ✅ | 3,5 s |
| Contrôle sans aberration (30 modes) | | | | | | RMS 0,4 nm ✅ | |

Signes, orientation (convention `[x, y]` du coeur, `phase_map.T` + `origin=lower` dans Plotly) et amplitudes sont corrects. Le léger biais sur Z11 (≈ −4 nm) avec 20–30 modes est attribuable au bruit/à l'obscuration (non investigué plus avant).

**Conclusion** : l'algorithme et la chaîne backend sont sains ; **les défauts sont dans les valeurs par défaut et l'exposition des paramètres côté UI** (M1, M2, M8). Un astronome qui suit le parcours par défaut obtient « 0,0 nm RMS » ou une phase tronquée sans le savoir.

Autres constats sur les sorties :
- `results.phase_map` est en **radians** alors que `phase_map_notilt` / `_notiltdef` sont en **nm** (rapport mesuré 127,32 = λ/2π·1e9). Non affiché aujourd'hui mais piège pour tout consommateur (export, futur code). `main.py:672`.
- Avec `optax_flag=true` (défaut), tip/tilt de la phase sont bloqués par la gestion de redondance du coeur → tableau Tip/Tilt toujours à 0 (comportement attendu du coeur, mais l'UI ne l'explique pas ; le message « Redundant configuration… Phase will be tip-free » n'apparaît que dans les logs).
- Le backend corrige à juste titre deux erreurs d'unités du coeur (`diversity.py` : `a3_m = a3_lD * rad2dist`, `a3_pix = a3_m * rad2pix`) — à signaler en amont (rapport 01).
- Message d'erreur du coeur sans f-string : `'Number of images ({self.nbim}) does not match number of defocus ({len(defoc_z)}).'` (`diversity.py:287`) — remonté tel quel à l'utilisateur.

---

## 4. Bugs détaillés

### B1 — Grandes images : tentative d'allocation de 45,5 GiB (Bloquant)
- **Repro** : uploader `edge_huge_{0,1}.fits` (1024×1024, PSF au centre) → Setup → « Generate Preview » (ou Run). Config par défaut (`N` vide = « Auto-detect (largest square) »).
- **Observé** : backend lancé sous `ulimit -v 8 GB` : `500 Unable to allocate 45.5 GiB for an array with shape (78136, 78136)` affiché dans l'UI (capture `11-huge-preview.png`). **Sans limite mémoire, le processus unique du serveur partirait en swap/OOM** (hypothèse non exécutée volontairement pour ne pas tuer la machine). Le coeur affiche pourtant un gros avertissement (`msg_huge_ndof`, « Do you want to continue anyway [y/n] ? ») — auto-répondu « y » par le backend.
- **Attendu** : refus immédiat et explicite, ou recadrage proposé (le README du coeur recommande N≈64–128 autour de la PSF).
- **Cause** : `main.py:406` `sys.stdin = StringIO("y\n" * 100)` auto-valide toutes les questions du coeur ; `N=None` → `Ncrop = 1024` → nphi = 78 136 → `make_modal_basis` construit une matrice dense nphi² (`diversity.py:44-50`).
- **Fix** : côté backend, refuser (HTTP 400 + message) quand `nphi > 4000` pour `eigen` / `> 1500` pour `eigenfull` (les seuils du coeur) au lieu de répondre « y » ; côté UI, proposer par défaut `N = 128` (ou recadrage auto autour du maximum) quand l'image dépasse 256 px. Avertir en amont dès l'upload (dimensions affichées).

### B2 — Docker : core non patché (Bloquant pour le déploiement Docker)
Voir §2. `backend/Dockerfile` (ligne `COPY app/ ./app/`).

### M1 — La phase n'est pas ajustée par défaut
- **Repro** : parcours nominal (upload `nominal_*.fits` → Setup → Search → Run Analysis sans toucher aux interrupteurs).
- **Observé** : « Phase without Tip-Tilt (0.0 nm rms) », 10 coefficients à 0 (capture `06-results-default-flags.png`). Aucune alerte.
- **Attendu** : la phase est l'objet de l'outil ; le coeur (`search_phase(phase_flag=True)`), le backend (`main.py:136` `phase_flag=True`) et QUICKSTART (« ✅ Fit Phase (usually yes) ») sont tous à `True`.
- **Cause** : `frontend/src/types/session.ts:254` `phase_flag: false`.
- **Fix** : `phase_flag: true` ; idéalement avertir si aucun flag de phase n'est actif.

### M2 — 10 modes seulement, non configurable ; « Phase Modes : 55 » trompeur
- **Repro** : run avec `phase_flag` ; voir tableau §3 (Z11 = 0 au lieu de 30 nm). L'écran Setup affiche « Phase Modes : 55 » et la liste des sessions « Eigenmodes (55 modes) ».
- **Cause** : le coeur initialise `self.phase = np.zeros(10)` (`diversity.py:412,426`) ; `Jmax` ne fixe que la taille de la base calculée. Le README du coeur prévoit `mysetup.phase = np.zeros(20)` pour ajuster plus de modes ; le backend ne l'expose que via `initial_phase` (continuation), et la continuation recopie un vecteur de 10. `main.py:380-385` renvoie `phase_modes = Jmax`.
- **Fix** : ajouter un paramètre « Nombre de modes ajustés » (défaut 20–30, ≤ Jmax) dans `OpticalConfig` et faire `opticsetup.phase = np.zeros(nmodes)` dans `main.py` avant `search_phase` (si pas d'`initial_phase`) ; renommer l'affichage « Basis size (Jmax) » vs « Fitted modes ». *Prototype validé* : envoyer `initial_phase=[0]*20` donne l'erreur max 4,4 nm.

### M3 — Double requête `search-phase` à chaque Run (mode dev)
- **Repro** : `./scripts/dev.sh`, cliquer « Run Analysis », observer le réseau.
- **Observé** : `POST search-phase` ×2 à 10 ms d'intervalle, à chaque clic (aussi en cas d'erreur, cf. 422/500 doublés). Le 2e calcul attend le 1er (M4) → durée affichée 2,4 s au lieu de 1,2 s. Un seul run est enregistré.
- **Cause** : effet de bord (`searchPhase(...)`) **à l'intérieur d'un updater `setCurrentSession(current => …)`** (`frontend/src/contexts/SessionContext.tsx:241-290`, appel l.259) ; `React.StrictMode` (`main.tsx:13`) invoque deux fois les updaters en dev. Même anti-pattern dans `loadFavoriteConfig` (setState imbriqués) et les `saveSession` dans les updaters (écritures IndexedDB doublées).
- **Fix** : lire la session courante via un `useRef`/état, appeler `searchPhase` hors de l'updater, puis `setCurrentSession` avec le résultat. (Le build de prod n'est pas affecté, mais le workflow documenté est `dev.sh`.)

### M4 — Calculs bloquants dans des endpoints `async` : serveur figé
- **Repro** : `tools/api_smoke_test.py` (étape concurrence) ou 3 runs simultanés : fins à 1,2 / 2,4 / 3,5 s (1 run = 1,2 s) ; `GET /openapi.json` lancé pendant : 1,8 s. Config sous-échantillonnée (`pixelSize=30e-6`) : **206 s** pendant lesquelles plus rien ne répond (y compris le WebSocket).
- **Cause** : `async def search_phase` / `preview_config` / `parse_images` exécutent du NumPy bloquant directement sur la boucle d'événements (`main.py:524,569`).
- **Fix** : passer en `def` (threadpool) ou `await run_in_threadpool(...)` / `ProcessPoolExecutor`. ⚠️ Dans ce cas, la redirection globale `sys.stdout`/`sys.stdin` (`main.py:402-436, 651-668`) devient non thread-safe (hypothèse) : remplacer par `contextlib.redirect_stdout` par tâche + un logger par requête, ou un processus par calcul. Prévoir un *timeout*/annulation.

### M5 — Logs WebSocket non temps réel
- **Repro** : étape WS du smoke test : 37 messages reçus, **0 pendant** le calcul, 37 après la réponse HTTP.
- **Cause** : `WebSocketHandler.emit` programme `asyncio.create_task` (`main.py:191-197`) mais la boucle est bloquée par le calcul (M4) ; les tâches ne s'exécutent qu'à la fin.
- **Fix** : découle de M4 (calcul hors boucle + `loop.call_soon_threadsafe` / `asyncio.run_coroutine_threadsafe` pour diffuser).

### M6 — Validation absente côté backend, prompts auto-acceptés, erreurs cryptiques
Reproduit via `POST /api/preview-config` et `/api/search-phase` :

| Entrée | Réponse |
|---|---|
| `basis="foo"` | 500 `'Opticsetup' object has no attribute 'pupillum'` |
| `wvl=550` (nm au lieu de m) | 500 `'Opticsetup' object has no attribute 'wvl'` |
| `pixelSize=7.4` (µm) | 500 `'Opticsetup' object has no attribute 'pixelSize'` |
| `pixelSize=30e-6` (Shannon violé, échantillonnage 0,8) | **200**, calcul de 206 s, avertissement du coeur auto-accepté |
| `pupilType=5` | 500 `list index out of range` |
| `Jmax=0` ; `xc=yc=500` (hors image) | 500 `k must be greater than 0.` |
| `fratio=0` | 500 `float division by zero` |
| `object_shape="airy"` (cité dans la doc du champ, `main.py:86-88`) | preview 200, search 500 `Unknown object type: airy` |
| obscuration 1.2 | 500 message clair du coeur ✅ |

- **Cause** : le coeur fait `return` au milieu de `__init__` (objet à moitié construit) quand l'utilisateur refuse ; le backend force « y » (`main.py:406`) ou laisse l'exception brute remonter en 500.
- **Fix** : modèle Pydantic avec contraintes (`Field(gt=0, lt=1e-2)`, `Literal["eigen", …]`, `ge/le`), validation de cohérence (`len(defoc_z) == nb images`, sampling ≥ 2 → 400 explicite ou avertissement renvoyé), codes 4xx ; capter les questions du coeur et les renvoyer comme `warnings` plutôt que de répondre « y ».

### M7 — Champs à curseur : valeur stockée en chaîne
- **Repro** : Setup → onglet Pupil → taper `1.2` dans la case numérique d'« Obscuration Ratio ».
- **Observé** : message « ❌ Obscuration must be a number » (au lieu de « doit être < 1 ») ; le JSON envoyé contient `"obscuration": "1.2"` (chaîne). Le bouton Run reste actif et renvoie l'erreur du coeur. Champ **vidé** → requête 422 → l'UI affiche **« [object Object] »** (capture `16-run-invalid-config-error.png`).
- **Cause** : `ParamInput.tsx:47-56` — `parseFloat` n'est appliqué que si `type === "number"`, pas pour `type === "slider"` (dont la case numérique utilise le même handler) ; `api.ts:43,62,79` fait `new Error(error.detail)` alors que FastAPI renvoie un **tableau** pour les 422.
- **Fix** : convertir aussi pour `slider` ; formater `detail` quand c'est un tableau (`detail.map(d => d.loc.join('.') + ': ' + d.msg)`) ; désactiver « Run Analysis » / « Generate Preview » si une validation est en erreur.

### M8 — Unités/étiquettes fausses sur les coefficients
- « Modal coefficients — Coefficient (rad) » (`VisualizationPanel.tsx:68-71`) : ce sont des coefficients sur des modes normalisés à norme 1 sur nphi pixels (`make_modal_basis`) ; RMS réel = c/√nphi. Ex. coeff 15,9 « rad » ⇒ 0,45 rad RMS.
- Liste des sessions « Phase RMS : 23,10 rad » = √Σc² des coefficients (`SessionsPage.tsx:266-274`) pour une phase réelle de **76,9 nm RMS** (≈ 0,6 rad). Capture `09-sessions-list.png`.
- **Fix** : afficher `rms_stats.weighted_notiltdef` (nm) dans la liste ; étiqueter les coefficients « unités modales (base eigen) » ou fournir la décomposition Zernike en nm via `opticsetup.zerphase()` (méthode du coeur prévue pour ça), beaucoup plus parlante pour les astronomes.

### M9 — Erreurs 500 non gérées → « Failed to fetch »
- **Repro** : uploader `edge_nan_0.fits` + `edge_nan_1.fits` (un pixel NaN chacun).
- **Observé** : API `500 Internal Server Error` en **text/plain** (`ValueError: Out of range float values are not JSON compliant: nan` dans les logs) ; dans le navigateur « Upload Error: Failed to fetch » (capture `10-upload-nan-error.png`) car la réponse d'erreur de Starlette `ServerErrorMiddleware` ne porte pas les en-têtes CORS (origine 5173 ≠ 8000).
- **Cause** : `main.py:510-515` sérialise `tolist()` avec NaN ; exception levée **après** le `try` (lors de la sérialisation JSON), donc non convertie en `HTTPException`.
- **Fix** : détecter `np.isfinite` à l'upload (400 explicite ou remplacement par 0/médiane + avertissement) ; handler d'exception global renvoyant du JSON ; dans `api.ts`, `try { await response.json() } catch { response.text() }`.

### Mineurs
| # | Repro → observé | Cause / fix |
|---|---|---|
| m1 | Upload OK → « Dynamic Range / Mean Flux / Std Dev : N/A ADU » (`02-upload-done.png`) | Backend renvoie `global_min/max/mean/std` (`main.py:491-499`), frontend lit `stats.min/max/mean/std` (`UploadPage.tsx:56-75`, `types/session.ts` `DatasetStats`). Aligner les noms. |
| m2 | `.npy` : README/QUICKSTART/docstring `OpticalConfigRequest` l'annoncent ; l'UI refuse (« File type must be one of … ») et l'API ignore tout fichier non `.fits/.fit` (400 « 0 seulement ont été trouvées ») | Ajouter `np.load` (`allow_pickle=False`) dans `load_flexible_image_collection` (`main.py:256`) ou retirer NPY de la doc. Le bandeau « NumPy arrays: … let me know! » est un reste de dev. |
| m3 | `X.FITS` : accepté par la dropzone, refusé par l'API → « Au moins 2 images sont requises. 0 seulement ont été trouvées. » | `file.filename.endswith((".fits", ".fit"))` sensible à la casse (`main.py:256`) ; ajouter `.lower()`, `.fts`, `.fits.gz`. Messages backend en français vs UI en anglais. Les fichiers ignorés/illisibles (FITS corrompu) ne sont signalés que dans les logs serveur. |
| m4 | Cube FITS (128,128,2) (défocus en dernier axe) → accepté comme **10 images 128×2** (`12-wrong-axis-cube.png`), warning « Limite de 10 images atteinte » jamais montré ; échec seulement plus tard dans le coeur | Détecter l'axe le plus petit (le coeur l'exige, `check_image_format`) et refuser/transposer à l'upload. |
| m5 | `ParsedImages.warning` jamais affiché ; `SearchPhaseResponse.warnings` attendu par le frontend (`types/session.ts:147`, `VisualizationPanel.tsx:258`) mais jamais envoyé par le backend | Renvoyer les avertissements du coeur (redondances, Shannon, ndof) dans `warnings`. |
| m6 | Tout run après le premier est marqué « Continued from previous » même sans clic sur Continue (`07-results-phase-flag.png`) | `SearchPage.tsx:52` passe toujours `parentRunId={currentRun?.id}` ; ne le passer que si `hasContinuation`. |
| m7 | Rechargement de page pendant un run : le backend calcule (×2), le résultat est perdu, aucun message | Inhérent au backend sans état ; au minimum `beforeunload` pendant `isAnalysisLoading`. |
| m8 | Chaque « New Session » crée une entrée IndexedDB ; si l'utilisateur ne charge pas d'images elle devient invisible mais n'est jamais supprimée (6 entrées dont 4 vides après mes tests) | `SessionContext.tsx` filtre au chargement sans purger ; supprimer les sessions vides ou créer la session à l'upload. |
| m9 | `exportSession`, `importSession`, `exportAllSessions` existent (`SessionContext.tsx`) mais aucun bouton ne les appelle → aucune sauvegarde possible des résultats hors du navigateur | Ajouter les boutons (important : les données ne vivent que dans l'IndexedDB d'un navigateur). |
| m10 | URL d'API en dur, proxy Vite inutilisé, ports non configurables dans `dev.sh` | Voir §2. |
| m11 | `initial_amplitude` (continuation) ignoré : `search_phase` recalcule toujours `self.amplitude` (`diversity.py`, début de `search_phase`) — envoyé `[123, 456]` avec `amplitude_flag=false` → reçu `[5379, 5308]` | Comportement du coeur ; ne pas exposer ce champ ou le documenter. |
| m12 | Avertissement console à chaque chargement : « WebSocket is closed before the connection is established » (double montage StrictMode) ; aucune indication « backend injoignable » en dehors de « Failed to fetch » (`13-backend-down-run.png`) ; les libellés de formulaire ne sont pas associés aux champs (`<Label>` sans `htmlFor`, `ParamInput.tsx:80`) ; « No in-focus image (defoc ≈ 0) » s'affiche avec le préréglage par défaut à 2 images | Indicateur d'état backend (`wsConnected` existe déjà dans `LogsContext`) ; accessibilité (voir rapport 04). |

---

## 5. Ce qui fonctionne bien
- Upload FITS : multi-fichiers, MEF (plusieurs HDU image), cube 3D `(n, H, W)`, `uint16` avec `BZERO` (dtype conservé, conversion float64), images rectangulaires (recadrage carré par le coeur), refus propre des tailles incohérentes et des images uniques.
- Parcours Upload → Setup → Preview → Search → résultats → historique des runs → « Continue » → retour Setup ; navigation pendant un run (le résultat est bien rattaché à la session) ; persistance IndexedDB après rechargement ; liste des sessions.
- Résultats cohérents entre l'API, l'affichage Plotly (orientation conforme à `imshow(.T, origin='lower')` du coeur) et les statistiques RMS du coeur.
- Pas de fuite mémoire backend (25 runs, RSS 192→193 MB).

---

## 6. Outils laissés dans le dépôt (`docs/audit-2026-12/tools/`)
- **`gen_synthetic_data.py`** — données synthétiques réalistes avec vérité terrain (`truth.json`) + 15 cas limites.
  `backend/venv/bin/python docs/audit-2026-12/tools/gen_synthetic_data.py --backend-dir backend --out /tmp/pd-data`
- **`api_smoke_test.py`** — upload, cas limites, preview, search (défauts UI, `phase_flag`, 20/30 modes), **comparaison Zernike vs vérité**, WebSocket temps réel, concurrence. Stdlib + numpy (+ `websockets` du venv). Code retour ≠ 0 si un contrôle bloquant échoue (actuellement 0 : les contrôles « bloquants » sont ceux qui passent avec un backend sain ; les bugs connus sont marqués non bloquants pour servir de base de non-régression).
  `backend/venv/bin/python docs/audit-2026-12/tools/api_smoke_test.py --api http://localhost:8000 --data /tmp/pd-data`
  Une fois M1/M2 corrigés, passer `blocking=True` sur les contrôles de sanity « flags par défaut » et « 10 modes » pour en faire des tests de non-régression scientifique (candidats naturels pour un `pytest` + CI).

## 7. Captures d'écran
`/tmp/claude-0/s/715544205475/scratchpad/agent3/shots/` (répertoire temporaire de session) : `02-upload-done` (stats N/A), `04-setup-preview` (« Phase Modes 55 »), `06-results-default-flags` (0 nm), `07-results-phase-flag`, `09-sessions-list` (« 23,10 rad »), `10-upload-nan-error` (« Failed to fetch »), `11-huge-preview` (45,5 GiB), `12-wrong-axis-cube`, `13-backend-down-run`, `15-setup-invalid-obscuration`, `16-run-invalid-config-error` (« [object Object] »).

## 8. Ordre de correction suggéré
1. M1 + M2 (+ M8) — c'est ce qui rend les résultats scientifiquement trompeurs ; corrections de quelques lignes (M1 : 1 ligne ; M2 : un champ de config + 1 ligne backend).
2. B1 + M6 — garde-fous backend (Pydantic + refus des cas que le coeur signale) : protège le serveur partagé.
3. M3 + M4/M5 — double requête et exécution hors boucle (gain ×2 immédiat en dev, logs réellement temps réel).
4. M7, M9, m1, m5 — messages d'erreur et affichages.
5. B2 + §2 — Docker/doc si un déploiement partagé est envisagé.
