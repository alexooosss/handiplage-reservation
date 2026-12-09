'use strict';
// Espace groupe, côté équipe (droit « groupes ») : demandes de créneaux et de comptes à valider,
// compte de l'espace groupe sur la fiche, réglages des demandes. Utilisé par js/groupes.js.
// Les règles sont appliquées par la base (supabase/migration-espace-groupe.sql) ; les e-mails par la fonction « courriel ».

var _gpd = { demandes: [], comptes: [], reglages: null, absences: {}, charge: false };
var GPD_BESOINS = { tiralo: 'Tiralo', hippocampe: 'Hippocampe', audioplage: 'Audioplage', baignade: 'Accompagnement à la baignade (30 min max.)' };
var GPD_STATUTS = {
  en_attente: ['À valider', 'gp-st-up'], validee: ['Validée', 'gp-st-ok'], refusee: ['Refusée', 'gp-st-ko'],
  annulee_groupe: ['Annulée par le groupe', 'gp-st-na'], annulee_equipe: ['Annulée par l’équipe', 'gp-st-na'],
};

function gpdPeut() { return typeof hpDroit !== 'function' || hpDroit('groupes'); }
function _gpdEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function _gpdErr(e) { return String((e && (e.message || e.error)) || e || 'erreur inconnue').replace(/^.*?ERROR:\s*/, ''); }
function _gpdNomGroupe(id) {
  var g = (typeof getCachedGroupes === 'function' ? getCachedGroupes() : []).find(function (x) { return x.id === id; });
  return g ? g.nom : 'Groupe';
}
function _gpdDate(iso) { return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); }
function _gpdDepuis(ts) {
  var h = Math.floor((Date.now() - new Date(ts).getTime()) / 3600000);
  return h < 1 ? 'il y a moins d’une heure' : h < 24 ? 'il y a ' + h + ' h' : 'il y a ' + Math.floor(h / 24) + ' j';
}
function _gpdPers(n, a) {
  return n + (n > 1 ? ' personnes accompagnées' : ' personne accompagnée') + ', ' + a + ' accompagnant' + (a > 1 ? 's' : '');
}

// Appel de la fonction serveur « courriel » (comptes des groupes)
async function _gpdServeur(corps) {
  var r = await supabaseClient.functions.invoke('courriel', { body: corps });
  if (r.error) {
    var msg = r.error.message;
    try { var b = await r.error.context.json(); if (b && b.error) msg = b.error; } catch (e) { /* réponse sans corps */ }
    throw new Error(msg);
  }
  if (r.data && r.data.error) throw new Error(r.data.error);
  return r.data;
}

// ── Chargement ──
async function gpdCharger() {
  if (!gpdPeut()) return _gpd;
  var r = await Promise.all([
    supabaseClient.from('demandes_groupe').select('*').eq('statut', 'en_attente').order('date').order('created_at'),
    supabaseClient.from('demandes_compte_groupe').select('*').eq('statut', 'en_attente').order('created_at'),
    supabaseClient.from('reglages_groupes').select('*').eq('id', 1).maybeSingle(),
  ]);
  _gpd.demandes = r[0].error ? [] : r[0].data || [];
  _gpd.comptes = r[1].error ? [] : r[1].data || [];
  _gpd.reglages = r[2].error ? null : r[2].data;
  _gpd.charge = !r[0].error;
  // Absences de la saison des groupes qui ont une demande en attente (avertissement)
  var ids = Array.from(new Set(_gpd.demandes.map(function (d) { return d.groupe_id; })));
  await Promise.all(ids.map(async function (id) {
    try { var a = await supabaseClient.rpc('absences_groupe', { p_groupe: id }); _gpd.absences[id] = a.error ? 0 : a.data || 0; } catch (e) { _gpd.absences[id] = 0; }
  }));
  gpdMajBadge();
  return _gpd;
}
function gpdNbATraiter() { return _gpd.demandes.length + _gpd.comptes.length; }

function gpdMajBadge() {
  var b = document.getElementById('groupes-badge'), n = gpdNbATraiter();
  if (b) { b.textContent = n; b.style.display = n ? 'inline' : 'none'; }
  var s = document.getElementById('gp-dem-nb');
  // Le nombre est toujours affiché ; à 0 le bouton redevient neutre (l'ambre est réservé à ce qui est à traiter)
  if (s) s.textContent = n;
  var btn = document.getElementById('gp-dem-btn');
  if (btn) { btn.classList.toggle('vide', !n); btn.setAttribute('aria-label', 'Demandes à valider : ' + (n ? n + ' en attente' : 'aucune')); }
}

