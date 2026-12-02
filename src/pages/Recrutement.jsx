import React, { useCallback, useEffect, useMemo, useState } from "react";
import { UserPlus, Mail, Phone, FileText, Check, X, Printer, Settings, Shirt, ClipboardList, AlertTriangle, CheckCircle2, ExternalLink, Loader2, ChevronRight, History } from "lucide-react";
import { supabase, RESERVATION_URL } from "../supabase.js";
import { monthName, pkey, uid, findPerson } from "../data.js";
import { PageHead, Panel } from "../ui.jsx";
import Vivier from "./Vivier.jsx";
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
  const [erreur, setErreur] = useState(false);
  const [onglet, setOnglet] = useState("dossiers");
  const [ouvert, setOuvert] = useState(null);   // id de la recrue affichée dans la fiche
  const [prefill, setPrefill] = useState(null); // ancien à réinviter (depuis le vivier)
  const saison = Number((season?.open || "").slice(0, 4)) || new Date().getFullYear();

  const charger = useCallback(async () => {
    const [r, d, c] = await Promise.all([
      supabase.from("recrues").select("*").order("created_at", { ascending: false }),
      supabase.from("recrue_documents").select("*").order("created_at"),
      supabase.from("recrutement_config").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (r.error || d.error) { setErreur(true); setRecrues([]); return; }
    setErreur(false); setRecrues(r.data); setDocs(d.data); setConfig(c.data || {});
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const aVerifier = (recrues || []).filter((r) => avancement(r, docs).aVerifier > 0).length;

  return (
    <>
      <PageHead title="Recrutement" sub="Invitez les recrues, vérifiez leurs documents, puis validez leur dossier : la personne rejoint l’équipe et accède à son planning.">
        <div className="seg" role="group" aria-label="Sections du recrutement">
          {[["dossiers", "Dossiers", ClipboardList], ["inviter", "Inviter", UserPlus], ["anciens", "Anciens", History], ["tenues", "Commande des tenues", Shirt], ["reglages", "Réglages", Settings]].map(([k, l, I]) => (
            <button key={k} aria-pressed={onglet === k} onClick={() => { setOnglet(k); if (k !== "inviter") setPrefill(null); }}><I size={15} />{l}{k === "dossiers" && aVerifier ? ` · ${aVerifier} à vérifier` : ""}</button>
          ))}
        </div>
      </PageHead>

      {erreur && <div className="note danger" role="alert"><AlertTriangle size={16} /><span>Les dossiers n’ont pas pu être chargés. Vérifiez que la migration « recrutement » a bien été exécutée dans Supabase, puis rechargez la page.</span></div>}
      {recrues === null && <div className="panel empty-state"><Loader2 size={24} className="spin" /><p>Chargement des dossiers…</p></div>}

      {recrues && onglet === "dossiers" && <Dossiers recrues={recrues} docs={docs} months={months} monthTeams={monthTeams} ouvrir={setOuvert} inviter={() => setOnglet("inviter")} say={say} />}
      {recrues && onglet === "inviter" && <Inviter key={prefill?.id || "nouveau"} prefill={prefill} months={months} say={say} apres={() => { charger(); setPrefill(null); setOnglet("dossiers"); }} />}
      {onglet === "anciens" && <Vivier saison={saison} say={say} inviter={(v) => { setPrefill(v); setOnglet("inviter"); }} />}
      {recrues && onglet === "tenues" && <Tenues recrues={recrues} />}
      {recrues && onglet === "reglages" && config && <Reglages config={config} say={say} apres={charger} />}

      {ouvert && recrues && (
        <Fiche key={ouvert} r={recrues.find((x) => x.id === ouvert)} docs={docs.filter((d) => d.recrue_id === ouvert)} config={config || {}}
          months={months} archives={archives} monthTeams={monthTeams} setMonthTeams={setMonthTeams} say={say} recharger={charger} chargerComptes={chargerComptes} fermer={() => setOuvert(null)} />
      )}
    </>
  );
}

/* ---------- Liste des dossiers ---------- */
function Dossiers({ recrues, docs, months = [], monthTeams = {}, ouvrir, inviter, say }) {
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
                  <td>{formationPsc1(r) || "—"}{r.formation_psc1 ? " ✓" : ""}</td>
                  <td>{r.visite_medicale ? dateFr(r.visite_medicale) : "—"}</td>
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
function Fiche({ r, docs, config, months = [], archives = [], monthTeams, setMonthTeams, say, recharger, chargerComptes, fermer }) {
  const [motifs, setMotifs] = useState({});
  const [admin, setAdmin] = useState({ visite_medicale: r?.visite_medicale || "", formation_handiplagiste: !!r?.formation_handiplagiste, formation_psc1: !!r?.formation_psc1, note_interne: r?.note_interne || "" });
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
    const { error } = await supabase.from("recrues").update({ ...admin, visite_medicale: admin.visite_medicale || null }).eq("id", r.id);
    if (error) { say("Enregistrement impossible."); return; }
    await recharger(); say("Suivi enregistré.");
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
              <label className="field"><span className="field-label">Date de la visite médicale</span><input className="input" type="date" value={admin.visite_medicale || ""} onChange={(e) => setAdmin({ ...admin, visite_medicale: e.target.value })} /></label>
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
function Tenues({ recrues }) {
  const avec = recrues.filter((r) => r.tshirt_taille || r.short_taille || r.tour_tete || r.pointure);
  const compte = (cle, val) => avec.filter((r) => r[cle] === val).length;
  const tshirts = TAILLES.map((t) => {
    const l = avec.filter((r) => r.tshirt_taille === t);
    return [t, l.reduce((s, r) => s + (r.tshirt_coton || 0), 0), l.reduce((s, r) => s + (r.tshirt_antiuv || 0), 0)];
  });
  const pointures = [...new Set(avec.map((r) => r.pointure).filter(Boolean))].sort((a, b) => a - b);
  const manque = recrues.filter((r) => r.statut !== "valide" && !(r.tshirt_taille && r.short_taille && r.tour_tete && r.pointure));
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="rec-tenues-tete">
        <p className="muted">{avec.length} personne{avec.length > 1 ? "s" : ""} sur {recrues.length} ont indiqué leurs tailles.</p>
        <button className="btn btn-ghost btn-sm" onClick={() => window.print()}><Printer size={15} />Imprimer</button>
      </div>
      {manque.length > 0 && <div className="note warn"><AlertTriangle size={16} /><span>Tailles pas encore indiquées : {manque.map(nomComplet).join(", ")}.</span></div>}
      <div className="rec-tenues">
        <Panel title="T-shirts (5 par personne)" className="rec-tenues-tshirts" flush>
          <table className="data"><thead><tr><th>Taille</th><th className="r">Coton</th><th className="r">Anti-UV</th><th className="r">Total</th></tr></thead>
            <tbody>{tshirts.map(([t, c, u]) => <tr key={t}><td>{t}</td><td className="r num">{c}</td><td className="r num">{u}</td><td className="r num"><b>{c + u}</b></td></tr>)}</tbody></table>
        </Panel>
        <Panel title="Shorts" flush>
          <table className="data"><thead><tr><th>Taille</th><th className="r">Nombre</th></tr></thead>
            <tbody>{TAILLES.map((t) => <tr key={t}><td>{t}</td><td className="r num">{compte("short_taille", t)}</td></tr>)}</tbody></table>
        </Panel>
        <Panel title="Bobs / casquettes" flush>
          <table className="data"><thead><tr><th>Tour de tête</th><th className="r">Nombre</th></tr></thead>
            <tbody>{["S/M", "L/XL"].map((t) => <tr key={t}><td>{t}</td><td className="r num">{compte("tour_tete", t)}</td></tr>)}</tbody></table>
        </Panel>
        <Panel title="Pointures" flush>
          <table className="data"><thead><tr><th>Pointure</th><th className="r">Nombre</th></tr></thead>
            <tbody>{pointures.length ? pointures.map((p) => <tr key={p}><td>{p}</td><td className="r num">{compte("pointure", p)}</td></tr>) : <tr><td colSpan={2} className="muted">—</td></tr>}</tbody></table>
        </Panel>
      </div>
      <Panel title="Détail par personne" flush>
        <div style={{ overflowX: "auto" }}>
          <table className="data"><thead><tr><th>Personne</th><th>T-shirt</th><th className="r">Coton</th><th className="r">Anti-UV</th><th>Short</th><th>Tour de tête</th><th className="r">Pointure</th></tr></thead>
            <tbody>{avec.map((r) => <tr key={r.id}><td>{nomComplet(r)}</td><td>{r.tshirt_taille || "—"}</td><td className="r num">{r.tshirt_coton ?? "—"}</td><td className="r num">{r.tshirt_antiuv ?? "—"}</td><td>{r.short_taille || "—"}</td><td>{r.tour_tete || "—"}</td><td className="r num">{r.pointure || "—"}</td></tr>)}</tbody></table>
        </div>
      </Panel>
    </div>
  );
}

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
        {champ("psc1_recyclage", "Recyclage PSC1 (dates)", "textarea", "Pour les personnes titulaires d’un PSC1 depuis moins de 2 ans.")}
        {champ("psc1_initiale", "Formation initiale PSC1 (dates)", "textarea", "Pour les personnes sans PSC1, ou titulaires depuis plus de 2 ans.")}
        <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={enregistrer}>Enregistrer</button>
      </div>
    </Panel>
  );
}
