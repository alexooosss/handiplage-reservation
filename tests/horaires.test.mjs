// Grilles horaires : horaires de l'équipe selon la période, mois clôturés figés
import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const { installerGrilles, figerHoraires, shiftDu, heuresCase, otCase, totalsFor, horairesDuMois, plagesDu, libelleCase, publicFrom, fromPublic, emptyState, parseDate, SHIFTS, OT_ADD } = D;
let n = 0; const t = (nom, f) => { f(); n++; console.log("ok -", nom); };
const proche = (a, b) => Math.abs(a - b) < 0.001;

const sept = { M: { debut: "08:50", fin: "13:00" }, AM: { debut: "13:00", fin: "17:00" }, CP: { debut: "08:50", fin: "17:00", pause_debut: "13:00", pause_fin: "14:00" } };
installerGrilles(
  [{ id: "ete", par_defaut: true, equipe: null }, { id: "sept", par_defaut: false, equipe: sept }],
  [{ grille_id: "sept", date_debut: "2027-09-01", date_fin: "2027-09-30", created_at: "2026-12-01" }],
);
figerHoraires([]);

t("sans grille : horaires de base", () => {
  assert.equal(shiftDu("M", "2027-07-10"), SHIFTS.M);
  assert.ok(proche(heuresCase({ type: "CP" }, "2027-07-10"), SHIFTS.CP.hours));
});
t("septembre : heures, libellé et présence de la grille", () => {
  const m = shiftDu("M", "2027-09-02");
  assert.ok(proche(m.hours, 4 + 10 / 60));
  assert.equal(m.time, "8h50 – 13h00");
  assert.deepEqual(m.present, [8, 9, 10, 11, 12]);
  const cp = shiftDu("CP", "2027-09-02");
  assert.ok(proche(cp.hours, 7 + 10 / 60));
  assert.ok(!cp.present.includes(13) && cp.present.includes(14) && cp.present.includes(16));
  assert.equal(libelleCase({ type: "AM" }, "2027-09-02"), "Après-midi (13h00 – 17h00)");
  assert.deepEqual(plagesDu("CP", "2027-09-02"), [["08:50", "13:00"], ["14:00", "17:00"]]);
});
t("un horaire absent de la grille garde la base (Administratif)", () => {
  assert.equal(shiftDu("AD", "2027-09-02"), SHIFTS.AD);
});
t("coupé de compensation : la part ajoutée suit la grille", () => {
  const c = { type: "CP", comp: true, compHalf: "AM", ot: OT_ADD };
  assert.ok(proche(otCase(c, "2027-07-10"), OT_ADD));
  assert.ok(proche(heuresCase(c, "2027-07-10"), SHIFTS.CP.hours));
  assert.ok(proche(heuresCase(c, "2027-09-02"), shiftDu("CP", "2027-09-02").hours), "coupé de septembre = 7h10");
});
t("totaux du mois : un jour d'été + un jour de septembre", () => {
  const a = { id: "x" }, plan = { x: { "2027-08-31": { type: "M" }, "2027-09-01": { type: "M" } } };
  const r = totalsFor(a, [parseDate("2027-08-31"), parseDate("2027-09-01")], plan);
  assert.ok(proche(r.base, SHIFTS.M.hours + 4 + 10 / 60));
});
t("clôture : horaires du mois figés dans l'archive", () => {
  const h = horairesDuMois("2027-09");
  assert.equal(Object.keys(h).length, 30);
  assert.equal(horairesDuMois("2027-07")["2027-07-01"], undefined);
});
t("mois clôturé : la grille changée ensuite ne touche plus ses heures", () => {
  figerHoraires([{ mk: "2027-09", horaires: horairesDuMois("2027-09") }, { mk: "2027-08" }]);
  installerGrilles([{ id: "ete", par_defaut: true, equipe: null }, { id: "sept", equipe: { M: { debut: "09:00", fin: "12:00" } } }],
    [{ grille_id: "sept", date_debut: "2027-08-01", date_fin: "2027-09-30", created_at: "2026-12-02" }]);
  assert.ok(proche(shiftDu("M", "2027-09-02").hours, 4 + 10 / 60), "septembre clôturé : 4h10");
  assert.equal(shiftDu("M", "2027-08-10"), SHIFTS.M, "août clôturé avant les grilles : base");
  figerHoraires([]);
  assert.ok(proche(shiftDu("M", "2027-09-02").hours, 3), "non clôturé : nouvelle grille");
});
t("version publiée : les horaires figés suivent", () => {
  const st = emptyState();
  st.season = { ...st.season };
  st.monthTeams["2027-09"] = [{ id: "x", first: "A", last: "B", role: "agent" }];
  st.archives = [{ mk: "2027-09", validatedAt: "01/10/2027", snapshot: { x: {} }, team: st.monthTeams["2027-09"], log: [], horaires: { "2027-09-02": sept } }];
  const back = fromPublic(publicFrom(st));
  assert.deepEqual(back.archives[0].horaires["2027-09-02"], sept);
});
console.log(`\n${n} tests réussis (horaires)`);
