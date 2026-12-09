// Données et règles du prototype. Le moteur de génération reprend celui du site actuel
// (repos tous les 6 jours, veille/lendemain de repos, coupés, compensation), avec un hasard reproductible.

export const SHIFTS = {
  M:  { code: "M",  label: "Matin",          time: "7h20 – 13h10",  hours: 5.8333, present: [7, 8, 9, 10, 11, 12, 13] },
  AM: { code: "AM", label: "Après-midi",     time: "13h10 – 19h00", hours: 5.8333, present: [13, 14, 15, 16, 17, 18] },
  CP: { code: "CP", label: "Coupé",          time: "7h20 – 19h00",  hours: 9.9167, present: [7, 8, 9, 10, 11, 12, 15, 16, 17, 18] },
  AD: { code: "AD", label: "Administratif",  time: "8h30 – 17h00",  hours: 7,      present: [8, 9, 10, 11, 13, 14, 15, 16] },
  // Journée entière : seulement sur les dates d'une grille horaire « journée » (septembre…), horaires réglés dans la grille
  J:  { code: "J",  label: "Journée",        time: "8h30 – 17h00",  hours: 7,      present: [8, 9, 10, 11, 13, 14, 15, 16] },
  R:  { code: "R",  label: "Repos hebdo",    time: "",              hours: 0,      present: [] },
  RC: { code: "RC", label: "Récup heures",   time: "",              hours: 0,      present: [] },
  IN: { code: "IN", label: "Indisponible",   time: "",              hours: 0,      present: [] },
};
export const WORK = ["M", "AM", "CP", "AD", "J"];
// Demi-journées couvertes par un horaire (comptage du minimum) : la journée et le coupé couvrent les deux
export const matinDe = (t) => t === "M" || t === "CP" || t === "J";
export const apremDe = (t) => t === "AM" || t === "CP" || t === "J";
// Codes d'absence : la liste se règle dans Réglages (definirAbsences). OFF = tous les codes connus,
// OFF_ACTIFS = ceux proposés dans les menus (un type retiré reste lisible dans les anciens plannings).
export const OFF = ["R", "RC", "IN"];
export const OFF_ACTIFS = ["R", "RC", "IN"];
export const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

/* ---------- Grilles horaires (onglet « Plans et horaires » du site Réservations) ----------
   Une grille peut changer les horaires de l'équipe sur une période (septembre…).
   equipe : { M: { debut: "08:50", fin: "13:00" }, CP: { debut, fin, pause_debut, pause_fin }, … } ; absent = horaires de base.
   Les mois clôturés gardent les horaires figés à la clôture (archive.horaires ; aucun = horaires de base). */
const _HOR = { grilles: [], progs: [], figes: {} };
export function installerGrilles(grilles, progs) { _HOR.grilles = grilles || []; _HOR.progs = progs || []; }
/** Espace de test : ses propres horaires (Réglages › Espace de test), jamais les vraies grilles du site Réservations.
 *  liste : [{ id, nom, du, au, equipe, cree }] */
export function installerGrillesTest(liste) {
  const l = Array.isArray(liste) ? liste : [];
  installerGrilles(l.map((x) => ({ id: x.id, nom: x.nom, equipe: x.equipe })), l.map((x) => ({ grille_id: x.id, date_debut: x.du, date_fin: x.au, created_at: x.cree || "" })));
}
export function figerHoraires(archives) {
  _HOR.figes = {};
  (archives || []).forEach((a) => { _HOR.figes[a.mk] = a.horaires || {}; });
}
const _jours = (p) => (new Date(p.date_fin) - new Date(p.date_debut)) / 864e5;
// Horaires d'équipe d'une grille en service à une date (même règle que grille_du_jour() en base)
function equipeGrille(dk) {
  const p = _HOR.progs.filter((x) => dk >= x.date_debut && dk <= x.date_fin)
    .sort((a, b) => _jours(a) - _jours(b) || String(b.created_at || "").localeCompare(String(a.created_at || "")))[0];
  const g = (p && _HOR.grilles.find((x) => x.id === p.grille_id)) || _HOR.grilles.find((x) => x.par_defaut);
  return g?.equipe || null;
}
export function equipeDuJour(dk) {
  if (!dk) return null;
  const f = _HOR.figes[dk.slice(0, 7)];
  if (f) return f[dk] || null;
  return equipeGrille(dk);
}
/** Horaires d'équipe des jours d'un mois qui sortent de la base (à figer dans l'archive à la clôture). */
export function horairesDuMois(mk) {
  const out = {}, [y, m] = mk.split("-").map(Number), n = new Date(y, m, 0).getDate();
  for (let j = 1; j <= n; j++) { const dk = `${mk}-${String(j).padStart(2, "0")}`, e = equipeGrille(dk); if (e) out[dk] = e; }
  return out;
}
const _min = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
const _hfr = (t) => { const [h, m] = String(t).split(":"); return `${Number(h)}h${m || "00"}`; };
// Heures de présence (Couverture) : on compte l'heure si l'on y travaille et que la pause n'en prend pas plus de 30 min
function _presence(e) {
  const deb = _min(e.debut), fin = _min(e.fin), pd = e.pause_debut ? _min(e.pause_debut) : null, pf = e.pause_fin ? _min(e.pause_fin) : null;
  const inter = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
  return HOURS.filter((h) => inter(h * 60, h * 60 + 60, deb, fin) > 0 && (pd == null || inter(h * 60, h * 60 + 60, pd, pf) <= 30));
}
/** Heures sup d'une case. Un coupé de compensation garde « coupé − matin » de base (OT_ADD) dans ot :
 *  avec une grille, la part ajoutée devient « coupé − matin » du jour. */
export function otCase(c, dk) {
  const ot = Number(c?.ot) || 0;
  if (!c?.comp || !equipeDuJour(dk)) return ot;
  return Math.max(0, ot - (SHIFTS.CP.hours - SHIFTS.M.hours) + shiftDu("CP", dk).hours - shiftDu("M", dk).hours);
}
/** Jour en « journée entière » : grille horaire en mode journée (les handiplagistes font J ou repos). */
export const estJournee = (dk) => equipeDuJour(dk)?.mode === "journee";
/** Minimum de handiplagistes par demi-journée ce jour-là (journée entière : minimum réglé dans la grille). */
export function minDuJour(dk, minHalf) {
  const e = equipeDuJour(dk);
  return e?.mode === "journee" && Number(e.min) > 0 ? Number(e.min) : minHalf;
}
/** Horaires proposés ce jour-là dans les menus. */
export const horairesDuJour = (dk) => (estJournee(dk) ? ["J", "AD"] : ["M", "AM", "CP", "AD"]);
/** Plages de présence d'un horaire à une date ([["07:20", "13:10"], …]) ; null = horaires de base. */
export function plagesDu(type, dk) {
  const e = equipeDuJour(dk)?.[type];
  if (!e || !e.debut || !e.fin) return null;
  return e.pause_debut && e.pause_fin ? [[e.debut, e.pause_debut], [e.pause_fin, e.fin]] : [[e.debut, e.fin]];
}
/** Horaire d'un type de case à une date : celui de la grille du jour, sinon celui de base. */
export function shiftDu(type, dk) {
  const s = SHIFTS[type];
  if (!s || !WORK.includes(type)) return s;
  const e = equipeDuJour(dk)?.[type];
  if (!e || !e.debut || !e.fin) return s;
  const pause = e.pause_debut && e.pause_fin ? Math.max(0, _min(e.pause_fin) - _min(e.pause_debut)) : 0;
  return { ...s, time: `${_hfr(e.debut)} – ${_hfr(e.fin)}`, hours: Math.max(0, _min(e.fin) - _min(e.debut) - pause) / 60, present: _presence(e), grille: true };
}
export const OT_ADD = SHIFTS.CP.hours - SHIFTS.M.hours; // ~4h05 : une demi-journée complétée en coupé

export const ROLES = {
  chef: { label: "Chef·fe d’équipe", short: "Chef·fe" },
  adm: { label: "Administratif", short: "Adm." },
  agent: { label: "Handiplagiste", short: "Handi." },
};

