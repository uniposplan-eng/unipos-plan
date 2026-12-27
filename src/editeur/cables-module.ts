// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Câbles derrière un module (ses demandes du 5/12/2026) : depuis l'alimentation (le bus), un TGGF
// va au 1er bouton-poussoir, puis les autres sont pontés en TGGF de l'un au suivant ; ou bien un câble
// part du module vers chaque bouton ; ou plusieurs chaînes (un TGGF pour le rez-de-chaussée, un pour
// l'étage). Pareil pour les lampes derrière le module domotique (souvent un câble séparé par lampe).
// Un câble posé devant un point le fait partir du module (actions.ts) ; clic droit sur le module, un
// câble ou un point pour ponter ce point depuis le point d'avant, le séparer, ou tout refaire d'un coup.
// Pontés (sa remarque du 6/12/2026) : c'est de l'unifilaire, donc un seul câble, et les points pontés
// sont dessinés l'un au-dessus de l'autre sur ce câble (module → TGGF → BP1, BP2, BP3… qui montent),
// jamais en chaîne vers la droite (« sinon le schéma unifilaire va faire 2 km »). Les chaînes des
// dossiers faits avant (module → câble → BP1 → câble → BP2…) sont redessinées ainsi à l'ouverture.

import { creerNoeud } from '../modele/document';
import { insererEnfant, insererEntre, PAS_UN_POINT, remplacer, trouver } from '../modele/arbre';
import type { Noeud } from '../modele/types';

/** « ponte » : module → câble → point → câble → point… ; « parPoint » : un câble du module vers chaque point. */
export type FormeCables = 'ponte' | 'parPoint';

/** Câble de même type que `modele` (nouveau repère interne). */
const copie = (modele: Noeud) => creerNoeud('cable', { ...modele.proprietes });

/** Une ligne du module : un point (avec ce qui le suit), et le câble qui y mène s'il y en a un. */
interface Ligne {
  cable?: Noeud;
  ligne: Noeud;
}

const estModule = (n: Noeud) => n.type === 'module';
/** Ce qui reste à côté, sans changer : autre module, câble encore vide. */
const resteACote = (n: Noeud) => estModule(n) || (n.type === 'cable' && n.enfants.length === 0);

/**
 * Protection, coffret ou module parmi les points : le câble derrière lui est son circuit à lui, jamais un
 * pont vers le point suivant (essai Linux du 19/12/2026 : un disjoncteur y perdait ses appareils).
 */
const aSonCircuit = (n: Noeud) => PAS_UN_POINT.has(n.type) && n.type !== 'relais' && n.type !== 'cable';

/** Retire de la ligne le premier câble qui la prolonge (le pont vers le point suivant) ; le renvoie. */
function sansPont(ligne: Noeud): { ligne: Noeud; pont?: Noeud } {
  if (aSonCircuit(ligne)) return { ligne };
  for (let i = 0; i < ligne.enfants.length; i++) {
    const e = ligne.enfants[i]!;
    if (e.type === 'cable') return { ligne: { ...ligne, enfants: ligne.enfants.filter((_, j) => j !== i) }, pont: e };
    if (estModule(e)) continue;
    const sous = sansPont(e);
    if (sous.pont) return { ligne: { ...ligne, enfants: ligne.enfants.map((x, j) => (j === i ? sous.ligne : x)) }, pont: sous.pont };
  }
  return { ligne };
}

/** Les lignes d'un câble (pontées ou côte à côte), dans l'ordre. */
function lignesDuCable(cable: Noeud): Ligne[] {
  // Plusieurs lignes côte à côte sur un même câble : la 1re garde ce câble, les autres reçoivent le même type.
  // Un câble vide posé entre deux points (essai de pontage à la main) disparaît : le pontage le refait.
  return cable.enfants
    .filter((e) => !(e.type === 'cable' && e.enfants.length === 0))
    .flatMap((e, i) => {
      const { ligne, pont } = sansPont(e);
      return [{ cable: i === 0 ? { ...cable, enfants: [] } : copie(cable), ligne }, ...(pont ? lignesDuCable(pont) : [])];
    });
}

