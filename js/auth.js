'use strict';

// Le rôle est lu dans app_metadata, que seule l'administration Supabase peut modifier
// (user_metadata, lui, est modifiable par l'utilisateur : il ne sert jamais à décider des droits).
function getUserRole(session) {
  if (!session || !session.user) return null;
  return (session.user.app_metadata && session.user.app_metadata.role) || null;
}

// Responsable administratif : membre du staff qui a accès à tout (plans, réglage des places,
// planning complet). Un staff sans ce drapeau est un « administratif plage ».
function estResponsable(session) {
  return getUserRole(session) === 'staff' && !!(session.user.app_metadata && session.user.app_metadata.responsable);
}

// Droits d'un compte de l'équipe (profils, réglés dans Planning › Réglages › Comptes de l'équipe).
// Anciens comptes sans profil : « responsable » = tous les droits, sinon Réservations seulement.
var HP_TOUS_DROITS = ['reservations', 'messages', 'groupes', 'plans', 'levee_suspension', 'evenements', 'reglement_liens', 'export_adresses',
  'planning_voir', 'planning_modifier', 'recrutement', 'reglages', 'mailing', 'comptes'];
function droitsDe(session) {
  var m = (session && session.user && session.user.app_metadata) || {};
  if (m.role !== 'staff') return [];
  if (Array.isArray(m.droits)) return m.droits;
  return m.responsable ? HP_TOUS_DROITS.slice() : ['reservations'];
}
function aDroit(session, d) { return droitsDe(session).indexOf(d) !== -1; }
// Accès au Planning des équipes (lecture ou gestion)
function accesPlanning(session) {
  return ['planning_voir', 'planning_modifier', 'recrutement', 'reglages', 'comptes'].some(function (d) { return aDroit(session, d); });
}
// Dans les pages de l'équipe : window.HP_DROITS est posé au démarrage (index.html) ; la base vérifie aussi
function hpDroit(d) {
  if (typeof window === 'undefined' || !window.HP_DROITS) return true;
  return window.HP_DROITS.indexOf(d) !== -1;
}

// Adresse du Planning : dossier planning/ de ce site (même dépôt depuis la fusion), donc même session Supabase.
// window.PLANNING_URL permet de la changer (tests en local).
function urlPlanning() {
  if (typeof window !== 'undefined' && window.PLANNING_URL) return window.PLANNING_URL;
  // Publié ailleurs que sur GitHub Pages (ex. Vercel) : le Planning reste sur GitHub Pages
  if (typeof location !== 'undefined' && /\.vercel\.app$/i.test(location.hostname)) return 'https://alexooosss.github.io/handiplage-reservation/planning/';
  return (typeof location !== 'undefined' ? location.origin : '') + '/handiplage-reservation/planning/';
}

// Page d'arrivée après connexion, selon le rôle :
//   staff responsable                          → écran de choix Réservations / Planning
//   staff sans « responsable » (compte commun) → Réservations directement (pas d'accès au Planning)
//   agent (handiplagiste)                      → son planning
//   recrue (dossier de recrutement en cours)   → son dossier
//   user (usager)                              → son espace usager
function pageApresConnexion(session) {
  var role = getUserRole(session);
  // Écran de choix s'il y a plus d'un espace (Planning ou Mailing en plus des Réservations)
  if (role === 'staff') return accesPlanning(session) || aDroit(session, 'mailing') ? 'choix.html' : 'index.html';
  if (role === 'agent') return urlPlanning();
  if (role === 'recrue') return 'recrutement.html';
  if (role === 'user')  return 'usager.html';
  if (role === 'groupe') return 'groupe.html';   // référent·e d'une structure (espace groupe)
  return null;
}

async function signIn(email, password) {
  const result = await supabaseClient.auth.signInWithPassword({ email, password });
  if (result.error) throw result.error;
  return result.data;
}

async function signOut() {
  try { sessionStorage.removeItem('hp_intro_vue'); } catch (e) {}   // la prochaine connexion rejoue l'animation
  await supabaseClient.auth.signOut();
  window.location.href = 'login.html';
}

async function getSession() {
  const result = await supabaseClient.auth.getSession();
  let session = result.data.session;
  // Session ouverte avant la mise à jour des rôles : on la rafraîchit pour obtenir le rôle sécurisé
  if (session && !getUserRole(session)) {
    try {
      const r = await supabaseClient.auth.refreshSession();
      if (r.data && r.data.session) session = r.data.session;
    } catch (e) { /* hors ligne : on garde la session telle quelle */ }
  }
  return session;
}

// Redirige vers login.html si pas de session, vers usager.html si rôle user
async function requireStaffAuth() {
  const session = await getSession();
  if (!session) {
    window.location.href = 'login.html';
    return null;
  }
  if (getUserRole(session) !== 'staff') {
    window.location.href = 'login.html';
    return null;
  }
  return session;
}

// Appelle l'Edge Function pour inviter un usager par email
async function inviteUser(email, inscriptionId) {
  const session = await getSession();
  if (!session) {
    throw new Error('Session requise pour inviter un usager');
  }
  const response = await fetch(window.SUPABASE_CONFIG.url + '/functions/v1/invite-user', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + session.access_token
    },
    body: JSON.stringify({ email, inscriptionId })
  });
  if (!response.ok) {
    let error = 'Erreur invitation';
    try {
      const body = await response.json();
      error = body.error || error;
    } catch (e) {
      // Réponse non-JSON, utiliser le message par défaut
    }
    throw new Error(error);
  }
}

if (typeof module !== 'undefined') {
  module.exports = { getUserRole, estResponsable, droitsDe, aDroit, accesPlanning, hpDroit, urlPlanning, pageApresConnexion, signIn, signOut, getSession, requireStaffAuth, inviteUser };
}
