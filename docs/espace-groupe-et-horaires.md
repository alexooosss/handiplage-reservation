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

## 3. Mise en œuvre (7 décembre 2026)

| Où | Quoi |
|----|------|
| `supabase/migration-espace-groupe.sql` | Droit « groupes », rôle « groupe », tables `demandes_groupe`, `demandes_compte_groupe`, `reglages_groupes`, fonctions de demande, validation, annulation, disponibilités, absences (G1–G12). |
| `supabase/migration-controles-reservations.sql` | Réservations des usagers contrôlées par la base (G13, audit point rouge n° 1). |
| `groupe.html`, `js/groupe-app.js`, `css/groupe.css` | Espace groupe : demander un créneau, mes demandes (annulation), ma structure. |
| `groupe-demande.html` | Demande de compte en ligne (lien depuis la page de connexion). |
| `js/groupes-demandes.js`, `js/groupes.js` | Côté équipe : demandes à valider (pastille), demandes de compte, réglages, compte de l'espace groupe sur la fiche. |
| `supabase/functions/courriel` | E-mails des groupes et des responsables, invitations ; `taches` : rappel de la veille et relance après 24 h. |

Ordre de mise en service : 1. `migration-espace-groupe.sql` ; 2. redéployer les fonctions `courriel` et `taches` ; 3. publier le site ;
4. `migration-controles-reservations.sql` (après la publication : le site publié ne change pas, mais tester une réservation usager ensuite).

### Compléments (7 décembre 2026)

- Espace groupe redessiné sur le modèle de l'espace usager : colonne de gauche (adresse, horaires, saison), bandeau des jours sur six semaines, cartes de créneaux en couleur, message « La saison est terminée » hors saison.
- Rubrique « Contact » : téléphone, e-mail, adresse, plan et itinéraire (pas de formulaire de message).
- « Ma structure › Modifier » : le ou la référent·e met à jour la fiche (nom, type, référent·e, fonction, téléphone, commune, adresse). Enregistré tout de suite, e-mail aux responsables (droit « groupes ») avec les changements. Script : `supabase/migration-groupe-fiche.sql`, action « groupe_fiche » de la fonction courriel.
- E-mail de connexion : changé par le groupe avec un lien de confirmation (Supabase) ; une fois confirmé, l'e-mail de la fiche suit et les responsables sont prévenus. Mot de passe modifiable aussi.
- RGPD : notes internes de l'équipe sur une structure déplacées dans `groupes_notes` (équipe seulement). Conservation : demandes de créneaux 2 ans après la fermeture saisonnière, structure + compte supprimés après 2 ans sans venue ni demande, demandes de compte traitées 3 mois (fonction SQL `purger_donnees_groupes`, appelée chaque nuit par « taches »). Politique de confidentialité complétée (espace groupe, Brevo comme sous-traitant). Le commentaire d'une demande rappelle de ne mettre ni nom ni information médicale.
- Présentation alignée sur l'espace usager : accueil à tuiles (Demander un créneau, Mes demandes, Ma structure, Infos, Contact, Événements), « ← Accueil » et bouton retour du navigateur. Infos, Équipements et Événements sont les écrans des usagers avec une variante groupe (`inscription.groupe`) : règles des groupes dans Infos, événements en consultation seule avec un bouton « Demander un créneau de groupe le … » qui ouvre la demande à cette date.
