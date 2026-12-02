// js/evenements-staff.js
// Onglet « Événements » de l'interface des agents (Réservations).
//   Événements : liste, inscrits (consultation et export pour toute l'équipe) ;
//                création, modification, publication, annulation, retrait d'un inscrit (responsables).
//   Règlement et liens (responsables) : dépôt du règlement de fonctionnement en PDF, liens utiles de l'espace usager.
'use strict';

var _evtOnglet = 'evenements', _evtOuvert = null, _evtPasses = false;

function _evtEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function _evtResp() { return typeof window === 'undefined' || window.HP_RESPONSABLE !== false; }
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
  var resp = _evtResp();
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
async function _evtRenderListe(corps) {
  corps.innerHTML = '<p class="evs-note">Chargement…</p>';
  var r = await supabaseClient.from('evenements').select('*').order('debut', { ascending: !_evtPasses });
  if (r.error) { corps.innerHTML = '<p class="evs-note">Les événements apparaîtront une fois la migration « demandes lot 2 » lancée dans Supabase.</p>'; return; }
  var ins = await supabaseClient.from('evenement_inscriptions').select('evenement_id, statut, accompagnants');
  var stats = {};
  (ins.data || []).forEach(function (x) {
    var s = stats[x.evenement_id] || (stats[x.evenement_id] = { pers: 0, insc: 0, att: 0 });
    if (x.statut === 'inscrit') { s.insc++; s.pers += 1 + x.accompagnants; } else if (x.statut === 'attente') s.att++;
  });
  var maintenant = new Date();
  var evts = (r.data || []).filter(function (e) { var fini = new Date(e.fin || e.debut) < maintenant; return _evtPasses ? fini : !fini; });
  var resp = _evtResp();
  corps.innerHTML = '<div class="evs-barre">'
    + '<div class="evs-filtre"><button type="button" data-p="0" aria-pressed="' + !_evtPasses + '">À venir</button><button type="button" data-p="1" aria-pressed="' + _evtPasses + '">Passés</button></div>'
    + (resp ? '<button type="button" class="evs-btn-pri" id="evs-nouveau">＋ Nouvel événement</button>' : '')
    + '</div>'
    + (evts.length ? '' : '<div class="evs-vide"><b>' + (_evtPasses ? 'Aucun événement passé' : 'Aucun événement à venir') + '</b>'
        + '<span class="evs-note">' + (_evtPasses ? 'Les événements terminés apparaîtront ici.' : resp ? 'Handiplongée, atelier, sortie : créez-le, puis publiez-le pour que les usagers puissent s\x27inscrire depuis leur espace.' : 'Les responsables créent les événements ; ils apparaîtront ici avec leurs inscrits.') + '</span>'
        + (resp && !_evtPasses ? '<button type="button" class="evs-btn-pri" id="evs-nouveau-vide">＋ Créer un événement</button>' : '') + '</div>')
    + '<div class="evs-mise"' + (evts.length ? '' : ' hidden') + '>'
    +   '<div class="evs-liste">' + (evts.length ? evts.map(function (e) {
          var s = stats[e.id] || { pers: 0, insc: 0, att: 0 };
          var etat = e.annule ? '<span class="evs-chip ko">Annulé</span>' : !e.publie ? '<span class="evs-chip gris">Brouillon</span>' : '<span class="evs-chip ok">Publié</span>';
          return '<button type="button" class="evs-ligne' + (_evtOuvert === e.id ? ' on' : '') + '" data-id="' + e.id + '">'
            + '<b>' + _evtEsc(e.titre) + '</b>' + etat
            + '<span class="evs-sous">' + _evtEsc(_evtQuand(e)) + '</span>'
            + '<span class="evs-sous">' + s.pers + (e.places ? ' / ' + e.places : '') + ' place' + (s.pers > 1 ? 's' : '') + ' · ' + s.insc + ' inscription' + (s.insc > 1 ? 's' : '') + (s.att ? ' · ' + s.att + ' en attente' : '') + '</span></button>';
        }).join('') : '<p class="evs-note">' + (_evtPasses ? 'Aucun événement passé.' : 'Aucun événement à venir.' + (resp ? ' Créez-en un avec « Nouvel événement ».' : '')) + '</p>') + '</div>'
    +   '<div class="evs-detail" id="evs-detail"></div>'
    + '</div>';
  corps.querySelectorAll('.evs-filtre button').forEach(function (b) { b.addEventListener('click', function () { _evtPasses = b.dataset.p === '1'; _evtOuvert = null; _evtRenderListe(corps); }); });
  var bNouv = document.getElementById('evs-nouveau');
  var nouvelle = function () { _evtOuvert = null; var mise = corps.querySelector('.evs-mise'), vide = corps.querySelector('.evs-vide'); if (mise) { mise.hidden = false; mise.classList.toggle('vide', !evts.length); } if (vide) vide.hidden = true; _evtRenderFiche(corps, null); };
  if (bNouv) bNouv.addEventListener('click', nouvelle);
  var bNouvV = document.getElementById('evs-nouveau-vide');
  if (bNouvV) bNouvV.addEventListener('click', nouvelle);
  corps.querySelectorAll('.evs-ligne').forEach(function (b) {
    b.addEventListener('click', function () { _evtOuvert = b.dataset.id; corps.querySelectorAll('.evs-ligne').forEach(function (x) { x.classList.toggle('on', x === b); }); _evtRenderFiche(corps, (r.data || []).find(function (e) { return e.id === b.dataset.id; })); });
  });
  if (_evtOuvert) { var e0 = (r.data || []).find(function (e) { return e.id === _evtOuvert; }); if (e0) _evtRenderFiche(corps, e0); }
  else document.getElementById('evs-detail').innerHTML = '<p class="evs-note">Choisissez un événement pour voir ses inscrits.</p>';
}

