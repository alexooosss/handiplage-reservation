'use strict';

// Colonnes structurées — ne vont PAS dans metadata
var STRUCTURED_COLS = [
  'id', 'user_id',
  'nom', 'prenom', 'mail', 'telephone',
  'statut',
  'pass_actif', 'pass_activated_at',
  'derniere_saison_validee',
  'created_at', 'updated_at',
  // champs locaux gérés séparément
  'pass', 'createdAt', 'updatedAt', 'derniereSaisonValidee',
];

var _inscriptionsCache = null;
var _vueFicheDispo = null;   // vue « inscriptions_fiche » disponible ? (null = pas encore testé)

// Champs ajoutés à l'objet local pour l'affichage : jamais enregistrés en base
var _CHAMPS_LOCAUX_FICHE = ['_docsNonCharges', 'justificatif1Entete', 'justificatif2Entete'];

// ── Justificatifs dans l'espace de fichiers privé « justificatifs » ──
// Dans l'inscription, le champ ne garde qu'une référence « stockage:<type>:<chemin> » (quelques octets au lieu de
// plusieurs Mo). À l'affichage, le fichier est téléchargé et redevient une « data URL » : le reste du site
// (aperçu, visionneuse) fonctionne sans changement. Les anciens justificatifs encore dans la base restent lisibles.
var _refsDe = {};   // data URL téléchargée ou déposée → sa référence (pour ne pas redéposer un fichier inchangé)
function estRefJustificatif(v) { return typeof v === 'string' && v.indexOf('stockage:') === 0; }
function _refType(ref) { return ref.split(':')[1] || ''; }
function _refChemin(ref) { return ref.split(':').slice(2).join(':'); }
var _EXT_JUSTIF = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'application/pdf': 'pdf' };

async function _refVersDataUrl(ref) {
  var r = await supabaseClient.storage.from('justificatifs').download(_refChemin(ref));
  if (r.error) throw r.error;
  var url = await new Promise(function(ok, ko) { var fr = new FileReader(); fr.onload = function() { ok(fr.result); }; fr.onerror = ko; fr.readAsDataURL(r.data); });
  url = url.replace(/^data:[^;,]*;/, 'data:' + _refType(ref) + ';');   // le type déposé fait foi
  _refsDe[url] = ref;
  return url;
}

/** Dépose un justificatif (data URL) dans l'espace de fichiers ; renvoie sa référence. */
async function deposerJustificatif(dataUrl) {
  var m = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl || '');
  if (!m || !_EXT_JUSTIF[m[1]]) throw new Error('Format de justificatif non pris en charge');
  var bin = atob(m[2]), octets = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
  var chemin = 'inscriptions/' + id + '/document.' + _EXT_JUSTIF[m[1]];
  var r = await supabaseClient.storage.from('justificatifs').upload(chemin, new Blob([octets], { type: m[1] }), { contentType: m[1], upsert: false });
  if (r.error) throw r.error;
  var ref = 'stockage:' + m[1] + ':' + chemin;
  _refsDe[dataUrl] = ref;
  return ref;
}

// Avant d'écrire une inscription : chaque justificatif en data URL devient une référence (déposé s'il est nouveau).
// Si l'espace de fichiers n'est pas disponible (migration pas encore faite), il reste dans la base comme avant.
async function _justifsVersStockage(meta) {
  if (!meta) return meta;
  for (var k of ['justificatif1', 'justificatif2']) {
    var v = meta[k];
    if (typeof v !== 'string' || v.indexOf('data:') !== 0) continue;
    if (_refsDe[v]) { meta[k] = _refsDe[v]; continue; }
    try { meta[k] = await deposerJustificatif(v); }
    catch (e) { console.warn('Justificatif gardé dans la base (espace de fichiers indisponible) :', e && e.message); }
  }
  return meta;
}

/**
 * Justificatifs d'une inscription, téléchargés à la demande (bouton « Voir le justificatif »).
 */
