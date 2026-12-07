// Grilles horaires en « journée entière » (septembre) : horaire Journée, minimum de la grille, génération
import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const { installerGrilles, figerHoraires, buildPlanning, simulationTest, monthDates, keyOf, shiftDu, estJournee, minDuJour, horairesDuJour, totalsFor, candidatsRenfort, regles } = D;
let n = 0; const t = (nom, f) => { f(); n++; console.log("ok -", nom); };
const proche = (a, b) => Math.abs(a - b) < 0.001;

const journee = { mode: "journee", min: 4, J: { debut: "09:00", fin: "17:00", pause_debut: "12:30", pause_fin: "13:30" }, AD: { debut: "08:30", fin: "17:00", pause_debut: "12:00", pause_fin: "13:30" } };
installerGrilles([{ id: "ete", par_defaut: true, equipe: null }, { id: "sept", equipe: journee }],
  [{ grille_id: "sept", date_debut: "2027-09-01", date_fin: "2027-09-15", created_at: "2026-12-07" }]);
figerHoraires([]);

const st = simulationTest("2027-08-20");
const team = st.monthTeams["2027-09"];
const ds = monthDates("2027-09", st.season.open, st.season.close);
const plan = buildPlanning(team, ds, 4, 7);

t("jours en journée : seulement Journée ou repos pour les handiplagistes", () => {
  assert.ok(estJournee("2027-09-03") && !estJournee("2027-08-31"));
  ds.filter((d) => estJournee(keyOf(d))).forEach((d) => team.filter((a) => a.role !== "adm").forEach((a) => {
    const ty = plan[a.id][keyOf(d)]?.type;
    assert.ok(!["M", "AM", "CP"].includes(ty), `${a.id} ${keyOf(d)} : ${ty}`);
  }));
});
t("minimum de la grille tenu chaque jour en journée", () => {
  ds.filter((d) => estJournee(keyOf(d))).forEach((d) => {
    const nJ = team.filter((a) => plan[a.id][keyOf(d)]?.type === "J").length;
    assert.ok(nJ >= 4, `${keyOf(d)} : ${nJ}`);
  });
  assert.equal(minDuJour("2027-09-03", 4), 4);
  assert.deepEqual(horairesDuJour("2027-09-03"), ["J", "AD"]);
  assert.deepEqual(horairesDuJour("2027-08-31"), ["M", "AM", "CP", "AD"]);
});
t("après la période : demi-journées habituelles", () => {
  const apres = ds.filter((d) => keyOf(d) > "2027-09-15");
  assert.ok(apres.some((d) => team.some((a) => ["M", "AM"].includes(plan[a.id][keyOf(d)]?.type))));
  assert.ok(apres.every((d) => team.every((a) => plan[a.id][keyOf(d)]?.type !== "J")));
});
t("heures d'une journée : celles de la grille (7 h)", () => {
  assert.ok(proche(shiftDu("J", "2027-09-03").hours, 7));
  assert.equal(shiftDu("J", "2027-09-03").time, "9h00 – 17h00");
  const a = { id: "x" };
  assert.ok(proche(totalsFor(a, [D.parseDate("2027-09-03")], { x: { "2027-09-03": { type: "J" } } }).base, 7));
});
t("les journées sont réparties dans l'équipe", () => {
  const nb = team.filter((a) => a.role !== "adm").map((a) => ds.filter((d) => plan[a.id][keyOf(d)]?.type === "J").length);
  assert.ok(Math.max(...nb) - Math.min(...nb) <= 4, nb.join(","));
});
t("renfort un jour en journée : la personne au repos vient en Journée", () => {
  const dk = "2027-09-06", repos = team.find((a) => a.role !== "adm" && plan[a.id][dk]?.type === "R");
  const c = candidatsRenfort({ team, plan, dates: ds, dk, demi: "M", R: regles(null) }).find((x) => x.a.id === repos.id);
  assert.equal(c?.nouvelle.type, "J");
});
console.log(`\n${n} tests réussis (journée)`);
