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
  if (window.introEspace) introEspace('m'); else document.documentElement.classList.remove('intro-attente');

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
    ['usagers_accord', 'Usagers d\'accord', 'Tous les usagers qui ont accepté de recevoir les informations du CCAS.', '<svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true" focusable="false"><circle cx="14" cy="14" r="13.25" fill="none" stroke="#1565c0" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(4 4.2) scale(.7)"><circle cx="12" cy="8.2" r="4.7" fill="#312783"/><path d="M5.6 14.6h7.6c3 0 5.4 2.4 5.4 5.4v2.3c0 1.1-.9 2-2 2H4.2c-1.1 0-2-.9-2-2V20c0-3 2.4-5.4 5.4-5.4Z" fill="none" stroke="#1565c0" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21.6" cy="20.6" r="4.4" fill="#312783"/><path d="M19.6 20.7l1.4 1.4 2.7-2.8" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></g></svg>'],
    ['evenement', 'Inscrits à un événement', 'Les inscrits d\'un événement (Handiplongée, atelier…), liste d\'attente comprise si vous le souhaitez.', '<svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true" focusable="false"><circle cx="14" cy="14" r="13.25" fill="none" stroke="#1565c0" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.85 7.15c-.47 0-.85.38-.85.85v13.1c0 .47.38.85.85.85s.85-.38.85-.85v-5.12c1.45-.66 2.83-.42 4.3.06 1.66.54 3.42 1.1 5.4.06.29-.15.47-.45.47-.77v-6.4c0-.63-.68-1.04-1.24-.75-1.42.74-2.73.33-4.21-.15-1.58-.51-3.36-1.08-5.37-.12-.07-.4-.42-.71-.83-.71Z" fill="#312783"/></svg>'],
    ['usagers', 'Usagers choisis', 'Les usagers venus une saison, ayant réservé un jour donné ou habitant une ville.', '<svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true" focusable="false"><circle cx="14" cy="14" r="13.25" fill="none" stroke="#1565c0" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.6 8.4c0-.5.4-.9.9-.9h11c.5 0 .9.4.9.9 0 .2-.1.5-.3.6l-4.4 5v5.6c0 .3-.2.6-.4.7l-2.2 1.3c-.5.3-1.1-.1-1.1-.7V14L7.9 9c-.2-.2-.3-.4-.3-.6Z" fill="#312783"/></svg>'],
    ['equipe', 'L\'équipe', 'Handiplagistes, recrues, équipe administrative.', '<svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true" focusable="false"><circle cx="14" cy="14" r="13.25" fill="none" stroke="#1565c0" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(4 4.2) scale(.7)"><circle cx="6.4" cy="9.6" r="3.1" fill="none" stroke="#1565c0" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21.6" cy="9.6" r="3.1" fill="none" stroke="#1565c0" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.4 21.4v-1.6c0-2.2 1.6-4 3.7-4.2M25.6 21.4v-1.6c0-2.2-1.6-4-3.7-4.2" fill="none" stroke="#1565c0" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><circle cx="14" cy="8.4" r="4.4" fill="#312783"/><path d="M10.2 14.6h7.6c2.6 0 4.7 2.1 4.7 4.7v3.4c0 .9-.7 1.6-1.6 1.6H7.1c-.9 0-1.6-.7-1.6-1.6v-3.4c0-2.6 2.1-4.7 4.7-4.7Z" fill="none" stroke="#1565c0" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></g></svg>'],
    ['vivier', 'Anciens handiplagistes', 'Les anciens handiplagistes qui ont accepté d\'être recontactés.', '<svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true" focusable="false"><circle cx="14" cy="14" r="13.25" fill="none" stroke="#1565c0" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 6.6l2.1 4.6 5 .6c.5.1.7.7.3 1l-3.7 3.4 1 5c.1.5-.4.9-.9.7L14 19.4l-4.4 2.5c-.4.2-1-.2-.9-.7l1-5-3.7-3.4c-.4-.3-.2-1 .3-1l5-.6 2.1-4.6c.2-.5.9-.5 1.1 0Z" fill="#312783"/></svg>'],
  ];
  var TYPES = {
    information: 'Annonce, programme, nouvel atelier… Les usagers qui ont refusé ces informations sont retirés, et un lien « Ne plus recevoir ces informations » est ajouté.',
    service: 'Fermeture de la plage, changement d\'horaire d\'un événement… Il part à toutes les personnes concernées.',
  };
  async function nouveau() {
    if (!options) {
      corps.innerHTML = '<p class="ml-note">Chargement…</p>';
      try { options = await appeler({ action: 'options' }); }
      catch (e) { corps.innerHTML = '<div class="ml-alerte">Le mailing n\'est pas encore installé : ' + esc(e.message) + '. Il faut lancer la migration « demandes lot 5 » et déployer la fonction « mailing » dans Supabase.</div>'; return; }
    }
    var g = brouillon.groupe;
    var saisonCourante = new Date().getFullYear();
    var src = SOURCES.find(function (s) { return s[0] === g.source; }) || SOURCES[0];
    corps.innerHTML = '<div class="ml-grille"><div class="ml-gauche">'
      + '<section class="ml-carte" aria-labelledby="ml-t1"><h2 id="ml-t1"><span class="ml-num">1</span> À qui ?</h2>'
      +   '<div class="ml-sources" role="radiogroup" aria-label="Destinataires">' + SOURCES.map(function (s) {
            return '<label class="ml-source"><input type="radio" name="ml-source" value="' + s[0] + '"' + (g.source === s[0] ? ' checked' : '') + '><span><i class="ml-ico" aria-hidden="true">' + s[3] + '</i><b>' + s[1] + '</b></span></label>';
          }).join('') + '</div>'
      +   '<p class="ml-aide" id="ml-src-desc">' + esc(src[2]) + '</p>'
      +   '<div id="ml-filtres" class="ml-filtres"></div>'
      + '</section>'
      + '<section class="ml-carte" aria-labelledby="ml-t2"><div class="ml-carte-tete"><h2 id="ml-t2"><span class="ml-num">2</span> Le message</h2>'
      +   '<div class="ml-bascule" role="radiogroup" aria-label="Type de message">'
      +     '<label><input type="radio" name="ml-type" value="information"' + (brouillon.type === 'information' ? ' checked' : '') + '><span>Information du CCAS</span></label>'
      +     '<label><input type="radio" name="ml-type" value="service"' + (brouillon.type === 'service' ? ' checked' : '') + '><span>Message de service</span></label>'
      +   '</div></div>'
      +   '<p class="ml-aide" id="ml-type-desc">' + esc(TYPES[brouillon.type]) + '</p>'
      +   '<label class="ml-champ">Objet<input id="ml-sujet" maxlength="150" value="' + esc(brouillon.sujet) + '" placeholder="ex. Le programme de l\'été à la Handiplage"></label>'
      +   '<div class="ml-champ"><span id="ml-lbl-msg">Message</span>'
      +     '<div class="ml-outils" role="toolbar" aria-label="Mise en forme">'
      +       '<button type="button" data-cmd="bold" title="Gras"><b>G</b></button><button type="button" data-cmd="italic" title="Italique"><i>I</i></button><button type="button" data-cmd="titre" title="Titre">Titre</button>'
      +       '<button type="button" data-cmd="insertUnorderedList" title="Liste à puces">• Liste</button><button type="button" data-cmd="lien" title="Lien">Lien</button>'
      +       '<label class="ml-outil-fichier" title="Image (affiche, photo)">Image<input type="file" id="ml-image" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>'
      +       '<button type="button" data-cmd="prenom" title="Insère le prénom de chaque destinataire">{prénom}</button>'
      +       '<label class="ml-outil-modele">Modèle <select id="ml-modele"><option value="">—</option></select></label>'
      +     '</div>'
      +     '<div id="ml-editeur" class="ml-editeur" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="ml-lbl-msg">' + (brouillon.html || '<p>Bonjour {prénom},</p><p></p>') + '</div>'
      +     '<small class="ml-aide">{prénom} est remplacé par le prénom de chaque personne. L\'en-tête « Handiplage · CCAS d\'Antibes » et le pied de message sont ajoutés automatiquement.</small>'
      +   '</div>'
      +   '<div class="ml-actions-msg"><label class="ml-bouton">📎 Joindre un PDF<input type="file" id="ml-pj" accept="application/pdf" hidden></label><button type="button" class="ml-bouton" id="ml-essai">M\'envoyer un essai</button><button type="button" class="ml-bouton" id="ml-sauver-modele">Enregistrer comme modèle</button></div>'
      +   '<span id="ml-pj-nom">' + (brouillon.pj ? '📎 ' + esc(brouillon.pj.nom) + ' <button type="button" class="ml-lien" id="ml-pj-retirer">retirer</button>' : '') + '</span>'
      +   '<p class="ml-etat" id="ml-etat-msg" role="status"></p>'
      + '</section></div>'
      // Colonne de droite : nombre de destinataires, aperçu en direct, envoi
      + '<aside class="ml-cote" aria-label="Aperçu et envoi">'
      +   '<section class="ml-carte ml-compte" aria-live="polite"><small>Destinataires</small><div id="ml-compte"></div></section>'
      +   '<section class="ml-carte ml-apercu"><div class="ml-apercu-tete"><small>Aperçu</small><div class="ml-appareils" role="radiogroup" aria-label="Appareil de l\'aperçu">'
      +     [['tel', 'Téléphone', '📱'], ['tablette', 'Tablette', '💻'], ['ordi', 'Ordinateur', '🖥️']].map(function (a) { return '<label title="' + a[1] + '"><input type="radio" name="ml-appareil" value="' + a[0] + '"' + (appareil === a[0] ? ' checked' : '') + '><span>' + a[1] + '</span></label>'; }).join('')
      +   '</div></div><div class="ml-ecran" id="ml-ecran" data-appareil="' + appareil + '"><iframe title="Aperçu du message" id="ml-apercu-cadre" tabindex="-1"></iframe></div>'
      +   '<button type="button" class="ml-bouton ml-agrandir" id="ml-agrandir">⤢ Voir en grand</button></section>'
      +   '<section class="ml-carte ml-envoi-bloc" aria-labelledby="ml-t3"><h2 id="ml-t3" class="ml-vh">Envoi</h2>'
      +     '<div class="ml-bascule large" role="radiogroup" aria-label="Quand envoyer">'
      +       '<label><input type="radio" name="ml-quand" value="maintenant"' + (!brouillon.quand ? ' checked' : '') + '><span>Maintenant</span></label>'
      +       '<label><input type="radio" name="ml-quand" value="plus_tard"' + (brouillon.quand ? ' checked' : '') + '><span>Programmer</span></label>'
      +     '</div>'
      +     '<label class="ml-champ" id="ml-date-zone"' + (brouillon.quand ? '' : ' hidden') + '>Date et heure<input type="datetime-local" id="ml-date" value="' + esc(brouillon.quand) + '"></label>'
      +     '<div id="ml-confirmer"></div>'
      +     '<button type="button" class="ml-bouton ml-primaire ml-gros" id="ml-envoyer">Envoyer…</button>'
      +   '</section>'
      + '</aside></div>';

    // Destinataires
    document.querySelectorAll('input[name="ml-source"]').forEach(function (r) { r.addEventListener('change', function () {
      brouillon.groupe = { source: r.value }; $('ml-src-desc').textContent = SOURCES.find(function (s) { return s[0] === r.value; })[2]; filtres(); compter();
    }); });
    document.querySelectorAll('input[name="ml-type"]').forEach(function (r) { r.addEventListener('change', function () { brouillon.type = r.value; $('ml-type-desc').textContent = TYPES[r.value]; compter(); apercu(); }); });
    document.querySelectorAll('input[name="ml-quand"]').forEach(function (r) { r.addEventListener('change', function () {
      var tard = r.value === 'plus_tard'; $('ml-date-zone').hidden = !tard; if (!tard) brouillon.quand = ''; majBoutonEnvoi(); if (tard) $('ml-date').focus();
    }); });
    document.querySelectorAll('input[name="ml-appareil"]').forEach(function (r) { r.addEventListener('change', function () { appareil = r.value; ajusterEcran(); }); });
    window.addEventListener('resize', ajusterEcran);
    $('ml-agrandir').addEventListener('click', ouvrirGrand);
    filtres(); compter(); apercu(); ajusterEcran();
    // Modèles
    supabaseClient.from('mailing_modeles').select('*').order('nom').then(function (r) {
      var s = $('ml-modele'); if (!s) return;
      (r.data || []).forEach(function (m) { var o = document.createElement('option'); o.value = m.id; o.textContent = m.nom; o._m = m; s.appendChild(o); });
      s.addEventListener('change', function () {
        var o = s.options[s.selectedIndex]; if (!o || !o._m) return;
        if (($('ml-editeur').textContent || '').trim().length > 20 && !confirm('Remplacer le message en cours par le modèle « ' + o._m.nom + ' » ?')) { s.value = ''; return; }
        $('ml-sujet').value = o._m.sujet; $('ml-editeur').innerHTML = o._m.corps; s.value = ''; apercu();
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
    // Aperçu mis à jour pendant la saisie
    ed.addEventListener('input', apercu); $('ml-sujet').addEventListener('input', apercu);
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
      etat('Image ajoutée.'); apercu();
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
    $('ml-essai').addEventListener('click', async function () {
      if (!message()) return;
      var b = this; b.disabled = true; etat('Envoi de l\'essai…');
      try { var r = await appeler({ action: 'essai', sujet: $('ml-sujet').value.trim(), corps: ed.innerHTML, type: brouillon.type, piece_jointe: brouillon.pj }); etat('Essai envoyé à ' + r.a + '. Vérifiez votre boîte (et les indésirables).'); }
      catch (e) { etat('Essai non envoyé : ' + messageErreur(e)); }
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
    $('ml-date').addEventListener('change', function () { brouillon.quand = this.value; });
    $('ml-envoyer').addEventListener('click', confirmer);
  }

  // Aperçu à la largeur réelle de l'appareil (téléphone 375, tablette 768, ordinateur 1200), réduit pour tenir dans la colonne
  var appareil = 'tel', LARGEURS = { tel: 375, tablette: 768, ordi: 1200 }, HAUTEURS = { tel: 1.75, tablette: 1.3, ordi: 0.75 };
  function ajusterEcran() {
    var z = $('ml-ecran'), f = $('ml-apercu-cadre'); if (!z || !f) return;
    z.dataset.appareil = appareil;
    var w = LARGEURS[appareil], k = Math.min(1, z.clientWidth / w), bord = z.offsetHeight - z.clientHeight;
    f.style.width = w + 'px'; f.style.height = Math.round(w * HAUTEURS[appareil]) + 'px'; f.style.transform = 'scale(' + k + ')';
    z.style.height = Math.round(w * HAUTEURS[appareil] * k + bord) + 'px';
  }
  // Aperçu en grand (fenêtre par-dessus la page), même choix d'appareil
  // m : message déjà envoyé (historique) ; sans m, le message en cours d'écriture
  function ouvrirGrand(m) {
    if (m && m.type === undefined) m = null; // appelé par un clic : pas de message transmis
    var d = $('ml-grand');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'ml-grand'; d.className = 'ml-grand'; d.setAttribute('aria-labelledby', 'ml-grand-titre');
      d.innerHTML = '<div class="ml-grand-tete"><h2 id="ml-grand-titre">Aperçu du message</h2><div class="ml-appareils" role="radiogroup" aria-label="Appareil">'
        + [['tel', 'Téléphone'], ['tablette', 'Tablette'], ['ordi', 'Ordinateur']].map(function (a) { return '<label><input type="radio" name="ml-appareil-grand" value="' + a[0] + '"><span>' + a[1] + '</span></label>'; }).join('')
        + '</div><button type="button" class="ml-bouton" id="ml-grand-fermer">Fermer</button></div><div class="ml-grand-zone"><div class="ml-ecran" id="ml-grand-ecran"><iframe title="Aperçu du message en grand" id="ml-grand-cadre"></iframe></div></div>';
      document.body.appendChild(d);
      d.querySelectorAll('input').forEach(function (r) { r.addEventListener('change', function () { appareil = r.value; var x = document.querySelector('input[name="ml-appareil"][value="' + appareil + '"]'); if (x) x.checked = true; ajusterEcran(); ajusterGrand(); }); });
      $('ml-grand-fermer').addEventListener('click', function () { d.close(); });
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
      window.addEventListener('resize', function () { if (d.open) ajusterGrand(); });
    }
    d.querySelector('input[value="' + appareil + '"]').checked = true;
    $('ml-grand-titre').textContent = m ? 'Message envoyé : ' + m.sujet : 'Aperçu du message';
    $('ml-grand-cadre').srcdoc = apercuHtml(m);
    d.showModal(); ajusterGrand();
  }
  function ajusterGrand() {
    var z = $('ml-grand-ecran'), f = $('ml-grand-cadre'), zone = z.parentNode; if (!z) return;
    z.dataset.appareil = appareil;
    var w = LARGEURS[appareil], h = Math.round(w * HAUTEURS[appareil]);
    var bordure = appareil === 'tel' ? 16 : 10;
    var marge = 32, k = Math.min(1, (zone.clientWidth - marge - bordure) / w, (zone.clientHeight - marge - bordure) / h);
    f.style.width = w + 'px'; f.style.height = h + 'px'; f.style.transform = 'scale(' + k + ')';
    z.style.width = Math.round(w * k + bordure) + 'px'; z.style.height = Math.round(h * k + bordure) + 'px';
  }
  var minuteurApercu = null;
  function apercu() {
    clearTimeout(minuteurApercu);
    minuteurApercu = setTimeout(function () { var f = $('ml-apercu-cadre'); if (f) f.srcdoc = apercuHtml(); }, 200);
  }
  function majBoutonEnvoi() {
    var b = $('ml-envoyer'); if (!b) return;
    var tard = (document.querySelector('input[name="ml-quand"]:checked') || {}).value === 'plus_tard';
    var n = dernierCompte ? dernierCompte.total : null;
    b.textContent = (tard ? 'Programmer' : 'Envoyer') + (n != null ? ' à ' + n + ' personne' + (n > 1 ? 's' : '') : '') + '…';
  }
  function etat(t) { var e = $('ml-etat-msg'); if (e) e.textContent = t; }
  function message() {
    if (!$('ml-sujet').value.trim()) { etat('Écrivez l\'objet du message.'); $('ml-sujet').focus(); return false; }
    if (!($('ml-editeur').textContent || '').trim() && !$('ml-editeur').querySelector('img')) { etat('Écrivez le message.'); $('ml-editeur').focus(); return false; }
    return true;
  }
  function apercuHtml(m) {
    m = m || { sujet: $('ml-sujet').value, corps: $('ml-editeur').innerHTML, type: brouillon.type, pj: brouillon.pj };
    var prenom = (session.user.user_metadata && session.user.user_metadata.prenom) || 'Marie';
    var html = String(m.corps || '').replace(/\{\s*pr[ée]nom\s*\}/gi, esc(prenom));
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#f3f6fa;font-family:Arial,sans-serif;color:#1f2a3d}'
      + 'body{padding:0 14px}body>*{max-width:600px;box-sizing:border-box}.c{background:#fff;border-radius:12px;margin:14px auto;padding:20px;font-size:16px;line-height:1.55}img{max-width:100%;height:auto;border-radius:8px}h2{font-size:20px}a{color:#05559b}'
      + '.o{margin:14px auto 0;padding:0 4px;font-weight:bold}.p{margin:10px auto 20px;padding:0 8px;font-size:12.5px;color:#5b6576}</style></head><body>'
      + '<p class="o">Objet : ' + esc(String(m.sujet || '').replace(/\{\s*pr[ée]nom\s*\}/gi, prenom)) + '</p>'
      + '<div class="c"><p style="margin:0 0 14px;color:#05559b;font-weight:bold;font-size:14px">Handiplage · CCAS d\'Antibes</p>' + html + '</div>'
      + '<p class="p">' + (m.type === 'information' ? 'Vous recevez cet e-mail car vous avez accepté de recevoir les informations du CCAS d\'Antibes. <u>Ne plus recevoir ces informations</u>.' : 'Message de service de la Handiplage (CCAS d\'Antibes).') + (m.pj ? '<br>📎 ' + esc(m.pj.nom) : '') + '</p></body></html>';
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
        dernierCompte = r; majBoutonEnvoi();
        var jours = r.jour.quota ? Math.ceil(Math.max(0, r.total - r.jour.restant) / r.jour.quota) : 0;
        z.innerHTML = '<b class="ml-chiffre">' + r.total + '</b>'
          + (r.exclus ? '<span>' + r.exclus + ' personne' + (r.exclus > 1 ? 's' : '') + ' retirée' + (r.exclus > 1 ? 's' : '') + ' (refus des informations du CCAS)</span>' : '')
          + (r.exemples.length ? '<small>Par exemple : ' + r.exemples.map(esc).join(', ') + (r.total > r.exemples.length ? '…' : '') + '</small>' : '')
          + '<small>Aujourd\'hui : ' + r.jour.envoyes + ' / ' + r.jour.quota + ' e-mails du mailing déjà envoyés.'
          + (r.total > r.jour.restant ? ' Cet envoi sera étalé : la suite partira automatiquement' + (jours > 1 ? ' sur ' + (jours + 1) + ' jours.' : ' demain.') : '') + '</small>';
      } catch (e) { z.textContent = 'Nombre de destinataires indisponible : ' + messageErreur(e); }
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
      + '<ul><li>À : ' + esc(texteGroupe()) + ' — <b>' + (plusTard ? 'environ ' : '') + n + ' destinataire' + (n > 1 ? 's' : '') + '</b>'
      + (plusTard ? '<br><small>La liste sera établie au moment de l\'envoi : les personnes ajoutées d\'ici là seront comprises, celles qui auront refusé seront retirées.</small>' : '') + '</li>'
      + '<li>' + (brouillon.type === 'information' ? 'Information du CCAS (avec lien de désinscription)' : 'Message de service') + '</li>'
      + (brouillon.pj ? '<li>Pièce jointe : ' + esc(brouillon.pj.nom) + '</li>' : '')
      + '<li>' + (plusTard ? 'Le ' + new Date(quand).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'Tout de suite') + '</li></ul>'
      + '<div class="ml-actions-msg"><button type="button" class="ml-bouton ml-primaire" id="ml-go">' + (plusTard ? 'Programmer l\'envoi' : 'Envoyer maintenant') + '</button><button type="button" class="ml-bouton" id="ml-pas">Modifier</button></div></div>';
    $('ml-envoyer').hidden = true; $('ml-go').focus();
    $('ml-pas').addEventListener('click', function () { z.innerHTML = ''; $('ml-envoyer').hidden = false; $('ml-envoyer').focus(); });
    $('ml-go').addEventListener('click', async function () {
      var b = this; b.disabled = true; b.textContent = 'Envoi…';
      try {
        var r = await appeler({ action: 'creer_envoi', sujet: $('ml-sujet').value.trim(), corps: $('ml-editeur').innerHTML, type: brouillon.type, groupe: brouillon.groupe,
          groupe_texte: texteGroupe(), piece_jointe: brouillon.pj, programme_le: plusTard ? new Date(quand).toISOString() : null });
        brouillon = { groupe: { source: 'usagers_accord' }, type: 'information', sujet: '', html: '', pj: null, quand: '' };
        onglet = 'historique'; majOnglets(); await historique();
        var msg = plusTard ? 'Envoi programmé (environ ' + r.total + ' destinataire' + (r.total > 1 ? 's' : '') + ' aujourd\'hui ; la liste sera établie au moment de l\'envoi).'
          : r.partis >= r.total ? 'Envoyé à ' + r.total + ' destinataire' + (r.total > 1 ? 's' : '') + '.' : r.partis + ' e-mail' + (r.partis > 1 ? 's' : '') + ' déjà partis sur ' + r.total + ' ; la suite part automatiquement (toutes les 15 minutes, dans la limite du jour).';
        corps.insertAdjacentHTML('afterbegin', '<p class="ml-succes" role="status">' + esc(msg) + '</p>');
      } catch (e) { b.disabled = false; b.textContent = plusTard ? 'Programmer l\'envoi' : 'Envoyer maintenant'; etat('Envoi impossible : ' + messageErreur(e)); }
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
        + '<p class="ml-note">' + (e.type === 'information' ? 'Information du CCAS' : 'Message de service') + ' · ' + esc(String(e.groupe_texte || '').replace('Anciens du vivier', 'Anciens handiplagistes')) + ' · par ' + esc(e.cree_par) + '</p>'
        + '<p class="ml-note">' + (e.statut === 'programme' ? 'Programmé le ' : 'Lancé le ') + new Date(e.programme_le).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + (e.termine_le && e.statut === 'termine' ? ' · terminé le ' + new Date(e.termine_le).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '') + '</p>'
        + '<div class="ml-progres" aria-hidden="true"><span style="width:' + part + '%"></span></div>'
        + '<p>' + (e.statut === 'programme' ? 'Environ ' + e.nb_total + ' destinataires (liste établie au moment de l\'envoi)' : e.nb_envoyes + ' / ' + e.nb_total + ' envoyés') + (e.nb_echecs ? ' · <span class="ml-ko">' + e.nb_echecs + ' échec' + (e.nb_echecs > 1 ? 's' : '') + '</span>' : '') + (e.nb_exclus ? ' · ' + e.nb_exclus + ' retirés (refus des informations)' : '') + '</p>'
        + '<div class="ml-actions-msg">'
        + (e.statut === 'programme' || e.statut === 'en_cours' ? '<button type="button" class="ml-bouton" data-annuler="' + e.id + '">Annuler l\'envoi</button>' : '')
        + '<button type="button" class="ml-bouton" data-voir="' + e.id + '">Voir le message</button>'
        + '<button type="button" class="ml-bouton" data-reprendre="' + e.id + '">Reprendre ce message</button>'
        + (e.nb_echecs ? '<button type="button" class="ml-bouton" data-echecs="' + e.id + '">Voir les échecs</button>' : '')
        + '</div><div class="ml-echecs" id="ml-echecs-' + e.id + '"></div></li>';
    }).join('') + '</ul>';
    corps.querySelectorAll('[data-annuler]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!confirm('Annuler cet envoi ? Les e-mails déjà partis restent partis.')) return;
        try { await appeler({ action: 'annuler', id: b.dataset.annuler }); historique(); } catch (e) { alert(messageErreur(e)); }
      });
    });
    corps.querySelectorAll('[data-voir]').forEach(function (b) {
      b.addEventListener('click', function () {
        var e = l.find(function (x) { return x.id === b.dataset.voir; });
        ouvrirGrand({ sujet: e.sujet, corps: e.corps, type: e.type, pj: e.piece_jointe });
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
