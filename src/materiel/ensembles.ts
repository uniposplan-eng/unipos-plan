// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Points « ensemble » pour le métré : prises, interrupteurs et boutons qui se touchent sur le même mur
// du plan (côte à côte, ou l'un devant l'autre) sont sous une même plaque ou dans un même boîtier. Avant
// le 22/12/2026, on lisait l'ancien champ `bloc` des symboles, abandonné le 28/10/2026 : les plaques
// doubles n'étaient jamais comptées dans un vrai dossier.

import { parcourir } from '../modele/arbre';
import { proprietesCompletes, typeElement } from '../modele/elements';
import type { DocumentUnipos, Noeud } from '../modele/types';
import type { Point } from '../modele/plan';
import { dessinerPose, estMural, facteurSymboles, memeSens } from '../plan/symboles-plan';

const TYPES = new Set(['prise', 'prise-data', 'interrupteur', 'bouton-poussoir']);

/**
 * Commande domotique (symbole « Unité de commande ») dans un boîtier au mur, comme un interrupteur ou une prise
 * (sa réponse du 27/12/2026). Commande sans fil (collée ou tenue en main), détection, horaire, point lumineux ou
 * moteur commandé : rien.
 */
export function commandeDomotiqueMurale(n: Noeud): 'commande' | 'prise' | null {
  if (n.type !== 'unite-commande') return null;
  const genre = typeElement(n.type);
  const q = genre ? proprietesCompletes(genre, n.proprietes) : n.proprietes;
  const commandes = Array.isArray(q.commandes) ? q.commandes.map(String) : [];
  switch (q.base) {
    case 'prise':
      return 'prise';
    case 'interrupteur':
    case 'gradateur':
    case 'volets':
    case 'bouton-poussoir':
      return commandes.length && commandes.every((x) => x === 'sans-fil') ? null : 'commande';
    case 'aucune':
      return commandes.includes('bouton') ? 'commande' : null;
    default:
      return null;
  }
}
/** Écart, en unités de symbole, en deçà duquel deux dessins se touchent (5 cm à 1:50) : le rangement en laisse jusqu'à 3. */
const JEU = 1;

const calcules = new WeakMap<DocumentUnipos, ReadonlyMap<string, string>>();

/** Pour chaque point qui en touche un autre : le numéro de son ensemble. Un point seul n'y est pas. */
export function ensemblesDuPlan(doc: DocumentUnipos): ReadonlyMap<string, string> {
  const deja = calcules.get(doc);
  if (deja) return deja;
  const noeuds = new Map<string, Noeud>();
  const garder = (n: Noeud) => {
    // « À part » au clic droit : jamais sous la plaque d'un voisin.
    if ((TYPES.has(n.type) || commandeDomotiqueMurale(n)) && n.proprietes.plaque !== 'a-part') noeuds.set(n.id, n);
  };
  parcourir(doc.schema, garder);
  doc.plan.libres.forEach(garder);
  const res = new Map<string, string>();
  const vus = new Set<string>();
  doc.plan.pages.forEach((page, i) => {
    const f = facteurSymboles(page);
    const l = page.symboles.flatMap((place) => {
      const noeud = noeuds.get(place.noeudId);
      if (!noeud || vus.has(noeud.id)) return [];
      vus.add(noeud.id);
      const d = dessinerPose(place, { noeud, circuit: '', nombre: 1, mural: estMural(noeud), libre: true }, f, '');
      if (!d) return [];
      const a = (place.rotation * Math.PI) / 180;
      const etendue = (u: Point) => {
        const v = d.coins.map((q) => q.x * u.x + q.y * u.y);
        return [Math.min(...v), Math.max(...v)] as const;
      };
      const [long, travers] = [etendue({ x: -Math.sin(a), y: Math.cos(a) }), etendue({ x: Math.cos(a), y: Math.sin(a) })];
      return [{ id: noeud.id, rotation: place.rotation, long, travers }];
    });
    const ecart = (a: readonly [number, number], b: readonly [number, number]) => Math.max(a[0], b[0]) - Math.min(a[1], b[1]);
    // De proche en proche : trois points alignés qui se touchent font un seul ensemble.
    const pris = new Set<string>();
    l.forEach((depart, k) => {
      if (pris.has(depart.id)) return;
      const groupe = [depart];
      for (const a of groupe)
        for (const b of l) {
          if (b === a || pris.has(b.id) || groupe.includes(b) || !memeSens(a.rotation, b.rotation)) continue;
          if (ecart(a.long, b.long) <= JEU * f && ecart(a.travers, b.travers) <= JEU * f) groupe.push(b);
        }
      if (groupe.length < 2) return;
      for (const x of groupe) {
        pris.add(x.id);
        res.set(x.id, `${i}:${k}`);
      }
    });
  });
  calcules.set(doc, res);
  return res;
}
