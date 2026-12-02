/* ======================================================================
   Suivi des feux de brousse : tableau de bord
   ----------------------------------------------------------------------
   Les données viennent de l'API statique du site (dossier api/v1), générée
   à chaque publication par scripts/build_api.py à partir des CSV de data/raw.
   1. CONFIG ... 2. DONNÉES ... 3. CALCULS ... 4. DESSIN ... 5. PAGE
   ====================================================================== */

/* ---------- 1. CONFIG ---------- */
const CONFIG = {
  API: 'api/v1',          // adresse de l'API, relative à cette page
  MAP_CAP: 4000,          // nombre maximal de points sur la carte
  DEFAULT_CONF: 85        // seuil de confiance proposé au départ (voir config.json)
};

/* ---------- 2. DONNÉES ----------
   Catalogue : api/v1/index.json (pays et années disponibles)
   Détections : api/v1/<PAYS>/<ANNEE>/detections.json (voir la documentation de l'API) */
async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' : HTTP ' + res.status);
  return res.json();
}

const CACHE = new Map();
function detectionsAnnee(pays, annee) {
  const cle = pays + '/' + annee;
  if (!CACHE.has(cle)) {
    CACHE.set(cle, getJSON(`${CONFIG.API}/${pays}/${annee}/detections.json`)
      .then((a) => a.rows.map((r) => ({
        date: r[0],
        annee: Number(r[0].slice(0, 4)),
        mois: Number(r[0].slice(5, 7)),
        lat: r[1],
        lon: r[2],
        conf: r[3],
        frp: r[4],
        sat: a.sat[r[5]],
        dn: a.dn[r[6]]
      })))
      .catch((e) => { CACHE.delete(cle); throw e; }));
  }
  return CACHE.get(cle);
}

/* ---------- Formats ---------- */
const FR = d3.formatLocale({ decimal: ',', thousands: ' ', grouping: [3], currency: ['', ''] });
const fInt = FR.format(',d');
const f1 = FR.format(',.1f');
const compact = (v) => (v >= 10000 ? f1(v / 1000) + ' k' : fInt(v));
const ddmm = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—');
const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const MOIS_COURT = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
const MOIS_LETTRE = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const COLORS = ['var(--accent)', 'var(--accent2)'];
const r1 = (v) => Math.round(v * 10) / 10;

/* ---------- 3. CALCULS ---------- */
const state = { pays: '', conf: CONFIG.DEFAULT_CONF, sat: '', dn: '', annee: '' };
let CATALOGUE = null;
let ALL = [];

const passeFiltres = (d, avecConf, avecAnnee) =>
  (!avecConf || d.conf >= state.conf) &&
  (!state.sat || d.sat === state.sat) &&
  (!state.dn || d.dn === state.dn) &&
  (!avecAnnee || !state.annee || String(d.annee) === String(state.annee));

