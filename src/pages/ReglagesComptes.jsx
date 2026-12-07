import React, { useCallback, useEffect, useState } from "react";
import { UserCog, Send, Loader2, Users, UserX, RotateCcw, ShieldCheck, Plus, Trash2, Save } from "lucide-react";
import { supabase } from "../supabase.js";
import { Panel, Field } from "../ui.jsx";

// Comptes et profils de l'équipe administrative (droit « comptes »).
// Un profil = un nom + des droits à cocher ; chaque compte a un profil. Les actions passent par la fonction
// serveur « courriel », qui recopie les droits dans les comptes (pris en compte à la prochaine connexion).
const GROUPES = [
  ["Réservations", [
    ["reservations", "Accès aux Réservations", "plage, réservations, main courante, inscriptions, groupes, statistiques, événements (consultation)"],
    ["messages", "Messages des usagers", "lire et y répondre, annonce aux usagers"],
    ["groupes", "Demandes des groupes", "valider les créneaux et les comptes de l’espace groupe, régler les délais"],
    ["plans", "Plans de la plage", "onglet Plans, réglage des places"],
    ["levee_suspension", "Lever une suspension", "après 3 absences sans prévenir"],
    ["evenements", "Créer et modifier les événements", ""],
    ["reglement_liens", "Règlement et liens utiles", "de l'espace usager"],
    ["export_adresses", "Exporter les adresses", "usagers d'accord pour les informations du CCAS"],
  ]],
  ["Planning des équipes", [
    ["planning_voir", "Voir le Planning", "en lecture : aujourd'hui, grille"],
    ["planning_modifier", "Modifier le Planning", "générer, publier, absences, renforts, demandes"],
    ["recrutement", "Recrutement", "dossiers, anciens handiplagistes, commande des tenues"],
    ["reglages", "Réglages", "saison, temps de travail, e-mails, sauvegardes"],
  ]],
  ["Communication et administration", [
    ["mailing", "Interface de mailing", ""],
    ["comptes", "Gérer les comptes et les profils", "cet écran"],
  ]],
];
const LIBELLE = Object.fromEntries(GROUPES.flatMap(([, l]) => l.map(([k, t]) => [k, t])));

const erreurDe = async (error, data) => (error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error);
const appeler = async (corps) => {
  const { data, error } = await supabase.functions.invoke("courriel", { body: corps });
  const e = await erreurDe(error, data);
  if (e) throw new Error(e);
  return data;
};
const quand = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : null);

