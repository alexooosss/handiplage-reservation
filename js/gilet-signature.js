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

  // Badge « G » sur la plage : la personne a accepté le gilet, il est obligatoire pour elle
  function porteGilet(inscOuId) {
    var insc = inscOuId && typeof inscOuId === 'object' ? inscOuId
      : (inscOuId && typeof getCachedInscriptions === 'function' ? getCachedInscriptions().find(function (i) { return i.id === inscOuId; }) : null);
    return !!(insc && insc.gilet === 'oui');
  }
  // Pictogramme de gilet de sauvetage (deux pans, col en V, deux sangles)
  var PICTO = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8.2 2.5 5 4.3c-.6.3-1 1-1 1.7V20c0 .8.7 1.5 1.5 1.5H11V9.2L8.2 2.5Zm7.6 0L13 9.2v12.3h5.5c.8 0 1.5-.7 1.5-1.5V6c0-.7-.4-1.4-1-1.7l-3.2-1.8Z"/><path stroke="#fff" stroke-width="1.6" d="M4 13h7m2 0h7M4 17h7m2 0h7"/></svg>';
  function badgeHtml(inscOuId) {
    return porteGilet(inscOuId) ? '<span class="gilet-g" role="img" title="Gilet de sauvetage obligatoire" aria-label="Gilet de sauvetage obligatoire">' + PICTO + '</span>' : '';
  }

  return { statutHtml: statutHtml, boutonHtml: boutonHtml, brancher: brancher, porteGilet: porteGilet, badgeHtml: badgeHtml, picto: PICTO, _ouvrirSignature: ouvrirSignature };
})();

// Badge d'une réservation (rien pour un groupe ou une personne non inscrite)
function giletBadge(resa) {
  if (!resa || resa.resaType === 'groupe' || !resa.inscriptionId) return '';
  return GiletSignature.badgeHtml(resa.inscriptionId);
}

if (typeof module !== 'undefined') module.exports = GiletSignature;
