-- ════════════════════════════════════════════════════════════════════════
-- Migration : Planning, lot 5 « Confort » (feuille de route 2027)
--   Calendrier du téléphone : chaque handiplagiste a un lien personnel secret (jeton), renouvelable,
--   lu par la fonction « calendrier » (agenda au format .ics, mois publiés seulement).
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.planning_calendriers (
  uid         uuid PRIMARY KEY,                               -- compte de la personne
  jeton       uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), -- partie secrète du lien
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.planning_calendriers ENABLE ROW LEVEL SECURITY;  -- aucune règle : seulement par la fonction ci-dessous

-- Lien de calendrier de la personne connectée (créé au premier appel) ; p_renouveler = nouveau lien,
-- l'ancien cesse aussitôt de fonctionner (lien partagé par erreur, téléphone perdu…)
CREATE OR REPLACE FUNCTION public.mon_calendrier(p_renouveler boolean DEFAULT false)
RETURNS uuid AS $$
DECLARE j uuid;
BEGIN
  IF auth.uid() IS NULL OR public.auth_user_role() <> 'agent' THEN
    RAISE EXCEPTION 'Réservé aux handiplagistes' USING ERRCODE = '42501';
  END IF;
  IF p_renouveler THEN DELETE FROM public.planning_calendriers WHERE uid = auth.uid(); END IF;
  INSERT INTO public.planning_calendriers (uid) VALUES (auth.uid()) ON CONFLICT (uid) DO NOTHING;
  SELECT jeton INTO j FROM public.planning_calendriers WHERE uid = auth.uid();
  RETURN j;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.mon_calendrier(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mon_calendrier(boolean) TO authenticated;

COMMIT;

SELECT 'planning_calendriers' AS table_creee WHERE EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'planning_calendriers');