async function getJustificatifs(id) {
  var result = await supabaseClient
    .from('inscriptions')
    .select('justificatif1:metadata->>justificatif1,justificatif2:metadata->>justificatif2')
    .eq('id', id)
    .single();
  if (result.error) throw result.error;
  var out = { justificatif1: result.data.justificatif1 || null, justificatif2: result.data.justificatif2 || null };
  for (var k of ['justificatif1', 'justificatif2']) {
    if (!estRefJustificatif(out[k])) continue;
    try { out[k] = await _refVersDataUrl(out[k]); }
    catch (e) { console.error('Justificatif introuvable dans l\'espace de fichiers :', e && e.message); out[k] = null; }
  }
  return out;
}

/**
 * Déplace dans l'espace de fichiers les justificatifs encore stockés dans la base (une fois, pour alléger
 * la base). onAvance(fait, total) est appelé après chaque inscription. Renvoie le nombre d'inscriptions traitées.
 */
async function compterJustificatifsADeplacer() {
  var r = await supabaseClient.rpc('justificatifs_a_deplacer');
  return r.error ? null : (r.data || []).length;
}
async function deplacerJustificatifs(onAvance) {
  var r = await supabaseClient.rpc('justificatifs_a_deplacer');
  if (r.error) throw r.error;
  var ids = (r.data || []).map(function(x) { return x.id; });
  var fait = 0;
  for (var id of ids) {
    var ligne = await supabaseClient.from('inscriptions').select('metadata').eq('id', id).single();
    if (ligne.error || !ligne.data) continue;
    var meta = Object.assign({}, ligne.data.metadata);
    var avant = JSON.stringify([meta.justificatif1, meta.justificatif2]);
    for (var k of ['justificatif1', 'justificatif2']) {
      if (typeof meta[k] === 'string' && meta[k].indexOf('data:') === 0) meta[k] = await deposerJustificatif(meta[k]);
    }
    if (JSON.stringify([meta.justificatif1, meta.justificatif2]) !== avant) {
      var maj = await supabaseClient.from('inscriptions').update({ metadata: meta }).eq('id', id);
      if (maj.error) throw maj.error;
    }
    fait++;
    if (onAvance) onAvance(fait, ids.length);
  }
  _inscriptionsCache = null;
  return fait;
}

// ── Transformations pures ──────────────────────────────────────────────────

/**
 * DB row → objet local inscription
 */
function _rowToInscription(row) {
  var obj = {
    id:        row.id,
    nom:       row.nom,
    prenom:    row.prenom,
    mail:      row.mail,
    telephone: row.telephone,
    statut:    row.statut,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pass: row.pass_actif
      ? { actif: true, activatedAt: row.pass_activated_at }
      : null,
    derniereSaisonValidee: row.derniere_saison_validee !== undefined ? row.derniere_saison_validee : null,
  };

  // Version légère (chargerCacheInscriptions) : le gilet est lu seul dans metadata
  if (row.gilet !== undefined) obj.gilet = row.gilet;

  // Étale les champs metadata au top-level
  if (row.metadata && typeof row.metadata === 'object') {
    var keys = Object.keys(row.metadata);
    for (var i = 0; i < keys.length; i++) {
      obj[keys[i]] = row.metadata[keys[i]];
    }
  }

  return obj;
}

/**
 * Objet local inscription → colonnes DB + metadata
 * N'inclut PAS id, createdAt, updatedAt (gérés par Supabase).
 */
function _inscriptionToRow(data) {
  var metadata = {};
  var keys = Object.keys(data);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (STRUCTURED_COLS.indexOf(k) === -1) {
      metadata[k] = data[k];
    }
  }

  var row = {
    nom:               data.nom       !== undefined ? data.nom       : null,
    prenom:            data.prenom    !== undefined ? data.prenom    : null,
    mail:              data.mail      !== undefined ? data.mail      : null,
    telephone:         data.telephone !== undefined ? data.telephone : null,
    statut:            data.statut    !== undefined ? data.statut    : 'en_attente',
    pass_actif:        data.pass ? Boolean(data.pass.actif) : false,
    pass_activated_at: data.pass ? (data.pass.activatedAt || null) : null,
    metadata:          metadata,
  };

  return row;
}

// ── Fonctions async Supabase ──────────────────────────────────────────────

/**
 * SELECT * FROM inscriptions ORDER BY nom
 * Peuple _inscriptionsCache et retourne le tableau.
 */
