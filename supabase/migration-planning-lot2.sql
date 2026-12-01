-- ════════════════════════════════════════════════════════════════════════
-- Migration : Planning, lot 2 « Préparer la saison » (feuille de route 2027)
--   • demandes préalables des handiplagistes (indisponibilités, souhaits) avant une
--     date limite fixée pour chaque mois par les responsables
--   • accord de la recrue pour être recontactée (case dans son dossier)
--   • vivier des anciens (données minimales) et réponse à « Souhaitez-vous revenir ? »
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run.
-- Peut être relancé sans risque. Prérequis : migration-planning-lot1.sql, migration-recrutement.sql.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ────────────────────────────────────────────────────────────────────────
-- 1. Demandes préalables (avant la génération d'un mois)
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_souhaits (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  de_uid      uuid NOT NULL DEFAULT auth.uid(),
  de_pkey     text NOT NULL DEFAULT '',
  de_nom      text NOT NULL DEFAULT '',
  mois        text NOT NULL CHECK (mois ~ '^\d{4}-\d{2}$'),
  type        text NOT NULL CHECK (type IN ('absence', 'demi', 'repos', 'pasCoupe', 'recurrent', 'prefere', 'note')),
  params      jsonb NOT NULL DEFAULT '{}'::jsonb,
  motif       text NOT NULL DEFAULT '',
  statut      text NOT NULL DEFAULT 'pending' CHECK (statut IN ('pending', 'accepted', 'rejected')),
  reponse     text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  traite_at   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_planning_souhaits_mois ON public.planning_souhaits(mois);
CREATE INDEX IF NOT EXISTS idx_planning_souhaits_de ON public.planning_souhaits(de_uid);
ALTER TABLE public.planning_souhaits ENABLE ROW LEVEL SECURITY;

-- Date limite du mois (fixée par les responsables dans le Planning) : demandes ouvertes jusqu'à ce jour inclus.
-- Pas de date limite fixée = demandes pas encore ouvertes.
CREATE OR REPLACE FUNCTION public.souhaits_ouverts(p_mois text)
RETURNS boolean AS $$
  SELECT COALESCE((now() AT TIME ZONE 'Europe/Paris')::date <= NULLIF(ps.data -> 'deadlines' ->> p_mois, '')::date, false)
  FROM public.planning_state ps WHERE ps.id = 'handiplage-antibes'
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.souhaits_ouverts(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.souhaits_ouverts(text) TO authenticated;

DROP POLICY IF EXISTS "souhaits_lecture" ON public.planning_souhaits;
CREATE POLICY "souhaits_lecture" ON public.planning_souhaits
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable() OR (public.auth_user_role() = 'agent' AND de_uid = auth.uid()));

DROP POLICY IF EXISTS "souhaits_creation_agent" ON public.planning_souhaits;
CREATE POLICY "souhaits_creation_agent" ON public.planning_souhaits
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_user_role() = 'agent' AND de_uid = auth.uid() AND statut = 'pending' AND reponse = ''
              AND public.souhaits_ouverts(mois));

-- L'agent retire une demande pas encore traitée (et seulement avant la date limite)
DROP POLICY IF EXISTS "souhaits_retrait" ON public.planning_souhaits;
CREATE POLICY "souhaits_retrait" ON public.planning_souhaits
  FOR DELETE TO authenticated
  USING (public.auth_est_responsable()
         OR (public.auth_user_role() = 'agent' AND de_uid = auth.uid() AND statut = 'pending' AND public.souhaits_ouverts(mois)));

DROP POLICY IF EXISTS "souhaits_traitement" ON public.planning_souhaits;
CREATE POLICY "souhaits_traitement" ON public.planning_souhaits
  FOR UPDATE TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'planning_souhaits') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.planning_souhaits;
  END IF;
END $$;

-- ────────────────────────────────────────────────────────────────────────
-- 2. Accord pour être recontacté·e (case du dossier de recrutement)
-- ────────────────────────────────────────────────────────────────────────
ALTER TABLE public.recrues ADD COLUMN IF NOT EXISTS accord_vivier boolean NOT NULL DEFAULT false;

