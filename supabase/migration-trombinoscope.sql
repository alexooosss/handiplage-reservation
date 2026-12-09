-- Trombinoscope des handiplagistes
--   · une photo par compte (recrue, handiplagiste ou responsable), déposée avec l'accord de la personne ;
--   · visible par les handiplagistes et l'équipe (pas par les usagers ni les recrues) ;
--   · la personne l'ajoute, la change ou la retire ; un responsable peut en déposer une ou la retirer (avec un motif envoyé par e-mail) ;
--   · conservée tant que la fiche du vivier existe (sinon jusqu'à la fin de la saison où elle a été déposée),
--     supprimée chaque nuit par la fonction « taches ».
-- À exécuter une fois dans Supabase › SQL Editor. Ré-exécutable sans risque.

-- ────────────────────────────────────────────────────────────────────────
-- 1. Table
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.trombinoscope (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  chemin     text NOT NULL,                    -- trombinoscope/<user_id>/<nom>.jpg
  accord_at  timestamptz NOT NULL DEFAULT now(),-- accord « visible par l'équipe »
  maj_at     timestamptz NOT NULL DEFAULT now(),
  maj_par    uuid,
  CONSTRAINT trombi_chemin CHECK (chemin LIKE user_id::text || '/%')
);
ALTER TABLE public.trombinoscope ENABLE ROW LEVEL SECURITY;

-- Lecture : sa propre photo, ou toutes pour les handiplagistes et l'équipe
DROP POLICY IF EXISTS "trombi_lecture" ON public.trombinoscope;
CREATE POLICY "trombi_lecture" ON public.trombinoscope
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.auth_user_role() IN ('agent', 'staff'));

-- Dépôt / remplacement : la personne elle-même, ou un responsable
DROP POLICY IF EXISTS "trombi_depot" ON public.trombinoscope;
CREATE POLICY "trombi_depot" ON public.trombinoscope
  FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid() OR public.auth_est_responsable()) AND maj_par = auth.uid());
DROP POLICY IF EXISTS "trombi_remplacement" ON public.trombinoscope;
CREATE POLICY "trombi_remplacement" ON public.trombinoscope
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.auth_est_responsable())
  WITH CHECK ((user_id = auth.uid() OR public.auth_est_responsable()) AND maj_par = auth.uid());

-- Retrait par la personne elle-même (les responsables passent par trombi_retirer, qui prévient la personne)
DROP POLICY IF EXISTS "trombi_retrait" ON public.trombinoscope;
CREATE POLICY "trombi_retrait" ON public.trombinoscope
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────────────────
-- 2. Fichiers : dossier privé « trombinoscope », un sous-dossier par compte
-- ────────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('trombinoscope', 'trombinoscope', false, 1048576, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 1048576, allowed_mime_types = ARRAY['image/jpeg'];

DROP POLICY IF EXISTS "trombi_fichiers_lecture" ON storage.objects;
CREATE POLICY "trombi_fichiers_lecture" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'trombinoscope'
         AND ((storage.foldername(name))[1] = auth.uid()::text OR public.auth_user_role() IN ('agent', 'staff')));

DROP POLICY IF EXISTS "trombi_fichiers_depot" ON storage.objects;
CREATE POLICY "trombi_fichiers_depot" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'trombinoscope'
              AND ((storage.foldername(name))[1] = auth.uid()::text OR public.auth_est_responsable()));

DROP POLICY IF EXISTS "trombi_fichiers_suppression" ON storage.objects;
CREATE POLICY "trombi_fichiers_suppression" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'trombinoscope'
         AND ((storage.foldername(name))[1] = auth.uid()::text OR public.auth_est_responsable()));

-- ────────────────────────────────────────────────────────────────────────
-- 3. Retrait par un responsable, avec un motif envoyé à la personne
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.trombi_retraits (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL,
  motif      text NOT NULL DEFAULT '',
  par        uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.trombi_retraits ENABLE ROW LEVEL SECURITY;   -- aucune lecture directe

CREATE OR REPLACE FUNCTION public.trombi_retirer(p_user uuid, p_motif text DEFAULT '')
RETURNS void AS $$
DECLARE rid uuid;
BEGIN
  IF p_user = auth.uid() THEN
    DELETE FROM public.trombinoscope WHERE user_id = p_user;
    RETURN;
  END IF;
  IF NOT public.auth_est_responsable() THEN
    RAISE EXCEPTION 'Seul un responsable peut retirer la photo d''une autre personne.';
  END IF;
  DELETE FROM public.trombinoscope WHERE user_id = p_user;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.trombi_retraits (user_id, motif, par)
  VALUES (p_user, left(coalesce(trim(p_motif), ''), 500), auth.uid()) RETURNING id INTO rid;
  BEGIN
    PERFORM net.http_post(
      url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
        'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
      body := jsonb_build_object('action', 'trombi_photo_retiree', 'id', rid));
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.trombi_retirer(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trombi_retirer(uuid, text) TO authenticated;

-- ────────────────────────────────────────────────────────────────────────
-- 4. Suppressions automatiques (appelées chaque nuit par « taches »)
-- ────────────────────────────────────────────────────────────────────────
-- Photo gardée si la personne a une fiche dans le vivier (même adresse e-mail) ;
-- sinon jusqu'à la fin de sa dernière saison (dossier de recrutement) ou de l'année du dépôt.
CREATE OR REPLACE FUNCTION public._trombi_purger()
RETURNS int AS $$
DECLARE n int;
BEGIN
  DELETE FROM public.trombinoscope t
  USING auth.users u
  WHERE u.id = t.user_id
    AND NOT EXISTS (SELECT 1 FROM public.vivier v WHERE lower(v.email) = lower(u.email))
    AND GREATEST(extract(year FROM t.maj_at)::int,
                 COALESCE((SELECT max(r.saison) FROM public.recrues r WHERE r.user_id = t.user_id), 0))
        < extract(year FROM now())::int;
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM public.trombi_retraits WHERE created_at < now() - interval '30 days';
  RETURN n;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public._trombi_purger() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._trombi_purger() TO service_role;

-- Fichiers qui ne correspondent plus à aucune photo (remplacée, retirée, compte supprimé)
CREATE OR REPLACE FUNCTION public._trombi_fichiers_orphelins()
RETURNS SETOF text AS $$
  SELECT o.name FROM storage.objects o
  WHERE o.bucket_id = 'trombinoscope'
    AND o.created_at < now() - interval '1 hour'
    AND NOT EXISTS (SELECT 1 FROM public.trombinoscope t WHERE t.chemin = o.name)
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, storage, pg_temp;
REVOKE ALL ON FUNCTION public._trombi_fichiers_orphelins() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._trombi_fichiers_orphelins() TO service_role;
