-- ════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles demandes du CCAS, lot 5 « interface de mailing » (docs/demandes-decembre-2026.md)
--   - Modèles de messages, envois (programmés ou immédiats, avec historique), destinataires de chaque envoi.
--   - Type « Information du CCAS » (usagers qui ont refusé exclus, lien de désinscription) ou « Message de service ».
--   - Envoi par lots par la fonction « mailing », toutes les 15 minutes, dans la limite du jour (offre gratuite
--     Brevo : 300 e-mails par jour en tout ; le mailing en prend au plus « mailing_quota_jour », 250 par défaut).
--   - Espace de fichiers « mailing » (images et PDF joints, lisibles par les destinataires).
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Modèles
CREATE TABLE IF NOT EXISTS public.mailing_modeles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom         text NOT NULL CHECK (length(trim(nom)) BETWEEN 1 AND 80),
  sujet       text NOT NULL DEFAULT '',
  corps       text NOT NULL DEFAULT '',          -- HTML simple (titres, gras, listes, liens, images)
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mailing_modeles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mailing_modeles_droit" ON public.mailing_modeles;
CREATE POLICY "mailing_modeles_droit" ON public.mailing_modeles FOR ALL TO authenticated
  USING (public.auth_droit('mailing')) WITH CHECK (public.auth_droit('mailing'));

-- 2. Envois (créés et lancés par la fonction « mailing », lus par l'interface)
CREATE TABLE IF NOT EXISTS public.mailing_envois (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sujet         text NOT NULL,
  corps         text NOT NULL,
  type          text NOT NULL CHECK (type IN ('information', 'service')),
  groupe        jsonb NOT NULL DEFAULT '{}'::jsonb,   -- description du choix des destinataires
  groupe_texte  text NOT NULL DEFAULT '',             -- « Usagers d'accord · ville : Antibes »…
  piece_jointe  jsonb,                                -- { "chemin": "...", "nom": "programme.pdf" }
  programme_le  timestamptz NOT NULL DEFAULT now(),
  statut        text NOT NULL DEFAULT 'programme' CHECK (statut IN ('programme', 'en_cours', 'termine', 'annule')),
  nb_total      int  NOT NULL DEFAULT 0,
  nb_envoyes    int  NOT NULL DEFAULT 0,
  nb_echecs     int  NOT NULL DEFAULT 0,
  nb_exclus     int  NOT NULL DEFAULT 0,
  cree_par      text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  termine_le    timestamptz
);
ALTER TABLE public.mailing_envois ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mailing_envois_lecture" ON public.mailing_envois;
CREATE POLICY "mailing_envois_lecture" ON public.mailing_envois FOR SELECT TO authenticated USING (public.auth_droit('mailing'));

CREATE TABLE IF NOT EXISTS public.mailing_destinataires (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  envoi_id    uuid NOT NULL REFERENCES public.mailing_envois(id) ON DELETE CASCADE,
  email       text NOT NULL,
  prenom      text NOT NULL DEFAULT '',
  nom         text NOT NULL DEFAULT '',
  inscription_id uuid,                              -- usager : pour la désinscription
  jeton       uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  statut      text NOT NULL DEFAULT 'a_envoyer' CHECK (statut IN ('a_envoyer', 'envoye', 'echec')),
  erreur      text,
  envoye_at   timestamptz,
  UNIQUE (envoi_id, email)
);
CREATE INDEX IF NOT EXISTS idx_mailing_dest_envoi ON public.mailing_destinataires (envoi_id, statut);
CREATE INDEX IF NOT EXISTS idx_mailing_dest_jour ON public.mailing_destinataires (envoye_at) WHERE statut = 'envoye';
ALTER TABLE public.mailing_destinataires ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mailing_dest_lecture" ON public.mailing_destinataires;
CREATE POLICY "mailing_dest_lecture" ON public.mailing_destinataires FOR SELECT TO authenticated USING (public.auth_droit('mailing'));

-- 3. Limite quotidienne du mailing (le reste de l'offre Brevo reste aux e-mails des sites)
ALTER TABLE public.reglages ADD COLUMN IF NOT EXISTS mailing_quota_jour int NOT NULL DEFAULT 250 CHECK (mailing_quota_jour BETWEEN 0 AND 100000);

-- 4. Fichiers des messages (images, PDF joints) : lisibles par tous (liens dans les e-mails)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('mailing', 'mailing', true, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "mailing_fichiers_depot" ON storage.objects;
CREATE POLICY "mailing_fichiers_depot" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'mailing' AND public.auth_droit('mailing'));
DROP POLICY IF EXISTS "mailing_fichiers_retrait" ON storage.objects;
CREATE POLICY "mailing_fichiers_retrait" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'mailing' AND public.auth_droit('mailing'));

COMMIT;

-- 5. Envoi par lots toutes les 15 minutes (fonction « mailing », protégée par le secret des tâches)
SELECT cron.unschedule('handiplage-mailing') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'handiplage-mailing');
SELECT cron.schedule('handiplage-mailing', '*/15 * * * *', $$
  SELECT net.http_post(
    url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/mailing',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
      'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
    body := jsonb_build_object('action', 'envoyer_lot'));
$$);

-- ── Vérification (doit renvoyer 1 ligne : handiplage-mailing) ──
SELECT jobname, schedule FROM cron.job WHERE jobname = 'handiplage-mailing';
