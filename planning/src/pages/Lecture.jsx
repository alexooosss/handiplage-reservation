import React, { useEffect, useState } from "react";
import { Eye, Flag, Sun, Sunset, Clock, Phone } from "lucide-react";
import { SHIFTS, shiftDu, plagesDu, matinDe, apremDe, minDuJour, estJournee, ROLES, WD, keyOf, dayLabel, deM, cap, pkey } from "../data.js";
import { supabase } from "../supabase.js";
import { Shift, PersonName, RoleDot, PageHead, Legend, Cov } from "../ui.jsx";
import { halfCounts } from "./Planning.jsx";

// Horaires réels de chaque code (src/data.js) : sert à savoir qui est présent à une heure donnée
const PLAGES = {
  M:  [["07:20", "13:10"]],
  AM: [["13:10", "19:00"]],
  CP: [["07:20", "13:10"], ["14:55", "19:00"]],
  AD: [["08:30", "17:00"]],
};
const enMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
// dk : date du jour, pour suivre les horaires de la grille horaire (septembre…)
export const presentA = (type, minutes, dk) => ((dk && plagesDu(type, dk)) || PLAGES[type] || []).some(([a, b]) => minutes >= enMinutes(a) && minutes < enMinutes(b));
const ORDRE_ROLE = { chef: 0, agent: 1, adm: 2 };

/**
 * Administratif plage : plannings des équipes en lecture seule.
 * En tête, « Aujourd'hui sur la plage » : qui est présent maintenant, responsable(s) d'abord.
 */
