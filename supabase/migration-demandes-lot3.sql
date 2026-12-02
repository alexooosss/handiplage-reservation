-- ════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles demandes du CCAS, lot 3 « comptes » (docs/demandes-decembre-2026.md)
--   Le compte commun de l'équipe (staff sans « responsable ») n'a accès qu'aux Réservations :
--   plus de lecture du planning ni des dossiers de recrutement. Responsables et handiplagistes : inchangé.
--   Un compte retiré (role « retire ») n'a plus accès à rien (il est aussi bloqué à la connexion).
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- Planning publié : responsables et handiplagistes seulement
DROP POLICY IF EXISTS "planning_publie_lecture" ON public.planning_publie;
CREATE POLICY "planning_publie_lecture" ON public.planning_publie
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable() OR public.auth_user_role() = 'agent');

-- Demandes des handiplagistes (échanges, congés) : responsables, et chacun les siennes
DROP POLICY IF EXISTS "demandes_lecture" ON public.planning_demandes;
CREATE POLICY "demandes_lecture" ON public.planning_demandes
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable()
         OR (public.auth_user_role() = 'agent'
             AND (de_uid = auth.uid() OR (de_uid IS NULL AND de_pkey = public.auth_pkey()))));

-- Dossiers de recrutement : responsables, et la recrue pour le sien
DROP POLICY IF EXISTS "recrues_lecture" ON public.recrues;
CREATE POLICY "recrues_lecture" ON public.recrues
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable() OR (public.auth_user_role() = 'recrue' AND id = public.auth_recrue_id()));

COMMIT;

-- ── Vérification : les comptes de l'équipe (rôle, responsable) ──
SELECT email, raw_app_meta_data ->> 'role' AS role, COALESCE((raw_app_meta_data ->> 'responsable')::boolean, false) AS responsable
FROM auth.users WHERE raw_app_meta_data ->> 'role' IN ('staff', 'retire') ORDER BY 3 DESC, 1;
