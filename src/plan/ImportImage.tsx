// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre d'import d'une image de fond, comme dans Trikker : on voit les pages du PDF et on
// choisit celle qu'on veut, puis on recoupe (cadre à tirer), on zoome, on tourne d'un quart de
// tour, et on place la partie gardée sur la feuille A4 ou A3 du plan (ou telle quelle).

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as EvtPointeur } from 'react';
import { ArrowLeft, Maximize, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { lirePagePdf, miniaturePdf, recouperImageLue, tournerImageLue, type DocumentPdf, type ImageLue, type Recadrage } from './fond';
import { t } from '../langues';
import { formatNombre } from '../modele/format';
import { UNITES_PROPOSEES } from './dxf';

export type SourceImport =
  | { genre: 'pdf'; doc: DocumentPdf }
  | { genre: 'image'; lue: ImageLue }
  /** Plan DXF : taille réelle connue d'après l'unité du dessin (en mm), que l'on peut corriger. */
  | { genre: 'dxf'; lue: ImageLue; unite: number; uniteFichier: number | null };

/** Nombre de pages montrées en petit (au-delà, on tape le numéro). */
const PAGES_MAX = 60;
/** Taille d'une poignée du cadre (pixels d'écran). */
const POIGNEE = 12;
const TOUT: Recadrage = { x: 0, y: 0, l: 1, h: 1 };

type Bord = 'n' | 's' | 'e' | 'o' | 'ne' | 'no' | 'se' | 'so';
type Glisse =
  | { mode: 'bord'; bord: Bord }
  | { mode: 'deplacer'; x: number; y: number; r: Recadrage }
  | { mode: 'vue'; x: number; y: number; tx: number; ty: number };

export function ImportImage({
  source,
  fermer,
  placer,
}: {
  source: SourceImport;
  fermer: () => void;
  placer: (lue: ImageLue, feuille: 'A4' | 'A3' | null) => void;
}) {
  const pdf = source.genre === 'pdf' ? source.doc : null;
  const [lue, setLue] = useState<ImageLue | null>(source.genre === 'pdf' ? null : source.lue);
  const dxf = source.genre === 'dxf' ? source : null;
  const [unite, setUnite] = useState(dxf?.unite ?? 1);
  /** Autre unité choisie : l'image garde son dessin, seule sa taille réelle change. */
  const changerUnite = (u: number) => {
    setLue((l) => (l ? { ...l, largeur: (l.largeur * u) / unite, hauteur: (l.hauteur * u) / unite } : l));
    setUnite(u);
  };
  const [miniatures, setMiniatures] = useState<string[]>([]);
  const [numero, setNumero] = useState(1);
  const [attente, setAttente] = useState(false);
  const [cadre, setCadre] = useState<Recadrage>(TOUT);

  // PDF d'une seule page : directement au recadrage.
  useEffect(() => {
    if (pdf && pdf.numPages === 1) void choisirPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf]);

  // Petites images des pages, l'une après l'autre.
  useEffect(() => {
    if (!pdf || pdf.numPages === 1) return;
    let arret = false;
    void (async () => {
      const liste: string[] = [];
      for (let n = 1; n <= Math.min(pdf.numPages, PAGES_MAX) && !arret; n++) {
        liste.push(await miniaturePdf(pdf, n));
        if (!arret) setMiniatures([...liste]);
      }
    })();
    return () => {
      arret = true;
    };
  }, [pdf]);

  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [fermer]);

  async function choisirPage(n: number) {
    if (!pdf) return;
    setAttente(true);
    try {
      setNumero(n);
      setLue(await lirePagePdf(pdf, n));
      setCadre(TOUT);
    } finally {
      setAttente(false);
    }
  }

  const tourner = async () => {
    if (!lue) return;
    setAttente(true);
    try {
      setLue(await tournerImageLue(lue));
      // Le cadre tourne avec l'image.
      setCadre((c) => ({ x: 1 - c.y - c.h, y: c.x, l: c.h, h: c.l }));
    } finally {
      setAttente(false);
    }
  };

  const valider = async (feuille: 'A4' | 'A3' | null) => {
    if (!lue) return;
    setAttente(true);
    try {
      placer(await recouperImageLue(lue, cadre), feuille);
    } finally {
      setAttente(false);
    }
  };

  const titre =
    pdf && !lue
      ? t('Choisissez la page du PDF ({numPages} pages)', { numPages: pdf.numPages })
      : t('Recoupez l’image : tirez les bords du cadre');

  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <section className="fenetre fenetre-import" role="dialog" aria-modal="true" aria-label={t('Image de fond')}>
        <header>
          <h2>{titre}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        {pdf && !lue ? (
          <div className="import-pages">
            {Array.from({ length: Math.min(pdf.numPages, PAGES_MAX) }, (_, i) => (
              <button
                key={i}
                type="button"
                className="import-page"
                disabled={attente}
                onClick={() => void choisirPage(i + 1)}
                aria-label={t('Page {v1}', { v1: i + 1 })}
              >
                {miniatures[i] ? <img src={miniatures[i]} alt="" /> : <span className="import-attente">…</span>}
                <span>{t('Page {n}', { n: i + 1 })}</span>
              </button>
            ))}
            {pdf.numPages > PAGES_MAX && (
              <label className="import-numero">
                {t('Autre page (1 à {n}) :', { n: pdf.numPages })}{' '}
                <input
                  type="number"
                  min={1}
                  max={pdf.numPages}
                  onKeyDown={(e) => {
                    const n = Math.round(Number(e.currentTarget.value));
                    if (e.key === 'Enter' && n >= 1 && n <= pdf.numPages) void choisirPage(n);
                  }}
                />
              </label>
            )}
          </div>
        ) : lue ? (
          <Recadreur lue={lue} cadre={cadre} changer={setCadre} />
        ) : (
          <p className="aide-fenetre">{t('Ouverture…')}</p>
        )}
        {lue?.incomplete && (
          <p className="alerte-plan" role="alert">
            {t(
              'Une partie de cette page n’a pas pu être lue : des images peuvent manquer. Prenez une photo ou une capture de la page, puis importez cette image.',
            )}
          </p>
        )}
        <footer className="import-actions">
          {lue && pdf && pdf.numPages > 1 && (
            <button type="button" className="bouton" disabled={attente} onClick={() => setLue(null)}>
              <ArrowLeft size={16} /> {t('Autre page (page {n})', { n: numero })}
            </button>
          )}
          {lue && dxf && (
            <label className="import-unite">
              {t('Plan DXF de {l} m sur {h} m, unité :', {
                l: formatNombre(Math.round((lue.largeur * cadre.l) / 100) / 10),
                h: formatNombre(Math.round((lue.hauteur * cadre.h) / 100) / 10),
              })}{' '}
              <select value={unite} disabled={attente} onChange={(e) => changerUnite(Number(e.target.value))}>
                {UNITES_PROPOSEES.map((u) => (
                  <option key={u} value={u}>
                    {u === 1 ? t('millimètre') : u === 10 ? t('centimètre') : t('mètre')}
                    {u === dxf.uniteFichier ? ' ' + t('(celle du fichier)') : ''}
                  </option>
                ))}
                {dxf.uniteFichier !== null && !(UNITES_PROPOSEES as readonly number[]).includes(dxf.uniteFichier) && (
                  <option value={dxf.uniteFichier}>{t('celle du fichier')}</option>
                )}
              </select>
            </label>
          )}
          {lue && (
            <>
              <button type="button" className="bouton" disabled={attente} onClick={() => void tourner()}>
                <RotateCw size={16} /> {t('Quart de tour')}
              </button>
              <button type="button" className="bouton" disabled={attente} onClick={() => setCadre(TOUT)}>
                {t('Tout garder')}
              </button>
              <span className="import-espace" />
              <button
                type="button"
                className={dxf ? 'bouton bouton-principal' : 'bouton'}
                disabled={attente}
                onClick={() => void valider(null)}
              >
                {dxf ? t('Placer à la vraie taille') : t('Placer sans ajuster')}
              </button>
              <button type="button" className="bouton bouton-principal" disabled={attente} onClick={() => void valider('A4')}>
                {t('Placer sur la feuille A4')}
              </button>
              <button type="button" className="bouton bouton-principal" disabled={attente} onClick={() => void valider('A3')}>
                {t('Placer sur la feuille A3')}
              </button>
            </>
          )}
          {!lue && (
            <button type="button" className="bouton" onClick={fermer}>
              {t('Annuler')}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}

/** L'image en grand, avec le cadre à recouper ; molette ou boutons pour zoomer, glisser à côté du cadre pour déplacer la vue. */
function Recadreur({ lue, cadre, changer }: { lue: ImageLue; cadre: Recadrage; changer: (c: Recadrage) => void }) {
  const zone = useRef<HTMLDivElement>(null);
  const [taille, setTaille] = useState({ l: 0, h: 0 });
  const [vue, setVue] = useState({ s: 1, tx: 0, ty: 0 });
  const glisse = useRef<Glisse | null>(null);
  const L = lue.largeur;
  const H = lue.hauteur;

  const toutVoir = (l = taille.l, h = taille.h) => {
    if (!l || !h) return;
    const s = Math.min((l - 40) / L, (h - 40) / H);
    setVue({ s, tx: (l - L * s) / 2, ty: (h - H * s) / 2 });
  };

  useLayoutEffect(() => {
    const el = zone.current;
    if (!el) return;
    const mesurer = () => {
      const r = el.getBoundingClientRect();
      setTaille({ l: r.width, h: r.height });
    };
    mesurer();
    const obs = new ResizeObserver(mesurer);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  // Image entière visible à l'ouverture et après un quart de tour.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => toutVoir(), [taille.l > 0, L, H]);

  const zoomer = (f: number, cx = taille.l / 2, cy = taille.h / 2) =>
    setVue((v) => {
      const s = Math.min(Math.max(v.s * f, 0.0005), 50);
      const k = s / v.s;
      return { s, tx: cx - (cx - v.tx) * k, ty: cy - (cy - v.ty) * k };
    });

  // Cadre et poignées en pixels d'écran.
  const x1 = vue.tx + cadre.x * L * vue.s;
  const y1 = vue.ty + cadre.y * H * vue.s;
  const x2 = x1 + cadre.l * L * vue.s;
  const y2 = y1 + cadre.h * H * vue.s;
  const xm = (x1 + x2) / 2;
  const ym = (y1 + y2) / 2;
  const poignees: { bord: Bord; x: number; y: number }[] = [
    { bord: 'no', x: x1, y: y1 },
    { bord: 'n', x: xm, y: y1 },
    { bord: 'ne', x: x2, y: y1 },
    { bord: 'e', x: x2, y: ym },
    { bord: 'se', x: x2, y: y2 },
    { bord: 's', x: xm, y: y2 },
    { bord: 'so', x: x1, y: y2 },
    { bord: 'o', x: x1, y: ym },
  ];

  const local = (e: EvtPointeur<HTMLDivElement>) => {
    const r = zone.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** Point de l'écran en fraction de l'image (0 à 1). */
  const fraction = (p: { x: number; y: number }) => ({ x: (p.x - vue.tx) / (L * vue.s), y: (p.y - vue.ty) / (H * vue.s) });

  const appuyer = (e: EvtPointeur<HTMLDivElement>) => {
    const p = local(e);
    const tol = e.pointerType === 'touch' ? POIGNEE * 1.8 : POIGNEE;
    const h = poignees.find((q) => Math.abs(q.x - p.x) <= tol && Math.abs(q.y - p.y) <= tol);
    if (h) glisse.current = { mode: 'bord', bord: h.bord };
    else if (e.button === 0 && p.x > x1 && p.x < x2 && p.y > y1 && p.y < y2) glisse.current = { mode: 'deplacer', ...p, r: cadre };
    else glisse.current = { mode: 'vue', ...p, tx: vue.tx, ty: vue.ty };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const bouger = (e: EvtPointeur<HTMLDivElement>) => {
    const g = glisse.current;
    if (!g) return;
    const p = local(e);
    if (g.mode === 'vue') {
      setVue((v) => ({ ...v, tx: g.tx + p.x - g.x, ty: g.ty + p.y - g.y }));
      return;
    }
    if (g.mode === 'deplacer') {
      const dx = (p.x - g.x) / (L * vue.s);
      const dy = (p.y - g.y) / (H * vue.s);
      changer({
        ...g.r,
        x: Math.min(Math.max(g.r.x + dx, 0), 1 - g.r.l),
        y: Math.min(Math.max(g.r.y + dy, 0), 1 - g.r.h),
      });
      return;
    }
    const f = fraction(p);
    const fx = Math.min(Math.max(f.x, 0), 1);
    const fy = Math.min(Math.max(f.y, 0), 1);
    const min = 0.02;
    let { x, y } = cadre;
    let droite = cadre.x + cadre.l;
    let bas = cadre.y + cadre.h;
    if (g.bord.includes('o')) x = Math.min(fx, droite - min);
    if (g.bord.includes('e')) droite = Math.max(fx, x + min);
    if (g.bord.startsWith('n')) y = Math.min(fy, bas - min);
    if (g.bord.startsWith('s')) bas = Math.max(fy, y + min);
    changer({ x, y, l: droite - x, h: bas - y });
  };

  const lacher = () => {
    glisse.current = null;
  };

  const curseur = (b: Bord) => ({ n: 'ns', s: 'ns', e: 'ew', o: 'ew', ne: 'nesw', so: 'nesw', no: 'nwse', se: 'nwse' })[b] + '-resize';

  return (
    <div className="import-vue">
      <div className="import-zoom">
        <button type="button" className="icone" aria-label={t('Zoomer')} title={t('Zoomer (molette)')} onClick={() => zoomer(1.25)}>
          <ZoomIn size={18} />
        </button>
        <button type="button" className="icone" aria-label={t('Dézoomer')} title={t('Dézoomer (molette)')} onClick={() => zoomer(1 / 1.25)}>
          <ZoomOut size={18} />
        </button>
        <button type="button" className="icone" aria-label={t('Tout voir')} title={t('Tout voir')} onClick={() => toutVoir()}>
          <Maximize size={18} />
        </button>
      </div>
      <div
        ref={zone}
        className="import-zone"
        data-testid="recadrage"
        onPointerDown={appuyer}
        onPointerMove={bouger}
        onPointerUp={lacher}
        onPointerCancel={lacher}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          const p = zone.current!.getBoundingClientRect();
          zoomer(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - p.left, e.clientY - p.top);
        }}
      >
        <svg width={taille.l} height={taille.h}>
          <image href={lue.source} x={vue.tx} y={vue.ty} width={L * vue.s} height={H * vue.s} preserveAspectRatio="none" />
          {/* Ce qui sera coupé : assombri. */}
          <path
            d={`M0,0H${taille.l}V${taille.h}H0Z M${x1},${y1}V${y2}H${x2}V${y1}Z`}
            fill="rgb(0 0 0 / 45%)"
            fillRule="evenodd"
            pointerEvents="none"
          />
          <rect
            x={x1}
            y={y1}
            width={x2 - x1}
            height={y2 - y1}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2}
            style={{ cursor: 'move' }}
          />
          {poignees.map((q) => (
            <rect
              key={q.bord}
              x={q.x - 6}
              y={q.y - 6}
              width={12}
              height={12}
              fill="var(--surface)"
              stroke="var(--accent)"
              strokeWidth={2}
              style={{ cursor: curseur(q.bord) }}
              data-bord={q.bord}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
