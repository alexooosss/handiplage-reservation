import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BellRing, Check, CheckCircle2, LifeBuoy, Send, UserX, X, Star, KeyRound } from "lucide-react";
import { SHIFTS, keyOf, parseDate, dayLabel, monthDates, cap, fmtH, candidatsRenfort, conditionsDuMois, since, OFF_ACTIFS, accord } from "../data.js";
import { PageHead, Panel, Shift } from "../ui.jsx";

const DEMI = { M: "matin", AM: "après-midi" };
const STATUT_REP = { prevenu: ["neutral", "prévenu·e, pas encore répondu"], dispo: ["ok", "disponible"], pas_dispo: ["danger", "pas disponible"], retenu: ["brand", "retenu·e"], pas_retenu: ["neutral", "pas retenu·e"] };

/* Absences imprévues et appels à renfort (responsables) */
export default function Renforts(p) {
  const { signalements = [], renforts = [], monthTeams, plans, archives, season, today, cells, regles, conditions = [], confirmerSignalement, refuserSignalement, lancerRenfort, ajouterRemplacants, choisirRenfort, annulerRenfort } = p;
  const [cible, setCible] = useState(p.renfortAOuvrir || null); // { mk, dk, demi, renfort? } : composition d'un appel
  useEffect(() => { if (p.renfortAOuvrir) { setCible(p.renfortAOuvrir); p.setRenfortAOuvrir?.(null); } }, [p.renfortAOuvrir]); // eslint-disable-line react-hooks/exhaustive-deps
  // Grille complète d'un mois (une personne sans case est au repos)
  const grille = (m) => {
    const team = monthTeams[m] || [], ds = monthDates(m, season.open, season.close), raw = plans[m];
    if (!raw) return null;
    return { team, dates: ds, plan: Object.fromEntries(team.map((a) => [a.id, Object.fromEntries(ds.map((d) => { const k = keyOf(d); return [k, raw[a.id]?.[k] || { type: "R", ot: 0 }]; }))])) };
  };
  const compte = (g, dk) => {
    let m = 0, am = 0;
    g.team.forEach((a) => { const t = g.plan[a.id][dk]?.type; if (t === "M" || t === "CP" || t === "J") m++; if (t === "AM" || t === "CP" || t === "J") am++; });
    return { M: m, AM: am };
  };
  // Demi-journées sous le minimum, d'aujourd'hui à J+7 (mois non clôturés), sans appel ouvert
  const ouverts = renforts.filter((r) => r.statut === "ouvert");
  const bas = useMemo(() => {
    const out = [];
    for (let i = 0; i <= 7; i++) {
      const d = parseDate(today); d.setDate(d.getDate() + i);
      const dk = keyOf(d), m = dk.slice(0, 7);
      if (archives.some((a) => a.mk === m)) continue;
      const g = grille(m);
      if (!g || !g.dates.some((x) => keyOf(x) === dk)) continue;
      const n = compte(g, dk);
      ["M", "AM"].forEach((demi) => { if (n[demi] < season.minHalf && !ouverts.some((r) => r.dk === dk && r.demi === demi)) out.push({ mk: m, dk, demi, n: n[demi] }); });
    }
    return out;
  }, [plans, monthTeams, today, renforts, season.minHalf]); // eslint-disable-line react-hooks/exhaustive-deps

  const nouveaux = signalements.filter((s) => s.statut === "nouveau");
  const termines = renforts.filter((r) => r.statut !== "ouvert").slice(0, 10);

  return (
    <>
      <PageHead title="Absences et renforts" sub="Absences imprévues signalées par l’équipe, demi-journées sous le minimum et appels à renfort." />

      {cible && <Composer {...p} cible={cible} grille={grille(cible.mk)} fermer={() => setCible(null)}
        lancer={async (candidats, motif) => { if (cible.renfort) await ajouterRemplacants(cible.renfort.id, candidats, cible.renfort.reponses.length); else await lancerRenfort({ mk: cible.mk, dk: cible.dk, demi: cible.demi, motif, candidats }); setCible(null); }} />}

      <div className="renforts">
        <Panel title={<><UserX size={16} style={{ verticalAlign: -3 }} /> Absences signalées{nouveaux.length ? ` · ${nouveaux.length} à traiter` : ""}</>} flush>
          {nouveaux.length === 0 && <p className="panel-body muted">Aucune absence signalée à traiter.</p>}
          {nouveaux.map((s) => <Signalement key={s.id} s={s} confirmer={(t) => {
            const jours = confirmerSignalement(s, t);
            // Proposer tout de suite un renfort sur la première demi-journée qui passe sous le minimum
            setTimeout(() => {
              for (const dk of jours) {
                const g = grille(dk.slice(0, 7)); if (!g) continue;
                const n = compte(g, dk);
                const demi = ["M", "AM"].find((h) => n[h] < season.minHalf);
                if (demi) { setCible({ mk: dk.slice(0, 7), dk, demi }); break; }
              }
            }, 0);
          }} refuser={(r) => refuserSignalement(s, r)} />)}
        </Panel>

        <Panel title={<><AlertTriangle size={16} style={{ verticalAlign: -3 }} /> Demi-journées sous le minimum (7 prochains jours)</>} flush>
          {bas.length === 0 && <p className="panel-body muted">Toutes les demi-journées des 7 prochains jours ont au moins {season.minHalf} personnes (ou un appel est en cours).</p>}
          {bas.map((b) => (
            <div key={b.dk + b.demi} className="rf-ligne">
              <span className="cov low">{b.n}</span>
              <span><b>{cap(dayLabel(parseDate(b.dk)))}</b>, {DEMI[b.demi]}</span>
              <button className="btn btn-primary btn-sm" onClick={() => setCible({ mk: b.mk, dk: b.dk, demi: b.demi })}><LifeBuoy size={15} />Appel à renfort</button>
            </div>
          ))}
          <div className="panel-body" style={{ paddingTop: 8 }}>
            <p className="muted small" style={{ margin: 0 }}>Un appel se lance aussi pour une demi-journée qui n’est pas sous le minimum : Planning › cliquez la date › « Appel à renfort ».</p>
          </div>
        </Panel>
      </div>

      <Panel title={<><BellRing size={16} style={{ verticalAlign: -3 }} /> Appels en cours · {ouverts.length}</>} flush>
        {ouverts.length === 0 && <p className="panel-body muted">Aucun appel à renfort en cours.</p>}
        {ouverts.map((r) => <Appel key={r.id} r={r} choisir={choisirRenfort} annuler={annulerRenfort} suivants={() => setCible({ mk: r.mk, dk: r.dk, demi: r.demi, renfort: r })} />)}
      </Panel>

      {termines.length > 0 && (
        <details className="panel cond-recap">
          <summary><b>Appels terminés</b><span className="muted small">· les {termines.length} derniers</span></summary>
          <div className="cond-list">
            {termines.map((r) => {
              const retenu = r.reponses.find((x) => x.statut === "retenu");
              return <article key={r.id} className="cond-item"><div className="cond-txt"><b>{cap(dayLabel(parseDate(r.dk)))}, {DEMI[r.demi]}</b><span className="small">{r.statut === "pourvu" ? `Pourvu : ${retenu?.nom || "?"}` : "Annulé"} · {accord(r.reponses.length, `${r.reponses.length} personne(s) prévenue(s)`)}</span></div></article>;
            })}
          </div>
        </details>
      )}
    </>
  );
}

