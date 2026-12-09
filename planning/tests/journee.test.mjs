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
// Règles propres aux mois en journée entière (réglées dans la grille)
t("semaine type : jours travaillés et repos d'affilée", () => {
  assert.deepEqual(D.semaineJournee(4, 2), [true, true, false, false, true, true, false]);
  assert.deepEqual(D.semaineJournee(5, 2), [true, true, true, true, true, false, false]);
  assert.deepEqual(D.semaineJournee(4, 3), [true, true, true, true, false, false, false]);
  assert.deepEqual(D.semaineJournee(7, 2), Array(7).fill(true));
});
t("génération en journée : N journées par semaine, repos groupés, un·e chef·fe par jour, absences et présences", () => {
  installerGrilles([{ id: "ete", par_defaut: true, equipe: null }, { id: "sept", equipe: { ...journee, jours_semaine: 4, repos_suite: 2 } }],
    [{ grille_id: "sept", date_debut: "2027-09-01", date_fin: "2027-09-28", created_at: "x" }]);
  assert.deepEqual({ ...D.reglesJournee("2027-09-03") }, { jours: 4, repos: 2, min: 4 });
  const ag = team.filter((a) => a.role === "agent"), qui = (a) => ({ uid: a.uid || null, key: D.pkey(a), name: a.first });
  const conds = [
    { id: "a", type: "absence", force: "obligatoire", who: qui(ag[0]), du: "2027-09-06", au: "2027-09-08", mois: "2027-09" },
    { id: "p", type: "presence", force: "obligatoire", who: qui(ag[1]), du: "2027-09-10", au: "2027-09-12", mois: "2027-09" },
  ];
  const Rc = D.resoudreConditions(conds, team, ds, "2027-09");
  for (let s = 1; s <= 6; s++) {
    const p = buildPlanning(team, ds, 4, s, {}, Rc);
    const jrs = ds.map(keyOf).filter((k) => k <= "2027-09-28");
    // 4 semaines complètes (1 → 28 septembre) : 16 journées pour chacun, sauf absences et présences demandées
    team.filter((a) => a.role !== "adm" && a !== ag[0] && a !== ag[1]).forEach((a) => {
      assert.equal(jrs.filter((k) => p[a.id][k].type === "J").length, 16, `${a.first} graine ${s}`);
      // Jamais un repos isolé suivi d'un autre bloc plus long que 2
      let run = 0; jrs.forEach((k) => { run = p[a.id][k].type === "R" ? run + 1 : 0; assert.ok(run <= 2, `${a.first} ${k}`); });
    });
    jrs.forEach((k) => assert.ok(team.some((a) => a.role === "chef" && p[a.id][k].type === "J"), `chef ${k} graine ${s}`));
    ["2027-09-06", "2027-09-07", "2027-09-08"].forEach((k) => assert.equal(p[ag[0].id][k].type, "IN"));
    ["2027-09-10", "2027-09-11", "2027-09-12"].forEach((k) => assert.equal(p[ag[1].id][k].type, "J"));
    assert.equal(D.verifierConditions(conds, team, ds, p, 4, "2027-09").length, 0);
  }
});
t("journées réparties de façon égale d'un jour à l'autre (écart d'une personne au plus)", () => {
  for (const [j, r] of [[4, 2], [5, 2], [3, 2]]) {
    installerGrilles([{ id: "ete", par_defaut: true, equipe: null }, { id: "sept", equipe: { ...journee, jours_semaine: j, repos_suite: r } }],
      [{ grille_id: "sept", date_debut: "2027-09-01", date_fin: "2027-09-30", created_at: "x" }]);
    const p = buildPlanning(team, ds, 4, 5);
    const n = ds.map((d) => team.filter((a) => p[a.id][keyOf(d)].type === "J").length);
    assert.ok(Math.max(...n) - Math.min(...n) <= 1, j + "/" + r + " : " + n.join(" "));
  }
});
t("espace de test : ses propres horaires, transmis à la version publiée", () => {
  const gt = [{ id: "t1", nom: "Test", du: "2027-09-01", au: "2027-09-30", equipe: { mode: "journee", min: 3, jours_semaine: 4, repos_suite: 2, J: { debut: "09:00", fin: "17:00" } }, cree: "x" }];
  D.installerGrillesTest(gt);
  assert.ok(estJournee("2027-09-10") && !estJournee("2027-10-01"));
  assert.equal(D.reglesJournee("2027-09-10").jours, 4);
  const st = { ...D.simulationTest("2027-08-20"), grillesTest: gt };
  assert.deepEqual(D.fromPublic(D.publicFrom(st)).grillesTest, gt);
  D.installerGrillesTest([]);
  assert.ok(!estJournee("2027-09-10"));
});
console.log(`\n${n} tests réussis (journée)`);
