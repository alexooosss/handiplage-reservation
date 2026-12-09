-- ════════════════════════════════════════════════════════════════════════════
-- Événements : inscriptions par l'équipe et documents à fournir (9 décembre 2026)
--
-- 1. L'équipe (compte de la plage et responsables) inscrit elle-même des personnes :
--    un usager inscrit à la Handiplage, ou une personne non inscrite (nom, prénom, téléphone).
--    Créneau complet : liste d'attente, ou inscription en dépassant les places (choix de l'équipe).
--    La date limite d'inscription ne s'applique qu'aux usagers : l'équipe inscrit jusqu'à la fin du créneau.
--    L'équipe peut aussi retirer une personne (la place passe à la liste d'attente).
-- 2. Un événement peut demander des documents (certificat médical, autorisation…), avec un modèle facultatif.
--    L'usager les dépose depuis son espace, l'équipe peut en déposer à sa place.
--    Les responsables (droit « Événements ») valident ou refusent, avec un motif : l'usager est prévenu par e-mail.
--    Rappel par e-mail 3 jours avant si un document manque. Documents supprimés un mois après l'événement
--    (tâche de la nuit, fonction « taches »).
--
-- À coller dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- Puis redéployer les fonctions « courriel » et « taches » (Edge Functions → fonction → Code → coller → Deploy).
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Personnes non inscrites à la Handiplage ──
ALTER TABLE public.evenement_inscriptions ALTER COLUMN inscription_id DROP NOT NULL;
ALTER TABLE public.evenement_inscriptions ADD COLUMN IF NOT EXISTS ext_nom       text;
ALTER TABLE public.evenement_inscriptions ADD COLUMN IF NOT EXISTS ext_prenom    text;
ALTER TABLE public.evenement_inscriptions ADD COLUMN IF NOT EXISTS ext_telephone text;
ALTER TABLE public.evenement_inscriptions ADD COLUMN IF NOT EXISTS ajoute_par    uuid;   -- compte de l'équipe qui a inscrit
ALTER TABLE public.evenement_inscriptions ADD COLUMN IF NOT EXISTS rappel_pieces_at timestamptz;   -- rappel « document manquant » envoyé
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'evt_insc_personne') THEN
    ALTER TABLE public.evenement_inscriptions ADD CONSTRAINT evt_insc_personne
      CHECK (inscription_id IS NOT NULL OR length(trim(COALESCE(ext_nom, ''))) > 0);
  END IF;
END $$;

