// js/usager-reserver.js
'use strict';

function _escR(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Pictos des messages (traits, couleur héritée)
var _MSG_ICONES = {
  saison: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 30a14 14 0 0 1 28 0"/><path d="M24 8v4M9.9 13.9l2.8 2.8M38.1 13.9l-2.8 2.8M4 30h4M40 30h4"/><path d="M4 37c4 0 4-2.5 8-2.5s4 2.5 8 2.5 4-2.5 8-2.5 4 2.5 8 2.5 4-2.5 8-2.5"/><path d="M8 43c4 0 4-2.5 8-2.5s4 2.5 8 2.5 4-2.5 8-2.5 4 2.5 8 2.5"/></svg>',
  pass:   '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="10" y="21" width="28" height="21" rx="5"/><path d="M16 21v-6a8 8 0 0 1 16 0v6"/><path d="M24 30v5"/></svg>',
  pause:  '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="10" width="36" height="32" rx="6"/><path d="M6 19h36M16 6v8M32 6v8"/><path d="M20 26v10M28 26v10"/></svg>',
};

// Message plein écran de la page Réserver (saison terminée, pass inactif, réservations suspendues)
// o = { ton: 'bleu'|'orange', icone, surtitre, titre, texte (HTML), infos: [[libellé, valeur HTML]], actions: [[libellé, vue, principal]] }
function _blocMessage(container, showView, o) {
  container.innerHTML = '<button class="usager-back" id="back-accueil-msg">← Accueil</button>'
    + '<div class="um um-' + (o.ton || 'bleu') + '">'
    +   '<div class="um-haut">'
    +     '<div class="um-icone">' + (_MSG_ICONES[o.icone] || '') + '</div>'
    +     '<div><div class="um-surtitre">' + o.surtitre + '</div><h2 class="um-titre">' + o.titre + '</h2></div>'
    +   '</div>'
    +   '<div class="um-corps">'
    +     '<p class="um-texte">' + o.texte + '</p>'
    +     (o.infos && o.infos.length ? '<div class="um-infos">' + o.infos.map(function(i) {
            return '<div class="um-info"><small>' + i[0] + '</small><b>' + i[1] + '</b></div>';
          }).join('') + '</div>' : '')
    +     (o.actions && o.actions.length ? '<div class="um-actions">' + o.actions.map(function(a) {
            return '<button type="button" class="um-btn' + (a[2] ? ' principal' : '') + '" data-vue="' + a[1] + '">' + a[0] + '</button>';
          }).join('') + '</div>' : '')
    +   '</div>'
    + '</div>';
  container.querySelector('#back-accueil-msg').addEventListener('click', function() { showView('accueil'); });
  container.querySelectorAll('.um-btn').forEach(function(b) {
    b.addEventListener('click', function() { showView(b.dataset.vue); });
  });
}

async function renderReserver(container, inscription, showView) {
  if (!inscription.passActif) {
    _blocMessage(container, showView, {
      ton: 'bleu', icone: 'pass', surtitre: 'Réservation en ligne', titre: 'Pass non activé',
      texte: 'La réservation en ligne est réservée aux usagers disposant d\'un <strong>pass Handiplage actif</strong>. L\'équipe peut l\'activer pour vous.',
      actions: [['Contacter l\'équipe', 'contact', true], ['Infos pratiques', 'infos']],
    });
    return;
  }

  container.innerHTML = '<div class="usager-loading">Chargement des disponibilités…</div>';

  try {
    var todayISO = _localTodayISO();
    var saisonDates = await getSaisonDates();
    // Saison terminée : plus aucune réservation possible au-delà de la fermeture de la plage
    if (todayISO > saisonDates.fin) {
      var finLabel = new Date(saisonDates.fin + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
      var anneeSuivante = Number(saisonDates.fin.slice(0, 4)) + 1;
      _blocMessage(container, showView, {
        ton: 'bleu', icone: 'saison', surtitre: 'À l\'année prochaine', titre: 'La saison est terminée',
        texte: 'La Handiplage est fermée jusqu\'à l\'été prochain. Les réservations en ligne rouvriront avec la nouvelle saison.',
        infos: [['Fermeture', finLabel], ['Prochaine saison', 'Été ' + anneeSuivante + ', dates annoncées ici']],
        actions: [['Mes réservations', 'reservations', true], ['Nous contacter', 'contact']],
      });
      return;
    }
    // Vérification blocage absences avant tout chargement
    var absents = await getAbsentsThisMonth(inscription.id);
    if (isAbsenceBlocked(inscription, absents)) {
      var nextMonthDate = new Date();
      nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);
      nextMonthDate.setDate(1);
      var nextMonthStr = nextMonthDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      _blocMessage(container, showView, {
        ton: 'orange', icone: 'pause', surtitre: 'Règle des absences', titre: 'Réservations suspendues',
        texte: 'Vous avez <strong>' + absents + ' absences sans prévenir</strong> ce mois-ci. Conformément au règlement, vos réservations sont suspendues jusqu\'à la fin du mois, et celles qui étaient à venir ont été annulées pour libérer les places. Vous pouvez continuer à venir à la Handiplage <strong>sans réservation</strong>. Si une absence a une raison, écrivez-nous : l\'équipe peut lever la suspension.',
        infos: [['Absences ce mois', absents + ' / 3'], ['Réactivation automatique', nextMonthStr]],
        actions: [['Écrire au staff', 'contact', true], ['Mes réservations', 'reservations']],
      });
      return;
    }

    var today   = new Date();
    // Date locale (évite le décalage UTC+2 qui renverrait hier)
    var fromISO = today.getFullYear() + '-'
      + String(today.getMonth() + 1).padStart(2, '0') + '-'
      + String(today.getDate()).padStart(2, '0');
    var toDate  = new Date(today);
    toDate.setMonth(toDate.getMonth() + 1); // +1 mois exact → API exclusive → dernier jour visible = J+30
    var toISO   = toDate.getFullYear() + '-'
      + String(toDate.getMonth() + 1).padStart(2, '0') + '-'
      + String(toDate.getDate()).padStart(2, '0');
    // Ne jamais proposer de créneau après la fermeture de la plage
    toISO = clampToSeasonEnd(toISO, saisonDates.fin);

    var days = await getAvailableDays(fromISO, toISO, inscription.id);
    // Éliminer les jours passés ou hors saison (sécurité si l'API en renvoie)
    var dateKeys = Object.keys(days).sort().filter(function(d) { return d >= fromISO && d <= saisonDates.fin; });

    var selectedDate = dateKeys[0];
    _renderReserverContent(container, inscription, showView, days, dateKeys, selectedDate);

  } catch (e) {
    container.innerHTML = '<div class="usager-error">Erreur : ' + _escR(messageErreur(e)) + '</div>';
  }
}

function _renderReserverContent(container, inscription, showView, days, dateKeys, selectedDate, sens) {
  var dayFr    = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var monthsFr = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];

  // Jours = vrais boutons (clavier + lecteur d'écran). Le libellé lu est la date en toutes
  // lettres et la disponibilité ; l'affichage abrégé (« lun. 6 ») est masqué aux lecteurs d'écran.
  var weekBar = '<div class="usager-week-wrap">'
    + '<button type="button" class="usager-week-fleche g" tabindex="-1" aria-hidden="true">‹</button>'
    + '<button type="button" class="usager-week-fleche d" tabindex="-1" aria-hidden="true">›</button>'
    + '<div class="usager-week-bar" role="group" aria-label="Choisir un jour">';
  var lastMonth = -1;
  dateKeys.forEach(function(dateISO) {
    var d        = new Date(dateISO + 'T00:00:00');
    var slots    = _filterSlotsByCutoff(days[dateISO], dateISO);
    var hasAvail = slots.some(function(s) { return s.available; });
    var restantes = slots.reduce(function(n, s) { return n + (s.available && !s.dayLimit ? (s.remaining || 0) : 0); }, 0);
    var peu      = hasAvail && restantes > 0 && restantes <= _PEU_DE_PLACES;
    var cls      = hasAvail ? (dateISO === selectedDate ? 'selected available' : 'available') : 'full';
    if (dateISO === selectedDate) cls = hasAvail ? 'selected available' : 'selected full';
    // Séparateur de mois (décoratif : le mois est déjà dans le libellé de chaque jour)
    if (d.getMonth() !== lastMonth) {
      weekBar += '<div class="usager-month-sep" aria-hidden="true">' + monthsFr[d.getMonth()] + '</div>';
      lastMonth = d.getMonth();
    }
    // Nom lu = texte affiché (« mar. 13 ») complété en texte masqué (« juillet, complet ») :
    // la commande vocale fonctionne avec ce qui est écrit sur le bouton (RGAA 11.9)
    var moisLu = d.toLocaleDateString('fr-FR', { month: 'long' });
    weekBar += '<button type="button" class="usager-day-btn ' + cls + '" data-date="' + dateISO + '"'
      + ' aria-pressed="' + (dateISO === selectedDate) + '">'
      + '<span class="usager-day-letter">' + dayFr[d.getDay()] + '</span>'
      + '<span class="usager-day-num">' + d.getDate() + '</span>'
      + '<span class="sr-only"> ' + moisLu + (hasAvail ? (peu ? ', peu de places' : ', places disponibles') : ', complet') + '</span>'
      + (hasAvail ? '<span class="usager-day-dot' + (peu ? ' peu' : '') + '" aria-hidden="true"></span>' : '<span class="usager-day-vide" aria-hidden="true"></span>')
      + '</button>';
  });
  weekBar += '</div></div>';

  var slotsHtml = _renderSlots(days[selectedDate] || [], selectedDate);

  var selD = new Date(selectedDate + 'T00:00:00');
  var selLabel = selD.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long' });

  container.innerHTML = '<button class="usager-back" id="back-accueil">← Accueil</button>'
    + weekBar
    + '<div class="usager-jour-cadre"><div class="usager-jour' + (sens ? ' usager-jour-' + sens : '') + '">'
    + '<div class="usager-card-title">' + selLabel.charAt(0).toUpperCase() + selLabel.slice(1) + '</div>'
    + '<div id="slots-list">' + slotsHtml + '</div>'
    + '</div></div>';

  container.querySelector('#back-accueil').addEventListener('click', function() { showView('accueil'); });

  var barre = container.querySelector('.usager-week-bar');
  _barreGlissable(barre);
  _barreFondu(barre);

  container.querySelectorAll('.usager-day-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      if (barre && barre._glisse) return;            // fin d'un glisser à la souris : pas un choix de jour
      if (btn.dataset.date === selectedDate) return;
      // Le contenu du jour arrive par la droite (jour suivant) ou par la gauche (jour précédent)
      var sensNouveau = btn.dataset.date > selectedDate ? 'suiv' : 'prec';
      selectedDate = btn.dataset.date;
      var savedScroll = (container.querySelector('.usager-week-bar') || {}).scrollLeft || 0;
      var ancien = container.querySelector('.usager-jour');
      var ancienHtml = ancien ? ancien.innerHTML : '';
      _renderReserverContent(container, inscription, showView, days, dateKeys, selectedDate, sensNouveau);
      // L'ancien jour sort entièrement du côté opposé pendant que le nouveau entre
      var cadre = container.querySelector('.usager-jour-cadre');
      _cascade(container.querySelector('.usager-jour'));
      if (cadre && ancienHtml) {
        var sortant = document.createElement('div');
        sortant.className = 'usager-jour usager-jour-sortant usager-jour-sort-' + sensNouveau;
        sortant.setAttribute('aria-hidden', 'true');
        sortant.innerHTML = ancienHtml;
        cadre.appendChild(sortant);
        _cascade(sortant);
        setTimeout(function() { if (sortant.isConnected) sortant.remove(); }, 1200);
      }
      var newBar = container.querySelector('.usager-week-bar');
      if (newBar) newBar.scrollLeft = savedScroll;
      // La page vient d'être redessinée : on remet le focus sur le jour choisi,
      // sinon une personne au clavier ou au lecteur d'écran repartirait du haut de la page.
      var jourChoisi = container.querySelector('.usager-day-btn[data-date="' + selectedDate + '"]');
      if (jourChoisi) jourChoisi.focus({ preventScroll: true });
    });
  });

  container.querySelectorAll('.usager-slot-card:not(.full):not(.booked)').forEach(function(card) {
    card.addEventListener('click', function() {
      var creneauId  = parseInt(card.dataset.creneauId);
      var creneauObj = (days[selectedDate] || []).find(function(s) { return s.creneauId === creneauId; });
      if (!creneauObj) return;
      renderConfirmation(container, inscription, showView, {
        dateISO:    selectedDate,
        creneauId:  creneauId,
        label:      creneauObj.label,
        heureDebut: creneauObj.heureDebut,
        heureFin:   creneauObj.heureFin,
      });
    });
  });

  container.querySelectorAll('.usager-slot-card.booked').forEach(function(card) {
    card.addEventListener('click', function() {
      var creneauId  = parseInt(card.dataset.creneauId);
      var resaId     = card.dataset.resaId;
      var creneauObj = (days[selectedDate] || []).find(function(s) { return s.creneauId === creneauId; });
      if (!creneauObj) return;
      _renderResaManage(container, inscription, showView, {
        resaId:     resaId,
        resaStatut: creneauObj.resaStatut,
        dateISO:    selectedDate,
        dateLabel:  selLabel,
        label:      creneauObj.label,
        heureDebut: creneauObj.heureDebut,
        heureFin:   creneauObj.heureFin,
      });
    });
  });
}

