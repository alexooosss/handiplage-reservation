import React, { useCallback, useEffect, useState } from "react";
import { accord } from "../data.js";
import { Mail, Send, ShieldCheck, History, RotateCcw, Save, Loader2, Phone } from "lucide-react";
import { supabase } from "../supabase.js";
import { Panel, Field } from "../ui.jsx";

const erreurFonction = async (error, data) => (error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error);

/* Réglages enregistrés dans la base (table « reglages ») : adresse d'envoi des e-mails, durées de conservation */
export function EmailsEtConservation({ say, partie = "tout" }) {
  const [r, setR] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [test, setTest] = useState(false);
  useEffect(() => {
    supabase.from("reglages").select("*").eq("id", 1).maybeSingle().then(({ data, error }) => { if (error || !data) setErreur(true); else setR(data); });
  }, []);
  const enregistrer = async (patch) => {
    const next = { ...r, ...patch };
    setR(next);
    const { error } = await supabase.from("reglages").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1);
    say(error ? "Réglage non enregistré : vérifiez la connexion internet." : "Réglage enregistré.");
  };
  const envoyerTest = async () => {
    setTest(true);
    const { data, error } = await supabase.functions.invoke("courriel", { body: { action: "test" } });
    setTest(false);
    const e = await erreurFonction(error, data);
    say(e ? `E-mail de test non envoyé : ${e}` : "E-mail de test envoyé à votre adresse. Vérifiez votre boîte de réception (et les indésirables).");
  };
  const envoyerBilan = async () => {
    setTest(true);
    const { data, error } = await supabase.functions.invoke("courriel", { body: { action: "bilan" } });
    setTest(false);
    const e = await erreurFonction(error, data);
    if (e) return say(`Bilan non envoyé : ${e}`);
    const smtp = data?.smtp === "ok" ? "SMTP : OK." : `SMTP en échec (${data?.smtp}) : vérifiez les secrets BREVO_SMTP_LOGIN et BREVO_SMTP_KEY.`;
    say(`Bilan envoyé à ${accord(data?.envoyes ?? 0, `${data?.envoyes ?? 0} responsable(s)`)} par l’API. ${smtp}${data?.echecs?.length ? ` Échecs : ${data.echecs.join(", ")}` : ""}`);
  };
  if (erreur) return <Panel title={<><Mail size={16} style={{ verticalAlign: -3 }} /> E-mails et conservation</>}><p className="muted" style={{ margin: 0 }}>Ces réglages apparaîtront une fois la migration « lot 3 » exécutée dans Supabase.</p></Panel>;
  if (!r) return null;
  if (partie === "astreinte") {
    const titre = <><Phone size={16} style={{ verticalAlign: -3 }} /> Absences : numéro à appeler</>;
    if (!("astreinte_tel" in r)) return <Panel title={titre}><p className="muted" style={{ margin: 0 }}>Ce réglage apparaîtra une fois la migration « planning-astreinte » exécutée dans Supabase.</p></Panel>;
    return (
      <Panel title={titre}>
        <p className="hint" style={{ marginTop: 0 }}>Un handiplagiste qui ne pourra pas venir appelle ce numéro (téléphone d’astreinte par exemple). Le responsable qui répond saisit l’absence dans le planning.</p>
        <Field label="Numéro de téléphone"><input className="input" type="tel" inputMode="tel" autoComplete="off" defaultValue={r.astreinte_tel || ""} placeholder="ex. 06 12 34 56 78" style={{ maxWidth: 240 }} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (r.astreinte_tel || "")) enregistrer({ astreinte_tel: v }); }} /></Field>
        {!r.astreinte_tel && <p className="hint" style={{ marginBottom: 0 }}>Tant qu’aucun numéro n’est saisi, les handiplagistes voient seulement « appelez votre responsable ».</p>}
      </Panel>
    );
  }
  return (
    <>
      {partie !== "conservation" && <Panel title={<><Mail size={16} style={{ verticalAlign: -3 }} /> E-mails</>}>
        <p className="hint" style={{ marginTop: 0 }}>Adresse qui envoie les e-mails automatiques (anciens, rappels, changements de planning). Elle doit être validée dans Brevo. Pour passer à l’adresse officielle du CCAS, il suffit de la changer ici.</p>
        <Field label="Adresse d’envoi"><input className="input" type="email" defaultValue={r.expediteur_email} placeholder="ex. handiplage@ccas-antibes.fr" onBlur={(e) => e.target.value.trim() !== r.expediteur_email && enregistrer({ expediteur_email: e.target.value.trim() })} /></Field>
        <Field label="Nom affiché"><input className="input" defaultValue={r.expediteur_nom} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.expediteur_nom && enregistrer({ expediteur_nom: e.target.value.trim() })} /></Field>
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} disabled={test || !r.expediteur_email} onClick={envoyerTest}>{test ? <Loader2 size={15} className="spin" /> : <Send size={15} />}M’envoyer un e-mail de test</button>
        <p className="hint" style={{ marginBottom: 0 }}>Le 1er de chaque mois, un bilan part automatiquement aux responsables. Il garde aussi actives les clés Brevo, qui sont désactivées après 90 jours sans utilisation.</p>
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} disabled={test || !r.expediteur_email} onClick={envoyerBilan}>{test ? <Loader2 size={15} className="spin" /> : <Send size={15} />}Envoyer le bilan maintenant</button>
      </Panel>}
      {partie !== "emails" && <Panel title={<><ShieldCheck size={16} style={{ verticalAlign: -3 }} /> Conservation des données</>}>
        <p className="hint" style={{ marginTop: 0 }}>Suppressions automatiques, chaque nuit. Durées à confirmer avec le délégué à la protection des données (DPO) du CCAS.</p>
        <Field label="Pièces des dossiers de recrutement" hint="Supprimées ce nombre de mois après la validation du dossier (rappel par e-mail aux responsables une semaine avant). La fiche reste.">
          <select className="select" value={r.conservation_pieces_mois} onChange={(e) => enregistrer({ conservation_pieces_mois: Number(e.target.value) })} style={{ maxWidth: 200 }}>
            {[1, 2, 3, 6, 12, 24].map((m) => <option key={m} value={m}>{m} mois</option>)}
          </select>
        </Field>
        <Field label="Anciens handiplagistes" hint="Une fiche est supprimée après ce nombre d’années sans saison travaillée.">
          <select className="select" value={r.conservation_vivier_ans} onChange={(e) => enregistrer({ conservation_vivier_ans: Number(e.target.value) })} style={{ maxWidth: 200 }}>
            {[1, 2, 3, 4, 5].map((a) => <option key={a} value={a}>{a} an{a > 1 ? "s" : ""}</option>)}
          </select>
        </Field>
      </Panel>}
    </>
  );
}

