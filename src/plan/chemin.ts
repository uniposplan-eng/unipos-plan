// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Chemin d'un câble sur une page du plan, sans jamais traverser un mur (règle de l'auteur du 20/12/2026) :
// - « court » : lignes droites les plus courtes possible, par les portes et les passages ;
// - « murs » : le câble suit les murs et change de pièce par les portes.
// Une porte, une porte de garage ou un passage sans porte laisse passer ; une fenêtre, non.
// Les murs sont pris par leur axe : un point posé contre un mur est du côté où il est dessiné.
// Rien n'est dessiné ici : seulement des longueurs (mm du dessin) et le tracé, pour l'onglet Matériel.

import type { ElementPlan, PagePlan, Point } from '../modele/plan';
import { arcDeMur, distance, projeterSurSegment } from './geometrie';

export type FaconCable = 'court' | 'murs';

export interface Chemin {
  /** Longueur en mm du dessin. */
  longueur: number;
  trace: Point[];
}

export interface CheminsPage {
  /** null : aucun chemin sans traverser un mur (pas de porte dessinée vers cette pièce, par exemple). */
  chemin(a: Point, b: Point, facon: FaconCable): Chemin | null;
  /** Les deux points sont-ils dans la même pièce (sans passer de porte) ? */
  memePiece(a: Point, b: Point): boolean;
  /** Le point est-il contre un mur (prise, interrupteur…), pas au milieu d'une pièce ? */
  auMur(p: Point): boolean;
  /** Le point est-il hors de la maison (jardin, façade du côté extérieur…) ? */
  dehors(p: Point): boolean;
  /**
   * Point dehors à moins de `max` (mm du dessin) de la face d'un mur extérieur : le point juste de l'autre côté du mur,
   * dans la maison, et la longueur pour y aller en perçant ; un par pièce touchée.
   */
  percer(p: Point, max: number): { dedans: Point; longueur: number }[];
  /** Portes et portes de garage posées dans un mur, et hors de tout mur (dans un vide entre deux murs). */
  portes: { dansUnMur: number; horsMur: number };
}

/** Morceau de mur (ou de porte) entre deux sommets, par son axe. */
interface Trait {
  a: number;
  b: number;
  epaisseur: number;
  passage: boolean;
}

/**
 * Tolérances selon l'épaisseur habituelle des murs de la page (beaucoup de plans sont dessinés à main levée, pas à
 * l'échelle) : deux bouts de murs plus proches que `soudure` se touchent ; un bout de mur, souvent arrêté à la face du
 * mur voisin, est prolongé de `prolonger` au plus ; `ecart` sépare un coin de mur du câble qui le contourne.
 */
const tolerances = (epaisseur: number) => ({ soudure: epaisseur * 0.3, prolonger: epaisseur * 1.2, ecart: epaisseur * 0.15 });

const point = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** Côté de p par rapport à l'axe a → b : positif d'un côté, négatif de l'autre. */
const cote = (a: Point, b: Point, p: Point): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/** Un mur rond en petits morceaux droits. */
export function enMorceaux(p1: Point, p2: Point, fleche: number): Point[] {
  const arc = fleche ? arcDeMur(p1, p2, fleche) : null;
  if (!arc) return [p1, p2];
  const { centre, rayon } = arc;
  const tour = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const a1 = Math.atan2(p1.y - centre.y, p1.x - centre.x);
  const a2 = Math.atan2(p2.y - centre.y, p2.x - centre.x);
  const angle = arc.balayage === 1 ? tour(a2 - a1) : -tour(a1 - a2);
  const N = 16;
  return Array.from({ length: N + 1 }, (_, i) => {
    const a = a1 + (angle * i) / N;
    return i === 0 ? p1 : i === N ? p2 : { x: centre.x + rayon * Math.cos(a), y: centre.y + rayon * Math.sin(a) };
  });
}

