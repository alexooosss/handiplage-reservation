// js/evenements-staff.js
// Onglet « Événements » de l'interface des agents (Réservations).
//   Événements : liste, inscrits (consultation et export pour toute l'équipe) ;
//                création, modification, publication, annulation, retrait d'un inscrit (responsables).
//   Règlement et liens (responsables) : dépôt du règlement de fonctionnement en PDF, liens utiles de l'espace usager.
'use strict';

var _evtOnglet = 'evenements', _evtOuvert = null, _evtPasses = false;

function _evtEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
// Droits du profil : « evenements » (créer, modifier, retirer un inscrit), « reglement_liens » (sous-onglet)
function _evtResp() { return typeof hpDroit !== 'function' || hpDroit('evenements'); }
function _evtInfos() { return typeof hpDroit !== 'function' || hpDroit('reglement_liens'); }
function _evtQuand(e) {
  var d = new Date(e.debut);
  var t = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
  if (e.fin) t += ' – ' + new Date(e.fin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
  return t;
}
// Date et heure locales (Paris) ↔ champs du formulaire
function _evtJour(iso) { return iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) : ''; }
function _evtHeure(iso) { return iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : ''; }
function _evtVersIso(jour, heure) { return jour && heure ? new Date(jour + 'T' + heure + ':00').toISOString() : null; }

async function renderEvenementsStaff(container) {
  var resp = _evtInfos();
  container.innerHTML = '<div class="evs-page">'
    + '<div class="evs-tete"><h2>Événements</h2>'
    +   (resp ? '<div class="evs-seg" role="tablist" aria-label="Rubriques">'
          + '<button type="button" role="tab" data-o="evenements" aria-selected="' + (_evtOnglet === 'evenements') + '">Événements</button>'
          + '<button type="button" role="tab" data-o="infos" aria-selected="' + (_evtOnglet === 'infos') + '">Règlement et liens utiles</button></div>' : '')
    + '</div><div id="evs-corps"></div></div>';
  container.querySelectorAll('.evs-seg button').forEach(function (b) {
    b.addEventListener('click', function () { _evtOnglet = b.dataset.o; renderEvenementsStaff(container); });
  });
  var corps = document.getElementById('evs-corps');
  if (resp && _evtOnglet === 'infos') return _evtRenderInfos(corps);
  return _evtRenderListe(corps);
}

/* ───────── Événements ───────── */
// Un événement a un ou plusieurs créneaux (date, heures, places) ; chaque créneau a sa liste d'attente.
// plusieurs_creneaux : false = un seul créneau par personne, true = plusieurs possibles.
function _evtPl(n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); }
function _evtCreneauTxt(c) {
  var d = new Date(c.debut);
  var t = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + _evtHeure(c.debut).replace(':', 'h');
  return t + (c.fin ? ' – ' + _evtHeure(c.fin).replace(':', 'h') : '');
}

