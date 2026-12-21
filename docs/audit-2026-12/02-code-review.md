# Audit 2026-12 — 02 · Revue de code générale

- **Périmètre** : monorepo au commit `6ebb8fb` (déc. 2025), sous-module `backend/app/core` épinglé à `e07a5ac` (upstream E. Gendron). Le code a été lu à partir d'une copie extraite (`git archive`), pas de l'arbre de travail : un autre agent est en train de modifier le dépôt.
- **Méthode** : lecture complète de `backend/app/main.py` (866 l.) et du cœur `diversity.py`, puis des contextes, de l'API et des composants de tracé du frontend. Pour vérifier :
  - backend lancé (venv Python 3.13, `requirements.txt` tel quel) avec des PSF synthétiques générées par `compute_psfs` à partir d'une phase connue ;
  - sondes `TestClient` sur les cas limites ;
  - côté frontend : `npm ci`, `tsc`, `eslint`, `vite build`, `npm audit`, `npm outdated`, `pip-audit`, `pip index versions` ;
  - un test React/jsdom pour confirmer le double appel en StrictMode.
- **Légende** : **[V]** = vérifié en exécutant du code, **[L]** = constaté à la lecture du code (forte confiance), **[I]** = inféré, à confirmer.
- **Sévérités** : **Critique** · **Important** · **Mineur** · **Nit**.

> Côté positif : l'aller-retour scientifique de bout en bout fonctionne. Sur des données synthétiques (2 images 64×64, phase vraie `a[3]=0.8, a[5]=-0.5` rad), l'API renvoie `0.801 / -0.501` **[V]**. `tsc` et `eslint` passent sans erreur **[V]**, et le build Vite réussit **[V]**. Les points ci-dessous portent donc sur la robustesse, sur la cohérence de l'affichage et sur la maintenabilité, pas sur l'algorithme lui-même.

---

## Top 10 (par ordre de priorité)

