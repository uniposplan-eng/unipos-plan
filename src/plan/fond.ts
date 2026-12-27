// Image de fond d'une page du plan : photo, image, page de PDF ou plan DXF d'architecte, posée
// sous le dessin ; on la glisse, l'agrandit, la tourne ou l'ajuste à la feuille A4 / A3, comme dans Trikker.
// L'image est gardée dans le dossier .unipos (réduite pour que le fichier reste léger).

import type { ElementPlan, PagePlan, Point } from '../modele/plan';
import { decoderDxf, lireDxf, type DessinDxf } from './dxf';
import { ajouter, angleDegres, coinsRectangle, fois, soustraire, type Boite } from './geometrie';

export type ImagePlan = Extract<ElementPlan, { type: 'image' }>;

/** Plus grand côté de l'image gardée (pixels) : assez fin pour lire un plan, pas trop lourd. */
const COTE_MAX = 3000;

export interface ImageLue {
  source: string;
  /** Largeur et hauteur de départ sur le plan (mm réels). */
  largeur: number;
  hauteur: number;
}

/** Image de fond de la page (la première image : elle reste la même une fois déverrouillée). */
export function imageFond(page: PagePlan): ImagePlan | null {
  return (page.elements.find((e) => e.type === 'image') as ImagePlan | undefined) ?? null;
}

export function estPdf(fichier: File): boolean {
  return fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name);
}

function versJpeg(source: CanvasImageSource, l: number, h: number): string {
  const f = Math.min(1, COTE_MAX / Math.max(l, h));
  const toile = document.createElement('canvas');
  toile.width = Math.max(1, Math.round(l * f));
  toile.height = Math.max(1, Math.round(h * f));
  const ctx = toile.getContext('2d')!;
  ctx.fillStyle = '#fff'; // fond blanc : un PNG transparent ne devient pas noir en JPEG
  ctx.fillRect(0, 0, toile.width, toile.height);
  ctx.drawImage(source, 0, 0, toile.width, toile.height);
  return toile.toDataURL('image/jpeg', 0.85);
}

/** Photo ou image : 10 m de large au départ (à mettre à l'échelle ensuite). */
export async function lireImage(fichier: File): Promise<ImageLue> {
  const img = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
  const { width: l, height: h } = img;
  const source = versJpeg(img, l, h);
  img.close();
  const largeur = 10000;
  return { source, largeur, hauteur: (largeur * h) / l };
}

export type DocumentPdf = Awaited<ReturnType<(typeof import('pdfjs-dist'))['getDocument']>['promise']>;

/**
 * Ouvre un PDF (pdf.js, chargé seulement quand on en a besoin). Version « legacy » de pdf.js : la
 * normale demande une WebView 128 ou plus (Promise.try), qu'une tablette sous Android 7 ne peut
 * jamais avoir (119 au plus) ; essai sur émulateur du 14/11/2026.
 */
export async function ouvrirPdf(fichier: File): Promise<DocumentPdf> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const travailleur = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
  return pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
}

/** Une page du PDF en image ; taille de départ : celle du papier lu à 1:50. */
export async function lirePagePdf(doc: DocumentPdf, numero: number): Promise<ImageLue> {
  const page = await doc.getPage(numero);
  const base = page.getViewport({ scale: 1 });
  const vue = page.getViewport({ scale: COTE_MAX / Math.max(base.width, base.height) });
  const toile = document.createElement('canvas');
  toile.width = Math.round(vue.width);
  toile.height = Math.round(vue.height);
  await page.render({ canvas: toile, viewport: vue, background: '#ffffff' }).promise;
  const mm = 25.4 / 72; // 1 point PDF = 1/72 pouce
  return { source: versJpeg(toile, toile.width, toile.height), largeur: base.width * mm * 50, hauteur: base.height * mm * 50 };
}

/** Petite image d'une page du PDF (pour la choisir en la voyant). */
export async function miniaturePdf(doc: DocumentPdf, numero: number, cote = 220): Promise<string> {
  const page = await doc.getPage(numero);
  const base = page.getViewport({ scale: 1 });
  const vue = page.getViewport({ scale: cote / Math.max(base.width, base.height) });
  const toile = document.createElement('canvas');
  toile.width = Math.round(vue.width);
  toile.height = Math.round(vue.height);
  await page.render({ canvas: toile, viewport: vue, background: '#ffffff' }).promise;
  return toile.toDataURL('image/jpeg', 0.8);
}

