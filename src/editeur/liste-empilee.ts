// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Liste déroulante des propriétés (nom à gauche, liste à droite) : quand le choix affiché ne tient
// pas dans la liste (mots longs en allemand ou en néerlandais, texte agrandi dans les réglages
// d'Android), la liste passe sous son nom, sur toute la largeur, au lieu d'être coupée net
// (essai sur la vraie tablette du 9/11/2026 : « Nicht angegeben » coupé avec le texte à 110 %).

import { useLayoutEffect, type RefObject } from 'react';

let toile: CanvasRenderingContext2D | null | undefined;

/**
 * Place de la flèche de la liste et petite marge, en points. Sous Linux (WebKitGTK), le système garde plus de place
 * autour du texte : la fin des choix longs restait coupée (essai du 25/12/2026).
 */
const FLECHE =
  typeof navigator !== 'undefined' && /Linux/.test(navigator.userAgent) && !/Android|Chrom/.test(navigator.userAgent) ? 40 : 22;

/**
 * Plus petite taille du texte d'une liste réduite pour que son choix tienne (60 % : avec le texte
 * d'Android à 160 %, c'est encore la taille normale).
 */
const REDUCTION_MAX = 0.6;

/**
 * Choix trop long même sur toute la largeur (texte d'Android « grand » ou « très grand », 130 à
 * 160 %) : le texte de la liste est un peu réduit pour qu'il tienne, au lieu d'être coupé net
 * (essai sur la tablette du 19/11/2026 : « Interrupteur différentiel », « Encastré sous tube »…).
 */
export function ajusterTexteListe(liste: HTMLSelectElement, texte: string): void {
  if (toile === undefined) toile = document.createElement('canvas').getContext('2d');
  if (!toile || !texte) return;
  liste.style.fontSize = '';
  const s = getComputedStyle(liste);
  const taille = parseFloat(s.fontSize);
  if (!taille || liste.clientWidth === 0) return;
  toile.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  const place = liste.clientWidth - (parseFloat(s.paddingLeft) || 0) - (parseFloat(s.paddingRight) || 0) - FLECHE;
  const besoin = toile.measureText(texte).width;
  if (!(besoin > place && place > 0)) return;
  // Android agrandit aussi la taille écrite ici (texte à 160 % : 10 px écrits = 16 px affichés) :
  // on mesure cet agrandissement pour écrire la taille d'avant.
  liste.style.fontSize = '10px';
  const agrandi = parseFloat(getComputedStyle(liste).fontSize) / 10 || 1;
  liste.style.fontSize = `${((taille * Math.max(REDUCTION_MAX, place / besoin)) / agrandi).toFixed(2)}px`;
}

/** Liste seule (réglages de la bibliothèque) : texte réduit si son choix n'y tient pas. */
export function useTexteListeAjuste(ref: RefObject<HTMLSelectElement | null>, texte: string): void {
  useLayoutEffect(() => {
    const liste = ref.current;
    if (!liste || /jsdom|happy-?dom/i.test(navigator.userAgent)) return;
    const regler = () => liste.isConnected && ajusterTexteListe(liste, texte);
    regler();
    void document.fonts?.ready.then(regler);
    if (typeof ResizeObserver === 'undefined') return;
    let image = 0;
    let largeur = liste.clientWidth;
    const suivre = new ResizeObserver(() => {
      if (liste.clientWidth === largeur) return; // seulement la largeur (changer la taille du texte ne compte pas)
      largeur = liste.clientWidth;
      cancelAnimationFrame(image);
      image = requestAnimationFrame(regler);
    });
    suivre.observe(liste);
    return () => {
      cancelAnimationFrame(image);
      suivre.disconnect();
    };
  }, [ref, texte]);
}

export function useListeEmpilee(ref: RefObject<HTMLSelectElement | null>, texte: string): void {
  useLayoutEffect(() => {
    const liste = ref.current;
    const ligne = liste?.closest<HTMLElement>('.option');
    if (!liste || !ligne || /jsdom|happy-?dom/i.test(navigator.userAgent)) return;
    if (toile === undefined) toile = document.createElement('canvas').getContext('2d');
    if (!toile) return;
    const regler = () => {
      if (!toile || !ligne.isConnected) return;
      const s = getComputedStyle(liste);
      const l = getComputedStyle(ligne);
      if (l.display !== 'grid') return;
      toile.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      // Largeur de la liste à côté de son nom (grille : 44 % pour le nom, le reste pour la liste),
      // calculée de la même façon que la liste soit déjà passée dessous ou non.
      const largeur = ligne.clientWidth - parseFloat(l.paddingLeft) - parseFloat(l.paddingRight);
      const colonne = largeur * 0.56 - (parseFloat(l.columnGap) || 0);
      const bords = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'] as const;
      const place = colonne - bords.reduce((n, b) => n + (parseFloat(s[b]) || 0), 0) - FLECHE;
      ligne.classList.toggle('option-empilee', toile.measureText(texte).width > place);
      // Même dessous, sur toute la largeur, le choix ne tient pas : texte un peu réduit.
      ajusterTexteListe(liste, texte);
    };
    regler();
    void document.fonts?.ready.then(regler);
    if (typeof ResizeObserver === 'undefined') return;
    // Calcul à l'image suivante : changer la classe pendant la surveillance de taille donnerait
    // l'erreur « ResizeObserver loop completed with undelivered notifications ».
    let image = 0;
    const suivre = new ResizeObserver(() => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(regler);
    });
    suivre.observe(ligne);
    return () => {
      cancelAnimationFrame(image);
      suivre.disconnect();
    };
  }, [ref, texte]);
}
