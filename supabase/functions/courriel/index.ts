// Fonction serveur : e-mails envoyés à la demande des responsables (via Brevo)
//   action « test »             : e-mail d'essai à l'adresse du responsable connecté
//   action « relancer_anciens » : « Souhaitez-vous revenir ? » aux anciens choisis dans le vivier
//   action « bilan »            : bilan du mois aux responsables (le 1er de chaque mois par pg_cron, ou à la demande).
//                                 Envoyé par l'API Brevo ET, à l'adresse d'envoi, par SMTP : les deux clés Brevo
//                                 servent chaque mois et ne sont jamais désactivées faute d'utilisation.
//   action « renfort » / « renfort_clos » : remplaçants prévenus, puis retenu·e prévenu·e et les autres remerciés
//   Appels automatiques (pg_cron, déclencheur), protégés par le secret des tâches :
//   « changements » (e-mails regroupés des changements de planning), « signalement » (absence imprévue),
//   « absences » (3e absence sans prévenir du mois : réservations à venir annulées, l'usager peut répondre).
//   action « absences_levee » (responsable) : l'usager est prévenu qu'il peut de nouveau réserver.
//   « evenement_place » (automatique) : une place s'est libérée, l'usager en liste d'attente est inscrit.
//   « evenement_piece_refusee » (automatique) : un document déposé pour un événement est refusé, l'usager doit en redéposer un.
//   « planning_evenement » (droit « planning_modifier ») : événement de l'équipe publié, modifié ou annulé, e-mail aux personnes concernées.
//   « trombi_photo_retiree » (automatique) : un responsable a retiré la photo du trombinoscope, la personne peut en déposer une autre.
//   « evenements_pieces_rappels » (tâche de la nuit) : document manquant, rappel dans les 3 jours avant le créneau.
//   Espace groupe : « groupe_demande », « groupe_statut », « groupe_compte_demande », « groupe_compte_refus », « groupe_fiche » (automatiques,
//   appelés par la base) ; « groupe_inviter », « groupe_compte_valider », « groupe_retirer » (droit « groupes ») ;
//   « groupes_rappels » (tâche de la nuit) : rappel de la veille aux groupes, relance des demandes en attente.
//   « usagers_conservation » (tâche de la nuit) : dossier usager inactif depuis 2 saisons, supprimé dans 30 jours sans réservation
//   ni renouvellement (migration-conservation-usagers.sql).
//   Comptes et profils (droit « comptes ») : « comptes_liste », « profil_enregistrer », « profil_supprimer »,
//   « compte_inviter », « compte_profil », « compte_retirer », « compte_reactiver ».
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
    `Anciens handiplagistes : ${vivierOui} « oui » reçu(s), ${vivierAttente} réponse(s) attendue(s).`,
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

