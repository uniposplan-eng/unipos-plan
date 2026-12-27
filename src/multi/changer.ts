// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : défaire un appareil de ses lignes, et changer ses bornes sans les mélanger (demande du
// 23/12/2026). Un tableau qui reçoit un neutre garde chaque fil à sa borne, et la ligne du neutre s'ajoute.

import { nouvelId } from '../modele/document';
import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, MultiLibre, PointLibre } from '../modele/types';
import { branchee, horizontaux, libre, type Pose } from './accroche';
import { attendu, deplacer, propositions, supprimer, suivre } from './actions';
import { abaisser, traversent } from './alimentation';
import { boiteDe, symboleLibre } from './catalogue';
import { assezGrande, etendue } from './format';
import { memes, PAS, surFil } from './grille';
import { placerPartout, protectionVisee } from './placer';
import { teteVisee } from './repartition';
import { bornesDe, cleBorne, conducteurDuFil, reseauDe, type BornePosee } from './reseau';

/** L'appareil reste où il est, sans ses lignes ; celles des autres ne bougent pas. */
export function detacher(f: FeuilleLibre, id: string): FeuilleLibre {
  const e = f.elements.find((x) => x.id === id);
  if (!e) return f;
  const r = reseauDe([f]);
  const bornes = bornesDe(e);
  // Une ligne en court-circuit s'en va en entier : c'est elle qu'il faut défaire.
  const mauvais = (w: FilLibre) =>
    r.courts.has(r.potentiels.get(w.id)!) && bornes.some((b) => memes(b.point, w.points[0]!) || memes(b.point, w.points.at(-1)!));
  const g = supprimer({ ...f, fils: f.fils.filter((w) => !mauvais(w)) }, new Set([id]));
  const place = f.elements.indexOf(e);
  return { ...g, elements: [...g.elements.slice(0, place), e, ...g.elements.slice(place)] };
}

export const estRelie = (f: FeuilleLibre, e: ElementLibre): boolean => bornesDe(e).some((b) => branchee(f, b));

const alimenteDeja = (f: FeuilleLibre, h: ElementLibre, e: ElementLibre): boolean => {
  const r = reseauDe([f]);
  const pots = (k: ElementLibre, cote: string) =>
    bornesDe(k)
      .filter((b) => b.cote === cote)
      .map((b) => r.potentiels.get(cleBorne(k, b.rang)));
  const siens = pots(e, 'haut');
  return pots(h, 'bas').some((p) => siens.includes(p));
};

/** Plus loin que ça (pas), un appareil qu'on déplace quitte ses lignes. */
const LOIN = 6;

/**
 * Un appareil déplacé : ses lignes le suivent s'il reste sur ses barres ou tout près ; plus loin, il s'en défait et se
 * relie là où il arrive, comme quand on le pose. Pris entre deux (il alimente autre chose), il garde ses lignes.
 */
export function deplacerSeul(m: MultiLibre, f: FeuilleLibre, id: string, dx: number, dy: number): Pose | null {
  const e = f.elements.find((x) => x.id === id);
  if (!e || (!dx && !dy)) return null;
  const la = boiteDe({ ...e, x: e.x + dx, y: e.y + dy });
  const [cx, cy] = [la.x + la.l / 2, la.y + la.h / 2];
  const vise = teteVisee(f, e, cx, cy) ?? protectionVisee(f, e, cx, cy);
  if (!estRelie(f, e)) {
    if (!vise) return null;
    const p = placerPartout(m, { ...f, elements: f.elements.filter((x) => x.id !== id) }, e, cx, cy, { relier: true, large: false });
    return p.refus ? null : p;
  }
  // Bougé un peu, ou toujours sous celui qui l'alimente : ses lignes le suivent.
  if (Math.hypot(dx, dy) <= LOIN || (vise && alimenteDeja(f, vise, e))) return null;
  const cotes = new Set(
    bornesDe(e)
      .filter((b) => branchee(f, b))
      .map((b) => b.cote),
  );
  if (cotes.size > 1) return null;
  const suivi = deplacer(f, new Set([id]), dx, dy);
  const bouge = suivi.elements.find((x) => x.id === id)!;
  const siens = suivi.fils.filter((w) => bornesDe(bouge).some((b) => memes(b.point, w.points[0]!) || memes(b.point, w.points.at(-1)!)));
  const court = reseauDe([f]).courts.size > 0;
  if (!court && siens.length && siens.every((w) => w.points.length === 2 && w.points[0]![0] === w.points[1]![0])) return null;
  const sans = detacher(f, id);
  const b = boiteDe(bouge);
  return placerPartout(m, { ...sans, elements: sans.elements.filter((x) => x.id !== id) }, bouge, b.x + b.l / 2, b.y + b.h / 2, {
    relier: true,
    large: false,
  });
}

