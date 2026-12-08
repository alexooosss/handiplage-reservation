// js/telephone-pays.js
// Numéro de téléphone avec choix du pays (drapeau + indicatif), pour les deux formulaires d'inscription.
//   TelPays.monter('f-tel')   : transforme le champ <input id="f-tel"> (sa valeur actuelle est reprise)
//   TelPays.valeur('f-tel')   : numéro au format international, ex. « +33 6 12 34 56 78 » ('' si vide)
//   TelPays.valide('f-tel')   : true si le numéro a une longueur plausible pour le pays choisi
// Les noms des pays viennent du navigateur (français), les drapeaux sont des émojis : rien à télécharger.
'use strict';

(function (racine) {
  // Indicatifs : code pays ISO → indicatif (sans le +). Pays fréquents à la Handiplage en tête de liste.
  var FREQUENTS = ['FR', 'IT', 'MC', 'BE', 'CH', 'DE', 'GB', 'ES', 'NL'];
  var INDICATIFS = ('AF93 AL355 DZ213 AD376 AO244 AG1268 AR54 AM374 AU61 AT43 AZ994 BS1242 BH973 BD880 BB1246 BY375 BE32 BZ501 BJ229 BT975 BO591 '
    + 'BA387 BW267 BR55 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CR506 CI225 HR385 CU53 CY357 '
    + 'CZ420 DK45 DJ253 DM1767 DO1809 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 FJ679 FI358 FR33 GA241 GM220 GE995 DE49 GH233 GR30 GD1473 '
    + 'GT502 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IL972 IT39 JM1876 JP81 JO962 KZ7 KE254 KI686 KW965 KG996 '
    + 'LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 MR222 MU230 MX52 FM691 MD373 MC377 '
    + 'MN976 ME382 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NZ64 NI505 NE227 NG234 KP850 MK389 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 '
    + 'PH63 PL48 PT351 QA974 RO40 RU7 RW250 KN1869 LC1758 VC1784 WS685 SM378 ST239 SA966 SN221 RS381 SC248 SL232 SG65 SK421 SI386 SB677 SO252 '
    + 'ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TO676 TT1868 TN216 TR90 TM993 TV688 UG256 UA380 '
    + 'AE971 GB44 US1 UY598 UZ998 VU678 VA39 VE58 VN84 YE967 ZM260 ZW263 GP590 MQ596 GF594 RE262 YT262 PM508 NC687 PF689 WF681 BL590 MF590 '
    + 'PR1787 GI350 GL299 FO298 XK383').split(' ').reduce(function (o, x) { o[x.slice(0, 2)] = x.slice(2); return o; }, {});
  // Pays où le 0 du début du numéro national disparaît après l'indicatif (« 06… » → « +33 6… »)
  var GARDE_ZERO = { IT: 1, SM: 1, VA: 1 };
  // Exemples affichés dans le champ
  var EXEMPLES = { FR: '6 12 34 56 78', MC: '6 12 34 56 78', IT: '312 345 6789', BE: '470 12 34 56', CH: '78 123 45 67', DE: '151 23456789',
    GB: '7400 123456', ES: '612 34 56 78', NL: '6 12345678', US: '201 555 0123', CA: '506 234 5678' };

  var noms = null;
  function nomPays(code) {
    try { if (!noms) noms = new Intl.DisplayNames(['fr'], { type: 'region' }); return noms.of(code) || code; } catch (e) { return code; }
  }
  function drapeau(code) { return String.fromCodePoint.apply(null, code.split('').map(function (c) { return 0x1F1E6 + c.charCodeAt(0) - 65; })); }
  var sansAccent = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };

  var LISTE = null;
  function liste() {
    if (LISTE) return LISTE;
    var tous = Object.keys(INDICATIFS).map(function (c) { return { code: c, nom: nomPays(c), ind: INDICATIFS[c] }; });
    tous.sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
    LISTE = FREQUENTS.map(function (c) { return tous.find(function (p) { return p.code === c; }); }).concat(tous.filter(function (p) { return FREQUENTS.indexOf(p.code) < 0; }));
    return LISTE;
  }

  // Numéro national mis en forme pour l'affichage (France et Monaco : par paires ; ailleurs : par groupes de 3)
  function grouper(code, chiffres) {
    if (code === 'FR' || code === 'MC') return chiffres.replace(/^(\d)(\d{0,2})(\d{0,2})(\d{0,2})(\d{0,2})(\d*)$/, function () { return [].slice.call(arguments, 1, 7).filter(Boolean).join(' '); });
    var g = chiffres.match(/\d{1,3}/g) || [];
    if (g.length > 1 && g[g.length - 1].length === 1) g.splice(-2, 2, g[g.length - 2] + g[g.length - 1]);
    return g.join(' ');
  }
  function national(code, texte) {
    var c = String(texte || '').replace(/\D/g, '');
    if (!GARDE_ZERO[code]) c = c.replace(/^0+/, '');
    return c;
  }

  // Lit un numéro déjà enregistré : « +39 333… », « 0033 6… » ou « 06 … » (ancien format, France)
  function analyser(texte) {
    var t = String(texte || '').trim();
    if (!t) return { code: 'FR', chiffres: '' };
    var intl = t.replace(/^00/, '+');
    if (intl.charAt(0) === '+') {
      var d = intl.replace(/\D/g, '');
      var meilleur = null;
      Object.keys(INDICATIFS).forEach(function (c) {
        var i = INDICATIFS[c];
        if (d.indexOf(i) === 0 && (!meilleur || i.length > INDICATIFS[meilleur].length || (i.length === INDICATIFS[meilleur].length && (FREQUENTS.indexOf(c) >= 0 || c === 'US')))) meilleur = c;
      });
      if (meilleur) return { code: meilleur, chiffres: d.slice(INDICATIFS[meilleur].length) };
    }
    return { code: 'FR', chiffres: national('FR', t) };
  }

  function formater(code, chiffres) {
    if (!chiffres) return '';
    return '+' + INDICATIFS[code] + ' ' + grouper(code, chiffres);
  }

  var etats = {};

  function monter(id, options) {
    var input = document.getElementById(id);
    if (!input || input.dataset.telPays) return;
    var depart = analyser(input.value);
    var etat = { code: depart.code };
    etats[id] = etat;
    input.dataset.telPays = '1';
    input.type = 'tel';
    input.setAttribute('inputmode', 'tel');
    input.setAttribute('autocomplete', input.getAttribute('autocomplete') || 'tel-national');
    input.value = grouper(etat.code, depart.chiffres);

    var bloc = document.createElement('div');
    bloc.className = 'telp';
    input.parentNode.insertBefore(bloc, input);
    var bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'telp-pays';
    bouton.setAttribute('aria-haspopup', 'listbox');
    bouton.setAttribute('aria-expanded', 'false');
    bloc.appendChild(bouton);
    bloc.appendChild(input);

    var menu = document.createElement('div');
    menu.className = 'telp-menu';
    menu.hidden = true;
    menu.innerHTML = '<input type="search" class="telp-cherche" placeholder="Rechercher un pays…" aria-label="Rechercher un pays" autocomplete="off">'
      + '<ul class="telp-liste" role="listbox" aria-label="Pays"></ul>';
    bloc.appendChild(menu);
    var cherche = menu.querySelector('.telp-cherche'), ul = menu.querySelector('.telp-liste');

    function majBouton() {
      var nom = nomPays(etat.code);
      bouton.innerHTML = '<span class="telp-drapeau" aria-hidden="true">' + drapeau(etat.code) + '</span><span class="telp-ind">+' + INDICATIFS[etat.code] + '</span><span class="telp-fl" aria-hidden="true">▾</span>';
      bouton.setAttribute('aria-label', 'Pays du numéro : ' + nom + ', indicatif +' + INDICATIFS[etat.code] + '. Changer');
      input.placeholder = EXEMPLES[etat.code] ? 'ex. ' + EXEMPLES[etat.code] : 'Numéro';
    }
    function remplir(filtre) {
      var f = sansAccent(filtre || '').replace(/^\+/, '');
      var l = liste().filter(function (p) { return !f || sansAccent(p.nom).indexOf(f) >= 0 || p.ind.indexOf(f) === 0 || p.code.toLowerCase() === f; });
      ul.innerHTML = l.map(function (p, i) {
        return '<li role="option" id="' + id + '-p-' + p.code + '" data-code="' + p.code + '" aria-selected="' + (p.code === etat.code) + '"'
          + (!f && i === FREQUENTS.length - 1 ? ' class="telp-fin-freq"' : '') + '>'
          + '<span aria-hidden="true">' + drapeau(p.code) + '</span> ' + p.nom + ' <span class="telp-li-ind">+' + p.ind + '</span></li>';
      }).join('') || '<li class="telp-vide">Aucun pays trouvé</li>';
    }
    var actif = -1;
    function surligner(n) {
      var items = ul.querySelectorAll('li[data-code]');
      if (!items.length) return;
      actif = Math.max(0, Math.min(items.length - 1, n));
      items.forEach(function (li, i) { li.classList.toggle('actif', i === actif); });
      items[actif].scrollIntoView({ block: 'nearest' });
      cherche.setAttribute('aria-activedescendant', items[actif].id);
    }
    function ouvrir() {
      menu.hidden = false; bouton.setAttribute('aria-expanded', 'true');
      cherche.value = ''; remplir(''); actif = -1; cherche.focus();
    }
    function fermer(rendreFocus) {
      menu.hidden = true; bouton.setAttribute('aria-expanded', 'false');
      if (rendreFocus) bouton.focus();
    }
    function choisir(code) {
      var chiffres = national(etat.code, input.value);
      etat.code = code;
      input.value = grouper(code, chiffres);
      majBouton(); fermer(false); input.focus();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    bouton.addEventListener('click', function () { menu.hidden ? ouvrir() : fermer(true); });
    cherche.addEventListener('input', function () { remplir(cherche.value); actif = -1; });
    cherche.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); surligner(actif + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); surligner(actif - 1); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        var items = ul.querySelectorAll('li[data-code]');
        var li = items[actif >= 0 ? actif : 0];
        if (li) choisir(li.dataset.code);
      } else if (e.key === 'Escape') { e.preventDefault(); fermer(true); }
    });
    ul.addEventListener('click', function (e) { var li = e.target.closest('li[data-code]'); if (li) choisir(li.dataset.code); });
    document.addEventListener('click', function (e) { if (!menu.hidden && !bloc.contains(e.target)) fermer(false); });
    // « +39 … » tapé ou collé dans le champ : le pays suit
    input.addEventListener('input', function () {
      var v = input.value.trim();
      if (/^(\+|00)\d/.test(v)) {
        var a = analyser(v);
        if (a.chiffres || v.replace(/\D/g, '').length > 4) { etat.code = a.code; majBouton(); input.value = grouper(a.code, a.chiffres); }
      }
    });
    input.addEventListener('blur', function () { input.value = grouper(etat.code, national(etat.code, input.value)); });
    majBouton();
    if (options && options.aide) input.setAttribute('aria-describedby', options.aide);
  }

  function valeur(id) {
    var input = document.getElementById(id);
    if (!input) return '';
    var etat = etats[id];
    if (!etat) return input.value.trim();
    return formater(etat.code, national(etat.code, input.value));
  }
  function valide(id) {
    var etat = etats[id];
    var v = valeur(id);
    if (!v) return false;
    if (!etat) return v.replace(/\D/g, '').length >= 6;
    var n = national(etat.code, document.getElementById(id).value).length;
    if (etat.code === 'FR' || etat.code === 'MC') return n === 9 || (etat.code === 'MC' && n === 8);
    return n >= 4 && n <= 14;
  }

  var api = { monter: monter, valeur: valeur, valide: valide, analyser: analyser, formater: formater, _indicatifs: INDICATIFS };
  racine.TelPays = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
