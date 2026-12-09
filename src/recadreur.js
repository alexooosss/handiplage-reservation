/* Recadreur de photo du trombinoscope. Même code que handiplage-reservation/js/recadreur.js */
export const recadrerPhoto = (function () {
  /* Recadreur de photo du trombinoscope (même code sur le site Réservations et le Planning).
     recadrerPhoto(fichier) ouvre une fenêtre : la photo se place dans un carré (glisser, curseur de zoom,
     flèches du clavier), puis renvoie un JPEG carré de 400 × 400 px, ou null si la personne annule. */
  var SORTIE = 400;
  var CSS = ''
    + '.rcd-fond{position:fixed;inset:0;z-index:10000;background:rgb(10 18 40 / .62);display:grid;place-items:center;padding:16px}'
    + '.rcd-boite{background:#fff;color:#1a2340;border-radius:16px;max-width:380px;width:100%;padding:20px;box-shadow:0 20px 60px rgb(0 0 0 / .3);font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}'
    + '.rcd-boite h2{margin:0 0 6px;font-size:18px}'
    + '.rcd-aide{margin:0 0 14px;color:#4a5578;font-size:13.5px}'
    + '.rcd-vue{display:block;margin:0 auto;border-radius:14px;touch-action:none;cursor:grab;background:#e9edf5;outline-offset:3px}'
    + '.rcd-vue:active{cursor:grabbing}'
    + '.rcd-vue:focus-visible{outline:3px solid #1d4ed8}'
    + '.rcd-zoom{display:flex;align-items:center;gap:10px;margin:14px 0 4px;font-size:13.5px}'
    + '.rcd-zoom input{flex:1;accent-color:#1d4ed8}'
    + '.rcd-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px;flex-wrap:wrap}'
    + '.rcd-btn{min-height:40px;padding:0 16px;border-radius:10px;font:600 14.5px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;border:1px solid #c9d1e3;background:#fff;color:#1a2340}'
    + '.rcd-btn.ok{background:#1a2340;border-color:#1a2340;color:#fff}'
    + '.rcd-btn:focus-visible{outline:3px solid #1d4ed8;outline-offset:2px}';

  function styles() {
    if (document.getElementById('rcd-styles')) return;
    var s = document.createElement('style');
    s.id = 'rcd-styles';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function charger(fichier) {
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(fichier);
      var img = new Image();
      img.onload = function () { ok({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('Cette photo ne s’ouvre pas ici (format HEIC d’iPhone ?). Choisissez une photo JPEG ou PNG, ou faites une capture d’écran de la photo.')); };
      img.src = url;
    });
  }

  return function recadrerPhoto(fichier) {
    if (!fichier || !/^image\//.test(fichier.type || '') && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(fichier.name || '')) {
      return Promise.reject(new Error('Choisissez une photo (JPEG ou PNG).'));
    }
    if (fichier.size > 25 * 1024 * 1024) return Promise.reject(new Error('Photo trop lourde (25 Mo au plus).'));
    styles();
    return charger(fichier).then(function (ch) {
      return new Promise(function (resoudre) {
        var img = ch.img, W = img.naturalWidth, H = img.naturalHeight;
        var V = Math.max(200, Math.min(300, window.innerWidth - 80));
        var dpr = Math.min(window.devicePixelRatio || 1, 3);
        var base = V / Math.min(W, H), z = 1;
        var cx = W / 2, cy = Math.min(H / 2, Math.max(H * 0.42, Math.min(W, H) / 2));
        var avant = document.activeElement;

        var fond = document.createElement('div');
        fond.className = 'rcd-fond';
        fond.innerHTML = '<div class="rcd-boite" role="dialog" aria-modal="true" aria-labelledby="rcd-titre" aria-describedby="rcd-aide">'
          + '<h2 id="rcd-titre">Cadrer la photo</h2>'
          + '<p class="rcd-aide" id="rcd-aide">Faites glisser la photo pour placer le visage au centre, puis zoomez avec le curseur. Au clavier : flèches pour déplacer, + et − pour zoomer.</p>'
          + '<canvas class="rcd-vue" tabindex="0" role="img" aria-label="Aperçu de la photo cadrée"></canvas>'
          + '<label class="rcd-zoom"><span>Zoom</span><input type="range" min="1" max="4" step="0.01" value="1"></label>'
          + '<div class="rcd-actions"><button type="button" class="rcd-btn" data-r="non">Annuler</button><button type="button" class="rcd-btn ok" data-r="oui">Valider la photo</button></div>'
          + '</div>';
        document.body.appendChild(fond);
        var vue = fond.querySelector('canvas'), zoom = fond.querySelector('input');
        vue.width = V * dpr; vue.height = V * dpr; vue.style.width = V + 'px'; vue.style.height = V + 'px';
        var ctx = vue.getContext('2d');

        function echelle() { return base * z; }
        function borner() {
          var demi = V / (2 * echelle());
          cx = Math.min(W - demi, Math.max(demi, cx));
          cy = Math.min(H - demi, Math.max(demi, cy));
        }
        function dessiner() {
          borner();
          var demi = V / (2 * echelle());
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, vue.width, vue.height);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, cx - demi, cy - demi, 2 * demi, 2 * demi, 0, 0, vue.width, vue.height);
          // Repère : cercle de la photo de profil
          ctx.strokeStyle = 'rgba(255,255,255,.85)';
          ctx.lineWidth = 2 * dpr;
          ctx.setLineDash([6 * dpr, 6 * dpr]);
          ctx.beginPath(); ctx.arc(vue.width / 2, vue.height / 2, vue.width / 2 - 2 * dpr, 0, Math.PI * 2); ctx.stroke();
        }
        function zoomer(nz) {
          z = Math.min(4, Math.max(1, nz));
          zoom.value = String(z);
          dessiner();
        }

        var tire = null;
        vue.addEventListener('pointerdown', function (e) { tire = { x: e.clientX, y: e.clientY }; vue.setPointerCapture(e.pointerId); });
        vue.addEventListener('pointermove', function (e) {
          if (!tire) return;
          cx -= (e.clientX - tire.x) / echelle(); cy -= (e.clientY - tire.y) / echelle();
          tire = { x: e.clientX, y: e.clientY };
          dessiner();
        });
        vue.addEventListener('pointerup', function () { tire = null; });
        vue.addEventListener('pointercancel', function () { tire = null; });
        vue.addEventListener('wheel', function (e) { e.preventDefault(); zoomer(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
        vue.addEventListener('keydown', function (e) {
          var pas = 12 / echelle();
          if (e.key === 'ArrowLeft') cx -= pas; else if (e.key === 'ArrowRight') cx += pas;
          else if (e.key === 'ArrowUp') cy -= pas; else if (e.key === 'ArrowDown') cy += pas;
          else if (e.key === '+' || e.key === '=') return zoomer(z * 1.1);
          else if (e.key === '-' || e.key === '−') return zoomer(z / 1.1);
          else return;
          e.preventDefault(); dessiner();
        });
        zoom.addEventListener('input', function () { zoomer(Number(zoom.value)); });

        function fermer(blob) {
          document.removeEventListener('keydown', clavier, true);
          fond.remove();
          URL.revokeObjectURL(ch.url);
          if (avant && avant.focus) try { avant.focus(); } catch (x) { /* élément disparu */ }
          resoudre(blob);
        }
        function clavier(e) {
          if (e.key === 'Escape') { e.preventDefault(); fermer(null); return; }
          if (e.key !== 'Tab') return;
          var f = [vue, zoom].concat([].slice.call(fond.querySelectorAll('button')));
          var i = f.indexOf(document.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
          else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        }
        document.addEventListener('keydown', clavier, true);
        fond.querySelector('[data-r="non"]').addEventListener('click', function () { fermer(null); });
        fond.querySelector('[data-r="oui"]').addEventListener('click', function () {
          borner();
          var demi = V / (2 * echelle());
          var c = document.createElement('canvas');
          c.width = SORTIE; c.height = SORTIE;
          var x = c.getContext('2d');
          x.fillStyle = '#fff'; x.fillRect(0, 0, SORTIE, SORTIE);
          x.imageSmoothingQuality = 'high';
          x.drawImage(img, cx - demi, cy - demi, 2 * demi, 2 * demi, 0, 0, SORTIE, SORTIE);
          c.toBlob(function (b) { fermer(b); }, 'image/jpeg', 0.86);
        });
        dessiner();
        vue.focus();
      });
    });
  };
})()
;
