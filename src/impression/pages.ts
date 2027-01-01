// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Pages imprimées du dossier (onglet « Imprimer »), chacune sous forme d'un dessin SVG en mm :
// - le schéma unifilaire, mis à l'échelle de la hauteur de la page et coupé en largeur sans
//   couper de symbole ni de texte (« Démarrer sur une nouvelle page » force une coupure) ;
// - la liste des circuits (lettre, nom, protection, câble, différentiel) ;
// - la légende des symboles employés (RGIE Livre 1, 3.1.2.1 : un symbole absent du tableau 2.23
//   doit être défini dans une légende).
// Chaque page porte le cartouche (RGIE Livre 1, 3.1.2 : numéro, version et date ; nom, qualité
// et TVA de l'installateur ; adresse de l'installation ; tension et nature du courant ;
// signatures datées de l'installateur et de l'organisme agréé).

import { CONSOMMATEURS, estProtection, proprietesCompletes, typeElement } from '../modele/elements';
import { CASE_SUITE } from './etiquettes';
import { coffretsDePage, listeCoffrets } from '../modele/coffrets';
import { numerosDifferentiels, numeroter, prefixeCircuits, type Repere } from '../modele/numerotation';
import { installateurEffectif } from '../modele/document';
import type { Adresse, DocumentUnipos, InfosDocument, Noeud } from '../modele/types';
import { boiteEtiquette, disposer, type Disposition } from '../schema/disposition';
import { dispositionContenuSvg } from '../schema/rendu-svg';
import { optionsCompletes, origineDe, trouverSymbole } from '../symboles/catalogue';
import { boiteEnglobante } from '../symboles/geometrie';
import { largeurEm } from '../symboles/largeurs';
import { dessinVersGroupeSvg } from '../symboles/rendu-svg';
import { nomPrecis } from '../editeur/description';
import { boitePage, echellePage, elementsVersSvg } from '../plan/rendu';
import { dessinerPoses, etatPlacements, placables } from '../plan/symboles-plan';
import { reperesPrevus } from '../plan/domotique-plan';
import { pageGarde, pagesJournal, type EntreeSommaire } from './pages-dossier';
import { schemaMultifilaire } from '../multifilaire/feuilles';
import { tailleDe } from '../multi/format';
import { planDesBorniers, TAILLE_PLAN } from '../multi/borniers';
import { feuilleSvg } from '../multi/rendu';
import { reseauDe } from '../multi/reseau';
import { metreDuDossier, remarque, texteQuantite } from '../materiel/dossier';
import { CATEGORIES_METRE, texteUnite, type LigneFinale } from '../materiel/metre';
import { sansMajuscule, t } from '../langues';

export type Format = 'A4' | 'A3';

export interface OptionsImpression {
  format: Format;
  schema: boolean;
  /** Schéma multifilaire du coffret, tiré de l'unifilaire, en plus de lui. */
  multifilaire: boolean;
  /** Schémas multifilaires dessinés à la main (src/multi), une page par feuille. */
  multiLibre: boolean;
  listeCircuits: boolean;
  ordreCircuits: 'schema' | 'alphabetique';
  /** Liste du matériel (métré de l'onglet Matériel). */
  materiel: boolean;
  legende: boolean;
  /** Écrire dans le cartouche : date d'impression, tension, schéma de mise à la terre. */
  date: boolean;
  tension: boolean;
  schemaTerre: boolean;
  /** Texte libre ajouté au cartouche. */
  infos: string;
  /** Nom des circuits écrit en haut des colonnes du schéma (comme à l'écran). */
  nomsCircuits: boolean;
  /** Plan de position : une page par étage dessiné. */
  plan: boolean;
  /** Journal des modifications (onglet Document), s'il a au moins une ligne. */
  journal: boolean;
  /** Page de garde avec le sommaire, en tête du dossier. */
  garde: boolean;
}

export const OPTIONS_PAR_DEFAUT: OptionsImpression = {
  format: 'A4',
  schema: true,
  multifilaire: false,
  multiLibre: true,
  listeCircuits: true,
  ordreCircuits: 'schema',
  materiel: false,
  legende: true,
  date: true,
  tension: true,
  schemaTerre: true,
  infos: '',
  nomsCircuits: true,
  plan: true,
  journal: true,
  garde: false,
};

/** Ce qui vient de la configuration du programme : logo et signature de l'installateur (images). */
export interface Extras {
  logo?: string;
  signature?: string;
  /** Date d'impression (aujourd'hui par défaut). */
  aujourdhui?: Date;
}

export type GenrePage = 'garde' | 'schema' | 'multifilaire' | 'circuits' | 'materiel' | 'legende' | 'plan' | 'journal' | 'etiquettes';

export interface Page {
  genre: GenrePage;
  /** Dessin de la page entière (repère en mm, origine en haut à gauche). */
  svg: string;
  largeur: number;
  hauteur: number;
}

/** Dimensions en mm, toujours en paysage. */
export const DIMENSIONS: Record<Format, { l: number; h: number }> = {
  A4: { l: 297, h: 210 },
  A3: { l: 420, h: 297 },
};

const MARGE = 7;
const HAUTEUR_CARTOUCHE = 30;
const ESPACE = 3;
export const NOIR = '#111111';
export const GRIS = '#6b7280';
export const TRAIT_CADRE = 0.35;
export const TRAIT_FIN = 0.2;
const POLICE_PAGE = "'Inter Variable', Inter, Arial, sans-serif";

const n = (v: number) => String(Math.round(v * 1000) / 1000);
/**
 * Facteur d'échelle écrit avec 6 chiffres significatifs : arrondi à 3 décimales, 1/54 devenait
 * 0,019 (soit 1:52,6) et le plan imprimé débordait de 3 % sur le bord droit de la feuille.
 */
const precis = (v: number) => String(Number(v.toPrecision(6)));
// Caractères de contrôle (saut de ligne collé depuis Word…) : interdits dans un dessin SVG.
const echapper = (t: string) =>
  t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

interface OptionsTexte {
  taille?: number;
  gras?: boolean;
  couleur?: string;
  ancre?: 'start' | 'middle' | 'end';
}