/** Toutes les lignes du module, quelle que soit la façon dont elles sont câblées. */
function lignesDuModule(m: Noeud): Ligne[] {
  return m.enfants.filter((e) => !resteACote(e)).flatMap((e) => (e.type === 'cable' ? lignesDuCable(e) : [{ ligne: e }]));
}

/** Refait les enfants du module dans la forme voulue. */
function construire(m: Noeud, lignes: Ligne[], forme: FormeCables, modele: Noeud): Noeud {
  const autres = m.enfants.filter(resteACote);
  const cables = lignes.map((l) => l.cable ?? copie(modele));
  let nouveaux: Noeud[];
  if (forme === 'parPoint') nouveaux = lignes.map((l, i) => ({ ...cables[i]!, enfants: [l.ligne] }));
  else nouveaux = lignes.length ? [{ ...cables[0]!, enfants: lignes.map((l) => l.ligne) }] : [];
  const place = Math.max(
    0,
    m.enfants.findIndex((e) => !resteACote(e)),
  );
  return { ...m, enfants: [...autres.slice(0, place), ...nouveaux, ...autres.slice(place)] };
}

/** Le module dont dépend cet élément (lui-même si c'en est un), s'il y en a un. */
function moduleDe(racine: Noeud, id: string): Noeud | undefined {
  const pos = trouver(racine, id);
  if (!pos) return undefined;
  if (estModule(pos.noeud)) return pos.noeud;
  // Un câble ou un point qui est une ligne du module (pas un élément plus loin derrière un relais…).
  if (pos.noeud.type === 'cable' || placeLigne(racine, id)) return pos.ancetres.findLast(estModule);
  return undefined;
}

/** Câble qui donne le type des nouveaux : le 1er câble d'une ligne du module, sinon un câble neuf (type par défaut, à régler ensuite). */
function modeleDe(m: Noeud): Noeud {
  return m.enfants.find((e) => e.type === 'cable' && e.enfants.length > 0) ?? creerNoeud('cable');
}

/**
 * Comment un point (bouton, lampe…) part du module : « direct » sans câble, « cable » par son câble à
 * lui, « commun » sur un câble partagé avec d'autres points côte à côte, « pont » par un câble ponté
 * depuis le point d'avant. `tete` : la ligne du module qui le contient.
 */
interface PlaceLigne {
  m: Noeud;
  point: Noeud;
  parent: Noeud;
  /** Point d'où part le câble ponté (façon « pont »). */
  depuis?: Noeud;
  tete: Noeud;
  facon: 'direct' | 'cable' | 'commun' | 'pont';
}

function placeLigne(racine: Noeud, pointId: string): PlaceLigne | undefined {
  const pos = trouver(racine, pointId);
  if (!pos?.parent || pos.noeud.type === 'cable' || estModule(pos.noeud)) return undefined;
  // Lampe derrière son relais ou télérupteur : c'est la ligne du relais qui part du module.
  if (pos.parent.type === 'relais' && pos.noeud.type !== 'relais') return placeLigne(racine, pos.parent.id);
  const im = pos.ancetres.findLastIndex(estModule);
  if (im < 0) return undefined;
  const m = pos.ancetres[im]!;
  const tete = pos.ancetres[im + 1] ?? pos.noeud;
  const base = { m, point: pos.noeud, parent: pos.parent, tete };
  if (pos.parent.id === m.id) return { ...base, facon: 'direct' };
  if (pos.parent.type !== 'cable') return undefined;
  const avant = pos.ancetres.at(-2)!;
  if (avant.id === m.id) return { ...base, facon: pos.parent.enfants.filter((e) => !resteACote(e)).length > 1 ? 'commun' : 'cable' };
  if (PAS_UN_POINT.has(avant.type)) return undefined;
  return { ...base, depuis: avant, facon: 'pont' };
}

/** Ligne du module juste avant celle-ci (pas un autre module ni un câble vide). */
function ligneAvant(m: Noeud, tete: Noeud): Noeud | undefined {
  const i = m.enfants.findIndex((e) => e.id === tete.id);
  return m.enfants.slice(0, i).findLast((e) => !resteACote(e));
}