async function chargerImage(source: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = source;
  await img.decode();
  return img;
}

/** L'image tournée d'un quart de tour dans le sens des aiguilles d'une montre. */
export async function tournerImageLue(lue: ImageLue): Promise<ImageLue> {
  const img = await chargerImage(lue.source);
  const toile = document.createElement('canvas');
  toile.width = img.naturalHeight;
  toile.height = img.naturalWidth;
  const ctx = toile.getContext('2d')!;
  ctx.translate(toile.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, 0, 0);
  return { source: toile.toDataURL('image/jpeg', 0.85), largeur: lue.hauteur, hauteur: lue.largeur };
}

/** Partie gardée de l'image, en fractions de sa largeur et de sa hauteur (0 à 1). */
export interface Recadrage {
  x: number;
  y: number;
  l: number;
  h: number;
}

/** Recoupe l'image : seule la partie gardée reste (sa taille sur le plan suit la même proportion). */
export async function recouperImageLue(lue: ImageLue, r: Recadrage): Promise<ImageLue> {
  if (r.x <= 0 && r.y <= 0 && r.l >= 1 && r.h >= 1) return lue;
  const img = await chargerImage(lue.source);
  const sx = r.x * img.naturalWidth;
  const sy = r.y * img.naturalHeight;
  const sl = Math.max(1, r.l * img.naturalWidth);
  const sh = Math.max(1, r.h * img.naturalHeight);
  const toile = document.createElement('canvas');
  toile.width = Math.round(sl);
  toile.height = Math.round(sh);
  toile.getContext('2d')!.drawImage(img, sx, sy, sl, sh, 0, 0, toile.width, toile.height);
  return { source: toile.toDataURL('image/jpeg', 0.85), largeur: lue.largeur * r.l, hauteur: lue.hauteur * r.h };
}

/**
 * Nouvelle image de fond, centrée sur le dessin déjà fait (ou sur l'origine). Libre au départ,
 * comme dans Trikker : on la prend, la glisse, l'agrandit et la tourne, puis on la verrouille.
 */
export function nouvelleImageFond(id: string, lue: ImageLue, centre: Point): ImagePlan {
  return {
    id,
    type: 'image',
    centre,
    largeur: lue.largeur,
    hauteur: lue.hauteur,
    angle: 0,
    source: lue.source,
    fond: true,
    bloquee: false,
    opacite: 0.5,
  };
}

/** Écart (en degrés) sous lequel l'image tournée se cale sur un quart de tour. */
const CALAGE_ANGLE = 4;

/** Coin `i` tiré : l'image grandit ou rétrécit sans se déformer, le coin opposé ne bouge pas. */
export function agrandirParCoin(e: ImagePlan, i: number, p: Point): ImagePlan {
  const coins = coinsRectangle(e.centre, e.largeur, e.hauteur, e.angle);
  const fixe = coins[(i + 2) % 4]!;
  const diag = soustraire(coins[i]!, fixe);
  const long2 = diag.x * diag.x + diag.y * diag.y;
  if (long2 <= 0) return e;
  const v = soustraire(p, fixe);
  const f = Math.max(0.02, (v.x * diag.x + v.y * diag.y) / long2);
  return {
    ...e,
    largeur: e.largeur * f,
    hauteur: e.hauteur * f,
    centre: ajouter(fixe, fois(diag, f / 2)),
  };
}

/** Poignée ronde tirée : l'image tourne autour de son centre (calée près des quarts de tour). */
export function tournerVers(e: ImagePlan, p: Point): ImagePlan {
  let angle = angleDegres(e.centre, p) + 90; // la poignée est au-dessus de l'image
  const quart = Math.round(angle / 90) * 90;
  if (Math.abs(angle - quart) <= CALAGE_ANGLE) angle = quart;
  angle = (((Math.round(angle * 10) / 10) % 360) + 360) % 360;
  return { ...e, angle };
}

/**
 * « Ajuster à la feuille » : l'image, telle qu'elle est tournée, remplit le plus possible la feuille
 * (A4 ou A3 du plan) sans en sortir ni se déformer, centrée dessus.
 */
