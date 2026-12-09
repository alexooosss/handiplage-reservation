-- Événements : pointage des arrivées le jour J (9 décembre 2026)
-- Toute l'équipe (y compris le compte de la plage) peut noter « Arrivé·e » sur une personne inscrite,
-- et annuler ce pointage. Aucune conséquence pour ceux qui ne sont pas pointés (pas d'absence comptée).
-- À coller dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.

ALTER TABLE public.evenement_inscriptions ADD COLUMN IF NOT EXISTS arrivee_at timestamptz;

-- Pointer (p_arrive = true) ou annuler le pointage (false). Seulement les inscrits (pas la liste d'attente),
-- et seulement le jour du créneau (heure de Paris).
CREATE OR REPLACE FUNCTION public.evt_pointer(p_id uuid, p_arrive boolean)
RETURNS timestamptz AS $$
DECLARE r record;
BEGIN
  IF public.auth_user_role() IS DISTINCT FROM 'staff' THEN
    RAISE EXCEPTION 'Réservé à l''équipe de la Handiplage.';
  END IF;
  SELECT ei.id, ei.statut, c.debut INTO r
    FROM public.evenement_inscriptions ei
    JOIN public.evenement_creneaux c ON c.id = ei.creneau_id
   WHERE ei.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inscription introuvable.'; END IF;
  IF r.statut <> 'inscrit' THEN RAISE EXCEPTION 'Seules les personnes inscrites (hors liste d''attente) peuvent être pointées.'; END IF;
  IF (r.debut AT TIME ZONE 'Europe/Paris')::date <> (now() AT TIME ZONE 'Europe/Paris')::date THEN
    RAISE EXCEPTION 'Le pointage se fait le jour de l''événement.';
  END IF;
  UPDATE public.evenement_inscriptions
     SET arrivee_at = CASE WHEN p_arrive THEN now() ELSE NULL END
   WHERE id = p_id;
  RETURN CASE WHEN p_arrive THEN now() ELSE NULL END;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.evt_pointer(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evt_pointer(uuid, boolean) TO authenticated;