export function texte(x: number, y: number, t: string, o: OptionsTexte = {}): string {
  return (
    `<text x="${n(x)}" y="${n(y)}" font-size="${n(o.taille ?? 2.4)}" fill="${o.couleur ?? NOIR}"` +
    `${o.gras ? ' font-weight="700"' : ''}${o.ancre && o.ancre !== 'start' ? ` text-anchor="${o.ancre}"` : ''}>${echapper(t)}</text>`
  );
}

export function rect(x: number, y: number, l: number, h: number, epaisseur = TRAIT_FIN, fond = 'none'): string {
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(l)}" height="${n(h)}" fill="${fond}" stroke="${NOIR}" stroke-width="${n(epaisseur)}"/>`;
}

export function ligne(x1: number, y1: number, x2: number, y2: number, epaisseur = TRAIT_FIN, couleur = NOIR): string {
  return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${couleur}" stroke-width="${n(epaisseur)}"/>`;
}

/** Coupe un texte trop long pour sa case (largeur moyenne d'une lettre ≈ 0,52 × sa hauteur). */
export function tenir(t: string, largeur: number, taille: number, gras = false): string {
  if (largeurEm(t, gras) * taille <= largeur) return t;
  let k = t.length - 1;
  while (k > 3 && largeurEm(`${t.slice(0, k).trimEnd()}…`, gras) * taille > largeur) k--;
  return `${t.slice(0, k).trimEnd()}…`;
}

/** Coupe un texte trop long en plusieurs lignes, entre deux mots (« Prise de terre : Piquet(s) » / « de terre »). */
export function couperLignes(t: string, largeur: number, taille: number, gras = false): string[] {
  const res: string[] = [];
  let courante = '';
  for (const mot of t.split(' ')) {
    const essai = courante ? `${courante} ${mot}` : mot;
    if (courante && largeurEm(essai, gras) * taille > largeur) {
      res.push(courante);
      courante = mot;
    } else courante = essai;
  }
  if (courante) res.push(courante);
  return res;
}

export function adresseEnLignes(a: Adresse): string[] {
  const rue = [a.rue, a.numero].filter(Boolean).join(' ') + (a.boite ? ` bte ${a.boite}` : '');
  const commune = [a.codePostal, a.commune].filter(Boolean).join(' ');
  return [rue, commune].filter((l) => l.trim() !== '');
}

