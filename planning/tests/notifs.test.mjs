// Lot 4 : changements d'un mois publié à signaler aux handiplagistes
import assert from "node:assert/strict";
const { changementsPublies, libelleCase, emptyState } = await import(new URL("../src/data.js", import.meta.url).href);
let n = 0; const t = (nom, f) => { f(); n++; console.log("ok -", nom); };
const clone = (x) => JSON.parse(JSON.stringify(x));
const base = { ...emptyState(), published: { "2027-06": { at: "x" } },
  monthTeams: { "2027-06": [{ id: "a", first: "Léa", last: "Martin", uid: "U1" }, { id: "b", first: "Tom", last: "Durand" }] },
  plans: { "2027-06": { a: { "2027-06-14": { type: "M", ot: 0 }, "2027-06-15": { type: "R" } }, b: { "2027-06-14": { type: "AM", ot: 0 } } } } };

t("libellés lisibles", () => {
  assert.equal(libelleCase({ type: "M" }), "Matin (7h20 – 13h10)");
  assert.equal(libelleCase({ type: "AM", ot: 1 }), "Après-midi (13h10 – 19h00) + 1h sup");
  assert.equal(libelleCase(undefined), "Repos hebdo");
});
t("changement d'une personne reliée à un compte : signalé avec avant / après", () => {
  const apres = clone(base); apres.plans["2027-06"].a["2027-06-14"] = { type: "AM", ot: 0 };
  const ch = changementsPublies(base, apres);
  assert.equal(ch.length, 1);
  assert.deepEqual({ ...ch[0] }, { uid: "U1", nom: "Léa MARTIN", mk: "2027-06", dk: "2027-06-14", jour: "Lundi 14 juin", avant: "Matin (7h20 – 13h10)", apres: "Après-midi (13h10 – 19h00)" });
});
t("personne sans compte, brouillon, mois clôturé : rien", () => {
  const sansCompte = clone(base); sansCompte.plans["2027-06"].b["2027-06-14"] = { type: "M", ot: 0 };
  assert.equal(changementsPublies(base, sansCompte).length, 0);
  const brouillon = clone(base); brouillon.published = {}; const b2 = clone(brouillon); b2.plans["2027-06"].a["2027-06-14"] = { type: "AM" };
  assert.equal(changementsPublies(brouillon, b2).length, 0);
  const clos = clone(base); clos.plans["2027-06"].a["2027-06-14"] = { type: "AM" }; clos.archives = [{ mk: "2027-06", snapshot: {} }];
  assert.equal(changementsPublies(base, clos).length, 0);
});
t("publication d'un mois : pas un changement (rien de signalé)", () => {
  const avant = clone(base); avant.published = {};
  assert.equal(changementsPublies(avant, base).length, 0);
});
t("seulement les heures sup changent : signalé", () => {
  const apres = clone(base); apres.plans["2027-06"].a["2027-06-14"] = { type: "M", ot: 2 };
  assert.equal(changementsPublies(base, apres)[0].apres, "Matin (7h20 – 13h10) + 2h sup");
});
t("republication entre deux enregistrements (dépublier, régénérer, publier) : rien de signalé", () => {
  const avant = clone(base); avant.published["2027-06"].ts = 1;
  const apres = clone(base); apres.published["2027-06"].ts = 2; apres.plans["2027-06"].a["2027-06-14"] = { type: "AM" };
  assert.equal(changementsPublies(avant, apres).length, 0);
  const meme = clone(apres); meme.published["2027-06"].ts = 1;
  assert.equal(changementsPublies(avant, meme).length, 1);
});
console.log(`\n${n} tests réussis (changements signalés)`);
