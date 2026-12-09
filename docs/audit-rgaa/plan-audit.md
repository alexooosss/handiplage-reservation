# Audit RGAA 4.1 du site Handiplage — préparation (9 décembre 2026)

## Pourquoi cet audit

La loi impose d'afficher en pied de page l'une de ces trois mentions, d'après le **taux de conformité mesuré par un audit** :

| Mention | Condition |
|---|---|
| Totalement conforme | 100 % des critères applicables respectés |
| Partiellement conforme | au moins 50 % |
| Non conforme | moins de 50 %, **ou aucun audit** |

Sans audit, le site doit afficher « non conforme ». Cet audit permettra de publier une déclaration d'accessibilité avec un vrai taux.

## Périmètre

**Phase 1 (cet audit) : tout ce que voit le public.** Pages publiques, espace usager, espace groupe, pages reçues par courriel.

**Phase 2 (plus tard) : outils internes.** Écrans de l'équipe (Réservations), Choix, Mailing, Planning des équipes. La loi s'applique aussi aux outils internes d'un organisme public. Ils seront audités dans un second temps, avec leur propre déclaration.

## Échantillon de pages

Le RGAA demande les pages obligatoires (accueil, contact, mentions légales, accessibilité, authentification), les pages les plus utilisées et chaque étape des démarches.

| N° | Page | Adresse | Pourquoi |
|---|---|---|---|
| P01 | Connexion | login.html | Accueil du site et authentification |
| P02 | Demande d'inscription | inscription-publique.html | Démarche principale (toutes les étapes du formulaire) |
| P03 | Espace usager : accueil | usager.html | Page la plus vue après connexion |
| P04 | Espace usager : Réserver | usager.html#reserver | Démarche principale (choix du jour, du créneau, confirmation) |
| P05 | Espace usager : Mes réservations | usager.html#reservations | Annulation d'une réservation |
| P06 | Espace usager : Mon compte | usager.html#compte | Mot de passe, demande de correction |
| P07 | Espace usager : Contact | usager.html#contact | Page contact obligatoire, formulaire, carte |
| P08 | Espace usager : Événements | usager.html#evenements | Inscription à un événement |
| P09 | Espace usager : Infos | usager.html#infos | Vidéo de présentation, documents |
| P10 | Accessibilité | accessibilite.html | Page obligatoire |
| P11 | Mentions légales | mentions-legales.html | Page obligatoire |
| P12 | Politique de confidentialité | politique-confidentialite.html | Page obligatoire (données personnelles) |
| P13 | Demande de compte groupe | groupe-demande.html | Démarche des structures |
| P14 | Espace groupe | groupe.html | Réservation pour un groupe |
| P15 | Réponse au dossier | reponse.html | Page reçue par courriel |
| P16 | Désinscription des informations | desinscription.html | Page reçue par courriel |
| P17 | Dossier de recrutement | recrutement.html | Démarche des candidats (dépôt de pièces) |

Chaque page est testée sur ordinateur et au format téléphone.

## Méthode

1. **Pré-contrôle automatique** (fait le 9 décembre 2026, résultats ci-dessous). Il repère environ 30 % des problèmes ; il ne remplace pas l'audit.
2. **Contrôle manuel, critère par critère**, avec la grille [grille-rgaa-4.1.csv](grille-rgaa-4.1.csv) (106 critères, s'ouvre dans Excel). Pour chaque page et chaque critère : **C** (conforme), **NC** (non conforme) ou **NA** (non applicable).
3. **Calcul du taux** : nombre de critères conformes ÷ (critères conformes + non conformes). Un critère est conforme s'il l'est sur toutes les pages où il s'applique.
4. **Déclaration d'accessibilité** : date, taux, pages testées, outils, liste des non-conformités et dérogations, puis changement de la mention dans les pieds de page.

## Outils

- Navigateur Microsoft Edge (ordinateur et format téléphone).
- **Lecteur d'écran NVDA** (gratuit) avec Edge ou Firefox ; TalkBack sur un téléphone Android.
- **Clavier seul** : Tab, Maj + Tab, Entrée, Espace, flèches, Échap.
- Contrastes : Colour Contrast Analyser (gratuit) ou l'inspecteur d'Edge.
- Zoom du navigateur à 200 % et largeur de 320 px (critère 10.11).
- Extension « Assistant RGAA » ou « WCAG Contrast checker » si besoin.
- axe-core 4.14 pour le pré-contrôle.

## Résultats du pré-contrôle automatique (axe-core, règles WCAG 2.1 A et AA)

**Aucune erreur bloquante détectée** sur 16 des 17 pages. Points relevés (les deux premiers sont corrigés depuis, le 9 décembre 2026 : nouveau passage sans aucune erreur sur les 17 pages) :

| Critère RGAA | Constat | Pages | Piste de correction |
|---|---|---|---|
| 11.9 (intitulé des boutons) | Les boutons des jours affichent « MAR. 13 JUIL. » mais sont annoncés « mardi 13 juillet, complet » : le texte visible n'est pas repris tel quel dans le nom accessible (gênant avec la commande vocale) | P04 (32 boutons) | **Corrigé** : `aria-label` retiré, le bouton lit « mar. 13 » puis « juillet, complet » en texte masqué |
| 7.1 (scripts) | Un attribut ARIA n'est pas autorisé sur l'élément qui le porte | P03, P14 | **Corrigé** : `aria-label` sur la date des annonces (`<time>`) remplacé par un texte masqué |
| 3.2 (contrastes) | Contraste impossible à calculer automatiquement (texte sur dégradé, image ou fond semi-transparent) | toutes | À mesurer à la main, surtout boutons orange en dégradé et textes sur photo |
| 4.3 (sous-titres) | Vidéo de présentation : sous-titres à vérifier | P09 | Vérifier qu'ils sont synchronisés et complets |

## Points à regarder de près pendant le contrôle manuel

D'après ce que l'on sait déjà du site :

- **Formulaire d'inscription (P02)** : regroupement des champs (11.5, 11.6), aide à la saisie des formats (11.10), messages d'erreur reliés aux champs, mots juridiques difficiles (déjà signalé sur la page Accessibilité).
- **Réserver (P04)** : carrousel des jours sur ordinateur (7.1, 7.3, 13.8 pour les animations), annonce du résultat après réservation (7.5, messages de statut).
- **Fenêtres de confirmation** (annulation, déconnexion) : focus piégé dedans et retour du focus à la fermeture (7.3, 12.8).
- **Carte Google Maps (P07)** : titre de cadre (2.1, 2.2) et alternative (adresse en texte, déjà présente).
- **Documents PDF téléchargeables** (règlement, justificatifs) : 13.3 (version accessible ou alternative).
- **Justificatif de handicap** : envoi en photo ou PDF uniquement (13.x) ; une alternative (courrier, sur place) doit être indiquée.
- **Délai de session** (13.1) : prévenir avant déconnexion automatique, s'il y en a une.
- **Zoom 200 % et 320 px de large** (10.4, 10.11) : en-têtes, barre des jours, tableaux.

## Estimation

- Contrôle manuel des 17 pages : environ 3 à 4 jours pour une personne formée au RGAA.
- Rédaction de la déclaration : une demi-journée.

Au vu du pré-contrôle, la mention « partiellement conforme » paraît atteignable pour la phase 1. Seul l'audit permettra de l'afficher.
