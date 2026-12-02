import React, { useCallback, useEffect, useState } from "react";
import { UserCog, Send, Loader2, ShieldCheck, Users, UserX, RotateCcw } from "lucide-react";
import { supabase } from "../supabase.js";
import { Panel, Field } from "../ui.jsx";

// Comptes de l'équipe administrative (responsables seulement) :
//   Responsable   : Planning, Réservations, mailing, réglages
//   Compte commun : Réservations seulement (compte partagé de l'équipe sur la plage)
// Les actions passent par la fonction serveur « courriel » (droits d'administration des comptes).
const SORTES = {
  responsable: { label: "Responsable", aide: "Planning, Réservations, mailing et réglages" },
  commun: { label: "Compte commun", aide: "Réservations seulement (plage, réservations, inscriptions, messages…)" },
  retire: { label: "Accès retiré", aide: "Ne peut plus se connecter" },
};

const erreurDe = async (error, data) => (error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error);
const appeler = async (corps) => {
  const { data, error } = await supabase.functions.invoke("courriel", { body: corps });
  const e = await erreurDe(error, data);
  if (e) throw new Error(e);
  return data;
};
const quand = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : null);

export default function ReglagesComptes({ say }) {
  const [comptes, setComptes] = useState(null);
  const [erreur, setErreur] = useState("");
  const [moi, setMoi] = useState(null);
  const [f, setF] = useState({ prenom: "", nom: "", email: "", sorte: "commun" });
  const [envoi, setEnvoi] = useState(false);
  const [msg, setMsg] = useState(null);
  const [occupe, setOccupe] = useState(null);

  const charger = useCallback(async () => {
    try { setComptes((await appeler({ action: "comptes_liste" })).comptes || []); setErreur(""); }
    catch (e) { setErreur(e.message); setComptes([]); }
  }, []);
  useEffect(() => { charger(); supabase.auth.getSession().then(({ data }) => setMoi(data?.session?.user?.id || null)); }, [charger]);

  const inviter = async (ev) => {
    ev.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) { setMsg({ ok: false, t: "Indiquez une adresse e-mail valide." }); return; }
    setEnvoi(true); setMsg(null);
    try {
      const r = await appeler({ action: "compte_inviter", email: f.email.trim(), prenom: f.prenom.trim(), nom: f.nom.trim(), sorte: f.sorte });
      setMsg({ ok: true, t: r.etat === "invitation envoyée" ? `Invitation envoyée à ${f.email.trim()} : la personne choisit son mot de passe depuis l'e-mail reçu.` : `${f.email.trim()} : accès mis à jour.` });
      setF({ prenom: "", nom: "", email: "", sorte: "commun" });
      charger();
    } catch (e) { setMsg({ ok: false, t: e.message }); }
    setEnvoi(false);
  };
  const agir = async (c, corps, texte) => {
    setOccupe(c.id);
    try { await appeler(corps); say?.(texte); await charger(); }
    catch (e) { say?.(e.message); }
    setOccupe(null);
  };

  const actifs = (comptes || []).filter((c) => c.sorte !== "retire"), retires = (comptes || []).filter((c) => c.sorte === "retire");
  const ligne = (c) => {
    const nom = [c.prenom, c.nom].filter(Boolean).join(" ");
    const estMoi = c.id === moi;
    return (
      <li key={c.id} className="cpt-ligne">
        <div className="cpt-qui">
          <b>{nom || c.email}{estMoi && <span className="chip neutral" style={{ marginLeft: 6 }}>vous</span>}</b>
          {nom && <span className="muted small">{c.email}</span>}
          <span className="muted small">{c.derniere_connexion ? `Dernière connexion le ${quand(c.derniere_connexion)}` : c.invitation_acceptee ? "Jamais connecté·e" : "Invitation envoyée, pas encore acceptée"}</span>
        </div>
        {c.sorte === "retire" ? (
          <div className="cpt-acts">
            <span className="chip danger">Accès retiré</span>
            <button className="btn btn-ghost btn-sm" disabled={occupe === c.id} onClick={() => agir(c, { action: "compte_reactiver", id: c.id }, `Accès de ${nom || c.email} rétabli.`)}><RotateCcw size={14} />Réactiver</button>
          </div>
        ) : (
          <div className="cpt-acts">
            <label className="sr-only" htmlFor={`cpt-${c.id}`}>Rôle de {nom || c.email}</label>
            <select id={`cpt-${c.id}`} className="select cpt-sorte" value={c.sorte} disabled={occupe === c.id || estMoi}
              title={estMoi ? "Vos propres droits se changent par un autre responsable" : undefined}
              onChange={(e) => agir(c, { action: "compte_role", id: c.id, sorte: e.target.value }, `${nom || c.email} : ${SORTES[e.target.value].label.toLowerCase()}.`)}>
              <option value="responsable">Responsable</option>
              <option value="commun">Compte commun</option>
            </select>
            {!estMoi && <button className="btn btn-ghost btn-sm cpt-retirer" disabled={occupe === c.id}
              onClick={() => { if (confirm(`Retirer l'accès de ${nom || c.email} ? La personne ne pourra plus se connecter. Vous pourrez le rétablir.`)) agir(c, { action: "compte_retirer", id: c.id }, `Accès de ${nom || c.email} retiré.`); }}>
              <UserX size={14} />Retirer l'accès</button>}
            {occupe === c.id && <Loader2 size={16} className="spin" />}
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <Panel title={<><UserCog size={16} style={{ verticalAlign: -3 }} /> Inviter un compte de l'équipe</>}>
        <p className="hint" style={{ marginTop: 0 }}>La personne reçoit un e-mail pour choisir son mot de passe. Les handiplagistes n'ont pas besoin d'être invités ici : leur compte est créé par le Recrutement.</p>
        <form className="stack" style={{ gap: 12 }} onSubmit={inviter} noValidate>
          <div className="form-row">
            <Field label="Prénom"><input className="input" value={f.prenom} onChange={(e) => setF({ ...f, prenom: e.target.value })} autoComplete="off" /></Field>
            <Field label="Nom"><input className="input" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} autoComplete="off" /></Field>
          </div>
          <Field label="Adresse e-mail"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" /></Field>
          <fieldset className="cpt-choix">
            <legend className="field-label">Type de compte</legend>
            {["responsable", "commun"].map((k) => (
              <label key={k} className={`cpt-carte${f.sorte === k ? " on" : ""}`}>
                <input type="radio" name="sorte" value={k} checked={f.sorte === k} onChange={() => setF({ ...f, sorte: k })} />
                <span>{k === "responsable" ? <ShieldCheck size={18} /> : <Users size={18} />}<b>{SORTES[k].label}</b><span className="muted small">{SORTES[k].aide}</span></span>
              </label>
            ))}
          </fieldset>
          {msg && <p className={msg.ok ? "ok-txt" : "field-error"} role="status" style={{ margin: 0 }}>{msg.t}</p>}
          <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} disabled={envoi}>{envoi ? <Loader2 size={15} className="spin" /> : <Send size={15} />}Envoyer l'invitation</button>
        </form>
      </Panel>

      <Panel title={<><Users size={16} style={{ verticalAlign: -3 }} /> Comptes de l'équipe administrative{comptes ? ` · ${actifs.length}` : ""}</>}>
        {erreur && <p className="field-error" style={{ margin: 0 }}>{erreur.includes("Action inconnue") ? "La fonction « courriel » doit d'abord être redéployée dans Supabase." : erreur}</p>}
        {comptes === null ? <p className="muted"><Loader2 size={15} className="spin" /> Chargement…</p> : (
          <>
            <ul className="cpt-liste">{actifs.map(ligne)}</ul>
            {retires.length > 0 && <details className="cpt-retires"><summary className="muted small">Accès retirés ({retires.length})</summary><ul className="cpt-liste">{retires.map(ligne)}</ul></details>}
            <p className="hint" style={{ marginBottom: 0 }}>Il reste toujours au moins un responsable. Un changement de rôle est pris en compte à la prochaine connexion de la personne (au plus tard dans l'heure).</p>
          </>
        )}
      </Panel>
    </>
  );
}
