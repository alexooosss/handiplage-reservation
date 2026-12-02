// js/usager-evenements.js
// Case « Événements » de l'espace usager : handiplongée, ateliers… créés par les responsables.
// Inscription directe (avec accompagnants) tant qu'il reste de la place ; sinon liste d'attente,
// avec passage automatique (et e-mail) quand une place se libère. Une place = une personne.
'use strict';

function renderEvenements(container, inscription, showView) {
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var quand = function (e) {
    var d = new Date(e.debut);
    var t = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
    if (e.fin) t += ' – ' + new Date(e.fin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  var auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

  container.innerHTML = '<button class="usager-back" id="evt-back">← Accueil</button>'
    + '<h1 class="usager-evt-titre">Événements</h1>'
    + '<p class="usager-evt-intro">Handiplongée, ateliers, sorties… Inscrivez-vous directement. Si c\'est complet, vous passez sur la liste d\'attente et nous vous prévenons par e-mail dès qu\'une place se libère.</p>'
    + '<div id="evt-liste" aria-live="polite"><p class="usager-evt-vide">Chargement…</p></div>';
  document.getElementById('evt-back').addEventListener('click', function () { showView('accueil'); });
  var liste = document.getElementById('evt-liste');
  var ouverts = {};   // aperçus dépliés (gardés après une inscription ou une désinscription)

  async function charger(message) {
    var r = await supabaseClient.rpc('mes_evenements');
    if (r.error) { liste.innerHTML = '<p class="usager-evt-vide">Les événements ne sont pas disponibles pour le moment.</p>'; return; }
    var evts = r.data || [];
    if (!evts.length) { liste.innerHTML = '<p class="usager-evt-vide">Aucun événement à venir pour l\'instant. Revenez bientôt !</p>'; return; }
    var valide = inscription && inscription.statut === 'valide';
    // Petites icônes (traits, couleur du texte) : horaire, lieu, places, date limite
    var ico = function (d) { return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var ICO = {
      heure: ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
      lieu: ico('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
      places: ico('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.8c1.7.7 2.8 2.5 3 5.2"/>'),
      limite: ico('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    };
    var heure = function (iso) { return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h'); };
    liste.innerHTML = (message ? '<p class="usager-evt-msg" role="status">' + esc(message) + '</p>' : '') + evts.map(function (e) {
      var d = new Date(e.debut);
      var clos = e.annule || d < new Date() || (e.date_limite && e.date_limite < auj);
      var complet = e.places != null && e.places_restantes <= 0;
      var jourLong = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      // Places : phrase claire + jauge des places RESTANTES : pleine au départ, elle diminue et change de couleur
      // quand les places se raréfient (vert au-delà de la moitié, orange jusqu'au quart, rouge en dessous)
      var part = e.places ? Math.max(0, Math.min(1, e.places_restantes / e.places)) : 0;
      var niveau = part > 0.5 ? 'beaucoup' : part > 0.25 ? 'moitie' : 'peu';
      var placesTxt = e.annule ? 'Événement annulé'
        : e.places == null ? 'Sans limite de places'
        : complet ? 'Complet : liste d\'attente ouverte'
        : e.places_restantes + ' place' + (e.places_restantes > 1 ? 's' : '') + ' libre' + (e.places_restantes > 1 ? 's' : '') + ' sur ' + e.places;
      var jauge = e.places != null && !e.annule
        ? '<span class="usager-evt-jauge ' + niveau + '" aria-hidden="true"><span style="width:' + Math.round(part * 100) + '%"></span></span>' : '';
      var statut = e.mon_statut === 'inscrit' ? '<p class="usager-evt-etat ok">✓ Vous êtes inscrit·e' + (e.mes_accompagnants ? ', avec ' + e.mes_accompagnants + ' accompagnant' + (e.mes_accompagnants > 1 ? 's' : '') : '') + '</p>'
        : e.mon_statut === 'attente' ? '<p class="usager-evt-etat att">Vous êtes sur la liste d\'attente : ' + e.mon_rang + (e.mon_rang === 1 ? 're' : 'e') + ' position. Nous vous préviendrons par e-mail.</p>' : '';
      var actions = '';
      if (e.mon_statut === 'inscrit' || e.mon_statut === 'attente') {
        if (!e.annule && d > new Date()) actions = '<button type="button" class="usager-btn usager-evt-desinscrire" data-evt="' + e.id + '">' + (e.mon_statut === 'attente' ? 'Quitter la liste d\'attente' : 'Me désinscrire') + '</button>';
      } else if (clos) {
        actions = e.annule ? '' : '<p class="usager-evt-clos">Les inscriptions sont closes.</p>';
      } else if (!valide) {
        actions = '<p class="usager-evt-clos">L\'inscription aux événements est ouverte une fois votre inscription à la Handiplage validée.</p>';
      } else {
        // « Qui vient ? » : gros boutons à cocher, plus lisibles qu'une liste déroulante
        var choix = '';
        for (var a = 0; a <= e.accompagnants_max; a++) {
          choix += '<label class="usager-evt-choix"><input type="radio" name="acc-' + e.id + '" value="' + a + '"' + (a === 0 ? ' checked' : '') + '>'
            // Texte court à l'écran (« +1 »), phrase complète pour les lecteurs d'écran
            + '<span>' + (a === 0 ? 'Seul·e' : '<span aria-hidden="true">+' + a + '</span><span class="sr-only">Avec ' + a + ' accompagnant' + (a > 1 ? 's' : '') + '</span>') + '</span></label>';
        }
        actions = '<div class="usager-evt-form">'
          + (e.accompagnants_max > 0 ? '<fieldset class="usager-evt-qui"><legend>Qui vient ? <span class="usager-evt-qui-aide">(vous + vos accompagnants)</span></legend><div class="usager-evt-choix-liste">' + choix + '</div></fieldset>' : '')
          + '<button type="button" class="usager-btn usager-btn-primary usager-evt-inscrire" data-evt="' + e.id + '">' + (complet ? 'M\'inscrire sur la liste d\'attente' : 'Je m\'inscris') + '</button></div>';
      }
      // Aperçu replié : date, titre, horaire et lieu, une pastille d'état ; au clic, tout le détail
      var ouvert = ouverts[e.id] || evts.length === 1;
      var pastille = e.annule ? ['ko', 'Annulé'] : e.mon_statut === 'inscrit' ? ['ok', '✓ Inscrit·e'] : e.mon_statut === 'attente' ? ['att', 'Liste d\'attente']
        : clos ? ['gris', 'Inscriptions closes'] : e.places == null ? ['ok', 'Places libres'] : complet ? ['ko', 'Complet']
        : niveau === 'peu' ? ['ko', e.places_restantes + ' place' + (e.places_restantes > 1 ? 's' : '') + ' : presque complet']
        : [niveau === 'moitie' ? 'moyen' : 'ok', e.places_restantes + ' place' + (e.places_restantes > 1 ? 's' : '') + ' libre' + (e.places_restantes > 1 ? 's' : '')];
      return '<article class="usager-card usager-evt' + (ouvert ? ' ouvert' : '') + (e.annule ? ' annule' : '') + (e.mon_statut === 'inscrit' ? ' inscrit' : '') + '" data-evt-carte="' + e.id + '">'
        + '<h2 class="usager-evt-h"><button type="button" class="usager-evt-tete" aria-expanded="' + ouvert + '" aria-controls="evt-corps-' + e.id + '" data-ouvrir="' + e.id + '">'
        +   '<span class="usager-evt-cal" aria-hidden="true"><span>' + d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '') + '</span><b>' + d.getDate() + '</b><span>' + d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '') + '</span></span>'
        +   '<span class="usager-evt-resume"><span class="usager-card-title">' + esc(e.titre) + '</span>'
        +   '<span class="usager-evt-date">' + esc(jourLong.charAt(0).toUpperCase() + jourLong.slice(1)) + '</span>'
        +   '<span class="usager-evt-ligne">' + heure(e.debut) + (e.fin ? ' – ' + heure(e.fin) : '') + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</span>'
        +   '<span class="usager-evt-chip ' + pastille[0] + '">' + esc(pastille[1]) + '</span></span>'
        +   '<span class="usager-evt-chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>'
        +   '<span class="sr-only">' + (ouvert ? ' (replier)' : ' (voir le détail)') + '</span>'
        + '</button></h2>'
        + '<div class="usager-evt-corps" id="evt-corps-' + e.id + '"' + (ouvert ? '' : ' hidden') + '>'
        + '<dl class="usager-evt-infos">'
        +   '<div><dt>' + ICO.heure + 'Horaire</dt><dd>' + heure(e.debut) + (e.fin ? ' – ' + heure(e.fin) : '') + '</dd></div>'
        +   (e.lieu ? '<div><dt>' + ICO.lieu + 'Lieu</dt><dd>' + esc(e.lieu) + '</dd></div>' : '')
        +   '<div><dt>' + ICO.places + 'Places</dt><dd>' + placesTxt + jauge + '</dd></div>'
        +   (e.date_limite && !clos ? '<div><dt>' + ICO.limite + 'Inscription</dt><dd>jusqu\'au ' + new Date(e.date_limite + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</dd></div>' : '')
        + '</dl>'
        + (e.description ? '<p class="usager-evt-desc">' + esc(e.description).replace(/\n/g, '<br>') + '</p>' : '')
        + statut + actions + '</div></article>';
    }).join('');

    // Déplier / replier un aperçu (plusieurs peuvent rester ouverts)
    liste.querySelectorAll('[data-ouvrir]').forEach(function (t) {
      t.addEventListener('click', function () {
        var id = t.dataset.ouvrir, carte = t.closest('.usager-evt'), corps = document.getElementById('evt-corps-' + id);
        var ouvrir = corps.hidden;
        corps.hidden = !ouvrir;
        ouverts[id] = ouvrir;
        carte.classList.toggle('ouvert', ouvrir);
        t.setAttribute('aria-expanded', String(ouvrir));
        t.querySelector('.sr-only').textContent = ouvrir ? ' (replier)' : ' (voir le détail)';
      });
    });

    // « Je m'inscris » : récapitulatif à valider dans la carte (événement, date, avec qui, places) avant l'inscription
    liste.querySelectorAll('.usager-evt-inscrire').forEach(function (b) {
      b.addEventListener('click', function () {
        var e = evts.find(function (x) { return x.id === b.dataset.evt; });
        var form = b.closest('.usager-evt-form');
        var coche = liste.querySelector('input[name="acc-' + b.dataset.evt + '"]:checked');
        var acc = coche ? Number(coche.value) : 0;
        var complet = e.places != null && e.places_restantes < 1 + acc;
        var conf = document.createElement('div');
        conf.className = 'usager-evt-conf';
        conf.setAttribute('role', 'group');
        conf.setAttribute('aria-label', 'Confirmer l\'inscription');
        conf.innerHTML = '<p class="usager-evt-conf-titre">' + (complet ? 'Confirmez-vous votre place sur la liste d\'attente ?' : 'Confirmez-vous votre inscription ?') + '</p>'
          + '<ul><li><b>' + esc(e.titre) + '</b></li><li>' + esc(quand(e)) + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</li>'
          + '<li>' + (acc ? 'Avec ' + acc + ' accompagnant' + (acc > 1 ? 's' : '') + ' : ' + (1 + acc) + ' places' : 'Seul·e : 1 place') + '</li></ul>'
          + (complet ? '<p class="usager-evt-conf-note">Il ne reste pas assez de places : vous serez prévenu·e par e-mail si une place se libère.</p>' : '')
          + '<div class="usager-evt-conf-acts"><button type="button" class="usager-btn usager-btn-primary usager-evt-valider">' + (complet ? 'Oui, me mettre sur la liste' : 'Confirmer mon inscription') + '</button>'
          + '<button type="button" class="usager-btn usager-evt-modifier">Modifier</button></div>';
        form.hidden = true;
        form.after(conf);
        conf.querySelector('.usager-evt-valider').focus();
        conf.querySelector('.usager-evt-modifier').addEventListener('click', function () { conf.remove(); form.hidden = false; b.focus(); });
        conf.querySelector('.usager-evt-valider').addEventListener('click', async function () {
          var v = this; v.disabled = true; v.textContent = 'Inscription…';
          ouverts[e.id] = true;
          var r2 = await supabaseClient.rpc('inscrire_evenement', { p_evenement: e.id, p_accompagnants: acc });
          if (r2.error) { charger('Inscription impossible : ' + r2.error.message); return; }
          charger(r2.data === 'inscrit' ? 'C\'est noté : vous êtes inscrit·e à « ' + e.titre + ' ».' : 'C\'est complet : vous êtes sur la liste d\'attente de « ' + e.titre + ' ». Nous vous préviendrons par e-mail si une place se libère.');
        });
      });
    });
    // « Me désinscrire » / « Quitter la liste d'attente » : même récapitulatif à valider dans la carte
    liste.querySelectorAll('.usager-evt-desinscrire').forEach(function (b) {
      b.addEventListener('click', function () {
        var e = evts.find(function (x) { return x.id === b.dataset.evt; });
        var attente = e.mon_statut === 'attente';
        var conf = document.createElement('div');
        conf.className = 'usager-evt-conf usager-evt-conf-retrait';
        conf.setAttribute('role', 'group');
        conf.setAttribute('aria-label', attente ? 'Confirmer : quitter la liste d\'attente' : 'Confirmer la désinscription');
        conf.innerHTML = '<p class="usager-evt-conf-titre">' + (attente ? 'Quitter la liste d\'attente ?' : 'Vous désinscrire de cet événement ?') + '</p>'
          + '<ul><li><b>' + esc(e.titre) + '</b></li><li>' + esc(quand(e)) + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</li>'
          + (attente ? '<li>Vous êtes en ' + e.mon_rang + (e.mon_rang === 1 ? 're' : 'e') + ' position</li>'
                     : '<li>' + (e.mes_accompagnants ? 'Vous et ' + e.mes_accompagnants + ' accompagnant' + (e.mes_accompagnants > 1 ? 's' : '') + ' : ' + (1 + e.mes_accompagnants) + ' places libérées' : '1 place libérée') + '</li>') + '</ul>'
          + '<p class="usager-evt-conf-note">' + (attente ? 'Vous perdrez votre position. Pour revenir, il faudra vous réinscrire en fin de liste.'
                                                         : 'Votre place ira à la personne suivante sur la liste d\'attente. Si vous changez d\'avis, vous pourrez vous réinscrire s\'il reste de la place.') + '</p>'
          + '<div class="usager-evt-conf-acts"><button type="button" class="usager-btn usager-evt-retrait-ok">' + (attente ? 'Oui, quitter la liste' : 'Oui, me désinscrire') + '</button>'
          + '<button type="button" class="usager-btn usager-btn-primary usager-evt-garder">' + (attente ? 'Rester sur la liste' : 'Garder ma place') + '</button></div>';
        b.hidden = true;
        b.after(conf);
        conf.querySelector('.usager-evt-garder').focus();
        conf.querySelector('.usager-evt-garder').addEventListener('click', function () { conf.remove(); b.hidden = false; b.focus(); });
        conf.querySelector('.usager-evt-retrait-ok').addEventListener('click', async function () {
          var v = this; v.disabled = true; v.textContent = 'Un instant…';
          ouverts[e.id] = true;
          var r3 = await supabaseClient.rpc('desinscrire_evenement', { p_evenement: e.id });
          charger(r3.error ? 'Désinscription impossible : ' + r3.error.message
            : attente ? 'C\'est noté : vous avez quitté la liste d\'attente de « ' + e.titre + ' ».' : 'C\'est noté : vous êtes désinscrit·e de « ' + e.titre + ' ».');
        });
      });
    });
  }
  charger();
}

if (typeof module !== 'undefined') module.exports = { renderEvenements: renderEvenements };
