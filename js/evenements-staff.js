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
  // Compte de la plage (sans droit de gestion) : vue du jour, inscrits visibles sans clic
  if (!_evtResp()) return _evtRenderPlage(corps);
  if (_evtCible) { _evtOuvert = _evtCible; _evtPasses = false; _evtCible = null; }
  corps.innerHTML = '<p class="evs-note">Chargement…</p>';
  var r = await supabaseClient.from('evenements').select('*, evenement_creneaux(*)').order('debut', { ascending: !_evtPasses });
  if (r.error) { corps.innerHTML = '<p class="evs-note">Les événements apparaîtront une fois les migrations « demandes lot 2 » et « lot 2b » lancées dans Supabase.</p>'; return; }
  var ins = await supabaseClient.from('evenement_inscriptions').select('evenement_id, statut, accompagnants');
  await _evtChargerDocuments();
  var stats = {};
  (ins.data || []).forEach(function (x) {
    var s = stats[x.evenement_id] || (stats[x.evenement_id] = { pers: 0, insc: 0, att: 0 });
    if (x.statut === 'inscrit') { s.insc++; s.pers += 1 + x.accompagnants; } else if (x.statut === 'attente') s.att++;
  });
  var tous = (r.data || []).map(function (e) {
    var cr = (e.evenement_creneaux || []).slice().sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
    var fin = cr.reduce(function (m, c) { var f = c.fin || c.debut; return f > m ? f : m; }, e.fin || e.debut);
    return Object.assign({}, e, { creneaux: cr, finTout: fin, documents: _evtDocsDe(e.id) });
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
          creneaux: (e.creneaux || []).map(function (c) { return { debut: c.debut, fin: c.fin, places: c.places, copie: true }; }),
          // Documents demandés repris (le modèle reste le même fichier)
          documents: (e.documents || []).map(function (d) { return { nom: d.nom, consigne: d.consigne, modele_chemin: d.modele_chemin, modele_nom: d.modele_nom }; }) };
  }
  e = e || { titre: '', description: '', lieu: 'Handiplage, plage de la Salis', accompagnants_max: 2, date_limite: null, publie: false, annule: false, plusieurs_creneaux: false, creneaux: [{ debut: null, fin: null, places: 10 }], documents: [] };
  if (!e.documents) e.documents = [];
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
      + (_evtDocsOk ? '<fieldset class="evs-crs evs-docs"><legend>Documents à fournir</legend>'
          + '<p class="evs-note">Certificat médical, autorisation, formulaire… Les inscrits les déposent depuis leur espace (PDF ou photo), l’équipe peut aussi en déposer à leur place. Un responsable les valide ou les refuse. Ils sont supprimés automatiquement un mois après l’événement.</p>'
          + '<div id="evs-doc-liste">' + e.documents.map(_evtLigneDocument).join('') + '</div>'
          + '<button type="button" class="evs-btn" id="evs-doc-ajout">＋ Ajouter un document demandé</button></fieldset>' : '')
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
    _evtBrancherFormDocs(form);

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
      var mDocs = _evtDocsOk ? _evtVerifierDocs(form) : '';
      if (mDocs) { err.textContent = mDocs; return; }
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
      // Documents demandés : retirés, modifiés, ajoutés (modèle envoyé s'il a été choisi)
      if (_evtDocsOk) {
        try { await _evtEnregistrerDocs(form, id, e.documents || [], nouveau); }
        catch (x) { err.textContent = 'Événement enregistré, mais pas les documents demandés : ' + x.message; return; }
      }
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
// Chaque bloc : « Inscrire quelqu'un » (usager inscrit ou personne non inscrite), documents déposés par personne.
async function _evtRenderInscrits(corps, e) {
  var zone = document.getElementById('evs-inscrits');
  var rows;
  try { rows = await _evtChargerInscrits([e.id]); await _evtChargerPieces([e.id]); } catch (err) { zone.innerHTML = '<p class="evs-note">Inscrits indisponibles : ' + _evtEsc(err.message) + '</p>'; return; }
  var resp = _evtResp(), auj = _evtAujourdhui();
  var crs = e.creneaux || [];
  var docs = _evtDocsDe(e.id);
  var tableau = function (liste, rang, jourJ) {
    var pt = jourJ && !rang && _evtPointageOk;
    var nbCol = (rang ? 1 : 0) + 5 + (docs.length ? 1 : 0) + (pt ? 1 : 0) + 1;
    return '<table class="evs-table"><thead><tr>' + (rang ? '<th>Rang</th>' : '') + '<th>Nom</th><th>Accomp.</th><th>Téléphone</th><th>E-mail</th><th>Le</th>' + (docs.length ? '<th>Documents</th>' : '') + (pt ? '<th>Arrivée</th>' : '') + '<th><span class="sr-only">Actions</span></th></tr></thead><tbody>'
      + liste.map(function (x, i) {
        var u = _evtU(x);
        return '<tr>' + (rang ? '<td>' + (i + 1) + '</td>' : '') + '<td><b>' + _evtEsc((u.nom || '').toUpperCase()) + '</b> ' + _evtEsc(u.prenom || '') + _evtGilet(x) + (u.ext ? ' <span class="evs-chip gris">non inscrit·e</span>' : '') + '</td><td>' + x.accompagnants + '</td>'
          + '<td>' + _evtTel(u) + '</td><td>' + _evtEsc(u.mail || '') + '</td><td>' + new Date(x.created_at).toLocaleDateString('fr-FR') + '</td>'
          + (docs.length ? '<td>' + _evtDocsResume(x, e.id) + '</td>' : '')
          + (pt ? '<td><span class="evp-pt">' + _evtBoutonPointage(x, true) + '</span></td>' : '')
          + '<td><button type="button" class="evs-retirer" data-id="' + x.id + '" aria-label="Retirer ' + _evtEsc(u.prenom || '') + ' ' + _evtEsc(u.nom || '') + '">Retirer</button></td></tr>'
          + (docs.length ? '<tr class="evs-doc-ligne" data-pan-ligne="' + x.id + '" hidden><td colspan="' + nbCol + '"><div class="evs-doc-pan" data-pan="' + x.id + '"></div></td></tr>' : '');
      }).join('') + '</tbody></table>';
  };
  var parCreneau = crs.map(function (c) {
    var lr = rows.filter(function (x) { return x.creneau_id === c.id; });
    var ins = lr.filter(function (x) { return x.statut === 'inscrit'; }), att = lr.filter(function (x) { return x.statut === 'attente'; });
    return { c: c, ins: ins, att: att, pers: ins.reduce(function (s, x) { return s + 1 + x.accompagnants; }, 0) };
  });
  var aVerifier = _evtPieces.filter(function (p) { return p.evenement_id === e.id && p.statut === 'a_verifier' && rows.some(function (x) { return _evtPiecePour(x, p); }); }).length;
  zone.innerHTML = _evtAnnonceHtml() + '<div class="evs-insc-tete"><h3>Inscrits</h3>'
    + (aVerifier ? '<span class="evs-chip att">' + _evtPl(aVerifier, 'document') + ' à vérifier</span>' : '')
    + (rows.some(function (x) { return x.statut !== 'annule'; }) ? '<button type="button" class="evs-btn" id="evs-export">🖨 Imprimer la liste (PDF)</button>' : '') + '</div>'
    + parCreneau.map(function (p) {
        return '<section class="evs-cr-bloc"><h4>' + (crs.length > 1 ? 'Créneau ' + (crs.indexOf(p.c) + 1) + ' · ' : '') + _evtEsc(_evtCreneauTxt(p.c))
          + ' <span class="evs-chip ' + (p.c.places != null && p.pers >= p.c.places ? 'ko' : 'ok') + '">' + p.pers + (p.c.places != null ? ' / ' + p.c.places : '') + ' place' + ((p.c.places || p.pers) > 1 ? 's' : '') + '</span></h4>'
          + _evtBoutonAjout(e, p.c)
          + (p.ins.length ? tableau(p.ins, false, _evtJour(p.c.debut) === auj && !e.annule) : '<p class="evs-note">Personne d\'inscrit pour le moment.</p>')
          + (p.att.length ? '<p class="evs-l">Liste d\'attente · ' + p.att.length + '</p>' + tableau(p.att, true) : '') + '</section>';
      }).join('');
  var recharger = function () { _evtRenderListe(corps); };
  _evtBrancherPointage(zone, function () { _evtRenderInscrits(corps, e); });
  _evtBrancherAjout(zone, e, rows, recharger);
  _evtBrancherDocs(zone, e, rows, function () { _evtRenderInscrits(corps, e); });
  _evtBrancherRetrait(zone, recharger);
  var bExp = document.getElementById('evs-export');
  if (bExp) bExp.addEventListener('click', function () { _evtImprimerInscrits(e, parCreneau, docs, crs.length > 1); });
}

