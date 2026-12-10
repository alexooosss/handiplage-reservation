'use strict';

function renderInfos(container, inscription, showView) {
  // Mêmes horaires tous les jours : une seule ligne plutôt qu'un tableau de 7 lignes identiques
  var horaireHtml = '<p class="usager-infos-horaire">'
    + '<img src="icone%20horaire.svg" class="usager-infos-rule-icon" alt="">'
    + '<span>Ouvert <strong>tous les jours</strong>, de <strong>8&nbsp;h&nbsp;30 à 18&nbsp;h&nbsp;15</strong></span></p>';
  var liste = function (items) {
    return '<ul class="usager-infos-liste">' + items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
  };
  var bref = function (items) {
    return '<section class="usager-card" aria-labelledby="infos-bref-titre">'
      + '<h2 class="usager-card-title" id="infos-bref-titre">En bref</h2>' + horaireHtml + liste(items) + '</section>';
  };
  // Règle à ne pas manquer : ambre doux (pas de rouge)
  var alerte = function (titre, corps) {
    return '<section class="usager-card usager-infos-alerte" aria-labelledby="infos-alerte-titre">'
      + '<h2 class="usager-card-title" id="infos-alerte-titre">' + titre + '</h2>' + corps + '</section>';
  };

  // Espace groupe (structures) : même disposition, règles des groupes à la place de celles des usagers
  var groupe = inscription && inscription.groupe;
  var r = (groupe && inscription.reglages) || {};
  var reglesHtml = groupe
    ? bref([
        '<strong>1 emplacement = 3 personnes</strong>, accompagnants compris',
        '<strong>' + (r.max_par_jour || 2) + ' créneaux</strong> maximum par jour',
        'Demande au moins <strong>' + (r.delai_heures || 48) + ' h à l\'avance</strong>'
          + (r.vendredi_heure != null ? ' (avant le vendredi ' + r.vendredi_heure + ' h pour le samedi, le dimanche et le lundi)' : '')
      ])
    + '<div class="usager-card">'
    +   '<h2 class="usager-card-title">Venir en groupe</h2>'
    +   '<p class="usager-infos-text">Les groupes (IME, ESAT, FAM, MAS, EHPAD, associations…) viennent <strong>sur demande</strong> : choisissez un créneau dans « Demander un créneau », l\'équipe valide la demande et vous recevez un e-mail. Vous pouvez annuler jusqu\'au début du créneau.</p>'
    +   '<p class="usager-infos-text">Un groupe de 7 personnes occupe 3 emplacements.</p>'
    + '</div>'
    + '<div class="usager-card">'
    +   '<h2 class="usager-card-title">Sur place</h2>'
    +   '<p class="usager-infos-text">Présentez-vous à l\'équipe à votre arrivée : elle vous indique vos emplacements. Le matériel (Tiralo, Hippocampe, Audioplage…) et l\'accompagnement à la baignade se demandent dans la demande de créneau.</p>'
    +   '<div class="usager-infos-rule">'
    +     '<img src="icone%20horaire.svg" class="usager-infos-rule-icon" alt="">'
    +     '<span>Un groupe qui n\'est pas arrivé <strong>30 minutes après le début du créneau</strong> peut perdre ses emplacements, qui sont alors donnés aux personnes présentes.</span>'
    +   '</div>'
    + '</div>'
    + alerte('Prévenir en cas d\'empêchement',
        '<p class="usager-infos-text">Un empêchement ? <strong>Annulez la demande</strong> depuis « Mes demandes » pour libérer les emplacements. Le jour même, appelez l\'équipe (rubrique Contact).</p>'
      + '<p class="usager-infos-text">Des absences répétées sans prévenir sont signalées à l\'équipe, qui peut prendre contact avec votre structure.</p>')
    : bref([
        '<strong>Inscription obligatoire</strong> avant toute réservation',
        '<strong>2 créneaux</strong> maximum par jour, <strong>40 réservations</strong> maximum par mois',
        '1 réservation = 1 place pour 1 personne en situation de handicap et <strong>2 accompagnants</strong> maximum (1 transat et 2 chaises)'
      ])
    + '<div class="usager-card">'
    +   '<h2 class="usager-card-title">Venir sans réservation</h2>'
    +   '<p class="usager-infos-text">C\'est possible : arrivez de préférence en <strong>début de créneau</strong>. Si toutes les places sont occupées, il faudra <strong>attendre qu\'un emplacement se libère</strong> ; les personnes qui ont réservé passent en priorité.</p>'
    +   '<div class="usager-infos-rule">'
    +     '<img src="icone%20horaire.svg" class="usager-infos-rule-icon" alt="">'
    +     '<span>Une réservation non honorée <strong>30 minutes après le début du créneau</strong> est annulée : la place est donnée aux personnes présentes.</span>'
    +   '</div>'
    + '</div>'
    + alerte('Règle d\'absence',
        '<p class="usager-infos-text">Après <strong>3 absences sans prévenir</strong> dans un même mois, les réservations en ligne sont suspendues jusqu\'au 1er du mois suivant et vos réservations à venir du mois sont annulées. Vous êtes prévenu·e par e-mail.</p>'
      + '<p class="usager-infos-text">Vous pouvez toujours venir <strong>sans réservation</strong> pendant cette période.</p>'
      + '<p class="usager-infos-text">Si une absence a une raison, répondez à cet e-mail ou écrivez-nous depuis <strong>Contact</strong> : l\'équipe peut lever la suspension.</p>');

  container.innerHTML = ''
    + '<button class="usager-back" id="infos-back">← Accueil</button>'
    + reglesHtml
    + '<button type="button" class="usager-card usager-equip-link" id="infos-equipements">'
    +   '<span class="usager-equip-link-text">'
    +     '<span class="usager-card-title">Équipements de la plage</span>'
    +     '<span class="usager-equip-link-sub">Tiralo, Hippocampe, Audioplage, lève-personne… voir tout le matériel disponible</span>'
    +   '</span>'
    +   '<svg class="usager-equip-link-arrow" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>'
    + '</button>'
    + '<div id="infos-docs"></div>'
    // Vidéo de présentation, en fin de page : sous-titres incrustés dans l'image. preload="none" :
    // rien n'est téléchargé (17 Mo) tant que la personne n'appuie pas sur lecture ; pas de lecture automatique.
    + '<section class="usager-card usager-video-card" aria-labelledby="infos-video-titre">'
    +   '<h2 class="usager-card-title" id="infos-video-titre">Découvrir la Handiplage</h2>'
    +   '<video class="usager-video" controls preload="none" playsinline'
    +     ' poster="images/handiplage-presentation-apercu.jpg"'
    +     ' aria-label="Vidéo de présentation de la Handiplage d\'Antibes, sous-titrée">'
    +     '<source src="images/handiplage-presentation.mp4" type="video/mp4">'
    +     'Votre navigateur ne peut pas lire cette vidéo.'
    +   '</video>'
    +   '<p class="usager-video-meta">Vidéo sous-titrée · 2 min · Ville d\'Antibes Juan-les-Pins</p>'
    + '</section>';

  // Règlement de fonctionnement (PDF déposé par les responsables) et liens utiles (Meduseo…)
  if (typeof DocumentsPublics !== 'undefined') {
    Promise.all([DocumentsPublics.infoReglement(), DocumentsPublics.liensUtiles(), DocumentsPublics.documentsUtiles ? DocumentsPublics.documentsUtiles() : []]).then(function(r) {
      var zone = document.getElementById('infos-docs');
      if (!zone) return;
      var esc = function(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
      var regl = r[0], liens = r[1], docs = r[2] || [];
      zone.innerHTML = (regl
          ? '<a class="usager-card usager-equip-link usager-doc-link" href="' + esc(regl.url) + '" target="_blank" rel="noopener">'
            + '<span class="usager-equip-link-text"><span class="usager-card-title">Règlement de fonctionnement</span>'
            + '<span class="usager-equip-link-sub">Document PDF · mis à jour le ' + new Date(regl.mis_a_jour).toLocaleDateString('fr-FR') + '<span class="sr-only"> (s\'ouvre dans un nouvel onglet)</span></span></span>'
            + '<span class="usager-doc-pdf" aria-hidden="true">PDF</span></a>'
          : '')
        + (docs.length
          ? '<section class="usager-card" aria-labelledby="infos-docs-titre"><h2 class="usager-card-title" id="infos-docs-titre">Documents utiles</h2>'
            + DocumentsPublics.listeDocumentsHtml(docs) + '</section>'
          : '')
        + (liens.length
          ? '<section class="usager-card" aria-labelledby="infos-liens-titre"><h2 class="usager-card-title" id="infos-liens-titre">Liens utiles</h2><ul class="usager-liens">'
            + liens.map(function(l) {
                return '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener"><b>' + esc(l.titre) + '</b>'
                  + (l.description ? '<span>' + esc(l.description) + '</span>' : '') + '<span class="sr-only"> (site extérieur, s\'ouvre dans un nouvel onglet)</span></a></li>';
              }).join('') + '</ul></section>'
          : '');
    });
  }

  document.getElementById('infos-equipements').addEventListener('click', function() {
    showView('equipements');
  });

  document.getElementById('infos-back').addEventListener('click', function() {
    showView('accueil');
  });
}
