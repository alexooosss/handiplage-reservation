import React, { useMemo, useState, useEffect, useRef, useCallback } from "react";
import {
  Users, LayoutGrid, Activity, Clock, Inbox, CalendarDays, FileDown, IdCard, Archive,
  Wand2, CheckCircle2, Check, LogOut, Contact, Loader2, AlertTriangle, X, Menu, UserRound, ArrowLeftRight, UserPlus, Settings, Send, Lock, ListChecks, LifeBuoy, Sun,
} from "lucide-react";
import { supabase, PLANNING_ID, RESERVATION_URL, modeDepuisSession, droitsDe, pagePermise, ESPACE, ESPACE_TEST, changerEspace } from "./supabase.js";
import {
  monthsInSeason, monthDates, monthName, buildPlanning, keyOf, pkey, uid, todayKey, frDate, loadState, emptyState, DATA_VERSION, seasonHours, deM, parseDate, dayLabel, SHIFTS, fmtH,
  monthState, STATE_LABEL, monthEnded, publicFrom, fromPublic, merge3, findPerson, seasonYear,
  resoudreConditions, verifierConditions, conditionDepuisSouhait, conditionsDuMois, fixSeason,
  regles, definirAbsences, cellulesParPersonne, changementsPublies, OT_ADD, simulationTest, suiteAvant,
  installerGrilles, installerGrillesTest, figerHoraires, horairesDuMois, minDuJour, accord, WORK } from "./data.js";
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
import Trombinoscope, { AvatarCompte, IconeProfil } from "./pages/Trombinoscope.jsx";
import Reglages from "./pages/Reglages.jsx";
import Renforts from "./pages/Renforts.jsx";
import Aujourdhui from "./pages/Aujourdhui.jsx";
import Conditions from "./pages/Conditions.jsx";

const BASE = import.meta.env.BASE_URL;
const clone = (x) => JSON.parse(JSON.stringify(x));
const PROFILES_KEY = "hp-profiles";

// Ligne de la table planning_demandes → demande au format utilisé par l'interface
const demandeDepuisLigne = (l) => ({
  id: l.id, status: l.statut, createdAt: Date.parse(l.created_at), monthKey: String(l.date).slice(0, 7), reply: l.reponse || "",
  type: l.type, from: l.de_pkey, target: l.cible_pkey, date: String(l.date), reason: l.motif || "",
  fromUid: l.de_uid || null, targetUid: l.cible_uid || null,
});
// Étape d'un mois → pastille de couleur des onglets de mois
const DOT = { vide: "empty", brouillon: "draft", publie: "pub", cloture: "ok" };
// Ce que voit l'équipe (handiplagistes, administratif plage)
const TEAM_LABEL = { publie: "publié", cloture: "clôturé", brouillon: "en préparation", vide: "en préparation" };
const allerA = (page) => { window.location.href = RESERVATION_URL + page; };
// Heure et date, comme sur le site Réservations (rafraîchies chaque minute)
function Horloge() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 30000); return () => clearInterval(i); }, []);
  const date = t.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return <div className="hp-heure" aria-hidden="true"><span>{t.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>{date}</div>;
}
// « Changer d'espace » : même bouton rond (quatre carrés) que sur le site Réservations
const EspaceBtn = () => (
  <a className="hp-espace" href={`${RESERVATION_URL}choix.html`} title="Changer d’espace (Réservations / Planning des équipes)">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" /></svg>
    <span className="sr-only">Changer d’espace</span>
  </a>
);

// Demandes › Avant le planning : les demandes préalables de l'équipe (page Conditions en mode « souhaits »)
const SouhaitsPage = (props) => <Conditions {...props} vue="souhaits" />;
// Onglets d'une entrée du menu regroupée (Demandes, Équipe, Planning)
function SousOnglets({ onglets, page, aller }) {
  return (
    <nav className="sous-onglets" aria-label="Sections de la page">
      {onglets.map(([id, label, n]) => (
        <button key={id} type="button" aria-current={page === id ? "page" : undefined} onClick={() => aller(id)}>
          {label}{n ? <span className="nav-count">{n}</span> : null}
        </button>
      ))}
    </nav>
  );
}

