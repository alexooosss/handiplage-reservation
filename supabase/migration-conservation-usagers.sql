-- ════════════════════════════════════════════════════════════════════════
-- Usagers : durées de conservation (politique de confidentialité, RGPD)
--   « Dossier d'inscription et réservations : 2 ans à compter de la fermeture saisonnière »
--
--   • Réservations et passages des saisons fermées depuis plus de 2 ans : ANONYMISÉS.
--     Nom et prénom remplacés par « Anonyme » + un numéro sans lien avec la personne, lien vers le dossier retiré.
--     La ligne reste (date, créneau, présent / absent, accompagnants) : les Stats sur plusieurs saisons restent justes.
--   • Dossier sans réservation, réinscription ni modification depuis 2 saisons fermées : SUPPRIMÉ
--     (fiche, justificatifs, messages, inscriptions aux événements, compte de connexion).
--     La personne reçoit un e-mail d'avertissement 30 jours avant ; une réservation ou une demande de
--     renouvellement d'ici là garde le dossier.
--   • Listes de destinataires des envois du mailing de plus de 2 ans : supprimées (les chiffres de l'envoi restent).
--
-- Appliqué chaque nuit par la fonction « taches ».
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → coller → Run. Peut être relancé sans risque.
-- Puis redéployer les fonctions « taches » et « courriel » (nouvelle action « usagers_conservation »).
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- Dernière saison dont la fermeture remonte à plus de 2 ans, vue depuis le jour p_jour
CREATE OR REPLACE FUNCTION public._conservation_limite(p_jour date)
RETURNS int AS $$
DECLARE an int := extract(year FROM p_jour)::int; fin date;
BEGIN
  SELECT CASE WHEN extract(year FROM saison_fin)::int = an THEN saison_fin END INTO fin FROM public.app_config WHERE id = 1;
  fin := COALESCE(fin, make_date(an, 9, 30));
  RETURN an - 2 - CASE WHEN p_jour > fin THEN 0 ELSE 1 END;
END $$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public._conservation_limite(date) FROM PUBLIC, anon, authenticated;

-- Dossiers sans activité depuis 2 saisons fermées, vus depuis le jour p_jour
CREATE OR REPLACE FUNCTION public._dossiers_inactifs(p_jour date)
RETURNS SETOF uuid AS $$
  SELECT i.id FROM public.inscriptions i, LATERAL (SELECT public._conservation_limite(p_jour) AS l) lim
   WHERE extract(year FROM i.created_at)::int <= lim.l
     AND COALESCE(i.updated_at, i.created_at) < p_jour - interval '2 years'
     AND COALESCE(i.derniere_saison_validee, 0) <= lim.l
     AND NOT EXISTS (SELECT 1 FROM public.reservations r WHERE r.inscription_id = i.id AND extract(year FROM r.date)::int > lim.l)
     AND NOT EXISTS (SELECT 1 FROM public.evenement_inscriptions e WHERE e.inscription_id = i.id AND extract(year FROM e.created_at)::int > lim.l)
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public._dossiers_inactifs(date) FROM PUBLIC, anon, authenticated;

-- Avertissements envoyés (un par dossier) : la suppression attend 30 jours après l'avertissement
CREATE TABLE IF NOT EXISTS public.conservation_avis (
  inscription_id uuid PRIMARY KEY REFERENCES public.inscriptions(id) ON DELETE CASCADE,
  avise_le       date NOT NULL DEFAULT (now() AT TIME ZONE 'Europe/Paris')::date
);
ALTER TABLE public.conservation_avis ENABLE ROW LEVEL SECURITY;   -- aucune politique : invisible depuis les sites
REVOKE ALL ON public.conservation_avis FROM anon, authenticated;

-- 1. Avertissements du jour : dossiers qui seront inactifs dans 30 jours et pas encore prévenus.
--    Renvoie les dossiers à prévenir par e-mail (fonction « courriel », action « usagers_conservation »).
CREATE OR REPLACE FUNCTION public.preparer_avis_conservation()
RETURNS TABLE (inscription_id uuid) AS $$
DECLARE jour date := (now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
  -- Dossier redevenu actif (réservation, renouvellement…) : l'avertissement est oublié
  DELETE FROM public.conservation_avis a WHERE a.inscription_id NOT IN (SELECT public._dossiers_inactifs(jour + 30));
  RETURN QUERY
    INSERT INTO public.conservation_avis (inscription_id, avise_le)
    SELECT d, jour FROM public._dossiers_inactifs(jour + 30) d
    ON CONFLICT ON CONSTRAINT conservation_avis_pkey DO NOTHING
    RETURNING conservation_avis.inscription_id;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.preparer_avis_conservation() FROM PUBLIC, anon, authenticated;

-- 2. Durées de conservation. Renvoie les comptes de connexion des dossiers supprimés (supprimés ensuite par « taches »).
CREATE OR REPLACE FUNCTION public.purger_donnees_usagers()
RETURNS TABLE (user_id uuid) AS $$
DECLARE
  jour date := (now() AT TIME ZONE 'Europe/Paris')::date;
  limite int := public._conservation_limite(jour);
  graine text := gen_random_uuid()::text;   -- jamais enregistrée : les numéros ne permettent pas de retrouver la personne
BEGIN
  -- Réservations et passages anciens (pas les venues de groupes : le nom est celui de la structure)
  UPDATE public.reservations r
     SET nom = 'Anonyme',
         prenom = 'n° ' || left(md5(graine || COALESCE(r.inscription_id::text, lower(btrim(r.nom) || '|' || btrim(r.prenom)))), 6),
         inscription_id = NULL
   WHERE extract(year FROM r.date)::int <= limite
     AND r.resa_type <> 'groupe'
     AND r.nom IS DISTINCT FROM 'Anonyme';

  -- Dossiers inactifs, prévenus il y a au moins 30 jours (ou sans e-mail pour les prévenir)
  RETURN QUERY
    DELETE FROM public.inscriptions i
     WHERE i.id IN (SELECT public._dossiers_inactifs(jour))
       AND (EXISTS (SELECT 1 FROM public.conservation_avis a WHERE a.inscription_id = i.id AND a.avise_le <= jour - 30)
            OR COALESCE(btrim(i.mail), '') = '')
    RETURNING i.user_id;

  -- Destinataires des envois du mailing de plus de 2 ans
  DELETE FROM public.mailing_destinataires d USING public.mailing_envois e
   WHERE d.envoi_id = e.id AND e.created_at < now() - interval '2 years';
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.purger_donnees_usagers() FROM PUBLIC, anon, authenticated;

COMMIT;
