# Espace groupe et grilles horaires — décisions du 4 décembre 2026

Décisions prises une question à la fois avec le porteur du projet. Ordre de construction : **1. grilles horaires**, puis **2. espace groupe** (avec la correction des réservations côté serveur, point rouge n° 1 de l'audit).

## 1. Grilles horaires (« Plans et horaires »)

Fonctionnement calqué sur les Plans de la plage : on crée des grilles, on les programme sur des périodes, une grille par défaut couvre le reste de la saison. Toute la saison se règle au début.

| # | Décision |
|---|----------|
| H1 | Les grilles se règlent dans l'onglet Plans, renommé **« Plans et horaires »**, droit « Plans ». |
| H2 | Une grille = une liste de créneaux (début, fin). Exemples : « Été » 8h30–10h15 … 16h30–18h15 ; « Septembre » 9h30–11h15, 11h15–13h, 13h–14h45, 14h45–16h30. Elle s'applique à tout le site : usagers, groupes, Planning, Main courante, Stats. Les réservations existantes gardent leur créneau et ses horaires. |
| H3 | Programmer une grille sur des dates qui ont des réservations sur des créneaux absents de la nouvelle grille est **refusé, avec la liste des conflits** (comme les Plans). |
| H4 | Chaque créneau d'une grille a ses **places usagers et emplacements groupes** (par défaut 25 et 10). « Places ▾ » reste possible jour par jour et passe devant. |
| H5 | Les **horaires de l'équipe** (Matin, Après-midi, Coupé, Administratif) changent aussi selon la période. Les heures, la paie et la Couverture suivent. Les mois clôturés gardent leurs heures d'origine. |
| H6 | Les horaires de l'équipe font **partie de la grille** (une seule programmation). Seuls les comptes qui ont aussi le droit « Réglages » peuvent les modifier. |

## 2. Espace groupe

Groupes institutionnels encadrés par un établissement (IME, ESAT, FAM, EHPAD, centre hospitalier…). Remplace le formulaire actuel du site du CCAS.

| # | Décision |
|---|----------|
| G1 | Le groupe a un **compte** et choisit lui-même ses créneaux parmi les emplacements groupes libres ; **chaque demande est validée par un responsable**. |
| G2 | **1 emplacement = 3 personnes** (usagers et accompagnants confondus, arrondi au-dessus). Pas de limite de 6 personnes. |
| G3 | Une demande en attente **bloque ses emplacements** dès l'envoi ; ils sont libérés si elle est refusée. Rappel aux responsables pour les demandes en attente depuis plus de 24 h. |
| G4 | Comptes : **invitation par l'équipe** depuis la fiche du groupe, **et demande de compte en ligne** (structure, type, référent nom/fonction/e-mail/téléphone, commune) validée par un responsable, qui crée la fiche et envoie l'invitation. |
| G5 | **Un seul compte par structure** (le référent). |
| G6 | Règles de délai **réglables** par les responsables, valeurs par défaut : 48 h minimum ; avant le vendredi 10 h pour samedi, dimanche et lundi ; 2 créneaux maximum par jour. L'équipe peut toujours réserver hors délai depuis le Planning. |
| G7 | Chaque demande : **nombre de personnes accompagnées** et **nombre d'accompagnants** séparés (emplacements calculés sur le total), besoins (Tiralo, Hippocampe, Audioplage, accompagnement à la baignade 30 min max.), commentaire. |
| G8 | Le groupe peut **annuler en ligne jusqu'au début du créneau** (en attente ou validée) ; emplacements libérés, responsables prévenus par e-mail. Règle des 30 minutes inchangée. |
| G9 | Nouveau **droit « Groupes »** pour valider les demandes et les comptes (profil Responsable oui, compte commun non), appliqué par la base. Pastille sur l'onglet Groupes et l'écran des espaces. |
| G10 | E-mails au groupe : demande reçue, validée, refusée (motif), annulée par l'équipe, **rappel la veille** (créneau, emplacements, adresse, règle des 30 min, téléphone, lien d'annulation). |
| G11 | **E-mail aux responsables** (droit « Groupes ») à chaque nouvelle demande et à chaque annulation par un groupe, avec lien direct. |
| G12 | « Pas venu » des groupes : **avertissement** sur les demandes à valider après X absences dans la saison (réglable, 2 par défaut). Rien n'est bloqué. |
| G13 | Les réservations (usagers et groupes) sont **contrôlées par la base** : délais, places, pass, suspension, validation (audit, point rouge n° 1). |
