// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire, les appareils sous le câble (demande du 28/12/2026, pour les maisons) : après le disjoncteur, les prises, les
// interrupteurs, les lampes et les appareils, fil par fil. Tout vient de l'unifilaire ; le neutre et la terre vont tout
// droit aux appareils. Un montage incertain, la domotique et la très basse tension restent un cadre avec leur nom.
// Dessiné avec les symboles du multifilaire libre, en pas de grille.

import { t } from '../langues';
import { couperLignes } from '../impression/pages';
import { estPriseDAppareil, proprietesCompletes, typeElement } from '../modele/elements';
import type { ElementLibre, FeuilleLibre, FilLibre, MultiLibre, Noeud, PointLibre } from '../modele/types';
import { nouvelId } from '../modele/document';
import { estPetitCable } from '../modele/valeurs';
import { boiteDe, dessinDe } from '../multi/catalogue';
import { PAS, simplifier } from '../multi/grille';
import { elementSvg, filsSvg, lignesTexte, texteSvg } from '../multi/rendu';
import { reseauDe } from '../multi/reseau';
import { barreaux, elementsDe, type Barreau, type Raison } from './commandes';
import type { Fil } from './conducteurs';
import { inscriptions, nomElement } from './noms';

/** Un départ du coffret, tel que la feuille « Puissance » le laisse à son câble. */
export interface DepartDeCircuit {
  cle: string;
  lettre: string;
  /** « A : Éclairage ». */
  titre: string;
  terre: boolean;
  /** Câble de sonnerie, d'alarme ou de réseau. */
  faible: boolean;
  /** Ce que le câble alimente (lignes de l'unifilaire). */
  lignes: readonly Noeud[];
  /** Le circuit tel quel (sans contact), puis ce que commande chaque appareil du coffret. */
  sorties: { cle: string; contact: Noeud | null; fils: readonly Fil[] }[];
}

export interface Contexte {
  repere: (n: Noeud) => string;
  nom: (n: Noeud) => string;
  /** Déjà dessinés sur les feuilles « Commande ». */
  commandes: ReadonlySet<string>;
}

/** Une colonne d'appareils, avant d'être couchée. */
export interface FeuilleCircuits {
  feuille: FeuilleLibre;
  /** Appareils entre deux phases (réseau sans neutre) : le nom de leurs deux fils, au lieu de L et N. */
  phases: Map<string, readonly [string, string]>;
}

export interface Circuits {
  feuilles: FeuilleCircuits[];
  /** Éléments dessinés par leur symbole, et ceux qui restent un cadre avec leur nom. */
  dessines: string[];
  blocs: string[];
}

type Cond = Fil | 'PE';

const LARGEUR_BLOC = 24;

// ----- Un appareil au bout de ses fils -----

interface Recepteur {
  noeuds: Noeud[];
  e: ElementLibre;
  /** Conducteur de chaque borne, de gauche à droite. */
  conds: Cond[];
}

const completes = (n: Noeud): Noeud['proprietes'] => proprietesCompletes(typeElement(n.type)!, n.proprietes);
const pose = (type: string, p: ElementLibre['p'], repere: string): ElementLibre => ({
  id: nouvelId(),
  type,
  x: 0,
  y: 0,
  ...(repere ? { repere } : {}),
  ...(p ? { p } : {}),
});

/** Leur raccordement n'est pas celui d'un appareil sur le réseau : jamais de fil deviné. */
const SANS_RESEAU = new Set([
  'prise-data',
  'contact-securite',
  'detecteur-vibrations',
  'detecteur-intrusion',
  'detecteur-incendie',
  'camera',
  'centrale',
  'codeur',
  'parlophone',
  'haut-parleur',
  'microphone',
  'gache',
  'serrure',
  'transformateur',
  'panneau-solaire',
  'onduleur',
  'batterie',
  'module',
  'unite-commande',
  'ecran-tactile',
  'liaison-equipotentielle',
  'prise-terre',
  'borne',
]);
/** Ce qui les suit dépend d'eux : une seule et même chose sur le schéma. */
const AVEC_LEUR_SUITE = new Set([
  'transformateur',
  'onduleur',
  'module',
  'unite-commande',
  'ecran-tactile',
  'centrale',
  'panneau-solaire',
  'batterie',
]);

/** « Sirène » plutôt que « Sonnerie, vibreur, trompe, sirène ». */
function nomPrecis(n: Noeud): string {
  const champ = n.type === 'source-sonore' ? typeElement(n.type)!.champs.find((x) => x.cle === 'type') : undefined;
  const choix = champ && 'choix' in champ ? champ.choix?.find((x) => x.valeur === completes(n).type) : undefined;
  return choix ? t(choix.nom) : nomElement(n);
}

/** « 8 × », la sorte (TL, spot…) et ce que l'électricien a écrit. */
function textes(n: Noeud, plus: string[] = []): Record<string, string> {
  const p = completes(n);
  const nb = Number(p.nombre ?? 1);
  const choix =
    n.type === 'point-lumineux' && p.type !== 'standard' ? typeElement(n.type)!.champs.find((x) => x.cle === 'type') : undefined;
  const sorte = choix && 'choix' in choix ? choix.choix?.find((x) => x.valeur === p.type)?.nom : undefined;
  const l = [nb > 1 ? `${nb} ×` : '', sorte ? t(sorte) : '', ...inscriptions(n), ...plus]
    .filter(Boolean)
    .flatMap((s) => couperLignes(s, 17, 1.8))
    .slice(0, 4);
  return Object.fromEntries(l.map((s, i) => [['nom', 'puissance', 'cable', 'texte'][i]!, s]));
}

