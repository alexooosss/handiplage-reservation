import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const { merge3, publicFrom, fromPublic, monthState, monthEnded, findPerson, emptyState, loadState } = D;
let n = 0; const t = (nom, f) => { f(); n++; console.log("ok -", nom); };

// Fusion : deux responsables modifient des cases différentes
const base = { plans: { "2027-06": { a: { "2027-06-12": { type: "M", ot: 0 }, "2027-06-13": { type: "AM", ot: 0 } } } }, monthTeams: { "2027-06": [{ id: "a", first: "Léa" }, { id: "b", first: "Tom" }] }, journal: [] };
const clone = (x) => JSON.parse(JSON.stringify(x));
t("cases différentes : les deux modifications sont gardées", () => {
  const L = clone(base); L.plans["2027-06"].a["2027-06-12"].type = "CP";
  const R = clone(base); R.plans["2027-06"].a["2027-06-13"].type = "R";
  const m = merge3(base, L, R);
  assert.equal(m.plans["2027-06"].a["2027-06-12"].type, "CP");
  assert.equal(m.plans["2027-06"].a["2027-06-13"].type, "R");
});
t("même case : ma modification (la plus récente) l'emporte", () => {
  const L = clone(base); L.plans["2027-06"].a["2027-06-12"].type = "CP";
  const R = clone(base); R.plans["2027-06"].a["2027-06-12"].type = "IN";
  assert.equal(merge3(base, L, R).plans["2027-06"].a["2027-06-12"].type, "CP");
});
t("équipe : ajout ici + renommage là-bas", () => {
  const L = clone(base); L.monthTeams["2027-06"].push({ id: "c", first: "Zoé" });
  const R = clone(base); R.monthTeams["2027-06"][1].first = "Thomas";
  const m = merge3(base, L, R);
  assert.deepEqual(m.monthTeams["2027-06"].map((p) => p.first), ["Léa", "Thomas", "Zoé"]);
});
t("équipe : suppression ici, personne inchangée là-bas → supprimée", () => {
  const L = clone(base); L.monthTeams["2027-06"] = L.monthTeams["2027-06"].filter((p) => p.id !== "b");
  const R = clone(base); R.plans["2027-06"].a["2027-06-12"].ot = 1;
  const m = merge3(base, L, R);
  assert.deepEqual(m.monthTeams["2027-06"].map((p) => p.id), ["a"]);
  assert.equal(m.plans["2027-06"].a["2027-06-12"].ot, 1);
});
t("journal : les entrées des deux côtés sont gardées", () => {
  const L = clone(base); L.journal.push({ id: "j1", at: 1, text: "ici" });
  const R = clone(base); R.journal.push({ id: "j2", at: 2, text: "là" });
  assert.deepEqual(merge3(base, L, R).journal.map((j) => j.id).sort(), ["j1", "j2"]);
});

// Étapes et version publiée
const season = { open: "2027-06-12", close: "2027-09-15", minHalf: 4, minEffectif: 5 };
const st = { ...emptyState(), season,
  monthTeams: { "2027-06": [{ id: "a", uid: "U1", first: "Léa", last: "Roux", role: "agent", restDay: 2 }], "2027-07": [{ id: "x", first: "Léa", last: "Roux", role: "agent", restDay: 2 }] },
  plans: { "2027-06": { a: { "2027-06-12": { type: "M", ot: 0, half: "M", manual: true } } }, "2027-07": { x: { "2027-07-01": { type: "AM", ot: 0 } } } },
  published: { "2027-06": { at: "01/06/2027", by: "Resp" } },
  journal: [{ id: "j", at: 1, by: "Resp", mk: "2027-06", text: "Congé accepté. Motif : « rendez-vous médical »" }],
  badges: { secret: 1 } };
t("étapes des mois", () => {
  assert.equal(monthState(st, "2027-06"), "publie");
  assert.equal(monthState(st, "2027-07"), "brouillon");
  assert.equal(monthState(st, "2027-08"), "vide");
});
t("version publiée : seulement les mois publiés, sans journal ni badges ni brouillons", () => {
  const pub = publicFrom(st);
  assert.deepEqual(Object.keys(pub.months), ["2027-06"]);
  const txt = JSON.stringify(pub);
  assert.ok(!txt.includes("médical") && !txt.includes("secret") && !txt.includes("journal") && !txt.includes("manual"));
  assert.equal(pub.months["2027-06"].team[0].uid, "U1");
  const back = fromPublic(pub);
  assert.equal(monthState(back, "2027-06"), "publie");
  assert.equal(monthState(back, "2027-07"), "vide");
});
t("clôture : un mois clôturé apparaît comme tel dans la version publiée", () => {
  const st2 = { ...st, archives: [{ mk: "2027-06", validatedAt: "01/07/2027", snapshot: st.plans["2027-06"], team: st.monthTeams["2027-06"] }] };
  assert.equal(publicFrom(st2).months["2027-06"].status, "cloture");
  assert.equal(monthState(fromPublic(publicFrom(st2)), "2027-06"), "cloture");
});
t("clôture possible seulement après le dernier jour", () => {
  assert.equal(monthEnded("2027-06", season, "2027-06-30"), false);
  assert.equal(monthEnded("2027-06", season, "2027-07-01"), true);
  assert.equal(monthEnded("2027-09", season, "2027-09-16"), true);
});
t("personne retrouvée par son compte, même après correction du nom", () => {
  const team = [{ id: "a", uid: "U1", first: "Lea", last: "Rouxx" }, { id: "b", first: "Tom", last: "Ba" }];
  assert.equal(findPerson(team, "U1", "léa|roux").id, "a");
  assert.equal(findPerson(team, "U9", "tom|ba").id, "b");          // pas encore relié : par le nom
  assert.equal(findPerson(team, "U9", "lea|rouxx"), undefined);     // fiche reliée à un autre compte : jamais par le nom
});
t("anciennes données : published et journal ajoutés au chargement", () => {
  const s = loadState({ version: 2, season, monthTeams: {}, plans: {}, archives: [] });
  assert.deepEqual(s.published, {}); assert.deepEqual(s.journal, []);
});
console.log(`\n${n} tests réussis`);
