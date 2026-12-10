// js/fiches-papier.js — fiches papier de la journée, à imprimer en cas de panne du site
// (onglet Main courante, responsables). Même contenu que « Handiplage - Fiches papier de la journee » :
//   • main courante recto (équipe, ouverture, fermeture, fréquentation et matériel par créneau, relève) ;
//   • main courante verso (journal du jour) ;
//   • une feuille par créneau (réservations, sans réservation, groupes), en paysage (contenu tourné sur une page portrait).
// Les créneaux viennent de la grille horaire de chaque date (slotsDuJour, js/slots.js).
// On choisit une journée ou une période, les fiches à imprimer, et si les feuilles de créneau
// sont pré-remplies avec les réservations connues.
'use strict';

var FP_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
var FP_JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
var FP_MAX_JOURS = 92;

function _fpEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function _fpIso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
// « mardi 13 juillet 2027 »
function _fpDateLongue(iso) {
  var d = new Date(iso + 'T12:00:00');
  return FP_JOURS[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + FP_MOIS[d.getMonth()] + ' ' + d.getFullYear();
}

// Toutes les dates de la période (bornes comprises)
function fpJours(du, au) {
  var out = [];
  if (!du || !au || du > au) return out;
  for (var d = new Date(du + 'T12:00:00'), n = 0; _fpIso(d) <= au && n < 400; d.setDate(d.getDate() + 1), n++) out.push(_fpIso(d));
  return out;
}

// Créneaux d'une date, dans l'ordre de la journée
function _fpCreneaux(iso) {
  return typeof slotsDuJour === 'function' ? slotsDuJour(iso) : (typeof SLOTS !== 'undefined' ? SLOTS.slice() : []);
}

// Horaires de créneau rencontrés sur la période (une case à cocher par horaire), dans l'ordre de la journée
function fpCreneauxPeriode(jours, creneauxDe) {
  creneauxDe = creneauxDe || _fpCreneaux;
  var vus = {}, out = [];
  jours.forEach(function (iso) {
    creneauxDe(iso).forEach(function (s) {
      var cle = s.start + '-' + s.end;
      if (!vus[cle]) { vus[cle] = true; out.push({ cle: cle, start: s.start, end: s.end, label: _fpHeures(s) }); }
    });
  });
  return out.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : (a.end < b.end ? -1 : 1); });
}

// « 8h30 – 10h15 »
function _fpH(t) { var p = String(t).slice(0, 5).split(':'); return Number(p[0]) + 'h' + (p[1] && p[1] !== '00' ? p[1] : ''); }
function _fpHeures(s) { return _fpH(s.start) + ' – ' + _fpH(s.end); }

// Nombre de pages : 1 par main courante (recto ou verso) et par feuille de créneau cochée
function fpNbPages(jours, choix, creneauxDe) {
  creneauxDe = creneauxDe || _fpCreneaux;
  return jours.reduce(function (n, iso) {
    return n + (choix.recto ? 1 : 0) + (choix.verso ? 1 : 0)
      + creneauxDe(iso).filter(function (s) { return choix.creneaux.indexOf(s.start + '-' + s.end) !== -1; }).length;
  }, 0);
}

// Réservations connues de la période, rangées par date puis créneau : { iso: { creneauId: { resa, walkin, groupes } } }
async function _fpChargerReservations(du, au) {
  var r = await supabaseClient.from('reservations')
    .select('date, creneau_id, nom, prenom, accompagnants, type, resa_type, nb_usagers, statut')
    .gte('date', du).lte('date', au).not('statut', 'in', '(annule,suspendu)');
  if (r.error) throw r.error;
  var parDate = {};
  (r.data || []).forEach(function (x) {
    var j = parDate[x.date] = parDate[x.date] || {};
    var c = j[x.creneau_id] = j[x.creneau_id] || { resa: [], walkin: [], groupes: [] };
    if (x.resa_type === 'groupe') c.groupes.push(x);
    else if (x.type === 'walkin') c.walkin.push(x);
    else c.resa.push(x);
  });
  var tri = function (a, b) { return String(a.nom || '').localeCompare(String(b.nom || ''), 'fr') || String(a.prenom || '').localeCompare(String(b.prenom || ''), 'fr'); };
  Object.keys(parDate).forEach(function (d) {
    Object.keys(parDate[d]).forEach(function (c) { var o = parDate[d][c]; o.resa.sort(tri); o.walkin.sort(tri); o.groupes.sort(tri); });
  });
  return parDate;
}

