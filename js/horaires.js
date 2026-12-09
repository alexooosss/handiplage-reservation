// js/horaires.js — onglet « Plans et horaires », partie Horaires (droit « Plans »)
// Grilles horaires : créneaux de la plage (avec leurs places) et, si besoin, horaires de l'équipe
// (droit « Réglages »). Fonctionne comme les plans : une grille par défaut + des grilles programmées.
'use strict';

var _horEtat = { grilles: [], progs: [], creneaux: [] };

function _peutEquipe() { return typeof hpDroit !== 'function' || hpDroit('reglages'); }

function _creneauxDe(g) {
  var cat = {};
  _horEtat.creneaux.forEach(function(c) { cat[c.id] = c; });
  return (g.creneaux || []).map(function(e) {
    var c = cat[e.creneau_id];
    return c ? { id: c.id, debut: String(c.heure_debut).slice(0, 5), fin: String(c.heure_fin).slice(0, 5), usagers: Number(e.usagers), groupes: Number(e.groupes) } : null;
  }).filter(Boolean).sort(function(a, b) { return a.debut < b.debut ? -1 : 1; });
}

function _resumeGrille(g) {
  var l = _creneauxDe(g);
  if (!l.length) return 'Aucun créneau';
  return hFr(l[0].debut) + ' → ' + hFr(l[l.length - 1].fin) + ' · ' + l.length + ' créneau' + (l.length > 1 ? 'x' : '');
}

function _equipeResume(eq) {
  if (!eq) return 'Équipe : horaires habituels';
  if (eq.mode === 'journee') {
    return 'Équipe en journée entière : ' + (eq.J ? hFr(eq.J.debut) + '–' + hFr(eq.J.fin) : '') + ' · ' + (eq.min || '?') + ' handiplagiste' + (eq.min > 1 ? 's' : '') + ' minimum par jour'
      + ' · ' + (eq.jours_semaine || 5) + ' jours par semaine, repos par ' + (eq.repos_suite || 2)
      + (eq.AD ? ' · Administratif ' + hFr(eq.AD.debut) + '–' + hFr(eq.AD.fin) : '');
  }
  return 'Équipe : ' + ['M', 'AM', 'CP', 'AD'].filter(function(k) { return eq[k]; }).map(function(k) {
    return EQUIPE_LIBELLES[k] + ' ' + hFr(eq[k].debut) + '–' + hFr(eq[k].fin);
  }).join(' · ');
}

async function renderHorairesView(container) {
  container.innerHTML = '<div class="pl-wrap">' + _ongletsPlansHtml('horaires') + '<p class="pl-chargement">Chargement des horaires…</p></div>';
  _brancherOngletsPlans(container);
  try {
    var r = await Promise.all([listerGrilles(), listerProgGrilles(), listerCreneaux()]);
    _horEtat.grilles = r[0]; _horEtat.progs = r[1]; _horEtat.creneaux = r[2];
  } catch (e) {
    container.querySelector('.pl-chargement').outerHTML = '<p class="pl-err">'
      + (/grilles|schema cache|does not exist/i.test(e.message || '') ? 'La base n\'est pas encore prête : le script <b>supabase/migration-horaires.sql</b> est à exécuter dans Supabase.' : 'Chargement impossible : ' + _escP(e.message || e))
      + '</p>';
    return;
  }
  _dessinerHoraires(container);
}

async function _rechargerHoraires(container) {
  try {
    var r = await Promise.all([listerGrilles(), listerProgGrilles(), listerCreneaux()]);
    _horEtat.grilles = r[0]; _horEtat.progs = r[1]; _horEtat.creneaux = r[2];
  } catch (e) { /* état précédent */ }
  // Le reste du site (plage, planning, main courante) suit tout de suite
  if (typeof chargerHoraires === 'function') await chargerHoraires();
  _dessinerHoraires(container);
}

