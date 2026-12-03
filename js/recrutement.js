// js/recrutement.js — dossier de recrutement de la recrue (recrutement.html)
'use strict';

/* ─────────────── Règles (fonctions pures, testées dans tests/test-recrutement.js) ─────────────── */

var REC_DOCUMENTS = [
  { type: 'vitale',            libelle: 'Attestation de carte Vitale de moins d\'un an' },
  { type: 'rib',               libelle: 'Relevé d\'identité bancaire (RIB)' },
  { type: 'cni',               libelle: 'Carte d\'identité, recto et verso' },
  { type: 'photo',             libelle: 'Photo d\'identité au format réglementaire' },
  { type: 'jdc',               libelle: 'Attestation de Journée défense et citoyenneté (JDC)' },
  { type: 'psc1',              libelle: 'PSC1 : diplôme ou attestation de recyclage', siPsc1: true },
  { type: 'non_condamnation',  libelle: 'Attestation sur l\'honneur de non-condamnation, signée', aide: 'Le modèle est joint au courrier de recrutement : imprimez-le, remplissez-le, signez-le, puis déposez-le ici.' },
  { type: 'personne_prevenir', libelle: 'Formulaire « Personne à prévenir », signé', aide: 'Le modèle est joint au courrier de recrutement.' },
];

var REC_FONCTIONS = { agent: 'handiplagiste', chef: 'chef·fe d\'équipe', adm: 'agent administratif' };
var REC_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

// « juin et juillet 2026 »
function libelleMois(mois) {
  var l = (mois || []).slice().sort().map(function (m) { return REC_MOIS[Number(m.slice(5, 7)) - 1]; });
  var annee = mois && mois.length ? ' ' + mois[0].slice(0, 4) : '';
  if (!l.length) return '';
  return (l.length > 1 ? l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1] : l[0]) + annee;
}

// PSC1 : recyclage si obtenu ou recyclé il y a moins de 2 ans, formation initiale sinon
function formationPsc1(possede, dateIso, aujourdhui) {
  if (possede !== true) return 'initiale';
  if (!dateIso) return null;
  var ref = aujourdhui ? new Date(aujourdhui) : new Date();
  var limite = new Date(ref.getFullYear() - 2, ref.getMonth(), ref.getDate());
  return new Date(dateIso + 'T12:00:00') >= limite ? 'recyclage' : 'initiale';
}

// Documents demandés (le PSC1 seulement si la personne l'a déjà)
function documentsDemandes(psc1Possede) {
  return REC_DOCUMENTS.filter(function (d) { return !d.siPsc1 || psc1Possede === true; });
}

