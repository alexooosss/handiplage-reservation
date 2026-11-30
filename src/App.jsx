import React, { useMemo, useState, useEffect, useRef, useCallback } from "react";
import {
  Users, LayoutGrid, Activity, Clock, Inbox, CalendarDays, FileDown, IdCard, Archive,
  Wand2, CheckCircle2, Check, LogOut, Download, Upload, Printer, Loader2, AlertTriangle, X, Menu, UserRound, ArrowLeftRight, UserPlus,
} from "lucide-react";
import { supabase, PLANNING_ID, RESERVATION_URL, modeDepuisSession } from "./supabase.js";
import {
  monthsInSeason, monthDates, monthName, buildPlanning, keyOf, pkey, uid, todayKey, frDate, loadState, emptyState, DATA_VERSION, seasonHours, deM, parseDate, dayLabel, SHIFTS, fmtH } from "./data.js";
import { Avatar } from "./ui.jsx";
import Planning from "./pages/Planning.jsx";
import Equipe from "./pages/Equipe.jsx";
import Couverture from "./pages/Couverture.jsx";
import Heures from "./pages/Heures.jsx";
import Demandes from "./pages/Demandes.jsx";
import Evenements from "./pages/Evenements.jsx";
import Export from "./pages/Export.jsx";
import Badges, { badgeStatus } from "./pages/Badges.jsx";
import Historique from "./pages/Historique.jsx";
import Agent from "./pages/Agent.jsx";
import Lecture from "./pages/Lecture.jsx";
import Recrutement from "./pages/Recrutement.jsx";
import Profile from "./pages/Profile.jsx";

const BASE = import.meta.env.BASE_URL;
const clone = (x) => JSON.parse(JSON.stringify(x));
const PROFILES_KEY = "hp-profiles";

// Ligne de la table planning_demandes → demande au format utilisé par l'interface
const demandeDepuisLigne = (l) => ({
  id: l.id, status: l.statut, createdAt: Date.parse(l.created_at), monthKey: String(l.date).slice(0, 7), reply: l.reponse || "",
  type: l.type, from: l.de_pkey, target: l.cible_pkey, date: String(l.date), reason: l.motif || "",
});
const allerA = (page) => { window.location.href = RESERVATION_URL + page; };