function _dessinerHoraires(container) {
  var grilles = _horEtat.grilles, progs = _horEtat.progs, auj = _dateLocaleISO();
  var duJour = grillePourDate(grilles, progs, auj);
  var suite = null;
  for (var i = 1; i <= 366 && !suite; i++) {
    var dd = _ajouterJours(auj, i), gg = grillePourDate(grilles, progs, dd);
    if ((gg && gg.id) !== (duJour && duJour.id)) suite = { date: dd, grille: gg };
  }
  var progsAVenir = progs.filter(function(g) { return g.date_fin >= auj; });

  var h = '<div class="pl-wrap">' + _ongletsPlansHtml('horaires')
    + '<p class="pl-sub">Les créneaux de la plage et leurs places, pour les usagers, les groupes et l\'équipe. Toute la saison se règle à l\'avance : une grille par défaut, et des grilles programmées sur des dates (septembre, journées particulières…).</p>'
    + '<div class="pl-now"><span class="pl-dot" aria-hidden="true"></span><p><b>En service aujourd\'hui : ' + _escP(duJour ? duJour.nom : 'horaires d\'été') + '</b>'
    + (duJour ? ' <span class="hor-now-res">' + _escP(_resumeGrille(duJour)) + '</span>' : '') + '<br><small>'
    + (suite ? 'À partir du ' + _dateFr(suite.date, { weekday: 'long', day: 'numeric', month: 'long' }) + ' : « ' + _escP(suite.grille ? suite.grille.nom : 'horaires d\'été') + ' ».' : 'Aucun changement programmé.')
    + '</small></p></div>'
    + '<div class="pl-grid hor-grid">';

  grilles.forEach(function(g) {
    var mesProgs = progsAVenir.filter(function(p) { return p.grille_id === g.id; });
    var tags = '';
    if (duJour && duJour.id === g.id) tags += '<span class="pl-tag pl-t-on">En service</span>';
    if (g.par_defaut) tags += '<span class="pl-tag pl-t-def">Grille par défaut</span>';
    if (g.equipe) tags += '<span class="pl-tag hor-t-eq">Horaires d\'équipe</span>';
    mesProgs.forEach(function(p) { tags += '<span class="pl-tag pl-t-prog">' + _periodeFr(p) + '</span>'; });
    var lignes = _creneauxDe(g).map(function(c) {
      return '<li><b>' + hFr(c.debut) + ' – ' + hFr(c.fin) + '</b><span>' + c.usagers + ' place' + (c.usagers > 1 ? 's' : '') + ' · ' + c.groupes + ' empl. groupes</span></li>';
    }).join('');
    var verrou = g.equipe && !_peutEquipe();
    h += '<article class="pl-card hor-card' + (duJour && duJour.id === g.id ? ' pl-actif' : '') + '">'
      + '<div class="pl-bd"><h2><i class="pl-pastille" style="background:' + _couleurPlan(grilles, g) + '"></i>' + _escP(g.nom) + '</h2>'
      + (tags ? '<div class="pl-tags">' + tags + '</div>' : '')
      + '<ul class="hor-cr">' + lignes + '</ul>'
      + '<p class="pl-meta">' + _escP(_equipeResume(g.equipe)) + '</p>'
      + (g.description ? '<p class="pl-desc">' + _escP(g.description) + '</p>' : '')
      + '</div>'
      + '<div class="pl-acts">'
      + '<button type="button" class="pl-btn pl-btn-pri" data-h="modifier" data-id="' + g.id + '">Modifier</button>'
      + '<button type="button" class="pl-btn pl-btn-out" data-h="utiliser" data-id="' + g.id + '"' + (verrou ? ' disabled title="Grille avec horaires d&#39;équipe : droit « Réglages » nécessaire"' : '') + '>Utiliser…</button>'
      + '<button type="button" class="pl-btn" data-h="dupliquer" data-id="' + g.id + '">Dupliquer</button>'
      + (g.par_defaut || verrou ? '' : '<button type="button" class="pl-btn pl-btn-del" data-h="supprimer" data-id="' + g.id + '" aria-label="Supprimer « ' + _escP(g.nom) + ' »">Supprimer</button>')
      + '</div></article>';
  });
  h += '<button type="button" class="pl-nouveau" id="hor-nouveau"><span class="pl-nouveau-plus" aria-hidden="true">+</span>Nouvelle grille<small>vide ou à partir d\'une grille existante</small></button>';
  h += '</div>';

  // Frise des 4 prochains mois
  var total = 121;
  var pos = function(iso) { return Math.max(0, Math.min(100, (new Date(iso + 'T12:00:00') - new Date(auj + 'T12:00:00')) / 864e5 / total * 100)); };
  var segs = '', courant, debutSeg = auj, premier = true;
  for (var j = 0; j <= total; j++) {
    var d = _ajouterJours(auj, j), g2 = j < total ? grillePourDate(grilles, progs, d) : { id: '__fin' };
    if (premier) { courant = g2; debutSeg = d; premier = false; continue; }
    if ((g2 && g2.id) !== (courant && courant.id)) {
      var gauche = pos(debutSeg), larg = pos(d) - gauche, nomSeg = courant ? courant.nom : 'Été';
      segs += '<div class="pl-seg" style="background:' + _couleurPlan(grilles, courant) + ';left:' + gauche + '%;width:' + larg + '%" title="' + _escP(nomSeg + ' : ' + _dateFr(debutSeg) + ' → ' + _dateFr(_ajouterJours(d, -1))) + '">' + (larg > 9 ? _escP(nomSeg) : '') + '</div>';
      courant = g2; debutSeg = d;
    }
  }
  var mois = '';
  for (var m = 0; m < 5; m++) {
    var dm = new Date(auj + 'T12:00:00'); dm.setMonth(dm.getMonth() + m, 1);
    var iso = _dateLocaleISO(dm);
    if (iso >= auj && pos(iso) > 9 && pos(iso) < 100) mois += '<span style="left:' + pos(iso) + '%">' + dm.toLocaleDateString('fr-FR', { month: 'short' }) + '</span>';
  }
  h += '<section class="pl-cal"><div class="pl-cal-hd"><h2>Programmation</h2><button type="button" class="pl-btn pl-btn-out" id="hor-prog-new">+ Programmer une grille</button></div>'
    + '<div class="pl-tl" aria-hidden="true">' + segs + '</div><div class="pl-mois" aria-hidden="true"><span style="left:0">Aujourd\'hui</span>' + mois + '</div>'
    + (progsAVenir.length
      ? '<ul class="pl-progs">' + progsAVenir.map(function(p) {
          var gp = grilles.find(function(x) { return x.id === p.grille_id; });
          var verrou = gp && gp.equipe && !_peutEquipe();
          return '<li><span><i class="pl-pastille" style="background:' + _couleurPlan(grilles, gp) + '"></i><b>' + _periodeFr(p) + '</b> : ' + _escP(gp ? gp.nom : '?') + '</span>'
            + (verrou ? '' : '<button type="button" class="pl-btn pl-btn-del" data-h="retirer" data-id="' + p.id + '">Retirer</button>') + '</li>';
        }).join('') + '</ul>'
      : '<p class="pl-vide">Aucune programmation : la grille par défaut s\'applique tous les jours.</p>')
    + '<p class="pl-note">Si deux programmations se chevauchent, la plus courte l\'emporte. Une grille ne peut pas retirer un créneau qui a déjà des réservations : la liste des réservations concernées s\'affiche.</p>'
    + '</section></div>';

  container.innerHTML = h;
  _brancherOngletsPlans(container);
  container.querySelectorAll('[data-h]').forEach(function(b) {
    b.addEventListener('click', function() { _actionGrille(container, b.dataset.h, b.dataset.id); });
  });
  container.querySelector('#hor-nouveau').addEventListener('click', function() { _dialogNouvelleGrille(container); });
  container.querySelector('#hor-prog-new').addEventListener('click', function() { _dialogUtiliserGrille(container, null, 'dates'); });
}

