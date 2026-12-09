import React, { useState, useEffect } from "react";
import { AlertTriangle, ArrowRight, ChevronDown, ArrowLeftRight, CalendarDays, CheckCircle2, Inbox, Lock, Plus, Wand2, X, Archive, Flag, Send, Undo2, History } from "lucide-react";
import { SHIFTS, shiftDu, otCase, matinDe, apremDe, minDuJour, horairesDuJour, estJournee, WORK, OFF, OFF_ACTIFS, OT_ADD, ROLES, WD, WD_FULL, keyOf, addDays, fmtH, cap, dayLabel, totalsFor, deM, verifierConditions, conditionsDuMois, resumeCondition, memeContenu, alertesEquipe, accord } from "../data.js";
import { Shift, Avatar, PersonName, RoleDot, PageHead, Legend, NoPlan, Stepper, Cov } from "../ui.jsx";

export const halfCounts = (team, plan, d) => {
  const dk = keyOf(d); let m = 0, am = 0;
  team.forEach((a) => { const t = plan[a.id]?.[dk]?.type; if (matinDe(t)) m++; if (apremDe(t)) am++; });
  return { m, am };
};
// Règles de permutation du site actuel : demi-journée simple, pas de repos la veille ni le lendemain, même fonction
export function swapInfo(plan, id, d) {
  const c = plan[id]?.[keyOf(d)];
  if (!c || (c.type !== "M" && c.type !== "AM")) return { ok: false, reason: c ? (c.type === "CP" ? "en coupé" : SHIFTS[c.type].label.toLowerCase()) : "—" };
  if (plan[id]?.[keyOf(addDays(d, -1))]?.type === "R") return { ok: false, half: c.type, reason: "lendemain de repos" };
  if (plan[id]?.[keyOf(addDays(d, 1))]?.type === "R") return { ok: false, half: c.type, reason: "veille de repos" };
  return { ok: true, half: c.type };
}

