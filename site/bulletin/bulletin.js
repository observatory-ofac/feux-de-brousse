/* Bulletin feux de brousse : se compose dans la page à partir de l'API (../api/v1). */
const API = '../api/v1';
const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const MOIS_LETTRE = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const nf0 = new Intl.NumberFormat('fr-FR');
const nf1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const $ = (id) => document.getElementById(id);
const ddmm = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—');
const n0 = (v) => (v == null ? '—' : nf0.format(v));
const n1 = (v) => (v == null ? '—' : nf1.format(v));

let CATALOGUE = null;
let jeton = 0;

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' : HTTP ' + res.status);
  return res.json();
}

function el(tag, classe, texte) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texte != null) e.textContent = texte;
  return e;
}

function table(entetes, lignes, numeriques) {
  const wrap = el('div', 'bl-scroll');
  const t = el('table', 'bl-table');
  const tr = el('tr');
  entetes.forEach((h, i) => tr.appendChild(el('th', numeriques.includes(i) ? 'num' : '', h)));
  const thead = el('thead');
  thead.appendChild(tr);
  const tbody = el('tbody');
  lignes.forEach((l) => {
    const r = el('tr');
    l.forEach((v, i) => r.appendChild(el('td', numeriques.includes(i) ? 'num' : '', String(v))));
    tbody.appendChild(r);
  });
  t.append(thead, tbody);
  wrap.appendChild(t);
  return wrap;
}

/* Variation en pourcentage, écrite avec un vrai signe moins. */
function variation(actuel, ref) {
  if (ref == null) return null;
  if (ref === 0) return actuel === 0 ? 'stable' : 'hausse (aucun foyer en référence)';
  const p = Math.round(((actuel - ref) / ref) * 100);
  return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + ' %';
}

/* Diagramme en barres des foyers par mois ; le mois choisi est mis en évidence. */
function diagramme(mensuel, moisChoisi) {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 640, H = 200, ml = 8, mr = 8, mt = 22, mb = 24;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'bl-chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Nombre de foyers détectés par mois : ' + mensuel.mois.map((m) => m.nom + ' ' + n0(m.foyers)).join(', '));
  const max = Math.max(1, ...mensuel.mois.map((m) => m.foyers));
  const pas = (W - ml - mr) / 12;
  const bw = pas * 0.7;
  const h = (v) => ((H - mt - mb) * v) / max;
  const base = document.createElementNS(NS, 'line');
  base.setAttribute('x1', ml); base.setAttribute('x2', W - mr);
  base.setAttribute('y1', H - mb); base.setAttribute('y2', H - mb);
  base.setAttribute('class', 'bl-axe');
  svg.appendChild(base);
  mensuel.mois.forEach((m, i) => {
    const x = ml + i * pas + (pas - bw) / 2;
    const choisi = moisChoisi === 0 || moisChoisi === m.mois;
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x); r.setAttribute('width', bw);
    r.setAttribute('y', H - mb - h(m.foyers)); r.setAttribute('height', Math.max(m.foyers ? 1 : 0, h(m.foyers)));
    r.setAttribute('rx', 2);
    r.setAttribute('class', choisi ? 'bl-bar' : 'bl-bar-dim');
    const t = document.createElementNS(NS, 'title');
    t.textContent = m.nom + ' : ' + n0(m.foyers) + ' foyers';
    r.appendChild(t);
    svg.appendChild(r);
    const lab = document.createElementNS(NS, 'text');
    lab.setAttribute('x', x + bw / 2); lab.setAttribute('y', H - 8); lab.setAttribute('text-anchor', 'middle');
    lab.textContent = MOIS_LETTRE[i];
    svg.appendChild(lab);
    if (moisChoisi === m.mois || (moisChoisi === 0 && m.foyers === max && m.foyers > 0)) {
      const v = document.createElementNS(NS, 'text');
      v.setAttribute('x', x + bw / 2); v.setAttribute('y', H - mb - h(m.foyers) - 5); v.setAttribute('text-anchor', 'middle');
      v.setAttribute('class', 'bl-val');
      v.textContent = n0(m.foyers);
      svg.appendChild(v);
    }
  });
  return svg;
}