// ── Pages ──
var FP_CASE = '<span class="cb"></span>';

function _fpEnTete(titre, iso, droite) {
  return '<header><img src="' + new URL('logo-handiplage-mot-bleu.svg', location.href).href + '" alt="Handiplage">'
    + '<div class="t"><h1>' + titre + '</h1></div>'
    + '<div class="d">' + (droite || '') + '<span class="date">' + _fpEsc(_fpDateLongue(iso)) + '</span></div></header>';
}

function _fpRecto(iso) {
  var creneaux = _fpCreneaux(iso);
  var lignes = ['Usagers avec réservation', 'Usagers sans réservation', 'Accompagnants', 'Personnes en groupe', 'Accompagnants de groupe'];
  var materiel = ['Tiralo', 'Hippocampe', 'Audioplage', 'Transferts', 'Lève-personne'];
  var vides = '<td></td>'.repeat(creneaux.length + 1);
  var tableau = '<table class="recap"><thead><tr><th></th>' + creneaux.map(function (s) { return '<th>' + _fpEsc(_fpHeures(s)) + '</th>'; }).join('') + '<th class="tot">Total</th></tr></thead><tbody>'
    + '<tr class="sec"><td colspan="' + (creneaux.length + 2) + '">Fréquentation</td></tr>'
    + lignes.map(function (l) { return '<tr><td class="lab">' + l + '</td>' + vides + '</tr>'; }).join('')
    + '<tr class="sec"><td colspan="' + (creneaux.length + 2) + '">Matériel utilisé</td></tr>'
    + materiel.map(function (l) { return '<tr><td class="lab">' + l + '</td>' + vides + '</tr>'; }).join('')
    + '</tbody></table>';
  return '<section class="page portrait">'
    + _fpEnTete('Main courante', iso)
    + '<div class="bloc"><h2>Équipe</h2><table class="grille equipe"><thead><tr><th></th><th>Entretien</th><th>Accueil</th></tr></thead><tbody>'
    +   '<tr><td class="lab">Matin</td><td></td><td></td></tr><tr><td class="lab">Après-midi</td><td></td><td></td></tr></tbody></table></div>'
    + '<div class="bloc"><h2>Ouverture et sécurité</h2>'
    +   '<p class="champ">Plage nettoyée par la ville : ' + FP_CASE + ' Oui ' + FP_CASE + ' Non</p>'
    +   '<p class="champ">Passages de la police : à <span class="tiret l"></span></p>'
    +   '<p class="champ">Signature : <span class="tiret"></span></p></div>'
    + '<div class="bloc"><h2>Fermeture de la plage (si besoin)</h2>'
    +   '<p class="champ">Plage fermée à <span class="tiret c"></span> Réouverture à <span class="tiret c"></span></p>'
    +   '<p class="champ">Motif : ' + FP_CASE + ' Météo défavorable ' + FP_CASE + ' Baignade interdite (pollution, méduses…) ' + FP_CASE + ' Manque de personnel ' + FP_CASE + ' Problème technique ' + FP_CASE + ' Autre : <span class="tiret"></span></p></div>'
    + '<div class="bloc"><h2>Fréquentation et matériel par créneau</h2>' + tableau
    +   '<p class="note">Fréquentation : à recopier depuis les feuilles des créneaux à la fin de chaque créneau.</p></div>'
    + '<div class="bloc releve"><h2>Consignes pour la relève</h2><div class="lignes">' + '<div></div>'.repeat(8) + '</div></div>'
    + '</section>';
}

