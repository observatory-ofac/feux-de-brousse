#!/usr/bin/env python3
"""Construit le site et l'API statique à partir des CSV de data/raw.

Usage :
    python scripts/build_api.py              # construit tout dans _site/
    python scripts/build_api.py --check      # valide seulement les données
    python scripts/build_api.py --out dossier

Aucune dépendance : bibliothèque standard de Python 3.9 ou plus.

Entrée  : data/raw/<CODE_PAYS>/modis_<ANNEE>.csv   (export NASA FIRMS, MODIS)
          data/pays.json                            (code ISO3 -> nom du pays)
          config.json                               (seuil de confiance, etc.)
Sortie  : _site/                                    (copie de site/ + api/v1/...)
"""
import argparse
import csv
import json
import re
import shutil
import sys
from datetime import date, datetime, timezone
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août',
        'Septembre', 'Octobre', 'Novembre', 'Décembre']
COLONNES_REQUISES = ['latitude', 'longitude', 'acq_date', 'confidence', 'frp', 'satellite', 'daynight']
SATELLITES = {'Terra': 'Terra', 'Aqua': 'Aqua', 'T': 'Terra', 'A': 'Aqua'}
JOUR_NUIT = {'D': 'Jour', 'N': 'Nuit'}
NOM_FICHIER = re.compile(r'^modis_(\d{4})\.csv$')
MAX_ERREURS = 20


class ErreurDonnees(Exception):
    """Données invalides : le message dit quoi corriger."""


# ---------------------------------------------------------------- lecture et validation
def lire_csv(chemin: Path, annee: int):
    """Lit un export FIRMS MODIS et applique les règles de gestion du MCD."""
    lignes, erreurs = [], []
    with open(chemin, newline='', encoding='utf-8-sig') as f:
        lecteur = csv.DictReader(f)
        manquantes = [c for c in COLONNES_REQUISES if c not in (lecteur.fieldnames or [])]
        if manquantes:
            raise ErreurDonnees(f'{chemin.name} : colonnes manquantes : {", ".join(manquantes)}')
        for n, r in enumerate(lecteur, start=2):
            try:
                d = date.fromisoformat(r['acq_date'].strip())
                if d.year != annee:
                    raise ValueError(f'date {d} hors de l\'année {annee} annoncée par le nom du fichier')
                lat, lon = float(r['latitude']), float(r['longitude'])
                if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    raise ValueError('coordonnées hors limites')
                conf = float(r['confidence'])
                if not 0 <= conf <= 100:
                    raise ValueError(f'confiance {conf:g} hors de l\'intervalle 0 à 100')
                frp = float(r['frp'])
                if frp < 0:
                    raise ValueError(f'FRP négatif ({frp:g})')
                sat = SATELLITES.get(r['satellite'].strip())
                if sat is None:
                    raise ValueError(f'satellite « {r["satellite"]} » inconnu (attendu : Terra ou Aqua)')
                dn = JOUR_NUIT.get(r['daynight'].strip())
                if dn is None:
                    raise ValueError(f'valeur jour/nuit « {r["daynight"]} » inconnue (attendu : D ou N)')
            except (ValueError, KeyError, AttributeError) as e:
                erreurs.append(f'{chemin.name}, ligne {n} : {e}')
                if len(erreurs) >= MAX_ERREURS:
                    erreurs.append('… (arrêt après 20 erreurs)')
                    break
                continue
            lignes.append({'date': d, 'lat': lat, 'lon': lon, 'conf': int(conf) if conf == int(conf) else conf,
                           'frp': frp, 'sat': sat, 'dn': dn})
    if erreurs:
        raise ErreurDonnees('\n'.join(erreurs))
    if not lignes:
        raise ErreurDonnees(f'{chemin.name} : aucune détection dans le fichier')
    return lignes


