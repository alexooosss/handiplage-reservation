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

console.log('✓ test-recrutement.js OK');
