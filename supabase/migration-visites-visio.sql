-- ════════════════════════════════════════════════════════════════════
-- Visites médicales en visio par défaut (après migration-recrutement-rdv.sql)
-- La visite se fait le plus souvent en visio : la médecine du travail envoie le lien.
-- Une recrue qui ne peut pas faire la visio appelle le service ; un ou une responsable
-- coche alors « sur place » sur son rendez-vous : la visite a lieu à l'adresse du créneau.
-- À exécuter dans Supabase › SQL Editor › New query › coller › Run.
-- ════════════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE public.recrutement_visites ADD COLUMN IF NOT EXISTS sur_place boolean NOT NULL DEFAULT false;

-- Le créneau change de personne (ou redevient libre) : retour à la visio
CREATE OR REPLACE FUNCTION public.visite_mode_defaut()
RETURNS trigger AS $$
BEGIN
  IF NEW.recrue_id IS DISTINCT FROM OLD.recrue_id THEN NEW.sur_place := false; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_visite_mode_defaut ON public.recrutement_visites;
CREATE TRIGGER trg_visite_mode_defaut
  BEFORE UPDATE OF recrue_id ON public.recrutement_visites
  FOR EACH ROW EXECUTE FUNCTION public.visite_mode_defaut();

COMMIT;

-- ── Vérification (doit renvoyer 1 ligne : sur_place) ──
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'recrutement_visites' AND column_name = 'sur_place';
