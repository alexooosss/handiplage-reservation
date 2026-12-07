'use strict';

var _groupesCache = null;

// Notes internes de l'équipe : table à part (groupes_notes), que les comptes des groupes ne peuvent pas lire (RGPD)
var _notesGroupes = {};
async function _chargerNotesGroupes() {
  var r = await supabaseClient.from('groupes_notes').select('groupe_id, notes');
  if (r.error) return; // script SQL pas encore lancé : pas de notes
  _notesGroupes = {};
  (r.data || []).forEach(function(n) { _notesGroupes[n.groupe_id] = n.notes || ''; });
}
async function _enregistrerNotesGroupe(id, notes) {
  notes = (notes || '').trim();
  if ((_notesGroupes[id] || '') === notes) return;
  var r = notes
    ? await supabaseClient.from('groupes_notes').upsert({ groupe_id: id, notes: notes, updated_at: new Date().toISOString() })
    : await supabaseClient.from('groupes_notes').delete().eq('groupe_id', id);
  if (r.error) throw r.error;
  _notesGroupes[id] = notes;
}

function _rowToGroupe(row) {
  return {
    id:            row.id,
    nom:           row.nom,
    typeStructure: row.type_structure || 'Autre',
    referentNom:   row.referent_nom   || '',
    referentTel:   row.referent_tel   || '',
    referentEmail: row.referent_email || '',
    referentFonction: row.referent_fonction || '',
    commune:       row.commune        || '',
    adresse:       row.adresse        || '',
    userId:        row.user_id        || null,      // compte de l'espace groupe (référent·e)
    compteInviteAt: row.compte_invite_at || null,
    notes:         _notesGroupes[row.id] || '',
    createdAt:     row.created_at,
  };
}

async function getGroupes() {
  var res = await Promise.all([supabaseClient.from('groupes').select('*').order('nom'), _chargerNotesGroupes()]);
  var result = res[0];
  if (result.error) throw result.error;
  _groupesCache = (result.data || []).map(_rowToGroupe);
  return _groupesCache;
}

function getCachedGroupes() {
  return _groupesCache || [];
}

async function createGroupe(data) {
  var row = {
    nom:            data.nom,
    type_structure: data.typeStructure,
    referent_nom:   data.referentNom   || null,
    referent_tel:   data.referentTel   || null,
    referent_email: data.referentEmail || null,
    commune:        data.commune       || null,
  };
  if (data.referentFonction !== undefined) row.referent_fonction = data.referentFonction || null;
  if (data.adresse !== undefined) row.adresse = data.adresse || null;
  var result = await supabaseClient.from('groupes').insert(row).select().single();
  if (result.error) throw result.error;
  await _enregistrerNotesGroupe(result.data.id, data.notes);
  var g = _rowToGroupe(result.data);
  if (_groupesCache) {
    _groupesCache = [..._groupesCache, g].sort(function(a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  }
  return g;
}

async function updateGroupe(id, data) {
  var update = {
    nom:            data.nom,
    type_structure: data.typeStructure,
    referent_nom:   data.referentNom   || null,
    referent_tel:   data.referentTel   || null,
    referent_email: data.referentEmail || null,
    commune:        data.commune       || null,
  };
  if (data.referentFonction !== undefined) update.referent_fonction = data.referentFonction || null;
  if (data.adresse !== undefined) update.adresse = data.adresse || null;
  var result = await supabaseClient.from('groupes').update(update).eq('id', id).select().single();
  if (result.error) throw result.error;
  await _enregistrerNotesGroupe(id, data.notes);
  var g = _rowToGroupe(result.data);
  if (_groupesCache) {
    _groupesCache = _groupesCache.map(function(x) { return x.id === id ? g : x; })
      .sort(function(a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  }
  return g;
}

async function deleteGroupe(id) {
  var result = await supabaseClient.from('groupes').delete().eq('id', id);
  if (result.error) throw result.error;
  if (_groupesCache) _groupesCache = _groupesCache.filter(function(x) { return x.id !== id; });
}

function subscribeGroupes(onUpdate) {
  return supabaseClient.channel('groupes-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'groupes' }, async function() {
      await getGroupes();
      onUpdate();
    })
    .subscribe();
}

if (typeof module !== 'undefined') {
  module.exports = { getGroupes, getCachedGroupes, createGroupe, updateGroupe, deleteGroupe, subscribeGroupes };
}
