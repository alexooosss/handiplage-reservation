-- Planning : une absence se signale par téléphone, plus par un bouton.
-- 1. Numéro à appeler (réglé par un responsable dans Planning › Réglages).
-- 2. Lecture de ce numéro par les handiplagistes et l'équipe (la table reglages reste réservée à l'équipe).
-- 3. Les handiplagistes ne peuvent plus créer de signalement d'absence en ligne
--    (les anciens restent visibles et traitables par les responsables).
-- À exécuter une fois dans Supabase › SQL Editor. Ré-exécutable sans risque.

ALTER TABLE public.reglages ADD COLUMN IF NOT EXISTS astreinte_tel text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.numero_astreinte()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN public.auth_user_role() IN ('agent', 'staff')
              THEN (SELECT coalesce(astreinte_tel, '') FROM public.reglages WHERE id = 1)
              ELSE NULL END;
$$;

REVOKE ALL ON FUNCTION public.numero_astreinte() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.numero_astreinte() TO authenticated;

DROP POLICY IF EXISTS "signalements_creation" ON public.planning_signalements;