// Changement de jour : le titre puis chaque créneau partent l'un après l'autre (cascade)
function _cascade(jour) {
  if (!jour) return;
  var elts = jour.querySelectorAll('.usager-card-title, #slots-list > *');
  for (var i = 0; i < elts.length; i++) elts[i].style.animationDelay = (i * 0.06).toFixed(2) + 's';
}

// Ordinateur : la barre des jours se fait glisser à la souris (main), et la molette la fait défiler
// de gauche à droite. Au doigt, le défilement natif reste inchangé.
// Seuil « peu de places » pour une journée (toutes les places restantes des créneaux réservables)
var _PEU_DE_PLACES = 5;

// Fondu + flèche sur le bord où il reste des jours cachés ; la flèche fait défiler d'une bonne partie de la barre
function _barreFondu(barre) {
  if (!barre) return;
  var cadre = barre.parentElement;
  if (!cadre || !cadre.classList.contains('usager-week-wrap')) return;
  function maj() {
    var max = barre.scrollWidth - barre.clientWidth;
    cadre.classList.toggle('peut-g', barre.scrollLeft > 4);
    cadre.classList.toggle('peut-d', barre.scrollLeft < max - 4);
  }
  barre.addEventListener('scroll', maj, { passive: true });
  window.addEventListener('resize', maj);
  cadre.querySelectorAll('.usager-week-fleche').forEach(function(f) {
    f.addEventListener('click', function() {
      var pas = Math.max(160, barre.clientWidth * 0.7) * (f.classList.contains('g') ? -1 : 1);
      barre.scrollBy({ left: pas, behavior: 'smooth' });
    });
  });
  maj();
  requestAnimationFrame(maj);
}

