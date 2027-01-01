// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire, toute l'installation en un seul dessin : chaque élément de l'unifilaire y est une fois, chaque fil va
// de l'arrivée à son appareil, aucun conducteur n'en couvre un autre.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parcourir } from '../src/modele/arbre';
import { lireTexte } from '../src/modele/fichier';
import type { DocumentUnipos } from '../src/modele/types';
import { schemaEnsemble, type Ensemble } from '../src/multifilaire/ensemble';
import { fautesDesCircuits } from './multifilaire-circuits-controles';
import { dossier, fichiersEssai, n } from './multifilaire-controles';

type Segment = Ensemble['segments'][number];
const PRES = 0.05;
const debout = (a: Segment) => a.x1 === a.x2;
const couche = (a: Segment) => a.y1 === a.y2;
const entre = (v: number, a: number, b: number) => v > Math.min(a, b) - PRES && v < Math.max(a, b) + PRES;
const commun = (a: number, b: number, c: number, d: number) =>
  Math.min(Math.max(a, b), Math.max(c, d)) - Math.max(Math.min(a, b), Math.min(c, d));

/** Conducteurs l'un sur l'autre, points dans le vide, textes qui se couvrent. */
function defauts(s: { segments: Ensemble['segments']; points: Ensemble['points']; textes: Ensemble['textes'] }): string[] {
  const r: string[] = [];
  for (const p of s.points) {
    const la = s.segments.filter((a) => a.c === p.c && entre(p.x, a.x1, a.x2) && entre(p.y, a.y1, a.y2));
    if (!la.some(couche) || !la.some(debout)) r.push(`point ${p.c} dans le vide en ${p.x}, ${p.y}`);
  }
  s.segments.forEach((a, i) => {
    for (const b of s.segments.slice(i + 1)) {
      if (a.c === b.c) continue;
      const v = debout(a) && debout(b) && Math.abs(a.x1 - b.x1) < 0.4 && commun(a.y1, a.y2, b.y1, b.y2) > 0.3;
      const h = couche(a) && couche(b) && Math.abs(a.y1 - b.y1) < 0.4 && commun(a.x1, a.x2, b.x1, b.x2) > 0.3;
      if (v || h) r.push(`${a.c} sur ${b.c} en ${a.x1}, ${a.y1}`);
    }
  });
  s.textes.forEach((a, i) => {
    for (const b of s.textes.slice(i + 1))
      if (commun(a.x, a.x + a.l, b.x, b.x + b.l) > 0.5 && commun(a.y, a.y + a.h, b.y, b.y + b.h) > 0.35)
        r.push(`« ${a.t} » sur « ${b.t} »`);
  });
  return r;
}

/** Chaque fil dessiné touche, de proche en proche, l'arrivée du réseau (la prise de terre pour le vert-jaune). */
function coupes(e: Ensemble): string[] {
  const r: string[] = [];
  for (const c of new Set(e.segments.map((s) => s.c))) {
    if (c === 'PE') continue;
    const siens = e.segments.filter((s) => s.c === c);
    // Un appareil interrompt son fil de quelques millimètres : son contact fait la suite.
    const touche = (a: Segment, b: Segment) =>
      debout(a) && debout(b)
        ? Math.abs(a.x1 - b.x1) < PRES && commun(a.y1, a.y2, b.y1, b.y2) > -17
        : commun(a.x1, a.x2, b.x1, b.x2) > -PRES && commun(a.y1, a.y2, b.y1, b.y2) > -PRES;
    const vus = new Set([siens.reduce((a, b) => (Math.min(b.y1, b.y2) < Math.min(a.y1, a.y2) ? b : a))]);
    for (const a of vus) for (const b of siens) if (!vus.has(b) && touche(a, b)) vus.add(b);
    if (vus.size < siens.length) r.push(`${c} : ${siens.length - vus.size} traits reliés à rien`);
  }
  return r;
}

