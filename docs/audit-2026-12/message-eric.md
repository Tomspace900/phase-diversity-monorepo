**Objet : phase-diversity — quelques retours sur `diversity.py` (commit 0f0ce79)**

Salut Eric,

On a repris l'interface web autour de ton code `phase-diversity` et on l'a mise à jour avec ton dernier commit (gestion de la saturation). Ça marche bien : sur des PSF synthétiques saturées, l'erreur de front d'onde tombe de 16 nm rms à 0,1 nm rms une fois la limite fixée.

Pendant l'audit, on a relevé quelques points dans `diversity.py`. Je te les remonte plutôt que de les patcher de notre côté, pour ne pas diverger de ton dépôt. Ils sont classés du plus important au moins important.

---

**1. La base `eigen` n'est pas déterministe** (`make_modal_basis`, l. 51)

`eigsh(mat, k=Jmax)` est appelé sans vecteur de départ. ARPACK part donc d'un vecteur aléatoire, et deux appels identiques ne renvoient pas la même base. Script minimal (pupille circulaire, 1184 points, 30 modes) :

```python
import numpy as np, diversity as d
n = 40; y, x = np.mgrid[-1:1:n*1j, -1:1:n*1j]; m = (x**2 + y**2) < 1
x, y = x[m], y[m]; defoc = 2*(x**2 + y**2) - 1
B1 = d.make_modal_basis(x, y, defoc, 30)
B2 = d.make_modal_basis(x, y, defoc, 30)
s = np.sign(np.sum(B1*B2, axis=0))
print((s < 0).sum())                # -> 12 modes sur 30 changent de signe
print(np.abs(B1 - B2*s).max())      # -> 0.073 : des rotations restent même après correction des signes
```

On voit deux effets :
- **les signes changent d'un appel à l'autre** ;
- **les paires de modes dégénérés tournent** (pupille circulaire → valeurs propres doubles), donc même après avoir corrigé les signes, les bases ne coïncident pas.

Conséquences : les coefficients modaux de deux `Opticsetup` construits avec les mêmes paramètres ne sont pas comparables, et réinjecter un `phase` issu d'un setup précédent dans un nouveau donne un résultat faux. Les cartes de phase en nm, elles, sont justes, et la base Zernike n'est pas touchée.

Piste de correction : passer `v0=np.ones(nphi)` (ou un vecteur fixe) à `eigsh` pour que le calcul soit reproductible, et fixer une convention de signe, par exemple le plus grand coefficient de chaque mode positif. La rotation dans les sous-espaces dégénérés serait alors au moins stable d'un appel à l'autre. Une base canonique (lever la dégénérescence, par ex. en projetant sur cos/sin) serait plus propre, mais c'est à toi de juger si ça vaut le coup. `make_full_modal_basis` mérite probablement la même vérification.

**2. Les prompts `input()` empêchent d'utiliser le code depuis un serveur**

Les garde-fous (l. 382 : `nphi < 20` ; `let_me_stop_here()` sur `msg_high_ndof` et `msg_huge_ndof` ; contrôles Shannon et taille de pixel) passent par `input()`. Depuis l'API web on n'a pas de terminal, et le backend répond aujourd'hui « y » à tout. Résultat : les avertissements disparaissent sans que personne ne les voie, et une image de 1024² avec N automatique tente d'allouer environ 45 Go.

Ce qui nous arrangerait : un mode non interactif, par exemple un paramètre `interactive=True` par défaut. Avec `interactive=False`, le code lèverait une exception claire (ou un `warnings.warn` pour les cas non bloquants) au lieu d'appeler `input()`. Rien ne changerait pour l'usage en terminal. Si tu préfères, on peut te proposer une PR.

Petit effet de bord : quand on répond « n », `__init__` fait un `return` silencieux et l'objet reste à moitié construit. On obtient ensuite des erreurs du type `'Opticsetup' object has no attribute 'wvl'`.

**3. Conversion du tilt en m et en pixels** (`search_phase`, l. 1235-1236)

```python
a3_m   = a3_lD * self.rad2dist   # pour le tip : a2_m = ttf[0] * self.rad2dist
a3_pix = a3_m * self.rad2pix     # pour le tip : a2_pix = ttf[0] * self.rad2pix
```

Pour le tilt, la conversion part de `a3_lD` (déjà en λ/D) au lieu de `ttf[1]`, puis `a3_pix` repart de `a3_m`, donc le facteur est appliqué deux fois. Il faudrait probablement `a3_m = ttf[1] * self.rad2dist` et `a3_pix = ttf[1] * self.rad2pix`, comme pour le tip. Ça ne touche que l'affichage des logs, mais les valeurs tilt en mm et en pixels sont fausses.

**4. Message d'erreur non formaté** (l. 287)

`raise ValueError('Number of images ({self.nbim}) does not match ...')` : il manque le `f` devant la chaîne, donc l'utilisateur voit les accolades telles quelles.

**5. Questions, pas des bugs**

- `search_phase()` recalcule toujours `self.amplitude` (l. 1150-1162). On ne peut donc pas repartir d'une amplitude ajustée lors d'un run précédent. C'est voulu ? Un paramètre pour garder la valeur courante nous servirait pour enchaîner des runs.
- `test/test.py` utilise des paramètres qui n'existent plus et ne tourne pas en l'état.
- On a bien vu dans le README que `mysetup.phase = np.zeros(20)` permet d'ajuster plus de 10 modes. L'interface ne l'exposait pas, c'est corrigé de notre côté.

---

On a un générateur de données synthétiques et un test « phase injectée → phase retrouvée » qui pourraient te servir de tests de non-régression. Je peux te les envoyer.

Merci !
Thomas