export function dateBelge(d: string | Date): string {
  const x = typeof d === 'string' ? new Date(`${d}T12:00:00`) : d;
  if (Number.isNaN(x.getTime())) return String(d);
  return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`;
}

// liste-a-traduire (affichée avec t())
const TITRES: Record<GenrePage, string> = {
  garde: 'Page de garde',
  schema: 'Schéma unifilaire',
  multifilaire: 'Schéma multifilaire',
  circuits: 'Liste des circuits',
  materiel: 'Liste du matériel',
  legende: 'Légende des symboles',
  plan: 'Plan de position',
  journal: 'Journal des modifications',
  etiquettes: 'Étiquettes du coffret',
};

/**
 * Cartouche en bas de page : installation, installateur, organisme agréé, informations, page,
 * puis trois cases de signature (installateur, propriétaire, organisme agréé).
 */
function cartouche(
  infos: InfosDocument,
  o: OptionsImpression,
  extrasRecus: Extras,
  genre: GenrePage,
  numero: number,
  total: number,
  x: number,
  y: number,
  l: number,
): string {
  const h = HAUTEUR_CARTOUCHE;
  // Le client qui fait lui-même les travaux : ni le logo ni la signature de l'électricien.
  const extras = infos.installateur.client ? { ...extrasRecus, logo: undefined, signature: undefined } : extrasRecus;
  // Largeurs prévues pour l'A4 (283 mm), étirées en A3.
  const parts = [56, 54, 34, 44, 23, 72].map((p) => (p * l) / 283);
  const xs: number[] = [];
  parts.reduce((acc, p) => (xs.push(acc), acc + p), x);
  let s = rect(x, y, l, h, TRAIT_CADRE);
  for (let i = 1; i < xs.length; i++) s += ligne(xs[i]!, y, xs[i]!, y + h);

  // Titre de case : en entier, en lettres un peu plus petites s'il est trop long pour sa case
  // (« LÉGENDE DES SYMBOLES » débordait sur la case voisine).
  const titre = (i: number, t: string) => {
    const T = t.toUpperCase();
    const taille = Math.min(1.7, (parts[i]! - 2.5) / largeurEm(T, true));
    return texte(xs[i]! + 1.5, y + 3.4, T, { taille: Math.round(taille * 100) / 100, gras: true, couleur: GRIS });
  };
  // Une ligne trop longue passe à la ligne entre deux mots (jamais coupée par « … » tant qu'il reste de la place).
  const lignes = (i: number, ls: (string | { t: string; gras?: boolean })[], debut = 7.4, pas = 3.3, taille = 2.3) => {
    const max = Math.floor((h - debut + 2) / pas);
    const place = (k: number) => parts[i]! - (i === 1 && extras.logo && k < 2 ? 19 : 3);
    const finales: { t: string; gras?: boolean }[] = [];
    ls.forEach((l2, j) => {
      const v = typeof l2 === 'string' ? { t: l2 } : l2;
      const reste = ls.length - j - 1;
      const morceaux = couperLignes(v.t, place(finales.length), taille, v.gras);
      const libres = Math.max(1, max - finales.length - reste);
      const pris = morceaux.slice(0, libres);
      if (morceaux.length > libres) pris[pris.length - 1] = morceaux.slice(libres - 1).join(' ');
      pris.forEach((t) => finales.push({ t, gras: v.gras }));
    });
    return finales
      .slice(0, max)
      .map((v, k) => texte(xs[i]! + 1.5, y + debut + k * pas, tenir(v.t, place(k), taille, v.gras), { taille, gras: v.gras }))
      .join('');
  };

  // 1. Installation et client
  const adresse = infos.installation.memeAdresse ? infos.client.adresse : infos.installation.adresse;
  s += titre(0, t('Installation'));
  s += lignes(0, [
    { t: infos.client.nom || '—', gras: true },
    ...adresseEnLignes(adresse),
    ...(infos.installation.ean ? [`EAN ${infos.installation.ean}`] : []),
    ...(infos.client.telephone || infos.client.gsm ? [t('Tél. {v1}', { v1: infos.client.telephone || infos.client.gsm })] : []),
  ]);

  // 2. Installateur (responsable de l'exécution des travaux) avec son logo
  const inst = installateurEffectif(infos);
  s += titre(1, t('Installateur'));
  if (extras.logo) {
    s += `<image x="${n(xs[1]! + parts[1]! - 17)}" y="${n(y + 1.2)}" width="15.5" height="10" preserveAspectRatio="xMidYMid meet" href="${echapper(extras.logo)}"/>`;
  }
  s += lignes(1, [
    { t: inst.nom || '—', gras: true },
    ...(inst.qualite ? [inst.qualite] : []),
    ...(inst.tva ? [`TVA ${inst.tva}`] : []),
    ...adresseEnLignes(inst.adresse),
    ...(inst.telephone || inst.gsm ? [t('Tél. {v1}', { v1: inst.telephone || inst.gsm })] : []),
  ]);

  // 3. Organisme agréé
  s += titre(2, t('Organisme agréé'));
  s += lignes(2, [
    { t: infos.organisme.nom || '—', gras: true },
    ...(infos.organisme.telephone ? [t('Tél. {telephone}', { telephone: infos.organisme.telephone })] : []),
  ]);

  // 4. Informations : tension et nature du courant, schéma de terre, version, date
  s += titre(3, t('Informations'));
  s += lignes(3, [
    ...(o.tension && infos.reseau.tension ? [t('Tension : {tension}', { tension: infos.reseau.tension })] : []),
    ...(o.schemaTerre && infos.reseau.schemaTerre ? [t('Schéma de terre : {schemaTerre}', { schemaTerre: infos.reseau.schemaTerre })] : []),
    ...(o.schemaTerre && infos.reseau.priseTerre ? [t('Prise de terre : {priseTerre}', { priseTerre: infos.reseau.priseTerre })] : []),
    t('Version {v1} du {v2}', { v1: infos.version.numero || '1', v2: dateBelge(infos.version.date) }),
    ...(o.date ? [t('Imprimé le {v1}', { v1: dateBelge(extras.aujourdhui ?? new Date()) })] : []),
    ...o.infos
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean),
  ]);

  // 5. Page
  s += titre(4, t(TITRES[genre]));
  s += texte(xs[4]! + parts[4]! / 2, y + 17, `${numero} / ${total}`, { taille: 5, gras: true, ancre: 'middle' });
  s += texte(xs[4]! + parts[4]! / 2, y + 23, t('page'), { taille: 2, couleur: GRIS, ancre: 'middle' });

  // 6. Signatures datées « pour réception et pour approbation » (RGIE Livre 1, 3.1.2)
  s += titre(5, t('Signatures, pour réception et approbation'));
  s += ligne(xs[5]!, y + 5, xs[5]! + parts[5]!, y + 5, TRAIT_FIN, GRIS);
  const cases = [t('Installateur'), t('Propriétaire'), t('Organisme agréé')];
  const lc = parts[5]! / cases.length;
  cases.forEach((c, k) => {
    const cx = xs[5]! + k * lc;
    if (k > 0) s += ligne(cx, y + 5, cx, y + h, TRAIT_FIN, GRIS);
    s += texte(cx + 1.2, y + 8, tenir(c, lc - 2, 1.8), { taille: 1.8, couleur: GRIS });
    if (k === 0 && extras.signature)
      s += `<image x="${n(cx + 1)}" y="${n(y + 9.5)}" width="${n(lc - 2)}" height="${n(h - 14)}" preserveAspectRatio="xMidYMid meet" href="${echapper(extras.signature)}"/>`;
    s += texte(cx + 1.2, y + h - 2, t('Date :'), { taille: 1.8, couleur: GRIS });
  });
  return s;
}

/** Page vide : cadre et zone utile (au-dessus du cartouche). */
export function zoneUtile(format: Format) {
  const { l, h } = DIMENSIONS[format];
  return {
    l,
    h,
    x: MARGE + ESPACE,
    y: MARGE + ESPACE,
    largeur: l - 2 * MARGE - 2 * ESPACE,
    hauteur: h - 2 * MARGE - HAUTEUR_CARTOUCHE - 2 * ESPACE,
  };
}

function habiller(contenu: string, format: Format, cartoucheSvg: string): string {
  const { l, h } = DIMENSIONS[format];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${l} ${h}" width="${l}mm" height="${h}mm" color="${NOIR}" font-family="${echapper(POLICE_PAGE)}">` +
    `<rect x="0" y="0" width="${l}" height="${h}" fill="#ffffff"/>` +
    rect(MARGE, MARGE, l - 2 * MARGE, h - 2 * MARGE, TRAIT_CADRE) +
    contenu +
    cartoucheSvg +
    '</svg>'
  );
}

// ----- Schéma : découpe en pages -----

/** Intervalles horizontaux occupés par un symbole ou un texte (une coupure ne peut pas y passer). */
function occupations(d: Disposition): [number, number][] {
  const r: [number, number][] = d.symboles.filter((s) => !s.cadre).map((s) => [s.boite.x, s.boite.x + s.boite.l]);
  for (const e of d.etiquettes) {
    const b = boiteEtiquette(e);
    r.push([b.x, b.x + b.l]);
  }
  return r;
}

/** Étendue horizontale de chaque circuit (ses symboles et ses textes) : une page ne le coupe pas. */
export function etenduesCircuits(d: Disposition, reperes: ReadonlyMap<string, Repere>): [number, number][] {
  const par = new Map<string, [number, number]>();
  const etendre = (noeud: string, a: number, b: number) => {
    const c = reperes.get(noeud)?.circuit;
    if (!c) return;
    const e = par.get(c);
    par.set(c, e ? [Math.min(e[0], a), Math.max(e[1], b)] : [a, b]);
  };
  for (const s of d.symboles) if (!s.cadre) etendre(s.noeud, s.boite.x, s.boite.x + s.boite.l);
  for (const e of d.etiquettes) {
    const b = boiteEtiquette(e);
    if (e.noeud) etendre(e.noeud, b.x, b.x + b.l);
  }
  return [...par.values()];
}