/* ───────── Lot 4 : changements, absences imprévues, renforts ───────── */
// Adresse du Planning (à côté du site Réservations, même origine)
// Espace de test : les liens ouvrent le Planning de test, les sujets commencent par « [TEST] »
const lienPlanning = (espace?: string, params = '') => {
  let base = 'https://alexooosss.github.io/handiplage-reservation/planning/'
  try { base = new URL(Deno.env.get('SITE_URL') ?? '').origin + '/handiplage-reservation/planning/' } catch { /* adresse par défaut */ }
  const q = [espace === 'test' ? 'test=1' : '', params].filter(Boolean).join('&')
  return base + (q ? `?${q}` : '')
}
const sujetDe = (espace: string | undefined, s: string) => (espace === 'test' ? `[TEST] ${s}` : s)
const jourFr = (dk: string) => new Date(`${dk}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
const DEMI: Record<string, string> = { M: 'matin (7h20 – 13h10)', AM: 'après-midi (13h10 – 19h00)' }
// deno-lint-ignore no-explicit-any
async function emailsResponsables(admin: any): Promise<string[]> {
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  return (users?.users ?? []).filter((u: { app_metadata?: Record<string, unknown>; email?: string }) => u.app_metadata?.role === 'staff' && u.app_metadata?.responsable && u.email).map((u: { email: string }) => u.email.toLowerCase())
}
// deno-lint-ignore no-explicit-any
async function emailDe(admin: any, uid: string): Promise<string | null> {
  const { data } = await admin.auth.admin.getUserById(uid)
  return data?.user?.email ?? null
}

// Changements de planning : un e-mail par personne, 10 minutes après sa dernière modification
// deno-lint-ignore no-explicit-any
async function envoyerChangements(admin: any) {
  const debut = new Date().toISOString(), limite = new Date(Date.now() - 10 * 60000).toISOString()
  const { data: rows } = await admin.from('planning_notifs').select('*').eq('email', 'a_envoyer').order('dk')
  // deno-lint-ignore no-explicit-any
  const parUid = new Map<string, any[]>()
  for (const r of rows ?? []) { const k = `${r.uid}|${r.espace ?? 'reel'}`; if (!parUid.has(k)) parUid.set(k, []); parUid.get(k)!.push(r) }
  let envoyes = 0
  const echecs: string[] = []
  for (const [cle, liste] of parUid) {
    const uid = cle.split('|')[0], espace = liste[0].espace
    const lien = lienPlanning(espace)
    if (liste.some((r) => r.updated_at > limite)) continue // modification encore en cours : on attend
    const ids = liste.map((r) => r.id)
    const email = await emailDe(admin, uid)
    const prenom = String(liste[0].nom || '').split(' ')[0]
    const lignes = liste.map((r) => `${r.jour} : ${r.avant} → ${r.apres}`)
    try {
      if (!email) throw new Error('compte sans adresse')
      await envoyer(admin, { email, name: liste[0].nom }, sujetDe(espace, 'Handiplage : votre planning a changé'),
        [`Bonjour ${prenom},`, 'Votre planning a été modifié par les responsables :', ...lignes, `Votre planning à jour : ${lien}`].join('\n\n'),
        gabarit('Votre planning a changé', [`Bonjour ${prenom},`, 'Votre planning a été modifié par les responsables :', ...lignes, 'Ouvrez votre espace et appuyez sur « J’ai vu » pour le signaler aux responsables.'], { texte: 'Voir mon planning', url: lien }))
      await admin.from('planning_notifs').update({ email: 'envoye', email_at: new Date().toISOString() }).in('id', ids).lte('updated_at', debut)
      envoyes++
    } catch (e) {
      await admin.from('planning_notifs').update({ email: 'echec' }).in('id', ids).lte('updated_at', debut)
      echecs.push(`${prenom} (${(e as Error).message})`)
    }
  }
  return { success: true, envoyes, echecs }
}

// Absence imprévue signalée par un·e handiplagiste : e-mail immédiat aux responsables
// deno-lint-ignore no-explicit-any
async function prevenirSignalement(admin: any, id: string) {
  const { data: s } = await admin.from('planning_signalements').select('*').eq('id', id).single()
  if (!s) return { error: 'Signalement introuvable' }
  const quoi = s.type === 'MAL' ? 'un arrêt maladie' : 'une absence'
  const periode = s.du === s.au ? `le ${jourFr(s.du)}` : `du ${jourFr(s.du)} au ${jourFr(s.au)}`
  const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  const paragraphes = [`${s.de_nom || 'Un·e handiplagiste'} signale ${quoi} ${periode}${s.du === auj ? ' (aujourd’hui)' : ''}.`,
    ...(s.mot ? [`Son message : « ${s.mot} »`] : []), 'Ouvrez le Planning pour confirmer l’absence ; le site proposera ensuite un appel à renfort si une demi-journée passe sous le minimum.']
  const lien = lienPlanning(s.espace, 'page=renforts')
  let envoyes = 0
  for (const m of await emailsResponsables(admin)) {
    try { await envoyer(admin, { email: m }, sujetDe(s.espace, `Handiplage : ${s.de_nom || 'absence'} ne pourra pas venir`), [...paragraphes, lien].join('\n\n'), gabarit('Absence signalée', paragraphes, { texte: 'Ouvrir le Planning', url: lien })); envoyes++ } catch { /* suivant */ }
  }
  return { success: true, envoyes }
}

// 3e absence sans prévenir du mois : l'usager apprend que ses réservations à venir du mois sont annulées.
// Le message (table « messages ») porte un lien de réponse ; la réponse arrive dans l'onglet Messages.
// deno-lint-ignore no-explicit-any
async function prevenirAbsences(admin: any, id: string, dates: string[]) {
  const { data: m } = await admin.from('messages').select('id, token, inscription_id').eq('id', id).single()
  if (!m) return { error: 'Message introuvable' }
  const { data: u } = await admin.from('inscriptions').select('prenom, nom, mail').eq('id', m.inscription_id).single()
  if (!u?.mail) return { error: 'Usager sans adresse e-mail' }
  const site = (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
  const lien = `${site}/reponse.html?token=${m.token}`
  const jours = [...new Set(dates ?? [])].sort()
  const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  const suivant = new Date(`${auj.slice(0, 7)}-01T12:00:00Z`); suivant.setUTCMonth(suivant.getUTCMonth() + 1)
  const reprise = suivant.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
  const paragraphes = [`Bonjour ${u.prenom || ''},`.replace(' ,', ','),
    'Vous avez été absent·e 3 fois ce mois-ci sans prévenir. Comme le prévoit le règlement de fonctionnement de la Handiplage, vos réservations sont suspendues jusqu’à la fin du mois.',
    jours.length ? `Vos réservations à venir ont donc été annulées, pour libérer les places : ${jours.map(jourFr).join(', ')}.` : 'Vous n’aviez pas d’autre réservation à venir ce mois-ci.',
    `Vous pourrez de nouveau réserver à partir du ${reprise}. Vous pouvez aussi venir sans réservation, selon les places disponibles.`,
    'Si une de ces absences a une raison que vous souhaitez nous expliquer, répondez-nous avec le bouton ci-dessous : l’équipe étudiera votre message et peut lever la suspension.']
  await envoyer(admin, { email: u.mail, name: `${u.prenom || ''} ${u.nom || ''}`.trim() }, 'Handiplage : vos réservations du mois sont suspendues',
    [...paragraphes, lien].join('\n\n'), gabarit('Réservations suspendues', paragraphes, { texte: 'Répondre à l’équipe', url: lien }))
  return { success: true, envoyes: 1 }
}

// Suspension levée par un responsable : l'usager peut de nouveau réserver
// deno-lint-ignore no-explicit-any
async function prevenirLevee(admin: any, inscriptionId: string) {
  const { data: u } = await admin.from('inscriptions').select('prenom, nom, mail').eq('id', inscriptionId).single()
  if (!u?.mail) return { error: 'Usager sans adresse e-mail' }
  const site = (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
  const paragraphes = [`Bonjour ${u.prenom || ''},`.replace(' ,', ','),
    'Bonne nouvelle : l’équipe de la Handiplage a levé la suspension de vos réservations. Vous pouvez de nouveau réserver vos créneaux dès maintenant, selon les places disponibles.',
    'Les réservations annulées ne sont pas rétablies automatiquement : pensez à refaire celles qui vous intéressent.']
  await envoyer(admin, { email: u.mail, name: `${u.prenom || ''} ${u.nom || ''}`.trim() }, 'Handiplage : vous pouvez de nouveau réserver',
    paragraphes.join('\n\n'), gabarit('Réservations rétablies', paragraphes, { texte: 'Réserver', url: `${site}/login.html` }))
  return { success: true, envoyes: 1 }
}

// Événement : la liste d'attente avance, les personnes inscrites à leur tour sont prévenues
// deno-lint-ignore no-explicit-any
async function prevenirPlaceEvenement(admin: any, ids: string[]) {
  const { data: rows } = await admin.from('evenement_inscriptions').select('id, accompagnants, statut, evenement_id, inscription_id, creneau_id').in('id', ids ?? [])
  const site = (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
  let envoyes = 0
  const echecs: string[] = []
  for (const r of rows ?? []) {
    if (r.statut !== 'inscrit') continue
    const [{ data: e }, { data: u }, { data: c }] = await Promise.all([
      admin.from('evenements').select('titre, lieu, debut').eq('id', r.evenement_id).single(),
      admin.from('inscriptions').select('prenom, nom, mail').eq('id', r.inscription_id).single(),
      r.creneau_id ? admin.from('evenement_creneaux').select('debut').eq('id', r.creneau_id).single() : Promise.resolve({ data: null }),
    ])
    if (!e || !u?.mail) continue
    // Heure du créneau concerné (événements à plusieurs créneaux)
    const quand = new Date(c?.debut ?? e.debut).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', 'h')
    const paragraphes = [`Bonjour ${u.prenom || ''},`.replace(' ,', ','),
      `Une place s’est libérée : vous êtes maintenant inscrit·e à « ${e.titre} », le ${quand}${e.lieu ? ` (${e.lieu})` : ''}${r.accompagnants ? `, avec ${r.accompagnants} accompagnant${r.accompagnants > 1 ? 's' : ''}` : ''}.`,
      'Si vous ne pouvez plus venir, désinscrivez-vous depuis votre espace (case « Événements ») : la place ira à la personne suivante.']
    try {
      await envoyer(admin, { email: u.mail, name: `${u.prenom || ''} ${u.nom || ''}`.trim() }, `Handiplage : vous êtes inscrit·e à « ${e.titre} »`,
        paragraphes.join('\n\n'), gabarit('Une place s’est libérée', paragraphes, { texte: 'Mon espace', url: `${site}/login.html` }))
      envoyes++
    } catch (x) { echecs.push(`${u.prenom} (${(x as Error).message})`) }
  }
  return { success: true, envoyes, echecs }
}

// Événement : un document déposé par l'usager a été refusé par un responsable (migration-evenements-documents.sql)
// deno-lint-ignore no-explicit-any
async function prevenirPieceRefusee(admin: any, id: string) {
  const { data: p } = await admin.from('evenement_pieces').select('id, statut, motif_refus, inscription_id, evenement_id, document_id').eq('id', id).single()
  if (!p || p.statut !== 'refuse' || !p.inscription_id) return { success: true, envoyes: 0 }
  const [{ data: e }, { data: d }, { data: u }] = await Promise.all([
    admin.from('evenements').select('titre, debut').eq('id', p.evenement_id).single(),
    admin.from('evenement_documents').select('nom').eq('id', p.document_id).single(),
    admin.from('inscriptions').select('prenom, nom, mail').eq('id', p.inscription_id).single(),
  ])
  if (!e || !d || !u?.mail) return { success: true, envoyes: 0 }
  const site = (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
  const quand = new Date(e.debut).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
  const paragraphes = [`Bonjour ${u.prenom || ''},`.replace(' ,', ','),
    `Le document « ${d.nom} » que vous avez déposé pour « ${e.titre} » (${quand}) n’a pas pu être accepté.`,
    `Motif : ${p.motif_refus || 'non précisé'}.`,
    'Déposez un nouveau document depuis votre espace, case « Événements ». Votre inscription est conservée.']
  await envoyer(admin, { email: u.mail, name: `${u.prenom || ''} ${u.nom || ''}`.trim() }, `Handiplage : document à redéposer pour « ${e.titre} »`,
    paragraphes.join('\n\n'), gabarit('Document à redéposer', paragraphes, { texte: 'Mon espace', url: `${site}/login.html` }))
  return { success: true, envoyes: 1 }
}

// Recrutement : la recrue a choisi sa visite médicale ou sa session PSC1 (migration-recrutement-rdv.sql)
// deno-lint-ignore no-explicit-any
async function recrueRdv(admin: any, id: string, quoi: string) {
  const { data: r } = await admin.from('recrues').select('id, prenom, nom, email, psc1_session_id').eq('id', id).single()
  if (!r?.email) return { success: true, envoyes: 0 }
  const { data: conf } = await admin.from('recrutement_config').select('telephone_service').eq('id', 1).maybeSingle()
  const tel = conf?.telephone_service || '04 92 91 38 39'
  const jour = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const h = (t: string | null) => String(t ?? '').slice(0, 5).replace(/^0/, '').replace(':00', 'h').replace(':', 'h')
  let sujet: string, titre: string, details: string[]
  if (quoi === 'visite') {
    // select('*') : la colonne sur_place n'existe qu'après migration-visites-visio.sql
    const { data: v } = await admin.from('recrutement_visites').select('*').eq('recrue_id', id).maybeSingle()
    if (!v) return { success: true, envoyes: 0 }
    sujet = 'Handiplage : votre visite médicale'
    titre = 'Votre visite médicale est fixée'
    if (!('sur_place' in v) || v.sur_place) {
      details = [`Rendez-vous le ${jour(v.date)} à ${h(v.heure)}${v.lieu ? `, sur place : ${v.lieu}` : ''}.`, 'Présentez-vous quelques minutes en avance, avec une pièce d’identité.']
    } else {
      details = [`Rendez-vous le ${jour(v.date)} à ${h(v.heure)}, en visio.`, 'La médecine du travail vous enverra le lien de connexion. Gardez une pièce d’identité à portée de main.',
        `Vous ne pouvez pas faire la visite en visio ? Appelez le service au ${tel}${v.lieu ? ` : elle aura lieu sur place, ${v.lieu}` : ''}.`]
    }
  } else {
    if (!r.psc1_session_id) return { success: true, envoyes: 0 }
    const { data: s } = await admin.from('recrutement_psc1_sessions').select('*').eq('id', r.psc1_session_id).maybeSingle()
    if (!s) return { success: true, envoyes: 0 }
    const dates = s.date_fin && s.date_fin !== s.date ? `du ${jour(s.date)} au ${jour(s.date_fin)}` : `le ${jour(s.date)}`
    const heures = s.heure_debut ? `, de ${h(s.heure_debut)}${s.heure_fin ? ` à ${h(s.heure_fin)}` : ''}` : ''
    sujet = 'Handiplage : votre formation PSC1'
    titre = s.type === 'recyclage' ? 'Votre recyclage PSC1 est réservé' : 'Votre formation PSC1 est réservée'
    details = [`${s.type === 'recyclage' ? 'Recyclage PSC1' : 'Formation initiale PSC1'} ${dates}${heures}${s.lieu ? `, ${s.lieu}` : ''}.`]
  }
  const site = (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
  const paragraphes = [`Bonjour ${r.prenom || ''},`.replace(' ,', ','), ...details,
    `Ce choix est enregistré dans votre dossier de recrutement. Pour le changer, appelez le service au ${tel}.`]
  await envoyer(admin, { email: r.email, name: `${r.prenom || ''} ${r.nom || ''}`.trim() }, sujet,
    paragraphes.join('\n\n') + `\n\nMon dossier : ${site}/recrutement.html`, gabarit(titre, paragraphes, { texte: 'Mon dossier', url: `${site}/recrutement.html` }))
  return { success: true, envoyes: 1 }
}

// Trombinoscope : un responsable a retiré la photo d'une personne (migration-trombinoscope.sql)
// deno-lint-ignore no-explicit-any
async function prevenirPhotoRetiree(admin: any, id: string) {
  const { data: r } = await admin.from('trombi_retraits').select('user_id, motif').eq('id', id).single()
  if (!r) return { success: true, envoyes: 0 }
  const { data: u } = await admin.auth.admin.getUserById(r.user_id)
  const email = u?.user?.email
  if (!email) return { success: true, envoyes: 0 }
  const prenom = String(u.user.user_metadata?.prenom ?? '').trim()
  const paragraphes = [prenom ? `Bonjour ${prenom},` : 'Bonjour,',
    'Votre photo du trombinoscope a été retirée par un responsable.',
    `Motif : ${r.motif || 'non précisé'}.`,
    'Vous pouvez en déposer une autre depuis votre espace Planning, onglet « Équipe ». La photo reste facultative.']
  await envoyer(admin, { email, name: prenom || email }, 'Handiplage : votre photo du trombinoscope',
    paragraphes.join('\n\n'), gabarit('Photo du trombinoscope', paragraphes, { texte: 'Mon espace', url: lienPlanning() }))
  return { success: true, envoyes: 1 }
}

// Événements : rappel aux inscrits à qui il manque un document, dans les 3 jours avant leur créneau (tâche de la nuit).
// Un seul rappel par inscription (colonne rappel_pieces_at). Un document refusé compte comme manquant.
// deno-lint-ignore no-explicit-any
async function rappelsPiecesEvenements(admin: any) {
  const maintenant = new Date(), dans3j = new Date(maintenant.getTime() + 3 * 864e5)
  const { data: crs } = await admin.from('evenement_creneaux').select('id, debut, evenement_id')
    .gt('debut', maintenant.toISOString()).lte('debut', dans3j.toISOString())
  if (!crs?.length) return { rappels: 0 }
  const evtIds = [...new Set(crs.map((c: { evenement_id: string }) => c.evenement_id))]
  const [{ data: evts }, { data: docs }, { data: ins }, { data: pieces }] = await Promise.all([
    admin.from('evenements').select('id, titre, publie, annule').in('id', evtIds),
    admin.from('evenement_documents').select('id, evenement_id, nom').in('evenement_id', evtIds).order('ordre'),
    admin.from('evenement_inscriptions').select('id, creneau_id, evenement_id, inscription_id, rappel_pieces_at')
      .in('creneau_id', crs.map((c: { id: string }) => c.id)).eq('statut', 'inscrit').not('inscription_id', 'is', null).is('rappel_pieces_at', null),
    admin.from('evenement_pieces').select('document_id, inscription_id, statut').in('evenement_id', evtIds).not('inscription_id', 'is', null),
  ])
  const site = (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
  let envoyes = 0
  const echecs: string[] = []
  for (const r of ins ?? []) {
    const e = (evts ?? []).find((x: { id: string }) => x.id === r.evenement_id)
    if (!e || !e.publie || e.annule) continue
    const manquants = (docs ?? []).filter((d: { id: string; evenement_id: string }) => d.evenement_id === r.evenement_id
      && !(pieces ?? []).some((p: { document_id: string; inscription_id: string; statut: string }) => p.document_id === d.id && p.inscription_id === r.inscription_id && p.statut !== 'refuse'))
    if (!manquants.length) continue
    const { data: u } = await admin.from('inscriptions').select('prenom, nom, mail').eq('id', r.inscription_id).single()
    if (!u?.mail) continue
    const c = crs.find((x: { id: string }) => x.id === r.creneau_id)
    const quand = new Date(c.debut).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', 'h')
    const paragraphes = [`Bonjour ${u.prenom || ''},`.replace(' ,', ','),
      `Vous êtes inscrit·e à « ${e.titre} », le ${quand}. Il manque encore ${manquants.length > 1 ? 'ces documents' : 'ce document'} :`,
      ...manquants.map((d: { nom: string }) => `• ${d.nom}`),
      'Déposez-le depuis votre espace, case « Événements » (photo ou PDF). Sans ce document, votre participation pourrait ne pas être possible.']
    try {
      await envoyer(admin, { email: u.mail, name: `${u.prenom || ''} ${u.nom || ''}`.trim() }, `Handiplage : document à fournir pour « ${e.titre} »`,
        paragraphes.join('\n\n'), gabarit('Document à fournir', paragraphes, { texte: 'Mon espace', url: `${site}/login.html` }))
      await admin.from('evenement_inscriptions').update({ rappel_pieces_at: new Date().toISOString() }).eq('id', r.id)
      envoyes++
    } catch (x) { echecs.push(`${u.prenom} (${(x as Error).message})`) }
  }
  return { rappels: envoyes, echecs }
}

// Appel à renfort : prévient les remplaçants qui ne l'ont pas encore été
// deno-lint-ignore no-explicit-any
async function prevenirRenfort(admin: any, id: string) {
  const { data: r } = await admin.from('planning_renforts').select('*').eq('id', id).single()
  if (!r || r.statut !== 'ouvert') return { error: 'Appel à renfort introuvable ou clos' }
  const { data: reps } = await admin.from('planning_renfort_reponses').select('*').eq('renfort_id', id).eq('statut', 'prevenu').is('email_at', null)
  const lien = lienPlanning(r.espace, `renfort=${id}`)
  let envoyes = 0
  const echecs: string[] = []
  for (const p of reps ?? []) {
    const prenom = String(p.nom || '').split(' ')[0]
    const email = await emailDe(admin, p.uid)
    const paragraphes = [`Bonjour ${prenom},`, `Il manque une personne le ${jourFr(r.dk)}, ${DEMI[r.demi] ?? r.demi}.`, 'Êtes-vous disponible pour venir en renfort ? Répondez depuis votre espace : « Disponible » ou « Pas disponible ». Un responsable choisira parmi les personnes disponibles.']
    try {
      if (!email) throw new Error('compte sans adresse')
      await envoyer(admin, { email, name: p.nom }, sujetDe(r.espace, `Handiplage : renfort demandé le ${jourFr(r.dk)}`), [...paragraphes, lien].join('\n\n'), gabarit('Renfort demandé', paragraphes, { texte: 'Répondre', url: lien }))
      await admin.from('planning_renfort_reponses').update({ email_at: new Date().toISOString() }).eq('id', p.id)
      envoyes++
    } catch (e) { echecs.push(`${prenom} (${(e as Error).message})`) }
  }
  return { success: true, envoyes, echecs }
}

// Événement de l'équipe (migration-planning-evenements.sql) : publié, modifié ou annulé.
// Les destinataires (comptes des personnes concernées) sont calculés par le Planning, qui connaît l'équipe et le planning du jour.
// deno-lint-ignore no-explicit-any
async function prevenirEvenementPlanning(admin: any, id: string, uids: string[], quoi: string) {
  const { data: e } = await admin.from('planning_evenements').select('*').eq('id', id).single()
  if (!e || e.statut === 'brouillon') return { error: 'Événement introuvable ou non publié' }
  if (quoi === 'annule' && e.statut !== 'annule') return { error: 'Événement non annulé' }
  const lien = lienPlanning(e.espace)
  const heure = (h: string) => h.replace(':', 'h')
  const quand = `${jourFr(e.dk)}, ${e.fin ? `de ${heure(e.debut)} à ${heure(e.fin)}` : `à ${heure(e.debut)}`}`
  const titre = quoi === 'annule' ? 'Événement annulé' : quoi === 'modifie' ? 'Événement modifié' : 'Nouvel événement'
  const sujet = quoi === 'annule' ? `Handiplage : « ${e.titre} » est annulé` : quoi === 'modifie' ? `Handiplage : « ${e.titre} » a changé` : `Handiplage : ${e.titre} le ${jourFr(e.dk)}`
  let envoyes = 0
  const echecs: string[] = []
  for (const uid of [...new Set(uids)].slice(0, 200)) {
    const { data: u } = await admin.auth.admin.getUserById(uid)
    const email = u?.user?.email, role = u?.user?.app_metadata?.role
    if (!email || (role !== 'agent' && role !== 'staff')) continue
    const prenom = String(u.user.user_metadata?.prenom ?? '').trim()
    const paragraphes = [prenom ? `Bonjour ${prenom},` : 'Bonjour,',
      quoi === 'annule' ? `L’événement « ${e.titre} » prévu le ${quand} est annulé.`
        : quoi === 'modifie' ? `L’événement « ${e.titre} » a été modifié. Voici les informations à jour :` : `Un événement vous concerne : « ${e.titre} ».`,
      ...(quoi === 'annule' ? [] : [`Quand : ${quand}`, ...(e.lieu ? [`Où : ${e.lieu}`] : []), ...(e.consignes ? [e.consignes] : [])])]
    try {
      await envoyer(admin, { email, name: prenom || email }, sujetDe(e.espace, sujet), [...paragraphes, lien].join('\n\n'), gabarit(titre, paragraphes, { texte: 'Mon espace', url: lien }))
      envoyes++
    } catch (x) { echecs.push(`${prenom || email} (${(x as Error).message})`) }
  }
  return { success: true, envoyes, echecs }
}

// Appel à renfort pourvu : la personne retenue est prévenue, les autres sont remerciées
// deno-lint-ignore no-explicit-any
async function cloreRenfort(admin: any, id: string) {
  const { data: r } = await admin.from('planning_renforts').select('*').eq('id', id).single()
  if (!r) return { error: 'Appel à renfort introuvable' }
  const { data: reps } = await admin.from('planning_renfort_reponses').select('*').eq('renfort_id', id).not('email_at', 'is', null)
  const quand = `le ${jourFr(r.dk)}, ${DEMI[r.demi] ?? r.demi}`
  let envoyes = 0
  for (const p of reps ?? []) {
    const prenom = String(p.nom || '').split(' ')[0]
    const email = await emailDe(admin, p.uid)
    if (!email) continue
    const retenu = p.statut === 'retenu'
    const paragraphes = retenu
      ? [`Bonjour ${prenom},`, `Vous êtes retenu·e pour le renfort ${quand}. Votre planning est mis à jour. Merci !`]
      : r.statut === 'annule'
        ? [`Bonjour ${prenom},`, `Le renfort ${quand} n’est finalement plus nécessaire. Merci pour votre réponse.`]
        : [`Bonjour ${prenom},`, `Le renfort ${quand} est pourvu. Merci pour votre réponse.`]
    try { await envoyer(admin, { email, name: p.nom }, sujetDe(r.espace, `Handiplage : renfort du ${jourFr(r.dk)}`), paragraphes.join('\n\n'), gabarit(retenu ? 'Vous êtes retenu·e' : 'Renfort pourvu', paragraphes, retenu ? { texte: 'Voir mon planning', url: lienPlanning(r.espace) } : undefined)); envoyes++ } catch { /* suivant */ }
  }
  return { success: true, envoyes }
}

/* ───────── Comptes et profils de l'équipe administrative ───────── */
// Un profil = un nom et une liste de droits. Chaque compte de l'équipe a un profil ; ses droits sont recopiés
// dans son compte (app_metadata.droits, lus par la base avec auth_droit). Un compte retiré est bloqué à la connexion.
export const DROITS = ['reservations', 'messages', 'groupes', 'plans', 'levee_suspension', 'evenements', 'reglement_liens', 'export_adresses',
  'planning_voir', 'planning_modifier', 'recrutement', 'reglages', 'mailing', 'comptes']
// deno-lint-ignore no-explicit-any
export function droitsDe(u: any): string[] {
  const m = u?.app_metadata ?? {}
  if (m.role !== 'staff') return []
  if (Array.isArray(m.droits)) return m.droits
  return m.responsable ? DROITS : ['reservations']   // anciens comptes sans profil
}
// deno-lint-ignore no-explicit-any
const aDroit = (u: any, d: string) => droitsDe(u).includes(d)
// deno-lint-ignore no-explicit-any
async function tousLesComptes(admin: any) {
  // deno-lint-ignore no-explicit-any
  const tous: any[] = []
  for (let page = 1; page < 20; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    const lot = data?.users ?? []
    tous.push(...lot)
    if (lot.length < 1000) break
  }
  return tous
}
// Métadonnées d'un compte pour un profil (responsable = droit de modifier le Planning, pour les anciens écrans)
// deno-lint-ignore no-explicit-any
const metaProfil = (p: any) => ({ role: 'staff', profil: p.id, droits: p.droits, responsable: p.droits.includes('planning_modifier') })
// Garde-fou : il reste toujours au moins un compte actif qui peut gérer les comptes
// deno-lint-ignore no-explicit-any
async function gestionnairesRestants(admin: any, sauf: string | null, profilsSansComptes: string[] = []) {
  return (await tousLesComptes(admin)).filter((u) => u.id !== sauf && aDroit(u, 'comptes') && !profilsSansComptes.includes(u.app_metadata?.profil)).length
}

// deno-lint-ignore no-explicit-any
async function comptesListe(admin: any) {
  const { data: profils } = await admin.from('profils').select('*').order('systeme', { nullsFirst: false }).order('nom')
  const comptes = (await tousLesComptes(admin)).filter((u) => ['staff', 'retire'].includes(u.app_metadata?.role))
    .map((u) => ({ id: u.id, email: u.email, prenom: u.user_metadata?.prenom ?? '', nom: u.user_metadata?.nom ?? '',
      retire: u.app_metadata?.role === 'retire', profil: u.app_metadata?.profil ?? null, ancien_profil: u.app_metadata?.ancien_profil ?? null,
      derniere_connexion: u.last_sign_in_at ?? null, invitation_acceptee: !!u.email_confirmed_at || !!u.last_sign_in_at }))
  comptes.sort((a, b) => Number(a.retire) - Number(b.retire) || String(a.email).localeCompare(String(b.email)))
  return { success: true, comptes, profils: profils ?? [], droits: DROITS }
}
// deno-lint-ignore no-explicit-any
async function profilEnregistrer(admin: any, id: string | undefined, nom: string, droits: string[]) {
  const n = String(nom || '').trim()
  if (!n || n.length > 60) return { error: 'Donnez un nom au profil (60 caractères au plus)' }
  const ds = [...new Set((droits ?? []).filter((d) => DROITS.includes(d)))]
  if (!ds.length) return { error: 'Cochez au moins un droit' }
  if (id) {
    const { data: p } = await admin.from('profils').select('*').eq('id', id).single()
    if (!p) return { error: 'Profil introuvable' }
    if (p.systeme === 'responsable' && !ds.includes('comptes')) return { error: 'Le profil Responsable garde toujours la gestion des comptes' }
    if (!ds.includes('comptes') && p.droits.includes('comptes') && !(await gestionnairesRestants(admin, null, [id]))) return { error: 'Il doit rester au moins un compte qui gère les comptes' }
    const { error } = await admin.from('profils').update({ nom: n, droits: ds, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) return { error: error.message.includes('duplicate') ? 'Un profil porte déjà ce nom' : error.message }
    // Les comptes de ce profil reçoivent leurs nouveaux droits (pris en compte à leur prochaine connexion, au plus tard dans l'heure)
    let maj = 0
    for (const u of (await tousLesComptes(admin)).filter((x) => x.app_metadata?.role === 'staff' && x.app_metadata?.profil === id)) {
      await admin.auth.admin.updateUserById(u.id, { app_metadata: metaProfil({ id, droits: ds }) }); maj++
    }
    return { success: true, comptes_mis_a_jour: maj }
  }
  const { data, error } = await admin.from('profils').insert({ nom: n, droits: ds }).select('id').single()
  if (error) return { error: error.message.includes('duplicate') ? 'Un profil porte déjà ce nom' : error.message }
  return { success: true, id: data.id }
}
// deno-lint-ignore no-explicit-any
async function profilSupprimer(admin: any, id: string) {
  const { data: p } = await admin.from('profils').select('*').eq('id', id).single()
  if (!p) return { error: 'Profil introuvable' }
  if (p.systeme) return { error: 'Les profils Responsable et Compte commun ne se suppriment pas' }
  const n = (await tousLesComptes(admin)).filter((u) => u.app_metadata?.profil === id || u.app_metadata?.ancien_profil === id).length
  if (n) return { error: `Ce profil est utilisé par ${n} compte(s) : donnez-leur d'abord un autre profil` }
  await admin.from('profils').delete().eq('id', id)
  return { success: true }
}
// deno-lint-ignore no-explicit-any
async function compteInviter(admin: any, site: string, email: string, prenom: string, nom: string, profil: string) {
  const mail = String(email || '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return { error: 'Adresse e-mail invalide' }
  const { data: p } = await admin.from('profils').select('*').eq('id', profil).single()
  if (!p) return { error: 'Choisissez un profil' }
  const existant = (await tousLesComptes(admin)).find((u) => (u.email || '').toLowerCase() === mail)
  if (existant) {
    const role = existant.app_metadata?.role
    if (role && !['staff', 'retire'].includes(role)) return { error: 'Cette adresse est déjà celle d’un compte usager, handiplagiste ou recrue : utilisez une autre adresse' }
    await admin.auth.admin.updateUserById(existant.id, { app_metadata: metaProfil(p), ban_duration: 'none' })
    return { success: true, etat: 'compte existant : accès mis à jour' }
  }
  const { data, error } = await admin.auth.admin.inviteUserByEmail(mail, { data: { prenom: String(prenom || '').trim(), nom: String(nom || '').trim() }, redirectTo: site + '/login.html' })
  if (error || !data?.user) return { error: 'Invitation impossible : ' + (error?.message ?? 'erreur inconnue') }
  await admin.auth.admin.updateUserById(data.user.id, { app_metadata: metaProfil(p) })
  return { success: true, etat: 'invitation envoyée' }
}
// deno-lint-ignore no-explicit-any
async function compteProfil(admin: any, moi: string, id: string, profil: string) {
  const { data: p } = await admin.from('profils').select('*').eq('id', profil).single()
  if (!p) return { error: 'Profil introuvable' }
  const { data } = await admin.auth.admin.getUserById(id)
  if (!data?.user || data.user.app_metadata?.role !== 'staff') return { error: 'Compte introuvable' }
  if (!p.droits.includes('comptes') && aDroit(data.user, 'comptes')) {
    if (id === moi) return { error: 'Vous ne pouvez pas retirer votre propre gestion des comptes : demandez-le à un autre responsable' }
    if (!(await gestionnairesRestants(admin, id))) return { error: 'Il doit rester au moins un compte qui gère les comptes' }
  }
  await admin.auth.admin.updateUserById(id, { app_metadata: metaProfil(p) })
  return { success: true }
}
// deno-lint-ignore no-explicit-any
async function compteRetirer(admin: any, moi: string, id: string) {
  if (id === moi) return { error: 'Vous ne pouvez pas retirer votre propre accès' }
  const { data } = await admin.auth.admin.getUserById(id)
  if (!data?.user || data.user.app_metadata?.role !== 'staff') return { error: 'Compte introuvable' }
  if (aDroit(data.user, 'comptes') && !(await gestionnairesRestants(admin, id))) return { error: 'Il doit rester au moins un compte qui gère les comptes' }
  // Bloqué à la connexion (environ 100 ans), sans droits ; ses sessions en cours expirent sous une heure
  await admin.auth.admin.updateUserById(id, { app_metadata: { role: 'retire', responsable: false, droits: [], profil: null, ancien_profil: data.user.app_metadata?.profil ?? null }, ban_duration: '876000h' })
  return { success: true }
}
// deno-lint-ignore no-explicit-any
async function compteReactiver(admin: any, id: string) {
  const { data } = await admin.auth.admin.getUserById(id)
  if (!data?.user || data.user.app_metadata?.role !== 'retire') return { error: 'Compte introuvable' }
  const { data: profils } = await admin.from('profils').select('*')
  // deno-lint-ignore no-explicit-any
  const p = (profils ?? []).find((x: any) => x.id === data.user.app_metadata?.ancien_profil) ?? (profils ?? []).find((x: any) => x.systeme === 'commun')
  if (!p) return { error: 'Profil introuvable' }
  await admin.auth.admin.updateUserById(id, { app_metadata: { ...metaProfil(p), ancien_profil: null }, ban_duration: 'none' })
  return { success: true }
}

/* ───────── Espace de test ───────── */
// Comptes handiplagistes de test : adresse de base + « +test1 », « +test2 »… (tout arrive dans la même boîte).
// Marqués « test » : ils n'ouvrent que le Planning de test.
// deno-lint-ignore no-explicit-any
async function creerComptesTest(admin: any, base: string, personnes: { prenom: string; nom: string; pkey: string }[]) {
  const m = base.trim().toLowerCase().match(/^([^@+\s]+)@([^@\s]+\.[^@\s]+)$/)
  if (!m) return { error: 'Adresse de base invalide (ex. prenom.nom@gmail.com, sans « + »)' }
  if (!personnes.length || personnes.length > 5) return { error: 'Entre 1 et 5 comptes de test' }
  const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '')
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const comptes: { email: string; uid: string | null; pkey: string; etat: string }[] = []
  for (let i = 0; i < personnes.length; i++) {
    const p = personnes[i], email = `${m[1]}+test${i + 1}@${m[2]}`
    const meta = { role: 'agent', test: true, responsable: false, pkey: p.pkey }
    // deno-lint-ignore no-explicit-any
    const existant = (users?.users ?? []).find((u: any) => (u.email || '').toLowerCase() === email)
    if (existant) {
      if (existant.app_metadata?.role !== 'agent' || !existant.app_metadata?.test) { comptes.push({ email, uid: null, pkey: p.pkey, etat: 'adresse déjà utilisée par un vrai compte : ignorée' }); continue }
      await admin.auth.admin.updateUserById(existant.id, { app_metadata: meta })
      comptes.push({ email, uid: existant.id, pkey: p.pkey, etat: 'déjà créé' })
      continue
    }
    const { data: inv, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { prenom: p.prenom, nom: p.nom }, redirectTo: site + '/login.html' })
    if (error || !inv?.user) { comptes.push({ email, uid: null, pkey: p.pkey, etat: `échec : ${error?.message ?? 'inconnu'}` }); continue }
    await admin.auth.admin.updateUserById(inv.user.id, { app_metadata: meta })
    comptes.push({ email, uid: inv.user.id, pkey: p.pkey, etat: 'invitation envoyée' })
  }
  return { success: true, comptes }
}
// Efface les échanges de test (et, si demandé, les comptes de test)
// deno-lint-ignore no-explicit-any
async function nettoyerTest(admin: any, comptes: boolean) {
  for (const t of ['planning_notifs', 'planning_signalements', 'planning_renforts', 'planning_demandes']) await admin.from(t).delete().eq('espace', 'test')
  let supprimes = 0
  if (comptes) {
    const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
    // deno-lint-ignore no-explicit-any
    for (const u of (users?.users ?? []).filter((x: any) => x.app_metadata?.test === true && x.app_metadata?.role === 'agent')) {
      const { error } = await admin.auth.admin.deleteUser(u.id)
      if (!error) supprimes++
    }
  }
  return { success: true, comptes_supprimes: supprimes }
}