async function _evtRenderFiche(corps, e) {
  var zone = document.getElementById('evs-detail');
  var resp = _evtResp();
  var nouveau = !e;
  e = e || { titre: '', description: '', lieu: 'Handiplage, plage de la Salis', debut: null, fin: null, places: 10, accompagnants_max: 2, date_limite: null, publie: false, annule: false };
  var formulaire = resp
    ? '<form class="evs-form" id="evs-form" novalidate>'
      + '<h3>' + (nouveau ? 'Nouvel événement' : 'Modifier l\'événement') + '</h3>'
      + '<label class="evs-l">Titre<input name="titre" required maxlength="120" value="' + _evtEsc(e.titre) + '" placeholder="ex. Handiplongée"></label>'
      + '<div class="evs-l3"><label class="evs-l">Date<input type="date" name="jour" required value="' + _evtJour(e.debut) + '"></label>'
      +   '<label class="evs-l">Début<input type="time" name="debut" required value="' + _evtHeure(e.debut) + '"></label>'
      +   '<label class="evs-l">Fin (facultatif)<input type="time" name="fin" value="' + _evtHeure(e.fin) + '"></label></div>'
      + '<label class="evs-l">Lieu<input name="lieu" maxlength="160" value="' + _evtEsc(e.lieu) + '"></label>'
      + '<label class="evs-l">Description<textarea name="description" rows="4" placeholder="Programme, ce qu\'il faut apporter, conditions…">' + _evtEsc(e.description) + '</textarea></label>'
      + '<div class="evs-l3"><label class="evs-l">Places (personnes)<input type="number" name="places" min="1" max="999" value="' + (e.places == null ? '' : e.places) + '" placeholder="sans limite"></label>'
      +   '<label class="evs-l">Accompagnants max<input type="number" name="acc" min="0" max="5" value="' + e.accompagnants_max + '"></label>'
      +   '<label class="evs-l">Inscriptions jusqu\'au<input type="date" name="limite" value="' + (e.date_limite || '') + '"></label></div>'
      + '<p class="evs-note">Une place = une personne : l\'usager et chacun de ses accompagnants. Vide : sans limite.</p>'
      + '<label class="evs-case"><input type="checkbox" name="publie"' + (e.publie ? ' checked' : '') + '> Publié : visible par les usagers dans leur case « Événements »</label>'
      + '<p class="evs-erreur" id="evs-erreur" role="alert"></p>'
      + '<div class="evs-acts"><button type="submit" class="evs-btn-pri">' + (nouveau ? 'Créer l\'événement' : 'Enregistrer') + '</button>'
      +   (!nouveau && !e.annule ? '<button type="button" class="evs-btn-ko" id="evs-annuler">Annuler l\'événement</button>' : '')
      +   (!nouveau && e.annule ? '<button type="button" class="evs-btn" id="evs-retablir">Rétablir l\'événement</button>' : '')
      + '</div></form>'
    : '<div class="evs-resume"><h3>' + _evtEsc(e.titre) + '</h3><p>' + _evtEsc(_evtQuand(e)) + (e.lieu ? ' · ' + _evtEsc(e.lieu) : '') + '</p>'
      + (e.description ? '<p>' + _evtEsc(e.description).replace(/\n/g, '<br>') + '</p>' : '') + '</div>';
  zone.innerHTML = formulaire + (nouveau ? '' : '<div id="evs-inscrits"><p class="evs-note">Chargement des inscrits…</p></div>');

  var form = document.getElementById('evs-form');
  if (form) form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var f = form.elements, err = document.getElementById('evs-erreur');
    var debut = _evtVersIso(f.jour.value, f.debut.value), fin = f.fin.value ? _evtVersIso(f.jour.value, f.fin.value) : null;
    if (!f.titre.value.trim() || !debut) { err.textContent = 'Indiquez au moins le titre, la date et l\'heure de début.'; return; }
    if (fin && fin < debut) { err.textContent = 'L\'heure de fin est avant l\'heure de début.'; return; }
    var ligne = { titre: f.titre.value.trim(), description: f.description.value.trim(), lieu: f.lieu.value.trim(), debut: debut, fin: fin,
      places: f.places.value ? Number(f.places.value) : null, accompagnants_max: Number(f.acc.value || 0), date_limite: f.limite.value || null,
      publie: f.publie.checked, updated_at: new Date().toISOString() };
    var r = nouveau ? await supabaseClient.from('evenements').insert(ligne).select('id').single()
                    : await supabaseClient.from('evenements').update(ligne).eq('id', e.id).select('id').single();
    if (r.error) { err.textContent = 'Non enregistré : ' + r.error.message; return; }
    _evtOuvert = r.data.id;
    _evtRenderListe(corps);
  });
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
  if (!nouveau) _evtRenderInscrits(corps, e);
}

