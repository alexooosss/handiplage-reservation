-- ════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles demandes du CCAS, lot 2 « espace usager » (docs/demandes-decembre-2026.md)
--   1. Documents publics (règlement de fonctionnement en PDF), déposés par les responsables
--   2. Liens utiles de l'espace usager (Meduseo en premier), modifiables par les responsables
--   3. Événements (handiplongée, ateliers…) : inscription directe, places limitées, liste d'attente
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ────────────────────────────────────────────────────────────────────────
-- 1. Documents publics : espace de fichiers « documents » (lecture libre, PDF seulement)
-- ────────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('documents', 'documents', true, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "documents_depot" ON storage.objects;
CREATE POLICY "documents_depot" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'documents' AND public.auth_est_responsable());
DROP POLICY IF EXISTS "documents_modif" ON storage.objects;
CREATE POLICY "documents_modif" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'documents' AND public.auth_est_responsable())
  WITH CHECK (bucket_id = 'documents' AND public.auth_est_responsable());
DROP POLICY IF EXISTS "documents_retrait" ON storage.objects;
CREATE POLICY "documents_retrait" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'documents' AND public.auth_est_responsable());

-- Document en vigueur pour chaque usage (« reglement ») : chemin dans l'espace « documents »
CREATE TABLE IF NOT EXISTS public.documents_publics (
  cle          text PRIMARY KEY,
  chemin       text NOT NULL,
  nom_fichier  text NOT NULL DEFAULT '',
  mis_a_jour   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.documents_publics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "documents_publics_lecture" ON public.documents_publics;
CREATE POLICY "documents_publics_lecture" ON public.documents_publics FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "documents_publics_ecriture" ON public.documents_publics;
CREATE POLICY "documents_publics_ecriture" ON public.documents_publics FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- ────────────────────────────────────────────────────────────────────────
-- 2. Liens utiles (case Infos de l'espace usager)
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.liens_utiles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titre       text NOT NULL CHECK (length(trim(titre)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  url         text NOT NULL CHECK (url ~* '^https?://[^\s]+$'),
  ordre       int  NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.liens_utiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "liens_utiles_lecture" ON public.liens_utiles;
CREATE POLICY "liens_utiles_lecture" ON public.liens_utiles FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "liens_utiles_ecriture" ON public.liens_utiles;
CREATE POLICY "liens_utiles_ecriture" ON public.liens_utiles FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());
INSERT INTO public.liens_utiles (titre, description, url, ordre)
SELECT 'Meduseo', 'Présence de méduses signalée sur les plages, avant de venir se baigner', 'https://www.meduseo.com', 1
WHERE NOT EXISTS (SELECT 1 FROM public.liens_utiles);

-- ────────────────────────────────────────────────────────────────────────
-- 3. Événements et inscriptions
--    Une place = une personne : l'usager et chacun de ses accompagnants.
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.evenements (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titre             text NOT NULL CHECK (length(trim(titre)) BETWEEN 1 AND 120),
  description       text NOT NULL DEFAULT '',
  lieu              text NOT NULL DEFAULT '',
  debut             timestamptz NOT NULL,
  fin               timestamptz,
  places            int CHECK (places IS NULL OR places > 0),       -- vide : sans limite
  accompagnants_max int NOT NULL DEFAULT 2 CHECK (accompagnants_max BETWEEN 0 AND 5),
  date_limite       date,                                           -- vide : jusqu'au jour de l'événement
  publie            boolean NOT NULL DEFAULT false,                 -- brouillon tant que non publié
  annule            boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (fin IS NULL OR fin >= debut)
);
ALTER TABLE public.evenements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "evenements_lecture" ON public.evenements;
CREATE POLICY "evenements_lecture" ON public.evenements FOR SELECT TO authenticated
  USING (publie OR public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "evenements_ecriture" ON public.evenements;
CREATE POLICY "evenements_ecriture" ON public.evenements FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

CREATE TABLE IF NOT EXISTS public.evenement_inscriptions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evenement_id    uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  inscription_id  uuid NOT NULL REFERENCES public.inscriptions(id) ON DELETE CASCADE,
  accompagnants   int  NOT NULL DEFAULT 0 CHECK (accompagnants BETWEEN 0 AND 5),
  statut          text NOT NULL DEFAULT 'inscrit' CHECK (statut IN ('inscrit', 'attente', 'annule')),
  created_at      timestamptz NOT NULL DEFAULT now(),    -- ordre de la liste d'attente
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (evenement_id, inscription_id)
);
CREATE INDEX IF NOT EXISTS idx_evt_insc_evt ON public.evenement_inscriptions (evenement_id, statut, created_at);
ALTER TABLE public.evenement_inscriptions ENABLE ROW LEVEL SECURITY;
-- Équipe : voit tout ; responsables : modifient (retirer quelqu'un). Usager : voit ses propres inscriptions.
DROP POLICY IF EXISTS "evt_insc_equipe" ON public.evenement_inscriptions;
CREATE POLICY "evt_insc_equipe" ON public.evenement_inscriptions FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff'
         OR inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid()));
DROP POLICY IF EXISTS "evt_insc_responsables" ON public.evenement_inscriptions;
CREATE POLICY "evt_insc_responsables" ON public.evenement_inscriptions FOR UPDATE TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- Places occupées (inscrits seulement)
CREATE OR REPLACE FUNCTION public._evt_places_prises(p_evt uuid)
RETURNS int AS $$
  SELECT COALESCE(sum(1 + accompagnants), 0)::int FROM public.evenement_inscriptions WHERE evenement_id = p_evt AND statut = 'inscrit'
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Liste d'attente : les premiers arrivés passent « inscrit » tant que la place le permet ; ils sont prévenus par e-mail
CREATE OR REPLACE FUNCTION public._evt_promouvoir(p_evt uuid)
RETURNS void AS $$
DECLARE e public.evenements; r record; libres int; promus uuid[] := '{}';
BEGIN
  SELECT * INTO e FROM public.evenements WHERE id = p_evt FOR UPDATE;
  IF NOT FOUND OR e.annule OR e.debut < now() THEN RETURN; END IF;
  FOR r IN SELECT id, accompagnants FROM public.evenement_inscriptions
           WHERE evenement_id = p_evt AND statut = 'attente' ORDER BY created_at LOOP
    libres := CASE WHEN e.places IS NULL THEN 1000000 ELSE e.places - public._evt_places_prises(p_evt) END;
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

-- Une place se libère (désinscription, personne retirée) ou le nombre de places augmente : liste d'attente
CREATE OR REPLACE FUNCTION public._evt_place_liberee()
RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'evenements' THEN
    IF NEW.places IS DISTINCT FROM OLD.places OR (OLD.publie IS DISTINCT FROM NEW.publie AND NEW.publie) THEN PERFORM public._evt_promouvoir(NEW.id); END IF;
  ELSIF OLD.statut = 'inscrit' AND NEW.statut <> 'inscrit' THEN
    PERFORM public._evt_promouvoir(NEW.evenement_id);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
DROP TRIGGER IF EXISTS trg_evt_insc_liberee ON public.evenement_inscriptions;
CREATE TRIGGER trg_evt_insc_liberee AFTER UPDATE OF statut ON public.evenement_inscriptions
  FOR EACH ROW EXECUTE FUNCTION public._evt_place_liberee();
DROP TRIGGER IF EXISTS trg_evt_places ON public.evenements;
CREATE TRIGGER trg_evt_places AFTER UPDATE OF places, publie ON public.evenements
  FOR EACH ROW EXECUTE FUNCTION public._evt_place_liberee();

-- Usager : événements publiés à venir, places restantes et sa propre inscription
CREATE OR REPLACE FUNCTION public.mes_evenements()
RETURNS TABLE (id uuid, titre text, description text, lieu text, debut timestamptz, fin timestamptz, places int,
               places_restantes int, accompagnants_max int, date_limite date, annule boolean,
               mon_statut text, mes_accompagnants int, mon_rang int) AS $$
  WITH moi AS (SELECT i.id FROM public.inscriptions i WHERE i.user_id = auth.uid() LIMIT 1)
  SELECT e.id, e.titre, e.description, e.lieu, e.debut, e.fin, e.places,
         CASE WHEN e.places IS NULL THEN NULL ELSE GREATEST(0, e.places - public._evt_places_prises(e.id)) END,
         e.accompagnants_max, e.date_limite, e.annule,
         ei.statut, ei.accompagnants,
         CASE WHEN ei.statut = 'attente' THEN (SELECT count(*)::int FROM public.evenement_inscriptions a
                WHERE a.evenement_id = e.id AND a.statut = 'attente' AND a.created_at <= ei.created_at) END
  FROM public.evenements e
  LEFT JOIN public.evenement_inscriptions ei ON ei.evenement_id = e.id AND ei.inscription_id = (SELECT id FROM moi)
  WHERE e.publie AND COALESCE(e.fin, e.debut) >= now() - interval '1 day'
  ORDER BY e.debut
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.mes_evenements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mes_evenements() TO authenticated;

-- Usager : s'inscrire (inscrit, ou liste d'attente si complet). Renvoie le statut obtenu.
CREATE OR REPLACE FUNCTION public.inscrire_evenement(p_evenement uuid, p_accompagnants int DEFAULT 0)
RETURNS text AS $$
DECLARE e public.evenements; moi uuid; deja public.evenement_inscriptions; existe boolean; st text;
BEGIN
  SELECT i.id INTO moi FROM public.inscriptions i WHERE i.user_id = auth.uid() AND i.statut = 'valide' LIMIT 1;
  IF moi IS NULL THEN RAISE EXCEPTION 'Inscription à la Handiplage validée nécessaire' USING ERRCODE = '42501'; END IF;
  SELECT * INTO e FROM public.evenements WHERE id = p_evenement AND publie FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Événement introuvable'; END IF;
  IF e.annule THEN RAISE EXCEPTION 'Cet événement est annulé'; END IF;
  IF e.debut < now() OR (e.date_limite IS NOT NULL AND e.date_limite < (now() AT TIME ZONE 'Europe/Paris')::date) THEN
    RAISE EXCEPTION 'Les inscriptions sont closes'; END IF;
  IF p_accompagnants < 0 OR p_accompagnants > e.accompagnants_max THEN
    RAISE EXCEPTION 'Au plus % accompagnant(s) pour cet événement', e.accompagnants_max; END IF;
  SELECT * INTO deja FROM public.evenement_inscriptions WHERE evenement_id = e.id AND inscription_id = moi;
  existe := FOUND;
  IF existe AND deja.statut <> 'annule' THEN RAISE EXCEPTION 'Vous êtes déjà inscrit·e'; END IF;
  st := CASE WHEN e.places IS NULL OR public._evt_places_prises(e.id) + 1 + p_accompagnants <= e.places
              -- personne n'attend déjà : sinon on passe derrière eux
              AND NOT EXISTS (SELECT 1 FROM public.evenement_inscriptions WHERE evenement_id = e.id AND statut = 'attente')
             THEN 'inscrit' ELSE 'attente' END;
  IF existe THEN
    UPDATE public.evenement_inscriptions SET statut = st, accompagnants = p_accompagnants, created_at = now(), updated_at = now() WHERE id = deja.id;
  ELSE
    INSERT INTO public.evenement_inscriptions (evenement_id, inscription_id, accompagnants, statut) VALUES (e.id, moi, p_accompagnants, st);
  END IF;
  RETURN st;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.inscrire_evenement(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inscrire_evenement(uuid, int) TO authenticated;

-- Usager : se désinscrire (la place passe au premier de la liste d'attente)
CREATE OR REPLACE FUNCTION public.desinscrire_evenement(p_evenement uuid)
RETURNS void AS $$
BEGIN
  UPDATE public.evenement_inscriptions SET statut = 'annule', updated_at = now()
   WHERE evenement_id = p_evenement AND statut <> 'annule'
     AND inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid());
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.desinscrire_evenement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.desinscrire_evenement(uuid) TO authenticated;

COMMIT;

-- ── Vérification (doit renvoyer 4 lignes) ──
SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  AND tablename IN ('documents_publics', 'liens_utiles', 'evenements', 'evenement_inscriptions') ORDER BY 1;