export default function App() {
  /* ---------- Connexion : session Supabase partagée avec le site Réservation ---------- */
  // undefined = vérification en cours ; ensuite { id, uid, email, name, mode, pkey }
  const [session, setSession] = useState(undefined);
  useEffect(() => {
    const appliquer = (s) => {
      const m = modeDepuisSession(s);
      if (!s) { allerA("login.html"); return; }                                   // pas connecté : connexion commune
      const r0 = s.user?.app_metadata?.role;
      if (!m) { allerA(r0 === "user" ? "usager.html" : r0 === "staff" ? "index.html" : "login.html"); return; } // usager : son espace ; compte commun : Réservations
      const doitEtreTest = m === "agent" ? !!s.user.app_metadata?.test : m === "lecture" ? false : ESPACE_TEST;
      if (doitEtreTest !== ESPACE_TEST) { changerEspace(doitEtreTest); return; }
      const meta = s.user.user_metadata || {};
      const name = [meta.prenom || meta.first_name, meta.nom || meta.last_name].filter(Boolean).join(" ") || s.user.email;
      setSession((old) => (old && old.uid === s.user.id && old.mode === m ? old
        : { id: s.user.email, uid: s.user.id, email: s.user.email, name, mode: m, pkey: s.user.app_metadata.pkey || null, droits: droitsDe(s) }));
    };
    supabase.auth.getSession().then(({ data }) => appliquer(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => { if (evt === "SIGNED_OUT" || evt === "TOKEN_REFRESHED" || evt === "USER_UPDATED") appliquer(s); });
    return () => sub.subscription.unsubscribe();
  }, []);
  // Animation d'ouverture, une fois la session vérifiée (une fois par session du navigateur)
  const connecte = !!session;
  useEffect(() => {
    if (!connecte) return;
    if (window.introEspace) window.introEspace("p"); else document.documentElement.classList.remove("intro-attente");
  }, [connecte]);
  const mode = session?.mode;
  const deconnexion = async () => { try { await supabase.auth.signOut(); } finally { allerA("login.html"); } };

  /* ---------- Données ---------- */
  // Responsables : planning complet (planning_state). Équipe (agents, administratif plage) : seulement la
  // version publiée (planning_publie) : mois publiés ou clôturés, sans brouillons, journal ni motifs.
  const isResp = mode === "admin";
  const TABLE = isResp ? "planning_state" : "planning_publie";
  const [db, setDb] = useState(null);       // état complet de la saison
  // Grilles horaires (site Réservations, « Plans et horaires ») : horaires de l'équipe selon la période.
  // Sans les tables (migration pas encore passée) : horaires de base.
  const [, setGrillesChargees] = useState(false);
  useEffect(() => {
    if (ESPACE_TEST) return; // l'espace de test a ses propres horaires (Réglages › Espace de test)
    Promise.all([supabase.from("grilles").select("id, nom, equipe, par_defaut"), supabase.from("grilles_programmation").select("grille_id, date_debut, date_fin, created_at")])
      .then(([g, p]) => { if (g.error || p.error) return; installerGrilles(g.data, p.data); setGrillesChargees(true); })
      .catch(() => { /* horaires de base */ });
  }, []);
  const [legacy, setLegacy] = useState(null); // données de l'ancien site, conservées telles quelles
  const legacyRef = useRef(null); legacyRef.current = legacy;
  const [loadError, setLoadError] = useState(false);
  const [save, setSave] = useState({ s: "idle", at: null });
  const [conflict, setConflict] = useState(false); // fusion impossible : on n'écrase rien

  // Version enregistrée que cet onglet a chargée (ou écrite en dernier), et son contenu : c'est le point
  // de départ de la fusion quand un autre responsable enregistre en même temps
  const version = useRef(null);
  const base = useRef(null);
  const dbRef = useRef(null); dbRef.current = db;
  const firstSave = useRef(true);
  const sameVersion = (a, b) => (a && b ? Date.parse(a) === Date.parse(b) : a === b);
  const fetchState = useCallback((initial) => supabase.from(TABLE).select("data, updated_at").eq("id", PLANNING_ID).maybeSingle()
    .then(async ({ data, error }) => {
      if (error) throw error;
      const raw = data?.data || null;
      version.current = data?.updated_at || null;
      setConflict(false); setSave({ s: "idle", at: null });
      if (!isResp) { firstSave.current = true; setDb(fromPublic(raw)); return; }
      if (raw && raw.version !== DATA_VERSION) setLegacy(raw);
      else if (raw?.legacyV1) setLegacy(raw.legacyV1);
      const st = loadState(raw);
      base.current = st;
      // Des données fraîches ne se réenregistrent pas, sauf si la version publiée n'existe pas encore
      const pub = raw ? await supabase.from("planning_publie").select("updated_at").eq("id", PLANNING_ID).maybeSingle() : null;
      firstSave.current = !raw || !!pub?.data;
      setDb(st);
    })
    .catch(() => { if (initial) { setLoadError(true); setDb(isResp ? emptyState() : fromPublic(null)); } }), [isResp, TABLE]);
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
    const channel = supabase.channel(`planning-${PLANNING_ID}-${TABLE}`)
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: `id=eq.${PLANNING_ID}` }, (msg) => onRemote(msg.new?.updated_at))
      .subscribe();
    const onShow = async () => {
      if (document.visibilityState !== "visible" || busy()) return;
      const { data } = await supabase.from(TABLE).select("updated_at").eq("id", PLANNING_ID).maybeSingle();
      if (data) onRemote(data.updated_at);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => { document.removeEventListener("visibilitychange", onShow); supabase.removeChannel(channel); };
  }, [onRemote, loadError, session?.uid, TABLE]);

  // Enregistrement automatique 2,5 s après la dernière modification (planning complet + version publiée).
  // La base n'écrit que si personne n'a enregistré entre-temps ; sinon on récupère la version de l'autre
  // responsable, on y ajoute nos modifications (fusion case par case) et on réessaie.
  // Mois publié : chaque changement d'horaire est signalé à la personne (son espace, et un e-mail regroupé
  // si le jour est dans les 7 prochains jours). Plusieurs changements du même jour n'en font qu'un.
  const signalerChangements = (avant, apres) => {
    const ch = changementsPublies(avant, apres);
    if (!ch.length) return;
    supabase.rpc("noter_changements", { p_changes: ch.map((c) => ({ ...c, espace: ESPACE })), p_par: session?.name || "" })
      .then(({ error }) => { if (error) console.warn("Changements non signalés :", error.message); });
  };
  const enregistrer = async (sent) => {
    inflight.current = true;
    // Les comptes (Supabase Auth) et les demandes (table planning_demandes) ne sont plus dans le planning
    const { accounts: _comptes, requests: _demandes, ...reste } = sent;
    const payload = { ...reste, version: DATA_VERSION, ...(legacyRef.current ? { legacyV1: legacyRef.current } : {}) };
    const { data: stamp, error } = await supabase.rpc("save_planning", { p_id: PLANNING_ID, p_expected: version.current, p_data: payload, p_public: publicFrom(sent) });
    if (error) { inflight.current = false; console.error(error); setSave({ s: "error" }); return; }
    if (stamp) {
      const avant = base.current;
      version.current = stamp; base.current = sent; inflight.current = false; setSave({ s: "saved", at: new Date() });
      signalerChangements(avant, sent);
      return;
    }
    const { data: row, error: e2 } = await supabase.from("planning_state").select("data, updated_at").eq("id", PLANNING_ID).maybeSingle();
    inflight.current = false;
    if (e2 || !row) { setConflict(true); setSave({ s: "error" }); return; }
    const remote = loadState(row.data);
    const merged = merge3(base.current, dbRef.current, remote);
    version.current = row.updated_at; base.current = remote;
    setDb(merged); // nouvel enregistrement 2,5 s plus tard, sur la version à jour
  };
  useEffect(() => {
    if (!db || loadError || conflict || !isResp) return; // seuls les responsables enregistrent
    if (firstSave.current) { firstSave.current = false; return; }
    setSave({ s: "saving" }); unsaved.current = true;
    const t = setTimeout(() => { unsaved.current = false; enregistrer(db); }, 2500);
    return () => { clearTimeout(t); unsaved.current = false; };
  }, [db, legacy, loadError, conflict, isResp]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autres responsables connectés en même temps (et le mois qu'ils regardent)
  const [presents, setPresents] = useState([]);
  const [presenceOk, setPresenceOk] = useState(false);
  const presence = useRef(null);
  useEffect(() => {
    if (!isResp || !session) return;
    const ch = supabase.channel("planning-presence", { config: { presence: { key: session.uid } } });
    ch.on("presence", { event: "sync" }, () => {
      const st = ch.presenceState();
      setPresents(Object.entries(st).filter(([k]) => k !== session.uid).map(([, v]) => v[v.length - 1]).filter(Boolean));
    }).subscribe((s) => { if (s === "SUBSCRIBED") { presence.current = ch; setPresenceOk(true); } });
    return () => { presence.current = null; setPresenceOk(false); supabase.removeChannel(ch); };
  }, [isResp, session?.uid]);

  // Comptes handiplagistes (dossiers de recrutement validés) : relient une fiche d'équipe à son compte
  const [comptes, setComptes] = useState(null);
  const chargerComptes = useCallback(() => supabase.from("recrues").select("user_id, prenom, nom, email").eq("statut", "valide")
    .then(({ data, error }) => setComptes(error ? null : (data || []).filter((r) => r.user_id).map((r) => ({
      uid: r.user_id, key: pkey({ first: r.prenom.trim(), last: r.nom.trim() }), email: r.email, name: `${r.prenom} ${r.nom.toUpperCase()}` })))), []);
  useEffect(() => { if (isResp && session) chargerComptes(); }, [isResp, session?.uid, chargerComptes]);

  // Modifie une partie de l'état (valeur ou fonction)
  const upd = useCallback((key) => (v) => setDb((d) => ({ ...d, [key]: typeof v === "function" ? v(d[key]) : v })), []);
  const setSeason = upd("season"), setMonthTeams = upd("monthTeams"), setPlans = upd("plans"), setArchives = upd("archives");
  const setHappenings = upd("happenings"), setDayNotes = upd("dayNotes"), setBadges = upd("badges");
  const setConditions = upd("conditions"), setDeadlines = upd("deadlines"), setRegles = upd("regles"), setGrillesTest = upd("grillesTest");

  /* ---------- Demandes préalables (indisponibilités, souhaits) : table planning_souhaits ---------- */
  const [souhaits, setSouhaits] = useState([]);
  const fetchSouhaits = useCallback(() => supabase.from("planning_souhaits").select("*").order("created_at", { ascending: false })
    .then(({ data, error }) => { if (!error && data) setSouhaits(data); }), []);
  useEffect(() => {
    if (!session || mode === "lecture") return;
    fetchSouhaits();
    const ch = supabase.channel("planning-souhaits")
      .on("postgres_changes", { event: "*", schema: "public", table: "planning_souhaits" }, () => fetchSouhaits())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.uid, mode, fetchSouhaits]);

  /* ---------- Changements signalés aux handiplagistes : table planning_notifs ---------- */
  // L'agent ne reçoit que les siens (règles de la base) ; les responsables voient tout, avec « vu / pas vu »
  const [notifs, setNotifs] = useState([]);
  const fetchNotifs = useCallback(() => supabase.from("planning_notifs").select("*").eq("espace", ESPACE).order("created_at", { ascending: false }).limit(300)
    .then(({ data, error }) => { if (!error && data) setNotifs(data); }), []);
  useEffect(() => {
    if (!session || mode === "lecture") return;
    fetchNotifs();
    const ch = supabase.channel("planning-notifs")
      .on("postgres_changes", { event: "*", schema: "public", table: "planning_notifs" }, () => fetchNotifs())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.uid, mode, fetchNotifs]);
  const marquerVus = async (ids) => {
    if (!ids.length) return;
    const at = new Date().toISOString();
    setNotifs((ns) => ns.map((n) => (ids.includes(n.id) ? { ...n, vu_at: at } : n)));
    const { error } = await supabase.rpc("marquer_vus", { p_ids: ids });
    if (error) fetchNotifs();
  };

  /* ---------- Absences imprévues et appels à renfort (tables planning_signalements, planning_renforts) ---------- */
  const [signalements, setSignalements] = useState([]);
  const [renforts, setRenforts] = useState([]); // chaque appel avec ses réponses
  const [renfortAOuvrir, setRenfortAOuvrir] = useState(null); // { mk, dk, demi } : appel à composer depuis le Planning
  const fetchSignalements = useCallback(() => supabase.from("planning_signalements").select("*").eq("espace", ESPACE).order("created_at", { ascending: false }).limit(200)
    .then(({ data, error }) => { if (!error && data) setSignalements(data); }), []);
  const fetchRenforts = useCallback(() => Promise.all([
    supabase.from("planning_renforts").select("*").eq("espace", ESPACE).order("created_at", { ascending: false }).limit(100),
    supabase.from("planning_renfort_reponses").select("*").order("rang"),
  ]).then(([r, p]) => { if (!r.error && r.data) setRenforts(r.data.map((x) => ({ ...x, reponses: (p.data || []).filter((y) => y.renfort_id === x.id) }))); }), []);
  useEffect(() => {
    if (!session || mode === "lecture") return;
    fetchSignalements(); fetchRenforts();
    const ch = supabase.channel("planning-renforts")
      .on("postgres_changes", { event: "*", schema: "public", table: "planning_signalements" }, () => fetchSignalements())
      .on("postgres_changes", { event: "*", schema: "public", table: "planning_renforts" }, () => fetchRenforts())
      .on("postgres_changes", { event: "*", schema: "public", table: "planning_renfort_reponses" }, () => fetchRenforts())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.uid, mode, fetchSignalements, fetchRenforts]);

  /* ---------- Événements de l'équipe : table planning_evenements (brouillon / publié / annulé) ---------- */
  const [evenements, setEvenements] = useState([]);
  const [evtTable, setEvtTable] = useState(null); // null : pas encore lu ; false : migration pas encore exécutée
  const fetchEvenements = useCallback(() => supabase.from("planning_evenements").select("*").eq("espace", ESPACE).order("dk")
    .then(({ data, error }) => { if (error) { setEvtTable(false); return; } setEvtTable(true); setEvenements(data || []); }), []);
  useEffect(() => {
    if (!session) return;
    fetchEvenements();
    const ch = supabase.channel("planning-evenements")
      .on("postgres_changes", { event: "*", schema: "public", table: "planning_evenements" }, () => fetchEvenements())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.uid, fetchEvenements]);
  // Reprise des événements saisis avant (bloc JSON du Planning) : publiés tels quels, une seule fois
  const repriseEvt = useRef(false);
  useEffect(() => {
    if (evtTable !== true || repriseEvt.current || !(session?.droits || []).includes("planning_modifier") || !(db?.happenings || []).length) return;
    repriseEvt.current = true;
    const anciens = db.happenings.filter((e) => e.date && (e.title || "").trim());
    (async () => {
      if (anciens.length) {
        const maintenant = new Date().toISOString();
        const { error } = await supabase.from("planning_evenements").insert(anciens.map((e) => ({
          espace: ESPACE, titre: e.title.trim().slice(0, 120), dk: e.date, debut: /^[0-9]{2}:[0-9]{2}$/.test(e.time || "") ? e.time : "09:00",
          consignes: (e.instructions || "").slice(0, 2000), concernes: "tous", statut: "publie", publie_at: maintenant, cree_par: "Planning (avant brouillons)" })));
        if (error) { repriseEvt.current = false; return; }
      }
      setHappenings([]);
      fetchEvenements();
    })();
  }, [evtTable, db?.happenings, session?.droits]);

  /* ---------- Demandes des agents : table planning_demandes (hors du bloc JSON) ---------- */
  const [requests, setRequestsList] = useState([]);
  const fetchRequests = useCallback(() => supabase.from("planning_demandes").select("*").eq("espace", ESPACE).order("created_at", { ascending: false })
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
      de_pkey: r.from, de_uid: null, cible_uid: null, type: r.type, cible_pkey: r.target || null, date: r.date, motif: r.reason || "",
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
    const pages = ["aujourdhui", "recrutement", "equipe", "trombinoscope", "conditions", "souhaits", "planning", "renforts", "couverture", "heures", "demandes", "evenements", "export", "badges", "historique", "reglages"];
    if (demandee) window.history.replaceState(null, "", window.location.pathname);
    // Les responsables arrivent sur « Aujourd'hui » : ce qu'il reste à faire, puis la journée (comme l'accueil des Réservations)
    return pages.includes(demandee) ? demandee : "aujourdhui";
  });
  // Page non permise par le profil (ex. recrutement seul) : première page autorisée
  useEffect(() => {
    if (session?.mode !== "admin" || pagePermise(page, session.droits || [])) return;
    const ordre = ["aujourdhui", "planning", "recrutement", "reglages"];
    const p = ordre.find((x) => pagePermise(x, session.droits || []));
    if (p) setPage(p);
  }, [session, page]);
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [profiles, setProfiles] = useState(() => { try { return JSON.parse(localStorage.getItem(PROFILES_KEY) || "{}"); } catch { return {}; } });
  const [profileOpen, setProfileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false); // téléphone : panneau « Plus »
  const [sel, setSel] = useState(null);
  const [covDay, setCovDay] = useState(0);
  const [condAOuvrir, setCondAOuvrir] = useState(null); // condition à ouvrir en arrivant sur la page Conditions
  const [confirm, setConfirm] = useState(null); // action à confirmer dans la barre du haut : regen, regenAll, publish, unpublish, close
  const [toast, setToast] = useState(null);

  const season = db?.season;
  const months = useMemo(() => (season ? monthsInSeason(season.open, season.close) : []), [season?.open, season?.close]);

  // Chaque nouveau mois de la saison reprend l'équipe du mois précédent (comme l'ancien site)
  useEffect(() => {
    if (!isResp || !db || !months.length) return;
    const missing = months.filter((m) => !db.monthTeams[m]);
    if (!missing.length) return;
    setMonthTeams((mt) => {
      const next = { ...mt };
      months.forEach((m, i) => { if (!next[m]) next[m] = i > 0 && next[months[i - 1]] ? next[months[i - 1]].map((a) => ({ ...a, id: uid() })) : []; });
      return next;
    });
  }, [db, months, setMonthTeams, isResp]);

  // Fiches d'équipe sans compte relié : reliées automatiquement au compte validé qui porte exactement le même nom
  // (une seule correspondance possible). Ensuite le lien ne dépend plus du nom.
  useEffect(() => {
    if (!isResp || !db || !comptes) return;
    let change = false;
    const next = Object.fromEntries(Object.entries(db.monthTeams).map(([m, t]) => {
      if (monthState(db, m) === "cloture") return [m, t];
      return [m, (t || []).map((a) => {
        if (a.uid || !a.first) return a;
        const c = comptes.filter((x) => x.key === pkey(a));
        if (c.length !== 1 || (t || []).some((b) => b.uid === c[0].uid)) return a;
        change = true;
        return { ...a, uid: c[0].uid };
      })];
    }));
    if (change) setMonthTeams(next);
  }, [db?.monthTeams, comptes, isResp]); // eslint-disable-line react-hooks/exhaustive-deps

  // Présence : chacun signale le mois et la page qu'il regarde
  useEffect(() => { if (presenceOk) presence.current?.track({ name: session?.name || "", month, page }); }, [month, page, session?.name, presenceOk]);

  // Profil : reprend aussi les champs de l'ancien site (photoUrl, darkMode)
  const rawProfile = (session && profiles[session.id]) || {};
  const profile = { ...rawProfile, photo: rawProfile.photo ?? rawProfile.photoUrl ?? "", dark: rawProfile.dark ?? rawProfile.darkMode ?? false };
  useEffect(() => { document.documentElement.dataset.theme = profile.dark ? "dark" : "light"; }, [profile.dark]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 5500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { try { localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles)); } catch { /* stockage indisponible */ } }, [profiles]);

  if (!db) return <div className="loading"><Loader2 size={26} className="spin" /><p>Chargement du planning…</p></div>;

  // Temps de travail : types d'absence (connus de tout le site), contrat, seuils ; cases de toute la saison
  const R = regles(db);
  definirAbsences(R.absences);
  if (ESPACE_TEST) installerGrillesTest(db.grillesTest); // horaires de test, à part des vraies grilles
  figerHoraires(db.archives);   // mois clôturés : horaires figés à la clôture
  const cells = cellulesParPersonne(db);

  // Mois ouvert par défaut : le mois en cours ; hors saison, le dernier mois planifié (ou le premier avant la saison)
  const cur = todayKey().slice(0, 7);
  const fallback = cur > months[months.length - 1] ? [...months].reverse().find((m) => db.plans[m] || db.archives.some((a) => a.mk === m)) || months[months.length - 1] : months[0];
  const mk = months.includes(month) ? month : months.includes(cur) ? cur : fallback;
  const mName = monthName(mk);
  const dates = monthDates(mk, season.open, season.close);
  const team = db.monthTeams[mk] || [];
  const archived = db.archives.find((a) => a.mk === mk);
  const state = monthState(db, mk);           // vide, brouillon, publie, cloture
  const published = db.published?.[mk] || null;
  const ended = monthEnded(mk, season);       // dernier jour d'ouverture passé : clôture possible
  const rawPlan = archived ? archived.snapshot : db.plans[mk] || null;
  // Grille complète pour l'affichage : une personne ajoutée après la génération apparaît au repos
  const plan = rawPlan && team.some((a) => rawPlan[a.id]) ? Object.fromEntries(team.map((a) => [a.id, Object.fromEntries(dates.map((d) => { const k = keyOf(d); return [k, rawPlan[a.id]?.[k] || { type: "R", ot: 0 }]; }))])) : null;
  const pending = requests.filter((r) => r.status === "pending");
  const say = (msg, undo) => setToast({ msg, undo });

  const setTeam = (u) => {
    if (state === "publie") {
      const apres = typeof u === "function" ? u(team) : u;
      const nom = (a) => `${a.first} ${(a.last || "").toUpperCase()}`.trim() || "Une personne";
      apres.filter((a) => !team.some((b) => b.id === a.id)).forEach((a) => journal(mk, `${nom(a)} ajouté·e à l’équipe ${deM(mName)}`));
      team.filter((a) => !apres.some((b) => b.id === a.id)).forEach((a) => journal(mk, `${nom(a)} retiré·e de l’équipe ${deM(mName)}`));
    }
    setMonthTeams((p) => ({ ...p, [mk]: typeof u === "function" ? u(p[mk] || []) : u }));
  };
  const updPlan = (fn) => setPlans((p) => ({ ...p, [mk]: fn(p[mk] || {}) }));
  // Journal : qui a changé quoi et quand (mois publiés, publication, clôture, demandes)
  const journal = (m, text) => setDb((d) => ({ ...d, journal: [...(d.journal || []), { id: uid(), at: Date.now(), by: nomAffiche, mk: m, text }] }));
  const nameOf = (id) => { const a = team.find((x) => x.id === id); return a ? `${a.first} ${a.last.toUpperCase()}` : "?"; };
  const closedMsg = () => say(`${mName} est clôturé : il ne se modifie plus.`);
  const setCell = (id, dk, patch) => {
    if (archived) { closedMsg(); return; }
    if (state === "publie") {
      const old = plan?.[id]?.[dk] || { type: "R", ot: 0 }, day = dayLabel(parseDate(dk));
      if (patch.type && patch.type !== old.type) journal(mk, `${nameOf(id)}, ${day} : ${SHIFTS[old.type].label} → ${SHIFTS[patch.type].label}`);
      else if (patch.ot !== undefined && Math.abs((patch.ot || 0) - (old.ot || 0)) > 0.001) journal(mk, `${nameOf(id)}, ${day} : heures sup ${fmtH(old.ot || 0)} → ${fmtH(patch.ot || 0)}`);
    }
    setCellRaw(id, dk, patch);
  };
  const setCellRaw = (id, dk, patch) => updPlan((pl) => ({ ...pl, [id]: { ...(pl[id] || {}), [dk]: { type: "R", ot: 0, ...(pl[id]?.[dk] || {}), ...patch } } }));
  const swapCells = (aId, bId, dk) => {
    if (archived) { closedMsg(); return; }
    const A = plan[aId][dk], B = plan[bId][dk];
    const n = (id) => team.find((x) => x.id === id).first;
    updPlan((pl) => ({ ...pl, [aId]: { ...pl[aId], [dk]: { ...A, type: B.type, tag: null } }, [bId]: { ...pl[bId], [dk]: { ...B, type: A.type, tag: null } } }));
    if (state === "publie") journal(mk, `${nameOf(aId)} (${SHIFTS[A.type].label}) et ${nameOf(bId)} (${SHIFTS[B.type].label}) permutés, ${dayLabel(parseDate(dk))}`);
    say(`${n(aId)} et ${n(bId)} permutés le ${Number(dk.slice(8))}.`, () => updPlan((pl) => ({ ...pl, [aId]: { ...pl[aId], [dk]: A }, [bId]: { ...pl[bId], [dk]: B } })));
  };
  // Heures déjà faites avant le mois m, par fiche de l'équipe du mois (pour équilibrer la génération)
  const priorFor = (m, t, plansNow) => {
    const cum = seasonHours(months.slice(0, months.indexOf(m)), { archives: db.archives, plans: plansNow, monthTeams: db.monthTeams, season });
    return Object.fromEntries(t.map((a) => [a.id, cum[pkey(a)] || 0]));
  };
  // Générer : seulement un mois en brouillon. Régénérer un brouillon déjà préparé demande confirmation ;
  // un mois publié se modifie case par case (ou repasse d'abord en brouillon).
  const generate = (ok) => {
    if (archived) { closedMsg(); return; }
    if (state === "publie") { say(`${mName} est publié : modifiez les cases une à une, ou repassez-le en brouillon pour le régénérer.`); setPage("planning"); return; }
    if (!team.length) { say(`L’équipe ${deM(mName)} est vide : ajoutez des personnes dans Équipe.`); setPage("equipe"); return; }
    if (db.plans[mk] && ok !== true) { setConfirm("regen"); return; }
    const before = db.plans[mk];
    const nouveau = buildPlanning(team, dates, season.minHalf, null, priorFor(mk, team, db.plans), resoudreConditions(db.conditions, team, dates, mk), suiteAvant(db, team, dates));
    const ecarts = verifierConditions(db.conditions, team, dates, nouveau, season.minHalf, mk);
    const oblig = ecarts.filter((v) => v.force === "obligatoire").length;
    setPlans((p) => ({ ...p, [mk]: nouveau }));
    noterGeneration([mk]);
    setSel(null); setPage("planning"); setConfirm(null);
    say(`Planning ${deM(mName)} généré : ${dates.length} jours, ${team.length} personnes.${ecarts.length ? ` ${oblig ? accord(oblig, `${oblig} condition(s) obligatoire(s) non respectée(s)`) : accord(ecarts.length, `${ecarts.length} souhait(s) non respecté(s)`)} : détail dans « À traiter ».` : " Toutes les conditions sont respectées."}`, before ? () => setPlans((p) => ({ ...p, [mk]: before })) : null);
  };
  // Copie des conditions utilisées à la génération (pour voir ensuite ce qui a changé depuis)
  const noterGeneration = (ms) => setDb((d) => ({ ...d, generations: { ...(d.generations || {}), ...Object.fromEntries(ms.map((m) => [m, { at: Date.now(), by: nomAffiche, conditions: clone(conditionsDuMois(d.conditions, m)) }])) } }));
  const generateAll = (ok) => {
    const cibles = months.filter((m) => (db.monthTeams[m] || []).length && ["vide", "brouillon"].includes(monthState(db, m)));
    if (cibles.some((m) => db.plans[m]) && ok !== true) { setConfirm("regenAll"); return; }
    const before = db.plans;
    const next = { ...db.plans };
    // Mois après mois : chaque mois tient compte des heures des mois précédents tout juste générés
    cibles.forEach((m) => { const t = db.monthTeams[m], ds = monthDates(m, season.open, season.close); next[m] = buildPlanning(t, ds, season.minHalf, null, priorFor(m, t, next), resoudreConditions(db.conditions, t, ds, m), suiteAvant({ ...db, plans: next }, t, ds)); });
    setPlans(next); noterGeneration(cibles); setPage("planning"); setConfirm(null);
    say("Les brouillons de la saison ont été générés. Les mois publiés et clôturés ne sont pas touchés.", () => setPlans(before));
  };
  const publish = () => {
    setDb((d) => ({ ...d, published: { ...(d.published || {}), [mk]: { at: frDate(todayKey()), by: nomAffiche, ts: Date.now() } } }));
    journal(mk, `${mName} publié à l’équipe`);
    setConfirm(null);
    say(`${mName} publié : l’équipe le voit maintenant dans son espace.`);
  };
  const unpublish = () => {
    setDb((d) => { const p = { ...(d.published || {}) }; delete p[mk]; return { ...d, published: p }; });
    journal(mk, `${mName} repassé en brouillon (plus visible par l’équipe)`);
    setConfirm(null);
    say(`${mName} repassé en brouillon : l’équipe ne le voit plus.`);
  };
  const close = () => {
    if (!ended) { say(`${mName} n’est pas terminé : la clôture sera possible après son dernier jour.`); return; }
    setArchives((as) => [...as.filter((a) => a.mk !== mk), { mk, validatedAt: frDate(todayKey()), snapshot: clone(db.plans[mk]), team: clone(team.filter((a) => db.plans[mk]?.[a.id])), log: [], horaires: horairesDuMois(mk) }]);
    journal(mk, `${mName} clôturé`);
    setConfirm(null);
    say(`${mName} clôturé : figé et prêt pour la paie.`);
  };
  // Une demande désigne des personnes (identité stable) : on retrouve leur fiche dans l'équipe du mois concerné
  const idIn = (m, key, u) => findPerson(db.monthTeams[m], u, key)?.id;
  const decide = (r, ok, reply = "") => {
    if (ok && db.archives.some((a) => a.mk === r.monthKey)) { say(`${monthName(r.monthKey)} est clôturé : la demande ne peut plus être appliquée. Refusez-la en expliquant.`); return; }
    if (ok) {
      const aId = idIn(r.monthKey, r.from, r.fromUid), bId = r.target ? idIn(r.monthKey, r.target, r.targetUid) : null;
      const apply = (pl) => {
        if (!pl || !aId || !pl[aId]) return pl;
        if (r.type === "leave") return { ...pl, [aId]: { ...pl[aId], [r.date]: { type: "IN", ot: 0 } } };
        const A = pl[aId][r.date], B = bId && pl[bId]?.[r.date];
        if (!A || !B) return pl;
        return { ...pl, [aId]: { ...pl[aId], [r.date]: { ...A, type: B.type, tag: null } }, [bId]: { ...pl[bId], [r.date]: { ...B, type: A.type, tag: null } } };
      };
      setPlans((p) => (p[r.monthKey] ? { ...p, [r.monthKey]: apply(p[r.monthKey]) } : p));
      const who = (key, u) => { const p = findPerson(db.monthTeams[r.monthKey], u, key); return p ? `${p.first} ${p.last.toUpperCase()}` : key; };
      const pl = db.plans[r.monthKey], A = pl?.[aId]?.[r.date], B = bId && pl?.[bId]?.[r.date];
      const text = r.type === "leave"
        ? `Congé accepté : ${who(r.from, r.fromUid)}, ${dayLabel(parseDate(r.date))}${A ? ` (${SHIFTS[A.type].label} → Indisponible)` : ""}${r.reason ? `. Motif : « ${r.reason} »` : ""}`
        : `Échange accepté : ${who(r.from, r.fromUid)}${A ? ` (${SHIFTS[A.type].label})` : ""} ↔ ${who(r.target, r.targetUid)}${B ? ` (${SHIFTS[B.type].label})` : ""}, ${dayLabel(parseDate(r.date))}${r.reason ? `. Motif : « ${r.reason} »` : ""}`;
      journal(r.monthKey, text + (reply ? `. Réponse : « ${reply} »` : ""));
      if (r.type === "leave") setConditions((cs) => [...(cs || []), { id: uid(), type: "absence", force: "obligatoire", mois: r.monthKey, du: r.date, au: r.date, source: "conge",
        who: { uid: r.fromUid || null, key: r.from, name: who(r.from, r.fromUid) }, note: r.reason ? `Congé accepté. Motif : ${r.reason}` : "Congé accepté" }]);
    } else {
      journal(r.monthKey, `Demande refusée : ${r.type === "leave" ? "congé" : "échange"} de ${findPerson(db.monthTeams[r.monthKey], r.fromUid, r.from)?.first || r.from}, ${dayLabel(parseDate(r.date))}${reply ? `. Réponse : « ${reply} »` : ""}`);
    }
    setRequestsList((l) => l.map((x) => (x.id === r.id ? { ...x, status: ok ? "approved" : "rejected", reply } : x)));
    supabase.from("planning_demandes").update({ statut: ok ? "approved" : "rejected", reponse: reply }).eq("id", r.id)
      .then(({ error }) => { if (error) { say("La réponse n’a pas pu être enregistrée : vérifiez la connexion internet."); fetchRequests(); } });
    say(`Demande ${ok ? "acceptée et appliquée au planning" : "refusée"}. L’agent voit la réponse dans son espace.`);
  };
  const submit = (req) => {
    supabase.from("planning_demandes").insert({ espace: ESPACE, de_pkey: req.from, type: req.type, cible_pkey: req.target || null, cible_uid: req.targetUid || null, date: req.date, motif: req.reason || "" })
      .then(({ error }) => {
        if (error) { say("La demande n’a pas pu être envoyée. Vérifiez la connexion internet, puis réessayez."); return; }
        fetchRequests();
        say("Demande envoyée. La réponse apparaîtra dans « Mes demandes ».");
      });
  };
  /* ---------- Absence imprévue : signalée par l'agent, confirmée par un responsable ---------- */
  const signalerAbsence = async (s) => {
    const { error } = await supabase.from("planning_signalements").insert({ espace: ESPACE, de_nom: s.nom || "", du: s.du, au: s.au || s.du, type: s.type, mot: s.mot || "" });
    if (error) { say("Le signalement n’a pas pu être envoyé. Vérifiez la connexion internet et appelez votre responsable."); return false; }
    fetchSignalements();
    say("Absence signalée : les responsables sont prévenus par e-mail.");
    return true;
  };
  const retirerSignalement = async (id) => { await supabase.from("planning_signalements").delete().eq("id", id); fetchSignalements(); };
  const joursEntre = (du, au) => { const out = []; for (let d = parseDate(du); keyOf(d) <= au; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(keyOf(d)); return out; };
  // Place l'absence dans le planning (jours d'ouverture, mois non clôturés) ; renvoie les jours placés
  const confirmerSignalement = (s, type) => {
    const t = type || s.type;
    const places = [];
    joursEntre(s.du, s.au).forEach((dk) => {
      const m = dk.slice(0, 7);
      if (db.archives.some((a) => a.mk === m) || !db.plans[m]) return;
      if (!monthDates(m, season.open, season.close).some((d) => keyOf(d) === dk)) return;
      const p = findPerson(db.monthTeams[m], s.de_uid, null);
      if (p) places.push([m, p.id, dk]);
    });
    if (!places.length) { say("Rien à placer : la personne n’est pas dans l’équipe de ces jours-là, ou le planning n’existe pas encore. Le signalement reste à traiter."); return []; }
    setPlans((pl) => {
      const next = { ...pl };
      places.forEach(([m, id, dk]) => { next[m] = { ...next[m], [id]: { ...(next[m]?.[id] || {}), [dk]: { type: t, ot: 0 } } }; });
      return next;
    });
    const periode = s.du === s.au ? dayLabel(parseDate(s.du)) : `du ${dayLabel(parseDate(s.du))} au ${dayLabel(parseDate(s.au))}`;
    journal(places[0][0], `Absence imprévue confirmée : ${s.de_nom}, ${periode} (${SHIFTS[t]?.label || t})${s.mot ? `. Message : « ${s.mot} »` : ""}`);
    supabase.from("planning_signalements").update({ statut: "confirme", type: t, traite_at: new Date().toISOString(), traite_par: nomAffiche }).eq("id", s.id)
      .then(({ error }) => { if (error) say("La confirmation n’a pas pu être enregistrée : vérifiez la connexion internet."); fetchSignalements(); });
    say(`Absence placée dans le planning (${places.length} jour${places.length > 1 ? "s" : ""}).`);
    return places.map(([, , dk]) => dk);
  };
  const refuserSignalement = (s, reponse) => supabase.from("planning_signalements")
    .update({ statut: "refuse", reponse: reponse || "", traite_at: new Date().toISOString(), traite_par: nomAffiche }).eq("id", s.id)
    .then(({ error }) => { say(error ? "La réponse n’a pas pu être enregistrée." : "Signalement classé ; la personne voit votre réponse dans son espace."); fetchSignalements(); });

  /* ---------- Appel à renfort ---------- */
  const nouvelleCaseRenfort = (c, demi) => (!c || c.type === "R" ? { type: demi, ot: 0, tag: null, comp: false, compHalf: null }
    : (c.type === "M" || c.type === "AM") && c.type !== demi ? { type: "CP", comp: true, manual: true, compHalf: demi, tag: null, ot: (Number(c.ot) || 0) + OT_ADD } : null);
  const ajouterRemplacants = async (id, candidats, rang0 = 0) => {
    const lignes = candidats.filter((c) => c.a.uid).map((c, i) => ({ renfort_id: id, uid: c.a.uid, nom: `${c.a.first} ${c.a.last.toUpperCase()}`, rang: rang0 + i + 1 }));
    if (lignes.length) {
      const { error } = await supabase.from("planning_renfort_reponses").insert(lignes);
      if (error) { say("Les remplaçants n’ont pas pu être enregistrés : vérifiez la connexion internet."); fetchRenforts(); return; }
    }
    const { data, error } = await supabase.functions.invoke("courriel", { body: { action: "renfort", id } });
    const e = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error;
    fetchRenforts();
    say(e ? `Remplaçants enregistrés : ils voient la demande dans leur espace, mais l’e-mail n’est pas parti (${e}).` : accord(data?.envoyes ?? 0, `${data?.envoyes ?? 0} remplaçant(s) prévenu(s) par e-mail et dans leur espace.`));
  };
  const lancerRenfort = async ({ mk: m, dk, demi, motif, candidats }) => {
    const { data: r, error } = await supabase.from("planning_renforts").insert({ espace: ESPACE, mk: m, dk, demi, motif: motif || "", cree_par: nomAffiche }).select().single();
    if (error || !r) { say("L’appel à renfort n’a pas pu être créé. Vérifiez la connexion internet (et que la migration du lot 4 a été lancée)."); return null; }
    journal(m, `Appel à renfort lancé : ${dayLabel(parseDate(dk))}, ${demi === "M" ? "matin" : "après-midi"}`);
    await ajouterRemplacants(r.id, candidats, 0);
    return r.id;
  };
  const choisirRenfort = async (r, rep) => {
    const m = r.mk, p = findPerson(db.monthTeams[m], rep.uid, null);
    if (!p || !db.plans[m] || db.archives.some((a) => a.mk === m)) { say("Impossible de placer cette personne : elle n’est plus dans l’équipe du mois, ou le mois est clôturé."); return; }
    const c = db.plans[m][p.id]?.[r.dk] || { type: "R", ot: 0 };
    const nouvelle = nouvelleCaseRenfort(c, r.demi);
    if (!nouvelle) { say(`${p.first} n’est plus libre sur cette demi-journée (planning modifié entre-temps).`); return; }
    setPlans((pl) => ({ ...pl, [m]: { ...pl[m], [p.id]: { ...(pl[m]?.[p.id] || {}), [r.dk]: { ...c, ...nouvelle } } } }));
    journal(m, `Renfort : ${p.first} ${p.last.toUpperCase()}, ${dayLabel(parseDate(r.dk))} ${r.demi === "M" ? "matin" : "après-midi"} (${SHIFTS[c.type]?.label || c.type} → ${SHIFTS[nouvelle.type].label})`);
    await supabase.from("planning_renfort_reponses").update({ statut: "pas_retenu" }).eq("renfort_id", r.id).neq("id", rep.id);
    await supabase.from("planning_renfort_reponses").update({ statut: "retenu" }).eq("id", rep.id);
    await supabase.from("planning_renforts").update({ statut: "pourvu", choisi_uid: rep.uid, clos_at: new Date().toISOString() }).eq("id", r.id);
    supabase.functions.invoke("courriel", { body: { action: "renfort_clos", id: r.id } });
    fetchRenforts();
    say(`${p.first} est retenu·e : planning mis à jour, les autres personnes prévenues sont remerciées.`);
  };
  // Placement direct, après un appel téléphonique (personne sans compte, ou réponse orale) : sans e-mail.
  // Un appel déjà lancé pour cette demi-journée est clos (« pourvu ») et les personnes prévenues sont remerciées.
  const placerDirect = async ({ mk: m, dk, demi, personneId, renfort }) => {
    const p = (db.monthTeams[m] || []).find((x) => x.id === personneId);
    if (!p || !db.plans[m] || db.archives.some((a) => a.mk === m)) { say("Impossible de placer cette personne : elle n’est pas dans l’équipe du mois, ou le mois est clôturé."); return false; }
    const c = db.plans[m][p.id]?.[dk] || { type: "R", ot: 0 };
    const nouvelle = nouvelleCaseRenfort(c, demi);
    if (!nouvelle) { say(`${p.first} n’est pas libre sur cette demi-journée.`); return false; }
    const avant = db.plans[m];
    setPlans((pl) => ({ ...pl, [m]: { ...pl[m], [p.id]: { ...(pl[m]?.[p.id] || {}), [dk]: { ...c, ...nouvelle } } } }));
    journal(m, `Renfort (après appel) : ${p.first} ${p.last.toUpperCase()}, ${dayLabel(parseDate(dk))} ${demi === "M" ? "matin" : "après-midi"} (${SHIFTS[c.type]?.label || c.type} → ${SHIFTS[nouvelle.type].label})`);
    if (renfort) {
      await supabase.from("planning_renfort_reponses").update({ statut: "pas_retenu" }).eq("renfort_id", renfort.id);
      await supabase.from("planning_renforts").update({ statut: "pourvu", choisi_uid: p.uid || null, clos_at: new Date().toISOString() }).eq("id", renfort.id);
      supabase.functions.invoke("courriel", { body: { action: "renfort_clos", id: renfort.id } });
      fetchRenforts();
    }
    say(`${p.first} placé·e en renfort : planning mis à jour${renfort ? ", l’appel est clos et les personnes prévenues sont remerciées" : ""}.`, renfort ? null : () => setPlans((pl) => ({ ...pl, [m]: avant })));
    return true;
  };
  const annulerRenfort = async (r) => {
    await supabase.from("planning_renforts").update({ statut: "annule", clos_at: new Date().toISOString() }).eq("id", r.id);
    await supabase.from("planning_renfort_reponses").update({ statut: "pas_retenu" }).eq("renfort_id", r.id).in("statut", ["prevenu", "dispo", "pas_dispo"]);
    supabase.functions.invoke("courriel", { body: { action: "renfort_clos", id: r.id } });
    journal(r.mk, `Appel à renfort annulé : ${dayLabel(parseDate(r.dk))}, ${r.demi === "M" ? "matin" : "après-midi"}`);
    fetchRenforts();
    say("Appel à renfort annulé ; les personnes prévenues sont informées.");
  };
  const repondreRenfort = async (repId, dispo) => {
    const { data, error } = await supabase.rpc("repondre_renfort", { p_id: repId, p_dispo: dispo });
    fetchRenforts();
    say(error ? "Réponse non envoyée : vérifiez la connexion internet." : data === "clos" ? "Cet appel est déjà clos. Merci quand même !" : dispo ? "Merci ! Un responsable choisit parmi les personnes disponibles ; vous serez prévenu·e." : "Réponse envoyée. Merci.");
  };

  /* ---------- Espace de test ---------- */
  const creerSimulation = () => {
    if (!ESPACE_TEST) return;
    const avant = db;
    const st = simulationTest(todayKey());
    // Les comptes de test déjà reliés le restent (même personne, même identifiant)
    const uids = Object.fromEntries(Object.values(db.monthTeams || {}).flat().filter((a) => a.uid).map((a) => [a.id, a.uid]));
    Object.values(st.monthTeams).forEach((t) => t.forEach((a) => { if (uids[a.id]) a.uid = uids[a.id]; }));
    setDb({ ...st, accounts: db.accounts, ...(db.grillesTest ? { grillesTest: db.grillesTest } : {}) });
    setMonth(st.season.open.slice(0, 7));
    say("Simulation créée : 11 personnes, 2 mois générés et publiés à partir d’aujourd’hui.", () => setDb(avant));
  };
  const creerComptesTest = async (base) => {
    const agents = Object.values(db.monthTeams || {}).flat().filter((a, i, all) => a.role === "agent" && all.findIndex((b) => b.id === a.id) === i).slice(0, 3);
    if (!agents.length) { say("Créez d’abord la simulation."); return null; }
    const { data, error } = await supabase.functions.invoke("courriel", { body: { action: "comptes_test", base, personnes: agents.map((a) => ({ prenom: a.first, nom: a.last, pkey: pkey(a) })) } });
    const e = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error;
    if (e) { say(`Comptes de test non créés : ${e}`); return null; }
    const parCle = Object.fromEntries((data.comptes || []).filter((c) => c.uid).map((c) => [c.pkey, c.uid]));
    setMonthTeams((mt) => Object.fromEntries(Object.entries(mt).map(([m, t]) => [m, (t || []).map((a) => (parCle[pkey(a)] ? { ...a, uid: parCle[pkey(a)] } : a))])));
    return data.comptes || [];
  };
  const nettoyerTest = async (comptes) => {
    const { data, error } = await supabase.functions.invoke("courriel", { body: { action: "nettoyer_test", comptes } });
    const e = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error;
    if (e) { say(`Nettoyage incomplet : ${e}`); return; }
    if (comptes) setMonthTeams((mt) => Object.fromEntries(Object.entries(mt).map(([m, t]) => [m, (t || []).map(({ uid: _u, ...a }) => a)])));
    fetchNotifs(); fetchSignalements(); fetchRenforts(); fetchRequests();
    say(comptes ? accord(data?.comptes_supprimes ?? 0, `Échanges de test effacés, ${data?.comptes_supprimes ?? 0} compte(s) de test supprimé(s).`) : "Échanges de test effacés (changements, absences, renforts, demandes).");
  };

  const submitSouhait = async (s) => {
    const { error } = await supabase.from("planning_souhaits").insert(s);
    if (error) { say(/row-level|policy/i.test(error.message) ? "La date limite est passée : la demande n’a pas été envoyée." : "La demande n’a pas pu être envoyée. Vérifiez la connexion internet."); return false; }
    fetchSouhaits(); say("Demande envoyée. Les responsables la verront avant de préparer le planning.");
    return true;
  };
  const retirerSouhait = async (s) => {
    const { error } = await supabase.from("planning_souhaits").delete().eq("id", s.id);
    if (error) { say("Retrait impossible (date limite passée ?)."); return; }
    fetchSouhaits(); say("Demande retirée.");
  };
  // Accepter (éventuellement modifiée) : devient une condition de génération ; refuser : avec un motif
  const decideSouhait = async (s, ok, reponse = "", condition = null) => {
    const { error } = await supabase.from("planning_souhaits").update({ statut: ok ? "accepted" : "rejected", reponse, traite_at: new Date().toISOString() }).eq("id", s.id);
    if (error) { say("La réponse n’a pas pu être enregistrée : vérifiez la connexion internet."); return; }
    const p = findPerson(db.monthTeams[s.mois], s.de_uid, s.de_pkey);
    if (ok) setConditions((cs) => [...(cs || []), { id: uid(), ...(condition || conditionDepuisSouhait(s, p)) }]);
    journal(s.mois, `Demande préalable ${ok ? "acceptée" : "refusée"} : ${p ? `${p.first} ${p.last.toUpperCase()}` : s.de_nom}${reponse ? `. Réponse : « ${reponse} »` : ""}`);
    fetchSouhaits();
    say(ok ? "Demande acceptée : elle devient une condition de la génération." : "Demande refusée. L’agent voit votre réponse dans son espace.");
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
  // Nouvelle saison : la saison en cours est rangée dans l'Historique (chaque mois préparé est clôturé tel quel),
  // puis les nouvelles dates s'appliquent ; l'équipe repart de zéro (recrutement et anciens handiplagistes)
  const nouvelleSaison = (open, close) => {
    const anciens = months, an = seasonYear(season), nouvelle = open.slice(0, 4);
    setDb((d) => {
      const archives = [...d.archives];
      anciens.forEach((m) => {
        const pl = d.plans[m], t = d.monthTeams[m] || [];
        if (archives.some((a) => a.mk === m) || !pl || !t.some((a) => pl[a.id])) return;
        archives.push({ mk: m, validatedAt: frDate(todayKey()), snapshot: clone(pl), team: clone(t.filter((a) => pl[a.id])), log: [], finSaison: true });
      });
      // Les conditions propres à l'ancienne saison (un mois, des dates) ne servent plus ; celles de « toute la saison » restent
      const conditions = (d.conditions || []).filter((c) => !(c.mois && anciens.includes(c.mois)) && !((c.au || c.du) && (c.au || c.du) < open));
      return { ...d, archives, conditions, season: fixSeason({ ...d.season, open, close }) };
    });
    journal(open.slice(0, 7), `Saison ${nouvelle} ouverte ; la saison ${an} est rangée dans l’Historique`);
    setMonth(open.slice(0, 7)); setPage("recrutement");
    say(`Saison ${nouvelle} ouverte. La saison ${an} est dans l’Historique. Prochaine étape : Recrutement › Anciens, pour demander aux anciens s’ils souhaitent revenir.`);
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
  // Restaurer une sauvegarde (fichier .json ou sauvegarde automatique de la base) : remplace toute la saison,
  // après confirmation et après avoir téléchargé une copie de l'état actuel. Un mois clôturé n'est jamais perdu.
  const restaurerDonnees = (raw, origine) => {
    // Seuls deux formats sont reconnus : les sauvegardes de ce site (version 2) et celles de l'ancien site
    const isV2 = raw?.version === DATA_VERSION && raw.monthTeams && raw.season;
    const isV1 = raw && !raw.version && raw.seasonOpen && raw.assignments && raw.monthTeams;
    if (!isV2 && !isV1) { say("Sauvegarde refusée : ce n’est pas une sauvegarde du site Planning. Rien n’a été modifié."); return false; }
    const next = loadState(raw);
    const lost = db.archives.filter((a) => !next.archives.some((b) => b.mk === a.mk));
    const ok = window.confirm(`Remplacer toutes les données du Planning par ${origine} ?\n\n` +
      `Sauvegarde : saison ${next.season.open.slice(0, 4)}, ${Object.values(next.monthTeams).reduce((s, x) => s + x.length, 0)} fiches d’équipe, ${accord(next.archives.length, `${next.archives.length} mois clôturé(s)`)}.\n` +
      `Une copie des données actuelles va d’abord être téléchargée.` + (lost.length ? `\nLes ${lost.length} mois clôturés absents de la sauvegarde seront conservés.` : ""));
    if (!ok) return false;
    exportJSON();
    const before = db;
    setDb({ ...next, archives: [...next.archives, ...lost] });
    journal(mk, `Planning restauré depuis ${origine}`);
    say("Sauvegarde restaurée. Une copie des données d’avant a été téléchargée.", () => setDb(before));
    return true;
  };
  const importJSON = (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    f.text().then((t) => {
      let raw;
      try { raw = JSON.parse(t); } catch { say("Fichier illisible : ce n’est pas une sauvegarde de planning."); return; }
      restaurerDonnees(raw, `le fichier « ${f.name} »`);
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
  const status = (m) => monthState(db, m);
  const souhaitsAttente = souhaits.filter((s) => s.statut === "pending").length;
  const lowCount = plan ? dates.reduce((s, d) => { const k = keyOf(d); let m = 0, am = 0; team.forEach((a) => { const t = plan[a.id]?.[k]?.type; if (t === "M" || t === "CP" || t === "J") m++; if (t === "AM" || t === "CP" || t === "J") am++; }); const mn = minDuJour(k, season.minHalf); return s + (m < mn) + (am < mn); }, 0) : 0;
  const badgeTodo = team.filter((a) => badgeStatus(a, db.badges) !== "ok").length;

  // Renforts : absences signalées à traiter + personnes disponibles à choisir
  const aTraiterRenforts = signalements.filter((s) => s.statut === "nouveau").length
    + renforts.filter((r) => r.statut === "ouvert" && r.reponses.some((x) => x.statut === "dispo")).length;
  // Pages regroupées sous une entrée du menu, avec des onglets (la page affichée garde son identifiant : ?page=renforts,
  // setPage("badges")… mènent directement au bon onglet)
  const GROUPES = {
    demandes: [["souhaits", "Avant le planning", souhaitsAttente], ["demandes", "Échanges et congés", pending.length], ["renforts", "Absences et renforts", aTraiterRenforts]],
    equipe: [["equipe", "Équipe du mois", 0], ["trombinoscope", "Trombinoscope", 0], ["badges", "Badges", badgeTodo]],
    planning: [["planning", "Grille", 0], ["couverture", "Couverture", 0], ["export", "Imprimer", 0]],
  };
  const groupeDe = (id) => Object.keys(GROUPES).find((g) => GROUPES[g].some(([x]) => x === id)) || id;
  // Entrée du menu : le premier onglet qui attend quelque chose (demandes), sinon le premier
  const entree = (id) => (id === "demandes" ? (GROUPES.demandes.find(([, , n]) => n) || GROUPES.demandes[0])[0] : id);
  const nbDemandes = souhaitsAttente + pending.length + aTraiterRenforts;
  const NAV_TOUT = [
    ["Préparer", [["recrutement", "Recrutement", UserPlus], ["equipe", "Équipe", Users, team.length], ["conditions", "Conditions", ListChecks], ["planning", "Planning", LayoutGrid, lowCount ? { warn: `${lowCount} alerte${lowCount > 1 ? "s" : ""}` } : null]]],
    ["Contrôler", [["aujourdhui", "Aujourd’hui", Sun], ["heures", "Heures", Clock]]],
    ["Communiquer", [["demandes", "Demandes", Inbox, nbDemandes ? { count: nbDemandes } : null], ["evenements", "Événements", CalendarDays]]],
    ["Gérer", [["historique", "Historique", Archive], ["reglages", "Réglages", Settings]]],
  ];
  // Navigation selon les droits du profil
  const mesDroits = session.droits || [];
  const peutModifier = mesDroits.includes("planning_modifier");
  const NAV = NAV_TOUT.map(([g, items]) => [g, items.filter(([id]) => pagePermise(id, mesDroits))]).filter(([, items]) => items.length);
  // Événements de l'équipe : personnes concernées (fiches reliées à un compte), d'après l'équipe et le planning du mois
  const planDuMois = (m) => { const arc = db.archives.find((a) => a.mk === m); return arc ? arc.snapshot : db.plans[m] || {}; };
  const concernesDe = (e) => {
    const m = e.dk.slice(0, 7), t = db.monthTeams[m] || [];
    if (e.concernes !== "jour") return t.filter((a) => a.uid);
    const p = planDuMois(m);
    return t.filter((a) => a.uid && WORK.includes(p?.[a.id]?.[e.dk]?.type));
  };
  const estConcerne = (e) => {
    if (e.concernes !== "jour") return true;
    const m = e.dk.slice(0, 7), moiM = findPerson(db.monthTeams[m] || [], session.uid, session.pkey);
    return !!moiM && WORK.includes(planDuMois(m)?.[moiM.id]?.[e.dk]?.type);
  };
  const prevenirEvt = async (e, quoi) => {
    const uids = concernesDe(e).map((a) => a.uid);
    if (!uids.length) return 0;
    const { data, error } = await supabase.functions.invoke("courriel", { body: { action: "planning_evenement", id: e.id, ids: uids, quoi } });
    return error || data?.error ? null : data?.envoyes ?? 0;
  };
  const bilanMails = (n) => (n == null ? " Les e-mails n’ont pas pu partir : vérifiez la connexion internet." : n ? ` ${n} e-mail${n > 1 ? "s" : ""} envoyé${n > 1 ? "s" : ""}.` : " Personne à prévenir (aucun compte concerné).");
  const majEvt = async (id, patch) => {
    const { data, error } = await supabase.from("planning_evenements").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select().single();
    if (error) { say("Événement non enregistré : vérifiez la connexion internet."); return null; }
    fetchEvenements();
    return data;
  };
  const evtActions = {
    enregistrer: async (orig, f, mode, prevenir) => {
      const maintenant = new Date().toISOString();
      let row;
      if (!orig.id) {
        const { data, error } = await supabase.from("planning_evenements").insert({ ...f, espace: ESPACE, cree_par: nomAffiche, statut: mode === "publier" ? "publie" : "brouillon", publie_at: mode === "publier" ? maintenant : null }).select().single();
        if (error) { say("Événement non enregistré : vérifiez la connexion internet."); return false; }
        row = data; fetchEvenements();
      } else {
        const patch = { ...f };
        if (mode === "publier") Object.assign(patch, { statut: "publie", publie_at: maintenant, modifie_at: null });
        else if (orig.statut === "publie" && ["titre", "dk", "debut", "fin", "lieu", "consignes"].some((k) => (orig[k] || "") !== (f[k] || ""))) patch.modifie_at = maintenant;
        row = await majEvt(orig.id, patch);
        if (!row) return false;
      }
      if (mode === "publier") say("Événement publié : visible dans l’espace des personnes concernées." + bilanMails(await prevenirEvt(row, "publie")));
      else if (mode === "garder" && prevenir) say("Modifications enregistrées." + bilanMails(await prevenirEvt(row, "modifie")));
      else say(mode === "brouillon" ? "Brouillon enregistré : visible des responsables seulement." : "Modifications enregistrées.");
      return true;
    },
    publier: async (e) => {
      const row = await majEvt(e.id, { statut: "publie", publie_at: new Date().toISOString(), modifie_at: null });
      if (row) say("Événement publié : visible dans l’espace des personnes concernées." + bilanMails(await prevenirEvt(row, "publie")));
    },
    brouillon: async (e) => { if (await majEvt(e.id, { statut: "brouillon" })) say("Repassé en brouillon : il n’est plus visible des handiplagistes."); },
    annuler: async (e) => {
      const row = await majEvt(e.id, { statut: "annule", annule_at: new Date().toISOString() });
      if (row) say("Événement annulé : il reste affiché comme annulé." + bilanMails(await prevenirEvt(row, "annule")));
    },
    supprimer: async (e) => {
      const { error } = await supabase.from("planning_evenements").delete().eq("id", e.id);
      if (error) return say("Suppression impossible : vérifiez la connexion internet.");
      fetchEvenements();
      const { id, ...copie } = e;
      say("Événement supprimé.", async () => { await supabase.from("planning_evenements").insert({ ...copie, id }); fetchEvenements(); });
    },
  };
  // Pour la grille, l'affiche, Aujourd'hui et la lecture seule : forme courte (les brouillons d'abord, un publié du même jour l'emporte)
  const happenings = evtTable === true
    ? [...evenements].filter((e) => e.statut !== "annule").sort((a, b) => (a.statut === "brouillon" ? 0 : 1) - (b.statut === "brouillon" ? 0 : 1))
      .map((e) => ({ id: e.id, date: e.dk, time: e.debut, title: e.titre, instructions: e.consignes, statut: e.statut }))
    : db.happenings;
  const motsGrille = Object.fromEntries(evenements.filter((e) => e.statut === "publie" && e.mot_grille).map((e) => [e.dk, e.mot_grille]));
  const notesLibres = db.dayNotes || {};
  const dayNotesAff = { ...motsGrille, ...Object.fromEntries(Object.entries(notesLibres).filter(([, v]) => v)) };
  const evtEquipe = evenements.filter((e) => e.statut !== "brouillon" && e.titre && estConcerne(e));

  const ctx = {
    team, setTeam, plan, plans: db.plans, dates, mk, mName, months, season, setSeason, sel, setSel, setCell, swapCells,
    dayNotes: dayNotesAff, notesLibres, setDayNotes, happenings, evenements, evtActions, concernesDe, evtTable, setHappenings, requests, removeRequest, removeDoneRequests, pending, decide, setPage,
    generate, generateAll, archived, archives: db.archives, copyPrev,
    state, published, ended, askConfirm: setConfirm, journal: db.journal || [], publishedAll: db.published || {},
    comptes, chargerComptes,
    nouvelleSaison, restaurerDonnees,
    conditions: db.conditions || [], setConditions, generations: db.generations || {},
    ouvrirCondition: (id) => { setCondAOuvrir(id); setPage("conditions"); }, condAOuvrir, setCondAOuvrir, deadlines: db.deadlines || {}, setDeadlines, souhaits, decideSouhait,
    allPeople, monthTeams: db.monthTeams, setMonthTeams, badges: db.badges, setBadges,
    regles: R, setRegles, cells, notifs,
    espaceTest: ESPACE_TEST, changerEspace, creerSimulation, creerComptesTest, nettoyerTest, grillesTest: db.grillesTest || [], setGrillesTest,
    ouvrirRenfort: (c) => { setRenfortAOuvrir(c); setPage("renforts"); setSel(null); }, renfortAOuvrir, setRenfortAOuvrir,
    signalements, renforts, confirmerSignalement, refuserSignalement, lancerRenfort, ajouterRemplacants, choisirRenfort, annulerRenfort, nouvelleCaseRenfort, placerDirect,
    droits: mesDroits,
    changerMois: setMonth, covDay, setCovDay, exportJSON, importJSON, say, today: todayKey(), openMonth: (m) => { setMonth(m); setPage("planning"); },
  };
  const Page = { souhaits: SouhaitsPage, equipe: Equipe, trombinoscope: Trombinoscope, planning: Planning, couverture: Couverture, heures: Heures, demandes: Demandes, evenements: Evenements, export: Export, badges: Badges, historique: Historique, recrutement: Recrutement, reglages: Reglages, conditions: Conditions, renforts: Renforts, aujourdhui: Aujourdhui }[page];
  const moi = mode === "agent" ? findPerson(team, session.uid, session.pkey) || findPerson(Object.values(db.monthTeams).flat(), session.uid, session.pkey) : null;
  const nomAffiche = moi ? `${moi.first} ${(moi.last || "").toUpperCase()}`.trim() : session.name;
  const me = { id: session.id, name: nomAffiche, first: nomAffiche.split(" ")[0], last: nomAffiche.split(" ").slice(1).join(" ") };
  const saveLabel = save.s === "saving" ? <><Loader2 size={15} className="spin" />Enregistrement…</>
    : save.s === "error" ? <><AlertTriangle size={15} />Erreur d’enregistrement</>
      : loadError ? <><AlertTriangle size={15} />Hors ligne : rien n’est enregistré</>
        : <><CheckCircle2 size={15} className="i" />{save.at ? `Enregistré à ${save.at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "Tout est enregistré"}</>;

  return (
    <div className={`shell${isAdmin ? "" : " agent-shell"}${ESPACE_TEST ? " espace-test" : ""}`}>
      <header className="topbar hp-header">
        <div className={`side-brand compact hp-logo${isAdmin ? " m-only" : ""}`}><img className="logo" src={`${BASE}logo-handiplage-mot-bleu.svg`} alt="Handiplage" title="Handiplage · Planning des équipes" /></div>
        <div className="months" role="group" aria-label="Mois de la saison">
          {months.map((m) => (
            <button key={m} className="month" aria-pressed={m === mk} title={`${monthName(m)} : ${isAdmin ? STATE_LABEL[status(m)] : TEAM_LABEL[status(m)]} · ${monthDates(m, season.open, season.close).length} jours`} onClick={() => { setMonth(m); setSel(null); setConfirm(null); setCovDay(0); }}>
              <strong>{monthName(m)}</strong>
              <span><i className={`mdot ${DOT[status(m)]}`} />{isAdmin ? STATE_LABEL[status(m)] : TEAM_LABEL[status(m)]} · {monthDates(m, season.open, season.close).length} j</span>
            </button>
          ))}
        </div>
        <div className="top-spacer" />
        {isAdmin && presents.length > 0 && (
          <span className="presence" title="Autres responsables connectés en ce moment">
            {presents.slice(0, 3).map((p, i) => <span key={i} className="presence-chip"><i />{(p.name || "Responsable").split("@")[0]}{months.includes(p.month) ? ` · ${monthName(p.month).toLowerCase()}` : ""}</span>)}
            {presents.length > 3 && <span className="presence-chip">+{presents.length - 3}</span>}
          </span>
        )}
        {isAdmin && <span className={`save ${save.s}${loadError ? " error" : ""}`} role="status">{saveLabel}</span>}
        {!isAdmin && loadError && <span className="save error" role="status"><AlertTriangle size={15} />Hors ligne : planning indisponible</span>}
        {isAdmin && peutModifier && (() => {
          const m = mName.toLowerCase();
          const CONF = {
            regen: [`Régénérer ${m} ? Les modifications faites à la main seront perdues.`, "Régénérer", () => generate(true)],
            regenAll: ["Régénérer tous les brouillons de la saison ? Les mois publiés et clôturés ne sont pas touchés.", "Régénérer", () => generateAll(true)],
            publish: [`Publier ${m} ? L’équipe le verra dans son espace.${(() => {
              const ob = plan ? verifierConditions(db.conditions, team, dates, plan, season.minHalf, mk).filter((v) => v.force === "obligatoire").length : 0;
              const t = [lowCount && accord(lowCount, `${lowCount} demi-journée(s) sous le minimum`), ob && accord(ob, `${ob} condition(s) obligatoire(s) non respectée(s)`)].filter(Boolean);
              return t.length ? ` Attention : ${t.join(" et ")}.` : "";
            })()}`, "Publier", publish],
            unpublish: [`Repasser ${m} en brouillon ? L’équipe ne le verra plus.`, "Repasser en brouillon", unpublish],
            close: [`Clôturer ${m} ? Il sera figé pour la paie et ne pourra plus être modifié.`, "Clôturer", close],
          };
          if (confirm && CONF[confirm]) {
            const [q, l, act] = CONF[confirm];
            return (
              <span className="confirm" role="group" aria-label="Confirmer">
                <span>{q}</span>
                <button className="btn btn-primary btn-sm" onClick={act}><Check size={15} />{l}</button>
                <button className="icon-btn" aria-label="Annuler" onClick={() => setConfirm(null)}><X size={16} /></button>
              </span>
            );
          }
          if (archived) return <span className="chip ok lg"><Lock size={14} />Clôturé le {archived.validatedAt}</span>;
          if (!plan) return <button className="btn btn-primary" onClick={generate}><Wand2 size={17} />Générer {m}</button>;
          if (ended) return <button className="btn btn-primary" onClick={() => setConfirm("close")}><Lock size={16} />Clôturer {m}</button>;
          if (state === "publie") return <span className="chip ok lg"><CheckCircle2 size={15} />Publié le {published.at}</span>;
          return <button className="btn btn-primary" onClick={() => setConfirm("publish")}><Send size={16} />Publier {m}</button>;
        })()}
        {isAdmin && <span className="hp-actions admin"><EspaceBtn /><button className="hp-profil" onClick={() => setProfileOpen(true)} aria-label="Mon profil" title="Mon profil"><IconeProfil uid={session.uid} icone={`${BASE}icone-mon-compte.svg`} /></button><button className="hp-deco" onClick={deconnexion}><LogOut size={15} /><span>Déconnexion</span></button><Horloge /></span>}
        {!isAdmin && <>
          <span className="hp-actions">
            {mode === "lecture" && <EspaceBtn />}
            <button className="hp-profil" onClick={() => setProfileOpen(true)} aria-label="Mon profil" title="Mon profil"><IconeProfil uid={session.uid} icone={`${BASE}icone-mon-compte.svg`} /></button>
            <button className="hp-deco" onClick={deconnexion} aria-label="Déconnexion"><LogOut size={15} /><span>Déconnexion</span></button>
            <Horloge />
          </span>
        </>}
      </header>
      {isAdmin && (
        <aside className="side" aria-label="Navigation">
          <div className="side-sub side-saison">CCAS Antibes · saison {seasonYear(season)}</div>
          <nav className="nav">
            {NAV.map(([g, items]) => (
              <div className="nav-group" key={g}>
                <p>{g}</p>
                {items.map(([id, label, Icon, extra]) => (
                  <button key={id} className="nav-item" aria-current={groupeDe(page) === id ? "page" : undefined} onClick={() => { setPage(entree(id)); setSel(null); }}>
                    <Icon size={18} strokeWidth={1.9} />{label}
                    {extra != null && (typeof extra === "object" ? (extra.count ? <span className="nav-count">{extra.count}</span> : <span className="nav-hint warn">{extra.warn}</span>) : <span className="nav-hint">{extra}</span>)}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="side-foot">
            <button className="profile-btn" onClick={() => setProfileOpen(true)} aria-label="Mon profil">
              <AvatarCompte a={me} uid={session.uid} size={32} /><span className="who">{nomAffiche}<span>Mon profil</span></span>
            </button>
          </div>
        </aside>
      )}

      <div className="main">

        {conflict && (
          <div className="conflict-bar" role="alert">
            <AlertTriangle size={17} />
            <span>Vos dernières modifications n’ont pas pu être fusionnées avec celles d’un autre responsable. Pour ne rien écraser, elles n’ont pas été enregistrées.</span>
            <button className="btn btn-primary btn-sm" onClick={() => fetchState(false)}>Recharger les données à jour</button>
          </div>
        )}
        <main className="page">
          {isAdmin ? <>{GROUPES[groupeDe(page)] && <SousOnglets onglets={GROUPES[groupeDe(page)]} page={page} aller={(id) => { setPage(id); setSel(null); }} />}<Page {...ctx} /></>
            : mode === "lecture" ? <Lecture {...{ team, plan, dates, mk, mName, season, dayNotes: dayNotesAff, happenings: happenings.filter((e) => e.statut !== "brouillon"), today: todayKey(), monthStatus: status(mk) }} />
            : <Agent me={findPerson(team, session.uid, session.pkey)} prenom={moi?.first || (session.name && !session.name.includes("@") ? session.name.split(" ")[0] : "")} myUid={session.uid} myPkey={session.pkey} {...{ team, plan, dates, mName, evenements: evtEquipe, requests, submit, archives: db.archives, monthTeams: db.monthTeams, today: todayKey(), months, mk, setMonth, monthStatus: (m) => TEAM_LABEL[status(m)], souhaits, submitSouhait, retirerSouhait, deadlines: db.deadlines || {}, notifs, marquerVus, signalements, signalerAbsence, retirerSignalement, renforts, repondreRenfort, regles: R, say }} />}
        </main>
      </div>

      {isAdmin && (() => {
        // Téléphone : les 4 écrans du quotidien à portée du pouce (Aujourd’hui d’abord), le reste dans « Plus »
        const all = NAV.flatMap(([, items]) => items), byId = Object.fromEntries(all.map((x) => [x[0], x]));
        // Onglets du téléphone : ceux du profil (ex. recrutement seul), complétés jusqu'à 4 par d'autres pages permises
        const MAIN_DEFAUT = ["aujourdhui", "planning", "demandes", "equipe"];
        const MAIN = [...MAIN_DEFAUT.filter((id) => byId[id]), ...all.map((x) => x[0]).filter((id) => !MAIN_DEFAUT.includes(id))].slice(0, 4);
        const go = (id) => { setPage(entree(id)); setSel(null); setMoreOpen(false); window.scrollTo(0, 0); };
        const inMore = !MAIN.includes(groupeDe(page));
        return (
          <>
            <nav className="tabbar" aria-label="Navigation principale">
              {MAIN.map((id) => {
                const [, label, Icon, extra] = byId[id];
                const dot = extra && typeof extra === "object" ? (extra.count || (extra.warn ? "!" : null)) : null;
                return (
                  <button key={id} aria-current={groupeDe(page) === id && !moreOpen ? "page" : undefined} onClick={() => go(id)}>
                    <Icon size={21} strokeWidth={1.9} />{label}
                    {dot != null && <i className={`tab-dot${extra.warn ? " warn" : ""}`}>{dot}</i>}
                  </button>
                );
              })}
              <button aria-current={inMore || moreOpen ? "page" : undefined} aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
                <Menu size={21} strokeWidth={1.9} />{inMore && !moreOpen ? (byId[groupeDe(page)]?.[1] || "Plus") : "Plus"}
              </button>
            </nav>
            {moreOpen && (
              <div className="more-wrap" onClick={() => setMoreOpen(false)}>
                <div className="more-sheet" role="dialog" aria-label="Plus" onClick={(e) => e.stopPropagation()}>
                  <div className="more-grip" aria-hidden="true" />
                  <div className="more-grid">
                    {all.filter(([id]) => !MAIN.includes(id)).map(([id, label, Icon, extra]) => (
                      <button key={id} className="more-tile" aria-current={groupeDe(page) === id ? "page" : undefined} onClick={() => go(id)}>
                        <Icon size={22} strokeWidth={1.8} /><b>{label}</b>
                        {extra != null && typeof extra !== "object" && <span>{extra}</span>}
                      </button>
                    ))}
                  </div>
                  <div className="more-list">
                    <a href={`${RESERVATION_URL}choix.html`}><ArrowLeftRight size={18} />Changer d’espace</a>
                    <button onClick={() => { setMoreOpen(false); setProfileOpen(true); }}><UserRound size={18} />Mon profil<span className="muted">{nomAffiche}</span></button>
                    <button className="danger" onClick={() => { setMoreOpen(false); deconnexion(); }}><LogOut size={18} />Se déconnecter</button>
                  </div>
                  <p className="more-foot">CCAS Antibes · saison {seasonYear(season)}</p>
                </div>
              </div>
            )}
          </>
        );
      })()}
      {profileOpen && <Profile session={{ ...session, name: nomAffiche }} moi={moi || me} say={say} profile={profile} setProfile={(p) => setProfiles({ ...profiles, [session.id]: p })} changePassword={changePassword} onClose={() => setProfileOpen(false)} />}
      {ESPACE_TEST && <div className="bandeau-test" role="note"><b>ESPACE DE TEST</b><span>rien ici ne touche le vrai planning</span>{isAdmin && <button onClick={() => changerEspace(false)}>Quitter</button>}</div>}
      {toast && <div className="toast" role="status"><Check size={17} />{toast.msg}{toast.undo && <button onClick={() => { toast.undo(); setToast(null); }}>Annuler</button>}</div>}
    </div>
  );
}

