// js/supabase-capacites.js
// Capacités ajustables par créneau (voir supabase/migration-capacites.sql).
// Sans réglage : les places de la grille horaire du jour (par défaut 25 usagers + 10 groupes).
// Places usagers = capacité − places groupes.
'use strict';

var CAPA_DEFAUT = { totale: 35, groupes: 10 };
// Places « normales » d'un créneau un jour donné (grille horaire)
function _capaNormale(dateISO, creneauId) {
  var p = typeof placesGrille === 'function' ? placesGrille(dateISO, creneauId) : { usagers: CAPA_DEFAUT.totale - CAPA_DEFAUT.groupes, groupes: CAPA_DEFAUT.groupes };
  return { totale: p.usagers + p.groupes, groupes: p.groupes, usagers: p.usagers };
}

// Créneaux du matin (début avant midi) ou de l'après-midi d'une date
function demiJournee(dateISO, quand) {
  var liste = typeof slotsDuJour === 'function' ? slotsDuJour(dateISO) : SLOTS;
  return liste.filter(function(s) { return quand === 'matin' ? s.start < '12:00' : s.start >= '12:00'; });
}
// « 8h30 → 12h15 (2 créneaux) »
function libelleDemiJournee(dateISO, quand) {
  var l = demiJournee(dateISO, quand);
  if (!l.length) return 'aucun créneau';
  var h = function(t) { return t.replace(/^0/, '').replace(':00', 'h').replace(':', 'h'); };
  return h(l[0].start) + ' → ' + h(l[l.length - 1].end) + ' (' + l.length + ' créneau' + (l.length > 1 ? 'x' : '') + ')';
}

async function getCapacites(fromISO, toISO) {
  var result = await supabaseClient.from('capacites').select('*')
    .gte('date', fromISO).lte('date', toISO || fromISO);
  if (result.error) throw result.error;
  return result.data || [];
}

// Index « date_creneau » → ligne
function indexCapacites(rows) {
  var m = {};
  (rows || []).forEach(function(r) { m[r.date + '_' + r.creneau_id] = r; });
  return m;
}

function capaciteDe(index, dateISO, creneauId) {
  var r = index && index[dateISO + '_' + creneauId];
  var normale = _capaNormale(dateISO, creneauId);
  var totale  = r ? r.capacite_totale : normale.totale;
  var groupes = r ? r.places_groupes  : normale.groupes;
  return {
    normale: normale,
    totale: totale,
    groupes: groupes,
    usagers: Math.max(0, totale - groupes),
    groupeId: r ? r.groupe_id || null : null,
    modifie: !!r,
  };
}

// Applique un réglage à plusieurs dates × créneaux
// (creneauIds : liste, ou fonction date → liste quand les créneaux changent selon la grille)
async function enregistrerCapacites(dates, creneauIds, totale, groupes, groupeId) {
  var rows = [];
  dates.forEach(function(d) {
    (typeof creneauIds === 'function' ? creneauIds(d) : creneauIds).forEach(function(c) {
      rows.push({ date: d, creneau_id: c, capacite_totale: totale, places_groupes: groupes,
        groupe_id: groupeId || null, updated_at: new Date().toISOString() });
    });
  });
  if (!rows.length) return;
  var result = await supabaseClient.from('capacites').upsert(rows, { onConflict: 'date,creneau_id' });
  if (result.error) throw result.error;
}

// « Revenir à la normale » : supprime les réglages
async function retablirCapacites(dates, creneauIds) {
  if (typeof creneauIds === 'function') {
    var union = {};
    dates.forEach(function(d) { creneauIds(d).forEach(function(c) { union[c] = true; }); });
    creneauIds = Object.keys(union).map(Number);
  }
  if (!dates.length || !creneauIds.length) return;
  var result = await supabaseClient.from('capacites').delete()
    .in('date', dates).in('creneau_id', creneauIds);
  if (result.error) throw result.error;
}

// Liste des dates ISO entre deux bornes incluses
function datesEntre(debutISO, finISO) {
  var out = [];
  var d = new Date(debutISO + 'T12:00:00'), fin = new Date(finISO + 'T12:00:00');
  while (d <= fin && out.length < 400) {
    out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = { CAPA_DEFAUT, demiJournee, libelleDemiJournee, getCapacites, indexCapacites, capaciteDe,
    enregistrerCapacites, retablirCapacites, datesEntre };
}
