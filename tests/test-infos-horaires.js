// tests/test-infos-horaires.js — horaires d'ouverture de la page Infos (js/usager-infos.js)
'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../js/usager-infos.js', 'utf8'), ctx);
const nb = s => s.replace(/&nbsp;/g, ' ');

const ete = [['08:30', '10:15'], ['10:30', '12:15'], ['12:30', '14:15'], ['14:30', '16:15'], ['16:30', '18:15']].map(([start, end]) => ({ start, end }));
const septPause = [{ start: '14:00', end: '17:00' }, { start: '09:00', end: '12:00' }];
const septContinu = [['09:30', '11:15'], ['11:15', '13:00'], ['13:00', '14:45'], ['14:45', '16:30']].map(([start, end]) => ({ start, end }));

// Créneaux séparés d'un quart d'heure : une seule plage ; pause de 2 h : deux plages
assert.strictEqual(nb(ctx.texteOuverture(ctx.plagesOuverture(ete))), '8 h 30 – 18 h 15');
assert.strictEqual(nb(ctx.texteOuverture(ctx.plagesOuverture(septPause))), '9 h – 12 h et 14 h – 17 h');
assert.strictEqual(nb(ctx.texteOuverture(ctx.plagesOuverture(septContinu))), '9 h 30 – 16 h 30');

// Saison découpée en périodes aux mêmes horaires
const parDate = iso => iso >= '2027-09-01' ? septPause : ete;
const p = ctx.periodesHoraires('2027-08-30', '2027-09-12', parDate);
assert.strictEqual(p.length, 2);
assert.deepStrictEqual([p[0].debut, p[0].fin, p[1].debut, p[1].fin], ['2027-08-30', '2027-08-31', '2027-09-01', '2027-09-12']);
assert.strictEqual(nb(ctx.libellePeriode(p[0])), 'Du 30 au 31 août');
assert.strictEqual(nb(ctx.libellePeriode({ debut: '2027-06-14', fin: '2027-08-31' })), 'Du 14 juin au 31 août');
assert.strictEqual(nb(ctx.libellePeriode(p[1])), 'Du 1er au 12 septembre');
assert.strictEqual(nb(ctx.libellePeriode({ debut: '2027-07-14', fin: '2027-07-14' })), 'Le 14 juillet');

// Mêmes horaires toute la saison : une seule période
assert.strictEqual(ctx.periodesHoraires('2027-06-14', '2027-09-12', () => ete).length, 1);

console.log('✓ horaires de la page Infos — tous les tests passent');
