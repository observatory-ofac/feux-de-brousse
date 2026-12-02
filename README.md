# Feux de brousse : tableau de bord, API et bulletins

Un site GitHub Pages qui publie, à partir des détections satellite NASA FIRMS (instrument MODIS) :

- **Un tableau de bord** : foyers par mois, intensité (FRP), carte, qualité des détections.
- **Une API de fichiers JSON** avec sa documentation interactive (OpenAPI).
- **Une page bulletin** : on choisit un pays, une année et un mois, le bulletin se compose et peut être imprimé en PDF ou copié en version courte pour un message.

Aucun serveur ni base de données : à chaque mise à jour des données, une automatisation GitHub recalcule les indicateurs et republie le site.

## Mise en ligne (une seule fois)

1. Créer un dépôt **public** sur GitHub et y envoyer le contenu de ce dossier (y compris le dossier caché `.github`).
2. Dans le dépôt : **Settings**, puis **Pages**, puis **Build and deployment**, et choisir **Source : GitHub Actions**.
3. Aller dans l'onglet **Actions** : le workflow « Valider, construire et publier » se lance à chaque envoi sur `main`. Au premier passage, attendre qu'il soit vert.
4. L'adresse du site s'affiche à la fin du workflow et dans Settings, Pages (de la forme `https://<compte>.github.io/<dépôt>/`).

## Les pages du site

| Page | Adresse relative |
|---|---|
| Tableau de bord | `/` |
| Bulletin | `/bulletin/` |
| Documentation de l'API | `/docs/` |
| Catalogue de l'API | `/api/v1/index.json` |

## Organisation du dépôt

```
data/raw/<PAYS>/modis_<ANNEE>.csv   données sources (exports FIRMS), seul endroit à modifier pour mettre à jour
data/pays.json                      code ISO3 -> nom du pays
config.json                         seuil de confiance (85), nombre de foyers dans le GeoJSON
scripts/build_api.py                valide les CSV et génère l'API (Python standard, sans dépendance)
site/                               pages du site : tableau de bord, bulletin, docs
.github/workflows/pages.yml         validation, construction et publication automatiques
_site/                              résultat construit (non versionné)
```

## Mettre à jour les données

Voir [CONTRIBUTING.md](CONTRIBUTING.md) : ajouter un fichier `modis_AAAA.csv` dans `data/raw/<PAYS>/` par pull request. Un contrôle automatique vérifie le fichier avant publication.

## L'API en bref

Les fichiers sont précalculés, sans paramètre de requête :

```
/api/v1/index.json                      catalogue : pays et années disponibles
/api/v1/<PAYS>/index.json               années d'un pays
/api/v1/<PAYS>/<ANNEE>/resume.json      chiffres clés de l'année
/api/v1/<PAYS>/<ANNEE>/mensuel.json     indicateurs mois par mois
/api/v1/<PAYS>/<ANNEE>/foyers.geojson   détections les plus intenses (SIG)
/api/v1/<PAYS>/<ANNEE>/detections.json  toutes les détections (format compact)
```

Détails, schémas et exemples dans la page `/docs/`. Les appels depuis d'autres sites sont autorisés.

## Choix de conception

- **Seuil de confiance** : les indicateurs ne comptent que les détections de confiance supérieure ou égale à 85 (réglable dans `config.json`). Le fichier `detections.json` garde toutes les détections pour appliquer un autre seuil.
- **Limites des données** : MODIS détecte des foyers d'environ 1 km, ce n'est pas une surface brûlée. La détection de nuit est moins fiable et les satellites Aqua et Terra ne passent qu'à certaines heures. Ces mises en garde figurent dans le tableau de bord, les bulletins et la documentation.
- **Évolution** : les adresses de l'API sont versionnées (`/api/v1/`). Une vraie API adossée à une base PostGIS pourra remplacer les fichiers en gardant les mêmes adresses et le même format.

## Taille et limites de GitHub Pages

Un site publié ne doit pas dépasser 1 Go. Une année de détections MODIS d'un pays pèse de l'ordre de 3 Mo en CSV et 2 Mo en JSON compact : quelques pays sur plusieurs années restent très en dessous de la limite. Le site n'est jamais plus récent que la dernière publication : il n'y a pas de temps réel.

## Source et licence des données

Données NASA FIRMS (https://firms.modaps.eosdis.nasa.gov/), à citer lors de toute réutilisation. Le dépôt étant public, pensez à choisir une licence pour le code et pour les indicateurs produits (par exemple via « Add file », « Create new file », nom `LICENSE`, avec le choix de modèles proposé par GitHub).
