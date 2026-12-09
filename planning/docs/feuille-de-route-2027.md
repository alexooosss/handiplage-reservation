# Feuille de route Planning Handiplage — saison 2027

Décisions prises le 1er décembre 2026, question par question, après l'analyse complète du site.
Objectif : une gestion complète et autonome par les responsables du CCAS.

## Décisions

1. **Génération et régénération** : pas de régénération qui efface le travail. On saisit des *conditions* avant de générer ; la génération s'y adapte d'office. Les congés acceptés deviennent des conditions.
2. **Catalogue de conditions, le plus large possible** : absence (jour, période), seulement matin / après-midi, repos imposé, pas de coupé, présence obligatoire, ensemble / jamais ensemble, heures min / max, disponibilités récurrentes, horaire préféré, nb max de jours d'affilée, règles d'équipe (ex. un PSC1 par demi-journée, débutant jamais sans ancien), effectif renforcé un jour précis. Chaque condition est **obligatoire** ou **souhaitée**. En cas de contradiction : meilleur planning possible + liste des conditions non respectées. Plus une **note libre** (affichée, non appliquée).
3. **Qui saisit** : seuls les responsables valident. Les handiplagistes envoient des **demandes préalables** depuis leur espace (accepter / refuser avec motif / accepter en modifiant).
4. **Date limite des demandes préalables** : fixée par le responsable pour chaque mois ; ensuite, demande de congé classique.
5. **Trois étapes par mois** : Brouillon → **Publié** (référence, modifiable, changements tracés et notifiés) → **Clôturé** (seulement une fois le mois terminé ; figé, part à la paie). Avant publication, les agents ne voient rien (« Planning en préparation »).
6. **Modifications** : seuls les comptes responsables (il y en aura **plusieurs**). Enregistrement case par case (pas d'écrasement entre responsables), journal « qui / quand », voir qui est connecté.
7. **Prévenir l'agent d'un changement** : toujours dans son espace ; **e-mail en plus si le changement concerne les 7 prochains jours**.
8. **Types d'absence** : liste réglable (repos, récup, congé, maladie, absence non justifiée, formation, mission), case « compte des heures » réglable, une colonne par type dans l'export paie. À faire valider par le service RH / paie.
9. **Limites de temps de travail** : avertir sans bloquer. Seuils réglables (h/jour, h/semaine, h sup/semaine et /mois, coupés/mois, jours d'affilée). **Détail des heures sup par jour** (page Heures + 2e feuille de l'export paie).
10. **Contrat** : 35 h/semaine en réglage commun, modifiable par personne. Pas de salaires dans le site (le poste figure dans l'export). Afficher l'écart hebdomadaire aux 35 h.
11. **Nouvelle saison** : bouton qui range la saison dans l'Historique. **Vivier des anciens** (toutes années) avec données minimales (identité, contact, postes, saisons, note factuelle), sur consentement (case dans le dossier), suppression après N années sans saison (réglable, 3 ans à confirmer avec le DPO). On envoie d'abord une **demande « Souhaitez-vous revenir ? »** (Oui / Pas cette année / Ne plus me contacter), puis le responsable décide d'inviter.
12. **Pièces de recrutement** : suppression automatique après une **durée réglable** (défaut ex. 3 mois après validation, à confirmer avec le DPO), rappel au responsable une semaine avant, prolongation possible par dossier. La fiche reste.
13. **Adresse d'envoi des e-mails** : à terme une adresse officielle du CCAS ; tests avec une adresse Gmail dédiée + Brevo. Adresse changeable par un seul réglage.
14. **Hébergement Supabase** : à demander au CCAS (offre payante). En attendant : réveil quotidien, sauvegarde hebdomadaire automatique, justificatifs des inscriptions usagers déplacés vers l'espace de fichiers.
15. **Renfort** : proposer des remplaçants classés **et les prévenir** (e-mail + espace, Disponible / Pas disponible), le responsable choisit, planning mis à jour, les autres prévenus.
16. **Calendrier du téléphone** : abonnement automatique, lien personnel secret et renouvelable.
17. **Téléphone (responsables)** : vue « Aujourd'hui » par défaut + onglet « Semaine », grille du mois accessible.
18. **Apparence** : harmoniser d'abord en-tête et logo entre les deux sites ; maquettes plus tard pour un alignement complet sur Réservations.
19. **Page Réglages** (responsables) : limites, absences, durées de conservation, adresse e-mail, dates limites, recrutement, et zone **Sauvegardes** (sauvegarder, importer, sauvegardes automatiques datées, restauration avec confirmation).

D'office (sans choix nécessaire) : lien compte ↔ fiche d'équipe par identifiant fixe (plus par le nom) ; les agents ne reçoivent que leurs données (plus de journal interne ni de motifs des collègues).

## Ordre de réalisation (validé)

1. **Fondations** : lien par identifiant, confidentialité, Brouillon / Publié / Clôturé, plusieurs responsables + journal, année calculée, page Réglages.
2. **Préparer la saison** : Nouvelle saison + vivier, demandes préalables avec date limite, conditions de génération.
3. **E-mails et hébergement** : Brevo + Gmail de test, modèles en français, réveil, sauvegardes, justificatifs déplacés.
4. **Pendant la saison** : types d'absence, limites d'heures + détail par jour, notifications de changement, appel à renfort.
5. **Confort** : calendrier du téléphone, vues Aujourd'hui / Semaine, harmonisation de l'en-tête.

## Lot 4 : précisions (1er décembre 2026)

1. **Types d'absence** (liste courte, réglable, à faire valider par le service RH) : Repos (R), Récup (RC), Maladie, Absence non justifiée, Formation, Congé (code **CG**, car CP = coupé). Seule la Formation compte comme heures travaillées par défaut ; chaque type a sa colonne dans l'export paie.
2. **Seuils d'alerte** (avertir sans bloquer, réglables) : 10 h/jour, 48 h/semaine, 8 h sup/semaine, 25 h sup/mois, 6 coupés/mois, 6 jours d'affilée.
3. **Heures sup : les deux calculs.** L'export paie compte les heures au-delà de 35 h par semaine (lundi–dimanche, détail par jour) ; les 4 h 05 des demi-journées complétées en coupé restent repérées jour par jour, dans une colonne à part.
4. **Prévenir d'un changement** (mois publié) : espace de l'agent tout de suite (repère « Nouveau », les responsables voient qui a vu) ; e-mail regroupé envoyé **10 minutes après la dernière modification** si le changement touche les 7 prochains jours (un changement annulé entre-temps ne part pas).
5. **Renfort** : candidats classés (écartés : déjà au travail, absents, seuil obligatoire dépassé ; puis aucun seuil d'alerte dépassé, moins d'heures dans le mois, compétence manquante en tête). Les **5 premiers** cochés d'office, modifiables ; bouton « Prévenir les suivants ».
6. **Absence imprévue** : l'agent la signale depuis son espace (« Je ne pourrai pas venir » : jour, type, mot) ; e-mail immédiat aux responsables ; un responsable confirme (l'absence est placée, renfort proposé). Rappel à l'agent d'appeler si c'est le jour même.

## Lot 5 : précisions (2 décembre 2026)

1. **Calendrier du téléphone** (handiplagistes et chef·fes) : l'essentiel seulement. Titre « Handiplage · Matin / Après-midi / Coupé / Administratif », horaires (un coupé = deux créneaux, pause de midi libre), lieu « Handiplage, plage de la Salis, Antibes », événements du jour ; ni absences ni noms de collègues. Mois publiés seulement. Lien personnel secret, renouvelable.
2. **Vue « Aujourd'hui »** (par défaut sur téléphone pour les responsables) : alerte et bouton « Appel à renfort » si une demi-journée est sous le minimum, présents du matin et de l'après-midi, absents, « À traiter » (absences signalées, renforts), événement du jour, jours précédent / suivant. **Onglet « Semaine »** : 7 jours, effectif matin / après-midi en couleur, repères absences et événements ; un jour ouvre sa vue « Aujourd'hui ».
3. **En-tête** : repères communs avec les Réservations (même logo, même bleu, « Changer d'espace » et « Déconnexion » au même endroit) ; le Planning garde sa barre latérale. Maquettes complètes plus tard.
4. **Administratif plage** : vue « Aujourd'hui » en lecture seule (présents, absents), sans renfort ni « À traiter ». Pas de calendrier du téléphone pour les responsables ni l'administratif.

## État au 2 décembre 2026

Les lots 1 à 5 sont en ligne. Ajouts faits en route pendant le lot 5 : onglets en bas de l'écran pour les handiplagistes sur téléphone, espace agent épuré (changements affichés seulement s'il y a du nouveau, absence imprévue sur une ligne), profil nettoyé, page Réglages en 5 onglets.

Décision 18 (alignement complet sur Réservations) : trois maquettes présentées (navigation en onglets, barre latérale claire, couleurs seules). **On garde l'apparence actuelle pour l'instant** ; à reprendre plus tard si besoin.

Restent du côté du CCAS : hébergement Supabase payant (décision 14), durées de conservation à confirmer avec le DPO (décisions 11 et 12), liste des types d'absence à faire valider par le service RH / paie (décision 8).
