// js/reponses-types.js
// Réponses types de l'onglet Messages : liste commune à toute l'équipe (table « reponses_types »),
// insérées d'un clic dans la réponse, et modifiables sur place : ajouter, renommer, réécrire,
// supprimer, monter / descendre. Sans la table (migration pas encore lancée), les trois réponses
// d'origine restent proposées, en lecture seule.
//   ReponsesTypes.monter(conteneur, zoneDeTexte)
'use strict';

var ReponsesTypes = (function () {
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var liste = null, enBase = true;

  async function charger() {
    var r = await supabaseClient.from('reponses_types').select('*').order('ordre').order('created_at');
    if (r.error) {
      enBase = false;
      liste = (typeof MSG_MODELES !== 'undefined' ? MSG_MODELES : []).map(function (m, i) { return { id: 'local-' + i, titre: m.label, texte: m.texte, ordre: i }; });
    } else { enBase = true; liste = r.data || []; }
    return liste;
  }

  function inserer(txt, texte) {
    var v = txt.value.trim();
    txt.value = v ? v + '\n\n' + texte : texte;
    txt.focus();
    txt.setSelectionRange(txt.value.length, txt.value.length);
  }

  function rendreBoutons(cont, txt) {
    cont.innerHTML = '<div class="rt-boutons">'
      + liste.map(function (m) { return '<button type="button" class="mx-modele" data-id="' + esc(m.id) + '" title="' + esc(m.texte.slice(0, 200)) + '">' + esc(m.titre) + '</button>'; }).join('')
      + '<button type="button" class="rt-gerer" aria-expanded="false">✎ Gérer les réponses types</button></div>'
      + '<div class="rt-editeur" hidden></div>';
    cont.querySelectorAll('.mx-modele').forEach(function (b) {
      b.addEventListener('click', function () { var m = liste.find(function (x) { return String(x.id) === b.dataset.id; }); if (m) inserer(txt, m.texte); });
    });
    var gerer = cont.querySelector('.rt-gerer'), ed = cont.querySelector('.rt-editeur');
    gerer.addEventListener('click', function () {
      ed.hidden = !ed.hidden;
      gerer.setAttribute('aria-expanded', String(!ed.hidden));
      if (!ed.hidden) rendreEditeur(cont, txt, ed);
    });
  }

  function rendreEditeur(cont, txt, ed) {
    if (!enBase) {
      ed.innerHTML = '<p class="rt-note">Pour modifier les réponses types, la migration « demandes lot 1 » doit d\'abord être lancée dans Supabase.</p>';
      return;
    }
    ed.innerHTML = '<p class="rt-note">Liste commune à toute l\'équipe. Les changements sont enregistrés pour tout le monde.</p>'
      + liste.map(function (m, i) {
        return '<div class="rt-ligne" data-id="' + esc(m.id) + '">'
          + '<label>Titre<input type="text" class="rt-titre" maxlength="80" value="' + esc(m.titre) + '"></label>'
          + '<label>Texte<textarea class="rt-texte" rows="3" maxlength="4000">' + esc(m.texte) + '</textarea></label>'
          + '<div class="rt-acts">'
          +   '<button type="button" class="rt-haut" aria-label="Monter « ' + esc(m.titre) + ' »"' + (i === 0 ? ' disabled' : '') + '>↑</button>'
          +   '<button type="button" class="rt-bas" aria-label="Descendre « ' + esc(m.titre) + ' »"' + (i === liste.length - 1 ? ' disabled' : '') + '>↓</button>'
          +   '<span class="rt-esp"></span>'
          +   '<button type="button" class="rt-suppr">Supprimer</button>'
          +   '<button type="button" class="rt-enreg">Enregistrer</button>'
          + '</div></div>';
      }).join('')
      + '<div class="rt-ligne rt-nouvelle">'
      +   '<label>Titre<input type="text" class="rt-titre" maxlength="80" placeholder="ex. Fermeture pour météo"></label>'
      +   '<label>Texte<textarea class="rt-texte" rows="3" maxlength="4000" placeholder="Le texte inséré dans la réponse"></textarea></label>'
      +   '<div class="rt-acts"><span class="rt-esp"></span><button type="button" class="rt-ajouter">＋ Ajouter cette réponse type</button></div>'
      + '</div>'
      + '<p class="rt-etat" role="status"></p>';
    var etat = ed.querySelector('.rt-etat');
    var dire = function (t) { etat.textContent = t; };
    var rafraichir = async function (message) { await charger(); rendreBoutons(cont, txt); var e2 = cont.querySelector('.rt-editeur'); e2.hidden = false; cont.querySelector('.rt-gerer').setAttribute('aria-expanded', 'true'); rendreEditeur(cont, txt, e2); if (message) e2.querySelector('.rt-etat').textContent = message; };
    var lire = function (ligne) { return { titre: ligne.querySelector('.rt-titre').value.trim(), texte: ligne.querySelector('.rt-texte').value.trim() }; };

    ed.querySelectorAll('.rt-ligne[data-id]').forEach(function (ligne) {
      var id = ligne.dataset.id, i = liste.findIndex(function (m) { return String(m.id) === id; });
      ligne.querySelector('.rt-enreg').addEventListener('click', async function () {
        var v = lire(ligne);
        if (!v.titre || !v.texte) { dire('Le titre et le texte sont obligatoires.'); return; }
        var r = await supabaseClient.from('reponses_types').update({ titre: v.titre, texte: v.texte, updated_at: new Date().toISOString() }).eq('id', id);
        if (r.error) { dire('Non enregistré : ' + r.error.message); return; }
        rafraichir('« ' + v.titre + ' » enregistrée.');
      });
      ligne.querySelector('.rt-suppr').addEventListener('click', async function () {
        if (!confirm('Supprimer la réponse type « ' + liste[i].titre + ' » pour toute l\'équipe ?')) return;
        var r = await supabaseClient.from('reponses_types').delete().eq('id', id);
        if (r.error) { dire('Non supprimée : ' + r.error.message); return; }
        rafraichir('Réponse type supprimée.');
      });
      var deplacer = async function (sens) {
        var j = i + sens; if (j < 0 || j >= liste.length) return;
        var ordre = liste.map(function (m) { return m.id; });
        ordre.splice(j, 0, ordre.splice(i, 1)[0]);
        var res = await Promise.all(ordre.map(function (mid, k) { return supabaseClient.from('reponses_types').update({ ordre: k + 1 }).eq('id', mid); }));
        var err = res.find(function (x) { return x.error; });
        if (err) { dire('Ordre non enregistré : ' + err.error.message); return; }
        await rafraichir('Ordre enregistré.');
        var b = cont.querySelector('.rt-ligne[data-id="' + id + '"] ' + (sens < 0 ? '.rt-haut' : '.rt-bas'));
        if (b && !b.disabled) b.focus();
      };
      ligne.querySelector('.rt-haut').addEventListener('click', function () { deplacer(-1); });
      ligne.querySelector('.rt-bas').addEventListener('click', function () { deplacer(1); });
    });
    ed.querySelector('.rt-ajouter').addEventListener('click', async function () {
      var v = lire(ed.querySelector('.rt-nouvelle'));
      if (!v.titre || !v.texte) { dire('Le titre et le texte sont obligatoires.'); return; }
      var max = liste.reduce(function (s, m) { return Math.max(s, m.ordre || 0); }, 0);
      var r = await supabaseClient.from('reponses_types').insert({ titre: v.titre, texte: v.texte, ordre: max + 1 });
      if (r.error) { dire('Non ajoutée : ' + r.error.message); return; }
      rafraichir('« ' + v.titre + ' » ajoutée.');
    });
  }

  async function monter(cont, txt) {
    if (!cont || !txt) return;
    cont.innerHTML = '<span class="rt-note">Chargement des réponses types…</span>';
    try { await charger(); } catch (e) { liste = []; }
    rendreBoutons(cont, txt);
  }

  return { monter: monter };
})();

if (typeof module !== 'undefined') module.exports = ReponsesTypes;
