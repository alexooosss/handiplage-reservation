-- Planning : événements de l'équipe (formations, réunions, visites…) avec brouillon et publication,
-- comme les événements du site Réservations.
--   · brouillon : visible des seuls responsables (droit « planning_modifier ») ;
--   · publié : visible des handiplagistes (filtrés ensuite selon « concernés ») et des comptes en lecture ;
--   · annulé : reste affiché, barré, jusqu'à sa date.
-- Les événements déjà saisis dans le Planning sont repris automatiquement (comme publiés) à la première
-- ouverture de la page par un responsable.
-- À exécuter une fois dans Supabase › SQL Editor. Ré-exécutable sans risque.

CREATE TABLE IF NOT EXISTS public.planning_evenements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  espace      text NOT NULL DEFAULT 'reel' CHECK (espace IN ('reel', 'test')),
  titre       text NOT NULL DEFAULT '' CHECK (length(titre) <= 120),
  dk          date NOT NULL,
  debut       text NOT NULL DEFAULT '09:00' CHECK (debut ~ '^\d{2}:\d{2}$'),
  fin         text CHECK (fin IS NULL OR fin ~ '^\d{2}:\d{2}$'),
  lieu        text NOT NULL DEFAULT '' CHECK (length(lieu) <= 120),
  consignes   text NOT NULL DEFAULT '' CHECK (length(consignes) <= 2000),
  mot_grille  text NOT NULL DEFAULT '' CHECK (length(mot_grille) <= 14),
  concernes   text NOT NULL DEFAULT 'tous' CHECK (concernes IN ('tous', 'jour')),
  statut      text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'publie', 'annule')),
  publie_at   timestamptz,
  modifie_at  timestamptz,       -- dernière modification importante après publication (« Modifié »)
  annule_at   timestamptz,
  cree_par    text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_planning_evenements_dk ON public.planning_evenements (espace, dk);
ALTER TABLE public.planning_evenements ENABLE ROW LEVEL SECURITY;

-- Lecture : tout pour les responsables du planning ; publiés et annulés pour les handiplagistes et la lecture seule
DROP POLICY IF EXISTS "planning_evt_lecture" ON public.planning_evenements;
CREATE POLICY "planning_evt_lecture" ON public.planning_evenements
  FOR SELECT TO authenticated
  USING (public.auth_droit('planning_modifier')
         OR (statut <> 'brouillon'
             AND (public.auth_user_role() = 'agent' OR public.auth_droit('planning_voir') OR public.auth_est_responsable())));

-- Création, modification, suppression : responsables du planning
DROP POLICY IF EXISTS "planning_evt_gestion" ON public.planning_evenements;
CREATE POLICY "planning_evt_gestion" ON public.planning_evenements
  FOR ALL TO authenticated
  USING (public.auth_droit('planning_modifier'))
  WITH CHECK (public.auth_droit('planning_modifier'));

-- Mises à jour en direct (espace des handiplagistes et Planning des responsables)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'planning_evenements') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.planning_evenements;
  END IF;
END $$;