export default function Planning(p) {
  const { team, plan, dates, mk, mName, season, sel, setSel, dayNotes, setDayNotes, happenings, pending, setPage, generate, archived, today, state, published, ended, askConfirm } = p;
  const [filter, setFilter] = useState("all");
  const [noteEdit, setNoteEdit] = useState(null);
  const [todoOuvert, setTodoOuvert] = useState(false);
  const [legendeOuverte, setLegendeOuverte] = useState(false);   // téléphone seulement : sur ordinateur la légende est toujours visible
  // Échap ferme le panneau de détail
  useEffect(() => {
    if (!p.sel) return;
    const onKey = (e) => e.key === "Escape" && e.target.tagName !== "INPUT" && p.setSel(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.sel]);
  if (!plan) return <><PageHead title={`Planning ${deM(mName)}`} /><NoPlan month={mName} onGenerate={generate} /></>;
  const counts = dates.map((d) => ({ d, ...halfCounts(team, plan, d) }));
  // Minimum du jour : celui des Réglages, ou celui de la grille horaire les jours en journée entière
  const minDe = (d) => minDuJour(keyOf(d), season.minHalf);
  const journeeMois = dates.some((d) => estJournee(keyOf(d)));
  const lows = counts.flatMap((c) => estJournee(keyOf(c.d))
    ? [Math.min(c.m, c.am) < minDe(c.d) && { ...c, half: "journée", n: Math.min(c.m, c.am) }].filter(Boolean)
    : [c.m < minDe(c.d) && { ...c, half: "matin", n: c.m }, c.am < minDe(c.d) && { ...c, half: "après-midi", n: c.am }].filter(Boolean));
  const rows = team.filter((a) => filter === "all" || a.role === filter);
  const evByDay = Object.fromEntries(happenings.map((e) => [e.date, e]));
  const ecarts = verifierConditions(p.conditions || [], team, dates, plan, season.minHalf, mk);
  // Seuils de temps de travail dépassés (avertissement seulement) ; repère sur les cases concernées
  const alertes = p.regles ? alertesEquipe(team, dates, p.cells || {}, p.regles) : [];
  const alerteCase = {};
  alertes.forEach((x) => { if (x.dk) (alerteCase[`${x.a.id}|${x.dk}`] ||= []).push(x.texte); });
  // Jours en journée entière sans chef·fe (la génération en place un chaque jour si elle le peut)
  const sansChef = team.some((a) => a.role === "chef") ? dates.filter((d) => estJournee(keyOf(d)) && !team.some((a) => a.role === "chef" && plan[a.id]?.[keyOf(d)]?.type === "J")) : [];
  const chefsAlone = counts.filter((c) => { const ch = team.filter((a) => a.role === "chef").map((a) => plan[a.id][keyOf(c.d)]?.type); return ch.length === 2 && ch[0] === ch[1] && (ch[0] === "M" || ch[0] === "AM"); }).length;

  // « À traiter » : chaque bandeau a un libellé court pour la ligne de résumé (bandeaux repliés par défaut)
  const nbSig = (p.signalements || []).filter((x) => x.statut === "nouveau").length;
  const todoItems = [
    lows.length > 0
      ? { k: "pb", court: accord(lows.length, `${lows.length} demi-journée(s) sous le minimum`), el: <button className="todo-item danger" onClick={() => setSel({ day: keyOf(lows[0].d) })}><AlertTriangle size={16} />Effectif insuffisant : {lows.length} demi-journée{lows.length > 1 ? "s" : ""} sous le minimum ({lows.slice(0, 3).map((l) => `${WD[l.d.getDay()]} ${l.d.getDate()} ${l.half}`).join(", ")}{lows.length > 3 ? "…" : ""})<ArrowRight size={15} className="arrow" /></button> }
      : { k: "ok", el: <span className="todo-item ok"><CheckCircle2 size={16} />Toutes les demi-journées ont au moins le minimum de personnes</span> },
    ((p.signalements || []).some((s) => s.statut === "nouveau")) && { k: "pb", court: accord(nbSig, `${nbSig} absence(s) à confirmer`), el: <button className="todo-item danger" onClick={() => setPage("renforts")}><AlertTriangle size={16} />{(() => { const n = (p.signalements || []).filter((s) => s.statut === "nouveau").length; return accord(n, `${n} absence(s) imprévue(s) signalée(s)`); })()} : à confirmer, puis renfort si besoin<ArrowRight size={15} className="arrow" /></button> },
    (pending.length > 0) && { k: "pb", court: accord(pending.length, `${pending.length} demande(s) d’agents`), el: <button className="todo-item magenta" onClick={() => setPage("demandes")}><Inbox size={16} />{pending.length} demande{pending.length > 1 ? "s" : ""} d’agents en attente<ArrowRight size={15} className="arrow" /></button> },
    (ecarts.length > 0) && { k: "pb", court: accord(ecarts.length, `${ecarts.length} condition(s) non respectée(s)`), el: <button className={`todo-item ${ecarts.some((v) => v.force === "obligatoire") ? "danger" : "warn"}`} onClick={() => setPage("conditions")}><AlertTriangle size={16} />{ecarts.length} condition{ecarts.length > 1 ? "s" : ""} non respectée{ecarts.length > 1 ? "s" : ""} : {ecarts[0].texte}{ecarts.length > 1 ? " …" : ""}<ArrowRight size={15} className="arrow" /></button> },
    (alertes.length > 0) && { k: "pb", court: accord(alertes.length, `${alertes.length} alerte(s) de temps de travail`), el: <button className="todo-item warn" onClick={() => setPage("heures")}><AlertTriangle size={16} />{alertes.length} alerte{alertes.length > 1 ? "s" : ""} de temps de travail : {alertes[0].a.first}, {alertes[0].texte.charAt(0).toLowerCase() + alertes[0].texte.slice(1)}{alertes.length > 1 ? " …" : ""}<ArrowRight size={15} className="arrow" /></button> },
    (sansChef.length > 0) && { k: "pb", court: accord(sansChef.length, `${sansChef.length} jour(s) sans chef·fe`), el: <button className="todo-item warn" onClick={() => setSel({ day: keyOf(sansChef[0]) })}><AlertTriangle size={16} />{sansChef.length} jour{sansChef.length > 1 ? "s" : ""} en journée sans chef·fe ({sansChef.slice(0, 3).map((d) => `${WD[d.getDay()]} ${d.getDate()}`).join(", ")}{sansChef.length > 3 ? "…" : ""})<ArrowRight size={15} className="arrow" /></button> },
    { k: chefsAlone ? "pb" : "ok", court: accord(chefsAlone, `${chefsAlone} jour(s) avec les 2 chef·fes ensemble`), el: <span className={`todo-item ${chefsAlone ? "warn" : "ok"}`}>{chefsAlone ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}{chefsAlone ? `${accord(chefsAlone, `${chefsAlone} jour(s)`)} avec les 2 chef·fes sur la même demi-journée` : "Les 2 chef·fes ne sont jamais seul·es sur la même demi-journée"}</span> },
    (state === "brouillon" && !ended) && { k: "action", el: <button className="todo-item neutral" onClick={() => askConfirm("publish")}><Send size={16} />Publier {mName.toLowerCase()} pour que l’équipe le voie<ArrowRight size={15} className="arrow" /></button> },
    (state === "publie" && !ended) && { k: "info", el: <button className="todo-item neutral" onClick={() => setPage("historique")}><History size={16} />Publié : chaque modification est notée au journal (qui, quand)<ArrowRight size={15} className="arrow" /></button> },
    (state !== "cloture" && ended) && { k: "action", el: <button className="todo-item neutral" onClick={() => askConfirm("close")}><Archive size={16} />{mName} est terminé : clôturez-le pour le figer et l’envoyer à la paie<ArrowRight size={15} className="arrow" /></button> },
    (state === "cloture") && { k: "info", el: <span className="todo-item ok"><Lock size={16} />Clôturé le {archived.validatedAt} : lecture seule</span> },
  ].filter(Boolean);
  const pbs = todoItems.filter((x) => x.k === "pb"), nbOk = todoItems.filter((x) => x.k === "ok").length;
  const actions = todoItems.filter((x) => x.k === "action");

  return (
    <>
      <PageHead title={`Planning ${deM(mName)}`} sub={`${dates[0].getDate()} → ${dates[dates.length - 1].getDate()} ${mName.toLowerCase()} · ${dates.length} jours d’ouverture · ${team.length} ${team.length > 1 ? "personnes" : "personne"} · ${archived ? `clôturé le ${archived.validatedAt}` : state === "publie" ? `publié le ${published.at}` : "brouillon, invisible pour l’équipe"}`}>
        <div className="seg" role="group" aria-label="Filtrer l’équipe">
          {[["all", "Tous"], ["chef", "Chef·fes"], ["agent", "Handiplagistes"], ["adm", "Administratif"]].map(([k, l]) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        {state === "brouillon" && <button className="btn btn-ghost btn-sm" onClick={generate}><Wand2 size={15} />Régénérer</button>}
        {state === "publie" && <button className="btn btn-ghost btn-sm" onClick={() => askConfirm("unpublish")}><Undo2 size={15} />Repasser en brouillon</button>}
      </PageHead>

      <div className={`todo-resume${pbs.length ? " pb" : " ok"}`}>
        {pbs.length
          ? <span className="tr-txt"><AlertTriangle size={16} />{pbs.map((x) => x.court).join(" · ")}</span>
          : <span className="tr-txt"><CheckCircle2 size={16} />Tout est en ordre</span>}
        {nbOk > 0 && pbs.length > 0 && <span className="tr-ok"><CheckCircle2 size={15} />{accord(nbOk, `${nbOk} vérification(s) OK`)}</span>}
        <button type="button" className="tr-voir" aria-expanded={todoOuvert} aria-controls="todo-detail" onClick={() => setTodoOuvert(!todoOuvert)}>
          {todoOuvert ? "Masquer le détail" : "Voir le détail"}<ChevronDown size={15} className={todoOuvert ? "tourne" : ""} />
        </button>
      </div>
      {todoOuvert && <div className="todo" id="todo-detail" aria-label="À traiter">
        {todoItems.filter((x) => x.k !== "action").map((x, n) => <React.Fragment key={n}>{x.el}</React.Fragment>)}
      </div>}
      {actions.length > 0 && <div className="todo">{actions.map((x, n) => <React.Fragment key={n}>{x.el}</React.Fragment>)}</div>}

      <RecapConditions {...p} ecarts={ecarts} />
      {state === "publie" && <ChangementsSignales notifs={(p.notifs || []).filter((n) => n.mk === mk)} mName={mName} />}

      {/* Légende juste au-dessus de la grille : toujours visible (la grille défile dans son cadre) */}
      <div className={`legend-grille${legendeOuverte ? " ouverte" : ""}`}><button type="button" className="legend-titre" aria-expanded={legendeOuverte} onClick={() => setLegendeOuverte(!legendeOuverte)}>Légende<ChevronDown size={14} className={legendeOuverte ? "tourne" : ""} /></button><Legend minHalf={season.minHalf} journee={journeeMois} /></div>
      <div className={`plan-wrap${sel ? " open" : ""}`}>
        <div className="grid-scroll" role="region" aria-label="Grille du planning" tabIndex={0}>
          <table className="plan" style={{ "--days": dates.length }}>
            <thead>
              <tr>
                <th className="who">Équipe · total du mois</th>
                {dates.map((d, i) => {
                  const dk = keyOf(d), we = d.getDay() === 0 || d.getDay() === 6;
                  return (
                    <th key={i} className={[we && "we", d.getDay() === 1 && i > 0 && "wk", dk === today && "today", sel?.day === dk && "sel"].filter(Boolean).join(" ")}>
                      <button className="day-btn" onClick={() => setSel(sel?.day === dk && !sel.id ? null : { day: dk })} aria-label={`Voir le ${dayLabel(d)}`}>
                        <span className="w">{WD[d.getDay()]}</span><span className="d">{d.getDate()}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
              <tr className="notes-row">
                <th className="who"><Flag size={13} /> Événement du jour</th>
                {dates.map((d, i) => {
                  const dk = keyOf(d), ev = evByDay[dk], note = dayNotes[dk];
                  return (
                    <th key={i} className={d.getDay() === 1 && i > 0 ? "wk" : undefined}>
                      {noteEdit === dk ? (
                        <input autoFocus className="note-input" defaultValue={note || ""} aria-label={`Mention du ${d.getDate()}`}
                          onBlur={(e) => { const v = e.target.value.toUpperCase(); if (v !== (note || "")) setDayNotes({ ...(p.notesLibres || dayNotes), [dk]: v }); setNoteEdit(null); }}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }} />
                      ) : (
                        <button className={`note-chip${note ? " on" : ""}${ev ? " ev" : ""}${ev?.statut === "brouillon" ? " brouillon" : ""}`} title={[note, ev && `${ev.statut === "brouillon" ? "Brouillon : " : ""}${ev.time.replace(":", "h")} · ${ev.title}`].filter(Boolean).join(" — ") || "Ajouter une mention"} onClick={() => setNoteEdit(dk)}>
                          {note ? note.slice(0, 6) : ev ? "•" : "+"}
                        </button>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const t = totalsFor(a, dates, plan);
                return (
                  <tr key={a.id}>
                    <th className="who" scope="row">
                      <div className="who-cell"><RoleDot role={a.role} /><PersonName a={a} /><span className="who-meta" title={`Base ${fmtH(t.base)} + sup ${fmtH(t.ot)}`}>{fmtH(t.total)}</span></div>
                    </th>
                    {dates.map((d, i) => {
                      const dk = keyOf(d), c = plan[a.id][dk] || { type: "R", ot: 0 };
                      const we = d.getDay() === 0 || d.getDay() === 6, on = sel?.id === a.id && sel?.day === dk, al = alerteCase[`${a.id}|${dk}`];
                      return (
                        <td key={i} className={["cell", we && "we", d.getDay() === 1 && i > 0 && "wk", sel?.day === dk && "selcol", al && "alerte-temps"].filter(Boolean).join(" ")} title={al ? al.join(" · ") : undefined}>
                          <button className="cell-btn" aria-pressed={on} aria-label={`${a.first} ${a.last}, ${dayLabel(d)} : ${SHIFTS[c.type]?.label || c.type}${al ? `. Alerte : ${al.join(". ")}` : ""}`} onClick={() => setSel(on ? null : { id: a.id, day: dk })}>
                            <Shift c={c} />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              {[["Matin", "m"], ["Après-midi", "am"]].map(([label, k]) => (
                <tr key={k}>
                  <th className="who" scope="row">{label} <span className="muted" style={{ fontWeight: 500 }}>· min {season.minHalf}{journeeMois ? " (journées : grille)" : ""}</span></th>
                  {counts.map((c, i) => <td key={i} className={c.d.getDay() === 1 && i > 0 ? "wk" : undefined}><Cov n={c[k]} min={minDe(c.d)} /></td>)}
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
        {sel && <Inspector {...p} counts={counts} lows={lows} />}
      </div>
    </>
  );
}

/* Changements signalés à l’équipe pour ce mois (mois publié) : qui a vu, e-mail envoyé ou non */
function ChangementsSignales({ notifs, mName }) {
  if (!notifs.length) return null;
  const nonVus = notifs.filter((n) => !n.vu_at).length;
  const quand = (t) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " à " + new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return (
    <details className="panel cond-recap">
      <summary>
        <b>{notifs.length} changement{notifs.length > 1 ? "s" : ""} signalé{notifs.length > 1 ? "s" : ""} à l’équipe en {mName.toLowerCase()}</b>
        {nonVus > 0 ? <span className="chip warn">{nonVus} pas encore vu{nonVus > 1 ? "s" : ""}</span> : <span className="chip ok"><CheckCircle2 size={11} /> tous vus</span>}
      </summary>
      <div className="cond-list">
        {notifs.map((n) => (
          <article key={n.id} className="cond-item">
            <div className="cond-txt">
              <b>{n.nom} · {n.jour}</b>
              <span className="small">{n.avant} → {n.apres}</span>
              <span className="cond-tags">
                {n.vu_at ? <span className="chip ok"><CheckCircle2 size={11} /> vu le {quand(n.vu_at)}</span> : <span className="chip warn">pas encore vu</span>}
                <span className="chip neutral">{n.email === "envoye" ? `e-mail envoyé le ${quand(n.email_at)}` : n.email === "a_envoyer" ? "e-mail dans les 10 min" : n.email === "echec" ? "e-mail non parti" : "espace seulement (plus de 7 jours)"}</span>
                {n.par && <span className="muted small">par {n.par}</span>}
              </span>
            </div>
          </article>
        ))}
      </div>
    </details>
  );
}

/* Toutes les conditions du mois, telles qu’elles étaient à la génération et telles qu’elles sont maintenant */
function RecapConditions({ conditions = [], generations = {}, mk, mName, ecarts, ouvrirCondition, setPage, state }) {
  const actuelles = conditionsDuMois(conditions, mk);
  const gen = generations[mk];
  const avant = gen?.conditions || [];
  const parId = Object.fromEntries(avant.map((c) => [c.id, c]));
  const etat = (c) => (!gen ? null : !parId[c.id] ? "ajoutée depuis la génération" : !memeContenu(parId[c.id], c) ? "modifiée depuis la génération" : null);
  const supprimees = avant.filter((c) => !actuelles.some((x) => x.id === c.id));
  const changements = actuelles.filter((c) => etat(c)).length + supprimees.length;
  if (!actuelles.length && !supprimees.length) return null;
  const quand = gen ? new Date(gen.at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + " à " + new Date(gen.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <details className="panel cond-recap">
      <summary>
        <b>{actuelles.length} condition{actuelles.length > 1 ? "s" : ""} pour {mName.toLowerCase()}</b>
        <span className="muted small">{gen ? `· planning généré le ${quand}${gen.by ? ` par ${gen.by}` : ""} avec ${accord(avant.length, `${avant.length} condition(s)`)}` : "· planning généré avant le suivi des conditions"}</span>
        {changements > 0 && <span className="chip warn">{accord(changements, `${changements} changement(s)`)} depuis la génération{state === "brouillon" ? " : régénérez pour en tenir compte" : " : à reporter à la main"}</span>}
      </summary>
      <div className="cond-list">
        {actuelles.map((c) => {
          const e = ecarts.filter((v) => v.id === c.id), et = etat(c);
          return (
            <article key={c.id} className={`cond-item${e.length ? " ecart" : ""}`}>
              <div className="cond-txt">
                <b>{resumeCondition(c)}</b>
                <span className="cond-tags">
                  {c.type !== "note" && <span className={`chip ${c.force === "obligatoire" ? "brand" : "neutral"}`}>{c.force === "obligatoire" ? "obligatoire" : "souhaitée"}</span>}
                  {c.type !== "note" && (e.length ? <span className={`chip ${c.force === "obligatoire" ? "danger" : "warn"}`}><AlertTriangle size={11} /> non respectée</span> : <span className="chip ok"><CheckCircle2 size={11} /> respectée</span>)}
                  {et && <span className="chip warn">{et}</span>}
                </span>
                {e.map((v, i) => <span key={i} className="small block cond-ecart">{v.texte}</span>)}
              </div>
              <div className="cond-acts"><button className="btn btn-ghost btn-sm" onClick={() => ouvrirCondition(c.id)}>Modifier</button></div>
            </article>
          );
        })}
        {supprimees.map((c) => (
          <article key={c.id} className="cond-item supprimee">
            <div className="cond-txt"><b>{resumeCondition(c)}</b><span className="cond-tags"><span className="chip neutral">supprimée depuis la génération</span></span></div>
          </article>
        ))}
      </div>
      <div className="panel-body" style={{ paddingTop: 8 }}><button className="btn btn-quiet btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setPage("conditions")}>Gérer les conditions et les demandes de l’équipe</button></div>
    </details>
  );
}

function Inspector({ team, plan, dates, sel, setSel, setCell, swapCells, counts, lows, season, happenings, dayNotes, mk, archived, ouvrirRenfort, renforts = [] }) {
  if (!sel) {
    return (
      <aside className="panel inspector" aria-label="Détail">
        <div className="panel-head"><h2>Détail</h2></div>
        <div className="panel-body">
          <p className="muted">Cliquez une case pour changer l’horaire, ajouter des heures sup ou permuter. Cliquez une date pour voir la journée.</p>
          {lows.length > 0 && (
            <div>
              <span className="field-label">Demi-journées à renforcer</span>
              <div className="swap-list">
                {lows.map((l, i) => (
                  <button key={i} className="swap-row" onClick={() => setSel({ day: keyOf(l.d) })}>
                    <span className="cov low">{l.n}</span>{WD_FULL[l.d.getDay()]} {l.d.getDate()} · {l.half}<span className="go">Voir</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    );
  }
  const d = dates.find((x) => keyOf(x) === sel.day);
  if (!d) return null;
  const cnt = counts.find((c) => keyOf(c.d) === sel.day);
  const minJ = minDuJour(sel.day, season.minHalf);
  const ev = happenings.find((e) => e.date === sel.day);
  const head = (
    <div className="panel-head">
      <h2>{cap(WD_FULL[d.getDay()])} {d.getDate()}</h2>
      <div className="right"><button className="icon-btn" aria-label="Fermer" onClick={() => setSel(null)}><X size={18} /></button></div>
    </div>
  );
  const dayInfo = (
    <>
      {(ev || dayNotes[sel.day]) && <div className="note brand"><CalendarDays size={16} /><span>{dayNotes[sel.day] && <b>{dayNotes[sel.day]} </b>}{ev && <>{ev.time.replace(":", "h")} · {ev.title}{ev.instructions && <span className="block muted">{ev.instructions}</span>}</>}</span></div>}
      <dl className="kv">
        {estJournee(sel.day)
          ? <><dt>Journée (min {minJ})</dt><dd><Cov n={Math.min(cnt.m, cnt.am)} min={minJ} /></dd></>
          : <><dt>Matin (min {minJ})</dt><dd><Cov n={cnt.m} min={minJ} /></dd>
            <dt>Après-midi (min {minJ})</dt><dd><Cov n={cnt.am} min={minJ} /></dd></>}
      </dl>
      {!archived && ouvrirRenfort && (
        <div className="rf-acts">
          {(estJournee(sel.day) ? [["M", "journée", Math.min(cnt.m, cnt.am)]] : [["M", "matin", cnt.m], ["AM", "après-midi", cnt.am]]).map(([demi, l, n]) => {
            const enCours = renforts.some((r) => r.statut === "ouvert" && r.dk === sel.day && r.demi === demi);
            return <button key={demi} className={`btn btn-sm ${n < minJ && !enCours ? "btn-primary" : "btn-ghost"}`} onClick={() => ouvrirRenfort({ mk, dk: sel.day, demi })}>{enCours ? `Renfort ${l} en cours` : `Appel à renfort · ${l}`}</button>;
          })}
        </div>
      )}
    </>
  );

  // Vue journée : qui est où
  if (!sel.id) {
    const groups = [["Matin", (t) => t === "M"], ["Après-midi", (t) => t === "AM"], ["Coupé (journée)", (t) => t === "CP"], ["Journée", (t) => t === "J"], ["Administratif", (t) => t === "AD"], ["Absents", (t) => OFF.includes(t)]];
    return (
      <aside className="panel inspector" aria-label="Détail de la journée">
        {head}
        <div className="panel-body">
          {dayInfo}
          {groups.map(([g, f]) => {
            const ppl = team.filter((a) => f(plan[a.id][sel.day]?.type));
            if (!ppl.length) return null;
            return (
              <div key={g}>
                <span className="field-label">{g} · {ppl.length}</span>
                <div className="swap-list">
                  {ppl.map((a) => <button key={a.id} className="swap-row" onClick={() => setSel({ id: a.id, day: sel.day })}><Shift c={plan[a.id][sel.day]} size="sm" /><RoleDot role={a.role} /><span>{a.first} {a.last.toUpperCase()}</span><span className="go">Modifier</span></button>)}
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    );
  }

  const a = team.find((x) => x.id === sel.id);
  const c = plan[a.id][sel.day];
  const me = swapInfo(plan, a.id, d);
  const mates = team.filter((b) => b.id !== a.id && b.role === a.role && (plan[b.id][sel.day]?.type === "M" || plan[b.id][sel.day]?.type === "AM") && plan[b.id][sel.day]?.type !== c.type)
    .map((b) => ({ b, info: swapInfo(plan, b.id, d) }));
  const removesMin = matinDe(c.type) && cnt.m <= minJ || apremDe(c.type) && cnt.am <= minJ;
  const canComplete = (c.type === "M" || c.type === "AM") && !c.tag;
  const other = c.type === "M" ? "AM" : "M";

  return (
    <aside className="panel inspector" aria-label="Détail de la case">
      {head}
      <div className="panel-body">
        <div className="insp-who">
          <Avatar a={a} size={40} />
          <div><h3>{a.first} {a.last.toUpperCase()}</h3><p>{ROLES[a.role].label}{a.role === "chef" ? ` · repos le ${WD_FULL[a.restDay]}` : a.role === "adm" ? " · repos mer. et jeu." : " · repos tous les 6 jours"}</p></div>
        </div>
        {/* Résumé de la case : poste, horaires, heures sup, veille / lendemain de repos écrits en toutes lettres, totaux */}
        <div className="insp-resume">
          <div className="ir-poste"><Shift c={c} /><b>{SHIFTS[c.type]?.label || c.type}</b>{shiftDu(c.type, sel.day)?.time && <span>{shiftDu(c.type, sel.day).time}</span>}</div>
          {otCase(c, sel.day) > 0 && <p className="ir-ligne"><span className="ir-point hs" aria-hidden="true" />+{fmtH(otCase(c, sel.day))} d’heures sup ce jour</p>}
          {c.tag === "VR" && <p className="ir-ligne"><span className="ir-point v" aria-hidden="true" />Veille de repos : matin imposé (coupure de 48 h).</p>}
          {c.tag === "LR" && <p className="ir-ligne"><span className="ir-point l" aria-hidden="true" />Lendemain de repos : après-midi imposé (coupure de 48 h).</p>}
          {c.comp && <p className="ir-ligne"><Lock size={14} />Coupé de compensation : {c.compHalf === "M" ? "matin" : "après-midi"} ajouté pour tenir le minimum.</p>}
          {(() => {
            const lundi = addDays(d, -((d.getDay() + 6) % 7)), dim = addDays(lundi, 7);
            const sem = totalsFor(a, dates.filter((x) => x >= lundi && x < dim), plan).total, mois = totalsFor(a, dates, plan).total;
            return <p className="ir-totaux">Semaine : <b>{fmtH(sem)}</b> · Mois : <b>{fmtH(mois)}</b></p>;
          })()}
        </div>

        <div>
          <span className="field-label">Horaire</span>
          <div className="shift-pick" role="group" aria-label="Horaire">
            {[...horairesDuJour(sel.day), ...(horairesDuJour(sel.day).includes(c.type) || OFF_ACTIFS.includes(c.type) ? [] : [c.type]), ...OFF_ACTIFS].map((k) => (
              <button key={k} className="shift-opt" aria-pressed={c.type === k} onClick={() => k !== c.type && setCell(a.id, sel.day, { type: k, comp: false, compHalf: null, manual: false, tag: null, ot: OFF.includes(k) ? 0 : c.comp ? Math.max(0, +((c.ot || 0) - OT_ADD).toFixed(4)) : c.ot || 0 })}>
                <Shift t={k} size="sm" /><span>{SHIFTS[k].label}</span>
              </button>
            ))}
          </div>
          {shiftDu(c.type, sel.day)?.time && <p className="muted small" style={{ marginTop: 8 }}>{shiftDu(c.type, sel.day).time} · {fmtH(shiftDu(c.type, sel.day).hours)}{otCase(c, sel.day) ? ` + ${fmtH(otCase(c, sel.day))} sup` : ""}{shiftDu(c.type, sel.day).grille ? " · horaires de la grille du jour" : ""}</p>}
        </div>

        {WORK.includes(c.type) && (
          <div>
            <span className="field-label">Heures supplémentaires</span>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Stepper value={c.ot || 0} step={0.5} max={12} onChange={(v) => setCell(a.id, sel.day, { ot: v })} format={(v) => fmtH(v)} label="Heures sup" />
              {canComplete && <button className="btn btn-ghost btn-sm" onClick={() => setCell(a.id, sel.day, { type: "CP", comp: true, manual: true, compHalf: other, tag: null, ot: (c.ot || 0) + OT_ADD })}><Plus size={14} />Compléter {other === "AM" ? "l’après-midi" : "le matin"} · +{fmtH(OT_ADD)}</button>}
              {c.manual && c.comp && <button className="btn btn-quiet btn-sm" onClick={() => setCell(a.id, sel.day, { type: c.compHalf === "AM" ? "M" : "AM", comp: false, manual: false, compHalf: null, ot: 0 })}><X size={14} />Retirer le complément</button>}
            </div>
          </div>
        )}

        {dayInfo}
        {removesMin && WORK.includes(c.type) && <div className="note warn"><AlertTriangle size={16} /><span>Retirer {a.first} ce jour-là ferait passer une demi-journée sous le minimum.</span></div>}

        {a.role !== "adm" && (
          <div>
            <span className="field-label"><ArrowLeftRight size={14} style={{ verticalAlign: -2 }} /> Permuter matin ↔ après-midi</span>
            {!me.ok ? <p className="muted small"><Lock size={12} /> Impossible pour {a.first} ce jour-là : {me.reason}.</p> : (
              <div className="swap-list">
                {mates.length === 0 && <p className="muted small">Aucun·e {ROLES[a.role].label.toLowerCase()} sur l’autre demi-journée.</p>}
                {mates.map(({ b, info }) => info.ok ? (
                  <button key={b.id} className="swap-row" onClick={() => swapCells(a.id, b.id, sel.day)}>
                    <Shift c={plan[b.id][sel.day]} size="sm" /><span>{b.first} {b.last.toUpperCase()}</span><span className="go">Échanger</span>
                  </button>
                ) : (
                  <div key={b.id} className="swap-row locked"><Shift c={plan[b.id][sel.day]} size="sm" /><span>{b.first} {b.last.toUpperCase()}</span><span className="why"><Lock size={11} /> {info.reason}</span></div>
                ))}
              </div>
            )}
            <p className="muted small" style={{ marginTop: 6 }}>Même fonction uniquement, jamais la veille, le jour ou le lendemain d’un repos.</p>
          </div>
        )}
        <button className="btn btn-quiet btn-sm" onClick={() => setSel({ day: sel.day })}>Voir toute la journée</button>
      </div>
    </aside>
  );
}
