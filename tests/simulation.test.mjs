// Espace de test et générateur : saisons simulées complètes, publiées, sans trou de couverture
// et sans alerte de temps de travail (un coupé par semaine au plus, rythme de repos continu d'un mois à l'autre)
import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const R = D.regles(D.emptyState());
let n = 0;
const st0 = D.simulationTest("2026-12-01");
assert.deepEqual(Object.keys(st0.plans), ["2026-12", "2027-01"]);
assert.deepEqual(Object.keys(st0.published), ["2026-12", "2027-01"]);
assert.equal(Object.keys(D.publicFrom(st0).months).length, 2, "les deux mois sont visibles par l'équipe");
console.log("ok - simulation : 11 personnes, 2 mois publiés"); n++;

const alertes = {}; let bas = 0;
for (let i = 0; i < 12; i++) {
  const st = D.simulationTest(D.keyOf(D.addDays(D.parseDate("2027-05-01"), i * 9)));
  const cells = D.cellulesParPersonne(st);
  for (const m of Object.keys(st.plans)) {
    const ds = D.monthDates(m, st.season.open, st.season.close), team = st.monthTeams[m];
    assert.equal(team.length, 11);
    D.alertesEquipe(team, ds, cells, R).forEach((x) => { alertes[x.type] = (alertes[x.type] || 0) + 1; });
    ds.forEach((d) => { const k = D.keyOf(d); let a = 0, b = 0; team.forEach((p) => { const t = st.plans[m][p.id][k]?.type; if (t === "M" || t === "CP") a++; if (t === "AM" || t === "CP") b++; }); bas += (a < 4) + (b < 4); });
  }
}
assert.equal(bas, 0, "aucune demi-journée sous le minimum");
assert.deepEqual(alertes, {}, `aucune alerte de temps de travail : ${JSON.stringify(alertes)}`);
console.log("ok - 12 saisons simulées (24 mois) : aucune alerte, minimum toujours tenu"); n++;
console.log(`\n${n} tests réussis (simulation)`);