function _fpVerso(iso) {
  var lignes = '';
  for (var i = 0; i < 30; i++) lignes += '<tr><td></td><td></td><td></td></tr>';
  return '<section class="page portrait">'
    + _fpEnTete('Main courante · journal du jour', iso, '<span class="verso">Verso</span>')
    + '<p class="aide">Tout événement de la journée, avec l\'heure. Exemples : ouverture de la plage, incident, soin, matériel en panne, visite, appel, objet trouvé, fermeture ou réouverture, remarque sur un usager.</p>'
    + '<table class="grille journal"><thead><tr><th class="h">Heure</th><th>Événement ou note</th><th class="p">Prénom</th></tr></thead><tbody>' + lignes + '</tbody></table>'
    + '</section>';
}

function _fpCreneau(iso, s, rang, total, connues) {
  connues = connues || { resa: [], walkin: [], groupes: [] };
  var places = Math.max(Number(s.usagers) || 25, connues.resa.length);
  var sans = Math.max(25, connues.walkin.length);
  var empl = Number(s.groupes) || 10;
  var nbG = Math.max(6, connues.groupes.length + (connues.groupes.length % 2));
  var ligne = function (i, x) {
    return '<tr><td class="n">' + (i + 1) + '</td><td class="nom">' + (x ? _fpEsc(String(x.nom || '').toUpperCase()) : '') + '</td><td>' + (x ? _fpEsc(x.prenom || '') : '') + '</td>'
      + '<td class="acc">' + (x && x.accompagnants ? x.accompagnants : '') + '</td><td></td></tr>';
  };
  var table = function (liste, n) {
    var h = '<table class="grille pers"><thead><tr><th class="n">#</th><th class="nom">Nom</th><th>Prénom</th><th class="acc">Acc.</th><th class="rq">Remarques</th></tr></thead><tbody>';
    for (var i = 0; i < n; i++) h += ligne(i, liste[i]);
    return h + '</tbody></table>';
  };
  var groupe = function (x) {
    return '<td class="nom">' + (x ? _fpEsc(x.nom || '') : '') + '</td><td class="acc"></td><td class="acc">' + (x && x.accompagnants ? x.accompagnants : '') + '</td>'
      + '<td class="acc">' + (x && x.nb_usagers ? x.nb_usagers : '') + '</td><td></td>';
  };
  var gr = '';
  for (var i = 0; i < nbG / 2; i++) gr += '<tr>' + groupe(connues.groupes[i * 2]) + groupe(connues.groupes[i * 2 + 1]) + '</tr>';
  var entete = '<th class="nom">Groupe</th><th class="acc">Pers.</th><th class="acc">Acc.</th><th class="acc">Empl.</th><th>Remarques</th>';
  return '<section class="page paysage"><div class="rot">'
    + _fpEnTete(_fpEsc(_fpHeures(s)) + ' <small>Créneau ' + rang + ' sur ' + total + '</small>', iso, '<span class="hp">Handiplagiste : <span class="tiret"></span></span>')
    + '<div class="cols">'
    +   '<div><h2>Réservations <span>' + (Number(s.usagers) || 25) + ' places</span></h2>' + table(connues.resa, places) + '</div>'
    +   '<div><h2>Sans réservation <span>selon les emplacements libres</span></h2>' + table(connues.walkin, sans) + '</div>'
    + '</div>'
    + '<h2>Groupes <span>' + empl + ' emplacements par créneau</span></h2>'
    + '<table class="grille groupes"><thead><tr>' + entete + entete + '</tr></thead><tbody>' + gr + '</tbody></table>'
    + '<footer><span>Remarques : pas venu·e, arrivé·e à …h…, parti·e à …h…, annulé·e</span><span>Contient des données personnelles : à détruire une fois ressaisi.</span></footer>'
    + '</div></section>';
}

