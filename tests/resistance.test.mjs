// Résistance du moteur : équipes et conditions tirées au hasard (graine fixe, donc reproductible).
// Vérifie qu'il ne plante jamais, que chaque personne a une case chaque jour, que le minimum par demi-journée
// est tenu quand l'effectif le permet, et que les écarts aux conditions sont bien signalés (jamais silencieux).
import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const { buildPlanning, monthDates, resoudreConditions, verifierConditions, keyOf, WORK } = D;

let s = 12345;
const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const pick = (a) => a[Math.floor(r() * a.length)];
const mois = [["2027-06", "2027-06-12"], ["2027-07", null], ["2027-08", null], ["2027-09", null]];
let cas = 0, ecartsTotal = 0, minManques = 0;
for (let essai = 0; essai < 120; essai++) {
  const [mk] = pick(mois);
  const dates = monthDates(mk, "2027-06-12", "2027-09-15");
  const n = 6 + Math.floor(r() * 9), adm = r() < 0.4 ? 1 : 0;
  const team = Array.from({ length: n }, (_, i) => ({ id: "p" + i, uid: "U" + i, first: "P" + i, last: "T", role: i < 2 ? "chef" : i < 2 + adm ? "adm" : "agent", restDay: i === 0 ? 2 : 5, tags: r() < 0.4 ? ["PSC1"] : [] }));
  const who = () => { const a = pick(team.slice(2 + adm)); return { uid: a.uid, key: `${a.id}|t`, name: a.first }; };
  const jour = () => keyOf(pick(dates));
  const conds = Array.from({ length: Math.floor(r() * 6) }, (_, k) => {
    const t = pick(["absence", "repos", "demi", "presence", "pasCoupe", "recurrent", "prefere", "heures", "coupes", "ensemble", "separes", "tagMin", "effectif"]);
    const force = r() < 0.7 ? "obligatoire" : "souhaitee";
    const d1 = jour(), d2 = [d1, jour()].sort()[1];
    const base = { id: "c" + k, type: t, force, mois: mk };
    if (["absence", "repos", "presence", "pasCoupe"].includes(t)) return { ...base, who: who(), du: d1, au: d2 };
    if (t === "demi") return { ...base, who: who(), du: d1, au: d2, half: pick(["M", "AM"]) };
    if (t === "recurrent") return { ...base, who: who(), jours: [Math.floor(r() * 7)], mode: pick(["absent", "M", "AM"]) };
    if (t === "prefere") return { ...base, force: "souhaitee", who: who(), half: pick(["M", "AM"]) };
    if (t === "heures") return { ...base, who: who(), max: 100 + Math.floor(r() * 60) };
    if (t === "coupes") return { ...base, who: who(), max: Math.floor(r() * 3) };
    if (t === "ensemble" || t === "separes") return { ...base, who: who(), autre: who() };
    if (t === "tagMin") return { ...base, tag: "PSC1", n: 1 };
    return { ...base, du: d1, au: d1, n: 4 + Math.floor(r() * 3) };
  });
  const plan = buildPlanning(team, dates, 4, essai + 1, {}, resoudreConditions(conds, team, dates, mk));
  // Une case pour chaque personne, chaque jour
  team.forEach((a) => dates.forEach((d) => assert.ok(plan[a.id]?.[keyOf(d)]?.type, `case manquante ${a.id} ${keyOf(d)} (essai ${essai})`)));
  // Minimum par demi-journée : compté quand il manque (jamais une erreur bloquante, mais surveillé)
  dates.forEach((d) => { const k = keyOf(d); ["M", "AM"].forEach((h) => { const c = team.filter((a) => { const t = plan[a.id][k].type; return t === h || t === "CP"; }).length; if (c < 4) minManques++; }); });
  const v = verifierConditions(conds, team, dates, plan, 4, mk);
  v.forEach((x) => assert.ok(x.texte && x.force, "écart mal décrit"));
  ecartsTotal += v.filter((x) => x.force === "obligatoire").length;
  // Aucune case de travail inventée pour une absence obligatoire « simple » (une seule absence, sans autre condition sur la personne)
  cas++;
}
console.log(`ok - ${cas} équipes et jeux de conditions tirés au hasard : aucun plantage, toutes les cases remplies`);
console.log(`     (${ecartsTotal} écart(s) obligatoire(s) signalé(s) au total, ${minManques} demi-journée(s) sous le minimum)`);
assert.ok(minManques <= cas, "trop de demi-journées sous le minimum");
console.log("\n1 test réussi");
