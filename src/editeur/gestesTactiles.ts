// Gestes au doigt (tablette) : deux doigts déplacent et zooment la vue, un appui long remplace le
// clic droit. Un seul doigt garde le comportement de la souris (clic, glisser, cadre).
import { useEffect, useRef, type RefObject } from 'react';

const DUREE_APPUI_LONG = 500; // ms
const TOLERANCE_APPUI = 10; // px : au-delà, le doigt glisse, ce n'est plus un appui long

export interface Gestes {
  /** Annule le geste à un doigt commencé (le deuxième doigt ou l'appui long prend la main). */
  annuler: () => void;
  /** Déplace la vue de (dx, dy) pixels. */
  deplacer: (dx: number, dy: number) => void;
  /** Zoome d'un facteur autour du point (cx, cy), en pixels dans le conteneur. */
  zoomer: (facteur: number, cx: number, cy: number) => void;
  /** Appui long : même effet qu'un clic droit à cet endroit (coordonnées de l'écran). */
  appuiLong: (x: number, y: number) => void;
  /** Faux : l'appui long ne fait rien et le geste continue (ex. doigt maintenu pour déplacer). */
  accepteAppuiLong?: () => boolean;
}

export function useGestesTactiles(conteneur: RefObject<HTMLElement | null>, gestes: Gestes) {
  const g = useRef(gestes);
  g.current = gestes;

  useEffect(() => {
    const el = conteneur.current;
    if (!el) return;
    const doigts = new Map<number, { x: number; y: number }>();
    let prise = false; // deux doigts ou appui long : la souris « simulée » ne reçoit plus rien
    let minuterie: number | undefined;
    let depart: { x: number; y: number } | null = null;
    let avaleClic = 0;

    const centre = () => {
      const [a, b] = [...doigts.values()];
      return { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2, d: Math.hypot(a!.x - b!.x, a!.y - b!.y) };
    };
    let avant = { x: 0, y: 0, d: 1 };

    const bloquer = (evt: Event) => {
      evt.stopPropagation();
      evt.preventDefault();
    };

    const bas = (evt: PointerEvent) => {
      if (evt.pointerType !== 'touch') return;
      doigts.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
      window.clearTimeout(minuterie);
      if (doigts.size === 1 && !prise) {
        depart = { x: evt.clientX, y: evt.clientY };
        minuterie = window.setTimeout(() => {
          if (g.current.accepteAppuiLong?.() === false) return;
          prise = true;
          g.current.annuler();
          g.current.appuiLong(depart!.x, depart!.y);
        }, DUREE_APPUI_LONG);
        return;
      }
      if (doigts.size === 2) {
        if (!prise) g.current.annuler();
        prise = true;
        avant = centre();
      }
      bloquer(evt);
    };

    const bouge = (evt: PointerEvent) => {
      if (evt.pointerType !== 'touch' || !doigts.has(evt.pointerId)) return;
      doigts.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
      if (depart && Math.hypot(evt.clientX - depart.x, evt.clientY - depart.y) > TOLERANCE_APPUI) {
        window.clearTimeout(minuterie);
        depart = null;
      }
      if (!prise) return;
      bloquer(evt);
      if (doigts.size !== 2) return;
      const c = centre();
      const r = el.getBoundingClientRect();
      g.current.deplacer(c.x - avant.x, c.y - avant.y);
      if (avant.d > 0 && c.d > 0) g.current.zoomer(c.d / avant.d, c.x - r.left, c.y - r.top);
      avant = c;
    };

    const haut = (evt: PointerEvent) => {
      if (evt.pointerType !== 'touch' || !doigts.has(evt.pointerId)) return;
      doigts.delete(evt.pointerId);
      window.clearTimeout(minuterie);
      depart = null;
      if (!prise) return;
      bloquer(evt);
      if (doigts.size === 1) avant = { ...[...doigts.values()][0]!, d: 0 };
      if (doigts.size === 0) {
        prise = false;
        avaleClic = Date.now() + 400; // le clic qui suit le lever du doigt ne compte pas
      }
    };

    const clic = (evt: Event) => {
      if (Date.now() < avaleClic) bloquer(evt);
    };
    // Le menu natif de l'appui long est remplacé par le nôtre.
    const menu = (evt: Event) => {
      if (doigts.size || Date.now() < avaleClic) bloquer(evt);
    };

    // Le lever et le glisser sont écoutés sur toute la fenêtre : le dessin touché peut avoir été
    // remplacé pendant le zoom, et ses événements ne remonteraient plus jusqu'ici.
    const opt = { capture: true };
    el.addEventListener('pointerdown', bas, opt);
    window.addEventListener('pointermove', bouge, opt);
    window.addEventListener('pointerup', haut, opt);
    window.addEventListener('pointercancel', haut, opt);
    el.addEventListener('click', clic, opt);
    el.addEventListener('dblclick', clic, opt);
    el.addEventListener('contextmenu', menu, opt);
    return () => {
      window.clearTimeout(minuterie);
      el.removeEventListener('pointerdown', bas, opt);
      window.removeEventListener('pointermove', bouge, opt);
      window.removeEventListener('pointerup', haut, opt);
      window.removeEventListener('pointercancel', haut, opt);
      el.removeEventListener('click', clic, opt);
      el.removeEventListener('dblclick', clic, opt);
      el.removeEventListener('contextmenu', menu, opt);
    };
  }, [conteneur]);
}
