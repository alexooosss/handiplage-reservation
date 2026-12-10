'use strict';

function renderContact(container, inscription, showView) {
  container.innerHTML = ''
    + '<button class="usager-back" id="contact-back">← Accueil</button>'
    + '<div class="usager-card">'
    +   '<div class="usager-card-title">Contact</div>'
    // Responsable sur la plage : rempli par _majResponsable (usager-accueil.js), seulement pendant un créneau en cours
    +   '<p class="usager-responsable" id="usager-responsable" aria-live="polite" hidden></p>'
    +   '<div class="usager-contact-row"><span class="usager-contact-icon"><img src="icone%20contact.svg" alt=""></span>'
    +     '<a href="tel:+33492913906" class="usager-contact-link">+33 4 92 91 39 06</a></div>'
    +   '<div class="usager-contact-row"><span class="usager-contact-icon" aria-hidden="true">✉️</span>'
    +     '<a href="mailto:handiplageresa@gmail.com" class="usager-contact-link">handiplageresa@gmail.com</a></div>'
    +   '<div class="usager-contact-row"><span class="usager-contact-icon"><img src="icone%20lieu.svg" alt=""></span>'
    +     '<span>Boulevard James Wyllie, Antibes</span></div>'
    + '</div>'
    + '<div class="usager-card">'
    +   '<div class="usager-card-title">Envoyer un message</div>'
    +   '<label class="usager-contact-label" for="contact-sujet">Sujet</label>'
    +   '<select id="contact-sujet" class="usager-contact-select">'
    +     '<option value="Question générale">Question générale</option>'
    +     '<option value="Problème avec ma réservation">Problème avec ma réservation</option>'
    +     '<option value="Accessibilité / matériel">Accessibilité / matériel</option>'
    +     '<option value="Modifier mes informations">Modifier mes informations</option>'
    +     '<option value="Autre">Autre</option>'
    +   '</select>'
    +   '<div class="usager-contact-form">'
    +     '<label class="usager-contact-label" for="contact-msg">Votre message</label>'
    +     '<textarea id="contact-msg" class="usager-contact-textarea" rows="4" placeholder="Écrivez votre message ici…"></textarea>'
    +     '<div class="usager-contact-actions">'
    +       '<button class="usager-btn usager-btn-primary" id="btn-contact-send">Envoyer</button>'
    +     '</div>'
    +     '<div id="contact-status" role="status" style="font-size:.875rem;margin-top:6px"></div>'
    +   '</div>'
    + '</div>'
    + '<div class="usager-card">'
    +   '<div class="usager-card-title">Plan</div>'
    +   '<div class="usager-map-wrap">'
    +     '<iframe class="usager-map-iframe" title="Plan : Handiplage d\'Antibes, boulevard James Wyllie" src="https://maps.google.com/maps?q=Boulevard+James+Wyllie+Antibes&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>'
    +   '</div>'
    +   '<a class="usager-btn usager-btn-primary" style="display:block;text-align:center;margin-top:12px;text-decoration:none;padding:12px" '
    +      'href="https://www.google.com/maps/dir/?api=1&destination=Boulevard+James+Wyllie+Antibes" target="_blank" rel="noopener">'
    +     'Obtenir l\'itinéraire <span aria-hidden="true">↗</span><span class="sr-only"> dans Google Maps (s\'ouvre dans un nouvel onglet)</span>'
    +   '</a>'
    + '</div>';

  document.getElementById('contact-back').addEventListener('click', function() {
    showView('accueil');
  });

  if (typeof _suivreResponsable === 'function') _suivreResponsable();

  // Venu de « Mon compte » : sujet choisi et début de message à compléter
  if (window._contactPrerempli) {
    var pre = window._contactPrerempli; window._contactPrerempli = null;
    document.getElementById('contact-sujet').value = pre.sujet;
    var zone = document.getElementById('contact-msg');
    zone.value = pre.message;
    zone.focus();
    zone.setSelectionRange(zone.value.length, zone.value.length);
  }

  document.getElementById('btn-contact-send').addEventListener('click', async function() {
    var btn    = document.getElementById('btn-contact-send');
    var status = document.getElementById('contact-status');
    var sujet  = document.getElementById('contact-sujet').value;
    var text   = document.getElementById('contact-msg').value.trim();
    if (!text) {
      status.style.color = 'var(--red)';
      status.textContent = 'Veuillez saisir un message.';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Envoi…';
    status.textContent = '';
    try {
      await sendUsagerMessage(inscription.id, sujet, text);
      document.getElementById('contact-msg').value = '';
      status.style.color = 'var(--green)';
      status.textContent = '✓ Message envoyé. Nous vous répondrons par email.';
    } catch (e) {
      status.style.color = 'var(--red)';
      status.textContent = (messageErreur(e) || 'Impossible d\'envoyer le message.');
    }
    btn.disabled = false;
    btn.textContent = 'Envoyer';
  });
}
