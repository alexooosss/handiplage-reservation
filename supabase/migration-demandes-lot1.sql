-- ════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles demandes du CCAS, lot 1 (docs/demandes-decembre-2026.md)
--   1. Adresses postales des usagers effacées (on garde code postal, ville, pays)
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Adresse postale : plus demandée, et effacée des fiches existantes (minimisation RGPD)
UPDATE public.inscriptions SET metadata = metadata - 'adresse' WHERE metadata ? 'adresse';

COMMIT;