/* Rassemble les chiffres de la période choisie et ses références de comparaison. */
function contexte(info, annee, periode, resume, mensuel, resumePrec, mensuelPrec) {
  const seuil = resume.seuil_confiance;
  if (periode === 0) {
    const sat = resume.par_satellite, jn = resume.jour_nuit;
    const cur = { foyers: resume.foyers, frp_moy: resume.frp_moy, frp_max: resume.frp_max, conf_moy: resume.conf_moy,
      aqua: sat.Aqua.foyers, terra: sat.Terra.foyers, jour: jn.Jour.foyers, nuit: jn.Nuit.foyers, top: resume.top };
    const refs = [];
    if (resumePrec) refs.push({ label: String(annee - 1), foyers: resumePrec.foyers });
    return { label: String(annee), titre: 'Année ' + annee, cur, refs, seuil, nom: info.nom, mois: 0,
      pic: resume.mois_pic };
  }
  const m = mensuel.mois[periode - 1];
  const refs = [];
  if (periode > 1) refs.push({ label: MOIS[periode - 2].toLowerCase() + ' ' + annee, foyers: mensuel.mois[periode - 2].foyers });
  else if (mensuelPrec) refs.push({ label: 'décembre ' + (annee - 1), foyers: mensuelPrec.mois[11].foyers });
  if (mensuelPrec) refs.push({ label: MOIS[periode - 1].toLowerCase() + ' ' + (annee - 1), foyers: mensuelPrec.mois[periode - 1].foyers });
  return { label: MOIS[periode - 1].toLowerCase() + ' ' + annee, titre: MOIS[periode - 1] + ' ' + annee, cur: m, refs, seuil,
    nom: info.nom, mois: periode, pic: null };
}

function texteCourt(c) {
  const l = [`Feux de brousse · ${c.nom} · ${c.label}`];
  if (!c.cur.foyers) {
    l.push(`Aucun foyer détecté (confiance ≥ ${c.seuil}).`);
  } else {
    const v = c.refs.length ? variation(c.cur.foyers, c.refs[0].foyers) : null;
    l.push(`${n0(c.cur.foyers)} foyers détectés (confiance ≥ ${c.seuil})` + (v ? `, ${v} par rapport à ${c.refs[0].label}.` : '.'));
    const max = c.cur.top && c.cur.top[0];
    l.push(`FRP moyen ${n1(c.cur.frp_moy)} MW ; maximum ${n1(c.cur.frp_max)} MW` + (max ? ` (${ddmm(max.date)}).` : '.'));
  }
  l.push('Source : NASA FIRMS (MODIS).');
  return l.join('\n');
}

function composer(c, mensuel, genereLe) {
  const b = $('bulletin');
  b.replaceChildren();

  const tete = el('header', 'bl-tete');
  tete.append(el('p', 'bl-pays', c.nom), el('h2', '', 'Bulletin feux de brousse · ' + c.titre),
    el('p', 'bl-date', 'Données publiées le ' + ddmm(genereLe.slice(0, 10)) + ' · Détections de confiance supérieure ou égale à ' + c.seuil));
  b.appendChild(tete);

  /* Résumé en phrases */
  const r = el('div', 'bl-resume');
  if (!c.cur.foyers) {
    r.appendChild(el('p', '', `${c.nom}, ${c.label} : aucun foyer détecté avec une confiance de ${c.seuil} ou plus.`));
  } else {
    r.appendChild(el('p', '', `${c.nom}, ${c.label} : ${n0(c.cur.foyers)} foyers détectés (confiance ≥ ${c.seuil}).`));
    if (c.pic) r.appendChild(el('p', '', `Le mois le plus actif est ${c.pic.nom.toLowerCase()}, avec ${n0(c.pic.foyers)} foyers.`));
    const comp = c.refs.map((x) => `${variation(c.cur.foyers, x.foyers)} par rapport à ${x.label}`);
    if (comp.length) r.appendChild(el('p', '', 'Évolution du nombre de foyers : ' + comp.join(' ; ') + '.'));
    const max = c.cur.top && c.cur.top[0];
    r.appendChild(el('p', '', `Le FRP moyen est de ${n1(c.cur.frp_moy)} MW. La détection la plus intense atteint ${n1(c.cur.frp_max)} MW` + (max ? ` (${ddmm(max.date)}).` : '.')));
  }
  b.appendChild(r);

  /* Chiffres clés */
  b.appendChild(el('h3', '', 'Chiffres clés'));
  const sat = c.cur.aqua + c.cur.terra, jn = c.cur.jour + c.cur.nuit;
  const pc = (n, t) => (t ? n1((100 * n) / t) + ' %' : '—');
  b.appendChild(table(['Indicateur', 'Valeur'], [
    ['Foyers détectés', n0(c.cur.foyers)],
    ['FRP moyen (MW)', n1(c.cur.frp_moy)],
    ['FRP maximal (MW)', n1(c.cur.frp_max)],
    ['Confiance moyenne (sur 100)', n1(c.cur.conf_moy)],
    ['Vus par Aqua', `${n0(c.cur.aqua)} (${pc(c.cur.aqua, sat)})`],
    ['Vus par Terra', `${n0(c.cur.terra)} (${pc(c.cur.terra, sat)})`],
    ['De jour', `${n0(c.cur.jour)} (${pc(c.cur.jour, jn)})`],
    ['De nuit', `${n0(c.cur.nuit)} (${pc(c.cur.nuit, jn)})`]
  ], [1]));

  /* Comparaisons */
  if (c.refs.length) {
    b.appendChild(el('h3', '', 'Comparaison'));
    b.appendChild(table(['Référence', 'Foyers', 'Variation'],
      c.refs.map((x) => [x.label.charAt(0).toUpperCase() + x.label.slice(1), n0(x.foyers), variation(c.cur.foyers, x.foyers)]), [1, 2]));
  }

  /* Diagramme */
  b.appendChild(el('h3', '', 'Foyers par mois'));
  b.appendChild(diagramme(mensuel, c.mois));

  /* Détections les plus intenses */
  if (c.cur.top && c.cur.top.length) {
    b.appendChild(el('h3', '', 'Détections les plus intenses'));
    b.appendChild(table(['Date', 'Latitude', 'Longitude', 'FRP (MW)', 'Confiance', 'Satellite'],
      c.cur.top.map((f) => [ddmm(f.date), f.lat.toFixed(3), f.lon.toFixed(3), n1(f.frp), f.confiance, f.satellite]), [1, 2, 3, 4]));
  }

  /* Notes */
  b.appendChild(el('h3', '', 'À lire avec ces chiffres'));
  const ul = el('ul', 'bl-notes');
  [
    'Source : NASA FIRMS, instrument MODIS (satellites Terra et Aqua).',
    `Seuls les foyers de confiance supérieure ou égale à ${c.seuil} sur 100 sont comptés, pour écarter les fausses détections.`,
    'Un foyer MODIS couvre environ 1 km : le nombre de foyers n’est pas une surface brûlée.',
    'Le FRP (puissance radiative du feu, en mégawatts) mesure l’énergie dégagée, donc l’intensité du feu.',
    'Les satellites ne passent qu’à certaines heures et la détection de nuit est moins fiable : de petits feux peuvent échapper à la détection.'
  ].forEach((t) => ul.appendChild(el('li', '', t)));
  b.appendChild(ul);

  $('b-texte').value = texteCourt(c);
  $('b-actions').hidden = false;
  $('b-court').hidden = false;
}

