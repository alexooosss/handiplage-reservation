// Lot 4 : types d'absence, heures sup au-delà du contrat, seuils d'alerte
import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const { bilanTemps, regles, definirAbsences, totalsFor, heuresCase, SHIFTS, OFF, OFF_ACTIFS, OT_ADD, keyOf, addDays, parseDate, emptyState, publicFrom, fromPublic, cellulesParPersonne, alertesEquipe } = D;
let n = 0; const t = (nom, f) => { f(); n++; console.log("ok -", nom); };
const proche = (a, b, m = "") => assert.ok(Math.abs(a - b) < 0.02, `${m} ${a} ≠ ${b}`);

// Un lundi de juin 2027 et les jours du mois
const juin = Array.from({ length: 30 }, (_, i) => parseDate(`2027-06-${String(i + 1).padStart(2, "0")}`));
const lundi = juin.find((d) => d.getDay() === 1 && d.getDate() > 7);
const jour = (i) => keyOf(addDays(lundi, i));
const R = regles(emptyState());

t("réglages par défaut : 7 types, seuils et 35 h", () => {
  assert.deepEqual(R.absences.map((x) => x.code), ["R", "RC", "IN", "MAL", "ANJ", "FOR", "CG"]);
  assert.equal(R.contrat, 35);
  assert.deepEqual(R.seuils, { jour: 10, semaine: 48, supSemaine: 8, supMois: 25, coupesMois: 6, affilee: 6 });
});

t("5 coupés dans la semaine : 14h35 sup, attribuées au jeudi et au vendredi, alertes 48 h et 8 h sup", () => {
  const cells = Object.fromEntries([0, 1, 2, 3, 4].map((i) => [jour(i), { type: "CP", ot: 0 }]));
  const b = bilanTemps({ id: "a" }, juin, cells, R);
  const sem = b.semaines.find((s) => s.lundi === keyOf(lundi));
  proche(sem.heures, 5 * SHIFTS.CP.hours);
  proche(sem.sup, 5 * SHIFTS.CP.hours - 35);
  const parJour = sem.jours.map((j) => j.sup);
  assert.equal(parJour[0] + parJour[1] + parJour[2], 0);
  assert.ok(parJour[3] > 0 && parJour[4] > 0);
  assert.equal(b.ajoutees, 0, "aucune demi-journée ajoutée");
  assert.ok(b.alertes.some((x) => x.type === "semaine"));
  assert.ok(b.alertes.some((x) => x.type === "supSemaine"));
  assert.ok(!b.alertes.some((x) => x.type === "jour"), "9 h 55 reste sous 10 h");
});

t("demi-journée complétée en coupé : repérée en « ajoutées », sans heures sup si la semaine reste sous 35 h", () => {
  const cells = { [jour(0)]: { type: "CP", comp: true, compHalf: "AM", ot: OT_ADD }, [jour(1)]: { type: "M", ot: 0 } };
  const b = bilanTemps({ id: "a" }, juin, cells, R);
  proche(b.ajoutees, OT_ADD);
  assert.equal(b.supMois, 0);
  proche(heuresCase(cells[jour(0)]), SHIFTS.CP.hours, "même durée qu'un coupé");
});

t("contrat personnel (30 h) : heures sup au-delà de 30 h", () => {
  const cells = Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [jour(i), { type: "M", ot: 0 }]));
  const b = bilanTemps({ id: "a", contrat: 30 }, juin, cells, R);
  proche(b.semaines.find((s) => s.lundi === keyOf(lundi)).sup, 6 * SHIFTS.M.hours - 30);
  assert.equal(b.contrat, 30);
});

t("semaine à cheval sur deux mois : les jours de mai comptent", () => {
  const premierJuin = juin[0]; // mardi 1er juin 2027
  const lun = addDays(premierJuin, -((premierJuin.getDay() + 6) % 7));
  assert.ok(lun < premierJuin, "la semaine commence en mai");
  const cells = {};
  for (let i = 0; i < 6; i++) cells[keyOf(addDays(lun, i))] = { type: "CP", ot: 0 };
  const b = bilanTemps({ id: "a" }, juin, cells, R);
  const sem = b.semaines.find((s) => s.lundi === keyOf(lun));
  proche(sem.heures, 6 * SHIFTS.CP.hours);
  // Les heures sup des jours de mai ne sont pas comptées dans juin
  const supMai = sem.jours.filter((j) => !j.dansMois).reduce((s, j) => s + j.sup, 0);
  proche(b.supMois, sem.sup - supMai);
});

t("7 jours travaillés d'affilée : alerte (seuil 6), une seule fois par série", () => {
  const cells = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [jour(i), { type: "M", ot: 0 }]));
  const b = bilanTemps({ id: "a" }, juin, cells, R);
  const al = b.alertes.filter((x) => x.type === "affilee");
  assert.equal(al.length, 1);
  assert.equal(al[0].dk, jour(6));
});

