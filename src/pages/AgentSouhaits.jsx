import React, { useState } from "react";
import { CalendarClock, Send, Trash2 } from "lucide-react";
import { CONDITIONS, resumeCondition, conditionDepuisSouhait, monthName, deM, frDate, todayKey, pkey } from "../data.js";
import { Panel, Field } from "../ui.jsx";

// Ce qu'un handiplagiste peut demander avant la génération d'un mois
const TYPES = ["absence", "demi", "repos", "recurrent", "pasCoupe", "prefere", "note"];
const LIBELLES = { absence: "Je serai absent·e", demi: "Seulement le matin ou l’après-midi", repos: "Je souhaite un repos", recurrent: "Chaque semaine, certains jours", pasCoupe: "Pas de coupé", prefere: "Je préfère le matin ou l’après-midi", note: "Autre chose (message)" };
const JOURS = [[1, "lun"], [2, "mar"], [3, "mer"], [4, "jeu"], [5, "ven"], [6, "sam"], [0, "dim"]];

/* Espace agent : demandes préalables (indisponibilités, souhaits) avant la date limite de chaque mois.
   Les responsables les acceptent, les modifient ou les refusent ; acceptées, elles deviennent des conditions. */
export default function AgentSouhaits({ me, myUid, months, deadlines, souhaits, submitSouhait, retirerSouhait }) {
  const today = todayKey();
  const ouverts = months.filter((m) => deadlines[m] && today <= deadlines[m]);
  const [f, setF] = useState({ mois: ouverts[0] || "", type: "absence", du: "", au: "", half: "M", jours: [], mode: "absent", motif: "" });
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const mien = souhaits.filter((s) => s.de_uid === myUid).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const mois = ouverts.includes(f.mois) ? f.mois : ouverts[0];
  // Dates du mois choisi (dernier jour réel : 30 juin, 31 juillet…)
  const borne = mois ? { min: `${mois}-01`, max: `${mois}-${String(new Date(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0).getDate()).padStart(2, "0")}` } : {};

  const envoyer = async () => {
    const t = f.type;
    if (["absence", "demi", "repos"].includes(t) && !f.du) return;
    if (t === "recurrent" && !f.jours.length) return;
    if (t === "note" && !f.motif.trim()) return;
    const params = ["absence", "demi", "repos"].includes(t) ? { du: f.du, au: f.au || f.du } : t === "pasCoupe" ? (f.du ? { du: f.du, au: f.au || f.du } : {}) : {};
    if (t === "demi" || t === "prefere") params.half = f.half;
    if (t === "recurrent") Object.assign(params, { jours: f.jours, mode: f.mode });
    const ok = await submitSouhait({ mois, type: t, params, motif: f.motif.trim(), de_pkey: me ? pkey(me) : "", de_nom: me ? `${me.first} ${(me.last || "").toUpperCase()}` : "" });
    if (ok) setF({ ...f, du: "", au: "", jours: [], motif: "" });
  };
  const manque = (["absence", "demi", "repos"].includes(f.type) && !f.du) || (f.type === "recurrent" && !f.jours.length) || (f.type === "note" && !f.motif.trim());

  return (
    <Panel title={<><CalendarClock size={15} style={{ verticalAlign: -2 }} /> Mes indisponibilités et souhaits</>}>
      {!ouverts.length ? (
        <p className="muted" style={{ marginTop: 0 }}>Les demandes pour les prochains plannings ne sont pas ouvertes en ce moment. Pour un jour d’un planning déjà publié, faites une demande de congé.</p>
      ) : (
        <>
          <p className="hint" style={{ marginTop: 0 }}>À envoyer avant que le planning soit préparé. Les responsables vous répondent ici.</p>
          {ouverts.length > 1
            ? <Field label="Pour le planning de"><select className="select" value={mois} onChange={(e) => set({ mois: e.target.value, du: "", au: "" })}>{ouverts.map((m) => <option key={m} value={m}>{monthName(m)} (jusqu’au {frDate(deadlines[m])})</option>)}</select></Field>
            : <p className="small"><b>Planning {deM(monthName(mois))}</b> · demandes jusqu’au {frDate(deadlines[mois])} inclus</p>}
          <Field label="Ma demande">
            <select className="select" value={f.type} onChange={(e) => set({ type: e.target.value })}>{TYPES.map((t) => <option key={t} value={t}>{LIBELLES[t]}</option>)}</select>
          </Field>
          {["absence", "demi", "repos", "pasCoupe"].includes(f.type) && (
            <div className="form-row">
              <Field label={f.type === "pasCoupe" ? "Du (facultatif)" : "Du"}><input className="input" type="date" {...borne} value={f.du} onChange={(e) => set({ du: e.target.value, au: f.au && f.au >= e.target.value ? f.au : e.target.value })} /></Field>
              <Field label="Au (inclus)"><input className="input" type="date" {...borne} min={f.du || borne.min} value={f.au} onChange={(e) => set({ au: e.target.value })} /></Field>
            </div>
          )}
          {(f.type === "demi" || f.type === "prefere") && (
            <div className="seg" role="group" aria-label="Demi-journée"><button type="button" aria-pressed={f.half === "M"} onClick={() => set({ half: "M" })}>Matin</button><button type="button" aria-pressed={f.half === "AM"} onClick={() => set({ half: "AM" })}>Après-midi</button></div>
          )}
          {f.type === "recurrent" && (
            <>
              <div className="seg" role="group" aria-label="Jours">{JOURS.map(([j, l]) => <button key={j} type="button" aria-pressed={f.jours.includes(j)} onClick={() => set({ jours: f.jours.includes(j) ? f.jours.filter((x) => x !== j) : [...f.jours, j] })}>{l}</button>)}</div>
              <div className="seg" role="group" aria-label="Ces jours-là">{[["absent", "Absent·e"], ["M", "Matin seulement"], ["AM", "Après-midi seulement"]].map(([k, l]) => <button key={k} type="button" aria-pressed={f.mode === k} onClick={() => set({ mode: k })}>{l}</button>)}</div>
            </>
          )}
          <Field label={f.type === "note" ? "Message" : "Raison (facultatif)"}><textarea className="input" rows={2} value={f.motif} onChange={(e) => set({ motif: e.target.value })} placeholder={f.type === "note" ? "ex. je préfère travailler avec…" : "ex. examen, rendez-vous…"} /></Field>
          <button className="btn btn-primary" disabled={manque} onClick={envoyer}><Send size={15} />Envoyer la demande</button>
        </>
      )}
      {mien.length > 0 && (
        <div className="myreq-list">
          {mien.map((s) => (
            <div key={s.id} className="myreq">
              <div>
                <b>{monthName(s.mois)}</b> · {resumeCondition({ ...conditionDepuisSouhait(s, null), who: null })}
                {s.motif && s.type !== "note" && <span className="block muted small">« {s.motif} »</span>}
                {s.reponse && <span className="block small reply-txt">Réponse : {s.reponse}</span>}
              </div>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span className={`chip ${s.statut === "accepted" ? "ok" : s.statut === "rejected" ? "danger" : "warn"}`}>{s.statut === "accepted" ? "acceptée" : s.statut === "rejected" ? "refusée" : "en attente"}</span>
                {s.statut === "pending" && deadlines[s.mois] && today <= deadlines[s.mois] && <button className="icon-btn" aria-label="Retirer cette demande" title="Retirer" onClick={() => retirerSouhait(s)}><Trash2 size={15} /></button>}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
