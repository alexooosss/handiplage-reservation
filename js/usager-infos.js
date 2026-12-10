'use strict';

// Page Infos : l'essentiel se lit d'un coup d'œil (tuiles chiffrées, règles en une ligne avec
// une icône), le détail reste disponible sous « En savoir plus », replié par défaut.
var INFOS_ICONES = {
  horloge:   '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  ok:        '<path d="M20 6 9 17l-5-5"/>',
  alerte:    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  inscrit:   '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
  courriel:  '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  lieu:      '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  telephone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>'
};

function renderInfos(container, inscription, showView) {
  var icone = function (nom) {
    return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + INFOS_ICONES[nom] + '</svg>';
  };
  // Tuile : grand chiffre + quelques mots ; les lecteurs d'écran lisent la phrase complète
  var tuile = function (valeur, libelle, phrase) {
    return '<li class="infos-tuile"><span class="infos-tuile-val" aria-hidden="true">' + valeur + '</span>'
      + '<span class="infos-tuile-lib" aria-hidden="true">' + libelle + '</span><span class="sr-only">' + phrase + '</span></li>';
  };
  // Règle en une ligne : icône + phrase courte (+ précision facultative en petit)
  var regle = function (ton, nom, texte, precision) {
    return '<li class="infos-regle infos-regle-' + ton + '"><span class="infos-regle-icone">' + icone(nom) + '</span>'
      + '<span><span class="infos-regle-txt">' + texte + '</span>' + (precision ? '<span class="infos-regle-sous">' + precision + '</span>' : '') + '</span></li>';
  };
  var page = function (tuiles, regles, detail) {
    return '<section class="usager-card" aria-labelledby="infos-bref-titre">'
      +   '<h2 class="usager-card-title" id="infos-bref-titre">En bref</h2>'
      +   '<p class="usager-infos-horaire">' + icone('horloge') + '<span>Tous les jours · <strong>8&nbsp;h&nbsp;30 – 18&nbsp;h&nbsp;15</strong></span></p>'
      +   '<ul class="infos-tuiles">' + tuiles.join('') + '</ul>'
      + '</section>'
      + '<section class="usager-card" aria-labelledby="infos-regles-titre">'
      +   '<h2 class="usager-card-title" id="infos-regles-titre">Bon à savoir</h2>'
      +   '<ul class="infos-regles">' + regles.join('') + '</ul>'
      +   '<details class="infos-detail"><summary>En savoir plus</summary>' + detail + '</details>'
      + '</section>';
  };
  var p = function (t) { return '<p class="usager-infos-text">' + t + '</p>'; };

  // Espace groupe (structures) : même disposition, règles des groupes à la place de celles des usagers
  var groupe = inscription && inscription.groupe;
  var r = (groupe && inscription.reglages) || {};
  var delai = r.delai_heures || 48, maxJour = r.max_par_jour || 2;
  var reglesHtml = groupe
    ? page([
        tuile('3', 'personnes par emplacement', '3 personnes par emplacement, accompagnants compris.'),
        tuile(String(maxJour), 'créneaux max par jour', maxJour + ' créneaux maximum par jour.'),
        tuile(delai + '&nbsp;h', 'de délai pour demander', 'Demande au moins ' + delai + ' heures à l\'avance.')
      ], [
        regle('bleu', 'courriel', 'Demande validée par l\'équipe', 'Vous recevez un e-mail de confirmation'),
        regle('bleu', 'lieu', 'À l\'arrivée, présentez-vous à l\'équipe', 'Elle vous indique vos emplacements'),
        regle('bleu', 'horloge', '30 min de retard = emplacements libérés'),
        regle('ambre', 'telephone', 'Empêchement ? Annulez dans « Mes demandes »', 'Le jour même : appelez l\'équipe')
      ],
        p('Les groupes (IME, ESAT, FAM, MAS, EHPAD, associations…) viennent <strong>sur demande</strong> : choisissez un créneau dans « Demander un créneau », l\'équipe valide la demande et vous recevez un e-mail. Vous pouvez annuler jusqu\'au début du créneau.')
      + p('Un emplacement accueille 3 personnes, personnes accompagnées et accompagnants compris : un groupe de 7 personnes occupe 3 emplacements.')
      + (r.vendredi_heure != null ? p('Pour le samedi, le dimanche et le lundi, la demande doit être faite avant le <strong>vendredi ' + r.vendredi_heure + '&nbsp;h</strong>.') : '')
      + p('Le matériel (Tiralo, Hippocampe, Audioplage…) et l\'accompagnement à la baignade se demandent dans la demande de créneau.')
      + p('Un groupe qui n\'est pas arrivé 30 minutes après le début du créneau peut perdre ses emplacements, qui sont alors donnés aux personnes présentes. Des absences répétées sans prévenir sont signalées à l\'équipe, qui peut prendre contact avec votre structure.'))
    : page([
        tuile('2', 'créneaux max par jour', '2 créneaux maximum par jour.'),
        tuile('40', 'réservations max par mois', '40 réservations maximum par mois.'),
        tuile('1&nbsp;+&nbsp;2', 'personne + accompagnants par place', 'Une place : 1 personne en situation de handicap et 2 accompagnants maximum.')
      ], [
        regle('bleu', 'inscrit', 'Inscription obligatoire pour réserver'),
        regle('vert', 'ok', 'Venir sans réserver : possible', 'Les personnes qui ont réservé passent en priorité'),
        regle('bleu', 'horloge', '30 min de retard = place libérée'),
        regle('ambre', 'alerte', '3 absences sans prévenir = réservations bloquées', 'Jusqu\'à la fin du mois')
      ],
        p('Une place = 1 transat et 2 chaises : 1 personne en situation de handicap et 2 accompagnants maximum.')
      + p('Sans réservation, arrivez de préférence en début de créneau. Si toutes les places sont occupées, il faudra attendre qu\'un emplacement se libère.')
      + p('Une réservation non honorée 30 minutes après le début du créneau est annulée : la place est donnée aux personnes présentes.')
      + p('Après 3 absences sans prévenir dans un même mois, les réservations en ligne sont suspendues jusqu\'au 1er du mois suivant et vos réservations à venir du mois sont annulées. Vous êtes prévenu·e par e-mail. Vous pouvez toujours venir sans réservation pendant cette période.')
      + p('Si une absence a une raison, répondez à cet e-mail ou écrivez-nous depuis <strong>Contact</strong> : l\'équipe peut lever la suspension.'));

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