export default function App() {
  /* ---------- Connexion : session Supabase partagée avec le site Réservation ---------- */
  // undefined = vérification en cours ; ensuite { id, uid, email, name, mode, pkey }
  const [session, setSession] = useState(undefined);
  useEffect(() => {
    const appliquer = (s) => {
      const m = modeDepuisSession(s);
      if (!s) { allerA("login.html"); return; }                                   // pas connecté : connexion commune
      if (!m) { allerA(s.user?.app_metadata?.role === "user" ? "usager.html" : "login.html"); return; } // usager : son espace
      const meta = s.user.user_metadata || {};
      const name = [meta.prenom || meta.first_name, meta.nom || meta.last_name].filter(Boolean).join(" ") || s.user.email;
      setSession((old) => (old && old.uid === s.user.id && old.mode === m ? old
        : { id: s.user.email, uid: s.user.id, email: s.user.email, name, mode: m, pkey: s.user.app_metadata.pkey || null }));
    };
    supabase.auth.getSession().then(({ data }) => appliquer(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => { if (evt === "SIGNED_OUT" || evt === "TOKEN_REFRESHED" || evt === "USER_UPDATED") appliquer(s); });
    return () => sub.subscription.unsubscribe();
  }, []);
  const mode = session?.mode;
  const deconnexion = async () => { try { await supabase.auth.signOut(); } finally { allerA("login.html"); } };

  /* ---------- Données (une seule ligne Supabase, comme l'ancien site) ---------- */
  const [db, setDb] = useState(null);       // état complet de la saison
  const [legacy, setLegacy] = useState(null); // données de l'ancien site, conservées telles quelles
  const [loadError, setLoadError] = useState(false);
  const [save, setSave] = useState({ s: "idle", at: null });
  const [conflict, setConflict] = useState(false); // les données ont changé ailleurs : on n'écrase rien

  // Version enregistrée que cet onglet a chargée (ou écrite en dernier)
  const version = useRef(null);
  const firstSave = useRef(true);
  const sameVersion = (a, b) => (a && b ? Date.parse(a) === Date.parse(b) : a === b);
  const fetchState = useCallback((initial) => supabase.from("planning_state").select("data, updated_at").eq("id", PLANNING_ID).maybeSingle()
    .then(({ data, error }) => {
      if (error) throw error;
      const raw = data?.data || null;
      if (raw && raw.version !== DATA_VERSION) setLegacy(raw);
      else if (raw?.legacyV1) setLegacy(raw.legacyV1);
      version.current = data?.updated_at || null;
      firstSave.current = true; // des données fraîches ne se réenregistrent pas
      setConflict(false); setSave({ s: "idle", at: null });
      setDb(loadState(raw));
    })
    .catch(() => { if (initial) { setLoadError(true); setDb(emptyState()); } }), []);
  // Chargement une fois la session vérifiée (la base refuse la lecture sans connexion)
  useEffect(() => { if (session) fetchState(true); }, [session?.uid, fetchState]);

  // Modifications locales pas encore enregistrées (attente de 2,5 s) ou enregistrement en cours
  const unsaved = useRef(false), inflight = useRef(false);
  const busy = () => unsaved.current || inflight.current;

  // Un autre ordinateur a enregistré : on recharge si rien n'est en cours ici (sinon l'enregistrement le signalera)
  const onRemote = useCallback((updatedAt) => {
    if (sameVersion(updatedAt, version.current) || busy()) return;
    fetchState(false);
  }, [fetchState]);

  // Synchronisation en direct (Supabase Realtime) + contrôle en revenant sur l'onglet
  useEffect(() => {
    if (loadError || !session) return;
    const channel = supabase.channel(`planning-${PLANNING_ID}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "planning_state", filter: `id=eq.${PLANNING_ID}` }, (msg) => onRemote(msg.new?.updated_at))
      .subscribe();
    const onShow = async () => {
      if (document.visibilityState !== "visible" || busy()) return;
      const { data } = await supabase.from("planning_state").select("updated_at").eq("id", PLANNING_ID).maybeSingle();
      if (data) onRemote(data.updated_at);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => { document.removeEventListener("visibilitychange", onShow); supabase.removeChannel(channel); };
  }, [onRemote, loadError, session?.uid]);

  // Enregistrement automatique 2,5 s après la dernière modification. La base n'écrit que si personne
  // n'a enregistré entre-temps (fonction save_planning) : deux ordinateurs ne peuvent pas s'écraser.
  useEffect(() => {
    if (!db || loadError || conflict || mode !== "admin") return; // seul le responsable administratif enregistre
    if (firstSave.current) { firstSave.current = false; return; }
    setSave({ s: "saving" }); unsaved.current = true;
    const t = setTimeout(async () => {
      unsaved.current = false; inflight.current = true;
      // Les comptes (Supabase Auth) et les demandes (table planning_demandes) ne sont plus dans le planning
      const { accounts: _comptes, requests: _demandes, ...reste } = db;
      const payload = { ...reste, version: DATA_VERSION, ...(legacy ? { legacyV1: legacy } : {}) };
      const { data: stamp, error } = await supabase.rpc("save_planning", { p_id: PLANNING_ID, p_expected: version.current, p_data: payload });
      inflight.current = false;
      if (error) { setSave({ s: "error" }); return; }
      if (!stamp) { setConflict(true); setSave({ s: "error" }); return; } // quelqu'un a enregistré entre-temps
      version.current = stamp;
      setSave({ s: "saved", at: new Date() });
    }, 2500);
    return () => { clearTimeout(t); unsaved.current = false; };
  }, [db, legacy, loadError, conflict, mode]);

  // Modifie une partie de l'état (valeur ou fonction)
  const upd = useCallback((key) => (v) => setDb((d) => ({ ...d, [key]: typeof v === "function" ? v(d[key]) : v })), []);
  const setSeason = upd("season"), setMonthTeams = upd("monthTeams"), setPlans = upd("plans"), setArchives = upd("archives");
  const setHappenings = upd("happenings"), setDayNotes = upd("dayNotes"), setBadges = upd("badges");

  /* ---------- Demandes des agents : table planning_demandes (hors du bloc JSON) ---------- */
  const [requests, setRequestsList] = useState([]);
  const fetchRequests = useCallback(() => supabase.from("planning_demandes").select("*").order("created_at", { ascending: false })
    .then(({ data, error }) => { if (!error && data) setRequestsList(data.map(demandeDepuisLigne)); }), []);
  useEffect(() => {
    if (!session) return;
    fetchRequests();
    const ch = supabase.channel("planning-demandes")
      .on("postgres_changes", { event: "*", schema: "public", table: "planning_demandes" }, () => fetchRequests())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.uid, fetchRequests]);
  // Reprise : les demandes encore rangées dans le bloc JSON (ancien planning, ou fichier importé)
  // sont copiées une fois dans la table, puis retirées du bloc
  const repriseEnCours = useRef(false);
  useEffect(() => {
    if (mode !== "admin" || !db || repriseEnCours.current || !(db.requests || []).length) return;
    const lignes = db.requests.filter((r) => r.from && r.date && (r.type === "swap" || r.type === "leave")).map((r) => ({
      de_pkey: r.from, type: r.type, cible_pkey: r.target || null, date: r.date, motif: r.reason || "",
      statut: ["pending", "approved", "rejected"].includes(r.status) ? r.status : "pending", reponse: r.reply || "",
      ...(r.createdAt ? { created_at: new Date(r.createdAt).toISOString() } : {}),
    }));
    repriseEnCours.current = true;
    (lignes.length ? supabase.from("planning_demandes").insert(lignes) : Promise.resolve({ error: null })).then(({ error }) => {
      repriseEnCours.current = false;
      if (error) return; // on réessaiera au prochain chargement
      setDb((d) => ({ ...d, requests: [] }));
      fetchRequests();
    });
  }, [mode, db, fetchRequests]);

  /* ---------- Interface ---------- */
  // Raccourci depuis l'écran de choix du site Réservation : ?page=demandes ouvre directement la page
  const [page, setPage] = useState(() => {
    const demandee = new URLSearchParams(window.location.search).get("page");
    const pages = ["recrutement", "equipe", "planning", "couverture", "heures", "demandes", "evenements", "export", "badges", "historique"];
    if (demandee) window.history.replaceState(null, "", window.location.pathname);
    return pages.includes(demandee) ? demandee : "planning";
  });
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [profiles, setProfiles] = useState(() => { try { return JSON.parse(localStorage.getItem(PROFILES_KEY) || "{}"); } catch { return {}; } });
  const [profileOpen, setProfileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false); // téléphone : panneau « Plus »
  const [sel, setSel] = useState(null);
  const [covDay, setCovDay] = useState(0);
  const [confirmValidate, setConfirmValidate] = useState(false);
  const [toast, setToast] = useState(null);

  const season = db?.season;
  const months = useMemo(() => (season ? monthsInSeason(season.open, season.close) : []), [season?.open, season?.close]);

  // Chaque nouveau mois de la saison reprend l'équipe du mois précédent (comme l'ancien site)
  useEffect(() => {
    if (!db || !months.length) return;
    const missing = months.filter((m) => !db.monthTeams[m]);
    if (!missing.length) return;
    setMonthTeams((mt) => {
      const next = { ...mt };
      months.forEach((m, i) => { if (!next[m]) next[m] = i > 0 && next[months[i - 1]] ? next[months[i - 1]].map((a) => ({ ...a, id: uid() })) : []; });
      return next;
    });
  }, [db, months, setMonthTeams]);

  // Profil : reprend aussi les champs de l'ancien site (photoUrl, darkMode)
  const rawProfile = (session && profiles[session.id]) || {};
  const profile = { ...rawProfile, photo: rawProfile.photo ?? rawProfile.photoUrl ?? "", dark: rawProfile.dark ?? rawProfile.darkMode ?? false };
  useEffect(() => { document.documentElement.dataset.theme = profile.dark ? "dark" : "light"; }, [profile.dark]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 5500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { try { localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles)); } catch { /* stockage indisponible */ } }, [profiles]);

  if (!db) return <div className="loading"><Loader2 size={26} className="spin" /><p>Chargement du planning…</p></div>;

  // Mois ouvert par défaut : le mois en cours ; hors saison, le dernier mois planifié (ou le premier avant la saison)
  const cur = todayKey().slice(0, 7);
  const fallback = cur > months[months.length - 1] ? [...months].reverse().find((m) => db.plans[m] || db.archives.some((a) => a.mk === m)) || months[months.length - 1] : months[0];
  const mk = months.includes(month) ? month : months.includes(cur) ? cur : fallback;
  const mName = monthName(mk);
  const dates = monthDates(mk, season.open, season.close);
  const team = db.monthTeams[mk] || [];
  const archived = db.archives.find((a) => a.mk === mk);
  const rawPlan = archived ? archived.snapshot : db.plans[mk] || null;
  // Grille complète pour l'affichage : une personne ajoutée après la génération apparaît au repos
  const plan = rawPlan && team.some((a) => rawPlan[a.id]) ? Object.fromEntries(team.map((a) => [a.id, Object.fromEntries(dates.map((d) => { const k = keyOf(d); return [k, rawPlan[a.id]?.[k] || { type: "R", ot: 0 }]; }))])) : null;
  const pending = requests.filter((r) => r.status === "pending");
  const say = (msg, undo) => setToast({ msg, undo });

  const setTeam = (u) => setMonthTeams((p) => ({ ...p, [mk]: typeof u === "function" ? u(p[mk] || []) : u }));
  const updPlan = (fn) => {
    if (archived) setArchives((as) => as.map((a) => (a.mk === mk ? { ...a, snapshot: fn(a.snapshot) } : a)));
    else setPlans((p) => ({ ...p, [mk]: fn(p[mk] || {}) }));
  };
  // Journal d'un mois validé : toute modification après validation y est notée
  const logArchive = (m, text) => setArchives((as) => as.map((a) => (a.mk === m ? { ...a, log: [...(a.log || []), { at: Date.now(), text }] } : a)));
  const nameOf = (id) => { const a = team.find((x) => x.id === id); return a ? `${a.first} ${a.last.toUpperCase()}` : "?"; };
  const setCell = (id, dk, patch) => {
    if (archived) {
      const old = plan?.[id]?.[dk] || { type: "R", ot: 0 }, day = dayLabel(parseDate(dk));
      if (patch.type && patch.type !== old.type) logArchive(mk, `${nameOf(id)}, ${day} : ${SHIFTS[old.type].label} → ${SHIFTS[patch.type].label} (modification manuelle)`);
      else if (patch.ot !== undefined && Math.abs((patch.ot || 0) - (old.ot || 0)) > 0.001) logArchive(mk, `${nameOf(id)}, ${day} : heures sup ${fmtH(old.ot || 0)} → ${fmtH(patch.ot || 0)}`);
    }
    setCellRaw(id, dk, patch);
  };
  const setCellRaw = (id, dk, patch) => updPlan((pl) => ({ ...pl, [id]: { ...(pl[id] || {}), [dk]: { type: "R", ot: 0, ...(pl[id]?.[dk] || {}), ...patch } } }));
  const swapCells = (aId, bId, dk) => {
    const A = plan[aId][dk], B = plan[bId][dk];
    const n = (id) => team.find((x) => x.id === id).first;
    updPlan((pl) => ({ ...pl, [aId]: { ...pl[aId], [dk]: { ...A, type: B.type, tag: null } }, [bId]: { ...pl[bId], [dk]: { ...B, type: A.type, tag: null } } }));
    if (archived) logArchive(mk, `${nameOf(aId)} (${SHIFTS[A.type].label}) et ${nameOf(bId)} (${SHIFTS[B.type].label}) permutés, ${dayLabel(parseDate(dk))}`);
    say(`${n(aId)} et ${n(bId)} permutés le ${Number(dk.slice(8))}.`, () => updPlan((pl) => ({ ...pl, [aId]: { ...pl[aId], [dk]: A }, [bId]: { ...pl[bId], [dk]: B } })));
  };
  // Heures déjà faites avant le mois m, par fiche de l'équipe du mois (pour équilibrer la génération)
  const priorFor = (m, t, plansNow) => {
    const cum = seasonHours(months.slice(0, months.indexOf(m)), { archives: db.archives, plans: plansNow, monthTeams: db.monthTeams, season });
    return Object.fromEntries(t.map((a) => [a.id, cum[pkey(a)] || 0]));
  };
  const generate = () => {
    if (archived) { say(`${mName} est validé : il n’est plus régénérable.`); return; }
    if (!team.length) { say(`L’équipe ${deM(mName)} est vide : ajoutez des personnes dans Équipe.`); setPage("equipe"); return; }
    const before = db.plans[mk];
    setPlans((p) => ({ ...p, [mk]: buildPlanning(team, dates, season.minHalf, null, priorFor(mk, team, db.plans)) }));
    setSel(null); setPage("planning");
    say(`Planning ${deM(mName)} généré : ${dates.length} jours, ${team.length} personnes.`, before ? () => setPlans((p) => ({ ...p, [mk]: before })) : null);
  };
  const generateAll = () => {
    const before = db.plans;
    const next = { ...db.plans };
    // Mois après mois : chaque mois tient compte des heures des mois précédents tout juste générés
    months.forEach((m) => { const t = db.monthTeams[m] || []; if (!db.archives.some((a) => a.mk === m) && t.length) next[m] = buildPlanning(t, monthDates(m, season.open, season.close), season.minHalf, null, priorFor(m, t, next)); });
    setPlans(next); setPage("planning");
    say("Toute la saison a été générée. Les mois validés sont conservés.", () => setPlans(before));
  };
  const validate = () => {
    setArchives((as) => [...as.filter((a) => a.mk !== mk), { mk, validatedAt: frDate(todayKey()), snapshot: clone(db.plans[mk]), team: clone(team.filter((a) => db.plans[mk]?.[a.id])), log: [] }]);
    setConfirmValidate(false);
    say(`${mName} validé : archivé et publié dans l’espace des agents.`);
  };
  // Une demande désigne des personnes (identité stable) : on retrouve leur fiche dans l'équipe du mois concerné
  const idIn = (m, key) => (db.monthTeams[m] || []).find((a) => pkey(a) === key)?.id;
  const decide = (r, ok, reply = "") => {
    if (ok) {
      const aId = idIn(r.monthKey, r.from), bId = r.target ? idIn(r.monthKey, r.target) : null;
      const apply = (pl) => {
        if (!pl || !aId || !pl[aId]) return pl;
        if (r.type === "leave") return { ...pl, [aId]: { ...pl[aId], [r.date]: { type: "IN", ot: 0 } } };
        const A = pl[aId][r.date], B = bId && pl[bId]?.[r.date];
        if (!A || !B) return pl;
        return { ...pl, [aId]: { ...pl[aId], [r.date]: { ...A, type: B.type, tag: null } }, [bId]: { ...pl[bId], [r.date]: { ...B, type: A.type, tag: null } } };
      };
      setPlans((p) => (p[r.monthKey] ? { ...p, [r.monthKey]: apply(p[r.monthKey]) } : p));
      const who = (key) => { const p = (db.monthTeams[r.monthKey] || []).find((a) => pkey(a) === key); return p ? `${p.first} ${p.last.toUpperCase()}` : key; };
      const arcPl = db.archives.find((a) => a.mk === r.monthKey)?.snapshot, A = arcPl?.[aId]?.[r.date], B = bId && arcPl?.[bId]?.[r.date];
      const text = r.type === "leave"
        ? `Congé accepté : ${who(r.from)}, ${dayLabel(parseDate(r.date))}${A ? ` (${SHIFTS[A.type].label} → Indisponible)` : ""}${r.reason ? `. Motif : « ${r.reason} »` : ""}`
        : `Échange accepté : ${who(r.from)}${A ? ` (${SHIFTS[A.type].label})` : ""} ↔ ${who(r.target)}${B ? ` (${SHIFTS[B.type].label})` : ""}, ${dayLabel(parseDate(r.date))}${r.reason ? `. Motif : « ${r.reason} »` : ""}`;
      setArchives((as) => as.map((a) => (a.mk === r.monthKey ? { ...a, snapshot: apply(a.snapshot), log: [...(a.log || []), { at: Date.now(), text: text + (reply ? `. Réponse : « ${reply} »` : "") }] } : a)));
    }
    setRequestsList((l) => l.map((x) => (x.id === r.id ? { ...x, status: ok ? "approved" : "rejected", reply } : x)));
    supabase.from("planning_demandes").update({ statut: ok ? "approved" : "rejected", reponse: reply }).eq("id", r.id)
      .then(({ error }) => { if (error) { say("La réponse n’a pas pu être enregistrée : vérifiez la connexion internet."); fetchRequests(); } });
    say(`Demande ${ok ? "acceptée et appliquée au planning" : "refusée"}. L’agent voit la réponse dans son espace.`);
  };
  const submit = (req) => {
    supabase.from("planning_demandes").insert({ de_pkey: req.from, type: req.type, cible_pkey: req.target || null, date: req.date, motif: req.reason || "" })
      .then(({ error }) => {
        if (error) { say("La demande n’a pas pu être envoyée. Vérifiez la connexion internet, puis réessayez."); return; }
        fetchRequests();
        say("Demande envoyée. La réponse apparaîtra dans « Mes demandes ».");
      });
  };
  const removeRequest = (r) => {
    setRequestsList((l) => l.filter((x) => x.id !== r.id));
    supabase.from("planning_demandes").delete().eq("id", r.id)
      .then(({ error }) => { if (error) { say("Suppression impossible : vérifiez la connexion internet."); fetchRequests(); } });
  };
  const removeDoneRequests = () => {
    setRequestsList((l) => l.filter((x) => x.status === "pending"));
    supabase.from("planning_demandes").delete().neq("statut", "pending")
      .then(({ error }) => { if (error) { say("Suppression impossible : vérifiez la connexion internet."); fetchRequests(); } });
  };
  const copyPrev = () => {
    const i = months.indexOf(mk);
    if (i <= 0) return;
    const before = team;
    setTeam((db.monthTeams[months[i - 1]] || []).map((a) => ({ ...a, id: uid() })));
    say("Équipe du mois précédent reprise.", () => setTeam(before));
  };
  const exportJSON = () => {
    const blob = new Blob([JSON.stringify({ ...db, version: DATA_VERSION, exportedAt: new Date().toISOString() }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `planning-saison_${todayKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say("Sauvegarde téléchargée.");
  };
  const importJSON = (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    f.text().then((t) => {
      try {
        const raw = JSON.parse(t);
        // Seuls deux formats sont reconnus : les sauvegardes de ce site (version 2) et celles de l'ancien site
        const isV2 = raw?.version === DATA_VERSION && raw.monthTeams && raw.season;
        const isV1 = raw && !raw.version && raw.seasonOpen && raw.assignments && raw.monthTeams;
        if (!isV2 && !isV1) { say("Fichier refusé : ce n’est pas une sauvegarde du site Planning (un fichier du prototype, par exemple). Rien n’a été modifié."); return; }
        const next = loadState(raw);
        const lost = db.archives.filter((a) => !next.archives.some((b) => b.mk === a.mk));
        const ok = window.confirm(`Remplacer toutes les données du site par ce fichier ?\n\n` +
          `Fichier : saison ${next.season.open.slice(0, 4)}, ${Object.values(next.monthTeams).reduce((s, x) => s + x.length, 0)} fiches d’équipe, ${next.archives.length} mois validé(s).\n` +
          `Les comptes du fichier sont ignorés : les connexions passent désormais par le site Réservation.\n` +
          `Une copie des données actuelles va d’abord être téléchargée.` + (lost.length ? `\nLes ${lost.length} mois validés absents du fichier seront conservés.` : ""));
        if (!ok) return;
        exportJSON();
        const before = db;
        setDb({ ...next, archives: [...next.archives, ...lost] }); // un mois validé n'est jamais perdu par un import
        say("Saison importée. Une copie des données d’avant a été téléchargée.", () => setDb(before));
      } catch { say("Fichier illisible : ce n’est pas une sauvegarde de planning."); }
    });
  };
  // Mot de passe du compte Supabase (le même que pour le site Réservation)
  const changePassword = async (cur, next) => {
    const { error: e1 } = await supabase.auth.signInWithPassword({ email: session.email, password: cur });
    if (e1) return "Mot de passe actuel incorrect.";
    const { error: e2 } = await supabase.auth.updateUser({ password: next });
    return e2 ? `Le mot de passe n’a pas pu être changé : ${e2.message}` : null;
  };
  // Toutes les personnes de la saison, une fois chacune (la plus récente fiche fait foi)
  const allPeople = (() => { const m = new Map(); months.forEach((mm) => (db.monthTeams[mm] || []).forEach((p) => p.first && m.set(pkey(p), p))); return [...m.values()]; })();

  const isAdmin = mode === "admin";
  const status = (m) => (db.archives.some((a) => a.mk === m) ? "ok" : db.plans[m] && (db.monthTeams[m] || []).some((a) => db.plans[m][a.id]) ? "draft" : "empty");
  const lowCount = plan ? dates.reduce((s, d) => { const k = keyOf(d); let m = 0, am = 0; team.forEach((a) => { const t = plan[a.id]?.[k]?.type; if (t === "M" || t === "CP") m++; if (t === "AM" || t === "CP") am++; }); return s + (m < season.minHalf) + (am < season.minHalf); }, 0) : 0;
  const badgeTodo = team.filter((a) => badgeStatus(a, db.badges) !== "ok").length;

  const NAV = [
    ["Préparer", [["recrutement", "Recrutement", UserPlus], ["equipe", "Équipe", Users, team.length], ["planning", "Planning", LayoutGrid, lowCount ? { warn: `${lowCount} alerte${lowCount > 1 ? "s" : ""}` } : null]]],
    ["Contrôler", [["couverture", "Couverture", Activity], ["heures", "Heures", Clock]]],
    ["Communiquer", [["demandes", "Demandes", Inbox, pending.length ? { count: pending.length } : null], ["evenements", "Événements", CalendarDays], ["export", "Export", FileDown], ["badges", "Badges", IdCard, badgeTodo ? `${badgeTodo} à faire` : null]]],
    ["Gérer", [["historique", "Historique", Archive]]],
  ];
  const ctx = {
    team, setTeam, plan, plans: db.plans, dates, mk, mName, months, season, setSeason, sel, setSel, setCell, swapCells,
    dayNotes: db.dayNotes, setDayNotes, happenings: db.happenings, setHappenings, requests, removeRequest, removeDoneRequests, pending, decide, setPage,
    generate, generateAll, archived, archives: db.archives, validate: () => setConfirmValidate(true), copyPrev,
    allPeople, monthTeams: db.monthTeams, setMonthTeams, badges: db.badges, setBadges,
    covDay, setCovDay, exportJSON, importJSON, say, today: todayKey(), openMonth: (m) => { setMonth(m); setPage("planning"); },
  };
  const Page = { equipe: Equipe, planning: Planning, couverture: Couverture, heures: Heures, demandes: Demandes, evenements: Evenements, export: Export, badges: Badges, historique: Historique, recrutement: Recrutement }[page];
  const moi = mode === "agent" ? team.find((a) => pkey(a) === session.pkey) || Object.values(db.monthTeams).flat().find((a) => pkey(a) === session.pkey) : null;
  const nomAffiche = moi ? `${moi.first} ${(moi.last || "").toUpperCase()}`.trim() : session.name;
  const me = { id: session.id, name: nomAffiche, first: nomAffiche.split(" ")[0], last: nomAffiche.split(" ").slice(1).join(" ") };
  const saveLabel = save.s === "saving" ? <><Loader2 size={15} className="spin" />Enregistrement…</>
    : save.s === "error" ? <><AlertTriangle size={15} />Erreur d’enregistrement</>
      : loadError ? <><AlertTriangle size={15} />Hors ligne : rien n’est enregistré</>
        : <><CheckCircle2 size={15} className="i" />{save.at ? `Enregistré à ${save.at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "Tout est enregistré"}</>;

  return (
    <div className={`shell${isAdmin ? "" : " agent-shell"}`}>
      {isAdmin && (
        <aside className="side" aria-label="Navigation">
          <div className="side-brand">
            <img className="logo" src={`${BASE}logo.svg`} alt="Handiplage Planning" />
            <div className="side-sub">CCAS Antibes · saison {season.open.slice(0, 4)}</div>
          </div>
          <nav className="nav">
            {NAV.map(([g, items]) => (
              <div className="nav-group" key={g}>
                <p>{g}</p>
                {items.map(([id, label, Icon, extra]) => (
                  <button key={id} className="nav-item" aria-current={page === id ? "page" : undefined} onClick={() => { setPage(id); setSel(null); }}>
                    <Icon size={18} strokeWidth={1.9} />{label}
                    {extra != null && (typeof extra === "object" ? (extra.count ? <span className="nav-count">{extra.count}</span> : <span className="nav-hint warn">{extra.warn}</span>) : <span className="nav-hint">{extra}</span>)}
                  </button>
                ))}
              </div>
            ))}
            <div className="nav-group">
              <p>Données</p>
              <button className="nav-item" onClick={exportJSON}><Download size={18} strokeWidth={1.9} />Sauvegarder (.json)</button>
              <label className="nav-item"><Upload size={18} strokeWidth={1.9} />Importer…<input type="file" accept="application/json" hidden onChange={importJSON} /></label>
              <button className="nav-item" onClick={() => setPage("export")}><Printer size={18} strokeWidth={1.9} />Imprimer</button>
              <a className="nav-item" href={`${RESERVATION_URL}choix.html`}><ArrowLeftRight size={18} strokeWidth={1.9} />Changer d’espace</a>
            </div>
          </nav>
          <div className="side-foot">
            <button className="profile-btn" onClick={() => setProfileOpen(true)} aria-label="Mon profil">
              <Avatar a={me} size={32} photo={profile.photo} /><span className="who">{nomAffiche}<span>Mon profil</span></span>
            </button>
            <button className="icon-btn" title="Se déconnecter" aria-label="Se déconnecter" onClick={deconnexion}><LogOut size={17} /></button>
          </div>
        </aside>
      )}

      <div className="main">
        <header className="topbar">
          {!isAdmin && <div className="side-brand compact"><img className="logo" src={`${BASE}logo.svg`} alt="Handiplage Planning" /></div>}
          {isAdmin && <div className="side-brand compact m-only"><img className="logo" src={`${BASE}logo-light.svg`} alt="Handiplage Planning" /></div>}
          <div className="months" role="group" aria-label="Mois de la saison">
            {months.map((m) => (
              <button key={m} className="month" aria-pressed={m === mk} onClick={() => { setMonth(m); setSel(null); setConfirmValidate(false); setCovDay(0); }}>
                <strong>{monthName(m)}</strong>
                <span><i className={`mdot ${status(m)}`} />{isAdmin ? (status(m) === "ok" ? "validé" : status(m) === "draft" ? "brouillon" : "à générer") : status(m) === "ok" ? "publié" : status(m) === "draft" ? "provisoire" : "à venir"} · {monthDates(m, season.open, season.close).length} j</span>
              </button>
            ))}
          </div>
          <div className="top-spacer" />
          {isAdmin && <span className={`save ${save.s}${loadError ? " error" : ""}`} role="status">{saveLabel}</span>}
          {!isAdmin && loadError && <span className="save error" role="status"><AlertTriangle size={15} />Hors ligne : planning indisponible</span>}
          {isAdmin && (archived
            ? <span className="chip ok lg"><CheckCircle2 size={15} />Validé le {archived.validatedAt}</span>
            : !plan ? <button className="btn btn-primary" onClick={generate}><Wand2 size={17} />Générer {mName.toLowerCase()}</button>
              : confirmValidate ? (
                <span className="confirm" role="group" aria-label="Confirmer la validation">
                  <span>Archiver et publier {mName.toLowerCase()} ?</span>
                  <button className="btn btn-primary btn-sm" onClick={validate}><Check size={15} />Valider</button>
                  <button className="icon-btn" aria-label="Annuler" onClick={() => setConfirmValidate(false)}><X size={16} /></button>
                </span>
              ) : <button className="btn btn-primary" onClick={() => setConfirmValidate(true)}><CheckCircle2 size={17} />Valider {mName.toLowerCase()}</button>)}
          {!isAdmin && <>
            {mode === "lecture" && <a className="btn btn-ghost btn-sm" href={`${RESERVATION_URL}choix.html`}><ArrowLeftRight size={15} /><span>Changer d’espace</span></a>}
            <button className="profile-btn light" onClick={() => setProfileOpen(true)} aria-label="Mon profil"><Avatar a={me} size={32} photo={profile.photo} /><span className="who">{nomAffiche}<span>Mon profil</span></span></button>
            <button className="btn btn-ghost btn-sm quit" onClick={deconnexion} aria-label="Se déconnecter"><LogOut size={15} /><span>Quitter</span></button>
          </>}
        </header>

        {conflict && (
          <div className="conflict-bar" role="alert">
            <AlertTriangle size={17} />
            <span>Les données ont été modifiées depuis un autre onglet ou appareil. Pour ne rien écraser, vos dernières modifications ici n’ont pas été enregistrées.</span>
            <button className="btn btn-primary btn-sm" onClick={() => fetchState(false)}>Recharger les données à jour</button>
          </div>
        )}
        <main className="page">
          {isAdmin ? <Page {...ctx} />
            : mode === "lecture" ? <Lecture {...{ team, plan, dates, mk, mName, season, dayNotes: db.dayNotes, happenings: db.happenings, today: todayKey(), monthStatus: status(mk) }} />
            : <Agent me={team.find((a) => pkey(a) === session.pkey)} {...{ team, plan, dates, mName, happenings: db.happenings, requests, submit, archives: db.archives, monthTeams: db.monthTeams, today: todayKey(), months, mk, setMonth, monthStatus: (m) => (status(m) === "ok" ? "publié" : status(m) === "draft" ? "provisoire" : "à venir") }} />}
        </main>
      </div>

      {isAdmin && (() => {
        // Téléphone : les 4 écrans du quotidien à portée du pouce, le reste dans « Plus »
        const MAIN = ["planning", "equipe", "demandes", "heures"];
        const all = NAV.flatMap(([, items]) => items), byId = Object.fromEntries(all.map((x) => [x[0], x]));
        const go = (id) => { setPage(id); setSel(null); setMoreOpen(false); window.scrollTo(0, 0); };
        const inMore = !MAIN.includes(page);
        return (
          <>
            <nav className="tabbar" aria-label="Navigation principale">
              {MAIN.map((id) => {
                const [, label, Icon, extra] = byId[id];
                const dot = extra && typeof extra === "object" ? (extra.count || (extra.warn ? "!" : null)) : null;
                return (
                  <button key={id} aria-current={page === id && !moreOpen ? "page" : undefined} onClick={() => go(id)}>
                    <Icon size={21} strokeWidth={1.9} />{label}
                    {dot != null && <i className={`tab-dot${extra.warn ? " warn" : ""}`}>{dot}</i>}
                  </button>
                );
              })}
              <button aria-current={inMore || moreOpen ? "page" : undefined} aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
                <Menu size={21} strokeWidth={1.9} />{inMore && !moreOpen ? byId[page]?.[1] || "Plus" : "Plus"}
              </button>
            </nav>
            {moreOpen && (
              <div className="more-wrap" onClick={() => setMoreOpen(false)}>
                <div className="more-sheet" role="dialog" aria-label="Plus" onClick={(e) => e.stopPropagation()}>
                  <div className="more-grip" aria-hidden="true" />
                  <div className="more-grid">
                    {all.filter(([id]) => !MAIN.includes(id)).map(([id, label, Icon, extra]) => (
                      <button key={id} className="more-tile" aria-current={page === id ? "page" : undefined} onClick={() => go(id)}>
                        <Icon size={22} strokeWidth={1.8} /><b>{label}</b>
                        {extra != null && typeof extra !== "object" && <span>{extra}</span>}
                      </button>
                    ))}
                  </div>
                  <div className="more-list">
                    <button onClick={() => { setMoreOpen(false); exportJSON(); }}><Download size={18} />Sauvegarder (.json)</button>
                    <label><Upload size={18} />Importer…<input type="file" accept="application/json" hidden onChange={(e) => { setMoreOpen(false); importJSON(e); }} /></label>
                    <a href={`${RESERVATION_URL}choix.html`}><ArrowLeftRight size={18} />Changer d’espace</a>
                    <button onClick={() => { setMoreOpen(false); setProfileOpen(true); }}><UserRound size={18} />Mon profil<span className="muted">{nomAffiche}</span></button>
                    <button className="danger" onClick={() => { setMoreOpen(false); deconnexion(); }}><LogOut size={18} />Se déconnecter</button>
                  </div>
                  <p className="more-foot">CCAS Antibes · saison {season.open.slice(0, 4)}</p>
                </div>
              </div>
            )}
          </>
        );
      })()}
      {profileOpen && <Profile session={{ ...session, name: nomAffiche }} profile={profile} setProfile={(p) => setProfiles({ ...profiles, [session.id]: p })} changePassword={changePassword} onClose={() => setProfileOpen(false)} />}
      {toast && <div className="toast" role="status"><Check size={17} />{toast.msg}{toast.undo && <button onClick={() => { toast.undo(); setToast(null); }}>Annuler</button>}</div>}
    </div>
  );
}

