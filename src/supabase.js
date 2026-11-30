import { createClient } from "@supabase/supabase-js";

// Base commune avec le site Réservation (même projet Supabase, même origine alexooosss.github.io) :
// la session ouverte sur la page de connexion de la Réservation est partagée ici.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

export const PLANNING_ID = import.meta.env.VITE_PLANNING_ID || "handiplage-antibes";

// Site Réservation : connexion, écran de choix, espace usager
export const RESERVATION_URL = import.meta.env.VITE_RESERVATION_URL || `${window.location.origin}/handiplage-reservation/`;

/**
 * Mode d'accès au Planning d'après le rôle du compte (app_metadata, modifiable seulement par
 * l'administration Supabase) :
 *   staff + responsable → "admin"   : responsable administratif, accès complet
 *   staff               → "lecture" : administratif plage, plannings en lecture seule
 *   agent               → "agent"   : handiplagiste, son planning (pkey = sa personne)
 *   user / autre        → null      : pas d'accès au Planning
 */
export function modeDepuisSession(s) {
  const meta = s?.user?.app_metadata || {};
  if (meta.role === "staff") return meta.responsable ? "admin" : "lecture";
  if (meta.role === "agent" && meta.pkey) return "agent";
  return null;
}