def decouvrir(pays_connus):
    """Parcourt data/raw et renvoie {code: {annee: chemin}} en validant les noms."""
    brut = RACINE / 'data' / 'raw'
    if not brut.is_dir():
        raise ErreurDonnees('dossier data/raw introuvable')
    trouve = {}
    for dossier in sorted(p for p in brut.iterdir() if p.is_dir()):
        code = dossier.name
        if code not in pays_connus:
            raise ErreurDonnees(f'data/raw/{code} : ce code pays n\'est pas déclaré dans data/pays.json')
        for fichier in sorted(dossier.glob('*.csv')):
            m = NOM_FICHIER.match(fichier.name)
            if not m:
                raise ErreurDonnees(f'{code}/{fichier.name} : nom attendu « modis_AAAA.csv » (ex. modis_2023.csv)')
            trouve.setdefault(code, {})[int(m.group(1))] = fichier
    if not trouve:
        raise ErreurDonnees('aucun fichier CSV dans data/raw')
    return trouve


# ---------------------------------------------------------------- agrégation
def r1(x):
    return None if x is None else round(x, 1)


def part(n, total):
    return round(100 * n / total, 1) if total else 0.0


def foyer_api(l):
    return {'date': l['date'].isoformat(), 'lat': round(l['lat'], 4), 'lon': round(l['lon'], 4),
            'frp': r1(l['frp']), 'confiance': l['conf'], 'satellite': l['sat'], 'jour_nuit': l['dn']}


def stats(lignes):
    n = len(lignes)
    return {
        'foyers': n,
        'frp_moy': r1(sum(l['frp'] for l in lignes) / n) if n else None,
        'frp_max': r1(max(l['frp'] for l in lignes)) if n else None,
        'conf_moy': r1(sum(l['conf'] for l in lignes) / n) if n else None,
    }


def repartition(lignes, cle, valeurs):
    total = len(lignes)
    out = {}
    for v in valeurs:
        k = sum(1 for l in lignes if l[cle] == v)
        out[v] = {'foyers': k, 'part': part(k, total)}
    return out


def agreger(code, nom, annee, lignes, seuil, n_carte):
    retenues = [l for l in lignes if l['conf'] >= seuil]
    triees = sorted(retenues, key=lambda l: (-l['frp'], l['date']))

    mois = []
    for m in range(1, 13):
        lm = [l for l in retenues if l['date'].month == m]
        top = sorted(lm, key=lambda l: (-l['frp'], l['date']))[:5]
        mois.append({
            'mois': m, 'nom': MOIS[m - 1], **stats(lm),
            'aqua': sum(1 for l in lm if l['sat'] == 'Aqua'), 'terra': sum(1 for l in lm if l['sat'] == 'Terra'),
            'jour': sum(1 for l in lm if l['dn'] == 'Jour'), 'nuit': sum(1 for l in lm if l['dn'] == 'Nuit'),
            'top': [foyer_api(l) for l in top],
        })
    pic = max(mois, key=lambda x: (x['foyers'], -x['mois']))

    resume = {
        'pays': code, 'nom': nom, 'annee': annee, 'source': 'MODIS (NASA FIRMS)',
        'seuil_confiance': seuil,
        'periode': {'debut': min(l['date'] for l in lignes).isoformat(), 'fin': max(l['date'] for l in lignes).isoformat()},
        'detections_avant_seuil': len(lignes),
        **stats(retenues),
        'part_retenue': part(len(retenues), len(lignes)),
        'mois_pic': {'mois': pic['mois'], 'nom': pic['nom'], 'foyers': pic['foyers']} if retenues else None,
        'par_satellite': repartition(retenues, 'sat', ['Aqua', 'Terra']),
        'jour_nuit': repartition(retenues, 'dn', ['Jour', 'Nuit']),
        'top': [foyer_api(l) for l in triees[:5]],
    }
    mensuel = {'pays': code, 'nom': nom, 'annee': annee, 'seuil_confiance': seuil, 'mois': mois}
    foyers = {
        'type': 'FeatureCollection',
        'properties': {'pays': code, 'annee': annee, 'seuil_confiance': seuil, 'tri': 'FRP décroissant', 'maximum': n_carte},
        'features': [{
            'type': 'Feature',
            'geometry': {'type': 'Point', 'coordinates': [round(l['lon'], 4), round(l['lat'], 4)]},
            'properties': {'date': l['date'].isoformat(), 'frp': r1(l['frp']), 'confiance': l['conf'],
                           'satellite': l['sat'], 'jour_nuit': l['dn']},
        } for l in triees[:n_carte]],
    }
    detections = {
        'colonnes': ['date', 'lat', 'lon', 'confiance', 'frp', 'sat', 'dn'],
        'sat': ['Aqua', 'Terra'], 'dn': ['Jour', 'Nuit'],
        'rows': [[l['date'].isoformat(), round(l['lat'], 3), round(l['lon'], 3), l['conf'], r1(l['frp']),
                  0 if l['sat'] == 'Aqua' else 1, 0 if l['dn'] == 'Jour' else 1] for l in lignes],
    }
    return resume, mensuel, foyers, detections


