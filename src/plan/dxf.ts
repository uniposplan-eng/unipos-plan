// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lecture d'un plan d'architecte au format DXF (AutoCAD, ArchiCAD, Revit, SketchUp, LibreCAD,
// DraftSight…), écrite pour UniPos Plan à partir de la description publique du format DXF.
// Le dessin de l'espace objet est ramené à des traits (lignes, arcs, cercles, polylignes,
// splines, blocs) et à des textes, en vraies mesures ; fond.ts en fait ensuite une image de fond.
// Rien n'est ajouté au schéma ni au plan : c'est seulement un fond, comme une photo ou un PDF.

import { t } from '../langues';

export interface PointDxf {
  x: number;
  y: number;
}

export interface TexteDxf {
  x: number;
  y: number;
  /** Hauteur des lettres (unités du dessin). */
  hauteur: number;
  /** Angle en degrés, sens inverse des aiguilles d'une montre. */
  angle: number;
  texte: string;
  /** Point d'accroche : 0 gauche, 1 centre, 2 droite ; 0 bas, 1 milieu, 2 haut. */
  horizontal: 0 | 1 | 2;
  vertical: 0 | 1 | 2;
}

export interface DessinDxf {
  traits: PointDxf[][];
  /** Surfaces pleines (SOLID, TRACE). */
  pleins: PointDxf[][];
  /** Hachures pleines (HATCH « SOLID ») : chaque hachure est une liste de contours (les trous compris). */
  hachures: PointDxf[][][];
  textes: TexteDxf[];
  /** Cadre du dessin (unités du dessin), sans les éléments perdus très loin du reste. */
  cadre: { x: number; y: number; l: number; h: number };
  /** Unité donnée par le fichier ($INSUNITS), en millimètres ; null si absente ou inconnue. */
  uniteFichier: number | null;
  /** Unité retenue (celle du fichier, sinon devinée d'après la taille du dessin), en millimètres. */
  unite: number;
}

/** Message clair pour l'utilisateur quand le fichier ne peut pas être lu. */
export class ErreurDxf extends Error {
  override name = 'ErreurDxf';
}

/** Unités de $INSUNITS, en millimètres. */
const UNITES: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100 };
/** Unités proposées à l'utilisateur quand il faut corriger : mm, cm, m (en millimètres). */
export const UNITES_PROPOSEES = [1, 10, 1000] as const;

type Paire = [number, string];
type Matrice = [number, number, number, number, number, number]; // x' = a x + c y + e ; y' = b x + d y + f
const IDENTITE: Matrice = [1, 0, 0, 1, 0, 0];

function composer(m: Matrice, n: Matrice): Matrice {
  // m ∘ n : on applique n puis m.
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
const appliquer = (m: Matrice, x: number, y: number): PointDxf => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });

/** Texte du fichier : UTF-8 à partir d'AutoCAD 2007 (AC1021), sinon la page de codes du fichier. */
export function decoderDxf(octets: Uint8Array): string {
  const debut = new TextDecoder('latin1').decode(octets.subarray(0, Math.min(octets.length, 4000)));
  if (debut.startsWith('AutoCAD Binary DXF'))
    throw new ErreurDxf(t('Ce DXF est enregistré en binaire : enregistrez-le en DXF texte (ASCII) dans votre logiciel de dessin.'));
  if (/^AC10\d\d/.test(debut))
    throw new ErreurDxf(t('C’est un fichier DWG : enregistrez-le en DXF dans votre logiciel de dessin (Fichier, Enregistrer sous, DXF).'));
  if (octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf) return new TextDecoder('utf-8').decode(octets.subarray(3));
  const tete = new TextDecoder('latin1').decode(octets.subarray(0, Math.min(octets.length, 200000)));
  const version = /\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*AC(\d{4})/.exec(tete)?.[1];
  if (version && Number(version) >= 1021) return new TextDecoder('utf-8').decode(octets);
  const page = /\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*ANSI_(\d{3,4})/i.exec(tete)?.[1];
  try {
    if (page) return new TextDecoder(`windows-${page}`).decode(octets);
  } catch {
    // page de codes inconnue du navigateur : celle de l'Europe de l'Ouest
  }
  // Sans indication : UTF-8 s'il est valable (LibreCAD, QCAD…), sinon Windows-1252.
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder('windows-1252').decode(octets);
  }
}

