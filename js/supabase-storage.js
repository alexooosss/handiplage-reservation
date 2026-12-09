'use strict';

function getTodayISO() {
  var d = new Date();
  return d.getFullYear() + '-'
    + String(d.getMonth() + 1).padStart(2, '0') + '-'
    + String(d.getDate()).padStart(2, '0');
}

function _localStatusToDb(status) {
  if (status === 'departed') return 'parti';
  if (status === 'pas_venu') return 'absent';
  return status; // 'present', 'absent', 'annule', 'attente'
}

function _dbStatutToLocal(statut) {
  if (statut === 'parti') return 'departed';
  return statut; // 'present', 'absent', 'annule'
}

function _tsToMs(isoOrNull) {
  if (!isoOrNull) return null;
  return new Date(isoOrNull).getTime();
}

function _rowToSpotResa(row) {
  return {
    nom:           row.nom,
    prenom:        row.prenom,
    accompagnants: row.accompagnants,
    type:          row.type,
    status:        _dbStatutToLocal(row.statut),
    checkinTime:   _tsToMs(row.checkin_time),
    departTime:    _tsToMs(row.depart_time),
    inscriptionId: row.inscription_id || null,
    groupeId:      row.groupe_id || null,
    resaType:      row.resa_type || 'normal',
    nbUsagers:     row.nb_usagers || null,
    slotId:        row.creneau_id,
    // pour walk-ins : nb_usagers stocke le nombre de créneaux (1 ou 2)
    nbCreneaux:    row.type === 'walkin' ? (row.nb_usagers || 1) : 1,
    // personne partie dont la place a été reprise : la place qu'elle occupait
    ancienneSpot:  row.ancienne_place || null,
  };
}

function _rowToWaitingResa(row) {
  return {
    id:            row.id,
    nom:           row.nom,
    prenom:        row.prenom,
    accompagnants: row.accompagnants,
    status:        row.statut === 'attente' ? 'waiting' : _dbStatutToLocal(row.statut),
    checkinTime:   _tsToMs(row.checkin_time),
    departTime:    _tsToMs(row.depart_time),
    inscriptionId: row.inscription_id || null,
    groupeId:      row.groupe_id || null,
    resaType:      row.resa_type || 'normal',
    nbUsagers:     row.nb_usagers || null,
    type:          row.type || 'reserved',
    slotId:        row.creneau_id,
    // pour walk-ins : nb_usagers stocke le nombre de créneaux (1 ou 2)
    nbCreneaux:    row.type === 'walkin' ? (row.nb_usagers || 1) : 1,
  };
}

async function getReservations(date, slotId) {
  var result = await supabaseClient.from('reservations').select('*')
    .eq('date', date).eq('creneau_id', slotId).not('spot_id', 'is', null).neq('statut', 'suspendu');
  if (result.error) throw result.error;
  var map = {};
  (result.data || []).forEach(function(row) { map[row.spot_id] = _rowToSpotResa(row); });
  return map;
}

async function getReservationList(date, slotId) {
  var result = await supabaseClient.from('reservations').select('*')
    .eq('date', date).eq('creneau_id', slotId).is('spot_id', null).not('statut', 'in', '(suspendu,parti)')
    .order('created_at', { ascending: true });
  if (result.error) throw result.error;
  return (result.data || []).map(_rowToWaitingResa);
}

// Personnes parties dont la place a été reprise par quelqu'un d'autre (voir libererPlacePartie)
async function getPartisSansPlace(date, slotId) {
  var result = await supabaseClient.from('reservations').select('*')
    .eq('date', date).eq('creneau_id', slotId).is('spot_id', null).eq('statut', 'parti')
    .order('depart_time', { ascending: true });
  if (result.error) throw result.error;
  return (result.data || []).map(function(row) { return Object.assign(_rowToSpotResa(row), { id: row.id }); });
}

