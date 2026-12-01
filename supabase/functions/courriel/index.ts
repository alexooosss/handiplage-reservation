// Fonction serveur : e-mails envoyés à la demande des responsables (via Brevo)
//   action « test »             : e-mail d'essai à l'adresse du responsable connecté
//   action « relancer_anciens » : « Souhaitez-vous revenir ? » aux anciens choisis dans le vivier
//   action « bilan »            : bilan du mois aux responsables (le 1er de chaque mois par pg_cron, ou à la demande).
//                                 Envoyé par l'API Brevo ET, à l'adresse d'envoi, par SMTP : les deux clés Brevo
//                                 servent chaque mois et ne sont jamais désactivées faute d'utilisation.
// L'adresse et le nom d'envoi se règlent dans le Planning (Réglages › E-mails), table « reglages ».
// Secrets à créer dans Supabase (Edge Functions › Secrets) : BREVO_API_KEY (clé API Brevo),
// BREVO_SMTP_LOGIN et BREVO_SMTP_KEY (identifiant et clé SMTP Brevo, les mêmes que dans Authentication › SMTP).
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

// Envoi par SMTP (Brevo, port 465 chiffré : Supabase bloque les ports 25 et 587)
const b64 = (s: string) => { const o = new TextEncoder().encode(s); let b = ''; for (let i = 0; i < o.length; i++) b += String.fromCharCode(o[i]); return btoa(b) }
const enTete = (s: string) => `=?UTF-8?B?${b64(s)}?=`
const lignes76 = (s: string) => s.replace(/.{1,76}/g, (l) => l + '\r\n')
export function messageMime(de: { email: string; name: string }, a: string, sujet: string, texte: string, html: string) {
  const f = 'hp-' + crypto.randomUUID()
  return [`From: ${enTete(de.name)} <${de.email}>`, `To: <${a}>`, `Reply-To: <${de.email}>`, `Subject: ${enTete(sujet)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@handiplage>`, 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${f}"`, '',
    `--${f}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', lignes76(b64(texte)),
    `--${f}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', lignes76(b64(html)), `--${f}--`].join('\r\n')
}
export async function envoyerSmtp(de: { email: string; name: string }, a: string, sujet: string, texte: string, html: string, hote = 'smtp-relay.brevo.com', port = 465) {
  const login = Deno.env.get('BREVO_SMTP_LOGIN'), cle = Deno.env.get('BREVO_SMTP_KEY')
  if (!login || !cle) throw new Error('secrets BREVO_SMTP_LOGIN / BREVO_SMTP_KEY absents')
  const conn = await Deno.connectTls({ hostname: hote, port })
  const enc = new TextEncoder(), dec = new TextDecoder()
  let tampon = ''
  // Lit une réponse complète du serveur (dernière ligne « 250 texte ») et vérifie son code
  const reponse = async (attendu: string) => {
    const buf = new Uint8Array(4096)
    for (;;) {
      const m = tampon.match(/^(?:\d{3}-[^\r\n]*\r\n)*(\d{3})(?: [^\r\n]*)?\r\n/)
      if (m) {
        tampon = tampon.slice(m[0].length)
        if (!m[1].startsWith(attendu)) throw new Error(`SMTP : ${m[0].trim().split('\r\n').pop()}`)
        return
      }
      const n = await conn.read(buf)
      if (n === null) throw new Error('SMTP : connexion fermée par le serveur')
      tampon += dec.decode(buf.subarray(0, n))
    }
  }
  const cmd = async (ligne: string, attendu: string) => { await conn.write(enc.encode(ligne + '\r\n')); await reponse(attendu) }
  try {
    await reponse('2')
    await cmd('EHLO handiplage', '2')
    await cmd('AUTH LOGIN', '3')
    await cmd(btoa(login), '3')
    await cmd(btoa(cle), '2')
    await cmd(`MAIL FROM:<${de.email}>`, '2')
    await cmd(`RCPT TO:<${a}>`, '2')
    await cmd('DATA', '3')
    await cmd(messageMime(de, a, sujet, texte, html) + '\r\n.', '2')
    await cmd('QUIT', '2').catch(() => null)
  } finally { try { conn.close() } catch { /* déjà fermée */ } }
}

// Bilan du mois écoulé (chiffres seulement, aucune donnée personnelle)
// deno-lint-ignore no-explicit-any
export async function bilan(admin: any) {
  const { data: reg } = await admin.from('reglages').select('expediteur_email, expediteur_nom').eq('id', 1).single()
  if (!reg?.expediteur_email) throw new Error('Adresse d’envoi non réglée : Planning › Réglages › E-mails')
  const maintenant = new Date()
  const debut = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - 1, 1))
  const fin = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1))
  const jour = (d: Date) => d.toISOString().slice(0, 10)
  const periode = debut.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  // deno-lint-ignore no-explicit-any
  const compter = async (q: any) => { const { count, error } = await q; return error ? '?' : String(count ?? 0) }
  const tete = (t: string) => admin.from(t).select('*', { count: 'exact', head: true })
  const [inscrAttente, inscrNouvelles, resas, souhaits, dossiers, vivierOui, vivierAttente] = await Promise.all([
    compter(tete('inscriptions').eq('statut', 'en_attente')),
    compter(tete('inscriptions').gte('created_at', debut.toISOString()).lt('created_at', fin.toISOString())),
    compter(tete('reservations').gte('date', jour(debut)).lt('date', jour(fin)).neq('statut', 'annule')),
    compter(tete('planning_souhaits').eq('statut', 'pending')),
    compter(tete('recrues').eq('statut', 'envoye')),
    compter(tete('vivier').eq('relance_statut', 'oui')),
    compter(tete('vivier').eq('relance_statut', 'en_attente')),
  ])
  const { data: sauv } = await admin.from('sauvegardes').select('created_at').order('created_at', { ascending: false }).limit(1)
  const derniere = sauv?.[0]?.created_at ? new Date(sauv[0].created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : 'aucune'

  const lignes = [
    `Réservations (${periode}) : ${resas} réservation(s), ${inscrNouvelles} nouvelle(s) inscription(s).`,
    `Inscriptions en attente de validation : ${inscrAttente}.`,
    `Demandes préalables du planning en attente : ${souhaits}.`,
    `Dossiers de recrutement envoyés, à vérifier : ${dossiers}.`,
    `Vivier des anciens : ${vivierOui} « oui » reçu(s), ${vivierAttente} réponse(s) attendue(s).`,
    `Dernière sauvegarde du planning : ${derniere}.`,
  ]
  const intro = `Voici le bilan automatique du mois de ${periode}.`
  const pied = 'Cet e-mail part le 1er de chaque mois. Il sert aussi à garder actives les clés d’envoi Brevo, désactivées après 90 jours sans utilisation.'

  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const responsables: string[] = (users?.users ?? []).filter((u: { app_metadata?: Record<string, unknown>; email?: string }) => u.app_metadata?.role === 'staff' && u.app_metadata?.responsable && u.email).map((u: { email: string }) => u.email.toLowerCase())
  const expediteur = reg.expediteur_email.toLowerCase()
  const sujet = `Handiplage : bilan de ${periode}`
  const de = { email: reg.expediteur_email, name: reg.expediteur_nom }

  // 1. Par SMTP, à l'adresse d'envoi elle-même (garde la clé SMTP active)
  let smtp = 'ok'
  try { await envoyerSmtp(de, reg.expediteur_email, sujet, [intro, ...lignes, pied].join('\n\n'), gabarit(`Bilan de ${periode}`, [intro, ...lignes, pied])) }
  catch (e) { smtp = (e as Error).message }

  // 2. Par l'API, aux responsables (et à l'adresse d'envoi si le SMTP a échoué, avec une alerte)
  const alerte = smtp === 'ok' ? [] : [`Attention : l’envoi par SMTP a échoué (${smtp}). Les e-mails de connexion du site (invitations, mots de passe) risquent de ne plus partir : vérifiez la clé SMTP dans Brevo et dans Supabase.`]
  const destinataires = [...new Set([...responsables.filter((m) => smtp !== 'ok' || m !== expediteur), ...(smtp === 'ok' ? [] : [expediteur])])]
  // Aucun autre responsable : une copie part quand même par l'API, pour que la clé API serve aussi
  if (!destinataires.length) destinataires.push(expediteur)
  const echecs: string[] = []
  for (const m of destinataires) {
    try { await envoyer(admin, { email: m }, sujet, [intro, ...alerte, ...lignes, pied].join('\n\n'), gabarit(`Bilan de ${periode}`, [intro, ...alerte, ...lignes, pied])) }
    catch (e) { echecs.push(`${m} (${(e as Error).message})`) }
  }
  return { success: true, smtp, envoyes: destinataires.length - echecs.length, echecs }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL') ?? '', service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '')

  // Appel automatique du 1er du mois (pg_cron) : protégé par le secret propre à la base, bilan seulement
  const secret = req.headers.get('x-taches-secret')
  if (secret) {
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: s } = await admin.from('taches_secret').select('secret').eq('id', 1).single()
    if (!s || s.secret !== secret) return json({ error: 'Non autorisé' }, 401)
    try { return json(await bilan(admin)) } catch (e) { return json({ error: (e as Error).message }, 500) }
  }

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

    if (corps.action === 'bilan') return json(await bilan(admin))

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
