# Audit UI/UX — Phase Diversity (décembre 2026)

> Agent 4/4 — Audit fondé sur un parcours complet de l'application avec des données réalistes.
> Base : commit `6ebb8fb`. Prototype des quick wins : `docs/audit-2026-12/04-ui-quickwins.patch`
> (s'applique aussi proprement sur `421db2d`, qui contient déjà le paramètre « saturation limit »).

## 0. Méthode

- **Jeu de données synthétique** généré avec `diversity.py` lui-même (`Opticsetup` + `compute_psfs`) :
  3 PSF 128×128 à −10 / 0 / +10 mm de défocus, λ = 800 nm, f/30, pixels de 7,4 µm, obstruction de 28 %,
  base `eigen`, aberrations connues sur les modes 4 à 10 (**45,8 nm rms** sans TT/défocus), bruit de Poisson
  et fond de 100 ADU. Le run 2 (flag phase activé) retrouve **48,1 nm rms**, et le coefficient du mode 4
  vaut 8,7 (8,0 injecté) : le pipeline marche de bout en bout.
- **Parcours Playwright** (Chromium, deviceScaleFactor 2) à **1440×900** et **1920×1080**, en **clair et sombre** :
  sessions (vide/liste) → upload (vide/fichiers/terminé/erreur) → configuration (5 onglets, saisie invalide,
  aperçu) → recherche (vide, **en cours** grâce à un délai injecté, résultats, 2ᵉ run en continuation) →
  tous les onglets de résultats → logs → À propos.
  J'ai ensuite rejoué le même parcours avec le prototype pour les captures avant/après.
- Les serveurs ont tourné sur une copie isolée (ports 8002/5175), arrêtés depuis.

Captures (dans `screenshots/`, version réduite à 1440 px de large) :

| # | Fichier | Contenu |
|---|---|---|
| 1 | `01-upload-stats-avant.png` / `01-upload-stats-apres.png` | Statistiques du dataset (« N/A ADU » → valeurs) |
| 2 | `02-phase-avant.png` / `02-phase-apres.png` | Carte de phase : orientation, colormap, masque pupille |
| 3 | `03-run-en-cours-avant.png` / `03-run-en-cours-apres.png` | État « analyse en cours » |
| 4 | `04-residus-avant.png` / `04-residus-apres.png` | Observé / modèle / différence |
| 5 | `05-optics-validation-shannon.png` | Validation incohérente (λ = 5 m → « Well sampled: 20270270× ») |
| 6 | `06-reference-orientation-diversity-py.png` | Rendu matplotlib de référence (origin='lower' vs y inversé) |
| 7 | `07-sessions-phase-rms-rad.png` | « Phase RMS 2.18 rad » sur la carte de session (faux) |
| 8 | `08-phase-apres-dark.png` | Le prototype en thème sombre |

---

## 1. Constats majeurs (par ordre de gravité)

### 1.1 Exactitude scientifique de l'affichage — à traiter en premier

1. **Les cartes de phase et les images sont retournées verticalement par rapport à `diversity.py`.**
   `diversity.py` affiche `imshow(phase.T, origin='lower')` (lignes ~1213 et ~1329), alors que le front
   inverse l'axe Y : `range: [zoomMax, zoomMin]` dans `createPhaseMapLayout`, `autorange: "reversed"`
   dans `createBasicSquareLayout` et `ImageComparisonGrid`. Vérifié sur la phase injectée
   (capture 6 comparée à la capture 2 avant) : l'aberration apparaît en miroir haut/bas. Conséquence pour un
   astronome : le signe du tilt vertical et l'orientation de l'astigmatisme / de la coma sont lus à l'envers,
   et les images ne correspondent plus à DS9 (qui utilise aussi origin='lower'). **Corrigé dans le patch.**
   *À valider avec Eric Gendron ou l'agent 1 : la convention de référence reste celle du code d'origine.*
2. **Colormap de phase trompeuse.** `RdBu` + `reversescale` donne **rouge = négatif** (l'inverse de la
   convention `RdBu_r`), avec un milieu gris et une plage min/max **non centrée sur 0** : le blanc/gris ne
   correspond pas à 0 nm. Le fond hors pupille et l'obstruction centrale sont peints avec la couleur
   « ≈0 », donc la forme de la pupille disparaît. **Corrigé** : colormap divergente RdBu_r à 11 paliers,
   plage symétrique ±max|φ|, valeurs hors pupille masquées (`pupilmap`).
3. **`ColorbarLegend` place mal les graduations.** Elles sont réparties en `justify-between` alors que
   les valeurs « rondes » ne tombent pas aux extrémités, donc les étiquettes ne correspondent pas aux
   couleurs. En plus, la barre verticale dessine le minimum en haut (le bug était compensé par un
   `reversescale` dans `IlluminationPlot`). **Corrigé** (positionnement en % de la valeur, barre verticale
   qui monte vers le haut).
4. **Unités fausses sur les coefficients modaux.** La table « Modal Coefficients » affiche des `rad`, et
   la carte de session affiche « Phase RMS = √Σc²[3:] **rad** » (capture 7 : 2,18 rad ≈ 280 nm, alors que
   la vraie valeur est de 48 nm). Les modes `eigen` sont normés à 1 en norme euclidienne
   (`eigsh`), donc un coefficient vaut des rad·√nphi et non des rad rms : sur mon jeu, √Σc² = 12,7 pour
   0,36 rad rms (nphi = 1236). **Corrigé** : la session affiche le WFE en nm venant de `rms_stats`, les
   coefficients sont en « basis units » et les modes 1/2/3 sont étiquetés tip/tilt/defocus.
   *Recommandation backend (hors patch)* : exposer aussi les coefficients en nm rms par mode.
5. **Résidus (Diff) en niveaux de gris non centrés** : on ne voit ni le signe ni l'amplitude.
   **Corrigé** : divergente symétrique centrée sur 0. Effet immédiat : un résidu uniformément positif
   révèle sur mon jeu le **fond de 100 ADU non ajusté** (flag Background désactivé par défaut). Le
   diagnostic devient visible à l'œil.

### 1.2 Bugs fonctionnels visibles

6. **Statistiques d'upload à « N/A ADU »** (Dynamic Range, Mean Flux, Std Dev) : le backend renvoie
   `global_min/max/mean/std` et le front lit `min/max/mean/std`. **Corrigé côté front** (normalisation
   dans `api.ts`, compatible avec les deux formats). À aligner aussi côté backend.
7. **Validation incohérente** (capture 5) : avec λ = 5 m, le champ passe bien en erreur, mais le
   « Shannon Sampling Check » reste vert (« Well sampled: 20270270.27× »). Les contrôles croisés devraient
   être neutralisés quand une entrée est invalide.
8. **Premier run par défaut sans phase** : `DEFAULT_SEARCH_FLAGS.phase_flag = false`. Le premier run donne
   donc une carte vide « 0.0 nm rms » (cf. le run 1 de la capture 2 avant). C'est peut-être voulu (stratégie
   en deux temps : amplitude/axe optique d'abord), mais rien ne l'explique. Le run affiche maintenant « — »
   au lieu de 0,0 nm dans l'historique (patch), et il faudrait un texte d'aide (voir §3).
9. **Les flags de recherche ne sont pas mémorisés** (`useState(DEFAULT_SEARCH_FLAGS)`) : après une
   navigation ou au moment d'un « Continue », ils reviennent aux défauts. `tolerance` et `verbose` existent
   dans l'API mais ne sont pas exposés.
10. `Math.min(...array)` / `Math.max(...array)` sur des cartes N² (`IlluminationPlot`, ancien
    `PhaseMapPlot`) : risque de « Maximum call stack size exceeded » au-delà d'environ 10⁵ points
    (N = 512). Le patch le retire de `PhaseMapPlot` (`symmetricRange` itératif) ; il reste dans
    `IlluminationPlot`.
11. Les liens « API docs » de la page À propos pointent en dur vers `localhost:8000`, au lieu
    d'utiliser `VITE_API_URL`.

### 1.3 Parcours et hiérarchie de l'information

- **Points forts** : le stepper Upload → Configure → Search dans l'en-tête est clair, il désactive les
  étapes inaccessibles et la couleur d'accent change selon l'étape. Les sessions sont persistantes, la
  continuation de run est bien vue, les validations sont riches (helper text, Shannon). Le thème sombre
  est cohérent.
- **Configuration** : 5 onglets, mais rien n'indique quels onglets contiennent des champs obligatoires ou
  en erreur. Une erreur sur λ dans « Optics » reste invisible depuis « Images ». Le panneau de droite
  affiche « **Pupil configuration changed** » dès la première visite, alors que rien n'a changé. Le bouton
  « Search » reste actif même avec des paramètres invalides.
- **Saisie numérique** : les champs sont en mètres SI bruts (`0.0000074 m`, `8e-7`). La notation
  scientifique passe, mais l'affichage normalisé par le navigateur (`0.0000074`) est illisible. Un
  astronome pense en **nm / µm / mm** : il faudrait afficher et saisir dans l'unité naturelle (λ en nm,
  pixel en µm, défocus en mm) en stockant en SI. Les spinners `type=number` avec `step=1e-9` sont
  inutilisables, et les tooltips (ℹ︎) ne s'ouvrent qu'au survol de la souris.
