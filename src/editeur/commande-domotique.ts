// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Ce bouton commande : … » (essai demandé par l'utilisateur le 22/11/2026 : les champs « Adresse »
// et « Fonction domotique : entrée / sortie / automatique » n'étaient pas parlants, même pour un
// électricien). On coche ce que le bouton commande (un relais KA1, une lampe derrière le module…) ;
// le programme écrit lui-même les adresses X1, X2… comme dans Trikker (une même adresse relie la
// commande et ce qu'elle commande). Rien n'est relié d'office : seulement ce que l'utilisateur coche.

import type { DocumentUnipos, Noeud } from '../modele/types';
import { reperesRelais, type Repere } from '../modele/numerotation';
import { PAS_UN_POINT, remplacer, trouver } from '../modele/arbre';
import { typeElement } from '../modele/elements';
import { adressesDe, fonctionDomotique } from '../schema/disposition';
import { t } from '../langues';

/** Jamais une commande ni une chose commandée : protections, câbles, coffret, modules… */
const JAMAIS = new Set([
  'origine',
  'cable',
  'tableau',
  'compteur',
  'disjoncteur',
  'differentiel',
  'fusible',
  'sectionneur-fusible',
  'protection',
  'parafoudre',
  'module',
  'interrupteur',
  'jeu-de-barres',
  'bornier',
  'barrette-terre',
  'terre',
  'boite',
  'borne',
  'texte-libre',
]);

export interface Choix {
  id: string;
  texte: string;
}

/** Parcourt l'arbre avec le parent de chaque nœud. */
function parcourirAvecParent(n: Noeud, f: (n: Noeud, parent: Noeud | null) => void, parent: Noeud | null = null): void {
  f(n, parent);
  for (const e of n.enfants) parcourirAvecParent(e, f, n);
}

/** Bouton, unité de commande, détecteur… : ce qui commande. */
export function estCommande(n: Noeud): boolean {
  return !JAMAIS.has(n.type) && fonctionDomotique(n) === 'entree';
}

/** Ce qu'on peut commander même hors d'un module : lampes, moteurs de volet (sa façon du 3/12/2026). */
const COMMANDABLES = new Set(['point-lumineux', 'moteur']);

/**
 * Ce qu'une commande peut commander : un relais (KA1, télérupteur…), un point derrière un module
 * domotique (même plus loin sur la ligne), un point qui a déjà une adresse, ou une lampe ou un moteur
 * où qu'il soit (sa façon du 3/12/2026 : boutons sur un disjoncteur, lampes sur un autre, il gère).
 * Une lampe derrière un relais n'est pas proposée : c'est le relais qu'on commande ; ni une lampe
 * derrière un interrupteur ordinaire (c'est lui qui la commande).
 */
function estCible(n: Noeud, ancetres: readonly Noeud[]): boolean {
  if (JAMAIS.has(n.type) || fonctionDomotique(n) !== 'sortie') return false;
  // Déjà reliée (même derrière un relais ajouté ensuite) : toujours proposée, pour pouvoir la décocher.
  if (adressesDe(n).length > 0) return true;
  // Télérupteur derrière un bouton (« côté bouton », 5/12/2026) : c'est ce bouton qui le commande, par le fil.
  if (n.type === 'relais') return !ancetres.some(estCommande);
  // Lampes pontées (5/12/2026) : seul compte ce qui est après le dernier câble ponté ; un télérupteur
  // devant la lampe précédente ne commande pas celle-ci.
  const pont = ancetres.findLastIndex((x, i) => x.type === 'cable' && i > 0 && !PAS_UN_POINT.has(ancetres[i - 1]!.type));
  if (ancetres.slice(pont + 1).some((x) => x.type === 'relais' || x.type === 'interrupteur')) return false;
  return ancetres.some((a) => a.type === 'module') || COMMANDABLES.has(n.type);
}

/** Parcourt l'arbre avec les ancêtres de chaque nœud (le plus proche en dernier). */
function parcourirAvecAncetres(n: Noeud, f: (n: Noeud, ancetres: readonly Noeud[]) => void, ancetres: Noeud[] = []): void {
  f(n, ancetres);
  const suite = [...ancetres, n];
  for (const e of n.enfants) parcourirAvecAncetres(e, f, suite);
}