function recepteur(n: Noeud, fils: readonly Fil[], avecTerre: boolean, c: Contexte, branche: readonly Noeud[] = []): Recepteur | null {
  if (SANS_RESEAU.has(n.type)) return null;
  const mono = fils.length === 2;
  const p = completes(n);
  const conds = (terre: boolean): Cond[] => [...fils, ...(terre ? (['PE'] as const) : [])];
  const rep = c.repere(n);
  const plus = branche.map((x) => [c.repere(x), nomElement(x), ...inscriptions(x)].filter(Boolean).join(' '));
  const faire = (type: string, q: Record<string, string | boolean>, terre: boolean): Recepteur => ({
    noeuds: [n, ...branche],
    // Le même identifiant que dans l'unifilaire : on sait toujours de quel élément il s'agit.
    e: { ...pose(type, { ...textes(n, plus), ...q }, rep), id: n.id },
    conds: conds(terre),
  });
  if (n.type === 'point-lumineux') return mono ? faire('luminaire', { terre: avecTerre }, avecTerre) : null;
  if (n.type === 'prise') {
    const terre = avecTerre && p.terre !== false;
    if (Number(p.phases) !== 3) return mono ? faire('prise', { genre: terre ? '2P+T' : '2P' }, terre) : null;
    if (mono || !terre) return null;
    return faire('prise', { genre: fils.includes('N') ? '3P+N+T' : '3P+T' }, true);
  }
  if (n.type === 'moteur' && mono) return faire('moteur-mono', { terre: avecTerre }, avecTerre);
  if (n.type === 'moteur' && fils.length === 3 && !fils.includes('N')) return faire('moteur-tri', { terre: avecTerre }, avecTerre);
  if (fils.length < 2 || (fils.length === 3 && fils.includes('N'))) return null;
  return faire(
    'appareil',
    { titre: nomPrecis(n), entree: mono ? 'mono' : fils.length === 3 ? 'tri-3' : 'tri', terre: avecTerre },
    avecTerre,
  );
}

/** Contact d'une commande hors du coffret ; null : on ne sait pas le raccorder. */
function contact(n: Noeud, c: Contexte): ElementLibre | null {
  const p = completes(n);
  const rep = c.repere(n);
  if (n.type === 'interrupteur') {
    if (p.gradateur === true) return pose('variateur-mural', { ...textes(n), bornes: '' }, rep);
    return pose(p.tirette === true ? 'tirette' : 'interrupteur', p.tirette === true ? { bornes: '' } : undefined, rep);
  }
  if (n.type === 'detecteur-mouvement') return pose('detecteur-mouvement', undefined, rep);
  const type = { thermostat: 'thermostat-f', crepusculaire: 'crepusculaire', horaire: 'contact-horloge' }[String(p.type)];
  return n.type === 'relais' && type ? pose(type, { bornes: '' }, rep) : null;
}

// ----- Mesures -----

const VIDE: MultiLibre = { feuilles: [] };
const hauteur = (e: ElementLibre): number => {
  const d = dessinDe(e)!;
  return Math.max(Math.ceil((d.boite.y + d.boite.h) / PAS), ...d.bornes.map((b) => b.y));
};

/**
 * Place que prend un symbole : barres à gauche, l'un sous l'autre comme dans l'unifilaire, textes à droite d'un appareil et
 * au-dessus d'un contact. Tout se calcule debout (barres en haut), puis se retourne.
 */
export interface Gabarit {
  marge: (e: ElementLibre) => number;
  droite: (e: ElementLibre) => number;
  /** Des bornes d'un appareil jusqu'au bout de ce qui est écrit après lui. */
  dessous: (e: ElementLibre) => number;
  large: number;
}

const estRecepteur = (e: ElementLibre): boolean => /^(luminaire|prise|appareil|moteur)/.test(e.type);
/** Interligne d'un appareil couché (mm). */
const LIGNE = 2.5;
/** Mots écrits dans la boîte du symbole (« Détecteur de mouvement »). */
function dedans(e: ElementLibre): string[] {
  const mots = dessinDe(e)!.textes.map((x) => x.t);
  return e.type === 'appareil' || !mots.some((x) => x.length > 3) ? [] : mots.filter((x) => /\p{Ll}/u.test(x));
}

/** Couché, le nom d'un appareil s'écrit à côté de sa boîte : dedans, il n'a pas la place. */
const textesCouches = (e: ElementLibre): string[] => [
  ...(e.type === 'appareil' ? couperLignes(String(e.p?.titre ?? ''), 26, 2) : couperLignes(dedans(e).join(' '), 26, 2)),
  ...lignesTexte(e),
];
const nbLignes = (e: ElementLibre): number => (e.repere ? 1 : 0) + textesCouches(e).length;
const COUCHE: Gabarit = {
  marge: (e) => {
    const b = dessinDe(e)!.boite;
    const texte = nbLignes(e) * LIGNE;
    const haut = estRecepteur(e) ? Math.max(-b.x, texte / 2 - b.x - b.l / 2) : texte + 1 - b.x;
    return Math.ceil((haut + 0.4) / PAS);
  },
  droite: (e) => {
    const b = dessinDe(e)!.boite;
    const milieu = b.x + b.l / 2;
    return Math.ceil((Math.max(b.x + b.l, estRecepteur(e) ? milieu + (nbLignes(e) * LIGNE) / 2 : 0) + 0.4) / PAS);
  },
  dessous: (e) => {
    const b = dessinDe(e)!.boite;
    const long = Math.max((e.repere ?? '').length * 1.6, ...textesCouches(e).map((x) => x.length * 1.1));
    return Math.ceil((b.y + b.h + 1 + long) / PAS);
  },
  large: Infinity,
};

