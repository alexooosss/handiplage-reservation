-- ════════════════════════════════════════════════════════════════════════
-- Migration : tenues, suite (docs/demandes-decembre-2026.md)
--   Liste des tailles modifiable pour chaque article (ex. XS à 3XL, pointures 35 à 48, « 39/40 »…).
--   Les colonnes d'origine des recrues acceptent désormais toute taille de la liste (plus de S à XXL imposé),
--   et la pointure devient du texte.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run, APRÈS migration-demandes-lot4.sql.
-- Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Tailles proposées pour chaque article (vide : liste par défaut de sa sorte de taille)
ALTER TABLE public.tenues_articles ADD COLUMN IF NOT EXISTS tailles text[] NOT NULL DEFAULT '{}';
UPDATE public.tenues_articles SET tailles = CASE taille
    WHEN 'vetement' THEN ARRAY['S', 'M', 'L', 'XL', 'XXL']
    WHEN 'tete'     THEN ARRAY['S/M', 'L/XL']
    WHEN 'pointure' THEN ARRAY['36', '37', '38', '39', '40', '41', '42', '43', '44', '45']
    ELSE '{}' END
WHERE tailles = '{}';

-- 2. Fiche des recrues : plus de liste de tailles imposée par la base
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS recrues_tshirt_taille_check;
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS recrues_short_taille_check;
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS recrues_tour_tete_check;
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS recrues_pointure_check;
ALTER TABLE public.recrues ALTER COLUMN pointure TYPE text USING pointure::text;
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS recrues_tailles_longueur;
ALTER TABLE public.recrues ADD CONSTRAINT recrues_tailles_longueur CHECK (
  coalesce(length(tshirt_taille), 0) <= 12 AND coalesce(length(short_taille), 0) <= 12
  AND coalesce(length(tour_tete), 0) <= 12 AND coalesce(length(pointure), 0) <= 12);

COMMIT;

-- ── Vérification : les articles et leurs tailles ──
SELECT nom, quantite, array_to_string(tailles, ' · ') AS tailles FROM public.tenues_articles ORDER BY ordre;
