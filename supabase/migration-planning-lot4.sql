-- ════════════════════════════════════════════════════════════════════════
-- Migration : Planning, lot 4 « Pendant la saison » (feuille de route 2027)
--   1. Changements signalés aux handiplagistes (mois publié) : espace + e-mail regroupé
--      10 minutes après la dernière modification, si le changement touche les 7 prochains jours
--   2. Absences imprévues signalées par les handiplagistes (« Je ne pourrai pas venir »)
--   3. Appels à renfort : remplaçants prévenus, réponses Disponible / Pas disponible
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run.
-- Peut être relancé sans risque. Prérequis : migration-planning-lot1.sql, migration-lot3.sql
-- (secret des tâches, pg_cron, pg_net), fonction « courriel » déployée.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ────────────────────────────────────────────────────────────────────────
-- 1. Changements signalés aux handiplagistes
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_notifs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uid         uuid NOT NULL,                 -- compte de la personne concernée
  nom         text NOT NULL DEFAULT '',
  mk          text NOT NULL CHECK (mk ~ '^\d{4}-\d{2}$'),
  dk          date NOT NULL,                 -- jour modifié
  jour        text NOT NULL DEFAULT '',      -- « Lundi 22 juin »
  avant       text NOT NULL DEFAULT '',      -- horaire d'origine (avant le premier changement non vu)
  apres       text NOT NULL DEFAULT '',
  par         text NOT NULL DEFAULT '',      -- responsable
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  vu_at       timestamptz,
  email       text NOT NULL DEFAULT 'sans' CHECK (email IN ('a_envoyer', 'envoye', 'sans', 'echec')),
  email_at    timestamptz
);
CREATE INDEX IF NOT EXISTS idx_planning_notifs_uid ON public.planning_notifs(uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_planning_notifs_email ON public.planning_notifs(updated_at) WHERE email = 'a_envoyer';
ALTER TABLE public.planning_notifs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifs_lecture" ON public.planning_notifs;
CREATE POLICY "notifs_lecture" ON public.planning_notifs
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable() OR uid = auth.uid());
-- Aucune écriture directe : uniquement par les fonctions ci-dessous

