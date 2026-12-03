// tests/test-recrutement.js — règles du dossier de recrutement (js/recrutement.js)
'use strict';
const assert = require('assert');
const { libelleMois, formationPsc1, documentsDemandes, verifierDossier, verifierTshirts } = require('../js/recrutement.js');

// Mois du contrat
assert.strictEqual(libelleMois(['2026-07', '2026-06']), 'juin et juillet 2026');
assert.strictEqual(libelleMois(['2026-06', '2026-07', '2026-08']), 'juin, juillet et août 2026');
assert.strictEqual(libelleMois([]), '');
console.log('✓ libelleMois');

// PSC1 : recyclage si moins de 2 ans, formation initiale sinon ou sans PSC1
const ref = '2026-04-10T12:00:00';
assert.strictEqual(formationPsc1(false, null, ref), 'initiale');
assert.strictEqual(formationPsc1(true, '2025-06-01', ref), 'recyclage');
assert.strictEqual(formationPsc1(true, '2024-04-10', ref), 'recyclage', 'exactement 2 ans : encore recyclage');
assert.strictEqual(formationPsc1(true, '2023-12-01', ref), 'initiale');
assert.strictEqual(formationPsc1(true, null, ref), null, 'date pas encore saisie');
console.log('✓ formationPsc1');

// Documents demandés : PSC1 seulement si la personne l'a
assert.ok(!documentsDemandes(false).some((d) => d.type === 'psc1'));
assert.ok(documentsDemandes(true).some((d) => d.type === 'psc1'));
assert.strictEqual(documentsDemandes(false).length, 7);
console.log('✓ documentsDemandes');

// T-shirts : 5 au total
assert.deepStrictEqual(verifierTshirts(3, 2, true), []);
assert.strictEqual(verifierTshirts(3, 3, true).length, 1);
assert.strictEqual(verifierTshirts(null, null, false).length, 0, 'enregistrement partiel : vide accepté');
assert.strictEqual(verifierTshirts(null, null, true).length, 1, 'envoi : obligatoire');
assert.strictEqual(verifierTshirts(5, null, false).length, 1, 'un seul nombre : incomplet');
console.log('✓ verifierTshirts');

// Dossier complet
const complet = {
  prenom: 'Marie', nom: 'Dupont', date_naissance: '2004-05-02', telephone: '0600000000', adresse: '1 rue X', code_postal: '06600', ville: 'Antibes',
  urgence_nom: 'Paul Dupont', urgence_lien: 'père', urgence_tel: '0611111111', tshirt_taille: 'M', short_taille: 'M',
  tshirt_coton: 3, tshirt_antiuv: 2, tour_tete: 'S/M', pointure: 39, psc1_possede: false, psc1_date: null,
};
const tousDocs = documentsDemandes(false).map((d) => ({ type: d.type, statut: 'a_verifier' }));
assert.deepStrictEqual(verifierDossier(complet, tousDocs), [], 'dossier complet sans PSC1');

// PSC1 déclaré : date et document demandés
const avecPsc1 = verifierDossier({ ...complet, psc1_possede: true }, tousDocs).map((e) => e.champ);
assert.deepStrictEqual(avecPsc1, ['psc1_date', 'doc-psc1']);

// Un document refusé ne compte pas : il faut en redéposer un
const refuse = tousDocs.map((d) => (d.type === 'rib' ? { ...d, statut: 'refuse' } : d));
assert.deepStrictEqual(verifierDossier(complet, refuse).map((e) => e.champ), ['doc-rib']);

// Messages : phrases complètes qui disent quoi faire
verifierDossier({}, []).forEach((e) => assert.ok(/^[A-ZÉ]/.test(e.msg) && /\.$/.test(e.msg), 'message mal formé : ' + e.msg));
console.log('✓ verifierDossier');

// Tenue réglable (Planning › Recrutement › Commande des tenues)
assert.deepStrictEqual(verifierTshirts(2, 1, true, 3), [], "3 t-shirts : 2 + 1");
assert.strictEqual(verifierTshirts(3, 2, true, 3).length, 1, "3 t-shirts : 5 refusé");
{
  const base = { prenom: "A", nom: "B", date_naissance: "2000-01-01", telephone: "06", adresse: "x", code_postal: "06600", ville: "Antibes", urgence_nom: "C", urgence_lien: "mère", urgence_tel: "06", psc1_possede: false };
  const articles = [
    { cle: "tshirt", nom: "T-shirts", quantite: 5, taille: "vetement", actif: false },
    { cle: "short", nom: "Shorts de bain", quantite: 3, taille: "vetement", actif: true },
    { cle: "tete", nom: "Casquettes ou bobs", quantite: 2, taille: "tete", actif: true },
    { cle: "chaussures", nom: "Chaussures de plage", quantite: 1, taille: "pointure", actif: true },
    { id: "A1", cle: null, nom: "Coupe-vent", quantite: 1, taille: "vetement", actif: true },
  ];
  const champs = (d) => verifierDossier(d, [], articles).map((e) => e.champ);
  const c = champs({ ...base, short_taille: "M", tour_tete: "S/M", pointure: 40 });
  assert.ok(!c.includes("tshirt_taille") && !c.includes("tshirts"), "article désactivé : pas demandé");
  assert.ok(c.includes("art-A1"), "article ajouté : taille demandée");
  assert.ok(!champs({ ...base, short_taille: "M", tour_tete: "S/M", pointure: 40, tenues: { A1: "L" } }).includes("art-A1"), "article ajouté rempli");
}
console.log("✓ tenue réglable");

console.log('✓ test-recrutement.js OK');
