// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : où va ce qu'on lâche, avec toutes ses lignes (demandes du 23/12/2026). Un disjoncteur sur un
// différentiel : à la suite des autres, sur ses barres. Une prise, une lampe, un moteur sur un disjoncteur : dessous,
// chaque conducteur à sa borne et la terre à la ligne de terre. Jamais un autre appareil ajouté.

import type { ElementLibre, FeuilleLibre, MultiLibre } from '../modele/types';
import { branchee, ecarterEntre, enBas, enHaut, libre, sousLaSouris, tableauSous, type Pose } from './accroche';
import { attendu, bornesSeparees, dansUnFil, DEUX_CONTACTS, incertaine, poser } from './actions';
import { placerEtAlimenter } from './alimentation';
import { boiteDe, symboleLibre } from './catalogue';
import { assezGrande, etendue } from './format';
import { memes, PAS, segments } from './grille';
import { butSur, pointsDuFil, tirer, versAppareil, type Trajet } from './raccord';
import { estDepart, sousTete, teteVisee } from './repartition';
import { bornesDe, cleBorne, conducteurDuFil, enFace, reseauDe, type BornePosee } from './reseau';

/** Les groupes de la bibliothèque où sont les récepteurs, d'après un symbole de chacun. */
const GROUPES = new Set(['prise', 'appareil', 'variateur'].map((type) => symboleLibre(type)?.groupe));
/** Jusqu'où, sous un disjoncteur (mm), ce qu'on lâche est pour lui. */
const PRES = 12 * PAS;

/** S'alimente et ne laisse rien passer : prise, lampe, moteur, appareil, tableau. */
export const estRecepteur = (e: ElementLibre): boolean => {
  const s = symboleLibre(e.type);
  return !!s && !s.role && !e.rot && !e.miroir && (GROUPES.has(s.groupe) || e.type === 'tableau') && enHaut(e).length > 0;
};
/** Ce qui peut alimenter un récepteur : une protection, un contacteur, un thermique ; jamais deux contacts séparés. */
const alimente = (h: ElementLibre): boolean => {
  const n = enBas(h).length;
  return (
    !bornesSeparees(h) &&
    !h.rot &&
    !h.miroir &&
    n > 0 &&
    enHaut(h).length === n &&
    (estDepart(h) || (n > 1 && !!symboleLibre(h.type) && !estRecepteur(h)))
  );
};

/** Ses bornes d'alimentation : en haut ; une lampe a la seconde en bas. */
const entrees = (e: ElementLibre): BornePosee[] => {
  const [haut, bas] = [enHaut(e), enBas(e)];
  return haut.length === 1 && bas.length === 1 ? [...haut, ...bas] : haut;
};

/** On sait où va chacune de ses bornes : par leur nom, ou parce qu'il n'en a que deux (résistance, sonnerie). */
export const sait = (e: ElementLibre): boolean => {
  const mes = entrees(e);
  const sans = mes.filter((b) => !attendu(b, mes)).length;
  return !sans || (sans === 2 && mes.length === 2 && e.type !== 'bloc' && !bornesSeparees(e));
};

/**
 * Chaque borne du récepteur, et celle de la protection qui l'alimente ; la terre à part. Entre deux phases, sans
 * neutre, la seconde phase tient lieu de neutre (réseau 3 x 230 V). Rien si la protection n'a pas ce qu'il faut.
 */
