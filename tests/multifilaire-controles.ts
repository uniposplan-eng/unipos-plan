// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Contrôles communs aux essais du multifilaire : tout ce qui doit être vrai d'une feuille, quel que soit le dossier.

import { existsSync, readdirSync } from 'node:fs';
import { expect } from 'vitest';
import { parcourir } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { zoneUtile, type Format } from '../src/impression/pages';
import { t } from '../src/langues';
import { fautesDesCircuits } from './multifilaire-circuits-controles';
import { schemaMultifilaire, type FeuilleMulti } from '../src/multifilaire/feuilles';

/** Les copies de vrais dossiers ne sont que sur ce PC (jamais dans Git) : essayées si elles sont là. */
export const fichiersEssai: string[] = ['src/guides/exemples', '../essais/chemin']
  .filter(existsSync)
  .flatMap((d) => readdirSync(d).map((f) => `${d}/${f}`))
  .filter((f) => f.endsWith('.unipos'));

export const n = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []): Noeud => ({ ...creerNoeud(type, p), enfants });

/** Le début d'un texte à trou, dans la langue choisie, prêt pour une expression régulière : « suite en {n} » donne « suite en ». */
const debut = (cle: string, trou: string): string =>
  t(cle, { [trou]: '\u0001' })
    .split('\u0001')[0]!
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Textes qui se couvrent (plus d'un demi-millimètre dans les deux sens) ou qui sortent de la zone. */
function defauts(f: FeuilleMulti, z: { largeur: number; hauteur: number }): string[] {
  const r: string[] = [];
  f.textes.forEach((a, i) => {
    if (a.x < -0.6 || a.x + a.l > z.largeur + 0.6 || a.y < -0.5 || a.y + a.h > z.hauteur + 1) r.push(`hors feuille : ${a.t}`);
    for (const b of f.textes.slice(i + 1)) {
      const dx = Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x);
      const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (dx > 0.5 && dy > 0.35) r.push(`« ${a.t} » sur « ${b.t} »`);
    }
  });
  // Un point plein raccorde deux traits du même conducteur : aucun raccordement dans le vide.
  for (const p of f.points) {
    const passe = (a: (typeof f.segments)[number]) =>
      a.c === p.c &&
      p.x > Math.min(a.x1, a.x2) - 0.05 &&
      p.x < Math.max(a.x1, a.x2) + 0.05 &&
      p.y > Math.min(a.y1, a.y2) - 0.05 &&
      p.y < Math.max(a.y1, a.y2) + 0.05;
    const la = f.segments.filter(passe);
    if (!la.some((a) => a.y1 === a.y2) || !la.some((a) => a.x1 === a.x2)) r.push(`point ${p.c} dans le vide en ${p.x}, ${p.y}`);
  }
  // Deux conducteurs différents l'un sur l'autre : court-circuit dessiné.
  f.segments.forEach((a, i) => {
    for (const b of f.segments.slice(i + 1)) {
      if (a.c === b.c) continue;
      const vertical = a.x1 === a.x2 && b.x1 === b.x2 && Math.abs(a.x1 - b.x1) < 0.4;
      const horizontal = a.y1 === a.y2 && b.y1 === b.y2 && Math.abs(a.y1 - b.y1) < 0.4;
      const commun = (p: number[], q: number[]) => Math.min(Math.max(...p), Math.max(...q)) - Math.max(Math.min(...p), Math.min(...q));
      if ((vertical && commun([a.y1, a.y2], [b.y1, b.y2]) > 0.3) || (horizontal && commun([a.x1, a.x2], [b.x1, b.x2]) > 0.3))
        r.push(`${a.c} sur ${b.c} en ${a.x1.toFixed(1)}, ${a.y1.toFixed(1)}`);
    }
  });
  return r;
}

/** Bobine : un conducteur arrive en haut, un autre repart en bas. Limite du coffret : jamais traversée sans borne. */
function raccordements(f: FeuilleMulti, borniers: boolean): string[] {
  const r: string[] = [];
  const la = (a: number, b: number) => Math.abs(a - b) < 0.02;
  for (const b of f.bobines) {
    const haut = f.segments.filter((s) => la(s.x1, b.x) && la(s.x2, b.x) && la(Math.max(s.y1, s.y2), b.haut));
    const bas = f.segments.filter((s) => la(s.x1, b.x) && la(s.x2, b.x) && la(Math.min(s.y1, s.y2), b.bas));
    if (haut.length !== 1 || bas.length !== 1 || haut[0]!.c === bas[0]!.c) r.push(`bobine mal raccordée en ${b.x}`);
  }
  if (!borniers && f.bornes.length) r.push('borne dessinée sans qu’il y ait de bornier');
  for (const s of f.limite === undefined || !borniers ? [] : f.segments) {
    if (s.c === 'PE' || Math.min(s.y1, s.y2) > f.limite! || Math.max(s.y1, s.y2) < f.limite!) continue;
    if (!f.bornes.some((b) => la(b.x, s.x1) && b.y < f.limite!)) r.push(`${s.c} sort sans borne en ${s.x1}`);
  }
  return r;
}