function _etatActuel() { return { grilles: _horEtat.grilles, progs: _horEtat.progs }; }

// Liste lisible des réservations qui bloquent un changement
function _conflitsHtml(cf) {
  var total = cf.reduce(function(s, x) { return s + x.nb; }, 0);
  return '<b>Changement impossible : ' + total + ' réservation' + (total > 1 ? 's' : '') + ' sur des créneaux qui disparaîtraient.</b>'
    + '<ul class="hor-conflits">' + cf.slice(0, 12).map(function(x) {
      return '<li>' + _escP(_dateFr(x.date, { weekday: 'short', day: 'numeric', month: 'short' })) + ' · ' + _escP(x.label) + ' : ' + x.nb + ' réservation' + (x.nb > 1 ? 's' : '') + '</li>';
    }).join('') + (cf.length > 12 ? '<li>… et ' + (cf.length - 12) + (cf.length - 12 > 1 ? ' autres créneaux' : ' autre créneau') + '</li>' : '') + '</ul>'
    + 'Déplacez ou annulez ces réservations, ou choisissez d\'autres dates.';
}

// Vérifie un changement ; renvoie true s'il est possible (sinon affiche les conflits dans errEl)
async function _verifierChangement(apres, errEl) {
  var cf = await conflitsChangement(_etatActuel(), apres, _dateLocaleISO());
  if (!cf.length) return true;
  if (errEl) errEl.innerHTML = _conflitsHtml(cf);
  else alert(_conflitsHtml(cf).replace(/<li>/g, '\n• ').replace(/<[^>]+>/g, ''));
  return false;
}

// Les créneaux du jour ont changé : prévenir que les autres appareils doivent recharger
function _messageAujourdhui(avant, apres) {
  var a = avant ? JSON.stringify(avant.creneaux) : '', b = apres ? JSON.stringify(apres.creneaux) : '';
  if (a !== b) alert('Les créneaux d\'aujourd\'hui ont changé.\n\nSur les autres tablettes et téléphones, rechargez la page pour voir les nouveaux créneaux.');
}