function Signalement({ s, confirmer, refuser }) {
  const [type, setType] = useState(s.type);
  const [refus, setRefus] = useState(null);
  const periode = s.du === s.au ? dayLabel(parseDate(s.du)) : `du ${dayLabel(parseDate(s.du))} au ${dayLabel(parseDate(s.au))}`;
  return (
    <article className="rf-sig">
      <div>
        <b>{s.de_nom || "Handiplagiste"}</b> · {periode} <Shift t={s.type} size="sm" />
        {s.mot && <span className="block small">« {s.mot} »</span>}
        <span className="block muted small">signalé {since(Date.parse(s.created_at))}</span>
      </div>
      {refus === null ? (
        <div className="rf-acts">
          <select className="select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type d’absence à placer">
            {OFF_ACTIFS.filter((c) => c !== "R").map((c) => <option key={c} value={c}>{SHIFTS[c]?.label || c}</option>)}
          </select>
          <button className="btn btn-primary btn-sm" onClick={() => confirmer(type)}><Check size={15} />Confirmer et placer</button>
          <button className="btn btn-quiet btn-sm" onClick={() => setRefus("")}>Classer sans placer</button>
        </div>
      ) : (
        <div className="rf-acts">
          <input className="input" value={refus} placeholder="Réponse à la personne (facultatif)" onChange={(e) => setRefus(e.target.value)} />
          <button className="btn btn-ghost btn-sm" onClick={() => refuser(refus)}>Classer</button>
          <button className="icon-btn" aria-label="Annuler" onClick={() => setRefus(null)}><X size={15} /></button>
        </div>
      )}
    </article>
  );
}

function Appel({ r, choisir, annuler, suivants }) {
  const [confirmer, setConfirmer] = useState(false);
  const dispo = r.reponses.filter((x) => x.statut === "dispo");
  return (
    <article className="rf-appel">
      <div className="rf-appel-tete">
        <b>{cap(dayLabel(parseDate(r.dk)))}, {DEMI[r.demi]}</b>
        <span className="muted small">lancé {since(Date.parse(r.created_at))}{r.cree_par ? ` par ${r.cree_par}` : ""} · {accord(dispo.length, `${dispo.length} disponible(s)`)} sur {r.reponses.length}</span>
      </div>
      <div className="rf-reps">
        {r.reponses.map((x) => {
          const [ton, txt] = STATUT_REP[x.statut] || ["neutral", x.statut];
          return (
            <div key={x.id} className="rf-rep">
              <span className="num muted small">{x.rang}.</span><span>{x.nom}</span>
              <span className={`chip ${ton}`}>{txt}</span>
              {!x.email_at && x.statut === "prevenu" && <span className="muted small">espace seulement</span>}
              {x.statut === "dispo" && <button className="btn btn-primary btn-sm" onClick={() => choisir(r, x)}><Check size={14} />Choisir</button>}
            </div>
          );
        })}
      </div>
      <div className="rf-acts">
        <button className="btn btn-ghost btn-sm" onClick={suivants}><Send size={14} />Prévenir les suivants</button>
        {!confirmer ? <button className="btn btn-quiet btn-sm" onClick={() => setConfirmer(true)}>Annuler l’appel</button>
          : <><span className="small">Annuler et prévenir les personnes ?</span><button className="btn btn-ghost btn-sm" onClick={() => annuler(r)}>Oui, annuler</button><button className="btn btn-quiet btn-sm" onClick={() => setConfirmer(false)}>Non</button></>}
      </div>
    </article>
  );
}

