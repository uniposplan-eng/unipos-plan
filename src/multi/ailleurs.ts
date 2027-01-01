// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : continuer un départ sur une autre feuille (demande du 28/12/2026). Sous la protection choisie,
// une flèche par fil ; sur une feuille neuve, les mêmes fils en barres d'un bord à l'autre. Rien que des lignes et des
// noms : aucun appareil ajouté.

import { t } from '../langues';
import { nouvelId } from '../modele/document';
import type { ConducteurLibre, ElementLibre, FeuilleLibre, MultiLibre, PointLibre } from '../modele/types';
import { enBas } from './accroche';
import { attendu } from './actions';
import { boiteDe, symboleLibre } from './catalogue';
import { assezGrande } from './format';
import { memes, PAS, segments, simplifier, surFil } from './grille';
import { Dessin, Y_PE } from './montage-dessin';
import { repereDe } from './reperes';
import { bornesDe, cleBorne } from './reseau';
import { familleDuNom, nomDuFil, reseauDuDossier, suitesDe } from './suites';

const SOURCES = new Set(['compteur-energie', 'cabine-ht', 'transformateur-tri', 'generateur']);
/** Peut envoyer ses fils sur une autre feuille. */
export const peutContinuer = (e: ElementLibre): boolean =>
  !e.rot &&
  !e.maitre &&
  enBas(e).length > 0 &&
  (SOURCES.has(e.type) ||
    (symboleLibre(e.type)?.groupe === 'Protection et coupure' && e.type !== 'parafoudre' && e.type !== 'relais-thermique'));

/** Place des textes d'une flèche : « 1L1 vers 12.0 ». */
const LARGE = 12;

export type Continue = { m: MultiLibre; feuille: string } | { refus: 'relie' | 'place' | 'inconnu' };

export function continuerAilleurs(m: MultiLibre, f: FeuilleLibre, e: ElementLibre): Continue {
  const r = reseauDuDossier(m);
  const bornes = [...enBas(e)].sort((a, b) => a.point[0] - b.point[0]);
  const c = bornes.map((b): ConducteurLibre | undefined => {
    const p = r.potentiels.get(cleBorne(e, b.rang));
    return r.conducteurs.get(p ?? '') ?? attendu(b, bornes);
  });
  if (!c.length || c.some((x) => !x) || new Set(c).size < c.length) return { refus: 'inconnu' };

  // Bout libre, à droite, des barres qui pendent déjà dessous.
  const boutLibre = (rang: number): PointLibre | 'rien' | 'pris' => {
    const p = r.potentiels.get(cleBorne(e, rang));
    const siens = f.fils.filter((w) => r.potentiels.get(w.id) === p);
    if (!siens.length) {
      const seul = !f.elements.some((x) => x.id !== e.id && bornesDe(x).some((b) => r.potentiels.get(cleBorne(x, b.rang)) === p));
      return seul ? 'rien' : 'pris';
    }
    const bouts = siens
      .flatMap((w) => segments(w.points))
      .filter(([a, b]) => a[1] === b[1])
      .map(([a, b]) => (a[0] > b[0] ? a : b))
      .filter(
        (q) =>
          f.fils.filter((w) => surFil(q, w.points)).length === 1 &&
          siens.some((w) => memes(w.points[0]!, q) || memes(w.points.at(-1)!, q)) &&
          !f.elements.some((x) => bornesDe(x).some((b) => memes(b.point, q))),
      );
    return bouts.sort((a, b) => b[0] - a[0])[0] ?? 'pris';
  };
  const bouts = bornes.map((b) => boutLibre(b.rang));
  if (bouts.includes('pris') || new Set(bouts.map((b) => (b === 'rien' ? b : 'barre'))).size > 1) return { refus: 'relie' };

  // L1 L2 L3 N s'ils ne servent pas encore ; sinon 1L1 1L2…, puis 2L1.
  const pris = new Set([...suitesDe(m).values()].flatMap((s) => familleDuNom(s.nom)?.prefixe ?? []));
  let prefixe = '';
  for (let i = 1; pris.has(prefixe); i++) prefixe = String(i);
  const noms = c.map((x) => (x === 'PE' || x === '+' || x === '-' ? x : prefixe + x));

  const droite = Math.max(...bornes.map((b) => b.point[0])) + 4;
  const fleches: PointLibre[] = bouts.map((b, i) => (b === 'rien' || b === 'pris' ? [droite, bornes[i]!.point[1] + 2 + 2 * i] : b));
  if (bouts[0] === 'rien') {
    const [x1, x2] = [bornes[0]!.point[0], droite + LARGE];
    const [y1, y2] = [bornes[0]!.point[1] + 1, fleches.at(-1)![1] + 1];
    const dedans = (x: number, y: number) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
    const genent =
      f.elements.some((x) => {
        const b = boiteDe(x);
        return x.id !== e.id && b.x < x2 * PAS && b.x + b.l > x1 * PAS && b.y < y2 * PAS && b.y + b.h > y1 * PAS;
      }) ||
      f.fils.some((w) =>
        segments(w.points).some(
          ([a, b]) =>
            dedans(...a) ||
            (Math.min(a[0], b[0]) <= x2 && Math.max(a[0], b[0]) >= x1 && Math.min(a[1], b[1]) <= y2 && Math.max(a[1], b[1]) >= y1),
        ),
      );
    if (genent) return { refus: 'place' };
  }
  const grande = assezGrande(f, Math.max(...fleches.map((p) => p[0])) + LARGE, Math.max(...fleches.map((p) => p[1])) + 1);
  if (!grande) return { refus: 'place' };
  const ici: FeuilleLibre = {
    ...grande,
    elements: [
      ...f.elements,
      ...fleches.map(([x, y], i): ElementLibre => ({ id: nouvelId(), type: 'renvoi', x, y, p: { nom: noms[i]! } })),
    ],
    fils:
      bouts[0] === 'rien'
        ? [
            ...f.fils,
            ...fleches.map((p, i) => {
              const b = bornes[i]!.point;
              return { id: nouvelId(), points: simplifier([b, [b[0], p[1]], p]) };
            }),
          ]
        : f.fils,
  };

  const d = new Dessin();
  noms.forEach((nom, i) => d.barre(nom, 4, 6 + 2 * i));
  // La terre ne passe pas par la protection : elle suit si le dossier en a une.
  const terre = m.feuilles.some((x) => x.elements.some((k) => k.type === 'terre' || nomDuFil(k) === 'PE'));
  if (terre && !noms.includes('PE')) d.barre('PE', 4, Math.min(Y_PE, 6 + 2 * noms.length));
  const neuve: FeuilleLibre = {
    id: nouvelId(),
    titre: t('Départs de {repere}', { repere: repereDe(m, e) || t(symboleLibre(e.type)!.nom) }),
    ...d.contenu(),
  };
  return { m: { ...m, feuilles: [...m.feuilles.map((x) => (x === f ? ici : x)), neuve] }, feuille: neuve.id };
}
