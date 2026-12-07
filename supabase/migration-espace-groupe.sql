-- ════════════════════════════════════════════════════════════════════════
-- Migration : espace groupe (décisions G1 à G13 du 4 décembre 2026, docs/espace-groupe-et-horaires.md)
--   • Chaque structure (IME, ESAT, FAM, EHPAD…) a un compte (rôle « groupe »), un seul par structure.
--   • Le groupe choisit ses créneaux parmi les emplacements groupes libres ; chaque demande est validée
--     par un responsable (nouveau droit « groupes »). Une demande en attente bloque ses emplacements.
--   • 1 emplacement = 3 personnes (personnes accompagnées + accompagnants, arrondi au-dessus).
--   • Délais réglables : 48 h ; avant le vendredi 10 h pour samedi, dimanche et lundi ; 2 créneaux par jour.
--   • Demande de compte en ligne (page groupe-demande.html), validée par un responsable.
--   • E-mails : fonction serveur « courriel » (actions groupe_*), rappels dans la tâche de la nuit.
--
-- Prérequis : migration-horaires.sql (places_creneau, creneau_du_jour), migration-demandes-lot3.sql (auth_droit),
-- le secret des tâches (taches_secret) et pg_net.
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → coller → Run. Peut être relancé sans risque.
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Droit « groupes » : profil Responsable (recopié dans ses comptes) ──
UPDATE public.profils SET droits = array_append(droits, 'groupes'), updated_at = now()
WHERE systeme = 'responsable' AND NOT ('groupes' = ANY (droits));

UPDATE auth.users u SET raw_app_meta_data = u.raw_app_meta_data || jsonb_build_object('droits', to_jsonb(p.droits))
FROM public.profils p
WHERE p.systeme = 'responsable'
  AND u.raw_app_meta_data ->> 'role' = 'staff'
  AND u.raw_app_meta_data ->> 'profil' = p.id::text;

-- Compte d'un groupe : rôle « groupe » et identifiant de sa structure (posés par la fonction serveur)
CREATE OR REPLACE FUNCTION public.auth_groupe_id()
RETURNS uuid AS $$
  SELECT CASE WHEN auth.jwt() -> 'app_metadata' ->> 'role' = 'groupe'
              THEN NULLIF(auth.jwt() -> 'app_metadata' ->> 'groupe_id', '')::uuid END
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
GRANT EXECUTE ON FUNCTION public.auth_groupe_id() TO authenticated;

-- ── 2. Fiches des groupes : compte et fonction du référent ──
ALTER TABLE public.groupes ADD COLUMN IF NOT EXISTS referent_fonction text;
ALTER TABLE public.groupes ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.groupes ADD COLUMN IF NOT EXISTS compte_invite_at timestamptz;
ALTER TABLE public.groupes ADD COLUMN IF NOT EXISTS adresse text;

