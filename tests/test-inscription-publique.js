// tests/test-inscription-publique.js
'use strict';
const assert = require('assert');

// On teste le vrai code du formulaire (les fonctions qui touchent à la page ne sont pas appelées ici)
const { validatePublicForm, validerChampsInscription } = require('../js/inscription-publique.js');

// Données minimales valides
const valid = {
  nom: 'DUPONT', prenom: 'Marie',
  dobJ: '15', dobM: '3', dobY: '1958',
  telephone: '06 00 00 00 00',
  mail: 'marie@test.fr', mail2: 'marie@test.fr',
  contact: ['mail'],
  adresse: '12 rue de la Plage', cp: '06600', ville: 'Antibes', pays: 'France',
  urgNom: 'Pierre Dupont', urgTel: '06 11 22 33 44',
  accomp: ['aucun'],
  at: ['aucun'],
  gilet: 'oui',
  rgpd: true, sante: true, ccas: 'accepte', reglement: true,
  signature: 'Marie DUPONT',
};

const champs = (data) => validerChampsInscription(data).map(e => e.champ);

// Test 1 : formulaire valide → aucune erreur
const e1 = validatePublicForm(valid);
assert.strictEqual(e1.length, 0, 'Formulaire valide attendu : ' + JSON.stringify(e1));
console.log('✓ Formulaire valide → 0 erreurs');

// Test 2 : nom manquant → erreur rattachée au champ « nom »
assert.deepStrictEqual(champs({ ...valid, nom: '' }), ['nom']);
console.log('✓ Nom manquant → erreur sur le champ nom');

// Test 3 : mails différents → erreur sur la confirmation
const e3 = validerChampsInscription({ ...valid, mail2: 'autre@test.fr' });
assert.deepStrictEqual(e3.map(e => e.champ), ['mail2']);
assert.ok(e3[0].msg.includes('ne correspondent pas'), 'Doit signaler les mails différents');
console.log('✓ Mails différents → erreur détectée');

// Test 4 : date de naissance incomplète → erreur sur le groupe date
assert.deepStrictEqual(champs({ ...valid, dobM: '' }), ['dob']);
console.log('✓ Date incomplète → erreur détectée');

// Test 5 : accompagnement vide
assert.deepStrictEqual(champs({ ...valid, accomp: [] }), ['accomp']);
console.log('✓ Accompagnement vide → erreur détectée');

// Test 5b : aides techniques vides (obligatoire : « Aucun besoin » suffit)
assert.deepStrictEqual(champs({ ...valid, at: [] }), ['at']);
assert.strictEqual(champs({ ...valid, at: ['aucun'] }).length, 0);
console.log('✓ Aides techniques vides → erreur ; « Aucun besoin » accepté');

// Test 6 : RGPD non coché
assert.deepStrictEqual(champs({ ...valid, rgpd: false }), ['rgpd']);
console.log('✓ RGPD non coché → erreur détectée');

// Test 7 : données de santé non acceptées
assert.deepStrictEqual(champs({ ...valid, sante: false }), ['sante']);
console.log('✓ Données de santé non acceptées → erreur détectée');

// Test 8 : chaque message est une phrase qui dit quoi faire (majuscule au début, point à la fin)
const tout = validerChampsInscription({});
assert.ok(tout.length >= 19, 'Formulaire vide : toutes les erreurs attendues');
tout.forEach(e => assert.ok(/^[A-ZÉÈÀ«]/.test(e.msg) && /[.]$/.test(e.msg), 'Message mal formé : ' + e.msg));
console.log('✓ Messages d\'erreur rédigés en phrases complètes');

// Test 9 : la liste simple reste cohérente avec la liste détaillée
assert.deepStrictEqual(validatePublicForm({}), tout.map(e => e.msg));
console.log('✓ validatePublicForm cohérent avec validerChampsInscription');

console.log('✓ test-inscription-publique.js OK');