function compute() {
  const sel = ALL.filter((d) => passeFiltres(d, true, true));
  const selq = ALL.filter((d) => passeFiltres(d, false, true));

  const parMois = MOIS.map((m, i) => ({ mois: i + 1, mois_nom: m, foyers: 0, somme: 0, frp_max: null }));
  let somFrp = 0, somConf = 0, max = 0;
  for (const d of sel) {
    somFrp += d.frp; somConf += d.conf; if (d.frp > max) max = d.frp;
    const o = parMois[d.mois - 1];
    o.foyers += 1; o.somme += d.frp;
    if (o.frp_max === null || d.frp > o.frp_max) o.frp_max = d.frp;
  }
  const monthly = parMois.map((o) => ({ mois: o.mois, mois_nom: o.mois_nom, foyers: o.foyers, frp_moy: o.foyers ? r1(o.somme / o.foyers) : null, frp_max: o.frp_max }));
  let pic = null;
  if (sel.length) { pic = monthly.reduce((a, b) => (b.foyers > a.foyers ? b : a)); }
  const kpis = { foyers: sel.length, frp_moy: sel.length ? r1(somFrp / sel.length) : null, frp_max: sel.length ? max : null, conf_moy: sel.length ? r1(somConf / sel.length) : null, mois_pic: pic ? pic.mois_nom : null };

  const par = new Map();
  for (const d of ALL) {
    if (!passeFiltres(d, true, false)) continue;
    const o = par.get(d.annee) || { annee: String(d.annee), foyers: 0, somme: 0 };
    o.foyers += 1; o.somme += d.frp; par.set(d.annee, o);
  }
  const annuel = [...par.keys()].sort((a, b) => a - b).map((k) => { const o = par.get(k); return { annee: o.annee, foyers: o.foyers, frp_moy: r1(o.somme / o.foyers) }; });

  const frpTr = [['< 25', 0, 25], ['25–50', 25, 50], ['50–100', 50, 100], ['100–200', 100, 200], ['200–400', 200, 400], ['≥ 400', 400, Infinity]];
  const frp_bins = frpTr.map(([tranche, lo, hi]) => ({ tranche, foyers: sel.filter((d) => d.frp >= lo && d.frp < hi).length }));

  const confTr = [['0–29', 0, 30], ['30–49', 30, 50], ['50–69', 50, 70], ['70–84', 70, 85], ['85–89', 85, 90], ['90–94', 90, 95], ['95–100', 95, 101]];
  const conf_bins = confTr.map(([tranche, lo, hi]) => ({ tranche, foyers: selq.filter((d) => d.conf >= lo && d.conf < hi).length, retenu: lo >= state.conf }));

  const qual = { total: selq.length, retenus: sel.length, part_retenue: selq.length ? r1((sel.length / selq.length) * 100) : null };
  const mix = (cle, valeurs) => valeurs.map((v) => { const n = sel.filter((d) => d[cle] === v).length; return { label: v, foyers: n, part: sel.length ? r1((n / sel.length) * 100) : 0 }; });
  const sorted = [...sel].sort((a, b) => b.frp - a.frp);

  return {
    sel, kpis, monthly, annuel, frp_bins, conf_bins, qual,
    mix_sat: mix('sat', ['Aqua', 'Terra']), mix_dn: mix('dn', ['Jour', 'Nuit']),
    carte: sorted.slice(0, CONFIG.MAP_CAP),
    top: sorted.slice(0, 50)
  };
}

/* ---------- 4. DESSIN ---------- */
const $ = (id) => document.getElementById(id);

function emptyMsg(el, text) {
  el.replaceChildren();
  const m = document.createElement('div');
  m.className = 'fb-msg';
  m.textContent = text;
  el.appendChild(m);
}

function mkTip(host) {
  const t = document.createElement('div');
  t.className = 'fb-tip';
  t.hidden = true;
  host.appendChild(t);
  return {
    show(lines, e) {
      t.replaceChildren();
      lines.forEach((l, i) => {
        const d = document.createElement(i === 0 ? 'b' : 'div');
        d.textContent = l;
        t.appendChild(d);
      });
      t.hidden = false;
      const [x, y] = d3.pointer(e, host);
      const w = t.offsetWidth, h = t.offsetHeight;
      let left = x + 12;
      if (left + w > host.clientWidth) left = Math.max(0, x - w - 12);
      t.style.left = left + 'px';
      t.style.top = Math.max(0, y - h - 8) + 'px';
    },
    hide() { t.hidden = true; }
  };
}

