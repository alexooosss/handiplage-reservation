// Fausse base Supabase (données fictives, en mémoire) : mode démo du site (demo/moteur.js) et captures des guides (outils/guides).
// Reproduit ce dont les sites ont besoin de PostgREST : filtres, tri, limite, comptage, jointures simples,
// lecture d'un seul objet, insertion / mise à jour / suppression, et des fonctions RPC à la demande.
'use strict';

function creerBase(tables, options) {
  options = options || {};
  var rpc = options.rpc || {};
  var fonctions = options.fonctions || {};
  var journal = [];

  function valeur(v) {
    if (v === 'null') return null;
    if (v === 'true') return true;
    if (v === 'false') return false;
    return v;
  }
  function egal(a, b) {
    if (a === null || a === undefined) return b === null;
    if (typeof a === 'boolean') return a === b || String(a) === String(b);
    return String(a) === String(b);
  }
  function comparer(a, b) {
    if (a === null || a === undefined) return 1;
    if (b === null || b === undefined) return -1;
    if (typeof a === 'number' && !isNaN(+b)) return a - +b;
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  }
  function listeIn(v) { return v.replace(/^\(|\)$/g, '').split(',').map(function (x) { return x.replace(/^"|"$/g, ''); }); }
  function teste(ligne, col, expr) {
    var non = false;
    if (expr.indexOf('not.') === 0) { non = true; expr = expr.slice(4); }
    var i = expr.indexOf('.'), op = expr.slice(0, i), v = expr.slice(i + 1), a = ligne[col], r;
    switch (op) {
      case 'eq': r = egal(a, valeur(v)); break;
      case 'neq': r = !egal(a, valeur(v)); break;
      case 'gt': r = a !== null && a !== undefined && comparer(a, v) > 0; break;
      case 'gte': r = a !== null && a !== undefined && comparer(a, v) >= 0; break;
      case 'lt': r = a !== null && a !== undefined && comparer(a, v) < 0; break;
      case 'lte': r = a !== null && a !== undefined && comparer(a, v) <= 0; break;
      case 'in': r = listeIn(v).some(function (x) { return egal(a, x); }); break;
      case 'is': r = v === 'null' ? (a === null || a === undefined) : egal(a, valeur(v)); break;
      case 'like': case 'ilike': {
        var re = new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/%/g, '.*') + '$', op === 'ilike' ? 'i' : '');
        r = re.test(String(a == null ? '' : a)); break;
      }
      case 'cs': { var l = listeIn(v.replace(/^\{|\}$/g, '')); r = Array.isArray(a) && l.every(function (x) { return a.indexOf(x) >= 0; }); break; }
      case 'ov': { var l2 = listeIn(v.replace(/^\{|\}$/g, '')); r = Array.isArray(a) && l2.some(function (x) { return a.indexOf(x) >= 0; }); break; }
      default: r = true;
    }
    return non ? !r : r;
  }
  // or=(a.eq.1,b.is.null) ; and=(...) ; imbrications simples
  function decouper(s) {
    var parts = [], prof = 0, cur = '';
    for (var k = 0; k < s.length; k++) {
      var c = s[k];
      if (c === '(') prof++;
      if (c === ')') prof--;
      if (c === ',' && prof === 0) { parts.push(cur); cur = ''; } else cur += c;
    }
    if (cur) parts.push(cur);
    return parts;
  }
  function testeLogique(ligne, type, corps) {
    var parts = decouper(corps.replace(/^\(|\)$/g, ''));
    var res = parts.map(function (p) {
      var m = p.match(/^(or|and)(\(.*\))$/);
      if (m) return testeLogique(ligne, m[1], m[2]);
      var i = p.indexOf('.');
      return teste(ligne, p.slice(0, i), p.slice(i + 1));
    });
    return type === 'or' ? res.some(Boolean) : res.every(Boolean);
  }
  function filtrer(lignes, params) {
    return lignes.filter(function (l) {
      for (var k = 0; k < params.length; k++) {
        var cle = params[k][0], v = params[k][1];
        if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].indexOf(cle) >= 0) continue;
        if (cle === 'or' || cle === 'and') { if (!testeLogique(l, cle, v)) return false; continue; }
        if (cle.indexOf('.') > 0) continue;   // filtre sur une table jointe : ignoré
        if (!teste(l, cle, v)) return false;
      }
      return true;
    });
  }
  function singulier(t) { return t.replace(/s$/, ''); }
  function joindre(table, lignes, select) {
    if (!select) return lignes;
    var parts = decouper(select);
    var chemins = parts.map(function (p) { return p.match(/^(\w+):(\w+)->>?(\w+)$/); }).filter(Boolean);
    if (chemins.length) lignes = lignes.map(function (l) {
      var o = Object.assign({}, l);
      chemins.forEach(function (c) { var src = l[c[2]]; o[c[1]] = src && typeof src === "object" ? (src[c[3]] === undefined ? null : src[c[3]]) : null; });
      return o;
    });
    var jointures = parts.filter(function (p) { return /\(/.test(p); }).map(function (p) {
      var m = p.match(/^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/);
      return m ? { alias: m[1] || m[2], nom: m[2], sel: m[3] } : null;
    }).filter(Boolean);
    if (!jointures.length) return lignes;
    return lignes.map(function (l) {
      var o = Object.assign({}, l);
      jointures.forEach(function (j) {
        var cible = tables[j.nom] || [];
        var fk = singulier(j.nom) + '_id';
        if (fk in l || (j.nom === 'groupes' && 'groupe_id' in l)) {
          var p = cible.find(function (x) { return x.id === l[fk]; }) || null;
          o[j.alias] = p ? joindre(j.nom, [p], j.sel)[0] : null;
        } else {
          var fkEnfant = singulier(table) + '_id';
          o[j.alias] = joindre(j.nom, cible.filter(function (x) { return x[fkEnfant] === l.id; }), j.sel);
        }
      });
      return o;
    });
  }
  function trier(lignes, order) {
    if (!order) return lignes;
    var cles = order.split(',').map(function (o) {
      var p = o.split('.');
      return { col: p[0], desc: p.indexOf('desc') > 0, nullsFirst: p.indexOf('nullsfirst') > 0 };
    });
    return lignes.slice().sort(function (a, b) {
      for (var k = 0; k < cles.length; k++) {
        var c = cles[k], x = a[c.col], y = b[c.col];
        var xn = x === null || x === undefined, yn = y === null || y === undefined;
        if (xn && yn) continue;
        if (xn) return c.nullsFirst ? -1 : 1;
        if (yn) return c.nullsFirst ? 1 : -1;
        var r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr');
        if (r) return c.desc ? -r : r;
      }
      return 0;
    });
  }
  var compteurId = 1;
  function nouvelId() { return '00000000-0000-4000-8000-' + String(900000000000 + compteurId++); }

  function json(corps, extra) {
    return Object.assign({ __brut: corps === undefined ? '' : JSON.stringify(corps) }, extra || {});
  }

  // Point d'entrée : (url, accept, requête CDP) → réponse pour cdp.js, ou null pour laisser passer
  function repondre(url, accept, req) {
    var m = url.match(/^https:\/\/[^/]+\.supabase\.co(\/[^?]*)(?:\?(.*))?$/);
    if (!m) return null;
    var chemin = m[1], requete = m[2] || '';
    var methode = req.method || 'GET';
    var entetes = req.headers || {};
    var prefer = entetes.Prefer || entetes.prefer || '';
    var acc = accept || entetes.Accept || entetes.accept || '';
    var corps = null;
    try { corps = req.postData ? JSON.parse(req.postData) : null; } catch (e) { corps = req.postData; }
    journal.push(methode + ' ' + chemin + (requete ? '?' + decodeURIComponent(requete).slice(0, 160) : ''));

    if (chemin.indexOf('/functions/v1/') === 0) {
      var nomF = chemin.slice('/functions/v1/'.length);
      var f = fonctions[nomF];
      return json(f ? f(corps, req) : { success: true });
    }
    if (chemin.indexOf('/storage/v1/') === 0) {
      if (/\/object\/sign\/[^/]+$/.test(chemin) && corps && corps.paths) return json(corps.paths.map(function (p) { return { path: p, signedURL: chemin.replace('/storage/v1/object/sign/', '/object/public/') + '/' + p + '?token=faux', error: null }; }));
      if (/\/object\/sign\//.test(chemin)) return json({ signedURL: chemin.replace('/storage/v1/object/sign/', '/object/public/') + '?token=faux' });
      if (/\/object\/list\//.test(chemin)) return json([]);
      if (options.fichier && methode === 'GET') { var fi = options.fichier(chemin); if (fi) return fi; }
      return json({ Key: 'faux' });
    }
    if (chemin.indexOf('/auth/v1/') === 0) {
      if (options.utilisateur) return json(options.utilisateur);
      return json({});
    }
    var r = chemin.match(/^\/rest\/v1\/(rpc\/)?(\w+)$/);
    if (!r) return json([]);
    if (r[1]) {
      var h = rpc[r[2]];
      var res = h ? h(corps || {}, tables) : null;
      return json(res === undefined ? null : res);
    }
    var nom = r[2];
    if (!tables[nom]) tables[nom] = [];
    var params = requete ? requete.split('&').map(function (p) {
      var i = p.indexOf('='); return [decodeURIComponent(p.slice(0, i)), decodeURIComponent(p.slice(i + 1))];
    }) : [];
    var get = function (k) { var p = params.find(function (x) { return x[0] === k; }); return p ? p[1] : null; };
    var unSeul = /vnd\.pgrst\.object/.test(acc);

    if (methode === 'GET' || methode === 'HEAD') {
      var lignes = trier(filtrer(tables[nom], params), get('order'));
      var total = lignes.length;
      var off = +(get('offset') || 0), lim = get('limit');
      lignes = lignes.slice(off, lim ? off + +lim : undefined);
      lignes = joindre(nom, lignes, get('select'));
      var extra = { __entetes: [{ name: 'Content-Range', value: (lignes.length ? off + '-' + (off + lignes.length - 1) : '*') + '/' + total }] };
      if (methode === 'HEAD') return Object.assign({ __brut: '' }, extra);
      if (unSeul) {
        if (!lignes.length) return json({ code: 'PGRST116', message: 'no rows' }, { __code: 406 });
        return json(lignes[0], extra);
      }
      return json(lignes, extra);
    }
    if (methode === 'POST') {
      var aInserer = Array.isArray(corps) ? corps : [corps];
      var conflit = get('on_conflict');
      var resultat = aInserer.map(function (o) {
        o = Object.assign({}, o);
        if (conflit || /merge-duplicates/.test(prefer)) {
          var cols = (conflit || 'id').split(',');
          var ex = tables[nom].find(function (x) { return cols.every(function (c) { return egal(x[c], o[c]); }); });
          if (ex) { Object.assign(ex, o); return ex; }
        }
        if (!('id' in o) && options.sansId !== nom) o.id = nouvelId();
        if (!('created_at' in o)) o.created_at = new Date().toISOString();
        tables[nom].push(o);
        return o;
      });
      if (unSeul) return json(resultat[0], { __code: 201 });
      return json(/return=representation/.test(prefer) ? resultat : resultat, { __code: 201 });
    }
    if (methode === 'PATCH') {
      var cibles = filtrer(tables[nom], params);
      cibles.forEach(function (x) { Object.assign(x, corps); });
      if (unSeul) return cibles.length ? json(cibles[0]) : json({ code: 'PGRST116' }, { __code: 406 });
      return json(cibles);
    }
    if (methode === 'DELETE') {
      var garder = [], supprimes = [];
      var vises = filtrer(tables[nom], params);
      tables[nom].forEach(function (x) { (vises.indexOf(x) >= 0 ? supprimes : garder).push(x); });
      tables[nom] = garder;
      return json(supprimes);
    }
    return json([]);
  }
  return { repondre: repondre, tables: tables, journal: journal };
}

// Horloge figée : le navigateur se croit au jour et à l'heure donnés (l'heure avance normalement ensuite)
function scriptHorloge(isoLocal) {
  return '(function(){var D=Date,dec=new D(' + JSON.stringify(isoLocal) + ').getTime()-D.now();'
    + 'function F(){var a=[].slice.call(arguments);if(!(this instanceof F))return new D(D.now()+dec).toString();'
    + 'if(!a.length)return new D(D.now()+dec);return new (Function.prototype.bind.apply(D,[null].concat(a)))();}'
    + 'F.prototype=D.prototype;F.now=function(){return D.now()+dec};F.parse=D.parse;F.UTC=D.UTC;window.Date=F;})();';
}

if (typeof module !== 'undefined' && module.exports) module.exports = { creerBase: creerBase, scriptHorloge: scriptHorloge };
else window.FauxSupabase = { creerBase: creerBase, scriptHorloge: scriptHorloge };