// Au démarrage de l'application : pastille de l'onglet, et mise à jour à chaque nouvelle demande
var _gpdSurChangement = null;
function gpdInit(surChangement) {
  if (!gpdPeut()) return;
  _gpdSurChangement = surChangement || null;
  gpdCharger().catch(function () {});
  try {
    supabaseClient.channel('demandes-groupes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'demandes_groupe' }, function () { gpdCharger().then(function () { if (_gpdSurChangement) _gpdSurChangement(); }).catch(function () {}); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'demandes_compte_groupe' }, function () { gpdCharger().then(function () { if (_gpdSurChangement) _gpdSurChangement(); }).catch(function () {}); })
      .subscribe();
  } catch (e) { /* temps réel facultatif */ }
}

// ── Page « Demandes à valider » ──
function _gpdCarteDemande(d) {
  var seuil = (_gpd.reglages && _gpd.reglages.alerte_absences) || 2;
  var abs = _gpd.absences[d.groupe_id] || 0;
  var vieille = Date.now() - new Date(d.created_at).getTime() > 24 * 3600000;
  var besoins = (d.besoins || []).map(function (b) { return GPD_BESOINS[b] || b; });
  return '<li class="gpd-item" data-id="' + _gpdEsc(d.id) + '">'
    + '<div class="gpd-tete"><button type="button" class="gpd-groupe" data-ouvrir="' + _gpdEsc(d.groupe_id) + '">' + _gpdEsc(_gpdNomGroupe(d.groupe_id)) + '</button>'
    + '<span class="gpd-quand' + (vieille ? ' gpd-vieille' : '') + '">Reçue ' + _gpdDepuis(d.created_at) + '</span></div>'
    + '<p class="gpd-creneau"><b>' + _gpdEsc(_gpdDate(d.date)) + '</b> · ' + _gpdEsc(typeof _gpSlotLabel === 'function' ? _gpSlotLabel(d.creneau_id) : d.creneau_id) + '</p>'
    + '<p>' + _gpdPers(d.nb_personnes, d.nb_accompagnants) + ' · <b>' + d.emplacements + ' emplacement' + (d.emplacements > 1 ? 's' : '') + '</b></p>'
    + (besoins.length ? '<p>Besoins : ' + _gpdEsc(besoins.join(', ')) + '</p>' : '')
    + (d.commentaire ? '<p class="gpd-com">« ' + _gpdEsc(d.commentaire) + ' »</p>' : '')
    + (abs >= seuil ? '<p class="gpd-alerte" role="note">⚠ Ce groupe n’est pas venu ' + abs + ' fois cette saison sans prévenir.</p>' : '')
    + '<div class="gpd-actions">'
    + '<button type="button" class="gp-btn-pri" data-valider>Valider</button>'
    + '<button type="button" class="gp-btn-sec" data-refuser>Refuser…</button>'
    + '</div><div class="gpd-msg" role="status"></div></li>';
}

function _gpdCarteCompte(c) {
  return '<li class="gpd-item" data-compte="' + _gpdEsc(c.id) + '">'
    + '<div class="gpd-tete"><b class="gpd-groupe-nom">' + _gpdEsc(c.structure) + '</b> <span class="gp-type-pill">' + _gpdEsc(c.type_structure) + '</span>'
    + '<span class="gpd-quand">Reçue ' + _gpdDepuis(c.created_at) + '</span></div>'
    + '<p>' + _gpdEsc(c.referent_nom) + (c.referent_fonction ? ', ' + _gpdEsc(c.referent_fonction) : '') + (c.commune ? ' · ' + _gpdEsc(c.commune) : '') + '</p>'
    + '<p><a href="mailto:' + _gpdEsc(c.referent_email) + '">' + _gpdEsc(c.referent_email) + '</a>'
    + (c.referent_tel ? ' · <a href="tel:' + _gpdEsc(String(c.referent_tel).replace(/\s/g, '')) + '">' + _gpdEsc(c.referent_tel) + '</a>' : '') + '</p>'
    + (c.message ? '<p class="gpd-com">« ' + _gpdEsc(c.message) + ' »</p>' : '')
    + '<div class="gpd-actions">'
    + '<button type="button" class="gp-btn-pri" data-creer>Créer le groupe et inviter</button>'
    + '<button type="button" class="gp-btn-sec" data-refuser-compte>Refuser…</button>'
    + '</div><div class="gpd-msg" role="status"></div></li>';
}

// Zone de motif (refus) : remplace les boutons de la carte
function _gpdDemanderMotif(li, titre, valider) {
  var act = li.querySelector('.gpd-actions');
  act.innerHTML = '<label class="gpd-motif">' + _gpdEsc(titre) + '<textarea rows="2" maxlength="1000" placeholder="Ex. : plage complète, compétition prévue ce jour-là…"></textarea></label>'
    + '<button type="button" class="gp-btn-pri" data-ok>Confirmer le refus</button><button type="button" class="gp-btn-sec" data-annuler>Annuler</button>';
  act.querySelector('textarea').focus();
  act.querySelector('[data-annuler]').addEventListener('click', function () { gpdRenderDemandes(li.closest('.gp-page').parentNode); });
  act.querySelector('[data-ok]').addEventListener('click', function (e) { e.target.disabled = true; valider(act.querySelector('textarea').value.trim(), e.target); });
}

async function gpdRenderDemandes(el, ouvrirGroupe) {
  el.innerHTML = '<div class="gp-page"><div class="gp-page-hd"><h2>Demandes des groupes</h2><p>Chargement…</p></div></div>';
  await gpdCharger().catch(function () {});
  var d = _gpd;
  if (!d.charge) {
    el.innerHTML = '<div class="gp-page"><div class="gp-page-hd"><h2>Demandes des groupes</h2></div><p class="gp-empty">L’espace groupe n’est pas encore activé : exécutez supabase/migration-espace-groupe.sql dans Supabase.</p></div>';
    return;
  }
  el.innerHTML = '<div class="gp-page">'
    + '<div class="gp-page-hd"><h2>Demandes des groupes</h2><p>Chaque demande bloque ses emplacements jusqu’à votre réponse. Le groupe est prévenu par e-mail.</p></div>'
    + '<section class="gp-card"><h2 class="gp-card-t">Créneaux à valider (' + d.demandes.length + ')</h2>'
    + (d.demandes.length ? '<ul class="gpd-liste">' + d.demandes.map(_gpdCarteDemande).join('') + '</ul>' : '<p class="gp-empty">Aucune demande de créneau en attente. ✓</p>')
    + '</section>'
    + '<section class="gp-card"><h2 class="gp-card-t">Demandes de compte (' + d.comptes.length + ')</h2>'
    + '<p class="gp-card-sub">Envoyées depuis le lien « Demander un compte groupe » de la page de connexion</p>'
    + (d.comptes.length ? '<ul class="gpd-liste">' + d.comptes.map(_gpdCarteCompte).join('') + '</ul>' : '<p class="gp-empty">Aucune demande de compte en attente.</p>')
    + '</section></div>';

  el.querySelectorAll('[data-ouvrir]').forEach(function (b) { b.addEventListener('click', function () { if (ouvrirGroupe) ouvrirGroupe(b.dataset.ouvrir); }); });

  el.querySelectorAll('li[data-id]').forEach(function (li) {
    var id = li.dataset.id, msg = li.querySelector('.gpd-msg');
    li.querySelector('[data-valider]').addEventListener('click', async function (e) {
      e.target.disabled = true;
      var r = await supabaseClient.rpc('traiter_demande_groupe', { p_id: id, p_valider: true, p_motif: '' });
      if (r.error) { e.target.disabled = false; msg.textContent = 'Erreur : ' + _gpdErr(r.error); return; }
      li.classList.add('gpd-fait'); li.querySelector('.gpd-actions').innerHTML = '<span class="gp-st gp-st-ok">Validée : réservation créée, groupe prévenu</span>';
      _gpd.demandes = _gpd.demandes.filter(function (x) { return x.id !== id; }); gpdMajBadge();
    });
    li.querySelector('[data-refuser]').addEventListener('click', function () {
      _gpdDemanderMotif(li, 'Motif du refus (envoyé au groupe)', async function (motif, btn) {
        var r = await supabaseClient.rpc('traiter_demande_groupe', { p_id: id, p_valider: false, p_motif: motif });
        if (r.error) { btn.disabled = false; msg.textContent = 'Erreur : ' + _gpdErr(r.error); return; }
        li.classList.add('gpd-fait'); li.querySelector('.gpd-actions').innerHTML = '<span class="gp-st gp-st-ko">Refusée : emplacements libérés, groupe prévenu</span>';
        _gpd.demandes = _gpd.demandes.filter(function (x) { return x.id !== id; }); gpdMajBadge();
      });
    });
  });

  el.querySelectorAll('li[data-compte]').forEach(function (li) {
    var id = li.dataset.compte, msg = li.querySelector('.gpd-msg');
    li.querySelector('[data-creer]').addEventListener('click', async function (e) {
      e.target.disabled = true; msg.textContent = 'Création du compte…';
      try {
        var res = await _gpdServeur({ action: 'groupe_compte_valider', id: id });
        if (typeof getGroupes === 'function') await getGroupes();
        li.classList.add('gpd-fait');
        li.querySelector('.gpd-actions').innerHTML = '<span class="gp-st gp-st-ok">Groupe créé, invitation envoyée</span>'
          + (res && res.groupeId ? ' <button type="button" class="gp-btn-sec" data-voir>Voir la fiche</button>' : '');
        var voir = li.querySelector('[data-voir]');
        if (voir) voir.addEventListener('click', function () { if (ouvrirGroupe) ouvrirGroupe(res.groupeId); });
        msg.textContent = '';
        _gpd.comptes = _gpd.comptes.filter(function (x) { return x.id !== id; }); gpdMajBadge();
      } catch (err) { e.target.disabled = false; msg.textContent = 'Erreur : ' + _gpdErr(err); }
    });
    li.querySelector('[data-refuser-compte]').addEventListener('click', function () {
      _gpdDemanderMotif(li, 'Motif du refus (envoyé par e-mail)', async function (motif, btn) {
        var r = await supabaseClient.rpc('refuser_compte_groupe', { p_id: id, p_motif: motif });
        if (r.error) { btn.disabled = false; msg.textContent = 'Erreur : ' + _gpdErr(r.error); return; }
        li.classList.add('gpd-fait'); li.querySelector('.gpd-actions').innerHTML = '<span class="gp-st gp-st-ko">Demande refusée</span>';
        _gpd.comptes = _gpd.comptes.filter(function (x) { return x.id !== id; }); gpdMajBadge();
      });
    });
  });
}

// ── Réglages des demandes ──
async function gpdRenderReglages(el) {
  await gpdCharger().catch(function () {});
  var r = _gpd.reglages;
  if (!r) { el.innerHTML = '<div class="gp-page"><p class="gp-empty">Réglages indisponibles : exécutez supabase/migration-espace-groupe.sql dans Supabase.</p></div>'; return; }
  var heures = ''; for (var h = 6; h <= 20; h++) heures += '<option value="' + h + '"' + (r.vendredi_heure === h ? ' selected' : '') + '>' + h + ' h</option>';
  el.innerHTML = '<div class="gp-page"><div class="gp-page-hd"><h2>Réglages des demandes des groupes</h2>'
    + '<p>Ces règles s’appliquent aux demandes faites par les groupes dans leur espace. L’équipe peut toujours réserver hors délai depuis le Planning.</p></div>'
    + '<form class="gp-card gp-form gpd-reglages" id="gpd-form">'
    + '<div class="gf-row"><div class="gf-group"><label for="gpd-delai">Délai minimum avant le créneau</label>'
    + '<span class="gpd-unite"><input type="number" id="gpd-delai" min="0" max="720" value="' + r.delai_heures + '"> heures</span></div>'
    + '<div class="gf-group"><label for="gpd-max">Créneaux au plus par jour et par groupe</label><input type="number" id="gpd-max" min="1" max="10" value="' + r.max_par_jour + '"></div></div>'
    + '<div class="gf-row"><div class="gf-group"><label class="gpd-case"><input type="checkbox" id="gpd-vendredi"' + (r.vendredi_heure != null ? ' checked' : '') + '> Samedi, dimanche et lundi : demande avant le vendredi</label>'
    + '<select id="gpd-vendredi-h" aria-label="Heure limite du vendredi"' + (r.vendredi_heure == null ? ' disabled' : '') + '>' + heures + '</select></div>'
    + '<div class="gf-group"><label for="gpd-abs">Avertir après combien d’absences sans prévenir (saison)</label><input type="number" id="gpd-abs" min="1" max="50" value="' + r.alerte_absences + '"></div></div>'
    + '<div class="gf-row"><div class="gf-group"><label for="gpd-tel">Téléphone de la Handiplage (dans les e-mails aux groupes)</label><input type="tel" id="gpd-tel" maxlength="30" value="' + _gpdEsc(r.telephone) + '"></div>'
    + '<div class="gf-group"><label for="gpd-adr">Adresse (rappel de la veille)</label><input type="text" id="gpd-adr" maxlength="200" value="' + _gpdEsc(r.adresse) + '"></div></div>'
    + '<div id="gpd-err" class="gf-error" role="alert"></div>'
    + '<div class="gf-actions"><span id="gpd-ok" role="status" class="gpd-ok"></span><button type="submit" class="gp-btn-pri">Enregistrer</button></div>'
    + '</form></div>';
  var caseV = document.getElementById('gpd-vendredi'), selV = document.getElementById('gpd-vendredi-h');
  caseV.addEventListener('change', function () { selV.disabled = !caseV.checked; });
  document.getElementById('gpd-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = document.getElementById('gpd-err'), ok = document.getElementById('gpd-ok');
    err.textContent = ''; ok.textContent = '';
    var maj = {
      delai_heures: parseInt(document.getElementById('gpd-delai').value, 10),
      max_par_jour: parseInt(document.getElementById('gpd-max').value, 10),
      vendredi_heure: caseV.checked ? parseInt(selV.value, 10) : null,
      alerte_absences: parseInt(document.getElementById('gpd-abs').value, 10),
      telephone: document.getElementById('gpd-tel').value.trim(),
      adresse: document.getElementById('gpd-adr').value.trim(),
      updated_at: new Date().toISOString(),
    };
    if (!(maj.delai_heures >= 0 && maj.delai_heures <= 720) || !(maj.max_par_jour >= 1 && maj.max_par_jour <= 10) || !(maj.alerte_absences >= 1)) {
      err.textContent = 'Vérifiez les nombres : délai de 0 à 720 heures, 1 à 10 créneaux par jour, au moins 1 absence.'; return;
    }
    var res = await supabaseClient.from('reglages_groupes').update(maj).eq('id', 1).select();
    if (res.error || !(res.data || []).length) { err.textContent = 'Enregistrement impossible' + (res.error ? ' : ' + _gpdErr(res.error) : ' : votre profil n’a pas le droit « Groupes ».'); return; }
    _gpd.reglages = res.data[0];
    ok.textContent = 'Réglages enregistrés.';
  });
}

