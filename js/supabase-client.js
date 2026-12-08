'use strict';
// window.SUPABASE_CONFIG est défini par js/env.js
if (!window.SUPABASE_CONFIG) {
  throw new Error('SUPABASE_CONFIG manquant. Copier js/env.example.js vers js/env.js et remplir les valeurs.');
}
var supabaseClient = window.supabase.createClient(
  window.SUPABASE_CONFIG.url,
  window.SUPABASE_CONFIG.anonKey
);

// Message d'erreur lisible pour l'écran : les messages du site et de la base (en français) sont gardés,
// les erreurs techniques du navigateur (bug, réseau coupé) sont remplacées par une phrase simple.
// Le détail reste dans la console pour le dépannage.
function messageErreur(e) {
  var m = String((e && (e.message || e.error_description || e.error)) || e || '');
  var technique = (e instanceof TypeError || e instanceof ReferenceError || e instanceof SyntaxError)
    || /Cannot read|undefined|is not a function|is not defined|Unexpected token|Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m);
  if (!technique && m) return m;
  if (typeof console !== 'undefined') console.error(e);
  return /fetch|Network|Load failed/i.test(m)
    ? 'Connexion au serveur impossible. Vérifiez la connexion internet puis réessayez.'
    : 'Un problème est survenu. Réessayez dans un moment ; s\'il continue, prévenez le responsable du site.';
}
