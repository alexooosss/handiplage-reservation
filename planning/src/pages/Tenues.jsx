import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Printer, Plus, Trash2, AlertTriangle, Loader2, FileDown, Shirt, Users, ClipboardList } from "lucide-react";
import { supabase } from "../supabase.js";
import { Panel } from "../ui.jsx";

// Commande des tenues (Recrutement › Commande des tenues).
//   Articles : liste réglable (nom, quantité par personne, sorte de taille, actif). Les 4 articles d'origine
//              (t-shirts, shorts, casquettes ou bobs, chaussures) gardent leurs colonnes dans « recrues ».
//   Commande : par article et par taille, total calculé + ajustement (réserve, stock) = à commander.
//   Détail par personne : tailles modifiables à la main ; personnes ajoutées à la main (responsables, remplaçants…).
const TAILLES = { vetement: ["S", "M", "L", "XL", "XXL"], tete: ["S/M", "L/XL"], pointure: Array.from({ length: 10 }, (_, i) => String(36 + i)), aucune: [] };
const SORTES = { vetement: "Taille de vêtement", tete: "Tour de tête", pointure: "Pointure", aucune: "Sans taille" };
const COLONNE = { tshirt: "tshirt_taille", short: "short_taille", tete: "tour_tete", chaussures: "pointure" };
// Tailles proposées pour un article (réglables) ; sinon la liste par défaut de sa sorte de taille
const tailles = (a) => (a.tailles && a.tailles.length ? a.tailles : TAILLES[a.taille]);
// « xs, S , 3xl » → ["XS", "S", "3XL"] (sans doublon)
const lireTailles = (texte) => [...new Set(String(texte || "").split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean).map((t) => (/^[a-z0-9/ -]+$/i.test(t) ? t.toUpperCase() : t)))].slice(0, 30);
const nomComplet = (p) => `${p.prenom || ""} ${(p.nom || "").toUpperCase()}`.trim() || "Sans nom";

// Taille d'une personne pour un article (recrue : colonne d'origine ou champ « tenues » ; personne ajoutée : « tailles »)
function tailleDe(p, a) {
  if (p.manuel) return p.tailles?.[a.id] ?? "";
  if (a.cle) { const v = p[COLONNE[a.cle]]; return v == null ? "" : String(v); }
  return p.tenues?.[a.id] ?? "";
}
// Répartition des t-shirts coton / anti-UV
function tshirts(p) {
  const c = p.manuel ? p.tailles?.tshirt_coton : p.tshirt_coton, u = p.manuel ? p.tailles?.tshirt_antiuv : p.tshirt_antiuv;
  return { coton: c == null ? null : Number(c), antiuv: u == null ? null : Number(u) };
}

