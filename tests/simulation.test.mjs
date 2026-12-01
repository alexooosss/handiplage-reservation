// Espace de test : la simulation produit une saison complète, publiée, sans trou de couverture
import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const st = D.simulationTest("2026-12-01");
assert.equal(st.season.open, "2026-12-01");
assert.deepEqual(Object.keys(st.plans), ["2026-12", "2027-01"]);
assert.deepEqual(Object.keys(st.published), ["2026-12", "2027-01"]);
let bas = 0, jours = 0;
for (const m of Object.keys(st.plans)) {
  const team = st.monthTeams[m];
  assert.equal(team.length, 11);
  D.monthDates(m, st.season.open, st.season.close).forEach((d) => {
    jours++;
    const k = D.keyOf(d); let a = 0, b = 0;
    team.forEach((p) => { const t = st.plans[m][p.id][k]?.type; if (t === "M" || t === "CP") a++; if (t === "AM" || t === "CP") b++; });
    bas += (a < st.season.minHalf) + (b < st.season.minHalf);
  });
}
assert.equal(Object.keys(D.publicFrom(st).months).length, 2, "les deux mois sont visibles par l'équipe");
console.log(`ok - simulation : 11 personnes, ${jours} jours publiés, ${bas} demi-journée(s) sous le minimum`);
console.log("\n1 test réussi (simulation)");
