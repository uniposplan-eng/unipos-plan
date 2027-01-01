// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : un câble a une seule fiche (type, section, longueur, pose), chez l'appareil d'où il part. Le
// tableau au bout et les fils du câble montrent et changent la même : jamais deux longueurs différentes.

import type { ElementLibre, FeuilleLibre } from '../modele/types';
import { symboleLibre } from './catalogue';
import { LONGUEUR } from './catalogue-base';
import { vaDedans } from './coffrets';
import { bornesDe, cleBorne, reseauDe } from './reseau';

/** L'appareil d'où part le câble qui porte un de ces potentiels ; rien si aucun, ou si plusieurs le pourraient. */
function depart(f: FeuilleLibre, potentiels: ReadonlySet<string>, sauf?: string): ElementLibre | undefined {
  const r = reseauDe([f]);
  const la = f.elements.filter(
    (e) =>
      e.id !== sauf &&
      symboleLibre(e.type)?.champs.includes(LONGUEUR) &&
      bornesDe(e).some(
        (b) => b.cote === 'bas' && b.nom !== 'PE' && b.nom !== 'N' && potentiels.has(r.potentiels.get(cleBorne(e, b.rang))!),
      ),
  );
  return la.length === 1 ? la[0] : undefined;
}

/** D'où vient le câble de ce tableau. */
export function cableDuTableau(f: FeuilleLibre, e: ElementLibre): ElementLibre | undefined {
  if (e.type !== 'tableau') return undefined;
  const r = reseauDe([f]);
  const phases = bornesDe(e).filter((b) => b.cote === 'haut' && b.nom !== 'PE' && b.nom !== 'N');
  return depart(f, new Set(phases.map((b) => r.potentiels.get(cleBorne(e, b.rang))!)), e.id);
}

/** D'où vient le câble dont ce fil fait partie ; rien pour une barre ou un fil dans un coffret. */
export function cableDuFil(f: FeuilleLibre, id: string): ElementLibre | undefined {
  const r = reseauDe([f]);
  const p = r.potentiels.get(id);
  const auBout = f.elements.some(
    (e) => !vaDedans(e) && bornesDe(e).some((b) => b.cote !== 'bas' && r.potentiels.get(cleBorne(e, b.rang)) === p),
  );
  return p && auBout ? depart(f, new Set([p])) : undefined;
}