export function ajusterAFeuille(e: ImagePlan, feuille: Boite): ImagePlan {
  const r = (e.angle * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  const l = e.largeur * c + e.hauteur * s; // boîte de l'image tournée
  const h = e.largeur * s + e.hauteur * c;
  if (l <= 0 || h <= 0) return e;
  const f = Math.min(feuille.l / l, feuille.h / h);
  return {
    ...e,
    largeur: e.largeur * f,
    hauteur: e.hauteur * f,
    centre: { x: feuille.x + feuille.l / 2, y: feuille.y + feuille.h / 2 },
  };
}

export function estDxf(fichier: File): boolean {
  return /\.dxf$/i.test(fichier.name) || /dxf/i.test(fichier.type);
}

/** Marge blanche autour d'un plan DXF (part de sa taille). */
const MARGE_DXF = 0.02;

/**
 * Image d'un plan DXF : traits foncés sur fond blanc (les couleurs du fichier sont ignorées : un trait
 * jaune ou blanc resterait invisible), à sa vraie taille d'après l'unité du dessin (`unite`, en mm).
 */
export function imageDxf(dessin: DessinDxf, unite = dessin.unite): ImageLue {
  const { cadre } = dessin;
  const marge = Math.max(cadre.l, cadre.h) * MARGE_DXF;
  const l = cadre.l + 2 * marge;
  const h = cadre.h + 2 * marge;
  const f = COTE_MAX / Math.max(l, h);
  const toile = document.createElement('canvas');
  toile.width = Math.max(1, Math.round(l * f));
  toile.height = Math.max(1, Math.round(h * f));
  const ctx = toile.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, toile.width, toile.height);
  // Repère du DXF (y vers le haut) vers celui de l'image (y vers le bas).
  const X = (x: number) => (x - cadre.x + marge) * f;
  const Y = (y: number) => (cadre.y + cadre.h + marge - y) * f;
  ctx.fillStyle = '#c4c4c4'; // hachures pleines (murs remplis…) en gris clair : le dessin posé dessus reste lisible
  for (const h of dessin.hachures) {
    ctx.beginPath();
    for (const c of h) c.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
    ctx.fill('evenodd');
  }
  ctx.fillStyle = '#c4c4c4';
  for (const plein of dessin.pleins) {
    ctx.beginPath();
    plein.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#1a1a1a';
  ctx.fillStyle = '#1a1a1a';
  ctx.lineWidth = Math.max(1, COTE_MAX / 1600);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const trait of dessin.traits) {
    if (trait.length < 2) continue;
    ctx.moveTo(X(trait[0]!.x), Y(trait[0]!.y));
    for (let i = 1; i < trait.length; i++) ctx.lineTo(X(trait[i]!.x), Y(trait[i]!.y));
  }
  ctx.stroke();
  ctx.fillStyle = '#1a1a1a';
  for (const t of dessin.textes) {
    const taille = t.hauteur * f;
    if (taille < 2.5) continue; // illisible à cette taille
    const lignes = t.texte.split('\n');
    ctx.save();
    ctx.translate(X(t.x), Y(t.y));
    ctx.rotate((-t.angle * Math.PI) / 180);
    ctx.font = `${taille * 1.4}px sans-serif`;
    ctx.textAlign = t.horizontal === 0 ? 'left' : t.horizontal === 1 ? 'center' : 'right';
    ctx.textBaseline = 'alphabetic';
    const interligne = taille * 1.66;
    // Première ligne placée selon l'accroche (bas, milieu, haut), les suivantes en dessous.
    const total = (lignes.length - 1) * interligne;
    const y0 = t.vertical === 2 ? taille : t.vertical === 1 ? taille / 2 - total / 2 : -total;
    lignes.forEach((ligne, i) => ctx.fillText(ligne, 0, y0 + i * interligne));
    ctx.restore();
  }
  return { source: toile.toDataURL('image/jpeg', 0.9), largeur: l * unite, hauteur: h * unite };
}

/** Ouvre un plan DXF : le dessin lu (pour changer d'unité ensuite) et son image. */
export async function lireDxfFichier(fichier: File): Promise<{ dessin: DessinDxf; lue: ImageLue }> {
  const dessin = lireDxf(decoderDxf(new Uint8Array(await fichier.arrayBuffer())));
  return { dessin, lue: imageDxf(dessin) };
}
