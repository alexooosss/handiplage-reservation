'use strict';
const assert = require('assert');

// Mock supabase global (fonctions async non testées ici — elles appellent le réseau)
global.supabase = { auth: {} };
// Mock window.location pour éviter une erreur dans Node
global.window = { location: { href: '' } };

const { getUserRole, estResponsable, pageApresConnexion } = require('../js/auth.js');

// 1. Rôle staff
const staffSession = { user: { app_metadata: { role: 'staff' } } };
assert.strictEqual(getUserRole(staffSession), 'staff', 'getUserRole retourne staff');

// 2. Rôle user
const userSession = { user: { app_metadata: { role: 'user' } } };
assert.strictEqual(getUserRole(userSession), 'user', 'getUserRole retourne user');

// 3. Session null
assert.strictEqual(getUserRole(null), null, 'getUserRole retourne null si pas de session');

// 4. app_metadata absent
const emptySession = { user: {} };
assert.strictEqual(getUserRole(emptySession), null, 'getUserRole retourne null si app_metadata absent');

// 4b. Sécurité : un rôle posé par l'usager lui-même dans user_metadata est ignoré
assert.strictEqual(getUserRole({ user: { user_metadata: { role: 'staff' }, app_metadata: { role: 'user' } } }), 'user', 'user_metadata ne donne aucun droit');
assert.strictEqual(getUserRole({ user: { user_metadata: { role: 'staff' } } }), null, 'user_metadata seul ne donne aucun rôle');

// 4c. Responsable
assert.strictEqual(estResponsable({ user: { app_metadata: { role: 'staff', responsable: true } } }), true, 'staff responsable');
assert.strictEqual(estResponsable(staffSession), false, 'staff simple non responsable');
assert.strictEqual(estResponsable({ user: { app_metadata: { role: 'user', responsable: true } } }), false, 'un usager ne peut pas être responsable');
assert.strictEqual(estResponsable({ user: { user_metadata: { role: 'staff', responsable: true } } }), false, 'user_metadata ignoré pour responsable');

// 5. user absent
const noUser = {};
assert.strictEqual(getUserRole(noUser), null, 'getUserRole retourne null si user absent');

// 6. Page d'arrivée après connexion, selon le rôle (fusion Réservation + Planning)
const sess = (meta) => ({ user: { app_metadata: meta } });
assert.strictEqual(pageApresConnexion(sess({ role: 'staff', responsable: true })), 'choix.html', 'responsable administratif → écran de choix');
assert.strictEqual(pageApresConnexion(sess({ role: 'staff', responsable: false })), 'index.html', "compte commun de l'équipe → Réservations directement");
assert.strictEqual(pageApresConnexion(sess({ role: 'staff', droits: ['reservations', 'mailing'] })), 'choix.html', 'profil avec le mailing (sans Planning) → écran de choix');
assert.strictEqual(pageApresConnexion(sess({ role: 'staff', droits: ['reservations', 'evenements'] })), 'index.html', 'profil Réservations seulement → Réservations');
assert.strictEqual(pageApresConnexion(sess({ role: 'retire' })), null, 'compte retiré → aucune page');
assert.ok(pageApresConnexion(sess({ role: 'agent', pkey: 'marie|dupont' })).endsWith('/handiplage-reservation/planning/'), 'handiplagiste → planning');
assert.strictEqual(pageApresConnexion(sess({ role: 'user' })), 'usager.html', 'usager → espace usager');
assert.strictEqual(pageApresConnexion(sess({ role: 'recrue', recrue_id: 'x' })), 'recrutement.html', 'recrue → son dossier');
assert.strictEqual(pageApresConnexion(sess({})), null, 'rôle inconnu → rien');
assert.strictEqual(pageApresConnexion(null), null, 'pas de session → rien');
assert.strictEqual(estResponsable(sess({ role: 'agent', responsable: true })), false, "un agent n'est jamais responsable");
console.log('✓ pageApresConnexion : 4 rôles');

// 7. Profils : droits du compte
const { droitsDe, aDroit, accesPlanning } = require("../js/auth.js");
assert.deepStrictEqual(droitsDe(sess({ role: "staff", responsable: false })), ["reservations"], "ancien compte sans profil → Réservations");
assert.ok(aDroit(sess({ role: "staff", responsable: true }), "comptes"), "ancien responsable → tous les droits");
assert.ok(!aDroit(sess({ role: "agent", droits: ["plans"] }), "plans"), "un handiplagiste n'a aucun droit d'équipe");
assert.strictEqual(pageApresConnexion(sess({ role: "staff", droits: ["reservations", "planning_voir"] })), "choix.html", "profil avec Planning en lecture → écran de choix");
assert.strictEqual(pageApresConnexion(sess({ role: "staff", droits: ["reservations", "plans", "evenements"] })), "index.html", "profil Réservations (même étendu) → Réservations");
assert.ok(!accesPlanning(sess({ role: "staff", droits: ["reservations", "export_adresses"] })), "export seul : pas de Planning");
console.log("✓ profils : droits");

console.log('✓ test-auth.js OK');