-- ────────────────────────────────────────────────────────────────────────
-- 3. Vivier des anciens : données minimales, sur accord, réservées aux responsables
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.vivier (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prenom           text NOT NULL,
  nom              text NOT NULL,
  email            text NOT NULL,
  telephone        text NOT NULL DEFAULT '',
  postes           text[] NOT NULL DEFAULT '{}',     -- agent, chef, adm
  saisons          int[]  NOT NULL DEFAULT '{}',     -- saisons travaillées
  note             text NOT NULL DEFAULT '',         -- note factuelle du responsable (consultable par la personne)
  accord_at        timestamptz NOT NULL DEFAULT now(),
  relance_statut   text CHECK (relance_statut IN ('en_attente', 'oui', 'pas_cette_annee')),
  relance_saison   int,
  relance_jeton    uuid UNIQUE,
  relance_at       timestamptz,
  reponse_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vivier_email ON public.vivier (lower(email));
ALTER TABLE public.vivier ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vivier_responsables" ON public.vivier;
CREATE POLICY "vivier_responsables" ON public.vivier
  FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- Validation d'un dossier : la personne entre (ou est mise à jour) dans le vivier si elle a donné son accord
CREATE OR REPLACE FUNCTION public.valider_recrue(p_id uuid, p_pkey text)
RETURNS void AS $$
DECLARE r public.recrues;
BEGIN
  IF NOT public.auth_est_responsable() THEN
    RAISE EXCEPTION 'Seul le responsable administratif peut valider un dossier';
  END IF;
  IF COALESCE(p_pkey, '') = '' THEN RAISE EXCEPTION 'Personne du planning manquante'; END IF;
  SELECT * INTO r FROM public.recrues WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dossier introuvable'; END IF;
  UPDATE public.recrues SET statut = 'valide', valide_at = now() WHERE id = p_id;
  IF r.user_id IS NOT NULL THEN
    UPDATE auth.users
    SET raw_app_meta_data = (COALESCE(raw_app_meta_data, '{}'::jsonb) - 'recrue_id')
          || jsonb_build_object('role', 'agent', 'responsable', false, 'pkey', lower(trim(p_pkey)))
    WHERE id = r.user_id;
  END IF;
  IF r.accord_vivier THEN
    INSERT INTO public.vivier (prenom, nom, email, telephone, postes, saisons)
    VALUES (r.prenom, r.nom, lower(r.email), COALESCE(r.telephone, ''), ARRAY[r.fonction], ARRAY[r.saison])
    ON CONFLICT ((lower(email))) DO UPDATE SET
      prenom = EXCLUDED.prenom, nom = EXCLUDED.nom,
      telephone = CASE WHEN EXCLUDED.telephone <> '' THEN EXCLUDED.telephone ELSE public.vivier.telephone END,
      postes = (SELECT array_agg(DISTINCT x) FROM unnest(public.vivier.postes || EXCLUDED.postes) x),
      saisons = (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(public.vivier.saisons || EXCLUDED.saisons) x),
      accord_at = now(),
      relance_statut = NULL, relance_saison = NULL, relance_jeton = NULL;
  END IF;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.valider_recrue(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_recrue(uuid, text) TO authenticated;

-- ────────────────────────────────────────────────────────────────────────
-- 4. « Souhaitez-vous revenir ? » : la personne répond depuis le lien personnel reçu
--    (page reponse-ancien.html, sans connexion). Le jeton est à usage unique pour la saison.
-- ────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.relance_ancien(p_jeton uuid)
RETURNS jsonb AS $$
  SELECT jsonb_build_object('prenom', v.prenom, 'saison', v.relance_saison, 'statut', v.relance_statut)
  FROM public.vivier v WHERE v.relance_jeton = p_jeton
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.repondre_ancien(p_jeton uuid, p_choix text)
RETURNS text AS $$
DECLARE v public.vivier;
BEGIN
  IF p_choix NOT IN ('oui', 'pas_cette_annee', 'ne_plus') THEN RAISE EXCEPTION 'Réponse inconnue'; END IF;
  SELECT * INTO v FROM public.vivier WHERE relance_jeton = p_jeton;
  IF NOT FOUND THEN RETURN 'introuvable'; END IF;
  IF p_choix = 'ne_plus' THEN
    DELETE FROM public.vivier WHERE id = v.id;    -- la personne sort du vivier : plus aucune donnée gardée
  ELSE
    UPDATE public.vivier SET relance_statut = p_choix, reponse_at = now() WHERE id = v.id;
  END IF;
  RETURN p_choix;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.relance_ancien(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.repondre_ancien(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.relance_ancien(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.repondre_ancien(uuid, text) TO anon, authenticated;

COMMIT;

-- Vérification : doit lister les règles de planning_souhaits et de vivier
SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('planning_souhaits', 'vivier')
ORDER BY tablename, policyname;