function paires(f: FeuilleLibre, h: ElementLibre, e: ElementLibre): { paires: [BornePosee, BornePosee][]; terre?: BornePosee } | null {
  const bas = enBas(h);
  const [mes, roles] = [entrees(e), entrees(e).map((b, _i, t) => attendu(b, t))];
  const sources = bas.filter((b) => attendu(b, bas) !== 'N');
  const neutre = bas.find((b) => attendu(b, bas) === 'N');
  const terre = mes.find((_b, i) => roles[i] === 'PE');
  const nu = mes.find((_b, i) => roles[i] === 'N');
  const ph = mes.filter((b) => b !== terre && b !== nu);
  if (roles.some((c) => c === '+' || c === '-') || !sait(e)) return null;
  const r: [BornePosee, BornePosee][] = [];
  // Un récepteur mono sous trois phases : la première encore libre.
  const libres =
    ph.length === 1 && sources.length > 1 ? [...sources].sort((a, b) => Number(branchee(f, a)) - Number(branchee(f, b))) : sources;
  const restes = [...libres];
  // Deux bornes sans nom (résistance, sonnerie) : une phase et le neutre, sinon deux phases.
  const deux = ph.length === 2 && !nu && !!neutre && mes.every((_b, i) => !roles[i]);
  if (deux) restes.splice(1);
  for (const b of ph) {
    const s = restes.shift() ?? (ph.length === 2 && !nu ? neutre : undefined);
    if (!s) return null;
    r.push([b, s]);
  }
  if (nu) {
    const s = neutre ?? (ph.length === 1 ? restes.shift() : undefined);
    if (!s) return null;
    r.push([nu, s]);
  }
  return r.length ? { paires: r, ...(terre ? { terre } : {}) } : null;
}

export const peutRecevoir = (f: FeuilleLibre, h: ElementLibre, e: ElementLibre): boolean => alimente(h) && !!paires(f, h, e);

/** Il se pose dessous, mais ses lignes restent à faire : montée et descente d'un volet, bornes sans nom. */
export const poseSansLignes = (h: ElementLibre, e: ElementLibre): boolean => {
  const mes = entrees(e);
  const sans = mes.filter((b) => !attendu(b, mes)).length;
  return alimente(h) && !sait(e) && enBas(h).length > 1 && mes.length <= enBas(h).length && sans <= 3;
};

/** Longueur de tous les fils (en pas) : la feuille où l'on vient d'ajouter le plus court en a le moins. */
const longueur = (f: FeuilleLibre): number =>
  f.fils.reduce(
    (s, w) =>
      s + w.points.reduce((d, p, i) => (i ? d + Math.abs(p[0] - w.points[i - 1]![0]) + Math.abs(p[1] - w.points[i - 1]![1]) : 0), 0),
    0,
  );

/** Ses lignes depuis cette protection, là où il est ; `terre` faux : aucune ligne de terre ne passe jusqu'à lui. */
export function brancher(f: FeuilleLibre, h: ElementLibre, id: string): { feuille: FeuilleLibre; terre: boolean } | null {
  const e = f.elements.find((x) => x.id === id);
  const p = e && paires(f, h, e);
  if (!e || !p || entrees(e).some((b) => branchee(f, b))) return null;
  const trajets = p.paires.flatMap(([borne, s]): Trajet[] => {
    const but = butSur(f, s);
    return but ? [{ borne, but, avec: cleBorne(h, s.rang) }] : [];
  });
  if (trajets.length < p.paires.length) return null;
  const phases = tirer(f, id, trajets);
  if (!phases) return null;
  if (!p.terre) return { feuille: phases, terre: true };
  const r = reseauDe([phases]);
  const vertes = phases.fils.filter((w) => conducteurDuFil(r, w) === 'PE' || r.conducteurs.get(r.potentiels.get(w.id)!) === 'PE');
  // Plusieurs lignes de terre pas reliées ensemble (de la cabine au tableau, puis les barres du tableau) : la plus courte.
  const lignes = [...new Set(vertes.map((w) => r.potentiels.get(w.id)!))].flatMap((n) => {
    const siennes = vertes.filter((w) => r.potentiels.get(w.id) === n);
    const points = new Set(siennes.flatMap((w) => pointsDuFil(phases, w)));
    const g = tirer(phases, id, [{ borne: p.terre!, but: { points }, avec: siennes[0]!.id }], true);
    return g ? [{ g, long: longueur(g) }] : [];
  });
  const avecTerre = lignes.sort((a, b) => a.long - b.long)[0]?.g;
  return { feuille: avecTerre ?? phases, terre: !!avecTerre };
}

