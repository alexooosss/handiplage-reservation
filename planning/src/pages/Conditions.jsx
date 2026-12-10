import React, { useEffect, useMemo, useState } from "react";
import { Plus, Check, X, Pencil, Trash2, AlertTriangle, CheckCircle2, CalendarClock, Inbox, StickyNote } from "lucide-react";
import { CONDITIONS, conditionsDuMois, resumeCondition, verifierConditions, conditionDepuisSouhait, findPerson, pkey, deM, frDate, uid, todayKey, since, monthName } from "../data.js";
import { PageHead, Panel, Field } from "../ui.jsx";

const JOURS = [[1, "lun"], [2, "mar"], [3, "mer"], [4, "jeu"], [5, "ven"], [6, "sam"], [0, "dim"]];
const nomDe = (a) => `${a.first} ${(a.last || "").toUpperCase()}`.trim();
const ref = (a) => (a ? { uid: a.uid || null, key: pkey(a), name: nomDe(a) } : null);
const vide = (type = "absence") => ({ type, force: CONDITIONS[type]?.toujoursSouhaitee ? "souhaitee" : "obligatoire", who: null, portee: "mois", du: "", au: "", half: "M", jours: [], mode: "absent", min: "", max: "", tag: "", n: "", autre: null, note: "" });

/* Conditions de génération d'un mois : conditions saisies par les responsables et état de chacune sur le planning actuel.
   vue="souhaits" : demandes préalables de l'équipe seulement (onglet Demandes › Avant le planning), même formulaire. */
