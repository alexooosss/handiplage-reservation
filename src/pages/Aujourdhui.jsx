import React, { useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, LifeBuoy, Sun, Sunset, UserX, Flag, CheckCircle2, ArrowRight, Inbox, ListChecks, Send, Lock } from "lucide-react";
import { SHIFTS, shiftDu, matinDe, apremDe, minDuJour, estJournee, ROLES, WD, keyOf, parseDate, addDays, dayLabel, cap, monthDates, monthName, monthEnded, deM } from "../data.js";
import { PageHead, Panel, RoleDot, Cov, Shift } from "../ui.jsx";

const ORDRE_ROLE = { chef: 0, agent: 1, adm: 2 };
const parRole = (l) => [...l].sort((x, y) => (ORDRE_ROLE[x.role] ?? 9) - (ORDRE_ROLE[y.role] ?? 9) || x.first.localeCompare(y.first));
const lundiDe = (d) => addDays(d, -((d.getDay() + 6) % 7));

/**
 * Responsables, surtout sur téléphone : la journée en un coup d'œil (qui est là, qui manque, ce qui est à traiter)
 * et un onglet Semaine. Les mois sans planning ou hors saison affichent simplement « pas de planning ».
 */
export default function Aujourdhui({ monthTeams, plans, archives, season, today, happenings = [], dayNotes = {}, signalements = [], renforts = [], ouvrirRenfort, setPage, openMonth, pending = [], souhaits = [], publishedAll = {}, months = [] }) {
  const debutSaison = season.open, finSaison = season.close;
  const jourInitial = today < debutSaison ? debutSaison : today > finSaison ? finSaison : today;
  const [jour, setJour] = useState(jourInitial);
  const [vue, setVue] = useState("jour");

  // Planning d'un jour (version clôturée en priorité), équipe du mois, et présence aux demi-journées
  const infoJour = (dk) => {
    const m = dk.slice(0, 7), team = monthTeams[m] || [];
    const plan = archives.find((a) => a.mk === m)?.snapshot || plans[m];
    const ouvert = monthDates(m, season.open, season.close).some((d) => keyOf(d) === dk);
    if (!plan || !ouvert || !team.length) return { m, team, plan: null, ouvert };
    const cell = (a) => plan[a.id]?.[dk] || { type: "R", ot: 0 };
    const matin = parRole(team.filter((a) => matinDe(cell(a).type)));
    const aprem = parRole(team.filter((a) => apremDe(cell(a).type)));
    const adm = team.filter((a) => cell(a).type === "AD");
    const absents = parRole(team.filter((a) => SHIFTS[cell(a).type]?.absence && cell(a).type !== "R"));
    const repos = parRole(team.filter((a) => cell(a).type === "R"));
    return { m, team, plan, ouvert, cell, matin, aprem, adm, absents, repos };
  };
  const decaler = (n) => { const d = keyOf(addDays(parseDate(jour), n)); setJour(d < debutSaison ? debutSaison : d > finSaison ? finSaison : d); };
  const ev = (dk) => happenings.filter((e) => e.date === dk && e.title && e.statut !== "brouillon");

  // Tableau de bord : tout ce qui attend le responsable, quel que soit le jour affiché
  const signales = signalements.filter((s) => s.statut === "nouveau");
  const ouverts = renforts.filter((r) => r.statut === "ouvert" && r.dk >= today);
  const souhaitsAtt = souhaits.filter((s) => s.statut === "pending").length;
  const estClos = (m) => archives.some((a) => a.mk === m);
  const aPublier = months.filter((m) => !estClos(m) && !publishedAll[m] && plans[m] && (monthTeams[m] || []).some((a) => plans[m][a.id]) && !monthEnded(m, season, today));
  const aCloturer = months.filter((m) => !estClos(m) && publishedAll[m] && monthEnded(m, season, today));
  const pl = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
  const lien = (key, Icone, texte, aller) => <button key={key} className="rf-ligne auj-lien" onClick={aller}><Icone size={16} /><span>{texte}</span><ArrowRight size={15} /></button>;
  const aTraiter = setPage && [
    signales.length > 0 && lien("sig", UserX, `${pl(signales.length, "absence signalée", "absences signalées")} à confirmer`, () => setPage("renforts")),
    ...ouverts.map((r) => { const dispo = r.reponses.filter((x) => x.statut === "dispo").length; return lien(r.id, LifeBuoy, `Renfort ${dayLabel(parseDate(r.dk))}, ${r.demi === "M" ? "matin" : "après-midi"} : ${pl(dispo, "disponible", "disponibles")}`, () => setPage("renforts")); }),
    pending.length > 0 && lien("dem", Inbox, `${pl(pending.length, "demande d’agent", "demandes d’agents")} en attente`, () => setPage("demandes")),
    souhaitsAtt > 0 && lien("sou", ListChecks, `${pl(souhaitsAtt, "souhait", "souhaits")} de disponibilité à valider`, () => setPage("conditions")),
    ...aPublier.map((m) => lien("pub" + m, Send, `Planning ${deM(monthName(m))} en brouillon : à publier`, () => openMonth && openMonth(m))),
    ...aCloturer.map((m) => lien("clo" + m, Lock, `Planning ${deM(monthName(m))} terminé : à clôturer`, () => openMonth && openMonth(m))),
  ].filter(Boolean);
  const blocATraiter = aTraiter && (
    <Panel title="À traiter" flush>
      {aTraiter.length ? aTraiter : <p className="panel-body muted" style={{ margin: 0 }}><CheckCircle2 size={15} style={{ verticalAlign: -3 }} /> Rien à traiter.</p>}
    </Panel>
  );

  const nav = (
    <div className="auj-nav">
      <div className="seg" role="group" aria-label="Vue">
        <button aria-pressed={vue === "jour"} onClick={() => setVue("jour")}>Jour</button>
        <button aria-pressed={vue === "semaine"} onClick={() => setVue("semaine")}>Semaine</button>
      </div>
      <div className="auj-fleches">
        <button className="icon-btn" aria-label={vue === "jour" ? "Jour précédent" : "Semaine précédente"} disabled={jour <= debutSaison} onClick={() => decaler(vue === "jour" ? -1 : -7)}><ChevronLeft size={20} /></button>
        {jour !== jourInitial && <button className="btn btn-quiet btn-sm" onClick={() => setJour(jourInitial)}>Aujourd’hui</button>}
        <button className="icon-btn" aria-label={vue === "jour" ? "Jour suivant" : "Semaine suivante"} disabled={jour >= finSaison} onClick={() => decaler(vue === "jour" ? 1 : 7)}><ChevronRight size={20} /></button>
      </div>
    </div>
  );

  if (vue === "semaine") {
    const lundi = lundiDe(parseDate(jour));
    const jours = Array.from({ length: 7 }, (_, i) => keyOf(addDays(lundi, i)));
    return (
      <>
        <PageHead title={`Semaine du ${dayLabel(lundi)}`} sub="Effectif du matin et de l’après-midi ; touchez un jour pour le détail." />
        <div className="auj-page">
        <div className="auj-haut">{blocATraiter}</div>
        <div className="auj-principal">
        {nav}
        <div className="auj-semaine">
          {jours.map((dk) => {
            const i = infoJour(dk), d = parseDate(dk);
            return (
              <button key={dk} className={`auj-sjour${dk === today ? " today" : ""}`} onClick={() => { setJour(dk); setVue("jour"); }}>
                <span className="auj-sdate"><span>{WD[d.getDay()]}</span><b>{d.getDate()}</b></span>
                {!i.plan ? <span className="muted small">{i.ouvert ? "pas de planning" : "fermé"}</span> : <>
                  <span className="auj-scov"><Sun size={14} /><Cov n={i.matin.length} min={minDuJour(dk, season.minHalf)} /></span>
                  <span className="auj-scov"><Sunset size={14} /><Cov n={i.aprem.length} min={minDuJour(dk, season.minHalf)} /></span>
                  <span className="auj-smarks">
                    {i.absents.length > 0 && <span className="chip warn"><UserX size={11} /> {i.absents.length}</span>}
                    {ev(dk).length > 0 && <span className="chip brand"><Flag size={11} /> {ev(dk).length}</span>}
                  </span>
                </>}
              </button>
            );
          })}
        </div>
        </div>
        </div>
      </>
    );
  }

  const i = infoJour(jour);
  const minJour = minDuJour(jour, season.minHalf);
  const bas = !i.plan ? [] : estJournee(jour)
    ? [["M", "journée", Math.min(i.matin.length, i.aprem.length)]].filter(([, , n]) => n < minJour)
    : [["M", "matin", i.matin.length], ["AM", "après-midi", i.aprem.length]].filter(([, , n]) => n < minJour);
  const ligne = (a) => {
    const c = i.cell(a);
    return <li key={a.id}><RoleDot role={a.role} /><span>{a.first} <b>{a.last.toUpperCase()}</b>{a.role === "chef" && <span className="muted small"> · {ROLES.chef.short}</span>}</span>{c.type === "CP" && <Shift c={c} size="sm" />}</li>;
  };
  return (
    <>
      <PageHead title={cap(dayLabel(parseDate(jour)))} sub={jour === today ? "Aujourd’hui" : jour < today ? "Jour passé" : "Jour à venir"} />
      <div className="auj-page">
      <div className="auj-haut">{blocATraiter}</div>
      <div className="auj-principal">
      {nav}
      {!i.plan ? (
        <Panel><p className="muted" style={{ margin: 0 }}>{i.ouvert ? "Pas encore de planning pour ce jour." : "La plage est fermée ce jour-là (hors saison)."}</p></Panel>
      ) : (
        <div className="auj">
          {bas.map(([demi, l, n]) => (
            <div key={demi} className="note danger auj-alerte"><AlertTriangle size={18} /><span><b>{cap(l)} : {n} / {minJour}</b> (sous le minimum)</span>
              {ouvrirRenfort && <button className="btn btn-primary btn-sm" onClick={() => ouvrirRenfort({ mk: i.m, dk: jour, demi })}><LifeBuoy size={15} />Appel à renfort</button>}</div>
          ))}
          <div className="auj-demis">
          <Panel title={<><Sun size={16} style={{ verticalAlign: -3 }} /> Matin · {i.matin.length} <span className="muted small">{shiftDu("M", jour).time}</span></>} flush>
            <ul className="auj-liste">{i.matin.map(ligne)}</ul>
          </Panel>
          <Panel title={<><Sunset size={16} style={{ verticalAlign: -3 }} /> Après-midi · {i.aprem.length} <span className="muted small">{shiftDu("AM", jour).time}</span></>} flush>
            <ul className="auj-liste">{i.aprem.map(ligne)}</ul>
          </Panel>
          </div>
        </div>
      )}
      </div>
      {i.plan && (
        <div className="auj auj-bas">
          {(i.absents.length > 0 || i.adm.length > 0 || i.repos.length > 0) && (
            <Panel flush>
              <div className="panel-body" style={{ gap: 6 }}>
                {i.absents.length > 0 && <p style={{ margin: 0 }}><b>Absents :</b> {i.absents.map((a) => `${a.first} (${(SHIFTS[i.cell(a).type]?.label || i.cell(a).type).toLowerCase()})`).join(", ")}</p>}
                {i.adm.length > 0 && <p className="small" style={{ margin: 0 }}><b>Administratif :</b> {i.adm.map((a) => a.first).join(", ")}</p>}
                {i.repos.length > 0 && <p className="muted small" style={{ margin: 0 }}>Au repos : {i.repos.map((a) => a.first).join(", ")}</p>}
              </div>
            </Panel>
          )}
          {(ev(jour).length > 0 || dayNotes[jour]) && (
            <Panel flush><div className="panel-body" style={{ gap: 4 }}>
              {dayNotes[jour] && <p style={{ margin: 0 }}><Flag size={14} style={{ verticalAlign: -2 }} /> <b>{dayNotes[jour]}</b></p>}
              {ev(jour).map((e) => <p key={e.id} style={{ margin: 0 }}><Flag size={14} style={{ verticalAlign: -2 }} /> {e.time?.replace(":", "h")} · <b>{e.title}</b>{e.instructions && <span className="block muted small">{e.instructions}</span>}</p>)}
            </div></Panel>
          )}
          {openMonth && <button className="btn btn-quiet btn-sm" style={{ justifySelf: "start" }} onClick={() => openMonth(i.m)}>Voir la grille du mois</button>}
        </div>
      )}
      </div>
    </>
  );
}
