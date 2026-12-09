// Conditions de génération : chaque type est respecté par le moteur (sur plusieurs tirages),
// et verifierConditions signale ce qui ne l'est pas.
import assert from "node:assert/strict";
const D = await import(new URL("../src/data.js", import.meta.url).href);
const { buildPlanning, monthDates, resoudreConditions, verifierConditions, keyOf, totalsFor } = D;

const mk = "2027-07", dates = monthDates(mk, "2027-06-12", "2027-09-15");
const team = Array.from({ length: 10 }, (_, i) => ({ id: "p" + i, uid: "U" + i, first: "P" + i, last: "T", role: i < 2 ? "chef" : "agent", restDay: i === 0 ? 2 : 5, tags: i % 4 === 0 ? ["PSC1"] : [] }));
const who = (i) => ({ uid: "U" + i, key: `p${i}|t`, name: "P" + i });
const generer = (conds, seed) => buildPlanning(team, dates, 4, seed, {}, resoudreConditions(conds, team, dates, mk));
const verif = (conds, plan) => verifierConditions(conds, team, dates, plan, 4, mk).filter((v) => v.force === "obligatoire");
let n = 0;
const t = (nom, conds, check) => {
  for (const seed of [1, 7, 42, 123, 2027]) {
    const plan = generer(conds, seed);
    const v = verif(conds, plan);
    assert.deepEqual(v, [], `${nom} (tirage ${seed}) : ${v.map((x) => x.texte).join(" ; ")}`);
    if (check) check(plan, seed);
  }
  n++; console.log("ok -", nom);
};
const typ = (plan, i, dk) => plan["p" + i][dk].type;

t("absence sur une période", [{ id: "c1", type: "absence", force: "obligatoire", who: who(3), du: "2027-07-10", au: "2027-07-14" }],
  (pl) => ["2027-07-10", "2027-07-12", "2027-07-14"].forEach((dk) => assert.ok(["IN", "R"].includes(typ(pl, 3, dk)))));
t("présence obligatoire un jour donné", [{ id: "c2", type: "presence", force: "obligatoire", who: who(4), du: "2027-07-20", au: "2027-07-20" }]);
t("présence obligatoire de plusieurs personnes", [3, 4, 5, 6].map((i) => ({ id: "c" + i, type: "presence", force: "obligatoire", who: who(i), du: "2027-07-08", au: "2027-07-09" })));
t("seulement le matin", [{ id: "c3", type: "demi", force: "obligatoire", who: who(5), half: "M", du: "2027-07-01", au: "2027-07-31" }]);
t("pas de coupé sur le mois", [{ id: "c4", type: "pasCoupe", force: "obligatoire", who: who(6) }],
  (pl) => dates.forEach((d) => assert.notEqual(typ(pl, 6, keyOf(d)), "CP")));
t("disponibilité chaque semaine (absent le mercredi)", [{ id: "c5", type: "recurrent", force: "obligatoire", who: who(7), jours: [3], mode: "absent" }]);
t("effectif renforcé un jour d'événement", [{ id: "c6", type: "effectif", force: "obligatoire", du: "2027-07-14", au: "2027-07-14", n: 6 }]);
t("jamais ensemble", [{ id: "c7", type: "separes", force: "obligatoire", who: who(2), autre: who(3) }]);
t("ensemble (binôme)", [{ id: "c8", type: "ensemble", force: "obligatoire", who: who(8), autre: who(9) }]);
t("règle d'équipe : un PSC1 par demi-journée", [{ id: "c9", type: "tagMin", force: "obligatoire", tag: "PSC1", n: 1 }]);
t("coupés : au plus 1", [{ id: "c10", type: "coupes", force: "obligatoire", who: who(2), max: 1 }]);
// Plusieurs conditions à la fois : celles qui sont tenables le sont ; quand des conditions se gênent,
// le planning est quand même produit et les jours impossibles sont signalés (quelques jours au plus)
{
  const conds = [
  { id: "a", type: "absence", force: "obligatoire", who: who(3), du: "2027-07-05", au: "2027-07-07" },
  { id: "b", type: "demi", force: "obligatoire", who: who(4), half: "AM", du: "2027-07-15", au: "2027-07-20" },
  { id: "c", type: "pasCoupe", force: "obligatoire", who: who(5) },
  { id: "d", type: "separes", force: "obligatoire", who: who(6), autre: who(7) },
  { id: "e", type: "effectif", force: "obligatoire", du: "2027-07-14", au: "2027-07-14", n: 5 },
  ];
  for (const seed of [1, 7, 42, 123, 2027]) {
    const v = verif(conds, generer(conds, seed));
    assert.ok(v.every((x) => x.id === "d" && x.jours.length <= 3), `tirage ${seed} : ${v.map((x) => x.texte).join(" ; ")}`);
  }
  n++; console.log("ok - plusieurs conditions à la fois (jours impossibles signalés)");
}

// Souhaits : accordés quand l'effectif le permet (jamais au prix du minimum)
{
  const conds = [{ id: "s", type: "absence", force: "souhaitee", who: who(3), du: "2027-07-10", au: "2027-07-10" }];
  const plan = generer(conds, 1);
  assert.ok(["IN", "R"].includes(typ(plan, 3, "2027-07-10")));
  n++; console.log("ok - absence souhaitée accordée quand l'effectif le permet");
}
// Vérification : une retouche à la main qui casse une condition est signalée
{
  const conds = [{ id: "x", type: "absence", force: "obligatoire", who: who(3), du: "2027-07-10", au: "2027-07-10" }];
  const plan = generer(conds, 1);
  plan.p3["2027-07-10"] = { type: "M", ot: 0 };
  const v = verif(conds, plan);
  assert.equal(v.length, 1); assert.match(v[0].texte, /travaille alors que absent/);
  n++; console.log("ok - retouche contraire signalée");
}
// Condition sur une personne absente de l'équipe du mois : signalée, sans planter
{
  const conds = [{ id: "y", type: "absence", force: "obligatoire", mois: mk, who: { uid: "INCONNU", key: "x|y", name: "Inconnu" }, du: "2027-07-10", au: "2027-07-10" }];
  const plan = generer(conds, 1);
  assert.match(verifierConditions(conds, team, dates, plan, 4, mk)[0].texte, /pas dans l’équipe/);
  n++; console.log("ok - personne hors de l'équipe signalée");
}
// Heures : le total reste dans la limite
{
  const conds = [{ id: "h", type: "heures", force: "obligatoire", who: who(2), max: 150 }];
  for (const seed of [1, 7, 42]) assert.ok(totalsFor(team[2], dates, generer(conds, seed)).total <= 150.01);
  n++; console.log("ok - heures maximum respectées");
}
console.log(`\n${n} tests réussis`);

// Sécurité : une demande préalable ne peut pas viser une autre personne, changer sa force ni son type
{
  const c = D.conditionDepuisSouhait({ id: "x", type: "absence", mois: "2027-06", de_uid: "U1", de_pkey: "a|b", de_nom: "A B", motif: "",
    params: { du: "2027-06-20", au: "2027-06-22", who: { uid: "AUTRE" }, force: "souhaitee", type: "effectif", n: 99, mois: null } }, null);
  assert.equal(c.who.uid, "U1"); assert.equal(c.force, "obligatoire"); assert.equal(c.type, "absence"); assert.equal(c.n, undefined); assert.equal(c.mois, "2027-06");
  assert.equal(c.du, "2027-06-20"); assert.equal(c.au, "2027-06-22");
  console.log("ok - demande préalable : paramètres filtrés");
}
