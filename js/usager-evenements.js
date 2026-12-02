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

  async function charger(message) {
    var r = await supabaseClient.rpc('mes_evenements');
    if (r.error) { liste.innerHTML = '<p class="usager-evt-vide">Les événements ne sont pas disponibles pour le moment.</p>'; return; }
    var evts = r.data || [];
    if (!evts.length) { liste.innerHTML = '<p class="usager-evt-vide">Aucun événement à venir pour l\'instant. Revenez bientôt !</p>'; return; }
    var valide = inscription && inscription.statut === 'valide';
    liste.innerHTML = (message ? '<p class="usager-evt-msg" role="status">' + esc(message) + '</p>' : '') + evts.map(function (e) {
      var clos = e.annule || new Date(e.debut) < new Date() || (e.date_limite && e.date_limite < auj);
      var complet = e.places != null && e.places_restantes <= 0;
      var statut = e.mon_statut === 'inscrit' ? '<span class="usager-evt-chip ok">Vous êtes inscrit·e' + (e.mes_accompagnants ? ' · ' + e.mes_accompagnants + ' accompagnant' + (e.mes_accompagnants > 1 ? 's' : '') : '') + '</span>'
        : e.mon_statut === 'attente' ? '<span class="usager-evt-chip att">Liste d\'attente · ' + e.mon_rang + (e.mon_rang === 1 ? 're' : 'e') + ' position</span>' : '';
      var places = e.annule ? '<span class="usager-evt-chip ko">Événement annulé</span>'
        : e.places == null ? 'Places sans limite'
        : complet ? '<strong>Complet</strong> · liste d\'attente ouverte'
        : e.places_restantes + ' place' + (e.places_restantes > 1 ? 's' : '') + ' restante' + (e.places_restantes > 1 ? 's' : '') + ' sur ' + e.places;
      var actions = '';
      if (e.mon_statut === 'inscrit' || e.mon_statut === 'attente') {
        if (!e.annule && new Date(e.debut) > new Date()) actions = '<button type="button" class="usager-btn usager-evt-desinscrire" data-evt="' + e.id + '">' + (e.mon_statut === 'attente' ? 'Quitter la liste d\'attente' : 'Me désinscrire') + '</button>';
      } else if (clos) {
        actions = e.annule ? '' : '<p class="usager-evt-clos">Inscriptions closes.</p>';
      } else if (!valide) {
        actions = '<p class="usager-evt-clos">L\'inscription aux événements est ouverte une fois votre inscription à la Handiplage validée.</p>';
      } else {
        var opts = '';
        for (var a = 0; a <= e.accompagnants_max; a++) opts += '<option value="' + a + '">' + (a === 0 ? 'Seul·e' : a + ' accompagnant' + (a > 1 ? 's' : '')) + '</option>';
        actions = '<div class="usager-evt-form">'
          + (e.accompagnants_max > 0 ? '<label class="usager-evt-acc">Je viens<select data-acc="' + e.id + '">' + opts + '</select></label>' : '')
          + '<button type="button" class="usager-btn usager-btn-primary usager-evt-inscrire" data-evt="' + e.id + '">' + (complet ? 'M\'inscrire sur la liste d\'attente' : 'Je m\'inscris') + '</button></div>';
      }
      return '<article class="usager-card usager-evt' + (e.annule ? ' annule' : '') + '">'
        + '<h2 class="usager-card-title">' + esc(e.titre) + '</h2>'
        + '<p class="usager-evt-quand">' + esc(quand(e)) + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</p>'
        + (e.description ? '<p class="usager-infos-text">' + esc(e.description).replace(/\n/g, '<br>') + '</p>' : '')
        + '<p class="usager-evt-places">' + places + (e.date_limite && !clos ? ' · inscription jusqu\'au ' + new Date(e.date_limite + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '') + '</p>'
        + (statut ? '<p>' + statut + '</p>' : '')
        + actions + '</article>';
    }).join('');

    // « Je m'inscris » : récapitulatif à valider dans la carte (événement, date, avec qui, places) avant l'inscription
    liste.querySelectorAll('.usager-evt-inscrire').forEach(function (b) {
      b.addEventListener('click', function () {
        var e = evts.find(function (x) { return x.id === b.dataset.evt; });
        var form = b.closest('.usager-evt-form');
        var sel = liste.querySelector('select[data-acc="' + b.dataset.evt + '"]');
        var acc = sel ? Number(sel.value) : 0;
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
          var r2 = await supabaseClient.rpc('inscrire_evenement', { p_evenement: e.id, p_accompagnants: acc });
          if (r2.error) { charger('Inscription impossible : ' + r2.error.message); return; }
          charger(r2.data === 'inscrit' ? 'C\'est noté : vous êtes inscrit·e à « ' + e.titre + ' ».' : 'C\'est complet : vous êtes sur la liste d\'attente de « ' + e.titre + ' ». Nous vous préviendrons par e-mail si une place se libère.');
        });
      });
    });
    liste.querySelectorAll('.usager-evt-desinscrire').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!confirm('Confirmer ? Votre place ira à la personne suivante.')) return;
        b.disabled = true;
        var r3 = await supabaseClient.rpc('desinscrire_evenement', { p_evenement: b.dataset.evt });
        charger(r3.error ? 'Désinscription impossible : ' + r3.error.message : 'C\'est noté : vous êtes désinscrit·e.');
      });
    });
  }
  charger();
}

if (typeof module !== 'undefined') module.exports = { renderEvenements: renderEvenements };