async function getInscriptions() {
  var result = await supabaseClient
    .from('inscriptions')
    .select('*')
    .order('nom');
  if (result.error) throw result.error;
  _inscriptionsCache = (result.data || []).map(_rowToInscription);
  return _inscriptionsCache;
}

/**
 * Version légère pour la liste / le tableau de bord de l'onglet Inscription :
 * uniquement les champs affichés, SANS les justificatifs (base64 lourds).
 * La fiche complète se charge à part avec getInscriptionById().
 */
async function getInscriptionsListe() {
  var result = await supabaseClient
    .from('inscriptions')
    .select('id,nom,prenom,mail,telephone,statut,created_at,updated_at,pass_actif,pass_activated_at,derniere_saison_validee,'
      + 'dateNaissance:metadata->dateNaissance,'
      + 'justificatif1Name:metadata->>justificatif1Name,'
      + 'justificatif2Name:metadata->>justificatif2Name,'
      + 'justificatifStatut:metadata->>justificatifStatut')
    .order('nom');
  if (result.error) throw result.error;
  return (result.data || []).map(function(row) {
    var obj = _rowToInscription(row);
    obj.dateNaissance      = row.dateNaissance || null;
    obj.justificatif1Name  = row.justificatif1Name || '';
    obj.justificatif2Name  = row.justificatif2Name || '';
    obj.justificatifStatut = row.justificatifStatut || null;
    return obj;
  });
}

/**
 * Cache léger pour les suggestions de noms et le pass (fenêtres de réservation) :
 * colonnes simples uniquement, SANS metadata (justificatifs et signature en base64, très lourds).
 * Lecture seule : rien n'est jamais réécrit en base à partir de ce cache.
 * (getInscriptions() reste la version complète, utilisée par la carte des usagers.)
 */
async function chargerCacheInscriptions() {
  var result = await supabaseClient
    .from('inscriptions')
    .select('id,user_id,nom,prenom,mail,telephone,statut,pass_actif,pass_activated_at,derniere_saison_validee,created_at,updated_at,gilet:metadata->>gilet')
    .order('nom');
  if (result.error) throw result.error;
  _inscriptionsCache = (result.data || []).map(_rowToInscription);
  return _inscriptionsCache;
}

/**
 * Retourne le cache synchrone (jamais null : [] si vide).
 */
function getCachedInscriptions() {
  return _inscriptionsCache || [];
}

/**
 * SELECT * FROM inscriptions WHERE id = id
 */
async function getInscriptionById(id) {
  // Fiche sans les justificatifs (vue inscriptions_fiche, voir supabase/migration-justificatifs.sql) :
  // ils ne sont téléchargés qu'au clic sur « Voir le justificatif » (getJustificatifs).
  if (_vueFicheDispo !== false) {
    var leger = await supabaseClient.from('inscriptions_fiche').select('*').eq('id', id).single();
    if (!leger.error) {
      _vueFicheDispo = true;
      var obj = _rowToInscription(leger.data);
      obj._docsNonCharges      = true;
      obj.justificatif1Entete  = leger.data.justificatif1_entete || '';
      obj.justificatif2Entete  = leger.data.justificatif2_entete || '';
      return obj;
    }
    // Vue absente (migration pas encore exécutée) : on charge tout, comme avant
    if (leger.error.code === '42P01' || leger.error.code === 'PGRST205' || /inscriptions_fiche/.test(leger.error.message || '')) {
      _vueFicheDispo = false;
    } else {
      throw leger.error;
    }
  }
  var result = await supabaseClient
    .from('inscriptions')
    .select('*')
    .eq('id', id)
    .single();
  if (result.error) throw result.error;
  return _rowToInscription(result.data);
}

/**
 * INSERT INTO inscriptions
 * Met à jour le cache, retourne l'objet créé.
 */
async function createInscription(data) {
  var row = _inscriptionToRow(data);
  if (row.metadata) row.metadata = await _justifsVersStockage(Object.assign({}, row.metadata));

  var result = await supabaseClient
    .from('inscriptions')
    .insert(row)
    .select()
    .single();
  if (result.error) throw result.error;
  var created = _rowToInscription(result.data);

  if (_inscriptionsCache !== null) {
    _inscriptionsCache.push(created);
    _inscriptionsCache.sort(function(a, b) {
      return (a.nom || '').localeCompare(b.nom || '', 'fr');
    });
  }

  return created;
}