// ----- Changer ses bornes -----

const nomDe = (b: BornePosee) => `${b.cote} ${b.nom === 'L' ? 'L1' : b.nom}`;

/** Bornes restées libres d'un appareil déjà relié par les autres : leur fil, si sa ligne leur fait face. */
function completer(f: FeuilleLibre, id: string, roles: ReadonlySet<ConducteurLibre>): FeuilleLibre {
  let g = f;
  const e = g.elements.find((x) => x.id === id)!;
  const bornes = bornesDe(e);
  if (!bornes.some((b) => branchee(g, b))) return g;
  for (const b of bornes) {
    const role = attendu(b, bornes);
    if (!role || !roles.has(role) || branchee(g, b)) continue;
    const points = propositions(g, e).find((p) => memes(p[0]!, b.point));
    if (!points) continue;
    const la = { ...g, fils: [...g.fils, { id: nouvelId(), points }] };
    if (reseauDe([la]).courts.size <= reseauDe([g]).courts.size && !traversent(g, la)) g = la;
  }
  return g;
}

/** Un départ juste sous une borne qui a bougé toucherait ses fils : il glisse d'un cran ou deux le long de ses barres. */
function ecarter(f: FeuilleLibre, id: string, colonnes: readonly number[]): FeuilleLibre {
  let g = f;
  for (const e of f.elements) {
    if (e.id === id || !bornesDe(e).some((b) => b.cote === 'haut' && colonnes.includes(b.point[0]) && branchee(f, b))) continue;
    const moins = bornesDe(f.elements.find((x) => x.id === id)!)[0]!.point[1];
    if (boiteDe(e).y / PAS < moins) continue;
    for (const d of [1, -1, 2, -2, 3, -3]) {
      const h = deplacer(g, new Set([e.id]), d, 0);
      const la = h.elements.find((x) => x.id === e.id)!;
      if (bornesDe(la).some((b) => b.cote === 'haut' && colonnes.includes(b.point[0]))) continue;
      if (!libre(h, la) || reseauDe([h]).courts.size > reseauDe([g]).courts.size) continue;
      g = h;
      break;
    }
  }
  return g;
}

