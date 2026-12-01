// Fonction serveur : inviter une recrue (dossier de recrutement des handiplagistes)
// Appelée par le responsable administratif depuis le Planning (page Recrutement).
//   1. crée le dossier (table recrues)
//   2. crée le compte au rôle provisoire « recrue » et envoie l'e-mail d'invitation Supabase
//      (la personne choisit son mot de passe puis arrive sur recrutement.html)
// Un ancien handiplagiste (compte agent) recruté à nouveau garde son compte : il est repassé
// « recrue » le temps du nouveau dossier, et se connecte avec son mot de passe habituel.
// Bibliothèque Supabase en version fixe : la dernière (2.120.0) dépend d'un paquet absent du registre
// npm, ce qui faisait échouer le déploiement. 2.110.2 est la version utilisée par le Planning.
import { createClient } from 'npm:@supabase/supabase-js@2.110.2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Non autorisé' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const siteUrl = Deno.env.get('SITE_URL') ?? ''

  // Réservé au responsable administratif
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader
  const { data: { user: appelant }, error: errAppelant } = await createClient(supabaseUrl, anonKey).auth.getUser(token)
  if (errAppelant || !appelant || appelant.app_metadata?.role !== 'staff' || !appelant.app_metadata?.responsable) {
    return json({ error: 'Accès refusé : réservé au responsable administratif' }, 403)
  }

  let corps: { action?: string; recrueId?: string; prenom?: string; nom?: string; email?: string; fonction?: string; mois?: string[] }
  try { corps = await req.json() } catch { return json({ error: 'Corps de requête JSON invalide' }, 400) }

  // ── Renvoyer l'invitation d'un dossier existant ──
  // Le lien d'invitation ne sert qu'une fois (et expire) : s'il a déjà été ouvert, la personne
  // reçoit à la place un e-mail pour choisir son mot de passe (même écran, puis son dossier).
  if (corps.action === 'renvoyer') {
    const adminR = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
    const { data: r } = await adminR.from('recrues').select('id, email, prenom, nom, user_id, statut').eq('id', corps.recrueId ?? '').maybeSingle()
    if (!r) return json({ error: 'Dossier introuvable' }, 404)
    if (r.statut === 'valide') return json({ error: 'Ce dossier est déjà validé' }, 409)
    let confirme = false
    if (r.user_id) {
      const { data: u } = await adminR.auth.admin.getUserById(r.user_id)
      confirme = !!(u?.user?.email_confirmed_at || u?.user?.last_sign_in_at)
    }
    if (!confirme) {
      // Jamais ouvert : on tente une nouvelle invitation. Supabase la refuse souvent pour un compte
      // déjà créé (« already been registered ») : on passe alors à l'e-mail « choisir son mot de passe ».
      const { error } = await adminR.auth.admin.inviteUserByEmail(r.email, { data: { prenom: r.prenom, nom: r.nom }, redirectTo: siteUrl + '/login.html' })
      if (!error) return json({ success: true, envoi: 'invitation' })
      if (!/already/i.test(error.message)) return json({ error: error.message }, 400)
    }
    // Lien déjà ouvert, ou invitation refusée : e-mail « choisir un mot de passe » (même écran, puis le dossier)
    const { error } = await createClient(supabaseUrl, anonKey).auth.resetPasswordForEmail(r.email, { redirectTo: siteUrl + '/login.html' })
    if (error) return json({ error: error.message }, 400)
    return json({ success: true, envoi: 'mot_de_passe' })
  }
  const prenom = (corps.prenom ?? '').trim()
  const nom = (corps.nom ?? '').trim()
  const email = (corps.email ?? '').trim().toLowerCase()
  const fonction = ['agent', 'chef', 'adm'].includes(corps.fonction ?? '') ? corps.fonction! : 'agent'
  const mois = Array.isArray(corps.mois) ? corps.mois.filter((m) => /^\d{4}-\d{2}$/.test(m)) : []
  if (!prenom || !nom || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json({ error: 'Prénom, nom et adresse e-mail valide requis' }, 400)
  }
  const saison = mois.length ? Number(mois[0].slice(0, 4)) : new Date().getFullYear()

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })

  // Un dossier existe déjà pour cette adresse et cette saison ?
  const { data: dejaLa } = await admin.from('recrues').select('id').eq('email', email).eq('saison', saison).maybeSingle()
  if (dejaLa) return json({ error: 'Un dossier existe déjà pour cette adresse cette saison' }, 409)

  // Compte existant ?
  const { data: liste } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const existant = liste?.users?.find((u: { email?: string }) => (u.email ?? '').toLowerCase() === email)
  if (existant && !['agent', 'recrue'].includes(existant.app_metadata?.role)) {
    return json({ error: 'Cette adresse est déjà utilisée par un compte usager ou de l\'équipe administrative' }, 409)
  }

  // 1. Dossier
  const { data: recrue, error: errRecrue } = await admin.from('recrues')
    .insert({ prenom, nom, email, fonction, mois, saison, user_id: existant?.id ?? null })
    .select('id').single()
  if (errRecrue || !recrue) return json({ error: 'Création du dossier impossible : ' + (errRecrue?.message ?? '') }, 500)

  // 2. Compte + invitation
  let userId = existant?.id as string | undefined
  if (!existant) {
    const { data: invite, error: errInvite } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { prenom, nom },
      redirectTo: siteUrl + '/login.html',
    })
    if (errInvite || !invite.user) {
      await admin.from('recrues').delete().eq('id', recrue.id)   // pas de dossier orphelin
      return json({ error: 'Envoi de l\'invitation impossible : ' + (errInvite?.message ?? '') }, 400)
    }
    userId = invite.user.id
    await admin.from('recrues').update({ user_id: userId }).eq('id', recrue.id)
  }
  const { error: errRole } = await admin.auth.admin.updateUserById(userId!, {
    app_metadata: { role: 'recrue', responsable: false, recrue_id: recrue.id },
  })
  if (errRole) return json({ error: 'Rôle non attribué : ' + errRole.message }, 500)

  return json({ success: true, recrueId: recrue.id, compteExistant: !!existant })
})
