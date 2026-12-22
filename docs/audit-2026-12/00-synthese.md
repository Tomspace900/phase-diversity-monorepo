# Audit de reprise — décembre 2026 : synthèse et plan

Synthèse des 4 audits (agents parallèles) réalisés le 2026-12-20 sur la branche `claude/tender-pasteur-q46vyw`.

| Rapport | Sujet |
|---|---|
| [01-algo-upstream.md](01-algo-upstream.md) | Intégration du commit upstream `0f0ce79` (saturation) — **déjà implémenté et commité** |
| [02-code-review.md](02-code-review.md) | Revue de code générale |
| [03-tests-fonctionnels.md](03-tests-fonctionnels.md) | Tests fonctionnels réels (API + Playwright) |
| [04-ui-ux.md](04-ui-ux.md) + [patch](04-ui-quickwins.patch) + [captures](screenshots/) | Audit UI/UX et quick wins prototypés (patch **non appliqué**) |
| [scripts/](../../scripts/) (à l'origine `tools/`) | Générateur de données synthétiques + smoke test API (graine d'une suite de tests) |

## Verdict global

- **L'algorithme et le backend sont scientifiquement corrects** : aberrations injectées retrouvées à ±4,4 nm (agent 3), 0,8/−0,5 rad → 0,801/−0,501 (agent 2), saturation : 15,98 → 0,10 nm rms d'erreur avec la limite (agent 1).
- **Mais l'UI ne permet pas aujourd'hui d'obtenir ni de lire correctement ces résultats** : phase non ajustée par défaut, 10 modes seulement, unités fausses, images retournées verticalement.

## Constats confirmés par plusieurs agents (haute confiance)

| Constat | Agents | Fichier |
|---|---|---|
| Stats d'upload NaN/N/A (`global_*` vs `min/max`) | 1, 2, 3, 4 | `api.ts`, `UploadPage` |
| Prompts `input()` du cœur auto-acceptés → garde-fous ignorés, 500 cryptiques, risque d'allocation 45 GiB | 1, 2, 3 | `main.py:~406` |
| `phase_flag=false` par défaut → run par défaut = carte à 0 nm | 1, 3, 4 | `types/session.ts:261` |
| Affichage Plotly retourné verticalement vs `diversity.py` (`imshow(.T, origin='lower')`) — **corrigé au Lot 3** | 2 (lecture), 4 (vérifié visuellement) | `plotUtils.ts`, grilles d'images |
| Unités « rad » fausses (coefficients modaux, « Phase RMS » des sessions) | 3, 4 | `SessionsPage`, tables de coefficients |
| Endpoints `async` bloquants → serveur gelé, logs WebSocket non temps réel | 2, 3 | `main.py:524,569` |
| Double exécution des runs en dev (side-effect dans un updater `setState` + StrictMode) | 2, 3 | `SessionContext.tsx:245-293` |
| Docker cassé (pas de patch du submodule, healthcheck `curl` absent, Python 3.10/Node 18 EOL) | 2, 3 | `backend/Dockerfile`, compose |
| URL API en dur `localhost:8000` | 2, 3, 4 | `api.ts:8` |
| 30 vulnérabilités npm dont 4 critiques (Vite RCE avec `host: true`) | 2, 3 | `package.json` |

Note : agent 3 dit « signes et orientation corrects » — il parle des **coefficients renvoyés par l'API**, pas de l'affichage. Pas de contradiction avec 2/4.

## Problèmes côté algorithme upstream (à remonter à Eric Gendron, ne pas patcher localement)

1. **Base `eigen` non déterministe** (`eigsh` sans `v0`, `diversity.py:51`) : signes des modes variables d'un setup à l'autre → coefficients non comparables, « Continue from run » incohérent. Contournement possible côté backend : mettre en cache l'`Opticsetup`.
2. Calcul `a3_m`/`a3_pix` du tilt faux (`diversity.py:~1194`) ; f-string manquante `diversity.py:287` ; `core/test/test.py` obsolète.
3. `search_phase()` recalcule toujours l'amplitude → `initial_amplitude` ignorée.

