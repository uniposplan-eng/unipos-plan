// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Outils des essais « métamorphiques » (24/12/2026) : on ne connaît pas la bonne réponse, mais on sait
// comment elle doit changer (ou ne pas changer) quand on change le dossier. Les dossiers sont tirés au
// hasard avec une graine fixe et bâtis comme à l'écran : bibliothèque posée sur les points orange,
// symboles « à raccorder » posés sur le plan puis attribués à un circuit.

import { vi } from 'vitest';
import { ENTREES, placesDe, type ElementPalette } from '../src/editeur/bibliotheque';
import { inserer, modifierPropriete } from '../src/editeur/actions';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';
import { parcourir, supprimer } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { numeroter } from '../src/modele/numerotation';
import { nouvellePage, type ElementPlan, type PagePlan, type Point, type SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { attribuer, circuitsExistants, GROUPES_RACCORDER } from '../src/plan/raccorder';
import { placables } from '../src/plan/symboles-plan';
import { disposer, emplacementAccepte } from '../src/schema/disposition';

export const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };

/** Hasard à graine fixe (mulberry32) : les mêmes dossiers à chaque lancement. */
export class Hasard {
  private a: number;
  constructor(graine: number) {
    this.a = graine >>> 0;
  }
  nombre(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  entier(min: number, max: number): number {
    return min + Math.floor(this.nombre() * (max - min + 1));
  }
  chance(p: number): boolean {
    return this.nombre() < p;
  }
  un<T>(liste: readonly T[]): T {
    return liste[Math.floor(this.nombre() * liste.length)]!;
  }
  melanger<T>(liste: readonly T[]): T[] {
    const l = [...liste];
    for (let i = l.length - 1; i > 0; i--) {
      const j = this.entier(0, i);
      [l[i], l[j]] = [l[j]!, l[i]!];
    }
    return l;
  }
}

/** Identifiants tirés d'une graine fixe eux aussi : un cas se rejoue à l'identique. */
export function identifiantsFixes(graine: number): void {
  const h = new Hasard(graine);
  const quatre = () => h.entier(0, 65535).toString(16).padStart(4, '0');
  vi.spyOn(crypto, 'randomUUID').mockImplementation(
    () => `${quatre()}${quatre()}-${quatre()}-4${quatre().slice(1)}-a${quatre().slice(1)}-${quatre()}${quatre()}${quatre()}`,
  );
}

export const noeuds = (racine: Noeud): Noeud[] => {
  const l: Noeud[] = [];
  parcourir(racine, (n) => l.push(n));
  return l;
};
export const changer = (n: Noeud, f: (n: Noeud) => Noeud): Noeud => {
  const x = f(n);
  return { ...x, enfants: x.enfants.map((e) => changer(e, f)) };
};
export const avecSchema = (d: DocumentUnipos, schema: Noeud): DocumentUnipos => ({ ...d, schema });
export const avecPages = (d: DocumentUnipos, f: (p: PagePlan) => PagePlan): DocumentUnipos => ({
  ...d,
  plan: { ...d.plan, pages: d.plan.pages.map(f) },
});
/** Protections qui portent une lettre et rien d'autre que des points derrière elles (pas un coffret). */
export function circuits(d: DocumentUnipos): Noeud[] {
  const ids = new Set(circuitsExistants(d.schema).map((c) => c.protectionId));
  return noeuds(d.schema).filter(
    (n) => ids.has(n.id) && !noeuds(n).some((x) => x !== n && (ids.has(x.id) || x.type === 'tableau' || x.type === 'differentiel')),
  );
}
/** Parent d'un élément du schéma. */
export const parentDe = (racine: Noeud, id: string): Noeud | undefined => noeuds(racine).find((n) => n.enfants.some((e) => e.id === id));

// ----- Dossiers au hasard -----

const CIRCUITS_FAITS = ENTREES.filter((e) => e.id.startsWith('circuit-'));
export const A_RACCORDER = GROUPES_RACCORDER.filter((g) => g.nom !== 'Domotique').flatMap((g) => g.entrees);

/** Pose une entrée de la bibliothèque sur un point orange qui l'accepte, comme un clic dans l'onglet Schéma. */
export function poserAuHasard(h: Hasard, entree: ElementPalette): void {
  const compose = !!entree.modele.enfants?.length || !!entree.freres;
  const points = disposer(lireEtat().document.schema).emplacements.filter((e) =>
    emplacementAccepte(e, placesDe(entree), compose, h.chance(0.3)),
  );
  if (points.length) inserer(h.un(points).action, entree);
}

const mur = (id: string, a: Point, b: Point): ElementPlan => ({ id, type: 'mur', p1: a, p2: b, epaisseur: 100, fleche: 0 });

/** Étage de 2 à 6 pièces en damier : murs extérieurs, murs intérieurs, une porte dans chacun. */
function etage(h: Hasard, titre: string): { page: PagePlan; places: { mur: Point[]; milieu: Point[] } } {
  const page = nouvellePage(titre);
  const colonnes = [0];
  for (let i = 0; i < h.entier(2, 3); i++) colonnes.push(colonnes[i]! + h.entier(28, 50) * 100);
  const lignes = [0];
  for (let i = 0; i < h.entier(1, 2); i++) lignes.push(lignes[i]! + h.entier(28, 45) * 100);
  const [L, H] = [colonnes.at(-1)!, lignes.at(-1)!];
  let k = 0;
  const id = () => `${page.id}-${++k}`;
  const p = (x: number, y: number): Point => ({ x, y });
  const elements: ElementPlan[] = [
    mur(id(), p(0, 0), p(L, 0)),
    mur(id(), p(L, 0), p(L, H)),
    mur(id(), p(L, H), p(0, H)),
    mur(id(), p(0, H), p(0, 0)),
  ];
  const porte = (a: Point, b: Point) =>
    elements.push({
      id: id(),
      type: 'porte',
      p1: a,
      p2: b,
      epaisseur: 100,
      modele: 'pivotante',
      sens: h.chance(0.5) ? 'droite' : 'gauche',
      retournee: h.chance(0.5),
    });
  for (const x of colonnes.slice(1, -1))
    for (let j = 1; j < lignes.length; j++) {
      const [a, b] = [lignes[j - 1]!, lignes[j]!];
      elements.push(mur(id(), p(x, a), p(x, b)));
      const y = a + h.entier(3, Math.floor((b - a) / 100) - 13) * 100;
      porte(p(x, y), p(x, y + 830));
    }
  for (const y of lignes.slice(1, -1))
    for (let i = 1; i < colonnes.length; i++) {
      const [a, b] = [colonnes[i - 1]!, colonnes[i]!];
      elements.push(mur(id(), p(a, y), p(b, y)));
      const x = a + h.entier(3, Math.floor((b - a) / 100) - 13) * 100;
      porte(p(x, y), p(x + 830, y));
    }
  const places = { mur: [] as Point[], milieu: [] as Point[] };
  const NOMS = ['Séjour', 'Cuisine', 'Chambre 1', 'Chambre 2', 'Salle de bain', 'Cave'];
  let nom = 0;
  for (let i = 1; i < colonnes.length; i++)
    for (let j = 1; j < lignes.length; j++) {
      const [g, d, haut, bas] = [colonnes[i - 1]!, colonnes[i]!, lignes[j - 1]!, lignes[j]!];
      const milieu = p((g + d) / 2, (haut + bas) / 2);
      elements.push({
        id: id(),
        type: 'texte',
        position: p(milieu.x, milieu.y + 400),
        texte: NOMS[nom++ % NOMS.length]!,
        taille: 2,
        angle: 0,
        ...(h.chance(0.15) ? { apparent: true } : {}),
      });
      for (let q = 0; q < 6; q++) {
        const x = h.entier(g + 300, d - 300);
        const y = h.entier(haut + 300, bas - 300);
        places.mur.push(h.un([p(x, haut + 60), p(x, bas - 60), p(g + 60, y), p(d - 60, y)]));
        places.milieu.push(p(x, y));
      }
    }
  return { page: { ...page, elements }, places };
}

export const poser = (noeudId: string, position: Point, rotation = 0): SymbolePlace => ({
  id: crypto.randomUUID(),
  noeudId,
  position,
  rotation,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});

export interface Cas {
  numero: number;
  doc: DocumentUnipos;
}

/** Dossier n° `numero` : toujours le même pour un même numéro. */
export function dossierAuHasard(numero: number): DocumentUnipos {
  const h = new Hasard(numero * 7919 + 17);
  ouvrirDocument(nouveauDocument({ differentiels30: h.entier(1, 3), polesPrincipal: h.un([2, 4]) }), null);
  if (h.chance(0.4)) poserAuHasard(h, h.un(ENTREES.filter((e) => e.modele.type === 'tableau')));
  for (let i = h.entier(2, 8); i > 0; i--) poserAuHasard(h, h.un(CIRCUITS_FAITS));
  for (let i = h.entier(0, 8); i > 0; i--) poserAuHasard(h, h.un(ENTREES));
  for (const n of noeuds(lireEtat().document.schema)) {
    if (n.type === 'cable' && h.chance(0.15)) modifierPropriete(n.id, 'section', h.un([1, 1.5, 2.5, 4, 6]));
    if (n.type === 'cable' && h.chance(0.15)) modifierPropriete(n.id, 'longueur', h.entier(3, 40));
    if (n.type === 'cable' && h.chance(0.1)) modifierPropriete(n.id, 'pose', h.un(['encastree', 'apparente', 'souterraine']));
    if (n.type === 'disjoncteur' && h.chance(0.15)) modifierPropriete(n.id, 'calibre', h.un([10, 16, 20, 25, 32]));
    if (n.type === 'disjoncteur' && h.chance(0.3)) modifierPropriete(n.id, 'nomCircuit', h.un(['Cuisine', 'Étage', 'Garage <2>']));
    if (n.type === 'prise' && h.chance(0.1)) modifierPropriete(n.id, 'enfant', false);
  }
  for (const c of noeuds(lireEtat().document.schema)
    .filter((n) => n.type === 'tableau')
    .slice(1))
    if (h.chance(0.7)) modifierPropriete(c.id, 'coffretSepare', true);
  let d = lireEtat().document;

  // Plan : une ou deux pages, tout ce qui se pose (ou presque), et des symboles posés d'abord sur le plan.
  const etages = [etage(h, 'Rez-de-chaussée'), ...(h.chance(0.35) ? [etage(h, 'Étage')] : [])];
  const libres = Array.from({ length: h.entier(0, 7) }, () => {
    const e = h.un(A_RACCORDER);
    return creerNoeud(e.type, structuredClone(e.proprietes));
  });
  const surPlan = placables(d.schema, [], numeroter(d.schema));
  const complet = h.chance(0.6);
  for (const x of [...surPlan, ...libres.map((noeud) => ({ noeud, mural: noeud.type !== 'point-lumineux', nombre: 1 }))]) {
    const libre = libres.includes(x.noeud);
    if (!libre && !complet && h.chance(0.3)) continue;
    const e = h.un(etages);
    const place = h.un(x.mural ? e.places.mur : e.places.milieu);
    e.page.symboles.push(poser(x.noeud.id, { ...place }, h.un([0, 90, 180, 270])));
  }
  d = { ...d, plan: { ...d.plan, pages: etages.map((e) => e.page), libres } };
  // Une partie est attribuée depuis le plan : à un circuit existant ou à un nouveau.
  let reste = h.melanger(libres.map((n) => n.id));
  while (reste.length && h.chance(0.8)) {
    const lot = reste.slice(0, h.entier(1, 3));
    reste = reste.slice(lot.length);
    const c = circuits(d);
    d = attribuer(d, lot, c.length && h.chance(0.6) ? h.un(c).id : null, DEFAUTS);
  }
  // Comme après « Ouvrir » : la domotique est rangée.
  ouvrirDocument(d, null);
  return lireEtat().document;
}

// ----- Relations -----

export type Relation = (d: DocumentUnipos, h: Hasard) => string | null;

const essayer = (r: Relation, c: Cas): string | null => {
  try {
    return r(c.doc, new Hasard(c.numero));
  } catch (e) {
    return `plantage : ${e instanceof Error ? e.message : String(e)}`;
  }
};

/** Enlève tout ce qui peut l'être tant que la relation reste violée. */
function reduire(r: Relation, cas: Cas): Cas {
  const plante = !!essayer(r, cas)?.startsWith('plantage');
  let mieux = cas;
  const tenter = (doc: DocumentUnipos) => {
    const v = doc === mieux.doc ? null : essayer(r, { ...mieux, doc });
    if (!v || v.startsWith('plantage') !== plante) return false;
    mieux = { ...mieux, doc };
    return true;
  };
  for (let tour = 0, change = true; change && tour < 4; tour++) {
    change = false;
    for (const n of noeuds(mieux.doc.schema).slice(1))
      for (const branche of [true, false])
        if (noeuds(mieux.doc.schema).some((x) => x.id === n.id))
          change = tenter(avecSchema(mieux.doc, supprimer(mieux.doc.schema, n.id, branche))) || change;
    for (const n of mieux.doc.plan.libres)
      change = tenter({ ...mieux.doc, plan: { ...mieux.doc.plan, libres: mieux.doc.plan.libres.filter((x) => x !== n) } }) || change;
    for (const s of mieux.doc.plan.pages.flatMap((p) => p.symboles))
      change = tenter(avecPages(mieux.doc, (p) => ({ ...p, symboles: p.symboles.filter((x) => x.id !== s.id) }))) || change;
    for (const e of mieux.doc.plan.pages.flatMap((p) => p.elements))
      change = tenter(avecPages(mieux.doc, (p) => ({ ...p, elements: p.elements.filter((x) => x.id !== e.id) }))) || change;
  }
  return mieux;
}

const dessin = (n: Noeud, marge = '  '): string =>
  `${marge}${n.type} ${n.id.slice(0, 4)} ${JSON.stringify(n.proprietes)}\n${n.enfants.map((e) => dessin(e, `${marge}  `)).join('')}`;

/** Essaie la relation sur tous les cas ; en cas de violation : combien, et le plus petit dossier qui la montre. */
export function violations(cas: readonly Cas[], r: Relation): string {
  const rates = cas.flatMap((c) => {
    const v = essayer(r, c);
    return v ? [{ c, v }] : [];
  });
  if (!rates.length) return '';
  const petit = reduire(r, rates.reduce((a, b) => (JSON.stringify(b.c.doc).length < JSON.stringify(a.c.doc).length ? b : a)).c);
  const symboles = petit.doc.plan.pages.map((p) => p.symboles.map((s) => `${s.noeudId.slice(0, 4)}@${s.position.x},${s.position.y}`));
  return [
    `${rates.length} dossier(s) sur ${cas.length} : ${rates.slice(0, 8).map(({ c, v }) => `\n- n° ${c.numero} : ${v.slice(0, 400)}`)}`,
    `Plus petit (n° ${petit.numero}) : ${essayer(r, petit)?.slice(0, 1500)}`,
    dessin(petit.doc.schema),
    `libres : ${petit.doc.plan.libres.map((n) => dessin(n)).join('')}`,
    `posés : ${JSON.stringify(symboles)}`,
    `éléments : ${petit.doc.plan.pages.map((p) => p.elements.length)}`,
  ].join('\n');
}

/** Différences entre deux tables, en clair. */
export function differences(a: ReadonlyMap<string, unknown>, b: ReadonlyMap<string, unknown>): string | null {
  const l: string[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const [x, y] = [JSON.stringify(a.get(k)), JSON.stringify(b.get(k))];
    if (x !== y) l.push(`${k} : ${x} → ${y}`);
  }
  return l.length ? l.join(' | ') : null;
}