// ── Fiche d'un groupe : son compte et ses demandes ──
function gpdCarteCompteGroupe(g) {
  if (!gpdPeut()) return '';
  var etat = g.userId ? (g.compteInviteAt ? 'Compte ouvert (invitation envoyée le ' + new Date(g.compteInviteAt).toLocaleDateString('fr-FR') + ')' : 'Compte ouvert') : 'Pas de compte';
  return '<section class="gp-card gpd-compte"><h2 class="gp-card-t">Espace groupe</h2>'
    + '<p class="gpd-etat">' + _gpdEsc(etat) + '</p>'
    + (g.referentEmail
      ? '<p class="gp-card-sub">Compte au nom de ' + _gpdEsc(g.referentNom || 'la ou le référent·e') + ' : ' + _gpdEsc(g.referentEmail) + '</p>'
        + '<div class="gpd-actions"><button type="button" class="gp-btn-pri" id="gpd-inviter">' + (g.userId ? 'Renvoyer l’invitation' : 'Inviter à l’espace groupe') + '</button>'
        + (g.userId ? '<button type="button" class="gp-btn-sec" id="gpd-retirer">Retirer l’accès</button>' : '') + '</div>'
      : '<p class="gp-empty">Renseignez l’e-mail du ou de la référent·e (bouton « Modifier ») pour l’inviter.</p>')
    + '<div class="gpd-msg" id="gpd-compte-msg" role="status"></div>'
    + '<h3 class="gp-grp">Demandes en ligne</h3><div id="gpd-demandes-groupe"><p class="gp-empty">Chargement…</p></div>'
    + '</section>';
}