/** Appareils au bout des câbles : dans la feuille, jamais l'un sur l'autre ni sur un texte, et chaque fil continue là où il arrive. */
function appareils(f: FeuilleMulti, z: { largeur: number; hauteur: number }): string[] {
  const r: string[] = [];
  const commun = (a: number, al: number, b: number, bl: number) => Math.min(a + al, b + bl) - Math.max(a, b);
  f.circuits.forEach(({ x, y, rangs, circuit }, i) => {
    if (x + circuit.largeur > z.largeur + 0.6 || y + circuit.hauteur > z.hauteur + 0.6)
      r.push(`appareils hors feuille : ${(x + circuit.largeur).toFixed(1)}, ${(y + circuit.hauteur).toFixed(1)}`);
    for (const b of f.circuits.slice(i + 1))
      if (commun(x, circuit.largeur, b.x, b.circuit.largeur) > 0.5 && commun(y, circuit.hauteur, b.y, b.circuit.hauteur) > 0.5)
        r.push(`appareils l'un sur l'autre en ${b.x}`);
    for (const t of f.textes)
      if (commun(x, circuit.largeur, t.x, t.l) > 0.5 && commun(y, circuit.hauteur, t.y, t.h) > 0.35) r.push(`« ${t.t} » sur des appareils`);
    for (const e of circuit.feuille.feuille.elements) {
      if (e.type !== 'potentiel') continue;
      const nom = String(e.p!.nom);
      const xk = x + rangs.indexOf(nom as (typeof rangs)[number]) * circuit.pas;
      const arrive = (s: (typeof f.segments)[number]) =>
        s.c === nom && Math.abs(s.x1 - xk) < 0.05 && Math.abs(s.x2 - xk) < 0.05 && Math.abs(Math.max(s.y1, s.y2) - y) < 0.05;
      if (!f.segments.some(arrive)) r.push(`${nom} n'arrive pas aux appareils en ${x}, ${y}`);
    }
  });
  return r;
}