/** Les murs de la page en morceaux qui ne se croisent qu'à leurs bouts, coupés aux portes. */
function traitsDeLaPage(page: PagePlan) {
  /** `bouts` : ce bout est-il un vrai bout du mur (et pas une jointure entre deux morceaux d'un mur rond) ? */
  interface Morceau {
    mur: string;
    a: Point;
    b: Point;
    bouts: { a: boolean; b: boolean };
    epaisseur: number;
    passage: boolean;
  }
  const epaisseurs = page.elements.flatMap((e) => (e.type === 'mur' && e.epaisseur > 0 ? [e.epaisseur] : [])).sort((x, y) => x - y);
  const epaisseur = epaisseurs[Math.floor(epaisseurs.length / 2)] ?? 100;
  const { soudure, prolonger, ecart } = tolerances(epaisseur);
  const decouper = (id: string, p1: Point, p2: Point, fleche: number, e: number, passage: boolean): Morceau[] => {
    const m = enMorceaux(p1, p2, fleche);
    return m.slice(1).map((b, i) => ({
      mur: id,
      a: m[i]!,
      b,
      bouts: { a: i === 0, b: i === m.length - 2 },
      epaisseur: e || epaisseur,
      passage,
    }));
  };
  const murs = page.elements.flatMap((e) => (e.type === 'mur' ? decouper(e.id, e.p1, e.p2, e.fleche, e.epaisseur, false) : []));
  // Ouvertures, en morceaux aussi sur un mur rond. Posée dans un vide entre deux murs (plan repris d'ailleurs), une
  // ouverture ferme elle-même la pièce : une fenêtre comme un mur, une porte en laissant passer.
  const ouvertures: { id: string; a: Point; b: Point; milieu: Point; epaisseur: number }[] = [];
  const portes = { dansUnMur: 0, horsMur: 0 };
  const loin = (m: Morceau, e: number) => Math.max(m.epaisseur, e, soudure * 2);
  const pres = (p: Point, m: Morceau) => {
    const q = projeterSurSegment(p, m.a, m.b);
    return distance(p, point(m.a, m.b, Math.min(1, Math.max(0, q.t))));
  };
  const parallele = (a: Point, b: Point, m: Morceau) => {
    const l = distance(a, b) * distance(m.a, m.b) || 1;
    return Math.abs((b.x - a.x) * (m.b.x - m.a.x) + (b.y - a.y) * (m.b.y - m.a.y)) / l > 0.8;
  };
  for (const e of page.elements) {
    if (e.type !== 'porte' && e.type !== 'garage' && e.type !== 'fenetre') continue;
    const passage = e.type !== 'fenetre';
    const morceaux = decouper(e.id, e.p1, e.p2, e.fleche ?? 0, e.epaisseur, passage);
    const dedans = morceaux.some((o) => {
      const milieu = point(o.a, o.b, 0.5);
      return murs.some((m) => m.mur !== e.id && parallele(o.a, o.b, m) && pres(milieu, m) <= loin(m, o.epaisseur));
    });
    if (passage) portes[dedans ? 'dansUnMur' : 'horsMur']++;
    if (!dedans) murs.push(...morceaux);
    else if (passage)
      for (const o of morceaux) ouvertures.push({ id: e.id, a: o.a, b: o.b, milieu: point(o.a, o.b, 0.5), epaisseur: o.epaisseur });
  }
  // Bout de mur qui s'arrête juste avant l'axe d'un autre mur : prolongé jusqu'à lui (jamais jusqu'à lui-même).
  for (const m of murs) {
    for (const bout of ['a', 'b'] as const) {
      if (!m.bouts[bout]) continue;
      let mieux: { d: number; p: Point } | null = null;
      for (const autre of murs) {
        if (autre.mur === m.mur) continue;
        const q = projeterSurSegment(m[bout], autre.a, autre.b);
        const p = point(autre.a, autre.b, Math.min(1, Math.max(0, q.t)));
        const d = distance(m[bout], p);
        if (d <= Math.max(prolonger, autre.epaisseur * 0.75) && (!mieux || d < mieux.d)) mieux = { d, p };
      }
      const trouve = mieux as { d: number; p: Point } | null;
      if (trouve && trouve.d > 0 && distance(trouve.p, m[bout === 'a' ? 'b' : 'a']) > soudure) m[bout] = trouve.p;
    }
  }
  const sommets: Point[] = [];
  const sommet = (p: Point): number => {
    const i = sommets.findIndex((s) => distance(s, p) <= soudure);
    return i >= 0 ? i : sommets.push(p) - 1;
  };
  const traits: Trait[] = [];
  const dejaLa = new Set<string>();
  murs.forEach((m, i) => {
    const l = distance(m.a, m.b);
    if (l < 1) return;
    // Où couper : rencontres avec les autres murs, et bords des portes.
    const coupes = [0, 1];
    murs.forEach((autre, j) => {
      if (i === j) return;
      for (const p of [autre.a, autre.b]) {
        const q = projeterSurSegment(p, m.a, m.b);
        if (q.t > 0 && q.t < 1 && distance(p, point(m.a, m.b, q.t)) <= soudure) coupes.push(q.t);
      }
      const d1 = cote(m.a, m.b, autre.a);
      const d2 = cote(m.a, m.b, autre.b);
      const d3 = cote(autre.a, autre.b, m.a);
      const d4 = cote(autre.a, autre.b, m.b);
      if (d1 * d2 < 0 && d3 * d4 < 0) coupes.push(d3 / (d3 - d4));
    });
    const ici: [number, number][] = [];
    for (const o of ouvertures) {
      if (!parallele(o.a, o.b, m)) continue;
      const qa = projeterSurSegment(o.a, m.a, m.b);
      const qb = projeterSurSegment(o.b, m.a, m.b);
      const de = Math.max(0, Math.min(qa.t, qb.t));
      const vers = Math.min(1, Math.max(qa.t, qb.t));
      if ((vers - de) * l < 1) continue;
      // Porte à cheval sur deux murs bout à bout : chacun s'ouvre sur sa part, même si le milieu est sur l'autre.
      const part = point(m.a, m.b, (de + vers) / 2);
      const surLaPorte = projeterSurSegment(part, o.a, o.b).distance;
      if (Math.min(pres(o.milieu, m), surLaPorte) > loin(m, o.epaisseur)) continue;
      ici.push([de, vers]);
      coupes.push(de, vers);
    }
    coupes.sort((x, y) => x - y);
    let avant = sommet(m.a);
    let t0 = 0;
    for (const t of coupes) {
      if ((t - t0) * l < 1) continue;
      const fin = t === 1 ? sommet(m.b) : sommet(point(m.a, m.b, t));
      if (fin === avant) continue;
      const cle = fin < avant ? `${fin} ${avant}` : `${avant} ${fin}`;
      const au = (t0 + t) / 2;
      const passage = m.passage || ici.some(([de, vers]) => au > de && au < vers);
      if (!dejaLa.has(cle)) {
        dejaLa.add(cle);
        traits.push({ a: avant, b: fin, epaisseur: m.epaisseur, passage });
      } else if (passage) {
        // Deux murs l'un sur l'autre, la porte n'est posée que sur l'un des deux.
        for (const x of traits) if ((x.a === avant && x.b === fin) || (x.a === fin && x.b === avant)) x.passage = true;
      }
      avant = fin;
      t0 = t;
    }
  });
  return { sommets, traits, epaisseur, ecart, portes };
}

