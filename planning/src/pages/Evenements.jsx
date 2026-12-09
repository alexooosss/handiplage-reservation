import React, { useState } from "react";
import { Flag, Plus, Trash2, Pencil, Send, EyeOff, Ban, X, MapPin, Users, Clock, Loader2 } from "lucide-react";
import { parseDate, WD, MONTHS_ABBR, dayLabel } from "../data.js";
import { PageHead, Panel, Field } from "../ui.jsx";

/* Événements de l'équipe : même logique que sur le site Réservations.
   Brouillon (responsables seulement) → « Publier » (handiplagistes concernés prévenus par e-mail)
   → modification (« Modifié », e-mail au choix) → « Annuler » (reste affiché barré, e-mail). */
const VIDE = { titre: "", dk: "", debut: "09:00", fin: "", lieu: "", consignes: "", mot_grille: "", concernes: "tous" };
const heure = (h) => (h || "").replace(":", "h");
export const horaireEvt = (e) => (e.fin ? `${heure(e.debut)} – ${heure(e.fin)}` : heure(e.debut));
export const CONCERNES = { tous: "Toute l’équipe", jour: "Personnes qui travaillent ce jour-là" };

function Carte({ e, today, nbConcernes, onModifier, onPublier, onBrouillon, onAnnuler, onSupprimer, occupe }) {
  const d = parseDate(e.dk);
  const passe = e.dk < today, annule = e.statut === "annule";
  return (
    <div className={`event pevt${passe ? " past" : ""}${e.dk === today ? " today" : ""}${annule ? " annule" : ""}${e.statut === "brouillon" ? " brouillon" : ""}`}>
      <div className="agenda-date"><span>{WD[d.getDay()]}</span><strong>{d.getDate()}</strong><span>{MONTHS_ABBR[d.getMonth()]}</span></div>
      <div className="pevt-corps">
        <div className="pevt-titre">
          <b>{e.titre || "Sans titre"}</b>
          {e.statut === "brouillon" && <span className="chip neutral">Brouillon</span>}
          {e.statut === "publie" && <span className="chip ok">Publié</span>}
          {annule && <span className="chip neutral">Annulé</span>}
          {e.statut === "publie" && e.modifie_at && <span className="chip warn">Modifié</span>}
          {e.dk === today && <span className="chip brand">aujourd’hui</span>}
        </div>
        <p className="pevt-infos muted small">
          <span><Clock size={13} /> {horaireEvt(e)}</span>
          {e.lieu && <span><MapPin size={13} /> {e.lieu}</span>}
          <span><Users size={13} /> {CONCERNES[e.concernes]}{nbConcernes != null ? ` (${nbConcernes})` : ""}</span>
          {e.mot_grille && <span className="pevt-mot">{e.mot_grille}</span>}
        </p>
        {e.consignes && <p className="pevt-consignes small">{e.consignes}</p>}
        {!passe && (
          <div className="pevt-actions">
            {!annule && <button className="btn btn-ghost btn-sm" onClick={() => onModifier(e)}><Pencil size={14} />Modifier</button>}
            {e.statut === "brouillon" && <button className="btn btn-primary btn-sm" disabled={occupe || !e.titre} onClick={() => onPublier(e)}>{occupe ? <Loader2 size={14} className="spin" /> : <Send size={14} />}Publier</button>}
            {e.statut === "publie" && <button className="btn btn-quiet btn-sm" onClick={() => onBrouillon(e)}><EyeOff size={14} />Repasser en brouillon</button>}
            {e.statut === "publie" && <button className="btn btn-quiet btn-sm" onClick={() => onAnnuler(e)}><Ban size={14} />Annuler l’événement</button>}
            {e.statut !== "publie" && <button className="btn btn-quiet btn-sm" onClick={() => onSupprimer(e)}><Trash2 size={14} />Supprimer</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function Formulaire({ init, today, onFermer, onEnregistrer, nbConcernes }) {
  const [f, setF] = useState({ ...VIDE, ...init, fin: init.fin || "" });
  const [prevenir, setPrevenir] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const publie = init.statut === "publie";
  const nouveau = !init.id;
  const erreurs = [
    !f.titre.trim() && "Donnez un titre.",
    !f.dk && "Choisissez la date.",
    f.dk && f.dk < today && "La date est déjà passée.",
    f.fin && f.fin <= f.debut && "L’heure de fin doit être après le début.",
  ].filter(Boolean);
  const ok = erreurs.length === 0;
  const n = f.dk ? nbConcernes(f) : null;
  const go = async (mode) => {
    setEnvoi(true);
    const r = await onEnregistrer({ titre: f.titre.trim(), dk: f.dk, debut: f.debut, fin: f.fin || null, lieu: f.lieu.trim(), consignes: f.consignes.trim(), mot_grille: f.mot_grille.trim().toUpperCase(), concernes: f.concernes }, mode, prevenir);
    setEnvoi(false);
    if (r) onFermer();
  };
  const ch = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="drawer-wrap" onClick={onFermer}>
      <aside className="drawer pevt-form" role="dialog" aria-modal="true" aria-labelledby="pevt-form-t" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head"><h2 id="pevt-form-t">{nouveau ? "Nouvel événement" : "Modifier l’événement"}</h2><div className="right"><button className="icon-btn" aria-label="Fermer" onClick={onFermer}><X size={18} /></button></div></div>
        <div className="panel-body stack" style={{ gap: 12 }}>
          <Field label="Titre"><input className="input" autoFocus maxLength={120} value={f.titre} placeholder="ex. Formation gestes de premiers secours" onChange={ch("titre")} /></Field>
          <Field label="Date"><input className="input" type="date" min={today} value={f.dk} onChange={ch("dk")} /></Field>
          <div className="form-row">
            <Field label="Début"><input className="input" type="time" value={f.debut} onChange={(e) => e.target.value && setF({ ...f, debut: e.target.value })} /></Field>
            <Field label="Fin (facultatif)"><input className="input" type="time" value={f.fin} onChange={ch("fin")} /></Field>
          </div>
          <Field label="Lieu (facultatif)"><input className="input" maxLength={120} value={f.lieu} placeholder="ex. poste de secours, salle du CCAS" onChange={ch("lieu")} /></Field>
          <Field label="Consignes (facultatif)"><textarea className="input" rows={3} maxLength={2000} value={f.consignes} placeholder="Ce qu’il faut savoir ou apporter" onChange={ch("consignes")} /></Field>
          <fieldset className="pevt-concernes">
            <legend className="field-label">Qui est concerné ?</legend>
            {Object.entries(CONCERNES).map(([k, l]) => (
              <label key={k} className="check-line"><input type="radio" name="pevt-concernes" checked={f.concernes === k} onChange={() => setF({ ...f, concernes: k })} /> {l}</label>
            ))}
            {n != null && <span className="hint">{n} personne{n > 1 ? "s" : ""} avec un compte{f.concernes === "jour" ? `, d’après le planning du ${dayLabel(parseDate(f.dk))}` : ""}.</span>}
          </fieldset>
          <Field label="Mot dans la grille (facultatif)" hint="Affiché au-dessus du jour dans le planning et sur l’affiche, une fois publié.">
            <input className="input" maxLength={14} value={f.mot_grille} placeholder="ex. FORMATION" style={{ maxWidth: 220, textTransform: "uppercase" }} onChange={ch("mot_grille")} />
          </Field>
          {publie && (
            <label className="check-line"><input type="checkbox" checked={prevenir} onChange={(e) => setPrevenir(e.target.checked)} /> Prévenir par e-mail les personnes concernées de ce changement</label>
          )}
          {!ok && <p className="hint" role="status" style={{ margin: 0 }}>{erreurs.join(" ")}</p>}
          <div className="rf-acts">
            {publie ? (
              <button className="btn btn-primary" disabled={!ok || envoi} onClick={() => go("garder")}>{envoi && <Loader2 size={15} className="spin" />}Enregistrer les modifications</button>
            ) : (
              <>
                <button className="btn btn-primary" disabled={!ok || envoi} onClick={() => go("publier")}>{envoi ? <Loader2 size={15} className="spin" /> : <Send size={15} />}Enregistrer et publier</button>
                <button className="btn btn-ghost" disabled={!ok || envoi} onClick={() => go("brouillon")}>Enregistrer en brouillon</button>
              </>
            )}
            <button className="btn btn-quiet" onClick={onFermer}>Annuler</button>
          </div>
          {!publie && <p className="muted small" style={{ margin: 0 }}>Un brouillon n’est visible que par les responsables. À la publication, les personnes concernées voient l’événement dans leur espace et reçoivent un e-mail.</p>}
        </div>
      </aside>
    </div>
  );
}

export default function Evenements({ evenements, evtActions, concernesDe, evtTable, notesLibres: dayNotes, setDayNotes, today }) {
  const [form, setForm] = useState(null);
  const [occupe, setOccupe] = useState(null);
  const liste = [...(evenements || [])].sort((a, b) => (a.dk + a.debut).localeCompare(b.dk + b.debut));
  const brouillons = liste.filter((e) => e.statut === "brouillon" && e.dk >= today);
  const aVenir = liste.filter((e) => e.statut !== "brouillon" && e.dk >= today);
  const passes = liste.filter((e) => e.dk < today).reverse();
  const notes = Object.entries(dayNotes).filter(([, v]) => v != null && v !== "").sort();
  const nb = (e) => (e.dk ? concernesDe(e).length : null);

  const publier = async (e) => {
    const n = nb(e);
    if (!window.confirm(`Publier « ${e.titre} » ? Il sera visible dans l’espace des handiplagistes concernés, et ${n} personne${n > 1 ? "s" : ""} ${n > 1 ? "recevront" : "recevra"} un e-mail.`)) return;
    setOccupe(e.id); await evtActions.publier(e); setOccupe(null);
  };
  const carte = (e) => (
    <Carte key={e.id} e={e} today={today} nbConcernes={e.statut === "annule" ? null : nb(e)} occupe={occupe === e.id}
      onModifier={(x) => setForm(x)} onPublier={publier}
      onBrouillon={(x) => { if (window.confirm(`Repasser « ${x.titre} » en brouillon ? Il disparaît de l’espace des handiplagistes (aucun e-mail n’est envoyé).`)) evtActions.brouillon(x); }}
      onAnnuler={(x) => { if (window.confirm(`Annuler « ${x.titre} » ? Il restera affiché comme annulé dans l’espace des handiplagistes concernés, qui reçoivent un e-mail.`)) evtActions.annuler(x); }}
      onSupprimer={(x) => evtActions.supprimer(x)} />
  );

  return (
    <>
      <PageHead title="Événements de l’équipe" sub="Formations, réunions, visites… Un événement reste en brouillon, visible des seuls responsables, jusqu’à sa publication.">
        <button className="btn btn-primary btn-sm" disabled={evtTable !== true} onClick={() => setForm({ ...VIDE, dk: today })}><Plus size={15} />Nouvel événement</button>
      </PageHead>
      {evtTable === false && <div className="note warn" style={{ marginBottom: 16 }}><span>Les brouillons et la publication apparaîtront une fois la migration « planning-evenements » exécutée dans Supabase.</span></div>}
      <div className="split" style={{ gridTemplateColumns: "minmax(0, 1fr) 320px" }}>
        <div className="stack">
          {brouillons.length > 0 && <Panel title={`Brouillons · ${brouillons.length}`} right={<span className="muted small">visibles des responsables seulement</span>} flush>{brouillons.map(carte)}</Panel>}
          <Panel title={`À venir · ${aVenir.length}`} right={<span className="muted small">visibles des handiplagistes concernés</span>} flush>
            {aVenir.length === 0 ? <div className="empty-state"><Flag size={24} /><p>Aucun événement publié à venir. Créez une formation, une réunion, une visite… puis publiez-la.</p></div> : aVenir.map(carte)}
          </Panel>
          {passes.length > 0 && <Panel title={`Passés · ${passes.length}`} flush>{passes.slice(0, 30).map(carte)}</Panel>}
        </div>
        <Panel title="Mentions dans la grille">
          <p className="hint" style={{ marginTop: 0 }}>Mot court affiché au-dessus du jour dans le planning et sur l’affiche imprimée, sans événement (ex. FERMÉ). Se modifie aussi directement dans la grille. Pour un événement, utilisez plutôt son « Mot dans la grille ».</p>
          <div className="swap-list">
            {notes.length === 0 && <p className="muted small" style={{ margin: 0 }}>Aucune mention libre.</p>}
            {notes.map(([dk, v]) => (
              <div key={dk} className="swap-row" style={{ cursor: "default" }}>
                <span className="num small" style={{ width: 54 }}>{parseDate(dk).getDate()}/{parseDate(dk).getMonth() + 1}</span>
                <input className="inline-input" value={v} aria-label="Mention" onChange={(x) => setDayNotes({ ...dayNotes, [dk]: x.target.value.toUpperCase() })} />
                <button className="icon-btn" aria-label="Supprimer la mention" onClick={() => { const { [dk]: _, ...rest } = dayNotes; setDayNotes(rest); }}><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      {form && <Formulaire init={form} today={today} nbConcernes={nb} onFermer={() => setForm(null)} onEnregistrer={(f, mode, prevenir) => evtActions.enregistrer(form, f, mode, prevenir)} />}
    </>
  );
}