-- Enregistre les changements d'un enregistrement du planning. Plusieurs changements du même jour
-- (pas encore vus ni envoyés) n'en font qu'un ; revenir à l'horaire d'origine efface le signalement.
-- p_changes : [{ uid, nom, mk, dk, jour, avant, apres }]
CREATE OR REPLACE FUNCTION public.noter_changements(p_changes jsonb, p_par text)
RETURNS integer AS $$
DECLARE
  c jsonb; ex public.planning_notifs; n integer := 0; proche boolean;
  auj date := (now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
  IF NOT public.auth_est_responsable() THEN
    RAISE EXCEPTION 'Réservé aux responsables' USING ERRCODE = '42501';
  END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(COALESCE(p_changes, '[]'::jsonb)) LOOP
    CONTINUE WHEN c->>'uid' IS NULL OR c->>'dk' IS NULL;
    proche := (c->>'dk')::date BETWEEN auj AND auj + 7;
    SELECT * INTO ex FROM public.planning_notifs
      WHERE uid = (c->>'uid')::uuid AND dk = (c->>'dk')::date AND vu_at IS NULL AND email <> 'envoye'
      ORDER BY created_at DESC LIMIT 1;
    IF FOUND THEN
      IF ex.avant = COALESCE(c->>'apres', '') THEN
        DELETE FROM public.planning_notifs WHERE id = ex.id;
      ELSE
        UPDATE public.planning_notifs
          SET apres = COALESCE(c->>'apres', ''), par = COALESCE(p_par, ''), updated_at = now(),
              email = CASE WHEN proche THEN 'a_envoyer' ELSE 'sans' END
          WHERE id = ex.id;
      END IF;
    ELSIF COALESCE(c->>'avant', '') <> COALESCE(c->>'apres', '') THEN
      INSERT INTO public.planning_notifs (uid, nom, mk, dk, jour, avant, apres, par, email)
      VALUES ((c->>'uid')::uuid, COALESCE(c->>'nom', ''), c->>'mk', (c->>'dk')::date, COALESCE(c->>'jour', ''),
              COALESCE(c->>'avant', ''), COALESCE(c->>'apres', ''), COALESCE(p_par, ''),
              CASE WHEN proche THEN 'a_envoyer' ELSE 'sans' END);
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.noter_changements(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.noter_changements(jsonb, text) TO authenticated;

-- La personne indique qu'elle a vu ses changements
CREATE OR REPLACE FUNCTION public.marquer_vus(p_ids uuid[])
RETURNS integer AS $$
DECLARE n integer;
BEGIN
  UPDATE public.planning_notifs SET vu_at = now()
    WHERE id = ANY(p_ids) AND uid = auth.uid() AND vu_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.marquer_vus(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marquer_vus(uuid[]) TO authenticated;

-- ────────────────────────────────────────────────────────────────────────
-- 2. Absences imprévues signalées par les handiplagistes
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_signalements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  de_uid      uuid NOT NULL DEFAULT auth.uid(),
  de_nom      text NOT NULL DEFAULT '',
  du          date NOT NULL,
  au          date NOT NULL,
  type        text NOT NULL DEFAULT 'MAL' CHECK (type ~ '^[A-Z]{2,4}$'),
  mot         text NOT NULL DEFAULT '' CHECK (length(mot) <= 500),
  statut      text NOT NULL DEFAULT 'nouveau' CHECK (statut IN ('nouveau', 'confirme', 'refuse')),
  reponse     text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  traite_at   timestamptz,
  traite_par  text NOT NULL DEFAULT '',
  CHECK (au >= du AND au <= du + 31)
);
CREATE INDEX IF NOT EXISTS idx_planning_signalements_de ON public.planning_signalements(de_uid);
ALTER TABLE public.planning_signalements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "signalements_lecture" ON public.planning_signalements;
CREATE POLICY "signalements_lecture" ON public.planning_signalements
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable() OR de_uid = auth.uid());

DROP POLICY IF EXISTS "signalements_creation" ON public.planning_signalements;
CREATE POLICY "signalements_creation" ON public.planning_signalements
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_user_role() = 'agent' AND de_uid = auth.uid() AND statut = 'nouveau' AND reponse = ''
              AND du >= (now() AT TIME ZONE 'Europe/Paris')::date - 1);

DROP POLICY IF EXISTS "signalements_retrait" ON public.planning_signalements;
CREATE POLICY "signalements_retrait" ON public.planning_signalements
  FOR DELETE TO authenticated
  USING (public.auth_est_responsable() OR (de_uid = auth.uid() AND statut = 'nouveau'));

DROP POLICY IF EXISTS "signalements_traitement" ON public.planning_signalements;
CREATE POLICY "signalements_traitement" ON public.planning_signalements
  FOR UPDATE TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- E-mail immédiat aux responsables (fonction « courriel », protégée par le secret des tâches)
CREATE OR REPLACE FUNCTION public._prevenir_signalement()
RETURNS trigger AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
      'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
    body := jsonb_build_object('action', 'signalement', 'id', NEW.id));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;  -- l'e-mail ne doit jamais empêcher le signalement
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;
DROP TRIGGER IF EXISTS trg_prevenir_signalement ON public.planning_signalements;
CREATE TRIGGER trg_prevenir_signalement AFTER INSERT ON public.planning_signalements
  FOR EACH ROW EXECUTE FUNCTION public._prevenir_signalement();