# ---------------------------------------------------------------- écriture
def ecrire(chemin: Path, objet, compact=False):
    chemin.parent.mkdir(parents=True, exist_ok=True)
    with open(chemin, 'w', encoding='utf-8') as f:
        if compact:
            json.dump(objet, f, ensure_ascii=False, separators=(',', ':'))
        else:
            json.dump(objet, f, ensure_ascii=False, indent=2)
            f.write('\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default=str(RACINE / '_site'), help='dossier de sortie (défaut : _site)')
    ap.add_argument('--check', action='store_true', help='valide les données sans rien écrire')
    args = ap.parse_args()

    config = json.loads((RACINE / 'config.json').read_text(encoding='utf-8'))
    pays = json.loads((RACINE / 'data' / 'pays.json').read_text(encoding='utf-8'))
    seuil, n_carte, version = config['seuil_confiance'], config['foyers_carte'], config['version_api']

    try:
        fichiers = decouvrir(pays)
        lus = {}
        for code, annees in fichiers.items():
            for annee, chemin in sorted(annees.items()):
                lus[(code, annee)] = lire_csv(chemin, annee)
                print(f'  ok  {code} {annee} : {len(lus[(code, annee)]):>6} détections')
    except ErreurDonnees as e:
        print('\nERREUR dans les données :\n' + str(e), file=sys.stderr)
        return 1

    if args.check:
        print('Données valides.')
        return 0

    sortie = Path(args.out)
    if sortie.exists():
        shutil.rmtree(sortie)
    shutil.copytree(RACINE / 'site', sortie)
    (sortie / '.nojekyll').write_text('', encoding='utf-8')
    base = sortie / 'api' / version
    genere = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    catalogue = {'version': version, 'genere_le': genere, 'seuil_confiance': seuil, 'pays': []}
    for code, annees in sorted(fichiers.items()):
        nom = pays[code]['nom']
        entree = {'code': code, 'nom': nom, 'annees': sorted(annees), 'source': 'MODIS'}
        liste = []
        for annee in sorted(annees):
            resume, mensuel, foyers, detections = agreger(code, nom, annee, lus[(code, annee)], seuil, n_carte)
            d = base / code / str(annee)
            ecrire(d / 'resume.json', resume)
            ecrire(d / 'mensuel.json', mensuel)
            ecrire(d / 'foyers.geojson', foyers, compact=True)
            ecrire(d / 'detections.json', detections, compact=True)
            liste.append({'annee': annee, 'resume': f'{annee}/resume.json', 'mensuel': f'{annee}/mensuel.json',
                          'foyers': f'{annee}/foyers.geojson', 'detections': f'{annee}/detections.json'})
        ecrire(base / code / 'index.json', {'code': code, 'nom': nom, 'annees': liste})
        catalogue['pays'].append(entree)
    ecrire(base / 'index.json', catalogue)
    print(f'API construite dans {sortie} ({genere}).')
    return 0


if __name__ == '__main__':
    sys.exit(main())