/** Un morceau de circuit : un appareil seul, ou une commande et ce qu'elle allume. */
interface Poste {
  gauche: number;
  droite: number;
  /** Des barres jusqu'aux appareils ; puis les appareils. */
  haut: number;
  dessous: number;
  poser: (b: Bande, x: number, yc: number) => void;
}

/** Les barres d'un circuit et tout ce qui y descend. */
class Bande {
  readonly elements: ElementLibre[] = [];
  readonly fils: FilLibre[] = [];
  readonly inscriptions: string[] = [];
  private readonly fin = new Map<Cond, number>();
  constructor(
    readonly conducteurs: readonly Fil[],
    readonly terre: boolean,
    readonly x0: number,
    readonly y0: number,
    /** Place de chaque conducteur, quand il y en a d'autres à côté (disjoncteur à quatre pôles). */
    private readonly rangs: readonly Cond[] = [...conducteurs, 'PE'],
  ) {}

  get barres(): Cond[] {
    return [...this.conducteurs, ...(this.terre ? (['PE'] as const) : [])];
  }
  y(k: Cond): number {
    return this.y0 + 2 * this.rangs.indexOf(k);
  }
  get bas(): number {
    return Math.max(...this.barres.map((k) => this.y(k)));
  }
  get phase(): Fil {
    return this.conducteurs[0]!;
  }
  get retour(): Fil {
    return this.conducteurs[1]!;
  }
  fil(k: Cond, ...points: PointLibre[]): void {
    this.fils.push({ id: nouvelId(), points: simplifier(points), conducteur: k });
  }
  /** Prend un conducteur sur sa barre et descend. */
  prendre(k: Cond, x: number, y: number, ...suite: PointLibre[]): void {
    this.fil(k, [x, this.y(k)], [x, y], ...suite);
    this.fin.set(k, Math.max(this.fin.get(k) ?? 0, x));
  }
  poser(e: ElementLibre, x: number, y: number, plus: Partial<ElementLibre> = {}): void {
    this.elements.push({ ...e, x, y, ...plus });
  }
  /** Les appareils à la hauteur `yc` ; la phase vient de `de`, ou de la barre. */
  charges(rs: readonly Recepteur[], xs: readonly number[], yc: number, de?: PointLibre, yl = yc - 2): void {
    rs.forEach((r, i) => {
      const x = xs[i]!;
      this.poser(r.e, x, yc);
      r.conds.forEach((k, j) => {
        if (j || !de) this.prendre(k, x + 2 * j, yc);
      });
    });
    if (!de) return;
    const dernier = xs.at(-1)!;
    this.fil(this.phase, de, [de[0], yl], [dernier, yl], [dernier, yc]);
    for (const x of xs.slice(0, -1)) this.fil(this.phase, [x, yl], [x, yc]);
  }
  /** Trace les barres, une fois qu'on sait jusqu'où elles servent. */
  finir(): void {
    for (const k of this.barres) {
      const fin = this.fin.get(k);
      if (fin === undefined) continue;
      this.elements.push({ id: nouvelId(), type: 'potentiel', x: this.x0, y: this.y(k), p: { nom: k } });
      this.fil(k, [this.x0, this.y(k)], [fin, this.y(k)]);
    }
  }
}

/** Places d'appareils côte à côte à partir de `x` ; et le bord droit du dernier. */
function cote(rs: readonly Recepteur[], x: number, g: Gabarit): { xs: number[]; fin: number } {
  const xs = [x];
  for (let i = 1; i < rs.length; i++) xs.push(xs[i - 1]! + g.droite(rs[i - 1]!.e) + 1 + g.marge(rs[i]!.e));
  return { xs, fin: xs.at(-1)! + g.droite(rs.at(-1)!.e) };
}
const plusHaut = (rs: readonly Recepteur[], g: Gabarit): number => Math.max(...rs.map((r) => g.dessous(r.e)));

/** Trop d'appareils pareils pour une feuille : `k` par symbole, avec leur nombre et leurs repères. */
function regrouper(rs: readonly Recepteur[], k: number): Recepteur[] {
  if (k < 2) return [...rs];
  const pareil = (a: Recepteur, b: Recepteur) => a.e.type === b.e.type && JSON.stringify(a.e.p) === JSON.stringify(b.e.p);
  const r: Recepteur[][] = [];
  for (const x of rs) {
    const la = r.at(-1);
    if (la && la.length < k && pareil(la[0]!, x)) la.push(x);
    else r.push([x]);
  }
  return r.map((l) => {
    const [a, z] = [l[0]!, l.at(-1)!];
    if (l.length < 2) return a;
    const repere = a.e.repere && z.e.repere ? t('{a} à {b}', { a: a.e.repere, b: z.e.repere }) : (a.e.repere ?? '');
    const nb = l.reduce((s, x) => s + (parseInt(String(x.e.p?.nom ?? ''), 10) || 1), 0);
    return { ...a, noeuds: l.flatMap((x) => x.noeuds), e: { ...a.e, repere, p: { ...a.e.p, nom: `${nb} ×` } } };
  });
}

const seul = (r: Recepteur, g: Gabarit): Poste => ({
  gauche: g.marge(r.e),
  droite: g.droite(r.e),
  haut: 2,
  dessous: g.dessous(r.e),
  poser: (b, x, yc) => b.charges([r], [x], yc),
});