/** Le récepteur juste sous sa protection, avec ses lignes ; ce qui est à droite se pousse s'il le faut. */
export function poserSous(f: FeuilleLibre, h: ElementLibre, neuf: ElementLibre): Pose | null {
  const p = alimente(h) && paires(f, h, neuf);
  if (!p) return null;
  const [sien, source] = p.paires[0]!;
  // Entre deux tableaux, la place d’écrire le câble : section, longueur, pose.
  const y = neuf.y + source.point[1] + (neuf.type === 'tableau' ? 7 : 4) - sien.point[1];
  const x = neuf.x + source.point[0] - sien.point[0];
  let sansTerre: Pose | null = null;
  const essayer = (g: FeuilleLibre, dx: number): Pose | null => {
    const la = { ...neuf, x: x + dx, y };
    const grande = assezGrande(g, (boiteDe(la).x + boiteDe(la).l) / PAS + 2, (boiteDe(la).y + boiteDe(la).h) / PAS + 2);
    if (!grande || !libre(grande, la, 5)) return null;
    const la2 = { ...grande, elements: [...grande.elements, la] };
    const fait = brancher(
      la2,
      g.elements.find((k) => k.id === h.id)!,
      neuf.id,
    );
    if (!fait) return null;
    const pose: Pose = { feuille: fait.feuille, element: la, relie: true, ...(fait.terre ? {} : { sansTerre: true as const }) };
    if (fait.terre) return pose;
    sansTerre ??= pose;
    return null;
  };
  for (const dx of [0, 1, -1, 2, 3]) {
    const pose = essayer(f, dx);
    if (pose) return pose;
  }
  if (sansTerre) return sansTerre;
  // Déjà un récepteur dessous, ou le voisin trop près : on fait de la place à droite.
  const b = boiteDe(h);
  const large = Math.ceil(boiteDe(neuf).l / PAS) + 3;
  const droite = Math.ceil((b.x + b.l) / PAS);
  const g = ecarterEntre(f, droite, droite + 12, large);
  for (const dx of g ? [0, 2, 4, 6, 8, 10, 12, 14] : []) {
    const pose = essayer(g!, dx);
    if (pose) return pose;
  }
  return sansTerre;
}

/** Choisi dans la liste d'une protection, quand rien ne dit où vont ses bornes : juste dessous, sans ses lignes. */
export function poseIncertaine(f: FeuilleLibre, h: ElementLibre, neuf: ElementLibre): Pose {
  const [b, moi] = [boiteDe(h), boiteDe(neuf)];
  const p = seulSous(f, h, neuf, b.x + b.l / 2, b.y + b.h + 4 * PAS + moi.h / 2);
  const g = etendue(p.feuille);
  return { ...p, feuille: assezGrande(p.feuille, g.l / PAS, g.h / PAS) ?? p.feuille };
}

/** La protection visée par un récepteur lâché ici (mm) : dessus, ou juste en dessous. */
export function protectionVisee(f: FeuilleLibre, e: ElementLibre, x: number, y: number): ElementLibre | undefined {
  if (!estRecepteur(e)) return undefined;
  const dans = (k: ElementLibre, bas: number) => {
    const b = boiteDe(k);
    return x >= b.x - 1 && x <= b.x + b.l + 1 && y >= b.y - 1 && y <= b.y + b.h + bas;
  };
  const autres = f.elements.filter((k) => k.id !== e.id);
  const dessus = autres.find((k) => dans(k, 1));
  if (dessus) return alimente(dessus) ? dessus : undefined;
  const plusBas = autres.filter((k) => dans(k, PRES)).sort((a, b) => boiteDe(b).y - boiteDe(a).y)[0];
  return plusBas && alimente(plusBas) ? plusBas : undefined;
}

/** Une prise de terre lâchée sur un tableau : à côté de lui, reliée à sa borne de terre. */
function terreDuTableau(f: FeuilleLibre, h: ElementLibre, e: ElementLibre): Pose | null {
  if (!bornesDe(h).some((b) => b.nom === 'PE')) return null;
  const b = boiteDe(h);
  const haut = Math.round(b.y / PAS);
  for (const y of [haut + 1, haut - 2, haut + 4])
    for (const x of [3, 4, 5, 6, 8, 10].flatMap((d) => [Math.ceil((b.x + b.l) / PAS) + d, Math.floor(b.x / PAS) - d - 4])) {
      const la = { ...e, x, y };
      if (!libre(f, la, 2)) continue;
      const g = { ...f, elements: [...f.elements, la] };
      const fait = versAppareil(g, la, h, b.x + b.l / 2, b.y + b.h / 2);
      if (fait) return { feuille: fait, element: la, relie: true };
    }
  return null;
}

