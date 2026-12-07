-- ════════════════════════════════════════════════════════════════════════
-- Espace groupe : le ou la référent·e met à jour la fiche de sa structure
--   • « Ma structure › Modifier » : nom, type, référent·e, fonction, téléphone, commune, adresse.
--     Enregistré tout de suite ; les responsables (droit « groupes ») reçoivent un e-mail avec les changements.
--   • Changement de l'e-mail de connexion : fait par Supabase avec un lien de confirmation. Une fois confirmé,
--     l'e-mail du ou de la référent·e de la fiche suit, et les responsables sont prévenus.
--   • RGPD : les notes internes de l'équipe sur une structure quittent la fiche (que le groupe peut lire)
--     pour une table réservée à l'équipe (groupes_notes) ; durées de conservation appliquées chaque nuit (point 4).
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → coller → Run
-- (après migration-espace-groupe.sql). Peut être relancé sans risque.
-- Puis redéployer les fonctions « courriel » (nouvelle action « groupe_fiche ») et « taches » (durées de conservation).
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Modification de la fiche par le groupe connecté
CREATE OR REPLACE FUNCTION public.modifier_fiche_groupe(p_nom text, p_type text, p_referent_nom text, p_referent_fonction text,
                                                        p_tel text, p_commune text, p_adresse text)
RETURNS void AS $$
DECLARE
  g uuid := public.auth_groupe_id(); o public.groupes; ch jsonb := '[]'::jsonb;
  nom_ text := btrim(COALESCE(p_nom, '')); type_ text := btrim(COALESCE(p_type, ''));
  ref_ text := btrim(COALESCE(p_referent_nom, '')); fonc_ text := btrim(COALESCE(p_referent_fonction, ''));
  tel_ text := btrim(COALESCE(p_tel, '')); com_ text := btrim(COALESCE(p_commune, '')); adr_ text := btrim(COALESCE(p_adresse, ''));