/** Interrupteur, détecteur, thermostat… à la suite, puis les appareils. Sans contact : ce que ferme un relais du coffret. */
function enSerie(contacts: readonly ElementLibre[], rs: readonly Recepteur[], g: Gabarit): Poste {
  const module = contacts.some((e) => e.type === 'detecteur-mouvement');
  const decale = module ? 7 + g.marge(rs[0]!.e) : 0;
  const { fin } = cote(rs, decale, g);
  return {
    gauche: Math.max(...contacts.map(g.marge), module ? 0 : g.marge(rs[0]!.e)),
    droite: fin,
    haut: 2 + contacts.reduce((s, e) => s + hauteur(e) + 1, 0) + 2,
    dessous: plusHaut(rs, g),
    poser: (b, x, yc) => {
      const { xs } = cote(rs, x + decale, g);
      let y = b.bas + 2;
      if (contacts.length) b.prendre(b.phase, x, y);
      contacts.forEach((e, i) => {
        if (i) b.fil(b.phase, [x, y - 1], [x, y]);
        b.poser(e, x, y);
        if (e.type === 'detecteur-mouvement') b.prendre(b.retour, x + 4, y);
        y += hauteur(e) + 1;
      });
      b.charges(rs, xs, yc, contacts.length ? [x, y - 1] : undefined);
    },
  };
}

function bipolaire(e: ElementLibre, rs: readonly Recepteur[], g: Gabarit): Poste {
  const { fin } = cote(rs, 0, g);
  return {
    gauche: Math.max(g.marge(e), g.marge(rs[0]!.e)),
    droite: fin,
    haut: 12,
    dessous: plusHaut(rs, g),
    poser: (b, x, yc) => {
      const { xs } = cote(rs, x, g);
      const y = b.bas + 2;
      b.prendre(b.phase, x, y);
      b.prendre(b.retour, x + 2, y);
      b.poser(e, x, y);
      const dernier = xs.at(-1)!;
      // Les deux conducteurs coupés repartent l'un sous l'autre ; seule la terre vient des barres.
      const lignes: [Cond, number, number][] = [
        [b.phase, 0, yc - 2],
        [b.retour, 2, yc - 4],
      ];
      for (const [k, dx, yl] of lignes) {
        b.fil(k, [x + dx, y + 4], [x + dx, yl], [dernier + dx, yl], [dernier + dx, yc]);
        for (const xi of xs.slice(0, -1)) b.fil(k, [xi + dx, yl], [xi + dx, yc]);
      }
      rs.forEach((r, i) => {
        b.poser(r.e, xs[i]!, yc);
        if (r.conds.includes('PE')) b.prendre('PE', xs[i]! + 4, yc);
      });
    },
  };
}

function vaEtVient(inter: readonly Noeud[], rs: readonly Recepteur[], c: Contexte, g: Gabarit): Poste {
  const es = inter.map((n, i) => pose(i && i < inter.length - 1 ? 'permutateur' : 'va-et-vient', undefined, c.repere(n)));
  const m = g.marge(rs[0]!.e);
  const { fin } = cote(rs, 4, g);
  return {
    gauche: Math.max(...es.map((e) => g.marge(e) + 1), m - 4),
    droite: fin,
    haut: 2 + es.length * 4 + (es.length - 1) * 2 + 3,
    dessous: plusHaut(rs, g),
    poser: (b, x, yc) => {
      let y = b.bas + 2;
      b.prendre(b.phase, x, y);
      es.forEach((e, i) => {
        if (i) for (const dx of [-1, 1]) b.fil(b.phase, [x + dx, y - 2], [x + dx, y]);
        // Le dernier, tête en bas : son commun va vers les lampes.
        if (i && i === es.length - 1) b.poser(e, x, y + 4, { rot: 180, miroir: true });
        else b.poser(e, i ? x - 1 : x, y);
        y += 6;
      });
      b.charges(rs, cote(rs, x + 4, g).xs, yc, [x, y - 2]);
    },
  };
}

function double(e: ElementLibre, un: readonly Recepteur[], deux: readonly Recepteur[], g: Gabarit): Poste {
  const x1 = 7 + g.marge(un[0]!.e);
  const tous = [...un, ...deux];
  const { fin } = cote(tous, x1, g);
  return {
    gauche: g.marge(e),
    droite: fin,
    haut: 12,
    dessous: plusHaut(tous, g),
    poser: (b, x, yc) => {
      const y = b.bas + 2;
      const { xs } = cote(tous, x + x1, g);
      b.prendre(b.phase, x, y);
      b.poser(e, x, y);
      b.charges(un, xs.slice(0, un.length), yc, [x, y + 4], yc - 2);
      b.charges(deux, xs.slice(un.length), yc, [x + 4, y + 4], yc - 4);
    },
  };
}

function volet(e: ElementLibre, m: ElementLibre, terre: boolean, g: Gabarit): Poste {
  const dx = 9 + g.marge(m);
  return {
    gauche: g.marge(e),
    droite: dx + g.droite(m),
    haut: 12,
    dessous: g.dessous(m),
    poser: (b, x, yc) => {
      const y = b.bas + 2;
      for (const k of [0, 4]) b.prendre(b.phase, x + k, y);
      b.poser(e, x, y);
      b.poser(m, x + dx, yc);
      b.fil(b.phase, [x, y + 4], [x, yc - 2], [x + dx, yc - 2], [x + dx, yc]);
      b.fil(b.phase, [x + 4, y + 4], [x + 4, yc - 4], [x + dx + 2, yc - 4], [x + dx + 2, yc]);
      b.prendre(b.retour, x + dx + 4, yc);
      if (terre) b.prendre('PE', x + dx + 6, yc);
    },
  };
}