/** `retouche` : textes déplacés à la main, qui peuvent en couvrir un autre (jamais sortir de la feuille). */
export function controler(doc: DocumentUnipos, format: Format = 'A4', retouche = false) {
  const z = zoneUtile(format);
  const m = schemaMultifilaire(doc, z);
  const attendus: string[] = [];
  parcourir(doc.schema, (x) => {
    if (x !== doc.schema) attendus.push(x.id);
  });
  const vus = new Map<string, number>();
  for (const id of m.couverts) vus.set(id, (vus.get(id) ?? 0) + 1);
  const types = new Map<string, string>();
  parcourir(doc.schema, (x) => types.set(x.id, x.type));
  expect(attendus.filter((id) => !vus.has(id)).map((id) => types.get(id))).toEqual([]);
  expect([...vus].filter(([, k]) => k > 1).map(([id]) => types.get(id))).toEqual([]);
  expect(m.couverts.filter((id) => !attendus.includes(id))).toEqual([]);
  // Feuilles « Commande » : chaque bobine et chaque module une seule fois. Derrière un onduleur (secours),
  // les circuits sont seulement cités sur la feuille de puissance.
  const secours = new Set<string>();
  const surCommande = new Set<string>();
  parcourir(doc.schema, (x) => {
    if (x.type === 'onduleur') parcourir(x, (y) => void secours.add(y.id));
    if (x.type === 'module' || (x.type === 'relais' && x.proprietes.partie === 'bobine')) surCommande.add(x.id);
  });
  expect([...surCommande].filter((id) => !m.commandes.includes(id) && !secours.has(id)).map((id) => types.get(id))).toEqual([]);
  expect(m.commandes.filter((id, i) => m.commandes.indexOf(id) !== i).map((id) => types.get(id))).toEqual([]);
  for (const f of m.feuilles) {
    expect(f.svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(
      defauts(f, z).filter((x) => !retouche || !x.startsWith('«')),
      f.titre,
    ).toEqual([]);
    expect(raccordements(f, doc.multifilaire?.borniers === true), f.titre).toEqual([]);
    expect(
      appareils(f, z).filter((x) => !retouche || !x.startsWith('«')),
      f.titre,
    ).toEqual([]);
  }
  if (m.circuits) {
    expect(fautesDesCircuits(m.circuits, doc.schema)).toEqual([]);
    // Coupé en colonnes et en feuilles : rien de perdu, rien deux fois.
    expect(m.feuilles.flatMap((f) => f.circuits).length).toBe(m.circuits.feuilles.length);
    const poses = [...m.circuits.dessines, ...m.circuits.blocs];
    expect(poses.filter((id, i) => poses.indexOf(id) !== i).map((id) => types.get(id))).toEqual([]);
  }
  // Le plan des bornes reprend toutes les bornes dessinées, dans l'ordre, coffret par coffret.
  expect(m.feuilles.flatMap((f) => f.rangsDePlan).sort()).toEqual(m.feuilles.flatMap((f) => f.bornes.map((b) => b.nom)).sort());
  // Renvois entre bobine et contact : à la feuille et à la colonne dites, il y a bien une bobine, ou un
  // contact qui renvoie lui-même vers ici.
  const largeurColonne = z.largeur / (z.largeur > 350 ? 14 : 10);
  const [bobine, suiteEn, suiteDe, vient] = [
    debut('bobine en {v}', 'v'),
    debut('suite en {n}', 'n'),
    debut('suite de {n}', 'n'),
    debut('vient de {n}', 'n'),
  ];
  const voir = debut('commande : voir {feuille}', 'feuille');
  const renvois = m.feuilles.flatMap((f, i) =>
    f.textes.flatMap((x, k) => {
      let entier = x.t;
      for (let j = k + 1; new RegExp(`^${bobine}( .*,)?$`).test(entier); j++) entier += ` ${f.textes[j]!.t}`;
      const r = new RegExp(`^${bobine} ([\\d., ]+)$`).exec(entier);
      return r ? r[1]!.split(', ').map((vers) => ({ de: i + 1, quoi: 'bobine', vers })) : [];
    }),
  );
  // Les contacts dessinés sous une bobine disent où ils sont.
  m.feuilles.forEach((f, i) => renvois.push(...f.contactsDeBobine.map((vers) => ({ de: i + 1, quoi: 'contact', vers }))));
  for (const r of renvois) {
    const [no, col] = r.vers.split('.').map(Number) as [number, number];
    const cible = m.feuilles[no - 1]!;
    if (r.quoi === 'bobine')
      expect(
        cible.bobines.some((b) => Math.floor(b.x / largeurColonne) === col),
        `bobine en ${r.vers}`,
      ).toBe(true);
    else
      expect(
        renvois.some((q) => q.de === no && q.quoi === 'bobine' && Math.floor(Number(q.vers)) === r.de),
        `contact en ${r.vers}`,
      ).toBe(true);
  }
  // Chaque renvoi « voir 5.0 » ou « vient de 2.4 » mène à une feuille qui existe.
  for (const f of m.feuilles)
    for (const [, no] of f.textes
      .map((x) => x.t)
      .join(' | ')
      .matchAll(new RegExp(`(?:${[voir, vient, bobine, suiteEn, suiteDe].join('|')}) (\\d+)\\.`, 'g')))
      expect(Number(no)).toBeLessThanOrEqual(m.feuilles.length);
  // « suite à la feuille 3 » : la feuille 3 existe et dit elle-même « suite de la feuille 2 », et le clic y mène.
  const [versLa, dela, deRepere] = [
    debut('suite à la feuille {n}', 'n'),
    debut('suite de la feuille {n}', 'n'),
    debut('suite de {repere}, feuille {n}', 'repere'),
  ];
  m.feuilles.forEach((f, i) => {
    for (const x of f.textes) {
      const no = Number(new RegExp(`^${versLa} (\\d+)$`).exec(x.t)?.[1] ?? 0);
      if (!no) continue;
      const la = m.feuilles[no - 1]?.textes.map((y) => y.t) ?? [];
      expect(
        la.some(
          (y) => y === `${t('suite de la feuille {n}', { n: i + 1 })}` || (new RegExp(`^${deRepere} `).test(y) && y.endsWith(` ${i + 1}`)),
        ),
        `${f.titre} : ${x.t}`,
      ).toBe(true);
      expect(f.svg).toContain(`data-vers="${no}"`);
    }
    for (const x of f.textes) if (new RegExp(`^${dela} `).test(x.t)) expect(f.svg).toMatch(/data-vers="\d+"/);
    for (const [, no] of f.svg.matchAll(/data-vers="(\d+)"/g)) expect(m.feuilles[Number(no) - 1]).toBeDefined();
  });
  // Aucun fil de terre qui descend ne passe sur un texte (la terre à côté du disjoncteur, les inscriptions du voisin).
  if (!retouche)
    for (const f of m.feuilles) {
      const debout = f.segments.filter((g) => g.x1 === g.x2 && g.c === 'PE');
      const coupes = f.textes.filter((x) =>
        debout.some(
          (g) => g.x1 > x.x + 0.4 && g.x1 < x.x + x.l - 0.4 && Math.max(g.y1, g.y2) > x.y + 0.4 && Math.min(g.y1, g.y2) < x.y + x.h - 0.4,
        ),
      );
      expect(
        coupes.map((x) => x.t),
        `${f.titre} : fil sur un texte`,
      ).toEqual([]);
    }
  // Chaque terre d'une feuille du coffret tient à sa barre de terre, qui commence à gauche (sa demande du 28/12/2026).
  for (const f of m.feuilles.filter((x) => x.limite !== undefined)) {
    const terres = f.segments.filter((x) => x.c === 'PE');
    const sur = (x: number, y: number, b: (typeof terres)[number]) =>
      x >= Math.min(b.x1, b.x2) - 0.01 &&
      x <= Math.max(b.x1, b.x2) + 0.01 &&
      y >= Math.min(b.y1, b.y2) - 0.01 &&
      y <= Math.max(b.y1, b.y2) + 0.01;
    const touche = (a: (typeof terres)[number], b: (typeof terres)[number]) =>
      sur(a.x1, a.y1, b) || sur(a.x2, a.y2, b) || sur(b.x1, b.y1, a) || sur(b.x2, b.y2, a);
    // Un circuit qui continue ici reprend ses fils par leur nom, sous la limite du coffret.
    const reprise = (x: (typeof terres)[number]) => x.x1 === x.x2 && x.y1 > f.limite! && Math.abs(x.y2 - x.y1 - 0.4) < 0.01;
    const vues = new Set(terres.filter((x) => (Math.min(x.x1, x.x2) === 8 && x.y1 === x.y2) || reprise(x)));
    for (let avant = -1; avant !== vues.size;) {
      avant = vues.size;
      for (const a of terres) if (!vues.has(a) && [...vues].some((b) => touche(a, b))) vues.add(a);
    }
    expect(terres.length - vues.size, `${f.titre} : terres reliées à rien`).toBe(0);
  }
  // La suite d'un circuit est bien là où ses premières colonnes l'annoncent, et le dit elle-même.
  for (const f of m.feuilles)
    for (const x of f.textes.filter((y) => y.cle?.startsWith('d:') && new RegExp(`^${suiteEn} `).test(y.t)))
      for (const [, no, col] of x.t.matchAll(/(\d+)\.(\d+)/g)) {
        const cible = m.feuilles[Number(no) - 1]!;
        expect(
          cible.circuits.some((c) => Math.floor(c.x / largeurColonne) === Number(col)),
          x.t,
        ).toBe(true);
        expect(
          cible.textes.some((y) => new RegExp(`^${suiteDe}( |$)`).test(y.t)),
          x.t,
        ).toBe(true);
      }
  return m;
}

export const dossier = (enfants: Noeud[], tension = '3 × 400 V + N ~ 50 Hz'): DocumentUnipos => {
  const d = nouveauDocument();
  return { ...d, infos: { ...d.infos, reseau: { ...d.infos.reseau, tension } }, schema: { ...d.schema, enfants } };
};

/** Avec les appareils au bout des câbles ; d'office, le circuit finit par ses fils et son nom. */
export const avecSymboles = (d: DocumentUnipos): DocumentUnipos => ({ ...d, multifilaire: { ...d.multifilaire, avecSymboles: true } });

/** Le même dossier sans bornier (d'office), puis avec : rend le second. */
export function controlerBornes(doc: DocumentUnipos, format: Format = 'A4', retouche = false) {
  const sans = controler({ ...doc, multifilaire: { ...doc.multifilaire, borniers: undefined } }, format, retouche);
  // L'autre façon : avec les appareils, ou sans.
  const { avecSymboles: avec, ...reste } = doc.multifilaire ?? {};
  controler({ ...doc, multifilaire: avec ? reste : { ...reste, avecSymboles: true } }, format, retouche);
  expect(sans.feuilles.filter((f) => f.titre.startsWith('Plan des bornes'))).toEqual([]);
  expect(sans.feuilles.flatMap((f) => f.bornes)).toEqual([]);
  return controler({ ...doc, multifilaire: { ...doc.multifilaire, borniers: true } }, format, retouche);
}