// Une seule ligne par place et par créneau (contrainte en base) : avant de poser quelqu'un sur la place
// d'une personne partie, sa ligne quitte la place. Elle reste enregistrée (statut « parti »,
// heures d'arrivée et de départ) et s'affiche toujours dans « Partis ».
// La place quittée est gardée dans « ancienne_place » (supabase/migration-place-partie.sql) ;
// tant que cette migration n'est pas passée, la place est libérée sans garder son numéro.
async function libererPlacePartie(date, slotId, spotId) {
  var filtre = function(q) { return q.eq('date', date).eq('creneau_id', slotId).eq('spot_id', spotId).eq('statut', 'parti'); };
  var r = await filtre(supabaseClient.from('reservations').update({ spot_id: null, ancienne_place: spotId }));
  if (r.error && /ancienne_place/.test(r.error.message || '')) {
    r = await filtre(supabaseClient.from('reservations').update({ spot_id: null }));
  }
  if (r.error) throw r.error;
}

// Changer de place une personne déjà placée (elle a bougé sur la plage)
async function deplacerPlace(date, slotId, deSpot, versSpot) {
  await libererPlacePartie(date, slotId, versSpot);
  var r = await supabaseClient.from('reservations').update({ spot_id: versSpot })
    .eq('date', date).eq('creneau_id', slotId).eq('spot_id', deSpot).neq('statut', 'parti');
  if (r.error) throw r.error;
}

async function saveCheckin(date, slotId, spotId, data) {
  await libererPlacePartie(date, slotId, spotId);
  var row = {
    date:          date,
    creneau_id:    slotId,
    spot_id:       spotId,
    nom:           data.nom,
    prenom:        data.prenom,
    accompagnants: data.accompagnants,
    type:          data.type,
    statut:        _localStatusToDb(data.status || 'present'),
    checkin_time:  data.checkinTime ? new Date(data.checkinTime).toISOString() : null,
    depart_time:   data.departTime  ? new Date(data.departTime).toISOString()  : null,
    inscription_id: data.inscriptionId || null,
    resa_type:     data.resaType || 'normal',
    nb_usagers:    data.nbUsagers || null,
    groupe_id:     data.groupeId || null,
  };
  var result = await supabaseClient.from('reservations').upsert(row,
    { onConflict: 'date,creneau_id,spot_id' });
  if (result.error) throw result.error;
}

async function updateStatus(date, slotId, spotId, status, extras) {
  var update = { statut: _localStatusToDb(status) };
  if (extras && extras.departTime) {
    update.depart_time = new Date(extras.departTime).toISOString();
  }
  if (extras && extras.checkinTime) {
    update.checkin_time = new Date(extras.checkinTime).toISOString();
  }
  var result = await supabaseClient.from('reservations').update(update)
    .eq('date', date).eq('creneau_id', slotId).eq('spot_id', spotId);
  if (result.error) throw result.error;
}

async function updateSpotField(date, slotId, spotId, field, value) {
  var col = field === 'accompagnants' ? 'accompagnants'
          : field === 'checkinTime'   ? 'checkin_time'
          : field === 'departTime'    ? 'depart_time'
          : field;
  var val = (col === 'checkin_time' || col === 'depart_time') && typeof value === 'number'
          ? new Date(value).toISOString() : value;
  var update = {};
  update[col] = val;
  var result = await supabaseClient.from('reservations').update(update)
    .eq('date', date).eq('creneau_id', slotId).eq('spot_id', spotId);
  if (result.error) throw result.error;
}

async function clearSlot(date, slotId) {
  var result = await supabaseClient.from('reservations').delete()
    .eq('date', date).eq('creneau_id', slotId).not('spot_id', 'is', null);
  if (result.error) throw result.error;
}