export const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const WD = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
export const WD_FULL = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
// Accord avec le nombre : « (s) » devient « s » au-delà de 1, et disparaît sinon (jamais de « (s) » à l'écran)
export const accord = (n, texte) => texte.replace(/\(s\)/g, Number(n) > 1 ? "s" : "");
export const MONTHS_ABBR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const fmtH = (h) => { const t = Math.round((h || 0) * 60), hh = Math.floor(t / 60), mm = t % 60; return mm ? `${hh}h${String(mm).padStart(2, "0")}` : `${hh}h`; };
export const dayLabel = (d) => `${WD_FULL[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]}`;
export const shortDay = (d) => `${WD[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;

export function monthsInSeason(open, close) {
  const o = parseDate(open), c = parseDate(close);
  const out = []; let y = o.getFullYear(), m = o.getMonth();
  while (y < c.getFullYear() || (y === c.getFullYear() && m <= c.getMonth())) { out.push(`${y}-${String(m + 1).padStart(2, "0")}`); m++; if (m > 11) { m = 0; y++; } }
  return out;
}
export function monthDates(mk, open, close) {
  const [y, m] = mk.split("-").map(Number);
  const first = new Date(y, m - 1, 1), last = new Date(y, m, 0), o = parseDate(open), c = parseDate(close);
  const out = [];
  for (let d = first < o ? o : first; d <= (last > c ? c : last); d = addDays(d, 1)) out.push(new Date(d));
  return out;
}
export const monthName = (mk) => cap(MONTHS_FR[Number(mk.split("-")[1]) - 1]);
// « de juillet », « d’août »
export const deM = (name) => { const m = name.toLowerCase(); return /^[aeiouyâàéèêîôûh]/.test(m) ? `d’${m}` : `de ${m}`; };

/* ---------- Personnes ---------- */
export const fullName = (a) => `${a.first} ${(a.last || "").toUpperCase()}`.trim();
export const uid = () => Math.random().toString(36).slice(2, 9);
// Identité stable d'une personne d'un mois à l'autre (les fiches de chaque mois ont leur propre id)
export const norm = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
export const pkey = (a) => `${norm(a.first)}|${norm(a.last)}`;
export const newAgent = () => ({ id: uid(), first: "", last: "", role: "agent", restDay: 2 });

/* ---------- Moteur de génération (règles identiques à l'ancien site) ---------- */
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * prior : heures déjà faites plus tôt dans la saison, par id de fiche du mois ({ id: heures }).
 * Sert à équilibrer : repos en plus, coupés et compensations vont en priorité là où il faut.
 * rules : conditions du mois déjà résolues (resoudreConditions).
 * suite : pour chaque fiche, les cases des 7 jours qui précèdent le mois ({ id: [case, …] }, du plus ancien
 * au plus récent) : le rythme de repos continue celui du mois précédent (jamais plus de 6 jours d'affilée).
 * Coupés : jamais plus d'un coupé prévu par semaine et par personne (au-delà, plus de 8 h sup dans la semaine).
 */
export function buildPlanning(team, mDates, minHalf = 4, seed, prior = {}, rules = null, suite = null) {
  if (!mDates.length || !team.length) return {};
  const R = rules || RULES_VIDES;
  const rand = seed == null ? Math.random : rng(seed);
  const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const chefList = team.filter((a) => a.role === "chef"), agentList = team.filter((a) => a.role === "agent");
  const byId = Object.fromEntries(team.map((a) => [a.id, a]));
  const startDate = mDates[0], offset = {};
  const P = (id) => prior[id] || 0;
  // Conditions : règle d'une personne un jour donné, et règles de la personne sur le mois
  const dayRule = (id, dk) => R.days[id]?.[dk] || null;
  const pr = (id) => R.people[id] || {};
  const minFor = (dk, h) => Math.max(minDuJour(dk, minHalf), R.minDay[dk]?.[h] || 0);
  const noCP = (id, dk, strict) => (pr(id).noCP && (strict || !pr(id).noCPSoft)) || (dayRule(id, dk)?.noCP && (strict || !dayRule(id, dk).noCPSoft));
  const onlyHalf = (id, dk, strict) => { const r = dayRule(id, dk); return r?.only && (strict || !r.onlySoft) ? r.only : null; };
  const hMaxOk = (id, extra, strict) => { const p = pr(id); return p.hMax == null || (!strict && p.hSoft) || H[id] - P(id) + extra <= p.hMax + 0.001; }; // heures du mois
  const H = {};
  // Repos tous les 6 jours. Sur un mois incomplet certains ont un repos de plus :
  // il revient à ceux qui ont le plus d'heures cumulées (décalage 0 = le plus de repos)
  const ordre = shuffle(agentList).sort((x, y) => P(y.id) - P(x.id));
  ordre.forEach((a, i) => { offset[a.id] = i % 6; });
  // Suite du mois précédent : k jours travaillés d'affilée juste avant le mois → premier repos au plus tard
  // au jour 5 − k (jamais plus de 6 jours d'affilée). Si un repos figure dans les 7 derniers jours, le rythme
  // est connu et continue exactement ; sinon la répartition habituelle est gardée, en avançant le repos si besoin
  // vers le jour où il y a le moins de repos.
  if (suite) {
    const used = [0, 0, 0, 0, 0, 0]; agentList.forEach((a) => used[offset[a.id]]++);
    agentList.forEach((a) => {
      const avant = suite[a.id];
      if (!Array.isArray(avant) || !avant.length) return;
      let k = 0;
      for (let i = avant.length - 1; i >= 0 && avant[i] && WORK.includes(avant[i].type); i--) k++;
      const limite = Math.max(0, 5 - k);
      let o = offset[a.id];
      if (avant.some((c) => c?.type === "R")) o = limite;
      else if (o > limite) o = [...Array(limite + 1).keys()].sort((x, y) => used[x] - used[y] || y - x)[0];
      used[offset[a.id]]--; offset[a.id] = o; used[o]++;
    });
  }
  const dayIndex = (date) => Math.round((date - startDate) / 86400000);
  // Personnes avec des conditions : le rythme de repos est décalé si cela évite un repos un jour de présence
  // obligatoire (ou le place sur un repos demandé), en gardant les repos répartis entre les jours
  if (Object.keys(R.days).length) {
    const used = [0, 0, 0, 0, 0, 0]; ordre.forEach((a) => used[offset[a.id]]++);
    const score = (a, o) => mDates.reduce((s, d) => {
      if ((((dayIndex(d) - o) % 6) + 6) % 6 !== 0) return s;
      const r = dayRule(a.id, keyOf(d));
      return s + (r?.must ? (r.mustSoft ? 3 : 10) : 0) + (r?.off === "R" ? -2 : 0) + (r?.only ? 1 : 0);
    }, 0);
    ordre.forEach((a) => {
      if (!R.days[a.id] || score(a, offset[a.id]) <= 0) return;
      const u = (o) => used[o] - (o === offset[a.id] ? 1 : 0);
      let best = offset[a.id], bestS = score(a, best) * 4 + u(best);
      for (let o = 0; o < 6; o++) { const s = score(a, o) * 4 + u(o); if (s < bestS) { best = o; bestS = s; } }
      used[offset[a.id]]--; offset[a.id] = best; used[best]++;
    });
  }
  // Binômes : même rythme de repos (la coupure de 48 h les place alors sur la même demi-journée) ;
  // personnes à séparer : rythmes différents (sinon la coupure de 48 h les mettrait ensemble)
  R.pairs.forEach((p) => {
    if (byId[p.a]?.role !== "agent" || byId[p.b]?.role !== "agent") return;
    if (p.ensemble) offset[p.b] = offset[p.a];
    else if (offset[p.a] === offset[p.b]) {
      const pris = (o) => agentList.filter((x) => x.id !== p.b && offset[x.id] === o).length;
      offset[p.b] = [0, 1, 2, 3, 4, 5].filter((o) => o !== offset[p.a]).sort((x, y) => pris(x) - pris(y) || Math.abs(((x - offset[p.a] + 9) % 6) - 3) - Math.abs(((y - offset[p.a] + 9) % 6) - 3))[0];
    }
  });
  const isRest = (a, date) => a.role === "chef" ? date.getDay() === a.restDay : a.role === "adm" ? date.getDay() === 3 || date.getDay() === 4 : (((dayIndex(date) - offset[a.id]) % 6) + 6) % 6 === 0;
  const prefAt = (a, date) => (isRest(a, addDays(date, 1)) ? "M" : isRest(a, addDays(date, -1)) ? "AM" : null);
  // Demi-journée voulue : condition obligatoire, puis coupure de 48 h, puis souhait
  const want = (a, date) => { const dk = keyOf(date), r = dayRule(a.id, dk); return onlyHalf(a.id, dk) || prefAt(a, date) || r?.only || r?.pref || null; };
  const other = (h) => (h === "M" ? "AM" : "M");
  const next = {}, morn = {};
  team.forEach((a) => { morn[a.id] = 0; next[a.id] = {}; });

  mDates.forEach((d, di) => {
    const dk = keyOf(d);
    const set = (id, type) => { next[id][dk] = { type, ot: 0 }; };
    const resting = new Set(team.filter((a) => isRest(a, d)).map((a) => a.id));
    // Absences et repos imposés par une condition obligatoire
    const forcedOff = new Map();
    team.forEach((a) => { const r = dayRule(a.id, dk); if (r?.off && !r.offSoft && !resting.has(a.id)) forcedOff.set(a.id, r.off); });
    // Absences souhaitées : accordées si l'effectif du jour le permet
    const souhaits = team.filter((a) => a.role !== "adm" && dayRule(a.id, dk)?.offSoft && !resting.has(a.id) && !forcedOff.has(a.id));
    if (souhaits.length) {
      let dispo = team.filter((a) => a.role !== "adm" && !resting.has(a.id) && !forcedOff.has(a.id)).length;
      shuffle(souhaits).forEach((a) => { if (dispo - 1 >= minFor(dk, "M") + minFor(dk, "AM")) { forcedOff.set(a.id, dayRule(a.id, dk).off); dispo--; } });
    }
    team.filter((a) => a.role === "adm").forEach((a) => set(a.id, resting.has(a.id) ? "R" : forcedOff.get(a.id) || "AD"));
    team.filter((a) => a.role !== "adm" && resting.has(a.id)).forEach((a) => set(a.id, "R"));
    forcedOff.forEach((t, id) => { if (byId[id].role !== "adm") set(id, t); });
    const out = (a) => resting.has(a.id) || forcedOff.has(a.id);
    const chefsIn = chefList.filter((c) => !out(c)).sort((x, y) => morn[x.id] - morn[y.id]);
    const othersIn = agentList.filter((a) => !out(a));
    const n = chefsIn.length + othersIn.length;
    const mSize = di % 2 === 0 ? Math.ceil(n / 2) : Math.floor(n / 2);
    let mLeft = mSize, amLeft = n - mSize;
    const toM = (id) => { set(id, "M"); morn[id]++; mLeft--; };
    const toAM = (id) => { set(id, "AM"); amLeft--; };
    if (chefsIn.length === 2) {
      const [c0, c1] = chefsIn, p0 = want(c0, d), p1 = want(c1, d);
      let s0 = p0 || (p1 ? other(p1) : di % 2 === 0 ? "M" : "AM");
      if (!onlyHalf(c0.id, dk)) { if (s0 === "M" && mLeft <= 0) s0 = "AM"; if (s0 === "AM" && amLeft <= 0) s0 = "M"; }
      if (s0 === "M") { toM(c0.id); toAM(c1.id); } else { toAM(c0.id); toM(c1.id); }
    } else if (chefsIn.length === 1) {
      let s = want(chefsIn[0], d) || (di % 2 === 0 ? "M" : "AM");
      if (!onlyHalf(chefsIn[0].id, dk)) { if (s === "M" && mLeft <= 0) s = "AM"; if (s === "AM" && amLeft <= 0) s = "M"; }
      if (s === "M") toM(chefsIn[0].id); else toAM(chefsIn[0].id);
    }
    const ord = (arr) => shuffle(arr).sort((x, y) => morn[x.id] - morn[y.id]);
    // Demi-journée imposée par une condition obligatoire : placée d'abord, quoi qu'il arrive
    const imposes = othersIn.filter((a) => onlyHalf(a.id, dk));
    if (imposes.length) {
      ord(imposes.filter((a) => onlyHalf(a.id, dk) === "M")).forEach((a) => toM(a.id));
      ord(imposes.filter((a) => onlyHalf(a.id, dk) === "AM")).forEach((a) => toAM(a.id));
    }
    const libres = imposes.length ? othersIn.filter((a) => !onlyHalf(a.id, dk)) : othersIn;
    const leftover = [];
    ord(libres.filter((a) => want(a, d) === "M")).forEach((a) => { if (mLeft > 0) toM(a.id); else leftover.push(a); });
    ord(libres.filter((a) => want(a, d) === "AM")).forEach((a) => { if (amLeft > 0) toAM(a.id); else leftover.push(a); });
    ord(libres.filter((a) => want(a, d) == null).concat(leftover)).forEach((a) => { if (mLeft > 0) toM(a.id); else toAM(a.id); });
    [...chefList, ...agentList].forEach((a) => {
      const c = next[a.id][dk]; if (!c) return;
      const p = prefAt(a, d);
      if (p === "M" && c.type === "M") c.tag = "VR"; else if (p === "AM" && c.type === "AM") c.tag = "LR";
    });
  });
  // Heures projetées de chacun : cumul de la saison + heures du mois après la répartition matin / après-midi
  team.forEach((a) => { H[a.id] = P(a.id) + mDates.reduce((s, d) => s + (shiftDu(next[a.id][keyOf(d)]?.type, keyOf(d))?.hours || 0), 0); });
  // Coupés prévus : 2 à 3 par mois complet comme avant, mais les coupés « en plus » vont aux moins chargés
  const N = mDates.length, group = [...agentList, ...chefList];
  // Semaine (du lundi) d'un jour, et coupés d'une personne dans cette semaine
  const semaineDe = (d) => keyOf(addDays(d, -((d.getDay() + 6) % 7)));
  // Les jours du mois précédent de la même semaine comptent aussi (semaine à cheval sur deux mois)
  const joursAvant = Array.from({ length: 7 }, (_, i) => addDays(mDates[0], i - 7));
  const coupesAvant = (id, s) => (suite?.[id] || []).filter((c, i) => c?.type === "CP" && semaineDe(joursAvant[i]) === s).length;
  const coupesSemaine = (id, d, sauf) => { const s = semaineDe(d); return coupesAvant(id, s) + mDates.filter((x) => keyOf(x) !== sauf && semaineDe(x) === s && next[id][keyOf(x)]?.type === "CP").length; };
  const minC = Math.round((2 * N) / 28), maxC = Math.max(minC, Math.round((3 * N) / 28));
  const maxCde = (id) => (pr(id).cpMax != null ? pr(id).cpMax : maxC);
  const extra = Math.round(((2.5 * N) / 28 - minC) * group.length);
  const target = Object.fromEntries(group.map((a) => [a.id, minC]));
  shuffle(group).sort((x, y) => H[x.id] - H[y.id]).slice(0, Math.max(0, extra)).forEach((a) => { target[a.id] = Math.min(maxC, target[a.id] + 1); });
  group.forEach((a) => {
    const p = pr(a.id);
    if (p.cpMax != null) target[a.id] = Math.min(target[a.id], p.cpMax);
    if (p.cpMin != null) target[a.id] = Math.max(target[a.id], p.cpMin);
    if (p.hMax != null && !p.hSoft) target[a.id] = Math.min(target[a.id], Math.max(0, Math.floor((p.hMax - (H[a.id] - P(a.id)) + 0.001) / OT_ADD)));
    const neutral = mDates.filter((d) => { const k = keyOf(d), c = next[a.id][k]; return c && (c.type === "M" || c.type === "AM") && prefAt(a, d) == null && !noCP(a.id, k) && !dayRule(a.id, k)?.only; });
    // Un coupé par semaine au plus : on parcourt les jours possibles au hasard en sautant les semaines déjà prises
    const picked = [], prises = new Set();
    for (const d of shuffle(neutral)) { if (picked.length >= target[a.id]) break; if (prises.has(semaineDe(d)) || coupesAvant(a.id, semaineDe(d))) continue; picked.push(d); prises.add(semaineDe(d)); }
    picked.forEach((d) => { const c = next[a.id][keyOf(d)]; c.half = c.type; c.type = "CP"; });
    H[a.id] += picked.length * (SHIFTS.CP.hours - SHIFTS.M.hours);
  });
  const coversH = (id, dk, h) => { const c = next[id][dk]; return c.type === h || c.type === "CP"; };
  // Compensation : à la personne la moins chargée ; les chef·fes comptent pour 95 % de leurs heures,
  // ils en prennent donc un peu plus (règle conservée de l'ancien site). Jamais à quelqu'un qui ne peut pas
  // faire de coupé ce jour-là (condition), sauf s'il n'y a vraiment personne d'autre.
  const wkey = (id) => H[id] * (byId[id].role === "chef" ? 0.95 : 1);
  const peutCompleter = (id, dk, strict) => !noCP(id, dk, strict) && !onlyHalf(id, dk, strict) && hMaxOk(id, OT_ADD, strict);
  mDates.forEach((d) => {
    const dk = keyOf(d);
    ["M", "AM"].forEach((short) => {
      let guard = 0;
      while (team.filter((a) => coversH(a.id, dk, short)).length < minFor(dk, short) && guard++ < 30) {
        const oth = other(short);
        const base = team.filter((a) => next[a.id][dk].type === oth);
        let pool = base.filter((a) => !next[a.id][dk].tag);
        if (!pool.length) pool = base;
        // Conditions : d'abord ceux qui ne gênent aucune condition, puis aucune obligatoire ; en dernier recours
        // (personne d'autre), le minimum passe avant : la condition enfreinte est alors signalée
        if (R.any) { const strict = pool.filter((a) => peutCompleter(a.id, dk, true)); const souple = pool.filter((a) => peutCompleter(a.id, dk, false)); pool = strict.length ? strict : souple.length ? souple : pool; }
        const pick = shuffle(pool).sort((x, y) => (coupesSemaine(x.id, d, dk) > 0) - (coupesSemaine(y.id, d, dk) > 0) || wkey(x.id) - wkey(y.id))[0];
        if (!pick) break;
        next[pick.id][dk] = { ...next[pick.id][dk], type: "CP", tag: null, comp: true, compHalf: short, ot: (next[pick.id][dk].ot || 0) + OT_ADD };
        H[pick.id] += OT_ADD;
        // Déjà un coupé prévu cette semaine : il redevient une demi-journée, si ce jour-là garde le minimum
        if (coupesSemaine(pick.id, d, dk) > 0) {
          const s = semaineDe(d);
          const prevu = mDates.find((x) => {
            const k2 = keyOf(x), c = next[pick.id][k2];
            return k2 !== dk && semaineDe(x) === s && c.type === "CP" && !c.comp && c.half && team.filter((t) => coversH(t.id, k2, other(c.half))).length > minFor(k2, other(c.half));
          });
          if (prevu) { const k2 = keyOf(prevu), c = next[pick.id][k2]; next[pick.id][k2] = { ...c, type: c.half, half: undefined }; H[pick.id] -= OT_ADD; }
        }
      }
    });
  });
  // Rééquilibrage : tant qu'un écart dépasse un coupé (4h05), on transfère un coupé, le même jour,
  // de la personne la plus chargée vers une moins chargée qui fait la même demi-journée.
  // L'effectif matin / après-midi ne bouge pas ; coupure de 48 h, règle des chef·fes et conditions respectées.
  const K = (id) => H[id] * (byId[id].role === "chef" ? 0.95 : 1);
  const people = team.filter((a) => a.role !== "adm");
  const coupesPrevus = (id) => mDates.filter((d) => { const c = next[id][keyOf(d)]; return c.type === "CP" && !c.comp; }).length;
  const chefsOk = (dk) => { const t = chefList.map((c) => next[c.id][dk]?.type).filter((x) => x === "M" || x === "AM"); return !(chefList.length === 2 && t.length === 2 && t[0] === t[1]); };
  const recoit = (id, dk) => !R.any || peutCompleter(id, dk, true);
  const cede = (id) => !R.any || pr(id).cpMin == null || coupesPrevus(id) > pr(id).cpMin;
  const tryMove = (hi, lo) => {
    for (const d of shuffle(mDates)) {
      const dk = keyOf(d), ch = next[hi][dk], cl = next[lo][dk];
      if (ch.type !== "CP" || cl.tag || (cl.type !== "M" && cl.type !== "AM")) continue;
      const half = ch.comp ? other(ch.compHalf) : ch.half;
      if (half !== cl.type) continue;
      if (!ch.comp && coupesPrevus(lo) >= maxCde(lo)) continue; // jamais plus de 2 à 3 coupés prévus par mois
      if (!recoit(lo, dk) || (!ch.comp && !cede(hi))) continue;
      if (coupesSemaine(lo, d, dk) > 0) continue; // un coupé par semaine au plus
      const before = [{ ...ch }, { ...cl }];
      if (ch.comp) {
        next[lo][dk] = { ...cl, type: "CP", tag: null, comp: true, compHalf: ch.compHalf, ot: (cl.ot || 0) + OT_ADD };
        next[hi][dk] = { ...ch, type: half, comp: false, compHalf: null, tag: null, ot: Math.max(0, (ch.ot || 0) - OT_ADD) };
      } else {
        next[lo][dk] = { ...cl, type: "CP", half: cl.type, tag: null };
        next[hi][dk] = { ...ch, type: half, half: undefined, tag: null };
      }
      if (!chefsOk(dk)) { next[hi][dk] = before[0]; next[lo][dk] = before[1]; continue; }
      H[hi] -= OT_ADD; H[lo] += OT_ADD;
      return true;
    }
    // Sinon, coupé prévu déplacé d'un jour à l'autre, si le jour d'origine garde au moins le minimum
    if (coupesPrevus(lo) >= maxCde(lo) || !cede(hi)) return false;
    const covers = (dk, h) => team.filter((a) => { const t = next[a.id][dk]?.type; return t === h || t === "CP"; }).length;
    const fromDays = shuffle(mDates).filter((d) => { const c = next[hi][keyOf(d)]; return c.type === "CP" && !c.comp && covers(keyOf(d), other(c.half)) > minFor(keyOf(d), other(c.half)); });
    const toDays = shuffle(mDates).filter((d) => { const c = next[lo][keyOf(d)]; return (c.type === "M" || c.type === "AM") && !c.tag && prefAt(byId[lo], d) == null && recoit(lo, keyOf(d)) && coupesSemaine(lo, d, keyOf(d)) === 0; });
    for (const dh of fromDays) {
      for (const dl of toDays) {
        const kh = keyOf(dh), kl = keyOf(dl);
        if (kh === kl) continue;
        const ch = next[hi][kh], cl = next[lo][kl];
        next[hi][kh] = { ...ch, type: ch.half, half: undefined, tag: null };
        next[lo][kl] = { ...cl, type: "CP", half: cl.type, tag: null };
        if (chefsOk(kh) && chefsOk(kl)) { H[hi] -= OT_ADD; H[lo] += OT_ADD; return true; }
        next[hi][kh] = ch; next[lo][kl] = cl;
      }
    }
    return false;
  };
  for (let guard = 0; guard < 300; guard++) {
    const order = [...people].sort((x, y) => K(y.id) - K(x.id));
    let moved = false;
    for (let i = 0; i < order.length && !moved; i++) {
      for (let j = order.length - 1; j > i && !moved; j--) {
        if (K(order[i].id) - K(order[j].id) <= OT_ADD) break;
        moved = tryMove(order[i].id, order[j].id);
      }
    }
    if (!moved) break;
  }
  // Maximum d'heures obligatoire encore dépassé : repos en plus, les jours où l'effectif est le plus confortable
  team.forEach((a) => {
    const p = pr(a.id);
    if (p.hMax == null || p.hSoft || a.role === "adm") return;
    const heures = () => mDates.reduce((s, d) => { const c = next[a.id][keyOf(d)], dk = keyOf(d); return s + (WORK.includes(c?.type) ? (c.comp ? shiftDu("M", dk).hours : shiftDu(c.type, dk).hours) + otCase(c, dk) : 0); }, 0);
    const marge = (dk) => { const t = next[a.id][dk].type; return team.filter((x) => coversH(x.id, dk, t)).length - minFor(dk, t); };
    let guard = 0;
    while (heures() > p.hMax + 0.001 && guard++ < 31) {
      const cand = mDates.map(keyOf).filter((dk) => { const c = next[a.id][dk]; return (c.type === "M" || c.type === "AM") && !c.tag && !dayRule(a.id, dk)?.must && marge(dk) > 0; })
        .sort((x, y) => marge(y) - marge(x));
      if (!cand.length) break;
      next[a.id][cand[0]] = { type: "R", ot: 0 };
      H[a.id] -= SHIFTS.M.hours;
    }
  });
  // Conditions entre personnes et règles d'équipe (binômes, personnes à séparer, étiquettes par demi-journée,
  // horaires préférés) : échanges matin ↔ après-midi entre deux personnes de même fonction, le même jour,
  // tant que cela améliore la situation. L'effectif de chaque demi-journée ne change pas.
  if (R.pairs.length || R.tagRules.length || R.prefs) {
    const halves = (t) => (t === "CP" ? ["M", "AM"] : t === "M" || t === "AM" ? [t] : []);
    const cote = (t1, t2) => halves(t1).some((h) => halves(t2).includes(h));
    const scoreJour = (dk) => {
      let s = 0;
      R.tagRules.forEach((tr) => ["M", "AM"].forEach((h) => {
        const c = team.filter((a) => (a.tags || []).includes(tr.tag) && halves(next[a.id][dk]?.type).includes(h)).length;
        if (c < tr.n) s += (tr.n - c) * (tr.soft ? 2 : 6);
      }));
      R.pairs.forEach((p) => {
        const A = next[p.a]?.[dk]?.type, B = next[p.b]?.[dk]?.type;
        if (!halves(A).length || !halves(B).length) return;
        // Jamais ensemble : chaque demi-journée partagée compte (deux coupés = 2) ; ensemble : 1 si aucune
        const communs = halves(A).filter((h) => halves(B).includes(h)).length;
        if (p.ensemble ? !communs : communs) s += (p.ensemble ? 1 : communs) * (p.soft ? 2 : 6);
      });
      team.forEach((a) => { const r = dayRule(a.id, dk), t = next[a.id][dk]?.type; const v = r?.pref || (r?.onlySoft && r.only); if (v && (t === "M" || t === "AM") && t !== v) s += 1; });
      return s;
    };
    const echangeable = (a, dk) => { const c = next[a.id][dk]; return c && (c.type === "M" || c.type === "AM") && !c.tag && !onlyHalf(a.id, dk); };
    // Transfert d'un coupé le même jour : x (en coupé) garde seulement la demi-journée g, y (qui faisait g)
    // passe en coupé. Chaque demi-journée garde le même effectif ; les heures sup éventuelles suivent le coupé.
    const transfert = (x, y, dk) => {
      const cx = next[x][dk], cy = next[y][dk], g = cy.type;
      const avant = [cx, cy];
      if (cx.comp) {
        next[y][dk] = { ...cy, type: "CP", tag: null, comp: true, compHalf: other(g), ot: (cy.ot || 0) + OT_ADD };
        next[x][dk] = { ...cx, type: g, comp: false, compHalf: null, tag: null, half: undefined, ot: Math.max(0, (cx.ot || 0) - OT_ADD) };
      } else {
        next[y][dk] = { ...cy, type: "CP", half: g, tag: null };
        next[x][dk] = { ...cx, type: g, half: undefined, tag: null };
      }
      return () => { next[x][dk] = avant[0]; next[y][dk] = avant[1]; };
    };
    const peutTransferer = (x, y, dk) => {
      const cx = next[x.id][dk], cy = next[y.id][dk];
      if (cx?.type !== "CP" || !cy || (cy.type !== "M" && cy.type !== "AM") || cy.tag || onlyHalf(y.id, dk)) return false;
      if (R.any && !peutCompleter(y.id, dk, true)) return false;
      // Pour respecter une condition, un coupé peut dépasser le nombre habituel (jamais un maximum fixé par condition)
      if (!cx.comp && ((pr(y.id).cpMax != null && coupesPrevus(y.id) >= pr(y.id).cpMax) || !cede(x.id))) return false;
      return true;
    };
    mDates.forEach((d) => {
      const dk = keyOf(d);
      for (let guard = 0; guard < 20; guard++) {
        const s0 = scoreJour(dk);
        if (!s0) break;
        let best = null, bestS = s0;
        for (const a of team) {
          for (const b of team) {
            if (b.id === a.id) continue;
            // 1. Échange matin ↔ après-midi entre deux personnes de même fonction
            if (b.id > a.id && b.role === a.role && echangeable(a, dk) && echangeable(b, dk) && next[a.id][dk].type !== next[b.id][dk].type) {
              const ta = next[a.id][dk].type, tb = next[b.id][dk].type;
              next[a.id][dk].type = tb; next[b.id][dk].type = ta;
              const s = chefsOk(dk) ? scoreJour(dk) : Infinity;
              next[a.id][dk].type = ta; next[b.id][dk].type = tb;
              if (s < bestS) { best = { k: "swap", a: a.id, b: b.id }; bestS = s; }
            }
            // 3. (ci-dessous) Coupé prévu de a déplacé vers un autre jour
            // 2. Transfert d'un coupé de a vers b
            if (a.role !== "adm" && b.role !== "adm" && peutTransferer(a, b, dk)) {
              const annuler = transfert(a.id, b.id, dk);
              const s = chefsOk(dk) ? scoreJour(dk) : Infinity;
              annuler();
              if (s < bestS) { best = { k: "cp", a: a.id, b: b.id }; bestS = s; }
            }
          }
        }
        // 3. Coupé prévu (sans heures sup) ramené à une demi-journée ce jour-là, si l'effectif le permet,
        //    et reporté sur un autre jour où il ne gêne rien
        for (const a of team) {
          const c = next[a.id][dk];
          if (a.role === "adm" || c?.type !== "CP" || c.comp || !c.half) continue;
          for (const garde of ["M", "AM"]) {
            const lache = other(garde);
            if (team.filter((x) => coversH(x.id, dk, lache)).length <= minFor(dk, lache)) continue;
            next[a.id][dk] = { ...c, type: garde, half: undefined, tag: null };
            const s = chefsOk(dk) ? scoreJour(dk) : Infinity;
            next[a.id][dk] = c;
            if (s < bestS) { best = { k: "report", a: a.id, garde }; bestS = s; }
          }
        }
        // 4. Une personne change de demi-journée, si celle qu'elle quitte garde plus que le minimum
        for (const a of team) {
          if (a.role === "adm" || !echangeable(a, dk)) continue;
          const t = next[a.id][dk].type;
          if (team.filter((x) => coversH(x.id, dk, t)).length <= minFor(dk, t)) continue;
          next[a.id][dk].type = other(t);
          const s = chefsOk(dk) ? scoreJour(dk) : Infinity;
          next[a.id][dk].type = t;
          if (s < bestS) { best = { k: "bascule", a: a.id }; bestS = s; }
        }
        // 5. Dernier recours, seulement pour une règle obligatoire : un coupé de compensation (heures sup)
        if (!best && R.tagRules.some((tr) => !tr.soft)) {
          for (const a of team) {
            if (a.role === "adm" || !echangeable(a, dk) || !(a.tags || []).length || (R.any && !peutCompleter(a.id, dk, true))) continue;
            const c = next[a.id][dk];
            next[a.id][dk] = { ...c, type: "CP", tag: null, comp: true, compHalf: other(c.type), ot: (c.ot || 0) + OT_ADD };
            const s = chefsOk(dk) ? scoreJour(dk) : Infinity;
            next[a.id][dk] = c;
            if (s < bestS) { best = { k: "complement", a: a.id }; bestS = s; }
          }
        }
        // 6. Dernier recours pour une condition « ensemble / jamais ensemble » obligatoire : une personne change
        //    de demi-journée même si celle qu'elle quitte tombe sous le minimum, et quelqu'un de l'autre
        //    demi-journée passe en coupé de compensation pour le rétablir (heures sup)
        if (!best && R.pairs.some((p) => !p.soft)) {
          for (const a of team) {
            if (a.role === "adm" || !echangeable(a, dk)) continue;
            const t = next[a.id][dk].type, va = other(t);
            next[a.id][dk].type = va;
            for (const b of team) {
              if (b.id === a.id || b.role === "adm" || !echangeable(b, dk) || next[b.id][dk].type !== va || (R.any && !peutCompleter(b.id, dk, true))) continue;
              const cb = next[b.id][dk];
              next[b.id][dk] = { ...cb, type: "CP", tag: null, comp: true, compHalf: t, ot: (cb.ot || 0) + OT_ADD };
              const ok = team.filter((x) => coversH(x.id, dk, t)).length >= minFor(dk, t);
              const s = ok && chefsOk(dk) ? scoreJour(dk) * 100 + wkey(b.id) / 1000 : Infinity;
              next[b.id][dk] = cb;
              if (s < bestS * 100) { best = { k: "basculeComp", a: a.id, b: b.id }; bestS = s / 100; }
            }
            next[a.id][dk].type = t;
          }
        }
        if (!best) break;
        if (best.k === "basculeComp") {
          const t = next[best.a][dk].type, cb = next[best.b][dk];
          next[best.a][dk].type = other(t);
          next[best.b][dk] = { ...cb, type: "CP", tag: null, comp: true, compHalf: t, ot: (cb.ot || 0) + OT_ADD };
          H[best.b] += OT_ADD;
          continue;
        }
        if (best.k === "complement") { const c = next[best.a][dk]; next[best.a][dk] = { ...c, type: "CP", tag: null, comp: true, compHalf: other(c.type), ot: (c.ot || 0) + OT_ADD }; H[best.a] += OT_ADD; continue; }
        if (best.k === "bascule") { next[best.a][dk].type = other(next[best.a][dk].type); continue; }
        if (best.k === "report") {
          const c = next[best.a][dk];
          next[best.a][dk] = { ...c, type: best.garde, half: undefined, tag: null };
          H[best.a] -= OT_ADD;
          const ailleurs = mDates.map(keyOf).find((k2) => {
            if (k2 === dk) return false;
            const c2 = next[best.a][k2];
            if (!c2 || (c2.type !== "M" && c2.type !== "AM") || c2.tag || (R.any && !peutCompleter(best.a, k2, true))) return false;
            const s2 = scoreJour(k2);
            next[best.a][k2] = { ...c2, type: "CP", half: c2.type, tag: null };
            const ok = chefsOk(k2) && scoreJour(k2) <= s2;
            if (!ok) next[best.a][k2] = c2;
            return ok;
          });
          if (ailleurs) H[best.a] += OT_ADD;
          continue;
        }
        if (best.k === "swap") { const tx = next[best.a][dk].type; next[best.a][dk].type = next[best.b][dk].type; next[best.b][dk].type = tx; }
        else { const ot = next[best.a][dk].comp ? OT_ADD : 0; transfert(best.a, best.b, dk); H[best.a] -= ot || OT_ADD; H[best.b] += ot || OT_ADD; }
      }
    });
  }
  team.forEach((a) => mDates.forEach((d) => { const c = next[a.id][keyOf(d)]; if (c) delete c.half; }));
  planifierJournees(next, team, mDates, R, rand);
  return next;
}

/** Réglages d'équipe d'un jour en journée entière (grille) : jours travaillés par semaine, repos d'affilée. */
export function reglesJournee(dk) {
  const e = equipeDuJour(dk);
  if (e?.mode !== "journee") return null;
  const jours = Math.min(7, Math.max(1, Number(e.jours_semaine) || 5));
  const repos = Math.min(Math.max(1, 7 - jours), Math.max(1, Number(e.repos_suite) || 2));
  return { jours, repos, min: Number(e.min) > 0 ? Number(e.min) : null };
}
/** Semaine type de 7 jours (true = journée travaillée) : les repos groupés par « repos » jours d'affilée,
 *  les journées réparties entre eux. Ex. 4 jours, repos 2 → J J R R J J R. */
export function semaineJournee(jours, repos) {
  const nbRepos = 7 - jours;
  if (!nbRepos) return Array(7).fill(true);
  const blocsR = [];
  for (let r = nbRepos; r > 0; r -= repos) blocsR.push(Math.min(repos, r));
  const blocsT = blocsR.map((_, i) => Math.floor(jours / blocsR.length) + (i < jours % blocsR.length ? 1 : 0));
  const out = [];
  blocsR.forEach((r, i) => { for (let k = 0; k < blocsT[i]; k++) out.push(true); for (let k = 0; k < r; k++) out.push(false); });
  return out;
}

/**
 * Jours « journée entière » (grille horaire, ex. septembre) : leurs propres règles, pas celles des mois classiques.
 *  - chaque handiplagiste (chef·fes compris, hors administratif) suit une semaine type réglée dans la grille :
 *    N journées par semaine, les repos groupés par jours d'affilée ; les semaines types sont décalées d'une
 *    personne à l'autre pour couvrir chaque jour au mieux, avec au moins un·e chef·fe par jour si possible ;
 *  - des personnes, seules comptent les absences, repos imposés et présences obligatoires (conditions) ;
 *  - le minimum par jour de la grille n'est pas forcé : un jour en dessous est signalé (renfort au besoin).
 * Les autres jours du mois gardent la génération habituelle.
 */
function planifierJournees(next, team, mDates, R, rand) {
  const jours = mDates.map(keyOf).filter((dk) => estJournee(dk));
  if (!jours.length) return;
  const regle = (id, dk) => R.days?.[id]?.[dk] || null;
  const t0 = parseDate(jours[0]);
  const idx = (dk) => Math.round((parseDate(dk) - t0) / 86400000);
  const travailType = (a, dk, o) => { const g = reglesJournee(dk); return semaineJournee(g.jours, g.repos)[(((idx(dk) + o) % 7) + 7) % 7]; };
  const pers = team.filter((a) => a.role !== "adm");
  const absent = (a, dk) => { const r = regle(a.id, dk); return r?.off && !r.offSoft ? r.off : null; };
  // Jours travaillés (hors absences) de chaque personne pour chacun des 7 décalages possibles de sa semaine type
  const trav = {};
  pers.forEach((a) => { trav[a.id] = [...Array(7).keys()].map((o) => jours.filter((dk) => travailType(a, dk, o) && !absent(a, dk))); });
  const mustRate = (a, o) => jours.some((dk) => regle(a.id, dk)?.must && !regle(a.id, dk).mustSoft && !travailType(a, dk, o));
  const interdit = Object.fromEntries(pers.map((a) => [a.id, [...Array(7).keys()].map((o) => mustRate(a, o))]));
  let cov, covChef, decalage;
  const compte = (a, o, f) => trav[a.id][o].forEach((dk) => { cov[dk] += f; if (a.role === "chef") covChef[dk] += f; });
  // Coût : écart de chaque jour à l'effectif moyen attendu (N journées sur 7 par personne), jour sans chef·fe très cher
  const moyenne = Object.fromEntries(jours.map((dk) => [dk, (pers.length * reglesJournee(dk).jours) / 7]));
  const cout = () => jours.reduce((s, dk) => s + (cov[dk] - moyenne[dk]) ** 2 + (covChef[dk] ? 0 : 1000), 0);
  const essai = () => {
    cov = Object.fromEntries(jours.map((dk) => [dk, 0])); covChef = Object.fromEntries(jours.map((dk) => [dk, 0])); decalage = {};
    // Chef·fes d'abord (un·e par jour si possible), puis les autres, chacun sur le décalage qui couvre le mieux
    const ordre = [...pers].map((a) => ({ a, r: rand() })).sort((x, y) => ((y.a.role === "chef") - (x.a.role === "chef")) || (x.r - y.r)).map((x) => x.a);
    ordre.forEach((a) => {
      let best = 0, bestS = -Infinity;
      for (let o = 0; o < 7; o++) {
        let sc = rand() * 0.01;
        jours.forEach((dk) => {
          const r = regle(a.id, dk), w = travailType(a, dk, o);
          if (w && !absent(a, dk)) sc += (a.role === "chef" ? 100 / (1 + covChef[dk]) : 0) + 10 / (1 + cov[dk]);
          if (!w && r?.must) sc -= r.mustSoft ? 5 : 50;     // présence demandée un jour de repos
          if (w && absent(a, dk)) sc -= 3;                  // journée perdue (absence ce jour-là)
          if (w && r?.off && r.offSoft) sc -= 2;            // absence souhaitée un jour travaillé
        });
        if (sc > bestS) { bestS = sc; best = o; }
      }
      decalage[a.id] = best; compte(a, best, 1);
    });
    // Équilibrage : on décale la semaine type d'une personne (puis de deux à la fois) tant que les jours
    // deviennent plus égaux, sans présence demandée tombant un jour de repos
    for (let tour = 0; tour < 30; tour++) {
      let mieux = false;
      pers.forEach((a) => {
        const o0 = decalage[a.id];
        let best = o0, bestC = cout();
        compte(a, o0, -1);
        for (let o = 0; o < 7; o++) {
          if (o === o0 || interdit[a.id][o]) continue;
          compte(a, o, 1); const c = cout(); compte(a, o, -1);
          if (c < bestC - 0.001) { best = o; bestC = c; }
        }
        compte(a, best, 1);
        if (best !== o0) { decalage[a.id] = best; mieux = true; }
      });
      if (!mieux) {
        let coup = null, coupC = cout();
        pers.forEach((a, i) => pers.slice(i + 1).forEach((b) => {
          const oa = decalage[a.id], ob = decalage[b.id];
          compte(a, oa, -1); compte(b, ob, -1);
          for (let x = 0; x < 7; x++) {
            if (interdit[a.id][x]) continue;
            compte(a, x, 1);
            for (let y = 0; y < 7; y++) {
              if ((x === oa && y === ob) || interdit[b.id][y]) continue;
              compte(b, y, 1); const c = cout(); compte(b, y, -1);
              if (c < coupC - 0.001) { coupC = c; coup = [a, x, b, y]; }
            }
            compte(a, x, -1);
          }
          compte(a, oa, 1); compte(b, ob, 1);
        }));
        if (coup) {
          const [a, x, b, y] = coup;
          compte(a, decalage[a.id], -1); compte(b, decalage[b.id], -1);
          decalage[a.id] = x; decalage[b.id] = y; compte(a, x, 1); compte(b, y, 1);
          mieux = true;
        }
      }
      if (!mieux) break;
    }
    return { cov, covChef, decalage, c: cout() };
  };
  // Plusieurs essais (ordres différents), on garde le plus équilibré
  let garde = null;
  for (let k = 0; k < 6; k++) { const e = essai(); if (!garde || e.c < garde.c) garde = e; }
  ({ cov, covChef, decalage } = garde);
  jours.forEach((dk) => {
    const min = reglesJournee(dk).min || 0;
    pers.forEach((a) => {
      const c = next[a.id]?.[dk] || {}, r = regle(a.id, dk);
      let type = travailType(a, dk, decalage[a.id]) ? "J" : "R";
      if (absent(a, dk)) type = absent(a, dk);
      else if (r?.must) type = "J";
      // Absence souhaitée : accordée si le jour garde son minimum
      else if (type === "J" && r?.off && r.offSoft && cov[dk] - 1 >= min) { type = r.off; cov[dk]--; }
      next[a.id][dk] = { ...c, type, comp: false, compHalf: null, ot: 0, tag: null };
    });
  });
}

/* ---------- Conditions de génération ---------- */
// Une condition : { id, type, force: "obligatoire" | "souhaitee", who: { uid, key, name } | null,
//   mois: "AAAA-MM" | null (null = toute la saison), note, source: "responsable" | "demande", ...paramètres }
export const CONDITIONS = {
  absence:   { label: "Absent·e", aide: "Ne travaille pas ces jours-là.", personne: true, dates: true },
  repos:     { label: "Repos imposé", aide: "Repos ces jours-là (compte comme repos, pas comme absence).", personne: true, dates: true },
  demi:      { label: "Seulement une demi-journée", aide: "Ces jours-là, seulement le matin ou seulement l’après-midi (pas de coupé).", personne: true, dates: true, half: true },
  presence:  { label: "Présence obligatoire", aide: "Doit travailler ces jours-là (formation, événement…).", personne: true, dates: true },
  pasCoupe:  { label: "Pas de coupé", aide: "Aucun coupé sur la période (dates facultatives : tout le mois sinon).", personne: true, dates: true, datesFacultatives: true },
  recurrent: { label: "Disponibilité chaque semaine", aide: "Certains jours de la semaine : absent·e, ou seulement le matin, ou seulement l’après-midi.", personne: true, jours: true },
  prefere:   { label: "Horaire préféré", aide: "De préférence le matin ou l’après-midi, quand c’est possible.", personne: true, half: true, toujoursSouhaitee: true },
  heures:    { label: "Heures sur le mois", aide: "Minimum et/ou maximum d’heures sur le mois.", personne: true, minmax: "h" },
  coupes:    { label: "Coupés sur le mois", aide: "Minimum et/ou maximum de coupés sur le mois.", personne: true, minmax: "" },
  affilee:   { label: "Jours d’affilée maximum", aide: "Nombre maximum de jours travaillés à la suite.", personne: true, max: true },
  ensemble:  { label: "Ensemble", aide: "Sur la même demi-journée quand les deux travaillent (binôme, tuteur…).", personne: true, autre: true },
  separes:   { label: "Jamais ensemble", aide: "Jamais sur la même demi-journée.", personne: true, autre: true },
  tagMin:    { label: "Règle d’équipe", aide: "Au moins N personnes avec une étiquette (ex. « ancien ») sur chaque demi-journée.", tag: true },
  effectif:  { label: "Effectif renforcé", aide: "Effectif minimum plus élevé certains jours (événement…).", dates: true, halfOpt: true, n: true },
  note:      { label: "Note libre", aide: "Affichée aux responsables, sans effet sur la génération.", personne: true, personneFacultative: true },
};
const RULES_VIDES = { days: {}, people: {}, pairs: [], tagRules: [], minDay: {}, prefs: false, any: false };
const joursDe = (c, mDates) => mDates.map(keyOf).filter((dk) => (!c.du || dk >= c.du) && (!c.au || dk <= c.au));
// Conditions qui concernent un mois (celles du mois et celles de toute la saison)
// (une condition datée concerne les mois que ses dates touchent, même si elle déborde sur le mois suivant)
// Même contenu, quel que soit l'ordre des champs (après une fusion, l'ordre peut changer)
const trie = (x) => (Array.isArray(x) ? x.map(trie) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, trie(x[k])])) : x);
export const memeContenu = (a, b) => JSON.stringify(trie(a)) === JSON.stringify(trie(b));
export const conditionsDuMois = (conditions, mk) => (conditions || []).filter((c) => (!c.mois || c.mois === mk)
  && (!c.du || (c.du.slice(0, 7) <= mk && (c.au || c.du).slice(0, 7) >= mk)));
/** Traduit les conditions d'un mois en règles pour le moteur, pour les fiches de l'équipe de ce mois. */
export function resoudreConditions(conditions, team, mDates, mk) {
  const R = { days: {}, people: {}, pairs: [], tagRules: [], minDay: {}, prefs: false, any: false };
  const day = (id, dk) => ((R.days[id] ||= {})[dk] ||= {});
  conditionsDuMois(conditions, mk).forEach((c) => {
    const soft = c.force === "souhaitee";
    const p = c.who ? findPerson(team, c.who.uid, c.who.key) : null;
    if (CONDITIONS[c.type]?.personne && !CONDITIONS[c.type]?.personneFacultative && !p) return;
    R.any = true;
    switch (c.type) {
      case "absence": joursDe(c, mDates).forEach((dk) => Object.assign(day(p.id, dk), { off: "IN", offSoft: soft })); break;
      case "repos": joursDe(c, mDates).forEach((dk) => Object.assign(day(p.id, dk), { off: "R", offSoft: soft })); break;
      case "demi": joursDe(c, mDates).forEach((dk) => Object.assign(day(p.id, dk), { only: c.half, onlySoft: soft, noCP: true, noCPSoft: soft })); if (soft) R.prefs = true; break;
      case "presence": joursDe(c, mDates).forEach((dk) => Object.assign(day(p.id, dk), { must: true, mustSoft: soft })); break;
      case "pasCoupe":
        if (!c.du && !c.au) R.people[p.id] = { ...R.people[p.id], noCP: true, noCPSoft: soft };
        else joursDe(c, mDates).forEach((dk) => Object.assign(day(p.id, dk), { noCP: true, noCPSoft: soft }));
        break;
      case "recurrent":
        mDates.filter((d) => (c.jours || []).includes(d.getDay())).forEach((d) => {
          const r = day(p.id, keyOf(d));
          if (c.mode === "absent") Object.assign(r, { off: "IN", offSoft: soft });
          else Object.assign(r, { only: c.mode, onlySoft: soft, noCP: true, noCPSoft: soft });
        });
        if (soft && c.mode !== "absent") R.prefs = true;
        break;
      case "prefere": mDates.forEach((d) => { day(p.id, keyOf(d)).pref = c.half; }); R.prefs = true; break;
      case "heures": R.people[p.id] = { ...R.people[p.id], hMin: c.min ?? null, hMax: c.max ?? null, hSoft: soft }; break;
      case "coupes": R.people[p.id] = { ...R.people[p.id], cpMin: c.min ?? null, cpMax: c.max ?? null }; break;
      case "affilee": R.people[p.id] = { ...R.people[p.id], affMax: c.max }; break;
      case "ensemble": case "separes": {
        const q = c.autre ? findPerson(team, c.autre.uid, c.autre.key) : null;
        if (q && q.id !== p.id) R.pairs.push({ a: p.id, b: q.id, ensemble: c.type === "ensemble", soft });
        break;
      }
      case "tagMin": if (c.tag && c.n > 0) R.tagRules.push({ tag: c.tag, n: c.n, soft }); break;
      case "effectif": joursDe(c, mDates).forEach((dk) => { const m = (R.minDay[dk] ||= {}); (c.half ? [c.half] : ["M", "AM"]).forEach((h) => { m[h] = Math.max(m[h] || 0, c.n || 0); }); }); break;
      default: break;
    }
  });
  return R;
}

const JOURS_SEMAINE = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const periode = (c) => (c.du && c.au && c.du !== c.au ? `du ${frDate(c.du)} au ${frDate(c.au)}` : c.du ? `le ${frDate(c.du)}` : c.au ? `jusqu’au ${frDate(c.au)}` : "tout le mois");
const demiTxt = (h) => (h === "M" ? "le matin" : "l’après-midi");
/** Phrase qui décrit une condition (« Léa ROUX : absente du 10/07 au 14/07 »). */
export function resumeCondition(c) {
  const qui = c.who?.name || "";
  const p = (t) => (qui ? `${qui} : ${t}` : t);
  switch (c.type) {
    case "absence": return p(`absent·e ${periode(c)}`);
    case "repos": return p(`repos ${periode(c)}`);
    case "demi": return p(`seulement ${demiTxt(c.half)} ${periode(c)}`);
    case "presence": return p(`présence obligatoire ${periode(c)}`);
    case "pasCoupe": return p(`pas de coupé ${periode(c)}`);
    case "recurrent": return p(`chaque ${(c.jours || []).map((j) => JOURS_SEMAINE[j]).join(", ") || "?"} : ${c.mode === "absent" ? "absent·e" : `seulement ${demiTxt(c.mode)}`}`);
    case "prefere": return p(`préfère ${demiTxt(c.half)}`);
    case "heures": return p([c.min != null && `au moins ${fmtH(c.min)}`, c.max != null && `au plus ${fmtH(c.max)}`].filter(Boolean).join(" et ") + " sur le mois");
    case "coupes": return p([c.min != null && `au moins ${c.min}`, c.max != null && `au plus ${c.max}`].filter(Boolean).join(" et ") + " coupé" + ((c.max ?? c.min) > 1 ? "s" : "") + " sur le mois");
    case "affilee": return p(`au plus ${c.max} jours travaillés d’affilée`);
    case "ensemble": return p(`ensemble avec ${c.autre?.name || "?"}`);
    case "separes": return p(`jamais avec ${c.autre?.name || "?"}`);
    case "tagMin": return accord(c.n, `Au moins ${c.n} personne(s) « ${c.tag} » sur chaque demi-journée`);
    case "effectif": return `Effectif minimum de ${c.n} ${c.half ? demiTxt(c.half) : "par demi-journée"} ${periode(c)}`;
    case "note": return p(c.note || "note");
    default: return c.type;
  }
}
// Demande préalable d'un agent (table planning_souhaits) → condition proposée au responsable
export const FORCE_PAR_DEFAUT = { absence: "obligatoire", repos: "obligatoire", demi: "obligatoire", pasCoupe: "obligatoire", recurrent: "obligatoire", prefere: "souhaitee", note: "souhaitee" };
// Paramètres d'une demande préalable : seulement ceux attendus pour son type, vérifiés. La demande vient de
// l'agent : elle ne doit jamais pouvoir viser une autre personne, changer sa force ou ajouter autre chose.
const dateOk = (v) => typeof v === "string" && validDay(v);
function paramsSouhait(s) {
  const p = s.params && typeof s.params === "object" ? s.params : {};
  const out = {};
  if (["absence", "demi", "repos", "pasCoupe"].includes(s.type)) {
    if (dateOk(p.du)) out.du = p.du;
    if (dateOk(p.au) && (!out.du || p.au >= out.du)) out.au = p.au; else if (out.du) out.au = out.du;
  }
  if (["demi", "prefere"].includes(s.type)) out.half = p.half === "AM" ? "AM" : "M";
  if (s.type === "recurrent") {
    out.jours = Array.isArray(p.jours) ? [...new Set(p.jours.map(Number).filter((j) => Number.isInteger(j) && j >= 0 && j <= 6))] : [];
    out.mode = ["absent", "M", "AM"].includes(p.mode) ? p.mode : "absent";
  }
  return out;
}
export function conditionDepuisSouhait(s, personne) {
  return {
    type: s.type, force: FORCE_PAR_DEFAUT[s.type] || "obligatoire", mois: s.mois, source: "demande", souhaitId: s.id,
    who: { uid: s.de_uid || personne?.uid || null, key: s.de_pkey || (personne ? pkey(personne) : ""), name: personne ? `${personne.first} ${(personne.last || "").toUpperCase()}` : s.de_nom },
    note: s.type === "note" ? s.motif : s.motif ? `Motif : ${s.motif}` : "",
    ...paramsSouhait(s),
  };
}

/** Conditions non respectées par un planning (après génération ou après des retouches à la main). */
export function verifierConditions(conditions, team, mDates, plan, minHalf, mk) {
  const out = [];
  if (!plan) return out;
  const nom = (a) => `${a.first} ${(a.last || "").toUpperCase()}`.trim();
  const jour = (dk) => dayLabel(parseDate(dk));
  const cell = (a, dk) => plan[a.id]?.[dk] || { type: "R" };
  const travaille = (a, dk) => WORK.includes(cell(a, dk).type);
  const halves = (t) => (t === "CP" ? ["M", "AM"] : t === "M" || t === "AM" ? [t] : t === "AD" ? ["M", "AM"] : []);
  const liste = (dks) => (dks.length > 3 ? accord(dks.length - 3, `${dks.slice(0, 3).map(jour).join(", ")} et ${dks.length - 3} autre(s)`) : dks.map(jour).join(", "));
  const ajoute = (c, texte, jours = []) => out.push({ id: c.id, force: c.force || "obligatoire", type: c.type, texte, jours });
  conditionsDuMois(conditions, mk).forEach((c) => {
    const p = c.who ? findPerson(team, c.who.uid, c.who.key) : null;
    const def = CONDITIONS[c.type];
    if (!def || c.type === "note") return;
    if (def.personne && !p) { if (c.mois === mk) ajoute(c, `${c.who?.name || "Une personne"} n’est pas dans l’équipe ${deM(monthName(mk))} : condition sans effet.`); return; }
    const dks = joursDe(c, mDates);
    switch (c.type) {
      case "absence": case "repos": { const k = dks.filter((dk) => travaille(p, dk)); if (k.length) ajoute(c, `${nom(p)} travaille alors que ${c.type === "absence" ? "absent·e" : "en repos"} : ${liste(k)}.`, k); break; }
      case "presence": { const k = dks.filter((dk) => !travaille(p, dk)); if (k.length) ajoute(c, `${nom(p)} ne travaille pas alors que sa présence est demandée : ${liste(k)}.`, k); break; }
      case "demi": { const k = dks.filter((dk) => travaille(p, dk) && cell(p, dk).type !== c.half); if (k.length) ajoute(c, `${nom(p)} n’est pas seulement ${c.half === "M" ? "le matin" : "l’après-midi"} : ${liste(k)}.`, k); break; }
      case "pasCoupe": { const k = dks.filter((dk) => cell(p, dk).type === "CP"); if (k.length) ajoute(c, `${nom(p)} a un coupé alors qu’il n’en faut pas : ${liste(k)}.`, k); break; }
      case "recurrent": {
        const k = mDates.filter((d) => (c.jours || []).includes(d.getDay())).map(keyOf).filter((dk) => (c.mode === "absent" ? travaille(p, dk) : travaille(p, dk) && cell(p, dk).type !== c.mode));
        if (k.length) ajoute(c, `${nom(p)} : disponibilité de la semaine non respectée (${liste(k)}).`, k);
        break;
      }
      case "prefere": {
        const tous = mDates.map(keyOf).filter((dk) => ["M", "AM"].includes(cell(p, dk).type));
        const k = tous.filter((dk) => cell(p, dk).type !== c.half);
        if (k.length > tous.length / 2) ajoute({ ...c, force: "souhaitee" }, `${nom(p)} préfère ${c.half === "M" ? "le matin" : "l’après-midi"} : respecté ${accord(tous.length - k.length, `${tous.length - k.length} jour(s)`)} sur ${tous.length}.`, k);
        break;
      }
      case "heures": {
        const t = totalsFor(p, mDates, plan).total;
        if (c.max != null && t > c.max + 0.01) ajoute(c, `${nom(p)} : ${fmtH(t)} sur le mois, au-dessus du maximum de ${fmtH(c.max)}.`);
        if (c.min != null && t < c.min - 0.01) ajoute(c, `${nom(p)} : ${fmtH(t)} sur le mois, en dessous du minimum de ${fmtH(c.min)}.`);
        break;
      }
      case "coupes": {
        const n = mDates.filter((d) => cell(p, keyOf(d)).type === "CP").length;
        if (c.max != null && n > c.max) ajoute(c, `${nom(p)} : ${n} coupés, au-dessus du maximum de ${c.max}.`);
        if (c.min != null && n < c.min) ajoute(c, `${nom(p)} : ${n} coupés, en dessous du minimum de ${c.min}.`);
        break;
      }
      case "affilee": {
        let run = 0, pire = 0, fin = null;
        mDates.forEach((d) => { const dk = keyOf(d); if (travaille(p, dk)) { run++; if (run > pire) { pire = run; fin = dk; } } else run = 0; });
        if (c.max && pire > c.max) ajoute(c, `${nom(p)} travaille ${pire} jours d’affilée (maximum ${c.max}), jusqu’au ${jour(fin)}.`);
        break;
      }
      case "ensemble": case "separes": {
        const q = c.autre ? findPerson(team, c.autre.uid, c.autre.key) : null;
        if (!q) { ajoute(c, `${c.autre?.name || "La deuxième personne"} n’est pas dans l’équipe ${deM(monthName(mk))}.`); break; }
        const k = mDates.map(keyOf).filter((dk) => {
          const A = halves(cell(p, dk).type), B = halves(cell(q, dk).type);
          if (!A.length || !B.length) return false;
          const ens = A.some((h) => B.includes(h));
          return c.type === "ensemble" ? !ens : ens;
        });
        if (k.length) ajoute(c, `${nom(p)} et ${nom(q)} ${c.type === "ensemble" ? "ne sont pas ensemble" : "sont ensemble"} : ${liste(k)}.`, k);
        break;
      }
      case "tagMin": {
        const k = [];
        mDates.forEach((d) => { const dk = keyOf(d); ["M", "AM"].forEach((h) => { const n = team.filter((a) => (a.tags || []).includes(c.tag) && halves(cell(a, dk).type).includes(h)).length; if (n < c.n) k.push(dk); }); });
        const u = [...new Set(k)];
        if (u.length) ajoute(c, accord(c.n, `Moins de ${c.n} personne(s) « ${c.tag} »`) + ` sur une demi-journée : ${liste(u)}.`, u);
        break;
      }
      case "effectif": {
        const k = dks.filter((dk) => (c.half ? [c.half] : ["M", "AM"]).some((h) => team.filter((a) => halves(cell(a, dk).type).includes(h) && cell(a, dk).type !== "AD").length < c.n));
        if (k.length) ajoute(c, `Effectif renforcé (${c.n}) non atteint : ${liste(k)}.`, k);
        break;
      }
      default: break;
    }
  });
  return out.sort((a, b) => (a.force === b.force ? 0 : a.force === "obligatoire" ? -1 : 1));
}

/** Heures cumulées par personne (pkey) sur les mois donnés, versions validées en priorité. */
export function seasonHours(monthList, ctx) {
  const out = {};
  monthList.forEach((m) => {
    const plan = ctx.archives.find((a) => a.mk === m)?.snapshot || ctx.plans[m];
    if (!plan) return;
    const dates = monthDates(m, ctx.season.open, ctx.season.close);
    (ctx.monthTeams[m] || []).forEach((a) => { const k = pkey(a); out[k] = (out[k] || 0) + totalsFor(a, dates, plan).total; });
  });
  return out;
}

// Base / heures sup / total d'une personne sur un mois (même calcul que le site actuel)
// autres = heures des absences qui comptent (formation…) ; parType = nombre de jours par type d'absence
export function totalsFor(a, dates, plan) {
  let base = 0, ot = 0, worked = 0, cp = 0, autres = 0;
  const parType = {};
  dates.forEach((d) => {
    const dk = keyOf(d), c = plan?.[a.id]?.[dk]; if (!c) return;
    if (WORK.includes(c.type)) { base += c.comp ? shiftDu("M", dk).hours : shiftDu(c.type, dk).hours; worked++; ot += otCase(c, dk); }
    else { parType[c.type] = (parType[c.type] || 0) + 1; autres += SHIFTS[c.type]?.hours || 0; }
    if (c.type === "CP") cp++;
  });
  return { base, ot, worked, cp, autres, parType, total: base + ot + autres };
}

/* ---------- Types d'absence, contrat et seuils d'alerte (réglables dans Réglages) ---------- */
// fixe : utilisé par la génération, ne peut pas être retiré ; compte : la journée compte comme travaillée (heures)
export const ABSENCES_DEFAUT = [
  { code: "R", label: "Repos hebdo", compte: false, heures: 7, actif: true, fixe: true },
  { code: "RC", label: "Récup heures", compte: false, heures: 7, actif: true, fixe: true },
  { code: "IN", label: "Indisponible", compte: false, heures: 7, actif: true, fixe: true },
  { code: "MAL", label: "Maladie", compte: false, heures: 7, actif: true },
  { code: "ANJ", label: "Absence non justifiée", compte: false, heures: 7, actif: true },
  { code: "FOR", label: "Formation", compte: true, heures: 7, actif: true },
  { code: "CG", label: "Congé", compte: false, heures: 7, actif: true },
];
export const SEUILS_DEFAUT = { jour: 10, semaine: 48, supSemaine: 8, supMois: 25, coupesMois: 6, affilee: 6 };
export const SEUILS_INFO = {
  jour: { label: "Heures par jour", unite: "h", aide: "Plafond légal : 10 h (un coupé fait 9 h 55)." },
  semaine: { label: "Heures par semaine", unite: "h", aide: "Plafond légal absolu : 48 h (du lundi au dimanche)." },
  supSemaine: { label: "Heures sup par semaine", unite: "h", aide: "Au-delà du contrat (35 h par défaut)." },
  supMois: { label: "Heures sup par mois", unite: "h", aide: "Total des heures au-delà du contrat sur le mois." },
  coupesMois: { label: "Coupés par mois", unite: "", aide: "Journées en coupé (7h20 – 19h00)." },
  affilee: { label: "Jours travaillés d’affilée", unite: "j", aide: "Y compris les jours du mois précédent." },
};
export const CONTRAT_DEFAUT = 35;
// Code d'un nouveau type : 2 à 4 lettres majuscules, sans reprendre un horaire ni un type existant
export const codeAbsenceValide = (code, existants) => /^[A-Z]{2,4}$/.test(code) && !WORK.includes(code) && !existants.some((x) => x.code === code);

/** Réglages du temps de travail de l'état (valeurs par défaut complétées). */
export function regles(st) {
  const r = st?.regles || {};
  const enregistres = Array.isArray(r.absences) ? r.absences : [];
  const parCode = Object.fromEntries(enregistres.map((x) => [x.code, x]));
  const absences = [
    ...ABSENCES_DEFAUT.map((d) => ({ ...d, ...(parCode[d.code] || {}), code: d.code, fixe: !!d.fixe, ...(d.fixe ? { actif: true } : {}) })),
    ...enregistres.filter((x) => x && x.code && !ABSENCES_DEFAUT.some((d) => d.code === x.code)),
  ];
  return { absences, seuils: { ...SEUILS_DEFAUT, ...(r.seuils || {}) }, contrat: Number(r.contrat) > 0 ? Number(r.contrat) : CONTRAT_DEFAUT };
}

/** Rend les types d'absence connus de tout le site (libellés, heures, menus). */
export function definirAbsences(absences) {
  const codes = [];
  (absences || []).forEach((x) => {
    SHIFTS[x.code] = { code: x.code, label: x.label || x.code, time: "", hours: x.compte ? Number(x.heures) || 0 : 0, present: [], absence: true, compte: !!x.compte };
    codes.push(x.code);
  });
  OFF.forEach((c) => { if (!codes.includes(c)) codes.push(c); });
  OFF.splice(0, OFF.length, ...codes);
  OFF_ACTIFS.splice(0, OFF_ACTIFS.length, ...(absences || []).filter((x) => x.actif !== false).map((x) => x.code));
}
definirAbsences(ABSENCES_DEFAUT);

/** Heures d'une case : horaire (+ heures sup ajoutées), ou absence qui compte (formation…). */
export function heuresCase(c, dk) {
  if (!c) return 0;
  if (WORK.includes(c.type)) return (c.comp ? shiftDu("M", dk).hours : shiftDu(c.type, dk).hours) + otCase(c, dk);
  return SHIFTS[c.type]?.hours || 0;
}
const travailleCase = (c, dk) => !!c && (WORK.includes(c.type) || heuresCase(c, dk) > 0);

/** Toutes les cases de la saison, par personne : { id: { "AAAA-MM-JJ": case } } (mois clôturés en priorité). */
export function cellulesParPersonne(st) {
  const out = {};
  const ajoute = (plan) => Object.entries(plan || {}).forEach(([id, jours]) => { out[id] = { ...(out[id] || {}), ...(jours || {}) }; });
  Object.values(st?.plans || {}).forEach(ajoute);
  (st?.archives || []).forEach((a) => ajoute(a.snapshot));
  return out;
}

const minute = (x) => Math.round(x * 60) / 60;
/**
 * Temps de travail d'une personne pour les jours d'un mois.
 * - semaines du lundi au dimanche (les jours des mois voisins comptent) ;
 * - heures sup = heures au-delà du contrat dans la semaine, attribuées au jour où le cumul dépasse ;
 * - ajoutées = heures sup des demi-journées complétées en coupé (repère à part) ;
 * - alertes = seuils dépassés (avertissement, jamais bloquant).
 */
export function bilanTemps(a, dates, cells, R) {
  const contrat = Number(a?.contrat) > 0 ? Number(a.contrat) : R.contrat, S = R.seuils;
  const cases = cells || {};
  const dansMois = new Set(dates.map(keyOf));
  const lundis = [...new Set(dates.map((d) => keyOf(addDays(d, -((d.getDay() + 6) % 7)))))];
  const semaines = lundis.map((lk) => {
    let cumul = 0, sup = 0;
    const jours = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(parseDate(lk), i), dk = keyOf(d), c = cases[dk], h = heuresCase(c, dk);
      const avant = Math.max(0, cumul - contrat);
      cumul += h;
      const s = minute(Math.max(0, Math.max(0, cumul - contrat) - avant));
      sup += s;
      jours.push({ d, dk, c, heures: h, cumul, sup: s, ajoutees: c && WORK.includes(c.type) ? otCase(c, dk) : 0, dansMois: dansMois.has(dk) });
    }
    return { lundi: lk, heures: cumul, sup: minute(sup), jours };
  });
  const jours = semaines.flatMap((s) => s.jours).filter((j) => j.dansMois);
  const supMois = minute(jours.reduce((t, j) => t + j.sup, 0));
  const ajoutees = jours.reduce((t, j) => t + j.ajoutees, 0);
  const coupes = jours.filter((j) => j.c?.type === "CP").length;

  const alertes = [], eps = 0.01;
  jours.forEach((j) => { if (j.heures > S.jour + eps) alertes.push({ type: "jour", dk: j.dk, texte: `${dayLabel(j.d)} : ${fmtH(j.heures)} dans la journée (seuil ${S.jour} h)` }); });
  semaines.forEach((s) => {
    const premier = s.jours.find((j) => j.dansMois), quand = `semaine du ${dayLabel(parseDate(s.lundi))}`;
    if (s.heures > S.semaine + eps) alertes.push({ type: "semaine", dk: premier?.dk, texte: `${cap(quand)} : ${fmtH(s.heures)} (seuil ${S.semaine} h)` });
    if (s.sup > S.supSemaine + eps) alertes.push({ type: "supSemaine", dk: premier?.dk, texte: `${cap(quand)} : ${fmtH(s.sup)} d’heures sup (seuil ${S.supSemaine} h)` });
  });
  if (supMois > S.supMois + eps) alertes.push({ type: "supMois", texte: `${fmtH(supMois)} d’heures sup dans le mois (seuil ${S.supMois} h)` });
  if (coupes > S.coupesMois) alertes.push({ type: "coupesMois", texte: `${coupes} coupés dans le mois (seuil ${S.coupesMois})` });
  // Jours travaillés d'affilée, en partant de deux semaines avant le mois
  let serie = 0, signale = false;
  for (let d = addDays(dates[0], -14); keyOf(d) <= keyOf(dates[dates.length - 1]); d = addDays(d, 1)) {
    const dk = keyOf(d);
    if (travailleCase(cases[dk], dk)) serie++; else { serie = 0; signale = false; }
    if (serie > S.affilee && !signale && dansMois.has(dk)) { alertes.push({ type: "affilee", dk, texte: `${serie} jours travaillés d’affilée au ${dayLabel(d)} (seuil ${S.affilee})` }); signale = true; }
  }
  return { contrat, semaines, jours, supMois, ajoutees, coupes, alertes };
}

/** Alertes de temps de travail de toute l'équipe d'un mois : [{ a, type, dk, texte }]. */
export function alertesEquipe(team, dates, cellsById, R) {
  return team.flatMap((a) => bilanTemps(a, dates, cellsById[a.id], R).alertes.map((x) => ({ a, ...x })));
}

/* ---------- Modèle de données (version 2) ---------- */
export const DATA_VERSION = 2;
export const DEFAULT_SEASON = { open: "2026-06-12", close: "2026-09-15", minHalf: 4, minEffectif: 5 };
export const todayKey = () => keyOf(new Date());
/** Décompte des heures pour la paie, lisible directement dans Excel (séparateur « ; », virgule décimale). */
const csvNum = (h) => (Math.round(h * 100) / 100).toString().replace(".", ",");
const csvTexte = (lignes) => "﻿" + lignes.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
function telechargerCsv(csv, nom) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/**
 * Décompte du mois pour la paie : total, dont heures sup au-delà du contrat (semaine du lundi au dimanche),
 * heures ajoutées en coupé, et une colonne par type d'absence (nombre de jours).
 * cells = cases de toute la saison par personne (semaines à cheval sur deux mois) ; R = regles(état).
 */
export function lignesDecompte(team, dates, plan, cells, R) {
  const Rx = R || regles(null);
  const head = ["Nom", "Prénom", "Fonction", "Contrat (h/semaine)", "Jours travaillés", "Coupés", "Heures de base", "Heures ajoutées en coupé", "Absences comptées (h)", "Total", "Total (h:min)",
    "dont heures sup (au-delà du contrat)", "Heures sup (h:min)", ...Rx.absences.map((x) => `${x.label} (jours)`)];
  const lines = team.map((a) => {
    const t = totalsFor(a, dates, plan), b = bilanTemps(a, dates, cells?.[a.id] || plan?.[a.id], Rx);
    return [a.last.toUpperCase(), a.first, ROLES[a.role]?.label || a.role, csvNum(b.contrat), t.worked, t.cp, csvNum(t.base), csvNum(t.ot), csvNum(t.autres), csvNum(t.total), fmtH(t.total),
      csvNum(b.supMois), fmtH(b.supMois), ...Rx.absences.map((x) => t.parType[x.code] || 0)];
  });
  return [head, ...lines];
}
/** Détail jour par jour (deuxième fichier de l'export paie). */
export function lignesDetail(team, dates, plan, cells, R) {
  const Rx = R || regles(null);
  const head = ["Nom", "Prénom", "Date", "Jour", "Horaire ou absence", "Heures", "Cumul de la semaine", "Heures sup du jour (au-delà du contrat)", "dont ajoutées en coupé"];
  const lines = team.flatMap((a) => bilanTemps(a, dates, cells?.[a.id] || plan?.[a.id], Rx).jours.map((j) => [
    a.last.toUpperCase(), a.first, frDate(j.dk), WD_FULL[j.d.getDay()], j.c ? SHIFTS[j.c.type]?.label || j.c.type : "", csvNum(j.heures), csvNum(j.cumul), csvNum(j.sup), csvNum(j.ajoutees),
  ]));
  return [head, ...lines];
}
export function downloadHoursCsv(team, dates, plan, mk, cells, R) {
  telechargerCsv(csvTexte(lignesDecompte(team, dates, plan, cells, R)), `Heures-Handiplage_${mk}.csv`);
}
export function downloadDetailCsv(team, dates, plan, mk, cells, R) {
  telechargerCsv(csvTexte(lignesDetail(team, dates, plan, cells, R)), `Heures-Handiplage_${mk}_detail-par-jour.csv`);
}

export const frDate = (k) => (k ? k.split("-").reverse().join("/") : "");

export function emptyState() {
  return {
    version: DATA_VERSION, season: { ...DEFAULT_SEASON }, monthTeams: {}, plans: {}, archives: [],
    requests: [], happenings: [], dayNotes: {}, accounts: [{ id: "admin", password: "admin", role: "admin", name: "Administrateur", pkey: null }],
    badges: { styles: null, prefs: {}, log: {}, print: null },
    published: {},   // mois publiés à l'équipe : { "2027-06": { at, by } }
    journal: [],     // qui a changé quoi et quand : [{ id, at, by, mk, text }]
    conditions: [],  // conditions de génération (voir CONDITIONS)
    generations: {}, // dernière génération de chaque mois : { at, by, conditions (copie de celles utilisées) }
    deadlines: {},   // date limite des demandes préalables, par mois : { "2027-06": "2027-05-20" }
    regles: {},      // temps de travail : { absences: [...], seuils: {...}, contrat: 35 } (voir regles())
  };
}

// Ancien format « NOM Prénom » : les mots en capitales forment le nom de famille
export function splitName(name) {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);
  const isUpper = (w) => w.length > 1 && /\p{L}/u.test(w) && w === w.toLocaleUpperCase("fr-FR");
  const last = words.filter(isUpper), first = words.filter((w) => !isUpper(w));
  if (!last.length || !first.length) return { first: words.join(" "), last: "" };
  const cap = (w) => w.toLocaleLowerCase("fr-FR").replace(/(^|[-'’])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase("fr-FR"));
  return { first: first.join(" "), last: last.map(cap).join(" ") };
}

/** Convertit les données de l'ancien site (version 1) sans rien perdre. */
export function migrateV1(d) {
  const st = emptyState();
  st.season = { open: d.seasonOpen || DEFAULT_SEASON.open, close: d.seasonClose || DEFAULT_SEASON.close, minHalf: d.minHalf ?? 4, minEffectif: d.minEffectif ?? 5 };
  const assignments = d.assignments || {};
  const fixCell = (c) => ({ ...c, type: c.type === "JC" ? "CP" : c.type });
  for (const [mk, team] of Object.entries(d.monthTeams || {})) {
    st.monthTeams[mk] = (team || []).map((a) => ({ id: a.id, ...splitName(a.name), role: a.role || "agent", restDay: a.restDay ?? 2 }));
    const plan = {};
    for (const a of team || []) {
      const days = Object.entries(assignments[a.id] || {}).filter(([dk]) => dk.startsWith(mk));
      if (days.length) plan[a.id] = Object.fromEntries(days.map(([dk, c]) => [dk, fixCell(c)]));
    }
    if (Object.keys(plan).length) st.plans[mk] = plan;
  }
  st.archives = (d.archivedMonths || []).map((x) => ({ mk: x.monthKey, validatedAt: frDate(x.validatedAt), snapshot: x.assignments || {} }));
  st.dayNotes = { ...(d.events || {}) };
  st.happenings = (d.happenings || []).map((e) => ({ id: e.id || uid(), date: e.date, time: e.time || "09:00", title: e.title || "", instructions: e.instructions || "" }));
  const keyOfName = (name) => pkey(splitName(name));
  st.accounts = (d.accounts || st.accounts).map((c) => (c.role === "admin"
    ? { id: c.id, password: c.password, role: "admin", name: c.name || "Administrateur", pkey: null }
    : { id: c.id, password: c.password, role: "user", name: fullName(splitName(c.name)), pkey: c.name ? keyOfName(c.name) : null }));
  st.requests = (d.requests || []).map((r) => ({
    id: r.id || uid(), type: r.type, monthKey: r.monthKey || (r.dateKey || "").slice(0, 7), date: r.dateKey,
    from: keyOfName(r.fromName), target: r.targetName ? keyOfName(r.targetName) : null,
    reason: r.reason || r.swapReason || "", createdAt: r.createdAt || Date.now(), status: r.status || "pending", reply: r.adminReply || "",
  }));
  return st;
}

/**
 * Retire du planning d'un mois (non validé) les lignes des personnes qui ne sont plus dans son équipe :
 * une équipe vidée volontairement ne doit plus produire de planning ni d'alertes.
 */
// Les ajouts manuels se font par demi-heure : un reste de 4h05 (± demi-heures) sur une case qui n'est
// pas un coupé vient forcément d'une compensation retirée sans ses heures sup.
function cleanOt(c) {
  if (!c || !c.ot) return c;
  if (OFF.includes(c.type)) return { ...c, ot: 0 };
  if (c.type === "CP" || c.comp) return c;
  const rest = c.ot - OT_ADD, half = (x) => Math.abs(x - Math.round(x * 2) / 2) < 0.002;
  return !half(c.ot) && rest >= -0.002 && half(rest) ? { ...c, ot: Math.max(0, +rest.toFixed(4)) } : c;
}

export function pruneOrphans(st) {
  const plans = {};
  for (const [mk, plan] of Object.entries(st.plans || {})) {
    const ids = new Set((st.monthTeams[mk] || []).map((a) => a.id));
    const keep = Object.fromEntries(Object.entries(plan || {}).filter(([id]) => ids.has(id)).map(([id, days]) => [id, Object.fromEntries(Object.entries(days).map(([dk, c]) => [dk, cleanOt(c)]))]));
    if (Object.keys(keep).length) plans[mk] = keep;
  }
  return { ...st, plans };
}

/** Lit ce qui est stocké dans Supabase, quelle que soit sa version. */
// Une date de saison utilisable : AAAA-MM-JJ réelle, entre 2020 et 2100
export const validDay = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const d = parseDate(s), y = d.getFullYear();
  return y >= 2020 && y <= 2100 && keyOf(d) === s;
};
/**
 * Saison cohérente : ouverture avant fermeture, au plus 12 mois. Si la fermeture tombe avant l'ouverture
 * (ouverture passée à l'année suivante), elle est reportée au même jour de l'année de l'ouverture.
 */
export function fixSeason(season) {
  const s = { ...DEFAULT_SEASON, ...season };
  if (!validDay(s.open)) return { ...s, open: DEFAULT_SEASON.open, close: DEFAULT_SEASON.close };
  if (!validDay(s.close) || s.close < s.open) {
    const same = s.open.slice(0, 4) + (validDay(s.close) ? s.close.slice(4) : DEFAULT_SEASON.close.slice(4));
    s.close = validDay(same) && same >= s.open ? same : keyOf(addDays(parseDate(s.open), 95));
  }
  if (monthsInSeason(s.open, s.close).length > 12) s.close = keyOf(addDays(parseDate(s.open), 95));
  return s;
}

/**
 * Une archive garde sa propre copie de l'équipe (noms, fonctions) : modifier l'équipe d'un mois
 * ne change plus un mois validé. Les archives plus anciennes la reçoivent au premier chargement.
 */
function freezeArchives(st) {
  const archives = (st.archives || []).map((a) => (a.team ? a : {
    ...a, log: a.log || [],
    team: (st.monthTeams[a.mk] || []).filter((p) => a.snapshot?.[p.id]).map((p) => ({ ...p })),
  }));
  return { ...st, archives };
}

/** Retire les équipes vides créées automatiquement pour des mois hors de la saison (jamais une équipe remplie). */
function pruneEmptyMonths(st) {
  const keep = new Set(monthsInSeason(st.season.open, st.season.close));
  const monthTeams = Object.fromEntries(Object.entries(st.monthTeams || {}).filter(([m, t]) => keep.has(m) || (t || []).length));
  return { ...st, monthTeams };
}

export function loadState(raw) {
  if (!raw) return emptyState();
  if (raw.version === DATA_VERSION) {
    const base = emptyState();
    const st = { ...base, ...raw, season: fixSeason({ ...base.season, ...raw.season }), badges: { ...base.badges, ...(raw.badges || {}) } };
    return freezeArchives(pruneEmptyMonths(pruneOrphans(st)));
  }
  const st = migrateV1(raw);
  return { ...st, season: fixSeason(st.season) };
}

// « il y a 2 h », « hier »… pour les demandes
export function since(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "à l’instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const j = Math.round(h / 24);
  return j === 1 ? "hier" : `il y a ${j} j`;
}

/* ---------- Étapes d'un mois : brouillon → publié → clôturé ---------- */
// « vide » (rien de généré), « brouillon » (préparé par les responsables, invisible pour l'équipe),
// « publie » (visible par l'équipe, modifiable, changements notés au journal),
// « cloture » (mois terminé et figé, part à la paie)
export function monthState(st, mk) {
  if ((st.archives || []).some((a) => a.mk === mk)) return "cloture";
  if (st.published?.[mk]) return "publie";
  const plan = st.plans?.[mk];
  return plan && (st.monthTeams?.[mk] || []).some((a) => plan[a.id]) ? "brouillon" : "vide";
}
export const STATE_LABEL = { vide: "à générer", brouillon: "brouillon", publie: "publié", cloture: "clôturé" };
// Un mois se clôture une fois son dernier jour d'ouverture passé
export function monthEnded(mk, season, today = todayKey()) {
  const d = monthDates(mk, season.open, season.close);
  return d.length > 0 && keyOf(d[d.length - 1]) < today;
}
export const seasonYear = (season) => season.open.slice(0, 4);

/* ---------- Personne ↔ compte : identifiant fixe (uid du compte), le nom ne sert plus qu'en secours ---------- */
export const samePerson = (a, uid, key) => (a.uid ? a.uid === uid : !!key && pkey(a) === key);
export const findPerson = (team, uid, key) => (team || []).find((a) => uid && a.uid === uid) || (team || []).find((a) => !a.uid && key && pkey(a) === key);

/* ---------- Version publiée : ce que voient les handiplagistes et l'administratif plage ---------- */
// Seulement les mois publiés ou clôturés ; ni journal, ni motifs, ni badges, ni brouillons.
const pubPerson = (a) => ({ id: a.id, uid: a.uid || null, first: a.first, last: a.last, role: a.role, restDay: a.restDay, ...(a.contrat ? { contrat: a.contrat } : {}) });
const pubPlan = (plan) => Object.fromEntries(Object.entries(plan || {}).map(([id, days]) => [id, Object.fromEntries(Object.entries(days || {}).map(([dk, c]) => [dk,
  { type: c.type, ot: c.ot || 0, ...(c.tag ? { tag: c.tag } : {}), ...(c.comp ? { comp: true, compHalf: c.compHalf } : {}) }]))]));
export function publicFrom(st) {
  const months = {};
  (st.archives || []).forEach((a) => {
    const team = (a.team || st.monthTeams[a.mk] || []).filter((p) => a.snapshot?.[p.id]);
    months[a.mk] = { status: "cloture", at: a.validatedAt, team: team.map(pubPerson), plan: pubPlan(a.snapshot), ...(a.horaires ? { horaires: a.horaires } : {}) };
  });
  Object.entries(st.published || {}).forEach(([mk, p]) => {
    if (months[mk] || !st.plans[mk]) return;
    months[mk] = { status: "publie", at: p.at, team: (st.monthTeams[mk] || []).map(pubPerson), plan: pubPlan(st.plans[mk]) };
  });
  return { version: DATA_VERSION, season: st.season, months, happenings: st.happenings || [], dayNotes: st.dayNotes || {}, deadlines: st.deadlines || {}, absences: regles(st).absences,
    ...(Array.isArray(st.grillesTest) && st.grillesTest.length ? { grillesTest: st.grillesTest } : {}) };
}
// Version publiée → même forme que l'état complet (les écrans agent et lecture s'en servent tels quels)
export function fromPublic(raw) {
  const st = emptyState();
  delete st.accounts;
  if (!raw) return st;
  st.season = fixSeason(raw.season || {});
  st.happenings = raw.happenings || [];
  st.dayNotes = raw.dayNotes || {};
  st.deadlines = raw.deadlines || {};
  if (Array.isArray(raw.absences)) st.regles = { absences: raw.absences };
  if (Array.isArray(raw.grillesTest)) st.grillesTest = raw.grillesTest;
  Object.entries(raw.months || {}).forEach(([mk, m]) => {
    st.monthTeams[mk] = m.team || [];
    if (m.status === "cloture") st.archives.push({ mk, validatedAt: m.at, snapshot: m.plan || {}, team: m.team || [], log: [], ...(m.horaires ? { horaires: m.horaires } : {}) });
    else { st.plans[mk] = m.plan || {}; st.published[mk] = { at: m.at }; }
  });
  return st;
}

/* ---------- Espace de test : équipe fictive de 11 personnes, saison qui commence aujourd'hui ---------- */
export const EQUIPE_TEST = [
  { first: "Julie", last: "Martin", role: "chef", restDay: 2 },
  { first: "Karim", last: "Benali", role: "chef", restDay: 4 },
  { first: "Sophie", last: "Leroy", role: "adm" },
  { first: "Lucas", last: "Bernard", role: "agent", tags: ["ancien"] },
  { first: "Emma", last: "Petit", role: "agent", tags: ["ancien"] },
  { first: "Hugo", last: "Roux", role: "agent" },
  { first: "Chloé", last: "Faure", role: "agent", tags: ["débutant"] },
  { first: "Nathan", last: "Girard", role: "agent" },
  { first: "Léa", last: "Morel", role: "agent", tags: ["débutant"] },
  { first: "Yanis", last: "Fournier", role: "agent" },
  { first: "Inès", last: "Lambert", role: "agent" },
];
/** Les 7 jours qui précèdent le mois, pour chaque fiche de l'équipe (retrouvée par son nom dans les autres mois). */
export function suiteAvant(st, team, mDates) {
  if (!mDates.length) return null;
  const parCle = {};
  const ajoute = (t, plan) => (t || []).forEach((p) => { if (plan?.[p.id]) parCle[pkey(p)] = { ...(parCle[pkey(p)] || {}), ...plan[p.id] }; });
  Object.entries(st.plans || {}).forEach(([m, plan]) => ajoute(st.monthTeams?.[m], plan));
  (st.archives || []).forEach((a) => ajoute(a.team || st.monthTeams?.[a.mk], a.snapshot));
  const jours = Array.from({ length: 7 }, (_, i) => keyOf(addDays(mDates[0], i - 7)));
  const out = {};
  team.forEach((a) => { const c = parCle[pkey(a)]; if (c && jours.some((k) => c[k])) out[a.id] = jours.map((k) => c[k] || null); });
  return out;
}

/** État complet d'une simulation : saison de 2 mois à partir d'aujourd'hui, mois générés et publiés. */
export function simulationTest(today = todayKey()) {
  const open = today, close = keyOf(addDays(parseDate(today), 60));
  const st = emptyState();
  delete st.accounts;
  st.season = { ...DEFAULT_SEASON, open, close };
  const team = EQUIPE_TEST.map((p, i) => ({ id: `test${i + 1}`, first: p.first, last: p.last, role: p.role, restDay: p.restDay ?? 2, ...(p.tags ? { tags: p.tags } : {}) }));
  const prior = Object.fromEntries(team.map((a) => [a.id, 0]));
  monthsInSeason(open, close).forEach((m) => {
    const ds = monthDates(m, open, close);
    if (!ds.length) return;
    st.monthTeams[m] = team.map((a) => ({ ...a }));
    st.plans[m] = buildPlanning(team, ds, st.season.minHalf, null, { ...prior }, resoudreConditions([], team, ds, m), suiteAvant(st, team, ds));
    team.forEach((a) => { prior[a.id] += totalsFor(a, ds, st.plans[m]).total; });
    st.published[m] = { at: frDate(today), by: "Simulation" };
  });
  st.journal = [{ id: uid(), at: Date.now(), by: "Simulation", mk: open.slice(0, 7), text: "Simulation créée : 11 personnes, mois générés et publiés" }];
  return st;
}

/* ---------- Appel à renfort : remplaçants classés pour une demi-journée ---------- */
const moitiesDe = (t) => (t === "CP" || t === "AD" || t === "J" ? ["M", "AM"] : t === "M" || t === "AM" ? [t] : []);
/**
 * Remplaçants possibles pour la demi-journée « demi » (M ou AM) du jour dk.
 * - écarté·es : déjà là, absent·es (maladie, congé…), administratif, ou qui dépasseraient 10 h dans la journée
 *   ou 48 h dans la semaine (plafonds légaux) ;
 * - en tête : qui apporte une compétence manquante (règle d’équipe, ex. « ancien »), puis sans nouvelle alerte de
 *   temps de travail, puis le moins d'heures dans le mois.
 * Au repos : vient sur la demi-journée ; sur l'autre demi-journée : passe en coupé (+4h05, repéré « ajouté »).
 */
export function candidatsRenfort({ team, plan, dates, dk, demi, cells = {}, R, conditions = [] }) {
  const Rx = R || regles(null);
  const presents = team.filter((a) => moitiesDe(plan[a.id]?.[dk]?.type).includes(demi));
  const manquent = conditions.filter((c) => c.type === "tagMin" && c.tag && c.n > 0)
    .filter((c) => presents.filter((a) => (a.tags || []).includes(c.tag)).length < c.n).map((c) => c.tag);
  const out = [];
  team.forEach((a) => {
    if (a.role === "adm") return;
    const c = plan[a.id]?.[dk] || { type: "R", ot: 0 };
    if (moitiesDe(c.type).includes(demi)) return;
    let nouvelle;
    if (c.type === "R") nouvelle = estJournee(dk) ? { type: "J", ot: 0, tag: null } : { type: demi, ot: 0, tag: null };
    else if ((c.type === "M" || c.type === "AM") && c.type !== demi) nouvelle = { type: "CP", comp: true, manual: true, compHalf: demi, tag: null, ot: (Number(c.ot) || 0) + OT_ADD };
    else return;
    const base = { ...(plan[a.id] || {}), ...(cells[a.id] || {}) };
    const avant = bilanTemps(a, dates, base, Rx), apres = bilanTemps(a, dates, { ...base, [dk]: nouvelle }, Rx);
    const semaine = apres.semaines.find((s) => s.jours.some((j) => j.dk === dk));
    const h = heuresCase(nouvelle, dk);
    const ecarte = h > Rx.seuils.jour + 0.01 ? `dépasserait ${Rx.seuils.jour} h dans la journée`
      : semaine && semaine.heures > Rx.seuils.semaine + 0.01 ? `dépasserait ${Rx.seuils.semaine} h dans la semaine (${fmtH(semaine.heures)})` : null;
    const cle = (x) => `${x.type}|${x.dk || ""}`;
    const nouvellesAlertes = apres.alertes.filter((x) => !avant.alertes.some((y) => cle(y) === cle(x)));
    out.push({ a, avant: c, nouvelle, ecarte, alertes: nouvellesAlertes, competence: manquent.filter((t) => (a.tags || []).includes(t)),
      heuresMois: totalsFor(a, dates, plan).total, sansCompte: !a.uid });
  });
  return out.sort((x, y) => (!!x.ecarte - !!y.ecarte) || (y.competence.length - x.competence.length)
    || ((x.alertes.length > 0) - (y.alertes.length > 0)) || (x.heuresMois - y.heuresMois));
}

/* ---------- Changements à signaler aux handiplagistes (mois publié) ---------- */
/** Libellé d'une case tel que l'agent le lit : « Matin (7h20 – 13h10) », « Coupé (7h20 – 19h00) + 1h sup », « Maladie ». */
export function libelleCase(c, dk) {
  const t = c?.type || "R", s = shiftDu(t, dk) || { label: t, time: "" };
  const sup = WORK.includes(t) && !c?.comp && Number(c?.ot) > 0 ? ` + ${fmtH(c.ot)} sup` : "";
  return `${s.label}${s.time ? ` (${s.time})` : ""}${sup}`;
}
/**
 * Changements entre deux versions de l'état, pour les mois publiés des deux côtés (pas les brouillons,
 * pas les mois clôturés) et les personnes reliées à un compte. Une case absente vaut « repos ».
 */
export function changementsPublies(avant, apres) {
  const out = [];
  if (!avant || !apres) return out;
  Object.keys(apres.published || {}).forEach((mk) => {
    // Mois republié entre les deux versions (dépublier → régénérer → publier) : ce n’est pas une modification
    if ((avant.published?.[mk]?.ts ?? null) !== (apres.published[mk]?.ts ?? null)) return;
    if (!avant.published?.[mk] || !apres.plans?.[mk] || (apres.archives || []).some((a) => a.mk === mk)) return;
    (apres.monthTeams?.[mk] || []).forEach((p) => {
      if (!p.uid) return;
      const A = avant.plans?.[mk]?.[p.id], B = apres.plans[mk][p.id];
      if (!A || !B) return; // personne ajoutée ou retirée : pas un changement d'horaire
      new Set([...Object.keys(A), ...Object.keys(B)]).forEach((dk) => {
        const la = libelleCase(A[dk], dk), lb = libelleCase(B[dk], dk);
        if (la !== lb) out.push({ uid: p.uid, nom: fullName(p), mk, dk, jour: cap(dayLabel(parseDate(dk))), avant: la, apres: lb });
      });
    });
  });
  return out;
}

/* ---------- Fusion de deux versions (plusieurs responsables en même temps) ---------- */
// base = version commune de départ ; local = mes modifications ; remote = ce qu'un autre responsable a enregistré.
// Chaque case, personne, événement… est fusionné séparément : deux responsables qui modifient des choses
// différentes ne s'écrasent plus. Sur exactement la même chose, la modification la plus récente (la mienne) l'emporte.
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const itemKey = (x) => (isObj(x) ? (x.id ?? x.mk ?? null) : null);
const keyed = (...arrs) => arrs.every((a) => Array.isArray(a) && a.every((x) => itemKey(x) != null));
const toMap = (arr) => Object.fromEntries(arr.map((x) => [String(itemKey(x)), x]));
export function merge3(base, local, remote) {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(remote, local)) return local;
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {};
    const out = {};
    new Set([...Object.keys(b), ...Object.keys(local), ...Object.keys(remote)]).forEach((k) => {
      const inL = k in local, inR = k in remote, inB = k in b;
      if (!inL && !inR) return;
      if (!inL) { if (!(inB && same(b[k], remote[k]))) out[k] = remote[k]; return; } // supprimé ici, sauf si modifié là-bas
      if (!inR) { if (!(inB && same(b[k], local[k]))) out[k] = local[k]; return; }   // supprimé là-bas, sauf si modifié ici
      out[k] = merge3(inB ? b[k] : undefined, local[k], remote[k]);
    });
    return out;
  }
  const bArr = Array.isArray(base) ? base : [];
  if (Array.isArray(local) && Array.isArray(remote) && keyed(local, remote, bArr)) {
    const m = merge3(toMap(bArr), toMap(local), toMap(remote));
    const order = [...remote.map((x) => String(itemKey(x))), ...local.map((x) => String(itemKey(x)))];
    return [...new Set(order)].filter((k) => k in m).map((k) => m[k]);
  }
  return local;
}
