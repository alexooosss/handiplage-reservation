// tests/test-fiches-papier.js — fiches papier de la journée (js/fiches-papier.js)
'use strict';
const assert = require('assert');
const F = require('../js/fiches-papier.js');

assert.deepStrictEqual(F.fpJours('2027-08-30', '2027-09-02'), ['2027-08-30', '2027-08-31', '2027-09-01', '2027-09-02']);
assert.deepStrictEqual(F.fpJours('2027-07-13', '2027-07-13'), ['2027-07-13']);
assert.deepStrictEqual(F.fpJours('2027-07-14', '2027-07-13'), [], 'période à l\'envers');

const ete = [['08:30', '10:15'], ['10:30', '12:15'], ['12:30', '14:15'], ['14:30', '16:15'], ['16:30', '18:15']].map(([start, end], i) => ({ id: i + 1, start, end }));
const sept = [{ id: 6, start: '09:00', end: '12:00' }, { id: 7, start: '14:00', end: '17:00' }];
const parDate = iso => iso >= '2027-09-01' ? sept : ete;

// Les horaires de la période, une fois chacun, dans l'ordre de la journée
const cr = F.fpCreneauxPeriode(F.fpJours('2027-08-31', '2027-09-01'), parDate);
assert.deepStrictEqual(cr.map(c => c.label), ['8h30 – 10h15', '9h – 12h', '10h30 – 12h15', '12h30 – 14h15', '14h – 17h', '14h30 – 16h15', '16h30 – 18h15']);

// Pages : main courante recto + verso + feuilles cochées, par jour
const jours = F.fpJours('2027-08-31', '2027-09-01');
assert.strictEqual(F.fpNbPages(jours, { recto: true, verso: true, creneaux: cr.map(c => c.cle) }, parDate), 2 + 5 + 2 + 2);
assert.strictEqual(F.fpNbPages(jours, { recto: true, verso: false, creneaux: [] }, parDate), 2, 'seulement la main courante');
assert.strictEqual(F.fpNbPages(jours, { recto: false, verso: false, creneaux: ['08:30-10:15', '09:00-12:00'] }, parDate), 2, 'un créneau d\'été + un de septembre');

console.log('✓ fiches papier — tous les tests passent');
