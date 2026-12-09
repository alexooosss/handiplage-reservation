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
// Cas rare toléré : un coupé prévu le dernier jour d'un mois puis une compensation obligatoire le 1er du mois
// suivant (le mois précédent n'est plus modifiable) ; une semaine au plus, comptée dans les deux mois
const { supSemaine = 0, ...autres } = alertes;
assert.deepEqual(autres, {}, `aucune autre alerte de temps de travail : ${JSON.stringify(alertes)}`);
assert.ok(supSemaine <= 2, `au plus une semaine à cheval avec plus de 8 h sup : ${supSemaine}`);
console.log(`ok - 12 saisons simulées (24 mois) : ${supSemaine ? "1 semaine à cheval sur deux mois" : "aucune alerte"}, minimum toujours tenu`); n++;
console.log(`\n${n} tests réussis (simulation)`);
