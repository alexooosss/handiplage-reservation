import React, { useCallback, useEffect, useMemo, useState } from "react";
import { UserPlus, Mail, Phone, FileText, Check, X, Printer, Settings, Shirt, ClipboardList, AlertTriangle, CheckCircle2, ExternalLink, Loader2, ChevronRight, History, Stethoscope, Trash2, Plus, Pencil } from "lucide-react";
import { supabase, RESERVATION_URL } from "../supabase.js";
import { monthName, pkey, uid, findPerson } from "../data.js";
import { PageHead, Panel } from "../ui.jsx";
import Vivier from "./Vivier.jsx";
import TenuesCommande from "./Tenues.jsx";
import VisionneuseDoc, { genreFichier } from "./VisionneuseDoc.jsx";

/* ---------- Libellés et règles (mêmes que js/recrutement.js côté recrue) ---------- */
const DOCS = [
  ["vitale", "Attestation Vitale (moins d’un an)"], ["rib", "RIB"], ["cni", "Carte d’identité recto-verso"], ["photo", "Photo d’identité"],
  ["jdc", "Attestation JDC"], ["psc1", "PSC1 (diplôme ou recyclage)"], ["non_condamnation", "Attestation de non-condamnation signée"],
  ["personne_prevenir", "Formulaire « Personne à prévenir » signé"],
];
const DOC_LIB = Object.fromEntries(DOCS);
const docsDemandes = (r) => DOCS.map(([t]) => t).filter((t) => t !== "psc1" || r.psc1_possede === true);
const FONCTIONS = { agent: "Handiplagiste", chef: "Chef·fe d’équipe", adm: "Administratif" };
const TAILLES = ["S", "M", "L", "XL", "XXL"];
const nomComplet = (r) => `${r.prenom} ${(r.nom || "").toUpperCase()}`;
const dateFr = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "—");
const formationPsc1 = (r) => {
  if (r.psc1_possede === null || r.psc1_possede === undefined) return null;
  if (!r.psc1_possede) return "Formation initiale";
  if (!r.psc1_date) return null;
  const lim = new Date(); lim.setFullYear(lim.getFullYear() - 2);
  return new Date(`${r.psc1_date}T12:00:00`) >= lim ? "Recyclage" : "Formation initiale";
};

