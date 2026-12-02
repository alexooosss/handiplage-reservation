-- ════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles demandes du CCAS, lot 3 « comptes et profils » (docs/demandes-decembre-2026.md)
--   Profils nommés (table « profils ») : un nom et une liste de droits à cocher. Chaque compte de l'équipe
--   reçoit un profil ; ses droits sont recopiés dans son compte (app_metadata.droits) et lus par auth_droit().
--   « Responsable » (tous les droits) et « Compte commun » (Réservations) sont créés d'office.
--   Droits : reservations, plans, levee_suspension, evenements, reglement_liens, export_adresses,
--            planning_voir, planning_modifier, recrutement, reglages, mailing, comptes.
--   Un compte retiré (rôle « retire ») n'a plus accès à rien (il est aussi bloqué à la connexion).
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Profils
CREATE TABLE IF NOT EXISTS public.profils (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom         text NOT NULL UNIQUE CHECK (length(trim(nom)) BETWEEN 1 AND 60),
  droits      text[] NOT NULL DEFAULT '{}',
  systeme     text UNIQUE,                 -- 'responsable' / 'commun' : profils de départ (non supprimables)
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profils ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profils_lecture" ON public.profils;
CREATE POLICY "profils_lecture" ON public.profils FOR SELECT TO authenticated USING (public.auth_user_role() = 'staff');
-- Écriture : uniquement par la fonction serveur « courriel » (elle met aussi à jour les comptes concernés)

INSERT INTO public.profils (nom, droits, systeme) VALUES
  ('Responsable', ARRAY['reservations','plans','levee_suspension','evenements','reglement_liens','export_adresses',
                        'planning_voir','planning_modifier','recrutement','reglages','mailing','comptes'], 'responsable'),
  ('Compte commun', ARRAY['reservations'], 'commun')
ON CONFLICT (systeme) DO NOTHING;

-- 2. Droits du compte connecté
--    Comptes déjà profilés : leur liste de droits. Anciens comptes sans profil : « responsable » = tous les droits,
--    sinon Réservations seulement.
CREATE OR REPLACE FUNCTION public.auth_droit(p_droit text)
RETURNS boolean AS $$
  SELECT COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'staff'
     AND CASE WHEN (auth.jwt() -> 'app_metadata') ? 'droits'
              THEN (auth.jwt() -> 'app_metadata' -> 'droits') ? p_droit
              ELSE COALESCE((auth.jwt() -> 'app_metadata' ->> 'responsable')::boolean, false) OR p_droit = 'reservations' END
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
GRANT EXECUTE ON FUNCTION public.auth_droit(text) TO authenticated;

-- « Responsable » au sens des anciennes règles (planning, recrutement, réglages, sauvegardes…) :
-- un compte qui a au moins un droit de gestion du Planning
CREATE OR REPLACE FUNCTION public.auth_est_responsable()
RETURNS boolean AS $$
  SELECT public.auth_droit('planning_modifier') OR public.auth_droit('recrutement') OR public.auth_droit('reglages')
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- 3. Comptes existants : profil Responsable ou Compte commun selon l'ancien réglage
UPDATE auth.users u SET raw_app_meta_data = COALESCE(u.raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('profil', p.id, 'droits', to_jsonb(p.droits), 'responsable', p.systeme = 'responsable')
FROM public.profils p
WHERE u.raw_app_meta_data ->> 'role' = 'staff' AND NOT (u.raw_app_meta_data ? 'profil')
  AND p.systeme = CASE WHEN COALESCE((u.raw_app_meta_data ->> 'responsable')::boolean, false) THEN 'responsable' ELSE 'commun' END;

-- 4. Règles par droit
-- Planning publié : droit « voir le Planning » (ou gestion), et les handiplagistes
DROP POLICY IF EXISTS "planning_publie_lecture" ON public.planning_publie;
CREATE POLICY "planning_publie_lecture" ON public.planning_publie FOR SELECT TO authenticated
  USING (public.auth_droit('planning_voir') OR public.auth_est_responsable() OR public.auth_user_role() = 'agent');
-- Demandes des handiplagistes : gestion du Planning, et chacun les siennes
DROP POLICY IF EXISTS "demandes_lecture" ON public.planning_demandes;
CREATE POLICY "demandes_lecture" ON public.planning_demandes FOR SELECT TO authenticated
  USING (public.auth_est_responsable()
         OR (public.auth_user_role() = 'agent' AND (de_uid = auth.uid() OR (de_uid IS NULL AND de_pkey = public.auth_pkey()))));
-- Dossiers de recrutement : droit « recrutement » (ou gestion), et la recrue pour le sien
DROP POLICY IF EXISTS "recrues_lecture" ON public.recrues;
CREATE POLICY "recrues_lecture" ON public.recrues FOR SELECT TO authenticated
  USING (public.auth_est_responsable() OR (public.auth_user_role() = 'recrue' AND id = public.auth_recrue_id()));
-- Plans de la plage et places
DROP POLICY IF EXISTS "plans_responsable_ecriture" ON public.plans;
CREATE POLICY "plans_responsable_ecriture" ON public.plans FOR ALL TO authenticated
  USING (public.auth_droit('plans')) WITH CHECK (public.auth_droit('plans'));
DROP POLICY IF EXISTS "plans_prog_responsable_ecriture" ON public.plans_programmation;
CREATE POLICY "plans_prog_responsable_ecriture" ON public.plans_programmation FOR ALL TO authenticated
  USING (public.auth_droit('plans')) WITH CHECK (public.auth_droit('plans'));
DROP POLICY IF EXISTS "capacites_responsable_ecriture" ON public.capacites;
CREATE POLICY "capacites_responsable_ecriture" ON public.capacites FOR ALL TO authenticated
  USING (public.auth_droit('plans')) WITH CHECK (public.auth_droit('plans'));
-- Événements
DROP POLICY IF EXISTS "evenements_ecriture" ON public.evenements;
CREATE POLICY "evenements_ecriture" ON public.evenements FOR ALL TO authenticated
  USING (public.auth_droit('evenements')) WITH CHECK (public.auth_droit('evenements'));
DROP POLICY IF EXISTS "evt_creneaux_ecriture" ON public.evenement_creneaux;
CREATE POLICY "evt_creneaux_ecriture" ON public.evenement_creneaux FOR ALL TO authenticated
  USING (public.auth_droit('evenements')) WITH CHECK (public.auth_droit('evenements'));
DROP POLICY IF EXISTS "evt_insc_responsables" ON public.evenement_inscriptions;
CREATE POLICY "evt_insc_responsables" ON public.evenement_inscriptions FOR UPDATE TO authenticated
  USING (public.auth_droit('evenements')) WITH CHECK (public.auth_droit('evenements'));
-- Règlement et liens utiles
DROP POLICY IF EXISTS "documents_publics_ecriture" ON public.documents_publics;
CREATE POLICY "documents_publics_ecriture" ON public.documents_publics FOR ALL TO authenticated
  USING (public.auth_droit('reglement_liens')) WITH CHECK (public.auth_droit('reglement_liens'));
DROP POLICY IF EXISTS "liens_utiles_ecriture" ON public.liens_utiles;
CREATE POLICY "liens_utiles_ecriture" ON public.liens_utiles FOR ALL TO authenticated
  USING (public.auth_droit('reglement_liens')) WITH CHECK (public.auth_droit('reglement_liens'));
DROP POLICY IF EXISTS "documents_depot" ON storage.objects;
CREATE POLICY "documents_depot" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND public.auth_droit('reglement_liens'));
DROP POLICY IF EXISTS "documents_modif" ON storage.objects;
CREATE POLICY "documents_modif" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'documents' AND public.auth_droit('reglement_liens')) WITH CHECK (bucket_id = 'documents' AND public.auth_droit('reglement_liens'));
DROP POLICY IF EXISTS "documents_retrait" ON storage.objects;
CREATE POLICY "documents_retrait" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND public.auth_droit('reglement_liens'));

COMMIT;

-- ── Vérification : les comptes de l'équipe et leur profil ──
SELECT u.email, u.raw_app_meta_data ->> 'role' AS role, p.nom AS profil
FROM auth.users u LEFT JOIN public.profils p ON p.id::text = u.raw_app_meta_data ->> 'profil'
WHERE u.raw_app_meta_data ->> 'role' IN ('staff', 'retire') ORDER BY 3, 1;