/**
 * Positions (mm du schéma) où couper les pages : la plus à droite qui tient dans la page entre
 * deux circuits (sans en couper un) ; à défaut (circuit plus large qu'une page), sans traverser
 * de symbole ni de texte. Une colonne marquée « Démarrer sur une nouvelle page » commence
 * toujours une page.
 */
export function coupures(
  d: Disposition,
  largeurPage: number,
  forcees: readonly number[] = [],
  circuits: readonly [number, number][] = [],
): number[] {
  const debut = d.boite.x - 1;
  const fin = d.boite.x + d.boite.l + 1;
  const occ = occupations(d);
  // Une coupure ne mord jamais dans un symbole, même de peu : avec 0,4 mm permis, le « ×2 » d'une
  // lampe double était coupé au bord d'une page (maison-dupont en allemand, essai du 23/11/2026).
  const traverse = (zones: readonly [number, number][], c: number) => zones.some(([a, b]) => a < c - 0.01 && c + 0.01 < b);
  const libre = (c: number) => !traverse(occ, c);
  const entreCircuits = (c: number) => libre(c) && !traverse(circuits, c);
  const candidates = [...new Set([...occ, ...circuits].map(([, b]) => b + 1.2))].sort((a, b) => a - b);
  const limites = [debut];
  let x = debut;
  while (x + largeurPage < fin || forcees.some((f) => f > x + 5 && f < fin)) {
    const forcee = forcees.filter((f) => f > x + 5 && f <= x + largeurPage).sort((a, b) => a - b)[0];
    let c = forcee;
    if (c === undefined) {
      if (x + largeurPage >= fin) break;
      const dansPage = candidates.filter((k) => k > x + largeurPage * 0.15 && k <= x + largeurPage);
      c = dansPage.filter(entreCircuits).pop() ?? dansPage.filter((k) => k > x + largeurPage * 0.3 && libre(k)).pop() ?? x + largeurPage;
    }
    limites.push(c);
    x = c;
  }
  limites.push(fin);
  return limites;
}

/** `rang` : celui du coffret ; l'aperçu montre toutes les pages ensemble, chaque découpe a son propre identifiant. */
function pagesSchema(doc: DocumentUnipos, d: Disposition, o: OptionsImpression, rang: number): string[] {
  const z = zoneUtile(o.format);
  // A3 : la page A4 agrandie (symboles et textes ~1,44 fois plus grands, autant de circuits par page),
  // comme le plan ; jamais plus haut que la feuille.
  const agrandi = z.largeur / zoneUtile('A4').largeur;
  // 1 mm de marge en haut et en bas : le haut des lettres d'un repère posé sur le symbole le plus haut
  // (« KA12 » au-dessus d'un relais) dépassait de la zone imprimée (essai-textes-dessin, 14/12/2026).
  const marge = 1;
  const echelle = Math.min(agrandi, z.hauteur / Math.max(1, d.boite.h + 2 * marge));
  const forcees = d.symboles
    .filter((s) => {
      const noeud = trouverNoeud(doc.schema, s.noeud);
      return noeud?.proprietes.nouvellePage === true;
    })
    .map((s) => s.boite.x - 3);
  const lim = coupures(d, z.largeur / echelle, forcees, etenduesCircuits(d, numeroter(doc.schema)));
  const contenu = dispositionContenuSvg(d);
  const pages: string[] = [];
  for (let i = 0; i < lim.length - 1; i++) {
    const [x0, x1] = [lim[i]!, lim[i + 1]!];
    const id = rang ? `zone-${rang}-${i}` : `zone-${i}`;
    pages.push(
      `<defs><clipPath id="${id}"><rect x="${n(z.x)}" y="${n(z.y)}" width="${n((x1 - x0) * echelle)}" height="${n(z.hauteur)}"/></clipPath></defs>` +
        `<g clip-path="url(#${id})"><g transform="translate(${n(z.x - x0 * echelle)} ${n(z.y - (d.boite.y - marge) * echelle)}) scale(${precis(echelle)})">${contenu}</g></g>`,
    );
  }
  return pages;
}

function trouverNoeud(racine: Noeud, id: string): Noeud | undefined {
  if (racine.id === id) return racine;
  for (const e of racine.enfants) {
    const t = trouverNoeud(e, id);
    if (t) return t;
  }
  return undefined;
}

// ----- Liste des circuits -----

export interface LigneCircuit {
  /** Identifiant de la protection du circuit. */
  id: string;
  lettre: string;
  nom: string;
  protection: string;
  cable: string;
  differentiel: string;
}

export function texteEtiquette(n2: Noeud): string {
  const type = typeElement(n2.type);
  if (!type?.etiquette) return type?.nom ?? '';
  const texte = type
    .etiquette(proprietesCompletes(type, n2.proprietes))
    .map((l) => l.map((m) => m.texte).join(''))
    .filter((t) => t.trim())
    .join(' ');
  // Relais sans ampères ni bobine : son nom, comme avant qu'ils soient écrits (16/12/2026).
  return texte || (n2.type === 'relais' ? type.nom : '');
}

function premierCable(n2: Noeud): Noeud | undefined {
  for (const e of n2.enfants) {
    if (e.type === 'cable') return e;
    const t = premierCable(e);
    if (t) return t;
  }
  return undefined;
}

/** Ordre « intelligent » des lettres : Z avant AA, 1/B avant 2/A. */
export function comparerLettres(a: string, b: string): number {
  const [pa, la] = a.includes('/') ? [a.slice(0, a.lastIndexOf('/')), a.slice(a.lastIndexOf('/') + 1)] : ['', a];
  const [pb, lb] = b.includes('/') ? [b.slice(0, b.lastIndexOf('/')), b.slice(b.lastIndexOf('/') + 1)] : ['', b];
  if (pa !== pb) return pa.localeCompare(pb, 'fr', { numeric: true });
  return la.length - lb.length || la.localeCompare(lb, 'fr', { numeric: true });
}

