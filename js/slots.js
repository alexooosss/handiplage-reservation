'use strict';

// ── Grilles horaires ──
// SLOTS = créneaux du jour affiché (grille « Été » tant que rien n'est chargé).
// Le tableau est rempli sur place par appliquerGrille(iso) : les scripts qui l'ont
// déjà en main voient les nouveaux créneaux sans rien changer.
const SLOTS_ETE = [
  { id: 1, label: '8h30 – 10h15',  start: '08:30', end: '10:15', usagers: 25, groupes: 10 },
  { id: 2, label: '10h30 – 12h15', start: '10:30', end: '12:15', usagers: 25, groupes: 10 },
  { id: 3, label: '12h30 – 14h15', start: '12:30', end: '14:15', usagers: 25, groupes: 10 },
  { id: 4, label: '14h30 – 16h15', start: '14:30', end: '16:15', usagers: 25, groupes: 10 },
  { id: 5, label: '16h30 – 18h15', start: '16:30', end: '18:15', usagers: 25, groupes: 10 },
];
const SLOTS = SLOTS_ETE.map(function(s) { return Object.assign({}, s); });

var _HORAIRES = { creneaux: {}, grilles: [], prog: [], iso: null, charge: false };
SLOTS_ETE.forEach(function(s) { _HORAIRES.creneaux[s.id] = Object.assign({}, s); });

function _isoAujourdhui() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Données brutes → caches (séparé du chargement pour les tests)
function installerHoraires(creneaux, grilles, prog) {
  var lib = {};
  SLOTS_ETE.forEach(function(s) { lib[s.id] = Object.assign({}, s); });
  (creneaux || []).forEach(function(c) {
    lib[c.id] = { id: c.id, label: c.label, start: String(c.heure_debut).slice(0, 5), end: String(c.heure_fin).slice(0, 5),
      usagers: c.capacite_resa != null ? c.capacite_resa : 25, groupes: 10 };
  });
  _HORAIRES.creneaux = lib;
  _HORAIRES.grilles = grilles || [];
  _HORAIRES.prog = prog || [];
  _HORAIRES.charge = true;
  appliquerGrille(_HORAIRES.iso || _isoAujourdhui());
}

// Lit créneaux, grilles et programmation. Sans les tables (migration pas encore passée)
// ou hors ligne : on garde la grille « Été ».
async function chargerHoraires() {
  if (typeof supabaseClient === 'undefined' || !supabaseClient) return false;
  try {
    var r = await Promise.all([
      supabaseClient.from('creneaux').select('id, label, heure_debut, heure_fin, capacite_resa'),
      supabaseClient.from('grilles').select('id, nom, description, creneaux, equipe, par_defaut, updated_at'),
      supabaseClient.from('grilles_programmation').select('id, grille_id, date_debut, date_fin, created_at'),
    ]);
    if (r[0].error) return false;
    installerHoraires(r[0].data, r[1].error ? [] : r[1].data, r[2].error ? [] : r[2].data);
    return true;
  } catch (e) { return false; }
}

// Grille en service à une date : la programmation la plus courte qui couvre la date
// (la plus récente à égalité), sinon la grille par défaut. Même règle que grille_du_jour() en base.
function grilleDuJour(iso) {
  var jours = function(p) { return (new Date(p.date_fin) - new Date(p.date_debut)) / 864e5; };
  var p = _HORAIRES.prog.filter(function(x) { return iso >= x.date_debut && iso <= x.date_fin; })
    .sort(function(a, b) { return jours(a) - jours(b) || String(b.created_at || '').localeCompare(String(a.created_at || '')); })[0];
  var g = p ? _HORAIRES.grilles.find(function(x) { return x.id === p.grille_id; }) : null;
  return g || _HORAIRES.grilles.find(function(x) { return x.par_defaut; }) || null;
}