const nomType = (n: Noeud) => t(typeElement(n.type)?.nom ?? n.type);
const nomPropre = (n: Noeud) => {
  const nom = String(n.proprietes.nom ?? '').trim();
  return nom ? ` « ${nom} »` : '';
};
const point = (n: Noeud, reperes: Map<string, Repere>) => {
  const r = reperes.get(n.id);
  return r?.circuit ? ` ${r.circuit}${r.numero ?? ''}` : '';
};

/** Premier point qu'alimente un relais (pour écrire « KA1 : point lumineux B3 »). */
function premiereCharge(n: Noeud): Noeud | undefined {
  for (const e of n.enfants) {
    if (!JAMAIS.has(e.type) && e.type !== 'relais') return e;
    const plus = premiereCharge(e);
    if (plus) return plus;
  }
  return undefined;
}

/** Tout ce qu'un bouton peut commander, avec un texte parlant (« KA1 : point lumineux B3 »). */
export function ciblesDomotique(racine: Noeud, reperes: Map<string, Repere>): Choix[] {
  const relais = reperesRelais(racine);
  const res: Choix[] = [];
  parcourirAvecAncetres(racine, (n, ancetres) => {
    if (!estCible(n, ancetres)) return;
    if (n.type === 'relais') {
      // Télérupteur sans repère : « Télérupteur », pas le nom de la famille (« Relais, minuterie… »).
      const rep =
        String(n.proprietes.repere ?? '').trim() ||
        relais.get(n.id) ||
        (n.proprietes.type === 'telerupteur' ? t('Télérupteur') : nomType(n));
      const charge = premiereCharge(n);
      res.push({ id: n.id, texte: rep + (charge ? ` : ${nomType(charge)}${point(charge, reperes)}${nomPropre(charge)}` : '') });
    } else res.push({ id: n.id, texte: `${nomType(n)}${point(n, reperes)}${nomPropre(n)}` });
  });
  return res;
}

/** Toutes les commandes du schéma (pour « Commandé par : … »). */
export function commandesDomotique(racine: Noeud, reperes: Map<string, Repere>): Choix[] {
  const res: Choix[] = [];
  parcourirAvecParent(racine, (n) => {
    if (!estCommande(n)) return;
    const a = adressesDe(n);
    res.push({ id: n.id, texte: `${nomType(n)}${point(n, reperes)}${a.length ? ` (${a.join(', ')})` : ''}${nomPropre(n)}` });
  });
  return res;
}

/** La commande et la chose commandée partagent une adresse. */
export function sontLies(a: Noeud, b: Noeud): boolean {
  const x = new Set(adressesDe(a));
  return adressesDe(b).some((y) => x.has(y));
}

/** Adresse suivante libre « X… », après la plus grande déjà employée. */
function adresseLibre(racine: Noeud): string {
  let max = 0;
  parcourirAvecParent(racine, (n) => {
    for (const a of adressesDe(n)) {
      const m = /^X(\d+)$/i.exec(a);
      if (m) max = Math.max(max, Number(m[1]));
    }
  });
  return `X${max + 1}`;
}

function changer(racine: Noeud, ids: Map<string, string>): Noeud {
  const f = (n: Noeud): Noeud => {
    const enfants = n.enfants.map(f);
    const a = ids.get(n.id);
    if (a === undefined && enfants.every((e, i) => e === n.enfants[i])) return n;
    return { ...n, proprietes: a === undefined ? n.proprietes : { ...n.proprietes, adresse: a }, enfants };
  };
  return f(racine);
}

/**
 * Coche ou décoche « cette commande commande ceci ». Relier : la chose commandée garde son adresse
 * (ou en reçoit une nouvelle), que la commande ajoute aux siennes ; un bouton peut ainsi commander
 * plusieurs choses (« X1, X2 ») et plusieurs boutons la même chose. Délier : la commande perd
 * l'adresse commune.
 */
