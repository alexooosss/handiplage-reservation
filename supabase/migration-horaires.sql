-- ════════════════════════════════════════════════════════════════════════
-- Migration : grilles horaires (« Plans et horaires »)
-- Une grille = les créneaux de la plage d'une période (avec leurs places usagers et emplacements
-- groupes) et, si besoin, les horaires de l'équipe (Matin, Après-midi, Coupé, Administratif).
-- Comme les plans : une grille par défaut, et des grilles programmées sur des dates.
-- Prérequis : migration-demandes-lot3.sql (auth_droit), migration-capacites.sql.
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run.
-- Peut être relancé sans risque. Les réservations existantes ne sont pas modifiées.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. La table creneaux devient la bibliothèque de tous les créneaux connus.
--    Un créneau n'est jamais modifié ni supprimé : les réservations gardent leurs horaires d'origine.
--    Les créneaux 1 à 5 (8h30 … 16h30) restent ceux de la grille « Été ».

-- Crée (ou retrouve) le créneau qui a ces horaires. Réservé au droit « Plans ».
CREATE OR REPLACE FUNCTION public.creneau_pour(p_debut time, p_fin time)
RETURNS int AS $$
DECLARE v int; lib text;
BEGIN
  IF NOT public.auth_droit('plans') THEN RAISE EXCEPTION 'Votre profil ne donne pas accès aux horaires'; END IF;
  IF p_fin <= p_debut THEN RAISE EXCEPTION 'La fin du créneau doit être après son début'; END IF;
  SELECT id INTO v FROM public.creneaux WHERE heure_debut = p_debut AND heure_fin = p_fin ORDER BY id LIMIT 1;
  IF v IS NOT NULL THEN RETURN v; END IF;
  lib := regexp_replace(to_char(date '2000-01-01' + p_debut, 'FMHH24"h"MI'), 'h00$', 'h') || ' – '
      || regexp_replace(to_char(date '2000-01-01' + p_fin, 'FMHH24"h"MI'), 'h00$', 'h');
  LOCK TABLE public.creneaux IN EXCLUSIVE MODE;
  SELECT COALESCE(max(id), 0) + 1 INTO v FROM public.creneaux;
  INSERT INTO public.creneaux (id, label, heure_debut, heure_fin, capacite_resa, capacite_walkin)
  VALUES (v, lib, p_debut, p_fin, 25, 10);
  RETURN v;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.creneau_pour(time, time) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creneau_pour(time, time) TO authenticated;

