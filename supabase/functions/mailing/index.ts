// Fonction serveur : interface de mailing (Réservations › Mailing), envois groupés par Brevo.
//   Actions de l'équipe (compte connecté avec le droit « mailing ») :
//     « options »      : listes pour choisir les destinataires (événements, villes, saisons) et limite du jour
//     « apercu »       : nombre de destinataires d'un groupe (et combien sont retirés car ils ont refusé les informations)
//     « essai »        : le message envoyé à soi-même
//     « creer_envoi »  : enregistre l'envoi et ses destinataires ; s'il n'est pas programmé plus tard, l'envoi commence
//     « annuler »      : arrête un envoi programmé ou en cours (ce qui est parti reste parti)
//   Tâche planifiée (secret des tâches) : « envoyer_lot », toutes les 15 minutes, dans la limite du jour.
//   Public : « desinscrire » (lien en bas des e-mails « Information du CCAS ») : l'usager ne reçoit plus ces informations.
// À DÉPLOYER SANS vérification JWT (Supabase › Edge Functions › mailing › « Verify JWT » désactivé) : le lien de
// désinscription s'ouvre sans compte. Les actions de l'équipe vérifient elles-mêmes le compte et son droit.
// Secrets : BREVO_API_KEY (comme « courriel »).
import { createClient } from 'npm:@supabase/supabase-js@2.110.2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const LOT_MAX = 120   // e-mails au plus par passage (la fonction a un temps limité ; la suite part au passage suivant)
const DROITS_TOUS = ['reservations', 'messages', 'plans', 'levee_suspension', 'evenements', 'reglement_liens', 'export_adresses', 'planning_voir', 'planning_modifier', 'recrutement', 'reglages', 'mailing', 'comptes']
// deno-lint-ignore no-explicit-any
const droitsDe = (u: any): string[] => { const m = u?.app_metadata ?? {}; if (m.role !== 'staff') return []; return Array.isArray(m.droits) ? m.droits : m.responsable ? DROITS_TOUS : ['reservations'] }
const site = () => (Deno.env.get('SITE_URL') ?? 'https://alexooosss.github.io/handiplage-reservation').replace(/\/$/, '')
const aujParis = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

// ── Contenu des messages ──
// Corps écrit par l'équipe (éditeur simple) : on retire tout ce qui pourrait s'exécuter
const nettoyer = (html: string) => String(html || '')
  .replace(/<\s*(script|style|iframe|object|embed|form)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
  .replace(/<\s*(script|style|iframe|object|embed|form|input|button)[^>]*>/gi, '')
  .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
const personnaliser = (s: string, prenom: string) => String(s || '').replace(/\{\s*pr[ée]nom\s*\}/gi, prenom || '')
const enTexte = (html: string) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|h\d|li|div)>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n').trim()

function gabarit(corps: string, pied: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f6fa;font-family:Arial,Helvetica,sans-serif;color:#1f2a3d">
<div style="max-width:600px;margin:0 auto;padding:24px">
  <div style="background:#ffffff;border-radius:12px;padding:28px;font-size:16px;line-height:1.55">
    <p style="margin:0 0 16px;color:#05559b;font-weight:bold;font-size:14px">Handiplage · CCAS d'Antibes</p>
    <div class="corps">${corps}</div>
  </div>
  <p style="margin:16px 8px 0;font-size:12.5px;line-height:1.5;color:#5b6576">${pied}</p>
</div></body></html>`
}
// deno-lint-ignore no-explicit-any
function composer(envoi: any, d: { prenom: string; jeton?: string; inscription_id?: string | null }) {
  const corps = personnaliser(nettoyer(envoi.corps), esc(d.prenom))
    .replace(/<img /gi, '<img style="max-width:100%;height:auto;border-radius:8px" ')
    .replace(/<h2/gi, '<h2 style="font-size:20px;margin:18px 0 8px;color:#0f1b2e"').replace(/<h3/gi, '<h3 style="font-size:17px;margin:16px 0 6px;color:#0f1b2e"')
    .replace(/<a /gi, '<a style="color:#05559b" ')
  const desinscription = envoi.type === 'information' && d.inscription_id && d.jeton ? `${site()}/desinscription.html?j=${d.jeton}` : ''
  const pied = envoi.type === 'information'
    ? `Vous recevez cet e-mail car vous avez accepté de recevoir les informations du CCAS d'Antibes.${desinscription ? ` <a href="${esc(desinscription)}" style="color:#5b6576">Ne plus recevoir ces informations</a>.` : ''}`
    : `Message de service de la Handiplage (CCAS d'Antibes).`
  const texte = enTexte(corps) + '\n\n—\n' + enTexte(pied) + (desinscription ? `\nNe plus recevoir ces informations : ${desinscription}` : '')
  return { html: gabarit(corps, pied), texte, sujet: personnaliser(envoi.sujet, d.prenom) }
}