/** Posé seul, au plus près, sans toucher un fil ni un autre appareil. */
function seulIci(f: FeuilleLibre, neuf: ElementLibre, x: number, y: number): ElementLibre {
  const e = sousLaSouris(f, neuf, x, y);
  const traits = f.fils.flatMap((w) => segments(w.points));
  const degage = (la: ElementLibre) => {
    const b = boiteDe(la);
    const [x1, x2, y1, y2] = [b.x / PAS - 0.5, (b.x + b.l) / PAS + 0.5, b.y / PAS - 0.5, (b.y + b.h) / PAS + 0.5];
    return (
      libre(f, la, 2) &&
      // « Posé sans ses lignes » : borne contre borne, il serait relié.
      !bornesDe(la).some((k) => branchee(f, k)) &&
      !traits.some(
        ([p, q]) => Math.min(p[0], q[0]) < x2 && Math.max(p[0], q[0]) > x1 && Math.min(p[1], q[1]) < y2 && Math.max(p[1], q[1]) > y1,
      )
    );
  };
  for (let r = 0; r < 90; r++)
    for (let dx = -r; dx <= r; dx++)
      for (const dy of r === Math.abs(dx) ? [0] : [r - Math.abs(dx), Math.abs(dx) - r]) {
        const la = { ...e, x: e.x + dx, y: e.y + dy };
        if (degage(la)) return la;
      }
  return e;
}

/** Posé sans ses lignes sous cet appareil : il ne peut pas l'alimenter, ou rien ne dit où va chaque borne. */
function seulSous(f: FeuilleLibre, h: ElementLibre, neuf: ElementLibre, x: number, y: number): Pose {
  const la = seulIci(f, neuf, x, y);
  const doute = estRecepteur(neuf) && !sait(neuf);
  return { feuille: { ...f, elements: [...f.elements, la] }, element: la, refus: h, ...(doute ? { doute: true as const } : {}) };
}

/** Toutes ses bornes d'alimentation sont prises, sauf peut-être la terre. */
const complet = (p: Pose): boolean => entrees(p.element).every((b, _i, t) => attendu(b, t) === 'PE' || branchee(p.feuille, b));

/**
 * Lâché sous de quoi l'alimenter, mais rien ne dit où va chacune de ses bornes (deux contacts, deux arrivées) : il reste
 * sans lignes et c'est dit, au lieu d'être relié à moitié ou collé pôle contre pôle.
 */
function sansDoute(f: FeuilleLibre, neuf: ElementLibre, p: Pose, x: number, y: number): Pose {
  if (p.relie || neuf.rot || neuf.miroir) return p;
  const haut = enHaut(p.element);
  const floues = haut.filter((b) => incertaine(b, haut));
  if (!floues.length) return p;
  const autres = f.elements.filter((k) => k.id !== p.element.id);
  const colle = autres.some((k) => bornesDe(k).filter((c) => haut.some((b) => memes(b.point, c.point))).length > 1);
  // Sur un tableau, ses barres s'ouvriraient pour rien.
  const enVain = !!p.tableau && !haut.some((b) => branchee(p.feuille, b));
  if (enVain || (colle && bornesSeparees(neuf))) {
    const la = seulIci(f, neuf, x, y);
    return { feuille: { ...f, elements: [...f.elements, la] }, element: la, doute: true };
  }
  const vises = floues.flatMap((b) => {
    const vu = enFace(f, b);
    return vu && (b.point[1] - vu.point[1]) * PAS <= PRES ? [vu] : [];
  });
  // Un seul de ses contacts sur une borne ou une ligne seule, c'est sûr ; une partie de ses bornes sous plusieurs pôles, non.
  const poles = vises.some((v) => v.borne && enBas(v.borne.element).length > 1);
  const relie = floues.some((b) => branchee(p.feuille, b));
  // Juste sous une protection ou un tableau, sans être en face d'une de ses bornes.
  const [moi, sesPoles] = [boiteDe(p.element), (k: ElementLibre) => k.type === 'tableau' || enBas(k).length > 1];
  const dessous = autres.some((k) => {
    const [b, ecart] = [boiteDe(k), moi.y - boiteDe(k).y - boiteDe(k).h];
    return sesPoles(k) && ecart >= -1 && ecart <= PRES && b.x < moi.x + moi.l && b.x + b.l > moi.x;
  });
  if ((!vises.length && !dessous) || (relie && (!poles || DEUX_CONTACTS.has(neuf.type)))) return p;
  const seul = haut.some((b) => branchee(p.feuille, b)) ? poser(f, p.element, false) : p.feuille;
  return { feuille: seul, element: p.element, doute: true };
}

