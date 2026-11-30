# Fusion Réservation + Planning : une connexion, une base, quatre rôles

## Contexte

Deux sites séparés aujourd'hui, publiés tous les deux sur `alexooosss.github.io` :

| | Réservation (`handiplage-reservation`) | Planning (`Planning-Handiplage`) |
|---|---|---|
| Technique | HTML + JavaScript simple | React + Vite (dossier `dist/` publié sur la branche `gh-pages`) |
| Base Supabase | projet `xriecamtpxpjicvbcpxw` | projet `yccmlcjaepaomkszrczz` |
| Données | tables (inscriptions, réservations, plans, capacités, groupes…) | **une seule ligne** `planning_state` (bloc JSON de toute la saison) |
| Comptes | Supabase Auth, rôle dans `app_metadata` (`staff` + drapeau `responsable`, `user`) | liste `accounts` dans le bloc JSON, **mots de passe en clair** |
| Règles d'accès | RLS par rôle | `planning_state` : « allow all » (lecture et écriture publiques) |

**Faille actuelle du Planning** : avant même la connexion, le navigateur télécharge tous les comptes (identifiants + mots de passe en clair) et vérifie le mot de passe lui-même. Avec la clé publique visible dans le site, n'importe qui peut lire tous les mots de passe et modifier le planning. La fusion corrige ce point.

## Objectif

- Une seule page de connexion (celle de la Réservation) pour tout le monde.
- Une seule base (celle de la Réservation) : le Planning y est déplacé.
- Après connexion, un compte administratif choisit entre « Réservations » et « Planning ».
- L'espace usager affiche le responsable présent sur la plage pendant le créneau en cours.

## Décisions validées (30 novembre 2026)

### Rôles et droits

| Rôle (libellé) | Stockage `app_metadata` | Réservation | Planning | Après connexion |
|---|---|---|---|---|
| **Responsable administratif** | `role: staff`, `responsable: true` | Tout | Tout (génération, validation, comptes, badges…) | Écran de choix |
| **Administratif plage** | `role: staff`, `responsable: false` | Tout **sauf** créer/modifier les plans et modifier les places usagers / groupes (table `capacites`) | **Lecture seule** : vue simple des plannings des équipes | Écran de choix |
| **Handiplagiste** | `role: agent` (nouveau), `pkey` = personne liée | Aucun accès | Son planning, comme aujourd'hui (événements, demandes d'échange/congé, collègues présents) | Planning directement |
| **Usager** | `role: user` | Son espace usager | Aucun accès | Espace usager |

Les rôles réutilisent le modèle existant (`staff` + drapeau `responsable`) ; seul `agent` est nouveau.

### Mention « Responsable sur la plage » (espace usager)

- Affiche **le prénom et le nom** du ou de la chef·fe d'équipe présent·e.
- Seulement **pendant un créneau usager en cours** (8h30–10h15, 10h30–12h15, 12h30–14h15, 14h30–16h15, 16h30–18h15) : rien entre les créneaux, ni hors des heures d'ouverture, ni les jours de fermeture.
- Calculé à partir du planning publié du jour : rôle « Chef·fe d'équipe » + horaire du jour qui couvre l'heure actuelle (M, AM, CP).

## Architecture retenue

Les deux sites **restent deux applications distinctes**, reliées par la même base et la même session :

- Même projet Supabase + même origine (`alexooosss.github.io`) ⇒ la session Supabase (stockée par le navigateur pour cette origine) est partagée : se connecter sur la Réservation suffit pour ouvrir le Planning.
- Pas de réécriture du Planning en JavaScript simple ni de la Réservation en React.

### Base de données (projet Réservation)

1. **`planning_state`** recréée à l'identique (`id`, `data jsonb`, `updated_at`), données copiées depuis l'ancien projet, **sans la liste `accounts`** (les comptes passent dans Supabase Auth).
   - Lecture : `staff` et `agent`.
   - Écriture : responsable administratif uniquement.
2. **`planning_demandes`** (nouvelle table) : les demandes d'échange / de congé sortent du bloc JSON, pour qu'un agent puisse en envoyer sans pouvoir réécrire tout le planning.
   - Un agent crée et lit **ses** demandes ; le staff les lit toutes ; le responsable les traite.