function erreur(msg) {
  const box = $('b-erreur');
  box.hidden = !msg;
  box.textContent = msg || '';
}

async function generer() {
  const mon = ++jeton;
  const code = $('b-pays').value;
  const annee = Number($('b-annee').value);
  const periode = Number($('b-periode').value);
  const info = CATALOGUE.pays.find((p) => p.code === code);
  erreur('');
  try {
    const dossier = `${API}/${code}/${annee}`;
    const prec = info.annees.includes(annee - 1) ? `${API}/${code}/${annee - 1}` : null;
    const [resume, mensuel, resumePrec, mensuelPrec] = await Promise.all([
      getJSON(dossier + '/resume.json'),
      getJSON(dossier + '/mensuel.json'),
      prec ? getJSON(prec + '/resume.json') : null,
      prec ? getJSON(prec + '/mensuel.json') : null
    ]);
    if (mon !== jeton) return;
    composer(contexte(info, annee, periode, resume, mensuel, resumePrec, mensuelPrec), mensuel, CATALOGUE.genere_le);
  } catch (e) {
    if (mon !== jeton) return;
    $('bulletin').replaceChildren();
    $('b-actions').hidden = true;
    $('b-court').hidden = true;
    erreur('Impossible de composer le bulletin (' + e.message + ').');
  }
}

function peuplerAnnees() {
  const info = CATALOGUE.pays.find((p) => p.code === $('b-pays').value);
  const annees = [...info.annees].sort((a, b) => b - a);
  $('b-annee').replaceChildren(...annees.map((a) => new Option(String(a), String(a))));
}

async function demarrer() {
  try {
    CATALOGUE = await getJSON(API + '/index.json');
  } catch (e) {
    $('bulletin').replaceChildren();
    erreur(
      location.protocol === 'file:'
        ? 'Le navigateur refuse de lire les fichiers de données quand la page est ouverte directement depuis le disque. Ouvrez le site publié sur GitHub Pages.'
        : /HTTP 404/.test(e.message)
          ? 'Les fichiers de l’API sont introuvables (' + e.message + '). Le site affiché n’est pas celui construit par l’automatisation : dans le dépôt, Settings > Pages > Source doit être « GitHub Actions ». Voir la section Dépannage du README.'
          : 'Impossible de charger le catalogue de l’API (' + e.message + '). Vérifiez votre connexion et rechargez la page.'
    );
    return;
  }
  $('b-pays').replaceChildren(...CATALOGUE.pays.map((p) => new Option(p.nom, p.code)));
  peuplerAnnees();
  $('b-periode').replaceChildren(new Option('Année entière', '0'), ...MOIS.map((m, i) => new Option(m, String(i + 1))));
  $('b-pays').onchange = () => { peuplerAnnees(); generer(); };
  $('b-annee').onchange = generer;
  $('b-periode').onchange = generer;
  $('form').onsubmit = (e) => { e.preventDefault(); generer(); };
  $('b-print').onclick = () => window.print();
  $('b-copy').onclick = async () => {
    const t = $('b-texte');
    try {
      await navigator.clipboard.writeText(t.value);
    } catch (e) {
      t.select();
      document.execCommand('copy');
    }
    $('b-copied').textContent = 'Copié.';
    setTimeout(() => { $('b-copied').textContent = ''; }, 2500);
  };
  generer();
}

demarrer();