export function basculerCommande(racine: Noeud, commande: Noeud, cible: Noeud): Noeud {
  const communes = new Set(adressesDe(commande).filter((a) => adressesDe(cible).includes(a)));
  if (communes.size) {
    const reste = adressesDe(commande).filter((a) => !communes.has(a));
    return changer(racine, new Map([[commande.id, reste.join(', ')]]));
  }
  // Chose pas encore commandée : elle prend l'adresse du bouton s'il est seul à l'avoir (un bouton,
  // une touche, plusieurs lampes : « X2 » pour les deux lampes de la cuisine), sinon une nouvelle.
  const propre = adressesDe(commande).find((a) => {
    let autres = 0;
    parcourirAvecParent(racine, (n) => {
      if (n.id !== commande.id && estCommande(n) && adressesDe(n).includes(a)) autres++;
    });
    return autres === 0;
  });
  // Bouton à plusieurs touches (sa demande du 5/12/2026 au soir : un bloc de 4 boutons, chacun sa
  // lampe) : tant qu'il reste une touche libre, chaque nouvelle chose commandée a sa propre adresse.
  const toucheLibre = touches(commande) > adressesDe(commande).length && adressesDe(commande).length > 0;
  const a = adressesDe(cible)[0] ?? (toucheLibre ? undefined : propre) ?? adresseLibre(racine);
  const ids = new Map<string, string>();
  if (!adressesDe(commande).includes(a)) ids.set(commande.id, [...adressesDe(commande), a].join(', '));
  if (!adressesDe(cible).length) ids.set(cible.id, a);
  return changer(racine, ids);
}

/** Peut être commandé depuis le plan : tout ce qui n'est ni une commande ni une protection, un câble… */
export function peutEtreCommande(n: Noeud): boolean {
  return !JAMAIS.has(n.type) && !estCommande(n);
}

/** Cherche un nœud dans le schéma et les symboles libres du plan. */
export function noeudDuDossier(d: DocumentUnipos, id: string): Noeud | undefined {
  let res: Noeud | undefined;
  const voir = (n: Noeud) => {
    if (!res) parcourirAvecParent(n, (x) => x.id === id && (res = x));
  };
  voir(d.schema);
  d.plan.libres.forEach(voir);
  return res;
}

/** « basculerCommande » sur tout le dossier : le schéma et les symboles libres du plan. */
export function basculerDansDossier(d: DocumentUnipos, commandeId: string, cibleId: string): DocumentUnipos {
  const commande = noeudDuDossier(d, commandeId);
  const cible = noeudDuDossier(d, cibleId);
  if (!commande || !cible) return d;
  const tout: Noeud = { id: '', type: 'origine', proprietes: {}, enfants: [d.schema, ...d.plan.libres] };
  const r = basculerCommande(tout, commande, cible);
  return { ...d, schema: rangerSousBoutons(r.enfants[0]!), plan: { ...d.plan, libres: r.enfants.slice(1) } };
}

/** Les commandes qui commandent déjà ce point (dans le schéma et sur le plan). */
export function commandesDuPoint(d: DocumentUnipos, pointId: string): string[] {
  const point = noeudDuDossier(d, pointId);
  if (!point || !adressesDe(point).length) return [];
  const res: string[] = [];
  const voir = (n: Noeud) => parcourirAvecParent(n, (x) => x.id !== point.id && estCommande(x) && sontLies(x, point) && res.push(x.id));
  voir(d.schema);
  d.plan.libres.forEach(voir);
  return res;
}

/**
 * Plusieurs boutons et plusieurs points d'un coup (sa demande du 3/12/2026 : trois boutons pour une
 * lampe, ou bouton et lampe choisis ensemble). Si chaque bouton commande déjà chaque point, tout est
 * délié (sauf `relierSeulement`) ; sinon ce qui manque est relié. Avec plusieurs boutons (ou
 * `adresseNeuve` : les boutons d'un point touchés un par un), les points sans adresse en reçoivent
 * d'abord une nouvelle, la même pour tous : sinon le 2e bouton prendrait l'adresse du 1er, et avec
 * elle ses autres lampes.
 */