async function _evtRenderInscrits(corps, e) {
  var zone = document.getElementById('evs-inscrits');
  var r = await supabaseClient.from('evenement_inscriptions').select('id, statut, accompagnants, created_at, inscriptions(nom, prenom, mail, telephone)')
    .eq('evenement_id', e.id).order('created_at');
  if (r.error) { zone.innerHTML = '<p class="evs-note">Inscrits indisponibles : ' + _evtEsc(r.error.message) + '</p>'; return; }
  var rows = r.data || [], resp = _evtResp();
  var inscrits = rows.filter(function (x) { return x.statut === 'inscrit'; }), attente = rows.filter(function (x) { return x.statut === 'attente'; });
  var pers = inscrits.reduce(function (s, x) { return s + 1 + x.accompagnants; }, 0);
  var tableau = function (liste, rang) {
    return '<table class="evs-table"><thead><tr>' + (rang ? '<th>Rang</th>' : '') + '<th>Nom</th><th>Accomp.</th><th>Téléphone</th><th>E-mail</th><th>Le</th>' + (resp ? '<th></th>' : '') + '</tr></thead><tbody>'
      + liste.map(function (x, i) {
        var u = x.inscriptions || {};
        return '<tr>' + (rang ? '<td>' + (i + 1) + '</td>' : '') + '<td><b>' + _evtEsc((u.nom || '').toUpperCase()) + '</b> ' + _evtEsc(u.prenom || '') + '</td><td>' + x.accompagnants + '</td>'
          + '<td>' + _evtEsc(u.telephone || '') + '</td><td>' + _evtEsc(u.mail || '') + '</td><td>' + new Date(x.created_at).toLocaleDateString('fr-FR') + '</td>'
          + (resp ? '<td><button type="button" class="evs-retirer" data-id="' + x.id + '" aria-label="Retirer ' + _evtEsc(u.prenom || '') + ' ' + _evtEsc(u.nom || '') + '">Retirer</button></td>' : '') + '</tr>';
      }).join('') + '</tbody></table>';
  };
  zone.innerHTML = '<div class="evs-insc-tete"><h3>Inscrits · ' + pers + (e.places ? ' / ' + e.places : '') + ' place' + (pers > 1 ? 's' : '') + '</h3>'
    + (rows.length ? '<button type="button" class="evs-btn" id="evs-export">⬇ Exporter la liste (Excel)</button>' : '') + '</div>'
    + (inscrits.length ? tableau(inscrits, false) : '<p class="evs-note">Personne d\'inscrit pour le moment.</p>')
    + (attente.length ? '<h3>Liste d\'attente · ' + attente.length + '</h3>' + tableau(attente, true) : '');
  zone.querySelectorAll('.evs-retirer').forEach(function (b) {
    b.addEventListener('click', async function () {
      if (!confirm('Retirer cette personne de l\'événement ? Si elle était inscrite, la place passe à la liste d\'attente.')) return;
      b.disabled = true;
      var u = await supabaseClient.from('evenement_inscriptions').update({ statut: 'annule', updated_at: new Date().toISOString() }).eq('id', b.dataset.id);
      if (u.error) { b.disabled = false; alert('Non retiré : ' + u.error.message); return; }
      _evtRenderListe(corps);
    });
  });
  var bExp = document.getElementById('evs-export');
  if (bExp) bExp.addEventListener('click', function () {
    var cel = function (v) { var t = String(v == null ? '' : v); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    var lignes = ['Statut;Rang;Nom;Prénom;Accompagnants;Téléphone;E-mail;Inscrit le'];
    inscrits.concat(attente).forEach(function (x) {
      var u = x.inscriptions || {};
      lignes.push([x.statut === 'inscrit' ? 'Inscrit' : 'Liste d\'attente', x.statut === 'attente' ? attente.indexOf(x) + 1 : '', u.nom, u.prenom, x.accompagnants, u.telephone, u.mail, new Date(x.created_at).toLocaleDateString('fr-FR')].map(cel).join(';'));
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
