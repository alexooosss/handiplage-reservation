-- ════════════════════════════════════════════════════════════════════════
-- Migration : événements à plusieurs créneaux (suite du lot 2, docs/demandes-decembre-2026.md)
--   - Chaque créneau a sa date, ses heures, ses places et sa propre liste d'attente.
--   - Le responsable choisit pour chaque événement : un seul créneau par personne (plusieurs_creneaux = false)
--     ou plusieurs créneaux possibles (true).
--   - Les événements existants deviennent des événements à un créneau (rien n'est perdu).
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run, APRÈS migration-demandes-lot2.sql.
-- Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.evenements ADD COLUMN IF NOT EXISTS plusieurs_creneaux boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.evenement_creneaux (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evenement_id  uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  debut         timestamptz NOT NULL,
  fin           timestamptz,
  places        int CHECK (places IS NULL OR places > 0),   -- vide : sans limite
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (fin IS NULL OR fin >= debut)
);
CREATE INDEX IF NOT EXISTS idx_evt_creneaux ON public.evenement_creneaux (evenement_id, debut);
ALTER TABLE public.evenement_creneaux ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "evt_creneaux_lecture" ON public.evenement_creneaux;
CREATE POLICY "evt_creneaux_lecture" ON public.evenement_creneaux FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.evenements e WHERE e.id = evenement_id AND (e.publie OR public.auth_user_role() = 'staff')));
DROP POLICY IF EXISTS "evt_creneaux_ecriture" ON public.evenement_creneaux;
CREATE POLICY "evt_creneaux_ecriture" ON public.evenement_creneaux FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- Événements existants : un créneau reprenant leur date, leurs heures et leurs places
INSERT INTO public.evenement_creneaux (evenement_id, debut, fin, places)
SELECT e.id, e.debut, e.fin, e.places FROM public.evenements e
WHERE NOT EXISTS (SELECT 1 FROM public.evenement_creneaux c WHERE c.evenement_id = e.id);

