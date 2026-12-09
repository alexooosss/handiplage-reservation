import React, { useState } from "react";
import { FlaskConical, Wand2, UserPlus, Trash2, LogOut, Loader2, AlertTriangle, Clock, Plus } from "lucide-react";
import { Panel, Field } from "../ui.jsx";

const CLE_BASE = "planning-test-adresse";

/* Réglages › Espace de test : un second planning, à part, pour essayer sans risque (formation, tests) */
const NOUVELLE = { nom: "Septembre", du: "", au: "", mode: "journee", jDeb: "08:30", jFin: "17:00", jPd: "12:00", jPf: "13:30", min: 4, jours: 5, repos: 2,
  mDeb: "08:30", mFin: "13:00", amDeb: "13:00", amFin: "17:30", cpPd: "13:00", cpPf: "14:00" };
const jjmm = (dk) => (dk ? dk.split("-").reverse().slice(0, 2).join("/") : "");

/* Horaires de test : l'équivalent des grilles horaires du site Réservations, mais seulement pour l'espace de test */
function HorairesTest({ grillesTest = [], setGrillesTest }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState("");
  const ch = (k) => (e) => setF({ ...f, [k]: e.target.type === "number" ? Number(e.target.value) : e.target.value });
  const ajouter = () => {
    if (!f.du || !f.au || f.au < f.du) return setErr("Indiquez les dates (la fin après le début).");
    if (f.mode === "journee" && !(f.min >= 1 && f.jours >= 1 && f.jours <= 7 && f.repos >= 1 && (f.jours === 7 || f.repos <= 7 - f.jours))) return setErr("Vérifiez le minimum, les journées par semaine et les repos d’affilée.");
    const equipe = f.mode === "journee"
      ? { mode: "journee", min: f.min, jours_semaine: f.jours, repos_suite: f.jours === 7 ? 1 : f.repos, J: { debut: f.jDeb, fin: f.jFin, ...(f.jPd && f.jPf ? { pause_debut: f.jPd, pause_fin: f.jPf } : {}) } }
      : { M: { debut: f.mDeb, fin: f.mFin }, AM: { debut: f.amDeb, fin: f.amFin }, CP: { debut: f.mDeb, fin: f.amFin, ...(f.cpPd && f.cpPf ? { pause_debut: f.cpPd, pause_fin: f.cpPf } : {}) } };
    setGrillesTest([...grillesTest, { id: Math.random().toString(36).slice(2, 9), nom: f.nom || "Horaires de test", du: f.du, au: f.au, equipe, cree: new Date().toISOString() }]);
    setF(null); setErr("");
  };
  const resume = (g) => g.equipe?.mode === "journee"
    ? `journée entière ${g.equipe.J.debut}–${g.equipe.J.fin} · minimum ${g.equipe.min} par jour · ${g.equipe.jours_semaine} jours par semaine, repos par ${g.equipe.repos_suite}`
    : `demi-journées : matin ${g.equipe.M.debut}–${g.equipe.M.fin}, après-midi ${g.equipe.AM.debut}–${g.equipe.AM.fin}`;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <span className="field-label">4. Horaires de test (journée entière, horaires décalés)</span>
      <p className="muted small" style={{ margin: 0 }}>Dans l’espace de test, le planning ne suit pas les grilles horaires du site Réservations : il suit celles-ci, pour essayer sans toucher la vraie plage. Après un ajout, repassez le mois en brouillon et cliquez sur « Régénérer ».</p>
      {grillesTest.length > 0 && <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{grillesTest.map((g) => (
        <li key={g.id} style={{ marginBottom: 4 }}><b>{g.nom}</b>, du {jjmm(g.du)} au {jjmm(g.au)} : {resume(g)}{" "}
          <button className="btn btn-quiet btn-sm" onClick={() => setGrillesTest(grillesTest.filter((x) => x.id !== g.id))}><Trash2 size={14} />Retirer</button></li>))}</ul>}
      {!f
        ? <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => { setF({ ...NOUVELLE }); setErr(""); }}><Plus size={15} />Ajouter des horaires de test</button>
        : <div className="stack" style={{ gap: 8, padding: 12, border: "1px solid var(--line, #ddd)", borderRadius: 10 }}>
            <div className="rf-acts">
              <Field label="Nom"><input className="input" value={f.nom} onChange={ch("nom")} /></Field>
              <Field label="Du"><input className="input" type="date" value={f.du} onChange={ch("du")} /></Field>
              <Field label="Au"><input className="input" type="date" value={f.au} onChange={ch("au")} /></Field>
            </div>
            <div className="seg" role="group" aria-label="Organisation de l’équipe">
              <button aria-pressed={f.mode === "journee"} onClick={() => setF({ ...f, mode: "journee" })}>Journée entière</button>
              <button aria-pressed={f.mode === "demi"} onClick={() => setF({ ...f, mode: "demi" })}>Demi-journées</button>
            </div>
            {f.mode === "journee"
              ? <div className="rf-acts">
                  <Field label="Journée : début"><input className="input" type="time" value={f.jDeb} onChange={ch("jDeb")} /></Field>
                  <Field label="Fin"><input className="input" type="time" value={f.jFin} onChange={ch("jFin")} /></Field>
                  <Field label="Pause : début"><input className="input" type="time" value={f.jPd} onChange={ch("jPd")} /></Field>
                  <Field label="Fin de pause"><input className="input" type="time" value={f.jPf} onChange={ch("jPf")} /></Field>
                  <Field label="Minimum par jour"><input className="input" type="number" min="1" max="30" value={f.min} onChange={ch("min")} /></Field>
                  <Field label="Journées par semaine"><input className="input" type="number" min="1" max="7" value={f.jours} onChange={ch("jours")} /></Field>
                  <Field label="Repos d’affilée"><input className="input" type="number" min="1" max="6" value={f.repos} onChange={ch("repos")} /></Field>
                </div>
              : <div className="rf-acts">
                  <Field label="Matin : début"><input className="input" type="time" value={f.mDeb} onChange={ch("mDeb")} /></Field>
                  <Field label="Fin"><input className="input" type="time" value={f.mFin} onChange={ch("mFin")} /></Field>
                  <Field label="Après-midi : début"><input className="input" type="time" value={f.amDeb} onChange={ch("amDeb")} /></Field>
                  <Field label="Fin"><input className="input" type="time" value={f.amFin} onChange={ch("amFin")} /></Field>
                  <Field label="Coupé : pause début"><input className="input" type="time" value={f.cpPd} onChange={ch("cpPd")} /></Field>
                  <Field label="Fin de pause"><input className="input" type="time" value={f.cpPf} onChange={ch("cpPf")} /></Field>
                </div>}
            {err && <p className="small" role="alert" style={{ color: "#b42318", margin: 0 }}>{err}</p>}
            <div className="rf-acts">
              <button className="btn btn-primary btn-sm" onClick={ajouter}><Clock size={15} />Ajouter</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setF(null)}>Annuler</button>
            </div>
          </div>}
    </div>
  );
}