// Envoi par Brevo (adresse d'envoi des réglages), avec pièce jointe éventuelle (lien public du fichier)
// deno-lint-ignore no-explicit-any
async function envoyer(admin: any, a: { email: string; name?: string }, m: { sujet: string; texte: string; html: string }, pj?: { chemin: string; nom: string } | null) {
  const cle = Deno.env.get('BREVO_API_KEY')
  if (!cle) throw new Error('Clé Brevo absente : secret BREVO_API_KEY')
  const { data: reg } = await admin.from('reglages').select('expediteur_email, expediteur_nom').eq('id', 1).single()
  if (!reg?.expediteur_email) throw new Error('Adresse d’envoi non réglée : Planning › Réglages › E-mails')
  // deno-lint-ignore no-explicit-any
  const corps: any = { sender: { email: reg.expediteur_email, name: reg.expediteur_nom }, replyTo: { email: reg.expediteur_email, name: reg.expediteur_nom },
    to: [a.name ? a : { email: a.email }], subject: m.sujet, textContent: m.texte, htmlContent: m.html }
  if (pj?.chemin) corps.attachment = [{ url: admin.storage.from('mailing').getPublicUrl(pj.chemin).data.publicUrl, name: pj.nom || 'piece-jointe.pdf' }]
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': cle, 'Content-Type': 'application/json', accept: 'application/json' }, body: JSON.stringify(corps) })
  if (!r.ok) throw new Error(`Brevo (${r.status}) : ${(await r.text()).slice(0, 180)}`)
}

