import React, { useState } from "react";
import { Archive, ArrowLeft, CheckCircle2, Download, History } from "lucide-react";
import { WD, ROLES, parseDate, monthName, fmtH, totalsFor, monthDates, downloadHoursCsv, downloadDetailCsv } from "../data.js";
import { PageHead, Panel, Shift, PersonName, RoleDot, Legend } from "../ui.jsx";

// Une ligne du journal : date, heure, auteur, texte
const quand = (at) => `${new Date(at).toLocaleDateString("fr-FR")} à ${new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
function Journal({ entries }) {
  return (
    <ol className="arc-log">
      {entries.map((l, i) => <li key={l.id || i}><History size={14} /><span className="when">{quand(l.at)}{l.by ? ` · ${l.by}` : ""}</span><span>{l.text}</span></li>)}
    </ol>
  );
}

export default function Historique({ archives, months, plans, monthTeams, season, openMonth, say, journal = [], publishedAll = {}, cells, regles }) {
  const [viewing, setViewing] = useState(null);
  const [filtre, setFiltre] = useState("");
  const journalDe = (mk, arcLog = []) => [...journal.filter((l) => l.mk === mk), ...arcLog].sort((a, b) => b.at - a.at);
  // Jours d'un planning enregistré (sert aussi pour les mois d'une saison précédente)
  const daysOf = (snap) => [...new Set(Object.values(snap || {}).flatMap((byDay) => Object.keys(byDay || {})))].sort();
  const found = archives.find((a) => a.mk === viewing);
  const arc = found || (viewing && plans[viewing] ? { mk: viewing, snapshot: plans[viewing], draft: true } : null);
  if (arc) {
    const team = (arc.team || monthTeams[arc.mk] || []).filter((a) => arc.snapshot[a.id]);
    const days = daysOf(arc.snapshot), dts = days.map(parseDate);
    const rows = team.map((a) => ({ a, ...totalsFor(a, dts, arc.snapshot) }));
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
    return (
      <>
        <PageHead title={`${monthName(arc.mk)} ${arc.mk.slice(0, 4)}`} sub={`${arc.draft ? "Brouillon, jamais validé" : `Version validée le ${arc.validatedAt}`} · ${team.length} personnes · lecture seule`}>
          <button className="btn btn-ghost btn-sm" onClick={() => { downloadHoursCsv(team, dts, arc.snapshot, arc.mk, cells, regles); say("Décompte des heures téléchargé (.csv), à ouvrir dans Excel."); }}><Download size={15} />Décompte pour la paie (.csv)</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { downloadDetailCsv(team, dts, arc.snapshot, arc.mk, cells, regles); say("Détail par jour téléchargé (.csv), à ouvrir dans Excel."); }}><Download size={15} />Détail par jour (.csv)</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setViewing(null)}><ArrowLeft size={15} />Tous les mois</button>
        </PageHead>
        <div className="grid-scroll" style={{ maxHeight: "none" }}>
          <table className="plan">
            <thead><tr><th className="who">Équipe · total</th>{days.map((dk) => { const d = parseDate(dk); return <th key={dk} className={d.getDay() === 0 || d.getDay() === 6 ? "we" : undefined}><span className="w">{WD[d.getDay()]}</span><span className="d">{d.getDate()}</span></th>; })}</tr></thead>
            <tbody>
              {team.map((a) => (
                <tr key={a.id}>
                  <th className="who"><div className="who-cell"><RoleDot role={a.role} /><PersonName a={a} /><span className="who-meta">{fmtH(totalsFor(a, days.map(parseDate), arc.snapshot).total)}</span></div></th>
                  {days.map((dk) => <td key={dk} className="cell"><span className="cell-static">{arc.snapshot[a.id]?.[dk] && <Shift c={arc.snapshot[a.id][dk]} />}</span></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Legend />

        <div className="arc-extra">
          <Panel title="Heures du mois" right={<span className="muted small">{fmtH(sum("total"))} au total dont {fmtH(sum("ot"))} d’heures sup</span>} flush>
            <table className="data">
              <thead><tr><th>Personne</th><th>Fonction</th><th className="r">Jours</th><th className="r">Coupés</th><th className="r">Base</th><th className="r">Sup.</th><th className="r">Total</th></tr></thead>
              <tbody>
                {rows.map(({ a, worked, cp, base, ot, total }) => (
                  <tr key={a.id}>
                    <td><PersonName a={a} /></td>
                    <td className="muted">{ROLES[a.role].label}</td>
                    <td className="r num">{worked}</td>
                    <td className="r num">{cp}</td>
                    <td className="r num">{fmtH(base)}</td>
                    <td className="r num">{ot ? `+${fmtH(ot)}` : "·"}</td>
                    <td className="r num"><b>{fmtH(total)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          {!arc.draft && (
            <Panel title="Journal du mois">
              {journalDe(arc.mk, arc.log || []).length === 0
                ? <p className="muted">Aucune modification notée pour ce mois.</p>
                : <Journal entries={journalDe(arc.mk, arc.log || [])} />}
            </Panel>
          )}
        </div>
      </>
    );
  }
  // Tous les mois connus : la saison en cours et ceux des saisons précédentes qui ont un planning ou une équipe
  const has = (mk) => archives.some((a) => a.mk === mk) || (plans[mk] && Object.keys(plans[mk]).length) || (monthTeams[mk] || []).length;
  const all = [...new Set([...months, ...archives.map((a) => a.mk), ...Object.keys(plans), ...Object.keys(monthTeams)])].filter((mk) => months.includes(mk) || has(mk))
    .sort((x, y) => (x.slice(0, 4) === y.slice(0, 4) ? x.localeCompare(y) : y.localeCompare(x)));
  return (
    <>
      <PageHead title="Historique" sub="Chaque mois passe par trois étapes : brouillon (préparé par les responsables), publié (visible par l’équipe, modifiable, chaque changement est noté au journal), puis clôturé une fois terminé (figé, envoyé à la paie)." />
      <Panel flush>
        <table className="data m-hist">
          <thead><tr><th>Mois</th><th>État</th><th className="r">Personnes</th><th className="r">Heures</th><th className="r">Heures sup</th><th className="r"><span className="sr">Actions</span></th></tr></thead>
          <tbody>
            {all.map((mk, i) => {
              const a = archives.find((x) => x.mk === mk);
              const team = a?.team || monthTeams[mk] || [], plan = a ? a.snapshot : plans[mk];
              const inSeason = months.includes(mk);
              const dates = inSeason ? monthDates(mk, season.open, season.close) : daysOf(plan).map(parseDate);
              const year = mk.slice(0, 4), newYear = i === 0 || all[i - 1].slice(0, 4) !== year;
              const tot = plan ? team.map((p) => totalsFor(p, dates, plan)) : [];
              return (
                <React.Fragment key={mk}>
                {newYear && <tr className="year-row"><th colSpan={6}>Saison {year}{year === season.open.slice(0, 4) ? " · en cours" : ""}</th></tr>}
                <tr>
                  <td><b>{monthName(mk)} {mk.slice(0, 4)}</b></td>
                  <td>{a ? <span className="chip ok"><CheckCircle2 size={12} />clôturé le {a.validatedAt}</span> : publishedAll[mk] && plan ? <span className="chip brand">publié le {publishedAll[mk].at}</span> : plan ? <span className="chip warn">brouillon</span> : <span className="chip neutral">à générer</span>}</td>
                  <td className="r num" data-label="Personnes">{team.length}</td>
                  <td className="r num" data-label="Heures">{plan ? fmtH(tot.reduce((s, t) => s + t.total, 0)) : "·"}</td>
                  <td className="r num" data-label="Sup">{plan ? fmtH(tot.reduce((s, t) => s + t.ot, 0)) : "·"}</td>
                  <td className="r">{a ? <button className="btn btn-primary btn-sm" onClick={() => setViewing(mk)}><Archive size={14} />Voir l’archive</button> : inSeason ? <button className="btn btn-ghost btn-sm" onClick={() => openMonth(mk)}>Ouvrir</button> : plan ? <button className="btn btn-ghost btn-sm" onClick={() => setViewing(mk)}>Voir</button> : null}</td>
                </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <Panel title="Journal des modifications" right={
        <select className="select" style={{ width: "auto" }} value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtrer le journal par mois">
          <option value="">Tous les mois</option>
          {[...new Set(journal.map((l) => l.mk))].sort().reverse().map((mk) => <option key={mk} value={mk}>{monthName(mk)} {mk.slice(0, 4)}</option>)}
        </select>}>
        {journal.length === 0
          ? <p className="muted">Rien pour l’instant. Les publications, clôtures, demandes traitées et modifications des mois publiés s’afficheront ici, avec leur auteur.</p>
          : <Journal entries={journal.filter((l) => !filtre || l.mk === filtre).sort((a, b) => b.at - a.at).slice(0, 200)} />}
      </Panel>
    </>
  );
}
