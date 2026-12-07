// js/supabase-horaires.js — grilles horaires (onglet « Plans et horaires », droit « Plans »)
// Voir supabase/migration-horaires.sql. La partie équipe d'une grille demande aussi le droit « Réglages ».
'use strict';

// Horaires de base de l'équipe (les mêmes que dans le Planning)
var EQUIPE_BASE = {
  M:  { debut: '07:20', fin: '13:10' },
  AM: { debut: '13:10', fin: '19:00' },
  CP: { debut: '07:20', fin: '19:00', pause_debut: '13:10', pause_fin: '14:55' },
  AD: { debut: '08:30', fin: '17:00', pause_debut: '12:00', pause_fin: '13:30' },
  // Journée entière (grille en mode « journée », ex. septembre)
  J:  { debut: '08:30', fin: '17:00', pause_debut: '12:00', pause_fin: '13:30' },
};
var EQUIPE_LIBELLES = { M: 'Matin', AM: 'Après-midi', CP: 'Coupé', AD: 'Administratif', J: 'Journée' };

function _hMin(t) { var p = String(t).split(':').map(Number); return p[0] * 60 + (p[1] || 0); }

// Durée de travail d'un horaire d'équipe, en heures (pause déduite)
function heuresEquipe(h) {
  if (!h || !h.debut || !h.fin) return 0;
  var m = _hMin(h.fin) - _hMin(h.debut);
  if (h.pause_debut && h.pause_fin) m -= Math.max(0, _hMin(h.pause_fin) - _hMin(h.pause_debut));
  return Math.max(0, m) / 60;
}

// « 7h20 », « 13h »
function hFr(t) {
  var p = String(t).slice(0, 5).split(':');
  return Number(p[0]) + 'h' + (p[1] && p[1] !== '00' ? p[1] : '');
}
// « 9h55 » pour 9,9167 h
function dureeFr(h) {
  var t = Math.round(h * 60), hh = Math.floor(t / 60), mm = t % 60;
  return hh + 'h' + (mm ? String(mm).padStart(2, '0') : '');
}

async function listerGrilles() {
  var r = await supabaseClient.from('grilles').select('*').order('created_at');
  if (r.error) throw r.error;
  return r.data || [];
}
async function listerProgGrilles() {
  var r = await supabaseClient.from('grilles_programmation').select('*').order('date_debut');
  if (r.error) throw r.error;
  return r.data || [];
}
async function listerCreneaux() {
  var r = await supabaseClient.from('creneaux').select('id, label, heure_debut, heure_fin, capacite_resa').order('heure_debut');
  if (r.error) throw r.error;
  return r.data || [];
}

// Créneau du catalogue qui a ces horaires (créé s'il n'existe pas encore)
async function creneauPour(debut, fin) {
  var r = await supabaseClient.rpc('creneau_pour', { p_debut: debut, p_fin: fin });
  if (r.error) throw r.error;
  return r.data;
}

async function creerGrille(d) {
  var r = await supabaseClient.from('grilles').insert({ nom: d.nom, description: d.description || null, creneaux: d.creneaux, equipe: d.equipe || null })
    .select().single();
  if (r.error) throw r.error;
  return r.data;
}
// d : { nom?, description?, creneaux?, equipe? } — on n'envoie que ce qui change (la partie équipe demande « Réglages »)
async function enregistrerGrille(id, d) {
  var r = await supabaseClient.from('grilles').update(d).eq('id', id);
  if (r.error) throw r.error;
}
async function supprimerGrille(id) {
  var r = await supabaseClient.from('grilles').delete().eq('id', id);
  if (r.error) throw r.error;
}
// Une seule grille par défaut : on retire d'abord l'ancienne
async function definirGrilleParDefaut(id) {
  var a = await supabaseClient.from('grilles').update({ par_defaut: false }).eq('par_defaut', true).neq('id', id);
  if (a.error) throw a.error;
  var b = await supabaseClient.from('grilles').update({ par_defaut: true }).eq('id', id);
  if (b.error) throw b.error;
}
async function programmerGrille(id, debut, fin) {
  var r = await supabaseClient.from('grilles_programmation').insert({ grille_id: id, date_debut: debut, date_fin: fin });
  if (r.error) throw r.error;
}
async function retirerProgGrille(id) {
  var r = await supabaseClient.from('grilles_programmation').delete().eq('id', id);
  if (r.error) throw r.error;
}

// Grille d'une date pour un état donné (même règle que grille_du_jour() en base)
function grillePourDate(grilles, progs, iso) {
  var jours = function(p) { return (new Date(p.date_fin) - new Date(p.date_debut)) / 864e5; };
  var p = progs.filter(function(x) { return iso >= x.date_debut && iso <= x.date_fin; })
    .sort(function(a, b) { return jours(a) - jours(b) || String(b.created_at || '').localeCompare(String(a.created_at || '')); })[0];
  var g = p ? grilles.find(function(x) { return x.id === p.grille_id; }) : null;
  return g || grilles.find(function(x) { return x.par_defaut; }) || null;
}
function _idsGrille(g) {
  return g ? (g.creneaux || []).map(function(e) { return Number(e.creneau_id); }).sort(function(a, b) { return a - b; }).join(',') : '1,2,3,4,5';
}

// Réservations à venir qui n'auraient plus leur créneau si l'on passait de l'état actuel à l'état « apres ».
// On ne regarde que les jours dont les créneaux changent ; la base compte les réservations.
// Renvoie [{ date, label, nb }]
async function conflitsChangement(avant, apres, aujISO) {
  var plages = [], cur = null;
  for (var i = 0; i <= 400; i++) {
    var d = new Date(aujISO + 'T12:00:00'); d.setDate(d.getDate() + i);
    var iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var gA = grillePourDate(avant.grilles, avant.progs, iso), gB = grillePourDate(apres.grilles, apres.progs, iso);
    var change = _idsGrille(gA) !== _idsGrille(gB);
    var ids = change ? _idsGrille(gB) : null;
    if (cur && ids === cur.ids && change) { cur.fin = iso; continue; }
    if (cur) { plages.push(cur); cur = null; }
    if (change) cur = { debut: iso, fin: iso, ids: ids };
  }
  if (cur) plages.push(cur);
  var out = [];
  for (var k = 0; k < plages.length; k++) {
    var p = plages[k];
    var r = await supabaseClient.rpc('conflits_grille', { p_debut: p.debut, p_fin: p.fin, p_creneaux: p.ids.split(',').map(Number) });
    if (r.error) throw r.error;
    (r.data || []).forEach(function(x) { out.push({ date: x.date, label: x.label, nb: Number(x.nb) }); });
  }
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = { EQUIPE_BASE, EQUIPE_LIBELLES, heuresEquipe, hFr, dureeFr, grillePourDate, conflitsChangement };
}
