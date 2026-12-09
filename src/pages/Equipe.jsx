import React, { useState, useEffect } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Copy, KeyRound, Trash2, Unlink, UserPlus, Wand2 } from "lucide-react";
import { WD_FULL, pkey, newAgent, deM, monthName, accord } from "../data.js";
import { badgeStatus } from "./Badges.jsx";
import { PageHead, Panel, RoleDot } from "../ui.jsx";
import { AvatarCompte } from "./Trombinoscope.jsx";

// Étiquettes d'une personne (ancien, débutant…) : utilisées par les règles d'équipe des Conditions
function Etiquettes({ a, upd }) {
  const [txt, setTxt] = useState((a.tags || []).join(", "));
  useEffect(() => setTxt((a.tags || []).join(", ")), [a.tags]);
  const valider = () => { const tags = [...new Set(txt.split(",").map((t) => t.trim()).filter(Boolean))]; if (tags.join() !== (a.tags || []).join()) upd(a.id, { tags }); };
  return <input className="inline-input eq-tags" value={txt} placeholder="Étiquettes (ex. ancien)" aria-label={`Étiquettes de ${a.first || "cette personne"}`} title="Séparées par des virgules (ex. ancien, débutant)" onChange={(e) => setTxt(e.target.value)} onBlur={valider} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}

