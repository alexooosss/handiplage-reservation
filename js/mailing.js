// js/mailing.js — Interface de mailing (droit « mailing » du profil).
// Nouveau message : destinataires (avec aperçu du nombre), type (Information du CCAS / Message de service),
// objet, éditeur simple, {prénom}, pièce jointe PDF, modèles, aperçu téléphone, essai, envoi immédiat ou programmé.
// Historique : suivi des envois (envoyés, échecs), annulation, reprise d'un ancien message. Modèles : renommer, supprimer.
// Les envois partent par la fonction serveur « mailing », par lots, dans la limite du jour (offre gratuite Brevo).
'use strict';

(async function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var appeler = async function (corps) {
    var r = await supabaseClient.functions.invoke('mailing', { body: corps });
    var err = r.error ? ((await (r.error.context && r.error.context.json ? r.error.context.json().catch(function () { return null; }) : null)) || {}).error || r.error.message : r.data && r.data.error;
    if (err) throw new Error(err);
    return r.data;
  };

  var session = null;
  try { session = await getSession(); } catch (e) {}
  if (!session) { window.location.href = 'login.html'; return; }
  if (!aDroit(session, 'mailing')) { window.location.href = pageApresConnexion(session) || 'login.html'; return; }
  $('btn-deconnexion').addEventListener('click', signOut);
  if (!accesPlanning(session)) $('btn-deconnexion').previousElementSibling.href = 'index.html';
  document.body.classList.remove('ml-attente');

  var corps = $('ml-corps');
  var onglet = 'nouveau';
  // Brouillon en cours (gardé en changeant d'onglet)
  var brouillon = { groupe: { source: 'usagers_accord' }, type: 'information', sujet: '', html: '', pj: null, quand: '' };
  var options = null;

  document.querySelectorAll('.ml-onglets button').forEach(function (b) {
    b.addEventListener('click', function () { garderBrouillon(); onglet = b.dataset.o; majOnglets(); afficher(); });
  });
  function majOnglets() { document.querySelectorAll('.ml-onglets button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.o === onglet)); }); }
  function garderBrouillon() {
    if (!$('ml-sujet')) return;
    brouillon.sujet = $('ml-sujet').value; brouillon.html = $('ml-editeur').innerHTML;
  }
  function afficher() { if (onglet === 'nouveau') nouveau(); else if (onglet === 'historique') historique(); else modeles(); }

  /* ───────── Nouveau message ───────── */
  var SOURCES = [
    ['usagers_accord', 'Usagers d\'accord', 'Tous les usagers qui ont accepté de recevoir les informations du CCAS.'],
    ['evenement', 'Inscrits à un événement', 'Handiplongée, atelier… (liste d\'attente comprise si vous le souhaitez).'],
    ['usagers', 'Usagers choisis', 'Venus une saison, réservation un jour donné, ville…'],
    ['equipe', 'L\'équipe', 'Handiplagistes, recrues, équipe administrative.'],
    ['vivier', 'Anciens du vivier', 'Les anciens qui ont accepté d\'être recontactés.'],
  ];
  async function nouveau() {
    if (!options) {
      corps.innerHTML = '<p class="ml-note">Chargement…</p>';
      try { options = await appeler({ action: 'options' }); }
      catch (e) { corps.innerHTML = '<div class="ml-alerte">Le mailing n\'est pas encore installé : ' + esc(e.message) + '. Il faut lancer la migration « demandes lot 5 » et déployer la fonction « mailing » dans Supabase.</div>'; return; }
    }
    var g = brouillon.groupe;
    var saisonCourante = new Date().getFullYear();
    corps.innerHTML = ''
      + '<section class="ml-carte" aria-labelledby="ml-t1"><h2 id="ml-t1"><span class="ml-num">1</span> À qui ?</h2>'
      +   '<div class="ml-sources" role="radiogroup" aria-label="Destinataires">' + SOURCES.map(function (s) {
            return '<label class="ml-source"><input type="radio" name="ml-source" value="' + s[0] + '"' + (g.source === s[0] ? ' checked' : '') + '><span><b>' + s[1] + '</b><small>' + s[2] + '</small></span></label>';
          }).join('') + '</div>'
      +   '<div id="ml-filtres" class="ml-filtres"></div>'
      +   '<p class="ml-compte" id="ml-compte" aria-live="polite"></p>'
      + '</section>'
      + '<section class="ml-carte" aria-labelledby="ml-t2"><h2 id="ml-t2"><span class="ml-num">2</span> Type de message</h2>'
      +   '<div class="ml-types" role="radiogroup" aria-label="Type de message">'
      +     '<label class="ml-source"><input type="radio" name="ml-type" value="information"' + (brouillon.type === 'information' ? ' checked' : '') + '><span><b>Information du CCAS</b><small>Annonce, programme, nouvel atelier… Les usagers qui ont refusé ces informations sont retirés, et un lien « Ne plus recevoir ces informations » est ajouté.</small></span></label>'
      +     '<label class="ml-source"><input type="radio" name="ml-type" value="service"' + (brouillon.type === 'service' ? ' checked' : '') + '><span><b>Message de service</b><small>Fermeture de la plage, changement d\'horaire d\'un événement… Il part à toutes les personnes concernées.</small></span></label>'
      +   '</div>'
      + '</section>'
      + '<section class="ml-carte" aria-labelledby="ml-t3"><h2 id="ml-t3"><span class="ml-num">3</span> Le message</h2>'
      +   '<div class="ml-modele-barre"><label>Partir d\'un modèle <select id="ml-modele"><option value="">—</option></select></label></div>'
      +   '<label class="ml-champ">Objet<input id="ml-sujet" maxlength="150" value="' + esc(brouillon.sujet) + '" placeholder="ex. Le programme de l\'été à la Handiplage"></label>'
      +   '<div class="ml-champ"><span id="ml-lbl-msg">Message</span>'
      +     '<div class="ml-outils" role="toolbar" aria-label="Mise en forme">'
      +       '<button type="button" data-cmd="titre" title="Titre">Titre</button><button type="button" data-cmd="bold" title="Gras"><b>G</b></button><button type="button" data-cmd="italic" title="Italique"><i>I</i></button>'
      +       '<button type="button" data-cmd="insertUnorderedList" title="Liste à puces">• Liste</button><button type="button" data-cmd="lien" title="Lien">Lien</button>'
      +       '<label class="ml-outil-fichier" title="Image (affiche, photo)">Image<input type="file" id="ml-image" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>'
      +       '<button type="button" data-cmd="prenom" title="Insère le prénom de chaque destinataire">{prénom}</button>'
      +     '</div>'
      +     '<div id="ml-editeur" class="ml-editeur" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="ml-lbl-msg">' + (brouillon.html || '<p>Bonjour {prénom},</p><p></p>') + '</div>'
      +     '<small class="ml-aide">{prénom} est remplacé par le prénom de chaque personne. L\'en-tête « Handiplage · CCAS d\'Antibes » et le pied de message sont ajoutés automatiquement.</small>'
      +   '</div>'
      +   '<div class="ml-pj"><label class="ml-bouton">Joindre un PDF<input type="file" id="ml-pj" accept="application/pdf" hidden></label><span id="ml-pj-nom">' + (brouillon.pj ? '📎 ' + esc(brouillon.pj.nom) + ' <button type="button" class="ml-lien" id="ml-pj-retirer">retirer</button>' : '') + '</span></div>'
      +   '<div class="ml-actions-msg"><button type="button" class="ml-bouton" id="ml-apercu-btn">Aperçu sur téléphone</button><button type="button" class="ml-bouton" id="ml-essai">M\'envoyer un essai</button><button type="button" class="ml-bouton" id="ml-sauver-modele">Enregistrer comme modèle</button></div>'
      +   '<div id="ml-apercu" class="ml-apercu" hidden><iframe title="Aperçu du message sur téléphone" id="ml-apercu-cadre"></iframe></div>'
      +   '<p class="ml-etat" id="ml-etat-msg" role="status"></p>'
      + '</section>'
      + '<section class="ml-carte" aria-labelledby="ml-t4"><h2 id="ml-t4"><span class="ml-num">4</span> Envoi</h2>'
      +   '<div class="ml-types" role="radiogroup" aria-label="Quand">'
      +     '<label class="ml-source mini"><input type="radio" name="ml-quand" value="maintenant"' + (!brouillon.quand ? ' checked' : '') + '><span><b>Maintenant</b></span></label>'
      +     '<label class="ml-source mini"><input type="radio" name="ml-quand" value="plus_tard"' + (brouillon.quand ? ' checked' : '') + '><span><b>Programmer</b> <input type="datetime-local" id="ml-date" value="' + esc(brouillon.quand) + '" aria-label="Date et heure de l\'envoi"></span></label>'
      +   '</div>'
      +   '<div id="ml-confirmer"></div>'
      +   '<button type="button" class="ml-bouton ml-primaire" id="ml-envoyer">Envoyer…</button>'
      + '</section>';

    // Destinataires
    document.querySelectorAll('input[name="ml-source"]').forEach(function (r) { r.addEventListener('change', function () { brouillon.groupe = { source: r.value }; filtres(); compter(); }); });
    document.querySelectorAll('input[name="ml-type"]').forEach(function (r) { r.addEventListener('change', function () { brouillon.type = r.value; compter(); }); });
    filtres(); compter();
    // Modèles
    supabaseClient.from('mailing_modeles').select('*').order('nom').then(function (r) {
      var s = $('ml-modele'); if (!s) return;
      (r.data || []).forEach(function (m) { var o = document.createElement('option'); o.value = m.id; o.textContent = m.nom; o._m = m; s.appendChild(o); });
      s.addEventListener('change', function () {
        var o = s.options[s.selectedIndex]; if (!o || !o._m) return;
        if (($('ml-editeur').textContent || '').trim().length > 20 && !confirm('Remplacer le message en cours par le modèle « ' + o._m.nom + ' » ?')) { s.value = ''; return; }
        $('ml-sujet').value = o._m.sujet; $('ml-editeur').innerHTML = o._m.corps; s.value = '';
      });
    });
    // Éditeur
    var ed = $('ml-editeur');
    document.querySelectorAll('.ml-outils button').forEach(function (b) {
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () {
        ed.focus();
        var c = b.dataset.cmd;
        if (c === 'titre') document.execCommand('formatBlock', false, 'h2');
        else if (c === 'lien') { var u = prompt('Adresse du lien (https://…)'); if (u && /^https?:\/\//i.test(u.trim())) document.execCommand('createLink', false, u.trim()); }
        else if (c === 'prenom') document.execCommand('insertText', false, '{prénom}');
        else document.execCommand(c, false, null);
      });
    });
    ed.addEventListener('paste', function (e) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text')); });
    $('ml-image').addEventListener('change', async function (e) {
      var f = e.target.files[0]; if (!f) return;
      if (f.size > 5 * 1024 * 1024) { etat('Image trop lourde (5 Mo au plus).'); return; }
      etat('Envoi de l\'image…');
      var chemin = 'images/' + Date.now() + '-' + f.name.replace(/[^a-z0-9.]+/gi, '-').toLowerCase();
      var up = await supabaseClient.storage.from('mailing').upload(chemin, f, { contentType: f.type });
      if (up.error) { etat('Image non envoyée : ' + up.error.message); return; }
      var url = supabaseClient.storage.from('mailing').getPublicUrl(chemin).data.publicUrl;
      ed.focus(); document.execCommand('insertHTML', false, '<p><img src="' + esc(url) + '" alt=""></p>');
      etat('Image ajoutée.');
    });
    $('ml-pj').addEventListener('change', async function (e) {
      var f = e.target.files[0]; if (!f) return;
      if (f.type !== 'application/pdf') { etat('La pièce jointe doit être un PDF.'); return; }
      if (f.size > 8 * 1024 * 1024) { etat('PDF trop lourd (8 Mo au plus).'); return; }
      etat('Envoi du PDF…');
      var chemin = 'pieces/' + Date.now() + '-' + f.name.replace(/[^a-z0-9.]+/gi, '-').toLowerCase();
      var up = await supabaseClient.storage.from('mailing').upload(chemin, f, { contentType: 'application/pdf' });
      if (up.error) { etat('PDF non envoyé : ' + up.error.message); return; }
      brouillon.pj = { chemin: chemin, nom: f.name }; garderBrouillon(); nouveau();
    });
    var bRet = $('ml-pj-retirer'); if (bRet) bRet.addEventListener('click', function () { brouillon.pj = null; garderBrouillon(); nouveau(); });
    $('ml-apercu-btn').addEventListener('click', function () {
      var z = $('ml-apercu'); z.hidden = !z.hidden;
      if (!z.hidden) $('ml-apercu-cadre').srcdoc = apercuHtml();
    });
    $('ml-essai').addEventListener('click', async function () {
      if (!message()) return;
      var b = this; b.disabled = true; etat('Envoi de l\'essai…');
      try { var r = await appeler({ action: 'essai', sujet: $('ml-sujet').value.trim(), corps: ed.innerHTML, type: brouillon.type, piece_jointe: brouillon.pj }); etat('Essai envoyé à ' + r.a + '. Vérifiez votre boîte (et les indésirables).'); }
      catch (e) { etat('Essai non envoyé : ' + e.message); }
      b.disabled = false;
    });
    $('ml-sauver-modele').addEventListener('click', async function () {
      if (!message()) return;
      var nom = prompt('Nom du modèle (ex. Ouverture de la saison)', $('ml-sujet').value.trim().slice(0, 60));
      if (!nom || !nom.trim()) return;
      var r = await supabaseClient.from('mailing_modeles').insert({ nom: nom.trim().slice(0, 80), sujet: $('ml-sujet').value.trim(), corps: ed.innerHTML });
      etat(r.error ? 'Modèle non enregistré : ' + r.error.message : 'Modèle « ' + nom.trim() + ' » enregistré.');
    });
    // Envoi : récapitulatif à confirmer
    $('ml-date').addEventListener('focus', function () { document.querySelector('input[name="ml-quand"][value="plus_tard"]').checked = true; });
    $('ml-envoyer').addEventListener('click', confirmer);
  }

  function etat(t) { var e = $('ml-etat-msg'); if (e) e.textContent = t; }
  function message() {
    if (!$('ml-sujet').value.trim()) { etat('Écrivez l\'objet du message.'); $('ml-sujet').focus(); return false; }
    if (!($('ml-editeur').textContent || '').trim() && !$('ml-editeur').querySelector('img')) { etat('Écrivez le message.'); $('ml-editeur').focus(); return false; }
    return true;
  }
  function apercuHtml() {
    var prenom = (session.user.user_metadata && session.user.user_metadata.prenom) || 'Marie';
    var html = $('ml-editeur').innerHTML.replace(/\{\s*pr[ée]nom\s*\}/gi, esc(prenom));
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#f3f6fa;font-family:Arial,sans-serif;color:#1f2a3d}'
      + '.c{background:#fff;border-radius:12px;margin:14px;padding:20px;font-size:16px;line-height:1.55}img{max-width:100%;height:auto;border-radius:8px}h2{font-size:20px}a{color:#05559b}'
      + '.o{margin:14px 14px 0;font-weight:bold}.p{margin:10px 22px 20px;font-size:12.5px;color:#5b6576}</style></head><body>'
      + '<p class="o">Objet : ' + esc($('ml-sujet').value.replace(/\{\s*pr[ée]nom\s*\}/gi, prenom)) + '</p>'
      + '<div class="c"><p style="margin:0 0 14px;color:#05559b;font-weight:bold;font-size:14px">Handiplage · CCAS d\'Antibes</p>' + html + '</div>'
      + '<p class="p">' + (brouillon.type === 'information' ? 'Vous recevez cet e-mail car vous avez accepté de recevoir les informations du CCAS d\'Antibes. <u>Ne plus recevoir ces informations</u>.' : 'Message de service de la Handiplage (CCAS d\'Antibes).') + (brouillon.pj ? '<br>📎 ' + esc(brouillon.pj.nom) : '') + '</p></body></html>';
  }

  function filtres() {
    var z = $('ml-filtres'), g = brouillon.groupe;
    if (g.source === 'evenement') {
      var evts = (options.evenements || []).filter(function (e) { return !e.annule; });
      if (!evts.length) { z.innerHTML = '<p class="ml-note">Aucun événement pour l\'instant.</p>'; return; }
      if (!g.evenement_id) g.evenement_id = evts[0].id;
      var e = evts.find(function (x) { return x.id === g.evenement_id; }) || evts[0];
      var crs = (e.evenement_creneaux || []).slice().sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
      z.innerHTML = '<label>Événement <select id="ml-evt">' + evts.map(function (x) { return '<option value="' + x.id + '"' + (x.id === e.id ? ' selected' : '') + '>' + esc(x.titre) + ' · ' + new Date(x.debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) + '</option>'; }).join('') + '</select></label>'
        + (crs.length > 1 ? '<label>Créneau <select id="ml-cr"><option value="">Tous les créneaux</option>' + crs.map(function (c) { return '<option value="' + c.id + '"' + (g.creneau_id === c.id ? ' selected' : '') + '>' + new Date(c.debut).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '</option>'; }).join('') + '</select></label>' : '')
        + '<label class="ml-case"><input type="checkbox" id="ml-attente"' + (g.attente ? ' checked' : '') + '> Liste d\'attente comprise</label>';
      $('ml-evt').addEventListener('change', function () { g.evenement_id = this.value; g.creneau_id = null; filtres(); compter(); });
      if ($('ml-cr')) $('ml-cr').addEventListener('change', function () { g.creneau_id = this.value || null; compter(); });
      $('ml-attente').addEventListener('change', function () { g.attente = this.checked; compter(); });
    } else if (g.source === 'usagers') {
      g.filtre = g.filtre || {};
      var f = g.filtre, an = new Date().getFullYear();
      z.innerHTML = '<label>Venus pendant la saison <select id="ml-f-saison"><option value="">Peu importe</option>' + [an, an - 1, an - 2].map(function (s) { return '<option' + (f.saison == s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></label>'
        + '<label>Réservation le <input type="date" id="ml-f-date" value="' + esc(f.date || '') + '"></label>'
        + '<label>Ville <select id="ml-f-ville"><option value="">Toutes</option>' + (options.villes || []).map(function (v) { return '<option' + (f.ville === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select></label>'
        + '<label class="ml-case"><input type="checkbox" id="ml-f-valides"' + (f.valides ? ' checked' : '') + '> Inscription validée seulement</label>';
      $('ml-f-saison').addEventListener('change', function () { f.saison = this.value ? Number(this.value) : null; compter(); });
      $('ml-f-date').addEventListener('change', function () { f.date = this.value || null; compter(); });
      $('ml-f-ville').addEventListener('change', function () { f.ville = this.value || null; compter(); });
      $('ml-f-valides').addEventListener('change', function () { f.valides = this.checked; compter(); });
    } else if (g.source === 'equipe') {
      g.qui = g.qui || ['handiplagistes'];
      z.innerHTML = [['handiplagistes', 'Handiplagistes'], ['recrues', 'Recrues (dossier en cours)'], ['administratif', 'Équipe administrative']].map(function (q) {
        return '<label class="ml-case"><input type="checkbox" value="' + q[0] + '"' + (g.qui.indexOf(q[0]) >= 0 ? ' checked' : '') + '> ' + q[1] + '</label>';
      }).join('');
      z.querySelectorAll('input').forEach(function (c) { c.addEventListener('change', function () { g.qui = [].slice.call(z.querySelectorAll('input:checked')).map(function (x) { return x.value; }); compter(); }); });
    } else z.innerHTML = '';
  }
  function texteGroupe() {
    var g = brouillon.groupe, s = SOURCES.find(function (x) { return x[0] === g.source; });
    var t = s ? s[1] : '';
    if (g.source === 'evenement') { var e = (options.evenements || []).find(function (x) { return x.id === g.evenement_id; }); t += e ? ' · ' + e.titre : ''; if (g.creneau_id) t += ' (un créneau)'; if (g.attente) t += ' + liste d\'attente'; }
    if (g.source === 'usagers' && g.filtre) { var f = g.filtre; if (f.saison) t += ' · venus en ' + f.saison; if (f.date) t += ' · réservation le ' + new Date(f.date + 'T12:00:00').toLocaleDateString('fr-FR'); if (f.ville) t += ' · ' + f.ville; if (f.valides) t += ' · inscription validée'; }
    if (g.source === 'equipe') t += ' · ' + (g.qui || []).join(', ');
    return t;
  }
  var minuteur = null, dernierCompte = null;
  function compter() {
    var z = $('ml-compte'); if (!z) return;
    z.textContent = 'Calcul…';
    clearTimeout(minuteur);
    minuteur = setTimeout(async function () {
      try {
        var r = await appeler({ action: 'apercu', groupe: brouillon.groupe, type: brouillon.type });
        dernierCompte = r;
        var jours = r.jour.quota ? Math.ceil(Math.max(0, r.total - r.jour.restant) / r.jour.quota) : 0;
        z.innerHTML = '<b>' + r.total + ' destinataire' + (r.total > 1 ? 's' : '') + '</b>'
          + (r.exclus ? '<span>' + r.exclus + ' personne' + (r.exclus > 1 ? 's' : '') + ' retirée' + (r.exclus > 1 ? 's' : '') + ' (refus des informations du CCAS)</span>' : '')
          + (r.exemples.length ? '<small>Par exemple : ' + r.exemples.map(esc).join(', ') + (r.total > r.exemples.length ? '…' : '') + '</small>' : '')
          + '<small>Aujourd\'hui : ' + r.jour.envoyes + ' / ' + r.jour.quota + ' e-mails du mailing déjà envoyés.'
          + (r.total > r.jour.restant ? ' Cet envoi sera étalé : la suite partira automatiquement' + (jours > 1 ? ' sur ' + (jours + 1) + ' jours.' : ' demain.') : '') + '</small>';
      } catch (e) { z.textContent = 'Nombre de destinataires indisponible : ' + e.message; }
    }, 350);
  }
  function confirmer() {
    if (!message()) return;
    var plusTard = document.querySelector('input[name="ml-quand"]:checked').value === 'plus_tard';
    var quand = plusTard ? $('ml-date').value : '';
    if (plusTard && (!quand || new Date(quand) <= new Date())) { etat('Choisissez une date et une heure à venir pour l\'envoi programmé.'); $('ml-date').focus(); return; }
    var n = dernierCompte ? dernierCompte.total : '?';
    var z = $('ml-confirmer');
    z.innerHTML = '<div class="ml-recap" role="group" aria-label="Confirmer l\'envoi"><p><b>' + (plusTard ? 'Programmer' : 'Envoyer') + ' « ' + esc($('ml-sujet').value.trim()) + ' »</b></p>'
      + '<ul><li>À : ' + esc(texteGroupe()) + ' — <b>' + n + ' destinataire' + (n > 1 ? 's' : '') + '</b></li>'
      + '<li>' + (brouillon.type === 'information' ? 'Information du CCAS (avec lien de désinscription)' : 'Message de service') + '</li>'
      + (brouillon.pj ? '<li>Pièce jointe : ' + esc(brouillon.pj.nom) + '</li>' : '')
      + '<li>' + (plusTard ? 'Le ' + new Date(quand).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'Tout de suite') + '</li></ul>'
      + '<div class="ml-actions-msg"><button type="button" class="ml-bouton ml-primaire" id="ml-go">' + (plusTard ? 'Programmer l\'envoi' : 'Envoyer maintenant') + '</button><button type="button" class="ml-bouton" id="ml-pas">Modifier</button></div></div>';
    $('ml-envoyer').hidden = true; $('ml-go').focus();
    $('ml-pas').addEventListener('click', function () { z.innerHTML = ''; $('ml-envoyer').hidden = false; });
    $('ml-go').addEventListener('click', async function () {
      var b = this; b.disabled = true; b.textContent = 'Envoi…';
      try {
        var r = await appeler({ action: 'creer_envoi', sujet: $('ml-sujet').value.trim(), corps: $('ml-editeur').innerHTML, type: brouillon.type, groupe: brouillon.groupe,
          groupe_texte: texteGroupe(), piece_jointe: brouillon.pj, programme_le: plusTard ? new Date(quand).toISOString() : null });
        brouillon = { groupe: { source: 'usagers_accord' }, type: 'information', sujet: '', html: '', pj: null, quand: '' };
        onglet = 'historique'; majOnglets(); await historique();
        var msg = plusTard ? 'Envoi programmé pour ' + r.total + ' destinataire' + (r.total > 1 ? 's' : '') + '.'
          : r.partis >= r.total ? 'Envoyé à ' + r.total + ' destinataire' + (r.total > 1 ? 's' : '') + '.' : r.partis + ' e-mail' + (r.partis > 1 ? 's' : '') + ' déjà partis sur ' + r.total + ' ; la suite part automatiquement (toutes les 15 minutes, dans la limite du jour).';
        corps.insertAdjacentHTML('afterbegin', '<p class="ml-succes" role="status">' + esc(msg) + '</p>');
      } catch (e) { b.disabled = false; b.textContent = plusTard ? 'Programmer l\'envoi' : 'Envoyer maintenant'; etat('Envoi impossible : ' + e.message); }
    });
  }

  /* ───────── Historique ───────── */
  var STATUTS = { programme: ['bleu', 'Programmé'], en_cours: ['orange', 'En cours'], termine: ['vert', 'Terminé'], annule: ['gris', 'Annulé'] };
  async function historique() {
    corps.innerHTML = '<p class="ml-note">Chargement…</p>';
    var r = await supabaseClient.from('mailing_envois').select('*').order('created_at', { ascending: false }).limit(100);
    if (r.error) { corps.innerHTML = '<div class="ml-alerte">Historique indisponible : ' + esc(r.error.message) + '</div>'; return; }
    var l = r.data || [];
    if (!l.length) { corps.innerHTML = '<p class="ml-note">Aucun envoi pour l\'instant.</p>'; return; }
    corps.innerHTML = '<ul class="ml-histo">' + l.map(function (e) {
      var s = STATUTS[e.statut] || ['gris', e.statut], part = e.nb_total ? Math.round(e.nb_envoyes / e.nb_total * 100) : 0;
      return '<li class="ml-carte ml-envoi"><div class="ml-envoi-tete"><b>' + esc(e.sujet) + '</b><span class="ml-pastille ' + s[0] + '">' + s[1] + '</span></div>'
        + '<p class="ml-note">' + (e.type === 'information' ? 'Information du CCAS' : 'Message de service') + ' · ' + esc(e.groupe_texte) + ' · par ' + esc(e.cree_par) + '</p>'
        + '<p class="ml-note">' + (e.statut === 'programme' ? 'Programmé le ' : 'Lancé le ') + new Date(e.programme_le).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + (e.termine_le && e.statut === 'termine' ? ' · terminé le ' + new Date(e.termine_le).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '') + '</p>'
        + '<div class="ml-progres" aria-hidden="true"><span style="width:' + part + '%"></span></div>'
        + '<p>' + e.nb_envoyes + ' / ' + e.nb_total + ' envoyés' + (e.nb_echecs ? ' · <span class="ml-ko">' + e.nb_echecs + ' échec' + (e.nb_echecs > 1 ? 's' : '') + '</span>' : '') + (e.nb_exclus ? ' · ' + e.nb_exclus + ' retirés (refus des informations)' : '') + '</p>'
        + '<div class="ml-actions-msg">'
        + (e.statut === 'programme' || e.statut === 'en_cours' ? '<button type="button" class="ml-bouton" data-annuler="' + e.id + '">Annuler l\'envoi</button>' : '')
        + '<button type="button" class="ml-bouton" data-reprendre="' + e.id + '">Reprendre ce message</button>'
        + (e.nb_echecs ? '<button type="button" class="ml-bouton" data-echecs="' + e.id + '">Voir les échecs</button>' : '')
        + '</div><div class="ml-echecs" id="ml-echecs-' + e.id + '"></div></li>';
    }).join('') + '</ul>';
    corps.querySelectorAll('[data-annuler]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!confirm('Annuler cet envoi ? Les e-mails déjà partis restent partis.')) return;
        try { await appeler({ action: 'annuler', id: b.dataset.annuler }); historique(); } catch (e) { alert(e.message); }
      });
    });
    corps.querySelectorAll('[data-reprendre]').forEach(function (b) {
      b.addEventListener('click', function () {
        var e = l.find(function (x) { return x.id === b.dataset.reprendre; });
        brouillon = { groupe: e.groupe || { source: 'usagers_accord' }, type: e.type, sujet: e.sujet, html: e.corps, pj: e.piece_jointe, quand: '' };
        onglet = 'nouveau'; majOnglets(); nouveau();
      });
    });
    corps.querySelectorAll('[data-echecs]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var z = $('ml-echecs-' + b.dataset.echecs);
        var r2 = await supabaseClient.from('mailing_destinataires').select('email, prenom, nom, erreur').eq('envoi_id', b.dataset.echecs).eq('statut', 'echec').limit(200);
        z.innerHTML = '<ul>' + (r2.data || []).map(function (d) { return '<li>' + esc((d.prenom + ' ' + d.nom).trim() || d.email) + ' · ' + esc(d.email) + ' — <small>' + esc(d.erreur || '') + '</small></li>'; }).join('') + '</ul>';
      });
    });
  }

  /* ───────── Modèles ───────── */
  async function modeles() {
    corps.innerHTML = '<p class="ml-note">Chargement…</p>';
    var r = await supabaseClient.from('mailing_modeles').select('*').order('nom');
    if (r.error) { corps.innerHTML = '<div class="ml-alerte">Modèles indisponibles : ' + esc(r.error.message) + '</div>'; return; }
    var l = r.data || [];
    corps.innerHTML = '<p class="ml-note">Pour créer un modèle : écrivez un message dans « Nouveau message », puis « Enregistrer comme modèle ». Il servira d\'une année sur l\'autre.</p>'
      + (l.length ? '<ul class="ml-histo">' + l.map(function (m) {
        return '<li class="ml-carte ml-envoi"><div class="ml-envoi-tete"><b>' + esc(m.nom) + '</b></div><p class="ml-note">Objet : ' + esc(m.sujet) + '</p>'
          + '<div class="ml-actions-msg"><button type="button" class="ml-bouton" data-utiliser="' + m.id + '">Utiliser</button><button type="button" class="ml-bouton" data-renommer="' + m.id + '">Renommer</button><button type="button" class="ml-bouton ml-danger" data-suppr="' + m.id + '">Supprimer</button></div></li>';
      }).join('') + '</ul>' : '<p class="ml-note">Aucun modèle pour l\'instant.</p>');
    var trouve = function (id) { return l.find(function (x) { return x.id === id; }); };
    corps.querySelectorAll('[data-utiliser]').forEach(function (b) { b.addEventListener('click', function () { var m = trouve(b.dataset.utiliser); brouillon.sujet = m.sujet; brouillon.html = m.corps; onglet = 'nouveau'; majOnglets(); nouveau(); }); });
    corps.querySelectorAll('[data-renommer]').forEach(function (b) { b.addEventListener('click', async function () { var m = trouve(b.dataset.renommer); var n = prompt('Nouveau nom du modèle', m.nom); if (!n || !n.trim()) return; await supabaseClient.from('mailing_modeles').update({ nom: n.trim().slice(0, 80), updated_at: new Date().toISOString() }).eq('id', m.id); modeles(); }); });
    corps.querySelectorAll('[data-suppr]').forEach(function (b) { b.addEventListener('click', async function () { var m = trouve(b.dataset.suppr); if (!confirm('Supprimer le modèle « ' + m.nom + ' » ?')) return; await supabaseClient.from('mailing_modeles').delete().eq('id', m.id); modeles(); }); });
  }

  nouveau();
})();