/** Plus courts chemins depuis un départ, dans un graphe de voisins. */
function depuis(n: number, voisins: (i: number) => readonly [number, number][], entrees: readonly [number, number][]) {
  const d = new Float64Array(n).fill(Infinity);
  const par = new Int32Array(n).fill(-1);
  const fait = new Uint8Array(n);
  for (const [i, l] of entrees) if (l < d[i]!) d[i] = l;
  for (;;) {
    let k = -1;
    for (let i = 0; i < n; i++) if (!fait[i] && d[i]! < Infinity && (k < 0 || d[i]! < d[k]!)) k = i;
    if (k < 0) return { d, par };
    fait[k] = 1;
    for (const [j, l] of voisins(k)) {
      const x = d[k]! + l;
      if (x < d[j]!) {
        d[j] = x;
        par[j] = k;
      }
    }
  }
}

/** Déjà préparées : le plan est remplacé, jamais modifié sur place, à chaque changement. */
const pretes = new WeakMap<readonly ElementPlan[], CheminsPage | null>();

/** Prépare une page ; null si elle n'a pas de murs, ou aucune pièce fermée (portes et fenêtres comprises). */
export function cheminsDeLaPage(page: PagePlan): CheminsPage | null {
  let c = pretes.get(page.elements);
  if (c === undefined) pretes.set(page.elements, (c = preparer(page)));
  return c;
}