async function _actionGrille(container, a, id) {
  var g = _horEtat.grilles.find(function(x) { return x.id === id; });
  var auj = _dateLocaleISO();
  try {
    if (a === 'modifier') _editeurGrille(container, g);
    else if (a === 'utiliser') _dialogUtiliserGrille(container, g, 'defaut');
    else if (a === 'dupliquer') {
      var nom = prompt('Nom de la copie :', g.nom + ' (copie)');
      if (!nom || !nom.trim()) return;
      var avecEquipe = g.equipe && _peutEquipe();
      await creerGrille({ nom: nom.trim().slice(0, 80), description: g.description, creneaux: g.creneaux, equipe: avecEquipe ? g.equipe : null });
      if (g.equipe && !avecEquipe) alert('Copie créée sans les horaires de l\'équipe (droit « Réglages » nécessaire).');
      await _rechargerHoraires(container);
    } else if (a === 'supprimer') {
      var enService = grillePourDate(_horEtat.grilles, _horEtat.progs, auj);
      if (enService && enService.id === id) { alert('Cette grille est en service aujourd\'hui : elle ne peut pas être supprimée.'); return; }
      var apres = { grilles: _horEtat.grilles.filter(function(x) { return x.id !== id; }), progs: _horEtat.progs.filter(function(p) { return p.grille_id !== id; }) };
      if (!(await _verifierChangement(apres))) return;
      var n = _horEtat.progs.filter(function(p) { return p.grille_id === id; }).length;
      if (!confirm('Supprimer la grille « ' + g.nom + ' » ?' + (n > 1 ? '\n\nSes ' + n + ' programmations seront aussi retirées.' : n ? '\n\nSa programmation sera aussi retirée.' : '') + '\n\nLes réservations passées gardent leurs horaires.')) return;
      await supprimerGrille(id);
      await _rechargerHoraires(container);
    } else if (a === 'retirer') {
      var p = _horEtat.progs.find(function(x) { return x.id === id; });
      var apres2 = { grilles: _horEtat.grilles, progs: _horEtat.progs.filter(function(x) { return x.id !== id; }) };
      if (!(await _verifierChangement(apres2))) return;
      if (!confirm('Retirer cette programmation (' + _periodeFr(p) + ') ?')) return;
      var avant = grillePourDate(_horEtat.grilles, _horEtat.progs, auj);
      await retirerProgGrille(id);
      _messageAujourdhui(avant, grillePourDate(apres2.grilles, apres2.progs, auj));
      await _rechargerHoraires(container);
    }
  } catch (e) {
    alert('Action impossible : ' + (e.message || e));
  }
}

function _dialogNouvelleGrille(container) {
  var grilles = _horEtat.grilles;
  var defaut = grilles.find(function(g) { return g.par_defaut; }) || grilles[0];
  var d = _dialogBase('Nouvelle grille',
    '<label class="pl-f">Nom<input id="hor-nn" maxlength="80" placeholder="Ex. Septembre, Journée handisport"></label>'
    + '<div class="pl-f">Point de départ<div class="cap-chips pl-modes" role="radiogroup" aria-label="Point de départ">'
    +   '<label class="cap-chip"><input type="radio" name="hor-dep" value="copie" checked><span>Copie d\'une grille</span></label>'
    +   '<label class="cap-chip"><input type="radio" name="hor-dep" value="vide"><span>Grille vide</span></label>'
    + '</div></div>'
    + '<label class="pl-f" id="hor-src-l">Grille à copier<select id="hor-src">'
    +   grilles.map(function(g) { return '<option value="' + g.id + '"' + (defaut && g.id === defaut.id ? ' selected' : '') + '>' + _escP(g.nom) + '</option>'; }).join('')
    + '</select></label>',
    'Continuer');
  var q = function(s) { return d.dlg.querySelector(s); };
  d.dlg.addEventListener('change', function() { q('#hor-src-l').hidden = q('input[name="hor-dep"]:checked').value === 'vide' || !grilles.length; });
  setTimeout(function() { q('#hor-nn').focus(); }, 0);
  d.ok.addEventListener('click', function() {
    var nom = q('#hor-nn').value.trim();
    if (!nom) { d.err.textContent = 'Donnez un nom à la grille.'; q('#hor-nn').focus(); return; }
    var src = q('input[name="hor-dep"]:checked').value === 'vide' ? null : grilles.find(function(g) { return g.id === q('#hor-src').value; });
    d.fermer();
    _editeurGrille(container, {
      id: null, nom: nom, description: null,
      creneaux: src ? JSON.parse(JSON.stringify(src.creneaux)) : [],
      equipe: src && src.equipe && _peutEquipe() ? JSON.parse(JSON.stringify(src.equipe)) : null,
    });
  });
  q('#hor-nn').addEventListener('keydown', function(ev) { if (ev.key === 'Enter') { ev.preventDefault(); d.ok.click(); } });
}

