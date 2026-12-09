import React, { useState } from "react";
import { ChevronRight, ChevronLeft, Send, Flag, Archive, ArrowLeftRight, CalendarDays, CalendarRange, Inbox, BellRing, Check, UserX, LifeBuoy, Phone, X } from "lucide-react";
import { SHIFTS, shiftDu, heuresCase, otCase, estJournee, OFF, WD, MONTHS_ABBR, keyOf, parseDate, fmtH, shortDay, dayLabel, monthName, totalsFor, pkey, deM, findPerson, since } from "../data.js";
import { Panel, Shift, RoleDot, Field } from "../ui.jsx";
import { supabase } from "../supabase.js";
import AgentSouhaits from "./AgentSouhaits.jsx";

const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return keyOf(x); };

/**
 * Espace agent. Sur ordinateur, tout est visible sur une page ; sur téléphone, une barre de sections
 * (Planning, Événements, Demandes, Passés) n'affiche qu'une partie à la fois et le mois se choisit
 * dans la section Planning.
 */
export default function Agent({ me, prenom = "", myUid, myPkey, team, plan, dates, mName, happenings, requests, submit, archives, monthTeams, today: TODAY, months, mk, setMonth, monthStatus, souhaits = [], submitSouhait, retirerSouhait, deadlines = {}, notifs = [], marquerVus, signalements = [], signalerAbsence, retirerSignalement, renforts = [], repondreRenfort }) {
  const [tab, setTab] = useState("planning");
  const [open, setOpen] = useState(null);
  const [swap, setSwap] = useState({ date: "", to: "", reason: "" });
  const [leave, setLeave] = useState({ date: "", reason: "" });

  const myKey = me ? pkey(me) : myPkey || null;
  const myPlan = me && plan ? plan[me.id] : null;
  const myDays = myPlan ? dates.filter((d) => myPlan[keyOf(d)] && myPlan[keyOf(d)].type !== "R") : [];
  const weeks = []; const wm = new Map();
  myDays.forEach((d) => { const k = monday(d); if (!wm.has(k)) { wm.set(k, []); weeks.push(k); } wm.get(k).push(d); });
  const t = myPlan ? totalsFor(me, dates, plan) : { total: 0, ot: 0 };
  const upcoming = happenings.filter((e) => e.date >= TODAY && e.title).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const other = (h) => (h === "M" ? "AM" : "M");
  // Échanges et congés : seulement pour aujourd'hui et les jours à venir
  const swapDays = myPlan ? dates.filter((d) => { const c = myPlan[keyOf(d)]; return keyOf(d) >= TODAY && c && (c.type === "M" || c.type === "AM") && !c.tag; }) : [];
  const leaveDays = myDays.filter((d) => keyOf(d) >= TODAY);
  const partners = swap.date && myPlan ? team.filter((a) => { if (a.id === me.id || a.role !== me.role) return false; const c = plan[a.id]?.[swap.date], mine = myPlan[swap.date]; return c && c.type === other(mine.type) && !c.tag; }) : [];
  const mine = requests.filter((r) => (r.fromUid ? r.fromUid === myUid : !!myKey && r.from === myKey)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  // Les archives sont classées par fiche du mois : on y retrouve la personne par son identité
  const idInMonth = (m) => findPerson(monthTeams[m], myUid, myKey)?.id;
  const past = archives.map((a) => ({ ...a, myId: idInMonth(a.mk) })).filter((a) => a.myId && a.snapshot[a.myId] && a.mk < mk).sort((a, b) => b.mk.localeCompare(a.mk));
  const nameOf = (m, key, u) => findPerson(monthTeams[m], u, key)?.first || "un·e collègue";
  const pendingMine = mine.filter((r) => r.status === "pending").length;
  const idx = months.indexOf(mk);
  // Changements de mon planning pas encore vus (repère « Nouveau » sur les jours concernés)
  const mesNotifs = notifs.filter((n) => !myUid || n.uid === myUid);
  const nonVus = mesNotifs.filter((n) => !n.vu_at);
  const joursModifies = new Set(nonVus.map((n) => n.dk));
  // Appels à renfort qui me concernent (les règles de la base ne m'envoient que les miens)
  const mesRenforts = renforts.map((r) => ({ ...r, moi: r.reponses.find((x) => x.uid === myUid) })).filter((r) => r.moi);
  const renfortsOuverts = mesRenforts.filter((r) => r.statut === "ouvert" && ["prevenu", "dispo", "pas_dispo"].includes(r.moi.statut));

  const TABS = [
    ["planning", "Planning", CalendarRange, (nonVus.length + renfortsOuverts.filter((r) => r.moi.statut === "prevenu").length) || null],
    ["events", "Événements", Flag, upcoming.length || null],
    ["requests", "Demandes", Inbox, pendingMine || null],
    ["past", "Passés", Archive, null],
  ];
  const go = (k) => { setTab(k); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return (
    <div className="agent-space" data-tab={tab}>
      <nav className="agent-tabs" aria-label="Sections">
        {TABS.map(([k, label, Icon, n]) => (
          <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}>
            <Icon size={18} /><span>{label}</span>{n ? <i className="badge-n">{n}</i> : null}
          </button>
        ))}
      </nav>

      <div className="agent-hello sec sec-planning">
        {/* Prénom même hors de l’équipe du mois affiché (fiche d’un autre mois, ou nom du compte) */}
        <h1>Bonjour{(me?.first || prenom) ? ` ${me?.first || prenom}` : ""}</h1>
        <p className="sub">{me && myPlan ? <>{mName} {mk.slice(0, 4)} · {myDays.length} jours travaillés · {fmtH(t.total)}{t.ot ? ` dont ${fmtH(t.ot)} d’heures sup` : ""}</> : `${mName} ${mk.slice(0, 4)}`}</p>
      </div>

      <div className={`sec sec-events${upcoming.length ? "" : " mobile-only"}`}>
        <Panel title={<><Flag size={15} style={{ verticalAlign: -2 }} /> Événements à venir</>} flush>
          {upcoming.length === 0 && <p className="panel-body muted">Aucun événement à venir pour l’instant.</p>}
          {upcoming.map((e) => { const d = parseDate(e.date); return (
            <div key={e.id} className={`event ro${e.date === TODAY ? " today" : ""}`}>
              <div className="agenda-date"><span>{WD[d.getDay()]}</span><strong>{d.getDate()}</strong><span>{MONTHS_ABBR[d.getMonth()]}</span></div>
              <div><b>{e.title}</b> <span className="muted small num">{e.time.replace(":", "h")}</span>{e.date === TODAY && <span className="chip brand" style={{ marginLeft: 8 }}>aujourd’hui</span>}{e.instructions && <p className="muted small">{e.instructions}</p>}</div>
            </div>
          ); })}
        </Panel>
      </div>

      <div className="agent-grid">
        <div className="sec sec-planning">
          {/* Choix du mois (téléphone ; sur ordinateur il est dans la barre du haut) */}
          <div className="month-switch" role="group" aria-label="Mois">
            <button className="icon-btn" aria-label="Mois précédent" disabled={idx <= 0} onClick={() => setMonth(months[idx - 1])}><ChevronLeft size={20} /></button>
            <select className="select" value={mk} onChange={(e) => setMonth(e.target.value)} aria-label="Choisir le mois">
              {months.map((m) => <option key={m} value={m}>{monthName(m)} {m.slice(0, 4)} · {monthStatus(m)}</option>)}
            </select>
            <button className="icon-btn" aria-label="Mois suivant" disabled={idx >= months.length - 1} onClick={() => setMonth(months[idx + 1])}><ChevronRight size={20} /></button>
          </div>
          <RenfortsDemandes renforts={mesRenforts} repondre={repondreRenfort} />
          <MesChangements nonVus={nonVus} marquerVus={marquerVus} />
          {signalerAbsence && <SignalerAbsence nom={me ? `${me.first} ${me.last.toUpperCase()}` : ""} today={TODAY} mes={signalements.filter((s) => s.de_uid === myUid)} signaler={signalerAbsence} retirer={retirerSignalement} />}
          {monthStatus(mk) === "en préparation" ? (
            <Panel title={`Planning ${deM(mName)} en préparation`}><p className="muted">Les responsables préparent ce planning. Il apparaîtra ici dès sa publication.</p></Panel>
          ) : !me ? (
            <Panel title={`Pas dans l’équipe ${deM(mName)}`}><p className="muted">Vous ne faites pas partie de l’équipe de ce mois. Choisissez un autre mois.</p></Panel>
          ) : !myPlan ? (
            <Panel title={`Planning ${deM(mName)}`}><p className="muted">Le planning {deM(mName)} n’est pas encore publié.</p></Panel>
          ) : (
            <Panel title={`Mon planning · ${mName.toLowerCase()}`} flush>
              <div className="agent-sum">
                <div><b className="num">{myDays.length}</b><span>jours</span></div>
                <div><b className="num">{fmtH(t.total)}</b><span>heures</span></div>
                <div><b className="num hs-sum">{t.ot ? `+${fmtH(t.ot)}` : "0h"}</b><span>heures sup</span></div>
              </div>
              {weeks.map((wk, i) => {
                const days = wm.get(wk), wh = days.reduce((s, d) => { const c = myPlan[keyOf(d)]; return s + heuresCase(c, keyOf(d)); }, 0);
                return (
                  <div key={wk} className="week">
                    <div className="week-head"><span>Semaine {i + 1}</span><span className="num">{fmtH(wh)}</span></div>
                    {days.map((d) => {
                      const k = keyOf(d), c = myPlan[k], s = shiftDu(c.type, k) || SHIFTS[c.type], isOpen = open === k;
                      const col = team.filter((a) => a.id !== me.id && plan[a.id]?.[k] && !OFF.includes(plan[a.id][k].type)).map((a) => {
                        const sh = shiftDu(plan[a.id][k].type, k); return { a, c: plan[a.id][k], with: sh.present.filter((h) => s.present.includes(h)).length >= 2 };
                      });
                      return (
                        <div key={k} className={`aday${isOpen ? " open" : ""}${k === TODAY ? " today" : ""}${joursModifies.has(k) ? " modifie" : ""}`}>
                          <button className="aday-btn" onClick={() => setOpen(isOpen ? null : k)} aria-expanded={isOpen}>
                            <span className="aday-date"><span>{WD[d.getDay()]}</span><b>{d.getDate()}</b></span>
                            <Shift c={c} />
                            <span className="aday-main"><b>{s.label}</b>{joursModifies.has(k) && <span className="chip magenta nouveau">modifié</span>}{c.tag && <span className="aday-tag">{c.tag === "VR" ? "veille de repos" : "lendemain de repos"}</span>}<span className="block muted num small">{s.time}</span></span>
                            <span className="aday-h num">{s.hours ? fmtH(s.hours) : ""}{otCase(c, k) > 0 && <span className="block hs-txt">+{fmtH(otCase(c, k))} sup</span>}</span>
                            <ChevronRight size={16} className="chev" />
                          </button>
                          {isOpen && (
                            <div className="aday-more">
                              {[["Avec moi", col.filter((x) => x.with)], ["Autre demi-journée", col.filter((x) => !x.with)]].map(([g, l]) => l.length > 0 && (
                                <div key={g}><span className="field-label">{g}</span>{l.map(({ a, c: cc }) => <div key={a.id} className="mate"><Shift c={cc} size="sm" /><RoleDot role={a.role} />{a.first} {a.last.toUpperCase()}<span className="muted small num">{SHIFTS[cc.type].time}</span></div>)}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </Panel>
          )}
          <MonAgenda />
        </div>

        <div className="stack sec sec-requests">
          <AgentSouhaits {...{ me, myUid, months, deadlines, souhaits, submitSouhait, retirerSouhait }} />
          {myPlan ? <>
            <Panel title={<><ArrowLeftRight size={15} style={{ verticalAlign: -2 }} /> Échanger une demi-journée</>}>
              <p className="hint" style={{ marginTop: 0 }}>Avec un·e collègue de même fonction présent·e sur l’autre demi-journée. Impossible la veille ou le lendemain d’un repos.</p>
              <Field label="Jour"><select className="select" value={swap.date} onChange={(e) => setSwap({ ...swap, date: e.target.value, to: "" })}><option value="">Choisir un jour…</option>{swapDays.map((d) => <option key={keyOf(d)} value={keyOf(d)}>{shortDay(d)} · {SHIFTS[myPlan[keyOf(d)].type].label}</option>)}</select></Field>
              {swap.date && <Field label="Avec" hint={partners.length ? undefined : "Personne de disponible ce jour-là."}><select className="select" value={swap.to} onChange={(e) => setSwap({ ...swap, to: e.target.value })}><option value="">Choisir un·e collègue…</option>{partners.map((a) => <option key={a.id} value={a.id}>{a.first} {a.last.toUpperCase()} · {SHIFTS[plan[a.id][swap.date].type].label}</option>)}</select></Field>}
              <Field label="Raison (facultatif)"><textarea className="input" rows={2} value={swap.reason} placeholder="ex. formation, rendez-vous…" onChange={(e) => setSwap({ ...swap, reason: e.target.value })} /></Field>
              <button className="btn btn-primary" disabled={!swap.date || !swap.to} onClick={() => { const t = team.find((a) => a.id === swap.to); submit({ type: "swap", from: myKey, target: pkey(t), targetUid: t.uid || null, date: swap.date, reason: swap.reason }); setSwap({ date: "", to: "", reason: "" }); }}><Send size={15} />Envoyer la demande</button>
            </Panel>
            <Panel title={<><CalendarDays size={15} style={{ verticalAlign: -2 }} /> Demander un congé</>}>
              <Field label="Jour"><select className="select" value={leave.date} onChange={(e) => setLeave({ ...leave, date: e.target.value })}><option value="">Choisir un jour…</option>{leaveDays.map((d) => <option key={keyOf(d)} value={keyOf(d)}>{shortDay(d)}</option>)}</select></Field>
              <Field label="Raison"><input className="input" value={leave.reason} placeholder="ex. rendez-vous médical" onChange={(e) => setLeave({ ...leave, reason: e.target.value })} /></Field>
              <button className="btn btn-primary" disabled={!leave.date || !leave.reason.trim()} onClick={() => { submit({ type: "leave", from: myKey, target: null, date: leave.date, reason: leave.reason }); setLeave({ date: "", reason: "" }); }}><Send size={15} />Envoyer la demande</button>
            </Panel>
          </> : <Panel title="Faire une demande"><p className="muted">Les échanges et congés se demandent sur un mois publié. Choisissez un mois dans la section Planning.</p></Panel>}
          <Panel title={`Mes demandes · ${mine.length}`} flush>
            {mine.length === 0 && <p className="panel-body muted">Aucune demande envoyée.</p>}
            {mine.map((r) => (
              <div key={r.id} className="myreq">
                <div><b>{r.type === "swap" ? "Échange" : "Congé"}</b> · {dayLabel(parseDate(r.date))}{r.type === "swap" && <> avec {nameOf(r.monthKey, r.target, r.targetUid)}</>}{r.reason && <span className="block muted small">« {r.reason} »</span>}{r.reply && <span className="block small reply-txt">Réponse : {r.reply}</span>}</div>
                <span className={`chip ${r.status === "approved" ? "ok" : r.status === "rejected" ? "danger" : "warn"}`}>{r.status === "approved" ? "acceptée" : r.status === "rejected" ? "refusée" : "en attente"}</span>
              </div>
            ))}
          </Panel>
        </div>
      </div>

      <div className={`sec sec-past${past.length || mesNotifs.some((n) => n.vu_at) ? "" : " mobile-only"}`}>
        <HistoriqueChangements notifs={mesNotifs} />
        <Panel title={<><Archive size={15} style={{ verticalAlign: -2 }} /> Plannings passés</>} flush>
          {past.length === 0 && <p className="panel-body muted">Aucun planning validé avant {mName.toLowerCase()}.</p>}
          {past.map((arc) => {
            const days = Object.keys(arc.snapshot[arc.myId]).sort().filter((k) => arc.snapshot[arc.myId][k].type !== "R");
            return (
              <details key={arc.mk} className="past">
                <summary><b>{monthName(arc.mk)} {arc.mk.slice(0, 4)}</b><span className="muted small">validé le {arc.validatedAt} · {days.length} jours</span><ChevronRight size={15} className="chev" /></summary>
                <div className="past-days">{days.map((k) => <span key={k} className="past-day"><span className="num small">{shortDay(parseDate(k))}</span><Shift c={arc.snapshot[arc.myId][k]} size="sm" /></span>)}</div>
              </details>
            );
          })}
        </Panel>
      </div>
    </div>
  );
}

/* Changements de mon planning : affichés seulement tant qu'il y en a de nouveaux (« J'ai vu » les marque comme lus) ;
   les changements déjà vus sont dans l'onglet Passés (HistoriqueChangements) */
const ligneChangement = (n) => (
  <div key={n.id} className={`chg${n.vu_at ? "" : " nouveau"}`}>
    <div>
      {!n.vu_at && <span className="chip magenta">Nouveau</span>}
      <b>{n.jour}</b> : {n.avant} <span aria-hidden="true">→</span><span className="sr-only">devient</span> <b>{n.apres}</b>
      <span className="block muted small">{n.par ? `par ${n.par} · ` : ""}{since(Date.parse(n.updated_at || n.created_at))}{n.email === "envoye" ? " · e-mail envoyé" : ""}</span>
    </div>
  </div>
);
function MesChangements({ nonVus, marquerVus }) {
  if (!nonVus.length) return null;
  return (
    <Panel title={<><BellRing size={15} style={{ verticalAlign: -2 }} /> Changements de mon planning · {nonVus.length} nouveau{nonVus.length > 1 ? "x" : ""}</>}
      right={<button className="btn btn-primary btn-sm" onClick={() => marquerVus?.(nonVus.map((n) => n.id))}><Check size={15} />J’ai vu</button>} flush>
      <div className="chg-liste">{nonVus.map(ligneChangement)}</div>
    </Panel>
  );
}
function HistoriqueChangements({ notifs }) {
  const vus = notifs.filter((n) => n.vu_at).slice(0, 10);
  if (!vus.length) return null;
  return (
    <Panel title={<><BellRing size={15} style={{ verticalAlign: -2 }} /> Changements déjà vus</>} flush>
      <div className="chg-liste">{vus.map(ligneChangement)}</div>
    </Panel>
  );
}

/* Appels à renfort reçus : répondre « Disponible » ou « Pas disponible » tant que l'appel est ouvert */
// Demi-journée d'un appel à renfort, avec les horaires de ce jour-là (grille horaire)
const DEMI_TXT = { M: "matin", AM: "après-midi" };
const demiTxt = (demi, dk) => (estJournee(dk) ? `journée (${shiftDu("J", dk).time})` : `${DEMI_TXT[demi]} (${shiftDu(demi, dk).time})`);
function RenfortsDemandes({ renforts, repondre }) {
  const ouverts = renforts.filter((r) => r.statut === "ouvert" && ["prevenu", "dispo", "pas_dispo"].includes(r.moi.statut));
  const recents = renforts.filter((r) => !ouverts.includes(r)).slice(0, 3);
  if (!ouverts.length && !recents.length) return null;
  return (
    <Panel title={<><LifeBuoy size={15} style={{ verticalAlign: -2 }} /> Renfort demandé{ouverts.length > 1 ? "s" : ""}</>} flush>
      {ouverts.map((r) => (
        <div key={r.id} className="chg nouveau rf-agent">
          <div><b>{dayLabel(parseDate(r.dk))}</b>, {demiTxt(r.demi, r.dk)}<span className="block muted small">Il manque une personne. Êtes-vous disponible ?</span></div>
          <div className="rf-acts">
            <button className={`btn btn-sm ${r.moi.statut === "dispo" ? "btn-primary" : "btn-ghost"}`} aria-pressed={r.moi.statut === "dispo"} onClick={() => repondre(r.moi.id, true)}><Check size={15} />Disponible</button>
            <button className={`btn btn-sm ${r.moi.statut === "pas_dispo" ? "btn-primary" : "btn-ghost"}`} aria-pressed={r.moi.statut === "pas_dispo"} onClick={() => repondre(r.moi.id, false)}><X size={15} />Pas disponible</button>
            {r.moi.statut !== "prevenu" && <span className="muted small">Réponse envoyée, modifiable tant que l’appel est ouvert.</span>}
          </div>
        </div>
      ))}
      {recents.map((r) => (
        <div key={r.id} className="chg">
          <b>{dayLabel(parseDate(r.dk))}</b>, {demiTxt(r.demi, r.dk)} :{" "}
          {r.moi.statut === "retenu" ? <span className="chip ok">vous êtes retenu·e</span> : r.statut === "annule" ? <span className="chip neutral">plus nécessaire</span> : <span className="chip neutral">pourvu, merci</span>}
        </div>
      ))}
    </Panel>
  );
}

/* « Je ne pourrai pas venir » : prévient les responsables tout de suite ; un responsable confirme */
function SignalerAbsence({ nom, today, mes, signaler, retirer }) {
  const [ouvert, setOuvert] = useState(false);
  const [f, setF] = useState({ du: today, au: "", type: "MAL", mot: "" });
  const [envoi, setEnvoi] = useState(false);
  const STATUT = { nouveau: ["warn", "en attente"], confirme: ["ok", "confirmé"], refuse: ["neutral", "classé"] };
  const valide = f.du && f.du >= today && (!f.au || f.au >= f.du);
  // Fermé : une ligne compacte. Visibles seulement les signalements à confirmer et ceux classés encore à venir
  // (une absence confirmée apparaît déjà dans le planning).
  const enCours = mes.filter((s) => s.statut === "nouveau" || (s.statut === "refuse" && (s.au || s.du) >= today)).slice(0, 4);
  const jours = (s) => s.du === s.au || !s.au ? shortDay(parseDate(s.du)) : `${shortDay(parseDate(s.du))} → ${shortDay(parseDate(s.au))}`;
  if (!ouvert) return (
    <div className="abs-rapide">
      <button className="btn btn-ghost btn-sm" onClick={() => setOuvert(true)}><UserX size={15} />Je ne pourrai pas venir</button>
      {enCours.map((s) => {
        const [ton, txt] = STATUT[s.statut] || ["neutral", s.statut];
        return (
          <span key={s.id} className={`chip ${ton} abs-chip`} title={[s.mot && `« ${s.mot} »`, s.reponse && `Réponse : ${s.reponse}`].filter(Boolean).join(" · ") || undefined}>
            {jours(s)} · {txt}
            {s.statut === "nouveau" && <button aria-label="Retirer ce signalement" onClick={() => retirer(s.id)}><X size={13} /></button>}
          </span>
        );
      })}
    </div>
  );
  return (
    <Panel title={<><UserX size={15} style={{ verticalAlign: -2 }} /> Absence imprévue</>}>
      <div className="stack" style={{ gap: 10 }}>
        <p className="muted small" style={{ margin: 0 }}>Malade ou empêché·e ? Prévenez les responsables ici ; ils confirment et organisent le remplacement.</p>
        <div className="note warn"><Phone size={16} /><span>Si c’est pour <b>aujourd’hui ou demain</b>, appelez aussi votre responsable : un e-mail peut ne pas être lu à temps.</span></div>
        <div className="form-row">
          <Field label="Jour"><input className="input" type="date" min={today} value={f.du} onChange={(e) => setF({ ...f, du: e.target.value })} /></Field>
          <Field label="Jusqu’au (facultatif)"><input className="input" type="date" min={f.du || today} value={f.au} onChange={(e) => setF({ ...f, au: e.target.value })} /></Field>
        </div>
        <Field label="Motif">
          <select className="select" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <option value="MAL">Maladie</option><option value="IN">Autre empêchement</option>
          </select>
        </Field>
        <Field label="Message (facultatif)"><textarea className="input" rows={2} maxLength={500} value={f.mot} placeholder="ex. arrêt de travail jusqu’à vendredi" onChange={(e) => setF({ ...f, mot: e.target.value })} /></Field>
        <div className="rf-acts">
          <button className="btn btn-primary" disabled={!valide || envoi} onClick={async () => { setEnvoi(true); const ok = await signaler({ ...f, nom, au: f.au || f.du }); setEnvoi(false); if (ok) { setOuvert(false); setF({ du: today, au: "", type: "MAL", mot: "" }); } }}><Send size={15} />Prévenir les responsables</button>
          <button className="btn btn-quiet" onClick={() => setOuvert(false)}>Annuler</button>
        </div>
      </div>
    </Panel>
  );
}

/* Mon planning dans l'agenda du téléphone : abonnement par lien personnel secret, renouvelable */
function MonAgenda() {
  const [lien, setLien] = useState(null);
  const [etat, setEtat] = useState(null); // null | "charge" | "copie" | "renouveler" | message d'erreur
  const base = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/calendrier?j=`;
  const obtenir = async (renouveler) => {
    setEtat("charge");
    const { data, error } = await supabase.rpc("mon_calendrier", { p_renouveler: !!renouveler });
    if (error || !data) { setEtat("Le lien n’a pas pu être créé. Vérifiez la connexion internet."); return; }
    setLien(base + data); setEtat(null);
  };
  const webcal = lien ? lien.replace(/^https:/, "webcal:") : "";
  const copier = async () => { try { await navigator.clipboard.writeText(lien); setEtat("copie"); } catch { setEtat("Copie impossible : sélectionnez le lien et copiez-le."); } };
  return (
    <Panel title={<><CalendarDays size={15} style={{ verticalAlign: -2 }} /> Mon planning dans mon agenda</>}>
      <p className="hint" style={{ marginTop: 0 }}>Vos journées apparaissent dans l’agenda de votre téléphone et se mettent à jour toutes seules (mois publiés seulement, sans les noms des collègues).</p>
      {!lien ? (
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} disabled={etat === "charge"} onClick={() => obtenir(false)}><CalendarDays size={15} />Ajouter à mon agenda</button>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <div className="rf-acts">
            <a className="btn btn-primary btn-sm" href={webcal}>iPhone : s’abonner</a>
            <a className="btn btn-ghost btn-sm" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener noreferrer">Google Agenda (Android)</a>
            <button className="btn btn-ghost btn-sm" onClick={copier}>{etat === "copie" ? <><Check size={14} />Lien copié</> : "Copier le lien"}</button>
          </div>
          <input className="input small" readOnly value={lien} onFocus={(e) => e.target.select()} aria-label="Lien de mon calendrier" />
          <p className="muted small" style={{ margin: 0 }}>Ce lien est personnel : ne le partagez pas. S’il a circulé (ou téléphone perdu), créez-en un nouveau : l’ancien cesse aussitôt de fonctionner.</p>
          {etat === "renouveler"
            ? <div className="rf-acts"><span className="small">Créer un nouveau lien ? Il faudra se réabonner.</span><button className="btn btn-ghost btn-sm" onClick={() => obtenir(true)}>Oui, nouveau lien</button><button className="btn btn-quiet btn-sm" onClick={() => setEtat(null)}>Non</button></div>
            : <button className="btn btn-quiet btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setEtat("renouveler")}>Renouveler le lien</button>}
        </div>
      )}
      {etat && !["charge", "copie", "renouveler"].includes(etat) && <p className="small" style={{ color: "var(--danger)", margin: 0 }}>{etat}</p>}
    </Panel>
  );
}
