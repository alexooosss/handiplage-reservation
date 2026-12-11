-- ════════════════════════════════════════════════════════════════════════
-- Recrutement : visites médicales et sessions PSC1 choisies par les recrues
-- (décisions du 2026-12-11)
--
--   · Visites médicales : les responsables créent des créneaux (date, heure, lieu)
--     d'après le planning du médecin. Un créneau = une personne : choisi, il
--     n'est plus proposé aux autres.
--   · Sessions PSC1 : formation initiale ou recyclage (date, horaires, lieu),
--     sans limite de places ; les responsables voient le nombre d'inscrit·es.
--   · La recrue voit les sessions de son type (recyclage si PSC1 de moins de
--     2 ans, initiale sinon) et choisit une fois : pour changer, elle appelle
--     le service, et seul·e un·e responsable modifie.
--   · Quand la recrue choisit, elle reçoit un e-mail de confirmation.
--     Un changement fait par un·e responsable n'envoie pas d'e-mail.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run.
-- Peut être relancé sans risque. Prérequis : migration-recrutement.sql,
-- migration-espace-groupe.sql (envoi des e-mails).
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Créneaux de visite médicale ──
CREATE TABLE IF NOT EXISTS public.recrutement_visites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date        date NOT NULL,
  heure       time NOT NULL,
  lieu        text NOT NULL DEFAULT '',
  recrue_id   uuid UNIQUE REFERENCES public.recrues(id) ON DELETE SET NULL,   -- une personne par créneau, un créneau par personne
  choisi_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_recrutement_visites_date ON public.recrutement_visites(date, heure);

-- ── 2. Sessions PSC1 ──
CREATE TABLE IF NOT EXISTS public.recrutement_psc1_sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type         text NOT NULL CHECK (type IN ('initiale', 'recyclage')),
  date         date NOT NULL,
  date_fin     date,                                   -- formation sur plusieurs jours (facultatif)
  heure_debut  time,
  heure_fin    time,
  lieu         text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT psc1_dates CHECK (date_fin IS NULL OR date_fin >= date)
);
CREATE INDEX IF NOT EXISTS idx_recrutement_psc1_date ON public.recrutement_psc1_sessions(date);

ALTER TABLE public.recrues ADD COLUMN IF NOT EXISTS psc1_session_id uuid
  REFERENCES public.recrutement_psc1_sessions(id) ON DELETE SET NULL;

-- ── 3. Qui voit quoi ──
-- Visites : l'équipe voit tout ; une recrue voit les créneaux libres et le sien
ALTER TABLE public.recrutement_visites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "visites_lecture" ON public.recrutement_visites;
CREATE POLICY "visites_lecture" ON public.recrutement_visites FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff'
         OR (public.auth_user_role() = 'recrue' AND (recrue_id IS NULL OR recrue_id = public.auth_recrue_id())));
DROP POLICY IF EXISTS "visites_responsable" ON public.recrutement_visites;
CREATE POLICY "visites_responsable" ON public.recrutement_visites FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- Sessions PSC1 : lues par l'équipe et les recrues, gérées par les responsables
ALTER TABLE public.recrutement_psc1_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "psc1_sessions_lecture" ON public.recrutement_psc1_sessions;
CREATE POLICY "psc1_sessions_lecture" ON public.recrutement_psc1_sessions FOR SELECT TO authenticated
  USING (public.auth_user_role() IN ('staff', 'recrue'));
DROP POLICY IF EXISTS "psc1_sessions_responsable" ON public.recrutement_psc1_sessions;
CREATE POLICY "psc1_sessions_responsable" ON public.recrutement_psc1_sessions FOR ALL TO authenticated
  USING (public.auth_est_responsable()) WITH CHECK (public.auth_est_responsable());

