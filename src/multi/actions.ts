// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : les gestes. Chaque fonction rend une nouvelle feuille, l'ancienne n'est jamais modifiée.

import { nouvelId } from '../modele/document';
import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, NoteLibre, PointLibre } from '../modele/types';
import { boiteDe, dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { HAUT_UTILE, tailleDe } from './format';
import { memes, PAS, segments, simplifier, surFil, surSegment, VERS } from './grille';
import { bornesDe, boutsLibres, cleBorne, conducteurDuFil, enFace, reseauDe, type BornePosee, type Reseau } from './reseau';
import { oter, oterChemin, sansBranches } from './troncons';

const ORDRE: ConducteurLibre[] = ['L1', 'L2', 'L3'];

/** Appareils de puissance : un pôle seul est une phase, plusieurs pôles sont L1, L2, L3 dans l'ordre. */
const PUISSANCE = new Set([
  'disjoncteur',
  'disjoncteur-puissance',
  'disjoncteur-moteur',
  'differentiel',
  'disjoncteur-differentiel',
  'interrupteur-sectionneur',
  'sectionneur',
  'fusible',
  'sectionneur-fusibles',
  'relais-thermique',
  'contacteur-poles',
  'contacteur-poles-o',
]);
/** Leurs bornes sont des phases dans l'ordre, dès qu'il y en a plusieurs du même côté. */
const PAR_RANG = new Set([
  ...PUISSANCE,
  'interrupteur',
  'tore',
  'connecteur',
  'moteur-tri',
  'moteur-tri-6',
  'moteur-deux-vitesses',
  'moteur-bagues',
  'resistances-tri',
  'variateur',
  'demarreur',
  'transformateur',
  'transformateur-tri',
]);
/** Bornes côte à côte qui ne sont pas les pôles d'un même réseau : contacts séparés, deux arrivées, montée et descente. */
const SEPAREES = new Set([
  'poussoir-double',
  'commutateur-3',
  'commutateur-n',
  'contact-inverseur',
  'contact-inverseur-travail',
  'permutateur',
  'relais-statique',
  'inverseur-source',
  'moteur-volet',
  'automate-entrees',
  'automate-sorties',
  'repartiteur',
  'connexion',
]);
/** Deux contacts à part : la même ligne peut arriver aux deux. */
export const DEUX_CONTACTS = new Set(['poussoir-double', 'commutateur-3']);
/** Une arrivée se pose telle quelle sur ces bornes-là, qui prennent n'importe quel conducteur. */
export const accepteArrivee = (arrivee: ElementLibre, e: ElementLibre): boolean =>
  arrivee.type === 'arrivee' && (e.type === 'bloc' || e.type === 'connecteur');
export const bornesSeparees = (e: ElementLibre): boolean => SEPAREES.has(e.type);

const PAR_NOM: Record<string, ConducteurLibre | undefined> = { L: 'L1', L1: 'L1', L2: 'L2', L3: 'L3' };

/**
 * Conducteur attendu par une borne : son nom (L1, N, PE), ou son rang sur un appareil de puissance (1 et 2 : L1, 3 et
 * 4 : L2, U1 : L1). Rien quand ce n'est pas certain : deux contacts côte à côte ne sont pas L1 et L2.
 */
export function attendu(b: BornePosee, autres: readonly BornePosee[]): ConducteurLibre | undefined {
  const { type } = b.element;
  if (type === 'arrivee') return symboleLibre(type)!.connus!(proprietesDe(b.element))[b.rang];
  if (b.nom === 'N' || b.nom === 'PE' || b.nom === '+' || b.nom === '-') return b.nom;
  const memeCote = autres.filter((x) => x.cote === b.cote && x.nom !== 'N' && x.nom !== 'PE');
  if (memeCote.length < 2) return PUISSANCE.has(type) || autres.some((x) => x.nom === 'N') ? 'L1' : undefined;
  // Les bornes du côté (commande, mesure) et le rotor d'un moteur à bagues ne sont pas des phases du réseau.
  const cote = dessinDe(b.element)?.bornes[b.rang]?.cote;
  const parRang = PAR_RANG.has(type) && (cote === 'haut' || cote === 'bas') && !(type === 'moteur-bagues' && cote === 'bas');
  return parRang ? ORDRE[memeCote.indexOf(b)] : type === 'moteur-bagues' ? undefined : PAR_NOM[b.nom];
}

/** Plusieurs bornes du même côté, et rien qui dise où va celle-ci. */
export const incertaine = (b: BornePosee, bornes: readonly BornePosee[]): boolean =>
  !attendu(b, bornes) && bornes.filter((x) => x.cote === b.cote && x.nom !== 'N' && x.nom !== 'PE').length > 1;

/** Un seul pôle de puissance : il va sur n'importe quelle phase, jamais sur le neutre. */
const unPole = (b: BornePosee, bornes: readonly BornePosee[]): boolean =>
  PUISSANCE.has(b.element.type) && b.nom !== 'N' && bornes.filter((x) => x.cote === b.cote).length === 1;

/**
 * Conducteur d'un fil au moment de s'y raccorder : le vrai, sinon le nom de la borne qui l'alimente (sous un différentiel
 * que rien n'alimente encore). Seulement pour raccorder : la couleur et les courts-circuits n'en dépendent pas.
 */
export function conducteurLu(f: FeuilleLibre, r: Reseau): (w: FilLibre) => ConducteurLibre | undefined {
  let noms: Map<string, ConducteurLibre | undefined> | undefined;
  const lire = () => {
    const m = new Map<string, ConducteurLibre | undefined>();
    for (const e of f.elements) {
      if (!PUISSANCE.has(e.type)) continue;
      const bas = bornesDe(e).filter((b) => b.cote === 'bas');
      const siens = bas.map((b) => ({ p: r.potentiels.get(cleBorne(e, b.rang))!, c: attendu(b, bas) }));
      // Alimenté autrement que ses numéros ne le disent : ils n'apprennent rien.
      if (bas.length < 2 || siens.some(({ p, c }) => r.conducteurs.has(p) && r.conducteurs.get(p) !== c)) continue;
      for (const { p, c } of siens) m.set(p, m.has(p) && m.get(p) !== c ? undefined : c);
    }
    return m;
  };
  return (w) => conducteurDuFil(r, w) ?? (noms ??= lire()).get(r.potentiels.get(w.id) ?? '');
}

/** Phase la moins prise de ces barres : trois départs mono se partagent L1, L2 et L3 (« répartir, modifiable »). */
export function phaseLaMoinsPrise(
  f: FeuilleLibre,
  barres: readonly { id: string; c?: ConducteurLibre }[],
  sauf?: string,
): ConducteurLibre | undefined {
  const r = reseauDe([f]);
  const seule = (e: ElementLibre) => {
    const haut = bornesDe(e).filter((b) => b.cote === 'haut');
    const p = haut.filter((b) => ORDRE.includes(attendu(b, haut)!));
    return p.length === 1 ? r.potentiels.get(cleBorne(e, p[0]!.rang)) : undefined;
  };
  const pris = f.elements.filter((e) => e.id !== sauf).map(seule);
  const notes = ORDRE.flatMap((c) => {
    const l = barres.find((x) => x.c === c);
    return l ? [{ c, n: pris.filter((p) => p !== undefined && p === r.potentiels.get(l.id)).length }] : [];
  });
  return notes.sort((a, b) => a.n - b.n)[0]?.c;
}

type EnFace = NonNullable<ReturnType<typeof enFace>>;

/**
 * Fils proposés pendant qu'on pose un appareil : de chaque borne à celle qui lui fait face, ou à la barre qui la
 * concerne. Ils ne sont écrits que s'il pose l'appareil là.
 */
export function propositions(f: FeuilleLibre, e: ElementLibre, phases?: readonly ConducteurLibre[]): PointLibre[][] {
  const bornes = bornesDe(e);
  const r = reseauDe([f]);
  const lu = conducteurLu(f, r);
  return bornes.flatMap((b) => {
    // Une borne qui touche déjà quelque chose n'a pas besoin de fil.
    if (f.fils.some((w) => surFil(b.point, w.points))) return [];
    if (f.elements.some((x) => x.id !== e.id && bornesDe(x).some((c) => memes(c.point, b.point)))) return [];
    const role = attendu(b, bornes);
    const doute = incertaine(b, bornes);
    const seul = unPole(b, bornes);
    // Ses phases à lui, dans l'ordre, prises sur celles qu'on a choisies pour lui (L2 et L3 pour un bipolaire).
    const voulu = phases?.length === phasesDe(bornes, b) ? (phases[ORDRE.indexOf(role!)] ?? role) : role;
    const suivant = (vu: EnFace) => enFace(f, { ...b, point: vu.point });
    const loin = (p: EnFace, q: EnFace) => Math.abs(q.point[0] - p.point[0]) + Math.abs(q.point[1] - p.point[1]);
    /** Le fil arrive dans l'axe de la borne ; sinon il passe en travers, comme une barre. */
    const dansLAxe = (vu: EnFace) => {
      const [dx, dy] = VERS[b.cote];
      return surFil([vu.point[0] + dx, vu.point[1] + dy], vu.fil!.points);
    };
    /** Les barres en travers, serrées l'une derrière l'autre, à partir de celle-là. */
    const paquet = (vu: EnFace): EnFace[] => {
      const l = [vu];
      for (let q = suivant(vu); q?.fil && loin(l.at(-1)!, q) <= 4; q = suivant(q)) l.push(q);
      return l;
    };
    let vu = enFace(f, b);
    if (vu?.fil && doute) {
      // Rien ne dit où va cette borne : jamais au hasard sur une barre.
      const c = lu(vu.fil);
      if (!dansLAxe(vu) && !(DEUX_CONTACTS.has(e.type) && c !== 'N' && c !== 'PE' && paquet(vu).length === 1)) return [];
    } else if (vu?.fil && seul) {
      const barres = dansLAxe(vu) ? [vu] : paquet(vu);
      const libres = barres.map((q) => ({ q, id: q.fil!.id, c: lu(q.fil!) })).filter((x) => x.c !== 'N' && x.c !== 'PE');
      const c = phases?.length === 1 ? phases[0] : phaseLaMoinsPrise(f, libres, e.id);
      vu = (libres.find((x) => x.c && x.c === c) ?? (barres.length === 1 || libres[0]?.c ? libres[0] : undefined))?.q ?? null;
    }
    // Des barres en travers : la sienne si on la connaît, en passant par-dessus les autres ; pas plus loin que ces
    // barres-là, sinon le neutre qui manque à un tableau irait se prendre sur celui d'avant.
    else
      for (let passees = 0; vu?.fil; passees++) {
        const c = lu(vu.fil);
        // Une barre dont on ne sait rien, pour un appareil à plusieurs conducteurs : pas au hasard.
        const inconnue = !c && !!role && bornes.filter((x) => x.cote === b.cote).length > 1 && !dansLAxe(vu);
        if (!inconnue && vaAvec(b, voulu, c)) break;
        const plusLoin = suivant(vu);
        vu = passees && plusLoin && loin(vu, plusLoin) > 4 ? null : plusLoin;
      }
    if (!vu) return [];
    if (vu.borne) {
      // Jamais L1 sur L2 parce que l'appareil est décalé d'un cran, ni un neutre sur une phase.
      const siennes = bornesDe(vu.borne.element);
      const autre = accepteArrivee(e, vu.borne.element) ? undefined : attendu(vu.borne, siennes);
      if (seul && (autre === 'N' || autre === 'PE')) return [];
      if (!seul && role && autre && role !== autre && (phasesDe(bornes, b) > 1 || role === 'N' || autre === 'N')) {
        if (role === 'N' || autre === 'N' || phasesDe(siennes, vu.borne) > 1) return [];
      }
      // Une borne dont on ne sait rien, face à un neutre ou à une terre : pas au hasard.
      const fixe = (x: ConducteurLibre | undefined) => x === 'N' || x === 'PE';
      if ((doute && fixe(autre)) || (fixe(role) && b.nom !== '' && incertaine(vu.borne, siennes))) return [];
      // La terre et le neutre d'une arrivée, dont les bornes n'ont pas de nom.
      if (b.nom === '' && role === 'PE' && autre && autre !== 'PE') return [];
      // Des contacts séparés ne se mettent pas sur les pôles d'un réseau, ni l'inverse.
      if (doute && bornesSeparees(e) && phasesDe(siennes, vu.borne) > 1) return [];
      if (incertaine(vu.borne, siennes) && bornesSeparees(vu.borne.element) && phasesDe(bornes, b) > 1) return [];
      const c = r.conducteurs.get(r.potentiels.get(cleBorne(vu.borne.element, vu.borne.rang)) ?? '');
      const terre = (x: string) => x === 'PE';
      // Une terre ne rejoint qu'une terre, un neutre jamais une phase.
      if (terre(b.nom) !== terre(vu.borne.nom) && b.nom !== '' && vu.borne.nom !== '') return [];
      if (c && (terre(b.nom) !== terre(c) ? b.nom !== '' : b.nom === 'N' && c !== 'N')) return [];
    }
    return [[b.point, vu.point]];
  });
}

/** Combien de phases du même côté. */
const phasesDe = (bornes: readonly BornePosee[], b: BornePosee): number =>
  bornes.filter((x) => x.cote === b.cote && ORDRE.includes(attendu(x, bornes)!)).length;

/** Un fil de ce conducteur convient à cette borne ; inconnu : oui, sauf pour une terre ou un neutre. */
function vaAvec(b: BornePosee, voulu: ConducteurLibre | undefined, c: ConducteurLibre | undefined): boolean {
  if (voulu === 'N' || voulu === 'PE' || voulu === '+' || voulu === '-') return c === voulu;
  if (!c) return true;
  return voulu ? c === voulu : c !== 'PE' || b.nom === '';
}

/** Un appareil posé sur un fil le coupe : le fil ne passe plus derrière lui. */
function couper(fils: FilLibre[], e: ElementLibre): FilLibre[] {
  return traversees(e).reduce<FilLibre[]>((r, [a, b]) => oterEntre(r, a, b), [...fils]);
}

/** Les bornes entre lesquelles l'appareil prend la place d'un fil. */
function traversees(e: ElementLibre): [PointLibre, PointLibre][] {
  const bornes = bornesDe(e).map((b) => b.point);
  const paires = (dessinDe(e)?.passages ?? []).map((p): [PointLibre, PointLibre] => [bornes[p.a]!, bornes[p.b]!]);
  // Une bobine n'a pas de passage, mais ses deux bornes se posent aussi sur un fil.
  if (!paires.length && bornes.length === 2) paires.push([bornes[0]!, bornes[1]!]);
  return paires;
}

/** Chaque pôle de l'appareil est pile sur un fil, d'une borne à l'autre : il s'y met, le fil est coupé derrière lui. */
export function dansUnFil(f: FeuilleLibre, e: ElementLibre): boolean {
  const paires = traversees(e);
  const plein = ([a, b]: [PointLibre, PointLibre]) => {
    const k = a[0] === b[0] ? 1 : 0;
    if (a[1 - k] !== b[1 - k]) return false;
    for (let v = Math.min(a[k], b[k]); v < Math.max(a[k], b[k]); v++) {
      const [p, q]: [PointLibre, PointLibre] = k
        ? [
            [a[0], v],
            [a[0], v + 1],
          ]
        : [
            [v, a[1]],
            [v + 1, a[1]],
          ];
      if (!f.fils.some((w) => segments(w.points).some(([c, d]) => surSegment(p, c, d) && surSegment(q, c, d)))) return false;
    }
    return true;
  };
  return paires.length > 0 && paires.length * 2 === bornesDe(e).length && paires.every(plein);
}

/** La ligne droite de `a` à `b`, même faite de plusieurs fils qui se suivent ; incomplète, elle reste. */
function oterEntre(fils: readonly FilLibre[], a: PointLibre, b: PointLibre): FilLibre[] {
  const k = a[0] === b[0] ? 1 : 0;
  const [bas, haut] = [Math.min(a[k], b[k]), Math.max(a[k], b[k])];
  const en = (v: number): PointLibre => (k ? [a[0], v] : [v, a[1]]);
  /** Partie d'un trait qui est sur cette ligne. */
  const partie = ([p, q]: [PointLibre, PointLibre]): [number, number] | null => {
    if (p[1 - k] !== a[1 - k] || q[1 - k] !== a[1 - k]) return null;
    const [m, n] = [Math.max(bas, Math.min(p[k], q[k])), Math.min(haut, Math.max(p[k], q[k]))];
    return m < n ? [m, n] : null;
  };
  const parties = fils.flatMap((w) => segments(w.points).flatMap((s) => [partie(s)].filter((x) => x !== null)));
  for (let v = bas; v < haut; v++) if (!parties.some(([m, n]) => m <= v && n >= v + 1)) return [...fils];
  return fils.flatMap((w) =>
    segments(w.points)
      .flatMap((s) => [partie(s)].filter((x) => x !== null))
      .reduce<FilLibre[]>((r, [m, n]) => r.flatMap((x) => oter(x, en(m), en(n))), [w]),
  );
}

export function poser(f: FeuilleLibre, e: ElementLibre, relier: boolean, phases?: readonly ConducteurLibre[]): FeuilleLibre {
  const fils = relier ? propositions(f, e, phases).map((points): FilLibre => ({ id: nouvelId(), points })) : [];
  return { ...f, elements: [...f.elements, e], fils: [...couper(f.fils, e), ...fils] };
}

/** Fil tiré à la main ; rien si ses points se réduisent à un seul, ou s'il repasse sur un fil déjà là. */
export function relier(f: FeuilleLibre, points: readonly PointLibre[], conducteur?: ConducteurLibre): FeuilleLibre {
  const p = simplifier(points);
  if (p.length < 2) return f;
  if (f.fils.some((w) => segments(p).every((s) => segments(w.points).some(([a, b]) => surSegment(s[0], a, b) && surSegment(s[1], a, b)))))
    return f;
  return { ...f, fils: [...f.fils, { id: nouvelId(), points: p, ...(conducteur ? { conducteur } : {}) }] };
}

/** Le bout d'un fil va en `vers` : son coin suit, pour que tout reste à angle droit. */
function etirer(points: readonly PointLibre[], debut: boolean, vers: PointLibre): PointLibre[] {
  const p = debut ? [...points] : [...points].reverse();
  const [a, b] = [p[0]!, p[1]!];
  const vertical = a[0] === b[0];
  const r: PointLibre[] = p.length > 2 ? [vers, vertical ? [vers[0], b[1]] : [b[0], vers[1]], ...p.slice(2)] : [vers, b];
  const s = simplifier(r);
  return debut ? s : s.reverse();
}

/** Fil droit, ou avec une marche entre deux bouts parallèles : c'est l'autre bout qui dit où elle se place. */
const enMarche = (p: readonly PointLibre[]): boolean =>
  p.length === 2 || (p.length === 4 && (p[0]![0] === p[1]![0]) === (p[2]![0] === p[3]![0]));

interface Marche {
  rang: number;
  /** Bout le plus haut (ou le plus à gauche), puis l'autre. */
  a: PointLibre;
  b: PointLibre;
  axe: 0 | 1;
  retourne: boolean;
  /** Hauteur de la marche d'avant, gardée si elle tient encore. */
  avant?: number;
}

/** Marches côte à côte : une hauteur chacune, dans l'ordre qui évite les croisements ; jamais deux au même endroit. */
function etager(marches: readonly Marche[]): Map<number, PointLibre[]> {
  const r = new Map<number, PointLibre[]>();
  const groupes = new Map<string, Marche[]>();
  for (const m of marches) {
    const travers = m.axe ? 0 : 1;
    const k = [m.axe, m.a[m.axe], m.b[m.axe], Math.sign(m.a[travers] - m.b[travers])].join();
    groupes.set(k, [...(groupes.get(k) ?? []), m]);
  }
  for (const g of groupes.values()) {
    const { axe } = g[0]!;
    const travers = axe ? 0 : 1;
    const [haut, bas] = [g[0]!.a[axe], g[0]!.b[axe]];
    const sens = Math.sign(g[0]!.a[travers] - g[0]!.b[travers]);
    g.sort((x, y) => (x.a[travers] - y.a[travers]) * sens);
    const gardees = g.map((m) => m.avant);
    const tient = gardees.every((v) => v !== undefined && v > haut && v < bas) && gardees.every((v, k) => !k || v! > gardees[k - 1]!);
    g.forEach((m, k) => {
      const h = tient ? m.avant! : haut + Math.round(((k + 1) * (bas - haut)) / (g.length + 1));
      const coin = (q: PointLibre): PointLibre => (axe ? [q[0], h] : [h, q[1]]);
      const p = simplifier([m.a, coin(m.a), coin(m.b), m.b]);
      r.set(m.rang, m.retourne ? p.reverse() : p);
    });
  }
  return r;
}

/** Un bout qui touchait un fil déplacé le rejoint en s'allongeant (ou en se raccourcissant) tout droit. */
function rejoindre(points: PointLibre[], debut: boolean, cible: readonly PointLibre[]): PointLibre[] {
  const p = debut ? points : [...points].reverse();
  const [a, b] = [p[0]!, p[1]!];
  if (surFil(a, cible)) return points;
  const k = a[0] === b[0] ? 1 : 0;
  for (let i = 0; i < 120; i++)
    for (const s of [i, -i]) {
      const q: PointLibre = k ? [a[0], a[1] + s] : [a[0] + s, a[1]];
      if (!surFil(q, cible) || memes(q, b)) continue;
      const r = simplifier([q, ...p.slice(1)]);
      return debut ? r : r.reverse();
    }
  return points;
}

/** Déplace appareils, fils et notes choisis ; les fils qui y sont attachés suivent. */
export function deplacer(f: FeuilleLibre, choix: ReadonlySet<string>, dx: number, dy: number): FeuilleLibre {
  if (!dx && !dy) return f;
  const elements = f.elements.map((e) => (choix.has(e.id) ? { ...e, x: e.x + dx, y: e.y + dy } : e));
  return suivre(f, elements, choix, (p) => [p[0] + dx, p[1] + dy], {
    notes: f.notes.map((n) => (choix.has(n.id) ? { ...n, x: n.x + dx * 2.5, y: n.y + dy * 2.5 } : n)),
  });
}

/** Les fils suivent leurs bornes, d'où qu'elles viennent (`elements` : les appareils à leur nouvelle place). */
export function suivre(
  f: FeuilleLibre,
  elements: ElementLibre[],
  choix: ReadonlySet<string>,
  bouger: (p: PointLibre) => PointLibre,
  autres: Partial<FeuilleLibre> = {},
  /** Rang d'une borne une fois l'appareil changé. */
  rang: (k: number) => number = (k) => k,
): FeuilleLibre {
  const vers = new Map<string, PointLibre>();
  const restent = new Set<string>();
  f.elements.forEach((e, i) => {
    const apres = bornesDe(elements[i]!);
    bornesDe(e).forEach((b, k) => {
      const c = `${b.point}`;
      if (choix.has(e.id)) {
        const la = apres[rang(k)];
        if (la) vers.set(c, la.point);
      } else restent.add(c);
    });
  });
  const marches: Marche[] = [];
  const fils = f.fils.map((w, rang): FilLibre => {
    if (choix.has(w.id)) return { ...w, points: w.points.map(bouger) };
    const [a, b] = [w.points[0]!, w.points[w.points.length - 1]!];
    // Une borne qui reste tient le fil : il ne suit pas celle qui s'en va.
    let [va, vb] = [a, b].map((p) => (restent.has(`${p}`) ? undefined : vers.get(`${p}`)));
    if (!va && !vb) return w;
    // Pris droit sur une barre : le départ glisse le long de la barre.
    if (w.points.length === 2 && !(va && vb)) {
      const [pris, libre] = va ? [a, b] : [b, a];
      const neuf = (va ?? vb)!;
      const suit: PointLibre = a[0] === b[0] ? [neuf[0], libre[1]] : [libre[0], neuf[1]];
      const tenu = f.elements.some((e) => bornesDe(e).some((c) => memes(c.point, libre)));
      // Barre dont l'autre bout est libre : elle suit d'une pièce.
      const seule = !tenu && !f.fils.some((v) => v !== w && surFil(libre, v.points));
      const barre = seule || f.fils.some((v) => v !== w && !choix.has(v.id) && surFil(libre, v.points) && surFil(suit, v.points));
      if (!memes(pris, neuf) && barre && !restent.has(`${libre}`)) [va, vb] = va ? [va, suit] : [suit, vb];
    }
    if (va && vb && va[0] - a[0] === vb[0] - b[0] && va[1] - a[1] === vb[1] - b[1]) {
      const [x, y] = [va[0] - a[0], va[1] - a[1]];
      return { ...w, points: w.points.map((p): PointLibre => [p[0] + x, p[1] + y]) };
    }
    const [na, nb] = [va ?? a, vb ?? b];
    const axe = w.points[0]![0] === w.points[1]![0] ? 1 : 0;
    if (enMarche(w.points) && Math.abs(na[axe] - nb[axe]) > 1) {
      if (na[1 - axe] === nb[1 - axe]) return { ...w, points: [na, nb] };
      const retourne = na[axe] > nb[axe];
      const avant = w.points.length === 4 ? { avant: w.points[1]![axe] } : {};
      marches.push({ rang, a: retourne ? nb : na, b: retourne ? na : nb, axe, retourne, ...avant });
      return w;
    }
    let points = w.points;
    if (va) points = etirer(points, true, va);
    if (vb && points.length > 1) points = etirer(points, false, vb);
    // Un fil de deux points dont un seul bout s'est décalé : un coin, sinon il serait en biais.
    points = points.flatMap((p, k): PointLibre[] => {
      const d = points[k - 1];
      return d && d[0] !== p[0] && d[1] !== p[1] ? [[d[0], p[1]], p] : [p];
    });
    return { ...w, points: simplifier(points) };
  });
  for (const [rang, points] of etager(marches)) fils[rang] = { ...fils[rang]!, points };
  const suite = rattacher(f, fils, (w, bout) => choix.has(w.id) || vers.has(`${bout}`) || restent.has(`${bout}`));
  return { ...f, elements, fils: suite.filter((w) => w.points.length > 1), ...autres };
}

/** Les bouts qui touchaient un fil déplacé le rejoignent ; `fixe` : ceux qui ont déjà leur place. */
function rattacher(f: FeuilleLibre, fils: readonly FilLibre[], fixe: (w: FilLibre, bout: PointLibre) => boolean): FilLibre[] {
  return fils.map((w, i): FilLibre => {
    if (w.points.length < 2) return w;
    let points = w.points;
    const avant = f.fils[i]!.points;
    for (const debut of [true, false]) {
      const bout = debut ? avant[0]! : avant[avant.length - 1]!;
      if (fixe(w, bout)) continue;
      const j = f.fils.findIndex((v, k) => k !== i && surFil(bout, v.points));
      if (j < 0 || fils[j] === f.fils[j]) continue;
      if (f.fils.some((v, k) => k !== i && fils[k] === v && surFil(bout, v.points))) continue;
      points = rejoindre(points, debut, fils[j]!.points);
    }
    return points === w.points ? w : { ...w, points };
  });
}

const surBorne = (f: FeuilleLibre, p: PointLibre): boolean => f.elements.some((e) => bornesDe(e).some((b) => memes(b.point, p)));

/** Remplace les points d'un fil ; ceux qui y étaient accrochés le suivent. */
function redessiner(f: FeuilleLibre, id: string, points: readonly PointLibre[]): FeuilleLibre {
  const p = simplifier(points);
  if (p.length < 2) return f;
  const fils = f.fils.map((w): FilLibre => (w.id === id ? { ...w, points: p } : w));
  return { ...f, fils: rattacher(f, fils, (w, bout) => w.id === id || surBorne(f, bout)) };
}

/** Un trait d'un fil glisse de côté ; ses bouts tenus par une borne ou un autre fil restent en place. */
export function glisserTrait(f: FeuilleLibre, id: string, trait: number, ecart: number): FeuilleLibre {
  const w = f.fils.find((x) => x.id === id);
  const [a, b] = [w?.points[trait], w?.points[trait + 1]];
  if (!w || !a || !b || !ecart) return f;
  const k = a[0] === b[0] ? 0 : 1;
  const bouger = (p: PointLibre): PointLibre => (k ? [p[0], p[1] + ecart] : [p[0] + ecart, p[1]]);
  const tenu = (p: PointLibre) => surBorne(f, p) || f.fils.some((v) => v !== w && surFil(p, v.points));
  const avant = trait === 0 ? (tenu(a) ? [a] : []) : w.points.slice(0, trait);
  const apres = trait === w.points.length - 2 ? (tenu(b) ? [b] : []) : w.points.slice(trait + 2);
  return redessiner(f, id, [...avant, bouger(a), bouger(b), ...apres]);
}

/**
 * Un détour au milieu d'une partie droite : le reste du fil ne bouge pas, et le nouveau trait se glisse ensuite seul.
 * `partie` : la partie choisie, sinon tout le fil. Rien ne change s'il n'y a pas la place.
 */
export function devier(f: FeuilleLibre, id: string, partie?: readonly PointLibre[]): FeuilleLibre {
  const w = f.fils.find((x) => x.id === id);
  if (!w) return f;
  const long = ([a, b]: [PointLibre, PointLibre]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const boites = f.elements.map(boiteDe);
  // Entre deux raccordements seulement : ce qui se prend sur le fil reste où il est.
  const prises = [...f.elements.flatMap(bornesDe).map((x) => x.point), ...f.fils.filter((v) => v.id !== id).flatMap((v) => v.points)];
  const morceaux = segments(partie ?? w.points).flatMap(([a, b]) =>
    segments([a, ...prises.filter((q) => surSegment(q, a, b)), b].sort((x, y) => long([a, x]) - long([a, y]))),
  );
  const { l, h } = tailleDe(f);
  let faute: FeuilleLibre | undefined;
  for (const [c, d] of morceaux.sort((x, y) => long(y) - long(x))) {
    const n = long([c, d]);
    const i = segments(w.points).findIndex(([a, b]) => surSegment(c, a, b) && surSegment(d, a, b));
    if (n < 3 || i < 0) continue;
    const [a, b] = long([w.points[i]!, c]) <= long([w.points[i]!, d]) ? [c, d] : [d, c];
    const pas = Math.max(1, Math.floor(n / 4));
    const vers = (m: number, ecart: number): PointLibre => {
      const [sx, sy] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
      return [a[0] + sx * m + (sx ? 0 : ecart), a[1] + sy * m + (sy ? 0 : ecart)];
    };
    for (const ecart of [2, -2, 3, -3, 4, -4, 5, -5, 1, -1]) {
      const [p, q] = [vers(pas, ecart), vers(n - pas, ecart)];
      if ([p, q].some((x) => x[0] * PAS < PAS || x[1] * PAS < HAUT_UTILE || x[0] * PAS > l - PAS || x[1] * PAS > h - PAS)) continue;
      const g = redessiner(f, id, [...w.points.slice(0, i + 1), vers(pas, 0), p, q, vers(n - pas, 0), ...w.points.slice(i + 1)]);
      const x = changement(f, g);
      if (x.court || x.relie || x.coupe) continue;
      const longe = f.fils.some(
        (v) =>
          v.id !== id &&
          segments(v.points).some(([u, z]) => [p, q].some((y) => surSegment(y, u, z)) || [u, z].some((y) => surSegment(y, p, q))),
      );
      const dessus = boites.some(
        (r) =>
          Math.max(p[0], q[0]) * PAS > r.x &&
          Math.min(p[0], q[0]) * PAS < r.x + r.l &&
          Math.max(p[1], q[1]) * PAS > r.y &&
          Math.min(p[1], q[1]) * PAS < r.y + r.h,
      );
      if (!longe && !dessus) return g;
      if (!longe) faute ??= g;
    }
  }
  return faute ?? f;
}

/** Le bout d'un fil va ailleurs : une barre s'allonge, un fil change de borne. */
export function bougerBout(f: FeuilleLibre, id: string, debut: boolean, vers: PointLibre): FeuilleLibre {
  const w = f.fils.find((x) => x.id === id);
  if (!w) return f;
  const p = debut ? w.points : [...w.points].reverse();
  const [a, b] = [p[0]!, p[1]!];
  const vertical = a[0] === b[0];
  const coin: PointLibre = vertical ? [vers[0], b[1]] : [b[0], vers[1]];
  const neuf = p.length > 2 ? [vers, coin, ...p.slice(2)] : [vers, vertical ? [b[0], vers[1]] : [vers[0], b[1]], b];
  return redessiner(f, id, debut ? (neuf as PointLibre[]) : (neuf as PointLibre[]).reverse());
}

/** Quart de tour ou miroir, chacun autour de sa première borne ; ses fils suivent. */
export function tourner(f: FeuilleLibre, choix: ReadonlySet<string>, geste: 'tour' | 'miroir'): FeuilleLibre {
  const elements = f.elements.map((e): ElementLibre => {
    if (!choix.has(e.id)) return e;
    const { rot, miroir, ...reste } = e;
    if (geste === 'tour') {
      const r = ((rot ?? 0) + 90) % 360;
      return { ...reste, ...(r ? { rot: r as 90 | 180 | 270 } : {}), ...(miroir ? { miroir } : {}) };
    }
    return { ...reste, ...(rot ? { rot } : {}), ...(miroir ? {} : { miroir: true as const }) };
  });
  return suivre(f, elements, new Set([...choix].filter((id) => f.elements.some((e) => e.id === id))), (p) => p);
}

/** Parties de fils choisies : l'identifiant du fil, et le tronçon à prendre au lieu du fil entier. */
export type Troncons = ReadonlyMap<string, readonly PointLibre[]>;
const AUCUN: Troncons = new Map();

/**
 * Barres que seul un appareil effacé alimentait : si aucune ne sert plus, elles partent avec lui. Tant qu'une sert
 * encore, toutes restent : il va peut-être être remplacé.
 */
function sansOrphelins(f: FeuilleLibre, partis: ReadonlySet<string>, fils: readonly FilLibre[]): FilLibre[] {
  const r = reseauDe([f]);
  const bornes = f.elements.filter((e) => !partis.has(e.id)).flatMap((e) => bornesDe(e).map((b) => b.point));
  const seul = (w: FilLibre) =>
    !bornes.some((p) => surFil(p, w.points)) &&
    !fils.some((v) => v !== w && (v.points.some((p) => surFil(p, w.points)) || w.points.some((p) => surFil(p, v.points))));
  const perdus = new Set<string>();
  for (const e of f.elements)
    if (partis.has(e.id))
      for (const cote of ['haut', 'bas', 'gauche', 'droite']) {
        const siens = new Set(
          bornesDe(e)
            .filter((b) => b.cote === cote)
            .map((b) => r.potentiels.get(cleBorne(e, b.rang))),
        );
        const lignes = fils.filter((w) => siens.has(r.potentiels.get(w.id)));
        if (lignes.every(seul)) for (const w of lignes) perdus.add(w.id);
      }
  return fils.filter((w) => !perdus.has(w.id));
}

/** Enlève ce qui est choisi ; un appareil emporte les lignes qui n'alimentaient que lui (demande du 23/12/2026). */
export function supprimer(f: FeuilleLibre, choix: ReadonlySet<string>, troncons: Troncons = AUCUN): FeuilleLibre {
  const entiers = new Set([...choix].filter((id) => !troncons.has(id)));
  // Un fil choisi en entier peut d'abord être coupé en deux par un appareil : ses deux morceaux partent.
  const oterDe = (chemin: PointLibre[], fils: FilLibre[]): FilLibre[] =>
    fils.flatMap((w) => {
      const reste = oterChemin([w], chemin);
      if (entiers.has(w.id)) for (const m of reste) entiers.add(m.id);
      return reste;
    });
  let fils = sansBranches(f, choix, oterDe);
  for (const [id, chemin] of troncons) if (choix.has(id)) fils = oterChemin(fils, chemin);
  fils = sansOrphelins(f, choix, fils);
  return {
    ...f,
    elements: f.elements.filter((e) => !choix.has(e.id)),
    fils: fils.filter((w) => !entiers.has(w.id)),
    notes: f.notes.filter((n) => !choix.has(n.id)),
  };
}

export interface Copie {
  elements: ElementLibre[];
  fils: FilLibre[];
  notes: NoteLibre[];
}

/** Ce qui est choisi, et les fils tendus entre deux appareils choisis. */
export function copier(f: FeuilleLibre, choix: ReadonlySet<string>, troncons: Troncons = AUCUN): Copie {
  const elements = f.elements.filter((e) => choix.has(e.id));
  const bornes = elements.flatMap(bornesDe).map((b) => `${b.point}`);
  return {
    elements,
    fils: f.fils
      .filter((w) => choix.has(w.id) || [w.points[0], w.points[w.points.length - 1]].every((p) => bornes.includes(`${p}`)))
      .map((w) => (troncons.has(w.id) ? { ...w, points: simplifier(troncons.get(w.id)!) } : w)),
    notes: f.notes.filter((n) => choix.has(n.id)),
  };
}

/**
 * Copie à neuf : nouveaux identifiants ; un contact copié avec sa bobine dépend de la bobine copiée, seul il garde
 * la sienne. `repere` donne le repère d'un appareil copié (sinon deux KM1).
 */
export function refaire(c: Copie, dx: number, dy: number, repere: (e: ElementLibre) => string | undefined): Copie {
  const ids = new Map(c.elements.map((e) => [e.id, nouvelId()]));
  return {
    elements: c.elements.map((e) => {
      const { repere: _ancien, ...reste } = e;
      const neuf = repere(e);
      return {
        ...reste,
        id: ids.get(e.id)!,
        x: e.x + dx,
        y: e.y + dy,
        ...(neuf ? { repere: neuf } : {}),
        ...(e.maitre ? { maitre: ids.get(e.maitre) ?? e.maitre } : {}),
      };
    }),
    // Numéro tapé à la main : propre à l'original.
    fils: c.fils.map(({ numero: _n, ...w }) => ({ ...w, id: nouvelId(), points: w.points.map((p): PointLibre => [p[0] + dx, p[1] + dy]) })),
    notes: c.notes.map((n) => ({ ...n, id: nouvelId(), x: n.x + dx * 2.5, y: n.y + dy * 2.5 })),
  };
}

/** Un appareil collé sur un fil le coupe, comme quand on le pose. */
export const coller = (f: FeuilleLibre, c: Copie): FeuilleLibre => ({
  ...f,
  elements: [...f.elements, ...c.elements],
  fils: [...c.elements.reduce(couper, f.fils), ...c.fils],
  notes: [...f.notes, ...c.notes],
});

// ----- Ce qu'un geste a changé dans les liaisons -----

export interface Changement {
  /** Deux conducteurs différents se touchent maintenant : geste refusé. */
  court: ConducteurLibre[] | null;
  /** Des choses d'avant sont maintenant reliées, ou ne le sont plus. */
  relie: boolean;
  coupe: boolean;
}

export function changement(avant: FeuilleLibre, apres: FeuilleLibre): Changement {
  const [a, b] = [reseauDe([avant]), reseauDe([apres])];
  // Ne comptent que les bornes présentes avant et après : un fil peut avoir été coupé en deux.
  const cles = avant.elements
    .filter((e) => apres.elements.some((x) => x.id === e.id))
    .flatMap((e) => bornesDe(e).map((x) => cleBorne(e, x.rang)));
  return { court: nouveauCourt(a, b), relie: melange(b, a, cles), coupe: melange(a, b, cles) };
}

/** Les conducteurs d'un court-circuit de `b` dont rien n'était déjà dans le même court-circuit dans `a`. */
function nouveauCourt(a: Reseau, b: Reseau): ConducteurLibre[] | null {
  const deja = new Set<string>();
  for (const [k, p] of b.potentiels) {
    const [c, avant] = [b.courts.get(p), a.courts.get(a.potentiels.get(k) ?? '')];
    if (c && `${c}` === `${avant}`) deja.add(b.groupes.get(p)!);
  }
  return [...b.courts].find(([p]) => !deja.has(b.groupes.get(p)!))?.[1] ?? null;
}

/** Deux bornes ensemble dans `x` ne le sont pas dans `y`. */
function melange(x: Reseau, y: Reseau, cles: readonly string[]): boolean {
  const de = new Map<string, string>();
  for (const k of cles) {
    const [p, q] = [x.potentiels.get(k), y.potentiels.get(k)];
    if (p === undefined || q === undefined) continue;
    const d = de.get(p);
    if (d === undefined) de.set(p, q);
    else if (d !== q) return true;
  }
  return false;
}

export { boutsLibres };
