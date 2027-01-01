// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Places des symboles du plan, par nœud du schéma, pour le métré (longueurs.ts et metre.ts).

import type { Point } from '../modele/plan';
import type { DocumentUnipos, Noeud } from '../modele/types';

export interface Pose {
  page: number;
  position: Point;
}

/**
 * Places des symboles du plan, par nœud. Coffret du schéma pas posé, mais un coffret « libre » (pris
 * dans la bibliothèque du plan, pas relié au schéma) posé : celui-là sert de départ des câbles, seulement
 * s'il n'y a aucun doute (11/12/2026 : plan d’un client). Un seul coffret libre posé et plusieurs coffrets
 * du schéma pas posés (plan converti de Trikker, 17/12/2026) : il est le coffret principal (TGBT), le
 * seul qui n'est derrière aucun autre ; les tableaux divisionnaires restent à poser.
 */
export function posesDuPlan(doc: DocumentUnipos): { poses: Map<string, Pose[]>; nonPoses: number; libreUtilise: boolean } {
  const poses = new Map<string, Pose[]>();
  doc.plan.pages.forEach((page, i) =>
    page.symboles.forEach((s) => poses.set(s.noeudId, [...(poses.get(s.noeudId) ?? []), { page: i, position: s.position }])),
  );
  const pointPose = (n: Noeud): boolean => n.enfants.some((e) => e.type !== 'tableau' && (poses.has(e.id) || pointPose(e)));
  const manquants: { n: Noeud; principal: boolean }[] = [];
  const visiter = (n: Noeud, sousTableau: boolean) => {
    if (n.type === 'tableau' && !poses.has(n.id) && pointPose(n)) manquants.push({ n, principal: !sousTableau });
    n.enfants.forEach((e) => visiter(e, sousTableau || n.type === 'tableau'));
  };
  visiter(doc.schema, false);
  const libres = doc.plan.libres.filter((n) => n.type === 'tableau' && poses.has(n.id));
  const principaux = manquants.filter((m) => m.principal);
  if (libres.length === 1 && (manquants.length === 1 || principaux.length === 1)) {
    poses.set((manquants.length === 1 ? manquants[0]! : principaux[0]!).n.id, poses.get(libres[0]!.id)!);
    return { poses, nonPoses: manquants.length - 1, libreUtilise: true };
  }
  return { poses, nonPoses: manquants.length, libreUtilise: false };
}
