# Design system

La référence visuelle de l'interface : couleurs, typographie, dimensions et composants, en clair et en sombre.
Validée par Thomas Gendron pour la version 2.0.0 (décembre 2026).

| Fichier | Contenu |
|---|---|
| [`foundations.html`](foundations.html) | Couleurs, typographie, lignes et formes, dimensions, échelles de données |
| [`components.html`](components.html) | Boutons, barre d'action, choix, réglages, carte de run, étiquettes, données. `components.html#dark` pour le thème sombre |
| `*.png` | Captures des mêmes pages |

**L'app fait foi.** Ces pages montrent ce que contiennent `frontend/src/index.css` (couleurs) et
`frontend/src/components/kit/` (composants) ; elles n'en sont pas la source. Quand l'un des deux change, mettre à jour
la page HTML et sa capture. Les règles d'usage sont dans `CLAUDE.md`, section « Styling ».

## Fondations

![Fondations](foundations.png)

## Composants, thème clair

![Composants, thème clair](components-light.png)

## Composants, thème sombre

![Composants, thème sombre](components-dark.png)
