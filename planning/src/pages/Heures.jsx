import React, { useState } from "react";
import { Download, Lock, Plus, X, Check, AlertTriangle, CheckCircle2 } from "lucide-react";
import { SHIFTS, OT_ADD, ROLES, keyOf, fmtH, shortDay, totalsFor, deM, downloadHoursCsv, downloadDetailCsv, bilanTemps, parseDate, dayLabel, regles as reglesDe, accord } from "../data.js";
import { PageHead, Panel, NoPlan, Avatar, PersonName, Shift } from "../ui.jsx";

export default function Heures({ team, plan, dates, mk, mName, generate, setCell, say, cells = {}, regles }) {
  const R = regles || reglesDe(null);
  const [sort, setSort] = useState("total");
  const [selId, setSelId] = useState(team.find((a) => a.role === "agent")?.id || team[0]?.id || "");
  if (!plan) return <><PageHead title="Heures" /><NoPlan month={mName} onGenerate={generate} /></>;
  const exportCsv = () => { downloadHoursCsv(team, dates, plan, mk, cells, R); say("Décompte du mois téléchargé (.csv), à ouvrir dans Excel."); };
  const exportDetail = () => { downloadDetailCsv(team, dates, plan, mk, cells, R); say("Détail par jour téléchargé (.csv), à ouvrir dans Excel."); };
  const rows = team.map((a) => {
    const t = totalsFor(a, dates, plan), b = bilanTemps(a, dates, cells[a.id] || plan[a.id], R);
    return { a, ...t, b, sup: b.supMois };
  }).sort((x, y) => (sort === "name" ? x.a.last.localeCompare(y.a.last) : sort === "sup" ? y.sup - x.sup : y.total - x.total));
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const avg = sum("total") / rows.length, maxT = Math.max(...rows.map((r) => r.total));
  const nbAlertes = rows.reduce((s, r) => s + r.b.alertes.length, 0);

  const other = (h) => (h === "M" ? "AM" : "M");
  const dispo = (c) => {
    if (!c || c.type === "R") return { state: "rest" };
    if (c.manual && c.comp) return { state: "added", half: c.compHalf };
    if (c.type === "M" || c.type === "AM") return c.tag ? { state: "locked", reason: c.tag === "VR" ? "veille de repos" : "lendemain de repos" } : { state: "free", half: other(c.type) };
    if (c.type === "CP") return { state: "locked", reason: c.comp ? "coupé de compensation" : "déjà en coupé" };
    if (c.type === "AD") return { state: "locked", reason: "administratif" };
    return { state: "locked", reason: (SHIFTS[c.type]?.label || c.type).toLowerCase() };
  };
  const sel = team.find((a) => a.id === selId);
  const selRow = rows.find((r) => r.a.id === selId);
  const selDays = sel ? dates.filter((d) => plan[sel.id][keyOf(d)]?.type !== "R") : [];
  const freeN = sel ? selDays.filter((d) => dispo(plan[sel.id][keyOf(d)]).state === "free").length : 0;

  return (
    <>
      <PageHead title={`Heures ${deM(mName)}`} sub={`${team.length} personnes · ${fmtH(sum("total"))} au total, dont ${fmtH(sum("sup"))} d’heures sup au-delà du contrat · moyenne ${fmtH(avg)} par personne`}>
        <div className="seg" role="group" aria-label="Trier"><button aria-pressed={sort === "total"} onClick={() => setSort("total")}>Total</button><button aria-pressed={sort === "sup"} onClick={() => setSort("sup")}>Heures sup</button><button aria-pressed={sort === "name"} onClick={() => setSort("name")}>Nom</button></div>
        <button className="btn btn-ghost btn-sm" onClick={exportCsv}><Download size={15} />Décompte pour la paie (.csv)</button>
        <button className="btn btn-ghost btn-sm" onClick={exportDetail}><Download size={15} />Détail par jour (.csv)</button>
      </PageHead>

      <div className="todo" aria-label="Seuils de temps de travail">
        {nbAlertes
          ? <span className="todo-item warn"><AlertTriangle size={16} />{nbAlertes} alerte{nbAlertes > 1 ? "s" : ""} de temps de travail : cliquez une personne pour le détail. Ce sont des avertissements, rien n’est bloqué.</span>
          : <span className="todo-item ok"><CheckCircle2 size={16} />Aucun seuil de temps de travail dépassé (réglables dans Réglages)</span>}
      </div>

      <div className="split" style={{ gridTemplateColumns: "minmax(0, 1fr) 380px" }}>
        <Panel title="Décompte par personne" right={<span className="muted small">Heures sup = au-delà du contrat, semaine du lundi au dimanche</span>} flush>
          <div style={{ overflowX: "auto" }}>
            <table className="data m-hours">
              <thead><tr><th>Personne</th><th className="r">Jours</th><th className="r">Coupés</th><th className="r">Total</th><th className="r">dont sup.</th><th className="r" title="Demi-journées complétées en coupé">Ajoutées</th><th className="r">Alertes</th><th style={{ width: "18%" }}>Écart au mois</th></tr></thead>
              <tbody>
                {rows.map(({ a, worked, cp, total, ot, sup, b }) => {
                  const delta = total - avg;
                  return (
                    <tr key={a.id} className={a.id === selId ? "is-sel" : undefined} onClick={() => setSelId(a.id)} style={{ cursor: "pointer" }}>
                      <td><div style={{ display: "flex", alignItems: "center", gap: 10 }}><Avatar a={a} size={28} /><PersonName a={a} /><span className="muted small">{ROLES[a.role]?.short}{b.contrat !== R.contrat ? ` · ${b.contrat} h` : ""}</span></div></td>
                      <td className="r num" data-label="Jours">{worked}</td>
                      <td className="r num" data-label="Coupés">{cp}</td>
                      <td className="r num" data-label="Total"><b>{fmtH(total)}</b></td>
                      <td className="r num" data-label="dont sup.">{sup ? <span className="chip magenta">{fmtH(sup)}</span> : <span className="muted">·</span>}</td>
                      <td className="r num" data-label="Ajoutées">{ot ? `+${fmtH(ot)}` : <span className="muted">·</span>}</td>
                      <td className="r" data-label="Alertes">{b.alertes.length ? <span className="chip warn"><AlertTriangle size={11} /> {b.alertes.length}</span> : <span className="muted">·</span>}</td>
                      <td><div style={{ display: "flex", alignItems: "center", gap: 8 }}><div className="bar" style={{ flex: 1 }}><i style={{ width: `${(total / maxT) * 100}%` }} /></div><span className="num small" style={{ minWidth: 50, textAlign: "right", color: Math.abs(delta) > 12 ? "var(--warn)" : "var(--ink-3)" }}>{delta >= 0 ? "+" : "−"}{fmtH(Math.abs(delta))}</span></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <div style={{ display: "grid", gap: 18, alignContent: "start" }}>
          {sel && selRow && <DetailPersonne a={sel} b={selRow.b} R={R} />}

          <Panel title="Ajouter des heures sup" flush>
            <div className="panel-body" style={{ gap: 10 }}>
              <p className="hint" style={{ marginTop: 0 }}>Complétez une demi-journée disponible : elle passe en coupé (+{fmtH(OT_ADD)}). Ces heures sont repérées à part (« ajoutées ») ; elles deviennent des heures sup si la semaine dépasse le contrat.</p>
              <select className="select" value={selId} onChange={(e) => setSelId(e.target.value)} aria-label="Personne">
                {team.map((a) => <option key={a.id} value={a.id}>{a.first} {a.last.toUpperCase()}</option>)}
              </select>
              {sel && <p className="small muted">{accord(freeN, `${freeN} jour(s) disponible(s)`)} en {mName.toLowerCase()}.</p>}
            </div>
            <div className="ot-list">
              {selDays.map((d) => {
                const dk = keyOf(d), c = plan[sel.id][dk], info = dispo(c);
                return (
                  <div key={dk} className="ot-row">
                    <span className="num small" style={{ width: 74, whiteSpace: "nowrap" }}>{shortDay(d)}</span>
                    <Shift c={c} size="sm" />
                    <span className="ot-act">
                      {info.state === "free" && <button className="btn btn-ghost btn-sm" onClick={() => setCell(sel.id, dk, { type: "CP", comp: true, manual: true, compHalf: info.half, tag: null, ot: (c.ot || 0) + OT_ADD })}><Plus size={13} />{info.half === "AM" ? "après-midi" : "matin"} · +{fmtH(OT_ADD)}</button>}
                      {info.state === "added" && <><span className="chip ok"><Check size={12} />complété</span><button className="icon-btn" aria-label="Retirer" onClick={() => setCell(sel.id, dk, { type: info.half === "AM" ? "M" : "AM", comp: false, manual: false, compHalf: null, ot: 0 })}><X size={15} /></button></>}
                      {info.state === "locked" && <span className="muted small"><Lock size={11} /> {info.reason}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

/* Semaine par semaine : heures, écart au contrat, heures sup et jours où elles tombent ; alertes */
function DetailPersonne({ a, b, R }) {
  return (
    <Panel title={`${a.first} ${a.last.toUpperCase()}`} right={<span className="muted small">contrat {b.contrat} h / semaine</span>} flush>
      <div className="panel-body" style={{ gap: 12 }}>
        {b.alertes.length > 0 && (
          <div className="note warn"><AlertTriangle size={16} /><span>{b.alertes.map((x, i) => <span key={i} className="block">{x.texte}</span>)}</span></div>
        )}
        <table className="data compact">
          <thead><tr><th>Semaine</th><th className="r">Heures</th><th className="r">Écart</th><th className="r">Sup.</th></tr></thead>
          <tbody>
            {b.semaines.map((s) => {
              const ecart = s.heures - b.contrat, joursSup = s.jours.filter((j) => j.sup > 0);
              const partielle = s.jours.some((j) => !j.dansMois && j.heures > 0);
              return (
                <tr key={s.lundi}>
                  <td>
                    <span className="small">du {dayLabel(parseDate(s.lundi))}</span>
                    {partielle && <span className="muted small block">avec des jours d’un mois voisin</span>}
                    {joursSup.map((j) => <span key={j.dk} className="muted small block">{shortDay(j.d)} : {fmtH(j.sup)} sup{!j.dansMois ? " (autre mois)" : ""}</span>)}
                  </td>
                  <td className="r num">{fmtH(s.heures)}</td>
                  <td className="r num" style={{ color: ecart > 0 ? "var(--magenta)" : "var(--ink-3)" }}>{ecart >= 0 ? "+" : "−"}{fmtH(Math.abs(ecart))}</td>
                  <td className="r num">{s.sup ? <b>{fmtH(s.sup)}</b> : <span className="muted">·</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small" style={{ margin: 0 }}>Heures sup du mois : <b>{fmtH(b.supMois)}</b> (seuil d’alerte {R.seuils.supMois} h). Les heures sup d’une semaine sont attribuées au jour où le total dépasse le contrat.</p>
      </div>
    </Panel>
  );
}