/** Boutons côte à côte, en parallèle ; `bobine` : télérupteur posé hors du coffret, son contact à côté. */
function boutons(liste: readonly ElementLibre[], rs: readonly Recepteur[], bobine: ElementLibre | null, g: Gabarit): Poste {
  const bx = [0];
  for (const e of liste.slice(1)) bx.push(bx.at(-1)! + 2 + g.marge(e));
  const dernier = bx.at(-1)!;
  const travail = bobine ? pose('contact-f', { bornes: '' }, '') : null;
  if (travail && bobine) travail.maitre = bobine.id;
  const xc = bobine ? dernier + 5 + Math.max(g.marge({ ...travail!, repere: bobine.repere }) + 3, g.marge(rs[0]!.e)) : dernier;
  const { fin } = cote(rs, xc, g);
  return {
    gauche: Math.max(g.marge(liste[0]!), bobine ? g.marge(bobine) - dernier : g.marge(rs[0]!.e) - dernier),
    droite: fin,
    haut: bobine ? 15 : 10,
    dessous: plusHaut(rs, g),
    poser: (b, x, yc) => {
      const y = b.bas + 2;
      liste.forEach((e, i) => {
        b.prendre(b.phase, x + bx[i]!, y);
        b.poser(e, x + bx[i]!, y);
        if (i < liste.length - 1) b.fil(b.phase, [x + bx[i]!, y + 4], [x + bx[i]!, y + 5]);
      });
      if (dernier) b.fil(b.phase, [x, y + 5], [x + dernier, y + 5]);
      const xs = cote(rs, x + xc, g).xs;
      if (!bobine) return b.charges(rs, xs, yc, [x + dernier, y + 4]);
      b.fil(b.phase, [x + dernier, y + 4], [x + dernier, y + 7]);
      b.poser(bobine, x + dernier, y + 7);
      b.prendre(b.retour, x + dernier + 3, y + 12, [x + dernier, y + 12], [x + dernier, y + 11]);
      b.prendre(b.phase, x + xc, y);
      b.poser(travail!, x + xc, y);
      b.charges(rs, xs, yc, [x + xc, y + 4]);
    },
  };
}

/** Ce qu'on ne raccorde pas : un cadre, pourquoi, et ce qu'il y a dedans. */
function cadre(noeuds: readonly Noeud[], raison: Raison | 'reseau', c: Contexte): Poste {
  const textesRaison: Record<Raison | 'reseau', string> = {
    domotique: t('Domotique : raccordement selon le module, voir le schéma unifilaire.'),
    montage: t('Montage pas dessiné ici : voir le schéma unifilaire.'),
    incomplet: t('Commande incomplète dans le schéma unifilaire.'),
    tension: t('Bobine en très basse tension : sa source n’est pas écrite dans le schéma unifilaire.'),
    phases: t('Circuit à plus de deux conducteurs : l’unifilaire ne dit pas sur quelle phase.'),
    reseau: t('Raccordement selon l’appareil : voir sa notice.'),
  };
  const noms = new Map<string, { nb: number; reperes: string[] }>();
  for (const n of noeuds) {
    const la = noms.get(nomElement(n)) ?? { nb: 0, reperes: [] };
    la.nb += Math.max(1, Number(completes(n).nombre ?? 1) || 1);
    if (c.repere(n)) la.reperes.push(c.repere(n));
    noms.set(nomElement(n), la);
  }
  const l = LARGEUR_BLOC * PAS;
  const lignes = [
    ...[...noms].flatMap(([nom, { nb, reperes }]) =>
      couperLignes(
        [nb > 1 ? `${nb} × ${nom}` : nom, reperes.length ? `(${reperes.join(', ')})` : ''].filter(Boolean).join(' '),
        l - 5,
        2,
      ).map((s) => ({ s, gras: true })),
    ),
    ...couperLignes(textesRaison[raison], l - 5, 1.9).map((s) => ({ s, gras: false })),
  ];
  const vues = lignes.length > 16 ? [...lignes.slice(0, 15), { s: '…', gras: false }] : lignes;
  const h = 3 + vues.length * 2.6;
  return {
    gauche: 0,
    droite: Math.ceil(h / PAS) + 1,
    haut: 2,
    dessous: LARGEUR_BLOC,
    poser: (b, ici, sous) => {
      const [x, yc] = [sous, ici];
      const y = yc * PAS;
      b.inscriptions.push(
        `<rect x="${x * PAS}" y="${y}" width="${l}" height="${h}" fill="none" stroke="#000" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>`,
        ...vues.map(({ s, gras }, i) => texteSvg(x * PAS + 2, y + 3.4 + i * 2.6, s, { taille: gras ? 2 : 1.9, gras })),
      );
    },
  };
}

// ----- Lecture d'un départ -----

/** Éléments au bout d'un câble de sonnerie, d'alarme ou de réseau. */
function enBasseTension(lignes: readonly Noeud[], faible: boolean): Set<string> {
  const r = new Set<string>();
  const voir = (n: Noeud, faible: boolean): void => {
    if (faible && n.type !== 'cable') r.add(n.id);
    const f = faible || (n.type === 'cable' && estPetitCable(String(n.proprietes.typeCable ?? '')));
    for (const e of n.enfants) voir(e, f);
  };
  for (const n of lignes) voir(n, faible);
  return r;
}