// Articles de la tenue (table tenues_articles, réglée dans Planning › Recrutement › Commande des tenues).
// Sans la table : les 4 articles d'origine, 5 t-shirts.
var REC_ARTICLES_DEFAUT = [
  { cle: 'tshirt', nom: 'T-shirts', quantite: 5, taille: 'vetement', actif: true },
  { cle: 'short', nom: 'Shorts de bain', quantite: 3, taille: 'vetement', actif: true },
  { cle: 'tete', nom: 'Casquettes ou bobs', quantite: 2, taille: 'tete', actif: true },
  { cle: 'chaussures', nom: 'Chaussures de plage', quantite: 1, taille: 'pointure', actif: true },
];
var REC_TAILLES = { vetement: ['S', 'M', 'L', 'XL', 'XXL'], tete: ['S/M', 'L/XL'], pointure: ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45'] };
function articleDe(articles, cle) { return (articles || REC_ARTICLES_DEFAUT).find(function (a) { return a.cle === cle; }) || null; }
// Tailles proposées pour un article (réglables) ; sinon la liste par défaut de sa sorte
function taillesDe(a) { return a && a.tailles && a.tailles.length ? a.tailles : REC_TAILLES[(a && a.taille) || 'vetement'] || []; }
function articlesAjoutes(articles) { return (articles || []).filter(function (a) { return !a.cle && a.actif && a.taille !== 'aucune'; }); }
function actif(articles, cle) { var a = articleDe(articles, cle); return !!(a && a.actif); }

// Vérifie un dossier complet avant envoi. d = valeurs du formulaire, docs = fichiers déposés,
// articles = articles de la tenue (facultatif). Renvoie [{ champ, msg }] (champ = clé de REC_CHAMPS ou « doc-<type> »).
function verifierDossier(d, docs, articles) {
  var e = [];
  function err(champ, msg) { e.push({ champ: champ, msg: msg }); }
  if (!d.prenom) err('prenom', 'Indiquez votre prénom.');
  if (!d.nom) err('nom', 'Indiquez votre nom.');
  if (!d.date_naissance) err('date_naissance', 'Indiquez votre date de naissance.');
  if (!d.telephone) err('telephone', 'Indiquez votre numéro de téléphone portable.');
  if (!d.adresse) err('adresse', 'Indiquez votre adresse.');
  if (!d.code_postal) err('code_postal', 'Indiquez votre code postal.');
  if (!d.ville) err('ville', 'Indiquez votre ville.');
  if (!d.urgence_nom) err('urgence_nom', 'Indiquez le nom de la personne à prévenir.');
  if (!d.urgence_lien) err('urgence_lien', 'Indiquez votre lien avec la personne à prévenir.');
  if (!d.urgence_tel) err('urgence_tel', 'Indiquez le téléphone de la personne à prévenir.');
  if (actif(articles, 'tshirt') && !d.tshirt_taille) err('tshirt_taille', 'Choisissez votre taille de t-shirt.');
  if (actif(articles, 'short') && !d.short_taille) err('short_taille', 'Choisissez votre taille de short.');
  if (actif(articles, 'tshirt')) e.push.apply(e, verifierTshirts(d.tshirt_coton, d.tshirt_antiuv, true, articleDe(articles, 'tshirt').quantite));
  if (actif(articles, 'tete') && !d.tour_tete) err('tour_tete', 'Choisissez votre tour de tête.');
  if (actif(articles, 'chaussures') && !d.pointure) err('pointure', 'Choisissez votre pointure.');
  articlesAjoutes(articles).forEach(function (a) {
    if (!(d.tenues && d.tenues[a.id])) err('art-' + a.id, 'Choisissez votre taille : ' + a.nom.toLowerCase() + '.');
  });
  if (d.psc1_possede !== true && d.psc1_possede !== false) err('psc1', 'Indiquez si vous avez le PSC1.');
  if (d.psc1_possede === true && !d.psc1_date) err('psc1_date', 'Indiquez la date d\'obtention ou du dernier recyclage de votre PSC1.');
  documentsDemandes(d.psc1_possede).forEach(function (doc) {
    var ok = (docs || []).some(function (f) { return f.type === doc.type && f.statut !== 'refuse'; });
    if (!ok) err('doc-' + doc.type, 'Déposez : ' + doc.libelle.charAt(0).toLowerCase() + doc.libelle.slice(1) + '.');
  });
  return e;
}

// Les t-shirts : coton + anti-UV = total (5 par défaut ; réglable). obligatoire = les deux nombres doivent être remplis
function verifierTshirts(coton, antiuv, obligatoire, total) {
  var n = total || 5;
  var vide = function (v) { return v === null || v === undefined || v === ''; };
  if (vide(coton) && vide(antiuv)) return obligatoire ? [{ champ: 'tshirts', msg: 'Indiquez combien de t-shirts en coton et en anti-UV (' + n + ' au total).' }] : [];
  if (vide(coton) || vide(antiuv)) return [{ champ: 'tshirts', msg: 'Indiquez les deux nombres : coton et anti-UV (' + n + ' au total).' }];
  if (Number(coton) + Number(antiuv) !== n) return [{ champ: 'tshirts', msg: 'Le total doit faire ' + n + ' t-shirts (vous en avez indiqué ' + (Number(coton) + Number(antiuv)) + ').' }];
  return [];
}

if (typeof module !== 'undefined') {
  module.exports = { REC_DOCUMENTS: REC_DOCUMENTS, libelleMois: libelleMois, formationPsc1: formationPsc1, documentsDemandes: documentsDemandes, verifierDossier: verifierDossier, verifierTshirts: verifierTshirts };
}

/* ─────────────── Page ─────────────── */

// Champ du dossier → élément du formulaire (ou groupe)
var REC_CHAMPS = {
  prenom: 'r-prenom', nom: 'r-nom', date_naissance: 'r-naissance', telephone: 'r-tel', adresse: 'r-adresse',
  code_postal: 'r-cp', ville: 'r-ville', urgence_nom: 'r-urg-nom', urgence_lien: 'r-urg-lien', urgence_tel: 'r-urg-tel',
  tshirt_taille: 'r-tshirt', short_taille: 'r-short', tshirts: 'grp-tshirts', tour_tete: 'r-tete', pointure: 'r-pointure',
  psc1: 'grp-psc1', psc1_date: 'r-psc1-date',
};

if (typeof window !== 'undefined' && typeof document !== 'undefined') (async function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };

  var session = null;
  try { session = await getSession(); } catch (e) {}
  if (!session) { window.location.href = 'login.html'; return; }
  if (getUserRole(session) !== 'recrue') { window.location.href = pageApresConnexion(session) || 'login.html'; return; }
  $('btn-deconnexion').addEventListener('click', signOut);

  var recrueId = session.user.app_metadata.recrue_id;
  var dossier = null, docs = [], config = {}, articles = null;

  async function charger() {
    var r = await supabaseClient.from('recrues').select('*').eq('id', recrueId).single();
    if (r.error) throw r.error;
    dossier = r.data;
    var d = await supabaseClient.from('recrue_documents').select('*').eq('recrue_id', recrueId).order('created_at');
    docs = d.data || [];
    var c = await supabaseClient.from('recrutement_config').select('*').eq('id', 1).maybeSingle();
    config = c.data || {};
    var a = await supabaseClient.from('tenues_articles').select('*').order('ordre');
    articles = a.error || !(a.data || []).length ? null : a.data;
  }

  try { await charger(); }
  catch (e) {
    $('rec-etat').innerHTML = '<p class="rec-etat-msg erreur">Votre dossier n\'a pas pu être chargé. Vérifiez votre connexion internet, puis rechargez la page.</p>';
    document.body.classList.remove('rec-attente');
    return;
  }

  /* ── En-tête : bienvenue, état, rappels ── */
  var dateLongue = function (iso) { return iso ? new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''; };
  $('rec-bienvenue').textContent = 'Bonjour ' + dossier.prenom + '. Votre candidature comme ' + (REC_FONCTIONS[dossier.fonction] || 'handiplagiste')
    + (dossier.mois.length ? ' pour ' + libelleMois(dossier.mois) : '') + ' a été retenue. Complétez ce dossier pour constituer votre contrat saisonnier.';
  var tel = config.telephone_service || '04 92 91 38 39';
  $('rec-tel').textContent = tel; $('rec-tel').href = 'tel:' + tel.replace(/\s/g, '');
  if (config.formation_handiplagiste) { $('rec-formation-handi').textContent = 'Formation Handiplagiste (obligatoire pour tous) : ' + config.formation_handiplagiste; $('rec-formation-handi').hidden = false; }
  if (config.limite_tenue) $('aide-tenue').textContent = 'Pour commander les tenues obligatoires. À remplir avant le ' + dateLongue(config.limite_tenue) + '.';
  if (config.limite_documents) $('aide-docs').textContent = 'À déposer avant le ' + dateLongue(config.limite_documents) + '. Une photo nette ou un fichier PDF par document (10 Mo maximum). Pour un document recto-verso, déposez les deux faces.';

  function majEtat() {
    var refuses = docs.filter(function (f) { return f.statut === 'refuse'; }).length;
    var html;
    if (dossier.statut === 'valide') {
      html = '<p class="rec-etat-msg ok"><strong>Votre dossier est validé.</strong> Bienvenue dans l\'équipe ! Reconnectez-vous pour accéder à votre planning.</p>'
        + '<button type="button" class="pub-btn rec-btn-petit" id="rec-reconnexion">Me reconnecter</button>';
    } else if (dossier.statut === 'envoye') {
      html = refuses
        ? '<p class="rec-etat-msg attention"><strong>' + refuses + ' document' + (refuses > 1 ? 's' : '') + ' à refaire.</strong> Le motif est indiqué dans la partie 5.</p>'
        : '<p class="rec-etat-msg ok"><strong>Dossier envoyé.</strong> L\'équipe le vérifie. Vous serez prévenu si un document doit être refait.</p>';
    } else {
      html = '<p class="rec-etat-msg">Dossier à compléter' + (config.limite_documents ? ' avant le <strong>' + dateLongue(config.limite_documents) + '</strong>' : '') + '.</p>';
    }
    $('rec-etat').innerHTML = html;
    var b = $('rec-reconnexion');
    if (b) b.addEventListener('click', signOut);
    var fige = dossier.statut === 'valide';
    document.querySelectorAll('#rec-form input, #rec-form select, #rec-form button, #rec-envoyer').forEach(function (el) { el.disabled = fige; });
    $('rec-envoyer').textContent = dossier.statut === 'envoye' ? 'Renvoyer mon dossier' : 'Envoyer mon dossier';
  }

  /* ── Tenue : la section suit la liste d'articles réglée par les responsables ── */
  (function tenue() {
    var nbT = (articleDe(articles, 'tshirt') || {}).quantite || 5;
    var champ = function (id) { var el = $(id); return el && el.closest('.pub-field'); };
    var masquer = function (cle, ids) { if (!actif(articles, cle)) ids.forEach(function (id) { var f = champ(id) || $(id); if (f) f.hidden = true; }); };
    masquer('tshirt', ['r-tshirt', 'grp-tshirts']); masquer('short', ['r-short']); masquer('tete', ['r-tete']); masquer('chaussures', ['r-pointure']);
    var lbl = $('lbl-tshirts');
    if (lbl) lbl.innerHTML = 'Vos ' + nbT + ' t-shirts : combien de chaque sorte ? <span class="req" aria-hidden="true">*</span>';
    ['r-coton', 'r-antiuv'].forEach(function (id) { if ($(id)) $(id).max = nbT; });
    // Articles ajoutés : une liste de tailles chacun, après les articles d'origine
    // Listes des articles d'origine : tailles réglées (une taille déjà saisie hors liste est gardée)
    var SELECTS = { tshirt: ['r-tshirt', 'tshirt_taille'], short: ['r-short', 'short_taille'], tete: ['r-tete', 'tour_tete'], chaussures: ['r-pointure', 'pointure'] };
    Object.keys(SELECTS).forEach(function (cle) {
      var sel = $(SELECTS[cle][0]), a = articleDe(articles, cle), val = dossier[SELECTS[cle][1]];
      if (!sel || !a) return;
      var liste = taillesDe(a).slice();
      if (val != null && val !== '' && liste.indexOf(String(val)) < 0) liste.push(String(val));
      sel.innerHTML = '<option value="">Choisir</option>' + liste.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
    });
    var ajoutes = articlesAjoutes(articles);
    var section = $('r-pointure') && $('r-pointure').closest('section');
    if (section && ajoutes.length) {
      var deja = dossier.tshirt_taille || dossier.short_taille;
      var manque = ajoutes.filter(function (a) { return !(dossier.tenues && dossier.tenues[a.id]); });
      var html = (deja && manque.length && dossier.statut !== 'valide'
        ? '<p class="note-nouveau" role="status">Une nouvelle taille est à indiquer : ' + esc(manque.map(function (a) { return a.nom.toLowerCase(); }).join(', ')) + '.</p>' : '')
        + '<div class="pub-row rec-articles-ajoutes">' + ajoutes.map(function (a) {
          REC_CHAMPS['art-' + a.id] = 'r-art-' + a.id;
          return '<div class="pub-field"><label for="r-art-' + a.id + '">' + esc(a.nom) + ' (' + a.quantite + ') <span class="req" aria-hidden="true">*</span></label>'
            + '<select id="r-art-' + a.id + '" aria-required="true"><option value="">Choisir</option>'
            + taillesDe(a).map(function (t) { return '<option' + ((dossier.tenues || {})[a.id] === t ? ' selected' : '') + '>' + t + '</option>'; }).join('')
            + '</select></div>';
        }).join('') + '</div>';
      section.insertAdjacentHTML('beforeend', html);
    }
  })();

  /* ── Formulaire : remplissage et lecture ── */

  var CHAMPS_TEXTE = { prenom: 'r-prenom', nom: 'r-nom', date_naissance: 'r-naissance', telephone: 'r-tel', adresse: 'r-adresse', code_postal: 'r-cp',
    ville: 'r-ville', urgence_nom: 'r-urg-nom', urgence_lien: 'r-urg-lien', urgence_tel: 'r-urg-tel', tshirt_taille: 'r-tshirt',
    short_taille: 'r-short', tour_tete: 'r-tete', pointure: 'r-pointure', tshirt_coton: 'r-coton', tshirt_antiuv: 'r-antiuv', psc1_date: 'r-psc1-date' };
  Object.keys(CHAMPS_TEXTE).forEach(function (k) { if (dossier[k] != null) $(CHAMPS_TEXTE[k]).value = dossier[k]; });
  if (dossier.psc1_possede !== null) document.querySelector('input[name="psc1"][value="' + (dossier.psc1_possede ? 'oui' : 'non') + '"]').checked = true;
  $('r-accord-vivier').checked = !!dossier.accord_vivier;

  function lire() {
    var d = {};
    Object.keys(CHAMPS_TEXTE).forEach(function (k) { var v = $(CHAMPS_TEXTE[k]).value.trim(); d[k] = v === '' ? null : v; });
    ['tshirt_coton', 'tshirt_antiuv'].forEach(function (k) { if (d[k] !== null) d[k] = Number(d[k]); });
    var psc1 = document.querySelector('input[name="psc1"]:checked');
    d.psc1_possede = psc1 ? psc1.value === 'oui' : null;
    if (d.psc1_possede !== true) d.psc1_date = null;
    d.accord_vivier = $('r-accord-vivier').checked;
    // Tailles des articles ajoutés
    var tenues = Object.assign({}, dossier.tenues || {});
    articlesAjoutes(articles).forEach(function (a) { var el = $('r-art-' + a.id); if (el) { if (el.value) tenues[a.id] = el.value; else delete tenues[a.id]; } });
    d.tenues = tenues;
    // Article désactivé : pas de taille demandée
    if (!actif(articles, 'tshirt')) { d.tshirt_taille = dossier.tshirt_taille; d.tshirt_coton = dossier.tshirt_coton; d.tshirt_antiuv = dossier.tshirt_antiuv; }
    return d;
  }

  // Total des t-shirts et conseil PSC1, mis à jour pendant la saisie
  function majAides() {
    var d = lire();
    var total = (d.tshirt_coton || 0) + (d.tshirt_antiuv || 0);
    var nbT = (articleDe(articles, 'tshirt') || {}).quantite || 5;
    $('rec-total').textContent = (d.tshirt_coton !== null || d.tshirt_antiuv !== null) ? 'Total : ' + total + ' / ' + nbT + (total === nbT ? ' ✓' : '') : '';
    $('bloc-psc1-date').hidden = d.psc1_possede !== true;
    var f = d.psc1_possede === null ? null : formationPsc1(d.psc1_possede, d.psc1_date);
    var txt = '';
    if (f === 'recyclage') txt = 'Vous suivrez la formation de recyclage PSC1' + (config.psc1_recyclage ? ' : ' + config.psc1_recyclage : '.');
    if (f === 'initiale') txt = 'Vous suivrez la formation initiale PSC1' + (config.psc1_initiale ? ' : ' + config.psc1_initiale : '.');
    $('rec-psc1-conseil').textContent = txt;
    var li = $('rec-formation-psc1');
    li.hidden = !txt; li.textContent = txt;
  }
  $('rec-form').addEventListener('input', majAides);
  $('rec-form').addEventListener('change', function () { majAides(); afficherDocs(); });
  majAides();

  /* ── Erreurs : sous chaque champ + récapitulatif (même principe que l'inscription des usagers) ── */
  function afficherErreurs(liste, avecFocus) {
    document.querySelectorAll('.pub-err').forEach(function (p) { p.remove(); });
    document.querySelectorAll('[aria-invalid="true"]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
    document.querySelectorAll('.pub-groupe-invalide').forEach(function (el) { el.classList.remove('pub-groupe-invalide'); });
    var errEl = $('rec-erreurs');
    if (!liste.length) { errEl.innerHTML = ''; errEl.classList.remove('visible'); return; }
    liste.forEach(function (e) {
      var cible = e.champ.indexOf('doc-') === 0 ? $('doc-' + e.champ.slice(4)) : $(REC_CHAMPS[e.champ]);
      if (!cible) return;
      var p = document.createElement('p'); p.className = 'pub-err'; p.id = 'err-' + e.champ; p.textContent = e.msg;
      if (e.champ.indexOf('doc-') === 0) cible.appendChild(p);
      else {
        cible.insertAdjacentElement('afterend', p);
        if (cible.getAttribute('role')) cible.classList.add('pub-groupe-invalide'); else cible.setAttribute('aria-invalid', 'true');
        cible.setAttribute('aria-describedby', p.id);
      }
    });
    errEl.innerHTML = '<p class="pub-errors-titre">Votre dossier n\'est pas complet : ' + liste.length + ' point' + (liste.length > 1 ? 's' : '') + ' à corriger.</p><ul>'
      + liste.map(function (e) { return '<li><a href="#err-' + e.champ + '">' + esc(e.msg) + '</a></li>'; }).join('') + '</ul>';
    errEl.classList.add('visible');
    if (avecFocus) { errEl.focus({ preventScroll: true }); errEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }

  async function enregistrer() {
    var d = lire();
    var tshirts = actif(articles, 'tshirt') ? verifierTshirts(d.tshirt_coton, d.tshirt_antiuv, false, (articleDe(articles, 'tshirt') || {}).quantite) : [];
    if (tshirts.length) { afficherErreurs(tshirts, true); return false; }
    d.statut = dossier.statut === 'envoye' ? 'envoye' : 'en_cours';
    var r = await supabaseClient.from('recrues').update(d).eq('id', recrueId).select().single();
    if (r.error) { $('rec-enregistre').textContent = 'L\'enregistrement n\'a pas fonctionné. Vérifiez votre connexion internet, puis réessayez.'; return false; }
    dossier = r.data;
    return true;
  }

  $('rec-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    $('rec-enregistre').textContent = 'Enregistrement…';
    if (await enregistrer()) {
      afficherErreurs([]);
      $('rec-enregistre').textContent = 'Informations enregistrées à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '.';
      majEtat();
    }
  });

  /* ── Documents ── */
  var LIBELLE_STATUT = { a_verifier: 'En attente de vérification', valide: 'Validé', refuse: 'Refusé' };
  function afficherDocs() {
    var psc1 = lire().psc1_possede;
    $('rec-docs').innerHTML = documentsDemandes(psc1).map(function (doc) {
      var fichiers = docs.filter(function (f) { return f.type === doc.type; });
      var fige = dossier.statut === 'valide';
      return '<li class="rec-doc" id="doc-' + doc.type + '">'
        + '<div class="rec-doc-tete"><span class="rec-doc-nom">' + esc(doc.libelle) + ' <span class="req" aria-hidden="true">*</span></span></div>'
        + (doc.aide ? '<p class="pub-hint">' + esc(doc.aide) + '</p>' : '')
        + (fichiers.length ? '<ul class="rec-fichiers">' + fichiers.map(function (f) {
            return '<li><span class="rec-fichier-nom">' + esc(f.nom_fichier || 'fichier') + '</span>'
              + '<span class="rec-statut ' + f.statut + '">' + LIBELLE_STATUT[f.statut] + '</span>'
              + (f.statut === 'refuse' && f.motif_refus ? '<span class="rec-motif">Motif : ' + esc(f.motif_refus) + '</span>' : '')
              + (f.statut !== 'valide' && !fige ? '<button type="button" class="rec-retirer" data-id="' + f.id + '">Retirer<span class="sr-only"> ' + esc(f.nom_fichier) + '</span></button>' : '')
              + '</li>';
          }).join('') + '</ul>' : '<p class="rec-doc-vide">Aucun fichier déposé.</p>')
        + (fige ? '' : '<label class="rec-deposer">Ajouter un fichier<span class="sr-only"> : ' + esc(doc.libelle) + '</span>'
          + '<input type="file" accept="image/*,.pdf" data-type="' + doc.type + '"></label>')
        + '<p class="rec-doc-etat" role="status"></p>'
        + '</li>';
    }).join('');
  }

  $('rec-docs').addEventListener('change', async function (ev) {
    var input = ev.target;
    if (!input.matches('input[type="file"]') || !input.files.length) return;
    var fichier = input.files[0], type = input.dataset.type;
    var etat = input.closest('.rec-doc').querySelector('.rec-doc-etat');
    if (fichier.size > 10 * 1024 * 1024) { etat.textContent = 'Fichier trop lourd (10 Mo maximum). Prenez une photo moins grande ou réduisez le PDF.'; input.value = ''; return; }
    etat.textContent = 'Envoi de « ' + fichier.name + ' »…';
    var ext = (fichier.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    var chemin = recrueId + '/' + type + '-' + Date.now() + '.' + ext;
    var up = await supabaseClient.storage.from('recrutement').upload(chemin, fichier, { contentType: fichier.type || undefined });
    if (up.error) {
      console.error('Dépôt refusé par l\'espace de fichiers :', up.error);
      var raison = String(up.error.message || '');
      etat.textContent = /mime|type/i.test(raison) ? 'Ce type de fichier n\'est pas accepté : déposez une photo (JPG, PNG) ou un PDF.'
        : /size|large|exceed/i.test(raison) ? 'Fichier trop lourd (10 Mo maximum).'
        : 'L\'envoi n\'a pas fonctionné. Réessayez. (Détail : ' + raison + ')';
      input.value = ''; return;
    }
    var ins = await supabaseClient.from('recrue_documents').insert({ recrue_id: recrueId, type: type, chemin: chemin, nom_fichier: fichier.name }).select().single();
    if (ins.error) {
      await supabaseClient.storage.from('recrutement').remove([chemin]);
      etat.textContent = 'L\'envoi n\'a pas fonctionné. Réessayez.'; input.value = ''; return;
    }
    docs.push(ins.data);
    if (dossier.statut === 'invite') { await supabaseClient.from('recrues').update({ statut: 'en_cours' }).eq('id', recrueId); dossier.statut = 'en_cours'; }
    afficherDocs(); majEtat();
    var nouveau = $('doc-' + type);
    nouveau.querySelector('.rec-doc-etat').textContent = '« ' + fichier.name + ' » déposé.';
  });

  $('rec-docs').addEventListener('click', async function (ev) {
    var b = ev.target.closest('.rec-retirer');
    if (!b) return;
    var f = docs.find(function (x) { return x.id === b.dataset.id; });
    if (!f || !confirm('Retirer « ' + f.nom_fichier + ' » ?')) return;
    var del = await supabaseClient.from('recrue_documents').delete().eq('id', f.id);
    if (del.error) { b.closest('.rec-doc').querySelector('.rec-doc-etat').textContent = 'Le fichier n\'a pas pu être retiré. Réessayez.'; return; }
    await supabaseClient.storage.from('recrutement').remove([f.chemin]);
    docs = docs.filter(function (x) { return x.id !== f.id; });
    afficherDocs(); majEtat();
    var bloc = $('doc-' + f.type);
    if (bloc) { bloc.querySelector('.rec-doc-etat').textContent = '« ' + f.nom_fichier + ' » retiré.'; bloc.querySelector('.rec-deposer input').focus(); }
  });

  /* ── Envoi du dossier ── */
  $('rec-envoyer').addEventListener('click', async function () {
    var erreurs = verifierDossier(lire(), docs, articles);
    if (erreurs.length) { afficherErreurs(erreurs, true); return; }
    if (!(await enregistrer())) return;
    var r = await supabaseClient.from('recrues').update({ statut: 'envoye' }).eq('id', recrueId).select().single();
    if (r.error) { afficherErreurs([{ champ: 'prenom', msg: 'L\'envoi n\'a pas fonctionné. Vérifiez votre connexion internet, puis réessayez.' }], true); return; }
    dossier = r.data;
    afficherErreurs([]);
    majEtat();
    $('rec-etat').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  afficherDocs();
  majEtat();
  document.body.classList.remove('rec-attente');
})();
