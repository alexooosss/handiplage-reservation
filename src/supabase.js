import { createClient } from "@supabase/supabase-js";

// Base commune avec le site Réservation (même projet Supabase, même origine alexooosss.github.io) :
// la session ouverte sur la page de connexion de la Réservation est partagée ici.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// Espace de test : un second planning, à part (ligne « handiplage-test »). Choisi par les responsables
// (Réglages › Espace de test, ou lien « ?test=1 »), imposé aux comptes de test, interdit aux vrais agents.
const CLE_ESPACE = "planning-espace";
const lireEspace = () => {
  try {
    const q = new URLSearchParams(window.location.search).get("test");
    if (q === "1") localStorage.setItem(CLE_ESPACE, "test");
    if (q === "0") localStorage.removeItem(CLE_ESPACE);
    return localStorage.getItem(CLE_ESPACE) === "test";
  } catch { return false; }
};
export const ESPACE_TEST = lireEspace();
export const ESPACE = ESPACE_TEST ? "test" : "reel";
export const PLANNING_ID = ESPACE_TEST ? "handiplage-test" : import.meta.env.VITE_PLANNING_ID || "handiplage-antibes";
/** Passe dans l'espace de test ou en sort (recharge la page). */
export function changerEspace(test) {
  try { if (test) localStorage.setItem(CLE_ESPACE, "test"); else localStorage.removeItem(CLE_ESPACE); } catch { /* stockage indisponible */ }
  const u = new URL(window.location.href); u.searchParams.delete("test");
  window.location.replace(u.toString());
}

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
  // Compte commun de l'équipe (sans « responsable ») : pas d'accès au Planning, il est renvoyé vers les Réservations
  if (meta.role === "staff") return meta.responsable ? "admin" : null;
  if (meta.role === "agent" && meta.pkey) return "agent";
  return null;
}