const suite = (n: Noeud): Noeud[] =>
  n.enfants.flatMap((e) => [...(e.type === 'cable' || e.type === 'texte-libre' ? [] : [e]), ...suite(e)]);

class Lecture {
  readonly dessines: string[] = [];
  readonly blocs: string[] = [];
  private readonly vus = new Set<string>();
  private readonly faibles: Set<string>;
  constructor(
    private readonly d: DepartDeCircuit,
    private readonly c: Contexte,
    private readonly g: Gabarit,
  ) {
    this.faibles = enBasseTension(d.lignes, d.faible);
  }

  private bloc(noeuds: readonly Noeud[], raison: Raison | 'reseau'): Poste[] {
    for (const n of noeuds) this.vus.add(n.id);
    this.blocs.push(...noeuds.map((n) => n.id));
    return noeuds.length ? [cadre(noeuds, raison, this.c)] : [];
  }

  /** Appareils au bout d'une commande ; null : l'un d'eux n'est pas sur le réseau. */
  private recepteurs(noeuds: readonly Noeud[], fils: readonly Fil[]): Recepteur[] | null {
    const r: Recepteur[] = [];
    const pris = new Set<string>();
    const ajouter = (n: Noeud): boolean => {
      if (pris.has(n.id)) return true;
      pris.add(n.id);
      if (this.faibles.has(n.id)) return false;
      const enfants = n.enfants.flatMap(function voir(e: Noeud): Noeud[] {
        return e.type === 'cable' ? e.enfants.flatMap(voir) : e.type === 'texte-libre' ? [] : [e];
      });
      // Une boîte n'est qu'un passage ; l'appareil branché sur une prise ne fait qu'un avec elle.
      if (n.type === 'boite' && enfants.length) return enfants.every(ajouter);
      const branches = estPriseDAppareil(n) ? enfants : [];
      const x = recepteur(n, fils, this.d.terre, this.c, branches);
      if (!x) return false;
      for (const e of branches) pris.add(e.id);
      r.push(x);
      return enfants.filter((e) => !this.vus.has(e.id)).every(ajouter);
    };
    return noeuds.every(ajouter) && r.length ? r : null;
  }

  private tenant(rs: readonly Recepteur[], faire: (rs: Recepteur[]) => Poste): Poste {
    let k = 1;
    let p = faire(regrouper(rs, k));
    while (p.gauche + p.droite > this.g.large && k < rs.length) p = faire(regrouper(rs, ++k));
    return p;
  }

  private barreau(b: Barreau, fils: readonly Fil[]): Poste[] {
    // Ce qui suit une prise commandée (une lampe) est commandé avec elle.
    const siens = elementsDe(b);
    const tous = [...new Map([...siens, ...siens.flatMap(suite)].map((n) => [n.id, n])).values()].filter((n) => !this.vus.has(n.id));
    if (b.genre === 'bloc') return this.bloc(tous, b.raison);
    if (fils.length !== 2) return this.bloc(tous, 'phases');
    const p = this.montage(b, fils);
    if (!p) return this.bloc(tous, tous.some((n) => SANS_RESEAU.has(n.type) || this.faibles.has(n.id)) ? 'reseau' : 'montage');
    for (const n of tous) {
      this.vus.add(n.id);
      this.dessines.push(n.id);
    }
    return [p];
  }

  private montage(b: Exclude<Barreau, { genre: 'bloc' }>, fils: readonly Fil[]): Poste | null {
    const { c } = this;
    const charges = (l: readonly { noeud: Noeud }[]) =>
      this.recepteurs(
        l.map((x) => x.noeud),
        fils,
      );
    if (b.genre === 'double') {
      const [un, deux] = b.charges.map(charges);
      const e = pose('interrupteur-double', undefined, c.repere(b.interrupteur));
      if (!un || !deux) return null;
      const p = double(e, un, deux, this.g);
      return p.gauche + p.droite > this.g.large ? null : p;
    }
    if (b.genre === 'volet') {
      const m = this.recepteurs([b.moteur.noeud], fils)?.[0];
      if (!m) return null;
      const p = { un: t('Montée'), deux: t('Descente'), bornes: '', bornes2: '' };
      const { bornes: _b, ...q } = m.e.p ?? {};
      return volet(
        pose('commutateur-3', p, c.repere(b.interrupteur)),
        { ...pose('moteur-volet', q, m.e.repere ?? ''), id: m.e.id },
        this.d.terre,
        this.g,
      );
    }
    const rs = charges(b.charges);
    if (!rs) return null;
    if (b.genre === 'va-et-vient') return this.tenant(rs, (r) => vaEtVient(b.interrupteurs, r, c, this.g));
    if (b.genre === 'bipolaire') {
      const e = pose('interrupteur', { poles: 2, neutre: fils.includes('N') }, c.repere(b.interrupteur));
      return this.tenant(rs, (r) => bipolaire(e, r, this.g));
    }
    if (b.genre === 'serie') {
      const es = b.contacts.map((n) => contact(n, c));
      return es.every((e) => e !== null) ? this.tenant(rs, (r) => enSerie(es, r, this.g)) : null;
    }
    const bps = b.boutons.map((n) => pose('poussoir-f', { bornes: '' }, c.repere(n)));
    if (b.genre === 'boutons') return this.tenant(rs, (r) => boutons(bps, r, null, this.g));
    if (completes(b.relais).type !== 'telerupteur') return null;
    const bobine = pose('telerupteur', undefined, c.repere(b.relais));
    return this.tenant(rs, (r) => boutons(bps, r, bobine, this.g));
  }

