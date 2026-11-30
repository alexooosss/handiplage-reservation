-- ════════════════════════════════════════════════════════════════════════
-- Migration : fusion Réservation + Planning (une base, une connexion, quatre rôles)
-- Voir docs/superpowers/specs/2026-11-30-fusion-planning-design.md
--
-- À exécuter UNE FOIS dans Supabase (projet Réservation) → SQL Editor → New query → Run.
-- Peut être relancé sans risque.
-- Prérequis : migration-roles.sql, migration-capacites.sql, migration-fermetures.sql.
--
-- Rôles (app_metadata) :
--   staff + responsable = true   → Responsable administratif : tout
--   staff + responsable = false  → Administratif plage : réservation sans plans ni réglage
--                                   des places ; planning en lecture seule
--   agent (+ pkey)               → Handiplagiste : son planning
--   user                         → Usager : son espace usager
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ────────────────────────────────────────────────────────────────────────
-- 1. Rôles : « agent » (handiplagiste), relié à sa personne dans le planning
-- ────────────────────────────────────────────────────────────────────────

-- Personne liée au compte agent : clé « prénom|nom » normalisée, comme dans le Planning (pkey)
CREATE OR REPLACE FUNCTION public.auth_pkey()
RETURNS text AS $$
  SELECT NULLIF(auth.jwt() -> 'app_metadata' ->> 'pkey', '')
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Outil d'administration (SQL Editor uniquement), étendu au rôle agent.
--   SELECT public.definir_role('prenom.nom@exemple.fr', 'staff', true);    -- responsable administratif
--   SELECT public.definir_role('prenom.nom@exemple.fr', 'staff', false);   -- administratif plage
--   SELECT public.definir_role('prenom.nom@exemple.fr', 'agent', false, 'marie|dupont');  -- handiplagiste
--   SELECT public.definir_role('prenom.nom@exemple.fr', 'user');           -- usager
-- La personne doit se reconnecter (ou attendre au plus une heure) pour que ce soit pris en compte.
DROP FUNCTION IF EXISTS public.definir_role(text, text, boolean);
CREATE OR REPLACE FUNCTION public.definir_role(p_email text, p_role text, p_responsable boolean DEFAULT false, p_pkey text DEFAULT NULL)
RETURNS text AS $$
DECLARE n int;
BEGIN
  IF p_role NOT IN ('staff', 'user', 'agent') THEN
    RAISE EXCEPTION 'Rôle inconnu : % (staff, agent ou user)', p_role;
  END IF;
  IF p_role = 'agent' AND COALESCE(p_pkey, '') = '' THEN
    RAISE EXCEPTION 'Un compte agent doit être relié à une personne du planning (ex. ''marie|dupont'')';
  END IF;
  UPDATE auth.users
  SET raw_app_meta_data = (COALESCE(raw_app_meta_data, '{}'::jsonb) - 'pkey')
        || jsonb_build_object('role', p_role, 'responsable', (p_role = 'staff' AND p_responsable))
        || CASE WHEN p_role = 'agent' THEN jsonb_build_object('pkey', lower(trim(p_pkey))) ELSE '{}'::jsonb END
  WHERE lower(email) = lower(p_email);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'Aucun compte avec cet e-mail'; END IF;
  RETURN p_email || ' → ' || p_role
    || CASE WHEN p_role = 'staff' AND p_responsable THEN ' (responsable administratif)'
            WHEN p_role = 'staff' THEN ' (administratif plage)'
            WHEN p_role = 'agent' THEN ' (' || lower(trim(p_pkey)) || ')'
            ELSE '' END;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.definir_role(text, text, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.definir_role(text, text, boolean, text) FROM anon, authenticated;

-- ────────────────────────────────────────────────────────────────────────
-- 2. Planning : l'état complet de la saison (même format que l'ancien projet)
--    Les comptes ne sont PLUS stockés ici (ils sont dans Supabase Auth).
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_state (
  id          text PRIMARY KEY,
  data        jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.planning_state ENABLE ROW LEVEL SECURITY;

-- Lecture : équipe administrative et handiplagistes connectés (jamais les usagers ni les anonymes)
DROP POLICY IF EXISTS "planning_lecture_equipe" ON public.planning_state;
CREATE POLICY "planning_lecture_equipe" ON public.planning_state
  FOR SELECT TO authenticated
  USING (public.auth_user_role() IN ('staff', 'agent'));

-- Écriture : uniquement via save_planning (ci-dessous), réservée au responsable administratif.
-- Aucune politique INSERT / UPDATE / DELETE : l'écriture directe est donc refusée à tous.

-- Enregistrement sans écrasement : n'écrit que si personne n'a enregistré depuis la version lue.
-- Renvoie la nouvelle version (updated_at), ou NULL en cas de conflit.
CREATE OR REPLACE FUNCTION public.save_planning(p_id text, p_expected timestamptz, p_data jsonb)
RETURNS timestamptz AS $$
DECLARE v timestamptz;
BEGIN
  IF NOT public.auth_est_responsable() THEN
    RAISE EXCEPTION 'Seul le responsable administratif peut modifier le planning';
  END IF;
  -- Les comptes et mots de passe ne doivent jamais revenir dans le planning
  p_data := p_data - 'accounts';
  IF p_expected IS NULL THEN
    INSERT INTO public.planning_state (id, data, updated_at) VALUES (p_id, p_data, now())
    ON CONFLICT (id) DO NOTHING
    RETURNING updated_at INTO v;
    RETURN v;
  END IF;
  UPDATE public.planning_state SET data = p_data, updated_at = now()
  WHERE id = p_id AND updated_at = p_expected
  RETURNING updated_at INTO v;
  RETURN v;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.save_planning(text, timestamptz, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_planning(text, timestamptz, jsonb) TO authenticated;

-- Synchronisation en direct entre ordinateurs (Supabase Realtime)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'planning_state') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.planning_state;
  END IF;
END $$;

-- ────────────────────────────────────────────────────────────────────────
-- 3. Demandes des handiplagistes (échange, congé) : table à part, pour qu'un
--    agent puisse envoyer une demande sans pouvoir réécrire tout le planning
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_demandes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  de_pkey     text NOT NULL,                       -- personne qui demande (prénom|nom)
  type        text NOT NULL CHECK (type IN ('swap', 'leave')),
  cible_pkey  text,                                -- collègue visé par un échange
  date        date NOT NULL,
  motif       text NOT NULL DEFAULT '',
  statut      text NOT NULL DEFAULT 'pending' CHECK (statut IN ('pending', 'approved', 'rejected')),
  reponse     text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_planning_demandes_de ON public.planning_demandes(de_pkey);

ALTER TABLE public.planning_demandes ENABLE ROW LEVEL SECURITY;

-- Un agent voit ses propres demandes ; l'équipe administrative les voit toutes
DROP POLICY IF EXISTS "demandes_lecture" ON public.planning_demandes;
CREATE POLICY "demandes_lecture" ON public.planning_demandes
  FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff'
         OR (public.auth_user_role() = 'agent' AND de_pkey = public.auth_pkey()));

