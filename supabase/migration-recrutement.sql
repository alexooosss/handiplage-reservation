-- ════════════════════════════════════════════════════════════════════════
-- Migration : dossier de recrutement des handiplagistes
-- Voir docs/superpowers/specs/2026-11-30-fusion-planning-design.md (« Dossier de recrutement »)
--
-- À exécuter UNE FOIS dans Supabase (projet Réservation) → SQL Editor → New query → Run.
-- Peut être relancé sans risque. Prérequis : migration-fusion-planning.sql.
--
-- Parcours :
--   1. Le responsable administratif invite une recrue (fonction serveur inviter-recrue) :
--      une ligne « recrues » est créée et un compte au rôle provisoire « recrue ».
--   2. La recrue remplit son dossier (recrutement.html) et dépose ses documents
--      dans l'espace de fichiers privé « recrutement ».
--   3. Le responsable vérifie chaque document, puis valide le dossier (valider_recrue) :
--      le compte passe « agent » (handiplagiste), relié à sa personne dans le Planning.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ────────────────────────────────────────────────────────────────────────
-- 1. Identité de la recrue dans le jeton de connexion
-- ────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.auth_recrue_id()
RETURNS uuid AS $$
  SELECT NULLIF(auth.jwt() -> 'app_metadata' ->> 'recrue_id', '')::uuid
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- ────────────────────────────────────────────────────────────────────────
-- 2. Les dossiers
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.recrues (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Saisi par le responsable à l'invitation
  prenom             text NOT NULL,
  nom                text NOT NULL,
  email              text NOT NULL,
  fonction           text NOT NULL DEFAULT 'agent' CHECK (fonction IN ('agent', 'chef', 'adm')),
  mois               text[] NOT NULL DEFAULT '{}',          -- mois du contrat, ex. {2026-06,2026-07}
  saison             int  NOT NULL DEFAULT extract(year FROM now())::int,
  statut             text NOT NULL DEFAULT 'invite'
                       CHECK (statut IN ('invite', 'en_cours', 'envoye', 'valide')),
  -- 1. Coordonnées
  date_naissance     date,
  telephone          text,
  adresse            text,
  code_postal        text,
  ville              text,
  -- 2. Personne à prévenir
  urgence_nom        text,
  urgence_lien       text,
  urgence_tel        text,
  -- 3. Tenue
  tshirt_taille      text CHECK (tshirt_taille IS NULL OR tshirt_taille IN ('S', 'M', 'L', 'XL', 'XXL')),
  tshirt_coton       int  CHECK (tshirt_coton  IS NULL OR tshirt_coton  BETWEEN 0 AND 5),
  tshirt_antiuv      int  CHECK (tshirt_antiuv IS NULL OR tshirt_antiuv BETWEEN 0 AND 5),
  short_taille       text CHECK (short_taille IS NULL OR short_taille IN ('S', 'M', 'L', 'XL', 'XXL')),
  tour_tete          text CHECK (tour_tete IS NULL OR tour_tete IN ('S/M', 'L/XL')),
  pointure           int  CHECK (pointure IS NULL OR pointure BETWEEN 36 AND 45),
  -- 4. PSC1
  psc1_possede       boolean,
  psc1_date          date,
  -- Réservé au responsable administratif
  visite_medicale    date,
  formation_handiplagiste boolean NOT NULL DEFAULT false,
  formation_psc1     boolean NOT NULL DEFAULT false,
  note_interne       text,
  -- Dates
  created_at         timestamptz NOT NULL DEFAULT now(),
  envoye_at          timestamptz,
  valide_at          timestamptz,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tshirts_cinq CHECK (tshirt_coton IS NULL OR tshirt_antiuv IS NULL OR tshirt_coton + tshirt_antiuv = 5)
);
CREATE INDEX IF NOT EXISTS idx_recrues_saison ON public.recrues(saison);

ALTER TABLE public.recrues ENABLE ROW LEVEL SECURITY;