  /** Un appareil alimenté directement, et ce qui le suit. */
  private direct(n: Noeud, fils: readonly Fil[]): Poste[] {
    if (n.type === 'texte-libre' || this.vus.has(n.id)) return [];
    if (n.type === 'cable') return n.enfants.flatMap((e) => this.direct(e, fils));
    this.vus.add(n.id);
    if (AVEC_LEUR_SUITE.has(n.type) || this.faibles.has(n.id)) {
      const tout = [n, ...suite(n)].filter((x) => x === n || !this.vus.has(x.id));
      return this.bloc(tout, 'reseau');
    }
    const apres = () => n.enfants.flatMap((e) => this.direct(e, fils));
    if (n.type === 'boite' && suite(n).length) {
      this.dessines.push(n.id);
      return apres();
    }
    const branches = estPriseDAppareil(n) ? suite(n).filter((x) => !this.vus.has(x.id)) : [];
    const r = recepteur(n, fils, this.d.terre, this.c, branches);
    if (!r) return [...this.bloc([n], SANS_RESEAU.has(n.type) ? 'reseau' : 'phases'), ...apres()];
    for (const x of r.noeuds) this.vus.add(x.id);
    this.dessines.push(...r.noeuds.map((x) => x.id));
    return [seul(r, this.g), ...apres()];
  }

  /** Les morceaux de chaque sortie du départ. */
  lire(): { sortie: DepartDeCircuit['sorties'][number]; postes: Poste[] }[] {
    const { d, c } = this;
    const lus = d.lignes.flatMap(barreaux);
    const deSortie = new Map<Barreau, number>();
    for (const b of lus) {
      const ids = new Set(elementsDe(b).map((n) => n.id));
      const i = d.sorties.findIndex((s) => s.contact && ids.has(s.contact.id));
      if (i >= 0) deSortie.set(b, i);
    }
    const r = d.sorties.map((sortie, i) => {
      const postes: Poste[] = [];
      for (const b of lus) {
        if ((deSortie.get(b) ?? 0) !== i || deSortie.has(b) !== !!sortie.contact) continue;
        const faits = elementsDe(b).filter((n) => c.commandes.has(n.id));
        for (const n of faits) this.vus.add(n.id);
        if (!deSortie.has(b)) {
          // Déjà sur la feuille « Commande » : ici, seulement ce qui n'y est pas.
          if (faits.length)
            postes.push(
              ...this.bloc(
                elementsDe(b).filter((n) => !this.vus.has(n.id)),
                'montage',
              ),
            );
          else postes.push(...this.barreau(b, sortie.fils));
          continue;
        }
        const contacts = b.genre === 'serie' ? b.contacts : [];
        const dedans = contacts.findIndex((n) => n.id === sortie.contact!.id);
        for (const n of [...contacts.slice(0, dedans + 1), sortie.contact!]) this.vus.add(n.id);
        const reste = contacts.slice(dedans + 1);
        if (b.genre !== 'serie' && b.genre !== 'relais') continue;
        for (const n of elementsDe(b)) if (b.genre === 'relais' && b.boutons.includes(n)) this.vus.add(n.id);
        if (reste.length) postes.push(...this.barreau({ genre: 'serie', contacts: reste, charges: b.charges }, sortie.fils));
        else for (const x of b.charges) postes.push(...this.direct(x.noeud, sortie.fils));
      }
      return { sortie, postes };
    });
    // Tout le reste est alimenté directement : prises, appareils, lampes sans interrupteur.
    const sans = r.find((x) => !x.sortie.contact);
    if (sans) sans.postes.unshift(...d.lignes.flatMap((n) => this.direct(n, sans.sortie.fils)));
    return r.filter((x) => x.postes.length);
  }
}

// ----- Couché : la vue d'ensemble -----

/** Même espace entre deux fils que sous un disjoncteur (4,5 mm). */
export const ECHELLE_COUCHE = 0.9;

export interface CircuitCouche {
  /** Dessin en mm, le premier conducteur en x = 0, qui commence en y = 0. */
  svg: string;
  largeur: number;
  hauteur: number;
  /** Entre deux conducteurs (mm) ; plus petit que sous un disjoncteur : dessin réduit pour tenir sur la feuille. */
  pas: number;
  /** Le même, debout et avec ses barres nommées : sert à suivre chaque fil. */
  feuille: FeuilleCircuits;
}

/** Lignes et colonnes échangées : un quart de tour et un miroir. */
function retourner(e: ElementLibre): ElementLibre {
  const { rot, miroir, ...nu } = e;
  const tour = (630 - (rot ?? 0)) % 360;
  return { ...nu, x: e.y, y: e.x, ...(tour ? { rot: tour as ElementLibre['rot'] } : {}), ...(miroir ? {} : { miroir: true }) };
}

const TEXTES_ECRITS = ['nom', 'puissance', 'cable', 'texte'];