// Une même personne ne peut pas être deux fois sur un créneau (réservation + arrivée sans réservation,
// ou deux réservations) : on cherche une ligne active (en attente ou arrivée) au même nom ou à la même inscription.
function _cleNom(nom, prenom) {
  return ((nom || '') + ' ' + (prenom || '')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
}
async function _verifierDoublonCreneau(date, slotId, data) {
  if (data.resaType === 'groupe') return;   // un groupe porte le nom de la structure
  var r = await supabaseClient.from('reservations').select('nom, prenom, inscription_id, type, statut, spot_id')
    .eq('date', date).eq('creneau_id', slotId).in('statut', ['attente', 'present']);
  if (r.error) throw r.error;
  var cle = _cleNom(data.nom, data.prenom);
  var deja = (r.data || []).find(function(x) {
    return (data.inscriptionId && x.inscription_id === data.inscriptionId) || (cle && _cleNom(x.nom, x.prenom) === cle);
  });
  if (!deja) return;
  var qui = ((deja.prenom || '') + ' ' + (deja.nom || '').toUpperCase()).trim();
  var etat = deja.statut === 'present'
    ? (deja.type === 'walkin' ? 'est déjà arrivé·e sans réservation' : 'est déjà arrivé·e (avec sa réservation)')
    : 'a déjà une réservation en attente d’arrivée';
  var conseil = deja.statut === 'attente' && data.type === 'walkin'
    ? ' Utilisez le bouton « Arrivée » sur sa réservation, dans « En attente d’arrivée ».'
    : ' Une même personne ne peut pas être enregistrée deux fois sur un créneau.';
  throw new Error(qui + ' ' + etat + ' sur ce créneau.' + conseil);
}

async function addReservation(date, slotId, data) {
  await _verifierDoublonCreneau(date, slotId, data);
  if (data.inscriptionId) {
    // Limite journalière : 2 réservations par jour
    var dayRes = await supabaseClient.from('reservations')
      .select('date, creneau_id, statut')
      .eq('inscription_id', data.inscriptionId)
      .eq('date', date)
      .neq('statut', 'annule');
    if (dayRes.error) throw dayRes.error;
    if ((dayRes.data || []).filter(function(r) { return resaCompteDansQuota(r); }).length >= 2) throw new Error('Limite de 2 réservations par jour atteinte pour cet usager.');

    // Quota mensuel : 40 réservations par mois
    var monthKey = date.slice(0, 7);
    var monthRes = await supabaseClient.from('reservations')
      .select('date, creneau_id, statut, created_at')
      .eq('inscription_id', data.inscriptionId)
      .or('created_at.gte.' + debutMoisCourant() + ',date.gte.' + debutMoisCourant())
      .neq('statut', 'annule');
    if (monthRes.error) throw monthRes.error;
    if (passUtilise(monthRes.data || []) >= PASS_QUOTA) throw new Error('Pass du mois épuisé pour cet usager (' + PASS_QUOTA + ' réservations faites ce mois-ci).');
  }

  var row = {
    date:          date,
    creneau_id:    slotId,
    nom:           data.nom,
    prenom:        data.prenom,
    accompagnants: data.accompagnants || 0,
    type:          'reserved',
    statut:        'attente',
    spot_id:       null,
    inscription_id: data.inscriptionId || null,
    resa_type:     data.resaType || 'normal',
    nb_usagers:    data.nbEmpl || null,
    groupe_id:     data.groupeId || null,
  };
  var result = await supabaseClient.from('reservations').insert(row).select().single();
  if (result.error) throw result.error;
  return _rowToWaitingResa(result.data);
}

async function removeReservation(reservationId) {
  var result = await supabaseClient.from('reservations').delete().eq('id', reservationId);
  if (result.error) throw result.error;
}

async function updateReservationStatus(reservationId, status) {
  var result = await supabaseClient.from('reservations')
    .update({ statut: _localStatusToDb(status) }).eq('id', reservationId);
  if (result.error) throw result.error;
}

// Personne arrivée, jamais placée, qui est repartie : elle passe dans « Partis »
async function marquerDepartSansPlace(reservationId) {
  var result = await supabaseClient.from('reservations')
    .update({ statut: 'parti', depart_time: new Date().toISOString() }).eq('id', reservationId);
  if (result.error) throw result.error;
}

async function updateReservationField(reservationId, field, value) {
  var col = field === 'accompagnants' ? 'accompagnants' : field;
  var update = {};
  update[col] = value;
  var result = await supabaseClient.from('reservations').update(update).eq('id', reservationId);
  if (result.error) throw result.error;
}

// Bulk query pour la vue planning (7j × 5 créneaux en une seule requête)
async function getWeekReservationCounts(weekStartISO, weekEndISO) {
  var result = await supabaseClient.from('reservations')
    .select('date, creneau_id, type, statut, resa_type, spot_id, nb_usagers')
    .gte('date', weekStartISO).lte('date', weekEndISO)
    .not('statut', 'in', '(annule,suspendu)');
  if (result.error) throw result.error;
  var counts = {};
  (result.data || []).forEach(function(row) {
    var d = row.date;
    if (!counts[d]) counts[d] = {};
    var s = row.creneau_id;
    if (!counts[d][s]) counts[d][s] = { waiting_normal:0, waiting_groupe:0, arrived_reserved:0, arrived_groupe:0, walkins:0 };
    var c = counts[d][s];
    if (row.spot_id === null) {
      // Venu sans réservation, pas encore placé : ne prend pas une place réservée en ligne
      if (row.type === 'walkin') c.walkins++;
      else if (row.resa_type === 'groupe') c.waiting_groupe += (row.nb_usagers || 1);
      else c.waiting_normal++;
    } else {
      if (row.type === 'walkin') c.walkins++;
      else if (row.resa_type === 'groupe') c.arrived_groupe++;
      else c.arrived_reserved++;
    }
  });
  // Demandes des groupes en attente de validation : elles bloquent déjà leurs emplacements
  try {
    var dem = await supabaseClient.from('demandes_groupe').select('date, creneau_id, emplacements')
      .gte('date', weekStartISO).lte('date', weekEndISO).eq('statut', 'en_attente');
    (dem.data || []).forEach(function(row) {
      var d = row.date, s = row.creneau_id;
      if (!counts[d]) counts[d] = {};
      if (!counts[d][s]) counts[d][s] = { waiting_normal:0, waiting_groupe:0, arrived_reserved:0, arrived_groupe:0, walkins:0 };
      counts[d][s].waiting_groupe += row.emplacements || 1;
      counts[d][s].demandes_groupe = (counts[d][s].demandes_groupe || 0) + 1;
    });
  } catch (e) { /* table absente (migration pas encore passée) : rien */ }
  return counts;
}

// Compte les absences (pas_venu) ce mois pour un inscriptionId
async function getAbsentsThisMonthCount(inscriptionId) {
  var today = new Date();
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

// Compte les réservations liées à un inscriptionId dans un mois (pour pass quota)
async function getPassRemainingCount(inscriptionId, monthISO) {
  // monthISO : 'YYYY-MM'
  var start = monthISO + '-01';
  var nextMonth = new Date(monthISO + '-01');
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  var end = nextMonth.getFullYear() + '-'
    + String(nextMonth.getMonth() + 1).padStart(2, '0') + '-01';
  // Pass décompté au mois où l'on réserve (monthISO = mois en cours)
  var result = await supabaseClient.from('reservations')
    .select('date, creneau_id, statut, created_at')
    .eq('inscription_id', inscriptionId)
    .or('created_at.gte.' + start + ',date.gte.' + start)
    .neq('statut', 'annule');
  if (result.error) throw result.error;
  return passUtilise(result.data || []);
}

// ── Flux 2 étapes ──

async function markArrivalFromList(id) {
  var result = await supabaseClient.from('reservations').update({
    statut: 'present',
    checkin_time: new Date().toISOString(),
  }).eq('id', id);
  if (result.error) throw result.error;
}

async function addWalkinToList(date, slotId, data) {
  await _verifierDoublonCreneau(date, slotId, Object.assign({ type: 'walkin' }, data));
  var row = {
    date:          date,
    creneau_id:    slotId,
    nom:           data.nom,
    prenom:        data.prenom || '',
    accompagnants: data.accompagnants || 0,
    type:          'walkin',
    statut:        'present',
    spot_id:       null,
    checkin_time:  new Date().toISOString(),
    inscription_id: null,
    resa_type:     'normal',
    nb_usagers:    data.nbCreneaux > 1 ? data.nbCreneaux : null,
    groupe_id:     null,
  };
  var result = await supabaseClient.from('reservations').insert(row).select().single();
  if (result.error) throw result.error;
  return _rowToWaitingResa(result.data);
}

// versSlotId : personne arrivée à un créneau précédent et placée seulement maintenant ;
// sa ligne passe sur le créneau où elle est placée (temps restant juste, pas de réservation en plus)
async function assignSpotFromWaiting(reservationId, spotId, versSlotId) {
  var maj = { spot_id: spotId };
  if (versSlotId) maj.creneau_id = versSlotId;
  var result = await supabaseClient.from('reservations')
    .update(maj)
    .eq('id', reservationId);
  if (result.error) throw result.error;
}

async function getReservationsForGroupe(groupeId, groupeNom) {
  var [byId, byNom] = await Promise.all([
    supabaseClient.from('reservations')
      .select('date, creneau_id, statut, spot_id, nb_usagers')
      .eq('resa_type', 'groupe').eq('groupe_id', groupeId)
      .order('date', { ascending: false }).limit(200),
    supabaseClient.from('reservations')
      .select('date, creneau_id, statut, spot_id, nb_usagers')
      .eq('resa_type', 'groupe').is('groupe_id', null).ilike('nom', groupeNom)
      .order('date', { ascending: false }).limit(200),
  ]);
  if (byId.error) throw byId.error;
  if (byNom.error) throw byNom.error;
  return [...(byId.data || []), ...(byNom.data || [])].sort(function(a, b) { return b.date.localeCompare(a.date); });
}

// Toutes les réservations de groupes depuis le 1er janvier de l'année en cours (venues passées + à venir)
async function getGroupeReservationsSaison() {
  var debut = new Date().getFullYear() + '-01-01';
  var result = await supabaseClient.from('reservations')
    .select('date, creneau_id, statut, spot_id, nb_usagers, groupe_id, nom')
    .eq('resa_type', 'groupe')
    .gte('date', debut)
    .order('date', { ascending: true })
    .limit(2000);
  if (result.error) throw result.error;
  return result.data || [];
}

async function getReservationsForInscription(inscriptionId) {
  var result = await supabaseClient.from('reservations')
    .select('id, date, creneau_id, statut, accompagnants, spot_id, resa_type, created_at')
    .eq('inscription_id', inscriptionId)
    .order('date', { ascending: false });
  if (result.error) throw result.error;
  return result.data || [];
}

// Realtime
var _slotChannel = null;

function subscribeSlot(date, slotId, onUpdate) {
  if (_slotChannel) supabaseClient.removeChannel(_slotChannel);
  _slotChannel = supabaseClient.channel('slot-' + date + '-' + slotId)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'reservations',
      filter: 'date=eq.' + date,
    }, function(payload) {
      var changed = (payload.new && payload.new.creneau_id) || (payload.old && payload.old.creneau_id);
      if (changed == slotId) onUpdate(payload);
    })
    .subscribe();
}

function unsubscribeSlot() {
  if (_slotChannel) {
    supabaseClient.removeChannel(_slotChannel);
    _slotChannel = null;
  }
}

if (typeof module !== 'undefined') {
  module.exports = {
    _rowToSpotResa, _rowToWaitingResa, _localStatusToDb, _dbStatutToLocal,
    getTodayISO, getReservations, getReservationList, getPartisSansPlace, saveCheckin, libererPlacePartie, deplacerPlace, updateStatus,
    updateSpotField, clearSlot, addReservation, removeReservation,
    updateReservationStatus, updateReservationField,
    getWeekReservationCounts, getAbsentsThisMonthCount, getPassRemainingCount,
    getReservationsForInscription, getReservationsForGroupe,
    markArrivalFromList, addWalkinToList, assignSpotFromWaiting,
    subscribeSlot, unsubscribeSlot,
  };
}
