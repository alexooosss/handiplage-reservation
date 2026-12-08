'use strict';

// En-tête de l'équipe sur tablette (641 – 1300 px) : Plage, Planning, Main courante et Inscription restent visibles,
// les autres onglets (Groupes, Messages, Événements, Stats, Plans et horaires) passent dans le menu « Plus ».
// Les onglets d'origine restent la seule source : le menu ne fait que les déclencher (droits, pastilles, état actif).
(function () {
  var SECONDAIRES = ['btn-groupes-tab', 'btn-messages-tab', 'btn-evts-tab', 'btn-stats-tab', 'btn-plans-tab'];
  var bouton = document.getElementById('btn-tabs-plus');
  var menu = document.getElementById('tabs-plus-menu');
  var pastille = document.getElementById('plus-badge');
  var libelle = document.getElementById('tabs-plus-libelle');
  if (!bouton || !menu) return;

  function onglets() {
    return SECONDAIRES.map(function (id) { return document.getElementById(id); })
      .filter(function (b) { return b && !b.hidden && b.style.display !== 'none'; });
  }
  function nombre(b) {
    var p = b.querySelector('.msg-badge');
    return p && p.style.display !== 'none' ? (parseInt(p.textContent, 10) || 0) : 0;
  }
  function nomDe(b) {
    var c = b.cloneNode(true);
    c.querySelectorAll('.msg-badge').forEach(function (p) { p.remove(); });
    return c.textContent.trim();
  }

  // État du bouton « Plus » : onglet actif caché dedans, total des pastilles
  function maj() {
    var liste = onglets();
    bouton.parentElement.hidden = liste.length === 0;
    var actif = liste.filter(function (b) { return b.classList.contains('active'); })[0];
    bouton.classList.toggle('active', !!actif);
    libelle.textContent = actif ? nomDe(actif) : 'Plus';
    var total = liste.reduce(function (s, b) { return s + nombre(b); }, 0);
    pastille.textContent = total;
    pastille.style.display = total ? '' : 'none';
  }

  function fermer(rendreFocus) {
    menu.hidden = true;
    bouton.setAttribute('aria-expanded', 'false');
    if (rendreFocus) bouton.focus();
  }
  function ouvrir() {
    menu.innerHTML = '';
    onglets().forEach(function (b) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'tabs-plus-item' + (b.classList.contains('active') ? ' active' : '');
      item.setAttribute('role', 'menuitem');
      var n = nombre(b);
      item.innerHTML = '<span></span>' + (n ? '<span class="msg-badge">' + n + '</span>' : '');
      item.firstChild.textContent = nomDe(b);
      item.addEventListener('click', function () { fermer(false); b.click(); });
      menu.appendChild(item);
    });
    menu.hidden = false;
    bouton.setAttribute('aria-expanded', 'true');
    var premier = menu.querySelector('button');
    if (premier) premier.focus();
  }

  bouton.addEventListener('click', function (e) {
    e.stopPropagation();
    if (menu.hidden) ouvrir(); else fermer(true);
  });
  document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) fermer(false); });
  menu.addEventListener('keydown', function (e) {
    var items = Array.prototype.slice.call(menu.querySelectorAll('button'));
    var i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); fermer(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  });

  // Les onglets changent (droits chargés, onglet actif, pastilles) : le bouton suit
  var obs = new MutationObserver(maj);
  SECONDAIRES.forEach(function (id) {
    var b = document.getElementById(id);
    if (b) obs.observe(b, { attributes: true, attributeFilter: ['class', 'hidden', 'style'], subtree: true, childList: true, characterData: true });
  });
  maj();
})();
