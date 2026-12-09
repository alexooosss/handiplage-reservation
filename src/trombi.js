import { useEffect, useState } from "react";
import { supabase } from "./supabase.js";

/* Trombinoscope : photos rangées dans le dossier privé « trombinoscope » (une par compte, table trombinoscope).
   Les adresses sont signées pour une heure ; tout le Planning partage le même cache (en-tête, Équipe, trombinoscope). */
const BUCKET = "trombinoscope";
let photos = null;          // { [user_id]: { url, chemin, maj_at } }
let charge = null;          // promesse en cours
let expire = 0;
let absente = false;        // migration pas encore exécutée
const abonnes = new Set();
const prevenir = () => abonnes.forEach((f) => f(photos));

export async function chargerPhotos(forcer = false) {
  if (!forcer && photos && Date.now() < expire) return photos;
  if (charge) return charge;
  charge = (async () => {
    const { data, error } = await supabase.from("trombinoscope").select("user_id, chemin, maj_at");
    if (error) { absente = /trombinoscope/.test(error.message || "") || error.code === "42P01" || error.code === "PGRST205"; photos = {}; return photos; }
    const lignes = data || [];
    const out = {};
    if (lignes.length) {
      const { data: urls } = await supabase.storage.from(BUCKET).createSignedUrls(lignes.map((l) => l.chemin), 3600);
      const parChemin = new Map((urls || []).filter((u) => u.signedUrl).map((u) => [u.path, u.signedUrl]));
      lignes.forEach((l) => { const url = parChemin.get(l.chemin); if (url) out[l.user_id] = { url, chemin: l.chemin, maj_at: l.maj_at }; });
    }
    photos = out; expire = Date.now() + 50 * 60 * 1000; absente = false;
    return photos;
  })().finally(() => { charge = null; prevenir(); });
  return charge;
}

/** Photos de toute l'équipe (se met à jour après un dépôt ou un retrait). */
export function usePhotos() {
  const [p, setP] = useState(photos || {});
  useEffect(() => {
    const f = (x) => setP({ ...(x || {}) });
    abonnes.add(f);
    chargerPhotos().then(f);
    return () => abonnes.delete(f);
  }, []);
  return p;
}
export const trombiIndisponible = () => absente;

/** Dépose (ou remplace) la photo d'un compte. `blob` vient du recadreur (JPEG 400 × 400). */
export async function deposerPhoto(userId, blob) {
  const { data: s } = await supabase.auth.getUser();
  const moi = s?.user?.id;
  if (!moi || !userId) throw new Error("Session expirée : reconnectez-vous.");
  const ancien = photos?.[userId]?.chemin;
  const chemin = `${userId}/${Date.now().toString(36)}.jpg`;
  const { error: eu } = await supabase.storage.from(BUCKET).upload(chemin, blob, { contentType: "image/jpeg", upsert: false });
  if (eu) throw new Error(/row-level|security|policy/i.test(eu.message || "") ? "Vous ne pouvez pas déposer cette photo." : "Photo non envoyée : vérifiez la connexion internet.");
  const maintenant = new Date().toISOString();
  const { error } = await supabase.from("trombinoscope").upsert({ user_id: userId, chemin, accord_at: maintenant, maj_at: maintenant, maj_par: moi }, { onConflict: "user_id" });
  if (error) { await supabase.storage.from(BUCKET).remove([chemin]); throw new Error("Photo non enregistrée : vérifiez la connexion internet."); }
  // L'ancien fichier : supprimé tout de suite si possible, sinon par la tâche de la nuit
  if (ancien && ancien !== chemin) supabase.storage.from(BUCKET).remove([ancien]).catch(() => {});
  await chargerPhotos(true);
}

/** Retire la photo : la sienne, ou celle d'une autre personne (responsable, avec un motif envoyé par e-mail). */
export async function retirerPhoto(userId, motif = "") {
  const ancien = photos?.[userId]?.chemin;
  const { error } = await supabase.rpc("trombi_retirer", { p_user: userId, p_motif: motif });
  if (error) throw new Error(/responsable/i.test(error.message || "") ? error.message : "Photo non retirée : vérifiez la connexion internet.");
  if (ancien) supabase.storage.from(BUCKET).remove([ancien]).catch(() => {});
  await chargerPhotos(true);
}