- **Recherche** : 9 interrupteurs plats, sans regroupement ni explication (que fait « Focal Scale » ?).
  Il n'y a ni bouton **Annuler** pendant le run ni indicateur de progression. Un run de N = 256 avec
  55 modes peut durer plusieurs minutes, et l'utilisateur ne voit qu'un spinner (capture 3 avant). Les
  itérations/χ² arrivent pourtant par le websocket de logs : le patch en affiche les 6 dernières lignes
  pendant le run.
- **Logs** : le tiroir occupe presque tout l'écran et le badge rouge « 99+ » (style *error*) alarme alors
  qu'il ne s'agit que de logs normaux.
- **Comparaison de runs** : avant le patch, les cartes de run n'affichaient que la durée et les flags,
  sans aucune métrique. On ne pouvait pas répondre à « le run 3 est-il meilleur que le 2 ? » sans ouvrir
  chaque run. Le patch ajoute le WFE (nm, pondéré, hors TT/défocus) et le Δ par rapport au run précédent.
- **Presets** : il existe un gestionnaire de « favoris » de configuration (étoile dans l'en-tête), qui est
  très peu découvrable. C'est exactement la fonctionnalité « presets d'instrument » que les utilisateurs
  attendent : il faut la mettre en avant.

### 1.4 Visualisations

- Les PSF d'upload s'affichent en échelle linéaire, si bien que l'image au foyer (capture 1) est
  quasiment noire. Il faut une échelle log/asinh/puissance, comme le slider α de l'onglet Images, et
  ce dès l'upload.
- Onglet Pupil : les vignettes PNG du backend montrent une pupille minuscule dans un grand carré noir
  (pas de zoom sur `pdiam`) ; la carte d'illumination Plotly est bien zoomée, d'où une incohérence.
- Le mode-bar Plotly est désactivé partout (`displayModeBar: false`) : impossible de zoomer ou
  d'exporter un PNG d'une figure.
- Aucun export (figures, CSV, JSON, FITS). Pour un papier ou un rapport de recette instrument, c'est
  rédhibitoire. **Le patch ajoute des exports JSON (config + flags + résultats) et CSV (coefficients).**
- Le titre des cartes de phase est en violet sur fond violet pâle (contraste limite) ; le vert des
  valeurs RMS n'a pas de signification sémantique (rien n'est « bon »).