-- Un agent crée une demande en son nom, en attente, sans réponse
DROP POLICY IF EXISTS "demandes_creation_agent" ON public.planning_demandes;
CREATE POLICY "demandes_creation_agent" ON public.planning_demandes
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_user_role() = 'agent' AND de_pkey = public.auth_pkey()
              AND statut = 'pending' AND reponse = '');

-- Le responsable administratif peut recopier les demandes de l'ancien planning (reprise unique,
-- faite automatiquement par le site Planning au premier chargement)
DROP POLICY IF EXISTS "demandes_reprise_responsable" ON public.planning_demandes;
CREATE POLICY "demandes_reprise_responsable" ON public.planning_demandes
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_est_responsable());

-- Le responsable administratif traite (accepte / refuse / supprime) les demandes
DROP POLICY IF EXISTS "demandes_traitement_responsable" ON public.planning_demandes;
CREATE POLICY "demandes_traitement_responsable" ON public.planning_demandes
  FOR UPDATE TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());
DROP POLICY IF EXISTS "demandes_suppression_responsable" ON public.planning_demandes;
CREATE POLICY "demandes_suppression_responsable" ON public.planning_demandes
  FOR DELETE TO authenticated
  USING (public.auth_est_responsable());

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'planning_demandes') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.planning_demandes;
  END IF;
END $$;