/**
 * UPDATE inscriptions SET ... WHERE id = id
 * partial peut contenir n'importe quel champ local (statut, pass, nom, etc.)
 * Met à jour le cache, retourne l'objet mis à jour.
 */
async function updateInscription(id, partial) {
  var row = {};
  if (partial.statut            !== undefined) row.statut            = partial.statut;
  if (partial.pass_actif        !== undefined) row.pass_actif        = partial.pass_actif;
  if (partial.pass_activated_at !== undefined) row.pass_activated_at = partial.pass_activated_at;
  if (partial.derniere_saison_validee !== undefined) row.derniere_saison_validee = partial.derniere_saison_validee;
  if (partial.nom               !== undefined) row.nom               = partial.nom;
  if (partial.prenom            !== undefined) row.prenom            = partial.prenom;
  if (partial.mail              !== undefined) row.mail              = partial.mail;
  if (partial.telephone         !== undefined) row.telephone         = partial.telephone;
  if (partial.metadata          !== undefined) {
    row.metadata = Object.assign({}, partial.metadata);
    _CHAMPS_LOCAUX_FICHE.forEach(function(k) { delete row.metadata[k]; });
    // Fiche ouverte sans les justificatifs : on ne les envoie pas du tout (clé absente).
    // Le garde-fou en base (trigger garder_justificatifs) les conserve alors tels quels.
    // Une suppression explicite (null) ou un nouveau document reste bien enregistré.
    if (partial.metadata._docsNonCharges) {
      ['justificatif1', 'justificatif2'].forEach(function(k) {
        if (row.metadata[k] === undefined) delete row.metadata[k];
      });
    }
  }
  if (row.metadata) row.metadata = await _justifsVersStockage(row.metadata);
  row.updated_at = new Date().toISOString();

  var result = await supabaseClient
    .from('inscriptions')
    .update(row)
    .eq('id', id)
    .select(_vueFicheDispo ? 'id' : '*')
    .single();
  if (result.error) throw result.error;
  // Avec la vue : on relit la fiche sans les justificatifs (quelques Ko au lieu de plusieurs Mo)
  var updated = _vueFicheDispo ? await getInscriptionById(id) : _rowToInscription(result.data);

  if (_inscriptionsCache !== null) {
    var idx = _inscriptionsCache.findIndex(function(i) { return i.id === id; });
    if (idx !== -1) _inscriptionsCache[idx] = updated;
  }

  return updated;
}

/**
 * DELETE FROM inscriptions WHERE id = id
 * Met à jour le cache.
 */
async function deleteInscription(id) {
  var result = await supabaseClient
    .from('inscriptions')
    .delete()
    .eq('id', id);
  if (result.error) throw result.error;

  if (_inscriptionsCache !== null) {
    _inscriptionsCache = _inscriptionsCache.filter(function(insc) {
      return insc.id !== id;
    });
  }
}

// ── Realtime ──────────────────────────────────────────────────────────────

var _inscriptionsChannel = null;

/**
 * Abonnement Realtime sur la table inscriptions.
 * onUpdate(payload) est appelé à chaque changement.
 */
function subscribeInscriptions(onUpdate) {
  _inscriptionsChannel = supabaseClient
    .channel('inscriptions-changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'inscriptions' },
      onUpdate
    )
    .subscribe();
}

/**
 * Désinscription du canal Realtime.
 */
function unsubscribeInscriptions() {
  if (_inscriptionsChannel) {
    supabaseClient.removeChannel(_inscriptionsChannel);
    _inscriptionsChannel = null;
  }
}

// ── Export (Node tests + browser global) ─────────────────────────────────

if (typeof module !== 'undefined') {
  module.exports = {
    _rowToInscription,
    _inscriptionToRow,
    getInscriptions,
    getCachedInscriptions,
    getInscriptionById,
    getJustificatifs,
    createInscription,
    updateInscription,
    deleteInscription,
    subscribeInscriptions,
    unsubscribeInscriptions,
  };
}
