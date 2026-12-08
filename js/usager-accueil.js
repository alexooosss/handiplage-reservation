// js/usager-accueil.js
'use strict';

function _escA(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function renderAccueil(container, inscription, showView) {
  container.innerHTML = '<div class="usager-loading">Chargement…</div>';

  try {
    var resas   = await getUserReservations(inscription.id);

    var annonce = null;
    try {
      annonce = await getActiveAnnonce();
    } catch (e) {
      console.error('Erreur chargement annonce:', e);
    }
    var now     = new Date();
    var today   = now.getFullYear() + '-'
      + String(now.getMonth() + 1).padStart(2, '0') + '-'
      + String(now.getDate()).padStart(2, '0');
    var nowMin  = now.getHours() * 60 + now.getMinutes();

    var upcoming = resas.filter(function(r) {
      if (r.statut === 'annule' || r.statut === 'suspendu') return false;
      if (r.date < today) return false;
      if (r.date === today && typeof getSlotById === 'function') {
        var slot = getSlotById(r.creneauId);
        if (slot) {
          var ep = slot.end.split(':').map(Number);
          if (nowMin >= ep[0] * 60 + ep[1]) return false;
        }
      }
      return true;
    }).sort(function(a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      var ha = getSlotById(a.creneauId), hb = getSlotById(b.creneauId);
      return String(ha ? ha.start : '').localeCompare(String(hb ? hb.start : ''));
    });
    var next    = upcoming[0] || null;

    var balance = computePassBalance(resas, PASS_QUOTA);
    var saisonDates = await getSaisonDates();
    var seasonOver = today > saisonDates.fin;

    // Créneau déjà commencé aujourd'hui : « Réservation en cours »
    var nextSlot = next ? getSlotById(next.creneauId) : null;
    var nextEnCours = !!(next && nextSlot && next.date === today && nextSlot.start <= new Date().toTimeString().slice(0, 5));
    var nextCard = next
      ? '<div class="usager-summary-card">'
      +   '<div class="usager-summary-label">' + (nextEnCours ? 'Réservation en cours' : 'Prochaine réservation') + '</div>'
      +   '<div class="usager-summary-value">' + _formatDateShort(next.date) + '</div>'
      +   '<div class="usager-summary-sub">' + _creneauLabel(next.creneauId)
      +     (next.spotId ? ' · Empl. ' + _escA(next.spotId) : '') + '</div>'
      + '</div>'
      : '<div class="usager-summary-card">'
      +   '<div class="usager-summary-label">Prochaine réservation</div>'
      +   '<div class="usager-summary-value" style="font-size:.9rem;color:#5f6368">Aucune prévue</div>'
      + '</div>';

    var pct      = balance.quota > 0 ? Math.round((balance.remaining / balance.quota) * 100) : 0;
    var fillCls  = balance.remaining === 0 ? 'empty' : balance.remaining <= 10 ? 'low' : '';
    var passCard;
    if (seasonOver) {
      var seasonCount = resas.filter(function(r) { return r.statut !== 'annule' && !suspensionRecreditee(r); }).length;
      var seasonYear  = saisonDates.fin.slice(0, 4);
      passCard = '<div class="usager-summary-card">'
        +   '<div class="usager-summary-label">Saison ' + seasonYear + '</div>'
        +   '<div class="usager-summary-value">' + seasonCount + '</div>'
        +   '<div class="usager-summary-sub">réservation' + (seasonCount > 1 ? 's' : '') + ' effectuée' + (seasonCount > 1 ? 's' : '') + ' cette saison</div>'
        + '</div>';
    } else if (inscription.passActif) {
      passCard = '<div class="usager-summary-card usager-summary-pass">'
        +   '<div class="usager-summary-label">Pass de ' + nomMoisCourant() + '</div>'
        +   '<div class="usager-summary-value">' + balance.remaining + ' <small style="font-size:.6em;font-weight:600;color:#5b6576">restante' + (balance.remaining > 1 ? 's' : '') + ' sur ' + balance.quota + '</small></div>'
        +   '<div class="usager-pass-bar-wrap" style="margin-top:8px"' + ' role="img" aria-label="' + balance.remaining + ' réservations restantes sur ' + balance.quota + '"' + '>'
        +     '<div class="usager-pass-bar-fill ' + fillCls + '" style="width:' + pct + '%"></div>'
        +   '</div>'
        +   '<div class="usager-summary-sub">' + balance.used + ' utilisée' + (balance.used > 1 ? 's' : '') + ' ce mois</div>'
        + '</div>';
    } else {
      passCard = '<div class="usager-summary-card">'
        +   '<div class="usager-summary-label">Pass</div>'
        +   '<div class="usager-summary-value" style="font-size:.9rem;color:#aaa">Non activé</div>'
        +   '<div class="usager-summary-sub">Contactez l\'équipe Handiplage</div>'
        + '</div>';
    }

    // Fermeture de la plage : bandeau dédié, affiché uniquement le jour concerné
    if (typeof annonceDuJour === 'function') annonce = annonceDuJour(annonce, today);
    var fermeture = (annonce && typeof parseFermetureAnnonce === 'function') ? parseFermetureAnnonce(annonce) : null;
    var annonceHtml = fermeture ? _fermetureBannerHtml(fermeture) : (annonce ? _annonceBannerHtml(annonce) : '');

    container.innerHTML = annonceHtml
      + '<h1 class="usager-hello">Bonjour, <span class="usager-hello-name">' + _escA(inscription.prenom) + '</span></h1>'
      // Responsable sur la plage : rempli par _majResponsable, seulement pendant un créneau en cours
      + '<p class="usager-responsable" id="usager-responsable" aria-live="polite" hidden></p>'
      + '<div class="usager-summary-row">' + nextCard + passCard + '</div>'
      // Tuiles = vrais boutons : atteignables à la touche Tab, activables avec Entrée ou Espace,
      // annoncés « bouton » par les lecteurs d'écran. Icônes décoratives (alt vide) : le libellé suffit.
      + '<nav class="usager-tiles" aria-label="Menu principal">'
      +   '<button type="button" class="usager-tile usager-tile-primary' + (inscription.passActif && !seasonOver ? '' : ' usager-tile-pass-off') + '" data-view="reserver"><span class="usager-tile-icon"><img src="icone%20r%C3%A9server.svg" alt=""></span><span class="usager-tile-label">Réserver</span>' + (inscription.passActif && !seasonOver ? '' : '<span class="usager-tile-lock" aria-hidden="true">🔒</span><span class="sr-only"> (indisponible pour le moment)</span>') + '</button>'
      +   '<button type="button" class="usager-tile" data-view="reservations"><span class="usager-tile-icon"><img src="icone%20mes%20r%C3%A9servations.svg" alt=""></span><span class="usager-tile-label">Mes réservations</span></button>'
      +   '<button type="button" class="usager-tile" data-view="compte"><span class="usager-tile-icon"><img src="icone%20mon%20compte.svg" alt=""></span><span class="usager-tile-label">Mon compte</span></button>'
      +   '<button type="button" class="usager-tile" data-view="infos"><span class="usager-tile-icon"><img src="icone%20infos.svg" alt=""></span><span class="usager-tile-label">Infos</span></button>'
      +   '<button type="button" class="usager-tile" data-view="contact"><span class="usager-tile-icon"><img src="icone%20contact.svg" alt=""></span><span class="usager-tile-label">Contact</span></button>'
      +   '<button type="button" class="usager-tile" data-view="evenements"><span class="usager-tile-icon"><img src="icone%20evenements.svg" alt=""></span><span class="usager-tile-label">Événements</span></button>'
      + '</nav>';

    var annonceToggle = container.querySelector('.usager-annonce-toggle');
    if (annonceToggle) {
      annonceToggle.addEventListener('click', function() {
        var section   = annonceToggle.closest('.usager-annonce');
        var collapsed = section.classList.toggle('is-collapsed');
        _annonceSetCollapsed(annonce.id, collapsed);
        annonceToggle.setAttribute('aria-expanded', String(!collapsed));
        annonceToggle.querySelector('.usager-annonce-toggle-label').textContent = collapsed ? 'Afficher' : 'Réduire';
      });
    }

    container.querySelectorAll('.usager-tile[data-view]').forEach(function(tile) {
      tile.addEventListener('click', function() { showView(tile.dataset.view); });
    });

    _suivreResponsable();

  } catch (e) {
    container.innerHTML = '<div class="usager-error">Erreur de chargement : ' + _escA(messageErreur(e)) + '</div>';
  }
}

// ── Responsable sur la plage ──────────────────────────────────────
// La base (fonction responsable_sur_la_plage) ne renvoie que le prénom et le nom des chef·fes
// d'équipe présent·es maintenant, et seulement pendant un créneau usager ouvert : rien entre
// les créneaux, hors saison ou pendant une fermeture. Les usagers ne lisent jamais le planning.
var _responsableMinuteur = null;

async function _majResponsable() {
  var el = document.getElementById('usager-responsable');
  if (!el) { clearInterval(_responsableMinuteur); _responsableMinuteur = null; return; }   // on a quitté l'accueil
  var liste = [];
  try {
    var res = await supabaseClient.rpc('responsable_sur_la_plage');
    if (!res.error && Array.isArray(res.data)) liste = res.data;
  } catch (e) { /* pas de réseau, ou base pas encore à jour : on n'affiche rien */ }
  var noms = liste.map(function(r) {
    return [r.prenom, String(r.nom || '').toLocaleUpperCase('fr-FR')].filter(Boolean).join(' ');
  }).filter(Boolean);
  if (!noms.length) { el.hidden = true; el.textContent = ''; return; }
  var texte = (noms.length > 1 ? 'Responsables sur la plage : ' : 'Responsable sur la plage : ')
    + (noms.length > 1 ? noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1] : noms[0]);
  if (el.textContent !== texte) el.textContent = texte;   // pas de nouvelle annonce si rien n'a changé
  el.hidden = false;
}

