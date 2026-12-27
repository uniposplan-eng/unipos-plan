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
import { schemaMultifilaire, type FeuilleMulti } from '../src/multifilaire/feuilles';

/** Les copies de vrais dossiers ne sont que sur ce PC (jamais dans Git) : essayées si elles sont là. */
export const fichiersEssai: string[] = ['src/guides/exemples', '../essais/chemin']
  .filter(existsSync)
  .flatMap((d) => readdirSync(d).map((f) => `${d}/${f}`))
  .filter((f) => f.endsWith('.unipos'));

export const n = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []): Noeud => ({ ...creerNoeud(type, p), enfants });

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
  }
  // Le plan des bornes reprend toutes les bornes dessinées, dans l'ordre, coffret par coffret.
  expect(m.feuilles.flatMap((f) => f.rangsDePlan).sort()).toEqual(m.feuilles.flatMap((f) => f.bornes.map((b) => b.nom)).sort());
  // Renvois entre bobine et contact : à la feuille et à la colonne dites, il y a bien une bobine, ou un
  // contact qui renvoie lui-même vers ici.
  const largeurColonne = z.largeur / 10;
  const renvois = m.feuilles.flatMap((f, i) =>
    f.textes.flatMap((x, k) => {
      let entier = x.t;
      for (let j = k + 1; /^bobine en( .*,)?$/.test(entier); j++) entier += ` ${f.textes[j]!.t}`;
      const r = /^bobine en ([\d., ]+)$/.exec(entier);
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
      .matchAll(/(?:voir|vient de|bobine en|suite en|suite de) (\d+)\./g))
      expect(Number(no)).toBeLessThanOrEqual(m.feuilles.length);
  return m;
}

export const dossier = (enfants: Noeud[], tension = '3 × 400 V + N ~ 50 Hz'): DocumentUnipos => {
  const d = nouveauDocument();
  return { ...d, infos: { ...d.infos, reseau: { ...d.infos.reseau, tension } }, schema: { ...d.schema, enfants } };
};

/** Le même dossier sans bornier (d'office), puis avec : rend le second. */
export function controlerBornes(doc: DocumentUnipos, format: Format = 'A4', retouche = false) {
  const sans = controler({ ...doc, multifilaire: { ...doc.multifilaire, borniers: undefined } }, format, retouche);
  expect(sans.feuilles.filter((f) => f.titre.startsWith('Plan des bornes'))).toEqual([]);
  expect(sans.feuilles.map((f) => f.svg).join('')).not.toMatch(/>X[12]</);
  return controler({ ...doc, multifilaire: { ...doc.multifilaire, borniers: true } }, format, retouche);
}
