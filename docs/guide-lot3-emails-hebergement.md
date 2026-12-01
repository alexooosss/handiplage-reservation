# Mise en place du lot 3 : e-mails et hébergement

Guide pas à pas pour les responsables du site. Compter environ 30 minutes. Les étapes 1 à 7 sont nécessaires ; l'étape 8 est conseillée.

## 1. Lancer la migration dans Supabase

Supabase → **SQL Editor** → **New query** → coller le contenu de `supabase/migration-lot3.sql` → **Run**.
Le résultat doit afficher 3 tâches programmées : `handiplage-sauvegarde`, `handiplage-taches`, `handiplage-vivier`.

## 2. Créer l'adresse Gmail de test

Créer une adresse Gmail réservée au site, par exemple `handiplage.antibes.test@gmail.com`.
C'est une adresse de test : à terme, elle sera remplacée par l'adresse officielle du CCAS (étape 7, un seul réglage à changer).

## 3. Créer le compte Brevo (gratuit, 300 e-mails par jour)

1. Sur brevo.com, créer un compte avec l'adresse Gmail de l'étape 2.
2. **Expéditeurs** (Senders, Domains & Dedicated IPs → Senders) → **Ajouter un expéditeur** : l'adresse Gmail, nom « Handiplage — CCAS d'Antibes ». Valider avec le code reçu par e-mail.
3. **Clé API** : menu du compte → **SMTP & API** → onglet **API Keys** → **Generate a new API key** (nom : « Handiplage »). Copier la clé (elle commence par `xkeysib-`) : elle ne s'affiche qu'une fois.
4. **Clé SMTP** : même page, onglet **SMTP** → noter l'**identifiant SMTP** (ex. `xxxxxx@smtp-brevo.com`) et générer une **clé SMTP**.

> Avec une adresse Gmail comme expéditeur, une partie des e-mails peut arriver dans les indésirables : c'est normal pour un test. Avec l'adresse officielle du CCAS (et son domaine déclaré dans Brevo par le service informatique), ce problème disparaît.

## 4. Brancher Brevo sur les e-mails de connexion de Supabase

Supabase → **Authentication** → **Emails** → onglet **SMTP Settings** → activer **Enable custom SMTP** :

| Champ | Valeur |
|---|---|
| Sender email | l'adresse Gmail (étape 2) |
| Sender name | Handiplage — CCAS d'Antibes |
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | l'identifiant SMTP Brevo (étape 3.4) |
| Password | la clé SMTP Brevo (étape 3.4) |

Puis **Authentication** → **Rate Limits** : passer « emails sent per hour » à **100** (au lieu de quelques-uns).

## 5. Les modèles d'e-mails en français

Supabase → **Authentication** → **Emails** → onglet **Templates**. Pour chaque modèle, remplacer le sujet et le contenu (« Source ») :

| Modèle Supabase | Sujet | Contenu (fichier) |
|---|---|---|
| Invite user | Handiplage : choisissez votre mot de passe | `supabase/emails/invitation.html` |
| Reset password | Handiplage : nouveau mot de passe | `supabase/emails/mot-de-passe.html` |
| Confirm signup | Handiplage : confirmez votre adresse e-mail | `supabase/emails/confirmation.html` |
| Change email address | Handiplage : confirmez votre nouvelle adresse | `supabase/emails/changement-adresse.html` |

## 6. Les deux fonctions serveur

Supabase → **Edge Functions** :

1. **Secrets** → ajouter `BREVO_API_KEY` = la clé API Brevo (étape 3.3). (`SITE_URL` existe déjà.)
2. **Deploy a new function** → **Via Editor** → nom **`courriel`** → coller le contenu de `supabase/functions/courriel/index.ts` → **Deploy**.
3. Même chose avec le nom **`taches`** et le contenu de `supabase/functions/taches/index.ts`.
4. **Secrets** → ajouter aussi `BREVO_SMTP_LOGIN` (l'identifiant SMTP, `…@smtp-brevo.com`) et `BREVO_SMTP_KEY` (la clé SMTP), les mêmes que ceux de l'étape 4.
5. **SQL Editor** → coller le contenu de `supabase/migration-lot3-bilan.sql` → **Run** : la tâche `handiplage-bilan` apparaît dans la liste.

> **Bilan mensuel.** Le 1er de chaque mois, un bilan chiffré (réservations, inscriptions en attente, demandes, dossiers, vivier, dernière sauvegarde) part aux responsables par l'API Brevo. Une copie part aussi par SMTP, sur l'adresse d'envoi. Brevo désactive une clé inutilisée pendant 90 jours : ce bilan fait servir les deux clés chaque mois, y compris l'hiver. Si l'envoi par SMTP échoue, le bilan contient une alerte.

## 7. Régler l'adresse d'envoi dans le Planning

Planning → **Réglages** → **E-mails** : saisir l'adresse Gmail de l'étape 2, puis **M'envoyer un e-mail de test**.
L'e-mail doit arriver (vérifier aussi les indésirables). Régler au passage les **durées de conservation** (bloc « Conservation des données »).

## 8. (Conseillé) Sauvegarde chiffrée hors de Supabase

GitHub → dépôt `handiplage-reservation` → **Settings** → **Secrets and variables** → **Actions** → **New repository secret** :

- `SUPABASE_SERVICE_ROLE_KEY` : Supabase → Project Settings → API Keys → clé **service_role** (secrète : ne jamais la mettre ailleurs)
- `SAUVEGARDE_PHRASE` : une longue phrase secrète, **à noter et garder en lieu sûr** (sans elle, la sauvegarde est illisible)

Chaque dimanche, toute la base est exportée, chiffrée, et rangée 90 jours dans GitHub (onglet **Actions** → « Sauvegarde chiffrée de la base » → *Artifacts*).
Pour la relire : `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in sauvegarde.json.gz.enc -out sauvegarde.json.gz` puis `gunzip sauvegarde.json.gz`.

> Le réveil quotidien de Supabase et cette sauvegarde sont des tâches GitHub : elles ne tournent qu'une fois le travail mis en ligne (fusion dans `master`).

## Ce qui tourne ensuite tout seul

| Quand | Quoi |
|---|---|
| Chaque jour, 6 h–7 h | Réveil de Supabase (évite la mise en pause de l'offre gratuite) |
| Chaque jour, 4 h 30 | Vivier : fiches sans saison depuis plus de N ans supprimées |
| Chaque jour, 5 h–6 h | Pièces de recrutement supprimées N mois après la validation (e-mail aux responsables une semaine avant) ; justificatifs devenus inutiles supprimés |
| Le 1er du mois, 8 h–9 h | Bilan aux responsables (API + SMTP : garde les clés Brevo actives) |
| Chaque lundi, 4 h–5 h | Sauvegarde du planning dans la base (12 gardées, restaurables depuis Réglages) |
| Chaque dimanche, 3 h–4 h | Sauvegarde chiffrée de toute la base dans GitHub (si l'étape 8 est faite) |