/** Les réglages d'un appareil changent : chaque fil reste à la borne de son nom, une borne en plus reçoit sa ligne. */
export function changerBornes(f: FeuilleLibre, id: string, p: ElementLibre['p']): FeuilleLibre {
  const avant = f.elements.find((x) => x.id === id);
  if (!avant) return f;
  const apres = { ...avant, p: { ...avant.p, ...p } };
  const [vieilles, neuves] = [bornesDe(avant), bornesDe(apres)];
  const simple = { ...f, elements: f.elements.map((x) => (x.id === id ? apres : x)) };
  if (`${vieilles.map(nomDe)}` === `${neuves.map(nomDe)}` || !vieilles.some((b) => branchee(f, b))) return simple;
  // Un numéro retapé (13-14 devient 43-44) : la même borne, à la même place, garde son fil.
  const texte =
    symboleLibre(avant.type)
      ?.champs.filter((c) => c.genre === 'texte')
      .map((c) => c.cle) ?? [];
  const seulementLeNom = Object.keys(p ?? {}).every((k) => texte.includes(k));
  if (
    seulementLeNom &&
    vieilles.length === neuves.length &&
    vieilles.every((v, i) => v.cote === neuves[i]!.cote && memes(v.point, neuves[i]!.point))
  )
    return simple;

  // Une borne qui s'en va emporte son fil, et sa barre si plus rien ne s'en sert.
  let g = f;
  for (const b of vieilles.filter((v) => !neuves.some((n) => nomDe(n) === nomDe(v)))) {
    const r = reseauDe([g]);
    const pot = r.potentiels.get(cleBorne(b.element, b.rang));
    const reste = g.fils.filter((w) => !memes(w.points[0]!, b.point) && !memes(w.points.at(-1)!, b.point));
    const servis = g.elements.flatMap((x) => (x.id === id ? [] : bornesDe(x))).map((x) => x.point);
    const sert = reste.some((w) => r.potentiels.get(w.id) === pot && servis.some((q) => surFil(q, w.points)));
    g = { ...g, fils: sert ? reste : reste.filter((w) => r.potentiels.get(w.id) !== pot) };
  }

  const barreDe = (h: FeuilleLibre, b: BornePosee) => {
    const w = h.fils.find((x) => memes(x.points[0]!, b.point) || memes(x.points.at(-1)!, b.point));
    const bout = w && (memes(w.points[0]!, b.point) ? w.points.at(-1)! : w.points[0]!);
    return bout && horizontaux(h).find((l) => l.y === bout[1] && l.x1 <= bout[0] && l.x2 >= bout[0]);
  };
  const noms = neuves.filter((b) => b.cote === 'bas');
  const siennes = () =>
    vieilles
      .filter((b) => b.cote === 'bas')
      .flatMap((b) => ({ b, l: barreDe(g, b) }))
      .filter((x) => x.l);
  // Une ligne à ajouter entre deux barres : ce qui est plus bas descend.
  const ajouts: { nom: string; y: number; x1: number; x2: number }[] = [];
  if (siennes().length > 1)
    noms.forEach((b, i) => {
      if (vieilles.some((v) => nomDe(v) === nomDe(b))) return;
      const l = siennes();
      const devant = i
        ? (ajouts.find((a) => a.nom === nomDe(noms[i - 1]!))?.y ?? l.find((x) => nomDe(x.b) === nomDe(noms[i - 1]!))?.l!.y)
        : undefined;
      const y = devant === undefined ? Math.max(...l.map((x) => x.l!.y), ...ajouts.map((a) => a.y)) + 2 : devant + 2;
      const plusBas =
        horizontaux(g).some((h) => h.y >= y && h.y <= y + 1) ||
        g.elements.some((e) => boiteDe(e).y / PAS < y + 2 && boiteDe(e).y / PAS > y - 2);
      const place = plusBas ? abaisser(g, y - 0.5, 2) : g;
      if (!place) return;
      g = place;
      const la = siennes().map((x) => x.l!);
      ajouts.push({ nom: nomDe(b), y, x1: Math.min(...la.map((x) => x.x1)), x2: Math.max(...la.map((x) => x.x2)) });
    });

  g = ecarter(
    g,
    id,
    neuves.filter((n) => !vieilles.some((v) => nomDe(v) === nomDe(n) && memes(v.point, n.point))).map((n) => n.point[0]),
  );

  const elements = g.elements.map((x) => (x.id === id ? { ...apres, x: x.x, y: x.y } : x));
  g = suivre(
    g,
    elements,
    new Set([id]),
    (q) => q,
    {},
    (k) => {
      const n = neuves.findIndex((x) => nomDe(x) === nomDe(vieilles[k]!));
      return n < 0 ? k : n;
    },
  );
  const e = g.elements.find((x) => x.id === id)!;
  for (const a of ajouts) {
    const b = bornesDe(e).find((x) => nomDe(x) === a.nom)!;
    const debout: PointLibre[] = [b.point, [b.point[0], a.y]];
    g = {
      ...g,
      fils: [
        ...g.fils,
        { id: nouvelId(), points: debout },
        {
          id: nouvelId(),
          points: [
            [Math.min(a.x1, b.point[0]), a.y],
            [Math.max(a.x2, b.point[0]), a.y],
          ],
        },
      ],
    };
  }
  const roles = new Set(neuves.filter((n) => !vieilles.some((v) => nomDe(v) === nomDe(n))).flatMap((n) => attendu(n, neuves) ?? []));
  g = completer(g, id, roles);
  if (ajouts.length) {
    // Ce qui allait chercher ce conducteur plus haut le prend à la nouvelle barre.
    const r = reseauDe([g]);
    for (const a of ajouts) {
      const c = roles.size ? [...roles].find((x) => a.nom.endsWith(` ${x}`)) : undefined;
      g = {
        ...g,
        fils: g.fils.map((w) => {
          const [p, q] = [w.points[0]!, w.points.at(-1)!];
          const bas = p[1] > q[1] ? p : q;
          const haut = bas === p ? q : p;
          const tient = g.elements.some((x) => x.id !== id && bornesDe(x).some((k) => memes(k.point, bas)));
          const seul = !g.fils.some((v) => v !== w && [v.points[0]!, v.points.at(-1)!].some((k) => k[1] < a.y && surFil(k, w.points)));
          if (w.points.length !== 2 || p[0] !== q[0] || !tient || !seul || bas[1] <= a.y || haut[1] >= a.y) return w;
          return p[0] >= a.x1 && p[0] <= a.x2 && c && conducteurDuFil(r, w) === c ? { ...w, points: [bas, [bas[0], a.y]] } : w;
        }),
      };
    }
    for (const x of g.elements) if (x.id !== id) g = completer(g, x.id, roles);
  }
  // Pas de passage : plutôt sans ses lignes que mélangées.
  if (reseauDe([g]).courts.size > reseauDe([f]).courts.size || traversent(f, g)) {
    const seul = detacher(f, id);
    return { ...seul, elements: seul.elements.map((x) => (x.id === id ? apres : x)) };
  }
  const { l, h } = etendue(g);
  return assezGrande(g, l / PAS, h / PAS) ?? g;
}