/* Choix des remplaçants : classement, les 5 premiers cochés d'office */
function Composer({ cible, grille, fermer, lancer, cells, regles, conditions, placerDirect }) {
  const deja = new Set((cible.renfort?.reponses || []).map((x) => x.uid));
  const liste = useMemo(() => (grille ? candidatsRenfort({ team: grille.team, plan: grille.plan, dates: grille.dates, dk: cible.dk, demi: cible.demi, cells, R: regles, conditions: conditionsDuMois(conditions, cible.mk) }) : []),
    [cible.dk, cible.demi, grille]); // eslint-disable-line react-hooks/exhaustive-deps
  const possibles = liste.filter((c) => !deja.has(c.a.uid));
  const [coches, setCoches] = useState(() => new Set(possibles.filter((c) => !c.ecarte && c.a.uid).slice(0, 5).map((c) => c.a.id)));
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const choisis = possibles.filter((c) => coches.has(c.a.id));
  const bascule = (id) => setCoches((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Panel className="rf-composer" title={<><LifeBuoy size={16} style={{ verticalAlign: -3 }} /> {cible.renfort ? "Prévenir les suivants" : "Appel à renfort"} : {dayLabel(parseDate(cible.dk))}, {DEMI[cible.demi]}</>}
      right={<button className="icon-btn" aria-label="Fermer" onClick={fermer}><X size={18} /></button>} flush>
      <div className="panel-body" style={{ gap: 8 }}>
        <p className="hint" style={{ margin: 0 }}>Classement : compétence manquante d’abord, puis sans nouvelle alerte de temps de travail, puis le moins d’heures dans le mois. Les 5 premiers sont cochés ; modifiez si besoin. Quelqu’un a déjà accepté par téléphone ? « Placer directement ».</p>
        {!grille && <p className="muted">Pas de planning pour ce mois.</p>}
      </div>
      <div className="rf-cands">
        {possibles.map((c) => (
          <label key={c.a.id} className={`rf-cand${c.ecarte ? " ecarte" : ""}`}>
            <input type="checkbox" checked={coches.has(c.a.id)} disabled={!!c.ecarte || !c.a.uid} onChange={() => bascule(c.a.id)} />
            <span className="rf-nom"><b>{c.a.first} {c.a.last.toUpperCase()}</b>
              <span className="block muted small"><Shift c={c.avant} size="xs" /> → <Shift c={c.nouvelle} size="xs" /> · {fmtH(c.heuresMois)} ce mois</span></span>
            <span className="rf-tags">
              {c.competence.map((t) => <span key={t} className="chip brand"><Star size={11} /> {t}</span>)}
              {c.ecarte ? <span className="chip danger">écarté·e : {c.ecarte}</span>
                : c.alertes.length ? <span className="chip warn" title={c.alertes.map((x) => x.texte).join("\n")}><AlertTriangle size={11} /> {accord(c.alertes.length, `${c.alertes.length} alerte(s)`)}</span>
                  : <span className="chip ok"><CheckCircle2 size={11} /> aucune alerte</span>}
              {!c.a.uid && <span className="chip neutral"><KeyRound size={11} /> pas de compte : à appeler</span>}
              {!c.ecarte && placerDirect && <button type="button" className="btn btn-ghost btn-sm" title="La personne a accepté par téléphone : elle est placée tout de suite, sans e-mail"
                onClick={async (e) => { e.preventDefault(); if (await placerDirect({ mk: cible.mk, dk: cible.dk, demi: cible.demi, personneId: c.a.id, renfort: cible.renfort })) fermer(); }}><Check size={14} />Placer directement</button>}
            </span>
          </label>
        ))}
        {grille && possibles.length === 0 && <p className="panel-body muted">Personne d’autre ne peut venir sur cette demi-journée.</p>}
      </div>
      <div className="panel-body" style={{ gap: 8 }}>
        {!cible.renfort && <input className="input" value={motif} placeholder="Motif (facultatif), ex. absence de Léa" onChange={(e) => setMotif(e.target.value)} />}
        <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} disabled={!choisis.length || envoi} onClick={async () => { setEnvoi(true); await lancer(choisis, motif); setEnvoi(false); }}>
          <Send size={15} />Prévenir {choisis.length} personne{choisis.length > 1 ? "s" : ""} (e-mail + espace)
        </button>
      </div>
    </Panel>
  );
}
