// Fonction serveur : calendrier du téléphone d'un·e handiplagiste (format .ics, abonnement)
//   GET …/functions/v1/calendrier?j=<jeton>  → ses journées des mois publiés, mises à jour automatiquement
// Le jeton (table planning_calendriers) est le seul secret : à déployer SANS vérification JWT
// (Supabase › Edge Functions › calendrier › « Verify JWT » désactivé), car un agenda ne sait pas se connecter.
// Contenu volontairement minimal : horaires, lieu, événements du jour ; ni absences ni noms de collègues.
import { createClient } from 'npm:@supabase/supabase-js@2.110.2'

const LIEU = 'Handiplage, plage de la Salis, Antibes'
// Créneaux (heure locale de Paris) ; un coupé = deux créneaux, la pause de midi reste libre
const CRENEAUX: Record<string, { titre: string; parts: [string, string][] }> = {
  M: { titre: 'Matin', parts: [['0720', '1310']] },
  AM: { titre: 'Après-midi', parts: [['1310', '1900']] },
  CP: { titre: 'Coupé', parts: [['0720', '1310'], ['1455', '1900']] },
  AD: { titre: 'Administratif', parts: [['0830', '1700']] },
}
const VTIMEZONE = ['BEGIN:VTIMEZONE', 'TZID:Europe/Paris',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE']

// Texte .ics : caractères spéciaux échappés, lignes repliées à 75 octets
const echapper = (s: string) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
export function replier(ligne: string) {
  const enc = new TextEncoder(), out: string[] = []
  let cur = '', n = 0
  for (const ch of ligne) {
    const t = enc.encode(ch).length
    if (n + t > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0 }
    cur += ch; n += t
  }
  out.push(cur)
  return out.map((l, i) => (i ? ' ' + l : l)).join('\r\n')
}
const jourIcs = (dk: string) => dk.replace(/-/g, '')

// deno-lint-ignore no-explicit-any
export function construireIcs(publie: any, uid: string, nom: string, maintenant = new Date()) {
  const stamp = maintenant.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const ev: string[][] = []
  for (const [, mois] of Object.entries(publie?.months ?? {}) as [string, any][]) { // deno-lint-ignore no-explicit-any
    const moi = (mois.team ?? []).find((p: { uid?: string }) => p.uid === uid)
    if (!moi) continue
    for (const [dk, c] of Object.entries(mois.plan?.[moi.id] ?? {}) as [string, { type: string; ot?: number; comp?: boolean }][]) {
      const cr = CRENEAUX[c.type]
      if (!cr) continue // repos et absences : rien dans l'agenda
      cr.parts.forEach(([de, a], i) => ev.push([
        'BEGIN:VEVENT', `UID:${dk}-${c.type}-${i}-${uid}@handiplage`, `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Europe/Paris:${jourIcs(dk)}T${de}00`, `DTEND;TZID=Europe/Paris:${jourIcs(dk)}T${a}00`,
        `SUMMARY:${echapper(`Handiplage · ${cr.titre}${cr.parts.length > 1 ? (i ? ' (après-midi)' : ' (matin)') : ''}`)}`,
        `LOCATION:${echapper(LIEU)}`,
        ...(c.ot && !c.comp ? [`DESCRIPTION:${echapper(`Dont ${Math.round(c.ot * 60)} min d’heures sup`)}`] : []),
        'TRANSP:OPAQUE', 'END:VEVENT']))
    }
  }
  // Événements de la plage (visites, animations…)
  for (const e of publie?.happenings ?? []) {
    if (!e?.date || !e?.title) continue
    const [h, m] = String(e.time || '09:00').split(':').map((x: string) => x.padStart(2, '0'))
    const fin = `${String(Math.min(23, Number(h) + 1)).padStart(2, '0')}${m}`
    ev.push(['BEGIN:VEVENT', `UID:evt-${e.id || e.date + h + m}-${uid}@handiplage`, `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Paris:${jourIcs(e.date)}T${h}${m}00`, `DTEND;TZID=Europe/Paris:${jourIcs(e.date)}T${fin}00`,
      `SUMMARY:${echapper(`Handiplage · ${e.title}`)}`, `LOCATION:${echapper(LIEU)}`,
      ...(e.instructions ? [`DESCRIPTION:${echapper(e.instructions)}`] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT'])
  }
  const lignes = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CCAS Antibes//Handiplage Planning//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${echapper(`Handiplage · ${nom}`)}`, 'X-WR-TIMEZONE:Europe/Paris', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
    ...VTIMEZONE, ...ev.flat(), 'END:VCALENDAR']
  return lignes.map(replier).join('\r\n') + '\r\n'
}

Deno.serve(async (req) => {
  const jeton = new URL(req.url).searchParams.get('j') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(jeton)) return new Response('Lien de calendrier invalide', { status: 404 })
  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: cal } = await admin.from('planning_calendriers').select('uid').eq('jeton', jeton).maybeSingle()
  if (!cal) return new Response('Lien de calendrier expiré ou renouvelé', { status: 404 })
  const { data: u } = await admin.auth.admin.getUserById(cal.uid)
  const meta = u?.user?.app_metadata ?? {}
  if (meta.role !== 'agent') return new Response('Compte sans planning', { status: 404 })
  // Compte de test : planning de l'espace de test
  const { data: pub } = await admin.from('planning_publie').select('data').eq('id', meta.test ? 'handiplage-test' : 'handiplage-antibes').maybeSingle()
  const nom = [u?.user?.user_metadata?.prenom, u?.user?.user_metadata?.nom].filter(Boolean).join(' ') || 'mon planning'
  return new Response(construireIcs(pub?.data, cal.uid, nom), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="handiplage.ics"', 'Cache-Control': 'max-age=900' },
  })
})