function _barreGlissable(barre) {
  if (!barre) return;
  var depart = null;
  barre.addEventListener('pointerdown', function(e) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    depart = { x: e.clientX, scroll: barre.scrollLeft };
    barre._glisse = false;
  });
  barre.addEventListener('pointermove', function(e) {
    if (!depart) return;
    var dx = e.clientX - depart.x;
    if (!barre._glisse && Math.abs(dx) > 5) {
      barre._glisse = true;
      barre.classList.add('glisse');
      try { barre.setPointerCapture(e.pointerId); } catch (err) {}
    }
    if (barre._glisse) barre.scrollLeft = depart.scroll - dx;
  });
  function finir() {
    if (!depart) return;
    depart = null;
    barre.classList.remove('glisse');
    // Le clic qui suit le relâchement est ignoré, puis la barre redevient cliquable
    setTimeout(function() { barre._glisse = false; }, 0);
  }
  barre.addEventListener('pointerup', finir);
  barre.addEventListener('pointercancel', finir);
  barre.addEventListener('wheel', function(e) {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || barre.scrollWidth <= barre.clientWidth) return;
    e.preventDefault();
    barre.scrollLeft += e.deltaY;
  }, { passive: false });
}

var _SLOT_COLORS = ['#1565c0', '#2e7d32', '#e65100', '#6a1b9a', '#f9a825'];