export default function Conditions({ changerMois, team, mk, mName, dates, plan, season, conditions, setConditions, deadlines, setDeadlines, souhaits, decideSouhait, state, generate, say, condAOuvrir, setCondAOuvrir, vue = "regles" }) {
  const [form, setForm] = useState(null);         // condition en cours de saisie (null = fermé)
  const [souhaitEnCours, setSouhaitEnCours] = useState(null); // demande préalable acceptée en la modifiant
  const [reponses, setReponses] = useState({});
  const duMois = conditionsDuMois(conditions, mk);
  const ecarts = useMemo(() => (plan ? verifierConditions(conditions, team, dates, plan, season.minHalf, mk) : []), [conditions, team, dates, plan, season.minHalf, mk]);
  const enEcart = (c) => ecarts.filter((v) => v.id === c.id);
  const demandes = souhaits.filter((s) => s.mois === mk);
  const attente = demandes.filter((s) => s.statut === "pending");
  const autresMois = Object.entries(souhaits.filter((s) => s.statut === "pending" && s.mois !== mk).reduce((a, s) => ({ ...a, [s.mois]: (a[s.mois] || 0) + 1 }), {})).sort();
  const tags = [...new Set(team.flatMap((a) => a.tags || []))];
  const dl = deadlines[mk] || "";
  const ouvert = dl && todayKey() <= dl;

  // Arrivée depuis le planning avec une condition à modifier
  useEffect(() => { if (!condAOuvrir) return; const c = (conditions || []).find((x) => x.id === condAOuvrir); setCondAOuvrir(null); if (c) ouvrir(c); }, [condAOuvrir]); // eslint-disable-line react-hooks/exhaustive-deps
  const ouvrir = (c) => {
    setSouhaitEnCours(null);
    setForm(c ? { ...vide(c.type), ...c, portee: c.mois ? "mois" : "saison", min: c.min ?? "", max: c.max ?? "", n: c.n ?? "", du: c.du || "", au: c.au || "" } : vide());
  };
  const accepterEnModifiant = (s) => {
    const p = findPerson(team, s.de_uid, s.de_pkey);
    setSouhaitEnCours(s);
    setForm({ ...vide(s.type), ...conditionDepuisSouhait(s, p), portee: "mois" });
  };
  const enregistrer = () => {
    const f = form, def = CONDITIONS[f.type];
    if (def.personne && !def.personneFacultative && !f.who) { say("Choisissez la personne concernée."); return; }
    if (def.dates && !def.datesFacultatives && !f.du) { say("Indiquez au moins la date de début."); return; }
    if (def.autre && !f.autre) { say("Choisissez la deuxième personne."); return; }
    if (def.jours && !f.jours.length) { say("Cochez au moins un jour de la semaine."); return; }
    if (def.tag && (!f.tag.trim() || !(Number(f.n) > 0))) { say("Indiquez l’étiquette et le nombre de personnes."); return; }
    if (def.n && !(Number(f.n) > 0)) { say("Indiquez l’effectif minimum."); return; }
    if (def.minmax !== undefined && f.min === "" && f.max === "") { say("Indiquez un minimum, un maximum, ou les deux."); return; }
    if (def.max && !(Number(f.max) > 0)) { say("Indiquez le nombre maximum de jours."); return; }
    const num = (v) => (v === "" || v == null ? null : Number(v));
    const c = {
      id: f.id || uid(), type: f.type, force: def.toujoursSouhaitee ? "souhaitee" : f.force, who: def.personne ? f.who : null,
      mois: def.dates && f.du ? null : f.portee === "saison" ? null : mk, note: f.note || "", source: f.source || (souhaitEnCours ? "demande" : "responsable"),
      ...(def.dates ? { du: f.du || null, au: f.au || f.du || null } : {}),
      ...(def.half || def.halfOpt ? { half: f.half || null } : {}),
      ...(def.jours ? { jours: f.jours, mode: f.mode } : {}),
      ...(def.minmax !== undefined ? { min: num(f.min), max: num(f.max) } : {}),
      ...(def.max ? { max: num(f.max) } : {}),
      ...(def.autre ? { autre: f.autre } : {}),
      ...(def.tag ? { tag: f.tag.trim(), n: num(f.n) } : {}),
      ...(def.n ? { n: num(f.n) } : {}),
    };
    if (souhaitEnCours) { decideSouhait(souhaitEnCours, true, reponses[souhaitEnCours.id] || "", c); setSouhaitEnCours(null); }
    else {
      setConditions((cs) => (f.id ? (cs || []).map((x) => (x.id === f.id ? c : x)) : [...(cs || []), c]));
      say(f.id ? "Condition modifiée." : "Condition ajoutée. Elle sera prise en compte à la prochaine génération.");
    }
    setForm(null);
  };
  const supprimer = (c) => {
    const avant = conditions;
    setConditions((cs) => cs.filter((x) => x.id !== c.id));
    say("Condition supprimée.", () => setConditions(avant));
  };

  return (
    <>
      {vue === "souhaits" ? <>
      <PageHead title={`Demandes avant le planning ${deM(mName)}`} sub="Indisponibilités et souhaits envoyés par les handiplagistes avant la génération. Une demande acceptée devient une condition de génération." />

      <div className="stack cond-souhaits">
          <Panel title={<><CalendarClock size={16} style={{ verticalAlign: -3 }} /> Demandes préalables de l’équipe</>}>
            <Field label={`Date limite des demandes pour ${mName.toLowerCase()}`} hint={dl ? (ouvert ? `Ouvertes jusqu’au ${frDate(dl)} inclus : les handiplagistes peuvent envoyer leurs indisponibilités et souhaits depuis leur espace.` : `Fermées depuis le ${frDate(dl)}. Après cette date, les handiplagistes passent par une demande de congé classique.`) : "Aucune date fixée : les demandes ne sont pas encore ouvertes."}>
              <input className="input" type="date" value={dl} onChange={(e) => setDeadlines((d) => ({ ...(d || {}), [mk]: e.target.value }))} style={{ maxWidth: 200 }} />
            </Field>
            {demandes.length === 0 && <p className="muted small">Aucune demande pour ce mois.</p>}
            {autresMois.length > 0 && <p className="small cond-autres-mois">En attente sur un autre mois :{autresMois.map(([m, n]) => <button key={m} type="button" className="btn btn-ghost btn-sm" onClick={() => changerMois?.(m)}>{monthName(m)} ({n})</button>)}</p>}
            <div className="cond-list">
              {attente.map((s) => {
                const p = findPerson(team, s.de_uid, s.de_pkey);
                const c = conditionDepuisSouhait(s, p);
                return (
                  <article key={s.id} className="cond-item attente">
                    <div className="cond-txt">
                      <b>{resumeCondition(c)}</b>
                      {s.motif && s.type !== "note" && <span className="muted small block">« {s.motif} »</span>}
                      <span className="muted small block">Envoyée {since(Date.parse(s.created_at))}{!p && " · cette personne n’est pas (encore) dans l’équipe du mois"}</span>
                      <input className="input" placeholder="Réponse à l’agent (facultatif, obligatoire pour refuser)" value={reponses[s.id] || ""} onChange={(e) => setReponses({ ...reponses, [s.id]: e.target.value })} />
                    </div>
                    <div className="cond-acts">
                      <button className="btn btn-ok btn-sm" onClick={() => decideSouhait(s, true, reponses[s.id] || "")}><Check size={14} />Accepter</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => accepterEnModifiant(s)}><Pencil size={14} />Modifier puis accepter</button>
                      <button className="btn btn-danger-ghost btn-sm" onClick={() => { if (!(reponses[s.id] || "").trim()) { say("Indiquez le motif du refus : l’agent le verra."); return; } decideSouhait(s, false, reponses[s.id]); }}><X size={14} />Refuser</button>
                    </div>
                  </article>
                );
              })}
              {demandes.filter((s) => s.statut !== "pending").length > 0 && (
                <details className="cond-traitees">
                  <summary>{demandes.filter((s) => s.statut !== "pending").length} demande(s) déjà traitée(s)</summary>
                  {demandes.filter((s) => s.statut !== "pending").map((s) => (
                    <p key={s.id} className="small"><span className={`chip ${s.statut === "accepted" ? "ok" : "danger"}`}>{s.statut === "accepted" ? "acceptée" : "refusée"}</span> {resumeCondition(conditionDepuisSouhait(s, findPerson(team, s.de_uid, s.de_pkey)))}{s.reponse && <span className="muted"> · « {s.reponse} »</span>}</p>
                  ))}
                </details>
              )}
            </div>
          </Panel>
      </div>
      </> : <>
      <PageHead title={`Conditions ${deM(mName)}`} sub="Ce que la génération doit respecter : absences, disponibilités, binômes, règles d’équipe… Les conditions obligatoires sont toujours tenues quand c’est possible ; les souhaitées, quand l’effectif le permet. Ce qui ne peut pas être tenu est signalé.">
        <button className="btn btn-primary btn-sm" onClick={() => ouvrir(null)}><Plus size={15} />Ajouter une condition</button>
        {(state === "vide" || state === "brouillon") && <button className="btn btn-ghost btn-sm" onClick={generate}>{plan ? "Régénérer" : "Générer"} {mName.toLowerCase()}</button>}
      </PageHead>

      <div className="stack">
        <Panel title={`${duMois.length} condition${duMois.length > 1 ? "s" : ""} pour ${mName.toLowerCase()}`} right={plan ? <span className={`chip ${ecarts.some((v) => v.force === "obligatoire") ? "danger" : ecarts.length ? "warn" : "ok"}`}>{ecarts.length ? `${ecarts.length} non respectée(s) sur le planning actuel` : "toutes respectées"}</span> : <span className="muted small">pas encore de planning</span>} flush>
          {duMois.length === 0 && <div className="panel-body"><p className="muted">Aucune condition. Ajoutez-en, ou acceptez les demandes préalables de l’équipe : la génération en tiendra compte.</p></div>}
          <div className="cond-list">
            {duMois.map((c) => {
              const e = enEcart(c);
              return (
                <article key={c.id} className={`cond-item${e.length ? " ecart" : ""}`}>
                  <div className="cond-txt">
                    <b>{c.type === "note" ? <><StickyNote size={14} style={{ verticalAlign: -2 }} /> {resumeCondition(c)}</> : resumeCondition(c)}</b>
                    <span className="cond-tags">
                      {c.type !== "note" && <span className={`chip ${c.force === "obligatoire" ? "brand" : "neutral"}`}>{c.force === "obligatoire" ? "obligatoire" : "souhaitée"}</span>}
                      {!c.mois && <span className="chip neutral">toute la saison</span>}
                      {c.source === "demande" && <span className="chip neutral"><Inbox size={11} /> demande de l’agent</span>}
                      {c.source === "conge" && <span className="chip neutral">congé accepté</span>}
                      {plan && c.type !== "note" && (e.length ? <span className={`chip ${c.force === "obligatoire" ? "danger" : "warn"}`}><AlertTriangle size={11} /> non respectée</span> : <span className="chip ok"><CheckCircle2 size={11} /> respectée</span>)}
                    </span>
                    {c.note && c.type !== "note" && <span className="muted small block">{c.note}</span>}
                    {e.map((v, i) => <span key={i} className="small block cond-ecart">{v.texte}</span>)}
                  </div>
                  <div className="cond-acts">
                    <button className="icon-btn" aria-label="Modifier" title="Modifier" onClick={() => ouvrir(c)}><Pencil size={15} /></button>
                    <button className="icon-btn" aria-label="Supprimer" title="Supprimer" onClick={() => supprimer(c)}><Trash2 size={15} /></button>
                  </div>
                </article>
              );
            })}
          </div>
        </Panel>
      </div>
      </>}

      {form && <Formulaire {...{ form, setForm, team, tags, enregistrer, souhaitEnCours, mName }} fermer={() => { setForm(null); setSouhaitEnCours(null); }} />}
    </>
  );
}

