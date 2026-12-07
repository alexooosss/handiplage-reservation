-- ════════════════════════════════════════════════════════════════════════
-- Migration : garder la place d'une personne partie quand sa place est reprise
--   Une seule ligne par place et par créneau (contrainte en base) : quand on pose quelqu'un sur la
--   place d'une personne partie, sa ligne quitte la place. Cette colonne garde le numéro de la place
--   qu'elle occupait, pour l'onglet Plage (« Partis »), l'historique du jour et les listes du créneau.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS ancienne_place text;

-- ── Vérification (doit renvoyer 1 ligne : ancienne_place) ──
SELECT column_name FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'reservations' AND column_name = 'ancienne_place';
