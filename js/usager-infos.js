'use strict';

function renderInfos(container, inscription, showView) {
  var jours = ['lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'];
  var horairesRows = jours.map(function(j) {
    return '<tr><td class="usager-infos-jour">' + j.charAt(0).toUpperCase() + j.slice(1) + '</td>'
         + '<td class="usager-infos-heure">08:30 – 18:15</td></tr>';
  }).join('');

  container.innerHTML = ''
    + '<button class="usager-back" id="infos-back">← Accueil</button>'
    // Vidéo de présentation : sous-titres incrustés dans l'image. preload="none" : rien n'est
    // téléchargé (17 Mo) tant que la personne n'appuie pas sur lecture ; pas de lecture automatique.
    + '<section class="usager-card usager-video-card" aria-labelledby="infos-video-titre">'
    +   '<h2 class="usager-card-title" id="infos-video-titre">Découvrir la Handiplage</h2>'
    +   '<video class="usager-video" controls preload="none" playsinline'
    +     ' poster="images/handiplage-presentation-apercu.jpg"'
    +     ' aria-label="Vidéo de présentation de la Handiplage d\'Antibes, sous-titrée">'
    +     '<source src="images/handiplage-presentation.mp4" type="video/mp4">'
    +     'Votre navigateur ne peut pas lire cette vidéo.'
    +   '</video>'
    +   '<p class="usager-video-meta">Vidéo sous-titrée · 2 min · Ville d\'Antibes Juan-les-Pins</p>'
    + '</section>'
    + '<button type="button" class="usager-card usager-equip-link" id="infos-equipements">'
    +   '<span class="usager-equip-link-text">'
    +     '<span class="usager-card-title">Équipements de la plage</span>'
    +     '<span class="usager-equip-link-sub">Tiralo, Hippocampe, Audioplage, lève-personne… voir tout le matériel disponible</span>'
    +   '</span>'
    +   '<svg class="usager-equip-link-arrow" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>'
    + '</button>'
    + '<div id="infos-docs"></div>'
    + '<div class="usager-card">'
    +   '<div class="usager-infos-slogan">2 plages horaires max / jour &nbsp;·&nbsp; 40 plages horaires max / mois</div>'
    + '</div>'
    + '<div class="usager-card">'
    +   '<div class="usager-card-title">Informations utiles</div>'
    +   '<p class="usager-infos-text">Inscription obligatoire avant toute réservation.</p>'
    +   '<p class="usager-infos-text">1 réservation = 1 place pour 1 personne en situation de handicap et 2 accompagnants maximum (soit 1 transat et 2 chaises).</p>'
    + '</div>'
    + '<div class="usager-card">'
    +   '<div class="usager-card-title">Venue sans réservation</div>'
    +   '<p class="usager-infos-text">La venue sur la plage est possible <strong>sans réservation préalable</strong>. Pour profiter d\'un maximum de temps, il est conseillé d\'arriver en <strong>début de créneau</strong>.</p>'
    +   '<p class="usager-infos-text">Si toutes les places sont occupées à votre arrivée, vous devrez <strong>patienter qu\'un emplacement se libère</strong>. Les usagers ayant réservé sont prioritaires.</p>'
    +   '<div class="usager-infos-rule">'
    +     '<img src="icone%20horaire.svg" class="usager-infos-rule-icon" alt="">'
    +     '<span>Toute réservation non honorée dans les <strong>30 minutes suivant le début du créneau</strong> est considérée comme caduque, la place est alors libérée pour les personnes présentes sur place.</span>'
    +   '</div>'
    + '</div>'
    + '<div class="usager-card">'
    +   '<div class="usager-card-title">Heures d\'ouverture</div>'
    +   '<table class="usager-infos-table">' + horairesRows + '</table>'
    + '</div>'
    + '<div class="usager-card" style="border-left:4px solid #e65100">'
    +   '<div class="usager-card-title" style="color:#bf360c">⚠️ Règle d\'absence</div>'
    +   '<p class="usager-infos-text">Après <strong>3 absences sans prévenir</strong> au cours d\'un même mois, les réservations en ligne sont automatiquement suspendues jusqu\'au 1er du mois suivant, et vos réservations à venir du mois sont annulées pour libérer les places. Vous êtes prévenu·e par e-mail.</p>'
    +   '<p class="usager-infos-text">Vous pouvez continuer à vous rendre à la Handiplage <strong>sans réservation préalable</strong> pendant cette période.</p>'
    +   '<p class="usager-infos-text">Si une absence a une raison, répondez à cet e-mail ou écrivez-nous depuis <strong>Contact</strong> : l\'équipe peut lever la suspension.</p>'
    + '</div>'
    ;

  // Règlement de fonctionnement (PDF déposé par les responsables) et liens utiles (Meduseo…)
  if (typeof DocumentsPublics !== 'undefined') {
    Promise.all([DocumentsPublics.infoReglement(), DocumentsPublics.liensUtiles()]).then(function(r) {
      var zone = document.getElementById('infos-docs');
      if (!zone) return;
      var esc = function(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
      var regl = r[0], liens = r[1];
      zone.innerHTML = (regl
          ? '<a class="usager-card usager-equip-link usager-doc-link" href="' + esc(regl.url) + '" target="_blank" rel="noopener">'
            + '<span class="usager-equip-link-text"><span class="usager-card-title">Règlement de fonctionnement</span>'
            + '<span class="usager-equip-link-sub">Document PDF · mis à jour le ' + new Date(regl.mis_a_jour).toLocaleDateString('fr-FR') + '<span class="sr-only"> (s\'ouvre dans un nouvel onglet)</span></span></span>'
            + '<span class="usager-doc-pdf" aria-hidden="true">PDF</span></a>'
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