export function basculerGroupe(
  d: DocumentUnipos,
  commandes: readonly string[],
  points: readonly string[],
  relierSeulement = false,
  adresseNeuve = false,
): DocumentUnipos {
  const lie = (x: DocumentUnipos, c: string, p: string) => commandesDe(x, c).includes(p);
  let x = d;
  if (commandes.every((c) => points.every((p) => lie(d, c, p)))) {
    if (relierSeulement) return d;
    for (const c of commandes) for (const p of points) if (lie(x, c, p)) x = basculerDansDossier(x, c, p);
    return x;
  }
  if (commandes.length > 1 || adresseNeuve) {
    const sans = points.filter((p) => {
      const n = noeudDuDossier(x, p);
      return n && !adressesDe(n).length;
    });
    if (sans.length) {
      const tout: Noeud = { id: '', type: 'origine', proprietes: {}, enfants: [x.schema, ...x.plan.libres] };
      const a = adresseLibre(tout);
      const r = changer(tout, new Map(sans.map((p) => [p, a])));
      x = { ...x, schema: r.enfants[0]!, plan: { ...x.plan, libres: r.enfants.slice(1) } };
    }
  }
  for (const p of points) for (const c of commandes) if (!lie(x, c, p)) x = basculerDansDossier(x, c, p);
  return x;
}

/** Ce que commande déjà cette commande (dans le schéma et sur le plan). */
export function commandesDe(d: DocumentUnipos, commandeId: string): string[] {
  const commande = noeudDuDossier(d, commandeId);
  if (!commande || !adressesDe(commande).length) return [];
  const res: string[] = [];
  const voir = (n: Noeud) =>
    parcourirAvecParent(n, (x) => x.id !== commande.id && peutEtreCommande(x) && sontLies(commande, x) && res.push(x.id));
  voir(d.schema);
  d.plan.libres.forEach(voir);
  return res;
}

/**
 * Domotique avec le module seul, sans alimentation du bus à part (sa demande du 5/12/2026 au soir) :
 * boutons et lampes sont des lignes du même module ; un bouton relié à une lampe la prend derrière
 * lui, bouton → télérupteur → lampe. Un bouton qui commande trois lampes : trois branches côte à côte
 * (en parallèle, pas en série), chacune avec son télérupteur. Une lampe qu'il ne commande plus
 * redevient une ligne du module. Rien n'est ajouté ni retiré : les lignes sont seulement déplacées.
 * Boutons sur une alimentation et lampes sur un autre module : rien ne bouge.
 */
export function rangerSousBoutons(racine: Noeud): Noeud {
  let r = separerTouches(racine);
  for (let tour = 0; tour < 500; tour++) {
    const suite = unRangement(r);
    if (!suite) return r;
    r = suite;
  }
  return r;
}

/** Le nœud est-il derrière un module (domotique, bus…) ? */
export function derriereUnModule(racine: Noeud, id: string): boolean {
  let oui = false;
  parcourirAvecAncetres(racine, (n, ancetres) => {
    if (n.id === id && ancetres.some((a) => a.type === 'module')) oui = true;
  });
  return oui;
}

/**
 * Sa décision du 6/12/2026 : dans un module domotique, toutes les sorties sont des relais (lampes,
 * prises, volets), c'est le module qui fait le travail du télérupteur ; comme Trikker (fusible, câble,
 * relais portant l'adresse du bouton, lampe). Les télérupteurs reliés à un bouton et posés derrière un
 * module (dossiers faits avant, ou domotique faite avant de poser le module) deviennent des relais, à
 * la même place, avec la même adresse. Un télérupteur sans adresse (côté bouton) ou hors module ne
 * change pas. Lancé seulement quand on pose un module, pour ce qui n'était encore derrière aucun autre : un
 * type changé ensuite à la main reste comme il l'a mis, aussi à la réouverture (sa réponse du 27/12/2026).
 */