/* ───────── Règlement et liens utiles (responsables) ───────── */
async function _evtRenderInfos(corps) {
  corps.innerHTML = '<p class="evs-note">Chargement…</p>';
  var res = await Promise.all([DocumentsPublics.infoReglement(), supabaseClient.from('liens_utiles').select('*').order('ordre').order('created_at'),
    supabaseClient.from('documents_utiles').select('*').order('ordre').order('created_at')]);
  var regl = res[0], liensR = res[1], docsR = res[2];
  // Documents utiles : disponibles une fois supabase/migration-documents-utiles.sql lancée
  var docsOk = !docsR.error, docs = (docsR.data || []).map(function (d) { return Object.assign({}, d, { url: supabaseClient.storage.from('documents').getPublicUrl(d.chemin).data.publicUrl }); });
  if (liensR.error) { corps.innerHTML = '<p class="evs-note">Ces réglages apparaîtront une fois la migration « demandes lot 2 » lancée dans Supabase.</p>'; return; }
  var liens = liensR.data || [];
  corps.innerHTML = '<section class="evs-carte"><h3>Règlement de fonctionnement</h3>'
    + (regl ? '<p>En ligne : <a href="' + _evtEsc(regl.url) + '" target="_blank" rel="noopener">' + _evtEsc(regl.nom_fichier || 'règlement.pdf') + '</a> · déposé le ' + new Date(regl.mis_a_jour).toLocaleDateString('fr-FR') + '</p>'
            : '<p class="evs-note">Aucun règlement déposé : la case « J\'ai lu et j\'accepte le règlement » des formulaires n\'a pas encore de lien.</p>')
    + '<p class="evs-note">Le PDF est proposé aux usagers dans la case Infos de leur espace et sur la case du règlement des deux formulaires d\'inscription. Chaque année, déposez la nouvelle version : elle remplace l\'ancienne.</p>'
    + '<label class="evs-btn evs-depot">⬆ ' + (regl ? 'Remplacer le règlement' : 'Déposer le règlement') + ' (PDF)<input type="file" accept="application/pdf" id="evs-regl" hidden></label>'
    + '<p class="evs-erreur" id="evs-regl-etat" role="status"></p></section>'
    + _evtDocsUtilesHtml(docsOk, docs)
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

  if (docsOk) _evtDocsUtilesBrancher(corps, docs);

  var etatL = document.getElementById('evs-liens-etat');
  var lire = function (bloc) { return { titre: bloc.querySelector('.li-titre').value.trim(), url: bloc.querySelector('.li-url').value.trim(), description: bloc.querySelector('.li-desc').value.trim() }; };
  var verifier = function (v) {
    if (!v.titre) return 'Indiquez le nom du lien.';
    if (!/^https?:\/\/\S+$/i.test(v.url)) return 'L\'adresse doit commencer par https:// (ou http://).';
    return '';
  };
  corps.querySelectorAll('.evs-lien[data-id]:not(.evs-du)').forEach(function (bloc) {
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
    var v = lire(corps.querySelector('.evs-lien-nouveau:not(.evs-du)')), m = verifier(v); if (m) { etatL.textContent = m; return; }
    var max = liens.reduce(function (s, l) { return Math.max(s, l.ordre || 0); }, 0);
    var r = await supabaseClient.from('liens_utiles').insert(Object.assign(v, { ordre: max + 1 }));
    if (r.error) { etatL.textContent = 'Non ajouté : ' + r.error.message; return; }
    _evtRenderInfos(corps);
  });
}

/* Liste des inscrits à imprimer (ou « Enregistrer en PDF »), mise en page des autres documents (main courante, gilets) :
   un tableau par créneau (inscrits puis liste d'attente), téléphone, gilet, documents, case « Présent » à cocher sur la plage. */
function _evtImprimerInscrits(e, parCreneau, docs, plusieurs) {
  var esc = _evtEsc;
  var quand = function (c) { var t = _evtCreneauTxt(c); return t.charAt(0).toUpperCase() + t.slice(1); };
  var gilet = function (x) { return x.inscription_id && typeof GiletSignature !== 'undefined' && GiletSignature.porteGilet && GiletSignature.porteGilet(x.inscription_id) ? 'Oui' : ''; };
  var tableau = function (liste, attente) {
    return '<table class="l"><thead><tr><th class="n">' + (attente ? 'Rang' : 'N°') + '</th><th>Nom</th><th class="c">Accomp.</th><th>Téléphone</th><th class="c">Gilet</th>'
      + (docs.length ? '<th>Documents</th>' : '') + (attente ? '' : '<th class="c pr">Présent</th>') + '</tr></thead><tbody>'
      + liste.map(function (x, i) {
          var u = _evtU(x);
          return '<tr><td class="n">' + (i + 1) + '</td><td><b>' + esc((u.nom || '').toUpperCase()) + '</b> ' + esc(u.prenom || '') + (u.ext ? ' <span class="ext">non inscrit·e</span>' : '') + '</td>'
            + '<td class="c">' + (x.accompagnants || 0) + '</td><td class="t">' + esc(u.telephone || '') + '</td><td class="c">' + gilet(x) + '</td>'
            + (docs.length ? '<td class="d">' + docs.map(function (d) { return esc(d.nom) + ' : ' + esc(EvtPieces.LIBELLES[EvtPieces.etat(_evtPieceDe(x, d))]); }).join('<br>') + '</td>' : '')
            + (attente ? '' : '<td class="c pr">' + (x.arrivee_at ? '✓' : '<span class="case"></span>') + '</td>') + '</tr>';
        }).join('') + '</tbody></table>';
  };
  var total = parCreneau.reduce(function (s2, p) { return s2 + p.pers; }, 0);
  var corps = parCreneau.map(function (p, k) {
    return '<section class="bloc"><h2>' + (plusieurs ? 'Créneau ' + (k + 1) + ' · ' : '') + esc(quand(p.c))
      + ' <span class="pl">' + p.pers + (p.c.places != null ? ' / ' + p.c.places : '') + ' place' + ((p.c.places || p.pers) > 1 ? 's' : '') + '</span></h2>'
      + (p.ins.length ? tableau(p.ins, false) : '<p class="vide">Personne d\'inscrit.</p>')
      + (p.att.length ? '<h3>Liste d\'attente · ' + p.att.length + '</h3>' + tableau(p.att, true) : '') + '</section>';
  }).join('');
  var titre = 'Inscrits — ' + e.titre;
  var html = '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>' + esc(titre) + '</title><style>'
    + '@page{size:A4 portrait;margin:13mm 12mm 14mm}'
    + '*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",Arial,sans-serif;font-size:9.5pt;color:#1f2a3d;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + 'header{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #05559b;padding-bottom:6px;margin-bottom:10px}'
    + 'header img{height:28px}header .t{text-align:right}header h1{margin:0;font-size:15pt;color:#05559b}header p{margin:2px 0 0;font-size:9pt;color:#5b6576}'
    + '.info{display:flex;flex-wrap:wrap;gap:4px 18px;margin:0 0 10px;font-size:9pt}.info b{color:#05559b}'
    + '.annule{background:#fde8e8;border:1.5px solid #c62828;color:#7f1d1d;border-radius:8px;padding:6px 10px;margin-bottom:9px;font-weight:700}'
    + '.bloc{border:1px solid #dfe6ee;border-radius:8px;padding:8px 10px;margin-bottom:9px}'
    + 'h2{font-size:10pt;color:#05559b;margin:0 0 6px;display:flex;align-items:center;gap:8px}h2 .pl{font-size:8.5pt;color:#1f2a3d;background:#eef4fb;border-radius:10px;padding:1px 8px}'
    + 'h3{font-size:8.5pt;text-transform:uppercase;letter-spacing:.06em;color:#9a3c00;margin:8px 0 4px}'
    + 'table.l{width:100%;border-collapse:collapse}table.l th{background:#05559b;color:#fff;font-size:8pt;text-align:left;padding:3px 5px}'
    + 'table.l td{border-bottom:1px solid #e3e9f0;padding:4px 5px;vertical-align:top;font-size:9pt}table.l tr{break-inside:avoid}'
    + '.n{width:30px}.c{text-align:center !important;width:56px}.t{white-space:nowrap}.d{font-size:8pt;color:#5b6576}.pr{width:54px}'
    + '.case{display:inline-block;width:11px;height:11px;border:1.3px solid #5b6576;border-radius:2px}'
    + '.ext{font-size:7.5pt;color:#5b6576;font-style:italic}.vide{color:#8a94a3;font-style:italic;margin:0}'
    + 'footer{display:flex;justify-content:space-between;margin-top:12px;font-size:8pt;color:#5b6576}'
    + '</style></head><body>'
    + '<header><img src="' + new URL('logo-handiplage-mot-bleu.svg', location.href).href + '" alt="Handiplage">'
    +   '<div class="t"><h1>Liste des inscrits</h1><p>' + esc(e.titre) + ' · Handiplage d\'Antibes · CCAS</p></div></header>'
    + (e.annule ? '<div class="annule">Événement annulé</div>' : '')
    + '<p class="info">' + (e.lieu ? '<span><b>Lieu :</b> ' + esc(e.lieu) + '</span>' : '') + '<span><b>Total :</b> ' + total + ' personne' + (total > 1 ? 's' : '') + ' (accompagnants compris)</span></p>'
    + corps
    + '<footer><span>Document généré le ' + new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + '</span><span>Ne pas laisser sans surveillance : données personnelles</span></footer>'
    + '</body></html>';
  var old = document.getElementById('evs-print-frame');
  if (old) old.remove();
  var f = document.createElement('iframe');
  f.id = 'evs-print-frame';
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(f);
  var doc = f.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  var go = function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (x) { alert('Impression impossible : ' + x.message); } };
  var img = doc.querySelector('header img');
  if (img && !img.complete) { img.onload = img.onerror = function () { setTimeout(go, 50); }; } else setTimeout(go, 100);
}