t("plus de 6 coupés dans le mois : alerte", () => {
  const cells = Object.fromEntries([0, 2, 4, 7, 9, 11, 14].map((i) => [jour(i), { type: "CP", ot: 0 }]));
  assert.ok(bilanTemps({ id: "a" }, juin, cells, R).alertes.some((x) => x.type === "coupesMois"));
});

t("formation : 7 h comptées ; maladie : comptée à part, 0 h", () => {
  definirAbsences(R.absences);
  const plan = { a: { [jour(0)]: { type: "FOR" }, [jour(1)]: { type: "MAL" }, [jour(2)]: { type: "M", ot: 0 } } };
  const tt = totalsFor({ id: "a" }, juin, plan);
  assert.equal(tt.autres, 7);
  assert.deepEqual(tt.parType, { FOR: 1, MAL: 1 });
  proche(tt.total, 7 + SHIFTS.M.hours);
});

t("type ajouté et type retiré des menus : toujours lisible, absent des menus", () => {
  const st = { regles: { absences: [{ code: "MAL", label: "Arrêt maladie", actif: false }, { code: "EVT", label: "Événement familial", compte: true, heures: 5, actif: true }] } };
  const r = regles(st);
  definirAbsences(r.absences);
  assert.equal(SHIFTS.MAL.label, "Arrêt maladie");
  assert.ok(OFF.includes("MAL") && !OFF_ACTIFS.includes("MAL"));
  assert.ok(OFF_ACTIFS.includes("EVT"));
  assert.equal(heuresCase({ type: "EVT" }), 5);
  // R, RC et IN restent actifs (utilisés par la génération), même si on tente de les retirer
  const r2 = regles({ regles: { absences: [{ code: "R", actif: false, label: "Repos" }] } });
  assert.equal(r2.absences.find((x) => x.code === "R").actif, true);
  definirAbsences(R.absences);
});

t("version publiée : les agents reçoivent les types d'absence et le contrat personnel", () => {
  const st = { ...emptyState(), regles: { absences: [{ code: "EVT", label: "Événement familial", actif: true }] },
    monthTeams: { "2027-06": [{ id: "a", first: "Léa", last: "Martin", role: "agent", contrat: 30 }] },
    plans: { "2027-06": { a: { [jour(0)]: { type: "EVT" } } } }, published: { "2027-06": { at: "x" } } };
  const pub = fromPublic(JSON.parse(JSON.stringify(publicFrom(st))));
  assert.ok(regles(pub).absences.some((x) => x.code === "EVT"));
  assert.equal(pub.monthTeams["2027-06"][0].contrat, 30);
});

t("alertes d'équipe : cases de toute la saison, par personne", () => {
  const st = { plans: { "2027-06": { a: Object.fromEntries([0, 1, 2, 3, 4].map((i) => [jour(i), { type: "CP", ot: 0 }])), b: { [jour(0)]: { type: "M", ot: 0 } } } }, archives: [] };
  const al = alertesEquipe([{ id: "a", first: "A" }, { id: "b", first: "B" }], juin, cellulesParPersonne(st), R);
  assert.ok(al.length >= 2 && al.every((x) => x.a.id === "a"));
});

t("export paie : décompte (sup au-delà du contrat, une colonne par type) et détail par jour", () => {
  definirAbsences(R.absences);
  const team = [{ id: "a", first: "Léa", last: "Martin", role: "agent" }];
  const plan = { a: { ...Object.fromEntries([0, 1, 2, 3, 4].map((i) => [jour(i), { type: "CP", ot: 0 }])), [jour(5)]: { type: "MAL" } } };
  const [head, ligne] = D.lignesDecompte(team, juin, plan, { a: plan.a }, R);
  const col = (nom) => ligne[head.indexOf(nom)];
  assert.equal(col("Contrat (h/semaine)"), "35");
  assert.equal(col("dont heures sup (au-delà du contrat)"), String(Math.round((5 * SHIFTS.CP.hours - 35) * 100) / 100).replace(".", ","));
  assert.equal(col("Maladie (jours)"), 1);
  assert.equal(col("Coupés"), 5);
  const det = D.lignesDetail(team, juin, plan, { a: plan.a }, R);
  assert.equal(det.length - 1, juin.length, "une ligne par jour du mois");
  const jeudi = det.find((l) => l[2] === jour(3).split("-").reverse().join("/"));
  assert.equal(jeudi[4], "Coupé");
  assert.notEqual(jeudi[7], "0", "le jeudi porte des heures sup");
});

console.log(`\n${n} tests réussis (temps de travail)`);
