# Feux de brousse : tableau de bord, API et bulletins

Un site GitHub Pages qui publie, à partir des détections satellite NASA FIRMS (instrument MODIS) :

- **Un tableau de bord** : foyers par mois, intensité (FRP), carte, qualité des détections.
- **Une API de fichiers JSON** avec sa documentation interactive (OpenAPI).
- **Une page bulletin** : on choisit un pays, une année et un mois, le bulletin se compose et peut être imprimé en PDF ou copié en version courte pour un message.

Aucun serveur ni base de données : à chaque mise à jour des données, une automatisation GitHub recalcule les indicateurs et republie le site.

## Mise en ligne (une seule fois)

1. Créer un dépôt **public** sur GitHub et y envoyer le contenu de ce dossier (y compris le dossier caché `.github`). Vérifier ensuite que le fichier `.github/workflows/pages.yml` apparaît bien dans le dépôt.
2. Dans le dépôt : **Settings**, puis **Pages**, puis **Build and deployment**, et choisir **Source : GitHub Actions**. Ne pas choisir « Deploy from a branch » : cette option ne propose que la racine ou `/docs`, jamais le dossier `site`, et elle servirait des fichiers sans l'API.
3. Aller dans l'onglet **Actions**, ouvrir « Valider, construire et publier », puis **Run workflow** (ou « Re-run all jobs » s'il a déjà échoué). Attendre que les deux étapes soient vertes.
4. L'adresse du site s'affiche à la fin du workflow et dans Settings, Pages (de la forme `https://<compte>.github.io/<dépôt>/`). C'est la racine du site : l'adresse ne contient pas `/site`.

Le dossier `site/` du dépôt n'est qu'une partie du site. L'API (`api/v1/...`) est fabriquée à chaque publication à partir de `data/raw`, et n'existe donc pas dans le dépôt.

## Dépannage

| Ce que vous voyez | Cause probable | Que faire |
|---|---|---|
| La page s'affiche mais le message dit « fichiers de l'API introuvables » (HTTP 404) | Pages sert le dossier brut du dépôt et non le site construit | Settings, Pages, Source : **GitHub Actions**, puis relancer le workflow (étape 3 ci-dessus) |
| La page affiche le texte du README | Pages est en mode « Deploy from a branch » | Même correction : Source : **GitHub Actions** |
| L'onglet Actions ne montre aucun workflow | Le dossier caché `.github` n'a pas été envoyé | Dans le dépôt : Add file, Create new file, saisir le nom `.github/workflows/pages.yml` et y coller le contenu du fichier fourni |
| Le workflow est rouge à l'étape « Valider les données » | Un fichier CSV enfreint une règle | Ouvrir l'étape : le message donne le fichier et la ligne à corriger |
| Le workflow est rouge à l'étape « Publier » avec une erreur de type « Pages non trouvé » | La source de Pages n'était pas encore sur GitHub Actions | Régler la source (étape 2), puis « Re-run all jobs » |
| Le workflow ne se lance pas du tout | La branche n'est ni `main` ni `master` | Utiliser **Run workflow** dans l'onglet Actions, ou renommer la branche |
| Il n'y a pas de lien « Run workflow » | Les Actions sont désactivées | Settings, Actions, General : autoriser les actions |

Pour vérifier d'un coup d'œil que tout est publié, ouvrir `https://<compte>.github.io/<dépôt>/api/v1/index.json` : un texte JSON doit s'afficher.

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