/* Documents utiles (supabase/migration-documents-utiles.sql) : PDF ou images, nom, description, ordre,
   visibles par les usagers connectés et, si coché, aussi sans compte (page de connexion, formulaire d'inscription). */
var _EVT_DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
function _evtDocUtileLigne(d, i, n) {
  var nouveau = !d;
  d = d || { titre: '', description: '', public: false };
  var cle = nouveau ? 'nouveau' : d.id;
  return '<div class="evs-lien evs-du' + (nouveau ? ' evs-lien-nouveau' : '') + '"' + (nouveau ? '' : ' data-id="' + d.id + '"') + '>'
    + '<div class="evs-l3"><label class="evs-l">Nom<input class="du-titre" maxlength="80" value="' + _evtEsc(d.titre) + '"' + (nouveau ? ' placeholder="ex. Plan d\'accès"' : '') + '></label>'
    + '<label class="evs-l">Description<input class="du-desc" maxlength="200" value="' + _evtEsc(d.description) + '" placeholder="facultatif"></label>'
    + '<div class="evs-l">Fichier' + (nouveau
        ? '<label class="evs-btn evs-depot du-choisir">⬆ Choisir le fichier (PDF, JPEG, PNG)<input type="file" class="du-fichier" accept="application/pdf,image/jpeg,image/png,image/webp" hidden></label><span class="du-nom-fichier evs-note"></span>'
        : '<span class="du-fichier-actuel"><span class="evs-chip gris">' + DocumentsPublics.typeCourt(d.type_mime) + '</span> <a href="' + _evtEsc(d.url) + '" target="_blank" rel="noopener">' + _evtEsc(d.nom_fichier || 'document') + '</a></span>') + '</div></div>'
    + '<label class="evs-case du-public-l"><input type="checkbox" class="du-public"' + (d.public ? ' checked' : '') + '> Visible aussi sans compte (page de connexion et formulaire d\'inscription)</label>'
    + '<div class="evs-acts">' + (nouveau ? '' : '<button type="button" class="evs-btn du-haut"' + (i === 0 ? ' disabled' : '') + ' aria-label="Monter ' + _evtEsc(d.titre) + '">↑</button>'
        + '<button type="button" class="evs-btn du-bas"' + (i === n - 1 ? ' disabled' : '') + ' aria-label="Descendre ' + _evtEsc(d.titre) + '">↓</button>'
        + '<label class="evs-btn evs-depot">Remplacer le fichier<input type="file" class="du-remplacer" accept="application/pdf,image/jpeg,image/png,image/webp" hidden></label>')
    + '<span class="evs-esp"></span>' + (nouveau ? '<button type="button" class="evs-btn-pri du-ajouter">＋ Ajouter ce document</button>'
        : '<button type="button" class="evs-btn-ko du-suppr">Supprimer</button><button type="button" class="evs-btn-pri du-enreg">Enregistrer</button>') + '</div></div>';
}
function _evtDocsUtilesHtml(ok, docs) {
  if (!ok) return '<section class="evs-carte"><h3>Documents utiles</h3><p class="evs-note">Ce bloc apparaîtra une fois la migration « documents utiles » lancée dans Supabase.</p></section>';
  return '<section class="evs-carte"><h3>Documents utiles</h3>'
    + '<p class="evs-note">PDF ou images (JPEG, PNG), 10 Mo au plus. Affichés dans la case Infos de l\'espace usager, dans cet ordre ; ceux cochés « aussi sans compte » apparaissent aussi sur la page de connexion et le formulaire d\'inscription. Les fichiers sont accessibles par leur adresse : n\'y mettez rien de personnel.</p>'
    + docs.map(function (d, i) { return _evtDocUtileLigne(d, i, docs.length); }).join('')
    + _evtDocUtileLigne(null)
    + '<p class="evs-erreur" id="evs-du-etat" role="status"></p></section>';
}
// Vérifie le fichier choisi et l'envoie dans l'espace « documents » ; renvoie { chemin, nom_fichier, type_mime } ou un message d'erreur
async function _evtDocEnvoyer(f) {
  if (!f) return { erreur: 'Choisissez un fichier.' };
  if (_EVT_DOC_TYPES.indexOf(f.type) < 0) return { erreur: 'Format accepté : PDF, JPEG ou PNG.' };
  if (f.size > 10 * 1024 * 1024) return { erreur: 'Fichier trop lourd (10 Mo au plus).' };
  var ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[f.type];
  var chemin = 'utiles/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
  var up = await supabaseClient.storage.from('documents').upload(chemin, f, { contentType: f.type, upsert: false });
  if (up.error) return { erreur: 'Envoi impossible : ' + up.error.message };
  return { chemin: chemin, nom_fichier: f.name, type_mime: f.type };
}
function _evtDocsUtilesBrancher(corps, docs) {
  var etat = document.getElementById('evs-du-etat');
  var lire = function (bloc) { return { titre: bloc.querySelector('.du-titre').value.trim(), description: bloc.querySelector('.du-desc').value.trim(), public: bloc.querySelector('.du-public').checked }; };
  var recharger = function () { _evtRenderInfos(corps); };
  corps.querySelectorAll('.evs-du[data-id]').forEach(function (bloc) {
    var id = bloc.dataset.id, i = docs.findIndex(function (d) { return d.id === id; }), d = docs[i];
    bloc.querySelector('.du-enreg').addEventListener('click', async function () {
      var v = lire(bloc); if (!v.titre) { etat.textContent = 'Indiquez le nom du document.'; return; }
      var r = await supabaseClient.from('documents_utiles').update(Object.assign(v, { updated_at: new Date().toISOString() })).eq('id', id);
      etat.textContent = r.error ? 'Non enregistré : ' + r.error.message : '« ' + v.titre + ' » enregistré.';
    });
    bloc.querySelector('.du-remplacer').addEventListener('change', async function (ev) {
      etat.textContent = 'Envoi…';
      var f = await _evtDocEnvoyer(ev.target.files && ev.target.files[0]);
      if (f.erreur) { etat.textContent = f.erreur; return; }
      var r = await supabaseClient.from('documents_utiles').update(Object.assign(f, { updated_at: new Date().toISOString() })).eq('id', id);
      if (r.error) { supabaseClient.storage.from('documents').remove([f.chemin]); etat.textContent = 'Fichier non enregistré : ' + r.error.message; return; }
      supabaseClient.storage.from('documents').remove([d.chemin]);
      recharger();
    });
    bloc.querySelector('.du-suppr').addEventListener('click', async function () {
      if (!confirm('Supprimer le document « ' + d.titre + ' » ? Il ne sera plus proposé aux usagers.')) return;
      var r = await supabaseClient.from('documents_utiles').delete().eq('id', id);
      if (r.error) { etat.textContent = 'Non supprimé : ' + r.error.message; return; }
      supabaseClient.storage.from('documents').remove([d.chemin]);
      recharger();
    });
    var deplacer = async function (sens) {
      var ordre = docs.map(function (x) { return x.id; }), j = i + sens;
      if (j < 0 || j >= ordre.length) return;
      ordre.splice(j, 0, ordre.splice(i, 1)[0]);
      await Promise.all(ordre.map(function (did, k) { return supabaseClient.from('documents_utiles').update({ ordre: k + 1 }).eq('id', did); }));
      recharger();
    };
    bloc.querySelector('.du-haut').addEventListener('click', function () { deplacer(-1); });
    bloc.querySelector('.du-bas').addEventListener('click', function () { deplacer(1); });
  });
  var nouveau = corps.querySelector('.evs-du.evs-lien-nouveau');
  var choix = nouveau.querySelector('.du-fichier');
  choix.addEventListener('change', function () {
    var f = choix.files && choix.files[0];
    nouveau.querySelector('.du-nom-fichier').textContent = f ? f.name : '';
    if (f && !nouveau.querySelector('.du-titre').value.trim()) nouveau.querySelector('.du-titre').value = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 80);
  });
  nouveau.querySelector('.du-ajouter').addEventListener('click', async function () {
    var v = lire(nouveau); if (!v.titre) { etat.textContent = 'Indiquez le nom du document.'; return; }
    etat.textContent = 'Envoi…';
    var f = await _evtDocEnvoyer(choix.files && choix.files[0]);
    if (f.erreur) { etat.textContent = f.erreur; return; }
    var max = docs.reduce(function (m, x) { return Math.max(m, x.ordre || 0); }, 0);
    var r = await supabaseClient.from('documents_utiles').insert(Object.assign(v, f, { ordre: max + 1 }));
    if (r.error) { supabaseClient.storage.from('documents').remove([f.chemin]); etat.textContent = 'Non ajouté : ' + r.error.message; return; }
    recharger();
  });
}

