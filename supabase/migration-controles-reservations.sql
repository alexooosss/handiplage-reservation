-- ════════════════════════════════════════════════════════════════════════
-- Migration : réservations des usagers contrôlées par la base (décision G13, audit de sécurité point rouge n° 1)
--
-- Avant : un usager connecté pouvait créer, modifier ou supprimer librement ses propres réservations depuis
-- son navigateur (règle « FOR ALL »). Le pass de 40 par mois, les 2 réservations par jour, la suspension après
-- 3 absences, le pass actif et les dates de saison n'étaient vérifiés que par la page.
-- Après :
--   • l'usager lit ses réservations, en crée (contrôlées ci-dessous) et annule celles « en attente »
--     d'aujourd'hui ou à venir. Rien d'autre (pas de suppression, pas de changement de statut, d'horaire, de place…) ;
--   • à la création, la base vérifie : inscription validée pour la saison en cours, pass activé, date dans la saison
--     et créneau pas encore terminé, pas de doublon, 2 par jour, pass de 40 du mois, pas de suspension
--     (3 absences ce mois, sauf levée par un responsable). Les places et les fermetures étaient déjà contrôlées.
-- L'équipe (staff) n'est pas concernée : elle peut toujours réserver hors règles depuis le Planning.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → coller → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Règles d'accès : lecture, création, annulation (plus de « FOR ALL »)
DROP POLICY IF EXISTS "reservations_user_own" ON public.reservations;
DROP POLICY IF EXISTS "reservations_user_lecture" ON public.reservations;
DROP POLICY IF EXISTS "reservations_user_creation" ON public.reservations;
DROP POLICY IF EXISTS "reservations_user_annulation" ON public.reservations;

CREATE POLICY "reservations_user_lecture" ON public.reservations FOR SELECT TO authenticated
  USING (inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid()));
CREATE POLICY "reservations_user_creation" ON public.reservations FOR INSERT TO authenticated
  WITH CHECK (inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid()));
CREATE POLICY "reservations_user_annulation" ON public.reservations FOR UPDATE TO authenticated
  USING (inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid()))
  WITH CHECK (inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid()));

-- Le compte connecté est-il un usager ? (jeton présent avec le rôle « user » : les tâches automatiques et
-- les fonctions serveur, sans ce rôle, ne sont pas concernées)
CREATE OR REPLACE FUNCTION public._est_usager()
RETURNS boolean AS $$
  SELECT COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'user'
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Une réservation « suspendue » (fermeture de la plage) est rendue au pass une fois son créneau terminé
CREATE OR REPLACE FUNCTION public._suspension_recreditee(p_statut text, p_date date, p_creneau int)
RETURNS boolean AS $$
  SELECT p_statut = 'suspendu' AND (
    p_date < (now() AT TIME ZONE 'Europe/Paris')::date
    OR (p_date = (now() AT TIME ZONE 'Europe/Paris')::date
        AND (now() AT TIME ZONE 'Europe/Paris')::time >= COALESCE((SELECT heure_fin FROM public.creneaux WHERE id = p_creneau), time '23:59')))
$$ LANGUAGE sql STABLE SET search_path = public, pg_temp;

-- 2. Création par un usager : toutes les règles du pass
CREATE OR REPLACE FUNCTION public.controler_reservation_usager()
RETURNS trigger AS $$
DECLARE
  i public.inscriptions; cfg public.app_config;
  jour date := (now() AT TIME ZONE 'Europe/Paris')::date;
  heure time := (now() AT TIME ZONE 'Europe/Paris')::time;
  mois text := to_char((now() AT TIME ZONE 'Europe/Paris'), 'YYYY-MM');
  fin_creneau time; nb int; bonus int;
