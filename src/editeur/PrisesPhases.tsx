// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire à l'écran : prendre un circuit par son fil (ou par son appareil) et le descendre de L1 sur
// L2 ou L3. C'est la phase choisie de l'appareil qui change, la même que dans la liste « Phase du circuit » :
// un simple clic ouvre cette liste.

import { useEffect, useRef, useState } from 'react';
import { zoneUtile } from '../impression/pages';
import { t } from '../langues';
import { modifierProprietes } from '../modele/arbre';
import { CHOIX_PHASES } from '../multifilaire/conducteurs';
import type { PrisePhase } from '../multifilaire/toile';
import { modifierSchema } from './etat';

const ZONE = zoneUtile('A4');
/** Largeur prise autour du fil (mm). */
const LARGE = 1.7;
/** Sous cette distance (mm), un geste est un clic. */
const SEUIL = 0.8;

interface Geste {
  prise: PrisePhase;
  /** Où le doigt s'est posé à l'écran, et combien de mm fait un point. */
  ecran: number;
  mm: number;
  dy: number;
  bouge: boolean;
}

/** La barre la plus proche du doigt, parmi celles qui sont permises (et celle de départ : rien ne change). */
function viser(g: Geste): PrisePhase['barres'][number] | null {
  const y = g.prise.y + g.dy;
  let mieux: PrisePhase['barres'][number] | null = null;
  let ecart = Math.abs(y - g.prise.y);
  for (const b of g.prise.barres)
    if (Math.abs(y - b.y) < ecart) {
      mieux = b;
      ecart = Math.abs(y - b.y);
    }
  return mieux;
}

export function PrisesPhases({
  prises,
  avecCorps,
  cliquer,
}: {
  prises: readonly PrisePhase[];
  /** L'appareil aussi se prend (hors de « Modifier à la main », où il glisse sur son fil). */
  avecCorps: boolean;
  cliquer: (id: string, x: number, y: number) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [geste, setGeste] = useState<Geste | null>(null);
  // Au doigt, prendre un fil ne fait pas défiler la feuille.
  useEffect(() => {
    const el = svg.current!;
    const retenir = (e: TouchEvent) => {
      if (e.touches.length === 1) e.preventDefault();
    };
    el.addEventListener('touchstart', retenir, { passive: false });
    return () => el.removeEventListener('touchstart', retenir);
  }, []);
  const debut = (e: React.PointerEvent, prise: PrisePhase) => {
    if (e.button !== 0 || geste) return;
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    setGeste({ prise, ecran: e.clientY, mm: svg.current!.getScreenCTM()!.inverse().a, dy: 0, bouge: false });
  };
  const suivre = (e: React.PointerEvent) => {
    if (!geste) return;
    const dy = (e.clientY - geste.ecran) * geste.mm;
    setGeste({ ...geste, dy, bouge: geste.bouge || Math.abs(dy) >= SEUIL });
  };
  const lacher = (e: React.PointerEvent) => {
    if (!geste) return;
    const vise = geste.bouge ? viser(geste) : null;
    if (!geste.bouge) cliquer(geste.prise.id, e.clientX + 8, e.clientY + 8);
    else if (vise) modifierSchema((r) => modifierProprietes(r, geste.prise.id, { [CHOIX_PHASES]: vise.choix }));
    setGeste(null);
  };
  const vise = geste?.bouge ? viser(geste) : null;
  const arrivee = geste && (vise ?? { y: geste.prise.y, choix: '' });
  return (
    <svg
      ref={svg}
      className="prises-phases"
      viewBox="0 0 297 210"
      onPointerMove={suivre}
      onPointerUp={lacher}
      onPointerCancel={() => setGeste(null)}
      // Le clic a déjà ouvert la liste : la feuille en dessous ne l'ouvre pas une deuxième fois.
      onClick={(e) => e.stopPropagation()}
    >
      <g transform={`translate(${ZONE.x} ${ZONE.y})`}>
        {prises.map((p) => (
          <g
            key={`${p.id}${p.fil}`}
            className={`prise${geste?.prise.id === p.id && geste.prise.fil === p.fil ? ' pris' : ''}${p.barres.length ? '' : ' a-cliquer'}`}
            data-prise={p.id}
            data-fil={p.fil}
            onPointerDown={(e) => debut(e, p)}
          >
            <title>
              {p.barres.length
                ? t('{nom} : glissez vers une autre barre pour changer de phase', { nom: p.nom })
                : t('{nom} : cliquez pour choisir ses phases', { nom: p.nom })}
            </title>
            {p.fil !== 'liste' && <rect x={p.x - LARGE} y={p.y - 1.2} width={2 * LARGE} height={Math.max(2.4, p.bas - p.y + 1.2)} />}
            {avecCorps && p.corps && <rect x={p.corps.x} y={p.corps.y} width={p.corps.l} height={p.corps.h} />}
          </g>
        ))}
        {geste?.bouge && arrivee && (
          <g className="prise-fantome">
            {geste.prise.barres.map((b) => (
              <circle key={b.fil} cx={geste.prise.x} cy={b.y} r={0.9} />
            ))}
            <line x1={geste.prise.x} y1={arrivee.y} x2={geste.prise.x} y2={geste.prise.bas} />
            <circle className="visee" cx={geste.prise.x} cy={arrivee.y} r={1.2} />
            {vise && (
              <text x={geste.prise.x + 2.2} y={vise.y - 1}>
                {vise.choix}
              </text>
            )}
          </g>
        )}
      </g>
    </svg>
  );
}