if (typeof module !== 'undefined') module.exports = { renderEvenementsStaff: renderEvenementsStaff, _evtVersIso: _evtVersIso };

/* ───────── Vue du compte de la plage (sans droit « evenements ») ─────────
   Les événements à plat, groupés par jour (aujourd'hui en premier), avec les inscrits visibles sans clic,
   leur téléphone, le gilet, et le pointage « Arrivé·e » le jour J (supabase/migration-evenements-pointage.sql).
   Ceux qui ne sont pas pointés n'ont aucune conséquence. */
var _evtPointageOk = true, _evtCible = null;
function _evtAujourdhui() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); }
function _evtJourLong(jour) {
  var t = new Date(jour + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// Inscriptions aux événements (avec l'heure d'arrivée si la migration du pointage est passée)
async function _evtChargerInscrits(ids) {
  var champs = 'id, statut, accompagnants, created_at, creneau_id, evenement_id, inscription_id, inscriptions(nom, prenom, mail, telephone)';
  var q = function (c) { var r = supabaseClient.from('evenement_inscriptions').select(c).neq('statut', 'annule').order('created_at'); return ids ? r.in('evenement_id', ids) : r; };
  // Personnes non inscrites à la Handiplage (migration-evenements-documents.sql) : nom, prénom, téléphone sur la ligne
  var ext = ', ext_nom, ext_prenom, ext_telephone';
  var r = await q(champs + ext + ', arrivee_at');
  if (r.error && /ext_/.test(r.error.message || '')) { _evtExtOk = false; ext = ''; r = await q(champs + ', arrivee_at'); }
  else if (!r.error) _evtExtOk = true;
  if (r.error && /arrivee_at/.test(r.error.message || '')) { _evtPointageOk = false; r = await q(champs + ext); }
  else if (!r.error) _evtPointageOk = true;
  if (r.error) throw r.error;
  return r.data || [];
}
function _evtGilet(x) {
  return (x.inscription_id && typeof GiletSignature !== 'undefined' && GiletSignature.badgeHtml) ? GiletSignature.badgeHtml(x.inscription_id) : '';
}
function _evtTel(u) {
  if (!u.telephone) return '';
  var brut = String(u.telephone).replace(/[^\d+]/g, '');
  return '<a class="evp-tel" href="tel:' + _evtEsc(brut) + '" aria-label="Appeler ' + _evtEsc((u.prenom || '') + ' ' + (u.nom || '')) + ' au ' + _evtEsc(u.telephone) + '">'
    + '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>'
    + _evtEsc(u.telephone) + '</a>';
}
// Bouton de pointage (jour J seulement, inscrits seulement)
function _evtBoutonPointage(x, jourJ) {
  if (!jourJ || !_evtPointageOk || x.statut !== 'inscrit') return x.arrivee_at ? '<span class="evp-arrive">✓ Arrivé·e</span>' : '';
  var u = _evtU(x), qui = _evtEsc((u.prenom || '') + ' ' + (u.nom || ''));
  return x.arrivee_at
    ? '<span class="evp-arrive">✓ Arrivé·e à ' + _evtHeure(x.arrivee_at).replace(':', 'h') + '</span><button type="button" class="evp-annuler" data-pointer="' + x.id + '" data-arrive="0" aria-label="Annuler l’arrivée de ' + qui + '">Annuler</button>'
    : '<button type="button" class="evp-pointer" data-pointer="' + x.id + '" data-arrive="1" aria-label="' + qui + ' est arrivé·e">✓ Arrivé·e</button>';
}
function _evtLigne(x, jourJ, rang, evtId) {
  var u = _evtU(x), docs = _evtDocsDe(evtId);
  return '<li class="evp-pers' + (x.arrivee_at ? ' la' : '') + '">'
    + (rang ? '<span class="evp-rang">' + rang + '</span>' : '')
    + '<span class="evp-nom"><b>' + _evtEsc((u.nom || '').toUpperCase()) + '</b> ' + _evtEsc(u.prenom || '') + _evtGilet(x)
    + (u.ext ? ' <span class="evs-chip gris">non inscrit·e</span>' : '')
    + (x.accompagnants ? '<small>+ ' + x.accompagnants + ' accompagnant' + (x.accompagnants > 1 ? 's' : '') + '</small>' : '<small>seul·e</small>') + '</span>'
    + _evtTel(u)
    + (docs.length ? '<span class="evp-docs">' + _evtDocsResume(x, evtId) + '</span>' : '')
    + '<span class="evp-pt">' + _evtBoutonPointage(x, jourJ) + '</span>'
    + '<button type="button" class="evs-retirer evp-retirer" data-id="' + x.id + '" aria-label="Retirer ' + _evtEsc((u.prenom || '') + ' ' + (u.nom || '')) + '">Retirer</button>'
    + (docs.length ? '<div class="evs-doc-pan evp-doc-pan" data-pan="' + x.id + '" hidden></div>' : '')
    + '</li>';
}

async function _evtRenderPlage(corps) {
  corps.innerHTML = '<p class="evs-note">Chargement…</p>';
  var r = await supabaseClient.from('evenements').select('*, evenement_creneaux(*)');
  if (r.error) { corps.innerHTML = '<p class="evs-note">Événements indisponibles : ' + _evtEsc(r.error.message) + '</p>'; return; }
  var rows;
  try { rows = await _evtChargerInscrits(null); await _evtChargerDocuments(); await _evtChargerPieces(null); } catch (e) { corps.innerHTML = '<p class="evs-note">Inscrits indisponibles : ' + _evtEsc(e.message) + '</p>'; return; }
  var auj = _evtAujourdhui(), maintenant = new Date();
  // Une entrée par créneau d'événement publié (ou annulé, pour le signaler)
  var occ = [];
  (r.data || []).forEach(function (e) {
    if (!e.publie && !e.annule) return;
    (e.evenement_creneaux || []).forEach(function (c) {
      var fin = new Date(c.fin || c.debut), passe = fin < maintenant && _evtJour(c.debut) !== auj;
      if (passe !== _evtPasses) return;
      occ.push({ e: e, c: c, jour: _evtJour(c.debut), nbCr: (e.evenement_creneaux || []).length });
    });
  });
  occ.sort(function (a, b) { return _evtPasses ? (a.c.debut < b.c.debut ? 1 : -1) : (a.c.debut < b.c.debut ? -1 : 1); });
  var jours = [];
  occ.forEach(function (o) { var g = jours[jours.length - 1]; if (!g || g.jour !== o.jour) jours.push(g = { jour: o.jour, occ: [] }); g.occ.push(o); });

  var carte = function (o) {
    var e = o.e, c = o.c, jourJ = o.jour === auj && !e.annule;
    var lr = rows.filter(function (x) { return x.creneau_id === c.id; });
    var ins = lr.filter(function (x) { return x.statut === 'inscrit'; }), att = lr.filter(function (x) { return x.statut === 'attente'; });
    var pers = ins.reduce(function (s, x) { return s + 1 + x.accompagnants; }, 0);
    var arrives = ins.filter(function (x) { return x.arrivee_at; });
    var persArr = arrives.reduce(function (s, x) { return s + 1 + x.accompagnants; }, 0);
    var pct = c.places ? Math.min(100, Math.round(pers / c.places * 100)) : 0;
    return '<article class="evp-carte' + (jourJ ? ' auj' : '') + (e.annule ? ' annule' : '') + '" data-evt="' + e.id + '">'
      + '<div class="evp-tete"><div class="evp-heure">' + _evtHeure(c.debut).replace(':', 'h') + (c.fin ? '<small>– ' + _evtHeure(c.fin).replace(':', 'h') + '</small>' : '') + '</div>'
      + '<div class="evp-titre"><h3>' + _evtEsc(e.titre) + (o.nbCr > 1 ? ' <span class="evp-cr">créneau ' + ((e.evenement_creneaux || []).slice().sort(function (a, b) { return a.debut < b.debut ? -1 : 1; }).findIndex(function (x) { return x.id === c.id; }) + 1) + ' / ' + o.nbCr + '</span>' : '') + '</h3>'
      +   (e.lieu ? '<p>' + _evtEsc(e.lieu) + '</p>' : '') + (e.annule ? '<span class="evs-chip ko">Annulé</span>' : '') + '</div>'
      + '<div class="evp-chiffres"><b>' + pers + (c.places != null ? '<small> / ' + c.places + '</small>' : '') + '</b><span>personne' + (pers > 1 ? 's' : '') + ' attendue' + (pers > 1 ? 's' : '') + '</span>'
      +   (c.places != null ? '<span class="evp-jauge" role="img" aria-label="' + pers + ' places prises sur ' + c.places + '"><i style="width:' + pct + '%"></i></span>' : '')
      +   (jourJ && _evtPointageOk && ins.length ? '<span class="evp-arr">' + persArr + ' / ' + pers + ' arrivé' + (persArr > 1 ? 's' : '') + '</span>' : '') + '</div></div>'
      + (e.description ? '<p class="evp-desc">' + _evtEsc(e.description) + '</p>' : '')
      // Inscrits repliés, sauf le jour même (ouverts d'office pour pointer) ; ouverts aussi après un ajout
      + (ins.length || att.length
        ? '<details class="evp-inscrits"' + (jourJ || _evtOuvertsPlage[c.id] ? ' open' : '') + ' data-cr="' + c.id + '"><summary>Inscrits · ' + ins.length + (pers > ins.length ? ' (' + pers + ' personnes)' : '') + (att.length ? ' · ' + att.length + ' en attente' : '') + '</summary>'
          + (ins.length ? '<ul class="evp-liste">' + ins.map(function (x) { return _evtLigne(x, jourJ, 0, e.id); }).join('') + '</ul>' : '<p class="evs-note">Personne d’inscrit pour le moment.</p>')
          + (att.length ? '<details class="evp-attente"' + (_evtOuvertsPlage['att-' + c.id] ? ' open' : '') + ' data-cr="att-' + c.id + '"><summary>Liste d’attente · ' + att.length + '</summary><ul class="evp-liste">' + att.map(function (x, i) { return _evtLigne(x, false, i + 1, e.id); }).join('') + '</ul></details>' : '')
          + '</details>'
        : '<p class="evs-note">Personne d’inscrit pour le moment.</p>')
      + _evtBoutonAjout(e, c)
      + '</article>';
  };
  corps.innerHTML = _evtAnnonceHtml() + '<div class="evs-barre"><div class="evs-filtre"><button type="button" data-p="0" aria-pressed="' + !_evtPasses + '">À venir</button><button type="button" data-p="1" aria-pressed="' + _evtPasses + '">Passés</button></div></div>'
    + (!_evtPointageOk ? '<p class="evs-note">Le pointage des arrivées sera disponible une fois la migration « événements pointage » lancée dans Supabase.</p>' : '')
    + (jours.length ? jours.map(function (g) {
        return '<section class="evp-jour"><h3 class="evp-jour-t">' + (g.jour === auj ? '<span class="evp-auj">Aujourd\'hui</span>' : '') + _evtJourLong(g.jour) + '</h3>' + g.occ.map(carte).join('') + '</section>';
      }).join('')
      : '<div class="evs-vide"><b>' + (_evtPasses ? 'Aucun événement passé' : 'Aucun événement à venir') + '</b><span class="evs-note">Les responsables créent les événements ; ils apparaissent ici avec leurs inscrits.</span></div>');
  corps.querySelectorAll('.evs-filtre button').forEach(function (b) { b.addEventListener('click', function () { _evtPasses = b.dataset.p === '1'; _evtRenderPlage(corps); }); });
  // Listes dépliées gardées d'un affichage à l'autre (après un ajout, un retrait, un document)
  corps.querySelectorAll('details[data-cr]').forEach(function (d) { d.addEventListener('toggle', function () { _evtOuvertsPlage[d.dataset.cr] = d.open; }); });
  var redessiner = function () { _evtRenderPlage(corps); };
  _evtBrancherPointage(corps, redessiner);
  var parId = {};
  (r.data || []).forEach(function (e) { parId[e.id] = Object.assign({}, e, { creneaux: e.evenement_creneaux || [] }); });
  corps.querySelectorAll('.evp-carte').forEach(function (carte) {
    var e = parId[carte.dataset.evt];
    if (!e) return;
    _evtBrancherAjout(carte, e, rows, redessiner);
    _evtBrancherDocs(carte, e, rows, redessiner);
  });
  _evtBrancherRetrait(corps, redessiner);
  if (_evtCible) { var cible = corps.querySelector('.evp-carte[data-evt="' + _evtCible + '"]'); _evtCible = null; if (cible) cible.scrollIntoView({ block: 'start' }); }
}

// Boutons « Arrivé·e » / « Annuler » (vue de la plage et fiche du responsable)
function _evtBrancherPointage(zone, apres) {
  zone.querySelectorAll('[data-pointer]').forEach(function (b) {
    b.addEventListener('click', async function () {
      b.disabled = true;
      var r = await supabaseClient.rpc('evt_pointer', { p_id: b.dataset.pointer, p_arrive: b.dataset.arrive === '1' });
      if (r.error) { b.disabled = false; alert('Pointage impossible : ' + (typeof messageErreur === 'function' ? messageErreur(r.error) : r.error.message)); return; }
      apres();
    });
  });
}

/* ───────── Bandeau « Aujourd'hui » sur la Plage ───────── */
var _evtBandeauCache = { jour: null, t: 0, p: null };
async function _evtDuJour() {
  var auj = _evtAujourdhui();
  if (_evtBandeauCache.jour === auj && Date.now() - _evtBandeauCache.t < 120000) return _evtBandeauCache.p;
  _evtBandeauCache = { jour: auj, t: Date.now(), p: (async function () {
    var debut = new Date(auj + 'T00:00:00'), fin = new Date(debut.getTime() + 86400000);
    var r = await supabaseClient.from('evenement_creneaux').select('id, debut, fin, evenement_id, evenements(titre, publie, annule)')
      .gte('debut', debut.toISOString()).lt('debut', fin.toISOString()).order('debut');
    if (r.error) return [];
    var crs = (r.data || []).filter(function (c) { return c.evenements && c.evenements.publie && !c.evenements.annule; });
    if (!crs.length) return [];
    var ins = await supabaseClient.from('evenement_inscriptions').select('creneau_id, accompagnants').eq('statut', 'inscrit').in('creneau_id', crs.map(function (c) { return c.id; }));
    // Une ligne par événement (ses créneaux du jour regroupés : première heure → dernière heure)
    var parEvt = [];
    crs.forEach(function (c) {
      var l = (ins.data || []).filter(function (x) { return x.creneau_id === c.id; });
      var g = parEvt.find(function (x) { return x.id === c.evenement_id; });
      if (!g) parEvt.push(g = { id: c.evenement_id, titre: c.evenements.titre, debut: c.debut, fin: c.fin, nb: 0, pers: 0 });
      if ((c.fin || c.debut) > (g.fin || g.debut)) g.fin = c.fin || c.debut;
      g.nb += l.length; g.pers += l.reduce(function (s, x) { return s + 1 + x.accompagnants; }, 0);
    });
    return parEvt;
  })() };
  return _evtBandeauCache.p;
}
async function evtBandeauPlage(panelEl, ouvrir) {
  var liste = await _evtDuJour().catch(function () { return []; });
  var actions = panelEl.querySelector('.vp-actions');
  if (!actions || !liste.length || panelEl.querySelector('.vp-evt')) return;
  actions.insertAdjacentHTML('afterend', '<div class="vp-evt">' + liste.map(function (x) {
    return '<button type="button" class="vp-evt-l" data-evt="' + x.id + '"><span class="vp-evt-t">Aujourd\'hui</span>'
      + '<span class="vp-evt-c"><b>' + _evtEsc(x.titre) + '</b> · ' + _evtHeure(x.debut).replace(':', 'h') + (x.fin ? ' – ' + _evtHeure(x.fin).replace(':', 'h') : '')
      + ' · ' + x.nb + ' inscrit' + (x.nb > 1 ? 's' : '') + (x.pers > x.nb ? ' (' + x.pers + ' pers.)' : '') + '</span><span aria-hidden="true">›</span></button>';
  }).join('') + '</div>');
  panelEl.querySelectorAll('.vp-evt-l').forEach(function (b) { b.addEventListener('click', function () { _evtCible = b.dataset.evt; ouvrir(b.dataset.evt); }); });
}

/* ───────── Inscriptions par l'équipe et documents à fournir ─────────
   (supabase/migration-evenements-documents.sql)
   Toute l'équipe (compte de la plage compris) inscrit une personne — usager inscrit à la Handiplage ou personne
   non inscrite —, la retire, consulte et dépose ses documents. Valider ou refuser un document : droit « Événements ». */
var _evtExtOk = true, _evtDocsOk = true, _evtDocs = [], _evtPieces = [], _evtOuvertsPlage = {}, _evtOuvertsDocs = {}, _evtAnnonce = '';

// Identité d'une personne inscrite : fiche de l'usager, ou nom saisi par l'équipe (personne non inscrite)
function _evtU(x) {
  if (x.inscriptions) return x.inscriptions;
  return { nom: x.ext_nom || '', prenom: x.ext_prenom || '', telephone: x.ext_telephone || '', mail: '', ext: true };
}
function _evtAnnonceHtml() {
  var m = _evtAnnonce; _evtAnnonce = '';
  return m ? '<p class="evs-annonce" role="status">' + _evtEsc(m) + '</p>' : '';
}
function _evtMigrationManquante(err) {
  return /evt_inscrire_equipe|evt_retirer_equipe|evt_deposer_piece|evt_verifier_piece|evenement_pieces|evenement_documents|schema cache|PGRST202/i.test((err && (err.message || err.code)) || '');
}
function _evtMessageErreur(err) {
  if (_evtMigrationManquante(err)) return 'cette fonction sera disponible une fois la migration « événements documents » lancée dans Supabase.';
  return typeof messageErreur === 'function' ? messageErreur(err) : (err.message || String(err));
}

// ── Documents demandés et documents déposés ──
async function _evtChargerDocuments() {
  var r = await supabaseClient.from('evenement_documents').select('*').order('ordre').order('created_at');
  if (r.error) { _evtDocsOk = false; _evtDocs = []; return; }
  _evtDocsOk = true; _evtDocs = r.data || [];
}
function _evtDocsDe(id) { return _evtDocs.filter(function (d) { return d.evenement_id === id; }); }
async function _evtChargerPieces(ids) {
  if (!_evtDocsOk) { _evtPieces = []; return; }
  var q = supabaseClient.from('evenement_pieces').select('*');
  if (ids) q = q.in('evenement_id', ids);
  var r = await q;
  _evtPieces = r.error ? [] : (r.data || []);
}
// Le document p appartient-il à la personne x ? (usager : son inscription ; personne non inscrite : sa ligne)
function _evtPiecePour(x, p) {
  return x.inscription_id ? (p.inscription_id === x.inscription_id && p.evenement_id === x.evenement_id)
                          : (!p.inscription_id && p.evt_inscription_id === x.id);
}
function _evtPieceDe(x, d) { return _evtPieces.find(function (p) { return p.document_id === d.id && _evtPiecePour(x, p); }) || null; }

// Pastille-bouton « Documents » d'une personne : ouvre le détail
function _evtDocsResume(x, evtId) {
  var docs = _evtDocsDe(evtId);
  if (!docs.length) return '';
  var n = { valide: 0, a_verifier: 0, refuse: 0, manquant: 0 };
  docs.forEach(function (d) { n[EvtPieces.etat(_evtPieceDe(x, d))]++; });
  var complet = n.valide === docs.length;
  var txt = complet ? '✓ Documents validés'
    : [n.manquant ? n.manquant + ' manquant' + (n.manquant > 1 ? 's' : '') : '', n.refuse ? n.refuse + ' refusé' + (n.refuse > 1 ? 's' : '') : '', n.a_verifier ? n.a_verifier + ' à vérifier' : '']
      .filter(Boolean).join(' · ');
  var u = _evtU(x);
  return '<button type="button" class="evs-pcs ' + (complet ? 'ok' : 'att') + '" data-docs="' + x.id + '" aria-expanded="false" aria-controls="evs-pan-' + x.id + '">'
    + '<span class="sr-only">Documents de ' + _evtEsc((u.prenom || '') + ' ' + (u.nom || '')) + ' : </span>' + txt + '</button>';
}

// Détail des documents d'une personne : voir, valider ou refuser (responsables), déposer ou remplacer (équipe)
function _evtDocsPanneau(x, e) {
  var resp = _evtResp(), u = _evtU(x);
  var quand = function (iso) { var d = new Date(iso); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' à ' + _evtHeure(iso).replace(':', 'h'); };
  return _evtDocsDe(e.id).map(function (d) {
    var p = _evtPieceDe(x, d), et = EvtPieces.etat(p);
    return '<div class="evs-pc etat-' + et + '">'
      + '<div class="evs-pc-t"><b>' + _evtEsc(d.nom) + '</b> <span class="evs-chip ' + (et === 'valide' ? 'ok' : et === 'manquant' ? 'gris' : 'att') + '">' + EvtPieces.LIBELLES[et] + '</span>'
      +   (p ? '<small>Déposé le ' + quand(p.depose_at) + (p.nom_fichier ? ' · ' + _evtEsc(p.nom_fichier) : '') + '</small>' : '')
      +   (p && p.statut === 'refuse' ? '<small>Motif du refus : ' + _evtEsc(p.motif_refus || '') + (u.ext ? ' · personne non inscrite : prévenez-la directement' : ' · l’usager a été prévenu par e-mail') + '</small>' : '')
      + '</div>'
      + '<div class="evs-acts">'
      +   (p ? '<button type="button" class="evs-btn" data-voir="' + _evtEsc(p.chemin) + '">Voir</button>' : '')
      +   (resp && p && p.statut !== 'valide' ? '<button type="button" class="evs-btn-pri" data-valider="' + p.id + '">✓ Valider</button>' : '')
      +   (resp && p && p.statut !== 'refuse' ? '<button type="button" class="evs-btn" data-refuser="' + p.id + '">Refuser</button>' : '')
      +   '<button type="button" class="evs-btn" data-deposer="' + d.id + '">' + (p ? 'Remplacer' : '⬆ Déposer') + '<span class="sr-only"> : ' + _evtEsc(d.nom) + '</span></button>'
      + '</div>'
      + (p ? '<div class="evs-pc-refus" data-refus-zone="' + p.id + '" hidden>'
          + '<label class="evs-l">Motif du refus' + (u.ext ? '' : ' (envoyé à l’usager par e-mail)') + '<input class="pc-motif" maxlength="300" placeholder="ex. Illisible, certificat de plus d’un an…"></label>'
          + '<div class="evs-acts"><button type="button" class="evs-btn-pri" data-refus-ok="' + p.id + '">Confirmer le refus</button><button type="button" class="evs-btn" data-refus-non="' + p.id + '">Annuler</button></div></div>' : '')
      + '</div>';
  }).join('')
    + '<input type="file" class="evs-pc-fichier sr-only" tabindex="-1" aria-hidden="true" accept="' + EvtPieces.ACCEPT + '">'
    + '<p class="evs-note">PDF, JPG ou PNG, 10 Mo au plus. ' + (resp ? 'Un document déposé par un responsable est validé d’office.' : 'Un responsable le vérifiera.') + ' Supprimés un mois après l’événement.</p>'
    + '<p class="evs-erreur evs-pc-etat" role="status"></p>';
}

function _evtBrancherDocs(zone, e, rows, apres) {
  var remplir = function (pan, x) {
    pan.innerHTML = _evtDocsPanneau(x, e);
    var etat = pan.querySelector('.evs-pc-etat'), fichier = pan.querySelector('.evs-pc-fichier');
    pan.querySelectorAll('[data-voir]').forEach(function (b) { b.addEventListener('click', function () { EvtPieces.ouvrir(b.dataset.voir); }); });
    pan.querySelectorAll('[data-valider]').forEach(function (b) {
      b.addEventListener('click', async function () {
        b.disabled = true;
        var r = await supabaseClient.rpc('evt_verifier_piece', { p_id: b.dataset.valider, p_valide: true, p_motif: null });
        if (r.error) { b.disabled = false; etat.textContent = 'Non validé : ' + _evtMessageErreur(r.error); return; }
        apres();
      });
    });
    pan.querySelectorAll('[data-refuser]').forEach(function (b) {
      b.addEventListener('click', function () {
        var z = pan.querySelector('[data-refus-zone="' + b.dataset.refuser + '"]');
        z.hidden = false; z.querySelector('.pc-motif').focus();
      });
    });
    pan.querySelectorAll('[data-refus-non]').forEach(function (b) {
      b.addEventListener('click', function () { pan.querySelector('[data-refus-zone="' + b.dataset.refusNon + '"]').hidden = true; });
    });
    pan.querySelectorAll('[data-refus-ok]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var z = pan.querySelector('[data-refus-zone="' + b.dataset.refusOk + '"]'), motif = z.querySelector('.pc-motif').value.trim();
        if (!motif) { etat.textContent = 'Indiquez le motif du refus.'; z.querySelector('.pc-motif').focus(); return; }
        b.disabled = true;
        var r = await supabaseClient.rpc('evt_verifier_piece', { p_id: b.dataset.refusOk, p_valide: false, p_motif: motif });
        if (r.error) { b.disabled = false; etat.textContent = 'Non refusé : ' + _evtMessageErreur(r.error); return; }
        apres();
      });
    });
    pan.querySelectorAll('[data-deposer]').forEach(function (b) {
      b.addEventListener('click', function () { fichier.dataset.doc = b.dataset.deposer; fichier.value = ''; fichier.click(); });
    });
    fichier.addEventListener('change', async function () {
      var f = fichier.files && fichier.files[0], d = _evtDocs.find(function (z) { return z.id === fichier.dataset.doc; });
      if (!f || !d) return;
      var m = EvtPieces.verifier(f);
      if (m) { etat.textContent = m; return; }
      etat.textContent = 'Envoi de « ' + f.name + ' »…';
      try { await EvtPieces.deposer(d, x.id, x.inscription_id || ('ext-' + x.id), f); }
      catch (err) { etat.textContent = 'Non déposé : ' + _evtMessageErreur(err); return; }
      apres();
    });
  };
  zone.querySelectorAll('[data-docs]').forEach(function (b) {
    var id = b.dataset.docs, x = rows.find(function (r) { return r.id === id; });
    var pan = zone.querySelector('[data-pan="' + id + '"]'), ligne = zone.querySelector('[data-pan-ligne="' + id + '"]');
    if (!x || !pan) return;
    pan.id = 'evs-pan-' + id;
    var basculer = function (ouvrir) {
      b.setAttribute('aria-expanded', String(ouvrir));
      if (ligne) ligne.hidden = !ouvrir; else pan.hidden = !ouvrir;
      if (ouvrir) { _evtOuvertsDocs[id] = true; remplir(pan, x); } else delete _evtOuvertsDocs[id];
    };
    b.addEventListener('click', function () { basculer(b.getAttribute('aria-expanded') !== 'true'); });
    if (_evtOuvertsDocs[id]) basculer(true);   // resté ouvert avant le nouvel affichage
  });
}

