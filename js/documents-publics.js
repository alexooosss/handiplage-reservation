// js/documents-publics.js
// Ce que les responsables mettent à disposition des usagers, sans toucher au code :
//   - le règlement de fonctionnement (PDF dans l'espace de fichiers « documents », table documents_publics)
//   - les liens utiles (table liens_utiles : Meduseo…)
//   - les documents utiles (table documents_utiles : PDF ou images, certains visibles aussi sans compte)
//   DocumentsPublics.urlReglement()          → adresse du PDF en vigueur, ou null
//   DocumentsPublics.liensUtiles()           → [{ titre, description, url }]
//   DocumentsPublics.documentsUtiles()       → [{ titre, description, url, type_mime, public… }] (sans compte : les publics seulement)
//   DocumentsPublics.afficherDocuments(id)   → remplit le bloc « Documents utiles » (masqué s'il n'y a rien)
//   DocumentsPublics.lierCaseReglement(id)   → case « J'ai lu et j'accepte le règlement… » : lien vers le PDF et année de la saison
'use strict';

var DocumentsPublics = (function () {
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };

  async function infoReglement() {
    try {
      var r = await supabaseClient.from('documents_publics').select('chemin, nom_fichier, mis_a_jour').eq('cle', 'reglement').maybeSingle();
      if (r.error || !r.data) return null;
      return Object.assign({}, r.data, { url: supabaseClient.storage.from('documents').getPublicUrl(r.data.chemin).data.publicUrl });
    } catch (e) { return null; }
  }
  async function urlReglement() { var i = await infoReglement(); return i ? i.url : null; }

  async function liensUtiles() {
    try {
      var r = await supabaseClient.from('liens_utiles').select('id, titre, description, url, ordre').order('ordre').order('created_at');
      return r.error ? [] : (r.data || []);
    } catch (e) { return []; }
  }

  // Documents utiles : la base ne renvoie aux visiteurs sans compte que ceux cochés « aussi sans compte »
  async function documentsUtiles() {
    try {
      var r = await supabaseClient.from('documents_utiles').select('id, titre, description, chemin, nom_fichier, type_mime, public, ordre, updated_at').order('ordre').order('created_at');
      if (r.error) return [];
      return (r.data || []).map(function (d) { return Object.assign({}, d, { url: supabaseClient.storage.from('documents').getPublicUrl(d.chemin).data.publicUrl }); });
    } catch (e) { return []; }
  }
  var TYPES = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WEBP' };
  function typeCourt(mime) { return TYPES[mime] || 'Fichier'; }
  function listeDocumentsHtml(docs) {
    return '<ul class="docs-utiles">' + docs.map(function (d) {
      var t = typeCourt(d.type_mime);
      return '<li><a href="' + esc(d.url) + '" target="_blank" rel="noopener">'
        + '<span class="docs-utiles-type" aria-hidden="true">' + t + '</span>'
        + '<span class="docs-utiles-txt"><b>' + esc(d.titre) + '</b>' + (d.description ? '<span>' + esc(d.description) + '</span>' : '') + '</span>'
        + '<span class="sr-only"> (' + (t === 'PDF' ? 'document PDF' : 'image ' + t) + ', s\'ouvre dans un nouvel onglet)</span></a></li>';
    }).join('') + '</ul>';
  }
  // Bloc d'une page publique (connexion, inscription) : titre + liste ; reste masqué s'il n'y a aucun document
  async function afficherDocuments(zoneId) {
    var zone = document.getElementById(zoneId);
    if (!zone) return;
    var docs = await documentsUtiles();
    if (!docs.length) { zone.hidden = true; return; }
    zone.innerHTML = '<h2 class="docs-utiles-titre">Documents utiles</h2>' + listeDocumentsHtml(docs);
    zone.hidden = false;
  }

  async function lierCaseReglement(inputId) {
    var input = document.getElementById(inputId);
    var label = input && input.closest('label');
    if (!label) return;
    var res = await Promise.all([
      urlReglement(),
      typeof getSaisonCourante === 'function' ? getSaisonCourante().catch(function () { return null; }) : Promise.resolve(null),
    ]);
    var url = res[0], annee = res[1] || (label.textContent.match(/20\d\d/) || [new Date().getFullYear()])[0];
    var coche = input.checked;
    label.innerHTML = '';
    label.appendChild(input);
    input.checked = coche;
    var reste = document.createElement('span');
    reste.innerHTML = ' J\'ai lu et j\'accepte le '
      + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener" class="lien-reglement">règlement de fonctionnement Handiplage ' + esc(annee) + '<span class="sr-only"> (PDF, s\'ouvre dans un nouvel onglet)</span></a>'
             : 'règlement de fonctionnement Handiplage ' + esc(annee))
      + ' sans restriction';
    label.appendChild(reste);
  }

  return { infoReglement: infoReglement, urlReglement: urlReglement, liensUtiles: liensUtiles, documentsUtiles: documentsUtiles, typeCourt: typeCourt,
    listeDocumentsHtml: listeDocumentsHtml, afficherDocuments: afficherDocuments, lierCaseReglement: lierCaseReglement };
})();

if (typeof module !== 'undefined') module.exports = DocumentsPublics;
