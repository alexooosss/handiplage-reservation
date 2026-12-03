-- ════════════════════════════════════════════════════════════════════════
-- Migration : droit « Messages des usagers » (décembre 2026)
--   Seuls les responsables lisent et traitent les messages des usagers : le compte commun n'y a plus accès.
--   1. Le profil Responsable reçoit le droit « messages », recopié dans ses comptes.
--   2. La table « messages » n'est plus ouverte à tout le staff, mais aux comptes qui ont ce droit.
--   Les autres profils (s'il y en a) ne l'ont pas : le cocher dans Planning › Réglages › Comptes de l'équipe.
--   L'envoi des messages par les usagers (depuis leur espace, ou en réponse à un refus) n'est pas concerné :
--   ils continuent d'arriver.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor → New query → Run. Peut être relancé sans risque.
-- Les comptes responsables retrouvent l'onglet Messages à leur prochaine connexion (au plus tard dans l'heure).
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Profil Responsable : + « messages », recopié dans les comptes de ce profil
UPDATE public.profils SET droits = array_append(droits, 'messages'), updated_at = now()
WHERE systeme = 'responsable' AND NOT ('messages' = ANY (droits));

UPDATE auth.users u SET raw_app_meta_data = u.raw_app_meta_data || jsonb_build_object('droits', to_jsonb(p.droits))
FROM public.profils p
WHERE p.systeme = 'responsable'
  AND u.raw_app_meta_data ->> 'role' = 'staff'
  AND u.raw_app_meta_data ->> 'profil' = p.id::text;

-- 2. Table messages : réservée au droit « messages » (les anciens comptes « responsable » sans profil l'ont d'office)
DROP POLICY IF EXISTS "staff_full_messages" ON public.messages;
CREATE POLICY "staff_full_messages" ON public.messages
  FOR ALL
  USING (public.auth_droit('messages'))
  WITH CHECK (public.auth_droit('messages'));

COMMIT;

-- Contrôle : les profils et leurs droits
SELECT nom, droits FROM public.profils ORDER BY systeme NULLS LAST, nom;
