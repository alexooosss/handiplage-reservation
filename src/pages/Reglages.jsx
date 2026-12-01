import React, { useEffect, useState } from "react";
import { CalendarRange, Database, Download, Upload, UserPlus, AlertTriangle } from "lucide-react";
import { validDay, fixSeason, monthDates, monthName } from "../data.js";
import { PageHead, Panel, Stepper, Field } from "../ui.jsx";

/* Réglages (responsables) : tout ce qui se règle une fois et sert partout.
   Les prochains lots y ajouteront les limites d'heures, les types d'absence, les durées de conservation,
   l'adresse d'envoi des e-mails et les dates limites des demandes. */
export default function Reglages({ season, setSeason, months, exportJSON, importJSON, setPage }) {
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

  return (
    <>
      <PageHead title="Réglages" sub="Ce qui se règle une fois pour toute la saison. Les changements sont enregistrés automatiquement." />
      <div className="reglages">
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
        </Panel>

        <Panel title={<><UserPlus size={16} style={{ verticalAlign: -3 }} /> Recrutement</>}>
          <p className="hint" style={{ marginTop: 0 }}>Dates limites des dossiers, coordonnées du service et dates des formations.</p>
          <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setPage("recrutement")}>Ouvrir Recrutement (onglet Réglages)</button>
        </Panel>
      </div>
    </>
  );
}
