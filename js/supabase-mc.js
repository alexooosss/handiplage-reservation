'use strict';

// Créneaux de la main courante d'une date : ceux de sa grille horaire
function _mcCreneaux(date) {
  return date && typeof slotsDuJour === 'function' ? slotsDuJour(date) : SLOTS;
}

function _mcDefault(date) {
  var slots = {};
  _mcCreneaux(date).forEach(function(s) {
    slots[s.id] = { resa:0, walkin:0, gpe_pers:0, gpe_acc:0, acc_total:0, tiralos:0, hippocampes:0, audioplage:0, transferts:0, leve_personne:0 };
  });
  return {
    staff: { entretien_matin:'', entretien_aprem:'', accueil_matin:'', accueil_aprem:'', police:false, plage_nettoyee:false },
    slots: slots,
    notes: [],
    _isNew: true,
  };
}

function _rowsToMcData(rows, date) {
  var def = _mcDefault(date);
  if (!rows || rows.length === 0) return def;

  // Prendre staff et notes depuis la première ligne (ou slot 1)
  var refRow = rows.find(function(r) { return r.creneau_id === 1; }) || rows[0];
  var mc = {
    staff: Object.assign({}, def.staff, refRow.staff || {}),
    notes: refRow.notes || [],
    slots: Object.assign({}, def.slots),
    _isNew: false,
  };

  rows.forEach(function(row) {
    mc.slots[row.creneau_id] = Object.assign({}, def.slots[row.creneau_id], row.compteurs || {});
  });

  return mc;
}

async function getMcData(date) {
  var result = await supabaseClient.from('main_courante').select('*').eq('date', date).order('creneau_id', { ascending: true });
  if (result.error) throw result.error;
  return _rowsToMcData(result.data, date);
}

async function saveMcData(date, data) {
  var rows = _mcCreneaux(date).map(function(s) {
    return {
      date:       date,
      creneau_id: s.id,
      staff:      data.staff || {},
      compteurs:  data.slots && data.slots[s.id] ? data.slots[s.id] : {},
      notes:      data.notes || [],
      updated_at: new Date().toISOString(),
    };
  });
  var result = await supabaseClient.from('main_courante').upsert(rows, { onConflict: 'date,creneau_id' });
  if (result.error) throw result.error;
}

// Toutes les mains courantes d'une période, regroupées par date : { 'AAAA-MM-JJ': mc, … }
async function getMcRange(startDate, endDate) {
  var result = await supabaseClient.from('main_courante').select('*')
    .gte('date', startDate).lte('date', endDate)
    .order('date', { ascending: true }).order('creneau_id', { ascending: true });
  if (result.error) throw result.error;
  var parDate = {};
  (result.data || []).forEach(function(r) { (parDate[r.date] = parDate[r.date] || []).push(r); });
  var out = {};
  Object.keys(parDate).sort().forEach(function(d) { out[d] = _rowsToMcData(parDate[d], d); });
  return out;
}

async function getMcDates() {
  var result = await supabaseClient
    .from('main_courante')
    .select('date')
    .order('date', { ascending: false });
  if (result.error) throw result.error;
  // Dédupliquer (une ligne par creneau_id → plusieurs lignes par date)
  var seen = {};
  return (result.data || [])
    .map(function(r) { return r.date; })
    .filter(function(d) { if (seen[d]) return false; seen[d] = true; return true; });
}

// Abonnement Realtime main courante
var _mcChannel = null;

function subscribeMc(date, onUpdate) {
  if (_mcChannel) supabaseClient.removeChannel(_mcChannel);
  _mcChannel = supabaseClient.channel('mc-' + date)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'main_courante',
      filter: 'date=eq.' + date }, onUpdate)
    .subscribe();
}

function unsubscribeMc() {
  if (_mcChannel) {
    supabaseClient.removeChannel(_mcChannel);
    _mcChannel = null;
  }
}

if (typeof module !== 'undefined') {
  module.exports = { _mcDefault, _rowsToMcData, getMcData, saveMcData, getMcDates, getMcRange,
    subscribeMc, unsubscribeMc };
}