### 1.5 Accessibilité et cohérence

- `ParamInput` : `<Label>` n'est pas associé à l'input (pas de `htmlFor`/`id`) et le tooltip n'est
  accessible qu'à la souris.
- Le bouton de suppression de session est `opacity-0` jusqu'au survol, donc invisible au clavier.
  Les cartes de session sont des `div` cliquables, non focusables.
- `DialogContent` sans `Description` (avertissement Radix à chaque ouverture).
- Les emojis servent d'icônes d'état (❌ ⚠️ ℹ️ 🔍 💡) à côté des icônes Hugeicons : le rendu est
  incohérent et les lecteurs d'écran les lisent mal.
- **Langues mélangées** : l'UI est en anglais, les erreurs backend en français (« Au moins 2 images sont
  requises. 1 seulement ont été trouvées. », avec une faute d'accord), les dates sont en `fr-FR` sur la
  liste des sessions mais l'heure est en en-US sur les runs (« 6:52:42 PM »), et le code contient des
  commentaires FR et EN. Il faut choisir **une** langue d'interface (l'anglais pour une communauté
  internationale) et faire suivre le backend.
- Les couleurs d'accent par étape (vert/cyan/violet/rose/orange) et les dégradés d'en-tête sont jolis
  mais n'apportent pas d'information. On peut les simplifier.