function scaffold(el, rows, cfg) {
  el.replaceChildren();
  const W = Math.max(el.clientWidth, 240);
  const H = cfg.h || 250;
  const mt = 16, mb = 28;
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', cfg.aria);
  const vals = rows.map(cfg.y).filter((v) => v != null);
  const y = d3.scaleLinear().domain([0, d3.max(vals) || 1]).nice(4).range([H - mb, mt]);
  const yFmt = cfg.yFmt || ((v) => fInt(v));
  const probe = svg.append('g').call(d3.axisLeft(y).ticks(4).tickFormat(yFmt));
  const ml = Math.ceil(d3.max(probe.selectAll('text').nodes(), (n) => n.getComputedTextLength()) || 20) + 12;
  probe.remove();
  const x = d3.scaleBand().domain(rows.map(cfg.x)).range([ml, W - 6]).paddingInner(0.2).paddingOuter(0.1);
  svg.append('g').attr('transform', `translate(${ml},0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat(yFmt).tickSize(-(W - ml - 6)))
    .call((g) => g.select('.domain').remove());
  const tickFmt = cfg.tickFmt ? cfg.tickFmt(x.step()) : (s) => s;
  svg.append('g').attr('transform', `translate(0,${H - mb})`)
    .call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(tickFmt));
  return { svg, x, y, W, H, mt, mb, ml, tip: mkTip(el) };
}

function hitAreas(s, rows, cfg) {
  const pad = (s.x.step() - s.x.bandwidth()) / 2;
  s.svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', (r) => s.x(cfg.x(r)) - pad).attr('y', s.mt)
    .attr('width', s.x.step()).attr('height', s.H - s.mt - s.mb)
    .style('fill', 'transparent')
    .on('pointermove', (e, r) => s.tip.show(cfg.tip(r), e))
    .on('pointerleave', () => s.tip.hide());
}

function vbars(el, rows, cfg) {
  const s = scaffold(el, rows, cfg);
  const bw = Math.min(s.x.bandwidth(), 64);
  const off = (s.x.bandwidth() - bw) / 2;
  s.svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', (r) => s.x(cfg.x(r)) + off).attr('width', bw)
    .attr('y', (r) => (cfg.y(r) ? s.y(cfg.y(r)) : s.y(0)))
    .attr('height', (r) => (cfg.y(r) ? Math.max(1, s.y(0) - s.y(cfg.y(r))) : 0))
    .attr('rx', 3)
    .style('fill', (r) => (cfg.color ? cfg.color(r) : COLORS[0]));
  if (cfg.labels && s.x.step() >= 34) {
    s.svg.append('g').selectAll('text').data(rows.filter((r) => cfg.y(r))).join('text')
      .attr('x', (r) => s.x(cfg.x(r)) + s.x.bandwidth() / 2).attr('y', (r) => s.y(cfg.y(r)) - 5)
      .attr('text-anchor', 'middle').text((r) => compact(cfg.y(r)));
  }
  hitAreas(s, rows, cfg);
}

function vline(el, rows, cfg) {
  const s = scaffold(el, rows, cfg);
  const cx = (r) => s.x(cfg.x(r)) + s.x.bandwidth() / 2;
  const line = d3.line().defined((r) => cfg.y(r) != null).x(cx).y((r) => s.y(cfg.y(r)));
  s.svg.append('path').attr('d', line(rows)).style('fill', 'none').style('stroke', COLORS[0]).style('stroke-width', 2);
  s.svg.append('g').selectAll('circle').data(rows.filter((r) => cfg.y(r) != null)).join('circle')
    .attr('cx', cx).attr('cy', (r) => s.y(cfg.y(r))).attr('r', 4)
    .style('fill', COLORS[0]).style('stroke', 'var(--bg)').style('stroke-width', 2);
  hitAreas(s, rows, cfg);
}

function hbars(el, rows) {
  el.replaceChildren();
  rows.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'fb-hrow';
    const lab = document.createElement('span');
    lab.textContent = r.label;
    const track = document.createElement('div');
    track.className = 'fb-htrack';
    const fill = document.createElement('div');
    fill.className = 'fb-hfill';
    fill.style.width = Math.max(0, Math.min(100, r.part)) + '%';
    fill.style.background = COLORS[i % COLORS.length];
    track.appendChild(fill);
    const val = document.createElement('span');
    val.className = 'fb-hval';
    val.textContent = fInt(r.foyers) + ' · ' + f1(r.part) + ' %';
    row.append(lab, track, val);
    el.appendChild(row);
  });
}

const moisTick = (step) => (m) => (step < 30 ? MOIS_LETTRE[m - 1] : MOIS_COURT[m - 1]);

function drawMap(el, rows) {
  if (!rows.length) return emptyMsg(el, 'Aucune détection avec ces filtres.');
  el.replaceChildren();
  const LON = [8.3, 16.3], LAT = [1.5, 13.3];
  const ratio = (LAT[1] - LAT[0]) / (LON[1] - LON[0]);
  const W = Math.max(el.clientWidth, 260);
  const ml = 40, mb = 28;
  const ph = Math.min(540, (W - ml - 8) * ratio);
  const pw = ph / ratio;
  const ox = ml + Math.max(0, (W - ml - 8 - pw) / 2);
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', ph + mb + 8).attr('role', 'img')
    .attr('aria-label', 'Carte des détections de feux : un point par détection, taille proportionnelle au FRP');
  const x = d3.scaleLinear().domain(LON).range([ox, ox + pw]);
  const y = d3.scaleLinear().domain(LAT).range([ph + 4, 4]);
  svg.append('rect').attr('x', ox).attr('y', 4).attr('width', pw).attr('height', ph).style('fill', 'none').style('stroke', 'var(--grid)');
  svg.append('g').attr('transform', `translate(0,${ph + 4})`).call(d3.axisBottom(x).tickValues([9, 11, 13, 15]).tickSize(4).tickFormat((v) => v + '° E')).call((g) => g.select('.domain').remove());
  svg.append('g').attr('transform', `translate(${ox},0)`).call(d3.axisLeft(y).tickValues([2, 4, 6, 8, 10, 12]).tickSize(4).tickFormat((v) => v + '° N')).call((g) => g.select('.domain').remove());
  const r = d3.scaleSqrt().domain([0, d3.max(rows, (d) => d.frp) || 1]).range([1.8, 9]);
  const tip = mkTip(el);
  const lignes = (d) => [ddmm(d.date), 'FRP : ' + f1(d.frp) + ' MW', 'Confiance : ' + d.conf, d.sat + ' · ' + d.dn, d.lat.toFixed(3) + ' N, ' + d.lon.toFixed(3) + ' E'];
  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', (d) => x(d.lon)).attr('cy', (d) => y(d.lat)).attr('r', (d) => r(d.frp))
    .style('fill', COLORS[0]).style('fill-opacity', 0.5).style('stroke', 'var(--bg)').style('stroke-width', 0.5)
    .on('pointerenter', (e, d) => tip.show(lignes(d), e))
    .on('pointermove', (e, d) => tip.show(lignes(d), e))
    .on('pointerleave', () => tip.hide());
}

/* ---------- 5. PAGE ---------- */
let M = null;           // résultats du dernier calcul
let ouvert = 'vue';     // onglet actif
let chargee = false;

const RENDU = {
  vue() {
    const k = M.kpis;
    $('k-foyers').textContent = fInt(k.foyers);
    $('k-frp-moy').textContent = k.frp_moy == null ? '—' : f1(k.frp_moy);
    $('k-frp-max').textContent = k.frp_max == null ? '—' : f1(k.frp_max);
    $('k-conf').textContent = k.conf_moy == null ? '—' : f1(k.conf_moy);
    $('k-pic').textContent = k.mois_pic || '—';
    vbars($('c-mensuel'), M.monthly, {
      aria: 'Nombre de foyers détectés par mois', x: (r) => r.mois, y: (r) => r.foyers, labels: true, tickFmt: moisTick,
      tip: (r) => [r.mois_nom, 'Foyers : ' + fInt(r.foyers)]
    });
    if (!M.annuel.length) emptyMsg($('c-annuel'), 'Aucune détection avec ces filtres.');
    else vbars($('c-annuel'), M.annuel, {
      aria: 'Nombre de foyers détectés par année', h: 220, x: (r) => r.annee, y: (r) => r.foyers, labels: true,
      tip: (r) => [r.annee, 'Foyers : ' + fInt(r.foyers), 'FRP moyen : ' + f1(r.frp_moy) + ' MW']
    });
    $('note-annee').hidden = M.annuel.length > 1;
  },
  intensite() {
    vline($('c-frp-moy'), M.monthly, {
      aria: 'FRP moyen par mois, en mégawatts', x: (r) => r.mois, y: (r) => r.frp_moy, tickFmt: moisTick,
      tip: (r) => [r.mois_nom, r.frp_moy == null ? 'Aucune détection' : 'FRP moyen : ' + f1(r.frp_moy) + ' MW', 'Foyers : ' + fInt(r.foyers)]
    });
    vbars($('c-frp-max'), M.monthly, {
      aria: 'FRP maximal par mois, en mégawatts', x: (r) => r.mois, y: (r) => r.frp_max, tickFmt: moisTick,
      tip: (r) => [r.mois_nom, r.frp_max == null ? 'Aucune détection' : 'FRP maximal : ' + f1(r.frp_max) + ' MW']
    });
    vbars($('c-frp-bins'), M.frp_bins, {
      aria: 'Nombre de détections par tranche de FRP en mégawatts', h: 220, x: (r) => r.tranche, y: (r) => r.foyers, labels: true,
      tip: (r) => ['FRP ' + r.tranche + ' MW', 'Détections : ' + fInt(r.foyers)]
    });
  },
  carte() {
    drawMap($('c-carte'), M.carte);
    const note = $('carte-note');
    note.hidden = M.kpis.foyers <= CONFIG.MAP_CAP;
    note.textContent = 'Affichage limité aux ' + fInt(CONFIG.MAP_CAP) + ' détections les plus intenses, sur ' + fInt(M.kpis.foyers) + ' au total.';
  },
  qualite() {
    $('q-total').textContent = fInt(M.qual.total);
    $('q-retenus').textContent = fInt(M.qual.retenus);
    $('q-part').textContent = M.qual.part_retenue == null ? '—' : f1(M.qual.part_retenue) + ' %';
    vbars($('c-conf'), M.conf_bins, {
      aria: 'Nombre de détections par tranche de confiance', h: 220, x: (r) => r.tranche, y: (r) => r.foyers, labels: true,
      color: (r) => (r.retenu ? COLORS[0] : 'var(--chart-muted)'),
      tip: (r) => ['Confiance ' + r.tranche, 'Détections : ' + fInt(r.foyers), r.retenu ? 'Retenues par le seuil' : 'Écartées par le seuil']
    });
    hbars($('c-sat'), M.mix_sat);
    hbars($('c-dn'), M.mix_dn);
  },
  donnees() {
    const tb = $('t-top');
    tb.replaceChildren();
    M.top.forEach((d, i) => {
      const tr = document.createElement('tr');
      [String(i + 1), ddmm(d.date), d.lat.toFixed(3), d.lon.toFixed(3), String(d.conf), d.frp.toFixed(1), d.sat, d.dn].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }
};

function resume() {
  const k = M.kpis;
  $('resume').textContent = k.foyers
    ? `Avec une confiance d’au moins ${state.conf} %, MODIS a détecté ${fInt(k.foyers)} foyers ; le mois le plus actif est ${k.mois_pic.toLowerCase()}.`
    : 'Aucune détection avec ces filtres.';
}

function rendre(tout) {
  if (!chargee) return;
  M = compute();
  resume();
  if (tout) Object.values(RENDU).forEach((f) => f());
  else RENDU[ouvert]();
}

function ouvrir(id) {
  ouvert = id;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
  document.querySelectorAll('.fb-section').forEach((s) => { s.hidden = s.id !== id; });
  history.replaceState(null, '', '#' + id);
  rendre(false);
}

const infoPays = () => CATALOGUE.pays.find((p) => p.code === state.pays);

function erreur(message) {
  const box = $('erreur');
  box.hidden = false;
  box.textContent = message;
}

function peuplerPays() {
  const sel = $('f-pays');
  sel.replaceChildren(...CATALOGUE.pays.map((p) => new Option(p.nom, p.code)));
  sel.value = state.pays;
}

function peuplerAnnees() {
  const sel = $('f-annee');
  sel.replaceChildren(new Option('Toutes', ''), ...infoPays().annees.map((a) => new Option(a, String(a))));
  sel.value = state.annee;
}

let dernierChargement = 0;
async function chargerPays() {
  const jeton = ++dernierChargement;
  const info = infoPays();
  chargee = false;
  $('erreur').hidden = true;
  $('resume').textContent = 'Chargement des données…';
  // Toutes les années du pays sont chargées, pour que le graphique « Évolution par année » soit complet.
  let parts;
  try {
    parts = await Promise.all(info.annees.map((a) => detectionsAnnee(info.code, a)));
  } catch (e) {
    if (jeton !== dernierChargement) return;
    $('resume').textContent = '';
    erreur('Impossible de charger les données (' + e.message + ').');
    return;
  }
  if (jeton !== dernierChargement) return;
  ALL = parts.flat();
  chargee = true;
  state.annee = '';
  peuplerAnnees();
  $('titre').textContent = 'Suivi des feux de brousse · ' + info.nom;
  afficherPied(info);
  rendre(false);
}

function brancherFiltres() {
  const lien = (id, cle, conv) => { $(id).onchange = (e) => { state[cle] = conv(e.target.value); rendre(false); }; };
  lien('f-annee', 'annee', (v) => v);
  lien('f-conf', 'conf', Number);
  lien('f-sat', 'sat', (v) => v);
  lien('f-dn', 'dn', (v) => v);
  $('f-pays').onchange = (e) => { state.pays = e.target.value; chargerPays(); };
  $('f-reset').onclick = () => {
    Object.assign(state, { conf: CONFIG.DEFAULT_CONF, sat: '', dn: '', annee: '' });
    $('f-annee').value = ''; $('f-conf').value = String(CONFIG.DEFAULT_CONF); $('f-sat').value = ''; $('f-dn').value = '';
    rendre(false);
  };
  document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => ouvrir(b.dataset.tab); });
}

function afficherPied(info) {
  let debut = ALL[0].date, fin = ALL[0].date;
  for (const d of ALL) { if (d.date < debut) debut = d.date; if (d.date > fin) fin = d.date; }
  $('pied').textContent = `Source : NASA FIRMS, instrument MODIS (Terra et Aqua), ${info.nom}. Période couverte : du ${ddmm(debut)} au ${ddmm(fin)}.`;
}

/* Explique la cause la plus probable quand le catalogue de l'API ne se charge pas. */
function messageCatalogue(e) {
  if (location.protocol === 'file:') {
    return 'Le navigateur refuse de lire les fichiers de données quand la page est ouverte directement depuis le disque. Ouvrez le site publié sur GitHub Pages.';
  }
  if (/HTTP 404/.test(e.message)) {
    return 'Les fichiers de l’API sont introuvables (' + e.message + '). Le site affiché n’est pas celui construit par l’automatisation : ' +
      'dans le dépôt, Settings > Pages > Source doit être « GitHub Actions », et l’adresse à ouvrir est celle de la racine du site, sans « /site ». ' +
      'Voir la section Dépannage du README.';
  }
  return 'Impossible de charger le catalogue de l’API (' + e.message + '). Vérifiez votre connexion et rechargez la page.';
}

async function demarrer() {
  brancherFiltres();
  const depart = (location.hash || '').slice(1);
  if (depart && document.getElementById(depart)?.classList.contains('fb-section')) ouvrir(depart);
  try {
    CATALOGUE = await getJSON(CONFIG.API + '/index.json');
  } catch (e) {
    $('resume').textContent = '';
    erreur(messageCatalogue(e));
    return;
  }
  if (!CATALOGUE.pays.length) { $('resume').textContent = ''; erreur('Aucun pays disponible dans l’API.'); return; }
  state.pays = CATALOGUE.pays[0].code;
  peuplerPays();
  await chargerPays();
}

let minuterie = null;
new ResizeObserver(() => {
  clearTimeout(minuterie);
  minuterie = setTimeout(() => rendre(false), 120);
}).observe($('app'));

window.addEventListener('beforeprint', () => {
  document.querySelectorAll('.fb-section').forEach((s) => { s.hidden = false; });
  rendre(true);
});
window.addEventListener('afterprint', () => ouvrir(ouvert));

demarrer();
