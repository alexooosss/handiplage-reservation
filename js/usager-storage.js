// js/usager-storage.js
'use strict';

// PASS_QUOTA est défini dans pass.js (chargé avant ce fichier)

function _rowToUsagerInscription(row) {
  var obj = {
    id:                    row.id,
    nom:                   row.nom,
    prenom:                row.prenom,
    mail:                  row.mail,
    telephone:             row.telephone,
    statut:                row.statut,
    passActif:             !!row.pass_actif,
    passActivatedAt:       row.pass_activated_at || null,
    derniereSaisonValidee: row.derniere_saison_validee || null,
  };
  if (row.metadata && typeof row.metadata === 'object') {
    Object.assign(obj, row.metadata);
  }
  return obj;
}

function _rowToUsagerReservation(row) {
  return {
    id:            row.id,
    date:          row.date,
    creneauId:     row.creneau_id,
    statut:        row.statut,
    accompagnants: row.accompagnants,
    spotId:        row.spot_id || null,
    createdAt:     row.created_at,
    heureFin:      (row.creneaux && row.creneaux.heure_fin) || null,
  };
}

// ── Compte démo : réservations simulées, gardées dans le navigateur (session) ──
// Mêmes règles qu'un vrai compte (2 par jour, quota, créneau complet ou fermé…),
// mais rien n'est écrit dans la base : les places des vrais usagers ne sont pas touchées.
var _DEMO_KEY = 'hp_demo_reservations';
var _demoMemoire = null;

function _estDemo(inscriptionId) {
  return !!(typeof window !== 'undefined' && window._hpDemoInscriptionId && inscriptionId === window._hpDemoInscriptionId);
}
function _demoLire() {
  if (_demoMemoire) return _demoMemoire;
  try { _demoMemoire = JSON.parse(sessionStorage.getItem(_DEMO_KEY) || '[]'); } catch (e) { _demoMemoire = []; }
  return _demoMemoire;
}
function _demoEcrire(rows) {
  _demoMemoire = rows;
  try { sessionStorage.setItem(_DEMO_KEY, JSON.stringify(rows)); } catch (e) { /* mémoire seule */ }
}
// Ligne au format de la base (avec l'heure de fin du créneau, comme la jointure « creneaux »)
function _demoLigne(r) {
  var slot = (typeof getSlotById === 'function') ? getSlotById(r.creneau_id) : null;
  return Object.assign({}, r, { creneaux: { heure_fin: slot ? slot.end + ':00' : null } });
}

function computePassBalance(reservations, quota) {
  var today    = new Date();
  var monthKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
  // Pass décompté au mois où l'on réserve (voir passUtilise dans slots.js)
  var used = passUtilise(reservations, today);
  return { used: used, remaining: Math.max(0, quota - used), quota: quota, monthKey: monthKey };
}

function nomMoisCourant() {
  return new Date().toLocaleDateString('fr-FR', { month: 'long' });
}

function canCancelReservation(dateISO) {
  var resaDate = new Date(dateISO + 'T00:00:00');
  var today = new Date();
  today.setHours(0, 0, 0, 0);
  return resaDate >= today;
}