// ── Destinataires ──
type Dest = { email: string; prenom: string; nom: string; inscription_id: string | null; accord: boolean }
// deno-lint-ignore no-explicit-any
async function tousLesComptes(admin: any) {
  // deno-lint-ignore no-explicit-any
  const tous: any[] = []
  for (let page = 1; page < 20; page++) { const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 }); const l = data?.users ?? []; tous.push(...l); if (l.length < 1000) break }
  return tous
}
// deno-lint-ignore no-explicit-any
const usager = (i: any): Dest => ({ email: String(i.mail || '').trim(), prenom: i.prenom || '', nom: i.nom || '', inscription_id: i.id, accord: i.metadata?.ccasCommunications === 'accepte' })
// deno-lint-ignore no-explicit-any
async function inscriptionsDe(admin: any, ids: string[] | null) {
  // deno-lint-ignore no-explicit-any
  const res: any[] = []
  if (ids && !ids.length) return res
  for (let de = 0; ; de += 1000) {
    let q = admin.from('inscriptions').select('id, prenom, nom, mail, statut, metadata->ccasCommunications, metadata->ville').not('mail', 'is', null).range(de, de + 999)
    if (ids) q = q.in('id', ids.slice(0, 1000))
    const { data, error } = await q
    if (error) throw error
    // deno-lint-ignore no-explicit-any
    res.push(...(data ?? []).map((x: any) => ({ ...x, metadata: { ccasCommunications: x.ccasCommunications, ville: x.ville } })))
    if (ids) { ids = ids.slice(1000); if (!ids.length) break; de = -1000; continue }
    if ((data ?? []).length < 1000) break
  }
  return res
}
// deno-lint-ignore no-explicit-any
async function destinataires(admin: any, g: any, type: string): Promise<{ liste: Dest[]; exclus: number }> {
  let liste: Dest[] = []
  if (g.source === 'usagers_accord') {
    liste = (await inscriptionsDe(admin, null)).map(usager).filter((d) => d.accord)
  } else if (g.source === 'evenement') {
    let q = admin.from('evenement_inscriptions').select('inscription_id, statut, creneau_id').eq('evenement_id', g.evenement_id)
    q = q.in('statut', g.attente ? ['inscrit', 'attente'] : ['inscrit'])
    if (g.creneau_id) q = q.eq('creneau_id', g.creneau_id)
    const { data } = await q
    // deno-lint-ignore no-explicit-any
    liste = (await inscriptionsDe(admin, [...new Set((data ?? []).map((x: any) => x.inscription_id))] as string[])).map(usager)
  } else if (g.source === 'usagers') {
    let ids: string[] | null = null
    const f = g.filtre ?? {}
    if (f.saison) {
      const { data } = await admin.from('reservations').select('inscription_id').in('statut', ['present', 'parti']).gte('date', `${f.saison}-01-01`).lte('date', `${f.saison}-12-31`).not('inscription_id', 'is', null)
      // deno-lint-ignore no-explicit-any
      ids = [...new Set((data ?? []).map((x: any) => x.inscription_id))] as string[]
    }
    if (f.date) {
      const { data } = await admin.from('reservations').select('inscription_id').eq('date', f.date).in('statut', ['attente', 'present', 'parti']).not('inscription_id', 'is', null)
      // deno-lint-ignore no-explicit-any
      const s = new Set((data ?? []).map((x: any) => x.inscription_id) as string[])
      ids = ids ? ids.filter((x) => s.has(x)) : [...s]
    }
    let l = await inscriptionsDe(admin, ids)
    // deno-lint-ignore no-explicit-any
    if (f.ville) { const v = String(f.ville).trim().toLowerCase(); l = l.filter((i: any) => String(i.metadata?.ville || '').trim().toLowerCase() === v) }
    // deno-lint-ignore no-explicit-any
    if (f.valides) l = l.filter((i: any) => i.statut === 'valide')
    liste = l.map(usager)
  } else if (g.source === 'equipe') {
    const qui: string[] = g.qui ?? []
    if (qui.includes('handiplagistes') || qui.includes('administratif')) {
      for (const u of await tousLesComptes(admin)) {
        const r = u.app_metadata?.role
        if (!u.email || u.app_metadata?.test) continue
        if ((r === 'agent' && qui.includes('handiplagistes')) || (r === 'staff' && qui.includes('administratif')))
          liste.push({ email: u.email, prenom: u.user_metadata?.prenom ?? '', nom: u.user_metadata?.nom ?? '', inscription_id: null, accord: true })
      }
    }
    if (qui.includes('recrues')) {
      const { data } = await admin.from('recrues').select('prenom, nom, email, statut').neq('statut', 'valide')
      // deno-lint-ignore no-explicit-any
      liste.push(...(data ?? []).map((r: any) => ({ email: r.email, prenom: r.prenom, nom: r.nom, inscription_id: null, accord: true })))
    }
  } else if (g.source === 'vivier') {
    const { data } = await admin.from('vivier').select('prenom, nom, email')
    // deno-lint-ignore no-explicit-any
    liste = (data ?? []).map((v: any) => ({ email: v.email, prenom: v.prenom, nom: v.nom, inscription_id: null, accord: true }))
  } else throw new Error('Groupe de destinataires inconnu')

  // Adresses valides, sans doublon ; « Information du CCAS » : usagers qui ont refusé retirés
  const vus = new Set<string>()
  liste = liste.filter((d) => { const e = d.email.toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || vus.has(e)) return false; vus.add(e); return true })
  let exclus = 0
  if (type === 'information') { const avant = liste.length; liste = liste.filter((d) => d.inscription_id === null || d.accord); exclus = avant - liste.length }
  return { liste, exclus }
}