// ── Inscrire quelqu'un (toute l'équipe) ──
function _evtCreneauFini(c) {
  var fin = c.fin ? new Date(c.fin) : new Date(_evtJour(c.debut) + 'T23:59:59');
  return fin < new Date();
}
function _evtBoutonAjout(e, c) {
  if (e.annule || !_evtExtOk || _evtCreneauFini(c)) return '';
  return '<div class="evs-aj"><button type="button" class="evs-btn evs-aj-btn" data-aj="' + c.id + '" aria-expanded="false" aria-controls="evs-aj-' + c.id + '">＋ Inscrire quelqu’un</button>'
    + '<div class="evs-aj-zone" id="evs-aj-' + c.id + '" hidden></div></div>';
}

function _evtBrancherAjout(zone, e, rows, apres) {
  zone.querySelectorAll('[data-aj]').forEach(function (b) {
    var c = (e.creneaux || []).find(function (z) { return z.id === b.dataset.aj; });
    var boite = document.getElementById('evs-aj-' + b.dataset.aj);
    if (!c || !boite) return;
    b.addEventListener('click', function () {
      var ouvrir = boite.hidden;
      boite.hidden = !ouvrir; b.setAttribute('aria-expanded', String(ouvrir));
      if (ouvrir) { _evtFormAjout(boite, e, c, rows, apres); boite.querySelector('.aj-q').focus(); }
      else boite.innerHTML = '';
    });
  });
}