## Questions pour les astronomes (bloquantes pour certaines corrections)

1. **Convention d'orientation** à l'écran : comme `diversity.py` (`origin='lower'`, transposé) ? comme DS9/FITS ? Le patch QW1 suppose `diversity.py`.
2. **Nombre de modes / stratégie** : 10 modes par défaut voulu ? Faut-il l'exposer ?
3. **Unités des coefficients** : afficher en nm rms par mode (demande un calcul backend pour la base `eigen`).
4. **Saturation** : pré-remplir depuis le mot-clé FITS `SATURATE` / BITPIX ? Valeur en ADU brut ou après soustraction du fond ?
5. Usage multi-utilisateur sur un serveur du labo ou chacun en local ? (détermine la priorité du chantier concurrence/sécurité)

### Réponses d'Eric Gendron (2026-12-20)

1. Orientation : **on s'aligne sur `diversity.py`** → appliquer QW1.
2. Modes : **10 par défaut**, l'utilisateur augmente pour affiner (déjà le comportement depuis le Lot 2).
3. Coefficients : **nm rms par mode**.
4. Saturation : valeur sur l'image brute **fond compris** (conforme à l'implémentation). Pas de mot-clé FITS fiable, ça dépend des caméras/utilisateurs → saisie manuelle, pas de pré-remplissage.
5. Déploiement (local vs serveur partagé) : **à traiter dans une discussion dédiée**.
6. Données réelles : Eric va fournir un jeu de FITS réel.
7. Base `eigen` : problème connu, pas de solution arrêtée → **recommandation à proposer dans la PR upstream**.
8. Mode non interactif (`interactive=False`) : **OK**.
9. Bugs tilt `a3_m`/`a3_pix` et f-string : **confirmés**.
10. Repartir de l'amplitude précédente : **bonne idée, à ajouter**.
11. Accès : Thomas devient **collaborateur** de `ricogendron/phase-diversity` ; la PR sera ouverte par Thomas.

## Plan priorisé

### Lot 0 — fait
- [x] Submodule → `0f0ce79`, fix `illum` ndarray (régression 500), `saturation_limit` de bout en bout (agent 1, 4 commits).