// ── Envoi par lots, dans la limite du jour ──
// deno-lint-ignore no-explicit-any
async function restantDuJour(admin: any) {
  const { data: reg } = await admin.from('reglages').select('mailing_quota_jour').eq('id', 1).single()
  const quota = reg?.mailing_quota_jour ?? 250
  // Minuit, heure de Paris (heure d'été comprise)
  const decalage = Date.parse(new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T') + 'Z') - Date.now()
  const debut = new Date(Date.parse(`${aujParis()}T00:00:00Z`) - decalage).toISOString()
  const { count } = await admin.from('mailing_destinataires').select('id', { count: 'exact', head: true }).eq('statut', 'envoye').gte('envoye_at', debut)
  return { quota, envoyes: count ?? 0, restant: Math.max(0, quota - (count ?? 0)) }
}
// deno-lint-ignore no-explicit-any
// Enregistre la liste des destinataires d'un envoi (une adresse une seule fois, même si deux traitements se croisent)
async function enregistrerListe(admin: any, envoiId: string, liste: Dest[]): Promise<string | null> {
  for (let i = 0; i < liste.length; i += 500) {
    const { error } = await admin.from('mailing_destinataires').upsert(liste.slice(i, i + 500).map((d) => ({ envoi_id: envoiId, email: d.email, prenom: d.prenom, nom: d.nom, inscription_id: d.inscription_id })),
      { onConflict: 'envoi_id,email', ignoreDuplicates: true })
    if (error) return error.message
  }
  return null
}

// Usagers qui ont retiré leur accord depuis l'établissement de la liste (pour les « Informations du CCAS »)
async function sansAccord(admin: any, lot: any[]): Promise<Set<string>> {
  const ids = [...new Set(lot.map((d) => d.inscription_id).filter(Boolean))]
  const refus = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from('inscriptions').select('id, metadata->ccasCommunications').in('id', ids.slice(i, i + 200))
    const vus = new Set((data ?? []).map((x: any) => x.id))
    for (const x of data ?? []) if (x.ccasCommunications !== 'accepte') refus.add(x.id)
    for (const id of ids.slice(i, i + 200)) if (!vus.has(id)) refus.add(id) // inscription supprimée entre-temps
  }
  return refus
}