function paires(texte: string): Paire[] {
  const lignes = texte.split(/\r\n|\r|\n/);
  const res: Paire[] = [];
  for (let i = 0; i + 1 < lignes.length; i += 2) {
    const code = Number(lignes[i]!.trim());
    if (!Number.isInteger(code)) {
      // Reste abîmé après un début correct (fin de fichier coupée…) : on garde ce qui a été lu.
      if (res.length > 20) break;
      throw new ErreurDxf(t('Ce fichier n’est pas un DXF lisible.'));
    }
    res.push([code, lignes[i + 1]!]);
    if (code === 0 && lignes[i + 1]!.trim() === 'EOF') break;
  }
  return res;
}

/** Une entité : son type et ses paires (code, valeur). */
interface Entite {
  type: string;
  p: Paire[];
  /** Sommets (POLYLINE) ou attributs (INSERT) qui suivent l'entité. */
  suite: Entite[];
}

function nombre(e: Entite, code: number, defaut = 0): number {
  const v = e.p.find((x) => x[0] === code)?.[1];
  const n = v === undefined ? NaN : Number(v.trim());
  return Number.isFinite(n) ? n : defaut;
}
function chaine(e: Entite, code: number): string {
  return e.p.find((x) => x[0] === code)?.[1] ?? '';
}
function tous(e: Entite, code: number): number[] {
  return e.p.filter((x) => x[0] === code).map((x) => Number(x[1].trim()));
}

/** Découpe une suite de paires en entités (chaque « 0 » commence une entité). */
function entites(liste: Paire[]): Entite[] {
  const res: Entite[] = [];
  let courante: Entite | null = null;
  for (const [code, valeur] of liste) {
    if (code === 0) {
      courante = { type: valeur.trim(), p: [], suite: [] };
      res.push(courante);
    } else courante?.p.push([code, valeur]);
  }
  // Sommets d'une POLYLINE et attributs d'un INSERT rangés avec leur entité, jusqu'à SEQEND.
  const groupees: Entite[] = [];
  for (let i = 0; i < res.length; i++) {
    const e = res[i]!;
    groupees.push(e);
    const avecSuite = e.type === 'POLYLINE' || (e.type === 'INSERT' && nombre(e, 66) === 1);
    if (!avecSuite) continue;
    while (i + 1 < res.length && (res[i + 1]!.type === 'VERTEX' || res[i + 1]!.type === 'ATTRIB')) e.suite.push(res[++i]!);
    if (res[i + 1]?.type === 'SEQEND') i++;
  }
  return groupees;
}

/** Sections du fichier : HEADER, TABLES, BLOCKS, ENTITIES… */
function sections(liste: Paire[]): Map<string, Paire[]> {
  const res = new Map<string, Paire[]>();
  for (let i = 0; i < liste.length; i++) {
    if (liste[i]![0] !== 0 || liste[i]![1].trim() !== 'SECTION') continue;
    const nom = liste[i + 1]?.[1].trim() ?? '';
    let j = i + 2;
    while (j < liste.length && !(liste[j]![0] === 0 && liste[j]![1].trim() === 'ENDSEC')) j++;
    res.set(nom, liste.slice(i + 2, j));
    i = j;
  }
  return res;
}

/** Valeur d'une variable de l'en-tête ($INSUNITS…). */
function variable(entete: Paire[] | undefined, nom: string, code: number): string | undefined {
  if (!entete) return undefined;
  const i = entete.findIndex((x) => x[0] === 9 && x[1].trim() === nom);
  if (i < 0) return undefined;
  for (let j = i + 1; j < entete.length && entete[j]![0] !== 9; j++) if (entete[j]![0] === code) return entete[j]![1].trim();
  return undefined;
}