/* ---------- Visites médicales et sessions PSC1 (migration-recrutement-rdv.sql) ---------- */
const heureFr = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || "")); return m ? `${Number(m[1])}h${m[2] === "00" ? "" : m[2]}` : ""; };
const jourFr = (iso, annee = false) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(annee ? { year: "numeric" } : {}) });
const maj1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ajoutMin = (t, n) => { const [h, m] = t.split(":").map(Number); const x = h * 60 + m + n; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
// Heures des créneaux d'une plage : de 9:00 à 12:00 toutes les 20 min → 9:00, 9:20 … 11:40 (sans « à » : un seul créneau)
export const decouperPlage = (de, a, pas) => {
  if (!/^\d{2}:\d{2}$/.test(de || "")) return [];
  if (!a || a <= de || !(pas > 0)) return [de];
  const out = [];
  for (let t = de; t < a && out.length < 60; t = ajoutMin(t, pas)) out.push(t);
  return out;
};
const TYPES_PSC1 = { initiale: "Formation initiale", recyclage: "Recyclage" };
const libelleSession = (s) => {
  if (!s) return "";
  const dates = s.date_fin && s.date_fin !== s.date ? `Du ${jourFr(s.date)} au ${jourFr(s.date_fin)}` : maj1(jourFr(s.date));
  const heures = s.heure_debut ? `${heureFr(s.heure_debut)}${s.heure_fin ? ` – ${heureFr(s.heure_fin)}` : ""}` : "";
  return dates + (heures ? `, ${heures}` : "");
};
const aujourdhuiIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const typeCle = (r) => ({ "Formation initiale": "initiale", Recyclage: "recyclage" })[formationPsc1(r)] || null;

// Mois de la saison où la personne figure dans l'équipe du planning
// La personne est retrouvée par son compte (identifiant fixe) ; le nom ne sert que pour une fiche pas encore reliée
const fichePersonne = (equipe, r) => findPerson(equipe, r.user_id, pkey({ first: r.prenom.trim(), last: r.nom.trim() }));
const moisDansEquipe = (r, months, monthTeams) => {
  return months.filter((m) => !!fichePersonne(monthTeams[m], r));
};

// Avancement d'un dossier, d'après son statut et ses documents
function avancement(r, docs) {
  const mes = docs.filter((d) => d.recrue_id === r.id);
  const attendus = docsDemandes(r);
  const valides = attendus.filter((t) => mes.some((d) => d.type === t && d.statut === "valide")).length;
  const aVerifier = mes.filter((d) => d.statut === "a_verifier").length;
  const refuses = mes.filter((d) => d.statut === "refuse").length;
  let etat;
  if (r.statut === "valide") etat = { t: "Validé", c: "ok" };
  else if (r.statut === "envoye" && aVerifier) etat = { t: "À vérifier", c: "magenta" };
  else if (r.statut === "envoye" && refuses) etat = { t: "Document à refaire", c: "warn" };
  else if (r.statut === "envoye") etat = { t: "Prêt à valider", c: "brand" };
  else if (r.statut === "en_cours") etat = { t: "Dossier en cours", c: "neutral" };
  else etat = { t: "Invitation envoyée", c: "neutral" };
  return { etat, valides, attendus: attendus.length, aVerifier, refuses, complet: valides === attendus.length };
}

// Renvoie l'invitation (ou, si le lien a déjà servi, un e-mail pour choisir son mot de passe)
async function renvoyerInvitation(r, say) {
  const { data, error } = await supabase.functions.invoke("inviter-recrue", { body: { action: "renvoyer", recrueId: r.id } });
  const erreur = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error;
  if (erreur) { say(`Renvoi impossible : ${erreur}`); return; }
  say(data?.envoi === "mot_de_passe"
    ? `E-mail envoyé à ${r.email} : ${r.prenom} y trouvera un lien pour choisir son mot de passe, puis arrivera sur son dossier.`
    : `Nouvelle invitation envoyée à ${r.email}.`);
}

export default function Recrutement({ months, monthTeams, setMonthTeams, archives = [], say, chargerComptes, season }) {
  const [recrues, setRecrues] = useState(null);
  const [docs, setDocs] = useState([]);
  const [config, setConfig] = useState(null);
  const [rdv, setRdv] = useState({ actif: false, visites: [], sessions: [] });
  const [erreur, setErreur] = useState(false);
  const [onglet, setOnglet] = useState("dossiers");
  const [ouvert, setOuvert] = useState(null);   // id de la recrue affichée dans la fiche
  const [prefill, setPrefill] = useState(null); // ancien à réinviter (depuis le vivier)
  const saison = Number((season?.open || "").slice(0, 4)) || new Date().getFullYear();

  const charger = useCallback(async () => {
    const [r, d, c, v, s, vis] = await Promise.all([
      supabase.from("recrues").select("*").order("created_at", { ascending: false }),
      supabase.from("recrue_documents").select("*").order("created_at"),
      supabase.from("recrutement_config").select("*").eq("id", 1).maybeSingle(),
      supabase.from("recrutement_visites").select("*").order("date").order("heure"),
      supabase.from("recrutement_psc1_sessions").select("*").order("date"),
      supabase.from("recrutement_visites").select("sur_place").limit(1),
    ]);
    if (r.error || d.error) { setErreur(true); setRecrues([]); return; }
    setErreur(false); setRecrues(r.data); setDocs(d.data); setConfig(c.data || {});
    // Sans la migration « recrutement-rdv » : l'ancien fonctionnement (date de visite saisie à la main)
    const inscrits = {};
    r.data.forEach((x) => { if (x.psc1_session_id) inscrits[x.psc1_session_id] = (inscrits[x.psc1_session_id] || 0) + 1; });
    // visio : migration-visites-visio.sql passée (visite en visio par défaut, « sur place » coché à la main)
    setRdv({ actif: !v.error && !s.error, visio: !vis.error, visites: v.data || [], sessions: s.data || [], inscrits });
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const aVerifier = (recrues || []).filter((r) => avancement(r, docs).aVerifier > 0).length;

  return (
    <>
      <PageHead title="Recrutement" sub="Invitez les recrues, vérifiez leurs documents, puis validez leur dossier : la personne rejoint l’équipe et accède à son planning.">
        <div className="seg" role="group" aria-label="Sections du recrutement">
          {[["dossiers", "Dossiers", ClipboardList], ["inviter", "Inviter", UserPlus], ["anciens", "Anciens", History], ["rdv", "Visites et PSC1", Stethoscope], ["tenues", "Commande des tenues", Shirt], ["reglages", "Réglages", Settings]].map(([k, l, I]) => (
            <button key={k} aria-pressed={onglet === k} onClick={() => { setOnglet(k); if (k !== "inviter") setPrefill(null); }}><I size={15} />{l}{k === "dossiers" && aVerifier ? ` · ${aVerifier} à vérifier` : ""}</button>
          ))}
        </div>
      </PageHead>

      {erreur && <div className="note danger" role="alert"><AlertTriangle size={16} /><span>Les dossiers n’ont pas pu être chargés. Vérifiez que la migration « recrutement » a bien été exécutée dans Supabase, puis rechargez la page.</span></div>}
      {recrues === null && <div className="panel empty-state"><Loader2 size={24} className="spin" /><p>Chargement des dossiers…</p></div>}

      {recrues && onglet === "dossiers" && <Dossiers recrues={recrues} docs={docs} rdv={rdv} months={months} monthTeams={monthTeams} ouvrir={setOuvert} inviter={() => setOnglet("inviter")} say={say} />}
      {recrues && onglet === "inviter" && <Inviter key={prefill?.id || "nouveau"} prefill={prefill} months={months} say={say} apres={() => { charger(); setPrefill(null); setOnglet("dossiers"); }} />}
      {onglet === "anciens" && <Vivier saison={saison} say={say} inviter={(v) => { setPrefill(v); setOnglet("inviter"); }} />}
      {recrues && onglet === "rdv" && <RendezVous rdv={rdv} recrues={recrues} say={say} recharger={charger} />}
      {recrues && onglet === "tenues" && <TenuesCommande recrues={recrues.filter((r) => !r.saison || r.saison === saison)} saison={saison} say={say} recharger={charger} />}
      {recrues && onglet === "reglages" && config && <Reglages config={config} say={say} apres={charger} />}

      {ouvert && recrues && (
        <Fiche key={ouvert} r={recrues.find((x) => x.id === ouvert)} docs={docs.filter((d) => d.recrue_id === ouvert)} config={config || {}} rdv={rdv}
          months={months} archives={archives} monthTeams={monthTeams} setMonthTeams={setMonthTeams} say={say} recharger={charger} chargerComptes={chargerComptes} fermer={() => setOuvert(null)} />
      )}
    </>
  );
}

/* ---------- Liste des dossiers ---------- */
function Dossiers({ recrues, docs, rdv, months = [], monthTeams = {}, ouvrir, inviter, say }) {
  if (!recrues.length) {
    return (
      <div className="panel empty-state">
        <UserPlus size={28} />
        <h2>Aucune recrue pour l’instant</h2>
        <p className="muted">Invitez les personnes recrutées : elles reçoivent un e-mail pour remplir leur dossier en ligne.</p>
        <button className="btn btn-primary" onClick={inviter}><UserPlus size={16} />Inviter une recrue</button>
      </div>
    );
  }
  return (
    <Panel flush>
      <div style={{ overflowX: "auto" }}>
        <table className="data">
          <thead><tr><th>Personne</th><th>Fonction</th><th>Contrat</th><th>Avancement</th><th>Documents</th><th>PSC1</th><th>Visite médicale</th></tr></thead>
          <tbody>
            {recrues.map((r) => {
              const a = avancement(r, docs);
              return (
                <tr key={r.id}>
                  <td><button className="btn btn-quiet btn-sm rec-nom" onClick={() => ouvrir(r.id)}>{nomComplet(r)}<span className="rec-ouvrir">Ouvrir le dossier<ChevronRight size={14} /></span></button></td>
                  <td>{FONCTIONS[r.fonction]}</td>
                  <td>
                    {r.mois.map((m) => monthName(m)).join(", ") || "—"}
                    {r.statut === "valide" && (() => {
                      const dans = moisDansEquipe(r, months, monthTeams);
                      return dans.length
                        ? <span className="rec-equipe-txt">Équipe : {dans.map(monthName).join(", ")}</span>
                        : <span className="rec-equipe-txt warn">Dans aucune équipe</span>;
                    })()}
                  </td>
                  <td>
                    <span className={`chip ${a.etat.c}`}>{a.etat.t}</span>
                    {r.statut === "invite" && <button className="btn btn-quiet btn-sm rec-renvoyer" onClick={() => renvoyerInvitation(r, say)}><Mail size={14} />Renvoyer<span className="sr"> l’invitation à {nomComplet(r)}</span></button>}
                  </td>
                  <td>{a.valides} / {a.attendus} validés{a.aVerifier ? ` · ${a.aVerifier} à vérifier` : ""}{a.refuses ? ` · ${a.refuses} refusé${a.refuses > 1 ? "s" : ""}` : ""}</td>
                  <td>{(() => {
                    const s = rdv.actif && rdv.sessions.find((x) => x.id === r.psc1_session_id);
                    return <>{formationPsc1(r) || "—"}{r.formation_psc1 ? " ✓" : ""}
                      {s ? <span className="rec-equipe-txt">{maj1(jourFr(s.date))}</span> : rdv.actif && formationPsc1(r) && r.statut !== "valide" && !r.formation_psc1 ? <span className="rec-equipe-txt ambre">Session à choisir</span> : null}</>;
                  })()}</td>
                  <td>{(() => {
                    const v = rdv.actif && rdv.visites.find((x) => x.recrue_id === r.id);
                    if (v) return <>{dateFr(v.date)}<span className="rec-equipe-txt">à {heureFr(v.heure)}{rdv.visio ? (v.sur_place ? " · sur place" : " · visio") : ""}</span></>;
                    return r.visite_medicale ? dateFr(r.visite_medicale) : "—";
                  })()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* ---------- Invitation ---------- */
function Inviter({ months, say, apres, prefill }) {
  const [f, setF] = useState(prefill
    ? { prenom: prefill.prenom, nom: prefill.nom, email: prefill.email, fonction: ["chef", "adm", "agent"].find((p) => (prefill.postes || []).includes(p)) || "agent", mois: [] }
    : { prenom: "", nom: "", email: "", fonction: "agent", mois: [] });
  const [envoi, setEnvoi] = useState(false);
  const [msg, setMsg] = useState(null);
  const inviter = async (e) => {
    e.preventDefault();
    if (!f.prenom.trim() || !f.nom.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) { setMsg({ ok: false, t: "Indiquez le prénom, le nom et une adresse e-mail valide." }); return; }
    if (!f.mois.length) { setMsg({ ok: false, t: "Cochez au moins un mois de contrat." }); return; }
    setEnvoi(true); setMsg(null);
    const { data, error } = await supabase.functions.invoke("inviter-recrue", { body: f });
    setEnvoi(false);
    const erreur = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error;
    if (erreur) { setMsg({ ok: false, t: `L’invitation n’a pas pu être envoyée : ${erreur}` }); return; }
    say(data?.compteExistant
      ? `${f.prenom} avait déjà un compte : son nouveau dossier l’attend à sa prochaine connexion.`
      : `Invitation envoyée à ${f.email}. ${f.prenom} va recevoir un e-mail pour créer son mot de passe et remplir son dossier.`);
    apres();
  };
  return (
    <Panel title="Inviter une recrue">
      <form className="stack" style={{ gap: 14, maxWidth: 560 }} onSubmit={inviter} noValidate>
        <div className="split">
          <label className="field"><span className="field-label">Prénom</span><input className="input" value={f.prenom} onChange={(e) => setF({ ...f, prenom: e.target.value })} autoComplete="off" /></label>
          <label className="field"><span className="field-label">Nom</span><input className="input" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} autoComplete="off" /></label>
        </div>
        <label className="field"><span className="field-label">Adresse e-mail</span><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" /><span className="hint">L’invitation part à cette adresse. La personne s’en servira ensuite pour se connecter.</span></label>
        <label className="field"><span className="field-label">Fonction</span>
          <select className="select" value={f.fonction} onChange={(e) => setF({ ...f, fonction: e.target.value })}>
            {Object.entries(FONCTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <fieldset className="field rec-mois">
          <legend className="field-label">Mois du contrat</legend>
          {months.map((m) => (
            <label key={m} className="check"><input type="checkbox" checked={f.mois.includes(m)} onChange={(e) => setF({ ...f, mois: e.target.checked ? [...f.mois, m].sort() : f.mois.filter((x) => x !== m) })} />{monthName(m)} {m.slice(0, 4)}</label>
          ))}
        </fieldset>
        {msg && <p className={msg.ok ? "ok-txt" : "field-error"} role="alert">{msg.t}</p>}
        <button className="btn btn-primary" type="submit" disabled={envoi} style={{ alignSelf: "flex-start" }}>{envoi ? <><Loader2 size={16} className="spin" />Envoi…</> : <><Mail size={16} />Envoyer l’invitation</>}</button>
      </form>
    </Panel>
  );
}

/* ---------- Fiche d'une recrue ---------- */
function Fiche({ r, docs, config, rdv = { actif: false, visites: [], sessions: [] }, months = [], archives = [], monthTeams, setMonthTeams, say, recharger, chargerComptes, fermer }) {
  const [motifs, setMotifs] = useState({});
  const [admin, setAdmin] = useState({ visite_medicale: r?.visite_medicale || "", formation_handiplagiste: !!r?.formation_handiplagiste, formation_psc1: !!r?.formation_psc1, note_interne: r?.note_interne || "" });
  // Rendez-vous choisis (par la recrue ou attribués ici) : modifiables par le ou la responsable, sans e-mail
  const maVisite = rdv.visites.find((v) => v.recrue_id === r?.id) || null;
  const [visiteSel, setVisiteSel] = useState(maVisite?.id || "");
  const [sessionSel, setSessionSel] = useState(r?.psc1_session_id || "");
  const [surPlace, setSurPlace] = useState(!!maVisite?.sur_place);
  const [occupe, setOccupe] = useState(false);
  const [vue, setVue] = useState(null);         // index du document ouvert dans la visionneuse
  // Liens temporaires vers les fichiers, demandés un par un, seulement quand un document est affiché
  // (rien n'est téléchargé à l'ouverture de la fiche ; un document déjà vu n'est pas redemandé)
  const [urls, setUrls] = useState({});
  const chargerUrl = useCallback(async (d) => {
    const { data, error } = await supabase.storage.from("recrutement").createSignedUrl(d.chemin, 3600);
    if (error || !data?.signedUrl) { setUrls((u) => ({ ...u, [d.id]: "erreur" })); return; }
    setUrls((u) => ({ ...u, [d.id]: data.signedUrl }));
  }, []);
  // Échap ferme la fiche, sauf quand la visionneuse est ouverte (elle se ferme seule)
  useEffect(() => { const k = (e) => e.key === "Escape" && vue === null && fermer(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [fermer, vue]);
  if (!r) return null;
  const a = avancement(r, docs);
  // Ordre de lecture : celui de la liste des documents demandés
  const ordre = docsDemandes(r).flatMap((t) => docs.filter((d) => d.type === t));

  const decider = async (d, ok, motifSaisi) => {
    const motif = (motifSaisi ?? motifs[d.id] ?? "").trim();
    if (!ok && !motif) { say("Indiquez le motif du refus : la recrue le verra dans son dossier."); return false; }
    const { error } = await supabase.from("recrue_documents").update({ statut: ok ? "valide" : "refuse", motif_refus: ok ? "" : motif, verifie_at: new Date().toISOString() }).eq("id", d.id);
    if (error) { say("La décision n’a pas pu être enregistrée."); return false; }
    await recharger();
    say(ok ? `${DOC_LIB[d.type]} validé.` : `${DOC_LIB[d.type]} refusé. Pensez à prévenir ${r.prenom} (bouton « Prévenir par e-mail »).`);
    return true;
  };
  const enregistrerAdmin = async () => {
    // Avec les rendez-vous, la date de visite vient du créneau choisi (choisir_visite), pas d'une saisie libre
    const { visite_medicale, ...suivi } = admin;
    const { error } = await supabase.from("recrues").update(rdv.actif ? suivi : { ...suivi, visite_medicale: visite_medicale || null }).eq("id", r.id);
    if (error) { say("Enregistrement impossible."); return; }
    if (rdv.actif && visiteSel !== (maVisite?.id || "")) {
      const { error: e } = await supabase.rpc("choisir_visite", { p_recrue: r.id, p_visite: visiteSel || null });
      if (e) { await recharger(); say(`Visite médicale non enregistrée : ${e.message}`); return; }
    }
    // Visio par défaut ; « sur place » quand la recrue a appelé pour dire qu'elle ne peut pas la faire en visio
    const surPlaceChange = rdv.visio && visiteSel && (visiteSel !== (maVisite?.id || "") ? surPlace : surPlace !== !!maVisite?.sur_place);
    if (surPlaceChange) {
      const { error: e } = await supabase.from("recrutement_visites").update({ sur_place: surPlace }).eq("id", visiteSel);
      if (e) { await recharger(); say("Le mode de la visite (visio ou sur place) n’a pas pu être enregistré."); return; }
    }
    if (rdv.actif && sessionSel !== (r.psc1_session_id || "")) {
      const { error: e } = await supabase.rpc("choisir_psc1", { p_recrue: r.id, p_session: sessionSel || null });
      if (e) { await recharger(); say(`Session PSC1 non enregistrée : ${e.message}`); return; }
    }
    await recharger();
    say(rdv.actif && (visiteSel !== (maVisite?.id || "") || sessionSel !== (r.psc1_session_id || "") || surPlaceChange)
      ? `Suivi enregistré. Pensez à prévenir ${r.prenom} du changement par téléphone.` : "Suivi enregistré.");
  };
  // Valider : la personne rejoint l'équipe de chaque mois du contrat, puis son compte devient handiplagiste
  const valider = async () => {
    if (!a.complet) { say("Tous les documents doivent être validés avant de valider le dossier."); return; }
    setOccupe(true);
    const personne = { first: r.prenom.trim(), last: r.nom.trim() };
    const cle = pkey(personne);
    // D'abord le compte (la base peut refuser), ensuite seulement l'équipe du Planning
    const { error } = await supabase.rpc("valider_recrue", { p_id: r.id, p_pkey: cle });
    if (error) { setOccupe(false); say(`Validation impossible : ${error.message}`); return; }
    setMonthTeams((mt) => {
      const next = { ...mt };
      r.mois.filter((m) => !archives.some((x) => x.mk === m)).forEach((m) => {
        const equipe = next[m] || [];
        const deja = fichePersonne(equipe, r);
        next[m] = deja ? equipe.map((p) => (p === deja ? { ...p, uid: r.user_id || p.uid } : p))
          : [...equipe, { id: uid(), uid: r.user_id || null, ...personne, role: r.fonction, restDay: 2 }];
      });
      return next;
    });
    setOccupe(false);
    await recharger();
    chargerComptes?.();
    say(`${r.prenom} rejoint l’équipe (${r.mois.map(monthName).join(", ")}) et peut se connecter à son planning.`);
  };

  // Ajouter / retirer la personne de l'équipe d'un mois (même fiche que la page Équipe)
  const basculerEquipe = (m, ajouter) => {
    const personne = { first: r.prenom.trim(), last: r.nom.trim() };
    setMonthTeams((mt) => {
      const equipe = mt[m] || [];
      const fiche = fichePersonne(equipe, r);
      if (ajouter) return fiche ? mt : { ...mt, [m]: [...equipe, { id: uid(), uid: r.user_id || null, ...personne, role: r.fonction, restDay: 2 }] };
      return { ...mt, [m]: equipe.filter((p) => p !== fiche) };
    });
    say(ajouter ? `${r.prenom} ajouté·e à l’équipe de ${monthName(m).toLowerCase()}. Pensez à générer ou ajuster le planning du mois.`
                : `${r.prenom} retiré·e de l’équipe de ${monthName(m).toLowerCase()}.`);
  };

  const lienConnexion = `${RESERVATION_URL}login.html`;
  const refuses = docs.filter((d) => d.statut === "refuse");
  const mailRefus = `mailto:${r.email}?subject=${encodeURIComponent("Handiplage : document à refaire pour votre dossier")}&body=${encodeURIComponent(
    `Bonjour ${r.prenom},\n\nUn ou plusieurs documents de votre dossier de recrutement doivent être refaits :\n\n${refuses.map((d) => `- ${DOC_LIB[d.type]} : ${d.motif_refus}`).join("\n")}\n\nConnectez-vous pour déposer les nouveaux documents : ${lienConnexion}\n\nBien cordialement,\nL’équipe Handiplage`)}`;
  const mailRelance = `mailto:${r.email}?subject=${encodeURIComponent("Handiplage : votre dossier de recrutement")}&body=${encodeURIComponent(
    `Bonjour ${r.prenom},\n\nVotre dossier de recrutement n’est pas encore complet${config.limite_documents ? ` (à remettre avant le ${dateFr(config.limite_documents)})` : ""}.\n\nConnectez-vous pour le compléter : ${lienConnexion}\nSi vous n’avez pas encore créé votre mot de passe, utilisez le lien reçu par e-mail ou « Mot de passe oublié ? ».\n\nBien cordialement,\nL’équipe Handiplage`)}`;

  const ligne = (label, val) => <div className="rec-kv"><span>{label}</span><b>{val || "—"}</b></div>;
  return (
    <div className="drawer-wrap" onClick={fermer}>
      <aside className="drawer rec-fiche" aria-label={`Dossier de ${nomComplet(r)}`} onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <h2>{nomComplet(r)}</h2>
          <div className="right"><span className={`chip ${a.etat.c}`}>{a.etat.t}</span><button className="icon-btn" aria-label="Fermer" onClick={fermer}><X size={18} /></button></div>
        </div>
        <div className="panel-body stack" style={{ gap: 18 }}>
          <p className="muted">{FONCTIONS[r.fonction]} · {r.mois.map((m) => monthName(m)).join(", ")} {r.saison} · <a href={`mailto:${r.email}`}>{r.email}</a></p>
          <div className="rec-actions-fiche">
            {r.telephone && <a className="btn btn-ghost btn-sm" href={`tel:${r.telephone.replace(/\s/g, "")}`}><Phone size={15} />Appeler</a>}
            {r.statut !== "valide" && <button className="btn btn-ghost btn-sm" onClick={() => renvoyerInvitation(r, say)}><Mail size={15} />Renvoyer l’invitation</button>}
            {r.statut !== "valide" && <a className="btn btn-ghost btn-sm" href={mailRelance}><Mail size={15} />Écrire une relance</a>}
            {refuses.length > 0 && <a className="btn btn-ghost btn-sm" href={mailRefus}><Mail size={15} />Prévenir par e-mail ({refuses.length} à refaire)</a>}
          </div>

          <section><h3 className="rec-h3">1. Coordonnées</h3>
            {ligne("Naissance", r.date_naissance && dateFr(r.date_naissance))}{ligne("Téléphone", r.telephone)}{ligne("Adresse", [r.adresse, r.code_postal, r.ville].filter(Boolean).join(", "))}
          </section>
          <section><h3 className="rec-h3">2. Personne à prévenir</h3>
            {ligne("Nom", r.urgence_nom)}{ligne("Lien", r.urgence_lien)}{ligne("Téléphone", r.urgence_tel)}
          </section>
          <section><h3 className="rec-h3">3. Tenue</h3>
            {ligne("T-shirt", r.tshirt_taille && `${r.tshirt_taille} · ${r.tshirt_coton ?? "?"} coton + ${r.tshirt_antiuv ?? "?"} anti-UV`)}{ligne("Short", r.short_taille)}{ligne("Tour de tête", r.tour_tete)}{ligne("Pointure", r.pointure)}
          </section>
          <section><h3 className="rec-h3">4. PSC1</h3>
            {ligne("PSC1", r.psc1_possede === null ? null : r.psc1_possede ? `Oui, le ${dateFr(r.psc1_date)}` : "Non")}{ligne("Formation à suivre", formationPsc1(r))}
            {rdv.actif && ligne("Session", (() => { const x = rdv.sessions.find((y) => y.id === r.psc1_session_id); return x ? `${libelleSession(x)}${x.lieu ? ` · ${x.lieu}` : ""}` : "Pas encore choisie"; })())}
          </section>

          <section><h3 className="rec-h3">5. Documents · {a.valides} / {a.attendus} validés</h3>
            <ul className="rec-docs-admin">
              {docsDemandes(r).map((t) => {
                const fichiers = docs.filter((d) => d.type === t);
                return (
                  <li key={t}>
                    <b>{DOC_LIB[t]}</b>
                    {!fichiers.length && <span className="muted"> · pas encore déposé</span>}
                    {fichiers.map((d) => {
                      const genre = genreFichier(d);
                      const ouvrirVue = () => setVue(ordre.findIndex((x) => x.id === d.id));
                      return (
                        <div key={d.id} className="rec-doc-carte">
                          <button type="button" className="rec-doc-vignette" onClick={ouvrirVue} title="Ouvrir en grand" aria-label={`Ouvrir en grand : ${DOC_LIB[t]}`}>
                            <span aria-hidden="true">{genre === "pdf" ? "PDF" : genre === "image" ? "IMG" : "HEIC"}</span>
                          </button>
                          <div className="rec-doc-meta">
                            <span className="rec-doc-nom">{d.nom_fichier || "fichier"}</span>
                            {d.statut === "valide" && <span className="chip ok"><Check size={13} />Validé</span>}
                            {d.statut === "refuse" && <span className="chip warn">Refusé : {d.motif_refus}</span>}
                            <button type="button" className={`btn btn-sm ${d.statut === "a_verifier" ? "btn-primary" : "btn-ghost"}`} onClick={ouvrirVue}>
                              <FileText size={14} />{d.statut === "a_verifier" ? "Vérifier le document" : "Voir le document"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </li>
                );
              })}
            </ul>
          </section>

          <section><h3 className="rec-h3">Suivi par le responsable</h3>
            <div className="stack" style={{ gap: 10 }}>
              {rdv.actif ? (() => {
                const auj = aujourdhuiIso();
                const libres = rdv.visites.filter((v) => v.id === maVisite?.id || (!v.recrue_id && v.date >= auj));
                const type = typeCle(r);
                const inscrits = (id) => (rdv.inscrits?.[id] || 0);
                const options = (t) => rdv.sessions.filter((s) => s.type === t && (s.id === r.psc1_session_id || s.date >= auj));
                return <>
                  <label className="field"><span className="field-label">Visite médicale</span>
                    <select className="select" value={visiteSel} onChange={(e) => { setVisiteSel(e.target.value); setSurPlace(e.target.value === maVisite?.id ? !!maVisite?.sur_place : false); }}>
                      <option value="">Aucun rendez-vous</option>
                      {libres.map((v) => <option key={v.id} value={v.id}>{maj1(jourFr(v.date))} à {heureFr(v.heure)}{!rdv.visio && v.lieu ? ` · ${v.lieu}` : ""}</option>)}
                    </select>
                    <span className="hint">{maVisite ? `Rendez-vous ${maVisite.choisi_at ? "fixé" : "attribué"}. Un changement ici n’envoie pas d’e-mail : prévenez ${r.prenom} par téléphone.` : "Créneaux libres créés dans l’onglet « Visites et PSC1 »."}</span>
                  </label>
                  {rdv.visio && visiteSel && (() => {
                    const lieu = rdv.visites.find((v) => v.id === visiteSel)?.lieu;
                    return <label className="check"><input type="checkbox" checked={surPlace} onChange={(e) => setSurPlace(e.target.checked)} />
                      Sur place{lieu ? ` (${lieu})` : ""} : {r.prenom} ne peut pas faire la visite en visio</label>;
                  })()}
                  <label className="field"><span className="field-label">Session PSC1{type ? ` (conseillée : ${TYPES_PSC1[type].toLowerCase()})` : ""}</span>
                    <select className="select" value={sessionSel} onChange={(e) => setSessionSel(e.target.value)}>
                      <option value="">Aucune session</option>
                      {Object.entries(TYPES_PSC1).map(([t, l]) => options(t).length > 0 && (
                        <optgroup key={t} label={l}>{options(t).map((s) => <option key={s.id} value={s.id}>{libelleSession(s)}{s.lieu ? ` · ${s.lieu}` : ""} · {inscrits(s.id)} inscrit·e{inscrits(s.id) > 1 ? "s" : ""}</option>)}</optgroup>
                      ))}
                    </select>
                  </label>
                </>;
              })() : (
                <label className="field"><span className="field-label">Date de la visite médicale</span><input className="input" type="date" value={admin.visite_medicale || ""} onChange={(e) => setAdmin({ ...admin, visite_medicale: e.target.value })} /></label>
              )}
              <label className="check"><input type="checkbox" checked={admin.formation_handiplagiste} onChange={(e) => setAdmin({ ...admin, formation_handiplagiste: e.target.checked })} />Formation Handiplagiste suivie</label>
              <label className="check"><input type="checkbox" checked={admin.formation_psc1} onChange={(e) => setAdmin({ ...admin, formation_psc1: e.target.checked })} />Formation PSC1 suivie ({formationPsc1(r)?.toLowerCase() || "à déterminer"})</label>
              <label className="field"><span className="field-label">Note interne</span><textarea className="input" rows={2} value={admin.note_interne} onChange={(e) => setAdmin({ ...admin, note_interne: e.target.value })} /></label>
              <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={enregistrerAdmin}>Enregistrer le suivi</button>
            </div>
          </section>

          {r.statut === "valide" && (
            <section><h3 className="rec-h3">Équipes du planning</h3>
              <p className="hint" style={{ marginBottom: 8 }}>Cochez les mois où {r.prenom} doit apparaître dans le planning ({FONCTIONS[r.fonction].toLowerCase()}). Le jour de repos se règle ensuite dans la page Équipe.</p>
              <div className="rec-equipes">
                {months.map((m) => {
                  const dedans = !!fichePersonne(monthTeams[m], r);
                  const fige = archives.some((x) => x.mk === m);
                  return (
                    <label key={m} className={`rec-equipe${dedans ? " on" : ""}${fige ? " fige" : ""}`}>
                      <input type="checkbox" checked={dedans} disabled={fige} onChange={(e) => basculerEquipe(m, e.target.checked)} />
                      <span>{monthName(m)}</span>
                      {fige && <small>mois validé</small>}
                      {!fige && r.mois.includes(m) && <small>contrat</small>}
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          {r.statut !== "valide" && (
            <section className="rec-valider">
              {!a.complet && <p className="note warn"><AlertTriangle size={16} /><span>Validez d’abord tous les documents ({a.valides} / {a.attendus}).</span></p>}
              <button className="btn btn-primary" disabled={!a.complet || occupe} onClick={valider}><CheckCircle2 size={17} />Valider le dossier et ajouter à l’équipe</button>
              <p className="hint">{r.prenom} rejoint l’équipe de {r.mois.map((m) => monthName(m).toLowerCase()).join(", ")} et pourra se connecter à son planning.</p>
            </section>
          )}
        </div>
        {vue !== null && ordre[vue] && (
          <VisionneuseDoc docs={ordre} urls={urls} chargerUrl={chargerUrl} depart={vue} titre={nomComplet(r)} libelles={DOC_LIB}
            onDecider={decider} fermer={() => setVue(null)} />
        )}
      </aside>
    </div>
  );
}

/* ---------- Commande des tenues ---------- */
/* Réglages du recrutement, aussi affichés dans la page Réglages (onglet Recrutement) */
export function ReglagesRecrutement({ say }) {
  const [config, setConfig] = useState(null);
  const charger = useCallback(() => supabase.from("recrutement_config").select("*").eq("id", 1).maybeSingle().then(({ data }) => setConfig(data || {})), []);
  useEffect(() => { charger(); }, [charger]);
  if (!config) return <div className="panel empty-state"><Loader2 size={24} className="spin" /><p>Chargement…</p></div>;
  return <Reglages config={config} say={say} apres={charger} />;
}

/* ---------- Réglages de la saison ---------- */
function Reglages({ config, say, apres }) {
  const [c, setC] = useState({ ...config });
  const champ = (k, label, type = "text", hint) => (
    <label className="field"><span className="field-label">{label}</span>
      {type === "textarea" ? <textarea className="input" rows={2} value={c[k] || ""} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
        : <input className="input" type={type} value={c[k] || ""} onChange={(e) => setC({ ...c, [k]: e.target.value })} />}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
  const enregistrer = async () => {
    const { id, ...reste } = c;
    const { error } = await supabase.from("recrutement_config").update({ ...reste, limite_tenue: reste.limite_tenue || null, limite_documents: reste.limite_documents || null }).eq("id", 1);
    if (error) { say("Enregistrement impossible."); return; }
    apres(); say("Réglages enregistrés : les recrues les voient dans leur dossier.");
  };
  return (
    <Panel title="Dossiers des recrues : dates et coordonnées">
      <div className="stack" style={{ gap: 14, maxWidth: 640 }}>
        <div className="split">{champ("limite_tenue", "Date limite pour les tailles de tenue", "date")}{champ("limite_documents", "Date limite pour les documents", "date")}</div>
        <div className="split">{champ("telephone_service", "Téléphone du service")}{champ("email_service", "E-mail du service", "email")}</div>
        {champ("formation_handiplagiste", "Formation Handiplagiste (date, horaires, lieu)", "textarea", "Ex. : jeudi 11 juin 2026 de 8h30 à 17h, base nautique, bd James Wyllie.")}
        <p className="hint" style={{ margin: 0 }}>Les sessions PSC1 et les rendez-vous de visite médicale se créent dans l’onglet « Visites et PSC1 » du Recrutement : les recrues y choisissent leur date.</p>
        <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={enregistrer}>Enregistrer</button>
      </div>
    </Panel>
  );
}

/* ---------- Visites médicales et sessions PSC1 ---------- */
function RendezVous({ rdv, recrues, say, recharger }) {
  const auj = aujourdhuiIso();
  const [passes, setPasses] = useState(false);
  const [v, setV] = useState({ date: "", de: "09:00", a: "12:00", pas: 20, lieu: "" });
  const [s, setS] = useState({ type: "initiale", date: "", date_fin: "", heure_debut: "08:30", heure_fin: "17:00", lieu: "" });
  const [occupe, setOccupe] = useState(false);
  // Modification en cours : { quoi: "visite" | "jour" | "session", ...champs }
  const [ed, setEd] = useState(null);
  const nomDe = (id) => { const r = recrues.find((x) => x.id === id); return r ? nomComplet(r) : "Recrue"; };
  const h5 = (t) => String(t || "").slice(0, 5);
  const champEd = (k) => ({ value: ed?.[k] ?? "", onChange: (e) => setEd({ ...ed, [k]: e.target.value }) });
  const recruesTriees = [...recrues].sort((a, b) => nomComplet(a).localeCompare(nomComplet(b), "fr"));
  const heures = decouperPlage(v.de, v.a, Number(v.pas));
  const existe = (h) => rdv.visites.some((x) => x.date === v.date && String(x.heure).slice(0, 5) === h);
  const nouvelles = heures.filter((h) => !existe(h));

  if (!rdv.actif) {
    return <div className="note warn" role="alert"><AlertTriangle size={16} /><span>Pour proposer des dates aux recrues, exécutez d’abord la migration « migration-recrutement-rdv.sql » dans Supabase, puis rechargez la page.</span></div>;
  }

  const creerVisites = async (e) => {
    e.preventDefault();
    if (!v.date) { say("Choisissez la date des rendez-vous."); return; }
    if (!nouvelles.length) { say(heures.length ? "Ces créneaux existent déjà." : "Indiquez l’heure du premier rendez-vous."); return; }
    setOccupe(true);
    const { error } = await supabase.from("recrutement_visites").insert(nouvelles.map((h) => ({ date: v.date, heure: h, lieu: v.lieu.trim() })));
    setOccupe(false);
    if (error) { say("Les créneaux n’ont pas pu être créés."); return; }
    await recharger();
    setV({ ...v, date: "" });
    say(`${nouvelles.length} créneau${nouvelles.length > 1 ? "x" : ""} de visite médicale ajouté${nouvelles.length > 1 ? "s" : ""} le ${jourFr(v.date)}. Les recrues peuvent les choisir dans leur dossier.`);
  };
  const supprimerVisite = async (x) => {
    if (x.recrue_id && !window.confirm(`${nomDe(x.recrue_id)} a choisi ce rendez-vous. Le supprimer quand même ? Pensez à prévenir la personne par téléphone : elle pourra en choisir un autre.`)) return;
    const { error } = await supabase.from("recrutement_visites").delete().eq("id", x.id);
    if (error) { say("Le créneau n’a pas pu être supprimé."); return; }
    await recharger(); say(x.recrue_id ? `Rendez-vous supprimé. Prévenez ${nomDe(x.recrue_id)} par téléphone.` : "Créneau supprimé.");
  };
  const supprimerLibres = async (date, liste) => {
    const libres = liste.filter((x) => !x.recrue_id);
    if (!libres.length || !window.confirm(`Supprimer les ${libres.length} créneau${libres.length > 1 ? "x" : ""} libre${libres.length > 1 ? "s" : ""} du ${jourFr(date)} ? Les rendez-vous déjà pris sont gardés.`)) return;
    const { error } = await supabase.from("recrutement_visites").delete().in("id", libres.map((x) => x.id));
    if (error) { say("Les créneaux n’ont pas pu être supprimés."); return; }
    await recharger(); say("Créneaux libres supprimés.");
  };
  const creerSession = async (e) => {
    e.preventDefault();
    if (!s.date) { say("Choisissez la date de la session."); return; }
    if (s.date_fin && s.date_fin < s.date) { say("La date de fin est avant la date de début."); return; }
    setOccupe(true);
    const { error } = await supabase.from("recrutement_psc1_sessions").insert({ type: s.type, date: s.date, date_fin: s.date_fin || null, heure_debut: s.heure_debut || null, heure_fin: s.heure_fin || null, lieu: s.lieu.trim() });
    setOccupe(false);
    if (error) { say("La session n’a pas pu être créée."); return; }
    await recharger(); say(`Session ajoutée : ${TYPES_PSC1[s.type].toLowerCase()}, ${jourFr(s.date)}.`);
    setS({ ...s, date: "", date_fin: "" });
  };
  const supprimerSession = async (x, inscrits) => {
    const msg = inscrits.length
      ? `${inscrits.length} recrue${inscrits.length > 1 ? "s ont" : " a"} choisi cette session (${inscrits.map(nomComplet).join(", ")}). La supprimer quand même ? Pensez à les prévenir par téléphone : ${inscrits.length > 1 ? "elles pourront" : "la personne pourra"} en choisir une autre.`
      : "Supprimer cette session ?";
    if (!window.confirm(msg)) return;
    const { error } = await supabase.from("recrutement_psc1_sessions").delete().eq("id", x.id);
    if (error) { say("La session n’a pas pu être supprimée."); return; }
    await recharger(); say(inscrits.length ? `Session supprimée. Prévenez ${inscrits.map((r) => r.prenom).join(", ")} par téléphone.` : "Session supprimée.");
  };

  /* ── Modifier à la main ── */
  // Un rendez-vous : date, heure, lieu et personne. La date du dossier suit via choisir_visite (sans e-mail pour un ou une responsable).
  const enregistrerVisite = async (x) => {
    if (!ed.date || !ed.heure) { say("Indiquez la date et l’heure du rendez-vous."); return; }
    if (rdv.visites.some((y) => y.id !== x.id && y.date === ed.date && h5(y.heure) === ed.heure)) { say("Un rendez-vous existe déjà à cette heure ce jour-là."); return; }
    const avant = x.recrue_id || "", apres = ed.recrue || "";
    setOccupe(true);
    let { error } = await supabase.from("recrutement_visites").update({ date: ed.date, heure: ed.heure, lieu: ed.lieu.trim() }).eq("id", x.id);
    if (!error && avant && avant !== apres) error = (await supabase.rpc("choisir_visite", { p_recrue: avant, p_visite: null })).error;
    if (!error && apres) error = (await supabase.rpc("choisir_visite", { p_recrue: apres, p_visite: x.id })).error;
    // Après choisir_visite (qui remet la visio par défaut quand la personne change)
    if (!error && rdv.visio && apres) error = (await supabase.from("recrutement_visites").update({ sur_place: !!ed.sur_place }).eq("id", x.id)).error;
    setOccupe(false);
    await recharger();
    if (error) { say(`Modification incomplète : ${error.message}`); return; }
    setEd(null);
    const change = avant !== apres || ed.date !== x.date || ed.heure !== h5(x.heure) || (rdv.visio && !!ed.sur_place !== !!x.sur_place);
    const aPrevenir = [...new Set([avant, apres].filter(Boolean))];
    say(change && aPrevenir.length ? `Rendez-vous modifié. Prévenez ${aPrevenir.map(nomDe).join(" et ")} par téléphone.` : "Rendez-vous modifié.");
  };
  // Une journée entière : nouvelle date et lieu pour tous ses créneaux
  const enregistrerJour = async (liste) => {
    if (!ed.date) { say("Indiquez la date."); return; }
    if (ed.date !== ed.jour) {
      const heures = new Set(liste.map((x) => h5(x.heure)));
      const conflit = rdv.visites.filter((y) => y.date === ed.date && heures.has(h5(y.heure)));
      if (conflit.length) { say(`Le ${jourFr(ed.date)} a déjà des rendez-vous aux mêmes heures (${conflit.map((y) => heureFr(y.heure)).join(", ")}).`); return; }
    }
    const maj = { date: ed.date };
    if (ed.lieu !== ed.lieuAvant) maj.lieu = ed.lieu.trim();
    setOccupe(true);
    let { error } = await supabase.from("recrutement_visites").update(maj).in("id", liste.map((x) => x.id));
    const pris = liste.filter((x) => x.recrue_id);
    if (!error && ed.date !== ed.jour) for (const x of pris) { error = (await supabase.rpc("choisir_visite", { p_recrue: x.recrue_id, p_visite: x.id })).error; if (error) break; }
    setOccupe(false);
    await recharger();
    if (error) { say(`Modification incomplète : ${error.message}`); return; }
    setEd(null);
    say(pris.length && (ed.date !== ed.jour || maj.lieu !== undefined) ? `Journée modifiée. Prévenez par téléphone : ${pris.map((x) => nomDe(x.recrue_id)).join(", ")}.` : "Journée modifiée.");
  };
  const enregistrerSession = async (x, inscrits) => {
    if (!ed.date) { say("Choisissez la date de la session."); return; }
    if (ed.date_fin && ed.date_fin < ed.date) { say("La date de fin est avant la date de début."); return; }
    if (ed.type !== x.type && inscrits.length && !window.confirm(`${inscrits.map(nomComplet).join(", ")} ${inscrits.length > 1 ? "restent inscrit·es" : "reste inscrit·e"} à cette session, qui devient « ${TYPES_PSC1[ed.type].toLowerCase()} ». Vérifiez que cela correspond à leur situation. Continuer ?`)) return;
    setOccupe(true);
    const { error } = await supabase.from("recrutement_psc1_sessions").update({ type: ed.type, date: ed.date, date_fin: ed.date_fin || null, heure_debut: ed.heure_debut || null, heure_fin: ed.heure_fin || null, lieu: ed.lieu.trim() }).eq("id", x.id);
    setOccupe(false);
    if (error) { say("La session n’a pas pu être modifiée."); return; }
    await recharger(); setEd(null);
    say(inscrits.length ? `Session modifiée. Prévenez par téléphone : ${inscrits.map(nomComplet).join(", ")}.` : "Session modifiée.");
  };
  const boutonsEd = (enregistrer) => (
    <div className="rdv-edit-fin">
      <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={enregistrer}><Check size={15} />Enregistrer</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEd(null)}>Annuler</button>
    </div>
  );

  // Visites regroupées par jour ; les jours passés sont masqués sauf demande
  const jours = {};
  rdv.visites.filter((x) => passes || x.date >= auj).forEach((x) => { (jours[x.date] = jours[x.date] || []).push(x); });
  const sessions = rdv.sessions.filter((x) => passes || (x.date_fin || x.date) >= auj)
    .sort((a, b) => (a.date + (a.heure_debut || "")).localeCompare(b.date + (b.heure_debut || "")));
  const ilYaDuPasse = rdv.visites.some((x) => x.date < auj) || rdv.sessions.some((x) => (x.date_fin || x.date) < auj);
  // Recrues de la saison sans rendez-vous : à relancer
  const sansVisite = recrues.filter((r) => r.statut !== "valide" && !rdv.visites.some((x) => x.recrue_id === r.id)).length;
  const sansSession = recrues.filter((r) => r.statut !== "valide" && !r.psc1_session_id).length;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <p className="hint" style={{ margin: 0 }}>
        Créez les rendez-vous de visite médicale (un par personne) et les sessions PSC1. Chaque recrue choisit dans son dossier : la visite parmi les créneaux libres,
        la session PSC1 selon sa situation (recyclage si PSC1 de moins de 2 ans, sinon formation initiale). Elle reçoit un e-mail de confirmation ; pour changer, elle appelle le service.
        {(sansVisite || sansSession) ? ` Dossiers en cours sans visite : ${sansVisite} · sans session PSC1 : ${sansSession}.` : ""}
      </p>
      {ilYaDuPasse && <label className="check" style={{ alignSelf: "flex-start" }}><input type="checkbox" checked={passes} onChange={(e) => setPasses(e.target.checked)} />Afficher aussi les dates passées</label>}

      <Panel title="Visites médicales">
        {rdv.visio && <p className="hint rdv-visio">Les visites se font en visio : la médecine du travail envoie le lien à la personne. Le lieu sert si quelqu’un ne peut pas faire la visio : la personne appelle le service, et vous cochez « sur place » sur son rendez-vous.</p>}
        <form className="rdv-form" onSubmit={creerVisites} noValidate>
          <label className="field"><span className="field-label">Date</span><input className="input" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></label>
          <label className="field"><span className="field-label">De</span><input className="input" type="time" value={v.de} onChange={(e) => setV({ ...v, de: e.target.value })} /></label>
          <label className="field"><span className="field-label">À</span><input className="input" type="time" value={v.a} onChange={(e) => setV({ ...v, a: e.target.value })} /></label>
          <label className="field"><span className="field-label">Un rendez-vous toutes les</span>
            <select className="select" value={v.pas} onChange={(e) => setV({ ...v, pas: Number(e.target.value) })}>{[10, 15, 20, 30, 45, 60].map((p) => <option key={p} value={p}>{p} min</option>)}</select>
          </label>
          <label className="field rdv-lieu"><span className="field-label">{rdv.visio ? "Lieu si pas en visio" : "Lieu"}</span><input className="input" value={v.lieu} placeholder="ex. Médecine du travail, 12 rue…" onChange={(e) => setV({ ...v, lieu: e.target.value })} /></label>
          <div className="rdv-form-fin">
            <span className="hint">{!v.date || !heures.length ? "Pour un seul rendez-vous, laissez « À » vide ou égal à « De »."
              : !nouvelles.length ? "Ces rendez-vous existent déjà ce jour-là."
              : `${nouvelles.length} rendez-vous : ${nouvelles.map(heureFr).join(", ")}${nouvelles.length < heures.length ? ` (${heures.length - nouvelles.length} déjà créé${heures.length - nouvelles.length > 1 ? "s" : ""})` : ""}`}</span>
            <button className="btn btn-primary" type="submit" disabled={occupe}><Plus size={16} />Créer {nouvelles.length > 1 ? `les ${nouvelles.length} rendez-vous` : "le rendez-vous"}</button>
          </div>
        </form>
        {!Object.keys(jours).length && <p className="muted" style={{ marginTop: 14 }}>Aucun rendez-vous à venir.</p>}
        <div className="rdv-jours">
          {Object.keys(jours).sort().map((d) => {
            const liste = jours[d];
            const pris = liste.filter((x) => x.recrue_id).length;
            // Un seul lieu dans la journée : affiché une fois sous la date
            const lieux = [...new Set(liste.map((x) => x.lieu).filter(Boolean))];
            return (
              <section key={d} className={`rdv-jour${d < auj ? " passe" : ""}`}>
                {ed?.quoi === "jour" && ed.jour === d ? (
                  <div className="rdv-edit" role="group" aria-label={`Modifier la journée du ${jourFr(d)}`}>
                    <label className="field"><span className="field-label">Date</span><input className="input" type="date" {...champEd("date")} /></label>
                    <label className="field rdv-edit-large"><span className="field-label">{rdv.visio ? "Lieu si pas en visio" : "Lieu"} {lieux.length > 1 ? "(remplace celui de chaque créneau)" : ""}</span><input className="input" {...champEd("lieu")} /></label>
                    {pris > 0 && <p className="hint rdv-edit-large" style={{ margin: 0 }}>{pris} rendez-vous déjà pris : la date de leur dossier suit. Pensez à prévenir ces personnes.</p>}
                    {boutonsEd(() => enregistrerJour(liste))}
                  </div>
                ) : (
                  <header>
                    <div className="rdv-jour-titre">
                      <h3>{maj1(jourFr(d, true))}</h3>
                      <span className="muted">{pris} / {liste.length} pris</span>
                      {lieux.length === 1 && <p className="rdv-jour-lieu">{rdv.visio ? `En visio · sur place si besoin : ${lieux[0]}` : lieux[0]}</p>}
                      {rdv.visio && !lieux.length && <p className="rdv-jour-lieu">En visio</p>}
                    </div>
                    <button className="icon-btn rdv-jour-modif" aria-label={`Modifier la journée du ${jourFr(d)} (date, lieu)`} title="Modifier la journée (date, lieu)"
                      onClick={() => setEd({ quoi: "jour", jour: d, date: d, lieu: lieux.length === 1 ? lieux[0] : "", lieuAvant: lieux.length === 1 ? lieux[0] : "" })}><Pencil size={15} /></button>
                  </header>
                )}
                <ul className="rdv-creneaux">
                  {liste.map((x) => ed?.quoi === "visite" && ed.id === x.id ? (
                    <li key={x.id} className="edition">
                      <div className="rdv-edit" role="group" aria-label={`Modifier le rendez-vous de ${heureFr(x.heure)}`}>
                        <label className="field"><span className="field-label">Date</span><input className="input" type="date" {...champEd("date")} /></label>
                        <label className="field"><span className="field-label">Heure</span><input className="input" type="time" {...champEd("heure")} /></label>
                        <label className="field rdv-edit-large"><span className="field-label">{rdv.visio ? "Lieu si pas en visio" : "Lieu"}</span><input className="input" {...champEd("lieu")} /></label>
                        <label className="field rdv-edit-large"><span className="field-label">Personne</span>
                          <select className="select" {...champEd("recrue")}>
                            <option value="">Libre</option>
                            {recruesTriees.map((r) => {
                              const autre = rdv.visites.find((y) => y.recrue_id === r.id && y.id !== x.id);
                              return <option key={r.id} value={r.id}>{nomComplet(r)}{autre ? ` (a déjà ${jourFr(autre.date)} ${heureFr(autre.heure)} : sera libéré)` : ""}</option>;
                            })}
                          </select>
                        </label>
                        {rdv.visio && ed.recrue && <label className="check rdv-edit-large"><input type="checkbox" checked={!!ed.sur_place} onChange={(e) => setEd({ ...ed, sur_place: e.target.checked })} />Sur place : la personne ne peut pas faire la visite en visio</label>}
                        {boutonsEd(() => enregistrerVisite(x))}
                      </div>
                    </li>
                  ) : (
                    <li key={x.id} className={x.recrue_id ? "pris" : ""}>
                      <b>{heureFr(x.heure)}</b>
                      <span>{x.recrue_id ? nomDe(x.recrue_id) : "Libre"}{rdv.visio && x.recrue_id && x.sur_place ? <em className="rdv-sur-place"> · sur place</em> : null}{lieux.length > 1 && x.lieu ? <small> · {x.lieu}</small> : null}</span>
                      <button className="icon-btn" aria-label={`Modifier le rendez-vous de ${heureFr(x.heure)}`} title="Modifier"
                        onClick={() => setEd({ quoi: "visite", id: x.id, date: x.date, heure: h5(x.heure), lieu: x.lieu || "", recrue: x.recrue_id || "", sur_place: !!x.sur_place })}><Pencil size={15} /></button>
                      <button className="icon-btn" aria-label={`Supprimer le rendez-vous de ${heureFr(x.heure)}`} title="Supprimer" onClick={() => supprimerVisite(x)}><Trash2 size={15} /></button>
                    </li>
                  ))}
                </ul>
                {liste.length > pris && d >= auj && <button className="btn btn-quiet btn-sm rdv-vider" onClick={() => supprimerLibres(d, liste)}><Trash2 size={14} />Supprimer les créneaux libres</button>}
              </section>
            );
          })}
        </div>
      </Panel>

      <Panel title="Sessions PSC1">
        <form className="rdv-form" onSubmit={creerSession} noValidate>
          <label className="field"><span className="field-label">Type</span>
            <select className="select" value={s.type} onChange={(e) => setS({ ...s, type: e.target.value })}>{Object.entries(TYPES_PSC1).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <label className="field"><span className="field-label">Date</span><input className="input" type="date" value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} /></label>
          <label className="field"><span className="field-label">Jusqu’au (facultatif)</span><input className="input" type="date" value={s.date_fin} min={s.date || undefined} onChange={(e) => setS({ ...s, date_fin: e.target.value })} /></label>
          <label className="field"><span className="field-label">De</span><input className="input" type="time" value={s.heure_debut} onChange={(e) => setS({ ...s, heure_debut: e.target.value })} /></label>
          <label className="field"><span className="field-label">À</span><input className="input" type="time" value={s.heure_fin} onChange={(e) => setS({ ...s, heure_fin: e.target.value })} /></label>
          <label className="field rdv-lieu"><span className="field-label">Lieu</span><input className="input" value={s.lieu} placeholder="ex. Caserne des pompiers, av. …" onChange={(e) => setS({ ...s, lieu: e.target.value })} /></label>
          <div className="rdv-form-fin">
            <span className="hint">Pas de limite de places : le nombre d’inscrit·es s’affiche ci-dessous.</span>
            <button className="btn btn-primary" type="submit" disabled={occupe}><Plus size={16} />Ajouter la session</button>
          </div>
        </form>
        {!sessions.length && <p className="muted" style={{ marginTop: 14 }}>Aucune session à venir.</p>}
        {sessions.length > 0 && (
          <ul className="rdv-sessions">
            {sessions.map((x) => {
              const inscrits = recrues.filter((r) => r.psc1_session_id === x.id);
              if (ed?.quoi === "session" && ed.id === x.id) return (
                <li key={x.id} className="edition">
                  <div className="rdv-edit" role="group" aria-label={`Modifier la session du ${jourFr(x.date)}`}>
                    <label className="field"><span className="field-label">Type</span>
                      <select className="select" {...champEd("type")}>{Object.entries(TYPES_PSC1).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    </label>
                    <label className="field"><span className="field-label">Date</span><input className="input" type="date" {...champEd("date")} /></label>
                    <label className="field"><span className="field-label">Jusqu’au (facultatif)</span><input className="input" type="date" min={ed.date || undefined} {...champEd("date_fin")} /></label>
                    <label className="field"><span className="field-label">De</span><input className="input" type="time" {...champEd("heure_debut")} /></label>
                    <label className="field"><span className="field-label">À</span><input className="input" type="time" {...champEd("heure_fin")} /></label>
                    <label className="field rdv-edit-large"><span className="field-label">Lieu</span><input className="input" {...champEd("lieu")} /></label>
                    {inscrits.length > 0 && <p className="hint rdv-edit-large" style={{ margin: 0 }}>Inscrit·es : {inscrits.map(nomComplet).join(", ")}. Pour changer la session d’une personne, ouvrez son dossier.</p>}
                    {boutonsEd(() => enregistrerSession(x, inscrits))}
                  </div>
                </li>
              );
              return (
                <li key={x.id} className={(x.date_fin || x.date) < auj ? "passe" : ""}>
                  <span className={`chip ${x.type === "recyclage" ? "brand" : "neutral"}`}>{TYPES_PSC1[x.type]}</span>
                  <div className="rdv-session-txt">
                    <b>{libelleSession(x)}</b>{x.lieu && <span className="muted"> · {x.lieu}</span>}
                    <div className="rdv-inscrits">{inscrits.length ? `${inscrits.length} inscrit·e${inscrits.length > 1 ? "s" : ""} : ${inscrits.map(nomComplet).join(", ")}` : "Aucun·e inscrit·e"}</div>
                  </div>
                  <button className="icon-btn" aria-label={`Modifier la session du ${jourFr(x.date)}`} title="Modifier"
                    onClick={() => setEd({ quoi: "session", id: x.id, type: x.type, date: x.date, date_fin: x.date_fin || "", heure_debut: h5(x.heure_debut), heure_fin: h5(x.heure_fin), lieu: x.lieu || "" })}><Pencil size={15} /></button>
                  <button className="icon-btn" aria-label={`Supprimer la session du ${jourFr(x.date)}`} title="Supprimer" onClick={() => supprimerSession(x, inscrits)}><Trash2 size={15} /></button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