-- ────────────────────────────────────────────────────────────────────────
-- 4. Réglage des places usagers / groupes : réservé au responsable administratif
--    (l'administratif plage les voit, sans pouvoir les modifier)
-- ────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "capacites_staff_all" ON public.capacites;
DROP POLICY IF EXISTS "capacites_staff_lecture" ON public.capacites;
CREATE POLICY "capacites_staff_lecture" ON public.capacites
  FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "capacites_responsable_ecriture" ON public.capacites;
CREATE POLICY "capacites_responsable_ecriture" ON public.capacites
  FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- ────────────────────────────────────────────────────────────────────────
-- 5. Responsable(s) sur la plage, pour l'espace usager
--    Renvoie uniquement prénom + nom des chef·fes d'équipe présent·es MAINTENANT,
--    et seulement pendant un créneau usager ouvert (rien entre les créneaux,
--    hors saison, ou pendant une fermeture). Les usagers ne lisent jamais le planning.
-- ────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.responsable_sur_la_plage()
RETURNS TABLE (prenom text, nom text) AS $$
DECLARE
  maintenant  timestamp := now() AT TIME ZONE 'Europe/Paris';
  jour        date      := maintenant::date;
  heure       time      := maintenant::time;
  mois        text      := to_char(maintenant, 'YYYY-MM');
  cle_jour    text      := to_char(maintenant, 'YYYY-MM-DD');
  etat        jsonb;
BEGIN
  -- Un créneau usager est-il en cours ?
  IF NOT EXISTS (SELECT 1 FROM public.creneaux c WHERE heure >= c.heure_debut AND heure < c.heure_fin) THEN
    RETURN;
  END IF;
  -- Dans la saison ?
  IF EXISTS (SELECT 1 FROM public.app_config a
             WHERE a.id = 1 AND (jour < a.saison_debut OR jour > a.saison_fin)) THEN
    RETURN;
  END IF;
  -- Plage fermée en ce moment ?
  IF EXISTS (SELECT 1 FROM public.fermetures f
             WHERE f.date = jour AND heure >= f.heure_fermeture
               AND heure < COALESCE(f.heure_reouverture, time '23:59:59')) THEN
    RETURN;
  END IF;

  SELECT ps.data INTO etat FROM public.planning_state ps WHERE ps.id = 'handiplage-antibes';
  IF etat IS NULL THEN RETURN; END IF;

  -- Chef·fes d'équipe du mois dont l'horaire du jour couvre l'heure actuelle.
  -- Horaires (src/data.js du Planning) : M 7h20–13h10, AM 13h10–19h00,
  -- CP (coupé) 7h20–13h10 puis 14h55–19h00.
  RETURN QUERY
  SELECT m ->> 'first', m ->> 'last'
  FROM jsonb_array_elements(COALESCE(etat -> 'monthTeams' -> mois, '[]'::jsonb)) AS m
  WHERE m ->> 'role' = 'chef'
    AND CASE etat -> 'plans' -> mois -> (m ->> 'id') -> cle_jour ->> 'type'
          WHEN 'M'  THEN heure >= time '07:20' AND heure < time '13:10'
          WHEN 'AM' THEN heure >= time '13:10' AND heure < time '19:00'
          WHEN 'CP' THEN (heure >= time '07:20' AND heure < time '13:10')
                      OR (heure >= time '14:55' AND heure < time '19:00')
          ELSE false
        END
  ORDER BY m ->> 'last', m ->> 'first';
END $$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.responsable_sur_la_plage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.responsable_sur_la_plage() TO authenticated;

COMMIT;

-- ════════════════════════════════════════════════════════════════════════
-- 6. VÉRIFICATIONS (le résultat s'affiche sous l'éditeur)
-- ════════════════════════════════════════════════════════════════════════

-- 6a. Comptes de l'équipe et leur rôle
SELECT email,
       raw_app_meta_data ->> 'role'        AS role,
       raw_app_meta_data ->> 'responsable' AS responsable,
       raw_app_meta_data ->> 'pkey'        AS personne,
       last_sign_in_at
FROM auth.users
WHERE raw_app_meta_data ->> 'role' IN ('staff', 'agent')
ORDER BY raw_app_meta_data ->> 'role', email;

-- 6b. Règles d'accès des nouvelles tables (doit lister planning_state, planning_demandes, capacites)
SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('planning_state', 'planning_demandes', 'capacites')
ORDER BY tablename, policyname;
