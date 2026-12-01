// Fonction serveur : e-mails envoyés à la demande des responsables (via Brevo)
//   action « test »             : e-mail d'essai à l'adresse du responsable connecté
//   action « relancer_anciens » : « Souhaitez-vous revenir ? » aux anciens choisis dans le vivier
// L'adresse et le nom d'envoi se règlent dans le Planning (Réglages › E-mails), table « reglages ».
// Secret à créer dans Supabase (Edge Functions › Secrets) : BREVO_API_KEY (clé API Brevo).
import { createClient } from 'npm:@supabase/supabase-js@2.110.2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Mise en page commune des e-mails (simple, lisible, sans image)
export const gabarit = (titre: string, paragraphes: string[], bouton?: { texte: string; url: string }) => `<!doctype html>
<html lang="fr"><body style="margin:0;background:#f3f6fa;font-family:Arial,Helvetica,sans-serif;color:#1f2a3d">
<div style="max-width:560px;margin:0 auto;padding:24px">
  <div style="background:#ffffff;border-radius:12px;padding:28px">
    <p style="margin:0 0 6px;color:#05559b;font-weight:bold;font-size:14px">Handiplage · CCAS d'Antibes</p>
    <h1 style="margin:0 0 18px;font-size:22px;color:#0f1b2e">${esc(titre)}</h1>
    ${paragraphes.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${esc(p)}</p>`).join('')}
    ${bouton ? `<p style="margin:22px 0"><a href="${esc(bouton.url)}" style="display:inline-block;background:#05559b;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 24px;border-radius:10px">${esc(bouton.texte)}</a></p>
    <p style="margin:0;font-size:13px;color:#5b6576">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>${esc(bouton.url)}</p>` : ''}
  </div>
</div></body></html>`

// Envoi par Brevo, avec l'adresse d'envoi des réglages
// deno-lint-ignore no-explicit-any
export async function envoyer(admin: any, to: { email: string; name?: string }, sujet: string, texte: string, html: string) {
  const cle = Deno.env.get('BREVO_API_KEY')
  if (!cle) throw new Error('Clé Brevo absente : créez le secret BREVO_API_KEY dans Supabase (Edge Functions › Secrets)')
  const { data: reg } = await admin.from('reglages').select('expediteur_email, expediteur_nom').eq('id', 1).single()
  if (!reg?.expediteur_email) throw new Error('Adresse d’envoi non réglée : Planning › Réglages › E-mails')
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': cle, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { email: reg.expediteur_email, name: reg.expediteur_nom }, replyTo: { email: reg.expediteur_email, name: reg.expediteur_nom }, to: [to], subject: sujet, textContent: texte, htmlContent: html }),
  })
  if (!r.ok) throw new Error(`Brevo a refusé l’envoi (${r.status}) : ${(await r.text()).slice(0, 200)}`)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL') ?? '', service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '')

  // Réservé aux responsables
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  const { data: { user } } = await createClient(url, anon).auth.getUser(token)
  if (!user || user.app_metadata?.role !== 'staff' || !user.app_metadata?.responsable) return json({ error: 'Réservé aux responsables' }, 403)
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })

  let corps: { action?: string; ids?: string[]; saison?: number }
  try { corps = await req.json() } catch { return json({ error: 'Requête invalide' }, 400) }

  try {
    if (corps.action === 'test') {
      await envoyer(admin, { email: user.email! }, 'Handiplage : e-mail de test',
        'Ceci est un e-mail de test envoyé depuis le Planning Handiplage. Si vous le recevez, l’envoi des e-mails fonctionne.',
        gabarit('E-mail de test', ['Ceci est un e-mail de test envoyé depuis le Planning Handiplage.', 'Si vous le recevez, l’envoi des e-mails fonctionne.']))
      return json({ success: true, envoyes: 1 })
    }

    if (corps.action === 'relancer_anciens') {
      const saison = Number(corps.saison)
      if (!Array.isArray(corps.ids) || !corps.ids.length || !(saison > 2000)) return json({ error: 'Anciens ou saison manquants' }, 400)
      const { data: liste } = await admin.from('vivier').select('*').in('id', corps.ids)
      let envoyes = 0, ignores = 0
      const echecs: string[] = []
      for (const v of liste ?? []) {
        // Une personne qui a déjà répondu pour cette saison n'est pas relancée
        if (v.relance_saison === saison && ['oui', 'pas_cette_annee'].includes(v.relance_statut)) { ignores++; continue }
        const jeton = v.relance_saison === saison && v.relance_jeton ? v.relance_jeton : crypto.randomUUID()
        const { error } = await admin.from('vivier').update({ relance_statut: 'en_attente', relance_saison: saison, relance_jeton: jeton, relance_at: new Date().toISOString(), reponse_at: null }).eq('id', v.id)
        if (error) { echecs.push(`${v.prenom} ${v.nom}`); continue }
        const lien = `${site}/reponse-ancien.html?j=${jeton}`
        try {
          await envoyer(admin, { email: v.email, name: `${v.prenom} ${v.nom}` }, `Handiplage : saison ${saison}`,
            `Bonjour ${v.prenom},\n\nVous avez travaillé avec l’équipe Handiplage du CCAS d’Antibes. Souhaitez-vous nous rejoindre pour la saison ${saison} ?\n\nRépondez en un clic : ${lien}\n\nBien cordialement,\nL’équipe Handiplage`,
            gabarit(`Saison ${saison} : souhaitez-vous revenir ?`, [`Bonjour ${v.prenom},`, `Vous avez travaillé avec l’équipe Handiplage du CCAS d’Antibes. Souhaitez-vous nous rejoindre pour la saison ${saison} ?`, 'Répondez en un clic : oui, pas cette année, ou ne plus être contacté·e.'], { texte: 'Répondre', url: lien }))
          envoyes++
        } catch (e) { echecs.push(`${v.prenom} ${v.nom} (${(e as Error).message})`) }
      }
      return json({ success: true, envoyes, ignores, echecs })
    }

    return json({ error: 'Action inconnue' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