/**
 * Lâché sur un fil, ou juste à côté : l'appareil se met dedans, chaque pôle sur le sien. La souris tient le milieu du
 * dessin (le bouton et son signe), pas la ligne de ses bornes : on cherche tout autour, le plus près d'abord.
 */
function dansLesFils(f: FeuilleLibre, neuf: ElementLibre, x: number, y: number): Pose | null {
  // Lâché sur un appareil, ou sous un différentiel : c'est pour lui, à la suite des autres.
  const dessus = f.elements.map(boiteDe).some((b) => x > b.x && x < b.x + b.l && y > b.y && y < b.y + b.h);
  if (dessus || (!neuf.rot && teteVisee(f, neuf, x, y))) return null;
  const ici = sousLaSouris(f, neuf, x, y);
  const debout = (neuf.rot ?? 0) % 180 === 0;
  // Pile sous une sortie encore libre : c'est elle qu'il vise, pas le fil de la colonne d'à côté.
  const vise =
    debout &&
    enHaut(ici).some((b) =>
      f.elements.some((h) =>
        enBas(h).some((s) => s.point[0] === b.point[0] && s.point[1] <= b.point[1] && b.point[1] - s.point[1] <= 12 && !branchee(f, s)),
      ),
    );
  const essais: { e: ElementLibre; d: number }[] = [];
  for (let travers = -3; travers <= 3; travers++)
    for (let long = -3; long <= 3; long++) {
      const [dx, dy] = debout ? [travers, long] : [long, travers];
      essais.push({ e: { ...ici, x: ici.x + dx, y: ici.y + dy }, d: Math.abs(travers) * 3 + Math.abs(long) });
    }
  const la = essais
    .filter(({ e }) => !vise || e.x === ici.x)
    .sort((a, b) => a.d - b.d)
    .find(({ e }) => dansUnFil(f, e) && libre(f, e))?.e;
  return la ? { feuille: poser(f, la, false), element: la } : null;
}

/** Où va l'appareil lâché ici (mm), et la feuille avec lui et ses lignes : ce que montre l'aperçu, et ce qui est écrit. */
export function placerPartout(
  m: MultiLibre,
  f: FeuilleLibre,
  neuf: ElementLibre,
  x: number,
  y: number,
  o: { relier: boolean; large: boolean },
): Pose {
  const dedans = dansLesFils(f, neuf, x, y);
  if (dedans) return dedans;
  if (!o.relier || neuf.rot) return placerEtAlimenter(m, f, neuf, x, y, o);
  const tableau = neuf.type === 'terre' ? tableauSous(f, x, y, neuf.id) : undefined;
  const terre = tableau && terreDuTableau(f, tableau, neuf);
  if (terre) return terre;
  const tete = teteVisee(f, neuf, x, y);
  const reparti = tete && sousTete(f, tete, neuf);
  if (reparti) return reparti;
  const h = protectionVisee(f, neuf, x, y);
  if (h && estDepart(h)) {
    const pose = poserSous(f, h, neuf);
    if (pose) return pose;
  }
  // Sans ce qu'il faut au-dessus, il est posé seul plutôt qu'à moitié relié.
  if ((tete && !reparti) || (h && estDepart(h))) return seulSous(f, tete ?? h!, neuf, x, y);
  const p = placerEtAlimenter(m, f, neuf, x, y, o);
  const mieux = h && !complet(p) ? poserSous(f, h, neuf) : null;
  return mieux ?? sansDoute(f, neuf, p, x, y);
}