### 1.6 Performance

- Les images (N×N×nbim) et **toutes** les images de chaque run (origin/model/diff) transitent en JSON
  `number[][][]` et sont stockées dans IndexedDB. Avec 10 images 512², chaque run pèse des dizaines de
  Mo : sérialisation lente et quota du navigateur atteint vite. Pistes : base64 Float32 ou npy binaire,
  pas de stockage des images de modèle (recalculables), ou réduction à N_affichage.
- `ImageComparisonGrid` recalcule FFT-shift + puissance α pour 3×nbim heatmaps à chaque mouvement du
  slider. Ça passe en 128², ça rame en 512² × 10. Il faudrait mémoïser et utiliser un debounce.

---

## 2. Ce que contient le patch (`04-ui-quickwins.patch`)

Le patch se limite à `frontend/src`, sans lockfile, et **ne touche pas au formulaire de configuration**
(`components/setup/*`) pour ne pas entrer en conflit avec le travail sur « saturation limit ». `tsc`,
`eslint --max-warnings 0` et `prettier --check` passent. Il s'applique sur `6ebb8fb` **et** sur
`421db2d`.

| Quick win | Fichiers | Avant/après |
|---|---|---|
| **QW1 – Orientation origin='lower'** (phase, illumination, PSF, upload) | `lib/plotUtils.ts`, `components/search/ImageComparisonGrid.tsx` | captures 2, 6 |
| **QW2 – Colormap divergente centrée sur 0, masque pupille, colorbar juste** | `lib/plotUtils.ts`, `components/search/PhaseMapPlot.tsx`, `components/common/ColorbarLegend.tsx`, `components/search/IlluminationPlot.tsx`, `ImageComparisonGrid.tsx` (résidus) | captures 2, 4, 8 |
| **QW3 – Comparaison de runs** : WFE nm + Δ dans l'historique ; WFE en nm (au lieu de « rad ») sur la carte de session ; coefficients étiquetés | `components/search/RunsHistoryPanel.tsx`, `pages/SessionsPage.tsx`, `components/search/VisualizationPanel.tsx`, `lib/exportRun.ts` | captures 2, 7 |
| **QW4 – Export reproductible** : JSON (config + flags + résultats scalaires + config_info) et CSV des coefficients | `lib/exportRun.ts` (nouveau), `VisualizationPanel.tsx` | capture 2 après (boutons JSON/CSV) |
| **QW5 – Feedback pendant le run** : 6 dernières lignes de log (itération, χ²) en `aria-live` | `VisualizationPanel.tsx` | capture 3 |
| **QW6 – Stats d'upload** (`global_*` → `min/max/mean/std`) | `api.ts` | capture 1 |

Format JSON exporté : `phase-diversity-run/v1` (session, run.id/parent, durée, warnings, `config`,
`flags`, `config_info`, `results.{phase_coefficients, rms_nm, tiptilt_defocus, defoc_z_m, focscale,
optax_*, amplitude, background, illum, object_fwhm_pix}`). Testé : le téléchargement fonctionne
(Playwright).

---

## 3. Plan priorisé

### Quick wins (< 1 h chacun)

