import React, { useRef, useState } from "react";
import { Camera, Trash2, Loader2, Contact, X } from "lucide-react";
import { ROLES, deM } from "../data.js";
import { PageHead, Panel, Avatar } from "../ui.jsx";
import { usePhotos, deposerPhoto, retirerPhoto, trombiIndisponible } from "../trombi.js";
import { recadrerPhoto } from "../recadreur.js";

/* Trombinoscope : l'équipe du mois, regroupée par fonction. Photo dédiée (accord de la personne), sinon les initiales. */
const GROUPES = [["chef", "Chef·fes d’équipe"], ["agent", "Handiplagistes"], ["adm", "Administratif"]];
const ACCORD = "La personne est d’accord pour que cette photo soit visible par l’équipe (handiplagistes et responsables).";

const parNom = (a, b) => (a.last || "").localeCompare(b.last || "", "fr") || (a.first || "").localeCompare(b.first || "", "fr");

/* Choisir un fichier → recadrer → envoyer. Renvoie true si une photo a été enregistrée. */
async function choisirEtDeposer(fichier, uid, say) {
  try {
    const blob = await recadrerPhoto(fichier);
    if (!blob) return false;
    await deposerPhoto(uid, blob);
    return true;
  } catch (e) { say(e.message || "Photo non enregistrée."); return false; }
}

/* Grille de cartes (page des responsables et espace des handiplagistes) */
export function TrombiGrille({ team, photos, moiUid, actions, ouvrir }) {
  return GROUPES.map(([role, titre]) => {
    const l = team.filter((a) => a.role === role && (a.first || a.last)).sort(parNom);
    if (!l.length) return null;
    return (
      <section key={role} className="trombi-groupe" aria-labelledby={`trombi-${role}`}>
        <h2 id={`trombi-${role}`} className="trombi-titre">{titre} <span className="muted">· {l.length}</span></h2>
        <ul className="trombi-grille">
          {l.map((a) => {
            const p = a.uid ? photos[a.uid] : null;
            return (
              <li key={a.id} className={`trombi-carte${a.uid && a.uid === moiUid ? " moi" : ""}`}>
                {(() => {
                  const corps = <>
                    <span className="trombi-photo">{p ? <img src={p.url} alt="" loading="lazy" /> : <Avatar a={a} size={96} />}</span>
                    <span className="trombi-nom">{a.first} <b>{(a.last || "").toUpperCase()}</b>{a.uid && a.uid === moiUid && <span className="chip brand trombi-moi">moi</span>}</span>
                    <span className="trombi-fonction">{ROLES[a.role]?.label || a.role}</span>
                  </>;
                  return ouvrir ? <button type="button" className="trombi-lien" onClick={() => ouvrir(a)} title="Ouvrir la fiche dans Équipe">{corps}</button> : corps;
                })()}
                {actions && actions(a, p)}
              </li>
            );
          })}
        </ul>
      </section>
    );
  });
}

