// js/gilet-liste.js
// Fiche imprimable : nom et prénom des usagers inscrits (validés) qui ont accepté le port du gilet de sauvetage,
// donc pour qui il est obligatoire dans l'eau. Depuis l'onglet Inscription (bas de la liste) : la fenêtre d'impression
// du navigateur s'ouvre directement (imprimer ou « Enregistrer en PDF »), sans nouvel onglet.
'use strict';

async function imprimerListeGilets() {
  const bouton = document.getElementById('insc-gilets-btn');
  if (bouton) { if (bouton.disabled) return; bouton.disabled = true; bouton.setAttribute('aria-busy', 'true'); }
  const fin = () => { if (bouton) { bouton.disabled = false; bouton.removeAttribute('aria-busy'); } };

  let lignes;
  try {
    const res = await supabaseClient.from('inscriptions')
      .select('id,nom,prenom,statut,gilet:metadata->>gilet')
      .eq('statut', 'valide')
      .order('nom');
    if (res.error) throw res.error;
    lignes = (res.data || []).filter((r) => r.gilet === 'oui');
  } catch (e) {
    fin();
    alert('Impossible de charger la liste des gilets : ' + String((e && e.message) || e));
    return;
  }

  const ep = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const aujourdhui = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const picto = (typeof GiletSignature !== 'undefined' && GiletSignature.picto) || '';

  // Deux colonnes de noms : environ 100 personnes par page A4
  const corps = lignes.length
    ? '<ol class="liste">' + lignes.map((r, i) => '<li><span class="num">' + (i + 1) + '</span>'
      + '<b>' + ep(String(r.nom || '').toUpperCase()) + '</b> ' + ep(r.prenom) + '</li>').join('') + '</ol>'
    : '<p class="vide">Aucun usager inscrit n\'a accepté le port du gilet.</p>';

  const html = '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">'
    + '<title>Handiplage – Gilet de sauvetage obligatoire</title>'
    + '<style>'
    + '*{margin:0;padding:0;box-sizing:border-box}'
    + 'body{font-family:"Segoe UI",system-ui,Arial,sans-serif;font-size:10.5pt;color:#0f1b2e;background:#fff}'
    + '@page{margin:1.4cm 1.4cm;size:A4 portrait}'
    + '.wrap{max-width:800px;margin:0 auto;padding:24px 0}'
    + '.hdr{display:flex;align-items:center;gap:16px;padding-bottom:16px;margin-bottom:14px;border-bottom:1px solid #e2e8f0}'
    + '.hdr img{height:34px;width:auto}'
    + '.titre{flex:1;border-left:6px solid #c2410c;padding-left:12px}'
    + '.titre h1{font-size:18pt;font-weight:800;line-height:1.1;display:flex;align-items:center;gap:8px}'
    + '.titre h1 .g{color:#c2410c;font-size:22pt;display:inline-flex;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.titre p{font-size:10pt;color:#5b6576;margin-top:3px;font-weight:600}'
    + '.intro{font-size:9.5pt;color:#3b4658;margin-bottom:14px;line-height:1.45}'
    + '.liste{list-style:none;columns:2;column-gap:28px;column-rule:1px solid #e2e8f0;font-size:10.5pt}'
    + '.liste li{display:flex;align-items:baseline;gap:8px;padding:3px 6px;border-bottom:1px solid #edf1f5;break-inside:avoid;white-space:nowrap;overflow:hidden}'
    + '.liste li:nth-child(even){background:#f6f8fb;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '.liste b{font-weight:700}'
    + '.num{flex:0 0 24px;color:#94a3b8;font-size:8.5pt;text-align:right}'
    + '.vide{text-align:center;color:#94a3b8;font-style:italic;padding:14px}'
    + '.pied{margin-top:22px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:8pt;color:#94a3b8;display:flex;justify-content:space-between;gap:12px}'
    + '@media print{.wrap{padding:0}}'
    + '</style></head><body>'
    + '<div class="wrap">'
    + '<div class="hdr">'
    +   '<img src="' + new URL('logo-handiplage-mot-bleu.svg', document.baseURI).href + '" alt="Handiplage">'
    +   '<div class="titre"><h1><span class="g">' + picto + '</span>Gilet de sauvetage obligatoire</h1>'
    +   '<p>' + lignes.length + ' usager' + (lignes.length > 1 ? 's' : '') + ' inscrit' + (lignes.length > 1 ? 's' : '') + ' · liste du ' + ep(aujourdhui) + '</p></div>'
    + '</div>'
    + '<p class="intro">Ces personnes ont accepté, à leur inscription, le port du gilet de sauvetage : il est obligatoire pour elles dans l\'eau. '
    +   'Sur la plage, leur nom est suivi du pictogramme du gilet. Une personne qui refuse désormais le gilet signe l\'attestation de refus sur sa fiche.</p>'
    + corps
    + '<div class="pied"><span>Handiplage · CCAS d\'Antibes</span><span>Généré le '
    +   new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</span></div>'
    + '</div></body></html>';

  // Cadre invisible : on y met la fiche, on attend le logo, puis la fenêtre d'impression s'ouvre
  const ancien = document.getElementById('gilets-impression');
  if (ancien) ancien.remove();
  const cadre = document.createElement('iframe');
  cadre.id = 'gilets-impression';
  cadre.title = 'Liste des gilets à imprimer';
  cadre.setAttribute('aria-hidden', 'true');
  cadre.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(cadre);
  const doc = cadre.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  const logo = doc.querySelector('img');
  const pret = logo && !logo.complete
    ? new Promise((ok) => { logo.onload = logo.onerror = ok; setTimeout(ok, 2000); })
    : Promise.resolve();
  await pret;
  fin();
  cadre.contentWindow.focus();
  cadre.contentWindow.print();
}