### Lot 1 — correctifs rapides, sans décision scientifique (≈ ½ journée)
- [x] Stats d'upload : le backend renvoie directement `min/max/mean/std` (au lieu de `global_*`). Les sessions déjà stockées dans IndexedDB gardent les anciennes clés (NaN jusqu'à un nouvel upload).
- [x] `phase_flag: true` par défaut (aligné sur l'API).
- [x] Unités : WFE en nm (`rms_stats.weighted_notiltdef`) dans l'historique des runs (+ Δ) et la page Sessions ; coefficients en « basis units », modes 1-3 nommés tip/tilt/defocus.
- [x] Sortir `searchPhase()` de l'updater `setState` : 1 seule requête par clic en dev (vérifié Playwright), spinner toujours libéré, run fusionné dans l'état courant.
- [x] Bouton spider arm (un seul `patchConfig` pour `spiderArms` + `spiderOffset`).
- [x] `ParamInput` : brouillon texte local, seules des valeurs numériques valides (ou `""` pour les champs `optional`) atteignent la config ; erreurs 422 formatées `champ: message`, corps non-JSON gérés ; middleware JSON 500 placé sous CORS (plus de « Failed to fetch »).
- [x] `api.ts` : URL API relative par défaut (`VITE_API_URL` prioritaire si non vide), WebSocket depuis l'origine de la page ; proxy Vite configurable (`BACKEND_URL`) et étendu à `/docs`, `/redoc`, `/openapi.json` (nginx aussi) pour les liens de la page About.
- [x] Extensions insensibles à la casse ; `.npy` supporté (`np.load(allow_pickle=False)`, 2D ou cube 3D) ; messages d'erreur d'upload en anglais.
- [x] Colormap divergente symétrique (rouge = positif) + masque hors pupille + graduations de colorbar à leur vraie valeur + résidus observé−modèle en divergente (patch QW2, **sans QW1** : orientation strictement inchangée, vérifiée en comparant les données/axes Plotly avant/après) ; export JSON/CSV (patch QW4). QW5 (logs live) non appliqué.
- [x] Nombre de modes ajustés exposé (fait au Lot 2) : champ `nb_modes` (vide = défaut du cœur, 10 modes), verrouillé sur la longueur de `initial_phase` en mode « Continue », 400 si > taille de base ou incompatible ; l'UI affiche « N modes fitted (basis size: Jmax) » au lieu de « 55 modes ». Le défaut reste 10 (décision scientifique → question à Eric).

### Lot 2 — robustesse backend (≈ 1–2 jours)
- [x] Auto-« y » remplacé : les `input()` du cœur passent par un seul point (`backend/app/core_prompts.py`, à remplacer par une option non interactive upstream si Eric en ajoute une). Sans confirmation → **409** `confirmation_required` + message du cœur, bouton « Run anyway » (`force: true`) ; avec → run + message en **warnings** (préfixé « Confirmed by the user »). Warnings du cœur (redondance tip/tilt, base modale, `phase_flag` off) renvoyés et affichés (preview + résultats). Plafond mémoire estimé (`PD_MAX_MEMORY_GB`, défaut 4, estimation ≈ 1,4× le pic mesuré) : 1024² refusé en 0,6 s (400 `memory_limit`), même avec `force`. 400 pour NaN/inf (liste des fichiers), cube sur le mauvais axe, image < 16 px, géométrie (defoc_z, centre, crop) ; bornes Pydantic sur les paramètres.
- [x] Calcul hors boucle async : un **processus** par job (`forkserver`, `backend/app/jobs.py`), `PD_MAX_JOBS=2` en parallèle, threads BLAS répartis ; logs → WebSocket en temps réel (smoke : 37 messages pendant le calcul, 0 après ; avant : 0 pendant) ; `GET /` pendant 2 calculs lourds : max 0,07 s (avant : 4,8 s). Annulation : `POST /api/jobs/{id}/cancel` + bouton Cancel (≈ 0,7–0,8 s), et job tué si le client se déconnecte. Logs live dans l'UI (patch QW5).
- [x] Patch `sed` supprimé : `backend/app/core_loader.py` (`MPLBACKEND=Agg` + `sys.path`) ; `build.sh` retire l'ancien patch s'il est présent ; submodule propre après `scripts/setup.sh` sur une copie fraîche.
- [x] Deps sécurité : npm audit 30 → 0 (Vite 8, Plotly 4, react-router 7.18, lodash retiré), pip-audit 67 avis → 0 (FastAPI 0.168 / Starlette 1.11, python-multipart 0.0.37, Pillow 13 ; python-dotenv/pydantic-settings inutilisés retirés). `host` Vite = `localhost` sauf `DEV_HOST`.
- [x] Docker : Python 3.13 / Node 22, import du cœur non patché vérifié au build, healthcheck sans curl, compose aligné sur l'API same-origin, nginx `client_max_body_size` 512m. **Non testé** (pas de démon Docker ici) : seul `docker compose config` a été validé.

**Reporté / limites connues après le Lot 2**
- Docker à tester sur une vraie machine (`docker compose up --build`).
- Le corps JSON des requêtes (images) est encore décodé dans la boucle async (≈ 0,3 s max de latence observée pendant un upload lourd) ; transport binaire au Lot 4.
- La preview ne remonte que la première question du cœur ; en mode `force`, les suivantes sont acceptées et listées en warnings.
- `typescript-eslint` épinglé `~8.73.0` (≥ 8.74 ajoute 34 avertissements `consistent-type-imports` à nettoyer).
- Bundle frontend 5,3 Mo (Plotly complet) : passer à `plotly.js-cartesian-dist` / import partiel.
- Base `eigen` non déterministe (signes de `eigsh`) : contournée au Lot 3 (`core_shims.py`), correctif upstream à proposer.
- Bug du cœur à signaler : si `wvl > 1e-2` ou `pixelSize > 1e-3` et réponse « y », `Opticsetup` ne définit jamais `self.wvl`/`self.pixelSize` → plantage ; contourné par des bornes Pydantic (422).
- L'alerte de confirmation (409) est dans le panneau de config scrollable : le bouton « Run anyway » peut être sous la ligne de flottaison.

### Lot 3 — après réponses des astronomes
- [x] **Orientation alignée sur `diversity.py`** (validé par Eric) : toutes les vues 2D affichent `imshow(A.T, origin='lower')` — axe 0 du cœur (x, `xc`, tip, `optax_x`) de gauche à droite, axe 1 (y, `yc`, tilt) de bas en haut. Avant : cartes de phase/illumination et PSF observé/modèle/résidu retournées verticalement, images d'upload en plus transposées (le survol x/y correspond maintenant à Center X / Center Y). Les vignettes PNG pupille/illumination du backend étaient déjà correctes (vérifié). Vérifié dans le code du cœur : figure 1 de `search_phase` (phases, illumination) = `imshow(A.T, origin='lower')`, figure 2 de `visualize_images` = `imshow(fftshift(img.T), origin='lower')`. Gardes : `npm test` (vitest, ajouté en devDependency) sur une mire asymétrique 8×6 à valeurs uniques passée par les helpers/layouts Plotly, et `backend/tests/test_orientation.py` qui exécute les figures du cœur (Agg), vérifie chaque panneau, rend la mire avec matplotlib pour générer/contrôler la fixture partagée, et contrôle les vignettes. Preuves (même jeu : tilt +x 300 nm + coma y 120 nm + un bras d'araignée à 60°) : `screenshots/09-orientation-avant.png`, `09-orientation-apres.png`, `09-orientation-reference-diversity-py.png`.
- [x] **Coefficients en nm rms par mode** (validé par Eric) : `results.phase_nm_rms = {weighted, raw}`, RMS sur la pupille de `phase_generator` appliqué au seul coefficient k (×λ/2π), signé comme le coefficient ; `weighted` = définition des titres des figures du cœur et du WFE de l'UI. Table des coefficients (nm rms + coefficient brut en « basis units », toujours utilisé par Continue), exports CSV/JSON (les deux définitions + colonne brute). Contrôle Σ quadratique des modes ≥ 4 vs RMS sans TT/défocus du cœur (jeu nominal) : eigen 10 modes raw 78,1755/78,1755 nm, weighted 76,91/76,90 ; eigen 30 modes raw 90,984/90,983, weighted 89,07/87,51 (poids `pupillum` < 1 sur le bord flouté → modes d'ordre élevé non orthogonaux au sens pondéré) ; zernike 10 modes raw 96,94/96,94, weighted 89,73/89,73. Modes 1-3 : légèrement différents du tableau tip/tilt/défocus du cœur (normalisation Zernike via `self.convert`), signalé dans l'UI. Base `zonal` : non applicable (`null`). Historique des runs inchangé (le WFE y est déjà en nm).
- [x] **Base `eigen` reproductible (contournement temporaire)** : `backend/app/core_shims.py`, appliqué par `core_loader` dans tous les processus, à supprimer quand la PR upstream sera fusionnée. Même matrice et mêmes appels `eigsh`/`eigh` que le cœur, avec un `v0` fixe (**pas `np.ones`** : il est dans le noyau de la matrice sans piston, `|M·1| ≈ 3e-12`), puis vecteurs propres canoniques (projection de vecteurs de référence fixes sur chaque sous-espace propre : fixe signes et rotations des paires dégénérées), puis l'orthogonalisation tip/tilt/défocus du cœur. La convention « plus grand coefficient positif » ne suffit pas : pupille symétrique → égalités exactes entre pixels opposés pour les modes impairs ; mesuré : 17 à 25 modes sur 55 encore de signe opposé entre deux `v0` aléatoires (pupille circulaire). Constat au passage : dans un **nouveau** processus, `eigsh` du cœur donne toujours la même base (graine interne d'ARPACK) ; ce sont les appels suivants du même processus qui diffèrent (écart max 0,196 entre 2 appels). Tests `backend/tests/test_core_shims.py` : mêmes valeurs propres et même sous-espace que le cœur (eigen et eigenfull), bases identiques entre appels et entre processus (écart 0 ; 1,2e-12 entre 1 et 4 threads BLAS). Même jeu dans 2 processus : coefficients et cartes identiques (écart 0) ; carte de phase vs base d'origine : écart max 4e-7 nm (10 modes) / 7e-7 nm (20 modes).
- [x] **Empreinte de base** `config_info.basis_fingerprint` (type de base, Jmax, géométrie pupille, λ, f/D, pixel, taille de calcul, nphi, version du shim) stockée avec chaque run ; « Continue » l'envoie (`initial_basis_fingerprint`) et le backend répond **409 `basis_mismatch`** avec un message clair si la base a changé (vérifié Playwright : Continue OK à setup identique ; Jmax 55→40 puis Continue → refus affiché, aucun run ajouté ; Reset → nouveau run OK). Les runs antérieurs au Lot 3 ne peuvent plus être continués (refus explicite). Sans empreinte (client API), le run passe avec un warning.
- [ ] Après merge de la PR upstream : bump du submodule, supprimer `core_shims.py` (garder une empreinte versionnée), remplacer `core_prompts.py` par `interactive=False`, exposer le redémarrage depuis l'amplitude précédente (« Continue from run »).
- [x] Logs live pendant le run (patch QW5) — fait au Lot 2.