var FP_STYLE = ''
  + '@page{size:A4 portrait;margin:10mm}'
  // Feuilles de créneau « en paysage » : la page reste en portrait (une seule orientation pour toute
  // l'impression, quel que soit le navigateur) et le contenu est tourné d'un quart de tour.
  + '.paysage{position:relative;height:277mm;overflow:hidden}.paysage .rot{position:absolute;top:0;left:0;width:277mm;height:190mm;transform-origin:top left;transform:translateY(277mm) rotate(-90deg)}'
  + '*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",Arial,sans-serif;font-size:9pt;color:#1f2a3d;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
  + '.page{break-after:page}.page:last-child{break-after:auto}'
  + 'header{display:flex;align-items:center;gap:12px;border-bottom:2px solid #05559b;padding-bottom:5px;margin-bottom:8px}'
  + 'header img{height:24px}header .t{flex:1}header h1{margin:0;font-size:14pt;color:#05559b}header h1 small{font-size:9.5pt;color:#5b6576;font-weight:600;margin-left:6px}'
  + 'header .d{text-align:right;display:flex;flex-direction:column;gap:2px;font-size:9.5pt}header .date{font-weight:700}header .date::first-letter{text-transform:uppercase}'
  + 'header .verso{font-size:8pt;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:#5b6576}'
  + 'h2{font-size:8.5pt;text-transform:uppercase;letter-spacing:.06em;color:#05559b;margin:0 0 5px}h2 span{text-transform:none;letter-spacing:0;color:#5b6576;font-weight:600}'
  + '.bloc{border:1px solid #c9d3df;border-radius:6px;padding:7px 9px;margin-bottom:7px;break-inside:avoid}'
  + 'table{width:100%;border-collapse:collapse}'
  + '.grille th,.grille td{border:1px solid #9aa7b8;padding:0 4px;height:7mm;text-align:left;vertical-align:middle}.grille th{background:#eaf1f8;color:#05559b;font-size:7.5pt;text-transform:uppercase;height:5.5mm}'
  + '.grille td.lab{font-weight:700;width:22%;font-size:9pt}'
  + '.recap th,.recap td{border:1px solid #9aa7b8;padding:0 3px;height:6.2mm;text-align:center;font-size:8pt}'
  + '.recap thead th{background:#05559b;color:#fff}.recap thead th:first-child{background:#fff;border:none}.recap td.lab{text-align:left;font-weight:600;width:26%}'
  + '.recap .tot{background:#f1f5fa;font-weight:800}.recap thead .tot{background:#043f73}.recap tr.sec td{background:#eaf1f8;color:#05559b;font-weight:800;font-size:7pt;text-transform:uppercase;letter-spacing:.06em;text-align:left;height:4.5mm}'
  + '.champ{margin:4px 0;line-height:1.9}.cb{display:inline-block;width:3.2mm;height:3.2mm;border:1.2px solid #1f2a3d;border-radius:1px;vertical-align:-1px;margin:0 2px 0 6px}'
  + '.tiret{display:inline-block;min-width:55mm;border-bottom:1px solid #1f2a3d;height:4mm;vertical-align:-1px}.tiret.c{min-width:22mm}.tiret.l{min-width:90mm}'
  + '.note,.aide{font-size:8pt;color:#5b6576;margin:4px 0 0}.aide{margin:0 0 6px}'
  + '.releve .lignes div{border-bottom:1px solid #9aa7b8;height:7mm}'
  + '.journal td{height:7.6mm}.journal .h{width:18mm}.journal .p{width:32mm}'
  + '.paysage .cols{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px}'
  + '.pers th,.pers td{height:5mm;font-size:8pt;padding:0 3px}.pers th{height:4.6mm}.pers .n{width:7mm;text-align:center;color:#5b6576}.pers .nom{width:30%}.pers .acc{width:9mm;text-align:center}.pers .rq{width:34%}'
  + '.groupes th,.groupes td{height:5.4mm;font-size:8pt}.groupes .nom{width:17%}.groupes .acc{width:5%;text-align:center}'
  + '.paysage footer{display:flex;justify-content:space-between;margin-top:4px;font-size:7.5pt;color:#5b6576}';

