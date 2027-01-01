// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire, vue d'ensemble à l'écran : toute l'installation en un seul dessin (src/multifilaire/ensemble.ts), qu'on
// glisse et qu'on agrandit. Un clic sur une inscription de phase ou de coupure ouvre le même choix que sur les feuilles.

import { useMemo, useRef, type PointerEvent as Pointeur } from 'react';
import { t } from '../langues';
import type { Ensemble } from '../multifilaire/ensemble';
import { useGestesTactiles } from './gestesTactiles';
import { useVueFeuille, type CommandesMulti } from './multi/vue-feuille';

export const ZOOM_MIN_ENSEMBLE = 0.2;
/** À l'ouverture : le compteur et les premiers circuits, assez grands pour être lus (pixels par mm). */
const LISIBLE = 2.6;

export function VueEnsemble({
  e,
  commandes,
  surEchelle,
  choisirPhases,
}: {
  e: Ensemble;
  commandes: (c: CommandesMulti) => void;
  surEchelle: (k: number) => void;
  choisirPhases: (noeud: string, x: number, y: number) => void;
}) {
  const conteneur = useRef<HTMLDivElement>(null);
  const { vue, setVue, vueChoisie, zoomer } = useVueFeuille(
    conteneur,
    { large: e.largeur, haute: e.hauteur, recadrer: 0, min: ZOOM_MIN_ENSEMBLE, lisible: LISIBLE },
    commandes,
    surEchelle,
  );
  const glisse = useRef<{ cx: number; cy: number; vx: number; vy: number; bouge: boolean; noeud: string | null } | null>(null);
  const lacher = () => void (glisse.current = null);
  useGestesTactiles(conteneur, {
    annuler: lacher,
    deplacer: (dx, dy) => {
      vueChoisie.current = true;
      setVue((w) => ({ ...w, x: w.x + dx, y: w.y + dy }));
    },
    zoomer,
    appuiLong: () => {},
    accepteAppuiLong: () => false,
  });
  const dessin = useMemo(() => ({ __html: e.svg }), [e.svg]);
  const bas = (evt: Pointeur) => {
    conteneur.current?.setPointerCapture(evt.pointerId);
    const noeud = (evt.target as Element).closest('[data-phases]')?.getAttribute('data-phases') ?? null;
    glisse.current = { cx: evt.clientX, cy: evt.clientY, vx: vue.x, vy: vue.y, bouge: false, noeud };
  };
  const bouge = (evt: Pointeur) => {
    const g = glisse.current;
    if (!g) return;
    const [dx, dy] = [evt.clientX - g.cx, evt.clientY - g.cy];
    if (!g.bouge && Math.hypot(dx, dy) < 5) return;
    g.bouge = true;
    vueChoisie.current = true;
    setVue((w) => ({ ...w, x: g.vx + dx, y: g.vy + dy }));
  };
  const leve = (evt: Pointeur) => {
    const g = glisse.current;
    if (g && !g.bouge && g.noeud) choisirPhases(g.noeud, evt.clientX + 8, evt.clientY + 8);
    lacher();
  };
  return (
    <div
      ref={conteneur}
      className="canevas canevas-multi canevas-essai vue-multifilaire-ensemble"
      onPointerDown={bas}
      onPointerMove={bouge}
      onPointerUp={leve}
      onPointerCancel={lacher}
    >
      <svg className="canevas-svg" role="img" aria-label={t('Toute l’installation, fil par fil')}>
        <g transform={`translate(${vue.x} ${vue.y}) scale(${vue.k})`}>
          <rect x={-4} y={-4} width={e.largeur + 8} height={e.hauteur + 8} fill="#fff" />
          <g dangerouslySetInnerHTML={dessin} />
        </g>
      </svg>
    </div>
  );
}
