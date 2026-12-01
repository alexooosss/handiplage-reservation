'use strict';
// Justificatifs dans l'espace de fichiers : dépôt, relecture, enregistrement sans doublon, repli si indisponible.
// Supabase est simulé (aucun accès réseau).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// FileReader minimal (absent de Node)
class FileReader { readAsDataURL(b) { b.arrayBuffer().then((buf) => { this.result = `data:${b.type || 'application/octet-stream'};base64,` + Buffer.from(buf).toString('base64'); this.onload(); }); } }

function contexte(storageDispo) {
  const fichiers = {}, lignes = {}, depots = [];
  const supabaseClient = {
    storage: { from: (bucket) => ({
      upload: async (chemin, blob) => { if (!storageDispo) return { error: { message: 'Bucket not found' } }; fichiers[chemin] = blob; depots.push(chemin); return { data: { path: chemin }, error: null }; },
      download: async (chemin) => (fichiers[chemin] ? { data: new Blob([await fichiers[chemin].arrayBuffer()], { type: '' }), error: null } : { data: null, error: { message: 'Object not found' } }),
    }) },
    from: () => {
      const q = { _maj: null, select() { return q; }, eq(_, id) { q._id = id; return q; }, single: async () => ({ data: q._maj ? { id: q._id } : { justificatif1: lignes[q._id]?.justificatif1 ?? null, justificatif2: lignes[q._id]?.justificatif2 ?? null }, error: null }),
        update(row) { q._maj = row; lignes[q._ref] = row.metadata; return q; } };
      return q;
    },
    rpc: async () => ({ data: [], error: null }),
  };
  const ctx = { supabaseClient, console: { warn() {}, error() {}, log() {} }, window: { crypto: require('crypto').webcrypto }, crypto: require('crypto').webcrypto, Blob, FileReader, atob: (s) => Buffer.from(s, 'base64').toString('binary'), Uint8Array, Promise, Object, JSON, Date, Math, Array, String };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/supabase-inscriptions.js'), 'utf8'), ctx);
  return { ctx, fichiers, lignes, depots };
}

const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a-fausse-image').toString('base64');

(async () => {
  // 1. Dépôt : la data URL devient une référence courte, le fichier est dans l'espace « inscriptions/… »
  {
    const { ctx, fichiers, depots } = contexte(true);
    const meta = await ctx._justifsVersStockage({ justificatif1: png, justificatif1Name: 'cni.png', justificatif2: null });
    assert.match(meta.justificatif1, /^stockage:image\/png:inscriptions\/[0-9a-f-]+\/document\.png$/);
    assert.equal(depots.length, 1);
    assert.ok(Object.keys(fichiers)[0].startsWith('inscriptions/'));
    console.log('✓ dépôt : référence courte, fichier dans inscriptions/');

    // 2. Relecture : la référence redevient exactement la même data URL (type compris)
    const ref = meta.justificatif1;
    const url = await ctx._refVersDataUrl(ref);
    assert.equal(url, png);
    console.log('✓ relecture : même data URL qu’au dépôt');

    // 3. Fiche réenregistrée avec la data URL relue : pas de nouveau dépôt, même référence
    const meta2 = await ctx._justifsVersStockage({ justificatif1: url });
    assert.equal(meta2.justificatif1, ref);
    assert.equal(depots.length, 1);
    console.log('✓ réenregistrement : aucun doublon');
  }
  // 4. Espace de fichiers indisponible (migration pas encore faite) : le justificatif reste dans la base
  {
    const { ctx, depots } = contexte(false);
    const meta = await ctx._justifsVersStockage({ justificatif1: png });
    assert.equal(meta.justificatif1, png);
    assert.equal(depots.length, 0);
    console.log('✓ repli : justificatif gardé dans la base si l’espace de fichiers manque');
  }
  // 5. Format refusé (ex. SVG) : jamais déposé
  {
    const { ctx } = contexte(true);
    const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64');
    await assert.rejects(() => ctx.deposerJustificatif(svg));
    console.log('✓ format non pris en charge refusé');
  }
  console.log('\n✅ test-justificatifs.js OK');
})().catch((e) => { console.error(e); process.exit(1); });
