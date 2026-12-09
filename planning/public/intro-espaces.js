// Animations d'ouverture des espaces de travail (fond plage, environ 3,5 s, une fois par session).
// introEspace('r' | 'p' | 'm') : Réservations (staff), Planning, Mailing.
// Même fichier dans les deux sites : handiplage-reservation/js/intro-espaces.js et Planning-Handiplage/public/intro-espaces.js.
// Un toucher la passe ; si l'appareil demande moins d'animations, logo et titre apparaissent puis s'effacent.
(function () {
  var CLES = { r: 'hp_intro_vue', p: 'hp_intro_planning', m: 'hp_intro_mailing' };
  var TITRES = { r: 'Réservations', p: 'Planning', m: 'Mailing' };

  var CSS = ''
    + '.ie{position:fixed;inset:0;z-index:100000;overflow:hidden;cursor:pointer;background:linear-gradient(180deg,#cfe9ff 0%,#eaf5ff 45%,#fff8ea 75%,#f5e6c8 100%);transition:opacity .45s ease;font-family:"Atkinson Hyperlegible Next","Segoe UI",system-ui,sans-serif}'
    + '.ie.ie-fin{opacity:0;pointer-events:none}'
    + '.ie *{box-sizing:border-box}'
    + '.ie-nuage{position:absolute;left:0;height:26px;border-radius:30px;background:#fff;opacity:.85;filter:blur(1px);animation:ie-nuage linear infinite}'
    + '.ie-nuage::before{content:"";position:absolute;width:46%;height:180%;left:18%;top:-70%;border-radius:50%;background:inherit}'
    + '@keyframes ie-nuage{from{transform:translateX(-200px)}to{transform:translateX(calc(100vw + 40px))}}'
    + '.ie-compo{position:absolute;left:50%;top:50%;width:640px;height:520px;margin:-260px 0 0 -320px;transform:scale(var(--k,1))}'
    + '.ie-compo.ie-sortie{animation:ie-sortie .5s cubic-bezier(.5,0,.75,0) forwards}'
    + '@keyframes ie-sortie{to{transform:scale(calc(var(--k,1) * 1.12));opacity:0;filter:blur(4px)}}'
    + '.ie-illu{position:absolute;left:0;right:0;top:0;height:300px}'
    // Logo + titre
    + '.ie-marque{position:absolute;left:0;right:0;top:318px;display:flex;flex-direction:column;align-items:center}'
    + '.ie-logo{position:relative;width:300px;clip-path:inset(0 100% 0 0);animation:ie-balaye .7s cubic-bezier(.7,0,.2,1) forwards;overflow:hidden}'
    + '.ie-logo img{display:block;width:100%;height:auto}'
    + '.ie-logo i{position:absolute;top:-10%;bottom:-10%;left:-40%;width:30%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.9),transparent);transform:skewX(-20deg);opacity:0;animation:ie-reflet .8s ease-in-out forwards}'
    + '@keyframes ie-balaye{to{clip-path:inset(0 0 0 0)}}'
    + '@keyframes ie-reflet{0%{left:-40%;opacity:1}100%{left:120%;opacity:1}}'
    + '.ie-titre{margin:10px 0 0;font-size:40px;font-weight:900;color:#05559b;display:flex;overflow:hidden;padding:0 4px .18em;line-height:1.15}'
    + '.ie-titre span{display:inline-block;transform:translateY(110%) rotate(8deg);animation:ie-lettre .55s cubic-bezier(.2,1.4,.4,1) forwards;white-space:pre}'
    + '@keyframes ie-lettre{to{transform:none}}'
    + '.ie-trait{height:5px;width:0;border-radius:4px;background:#ee751d;margin-top:6px;animation:ie-souligne .5s cubic-bezier(.2,.9,.3,1) forwards}'
    + '@keyframes ie-souligne{to{width:120px}}'
    + '@keyframes ie-monte{to{opacity:1;transform:none}}'
    + '@keyframes ie-pop{to{transform:none;opacity:1}}'
    + '@keyframes ie-surgit{to{transform:scaleY(1)}}'
    // Réservations : la plage s'éveille
    + '.ie-r svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}'
    + '.ie-r .ie-soleil{transform-box:fill-box;transform-origin:50% 50%;transform:translateY(160px) scale(.6);opacity:0;animation:ie-pop .9s cubic-bezier(.34,1.56,.64,1) forwards}'
    + '.ie-r .ie-rayons{transform-box:fill-box;transform-origin:50% 50%;animation:ie-tourne 6s linear infinite}'
    + '@keyframes ie-tourne{to{transform:rotate(360deg)}}'
    + '.ie-r .ie-mer{opacity:0;transform:translateY(46px);animation:ie-monte .7s cubic-bezier(.3,1.3,.5,1) forwards}'
    + '.ie-r .ie-houle1{animation:ie-houle 3.2s linear infinite}.ie-r .ie-houle2{animation:ie-houle 2.2s linear infinite reverse}'
    + '@keyframes ie-houle{to{transform:translateX(-160px)}}'
    + '.ie-r .ie-sable{opacity:0;transform:translateY(120px);animation:ie-monte .55s cubic-bezier(.3,1.2,.5,1) forwards}'
    + '.ie-r .ie-tapis{transform-box:fill-box;transform-origin:50% 0;transform:scaleY(0);animation:ie-surgit .65s cubic-bezier(.3,1.3,.5,1) forwards}'
    + '.ie-r .ie-chute{transform:translateY(-330px);opacity:0;animation:ie-chute .75s cubic-bezier(.3,0,.3,1) forwards}'
    + '@keyframes ie-chute{0%{transform:translateY(-330px);opacity:0}55%{transform:translateY(10px);opacity:1}75%{transform:translateY(-8px)}90%{transform:translateY(2px)}100%{transform:none;opacity:1}}'
    + '.ie-r .ie-toile{transform-box:fill-box;transform-origin:50% 100%;transform:scaleX(.15);animation:ie-ouvre .45s cubic-bezier(.3,1.8,.5,1) forwards}'
    + '@keyframes ie-ouvre{to{transform:scaleX(1)}}'
    + '.ie-r .ie-ombre{transform-box:fill-box;transform-origin:50% 50%;transform:scale(0);animation:ie-pop .4s ease-out forwards}'
    // Planning : les cases se retournent
    + '.ie-p .ie-pg{position:absolute;left:50%;top:40px;margin-left:-234px;display:grid;grid-template-columns:repeat(7,60px);grid-auto-rows:42px;gap:8px;perspective:700px}'
    + '.ie-p .ie-pg i{display:block;border-radius:10px;box-shadow:0 4px 0 rgba(15,27,46,.08);opacity:0;transform:rotateY(-95deg) scale(.6);animation:ie-retourne .6s cubic-bezier(.3,1.5,.5,1) forwards}'
    + '.ie-p .ie-c1{background:#8ec5ff}.ie-p .ie-c2{background:#ffb58a}.ie-p .ie-c3{background:#e6e0d4}.ie-p .ie-c4{background:#c3b3f7}'
    + '@keyframes ie-retourne{0%{opacity:0;transform:rotateY(-95deg) scale(.6)}40%{opacity:1}100%{opacity:1;transform:none}}'
    + '.ie-p .ie-pg i.ie-jour{animation:ie-retourne .6s cubic-bezier(.3,1.5,.5,1) forwards,ie-souleve .45s cubic-bezier(.3,1.6,.5,1) forwards}'
    + '@keyframes ie-souleve{from{transform:none}to{transform:translateY(-8px) scale(1.04)}}'
    + '.ie-p .ie-balai{position:absolute;top:-10px;bottom:-10px;left:-80px;width:70px;background:linear-gradient(100deg,transparent,rgba(255,255,255,.9),transparent);transform:skewX(-15deg);opacity:0;animation:ie-balai .75s ease-in-out forwards;pointer-events:none}'
    + '@keyframes ie-balai{0%{left:-80px;opacity:1}85%{opacity:1}100%{left:500px;opacity:0}}'
    + '.ie-p .ie-anneau{position:absolute;top:-16px;bottom:-4px;width:76px;border:4px solid #ee751d;border-radius:16px;opacity:0;transform:scale(1.5);animation:ie-pop .5s cubic-bezier(.3,1.6,.5,1) forwards,ie-pulse 1.3s ease-in-out 2s infinite}'
    + '@keyframes ie-pulse{50%{box-shadow:0 0 0 7px rgba(238,117,29,.22)}}'
    // Mailing : le message part
    + '.ie-m .ie-env{position:absolute;left:50%;top:120px;width:170px;height:112px;margin-left:-85px;transform:translateY(-360px);animation:ie-tombe .7s cubic-bezier(.3,0,.3,1) forwards,ie-secoue .3s ease-in-out .95s,ie-part .35s ease-out 1.28s}'
    + '@keyframes ie-tombe{0%{transform:translateY(-360px)}60%{transform:translateY(0) scale(1.08,.86)}78%{transform:translateY(-14px) scale(.97,1.04)}100%{transform:none}}'
    + '@keyframes ie-secoue{25%{rotate:-9deg}75%{rotate:9deg}}'
    + '@keyframes ie-part{40%{transform:scale(1.12)}to{transform:none}}'
    + '.ie-m .ie-dos{position:absolute;inset:0;background:#cfe2f6;border-radius:12px}'
    + '.ie-m .ie-lettre{position:absolute;left:14px;right:14px;top:-70px;height:96px;background:#fff;border-radius:8px;box-shadow:0 4px 12px rgba(15,27,46,.12);padding:14px;opacity:0;animation:ie-glisse .5s cubic-bezier(.5,0,.3,1) forwards}'
    + '.ie-m .ie-lettre i{display:block;height:7px;border-radius:4px;background:#d6e2ef;margin-bottom:8px}'
    + '@keyframes ie-glisse{0%{opacity:0;transform:translateY(-60px)}30%{opacity:1}100%{opacity:1;transform:translateY(78px)}}'
    + '.ie-m .ie-poche{position:absolute;inset:0;background:#5fa5e6;border-radius:12px;clip-path:polygon(0 18%,50% 62%,100% 18%,100% 100%,0 100%)}'
    + '.ie-m .ie-rabat{position:absolute;left:0;right:0;top:0;height:72px;background:#05559b;clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:50% 0;transform:perspective(400px) rotateX(180deg);animation:ie-ferme .35s cubic-bezier(.4,0,.2,1) forwards;border-radius:12px 12px 0 0}'
    + '@keyframes ie-ferme{to{transform:perspective(400px) rotateX(0)}}'
    + '.ie-m .ie-copie{position:absolute;left:50%;top:161px;width:46px;height:30px;margin-left:-23px;border-radius:5px;background:#05559b;opacity:0;animation:ie-eventail .7s cubic-bezier(.2,.9,.3,1.15) forwards,ie-fond .3s ease-in forwards}'
    + '.ie-m .ie-copie::after{content:"";position:absolute;inset:0;border-radius:5px;background:linear-gradient(to bottom right,transparent 49%,#5fa5e6 50%,transparent 52%),linear-gradient(to bottom left,transparent 49%,#5fa5e6 50%,transparent 52%);background-size:100% 70%;background-repeat:no-repeat}'
    + '@keyframes ie-eventail{0%{opacity:0;transform:scale(.3)}20%{opacity:1}100%{opacity:1;transform:translate(var(--x),var(--y)) rotate(var(--r)) scale(.7)}}'
    + '@keyframes ie-fond{to{opacity:0;transform:translate(var(--x),var(--y)) scale(.2)}}'
    + '.ie-m .ie-pers{position:absolute;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;display:grid;place-items:center;opacity:0;transform:scale(.3);animation:ie-pop .45s cubic-bezier(.3,1.7,.5,1) forwards;box-shadow:0 4px 12px rgba(15,27,46,.12)}'
    + '.ie-m .ie-ok{position:absolute;right:-6px;bottom:-6px;width:24px;height:24px;border-radius:50%;background:#2e7d32;border:3px solid #fff;opacity:0;transform:scale(0);animation:ie-pop .35s cubic-bezier(.3,1.8,.5,1) forwards}'
    + '.ie-m .ie-ok::after{content:"";position:absolute;left:5px;top:3px;width:6px;height:10px;border:solid #fff;border-width:0 3px 3px 0;transform:rotate(45deg)}'
    + '.ie-m .ie-trainee{position:absolute;width:8px;height:8px;margin:-4px;border-radius:50%;background:#ee751d;opacity:0;animation:ie-trainee .6s ease-out forwards}'
    + '@keyframes ie-trainee{0%{opacity:0;transform:scale(.4)}30%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.3)}}'
    // Moins d'animations : chaque élément prend directement sa place finale
    + '.ie-reduit *{animation-duration:1ms!important;animation-delay:0s!important;animation-iteration-count:1!important}';

  var SILH = '<svg viewBox="0 0 24 24" width="58%" height="58%" aria-hidden="true"><circle cx="12" cy="8" r="4.6" fill="#fff"/><path d="M3.5 21c0-4.4 3.8-7.4 8.5-7.4s8.5 3 8.5 7.4z" fill="#fff"/></svg>';

  function marque(titre, t, logo) {
    var lettres = titre.split('').map(function (c, i) {
      return '<span style="animation-delay:' + (t + 250 + i * 35) + 'ms">' + c + '</span>';
    }).join('');
    return '<div class="ie-marque"><div class="ie-logo" style="animation-delay:' + t + 'ms"><img src="' + logo + '" alt="Handiplage"><i style="animation-delay:' + (t + 450) + 'ms"></i></div>'
      + '<p class="ie-titre" aria-label="' + titre + '">' + lettres + '</p>'
      + '<div class="ie-trait" style="animation-delay:' + (t + 300 + titre.length * 35) + 'ms"></div></div>';
  }

  var SCENES = {
    r: function (logo) {
      var houle = function (y, amp, cls, coul) {
        var d = 'M-1600 ' + y;
        for (var x = -1600; x < 2400; x += 160) d += ' Q' + (x + 40) + ' ' + (y - amp) + ' ' + (x + 80) + ' ' + y + ' T' + (x + 160) + ' ' + y;
        return '<path class="' + cls + '" d="' + d + ' V215 H-1600Z" fill="' + coul + '"/>';
      };
      var rayons = '';
      for (var k = 0; k < 10; k++) {
        var a = k / 10 * Math.PI * 2;
        rayons += '<line x1="' + (Math.cos(a) * 34) + '" y1="' + (Math.sin(a) * 34) + '" x2="' + (Math.cos(a) * 46) + '" y2="' + (Math.sin(a) * 46) + '" stroke="#ff9f1c" stroke-width="5" stroke-linecap="round"/>';
      }
      var places = [[110, 236], [180, 270], [245, 238], [395, 238], [460, 270], [530, 236]];
      var couleurs = ['#ee751d', '#05559b', '#e53935', '#ee751d', '#05559b', '#43a047'], pl = '';
      places.forEach(function (p, i) {
        var t = 850 + i * 90, x = p[0], y = p[1];
        pl += '<ellipse class="ie-ombre" cx="' + x + '" cy="' + (y + 22) + '" rx="22" ry="6" fill="rgba(107,74,34,.18)" style="animation-delay:' + (t + 300) + 'ms"/>'
          + '<g class="ie-chute" style="animation-delay:' + t + 'ms"><line x1="' + x + '" y1="' + (y - 30) + '" x2="' + x + '" y2="' + (y + 20) + '" stroke="#6b4a22" stroke-width="3"/>'
          + '<path class="ie-toile" d="M' + (x - 32) + ' ' + (y - 26) + ' Q' + x + ' ' + (y - 62) + ' ' + (x + 32) + ' ' + (y - 26) + 'Z" fill="' + couleurs[i] + '" style="animation-delay:' + (t + 420) + 'ms"/>'
          + '<circle cx="' + x + '" cy="' + (y + 12) + '" r="11" fill="#43a047" stroke="#fff" stroke-width="3"/></g>';
      });
      return '<div class="ie-illu ie-r"><svg viewBox="0 0 640 300" aria-hidden="true">'
        + '<g transform="translate(540 70)"><g class="ie-soleil"><g class="ie-rayons">' + rayons + '</g><circle r="27" fill="#ffc94d"/></g></g>'
        + '<g class="ie-mer" style="animation-delay:150ms"><svg x="-1600" y="118" width="3840" height="100" viewBox="-1600 118 3840 100" overflow="hidden">'
        + houle(132, 12, 'ie-houle1', '#8cc7f2') + houle(146, 10, 'ie-houle2', '#4f9be0') + '</svg></g>'
        + '<path class="ie-sable" d="M-1600 204 Q-1040 194 -480 204 Q-160 192 0 205 Q160 192 320 202 T640 200 Q800 192 1120 204 Q1680 214 2240 204 V2600 H-1600Z" fill="#f3e0b8" style="animation-delay:300ms"/>'
        + '<g class="ie-tapis" style="animation-delay:600ms"><path d="M296 182 L344 182 L372 300 L268 300Z" fill="#1e88e5"/><path d="M302 205 H338 M298 230 H342 M293 255 H347 M288 280 H352" stroke="#7fbaf0" stroke-width="3"/></g>'
        + pl + '</svg></div>' + marque(TITRES.r, 1750, logo);
    },
    p: function (logo) {
      var coul = ['c1', 'c2', 'c3', 'c1', 'c4', 'c2', 'c3', 'c1', 'c2', 'c1', 'c3', 'c4', 'c2', 'c1'], h = '<div class="ie-pg">';
      for (var r = 0; r < 4; r++) for (var c = 0; c < 7; c++) {
        var t = 120 + (c + r) * 70;
        h += '<i class="ie-' + coul[(r * 3 + c * 5) % coul.length] + (c === 3 ? ' ie-jour' : '') + '" style="animation-delay:' + t + 'ms' + (c === 3 ? ',1500ms' : '') + '"></i>';
      }
      h += '<span class="ie-balai" style="animation-delay:1050ms"></span><span class="ie-anneau" style="left:' + (3 * 68 - 8) + 'px;animation-delay:1500ms,2000ms"></span></div>';
      return '<div class="ie-illu ie-p" aria-hidden="true">' + h + '</div>' + marque(TITRES.p, 1800, logo);
    },
    m: function (logo) {
      var gens = [['#8ec5ff', -235, 50], ['#ffb58a', -175, -60], ['#c3b3f7', 0, -120], ['#8ec5ff', 175, -60], ['#ffb58a', 235, 50]], h = '';
      gens.forEach(function (g, i) {
        var t = 1350 + i * 70;
        h += '<span class="ie-copie" style="--x:' + g[1] + 'px;--y:' + (g[2] - 10) + 'px;--r:' + (g[1] / 12) + 'deg;animation-delay:' + t + 'ms,' + (t + 650) + 'ms"></span>';
        h += '<span class="ie-pers" style="left:' + (320 + g[1]) + 'px;top:' + (176 + g[2]) + 'px;background:' + g[0] + ';animation-delay:' + (t + 520) + 'ms">' + SILH + '<i class="ie-ok" style="animation-delay:' + (t + 760) + 'ms"></i></span>';
        for (var d = 1; d < 5; d++) {
          h += '<span class="ie-trainee" style="left:' + (320 + g[1] * d / 5) + 'px;top:' + (165 + g[2] * d / 5 - Math.sin(d / 5 * Math.PI) * 30) + 'px;animation-delay:' + (t + d * 70) + 'ms"></span>';
        }
      });
      return '<div class="ie-illu ie-m" aria-hidden="true"><div class="ie-env"><div class="ie-dos"></div>'
        + '<div class="ie-lettre" style="animation-delay:450ms"><i style="width:60%"></i><i></i><i style="width:80%"></i></div>'
        + '<div class="ie-poche"></div><div class="ie-rabat" style="animation-delay:880ms"></div></div>' + h + '</div>'
        + marque(TITRES.m, 2000, logo);
    }
  };

  function leverCache() { document.documentElement.classList.remove('intro-attente'); }

  function introEspace(espace, options) {
    options = options || {};
    var cle = CLES[espace];
    if (!SCENES[espace]) { leverCache(); return; }
    try {
      if (sessionStorage.getItem(cle) === '1') { leverCache(); return; }
      sessionStorage.setItem(cle, '1');
    } catch (e) {}
    if (document.querySelector('.ie')) return;

    if (!document.getElementById('ie-style')) {
      var st = document.createElement('style'); st.id = 'ie-style'; st.textContent = CSS;
      document.head.appendChild(st);
    }
    var reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var el = document.createElement('div');
    el.className = 'ie' + (reduit ? ' ie-reduit' : '');
    el.setAttribute('role', 'presentation');
    var nuages = '';
    if (!reduit) [[22, 46, 120, 38], [58, 30, 90, 52], [34, 70, 160, 30]].forEach(function (n, i) {
      nuages += '<span class="ie-nuage" style="top:' + n[0] + 'px;width:' + n[2] + 'px;animation-duration:' + n[3] + 's;animation-delay:-' + (i * 11) + 's"></span>';
    });
    el.innerHTML = nuages + '<div class="ie-compo">' + SCENES[espace](options.logo || 'logo-handiplage-mot-bleu.svg') + '</div>';
    var compo = el.querySelector('.ie-compo');
    // Mise à l'échelle : la composition (640 × 520) tient dans l'écran, sans dépasser 1,05
    function ajuster() {
      var k = Math.min(1.05, (window.innerWidth - 24) / 640, (window.innerHeight - 24) / 540);
      compo.style.setProperty('--k', Math.max(.3, k).toFixed(3));
    }
    ajuster();
    window.addEventListener('resize', ajuster);
    document.body.appendChild(el);
    leverCache();

    var minuteurs = [], parti = false;
    function fermer() {
      if (parti) return; parti = true;
      minuteurs.forEach(clearTimeout);
      el.classList.add('ie-fin');
      setTimeout(function () { window.removeEventListener('resize', ajuster); el.remove(); }, 480);
    }
    el.addEventListener('click', fermer);
    if (reduit) { minuteurs.push(setTimeout(fermer, 1400)); return; }
    minuteurs.push(setTimeout(function () { compo.classList.add('ie-sortie'); }, 3300));
    minuteurs.push(setTimeout(fermer, 3550));
    setTimeout(fermer, 7000);   // sécurité : jamais d'écran bloqué
  }

  window.introEspace = introEspace;
})();