| # | Action | Pourquoi | Fichiers | Effort |
|---|---|---|---|---|
| Q1 | ✅ Orientation origin='lower' partout (patch) | Exactitude scientifique, cohérence DS9/`diversity.py` | `lib/plotUtils.ts`, `ImageComparisonGrid.tsx` | 20 min + validation EG |
| Q2 | ✅ Colormap divergente RdBu_r symétrique + masque pupille + graduations justes (patch) | Lecture correcte du signe et de l'amplitude | voir §2 | 45 min |
| Q3 | ✅ WFE et Δ dans l'historique, WFE nm sur les sessions (patch) | Comparer les runs d'un coup d'œil | voir §2 | 30 min |
| Q4 | ✅ Export JSON/CSV (patch) | Reproductibilité, papiers | `lib/exportRun.ts` | 40 min |
| Q5 | ✅ Logs live pendant le run (patch) | Un run long ne semble plus figé | `VisualizationPanel.tsx` | 15 min |
| Q6 | ✅ Stats d'upload (patch) + aligner les clés côté backend | Bug visible dès le 1ᵉʳ écran | `api.ts`, `backend/app/main.py` | 10 min |
| Q7 | Échelle asinh/log pour les PSF d'upload (réutiliser le slider α) | L'image au foyer est noire | `components/upload/ImagePlotGrid.tsx` | 30 min |
| Q8 | Ré-activer le mode-bar Plotly (zoom + « download as PNG », `toImageButtonOptions` à scale 3) | Figures pour slides/papiers | `lib/plotUtils.ts` (`scientificPlotConfig`) | 15 min |
| Q9 | Neutraliser le Shannon check et les validations croisées si une entrée est invalide | Message contradictoire (capture 5) | `components/setup/SetupConfig.tsx` / `utils/validation.ts` | 20 min |
| Q10 | Associer label et input (`htmlFor`/`useId`), tooltip au focus (Radix Tooltip), bouton supprimer visible au focus, cartes de session en `<button>` | Accessibilité clavier | `ParamInput.tsx`, `SessionsPage.tsx` | 45 min |
| Q11 | Badge de logs neutre (pas *error*) ; tiroir à 40 % de hauteur | Ne pas alarmer pour rien | `Header.tsx`, `LogsDrawer.tsx` | 15 min |
| Q12 | Une seule langue (EN) : messages d'erreur backend, `toLocale*` cohérents | Cohérence | `backend/app/main.py`, `SessionsPage.tsx`, `RunsHistoryPanel.tsx` | 30 min |
| Q13 | Liens API de la page À propos via `VITE_API_URL` | Déploiement hors localhost | `pages/AboutPage.tsx` | 5 min |
| Q14 | Supprimer « Pupil configuration changed » à la 1ʳᵉ visite (afficher « Generate a preview ») | Faux signal | `components/setup/SetupPreview.tsx` | 10 min |

### Moyen terme (½ à 2 jours)