function _evtFormAjout(boite, e, c, rows, apres) {
  var opts = '';
  for (var a = 0; a <= 5; a++) opts += '<option value="' + a + '">' + (a === 0 ? 'Aucun (seul·e)' : a) + '</option>';
  boite.innerHTML = '<div class="evs-aj-form" role="group" aria-label="Inscrire une personne au créneau ' + _evtEsc(_evtCreneauTxt(c)) + '">'
    + '<div class="aj-cherche"><label class="evs-l">Usager inscrit à la Handiplage<input type="search" class="aj-q" placeholder="Nom ou prénom" autocomplete="off" aria-describedby="aj-aide-' + c.id + '"></label>'
    +   '<p class="evs-note" id="aj-aide-' + c.id + '">Tapez au moins 2 lettres.</p>'
    +   '<ul class="aj-res" aria-live="polite"></ul>'
    +   '<button type="button" class="evs-txt-btn aj-ext-btn">La personne n’est pas inscrite à la Handiplage</button></div>'
    + '<div class="aj-choisi" hidden></div>'
    + '<div class="aj-ext" hidden><div class="evs-l3">'
    +   '<label class="evs-l">Nom<input class="aj-nom" maxlength="80" autocomplete="off"></label>'
    +   '<label class="evs-l">Prénom<input class="aj-prenom" maxlength="80" autocomplete="off"></label>'
    +   '<label class="evs-l">Téléphone<input class="aj-tel" type="tel" inputmode="tel" maxlength="30" autocomplete="off"></label></div>'
    +   '<button type="button" class="evs-txt-btn aj-ext-annuler">Chercher plutôt un usager inscrit</button></div>'
    + '<label class="evs-l aj-acc-l">Accompagnants<select class="aj-acc">' + opts + '</select></label>'
    + '<div class="aj-complet" hidden></div>'
    + '<p class="evs-erreur aj-err" role="alert"></p>'
    + '<div class="evs-acts aj-acts"><button type="button" class="evs-btn-pri aj-ok">Inscrire</button><button type="button" class="evs-btn aj-annuler">Annuler</button></div></div>';
  var $ = function (s) { return boite.querySelector(s); };
  var choisi = null, ext = false, minuteur = null, err = $('.aj-err');
  var cle = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var dejaLa = function (id) { return rows.some(function (x) { return x.creneau_id === c.id && x.inscription_id === id && x.statut !== 'annule'; }); };

  var chercher = async function () {
    var q = $('.aj-q').value.trim(), res = $('.aj-res');
    if (q.length < 2) { res.innerHTML = ''; return; }
    var mots = cle(q).split(/\s+/).filter(Boolean), t = q.split(/\s+/)[0].replace(/[%,()*\\]/g, '');
    var r = await supabaseClient.from('inscriptions').select('id, nom, prenom, telephone, statut')
      .or('nom.ilike.%' + t + '%,prenom.ilike.%' + t + '%').order('nom').limit(30);
    if ($('.aj-q').value.trim() !== q) return;   // une autre recherche est partie entre-temps
    if (r.error) { res.innerHTML = '<li class="evs-note">Recherche impossible : ' + _evtEsc(r.error.message) + '</li>'; return; }
    var liste = (r.data || []).filter(function (u) { var k = cle(u.nom + ' ' + u.prenom); return mots.every(function (m) { return k.indexOf(m) >= 0; }); }).slice(0, 8);
    res.innerHTML = liste.length ? liste.map(function (u) {
      var la = dejaLa(u.id);
      return '<li><button type="button" class="aj-r" data-id="' + u.id + '"' + (la ? ' disabled' : '') + '><b>' + _evtEsc(String(u.nom || '').toUpperCase()) + '</b> ' + _evtEsc(u.prenom || '')
        + '<small>' + _evtEsc([u.telephone, u.statut && u.statut !== 'valide' ? 'inscription non validée' : '', la ? 'déjà sur ce créneau' : ''].filter(Boolean).join(' · ')) + '</small></button></li>';
    }).join('') : '<li class="evs-note">Aucun usager trouvé. Si la personne n’est pas inscrite à la Handiplage, utilisez le lien ci-dessous.</li>';
    res.querySelectorAll('.aj-r').forEach(function (bt) {
      bt.addEventListener('click', function () {
        var u = liste.find(function (z) { return z.id === bt.dataset.id; });
        choisi = u; ext = false;
        $('.aj-cherche').hidden = true; $('.aj-choisi').hidden = false;
        $('.aj-choisi').innerHTML = '<span><b>' + _evtEsc(String(u.nom || '').toUpperCase()) + '</b> ' + _evtEsc(u.prenom || '') + '</span> <button type="button" class="evs-txt-btn aj-changer">Changer de personne</button>';
        $('.aj-changer').addEventListener('click', function () { choisi = null; $('.aj-choisi').hidden = true; $('.aj-cherche').hidden = false; $('.aj-q').focus(); });
        $('.aj-acc').focus();
      });
    });
  };
  $('.aj-q').addEventListener('input', function () { clearTimeout(minuteur); minuteur = setTimeout(chercher, 250); });
  $('.aj-ext-btn').addEventListener('click', function () { ext = true; choisi = null; $('.aj-cherche').hidden = true; $('.aj-ext').hidden = false; $('.aj-nom').focus(); });
  $('.aj-ext-annuler').addEventListener('click', function () { ext = false; $('.aj-ext').hidden = true; $('.aj-cherche').hidden = false; $('.aj-q').focus(); });
  $('.aj-annuler').addEventListener('click', function () {
    boite.hidden = true; boite.innerHTML = '';
    var b = document.querySelector('[data-aj="' + c.id + '"]'); if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); }
  });

  var envoyer = async function (forcer) {
    var acc = Number($('.aj-acc').value || 0);
    var args = { p_creneau: c.id, p_inscription: null, p_nom: null, p_prenom: null, p_telephone: null, p_accompagnants: acc, p_forcer: !!forcer };
    var qui;
    if (ext) {
      args.p_nom = $('.aj-nom').value.trim(); args.p_prenom = $('.aj-prenom').value.trim(); args.p_telephone = $('.aj-tel').value.trim();
      qui = args.p_prenom + ' ' + args.p_nom.toUpperCase();
    } else { args.p_inscription = choisi.id; qui = (choisi.prenom || '') + ' ' + String(choisi.nom || '').toUpperCase(); }
    boite.querySelectorAll('.aj-ok, [data-mode]').forEach(function (x) { x.disabled = true; });
    var r = await supabaseClient.rpc('evt_inscrire_equipe', args);
    if (r.error) {
      boite.querySelectorAll('.aj-ok, [data-mode]').forEach(function (x) { x.disabled = false; });
      err.textContent = 'Inscription impossible : ' + _evtMessageErreur(r.error);
      return;
    }
    _evtAnnonce = qui.trim() + (r.data === 'attente' ? ' est sur la liste d’attente' : ' est inscrit·e') + ' : « ' + e.titre + ' », ' + _evtCreneauTxt(c) + '.';
    _evtOuvertsPlage[c.id] = true;
    if (r.data === 'attente') _evtOuvertsPlage['att-' + c.id] = true;
    apres();
  };

  $('.aj-ok').addEventListener('click', function () {
    err.textContent = '';
    if (ext) {
      if (!$('.aj-nom').value.trim() || !$('.aj-prenom').value.trim()) { err.textContent = 'Indiquez le nom et le prénom.'; ($('.aj-nom').value.trim() ? $('.aj-prenom') : $('.aj-nom')).focus(); return; }
    } else if (!choisi) { err.textContent = 'Choisissez un usager dans la liste, ou utilisez « La personne n’est pas inscrite à la Handiplage ».'; $('.aj-q').focus(); return; }
    var acc = Number($('.aj-acc').value || 0);
    var ins = rows.filter(function (x) { return x.creneau_id === c.id && x.statut === 'inscrit'; });
    var pers = ins.reduce(function (s, x) { return s + 1 + x.accompagnants; }, 0);
    var attente = rows.some(function (x) { return x.creneau_id === c.id && x.statut === 'attente'; });
    var trop = c.places != null && pers + 1 + acc > c.places;
    if (!trop && !attente) return envoyer(false);
    // Complet (ou des personnes attendent déjà) : l'équipe choisit
    var z = $('.aj-complet');
    z.hidden = false; $('.aj-acts').hidden = true;
    z.innerHTML = '<p><b>' + (trop ? 'Le créneau est complet' : 'Des personnes attendent déjà sur la liste d’attente') + '</b> (' + pers + (c.places != null ? ' / ' + c.places : '') + ' places prises'
      + (acc ? ', ' + (1 + acc) + ' places demandées' : '') + ').</p>'
      + '<div class="evs-acts"><button type="button" class="evs-btn-pri" data-mode="attente">Mettre sur la liste d’attente</button>'
      + '<button type="button" class="evs-btn" data-mode="forcer">Inscrire quand même (' + (pers + 1 + acc) + (c.places != null ? ' / ' + c.places : '') + ' places)</button>'
      + '<button type="button" class="evs-btn" data-mode="retour">Retour</button></div>';
    z.querySelector('[data-mode="attente"]').focus();
    z.querySelector('[data-mode="attente"]').addEventListener('click', function () { envoyer(false); });
    z.querySelector('[data-mode="forcer"]').addEventListener('click', function () {
      if (!confirm('Le créneau est complet. Inscrire quand même, en dépassant le nombre de places ?')) return;
      envoyer(true);
    });
    z.querySelector('[data-mode="retour"]').addEventListener('click', function () { z.hidden = true; z.innerHTML = ''; $('.aj-acts').hidden = false; $('.aj-ok').focus(); });
  });
}