export default function Lecture({ team, plan, dates, mk, mName, season, dayNotes, happenings, today, monthStatus }) {
  const [filter, setFilter] = useState("all");
  // Heure courante, rafraîchie chaque minute
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setMaintenant(new Date()), 60000); return () => clearInterval(t); }, []);
  // Téléphones et personnes à prévenir (dossiers de recrutement, lisibles par l'équipe administrative)
  const [contacts, setContacts] = useState({});
  useEffect(() => {
    supabase.from("recrues").select("prenom, nom, telephone, urgence_nom, urgence_lien, urgence_tel").then(({ data, error }) => {
      if (error || !data) return;
      setContacts(Object.fromEntries(data.map((r) => [pkey({ first: r.prenom, last: r.nom }), r])));
    });
  }, []);

  const statut = monthStatus === "cloture" ? "clôturé" : monthStatus === "publie" ? "publié" : "en préparation";
  const head = (
    <PageHead title={`Planning ${deM(mName)}`} sub={`Consultation seule · ${statut}${plan ? ` · ${team.length} personnes` : ""}`}>
      <span className="chip"><Eye size={15} />Lecture seule</span>
    </PageHead>
  );
  if (!plan) {
    return (
      <>
        {head}
        <div className="panel empty-state">
          <Clock size={28} />
          <h2>Le planning {deM(mName)} est en préparation</h2>
          <p className="muted">Il apparaîtra ici dès que les responsables l’auront publié.</p>
        </div>
      </>
    );
  }

  const rows = team.filter((a) => filter === "all" || a.role === filter).sort((x, y) => (ORDRE_ROLE[x.role] ?? 9) - (ORDRE_ROLE[y.role] ?? 9));
  const counts = dates.map((d) => ({ d, ...halfCounts(team, plan, d) }));
  const evByDay = Object.fromEntries((happenings || []).map((e) => [e.date, e]));

  /* ---------- Aujourd'hui sur la plage ---------- */
  const aujourdhui = dates.find((d) => keyOf(d) === today);
  const minutes = maintenant.getHours() * 60 + maintenant.getMinutes();
  const typeDe = (a) => plan[a.id]?.[today]?.type;
  const parRole = (l) => [...l].sort((x, y) => (ORDRE_ROLE[x.role] ?? 9) - (ORDRE_ROLE[y.role] ?? 9));
  const presents = aujourdhui ? parRole(team.filter((a) => presentA(typeDe(a), minutes, today))) : [];
  const matin = aujourdhui ? parRole(team.filter((a) => matinDe(typeDe(a)))) : [];
  const apresMidi = aujourdhui ? parRole(team.filter((a) => apremDe(typeDe(a)))) : [];
  const chefsPresents = presents.filter((a) => a.role === "chef");
  // Absents du jour (maladie, congé, formation…), sans les repos
  const absents = aujourdhui ? parRole(team.filter((a) => SHIFTS[typeDe(a)]?.absence && typeDe(a) !== "R")) : [];
  const ligne = (a) => {
    const c = contacts[pkey(a)];
    return (
      <li key={a.id}>
        <div className="lect-pers">
          <RoleDot role={a.role} /><PersonName a={a} />
          <span className="lect-role">{ROLES[a.role]?.short}</span>
          {c?.telephone && <a className="lect-appel" href={`tel:${c.telephone.replace(/s/g, "")}`} aria-label={`Appeler ${a.first} ${a.last}, ${c.telephone}`}><Phone size={14} />Appeler</a>}
          <Shift t={typeDe(a)} size="sm" />
          <span className="muted lect-heure">{shiftDu(typeDe(a), today)?.time}</span>
        </div>
        {c?.urgence_tel && (
          <details className="lect-urgence">
            <summary>Personne à prévenir</summary>
            <p>{c.urgence_nom}{c.urgence_lien ? ` (${c.urgence_lien})` : ""} · <a href={`tel:${c.urgence_tel.replace(/s/g, "")}`}>{c.urgence_tel}</a></p>
          </details>
        )}
      </li>
    );
  };

  return (
    <>
      {head}

      {aujourdhui && (
        <section className="panel lect-jour" aria-labelledby="lect-jour-titre">
          <div className="panel-head">
            <h2 id="lect-jour-titre">Aujourd’hui sur la plage · {cap(dayLabel(aujourdhui))}</h2>
            <div className="right muted">{maintenant.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</div>
          </div>
          <div className="panel-body">
            <p className="lect-resp">
              <strong>{chefsPresents.length > 1 ? "Responsables en ce moment : " : "Responsable en ce moment : "}</strong>
              {chefsPresents.length ? chefsPresents.map((a) => `${a.first} ${a.last.toUpperCase()}`).join(" et ") : "aucun·e chef·fe d’équipe présent·e"}
            </p>
            <div className="lect-colonnes">
              <div>
                <h3><Clock size={16} />Présents maintenant · {presents.length}</h3>
                {presents.length ? <ul className="lect-liste">{presents.map(ligne)}</ul> : <p className="muted">Personne de l’équipe n’est en service à cette heure.</p>}
              </div>
              <div>
                <h3><Sun size={16} />Matin · {matin.length}</h3>
                {matin.length ? <ul className="lect-liste">{matin.map(ligne)}</ul> : <p className="muted">Personne.</p>}
              </div>
              <div>
                <h3><Sunset size={16} />Après-midi · {apresMidi.length}</h3>
                {apresMidi.length ? <ul className="lect-liste">{apresMidi.map(ligne)}</ul> : <p className="muted">Personne.</p>}
              </div>
            </div>
            {absents.length > 0 && <p style={{ margin: "8px 0 0" }}><b>Absents aujourd’hui :</b> {absents.map((a) => `${a.first} ${a.last.toUpperCase()} (${(SHIFTS[typeDe(a)]?.label || typeDe(a)).toLowerCase()})`).join(", ")}</p>}
          </div>
        </section>
      )}

      <div className="page-head" style={{ marginTop: aujourdhui ? 8 : 0 }}>
        <div><h2 style={{ margin: 0 }}>Planning du mois</h2></div>
        <div className="actions">
          <div className="seg" role="group" aria-label="Filtrer l’équipe">
            {[["all", "Tous"], ["chef", "Chef·fes"], ["agent", "Handiplagistes"], ["adm", "Administratif"]].map(([k, l]) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
        </div>
      </div>

      <div className="grid-scroll" role="region" aria-label={`Grille du planning ${deM(mName)}, consultation seule`} tabIndex={0}>
        <table className="plan" style={{ "--days": dates.length }}>
          <thead>
            <tr>
              <th className="who">Équipe</th>
              {dates.map((d, i) => {
                const dk = keyOf(d), we = d.getDay() === 0 || d.getDay() === 6;
                return (
                  <th key={i} className={[we && "we", d.getDay() === 1 && i > 0 && "wk", dk === today && "today"].filter(Boolean).join(" ")} title={cap(dayLabel(d))}>
                    <span className="day-btn lect-jour-tete"><span className="w">{WD[d.getDay()]}</span><span className="d">{d.getDate()}</span></span>
                  </th>
                );
              })}
            </tr>
            <tr className="notes-row">
              <th className="who"><Flag size={13} /> Événement du jour</th>
              {dates.map((d, i) => {
                const dk = keyOf(d), ev = evByDay[dk], note = dayNotes?.[dk];
                const texte = [note, ev && `${(ev.time || "").replace(":", "h")} · ${ev.title}`].filter(Boolean).join(" — ");
                return (
                  <th key={i} className={d.getDay() === 1 && i > 0 ? "wk" : undefined}>
                    {texte ? <span className={`note-chip on${ev ? " ev" : ""}`} title={texte}>{note ? note.slice(0, 6) : "•"}</span> : null}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <th className="who" scope="row"><div className="who-cell"><RoleDot role={a.role} /><PersonName a={a} /></div></th>
                {dates.map((d, i) => {
                  const dk = keyOf(d), c = plan[a.id]?.[dk] || { type: "R", ot: 0 };
                  const we = d.getDay() === 0 || d.getDay() === 6;
                  return (
                    <td key={i} className={["cell", we && "we", d.getDay() === 1 && i > 0 && "wk"].filter(Boolean).join(" ")}>
                      <span className="cell-btn lect-cellule" aria-label={`${a.first} ${a.last}, ${dayLabel(d)} : ${SHIFTS[c.type].label}`}><Shift c={c} /></span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            {[["Matin", "m"], ["Après-midi", "am"]].map(([label, k]) => (
              <tr key={k}>
                <th className="who" scope="row">{label} <span className="muted" style={{ fontWeight: 500 }}>· min {season.minHalf}</span></th>
                {counts.map((c, i) => <td key={i} className={c.d.getDay() === 1 && i > 0 ? "wk" : undefined}><Cov n={c[k]} min={minDuJour(keyOf(c.d), season.minHalf)} /></td>)}
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      <Legend minHalf={season.minHalf} journee={dates.some((d) => estJournee(keyOf(d)))} />
    </>
  );
}