async function gpdBrancherCompteGroupe(g, rafraichir) {
  _gpdBoutonsCompte(g, rafraichir);
  await _gpdListeDemandesGroupe(g);
}

function _gpdBoutonsCompte(g, rafraichir) {
  var msg = document.getElementById('gpd-compte-msg');
  var inv = document.getElementById('gpd-inviter'), ret = document.getElementById('gpd-retirer');
  if (inv) inv.addEventListener('click', async function () {
    inv.disabled = true; msg.textContent = 'Envoi de l’invitation…';
    try {
      var r = await _gpdServeur({ action: 'groupe_inviter', id: g.id });
      msg.textContent = r && r.envoi === 'mot_de_passe' ? 'Le compte existait déjà : un e-mail pour choisir un mot de passe a été envoyé.' : 'Invitation envoyée à ' + g.referentEmail + '.';
      if (typeof getGroupes === 'function') { await getGroupes(); if (rafraichir) setTimeout(rafraichir, 1500); }
    } catch (e) { msg.textContent = 'Erreur : ' + _gpdErr(e); }
    inv.disabled = false;
  });
  if (ret) ret.addEventListener('click', async function () {
    if (!confirm('Retirer l’accès à l’espace groupe de « ' + g.nom + ' » ? Le compte est supprimé ; les demandes déjà faites sont gardées. Vous pourrez réinviter quelqu’un ensuite.')) return;
    ret.disabled = true;
    try { await _gpdServeur({ action: 'groupe_retirer', id: g.id }); if (typeof getGroupes === 'function') await getGroupes(); if (rafraichir) rafraichir(); }
    catch (e) { ret.disabled = false; msg.textContent = 'Erreur : ' + _gpdErr(e); }
  });
}