-- ── 4. Garde-fou sur le dossier ──
-- Une recrue ne change pas sa session PSC1 elle-même (seulement par choisir_psc1) ; une fois la session
-- choisie, ses réponses sur le PSC1 sont figées (elles décident du type de formation).
CREATE OR REPLACE FUNCTION public.proteger_psc1_recrue()
RETURNS trigger AS $$
BEGIN
  IF public.auth_est_responsable() OR current_setting('hp.rdv_recrue', true) = '1' THEN RETURN NEW; END IF;
  NEW.psc1_session_id := OLD.psc1_session_id;
  IF OLD.psc1_session_id IS NOT NULL THEN
    NEW.psc1_possede := OLD.psc1_possede; NEW.psc1_date := OLD.psc1_date;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Garde-fou existant (migration-recrutement.sql) : il laisse maintenant passer la date de visite
-- écrite par choisir_visite pour la recrue (marqueur hp.rdv_recrue, posé seulement par ces fonctions)
CREATE OR REPLACE FUNCTION public.proteger_champs_recrue()
RETURNS trigger AS $$
BEGIN
  IF NOT public.auth_est_responsable() THEN
    NEW.user_id := OLD.user_id;   NEW.email := OLD.email;       NEW.fonction := OLD.fonction;
    NEW.mois := OLD.mois;         NEW.saison := OLD.saison;
    IF current_setting('hp.rdv_recrue', true) IS DISTINCT FROM '1' THEN NEW.visite_medicale := OLD.visite_medicale; END IF;
    NEW.formation_handiplagiste := OLD.formation_handiplagiste; NEW.formation_psc1 := OLD.formation_psc1;
    NEW.note_interne := OLD.note_interne; NEW.valide_at := OLD.valide_at; NEW.created_at := OLD.created_at;
    IF NEW.statut = 'envoye' AND OLD.statut <> 'envoye' THEN NEW.envoye_at := now(); ELSE NEW.envoye_at := OLD.envoye_at; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_proteger_psc1_recrue ON public.recrues;
CREATE TRIGGER trg_proteger_psc1_recrue
  BEFORE UPDATE ON public.recrues
  FOR EACH ROW EXECUTE FUNCTION public.proteger_psc1_recrue();

-- Type de formation PSC1 d'une recrue : recyclage si PSC1 obtenu ou recyclé il y a moins de 2 ans
CREATE OR REPLACE FUNCTION public.type_psc1_recrue(r public.recrues)
RETURNS text AS $$
  SELECT CASE
    WHEN r.psc1_possede IS NULL THEN NULL
    WHEN r.psc1_possede = false THEN 'initiale'
    WHEN r.psc1_date IS NULL THEN NULL
    WHEN r.psc1_date >= (current_date - interval '2 years')::date THEN 'recyclage'
    ELSE 'initiale' END
$$ LANGUAGE sql STABLE SET search_path = public, pg_temp;

