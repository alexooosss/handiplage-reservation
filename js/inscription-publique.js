// js/inscription-publique.js
'use strict';

function _escP(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Validation détaillée : chaque erreur indique le champ concerné (pour l'afficher sous ce champ)
// et un message simple, qui dit quoi faire.
// Numéro plausible : 6 à 15 chiffres en tout (indicatif compris) ; un numéro français doit en avoir 9 après le +33
function _telPlausible(t) {
  var d = String(t || '').replace(/\D/g, '');
  if (/^\+33/.test(String(t).trim())) return d.length === 11;
  return d.length >= 6 && d.length <= 15;
}

function validerChampsInscription(data) {
  var errors = [];
  function err(champ, msg) { errors.push({ champ: champ, msg: msg }); }
  if (!data.nom)                err('nom', 'Indiquez votre nom.');
  if (!data.prenom)             err('prenom', 'Indiquez votre prénom.');
  if (!data.dobJ || !data.dobM || !data.dobY) err('dob', 'Choisissez le jour, le mois et l\'année de votre date de naissance.');
  if (!data.telephone)          err('telephone', 'Indiquez votre numéro de téléphone.');
  else if (!_telPlausible(data.telephone)) err('telephone', 'Votre numéro de téléphone semble incomplet : vérifiez-le, ainsi que le pays choisi.');
  if (!data.mail)               err('mail', 'Indiquez votre adresse mail.');
  if (!data.mail2)              err('mail2', 'Écrivez une deuxième fois votre adresse mail.');
  if (data.mail && data.mail2 && data.mail !== data.mail2) err('mail2', 'Les deux adresses mail ne correspondent pas. Vérifiez-les.');
  if (!data.contact || data.contact.length === 0) err('contact', 'Cochez comment vous préférez être contacté : téléphone, mail ou les deux.');
  if (!data.cp)                 err('cp', 'Indiquez votre code postal.');
  if (!data.ville)              err('ville', 'Indiquez votre ville.');
  if (!data.pays)               err('pays', 'Indiquez votre pays.');
  if (!data.urgNom)             err('urgNom', 'Indiquez le nom et le prénom de la personne à contacter en cas d\'urgence.');
  if (!data.urgTel)             err('urgTel', 'Indiquez le téléphone de la personne à contacter en cas d\'urgence.');
  else if (!_telPlausible(data.urgTel)) err('urgTel', 'Le téléphone du contact d\'urgence semble incomplet : vérifiez-le, ainsi que le pays choisi.');
  if (!data.accomp || data.accomp.length === 0) err('accomp', 'Cochez au moins une case pour l\'accompagnement, ou « Aucun besoin ».');
  if (!data.at || data.at.length === 0) err('at', 'Cochez au moins une case pour les aides techniques, ou « Aucun besoin ».');
  if (!data.gilet)              err('gilet', 'Choisissez une réponse pour le gilet de sauvetage.');
  if (!data.rgpd)               err('rgpd', 'Cochez la case pour confirmer que vous avez lu l\'information sur vos données personnelles (RGPD).');
  if (!data.sante)              err('sante', 'Cochez la case pour accepter l\'utilisation de vos données de santé.');
  if (!data.ccas)               err('ccas', 'Choisissez si vous acceptez ou non de recevoir des informations du CCAS.');
  if (!data.reglement)          err('reglement', 'Cochez la case pour accepter le règlement de fonctionnement.');
  if (!data.signature)          err('signature', 'Écrivez votre prénom et votre nom pour signer.');
  return errors;
}

// Liste simple des messages (conservée pour les tests et les appels existants)
function validatePublicForm(data) {
  return validerChampsInscription(data).map(function(e) { return e.msg; });
}

// Champ du formulaire correspondant à chaque erreur : id de l'élément, et s'il s'agit d'un groupe
var _CHAMPS_INSCRIPTION = {
  nom: 'f-nom', prenom: 'f-prenom', dob: 'grp-dob', telephone: 'f-tel', mail: 'f-mail', mail2: 'f-mail2',
  contact: 'grp-contact', cp: 'f-cp', ville: 'f-ville', pays: 'f-pays',
  urgNom: 'f-urg-nom', urgTel: 'f-urg-tel', accomp: 'grp-accomp', at: 'grp-at', gilet: 'grp-gilet',
  rgpd: 'f-rgpd', sante: 'f-sante', ccas: 'grp-ccas', reglement: 'f-reglement',
  signature: 'f-signature', doc1: 'f-doc1',
};

// Élément qui reçoit le focus quand on clique sur une erreur du récapitulatif
function _cibleFocus(el) {
  if (!el) return null;
  if (el.tagName === 'INPUT' || el.tagName === 'SELECT') return el;
  // Groupe : premier menu encore vide (date de naissance), sinon première case
  var vide = Array.prototype.find.call(el.querySelectorAll('select'), function(s) { return !s.value; });
  return vide || el.querySelector('input, select');
}

// Affiche chaque erreur sous son champ, marque le champ « invalide » pour les lecteurs d'écran
// et remplit le récapitulatif en haut du formulaire (liens vers chaque champ).
function _afficherErreursInscription(errors, errEl, avecFocus) {
  // 1. On efface l'affichage précédent
  document.querySelectorAll('.pub-err').forEach(function(p) { p.remove(); });
  document.querySelectorAll('[data-desc-orig]').forEach(function(el) {
    var orig = el.getAttribute('data-desc-orig');
    if (orig) el.setAttribute('aria-describedby', orig); else el.removeAttribute('aria-describedby');
    el.removeAttribute('data-desc-orig');
    el.removeAttribute('aria-invalid');
    el.classList.remove('pub-groupe-invalide');
  });

  // 2. Une erreur par champ (la première suffit), affichée juste sous le champ
  var dejaVu = {};
  errors.forEach(function(e) {
    if (dejaVu[e.champ]) return;
    dejaVu[e.champ] = true;
    var el = document.getElementById(_CHAMPS_INSCRIPTION[e.champ]);
    if (!el) return;
    var p = document.createElement('p');
    p.className = 'pub-err';
    p.id = 'err-' + e.champ;
    p.textContent = e.msg;
    var estGroupe = el.getAttribute('role') === 'group' || el.getAttribute('role') === 'radiogroup';
    var apres = estGroupe ? el : (el.closest('.pub-check') || el);
    apres.insertAdjacentElement('afterend', p);
    el.setAttribute('data-desc-orig', el.getAttribute('aria-describedby') || '');
    el.setAttribute('aria-describedby', ((el.getAttribute('aria-describedby') || '') + ' ' + p.id).trim());
    if (estGroupe) el.classList.add('pub-groupe-invalide');
    else el.setAttribute('aria-invalid', 'true');
  });

  // 3. Récapitulatif en haut
  if (errors.length === 0) {
    errEl.innerHTML = '';
    errEl.classList.remove('visible');
    return;
  }
  var champs = Object.keys(dejaVu);
  errEl.innerHTML = '<p class="pub-errors-titre">Votre demande n\'est pas complète : '
    + (champs.length > 1 ? champs.length + ' points à corriger.' : '1 point à corriger.') + '</p>'
    + '<ul>' + champs.map(function(c) {
        var msg = errors.find(function(e) { return e.champ === c; }).msg;
        return '<li><a href="#' + _CHAMPS_INSCRIPTION[c] + '" data-champ="' + c + '">' + _escP(msg) + '</a></li>';
      }).join('') + '</ul>';
  errEl.classList.add('visible');
  errEl.querySelectorAll('a[data-champ]').forEach(function(a) {
    a.addEventListener('click', function(ev) {
      ev.preventDefault();
      var cible = _cibleFocus(document.getElementById(_CHAMPS_INSCRIPTION[a.dataset.champ]));
      if (!cible) return;
      cible.focus({ preventScroll: true });
      cible.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });
  if (avecFocus) {
    errEl.focus({ preventScroll: true });
    errEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function _collectFormData() {
  var g  = function(id) { return document.getElementById(id); };
  var gv = function(id) { var el = g(id); return el ? el.value.trim() : ''; };
  // Téléphones : format international avec l'indicatif du pays choisi (js/telephone-pays.js)
  var _tel = function(id) { return typeof TelPays !== 'undefined' ? TelPays.valeur(id) : gv(id); };
  var gr = function(name) { var el = document.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : ''; };
  var ga = function(name) { return Array.from(document.querySelectorAll('input[name="' + name + '"]:checked')).map(function(el) { return el.value; }); };
  return {
    nom:        gv('f-nom').toUpperCase(),
    prenom:     gv('f-prenom'),
    dobJ:       gv('f-dob-j'),
    dobM:       gv('f-dob-m'),
    dobY:       gv('f-dob-y'),
    telephone:  _tel('f-tel'),
    mail:       gv('f-mail'),
    mail2:      gv('f-mail2'),
    contact:    ga('contact'),
    cp:         gv('f-cp'),
    ville:      gv('f-ville'),
    pays:       gv('f-pays'),
    urgNom:     gv('f-urg-nom'),
    urgTel:     _tel('f-urg-tel'),
    accomp:     ga('accomp'),
    at:         ga('at'),
    gilet:      gr('gilet'),
    rgpd:       !!(g('f-rgpd') && g('f-rgpd').checked),
    sante:      !!(g('f-sante') && g('f-sante').checked),
    ccas:       gr('ccas'),
    reglement:  !!(g('f-reglement') && g('f-reglement').checked),
    signature:  gv('f-signature'),
  };
}

function _readFiles(input1, input2, callback) {
  function readOne(input, cb) {
    if (!input || !input.files || input.files.length === 0) { cb(null, ''); return; }
    var file = input.files[0];
    var reader = new FileReader();
    reader.onload = function(e) { cb(e.target.result, file.name); };
    reader.readAsDataURL(file);
  }
  readOne(input1, function(b64a, nameA) {
    readOne(input2, function(b64b, nameB) {
      callback(b64a, nameA, b64b, nameB);
    });
  });
}

function initInscriptionPublique() {
  var form    = document.getElementById('pub-form');
  var errEl   = document.getElementById('pub-errors');
  var succEl  = document.getElementById('pub-success');
  var submitBtn = document.getElementById('pub-submit');
  if (!form) return;
  if (typeof TelPays !== 'undefined') { TelPays.monter('f-tel'); TelPays.monter('f-urg-tel'); }
  if (typeof DocumentsPublics !== 'undefined') { DocumentsPublics.lierCaseReglement('f-reglement'); DocumentsPublics.afficherDocuments('docs-publics'); }

  // Exclusivité "aucun" accompagnement
  var accompAucun = document.getElementById('accomp-aucun');
  if (accompAucun) {
    var accompOthers = document.querySelectorAll('input[name="accomp"]:not([value="aucun"])');
    accompAucun.addEventListener('change', function() {
      if (accompAucun.checked) accompOthers.forEach(function(el) { el.checked = false; });
    });
    accompOthers.forEach(function(el) {
      el.addEventListener('change', function() { if (el.checked) accompAucun.checked = false; });
    });
  }

  // Exclusivité "aucun" aides techniques
  var atAucun = document.getElementById('at-aucun');
  if (atAucun) {
    var atOthers = document.querySelectorAll('input[name="at"]:not([value="aucun"])');
    atAucun.addEventListener('change', function() {
      if (atAucun.checked) atOthers.forEach(function(el) { el.checked = false; });
    });
    atOthers.forEach(function(el) {
      el.addEventListener('change', function() { if (el.checked) atAucun.checked = false; });
    });
  }

  function _toutesLesErreurs() {
    var errors = validerChampsInscription(_collectFormData());
    // Validation fichier obligatoire
    var doc1Input = document.getElementById('f-doc1');
    if (!doc1Input || !doc1Input.files || doc1Input.files.length === 0) {
      errors.push({ champ: 'doc1', msg: 'Joignez votre Carte Mobilité Inclusion (CMI), recto et verso.' });
    }
    return errors;
  }

  // Après un premier envoi incomplet, les messages se mettent à jour pendant la saisie :
  // l'erreur disparaît dès que le champ est corrigé.
  var envoiTente = false;
  function _miseAJourEnDirect() {
    if (!envoiTente) return;
    _afficherErreursInscription(_toutesLesErreurs(), errEl, false);
  }
  form.addEventListener('input', _miseAJourEnDirect);
  form.addEventListener('change', _miseAJourEnDirect);

  form.addEventListener('submit', function(e) {
    e.preventDefault();
    envoiTente = true;

    var data   = _collectFormData();
    var errors = _toutesLesErreurs();

    if (errors.length > 0) {
      _afficherErreursInscription(errors, errEl, true);
      return;
    }
    _afficherErreursInscription([], errEl, false);

    submitBtn.disabled = true;
    submitBtn.textContent = 'Envoi en cours…';

    _readFiles(
      document.getElementById('f-doc1'),
      document.getElementById('f-doc2'),
      async function(b64a, nameA, b64b, nameB) {
        // Les justificatifs vont dans l'espace de fichiers privé ; l'inscription n'en garde qu'une référence.
        // Si le dépôt échoue (espace pas encore créé), ils restent dans l'inscription comme avant.
        b64a = await _deposerJustifPublic(b64a);
        b64b = await _deposerJustifPublic(b64b);
        var inscData = {
          statut:            'en_attente',
          nom:               data.nom,
          prenom:            data.prenom,
          mail:              data.mail,
          telephone:         data.telephone,
          metadata: {
            mailConfirm:       data.mail2,
            dateNaissance:     { jour: parseInt(data.dobJ), mois: parseInt(data.dobM), annee: parseInt(data.dobY) },
            contactPreference: data.contact,
            codePostal:        data.cp,
            ville:             data.ville,
            pays:              data.pays,
            urgenceNom:        data.urgNom,
            urgenceTel:        data.urgTel,
            accompagnement:    data.accomp,
            aidesTechniques:   data.at,
            gilet:             data.gilet,
            rgpd:              data.rgpd,
            ccasCommunications: data.ccas,
            reglement:         data.reglement,
            signature:         data.signature,
            justificatif1:     b64a || null,
            justificatif1Name: nameA || '',
            justificatif2:     b64b || null,
            justificatif2Name: nameB || '',
          },
        };

        supabaseClient.from('inscriptions').insert({
          nom:       inscData.nom,
          prenom:    inscData.prenom,
          mail:      inscData.mail,
          telephone: inscData.telephone,
          statut:    'en_attente',
          metadata:  inscData.metadata,
        }).then(function(result) {
          if (result.error) {
            errEl.innerHTML = '<p class="pub-errors-titre">Votre demande n\'a pas pu être envoyée.</p>'
              + '<p>Vérifiez votre connexion internet, puis réessayez. (Détail : ' + _escP(result.error.message) + ')</p>';
            errEl.classList.add('visible');
            errEl.focus({ preventScroll: true });
            errEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            submitBtn.disabled = false;
            submitBtn.textContent = 'Valider ma demande d\'inscription';
            return;
          }
          form.style.display = 'none';
          succEl.style.display = 'block';
          // Le focus va sur le message de confirmation : il est lu par les lecteurs d'écran
          succEl.focus({ preventScroll: true });
          succEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    );
  });
}

// Amélioration progressive : le texte en dur dans le HTML reste affiché si
// cette requête échoue (page publique, pas de session utilisateur).
if (typeof getSaisonDates === 'function') {
  getSaisonDates().then(function(dates) {
    var seasonEl = document.getElementById('pub-sidebar-season');
    if (!dates.debut || !dates.fin) return;
    var debutLabel = new Date(dates.debut + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    var finLabel   = new Date(dates.fin   + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
    if (seasonEl) seasonEl.textContent = debutLabel + ' – ' + finLabel;
    // Année de la saison (titre et règlement) : jamais d'année écrite en dur dans la page
    var annee = String(dates.debut).slice(0, 4);
    document.querySelectorAll('.pub-annee').forEach(function(el) { el.textContent = annee; });
  }).catch(function(e) { console.error('getSaisonDates (sidebar):', e); /* repli : texte en dur déjà affiché */ });
}

if (typeof module !== 'undefined') {
  module.exports = { validatePublicForm, validerChampsInscription };
}

// Dépôt d'un justificatif du formulaire public dans l'espace de fichiers « justificatifs » (sans connexion :
// dépôt seulement, jamais de lecture). Renvoie la référence « stockage:<type>:<chemin> », ou la data URL
// d'origine si le dépôt n'est pas possible.
var _EXT_JUSTIF_PUB = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'application/pdf': 'pdf' };
async function _deposerJustifPublic(dataUrl) {
  var m = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl || '');
  if (!m || !_EXT_JUSTIF_PUB[m[1]]) return dataUrl || null;
  try {
    var bin = atob(m[2]), octets = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
    var chemin = 'inscriptions/' + id + '/document.' + _EXT_JUSTIF_PUB[m[1]];
    var r = await supabaseClient.storage.from('justificatifs').upload(chemin, new Blob([octets], { type: m[1] }), { contentType: m[1], upsert: false });
    if (r.error) throw r.error;
    return 'stockage:' + m[1] + ':' + chemin;
  } catch (e) {
    console.warn('Justificatif gardé dans l\'inscription (dépôt impossible) :', e && e.message);
    return dataUrl;
  }
}
