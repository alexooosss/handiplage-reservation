import React, { useState } from "react";
import { FlaskConical, Wand2, UserPlus, Trash2, LogOut, Loader2, AlertTriangle } from "lucide-react";
import { Panel, Field } from "../ui.jsx";

const CLE_BASE = "planning-test-adresse";

/* Réglages › Espace de test : un second planning, à part, pour essayer sans risque (formation, tests) */
export default function EspaceTest({ espaceTest, changerEspace, creerSimulation, creerComptesTest, nettoyerTest, monthTeams = {}, plans = {} }) {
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
    </Panel>
  );
}