export function relaisDerriereModules(racine: Noeud, module: string): Noeud {
  const entrees = new Set<string>();
  parcourirAvecParent(racine, (n) => {
    if (estCommande(n)) adressesDe(n).forEach((a) => entrees.add(a));
  });
  const ids: string[] = [];
  parcourirAvecAncetres(racine, (n, ancetres) => {
    if (n.type !== 'relais' || n.proprietes.type !== 'telerupteur') return;
    const modules = ancetres.filter((a) => a.type === 'module');
    if (modules.length !== 1 || modules[0]!.id !== module) return;
    if (adressesDe(n).some((a) => entrees.has(a))) ids.push(n.id);
  });
  return ids.reduce((r, id) => remplacer(r, id, (x) => ({ ...x, proprietes: { ...x.proprietes, type: 'relais' } })), racine);
}

/** Ce que commande une ligne : le télérupteur ou la lampe qui porte l'adresse (à travers son câble). */
function chargeDe(h: Noeud): Noeud | undefined {
  let x = h;
  while (x.type === 'cable' && x.enfants.length === 1) x = x.enfants[0]!;
  if (JAMAIS.has(x.type) || estCommande(x)) return undefined;
  return adressesDe(x).length ? x : undefined;
}

/** Le dernier des boutons qui se suivent sur la ligne de ce bouton. */
function dernierBouton(b: Noeud): Noeud {
  let d = b;
  while (d.enfants.length === 1 && d.enfants[0]!.type === d.type) d = d.enfants[0]!;
  return d;
}

/** Télérupteur « côté bouton » juste après le bouton (sans adresse : le fil le commande). */
const coteBouton = (d: Noeud) => d.enfants.find((e) => e.type === 'relais' && !adressesDe(e).length);

/** Bouton accolé par le programme à un autre qui commande la même lampe (sa demande du 5/12/2026). */
const ACCOLE = 'accoleDomotique';

/** Les boutons qui se suivent avec celui-ci, du premier au dernier. */
function chaine(r: Noeud, b: Noeud): Noeud[] {
  let tete = b;
  for (;;) {
    const p = trouver(r, tete.id)?.parent;
    if (!p || p.type !== tete.type || p.enfants.length !== 1 || !estCommande(p)) break;
    tete = p;
  }
  const res = [tete];
  for (let d = tete; d.enfants.length === 1 && d.enfants[0]!.type === d.type;) res.push((d = d.enfants[0]!));
  return res;
}

function unRangement(r: Noeud): Noeud | undefined {
  let res: Noeud | undefined;
  parcourirAvecParent(r, (m) => {
    if (res || m.type !== 'module') return;
    const boutons: Noeud[] = [];
    parcourirAvecAncetres(m, (x, anc) => {
      if (x.id !== m.id && estCommande(x) && anc.findLast((a) => a.type === 'module')?.id === m.id) boutons.push(x);
    });
    if (!boutons.length) return;
    const contient = (n: Noeud, id: string): boolean => n.id === id || n.enfants.some((e) => contient(e, id));
    const retirer = (x: Noeud, parent: Noeud) =>
      remplacer(r, parent.id, (p) => ({ ...p, enfants: p.enfants.filter((e) => e.id !== x.id) }));
    // 1. Une ligne du module commandée par un de ses boutons : derrière ce bouton.
    for (const h of m.enfants) {
      const c = chargeDe(h);
      const b = c && boutons.find((x) => sontLies(x, c) && !contient(h, x.id));
      if (!c || !b) continue;
      const sans = retirer(h, m);
      const d = dernierBouton(trouver(sans, b.id)!.noeud);
      const t = c.type === 'relais' ? undefined : coteBouton(d);
      res = remplacer(sans, (t ?? d).id, (x) => ({ ...x, enfants: [...x.enfants, h] }));
      return;
    }
    // 2. Un bouton seul sur sa ligne qui commande une lampe déjà derrière un autre bouton : accolé à
    // celui-ci (deux boutons pour une même lampe, dessinés l'un après l'autre).
    for (const h of m.enfants) {
      if (!estCommande(h) || h.enfants.length || !adressesDe(h).length) continue;
      let autre: Noeud | undefined;
      parcourirAvecAncetres(m, (x, anc) => {
        if (autre || estCommande(x) || JAMAIS.has(x.type) || !sontLies(h, x)) return;
        // Seulement un bouton qui commande aussi cette lampe (6/12/2026 : une lampe posée derrière un
        // détecteur au moment de l'attribution, commandée par un autre bouton, collait ce bouton au détecteur).
        autre = anc.findLast((a) => estCommande(a) && a.id !== h.id && sontLies(a, x));
      });
      if (!autre) continue;
      const sans = retirer(h, m);
      const d = dernierBouton(trouver(sans, autre.id)!.noeud);
      res = remplacer(sans, d.id, (x) => ({
        ...x,
        enfants: [{ ...h, proprietes: { ...h.proprietes, [ACCOLE]: true }, enfants: x.enfants }],
      }));
      return;
    }
    // 3. Une lampe rangée derrière des boutons qui ne la commandent plus : de nouveau une ligne du module.
    for (const b of boutons) {
      const ch = chaine(r, b);
      if (ch[0]!.id !== b.id) continue;
      const d = ch.at(-1)!;
      const t = coteBouton(d);
      for (const lieu of t ? [d, t] : [d])
        for (const h of lieu.enfants) {
          const c = chargeDe(h);
          if (!c || ch.some((x) => sontLies(x, c))) continue;
          res = remplacer(retirer(h, lieu), m.id, (x) => ({ ...x, enfants: [...x.enfants, h] }));
          return;
        }
    }
    // 4. Un bouton accolé qui ne commande plus rien derrière lui : de nouveau seul sur sa ligne.
    for (const b of boutons) {
      if (b.proprietes[ACCOLE] !== true) continue;
      let lie = false;
      parcourirAvecParent(b, (x) => {
        if (x.id !== b.id && !estCommande(x) && sontLies(b, x)) lie = true;
      });
      const p = trouver(r, b.id)?.parent;
      if (lie || !p) continue;
      const { [ACCOLE]: _, ...proprietes } = b.proprietes;
      const sans = remplacer(r, p.id, (x) => ({ ...x, enfants: x.enfants.flatMap((e) => (e.id === b.id ? e.enfants : [e])) }));
      res = remplacer(sans, m.id, (x) => ({ ...x, enfants: [...x.enfants, { ...b, proprietes, enfants: [] }] }));
      return;
    }
  });
  return res;
}

