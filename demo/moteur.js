// Moteur du mode démo : horloge simulée, fausse base Supabase (demo/faux-supabase.js), fonctions serveur simulées,
// boîte d'envoi fictive et bandeau « Mode démo ». Chargé par demo/demo.js seulement quand la démo est active.
// Rien n'est envoyé à Supabase : les requêtes vers *.supabase.co reçoivent une réponse fabriquée ici.
(function () {
  'use strict';
  var DIR = document.currentScript.src.replace(/[^/]*(\?.*)?$/, '');
  var RACINE = DIR.replace(/demo\/$/, '');
  var CLE_DONNEES = 'hp_demo_donnees', CLE_COURRIELS = 'hp_demo_courriels';
  var ss = window.sessionStorage, ls = window.localStorage;
  var ACCUEIL = { usager: 'usager.html', groupe: 'groupe.html', equipe: 'index.html', handiplagiste: 'planning/', recrue: 'recrutement.html', responsable: 'choix.html' };
  var NOMS_ROLES = { usager: 'Usager·e', groupe: 'Groupe', equipe: 'Équipe de la plage', handiplagiste: 'Handiplagiste', recrue: 'Recrue (dossier à compléter)', responsable: 'Responsable' };

  // ── 1. Horloge : la démo se passe le 13 juillet 2027 (pleine saison) ; l'heure avance normalement ──
  var JOUR = '2027-07-13', HEURE = '10:52';
  var D = Date;
  var t0 = +ss.getItem('hp_demo_t0');
  if (!t0) { t0 = D.now(); ss.setItem('hp_demo_t0', String(t0)); }
  var dec = new D(JOUR + 'T' + HEURE + ':00').getTime() - t0;
  function F() {
    var a = [].slice.call(arguments);
    if (!(this instanceof F)) return new D(D.now() + dec).toString();
    if (!a.length) return new D(D.now() + dec);
    return new (Function.prototype.bind.apply(D, [null].concat(a)))();
  }
  F.prototype = D.prototype; F.now = function () { return D.now() + dec; }; F.parse = D.parse; F.UTC = D.UTC;
  window.Date = F;

  // ── 2. Session : le compte joué est gardé dans l'onglet ; la vraie session n'est jamais lue ni écrasée ──
  function compte() { try { return JSON.parse(ss.getItem('hp_demo_compte') || 'null'); } catch (e) { return null; } }
  function sessionDemo() {
    var c = compte();
    if (!c) return null;
    return JSON.stringify({ access_token: 'demo', refresh_token: 'demo', token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(F.now() / 1000) + 3600 * 24 * 30, user: Object.assign({ aud: 'authenticated', role: 'authenticated' }, c) });
  }
  var P = Storage.prototype, getI = P.getItem, setI = P.setItem, remI = P.removeItem;
  var estJeton = function (k) { return /^sb-.+-auth-token$/.test(k); };
  P.getItem = function (k) {
    if (this === ls && estJeton(k)) return sessionDemo();
    return getI.call(this, this === ls && /^sb-/.test(k) ? 'demo-' + k : k);
  };
  P.setItem = function (k, v) {
    if (this === ls && estJeton(k)) return;
    return setI.call(this, this === ls && /^sb-/.test(k) ? 'demo-' + k : k, v);
  };
  P.removeItem = function (k) {
    if (this === ls && estJeton(k)) { ss.removeItem('hp_demo_compte'); ss.removeItem('hp_demo_role'); return; }
    return remI.call(this, this === ls && /^sb-/.test(k) ? 'demo-' + k : k);
  };

  // Sans rôle choisi, la page de connexion mène à l'écran de choix de la démo
  if (!compte() && /\/(login\.html)?$/.test(location.pathname) && !/\/demo\//.test(location.pathname)) {
    location.replace(DIR); return;
  }

  // ── 3. Données ──
  var base = null, tables = null, comptes = {};
  var vraiFetch = window.fetch.bind(window);
  var pret = (function () {
    var enregistre = null;
    try { enregistre = JSON.parse(ls.getItem(CLE_DONNEES) || 'null'); } catch (e) { enregistre = null; }
    var neuf = vraiFetch(DIR + 'donnees.json', { cache: 'no-cache' }).then(function (r) { return r.json(); });
    // Données gardées d'une ancienne version de la démo : les tables et comptes ajoutés depuis sont repris de donnees.json
    var p = !enregistre ? neuf : neuf.then(function (n) {
      Object.keys(n.tables || {}).forEach(function (t) { if (!enregistre.tables[t]) enregistre.tables[t] = n.tables[t]; });
      enregistre.comptes = enregistre.comptes || {};
      Object.keys(n.comptes || {}).forEach(function (k) { if (!enregistre.comptes[k]) enregistre.comptes[k] = n.comptes[k]; });
      return enregistre;
    }, function () { return enregistre; });
    return p.then(function (d) {
      tables = d.tables; comptes = d.comptes || {};
      (tables.recrutement_visites || []).forEach(function (v) { if (!('sur_place' in v)) v.sur_place = false; }); // colonne ajoutée par migration-visites-visio.sql
      base = window.FauxSupabase.creerBase(tables, { rpc: RPC, fonctions: FONCTIONS, utilisateur: compte() || {} });
    });
  })();
  var minuterie = null;
  function enregistrer() {
    clearTimeout(minuterie);
    minuterie = setTimeout(function () {
      try { setI.call(ls, CLE_DONNEES, JSON.stringify({ comptes: comptes, tables: tables })); }
      catch (e) { console.warn('Démo : données trop volumineuses pour être gardées', e); }
    }, 200);
  }
  addEventListener('pagehide', function () { if (minuterie) { clearTimeout(minuterie); try { setI.call(ls, CLE_DONNEES, JSON.stringify({ comptes: comptes, tables: tables })); } catch (e) {} } });

  // ── 4. Boîte d'envoi fictive ──
  function courriels() { try { return JSON.parse(getI.call(ls, CLE_COURRIELS) || '[]'); } catch (e) { return []; } }
  function noterCourriel(source, corps) {
    var l = courriels();
    var c = corps || {};
    var dest = c.to || c.email || c.mail || c.destinataire || c.referent_email || (c.destinataires && [].concat(c.destinataires).join(', ')) || '';
    l.unshift({ quand: new F().toISOString(), source: source, action: c.action || c.type || '', destinataire: String(dest || ''), sujet: c.sujet || c.subject || '',
      details: JSON.stringify(c, null, 1).slice(0, 1500) });
    setI.call(ls, CLE_COURRIELS, JSON.stringify(l.slice(0, 200)));
    majBandeau();
  }

  // ── 5. Fonctions serveur simulées (versions simplifiées des fonctions SQL) ──
  function erreur(m) { var e = new Error(m); e.demo = true; throw e; }
  function uid() { return 'demo-' + D.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '-4000-8000-000000000000'; }
  function maintenant() { return new F().toISOString(); }
  function jourLocal(d) { d = d || new F(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function moi() { var c = compte() || {}; return tables.inscriptions.find(function (i) { return i.user_id === c.id; }) || null; }
  function groupeId() { var c = compte() || {}; return c.app_metadata && c.app_metadata.groupe_id; }
  function T(n) { return tables[n] || (tables[n] = []); }
  function placesPrises(cid) { return T('evenement_inscriptions').filter(function (x) { return x.creneau_id === cid && x.statut === 'inscrit'; }).reduce(function (s, x) { return s + 1 + (x.accompagnants || 0); }, 0); }
  function empPris(date, cr) { return T('demandes_groupe').filter(function (d) { return d.date === date && d.creneau_id === cr && (d.statut === 'en_attente' || d.statut === 'validee'); }).reduce(function (s, d) { return s + d.emplacements; }, 0); }
  function debutCreneau(date, cr) { var c = T('creneaux').find(function (x) { return x.id === cr; }); return new F(date + 'T' + (c ? c.heure_debut : '08:30:00')); }
  function courrielGroupe(action, id) { noterCourriel('serveur', { action: action, id: id }); }

  var RPC = {
    plan_du_jour: function (a) {
      var d = (a && a.p_date) || jourLocal();
      var p = T('plans_programmation').filter(function (x) { return d >= x.date_debut && d <= x.date_fin; })[0];
      var def = T('plans').find(function (x) { return x.par_defaut; });
      return p ? p.plan_id : def ? def.id : null;
    },
    justificatifs_a_deplacer: function () { return []; },
    responsable_sur_la_plage: function () {
      var h = new F().toTimeString().slice(0, 8);
      return T('creneaux').some(function (c) { return h >= c.heure_debut && h < c.heure_fin; }) ? [{ prenom: 'Karim', nom: 'Benali' }] : [];
    },
    mes_evenements: function () {
      var m = moi(), limite = new F(F.now() - 864e5).toISOString();
      return T('evenements').filter(function (e) { return e.publie !== false && T('evenement_creneaux').some(function (c) { return c.evenement_id === e.id && (c.fin || c.debut) >= limite; }); })
        .map(function (e) {
          var cr = T('evenement_creneaux').filter(function (c) { return c.evenement_id === e.id; }).sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
          return { id: e.id, titre: e.titre, description: e.description, lieu: e.lieu, debut: cr.length ? cr[0].debut : null, fin: cr.length ? cr.map(function (c) { return c.fin || c.debut; }).sort().pop() : null,
            accompagnants_max: e.accompagnants_max, date_limite: e.date_limite, annule: !!e.annule, plusieurs_creneaux: !!e.plusieurs_creneaux,
            creneaux: cr.map(function (c) {
              var ei = m && T('evenement_inscriptions').find(function (x) { return x.creneau_id === c.id && x.inscription_id === m.id; });
              return { id: c.id, debut: c.debut, fin: c.fin, places: c.places, places_restantes: c.places == null ? null : Math.max(0, c.places - placesPrises(c.id)),
                mon_statut: ei ? ei.statut : null, mes_accompagnants: ei ? ei.accompagnants : null,
                mon_rang: ei && ei.statut === 'attente' ? T('evenement_inscriptions').filter(function (a) { return a.creneau_id === c.id && a.statut === 'attente' && a.created_at <= ei.created_at; }).length : null };
            }) };
        }).sort(function (a, b) { return (a.debut || '') < (b.debut || '') ? -1 : 1; });
    },
    inscrire_evenement: function (a) {
      var m = moi(); if (!m || m.statut !== 'valide') erreur('Inscription à la Handiplage validée nécessaire');
      var c = T('evenement_creneaux').find(function (x) { return x.id === a.p_creneau; }); if (!c) erreur('Créneau introuvable');
      var e = T('evenements').find(function (x) { return x.id === c.evenement_id; });
      if (e.annule) erreur('Cet événement est annulé');
      var acc = a.p_accompagnants || 0;
      if (acc > (e.accompagnants_max || 0)) erreur('Au plus ' + (e.accompagnants_max || 0) + ' accompagnant(s) pour cet événement');
      var deja = T('evenement_inscriptions').find(function (x) { return x.creneau_id === c.id && x.inscription_id === m.id; });
      if (deja && deja.statut !== 'annule') erreur('Vous êtes déjà inscrit·e à ce créneau');
      var st = (c.places == null || placesPrises(c.id) + 1 + acc <= c.places) ? 'inscrit' : 'attente';
      if (deja) Object.assign(deja, { statut: st, accompagnants: acc, created_at: maintenant(), updated_at: maintenant() });
      else T('evenement_inscriptions').push({ id: uid(), evenement_id: e.id, creneau_id: c.id, inscription_id: m.id, accompagnants: acc, statut: st, created_at: maintenant(), updated_at: maintenant() });
      return st;
    },
    desinscrire_evenement: function (a) {
      var m = moi();
      T('evenement_inscriptions').forEach(function (x) { if (m && x.creneau_id === a.p_creneau && x.inscription_id === m.id && x.statut !== 'annule') { x.statut = 'annule'; x.updated_at = maintenant(); } });
      return null;
    },
    request_renewal: function () { var m = moi(); if (m) { m.statut = 'en_attente'; m.updated_at = maintenant(); } return null; },
    disponibilites_groupes: function (a) {
      var g = groupeId(), r = T('reglages_groupes')[0] || { max_par_jour: 2, delai_heures: 48 }, cfg = T('app_config')[0] || {};
      var out = [], d = new F(a.p_debut + 'T12:00:00'), fin = a.p_fin;
      for (var k = 0; k < 63; k++) {
        var j = jourLocal(d); if (j > fin) break;
        if ((!cfg.saison_debut || j >= cfg.saison_debut) && (!cfg.saison_fin || j <= cfg.saison_fin)) {
          // Créneaux de la grille horaire du jour, comme grille_du_jour() en base (sinon tout le catalogue)
          var progs = T('grilles_programmation').filter(function (p) { return j >= p.date_debut && j <= p.date_fin; })
            .sort(function (x, y) { return (new D(x.date_fin) - new D(x.date_debut)) - (new D(y.date_fin) - new D(y.date_debut)); });
          var gr = (progs[0] && T('grilles').find(function (x) { return x.id === progs[0].grille_id; })) || T('grilles').find(function (x) { return x.par_defaut; });
          var ids = gr && gr.creneaux && gr.creneaux.length ? gr.creneaux.map(function (e) { return Number(e.creneau_id); }) : null;
          T('creneaux').filter(function (c) { return !ids || ids.indexOf(Number(c.id)) !== -1; })
            .sort(function (x, y) { return x.heure_debut < y.heure_debut ? -1 : 1; }).forEach(function (c) {
            var mes = T('demandes_groupe').filter(function (x) { return x.groupe_id === g && x.date === j && (x.statut === 'en_attente' || x.statut === 'validee'); });
            var raison = debutCreneau(j, c.id) - F.now() < r.delai_heures * 36e5 ? 'Trop tard : les demandes se font au moins ' + r.delai_heures + ' h à l’avance.' : null;
            if (!raison && mes.length >= r.max_par_jour) raison = 'Vous avez déjà ' + r.max_par_jour + ' créneau(x) demandé(s) ce jour-là.';
            if (!raison && mes.some(function (x) { return x.creneau_id === c.id; })) raison = 'Déjà demandé.';
            out.push({ date: j, creneau_id: c.id, heure_debut: c.heure_debut, heure_fin: c.heure_fin, emplacements: 10, libres: Math.max(10 - empPris(j, c.id), 0), mes_demandes: mes.length, raison: raison });
          });
        }
        d.setDate(d.getDate() + 1);
      }
      return out;
    },
    demander_creneau_groupe: function (a) {
      var g = groupeId(); if (!g) erreur('Réservé aux comptes des groupes');
      if (!(a.p_personnes >= 1) || a.p_accompagnants < 0) erreur('Nombre de personnes incorrect');
      var empl = Math.ceil((a.p_personnes + a.p_accompagnants) / 3);
      if (empPris(a.p_date, a.p_creneau) + empl > 10) erreur('Il n’y a plus assez d’emplacements libres sur ce créneau (' + empl + ' demandé(s)).');
      var id = uid();
      T('demandes_groupe').push({ id: id, groupe_id: g, date: a.p_date, creneau_id: a.p_creneau, nb_personnes: a.p_personnes, nb_accompagnants: a.p_accompagnants, emplacements: empl,
        besoins: a.p_besoins || [], commentaire: a.p_commentaire || '', statut: 'en_attente', motif: '', reservation_id: null, created_at: maintenant(), updated_at: maintenant() });
      courrielGroupe('groupe_demande', id);
      return id;
    },
    annuler_demande_groupe: function (a) {
      var d = T('demandes_groupe').find(function (x) { return x.id === a.p_id; }); if (!d) erreur('Demande introuvable');
      if (d.statut !== 'en_attente' && d.statut !== 'validee') erreur('Cette demande est déjà close.');
      var equipe = !groupeId();
      Object.assign(d, { statut: equipe ? 'annulee_equipe' : 'annulee_groupe', motif: a.p_motif || '', traite_at: maintenant(), updated_at: maintenant() });
      T('reservations').forEach(function (r) { if (r.statut === 'attente' && (r.demande_id === d.id || r.id === d.reservation_id)) r.statut = 'annule'; });
      courrielGroupe('groupe_statut', d.id);
      return null;
    },
    traiter_demande_groupe: function (a) {
      var d = T('demandes_groupe').find(function (x) { return x.id === a.p_id; }); if (!d) erreur('Demande introuvable');
      if (d.statut !== 'en_attente') erreur('Cette demande a déjà été traitée.');
      var resa = null;
      if (a.p_valider) {
        var g = T('groupes').find(function (x) { return x.id === d.groupe_id; }) || { nom: 'GROUPE' };
        resa = uid();
        T('reservations').push({ id: resa, date: d.date, creneau_id: d.creneau_id, nom: String(g.nom).toUpperCase(), prenom: '', accompagnants: 0, type: 'reserved', statut: 'attente',
          resa_type: 'groupe', nb_usagers: d.emplacements, groupe_id: d.groupe_id, demande_id: d.id, inscription_id: null, spot_id: null, created_at: maintenant() });
        Object.assign(d, { statut: 'validee', reservation_id: resa, motif: '', traite_at: maintenant(), updated_at: maintenant() });
      } else Object.assign(d, { statut: 'refusee', motif: a.p_motif || '', traite_at: maintenant(), updated_at: maintenant() });
      courrielGroupe('groupe_statut', d.id);
      return resa;
    },
    absences_groupe: function () { return 0; },
    demander_compte_groupe: function (a) {
      var id = uid();
      T('demandes_compte_groupe').push({ id: id, structure: a.p_structure, type_structure: a.p_type || 'Autre', referent_nom: a.p_nom, referent_fonction: a.p_fonction || '', referent_email: String(a.p_email || '').toLowerCase(),
        referent_tel: a.p_tel || '', commune: a.p_commune || '', message: a.p_message || '', statut: 'en_attente', motif: '', groupe_id: null, traite_at: null, created_at: maintenant() });
      courrielGroupe('groupe_compte_demande', id);
      return null;
    },
    refuser_compte_groupe: function (a) {
      var d = T('demandes_compte_groupe').find(function (x) { return x.id === a.p_id && x.statut === 'en_attente'; }); if (!d) erreur('Demande introuvable ou déjà traitée');
      Object.assign(d, { statut: 'refusee', motif: a.p_motif || '', traite_at: maintenant() });
      courrielGroupe('groupe_compte_refus', d.id);
      return null;
    },
    modifier_fiche_groupe: function (a) {
      var g = T('groupes').find(function (x) { return x.id === groupeId(); }); if (!g) erreur('Réservé aux comptes des groupes');
      Object.assign(g, { nom: a.p_nom, type_structure: a.p_type, referent_nom: a.p_referent_nom, referent_fonction: a.p_referent_fonction, referent_tel: a.p_tel, commune: a.p_commune, adresse: a.p_adresse });
      return null;
    },
    creneau_pour: function (a) {
      var c = T('creneaux').find(function (x) { return x.heure_debut.slice(0, 5) === String(a.p_debut).slice(0, 5) && x.heure_fin.slice(0, 5) === String(a.p_fin).slice(0, 5); });
      if (c) return c.id;
      var id = T('creneaux').reduce(function (m, x) { return Math.max(m, x.id); }, 0) + 1;
      T('creneaux').push({ id: id, label: String(a.p_debut).slice(0, 5).replace(':', 'h') + ' – ' + String(a.p_fin).slice(0, 5).replace(':', 'h'), heure_debut: String(a.p_debut).slice(0, 5) + ':00', heure_fin: String(a.p_fin).slice(0, 5) + ':00', capacite_resa: 25, capacite_walkin: 10 });
      return id;
    },
    conflits_grille: function () { return []; },
    evt_pointer: function (a) {
      var x = T('evenement_inscriptions').find(function (y) { return y.id === a.p_id; }); if (!x) erreur('Inscription introuvable.');
      x.arrivee_at = a.p_arrive ? maintenant() : null; return x.arrivee_at;
    },
    evt_verifier_piece: function (a) {
      var p = T('evenement_pieces').find(function (y) { return y.id === a.p_id; }); if (!p) erreur('Document introuvable.');
      if (!a.p_valide && !String(a.p_motif || '').trim()) erreur('Indiquez le motif du refus.');
      Object.assign(p, { statut: a.p_valide ? 'valide' : 'refuse', motif_refus: a.p_valide ? null : a.p_motif, verifie_at: maintenant() });
      if (!a.p_valide) noterCourriel('serveur', { action: 'evenement_piece_refusee', id: p.id });
      return null;
    },
    evt_inscrire_equipe: function (a) {
      var c = T('evenement_creneaux').find(function (x) { return x.id === a.p_creneau; }); if (!c) erreur('Créneau introuvable.');
      if (a.p_inscription && T('evenement_inscriptions').some(function (x) { return x.creneau_id === c.id && x.inscription_id === a.p_inscription && x.statut !== 'annule'; })) erreur('Cette personne est déjà inscrite à ce créneau.');
      if (!a.p_inscription && (!String(a.p_nom || '').trim() || !String(a.p_prenom || '').trim())) erreur('Indiquez le nom et le prénom.');
      var st = (a.p_forcer || c.places == null || placesPrises(c.id) + 1 + (a.p_accompagnants || 0) <= c.places) ? 'inscrit' : 'attente';
      T('evenement_inscriptions').push({ id: uid(), evenement_id: c.evenement_id, creneau_id: c.id, inscription_id: a.p_inscription || null,
        ext_nom: a.p_inscription ? null : String(a.p_nom).toUpperCase(), ext_prenom: a.p_inscription ? null : a.p_prenom, ext_telephone: a.p_inscription ? null : a.p_telephone,
        accompagnants: a.p_accompagnants || 0, statut: st, ajoute_par: (compte() || {}).id, created_at: maintenant(), updated_at: maintenant() });
      return st;
    },
    evt_retirer_equipe: function (a) { T('evenement_inscriptions').forEach(function (x) { if (x.id === a.p_id) { x.statut = 'annule'; x.updated_at = maintenant(); } }); return null; },
    evt_deposer_piece: function (a) {
      var d = T('evenement_documents').find(function (x) { return x.id === a.p_document; }); if (!d) erreur('Document introuvable.');
      var m = moi(), ei = a.p_evt_inscription && T('evenement_inscriptions').find(function (x) { return x.id === a.p_evt_inscription; });
      var ins = ei ? ei.inscription_id : m && m.id, ext = ei && !ei.inscription_id ? ei.id : null;
      var p = T('evenement_pieces').find(function (x) { return x.document_id === d.id && (ins ? x.inscription_id === ins : x.evt_inscription_id === ext); });
      var champs = { chemin: a.p_chemin, nom_fichier: a.p_nom, type_mime: a.p_type, statut: 'a_verifier', motif_refus: null, created_at: maintenant() };
      if (p) Object.assign(p, champs); else { p = Object.assign({ id: uid(), document_id: d.id, evenement_id: d.evenement_id, inscription_id: ins || null, evt_inscription_id: ext }, champs); T('evenement_pieces').push(p); }
      return p.id;
    },
    relance_ancien: function () { return null; },
    repondre_ancien: function () { return null; },
    // Planning
    save_planning: function (a) {
      var ts = maintenant(), s = T('planning_state').find(function (x) { return x.id === a.p_id; });
      if (s) { s.data = a.p_data; s.updated_at = ts; } else T('planning_state').push({ id: a.p_id, data: a.p_data, updated_at: ts });
      if (a.p_public) {
        var pub = T('planning_publie').find(function (x) { return x.id === a.p_id; });
        if (pub) { pub.data = a.p_public; pub.updated_at = ts; } else T('planning_publie').push({ id: a.p_id, data: a.p_public, updated_at: ts });
      }
      return ts;
    },
    marquer_vus: function () { return null; },
    noter_changements: function () { return null; },
    sauvegarder_maintenant: function () { return null; },
    numero_astreinte: function () { return '06 00 00 00 00'; },
    mon_calendrier: function () { return 'demo'; },
    repondre_renfort: function (a) {
      var r = T('planning_renfort_reponses').find(function (x) { return x.id === a.p_id; });
      if (r) { r.dispo = a.p_dispo; r.repondu_at = maintenant(); }
      return 'ok';
    },
    trombi_retirer: function (a) { tables.trombinoscope = T('trombinoscope').filter(function (x) { return x.user_id !== a.p_user; }); return null; },
    valider_recrue: function (a) { var r = T('recrues').find(function (x) { return x.id === a.p_id; }); if (r) r.statut = 'valide'; return null; },
    // Visites médicales et sessions PSC1 (migration-recrutement-rdv.sql), version simplifiée : pas de contrôle de rôle
    choisir_visite: function (a) {
      var v = a.p_visite ? T('recrutement_visites').find(function (x) { return x.id === a.p_visite; }) : null;
      if (a.p_visite && !v) erreur('Ce créneau n’existe plus. Choisissez-en un autre.');
      if (v && v.recrue_id && v.recrue_id !== a.p_recrue) erreur('Ce créneau vient d’être pris. Choisissez-en un autre.');
      T('recrutement_visites').forEach(function (x) { if (x.recrue_id === a.p_recrue && x !== v) { x.recrue_id = null; x.choisi_at = null; x.sur_place = false; } });
      if (v) { if (v.recrue_id !== a.p_recrue) v.sur_place = false; v.recrue_id = a.p_recrue; v.choisi_at = maintenant(); }
      var r = T('recrues').find(function (x) { return x.id === a.p_recrue; }); if (r) r.visite_medicale = v ? v.date : null;
      return null;
    },
    choisir_psc1: function (a) {
      var r = T('recrues').find(function (x) { return x.id === a.p_recrue; }); if (r) r.psc1_session_id = a.p_session || null;
      return null;
    },
  };
  // Une erreur levée par une fonction simulée devient une erreur Supabase (message affiché par le site)
  Object.keys(RPC).forEach(function (k) {
    var f = RPC[k];
    RPC[k] = function (a, t) { try { return f(a || {}, t); } catch (e) { if (e.demo) throw e; console.error('Démo, fonction ' + k, e); throw e; } };
  });

  var FONCTIONS = {
    courriel: function (c) {
      if (c && c.action === 'comptes_liste') {
        return { comptes: Object.keys(comptes).filter(function (k) { return k === 'equipe' || k === 'responsable'; }).map(function (k) {
          var x = comptes[k]; return { id: x.id, email: x.email, prenom: x.user_metadata.prenom, nom: x.user_metadata.nom, profil: x.app_metadata.profil, derniere_connexion: maintenant(), invitation_acceptee: true };
        }), profils: T('profils') };
      }
      noterCourriel('courriel', c); return { success: true };
    },
    mailing: function (c) {
      var a = c && c.action, jour = { quota: 250, envoyes: 0, restant: 250 };
      if (a === 'options') return { success: true, jour: jour, villes: [], evenements: T('evenements').map(function (e) { return { id: e.id, titre: e.titre, debut: e.debut, annule: e.annule, evenement_creneaux: T('evenement_creneaux').filter(function (x) { return x.evenement_id === e.id; }) }; }) };
      if (a === 'apercu') return { success: true, total: 36, exclus: 2, exemples: tables.inscriptions.slice(0, 5).map(function (i) { return i.prenom + ' ' + i.nom; }), jour: jour };
      noterCourriel('mailing', c);
      if (a === 'essai') return { success: true, a: (compte() || {}).email };
      return { success: true, id: uid(), total: 36, exclus: 2, partis: 36, jour: jour };
    },
  };
  ['invite-user', 'send-refusal-email', 'submit-reply', 'inviter-recrue'].forEach(function (n) { FONCTIONS[n] = function (c) { noterCourriel(n, c); return { success: true }; }; });

  // ── 6. Interception des requêtes vers Supabase ──
  function entetesObjet(h) {
    var o = {};
    if (!h) return o;
    if (typeof h.forEach === 'function' && !Array.isArray(h)) h.forEach(function (v, k) { o[k] = v; });
    else if (Array.isArray(h)) h.forEach(function (p) { o[p[0]] = p[1]; });
    else Object.keys(h).forEach(function (k) { o[k] = h[k]; });
    return o;
  }
  var IMAGE_FICTIVE = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260"><rect width="100%" height="100%" fill="#eef1f6"/><text x="50%" y="50%" font-family="sans-serif" font-size="20" fill="#1a2340" text-anchor="middle">Document fictif (démo)</text></svg>');
  window.fetch = function (entree, init) {
    var url = typeof entree === 'string' ? entree : entree && entree.url ? entree.url : String(entree);
    if (!/^https:\/\/[^/]+\.supabase\.co\//.test(url)) return vraiFetch(entree, init);
    init = init || {};
    var methode = (init.method || (entree && entree.method) || 'GET').toUpperCase();
    var entetes = entetesObjet(init.headers || (entree && entree.headers));
    return pret.then(function () {
      var c = compte() || {};
      // Règles d'accès minimales : un groupe ne voit que ses demandes
      if (methode === 'GET' && /\/rest\/v1\/demandes_groupe(\?|$)/.test(url) && groupeId() && !/groupe_id=/.test(url)) url += (url.indexOf('?') < 0 ? '?' : '&') + 'groupe_id=eq.' + groupeId();
      var r;
      try {
        r = base.repondre(url, entetes.Accept || entetes.accept, { method: methode, headers: entetes, postData: typeof init.body === 'string' ? init.body : null });
      } catch (e) {
        r = { __brut: JSON.stringify({ message: e.message, code: 'P0001', details: null, hint: null }), __code: 400 };
      }
      if (/\/auth\/v1\//.test(url)) r = { __brut: JSON.stringify(c) };
      if (/\/storage\/v1\/object\/sign\//.test(url)) {
        var b = JSON.parse(r.__brut || 'null');
        if (Array.isArray(b)) b.forEach(function (x) { x.signedURL = IMAGE_FICTIVE; x.signedUrl = IMAGE_FICTIVE; }); else if (b) { b.signedURL = IMAGE_FICTIVE; b.signedUrl = IMAGE_FICTIVE; }
        r.__brut = JSON.stringify(b);
      }
      if (methode !== 'GET' && methode !== 'HEAD') enregistrer();
      var h = new Headers({ 'Content-Type': r.__type || 'application/json' });
      (r.__entetes || []).forEach(function (x) { h.set(x.name, x.value); });
      var corps = r.__base64 !== undefined ? Uint8Array.from(atob(r.__base64), function (ch) { return ch.charCodeAt(0); }) : (r.__brut !== undefined ? r.__brut : JSON.stringify(r));
      var statut = r.__code || 200;
      return new Response(statut === 204 || methode === 'HEAD' ? null : corps, { status: statut, headers: h });
    });
  };

  // Temps réel : une fausse connexion qui accepte les abonnements et ne reçoit rien
  var VraiWS = window.WebSocket;
  function FauxWS(url) {
    if (!/supabase\.co/.test(String(url))) return new VraiWS(url, arguments[1]);
    var ws = this; ws.url = url; ws.readyState = 0; ws.binaryType = 'blob';
    setTimeout(function () { ws.readyState = 1; if (ws.onopen) ws.onopen({}); }, 20);
    ws.send = function (txt) {
      var m; try { m = JSON.parse(txt); } catch (e) { return; }
      var tab = Array.isArray(m), topic = tab ? m[2] : m.topic, ev = tab ? m[3] : m.event, ref = tab ? m[1] : m.ref, jr = tab ? m[0] : m.join_ref, pl = (tab ? m[4] : m.payload) || {};
      var rep = { status: 'ok', response: {} };
      if (ev === 'phx_join') rep.response = { postgres_changes: ((pl.config && pl.config.postgres_changes) || []).map(function (b, i) { return Object.assign({ id: i + 1 }, b); }) };
      var msg = tab ? JSON.stringify([jr, ref, topic, 'phx_reply', rep]) : JSON.stringify({ topic: topic, event: 'phx_reply', payload: rep, ref: ref, join_ref: jr });
      setTimeout(function () { if (ws.readyState === 1 && ws.onmessage) ws.onmessage({ data: msg }); }, 10);
    };
    ws.close = function () { ws.readyState = 3; if (ws.onclose) ws.onclose({ code: 1000 }); };
    ws.addEventListener = function (t, f) { ws['on' + t] = f; };
    ws.removeEventListener = function () {};
  }
  FauxWS.CONNECTING = 0; FauxWS.OPEN = 1; FauxWS.CLOSING = 2; FauxWS.CLOSED = 3;
  window.WebSocket = FauxWS;

  // ── 7. Bandeau « Mode démo » ──
  var bandeau = null;
  function echap(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function majBandeau() {
    if (!bandeau) return;
    var n = courriels().length, b = bandeau.querySelector('[data-demo=courriels]');
    if (b) b.textContent = 'E-mails (' + n + ')';
  }
  function ouvrirPanneau(html, titre) {
    var p = bandeau.querySelector('.demo-panneau');
    if (!p.hidden && p.dataset.titre === titre) { p.hidden = true; return; }
    p.dataset.titre = titre; p.innerHTML = '<div class="demo-p-tete"><strong>' + echap(titre) + '</strong><button type="button" data-demo="fermer" aria-label="Fermer">✕</button></div>' + html;
    p.hidden = false;
  }
  function changerRole(r) {
    if (!comptes[r]) return;
    ss.setItem('hp_demo_role', r); ss.setItem('hp_demo_compte', JSON.stringify(comptes[r]));
    location.href = RACINE + ACCUEIL[r];
  }
  window.HandiplageDemo = {
    changerRole: function (r) { pret.then(function () { changerRole(r); }); },
    remettreAZero: function () { remI.call(ls, CLE_DONNEES); remI.call(ls, CLE_COURRIELS); clearTimeout(minuterie); minuterie = null; tables = null; },
    quitter: function () { ['hp_demo', 'hp_demo_role', 'hp_demo_compte', 'hp_demo_t0'].forEach(function (k) { ss.removeItem(k); }); },
    roles: NOMS_ROLES,
  };
  function installerBandeau() {
    if (/\/demo\/(index\.html)?$/.test(location.pathname) || !compte()) return;
    var st = document.createElement('style');
    st.textContent = '.demo-bandeau{position:fixed;left:12px;bottom:12px;z-index:2147483000;font:600 13px/1.3 system-ui,sans-serif;color:#1a2340;max-width:calc(100vw - 24px)}'
      + '.demo-pilule{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 8px 6px 12px;border-radius:14px;background:#fff3e0;border:2px solid #f0b46a;box-shadow:0 6px 20px rgba(26,35,64,.18)}'
      + '.demo-pilule b{color:#8a4b00}.demo-bandeau button{font:inherit;min-height:32px;padding:4px 10px;border-radius:9px;border:1px solid #f0b46a;background:#fff;color:#1a2340;cursor:pointer}'
      + '.demo-bandeau button:hover{background:#ffe2b8}.demo-bandeau button:focus-visible{outline:3px solid #1a2340;outline-offset:2px}'
      + '.demo-panneau{margin-bottom:8px;width:min(440px,calc(100vw - 24px));max-height:60vh;overflow:auto;padding:12px;border-radius:14px;background:#fff;border:2px solid #f0b46a;box-shadow:0 6px 20px rgba(26,35,64,.18)}'
      + '.demo-p-tete{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}.demo-panneau ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}'
      + '.demo-panneau li{padding:8px;border-radius:10px;background:#f6f7fa;font-weight:400}.demo-panneau pre{white-space:pre-wrap;font-size:11px;margin:6px 0 0;max-height:140px;overflow:auto}'
      + '.demo-roles{display:grid;gap:6px}.demo-roles button{text-align:left}.demo-roles button[aria-current=true]{background:#1a2340;color:#fff;border-color:#1a2340}'
      + '.demo-replier{display:none}.demo-actions{display:contents}'
      + '@media (max-width:860px){.demo-bandeau.planning{bottom:84px}.demo-replier{display:inline-flex}.demo-pilule>b,.demo-pilule>span:not(.demo-actions){display:none}.demo-actions{display:none}.demo-bandeau.ouvert .demo-actions{display:flex;flex-wrap:wrap;gap:6px;width:100%}.demo-pilule{padding:4px}.demo-replier{background:#fff3e0!important;border:0!important;color:#8a4b00!important;font-weight:700!important}}'
      + '@media print{.demo-bandeau{display:none}}';
    document.head.appendChild(st);
    bandeau = document.createElement('div');
    bandeau.className = 'demo-bandeau' + (location.pathname.indexOf('/planning/') >= 0 ? ' planning' : ''); bandeau.setAttribute('role', 'region'); bandeau.setAttribute('aria-label', 'Mode démo');
    var r = ss.getItem('hp_demo_role');
    bandeau.innerHTML = '<div class="demo-panneau" hidden></div><div class="demo-pilule"><b>Mode démo</b><span>· données fictives · ' + echap(NOMS_ROLES[r] || '') + '</span>'
      + '<button type="button" class="demo-replier" data-demo="replier" aria-expanded="false">Mode démo · ' + echap(NOMS_ROLES[r] || '') + ' ▾</button><span class="demo-actions"><button type="button" data-demo="role">Changer de rôle</button><button type="button" data-demo="courriels">E-mails (0)</button><button type="button" data-demo="zero">Remettre à zéro</button><button type="button" data-demo="quitter">Quitter</button></span></div>';
    document.body.appendChild(bandeau);
    majBandeau();
    bandeau.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var a = b.dataset.demo;
      if (a === 'replier') { var o = bandeau.classList.toggle('ouvert'); b.setAttribute('aria-expanded', String(o)); if (!o) bandeau.querySelector('.demo-panneau').hidden = true; }
      if (a === 'fermer') bandeau.querySelector('.demo-panneau').hidden = true;
      if (a === 'role') ouvrirPanneau('<div class="demo-roles">' + Object.keys(NOMS_ROLES).map(function (k) { return '<button type="button" data-role="' + k + '" aria-current="' + (k === r) + '">' + NOMS_ROLES[k] + '</button>'; }).join('') + '</div>', 'Jouer le rôle de…');
      if (b.dataset.role) changerRole(b.dataset.role);
      if (a === 'courriels') {
        var l = courriels();
        ouvrirPanneau(l.length ? '<p style="margin:0 0 8px;font-weight:400">Ces e-mails seraient partis sur le vrai site. Le texte exact est rédigé par le serveur : la démo montre la demande d’envoi.</p><ul>'
          + l.map(function (m) { return '<li><strong>' + echap(m.action || m.source) + '</strong>' + (m.destinataire ? ' → ' + echap(m.destinataire) : '') + (m.sujet ? '<br>« ' + echap(m.sujet) + ' »' : '')
            + '<br><small>' + echap(new D(m.quand).toLocaleString('fr-FR')) + ' · ' + echap(m.source) + '</small><details><summary>Détails</summary><pre>' + echap(m.details) + '</pre></details></li>'; }).join('') + '</ul>'
          : '<p style="margin:0;font-weight:400">Aucun e-mail pour l’instant. Réservez, validez une demande ou envoyez un mailing : ce qui serait envoyé s’affiche ici.</p>', 'E-mails qui seraient partis');
      }
      if (a === 'zero' && confirm('Remettre la démo à zéro ? Toutes les modifications faites dans la démo seront effacées.')) { window.HandiplageDemo.remettreAZero(); location.reload(); }
      if (a === 'quitter') { window.HandiplageDemo.quitter(); location.href = RACINE + 'login.html'; }
    });
  }
  if (document.body) installerBandeau(); else document.addEventListener('DOMContentLoaded', installerBandeau);
})();
