// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Trajet d'un câble entre deux points posés sur le plan (règles de l'auteur du 20/12/2026), la même façon de mesurer
// pour tous les câbles :
// - au plus court par les portes et les passages (d'office), ou en longeant les murs ; jamais à travers un mur ;
// - d'un point au suivant dans la même pièce (pontage) : toujours le long des murs ;
// - dans une pièce marquée « Apparente » : toujours le long des murs ;
// - câble enterré ou aérien, dehors : tout droit ;
// - point dehors contre la façade : le mur extérieur est percé (sa réponse du 22/12/2026), sauf si la porte est plus près ;
// - d'un étage à l'autre : à la verticale (comme toujours) ou par l'escalier dessiné, au plus court.
// Plan sans murs, ou aucune porte ne mène à la pièce : ancienne mesure à angle droit, signalée dans la liste.

import type { PagePlan, Point } from '../modele/plan';
import { cheminsDeLaPage, type Chemin, type FaconCable } from '../plan/chemin';
import { cadresApparents, type Cadre } from '../plan/pieces';
import { etagesDesPages } from './etages';
import type { Pose } from './poses';

/** Pourquoi un trajet est mesuré à angle droit : page sans murs, ou pas de porte vers le point. */
export type Repli = 'murs' | 'porte';

export interface Trajet {
  /** Longueur en mètres, sans les montées et descentes vers les points ; NaN : page sans échelle. */
  metres: number;
  /** Part dans les pièces marquées « Apparente » (m). */
  apparent: number;
  repli?: Repli;
}

export type SorteTrajet = 'alimentation' | 'pontage' | 'droit';

export interface Trajets {
  entre(a: Pose, b: Pose, sorte?: SorteTrajet): Trajet;
  /** Trajet d'un fil de terre : tout droit dès qu'il va dehors (enterré), sinon comme les autres câbles. */
  terre(a: Pose, b: Pose): Trajet;
  /** Le point est-il dans une pièce marquée « Apparente » ? */
  enApparent(q: Pose): boolean;
}

const ecart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const equerre = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const contient = (c: Cadre, p: Point) => p.x >= c.gauche && p.x <= c.droite && p.y >= c.haut && p.y <= c.bas;

/** Longueur dans des rectangles du trajet en équerre de a à b (d'abord en largeur, puis en hauteur). */
function dansLesCadres(a: Point, b: Point, cadres: readonly Cadre[]): number {
  let total = 0;
  for (const c of cadres) {
    // Trait en largeur à la hauteur de a, puis trait en hauteur à la place de b.
    if (a.y >= c.haut && a.y <= c.bas)
      total += Math.max(0, Math.min(Math.max(a.x, b.x), c.droite) - Math.max(Math.min(a.x, b.x), c.gauche));
    if (b.x >= c.gauche && b.x <= c.droite)
      total += Math.max(0, Math.min(Math.max(a.y, b.y), c.bas) - Math.max(Math.min(a.y, b.y), c.haut));
  }
  return Math.min(total, equerre(a, b));
}

/** Morceaux d'un tracé, dedans et dehors des pièces apparentes, dans l'ordre. */
function decouper(trace: readonly Point[], cadres: readonly Cadre[]): { de: Point; vers: Point; longueur: number; cadre: Cadre | null }[] {
  const res: { de: Point; vers: Point; longueur: number; cadre: Cadre | null }[] = [];
  for (let i = 1; i < trace.length; i++) {
    const p = trace[i - 1]!;
    const q = trace[i]!;
    const l = ecart(p, q);
    if (l < 1e-6) continue;
    const coupes = [0, 1];
    for (const c of cadres) {
      if (q.x !== p.x) coupes.push((c.gauche - p.x) / (q.x - p.x), (c.droite - p.x) / (q.x - p.x));
      if (q.y !== p.y) coupes.push((c.haut - p.y) / (q.y - p.y), (c.bas - p.y) / (q.y - p.y));
    }
    const bornes = coupes.filter((t) => t >= 0 && t <= 1).sort((x, y) => x - y);
    const en = (t: number): Point => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    for (let k = 1; k < bornes.length; k++) {
      const [t0, t1] = [bornes[k - 1]!, bornes[k]!];
      if (t1 - t0 < 1e-9) continue;
      const cadre = cadres.find((c) => contient(c, en((t0 + t1) / 2))) ?? null;
      const dernier = res[res.length - 1];
      if (dernier && dernier.cadre === cadre) {
        dernier.vers = en(t1);
        dernier.longueur += l * (t1 - t0);
      } else res.push({ de: en(t0), vers: en(t1), longueur: l * (t1 - t0), cadre });
    }
  }
  return res;
}