-- 2. Grilles horaires
--    creneaux : [{"creneau_id": 1, "usagers": 25, "groupes": 10}, …] (dans l'ordre de la journée)
--    equipe   : NULL = horaires de base de l'équipe ; sinon
--               {"M": {"debut": "07:20", "fin": "13:10"}, "AM": {…}, "CP": {"debut", "fin", "pause_debut", "pause_fin"}, "AD": {…}}
CREATE TABLE IF NOT EXISTS public.grilles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom         text NOT NULL CHECK (length(trim(nom)) BETWEEN 1 AND 80),
  description text,
  creneaux    jsonb NOT NULL CHECK (jsonb_typeof(creneaux) = 'array' AND jsonb_array_length(creneaux) BETWEEN 1 AND 12),
  equipe      jsonb,
  par_defaut  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS grilles_une_seule_par_defaut ON public.grilles (par_defaut) WHERE par_defaut;

CREATE TABLE IF NOT EXISTS public.grilles_programmation (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grille_id   uuid NOT NULL REFERENCES public.grilles(id) ON DELETE CASCADE,
  date_debut  date NOT NULL,
  date_fin    date NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (date_fin >= date_debut)
);
CREATE INDEX IF NOT EXISTS grilles_programmation_dates ON public.grilles_programmation (date_debut, date_fin);

ALTER TABLE public.grilles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grilles_programmation ENABLE ROW LEVEL SECURITY;

-- Lecture : tous les comptes connectés (usagers, groupes, équipe : chacun a besoin des horaires du jour)
DROP POLICY IF EXISTS "grilles_lecture" ON public.grilles;
CREATE POLICY "grilles_lecture" ON public.grilles FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "grilles_prog_lecture" ON public.grilles_programmation;
CREATE POLICY "grilles_prog_lecture" ON public.grilles_programmation FOR SELECT TO authenticated USING (true);
-- Écriture : droit « Plans » (la partie équipe demande en plus « Réglages », voir le garde-fou ci-dessous)
DROP POLICY IF EXISTS "grilles_ecriture" ON public.grilles;
CREATE POLICY "grilles_ecriture" ON public.grilles FOR ALL TO authenticated
  USING (public.auth_droit('plans')) WITH CHECK (public.auth_droit('plans'));
DROP POLICY IF EXISTS "grilles_prog_ecriture" ON public.grilles_programmation;
CREATE POLICY "grilles_prog_ecriture" ON public.grilles_programmation FOR ALL TO authenticated
  USING (public.auth_droit('plans')) WITH CHECK (public.auth_droit('plans'));

-- 3. Garde-fou : les horaires de l'équipe touchent la paie → droit « Réglages » en plus.
--    Concerne la modification de la partie équipe, et la (dé)programmation d'une grille qui en a une.
CREATE OR REPLACE FUNCTION public._grille_equipe_protegee()
RETURNS trigger AS $$
DECLARE g_equipe jsonb;
BEGIN
  -- Accès technique (éditeur SQL, fonctions serveur) : pas de contrôle de droits
  IF auth.jwt() IS NULL OR auth.jwt() ->> 'role' = 'service_role' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    IF TG_TABLE_NAME = 'grilles' THEN NEW.updated_at := now(); END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'grilles' THEN
    IF (TG_OP = 'INSERT' AND NEW.equipe IS NOT NULL)
       OR (TG_OP = 'UPDATE' AND (NEW.equipe IS DISTINCT FROM OLD.equipe OR (NEW.par_defaut IS DISTINCT FROM OLD.par_defaut AND (NEW.equipe IS NOT NULL OR OLD.equipe IS NOT NULL))))
       OR (TG_OP = 'DELETE' AND OLD.equipe IS NOT NULL) THEN
      IF NOT public.auth_droit('reglages') THEN
        RAISE EXCEPTION 'Les horaires de l''équipe ne peuvent être changés qu''avec le droit « Réglages »';
      END IF;
    END IF;
  ELSE
    SELECT equipe INTO g_equipe FROM public.grilles WHERE id = COALESCE(NEW.grille_id, OLD.grille_id);
    IF g_equipe IS NOT NULL AND NOT public.auth_droit('reglages') THEN
      RAISE EXCEPTION 'Cette grille change les horaires de l''équipe : sa programmation demande le droit « Réglages »';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME = 'grilles' THEN NEW.updated_at := now(); END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_grilles_equipe ON public.grilles;
CREATE TRIGGER trg_grilles_equipe BEFORE INSERT OR UPDATE OR DELETE ON public.grilles
  FOR EACH ROW EXECUTE FUNCTION public._grille_equipe_protegee();
DROP TRIGGER IF EXISTS trg_grilles_prog_equipe ON public.grilles_programmation;
CREATE TRIGGER trg_grilles_prog_equipe BEFORE INSERT OR UPDATE OR DELETE ON public.grilles_programmation
  FOR EACH ROW EXECUTE FUNCTION public._grille_equipe_protegee();

-- 4. Grille d'un jour : la programmation la plus courte qui couvre la date, sinon la grille par défaut
CREATE OR REPLACE FUNCTION public.grille_du_jour(p_date date DEFAULT current_date)
RETURNS uuid AS $$
  SELECT COALESCE(
    (SELECT gp.grille_id FROM public.grilles_programmation gp
      WHERE p_date BETWEEN gp.date_debut AND gp.date_fin
      ORDER BY (gp.date_fin - gp.date_debut), gp.created_at DESC LIMIT 1),
    (SELECT id FROM public.grilles WHERE par_defaut LIMIT 1)
  )
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
GRANT EXECUTE ON FUNCTION public.grille_du_jour(date) TO authenticated;

-- Places d'un créneau un jour donné : réglage du jour (capacites), sinon la grille, sinon le créneau
CREATE OR REPLACE FUNCTION public.places_creneau(p_date date, p_creneau int, OUT usagers int, OUT groupes int)
AS $$
DECLARE c record; e jsonb;
BEGIN
  SELECT GREATEST(capacite_totale - places_groupes, 0), places_groupes INTO usagers, groupes
    FROM public.capacites WHERE date = p_date AND creneau_id = p_creneau;
  IF FOUND THEN RETURN; END IF;
  SELECT x INTO e FROM public.grilles g, jsonb_array_elements(g.creneaux) x
   WHERE g.id = public.grille_du_jour(p_date) AND (x ->> 'creneau_id')::int = p_creneau LIMIT 1;
  IF e IS NOT NULL THEN
    usagers := COALESCE((e ->> 'usagers')::int, 25); groupes := COALESCE((e ->> 'groupes')::int, 10); RETURN;
  END IF;
  SELECT capacite_resa INTO usagers FROM public.creneaux WHERE id = p_creneau;
  groupes := 10;
END $$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
GRANT EXECUTE ON FUNCTION public.places_creneau(date, int) TO authenticated;

-- Le créneau fait-il partie de la grille du jour ?
CREATE OR REPLACE FUNCTION public.creneau_du_jour(p_date date, p_creneau int)
RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM public.grilles g, jsonb_array_elements(g.creneaux) x
                  WHERE g.id = public.grille_du_jour(p_date) AND (x ->> 'creneau_id')::int = p_creneau)
      OR NOT EXISTS (SELECT 1 FROM public.grilles)
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- 5. Conflits : réservations (non annulées) sur des dates où la grille n'a pas leur créneau.
--    Appelée avant de programmer une grille, de modifier ses créneaux ou de changer la grille par défaut.
--    p_creneaux : la liste des créneaux de la grille telle qu'elle sera.
CREATE OR REPLACE FUNCTION public.conflits_grille(p_debut date, p_fin date, p_creneaux int[])
RETURNS TABLE (date date, creneau_id int, label text, nb bigint) AS $$
  SELECT r.date, r.creneau_id, c.label, count(*)
    FROM public.reservations r JOIN public.creneaux c ON c.id = r.creneau_id
   WHERE r.date BETWEEN p_debut AND p_fin
     AND r.statut NOT IN ('annule')
     AND NOT (r.creneau_id = ANY (p_creneaux))
   GROUP BY r.date, r.creneau_id, c.label, c.heure_debut
   ORDER BY r.date, c.heure_debut
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.conflits_grille(date, date, int[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conflits_grille(date, date, int[]) TO authenticated;

-- 6. Réservations : places lues dans la grille du jour, et créneau obligatoirement dans la grille
CREATE OR REPLACE FUNCTION public.refuser_reservation_creneau_complet()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  places int;
  prises int;
BEGIN
  IF NOT public.creneau_du_jour(NEW.date, NEW.creneau_id) THEN
    RAISE EXCEPTION 'Ce créneau n''existe pas ce jour-là.';
  END IF;

  IF COALESCE(NEW.statut, 'attente') <> 'attente' OR COALESCE(NEW.resa_type, 'normal') <> 'normal' OR COALESCE(NEW.type, 'reserved') <> 'reserved'
     OR COALESCE(public.auth_user_role(), '') = 'staff' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('resa:' || NEW.date::text || ':' || NEW.creneau_id::text));

  SELECT p.usagers INTO places FROM public.places_creneau(NEW.date, NEW.creneau_id) p;

  SELECT count(*) INTO prises
  FROM public.reservations r
  WHERE r.date = NEW.date AND r.creneau_id = NEW.creneau_id
    AND COALESCE(r.resa_type, 'normal') = 'normal' AND COALESCE(r.type, 'reserved') = 'reserved'
    AND r.statut NOT IN ('annule', 'suspendu');

  IF prises >= COALESCE(places, 0) THEN
    RAISE EXCEPTION 'Ce créneau est complet : plus de place disponible en ligne.';
  END IF;
  RETURN NEW;
END $$;

-- 7. Absences : « créneaux suivants » = plus tard dans la journée (les numéros ne suivent plus l'heure)
CREATE OR REPLACE FUNCTION public._annuler_apres_absences()
RETURNS trigger AS $$
DECLARE
  jour        date := (now() AT TIME ZONE 'Europe/Paris')::date;
  mois_debut  date := date_trunc('month', NEW.date)::date;
  mois_fin    date := (date_trunc('month', NEW.date) + interval '1 month')::date;
  nb          int;
  leve        text;
  annulees    text[];
  msg         uuid;
  debut_new   time;
BEGIN
  IF NEW.statut <> 'absent' OR OLD.statut = 'absent' OR NEW.inscription_id IS NULL THEN RETURN NEW; END IF;
  IF mois_debut <> date_trunc('month', jour)::date THEN RETURN NEW; END IF;

  SELECT count(*) INTO nb FROM public.reservations
   WHERE inscription_id = NEW.inscription_id AND statut = 'absent' AND date >= mois_debut AND date < mois_fin;
  IF nb < 3 THEN RETURN NEW; END IF;

  SELECT metadata ->> 'absenceOverrideMonth' INTO leve FROM public.inscriptions WHERE id = NEW.inscription_id;
  IF leve = to_char(mois_debut, 'YYYY-MM') THEN RETURN NEW; END IF;

  SELECT heure_debut INTO debut_new FROM public.creneaux WHERE id = NEW.creneau_id;

  WITH a AS (
    UPDATE public.reservations r SET statut = 'annule'
      FROM public.creneaux c
     WHERE c.id = r.creneau_id
       AND r.inscription_id = NEW.inscription_id AND r.statut = 'attente' AND r.id <> NEW.id
       AND r.date >= jour AND r.date < mois_fin
       AND (r.date > NEW.date OR (r.date = NEW.date AND c.heure_debut > debut_new))
    RETURNING r.date
  ) SELECT array_agg(DISTINCT to_char(date, 'YYYY-MM-DD')) INTO annulees FROM a;

  IF nb = 3 OR annulees IS NOT NULL THEN
    INSERT INTO public.messages (inscription_id, motif_refus)
    VALUES (NEW.inscription_id, '[ABSENCES] 3 absences sans prévenir en ' || to_char(mois_debut, 'MM/YYYY')
            || ' : réservations suspendues' || CASE WHEN annulees IS NULL THEN '' ELSE ', ' || array_length(annulees, 1) || ' jour(s) annulé(s)' END)
    RETURNING id INTO msg;
    BEGIN
      PERFORM net.http_post(
        url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
          'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
        body := jsonb_build_object('action', 'absences', 'id', msg, 'dates', to_jsonb(COALESCE(annulees, ARRAY[]::text[]))));
    EXCEPTION WHEN OTHERS THEN NULL;  -- l'e-mail ne doit jamais empêcher de marquer l'absence
    END;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- 8. Grille « Été » par défaut : les 5 créneaux actuels, 25 places usagers et 10 emplacements groupes,
--    horaires de base de l'équipe. Créée seulement s'il n'y a encore aucune grille.
INSERT INTO public.grilles (nom, description, creneaux, par_defaut)
SELECT 'Été', 'Horaires habituels de la saison.',
       (SELECT jsonb_agg(jsonb_build_object('creneau_id', id, 'usagers', capacite_resa, 'groupes', 10) ORDER BY heure_debut)
          FROM public.creneaux WHERE id BETWEEN 1 AND 5),
       true
WHERE NOT EXISTS (SELECT 1 FROM public.grilles);

COMMIT;

-- ── Vérification (doit renvoyer la grille « Été » avec 5 créneaux, par défaut) ──
SELECT nom, jsonb_array_length(creneaux) AS creneaux, par_defaut FROM public.grilles;
