// Fonction serveur : tâches de la nuit, appelée chaque jour à 4 h (UTC) par Supabase (pg_cron, voir migration-lot3.sql)
//   1. Pièces des dossiers de recrutement : supprimées après la durée de conservation réglée
//      (Planning › Réglages), avec un e-mail de rappel aux responsables une semaine avant
//   2. Justificatifs des usagers qui ne servent plus (remplacés, inscription supprimée) : supprimés
//      Avant : usagers, durées de conservation (RGPD) : réservations de plus de 2 saisons anonymisées ; dossier inactif
//      depuis 2 saisons averti par e-mail, puis supprimé 30 jours plus tard avec son compte (migration-conservation-usagers.sql)
//   3. Groupes : rappel de la veille aux groupes attendus demain, relance des responsables pour les demandes
//      en attente depuis plus de 24 h (fonction « courriel », action « groupes_rappels »)
//   4. Groupes, durées de conservation (RGPD) : anciennes demandes et structures inactives depuis 2 ans supprimées,
//      avec leur compte de connexion (fonction SQL purger_donnees_groupes, migration-groupe-fiche.sql)
//   5. Événements, documents à fournir : rappel 3 jours avant si un document manque ; documents supprimés
//      un mois après l'événement (migration-evenements-documents.sql)
// Protégée par un secret propre à la base (table taches_secret) : personne d'autre ne peut la déclencher.
// Secret Supabase utilisé pour les e-mails : BREVO_API_KEY (sans lui, la tâche tourne quand même, sans rappel).
import { createClient } from 'npm:@supabase/supabase-js@2.110.2'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const gabarit = (titre: string, paragraphes: string[]) => `<!doctype html><html lang="fr"><body style="margin:0;background:#f3f6fa;font-family:Arial,Helvetica,sans-serif;color:#1f2a3d">
<div style="max-width:560px;margin:0 auto;padding:24px"><div style="background:#fff;border-radius:12px;padding:28px">
<p style="margin:0 0 6px;color:#05559b;font-weight:bold;font-size:14px">Handiplage · CCAS d'Antibes</p>
<h1 style="margin:0 0 18px;font-size:22px;color:#0f1b2e">${esc(titre)}</h1>
${paragraphes.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${esc(p)}</p>`).join('')}
</div></div></body></html>`
const frDate = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })

Deno.serve(async (req) => {
  const url = Deno.env.get('SUPABASE_URL') ?? '', service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: s } = await admin.from('taches_secret').select('secret').eq('id', 1).single()
  if (!s || s.secret !== (req.headers.get('x-taches-secret') ?? '')) return json({ error: 'Non autorisé' }, 401)

  const bilan: Record<string, unknown> = {}
  const { data: reg } = await admin.from('reglages').select('*').eq('id', 1).single()
  const mois = reg?.conservation_pieces_mois ?? 3

  // ── 1. Pièces des dossiers de recrutement ──
  const { data: recrues } = await admin.from('recrues')
    .select('id, prenom, nom, valide_at, pieces_rappel_at').eq('statut', 'valide').is('pieces_supprimees_at', null).not('valide_at', 'is', null)
  const echeance = (r: { valide_at: string }) => { const d = new Date(r.valide_at); d.setMonth(d.getMonth() + mois); return d }
  const maintenant = Date.now()
  const aSupprimer = (recrues ?? []).filter((r) => echeance(r).getTime() <= maintenant)
  const aRappeler = (recrues ?? []).filter((r) => !r.pieces_rappel_at && echeance(r).getTime() > maintenant && echeance(r).getTime() - maintenant <= 7 * 864e5)
  let supprimees = 0
  for (const r of aSupprimer) {
    // Tout le dossier de fichiers de la recrue (y compris des fichiers sans ligne en base)
    const { data: fichiers } = await admin.storage.from('recrutement').list(r.id, { limit: 1000 })
    const chemins = (fichiers ?? []).map((f: { name: string }) => `${r.id}/${f.name}`)
    if (chemins.length) await admin.storage.from('recrutement').remove(chemins)
    await admin.from('recrue_documents').delete().eq('recrue_id', r.id)
    await admin.from('recrues').update({ pieces_supprimees_at: new Date().toISOString() }).eq('id', r.id)
    supprimees++
  }
  bilan.pieces_supprimees = supprimees

  // Rappel aux responsables, une semaine avant
  if (aRappeler.length && reg?.expediteur_email && Deno.env.get('BREVO_API_KEY')) {
    const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
    const responsables = (users?.users ?? []).filter((u: { app_metadata?: Record<string, unknown>; email?: string }) => u.app_metadata?.role === 'staff' && u.app_metadata?.responsable && u.email)
    const lignes = aRappeler.map((r) => `${r.prenom} ${String(r.nom).toUpperCase()} : le ${frDate(echeance(r))}`)
    const paragraphes = [`Les pièces de ${aRappeler.length} dossier(s) de recrutement seront supprimées automatiquement dans moins d’une semaine (durée de conservation : ${mois} mois après la validation) :`, ...lignes,
      'Pensez à vérifier que le service RH les a bien récupérées. Pour garder un dossier plus longtemps, allongez la durée dans Planning › Réglages › Conservation des données.']
    for (const u of responsables) {
      await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': Deno.env.get('BREVO_API_KEY')!, 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: reg.expediteur_email, name: reg.expediteur_nom }, replyTo: { email: reg.expediteur_email, name: reg.expediteur_nom }, to: [{ email: u.email }],
          subject: 'Handiplage : pièces de recrutement bientôt supprimées', textContent: paragraphes.join('\n\n'), htmlContent: gabarit('Pièces de recrutement bientôt supprimées', paragraphes) }),
      }).catch(() => null)
    }
    await admin.from('recrues').update({ pieces_rappel_at: new Date().toISOString() }).in('id', aRappeler.map((r) => r.id))
    bilan.rappels = responsables.length
  }

  // ── Usagers : durées de conservation (une erreur ici n'empêche pas le reste) ──
  try {
    const { data: avis, error: ea } = await admin.rpc('preparer_avis_conservation')
    if (ea) throw ea
    const ids = (avis ?? []).map((a: { inscription_id: string }) => a.inscription_id)
    if (ids.length) {
      const r = await fetch(url + '/functions/v1/courriel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (Deno.env.get('SUPABASE_ANON_KEY') ?? ''), 'x-taches-secret': String(s.secret) },
        body: JSON.stringify({ action: 'usagers_conservation', ids }),
      })
      bilan.usagers_avertis = await r.json().catch(() => r.status)
    }
    const { data: comptes, error } = await admin.rpc('purger_donnees_usagers')
    if (error) throw error
    let supprimes = 0
    for (const c of (comptes ?? []) as { user_id: string | null }[]) {
      if (!c.user_id) continue
      // Uniquement des comptes d'usager (jamais un compte de l'équipe, d'un handiplagiste ou d'un groupe)
      const { data: u } = await admin.auth.admin.getUserById(c.user_id)
      const role = u?.user?.app_metadata?.role
      if (!u?.user || (role && role !== 'user')) continue
      const { error: e } = await admin.auth.admin.deleteUser(c.user_id)
      if (!e) supprimes++
    }
    bilan.usagers_comptes_supprimes = supprimes
  } catch (e) { bilan.usagers_conservation = (e as Error).message }

  // ── 2. Justificatifs des usagers devenus inutiles ──
  const { data: orphelins } = await admin.rpc('_justificatifs_orphelins')
  const chemins = (orphelins ?? []).map((o: { chemin: string }) => o.chemin)
  for (let i = 0; i < chemins.length; i += 100) await admin.storage.from('justificatifs').remove(chemins.slice(i, i + 100))
  bilan.justificatifs_orphelins = chemins.length

  // ── 3. Espace groupe : rappels (une erreur ici n'empêche pas le reste) ──
  try {
    const r = await fetch(url + '/functions/v1/courriel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (Deno.env.get('SUPABASE_ANON_KEY') ?? ''), 'x-taches-secret': String(s.secret) },
      body: JSON.stringify({ action: 'groupes_rappels' }),
    })
    bilan.groupes = await r.json().catch(() => r.status)
  } catch (e) { bilan.groupes = (e as Error).message }

  // ── 4. Espace groupe : durées de conservation ──
  try {
    const { data: comptes, error } = await admin.rpc('purger_donnees_groupes')
    if (error) throw error
    let supprimes = 0
    for (const c of (comptes ?? []) as { user_id: string }[]) {
      // Uniquement des comptes de groupe (jamais un compte de l'équipe ou d'un usager)
      const { data: u } = await admin.auth.admin.getUserById(c.user_id)
      if (u?.user?.app_metadata?.role !== 'groupe') continue
      const { error: e } = await admin.auth.admin.deleteUser(c.user_id)
      if (!e) supprimes++
    }
    bilan.groupes_comptes_supprimes = supprimes
  } catch (e) { bilan.groupes_conservation = (e as Error).message }

  // ── 5. Événements : documents à fournir (migration-evenements-documents.sql ; une erreur ici n'empêche pas le reste) ──
  //   Rappel 3 jours avant aux inscrits à qui il manque un document ;
  //   documents supprimés un mois après l'événement (RGPD), fichiers remplacés ou devenus inutiles supprimés.
  try {
    const r = await fetch(url + '/functions/v1/courriel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (Deno.env.get('SUPABASE_ANON_KEY') ?? ''), 'x-taches-secret': String(s.secret) },
      body: JSON.stringify({ action: 'evenements_pieces_rappels' }),
    })
    bilan.evenements_rappels = await r.json().catch(() => r.status)
  } catch (e) { bilan.evenements_rappels = (e as Error).message }
  try {
    const { data: fichiers, error } = await admin.rpc('_evt_fichiers_a_supprimer')
    if (error) throw error
    const liste = (fichiers ?? []).map((f: { chemin: string }) => f.chemin)
    for (let i = 0; i < liste.length; i += 100) await admin.storage.from('evenements').remove(liste.slice(i, i + 100))
    const { data: n } = await admin.rpc('_evt_purger_pieces')
    bilan.evenements_fichiers_supprimes = liste.length
    bilan.evenements_documents_purges = n ?? 0
  } catch (e) { bilan.evenements_documents = (e as Error).message }

  // ── 6. Trombinoscope (migration-trombinoscope.sql) : photos des personnes sorties du vivier,
  //   puis fichiers qui ne correspondent plus à aucune photo (remplacée, retirée, compte supprimé)
  try {
    const { data: n, error } = await admin.rpc('_trombi_purger')
    if (error) throw error
    const { data: orph, error: eo } = await admin.rpc('_trombi_fichiers_orphelins')
    if (eo) throw eo
    const liste = (orph ?? []) as string[]
    for (let i = 0; i < liste.length; i += 100) await admin.storage.from('trombinoscope').remove(liste.slice(i, i + 100))
    bilan.trombi_photos_purgees = n ?? 0
    bilan.trombi_fichiers_supprimes = liste.length
  } catch (e) { bilan.trombinoscope = (e as Error).message }

  return json({ success: true, ...bilan })
})