| # | Action | Pourquoi | Fichiers | Effort |
|---|---|---|---|---|
| M1 | **Saisie en unités naturelles** (λ en nm, pixel en µm, défocus en mm, angles en °) avec conversion SI interne et acceptation de `550e-9` / `550 nm` | La saisie en mètres bruts est la 1ʳᵉ source d'erreur probable | `ParamInput.tsx` (prop `displayUnit/scale`), onglets `components/setup/*` | 1 j — **après** l'intégration de « saturation limit » |
| M2 | **Restructurer le panneau de flags** : groupes (« Wavefront » : phase, defoc, focscale / « Image model » : amplitude, background, objsize, illum / « Geometry » : optax), descriptions courtes, presets de stratégie (« 1. Coarse: optax + amplitude », « 2. Phase », « 3. Full »), exposer `tolerance` (et un nombre max d'itérations si l'algo le permet), mémoriser les flags par session | Rendre explicite la stratégie itérative de Gendron | `ConfigPanel.tsx`, `SessionContext.tsx`, `types/session.ts` | 1 j |
| M3 | **Annulation des runs + vraie progression** (itération k, χ², Δχ² parsés depuis les logs, barre ou sparkline χ²) | Les runs longs restent pour l'instant une boîte noire | backend : run en tâche + endpoint cancel ; front : `ConfigPanel.tsx`, `VisualizationPanel.tsx`, `LogsContext.tsx` | 1,5 j |
| M4 | Onglets de config avec **badges d'état** (✓ / ⚠ / ✗) et bouton Search désactivé tant qu'une erreur bloque | Savoir ce qui manque sans ouvrir 5 onglets | `SetupConfig.tsx`, `Header.tsx` | ½ j |
| M5 | **Presets d'instrument** mis en avant : le gestionnaire de favoris passe dans la page Setup (« Load preset… »), avec import/export JSON (le même format que l'export de run) | Itérer vite sur un banc connu, partager entre collègues | `FavoritesManager.tsx`, `SetupPage.tsx` | ½ j |
| M6 | **Import d'un JSON exporté** pour recréer une session (config + flags), afin de boucler la reproductibilité | « Refaire le run de l'article » | `SessionContext.tsx`, `SessionsPage.tsx` | ½ j |
| M7 | Export **FITS** de la carte de phase (nm, en-tête WCS-free avec λ, f/D, pdiam, base) et des PSF modèle, généré côté backend | Format natif des astronomes (DS9, astropy) | `backend/app/main.py` + boutons front | 1 j |
| M8 | Panneau Pupil : vignettes zoomées sur `pdiam` ou remplacement par des heatmaps Plotly cohérentes ; métrique de résidu par image (rms(diff)/rms(obs)) | Cohérence, qualité d'ajustement chiffrée | `VisualizationPanel.tsx`, `ImageComparisonGrid.tsx` | ½ j |
| M9 | Coefficients en **nm rms par mode** côté backend + bar chart des modes (au lieu d'une table de 55 lignes) | Lecture physique directe | `backend/app/main.py`, `PhaseMapPlot.tsx` | ½ j |

### Chantiers plus larges (≥ 2 jours)

| # | Action | Pourquoi | Effort |
|---|---|---|---|
| L1 | **Vue de comparaison de runs** : 2 runs (ou plus) côte à côte, carte de différence de phase (même échelle), table des coefficients/paramètres avec Δ, superposition des courbes χ² | C'est *le* cas d'usage réel (itérer sur flags et paramètres, comparer deux nuits ou deux réglages) | 3–4 j |
| L2 | **Transport et stockage binaires** (Float32 base64/npy au lieu de `number[][][]` JSON ; pas de persistance des images modèle/diff, recalculables) + avertissement de quota IndexedDB | Tenir 10 × 512² sans geler le navigateur | 2–3 j |
| L3 | **Traitement par lots** : appliquer la même config à plusieurs jeux d'images (séquence de nuit), tableau WFE vs temps | Usage observatoire, suivi d'instrument | 4–5 j |
| L4 | **Rapport de run** (PDF/HTML) : config, figures, coefficients, warnings, version de l'algo (hash du submodule) | Traçabilité, cahier de manip | 2 j |

### À retirer ou simplifier

- **Dégradés et couleurs d'accent par étape** (`Header.tsx` `colorStyles`, cartes colorées des
  résultats) : on peut garder un seul accent et réserver la couleur aux données et aux états
  (erreur/avertissement).
- **Emojis dans les alertes et les helper texts** : à remplacer par les icônes Hugeicons déjà présentes.
- **Code commenté** dans `ConfigPanel.tsx` (« Active Flags Summary ») : à supprimer, ou à réactiver dans
  M2.
- La section « Analysis Info » ne contient qu'une ligne (la durée) : la fusionner dans l'en-tête du run.
- Valeur RMS répétée **3 fois** sur l'onglet Phase (titre de carte, StatsGrid, table). Il suffit d'un
  tableau compact raw/weighted × {full, −TT, −TT−def}.

---

## 4. Ce qui aiderait vraiment les utilisateurs (synthèse « astronome »)

1. **Pouvoir faire confiance à l'image** : orientation, signe et unités justes (Q1, Q2, §1.1-4). Le patch
   corrige l'essentiel, mais la convention doit être validée par l'auteur de l'algorithme.
2. **Comparer des runs** : la métrique dans l'historique (fait), puis une vraie vue de comparaison (L1).
3. **Reproduire et publier** : export JSON/CSV (fait), puis FITS, presets et import (M5–M7), PNG des
   figures (Q8).
4. **Itérer sans se tromper d'unité** : saisie en nm/µm/mm (M1) et stratégie de flags guidée (M2).
5. **Savoir où en est un run long, et pouvoir l'arrêter** (Q5 fait, M3).

## 5. Points à transmettre aux autres agents

- **Agent 1 (algo)** : la convention d'affichage `origin='lower'` + `.T` de `diversity.py` est désormais
  suivie par le front (patch). Les coefficients `eigen` ne sont pas en rad rms (normes unitaires
  euclidiennes) : à confirmer, ainsi que la normalisation de la base `zernike`.
- **Agent 2/3 (revue/tests)** : clés `global_*` (stats d'upload), `Math.min(...spread)` sur N²,
  flags non persistés, `tolerance`/`verbose` non exposés, Shannon check affiché OK avec des entrées
  invalides, liens `localhost:8000` en dur, erreurs backend en français.