| # | Sév. | Constat | Réf. | Statut |
|---|---|---|---|---|
| 1 | Critique | Les endpoints de calcul sont `async def` mais exécutent du CPU bloquant : l'event loop est gelé, toute autre requête attend, et les logs « temps réel » arrivent tous d'un coup à la fin | `main.py:524-525`, `569-570`, `189-197` | [V] |
| 2 | Critique | L'orientation des images est incohérente d'une vue à l'autre : cartes de phase Plotly retournées verticalement par rapport à la vignette pupille et aux figures du cœur ; vue Upload transposée par rapport à la vue Résultats | `plotUtils.ts:103-110, 213-217`, `ImageComparisonGrid.tsx:21`, `ImagePlotGrid.tsx:18,39`, `main.py:355` | [L] (rendu à confirmer visuellement) |
| 3 | Critique | `runAnalysis` lance `searchPhase()` depuis un updater `setState` : en StrictMode (le mode dev, qui est le mode d'usage documenté) **chaque run est calculé deux fois** | `SessionContext.tsx:245-293`, `main.tsx:13` | [V] (jsdom) |
| 4 | Important | La continuation de run est piégée : `initial_amplitude` est ignorée (le cœur l'écrase), et `initial_phase` est réinterprétée sans contrôle si la pupille, N ou la base ont changé | `main.py:631-633`, `597-601`, `diversity.py:1110-1113` | [V] |
| 5 | Important | Stale closure : « Add/Remove spider arm » appelle `updateConfig` deux fois avec la même `config` périmée, si bien que seul `spiderOffset` change et que le bras n'est jamais ajouté | `SetupConfig.tsx:78-89`, `SetupPage.tsx:239-246` | [L] |
| 6 | Important | Contrat front/back désynchronisé : `stats.min/max/mean/std` contre `global_*` (la page Upload affiche NaN/undefined), `warnings` n'est jamais envoyé, et les erreurs 422/500 non-JSON deviennent « [object Object] » ou une SyntaxError | `types/session.ts:2-10,147`, `UploadPage.tsx:56-70`, `main.py:491-499`, `api.ts:41-44` | [V] backend / [L] front |
| 7 | Important | Le déploiement hors localhost est cassé : `VITE_API_URL` retombe sur `http://localhost:8000` même si elle est vide, le Dockerfile backend ne patche pas le sous-module, le healthcheck appelle `curl` (absent de l'image), Python 3.10 et Node 18 sont EOL | `api.ts:8`, `backend/Dockerfile`, `docker-compose.yml:20`, `frontend/Dockerfile` | [L] |
| 8 | Important | Dépendances vulnérables : Vite 6.3.6 (critique, dont une RCE quand le serveur dev est exposé, or `host: true` l'expose), Starlette 0.41.3, python-multipart 0.0.18, Pillow 10.4.0, plotly.js 2.x, lodash (inutilisé) | `vite.config.ts:16`, `requirements.txt`, `package.json` | [V] (`npm audit`, `pip-audit`) |
| 9 | Important | Le cœur est interactif (`input()`) et peut sortir de `__init__` en plein milieu par un `return` : le stdin simulé répond « y » à tout, d'où des 500 cryptiques (`no attribute 'wvl'`, `'pupillum'`) et des calculs très longs acceptés en silence | `main.py:398-436`, `diversity.py:320-460`, `utilib.py:91` | [V] |
| 10 | Important | Persistance : chaque frappe dans un champ réécrit la session entière (images + tous les runs) dans IndexedDB, chaque run stocke trois cubes complets en `number[][][]`, et un champ vidé stocke `""` à la place d'un nombre | `SessionContext.tsx:181-199`, `ParamInput.tsx:47-57` | [L] |

---

## 1. Bugs de correction

### 1.1 Backend

**[Critique] B1 — Calcul bloquant dans des handlers `async` ; logs WebSocket non temps réel.** [V]
`preview_config` et `search_phase` sont déclarés `async def` (`main.py:524-525`, `569-570`) mais appellent directement `Opticsetup(...)` et `search_phase()`, qui sont du numpy synchrone. Pendant tout le calcul l'event loop est gelé. Conséquences mesurées (script `concurrency.py`, port 8004, images 160×160, base `eigenfull`) :
- un `GET /` envoyé à +0.58 s n'est servi qu'à la fin de la recherche (+0.78 s d'attente) ;
- **les 57 messages `[CORE]` ont tous été reçus par le client WS à +1.36 s, au moment exact où la réponse HTTP arrive**. Le `WebSocketHandler.emit` fait `asyncio.create_task(...)` (`main.py:192-195`), et ces tâches ne peuvent s'exécuter qu'une fois le handler terminé. La fonctionnalité « Real-time logging » annoncée dans le README ne fonctionne donc pas.
- Une preview 256×256 en base `eigen` (nphi = 5193) prend **8.3 s** [V], pendant lesquelles le serveur ne répond à rien.

Correction : il ne suffit pas de passer en `def` (threadpool), parce que plusieurs mécanismes ne sont pas thread-safe :
- `sys.stdout`/`sys.stdin` sont remplacés globalement (`main.py:402-407`, `651-653`) ;
- `search_phase()` du cœur dessine avec `pyplot` (état global, `plt.figure(1)`, `diversity.py:1205-1240`) ;
- `asyncio.get_event_loop()` lèverait une exception dans un thread worker, et les logs seraient perdus en silence (`main.py:192-197`).

Recommandation : exécuter le calcul dans un `ProcessPoolExecutor` (1 worker suffit). Le worker capture son propre stdout et pousse les lignes dans une `multiprocessing.Queue`, qu'une tâche asyncio relaie au WebSocket. On gagne au passage la possibilité d'annuler un run (tuer le process) et l'isolation mémoire. En solution intermédiaire : `await run_in_threadpool(...)` + `asyncio.Lock` global + `loop.call_soon_threadsafe` dans le handler de logs.

**[Important] B2 — `StdoutToLogger` fragile.** [V]
- `flush()` appelle `sys.stdout.flush()` alors que `sys.stdout` *est* l'objet lui-même : **RecursionError** dès qu'un appel fait `print(..., flush=True)` (`main.py:51-52`). Le cœur ne le fait pas encore, mais il suffit d'un commit upstream pour casser le serveur.
- `write()` découpe chaque appel `write` séparément et `linebuf` n'est jamais utilisé (`main.py:44-49`). `print('Warning:', 'Zero derivatives…')` (qui existe dans `lmfit_thiebaut.py:281`) donne **deux lignes de log**, et `print(..., end='')` coupe les lignes [V].

**[Important] B3 — Le cœur interactif est piloté par un stdin simulé « y ».** [V]
`create_opticsetup_with_mocked_io` injecte `"y\n"*100` (`main.py:406`). Effets :
- tous les garde-fous du cœur (Shannon violé, nphi > 1500 en `eigenfull` avec estimation en minutes, nphi > 4000 en `eigen` avec estimation de RAM) sont **acceptés automatiquement**, et l'avertissement ne part que dans les logs WS, qui de toute façon arrivent en retard (B1) ;
- quand `__init__` fait `return` en plein milieu (base invalide, longueur d'onde > 1 cm, etc. : `diversity.py:320-336, 390-395`), l'objet reste à moitié construit et l'API renvoie un 500 incompréhensible. Constaté : `wvl=800` (saisie en nm) donne `'Opticsetup' object has no attribute 'wvl'` ; `basis="foo"` donne `no attribute 'pupillum'` [V].

Recommandation :
- valider côté API avant d'appeler le cœur, avec des contraintes Pydantic : `Literal` pour `basis` et `object_shape`, `gt/lt` pour `wvl`, `pixelSize`, `obscuration`, et `len(defoc_z) == nb images` ;
- remplacer le stdin simulé par un `input` qui **lève une exception** avec le message du cœur, renvoyée en 422 ;
- à moyen terme, proposer upstream un paramètre `interactive=False`.

**[Important] B4 — Gestion d'erreurs : tout devient 500 avec `str(e)`.** [V]
`except Exception` → 500 (`main.py:564-566`, `823-825`) : les erreurs de saisie utilisateur (ValueError du cœur, longueur de `defoc_z`) sont des 500. Un FITS contenant un NaN fait planter la sérialisation JSON (`float('nan')` n'est pas du JSON valide). La réponse est alors un **500 en texte brut « Internal Server Error »** (`parse-images`) [V], que le front ne sait pas parser (voir F4). `object_shape="airy"` (proposé dans la description `main.py:86-88` et dans le type TS) donne `Unknown object type: airy` : le cœur n'accepte que `gaussian|disk|square` [V].

**[Mineur] B5 — Parsing des fichiers.** [V]
- `.npy` n'est **pas supporté**, alors que le README l'annonce (« FITS/NPY ») : le fichier est ignoré en silence, puis on reçoit « Au moins 2 images… 0 trouvées » [V].
- Extensions sensibles à la casse : `.FITS` est refusé, `.fits.gz`/`.fz` sont ignorés [V].
- Un `file.filename` à `None` provoquerait un AttributeError (`main.py:256`).
- Les erreurs de lecture d'un fichier sont avalées (`main.py:321-324`) : l'utilisateur ne sait pas *quel* fichier a échoué.
- La détection d'incohérence de dimensions (`shape_consistent`) n'est jamais exploitée, puisque `np.array` lève une exception de toute façon.
- Les HDU de dimension 1 ou 4 sont ignorés sans avertissement.
- Aucune limite de taille.

**[Mineur] B6 — Paramètres ignorés ou incohérents.**
- `verbose` de la requête est ignoré, codé en dur à `True` (`main.py:664`) [L].
- `/api/search-phase` accepte 1 seule image (preview à 200 OK) alors que `parse-images` en exige au moins 2 [V].
- Les descriptions Pydantic indiquent les angles « in degrees » (`main.py:67,69`) alors que le cœur attend des **radians** (`diversity.py` docstring) ; le front est cohérent (radians, `PupilTab.tsx:105-141`), seule la doc OpenAPI est fausse [L].

**[Mineur] B7 — Logging / WebSocket.**
- `asyncio.create_task` sans référence conservée (`main.py:195`) : les tâches peuvent être collectées par le GC (piège documenté d'asyncio).
- `active_websockets` est modifiée pendant l'itération par une autre coroutine (`main.py:201-209` vs `856-857`).
- `logging.basicConfig` est exécuté et le handler est ajouté au root logger au moment de l'import (effets de bord à l'import, doublons possibles avec `--reload`).
- Le filtrage repose sur la sous-chaîne `"[CORE]"` dans le message.

### 1.2 Frontend

**[Critique] F1 — Effets de bord dans les updaters `setState` ⇒ double calcul en dev.** [V]
Tout `SessionContext` exécute `saveSession`, `setSessions` et surtout **`searchPhase(...)`** *à l'intérieur* du callback de `setCurrentSession(current => …)` (`SessionContext.tsx:182-198, 245-293, 300-332…`). React exécute ces updaters deux fois en StrictMode, qui est activé (`main.tsx:13`). Reproduit avec jsdom en suivant le schéma exact de `runAnalysis` (`setIsAnalysisLoading(true)` puis l'updater) : **2 appels** [V]. Comme le mode documenté (`scripts/dev.sh`) est le mode dev, chaque « Run » envoie deux `POST /api/search-phase`. Avec B1, ils s'exécutent en série : temps d'attente ×2, deux runs calculés, un seul conservé.

Autres défauts de `runAnalysis` [L] :
- si la session, les images ou la config manquent, `reject` est appelé **sans `setIsAnalysisLoading(false)`**, et le spinner reste bloqué indéfiniment (`SessionContext.tsx:246-257`) ;
- le résultat est greffé sur le snapshot `current` pris au lancement, puis `setCurrentSession(updatedSession)` : toute modification faite pendant le run (suppression d'un run, changement de config) est **écrasée**, et si l'utilisateur a changé de session entre-temps, **il y est renvoyé de force** (`:274-285`).

Recommandation : sortir les effets des updaters. Utiliser un `useReducer` pur avec les effets dans des handlers, ou plus simplement `useRef(currentSession)` puis effet → `setState(valeur)`. Écrire le run avec une mise à jour fonctionnelle *par id de session*.

**[Important] F2 — Stale closure sur les bras d'araignée.** [L]
`updateConfig(key, value)` fait `updateSessionConfig({ ...config, [key]: value })` avec la `config` du rendu courant (`SetupPage.tsx:239-246`). `addSpiderArm` enchaîne deux appels (`SetupConfig.tsx:78-81`) : le second repart de l'ancienne `config` et **annule le premier**. Résultat : `spiderOffset` s'allonge, `spiderArms` non, et le compteur « Spider Arms (n) » ne bouge pas. Même chose pour `removeSpiderArm`. Correction : `updateConfig` doit accepter un patch partiel (`updateConfig({spiderArms, spiderOffset})`) ou une fonction `cfg => cfg'`.

**[Important] F3 — Désynchronisation des types avec le backend.**
- `DatasetStats` déclare `min/max/mean/std` alors que le backend renvoie `global_min/global_max/global_mean/global_std` [V]. `UploadPage.tsx:56-70` affiche donc `NaN`/`undefined` pour « Dynamic Range », « Mean Flux » et « Std Dev ».
- `SearchPhaseResponse.warnings` (`session.ts:147`) n'est jamais produit : l'UI `VisualizationPanel.tsx:258-261` est du code mort.
- `phase_map` est **en radians** alors que tous les autres `phase_map_*` sont **en nm** (`main.py:672` vs `675-719`) : rapport mesuré 127.7 ≈ λ/2π·1e9 [V]. Le champ n'est pas encore affiché, mais c'est un piège pour qui l'affichera.
- `object_shape` est typé `string` avec le commentaire « 'airy' » alors que seules `gaussian|disk|square` sont valides.

Recommandation : générer les types TS depuis l'OpenAPI (`openapi-typescript`) et déclarer des `response_model` Pydantic côté backend.

**[Important] F4 — Gestion des erreurs HTTP.** [L]
`api.ts:41-44` fait `await response.json()` sur toute réponse non-OK. Sur un 500 en texte brut, c'est une SyntaxError qui est affichée. Sur un 422 Pydantic, `detail` est un **tableau**, et `new Error(detail)` donne « [object Object] ». Il n'y a aucun timeout ni `AbortController`, alors qu'une recherche peut durer plusieurs minutes.

**[Important] F5 — Saisie numérique.** [L]
`ParamInput.handleInputChange` renvoie la **chaîne brute** quand `parseFloat` donne NaN (`ParamInput.tsx:51-54`). Les appelants castent `val as number` (`OpticsTab.tsx:27…`). Vider un champ stocke donc `wvl: ""` dans la config persistée, puis preview/run renvoient un 422, affiché « [object Object] » (F4). Les validations (`utils/validation.ts`) ne servent qu'à l'affichage : **elles ne bloquent ni la preview ni le run**.

**[Mineur] F6 — Divers state/UX.**
- `hasPupilChanged` ignore `basis`, `Jmax`, `xc`, `yc` (`configUtils.ts:9-33`), alors que `phase_modes` et `data_format` affichés en dépendent : stats de preview périmées.
- `parentRunId` vaut le run sélectionné **même sans continuation** (`SearchPage.tsx:52`, `ConfigPanel.tsx:28`) : la généalogie des runs est fausse.
- `loadFavoriteConfig` complète `defoc_z` en dupliquant la dernière valeur (`SessionContext.tsx:424-431`), ce qui donne des défocalisations identiques, donc dégénérées.
- `LogsContext` : tableau de logs non borné ; le `close` déclenché par le cleanup programme quand même une reconnexion (`LogsContext.tsx:114-125` vs `139-147`).
- `importSession` ne valide pas le contenu.
- `generateUUID` maison : préférer `crypto.randomUUID()`.

---

## 2. Risques scientifiques à la frontière

**[Critique] S1 — Orientation des images.** [L] (sémantique Plotly certaine ; rendu non capturé)
Le cœur affiche `imshow(X.T, origin='lower')` : axe 0 numpy horizontal, axe 1 vers le haut (`diversity.py:1213, 1306-1315`). Le dépôt utilise trois conventions différentes :

| Vue | Code | Horizontal | Vertical | Par rapport au cœur |
|---|---|---|---|---|
| Vignettes pupille/illumination (PNG backend) | `np.flipud(img.T)` `main.py:355` | axe 0 | axe 1 vers le **haut** | identique ✔ |
| Cartes de phase / illumination Plotly | `transpose()` + `range:[zoomMax, zoomMin]` `plotUtils.ts:213-217` | axe 0 | axe 1 vers le **bas** | **miroir vertical** ✘ |
| Comparaison PSF (résultats) | `applyFFTShift` (transpose) + `autorange:'reversed'` `ImageComparisonGrid.tsx:21` | axe 0 | axe 1 vers le bas | **miroir vertical** ✘ |
| Images uploadées | pas de transpose + `autorange:'reversed'` `plotUtils.ts:108`, `ImagePlotGrid.tsx:39` | axe 1 (x FITS) | axe 0 vers le bas | **transposée** par rapport aux résultats, et retournée par rapport à DS9 ✘ |

Conséquence : une pupille non symétrique (offset d'araignée, angle, polygone) apparaît **en miroir** entre la vignette de Setup et la carte de phase des Résultats. L'orientation d'un astigmatisme ou d'une coma lue dans l'UI ne correspond pas à celle des figures de l'algorithme de référence. Le commentaire `plotUtils.ts:196` affirme pourtant « origin='lower' ». Il faut aussi noter que la convention du cœur (axe 0 numpy horizontal) est **déjà transposée par rapport à DS9/FITS** (NAXIS1 = dernier axe numpy). C'est à valider avec les astronomes : quelle convention veulent-ils voir ? Ensuite, centraliser en **une seule fonction** (`toDisplay(img)`) et ajouter un test sur une mire asymétrique (un « F »).

**[Important] S2 — Continuation de runs.** [V]
- `initial_amplitude` est écrasée par le cœur : `search_phase()` recalcule toujours `self.amplitude` comme première estimation (`diversity.py:1110-1113`). Test : `initial_amplitude=[123,456]`, `amplitude_flag=False` → résultat `[842.6, 842.0]`. L'UI laisse croire que la continuation reprend l'amplitude.
- `initial_phase` est un vecteur de coefficients **dans une base qui dépend de la pupille, de N, de λ/f/pixel et de la base choisie**. Les modes « eigen » viennent d'une diagonalisation : leur signe et leur normalisation sont arbitraires (`diversity.py:44-56, 462-468`). Le backend l'injecte sans contrôle (`main.py:597-601`). Test : mêmes coefficients, obscuration 0 → 0.3, pas de nouveau fit, RMS 6.67 → 6.90 nm, **sans aucun avertissement** [V]. Dans la même veine, comparer les coefficients bruts de deux runs aux configurations différentes n'a pas de sens.
  Recommandation : stocker avec le run une *empreinte* des paramètres qui définissent la base, refuser ou avertir en cas de différence, et exposer plutôt une décomposition Zernike (`zerphase()` existe dans le cœur) pour comparer les runs.

**[Important] S3 — Dérive par rapport au cœur.** [L]
Le backend recopie environ 150 lignes de calcul du cœur (statistiques RMS, TT/défocus, axe optique, PSF modèles : `main.py:672-765`, commentaires « matching diversity.py lines 1164-1184 »). Cette copie a déjà divergé :
- le cœur a un bug sur le tilt (`a3_m = a3_lD * rad2dist`, `a3_pix = a3_m * rad2pix`, `diversity.py:1194-1195`) que le backend calcule correctement (`main.py:732-733`). **Les valeurs « Tilt mm / pixels » de l'UI diffèrent donc de celles imprimées dans les logs du cœur.** À signaler à E. Gendron ;
- la moindre évolution upstream (agent 1 : saturation) doit être reportée à la main.
  Recommandation : proposer upstream une méthode `Opticsetup.summary() -> dict`, ou au minimum regrouper ces calculs dans un module `app/results.py` testé contre la sortie du cœur.

**[Mineur] S4 — Conventions de données.** [V]
- `origin_images`/`model_images` sont renvoyées dans la convention **fftshiftée** du cœur (pic en (0,0) constaté). Le front refait le fftshift (`applyFFTShift`), ce qui est correct parce que `Ncrop` est toujours pair (`check_image_format`). C'est implicite et non documenté.
- Les NaN (pixels morts) ne sont pas gérés : 500 au parse (B4) ; `null` dans la requête donne un 422. Il faudrait au minimum un message clair, idéalement un masque et des poids nuls (`self.weight`).
- `dtype` : la conversion en float64 est correcte, y compris pour les entiers big-endian et BZERO (testé int16 BE).

**[Mineur] S5 — Valeurs par défaut.** `DEFAULT_SEARCH_FLAGS.phase_flag = false` (`session.ts:254`) : le premier run ne cherche pas la phase. C'est peut-être voulu (alignement d'abord), mais ce n'est pas documenté. Les presets `defoc_z` pairs n'ont pas de 0 et déclenchent toujours l'avertissement « No in-focus image », qui court-circuite le contrôle « all same sign » (`validation.ts:271-292`).

---

## 3. Architecture et maintenabilité

**[Important] A1 — Patch par sed d'un sous-module.**
`build.sh` modifie `diversity.py` en place. Conséquences :
- le sous-module est **sale en permanence** (`git status` dans `backend/app/core` montre ` M diversity.py` dans le dépôt réel) [V] ;
- `git pull` upstream entre en conflit ;
- la moindre modification upstream d'une ligne d'import (ajout d'un module, renommage comme `utils` → `utilib` récemment) casse le build ;
- le Dockerfile n'applique pas le patch (A3).

**Alternative vérifiée [V]** : sans toucher au sous-module, `MPLBACKEND=Agg` + `sys.path.insert(0, ".../core")` puis `import diversity` fonctionne sur une copie **non patchée** de `e07a5ac` (backend matplotlib = Agg). Concrètement :

```python
# backend/app/core_loader.py
import os, sys, pathlib
os.environ.setdefault("MPLBACKEND", "Agg")
sys.path.insert(0, str(pathlib.Path(__file__).parent / "core"))
import diversity as div  # noqa: E402
```

Puis supprimer `build.sh` (ou le réduire à `pip install`). Risque résiduel : collision de noms de modules génériques (`zernike`, `utilib`), faible.

**[Important] A2 — `main.py` monolithique (866 l.) et peu typé.** [L]
- Modèles, I/O FITS, capture stdout, handler WS, calculs scientifiques et endpoints sont dans un seul fichier.
- Pas de `response_model`, alors que les réponses font 2 à 20 Mo de dict libres.
- Neuf blocs `if config.initial_x is not None` quasi identiques (`main.py:597-637`).
- Code mort ou dérivant : `calculate_config_info` a deux branches identiques (`:380-383`) ; commentaires « old session-based endpoints removed » ; `import` dans les fonctions (`asyncio`, `datetime`) ; commentaires mi-FR mi-EN.
- Dépendances inutilisées : `pydantic-settings`, `python-dotenv` (backend) ; `lodash` (frontend, avec CVE haute) ; deux bibliothèques d'icônes (`lucide-react` + `@hugeicons`).

Découpage proposé : `models.py`, `io_fits.py`, `core_runner.py` (process pool + capture des logs), `results.py`, `ws.py`, `main.py` (routes uniquement).

**[Important] A3 — Docker et scripts.** [L]
- `backend/Dockerfile` : `python:3.10-slim` (Python 3.10 **EOL depuis octobre 2026**) alors que `.python-version`/`runtime.txt` indiquent 3.13. Le Dockerfile ne patche pas le sous-module : `import zernike` échoue dans le conteneur, sauf si l'arbre local a déjà été patché avant le build. `gcc/g++` sont inutiles (wheels disponibles). Image non multi-stage malgré le commentaire.
- `docker-compose.yml:20` : healthcheck `curl`, absent de l'image slim : conteneur toujours « unhealthy ». `version:` est obsolète.
- `docker-compose.dev.yml:41` monte `vite.config.js`, alors que le fichier s'appelle `vite.config.ts`.
- `frontend/Dockerfile` : `node:18-alpine` (Node 18 **EOL depuis avril 2025**).
- `api.ts:8` : `import.meta.env.VITE_API_URL || "http://localhost:8000"`. Une chaîne vide retombe sur localhost, donc **le proxy nginx `/api` et `/ws` du Dockerfile et le proxy Vite ne sont jamais utilisés**. Depuis un autre poste du labo, le navigateur appelle *son propre* `localhost:8000`. Correction : URL relative par défaut (`""`) et WS construit depuis `window.location`.
- README et QUICKSTART décrivent des fichiers absents (`.env.example`, `CLAUDE.md`, `scripts/clean.sh`, `STORAGE_PATH`, « UUID-based storage ») et un support `.npy` qui n'existe pas.
- `setup.sh` recrée le venv à chaque exécution et ne vérifie pas la version de Python.

**[Mineur] A4 — Charge réseau et stockage.** [V/L]
- Images et résultats circulent en JSON de float64 imbriqués : 4×512² représentent environ 20 Mo de JSON à **chaque** preview et à chaque run [V]. Une réponse de run 2×160² pèse 3.75 Mo [V] ; environ 15 Mo pour 4×256².
- Chaque `AnalysisRun` stocke `origin_images` (identiques à chaque run) + `model_images` + `image_differences` + cinq cartes N×N. Avec F/A10, chaque frappe re-sérialise tout cela dans IndexedDB (`saveSession` de la session complète, `SessionContext.tsx:191`).
- Pistes : ne pas renvoyer `origin_images` (le front les a déjà) ; float32 ; `Float32Array` en IndexedDB ; images stockées une fois par session ; debounce des sauvegardes de config ; cache côté serveur de la base modale (la preview et le run recalculent la même diagonalisation, 8 s à 256 px).
- Bundle JS de 5.4 Mo (1.6 Mo gzip) à cause de plotly.js complet [V]. `plotly.js-cartesian-dist-min` suffit (heatmap) et supprime au passage la CVE `maplibre-gl`.

---

## 4. Fraîcheur des dépendances (décembre 2026)

### Backend (`requirements.txt` épinglé en janvier 2025)

| Paquet | Épinglé | Dernière | Verdict |
|---|---|---|---|
| fastapi | 0.115.6 | 0.168.3 | **À monter** (entraîne Starlette) |
| starlette (transitif) | 0.41.3 | 1.11.2 | **Obligatoire** : 8 avis PYSEC (corrigés entre 0.47.2 et 1.3.1) [V pip-audit] |
| python-multipart | 0.0.18 | 0.0.37 | **Obligatoire** : 6 avis (corrigés jusqu'à 0.0.31) ; c'est lui qui parse les uploads |
| Pillow | 10.4.0 | 13.0.0 | **Obligatoire** : 9 CVE 2026 (correction 13.0.0). Usage limité aux vignettes, mais à corriger |
| python-dotenv | 1.0.1 | 1.2.4 | Avis PYSEC ; **à supprimer** (inutilisé) |
| uvicorn | 0.34.0 | 0.58.0 | Souhaitable |
| websockets | 14.1 | 17.4 | Souhaitable (déjà fourni par `uvicorn[standard]`) |
| numpy | 2.1.3 | 2.5.5 | Souhaitable ; 2.1 n'a pas de wheels Python 3.14 |
| scipy | 1.14.1 | 1.18.1 | Souhaitable |
| matplotlib | 3.9.3 | 3.11.2 | Souhaitable |
| astropy | 6.1.7 | 8.0.3 | Souhaitable (6.x hors support ; tester le parsing FITS) |
| pydantic | 2.10.3 | 2.14.4 | Souhaitable |
| pydantic-settings | 2.7.0 | 2.16.4 | **À supprimer** (inutilisé) |
| Python (Docker) | 3.10 | 3.13/3.14 | **Obligatoire** (EOL) |

Recommandation : passer à un `pyproject.toml` + lockfile (`uv lock`) plutôt qu'un `requirements.txt` épinglé à la main.

### Frontend

`npm audit` : **30 vulnérabilités (4 critiques, 16 hautes, 8 modérées, 2 basses)** [V].

| Paquet | Actuel | Dernière | Verdict |
|---|---|---|---|
| vite | 6.3.6 | 8.4.4 (correctif en 6.4.6) | **Obligatoire** : critique, dont « Network-exposed dev server permits RCE » et des lectures de fichiers arbitraires via le serveur dev. Grave ici parce que `vite.config.ts:16` fait `host: true` et que le dev server est le mode d'usage réel. Au minimum `6.4.6`, idéalement 7/8 (nécessite Node ≥ 20.19) |
| plotly.js | 2.35.3 | 4.3.1 | **Obligatoire, à terme** (critique via `maplibre-gl`, non utilisé ; correctif en version majeure) → passer à un bundle partiel |
| react-router-dom | 7.9.4 | 7.18.8 | **Obligatoire** (haute ; mineure compatible) |
| lodash | 4.17.21 | — | **À supprimer** (haute, aucun import) |
| postcss, rollup, nanoid, picomatch, minimatch, cross-spawn… | — | — | `npm audit fix` (compatible) |
| react / react-dom | 18.3.1 | 19.3.1 | Souhaitable (pas EOL, mais 19 apporte `use`, actions ; `@types/react` 19) |
| tailwindcss / @tailwindcss/vite | 4.1.17 | 4.3.5 | Souhaitable (mineure) |
| typescript | 5.9.3 | 7.1.2 | Optionnel (7 = compilateur natif Go ; tester avant) |
| eslint | 9.37 | 10.17 | Optionnel |
| @vitejs/plugin-react | 4.7.0 | 6.3.1 | Suit la montée de Vite |
| react-plotly.js, react-resizable-panels (3→4), react-dropzone (14→20), lucide-react, @hugeicons/core-free-icons (1→4) | — | — | Souhaitable, majeures à tester une par une |
| Node (Docker) | 18 | 22/24 LTS | **Obligatoire** (EOL) |

---

## 5. Sécurité (outil pour experts de confiance, contexte réseau de labo)

- **Pas de traversée de chemin ni de pickle** : le backend est sans état, n'écrit aucun fichier, et `np.load(allow_pickle=…)` n'est utilisé nulle part [L]. FITS est lu en mémoire par astropy. ✔
- **[Important]** Le serveur dev Vite est exposé sur le LAN (`host: true`) avec des CVE critiques (voir §4). C'est le premier point à corriger si l'outil tourne sur une machine du labo.
- **[Mineur]** `CORS allow_origins=["*"]` + `allow_credentials=True` (`main.py:157-163`). Il n'y a ni cookies ni authentification, donc pas de fuite de données. En revanche, n'importe quelle page web ouverte par un utilisateur peut lancer des calculs lourds sur `localhost:8000` et, combiné à B1, geler le serveur. Restreindre aux origines connues (configurable par variable d'environnement).
- **[Mineur]** Aucune limite de taille d'upload ou de corps JSON, et des calculs sans borne (nphi accepté automatiquement, B3) : un seul appel peut consommer des Go de RAM (nphi 5193 ≈ 650 Mo d'après la formule du cœur). Acceptable entre experts, mais à borner côté API (taille des images, `Jmax`, nphi max sans confirmation explicite).
- **[Nit]** `uvicorn --host 0.0.0.0` dans `dev.sh` : préférer `127.0.0.1` par défaut.

---

## 6. Tests : stratégie minimale et pragmatique

Il n'y a **aucun test** (ni pytest, ni vitest, ni CI) [L]. Proposition par ordre de rendement :

1. **Test scientifique de bout en bout (pytest, ~50 lignes, < 2 s)**. Générer des PSF avec `compute_psfs` à partir d'une phase connue, puis appeler `/api/search-phase` via `TestClient` et vérifier que les coefficients reviennent à 1 % près. C'est exactement ce que fait `tests/make_data.py` du scratch : `0.8 → 0.801` [V]. Ce test **protège les montées upstream du cœur** (mission de l'agent 1).
2. **Tests de contrat API** : statuts 4xx pour les erreurs de saisie (B3/B4), schéma de réponse (`response_model`), parse FITS (2D, cube 3D, multi-HDU, int16 BE, NaN, plus de 10 images, `.FITS`, `.fits.gz`).
3. **Test de non-régression « résumé »** : les valeurs de `results.py` (RMS, TT/défocus) comparées à celles du cœur sur un cas figé (golden JSON), pour attraper la dérive S3.
4. **Frontend (vitest, sans navigateur)** : fonctions pures `plotUtils` (fftshift et transposition sur une mire asymétrique, pour figer la convention S1), `configUtils`, `validation`, et le reducer de session après refactorisation (F1/F2).
5. **Types partagés** : générer `types/api.ts` depuis `/openapi.json` en CI, échec si diff.
6. **CI GitHub Actions** : `ruff` + `pytest` ; `tsc` + `eslint` + `vitest` + `vite build` ; `npm audit --audit-level=high` et `pip-audit` en informatif.
7. Plus tard : un smoke test Playwright (upload FITS → preview → run → présence des heatmaps).

---

## 7. Plan d'action suggéré

1. **Avant la reprise d'usage (1 à 2 jours)** :
   - B1 : process pool et logs relayés ;
   - F1/F2 : effets hors des updaters, patch de config atomique ;
   - F3/F4/F5 : contrat et erreurs ;
   - S1 : une convention d'affichage unique, validée par les astronomes ;
   - montée des dépendances « obligatoire » (Vite ≥ 6.4.6, Starlette/FastAPI, python-multipart, Pillow, react-router, suppression de lodash) ;
   - `host: true` → localhost par défaut.
2. **Court terme** :
   - A1 : `core_loader` à la place du sed ;
   - B3 : validation Pydantic, stdin qui lève une exception ;
   - S2 : empreinte de base pour la continuation, suppression de `initial_amplitude` ;
   - tests 1 à 3 et CI.
3. **Moyen terme** :
   - découpage de `main.py`, `results.py` et proposition upstream d'un `summary()` ;
   - charge utile binaire/float32 et IndexedDB allégé ;
   - Docker remis en état (Python 3.13, Node 22, URL relative) ;
   - bundle Plotly partiel ;
   - signaler à E. Gendron le bug du tilt (`diversity.py:1194-1195`) et le message `ValueError` sans `f` (`diversity.py:287`).

---

### Annexe — artefacts de vérification (hors dépôt)
Scripts dans `/tmp/claude-0/s/715544205475/scratchpad/agent2/tests/` :
- `make_data.py` : PSF synthétiques ;
- `concurrency.py` : blocage de l'event loop et arrivée des messages WS ;
- `probe.py`, `probe2.py` : cas limites, continuation, preview 256 px ;
- `strict.mjs` : double appel d'updater en StrictMode.

Copie analysée : `/tmp/claude-0/s/715544205475/scratchpad/agent2/repo` (`6ebb8fb` + core `e07a5ac`).
