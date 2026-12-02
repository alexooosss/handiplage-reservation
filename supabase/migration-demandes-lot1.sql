-- ════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles demandes du CCAS, lot 1 (docs/demandes-decembre-2026.md)
--   1. Adresses postales des usagers effacées (on garde code postal, ville, pays)
--   2. 3e absence sans prévenir du mois : réservations à venir du mois annulées, usager prévenu
--      (e-mail avec lien de réponse, fonction « courriel », action « absences »)
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Adresse postale : plus demandée, et effacée des fiches existantes (minimisation RGPD)
UPDATE public.inscriptions SET metadata = metadata - 'adresse' WHERE metadata ? 'adresse';

-- 2. Annulation automatique après 3 absences sans prévenir dans le mois en cours.
--    Se déclenche quand une réservation passe à « absent » (n'importe quel écran des agents).
--    Rien si un responsable a levé le blocage pour ce mois (metadata.absenceOverrideMonth).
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
BEGIN
  IF NEW.statut <> 'absent' OR OLD.statut = 'absent' OR NEW.inscription_id IS NULL THEN RETURN NEW; END IF;
  -- Seulement pour une absence du mois en cours
  IF mois_debut <> date_trunc('month', jour)::date THEN RETURN NEW; END IF;

  SELECT count(*) INTO nb FROM public.reservations
   WHERE inscription_id = NEW.inscription_id AND statut = 'absent' AND date >= mois_debut AND date < mois_fin;
  IF nb < 3 THEN RETURN NEW; END IF;

  SELECT metadata ->> 'absenceOverrideMonth' INTO leve FROM public.inscriptions WHERE id = NEW.inscription_id;
  IF leve = to_char(mois_debut, 'YYYY-MM') THEN RETURN NEW; END IF;

  -- Réservations à venir du mois (après ce créneau) : annulées, les places se libèrent
  WITH a AS (
    UPDATE public.reservations SET statut = 'annule'
     WHERE inscription_id = NEW.inscription_id AND statut = 'attente' AND id <> NEW.id
       AND date >= jour AND date < mois_fin
       AND (date > NEW.date OR (date = NEW.date AND creneau_id > NEW.creneau_id))
    RETURNING date
  ) SELECT array_agg(DISTINCT to_char(date, 'YYYY-MM-DD')) INTO annulees FROM a;

  -- Un seul message par mois : à la 3e absence, ou plus tard si de nouvelles réservations ont été annulées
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

DROP TRIGGER IF EXISTS trg_annuler_apres_absences ON public.reservations;
CREATE TRIGGER trg_annuler_apres_absences AFTER UPDATE OF statut ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public._annuler_apres_absences();

COMMIT;

-- ── Vérification (doit renvoyer 1 ligne : trg_annuler_apres_absences) ──
SELECT tgname FROM pg_trigger WHERE tgname = 'trg_annuler_apres_absences';