function _localTodayISO() {
  var d = new Date();
  return d.getFullYear() + '-'
    + String(d.getMonth() + 1).padStart(2, '0') + '-'
    + String(d.getDate()).padStart(2, '0');
}

// Filtre les créneaux d'aujourd'hui : supprime ceux qui débutent dans moins d'1h.
// Les créneaux déjà réservés par l'usager restent visibles (gestion annulation).
function _filterSlotsByCutoff(slots, dateISO) {
  if (dateISO !== _localTodayISO()) return slots || [];
  var cutoff = new Date(Date.now() + 60 * 60 * 1000); // maintenant + 1h
  return (slots || []).filter(function(s) {
    if (s.userBooked) return true;
    if (!s.heureDebut) return true;
    var parts = s.heureDebut.split(':').map(Number);
    var start = new Date();
    start.setHours(parts[0], parts[1] || 0, 0, 0);
    return start > cutoff;
  });
}

function _renderSlots(slots, dateISO) {
  slots = _filterSlotsByCutoff(slots, dateISO);
  if (!slots || slots.length === 0) {
    return '<div class="usager-empty">Aucun créneau disponible pour cette journée.</div>';
  }
  return slots.map(function(s) {
    var cls    = s.userBooked ? 'booked' : (s.dayLimit || !s.available) ? 'full' : '';
    // Couleur : place du créneau dans la journée (grille horaire), comme au Planning
    var pos    = Math.max(0, slotsDuJour(dateISO).findIndex(function(x) { return x.id === s.creneauId; })) % _SLOT_COLORS.length;
    var color  = _SLOT_COLORS[pos];
    var resaAttr = s.resaId ? ' data-resa-id="' + s.resaId + '"' : '';
    // Créneau réservable ou déjà réservé (cliquable pour le gérer) = vrai bouton ;
    // créneau complet ou fermé = simple texte, lu mais pas activable.
    if (s.userBooked) {
      return '<button type="button" class="usager-slot-card usager-slot-c' + s.creneauId + ' booked" data-creneau-id="' + s.creneauId + '"' + resaAttr + ' style="--c:' + color + ';border-left:4px solid ' + color + ';cursor:pointer">'
        + '<span class="usager-slot-dot" style="background:' + color + '" aria-hidden="true"></span>'
        + '<span class="usager-slot-body usager-slot-body-booked">'
        +   '<span class="usager-slot-label">' + _escR(s.label) + '</span> '
        +   '<span class="usager-slot-badge booked-badge">✓ Réservé<span class="sr-only"> : voir ou annuler</span></span>'
        + '</span>'
        + '</button>';
    }
    var badge = s.ferme
      ? '<span class="usager-slot-badge full-badge">Plage fermée</span>'
      : s.dayLimit
      ? '<span class="usager-slot-badge full-badge">Limite journalière atteinte</span>'
      : !s.available
        ? '<span class="usager-slot-badge full-badge">Complet</span>'
        : '';
    var places = badge ? '' : '<span class="usager-slot-places' + (s.remaining <= 3 ? ' peu' : '') + '"><b>' + s.remaining + '</b> place' + (s.remaining > 1 ? 's' : '') + '</span>'
      + '<span class="usager-slot-cta" aria-hidden="true">Réserver</span>';
    var balise = cls === 'full' ? 'div' : 'button type="button"';
    return '<' + balise + ' class="usager-slot-card usager-slot-c' + s.creneauId + ' ' + cls + '" data-creneau-id="' + s.creneauId + '" style="--c:' + color + ';border-left:4px solid ' + color + '">'
      + '<span class="usager-slot-dot" style="background:' + color + '" aria-hidden="true"></span>'
      + '<span class="usager-slot-body">'
      +   '<span class="usager-slot-label">' + _escR(s.label) + '</span> '
      +   badge
      + '</span>'
      + places
      + '</' + (cls === 'full' ? 'div' : 'button') + '>';
  }).join('');
}