/**
 * Nombre de touches d'une commande (bouton-poussoir de 2, 3, 4 points…). Bouton pour volets : montée et
 * descente commandent le même volet (1.0.17 : pas de montée et descente distinctes), donc deux contacts
 * par volet, une seule adresse pour les deux (6/12/2026).
 */
function touches(n: Noeud): number {
  const p = Number(n.proprietes.contacts);
  const c = Number.isFinite(p) && p > 1 ? p : 1;
  return n.proprietes.volets ? Math.max(1, Math.floor(c / 2)) : c;
}

/**
 * Bouton à plusieurs touches dont plusieurs choses commandées partagent la même adresse (fait avant
 * la 1.0.25 : un bouton de 4 points, quatre télérupteurs tous X1) : tant qu'il reste des touches,
 * chacune reçoit la sienne (X1, X2, X3, X4), dans l'ordre du schéma. Seulement une adresse que ce
 * bouton est seul à avoir (deux boutons pour une même lampe : rien ne change).
 */
function separerTouches(racine: Noeud): Noeud {
  const boutons: string[] = [];
  parcourirAvecParent(racine, (n) => {
    if (estCommande(n) && touches(n) > 1) boutons.push(n.id);
  });
  let r = racine;
  for (const id of boutons) {
    const b = trouver(r, id)!.noeud;
    let adr = adressesDe(b);
    for (const a of adressesDe(b)) {
      let autres = 0;
      const charges: Noeud[] = [];
      parcourirAvecParent(r, (n) => {
        if (n.id === id || !adressesDe(n).includes(a)) return;
        if (estCommande(n)) autres++;
        else charges.push(n);
      });
      if (autres) continue;
      for (const c of charges.slice(1)) {
        if (adr.length >= touches(b)) break;
        const neuve = adresseLibre(r);
        adr = [...adr, neuve];
        r = changer(
          r,
          new Map([
            [
              c.id,
              adressesDe(c)
                .map((x) => (x === a ? neuve : x))
                .join(', '),
            ],
            [id, adr.join(', ')],
          ]),
        );
      }
    }
  }
  return r;
}