export function listeCircuits(racine: Noeud, reperes: Map<string, Repere>, ordre: OptionsImpression['ordreCircuits']): LigneCircuit[] {
  const lignes: LigneCircuit[] = [];
  const numeros = numerosDifferentiels(racine);
  const parcourir = (n2: Noeud, differentiel: Noeud | undefined) => {
    const r = reperes.get(n2.id);
    const type = typeElement(n2.type);
    if (r?.porteLettre && r.circuit && estProtection(type, n2.proprietes)) {
      const cable = premierCable(n2);
      lignes.push({
        id: n2.id,
        lettre: r.circuit,
        nom: String(n2.proprietes.nomCircuit ?? ''),
        protection: texteEtiquette(n2),
        cable: cable ? texteEtiquette(cable) : '',
        // Numéro du différentiel d'abord (« D2 : Δ30mA - type A… »), comme sur le schéma et les étiquettes.
        differentiel: differentiel
          ? [numeros.get(differentiel.id)?.replace(/\s+/g, ''), texteEtiquette(differentiel)].filter(Boolean).join(' : ')
          : '',
      });
    }
    const suivant = n2.type === 'differentiel' ? n2 : differentiel;
    n2.enfants.forEach((e) => parcourir(e, suivant));
  };
  parcourir(racine, undefined);
  return ordre === 'alphabetique' ? lignes.sort((a, b) => comparerLettres(a.lettre, b.lettre)) : lignes;
}

/**
 * Cases des étiquettes, une liste par coffret (chacun commence sa propre bande), dans l'ordre du
 * schéma (celui des appareils sur le rail) : le numéro de chaque différentiel qui en a un (« D1 »…),
 * puis les lettres des circuits qu'il protège. Sur l'étiquette d'un coffret à part, les lettres
 * recommencent à A : le préfixe du coffret (« TD2/ ») n'y sert à rien.
 */
export function casesEtiquettes(racine: Noeud, reperes: Map<string, Repere>): string[][] {
  const groupes: string[][] = [[]];
  const numeros = numerosDifferentiels(racine);
  const parcourir = (n2: Noeud, cases: string[], marque: string) => {
    if (n2.type === 'tableau' && cases.length + groupes.length > 1) {
      const m = String(n2.proprietes.marque ?? '').trim();
      if (m || n2.proprietes.coffretSepare === true) {
        cases = [];
        groupes.push(cases);
        marque = prefixeCircuits(m);
      }
    }
    const r = reperes.get(n2.id);
    let lettre = r?.porteLettre && r.circuit && estProtection(typeElement(n2.type), n2.proprietes) ? r.circuit : '';
    if (lettre && marque && lettre.startsWith(marque)) lettre = lettre.slice(marque.length);
    const numero = numeros.get(n2.id) ?? '';
    // Un seul appareil, une seule case : un disjoncteur différentiel qui porte une lettre garde sa lettre.
    // En demi-cases : un appareil uni- ou bipolaire prend une case (« A = »), un tri une case et
    // demie (« A = = »), un tétra deux cases (« D1 = = = »), texte centré.
    const texte = lettre || numero.replace(/\s+/g, '');
    if (texte) {
      cases.push(texte);
      const type = typeElement(n2.type);
      const poles = type ? Number(proprietesCompletes(type, n2.proprietes).poles) : 0;
      cases.push(...Array<string>(poles >= 4 ? 3 : poles === 3 ? 2 : 1).fill(CASE_SUITE));
    }
    n2.enfants.forEach((e) => parcourir(e, cases, marque));
  };
  parcourir(racine, groupes[0]!, '');
  return groupes.filter((g) => g.length > 0);
}

function pagesCircuits(lignes: LigneCircuit[], o: OptionsImpression): string[] {
  const z = zoneUtile(o.format);
  const pas = 6;
  const entete = 8;
  const parPage = Math.max(1, Math.floor((z.hauteur - entete) / pas));
  const colonnes = [
    { titre: t('Circuit'), l: 0.09 },
    { titre: t('Nom du circuit'), l: 0.31 },
    { titre: t('Protection'), l: 0.2 },
    { titre: t('Câble'), l: 0.18 },
    { titre: t('Différentiel en amont'), l: 0.22 },
  ].map((c) => ({ ...c, l: c.l * z.largeur }));
  const pages: string[] = [];
  const total = Math.max(1, Math.ceil(lignes.length / parPage));
  for (let p = 0; p < total; p++) {
    let s = '';
    let x = z.x;
    for (const c of colonnes) {
      s += texte(x + 1.5, z.y + 5, c.titre.toUpperCase(), { taille: 2, gras: true, couleur: GRIS });
      x += c.l;
    }
    s += ligne(z.x, z.y + entete - 1, z.x + z.largeur, z.y + entete - 1, TRAIT_CADRE);
    const morceau = lignes.slice(p * parPage, (p + 1) * parPage);
    morceau.forEach((l, i) => {
      const y = z.y + entete + i * pas;
      const valeurs = [l.lettre, l.nom || '—', l.protection, l.cable, l.differentiel];
      let xc = z.x;
      valeurs.forEach((v, k) => {
        s += texte(xc + 1.5, y + 4, tenir(v, colonnes[k]!.l - 3, k === 0 ? 3 : 2.5), { taille: k === 0 ? 3 : 2.5, gras: k === 0 });
        xc += colonnes[k]!.l;
      });
      s += ligne(z.x, y + pas, z.x + z.largeur, y + pas, TRAIT_FIN, '#d1d5db');
    });
    if (lignes.length === 0) s += texte(z.x + 1.5, z.y + entete + 4, t('Aucun circuit sur le schéma.'), { couleur: GRIS });
    pages.push(s);
  }
  return pages;
}

// ----- Liste du matériel -----

/**
 * Place des lignes et des colonnes de la liste du matériel sur la page (mm). Partagée avec l'aperçu
 * modifiable de l'onglet Matériel (point 6 de l'auteur du 15/12/2026), qui pose ses cases dessus.
 */
export function dispositionMateriel(format: Format) {
  const z = zoneUtile(format);
  const pas = 6;
  const entete = 12;
  const parPage = Math.max(1, Math.floor((z.hauteur - entete) / pas));
  let x = z.x;
  const colonnes = [
    { titre: t('Catégorie'), l: 0.19 },
    { titre: t('Désignation'), l: 0.43 },
    { titre: t('Quantité'), l: 0.09 },
    { titre: t('Unité'), l: 0.08 },
    { titre: t('Remarque'), l: 0.21 },
  ].map((c) => {
    const col = { ...c, x, l: c.l * z.largeur };
    x += col.l;
    return col;
  });
  return { z, pas, entete, parPage, colonnes };
}

