-- ════════════════════════════════════════════════════════════════════════
-- Documents utiles (Événements › Règlement et liens utiles)
-- Plusieurs documents (PDF, JPEG, PNG, WebP) déposés par les responsables (droit « reglement_liens »),
-- chacun avec un nom, une description et un ordre. Chaque document est visible :
--   - par les usagers connectés (case Infos de leur espace) ;
--   - et, s'il est coché « aussi sans compte » (colonne public), sur la page de connexion et le formulaire d'inscription.
-- Les fichiers vont dans l'espace « documents » (déjà public, comme le règlement) : n'y mettre rien de personnel.
-- À lancer une fois : Supabase › SQL Editor › New query › coller › Run.
-- ════════════════════════════════════════════════════════════════════════

-- 1. L'espace « documents » accepte aussi les images (10 Mo au plus par fichier, inchangé)
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'documents';

-- 2. Liste des documents
CREATE TABLE IF NOT EXISTS public.documents_utiles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titre        text NOT NULL CHECK (length(trim(titre)) BETWEEN 1 AND 80),
  description  text NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  chemin       text NOT NULL,
  nom_fichier  text NOT NULL DEFAULT '',
  type_mime    text NOT NULL DEFAULT 'application/pdf'
               CHECK (type_mime IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  public       boolean NOT NULL DEFAULT false,
  ordre        int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.documents_utiles ENABLE ROW LEVEL SECURITY;

-- Sans compte : seulement les documents cochés « aussi sans compte » ; connecté : tous
DROP POLICY IF EXISTS "documents_utiles_lecture_anon" ON public.documents_utiles;
CREATE POLICY "documents_utiles_lecture_anon" ON public.documents_utiles FOR SELECT TO anon USING (public);
DROP POLICY IF EXISTS "documents_utiles_lecture" ON public.documents_utiles;
CREATE POLICY "documents_utiles_lecture" ON public.documents_utiles FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "documents_utiles_ecriture" ON public.documents_utiles;
CREATE POLICY "documents_utiles_ecriture" ON public.documents_utiles FOR ALL TO authenticated
  USING (public.auth_droit('reglement_liens')) WITH CHECK (public.auth_droit('reglement_liens'));

-- Vérification : la table, ses 3 règles et les types acceptés
SELECT 'documents_utiles' AS quoi, count(*)::text AS valeur FROM pg_policies WHERE tablename = 'documents_utiles'
UNION ALL
SELECT 'types acceptés', array_to_string(allowed_mime_types, ', ') FROM storage.buckets WHERE id = 'documents';
