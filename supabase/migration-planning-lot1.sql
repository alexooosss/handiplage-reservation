-- ════════════════════════════════════════════════════════════════════════
-- Migration : Planning, lot 1 « Fondations » (feuille de route 2027)
--   • version publiée du planning (planning_publie) : la seule que lisent les
--     handiplagistes et l'administratif plage ; brouillons, journal interne et
--     motifs n'y figurent pas
--   • planning complet (planning_state) réservé aux responsables
--   • demandes reliées au compte (identifiant fixe) et plus au nom
--   • « responsable sur la plage » lu dans la version publiée
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run.
-- Peut être relancé sans risque. Prérequis : migration-fusion-planning.sql.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ────────────────────────────────────────────────────────────────────────
-- 1. Version publiée du planning
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_publie (
  id          text PRIMARY KEY,
  data        jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.planning_publie ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "planning_publie_lecture" ON public.planning_publie;
CREATE POLICY "planning_publie_lecture" ON public.planning_publie
  FOR SELECT TO authenticated
  USING (public.auth_user_role() IN ('staff', 'agent'));
-- Aucune écriture directe : uniquement via save_planning (ci-dessous)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'planning_publie') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.planning_publie;
  END IF;
END $$;

-- ────────────────────────────────────────────────────────────────────────
-- 2. Planning complet : lecture réservée aux responsables
-- ────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "planning_lecture_equipe" ON public.planning_state;
DROP POLICY IF EXISTS "planning_lecture_responsables" ON public.planning_state;
CREATE POLICY "planning_lecture_responsables" ON public.planning_state
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable());

-- Enregistrement : planning complet + version publiée, dans la même opération.
-- Renvoie la nouvelle version, ou NULL si quelqu'un a enregistré entre-temps (le site fusionne alors
-- les deux versions et réessaie).
DROP FUNCTION IF EXISTS public.save_planning(text, timestamptz, jsonb);
CREATE OR REPLACE FUNCTION public.save_planning(p_id text, p_expected timestamptz, p_data jsonb, p_public jsonb DEFAULT NULL)
RETURNS timestamptz AS $$
DECLARE v timestamptz;
BEGIN
  IF NOT public.auth_est_responsable() THEN
    RAISE EXCEPTION 'Seul un responsable peut modifier le planning';
  END IF;
  p_data := p_data - 'accounts';   -- jamais de comptes ni de mots de passe dans le planning
  IF p_expected IS NULL THEN
    INSERT INTO public.planning_state (id, data, updated_at) VALUES (p_id, p_data, now())
    ON CONFLICT (id) DO NOTHING
    RETURNING updated_at INTO v;
  ELSE
    UPDATE public.planning_state SET data = p_data, updated_at = now()
    WHERE id = p_id AND updated_at = p_expected
    RETURNING updated_at INTO v;
  END IF;
  IF v IS NOT NULL AND p_public IS NOT NULL THEN
    INSERT INTO public.planning_publie (id, data, updated_at) VALUES (p_id, p_public, v)
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at;
  END IF;
  RETURN v;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.save_planning(text, timestamptz, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_planning(text, timestamptz, jsonb, jsonb) TO authenticated;

-- ────────────────────────────────────────────────────────────────────────
-- 3. Demandes reliées au compte (identifiant fixe)
--    Corriger l'orthographe d'un nom dans l'équipe ne coupe plus le lien.
-- ────────────────────────────────────────────────────────────────────────
ALTER TABLE public.planning_demandes ADD COLUMN IF NOT EXISTS de_uid uuid DEFAULT auth.uid();
ALTER TABLE public.planning_demandes ADD COLUMN IF NOT EXISTS cible_uid uuid;
CREATE INDEX IF NOT EXISTS idx_planning_demandes_de_uid ON public.planning_demandes(de_uid);

DROP POLICY IF EXISTS "demandes_lecture" ON public.planning_demandes;
CREATE POLICY "demandes_lecture" ON public.planning_demandes
  FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff'
         OR (public.auth_user_role() = 'agent'
             AND (de_uid = auth.uid() OR (de_uid IS NULL AND de_pkey = public.auth_pkey()))));

DROP POLICY IF EXISTS "demandes_creation_agent" ON public.planning_demandes;
CREATE POLICY "demandes_creation_agent" ON public.planning_demandes
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_user_role() = 'agent' AND de_uid = auth.uid()
              AND statut = 'pending' AND reponse = '');

-- ────────────────────────────────────────────────────────────────────────
-- 4. Responsable sur la plage (espace usager) : d'après la version publiée
-- ────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.responsable_sur_la_plage()
RETURNS TABLE (prenom text, nom text) AS $$
DECLARE
  maintenant  timestamp := now() AT TIME ZONE 'Europe/Paris';
  jour        date      := maintenant::date;
  heure       time      := maintenant::time;
  mois        text      := to_char(maintenant, 'YYYY-MM');
  cle_jour    text      := to_char(maintenant, 'YYYY-MM-DD');
  m_data      jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.creneaux c WHERE heure >= c.heure_debut AND heure < c.heure_fin) THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.app_config a
             WHERE a.id = 1 AND (jour < a.saison_debut OR jour > a.saison_fin)) THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.fermetures f
             WHERE f.date = jour AND heure >= f.heure_fermeture
               AND heure < COALESCE(f.heure_reouverture, time '23:59:59')) THEN
    RETURN;
  END IF;

  SELECT ps.data -> 'months' -> mois INTO m_data FROM public.planning_publie ps WHERE ps.id = 'handiplage-antibes';
  IF m_data IS NULL THEN RETURN; END IF;

  -- Horaires (src/data.js du Planning) : M 7h20–13h10, AM 13h10–19h00, CP 7h20–13h10 puis 14h55–19h00
  RETURN QUERY
  SELECT p ->> 'first', p ->> 'last'
  FROM jsonb_array_elements(COALESCE(m_data -> 'team', '[]'::jsonb)) AS p
  WHERE p ->> 'role' = 'chef'
    AND CASE m_data -> 'plan' -> (p ->> 'id') -> cle_jour ->> 'type'
          WHEN 'M'  THEN heure >= time '07:20' AND heure < time '13:10'
          WHEN 'AM' THEN heure >= time '13:10' AND heure < time '19:00'
          WHEN 'CP' THEN (heure >= time '07:20' AND heure < time '13:10')
                      OR (heure >= time '14:55' AND heure < time '19:00')
          ELSE false
        END
  ORDER BY p ->> 'last', p ->> 'first';
END $$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.responsable_sur_la_plage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.responsable_sur_la_plage() TO authenticated;

COMMIT;

-- Vérification : doit lister planning_publie_lecture, planning_lecture_responsables, demandes_*
SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('planning_state', 'planning_publie', 'planning_demandes')
ORDER BY tablename, policyname;
