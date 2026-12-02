# Contribuer : ajouter ou corriger des données

Le site se reconstruit tout seul à partir des fichiers de `data/raw`. Pour mettre à jour les données, il suffit de modifier ces fichiers : le tableau de bord, le bulletin et l'API suivent.

## Ajouter une année pour un pays existant

1. Télécharger l'export sur NASA FIRMS (https://firms.modaps.eosdis.nasa.gov/download/) : choisir le pays, l'instrument **MODIS**, la période de l'année, le format **CSV**.
2. Renommer le fichier `modis_AAAA.csv` (par exemple `modis_2024.csv`).
3. Le placer dans `data/raw/<CODE_PAYS>/` (par exemple `data/raw/CMR/modis_2024.csv`).
4. Proposer le changement (voir plus bas).

## Ajouter un nouveau pays

1. Ajouter le pays dans `data/pays.json`, avec son code ISO à 3 lettres en majuscules :
   ```json
   {
     "CMR": { "nom": "Cameroun" },
     "TCD": { "nom": "Tchad" }
   }
   ```
2. Créer le dossier `data/raw/TCD/` et y placer les fichiers `modis_AAAA.csv`.

## Règles que les fichiers doivent respecter

Elles reprennent les règles de gestion du modèle de données. Le contrôle automatique refuse le changement si l'une d'elles est enfreinte, et dit quelle ligne corriger.

- Nom du fichier : `modis_AAAA.csv`. Toutes les dates du fichier doivent être dans l'année AAAA.
- Colonnes obligatoires : `latitude`, `longitude`, `acq_date` (AAAA-MM-JJ), `confidence` (0 à 100), `frp` (nombre positif ou nul), `satellite` (`Terra` ou `Aqua`), `daynight` (`D` ou `N`). Les autres colonnes de l'export FIRMS peuvent rester.
- Latitude entre −90 et 90, longitude entre −180 et 180.
- Le code du dossier pays doit exister dans `data/pays.json`.

Seul l'instrument MODIS est géré pour l'instant. Les exports VIIRS ont une confiance en lettres (`l`, `n`, `h`) et demandent une évolution du script avant d'être ajoutés.

## Proposer un changement

**Depuis le site GitHub, sans installer quoi que ce soit** : ouvrir le dossier voulu dans `data/raw`, cliquer « Add file » puis « Upload files », glisser le fichier, choisir « Create a new branch and start a pull request ».

**Avec Git** :
```
git checkout -b donnees-cmr-2024
git add data/raw/CMR/modis_2024.csv
git commit -m "Ajout des détections MODIS du Cameroun pour 2024"
git push -u origin donnees-cmr-2024
```
puis ouvrir la pull request sur GitHub.

Dans la pull request, la vérification « Valider les données » s'exécute seule. Une croix rouge signifie qu'un fichier est à corriger : cliquer dessus affiche le message. Après relecture et fusion dans `main`, le site est publié automatiquement en quelques minutes.

## Tester sur son poste (facultatif)

Il faut Python 3.9 ou plus, sans rien à installer :
```
python scripts/build_api.py --check     # valide seulement
python scripts/build_api.py             # construit le site dans _site/
```
Le site construit doit ensuite être servi par un serveur web (par exemple `python -m http.server` dans `_site`), car un navigateur ne charge pas les données quand on ouvre un fichier directement depuis le disque.
