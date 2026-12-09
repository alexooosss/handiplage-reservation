// Lot 4 : classement des remplaçants pour un appel à renfort
import assert from "node:assert/strict";
const { candidatsRenfort, regles, emptyState, parseDate, keyOf, addDays, OT_ADD } = await import(new URL("../src/data.js", import.meta.url).href);
let n = 0; const t = (nom, f) => { f(); n++; console.log("ok -", nom); };
const R = regles(emptyState());
const juin = Array.from({ length: 30 }, (_, i) => parseDate(`2027-06-${String(i + 1).padStart(2, "0")}`));
const lundi = juin.find((d) => d.getDay() === 1 && d.getDate() > 7), J = (i) => keyOf(addDays(lundi, i));
const dk = J(3); // jeudi
const p = (id, extra = {}) => ({ id, first: id, last: "T", role: "agent", uid: "U" + id, ...extra });
const team = [p("deja"), p("repos"), p("matin"), p("malade"), p("charge"), p("ancien", { tags: ["ancien"] }), p("adm", { role: "adm" }), p("beaucoup")];
const plan = Object.fromEntries(team.map((a) => [a.id, {}]));
plan.deja[dk] = { type: "AM" };
plan.repos[dk] = { type: "R" };
plan.matin[dk] = { type: "M", ot: 0 };
plan.malade[dk] = { type: "MAL" };
plan.charge[dk] = { type: "R" }; [0, 1, 2, 4, 5].forEach((i) => { plan.charge[J(i)] = { type: "CP", ot: 0 }; }); // 5 coupés + 5h50 → plus de 48 h
plan.ancien[dk] = { type: "R" };
plan.adm[dk] = { type: "R" };
plan.beaucoup[dk] = { type: "R" }; [-7, -6, -5, -4, -3].forEach((i) => { plan.beaucoup[J(i)] = { type: "M", ot: 0 }; });
const conditions = [{ type: "tagMin", tag: "ancien", n: 1 }];
const c = candidatsRenfort({ team, plan, dates: juin, dk, demi: "AM", R, conditions });
const ids = c.map((x) => x.a.id);
t("écarté·es : déjà là, absent·e, administratif", () => {
  assert.ok(!ids.includes("deja") && !ids.includes("malade") && !ids.includes("adm"));
});
t("plus de 48 h dans la semaine : listé mais écarté, en dernier", () => {
  const ch = c.find((x) => x.a.id === "charge");
  assert.match(ch.ecarte, /48 h/);
  assert.equal(ids[ids.length - 1], "charge");
});
t("compétence manquante (« ancien ») en tête", () => { assert.equal(ids[0], "ancien"); });
t("au repos : vient l'après-midi ; le matin : passe en coupé (+4h05)", () => {
  assert.deepEqual(c.find((x) => x.a.id === "repos").nouvelle.type, "AM");
  const m = c.find((x) => x.a.id === "matin").nouvelle;
  assert.equal(m.type, "CP"); assert.equal(m.compHalf, "AM"); assert.ok(Math.abs(m.ot - OT_ADD) < 1e-6);
});
t("à égalité : le moins d'heures dans le mois d'abord", () => {
  assert.ok(ids.indexOf("repos") < ids.indexOf("beaucoup"));
});
console.log(`\n${n} tests réussis (renfort)`);
