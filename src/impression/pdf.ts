// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Création du PDF sur l'ordinateur, sans internet (Trikker, lui, passe par ses serveurs) :
// chaque page SVG est convertie en dessin vectoriel (jsPDF + svg2pdf.js, licence MIT). Les
// textes utilisent la police Liberation Sans, intégrée au PDF : elle contient Δ, ², é…

import regulier from '../assets/polices/LiberationSans-Regular.ttf?url';
import gras from '../assets/polices/LiberationSans-Bold.ttf?url';
import italique from '../assets/polices/LiberationSans-Italic.ttf?url';
import grasItalique from '../assets/polices/LiberationSans-BoldItalic.ttf?url';
import type { Page } from './pages';
import { t, tn } from '../langues';

const POLICE_PDF = 'LiberationSans';

// Polices et bibliothèques du PDF lues une seule fois, et à l'avance (prechargerPdf) : la première
// fabrication du PDF complet d'un immeuble prenait 0,7 s, 2,3 s sur un ordinateur 4 fois plus lent,
// dont les deux tiers pour charger tout cela (essai:vitesse du 23/11/2026).
const enCache = new Map<string, Promise<string>>();
function enBase64(url: string): Promise<string> {
  let p = enCache.get(url);
  if (!p) {
    p = lireBase64(url);
    p.catch(() => enCache.delete(url));
    enCache.set(url, p);
  }
  return p;
}

const chargerOutils = () => Promise.all([import('jspdf'), import('svg2pdf.js')]);

/** Charge à l'avance ce qu'il faut pour le PDF (onglet Imprimer ouvert), sans rien bloquer. */
export function prechargerPdf(): void {
  void chargerOutils().catch(() => undefined);
  for (const u of [regulier, gras, italique, grasItalique]) void enBase64(u).catch(() => undefined);
}

async function lireBase64(url: string): Promise<string> {
  const octets = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let binaire = '';
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(binaire);
}

/** Dessin de la page préparé pour le PDF : une seule police, couleurs écrites en clair. */
function preparer(svg: string): string {
  return svg.replace(/font-family="[^"]*"/g, `font-family="${POLICE_PDF}"`).replace(/currentColor/g, '#111111');
}

/** Valeur d'un attribut sur l'élément ou, à défaut, sur l'un de ses parents (héritage SVG). */
function herite(e: Element, nom: string): string | null {
  for (let x: Element | null = e; x; x = x.parentElement) {
    const v = x.getAttribute(nom);
    if (v !== null) return v;
  }
  return null;
}

/**
 * Textes centrés (« middle ») ou calés à droite (« end ») : svg2pdf mesure leur largeur avec le
 * navigateur, en pixels, ce qui est très faux pour des textes de 2 ou 3 mm (le « M » du moteur
 * sortait décalé vers la gauche, à moitié hors du cercle). On calcule donc nous-mêmes leur largeur
 * avec les mesures exactes de la police du PDF, et on les écrit à partir de leur bord gauche.
 */
function caler(svg: SVGSVGElement, pdf: import('jspdf').jsPDF): void {
  for (const t of Array.from(svg.querySelectorAll('text'))) {
    const ancre = herite(t, 'text-anchor');
    if (ancre !== 'middle' && ancre !== 'end') continue;
    const tailleTexte = Number(herite(t, 'font-size') ?? 16);
    const style = (e: Element) => {
      const gras = Number(herite(e, 'font-weight') ?? 400) >= 600 || herite(e, 'font-weight') === 'bold';
      const italique = herite(e, 'font-style') === 'italic';
      return gras && italique ? 'bolditalic' : gras ? 'bold' : italique ? 'italic' : 'normal';
    };
    // Un <tspan> qui a son propre x commence une nouvelle ligne (textes du plan sur plusieurs lignes) :
    // chaque ligne est calée séparément.
    const lignes: { e: Element; largeur: number }[] = [{ e: t, largeur: 0 }];
    for (const n of Array.from(t.childNodes)) {
      const e = n.nodeType === Node.ELEMENT_NODE ? (n as Element) : t;
      if (e !== t && e.hasAttribute('x')) lignes.push({ e, largeur: 0 });
      const texte = n.textContent ?? '';
      if (!texte) continue;
      pdf.setFont(POLICE_PDF, style(e));
      lignes[lignes.length - 1]!.largeur += pdf.getStringUnitWidth(texte) * Number(e.getAttribute('font-size') ?? tailleTexte);
    }
    for (const { e, largeur } of lignes) {
      if (!e.hasAttribute('x') && e !== t) continue;
      const x = Number(e.getAttribute('x') ?? 0);
      e.setAttribute('x', String(x - (ancre === 'middle' ? largeur / 2 : largeur)));
    }
    t.setAttribute('text-anchor', 'start');
  }
  pdf.setFont(POLICE_PDF, 'normal');
}