-- Clé de comparaison d'un nom (sans accents, sans casse)
CREATE OR REPLACE FUNCTION public._evt_cle_nom(p_nom text, p_prenom text)
RETURNS text AS $$
  SELECT trim(regexp_replace(lower(translate(COALESCE(p_nom, '') || ' ' || COALESCE(p_prenom, ''),
    'ÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑàâäáãéèêëíìîïóòôöõúùûüçñ', 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn')), '[^a-z]+', ' ', 'g'))
$$ LANGUAGE sql IMMUTABLE;

-- Équipe : inscrire quelqu'un à un créneau. Renvoie le statut obtenu (« inscrit » ou « attente »).
--   p_inscription : usager inscrit à la Handiplage ; sinon p_nom, p_prenom, p_telephone (personne non inscrite)
--   p_forcer : true = inscrit même si le créneau est complet (dépassement choisi par l'équipe)
CREATE OR REPLACE FUNCTION public.evt_inscrire_equipe(p_creneau uuid, p_inscription uuid, p_nom text, p_prenom text,
                                                      p_telephone text, p_accompagnants int, p_forcer boolean)
RETURNS text AS $$
DECLARE c public.evenement_creneaux; e public.evenements; deja public.evenement_inscriptions; st text; qui text;
BEGIN
  IF public.auth_user_role() IS DISTINCT FROM 'staff' THEN RAISE EXCEPTION 'Réservé à l''équipe de la Handiplage.'; END IF;
  SELECT * INTO c FROM public.evenement_creneaux WHERE id = p_creneau FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Créneau introuvable.'; END IF;
  SELECT * INTO e FROM public.evenements WHERE id = c.evenement_id;
  IF e.annule THEN RAISE EXCEPTION 'Cet événement est annulé.'; END IF;
  -- Jusqu'à la fin du créneau (sans heure de fin : jusqu'au soir du jour)
  IF COALESCE(c.fin, ((c.debut AT TIME ZONE 'Europe/Paris')::date + 1)::timestamp AT TIME ZONE 'Europe/Paris') < now() THEN
    RAISE EXCEPTION 'Ce créneau est terminé.'; END IF;
  IF p_accompagnants IS NULL OR p_accompagnants < 0 OR p_accompagnants > 5 THEN RAISE EXCEPTION 'Entre 0 et 5 accompagnants.'; END IF;

  IF p_inscription IS NOT NULL THEN
    SELECT prenom || ' ' || upper(nom) INTO qui FROM public.inscriptions WHERE id = p_inscription;
    IF qui IS NULL THEN RAISE EXCEPTION 'Usager introuvable.'; END IF;
    SELECT * INTO deja FROM public.evenement_inscriptions WHERE creneau_id = c.id AND inscription_id = p_inscription;
    IF FOUND AND deja.statut <> 'annule' THEN
      RAISE EXCEPTION '% est déjà %.', qui, CASE WHEN deja.statut = 'attente' THEN 'sur la liste d''attente de ce créneau' ELSE 'inscrit·e à ce créneau' END; END IF;
    IF NOT e.plusieurs_creneaux AND EXISTS (
         SELECT 1 FROM public.evenement_inscriptions x WHERE x.evenement_id = e.id AND x.inscription_id = p_inscription
            AND x.statut <> 'annule' AND x.creneau_id <> c.id) THEN
      RAISE EXCEPTION '% est déjà inscrit·e à un autre créneau de cet événement (un seul créneau par personne). Retirez-la d''abord de l''autre créneau.', qui;
    END IF;
  ELSE
    IF length(trim(COALESCE(p_nom, ''))) = 0 OR length(trim(COALESCE(p_prenom, ''))) = 0 THEN
      RAISE EXCEPTION 'Indiquez le nom et le prénom.'; END IF;
    qui := trim(p_prenom) || ' ' || upper(trim(p_nom));
    IF EXISTS (SELECT 1 FROM public.evenement_inscriptions x LEFT JOIN public.inscriptions i ON i.id = x.inscription_id
                WHERE x.creneau_id = c.id AND x.statut <> 'annule'
                  AND public._evt_cle_nom(COALESCE(i.nom, x.ext_nom), COALESCE(i.prenom, x.ext_prenom)) = public._evt_cle_nom(p_nom, p_prenom)) THEN
      RAISE EXCEPTION '% est déjà sur ce créneau (inscrit·e ou en liste d''attente).', qui; END IF;
  END IF;

  st := CASE WHEN p_forcer THEN 'inscrit'
             WHEN (c.places IS NULL OR public._evt_places_prises(c.id) + 1 + p_accompagnants <= c.places)
                  AND NOT EXISTS (SELECT 1 FROM public.evenement_inscriptions WHERE creneau_id = c.id AND statut = 'attente')
             THEN 'inscrit' ELSE 'attente' END;
  IF p_inscription IS NOT NULL AND deja.id IS NOT NULL THEN
    UPDATE public.evenement_inscriptions SET statut = st, accompagnants = p_accompagnants, ajoute_par = auth.uid(),
           arrivee_at = NULL, created_at = now(), updated_at = now() WHERE id = deja.id;
  ELSE
    INSERT INTO public.evenement_inscriptions (evenement_id, creneau_id, inscription_id, ext_nom, ext_prenom, ext_telephone, accompagnants, statut, ajoute_par)
    VALUES (e.id, c.id, p_inscription,
            CASE WHEN p_inscription IS NULL THEN upper(trim(p_nom)) END,
            CASE WHEN p_inscription IS NULL THEN trim(p_prenom) END,
            CASE WHEN p_inscription IS NULL THEN NULLIF(trim(COALESCE(p_telephone, '')), '') END,
            p_accompagnants, st, auth.uid());
  END IF;
  RETURN st;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.evt_inscrire_equipe(uuid, uuid, text, text, text, int, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evt_inscrire_equipe(uuid, uuid, text, text, text, int, boolean) TO authenticated;

-- Équipe : retirer une personne (inscrite ou en liste d'attente). La place passe à la liste d'attente.
CREATE OR REPLACE FUNCTION public.evt_retirer_equipe(p_id uuid)
RETURNS void AS $$
BEGIN
  IF public.auth_user_role() IS DISTINCT FROM 'staff' THEN RAISE EXCEPTION 'Réservé à l''équipe de la Handiplage.'; END IF;
  UPDATE public.evenement_inscriptions SET statut = 'annule', updated_at = now() WHERE id = p_id AND statut <> 'annule';
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.evt_retirer_equipe(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evt_retirer_equipe(uuid) TO authenticated;

-- ── 2. Documents demandés par un événement ──
CREATE TABLE IF NOT EXISTS public.evenement_documents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evenement_id  uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  nom           text NOT NULL CHECK (length(trim(nom)) BETWEEN 1 AND 120),
  consigne      text NOT NULL DEFAULT '',
  modele_chemin text,           -- fichier modèle (espace « evenements », dossier modeles/)
  modele_nom    text,
  ordre         int  NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_evt_docs ON public.evenement_documents (evenement_id, ordre);
ALTER TABLE public.evenement_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "evt_docs_lecture" ON public.evenement_documents;
CREATE POLICY "evt_docs_lecture" ON public.evenement_documents FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff' OR EXISTS (SELECT 1 FROM public.evenements e WHERE e.id = evenement_id AND e.publie));
DROP POLICY IF EXISTS "evt_docs_ecriture" ON public.evenement_documents;
CREATE POLICY "evt_docs_ecriture" ON public.evenement_documents FOR ALL TO authenticated
  USING (public.auth_droit('evenements')) WITH CHECK (public.auth_droit('evenements'));

-- ── 3. Documents déposés ──
-- Une ligne par document demandé et par personne : un usager (inscription_id) ou une personne non inscrite
-- (evt_inscription_id, sa ligne d'inscription à l'événement). Un nouveau dépôt remplace l'ancien.
CREATE TABLE IF NOT EXISTS public.evenement_pieces (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id        uuid NOT NULL REFERENCES public.evenement_documents(id) ON DELETE CASCADE,
  evenement_id       uuid NOT NULL REFERENCES public.evenements(id) ON DELETE CASCADE,
  inscription_id     uuid REFERENCES public.inscriptions(id) ON DELETE CASCADE,
  evt_inscription_id uuid REFERENCES public.evenement_inscriptions(id) ON DELETE CASCADE,
  chemin             text NOT NULL,
  nom_fichier        text NOT NULL DEFAULT '',
  type_mime          text NOT NULL DEFAULT '',
  statut             text NOT NULL DEFAULT 'a_verifier' CHECK (statut IN ('a_verifier', 'valide', 'refuse')),
  motif_refus        text,
  depose_par         uuid,
  depose_at          timestamptz NOT NULL DEFAULT now(),
  verifie_par        uuid,
  verifie_at         timestamptz,
  CHECK (inscription_id IS NOT NULL OR evt_inscription_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_evt_piece_usager ON public.evenement_pieces (document_id, inscription_id) WHERE inscription_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_evt_piece_ext ON public.evenement_pieces (document_id, evt_inscription_id) WHERE inscription_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_evt_pieces_evt ON public.evenement_pieces (evenement_id);
ALTER TABLE public.evenement_pieces ENABLE ROW LEVEL SECURITY;
-- Lecture : l'équipe, et l'usager pour ses propres documents. Écriture : uniquement par les fonctions ci-dessous.
DROP POLICY IF EXISTS "evt_pieces_lecture" ON public.evenement_pieces;
CREATE POLICY "evt_pieces_lecture" ON public.evenement_pieces FOR SELECT TO authenticated
  USING (public.auth_user_role() = 'staff'
         OR inscription_id IN (SELECT id FROM public.inscriptions WHERE user_id = auth.uid()));

-- Déposer un document (usager pour lui-même, ou équipe pour une personne inscrite à l'événement).
--   p_evt_inscription : ligne d'inscription à l'événement (équipe seulement) ; vide pour l'usager connecté.
--   Le fichier est déjà envoyé dans l'espace « evenements » : pieces/<événement>/<personne>/<fichier>.
--   Renvoie l'ancien fichier remplacé (supprimé ensuite par la tâche de la nuit).
CREATE OR REPLACE FUNCTION public.evt_deposer_piece(p_document uuid, p_evt_inscription uuid, p_chemin text, p_nom text, p_type text)
RETURNS uuid AS $$
DECLARE d public.evenement_documents; ins uuid; ext uuid; personne text; equipe boolean; resp boolean; p public.evenement_pieces; nouveau uuid;
BEGIN
  SELECT * INTO d FROM public.evenement_documents WHERE id = p_document;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document introuvable.'; END IF;
  equipe := public.auth_user_role() = 'staff';
  resp := public.auth_droit('evenements');
  IF p_evt_inscription IS NOT NULL THEN
    IF NOT equipe THEN RAISE EXCEPTION 'Réservé à l''équipe de la Handiplage.'; END IF;
    SELECT inscription_id, CASE WHEN inscription_id IS NULL THEN id END INTO ins, ext
      FROM public.evenement_inscriptions WHERE id = p_evt_inscription AND evenement_id = d.evenement_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cette personne n''est pas inscrite à l''événement.'; END IF;
  ELSE
    SELECT i.id INTO ins FROM public.inscriptions i WHERE i.user_id = auth.uid() LIMIT 1;
    IF ins IS NULL THEN RAISE EXCEPTION 'Connectez-vous à votre espace pour déposer un document.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.evenement_inscriptions WHERE evenement_id = d.evenement_id AND inscription_id = ins AND statut <> 'annule') THEN
      RAISE EXCEPTION 'Inscrivez-vous d''abord à l''événement pour déposer ce document.'; END IF;
  END IF;
  personne := COALESCE(ins::text, 'ext-' || ext::text);
  IF p_chemin IS NULL OR p_chemin NOT LIKE 'pieces/' || d.evenement_id || '/' || personne || '/%' THEN
    RAISE EXCEPTION 'Emplacement du fichier invalide.'; END IF;
  IF ins IS NOT NULL THEN
    SELECT * INTO p FROM public.evenement_pieces WHERE document_id = d.id AND inscription_id = ins FOR UPDATE;
  ELSE
    SELECT * INTO p FROM public.evenement_pieces WHERE document_id = d.id AND evt_inscription_id = ext AND inscription_id IS NULL FOR UPDATE;
  END IF;
  IF FOUND THEN
    UPDATE public.evenement_pieces SET chemin = p_chemin, nom_fichier = left(COALESCE(p_nom, ''), 200), type_mime = left(COALESCE(p_type, ''), 80),
           statut = CASE WHEN resp THEN 'valide' ELSE 'a_verifier' END, motif_refus = NULL,
           depose_par = auth.uid(), depose_at = now(),
           verifie_par = CASE WHEN resp THEN auth.uid() END, verifie_at = CASE WHEN resp THEN now() END
     WHERE id = p.id;
    nouveau := p.id;
  ELSE
    INSERT INTO public.evenement_pieces (document_id, evenement_id, inscription_id, evt_inscription_id, chemin, nom_fichier, type_mime, statut, depose_par, verifie_par, verifie_at)
    VALUES (d.id, d.evenement_id, ins, ext, p_chemin, left(COALESCE(p_nom, ''), 200), left(COALESCE(p_type, ''), 80),
            CASE WHEN resp THEN 'valide' ELSE 'a_verifier' END, auth.uid(), CASE WHEN resp THEN auth.uid() END, CASE WHEN resp THEN now() END)
    RETURNING id INTO nouveau;
  END IF;
  RETURN nouveau;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.evt_deposer_piece(uuid, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evt_deposer_piece(uuid, uuid, text, text, text) TO authenticated;

-- Responsables : valider ou refuser un document (refus : motif obligatoire, l'usager est prévenu par e-mail)
CREATE OR REPLACE FUNCTION public.evt_verifier_piece(p_id uuid, p_valide boolean, p_motif text)
RETURNS void AS $$
DECLARE p public.evenement_pieces;
BEGIN
  IF NOT public.auth_droit('evenements') THEN RAISE EXCEPTION 'Seuls les responsables (droit « Événements ») vérifient les documents.'; END IF;
  IF NOT p_valide AND length(trim(COALESCE(p_motif, ''))) = 0 THEN RAISE EXCEPTION 'Indiquez le motif du refus.'; END IF;
  UPDATE public.evenement_pieces SET statut = CASE WHEN p_valide THEN 'valide' ELSE 'refuse' END,
         motif_refus = CASE WHEN p_valide THEN NULL ELSE left(trim(p_motif), 300) END,
         verifie_par = auth.uid(), verifie_at = now()
   WHERE id = p_id RETURNING * INTO p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document introuvable.'; END IF;
  IF NOT p_valide AND p.inscription_id IS NOT NULL THEN
    BEGIN
      PERFORM net.http_post(
        url := 'https://xriecamtpxpjicvbcpxw.supabase.co/functions/v1/courriel',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyaWVjYW10cHhwamljdmJjcHh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMDAyODEsImV4cCI6MjA5ODU3NjI4MX0.qs4qmpSaYi_okzM1nhfZSUlVxGThVcjyQ79YYAE1QZU',
          'x-taches-secret', (SELECT secret::text FROM public.taches_secret WHERE id = 1)),
        body := jsonb_build_object('action', 'evenement_piece_refusee', 'id', p.id));
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;
REVOKE ALL ON FUNCTION public.evt_verifier_piece(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evt_verifier_piece(uuid, boolean, text) TO authenticated;

-- ── 4. Espace de fichiers privé « evenements » ──
--   modeles/<événement>/<fichier> : modèles à télécharger (dépôt : responsables ; lecture : tout compte connecté)
--   pieces/<événement>/<inscription usager ou ext-<ligne>>/<fichier> : documents déposés
--   (dépôt : l'usager dans son propre dossier, ou l'équipe ; lecture : l'équipe et l'usager concerné)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('evenements', 'evenements', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "evenements_depot" ON storage.objects;
CREATE POLICY "evenements_depot" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'evenements' AND (
       ((storage.foldername(name))[1] = 'modeles' AND public.auth_droit('evenements'))
    OR ((storage.foldername(name))[1] = 'pieces' AND (
          public.auth_user_role() = 'staff'
          OR (storage.foldername(name))[3] IN (SELECT id::text FROM public.inscriptions WHERE user_id = auth.uid())))));
DROP POLICY IF EXISTS "evenements_lecture" ON storage.objects;
CREATE POLICY "evenements_lecture" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'evenements' AND (
       (storage.foldername(name))[1] = 'modeles'
    OR public.auth_user_role() = 'staff'
    OR ((storage.foldername(name))[1] = 'pieces'
        AND (storage.foldername(name))[3] IN (SELECT id::text FROM public.inscriptions WHERE user_id = auth.uid()))));
DROP POLICY IF EXISTS "evenements_retrait" ON storage.objects;
CREATE POLICY "evenements_retrait" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'evenements' AND public.auth_droit('evenements'));

-- ── 5. Tâche de la nuit : fichiers à supprimer ──
-- Documents déposés des événements terminés depuis plus d'un mois (RGPD : certificats médicaux),
-- et fichiers qui ne servent plus (remplacés, événement supprimé, modèle retiré).
CREATE OR REPLACE FUNCTION public._evt_fichiers_a_supprimer()
RETURNS TABLE (chemin text) AS $$
  SELECT p.chemin FROM public.evenement_pieces p JOIN public.evenements e ON e.id = p.evenement_id
   WHERE COALESCE(e.fin, e.debut) < now() - interval '1 month'
  UNION
  SELECT o.name FROM storage.objects o
   WHERE o.bucket_id = 'evenements' AND o.created_at < now() - interval '2 days'
     AND NOT EXISTS (SELECT 1 FROM public.evenement_pieces p WHERE p.chemin = o.name)
     AND NOT EXISTS (SELECT 1 FROM public.evenement_documents d WHERE d.modele_chemin = o.name)
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, storage, pg_temp;
REVOKE ALL ON FUNCTION public._evt_fichiers_a_supprimer() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._evt_fichiers_a_supprimer() TO service_role;

-- Lignes des documents des événements terminés depuis plus d'un mois (après suppression des fichiers)
CREATE OR REPLACE FUNCTION public._evt_purger_pieces()
RETURNS int AS $$
DECLARE n int;
BEGIN
  DELETE FROM public.evenement_pieces p USING public.evenements e
   WHERE e.id = p.evenement_id AND COALESCE(e.fin, e.debut) < now() - interval '1 month';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public._evt_purger_pieces() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._evt_purger_pieces() TO service_role;

COMMIT;

-- ── Vérification (doit renvoyer 2 lignes : evenement_documents, evenement_pieces) ──
SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('evenement_documents', 'evenement_pieces') ORDER BY 1;
