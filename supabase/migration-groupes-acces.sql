-- ════════════════════════════════════════════════════════════════════════
-- Correctif : table « groupes », anciennes règles d'accès créées à la main dans Supabase
--   La table a été créée depuis le tableau de bord avec une règle de lecture trop large (tout compte connecté).
--   Les règles s'additionnent : un compte « groupe » voyait toutes les fiches des structures (et l'espace groupe
--   affichait « Cannot coerce the result to a single JSON object »).
--   On ne garde que les deux règles de l'espace groupe : l'équipe (staff) a tout, un groupe lit sa propre fiche.
--   Les usagers n'ont jamais eu besoin de cette table.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → coller → Run (après migration-espace-groupe.sql).
-- ════════════════════════════════════════════════════════════════════════

-- Avant : les règles actuelles (pour mémoire, affichées sous l'éditeur si vous lancez cette ligne seule)
-- SELECT policyname, cmd, roles, qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'groupes';

BEGIN;

DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'groupes'
              AND policyname NOT IN ('groupes_staff_all', 'groupes_lecture_groupe') LOOP
    EXECUTE format('DROP POLICY %I ON public.groupes', p.policyname);
    RAISE NOTICE 'Règle supprimée : %', p.policyname;
  END LOOP;
END $$;

ALTER TABLE public.groupes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "groupes_staff_all" ON public.groupes;
CREATE POLICY "groupes_staff_all" ON public.groupes FOR ALL TO authenticated
  USING (public.auth_user_role() = 'staff') WITH CHECK (public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "groupes_lecture_groupe" ON public.groupes;
CREATE POLICY "groupes_lecture_groupe" ON public.groupes FOR SELECT TO authenticated
  USING (id = public.auth_groupe_id());

-- Personne d'autre (visiteurs non connectés) n'y a accès
REVOKE ALL ON public.groupes FROM anon;

COMMIT;

-- Contrôle : il ne doit rester que groupes_lecture_groupe et groupes_staff_all
SELECT policyname, cmd FROM pg_policies WHERE schemaname = 'public' AND tablename = 'groupes' ORDER BY policyname;
