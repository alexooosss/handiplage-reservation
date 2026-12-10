// js/groupe-app.js — Espace groupe (IME, ESAT, FAM, EHPAD…)
// Le groupe choisit ses créneaux parmi les emplacements groupes libres ; chaque demande est validée par l'équipe.
// Toutes les règles (délais, places, 2 créneaux par jour) sont vérifiées par la base (migration-espace-groupe.sql) :
// la page ne fait que les afficher.
'use strict';

var GroupeApp = (function () {
  var PERSONNES_PAR_EMPLACEMENT = 3;
  var BESOINS = [
    { id: 'tiralo', label: 'Tiralo (fauteuil de mise à l’eau)' },
    { id: 'hippocampe', label: 'Hippocampe (fauteuil de plage)' },
    { id: 'audioplage', label: 'Audioplage (baignade guidée pour les personnes aveugles ou malvoyantes)' },
    { id: 'baignade', label: 'Accompagnement à la baignade par l’équipe (30 minutes maximum)' },
  ];
  var STATUTS = {
    en_attente: { txt: 'En attente de validation', cls: 'attente' },
    validee: { txt: 'Validée', cls: 'ok' },
    refusee: { txt: 'Refusée', cls: 'non' },
    annulee_groupe: { txt: 'Annulée par vous', cls: 'gris' },
    annulee_equipe: { txt: 'Annulée par l’équipe', cls: 'non' },
  };

  var el, groupe, reglages, saison, creneaux = {}, demandes = [], vue = null, choix = null, dispo = null, jourChoisi = null;

  // ── Outils ──
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function ajouterJours(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
  function dateLongue(s) { return new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); }
  function majuscule(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function heure(t) { return String(t || '').slice(0, 5).replace(/^0/, '').replace(':00', 'h').replace(':', 'h'); }
  function horaire(c) { return c ? heure(c.heure_debut) + ' – ' + heure(c.heure_fin) : ''; }
  function emplacements(n) { return Math.max(1, Math.ceil(n / PERSONNES_PAR_EMPLACEMENT)); }
  function pluriel(n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); }
  function messageErreur(e) {
    var m = (e && (e.message || e.error_description)) || String(e || '');
    return m.replace(/^.*?ERROR:\s*/, '');
  }
  function debutCreneau(d) { var c = creneaux[d.creneau_id]; return new Date(d.date + 'T' + (c ? c.heure_debut : '00:00:00')); }

  // ── Chargement ──
  async function charger() {
    // Fiche de la structure du compte connecté (identifiant posé dans le compte par l'équipe)
    var s = await getSession();
    var gid = s && s.user && s.user.app_metadata && s.user.app_metadata.groupe_id;
    if (!gid) throw new Error('compte non rattaché à une structure');
    var r = await Promise.all([
      supabaseClient.from('groupes').select('*').eq('id', gid).maybeSingle(),
      supabaseClient.from('reglages_groupes').select('*').single(),
      supabaseClient.from('creneaux').select('id, label, heure_debut, heure_fin'),
      supabaseClient.from('demandes_groupe').select('*').order('date').order('created_at'),
      supabaseClient.from('app_config').select('saison_debut, saison_fin').single(),
    ]);
    if (r[0].error) throw r[0].error;
    if (!r[0].data) throw new Error('fiche de la structure introuvable');
    groupe = r[0].data;
    reglages = r[1].data || { delai_heures: 48, vendredi_heure: 10, max_par_jour: 2 };
    creneaux = {};
    (r[2].data || []).forEach(function (c) { creneaux[c.id] = c; });
    demandes = r[3].data || [];
    saison = r[4].data || {};
  }

  async function rechargerDemandes() {
    var l = await supabaseClient.from('demandes_groupe').select('*').order('date').order('created_at');
    if (!l.error) demandes = l.data || [];
    dispo = null; // les emplacements libres ont changé
  }

  // Colonne de gauche (ordinateur) : adresse, horaires et dates de la saison
  function remplirBandeau() {
    var adr = document.getElementById('grp-sidebar-adresse');
    if (adr && reglages.adresse) adr.textContent = reglages.adresse;
    var hor = document.getElementById('grp-sidebar-horaires');
    var ecrire = function (liste) {
      if (!hor || !liste.length) return;
      var deb = liste.map(function (c) { return c.heure_debut; }).sort()[0];
      var fin = liste.map(function (c) { return c.heure_fin; }).sort().pop();
      hor.textContent = heure(deb) + ' – ' + heure(fin) + ' · ' + liste.length + ' créneau' + (liste.length > 1 ? 'x' : '');
    };
    // Horaires du jour selon la grille horaire, comme l'espace usager (pas tout le catalogue des créneaux)
    if (typeof slotsDuJour === 'function') {
      (horairesCharges().charge ? Promise.resolve() : chargerHoraires()).then(function () {
        ecrire(slotsDuJour().map(function (s) { return { heure_debut: s.start, heure_fin: s.end }; }));
      }).catch(function () {});
    } else ecrire(Object.keys(creneaux).map(function (k) { return creneaux[k]; }));
    var sai = document.getElementById('grp-sidebar-saison');
    if (sai && saison.saison_debut && saison.saison_fin) {
      sai.textContent = new Date(saison.saison_debut + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
        + ' – ' + new Date(saison.saison_fin + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
    }
  }

  async function init(conteneur) {
    el = conteneur;
    try { await charger(); } catch (e) {
      el.innerHTML = '<div class="usager-error" role="alert">Impossible de charger votre espace : ' + esc(messageErreur(e)) + '. Reconnectez-vous ou appelez l’équipe de la Handiplage.</div>';
      return;
    }
    remplirBandeau();
    var h = ANCIENNES_VUES[(location.hash || '').replace('#', '')] || (location.hash || '').replace('#', '');
    showView(TITRES[h] ? h : 'accueil');
    // Une demande traitée par l'équipe s'affiche sans recharger
    try {
      supabaseClient.channel('groupe-demandes').on('postgres_changes', { event: '*', schema: 'public', table: 'demandes_groupe' }, async function () {
        await rechargerDemandes();
        if (vue === 'reservations' || vue === 'accueil') showView(vue, null, true);
      }).subscribe();
    } catch (e) { /* temps réel facultatif */ }
  }

  function aVenir(d) { return debutCreneau(d) > new Date(); }
  function actives() {
    return demandes.filter(function (d) { return aVenir(d) && (d.statut === 'en_attente' || d.statut === 'validee'); })
      .sort(function (a, b) { return debutCreneau(a) - debutCreneau(b); });
  }

  // ── Navigation : mêmes écrans que l'espace usager (accueil à tuiles, « ← Accueil », bouton retour du navigateur) ──
  var TITRES = { accueil: 'Accueil', reserver: 'Demander un créneau', reservations: 'Mes demandes', compte: 'Ma structure',
                 infos: 'Infos', equipements: 'Équipements', contact: 'Contact', evenements: 'Événements' };
  var ANCIENNES_VUES = { demander: 'reserver', demandes: 'reservations', structure: 'compte' };
  var premiereVue = true;

  // Les écrans communs avec les usagers (Infos, Équipements, Événements) reçoivent ce « profil » groupe
  function profilGroupe() { return { groupe: true, reglages: reglages, statut: null }; }

  function showView(v, params, depuisHistorique) {
    v = ANCIENNES_VUES[v] || v;
    if (!TITRES[v]) v = 'accueil';
    if (!depuisHistorique && window.history && history.pushState) {
      if (premiereVue) history.replaceState({ vue: v }, '', '#' + v);
      else if (!(history.state && history.state.vue === v)) history.pushState({ vue: v }, '', '#' + v);
    }
    document.title = TITRES[v] + ' – Espace groupe Handiplage';
    if (!premiereVue && vue !== v) { annoncer('Page ' + TITRES[v]); window.scrollTo(0, 0); el.focus({ preventScroll: true }); }
    premiereVue = false;
    if (vue !== v) choix = null;
    vue = v;
    if (v === 'reserver' && params && params.date) { jourChoisi = params.date; choix = null; }

    if (v === 'accueil') return rendreAccueil();
    if (v === 'infos') return renderInfos(el, profilGroupe(), showView);
    if (v === 'equipements') return renderEquipements(el, profilGroupe(), showView);
    if (v === 'evenements') return renderEvenements(el, profilGroupe(), showView);
    // Écrans propres aux groupes : bouton « ← Accueil » puis le contenu
    el.innerHTML = '<button class="usager-back" id="grp-back">← Accueil</button><div id="grp-vue"></div>';
    document.getElementById('grp-back').addEventListener('click', function () { showView('accueil'); });
    var zone = document.getElementById('grp-vue');
    if (v === 'reserver') rendreDemander(zone);
    else if (v === 'reservations') rendreDemandes(zone);
    else if (v === 'contact') rendreContact(zone);
    else rendreStructure(zone);
  }
  window.addEventListener('popstate', function (e) {
    var v = e.state && e.state.vue;
    if (v && TITRES[v] && el) showView(v, null, true);
  });

  function allerA(v) { showView(v); }
  function annoncer(t) { var a = document.getElementById('usager-annonce-vue'); if (a) a.textContent = t; }

  // ── Accueil : même présentation que l'accueil des usagers ──
  async function rendreAccueil() {
    var auj = iso(new Date());
    var finie = !!(saison.saison_fin && auj > saison.saison_fin);
    var liste = actives(), next = liste[0];
    var enAttente = liste.filter(function (d) { return d.statut === 'en_attente'; }).length;

    var annonceHtml = '';
    try {
      var annonce = typeof getActiveAnnonce === 'function' ? await getActiveAnnonce() : null;
      if (annonce && typeof annonceDuJour === 'function') annonce = annonceDuJour(annonce, auj);
      var fermeture = annonce && typeof parseFermetureAnnonce === 'function' ? parseFermetureAnnonce(annonce) : null;
      annonceHtml = fermeture ? _fermetureBannerHtml(fermeture) : annonce ? _annonceBannerHtml(annonce) : '';
    } catch (e) { /* pas d'annonce */ }
    if (vue !== 'accueil') return;

    var carteVenue = '<div class="usager-summary-card"><div class="usager-summary-label">Prochaine venue</div>'
      + (next
        ? '<div class="usager-summary-value">' + esc(_formatDateShort(next.date)) + '</div>'
          + '<div class="usager-summary-sub">' + esc(horaire(creneaux[next.creneau_id])) + ' · ' + pluriel(next.emplacements, 'emplacement')
          + (next.statut === 'en_attente' ? ' · en attente de validation' : ' · validée') + '</div>'
        : '<div class="usager-summary-value" style="font-size:.9rem;color:#5f6368">Aucune prévue</div>')
      + '</div>';
    var carte2;
    if (finie) {
      var an = saison.saison_fin.slice(0, 4);
      var venues = demandes.filter(function (d) { return d.statut === 'validee' && d.date.slice(0, 4) === an; }).length;
      carte2 = '<div class="usager-summary-card"><div class="usager-summary-label">Saison ' + an + '</div>'
        + '<div class="usager-summary-value">' + venues + '</div><div class="usager-summary-sub">venue' + (venues > 1 ? 's' : '') + ' validée' + (venues > 1 ? 's' : '') + ' cette saison</div></div>';
    } else {
      carte2 = '<div class="usager-summary-card"><div class="usager-summary-label">Demandes en attente</div>'
        + '<div class="usager-summary-value">' + enAttente + '</div><div class="usager-summary-sub">' + (enAttente ? 'en cours de validation par l’équipe' : 'tout est à jour') + '</div></div>';
    }
    var tuile = function (v, icone, libelle, extra, cls) {
      return '<button type="button" class="usager-tile' + (cls || '') + '" data-view="' + v + '"><span class="usager-tile-icon"><img src="' + icone + '" alt=""></span><span class="usager-tile-label">' + libelle + '</span>' + (extra || '') + '</button>';
    };
    el.innerHTML = annonceHtml
      + '<h1 class="usager-hello">Bonjour, <span class="usager-hello-name">' + esc(groupe.nom) + '</span></h1>'
      + '<p class="grp-hello-sous">Espace groupe' + (groupe.referent_nom ? ' · ' + esc(groupe.referent_nom) : '') + '</p>'
      + '<div class="usager-summary-row">' + carteVenue + carte2 + '</div>'
      + '<nav class="usager-tiles" aria-label="Menu principal">'
      + tuile('reserver', 'icone%20r%C3%A9server.svg', 'Demander un créneau',
          finie ? '<span class="usager-tile-lock" aria-hidden="true">🔒</span><span class="sr-only"> (saison terminée)</span>' : '', ' usager-tile-primary' + (finie ? ' usager-tile-pass-off' : ''))
      + tuile('reservations', 'icone%20mes%20r%C3%A9servations.svg', 'Mes demandes')
      + tuile('compte', 'icone%20mon%20compte.svg', 'Ma structure')
      + tuile('infos', 'icone%20infos.svg', 'Infos')
      + tuile('contact', 'icone%20contact.svg', 'Contact')
      + tuile('evenements', 'icone%20evenements.svg', 'Événements')
      + '</nav>';
    var bascule = el.querySelector('.usager-annonce-toggle');
    if (bascule) bascule.addEventListener('click', function () {
      var section = bascule.closest('.usager-annonce'), replie = section.classList.toggle('is-collapsed');
      bascule.setAttribute('aria-expanded', String(!replie));
      bascule.querySelector('.usager-annonce-toggle-label').textContent = replie ? 'Afficher' : 'Réduire';
    });
    el.querySelectorAll('.usager-tile[data-view]').forEach(function (t) { t.addEventListener('click', function () { showView(t.dataset.view); }); });
  }

  // Grand message (saison terminée…) : même présentation que l'espace usager (classes « um » de usager.css)
  function blocMessage(zone, o) {
    zone.innerHTML = '<div class="um um-bleu">'
      + '<div class="um-haut"><div class="um-icone">' + ((typeof _MSG_ICONES !== 'undefined' && _MSG_ICONES[o.icone]) || '') + '</div>'
      + '<div><div class="um-surtitre">' + o.surtitre + '</div><h2 class="um-titre">' + o.titre + '</h2></div></div>'
      + '<div class="um-corps"><p class="um-texte">' + o.texte + '</p>'
      + (o.infos ? '<div class="um-infos">' + o.infos.map(function (i) { return '<div class="um-info"><small>' + i[0] + '</small><b>' + i[1] + '</b></div>'; }).join('') + '</div>' : '')
      + (o.actions ? '<div class="um-actions">' + o.actions.map(function (a) {
          return '<button type="button" class="um-btn' + (a[2] ? ' principal' : '') + '" data-vue="' + a[1] + '">' + a[0] + '</button>';
        }).join('') + '</div>' : '')
      + '</div></div>';
    zone.querySelectorAll('.um-btn').forEach(function (b) { b.addEventListener('click', function () { allerA(b.dataset.vue); }); });
  }

  // ── Demander un créneau ──
  function regles() {
    var r = reglages;
    var lignes = [
      '1 emplacement = 3 personnes (personnes accompagnées et accompagnants compris).',
      'Demande au moins ' + r.delai_heures + ' h à l’avance' + (r.vendredi_heure != null ? ', et avant le vendredi ' + r.vendredi_heure + ' h pour le samedi, le dimanche et le lundi' : '') + '.',
      pluriel(r.max_par_jour, 'créneau') + ' au plus par jour.',
      'Chaque demande est validée par l’équipe : vous recevez un e-mail. Vous pouvez annuler jusqu’au début du créneau.',
      'Un groupe qui n’est pas arrivé 30 minutes après le début du créneau peut perdre ses emplacements.',
    ];
    return '<details class="grp-regles"><summary>Les règles des groupes</summary><ul>' + lignes.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></details>';
  }

  var COULEURS = ['#1565c0', '#2e7d32', '#e65100', '#6a1b9a', '#f9a825'];

  // Un jour est entièrement fermé quand tous ses créneaux ont la même raison (délai, fermeture de la plage…)
  function raisonDuJour(liste) {
    var r0 = liste[0] && liste[0].raison;
    return r0 && liste.every(function (x) { return x.raison === r0; }) ? r0 : '';
  }
  function jourLibre(liste) { return liste.some(function (x) { return !x.raison && x.libres > 0; }); }

  async function rendreDemander(zone) {
    if (choix) return rendreFormulaire(zone);
    var auj = iso(new Date());
    // Saison terminée : même message que pour les usagers
    if (saison.saison_fin && auj > saison.saison_fin) {
      var annee = Number(saison.saison_fin.slice(0, 4)) + 1;
      blocMessage(zone, {
        icone: 'saison', surtitre: 'À l’année prochaine', titre: 'La saison est terminée',
        texte: 'La Handiplage est fermée jusqu’à l’été prochain. Les demandes de créneaux pour les groupes rouvriront avec la nouvelle saison.',
        infos: [['Fermeture', new Date(saison.saison_fin + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })],
                ['Prochaine saison', 'Été ' + annee + ', dates annoncées ici']],
        actions: [['Mes demandes', 'demandes', true], ['Ma structure', 'structure']],
      });
      return;
    }
    var premier = saison.saison_debut && saison.saison_debut > auj ? saison.saison_debut : auj;
    var fin = ajouterJours(premier, 41); // six semaines
    if (saison.saison_fin && fin > saison.saison_fin) fin = saison.saison_fin;
    zone.innerHTML = regles()
      + (premier > auj ? '<p class="grp-info">La saison commence le ' + esc(dateLongue(premier)) + ' : vous pouvez déjà demander vos créneaux.</p>' : '')
      + '<div id="grp-jours"><div class="usager-loading">Recherche des emplacements libres…</div></div>';
    if (!dispo) {
      var r = await supabaseClient.rpc('disponibilites_groupes', { p_debut: premier, p_fin: fin });
      var cible = document.getElementById('grp-jours');
      if (!cible) return;
      if (r.error) { cible.innerHTML = '<div class="usager-error" role="alert">' + esc(messageErreur(r.error)) + '</div>'; return; }
      dispo = {};
      (r.data || []).forEach(function (x) { (dispo[x.date] = dispo[x.date] || []).push(x); });
    }
    var dates = Object.keys(dispo).sort();
    var jours = document.getElementById('grp-jours');
    if (!jours) return;
    if (!dates.length) { jours.innerHTML = '<p class="grp-vide">Aucun créneau sur les six prochaines semaines.</p>'; return; }
    if (dates.indexOf(jourChoisi) < 0) jourChoisi = dates.filter(function (d) { return jourLibre(dispo[d]); })[0] || dates[0];
    rendreJours(zone, jours, dates);
  }

  // Bandeau des jours + créneaux du jour choisi (mêmes composants que la réservation des usagers)
  function rendreJours(zone, jours, dates, sens) {
    var jSem = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
    var mois = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    var dernierMois = -1;
    var barre = '<div class="usager-week-bar" role="group" aria-label="Choisir un jour">' + dates.map(function (d) {
      var x = new Date(d + 'T12:00:00'), libre = jourLibre(dispo[d]), choisi = d === jourChoisi;
      var sep = '';
      if (x.getMonth() !== dernierMois) { sep = '<div class="usager-month-sep" aria-hidden="true">' + mois[x.getMonth()] + '</div>'; dernierMois = x.getMonth(); }
      return sep + '<button type="button" class="usager-day-btn ' + (choisi ? 'selected ' : '') + (libre ? 'available' : 'full') + '" data-date="' + d + '"'
        + ' aria-pressed="' + choisi + '" aria-label="' + esc(dateLongue(d)) + (libre ? ', emplacements libres' : ', pas d’emplacement') + '">'
        + '<span class="usager-day-letter" aria-hidden="true">' + jSem[x.getDay()] + '</span>'
        + '<span class="usager-day-num" aria-hidden="true">' + x.getDate() + '</span>'
        + (libre ? '<span class="usager-day-dot" aria-hidden="true"></span>' : '<span class="usager-day-vide" aria-hidden="true"></span>')
        + '</button>';
    }).join('') + '</div>';

    var ancienneBarre = jours.querySelector('.usager-week-bar');
    var defil = ancienneBarre ? ancienneBarre.scrollLeft : 0;
    jours.innerHTML = barre
      + '<div class="usager-jour-cadre"><div class="usager-jour' + (sens ? ' usager-jour-' + sens : '') + '">' + contenuJour(jourChoisi) + '</div></div>'
      + '<p class="grp-legende">1 emplacement = 3 personnes. Touchez un créneau pour envoyer votre demande.</p>';
    var b = jours.querySelector('.usager-week-bar');
    b.scrollLeft = defil;
    if (typeof _barreGlissable === 'function') _barreGlissable(b);
    if (!ancienneBarre) {
      var sel = b.querySelector('.selected');
      if (sel) { var ecart = sel.getBoundingClientRect().left - b.getBoundingClientRect().left; if (ecart > b.clientWidth - 70) b.scrollLeft += ecart - 60; }
    }

    b.querySelectorAll('.usager-day-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (b._glisse || btn.dataset.date === jourChoisi) return;
        var s = btn.dataset.date > jourChoisi ? 'suiv' : 'prec';
        var ancien = jours.querySelector('.usager-jour'), ancienHtml = ancien ? ancien.innerHTML : '';
        jourChoisi = btn.dataset.date;
        rendreJours(zone, jours, dates, s);
        // L'ancien jour sort d'un côté pendant que le nouveau entre de l'autre
        var cadre = jours.querySelector('.usager-jour-cadre');
        if (typeof _cascade === 'function') _cascade(jours.querySelector('.usager-jour'));
        if (cadre && ancienHtml) {
          var sortant = document.createElement('div');
          sortant.className = 'usager-jour usager-jour-sortant usager-jour-sort-' + s;
          sortant.setAttribute('aria-hidden', 'true');
          sortant.innerHTML = ancienHtml;
          cadre.appendChild(sortant);
          if (typeof _cascade === 'function') _cascade(sortant);
          setTimeout(function () { if (sortant.isConnected) sortant.remove(); }, 1200);
        }
        var j = jours.querySelector('.usager-day-btn[data-date="' + jourChoisi + '"]');
        if (j) j.focus({ preventScroll: true });
      });
    });
    jours.querySelectorAll('button.usager-slot-card[data-creneau]').forEach(function (c) {
      c.addEventListener('click', function () {
        choix = { date: jourChoisi, creneau_id: +c.dataset.creneau, libres: +c.dataset.libres };
        rendreFormulaire(zone);
      });
    });
    jours.querySelectorAll('button.usager-slot-card.booked').forEach(function (c) {
      c.addEventListener('click', function () { allerA('reservations'); });
    });
  }

  function contenuJour(d) {
    var liste = dispo[d] || [];
    var titre = '<div class="usager-card-title">' + esc(majuscule(dateLongue(d))) + '</div>';
    var ferme = raisonDuJour(liste);
    if (ferme && ferme !== 'Déjà demandé.') return titre + '<div id="slots-list"><div class="usager-empty grp-jour-ferme">' + esc(ferme) + '</div></div>';
    return titre + '<div id="slots-list">' + liste.map(function (x, i) {
      var couleur = COULEURS[i % COULEURS.length];
      var deb = '<span class="usager-slot-dot" style="background:' + couleur + '" aria-hidden="true"></span><span class="usager-slot-body">'
        + '<span class="usager-slot-label">' + heure(x.heure_debut) + ' – ' + heure(x.heure_fin) + '</span> ';
      // Créneau déjà demandé par la structure : rappel de la demande, renvoie vers « Mes demandes »
      var mienne = demandes.filter(function (m) { return m.date === d && m.creneau_id === x.creneau_id && (m.statut === 'en_attente' || m.statut === 'validee'); })[0];
      if (mienne) {
        return '<button type="button" class="usager-slot-card booked" style="border-left:4px solid ' + couleur + '">' + deb
          + '<span class="usager-slot-badge booked-badge">' + (mienne.statut === 'validee' ? '✓ Validée' : '✓ Demande envoyée') + '</span>'
          + '<span class="grp-slot-detail">' + pluriel(mienne.emplacements, 'emplacement') + ' · voir mes demandes</span></span></button>';
      }
      if (!x.raison && x.libres > 0) {
        return '<button type="button" class="usager-slot-card usager-slot-c' + (i % 5 + 1) + '" data-creneau="' + x.creneau_id + '" data-libres="' + x.libres + '" style="border-left:4px solid ' + couleur + '">' + deb
          + '<span class="usager-slot-badge">' + pluriel(x.libres, 'emplacement') + ' libre' + (x.libres > 1 ? 's' : '') + '</span>'
          + '<span class="grp-slot-detail">jusqu’à ' + x.libres * PERSONNES_PAR_EMPLACEMENT + ' personnes</span></span>'
          + '<span class="grp-slot-fleche" aria-hidden="true">›</span></button>';
      }
      return '<div class="usager-slot-card full" style="border-left:4px solid ' + couleur + '">' + deb
        + '<span class="usager-slot-badge full-badge">' + esc(x.raison || 'Complet') + '</span></span></div>';
    }).join('') + '</div>';
  }

  function rendreFormulaire(zone) {
    var c = creneaux[choix.creneau_id];
    zone.innerHTML = '<button type="button" class="usager-back" id="grp-retour">← Choisir un autre créneau</button>'
      + '<form class="usager-card grp-form" id="grp-form" novalidate>'
      + '<h2>' + esc(majuscule(dateLongue(choix.date))) + ', ' + esc(horaire(c)) + '</h2>'
      + '<p class="grp-libres">' + pluriel(choix.libres, 'emplacement') + ' libre' + (choix.libres > 1 ? 's' : '') + ', soit ' + choix.libres * PERSONNES_PAR_EMPLACEMENT + ' personnes au plus.</p>'
      + '<div class="grp-ligne">'
      + '<label>Personnes accompagnées<input type="number" id="grp-pers" min="1" max="200" inputmode="numeric" required value="3"></label>'
      + '<label>Accompagnants<input type="number" id="grp-acc" min="0" max="200" inputmode="numeric" required value="1"></label>'
      + '</div>'
      + '<p class="grp-calcul" id="grp-calcul" aria-live="polite"></p>'
      + '<fieldset class="grp-besoins"><legend>Besoins (facultatif)</legend>'
      + BESOINS.map(function (b) { return '<label><input type="checkbox" value="' + b.id + '"> ' + esc(b.label) + '</label>'; }).join('')
      + '</fieldset>'
      + '<label class="grp-com">Commentaire (facultatif)<textarea id="grp-com" rows="3" maxlength="1000" placeholder="Fauteuils, heure d’arrivée prévue…"></textarea><small class="grp-aide">N’indiquez ni nom ni information médicale sur les personnes accompagnées : l’équipe vous appellera si besoin.</small></label>'
      + '<div id="grp-erreur" role="alert"></div>'
      + '<button type="submit" class="usager-btn usager-btn-primary" id="grp-envoyer">Envoyer la demande</button>'
      + '</form>';
    document.getElementById('grp-retour').addEventListener('click', function () { choix = null; rendreDemander(zone); });
    var pers = document.getElementById('grp-pers'), acc = document.getElementById('grp-acc'), calc = document.getElementById('grp-calcul');
    function calculer() {
      var p = parseInt(pers.value, 10) || 0, a = parseInt(acc.value, 10) || 0, n = emplacements(p + a);
      var trop = n > choix.libres;
      calc.className = 'grp-calcul' + (trop ? ' trop' : '');
      calc.textContent = (p + a) + ' personne' + (p + a > 1 ? 's' : '') + ' en tout : ' + pluriel(n, 'emplacement')
        + (trop ? '. C’est plus que les emplacements libres : réduisez le groupe ou choisissez un autre créneau.' : '.');
      return !trop && p >= 1 && a >= 0;
    }
    pers.addEventListener('input', calculer); acc.addEventListener('input', calculer); calculer();
    document.getElementById('grp-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var err = document.getElementById('grp-erreur'), btn = document.getElementById('grp-envoyer');
      err.textContent = ''; err.className = '';
      var p = parseInt(pers.value, 10), a = parseInt(acc.value, 10);
      if (!(p >= 1) || !(a >= 0)) { err.className = 'usager-error'; err.textContent = 'Indiquez au moins une personne accompagnée, et le nombre d’accompagnants (0 si aucun).'; return; }
      if (!calculer()) { err.className = 'usager-error'; err.textContent = 'Le groupe dépasse les emplacements libres de ce créneau.'; return; }
      var besoins = Array.prototype.map.call(zone.querySelectorAll('.grp-besoins input:checked'), function (i) { return i.value; });
      btn.disabled = true; btn.textContent = 'Envoi…';
      var r = await supabaseClient.rpc('demander_creneau_groupe', { p_date: choix.date, p_creneau: choix.creneau_id, p_personnes: p, p_accompagnants: a,
        p_besoins: besoins, p_commentaire: document.getElementById('grp-com').value.trim() });
      if (r.error) {
        btn.disabled = false; btn.textContent = 'Envoyer la demande';
        err.className = 'usager-error'; err.textContent = 'La demande n’a pas pu être envoyée : ' + messageErreur(r.error);
        return;
      }
      var envoye = choix; choix = null;
      await rechargerDemandes();
      zone.innerHTML = '<div class="usager-success" role="status"><p class="usager-success-title">Demande envoyée</p>'
        + '<p>' + esc(majuscule(dateLongue(envoye.date))) + ', ' + esc(horaire(creneaux[envoye.creneau_id])) + ' : ' + pluriel(emplacements(p + a), 'emplacement') + ' réservé' + (emplacements(p + a) > 1 ? 's' : '') + ' en attendant la validation de l’équipe.</p>'
        + '<p>Vous recevrez un e-mail dès qu’elle sera validée.</p></div>'
        + '<div class="grp-actions"><button type="button" class="usager-btn usager-btn-primary" id="grp-autre">Demander un autre créneau</button>'
        + '<button type="button" class="usager-btn usager-btn-ghost" id="grp-voir">Voir mes demandes</button></div>';
      document.getElementById('grp-autre').addEventListener('click', function () { rendreDemander(zone); });
      document.getElementById('grp-voir').addEventListener('click', function () { allerA('reservations'); });
      zone.querySelector('.usager-success').focus && zone.querySelector('.usager-success').setAttribute('tabindex', '-1');
      zone.querySelector('.usager-success').focus();
    });
  }

  // ── Mes demandes ──
  function carteDemande(d) {
    var s = STATUTS[d.statut] || { txt: d.statut, cls: 'gris' };
    var annulable = (d.statut === 'en_attente' || d.statut === 'validee') && aVenir(d);
    var besoins = (d.besoins || []).map(function (b) { var x = BESOINS.filter(function (y) { return y.id === b; })[0]; return x ? x.label.replace(/ \(.*\)$/, '') : b; });
    return '<li class="grp-demande">'
      + '<div class="grp-demande-tete"><strong>' + esc(majuscule(dateLongue(d.date))) + ', ' + esc(horaire(creneaux[d.creneau_id])) + '</strong>'
      + '<span class="grp-statut ' + s.cls + '">' + esc(s.txt) + '</span></div>'
      + '<p>' + d.nb_personnes + (d.nb_personnes > 1 ? ' personnes accompagnées' : ' personne accompagnée') + ', ' + pluriel(d.nb_accompagnants, 'accompagnant')
      + ' · ' + pluriel(d.emplacements, 'emplacement') + '</p>'
      + (besoins.length ? '<p>Besoins : ' + esc(besoins.join(', ')) + '</p>' : '')
      + (d.commentaire ? '<p class="grp-com-txt">« ' + esc(d.commentaire) + ' »</p>' : '')
      + (d.motif && (d.statut === 'refusee' || d.statut === 'annulee_equipe') ? '<p class="grp-motif">Motif : ' + esc(d.motif) + '</p>' : '')
      + (annulable ? '<div class="grp-annuler" data-id="' + d.id + '"><button type="button" class="usager-btn usager-btn-danger grp-btn-annuler">Annuler cette demande</button></div>' : '')
      + '</li>';
  }

  function rendreDemandes(zone) {
    var futures = demandes.filter(aVenir), passees = demandes.filter(function (d) { return !aVenir(d); }).reverse();
    zone.innerHTML = '<h2 class="grp-titre">À venir</h2>'
      + (futures.length ? '<ul class="grp-liste">' + futures.map(carteDemande).join('') + '</ul>' : '<p class="grp-vide">Aucune demande à venir. <button type="button" class="grp-lien" id="grp-aller-demander">Demander un créneau</button></p>')
      + (passees.length ? '<h2 class="grp-titre">Passées</h2><ul class="grp-liste passees">' + passees.map(carteDemande).join('') + '</ul>' : '');
    var aller = document.getElementById('grp-aller-demander');
    if (aller) aller.addEventListener('click', function () { allerA('reserver'); });
    zone.querySelectorAll('.grp-annuler').forEach(function (bloc) {
      bloc.querySelector('button').addEventListener('click', function () {
        bloc.innerHTML = '<p>Annuler cette demande ? Les emplacements seront libérés et l’équipe prévenue.</p>'
          + '<button type="button" class="usager-btn usager-btn-danger" data-oui>Oui, annuler</button> '
          + '<button type="button" class="usager-btn usager-btn-ghost" data-non>Non, garder</button>';
        bloc.querySelector('[data-non]').focus();
        bloc.querySelector('[data-non]').addEventListener('click', function () { rendreDemandes(zone); });
        bloc.querySelector('[data-oui]').addEventListener('click', async function (e) {
          e.target.disabled = true;
          var r = await supabaseClient.rpc('annuler_demande_groupe', { p_id: bloc.dataset.id });
          if (r.error) { bloc.insertAdjacentHTML('beforeend', '<p class="usager-error" role="alert">' + esc(messageErreur(r.error)) + '</p>'); e.target.disabled = false; return; }
          await rechargerDemandes();
          rendreDemandes(zone); annoncer('Demande annulée.');
        });
      });
    });
  }

  // ── Ma structure : fiche, modification par le ou la référent·e, compte (e-mail de connexion, mot de passe) ──
  var TYPES = ['IME', 'ESAT', 'FAM', 'MAS', 'EHPAD', 'Centre hospitalier', 'Association', 'École', 'Autre'];
  var emailCompte = '', emailEnAttente = '', messageFiche = '';

  async function rendreStructure(zone, edition) {
    var s = await getSession().catch(function () { return null; });
    if (s && s.user) { emailCompte = s.user.email || ''; emailEnAttente = s.user.new_email || emailEnAttente; }
    if (edition) return rendreEditionFiche(zone);
    var g = groupe, lignes = [
      ['Structure', g.nom], ['Type', g.type_structure], ['Référent·e', g.referent_nom], ['Fonction', g.referent_fonction],
      ['Téléphone', g.referent_tel], ['Commune', g.commune], ['Adresse', g.adresse],
    ].filter(function (l) { return l[1]; });
    var ok = messageFiche; messageFiche = '';
    zone.innerHTML = (ok ? '<div class="usager-success grp-ok" role="status" tabindex="-1"><p>' + esc(ok) + '</p></div>' : '')
      + '<div class="usager-card">'
      + '<div class="grp-carte-tete"><div class="usager-card-title">Fiche de la structure</div>'
      + '<button type="button" class="usager-btn usager-btn-primary grp-btn-petit" id="grp-modifier">Modifier</button></div>'
      + '<dl class="grp-fiche">' + lignes.map(function (l) { return '<dt>' + esc(l[0]) + '</dt><dd>' + esc(l[1]) + '</dd>'; }).join('') + '</dl>'
      + '<p class="grp-note">Un changement (nouveau ou nouvelle référent·e, téléphone…) ? Modifiez la fiche : l’équipe de la Handiplage est prévenue automatiquement.</p></div>'
      + '<div class="usager-card"><div class="usager-card-title">Compte de connexion</div>'
      + '<dl class="grp-fiche"><dt>E-mail</dt><dd>' + esc(emailCompte) + '</dd></dl>'
      + (emailEnAttente && emailEnAttente !== emailCompte ? '<p class="grp-info">Changement en attente : ouvrez le lien de confirmation envoyé à <strong>' + esc(emailEnAttente) + '</strong>.</p>' : '')
      + '<div class="grp-actions"><button type="button" class="usager-btn usager-btn-ghost" id="grp-chg-email">Changer l’e-mail de connexion</button>'
      + '<button type="button" class="usager-btn usager-btn-ghost" id="grp-chg-mdp">Changer le mot de passe</button></div>'
      + '<div id="grp-compte-form"></div></div>';
    document.getElementById('grp-modifier').addEventListener('click', function () { rendreEditionFiche(zone); });
    document.getElementById('grp-chg-email').addEventListener('click', function () { formulaireEmail(); });
    document.getElementById('grp-chg-mdp').addEventListener('click', function () { formulaireMotDePasse(); });
  }

  function champ(id, libelle, valeur, attrs) {
    return '<label>' + libelle + '<input id="' + id + '" value="' + esc(valeur || '') + '" ' + (attrs || '') + '></label>';
  }

  function rendreEditionFiche(zone) {
    var g = groupe;
    zone.innerHTML = '<form class="usager-card grp-form" id="grp-fiche-form" novalidate>'
      + '<h2>Modifier la fiche de la structure</h2>'
      + '<p class="grp-libres">L’équipe de la Handiplage reçoit un e-mail avec les changements.</p>'
      + '<div class="grp-ligne">' + champ('gf-nom', 'Nom de la structure', g.nom, 'required maxlength="150" autocomplete="organization"')
      + '<label>Type<select id="gf-type">' + TYPES.map(function (t) { return '<option' + (t === g.type_structure ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select></label></div>'
      + '<div class="grp-ligne">' + champ('gf-ref', 'Référent·e (prénom et nom)', g.referent_nom, 'required maxlength="120" autocomplete="name"')
      + champ('gf-fonc', 'Fonction (facultatif)', g.referent_fonction, 'maxlength="120" autocomplete="organization-title"') + '</div>'
      + '<div class="grp-ligne">' + champ('gf-tel', 'Téléphone', g.referent_tel, 'type="tel" required maxlength="25" autocomplete="tel"')
      + champ('gf-com', 'Commune (facultatif)', g.commune, 'maxlength="120" autocomplete="address-level2"') + '</div>'
      + '<div class="grp-ligne">' + champ('gf-adr', 'Adresse (facultatif)', g.adresse, 'maxlength="300" autocomplete="street-address"') + '</div>'
      + '<p class="grp-note">L’e-mail de connexion se change à part, dans « Compte de connexion ».</p>'
      + '<div id="gf-erreur" role="alert"></div>'
      + '<div class="grp-actions"><button type="submit" class="usager-btn usager-btn-primary" id="gf-ok">Enregistrer</button>'
      + '<button type="button" class="usager-btn usager-btn-ghost" id="gf-annuler">Annuler</button></div></form>';
    document.getElementById('gf-nom').focus();
    document.getElementById('gf-annuler').addEventListener('click', function () { rendreStructure(zone); });
    document.getElementById('grp-fiche-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = function (id) { return document.getElementById(id).value.trim(); };
      var err = document.getElementById('gf-erreur'), btn = document.getElementById('gf-ok');
      err.className = ''; err.textContent = '';
      var manque = !v('gf-nom') ? 'le nom de la structure' : !v('gf-ref') ? 'le nom du ou de la référent·e' : !/^[0-9+ .()-]{6,25}$/.test(v('gf-tel')) ? 'un numéro de téléphone valide' : '';
      if (manque) { err.className = 'usager-error'; err.textContent = 'Indiquez ' + manque + '.'; return; }
      btn.disabled = true; btn.textContent = 'Enregistrement…';
      var r = await supabaseClient.rpc('modifier_fiche_groupe', { p_nom: v('gf-nom'), p_type: v('gf-type'), p_referent_nom: v('gf-ref'),
        p_referent_fonction: v('gf-fonc'), p_tel: v('gf-tel'), p_commune: v('gf-com'), p_adresse: v('gf-adr') });
      if (r.error) { btn.disabled = false; btn.textContent = 'Enregistrer'; err.className = 'usager-error'; err.textContent = 'Fiche non enregistrée : ' + messageErreur(r.error); return; }
      var l = await supabaseClient.from('groupes').select('*').eq('id', groupe.id).maybeSingle();
      if (!l.error && l.data) groupe = l.data;
      messageFiche = 'Fiche enregistrée. L’équipe de la Handiplage est prévenue.';
      rendreStructure(zone); annoncer(messageFiche);
    });
  }

  function formulaireEmail() {
    var bloc = document.getElementById('grp-compte-form');
    bloc.innerHTML = '<form class="grp-form grp-sous-form" id="ge-form" novalidate>'
      + '<p class="grp-note">Un lien de confirmation part vers la nouvelle adresse (et, selon le réglage de sécurité, vers l’adresse actuelle). Le changement ne prend effet qu’après le clic.</p>'
      + '<label>Nouvel e-mail de connexion<input type="email" id="ge-mail" required maxlength="200" autocomplete="email"></label>'
      + '<div id="ge-msg" role="alert"></div>'
      + '<div class="grp-actions"><button type="submit" class="usager-btn usager-btn-primary">Envoyer le lien</button></div></form>';
    document.getElementById('ge-mail').focus();
    document.getElementById('ge-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var m = document.getElementById('ge-mail').value.trim().toLowerCase(), msg = document.getElementById('ge-msg'), btn = e.target.querySelector('button');
      msg.className = 'usager-error'; msg.textContent = '';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { msg.textContent = 'Adresse e-mail invalide.'; return; }
      if (m === emailCompte.toLowerCase()) { msg.textContent = 'C’est déjà l’adresse du compte.'; return; }
      btn.disabled = true; btn.textContent = 'Envoi…';
      var dossier = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
      var r = await supabaseClient.auth.updateUser({ email: m }, { emailRedirectTo: dossier + 'login.html' });
      btn.disabled = false; btn.textContent = 'Envoyer le lien';
      if (r.error) { msg.textContent = 'Changement impossible : ' + messageErreur(r.error); return; }
      emailEnAttente = m;
      msg.className = 'usager-success'; msg.textContent = 'Lien envoyé à ' + m + '. Ouvrez-le pour confirmer le changement.';
    });
  }

  function formulaireMotDePasse() {
    var bloc = document.getElementById('grp-compte-form');
    bloc.innerHTML = '<form class="grp-form grp-sous-form" id="gm-form" novalidate>'
      + '<div class="grp-ligne"><label>Nouveau mot de passe<input type="password" id="gm-1" minlength="8" autocomplete="new-password" required></label>'
      + '<label>Confirmer<input type="password" id="gm-2" minlength="8" autocomplete="new-password" required></label></div>'
      + '<div id="gm-msg" role="alert"></div>'
      + '<div class="grp-actions"><button type="submit" class="usager-btn usager-btn-primary">Enregistrer</button></div></form>';
    document.getElementById('gm-1').focus();
    document.getElementById('gm-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var p1 = document.getElementById('gm-1').value, p2 = document.getElementById('gm-2').value, msg = document.getElementById('gm-msg'), btn = e.target.querySelector('button');
      msg.className = 'usager-error'; msg.textContent = '';
      if (p1.length < 8) { msg.textContent = 'Au moins 8 caractères.'; return; }
      if (p1 !== p2) { msg.textContent = 'Les deux mots de passe ne correspondent pas.'; return; }
      btn.disabled = true; btn.textContent = 'Enregistrement…';
      var r = await supabaseClient.auth.updateUser({ password: p1 });
      btn.disabled = false; btn.textContent = 'Enregistrer';
      if (r.error) { msg.textContent = 'Erreur : ' + messageErreur(r.error); return; }
      e.target.reset();
      msg.className = 'usager-success'; msg.textContent = 'Mot de passe mis à jour.';
    });
  }

  // ── Contact : coordonnées de la Handiplage (CCAS d'Antibes), comme la page Contact des usagers ──
  var CONTACT = { telephone: '+33 4 92 91 39 06', email: 'handiplageresa@gmail.com', adresse: 'Boulevard James Wyllie, Antibes' };
  function rendreContact(zone) {
    var tel = reglages.telephone || CONTACT.telephone, adr = reglages.adresse || CONTACT.adresse, q = encodeURIComponent(adr);
    zone.innerHTML = '<div class="usager-card">'
      + '<div class="usager-card-title">Joindre l’équipe de la Handiplage (CCAS d’Antibes)</div>'
      // Responsable sur la plage : rempli par _majResponsable (usager-accueil.js), seulement pendant un créneau en cours
      + '<p class="usager-responsable" id="usager-responsable" aria-live="polite" hidden></p>'
      + '<div class="usager-contact-row"><span class="usager-contact-icon"><img src="icone%20contact.svg" alt=""></span>'
      + '<a href="tel:' + esc(tel.replace(/\s/g, '')) + '" class="usager-contact-link"><span class="sr-only">Téléphone : </span>' + esc(tel) + '</a></div>'
      + '<div class="usager-contact-row"><span class="usager-contact-icon" aria-hidden="true">✉️</span>'
      + '<a href="mailto:' + CONTACT.email + '" class="usager-contact-link"><span class="sr-only">E-mail : </span>' + CONTACT.email + '</a></div>'
      + '<div class="usager-contact-row"><span class="usager-contact-icon"><img src="icone%20lieu.svg" alt=""></span><span>' + esc(adr) + '</span></div>'
      + '<p class="grp-note">Pour une demande de créneau, utilisez « Demander un créneau » : l’équipe la reçoit directement. Pour un imprévu le jour même (retard, absence), appelez plutôt.</p>'
      + '</div>'
      + '<div class="usager-card"><div class="usager-card-title">Plan</div>'
      + '<div class="usager-map-wrap"><iframe class="usager-map-iframe" title="Plan : Handiplage d’Antibes, ' + esc(adr) + '" src="https://maps.google.com/maps?q=' + q + '&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>'
      + '<a class="usager-btn usager-btn-primary grp-itineraire" href="https://www.google.com/maps/dir/?api=1&destination=' + q + '" target="_blank" rel="noopener">'
      + 'Obtenir l’itinéraire <span aria-hidden="true">↗</span><span class="sr-only"> dans Google Maps (s’ouvre dans un nouvel onglet)</span></a></div>';
    if (typeof _suivreResponsable === 'function') _suivreResponsable();
  }

  return { init: init, emplacements: emplacements, showView: function (v, p) { showView(v, p); } };
})();

if (typeof module !== 'undefined') module.exports = { GroupeApp: GroupeApp };