BEGIN
  IF NOT public._est_usager() THEN RETURN NEW; END IF;

  -- Une réservation en ligne ordinaire, rien d'autre
  IF NEW.type IS DISTINCT FROM 'reserved' OR COALESCE(NEW.resa_type, 'normal') <> 'normal' OR COALESCE(NEW.statut, 'attente') <> 'attente'
     OR NEW.spot_id IS NOT NULL OR NEW.checkin_time IS NOT NULL OR NEW.depart_time IS NOT NULL
     OR NEW.groupe_id IS NOT NULL OR NEW.nb_usagers IS NOT NULL OR COALESCE(NEW.accompagnants, 0) NOT BETWEEN 0 AND 2 THEN
    RAISE EXCEPTION 'Réservation refusée.';
  END IF;
  NEW.statut := 'attente'; NEW.created_at := now();

  SELECT * INTO i FROM public.inscriptions WHERE id = NEW.inscription_id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Réservation refusée.'; END IF;
  -- Le nom vient de l'inscription (et pas de la page)
  NEW.nom := i.nom; NEW.prenom := i.prenom;
  SELECT * INTO cfg FROM public.app_config WHERE id = 1;
  IF i.statut <> 'valide' OR i.derniere_saison_validee IS DISTINCT FROM cfg.saison_courante THEN
    RAISE EXCEPTION 'Votre inscription doit être validée pour la saison en cours. Contactez l''équipe Handiplage.';
  END IF;
  IF NOT i.pass_actif THEN RAISE EXCEPTION 'Pass non activé. Contactez l''équipe Handiplage.'; END IF;

  -- Dates : dans la saison, pas dans le passé, créneau pas terminé
  IF (cfg.saison_debut IS NOT NULL AND NEW.date < cfg.saison_debut) OR (cfg.saison_fin IS NOT NULL AND NEW.date > cfg.saison_fin) THEN
    RAISE EXCEPTION 'La Handiplage est fermée à cette date : aucune réservation possible.';
  END IF;
  SELECT heure_fin INTO fin_creneau FROM public.creneaux WHERE id = NEW.creneau_id;
  IF NEW.date < jour OR (NEW.date = jour AND heure >= COALESCE(fin_creneau, time '00:00')) THEN
    RAISE EXCEPTION 'Ce créneau est déjà passé.';
  END IF;

  -- Une réservation à la fois pour cette personne (les règles se comptent sans course entre deux onglets)
  PERFORM pg_advisory_xact_lock(hashtext('usager:' || NEW.inscription_id::text));

  IF EXISTS (SELECT 1 FROM public.reservations WHERE inscription_id = NEW.inscription_id AND date = NEW.date
               AND creneau_id = NEW.creneau_id AND statut NOT IN ('annule')) THEN
    RAISE EXCEPTION 'Vous avez déjà réservé ce créneau.';
  END IF;

  -- Suspension : 3 absences sans prévenir ce mois-ci (sauf levée par un responsable pour ce mois)
  SELECT count(*) INTO nb FROM public.reservations
   WHERE inscription_id = NEW.inscription_id AND statut = 'absent'
     AND date >= date_trunc('month', jour)::date AND date < (date_trunc('month', jour) + interval '1 month')::date;
  IF nb >= 3 AND COALESCE(i.metadata ->> 'absenceOverrideMonth', '') <> mois THEN
    RAISE EXCEPTION 'Réservations suspendues ce mois suite à % absences non justifiées. Contactez l''équipe Handiplage.', nb;
  END IF;

  -- 2 réservations par jour
  SELECT count(*) INTO nb FROM public.reservations r
   WHERE r.inscription_id = NEW.inscription_id AND r.date = NEW.date AND r.statut <> 'annule'
     AND NOT public._suspension_recreditee(r.statut, r.date, r.creneau_id);
  IF nb >= 2 THEN RAISE EXCEPTION 'Limite de 2 réservations par jour atteinte.'; END IF;

  -- Pass du mois : 40 réservations faites ce mois-ci (comptées au mois où l'on réserve ; une réservation
  -- suspendue d'un mois précédent, tombée ce mois-ci, rend son crédit)
  SELECT count(*) FILTER (WHERE to_char(r.created_at AT TIME ZONE 'Europe/Paris', 'YYYY-MM') = mois
                            AND r.statut <> 'annule' AND NOT public._suspension_recreditee(r.statut, r.date, r.creneau_id)),
         count(*) FILTER (WHERE to_char(r.created_at AT TIME ZONE 'Europe/Paris', 'YYYY-MM') < mois
                            AND to_char(r.date, 'YYYY-MM') = mois AND public._suspension_recreditee(r.statut, r.date, r.creneau_id))
    INTO nb, bonus
    FROM public.reservations r WHERE r.inscription_id = NEW.inscription_id;
  IF GREATEST(nb - bonus, 0) >= 40 THEN
    RAISE EXCEPTION 'Pass du mois épuisé : 40 réservations déjà faites ce mois-ci. Il se renouvelle le 1er du mois prochain.';
  END IF;

  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_controler_reservation_usager ON public.reservations;
CREATE TRIGGER trg_controler_reservation_usager
  BEFORE INSERT ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public.controler_reservation_usager();

-- 3. Modification par un usager : seulement « annuler » une réservation en attente, aujourd'hui ou plus tard
CREATE OR REPLACE FUNCTION public.controler_annulation_usager()
RETURNS trigger AS $$
BEGIN
  IF NOT public._est_usager() THEN RETURN NEW; END IF;
  IF OLD.statut <> 'attente' OR NEW.statut <> 'annule'
     OR (to_jsonb(NEW) - 'statut') IS DISTINCT FROM (to_jsonb(OLD) - 'statut')
     OR OLD.date < (now() AT TIME ZONE 'Europe/Paris')::date THEN
    RAISE EXCEPTION 'Seule l''annulation d''une réservation à venir est possible.';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_controler_annulation_usager ON public.reservations;
CREATE TRIGGER trg_controler_annulation_usager
  BEFORE UPDATE ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public.controler_annulation_usager();

COMMIT;

-- Contrôle : les règles d'accès des réservations (plus de « reservations_user_own »)
SELECT policyname, cmd FROM pg_policies WHERE tablename = 'reservations' ORDER BY policyname;