async function envoyerLot(admin: any) {
  let { restant } = await restantDuJour(admin)
  let max = Math.min(restant, LOT_MAX), partis = 0
  const { data: envois } = await admin.from('mailing_envois').select('*').in('statut', ['programme', 'en_cours']).lte('programme_le', new Date().toISOString()).order('programme_le')
  for (const e of envois ?? []) {
    if (max <= 0) break
    if (e.statut === 'programme') {
      // Envoi programmé : la liste est établie maintenant, au moment de l'envoi
      const { count } = await admin.from('mailing_destinataires').select('id', { count: 'exact', head: true }).eq('envoi_id', e.id)
      if (!count) {
        const { liste, exclus } = await destinataires(admin, e.groupe ?? {}, e.type)
        const err = await enregistrerListe(admin, e.id, liste)
        if (err) continue // nouvel essai au prochain passage
        e.nb_exclus = exclus
        await admin.from('mailing_envois').update({ nb_total: liste.length, nb_exclus: exclus }).eq('id', e.id)
      }
      await admin.from('mailing_envois').update({ statut: 'en_cours' }).eq('id', e.id)
    }
    let { data: lot } = await admin.from('mailing_destinataires').select('*').eq('envoi_id', e.id).eq('statut', 'a_envoyer').limit(max)
    // Dernière vérification avant l'envoi : un usager qui a refusé les informations entre-temps est retiré
    if (e.type === 'information' && lot?.length) {
      const refus = await sansAccord(admin, lot)
      const retires = lot.filter((d: any) => d.inscription_id && refus.has(d.inscription_id))
      if (retires.length) {
        await admin.from('mailing_destinataires').delete().in('id', retires.map((d: any) => d.id))
        const { count: total } = await admin.from('mailing_destinataires').select('id', { count: 'exact', head: true }).eq('envoi_id', e.id)
        e.nb_exclus = (e.nb_exclus ?? 0) + retires.length
        await admin.from('mailing_envois').update({ nb_total: total ?? 0, nb_exclus: e.nb_exclus }).eq('id', e.id)
        lot = lot.filter((d: any) => !retires.includes(d))
      }
    }
    for (const d of lot ?? []) {
      // L'envoi a pu être annulé entre-temps
      const { data: st } = await admin.from('mailing_envois').select('statut').eq('id', e.id).single()
      if (st?.statut === 'annule') break
      try {
        await envoyer(admin, { email: d.email, name: `${d.prenom} ${d.nom}`.trim() || undefined }, composer(e, d), e.piece_jointe)
        await admin.from('mailing_destinataires').update({ statut: 'envoye', envoye_at: new Date().toISOString(), erreur: null }).eq('id', d.id)
      } catch (x) {
        await admin.from('mailing_destinataires').update({ statut: 'echec', erreur: (x as Error).message.slice(0, 300) }).eq('id', d.id)
      }
      max--; partis++; restant--
    }
    // Compteurs et fin de l'envoi
    const compte = async (s: string) => (await admin.from('mailing_destinataires').select('id', { count: 'exact', head: true }).eq('envoi_id', e.id).eq('statut', s)).count ?? 0
    const [ok, ko, reste] = await Promise.all([compte('envoye'), compte('echec'), compte('a_envoyer')])
    const { data: st } = await admin.from('mailing_envois').select('statut').eq('id', e.id).single()
    await admin.from('mailing_envois').update({ nb_envoyes: ok, nb_echecs: ko, ...(reste === 0 && st?.statut !== 'annule' ? { statut: 'termine', termine_le: new Date().toISOString() } : {}) }).eq('id', e.id)
  }
  return { success: true, partis, restant_du_jour: Math.max(0, restant) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL') ?? '', service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
  // deno-lint-ignore no-explicit-any
  let c: any = {}
  try { c = await req.json() } catch { /* corps vide */ }

  try {
    // Tâche planifiée
    const secret = req.headers.get('x-taches-secret')
    if (secret) {
      const { data: s } = await admin.from('taches_secret').select('secret').eq('id', 1).single()
      if (!s || s.secret !== secret) return json({ error: 'Non autorisé' }, 401)
      return json(await envoyerLot(admin))
    }

    // Lien de désinscription (sans compte)
    if (c.action === 'desinscrire') {
      if (!/^[0-9a-f-]{36}$/i.test(String(c.jeton || ''))) return json({ error: 'Lien invalide' }, 400)
      const { data: d } = await admin.from('mailing_destinataires').select('inscription_id, prenom').eq('jeton', c.jeton).maybeSingle()
      if (!d?.inscription_id) return json({ error: 'Lien invalide ou expiré' }, 404)
      const { data: i } = await admin.from('inscriptions').select('metadata').eq('id', d.inscription_id).single()
      if (!i) return json({ error: 'Lien invalide ou expiré' }, 404)
      await admin.from('inscriptions').update({ metadata: { ...(i.metadata || {}), ccasCommunications: 'refuse', ccasRefusLe: new Date().toISOString() } }).eq('id', d.inscription_id)
      return json({ success: true, prenom: d.prenom })
    }

    // Équipe : compte connecté avec le droit « mailing »
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
    const { data: { user } } = await createClient(url, anon).auth.getUser(token)
    if (!user || !droitsDe(user).includes('mailing')) return json({ error: 'Votre profil ne donne pas accès au mailing' }, 403)

    if (c.action === 'options') {
      const { data: evts } = await admin.from('evenements').select('id, titre, debut, annule, evenement_creneaux(id, debut, fin)').order('debut', { ascending: false }).limit(60)
      const { data: villes } = await admin.from('inscriptions').select('ville:metadata->>ville').not('metadata->>ville', 'is', null).limit(5000)
      // deno-lint-ignore no-explicit-any
      const lv = [...new Set((villes ?? []).map((v: any) => String(v.ville || '').trim()).filter(Boolean))].sort((a, b) => (a as string).localeCompare(b as string, 'fr'))
      return json({ success: true, evenements: evts ?? [], villes: lv, jour: await restantDuJour(admin) })
    }
    if (c.action === 'apercu') {
      const { liste, exclus } = await destinataires(admin, c.groupe ?? {}, c.type ?? 'information')
      return json({ success: true, total: liste.length, exclus, exemples: liste.slice(0, 5).map((d) => `${d.prenom} ${d.nom}`.trim() || d.email.replace(/(.).*@/, '$1…@')), jour: await restantDuJour(admin) })
    }
    if (c.action === 'essai') {
      if (!c.sujet || !c.corps) return json({ error: 'Écrivez un objet et un message' }, 400)
      const prenom = user.user_metadata?.prenom ?? ''
      const e = { sujet: `[Essai] ${c.sujet}`, corps: c.corps, type: c.type ?? 'information' }
      await envoyer(admin, { email: user.email! }, composer(e, { prenom, jeton: '00000000-0000-0000-0000-000000000000', inscription_id: e.type === 'information' ? 'essai' : null }), c.piece_jointe)
      return json({ success: true, a: user.email })
    }
    if (c.action === 'creer_envoi') {
      if (!String(c.sujet || '').trim() || !String(c.corps || '').trim()) return json({ error: 'Écrivez un objet et un message' }, 400)
      if (!['information', 'service'].includes(c.type)) return json({ error: 'Choisissez le type de message' }, 400)
      const { liste, exclus } = await destinataires(admin, c.groupe ?? {}, c.type)
      if (!liste.length) return json({ error: 'Aucun destinataire pour ce choix' }, 400)
      const quand = c.programme_le ? new Date(c.programme_le) : new Date()
      const plusTard = quand > new Date(Date.now() + 60000)
      const nom = [user.user_metadata?.prenom, user.user_metadata?.nom].filter(Boolean).join(' ') || user.email
      const { data: e, error } = await admin.from('mailing_envois').insert({ sujet: String(c.sujet).trim(), corps: nettoyer(c.corps), type: c.type, groupe: c.groupe ?? {},
        groupe_texte: String(c.groupe_texte || '').slice(0, 300), piece_jointe: c.piece_jointe ?? null, programme_le: quand.toISOString(), nb_total: liste.length, nb_exclus: exclus, cree_par: nom }).select('*').single()
      if (error) return json({ error: error.message }, 500)
      // Programmé plus tard : la liste sera établie au moment de l'envoi (nouveaux inscrits compris, refus retirés) ;
      // le nombre enregistré ici n'est qu'une estimation
      if (plusTard) return json({ success: true, id: e.id, total: liste.length, exclus, partis: 0, estimation: true, jour: await restantDuJour(admin) })
      const e2 = await enregistrerListe(admin, e.id, liste)
      if (e2) { await admin.from('mailing_envois').delete().eq('id', e.id); return json({ error: e2 }, 500) }
      // Envoi immédiat : le premier lot part tout de suite
      const lot = await envoyerLot(admin)
      return json({ success: true, id: e.id, total: liste.length, exclus, partis: lot?.partis ?? 0, jour: await restantDuJour(admin) })
    }
    if (c.action === 'annuler' && c.id) {
      await admin.from('mailing_envois').update({ statut: 'annule', termine_le: new Date().toISOString() }).eq('id', c.id).in('statut', ['programme', 'en_cours'])
      return json({ success: true })
    }
    return json({ error: 'Action inconnue' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
