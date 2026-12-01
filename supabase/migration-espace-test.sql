-- ════════════════════════════════════════════════════════════════════════
-- Migration : espace de test du Planning
--   Le planning de test est une ligne à part (id « handiplage-test ») dans planning_state et
--   planning_publie : rien à créer pour lui. Les tables d'échanges (demandes, changements signalés,
--   absences imprévues, renforts) reçoivent une colonne « espace » (reel / test) pour que les essais
--   n'apparaissent jamais dans le vrai Planning.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run (après migration-planning-lot4.sql).
-- Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['planning_demandes', 'planning_notifs', 'planning_signalements', 'planning_renforts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS espace text NOT NULL DEFAULT %L', t, 'reel');
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_espace_check') THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (espace IN (%L, %L))', t, t || '_espace_check', 'reel', 'test');
    END IF;
  END LOOP;
END $$;

-- Changements signalés : chaque élément porte son espace (« reel » par défaut)
CREATE OR REPLACE FUNCTION public.noter_changements(p_changes jsonb, p_par text)
RETURNS integer AS $$
DECLARE
  c jsonb; ex public.planning_notifs; n integer := 0; proche boolean; esp text;
  auj date := (now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
  IF NOT public.auth_est_responsable() THEN
    RAISE EXCEPTION 'Réservé aux responsables' USING ERRCODE = '42501';
  END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(COALESCE(p_changes, '[]'::jsonb)) LOOP
    CONTINUE WHEN c->>'uid' IS NULL OR c->>'dk' IS NULL;
    esp := CASE WHEN c->>'espace' = 'test' THEN 'test' ELSE 'reel' END;
    proche := (c->>'dk')::date BETWEEN auj AND auj + 7;
    SELECT * INTO ex FROM public.planning_notifs
      WHERE uid = (c->>'uid')::uuid AND dk = (c->>'dk')::date AND espace = esp AND vu_at IS NULL AND email <> 'envoye'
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
      INSERT INTO public.planning_notifs (uid, nom, mk, dk, jour, avant, apres, par, email, espace)
      VALUES ((c->>'uid')::uuid, COALESCE(c->>'nom', ''), c->>'mk', (c->>'dk')::date, COALESCE(c->>'jour', ''),
              COALESCE(c->>'avant', ''), COALESCE(c->>'apres', ''), COALESCE(p_par, ''),
              CASE WHEN proche THEN 'a_envoyer' ELSE 'sans' END, esp);
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.noter_changements(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.noter_changements(jsonb, text) TO authenticated;

COMMIT;

-- Vérification : 4 lignes « espace »
SELECT table_name, column_name FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'espace'
  AND table_name IN ('planning_demandes', 'planning_notifs', 'planning_signalements', 'planning_renforts') ORDER BY 1;