-- Inscriptions : rattachées à un créneau
ALTER TABLE public.evenement_inscriptions ADD COLUMN IF NOT EXISTS creneau_id uuid REFERENCES public.evenement_creneaux(id) ON DELETE CASCADE;
UPDATE public.evenement_inscriptions ei SET creneau_id = (SELECT c.id FROM public.evenement_creneaux c WHERE c.evenement_id = ei.evenement_id ORDER BY c.debut LIMIT 1)
WHERE ei.creneau_id IS NULL;
ALTER TABLE public.evenement_inscriptions ALTER COLUMN creneau_id SET NOT NULL;
ALTER TABLE public.evenement_inscriptions DROP CONSTRAINT IF EXISTS evenement_inscriptions_evenement_id_inscription_id_key;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'evenement_inscriptions_creneau_inscription_key') THEN
    ALTER TABLE public.evenement_inscriptions ADD CONSTRAINT evenement_inscriptions_creneau_inscription_key UNIQUE (creneau_id, inscription_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_evt_insc_creneau ON public.evenement_inscriptions (creneau_id, statut, created_at);

-- Anciennes fonctions (par événement) remplacées par des fonctions par créneau
DROP TRIGGER IF EXISTS trg_evt_insc_liberee ON public.evenement_inscriptions;
DROP TRIGGER IF EXISTS trg_evt_places ON public.evenements;
DROP FUNCTION IF EXISTS public.mes_evenements();
DROP FUNCTION IF EXISTS public.inscrire_evenement(uuid, int);
DROP FUNCTION IF EXISTS public.desinscrire_evenement(uuid);
DROP FUNCTION IF EXISTS public._evt_promouvoir(uuid);
DROP FUNCTION IF EXISTS public._evt_places_prises(uuid);

-- Places occupées d'un créneau (inscrits seulement ; une place = une personne)
CREATE OR REPLACE FUNCTION public._evt_places_prises(p_creneau uuid)
RETURNS int AS $$
  SELECT COALESCE(sum(1 + accompagnants), 0)::int FROM public.evenement_inscriptions WHERE creneau_id = p_creneau AND statut = 'inscrit'
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Liste d'attente d'un créneau : les premiers arrivés passent « inscrit » tant que la place le permet ; prévenus par e-mail
CREATE OR REPLACE FUNCTION public._evt_promouvoir(p_creneau uuid)
RETURNS void AS $$
DECLARE c public.evenement_creneaux; e public.evenements; r record; libres int; promus uuid[] := '{}';
BEGIN
  SELECT * INTO c FROM public.evenement_creneaux WHERE id = p_creneau FOR UPDATE;
  IF NOT FOUND OR c.debut < now() THEN RETURN; END IF;
  SELECT * INTO e FROM public.evenements WHERE id = c.evenement_id;
  IF e.annule OR NOT e.publie THEN RETURN; END IF;
  FOR r IN SELECT id, accompagnants FROM public.evenement_inscriptions
           WHERE creneau_id = p_creneau AND statut = 'attente' ORDER BY created_at LOOP
    libres := CASE WHEN c.places IS NULL THEN 1000000 ELSE c.places - public._evt_places_prises(p_creneau) END;
    EXIT WHEN 1 + r.accompagnants > libres;    -- l'ordre d'arrivée est respecté
    UPDATE public.evenement_inscriptions SET statut = 'inscrit', updated_at = now() WHERE id = r.id;
    promus := promus || r.id;
  END LOOP;
  IF array_length(promus, 1) > 0 THEN
    BEGIN
      PERFORM net.http_post(
        url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
          'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
        body := jsonb_build_object('action', 'evenement_place', 'ids', to_jsonb(promus)));
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- Une place se libère (désinscription, personne retirée), un créneau gagne des places, un événement est publié
CREATE OR REPLACE FUNCTION public._evt_place_liberee()
RETURNS trigger AS $$
DECLARE cr uuid;
BEGIN
  IF TG_TABLE_NAME = 'evenement_creneaux' THEN
    IF NEW.places IS DISTINCT FROM OLD.places THEN PERFORM public._evt_promouvoir(NEW.id); END IF;
  ELSIF TG_TABLE_NAME = 'evenements' THEN
    IF NEW.publie AND NOT OLD.publie THEN
      FOR cr IN SELECT id FROM public.evenement_creneaux WHERE evenement_id = NEW.id LOOP PERFORM public._evt_promouvoir(cr); END LOOP;
    END IF;
  ELSIF OLD.statut = 'inscrit' AND NEW.statut <> 'inscrit' THEN
    PERFORM public._evt_promouvoir(NEW.creneau_id);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
CREATE TRIGGER trg_evt_insc_liberee AFTER UPDATE OF statut ON public.evenement_inscriptions
  FOR EACH ROW EXECUTE FUNCTION public._evt_place_liberee();
DROP TRIGGER IF EXISTS trg_evt_creneau_places ON public.evenement_creneaux;
CREATE TRIGGER trg_evt_creneau_places AFTER UPDATE OF places ON public.evenement_creneaux
  FOR EACH ROW EXECUTE FUNCTION public._evt_place_liberee();
CREATE TRIGGER trg_evt_places AFTER UPDATE OF publie ON public.evenements
  FOR EACH ROW EXECUTE FUNCTION public._evt_place_liberee();

-- Usager : événements publiés à venir, avec leurs créneaux (places restantes, sa propre inscription)
CREATE OR REPLACE FUNCTION public.mes_evenements()
RETURNS TABLE (id uuid, titre text, description text, lieu text, debut timestamptz, fin timestamptz,
               accompagnants_max int, date_limite date, annule boolean, plusieurs_creneaux boolean, creneaux jsonb) AS $$
  WITH moi AS (SELECT i.id FROM public.inscriptions i WHERE i.user_id = auth.uid() LIMIT 1)
  SELECT e.id, e.titre, e.description, e.lieu,
         (SELECT min(c.debut) FROM public.evenement_creneaux c WHERE c.evenement_id = e.id),
         (SELECT max(COALESCE(c.fin, c.debut)) FROM public.evenement_creneaux c WHERE c.evenement_id = e.id),
         e.accompagnants_max, e.date_limite, e.annule, e.plusieurs_creneaux,
         COALESCE((SELECT jsonb_agg(jsonb_build_object(
             'id', c.id, 'debut', c.debut, 'fin', c.fin, 'places', c.places,
             'places_restantes', CASE WHEN c.places IS NULL THEN NULL ELSE GREATEST(0, c.places - public._evt_places_prises(c.id)) END,
             'mon_statut', ei.statut, 'mes_accompagnants', ei.accompagnants,
             'mon_rang', CASE WHEN ei.statut = 'attente' THEN (SELECT count(*) FROM public.evenement_inscriptions a
                                 WHERE a.creneau_id = c.id AND a.statut = 'attente' AND a.created_at <= ei.created_at) END)
             ORDER BY c.debut)
           FROM public.evenement_creneaux c
           LEFT JOIN public.evenement_inscriptions ei ON ei.creneau_id = c.id AND ei.inscription_id = (SELECT id FROM moi)
           WHERE c.evenement_id = e.id), '[]'::jsonb)
  FROM public.evenements e
  WHERE e.publie
    AND EXISTS (SELECT 1 FROM public.evenement_creneaux c WHERE c.evenement_id = e.id AND COALESCE(c.fin, c.debut) >= now() - interval '1 day')
  ORDER BY 5
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.mes_evenements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mes_evenements() TO authenticated;

-- Usager : s'inscrire à un créneau (inscrit, ou liste d'attente si complet). Renvoie le statut obtenu.
CREATE OR REPLACE FUNCTION public.inscrire_evenement(p_creneau uuid, p_accompagnants int DEFAULT 0)
RETURNS text AS $$
DECLARE c public.evenement_creneaux; e public.evenements; moi uuid; deja public.evenement_inscriptions; existe boolean; st text;
BEGIN
  SELECT i.id INTO moi FROM public.inscriptions i WHERE i.user_id = auth.uid() AND i.statut = 'valide' LIMIT 1;
  IF moi IS NULL THEN RAISE EXCEPTION 'Inscription à la Handiplage validée nécessaire' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.evenement_creneaux WHERE id = p_creneau FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Créneau introuvable'; END IF;
  SELECT * INTO e FROM public.evenements WHERE id = c.evenement_id AND publie;
  IF NOT FOUND THEN RAISE EXCEPTION 'Événement introuvable'; END IF;
  IF e.annule THEN RAISE EXCEPTION 'Cet événement est annulé'; END IF;
  IF c.debut < now() OR (e.date_limite IS NOT NULL AND e.date_limite < (now() AT TIME ZONE 'Europe/Paris')::date) THEN
    RAISE EXCEPTION 'Les inscriptions sont closes'; END IF;
  IF p_accompagnants < 0 OR p_accompagnants > e.accompagnants_max THEN
    RAISE EXCEPTION 'Au plus % accompagnant(s) pour cet événement', e.accompagnants_max; END IF;
  -- Un seul créneau par personne : pas d'inscription si déjà inscrit·e (ou en attente) sur un autre créneau
  IF NOT e.plusieurs_creneaux AND EXISTS (
       SELECT 1 FROM public.evenement_inscriptions x JOIN public.evenement_creneaux y ON y.id = x.creneau_id
       WHERE y.evenement_id = e.id AND x.inscription_id = moi AND x.statut <> 'annule' AND x.creneau_id <> c.id) THEN
    RAISE EXCEPTION 'Un seul créneau par personne pour cet événement : désinscrivez-vous d''abord de l''autre créneau';
  END IF;
  SELECT * INTO deja FROM public.evenement_inscriptions WHERE creneau_id = c.id AND inscription_id = moi;
  existe := FOUND;
  IF existe AND deja.statut <> 'annule' THEN RAISE EXCEPTION 'Vous êtes déjà inscrit·e à ce créneau'; END IF;
  st := CASE WHEN (c.places IS NULL OR public._evt_places_prises(c.id) + 1 + p_accompagnants <= c.places)
              AND NOT EXISTS (SELECT 1 FROM public.evenement_inscriptions WHERE creneau_id = c.id AND statut = 'attente')
             THEN 'inscrit' ELSE 'attente' END;
  IF existe THEN
    UPDATE public.evenement_inscriptions SET statut = st, accompagnants = p_accompagnants, created_at = now(), updated_at = now() WHERE id = deja.id;
  ELSE
    INSERT INTO public.evenement_inscriptions (evenement_id, creneau_id, inscription_id, accompagnants, statut) VALUES (e.id, c.id, moi, p_accompagnants, st);
  END IF;
  RETURN st;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.inscrire_evenement(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inscrire_evenement(uuid, int) TO authenticated;

-- Usager : se désinscrire d'un créneau (la place passe au premier de sa liste d'attente)
CREATE OR REPLACE FUNCTION public.desinscrire_evenement(p_creneau uuid)
RETURNS void AS $$
BEGIN
  UPDATE public.evenement_inscriptions SET statut = 'annule', updated_at = now()
   WHERE creneau_id = p_creneau AND statut <> 'annule'
     AND inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid());
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.desinscrire_evenement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.desinscrire_evenement(uuid) TO authenticated;

COMMIT;

-- ── Vérification (doit renvoyer 1 ligne : evenement_creneaux) ──
SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'evenement_creneaux';
