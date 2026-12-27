// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Recoller aux murs » (22/12/2026) : les plans dessinés avant le collage exact au mur, ou venus d'un
// autre programme, ont des symboles un peu devant leur mur ou un peu dedans. Rien ne bouge à l'ouverture :
// la fenêtre « Vérifier » du plan le propose, un clic recolle tout, un seul retour en arrière l'annule.

import { afficherMessage, lireEtat, modifierDocument } from '../editeur/etat';
import { ensemblesDuPlan } from '../materiel/ensembles';
import { numeroter } from '../modele/numerotation';
import type { SymbolePlace } from '../modele/plan';
import type { DocumentUnipos } from '../modele/types';
import { recollerAuxMurs } from './coller';
import { facteurSymboles, placables } from './symboles-plan';
import { t, tn } from '../langues';

/** En dessous (0,2 mm sur une feuille au 1:50), l'écart ne se voit pas : on n'en parle pas. */
const ECART_VISIBLE = 10;

/** Symboles recollés de chaque page (vide : rien à changer sur celle-là). */
function recolles(d: DocumentUnipos): SymbolePlace[][] {
  const index = new Map(placables(d.schema, d.plan.libres, numeroter(d.schema)).map((p) => [p.noeud.id, p]));
  const ensembles = ensemblesDuPlan(d);
  return d.plan.pages.map((page, i) =>
    recollerAuxMurs(
      page.symboles,
      (s) => index.get(s.noeudId),
      facteurSymboles(page),
      page.elements.filter((e) => e.type === 'mur'),
      (s) => {
        // Le numéro d'un ensemble commence par celui de sa page.
        const e = ensembles.get(s.noeudId);
        return s.bloc ?? (e?.startsWith(`${i}:`) ? e : undefined);
      },
    ),
  );
}

/** Nombre de symboles qui ne touchent pas bien leur mur, à voir sur le plan (toutes les pages). */
export function nombreARecoller(d: DocumentUnipos): number {
  return recolles(d).reduce((total, liste, i) => {
    const avant = new Map(d.plan.pages[i]!.symboles.map((s) => [s.id, s.position]));
    return (
      total +
      liste.filter((s) => {
        const a = avant.get(s.id)!;
        return Math.hypot(s.position.x - a.x, s.position.y - a.y) >= ECART_VISIBLE;
      }).length
    );
  }, 0);
}

/** Recolle les symboles de tout le plan, d'un seul coup. */
export function recollerPlan(): void {
  modifierDocument((d) => {
    const listes = recolles(d);
    if (!listes.some((l) => l.length)) return d;
    const pages = d.plan.pages.map((page, i) => {
      const nouveaux = new Map(listes[i]!.map((s) => [s.id, s]));
      return nouveaux.size ? { ...page, symboles: page.symboles.map((s) => nouveaux.get(s.id) ?? s) } : page;
    });
    return { ...d, plan: { ...d.plan, pages } };
  });
}

/** Bouton « Recoller » : recolle, puis dit ce qui a changé (rien : il le dit aussi). */
export function recollerEtDire(): void {
  const n = nombreARecoller(lireEtat().document);
  if (n) recollerPlan();
  afficherMessage(
    n
      ? tn(
          n,
          '{n} symbole recollé à son mur. « Annuler » le remet comme avant.',
          '{n} symboles recollés à leur mur. « Annuler » les remet comme avant.',
        )
      : t('Rien à recoller : les symboles posés contre un mur le touchent déjà.'),
  );
}