/* ───────── Espace groupe (migration-espace-groupe.sql) ───────── */
// Demandes de créneaux des groupes et comptes des structures. Les appels automatiques (demande reçue, statut,
// demande de compte) viennent de la base, protégés par le secret des tâches ; les autres de l'équipe (droit « groupes »).
const siteGroupes = () => (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
const frJour = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const hFr = (t: string) => String(t ?? '').slice(0, 5).replace(/^0/, '').replace(':00', 'h').replace(':', 'h')
const BESOINS_G: Record<string, string> = { tiralo: 'Tiralo', hippocampe: 'Hippocampe', audioplage: 'Audioplage', baignade: 'accompagnement à la baignade (30 min max.)' }
const plur = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

// deno-lint-ignore no-explicit-any
async function emailsDroitGroupes(admin: any): Promise<string[]> {
  return (await tousLesComptes(admin)).filter((u) => u.email && aDroit(u, 'groupes')).map((u) => String(u.email).toLowerCase())
}
// deno-lint-ignore no-explicit-any
async function demandeGroupe(admin: any, id: string) {
  const { data: d } = await admin.from('demandes_groupe').select('*').eq('id', id).single()
  if (!d) throw new Error('Demande introuvable')
  const [{ data: g }, { data: c }, { data: reg }] = await Promise.all([
    admin.from('groupes').select('*').eq('id', d.groupe_id).single(),
    admin.from('creneaux').select('heure_debut, heure_fin').eq('id', d.creneau_id).single(),
    admin.from('reglages_groupes').select('*').eq('id', 1).maybeSingle(),
  ])
  let email = g?.referent_email as string | null
  if (!email && g?.user_id) email = await emailDe(admin, g.user_id)
  const quand = `${frJour(d.date)}, ${c ? hFr(c.heure_debut) + ' – ' + hFr(c.heure_fin) : ''}`
  const qui = `${plur(d.nb_personnes, 'personne')} accompagnée${d.nb_personnes > 1 ? 's' : ''} et ${plur(d.nb_accompagnants, 'accompagnant')} : ${plur(d.emplacements, 'emplacement')}`
  return { d, g, email, quand, qui, reg: reg ?? {} }
}
// deno-lint-ignore no-explicit-any
async function versGroupe(admin: any, email: string | null, nom: string, sujet: string, titre: string, paragraphes: string[]) {
  if (!email) return { success: true, envoyes: 0, note: 'groupe sans e-mail' }
  await envoyer(admin, { email, name: nom }, sujet, paragraphes.join('\n\n') + `\n\nVotre espace : ${siteGroupes()}/login.html`,
    gabarit(titre, paragraphes, { texte: 'Mon espace groupe', url: `${siteGroupes()}/login.html` }))
  return { success: true, envoyes: 1 }
}
// deno-lint-ignore no-explicit-any
async function versResponsablesGroupes(admin: any, sujet: string, titre: string, paragraphes: string[]) {
  const lien = `${siteGroupes()}/index.html#groupes`
  let envoyes = 0
  for (const email of await emailsDroitGroupes(admin)) {
    try { await envoyer(admin, { email }, sujet, paragraphes.join('\n\n') + `\n\n${lien}`, gabarit(titre, paragraphes, { texte: 'Voir les demandes', url: lien })); envoyes++ } catch { /* suivant */ }
  }
  return envoyes
}
// Fiche de la structure modifiée par le ou la référent·e (espace groupe) : les responsables sont prévenus
// deno-lint-ignore no-explicit-any
async function groupeFicheModifiee(admin: any, id: string, changements: { champ: string; avant: string; apres: string }[]) {
  if (!changements.length) return { success: true, responsables: 0 }
  const { data: g } = await admin.from('groupes').select('nom').eq('id', id).maybeSingle()
  const nom = g?.nom ?? 'Une structure'
  const lignes = changements.slice(0, 20).map((x) => `${String(x.champ)} : ${String(x.avant || '(vide)')} → ${String(x.apres || '(vide)')}`)
  const n = await versResponsablesGroupes(admin, `Handiplage : fiche modifiée (${nom})`, 'Fiche de structure modifiée',
    [`${nom} a mis à jour sa fiche depuis l’espace groupe :`, ...lignes, 'La fiche est déjà à jour dans le Planning (onglet Groupes).'])
  return { success: true, responsables: n }
}
const telGroupes = (reg: { telephone?: string }) => reg.telephone ? ` Pour toute question : ${reg.telephone}.` : ''

// Nouvelle demande : accusé de réception au groupe, et e-mail aux responsables (droit « groupes »)
// deno-lint-ignore no-explicit-any
async function groupeDemandeRecue(admin: any, id: string) {
  const x = await demandeGroupe(admin, id)
  const besoins = (x.d.besoins ?? []).map((b: string) => BESOINS_G[b] ?? b)
  await versGroupe(admin, x.email, x.g?.nom ?? '', 'Handiplage : demande de créneau reçue', 'Demande reçue', [
    'Bonjour,', `Votre demande pour le ${x.quand} (${x.qui}) est bien enregistrée.`,
    'Les emplacements vous sont réservés en attendant la validation de l’équipe. Vous recevrez un e-mail dès qu’elle sera traitée.' + telGroupes(x.reg)])
  const resp = await versResponsablesGroupes(admin, `Handiplage : demande de groupe (${x.g?.nom ?? ''})`, 'Nouvelle demande de groupe', [
    `${x.g?.nom ?? 'Un groupe'} demande le ${x.quand}.`, `${x.qui}.` + (besoins.length ? ` Besoins : ${besoins.join(', ')}.` : ''),
    ...(x.d.commentaire ? [`Commentaire : « ${x.d.commentaire} »`] : []),
    'Les emplacements sont bloqués jusqu’à votre réponse (onglet Groupes › Demandes à valider).'])
  return { success: true, responsables: resp }
}

// Demande validée, refusée, annulée (par l'équipe : le groupe est prévenu ; par le groupe : les responsables)
// deno-lint-ignore no-explicit-any
async function groupeStatut(admin: any, id: string) {
  const x = await demandeGroupe(admin, id)
  const nom = x.g?.nom ?? ''
  const motif = x.d.motif ? `Motif : ${x.d.motif}` : ''
  if (x.d.statut === 'validee') {
    return versGroupe(admin, x.email, nom, 'Handiplage : créneau validé', 'Votre créneau est validé', [
      'Bonjour,', `Votre venue du ${x.quand} est confirmée (${x.qui}).`,
      `Adresse : ${x.reg.adresse || 'Boulevard James Wyllie, Antibes'}. Merci d’arriver au début du créneau : passé 30 minutes, les emplacements peuvent être donnés à d’autres personnes.`,
      'Un empêchement ? Annulez depuis votre espace groupe, jusqu’au début du créneau.' + telGroupes(x.reg)])
  }
  if (x.d.statut === 'refusee') {
    return versGroupe(admin, x.email, nom, 'Handiplage : demande de créneau refusée', 'Demande refusée', [
      'Bonjour,', `Nous ne pouvons pas accueillir votre groupe le ${x.quand}.`, ...(motif ? [motif] : []),
      'Vous pouvez demander un autre créneau depuis votre espace groupe.' + telGroupes(x.reg)])
  }
  if (x.d.statut === 'annulee_equipe') {
    return versGroupe(admin, x.email, nom, 'Handiplage : créneau annulé', 'Créneau annulé par l’équipe', [
      'Bonjour,', `L’équipe de la Handiplage a dû annuler votre venue du ${x.quand}.`, ...(motif ? [motif] : []),
      'Vous pouvez demander un autre créneau depuis votre espace groupe.' + telGroupes(x.reg)])
  }
  if (x.d.statut === 'annulee_groupe') {
    const n = await versResponsablesGroupes(admin, `Handiplage : ${nom} annule sa venue`, 'Venue de groupe annulée', [
      `${nom} a annulé sa venue du ${x.quand} (${x.qui}).`, 'Les emplacements sont de nouveau libres.'])
    return { success: true, responsables: n }
  }
  return { success: true, envoyes: 0 }
}

// Demande de compte en ligne : responsables prévenus ; refus : le demandeur est prévenu
// deno-lint-ignore no-explicit-any
async function groupeCompteDemande(admin: any, id: string) {
  const { data: c } = await admin.from('demandes_compte_groupe').select('*').eq('id', id).single()
  if (!c) throw new Error('Demande introuvable')
  const n = await versResponsablesGroupes(admin, `Handiplage : demande de compte groupe (${c.structure})`, 'Demande de compte groupe', [
    `${c.structure} (${c.type_structure}${c.commune ? ', ' + c.commune : ''}) demande un compte pour l’espace groupe.`,
    `Référent·e : ${c.referent_nom}${c.referent_fonction ? ', ' + c.referent_fonction : ''} · ${c.referent_email}${c.referent_tel ? ' · ' + c.referent_tel : ''}`,
    ...(c.message ? [`Message : « ${c.message} »`] : []), 'À valider dans l’onglet Groupes › Demandes à valider.'])
  return { success: true, responsables: n }
}
// deno-lint-ignore no-explicit-any
async function groupeCompteRefus(admin: any, id: string) {
  const { data: c } = await admin.from('demandes_compte_groupe').select('*').eq('id', id).single()
  if (!c) throw new Error('Demande introuvable')
  const { data: reg } = await admin.from('reglages_groupes').select('telephone').eq('id', 1).maybeSingle()
  const p = ['Bonjour,', `Nous ne pouvons pas ouvrir de compte groupe pour ${c.structure}.`, ...(c.motif ? [`Motif : ${c.motif}`] : []),
    'Pour en parler, contactez l’équipe de la Handiplage.' + telGroupes(reg ?? {})]
  await envoyer(admin, { email: c.referent_email, name: c.referent_nom }, 'Handiplage : demande de compte groupe', p.join('\n\n'), gabarit('Demande de compte groupe', p))
  return { success: true, envoyes: 1 }
}

// Invitation du ou de la référent·e (un seul compte par structure)
// deno-lint-ignore no-explicit-any
async function groupeInviter(admin: any, site: string, groupeId: string) {
  const { data: g } = await admin.from('groupes').select('*').eq('id', groupeId).single()
  if (!g) return { error: 'Groupe introuvable' }
  const mail = String(g.referent_email ?? '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return { error: 'Renseignez d’abord un e-mail valide pour le ou la référent·e' }
  const meta = { role: 'groupe', groupe_id: g.id, responsable: false }
  const existant = (await tousLesComptes(admin)).find((u) => (u.email || '').toLowerCase() === mail)
  const maintenant = new Date().toISOString()
  if (existant) {
    const role = existant.app_metadata?.role
    if (role !== 'groupe') return { error: 'Cette adresse est déjà celle d’un autre compte (usager, équipe…) : utilisez une autre adresse pour l’espace groupe' }
    if (existant.app_metadata?.groupe_id && existant.app_metadata.groupe_id !== g.id) return { error: 'Cette adresse est déjà le compte d’une autre structure' }
    // Un autre compte était rattaché à ce groupe (changement de référent·e) : il est supprimé
    if (g.user_id && g.user_id !== existant.id) await admin.auth.admin.deleteUser(g.user_id).catch(() => null)
    await admin.auth.admin.updateUserById(existant.id, { app_metadata: meta })
    await admin.from('groupes').update({ user_id: existant.id, compte_invite_at: maintenant }).eq('id', g.id)
    const confirme = !!(existant.email_confirmed_at || existant.last_sign_in_at)
    if (!confirme) {
      const { error } = await admin.auth.admin.inviteUserByEmail(mail, { redirectTo: site + '/login.html' })
      if (!error) return { success: true, envoi: 'invitation' }
    }
    const { error } = await createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '').auth.resetPasswordForEmail(mail, { redirectTo: site + '/login.html' })
    if (error) return { error: error.message }
    return { success: true, envoi: 'mot_de_passe' }
  }
  if (g.user_id) await admin.auth.admin.deleteUser(g.user_id).catch(() => null)   // ancien·ne référent·e
  const { data, error } = await admin.auth.admin.inviteUserByEmail(mail, { data: { nom: g.referent_nom ?? '', structure: g.nom }, redirectTo: site + '/login.html' })
  if (error || !data?.user) return { error: 'Invitation impossible : ' + (error?.message ?? 'erreur inconnue') }
  await admin.auth.admin.updateUserById(data.user.id, { app_metadata: meta })
  await admin.from('groupes').update({ user_id: data.user.id, compte_invite_at: maintenant }).eq('id', g.id)
  return { success: true, envoi: 'invitation' }
}
// deno-lint-ignore no-explicit-any
async function groupeCompteValider(admin: any, site: string, id: string) {
  const { data: c } = await admin.from('demandes_compte_groupe').select('*').eq('id', id).single()
  if (!c) return { error: 'Demande introuvable' }
  if (c.statut !== 'en_attente') return { error: 'Cette demande a déjà été traitée' }
  // Même structure déjà connue (même nom) : on complète sa fiche plutôt que d'en créer une seconde
  const { data: memes } = await admin.from('groupes').select('id').ilike('nom', c.structure)
  const fiche = { nom: c.structure, type_structure: c.type_structure, referent_nom: c.referent_nom, referent_fonction: c.referent_fonction || null,
    referent_email: c.referent_email, referent_tel: c.referent_tel || null, commune: c.commune || null }
  let groupeId = memes?.[0]?.id as string | undefined
  if (groupeId) await admin.from('groupes').update(fiche).eq('id', groupeId)
  else {
    const { data: g, error } = await admin.from('groupes').insert(fiche).select('id').single()
    if (error || !g) return { error: 'Création du groupe impossible : ' + (error?.message ?? '') }
    groupeId = g.id
  }
  const inv = await groupeInviter(admin, site, groupeId!)
  if (inv.error) return { error: `Groupe créé, mais ${inv.error}`, groupeId }
  await admin.from('demandes_compte_groupe').update({ statut: 'validee', groupe_id: groupeId, traite_at: new Date().toISOString() }).eq('id', id)
  return { success: true, groupeId }
}
// deno-lint-ignore no-explicit-any
async function groupeRetirer(admin: any, groupeId: string) {
  const { data: g } = await admin.from('groupes').select('id, user_id').eq('id', groupeId).single()
  if (!g) return { error: 'Groupe introuvable' }
  if (g.user_id) {
    const { data: u } = await admin.auth.admin.getUserById(g.user_id)
    if (u?.user && u.user.app_metadata?.role === 'groupe') await admin.auth.admin.deleteUser(g.user_id)
  }
  await admin.from('groupes').update({ user_id: null, compte_invite_at: null }).eq('id', groupeId)
  return { success: true }
}

// Tâche de la nuit : rappel de la veille aux groupes, et relance des responsables pour les demandes en attente depuis plus de 24 h
// deno-lint-ignore no-explicit-any
export async function rappelsGroupes(admin: any) {
  const demain = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  const { data: venues } = await admin.from('demandes_groupe').select('id').eq('statut', 'validee').eq('date', demain).is('rappel_at', null)
  let rappels = 0
  for (const v of venues ?? []) {
    try {
      const x = await demandeGroupe(admin, v.id)
      await versGroupe(admin, x.email, x.g?.nom ?? '', 'Handiplage : votre venue demain', 'À demain sur la plage', [
        'Bonjour,', `Nous vous attendons demain, ${x.quand} (${x.qui}).`,
        `Adresse : ${x.reg.adresse || 'Boulevard James Wyllie, Antibes'}.`,
        'Merci d’arriver au début du créneau : passé 30 minutes, les emplacements peuvent être donnés à d’autres personnes.',
        `Un empêchement ? Annulez depuis votre espace groupe (${siteGroupes()}/login.html), jusqu’au début du créneau.` + telGroupes(x.reg)])
      await admin.from('demandes_groupe').update({ rappel_at: new Date().toISOString() }).eq('id', v.id)
      rappels++
    } catch { /* suivante */ }
  }
  const ilYa24h = new Date(Date.now() - 864e5).toISOString()
  const { data: enAttente } = await admin.from('demandes_groupe').select('id, groupe_id, date, relance_at, groupes(nom)')
    .eq('statut', 'en_attente').lt('created_at', ilYa24h)
  const aRelancer = (enAttente ?? []).filter((d: { relance_at: string | null }) => !d.relance_at || d.relance_at < ilYa24h)
  let relances = 0
  if (aRelancer.length) {
    const lignes = aRelancer.map((d: { date: string; groupes?: { nom?: string } }) => `${d.groupes?.nom ?? 'Groupe'} : ${frJour(d.date)}`)
    relances = await versResponsablesGroupes(admin, `Handiplage : ${plur(aRelancer.length, 'demande')} de groupe en attente`, 'Demandes de groupes en attente', [
      `${plur(aRelancer.length, 'demande')} de groupe attend${aRelancer.length > 1 ? 'ent' : ''} une réponse depuis plus de 24 h. Leurs emplacements restent bloqués :`, ...lignes])
    await admin.from('demandes_groupe').update({ relance_at: new Date().toISOString() }).in('id', aRelancer.map((d: { id: string }) => d.id))
  }
  return { rappels, relances }
}

/* ───────── Durées de conservation des dossiers usagers (migration-conservation-usagers.sql) ───────── */
// deno-lint-ignore no-explicit-any
async function avisConservation(admin: any, ids: string[]) {
  if (!ids.length) return { success: true, envoyes: 0 }
  const { data: dossiers } = await admin.from('inscriptions').select('id, prenom, nom, mail').in('id', ids)
  const site = siteGroupes()
  const le = new Date(Date.now() + 30 * 864e5).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
  let envoyes = 0, echecs = 0
  for (const d of (dossiers ?? []) as { prenom: string; nom: string; mail: string | null }[]) {
    if (!d.mail) continue
    const p = [
      `Bonjour ${d.prenom || ''},`.replace(' ,', ','),
      'Votre dossier d’inscription à la Handiplage n’a pas servi depuis deux saisons (aucune réservation ni réinscription).',
      `Comme l’indique notre politique de confidentialité, il sera supprimé le ${le} : votre fiche, vos justificatifs et votre compte de connexion.`,
      'Vous souhaitez le garder ? Connectez-vous à votre espace avant cette date et faites une réservation ou une demande de renouvellement.',
      'Vous n’en avez plus besoin ? Vous n’avez rien à faire. Vous pourrez toujours vous réinscrire plus tard, et la plage reste accessible sans réservation.',
    ]
    try {
      await envoyer(admin, { email: d.mail, name: `${d.prenom ?? ''} ${d.nom ?? ''}`.trim() }, 'Handiplage : votre dossier sera bientôt supprimé',
        p.join('\n\n') + `\n\nVotre espace : ${site}/login.html`, gabarit('Votre dossier sera bientôt supprimé', p, { texte: 'Me connecter', url: `${site}/login.html` }))
      envoyes++
    } catch { echecs++ }
  }
  return { success: true, envoyes, echecs }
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
    let c: { action?: string; id?: string; quoi?: string; dates?: string[]; ids?: string[]; changements?: { champ: string; avant: string; apres: string }[] } = {}
    try { c = await req.json() } catch { /* corps vide : bilan */ }
    try {
      if (c.action === 'changements') return json(await envoyerChangements(admin))
      if (c.action === 'signalement' && c.id) return json(await prevenirSignalement(admin, c.id))
      if (c.action === 'absences' && c.id) return json(await prevenirAbsences(admin, c.id, c.dates ?? []))
      if (c.action === 'evenement_place') return json(await prevenirPlaceEvenement(admin, c.ids ?? []))
      if (c.action === 'evenement_piece_refusee' && c.id) return json(await prevenirPieceRefusee(admin, c.id))
      if (c.action === 'trombi_photo_retiree' && c.id) return json(await prevenirPhotoRetiree(admin, c.id))
      if (c.action === 'evenements_pieces_rappels') return json({ success: true, ...(await rappelsPiecesEvenements(admin)) })
      if (c.action === 'groupe_demande' && c.id) return json(await groupeDemandeRecue(admin, c.id))
      if (c.action === 'groupe_statut' && c.id) return json(await groupeStatut(admin, c.id))
      if (c.action === 'groupe_compte_demande' && c.id) return json(await groupeCompteDemande(admin, c.id))
      if (c.action === 'groupe_compte_refus' && c.id) return json(await groupeCompteRefus(admin, c.id))
      if (c.action === 'groupe_fiche' && c.id) return json(await groupeFicheModifiee(admin, c.id, c.changements ?? []))
      if (c.action === 'groupes_rappels') return json({ success: true, ...(await rappelsGroupes(admin)) })
      if (c.action === 'usagers_conservation') return json(await avisConservation(admin, c.ids ?? []))
      if (c.action === 'recrue_rdv' && c.id) return json(await recrueRdv(admin, c.id, c.quoi ?? ''))
      return json(await bilan(admin))
    } catch (e) { return json({ error: (e as Error).message }, 500) }
  }

  // Réservé aux responsables
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  const { data: { user } } = await createClient(url, anon).auth.getUser(token)
  // Équipe avec un droit de gestion (profils) ; chaque action vérifie ensuite son propre droit
  const mesDroits = droitsDe(user)
  const peut = (d: string) => mesDroits.includes(d)
  if (!user || !mesDroits.some((d) => d !== 'reservations')) return json({ error: 'Réservé aux responsables' }, 403)
  const refus = json({ error: 'Votre profil ne donne pas accès à cette action' }, 403)
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })

  let corps: { action?: string; quoi?: string; ids?: string[]; saison?: number; id?: string; base?: string; personnes?: { prenom: string; nom: string; pkey: string }[]; comptes?: boolean; email?: string; prenom?: string; nom?: string; profil?: string; droits?: string[] }
  try { corps = await req.json() } catch { return json({ error: 'Requête invalide' }, 400) }

  try {
    if (corps.action === 'test') {
      await envoyer(admin, { email: user.email! }, 'Handiplage : e-mail de test',
        'Ceci est un e-mail de test envoyé depuis le Planning Handiplage. Si vous le recevez, l’envoi des e-mails fonctionne.',
        gabarit('E-mail de test', ['Ceci est un e-mail de test envoyé depuis le Planning Handiplage.', 'Si vous le recevez, l’envoi des e-mails fonctionne.']))
      return json({ success: true, envoyes: 1 })
    }

    if (corps.action === 'bilan') return json(await bilan(admin))
    if (corps.action === 'renfort' && corps.id) return json(await prevenirRenfort(admin, corps.id))
    if (corps.action === 'absences_levee' && corps.id) return peut('levee_suspension') ? json(await prevenirLevee(admin, corps.id)) : refus
    if (corps.action === 'planning_evenement' && corps.id) return peut('planning_modifier') ? json(await prevenirEvenementPlanning(admin, corps.id, corps.ids ?? [], corps.quoi ?? 'publie')) : refus
    if (corps.action === 'renfort_clos' && corps.id) return json(await cloreRenfort(admin, corps.id))
    if (corps.action === 'comptes_test') return json(await creerComptesTest(admin, corps.base ?? '', corps.personnes ?? []))
    if (corps.action === 'nettoyer_test') return json(await nettoyerTest(admin, !!corps.comptes))
    // Espace groupe : droit « groupes »
    if (['groupe_inviter', 'groupe_compte_valider', 'groupe_retirer'].includes(corps.action ?? '') && !peut('groupes')) return refus
    if (corps.action === 'groupe_inviter' && corps.id) return json(await groupeInviter(admin, site, corps.id))
    if (corps.action === 'groupe_compte_valider' && corps.id) return json(await groupeCompteValider(admin, site, corps.id))
    if (corps.action === 'groupe_retirer' && corps.id) return json(await groupeRetirer(admin, corps.id))
    // Comptes et profils : droit « comptes »
    if (['comptes_liste', 'profil_enregistrer', 'profil_supprimer', 'compte_inviter', 'compte_profil', 'compte_retirer', 'compte_reactiver'].includes(corps.action ?? '') && !peut('comptes')) return refus
    if (corps.action === 'comptes_liste') return json(await comptesListe(admin))
    if (corps.action === 'profil_enregistrer') return json(await profilEnregistrer(admin, corps.id, corps.nom ?? '', corps.droits ?? []))
    if (corps.action === 'profil_supprimer' && corps.id) return json(await profilSupprimer(admin, corps.id))
    if (corps.action === 'compte_inviter') return json(await compteInviter(admin, site, corps.email ?? '', corps.prenom ?? '', corps.nom ?? '', corps.profil ?? ''))
    if (corps.action === 'compte_profil' && corps.id) return json(await compteProfil(admin, user.id, corps.id, corps.profil ?? ''))
    if (corps.action === 'compte_retirer' && corps.id) return json(await compteRetirer(admin, user.id, corps.id))
    if (corps.action === 'compte_reactiver' && corps.id) return json(await compteReactiver(admin, corps.id))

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