/** Ce que le clic droit propose pour ce point : ponter depuis le point d'avant, ou câble séparé depuis le module. */
export function choixPoint(racine: Noeud, pointId: string): { ponter: boolean; separer: boolean } | null {
  const p = placeLigne(racine, pointId);
  if (!p || lignesDuModule(p.m).length < 2) return null;
  // Sur un câble partagé, derrière le 1er point : déjà ponté.
  const freresAvant = p.facon === 'commun' && p.parent.enfants.filter((e) => !resteACote(e))[0]?.id !== p.point.id;
  return {
    ponter: p.facon !== 'pont' && !freresAvant && !!ligneAvant(p.m, p.tete),
    separer: p.facon !== 'cable',
  };
}

/**
 * Ce point part du module par son propre câble (ses demandes du 5/12/2026 au soir : un câble séparé
 * vers chaque lampe ; deux TGGF depuis l'alimentation du bus, un pour le rez-de-chaussée, un pour
 * l'étage). Ponté : la chaîne est coupée là, il part du module avec les points pontés après lui.
 * `cable` : le câble posé depuis la bibliothèque (sinon il garde le sien, ou un câble du même type).
 * Renvoie aussi le câble à choisir ensuite.
 */
export function cableSepare(racine: Noeud, pointId: string, cable?: Noeud): { racine: Noeud; cable?: string } {
  const p = placeLigne(racine, pointId);
  if (!p) return { racine };
  const avecType = (c: Noeud) => (cable ? { ...c, proprietes: { ...c.proprietes, ...cable.proprietes } } : c);
  switch (p.facon) {
    case 'direct': {
      const nouveau = { ...(cable ?? copie(modeleDe(p.m))), enfants: [] };
      return { racine: insererEntre(racine, p.m.id, p.point.id, nouveau), cable: nouveau.id };
    }
    case 'cable':
      // Déjà son câble à lui : le câble posé lui donne seulement son type.
      return { racine: cable ? remplacer(racine, p.parent.id, avecType) : racine, cable: p.parent.id };
    case 'commun': {
      // Le câble partagé (points pontés) est coupé là : ceux d'avant le gardent, ce point repart du
      // module par son câble, avec ceux pontés après lui. Le 1er point part seul, les autres gardent
      // le câble. L'ordre des points (et leurs numéros) ne change pas.
      const k = p.parent.enfants.findIndex((e) => e.id === p.point.id);
      const reel = (l: Noeud[]) => l.some((e) => !resteACote(e));
      const devant = p.parent.enfants.slice(0, k);
      const derriere = p.parent.enfants.slice(k + 1);
      const premier = !reel(devant);
      const nouveau = { ...(cable ?? copie(p.parent)), enfants: premier ? [p.point] : [p.point, ...derriere] };
      const morceaux = premier
        ? [nouveau, ...(reel(derriere) ? [{ ...p.parent, enfants: [...devant, ...derriere] }] : [])]
        : [{ ...p.parent, enfants: devant }, nouveau];
      return {
        racine: remplacer(racine, p.m.id, (m) => ({ ...m, enfants: m.enfants.flatMap((e) => (e.id === p.parent.id ? morceaux : [e])) })),
        cable: nouveau.id,
      };
    }
    case 'pont': {
      const nouveau = { ...avecType(p.parent), ...(cable ? { id: cable.id } : {}) };
      const sans = remplacer(racine, p.depuis!.id, (d) => ({ ...d, enfants: d.enfants.filter((e) => e.id !== p.parent.id) }));
      const i = p.m.enfants.findIndex((e) => e.id === p.tete.id);
      return { racine: insererEnfant(sans, p.m.id, nouveau, i + 1), cable: nouveau.id };
    }
  }
}

/**
 * Ce point est ponté depuis le point d'avant : il va sur le même câble que lui, dessiné au-dessus
 * (unifilaire : un seul câble pour toute la boucle, sa remarque du 6/12/2026). Le point d'avant sans
 * câble en reçoit un depuis le module, du type des autres, pour les deux.
 */