-- Lecture : la recrue lit son dossier ; l'équipe administrative lit tous les dossiers
-- (téléphone et personne à prévenir servent à l'administratif plage en cas d'absence ou d'accident)
DROP POLICY IF EXISTS "recrues_lecture" ON public.recrues;
CREATE POLICY "recrues_lecture" ON public.recrues
  FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff' OR (public.auth_user_role() = 'recrue' AND id = public.auth_recrue_id()));

-- Modification : la recrue modifie son dossier tant qu'il n'est pas validé ; le responsable, tout
DROP POLICY IF EXISTS "recrues_modif_recrue" ON public.recrues;
CREATE POLICY "recrues_modif_recrue" ON public.recrues
  FOR UPDATE TO authenticated
  USING (public.auth_user_role() = 'recrue' AND id = public.auth_recrue_id() AND statut <> 'valide')
  WITH CHECK (public.auth_user_role() = 'recrue' AND id = public.auth_recrue_id() AND statut IN ('en_cours', 'envoye'));
DROP POLICY IF EXISTS "recrues_responsable" ON public.recrues;
CREATE POLICY "recrues_responsable" ON public.recrues
  FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- Garde-fou : une recrue ne peut pas toucher aux champs du responsable (identité de l'invitation,
-- visite médicale, formations, note interne, validation)
CREATE OR REPLACE FUNCTION public.proteger_champs_recrue()
RETURNS trigger AS $$
BEGIN
  IF NOT public.auth_est_responsable() THEN
    NEW.user_id := OLD.user_id;   NEW.email := OLD.email;       NEW.fonction := OLD.fonction;
    NEW.mois := OLD.mois;         NEW.saison := OLD.saison;     NEW.visite_medicale := OLD.visite_medicale;
    NEW.formation_handiplagiste := OLD.formation_handiplagiste; NEW.formation_psc1 := OLD.formation_psc1;
    NEW.note_interne := OLD.note_interne; NEW.valide_at := OLD.valide_at; NEW.created_at := OLD.created_at;
    IF NEW.statut = 'envoye' AND OLD.statut <> 'envoye' THEN NEW.envoye_at := now(); ELSE NEW.envoye_at := OLD.envoye_at; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_proteger_champs_recrue ON public.recrues;
CREATE TRIGGER trg_proteger_champs_recrue
  BEFORE UPDATE ON public.recrues
  FOR EACH ROW EXECUTE FUNCTION public.proteger_champs_recrue();

-- ────────────────────────────────────────────────────────────────────────
-- 3. Les documents (fichiers dans l'espace privé « recrutement », dossier = id de la recrue)
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.recrue_documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recrue_id    uuid NOT NULL REFERENCES public.recrues(id) ON DELETE CASCADE,
  type         text NOT NULL CHECK (type IN ('vitale', 'rib', 'cni', 'photo', 'jdc', 'psc1', 'non_condamnation', 'personne_prevenir')),
  chemin       text NOT NULL,                      -- chemin dans l'espace « recrutement »
  nom_fichier  text NOT NULL DEFAULT '',
  statut       text NOT NULL DEFAULT 'a_verifier' CHECK (statut IN ('a_verifier', 'valide', 'refuse')),
  motif_refus  text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  verifie_at   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_recrue_documents_recrue ON public.recrue_documents(recrue_id);

ALTER TABLE public.recrue_documents ENABLE ROW LEVEL SECURITY;

-- Documents : la recrue (les siens) et le responsable administratif uniquement
DROP POLICY IF EXISTS "documents_lecture" ON public.recrue_documents;
CREATE POLICY "documents_lecture" ON public.recrue_documents
  FOR SELECT TO authenticated
  USING (public.auth_est_responsable() OR (public.auth_user_role() = 'recrue' AND recrue_id = public.auth_recrue_id()));

DROP POLICY IF EXISTS "documents_depot_recrue" ON public.recrue_documents;
CREATE POLICY "documents_depot_recrue" ON public.recrue_documents
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_user_role() = 'recrue' AND recrue_id = public.auth_recrue_id()
              AND statut = 'a_verifier' AND motif_refus = '' AND chemin LIKE recrue_id::text || '/%');

-- La recrue peut retirer un document pas encore validé (pour le remplacer)
DROP POLICY IF EXISTS "documents_retrait_recrue" ON public.recrue_documents;
CREATE POLICY "documents_retrait_recrue" ON public.recrue_documents
  FOR DELETE TO authenticated
  USING (public.auth_user_role() = 'recrue' AND recrue_id = public.auth_recrue_id() AND statut <> 'valide');

DROP POLICY IF EXISTS "documents_responsable" ON public.recrue_documents;
CREATE POLICY "documents_responsable" ON public.recrue_documents
  FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- Espace de fichiers privé (pas d'adresse publique ; lien temporaire pour le responsable)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('recrutement', 'recrutement', false, 10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'];

DROP POLICY IF EXISTS "recrutement_fichiers_lecture" ON storage.objects;
CREATE POLICY "recrutement_fichiers_lecture" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'recrutement' AND (public.auth_est_responsable()
         OR (public.auth_user_role() = 'recrue' AND (storage.foldername(name))[1] = public.auth_recrue_id()::text)));