/** Contre la façade : à 60 cm au plus du mur extérieur, en vrai (mm ; les piquets de terre sont dessinés plus loin). */
const CONTRE_FACADE = 600;

/** Milieux des escaliers dessinés d'une page. */
const escaliers = (page: PagePlan): Point[] =>
  page.elements.flatMap((e) =>
    e.type === 'escalier' ? [{ x: (e.p1.x + e.p2.x) / 2, y: (e.p1.y + e.p2.y) / 2 }] : e.type === 'escalier-tournant' ? [e.centre] : [],
  );

/**
 * Trajets sur les pages d'un plan. `facteurDe` : échelle des distances d'une page (null : inconnue) ; `etage` : hauteur
 * d'un étage, plancher compris (m).
 */
export function trajetsDuPlan(
  pages: readonly PagePlan[],
  facteurDe: (page: number) => number | null,
  etage: number,
  facon: FaconCable,
): Trajets {
  const etages = etagesDesPages(pages);
  const cadres = pages.map((page) => cadresApparents(page));
  const marches = pages.map(escaliers);
  const chemins = (i: number) => (pages[i] ? cheminsDeLaPage(pages[i]!) : null);
  const denivele = (a: Pose, b: Pose) => Math.abs(etages[a.page]! - etages[b.page]!) * etage;

  /** Ancienne mesure : à angle droit, sans regarder les murs. */
  const aAngleDroit = (a: Pose, b: Pose, fa: number, fb: number, repli: Repli): Trajet => {
    const surB = dansLesCadres(a.position, b.position, cadres[b.page] ?? []) * fb;
    const surA = a.page === b.page ? 0 : dansLesCadres(a.position, b.position, cadres[a.page] ?? []) * fa;
    const l = equerre(a.position, b.position);
    return {
      metres: (l / 1000) * ((fa + fb) / 2) + denivele(a, b),
      apparent: Math.min(surA + surB, l * Math.max(fa, fb)) / 1000,
      repli,
    };
  };

  /** Sur une page : mm du dessin, et part apparente ; null si aucun chemin. Le mur extérieur peut être percé à chaque bout. */
  const surLaPage = (i: number, a: Point, b: Point, sorte: SorteTrajet): { longueur: number; apparent: number } | null => {
    const c = chemins(i);
    if (!c) return null;
    const max = CONTRE_FACADE / (facteurDe(i) ?? 1);
    const bouts = (p: Point) => [{ dedans: p, longueur: 0 }, ...c.percer(p, max)];
    let mieux: { longueur: number; apparent: number } | null = null;
    for (const x of bouts(a))
      for (const y of bouts(b)) {
        const t = sansPercer(i, x.dedans, y.dedans, sorte);
        const l = t && t.longueur + x.longueur + y.longueur;
        if (t && l !== null && (!mieux || l < mieux.longueur)) mieux = { longueur: l, apparent: t.apparent };
      }
    return mieux;
  };
  const sansPercer = (i: number, a: Point, b: Point, sorte: SorteTrajet): { longueur: number; apparent: number } | null => {
    const c = chemins(i);
    if (!c) return null;
    const lelong = facon === 'murs' || (sorte === 'pontage' && c.memePiece(a, b) && c.auMur(a) && c.auMur(b));
    const chemin: Chemin | null = c.chemin(a, b, lelong ? 'murs' : 'court');
    if (!chemin) return null;
    const ici = cadres[i]!;
    if (!ici.length) return { longueur: chemin.longueur, apparent: 0 };
    const morceaux = decouper(chemin.trace, ici);
    if (lelong) {
      const total = morceaux.reduce((x, m) => x + m.longueur, 0) || 1;
      const dedans = morceaux.reduce((x, m) => x + (m.cadre ? m.longueur : 0), 0);
      return { longueur: chemin.longueur, apparent: (chemin.longueur * dedans) / total };
    }
    // Au plus court, sauf dans les pièces apparentes : là, le long des murs (à angle droit sous un carport ouvert).
    let longueur = 0;
    let apparent = 0;
    for (const m of morceaux) {
      const l = !m.cadre
        ? m.longueur
        : m.cadre.ouvert
          ? equerre(m.de, m.vers)
          : Math.max(m.longueur, c.chemin(m.de, m.vers, 'murs')?.longueur ?? 0);
      longueur += l;
      if (m.cadre) apparent += l;
    }
    return { longueur, apparent };
  };

  const calculer = (a: Pose, b: Pose, sorte: SorteTrajet): Trajet => {
    const fa = facteurDe(a.page);
    const fb = facteurDe(b.page);
    if (fa === null || fb === null) return { metres: Number.NaN, apparent: 0 };
    if (!chemins(a.page) && !chemins(b.page)) return aAngleDroit(a, b, fa, fb, 'murs');
    if (sorte === 'droit') return { metres: (ecart(a.position, b.position) / 1000) * ((fa + fb) / 2) + denivele(a, b), apparent: 0 };
    if (a.page === b.page) {
      const t = surLaPage(a.page, a.position, b.position, sorte);
      return t ? { metres: (t.longueur * fa) / 1000, apparent: (t.apparent * fa) / 1000 } : aAngleDroit(a, b, fa, fb, 'porte');
    }
    // D'une page à l'autre : jusqu'au passage sur la page de départ, puis depuis le passage sur l'autre.
    const par = (surA: Point, surB: Point): Trajet | null => {
      const x = ecart(a.position, surA) < 1 ? { longueur: 0, apparent: 0 } : surLaPage(a.page, a.position, surA, 'alimentation');
      const y = ecart(surB, b.position) < 1 ? { longueur: 0, apparent: 0 } : surLaPage(b.page, surB, b.position, 'alimentation');
      if (!x || !y) return null;
      return { metres: (x.longueur * fa + y.longueur * fb) / 1000 + denivele(a, b), apparent: (x.apparent * fa + y.apparent * fb) / 1000 };
    };
    const meilleur = (liste: (Trajet | null)[]) => liste.reduce<Trajet | null>((m, x) => (x && (!m || x.metres < m.metres) ? x : m), null);
    const autreEtage = etages[a.page] !== etages[b.page];
    const ea = autreEtage ? marches[a.page]! : [];
    const eb = autreEtage ? marches[b.page]! : [];
    const pres = (p: Point, liste: readonly Point[]) => liste.reduce((m, q) => (ecart(p, q) < ecart(p, m) ? q : m));
    const parEscalier =
      ea.length && eb.length
        ? meilleur(ea.map((s) => par(s, pres(s, eb))))
        : meilleur([...ea.map((s) => par(s, s)), ...eb.map((s) => par(s, s))]);
    return meilleur([parEscalier, par(a.position, a.position), par(b.position, b.position)]) ?? aAngleDroit(a, b, fa, fb, 'porte');
  };

  const deja = new Map<string, Trajet>();
  const entre = (a: Pose, b: Pose, sorte: SorteTrajet = 'alimentation'): Trajet => {
    const cle = `${sorte} ${a.page} ${a.position.x} ${a.position.y} ${b.page} ${b.position.x} ${b.position.y}`;
    let t = deja.get(cle);
    if (!t) deja.set(cle, (t = calculer(a, b, sorte)));
    return t;
  };
  const dehors = (q: Pose) => chemins(q.page)?.dehors(q.position) ?? false;
  return {
    entre,
    terre: (a, b) => entre(a, b, dehors(a) || dehors(b) ? 'droit' : 'alimentation'),
    enApparent: (q) => (cadres[q.page] ?? []).some((c) => contient(c, q.position)),
  };
}
