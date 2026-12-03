-- ════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles demandes du CCAS, lot 4 « commande des tenues » (docs/demandes-decembre-2026.md)
--   - Liste d'articles réglable (nom, quantité par personne, sorte de taille, actif). Les 4 articles d'origine
--     (t-shirts, shorts, casquettes ou bobs, chaussures) gardent leurs colonnes dans « recrues » ; les articles
--     ajoutés rangent leurs tailles dans recrues.tenues (jsonb : { "<id article>": "<taille>" }).
--   - Quantités 2027 : 5 t-shirts (coton / anti-UV au choix), 3 shorts de bain, 2 casquettes ou bobs, 1 paire de chaussures.
--   - Personnes ajoutées à la main (responsables, remplaçants…) et ajustements de la commande (réserve, stock).
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Articles
CREATE TABLE IF NOT EXISTS public.tenues_articles (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle        text UNIQUE CHECK (cle IS NULL OR cle IN ('tshirt', 'short', 'tete', 'chaussures')),   -- articles d'origine
  nom        text NOT NULL CHECK (length(trim(nom)) BETWEEN 1 AND 60),
  quantite   int  NOT NULL DEFAULT 1 CHECK (quantite BETWEEN 1 AND 20),
  taille     text NOT NULL DEFAULT 'vetement' CHECK (taille IN ('vetement', 'tete', 'pointure', 'aucune')),
  actif      boolean NOT NULL DEFAULT true,
  ordre      int  NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tenues_articles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenues_articles_lecture" ON public.tenues_articles;
CREATE POLICY "tenues_articles_lecture" ON public.tenues_articles FOR SELECT TO authenticated
  USING (public.auth_user_role() IN ('staff', 'recrue'));
-- Écriture : droit « recrutement ». Les 4 articles d'origine ne se créent ni ne se suppriment (ils peuvent être désactivés)
DROP POLICY IF EXISTS "tenues_articles_ecriture" ON public.tenues_articles;
DROP POLICY IF EXISTS "tenues_articles_ajout" ON public.tenues_articles;
CREATE POLICY "tenues_articles_ajout" ON public.tenues_articles FOR INSERT TO authenticated
  WITH CHECK (public.auth_droit('recrutement') AND cle IS NULL);
DROP POLICY IF EXISTS "tenues_articles_modif" ON public.tenues_articles;
CREATE POLICY "tenues_articles_modif" ON public.tenues_articles FOR UPDATE TO authenticated
  USING (public.auth_droit('recrutement')) WITH CHECK (public.auth_droit('recrutement'));
DROP POLICY IF EXISTS "tenues_articles_retrait" ON public.tenues_articles;
CREATE POLICY "tenues_articles_retrait" ON public.tenues_articles FOR DELETE TO authenticated
  USING (public.auth_droit('recrutement') AND cle IS NULL);

INSERT INTO public.tenues_articles (cle, nom, quantite, taille, ordre) VALUES
  ('tshirt', 'T-shirts', 5, 'vetement', 1),
  ('short', 'Shorts de bain', 3, 'vetement', 2),
  ('tete', 'Casquettes ou bobs', 2, 'tete', 3),
  ('chaussures', 'Chaussures de plage', 1, 'pointure', 4)
ON CONFLICT (cle) DO NOTHING;

-- 2. Fiche des recrues : tailles des articles ajoutés ; le nombre de t-shirts n'est plus fixé à 5
ALTER TABLE public.recrues ADD COLUMN IF NOT EXISTS tenues jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS tshirts_cinq;
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS recrues_tshirt_coton_check;
ALTER TABLE public.recrues DROP CONSTRAINT IF EXISTS recrues_tshirt_antiuv_check;
ALTER TABLE public.recrues ADD CONSTRAINT recrues_tshirt_coton_check CHECK (tshirt_coton IS NULL OR tshirt_coton BETWEEN 0 AND 20);
ALTER TABLE public.recrues ADD CONSTRAINT recrues_tshirt_antiuv_check CHECK (tshirt_antiuv IS NULL OR tshirt_antiuv BETWEEN 0 AND 20);

-- 3. Personnes ajoutées à la main pour la commande (responsables, remplaçants, stagiaires…)
--    tailles : { "<id article>": "<taille>", "tshirt_coton": n, "tshirt_antiuv": n }
CREATE TABLE IF NOT EXISTS public.tenues_personnes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  saison     int  NOT NULL,
  prenom     text NOT NULL DEFAULT '',
  nom        text NOT NULL DEFAULT '',
  fonction   text NOT NULL DEFAULT '',
  tailles    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tenues_personnes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenues_personnes_equipe" ON public.tenues_personnes;
CREATE POLICY "tenues_personnes_equipe" ON public.tenues_personnes FOR ALL TO authenticated
  USING (public.auth_droit('recrutement')) WITH CHECK (public.auth_droit('recrutement'));

-- 4. Ajustements de la commande : « +3 t-shirts M de réserve », « −2 shorts L déjà en stock »
CREATE TABLE IF NOT EXISTS public.tenues_ajustements (
  saison     int  NOT NULL,
  article_id uuid NOT NULL REFERENCES public.tenues_articles(id) ON DELETE CASCADE,
  taille     text NOT NULL DEFAULT '',
  variante   text NOT NULL DEFAULT '',
  delta      int  NOT NULL DEFAULT 0 CHECK (delta BETWEEN -999 AND 999),
  note       text NOT NULL DEFAULT '',
  PRIMARY KEY (saison, article_id, taille, variante)
);
ALTER TABLE public.tenues_ajustements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenues_ajustements_equipe" ON public.tenues_ajustements;
CREATE POLICY "tenues_ajustements_equipe" ON public.tenues_ajustements FOR ALL TO authenticated
  USING (public.auth_droit('recrutement')) WITH CHECK (public.auth_droit('recrutement'));

COMMIT;

-- ── Vérification (doit renvoyer les 4 articles d'origine) ──
SELECT nom, quantite, taille FROM public.tenues_articles ORDER BY ordre;