export default function Equipe({ team, setTeam, mk, mName, months, season, plan, generate, generateAll, copyPrev, badges, setPage, say, comptes, state, regles }) {
  const contratCommun = regles?.contrat ?? 35;
  // Comptes : une fiche est reliée à un compte (dossier de recrutement validé) par son identifiant fixe.
  // Corriger l'orthographe d'un nom ne coupe donc plus l'accès de la personne à son planning.
  const accounts = comptes;
  const compteDe = (a) => (a.uid && accounts ? accounts.find((c) => c.uid === a.uid) : null);
  const libres = accounts ? accounts.filter((c) => !team.some((a) => a.uid === c.uid)) : [];
  const upd = (id, patch) => setTeam((t) => t.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const chefs = team.filter((a) => a.role === "chef");
  const noAccount = accounts ? team.filter((a) => !a.uid) : [];
  const sameRest = chefs.length === 2 && chefs[0].restDay === chefs[1].restDay;
  const checks = [
    [chefs.length === 2 ? "ok" : "danger", chefs.length === 2 ? "2 chef·fes d’équipe" : accord(chefs.length, `${chefs.length} chef·fe(s) d’équipe : il en faut 2`)],
    [sameRest ? "warn" : "ok", sameRest ? "Les 2 chef·fes ont le même jour de repos" : `Repos des chef·fes : ${chefs.map((c) => `${c.first} le ${WD_FULL[c.restDay]}`).join(", ")}`],
    [team.filter((a) => a.role === "agent").length >= 6 ? "ok" : "warn", `${team.filter((a) => a.role === "agent").length} handiplagistes, ${team.filter((a) => a.role === "adm").length} administratif`],
    [team.some((a) => !a.first || !a.last) ? "danger" : "ok", team.some((a) => !a.first || !a.last) ? "Une personne n’a pas de prénom ou de nom" : "Tous les noms sont renseignés (planning, comptes et badges)"],
    ...(accounts ? [[noAccount.length ? "warn" : "ok", noAccount.length ? accord(noAccount.length, `${noAccount.length} personne(s) sans compte`) + ` : ne verront pas leur planning (à inviter depuis Recrutement)` : "Chaque personne a son compte"]] : []),
  ];
  const Ico = { ok: CheckCircle2, warn: AlertTriangle, danger: AlertCircle };
  const idx = months.indexOf(mk);

  return (
    <>
      <PageHead title={`Équipe ${deM(mName)}`} sub={`Chaque mois a sa propre équipe. Les noms saisis ici alimentent le planning et les badges ; chaque fiche est reliée au compte de la personne (colonne Compte).`}>
        {idx > 0 && <button className="btn btn-ghost btn-sm" onClick={copyPrev}><Copy size={15} />Copier l’équipe {months[idx - 1] && deM(monthName(months[idx - 1]))}</button>}
        <button className="btn btn-ghost btn-sm" onClick={() => setTeam((t) => [...t, newAgent()])}><UserPlus size={15} />Ajouter une personne</button>
      </PageHead>

      <div className="eq-page">
        <Panel title={`${team.length} ${team.length > 1 ? "personnes" : "personne"}`} right={<span className="muted small">Les modifications s’appliquent à {mName.toLowerCase()} uniquement</span>} flush>
          <div style={{ overflowX: "auto" }}>
            <table className="data m-team">
              <thead><tr><th>Personne · étiquettes</th><th>Fonction · repos</th><th title="Heures par semaine prévues au contrat (heures sup au-delà)">Contrat</th><th>Compte</th><th>Badge</th><th className="r"><span className="sr">Actions</span></th></tr></thead>
              <tbody>
                {team.map((a) => {
                  const acc = compteDe(a); const bs = badgeStatus(a, badges);
                  return (
                    <tr key={a.id} id={`eq-${a.id}`}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <AvatarCompte a={a} uid={a.uid} size={28} />
                          <RoleDot role={a.role} />
                          <input className="inline-input" value={a.first} placeholder="Prénom" aria-label="Prénom" onChange={(e) => upd(a.id, { first: e.target.value })} style={{ width: 92, flex: "none" }} />
                          <input className="inline-input" value={a.last.toUpperCase()} placeholder="NOM" aria-label="Nom" onChange={(e) => upd(a.id, { last: e.target.value })} style={{ width: 120, flex: "none" }} />
                        </div>
                        <Etiquettes a={a} upd={upd} />
                      </td>
                      <td>
                        <div className="eq-fonction">
                        <select className="select" value={a.role} onChange={(e) => upd(a.id, { role: e.target.value })} aria-label="Fonction">
                          <option value="agent">Handiplagiste</option><option value="chef">Chef·fe d’équipe</option><option value="adm">Administratif</option>
                        </select>
                        {a.role === "chef" ? (
                          <select className="select" value={a.restDay} onChange={(e) => upd(a.id, { restDay: +e.target.value })} aria-label="Jour de repos">
                            {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{WD_FULL[d]}</option>)}
                          </select>
                        ) : <span className="muted small eq-repos">Repos : {a.role === "adm" ? "mer. et jeu." : "tous les 6 j"}</span>}
                        </div>
                      </td>
                      <td>
                        <span className="contrat-cell"><input className="inline-input num" type="number" min={10} max={48} step={0.5} key={a.contrat ?? "commun"} defaultValue={a.contrat ?? ""} placeholder={String(contratCommun)} aria-label={`Contrat de ${a.first || "cette personne"} (heures par semaine)`}
                          onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); const ok = v && v >= 10 && v <= 48 ? v : null; if (ok !== (a.contrat ?? null)) upd(a.id, { contrat: ok }); if (v && !ok) say("Contrat entre 10 h et 48 h par semaine : valeur commune gardée."); }} style={{ width: 58 }} /><span className="muted small">h</span></span>
                      </td>
                      <td>{accounts === null ? <span className="muted small">…</span>
                        : acc ? <span className="compte-lie"><span className="chip ok eq-mail" title={`Se connecte avec : ${acc.email}`}><KeyRound size={12} /><span>{acc.email}</span></span><button className="icon-btn" title="Délier ce compte" aria-label={`Délier le compte de ${a.first}`} onClick={() => upd(a.id, { uid: null })}><Unlink size={14} /></button></span>
                        : a.uid ? <span className="chip neutral" title="Compte relié (dossier non visible)"><KeyRound size={12} />relié</span>
                        : <select className="select compte-select" value="" aria-label={`Relier ${a.first || "cette personne"} à un compte`}
                            onChange={(e) => { if (e.target.value === "__inviter") { setPage("recrutement"); return; } const c = accounts.find((x) => x.uid === e.target.value); if (c) { upd(a.id, { uid: c.uid }); say(`${a.first || "La fiche"} est reliée au compte ${c.email}.`); } }}>
                            <option value="">Aucun compte : relier…</option>
                            {libres.map((c) => <option key={c.uid} value={c.uid}>{c.name} · {c.email}</option>)}
                            <option value="__inviter">Inviter depuis Recrutement…</option>
                          </select>}</td>
                      <td><button className="btn btn-quiet btn-sm" style={{ padding: 0 }} onClick={() => setPage("badges")}>{bs === "ok" ? <span className="chip ok">à jour</span> : bs === "outdated" ? <span className="chip warn">à réimprimer</span> : <span className="chip magenta">à créer</span>}</button></td>
                      <td className="r"><button className="icon-btn" aria-label={`Retirer ${a.first}`} onClick={() => { const before = team; setTeam((t) => t.filter((x) => x.id !== a.id)); say(`${a.first} ${a.last.toUpperCase()} retiré·e de l’équipe ${deM(mName)}.`, () => setTeam(before)); }}><Trash2 size={16} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
        <div className="eq-cotes">
          <Panel title="Avant de générer" flush>
            <div className="panel-body" style={{ paddingTop: 10, paddingBottom: 10, gap: 0 }}>
              {checks.map(([k, t], i) => { const I = Ico[k]; return <div key={i} className={`check ${k}`}><I size={17} />{t}</div>; })}
            </div>
            <div className="panel-body" style={{ borderTop: "1px solid var(--line)", gap: 8 }}>
              {(state === "vide" || state === "brouillon") && <button className="btn btn-primary" onClick={generate}><Wand2 size={17} />{plan ? "Régénérer" : "Générer"} {mName.toLowerCase()}</button>}
              {state === "publie" && <p className="hint" style={{ marginTop: 0 }}>{mName} est publié : il se modifie case par case dans Planning.</p>}
              <button className="btn btn-ghost" onClick={generateAll}>Générer les brouillons de la saison</button>
              <p className="hint">Régénérer un brouillon remplace ses modifications faites à la main (une confirmation est demandée). Les mois publiés et clôturés ne sont jamais régénérés. Dates de saison et minimums : <button className="btn btn-quiet btn-sm" style={{ padding: 0 }} onClick={() => setPage("reglages")}>Réglages</button>.</p>
            </div>
          </Panel>

          <Panel title="Règles de génération">
            <ul className="rules">
              <li>Matin et après-midi équilibrés, au moins <b>{season.minHalf}</b> personnes de chaque côté.</li>
              <li>Handiplagistes : un repos tous les 6 jours, décalé entre personnes. Chef·fes : repos fixe. Administratif : repos mercredi et jeudi.</li>
              <li>Coupure de 48 h : <span className="mark v">v</span> matin la veille d’un repos, <span className="mark l">l</span> après-midi le lendemain.</li>
              <li>2 à 3 coupés par mois et par personne (handiplagistes et chef·fes), sur des jours neutres.</li>
              <li>Les 2 chef·fes ne sont jamais seul·es sur la même demi-journée (coupé + demi-journée possible).</li>
              <li>Si une plage tombe sous le minimum, une personne passe en <b>coupé de compensation</b> (heures sup réparties, un peu plus pour les chef·fes).</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