// ── Retirer quelqu'un (toute l'équipe) : la place passe à la liste d'attente ──
function _evtBrancherRetrait(zone, apres) {
  zone.querySelectorAll('.evs-retirer').forEach(function (b) {
    b.addEventListener('click', async function () {
      var qui = (b.getAttribute('aria-label') || '').replace(/^Retirer /, '');
      if (!confirm('Retirer ' + qui + ' ? Si la personne était inscrite, sa place passe à la liste d’attente du créneau.')) return;
      b.disabled = true;
      var r = await supabaseClient.rpc('evt_retirer_equipe', { p_id: b.dataset.id });
      // Migration pas encore lancée : les responsables retirent comme avant
      if (r.error && _evtMigrationManquante(r.error) && _evtResp()) {
        r = await supabaseClient.from('evenement_inscriptions').update({ statut: 'annule', updated_at: new Date().toISOString() }).eq('id', b.dataset.id);
      }
      if (r.error) { b.disabled = false; alert('Non retiré : ' + _evtMessageErreur(r.error)); return; }
      _evtAnnonce = qui + ' a été retiré·e de l’événement.';
      apres();
    });
  });
}

// ── Formulaire de l'événement : documents demandés (responsables) ──
function _evtLigneDocument(d) {
  d = d || {};
  return '<div class="evs-doc" data-did="' + (d.id || '') + '" data-modele="' + _evtEsc(d.modele_chemin || '') + '" data-modele-nom="' + _evtEsc(d.modele_nom || '') + '">'
    + '<div class="evs-l3"><label class="evs-l">Document demandé<input class="doc-nom" maxlength="120" value="' + _evtEsc(d.nom || '') + '" placeholder="ex. Certificat médical de non contre-indication à la plongée"></label>'
    + '<label class="evs-l">Consigne (facultatif)<input class="doc-consigne" maxlength="300" value="' + _evtEsc(d.consigne || '') + '" placeholder="ex. Daté de moins d’un an"></label></div>'
    + '<div class="evs-doc-modele">'
    +   (d.modele_chemin ? '<span class="evs-note">Modèle : <button type="button" class="evs-txt-btn" data-voir-modele="' + _evtEsc(d.modele_chemin) + '">' + _evtEsc(d.modele_nom || 'modèle') + '</button></span>'
          + '<label class="evs-case"><input type="checkbox" class="doc-sans-modele"> Retirer le modèle</label>' : '')
    +   '<label class="evs-btn evs-depot evs-doc-depot">⬆ ' + (d.modele_chemin ? 'Remplacer le modèle' : 'Joindre un modèle à remplir (facultatif)')
    +     '<input type="file" class="doc-fichier sr-only" accept="' + EvtPieces.ACCEPT + '"></label>'
    +   '<span class="evs-note doc-fichier-nom" aria-live="polite"></span></div>'
    + '<button type="button" class="evs-btn-ko evs-doc-suppr">Retirer ce document</button></div>';
}
function _evtBrancherFormDocs(form) {
  var liste = form.querySelector('#evs-doc-liste'), ajout = form.querySelector('#evs-doc-ajout');
  if (!liste) return;
  var brancher = function (l) {
    l.querySelector('.evs-doc-suppr').addEventListener('click', function () {
      if (l.dataset.did && !confirm('Retirer ce document demandé ? Les documents déjà déposés pour celui-ci seront supprimés à l’enregistrement.')) return;
      l.remove();
    });
    var f = l.querySelector('.doc-fichier'), nom = l.querySelector('.doc-fichier-nom');
    f.addEventListener('change', function () {
      var x = f.files && f.files[0], m = x ? EvtPieces.verifier(x) : '';
      if (m) { f.value = ''; nom.textContent = m; return; }
      nom.textContent = x ? 'Modèle choisi : ' + x.name + ' (envoyé à l’enregistrement)' : '';
    });
    var v = l.querySelector('[data-voir-modele]');
    if (v) v.addEventListener('click', function () { EvtPieces.ouvrir(v.dataset.voirModele); });
  };
  liste.querySelectorAll('.evs-doc').forEach(brancher);
  ajout.addEventListener('click', function () {
    var tmp = document.createElement('div');
    tmp.innerHTML = _evtLigneDocument({});
    var l = tmp.firstChild;
    liste.appendChild(l); brancher(l);
    l.querySelector('.doc-nom').focus();
  });
}
function _evtVerifierDocs(form) {
  var lignes = form.querySelectorAll('#evs-doc-liste .evs-doc');
  for (var i = 0; i < lignes.length; i++) {
    var l = lignes[i], nom = l.querySelector('.doc-nom').value.trim();
    var rempli = l.dataset.did || l.querySelector('.doc-consigne').value.trim() || (l.querySelector('.doc-fichier').files || []).length;
    if (!nom && rempli) { l.querySelector('.doc-nom').focus(); return 'Document demandé ' + (i + 1) + ' : indiquez son nom (ou retirez-le).'; }
  }
  return '';
}
async function _evtEnregistrerDocs(form, evtId, anciens, nouveau) {
  var lignes = Array.prototype.slice.call(form.querySelectorAll('#evs-doc-liste .evs-doc'));
  var gardes = lignes.map(function (l) { return l.dataset.did; }).filter(Boolean);
  var retires = nouveau ? [] : anciens.filter(function (d) { return d.id && gardes.indexOf(d.id) < 0; }).map(function (d) { return d.id; });
  if (retires.length) {
    var rd = await supabaseClient.from('evenement_documents').delete().in('id', retires);
    if (rd.error) throw rd.error;
  }
  for (var i = 0; i < lignes.length; i++) {
    var l = lignes[i], nom = l.querySelector('.doc-nom').value.trim();
    if (!nom) continue;
    var v = { nom: nom, consigne: l.querySelector('.doc-consigne').value.trim(), ordre: i + 1,
              modele_chemin: l.dataset.modele || null, modele_nom: l.dataset.modeleNom || null };
    var sans = l.querySelector('.doc-sans-modele');
    if (sans && sans.checked) { v.modele_chemin = null; v.modele_nom = null; }
    var f = (l.querySelector('.doc-fichier').files || [])[0];
    if (f) { v.modele_chemin = await EvtPieces.envoyer('modeles/' + evtId, f); v.modele_nom = f.name; }
    var r = l.dataset.did && !nouveau
      ? await supabaseClient.from('evenement_documents').update(v).eq('id', l.dataset.did)
      : await supabaseClient.from('evenement_documents').insert(Object.assign({ evenement_id: evtId }, v));
    if (r.error) throw r.error;
  }
}