// ── Éditeur d'une grille : créneaux (début, fin, places) + horaires de l'équipe ──
function _editeurGrille(container, g) {
  var lignes = _creneauxDe(g);
  if (!lignes.length) lignes = [{ debut: '09:00', fin: '10:45', usagers: 25, groupes: 10 }];
  var peutEq = _peutEquipe();
  var eq = g.equipe ? JSON.parse(JSON.stringify(g.equipe)) : null;
  var modeEq = eq && eq.mode === 'journee' ? 'journee' : 'demi';

  var ligneHtml = function(c, i) {
    return '<tr data-i="' + i + '">'
      + '<td><input type="time" step="300" class="hor-deb" value="' + c.debut + '" aria-label="Début du créneau ' + (i + 1) + '"></td>'
      + '<td><input type="time" step="300" class="hor-fin" value="' + c.fin + '" aria-label="Fin du créneau ' + (i + 1) + '"></td>'
      + '<td><input type="number" min="0" max="300" class="hor-us" value="' + c.usagers + '" aria-label="Places usagers du créneau ' + (i + 1) + '"></td>'
      + '<td><input type="number" min="0" max="100" class="hor-gp" value="' + c.groupes + '" aria-label="Emplacements groupes du créneau ' + (i + 1) + '"></td>'
      + '<td><button type="button" class="hor-del" aria-label="Retirer le créneau ' + (i + 1) + '" title="Retirer">✕</button></td></tr>';
  };
  var eqLigne = function(k) {
    var v = (eq && eq[k]) || EQUIPE_BASE[k], pause = k === 'CP' || k === 'AD' || k === 'J';
    var dis = peutEq ? '' : ' disabled';
    return '<tr data-k="' + k + '"><th scope="row">' + EQUIPE_LIBELLES[k] + '</th>'
      + '<td><input type="time" step="300" class="eq-deb" value="' + v.debut + '"' + dis + ' aria-label="' + EQUIPE_LIBELLES[k] + ' : début"></td>'
      + '<td><input type="time" step="300" class="eq-fin" value="' + v.fin + '"' + dis + ' aria-label="' + EQUIPE_LIBELLES[k] + ' : fin"></td>'
      + '<td>' + (pause ? '<input type="time" step="300" class="eq-pd" value="' + (v.pause_debut || '') + '"' + dis + ' aria-label="' + EQUIPE_LIBELLES[k] + ' : début de pause"> → <input type="time" step="300" class="eq-pf" value="' + (v.pause_fin || '') + '"' + dis + ' aria-label="' + EQUIPE_LIBELLES[k] + ' : fin de pause">' : '<span class="hor-muted">—</span>') + '</td>'
      + '<td class="eq-h" aria-live="polite"></td></tr>';
  };

  var d = _dialogBase((g.id ? 'Modifier « ' + _escP(g.nom) + ' »' : 'Nouvelle grille : ' + _escP(g.nom)),
    '<label class="pl-f">Nom<input id="hor-nom" maxlength="80" value="' + _escP(g.nom) + '"></label>'
    + '<label class="pl-f">Description <small>(facultatif)</small><input id="hor-desc" maxlength="300" value="' + _escP(g.description || '') + '"></label>'
    + '<h3 class="hor-h3">Créneaux de la plage</h3>'
    + '<table class="hor-tab"><thead><tr><th>Début</th><th>Fin</th><th>Places usagers</th><th>Empl. groupes</th><th><span class="sr-only">Retirer</span></th></tr></thead><tbody id="hor-lignes"></tbody></table>'
    + '<button type="button" class="pl-btn" id="hor-ajout">+ Ajouter un créneau</button>'
    + '<p class="cap-hint">Places usagers : réservations en ligne. Emplacements groupes : 1 emplacement = 3 personnes. « Places ▾ » dans le Planning reste possible jour par jour.</p>'
    + '<h3 class="hor-h3">Horaires de l\'équipe</h3>'
    + (peutEq ? '' : '<p class="cap-hint hor-verrou">Lecture seule : les horaires de l\'équipe touchent la paie, ils demandent le droit « Réglages ».</p>')
    + '<label class="hor-eq-on"><input type="checkbox" id="hor-eq-on"' + (eq ? ' checked' : '') + (peutEq ? '' : ' disabled') + '> Horaires particuliers pour cette grille <small>(sinon les horaires habituels : Matin 7h20–13h10, Après-midi 13h10–19h…)</small></label>'
    + '<div id="hor-eq"' + (eq ? '' : ' hidden') + '>'
    + '<div class="cap-chips pl-modes" role="radiogroup" aria-label="Organisation de l\'équipe">'
    +   '<label class="cap-chip"><input type="radio" name="hor-eq-mode" value="demi"' + (modeEq === 'demi' ? ' checked' : '') + (peutEq ? '' : ' disabled') + '><span>Demi-journées</span></label>'
    +   '<label class="cap-chip"><input type="radio" name="hor-eq-mode" value="journee"' + (modeEq === 'journee' ? ' checked' : '') + (peutEq ? '' : ' disabled') + '><span>Journée entière</span></label>'
    + '</div>'
    + '<p class="cap-hint" id="hor-eq-mode-aide"></p>'
    + '<table class="hor-tab hor-eq" id="hor-eq-demi"><thead><tr><th></th><th>Début</th><th>Fin</th><th>Pause</th><th>Heures</th></tr></thead><tbody>'
    + ['M', 'AM', 'CP', 'AD'].map(eqLigne).join('') + '</tbody></table>'
    + '<table class="hor-tab hor-eq" id="hor-eq-jour"><thead><tr><th></th><th>Début</th><th>Fin</th><th>Pause</th><th>Heures</th></tr></thead><tbody>'
    + ['J', 'AD'].map(eqLigne).join('') + '</tbody></table>'
    // Règles de génération propres aux mois en journée entière (pas celles des mois classiques)
    + '<div class="hor-regles" id="hor-min-l">'
    +   '<label class="pl-f hor-min">Handiplagistes minimum par jour <input type="number" id="hor-min" min="1" max="30" value="' + ((eq && eq.min) || 4) + '"' + (peutEq ? '' : ' disabled') + '></label>'
    +   '<label class="pl-f hor-min">Journées travaillées par semaine <input type="number" id="hor-jours" min="1" max="7" value="' + ((eq && eq.jours_semaine) || 5) + '"' + (peutEq ? '' : ' disabled') + '></label>'
    +   '<label class="pl-f hor-min">Jours de repos d’affilée <input type="number" id="hor-repos" min="1" max="6" value="' + ((eq && eq.repos_suite) || 2) + '"' + (peutEq ? '' : ' disabled') + '></label>'
    +   '<p class="cap-hint">Pour la génération du Planning : chacun fait ce nombre de journées par semaine, les repos groupés par jours d’affilée, avec un·e chef·fe chaque jour si possible. Seules les absences, repos imposés et présences obligatoires des conditions du mois s’appliquent. Un jour sous le minimum est signalé (renfort au besoin).</p>'
    + '</div>'
    + '</div>'
    + '<p class="cap-hint" id="hor-eq-aide"' + (eq ? '' : ' hidden') + '>Les heures, la paie et la Couverture du Planning suivent ces horaires sur les dates de la grille. Les mois clôturés gardent leurs heures.</p>',
    g.id ? 'Enregistrer' : 'Créer la grille');
  d.dlg.classList.add('hor-dlg');
  var q = function(s) { return d.dlg.querySelector(s); };

  function lire() {
    return Array.prototype.map.call(d.dlg.querySelectorAll('#hor-lignes tr'), function(tr) {
      return { debut: tr.querySelector('.hor-deb').value, fin: tr.querySelector('.hor-fin').value,
        usagers: parseInt(tr.querySelector('.hor-us').value, 10), groupes: parseInt(tr.querySelector('.hor-gp').value, 10) };
    });
  }
  function dessinerLignes(l) {
    q('#hor-lignes').innerHTML = l.map(ligneHtml).join('');
    d.dlg.querySelectorAll('.hor-del').forEach(function(b) {
      b.addEventListener('click', function() {
        var cur = lire(); cur.splice(Number(b.closest('tr').dataset.i), 1);
        dessinerLignes(cur);
      });
    });
  }
  function modeChoisi() { return (q('input[name="hor-eq-mode"]:checked') || {}).value || 'demi'; }
  // Horaires de l'équipe du mode choisi ; journée entière : + mode et minimum par jour
  function lireEquipe() {
    var journee = modeChoisi() === 'journee';
    var out = journee ? { mode: 'journee', min: parseInt(q('#hor-min').value, 10), jours_semaine: parseInt(q('#hor-jours').value, 10), repos_suite: parseInt(q('#hor-repos').value, 10) } : {};
    d.dlg.querySelectorAll((journee ? '#hor-eq-jour' : '#hor-eq-demi') + ' tr[data-k]').forEach(function(tr) {
      var o = { debut: tr.querySelector('.eq-deb').value, fin: tr.querySelector('.eq-fin').value };
      var pd = tr.querySelector('.eq-pd'), pf = tr.querySelector('.eq-pf');
      if (pd && pf && pd.value && pf.value) { o.pause_debut = pd.value; o.pause_fin = pf.value; }
      out[tr.dataset.k] = o;
    });
    return out;
  }
  function majHeures() {
    var journee = modeChoisi() === 'journee';
    q('#hor-eq-demi').hidden = journee;
    q('#hor-eq-jour').hidden = !journee;
    q('#hor-min-l').hidden = !journee;
    q('#hor-eq-mode-aide').textContent = journee
      ? 'Les handiplagistes font la journée entière (ou repos) : le Planning propose « Journée » à la place de Matin, Après-midi et Coupé, avec les règles de génération ci-dessous.'
      : 'Matin, Après-midi et Coupé, comme en été, avec les horaires ci-dessous.';
    d.dlg.querySelectorAll('#hor-eq tr[data-k]').forEach(function(tr) {
      var o = { debut: tr.querySelector('.eq-deb').value, fin: tr.querySelector('.eq-fin').value };
      var pd = tr.querySelector('.eq-pd'), pf = tr.querySelector('.eq-pf');
      if (pd && pf && pd.value && pf.value) { o.pause_debut = pd.value; o.pause_fin = pf.value; }
      var k = tr.dataset.k, h = heuresEquipe(o), base = heuresEquipe(EQUIPE_BASE[k]);
      var ec = Math.round((h - base) * 60);
      tr.querySelector('.eq-h').innerHTML = dureeFr(h) + (ec ? ' <small class="' + (ec > 0 ? 'hor-plus' : 'hor-moins') + '">' + (ec > 0 ? '+' : '−') + dureeFr(Math.abs(ec) / 60) + '</small>' : '');
    });
  }
  dessinerLignes(lignes);
  majHeures();
  q('#hor-ajout').addEventListener('click', function() {
    var cur = lire();
    if (cur.length >= 12) { d.err.textContent = '12 créneaux au maximum.'; return; }
    var der = cur[cur.length - 1];
    var debut = der ? der.fin : '09:00';
    var m = Math.min(_hMin(debut) + 105, 23 * 60 + 55);
    cur.push({ debut: debut, fin: String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), usagers: der ? der.usagers : 25, groupes: der ? der.groupes : 10 });
    dessinerLignes(cur);
  });
  q('#hor-eq-on').addEventListener('change', function(e) { q('#hor-eq').hidden = !e.target.checked; q('#hor-eq-aide').hidden = !e.target.checked; });
  q('#hor-eq').addEventListener('input', majHeures);
  q('#hor-eq').addEventListener('change', majHeures);

  d.ok.addEventListener('click', async function() {
    d.err.textContent = '';
    var nom = q('#hor-nom').value.trim();
    if (!nom) { d.err.textContent = 'Le nom est obligatoire.'; return; }
    var l = lire().sort(function(a, b) { return a.debut < b.debut ? -1 : 1; });
    if (!l.length) { d.err.textContent = 'Ajoutez au moins un créneau.'; return; }
    for (var i = 0; i < l.length; i++) {
      var c = l[i];
      if (!c.debut || !c.fin || c.fin <= c.debut) { d.err.textContent = 'Créneau ' + (i + 1) + ' : la fin doit être après le début.'; return; }
      if (i && c.debut < l[i - 1].fin) { d.err.textContent = 'Les créneaux ' + hFr(l[i - 1].debut) + ' et ' + hFr(c.debut) + ' se chevauchent.'; return; }
      if (!(c.usagers >= 0 && c.usagers <= 300) || !(c.groupes >= 0 && c.groupes <= 100)) { d.err.textContent = 'Créneau ' + hFr(c.debut) + ' : nombre de places invalide.'; return; }
    }
    var equipe = g.equipe || null;
    if (peutEq) {
      equipe = q('#hor-eq-on').checked ? lireEquipe() : null;
      if (equipe) {
        if (equipe.mode === 'journee' && !(equipe.min >= 1 && equipe.min <= 30)) { d.err.textContent = 'Indiquez le nombre minimum de handiplagistes par jour (1 à 30).'; return; }
        if (equipe.mode === 'journee' && !(equipe.jours_semaine >= 1 && equipe.jours_semaine <= 7)) { d.err.textContent = 'Indiquez le nombre de journées travaillées par semaine (1 à 7).'; return; }
        if (equipe.mode === 'journee' && equipe.jours_semaine < 7 && !(equipe.repos_suite >= 1 && equipe.repos_suite <= 7 - equipe.jours_semaine)) { d.err.textContent = 'Jours de repos d’affilée : entre 1 et ' + (7 - equipe.jours_semaine) + ' (les jours de repos de la semaine).'; return; }
        if (equipe.mode === 'journee' && equipe.jours_semaine === 7) equipe.repos_suite = 1;
        var ks = Object.keys(equipe).filter(function(x) { return x !== 'mode' && x !== 'min' && x !== 'jours_semaine' && x !== 'repos_suite'; });
        for (var k = 0; k < ks.length; k++) {
          var v = equipe[ks[k]];
          if (!v.debut || !v.fin || v.fin <= v.debut) { d.err.textContent = EQUIPE_LIBELLES[ks[k]] + ' : la fin doit être après le début.'; return; }
          if (v.pause_debut && (v.pause_debut < v.debut || v.pause_fin > v.fin || v.pause_fin <= v.pause_debut)) { d.err.textContent = EQUIPE_LIBELLES[ks[k]] + ' : la pause doit être comprise dans la journée.'; return; }
        }
      }
    }
    d.ok.disabled = true;
    try {
      var creneaux = [];
      for (var j = 0; j < l.length; j++) {
        creneaux.push({ creneau_id: await creneauPour(l[j].debut, l[j].fin), usagers: l[j].usagers, groupes: l[j].groupes });
      }
      var auj = _dateLocaleISO();
      var avant = grillePourDate(_horEtat.grilles, _horEtat.progs, auj);
      if (g.id) {
        var apres = { grilles: _horEtat.grilles.map(function(x) { return x.id === g.id ? Object.assign({}, x, { creneaux: creneaux }) : x; }), progs: _horEtat.progs };
        if (!(await _verifierChangement(apres, d.err))) { d.ok.disabled = false; return; }
        var maj = { nom: nom, description: q('#hor-desc').value.trim() || null, creneaux: creneaux };
        if (peutEq) maj.equipe = equipe;
        await enregistrerGrille(g.id, maj);
      } else {
        await creerGrille({ nom: nom, description: q('#hor-desc').value.trim() || null, creneaux: creneaux, equipe: peutEq ? equipe : null });
      }
      d.fermer();
      if (g.id && avant && avant.id === g.id) _messageAujourdhui(avant, Object.assign({}, avant, { creneaux: creneaux }));
      await _rechargerHoraires(container);
    } catch (e) {
      d.ok.disabled = false;
      d.err.textContent = e.message || String(e);
    }
  });
}