/** Un appareil couché : ses textes à droite, ou au-dessus d'un contact. */
function coucher(e: ElementLibre, repere: string | undefined, noms: readonly [string, string] | undefined): string {
  const p = Object.fromEntries(Object.entries(e.p ?? {}).filter(([k]) => !TEXTES_ECRITS.includes(k)));
  const { maitre: _m, repere: _r, ...nu } = e;
  let svg = elementSvg(VIDE, { ...nu, p: e.type === 'appareil' ? { ...p, titre: ' ' } : p });
  if (noms) svg = svg.replace(/>(L|N)<\/text>/g, (_, k: string) => `>${noms[k === 'L' ? 0 : 1]}</text>`);
  // `texteSvg` échappe les signes spéciaux : on compare ce qui est écrit.
  for (const mot of dedans(e)) svg = svg.replace(new RegExp(`<text[^>]*>${mot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</text>`), '');
  const b = boiteDe(e);
  const lignes = [...(repere ? [{ s: repere, gras: true }] : []), ...textesCouches(e).map((s) => ({ s, gras: false }))];
  const seul = estRecepteur(e);
  const y = seul ? b.y + b.h / 2 - ((lignes.length - 1) * LIGNE) / 2 + 0.9 : b.y - 0.9 - (lignes.length - 1) * LIGNE;
  return (
    svg +
    lignes
      .map((l, i) =>
        texteSvg(seul ? b.x + b.l + 1 : b.x + b.l / 2, y + i * LIGNE, l.s, {
          taille: l.gras ? 2.5 : 2,
          gras: l.gras,
          ancre: seul ? 'start' : 'middle',
        }),
      )
      .join('')
  );
}

const haut = (l: readonly Poste[]): number => l.reduce((s, p) => s + p.gauche + p.droite + 1, 0);

/** Postes l'un sous l'autre, tant que la colonne a la place ; un poste plus haut qu'elle est seul dans la sienne. */
function colonnesDe(postes: readonly Poste[], large: number): Poste[][] {
  const l: Poste[][] = [];
  let x = 0;
  for (const p of postes) {
    const pris = p.gauche + p.droite + 1;
    if (!l.length || x + pris > large) {
      l.push([]);
      x = 0;
    }
    l.at(-1)!.push(p);
    x += pris;
  }
  return l;
}

/** Hauteur des petites barres qui portent les colonnes d'un circuit trop long pour la feuille (mm). */
export const ENTRE_PETITES = 2.2;
export const hauteurPetites = (nb: number): number => 3.5 + ENTRE_PETITES * nb;

/**
 * Les appareils d'un départ le long de son câble, l'un sous l'autre ; `rangs` : ses conducteurs, de gauche à droite.
 * `hauteur` : place sous le câble (mm) ; ce qui n'y tient pas va dans une colonne à côté.
 */
export function circuitsCouches(
  d: DepartDeCircuit,
  c: Contexte,
  rangs: (cle: string) => readonly Fil[],
  sansCouleurs: boolean,
  hauteur = Infinity,
): { sorties: Map<string, CircuitCouche[]>; dessines: string[]; blocs: string[] } {
  const enPas = (mm: number) => Math.floor(mm / (PAS * ECHELLE_COUCHE));
  const petites = hauteurPetites(Math.max(...d.sorties.map((s) => s.fils.length)) + (d.terre ? 1 : 0));
  const lecture = new Lecture(d, c, { ...COUCHE, large: enPas(hauteur - petites) });
  const sorties = new Map<string, CircuitCouche[]>();
  const dessiner = (sortie: DepartDeCircuit['sorties'][number], postes: readonly Poste[], max: number): CircuitCouche => {
    const b = new Bande(sortie.fils, d.terre, 0, 0, [...rangs(sortie.cle), 'PE']);
    let [x, large] = [0, 0];
    for (const p of postes) {
      const y = b.bas + p.haut;
      p.poser(b, x + p.gauche, y);
      x += p.gauche + p.droite + 1;
      large = Math.max(large, y + p.dessous);
    }
    b.finir();
    const phases = new Map<string, readonly [string, string]>();
    const [l, n] = sortie.fils;
    if (l && n && !sortie.fils.includes('N')) for (const e of b.elements) phases.set(e.id, [l, n]);
    const feuille: FeuilleLibre = { id: nouvelId(), titre: '', elements: b.elements, fils: b.fils, notes: [] };
    const vue: FeuilleLibre = {
      ...feuille,
      elements: b.elements.filter((e) => e.type !== 'potentiel').map(retourner),
      fils: b.fils.map((f) => ({ ...f, points: f.points.map(([a, z]): PointLibre => [z, a]) })),
    };
    const reperes = new Map(vue.elements.map((e) => [e.id, e.repere]));
    const m: MultiLibre = { feuilles: [vue], ...(sansCouleurs ? { sansCouleurs: true } : {}) };
    const corps =
      filsSvg(m, vue, reseauDe([vue])) +
      vue.elements.map((e) => coucher(e, e.repere ?? reperes.get(e.maitre ?? ''), phases.get(e.id))).join('') +
      b.inscriptions.join('');
    const echelle = Math.min(ECHELLE_COUCHE, max / (x * PAS));
    return {
      svg: `<g transform="scale(${echelle})">${corps}</g>`,
      largeur: large * PAS * echelle,
      hauteur: x * PAS * echelle,
      pas: 2 * PAS * echelle,
      feuille: { feuille, phases },
    };
  };
  for (const { sortie, postes } of lecture.lire()) {
    const toutes = colonnesDe(postes, enPas(hauteur));
    const seule = toutes.length === 1 && haut(toutes[0]!) <= enPas(hauteur);
    const colonnes = seule ? toutes : colonnesDe(postes, enPas(hauteur - petites));
    sorties.set(
      sortie.cle,
      colonnes.map((l) => dessiner(sortie, l, seule ? hauteur : hauteur - petites)),
    );
  }
  return { sorties, dessines: lecture.dessines, blocs: lecture.blocs };
}
