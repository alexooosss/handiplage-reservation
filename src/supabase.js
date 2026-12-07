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
// Droits d'un compte de l'équipe (profils, réglés dans Réglages › Comptes de l'équipe).
// Anciens comptes sans profil : « responsable » = tous les droits, sinon Réservations seulement.
export const TOUS_DROITS = ["reservations", "messages", "groupes", "plans", "levee_suspension", "evenements", "reglement_liens", "export_adresses",
  "planning_voir", "planning_modifier", "recrutement", "reglages", "mailing", "comptes"];
export function droitsDe(s) {
  const m = s?.user?.app_metadata || {};
  if (m.role !== "staff") return [];
  if (Array.isArray(m.droits)) return m.droits;
  return m.responsable ? TOUS_DROITS : ["reservations"];
}
// Page du Planning → droit nécessaire (le reste du Planning : « Modifier le Planning »)
export function pagePermise(page, droits) {
  if (page === "recrutement") return droits.includes("recrutement");
  if (page === "reglages") return droits.includes("reglages") || droits.includes("comptes");
  return droits.includes("planning_modifier");
}
export function modeDepuisSession(s) {
  const meta = s?.user?.app_metadata || {};
  // Équipe : gestion (au moins un droit de gestion du Planning) ou lecture seule (« voir le Planning ») ;
  // sans aucun droit Planning (compte commun), le compte est renvoyé vers les Réservations
  if (meta.role === "staff") {
    const d = droitsDe(s);
    if (["planning_modifier", "recrutement", "reglages", "comptes"].some((x) => d.includes(x))) return "admin";
    return d.includes("planning_voir") ? "lecture" : null;
  }
  if (meta.role === "agent" && meta.pkey) return "agent";
  return null;
}
