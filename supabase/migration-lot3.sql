-- ════════════════════════════════════════════════════════════════════════
-- Migration : lot 3 « E-mails et hébergement » (feuille de route 2027)
--   1. Réglages partagés : adresse d'envoi des e-mails, durées de conservation
--   2. Sauvegardes du planning dans la base (chaque semaine + à la demande), restaurables
--   3. Justificatifs des usagers dans un espace de fichiers privé (plus dans la base)
--   4. Suppressions automatiques : vivier, pièces de recrutement (rappel une semaine avant)
--   5. Tâches programmées (pg_cron) : sauvegarde, nettoyages, appel de la fonction « taches »
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run.
-- Peut être relancé sans risque. Prérequis : migrations planning lot 1 et lot 2.
-- ════════════════════════════════════════════════════════════════════════

-- Extensions des tâches programmées (déjà disponibles dans Supabase, à activer)
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

BEGIN;

-- ────────────────────────────────────────────────────────────────────────
-- 1. Réglages partagés
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.reglages (
  id                        int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  expediteur_email          text NOT NULL DEFAULT '',
  expediteur_nom            text NOT NULL DEFAULT 'Handiplage — CCAS d''Antibes',
  conservation_pieces_mois  int  NOT NULL DEFAULT 3 CHECK (conservation_pieces_mois BETWEEN 1 AND 60),
  conservation_vivier_ans   int  NOT NULL DEFAULT 3 CHECK (conservation_vivier_ans BETWEEN 1 AND 10),
  updated_at                timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.reglages (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.reglages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reglages_lecture" ON public.reglages;
CREATE POLICY "reglages_lecture" ON public.reglages FOR SELECT TO authenticated USING (public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "reglages_modif" ON public.reglages;
CREATE POLICY "reglages_modif" ON public.reglages FOR UPDATE TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- ────────────────────────────────────────────────────────────────────────
-- 2. Sauvegardes du planning (dans la base : protègent contre une erreur de manipulation)
--    On garde les 12 dernières ; une sauvegarde identique à la précédente n'est pas refaite.
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sauvegardes (
  id          bigserial PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  origine     text NOT NULL DEFAULT 'auto' CHECK (origine IN ('auto', 'manuelle')),
  auteur      text NOT NULL DEFAULT '',
  empreinte   text NOT NULL,
  taille      int  NOT NULL,
  data        jsonb NOT NULL
);
ALTER TABLE public.sauvegardes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sauvegardes_lecture" ON public.sauvegardes;
CREATE POLICY "sauvegardes_lecture" ON public.sauvegardes FOR SELECT TO authenticated USING (public.auth_est_responsable());

CREATE OR REPLACE FUNCTION public._sauvegarder_planning(p_origine text, p_auteur text)
RETURNS bigint AS $$
DECLARE d jsonb; h text; n bigint;
BEGIN
  SELECT data INTO d FROM public.planning_state WHERE id = 'handiplage-antibes';
  IF d IS NULL THEN RETURN NULL; END IF;
  h := md5(d::text);
  IF p_origine = 'auto' AND EXISTS (SELECT 1 FROM public.sauvegardes WHERE empreinte = h AND id = (SELECT max(id) FROM public.sauvegardes)) THEN
    RETURN NULL;   -- rien n'a changé depuis la dernière sauvegarde
  END IF;
  INSERT INTO public.sauvegardes (origine, auteur, empreinte, taille, data)
  VALUES (p_origine, COALESCE(p_auteur, ''), h, octet_length(d::text), d) RETURNING id INTO n;
  DELETE FROM public.sauvegardes WHERE id NOT IN (SELECT id FROM public.sauvegardes ORDER BY id DESC LIMIT 12);
  RETURN n;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public._sauvegarder_planning(text, text) FROM PUBLIC, anon, authenticated;

-- « Sauvegarder maintenant » (Réglages du Planning), réservé aux responsables
CREATE OR REPLACE FUNCTION public.sauvegarder_maintenant()
RETURNS bigint AS $$
BEGIN
  IF NOT public.auth_est_responsable() THEN RAISE EXCEPTION 'Réservé aux responsables'; END IF;
  RETURN public._sauvegarder_planning('manuelle', COALESCE(auth.jwt() ->> 'email', ''));
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.sauvegarder_maintenant() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sauvegarder_maintenant() TO authenticated;

-- ────────────────────────────────────────────────────────────────────────
-- 3. Justificatifs des usagers : espace de fichiers privé « justificatifs »
--    Dans l'inscription, le champ garde seulement une référence « stockage:<type>:<chemin> ».
--    Dépôt possible depuis le formulaire public (sans connexion), dans « inscriptions/… » uniquement ;
--    lecture et suppression : équipe administrative seulement.
-- ────────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('justificatifs', 'justificatifs', false, 10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "justificatifs_depot" ON storage.objects;
CREATE POLICY "justificatifs_depot" ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'justificatifs' AND (storage.foldername(name))[1] = 'inscriptions');
DROP POLICY IF EXISTS "justificatifs_lecture" ON storage.objects;
CREATE POLICY "justificatifs_lecture" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'justificatifs' AND public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "justificatifs_modif" ON storage.objects;
CREATE POLICY "justificatifs_modif" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'justificatifs' AND public.auth_user_role() = 'staff')
  WITH CHECK (bucket_id = 'justificatifs' AND public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "justificatifs_retrait" ON storage.objects;
CREATE POLICY "justificatifs_retrait" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'justificatifs' AND public.auth_user_role() = 'staff');

-- Nombre de justificatifs encore stockés dans la base (bouton « Déplacer » de l'écran Inscriptions)
CREATE OR REPLACE FUNCTION public.justificatifs_a_deplacer()
RETURNS TABLE (id uuid) AS $$
  SELECT i.id FROM public.inscriptions i
  WHERE i.metadata ->> 'justificatif1' LIKE 'data:%' OR i.metadata ->> 'justificatif2' LIKE 'data:%'
$$ LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp;
GRANT EXECUTE ON FUNCTION public.justificatifs_a_deplacer() TO authenticated;

-- Fichiers qui ne sont plus utilisés par aucune inscription (remplacés, supprimés) : nettoyés par « taches »
CREATE OR REPLACE FUNCTION public._justificatifs_orphelins()
RETURNS TABLE (chemin text) AS $$
  SELECT o.name FROM storage.objects o
  WHERE o.bucket_id = 'justificatifs' AND o.created_at < now() - interval '2 days'
    AND NOT EXISTS (SELECT 1 FROM public.inscriptions i
                    WHERE i.metadata ->> 'justificatif1' LIKE '%:' || o.name
                       OR i.metadata ->> 'justificatif2' LIKE '%:' || o.name)
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, storage, pg_temp;
REVOKE ALL ON FUNCTION public._justificatifs_orphelins() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._justificatifs_orphelins() TO service_role;

-- ────────────────────────────────────────────────────────────────────────
-- 4. Suppressions automatiques
-- ────────────────────────────────────────────────────────────────────────
-- Vivier : fiche supprimée après N années sans saison travaillée (N réglable)
CREATE OR REPLACE FUNCTION public._purger_vivier()
RETURNS int AS $$
DECLARE n int; ans int;
BEGIN
  SELECT conservation_vivier_ans INTO ans FROM public.reglages WHERE id = 1;
  DELETE FROM public.vivier v
  WHERE COALESCE((SELECT max(s) FROM unnest(v.saisons) s), extract(year FROM v.accord_at)::int)
        < extract(year FROM now())::int - COALESCE(ans, 3);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public._purger_vivier() FROM PUBLIC, anon, authenticated;

-- Pièces de recrutement : dates de validation des dossiers (rappel une semaine avant la suppression)
ALTER TABLE public.recrues ADD COLUMN IF NOT EXISTS pieces_rappel_at timestamptz;
ALTER TABLE public.recrues ADD COLUMN IF NOT EXISTS pieces_supprimees_at timestamptz;

-- Secret partagé entre les tâches programmées et la fonction « taches » (lisible par personne d'autre)
CREATE TABLE IF NOT EXISTS public.taches_secret (
  id      int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  secret  uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO public.taches_secret (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.taches_secret ENABLE ROW LEVEL SECURITY;   -- aucune règle : seul le serveur y accède

COMMIT;

-- ────────────────────────────────────────────────────────────────────────
-- 5. Tâches programmées (heure UTC ; 3 h UTC = 4 h ou 5 h à Antibes)
-- ────────────────────────────────────────────────────────────────────────
SELECT cron.schedule('handiplage-sauvegarde', '0 3 * * 1', $$SELECT public._sauvegarder_planning('auto', '')$$);
SELECT cron.schedule('handiplage-vivier', '30 3 * * *', $$SELECT public._purger_vivier()$$);
SELECT cron.schedule('handiplage-taches', '0 4 * * *', $$
  SELECT net.http_post(
    url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/taches',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
      'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
    body := '{}'::jsonb)
$$);

-- Première sauvegarde tout de suite
SELECT public._sauvegarder_planning('auto', '') AS premiere_sauvegarde;

-- Vérification : les 3 tâches programmées
SELECT jobname, schedule FROM cron.job WHERE jobname LIKE 'handiplage-%' ORDER BY jobname;
