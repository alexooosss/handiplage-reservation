// js/usager-evenements.js
// Case « Événements » de l'espace usager : handiplongée, ateliers… créés par les responsables.
// Aperçu replié (date, titre, une pastille d'état) ; au clic, le détail et les créneaux.
// Chaque créneau a ses places et sa liste d'attente (passage automatique et e-mail quand une place se libère).
// Selon l'événement : un seul créneau par personne, ou plusieurs. Une place = une personne (usager + accompagnants).
// Inscription et désinscription passent par un récapitulatif à confirmer.
'use strict';

function renderEvenements(container, inscription, showView) {
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var heure = function (iso) { return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h'); };
  var jourLong = function (iso) { var t = new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); return t.charAt(0).toUpperCase() + t.slice(1); };
  var horaire = function (c) { return heure(c.debut) + (c.fin ? ' – ' + heure(c.fin) : ''); };
  var quandCreneau = function (c) { return jourLong(c.debut) + ' · ' + horaire(c); };
  var pl = function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); };
  var auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  var ico = function (d) { return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var ICO = {
    date: ico('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    heure: ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    lieu: ico('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    places: ico('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.8c1.7.7 2.8 2.5 3 5.2"/>'),
    limite: ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5"/><path d="M12 16h.01"/>'),
  };

  // Espace groupe : consultation seulement (les inscriptions aux événements sont individuelles)
  var groupe = inscription && inscription.groupe;
  container.innerHTML = '<button class="usager-back" id="evt-back">← Accueil</button>'
    + '<h1 class="usager-evt-titre">Événements</h1>'
    + (groupe
      ? '<p class="usager-evt-intro">Handiplongée, ateliers, sorties… Touchez un événement pour voir le détail. Les inscriptions aux événements sont individuelles : pour venir en groupe un jour d\'événement, demandez le créneau de groupe correspondant.</p>'
      : '<p class="usager-evt-intro">Handiplongée, ateliers, sorties… Touchez un événement pour voir le détail et vous inscrire. Si c\'est complet, vous passez sur la liste d\'attente et nous vous prévenons par e-mail dès qu\'une place se libère.</p>')
    + '<div id="evt-liste" aria-live="polite"><p class="usager-evt-vide">Chargement…</p></div>';
  document.getElementById('evt-back').addEventListener('click', function () { showView('accueil'); });
  var liste = document.getElementById('evt-liste');
  var ouverts = {};   // aperçus dépliés (gardés après une inscription ou une désinscription)

  // Places d'un créneau : phrase, niveau (couleur) et jauge des places RESTANTES
  // (pleine au départ ; vert au-delà de la moitié, orange jusqu'au quart, rouge en dessous)
  function places(c) {
    if (c.places == null) return { txt: 'Sans limite de places', niveau: 'beaucoup', complet: false, jauge: '' };
    var part = Math.max(0, Math.min(1, c.places_restantes / c.places));
    var niveau = part > 0.5 ? 'beaucoup' : part > 0.25 ? 'moitie' : 'peu';
    var complet = c.places_restantes <= 0;
    return { niveau: niveau, complet: complet,
      txt: complet ? 'Complet : liste d\'attente ouverte' : pl(c.places_restantes, 'place') + ' libre' + (c.places_restantes > 1 ? 's' : '') + ' sur ' + c.places,
      jauge: '<span class="usager-evt-jauge ' + niveau + '" aria-hidden="true"><span style="width:' + Math.round(part * 100) + '%"></span></span>' };
  }
  function creneauClos(e, c) { return e.annule || new Date(c.debut) < new Date() || (e.date_limite && e.date_limite < auj); }

  // Pastille de l'aperçu : une seule information, la plus utile
  function pastille(e) {
    var crs = e.creneaux, ouv = crs.filter(function (c) { return !creneauClos(e, c); });
    if (e.annule) return ['ko', 'Annulé'];
    if (groupe) return ouv.length ? ['ok', crs.length > 1 ? crs.length + ' créneaux' : 'À venir'] : ['gris', 'Passé'];
    if (crs.some(function (c) { return c.mon_statut === 'inscrit'; })) return ['ok', '✓ Vous êtes inscrit·e'];
    if (crs.some(function (c) { return c.mon_statut === 'attente'; })) return ['att', 'Liste d\'attente'];
    if (!ouv.length) return ['gris', 'Inscriptions closes'];
    if (crs.length > 1) {
      var libres = ouv.filter(function (c) { return c.places == null || c.places_restantes > 0; }).length;
      return libres ? ['ok', crs.length + ' créneaux · places libres'] : ['ko', crs.length + ' créneaux · complet'];
    }
    var p = places(crs[0]);
    if (crs[0].places == null) return ['ok', 'Places libres'];
    if (p.complet) return ['ko', 'Complet'];
    return [p.niveau === 'peu' ? 'ko' : p.niveau === 'moitie' ? 'moyen' : 'ok', pl(crs[0].places_restantes, 'place') + (p.niveau === 'peu' ? ' : presque complet' : ' libre' + (crs[0].places_restantes > 1 ? 's' : ''))];
  }

  async function charger(message) {
    var r = await supabaseClient.rpc('mes_evenements');
    if (r.error) { liste.innerHTML = '<p class="usager-evt-vide">Les événements ne sont pas disponibles pour le moment.</p>'; return; }
    // Une désinscription garde sa ligne en base (statut « annule ») : seuls « inscrit » et « attente » comptent
    var actif = function (c) { return Object.assign({}, c, c.mon_statut === 'inscrit' || c.mon_statut === 'attente' ? {} : { mon_statut: null, mes_accompagnants: null, mon_rang: null }); };
    var evts = (r.data || []).map(function (e) { return Object.assign({}, e, { creneaux: (e.creneaux || []).map(actif).sort(function (a, b) { return a.debut < b.debut ? -1 : 1; }) }); })
      .filter(function (e) { return e.creneaux.length; });
    if (!evts.length) { liste.innerHTML = '<p class="usager-evt-vide">Aucun événement à venir pour l\'instant. Revenez bientôt !</p>'; return; }
    var valide = inscription && inscription.statut === 'valide';
    // Documents à fournir (migration-evenements-documents.sql) : demandés par l'événement, et ceux déjà déposés
    var docs = [], pieces = [];
    var ids = evts.map(function (e) { return e.id; });
    var rd = await supabaseClient.from('evenement_documents').select('*').in('evenement_id', ids).order('ordre');
    if (!rd.error) {
      docs = rd.data || [];
      var rp = docs.length ? await supabaseClient.from('evenement_pieces').select('*').in('evenement_id', ids) : { data: [] };
      pieces = rp.error ? [] : (rp.data || []);
    }
    var docsDe = function (e) { return docs.filter(function (d) { return d.evenement_id === e.id; }); };
    var pieceDe = function (d) { return pieces.find(function (p) { return p.document_id === d.id && inscription && p.inscription_id === inscription.id; }) || null; };
    var aFaire = function (e) { return docsDe(e).filter(function (d) { var p = pieceDe(d); return !p || p.statut === 'refuse'; }); };
    // Bloc « Documents à fournir » : chaque document, son modèle, son état et le bouton pour le déposer
    function blocDocuments(e, inscrit) {
      var ds = docsDe(e);
      if (!ds.length) return '';
      return '<section class="usager-evt-docs" aria-labelledby="evt-docs-' + e.id + '"><h3 class="usager-evt-crs-titre" id="evt-docs-' + e.id + '">Documents à fournir</h3>'
        + '<p class="usager-evt-crs-aide">' + (inscrit ? 'Déposez-les ici : une photo prise avec votre téléphone ou un PDF (10 Mo au plus). L\'équipe les vérifie.'
            : groupe ? 'Chaque participant les fournit lors de son inscription.' : 'Vous pourrez les déposer ici une fois inscrit·e.') + '</p>'
        + '<ul class="usager-evt-docs-liste">' + ds.map(function (d) {
          var p = inscrit ? pieceDe(d) : null, et = p ? p.statut : 'manquant';
          var etat = !inscrit ? ''
            : et === 'valide' ? '<p class="usager-evt-doc-etat ok">✓ Validé par l\'équipe</p>'
            : et === 'a_verifier' ? '<p class="usager-evt-doc-etat att">Envoyé le ' + new Date(p.depose_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ' : en cours de vérification</p>'
            : et === 'refuse' ? '<p class="usager-evt-doc-etat att"><b>Refusé :</b> ' + esc(p.motif_refus || '') + '. Déposez un nouveau document.</p>'
            : '<p class="usager-evt-doc-etat att">À fournir</p>';
          return '<li class="usager-evt-doc">'
            + '<b class="usager-evt-doc-nom">' + esc(d.nom) + '</b>'
            + (d.consigne ? '<span class="usager-evt-doc-consigne">' + esc(d.consigne) + '</span>' : '')
            + etat
            + '<div class="usager-evt-doc-acts">'
            +   (d.modele_chemin ? '<button type="button" class="usager-btn usager-evt-doc-btn" data-modele="' + esc(d.modele_chemin) + '">Télécharger le modèle<span class="sr-only"> : ' + esc(d.nom) + '</span></button>' : '')
            +   (p ? '<button type="button" class="usager-btn usager-evt-doc-btn" data-mon-doc="' + esc(p.chemin) + '">Voir mon document</button>' : '')
            +   (inscrit && et !== 'valide' ? '<button type="button" class="usager-btn usager-btn-primary usager-evt-doc-btn" data-deposer="' + d.id + '">'
                  + (p ? 'Envoyer un autre document' : 'Déposer le document') + '<span class="sr-only"> : ' + esc(d.nom) + '</span></button>'
                  + '<input type="file" class="usager-evt-fichier sr-only" tabindex="-1" aria-hidden="true" accept="' + EvtPieces.ACCEPT + '">' : '')
            + '</div>'
            + '<p class="usager-evt-doc-msg" role="status"></p></li>';
        }).join('') + '</ul>'
        + (inscrit ? '<p class="usager-evt-crs-aide">Vos documents sont supprimés automatiquement un mois après l\'événement.</p>' : '')
        + '</section>';
    }

    liste.innerHTML = (message ? '<p class="usager-evt-msg" role="status">' + esc(message) + '</p>' : '') + evts.map(function (e) {
      var d = new Date(e.creneaux[0].debut), plusieurs = e.creneaux.length > 1;
      var ouvert = ouverts[e.id] || evts.length === 1;
      var p0 = pastille(e);
      var monCreneau = e.creneaux.find(function (c) { return c.mon_statut === 'inscrit' || c.mon_statut === 'attente'; });
      // Inscrit·e avec un document manquant ou refusé : c'est l'information la plus utile
      if (monCreneau && !e.annule && aFaire(e).length) {
        p0 = aFaire(e).some(function (d) { return pieceDe(d); }) ? ['att', 'Document refusé : à redéposer'] : ['att', 'Document à fournir'];
      }
      var bloque = !e.plusieurs_creneaux && monCreneau;   // un seul créneau par personne, déjà pris
      var peutChoisir = valide && !e.annule && !bloque && e.creneaux.some(function (c) { return !creneauClos(e, c) && !c.mon_statut; });
      var premier = jourLong(e.creneaux[0].debut), dernier = jourLong(e.creneaux[e.creneaux.length - 1].debut);

      // Infos générales
      var infos = '<dl class="usager-evt-infos">'
        + (plusieurs ? '<div><dt>' + ICO.date + 'Dates</dt><dd>' + (premier === dernier ? premier : 'Du ' + premier.toLowerCase() + ' au ' + dernier.toLowerCase()) + '</dd></div>'
                     : '<div><dt>' + ICO.date + 'Date</dt><dd>' + premier + '</dd></div><div><dt>' + ICO.heure + 'Horaire</dt><dd>' + horaire(e.creneaux[0]) + '</dd></div>')
        + (e.lieu ? '<div><dt>' + ICO.lieu + 'Lieu</dt><dd>' + esc(e.lieu) + '</dd></div>' : '')
        + (!plusieurs ? '<div><dt>' + ICO.places + 'Places</dt><dd>' + places(e.creneaux[0]).txt + places(e.creneaux[0]).jauge + '</dd></div>' : '')
        + (e.date_limite && e.date_limite >= auj && !e.annule ? '<div><dt>' + ICO.limite + 'Inscription</dt><dd>jusqu\'au ' + new Date(e.date_limite + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</dd></div>' : '')
        + '</dl>';

      // « Qui vient ? » (une fois pour l'événement) : Seul·e · +1 · +2
      var qui = '';
      if (peutChoisir && e.accompagnants_max > 0) {
        var choix = '';
        for (var a = 0; a <= e.accompagnants_max; a++) {
          choix += '<label class="usager-evt-choix"><input type="radio" name="acc-' + e.id + '" value="' + a + '"' + (a === 0 ? ' checked' : '') + '>'
            + '<span>' + (a === 0 ? 'Seul·e' : '<span aria-hidden="true">+' + a + '</span><span class="sr-only">Avec ' + a + ' accompagnant' + (a > 1 ? 's' : '') + '</span>') + '</span></label>';
        }
        qui = '<fieldset class="usager-evt-qui"><legend>Qui vient ? <span class="usager-evt-qui-aide">(vous + vos accompagnants)</span></legend><div class="usager-evt-choix-liste">' + choix + '</div></fieldset>';
      }

      // Créneaux : chacun ses places et son bouton
      var creneaux = e.creneaux.map(function (c, i) {
        var p = places(c), clos = creneauClos(e, c);
        var etat = c.mon_statut === 'inscrit' ? '<p class="usager-evt-etat ok">✓ Vous êtes inscrit·e' + (c.mes_accompagnants ? ', avec ' + pl(c.mes_accompagnants, 'accompagnant') : '') + '</p>'
          : c.mon_statut === 'attente' ? '<p class="usager-evt-etat att">Liste d\'attente : ' + c.mon_rang + (c.mon_rang === 1 ? 're' : 'e') + ' position. Nous vous préviendrons par e-mail.</p>' : '';
        var action = '';
        if (c.mon_statut) {
          if (!e.annule && new Date(c.debut) > new Date()) action = '<button type="button" class="usager-btn usager-evt-desinscrire" data-c="' + c.id + '">' + (c.mon_statut === 'attente' ? 'Quitter la liste d\'attente' : 'Me désinscrire') + '</button>';
        } else if (e.annule) {
          action = '';
        } else if (clos) {
          action = '<p class="usager-evt-clos">Les inscriptions sont closes.</p>';
        } else if (groupe) {
          // Un bouton par jour : demander le créneau de groupe de cette date
          var jourC = new Date(c.debut).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
          var dejaVu = e.creneaux.slice(0, i).some(function (x) { return new Date(x.debut).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) === jourC; });
          action = dejaVu ? '' : '<button type="button" class="usager-btn usager-btn-primary usager-evt-groupe" data-date="' + jourC + '">Demander un créneau de groupe le '
            + new Date(c.debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) + '</button>';
        } else if (!valide) {
          action = i === 0 ? '<p class="usager-evt-clos">L\'inscription aux événements est ouverte une fois votre inscription à la Handiplage validée.</p>' : '';
        } else if (bloque) {
          action = '<p class="usager-evt-clos">Déjà inscrit·e à un autre créneau</p>';
        } else {
          action = '<button type="button" class="usager-btn usager-btn-primary usager-evt-inscrire" data-c="' + c.id + '">'
            + (p.complet ? 'M\'inscrire sur la liste d\'attente' : plusieurs ? 'Choisir ce créneau' : 'Je m\'inscris') + '</button>';
        }
        if (!plusieurs) return '<div class="usager-evt-unique">' + etat + action + '</div>';
        return '<li class="usager-evt-cr' + (c.mon_statut === 'inscrit' ? ' inscrit' : '') + '">'
          // Tous le même jour : la date est déjà en haut, seule l'heure est utile
          + '<div class="usager-evt-cr-quand">' + (premier === dernier ? '' : '<b>' + jourLong(c.debut) + '</b>') + '<span>' + horaire(c) + '</span></div>'
          + '<div class="usager-evt-cr-places">' + p.txt + p.jauge + '</div>'
          + etat + action + '</li>';
      }).join('');

      return '<article class="usager-card usager-evt' + (ouvert ? ' ouvert' : '') + (e.annule ? ' annule' : '') + (monCreneau && monCreneau.mon_statut === 'inscrit' ? ' inscrit' : '') + '">'
        + '<h2 class="usager-evt-h"><button type="button" class="usager-evt-tete" aria-expanded="' + ouvert + '" aria-controls="evt-corps-' + e.id + '" data-ouvrir="' + e.id + '">'
        +   '<span class="usager-evt-cal" aria-hidden="true"><span>' + d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '') + '</span><b>' + d.getDate() + '</b><span>' + d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '') + '</span></span>'
        +   '<span class="usager-evt-resume"><span class="usager-card-title">' + esc(e.titre) + '</span>'
        +   '<span class="sr-only">' + esc(premier) + ', </span>'
        +   '<span class="usager-evt-chip ' + p0[0] + '">' + esc(p0[1]) + '</span></span>'
        +   '<span class="usager-evt-chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>'
        +   '<span class="sr-only usager-evt-etat-lecteur">' + (ouvert ? ' (replier)' : ' (voir le détail)') + '</span>'
        + '</button></h2>'
        + '<div class="usager-evt-corps" id="evt-corps-' + e.id + '"' + (ouvert ? '' : ' hidden') + '>'
        + infos
        + (e.description ? '<p class="usager-evt-desc">' + esc(e.description).replace(/\n/g, '<br>') + '</p>' : '')
        + blocDocuments(e, !!monCreneau && !e.annule)
        + qui
        + (plusieurs ? '<h3 class="usager-evt-crs-titre">' + (e.plusieurs_creneaux ? 'Choisissez vos créneaux' : 'Choisissez votre créneau') + '</h3>'
            + '<p class="usager-evt-crs-aide">' + (e.plusieurs_creneaux ? 'Vous pouvez vous inscrire à plusieurs créneaux.' : 'Un seul créneau par personne.') + '</p>'
            + '<ul class="usager-evt-crs">' + creneaux + '</ul>'
          : creneaux)
        + '</div></article>';
    }).join('');

    // Documents : télécharger le modèle, voir son document, déposer (photo ou PDF)
    liste.querySelectorAll('[data-modele], [data-mon-doc]').forEach(function (b) {
      b.addEventListener('click', function () { EvtPieces.ouvrir(b.dataset.modele || b.dataset.monDoc); });
    });
    liste.querySelectorAll('[data-deposer]').forEach(function (b) {
      var entree = b.parentNode.querySelector('.usager-evt-fichier'), etat = b.closest('.usager-evt-doc').querySelector('.usager-evt-doc-msg');
      b.addEventListener('click', function () { entree.value = ''; entree.click(); });
      entree.addEventListener('change', async function () {
        var f = entree.files && entree.files[0], d = docs.find(function (x) { return x.id === b.dataset.deposer; });
        if (!f || !d) return;
        var m = EvtPieces.verifier(f);
        if (m) { etat.textContent = m; return; }
        b.disabled = true; etat.textContent = 'Envoi de « ' + f.name + ' »…';
        ouverts[d.evenement_id] = true;
        try { await EvtPieces.deposer(d, null, inscription.id, f); }
        catch (x) { b.disabled = false; etat.textContent = 'Envoi impossible : ' + x.message; return; }
        charger('Document « ' + d.nom + ' » envoyé. L\'équipe va le vérifier.');
      });
    });

    liste.querySelectorAll('.usager-evt-groupe').forEach(function (b) {
      b.addEventListener('click', function () { showView('reserver', { date: b.dataset.date }); });
    });

    // Déplier / replier un aperçu
    liste.querySelectorAll('[data-ouvrir]').forEach(function (t) {
      t.addEventListener('click', function () {
        var id = t.dataset.ouvrir, carte = t.closest('.usager-evt'), corps = document.getElementById('evt-corps-' + id);
        var ouvrir = corps.hidden;
        corps.hidden = !ouvrir; ouverts[id] = ouvrir;
        carte.classList.toggle('ouvert', ouvrir);
        t.setAttribute('aria-expanded', String(ouvrir));
        t.querySelector('.usager-evt-etat-lecteur').textContent = ouvrir ? ' (replier)' : ' (voir le détail)';
      });
    });

    var trouver = function (cid) {
      for (var i = 0; i < evts.length; i++) { var c = evts[i].creneaux.find(function (x) { return x.id === cid; }); if (c) return { e: evts[i], c: c }; }
      return null;
    };
    // Récapitulatif à confirmer, affiché à la place du bouton
    var recap = function (bouton, html, cls, nom) {
      var conf = document.createElement('div');
      conf.className = 'usager-evt-conf' + (cls ? ' ' + cls : '');
      conf.setAttribute('role', 'group');
      conf.setAttribute('aria-label', nom);
      conf.innerHTML = html;
      bouton.hidden = true;
      bouton.after(conf);
      return conf;
    };

    // « Je m'inscris » / « Choisir ce créneau »
    liste.querySelectorAll('.usager-evt-inscrire').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = trouver(b.dataset.c), e = t.e, c = t.c;
        var coche = liste.querySelector('input[name="acc-' + e.id + '"]:checked');
        var acc = coche ? Number(coche.value) : 0;
        var complet = c.places != null && c.places_restantes < 1 + acc;
        var conf = recap(b, '<p class="usager-evt-conf-titre">' + (complet ? 'Confirmez-vous votre place sur la liste d\'attente ?' : 'Confirmez-vous votre inscription ?') + '</p>'
          + '<ul><li><b>' + esc(e.titre) + '</b></li><li>' + esc(quandCreneau(c)) + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</li>'
          + '<li>' + (acc ? 'Avec ' + pl(acc, 'accompagnant') + ' : ' + (1 + acc) + ' places' : 'Seul·e : 1 place') + '</li></ul>'
          + (complet ? '<p class="usager-evt-conf-note">Il ne reste pas assez de places : vous serez prévenu·e par e-mail si une place se libère.</p>' : '')
          + '<div class="usager-evt-conf-acts"><button type="button" class="usager-btn usager-btn-primary usager-evt-valider">' + (complet ? 'Oui, me mettre sur la liste' : 'Confirmer mon inscription') + '</button>'
          + '<button type="button" class="usager-btn usager-evt-modifier">Modifier</button></div>', '', 'Confirmer l\'inscription');
        conf.querySelector('.usager-evt-valider').focus();
        conf.querySelector('.usager-evt-modifier').addEventListener('click', function () { conf.remove(); b.hidden = false; b.focus(); });
        conf.querySelector('.usager-evt-valider').addEventListener('click', async function () {
          var v = this; v.disabled = true; v.textContent = 'Inscription…';
          ouverts[e.id] = true;
          var r2 = await supabaseClient.rpc('inscrire_evenement', { p_creneau: c.id, p_accompagnants: acc });
          if (r2.error) { charger('Inscription impossible : ' + r2.error.message); return; }
          var manque = aFaire(e);
          charger((r2.data === 'inscrit' ? 'C\'est noté : vous êtes inscrit·e à « ' + e.titre + ' », ' + quandCreneau(c).toLowerCase() + '.'
            : 'C\'est complet : vous êtes sur la liste d\'attente de « ' + e.titre + ' ». Nous vous préviendrons par e-mail si une place se libère.')
            + (manque.length ? ' Pensez à déposer ' + (manque.length > 1 ? 'les documents demandés' : '« ' + manque[0].nom + ' »') + ' ci-dessous.' : ''));
        });
      });
    });

    // « Me désinscrire » / « Quitter la liste d'attente »
    liste.querySelectorAll('.usager-evt-desinscrire').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = trouver(b.dataset.c), e = t.e, c = t.c, attente = c.mon_statut === 'attente';
        var conf = recap(b, '<p class="usager-evt-conf-titre">' + (attente ? 'Quitter la liste d\'attente ?' : 'Vous désinscrire de ce créneau ?') + '</p>'
          + '<ul><li><b>' + esc(e.titre) + '</b></li><li>' + esc(quandCreneau(c)) + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</li>'
          + (attente ? '<li>Vous êtes en ' + c.mon_rang + (c.mon_rang === 1 ? 're' : 'e') + ' position</li>'
                     : '<li>' + (c.mes_accompagnants ? 'Vous et ' + pl(c.mes_accompagnants, 'accompagnant') + ' : ' + (1 + c.mes_accompagnants) + ' places libérées' : '1 place libérée') + '</li>') + '</ul>'
          + '<p class="usager-evt-conf-note">' + (attente ? 'Vous perdrez votre position. Pour revenir, il faudra vous réinscrire en fin de liste.'
                                                         : 'Votre place ira à la personne suivante sur la liste d\'attente. Si vous changez d\'avis, vous pourrez vous réinscrire s\'il reste de la place.') + '</p>'
          + '<div class="usager-evt-conf-acts"><button type="button" class="usager-btn usager-evt-retrait-ok">' + (attente ? 'Oui, quitter la liste' : 'Oui, me désinscrire') + '</button>'
          + '<button type="button" class="usager-btn usager-btn-primary usager-evt-garder">' + (attente ? 'Rester sur la liste' : 'Garder ma place') + '</button></div>',
          'usager-evt-conf-retrait', attente ? 'Confirmer : quitter la liste d\'attente' : 'Confirmer la désinscription');
        conf.querySelector('.usager-evt-garder').focus();
        conf.querySelector('.usager-evt-garder').addEventListener('click', function () { conf.remove(); b.hidden = false; b.focus(); });
        conf.querySelector('.usager-evt-retrait-ok').addEventListener('click', async function () {
          var v = this; v.disabled = true; v.textContent = 'Un instant…';
          ouverts[e.id] = true;
          var r3 = await supabaseClient.rpc('desinscrire_evenement', { p_creneau: c.id });
          charger(r3.error ? 'Désinscription impossible : ' + r3.error.message
            : attente ? 'C\'est noté : vous avez quitté la liste d\'attente de « ' + e.titre + ' ».' : 'C\'est noté : vous êtes désinscrit·e de « ' + e.titre + ' », ' + quandCreneau(c).toLowerCase() + '.');
        });
      });
    });
  }
  charger();
}

if (typeof module !== 'undefined') module.exports = { renderEvenements: renderEvenements };