async function _evtRenderListe(corps) {
  corps.innerHTML = '<p class="evs-note">Chargement…</p>';
  var r = await supabaseClient.from('evenements').select('*, evenement_creneaux(*)').order('debut', { ascending: !_evtPasses });
  if (r.error) { corps.innerHTML = '<p class="evs-note">Les événements apparaîtront une fois les migrations « demandes lot 2 » et « lot 2b » lancées dans Supabase.</p>'; return; }
  var ins = await supabaseClient.from('evenement_inscriptions').select('evenement_id, statut, accompagnants');
  var stats = {};
  (ins.data || []).forEach(function (x) {
    var s = stats[x.evenement_id] || (stats[x.evenement_id] = { pers: 0, insc: 0, att: 0 });
    if (x.statut === 'inscrit') { s.insc++; s.pers += 1 + x.accompagnants; } else if (x.statut === 'attente') s.att++;
  });
  var tous = (r.data || []).map(function (e) {
    var cr = (e.evenement_creneaux || []).slice().sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
    var fin = cr.reduce(function (m, c) { var f = c.fin || c.debut; return f > m ? f : m; }, e.fin || e.debut);
    return Object.assign({}, e, { creneaux: cr, finTout: fin });
  });
  var maintenant = new Date();
  var evts = tous.filter(function (e) { var fini = new Date(e.finTout) < maintenant; return _evtPasses ? fini : !fini; });
  var resp = _evtResp();
  corps.innerHTML = '<div class="evs-barre">'
    + '<div class="evs-filtre"><button type="button" data-p="0" aria-pressed="' + !_evtPasses + '">À venir</button><button type="button" data-p="1" aria-pressed="' + _evtPasses + '">Passés</button></div>'
    + (resp ? '<button type="button" class="evs-btn-pri" id="evs-nouveau">＋ Nouvel événement</button>' : '')
    + '</div>'
    + (evts.length ? '' : '<div class="evs-vide"><b>' + (_evtPasses ? 'Aucun événement passé' : 'Aucun événement à venir') + '</b>'
        + '<span class="evs-note">' + (_evtPasses ? 'Les événements terminés apparaîtront ici.' : resp ? 'Handiplongée, atelier, sortie : créez-le, puis publiez-le pour que les usagers puissent s\'inscrire depuis leur espace.' : 'Les responsables créent les événements ; ils apparaîtront ici avec leurs inscrits.') + '</span>'
        + (resp && !_evtPasses ? '<button type="button" class="evs-btn-pri" id="evs-nouveau-vide">＋ Créer un événement</button>' : '') + '</div>')
    + '<div class="evs-mise"' + (evts.length ? '' : ' hidden') + '>'
    +   '<div class="evs-liste">' + evts.map(function (e) {
          var s = stats[e.id] || { pers: 0, insc: 0, att: 0 };
          var etat = e.annule ? '<span class="evs-chip ko">Annulé</span>' : !e.publie ? '<span class="evs-chip gris">Brouillon</span>' : '<span class="evs-chip ok">Publié</span>';
          var total = e.creneaux.every(function (c) { return c.places != null; }) ? e.creneaux.reduce(function (t, c) { return t + c.places; }, 0) : null;
          var quand = e.creneaux.length > 1 ? _evtPl(e.creneaux.length, 'créneau').replace('créneaus', 'créneaux') + ' · dès le ' + _evtCreneauTxt(e.creneaux[0]) : e.creneaux.length ? _evtCreneauTxt(e.creneaux[0]) : _evtQuand(e);
          return '<button type="button" class="evs-ligne' + (_evtOuvert === e.id ? ' on' : '') + '" data-id="' + e.id + '">'
            + '<b>' + _evtEsc(e.titre) + '</b>' + etat
            + '<span class="evs-sous">' + _evtEsc(quand) + '</span>'
            + '<span class="evs-sous">' + s.pers + (total != null ? ' / ' + total : '') + ' place' + ((total != null ? total : s.pers) > 1 ? 's' : '') + ' · ' + _evtPl(s.insc, 'inscription') + (s.att ? ' · ' + s.att + ' en attente' : '') + '</span></button>';
        }).join('') + '</div>'
    +   '<div class="evs-detail" id="evs-detail"></div>'
    + '</div>';
  corps.querySelectorAll('.evs-filtre button').forEach(function (b) { b.addEventListener('click', function () { _evtPasses = b.dataset.p === '1'; _evtOuvert = null; _evtRenderListe(corps); }); });
  var nouvelle = function () { _evtOuvert = null; var mise = corps.querySelector('.evs-mise'), vide = corps.querySelector('.evs-vide'); if (mise) { mise.hidden = false; mise.classList.toggle('vide', !evts.length); } if (vide) vide.hidden = true; _evtRenderFiche(corps, null); };
  ['evs-nouveau', 'evs-nouveau-vide'].forEach(function (id) { var b = document.getElementById(id); if (b) b.addEventListener('click', nouvelle); });
  corps.querySelectorAll('.evs-ligne').forEach(function (b) {
    b.addEventListener('click', function () { _evtOuvert = b.dataset.id; corps.querySelectorAll('.evs-ligne').forEach(function (x) { x.classList.toggle('on', x === b); }); _evtRenderFiche(corps, tous.find(function (e) { return e.id === b.dataset.id; })); });
  });
  // Sur ordinateur, la fiche est à côté de la liste : on ouvre d'office le prochain événement (ou le plus récent des passés)
  if (!_evtOuvert && evts.length && window.matchMedia('(min-width: 901px)').matches) {
    _evtOuvert = evts[0].id;
    var l0 = corps.querySelector('.evs-ligne[data-id="' + _evtOuvert + '"]'); if (l0) l0.classList.add('on');
  }
  if (_evtOuvert) { var e0 = tous.find(function (e) { return e.id === _evtOuvert; }); if (e0) _evtRenderFiche(corps, e0); }
  else if (evts.length) document.getElementById('evs-detail').innerHTML = '<p class="evs-note">Choisissez un événement pour voir ses inscrits.</p>';
}

// Une ligne de créneau dans le formulaire (date, début, fin, places, retirer)
function _evtLigneCreneau(c, i) {
  return '<div class="evs-cr" data-cid="' + (c.id || '') + '">'
    + '<span class="evs-cr-num" aria-hidden="true">' + (i + 1) + '</span>'
    + '<label class="evs-l">Date<input type="date" class="cr-jour" required value="' + (c.copie ? '' : _evtJour(c.debut)) + '"' + (c.copie ? ' data-orig="' + _evtJour(c.debut) + '"' : '') + '></label>'
    + '<label class="evs-l">Début<input type="time" class="cr-debut" required value="' + _evtHeure(c.debut) + '"></label>'
    + '<label class="evs-l">Fin<input type="time" class="cr-fin" value="' + _evtHeure(c.fin) + '"></label>'
    + '<label class="evs-l">Places<input type="number" class="cr-places" min="1" max="999" value="' + (c.places == null ? '' : c.places) + '" placeholder="sans limite"></label>'
    + '<button type="button" class="evs-btn-ko evs-cr-suppr" aria-label="Retirer le créneau ' + (i + 1) + '">Retirer</button>'
    + '</div>';
}