function fpImprimer(jours, choix, connues) {
  var pages = '';
  jours.forEach(function (iso) {
    if (choix.recto) pages += _fpRecto(iso);
    if (choix.verso) pages += _fpVerso(iso);
    var cr = _fpCreneaux(iso);
    cr.forEach(function (s, i) {
      if (choix.creneaux.indexOf(s.start + '-' + s.end) === -1) return;
      pages += _fpCreneau(iso, s, i + 1, cr.length, connues && connues[iso] && connues[iso][s.id]);
    });
  });
  var titre = 'Fiches papier — ' + (jours.length === 1 ? _fpDateLongue(jours[0]) : 'du ' + _fpDateLongue(jours[0]) + ' au ' + _fpDateLongue(jours[jours.length - 1]));
  var html = '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>' + _fpEsc(titre) + '</title><style>' + FP_STYLE + '</style></head><body>' + pages + '</body></html>';
  var old = document.getElementById('fp-print-frame');
  if (old) old.remove();
  var f = document.createElement('iframe');
  f.id = 'fp-print-frame';
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(f);
  var doc = f.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  var go = function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { alert('Impression impossible : ' + e.message); } };
  var img = doc.querySelector('header img');
  if (img && !img.complete) { img.onload = img.onerror = function () { setTimeout(go, 50); }; }
  else setTimeout(go, 100);
}