**Reporté / limites connues après le Lot 3**
- Si `Jmax` coupe une paire de valeurs propres dégénérées (ex. Jmax = 54 sur la pupille par défaut), le sous-espace des Jmax modes n'est pas défini de façon unique, dans le cœur comme dans le shim ; le shim reste déterministe (v0 fixe) mais ce cas est à signaler à Eric (Jmax = 55 par défaut ne coupe pas de paire).
- Le message de refus (409) s'affiche dans le panneau de configuration scrollable, comme l'alerte de confirmation du Lot 2 (peut être sous la ligne de flottaison).
- Les unités « m » des largeurs/offsets de bras d'araignée dans l'onglet Pupil sont fausses (unités relatives au diamètre pour le cœur) — hors périmètre, à corriger.

### Intégration de `develop` (2026-12-21)
La branche avait été créée depuis `main` : les 4 commits de `develop` (CLAUDE.md, historique hiérarchique des runs + filtres + stats, graphe « Zernike » + mode blink, correctifs TS/ESLint) n'étaient pas inclus. Fusion par un vrai commit de merge (pas de rebase), conflits résolus en gardant les deux intentions, puis correctifs :
- **Parent d'un run** : `parent_run_id` valait le run *affiché* au moment du clic, pour *tous* les runs (même sans Continue) → l'arbre imbriquait chaque run sous le précédent. Le parent est maintenant le run injecté par Continue (`config.continued_from_run_id`, côté client, retiré de la requête, effacé par Reset). Les sessions déjà stockées gardent leurs anciens `parent_run_id` (faux).
- **Arbre** : « From #N » calculé faux (`runNumber − depth`), tri qui séparait enfants et parents (tri maintenant entre frères), WFE via `runWfeNm` (un run sans ajustement de phase était « Best RMS » à 0 nm), « χ² » renommé **résidu** (moyenne non pondérée de (observé − modèle)², ADU²), run le plus récent surligné par défaut (Continue visible).
- **Graphe des coefficients** (renommé `ModalCoefficientsChart`) : affichait les coefficients bruts étiquetés « rad » → **nm rms par mode** (`phase_nm_rms.weighted`) ; décalage d'un mode (la base `zernike` du cœur commence à Z2 : mode k = Z(k+1)) ; base `eigen` : numéros de mode seulement ; vignettes Zernike **transposées** (`meshgrid` en `xy` puis `.T`) → script corrigé (`indexing='ij'` comme `Opticsetup`), 55 PNG régénérés, noms déduits de (n, m, cos/sin) comme `zernike.zer` ; garde `backend/tests/test_zernike_modes.py`. Le graphe débordait sur le bouton du tableau (hauteur Plotly absente).
- **ConfigPanel** : le curseur de tolérance ne faisait rien tant qu'on ne cliquait pas un preset ; les presets écrasaient `nb_modes`/`saturation_limit`. **Blink** : index hors bornes au changement de run, unités ADU ; orientation identique à la grille (vérifiée vs `screenshots/09-orientation-reference-diversity-py.png`).
- `package-lock.json` régénéré (`npm install`), `npm audit` 0 ; CLAUDE.md mis à jour (core non patché, jobs, tests, ports, conventions d'affichage) sans toucher à la philosophie.
- Vérifié : tsc, lint 0 warning, prettier, build, `npm test` 11/11, tests backend 3/3 scripts, smoke API 33/35 (les 2 échecs connus « 10 modes »), Playwright (presets, tolérance envoyée, logs live, annulation, arbre #3←#1, #4←#1 avec #2 affiché, #5←#3, tri/filtres/stats, graphe eigen et zernike — Z7 ≈ 122 nm pour 120 nm de coma y injectée —, tableau nm rms, export CSV, blink).

**Questions pour le propriétaire / Eric** : seuils des conseils du ConfigPanel (WFE parent < 50 nm / > 200 nm, indépendants de λ) ; le « blink » fait défiler les images (défocus) — un blink observé ↔ modèle serait-il plus utile ? ; le résidu non pondéré inclut les pixels saturés écrêtés et ne dépend pas des poids du fit. → **répondues le 2026-12-21** (ci-dessous, 19-21).

### Réponses d'Eric Gendron (2026-12-21) et mise en œuvre

15. nm rms par mode : **on affiche le pondéré** (pondéré par l'éclairement pupillaire, le « Weighted » du cœur). → [x] déjà le cas ; libellés « Weighted RMS » / « weighted » explicites (tableau, graphe, export JSON).
16. Modes 1-3 : **la première option** (valeurs du cœur). → [x] tip/tilt/défocus affichés avec la normalisation Zernike du cœur (`self.convert * phase[0:3]`, son tableau imprimé) dans le tableau des coefficients (colonne « Normalisation »), le graphe modal (survol + note) et les exports CSV/JSON. Backend : `phase_nm_rms.per_mode` (modes 1-3 = `tiptilt_defocus_stats`, modes ≥ 4 = pondéré) ; `weighted`/`raw` gardent la projection pour tous les modes ; les anciens runs sont reconstruits côté client (`modeNmRms`). Vérifié Playwright : tableau −2,0 / 6,5 / 4,5 nm = lignes Tip/Tilt/Defocus du log live du cœur. Signe : celui du coefficient Zernike du cœur (identique à notre projection sur les jeux testés).
19. Blink : **observé ↔ modèle si c'est plus utile**. → [x] le blink alterne observé/modèle de l'image choisie (boutons Image 1..N), toutes les 500 ms, avec **une seule échelle de gris** pour les deux (zmin/zmax identiques vérifiés), à côté de la carte de différence ; orientation via les helpers `plotUtils` (inchangée).
20. Conseils « Parent run has excellent/high RMS » : **retirés, aucun sens**. → [x] supprimés (et le code mort).
21. Métrique de comparaison des runs : **le critère minimisé par `search_phase`** ; il n'est pas accessible aujourd'hui, il faut qu'il le devienne → **PR dans le dépôt du cœur** (« très bonne idée », + changer le nom du fichier — *quel fichier ? à préciser*). → [x] en attendant la PR, calcul dans un seul endroit (`compute.search_criterion`, marqué temporaire) : χ² = Σ w·(observé − modèle)² sur tous les pixels, w = `opt.weight` après la recherche (None → 1 ; 1/variance avec `estimate_snr` ; 0 au-dessus de la limite de saturation), modèle = `compute_psfs` aux coefficients finaux (mêmes recadrage/FFT que `self.img`), nfit = `manage_fitting_flags` du cœur, χ² réduit = χ²/nfree avec nfree = nb(w ≠ 0) − nfit (la valeur que lmfit imprime). Renvoyé dans `results.fit_criterion`. Frontend : le « résidu (ADU²) » non pondéré a disparu ; « χ² (fit criterion) » (réduit) dans les cartes de run (+ Δ% vs parent), le tri, les stats de session (meilleur χ², continuations améliorées > 5 %), un bloc « Fit criterion » (onglet Parameters) et l'export JSON. Anciens runs : « n/a » (aucune autre métrique substituée) ; runs ajustés avec une autre pondération (SNR / pixels exclus) : pas de Δ ni de statut.
    - **Vérification numérique** (lmfit du cœur enveloppé sans modification : chaque évaluation du modèle est enregistrée avec le `w` reçu par lmfit, puis on prend celle des coefficients renvoyés) — jeu nominal 128², base eigen 10 modes : χ² identique **au bit près** (écart relatif 0) et χ²/nfree = dernière ligne « Chi2: » imprimée par lmfit, dans les 8 cas testés : poids uniformes (χ² 2,0398e8, nfree 32752, nfit 16, réduit 6228,00), `estimate_snr` (4,1386e6, réduit 126,361), saturation 0,5×max (416 pixels exclus, nfree 32336, réduit 4575,10), `edge_sat` saturation 0,9×max (1183 exclus, réduit 6,2175e6), saturation + SNR (réduit 60,037), zernike 20 modes + focscale (nfit 27, réduit 136,929), optax off eigen/zernike. Garde : `backend/tests/test_fit_criterion.py` (64², 4 cas). Avec `estimate_snr`, le χ² réduit est proche de 1 comme prévu par le cœur (1,65 et 1,27 sur le jeu 64²) ; avec des poids uniformes il est en ADU².

**Réponses complémentaires d'Eric (2026-12-21)**
- Q21 fichier à renommer : **`lmfit_thiebaut.py`** (dans la PR upstream ; nom cible à proposer à Eric — éviter `lmfit.py`, homonyme du paquet PyPI `lmfit`). Après merge : mettre à jour `CLAUDE.md` et la docstring de `compute.search_criterion`.
- Q22 runs avec pondérations différentes : **comportement actuel OK** (pas de Δ/statut) ; un χ² à pondération commune serait idéal mais hors de portée pour l'instant.
- Q23 `estimate_snr` par défaut : **non**.

### Lot 4 — confort d'usage (selon retours)
- Saisie en unités naturelles (nm/µm/mm), presets d'instrument visibles, flags mémorisés + `tolerance` exposée, comparaison de runs côte à côte, export FITS, annulation/progression, transport binaire et allègement IndexedDB.

### Tests / CI (en parallèle du Lot 2)
- pytest « phase connue → phase retrouvée » à partir de `tools/gen_synthetic_data.py`, tests de contrat API depuis `tools/api_smoke_test.py`, ~~vitest `plotUtils` (orientation)~~ (fait au Lot 3, + `backend/tests/`), types TS générés depuis l'OpenAPI, GitHub Actions.

## Avis critique sur l'approche
- Le patch UI de l'agent 4 mélange du sûr (QW2/3/4/6) et du dépendant d'une décision (QW1 orientation, QW5 logs qui supposent un backend non bloquant) : à appliquer par morceaux, pas en bloc.
- Le vrai risque du projet n'est pas l'UI mais la **confiance dans les chiffres affichés** (unités, orientation, 10 modes, base non déterministe). Prioriser ça avant tout polish.
- Une heure avec les utilisateurs sur les 5 questions ci-dessus évitera de corriger dans le mauvais sens.