// copie : l'événement e sert de modèle pour un nouvel événement (titre, textes, heures, places repris ; dates à choisir)
async function _evtRenderFiche(corps, e, copie) {
  var zone = document.getElementById('evs-detail');
  var resp = _evtResp();
  var nouveau = !e || !!copie;
  var modele = copie ? e : null;
  if (copie) {
    e = { titre: e.titre, description: e.description, lieu: e.lieu, accompagnants_max: e.accompagnants_max, date_limite: null,
          publie: false, annule: false, plusieurs_creneaux: e.plusieurs_creneaux,
          creneaux: (e.creneaux || []).map(function (c) { return { debut: c.debut, fin: c.fin, places: c.places, copie: true }; }) };
  }
  e = e || { titre: '', description: '', lieu: 'Handiplage, plage de la Salis', accompagnants_max: 2, date_limite: null, publie: false, annule: false, plusieurs_creneaux: false, creneaux: [{ debut: null, fin: null, places: 10 }] };
  if (!e.creneaux || !e.creneaux.length) e.creneaux = [{ debut: e.debut, fin: e.fin, places: e.places }];
  var formulaire = resp
    ? '<form class="evs-form" id="evs-form" novalidate>'
      + '<h3>' + (modele ? 'Dupliquer « ' + _evtEsc(modele.titre) + ' »' : nouveau ? 'Nouvel événement' : 'Modifier l\'événement') + '</h3>'
      + (modele ? '<div class="evs-dupl"><p>Tout est repris sauf les dates. Choisissez la nouvelle date : les autres créneaux suivent avec le même écart de jours. Vous pouvez ensuite tout modifier (titre, heures, places, description…).</p>'
          + '<label class="evs-l">Nouvelle date du premier créneau<input type="date" id="evs-dupl-date"></label>'
          + '<p class="evs-note">La copie est enregistrée en brouillon : cochez « Publié » quand elle est prête. Les inscrits ne sont pas copiés.</p></div>' : '')
      + '<label class="evs-l">Titre<input name="titre" required maxlength="120" value="' + _evtEsc(e.titre) + '" placeholder="ex. Handiplongée"></label>'
      + '<fieldset class="evs-crs"><legend>Créneaux</legend>'
      +   '<p class="evs-note">Chaque créneau a ses propres places et sa propre liste d\'attente. Une place = une personne (l\'usager et chacun de ses accompagnants). Places vides : sans limite.</p>'
      +   '<div id="evs-cr-liste">' + e.creneaux.map(_evtLigneCreneau).join('') + '</div>'
      +   '<button type="button" class="evs-btn" id="evs-cr-ajout">＋ Ajouter un créneau</button>'
      +   '<div class="evs-mode" id="evs-mode"' + (e.creneaux.length > 1 ? '' : ' hidden') + '><span class="evs-l">Inscription des usagers</span>'
      +     '<label class="evs-case"><input type="radio" name="mode" value="un"' + (e.plusieurs_creneaux ? '' : ' checked') + '> Un seul créneau par personne <span class="evs-note">(ex. baptême : chacun choisit son heure)</span></label>'
      +     '<label class="evs-case"><input type="radio" name="mode" value="plusieurs"' + (e.plusieurs_creneaux ? ' checked' : '') + '> Plusieurs créneaux possibles <span class="evs-note">(ex. atelier en plusieurs séances)</span></label></div>'
      + '</fieldset>'
      + '<label class="evs-l">Lieu<input name="lieu" maxlength="160" value="' + _evtEsc(e.lieu) + '"></label>'
      + '<label class="evs-l">Description<textarea name="description" rows="4" placeholder="Programme, ce qu\'il faut apporter, conditions…">' + _evtEsc(e.description) + '</textarea></label>'
      + '<div class="evs-l3"><label class="evs-l">Accompagnants max par usager<input type="number" name="acc" min="0" max="5" value="' + e.accompagnants_max + '"></label>'
      +   '<label class="evs-l">Inscriptions jusqu\'au<input type="date" name="limite" value="' + (e.date_limite || '') + '"></label></div>'
      + '<label class="evs-case"><input type="checkbox" name="publie"' + (e.publie ? ' checked' : '') + '> Publié : visible par les usagers dans leur case « Événements »</label>'
      + '<p class="evs-erreur" id="evs-erreur" role="alert"></p>'
      + '<div class="evs-acts"><button type="submit" class="evs-btn-pri">' + (modele ? 'Créer la copie' : nouveau ? 'Créer l\'événement' : 'Enregistrer') + '</button>'
      +   (modele ? '<button type="button" class="evs-btn" id="evs-dupl-annuler">Annuler</button>' : '')
      +   (!nouveau ? '<button type="button" class="evs-btn" id="evs-dupliquer">Dupliquer</button>' : '')
      +   (!nouveau && !e.annule ? '<button type="button" class="evs-btn-ko" id="evs-annuler">Annuler l\'événement</button>' : '')
      +   (!nouveau && e.annule ? '<button type="button" class="evs-btn" id="evs-retablir">Rétablir l\'événement</button>' : '')
      +   (!nouveau ? '<button type="button" class="evs-btn-ko evs-suppr" id="evs-supprimer">Supprimer</button>' : '')
      + '</div><div id="evs-suppr-conf"></div></form>'
    : '<div class="evs-resume"><h3>' + _evtEsc(e.titre) + '</h3><p>' + e.creneaux.map(function (c) { return _evtEsc(_evtCreneauTxt(c)); }).join('<br>') + (e.lieu ? '<br>' + _evtEsc(e.lieu) : '') + '</p>'
      + (e.description ? '<p>' + _evtEsc(e.description).replace(/\n/g, '<br>') + '</p>' : '') + '</div>';
  zone.innerHTML = formulaire + (nouveau ? '' : '<div id="evs-inscrits"><p class="evs-note">Chargement des inscrits…</p></div>');

  var form = document.getElementById('evs-form');
  if (form) {
    var listeCr = document.getElementById('evs-cr-liste'), mode = document.getElementById('evs-mode');
    var renumeroter = function () {
      var lignes = listeCr.querySelectorAll('.evs-cr');
      lignes.forEach(function (l, i) { l.querySelector('.evs-cr-num').textContent = i + 1; l.querySelector('.evs-cr-suppr').setAttribute('aria-label', 'Retirer le créneau ' + (i + 1)); l.querySelector('.evs-cr-suppr').disabled = lignes.length === 1; });
      mode.hidden = lignes.length < 2;
    };
    var brancherSuppr = function (l) {
      l.querySelector('.evs-cr-suppr').addEventListener('click', function () {
        if (l.dataset.cid && !confirm('Retirer ce créneau ? Les personnes inscrites à ce créneau seront retirées de l\'événement à l\'enregistrement.')) return;
        l.remove(); renumeroter();
      });
    };
    listeCr.querySelectorAll('.evs-cr').forEach(brancherSuppr);
    document.getElementById('evs-cr-ajout').addEventListener('click', function () {
      // Nouveau créneau : même jour et mêmes places que le dernier, une heure plus tard
      var der = listeCr.querySelector('.evs-cr:last-child');
      var tmp = document.createElement('div');
      tmp.innerHTML = _evtLigneCreneau({ places: der && der.querySelector('.cr-places').value ? Number(der.querySelector('.cr-places').value) : 10 }, 0);
      var l = tmp.firstChild;
      if (der) {
        l.querySelector('.cr-jour').value = der.querySelector('.cr-jour').value;
        var h = der.querySelector('.cr-fin').value || der.querySelector('.cr-debut').value;
        if (h) { l.querySelector('.cr-debut').value = h; }
      }
      listeCr.appendChild(l); brancherSuppr(l); renumeroter();
      l.querySelector('.cr-jour').focus();
    });
    renumeroter();

    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var f = form.elements, err = document.getElementById('evs-erreur');
      if (!f.titre.value.trim()) { err.textContent = 'Indiquez le titre de l\'événement.'; return; }
      var crs = [];
      var lignes = listeCr.querySelectorAll('.evs-cr');
      for (var i = 0; i < lignes.length; i++) {
        var l = lignes[i], jour = l.querySelector('.cr-jour').value, hd = l.querySelector('.cr-debut').value, hf = l.querySelector('.cr-fin').value, pl = l.querySelector('.cr-places').value;
        if (!jour || !hd) { err.textContent = 'Créneau ' + (i + 1) + ' : indiquez la date et l\'heure de début.'; return; }
        var d = _evtVersIso(jour, hd), fi = hf ? _evtVersIso(jour, hf) : null;
        if (fi && fi < d) { err.textContent = 'Créneau ' + (i + 1) + ' : l\'heure de fin est avant l\'heure de début.'; return; }
        crs.push({ id: l.dataset.cid || null, debut: d, fin: fi, places: pl ? Number(pl) : null });
      }
      crs.sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
      var plusieurs = crs.length > 1 && (form.querySelector('input[name=mode]:checked') || {}).value === 'plusieurs';
      // L'événement garde la date du premier créneau et la fin du dernier (tri et affichage)
      var ligne = { titre: f.titre.value.trim(), description: f.description.value.trim(), lieu: f.lieu.value.trim(),
        debut: crs[0].debut, fin: crs.reduce(function (m, c) { var x = c.fin || c.debut; return x > m ? x : m; }, crs[0].fin || crs[0].debut),
        places: null, plusieurs_creneaux: plusieurs, accompagnants_max: Number(f.acc.value || 0), date_limite: f.limite.value || null,
        publie: f.publie.checked, updated_at: new Date().toISOString() };
      var r = nouveau ? await supabaseClient.from('evenements').insert(ligne).select('id').single()
                      : await supabaseClient.from('evenements').update(ligne).eq('id', e.id).select('id').single();
      if (r.error) { err.textContent = 'Non enregistré : ' + r.error.message; return; }
      var id = r.data.id;
      // Créneaux : retirés, modifiés, ajoutés
      var gardes = crs.filter(function (c) { return c.id; }).map(function (c) { return c.id; });
      var retires = (e.creneaux || []).filter(function (c) { return c.id && gardes.indexOf(c.id) < 0; }).map(function (c) { return c.id; });
      var ops = [];
      if (retires.length) ops.push(supabaseClient.from('evenement_creneaux').delete().in('id', retires));
      crs.forEach(function (c) {
        var v = { debut: c.debut, fin: c.fin, places: c.places };
        ops.push(c.id ? supabaseClient.from('evenement_creneaux').update(v).eq('id', c.id) : supabaseClient.from('evenement_creneaux').insert(Object.assign({ evenement_id: id }, v)));
      });
      var res = await Promise.all(ops);
      var ko = res.find(function (x) { return x.error; });
      if (ko) { err.textContent = 'Événement enregistré, mais un créneau ne l\'a pas été : ' + ko.error.message; return; }
      _evtOuvert = id;
      _evtRenderListe(corps);
    });
  }
  var bAnn = document.getElementById('evs-annuler'), bRet = document.getElementById('evs-retablir');
  if (bAnn) bAnn.addEventListener('click', async function () {
    if (!confirm('Annuler « ' + e.titre + ' » ? Les usagers verront « Événement annulé » dans leur espace. Pensez à prévenir les inscrits.')) return;
    await supabaseClient.from('evenements').update({ annule: true, updated_at: new Date().toISOString() }).eq('id', e.id);
    _evtRenderListe(corps);
  });
  if (bRet) bRet.addEventListener('click', async function () {
    await supabaseClient.from('evenements').update({ annule: false, updated_at: new Date().toISOString() }).eq('id', e.id);
    _evtRenderListe(corps);
  });
  // Dupliquer : formulaire d'un nouvel événement pré-rempli
  var bDup = document.getElementById('evs-dupliquer');
  if (bDup) bDup.addEventListener('click', function () {
    _evtRenderFiche(corps, e, true);
    var d = document.getElementById('evs-dupl-date');
    if (d) { d.scrollIntoView({ block: 'center' }); d.focus(); }
  });
  var bDupAnn = document.getElementById('evs-dupl-annuler');
  if (bDupAnn) bDupAnn.addEventListener('click', function () { _evtRenderFiche(corps, modele); });
  // Nouvelle date : tous les créneaux sont décalés d'autant (les écarts entre jours sont gardés)
  var dDup = document.getElementById('evs-dupl-date');
  if (dDup) dDup.addEventListener('change', function () {
    if (!dDup.value) return;
    var jours = Array.prototype.slice.call(document.querySelectorAll('#evs-cr-liste .cr-jour'));
    var origines = jours.map(function (x) { return x.dataset.orig; }).filter(Boolean).sort();
    if (!origines.length) { jours.forEach(function (x) { if (!x.value) x.value = dDup.value; }); return; }
    var ecart = Math.round((new Date(dDup.value + 'T12:00:00') - new Date(origines[0] + 'T12:00:00')) / 864e5);
    jours.forEach(function (x) {
      if (!x.dataset.orig) { if (!x.value) x.value = dDup.value; return; }
      var n = new Date(x.dataset.orig + 'T12:00:00'); n.setDate(n.getDate() + ecart);
      x.value = n.toLocaleDateString('sv-SE');
    });
  });

  // Supprimer (erreur de saisie, essai) : l'événement, ses créneaux et ses inscriptions disparaissent définitivement
  var bSup = document.getElementById('evs-supprimer');
  if (bSup) bSup.addEventListener('click', async function () {
    var zoneConf = document.getElementById('evs-suppr-conf');
    var r0 = await supabaseClient.from('evenement_inscriptions').select('id', { count: 'exact', head: true }).eq('evenement_id', e.id).in('statut', ['inscrit', 'attente']);
    var n = r0.count || 0;
    bSup.hidden = true;
    zoneConf.innerHTML = '<div class="evs-suppr-box" role="group" aria-label="Confirmer la suppression">'
      + '<p><b>Supprimer définitivement « ' + _evtEsc(e.titre) + ' » ?</b> L’événement disparaît du Planning et de l’espace des usagers. Cette action ne peut pas être annulée.</p>'
      + (n ? '<p class="evs-suppr-alerte">' + _evtPl(n, 'personne') + (n > 1 ? ' inscrites ou en liste d’attente : elles ne seront pas prévenues.' : ' inscrite ou en liste d’attente : elle ne sera pas prévenue.')
          + ' Pour un vrai événement qui n’aura pas lieu, préférez « Annuler l’événement ».</p>' : '')
      + '<div class="evs-acts"><button type="button" class="evs-btn-ko" id="evs-suppr-oui">Oui, supprimer</button>'
      + '<button type="button" class="evs-btn" id="evs-suppr-non">Non, garder</button></div>'
      + '<p class="evs-erreur" id="evs-suppr-err" role="alert"></p></div>';
    document.getElementById('evs-suppr-non').focus();
    document.getElementById('evs-suppr-non').addEventListener('click', function () { zoneConf.innerHTML = ''; bSup.hidden = false; bSup.focus(); });
    document.getElementById('evs-suppr-oui').addEventListener('click', async function () {
      var b = this; b.disabled = true; b.textContent = 'Suppression…';
      var r = await supabaseClient.from('evenements').delete().eq('id', e.id).select('id');
      if (r.error || !(r.data || []).length) {
        b.disabled = false; b.textContent = 'Oui, supprimer';
        document.getElementById('evs-suppr-err').textContent = 'Suppression impossible : ' + (r.error ? r.error.message : 'il faut le droit « Événements ».');
        return;
      }
      _evtOuvert = null;
      _evtRenderListe(corps);
    });
  });
  if (!nouveau) _evtRenderInscrits(corps, e);
}

