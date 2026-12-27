// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Nom d'un bouton montré dans une bulle sur tablette et téléphone (demande de l'utilisateur du
// 15/11/2026 : sur la tablette debout, les gros boutons ne montrent que leur icône, et Android
// n'affiche pas les infobulles « title » ; il ne savait pas ce qu'était « Plusieurs »).
//   - stylet tenu au-dessus de l'écran (survol, sans toucher) : la bulle vient après un court instant ;
//   - doigt (ou stylet) appuyé longtemps sur un bouton : la bulle vient, et le bouton n'est pas
//     déclenché en relâchant.
// La souris garde l'infobulle du système (Windows, Linux) : rien de plus ici.

import { useEffect, useState } from 'react';

const CIBLES = 'button, [role="tab"], select, label.case';
const DELAI_SURVOL = 250;
const DELAI_APPUI = 550;

interface Bulle {
  nom: string;
  detail: string;
  x: number;
  y: number;
  haut: boolean;
}

/** Nom et précision d'un élément : son nom (aria-label) et son titre, sauf ce qui est déjà écrit dessus. */
function textesDe(el: Element): { nom: string; detail: string } | null {
  const ecrit = (el as HTMLElement).innerText?.trim() ?? '';
  const nom = (el.getAttribute('aria-label') ?? '').trim();
  const titre = (el.getAttribute('title') ?? '').trim();
  const montre = [nom, titre].filter((x, i, l) => x && x !== ecrit && l.indexOf(x) === i);
  if (!montre.length) return null;
  return montre.length === 2 ? { nom: montre[0]!, detail: montre[1]! } : { nom: montre[0]!, detail: '' };
}

function placer(el: Element, textes: { nom: string; detail: string }): Bulle {
  const r = el.getBoundingClientRect();
  const haut = r.bottom + 70 > window.innerHeight; // pas de place dessous : au-dessus
  return { ...textes, x: r.left + r.width / 2, y: haut ? r.top - 6 : r.bottom + 6, haut };
}

export function BulleNom() {
  const [bulle, setBulle] = useState<Bulle | null>(null);

  useEffect(() => {
    let minuterie = 0;
    let appui: { el: Element; x: number; y: number; id: number } | null = null;
    let bloquerClic = false;
    const cacher = () => {
      window.clearTimeout(minuterie);
      setBulle(null);
    };
    const cible = (e: Event) => (e.target instanceof Element ? e.target.closest(CIBLES) : null);

    const survol = (e: PointerEvent) => {
      if (e.pointerType !== 'pen' || e.buttons) return;
      const el = cible(e);
      window.clearTimeout(minuterie);
      if (!el) return setBulle(null);
      const textes = textesDe(el);
      if (!textes) return setBulle(null);
      minuterie = window.setTimeout(() => setBulle(placer(el, textes)), DELAI_SURVOL);
    };
    const depart = (e: PointerEvent) => {
      cacher();
      appui = null;
      // Un appui long sans clic ensuite (Android) ne doit pas avaler le toucher suivant.
      bloquerClic = false;
      if (e.pointerType === 'mouse') return;
      const el = cible(e);
      const textes = el && textesDe(el);
      if (!el || !textes) return;
      appui = { el, x: e.clientX, y: e.clientY, id: e.pointerId };
      minuterie = window.setTimeout(() => {
        bloquerClic = true;
        setBulle(placer(el, textes));
      }, DELAI_APPUI);
    };
    const bouge = (e: PointerEvent) => {
      if (appui && e.pointerId === appui.id && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 10) {
        appui = null;
        cacher();
      }
    };
    const fin = (e: PointerEvent) => {
      if (!appui || e.pointerId !== appui.id) return;
      appui = null;
      window.clearTimeout(minuterie);
      // Bulle montrée par un appui long : elle reste un instant pour être lue.
      if (bloquerClic) minuterie = window.setTimeout(() => setBulle(null), 1800);
    };
    const clic = (e: MouseEvent) => {
      if (!bloquerClic) return;
      bloquerClic = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // Appui long d'Android : pas de menu du navigateur sur un bouton.
    const menu = (e: Event) => {
      if (bloquerClic && cible(e)) e.preventDefault();
    };
    // Stylet éloigné de l'écran : il ne survole plus rien.
    const partir = (e: PointerEvent) => {
      if (e.pointerType === 'pen' && !appui && !e.relatedTarget) cacher();
    };

    document.addEventListener('pointerover', survol, true);
    document.addEventListener('pointerout', partir, true);
    document.addEventListener('pointerdown', depart, true);
    document.addEventListener('pointermove', bouge, true);
    document.addEventListener('pointerup', fin, true);
    document.addEventListener('pointercancel', fin, true);
    document.addEventListener('click', clic, true);
    document.addEventListener('contextmenu', menu, true);
    window.addEventListener('scroll', cacher, true);
    window.addEventListener('keydown', cacher, true);
    return () => {
      window.clearTimeout(minuterie);
      document.removeEventListener('pointerover', survol, true);
      document.removeEventListener('pointerout', partir, true);
      document.removeEventListener('pointerdown', depart, true);
      document.removeEventListener('pointermove', bouge, true);
      document.removeEventListener('pointerup', fin, true);
      document.removeEventListener('pointercancel', fin, true);
      document.removeEventListener('click', clic, true);
      document.removeEventListener('contextmenu', menu, true);
      window.removeEventListener('scroll', cacher, true);
      window.removeEventListener('keydown', cacher, true);
    };
  }, []);

  if (!bulle) return null;
  return (
    <div
      className={`bulle-nom${bulle.haut ? ' bulle-nom-haut' : ''}`}
      role="tooltip"
      style={{ left: Math.min(Math.max(bulle.x, 110), window.innerWidth - 110), top: bulle.y }}
    >
      <strong>{bulle.nom}</strong>
      {bulle.detail && <span>{bulle.detail}</span>}
    </div>
  );
}