-- ── 5. Choisir (ou attribuer) une visite médicale ──
-- p_visite NULL : le ou la responsable retire le rendez-vous.
CREATE OR REPLACE FUNCTION public.choisir_visite(p_recrue uuid, p_visite uuid)
RETURNS void AS $$
DECLARE resp boolean := public.auth_est_responsable(); v public.recrutement_visites;
BEGIN
  IF NOT resp THEN
    IF public.auth_user_role() <> 'recrue' OR p_recrue IS DISTINCT FROM public.auth_recrue_id() THEN
      RAISE EXCEPTION 'Action non autorisée';
    END IF;
    IF p_visite IS NULL THEN RAISE EXCEPTION 'Choisissez un créneau'; END IF;
    IF EXISTS (SELECT 1 FROM public.recrutement_visites WHERE recrue_id = p_recrue) THEN
      RAISE EXCEPTION 'Votre visite médicale est déjà fixée. Pour la changer, appelez le service.';
    END IF;
  END IF;
  IF p_visite IS NOT NULL THEN
    SELECT * INTO v FROM public.recrutement_visites WHERE id = p_visite FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ce créneau n''existe plus. Choisissez-en un autre.'; END IF;
    IF v.recrue_id IS NOT NULL AND v.recrue_id <> p_recrue THEN
      RAISE EXCEPTION 'Ce créneau vient d''être pris. Choisissez-en un autre.';
    END IF;
    IF NOT resp AND v.date <= current_date THEN RAISE EXCEPTION 'Ce créneau est passé. Choisissez-en un autre.'; END IF;
  END IF;
  -- Un seul rendez-vous par personne : l'ancien redevient libre
  UPDATE public.recrutement_visites SET recrue_id = NULL, choisi_at = NULL WHERE recrue_id = p_recrue AND id IS DISTINCT FROM p_visite;
  IF p_visite IS NOT NULL THEN
    UPDATE public.recrutement_visites SET recrue_id = p_recrue, choisi_at = now() WHERE id = p_visite;
  END IF;
  -- La date reste aussi sur le dossier (tableau des dossiers, suivi)
  PERFORM set_config('hp.rdv_recrue', '1', true);
  UPDATE public.recrues SET visite_medicale = v.date WHERE id = p_recrue;
  IF NOT resp THEN
    PERFORM public._groupe_courriel(jsonb_build_object('action', 'recrue_rdv', 'id', p_recrue, 'quoi', 'visite'));
  END IF;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.choisir_visite(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.choisir_visite(uuid, uuid) TO authenticated;

-- ── 6. Choisir (ou attribuer) une session PSC1 ──
CREATE OR REPLACE FUNCTION public.choisir_psc1(p_recrue uuid, p_session uuid)
RETURNS void AS $$
DECLARE resp boolean := public.auth_est_responsable(); r public.recrues; s public.recrutement_psc1_sessions;
BEGIN
  SELECT * INTO r FROM public.recrues WHERE id = p_recrue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dossier introuvable'; END IF;
  IF NOT resp THEN
    IF public.auth_user_role() <> 'recrue' OR p_recrue IS DISTINCT FROM public.auth_recrue_id() THEN
      RAISE EXCEPTION 'Action non autorisée';
    END IF;
    IF p_session IS NULL THEN RAISE EXCEPTION 'Choisissez une session'; END IF;
    IF r.psc1_session_id IS NOT NULL THEN
      RAISE EXCEPTION 'Votre session PSC1 est déjà choisie. Pour la changer, appelez le service.';
    END IF;
  END IF;
  IF p_session IS NOT NULL THEN
    SELECT * INTO s FROM public.recrutement_psc1_sessions WHERE id = p_session;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cette session n''existe plus. Choisissez-en une autre.'; END IF;
    IF NOT resp THEN
      IF s.date <= current_date THEN RAISE EXCEPTION 'Cette session est passée. Choisissez-en une autre.'; END IF;
      IF public.type_psc1_recrue(r) IS NULL THEN RAISE EXCEPTION 'Indiquez d''abord si vous avez le PSC1, et sa date.'; END IF;
      IF s.type <> public.type_psc1_recrue(r) THEN
        RAISE EXCEPTION 'Cette session ne correspond pas à votre situation (%). Enregistrez vos informations PSC1, puis réessayez.',
          CASE public.type_psc1_recrue(r) WHEN 'recyclage' THEN 'recyclage' ELSE 'formation initiale' END;
      END IF;
    END IF;
  END IF;
  PERFORM set_config('hp.rdv_recrue', '1', true);
  UPDATE public.recrues SET psc1_session_id = p_session WHERE id = p_recrue;
  IF NOT resp THEN
    PERFORM public._groupe_courriel(jsonb_build_object('action', 'recrue_rdv', 'id', p_recrue, 'quoi', 'psc1'));
  END IF;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.choisir_psc1(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.choisir_psc1(uuid, uuid) TO authenticated;

-- ── 7. Créneau de visite supprimé : la date disparaît aussi du dossier ──
CREATE OR REPLACE FUNCTION public.visite_supprimee()
RETURNS trigger AS $$
BEGIN
  IF OLD.recrue_id IS NOT NULL THEN
    PERFORM set_config('hp.rdv_recrue', '1', true);
    UPDATE public.recrues SET visite_medicale = NULL WHERE id = OLD.recrue_id;
  END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_visite_supprimee ON public.recrutement_visites;
CREATE TRIGGER trg_visite_supprimee
  AFTER DELETE ON public.recrutement_visites
  FOR EACH ROW EXECUTE FUNCTION public.visite_supprimee();

COMMIT;

-- ── Vérification (doit renvoyer 2 lignes : choisir_psc1, choisir_visite) ──
SELECT proname FROM pg_proc WHERE proname IN ('choisir_visite', 'choisir_psc1') ORDER BY proname;