ALTER TABLE public.groupes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "groupes_staff_all" ON public.groupes;
CREATE POLICY "groupes_staff_all" ON public.groupes FOR ALL TO authenticated
  USING (public.auth_user_role() = 'staff') WITH CHECK (public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "groupes_lecture_groupe" ON public.groupes;
CREATE POLICY "groupes_lecture_groupe" ON public.groupes FOR SELECT TO authenticated
  USING (id = public.auth_groupe_id());

-- ── 3. Réglages des demandes des groupes (une seule ligne) ──
CREATE TABLE IF NOT EXISTS public.reglages_groupes (
  id               int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  delai_heures     int  NOT NULL DEFAULT 48 CHECK (delai_heures BETWEEN 0 AND 720),
  vendredi_heure   int           DEFAULT 10 CHECK (vendredi_heure IS NULL OR vendredi_heure BETWEEN 0 AND 23),
  max_par_jour     int  NOT NULL DEFAULT 2  CHECK (max_par_jour BETWEEN 1 AND 10),
  alerte_absences  int  NOT NULL DEFAULT 2  CHECK (alerte_absences BETWEEN 1 AND 50),
  telephone        text NOT NULL DEFAULT '',
  adresse          text NOT NULL DEFAULT 'Boulevard James Wyllie, Antibes',
  updated_at       timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.reglages_groupes (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.reglages_groupes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reglages_groupes_lecture" ON public.reglages_groupes;
CREATE POLICY "reglages_groupes_lecture" ON public.reglages_groupes FOR SELECT TO authenticated
  USING (public.auth_user_role() IN ('staff', 'groupe'));
DROP POLICY IF EXISTS "reglages_groupes_modif" ON public.reglages_groupes;
CREATE POLICY "reglages_groupes_modif" ON public.reglages_groupes FOR UPDATE TO authenticated
  USING (public.auth_droit('groupes')) WITH CHECK (public.auth_droit('groupes'));

-- ── 4. Demandes de créneaux des groupes ──
CREATE TABLE IF NOT EXISTS public.demandes_groupe (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  groupe_id         uuid NOT NULL REFERENCES public.groupes(id) ON DELETE CASCADE,
  date              date NOT NULL,
  creneau_id        int  NOT NULL REFERENCES public.creneaux(id),
  nb_personnes      int  NOT NULL CHECK (nb_personnes BETWEEN 1 AND 200),
  nb_accompagnants  int  NOT NULL CHECK (nb_accompagnants BETWEEN 0 AND 200),
  emplacements      int  NOT NULL CHECK (emplacements >= 1),
  besoins           text[] NOT NULL DEFAULT '{}',
  commentaire       text NOT NULL DEFAULT '' CHECK (length(commentaire) <= 1000),
  statut            text NOT NULL DEFAULT 'en_attente'
                      CHECK (statut IN ('en_attente', 'validee', 'refusee', 'annulee_groupe', 'annulee_equipe')),
  motif             text NOT NULL DEFAULT '' CHECK (length(motif) <= 1000),
  reservation_id    uuid REFERENCES public.reservations(id) ON DELETE SET NULL,
  traite_par        uuid,
  traite_at         timestamptz,
  rappel_at         timestamptz,       -- rappel de la veille envoyé au groupe
  relance_at        timestamptz,       -- dernier rappel aux responsables (demande en attente depuis plus de 24 h)
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_demandes_groupe_date ON public.demandes_groupe(date, creneau_id);
CREATE INDEX IF NOT EXISTS idx_demandes_groupe_groupe ON public.demandes_groupe(groupe_id);
CREATE INDEX IF NOT EXISTS idx_demandes_groupe_statut ON public.demandes_groupe(statut);

ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS demande_id uuid REFERENCES public.demandes_groupe(id) ON DELETE SET NULL;

-- Lecture : l'équipe (tous les comptes staff : le Planning des réservations affiche les demandes en attente)
-- et le groupe pour ses propres demandes. Aucune écriture directe : tout passe par les fonctions ci-dessous.
ALTER TABLE public.demandes_groupe ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "demandes_groupe_staff_lecture" ON public.demandes_groupe;
CREATE POLICY "demandes_groupe_staff_lecture" ON public.demandes_groupe FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff');
DROP POLICY IF EXISTS "demandes_groupe_lecture_groupe" ON public.demandes_groupe;
CREATE POLICY "demandes_groupe_lecture_groupe" ON public.demandes_groupe FOR SELECT TO authenticated
  USING (groupe_id = public.auth_groupe_id());

-- ── 5. Demandes de compte en ligne (page publique groupe-demande.html) ──
CREATE TABLE IF NOT EXISTS public.demandes_compte_groupe (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  structure          text NOT NULL CHECK (length(structure) BETWEEN 2 AND 150),
  type_structure     text NOT NULL DEFAULT 'Autre' CHECK (length(type_structure) <= 60),
  referent_nom       text NOT NULL CHECK (length(referent_nom) BETWEEN 2 AND 120),
  referent_fonction  text NOT NULL DEFAULT '' CHECK (length(referent_fonction) <= 120),
  referent_email     text NOT NULL CHECK (referent_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(referent_email) <= 200),
  referent_tel       text NOT NULL DEFAULT '' CHECK (length(referent_tel) <= 40),
  commune            text NOT NULL DEFAULT '' CHECK (length(commune) <= 120),
  message            text NOT NULL DEFAULT '' CHECK (length(message) <= 1000),
  statut             text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'validee', 'refusee')),
  motif              text NOT NULL DEFAULT '',
  groupe_id          uuid REFERENCES public.groupes(id) ON DELETE SET NULL,
  traite_at          timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.demandes_compte_groupe ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "demandes_compte_groupe_lecture" ON public.demandes_compte_groupe;
CREATE POLICY "demandes_compte_groupe_lecture" ON public.demandes_compte_groupe FOR SELECT TO authenticated
  USING (public.auth_droit('groupes'));

-- ── 6. Outils ──
-- Appel de la fonction serveur « courriel » (e-mails), protégé par le secret des tâches. Une erreur d'envoi
-- ne bloque jamais l'enregistrement.
CREATE OR REPLACE FUNCTION public._groupe_courriel(p_corps jsonb)
RETURNS void AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
      'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
    body := p_corps);
EXCEPTION WHEN OTHERS THEN NULL;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;
REVOKE ALL ON FUNCTION public._groupe_courriel(jsonb) FROM PUBLIC, anon, authenticated;

-- Début d'un créneau, en heure de Paris
CREATE OR REPLACE FUNCTION public._debut_creneau(p_date date, p_creneau int)
RETURNS timestamptz AS $$
  SELECT ((p_date + c.heure_debut) AT TIME ZONE 'Europe/Paris') FROM public.creneaux c WHERE c.id = p_creneau
$$ LANGUAGE sql STABLE SET search_path = public, pg_temp;

-- Emplacements groupes déjà pris sur un créneau : réservations de groupes (une ligne en attente = nb_usagers
-- emplacements, une ligne placée sur la plage = 1) + demandes en attente de validation (elles bloquent leurs places)
CREATE OR REPLACE FUNCTION public.emplacements_groupes_pris(p_date date, p_creneau int)
RETURNS int AS $$
  SELECT COALESCE((SELECT sum(CASE WHEN r.spot_id IS NULL THEN COALESCE(r.nb_usagers, 1) ELSE 1 END)
                     FROM public.reservations r
                    WHERE r.date = p_date AND r.creneau_id = p_creneau AND r.resa_type = 'groupe'
                      AND r.type = 'reserved' AND r.statut NOT IN ('annule', 'suspendu')), 0)::int
       + COALESCE((SELECT sum(d.emplacements) FROM public.demandes_groupe d
                    WHERE d.date = p_date AND d.creneau_id = p_creneau AND d.statut = 'en_attente'), 0)::int
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
GRANT EXECUTE ON FUNCTION public.emplacements_groupes_pris(date, int) TO authenticated;

-- Le créneau est-il touché par une fermeture de la plage ?
CREATE OR REPLACE FUNCTION public._creneau_ferme(p_date date, p_creneau int)
RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM public.fermetures f JOIN public.creneaux c ON c.id = p_creneau
                  WHERE f.date = p_date AND c.heure_fin > f.heure_fermeture
                    AND c.heure_debut < COALESCE(f.heure_reouverture, time '23:59:59'))
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Pourquoi un groupe ne peut pas demander ce créneau (NULL = possible). Délais, saison, fermeture, créneau du jour.
-- Le nombre d'emplacements libres et le maximum par jour sont vérifiés à part.
CREATE OR REPLACE FUNCTION public._groupe_refus_delai(p_date date, p_creneau int)
RETURNS text AS $$
DECLARE
  r public.reglages_groupes; cfg public.app_config; debut timestamptz; ici timestamp; limite timestamp; dow int;
BEGIN
  SELECT * INTO r FROM public.reglages_groupes WHERE id = 1;
  SELECT * INTO cfg FROM public.app_config WHERE id = 1;
  IF cfg.saison_debut IS NOT NULL AND (p_date < cfg.saison_debut OR p_date > cfg.saison_fin) THEN
    RETURN 'Ce jour est en dehors de la saison.';
  END IF;
  IF NOT public.creneau_du_jour(p_date, p_creneau) THEN RETURN 'Ce créneau n''existe pas ce jour-là.'; END IF;
  IF public._creneau_ferme(p_date, p_creneau) THEN RETURN 'La plage est fermée sur ce créneau.'; END IF;
  debut := public._debut_creneau(p_date, p_creneau);
  IF debut IS NULL OR debut < now() + make_interval(hours => r.delai_heures) THEN
    RETURN 'Les demandes se font au moins ' || r.delai_heures || ' h à l''avance.';
  END IF;
  dow := extract(isodow FROM p_date);           -- 1 = lundi … 6 = samedi, 7 = dimanche
  IF r.vendredi_heure IS NOT NULL AND dow IN (6, 7, 1) THEN
    limite := (p_date - CASE dow WHEN 6 THEN 1 WHEN 7 THEN 2 ELSE 3 END) + make_time(r.vendredi_heure, 0, 0);
    ici := now() AT TIME ZONE 'Europe/Paris';
    IF ici >= limite THEN
      RETURN 'Pour le samedi, le dimanche et le lundi, les demandes se font avant le vendredi ' || r.vendredi_heure || ' h.';
    END IF;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 7. Disponibilités pour l'espace groupe : un créneau par ligne, sur une période ──
CREATE OR REPLACE FUNCTION public.disponibilites_groupes(p_debut date, p_fin date)
RETURNS TABLE (date date, creneau_id int, heure_debut time, heure_fin time, emplacements int, libres int, mes_demandes int, raison text)
AS $$
DECLARE g uuid := public.auth_groupe_id(); j date; c record; pris int; tot int; raison_ text; max_j int;
BEGIN
  IF g IS NULL AND public.auth_user_role() <> 'staff' THEN RAISE EXCEPTION 'Réservé aux comptes des groupes'; END IF;
  IF p_fin - p_debut > 62 THEN p_fin := p_debut + 62; END IF;
  SELECT max_par_jour INTO max_j FROM public.reglages_groupes WHERE id = 1;
  FOR j IN SELECT generate_series(p_debut, p_fin, interval '1 day')::date LOOP
    FOR c IN SELECT cr.id, cr.heure_debut, cr.heure_fin FROM public.creneaux cr
              WHERE public.creneau_du_jour(j, cr.id) ORDER BY cr.heure_debut LOOP
      SELECT p.groupes INTO tot FROM public.places_creneau(j, c.id) p;
      pris := public.emplacements_groupes_pris(j, c.id);
      raison_ := public._groupe_refus_delai(j, c.id);
      date := j; creneau_id := c.id; heure_debut := c.heure_debut; heure_fin := c.heure_fin;
      emplacements := tot; libres := GREATEST(tot - pris, 0);
      SELECT count(*) INTO mes_demandes FROM public.demandes_groupe d
       WHERE d.groupe_id = g AND d.date = j AND d.statut IN ('en_attente', 'validee');
      IF raison_ IS NULL AND mes_demandes >= max_j THEN
        raison_ := 'Vous avez déjà ' || max_j || ' créneau(x) demandé(s) ce jour-là.';
      END IF;
      IF raison_ IS NULL AND EXISTS (SELECT 1 FROM public.demandes_groupe d WHERE d.groupe_id = g AND d.date = j
                                       AND d.creneau_id = c.id AND d.statut IN ('en_attente', 'validee')) THEN
        raison_ := 'Déjà demandé.';
      END IF;
      raison := raison_;
      RETURN NEXT;
    END LOOP;
  END LOOP;
END $$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.disponibilites_groupes(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disponibilites_groupes(date, date) TO authenticated;

-- ── 8. Le groupe envoie une demande ──
CREATE OR REPLACE FUNCTION public.demander_creneau_groupe(p_date date, p_creneau int, p_personnes int, p_accompagnants int,
                                                          p_besoins text[] DEFAULT '{}', p_commentaire text DEFAULT '')
RETURNS uuid AS $$
DECLARE
  g uuid := public.auth_groupe_id(); r public.reglages_groupes; raison_ text; empl int; tot int; nb int; id_ uuid;
  besoins_ok text[] := ARRAY['tiralo', 'hippocampe', 'audioplage', 'baignade'];
BEGIN
  IF g IS NULL OR NOT EXISTS (SELECT 1 FROM public.groupes WHERE id = g) THEN
    RAISE EXCEPTION 'Réservé aux comptes des groupes';
  END IF;
  IF COALESCE(p_personnes, 0) < 1 OR COALESCE(p_accompagnants, -1) < 0 OR p_personnes + p_accompagnants > 300 THEN
    RAISE EXCEPTION 'Nombre de personnes incorrect';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_besoins, '{}')) b WHERE NOT (b = ANY (besoins_ok))) THEN
    RAISE EXCEPTION 'Besoin inconnu';
  END IF;
  raison_ := public._groupe_refus_delai(p_date, p_creneau);
  IF raison_ IS NOT NULL THEN RAISE EXCEPTION '%', raison_; END IF;

  -- Un seul envoi à la fois sur ce créneau (deux groupes ne peuvent pas prendre les mêmes emplacements)
  PERFORM pg_advisory_xact_lock(hashtext('groupe:' || p_date::text || ':' || p_creneau::text));
  SELECT * INTO r FROM public.reglages_groupes WHERE id = 1;
  SELECT count(*) INTO nb FROM public.demandes_groupe
   WHERE groupe_id = g AND date = p_date AND statut IN ('en_attente', 'validee');
  IF nb >= r.max_par_jour THEN RAISE EXCEPTION 'Vous avez déjà % créneau(x) demandé(s) ce jour-là.', r.max_par_jour; END IF;
  IF EXISTS (SELECT 1 FROM public.demandes_groupe WHERE groupe_id = g AND date = p_date AND creneau_id = p_creneau
               AND statut IN ('en_attente', 'validee')) THEN
    RAISE EXCEPTION 'Vous avez déjà demandé ce créneau.';
  END IF;
  empl := ceil((p_personnes + p_accompagnants) / 3.0)::int;
  SELECT p.groupes INTO tot FROM public.places_creneau(p_date, p_creneau) p;
  IF public.emplacements_groupes_pris(p_date, p_creneau) + empl > tot THEN
    RAISE EXCEPTION 'Il n''y a plus assez d''emplacements libres sur ce créneau (% demandé(s)).', empl;
  END IF;

  INSERT INTO public.demandes_groupe (groupe_id, date, creneau_id, nb_personnes, nb_accompagnants, emplacements, besoins, commentaire)
  VALUES (g, p_date, p_creneau, p_personnes, p_accompagnants, empl, COALESCE(p_besoins, '{}'), left(COALESCE(p_commentaire, ''), 1000))
  RETURNING id INTO id_;
  PERFORM public._groupe_courriel(jsonb_build_object('action', 'groupe_demande', 'id', id_));
  RETURN id_;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.demander_creneau_groupe(date, int, int, int, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.demander_creneau_groupe(date, int, int, int, text[], text) TO authenticated;

-- ── 9. Annulation : par le groupe jusqu'au début du créneau, ou par l'équipe (droit « groupes ») ──
CREATE OR REPLACE FUNCTION public.annuler_demande_groupe(p_id uuid, p_motif text DEFAULT '')
RETURNS void AS $$
DECLARE d public.demandes_groupe; equipe boolean := public.auth_droit('groupes');
BEGIN
  SELECT * INTO d FROM public.demandes_groupe WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF NOT equipe AND d.groupe_id IS DISTINCT FROM public.auth_groupe_id() THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF d.statut NOT IN ('en_attente', 'validee') THEN RAISE EXCEPTION 'Cette demande est déjà close.'; END IF;
  IF NOT equipe AND public._debut_creneau(d.date, d.creneau_id) <= now() THEN
    RAISE EXCEPTION 'Le créneau a commencé : appelez l''équipe de la Handiplage.';
  END IF;
  UPDATE public.demandes_groupe
     SET statut = CASE WHEN equipe THEN 'annulee_equipe' ELSE 'annulee_groupe' END,
         motif = left(COALESCE(p_motif, ''), 1000), traite_par = auth.uid(), traite_at = now(), updated_at = now()
   WHERE id = p_id;
  -- La réservation créée à la validation est annulée (si le groupe n'est pas encore arrivé)
  UPDATE public.reservations SET statut = 'annule'
   WHERE statut = 'attente' AND (demande_id = p_id
      OR (id = d.reservation_id));
  PERFORM public._groupe_courriel(jsonb_build_object('action', 'groupe_statut', 'id', p_id));
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.annuler_demande_groupe(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.annuler_demande_groupe(uuid, text) TO authenticated;

-- ── 10. Validation ou refus par un responsable (droit « groupes ») ──
--   Validée : une réservation de groupe est créée (comme celles faites depuis le Planning des réservations).
CREATE OR REPLACE FUNCTION public.traiter_demande_groupe(p_id uuid, p_valider boolean, p_motif text DEFAULT '')
RETURNS uuid AS $$
DECLARE d public.demandes_groupe; g public.groupes; resa uuid;
BEGIN
  IF NOT public.auth_droit('groupes') THEN RAISE EXCEPTION 'Votre profil ne donne pas accès aux demandes des groupes'; END IF;
  SELECT * INTO d FROM public.demandes_groupe WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF d.statut <> 'en_attente' THEN RAISE EXCEPTION 'Cette demande a déjà été traitée.'; END IF;
  IF p_valider THEN
    SELECT * INTO g FROM public.groupes WHERE id = d.groupe_id;
    INSERT INTO public.reservations (date, creneau_id, nom, prenom, accompagnants, type, statut, resa_type, nb_usagers, groupe_id, demande_id)
    VALUES (d.date, d.creneau_id, upper(g.nom), '', 0, 'reserved', 'attente', 'groupe', d.emplacements, d.groupe_id, d.id)
    RETURNING id INTO resa;
    UPDATE public.demandes_groupe SET statut = 'validee', reservation_id = resa, motif = '',
           traite_par = auth.uid(), traite_at = now(), updated_at = now() WHERE id = p_id;
  ELSE
    UPDATE public.demandes_groupe SET statut = 'refusee', motif = left(COALESCE(p_motif, ''), 1000),
           traite_par = auth.uid(), traite_at = now(), updated_at = now() WHERE id = p_id;
  END IF;
  PERFORM public._groupe_courriel(jsonb_build_object('action', 'groupe_statut', 'id', p_id));
  RETURN resa;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.traiter_demande_groupe(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.traiter_demande_groupe(uuid, boolean, text) TO authenticated;

-- ── 11. Demande de compte en ligne (sans être connecté) ──
CREATE OR REPLACE FUNCTION public.demander_compte_groupe(p_structure text, p_type text, p_nom text, p_fonction text,
                                                         p_email text, p_tel text, p_commune text, p_message text DEFAULT '')
RETURNS void AS $$
DECLARE id_ uuid; e text := lower(trim(COALESCE(p_email, '')));
BEGIN
  -- Garde-fou contre les envois en rafale : au plus 3 demandes en attente par adresse, 30 par heure en tout
  IF (SELECT count(*) FROM public.demandes_compte_groupe WHERE referent_email = e AND statut = 'en_attente') >= 3
     OR (SELECT count(*) FROM public.demandes_compte_groupe WHERE created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Trop de demandes : réessayez plus tard.';
  END IF;
  INSERT INTO public.demandes_compte_groupe (structure, type_structure, referent_nom, referent_fonction, referent_email,
                                             referent_tel, commune, message)
  VALUES (trim(p_structure), left(trim(COALESCE(p_type, 'Autre')), 60), trim(p_nom), left(trim(COALESCE(p_fonction, '')), 120), e,
          left(trim(COALESCE(p_tel, '')), 40), left(trim(COALESCE(p_commune, '')), 120), left(trim(COALESCE(p_message, '')), 1000))
  RETURNING id INTO id_;
  PERFORM public._groupe_courriel(jsonb_build_object('action', 'groupe_compte_demande', 'id', id_));
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.demander_compte_groupe(text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.demander_compte_groupe(text, text, text, text, text, text, text, text) TO anon, authenticated;

-- ── 12. Absences des groupes dans la saison (« pas venu ») : avertissement sur les demandes à valider ──
CREATE OR REPLACE FUNCTION public.absences_groupe(p_groupe uuid)
RETURNS int AS $$
  SELECT count(*)::int FROM (
    SELECT r.date, r.creneau_id FROM public.reservations r, public.app_config cfg
     WHERE cfg.id = 1 AND r.groupe_id = p_groupe AND r.resa_type = 'groupe'
       AND r.date BETWEEN COALESCE(cfg.saison_debut, date_trunc('year', now())::date) AND COALESCE(cfg.saison_fin, now()::date)
     GROUP BY r.date, r.creneau_id
    HAVING bool_and(r.statut IN ('absent', 'annule')) AND bool_or(r.statut = 'absent')) v
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.absences_groupe(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.absences_groupe(uuid) TO authenticated;

-- ── 13. Refus d'une demande de compte (la validation crée la fiche et l'invitation : fonction serveur) ──
CREATE OR REPLACE FUNCTION public.refuser_compte_groupe(p_id uuid, p_motif text DEFAULT '')
RETURNS void AS $$
BEGIN
  IF NOT public.auth_droit('groupes') THEN RAISE EXCEPTION 'Votre profil ne donne pas accès aux demandes des groupes'; END IF;
  UPDATE public.demandes_compte_groupe SET statut = 'refusee', motif = left(COALESCE(p_motif, ''), 1000), traite_at = now()
   WHERE id = p_id AND statut = 'en_attente';
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable ou déjà traitée'; END IF;
  PERFORM public._groupe_courriel(jsonb_build_object('action', 'groupe_compte_refus', 'id', p_id));
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.refuser_compte_groupe(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refuser_compte_groupe(uuid, text) TO authenticated;

-- ── 14. Les comptes des groupes lisent les horaires et les fermetures (déjà ouverts à tout compte connecté) ;
--        ils n'ont accès ni aux réservations, ni aux inscriptions, ni aux autres groupes.

-- Temps réel : l'équipe voit arriver les demandes sans recharger
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.demandes_groupe;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.demandes_compte_groupe;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;

COMMIT;

-- Contrôles
SELECT nom, droits FROM public.profils ORDER BY systeme NULLS LAST, nom;
SELECT * FROM public.reglages_groupes;