// ── Billet de réservation ─────────────────────────────────────────
// Une seule carte pour valider un créneau, voir la réservation confirmée ou gérer une réservation :
// calendrier (jour, date, mois), horaire en gros, date en toutes lettres, puis le détail et les boutons.
var BILLET_JOURS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
var BILLET_MOIS  = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
var BILLET_MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function _billetDateLongue(iso) {
  var d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
// etat : { ton: 'ok' | 'info' | 'ambre' | 'gris', texte } (bandeau en haut du billet, facultatif)
function _billetHtml(dateISO, label, etat, corps, actions) {
  var d = new Date(dateISO + 'T12:00:00');
  return '<section class="usager-card billet" aria-labelledby="billet-heure">'
    + (etat ? '<p class="billet-etat ' + etat.ton + '" role="status">' + etat.texte + '</p>' : '')
    + '<div class="billet-tete">'
    +   '<div class="usager-evt-cal billet-cal" aria-hidden="true"><span>' + BILLET_JOURS[d.getDay()] + '</span><b>' + d.getDate() + '</b><span>' + BILLET_MOIS[d.getMonth()] + '</span></div>'
    +   '<div class="billet-quand"><h2 class="billet-heure" id="billet-heure">' + _escR(String(label).replace(/^0/, '').replace(/–\s*0/, '– ')) + '</h2>'
    +     '<p class="billet-date">' + _billetDateLongue(dateISO) + '</p>'
    +     '<p class="billet-lieu">Handiplage d’Antibes · Bd James Wyllie</p></div>'
    + '</div>'
    + (corps ? '<div class="billet-corps">' + corps + '</div>' : '')
    + (actions ? '<div class="billet-actions">' + actions + '</div>' : '')
    + '</section>';
}
// Jauge du pass : « 15 → 14 restantes » (avant → après la réservation). Le pass est celui du mois
// où l'on réserve (pas celui de la date réservée), voir passUtilise dans js/slots.js.
function _billetPassHtml(avant, apres) {
  var mois = BILLET_MOIS_LONG[new Date().getMonth()];
  var pct = function (n) { return Math.max(0, Math.min(100, n / PASS_QUOTA * 100)); };
  return '<div class="billet-pass">'
    + '<div class="billet-pass-ligne"><span>Pass ' + (/^[aeiou]/.test(mois) ? 'd’' : 'de ') + mois + '</span>'
    + '<span><b>' + (avant === apres ? apres : avant + ' → ' + apres) + '</b> restante' + (apres > 1 ? 's' : '') + ' sur ' + PASS_QUOTA + '</span></div>'
    + '<div class="billet-jauge" aria-hidden="true"><i style="width:' + pct(apres) + '%"></i>'
    + (avant !== apres ? '<i class="utilisee" style="width:' + (pct(avant) - pct(apres)) + '%"></i>' : '') + '</div>'
    + '</div>';
}
var BILLET_RAPPEL = '<ul class="billet-rappel">'
  + '<li>1 place : vous et <b>2 accompagnants</b> maximum</li>'
  + '<li>Arrivée au plus tard <b>30 min</b> après le début du créneau</li></ul>';
// Annulation en deux temps : bouton, puis « Oui, annuler / Non, garder » dans un encadré ambre
var BILLET_ANNULER = '<button type="button" class="usager-btn billet-btn billet-btn-annuler" id="billet-annuler">Annuler cette réservation</button>'
  + '<div class="billet-annul" id="billet-annul" hidden>'
  +   '<p>Annuler cette réservation ? La place sera libérée.</p>'
  +   '<div class="billet-annul-btns"><button type="button" class="usager-btn usager-btn-ghost billet-btn" id="billet-annul-non">Non, garder</button>'
  +   '<button type="button" class="usager-btn billet-btn billet-btn-oui" id="billet-annul-oui">Oui, annuler</button></div>'
  +   '<p class="billet-err" id="billet-annul-err" role="alert"></p>'
  + '</div>';

function _brancherAnnulation(container, inscription, showView, params, resaId) {
  var bouton = container.querySelector('#billet-annuler'), boite = container.querySelector('#billet-annul');
  if (!bouton) return;
  bouton.addEventListener('click', function () { bouton.hidden = true; boite.hidden = false; container.querySelector('#billet-annul-non').focus(); });
  container.querySelector('#billet-annul-non').addEventListener('click', function () { boite.hidden = true; bouton.hidden = false; bouton.focus(); });
  container.querySelector('#billet-annul-oui').addEventListener('click', async function () {
    var btn = this, err = container.querySelector('#billet-annul-err');
    btn.disabled = true; btn.textContent = 'Annulation…'; err.textContent = '';
    try {
      await cancelUserReservation(resaId);
      container.innerHTML = '<button class="usager-back" id="back-reserver">← Réserver</button>'
        + _billetHtml(params.dateISO, params.label, { ton: 'gris', texte: 'Réservation annulée' }, '<p class="billet-note">La place est libérée pour quelqu’un d’autre.</p>',
            '<button type="button" class="usager-btn usager-btn-ghost billet-btn" id="billet-accueil">Accueil</button>'
          + '<button type="button" class="usager-btn usager-btn-primary billet-btn" id="billet-refaire">＋ Faire une réservation</button>');
      container.querySelector('#back-reserver').addEventListener('click', function () { renderReserver(container, inscription, showView); });
      container.querySelector('#billet-refaire').addEventListener('click', function () { renderReserver(container, inscription, showView); });
      container.querySelector('#billet-accueil').addEventListener('click', function () { showView('accueil'); });
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Oui, annuler';
      err.textContent = messageErreur(e) || 'Impossible d’annuler.';
    }
  });
}

// Réservation déjà faite (créneau « réservé » touché dans la liste)
function _renderResaManage(container, inscription, showView, params) {
  var etats = {
    attente: { ton: 'info', texte: 'Réservation à venir' },
    present: { ton: 'ok', texte: '✓ Présence enregistrée par l’équipe' },
    parti:   { ton: 'ok', texte: '✓ Présence enregistrée par l’équipe' },
    absent:  { ton: 'ambre', texte: 'Absence enregistrée : contactez l’équipe si besoin' },
  };
  var aVenir = params.resaStatut === 'attente';
  container.innerHTML = '<button class="usager-back" id="back-reserver">← Retour</button>'
    + _billetHtml(params.dateISO, params.label, etats[params.resaStatut] || { ton: 'gris', texte: 'Annulation non disponible' },
        aVenir ? BILLET_RAPPEL : '', aVenir ? BILLET_ANNULER.replace('billet-btn-annuler"', 'billet-btn-annuler billet-btn-annuler-plein"').replace('>Annuler cette réservation</button>', '><span aria-hidden="true">✕</span> Annuler cette réservation</button>') : '');
  container.querySelector('#back-reserver').addEventListener('click', function () { renderReserver(container, inscription, showView); });
  _brancherAnnulation(container, inscription, showView, params, params.resaId);
}

function _renderConfirmSuccess(container, inscription, showView, params, resaId, pass) {
  container.innerHTML = _billetHtml(params.dateISO, params.label, { ton: 'ok', texte: '✓ Réservation confirmée' },
      (pass ? _billetPassHtml(pass.apres, pass.apres) : '') + BILLET_RAPPEL,
      '<button type="button" class="usager-btn usager-btn-ghost billet-btn" id="btn-autre-resa">＋ Autre réservation</button>'
    + '<button type="button" class="usager-btn usager-btn-primary billet-btn" id="btn-voir-resas">Mes réservations</button>'
    + '<div class="billet-annul-zone">' + BILLET_ANNULER + '</div>');
  container.querySelector('#btn-voir-resas').addEventListener('click', function () { showView('reservations'); });
  container.querySelector('#btn-autre-resa').addEventListener('click', function () { renderReserver(container, inscription, showView); });
  _brancherAnnulation(container, inscription, showView, params, resaId);
  var titre = container.querySelector('.billet-etat');
  if (titre) { titre.setAttribute('tabindex', '-1'); titre.focus(); }
}

async function renderConfirmation(container, inscription, showView, params) {
  var pass = null;
  if (inscription.passActif) {
    try {
      var resas   = await getUserReservations(inscription.id);
      var balance = computePassBalance(resas, PASS_QUOTA);
      if (balance.remaining === 0) {
        container.innerHTML = '<button class="usager-back" id="back-reserver">← Retour</button>'
          + _billetHtml(params.dateISO, params.label, { ton: 'ambre', texte: 'Pass épuisé pour ce mois : aucune réservation possible.' }, '', '');
        container.querySelector('#back-reserver').addEventListener('click', function() { renderReserver(container, inscription, showView); });
        return;
      }
      pass = { avant: balance.remaining, apres: balance.remaining - 1 };
    } catch (e) { /* silencieux : on n'affiche pas la jauge */ }
  }

  container.innerHTML = '<button class="usager-back" id="back-reserver">← Retour</button>'
    + _billetHtml(params.dateISO, params.label, null,
        (pass ? _billetPassHtml(pass.avant, pass.apres) : '') + BILLET_RAPPEL
        + '<p id="confirm-error" class="billet-err" role="alert"></p>',
        '<button type="button" class="usager-btn usager-btn-ghost billet-btn" id="btn-cancel-confirm">Annuler</button>'
      + '<button type="button" class="usager-btn usager-btn-confirm billet-btn" id="btn-confirm">✓ Confirmer la réservation</button>');

  container.querySelector('#back-reserver').addEventListener('click', function() { renderReserver(container, inscription, showView); });
  container.querySelector('#btn-cancel-confirm').addEventListener('click', function() { renderReserver(container, inscription, showView); });
  container.querySelector('#btn-confirm').addEventListener('click', async function() {
    // Compte démo : même parcours qu'un vrai compte (réservation simulée dans le navigateur)
    var btn = container.querySelector('#btn-confirm');
    var errEl = container.querySelector('#confirm-error');
    btn.disabled = true;
    btn.textContent = 'Réservation en cours…';
    errEl.textContent = '';
    try {
      var newResa = await createUserReservation(inscription, params.dateISO, params.creneauId);
      _renderConfirmSuccess(container, inscription, showView, params, newResa.id, pass);
    } catch (e) {
      btn.disabled = false;
      btn.textContent = '✓ Confirmer la réservation';
      errEl.textContent = (e && e.message ? messageErreur(e) : 'Réservation impossible.');
    }
  });
}