/** Calques éteints (couleur négative) ou gelés : leurs éléments ne sont pas dessinés. */
function calquesCaches(tables: Paire[] | undefined): Set<string> {
  const caches = new Set<string>(['DEFPOINTS']);
  if (!tables) return caches;
  for (const e of entites(tables)) {
    if (e.type !== 'LAYER') continue;
    const nom = chaine(e, 2).trim().toUpperCase();
    if (nombre(e, 62, 7) < 0 || (nombre(e, 70) & 1) === 1) caches.add(nom);
  }
  return caches;
}

/** Signe du diamètre (code %%c des textes DXF). */
// pas-traduire
const DIAMETRE = 'Ø';

/** Texte d'un TEXT ou MTEXT sans les codes de mise en forme. */
export function texteLisible(brut: string, multiligne: boolean): string {
  let s = brut
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%[cC]/g, DIAMETRE)
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/%%[uUoOkK]/g, '')
    .replace(/%%%/g, '%')
    // Caractères de commande écrits « ^J », « ^I »… (« ^ » suivi d'une espace : le signe ^ lui-même).
    .replace(/\^([@-_ ])/g, (_, c: string) => (c === ' ' ? '^' : c === 'J' ? '\n' : ' '));
  if (multiligne) {
    s = s
      .replace(/\\p[^;]*;/g, '') // mise en forme du paragraphe (retrait, alignement…)
      .replace(/\\P/g, '\n')
      .replace(/\\[Ss]([^;]*?)[#^/]([^;]*);/g, '$1/$2') // fractions
      .replace(/\\[ACcFfHhQqTtWw][^;\\{}]*;/g, '') // police, hauteur, couleur, largeur…
      .replace(/\\[LlOoKkNn~]/g, (m) => (m === '\\~' ? ' ' : ''))
      .replace(/\\([\\{}])/g, '$1')
      .replace(/[{}]/g, '');
  }
  return s.trim();
}

/** Points d'un arc (centre, rayon, angles en radians, sens inverse des aiguilles). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): PointDxf[] {
  let balayage = a1 - a0;
  while (balayage <= 0) balayage += 2 * Math.PI;
  const n = Math.max(4, Math.ceil((balayage / (2 * Math.PI)) * 72));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (balayage * i) / n;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
}

/** Segment courbe entre deux sommets d'une polyligne (« bulge » : tangente du quart de l'angle). */
function segmentBombe(p: PointDxf, q: PointDxf, bombe: number): PointDxf[] {
  if (Math.abs(bombe) < 1e-9) return [q];
  const corde = Math.hypot(q.x - p.x, q.y - p.y);
  if (corde === 0) return [q];
  const angle = 4 * Math.atan(bombe);
  const r = corde / (2 * Math.sin(angle / 2));
  const milieu = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const d = r * Math.cos(angle / 2); // distance du centre au milieu de la corde (signée)
  const nx = -(q.y - p.y) / corde;
  const ny = (q.x - p.x) / corde;
  const c = { x: milieu.x + nx * d, y: milieu.y + ny * d };
  const a0 = Math.atan2(p.y - c.y, p.x - c.x);
  const n = Math.max(2, Math.ceil((Math.abs(angle) / (2 * Math.PI)) * 72));
  const res: PointDxf[] = [];
  for (let i = 1; i <= n; i++) {
    const a = a0 + (angle * i) / n;
    res.push({ x: c.x + Math.abs(r) * Math.cos(a), y: c.y + Math.abs(r) * Math.sin(a) });
  }
  res[res.length - 1] = q;
  return res;
}

function polyligne(sommets: { x: number; y: number; bombe: number }[], fermee: boolean): PointDxf[] {
  if (!sommets.length) return [];
  const res: PointDxf[] = [{ x: sommets[0]!.x, y: sommets[0]!.y }];
  const n = sommets.length;
  for (let i = 0; i < (fermee ? n : n - 1); i++) {
    const a = sommets[i]!;
    const b = sommets[(i + 1) % n]!;
    res.push(...segmentBombe(a, b, a.bombe));
  }
  return res;
}

/** Courbe B-spline (algorithme de De Boor), avec poids si elle est rationnelle. */
function spline(e: Entite): PointDxf[] {
  const xs = tous(e, 10);
  const ys = tous(e, 20);
  const controle = xs.map((x, i) => ({ x, y: ys[i] ?? 0 }));
  const degre = nombre(e, 71, 3);
  const noeuds = tous(e, 40);
  const poids = tous(e, 41);
  if (controle.length < 2 || noeuds.length !== controle.length + degre + 1) {
    // Sans nœuds valables : points d'ajustement, sinon points de contrôle reliés.
    const fx = tous(e, 11);
    const fy = tous(e, 21);
    return fx.length >= 2 ? fx.map((x, i) => ({ x, y: fy[i] ?? 0 })) : controle;
  }
  const w = (i: number) => (poids.length === controle.length ? poids[i]! : 1);
  const debut = noeuds[degre]!;
  const fin = noeuds[controle.length]!;
  const n = Math.max(8, controle.length * 8);
  const res: PointDxf[] = [];
  for (let k = 0; k <= n; k++) {
    const u = k === n ? fin - 1e-9 * (fin - debut) : debut + ((fin - debut) * k) / n;
    let s = degre;
    while (s < controle.length - 1 && u >= noeuds[s + 1]!) s++;
    const d = Array.from({ length: degre + 1 }, (_, j) => {
      const c = controle[s - degre + j]!;
      const wi = w(s - degre + j);
      return { x: c.x * wi, y: c.y * wi, w: wi };
    });
    for (let r = 1; r <= degre; r++)
      for (let j = degre; j >= r; j--) {
        const i = s - degre + j;
        const den = noeuds[i + degre - r + 1]! - noeuds[i]!;
        const a = den === 0 ? 0 : (u - noeuds[i]!) / den;
        d[j] = { x: (1 - a) * d[j - 1]!.x + a * d[j]!.x, y: (1 - a) * d[j - 1]!.y + a * d[j]!.y, w: (1 - a) * d[j - 1]!.w + a * d[j]!.w };
      }
    const p = d[degre]!;
    res.push({ x: p.x / (p.w || 1), y: p.y / (p.w || 1) });
  }
  return res;
}

/**
 * Contours d'une hachure (polylignes, ou bords : segments, arcs, ellipses, splines), lus dans l'ordre. Un
 * arc ou une ellipse parcouru dans le sens des aiguilles (code 73 à 0) garde dans le fichier « 360 moins
 * l'angle » pour son début et sa fin (convention du format, décrite dans la documentation d'ezdxf).
 */
function contoursHachure(e: Entite): PointDxf[][] {
  const p = e.p;
  let i = p.findIndex((x) => x[0] === 91);
  if (i < 0) return [];
  const nb = Number(p[i]![1]);
  const res: PointDxf[][] = [];
  const lire = (code: number): number => {
    while (++i < p.length && p[i]![0] !== code);
    return i < p.length ? Number(p[i]![1]) : NaN;
  };
  for (let c = 0; c < nb && i < p.length; c++) {
    const drapeaux = lire(92);
    if (drapeaux & 2) {
      const bombe = lire(72) === 1;
      lire(73); // fermée : toujours le cas pour une hachure
      const n = lire(93);
      const sommets: { x: number; y: number; bombe: number }[] = [];
      for (let k = 0; k < n; k++) {
        const x = lire(10);
        const y = lire(20);
        let b = 0;
        if (bombe && p[i + 1]?.[0] === 42) b = Number(p[++i]![1]);
        sommets.push({ x, y, bombe: b });
      }
      res.push(polyligne(sommets, true)); // un contour de hachure est toujours fermé
    } else {
      const n = lire(93);
      const contour: PointDxf[] = [];
      for (let k = 0; k < n; k++) {
        const genre = lire(72);
        if (genre === 1) contour.push({ x: lire(10), y: lire(20) }, { x: lire(11), y: lire(21) });
        else if (genre === 2) {
          const [cx, cy, r, a0, a1] = [lire(10), lire(20), lire(40), lire(50), lire(51)];
          const direct = lire(73) !== 0;
          const pts = arc(cx, cy, r, ((direct ? a0 : -a1) * Math.PI) / 180, ((direct ? a1 : -a0) * Math.PI) / 180);
          contour.push(...(direct ? pts : pts.reverse()));
        } else if (genre === 3) {
          const [cx, cy, ax, ay, ratio, a0, a1] = [lire(10), lire(20), lire(11), lire(21), lire(40), lire(50), lire(51)];
          const direct = lire(73) !== 0;
          let [u0, u1] = [(a0 * Math.PI) / 180, (a1 * Math.PI) / 180];
          if (!direct) [u0, u1] = [-u1, -u0];
          while (u1 <= u0) u1 += 2 * Math.PI;
          const pts: PointDxf[] = [];
          for (let j = 0; j <= 36; j++) {
            const u = u0 + ((u1 - u0) * j) / 36;
            const s = Math.sin(u);
            pts.push({ x: cx + ax * Math.cos(u) - ay * ratio * s, y: cy + ay * Math.cos(u) + ax * ratio * s });
          }
          contour.push(...(direct ? pts : pts.reverse()));
        } else if (genre === 4) {
          // Spline : points de contrôle reliés (assez précis pour un fond de plan).
          lire(94);
          const nNoeuds = lire(95);
          const nControle = lire(96);
          for (let j = 0; j < nNoeuds; j++) lire(40);
          for (let j = 0; j < nControle; j++) contour.push({ x: lire(10), y: lire(20) });
        }
      }
      res.push(contour);
    }
    // Objets sources de la frontière (97, puis autant de 330) : sautés.
    const n97 = p.findIndex((x, j) => j > i && (x[0] === 97 || x[0] === 92 || x[0] === 75));
    if (n97 >= 0 && p[n97]![0] === 97) i = n97 + Number(p[n97]![1]);
  }
  return res.filter((c) => c.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)));
}

