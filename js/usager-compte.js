// js/usager-compte.js
'use strict';

function _escC(s) { return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function renderCompte(container, inscription, showView) {
  // Compte démo partagé : son mot de passe est utilisé par le bouton « Essayer en démo »
  // de la page de connexion. Le changer casserait la démo pour tout le monde.
  var securiteHtml = inscription.isDemo
    ? '<div class="usager-card">'
      +   '<div class="usager-card-title">Sécurité</div>'
      +   '<p class="usager-demo-notice" style="margin-top:4px">Compte de démonstration : le mot de passe ne peut pas être modifié.</p>'
      + '</div>'
    : '<div class="usager-card">'
      +   '<div class="usager-card-title">Sécurité</div>'
      +   '<div class="compte-ligne"><span class="compte-ico">' + _icoCompte('cadenas') + '</span><span class="compte-ligne-txt">Mot de passe</span>'
      +     '<button type="button" class="usager-btn usager-btn-ghost compte-btn" id="btn-change-pwd" aria-expanded="false" aria-controls="pwd-form">Changer</button></div>'
      +   '<div id="pwd-form" style="display:none;margin-top:16px">'
      +     '<div style="margin-bottom:10px"><input type="password" id="new-pwd" placeholder="Nouveau mot de passe (8 car. min.)" style="width:100%;padding:12px;border:1.5px solid #ccc;border-radius:8px;font-size:1rem"></div>'
      +     '<div style="margin-bottom:10px"><input type="password" id="new-pwd2" placeholder="Confirmer le mot de passe" style="width:100%;padding:12px;border:1.5px solid #ccc;border-radius:8px;font-size:1rem"></div>'
      +     '<div id="pwd-msg" style="font-size:.875rem;margin-bottom:8px"></div>'
      +     '<button class="usager-btn usager-btn-primary compte-btn" id="btn-save-pwd">Enregistrer</button>'
      +   '</div>'
      + '</div>';

  // Fiche : initiales et nom en tête, puis les informations en grille (libellé au-dessus de la valeur)
  var initiales = ((inscription.prenom || '').charAt(0) + (inscription.nom || '').charAt(0)).toUpperCase();
  var ville = inscription.ville ? (inscription.codePostal ? inscription.codePostal + ' ' : '') + inscription.ville : '';
  container.innerHTML = '<button class="usager-back" id="back-compte">← Accueil</button>'
    + '<section class="usager-card compte-fiche" aria-labelledby="compte-nom">'
    +   '<div class="compte-tete">'
    +     '<span class="compte-avatar" aria-hidden="true">' + _escC(initiales || '?') + '</span>'
    +     '<div><h2 class="compte-nom" id="compte-nom">' + _escC(inscription.prenom || '') + ' <span>' + _escC((inscription.nom || '').toUpperCase()) + '</span></h2>'
    +     '<p class="compte-statut ' + (inscription.passActif ? 'ok' : 'off') + '">' + (inscription.passActif ? 'Pass activé' : 'Pass non activé') + '</p></div>'
    +   '</div>'
    +   '<dl class="compte-infos">'
    +     _infoCompte('courriel', 'E-mail', inscription.mail)
    +     _infoCompte('telephone', 'Téléphone', inscription.telephone)
    +     _infoCompte('lieu', 'Ville', ville)
    +   '</dl>'
    +   '<div class="usager-compte-modif">'
    +     '<p>Une information a changé ou est inexacte ? L’équipe la corrige pour vous.</p>'
    +     '<button type="button" class="usager-btn usager-btn-ghost compte-btn" id="btn-compte-modif">Demander une correction</button>'
    +   '</div>'
    + '</section>'
    + securiteHtml;

  container.querySelector('#back-compte').addEventListener('click', function() { showView('accueil'); });
  // Ouvre « Contact » avec le sujet choisi et un début de message à compléter
  container.querySelector('#btn-compte-modif').addEventListener('click', function() {
    window._contactPrerempli = { sujet: 'Modifier mes informations', message: 'Bonjour, merci de corriger mes informations :\n- ' };
    showView('contact');
  });
  if (inscription.isDemo) return;   // pas de formulaire de mot de passe pour la démo

  var btnChangePwd = container.querySelector('#btn-change-pwd');
  var pwdForm      = container.querySelector('#pwd-form');
  btnChangePwd.addEventListener('click', function() {
    var ouvrir = pwdForm.style.display === 'none';
    pwdForm.style.display = ouvrir ? 'block' : 'none';
    btnChangePwd.setAttribute('aria-expanded', String(ouvrir));
  });

  container.querySelector('#btn-save-pwd').addEventListener('click', async function() {
    var pwd  = container.querySelector('#new-pwd').value;
    var pwd2 = container.querySelector('#new-pwd2').value;
    var msgEl = container.querySelector('#pwd-msg');
    msgEl.style.color = '#c62828';
    if (inscription.isDemo) { msgEl.textContent = 'Compte de démonstration : modification impossible.'; return; }
    if (pwd.length < 8) { msgEl.textContent = 'Minimum 8 caractères.'; return; }
    if (pwd !== pwd2)   { msgEl.textContent = 'Les mots de passe ne correspondent pas.'; return; }
    var btn = container.querySelector('#btn-save-pwd');
    btn.disabled = true;
    btn.textContent = 'Enregistrement…';
    try {
      var result = await supabaseClient.auth.updateUser({ password: pwd });
      if (result.error) throw result.error;
      msgEl.style.color = '#2e7d32';
      msgEl.textContent = 'Mot de passe mis à jour.';
      container.querySelector('#new-pwd').value  = '';
      container.querySelector('#new-pwd2').value = '';
      btn.disabled = false;
      btn.textContent = 'Enregistrer';
    } catch (e) {
      msgEl.textContent = messageErreur(e);
      btn.disabled = false;
      btn.textContent = 'Enregistrer';
    }
  });
}

var COMPTE_ICONES = {
  courriel:  '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  telephone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  lieu:      '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  cadenas:   '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
};
function _icoCompte(nom) {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + COMPTE_ICONES[nom] + '</svg>';
}
// Une information de la fiche : icône, libellé au-dessus, valeur (« large » : toute la ligne)
function _infoCompte(icone, libelle, valeur, large) {
  return '<div class="compte-info' + (large ? ' large' : '') + '"><span class="compte-ico">' + _icoCompte(icone) + '</span>'
    + '<div><dt>' + libelle + '</dt><dd>' + _escC(valeur || '—') + '</dd></div></div>';
}