3. **`capacites`** : écriture réservée au responsable administratif (aujourd'hui : tout le staff). Lecture inchangée.
4. **Fonction `responsable_sur_la_plage()`** (`SECURITY DEFINER`, appelable par les usagers connectés) : renvoie uniquement `{prenom, nom}` du ou des chef·fes présent·es, ou rien hors créneau. Les usagers n'ont **jamais** accès au planning lui-même.
5. **`definir_role`** étendu au rôle `agent` (avec la personne liée).

### Comptes des handiplagistes : dossier de recrutement (validé le 30 novembre 2026)

Les handiplagistes se connectent avec **leur vraie adresse e-mail**. Le compte naît d'un **dossier de recrutement** en ligne, sur le modèle de l'inscription des usagers (formulaire → validation par l'équipe → invitation par e-mail) :

```
Recrutement validé (hors site)
  → la personne reçoit un lien vers le formulaire « Dossier de recrutement »
  → elle saisit ses informations (nom, prénom, e-mail, téléphone…) et dépose ses documents
  → le responsable administratif vérifie les documents
       ├─ document refusé : la personne est prévenue et redépose le document concerné
       └─ dossier validé  : compte créé (rôle agent, personne liée au planning),
                            e-mail d'invitation → elle choisit son mot de passe et se connecte
```

- Les informations saisies (nom, prénom, e-mail…) **alimentent l'équipe du Planning** : plus besoin de les ressaisir.
- Les documents vont dans un **espace de fichiers privé** (Supabase Storage) : seuls la personne (pour son dépôt) et le responsable administratif y ont accès. Les justificatifs des usagers restent comme aujourd'hui.
- La création du compte réutilise la fonction serveur d'invitation existante (`invite-user`), étendue au rôle `agent`.
- Mot de passe oublié : la personne le réinitialise elle-même par e-mail, comme les usagers.

### Responsable sur la plage : deux chef·fes en même temps

Si deux chef·fes sont présent·es au même moment (par exemple coupé + après-midi), **les deux noms** s'affichent : « Responsables sur la plage : Marie DUPONT et Paul MARTIN ».

### Parcours de connexion

```
login.html (Réservation) → identifiants
  ├─ staff (responsable ou plage) → choix.html : [ Réservations ]  [ Planning ]
  ├─ agent                        → Planning (son espace)
  └─ user                         → usager.html
```

Le Planning n'a plus de page de connexion : sans session, il renvoie vers `login.html`. Depuis chaque site, un lien permet de revenir à l'écran de choix (comptes staff).

## Étapes de réalisation

1. **Base** : migration SQL (rôle `agent`, `planning_state`, `planning_demandes`, droits `capacites`, `responsable_sur_la_plage()`), à exécuter dans le SQL Editor comme les migrations précédentes.
2. **Réservation** : écran de choix, redirections par rôle, restrictions « administratif plage » (onglet Plans déjà masqué ; réglage des places masqué), mention sur l'accueil usager.
3. **Planning** : branchement sur la base Réservation, connexion Supabase (suppression de la connexion maison et des mots de passe en clair), demandes via `planning_demandes`, vue lecture seule pour l'administratif plage, page Comptes reliée à Supabase Auth.
4. **Bascule** : copie des données de l'ancien projet, création des comptes agents, tests des quatre rôles, puis mise en ligne. L'ancien projet Supabase reste intact quelque temps en secours.

Le dossier de recrutement s'ajoute entre les étapes 3 et 4 (formulaire, validation, invitation).

Code du Planning : `projet handiplage site complet\Planning-Handiplage`, à côté de `handiplage-reservation`.

## Dossier de recrutement : contenu (d'après le courrier d'embauche 2026)

### Envoi du lien (validé)

Le responsable administratif saisit : prénom, nom, e-mail, **fonction** (handiplagiste, chef·fe d'équipe, administratif) et **mois du contrat** (ex. juin + juillet 2026). Le site envoie un **lien personnel** par e-mail. Seules les personnes recrutées peuvent donc remplir un dossier. Les dates limites (tenues, documents) sont réglables chaque saison.

### Formulaire de la recrue (5 parties numérotées)

1. **Mes coordonnées** : prénom, nom (repris du lien, modifiables), date de naissance, téléphone portable, adresse.
2. **Personne à prévenir** : nom, lien (parent, conjoint…), téléphone, saisis en ligne (pour l'affichage aux administratifs). Le formulaire papier signé est **aussi** demandé, dans les documents.
3. **Ma tenue** (date limite 1, ex. 14 avril) :
   - taille de t-shirt (S, M, L, XL, XXL) ;
   - répartition des 5 t-shirts entre coton et anti-UV (ex. 3 coton + 2 anti-UV : le total doit faire 5) ;
   - taille de short (S à XXL) ;
   - tour de tête pour le bob ou la casquette (S/M ou L/XL) ;
   - pointure (36 à 45).
4. **Mon PSC1** (formation aux premiers secours) : « Je n'ai pas le PSC1 » ou « Je l'ai, obtenu ou recyclé le … ». Le site en déduit la formation à suivre : **recyclage** si moins de 2 ans, **formation initiale** sinon, avec les dates de la saison.
5. **Mes documents** (date limite 2, ex. 20 avril), photo ou PDF :
   - attestation de carte Vitale de moins d'un an ;
   - relevé d'identité bancaire (RIB) ;
   - carte d'identité recto-verso ;
   - photo d'identité au format réglementaire ;
   - attestation de Journée défense et citoyenneté (JDC) ;
   - PSC1 : diplôme ou attestation de recyclage (si la personne l'a déjà) ;
   - attestation sur l'honneur de non-condamnation : modèle à télécharger, puis à déposer signé ;
   - formulaire « Personne à prévenir » : modèle à télécharger, puis à déposer signé.

La recrue peut enregistrer et revenir plus tard. Chaque document a son statut : à déposer, en attente de vérification, validé, ou refusé avec un motif (la recrue est prévenue par e-mail et redépose ce document).

### Rappels affichés à la recrue

- Appeler le service au 04 92 91 38 39 pour l'inscription au PSC1 et la visite médicale d'embauche.
- Formations obligatoires : formation Handiplagiste (tout le monde) et, selon le PSC1, recyclage ou formation initiale. Les dates et lieux sont réglés par le responsable chaque saison.

## Informations utiles aux administratifs

| Information | Pourquoi | Où elle s'affiche | Qui la voit |
|---|---|---|---|
| **Téléphone portable** de chaque membre | Appeler une personne absente alors qu'elle devait être sur la plage | Vue « Aujourd'hui sur la plage » (appel en un geste) et fiche de la personne | Responsable + administratif plage |
| **Personne à prévenir** (nom, lien, téléphone) | Accident ou malaise d'un membre de l'équipe | Fiche de la personne, bouton « Personne à prévenir » | Responsable + administratif plage |
| **Responsable(s) du moment** + téléphone | Savoir qui appeler sur la plage | En tête de la vue « Aujourd'hui sur la plage » | Responsable + administratif plage |
| **PSC1 : date et validité** | Vérifier que l'équipe présente est formée aux premiers secours ; alerte avant expiration | Fiche + alerte dans le suivi des dossiers | Responsable |
| **Visite médicale** : date | Condition d'embauche | Suivi des dossiers (date saisie par le responsable) | Responsable |
| **Formations suivies** (Handiplagiste, PSC1) | Condition pour travailler | Suivi des dossiers (cases cochées par le responsable) | Responsable |
| **Tailles de tenue** | Commande des tenues | Récapitulatif de commande : totaux par taille et par type de t-shirt, prêt à envoyer | Responsable |
| **Documents** et leur statut | Constituer le contrat saisonnier | Suivi des dossiers | Responsable uniquement |
| **Mois du contrat** | Construire l'équipe de chaque mois du Planning | Équipe du Planning (remplie automatiquement) | Responsable + administratif plage |

### Nouvelles vues

- **« Aujourd'hui sur la plage »** (Planning, responsable + administratif plage) : qui est présent maintenant et sur chaque demi-journée, responsable(s) du moment, téléphone de chacun en un geste. C'est la « vue simple » de l'administratif plage, avec le planning du mois en lecture seule.
- **« Suivi des recrutements »** (responsable) : une ligne par recrue avec l'avancement (lien envoyé, en cours, documents à vérifier, validé), les dates limites, un bouton de relance par e-mail, la vérification des documents, la date de visite médicale et les cases des formations.
- **« Commande des tenues »** (responsable) : totaux par taille, à imprimer ou copier.

## Décisions complémentaires (30 novembre 2026)

- Pas de photo sur les badges du Planning : la photo d'identité sert uniquement au dossier.
- Le formulaire « Personne à prévenir » signé est conservé, en plus de la saisie en ligne.
- La date de la visite médicale est enregistrée.

## Conservation des données

Durée légale, à confirmer avec le délégué à la protection des données du CCAS (rgpd@ccas-antibes.fr). Proposition par défaut, réglable :
- documents du dossier (pièce d'identité, RIB, Vitale…) : **5 ans après la fin du contrat**, durée habituelle des dossiers du personnel ;
- tailles de tenue : effacées à la fin de la saison ;
- personne à prévenir et téléphone : conservés le temps du contrat, puis avec le dossier.

Un message à la recrue explique ce qui est conservé, pourquoi et combien de temps.