// Inscrits : un bloc par créneau (inscrits, puis liste d'attente) ; export avec la colonne « Créneau »
async function _evtRenderInscrits(corps, e) {
  var zone = document.getElementById('evs-inscrits');
  var r = await supabaseClient.from('evenement_inscriptions').select('id, statut, accompagnants, created_at, creneau_id, inscriptions(nom, prenom, mail, telephone)')
    .eq('evenement_id', e.id).order('created_at');
  if (r.error) { zone.innerHTML = '<p class="evs-note">Inscrits indisponibles : ' + _evtEsc(r.error.message) + '</p>'; return; }
  var rows = r.data || [], resp = _evtResp();
  var crs = e.creneaux || [];
  var tableau = function (liste, rang) {
    return '<table class="evs-table"><thead><tr>' + (rang ? '<th>Rang</th>' : '') + '<th>Nom</th><th>Accomp.</th><th>Téléphone</th><th>E-mail</th><th>Le</th>' + (resp ? '<th></th>' : '') + '</tr></thead><tbody>'
      + liste.map(function (x, i) {
        var u = x.inscriptions || {};
        return '<tr>' + (rang ? '<td>' + (i + 1) + '</td>' : '') + '<td><b>' + _evtEsc((u.nom || '').toUpperCase()) + '</b> ' + _evtEsc(u.prenom || '') + '</td><td>' + x.accompagnants + '</td>'
          + '<td>' + _evtEsc(u.telephone || '') + '</td><td>' + _evtEsc(u.mail || '') + '</td><td>' + new Date(x.created_at).toLocaleDateString('fr-FR') + '</td>'
          + (resp ? '<td><button type="button" class="evs-retirer" data-id="' + x.id + '" aria-label="Retirer ' + _evtEsc(u.prenom || '') + ' ' + _evtEsc(u.nom || '') + '">Retirer</button></td>' : '') + '</tr>';
      }).join('') + '</tbody></table>';
  };
  var parCreneau = crs.map(function (c) {
    var lr = rows.filter(function (x) { return x.creneau_id === c.id; });
    var ins = lr.filter(function (x) { return x.statut === 'inscrit'; }), att = lr.filter(function (x) { return x.statut === 'attente'; });
    return { c: c, ins: ins, att: att, pers: ins.reduce(function (s, x) { return s + 1 + x.accompagnants; }, 0) };
  });
  zone.innerHTML = '<div class="evs-insc-tete"><h3>Inscrits</h3>'
    + (rows.some(function (x) { return x.statut !== 'annule'; }) ? '<button type="button" class="evs-btn" id="evs-export">⬇ Exporter la liste (Excel)</button>' : '') + '</div>'
    + parCreneau.map(function (p) {
        return '<section class="evs-cr-bloc"><h4>' + (crs.length > 1 ? 'Créneau ' + (crs.indexOf(p.c) + 1) + ' · ' : '') + _evtEsc(_evtCreneauTxt(p.c))
          + ' <span class="evs-chip ' + (p.c.places != null && p.pers >= p.c.places ? 'ko' : 'ok') + '">' + p.pers + (p.c.places != null ? ' / ' + p.c.places : '') + ' place' + ((p.c.places || p.pers) > 1 ? 's' : '') + '</span></h4>'
          + (p.ins.length ? tableau(p.ins, false) : '<p class="evs-note">Personne d\'inscrit pour le moment.</p>')
          + (p.att.length ? '<p class="evs-l">Liste d\'attente · ' + p.att.length + '</p>' + tableau(p.att, true) : '') + '</section>';
      }).join('');
  zone.querySelectorAll('.evs-retirer').forEach(function (b) {
    b.addEventListener('click', async function () {
      if (!confirm('Retirer cette personne ? Si elle était inscrite, la place passe à la liste d\'attente du créneau.')) return;
      b.disabled = true;
      var u = await supabaseClient.from('evenement_inscriptions').update({ statut: 'annule', updated_at: new Date().toISOString() }).eq('id', b.dataset.id);
      if (u.error) { b.disabled = false; alert('Non retiré : ' + u.error.message); return; }
      _evtRenderListe(corps);
    });
  });
  var bExp = document.getElementById('evs-export');
  if (bExp) bExp.addEventListener('click', function () {
    var cel = function (v) { var t = String(v == null ? '' : v); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    var lignes = ['Créneau;Statut;Rang;Nom;Prénom;Accompagnants;Téléphone;E-mail;Inscrit le'];
    parCreneau.forEach(function (p) {
      p.ins.concat(p.att).forEach(function (x) {
        var u = x.inscriptions || {};
        lignes.push([_evtCreneauTxt(p.c), x.statut === 'inscrit' ? 'Inscrit' : 'Liste d\'attente', x.statut === 'attente' ? p.att.indexOf(x) + 1 : '', u.nom, u.prenom, x.accompagnants, u.telephone, u.mail, new Date(x.created_at).toLocaleDateString('fr-FR')].map(cel).join(';'));
      });
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'inscrits-' + e.titre.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + _evtJour(e.debut) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  });
}

/* ───────── Règlement et liens utiles (responsables) ───────── */
async function _evtRenderInfos(corps) {
  corps.innerHTML = '<p class="evs-note">Chargement…</p>';
  var res = await Promise.all([DocumentsPublics.infoReglement(), supabaseClient.from('liens_utiles').select('*').order('ordre').order('created_at')]);
  var regl = res[0], liensR = res[1];
  if (liensR.error) { corps.innerHTML = '<p class="evs-note">Ces réglages apparaîtront une fois la migration « demandes lot 2 » lancée dans Supabase.</p>'; return; }
  var liens = liensR.data || [];
  corps.innerHTML = '<section class="evs-carte"><h3>Règlement de fonctionnement</h3>'
    + (regl ? '<p>En ligne : <a href="' + _evtEsc(regl.url) + '" target="_blank" rel="noopener">' + _evtEsc(regl.nom_fichier || 'règlement.pdf') + '</a> · déposé le ' + new Date(regl.mis_a_jour).toLocaleDateString('fr-FR') + '</p>'
            : '<p class="evs-note">Aucun règlement déposé : la case « J\'ai lu et j\'accepte le règlement » des formulaires n\'a pas encore de lien.</p>')
    + '<p class="evs-note">Le PDF est proposé aux usagers dans la case Infos de leur espace et sur la case du règlement des deux formulaires d\'inscription. Chaque année, déposez la nouvelle version : elle remplace l\'ancienne.</p>'
    + '<label class="evs-btn evs-depot">⬆ ' + (regl ? 'Remplacer le règlement' : 'Déposer le règlement') + ' (PDF)<input type="file" accept="application/pdf" id="evs-regl" hidden></label>'
    + '<p class="evs-erreur" id="evs-regl-etat" role="status"></p></section>'
    + '<section class="evs-carte"><h3>Liens utiles</h3><p class="evs-note">Affichés dans la case Infos de l\'espace usager, dans cet ordre.</p>'
    + liens.map(function (l, i) {
      return '<div class="evs-lien" data-id="' + l.id + '">'
        + '<div class="evs-l3"><label class="evs-l">Nom<input class="li-titre" maxlength="80" value="' + _evtEsc(l.titre) + '"></label>'
        + '<label class="evs-l">Adresse<input class="li-url" type="url" value="' + _evtEsc(l.url) + '"></label>'
        + '<label class="evs-l">Description<input class="li-desc" maxlength="200" value="' + _evtEsc(l.description) + '"></label></div>'
        + '<div class="evs-acts"><button type="button" class="evs-btn li-haut"' + (i === 0 ? ' disabled' : '') + ' aria-label="Monter ' + _evtEsc(l.titre) + '">↑</button>'
        + '<button type="button" class="evs-btn li-bas"' + (i === liens.length - 1 ? ' disabled' : '') + ' aria-label="Descendre ' + _evtEsc(l.titre) + '">↓</button>'
        + '<span class="evs-esp"></span><button type="button" class="evs-btn-ko li-suppr">Supprimer</button><button type="button" class="evs-btn-pri li-enreg">Enregistrer</button></div></div>';
    }).join('')
    + '<div class="evs-lien evs-lien-nouveau"><div class="evs-l3"><label class="evs-l">Nom<input class="li-titre" maxlength="80" placeholder="ex. Météo des plages"></label>'
    + '<label class="evs-l">Adresse<input class="li-url" type="url" placeholder="https://…"></label>'
    + '<label class="evs-l">Description<input class="li-desc" maxlength="200" placeholder="facultatif"></label></div>'
    + '<div class="evs-acts"><span class="evs-esp"></span><button type="button" class="evs-btn-pri li-ajouter">＋ Ajouter ce lien</button></div></div>'
    + '<p class="evs-erreur" id="evs-liens-etat" role="status"></p></section>';

  var etatR = document.getElementById('evs-regl-etat');
  document.getElementById('evs-regl').addEventListener('change', async function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    if (f.type !== 'application/pdf') { etatR.textContent = 'Le règlement doit être un fichier PDF.'; return; }
    if (f.size > 10 * 1024 * 1024) { etatR.textContent = 'Fichier trop lourd (10 Mo au plus).'; return; }
    etatR.textContent = 'Envoi…';
    var chemin = 'reglement-' + Date.now() + '.pdf';
    var up = await supabaseClient.storage.from('documents').upload(chemin, f, { contentType: 'application/pdf', upsert: false });
    if (up.error) { etatR.textContent = 'Envoi impossible : ' + up.error.message; return; }
    var r = await supabaseClient.from('documents_publics').upsert({ cle: 'reglement', chemin: chemin, nom_fichier: f.name, mis_a_jour: new Date().toISOString() });
    if (r.error) { etatR.textContent = 'Fichier envoyé mais non enregistré : ' + r.error.message; return; }
    if (regl && regl.chemin && regl.chemin !== chemin) supabaseClient.storage.from('documents').remove([regl.chemin]);
    _evtRenderInfos(corps);
  });

  var etatL = document.getElementById('evs-liens-etat');
  var lire = function (bloc) { return { titre: bloc.querySelector('.li-titre').value.trim(), url: bloc.querySelector('.li-url').value.trim(), description: bloc.querySelector('.li-desc').value.trim() }; };
  var verifier = function (v) {
    if (!v.titre) return 'Indiquez le nom du lien.';
    if (!/^https?:\/\/\S+$/i.test(v.url)) return 'L\'adresse doit commencer par https:// (ou http://).';
    return '';
  };
  corps.querySelectorAll('.evs-lien[data-id]').forEach(function (bloc) {
    var id = bloc.dataset.id, i = liens.findIndex(function (l) { return l.id === id; });
    bloc.querySelector('.li-enreg').addEventListener('click', async function () {
      var v = lire(bloc), m = verifier(v); if (m) { etatL.textContent = m; return; }
      var r = await supabaseClient.from('liens_utiles').update(v).eq('id', id);
      etatL.textContent = r.error ? 'Non enregistré : ' + r.error.message : '« ' + v.titre + ' » enregistré.';
    });
    bloc.querySelector('.li-suppr').addEventListener('click', async function () {
      if (!confirm('Supprimer le lien « ' + liens[i].titre + ' » ?')) return;
      var r = await supabaseClient.from('liens_utiles').delete().eq('id', id);
      if (r.error) { etatL.textContent = 'Non supprimé : ' + r.error.message; return; }
      _evtRenderInfos(corps);
    });
    var deplacer = async function (sens) {
      var ordre = liens.map(function (l) { return l.id; }), j = i + sens;
      if (j < 0 || j >= ordre.length) return;
      ordre.splice(j, 0, ordre.splice(i, 1)[0]);
      await Promise.all(ordre.map(function (lid, k) { return supabaseClient.from('liens_utiles').update({ ordre: k + 1 }).eq('id', lid); }));
      _evtRenderInfos(corps);
    };
    bloc.querySelector('.li-haut').addEventListener('click', function () { deplacer(-1); });
    bloc.querySelector('.li-bas').addEventListener('click', function () { deplacer(1); });
  });
  corps.querySelector('.li-ajouter').addEventListener('click', async function () {
    var v = lire(corps.querySelector('.evs-lien-nouveau')), m = verifier(v); if (m) { etatL.textContent = m; return; }
    var max = liens.reduce(function (s, l) { return Math.max(s, l.ordre || 0); }, 0);
    var r = await supabaseClient.from('liens_utiles').insert(Object.assign(v, { ordre: max + 1 }));
    if (r.error) { etatL.textContent = 'Non ajouté : ' + r.error.message; return; }
    _evtRenderInfos(corps);
  });
}

if (typeof module !== 'undefined') module.exports = { renderEvenementsStaff: renderEvenementsStaff, _evtVersIso: _evtVersIso };