async function _gpdListeDemandesGroupe(g) {
  // Demandes du groupe (à venir et récentes) ; l'équipe peut annuler une demande à venir
  var zone = document.getElementById('gpd-demandes-groupe');
  if (!zone) return;
  var auj = new Date(); auj.setDate(auj.getDate() - 30);
  var r = await supabaseClient.from('demandes_groupe').select('*').eq('groupe_id', g.id).gte('date', auj.toISOString().slice(0, 10)).order('date');
  if (!document.getElementById('gpd-demandes-groupe')) return;
  if (r.error) { zone.innerHTML = '<p class="gp-empty">—</p>'; return; }
  var liste = r.data || [];
  if (!liste.length) { zone.innerHTML = '<p class="gp-empty">Aucune demande en ligne récente.</p>'; return; }
  var aujIso = new Date().toISOString().slice(0, 10);
  zone.innerHTML = '<ul class="gp-venues">' + liste.map(function (d) {
    var st = GPD_STATUTS[d.statut] || [d.statut, 'gp-st-na'];
    var annulable = (d.statut === 'en_attente' || d.statut === 'validee') && d.date >= aujIso;
    return '<li class="gp-venue" data-dem="' + _gpdEsc(d.id) + '"><b class="gp-v-date">' + _gpdEsc(new Date(d.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })) + '</b>'
      + '<span class="gp-v-slot">' + _gpdEsc(typeof _gpSlotLabel === 'function' ? _gpSlotLabel(d.creneau_id) : d.creneau_id) + '</span>'
      + '<span class="gp-v-info">' + d.emplacements + ' empl. · ' + (d.nb_personnes + d.nb_accompagnants) + ' pers.</span>'
      + '<span class="gp-st ' + st[1] + '">' + _gpdEsc(st[0]) + '</span>'
      + (annulable ? '<button type="button" class="gpd-annuler-lien" data-annuler-dem>Annuler</button>' : '') + '</li>';
  }).join('') + '</ul>';
  zone.querySelectorAll('[data-annuler-dem]').forEach(function (b) {
    b.addEventListener('click', async function () {
      var motif = prompt('Motif de l’annulation (envoyé au groupe) :', '');
      if (motif === null) return;
      b.disabled = true;
      var res = await supabaseClient.rpc('annuler_demande_groupe', { p_id: b.closest('li').dataset.dem, p_motif: motif });
      if (res.error) { b.disabled = false; alert('Erreur : ' + _gpdErr(res.error)); return; }
      _gpdListeDemandesGroupe(g);
    });
  });
}

if (typeof module !== 'undefined') {
  module.exports = { gpdPeut, gpdCharger, gpdInit, gpdRenderDemandes, gpdRenderReglages, gpdCarteCompteGroupe, gpdBrancherCompteGroupe, gpdNbATraiter };
}