DROP POLICY IF EXISTS "recrutement_fichiers_depot" ON storage.objects;
CREATE POLICY "recrutement_fichiers_depot" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'recrutement' AND public.auth_user_role() = 'recrue'
              AND (storage.foldername(name))[1] = public.auth_recrue_id()::text);
-- Le service de fichiers de Supabase traite un dépôt comme « créer ou remplacer » : il lui faut aussi
-- une règle de modification (sinon : « new row violates row-level security policy »), limitée au même dossier
DROP POLICY IF EXISTS "recrutement_fichiers_modif" ON storage.objects;
CREATE POLICY "recrutement_fichiers_modif" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'recrutement' AND (public.auth_est_responsable()
         OR (public.auth_user_role() = 'recrue' AND (storage.foldername(name))[1] = public.auth_recrue_id()::text)))
  WITH CHECK (bucket_id = 'recrutement' AND (public.auth_est_responsable()
         OR (public.auth_user_role() = 'recrue' AND (storage.foldername(name))[1] = public.auth_recrue_id()::text)));
DROP POLICY IF EXISTS "recrutement_fichiers_retrait" ON storage.objects;
CREATE POLICY "recrutement_fichiers_retrait" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'recrutement' AND (public.auth_est_responsable()
         OR (public.auth_user_role() = 'recrue' AND (storage.foldername(name))[1] = public.auth_recrue_id()::text)));

-- ────────────────────────────────────────────────────────────────────────
-- 4. Réglages de la saison (dates limites, formations) : lus par les recrues,
--    modifiés par le responsable administratif
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.recrutement_config (
  id                  int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  limite_tenue        date,
  limite_documents    date,
  telephone_service   text NOT NULL DEFAULT '04 92 91 38 39',
  email_service       text NOT NULL DEFAULT 'accueil.autonomie@ccas-antibes.fr',
  formation_handiplagiste text NOT NULL DEFAULT '',   -- ex. « Jeudi 11 juin 2026, 8h30–17h, base nautique… »
  psc1_recyclage      text NOT NULL DEFAULT '',
  psc1_initiale       text NOT NULL DEFAULT ''
);
INSERT INTO public.recrutement_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.recrutement_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "recrutement_config_lecture" ON public.recrutement_config;
CREATE POLICY "recrutement_config_lecture" ON public.recrutement_config
  FOR SELECT TO authenticated
  USING (public.auth_user_role() IN ('staff', 'recrue'));
DROP POLICY IF EXISTS "recrutement_config_responsable" ON public.recrutement_config;
CREATE POLICY "recrutement_config_responsable" ON public.recrutement_config
  FOR UPDATE TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- ────────────────────────────────────────────────────────────────────────
-- 5. Validation du dossier : le compte « recrue » devient « agent » (handiplagiste),
--    relié à sa personne du Planning (p_pkey = « prénom|nom » normalisé par le Planning)
-- ────────────────────────────────────────────────────────────────────────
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
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.valider_recrue(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_recrue(uuid, text) TO authenticated;

COMMIT;

-- ════════════════════════════════════════════════════════════════════════
-- 6. VÉRIFICATIONS
-- ════════════════════════════════════════════════════════════════════════
SELECT tablename, policyname, cmd FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN ('recrues', 'recrue_documents', 'recrutement_config'))
   OR (schemaname = 'storage' AND policyname LIKE 'recrutement_%')
ORDER BY schemaname, tablename, policyname;

SELECT id, public, file_size_limit FROM storage.buckets WHERE id = 'recrutement';
