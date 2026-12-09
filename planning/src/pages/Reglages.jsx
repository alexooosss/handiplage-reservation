import React, { useEffect, useState } from "react";
import { CalendarRange, Database, Download, Upload, UserPlus, AlertTriangle, Sparkles, Check, X, Mail, FlaskConical, UserCog } from "lucide-react";
import ReglagesComptes from "./ReglagesComptes.jsx";
import { validDay, fixSeason, monthDates, monthName, monthState, STATE_LABEL, frDate } from "../data.js";
import { PageHead, Panel, Stepper, Field } from "../ui.jsx";
import { EmailsEtConservation, SauvegardesAuto } from "./ReglagesServeur.jsx";
import { TempsDeTravail, TypesAbsence } from "./ReglagesTemps.jsx";
import EspaceTest from "./EspaceTest.jsx";
import { ReglagesRecrutement } from "./Recrutement.jsx";

// Rubriques (onglets) ; un lien ?page=reglages&r=emails ouvre directement un onglet
// (lu au chargement du module, avant que l’application n’efface les paramètres de l’adresse)
const RUBRIQUES = [
  ["saison", "Saison et planning", CalendarRange],
  ["recrutement", "Recrutement", UserPlus],
  ["emails", "E-mails", Mail],
  ["comptes", "Comptes de l'équipe", UserCog],
  ["donnees", "Données", Database],
  ["outils", "Outils et fin de saison", FlaskConical],
];
let rubriqueLien = new URLSearchParams(window.location.search).get("r");
const rubriqueDepart = () => { const r = rubriqueLien; rubriqueLien = null; return RUBRIQUES.some(([k]) => k === r) ? r : "saison"; };

/* Réglages (responsables) : tout ce qui se règle une fois et sert partout, rangé en 5 onglets.
   Les deux actions lourdes (nouvelle saison, restauration depuis un fichier) sont regroupées dans « Outils et fin de saison ». */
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
  // Onglets selon les droits du profil : « Comptes de l'équipe » (droit comptes), les autres (droit réglages)
  const droits = props.droits || ["reglages", "comptes"];
  const rubriques = RUBRIQUES.filter(([k]) => (k === "comptes" ? droits.includes("comptes") : droits.includes("reglages")));
  const [rubChoisie, setRub] = useState(rubriqueDepart);
  const rub = rubriques.some(([k]) => k === rubChoisie) ? rubChoisie : (rubriques[0] || [""])[0];
  const ouvrir = setRub;

  return (
    <>
      <PageHead title="Réglages" sub="Ce qui se règle une fois pour toute la saison. Les changements sont enregistrés automatiquement." />
      {props.espaceTest && <EspaceTest {...props} />}
      <div className="seg reg-onglets" role="tablist" aria-label="Rubriques des réglages">
        {rubriques.map(([k, l, I]) => <button key={k} role="tab" aria-selected={rub === k} aria-pressed={rub === k} onClick={() => ouvrir(k)}><I size={15} />{l}</button>)}
      </div>
      <div className="reglages" role="tabpanel">
        {rub === "saison" && <>
          <Panel title={<><CalendarRange size={16} style={{ verticalAlign: -3 }} /> Saison</>}>
            <div className="form-row">
              <Field label="Ouverture"><input className="input" type="date" value={draft.open} onChange={(e) => editDate("open", e.target.value)} onBlur={() => setDraft({ open: season.open, close: season.close })} /></Field>
              <Field label="Fermeture"><input className="input" type="date" value={draft.close} onChange={(e) => editDate("close", e.target.value)} onBlur={() => setDraft({ open: season.open, close: season.close })} /></Field>
            </div>
            {draftBad && <p className="hint" style={{ color: "var(--danger)" }}>Date incomplète ou fermeture avant l’ouverture : la saison reste du {season.open.split("-").reverse().join("/")} au {season.close.split("-").reverse().join("/")}.</p>}
            <p className="hint">{months.length} mois ({months.map((m) => monthName(m).toLowerCase()).join(", ")}), {jours} jours d’ouverture.</p>
            <div className="reg-grille">
              <Field label="Minimum par demi-journée" hint="Génération du planning et alertes rouges"><Stepper value={season.minHalf} min={1} max={12} onChange={(v) => setSeason({ ...season, minHalf: v })} format={(v) => `${v} pers.`} label="Minimum par demi-journée" /></Field>
              <Field label="Seuil horaire" hint="Écran Couverture"><Stepper value={season.minEffectif} min={1} max={12} onChange={(v) => setSeason({ ...season, minEffectif: v })} format={(v) => `${v} pers.`} label="Seuil horaire" /></Field>
            </div>
          </Panel>

          <EmailsEtConservation say={say} partie="astreinte" />
          {regles && <TempsDeTravail regles={regles} setRegles={setRegles} say={say} />}
          {regles && <TypesAbsence regles={regles} setRegles={setRegles} say={say} />}
        </>}
        {rub === "recrutement" && <ReglagesRecrutement say={say} />}
        {rub === "emails" && <EmailsEtConservation say={say} partie="emails" />}
        {rub === "comptes" && <ReglagesComptes say={say} />}
        {rub === "donnees" && <>
          <Panel title={<><Database size={16} style={{ verticalAlign: -3 }} /> Sauvegardes</>}>
            <p className="hint" style={{ marginTop: 0 }}>Le site enregistre tout seul en ligne. Une sauvegarde est une copie complète de la saison, à garder en lieu sûr ou à transférer.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-ghost btn-sm" onClick={exportJSON}><Download size={15} />Télécharger une sauvegarde (.json)</button>
            </div>
            <SauvegardesAuto say={say} restaurerDonnees={restaurerDonnees} />
          </Panel>

          <EmailsEtConservation say={say} partie="conservation" />
        </>}
        {rub === "outils" && <>
          {!props.espaceTest && <EspaceTest {...props} />}
          <section className="reg-danger" aria-label="Actions importantes">
            <p className="reg-danger-titre"><AlertTriangle size={16} /> <b>Actions importantes</b> · à faire rarement, en connaissance de cause</p>
            <div className="reg-actions">
              <div className="reg-action">
              <h3><Sparkles size={16} /> Ouvrir la saison suivante</h3>
              <p className="hint" style={{ marginTop: 0 }}>Quand la saison {season.open.slice(0, 4)} est finie : elle est rangée dans l’Historique (consultable, plus modifiable) et la nouvelle saison démarre avec une équipe vide, à remplir par le recrutement et les anciens handiplagistes.</p>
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
            </div>
            <div className="reg-action">
              <h3><Upload size={16} /> Restaurer une sauvegarde</h3>
              <p className="hint" style={{ marginTop: 0 }}>Remplace toute la saison par le contenu du fichier. Une copie de l’état actuel est d’abord téléchargée, et les mois clôturés sont toujours conservés.</p>
              <label className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }}><Upload size={15} />Restaurer depuis un fichier…<input type="file" accept="application/json" hidden onChange={importJSON} /></label>
            </div>
            </div>
          </section>
        </>}
      </div>
    </>
  );
}