function _suivreResponsable() {
  _majResponsable();
  // Vérifie chaque minute : le nom change ou disparaît tout seul au changement de créneau
  if (!_responsableMinuteur) _responsableMinuteur = setInterval(_majResponsable, 60000);
}

var ANNONCE_VUE_KEY = 'handiplage_annonce_vue';
var _annonceNewCache = {};

// "Nouveau" tant que cet appareil n'a pas encore affiché cette annonce ; figé
// pour toute la session de page pour que le badge ne disparaisse pas au
// premier retour sur l'accueil.
function _annonceIsNew(id) {
  if (id in _annonceNewCache) return _annonceNewCache[id];
  var isNew = false;
  try {
    isNew = localStorage.getItem(ANNONCE_VUE_KEY) !== id;
    localStorage.setItem(ANNONCE_VUE_KEY, id);
  } catch (e) { /* stockage indisponible : pas de badge */ }
  _annonceNewCache[id] = isNew;
  return isNew;
}

var ANNONCE_REDUITE_KEY = 'handiplage_annonce_reduite';

// Mémorise la réduction pour CETTE annonce uniquement : une nouvelle annonce
// s'affiche toujours dépliée.
function _annonceIsCollapsed(id) {
  try { return localStorage.getItem(ANNONCE_REDUITE_KEY) === id; } catch (e) { return false; }
}

