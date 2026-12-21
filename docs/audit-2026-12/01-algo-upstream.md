# 01 — Algorithme upstream : détection et intégration des changements

_Audit du 2026-12-20 — agent 1 (algorithme upstream)_

## 1. Résumé

- Le sous-module `backend/app/core` (dépôt `ricogendron/phase-diversity`) était figé sur
  `e07a5ac` (2025-09-12). Upstream `main` n'a **qu'un seul commit nouveau** :
  `0f0ce79` « Add saturation management feature » (Eric Gendron, 2026-06-04).
  Vérifié par `git fetch` + `git ls-remote` : `HEAD = refs/heads/main = 0f0ce79`, pas d'autre branche.
- **Le simple bump du sous-module cassait le backend** : `/api/search-phase` répondait
  `500 Internal Server Error` (échec de sérialisation JSON, voir §3.1). Corrigé dans le même commit que le bump.
- La nouvelle fonctionnalité (seuil de saturation) est maintenant exposée **de bout en bout** :
  champ API `saturation_limit`, passage à `search_phase()`, résultat `results.saturation`,
  champ de saisie dans l'UI (page Search) et affichage des pixels exclus.
- Vérifié : test E2E réel via HTTP avec données synthétiques générées par la bibliothèque elle-même
  (§5). Sur des images saturées, l'erreur de front d'onde passe de **15.98 nm rms** (sans seuil)
  à **0.10 nm rms** (avec seuil), soit la même valeur que sur les données non saturées.
- **Bug important hors périmètre du commit upstream** (préexistant) : la base `eigen` (base par défaut)
  n'est pas déterministe d'une instance `Opticsetup` à l'autre → les coefficients modaux ne sont pas
  comparables entre runs, et la fonction « Continue » de l'UI réinjecte des coefficients dans une base
  différente (§6.1). À remonter à Eric Gendron.

## 2. Changements upstream (`e07a5ac..0f0ce79`)

Fichiers : `README.md` (+9/−2), `diversity.py` (+84/−20 environ).

| Élément | Avant | Après | Impact backend/frontend |
|---|---|---|---|
| `Opticsetup.search_phase(...)` | pas de paramètre de saturation | nouveau kwarg `saturation_limit=np.inf` (inséré **avant** `verbose`) | Le backend appelle en kwargs → pas de casse. Nouveau paramètre à exposer (fait). |
| `Opticsetup.discard_saturated_values(saturation_limit)` | — | nouvelle méthode : met `self.weight[img > limit] = 0` (crée `weight = ones` si `None`) | Appelée en interne par `search_phase`, après `estimate_snr`. Pas d'appel direct nécessaire. |
| `Opticsetup.__init__` : `self.illum` | stocké tel quel (liste Python) | `self.illum = np.array(illum)` | **Cassant** : `encode/decode_coefficients` renvoie désormais un `ndarray` → `"illum": opticsetup.illum` n'est plus sérialisable par FastAPI. Corrigé (`np.asarray(...).tolist()`). |
| `Opticsetup.mappy(contents, within=None)` | — | nouveau kwarg `masked=False` (renvoie un `np.ma.array` masqué hors pupille) | Défaut inchangé → aucun impact sur les appels du backend. Utilisé seulement dans les tracés matplotlib internes. |
| `visualize_images(p, alpha=1.0)` | — | nouveau kwarg `satlim=np.inf` : images affichées écrêtées à `satlim`, résidus = `clip(img) − clip(model)` | Le backend n'appelle pas `visualize_images` mais en reproduit le calcul des résidus → aligné (voir §4.1). |
| Tracés de fin de `search_phase` | `cmap='gray'` | idem + `interpolation=None`, carte « no TT/defoc » masquée | Backend en `matplotlib.use("Agg")` : tracés invisibles, testés sans erreur. |
| README | — | doc de `saturation_limit` (« pixels > limite → weight = 0 ») | — |

Aucune autre signature publique, valeur par défaut, nom de méthode ou valeur de retour n'a changé.
Le constructeur `Opticsetup(...)` est identique (`spiderArms`, `spiderOffset`, `basis`, `Jmax`… inchangés).

### Sémantique de la saturation (lue dans le code)