function pagesMateriel(lignes: readonly LigneFinale[], o: OptionsImpression): string[] {
  const { z, pas, entete, parPage, colonnes } = dispositionMateriel(o.format);
  const pages: string[] = [];
  const total = Math.max(1, Math.ceil(lignes.length / parPage));
  for (let p = 0; p < total; p++) {
    let s = texte(z.x, z.y + 3, t('Attention : ceci est une estimation. D’après le schéma et le plan, à vérifier avec le client.'), {
      taille: 2,
      couleur: GRIS,
    });
    let x = z.x;
    for (const c of colonnes) {
      s += texte(x + 1.5, z.y + 9, c.titre.toUpperCase(), { taille: 2, gras: true, couleur: GRIS });
      x += c.l;
    }
    s += ligne(z.x, z.y + entete - 1, z.x + z.largeur, z.y + entete - 1, TRAIT_CADRE);
    const debut = p * parPage;
    lignes.slice(debut, debut + parPage).forEach((l, i) => {
      const y = z.y + entete + i * pas;
      // La catégorie est écrite une fois, en tête de son groupe (et en haut de chaque page).
      const categorie = i === 0 || lignes[debut + i - 1]!.categorie !== l.categorie ? t(CATEGORIES_METRE[l.categorie]) : '';
      const valeurs = [categorie, l.designation, texteQuantite(l), texteUnite(l.unite), remarque(l)];
      let xc = z.x;
      valeurs.forEach((v, k) => {
        s += texte(xc + 1.5, y + 4, tenir(v, colonnes[k]!.l - 3, 2.5), { taille: 2.5, gras: k === 0 });
        xc += colonnes[k]!.l;
      });
      s += ligne(z.x, y + pas, z.x + z.largeur, y + pas, TRAIT_FIN, '#d1d5db');
    });
    if (lignes.length === 0) s += texte(z.x + 1.5, z.y + entete + 4, t('Aucun matériel sur le schéma.'), { couleur: GRIS });
    pages.push(s);
  }
  return pages;
}

// ----- Légende des symboles -----