/* Page des responsables */
export default function Trombinoscope({ team, mName, setPage, say }) {
  const photos = usePhotos();
  const [occupe, setOccupe] = useState(null);
  const [depot, setDepot] = useState(null);      // fiche pour laquelle on confirme l'accord avant de choisir la photo
  const [retrait, setRetrait] = useState(null);  // { a, motif }
  const fichier = useRef(null);
  const avecPhoto = team.filter((a) => a.uid && photos[a.uid]).length;
  const sansCompte = team.filter((a) => !a.uid).length;

  const ouvrirFiche = (a) => {
    setPage("equipe");
    setTimeout(() => { const tr = document.getElementById(`eq-${a.id}`); if (tr) { tr.scrollIntoView({ block: "center" }); tr.classList.add("eq-repere"); tr.querySelector("input")?.focus(); setTimeout(() => tr.classList.remove("eq-repere"), 2500); } }, 150);
  };
  const actions = (a, p) => (
    <span className="trombi-actions">
      {a.uid && <button className="btn btn-quiet btn-sm" disabled={occupe === a.uid} onClick={() => setDepot(a)} aria-label={`${p ? "Changer" : "Déposer"} la photo de ${a.first} ${a.last}`}>{occupe === a.uid ? <Loader2 size={14} className="spin" /> : <Camera size={14} />}{p ? "Changer" : "Photo"}</button>}
      {p && <button className="btn btn-quiet btn-sm" onClick={() => setRetrait({ a, motif: "" })} aria-label={`Retirer la photo de ${a.first} ${a.last}`}><Trash2 size={14} />Retirer</button>}
    </span>
  );

  return (
    <>
      <PageHead title={`Trombinoscope ${deM(mName)}`} sub="L’équipe du mois, avec la photo que chaque personne a choisie. Cliquez sur une personne pour ouvrir sa fiche. Les handiplagistes voient la même page dans leur espace (onglet Équipe)." />
      {trombiIndisponible() && <div className="note warn" style={{ marginBottom: 16 }}><span>Les photos apparaîtront une fois la migration « trombinoscope » exécutée dans Supabase.</span></div>}
      <p className="muted small" style={{ margin: "0 0 14px" }}>
        {avecPhoto} photo{avecPhoto > 1 ? "s" : ""} sur {team.length} personne{team.length > 1 ? "s" : ""}.
        {sansCompte > 0 && ` ${sansCompte} personne${sansCompte > 1 ? "s" : ""} sans compte : pas de photo possible tant que la fiche n’est pas reliée à un compte (page Équipe).`}
      </p>
      {team.length === 0 ? <Panel title="Équipe vide"><p className="muted" style={{ margin: 0 }}>Ajoutez des personnes dans Équipe.</p></Panel>
        : <TrombiGrille team={team} photos={photos} actions={actions} ouvrir={ouvrirFiche} />}

      <input ref={fichier} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        const a = depot; setDepot(null);
        if (!f || !a) return;
        setOccupe(a.uid);
        if (await choisirEtDeposer(f, a.uid, say)) say(`Photo de ${a.first} enregistrée.`);
        setOccupe(null);
      }} />

      {depot && (
        <div className="drawer-wrap" onClick={() => setDepot(null)}>
          <div className="trombi-dialogue" role="dialog" aria-modal="true" aria-labelledby="trombi-dep-t" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head"><h2 id="trombi-dep-t">Photo de {depot.first} {(depot.last || "").toUpperCase()}</h2><div className="right"><button className="icon-btn" aria-label="Fermer" onClick={() => setDepot(null)}><X size={18} /></button></div></div>
            <div className="panel-body stack" style={{ gap: 12 }}>
              <p style={{ margin: 0 }}>{ACCORD}</p>
              <p className="muted small" style={{ margin: 0 }}>La personne pourra changer ou retirer cette photo depuis son espace.</p>
              <div className="rf-acts">
                <button className="btn btn-primary" autoFocus onClick={() => fichier.current?.click()}><Camera size={15} />Oui, choisir la photo</button>
                <button className="btn btn-quiet" onClick={() => setDepot(null)}>Annuler</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {retrait && (
        <div className="drawer-wrap" onClick={() => setRetrait(null)}>
          <div className="trombi-dialogue" role="dialog" aria-modal="true" aria-labelledby="trombi-ret-t" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head"><h2 id="trombi-ret-t">Retirer la photo de {retrait.a.first}</h2><div className="right"><button className="icon-btn" aria-label="Fermer" onClick={() => setRetrait(null)}><X size={18} /></button></div></div>
            <div className="panel-body stack" style={{ gap: 12 }}>
              <label className="field"><span className="field-label">Motif (envoyé par e-mail à la personne)</span>
                <textarea className="input" rows={2} maxLength={300} autoFocus value={retrait.motif} placeholder="ex. photo floue, visage peu visible" onChange={(e) => setRetrait({ ...retrait, motif: e.target.value })} /></label>
              <div className="rf-acts">
                <button className="btn btn-primary" disabled={!retrait.motif.trim() || occupe} onClick={async () => {
                  const { a, motif } = retrait; setOccupe(a.uid);
                  try { await retirerPhoto(a.uid, motif.trim()); say(`Photo de ${a.first} retirée. Un e-mail lui demande d’en déposer une autre.`); setRetrait(null); }
                  catch (e) { say(e.message); }
                  setOccupe(null);
                }}><Trash2 size={15} />Retirer et prévenir</button>
                <button className="btn btn-quiet" onClick={() => setRetrait(null)}>Annuler</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* « Ma photo » : la personne dépose, change ou retire sa photo (espace agent et Mon profil) */
export function MaPhoto({ uid, personne, say, compact }) {
  const photos = usePhotos();
  const p = uid ? photos[uid] : null;
  const [accord, setAccord] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const fichier = useRef(null);
  if (!uid) return null;
  const choisir = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setOccupe(true);
    if (await choisirEtDeposer(f, uid, say)) { say("Photo enregistrée : elle apparaît dans le trombinoscope."); setAccord(false); }
    setOccupe(false);
  };
  return (
    <div className={`ma-photo${compact ? " compact" : ""}`}>
      <span className="trombi-photo petite">{p ? <img src={p.url} alt="Ma photo" /> : <Avatar a={personne} size={72} />}</span>
      <div className="stack" style={{ gap: 8, minWidth: 0 }}>
        <b>Ma photo du trombinoscope</b>
        {p ? (
          <>
            <span className="muted small">Visible par l’équipe (handiplagistes et responsables). Vous pouvez la changer ou la retirer quand vous voulez.</span>
            <span className="rf-acts">
              <button className="btn btn-ghost btn-sm" disabled={occupe} onClick={() => fichier.current?.click()}>{occupe ? <Loader2 size={15} className="spin" /> : <Camera size={15} />}Changer</button>
              <button className="btn btn-quiet btn-sm" disabled={occupe} onClick={async () => { setOccupe(true); try { await retirerPhoto(uid); say("Photo retirée du trombinoscope."); } catch (x) { say(x.message); } setOccupe(false); }}><Trash2 size={15} />Retirer</button>
            </span>
          </>
        ) : (
          <>
            <span className="muted small">Facultatif. Une photo bien cadrée et souriante, d’identité ou non.</span>
            <label className="check-line small"><input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} /> J’accepte que ma photo soit visible par l’équipe (handiplagistes et responsables).</label>
            <span><button className="btn btn-ghost btn-sm" disabled={!accord || occupe} onClick={() => fichier.current?.click()}>{occupe ? <Loader2 size={15} className="spin" /> : <Camera size={15} />}Ajouter ma photo</button></span>
          </>
        )}
      </div>
      <input ref={fichier} type="file" accept="image/*" hidden onChange={choisir} />
    </div>
  );
}

/* Espace agent : onglet « Équipe » (téléphone) / carte « Mon équipe » (ordinateur) */
export function MonEquipe({ team, mName, moiUid, moi, say }) {
  const photos = usePhotos();
  return (
    <Panel title={<><Contact size={15} style={{ verticalAlign: -2 }} /> Mon équipe {deM(mName)}</>}>
      <MaPhoto uid={moiUid} personne={moi || { first: "", last: "" }} say={say} />
      {team.length === 0 ? <p className="muted" style={{ margin: "14px 0 0" }}>L’équipe {deM(mName)} n’est pas encore connue.</p>
        : <div className="trombi-agent"><TrombiGrille team={team} photos={photos} moiUid={moiUid} /></div>}
    </Panel>
  );
}

/* Avatar d'un compte : sa photo du trombinoscope si elle existe, sinon les initiales */
export function AvatarCompte({ a, uid, size = 32 }) {
  const photos = usePhotos();
  return <Avatar a={a} size={size} photo={uid ? photos[uid]?.url : null} />;
}

/* Icône du bouton « Mon profil » (en haut à droite) : la photo du trombinoscope, sinon l'icône habituelle */
export function IconeProfil({ uid, icone }) {
  const photos = usePhotos();
  const url = uid ? photos[uid]?.url : null;
  return url ? <img className="hp-profil-photo" src={url} alt="" /> : <img src={icone} alt="" />;
}
