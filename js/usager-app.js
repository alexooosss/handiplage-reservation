// js/usager-app.js
'use strict';

const DEMO_EMAIL = 'utilisateur.handiplage@gmail.com';

// Démo uniquement : remplace getSaisonDates() (js/supabase-config.js) par une saison
// fictive allant de J-7 à J+60. Toutes les vérifications de l'espace usager (accueil,
// réserver, mes réservations) passent par cette fonction : elles voient la saison ouverte.
// Sans effet sur la base : la démo ne fait que lire, ses réservations sont simulées.
function activerSaisonDemo() {
  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  var debut = new Date(); debut.setDate(debut.getDate() - 7);
  var fin   = new Date(); fin.setDate(fin.getDate() + 60);
  var dates = { debut: iso(debut), fin: iso(fin) };
  window.getSaisonDates = function() { return Promise.resolve(dates); };
}

const UsagerApp = (() => {
  var _inscription = null;

  async function init() {
    var container = document.getElementById('usager-content');
    container.innerHTML = '<div class="usager-loading">Chargement de votre espace…</div>';

    var saisonCourante;
    try {
      // Le prénom part vers l'animation d'accueil dès que l'inscription arrive, sans attendre le reste
      var pInscription = getUserInscription();
      pInscription.then(function(i) {
        if (i && i.mail !== DEMO_EMAIL && typeof introPrenom === 'function') introPrenom(i.prenom);
      }).catch(function() {});
      // Grilles horaires chargées en même temps (sans elles : créneaux d'été)
      var results = await Promise.all([pInscription, getSaisonCourante(), chargerHoraires().catch(function() { return false; })]);
      _inscription = results[0];
      _inscription.isDemo = (_inscription.mail === DEMO_EMAIL);
      saisonCourante = results[1];
    } catch (e) {
      container.innerHTML = '<div class="usager-error" style="margin:20px">Impossible de charger votre profil : ' + (e.message || e) + '<br>Veuillez vous reconnecter.</div>';
      return;
    }

    // Horaires du jour selon la grille horaire (texte en dur gardé si rien n'est chargé)
    var horEl = document.getElementById('usager-sidebar-horaires');
    if (horEl && SLOTS.length) {
      var hFmt = function(t) { return t.replace(/^0/, '').replace(':00', 'h').replace(':', 'h'); };
      horEl.textContent = hFmt(SLOTS[0].start) + ' – ' + hFmt(SLOTS[SLOTS.length - 1].end) + ' · ' + SLOTS.length + ' créneau' + (SLOTS.length > 1 ? 'x' : '');
    }

    // Amélioration progressive : le texte en dur dans le HTML reste affiché
    // si cette requête échoue ou n'a pas encore répondu — pas critique.
    getSaisonDates().then(function(dates) {
      var seasonEl = document.getElementById('usager-sidebar-season');
      if (!seasonEl || !dates.debut || !dates.fin) return;
      var debutLabel = new Date(dates.debut + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
      var finLabel   = new Date(dates.fin   + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
      seasonEl.textContent = debutLabel + ' – ' + finLabel;
    }).catch(function(e) { console.error('getSaisonDates (sidebar):', e); /* repli : texte en dur déjà affiché */ });

    // Compte démo : on montre toujours le site « saison ouverte », quelle que soit la date
    // réelle, et sans étape de renouvellement. Activé APRÈS l'appel du bandeau gauche,
    // qui garde donc les vraies dates de saison.
    if (_inscription.isDemo) activerSaisonDemo();
    // Compte démo : ses réservations sont simulées dans ce navigateur (voir usager-storage.js)
    if (_inscription.isDemo) window._hpDemoInscriptionId = _inscription.id;

    // Compte démo : simple repère discret dans le pied de page (pas de bandeau sur l'accueil)
    if (_inscription.isDemo && !document.getElementById('footer-demo')) {
      var footerInner = document.querySelector('.site-footer-inner');
      if (footerInner) {
        var demoTag = document.createElement('span');
        demoTag.id = 'footer-demo';
        demoTag.className = 'site-footer-demo';
        demoTag.title = 'Compte démo — vos actions ne sont pas enregistrées';
        demoTag.innerHTML = '<img src="icone%20demo.svg" alt="" aria-hidden="true">Démo'
          + '<span class="sr-only"> : compte de démonstration, vos actions ne sont pas enregistrées</span>';
        footerInner.appendChild(demoTag);
      }
    }
    var state = _inscription.isDemo ? 'actif' : computeUsagerAccessState(_inscription, saisonCourante);

    if (state === 'refuse' || state === 'premiere_demande') {
      container.innerHTML = '<div class="usager-card" style="text-align:center;padding:32px">'
        + '<div style="font-size:2rem;margin-bottom:12px">⏳</div>'
        + '<div style="font-weight:700;margin-bottom:8px">Votre demande est en cours de traitement</div>'
        + '<div style="color:#666;font-size:.9375rem">Vous recevrez un email dès que votre inscription sera validée par notre équipe.</div>'
        + '</div>';
      return;
    }

    if (state === 'renouvellement_attente') {
      container.innerHTML = '<div class="usager-card" style="text-align:center;padding:32px">'
        + '<div style="font-size:2rem;margin-bottom:12px">⏳</div>'
        + '<div style="font-weight:700;margin-bottom:8px">Votre demande de renouvellement est en cours de traitement</div>'
        + '<div style="color:#666;font-size:.9375rem">Vous recevrez un email dès que votre inscription sera validée par notre équipe.</div>'
        + '</div>';
      return;
    }

    if (state === 'a_renouveler') {
      container.innerHTML = '<div class="usager-card" style="text-align:center;padding:32px">'
        + '<div style="font-size:2rem;margin-bottom:12px">🔄</div>'
        + '<div style="font-weight:700;margin-bottom:8px">Votre inscription doit être renouvelée pour la saison ' + saisonCourante + '</div>'
        + '<div style="color:#666;font-size:.9375rem;margin-bottom:20px">Vos informations restent enregistrées — cliquez ci-dessous pour soumettre votre demande de renouvellement.</div>'
        + '<button class="btn-primary" id="usager-renew-btn">Renouveler mon inscription</button>'
        + '</div>';
      var renewBtn = document.getElementById('usager-renew-btn');
      if (renewBtn) {
        renewBtn.addEventListener('click', async function() {
          renewBtn.disabled = true;
          renewBtn.textContent = 'Envoi en cours…';
          try {
            await requestRenewal();
            await init();
          } catch (e) {
            renewBtn.disabled = false;
            renewBtn.textContent = 'Renouveler mon inscription';
            // Message affiché sous le bouton (plutôt qu'une fenêtre alert) et lu par les lecteurs d'écran
            var msg = document.getElementById('usager-renew-erreur');
            if (!msg) {
              msg = document.createElement('p');
              msg.id = 'usager-renew-erreur';
              msg.className = 'usager-error';
              msg.setAttribute('role', 'alert');
              msg.style.marginTop = '12px';
              renewBtn.insertAdjacentElement('afterend', msg);
            }
            msg.textContent = 'Votre demande n\'a pas pu être envoyée. Vérifiez votre connexion internet, puis réessayez. (Détail : ' + (e.message || e) + ')';
          }
        });
      }
      return;
    }

    showView('accueil');
  }

  var TITRES_VUES = {
    accueil: 'Accueil', reserver: 'Réserver', reservations: 'Mes réservations', compte: 'Mon compte', evenements: 'Événements',
    infos: 'Infos', equipements: 'Équipements', contact: 'Contact',
  };
  var _premiereVue = true;

  // Accessibilité : quand le contenu est redessiné et que le focus était sur un élément qui
  // a disparu, il retombe sur <body> et la personne au clavier repart du haut de la page.
  // On le remet au début du contenu principal.
  function _surveillerFocus(container) {
    if (container._focusSurveille || typeof MutationObserver === 'undefined') return;
    container._focusSurveille = true;
    container.setAttribute('tabindex', '-1');
    // On ne rattrape le focus que s'il était dans le contenu : au chargement de la page,
    // le premier Tab doit rester sur « Aller au contenu » puis l'en-tête.
    var focusDansContenu = false;
    document.addEventListener('focusin', function(e) { focusDansContenu = container.contains(e.target); });
    new MutationObserver(function() {
      if (_premiereVue || !focusDansContenu) return;
      var actif = document.activeElement;
      if (!actif || actif === document.body || !document.contains(actif)) container.focus({ preventScroll: true });
    }).observe(container, { childList: true });
  }

  function _annoncerVue(view) {
    var titre = TITRES_VUES[view] || '';
    document.title = (titre ? titre + ' – ' : '') + 'Handiplage Réservation';
    var annonce = document.getElementById('usager-annonce-vue');
    if (annonce && !_premiereVue) annonce.textContent = 'Page ' + titre;
  }

  function showView(view, params, depuisHistorique) {
    var container = document.getElementById('usager-content');
    if (!container || !_inscription) return;
    _surveillerFocus(container);

    // Historique : le bouton « retour » du navigateur ou du téléphone revient à l'écran
    // précédent au lieu de quitter l'espace usager.
    if (!depuisHistorique && window.history && history.pushState) {
      if (_premiereVue) history.replaceState({ vue: view }, '', '#' + view);
      else if (!(history.state && history.state.vue === view)) history.pushState({ vue: view }, '', '#' + view);
    }
    _annoncerVue(view);
    if (!_premiereVue) {
      window.scrollTo(0, 0);
      container.focus({ preventScroll: true });
    }
    _premiereVue = false;

    if (view === 'accueil')           renderAccueil(container, _inscription, showView);
    else if (view === 'reserver')     renderReserver(container, _inscription, showView);
    else if (view === 'reservations') renderReservations(container, _inscription, showView);
    else if (view === 'compte')       renderCompte(container, _inscription, showView);
    else if (view === 'infos')        renderInfos(container, _inscription, showView);
    else if (view === 'equipements')  renderEquipements(container, _inscription, showView);
    else if (view === 'contact')      renderContact(container, _inscription, showView);
    else if (view === 'evenements')   renderEvenements(container, _inscription, showView);
  }

  // Lien « Aller au contenu » : place le focus sur le contenu principal sans toucher
  // à l'adresse (#accueil, #reserver…) qui sert au bouton retour
  var lienEvitement = document.getElementById('lien-evitement');
  if (lienEvitement) lienEvitement.addEventListener('click', function(e) {
    e.preventDefault();
    var contenu = document.getElementById('usager-content');
    if (contenu) contenu.focus();
  });

  window.addEventListener('popstate', function(e) {
    var vue = e.state && e.state.vue;
    if (vue && TITRES_VUES[vue]) showView(vue, null, true);
  });

  return { init, showView };
})();
