// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dossier d'essai fait d'un lot de 40 éléments de la bibliothèque (lot k : éléments 40 k à 40 k + 39),
// pour les essais qui tournent dans la page (essai-menus, essai-saisies). Le dossier part de deux
// différentiels 30 mA avec chacun un circuit de prises (disjoncteur et câble), pour que prises,
// lampes et appareils trouvent leur place ; chaque élément est posé au dernier point orange qui
// l'accepte (toujours le même : l'essai peut rouvrir le même dossier).
//
// Chargé par Vite dans la page : import('/outils/lot-bibliotheque.mjs').

import { nouveauDocument } from '/src/modele/document.ts';
import { ENTREES, instancier, placesDe } from '/src/editeur/bibliotheque.ts';
import { disposer, emplacementAccepte } from '/src/schema/disposition.ts';
import { insererEnfant, insererEntre, reprendre, rangerCoffret } from '/src/modele/arbre.ts';

export const TAILLE_LOT = 40;
export const NOMBRE_LOTS = Math.ceil(ENTREES.filter((e) => !e.deplace).length / TAILLE_LOT);

function poser(doc, entree) {
  const compose = (entree.modele.enfants?.length ?? 0) > 0 || (entree.freres?.length ?? 0) > 0;
  const points = disposer(doc.schema).emplacements;
  const ok = points.filter((x) => emplacementAccepte(x, placesDe(entree), compose, false));
  const e = (ok.length ? ok : points.filter((x) => emplacementAccepte(x, placesDe(entree), compose, true))).at(-1);
  if (!e) return false;
  const n = instancier(entree.modele);
  const a = e.action;
  doc.schema = rangerCoffret(
    a.type === 'enfant'
      ? insererEnfant(doc.schema, a.parent, n, a.index)
      : a.type === 'entre'
        ? insererEntre(doc.schema, a.parent, a.enfant, n)
        : reprendre(doc.schema, a.parent, n),
  );
  return true;
}

export function dossierBibliotheque(k) {
  const doc = nouveauDocument({ differentiels30: 2 });
  const circuit = ENTREES.find((e) => e.id === 'circuit-prises');
  poser(doc, circuit);
  poser(doc, circuit);
  let poses = 0;
  for (const entree of ENTREES.filter((e) => !e.deplace).slice(k * TAILLE_LOT, (k + 1) * TAILLE_LOT)) if (poser(doc, entree)) poses++;
  return { doc, poses };
}
