// js/gilet-signature.js
// Port du gilet : l'usager qui avait accepté peut changer d'avis à son arrivée sur la plage.
// Sur sa fiche (interface des agents), « Il/elle refuse désormais le gilet » ouvre une attestation
// à signer au doigt ; la signature est enregistrée avec la date et l'heure. Le retour à « Accepté »
// se fait sans signature. Chaque changement est gardé dans l'historique de la fiche (giletHistorique).
//   GiletSignature.statutHtml(insc)              : « Accepté » / « Refusé · signé le … »
//   GiletSignature.boutonHtml(insc)              : bouton de changement
//   GiletSignature.brancher(racine, insc, apres) : relie le bouton ; apres(ficheMiseAJour) une fois enregistré
'use strict';

var GiletSignature = (function () {
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var STRUCTURE = ['id', 'nom', 'prenom', 'mail', 'telephone', 'statut', 'pass', 'createdAt', 'updatedAt'];
  function quand(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
  }

  function statutHtml(insc) {
    if (insc.gilet !== 'non') return 'Accepté';
    return '<strong class="rouge">Refusé</strong>' + (insc.giletSigneLe ? ' <small class="gilet-signe">· signé le ' + esc(quand(insc.giletSigneLe)) + '</small>' : ' <small class="gilet-signe">· à l\'inscription</small>');
  }
  function boutonHtml(insc) {
    var p = esc(insc.prenom || 'La personne');
    return insc.gilet === 'non'
      ? '<button type="button" class="gilet-btn" data-gilet="accepter">' + p + ' accepte de nouveau le gilet</button>'
      : '<button type="button" class="gilet-btn gilet-btn-refus" data-gilet="refuser">' + p + ' refuse désormais le gilet</button>';
  }

  async function enregistrer(insc, patch) {
    var meta = Object.assign({}, insc);
    STRUCTURE.forEach(function (k) { delete meta[k]; });
    var histo = Array.isArray(meta.giletHistorique) ? meta.giletHistorique.slice() : [];
    histo.push({ de: insc.gilet || 'oui', vers: patch.gilet, le: new Date().toISOString(), signe: !!patch.giletSignature });
    Object.assign(meta, patch, { giletHistorique: histo });
    return updateInscription(insc.id, { metadata: meta });
  }

  // Fenêtre d'attestation avec zone de signature au doigt (souris, stylet ou doigt)
  function ouvrirSignature(insc, apres) {
    var nom = ((insc.prenom || '') + ' ' + (insc.nom || '').toUpperCase()).trim();
    var fond = document.createElement('div');
    fond.className = 'gilet-fond';
    fond.innerHTML = '<div class="gilet-fenetre" role="dialog" aria-modal="true" aria-labelledby="gilet-titre">'
      + '<h2 id="gilet-titre">Refus du port du gilet de sauvetage</h2>'
      + '<p class="gilet-attestation">Je soussigné·e <b>' + esc(nom) + '</b> refuse le port du gilet de sauvetage, obligatoire dans le cadre de ma baignade, '
      + 'et j\'atteste dégager le CCAS d\'Antibes Juan-les-Pins de toutes responsabilités.</p>'
      + '<p class="gilet-date">Le ' + esc(quand(new Date().toISOString())) + '</p>'
      + '<div class="gilet-zone"><canvas aria-label="Zone de signature : signez avec le doigt" role="img"></canvas><span class="gilet-aide" aria-hidden="true">Signez ici avec le doigt</span></div>'
      + '<p class="gilet-erreur" role="alert"></p>'
      + '<div class="gilet-actions">'
      +   '<button type="button" class="gilet-effacer">Effacer</button>'
      +   '<span class="gilet-esp"></span>'
      +   '<button type="button" class="gilet-annuler">Annuler</button>'
      +   '<button type="button" class="gilet-valider" disabled>Valider la signature</button>'
      + '</div></div>';
    document.body.appendChild(fond);
    var retourFocus = document.activeElement;
    var canvas = fond.querySelector('canvas'), ctx = canvas.getContext('2d');
    var valider = fond.querySelector('.gilet-valider'), aide = fond.querySelector('.gilet-aide'), erreur = fond.querySelector('.gilet-erreur');
    var traits = 0, trace = false, dernier = null;

    function dimensionner() {
      var r = canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * ratio); canvas.height = Math.round(r.height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0a1628';
      traits = 0; valider.disabled = true; aide.hidden = false;
    }
    function point(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); canvas.setPointerCapture(e.pointerId); trace = true; dernier = point(e); ctx.beginPath(); ctx.arc(dernier.x, dernier.y, 1.2, 0, Math.PI * 2); ctx.fill(); });
    canvas.addEventListener('pointermove', function (e) {
      if (!trace) return;
      var p = point(e);
      ctx.beginPath(); ctx.moveTo(dernier.x, dernier.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      dernier = p; traits++;
      if (traits > 8) { valider.disabled = false; aide.hidden = true; }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { canvas.addEventListener(t, function () { trace = false; }); });

    function fermer() { fond.remove(); document.removeEventListener('keydown', clavier); if (retourFocus && retourFocus.focus) retourFocus.focus(); }
    function clavier(e) { if (e.key === 'Escape') fermer(); }
    document.addEventListener('keydown', clavier);
    fond.querySelector('.gilet-effacer').addEventListener('click', function () { ctx.clearRect(0, 0, canvas.width, canvas.height); traits = 0; valider.disabled = true; aide.hidden = false; });
    fond.querySelector('.gilet-annuler').addEventListener('click', fermer);
    valider.addEventListener('click', async function () {
      valider.disabled = true; valider.textContent = 'Enregistrement…'; erreur.textContent = '';
      try {
        var maj = await enregistrer(insc, { gilet: 'non', giletSignature: canvas.toDataURL('image/png'), giletSigneLe: new Date().toISOString() });
        fermer(); apres && apres(maj);
      } catch (err) {
        erreur.textContent = 'Signature non enregistrée : ' + (err.message || err) + '. Vérifiez la connexion et réessayez.';
        valider.disabled = false; valider.textContent = 'Valider la signature';
      }
    });
    requestAnimationFrame(function () { dimensionner(); fond.querySelector('.gilet-annuler').focus(); });
  }

  function brancher(racine, insc, apres) {
    var b = racine.querySelector('[data-gilet]');
    if (!b) return;
    b.addEventListener('click', async function () {
      if (b.dataset.gilet === 'refuser') { ouvrirSignature(insc, apres); return; }
      if (!confirm((insc.prenom || 'La personne') + ' accepte de nouveau le port du gilet ?')) return;
      b.disabled = true;
      try { var maj = await enregistrer(insc, { gilet: 'oui' }); apres && apres(maj); }
      catch (err) { b.disabled = false; alert('Changement non enregistré : ' + (err.message || err)); }
    });
  }

  return { statutHtml: statutHtml, boutonHtml: boutonHtml, brancher: brancher, _ouvrirSignature: ouvrirSignature };
})();

if (typeof module !== 'undefined') module.exports = GiletSignature;