// Édition d'un profil : nom + cases à cocher
function EditeurProfil({ profil, nbComptes, onEnregistre, onSupprime, onAnnule }) {
  const [nom, setNom] = useState(profil?.nom || "");
  const [droits, setDroits] = useState(new Set(profil?.droits || ["reservations"]));
  const [occupe, setOccupe] = useState(false);
  const [msg, setMsg] = useState("");
  const basculer = (k) => setDroits((d) => { const n = new Set(d); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const enregistrer = async () => {
    setOccupe(true); setMsg("");
    try { await onEnregistre(profil?.id, nom, [...droits]); } catch (e) { setMsg(e.message); }
    setOccupe(false);
  };
  return (
    <div className="prf-edit">
      <Field label="Nom du profil"><input className="input" value={nom} maxLength={60} onChange={(e) => setNom(e.target.value)} placeholder="ex. Administratif plage" /></Field>
      <div className="prf-groupes">
        {GROUPES.map(([g, liste]) => (
          <fieldset key={g} className="prf-groupe">
            <legend>{g}</legend>
            {liste.map(([k, t, aide]) => (
              <label key={k} className="prf-droit">
                <input type="checkbox" checked={droits.has(k)} onChange={() => basculer(k)} disabled={profil?.systeme === "responsable" && k === "comptes"} />
                <span><b>{t}</b>{aide && <span className="muted small"> · {aide}</span>}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {profil?.id && nbComptes > 0 && <p className="hint" style={{ margin: 0 }}>{nbComptes} compte{nbComptes > 1 ? "s" : ""} utilise{nbComptes > 1 ? "nt" : ""} ce profil : leurs droits changeront à leur prochaine connexion (au plus tard dans l'heure).</p>}
      {msg && <p className="field-error" role="alert" style={{ margin: 0 }}>{msg}</p>}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button className="btn btn-primary btn-sm" disabled={occupe} onClick={enregistrer}>{occupe ? <Loader2 size={14} className="spin" /> : <Save size={14} />}{profil?.id ? "Enregistrer le profil" : "Créer le profil"}</button>
        <button className="btn btn-quiet btn-sm" onClick={onAnnule}>Fermer</button>
        {profil?.id && !profil.systeme && <button className="btn btn-ghost btn-sm cpt-retirer" disabled={occupe} onClick={() => onSupprime(profil)}><Trash2 size={14} />Supprimer le profil</button>}
      </div>
    </div>
  );
}

export default function ReglagesComptes({ say }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [moi, setMoi] = useState(null);
  const [f, setF] = useState({ prenom: "", nom: "", email: "", profil: "" });
  const [envoi, setEnvoi] = useState(false);
  const [msg, setMsg] = useState(null);
  const [occupe, setOccupe] = useState(null);
  const [edition, setEdition] = useState(null); // id du profil ouvert, ou "nouveau"

  const charger = useCallback(async () => {
    try { setDonnees(await appeler({ action: "comptes_liste" })); setErreur(""); }
    catch (e) { setErreur(e.message); setDonnees({ comptes: [], profils: [] }); }
  }, []);
  useEffect(() => { charger(); supabase.auth.getSession().then(({ data }) => setMoi(data?.session?.user?.id || null)); }, [charger]);

  const profils = donnees?.profils || [], comptes = donnees?.comptes || [];
  const profilCommun = profils.find((p) => p.systeme === "commun");
  const nomProfil = (id) => profils.find((p) => p.id === id)?.nom || "Sans profil";
  const nbComptes = (id) => comptes.filter((c) => !c.retire && c.profil === id).length;

  const inviter = async (ev) => {
    ev.preventDefault();
    const profil = f.profil || profilCommun?.id;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) { setMsg({ ok: false, t: "Indiquez une adresse e-mail valide." }); return; }
    if (!profil) { setMsg({ ok: false, t: "Choisissez un profil." }); return; }
    setEnvoi(true); setMsg(null);
    try {
      const r = await appeler({ action: "compte_inviter", email: f.email.trim(), prenom: f.prenom.trim(), nom: f.nom.trim(), profil });
      setMsg({ ok: true, t: r.etat === "invitation envoyée" ? `Invitation envoyée à ${f.email.trim()} : la personne choisit son mot de passe depuis l'e-mail reçu.` : `${f.email.trim()} : accès mis à jour.` });
      setF({ prenom: "", nom: "", email: "", profil: "" });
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
  const enregistrerProfil = async (id, nom, droits) => {
    const r = await appeler({ action: "profil_enregistrer", id, nom, droits });
    say?.(id ? `Profil « ${nom} » enregistré${r.comptes_mis_a_jour ? ` (${r.comptes_mis_a_jour} compte${r.comptes_mis_a_jour > 1 ? "s" : ""} mis à jour)` : ""}.` : `Profil « ${nom} » créé.`);
    setEdition(null);
    await charger();
  };
  const supprimerProfil = async (p) => {
    if (!confirm(`Supprimer le profil « ${p.nom} » ?`)) return;
    try { await appeler({ action: "profil_supprimer", id: p.id }); say?.(`Profil « ${p.nom} » supprimé.`); setEdition(null); await charger(); }
    catch (e) { say?.(e.message); }
  };

  const actifs = comptes.filter((c) => !c.retire), retires = comptes.filter((c) => c.retire);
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
        {c.retire ? (
          <div className="cpt-acts">
            <span className="chip danger">Accès retiré</span>
            <button className="btn btn-ghost btn-sm" disabled={occupe === c.id} onClick={() => agir(c, { action: "compte_reactiver", id: c.id }, `Accès de ${nom || c.email} rétabli.`)}><RotateCcw size={14} />Réactiver</button>
          </div>
        ) : (
          <div className="cpt-acts">
            <label className="sr-only" htmlFor={`cpt-${c.id}`}>Profil de {nom || c.email}</label>
            <select id={`cpt-${c.id}`} className="select cpt-sorte" value={c.profil || ""} disabled={occupe === c.id || estMoi}
              title={estMoi ? "Votre propre profil se change par un autre responsable" : undefined}
              onChange={(e) => agir(c, { action: "compte_profil", id: c.id, profil: e.target.value }, `${nom || c.email} : profil « ${nomProfil(e.target.value)} ».`)}>
              {!c.profil && <option value="">Sans profil</option>}
              {profils.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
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

  if (erreur && !donnees?.profils?.length) return <Panel title="Comptes de l'équipe"><p className="field-error" style={{ margin: 0 }}>{/Action inconnue|profils/.test(erreur) ? "La migration « demandes lot 3 » et la nouvelle fonction « courriel » doivent d'abord être installées dans Supabase." : erreur}</p></Panel>;

  return (
    <>
      <Panel title={<><ShieldCheck size={16} style={{ verticalAlign: -3 }} /> Profils</>}
        right={edition !== "nouveau" && <button className="btn btn-ghost btn-sm" onClick={() => setEdition("nouveau")}><Plus size={14} />Nouveau profil</button>}>
        <p className="hint" style={{ marginTop: 0 }}>Un profil regroupe des droits. Chaque compte de l'équipe reçoit un profil ; modifier un profil change les droits de tous les comptes qui l'utilisent.</p>
        {donnees === null ? <p className="muted"><Loader2 size={15} className="spin" /> Chargement…</p> : (
          <ul className="prf-liste">
            {profils.map((p) => (
              <li key={p.id} className="prf-ligne">
                <div className="prf-tete">
                  <div><b>{p.nom}</b> <span className="muted small">· {nbComptes(p.id)} compte{nbComptes(p.id) > 1 ? "s" : ""}</span>
                    <div className="prf-puces">{p.droits.map((d) => <span key={d} className="chip neutral">{LIBELLE[d] || d}</span>)}</div></div>
                  {edition !== p.id && <button className="btn btn-ghost btn-sm" onClick={() => setEdition(p.id)}>Modifier</button>}
                </div>
                {edition === p.id && <EditeurProfil profil={p} nbComptes={nbComptes(p.id)} onEnregistre={enregistrerProfil} onSupprime={supprimerProfil} onAnnule={() => setEdition(null)} />}
              </li>
            ))}
            {edition === "nouveau" && <li className="prf-ligne"><b>Nouveau profil</b><EditeurProfil profil={null} nbComptes={0} onEnregistre={enregistrerProfil} onSupprime={() => {}} onAnnule={() => setEdition(null)} /></li>}
          </ul>
        )}
      </Panel>

      <Panel title={<><UserCog size={16} style={{ verticalAlign: -3 }} /> Inviter un compte de l'équipe</>}>
        <p className="hint" style={{ marginTop: 0 }}>La personne reçoit un e-mail pour choisir son mot de passe. Les handiplagistes n'ont pas besoin d'être invités ici : leur compte est créé par le Recrutement.</p>
        <form className="stack" style={{ gap: 12 }} onSubmit={inviter} noValidate>
          <div className="form-row">
            <Field label="Prénom"><input className="input" value={f.prenom} onChange={(e) => setF({ ...f, prenom: e.target.value })} autoComplete="off" /></Field>
            <Field label="Nom"><input className="input" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} autoComplete="off" /></Field>
          </div>
          <div className="form-row">
            <Field label="Adresse e-mail"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" /></Field>
            <Field label="Profil"><select className="select" value={f.profil || profilCommun?.id || ""} onChange={(e) => setF({ ...f, profil: e.target.value })}>
              {profils.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select></Field>
          </div>
          {msg && <p className={msg.ok ? "ok-txt" : "field-error"} role="status" style={{ margin: 0 }}>{msg.t}</p>}
          <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} disabled={envoi}>{envoi ? <Loader2 size={15} className="spin" /> : <Send size={15} />}Envoyer l'invitation</button>
        </form>
      </Panel>

      <Panel title={<><Users size={16} style={{ verticalAlign: -3 }} /> Comptes de l'équipe administrative{donnees ? ` · ${actifs.length}` : ""}</>}>
        {donnees === null ? <p className="muted"><Loader2 size={15} className="spin" /> Chargement…</p> : (
          <>
            <ul className="cpt-liste">{actifs.map(ligne)}</ul>
            {retires.length > 0 && <details className="cpt-retires"><summary className="muted small">Accès retirés ({retires.length})</summary><ul className="cpt-liste">{retires.map(ligne)}</ul></details>}
            <p className="hint" style={{ marginBottom: 0 }}>Il reste toujours au moins un compte qui gère les comptes. Un changement de profil est pris en compte à la prochaine connexion de la personne (au plus tard dans l'heure).</p>
          </>
        )}
      </Panel>
    </>
  );
}
