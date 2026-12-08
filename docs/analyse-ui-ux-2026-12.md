# Analyse UI / UX des sites Handiplage — 7 décembre 2026

Analyse faite sur 48 captures d'écran avec les données fictives des guides, au 13 juillet 2027 à 10 h 52 (créneau 10h30 – 12h15 en cours).
Sites et écrans regardés :
- **Réservations, côté équipe :** Plage (ordinateur, tablette 1024 px, téléphone), Planning, Main courante, Inscription, Groupes, Messages, Événements, Stats, Plans et horaires, Mon compte, Mailing et Choix de l'espace.
- **Espace usager :** accueil, Réserver, Mes réservations, Mon compte, Événements, Infos et Contact, sur ordinateur et sur téléphone.
- **Pages publiques :** connexion, demande d'inscription, demande de compte groupe.
- **Espace groupe :** déjà revu en détail le 7 décembre, il reprend l'espace usager.
- **Planning des équipes :** compte responsable (Planning, Aujourd'hui, mobile) et compte handiplagiste.

Le Planning du site Réservations a été regardé pour l'**équipe** (grille de la semaine). « Planning des équipes » désigne l'autre site.

---

## Ce qui marche bien

- **« Ce qu'il reste à faire » en premier.** Inscription, Groupes et Messages s'ouvrent sur le même modèle : des chiffres clés, un bloc « À traiter », puis la liste. On sait tout de suite quoi faire.
- **L'accueil usager est simple.** Il a un grand bouton « Réserver », la prochaine réservation, le pass du mois et cinq tuiles claires. L'espace groupe suit la même logique.
- **La Main courante est adaptée à la tablette.** Les boutons – / + sont gros, le créneau en cours est mis en évidence et le journal du jour suit en dessous.
- **La page « Choix de l'espace » est claire.** Elle montre trois espaces, un état du jour (plage ouverte, responsable, réservations) et des raccourcis avec des pastilles.
- **Le Mailing guide pas à pas.** Il suit des étapes numérotées (1 À qui ? 2 Le message) et montre un aperçu téléphone, tablette ou ordinateur.
- **Les confirmations se font dans la page**, sans fenêtre surgissante : supprimer un événement, retirer une annonce, etc.
- **La navigation mobile a une barre en bas** sur la Plage et dans le Planning des équipes, avec des pastilles de nombre.

---

## Priorité 1 : gêne l'usage ou induit en erreur

### 1. Année 2026 écrite en dur dans la demande d'inscription
Le titre affiche « Demande d'inscription 2026 » et la case dit « …règlement de fonctionnement Handiplage **2026** ». Pendant ce temps, la colonne de gauche annonce la saison 2027. En 2027, les personnes s'inscriront donc à une saison qui semble passée.
→ Lire l'année depuis `app_config.saison_courante`, comme le fait la colonne de gauche ([inscription-publique.html:54](../inscription-publique.html#L54), [inscription-publique.html:210](../inscription-publique.html#L210)).

### 2. Contrastes trop faibles là où le public est le plus fragile
Ces endroits gênent les personnes malvoyantes, alors que c'est justement le public de la Handiplage :
- **Réserver (usager) :** les créneaux indisponibles sont écrits en gris clair sur gris très clair (« Limite journalière atteinte »). Le jour choisi est en blanc sur bleu pâle.
- **Planning (équipe) :** les jours passés sont estompés, et les compteurs « 0/10 GROUPES » sont en gris sur gris.
- **Petits textes en capitales grises :** RÉSERVATIONS, GROUPES, SANS RÉSERVATION, en 9 à 10 px.

→ Ces textes doivent atteindre au moins 4,5:1. Pour signaler « indisponible », mieux vaut une icône ou une mention barrée qu'un texte très pâle.

### 3. Les barres de progression ne disent pas la même chose
- **Pass usager :** « 11 / 40 réservations restantes » avec une barre remplie à 27 %. La barre montre-t-elle ce qui reste, ou ce qui est utilisé ?
- **Fiche équipe :** même chose avec « 15 / 40 restantes » et une barre à 38 %.
- **Absences :** la barre montre ce qui est **consommé** (2 / 3).

→ Choisir un seul sens. Je propose « utilisé » partout, avec le texte « 29 utilisées · 11 restantes ».

### 4. « Prochaine réservation » montre une réservation déjà passée
À 10 h 52, « Mes réservations » met en avant celle de **8h30 – 10h15** comme « Prochaine réservation ». La réservation en cours (10h30) se retrouve dans « Ensuite ».
→ Afficher « En ce moment » pour le créneau en cours, et ne plus mettre en avant un créneau terminé.

### 5. Messages d'erreur techniques montrés tels quels
Le Mailing a affiché « Nombre de destinataires indisponible : *Cannot read properties of undefined (reading 'quota')* ». Ici, c'est la fausse base de test qui l'a provoqué. Mais le site affiche le message brut de l'erreur, donc un vrai incident s'afficherait de la même façon.
→ Afficher une phrase compréhensible (« Impossible de compter les destinataires pour l'instant. Réessayez dans un moment. ») et garder le détail dans la console.

### 6. La vue Plage sur tablette, l'outil principal sur le sable
- **En 1024 px :** l'en-tête passe sur deux lignes et prend 95 px. L'horloge disparaît et les noms sont coupés (« DURAND… »).
- **Le plan** laisse environ un quart de la hauteur à la mer et au sable vide.
- **Les minuteurs** des emplacements s'affichent en minutes:secondes au-delà d'une heure : « 82:59 », « 202:59 ». C'est peu lisible d'un coup d'œil ([js/timer.js:12](../js/timer.js#L12)).

→ Il faut un en-tête compact sur tablette : menu en icônes ou onglets secondaires dans « ⋯ », horloge gardée. Le plan doit être recadré sur la zone des emplacements, et les minuteurs écrits « 1h23 ».

### 7. « Déconnexion » est le bouton le plus visible de l'en-tête
Il est plein et bleu foncé, juste à côté du profil. Sur une tablette partagée, un mauvais appui déconnecte toute l'équipe.
→ Le passer en bouton secondaire, ou le ranger dans le menu du profil, avec une confirmation sur le compte commun.

### 8. Le Planning des équipes est difficile à lire sur téléphone
Sur mobile, cinq bandeaux d'alerte et le bloc « condition » remplissent tout l'écran avant la grille, qui est à peine visible. Sur ordinateur aussi, la grille est très dense :
- les 31 colonnes ne tiennent pas, le 31 est coupé ;
- les abréviations sont nombreuses : M, AM, R, CP, AD, MAL, CG ;
- des micro-pastilles L, V, HS et H s'y ajoutent.

→ Sur mobile, ouvrir par défaut sur « Aujourd'hui » ou sur la semaine, et replier les alertes en une ligne (« 3 alertes ▾ »). Sur ordinateur, garder une légende visible et donner le détail d'une case au survol.

---

## Priorité 2 : cohérence et clarté

### 9. Deux sites, deux styles
| | Réservations | Planning des équipes |
|---|---|---|
| Fond | bleu très clair | beige / gris chaud |
| Menu | onglets en haut | colonne sombre à gauche |
| Heures | police normale | police à chasse fixe (« 09h00 ») |
| Badges | pastilles arrondies | étiquettes beiges |

Les deux sites sont utilisés par les mêmes personnes, et l'on passe de l'un à l'autre par « Choix de l'espace ». Ce changement de style donne l'impression de changer de logiciel.
→ Mettre en commun les couleurs, les polices et les formes de boutons dans une petite feuille partagée.

### 10. L'orange veut dire trop de choses
Il sert à la fois pour :
- le bouton principal (« Sans réservation », « Nouvelle inscription », « Se connecter ») ;
- « Aujourd'hui » ;
- « À traiter » ;
- les avertissements ;
- les absences ;
- le créneau de 12h30.

Il n'attire donc plus l'œil sur ce qui est urgent.
→ Réserver l'orange à **l'action principale** de chaque écran et à rien d'autre. Marquer « Aujourd'hui » en bleu, et les alertes en rouge ou ambre avec une icône.

### 11. Des couleurs de créneaux sans signification
Chaque créneau a sa couleur (bleu, vert, orange, violet, jaune) dans le Planning de l'équipe, dans Réserver et dans Mes réservations. Ces couleurs ne veulent rien dire, mais elles se confondent avec les couleurs d'état :
- vert = « réservé » ou « en cours » ;
- orange = alerte ;
- violet = « Responsable ».

→ Créneaux en couleur neutre, et couleurs réservées aux états.

### 12. Le vocabulaire change d'un écran à l'autre
- **Créneau, plage horaire, séance, réservation :** « 2 plages horaires max / jour » dans Infos, « 15 séances » dans la fiche, « créneaux » ailleurs.
- **Libellés différents pour le même écran :** l'onglet « Inscription » s'appelle « Inscrits » dans la barre mobile, « Main courante » est écrit en entier en haut, etc.
- **« Staff Handiplage »** dans Mon compte de l'équipe. Mieux vaut « Équipe Handiplage », ou le nom du profil (« Responsable », « Compte commun »).
- **Pluriels avec « (s) » :** « 1 absence(s) imprévue(s) signalée(s) » dans le Planning des équipes.

→ Une liste de mots validée : **créneau** (jamais « plage horaire » ni « séance »), **réservation**, **inscription**, **passage**. Accorder les pluriels selon le nombre.

### 13. Boutons ambigus ou sans texte
- **En-tête de l'équipe :** deux icônes rondes sans libellé, une grille et un bonhomme. Il faut deviner « Espaces » et « Mon compte ». Ajouter le texte sur ordinateur et une infobulle partout.
- **Plage, liste « En attente d'arrivée » :** le bouton « Annuler » se lit comme « annuler mon geste ». Préférer « Annuler la réservation ».
- **Fiche d'inscription :** le bouton « Kevin refuse désormais le gilet » se lit comme une phrase d'état, pas comme une action. Préférer « Noter un refus du gilet ».
- **Groupes :** « Demandes à valider » ressemble à une étiquette beige, pas à un bouton, et n'affiche pas de nombre.
- **« ↓ Sans réservation » :** la flèche vers le bas n'évoque rien. Préférer « + Arrivée sans réservation ».

### 14. Formulaires publics
- **Exemples pris pour des réponses :** « NOM », « 06600 », « Antibes », « adresse@mail.fr » ont l'air déjà remplis. Écrire « ex. 06600 » en gris plus clair, ou mettre l'exemple sous le champ.
- **« Modalité de contact préférée » :** les cases à cocher font environ 16 px et sont mal alignées avec leur texte. Il faut des zones d'appui d'au moins 44 px, ou des boutons « Téléphone » / « E-mail » plus gros.
- **Formulaires longs :** ils ne montrent nulle part leur avancement. Ajouter « Étape 2 sur 5 » ou un sommaire collant.

### 15. Espace usager
- **Mon compte** est en lecture seule, sans dire comment corriger une erreur. Ajouter « Une information a changé ? Écrivez-nous (Contact) » ou un bouton qui pré-remplit un message.
- **Réserver :**
  - les jours n'indiquent pas s'il reste de la place (tous ont la même bordure verte) ;
  - le mot « juil. » est écrit à la verticale ;
  - sur téléphone, rien n'indique qu'on peut faire défiler les jours.
  - → Une pastille « complet / peu de places » sous chaque jour, et des flèches.
- **Sur ordinateur,** la colonne photo prend un quart de la largeur pour trois lignes d'information. Elle pourrait être plus étroite, ou montrer la prochaine réservation et le contact.

### 16. Écrans de l'équipe
- **Événements :** la moitié droite reste vide (« Choisissez un événement… »). Ouvrir automatiquement le prochain événement.
- **Mon compte de l'équipe :** quand on y est, l'icône du profil disparaît de l'en-tête (rond blanc vide). C'est un petit défaut d'affichage.
- **Fiche d'inscription :** elle est très longue (pass, absences, historique, identité, engagements…). Une barre d'ancres en haut (Pass · Absences · Historique · Identité · Justificatifs · Engagements) éviterait de défiler.
- **Groupes et Messages :** les blocs « À relancer » et « Derniers messages traités » sont bien faits. On pourrait étendre « À relancer » aux usagers inscrits qui ne sont jamais venus.

---

## Priorité 3 : finitions

- **Pied de page :** « Accessibilité : non conforme » s'affiche sur tous les écrans de l'équipe. Il est obligatoire sur les pages publiques, mais pourrait être retiré des écrans internes. Surtout, il faudra le faire évoluer avec l'audit RGAA.
- **Hauteur des écrans :** plusieurs écrans d'ordinateur laissent de grands vides (Plans et horaires, Mon compte, Événements) pendant que d'autres débordent. Une largeur maximale de contenu, comme celle de Choix et Mailing, rendrait l'ensemble plus homogène.
- **Stats :** le graphique « Réservations par jour » a des barres très larges quand la période est courte. Fixer une largeur maximale de barre.
- **Planning des équipes :**
  - l'accueil du compte responsable ouvre directement la grille, sans tableau de bord, alors que le site Réservations commence toujours par « ce qu'il reste à faire » ;
  - côté handiplagiste, « Bonjour » n'affiche pas le prénom.

---

## Proposition de lots

| Lot | Contenu | Taille |
|---|---|---|
| **A. Corrections rapides** | 1 (année), 3 (barres), 4 (prochaine réservation), 5 (messages d'erreur), pluriels « (s) », vocabulaire « créneau », « Staff », icône du profil | 1 séance |
| **B. Tablette sur la plage** | 6 (en-tête compact, plan recadré, minuteurs « 1h23 »), 7 (Déconnexion), libellés des boutons de la Plage (13) | 1 séance |
| **C. Contrastes et couleurs** | 2 (contrastes), 10 (orange), 11 (couleurs des créneaux), cases à cocher (14) | 1 à 2 séances, à faire avec l'audit RGAA |
| **D. Espace usager** | 15 (Mon compte, pastilles de disponibilité, défilement des jours), exemples des formulaires (14) | 1 séance |
| **E. Planning des équipes** | 8 (mobile, alertes repliées, légende), 9 (style commun aux deux sites) | 2 séances |
