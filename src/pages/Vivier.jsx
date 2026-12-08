import React, { useCallback, useEffect, useMemo, useState } from "react";
import { accord } from "../data.js";
import { Mail, Copy, Trash2, UserPlus, Send, Loader2, Plus, X, Check } from "lucide-react";
import { supabase, RESERVATION_URL } from "../supabase.js";
import { Panel, Field } from "../ui.jsx";

const POSTES = { agent: "Handiplagiste", chef: "Chef·fe d’équipe", adm: "Administratif" };
const STATUT = { en_attente: ["Demande envoyée", "warn"], oui: ["Intéressé·e", "ok"], pas_cette_annee: ["Pas cette année", "neutral"] };
const lienDe = (v) => `${RESERVATION_URL}reponse-ancien.html?j=${v.relance_jeton}`;
const mailDe = (v) => `mailto:${v.email}?subject=${encodeURIComponent(`Handiplage : saison ${v.relance_saison}`)}&body=${encodeURIComponent(
  `Bonjour ${v.prenom},\n\nVous avez travaillé avec l’équipe Handiplage du CCAS d’Antibes. Souhaitez-vous nous rejoindre pour la saison ${v.relance_saison} ?\n\nRépondez en un clic (oui, pas cette année, ou ne plus être contacté·e) :\n${lienDe(v)}\n\nBien cordialement,\nL’équipe Handiplage`)}`;

/* Vivier des anciens : personnes qui ont accepté d'être recontactées (données minimales).
   On leur demande d'abord si elles souhaitent revenir ; on invite ensuite celles qui ont dit oui. */