/** Repère objet (OCS) : une extrusion vers le bas (0, 0, -1) retourne le dessin (blocs en miroir). */
function repereObjet(e: Entite): Matrice {
  return nombre(e, 230, 1) < 0 ? [-1, 0, 0, 1, 0, 0] : IDENTITE;
}

interface Bloc {
  base: PointDxf;
  entites: Entite[];
}

/** Lit un fichier DXF (texte déjà décodé) et en tire le dessin de l'espace objet. */
export function lireDxf(texte: string): DessinDxf {
  const liste = paires(texte);
  const parties = sections(liste);
  const corps = parties.get('ENTITIES');
  if (!corps) throw new ErreurDxf(t('Ce fichier n’est pas un DXF lisible.'));
  const caches = calquesCaches(parties.get('TABLES'));
  const insunits = Number(variable(parties.get('HEADER'), '$INSUNITS', 70) ?? 0);
  const uniteFichier = UNITES[insunits] ?? null;

  const blocs = new Map<string, Bloc>();
  let bloc: { nom: string; bloc: Bloc } | null = null;
  for (const e of entites(parties.get('BLOCKS') ?? [])) {
    if (e.type === 'BLOCK') {
      bloc = { nom: chaine(e, 2).trim().toUpperCase(), bloc: { base: { x: nombre(e, 10), y: nombre(e, 20) }, entites: [] } };
    } else if (e.type === 'ENDBLK') {
      if (bloc) blocs.set(bloc.nom, bloc.bloc);
      bloc = null;
    } else bloc?.bloc.entites.push(e);
  }

  const traits: PointDxf[][] = [];
  const pleins: PointDxf[][] = [];
  const hachures: PointDxf[][][] = [];
  const textes: TexteDxf[] = [];
  let compte = 0;
  const LIMITE = 400000; // éléments au plus : un fichier énorme ne bloque pas l'appareil

  const ajouterTexte = (m: Matrice, x: number, y: number, hauteur: number, angle: number, contenu: string, h: 0 | 1 | 2, v: 0 | 1 | 2) => {
    if (!contenu || !(hauteur > 0)) return;
    const p = appliquer(m, x, y);
    const rad = (angle * Math.PI) / 180;
    const dir = appliquer(m, x + Math.cos(rad), y + Math.sin(rad));
    const haut = appliquer(m, x - Math.sin(rad) * hauteur, y + Math.cos(rad) * hauteur);
    let a = (Math.atan2(dir.y - p.y, dir.x - p.x) * 180) / Math.PI;
    let hh = h;
    // Texte retourné par un miroir : on le garde lisible (de gauche à droite), accroche inversée.
    const det = m[0] * m[3] - m[1] * m[2];
    if (det < 0) {
      a += 180;
      hh = (2 - h) as 0 | 1 | 2;
    }
    textes.push({ x: p.x, y: p.y, hauteur: Math.hypot(haut.x - p.x, haut.y - p.y), angle: a, texte: contenu, horizontal: hh, vertical: v });
  };

  const dessiner = (e: Entite, m: Matrice, profondeur: number) => {
    if (++compte > LIMITE || profondeur > 12) return;
    if (nombre(e, 60) === 1) return; // invisible
    if (caches.has(chaine(e, 8).trim().toUpperCase())) return;
    const o = composer(m, repereObjet(e));
    const t = (pts: PointDxf[]) => pts.map((q) => appliquer(o, q.x, q.y));
    switch (e.type) {
      case 'LINE':
        traits.push([appliquer(m, nombre(e, 10), nombre(e, 20)), appliquer(m, nombre(e, 11), nombre(e, 21))]);
        break;
      case 'LWPOLYLINE': {
        const sommets: { x: number; y: number; bombe: number }[] = [];
        for (const [code, v] of e.p) {
          if (code === 10) sommets.push({ x: Number(v), y: 0, bombe: 0 });
          else if (code === 20 && sommets.length) sommets[sommets.length - 1]!.y = Number(v);
          else if (code === 42 && sommets.length) sommets[sommets.length - 1]!.bombe = Number(v);
        }
        traits.push(t(polyligne(sommets, (nombre(e, 70) & 1) === 1)));
        break;
      }
      case 'POLYLINE': {
        const drapeaux = nombre(e, 70);
        if (drapeaux & (16 | 64)) break; // maillages 3D
        const sommets = e.suite
          .filter((s) => s.type === 'VERTEX' && (nombre(s, 70) & 16) === 0)
          .map((s) => ({ x: nombre(s, 10), y: nombre(s, 20), bombe: nombre(s, 42) }));
        // Polyligne 3D (drapeau 8) : déjà en coordonnées générales.
        const pts = polyligne(sommets, (drapeaux & 1) === 1);
        traits.push(drapeaux & 8 ? pts.map((q) => appliquer(m, q.x, q.y)) : t(pts));
        break;
      }
      case 'CIRCLE':
        traits.push(t(arc(nombre(e, 10), nombre(e, 20), nombre(e, 40), 0, 2 * Math.PI)));
        break;
      case 'ARC':
        traits.push(t(arc(nombre(e, 10), nombre(e, 20), nombre(e, 40), (nombre(e, 50) * Math.PI) / 180, (nombre(e, 51) * Math.PI) / 180)));
        break;
      case 'ELLIPSE': {
        const cx = nombre(e, 10);
        const cy = nombre(e, 20);
        const ax = nombre(e, 11);
        const ay = nombre(e, 21);
        const ratio = nombre(e, 40, 1);
        const u0 = nombre(e, 41, 0);
        let u1 = nombre(e, 42, 2 * Math.PI);
        while (u1 <= u0) u1 += 2 * Math.PI;
        const n = Math.max(8, Math.ceil(((u1 - u0) / (2 * Math.PI)) * 72));
        const pts = Array.from({ length: n + 1 }, (_, i) => {
          const u = u0 + ((u1 - u0) * i) / n;
          const c = Math.cos(u);
          const s = Math.sin(u) * (nombre(e, 230, 1) < 0 ? -1 : 1); // extrusion vers le bas : petit axe inversé
          return { x: cx + ax * c - ay * ratio * s, y: cy + ay * c + ax * ratio * s };
        });
        traits.push(pts.map((q) => appliquer(m, q.x, q.y)));
        break;
      }
      case 'SPLINE':
        traits.push(spline(e).map((q) => appliquer(m, q.x, q.y)));
        break;
      case 'SOLID':
      case 'TRACE': {
        // Ordre des coins du DXF : 1, 2, 4, 3.
        const c = [10, 11, 13, 12].map((k) => ({ x: nombre(e, k), y: nombre(e, k + 10) }));
        pleins.push(t(c));
        break;
      }
      case 'TEXT':
      case 'ATTRIB': {
        if (e.type === 'ATTRIB' && (nombre(e, 70) & 1) === 1) break; // attribut invisible
        // 72 : 0 gauche, 1 centre, 2 droite, 3 aligné et 5 ajusté (gardés à gauche), 4 milieu.
        const h72 = nombre(e, 72);
        const h = (h72 === 1 || h72 === 4 ? 1 : h72 === 2 ? 2 : 0) as 0 | 1 | 2;
        const v0 = h72 === 4 ? 2 : nombre(e, e.type === 'TEXT' ? 73 : 74);
        const v = (v0 >= 3 ? 2 : v0 === 2 ? 1 : 0) as 0 | 1 | 2;
        const aligne = (h !== 0 || v0 !== 0) && e.p.some((x) => x[0] === 11);
        const x = aligne ? nombre(e, 11) : nombre(e, 10);
        const y = aligne ? nombre(e, 21) : nombre(e, 20);
        ajouterTexte(o, x, y, nombre(e, 40, 1), nombre(e, 50), texteLisible(chaine(e, 1), false), h, v);
        break;
      }
      case 'MTEXT': {
        const brut = e.p
          .filter((x) => x[0] === 3)
          .map((x) => x[1])
          .join('')
          .concat(chaine(e, 1));
        const attache = Math.min(9, Math.max(1, nombre(e, 71, 1))) - 1;
        let angle = nombre(e, 50);
        if (e.p.some((x) => x[0] === 11)) angle = (Math.atan2(nombre(e, 21), nombre(e, 11)) * 180) / Math.PI;
        const v = (2 - Math.floor(attache / 3)) as 0 | 1 | 2;
        // MTEXT : point et direction en coordonnées générales (pas dans le repère objet).
        ajouterTexte(m, nombre(e, 10), nombre(e, 20), nombre(e, 40, 1), angle, texteLisible(brut, true), (attache % 3) as 0 | 1 | 2, v);
        break;
      }
      case 'DIMENSION': {
        const b = blocs.get(chaine(e, 2).trim().toUpperCase());
        if (b) for (const s of b.entites) dessiner(s, m, profondeur + 1);
        break;
      }
      case 'INSERT': {
        const b = blocs.get(chaine(e, 2).trim().toUpperCase());
        if (b) {
          const sx = nombre(e, 41, 1);
          const sy = nombre(e, 42, 1);
          const rot = (nombre(e, 50) * Math.PI) / 180;
          const colonnes = Math.max(1, Math.min(100, nombre(e, 70, 1)));
          const rangees = Math.max(1, Math.min(100, nombre(e, 71, 1)));
          const cos = Math.cos(rot);
          const sin = Math.sin(rot);
          for (let r = 0; r < rangees; r++)
            for (let k = 0; k < colonnes; k++) {
              const dx = k * nombre(e, 44);
              const dy = r * nombre(e, 45);
              const px = nombre(e, 10) + dx * cos - dy * sin;
              const py = nombre(e, 20) + dx * sin + dy * cos;
              // Point d'insertion, rotation, échelle, puis point de base du bloc.
              const local: Matrice = composer([cos * sx, sin * sx, -sin * sy, cos * sy, px, py], [1, 0, 0, 1, -b.base.x, -b.base.y]);
              const total = composer(o, local);
              for (const s of b.entites) dessiner(s, total, profondeur + 1);
            }
        }
        for (const a of e.suite) dessiner(a, m, profondeur + 1);
        break;
      }
      case 'HATCH': {
        // Hachure pleine : surface grise ; hachure à motif : seulement son contour (souvent déjà un mur dessiné).
        const contours = contoursHachure(e)
          .map(t)
          .filter((c) => c.length >= 2);
        if ((nombre(e, 70) & 1) === 1) {
          if (contours.length) hachures.push(contours);
        } else for (const c of contours) traits.push([...c, c[0]!]);
        break;
      }
      default:
        break; // POINT, IMAGE, 3DFACE… : pas dessinés
    }
  };

  for (const e of entites(corps)) {
    if (nombre(e, 67) === 1) continue; // espace papier
    dessiner(e, IDENTITE, 0);
  }
  const cadre = cadreSansEgares(traits, [...pleins, ...hachures.flat()], textes);
  if (!cadre) throw new ErreurDxf(t('Ce DXF ne contient aucun dessin dans l’espace objet.'));
  return { traits, pleins, hachures, textes, cadre, uniteFichier, unite: uniteFichier ?? devinerUnite(cadre) };
}

