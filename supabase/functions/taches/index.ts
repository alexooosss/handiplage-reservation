// Fonction serveur : tâches de la nuit, appelée chaque jour à 4 h (UTC) par Supabase (pg_cron, voir migration-lot3.sql)
//   1. Pièces des dossiers de recrutement : supprimées après la durée de conservation réglée
//      (Planning › Réglages), avec un e-mail de rappel aux responsables une semaine avant
//   2. Justificatifs des usagers qui ne servent plus (remplacés, inscription supprimée) : supprimés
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

  // ── 2. Justificatifs des usagers devenus inutiles ──
  const { data: orphelins } = await admin.rpc('_justificatifs_orphelins')
  const chemins = (orphelins ?? []).map((o: { chemin: string }) => o.chemin)
  for (let i = 0; i < chemins.length; i += 100) await admin.storage.from('justificatifs').remove(chemins.slice(i, i + 100))
  bilan.justificatifs_orphelins = chemins.length

  return json({ success: true, ...bilan })
})