function preparer(page: PagePlan): CheminsPage | null {
  const { sommets, traits, epaisseur, ecart, portes } = traitsDeLaPage(page);
  const pleins = traits.filter((x) => !x.passage);
  if (!pleins.length) return null;

  /** Un trait droit de p à q traverse-t-il un mur ? */
  const voit = (p: Point, q: Point, murs = pleins): boolean => {
    for (const x of murs) {
      const a = sommets[x.a]!;
      const b = sommets[x.b]!;
      if (Math.max(p.x, q.x) < Math.min(a.x, b.x) || Math.min(p.x, q.x) > Math.max(a.x, b.x)) continue;
      if (Math.max(p.y, q.y) < Math.min(a.y, b.y) || Math.min(p.y, q.y) > Math.max(a.y, b.y)) continue;
      const d1 = cote(a, b, p);
      const d2 = cote(a, b, q);
      const d3 = cote(p, q, a);
      const d4 = cote(p, q, b);
      if (d1 * d2 < 0 && d3 * d4 <= 0) return false;
    }
    return true;
  };

  // Autour de chaque sommet, les traits rangés par angle : entre deux traits voisins, un coin de pièce.
  interface Coin {
    sommet: number;
    /** Ouverture du coin (radians) et direction de son milieu. */
    ouverture: number;
    vers: number;
  }
  const coins: Coin[] = [];
  /** Coin à gauche et à droite de chaque trait, à chacun de ses bouts : [a gauche, a droite, b gauche, b droite]. */
  const coinsDuTrait = traits.map(() => [-1, -1, -1, -1] as [number, number, number, number]);
  sommets.forEach((s, i) => {
    const autour = traits
      .flatMap((x, k) => (x.a === i || x.b === i ? [{ k, debut: x.a === i }] : []))
      .map(({ k, debut }) => {
        const autre = sommets[debut ? traits[k]!.b : traits[k]!.a]!;
        return { k, debut, angle: Math.atan2(autre.y - s.y, autre.x - s.x) };
      })
      .sort((x, y) => x.angle - y.angle);
    autour.forEach((x, j) => {
      const y = autour[(j + 1) % autour.length]!;
      let ouverture = y.angle - x.angle;
      if (ouverture <= 0) ouverture += 2 * Math.PI;
      const c = coins.push({ sommet: i, ouverture, vers: x.angle + ouverture / 2 }) - 1;
      // Angle croissant depuis x : côté positif de x vu du sommet ; pour y, son côté négatif.
      coinsDuTrait[x.k]![x.debut ? 0 : 3] = c;
      coinsDuTrait[y.k]![y.debut ? 1 : 2] = c;
    });
  });

  // Au plus court : un câble tendu ne tourne qu'aux coins qui dépassent et aux bords des portes.
  const tournants: Point[] = [];
  const pleinsAutour = (i: number) => pleins.filter((x) => x.a === i || x.b === i);
  sommets.forEach((s, i) => {
    const angles = pleinsAutour(i)
      .map((x) => sommets[x.a === i ? x.b : x.a]!)
      .map((q) => Math.atan2(q.y - s.y, q.x - s.x))
      .sort((x, y) => x - y);
    angles.forEach((x, j) => {
      let ouverture = angles[(j + 1) % angles.length]! - x;
      if (ouverture <= 0) ouverture += 2 * Math.PI;
      if (ouverture <= Math.PI + 0.01) return;
      const vers = x + ouverture / 2;
      tournants.push({ x: s.x + Math.cos(vers) * ecart, y: s.y + Math.sin(vers) * ecart });
    });
  });
  const vusDe: ([number, number][] | undefined)[] = [];
  const voisinsCourt = (i: number) =>
    (vusDe[i] ??= tournants.flatMap((q, j) =>
      j !== i && voit(tournants[i]!, q) ? [[j, distance(tournants[i]!, q)] as [number, number]] : [],
    ));

  // Le long des murs : d'un coin au suivant ; aux deux bords d'une porte, on change de côté.
  const voisinsMurs: [number, number][][] = coins.map(() => []);
  const lier = (a: number, b: number, l: number) => {
    if (a < 0 || b < 0 || a === b) return;
    voisinsMurs[a]!.push([b, l]);
    voisinsMurs[b]!.push([a, l]);
  };
  const piece = coins.map((_, i) => i);
  const racine = (i: number): number => (piece[i] === i ? i : (piece[i] = racine(piece[i]!)));
  traits.forEach((x, k) => {
    const [ag, ad, bg, bd] = coinsDuTrait[k]!;
    const l = distance(sommets[x.a]!, sommets[x.b]!);
    lier(ag, bg, l);
    lier(ad, bd, l);
    if (ag >= 0 && bg >= 0) piece[racine(ag)] = racine(bg);
    if (ad >= 0 && bd >= 0) piece[racine(ad)] = racine(bd);
  });
  traits.forEach((x, k) => {
    if (!x.passage) return;
    const [ag, ad, bg, bd] = coinsDuTrait[k]!;
    lier(ag, ad, x.epaisseur);
    lier(bg, bd, x.epaisseur);
  });

  /** Mur le plus proche d'un point, dans sa pièce : trait, côté, et place sur le trait. */
  interface Accroche {
    trait: number;
    gauche: boolean;
    pied: Point;
    ecart: number;
  }
  /**
   * Au plus près d'un bout de mur, le côté du mur ne dit pas toujours dans quelle pièce on est (coin pointu) : c'est le
   * coin tourné vers le point qui compte.
   */
  const auCoin = (p: Point, m: Accroche): Accroche | null => {
    if (m.ecart < 1) return null;
    const x = traits[m.trait]!;
    const i = [x.a, x.b].find((k) => distance(sommets[k]!, m.pied) < 1e-6);
    if (i === undefined) return null;
    const vers = Math.atan2(p.y - m.pied.y, p.x - m.pied.x);
    const ecartAngle = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    const c = coins.findIndex((q) => q.sommet === i && ecartAngle(vers - q.vers) <= q.ouverture / 2 + 1e-9);
    if (c < 0) return null;
    const trait = coinsDuTrait.findIndex((q) => q.includes(c));
    return { ...m, trait, gauche: coinsDuTrait[trait]!.indexOf(c) % 2 === 0 };
  };
  const accroches = new Map<string, Accroche[]>();
  const accrocher = (p: Point): Accroche[] => {
    const cle = `${p.x} ${p.y}`;
    const deja = accroches.get(cle);
    if (deja) return deja;
    // À égale distance de deux murs (dans la diagonale d'un coin) : les deux, pas le premier dessiné.
    let mieux: Accroche[] = [];
    traits.forEach((x, k) => {
      const a = sommets[x.a]!;
      const b = sommets[x.b]!;
      const q = projeterSurSegment(p, a, b);
      const pied = point(a, b, Math.min(1, Math.max(0, q.t)));
      const ecart = distance(p, pied);
      const deja = mieux[0]?.ecart ?? Infinity;
      if (ecart > deja + 1e-6) return;
      // À travers un autre mur : pas dans cette pièce.
      if (ecart > 1 && !voit(p, point(p, pied, 1 - Math.min(0.5, 1 / ecart)))) return;
      const m = { trait: k, gauche: cote(a, b, p) > 0, pied, ecart };
      mieux = ecart < deja - 1e-6 ? [m] : [...mieux, m];
    });
    // En plein dans l'axe du mur (coffret encastré) : accessible des deux côtés.
    const r = mieux.map((x) => auCoin(p, x) ?? x).flatMap((m) => (m.ecart < 1 ? [m, { ...m, gauche: !m.gauche }] : [m]));
    accroches.set(cle, r);
    return r;
  };
  const entreesMurs = (p: Point): [number, number][] =>
    accrocher(p).flatMap(({ trait, gauche, pied, ecart }) => {
      const x = traits[trait]!;
      const [ag, ad, bg, bd] = coinsDuTrait[trait]!;
      return [
        [gauche ? ag : ad, ecart + distance(pied, sommets[x.a]!)],
        [gauche ? bg : bd, ecart + distance(pied, sommets[x.b]!)],
      ].filter((e) => e[0]! >= 0) as [number, number][];
    });
  const entreesCourt = (p: Point): [number, number][] =>
    tournants.flatMap((q, j) => (voit(p, q) ? [[j, distance(p, q)] as [number, number]] : []));

  const entreesDe = new Map<string, [number, number][]>();
  const entrees = (p: Point, facon: FaconCable) => {
    const cle = `${facon} ${p.x} ${p.y}`;
    let e = entreesDe.get(cle);
    if (!e) entreesDe.set(cle, (e = facon === 'court' ? entreesCourt(p) : entreesMurs(p)));
    return e;
  };
  const calculs = new Map<string, ReturnType<typeof depuis>>();
  const calcul = (p: Point, facon: FaconCable) => {
    const cle = `${facon} ${p.x} ${p.y}`;
    let c = calculs.get(cle);
    if (!c) {
      c =
        facon === 'court'
          ? depuis(tournants.length, voisinsCourt, entrees(p, facon))
          : depuis(coins.length, (i) => voisinsMurs[i]!, entrees(p, facon));
      calculs.set(cle, c);
    }
    return c;
  };
  // Tracé le long d'un mur : un peu du côté de la pièce, pas sur l'axe que deux pièces partagent.
  const retrait = epaisseur * 0.6;
  const place = (i: number, facon: FaconCable): Point => {
    if (facon === 'court') return tournants[i]!;
    const c = coins[i]!;
    const s = sommets[c.sommet]!;
    const d = retrait / Math.max(0.5, Math.sin(c.ouverture / 2));
    return { x: s.x + Math.cos(c.vers) * d, y: s.y + Math.sin(c.vers) * d };
  };
  const contreLeMur = ({ trait, gauche, pied }: Accroche): Point => {
    const a = sommets[traits[trait]!.a]!;
    const b = sommets[traits[trait]!.b]!;
    const k = ((gauche ? 1 : -1) * retrait) / (distance(a, b) || 1);
    return { x: pied.x - (b.y - a.y) * k, y: pied.y + (b.x - a.x) * k };
  };

  // Murs isolés dans une pièce (cloison qui ne touche rien, îlot) ou maisons séparées : le contour de chaque groupe de murs
  // est relié au plus près à ce qui l'entoure, sans passer par une porte. Sans ça, rien ne mènerait à ces murs.
  const groupe = sommets.map((_, i) => i);
  const chef = (i: number): number => (groupe[i] === i ? i : (groupe[i] = chef(groupe[i]!)));
  for (const x of traits) groupe[chef(x.a)] = chef(x.b);
  const groupes = new Set(traits.map((x) => chef(x.a)));
  if (groupes.size > 1) {
    const places = coins.map((_, i) => place(i, 'murs'));
    // Contour extérieur d'un groupe : le coin tourné vers la gauche de son sommet le plus à gauche.
    const exterieurs = new Set<number>();
    for (const g of groupes) {
      let k = -1;
      coins.forEach((c, i) => {
        if (chef(c.sommet) !== g) return;
        const x = sommets[c.sommet]!.x;
        const versGauche = Math.cos(c.vers - Math.PI) >= Math.cos(c.ouverture / 2) - 1e-9;
        if (versGauche && (k < 0 || x < sommets[coins[k]!.sommet]!.x)) k = i;
      });
      if (k >= 0) exterieurs.add(racine(k));
    }
    const paires: [number, number, number][] = [];
    coins.forEach((c, i) => {
      if (!exterieurs.has(racine(i))) return;
      coins.forEach((d, j) => {
        if (chef(c.sommet) !== chef(d.sommet) && (j > i || !exterieurs.has(racine(j))))
          paires.push([distance(places[i]!, places[j]!), i, j]);
      });
    });
    paires.sort((x, y) => x[0] - y[0]);
    let aRelier = groupes.size - 1;
    for (const [l, i, j] of paires) {
      if (!aRelier) break;
      if (racine(i) === racine(j) || !voit(places[i]!, places[j]!, traits)) continue;
      lier(i, j, l);
      piece[racine(i)] = racine(j);
      aRelier--;
    }
  }

  /** Contours (un par côté de pièce) que touche un point. */
  const pieces = (p: Point) =>
    accrocher(p).map(({ trait, gauche }) => {
      const [ag, ad, bg, bd] = coinsDuTrait[trait]!;
      return racine(gauche ? Math.max(ag, bg) : Math.max(ad, bd));
    });
  // Contours vus de loin, tout autour de la maison : le dehors.
  const autour = (() => {
    const xs = sommets.map((p) => p.x);
    const ys = sommets.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const loin = Math.max(x1 - x0, y1 - y0) + epaisseur * 10;
    return new Set(
      Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8).flatMap((a) =>
        pieces({ x: (x0 + x1) / 2 + Math.cos(a) * loin * 2, y: (y0 + y1) / 2 + Math.sin(a) * loin * 2 }),
      ),
    );
  })();

  // Quelques bouts de mur sans aucune pièce fermée (plan pas fini) : rien ne dit où passer, comme sans murs.
  if (coins.every((_, i) => autour.has(racine(i)))) return null;

  const memePiece = (a: Point, b: Point): boolean => {
    if (voit(a, b)) {
      // Se voir à travers une porte ouverte, ce n'est pas être dans la même pièce.
      const portes = traits.filter((x) => x.passage);
      if (
        !portes.some((x) => {
          const p = sommets[x.a]!;
          const q = sommets[x.b]!;
          return cote(p, q, a) * cote(p, q, b) < 0 && cote(a, b, p) * cote(a, b, q) < 0;
        })
      )
        return true;
    }
    const ici = pieces(a);
    return pieces(b).some((x) => ici.includes(x));
  };

  /** Suite d'un calcul : du départ `a` jusqu'à `b` par le meilleur point d'entrée. */
  const finir = (a: Point, b: Point, facon: FaconCable, deja: Chemin | null): Chemin | null => {
    const de = calcul(a, facon);
    let fin = -1;
    let total = deja?.longueur ?? Infinity;
    for (const [i, l] of entrees(b, facon))
      if (de.d[i]! + l < total) {
        total = de.d[i]! + l;
        fin = i;
      }
    if (fin < 0) return deja;
    const milieu: Point[] = [];
    for (let i = fin; i >= 0; i = de.par[i]!) milieu.unshift(place(i, facon));
    return { longueur: total, trace: [a, ...milieu, b] };
  };
  const tendu = (a: Point, b: Point): Chemin | null =>
    voit(a, b) ? { longueur: distance(a, b), trace: [a, b] } : finir(a, b, 'court', null);
  const lelong = (a: Point, b: Point): Chemin | null => {
    // Même mur, même côté : tout droit le long du mur.
    let mieux: Chemin | null = null;
    for (const x of accrocher(a))
      for (const y of accrocher(b))
        if (x.trait === y.trait && x.gauche === y.gauche) {
          const longueur = x.ecart + distance(x.pied, y.pied) + y.ecart;
          if (!mieux || longueur < mieux.longueur) mieux = { longueur, trace: [a, contreLeMur(x), contreLeMur(y), b] };
        }
    return finir(a, b, 'murs', mieux);
  };

  /**
   * Point sur un mur isolé : il faut bien traverser la pièce. Tout droit jusqu'au pied d'un mur de l'autre groupe, puis
   * le long des murs ; le plus court de tous. null si aucun mur de l'autre groupe n'est en vue.
   */
  const traversee = (isole: Point, autre: Point): Chemin | null => {
    const ga = accrocher(isole)[0];
    const gb = accrocher(autre)[0];
    if (!ga || !gb) return null;
    const g = chef(traits[gb.trait]!.a);
    if (g === chef(traits[ga.trait]!.a)) return null;
    let mieux: Chemin | null = null;
    traits.forEach((x, k) => {
      if (chef(x.a) !== g) return;
      const a = sommets[x.a]!;
      const b = sommets[x.b]!;
      const pied = point(a, b, Math.min(1, Math.max(0, projeterSurSegment(isole, a, b).t)));
      const l = distance(isole, pied);
      if (l < epaisseur || (mieux && l >= mieux.longueur) || !voit(isole, point(isole, pied, 1 - epaisseur / 10 / l), traits)) return;
      const pose = contreLeMur({ trait: k, gauche: cote(a, b, isole) > 0, pied, ecart: 0 });
      const suite = lelong(autre, pose);
      if (suite && (!mieux || l + suite.longueur < mieux.longueur))
        mieux = { longueur: l + suite.longueur, trace: [isole, ...[...suite.trace].reverse()] };
    });
    return mieux;
  };

  return {
    memePiece,
    portes,
    dehors: (p) => pieces(p).every((x) => autour.has(x)),
    percer(p, max) {
      if (!pieces(p).every((x) => autour.has(x))) return [];
      // Tout droit, en face du point ; en biais seulement au coin de la maison, sans aucun mur en face. Sinon le trou
      // pouvait tomber dans l'axe d'une cloison voisine. Un seul trou par pièce, le plus court.
      const parPiece = new Map<number, { dedans: Point; longueur: number; enFace: boolean }>();
      pleins.forEach((x) => {
        const a = sommets[x.a]!;
        const b = sommets[x.b]!;
        const pied = projeterSurSegment(p, a, b).point;
        const ecart = distance(p, pied);
        if (ecart > x.epaisseur / 2 + max) return;
        if (ecart > 1 && !voit(p, point(p, pied, 1 - Math.min(0.5, 1 / ecart)))) return;
        const k = traits.indexOf(x);
        const gauche = cote(a, b, p) <= 0;
        const [ag, ad, bg, bd] = coinsDuTrait[k]!;
        const cotePiece = gauche ? Math.max(ag, bg) : Math.max(ad, bd);
        if (cotePiece < 0 || autour.has(racine(cotePiece))) return;
        const dedans = contreLeMur({ trait: k, gauche, pied, ecart: 0 });
        const longueur = distance(p, dedans);
        const enFace = ecart - Math.abs(cote(a, b, p)) / (distance(a, b) || 1) < 1;
        const deja = parPiece.get(racine(cotePiece));
        if (!deja || (enFace === deja.enFace ? longueur < deja.longueur : enFace))
          parPiece.set(racine(cotePiece), { dedans, longueur, enFace });
      });
      const trous = [...parPiece.values()];
      const droits = trous.filter((x) => x.enFace);
      return droits.length ? droits : trous;
    },
    auMur: (p) => accrocher(p).some((x) => x.ecart <= traits[x.trait]!.epaisseur / 2 + epaisseur),
    chemin(a, b, facon) {
      if (distance(a, b) < 1) return { longueur: 0, trace: [a, b] };
      const direct = facon === 'court' ? tendu(a, b) : lelong(a, b);
      if (facon === 'court' || groupes.size < 2) return direct;
      const parB = traversee(b, a);
      const parA = traversee(a, b);
      const possibles = [direct, parA, parB && { longueur: parB.longueur, trace: [...parB.trace].reverse() }].filter((x) => x !== null);
      return possibles.length ? possibles.reduce((x, y) => (y.longueur < x.longueur ? y : x)) : null;
    },
  };
}