/**
 * Cadre du dessin. Les éléments perdus très loin du reste (fréquents dans les plans) sont écartés :
 * on garde ce qui est près du cœur du dessin (du 2e au 98e centième des points, élargi).
 */
function cadreSansEgares(traits: PointDxf[][], pleins: PointDxf[][], textes: TexteDxf[]) {
  const centres: PointDxf[] = [];
  const groupes: PointDxf[][] = [...traits, ...pleins, ...textes.map((x) => [{ x: x.x, y: x.y }])];
  for (const g of groupes) for (const p of g) if (Number.isFinite(p.x) && Number.isFinite(p.y)) centres.push(p);
  if (!centres.length) return null;
  const xs = centres.map((p) => p.x).sort((a, b) => a - b);
  const ys = centres.map((p) => p.y).sort((a, b) => a - b);
  const q = (l: number[], f: number) => l[Math.min(l.length - 1, Math.max(0, Math.floor(f * (l.length - 1))))]!;
  // Peu de points : tout est gardé (pas assez pour juger ce qui est égaré).
  const peu = centres.length < 50;
  const [x0, x1, y0, y1] = peu ? [xs[0]!, xs.at(-1)!, ys[0]!, ys.at(-1)!] : [q(xs, 0.02), q(xs, 0.98), q(ys, 0.02), q(ys, 0.98)];
  const marge = Math.max(x1 - x0, y1 - y0, 1e-6);
  const dedans = (p: PointDxf) => p.x >= x0 - marge && p.x <= x1 + marge && p.y >= y0 - marge && p.y <= y1 + marge;
  let [mx0, my0, mx1, my1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const g of groupes) {
    if (!g.every(dedans)) continue;
    for (const p of g) {
      mx0 = Math.min(mx0, p.x);
      my0 = Math.min(my0, p.y);
      mx1 = Math.max(mx1, p.x);
      my1 = Math.max(my1, p.y);
    }
  }
  if (!Number.isFinite(mx0)) return null;
  return { x: mx0, y: my0, l: Math.max(mx1 - mx0, 1e-6), h: Math.max(my1 - my0, 1e-6) };
}

/** Sans unité dans le fichier : celle qui donne au dessin une taille de bâtiment (la plus proche de 10 m). */
export function devinerUnite(cadre: { l: number; h: number }): number {
  const cote = Math.max(cadre.l, cadre.h);
  let meilleure = 1;
  let ecart = Infinity;
  for (const u of UNITES_PROPOSEES) {
    const e = Math.abs(Math.log((cote * u) / 10000));
    if (e < ecart) [meilleure, ecart] = [u, e];
  }
  return meilleure;
}
