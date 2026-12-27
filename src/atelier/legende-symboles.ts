// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Symboles de la légende (onglet Extra) : seulement ceux qu'on peut poser, c'est-à-dire ceux de
// la bibliothèque du schéma unifilaire et les symboles libres du plan, une fois chacun (demande de
// l'utilisateur du 30/10/2026 : le catalogue montrait aussi des dessins introuvables dans la
// bibliothèque, comme le différentiel en forme détaillée). Les circuits tout faits (prise + four,
// 2D + lampe…) ne sont pas repris : leurs symboles y sont déjà un par un.

import { optionsCompletes, trouverSymbole } from '../symboles/catalogue';
import { dessinVersSvg } from '../symboles/rendu-svg';
import { CONSOMMATEURS, proprietesCompletes, typeElement } from '../modele/elements';
import { CATEGORIES, nomEntree, poseDite, traduireProprietes, type ElementPalette } from '../editeur/bibliotheque';
import { LIBRES, LIBRES_TERRE } from '../plan/PalettePlan';
import { sansMajuscule, t } from '../langues';

export interface SymboleLegende {
  /** Nom dans la langue choisie (affiché et cherché tel quel). */
  nom: string;
  svg: string;
}

export interface GroupeLegende {
  nom: string;
  symboles: SymboleLegende[];
}

/**
 * Lampes et appareils au bout d'une ligne : sans le petit trait du fil d'arrivée, comme sur le plan
 * et la légende imprimée (demandes de l'utilisateur du 30/10/2026). Les prises le gardent : il fait
 * partie de leur dessin.
 */
const SANS_TRAIT = new Set([
  ...[...CONSOMMATEURS].filter((t) => t !== 'prise'),
  'source-sonore',
  'parlophone',
  'haut-parleur',
  'microphone',
  'gache',
  'camera',
  'vanne',
  'ecran-tactile',
]);

function dessin(type: string, proprietes: Record<string, unknown>): string {
  const t = typeElement(type);
  const symbole = t && trouverSymbole(t.symbole);
  if (!t || !symbole) return '';
  const options = optionsCompletes(symbole, t.optionsSymbole(traduireProprietes(proprietesCompletes(t, proprietes))));
  const brut = symbole.dessiner(options);
  const d = SANS_TRAIT.has(type)
    ? {
        ...brut,
        primitives: brut.primitives.filter((p) => !(p.type === 'ligne' && p.x1 === 0 && p.y1 === 0 && p.y2 === 0 && p.x2 > 0 && p.x2 <= 3)),
      }
    : brut;
  return dessinVersSvg(d, { pixelsParMm: 11, marge: 0.8 });
}

/** Le dessin seul, sans ses textes (calibre, section…) : deux entrées qui ne
 * diffèrent que par leurs valeurs ont le même symbole. */
const forme = (svg: string) => svg.replace(/<text[\s\S]*?<\/text>/g, '');

/** Nom dans la légende : sans la section ni le type du câble (« Câble encastré »). */
const nomCourt = (e: ElementPalette) => {
  const pose = /^Câble E?XVB [\d,]+ mm² (.+)$/.exec(e.nom)?.[1];
  return pose ? `${t('Câble')} ${poseDite(pose)}` : nomEntree(e);
};
const nomsEnsemble = (noms: string[]) => noms.map((n, i) => (i ? sansMajuscule(n) : n)).join(', ');

export function groupesLegende(): GroupeLegende[] {
  // Un même dessin pour plusieurs sortes d'éléments (disjoncteur et différentiel : même symbole du
  // RGIE) : une seule case, aux noms des deux.
  const vus = new Map<string, { symbole: SymboleLegende; types: string[] }>();
  const garder = (nom: string, svg: string, type: string): SymboleLegende[] => {
    if (!svg) return [];
    const cle = forme(svg);
    const deja = vus.get(cle);
    if (deja) {
      if (!deja.types.includes(type)) deja.types.push(type);
      return [];
    }
    const symbole = { nom, svg };
    vus.set(cle, { symbole, types: [type] });
    return [symbole];
  };
  const groupes: GroupeLegende[] = CATEGORIES.map((c) => ({
    nom: c.nom,
    symboles: c.groupes.flatMap((g) =>
      g.elements.flatMap((e) =>
        e.modele.enfants?.length || e.freres?.length
          ? []
          : garder(nomCourt(e), dessin(e.modele.type, e.modele.proprietes ?? {}), e.modele.type),
      ),
    ),
  }));
  groupes.push({
    nom: 'Symboles libres du plan',
    symboles: [...LIBRES, ...LIBRES_TERRE].flatMap((l) => garder(t(l.nom), dessin(l.type, l.proprietes ?? {}), l.type)),
  });
  for (const { symbole, types } of vus.values()) if (types.length > 1) symbole.nom = nomsEnsemble(types.map((x) => t(typeElement(x)!.nom)));
  return groupes.filter((g) => g.symboles.length > 0);
}