export function ponterDepuisAvant(racine: Noeud, pointId: string): Noeud {
  const p = placeLigne(racine, pointId);
  if (!p || p.facon === 'pont') return racine;
  if (p.facon === 'commun' && p.parent.enfants.filter((e) => !resteACote(e))[0]?.id !== p.point.id) return racine;
  const avant = ligneAvant(p.m, p.tete);
  if (!avant) return racine;
  return remplacer(racine, p.m.id, (m0) => {
    const enfants = m0.enfants.flatMap((e): Noeud[] => {
      if (p.facon === 'direct' && e.id === p.point.id) return [];
      if ((p.facon === 'cable' && e.id === p.tete.id) || (p.facon === 'commun' && e.id === p.parent.id)) {
        // Le câble porte encore autre chose (un module en série, d'autres points) : il reste avec.
        const reste = e.enfants.filter((x) => x.id !== p.point.id);
        return reste.some((x) => x.type !== 'cable' || x.enfants.length > 0) ? [{ ...e, enfants: reste }] : [];
      }
      if (e.id !== avant.id) return [e];
      if (e.type !== 'cable') return [{ ...copie(modeleDe(m0)), enfants: [e, p.point] }];
      const fin = e.enfants.findLastIndex((x) => !resteACote(x)) + 1;
      return [{ ...e, enfants: [...e.enfants.slice(0, fin), p.point, ...e.enfants.slice(fin)] }];
    });
    return { ...m0, enfants };
  });
}

/**
 * Le pont qu'une ligne d'un dossier fait avant le 6/12/2026 porte vers le point suivant : le 1er câble
 * derrière son dernier point (derrière un bouton accolé, pas derrière un télérupteur côté bouton ; dans
 * une ligne qui commence par un relais, derrière sa lampe).
 */
function pontDe(x: Noeud): { sans: Noeud; pont?: Noeud } {
  if (aSonCircuit(x)) return { sans: x };
  const dans = (i: number): { sans: Noeud; pont?: Noeud } => {
    const sous = pontDe(x.enfants[i]!);
    return sous.pont ? { sans: { ...x, enfants: x.enfants.map((e, j) => (j === i ? sous.sans : e)) }, pont: sous.pont } : { sans: x };
  };
  if (x.type === 'relais') {
    const i = x.enfants.findIndex((e) => !resteACote(e));
    return i < 0 ? { sans: x } : dans(i);
  }
  const c = x.enfants.findIndex((e) => e.type === 'cable' && e.enfants.length > 0);
  if (c >= 0) return { sans: { ...x, enfants: x.enfants.filter((_, j) => j !== c) }, pont: x.enfants[c] };
  const i = x.enfants.findIndex((e) => !resteACote(e) && e.type !== 'relais' && e.type !== 'cable');
  return i < 0 ? { sans: x } : dans(i);
}

/** Les points d'un câble, ceux pontés derrière eux remis à la suite sur ce câble. */
function aplatir(c: Noeud): Noeud[] {
  return c.enfants
    .filter((e) => !resteACote(e))
    .flatMap((e) => {
      const { sans, pont } = pontDe(e);
      return [sans, ...(pont ? aplatir(pont) : [])];
    });
}

/**
 * Dossiers faits avant le 6/12/2026 : les points pontés en chaîne derrière un module (câble → BP1 →
 * câble → BP2…, vers la droite) passent sur un seul câble, l'un au-dessus de l'autre, dans le même
 * ordre (mêmes numéros). Rien d'autre ne change. Lancé à l'ouverture d'un dossier.
 */