function controler(doc: DocumentUnipos, symboles: boolean): Ensemble {
  const e = schemaEnsemble(doc, symboles)!;
  expect(e.svg).not.toMatch(/NaN|undefined|Infinity/);
  const attendus: string[] = [];
  parcourir(doc.schema, (x) => void (x !== doc.schema && attendus.push(x.id)));
  expect([...e.couverts].sort()).toEqual(attendus.sort());
  expect(defauts(e)).toEqual([]);
  if (doc.schema.enfants.length === 1) expect(coupes(e)).toEqual([]);
  // La phase et le neutre d'une bobine ne se touchent pas non plus.
  for (const k of e.commandes) expect(defauts(k)).toEqual([]);
  const circuits = { feuilles: e.circuits.map((c) => c.circuit.feuille), dessines: e.dessines, blocs: e.blocs };
  expect(fautesDesCircuits(circuits, doc.schema)).toEqual([]);
  // Sous le câble, chaque conducteur continue exactement là où il arrive.
  for (const c of e.circuits)
    for (const x of c.circuit.feuille.feuille.elements) {
      if (x.type !== 'potentiel') continue;
      const nom = String(x.p!.nom);
      const xk = c.x + [...c.rangs, 'PE'].indexOf(nom) * 4.5;
      expect(
        e.segments.some((s) => s.c === nom && debout(s) && Math.abs(s.x1 - xk) < PRES && Math.abs(Math.max(s.y1, s.y2) - c.y) < PRES),
        `${c.cle} : ${nom}`,
      ).toBe(true);
    }
  return e;
}

describe('toute l’installation en un seul dessin', () => {
  it.each(fichiersEssai)('%s', { timeout: 30000 }, (f) => {
    const doc = lireTexte(readFileSync(f, 'utf8')).document;
    const avec = controler(doc, true);
    const sans = controler(doc, false);
    expect(sans.circuits).toEqual([]);
    expect(sans.largeur).toBeLessThanOrEqual(avec.largeur);
  });

  const cable = (...lignes: ReturnType<typeof n>[]) => n('cable', { nbConducteurs: 3, terre: true }, lignes);
  const reseau = (...departs: ReturnType<typeof n>[]) =>
    dossier([n('cable', { nbConducteurs: 4 }, [n('compteur', {}, [n('tableau', {}, departs)])])], '230 V + N ~ 50 Hz');

  it('du compteur à la prise, sans renvoi vers une autre feuille', () => {
    const e = controler(
      reseau(
        n('differentiel', { poles: 2 }, [
          n('disjoncteur', { poles: 2 }, [cable(n('prise'))]),
          n('disjoncteur', { poles: 2 }, [cable(n('point-lumineux'))]),
        ]),
      ),
      true,
    );
    const textes = e.textes.map((x) => x.t).join(' | ');
    expect(textes).toContain('kWh');
    expect(textes).not.toMatch(/voir \d|suite en|vient de \d/);
    expect(e.circuits.length).toBe(2);
  });

  it('borniers cochés : ses bornes sont sur les feuilles, jamais à moitié dans ce dessin', () => {
    const doc = lireTexte(readFileSync('src/guides/exemples/immeuble-lambert.unipos', 'utf8')).document;
    const e = controler({ ...doc, multifilaire: { borniers: true } }, true);
    expect(e.commandes.flatMap((k) => k.bornes)).toEqual([]);
    expect(e.svg).not.toMatch(/>X[12]</);
    // Un nom écrit dans la boîte d'un symbole passe en entier à côté.
    expect(e.svg).toContain('>Détecteur de mouvement<');
  });

  it('décochés : le nom des appareils au bout du circuit, aucun symbole', () => {
    const e = controler(reseau(n('disjoncteur', { poles: 2 }, [cable(n('prise'), n('prise'))])), false);
    expect(e.textes.some((x) => /^2 × /.test(x.t))).toBe(true);
    expect(e.dessines).toEqual([]);
  });

  it('tension inconnue : pas de dessin inventé', () => {
    expect(schemaEnsemble(dossier([n('compteur')], 'autre'))).toBeNull();
  });
});