- La comparaison se fait sur `self.img`, c'est-à-dire les **images brutes recadrées** (fond de ciel/biais
  inclus, pas de soustraction). Le seuil est donc en **ADU bruts**, dans les mêmes unités que les FITS
  téléversés (après application de `BSCALE/BZERO` par astropy).
- Comparaison stricte `img > limit` ; `np.inf` (défaut) = aucun effet.
- Compatible avec `estimate_snr=True` : les poids SNR sont calculés puis les pixels saturés mis à 0.

## 3. Patches `build.sh`

`SKIP_PIP_INSTALL=1 bash backend/build.sh` sur `0f0ce79` : les 6 substitutions `sed` s'appliquent
toujours (lignes d'import inchangées upstream), vérification OK :

```
==> Patching core submodule...
   Converting imports to relative imports...
   ✅ Patches applied successfully
```

`git diff` dans le sous-module ne montre que les 8 lignes attendues (imports relatifs + `matplotlib.use("Agg")`),
et `from app.core import diversity` importe correctement ; `inspect.signature(search_phase)` montre bien
`saturation_limit=inf`. Les autres modules (`zernike`, `utilib`, `lmfit_thiebaut`, `elt_pupil_simplified`,
`long_messages`) n'importent que `numpy` → pas de patch nécessaire.

Le commit parent ne contient que le déplacement du gitlink (`e07a5ac → 0f0ce79`) ; le contenu patché par
`sed` reste uniquement dans l'arbre de travail du sous-module (non commité).

## 4. Ce qui a été implémenté

### 4.1 Backend (`backend/app/main.py`)

- `SearchPhaseRequest.saturation_limit: Optional[float]` — `None` par défaut (= pas de limite, converti en
  `np.inf` pour le cœur), `gt=0`, `allow_inf_nan=False` (une valeur négative renvoie un 422 propre).
- Passage `saturation_limit=...` à `opticsetup.search_phase(...)` + log `Saturation limit=7900: excluding [0, 11, 0] pixels per image`.
- Nouveau bloc de résultat :
  ```json
  "saturation": { "limit": 7900.0, "saturated_pixels": [0, 11, 0], "pixels_per_image": 4096 }
  ```
  (comptage sur l'image recadrée réellement utilisée par l'ajustement).
- `image_differences` : si une limite est fournie, `clip(img, ≤limit) − clip(model, ≤limit)`, comme
  `visualize_images(satlim=...)` upstream ; sinon inchangé. Sans cela, les cartes de résidus seraient
  dominées par les pixels exclus (écart de ~4300 ADU observé sur l'image focalisée).
- Correctif de compatibilité `illum` (sérialisation `tolist()`, `initial_illum` injecté en `ndarray`).

### 4.2 Frontend

- `types/session.ts` : `SearchFlags.saturation_limit: number | null` (défaut `null`),
  `PhaseResults.saturation?` (optionnel → les anciens runs stockés en IndexedDB restent lisibles).
- `api.ts` : `SearchPhaseRequest.saturation_limit?`. Le champ part automatiquement via `...flags`.
- `utils/validation.ts` : `validateSaturationLimit()` (même structure `ValidationResult` que les autres) :
  erreur si ≤ 0 / non numérique ; texte d'aide avec le **nombre et le % de pixels qui seront exclus**
  et le max des images ; avertissement si > 5 % des pixels sont exclus (probable erreur d'unité).
- `components/search/ConfigPanel.tsx` : `ParamInput` « Saturation Limit (ADU) » sous les interrupteurs,
  vide = pas de limite ; « Run Analysis » est bloqué si la valeur est invalide.
- `components/search/VisualizationPanel.tsx` (onglet Parameters) : colonne « Excluded px » par image dans
  le tableau Amplitude & Background (uniquement si une limite a été utilisée) et « Saturation limit » dans
  Analysis Info (`none` sinon).

## 5. Vérification

### 5.1 Environnement Python

venv Python **3.13.18**, `pip install -r backend/requirements.txt` : **OK sans modification**
(numpy 2.1.3, scipy 1.14.1, matplotlib 3.9.3, astropy 6.1.7, fastapi 0.115.6, pydantic 2.10.3).

### 5.2 Test E2E HTTP (uvicorn sur le port 8003)

Script : `smoke.py` (scratchpad de l'agent, non versionné). Données : 3 PSF 64×64 générées par
`Opticsetup.psf()` avec une phase connue (10 modes, 83.2 nm rms hors TT/défocus), défocus
[−2, 0, +2] mm (±1.79 rad rms), λ = 633 nm, f/20, pixel 5 µm, pic 20000 ADU, bruit 20 ADU rms,
biais 100 ADU ; puis écrêtage à 8000 ADU pour simuler un détecteur saturé (10 pixels saturés sur
l'image focalisée). Ajustement : amplitude + background + phase. Métrique : écart-type de la
différence entre la carte `phase_map_notiltdef` renvoyée et la vraie carte, sur la pupille.

| Cas | HTTP | Erreur de front d'onde | `saturation` renvoyé | max \|résidu\| par image (ADU) |
|---|---|---|---|---|
| données non saturées, sans limite | 200 | **0.10 nm rms** | `limit: null, [0,0,0]` | 81.8 / 76.4 / 67.2 |
| saturées, sans limite (comportement d'avant) | 200 | **15.98 nm rms** | `limit: null` | 391.2 / **4300.7** / 325.3 |
| saturées, `saturation_limit=7900` | 200 | **0.10 nm rms** | `limit: 7900, [0, 11, 0]` | 81.8 / 76.4 / 67.2 |
| saturées, `saturation_limit=null` | 200 | 15.98 nm rms | `limit: null` | idem cas 2 |
| saturées, limite 7900 + `estimate_snr` | 200 | 0.10 nm rms | `limit: 7900, [0, 11, 0]` | 81.8 / 76.4 / 67.2 |
| `saturation_limit=-5` | **422** | — | `"Input should be greater than 0"` | — |

Contre-épreuve sur l'**ancien** cœur `e07a5ac` : le même script passe (HTTP 200, `saturation_limit` ignoré).
Sur `0f0ce79` **sans** le correctif `illum` : HTTP 500 —
`ValueError: [TypeError('cannot convert dictionary update sequence element #0 to a sequence'), TypeError('vars() argument must have __dict__ attribute')]`
dans `fastapi/encoders.py` (exception levée hors du `try`, donc 500 brut sans `detail`).

### 5.3 Frontend

- `npm install` : OK (aucune modification de `package-lock.json`).
- `npx tsc --noEmit` : OK (0 erreur).
- `npm run lint` : OK (`--max-warnings 0`).
- `npm run build` : OK (avertissement préexistant : bundle de 5.37 MB > 500 kB).
- `prettier --check` sur les fichiers modifiés : OK.
- Test navigateur réel (Chrome headless via Playwright, backend 8003 / Vite 5176, serveurs arrêtés ensuite) :
  création de session → upload d'un cube FITS saturé → Setup → Search ; saisie `-3` → erreur rouge
  « Saturation limit must be positive » ; saisie `7900` → « 11 px (0.09%) above limit will be excluded
  (image max: 8000.00 ADU) » ; Run Analysis → onglet Parameters affiche « Excluded px » = 0 / 11 / 0
  et « Saturation limit: 7900 ADU ».

## 6. Problèmes détectés (hors commit upstream)

### 6.1 Base `eigen` non déterministe — **priorité haute**

`make_modal_basis()` utilise `scipy.sparse.linalg.eigsh(mat, k=Jmax)` **sans `v0`** : ARPACK part d'un
vecteur aléatoire, donc deux `Opticsetup` construits avec exactement la même configuration ont des modes
de signes différents (et, pour les paires de valeurs propres dégénérées, tournés). Mesuré : pour deux
instances identiques, signes des 20 colonnes = `[1, 1, 1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, -1, -1, -1, 1, 1, -1, 1]`,
écart max entre bases 0.29 ; les PSF calculées pour les mêmes coefficients diffèrent de 35 % du pic.

Conséquences dans l'application (le backend crée un `Opticsetup` neuf à chaque requête) :
- **« Continue from run »** : `initial_phase` (coefficients du run précédent) est réinjecté dans une base
  différente → le point de départ n'est pas la phase trouvée précédemment. Les cartes de phase en nm
  renvoyées sont, elles, correctes (calculées dans la même instance).
- Le tableau « Modal Coefficients » (unité affichée « rad ») n'est **pas comparable d'un run à l'autre**.
- La base `zernike` n'est pas concernée.

Correctif suggéré à upstream (1 ligne) : `eigsh(mat, k=Jmax, v0=np.ones(nphi))` + convention de signe
(p. ex. forcer le plus grand coefficient de chaque mode positif). Côté application, contournement possible
sans toucher le cœur : pour la continuation, transmettre la carte de phase et la reprojeter sur la nouvelle
base. Non implémenté ici (à décider).

### 6.2 Autres constats

- Le backend simule `stdin = "y\n" * 100` : tous les garde-fous interactifs du cœur (`let_me_stop_here`,
  p. ex. échantillonnage < Shannon, pixel > 1 mm) sont **acceptés silencieusement**. Vu pendant ce test
  (f/15 donnait un échantillonnage de 1.90). Le message n'apparaît que dans les logs.
- `UploadPage.tsx` affiche `stats.max - stats.min` alors que le backend renvoie `global_max/global_min`
  (type `DatasetStats` désynchronisé) → « Range » vide/NaN.
- `DEFAULT_SEARCH_FLAGS.phase_flag = false` (premier run sans ajustement de phase) alors que l'API a
  `phase_flag=True` par défaut : peut-être volontaire (stratégie en deux temps), à confirmer.
- `core/test/test.py` upstream est obsolète (`spiderArms_m`, `fratio_flag`… n'existent plus).
- Les interrupteurs du panneau Search (et maintenant le seuil) sont réinitialisés à chaque ouverture de
  la page ; le seuil n'est pas propagé par « Continue ».

## 7. Questions pour les astronomes

1. Quelle est la limite de saturation/linéarité des caméras utilisées (ADU) ? Les FITS contiennent-ils un
   mot-clé `SATURATE` (ou équivalent) fiable ? Les données sont-elles en entiers 16 bits avec `BZERO` ?
2. Le seuil doit-il viser la saturation stricte ou la fin du régime linéaire (p. ex. 80–90 % du full-well) ?
3. Le seuil est-il une propriété de la caméra (à mémoriser dans la configuration / les favoris) ou à
   choisir à chaque run ?
4. Utilisent-ils « Continue from run » avec la base `eigen` ? (cf. §6.1, résultats potentiellement biaisés.)
5. Faut-il visualiser les pixels exclus (masque superposé sur les images d'entrée) ?

## 8. Recommandations

1. **Remonter §6.1 à Eric Gendron** (déterminisme de `eigsh`), c'est le point le plus important scientifiquement.
2. **Pré-remplir le seuil depuis l'en-tête FITS** : `SATURATE` si présent, sinon proposer
   `2^BITPIX − 1` (+ `BZERO`) pour des entiers, en suggestion modifiable (les en-têtes sont déjà renvoyés
   dans `image_info[].header`). Non implémenté pour ne pas surconstruire sans réponse à la question 1.
3. Déplacer éventuellement `saturation_limit` dans la configuration de session (persistée, propagée par
   « Continue » et les favoris) si la réponse à la question 3 est « propriété de la caméra ».
4. Ajouter un masque des pixels exclus dans l'onglet Images (le backend peut le renvoyer à faible coût).
5. Remarque à upstream : `estimate_snr` déduit le gain de `max(img)` (500 000 e⁻ au pixel max) et
   l'amplitude initiale somme tous les pixels, y compris saturés — effet mineur mais présent.
6. Remplacer le hack `sed` de `build.sh` par un patch plus robuste (ou proposer à upstream des imports
   relatifs / un `pyproject.toml`), et ajouter un test de non-régression E2E comme `smoke.py` au dépôt.

## 9. Commits

- `[UPDATE] Bump phase-diversity core to 0f0ce79 (saturation management)` — gitlink + correctif `illum`.
- `[FEAT] Expose saturation_limit in /api/search-phase`
- `[FEAT] Add saturation limit input and display on Search page`
- `[UPDATE] Add upstream algorithm audit report (01)` — ce rapport.