/* Sauvegardes automatiques du planning (chaque lundi, dans la base ; les 12 dernières sont gardées) */
export function SauvegardesAuto({ say, restaurerDonnees }) {
  const [liste, setListe] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const charger = useCallback(() => supabase.from("sauvegardes").select("id, created_at, origine, auteur, taille").order("id", { ascending: false })
    .then(({ data, error }) => setListe(error ? false : data)), []);
  useEffect(() => { charger(); }, [charger]);
  const maintenant = async () => {
    setOccupe(true);
    const { error } = await supabase.rpc("sauvegarder_maintenant");
    setOccupe(false);
    if (error) { say("Sauvegarde impossible : vérifiez la connexion internet."); return; }
    charger(); say("Sauvegarde faite dans la base.");
  };
  const restaurer = async (s) => {
    const { data, error } = await supabase.from("sauvegardes").select("data").eq("id", s.id).single();
    if (error || !data) { say("Sauvegarde illisible."); return; }
    restaurerDonnees(data.data, `la sauvegarde du ${new Date(s.created_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}`);
  };
  if (liste === false) return null; // migration lot 3 pas encore exécutée
  return (
    <div className="sauv-auto">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <span className="field-label" style={{ margin: 0 }}><History size={14} style={{ verticalAlign: -2 }} /> Sauvegardes automatiques (chaque lundi, 12 gardées)</span>
        <button className="btn btn-ghost btn-sm" disabled={occupe} onClick={maintenant}><Save size={14} />Sauvegarder maintenant</button>
      </div>
      {liste === null ? <p className="muted small">Chargement…</p> : liste.length === 0 ? <p className="muted small">Aucune pour l’instant.</p> : (
        <ul className="sauv-liste">
          {liste.map((s) => (
            <li key={s.id}>
              <span>{new Date(s.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}<span className="muted small"> · {s.origine === "auto" ? "automatique" : `faite par ${s.auteur || "un responsable"}`} · {Math.max(1, Math.round(s.taille / 1024))} Ko</span></span>
              <button className="btn btn-quiet btn-sm" onClick={() => restaurer(s)}><RotateCcw size={14} />Restaurer</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