function _annonceSetCollapsed(id, collapsed) {
  try {
    if (collapsed) localStorage.setItem(ANNONCE_REDUITE_KEY, id);
    else localStorage.removeItem(ANNONCE_REDUITE_KEY);
  } catch (e) { /* stockage indisponible : réduction non mémorisée */ }
}

function _fermetureBannerHtml(f) {
  return '<section class="usager-fermeture" role="alert" aria-labelledby="usager-fermeture-title">'
    +   '<span class="usager-fermeture-icon" aria-hidden="true">'
    +     '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'
    +       '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'
    +     '</svg>'
    +   '</span>'
    +   '<div>'
    +     '<p class="usager-fermeture-title" id="usager-fermeture-title">Handiplage fermée aujourd\'hui</p>'
    +     (f.message ? '<p class="usager-fermeture-text">' + _escA(f.message).replace(/\n/g, '<br>') + '</p>' : '')
    +   '</div>'
    + '</section>';
}

function _annonceBannerHtml(annonce) {
  var d = new Date(annonce.createdAt);
  var dateCourte  = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  var dateLongue  = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  var collapsed   = _annonceIsCollapsed(annonce.id);
  return '<section class="usager-annonce' + (collapsed ? ' is-collapsed' : '') + '" aria-labelledby="usager-annonce-title">'
    +   '<div class="usager-annonce-aside">'
    +     '<span class="usager-annonce-icon" aria-hidden="true">'
    +       '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    +         '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>'
    +       '</svg>'
    +     '</span>'
    +     '<time class="usager-annonce-date" datetime="' + _escA(annonce.createdAt) + '" aria-label="Publiée le ' + dateLongue + '">' + dateCourte + '</time>'
    +   '</div>'
    +   '<div class="usager-annonce-body">'
    +     '<div class="usager-annonce-hd">'
    +       '<p class="usager-annonce-title" id="usager-annonce-title">Annonce de l\'équipe Handiplage</p>'
    +       (_annonceIsNew(annonce.id) ? '<span class="usager-annonce-new">Nouveau</span>' : '')
    +       '<button type="button" class="usager-annonce-toggle" aria-expanded="' + !collapsed + '" aria-controls="usager-annonce-text">'
    +         '<span class="usager-annonce-toggle-label">' + (collapsed ? 'Afficher' : 'Réduire') + '</span>'
    +         '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>'
    +       '</button>'
    +     '</div>'
    +     '<p class="usager-annonce-text" id="usager-annonce-text">' + _escA(annonce.contenu).replace(/\n/g, '<br>') + '</p>'
    +   '</div>'
    + '</section>';
}

function _formatDateShort(iso) {
  var d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
}

function _creneauLabel(id) {
  var slot = (typeof getSlotById === 'function') ? getSlotById(id) : null;
  return slot ? slot.label : ('Créneau ' + id);
}
