import React, { useState } from "react";
import { Clock, Tags, Plus, RotateCcw, Lock } from "lucide-react";
import { SEUILS_DEFAUT, SEUILS_INFO, CONTRAT_DEFAUT, codeAbsenceValide, fmtH } from "../data.js";
import { Panel, Stepper, Field, Shift } from "../ui.jsx";

// Bornes des réglages (le site avertit, il ne bloque jamais)
const BORNES = { jour: [6, 12, 0.5], semaine: [35, 60, 1], supSemaine: [0, 20, 0.5], supMois: [0, 80, 1], coupesMois: [0, 31, 1], affilee: [3, 14, 1] };

/* Contrat et seuils d'alerte du temps de travail */
export function TempsDeTravail({ regles, setRegles, say }) {
  const maj = (patch) => setRegles((r) => ({ ...(r || {}), ...patch }));
  const majSeuil = (k, v) => setRegles((r) => ({ ...(r || {}), seuils: { ...(r?.seuils || {}), [k]: v } }));
  const parDefaut = JSON.stringify(regles.seuils) === JSON.stringify(SEUILS_DEFAUT) && regles.contrat === CONTRAT_DEFAUT;
  return (
    <Panel title={<><Clock size={16} style={{ verticalAlign: -3 }} /> Temps de travail</>}>
      <p className="hint" style={{ marginTop: 0 }}>Au-delà de ces seuils, le Planning et la page Heures affichent une alerte orange. Rien n’est bloqué. Les heures sup sont les heures au-delà du contrat, semaine du lundi au dimanche.</p>
      <div className="reg-grille">
        <Field label="Contrat (h par semaine)" hint="Valeur commune ; modifiable par personne dans Équipe.">
          <Stepper value={regles.contrat} min={10} max={48} step={0.5} onChange={(v) => maj({ contrat: v })} format={(v) => fmtH(v)} label="Contrat hebdomadaire" />
        </Field>
        {Object.entries(SEUILS_INFO).map(([k, info]) => {
          const [min, max, step] = BORNES[k];
          return (
            <Field key={k} label={info.label} hint={info.aide}>
              <Stepper value={regles.seuils[k]} min={min} max={max} step={step} onChange={(v) => majSeuil(k, v)} label={info.label}
                format={(v) => (info.unite === "h" ? fmtH(v) : info.unite === "j" ? `${v} jours` : `${v}`)} />
            </Field>
          );
        })}
      </div>
      {!parDefaut && <button className="btn btn-quiet btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => { maj({ seuils: { ...SEUILS_DEFAUT }, contrat: CONTRAT_DEFAUT }); say("Contrat et seuils remis aux valeurs par défaut."); }}><RotateCcw size={14} />Revenir aux valeurs par défaut</button>}
    </Panel>
  );
}

/* Types d'absence : libellé, « compte des heures », présence dans les menus ; ajout de nouveaux types */
export function TypesAbsence({ regles, setRegles, say }) {
  const [nouveau, setNouveau] = useState({ code: "", label: "", compte: false, heures: 7 });
  const enregistrer = (absences) => setRegles((r) => ({ ...(r || {}), absences }));
  const modifier = (code, patch) => enregistrer(regles.absences.map((x) => (x.code === code ? { ...x, ...patch } : x)));
  const code = nouveau.code.trim().toUpperCase();
  const codeOk = codeAbsenceValide(code, regles.absences);
  const ajouter = () => {
    if (!codeOk || !nouveau.label.trim()) return;
    enregistrer([...regles.absences, { code, label: nouveau.label.trim(), compte: nouveau.compte, heures: nouveau.heures, actif: true }]);
    setNouveau({ code: "", label: "", compte: false, heures: 7 });
    say(`Type « ${nouveau.label.trim()} » (${code}) ajouté.`);
  };
  return (
    <Panel title={<><Tags size={16} style={{ verticalAlign: -3 }} /> Types d’absence</>}>
      <p className="hint" style={{ marginTop: 0 }}>Chaque type a sa colonne dans le décompte pour la paie. « Compte des heures » : la journée compte comme travaillée (ex. formation). Liste à faire valider par le service RH.</p>
      <div className="abs-table-wrap">
        <table className="abs-table">
          <thead><tr><th>Code</th><th>Libellé</th><th>Compte des heures</th><th>Proposé dans les menus</th></tr></thead>
          <tbody>
            {regles.absences.map((x) => (
              <tr key={x.code} className={x.actif === false ? "inactif" : undefined}>
                <td><Shift t={x.code} size="sm" /></td>
                <td><input className="input" aria-label={`Libellé du type ${x.code}`} defaultValue={x.label} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== x.label && modifier(x.code, { label: e.target.value.trim() })} /></td>
                <td><span className="abs-heures">
                  <input type="checkbox" aria-label={`${x.label} compte des heures`} checked={!!x.compte} disabled={x.fixe} onChange={(e) => modifier(x.code, { compte: e.target.checked })} />
                  {x.compte && <Stepper value={Number(x.heures) || 0} min={0} max={12} step={0.5} onChange={(v) => modifier(x.code, { heures: v })} format={(v) => fmtH(v)} label={`Heures comptées pour ${x.label}`} />}
                </span></td>
                <td>{x.fixe
                  ? <span className="muted small"><Lock size={11} /> utilisé par la génération</span>
                  : <input type="checkbox" aria-label={`${x.label} proposé dans les menus`} checked={x.actif !== false} onChange={(e) => modifier(x.code, { actif: e.target.checked })} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="abs-ajout">
        <span className="field-label">Ajouter un type</span>
        <div className="form-row">
          <Field label="Code" hint="2 à 4 lettres, ex. EVT"><input className="input" value={nouveau.code} maxLength={4} onChange={(e) => setNouveau({ ...nouveau, code: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} /></Field>
          <Field label="Libellé"><input className="input" value={nouveau.label} placeholder="ex. Événement familial" onChange={(e) => setNouveau({ ...nouveau, label: e.target.value })} /></Field>
        </div>
        <label className="abs-case"><input type="checkbox" checked={nouveau.compte} onChange={(e) => setNouveau({ ...nouveau, compte: e.target.checked })} />compte des heures ({fmtH(nouveau.heures)})</label>
        {code && !codeOk && <p className="hint" style={{ color: "var(--danger)", margin: 0 }}>Code déjà utilisé ou invalide (2 à 4 lettres, différent de M, AM, CP, AD).</p>}
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} disabled={!codeOk || !nouveau.label.trim()} onClick={ajouter}><Plus size={15} />Ajouter</button>
        <p className="muted small" style={{ margin: 0 }}>Un type ne se supprime pas (il reste lisible dans les plannings passés) : décochez « proposé dans les menus » pour le retirer des choix.</p>
      </div>
    </Panel>
  );
}