// mode : 'defaut' (grille par défaut) ou 'dates' (programmation)
function _dialogUtiliserGrille(container, grille, mode) {
  var auj = _dateLocaleISO(), demain = _ajouterJours(auj, 1);
  var choix = grille ? '' : '<label class="pl-f">Grille<select id="hor-g">'
    + _horEtat.grilles.filter(function(g) { return !g.equipe || _peutEquipe(); }).map(function(g) { return '<option value="' + g.id + '">' + _escP(g.nom) + '</option>'; }).join('')
    + '</select></label>';
  var d = _dialogBase(grille ? 'Utiliser « ' + _escP(grille.nom) + ' »' : 'Programmer une grille',
    choix
    + '<div class="cap-chips pl-modes" role="radiogroup" aria-label="Mise en service">'
    +   '<label class="cap-chip"><input type="radio" name="hor-mode" value="defaut"' + (mode === 'defaut' ? ' checked' : '') + '><span>Grille par défaut</span></label>'
    +   '<label class="cap-chip"><input type="radio" name="hor-mode" value="dates"' + (mode === 'dates' ? ' checked' : '') + '><span>Sur des dates</span></label>'
    + '</div>'
    + '<p class="cap-hint" id="hor-mode-aide"></p>'
    + '<div class="pl-dates" id="hor-dates"><label class="pl-f">Du<input type="date" id="hor-debut" value="' + demain + '" min="' + auj + '"></label>'
    + '<label class="pl-f">Au <small>(même date = une seule journée)</small><input type="date" id="hor-fin" value="' + demain + '" min="' + auj + '"></label></div>',
    'Valider');
  var q = function(s) { return d.dlg.querySelector(s); };
  function maj() {
    var m = (q('input[name="hor-mode"]:checked') || {}).value;
    q('#hor-dates').hidden = m !== 'dates';
    q('#hor-mode-aide').textContent = m === 'defaut'
      ? 'S\'applique tous les jours qui n\'ont pas de programmation, dès aujourd\'hui.'
      : 'S\'applique uniquement sur ces dates, puis on revient à la grille par défaut.';
  }
  d.dlg.addEventListener('change', function(e) {
    if (e.target.id === 'hor-debut' && q('#hor-fin').value < e.target.value) q('#hor-fin').value = e.target.value;
    maj();
  });
  maj();
  d.ok.addEventListener('click', async function() {
    d.err.textContent = '';
    var cible = grille || _horEtat.grilles.find(function(g) { return g.id === q('#hor-g').value; });
    if (!cible) { d.err.textContent = 'Choisissez une grille.'; return; }
    var m = q('input[name="hor-mode"]:checked').value;
    var grilles = _horEtat.grilles, progs = _horEtat.progs, apres, debut, fin;
    if (m === 'defaut') {
      if (cible.par_defaut) { d.err.textContent = 'C\'est déjà la grille par défaut.'; return; }
      apres = { grilles: grilles.map(function(g) { return Object.assign({}, g, { par_defaut: g.id === cible.id }); }), progs: progs };
    } else {
      debut = q('#hor-debut').value; fin = q('#hor-fin').value;
      if (!debut || !fin || fin < debut) { d.err.textContent = 'Choisissez des dates valides.'; return; }
      if (debut < auj) { d.err.textContent = 'La date de début ne peut pas être passée.'; return; }
      apres = { grilles: grilles, progs: progs.concat([{ grille_id: cible.id, date_debut: debut, date_fin: fin, created_at: new Date().toISOString() }]) };
    }
    d.ok.disabled = true;
    try {
      if (!(await _verifierChangement(apres, d.err))) { d.ok.disabled = false; return; }
      var avant = grillePourDate(grilles, progs, auj);
      if (m === 'defaut') await definirGrilleParDefaut(cible.id);
      else await programmerGrille(cible.id, debut, fin);
      d.fermer();
      _messageAujourdhui(avant, grillePourDate(apres.grilles, apres.progs, auj));
      await _rechargerHoraires(container);
    } catch (e) {
      d.ok.disabled = false;
      d.err.textContent = e.message || String(e);
    }
  });
}

if (typeof module !== 'undefined') module.exports = { renderHorairesView };