export default function Tenues({ recrues, saison, say, peutModifier = true, recharger }) {
  const [articles, setArticles] = useState(null);
  const [personnes, setPersonnes] = useState([]);
  const [ajust, setAjust] = useState({});
  const [erreur, setErreur] = useState("");
  const [nouveau, setNouveau] = useState({ nom: "", quantite: 1, taille: "vetement" });
  const [pers, setPers] = useState({ prenom: "", nom: "", fonction: "" });

  const charger = useCallback(async () => {
    const [a, p, j] = await Promise.all([
      supabase.from("tenues_articles").select("*").order("ordre").order("created_at"),
      supabase.from("tenues_personnes").select("*").eq("saison", saison).order("created_at"),
      supabase.from("tenues_ajustements").select("*").eq("saison", saison),
    ]);
    if (a.error) { setErreur("La commande des tenues réglable apparaîtra une fois la migration « demandes lot 4 » lancée dans Supabase."); setArticles([]); return; }
    setErreur(""); setArticles(a.data || []); setPersonnes((p.data || []).map((x) => ({ ...x, manuel: true })));
    setAjust(Object.fromEntries((j.data || []).map((x) => [`${x.article_id}|${x.taille}|${x.variante}`, x.delta])));
  }, [saison]);
  useEffect(() => { charger(); }, [charger]);

  const actifs = (articles || []).filter((a) => a.actif);
  const tous = useMemo(() => [...recrues.map((r) => ({ ...r, manuel: false })), ...personnes], [recrues, personnes]);

  // Commande : une ligne par article × taille (× sorte pour les t-shirts)
  const commande = useMemo(() => actifs.map((a) => {
    const lignes = {};
    const ajoute = (taille, variante, n) => { const k = `${taille}|${variante}`; lignes[k] = lignes[k] || { taille, variante, n: 0 }; lignes[k].n += n; };
    tous.forEach((p) => {
      const t = a.taille === "aucune" ? "" : tailleDe(p, a);
      if (a.taille !== "aucune" && !t) return;
      if (a.cle === "tshirt") {
        const r = tshirts(p);
        if (r.coton == null && r.antiuv == null) ajoute(t, "à répartir", a.quantite);
        else { if (r.coton) ajoute(t, "Coton", r.coton); if (r.antiuv) ajoute(t, "Anti-UV", r.antiuv); }
      } else ajoute(t, "", a.quantite);
    });
    // Tailles connues même sans personne (pour pouvoir y mettre un ajustement)
    (tailles(a).length ? tailles(a) : [""]).forEach((t) => (a.cle === "tshirt" ? ["Coton", "Anti-UV"] : [""]).forEach((v) => {
      const k = `${t}|${v}`; if (!lignes[k] && ajust[`${a.id}|${t}|${v}`]) lignes[k] = { taille: t, variante: v, n: 0 };
    }));
    const ordreT = tailles(a);
    const liste = Object.values(lignes).sort((x, y) => ordreT.indexOf(x.taille) - ordreT.indexOf(y.taille) || x.variante.localeCompare(y.variante));
    return { a, liste };
  }), [actifs, tous, ajust]);

  const manquants = tous.filter((p) => actifs.some((a) => a.taille !== "aucune" && !tailleDe(p, a)));

  // ── Enregistrements ──
  const majArticle = async (a, patch) => {
    const r = await supabase.from("tenues_articles").update(patch).eq("id", a.id);
    if (r.error) { say?.("Non enregistré : " + r.error.message); return; }
    setArticles((l) => l.map((x) => (x.id === a.id ? { ...x, ...patch } : x)));
  };
  const ajouterArticle = async () => {
    if (!nouveau.nom.trim()) return;
    const ordre = Math.max(0, ...(articles || []).map((a) => a.ordre)) + 1;
    const r = await supabase.from("tenues_articles").insert({ nom: nouveau.nom.trim(), quantite: Number(nouveau.quantite) || 1, taille: nouveau.taille, tailles: TAILLES[nouveau.taille], ordre });
    if (r.error) { say?.("Article non ajouté : " + r.error.message); return; }
    say?.(`« ${nouveau.nom.trim()} » ajouté : le dossier des recrues demandera la taille.`);
    setNouveau({ nom: "", quantite: 1, taille: "vetement" }); charger();
  };
  const supprimerArticle = async (a) => {
    if (!confirm(`Supprimer l'article « ${a.nom} » ? Les tailles déjà indiquées pour cet article ne seront plus utilisées.`)) return;
    const r = await supabase.from("tenues_articles").delete().eq("id", a.id);
    if (r.error) { say?.("Non supprimé : " + r.error.message); return; }
    charger();
  };
  const majAjust = async (a, taille, variante, valeur) => {
    const delta = Number(valeur) || 0, k = `${a.id}|${taille}|${variante}`;
    setAjust((x) => ({ ...x, [k]: delta }));
    const r = await supabase.from("tenues_ajustements").upsert({ saison, article_id: a.id, taille, variante, delta });
    if (r.error) say?.("Ajustement non enregistré : " + r.error.message);
  };
  const majTaille = async (p, a, valeur) => {
    if (p.manuel) {
      const tailles = { ...(p.tailles || {}), [a.id]: valeur };
      const r = await supabase.from("tenues_personnes").update({ tailles }).eq("id", p.id);
      if (r.error) { say?.("Non enregistré : " + r.error.message); return; }
      setPersonnes((l) => l.map((x) => (x.id === p.id ? { ...x, tailles } : x)));
      return;
    }
    const patch = a.cle ? { [COLONNE[a.cle]]: valeur === "" ? null : valeur } : { tenues: { ...(p.tenues || {}), [a.id]: valeur } };
    const r = await supabase.from("recrues").update(patch).eq("id", p.id);
    if (r.error) { say?.("Non enregistré : " + r.error.message); return; }
    recharger?.();
  };
  const majTshirts = async (p, champ, valeur) => {
    const v = valeur === "" ? null : Math.max(0, Math.min(20, Number(valeur)));
    if (p.manuel) {
      const tailles = { ...(p.tailles || {}), [champ]: v };
      await supabase.from("tenues_personnes").update({ tailles }).eq("id", p.id);
      setPersonnes((l) => l.map((x) => (x.id === p.id ? { ...x, tailles } : x)));
      return;
    }
    const r = await supabase.from("recrues").update({ [champ]: v }).eq("id", p.id);
    if (r.error) { say?.("Non enregistré : " + r.error.message); return; }
    recharger?.();
  };
  const ajouterPersonne = async () => {
    if (!pers.prenom.trim() && !pers.nom.trim()) return;
    const r = await supabase.from("tenues_personnes").insert({ saison, prenom: pers.prenom.trim(), nom: pers.nom.trim(), fonction: pers.fonction.trim() });
    if (r.error) { say?.("Personne non ajoutée : " + r.error.message); return; }
    setPers({ prenom: "", nom: "", fonction: "" }); charger();
  };
  const retirerPersonne = async (p) => {
    if (!confirm(`Retirer ${nomComplet(p)} de la commande ?`)) return;
    await supabase.from("tenues_personnes").delete().eq("id", p.id); charger();
  };
  const exporter = () => {
    const cel = (v) => { const t = String(v ?? ""); return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const lignes = ["Article;Taille;Sorte;Calculé;Ajustement;À commander"];
    commande.forEach(({ a, liste }) => liste.forEach((l) => {
      const d = ajust[`${a.id}|${l.taille}|${l.variante}`] || 0;
      lignes.push([a.nom, l.taille || "—", l.variante, l.n, d, Math.max(0, l.n + d)].map(cel).join(";"));
    }));
    const x = document.createElement("a");
    x.href = URL.createObjectURL(new Blob(["﻿" + lignes.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    x.download = `commande-tenues-${saison}.csv`; document.body.appendChild(x); x.click(); x.remove();
  };

  if (articles === null) return <div className="panel empty-state"><Loader2 size={24} className="spin" /><p>Chargement…</p></div>;
  if (erreur) return <div className="note warn"><AlertTriangle size={16} /><span>{erreur}</span></div>;

  const selTaille = (p, a) => (
    <select className="select ten-sel" value={tailleDe(p, a)} disabled={!peutModifier} aria-label={`${a.nom} : taille de ${nomComplet(p)}`} onChange={(e) => majTaille(p, a, e.target.value)}>
      <option value="">—</option>{[...tailles(a), ...(tailleDe(p, a) && !tailles(a).includes(tailleDe(p, a)) ? [tailleDe(p, a)] : [])].map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="rec-tenues-tete">
        <p className="muted">{tous.length} personne{tous.length > 1 ? "s" : ""} dans la commande {saison} ({recrues.length} recrue{recrues.length > 1 ? "s" : ""}{personnes.length ? `, ${personnes.length} ajoutée${personnes.length > 1 ? "s" : ""} à la main` : ""}).</p>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={exporter}><FileDown size={15} />Exporter la commande (Excel)</button>
          <button className="btn btn-ghost btn-sm" onClick={() => window.print()}><Printer size={15} />Imprimer</button>
        </div>
      </div>
      {manquants.length > 0 && <div className="note warn"><AlertTriangle size={16} /><span>Tailles pas encore indiquées : {manquants.map(nomComplet).join(", ")}.</span></div>}

      <Panel title={<><ClipboardList size={16} style={{ verticalAlign: -3 }} /> Commande {saison}</>} flush>
        <div className="ten-commande">
          {commande.map(({ a, liste }) => {
            const total = liste.reduce((s, l) => s + Math.max(0, l.n + (ajust[`${a.id}|${l.taille}|${l.variante}`] || 0)), 0);
            return (
              <section key={a.id} className="ten-bloc">
                <h3>{a.nom} <span className="muted small">· {a.quantite} par personne · {total} à commander</span></h3>
                {liste.length === 0 ? <p className="muted small" style={{ margin: 0 }}>Aucune taille indiquée pour l'instant.</p> : (
                  <table className="data ten-table">
                    <thead><tr><th>{a.taille === "aucune" ? "" : SORTES[a.taille]}</th>{a.cle === "tshirt" && <th>Sorte</th>}<th className="r">Calculé</th><th className="r">Ajustement</th><th className="r">À commander</th></tr></thead>
                    <tbody>{liste.map((l) => {
                      const d = ajust[`${a.id}|${l.taille}|${l.variante}`] || 0;
                      return (
                        <tr key={l.taille + l.variante}>
                          <td><b>{l.taille || "Toutes tailles"}</b></td>
                          {a.cle === "tshirt" && <td>{l.variante === "à répartir" ? <span className="chip warn">à répartir</span> : l.variante}</td>}
                          <td className="r num">{l.n}</td>
                          <td className="r"><input type="number" className="input ten-ajust" defaultValue={d || ""} placeholder="0" disabled={!peutModifier}
                            aria-label={`Ajustement ${a.nom} ${l.taille} ${l.variante}`} title="Ex. +3 de réserve, −2 déjà en stock" onBlur={(e) => Number(e.target.value || 0) !== d && majAjust(a, l.taille, l.variante, e.target.value)} /></td>
                          <td className="r num"><b>{Math.max(0, l.n + d)}</b></td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                )}
              </section>
            );
          })}
        </div>
      </Panel>

      <Panel title={<><Users size={16} style={{ verticalAlign: -3 }} /> Détail par personne</>} flush>
        <div style={{ overflowX: "auto" }}>
          <table className="data ten-detail">
            <thead><tr><th>Personne</th>{actifs.filter((a) => a.taille !== "aucune").map((a) => <th key={a.id}>{a.nom}</th>)}{actifs.some((a) => a.cle === "tshirt") && <th>T-shirts coton / anti-UV</th>}<th></th></tr></thead>
            <tbody>{tous.map((p) => {
              const ts = tshirts(p), aT = actifs.find((a) => a.cle === "tshirt");
              const somme = (ts.coton || 0) + (ts.antiuv || 0);
              return (
                <tr key={(p.manuel ? "m" : "r") + p.id}>
                  <td>{nomComplet(p)}{p.manuel ? <span className="muted small"> · {p.fonction || "ajouté·e à la main"}</span> : null}</td>
                  {actifs.filter((a) => a.taille !== "aucune").map((a) => <td key={a.id}>{selTaille(p, a)}</td>)}
                  {aT && <td><span className="ten-ts">
                    <input type="number" className="input ten-n" min="0" max="20" defaultValue={ts.coton ?? ""} disabled={!peutModifier} aria-label={`T-shirts coton de ${nomComplet(p)}`} onBlur={(e) => majTshirts(p, "tshirt_coton", e.target.value)} />
                    <span aria-hidden="true">/</span>
                    <input type="number" className="input ten-n" min="0" max="20" defaultValue={ts.antiuv ?? ""} disabled={!peutModifier} aria-label={`T-shirts anti-UV de ${nomComplet(p)}`} onBlur={(e) => majTshirts(p, "tshirt_antiuv", e.target.value)} />
                    {(ts.coton != null || ts.antiuv != null) && somme !== aT.quantite && <span className="chip warn" title={`Total attendu : ${aT.quantite}`}>{somme}/{aT.quantite}</span>}
                  </span></td>}
                  <td>{p.manuel && peutModifier && <button className="icon-btn" aria-label={`Retirer ${nomComplet(p)}`} onClick={() => retirerPersonne(p)}><Trash2 size={15} /></button>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        {peutModifier && <div className="ten-ajout panel-body">
          <span className="field-label">Ajouter une personne à la commande <span className="muted small">(responsable, remplaçant·e, stagiaire…)</span></span>
          <div className="ten-ajout-ligne">
            <input className="input" placeholder="Prénom" value={pers.prenom} onChange={(e) => setPers({ ...pers, prenom: e.target.value })} aria-label="Prénom" />
            <input className="input" placeholder="Nom" value={pers.nom} onChange={(e) => setPers({ ...pers, nom: e.target.value })} aria-label="Nom" />
            <input className="input" placeholder="Fonction (facultatif)" value={pers.fonction} onChange={(e) => setPers({ ...pers, fonction: e.target.value })} aria-label="Fonction" />
            <button className="btn btn-ghost btn-sm" onClick={ajouterPersonne}><Plus size={15} />Ajouter</button>
          </div>
        </div>}
      </Panel>

      <Panel title={<><Shirt size={16} style={{ verticalAlign: -3 }} /> Articles commandés</>} flush>
        <div className="panel-body" style={{ gap: 10 }}>
          <p className="hint" style={{ margin: 0 }}>La liste change d'une saison à l'autre : ajoutez, renommez ou retirez des articles, et réglez les tailles proposées (séparées par des virgules, dans l'ordre voulu). Le dossier des recrues propose exactement ces tailles.</p>
          <table className="data ten-articles">
            <thead><tr><th>Article</th><th className="r">Par personne</th><th>Sorte de taille</th><th>Tailles proposées</th><th>Actif</th><th></th></tr></thead>
            <tbody>{(articles || []).map((a) => (
              <tr key={a.id} className={a.actif ? "" : "inactif"}>
                <td><input className="input" defaultValue={a.nom} disabled={!peutModifier} aria-label="Nom de l'article" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== a.nom && majArticle(a, { nom: e.target.value.trim() })} /></td>
                <td className="r"><input type="number" className="input ten-n" min="1" max="20" defaultValue={a.quantite} disabled={!peutModifier} aria-label={`Quantité de ${a.nom} par personne`} onBlur={(e) => Number(e.target.value) !== a.quantite && Number(e.target.value) >= 1 && majArticle(a, { quantite: Number(e.target.value) })} /></td>
                <td>{a.cle ? <span className="muted">{SORTES[a.taille]}</span> : (
                  <select className="select" value={a.taille} disabled={!peutModifier} aria-label={`Sorte de taille de ${a.nom}`} onChange={(e) => majArticle(a, { taille: e.target.value, tailles: TAILLES[e.target.value] })}>
                    {Object.entries(SORTES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>)}</td>
                <td>{a.taille === "aucune" ? <span className="muted small">—</span> : (
                  <input className="input ten-tailles" key={tailles(a).join(",")} defaultValue={tailles(a).join(", ")} disabled={!peutModifier}
                    aria-label={`Tailles proposées pour ${a.nom}, séparées par des virgules`} title="Séparées par des virgules, dans l'ordre voulu (ex. XS, S, M, L, XL, XXL, 3XL)"
                    onBlur={(e) => { const l = lireTailles(e.target.value); if (!l.length) { e.target.value = tailles(a).join(", "); return; } if (l.join(",") !== tailles(a).join(",")) majArticle(a, { tailles: l }); }} />)}</td>
                <td><input type="checkbox" checked={a.actif} disabled={!peutModifier} aria-label={`${a.nom} actif cette saison`} onChange={(e) => majArticle(a, { actif: e.target.checked })} /></td>
                <td>{!a.cle && peutModifier && <button className="icon-btn" aria-label={`Supprimer ${a.nom}`} onClick={() => supprimerArticle(a)}><Trash2 size={15} /></button>}</td>
              </tr>
            ))}</tbody>
          </table>
          {peutModifier && <div className="ten-ajout-ligne">
            <input className="input" placeholder="Nouvel article (ex. coupe-vent)" value={nouveau.nom} onChange={(e) => setNouveau({ ...nouveau, nom: e.target.value })} aria-label="Nom du nouvel article" />
            <input type="number" className="input ten-n" min="1" max="20" value={nouveau.quantite} onChange={(e) => setNouveau({ ...nouveau, quantite: e.target.value })} aria-label="Quantité par personne" />
            <select className="select" value={nouveau.taille} onChange={(e) => setNouveau({ ...nouveau, taille: e.target.value })} aria-label="Sorte de taille">
              {Object.entries(SORTES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button className="btn btn-ghost btn-sm" onClick={ajouterArticle}><Plus size={15} />Ajouter l'article</button>
          </div>}
        </div>
      </Panel>
    </div>
  );
}