/**
 * Textes que la police du PDF ne sait pas écrire (essai Linux du 8/11/2026) :
 * - un caractère de contrôle (saut de ligne de Word, \v…) faisait disparaître tout le texte qui
 *   le suit : il devient une espace ;
 * - une lettre absente de Liberation Sans (emoji, arabe, chinois…) disparaissait sans rien dire :
 *   elle devient « ? ». Renvoie le nombre de lettres remplacées par « ? ».
 */
function nettoyerTextes(svg: SVGSVGElement, pdf: import('jspdf').jsPDF): number {
  pdf.setFont(POLICE_PDF, 'normal');
  const police = (pdf.getFont() as unknown as { metadata?: { characterToGlyph?: (c: number) => number } }).metadata;
  const connue = (c: number) => c <= 0xffff && (!police?.characterToGlyph || police.characterToGlyph(c) > 0);
  let remplacees = 0;
  const marcheur = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
  for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
    const avant = n.textContent ?? '';
    let apres = '';
    for (const lettre of avant.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')) {
      const c = lettre.codePointAt(0)!;
      if (c === 0x20 || connue(c)) apres += lettre;
      else {
        apres += '?';
        remplacees++;
      }
    }
    if (apres !== avant) n.textContent = apres;
  }
  return remplacees;
}

/**
 * Crée le PDF. `signaler` reçoit le nombre de lettres que la police du PDF ne connaît pas,
 * remplacées par « ? » (pour prévenir l'utilisateur).
 */
export async function creerPdf(
  pages: readonly Page[],
  titre = t('Schéma unifilaire'),
  signaler?: (remplacees: number) => void,
): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error('Rien à imprimer : cochez au moins une partie du dossier.');
  const [[{ jsPDF }, { svg2pdf }], policeRegulier, policeGras, policeItalique, policeGrasItalique] = await Promise.all([
    chargerOutils(),
    enBase64(regulier),
    enBase64(gras),
    enBase64(italique),
    enBase64(grasItalique),
  ]);
  const premiere = pages[0]!;
  const pdf = new jsPDF({ unit: 'mm', format: [premiere.largeur, premiere.hauteur], orientation: 'landscape', compress: true });
  pdf.addFileToVFS('LiberationSans-Regular.ttf', policeRegulier);
  pdf.addFont('LiberationSans-Regular.ttf', POLICE_PDF, 'normal');
  pdf.addFileToVFS('LiberationSans-Bold.ttf', policeGras);
  pdf.addFont('LiberationSans-Bold.ttf', POLICE_PDF, 'bold');
  // Italique : adresses domotiques (« X1 (→D1) ») ; sans elle, jsPDF prenait une police de base
  // sans flèches ni lettres grecques.
  pdf.addFileToVFS('LiberationSans-Italic.ttf', policeItalique);
  pdf.addFont('LiberationSans-Italic.ttf', POLICE_PDF, 'italic');
  pdf.addFileToVFS('LiberationSans-BoldItalic.ttf', policeGrasItalique);
  pdf.addFont('LiberationSans-BoldItalic.ttf', POLICE_PDF, 'bolditalic');
  pdf.setFont(POLICE_PDF, 'normal');
  pdf.setProperties({ title: titre, creator: t('UniPos Plan') });
  // Impression en taille réelle proposée d'office (Adobe, Edge, Chrome…) : sans cela, la plupart
  // des lecteurs réduisent la page « à la taille du papier » et le plan n'est plus à l'échelle
  // écrite, ni les étiquettes à la largeur du coffret (essai-pdf-echelle, 17/11/2026).
  pdf.viewerPreferences({ PrintScaling: 'None' }); // pas-traduire (mot du format PDF)

  // svg2pdf lit les styles calculés : le dessin doit être dans la page, même invisible.
  const hote = document.createElement('div');
  hote.style.cssText = 'position:fixed;left:-10000px;top:0;width:10px;height:10px;overflow:hidden';
  document.body.appendChild(hote);
  let remplacees = 0;
  try {
    for (const [i, p] of pages.entries()) {
      if (i > 0) pdf.addPage([p.largeur, p.hauteur], 'landscape');
      hote.innerHTML = preparer(p.svg);
      const svg = hote.querySelector('svg')!;
      remplacees += nettoyerTextes(svg, pdf);
      caler(svg, pdf);
      await svg2pdf(svg, pdf, { x: 0, y: 0, width: p.largeur, height: p.hauteur });
    }
  } finally {
    hote.remove();
  }
  if (remplacees) signaler?.(remplacees);
  return new Uint8Array(pdf.output('arraybuffer'));
}

/** Phrase ajoutée au message « PDF enregistré » quand des lettres ont été remplacées par « ? ». */
export function remarqueLettres(n: number): string {
  return n
    ? '\n' +
        tn(
          n,
          'Attention : {n} lettre absente de la police du PDF (emoji, alphabet étranger…), remplacée par « ? ».',
          'Attention : {n} lettres absentes de la police du PDF (emoji, alphabet étranger…), remplacées par « ? ».',
        )
    : '';
}
