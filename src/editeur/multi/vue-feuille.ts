// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// La vue sur une feuille multifilaire : molette, boutons de zoom, et la feuille entière tant qu'il n'a pas zoomé
// lui-même. Partagée entre le dessin et l'essai du montage.

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export const ZOOM_MIN = 0.8;
export const ZOOM_MAX = 24;

export interface CommandesMulti {
  ajuster: () => void;
  zoomer: (facteur: number) => void;
}

export interface Vue {
  x: number;
  y: number;
  /** Pixels par millimètre. */
  k: number;
}

export const serrer = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function useVueFeuille(
  conteneur: RefObject<HTMLDivElement | null>,
  /** `lisible` : à l'ouverture, assez grand pour lire (pixels par mm), à partir du coin en haut à gauche. */
  { large, haute, recadrer, min = ZOOM_MIN, lisible }: { large: number; haute: number; recadrer: number; min?: number; lisible?: number },
  commandes: (c: CommandesMulti) => void,
  surEchelle: (k: number) => void,
) {
  const [vue, setVue] = useState<Vue>({ x: 0, y: 0, k: 3 });
  /** Il a zoomé ou glissé la vue : elle ne se recadre plus toute seule. */
  const vueChoisie = useRef(false);

  const zoomer = useCallback(
    (facteur: number, cx?: number, cy?: number) => {
      const r = conteneur.current?.getBoundingClientRect();
      if (!r) return;
      const [px, py] = [cx ?? r.width / 2, cy ?? r.height / 2];
      vueChoisie.current = true;
      setVue((v) => {
        const k = serrer(v.k * facteur, min, ZOOM_MAX);
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    },
    [conteneur, min],
  );
  const ajuster = useCallback(() => {
    const r = conteneur.current?.getBoundingClientRect();
    if (!r?.width || !r.height) return;
    vueChoisie.current = false;
    const k = serrer(Math.min((r.width - 24) / (large + 6), (r.height - 24) / (haute + 6)), min, ZOOM_MAX);
    setVue({ k, x: (r.width - large * k) / 2, y: (r.height - haute * k) / 2 });
  }, [conteneur, large, haute, min]);
  /** « Tout voir » demandé : ensuite, on ne revient plus tout seul au coin en haut à gauche. */
  const tout = useRef(false);
  const ouvrir = useCallback(() => {
    ajuster();
    if (lisible && !tout.current) setVue((v) => (v.k >= lisible ? v : { x: 8, y: 8, k: lisible }));
  }, [ajuster, lisible]);
  useEffect(
    () =>
      commandes({
        ajuster: () => {
          tout.current = true;
          ajuster();
        },
        zoomer,
      }),
    [ajuster, zoomer, commandes],
  );
  useEffect(() => surEchelle(vue.k), [vue.k, surEchelle]);
  useEffect(() => {
    const el = conteneur.current;
    if (!el) return;
    ouvrir();
    const molette = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomer(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', molette, { passive: false });
    // Fenêtre agrandie ou panneau ouvert : la feuille se recadre tant qu'il n'a pas zoomé lui-même.
    const taille = new ResizeObserver(() => vueChoisie.current || ouvrir());
    taille.observe(el);
    return () => {
      el.removeEventListener('wheel', molette);
      taille.disconnect();
    };
  }, [conteneur, ouvrir, zoomer]);
  useEffect(() => {
    if (recadrer) ajuster();
  }, [recadrer, ajuster]);

  const enMm = (cx: number, cy: number) => {
    const r = conteneur.current!.getBoundingClientRect();
    return { x: (cx - r.left - vue.x) / vue.k, y: (cy - r.top - vue.y) / vue.k };
  };

  return { vue, setVue, vueChoisie, zoomer, enMm };
}