export default function Vivier({ saison, say, inviter }) {
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [choix, setChoix] = useState([]);
  const [filtre, setFiltre] = useState({ saison: "", poste: "", statut: "" });
  const [ajout, setAjout] = useState(null);
  const charger = useCallback(async () => {
    const { data, error } = await supabase.from("vivier").select("*").order("nom");
    if (error) { setErreur(true); setListe([]); return; }
    setErreur(false); setListe(data);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const saisons = useMemo(() => [...new Set((liste || []).flatMap((v) => v.saisons || []))].sort().reverse(), [liste]);
  const visibles = (liste || []).filter((v) => (!filtre.saison || (v.saisons || []).includes(Number(filtre.saison)))
    && (!filtre.poste || (v.postes || []).includes(filtre.poste))
    && (!filtre.statut || (filtre.statut === "aucune" ? !v.relance_statut || v.relance_saison !== saison : v.relance_statut === filtre.statut && v.relance_saison === saison)));
  const statutDe = (v) => (v.relance_saison === saison ? v.relance_statut : null);

  // « Souhaitez-vous revenir ? » : un lien personnel par personne, pour la saison à venir
  // Envoi automatique par e-mail (fonction « courriel ») ; si l’envoi n’est pas encore configuré,
  // les liens sont préparés et partent avec le bouton « Écrire » de chaque ligne
  const [envoi, setEnvoi] = useState(false);
  const envoyerEmails = async () => {
    setEnvoi(true);
    const { data, error } = await supabase.functions.invoke("courriel", { body: { action: "relancer_anciens", ids: choix, saison } });
    setEnvoi(false);
    const e = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error;
    if (e) { await demander(); say(`Envoi automatique impossible (${e}). Les liens sont préparés : utilisez « Écrire » sur chaque ligne.`); return; }
    await charger(); setChoix([]);
    say(`${accord(data.envoyes, `${data.envoyes} e-mail(s) envoyé(s)`)}${data.ignores ? `, ${accord(data.ignores, `${data.ignores} personne(s)`)} ayant déjà répondu` : ""}${data.echecs?.length ? `. Échec pour : ${data.echecs.join(", ")}` : "."}`);
  };
  const demander = async () => {
    const cibles = (liste || []).filter((v) => choix.includes(v.id));
    let echecs = 0;
    for (const v of cibles) {
      // Une personne qui a déjà répondu pour cette saison garde sa réponse
      if (v.relance_saison === saison && v.relance_statut && v.relance_statut !== "en_attente") continue;
      const jeton = v.relance_saison === saison && v.relance_jeton ? v.relance_jeton : crypto.randomUUID();
      const { error } = await supabase.from("vivier").update({ relance_statut: "en_attente", relance_saison: saison, relance_jeton: jeton, relance_at: new Date().toISOString(), reponse_at: null }).eq("id", v.id);
      if (error) echecs++;
    }
    await charger(); setChoix([]);
    say(echecs ? `${accord(echecs, `${echecs} demande(s)`)} ${echecs > 1 ? "n’ont" : "n’a"} pas pu être ${echecs > 1 ? "préparées" : "préparée"} : vérifiez la connexion internet.`
      : `Demandes préparées. Envoyez-les avec le bouton « Écrire » de chaque ligne (l’envoi automatique arrivera avec les e-mails).`);
  };
  const retirer = async (v) => {
    if (!window.confirm(`Retirer ${v.prenom} ${v.nom.toUpperCase()} des anciens handiplagistes ? Ses informations seront supprimées.`)) return;
    const { error } = await supabase.from("vivier").delete().eq("id", v.id);
    if (error) { say("Suppression impossible."); return; }
    charger(); say("Retiré·e des anciens handiplagistes.");
  };
  const majNote = async (v, note) => { if (note === v.note) return; await supabase.from("vivier").update({ note }).eq("id", v.id); charger(); };
  const copier = async (v) => { try { await navigator.clipboard.writeText(lienDe(v)); say("Lien personnel copié."); } catch { say(lienDe(v)); } };

  if (erreur) return <div className="note danger" role="alert"><span>La liste des anciens handiplagistes n’a pas pu être chargée. Vérifiez que la migration « planning lot 2 » a bien été exécutée dans Supabase.</span></div>;
  if (!liste) return <div className="panel empty-state"><Loader2 size={24} className="spin" /><p>Chargement…</p></div>;

  return (
    <div className="stack">
      <Panel title={`Anciens · ${liste.length}`} right={<button className="btn btn-ghost btn-sm" onClick={() => setAjout({ prenom: "", nom: "", email: "", telephone: "", postes: ["agent"], saisons: "", accord: false })}><Plus size={14} />Ajouter un ancien</button>} flush>
        <div className="panel-body vivier-outils">
          <p className="hint" style={{ margin: 0 }}>Personnes qui ont accepté d’être recontactées. Seules les données minimales sont gardées (nom, coordonnées, postes, saisons, note). Une personne peut demander à en sortir à tout moment.</p>
          <div className="vivier-filtres">
            <select className="select" value={filtre.saison} onChange={(e) => setFiltre({ ...filtre, saison: e.target.value })} aria-label="Saison travaillée"><option value="">Toutes les saisons</option>{saisons.map((s) => <option key={s} value={s}>Saison {s}</option>)}</select>
            <select className="select" value={filtre.poste} onChange={(e) => setFiltre({ ...filtre, poste: e.target.value })} aria-label="Poste"><option value="">Tous les postes</option>{Object.entries(POSTES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select className="select" value={filtre.statut} onChange={(e) => setFiltre({ ...filtre, statut: e.target.value })} aria-label={`Réponse pour ${saison}`}><option value="">Toutes les réponses</option><option value="aucune">Pas encore contacté·e</option>{Object.entries(STATUT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
            <button className="btn btn-primary btn-sm" disabled={!choix.length || envoi} onClick={envoyerEmails}>{envoi ? <Loader2 size={14} className="spin" /> : <Send size={14} />}Demander par e-mail s’ils souhaitent revenir ({choix.length})</button>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="data">
            <thead><tr>
              <th><input type="checkbox" aria-label="Tout sélectionner" checked={visibles.length > 0 && visibles.every((v) => choix.includes(v.id))} onChange={(e) => setChoix(e.target.checked ? visibles.map((v) => v.id) : [])} /></th>
              <th>Personne</th><th>Postes · saisons</th><th>Saison {saison}</th><th>Note</th><th className="r"><span className="sr">Actions</span></th>
            </tr></thead>
            <tbody>
              {visibles.length === 0 && <tr><td colSpan={6} className="muted">Personne pour l’instant. Les recrues qui acceptent d’être recontactées rejoignent les anciens handiplagistes à la validation de leur dossier.</td></tr>}
              {visibles.map((v) => {
                const st = statutDe(v);
                return (
                  <tr key={v.id}>
                    <td><input type="checkbox" aria-label={`Sélectionner ${v.prenom}`} checked={choix.includes(v.id)} onChange={(e) => setChoix(e.target.checked ? [...choix, v.id] : choix.filter((x) => x !== v.id))} /></td>
                    <td><b>{v.prenom} {v.nom.toUpperCase()}</b><span className="block muted small">{v.email}{v.telephone ? ` · ${v.telephone}` : ""}</span></td>
                    <td className="small">{(v.postes || []).map((p) => POSTES[p] || p).join(", ")}<span className="block muted">{(v.saisons || []).join(", ")}</span></td>
                    <td>{st ? <span className={`chip ${STATUT[st][1]}`}>{STATUT[st][0]}</span> : <span className="muted small">pas contacté·e</span>}</td>
                    <td><input className="inline-input" style={{ width: 170 }} defaultValue={v.note} placeholder="Note factuelle" aria-label={`Note sur ${v.prenom}`} onBlur={(e) => majNote(v, e.target.value)} /></td>
                    <td className="r" style={{ whiteSpace: "nowrap" }}>
                      {st === "en_attente" && <><a className="btn btn-ghost btn-sm" href={mailDe(v)}><Mail size={14} />Écrire</a><button className="icon-btn" title="Copier le lien personnel" aria-label="Copier le lien personnel" onClick={() => copier(v)}><Copy size={14} /></button></>}
                      {st === "oui" && <button className="btn btn-primary btn-sm" onClick={() => inviter(v)}><UserPlus size={14} />Inviter</button>}
                      <button className="icon-btn" title="Retirer des anciens handiplagistes" aria-label={`Retirer ${v.prenom} des anciens handiplagistes`} onClick={() => retirer(v)}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      {ajout && <Ajout ajout={ajout} setAjout={setAjout} say={say} apres={charger} />}
    </div>
  );
}

// Ajout à la main d'un ancien (par exemple une personne de la saison 2026, recrutée avant le site)
function Ajout({ ajout, setAjout, say, apres }) {
  const set = (p) => setAjout((a) => ({ ...a, ...p }));
  const enregistrer = async () => {
    if (!ajout.prenom.trim() || !ajout.nom.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ajout.email.trim())) { say("Prénom, nom et adresse e-mail valide requis."); return; }
    if (!ajout.accord) { say("La personne doit avoir donné son accord pour être recontactée."); return; }
    const saisons = ajout.saisons.split(/[ ,;]+/).map(Number).filter((n) => n > 2000 && n < 2100);
    const { error } = await supabase.from("vivier").insert({ prenom: ajout.prenom.trim(), nom: ajout.nom.trim(), email: ajout.email.trim().toLowerCase(), telephone: ajout.telephone.trim(), postes: ajout.postes, saisons });
    if (error) { say(/duplicate|unique/i.test(error.message) ? "Cette adresse est déjà parmi les anciens handiplagistes." : "Ajout impossible."); return; }
    setAjout(null); apres(); say("Ajouté·e aux anciens handiplagistes.");
  };
  return (
    <div className="drawer-wrap" onClick={() => setAjout(null)}>
      <aside className="drawer cond-form" aria-label="Ajouter un ancien" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head"><h2>Ajouter un ancien</h2><button className="icon-btn" aria-label="Fermer" onClick={() => setAjout(null)}><X size={18} /></button></div>
        <div className="panel-body">
          <div className="form-row"><Field label="Prénom"><input className="input" value={ajout.prenom} onChange={(e) => set({ prenom: e.target.value })} /></Field><Field label="Nom"><input className="input" value={ajout.nom} onChange={(e) => set({ nom: e.target.value })} /></Field></div>
          <Field label="Adresse e-mail"><input className="input" type="email" value={ajout.email} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field label="Téléphone (facultatif)"><input className="input" type="tel" value={ajout.telephone} onChange={(e) => set({ telephone: e.target.value })} /></Field>
          <Field label="Postes occupés"><div className="seg" role="group">{Object.entries(POSTES).map(([k, l]) => <button key={k} type="button" aria-pressed={ajout.postes.includes(k)} onClick={() => set({ postes: ajout.postes.includes(k) ? ajout.postes.filter((x) => x !== k) : [...ajout.postes, k] })}>{l}</button>)}</div></Field>
          <Field label="Saisons travaillées" hint="Ex. 2025, 2026"><input className="input" value={ajout.saisons} onChange={(e) => set({ saisons: e.target.value })} /></Field>
          <label className="check"><input type="checkbox" checked={ajout.accord} onChange={(e) => set({ accord: e.target.checked })} />La personne a donné son accord pour être recontactée</label>
          <div style={{ display: "flex", gap: 8 }}><button className="btn btn-primary" onClick={enregistrer}><Check size={16} />Ajouter</button><button className="btn btn-ghost" onClick={() => setAjout(null)}>Annuler</button></div>
        </div>
      </aside>
    </div>
  );
}