export interface EntreeLegende {
  nom: string;
  dessin: string;
  /** Symbole repris du tableau 2.23 du RGIE (sinon : défini par cette légende). */
  rgie: boolean;
  /** Boîte du dessin (mm), pour le centrer dans sa case. */
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

// liste-a-traduire (affichée avec t())
const REPERE_LEGENDE: Record<string, string> = {
  contacteur: ' (repère KM = contacteur)',
  relais: ' (repère KA = relais)',
};

/** Sources montrées sans leurs caractéristiques : elles sont sur le schéma, et l'onduleur y était deux fois (23/12/2026). */
const SOURCES_LEGENDE = new Set(['onduleur', 'panneau-solaire', 'batterie', 'transformateur']);

/**
 * Symboles employés dans le schéma, une fois chacun (une ligne par dessin). `autres` : symboles posés sur le
 * plan seulement qui doivent y être définis (liaison équipotentielle, hors du tableau 2.23 : RGIE 3.1.2.1).
 */
export function legende(racine: Noeud, autres: readonly Noeud[] = []): EntreeLegende[] {
  const vus = new Map<string, { entree: EntreeLegende; noms: Set<string>; generaux: Set<string>; lettres: string }>();
  const visiter = (n2: Noeud, sousTableau = false, libre = false) => {
    const type = typeElement(n2.type);
    const symbole = type && trouverSymbole(type.symbole);
    if (type && symbole && n2.type !== 'texte-libre') {
      // Compteur : la légende montre le symbole, pas l'ampérage de ce dossier.
      // Pareil pour le repère d'un relais (KM1…) : il est expliqué dans le nom.
      const proprietes =
        n2.type === 'compteur'
          ? { ...n2.proprietes, courant: '' }
          : n2.type === 'relais'
            ? { ...n2.proprietes, repere: '' }
            : SOURCES_LEGENDE.has(n2.type)
              ? { ...n2.proprietes, inscription: '' }
              : n2.proprietes;
      // Le nom suit : « Onduleur », pas celui d'un modèle tout fait (« 12 panneaux de 410 Wc »).
      const nomme = SOURCES_LEGENDE.has(n2.type) ? { ...n2, proprietes } : n2;
      const options = optionsCompletes(symbole, type.optionsSymbole(proprietesCompletes(type, proprietes)));
      // Contacteur et relais ont le même dessin : la légende dit quel repère les distingue.
      const lettres =
        n2.type === 'relais' && (n2.proprietes.partie ?? 'complet') === 'complet'
          ? t(REPERE_LEGENDE[String(n2.proprietes.type)] ?? '') || undefined
          : undefined;
      // Appareils (moteur, cuisinière…) : sans le petit trait du fil d'arrivée, comme sur le plan
      // (demande de l'utilisateur du 23/10/2026). Les prises le gardent : il fait partie de leur dessin.
      const brut = symbole.dessiner(options);
      const dessin =
        CONSOMMATEURS.has(n2.type) && n2.type !== 'prise'
          ? {
              ...brut,
              primitives: brut.primitives.filter(
                (p) => !(p.type === 'ligne' && p.x1 === 0 && p.y1 === 0 && p.y2 === 0 && p.x2 > 0 && p.x2 <= 3),
              ),
            }
          : brut;
      const svg = dessinVersGroupeSvg(dessin);
      // Une ligne par dessin (demande de l'utilisateur du 3/11/2026) : les disjoncteurs 10, 16, 20 A
      // ne sont plus répétés. Le repère KM / KA garde séparés contacteur et relais.
      const cle = `${svg}:${lettres ?? ''}`;
      let vu = vus.get(cle);
      if (!vu) {
        const b = boiteEnglobante(dessin);
        vu = {
          entree: { nom: '', dessin: svg, rgie: origineDe(symbole, options) === 'rgie', x: b.x, y: b.y, largeur: b.l, hauteur: b.h },
          noms: new Set(),
          generaux: new Set(),
          lettres: lettres ?? '',
        };
        vus.set(cle, vu);
      }
      // Câble, jeu de barres : le nom du dessin (« 4P 125 A » est écrit à côté sur le schéma).
      // Coffret : « TGBT » ou « Tableau divisionnaire », comme sur le plan (sa demande du 17/12/2026).
      const nomTableau =
        n2.type === 'tableau' && !libre ? (sousTableau ? t('Tableau divisionnaire (TD)') : t('TGBT (tableau général basse tension)')) : '';
      // Compteur à flèche : la légende dit ce que la flèche veut dire (RGIE Livre 1, 3.1.2.1).
      const selonDessin = n2.type === 'cable' || n2.type === 'jeu-de-barres' || (n2.type === 'compteur' && !!n2.proprietes.sens);
      vu.noms.add(nomTableau || nomPrecis(nomme, selonDessin));
      // Bobine ou contact seul : même dessin pour plusieurs appareils ; sans ce nom, la légende disait
      // « Contacteur ou télérupteur » pour le rectangle de la bobine (26/12/2026).
      const partie = n2.type === 'relais' ? n2.proprietes.partie : undefined;
      const nomPartie =
        partie === 'bobine' ? t('Bobine (circuit de commande)') : partie === 'contact' ? t('Contact (circuit de puissance)') : '';
      vu.generaux.add(nomTableau || nomPartie || nomPrecis(nomme, true));
    }
    n2.enfants.forEach((e) => visiter(e, sousTableau || n2.type === 'tableau'));
  };
  visiter(racine);
  // Coffret posé sur le plan seulement : « Tableau de répartition », sans dire lequel (rien d'inventé).
  autres.forEach((n2) => visiter(n2, false, true));
  return [...vus.values()]
    .map(({ entree, noms, generaux, lettres }) => {
      // Un seul nom : celui de la bibliothèque. Plusieurs (Disjoncteur 16 A, Disjoncteur 20 A…) : le
      // nom du dessin, ou les noms des dessins réunis par « ou » (« Disjoncteur ou interrupteur différentiel »).
      const nom =
        noms.size === 1
          ? [...noms][0]
          : [...generaux]
              .sort((a, b) => a.localeCompare(b, 'fr'))
              .map((g, i) => (i === 0 ? g : sansMajuscule(g)))
              .join(` ${t('ou')} `);
      return { ...entree, nom: nom + lettres };
    })
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

/** Rappel des mesures photovoltaïques (RGIE Livre 1, 7.112.2), sous la note de la légende. */
// liste-a-traduire (affichée avec t())
export const RAPPEL_PHOTOVOLTAIQUE = [
  'Photovoltaïque (RGIE Livre 1, 7.112.2) : conducteurs DC et AC repérés ; panneaux d’avertissement « Ne pas déconnecter en charge »',
  'et « Installation électrique toujours sous tension » ; cadres à la terre, sauf interdiction du fabricant (au moins 2,5 mm² protégé, 4 mm² sinon).',
];

function pagesLegende(entrees: EntreeLegende[], o: OptionsImpression, notes: readonly string[] = []): string[] {
  const z = zoneUtile(o.format);
  const pas = 12;
  const haut = 8 + notes.length * 3;
  const nbColonnes = o.format === 'A3' ? 3 : 2;
  const lc = z.largeur / nbColonnes;
  const parColonne = Math.max(1, Math.floor((z.hauteur - haut) / pas));
  const parPage = parColonne * nbColonnes;
  const total = Math.max(1, Math.ceil(entrees.length / parPage));
  const pages: string[] = [];
  for (let p = 0; p < total; p++) {
    let s = texte(
      z.x,
      z.y + 3,
      t(
        '* : symbole sans équivalent dans la liste officielle du RGIE (tableau 2.23) ; sa signification est donnée ici, comme le permet le RGIE (Livre 1, 3.1.2.1).',
      ),
      {
        taille: 2,
        couleur: GRIS,
      },
    );
    notes.forEach((l, k) => (s += texte(z.x, z.y + 6 + k * 3, l, { taille: 2, couleur: GRIS })));
    entrees.slice(p * parPage, (p + 1) * parPage).forEach((e, i) => {
      const col = Math.floor(i / parColonne);
      const x = z.x + col * lc;
      const y = z.y + haut + (i % parColonne) * pas;
      const ech = Math.min(1.4, 22 / Math.max(1, e.largeur), (pas - 3) / Math.max(1, e.hauteur));
      const tx = x + 2 + (24 - e.largeur * ech) / 2 - e.x * ech;
      const ty = y + (pas - e.hauteur * ech) / 2 - e.y * ech;
      s += `<g transform="translate(${n(tx)} ${n(ty)}) scale(${n(ech)})">${e.dessin}</g>`;
      s += texte(x + 29, y + pas / 2 + 0.9, tenir(`${e.rgie ? '' : '* '}${e.nom}`, lc - 31, 2.5), { taille: 2.5 });
      s += ligne(x, y + pas, x + lc - 3, y + pas, TRAIT_FIN, '#e5e7eb');
    });
    pages.push(s);
  }
  return pages;
}

// ----- Assemblage -----

/** Toutes les pages du dossier, dans l'ordre : schéma, liste des circuits, légende. */
// ----- Plan de position : une page par étage -----

/** Symboles libres (sans lien avec le schéma) réellement posés sur une page du plan. */
export function libresPoses(doc: DocumentUnipos): Noeud[] {
  const poses = new Set(doc.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
  return doc.plan.libres.filter((n) => poses.has(n.id));
}

/** Hauteur de la ligne de titre au-dessus du plan (mm), comptée dans ZONE_PLAN (plan/rendu.ts). */
const TITRE_PLAN = 5;

function pagesPlan(doc: DocumentUnipos, o: OptionsImpression): string[] {
  const reperes = numeroter(doc.schema);
  const index = new Map(placables(doc.schema, doc.plan.libres, reperes, reperesPrevus(doc)).map((p) => [p.noeud.id, p]));
  const { valides } = etatPlacements(doc.plan, index);
  const z = zoneUtile(o.format);
  const pages: string[] = [];
  doc.plan.pages.forEach((page, i) => {
    // L'image de fond verrouillée sert à dessiner : elle n'est pas imprimée.
    // Symboles entiers (dessin et repère) comptés dans le cadre : rien de coupé au bord de la feuille.
    const dessins = dessinerPoses(page, index, valides);
    const boite = boitePage(page, false, dessins);
    if (!boite) return;
    const k = echellePage(page, o.format, dessins);
    const elements = page.elements.filter((e) => !(e.type === 'image' && e.fond));
    const symboles = dessins.map((d) => d.svg).join('');
    const haut = z.y + TITRE_PLAN;
    const hauteur = z.hauteur - TITRE_PLAN;
    const tx = z.x + z.largeur / 2 - (boite.x + boite.l / 2) / k;
    const ty = haut + hauteur / 2 - (boite.y + boite.h / 2) / k;
    const id = `plan-${i}`;
    const echelle = t('Échelle 1:{v1}', { v1: Math.round(k) });
    // Titre raccourci (« … ») s'il est très long : il ne passe jamais sur l'échelle, à droite.
    const titre = t('Plan de position : {v1}', {
      v1: [
        page.titre,
        ...coffretsDePage(
          doc.schema,
          page.symboles.map((s) => s.noeudId),
        ),
      ].join(' – '),
    });
    pages.push(
      texte(z.x, z.y + 3, tenir(titre, z.largeur - largeurEm(echelle, false) * 2.6 - 4, 3.2, true), {
        taille: 3.2,
        gras: true,
      }) +
        texte(z.x + z.largeur, z.y + 3, echelle, { taille: 2.6, ancre: 'end' }) +
        `<defs><clipPath id="${id}"><rect x="${n(z.x)}" y="${n(haut)}" width="${n(z.largeur)}" height="${n(hauteur)}"/></clipPath></defs>` +
        `<g clip-path="url(#${id})"><g transform="translate(${n(tx)} ${n(ty)}) scale(${precis(1 / k)})">${elementsVersSvg(elements, { k })}${symboles}</g></g>`,
    );
  });
  return pages;
}

export function construirePages(doc: DocumentUnipos, o: OptionsImpression, extras: Extras = {}): Page[] {
  // Disposition de l'unifilaire : seulement si une partie s'en sert (la vue multifilaire refait ses pages à chaque clic).
  let disposition: Disposition | undefined;
  const d = () => (disposition ??= disposer(doc.schema, { nomsCircuits: o.nomsCircuits }));
  const contenus: { genre: GenrePage; svg: string }[] = [];
  // Un coffret après l'autre (le principal, puis chaque coffret à part, voir modele/coffrets.ts).
  if (o.schema)
    for (const [rang, c] of listeCoffrets(doc.schema).entries()) {
      const dc = c.id ? disposer(doc.schema, { nomsCircuits: o.nomsCircuits, coffret: c.id }) : d();
      for (const s of pagesSchema(doc, dc, o, rang)) contenus.push({ genre: 'schema', svg: s });
    }
  if (o.multifilaire)
    for (const f of schemaMultifilaire(doc, zoneUtile(o.format)).feuilles) contenus.push({ genre: 'multifilaire', svg: f.svg });
  if (o.multiLibre && doc.multiLibre) {
    const z = zoneUtile(o.format);
    const reseau = reseauDe(doc.multiLibre.feuilles);
    for (const f of doc.multiLibre.feuilles)
      contenus.push({
        genre: 'multifilaire',
        svg: `<g transform="translate(${z.x} ${z.y}) scale(${precis(z.largeur / tailleDe(f).l)})">${feuilleSvg(doc.multiLibre, f, { reseau })}</g>`,
      });
    for (const svg of planDesBorniers(doc.multiLibre))
      contenus.push({
        genre: 'multifilaire',
        svg: `<g transform="translate(${z.x} ${z.y}) scale(${precis(z.largeur / TAILLE_PLAN.l)})">${svg}</g>`,
      });
  }
  if (o.listeCircuits)
    for (const s of pagesCircuits(listeCircuits(doc.schema, d().reperes, o.ordreCircuits), o)) contenus.push({ genre: 'circuits', svg: s });
  if (o.materiel) for (const s of pagesMateriel(metreDuDossier(doc).lignes, o)) contenus.push({ genre: 'materiel', svg: s });
  if (o.legende) {
    const photovoltaique = JSON.stringify(doc.schema).match(/"type":"(onduleur|panneau-solaire)"/);
    for (const s of pagesLegende(
      legende(
        doc.schema,
        // Tous les symboles posés seuls sur le plan (caméra, détecteur, sirène, prise RJ45…) : un dessin
        // propre doit être défini dans la légende (RGIE 3.1.2.1 ; avant le 16/12/2026, seuls quelques-uns y étaient).
        o.plan ? libresPoses(doc) : [],
      ),
      o,
      photovoltaique ? RAPPEL_PHOTOVOLTAIQUE.map((x) => t(x)) : [],
    ))
      contenus.push({ genre: 'legende', svg: s });
  }
  if (o.plan) for (const s of pagesPlan(doc, o)) contenus.push({ genre: 'plan', svg: s });
  if (o.journal && doc.infos.journal.length) for (const s of pagesJournal(doc, o)) contenus.push({ genre: 'journal', svg: s });
  // Page de garde : le sommaire regroupe les pages qui se suivent d'une même partie (page 1 = la garde).
  if (o.garde && contenus.length) {
    const sommaire: EntreeSommaire[] = [];
    contenus.forEach((c, i) => {
      const dernier = sommaire[sommaire.length - 1];
      if (dernier && dernier.titre === t(TITRES[c.genre])) dernier.fin = i + 2;
      else sommaire.push({ titre: t(TITRES[c.genre]), debut: i + 2, fin: i + 2 });
    });
    contenus.unshift({ genre: 'garde', svg: pageGarde(doc, o, sommaire) });
  }
  const { l, h } = DIMENSIONS[o.format];
  const z = zoneUtile(o.format);
  return contenus.map((c, i) => ({
    genre: c.genre,
    largeur: l,
    hauteur: h,
    svg: habiller(
      c.svg,
      o.format,
      cartouche(doc.infos, o, extras, c.genre, i + 1, contenus.length, MARGE, z.y + z.hauteur + ESPACE, l - 2 * MARGE),
    ),
  }));
}
