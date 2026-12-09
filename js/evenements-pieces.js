// js/evenements-pieces.js
// Documents à fournir pour un événement (certificat médical, autorisation…) : outils communs
// à l'écran de l'équipe (evenements-staff.js) et à l'espace usager (usager-evenements.js).
// Fichiers dans l'espace privé « evenements » (supabase/migration-evenements-documents.sql) :
//   modeles/<événement>/<fichier>                  modèle à télécharger
//   pieces/<événement>/<personne>/<fichier>         document déposé (personne : inscription de l'usager, ou ext-<ligne>)
'use strict';

var EvtPieces = (function () {
  var TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
  var MAX = 10 * 1024 * 1024;
  var ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';

  function nomPropre(nom) {
    var ext = (String(nom || '').match(/\.[a-z0-9]{2,5}$/i) || [''])[0].toLowerCase();
    var base = String(nom || 'document').replace(/\.[a-z0-9]{2,5}$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'document';
    return base + ext;
  }
  function unique() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // Contrôle avant envoi : message d'erreur, ou '' si le fichier convient
  function verifier(f) {
    if (!f) return 'Choisissez un fichier.';
    if (TYPES.indexOf(f.type) < 0) return 'Format non accepté : envoyez un PDF, ou une photo JPG ou PNG.';
    if (f.size > MAX) return 'Fichier trop lourd : 10 Mo au plus.';
    return '';
  }

  // Envoie un fichier dans l'espace « evenements » ; renvoie son chemin
  async function envoyer(dossier, f) {
    var m = verifier(f);
    if (m) throw new Error(m);
    var chemin = dossier + '/' + unique() + '-' + nomPropre(f.name);
    var up = await supabaseClient.storage.from('evenements').upload(chemin, f, { contentType: f.type, upsert: false });
    if (up.error) throw new Error('Envoi impossible : ' + up.error.message);
    return chemin;
  }

  // Dépose un document pour une personne : evtInscription vide = l'usager connecté
  async function deposer(doc, evtInscription, personne, f) {
    var chemin = await envoyer('pieces/' + doc.evenement_id + '/' + personne, f);
    var r = await supabaseClient.rpc('evt_deposer_piece', { p_document: doc.id, p_evt_inscription: evtInscription || null, p_chemin: chemin, p_nom: f.name, p_type: f.type });
    if (r.error) throw new Error(r.error.message);
    return r.data;
  }

  // Ouvre un fichier (lien temporaire de 5 minutes). La fenêtre est ouverte tout de suite (sinon bloquée sur téléphone).
  async function ouvrir(chemin) {
    var w = window.open('', '_blank');
    var r = await supabaseClient.storage.from('evenements').createSignedUrl(chemin, 300);
    if (r.error || !r.data) { if (w) w.close(); alert('Document indisponible : ' + (r.error ? r.error.message : 'introuvable')); return; }
    if (w) w.location.href = r.data.signedUrl; else window.location.href = r.data.signedUrl;
  }

  // État d'un document pour une personne : manquant, a_verifier, valide, refuse
  function etat(piece) { return piece ? piece.statut : 'manquant'; }
  var LIBELLES = { manquant: 'Manquant', a_verifier: 'À vérifier', valide: 'Validé', refuse: 'Refusé' };

  return { ACCEPT: ACCEPT, verifier: verifier, envoyer: envoyer, deposer: deposer, ouvrir: ouvrir, etat: etat, LIBELLES: LIBELLES };
})();

if (typeof module !== 'undefined') module.exports = { EvtPieces: EvtPieces };