// ── Fenêtre de choix ──
function fpOuvrir(dateParDefaut) {
  var old = document.getElementById('fp-dlg');
  if (old) old.remove();
  var date = dateParDefaut || _fpIso(new Date());
  var dlg = document.createElement('dialog');
  dlg.id = 'fp-dlg';
  dlg.className = 'mc-ferme-dlg mc-export-dlg fp-dlg';
  dlg.setAttribute('aria-labelledby', 'fp-t');
  dlg.innerHTML = '<form method="dialog" class="mc-fd">'
    + '<h2 id="fp-t" class="mc-ex-t">Fiches papier (en cas de panne)</h2>'
    + '<p class="fp-sous">À imprimer par précaution : si le site ne fonctionne plus, l\'équipe continue sur papier et ressaisit ensuite.</p>'
    + '<fieldset class="fp-groupe"><legend>Dates</legend>'
    +   '<div class="fp-dates"><label>Du <input type="date" id="fp-du" value="' + date + '"></label>'
    +   '<label>au <input type="date" id="fp-au" value="' + date + '"></label></div>'
    +   '<div class="fp-raccourcis"><button type="button" class="fp-chip" data-p="jour">Ce jour</button><button type="button" class="fp-chip" data-p="semaine">7 jours</button><button type="button" class="fp-chip" data-p="mois">Fin du mois</button></div>'
    + '</fieldset>'
    + '<fieldset class="fp-groupe"><legend>Fiches à imprimer</legend>'
    +   '<label class="fp-case"><input type="checkbox" id="fp-recto" checked><span><b>Main courante</b> <small>équipe, ouverture, fermeture, fréquentation</small></span></label>'
    +   '<label class="fp-case"><input type="checkbox" id="fp-verso" checked><span><b>Journal du jour</b> <small>verso de la main courante</small></span></label>'
    +   '<div class="fp-sous-titre">Feuilles de créneau <button type="button" class="fp-lien" id="fp-tous">tout cocher</button></div>'
    +   '<div class="fp-creneaux" id="fp-creneaux"></div>'
    + '</fieldset>'
    + '<label class="fp-case fp-prerempli"><input type="checkbox" id="fp-pre"><span><b>Pré-remplir avec les réservations</b> <small>noms déjà connus sur les feuilles de créneau ; sinon feuilles vierges</small></span></label>'
    + '<p class="mc-ex-nb" id="fp-nb" aria-live="polite"></p>'
    + '<div class="mc-fd-acts">'
    +   '<button type="button" class="mc-btn-ghost" id="fp-annuler">Annuler</button>'
    +   '<button type="button" class="mc-btn-primary" id="fp-ok">Imprimer</button>'
    + '</div>'
    + '<p class="mc-fd-err" id="fp-err" role="alert"></p>'
    + '</form>';
  document.body.appendChild(dlg);

  var $ = function (s) { return dlg.querySelector(s); };
  var du = $('#fp-du'), au = $('#fp-au');
  var decoches = {};   // horaires décochés par la personne (gardés quand la période change)

  function choix() {
    return {
      recto: $('#fp-recto').checked, verso: $('#fp-verso').checked,
      creneaux: [].slice.call(dlg.querySelectorAll('#fp-creneaux input:checked')).map(function (i) { return i.value; }),
    };
  }
  function majCreneaux() {
    var jours = fpJours(du.value, au.value).slice(0, FP_MAX_JOURS);
    $('#fp-creneaux').innerHTML = fpCreneauxPeriode(jours).map(function (c) {
      return '<label class="fp-chip-case"><input type="checkbox" value="' + c.cle + '"' + (decoches[c.cle] ? '' : ' checked') + '><span>' + _fpEsc(c.label) + '</span></label>';
    }).join('') || '<span class="fp-vide">Aucun créneau sur ces dates.</span>';
    majNb();
  }
  function majNb() {
    var nb = $('#fp-nb'), ok = $('#fp-ok');
    var jours = fpJours(du.value, au.value);
    if (!du.value || !au.value || du.value > au.value) { nb.textContent = 'La date de début doit précéder la date de fin.'; ok.disabled = true; return; }
    if (jours.length > FP_MAX_JOURS) { nb.textContent = 'Période trop longue : ' + FP_MAX_JOURS + ' jours au plus.'; ok.disabled = true; return; }
    var n = fpNbPages(jours, choix());
    ok.disabled = !n;
    nb.textContent = n ? jours.length + ' jour' + (jours.length > 1 ? 's' : '') + ' · ' + n + ' page' + (n > 1 ? 's' : '') + ' à imprimer' : 'Cochez au moins une fiche.';
  }

  du.addEventListener('change', function () { if (au.value < du.value) au.value = du.value; majCreneaux(); });
  au.addEventListener('change', majCreneaux);
  dlg.addEventListener('change', function (e) {
    if (e.target.closest('#fp-creneaux')) decoches[e.target.value] = !e.target.checked;
    majNb();
  });
  dlg.querySelectorAll('.fp-chip[data-p]').forEach(function (b) {
    b.addEventListener('click', function () {
      var d = new Date((du.value || date) + 'T12:00:00');
      if (b.dataset.p === 'jour') au.value = du.value;
      else if (b.dataset.p === 'semaine') { d.setDate(d.getDate() + 6); au.value = _fpIso(d); }
      else au.value = _fpIso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
      majCreneaux();
    });
  });
  $('#fp-tous').addEventListener('click', function () {
    var cases = dlg.querySelectorAll('#fp-creneaux input');
    var tout = [].every.call(cases, function (i) { return i.checked; });
    cases.forEach(function (i) { i.checked = !tout; decoches[i.value] = tout; });
    $('#fp-tous').textContent = tout ? 'tout cocher' : 'tout décocher';
    majNb();
  });

  var fermer = function () { if (dlg.open) dlg.close(); dlg.remove(); };
  $('#fp-annuler').addEventListener('click', fermer);
  dlg.addEventListener('cancel', function (e) { e.preventDefault(); fermer(); });
  $('#fp-ok').addEventListener('click', async function () {
    var ok = $('#fp-ok'), err = $('#fp-err');
    err.textContent = '';
    var jours = fpJours(du.value, au.value), c = choix();
    var connues = null;
    if ($('#fp-pre').checked && c.creneaux.length) {
      ok.disabled = true; ok.textContent = 'Préparation…';
      try { connues = await _fpChargerReservations(du.value, au.value); }
      catch (e) { ok.disabled = false; ok.textContent = 'Imprimer'; err.textContent = 'Réservations introuvables : ' + (e.message || e); return; }
    }
    fermer();
    fpImprimer(jours, c, connues);
  });

  majCreneaux();
  dlg.showModal();
}

if (typeof module !== 'undefined') module.exports = { fpJours: fpJours, fpCreneauxPeriode: fpCreneauxPeriode, fpNbPages: fpNbPages };