function Formulaire({ form, setForm, team, tags, enregistrer, souhaitEnCours, mName, fermer }) {
  const def = CONDITIONS[form.type];
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const choixPersonne = (val, cle) => set({ [cle]: ref(team.find((a) => a.id === val)) });
  const idDe = (r) => (r ? findPerson(team, r.uid, r.key)?.id || "" : "");
  return (
    <div className="drawer-wrap" onClick={fermer}>
      <aside className="drawer cond-form" aria-label="Condition" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head"><h2>{souhaitEnCours ? "Accepter en modifiant" : form.id ? "Modifier la condition" : "Nouvelle condition"}</h2><button className="icon-btn" aria-label="Fermer" onClick={fermer}><X size={18} /></button></div>
        <div className="panel-body">
          <Field label="Type de condition" hint={def.aide}>
            <select className="select" value={form.type} onChange={(e) => set({ ...vide(e.target.value), id: form.id, who: form.who, portee: form.portee, source: form.source })}>
              {Object.entries(CONDITIONS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
            </select>
          </Field>
          {def.personne && (
            <Field label={def.personneFacultative ? "Personne (facultatif)" : "Personne"}>
              <select className="select" value={idDe(form.who)} onChange={(e) => choixPersonne(e.target.value, "who")}>
                <option value="">{form.who && !idDe(form.who) ? `${form.who.name} (pas dans l’équipe ${deM(mName)})` : "Choisir…"}</option>
                {team.map((a) => <option key={a.id} value={a.id}>{nomDe(a)}</option>)}
              </select>
            </Field>
          )}
          {def.autre && (
            <Field label={form.type === "ensemble" ? "Avec" : "Jamais avec"}>
              <select className="select" value={idDe(form.autre)} onChange={(e) => choixPersonne(e.target.value, "autre")}>
                <option value="">Choisir…</option>
                {team.filter((a) => a.id !== idDe(form.who)).map((a) => <option key={a.id} value={a.id}>{nomDe(a)}</option>)}
              </select>
            </Field>
          )}
          {def.dates && (
            <div className="form-row">
              <Field label={def.datesFacultatives ? "Du (facultatif)" : "Du"}><input className="input" type="date" value={form.du} onChange={(e) => set({ du: e.target.value, au: form.au && form.au >= e.target.value ? form.au : e.target.value })} /></Field>
              <Field label="Au (inclus)"><input className="input" type="date" value={form.au} min={form.du || undefined} onChange={(e) => set({ au: e.target.value })} /></Field>
            </div>
          )}
          {(def.half || def.halfOpt) && (
            <Field label="Demi-journée">
              <div className="seg" role="group">
                {def.halfOpt && <button type="button" aria-pressed={!form.half} onClick={() => set({ half: null })}>Les deux</button>}
                <button type="button" aria-pressed={form.half === "M"} onClick={() => set({ half: "M" })}>Matin</button>
                <button type="button" aria-pressed={form.half === "AM"} onClick={() => set({ half: "AM" })}>Après-midi</button>
              </div>
            </Field>
          )}
          {def.jours && (
            <>
              <Field label="Jours de la semaine">
                <div className="seg" role="group">{JOURS.map(([j, l]) => <button key={j} type="button" aria-pressed={form.jours.includes(j)} onClick={() => set({ jours: form.jours.includes(j) ? form.jours.filter((x) => x !== j) : [...form.jours, j] })}>{l}</button>)}</div>
              </Field>
              <Field label="Ces jours-là">
                <div className="seg" role="group">{[["absent", "Absent·e"], ["M", "Seulement le matin"], ["AM", "Seulement l’après-midi"]].map(([k, l]) => <button key={k} type="button" aria-pressed={form.mode === k} onClick={() => set({ mode: k })}>{l}</button>)}</div>
              </Field>
            </>
          )}
          {def.minmax !== undefined && (
            <div className="form-row">
              <Field label={`Minimum${def.minmax ? " (heures)" : ""}`}><input className="input" type="number" min="0" step={def.minmax ? "0.5" : "1"} value={form.min} onChange={(e) => set({ min: e.target.value })} /></Field>
              <Field label={`Maximum${def.minmax ? " (heures)" : ""}`}><input className="input" type="number" min="0" step={def.minmax ? "0.5" : "1"} value={form.max} onChange={(e) => set({ max: e.target.value })} /></Field>
            </div>
          )}
          {def.max && <Field label="Jours d’affilée maximum"><input className="input" type="number" min="1" max="12" value={form.max} onChange={(e) => set({ max: e.target.value })} /></Field>}
          {def.tag && (
            <div className="form-row">
              <Field label="Étiquette" hint={tags.length ? `Étiquettes de l’équipe : ${tags.join(", ")}` : "Les étiquettes se mettent dans la page Équipe (ex. ancien, débutant)."}><input className="input" list="cond-tags" value={form.tag} onChange={(e) => set({ tag: e.target.value })} /><datalist id="cond-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist></Field>
              <Field label="Au moins (personnes)"><input className="input" type="number" min="1" max="10" value={form.n} onChange={(e) => set({ n: e.target.value })} /></Field>
            </div>
          )}
          {def.n && <Field label="Effectif minimum"><input className="input" type="number" min="1" max="20" value={form.n} onChange={(e) => set({ n: e.target.value })} /></Field>}
          {form.type !== "note" && !def.toujoursSouhaitee && (
            <Field label="Force" hint={form.force === "obligatoire" ? "Toujours respectée quand c’est possible ; sinon signalée." : "Respectée si l’effectif et les autres règles le permettent."}>
              <div className="seg" role="group"><button type="button" aria-pressed={form.force === "obligatoire"} onClick={() => set({ force: "obligatoire" })}>Obligatoire</button><button type="button" aria-pressed={form.force === "souhaitee"} onClick={() => set({ force: "souhaitee" })}>Souhaitée</button></div>
            </Field>
          )}
          {!def.dates && (
            <Field label="S’applique à">
              <div className="seg" role="group"><button type="button" aria-pressed={form.portee === "mois"} onClick={() => set({ portee: "mois" })}>{mName} seulement</button><button type="button" aria-pressed={form.portee === "saison"} onClick={() => set({ portee: "saison" })}>Toute la saison</button></div>
            </Field>
          )}
          <Field label={form.type === "note" ? "Note" : "Note (facultatif)"}><textarea className="input" rows={2} value={form.note} onChange={(e) => set({ note: e.target.value })} /></Field>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-primary" onClick={enregistrer}><Check size={16} />{souhaitEnCours ? "Accepter avec ces réglages" : "Enregistrer"}</button>
            <button className="btn btn-ghost" onClick={fermer}>Annuler</button>
          </div>
        </div>
      </aside>
    </div>
  );
}
