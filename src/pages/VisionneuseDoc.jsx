import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCw, Maximize2, X, Check, ExternalLink } from "lucide-react";

// Type d'affichage d'après le nom du fichier (l'espace de fichiers n'accepte que images et PDF)
export function genreFichier(d) {
  const n = String(d.chemin || d.nom_fichier || "").toLowerCase();
  if (/\.pdf$/.test(n)) return "pdf";
  if (/\.(heic|heif)$/.test(n)) return "autre";       // non affichable par la plupart des navigateurs
  return "image";
}

/* Visionneuse quasi plein écran (même principe que la vérification des justificatifs du site Réservations) :
   lire le document, zoomer / pivoter, puis le valider ou le refuser avec un motif.
   Après une décision, passe au document suivant encore à vérifier. */
export default function VisionneuseDoc({ docs, urls, chargerUrl, depart, titre, libelles, onDecider, fermer }) {
  const dlg = useRef(null);
  const stage = useRef(null);
  const [idx, setIdx] = useState(Math.max(0, depart));
  const [rot, setRot] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [refus, setRefus] = useState(false);
  const [motif, setMotif] = useState("");
  const [occupe, setOccupe] = useState(false);
  const drag = useRef(null);

  const d = docs[idx];
  const genre = d ? genreFichier(d) : null;
  const lien = d ? urls[d.id] : null;
  const url = lien && lien !== "erreur" ? lien : null;

  useEffect(() => { dlg.current?.showModal(); }, []);
  useEffect(() => { setRot(0); setZoom(false); setRefus(false); setMotif(""); }, [idx]);
  // Le fichier n'est demandé qu'au moment où il est affiché
  useEffect(() => { if (d && (!urls[d.id] || urls[d.id] === "erreur")) chargerUrl(d); }, [d?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;

  const aller = (i) => setIdx((i + docs.length) % docs.length);
  const zoomSur = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    setZoom(true);
    requestAnimationFrame(() => {
      const s = stage.current; if (!s) return;
      s.scrollLeft = fx * s.scrollWidth - s.clientWidth / 2;
      s.scrollTop = fy * s.scrollHeight - s.clientHeight / 2;
    });
  };
  const decider = async (ok) => {
    if (!ok && !refus) { setRefus(true); return; }
    if (!ok && !motif.trim()) return;
    setOccupe(true);
    const fait = await onDecider(d, ok, motif.trim());
    setOccupe(false);
    if (!fait) return;
    // Document suivant encore à vérifier, sinon on ferme
    const suivant = docs.findIndex((x, i) => i !== idx && x.statut === "a_verifier" && x.id !== d.id);
    if (suivant >= 0) setIdx(suivant); else fermer();
  };
  const statut = { valide: ["Validé", "ok"], refuse: ["Refusé", "ko"] }[d.statut] || ["À vérifier", "wait"];

  return (
    <dialog ref={dlg} className="vd" aria-label={`${titre} : ${libelles[d.type]}`}
      onCancel={(e) => { e.preventDefault(); fermer(); }}
      onClick={(e) => { if (e.target === dlg.current) fermer(); }}
      onKeyDown={(e) => {
        if (e.target.tagName === "INPUT") return;
        if (e.key === "ArrowRight") aller(idx + 1);
        if (e.key === "ArrowLeft") aller(idx - 1);
      }}>
      <div className="vd-bar">
        <div className="vd-titre">
          <b>{titre}</b>
          <span className="vd-doc">{libelles[d.type]}</span>
          <span className={`vd-statut vd-statut-${statut[1]}`}>{statut[0]}</span>
        </div>
        {docs.length > 1 && (
          <div className="vd-nav">
            <button type="button" className="vd-tool" onClick={() => aller(idx - 1)} aria-label="Document précédent"><ChevronLeft size={20} /></button>
            <span aria-live="polite">{idx + 1} / {docs.length}</span>
            <button type="button" className="vd-tool" onClick={() => aller(idx + 1)} aria-label="Document suivant"><ChevronRight size={20} /></button>
          </div>
        )}
        <div className="vd-tools">
          {genre === "image" && <>
            <button type="button" className="vd-tool" onClick={() => setRot((r) => (r + 90) % 360)} title="Pivoter de 90°" aria-label="Pivoter de 90 degrés"><RotateCw size={19} /></button>
            <button type="button" className="vd-tool" onClick={() => setZoom((z) => !z)} title="Taille réelle / ajuster" aria-label="Zoom"><Maximize2 size={18} /></button>
          </>}
          {url && <a className="vd-tool" href={url} target="_blank" rel="noopener noreferrer" title="Ouvrir dans un onglet" aria-label="Ouvrir dans un nouvel onglet"><ExternalLink size={18} /></a>}
          <button type="button" className="vd-tool" onClick={fermer} aria-label="Fermer" autoFocus><X size={20} /></button>
        </div>
      </div>

      <div ref={stage} className={`vd-stage${zoom ? " zoom" : ""}`}
        onPointerDown={(e) => {
          if (!zoom || e.button !== 0) return;
          drag.current = { x: e.clientX, y: e.clientY, sl: stage.current.scrollLeft, st: stage.current.scrollTop };
          stage.current.setPointerCapture(e.pointerId); stage.current.classList.add("grabbing"); e.preventDefault();
        }}
        onPointerMove={(e) => {
          const g = drag.current; if (!g) return;
          stage.current.scrollLeft = g.sl - (e.clientX - g.x);
          stage.current.scrollTop = g.st - (e.clientY - g.y);
        }}
        onPointerUp={() => { drag.current = null; stage.current.classList.remove("grabbing"); }}
        onPointerCancel={() => { drag.current = null; stage.current.classList.remove("grabbing"); }}
        onDoubleClick={() => zoom && setZoom(false)}>
        {!lien && <p className="vd-vide">Chargement…</p>}
        {lien === "erreur" && <p className="vd-vide">Le document n’a pas pu être chargé. Fermez puis rouvrez-le pour réessayer.</p>}
        {url && genre === "image" && (
          <img key={d.id} className={`vd-img${rot % 180 ? " quart" : ""}`} src={url} alt={`${libelles[d.type]} : ${d.nom_fichier}`} draggable={false}
            style={rot ? { transform: `rotate(${rot}deg)` } : undefined} onClick={(e) => !zoom && zoomSur(e)} />
        )}
        {url && genre === "pdf" && <iframe key={d.id} className="vd-pdf" src={url} title={`${libelles[d.type]} (PDF)`} />}
        {url && genre === "autre" && (
          <p className="vd-vide">Ce format (photo HEIC d’iPhone) ne s’affiche pas dans le navigateur.<br />
            <a href={url} target="_blank" rel="noopener noreferrer">Télécharger le fichier</a> pour le consulter.</p>
        )}
      </div>

      <div className="vd-foot">
        <span className="vd-nom">{d.nom_fichier}{d.statut === "refuse" && d.motif_refus ? ` · motif : ${d.motif_refus}` : ""}</span>
        <div className="vd-actions">
          {refus && (
            <input className="input vd-motif" autoFocus placeholder="Motif du refus (vu par la recrue)" aria-label="Motif du refus"
              value={motif} onChange={(e) => setMotif(e.target.value)} onKeyDown={(e) => e.key === "Enter" && decider(false)} />
          )}
          <button type="button" className="vd-btn vd-refuser" disabled={occupe || d.statut === "refuse" || (refus && !motif.trim())} onClick={() => decider(false)}>
            <X size={17} />{refus ? "Confirmer le refus" : "Refuser"}
          </button>
          <button type="button" className="vd-btn vd-valider" disabled={occupe || d.statut === "valide"} onClick={() => decider(true)}>
            <Check size={17} />Document valable
          </button>
        </div>
      </div>
    </dialog>
  );
}
