// tests/run-all.js
'use strict';
const { execSync } = require('child_process');
const tests = ['test-slots.js', 'test-grilles.js', 'test-timer.js', 'test-storage.js', 'test-pass.js', 'test-auth.js', 'test-supabase-inscriptions.js', 'test-supabase-mc.js', 'test-supabase-storage.js', 'test-inscription-publique.js', 'test-supabase-messages.js', 'test-supabase-annonces.js', 'test-usager-storage.js', 'test-supabase-geo.js', 'test-usager-renewal.js', 'test-geo-continents.js', 'test-usagers-map.js', 'test-fermetures.js', 'test-plans.js', 'test-plan-editeur.js', 'test-recrutement.js', 'test-justificatifs.js', 'test-infos-horaires.js', 'test-fiches-papier.js'];
tests.forEach(f => {
  execSync(`node tests/${f}`, { stdio: 'inherit' });
});
console.log('\n✅ Tous les tests passent.');
