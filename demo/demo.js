// Mode démo (espace de test) : chargé en tête de chaque page du site et du Planning.
// Hors démo, ce fichier ne fait rien. En démo (ouvert par l'adresse ?demo ou par l'écran demo/),
// il charge la fausse base et le moteur AVANT les scripts du site : aucune requête ne part vers Supabase.
(function () {
  'use strict';
  try {
    if (/[?&]demo(=|&|$)/.test(location.search)) sessionStorage.setItem('hp_demo', '1');
    if (sessionStorage.getItem('hp_demo') !== '1') return;
    var dir = document.currentScript.src.replace(/[^/]*(\?.*)?$/, '');
    document.write('<script src="' + dir + 'faux-supabase.js"><\/script><script src="' + dir + 'moteur.js"><\/script>');
  } catch (e) { /* stockage indisponible : pas de démo */ }
})();