-- ────────────────────────────────────────────────────────────────────────
-- 3. Appels à renfort
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_renforts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mk          text NOT NULL CHECK (mk ~ '^\d{4}-\d{2}$'),
  dk          date NOT NULL,
  demi        text NOT NULL CHECK (demi IN ('M', 'AM')),
  motif       text NOT NULL DEFAULT '',
  cree_par    text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  statut      text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert', 'pourvu', 'annule')),
  choisi_uid  uuid,
  clos_at     timestamptz
);
CREATE TABLE IF NOT EXISTS public.planning_renfort_reponses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  renfort_id  uuid NOT NULL REFERENCES public.planning_renforts(id) ON DELETE CASCADE,
  uid         uuid NOT NULL,
  nom         text NOT NULL DEFAULT '',
  rang        integer NOT NULL DEFAULT 0,
  statut      text NOT NULL DEFAULT 'prevenu' CHECK (statut IN ('prevenu', 'dispo', 'pas_dispo', 'retenu', 'pas_retenu')),
  prevenu_at  timestamptz NOT NULL DEFAULT now(),
  email_at    timestamptz,
  repondu_at  timestamptz,
  UNIQUE (renfort_id, uid)
);
CREATE INDEX IF NOT EXISTS idx_renfort_reponses_uid ON public.planning_renfort_reponses(uid);
ALTER TABLE public.planning_renforts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planning_renfort_reponses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "renfort_reponses_lecture" ON public.planning_renfort_reponses;
CREATE POLICY "renfort_reponses_lecture" ON public.planning_renfort_reponses
  FOR SELECT TO authenticated USING (public.auth_est_responsable() OR uid = auth.uid());
DROP POLICY IF EXISTS "renfort_reponses_gestion" ON public.planning_renfort_reponses;
CREATE POLICY "renfort_reponses_gestion" ON public.planning_renfort_reponses
  FOR ALL TO authenticated USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

DROP POLICY IF EXISTS "renforts_lecture" ON public.planning_renforts;
CREATE POLICY "renforts_lecture" ON public.planning_renforts
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable()
         OR EXISTS (SELECT 1 FROM public.planning_renfort_reponses r WHERE r.renfort_id = planning_renforts.id AND r.uid = auth.uid()));
DROP POLICY IF EXISTS "renforts_gestion" ON public.planning_renforts;
CREATE POLICY "renforts_gestion" ON public.planning_renforts
  FOR ALL TO authenticated USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- Réponse d'un remplaçant (seulement tant que l'appel est ouvert et qu'il n'a pas été choisi)
CREATE OR REPLACE FUNCTION public.repondre_renfort(p_id uuid, p_dispo boolean)
RETURNS text AS $$
DECLARE r public.planning_renfort_reponses; s text;
BEGIN
  SELECT * INTO r FROM public.planning_renfort_reponses WHERE id = p_id AND uid = auth.uid();
  IF NOT FOUND THEN RETURN 'introuvable'; END IF;
  SELECT statut INTO s FROM public.planning_renforts WHERE id = r.renfort_id;
  IF s <> 'ouvert' THEN RETURN 'clos'; END IF;
  IF r.statut NOT IN ('prevenu', 'dispo', 'pas_dispo') THEN RETURN 'clos'; END IF;
  UPDATE public.planning_renfort_reponses
    SET statut = CASE WHEN p_dispo THEN 'dispo' ELSE 'pas_dispo' END, repondu_at = now()
    WHERE id = p_id;
  RETURN 'ok';
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.repondre_renfort(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.repondre_renfort(uuid, boolean) TO authenticated;

-- Mises à jour en direct (espace des handiplagistes et Planning des responsables)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['planning_notifs', 'planning_signalements', 'planning_renforts', 'planning_renfort_reponses'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

COMMIT;

-- ────────────────────────────────────────────────────────────────────────
-- 4. E-mails des changements : toutes les 5 minutes, seulement s'il y a des changements
--    dont la dernière modification date de plus de 10 minutes
-- ────────────────────────────────────────────────────────────────────────
SELECT cron.unschedule('handiplage-changements') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'handiplage-changements');
SELECT cron.schedule('handiplage-changements', '*/5 * * * *', $$
  SELECT net.http_post(
    url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
      'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
    body := '{"action":"changements"}'::jsonb)
  WHERE EXISTS (SELECT 1 FROM public.planning_notifs WHERE email = 'a_envoyer' AND updated_at < now() - interval '10 minutes')
$$);

-- Vérification : 4 tables et la tâche des changements
SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  AND tablename IN ('planning_notifs', 'planning_signalements', 'planning_renforts', 'planning_renfort_reponses') ORDER BY 1;
SELECT jobname, schedule FROM cron.job WHERE jobname LIKE 'handiplage-%' ORDER BY jobname;
