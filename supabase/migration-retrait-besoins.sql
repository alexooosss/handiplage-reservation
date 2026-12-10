-- ════════════════════════════════════════════════════════════════════════════
-- Retrait des questions « Besoins d'accompagnement » et « Besoins d'aides
-- techniques » de l'inscription (décision du 2026-12-10).
--
-- Ces réponses sont des données de santé qui ne servaient à rien : on les efface
-- de toutes les fiches (principe de minimisation du RGPD). Les autres
-- informations de la fiche ne sont pas touchées, les justificatifs non plus.
-- Les besoins des groupes (demandes de créneaux) sont gardés : ils ne sont pas ici.
--
-- À exécuter une fois dans Supabase → SQL Editor. Sans risque à relancer.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

UPDATE public.inscriptions
SET metadata = metadata - 'accompagnement' - 'aidesTechniques'
WHERE metadata ?| ARRAY['accompagnement', 'aidesTechniques'];

COMMIT;

-- ── Vérification (doit renvoyer 0) ──
SELECT count(*) AS fiches_avec_besoins
FROM public.inscriptions
WHERE metadata ?| ARRAY['accompagnement', 'aidesTechniques'];