export function pontsEnColonne(racine: Noeud): Noeud {
  const modules: string[] = [];
  const chercher = (n: Noeud) => {
    if (estModule(n)) modules.push(n.id);
    n.enfants.forEach(chercher);
  };
  chercher(racine);
  let r = racine;
  for (const id of modules) {
    const m = trouver(r, id)?.noeud;
    if (!m) continue;
    let change = false;
    const enfants = m.enfants.map((e) => {
      if (resteACote(e)) return e;
      if (e.type === 'cable') {
        if (!e.enfants.some((x) => !resteACote(x) && pontDe(x).pont)) return e;
        change = true;
        return { ...e, enfants: [...aplatir(e), ...e.enfants.filter(resteACote)] };
      }
      const { sans, pont } = pontDe(e);
      if (!pont) return e;
      change = true;
      // Point sans câble depuis le module, ponté vers le suivant : le câble du pont sert pour les deux.
      return { ...pont, enfants: [sans, ...aplatir(pont)] };
    });
    if (change) r = remplacer(r, id, (x) => ({ ...x, enfants }));
  }
  return r;
}

/** Façon dont les lignes du module sont câblées (undefined : sans câble, en partie, ou mélangé). */
export function formeCables(m: Noeud): FormeCables | undefined {
  const lignes = m.enfants.filter((e) => !resteACote(e));
  const seul = (c: Noeud) => c.type === 'cable' && c.enfants.filter((e) => !resteACote(e)).length === 1;
  // Pontés : un seul câble, seule ligne du module, qui porte au moins deux points (un câble devant le 2e
  // point seulement n'en fait pas une façon ; un seul point avec son câble n'est pas une boucle, sinon le
  // point suivant attribué depuis le plan était ponté avec lui ; sa décision du 5/12/2026 au soir).
  if (lignes.length === 1 && lignes[0]!.type === 'cable' && lignesDuCable(lignes[0]!).length >= 2) return 'ponte';
  // Un câble par point : chaque ligne a son câble à elle, sans pont vers un autre point.
  if (lignes.length >= 2 && lignes.every((l) => seul(l) && !sansPont(l.enfants.find((e) => !resteACote(e))!).pont)) return 'parPoint';
  return undefined;
}

/** Les lignes du module de cet élément (module, câble ou point) : on peut changer de façon s'il y en a deux. */
export function choixCables(racine: Noeud, id: string): FormeCables | 'aucune' | null {
  const m = moduleDe(racine, id);
  if (!m || lignesDuModule(m).length < 2) return null;
  return formeCables(m) ?? 'aucune';
}

/** Change la façon de câbler toutes les lignes du module ; le câble cliqué (sinon le 1er) donne le type des nouveaux. */
export function cablerModule(racine: Noeud, id: string, forme: FormeCables): Noeud {
  const m = moduleDe(racine, id);
  const clique = trouver(racine, id)?.noeud;
  if (!m || !clique) return racine;
  const modele = clique.type === 'cable' ? clique : modeleDe(m);
  return remplacer(racine, m.id, (x) => construire(x, lignesDuModule(x), forme, modele));
}

/**
 * Points attribués depuis le plan à un circuit dont le module a déjà des câbles : tous pontés, ils
 * arrivent au bout de la chaîne ; sinon (un câble par point, ou plusieurs chaînes comme rez-de-chaussée
 * et étage) chacun reçoit son câble depuis le module, du même type. Renvoie undefined si aucune ligne
 * du module n'a encore de câble (on garde alors l'ajout habituel).
 */
export function ajouterAuModule(racine: Noeud, moduleId: string, nouvelles: Noeud[]): Noeud | undefined {
  const m = trouver(racine, moduleId)?.noeud;
  if (!m || !m.enfants.some((e) => e.type === 'cable' && e.enfants.length > 0)) return undefined;
  const modele = modeleDe(m);
  if (formeCables(m) === 'ponte')
    return remplacer(racine, m.id, (x) => construire(x, [...lignesDuModule(x), ...nouvelles.map((ligne) => ({ ligne }))], 'ponte', modele));
  return remplacer(racine, m.id, (x) => {
    const fin = x.enfants.findLastIndex((e) => !resteACote(e)) + 1;
    const ajout = nouvelles.map((ligne) => ({ ...copie(modele), enfants: [ligne] }));
    return { ...x, enfants: [...x.enfants.slice(0, fin), ...ajout, ...x.enfants.slice(fin)] };
  });
}