export default function EspaceTest({ espaceTest, changerEspace, creerSimulation, creerComptesTest, nettoyerTest, monthTeams = {}, plans = {}, grillesTest, setGrillesTest }) {
  const [base, setBase] = useState(() => { try { return localStorage.getItem(CLE_BASE) || ""; } catch { return ""; } });
  const [occupe, setOccupe] = useState(null);
  const [comptes, setComptes] = useState(null);
  const [confirmer, setConfirmer] = useState(null); // "simulation" | "comptes"
  const titre = <><FlaskConical size={16} style={{ verticalAlign: -3 }} /> Espace de test</>;

  if (!espaceTest) {
    return (
      <Panel title={titre}>
        <p className="hint" style={{ marginTop: 0 }}>Un second planning, complètement à part, pour essayer les fonctions (absences, renforts, changements, e-mails) ou former un nouveau responsable. Rien de ce qui s’y fait ne touche le vrai planning ni la vraie équipe.</p>
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => changerEspace(true)}><FlaskConical size={15} />Ouvrir l’espace de test</button>
      </Panel>
    );
  }

  const personnes = [...new Map(Object.values(monthTeams).flat().map((a) => [a.id, a])).values()];
  const relies = personnes.filter((a) => a.uid);
  const aDesDonnees = Object.keys(plans).length > 0;
  const lancer = async (cle, f) => { setOccupe(cle); try { await f(); } finally { setOccupe(null); setConfirmer(null); } };

  return (
    <Panel className="espace-test-panel" title={titre} right={<button className="btn btn-ghost btn-sm" onClick={() => changerEspace(false)}><LogOut size={15} />Revenir au vrai planning</button>}>
      <p className="hint" style={{ marginTop: 0 }}>Vous êtes dans l’espace de test. Tout fonctionne comme en vrai (y compris les e-mails, dont le sujet commence par « [TEST] »), mais avec une équipe fictive.</p>

      <div className="stack" style={{ gap: 6 }}>
        <span className="field-label">1. La simulation</span>
        <p className="muted small" style={{ margin: 0 }}>11 personnes (2 chef·fes, 1 administratif, 8 handiplagistes), une saison de 2 mois qui commence aujourd’hui, plannings générés et publiés.</p>
        {confirmer === "simulation"
          ? <div className="note warn"><AlertTriangle size={16} /><span>Remplacer la simulation actuelle ? Le planning de test repart de zéro (les comptes de test restent reliés).
              <span style={{ display: "flex", gap: 8, marginTop: 8 }}><button className="btn btn-primary btn-sm" onClick={() => { creerSimulation(); setConfirmer(null); }}>Remplacer</button><button className="btn btn-ghost btn-sm" onClick={() => setConfirmer(null)}>Annuler</button></span></span></div>
          : <button className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => (aDesDonnees ? setConfirmer("simulation") : creerSimulation())}><Wand2 size={15} />{aDesDonnees ? "Recréer la simulation" : "Créer la simulation"}</button>}
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <span className="field-label">2. Les comptes handiplagistes de test</span>
        <p className="muted small" style={{ margin: 0 }}>3 comptes reliés à Lucas, Emma et Hugo. Adresses : votre adresse avec « +test1 », « +test2 », « +test3 » : les e-mails arrivent tous dans votre boîte.</p>
        <Field label="Votre adresse Gmail"><input className="input" type="email" value={base} placeholder="prenom.nom@gmail.com" onChange={(e) => setBase(e.target.value.trim())} /></Field>
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} disabled={!base.includes("@") || base.includes("+") || !personnes.length || !!occupe}
          onClick={() => lancer("comptes", async () => { try { localStorage.setItem(CLE_BASE, base); } catch { /* */ } setComptes(await creerComptesTest(base)); })}>
          {occupe === "comptes" ? <Loader2 size={15} className="spin" /> : <UserPlus size={15} />}Créer les comptes de test
        </button>
        {comptes && <ul className="small" style={{ margin: 0 }}>{comptes.map((c) => <li key={c.email}><b>{c.email}</b> : {c.etat}</li>)}</ul>}
        {relies.length > 0 && <p className="small" style={{ margin: 0 }}>Reliés : {relies.map((a) => a.first).join(", ")}.</p>}
        <details className="small">
          <summary>Se connecter comme handiplagiste de test</summary>
          <ol style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            <li>Ouvrez l’e-mail « Choisissez votre mot de passe » reçu pour <b>+test1</b> et choisissez un mot de passe.</li>
            <li>Dans une <b>fenêtre de navigation privée</b> (ou sur un téléphone), connectez-vous avec l’adresse +test1 sur la page de connexion habituelle.</li>
            <li>Le compte arrive directement dans l’espace handiplagiste de test (Lucas).</li>
          </ol>
        </details>
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <span className="field-label">3. Faire le ménage</span>
        <div className="rf-acts">
          <button className="btn btn-ghost btn-sm" disabled={!!occupe} onClick={() => lancer("echanges", () => nettoyerTest(false))}>{occupe === "echanges" ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}Effacer les échanges de test</button>
          {confirmer === "comptes"
            ? <><span className="small">Supprimer les comptes de test ?</span><button className="btn btn-ghost btn-sm" onClick={() => lancer("comptesSuppr", () => nettoyerTest(true))}>Oui, supprimer</button><button className="btn btn-quiet btn-sm" onClick={() => setConfirmer(null)}>Non</button></>
            : <button className="btn btn-quiet btn-sm" disabled={!!occupe} onClick={() => setConfirmer("comptes")}>{occupe === "comptesSuppr" ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}Supprimer aussi les comptes de test</button>}
        </div>
        <p className="muted small" style={{ margin: 0 }}>Échanges = changements signalés, absences, renforts et demandes faits dans l’espace de test.</p>
      </div>

      {setGrillesTest && <HorairesTest grillesTest={grillesTest} setGrillesTest={setGrillesTest} />}
    </Panel>
  );
}