BEGIN
  IF g IS NULL THEN RAISE EXCEPTION 'Réservé aux comptes des groupes'; END IF;
  SELECT * INTO o FROM public.groupes WHERE id = g FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fiche de la structure introuvable'; END IF;

  IF length(nom_) < 2 OR length(nom_) > 150 THEN RAISE EXCEPTION 'Indiquez le nom de la structure.'; END IF;
  IF type_ NOT IN ('IME', 'ESAT', 'FAM', 'MAS', 'EHPAD', 'Centre hospitalier', 'Association', 'École', 'Autre') THEN
    RAISE EXCEPTION 'Type de structure inconnu.';
  END IF;
  IF length(ref_) < 2 OR length(ref_) > 120 THEN RAISE EXCEPTION 'Indiquez le nom du ou de la référent·e.'; END IF;
  IF tel_ !~ '^[0-9+ .()-]{6,25}$' THEN RAISE EXCEPTION 'Numéro de téléphone invalide.'; END IF;
  IF length(fonc_) > 120 OR length(com_) > 120 OR length(adr_) > 300 THEN RAISE EXCEPTION 'Un des champs est trop long.'; END IF;

  -- Liste des changements (pour l'e-mail aux responsables)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('champ', c.champ, 'avant', c.avant, 'apres', c.apres)), '[]'::jsonb) INTO ch
    FROM (VALUES ('Structure', COALESCE(o.nom, ''), nom_), ('Type', COALESCE(o.type_structure, ''), type_),
                 ('Référent·e', COALESCE(o.referent_nom, ''), ref_), ('Fonction', COALESCE(o.referent_fonction, ''), fonc_),
                 ('Téléphone', COALESCE(o.referent_tel, ''), tel_), ('Commune', COALESCE(o.commune, ''), com_),
                 ('Adresse', COALESCE(o.adresse, ''), adr_)) AS c(champ, avant, apres)
   WHERE c.avant IS DISTINCT FROM c.apres;
  IF jsonb_array_length(ch) = 0 THEN RETURN; END IF;

  UPDATE public.groupes SET nom = nom_, type_structure = type_, referent_nom = ref_, referent_fonction = NULLIF(fonc_, ''),
         referent_tel = tel_, commune = NULLIF(com_, ''), adresse = NULLIF(adr_, '')
   WHERE id = g;
  PERFORM public._groupe_courriel(jsonb_build_object('action', 'groupe_fiche', 'id', g, 'changements', ch));
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.modifier_fiche_groupe(text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.modifier_fiche_groupe(text, text, text, text, text, text, text) TO authenticated;

-- 2. E-mail de connexion changé (après le clic sur le lien de confirmation) : la fiche suit
CREATE OR REPLACE FUNCTION public._groupe_email_change()
RETURNS trigger AS $$
DECLARE g uuid;
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email AND COALESCE(NEW.raw_app_meta_data ->> 'role', '') = 'groupe' THEN
    BEGIN
      UPDATE public.groupes SET referent_email = lower(NEW.email)
       WHERE user_id = NEW.id OR id::text = NEW.raw_app_meta_data ->> 'groupe_id'
       RETURNING id INTO g;
      IF g IS NOT NULL THEN
        PERFORM public._groupe_courriel(jsonb_build_object('action', 'groupe_fiche', 'id', g, 'changements',
          jsonb_build_array(jsonb_build_object('champ', 'E-mail de connexion', 'avant', COALESCE(OLD.email, ''), 'apres', NEW.email))));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- Ne jamais bloquer la connexion : la fiche pourra être corrigée par l'équipe
      RAISE WARNING 'Espace groupe : e-mail de la fiche non mis à jour (%)', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_groupe_email_change ON auth.users;
CREATE TRIGGER trg_groupe_email_change
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public._groupe_email_change();

-- 3. Notes internes de l'équipe : table à part, lisible et modifiable par l'équipe seulement
CREATE TABLE IF NOT EXISTS public.groupes_notes (
  groupe_id  uuid PRIMARY KEY REFERENCES public.groupes(id) ON DELETE CASCADE,
  notes      text NOT NULL DEFAULT '' CHECK (length(notes) <= 4000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.groupes_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "groupes_notes_staff" ON public.groupes_notes;
CREATE POLICY "groupes_notes_staff" ON public.groupes_notes FOR ALL TO authenticated
  USING (public.auth_user_role() = 'staff') WITH CHECK (public.auth_user_role() = 'staff');
REVOKE ALL ON public.groupes_notes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.groupes_notes TO authenticated;

-- Reprise des notes existantes, puis la colonne de la fiche reste vide
INSERT INTO public.groupes_notes (groupe_id, notes)
  SELECT id, notes FROM public.groupes WHERE COALESCE(btrim(notes), '') <> ''
  ON CONFLICT (groupe_id) DO UPDATE SET notes = EXCLUDED.notes, updated_at = now();
UPDATE public.groupes SET notes = NULL WHERE notes IS NOT NULL;

-- Sécurité : une note écrite dans la fiche (ancienne version du site encore ouverte) part dans la table de l'équipe
CREATE OR REPLACE FUNCTION public._groupes_notes_a_part()
RETURNS trigger AS $$
BEGIN
  IF COALESCE(btrim(NEW.notes), '') <> '' THEN
    INSERT INTO public.groupes_notes (groupe_id, notes) VALUES (NEW.id, NEW.notes)
      ON CONFLICT (groupe_id) DO UPDATE SET notes = EXCLUDED.notes, updated_at = now();
  END IF;
  UPDATE public.groupes SET notes = NULL WHERE id = NEW.id;  -- ne se redéclenche pas (notes vide)
  RETURN NULL;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
DROP TRIGGER IF EXISTS trg_groupes_notes_a_part ON public.groupes;
CREATE TRIGGER trg_groupes_notes_a_part
  AFTER INSERT OR UPDATE OF notes ON public.groupes
  FOR EACH ROW WHEN (NEW.notes IS NOT NULL) EXECUTE FUNCTION public._groupes_notes_a_part();

-- 4. Durées de conservation (politique de confidentialité), appliquées chaque nuit par la fonction « taches »
--   • demandes de créneaux : 2 ans après la fermeture de la saison concernée ;
--   • demandes de compte traitées (validées ou refusées) : 3 mois ;
--   • structure sans aucune venue ni demande depuis 2 ans (et créée il y a plus de 2 ans) : fiche, notes et demandes
--     supprimées. Les comptes de connexion correspondants sont renvoyés pour être supprimés par « taches ».
CREATE OR REPLACE FUNCTION public.purger_donnees_groupes()
RETURNS TABLE (user_id uuid) AS $$
DECLARE
  jour date := (now() AT TIME ZONE 'Europe/Paris')::date;
  an int := extract(year FROM (now() AT TIME ZONE 'Europe/Paris'))::int;
  fin_saison date; limite int; g record;
BEGIN
  SELECT CASE WHEN extract(year FROM saison_fin)::int = an THEN saison_fin END INTO fin_saison FROM public.app_config WHERE id = 1;
  fin_saison := COALESCE(fin_saison, make_date(an, 9, 30));
  -- Saisons dont la fermeture remonte à plus de 2 ans
  limite := an - 2 - CASE WHEN jour > fin_saison THEN 0 ELSE 1 END;
  DELETE FROM public.demandes_groupe WHERE extract(year FROM date)::int <= limite;

  DELETE FROM public.demandes_compte_groupe WHERE statut IN ('validee', 'refusee') AND COALESCE(traite_at, created_at) < now() - interval '3 months';

  FOR g IN SELECT gr.id, gr.user_id FROM public.groupes gr
            WHERE gr.created_at < now() - interval '2 years'
              AND NOT EXISTS (SELECT 1 FROM public.demandes_groupe d WHERE d.groupe_id = gr.id AND d.date >= jour - interval '2 years')
              AND NOT EXISTS (SELECT 1 FROM public.reservations r WHERE r.groupe_id = gr.id AND r.date >= jour - interval '2 years') LOOP
    BEGIN
      DELETE FROM public.groupes WHERE id = g.id;
      IF g.user_id IS NOT NULL THEN user_id := g.user_id; RETURN NEXT; END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Structure % non supprimée : %', g.id, SQLERRM;  -- encore liée à d'anciennes réservations
    END;
  END LOOP;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.purger_donnees_groupes() FROM PUBLIC, anon, authenticated;

COMMIT;