// Créneaux d'une date, dans l'ordre de la journée, avec leurs places
function slotsDuJour(iso) {
  var g = grilleDuJour(iso || _isoAujourdhui());
  if (!g || !Array.isArray(g.creneaux) || !g.creneaux.length) return SLOTS_ETE.map(function(s) { return Object.assign({}, s); });
  return g.creneaux.map(function(e) {
    var c = _HORAIRES.creneaux[e.creneau_id];
    if (!c) return null;
    return Object.assign({}, c, { usagers: e.usagers != null ? Number(e.usagers) : 25, groupes: e.groupes != null ? Number(e.groupes) : 10 });
  }).filter(Boolean).sort(function(a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
}

// Remplit SLOTS avec les créneaux de la date (renvoie true si la liste a changé)
function appliquerGrille(iso) {
  iso = iso || _isoAujourdhui();
  var liste = slotsDuJour(iso);
  var avant = SLOTS.map(function(s) { return s.id + ':' + s.usagers + ':' + s.groupes; }).join();
  SLOTS.length = 0;
  liste.forEach(function(s) { SLOTS.push(s); });
  _HORAIRES.iso = iso;
  return avant !== SLOTS.map(function(s) { return s.id + ':' + s.usagers + ':' + s.groupes; }).join();
}

// Créneau qui suit dans la journée (null si c'est le dernier ou s'il n'est pas dans la grille)
function slotSuivant(id, iso) {
  var liste = iso ? slotsDuJour(iso) : SLOTS;
  var i = liste.findIndex(function(s) { return s.id === Number(id); });
  return i >= 0 && i < liste.length - 1 ? liste[i + 1] : null;
}

// Places d'un créneau selon la grille (le réglage du jour « Places ▾ » passe devant, ailleurs)
function placesGrille(iso, id) {
  var s = slotsDuJour(iso).find(function(x) { return x.id === Number(id); });
  return s ? { usagers: s.usagers, groupes: s.groupes } : { usagers: 25, groupes: 10 };
}

// Toutes les grilles et le catalogue des créneaux (onglet Plans et horaires)
function horairesCharges() { return _HORAIRES; }

// Les dates d'ouverture/fermeture de la plage vivent en base
// (app_config.saison_debut/saison_fin, lues via getSaisonDates() dans
// js/supabase-config.js) — plus de constante figée ici. Ces deux fonctions
// restent pures : les bornes sont passées en paramètres.

// true si la date ISO est comprise dans la période d'ouverture (bornes incluses)
function isWithinSeason(iso, seasonStart, seasonEnd) {
  return !!iso && iso >= seasonStart && iso <= seasonEnd;
}

// Ramène une date ISO à la fin de saison si elle la dépasse (sinon inchangée)
function clampToSeasonEnd(iso, seasonEnd) {
  return iso > seasonEnd ? seasonEnd : iso;
}

function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

// Retourne 'past' | 'active' | 'upcoming'
function getSlotStatus(slot, date) {
  const d = date || new Date();
  const now = d.getHours() * 60 + d.getMinutes();
  const start = timeToMinutes(slot.start);
  const end = timeToMinutes(slot.end);
  if (now >= end)   return 'past';
  if (now >= start) return 'active';
  return 'upcoming';
}

// Retourne le créneau actif ou null
function getActiveSlot(date) {
  return SLOTS.find(s => getSlotStatus(s, date) === 'active') || null;
}

// Cherche dans les créneaux du jour, puis dans tout le catalogue (une ancienne
// réservation garde son créneau et ses horaires, même hors de la grille actuelle)
function getSlotById(id) {
  id = Number(id);
  return SLOTS.find(s => s.id === id) || _HORAIRES.creneaux[id] || null;
}

// Minutes écoulées depuis le début du créneau (peut être négatif si avant le début)
function minutesSinceSlotStart(slotId) {
  const slot = getSlotById(slotId);
  if (!slot) return 0;
  const now = new Date();
  const currentMin = now.getHours() * 60 + now.getMinutes();
  return currentMin - timeToMinutes(slot.start);
}

function isLastSlot(slotId, iso) {
  return !slotSuivant(slotId, iso);
}

// ── Fermeture de la plage : règles communes staff / usagers ──
function _isoLocal(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Une réservation « suspendue » (plage fermée) dont le créneau est terminé est recréditée :
// elle ne compte plus dans le quota. Tant que le créneau n'est pas fini, elle compte encore
// (la plage peut rouvrir et la rétablir).
function suspensionRecreditee(r, now) {
  if (!r || r.statut !== 'suspendu') return false;
  now = now || new Date();
  var today = _isoLocal(now);
  if (r.date < today) return true;
  if (r.date > today) return false;
  var slot = getSlotById(r.creneau_id || r.creneauId);
  return !slot || (now.getHours() * 60 + now.getMinutes()) >= timeToMinutes(slot.end);
}

// Compte dans le quota du pass (et la limite journalière) ?
function resaCompteDansQuota(r, now) {
  if (!r || r.statut === 'annule') return false;
  if (r.statut === 'suspendu') return !suspensionRecreditee(r, now);
  return true;
}

// ── Pass mensuel : décompté au mois où l'on RÉSERVE (pas celui de la date réservée) ──
// • Une réservation compte sur le pass du mois de sa création, quelle que soit sa date.
// • Le 1er du mois, le pass repart à 40, sans report du mois précédent.
// • Annulation : le crédit revient au pass du mois de création (perdu si ce mois est passé).
// • Exception fermeture : une réservation faite un mois précédent et recréditée pour cause
//   de fermeture rend son crédit au pass du mois de la fermeture (= mois de sa date).
function _moisDe(isoOuDate) {
  var d = new Date(isoOuDate);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function passUtilise(reservations, now) {
  now = now || new Date();
  var mois = _moisDe(now);
  var utilise = 0, bonus = 0;
  (reservations || []).forEach(function(r) {
    var cree = r.created_at || r.createdAt;
    var moisCree = cree ? _moisDe(cree) : (r.date || '').slice(0, 7);
    if (moisCree === mois && resaCompteDansQuota(r, now)) utilise++;
    if (moisCree < mois && r.date && r.date.slice(0, 7) === mois && suspensionRecreditee(r, now)) bonus++;
  });
  return Math.max(0, utilise - bonus);
}
// Début du mois en cours (« AAAA-MM-01 ») : borne des requêtes du pass
function debutMoisCourant(now) {
  return _moisDe(now || new Date()) + '-01';
}

// Le créneau est-il touché par une fermeture (intervalle [fermeture, réouverture[) ?
function creneauFerme(fermetures, dateISO, creneauId) {
  var slot = getSlotById(creneauId);
  if (!slot || !fermetures) return null;
  var deb = timeToMinutes(slot.start), fin = timeToMinutes(slot.end);
  for (var i = 0; i < fermetures.length; i++) {
    var f = fermetures[i];
    if (f.date !== dateISO) continue;
    var hf = timeToMinutes(String(f.heure_fermeture).slice(0, 5));
    var hr = f.heure_reouverture ? timeToMinutes(String(f.heure_reouverture).slice(0, 5)) : 24 * 60;
    if (fin > hf && deb < hr) return f;
  }
  return null;
}

// Créneaux dont la fin est postérieure à une heure donnée (« HH:MM ») ; avec une date,
// ceux de la grille de ce jour, sinon tout le catalogue (une réservation hors grille reste concernée)
function creneauxNonTerminesA(heure, iso) {
  var m = timeToMinutes(String(heure).slice(0, 5));
  var liste = iso ? slotsDuJour(iso) : Object.keys(_HORAIRES.creneaux).map(function(k) { return _HORAIRES.creneaux[k]; });
  return liste.filter(function(s) { return timeToMinutes(s.end) > m; }).map(function(s) { return s.id; });
}

if (typeof module !== 'undefined') {
  module.exports = { SLOTS, SLOTS_ETE, isWithinSeason, clampToSeasonEnd, timeToMinutes, getSlotStatus, getActiveSlot, getSlotById, minutesSinceSlotStart, isLastSlot,
    suspensionRecreditee, resaCompteDansQuota, creneauFerme, creneauxNonTerminesA, passUtilise, debutMoisCourant,
    installerHoraires, chargerHoraires, grilleDuJour, slotsDuJour, appliquerGrille, slotSuivant, placesGrille, horairesCharges };
}
