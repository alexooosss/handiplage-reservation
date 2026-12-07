// tests/test-grilles.js — grilles horaires (js/slots.js)
'use strict';
const assert = require('assert');
const H = require('../js/slots.js');

// Sans rien de chargé : la grille « Été »
assert.deepStrictEqual(H.SLOTS.map(s => s.id), [1, 2, 3, 4, 5], 'Été par défaut');
assert.strictEqual(H.slotSuivant(2).id, 3);
assert.strictEqual(H.slotSuivant(5), null, 'pas de suivant après le dernier');
assert.strictEqual(H.isLastSlot(5), true);

// Catalogue : 5 créneaux d'été + 4 de septembre
const creneaux = [
  { id: 1, label: '8h30 – 10h15', heure_debut: '08:30:00', heure_fin: '10:15:00', capacite_resa: 25 },
  { id: 2, label: '10h30 – 12h15', heure_debut: '10:30:00', heure_fin: '12:15:00', capacite_resa: 25 },
  { id: 3, label: '12h30 – 14h15', heure_debut: '12:30:00', heure_fin: '14:15:00', capacite_resa: 25 },
  { id: 4, label: '14h30 – 16h15', heure_debut: '14:30:00', heure_fin: '16:15:00', capacite_resa: 25 },
  { id: 5, label: '16h30 – 18h15', heure_debut: '16:30:00', heure_fin: '18:15:00', capacite_resa: 25 },
  { id: 6, label: '9h30 – 11h15', heure_debut: '09:30:00', heure_fin: '11:15:00', capacite_resa: 25 },
  { id: 7, label: '11h15 – 13h', heure_debut: '11:15:00', heure_fin: '13:00:00', capacite_resa: 25 },
  { id: 8, label: '13h – 14h45', heure_debut: '13:00:00', heure_fin: '14:45:00', capacite_resa: 25 },
  { id: 9, label: '14h45 – 16h30', heure_debut: '14:45:00', heure_fin: '16:30:00', capacite_resa: 25 },
];
const ete = { id: 'g-ete', nom: 'Été', par_defaut: true, creneaux: [1, 2, 3, 4, 5].map(id => ({ creneau_id: id, usagers: 25, groupes: 10 })) };
// Grille de septembre volontairement dans le désordre : l'ordre de la journée vient des heures
const sept = { id: 'g-sept', nom: 'Septembre', par_defaut: false, creneaux: [
  { creneau_id: 8, usagers: 15, groupes: 8 }, { creneau_id: 6, usagers: 15, groupes: 6 },
  { creneau_id: 9, usagers: 15, groupes: 8 }, { creneau_id: 7, usagers: 15, groupes: 8 }] };
const pluie = { id: 'g-court', nom: 'Journée courte', par_defaut: false, creneaux: [{ creneau_id: 6, usagers: 5, groupes: 2 }] };
const prog = [
  { grille_id: 'g-sept', date_debut: '2027-09-01', date_fin: '2027-09-30', created_at: '2026-12-01T10:00:00Z' },
  { grille_id: 'g-court', date_debut: '2027-09-10', date_fin: '2027-09-10', created_at: '2026-12-01T09:00:00Z' },
];
H.installerHoraires(creneaux, [ete, sept, pluie], prog);

assert.strictEqual(H.grilleDuJour('2027-08-31').nom, 'Été', 'hors programmation : grille par défaut');
assert.strictEqual(H.grilleDuJour('2027-09-02').nom, 'Septembre');
assert.strictEqual(H.grilleDuJour('2027-09-10').nom, 'Journée courte', 'la programmation la plus courte gagne');
assert.strictEqual(H.grilleDuJour('2027-10-01').nom, 'Été');

assert.deepStrictEqual(H.slotsDuJour('2027-09-02').map(s => s.id), [6, 7, 8, 9], 'septembre dans l\'ordre de la journée');
assert.deepStrictEqual(H.slotsDuJour('2027-09-02').map(s => s.start), ['09:30', '11:15', '13:00', '14:45']);
assert.deepStrictEqual(H.placesGrille('2027-09-02', 6), { usagers: 15, groupes: 6 });
assert.deepStrictEqual(H.placesGrille('2027-07-14', 2), { usagers: 25, groupes: 10 });

assert.strictEqual(H.slotSuivant(7, '2027-09-02').id, 8, 'le suivant de 11h15 est 13h');
assert.strictEqual(H.slotSuivant(9, '2027-09-02'), null);
assert.strictEqual(H.slotSuivant(2, '2027-09-02'), null, 'créneau absent de la grille du jour');

// SLOTS est rempli sur place (les scripts qui le tiennent voient le changement)
const ref = H.SLOTS;
assert.strictEqual(H.appliquerGrille('2027-09-02'), true);
assert.strictEqual(ref, H.SLOTS);
assert.deepStrictEqual(ref.map(s => s.id), [6, 7, 8, 9]);
assert.strictEqual(H.isLastSlot(9), true);
assert.strictEqual(H.getSlotById(2).label, '10h30 – 12h15', 'une ancienne réservation retrouve son créneau');
assert.strictEqual(H.getSlotById('7').end, '13:00');
assert.strictEqual(H.appliquerGrille('2027-09-03'), false, 'même grille : rien ne change');

// Fermetures : sans date, tout le catalogue ; avec une date, la grille de ce jour
assert.deepStrictEqual(H.creneauxNonTerminesA('13:30', '2027-09-02'), [8, 9]);
assert.ok(H.creneauxNonTerminesA('13:30').includes(3) && H.creneauxNonTerminesA('13:30').includes(8));
assert.ok(H.creneauFerme([{ date: '2027-09-02', heure_fermeture: '12:00:00', heure_reouverture: null }], '2027-09-02', 7));

// Grille vide ou créneau inconnu : on retombe sur l'été plutôt que sur une journée sans créneau
H.installerHoraires(creneaux, [{ id: 'x', nom: 'Vide', par_defaut: true, creneaux: [] }], []);
assert.deepStrictEqual(H.slotsDuJour('2027-07-01').map(s => s.id), [1, 2, 3, 4, 5]);

console.log('✓ grilles horaires — tous les tests passent');
