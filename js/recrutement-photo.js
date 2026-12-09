/* Dossier de recrutement : photo facultative pour le trombinoscope (migration-trombinoscope.sql).
   Recadrée en carré par js/recadreur.js, rangée dans le dossier privé « trombinoscope/<compte>/ ».
   Elle n'est pas une pièce administrative : elle reste tant que la personne est dans le vivier. */
(async function () {
  var bloc = document.getElementById('rec-photo');
  if (!bloc || typeof window.recadrerPhoto !== 'function') return;
  var session = null;
  try { session = await getSession(); } catch (e) {}
  if (!session) return;
  var uid = session.user.id;
  var BUCKET = 'trombinoscope';
  var photo = null;   // { chemin, url }
  var etat = bloc.querySelector('.rec-doc-etat');
  var dire = function (t) { etat.textContent = t || ''; };

  async function charger() {
    var r = await supabaseClient.from('trombinoscope').select('chemin').eq('user_id', uid).maybeSingle();
    if (r.error) { bloc.hidden = true; return; }   // migration pas encore exécutée
    photo = null;
    if (r.data) {
      var s = await supabaseClient.storage.from(BUCKET).createSignedUrl(r.data.chemin, 3600);
      photo = { chemin: r.data.chemin, url: s.data && s.data.signedUrl };
    }
    afficher();
  }

  function afficher() {
    var zone = bloc.querySelector('.rec-photo-zone');
    if (photo) {
      zone.innerHTML = '<div class="rec-photo-ligne">'
        + (photo.url ? '<img class="rec-photo-apercu" src="' + photo.url + '" alt="Ma photo du trombinoscope">' : '')
        + '<div><p class="rec-photo-ok">Elle sera visible par l’équipe une fois votre dossier validé.</p>'
        + '<label class="rec-deposer">Changer de photo<input type="file" accept="image/*" data-photo></label> '
        + '<button type="button" class="rec-retirer" data-retirer-photo>Retirer ma photo</button></div></div>';
    } else {
      zone.innerHTML = '<label class="pub-check rec-accord"><input type="checkbox" data-accord-photo>'
        + '<span>J’accepte que ma photo soit visible par l’équipe (handiplagistes et responsables), dans le trombinoscope et comme photo de profil. Je peux la changer ou la retirer à tout moment.</span></label>'
        + '<label class="rec-deposer rec-photo-btn is-off" aria-disabled="true">Ajouter ma photo<input type="file" accept="image/*" data-photo disabled></label>';
    }
  }

  bloc.addEventListener('change', async function (ev) {
    var t = ev.target;
    if (t.matches('[data-accord-photo]')) {
      var inp = bloc.querySelector('input[data-photo]'), lab = inp.closest('label');
      inp.disabled = !t.checked; lab.classList.toggle('is-off', !t.checked); lab.setAttribute('aria-disabled', String(!t.checked));
      return;
    }
    if (!t.matches('input[data-photo]') || !t.files.length) return;
    var f = t.files[0]; t.value = '';
    var blob;
    try { blob = await window.recadrerPhoto(f); } catch (e) { dire(e.message); return; }
    if (!blob) return;
    dire('Envoi de la photo…');
    var ancien = photo && photo.chemin;
    var chemin = uid + '/' + Date.now().toString(36) + '.jpg';
    var up = await supabaseClient.storage.from(BUCKET).upload(chemin, blob, { contentType: 'image/jpeg', upsert: false });
    if (up.error) { dire('Photo non envoyée : vérifiez votre connexion internet, puis réessayez.'); return; }
    var maintenant = new Date().toISOString();
    var r = await supabaseClient.from('trombinoscope').upsert({ user_id: uid, chemin: chemin, accord_at: maintenant, maj_at: maintenant, maj_par: uid }, { onConflict: 'user_id' });
    if (r.error) { await supabaseClient.storage.from(BUCKET).remove([chemin]); dire('Photo non enregistrée : vérifiez votre connexion internet, puis réessayez.'); return; }
    if (ancien) supabaseClient.storage.from(BUCKET).remove([ancien]);
    await charger();
    dire('Photo enregistrée.');
  });

  bloc.addEventListener('click', async function (ev) {
    if (!ev.target.closest('[data-retirer-photo]')) return;
    var ancien = photo && photo.chemin;
    var r = await supabaseClient.from('trombinoscope').delete().eq('user_id', uid);
    if (r.error) { dire('Photo non retirée : vérifiez votre connexion internet.'); return; }
    if (ancien) supabaseClient.storage.from(BUCKET).remove([ancien]);
    await charger();
    dire('Photo retirée.');
    var c = bloc.querySelector('[data-accord-photo]'); if (c) c.focus();
  });

  charger();
})();
