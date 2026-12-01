import React, { useEffect, useState } from "react";
import { CalendarRange, Database, Download, Upload, UserPlus, AlertTriangle, Sparkles, Check, X } from "lucide-react";
import { validDay, fixSeason, monthDates, monthName, monthState, STATE_LABEL, frDate } from "../data.js";
import { PageHead, Panel, Stepper, Field } from "../ui.jsx";
import { EmailsEtConservation, SauvegardesAuto } from "./ReglagesServeur.jsx";
import { TempsDeTravail, TypesAbsence } from "./ReglagesTemps.jsx";
import EspaceTest from "./EspaceTest.jsx";

/* Réglages (responsables) : tout ce qui se règle une fois et sert partout (saison, temps de travail,
   types d'absence, sauvegardes, e-mails, conservation, nouvelle saison). */
export default function Reglages(props) {
  const { season, setSeason, months, exportJSON, importJSON, setPage, nouvelleSaison, plans, archives, monthTeams, publishedAll, restaurerDonnees, say, regles, setRegles } = props;
  // Dates de saison : saisies librement, appliquées seulement quand elles sont complètes et valides
  const [draft, setDraft] = useState({ open: season.open, close: season.close });
  useEffect(() => setDraft({ open: season.open, close: season.close }), [season.open, season.close]);
  const editDate = (k, v) => {
    const next = { ...draft, [k]: v };
    setDraft(next);
    if (!validDay(next.open) || !validDay(next.close)) return;
    if (k === "close" && next.close < next.open) return;
    setSeason(fixSeason({ ...season, ...next }));
  };
  const draftBad = !validDay(draft.open) || !validDay(draft.close) || draft.close < draft.open;
  const jours = months.reduce((s, m) => s + monthDates(m, season.open, season.close).length, 0);
  // Nouvelle saison : mêmes dates l'année suivante, modifiables
  const plusUnAn = (k) => `${Number(k.slice(0, 4)) + 1}${k.slice(4)}`;
  const [ns, setNs] = useState({ open: plusUnAn(season.open), close: plusUnAn(season.close), confirmer: false });
  useEffect(() => setNs({ open: plusUnAn(season.open), close: plusUnAn(season.close), confirmer: false }), [season.open, season.close]);
  const nsOk = validDay(ns.open) && validDay(ns.close) && ns.close >= ns.open && ns.open > season.close;
  const etat = { plans, archives, monthTeams, published: publishedAll };
  const nonClotures = months.filter((m) => monthState(etat, m) !== "cloture");

  return (
    <>
      <PageHead title="Réglages" sub="Ce qui se règle une fois pour toute la saison. Les changements sont enregistrés automatiquement." />
      <div className="reglages">
        {props.espaceTest && <EspaceTest {...props} />}
        <Panel title={<><CalendarRange size={16} style={{ verticalAlign: -3 }} /> Saison</>}>
          <div className="form-row">
            <Field label="Ouverture"><input className="input" type="date" value={draft.open} onChange={(e) => editDate("open", e.target.value)} onBlur={() => setDraft({ open: season.open, close: season.close })} /></Field>
            <Field label="Fermeture"><input className="input" type="date" value={draft.close} onChange={(e) => editDate("close", e.target.value)} onBlur={() => setDraft({ open: season.open, close: season.close })} /></Field>
          </div>
          {draftBad && <p className="hint" style={{ color: "var(--danger)" }}>Date incomplète ou fermeture avant l’ouverture : la saison reste du {season.open.split("-").reverse().join("/")} au {season.close.split("-").reverse().join("/")}.</p>}
          <p className="hint">{months.length} mois ({months.map((m) => monthName(m).toLowerCase()).join(", ")}), {jours} jours d’ouverture.</p>
          <div className="stack" style={{ gap: 12 }}>
            <Field label="Minimum par demi-journée" hint="Génération du planning et alertes rouges"><Stepper value={season.minHalf} min={1} max={12} onChange={(v) => setSeason({ ...season, minHalf: v })} format={(v) => `${v} pers.`} label="Minimum par demi-journée" /></Field>
            <Field label="Seuil horaire" hint="Écran Couverture"><Stepper value={season.minEffectif} min={1} max={12} onChange={(v) => setSeason({ ...season, minEffectif: v })} format={(v) => `${v} pers.`} label="Seuil horaire" /></Field>
          </div>
        </Panel>

        {regles && <TempsDeTravail regles={regles} setRegles={setRegles} say={say} />}
        {regles && <TypesAbsence regles={regles} setRegles={setRegles} say={say} />}

        <Panel title={<><Database size={16} style={{ verticalAlign: -3 }} /> Sauvegardes</>}>
          <p className="hint" style={{ marginTop: 0 }}>Le site enregistre tout seul en ligne. Une sauvegarde est une copie complète de la saison, à garder en lieu sûr ou à transférer.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-ghost btn-sm" onClick={exportJSON}><Download size={15} />Télécharger une sauvegarde (.json)</button>
          </div>
          <div className="note warn" style={{ marginTop: 6 }}>
            <AlertTriangle size={16} />
            <span>
              <b>Restaurer une sauvegarde</b> remplace toute la saison par le contenu du fichier (une copie de l’état actuel est d’abord téléchargée, et les mois clôturés sont toujours conservés).
              <label className="btn btn-ghost btn-sm" style={{ marginTop: 8 }}><Upload size={15} />Restaurer depuis un fichier…<input type="file" accept="application/json" hidden onChange={importJSON} /></label>
            </span>
          </div>
          <SauvegardesAuto say={say} restaurerDonnees={restaurerDonnees} />
        </Panel>

        <EmailsEtConservation say={say} />

        <Panel title={<><Sparkles size={16} style={{ verticalAlign: -3 }} /> Nouvelle saison</>}>
          <p className="hint" style={{ marginTop: 0 }}>Quand la saison {season.open.slice(0, 4)} est finie : elle est rangée dans l’Historique (consultable, plus modifiable) et la nouvelle saison démarre avec une équipe vide, à remplir par le recrutement et le vivier des anciens.</p>
          <div className="form-row">
            <Field label="Ouverture"><input className="input" type="date" value={ns.open} onChange={(e) => setNs({ ...ns, open: e.target.value, confirmer: false })} /></Field>
            <Field label="Fermeture"><input className="input" type="date" value={ns.close} onChange={(e) => setNs({ ...ns, close: e.target.value, confirmer: false })} /></Field>
          </div>
          {!nsOk && <p className="hint" style={{ color: "var(--danger)" }}>La nouvelle saison doit commencer après la fermeture de la saison en cours ({frDate(season.close)}), et finir après son ouverture.</p>}
          {nonClotures.length > 0 && <p className="hint">Mois pas encore clôturés : {nonClotures.map((m) => `${monthName(m).toLowerCase()} (${STATE_LABEL[monthState(etat, m)]})`).join(", ")}. Ceux qui ont un planning seront clôturés tels quels.</p>}
          {!ns.confirmer
            ? <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} disabled={!nsOk} onClick={() => setNs({ ...ns, confirmer: true })}><Sparkles size={15} />Ouvrir la saison {ns.open.slice(0, 4)}</button>
            : <div className="note warn"><AlertTriangle size={16} /><span>Ranger la saison {season.open.slice(0, 4)} et ouvrir la saison {ns.open.slice(0, 4)} (du {frDate(ns.open)} au {frDate(ns.close)}) ? Une sauvegarde est conseillée avant.
                <span style={{ display: "flex", gap: 8, marginTop: 8 }}><button className="btn btn-primary btn-sm" onClick={() => { exportJSON(); nouvelleSaison(ns.open, ns.close); }}><Check size={15} />Sauvegarder puis ouvrir</button><button className="btn btn-ghost btn-sm" onClick={() => setNs({ ...ns, confirmer: false })}><X size={15} />Annuler</button></span></span></div>}
        </Panel>

        {!props.espaceTest && <EspaceTest {...props} />}

        <Panel title={<><UserPlus size={16} style={{ verticalAlign: -3 }} /> Recrutement</>}>
          <p className="hint" style={{ marginTop: 0 }}>Dates limites des dossiers, coordonnées du service et dates des formations.</p>
          <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setPage("recrutement")}>Ouvrir Recrutement (onglet Réglages)</button>
        </Panel>
      </div>
    </>
  );
}