async function getAbsentsThisMonth(inscriptionId) {
  var today    = new Date();
  var monthKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
  var result = await supabaseClient.from('reservations')
    .select('id', { count: 'exact', head: true })
    .eq('inscription_id', inscriptionId)
    .gte('date', monthKey + '-01')
    .lt('date', (function() { var d = new Date(monthKey + '-01'); d.setMonth(d.getMonth() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; })())
    .eq('statut', 'absent');
  if (result.error) throw result.error;
  return result.count || 0;
}

function isAbsenceBlocked(inscription, absentsCount) {
  if (absentsCount < 3) return false;
  var today    = new Date();
  var monthKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
  return inscription.absenceOverrideMonth !== monthKey;
}

/**
 * Dérive l'état d'accès usager à partir du statut d'inscription et de la
 * saison en cours. 5 états possibles :
 *   'refuse'                 — demande refusée
 *   'premiere_demande'       — jamais validé, 1ère demande en attente
 *   'renouvellement_attente' — déjà validé une saison passée, renouvellement soumis, en attente
 *   'actif'                  — validé pour la saison en cours, accès normal
 *   'a_renouveler'           — validé mais pour une saison différente, doit renouveler
 */
function computeUsagerAccessState(inscription, saisonCourante) {
  if (inscription.statut === 'refuse') return 'refuse';
  if (inscription.statut === 'en_attente') {
    return inscription.derniereSaisonValidee ? 'renouvellement_attente' : 'premiere_demande';
  }
  // statut === 'valide'
  return inscription.derniereSaisonValidee === saisonCourante ? 'actif' : 'a_renouveler';
}

async function getUserInscription() {
  var sessionResult = await supabaseClient.auth.getSession();
  var session = sessionResult.data.session;
  if (!session) throw new Error('Non connecté');
  // Seulement les champs utiles à l'espace usager : pas les justificatifs ni la signature
  // (images en base64 dans metadata), qui étaient téléchargés à chaque connexion
  var result = await supabaseClient
    .from('inscriptions')
    .select('id,nom,prenom,mail,telephone,statut,pass_actif,pass_activated_at,derniere_saison_validee,'
      + 'codePostal:metadata->>codePostal,ville:metadata->>ville,'
      + 'absenceOverrideMonth:metadata->>absenceOverrideMonth')
    .eq('user_id', session.user.id)
    .single();
  if (result.error) throw result.error;
  var obj = _rowToUsagerInscription(result.data);
  ['codePostal', 'ville', 'absenceOverrideMonth'].forEach(function(k) {
    if (result.data[k] != null) obj[k] = result.data[k];
  });
  return obj;
}

/**
 * Demande de renouvellement : appelle la fonction SQL request_renewal(),
 * qui repasse le statut de l'inscription de l'usager connecté à 'en_attente'.
 */
async function requestRenewal() {
  var result = await supabaseClient.rpc('request_renewal');
  if (result.error) throw result.error;
  return _rowToUsagerInscription(result.data);
}

async function getAvailableDays(fromISO, toISO, inscriptionId) {
  // Créneaux de chaque jour : ceux de sa grille horaire (js/slots.js)
  if (!horairesCharges().charge) await chargerHoraires();
  var resaRes = await supabaseClient.from('reservations')
    .select('id, date, creneau_id, inscription_id, statut, resa_type, type')
    .gte('date', fromISO).lte('date', toISO).not('statut', 'in', '(annule,suspendu)');

  if (resaRes.error) throw resaRes.error;

  var resas    = resaRes.data || [];
  // Compte démo : ses réservations simulées s'ajoutent aux vraies (places, « Réservé », limite du jour)
  if (_estDemo(inscriptionId)) {
    resas = resas.concat(_demoLire().filter(function(r) {
      return r.date >= fromISO && r.date <= toISO && r.statut !== 'annule' && r.statut !== 'suspendu';
    }));
  }
  var fermetures = [];
  if (typeof getFermetures === 'function') {
    try { fermetures = await getFermetures(fromISO, toISO); } catch (e) { fermetures = []; }
  }
  // Places réglées par le staff (sinon capacité normale du créneau)
  var capaIndex = {};
  if (typeof getCapacites === 'function') {
    try { capaIndex = indexCapacites(await getCapacites(fromISO, toISO)); } catch (e) { capaIndex = {}; }
  }

  var counts           = {};
  var userBooked       = {};
  var userResaId       = {};
  var userResaStatut   = {};
  var userDayCounts    = {};
  resas.forEach(function(r) {
    var key = r.date + '_' + r.creneau_id;
    // Seules les réservations usagers en ligne occupent les places en ligne
    if ((r.resa_type || 'normal') === 'normal' && (r.type || 'reserved') === 'reserved') counts[key] = (counts[key] || 0) + 1;
    if (inscriptionId && r.inscription_id === inscriptionId) {
      userBooked[key] = true;
      userResaId[key] = r.id;
      userResaStatut[key] = r.statut;
      userDayCounts[r.date] = (userDayCounts[r.date] || 0) + 1;
    }
  });

  var days = {};
  var from = new Date(fromISO + 'T00:00:00');
  var to   = new Date(toISO   + 'T00:00:00');
  for (var d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
    var dateISO = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    days[dateISO] = slotsDuJour(dateISO).map(function(s) {
      var c = { id: s.id, label: s.label, heure_debut: s.start + ':00', heure_fin: s.end + ':00', capacite_resa: s.usagers };
      var key            = dateISO + '_' + c.id;
      var count          = counts[key] || 0;
      var booked         = !!userBooked[key];
      var dayLimitReached = !booked && (userDayCounts[dateISO] || 0) >= 2;
      var ferme = creneauFerme(fermetures, dateISO, c.id);
      var regle = capaIndex[key];
      var cap   = regle ? Math.max(0, regle.capacite_totale - regle.places_groupes) : c.capacite_resa;
      return {
        creneauId:  c.id,
        label:      c.label,
        heureDebut: c.heure_debut,
        heureFin:   c.heure_fin,
        capacity:   cap,
        count:      count,
        remaining:  Math.max(0, cap - count),
        available:  !booked && !dayLimitReached && !ferme && count < cap,
        ferme:      !!ferme,
        userBooked:    booked,
        resaId:        userResaId[key] || null,
        resaStatut:    userResaStatut[key] || null,
        dayLimit:      dayLimitReached,
      };
    });
  }
  return days;
}

async function getUserReservations(inscriptionId) {
  if (_estDemo(inscriptionId)) {
    var rows = _demoLire();
    // Fermeture de la plage : les réservations démo concernées sont suspendues, comme les vraies
    var fermetures = [];
    if (rows.length && typeof getFermetures === 'function') {
      var dates = rows.map(function(r) { return r.date; }).sort();
      try { fermetures = await getFermetures(dates[0], dates[dates.length - 1]); } catch (e) { fermetures = []; }
    }
    return rows.slice().sort(function(a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; })
      .map(function(r) {
        var f = r.statut === 'attente' && creneauFerme(fermetures, r.date, r.creneau_id);
        // Suspendue si le créneau n'était pas terminé à l'heure de fermeture
        // … et pas rétablie par une réouverture avant la fin du créneau (même règle que rouvrirPlage)
        var suspendue = f && creneauxNonTerminesA(f.heure_fermeture).indexOf(r.creneau_id) !== -1
          && !(f.heure_reouverture && creneauxNonTerminesA(f.heure_reouverture).indexOf(r.creneau_id) !== -1);
        return _rowToUsagerReservation(_demoLigne(suspendue ? Object.assign({}, r, { statut: 'suspendu' }) : r));
      });
  }
  var result = await supabaseClient
    .from('reservations')
    .select('id, date, creneau_id, statut, accompagnants, spot_id, created_at, creneaux(heure_fin)')
    .eq('inscription_id', inscriptionId)
    .order('date', { ascending: false });
  if (result.error) throw result.error;
  return (result.data || []).map(_rowToUsagerReservation);
}

async function createUserReservation(inscription, dateISO, creneauId) {
  if (!inscription.passActif) throw new Error('Pass non activé. Contactez l\'équipe Handiplage.');
  var demo = _estDemo(inscription.id);

  // Fermeture saisonnière : aucune réservation au-delà de la fin de saison
  var saisonDates = await getSaisonDates();
  if (dateISO > saisonDates.fin) {
    var finLabel = new Date(saisonDates.fin + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    throw new Error('La Handiplage est fermée pour la saison — aucune réservation possible après le ' + finLabel + '.');
  }

  // Inscription non renouvelée pour la saison en cours : le routeur usager-app.js
  // bloque déjà l'accès à cette vue, mais on revérifie ici en profondeur — pass_actif
  // n'est jamais remis à false au changement de saison, donc rien d'autre n'empêcherait
  // un appel direct à cette fonction de réussir pour un compte non renouvelé.
  var saisonCourante = await getSaisonCourante();
  if (!demo && inscription.derniereSaisonValidee !== saisonCourante) {
    throw new Error('Votre inscription doit être renouvelée pour la saison en cours. Contactez l\'équipe Handiplage.');
  }

  // Vérification blocage absences (3 absences non justifiées ce mois)
  var absents = await getAbsentsThisMonth(inscription.id);
  if (isAbsenceBlocked(inscription, absents)) {
    throw new Error('Réservations suspendues ce mois suite à ' + absents + ' absences non justifiées. Contactez le staff Handiplage.');
  }

  // Vérification limite journalière (2 par jour)
  // Plage fermée sur ce créneau ?
  if (typeof getFermetures === 'function') {
    var fs = await getFermetures(dateISO, dateISO);
    if (creneauFerme(fs, dateISO, creneauId)) throw new Error('La Handiplage est fermée sur ce créneau : aucune réservation possible.');
  }

  var dayRes = demo
    ? { data: _demoLire().filter(function(r) { return r.date === dateISO && r.statut !== 'annule'; }) }
    : await supabaseClient.from('reservations')
      .select('date, creneau_id, statut')
      .eq('inscription_id', inscription.id)
      .eq('date', dateISO)
      .neq('statut', 'annule');
  if (dayRes.error) throw dayRes.error;
  if (demo && dayRes.data.some(function(r) { return r.creneau_id === creneauId; })) throw new Error('Vous avez déjà réservé ce créneau.');
  if ((dayRes.data || []).filter(function(r) { return resaCompteDansQuota(r); }).length >= 2) throw new Error('Limite de 2 réservations par jour atteinte.');

  // Vérification quota mensuel (40 par mois)
  var monthKey = dateISO.slice(0, 7);
  var monthRes = demo
    ? { data: _demoLire() }
    : await supabaseClient.from('reservations')
      .select('date, creneau_id, statut, created_at')
      .eq('inscription_id', inscription.id)
      .or('created_at.gte.' + debutMoisCourant() + ',date.gte.' + debutMoisCourant())
      .neq('statut', 'annule');
  if (monthRes.error) throw monthRes.error;
  if (passUtilise(monthRes.data || []) >= PASS_QUOTA) throw new Error('Pass du mois épuisé : ' + PASS_QUOTA + ' réservations déjà faites ce mois-ci. Il se renouvelle le 1er du mois prochain.');

  // Compte démo : enregistrée seulement dans ce navigateur
  if (demo) {
    var row = {
      id: 'demo-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      date: dateISO, creneau_id: creneauId, inscription_id: inscription.id,
      statut: 'attente', accompagnants: 0, spot_id: null, created_at: new Date().toISOString(),
    };
    _demoEcrire(_demoLire().concat([row]));
    return _rowToUsagerReservation(_demoLigne(row));
  }

  var result = await supabaseClient.from('reservations').insert({
    date:           dateISO,
    creneau_id:     creneauId,
    inscription_id: inscription.id,
    nom:            inscription.nom,
    prenom:         inscription.prenom,
    accompagnants:  0,
    type:           'reserved',
    statut:         'attente',
    spot_id:        null,
    resa_type:      'normal',
  }).select().single();
  if (result.error) throw result.error;
  return _rowToUsagerReservation(result.data);
}

async function cancelUserReservation(reservationId) {
  if (String(reservationId).indexOf('demo-') === 0) {
    _demoEcrire(_demoLire().map(function(r) { return r.id === reservationId ? Object.assign({}, r, { statut: 'annule' }) : r; }));
    return;
  }
  var result = await supabaseClient.from('reservations')
    .update({ statut: 'annule' })
    .eq('id', reservationId);
  if (result.error) throw result.error;
}

async function sendUsagerMessage(inscriptionId, sujet, text) {
  // Compte démo : le message n'est pas transmis au staff (même parcours, rien n'est enregistré)
  if (_estDemo(inscriptionId)) return;
  var result = await supabaseClient.from('messages').insert({
    inscription_id: inscriptionId,
    motif_refus:    '[USAGER] ' + sujet,
    contenu:        text,
    lu:             false,
  });
  if (result.error) throw result.error;
}

if (typeof module !== 'undefined') {
  module.exports = { _rowToUsagerInscription, _rowToUsagerReservation, computePassBalance, canCancelReservation, getAbsentsThisMonth, isAbsenceBlocked, sendUsagerMessage, computeUsagerAccessState };
}
