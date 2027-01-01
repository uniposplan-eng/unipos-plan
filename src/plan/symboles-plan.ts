// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Symboles du schéma posés sur le plan de position : lesquels peuvent l'être (et combien de
// fois), où ils en sont, leur dessin (même dessin que dans le schéma, entrée en (0, 0)) et
// leur repère (lettre du circuit + numéro du point, ex. « A3 »).
//
// Tous les symboles s'accrochent au mur quand on les pose près de lui, et tournent avec lui : les
// muraux (prises, interrupteurs, appliques…) par leur point d'entrée, les autres par leur côté
// d'entrée ; loin d'un mur, ces derniers sont centrés sur le point cliqué.

import { parcourir } from '../modele/arbre';
import { nouvelId } from '../modele/document';
import { estBoiteDAppareil, estPriseDAppareil, nomLiaisonEquipotentielle, typeElement } from '../modele/elements';
import type { Repere } from '../modele/numerotation';
import type { ElementPlan, PagePlan, Plan, Point, SymbolePlace } from '../modele/plan';
import type { Noeud } from '../modele/types';
import { adressesDe, dessinerNoeud, fonctionDomotique, sansAmenee, type SymboleCalcule } from '../schema/disposition';
import { MILIEU_LETTRES } from '../symboles/constantes';
import { Crayon } from '../symboles/crayon';
import { boiteEnglobante, transformerDessin, transformerPrimitive } from '../symboles/geometrie';
import { dessinVersGroupeSvg } from '../symboles/rendu-svg';
import type { Primitive } from '../symboles/types';
import {
  ajouter,
  dansPolygone,
  direction,
  distance,
  distanceElement,
  fois,
  gauche,
  murProche,
  projeterSurSegment,
  tourner,
  type Mur,
} from './geometrie';
import { echapper, echelleSymboles } from './rendu';
import { numerosCommandes } from './relier-commande';
import { t } from '../langues';

/** Symboles qui s'accrochent au mur (le point lumineux aussi quand c'est une applique). */
export const MURAUX: ReadonlySet<string> = new Set([
  'prise',
  'prise-data',
  'interrupteur',
  'bouton-poussoir',
  'source-sonore',
  'parlophone',
  'gache',
  'serrure',
  'contact-securite',
  'ecran-tactile',
  'borne-recharge',
  'horloge',
  'camera',
  'microphone',
  'haut-parleur',
]);

/** Éléments de colonne qui ont pourtant leur place sur le plan (emplacement du tableau…). */
const HORS_LIGNE: ReadonlySet<string> = new Set(['tableau', 'terre', 'compteur']);
/**
 * Onduleur et panneaux photovoltaïques : sans numéro de point, mais posés sur le plan dans leur circuit
 * (16/12/2026) : le câble du coffret à l'onduleur, puis celui des panneaux, est alors mesuré pour le métré.
 */
const PHOTOVOLTAIQUE: ReadonlySet<string> = new Set(['onduleur', 'panneau-solaire']);
/** Jamais sur le plan (comme dans Trikker, les câbles n'y apparaissent pas). */
const JAMAIS: ReadonlySet<string> = new Set(['origine', 'cable', 'texte-libre', 'borne', 'jeu-de-barres', 'bornier']);

/**
 * Protections, toujours dans le coffret : jamais à poser sur le plan, même quand le schéma leur
 * donne un numéro (disjoncteur placé derrière un différentiel qui alimente aussi des points sans
 * disjoncteur : le plan proposait de poser ce disjoncteur dans une pièce, signalé par
 * l'utilisateur le 13/11/2026).
 */
const PROTECTIONS: ReadonlySet<string> = new Set([
  'disjoncteur',
  'differentiel',
  'fusible',
  'sectionneur-fusible',
  'protection',
  'parafoudre',
]);

/**
 * Appareils du coffret, jamais sur le plan (demande de l'utilisateur du 28/10/2026) : module
 * domotique, télérupteurs, contacteurs, relais, minuteries… Seuls ceux qui sont dans les pièces
 * restent (thermostat, interrupteur crépusculaire).
 */
export function dansLeCoffret(n: Noeud): boolean {
  if (n.type === 'module' || PROTECTIONS.has(n.type)) return true;
  return n.type === 'relais' && n.proprietes.type !== 'thermostat' && n.proprietes.type !== 'crepusculaire';
}

export interface Placable {
  noeud: Noeud;
  /** Lettre du circuit (vide pour le tableau, le compteur, la terre et les symboles libres). */
  circuit: string;
  numero?: number;
  /** Point d'une domotique pas encore relié : « ? » au lieu du numéro (24/11/2026). */
  aRelier?: boolean;
  /** Nombre de fois qu'il faut le poser (« Nombre de luminaires » d'un point lumineux). */
  nombre: number;
  mural: boolean;
  libre: boolean;
  /** Bouton à plusieurs touches (plusieurs adresses) : repères de tous les points qu'il commande. */
  commandes?: Repere[];
  /** Symbole libre d'une domotique en préparation : ce qu'il sera dans le schéma préparé. */
  prevu?: Placable;
  /** Symbole pas encore dans le schéma, relié à d'autres : le numéro de leur commande (« ?3 », sa couleur). */
  commande?: number;
  /** Tableau alimenté depuis un autre tableau (tableau divisionnaire), pas le TGBT. */
  divisionnaire?: boolean;
}

export function estMural(n: Noeud): boolean {
  return MURAUX.has(n.type) || (n.type === 'point-lumineux' && n.proprietes.applique === true);
}

function nombreDe(n: Noeud): number {
  const v = Number(n.proprietes.nombre);
  return n.type === 'point-lumineux' && Number.isFinite(v) ? Math.max(1, Math.round(v)) : 1;
}

/** Tout ce qui peut être posé sur le plan, dans l'ordre du schéma, puis les symboles libres. */
export function placables(
  racine: Noeud,
  libres: readonly Noeud[],
  reperes: ReadonlyMap<string, Repere>,
  /** Domotique en préparation (plan/domotique-plan.ts, reperesPrevus). */
  prevus?: ReadonlyMap<string, Placable>,
): Placable[] {
  const liste: Placable[] = [];
  // Un appareil branché sur sa prise, ou raccordé à sa boîte (cordon), est posé avec elle : un seul
  // symbole sur le plan (boîte : demande de l'utilisateur du 23/10/2026).
  const branches = new Set<Noeud>();
  parcourir(racine, (n) => {
    if (estPriseDAppareil(n) || estBoiteDAppareil(n)) branches.add(n.enfants[0]!);
  });
  // Tableau derrière un autre tableau : tableau divisionnaire ; sinon, le TGBT (sa demande du 17/12/2026).
  const divisionnaires = new Set<string>();
  const marquer = (n: Noeud, sousTableau: boolean) => {
    if (sousTableau && n.type === 'tableau') divisionnaires.add(n.id);
    n.enfants.forEach((e) => marquer(e, sousTableau || n.type === 'tableau'));
  };
  marquer(racine, false);
  // Commande domotique reliée par une adresse (bouton-poussoir sur le bus…) : sur le plan, elle porte
  // le repère du point qu'elle commande, comme un interrupteur (RGIE Livre 1, 3.1.2.1 : « chaque
  // unité de commande [est identifiée] par la lettre du circuit […] et le numéro d'ordre du point
  // lumineux ou de l'appareil qu'il commande »). Plusieurs points sur une adresse : le premier.
  // Bouton à plusieurs touches (une adresse par touche) : les repères de toutes ses touches.
  const commandes = new Map<string, Repere>();
  const cle = (x: Repere) => `${x.circuit}${x.numero}`;
  const avant = (x: Repere, y: Repere) => cle(x).localeCompare(cle(y), 'fr', { numeric: true }) < 0;
  // Contact seul d'un relais ou d'un contacteur (commande sur un autre disjoncteur) : il n'a pas de
  // numéro, ce qu'il commande est le premier point numéroté qu'il alimente (thermostat → contact
  // KA1 → chaudière J1 : le thermostat porte J1 sur le plan).
  const premierNumerote = (n: Noeud): Repere | undefined => {
    let t: Repere | undefined;
    parcourir(n, (x) => {
      const r = reperes.get(x.id);
      if (!t && r?.numero !== undefined && r.circuit) t = r;
    });
    return t;
  };
  parcourir(racine, (n) => {
    const propre = reperes.get(n.id);
    const r = propre?.numero === undefined && n.proprietes.partie === 'contact' ? premierNumerote(n) : propre;
    if (fonctionDomotique(n) !== 'sortie' || r?.numero === undefined || !r.circuit) return;
    for (const a of adressesDe(n)) {
      const deja = commandes.get(a);
      if (!deja || avant(r, deja)) commandes.set(a, r);
    }
  });
  parcourir(racine, (n) => {
    if (JAMAIS.has(n.type) || dansLeCoffret(n) || branches.has(n) || !typeElement(n.type)) return;
    const vers =
      fonctionDomotique(n) === 'entree'
        ? [
            ...new Map(
              adressesDe(n)
                .flatMap((a) => (commandes.has(a) ? [commandes.get(a)!] : []))
                .map((x) => [cle(x), x]),
            ).values(),
          ].sort((x, y) => (avant(x, y) ? -1 : avant(y, x) ? 1 : 0))
        : [];
    const r = vers[0] ?? reperes.get(n.id);
    const pv = PHOTOVOLTAIQUE.has(n.type);
    if (r?.numero === undefined && !r?.aRelier && !HORS_LIGNE.has(n.type) && !pv) return;
    liste.push({
      noeud: n,
      circuit: r?.numero !== undefined || r?.aRelier || pv ? (r?.circuit ?? '') : '',
      numero: r?.numero,
      ...(r?.aRelier ? { aRelier: true } : {}),
      nombre: nombreDe(n),
      mural: estMural(n),
      libre: false,
      ...(vers.length > 1 ? { commandes: vers } : {}),
      ...(divisionnaires.has(n.id) ? { divisionnaire: true } : {}),
    });
  });
  const reliees = numerosCommandes(libres);
  for (const n of libres) {
    const prevu = prevus?.get(n.id);
    const commande = prevu ? undefined : reliees.get(n.id);
    if (typeElement(n.type))
      liste.push({
        noeud: n,
        circuit: '',
        nombre: 1,
        mural: estMural(n),
        libre: true,
        ...(prevu ? { prevu } : {}),
        ...(commande ? { commande } : {}),
      });
  }
  return liste;
}

export interface EtatPlacements {
  /** Poses à dessiner (une pose en trop, après une baisse du nombre, est ignorée). */
  valides: Set<string>;
  /** Nombre de poses de chaque nœud, toutes pages confondues. */
  poses: Map<string, number>;
}

export function etatPlacements(plan: Plan, index: ReadonlyMap<string, Placable>): EtatPlacements {
  const valides = new Set<string>();
  const poses = new Map<string, number>();
  for (const page of plan.pages) {
    for (const s of page.symboles) {
      const p = index.get(s.noeudId);
      const deja = poses.get(s.noeudId) ?? 0;
      if (!p || deja >= p.nombre) continue;
      poses.set(s.noeudId, deja + 1);
      valides.add(s.id);
    }
  }
  return { valides, poses };
}

export const restant = (p: Placable, e: EtatPlacements) => p.nombre - (e.poses.get(p.noeud.id) ?? 0);

/**
 * Nom écrit DANS le rectangle d'un coffret sur le plan (sa demande du 22/12/2026 : plus à côté) :
 * « TGBT », ou « TD » et sa marque (« TD2 ») pour un tableau divisionnaire. « Autre coffret », absent
 * du schéma : le nom choisi dans le panneau, sinon rien (le programme n'invente pas ce qu'il est).
 */
export function nomDansLeCoffret(p: Placable): string {
  if (p.libre) {
    const nom = String(p.noeud.proprietes.nomCoffret ?? '').trim();
    return nom || (marqueDuTableau(p.noeud) ? `${t('TD')}${marqueDuTableau(p.noeud)}` : '');
  }
  if (!p.divisionnaire) return t('TGBT');
  return `${t('TD')}${marqueDuTableau(p.noeud)}`;
}

const marqueDuTableau = (n: Noeud) =>
  String(n.proprietes.marque ?? '')
    .trim()
    .replace(/\/$/, '');

/** Nom d'un coffret dans le panneau : « TGBT » ou « Tableau divisionnaire TD2 ». */
export function nomDuTableau(n: Noeud, divisionnaire: boolean): string {
  if (!divisionnaire) return t('TGBT');
  const marque = marqueDuTableau(n);
  return marque ? t('Tableau divisionnaire {td}', { td: `TD${marque}` }) : t('Tableau divisionnaire');
}

/** Repère écrit à côté du symbole, selon les cases « Lettrer » et « Numéroter » de la page. */
export function repereTexte(p: Placable, page: Pick<PagePlan, 'lettrer' | 'numeroter'>): string {
  if (p.libre && p.prevu) return repereTexte(p.prevu, page);
  // Liaison équipotentielle : le nom de l'élément relié, placé comme un repère (sans « / », qui couperait en deux lignes).
  if (p.libre && p.noeud.type === 'liaison-equipotentielle') return nomLiaisonEquipotentielle(p.noeud.proprietes).replace(/\//g, '-');
  // Piquet de terre posé en plus : son nom, plus lisible que les trois traits seuls (point 21 du
  // 15/12/2026). La prise de terre du schéma, souvent collée au coffret dans un coin, reste sans nom
  // (pas de place sans toucher un mur ; la légende la nomme).
  if (p.libre && p.noeud.type === 'terre') return t('Piquet');
  if (p.libre) return p.noeud.proprietes.aRaccorder === true ? `?${p.commande ?? ''}` : '';
  // Coffret : « TGBT » pour le principal, « Tableau divisionnaire » (et sa marque, « TD2 ») pour les
  // autres, plus professionnel que rien du tout (sa demande du 17/12/2026).
  if (p.noeud.type === 'tableau') return nomDuTableau(p.noeud, p.divisionnaire === true);
  if (p.commandes) return listeReperes(p.commandes, page);
  if (p.aRelier) return '?';
  return `${page.lettrer ? p.circuit : ''}${page.numeroter && p.numero !== undefined ? p.numero : ''}`;
}

/**
 * Repères des points commandés par un bouton à plusieurs touches, déjà triés : « C2, C6 » ; trois
 * numéros qui se suivent ou plus dans un même circuit sont resserrés (« C2 à C5 »).
 */
function listeReperes(liste: readonly Repere[], page: Pick<PagePlan, 'lettrer' | 'numeroter'>): string {
  // Tous dans un même tableau divisionnaire : « TD2/K4, K5 » (le dessin met « TD2 » dessous).
  const tableaux = new Set(liste.map((r) => (r.circuit ?? '').slice(0, Math.max(0, (r.circuit ?? '').lastIndexOf('/')))));
  const td = page.lettrer && tableaux.size === 1 ? [...tableaux][0]! : '';
  const lettre = (r: Repere) => (td ? (r.circuit ?? '').slice(td.length + 1) : (r.circuit ?? ''));
  const ecrire = (r: Repere, n?: number) => `${page.lettrer ? lettre(r) : ''}${page.numeroter && n !== undefined ? n : ''}`;
  const morceaux: string[] = [];
  for (let i = 0; i < liste.length;) {
    let j = i;
    while (j + 1 < liste.length && liste[j + 1]!.circuit === liste[i]!.circuit && liste[j + 1]!.numero === liste[j]!.numero! + 1) j++;
    if (page.numeroter && j - i >= 2)
      morceaux.push(t('{v1} à {v2}', { v1: ecrire(liste[i]!, liste[i]!.numero), v2: ecrire(liste[j]!, liste[j]!.numero) }));
    else for (let k = i; k <= j; k++) morceaux.push(ecrire(liste[k]!, liste[k]!.numero));
    i = j + 1;
  }
  const texte = [...new Set(morceaux.filter((m) => m !== ''))].join(', ');
  return td && texte ? `${td}/${texte}` : texte;
}

/** Circuits dans l'ordre du schéma, avec leurs symboles à poser. */
export interface CircuitPlan {
  lettre: string;
  /** Nom du circuit donné sur le schéma (ex. « Prises chambre »), s'il y en a un. */
  nom?: string;
  elements: Placable[];
}

/** Lettre et nom d'un circuit, pour les bulles et les titres (ex. « Circuit A – Prises chambre »). */
export function titreCircuit(c: CircuitPlan): string {
  if (!c.lettre) return t('Tableau, compteur et terre');
  return c.nom ? t('Circuit {lettre} – {nom}', { lettre: c.lettre, nom: c.nom }) : t('Circuit {lettre}', { lettre: c.lettre });
}

export function circuitsPlan(liste: readonly Placable[], racine?: Noeud, reperes?: ReadonlyMap<string, Repere>): CircuitPlan[] {
  // Nom de chaque circuit : celui de l'élément qui porte la lettre (disjoncteur…).
  const noms = new Map<string, string>();
  if (racine && reperes)
    parcourir(racine, (n) => {
      const r = reperes.get(n.id);
      const nom = String(n.proprietes.nomCircuit ?? '').trim();
      if (r?.porteLettre && r.circuit && nom && !noms.has(r.circuit)) noms.set(r.circuit, nom);
    });
  const circuits: CircuitPlan[] = [];
  for (const p of liste) {
    if (p.libre) continue;
    let c = circuits.find((x) => x.lettre === p.circuit);
    if (!c) {
      const nom = noms.get(p.circuit);
      circuits.push((c = { lettre: p.circuit, ...(nom && { nom }), elements: [] }));
    }
    c.elements.push(p);
  }
  // Le tableau, le compteur et la terre (sans lettre) passent en premier.
  return circuits.sort((a, b) => (a.lettre === '' ? -1 : b.lettre === '' ? 1 : 0));
}

// ----- Dessin -----------------------------------------------------------------------------------

/**
 * Taille des symboles : mm réels par mm de dessin du symbole (5 mm sur une feuille A4 = taille du
 * schéma). Fixe en vrai : imprimés en A3, les symboles grandissent avec le plan.
 */
export function facteurSymboles(page: PagePlan): number {
  return (echelleSymboles(page) * page.echelle.hauteurSymboles) / 5;
}

const TAILLE_REPERE = 2.1;
const ECART_REPERE = 0.8;

type TextePrimitive = Extract<Primitive, { type: 'texte' }>;

interface DessinLocal {
  svg: string;
  /** Dessin sans ses textes : sur le plan, les textes sont redressés à part (toujours lisibles). */
  svgSansTextes: string;
  textes: TextePrimitive[];
  /** Petits dessins qui restent droits (flamme, éclair, horloge) : centre (mm du symbole) et dessin. */
  droits: { cx: number; cy: number; svg: string }[];
  /** Points pris le long des traits (mm du symbole, avant décalage) : écart de la lettre d'un interrupteur. */
  traits: Point[];
  /** Dessin fermé par quatre côtés droits (coffret, centrale, appareil…) : contre un mur, on n'y voit plus le quatrième. */
  carre: boolean;
  /** Boîte du dessin (mm du symbole), après recentrage (non mural) ou recul devant le mur (mural). */
  x: number;
  y: number;
  l: number;
  h: number;
  /** Décalage appliqué au dessin brut (recentrage). */
  dx: number;
  dy: number;
  /** Rond d'un interrupteur (mm du symbole, après décalage) : les blocs se serrent sur lui. */
  rond?: { cx: number; cy: number; r: number };
}

/** Dessins déjà calculés (un nœud ne change jamais : une modification en crée un nouveau). */
const caches = { mural: new WeakMap<Noeud, DessinLocal | null>(), centre: new WeakMap<Noeud, DessinLocal | null>() };

/** Prise (ou boîte) + cordon ondulé + appareil raccordé, en un seul dessin (comme sur le schéma). */
function avecAppareil(prise: SymboleCalcule, appareil: Noeud): SymboleCalcule {
  const a = dessinerNoeud(appareil, 'gauche');
  if (!a) return prise;
  const y = prise.sortie[1];
  const x0 = Math.max(prise.sortie[0], prise.boite.x + prise.boite.l);
  // Le boîtier de l'appareil suit directement l'ondulation (sans son fil d'amenée). Sur le plan, le
  // tout reste compact (demande de l'utilisateur du 23/10/2026 : trop grand, risque de confusion
  // avec les symboles voisins) : cordon court et appareil aux 7/10 de sa taille.
  const x1 = x0 + 2.6;
  const cordon = new Crayon()
    .ligne(x0, y, x0 + 0.3, y)
    .tilde(x0 + 1.3, y, 2, 0.7)
    .ligne(x0 + 2.3, y, x1, y)
    .dessin();
  const { dessin, amenee } = sansAmenee(a.dessin);
  const e = 0.7;
  const pa = transformerDessin(dessin, { echelle: e, dx: x1 - e * (amenee + a.entree[0]), dy: y - e * a.entree[1] });
  return {
    ...prise,
    dessin: { primitives: [...prise.dessin.primitives, ...cordon.primitives, ...pa.primitives], connexions: prise.dessin.connexions },
  };
}

/**
 * Interrupteur sur le plan : manettes tournées de 30° vers la pièce (au lieu de longer le mur), pour
 * qu'il soit étroit et que plusieurs se serrent côte à côte, puis retournées le long du mur pour
 * pencher comme dans Trikker (« / » quand le mur est en bas). Le schéma garde le dessin officiel.
 * Permutateur : ses deux leviers forment un X centré sur le rond (comme Trikker), chacun tourné de
 * 30° de son côté, au lieu d'un levier couché le long du mur.
 */
function rondInterrupteur(primitives: readonly Primitive[]): Extract<Primitive, { type: 'cercle' }> | undefined {
  const ronds = primitives.filter((p): p is Extract<Primitive, { type: 'cercle' }> => p.type === 'cercle');
  const levierSur = (r: Extract<Primitive, { type: 'cercle' }>) =>
    primitives.some(
      (p) =>
        p.type === 'ligne' &&
        Math.hypot(p.x2 - p.x1, p.y2 - p.y1) > 2 &&
        (Math.abs(Math.hypot(p.x1 - r.cx, p.y1 - r.cy) - r.r) < 0.05 || Math.abs(Math.hypot(p.x2 - r.cx, p.y2 - r.cy) - r.r) < 0.05),
    );
  return ronds.find(levierSur) ?? ronds[ronds.length - 1];
}

function manettesVersLaPiece(s: SymboleCalcule, permutateur: boolean, telQuel = false): SymboleCalcule {
  // Le rond de l'interrupteur, pas celui de sa lampe de signalisation (dessinée avant lui, à gauche).
  const rond = rondInterrupteur(s.dessin.primitives);
  if (!rond) return s;
  // Rotation autour du centre du rond : tourner autour de l'origine, puis recaler le centre.
  const tour = (deg: number) => {
    const r = (deg * Math.PI) / 180;
    return {
      rotation: deg,
      dx: rond.cx - (rond.cx * Math.cos(r) - rond.cy * Math.sin(r)),
      dy: rond.cy - (rond.cx * Math.sin(r) + rond.cy * Math.cos(r)),
    };
  };
  // Petites lettres (« h » hermétique, « t » de l'ouverture retardée) : elles suivent le bout de leur
  // levier, mais restent droites (centre déplacé comme le levier ; demande de l'utilisateur du
  // 20/11/2026 : le « h » restait en haut à droite du rond, loin du levier tourné vers la pièce).
  const texteSuivant = (p: TextePrimitive, deplacer: (q: Primitive) => Primitive): TextePrimitive => {
    const b = boiteEnglobante({ primitives: [p], connexions: [] });
    const cx = b.x + b.l / 2;
    const cy = b.y + b.h / 2;
    const q = deplacer({ type: 'ligne', x1: cx, y1: cy, x2: cx, y2: cy });
    return q.type === 'ligne' ? { ...p, x: q.x1, y: q.y1, ancre: 'milieu', base: 'milieu' } : p;
  };
  // Interrupteur pour volets : le dessin du schéma tel quel (levier qui monte vers la droite, barre
  // vers le bas, flèches droites à côté), seulement tourné d'un quart de tour pour que le bas du rond
  // touche le mur : mur en bas, il se lit comme sur le schéma (demande de l'utilisateur du 23/10/2026 :
  // penché de 30° et retourné comme les autres interrupteurs, il ne ressemblait plus au schéma).
  if (telQuel) {
    const quart = tour(90);
    return {
      ...s,
      dessin: {
        ...s.dessin,
        primitives: s.dessin.primitives.map((p) =>
          p.type === 'texte' ? texteSuivant(p, (q) => transformerPrimitive(q, quart)) : transformerPrimitive(p, quart),
        ),
      },
    };
  }
  // Retournement haut/bas autour du rond (miroir gauche/droite puis demi-tour).
  const retourner = { miroir: true, rotation: 180, dy: 2 * rond.cy };
  // Crochets (petites barres au bout des leviers) : retournés de l'autre côté de leur levier.
  // Permutateur : vers l'extérieur du X. Autres interrupteurs : le retournement haut/bas du dessin
  // les mettait du mauvais côté ; ainsi ils restent comme dans le RGIE (tableau 2.23 E : levier qui
  // monte vers la droite, petite barre vers le bas ; correction de l'utilisateur du 23/10/2026).
  const leviers = s.dessin.primitives.filter(
    (p): p is Extract<Primitive, { type: 'ligne' }> =>
      p.type === 'ligne' && Math.abs(Math.hypot(p.x1 - rond.cx, p.y1 - rond.cy) - rond.r) < 0.05,
  );
  // Triangle du gradateur (traversé par son levier) : retourné de l'autre côté de son levier comme
  // les crochets, sinon le retournement du dessin le mettait à l'envers (sa photo du 2/12/2026 ;
  // RGIE tableau 2.23 E, gradateur : triangle couché, pointe à gauche du levier, base à droite).
  const triangleRetourne = (p: Primitive): Primitive => {
    if (p.type !== 'polyligne' || p.points.length !== 3 || !p.ferme) return p;
    // Son levier : celui qui le traverse (des coins de part et d'autre, milieu le long du levier).
    const l = leviers.find((x) => {
      const n = Math.hypot(x.x2 - x.x1, x.y2 - x.y1);
      const cote = p.points.map(([a, b]) => Math.sign((a - x.x1) * (x.y2 - x.y1) - (b - x.y1) * (x.x2 - x.x1)));
      const mx = p.points.reduce((s, q) => s + q[0], 0) / 3 - x.x1;
      const my = p.points.reduce((s, q) => s + q[1], 0) / 3 - x.y1;
      const t = (mx * (x.x2 - x.x1) + my * (x.y2 - x.y1)) / n;
      return cote.includes(1) && cote.includes(-1) && t > 0 && t < n;
    });
    if (!l) return p;
    const n = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
    const ux = (l.x2 - l.x1) / n;
    const uy = (l.y2 - l.y1) / n;
    const miroir = ([x, y]: readonly [number, number]): [number, number] => {
      const vx = x - l.x1;
      const vy = y - l.y1;
      const t = vx * ux + vy * uy;
      return [l.x1 + 2 * t * ux - vx, l.y1 + 2 * t * uy - vy];
    };
    return { ...p, points: p.points.map(miroir) };
  };
  const crochetsRetournes = (p: Primitive): Primitive => {
    if (p.type === 'polyligne') return triangleRetourne(p);
    if (p.type !== 'ligne' || leviers.includes(p)) return p;
    // Hors permutateur, seulement les crochets (0,9 mm), pas les flèches de la tirette ou des volets.
    if (!permutateur && Math.abs(Math.hypot(p.x2 - p.x1, p.y2 - p.y1) - 0.9) > 0.02) return p;
    let mieux: { d: number; ux: number; uy: number } | null = null;
    for (const l of leviers) {
      const n = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
      const ux = (l.x2 - l.x1) / n;
      const uy = (l.y2 - l.y1) / n;
      const vx = p.x1 - l.x1;
      const vy = p.y1 - l.y1;
      const d = Math.abs(vx * uy - vy * ux) - Math.min(0, vx * ux + vy * uy);
      if (!mieux || d < mieux.d) mieux = { d, ux, uy };
    }
    if (!mieux) return p;
    const { ux, uy } = mieux;
    const wx = p.x2 - p.x1;
    const wy = p.y2 - p.y1;
    const t = wx * ux + wy * uy;
    return { ...p, x2: p.x1 + 2 * t * ux - wx, y2: p.y1 + 2 * t * uy - wy };
  };
  // Flèche de la tirette (trait vertical du schéma et sa pointe) : comme Trikker, elle pend sous le
  // bout de la manette, vers le mur. Le retournement la faisait pointer vers la pièce ; elle est donc
  // seulement tournée d'un quart de tour (le dessin du schéma vu mur en bas, ce que donnent aussi les
  // leviers et les crochets ; demande de l'utilisateur du 30/10/2026).
  const trait = permutateur
    ? undefined
    : s.dessin.primitives.find(
        (p): p is Extract<Primitive, { type: 'ligne' }> =>
          p.type === 'ligne' && !leviers.includes(p) && p.x1 === p.x2 && p.y2 - p.y1 > 1.2 && p.y2 - p.y1 < 2,
      );
  const pointe = trait
    ? s.dessin.primitives.find((p) => p.type === 'polyligne' && p.points.every(([x, y]) => Math.hypot(x - trait.x2, y - trait.y2) < 0.7))
    : undefined;
  const sousLeBout = (p: Primitive) => transformerPrimitive(p, tour(90));
  const primitives = s.dessin.primitives.map(crochetsRetournes).map((p) => {
    if (p === trait || p === pointe) return sousLeBout(p);
    // Les flèches des volets (traits ET pointes) suivent les leviers d'un seul tenant.
    if (p.type === 'cercle') return p;
    // Levier (et ses crochets) : de quel côté du rond est-il ? «  » ou « / » (milieu du trait).
    const centre = p.type === 'texte' ? boiteEnglobante({ primitives: [p], connexions: [] }) : null;
    const mx = p.type === 'ligne' ? (p.x1 + p.x2) / 2 - rond.cx : centre ? centre.x + centre.l / 2 - rond.cx : 1;
    const my = p.type === 'ligne' ? (p.y1 + p.y2) / 2 - rond.cy : centre ? centre.y + centre.h / 2 - rond.cy : -1;
    const deplacer = (x: Primitive) => {
      const q = transformerPrimitive(x, tour(permutateur && mx * my > 0 ? -30 : 30));
      // Permutateur : pas de retournement (le X est symétrique ; retourné, ses crochets s'inversaient).
      return permutateur ? q : transformerPrimitive(q, retourner);
    };
    return p.type === 'texte' ? texteSuivant(p, deplacer) : deplacer(p);
  });
  return { ...s, dessin: { ...s.dessin, primitives } };
}

/** Petit trait du fil d'arrivée (3 mm au plus, partant de l'origine). */
const courtTrait = (p: Primitive) => p.type === 'ligne' && p.x1 === 0 && p.y1 === 0 && p.y2 === 0 && p.x2 > 0 && p.x2 <= 3;

/** Points le long d'un trait (tous les 0,2 mm environ), pour mesurer un écart. */
function pointsDuTrait(p: Primitive): Point[] {
  const segment = (a: Point, z: Point): Point[] => {
    const n = Math.max(2, Math.ceil(Math.hypot(z.x - a.x, z.y - a.y) / 0.2));
    return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((z.x - a.x) * i) / n, y: a.y + ((z.y - a.y) * i) / n }));
  };
  const arc = (cx: number, cy: number, r: number, debut: number, fin: number): Point[] => {
    const n = Math.max(8, Math.ceil((Math.abs(fin - debut) * Math.PI * r) / 180 / 0.2));
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = ((debut + ((fin - debut) * i) / n) * Math.PI) / 180;
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    });
  };
  switch (p.type) {
    case 'ligne':
      return segment({ x: p.x1, y: p.y1 }, { x: p.x2, y: p.y2 });
    case 'cercle':
      return arc(p.cx, p.cy, p.r, 0, 360);
    case 'arc':
      return arc(p.cx, p.cy, p.r, p.debut, p.fin);
    case 'polyligne':
      return p.points.flatMap((q, i) => (i ? segment({ x: p.points[i - 1]![0], y: p.points[i - 1]![1] }, { x: q[0], y: q[1] }) : []));
    case 'rect': {
      const c = [
        { x: p.x, y: p.y },
        { x: p.x + p.l, y: p.y },
        { x: p.x + p.l, y: p.y + p.h },
        { x: p.x, y: p.y + p.h },
      ];
      return c.flatMap((q, i) => segment(q, c[(i + 1) % 4]!));
    }
    case 'texte':
      return [];
    default: {
      // Chemin : sa boîte suffit (aucun interrupteur n'en a).
      const g = boiteEnglobante({ primitives: [p], connexions: [] });
      return [
        { x: g.x, y: g.y },
        { x: g.x + g.l, y: g.y },
        { x: g.x + g.l, y: g.y + g.h },
        { x: g.x, y: g.y + g.h },
      ];
    }
  }
}

/** Les traits forment-ils un cadre : chaque côté de leur boîte suivi d'un bout à l'autre ? */
function estCarre(traits: readonly Point[]): boolean {
  if (!traits.length) return false;
  const xs = traits.map((q) => q.x);
  const ys = traits.map((q) => q.y);
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const plein = (de: number, a: number, sur: (q: Point) => boolean, long: (q: Point) => number) => {
    const cases = Math.max(1, Math.floor((a - de) / 0.5));
    const pris = new Set(traits.filter(sur).map((q) => Math.min(cases - 1, Math.floor(((long(q) - de) / (a - de)) * cases))));
    return a - de > 1 && pris.size === cases;
  };
  const pres = (u: number, v: number) => Math.abs(u - v) < 0.02;
  return (
    [y1, y2].every((y) =>
      plein(
        x1,
        x2,
        (q) => pres(q.y, y),
        (q) => q.x,
      ),
    ) &&
    [x1, x2].every((x) =>
      plein(
        y1,
        y2,
        (q) => pres(q.x, x),
        (q) => q.y,
      ),
    )
  );
}

/** Symbole en forme de cadre sur le plan, sans prise ni boîte devant lui (sa demande du 31/12/2026). */
export const estCarreSurPlan = (p: Pick<Placable, 'noeud' | 'mural'>): boolean => dessinLocal(p.noeud, p.mural)?.carre ?? false;

function dessinLocal(n: Noeud, mural: boolean): DessinLocal | null {
  const cache = mural ? caches.mural : caches.centre;
  if (cache.has(n)) return cache.get(n)!;
  // Un point à plusieurs luminaires est posé lampe par lampe : chacune sans « ×3 ».
  // Compteur : son ampérage reste sur le schéma, pas sur le plan (demande de l'utilisateur du 23/10/2026).
  const seul =
    n.type === 'point-lumineux' && Number(n.proprietes.nombre) > 1
      ? { ...n, proprietes: { ...n.proprietes, nombre: 1 } }
      : n.type === 'compteur' && n.proprietes.courant
        ? { ...n, proprietes: { ...n.proprietes, courant: '' } }
        : // Coffret : son nom complet (« TGBT », « TD2 ») est écrit dans le rectangle, pas sa marque seule.
          n.type === 'tableau' && n.proprietes.marque
          ? { ...n, proprietes: { ...n.proprietes, marque: '' } }
          : n;
  let calcule = dessinerNoeud(seul, 'gauche');
  // Dessin du symbole seul, avant d'y ajouter l'appareil raccordé : un symbole posé librement (boîte)
  // reste centré sur lui-même, l'appareil part à côté (sinon la boîte se décalait dans le mur).
  let seulDessin: readonly Primitive[] | null = null;
  if (calcule && (estPriseDAppareil(n) || estBoiteDAppareil(n))) {
    seulDessin = calcule.dessin.primitives;
    calcule = avecAppareil(calcule, n.enfants[0]!);
  }
  if (calcule && n.type === 'interrupteur')
    calcule = manettesVersLaPiece(
      calcule,
      n.proprietes.type === 'permutateur',
      // Double allumage : le V du RGIE tel quel, ouvert vers la pièce (demande du 25/10/2026 : penché
      // et retourné comme les autres, une manette tombait droit et le V ne se lisait plus).
      // Lampe témoin, lampe de signalisation, interrupteur dans un tableau : tels quels aussi (sa photo
      // du 2/12/2026 : penchée de 30°, la croix de la lampe devenait un « + », la lampe de
      // signalisation passait sous l'interrupteur et le cadre du tableau penchait).
      n.proprietes.volets === true ||
        n.proprietes.type === 'double-allumage' ||
        n.proprietes.lampeTemoin === true ||
        n.proprietes.lampeSignalisation === true ||
        n.proprietes.dansTableau === true,
    );
  // Unité de commande domotique : son rectangle (fait pour le schéma) était bien plus grand qu'un
  // interrupteur sur le plan (demande de l'utilisateur du 30/10/2026) : dessin aux 6/10, textes
  // (nom) à leur taille pour rester lisibles, gardés à la même distance du dessin.
  if (calcule && (n.type === 'unite-commande' || n.type === 'terre')) {
    // Prise de terre et piquets : symbole du RGIE gardé, plus petit sur le plan (point 21 du 15/12/2026),
    // avec son nom écrit comme un repère (repereTexte).
    const e = n.type === 'terre' ? 0.7 : 0.6;
    const primitives = calcule.dessin.primitives.map((p) =>
      p.type === 'texte' ? { ...p, x: p.x * e, y: p.y * e + 0.4 * (1 - e) } : transformerPrimitive(p, { echelle: e }),
    );
    calcule = { ...calcule, dessin: { ...calcule.dessin, primitives } };
  }
  // Sur le plan, pas de petit trait du fil d'arrivée (lampes, appliques, appareils en carré…),
  // sauf pour les prises et les interrupteurs, où il fait partie du dessin contre le mur.
  // Seulement un trait court (3 mm au plus) : un trait plus long fait partie du symbole
  // (tube fluorescent, base de la sirène…).
  // Sirène : le petit trait sur le côté plat du triangle fait partie de son dessin (RGIE tableau 2.23 G ;
  // sa demande du 16/12/2026), il va jusqu'au mur comme celui d'une prise. Contacts de sécurité : leur
  // petit trait aussi, comme dans Trikker (sa demande du 17/12/2026, l'habitude des électriciens).
  // Sonnerie (carillon de sonnette), vibreur, trompe : pareil, contre le mur (sa demande du 17/12/2026).
  // Terres (piquet, liaison équipotentielle) : leur trait fait partie du symbole (RGIE 2.23 ; sa demande du 31/12/2026).
  const avecTrait = ['source-sonore', 'contact-securite', 'terre', 'liaison-equipotentielle'].includes(n.type);
  if (calcule && n.type !== 'interrupteur' && !estPrise(n) && !avecTrait) {
    const primitives = calcule.dessin.primitives.filter((p) => !courtTrait(p));
    calcule = { ...calcule, dessin: { ...calcule.dessin, primitives } };
  }
  let res: DessinLocal | null = null;
  if (calcule) {
    const b = boiteEnglobante({ primitives: calcule.dessin.primitives, connexions: [] });
    // Mural : tout le dessin devant le mur et collé contre lui (la barre arrière d'un va-et-vient
    // ne doit pas y entrer ; sans le trait du fil, le symbole ne doit pas flotter devant le mur).
    // Piquet : centré sur ses trois barres, le trait part devant (les piquets déjà posés ne bougent pas).
    const noyau = seulDessin ?? (n.type === 'terre' ? calcule.dessin.primitives : null);
    const c = !mural && noyau ? boiteEnglobante({ primitives: noyau.filter((p) => !courtTrait(p)), connexions: [] }) : b;
    const dx = mural ? -b.x : -(c.x + c.l / 2);
    const dy = mural ? 0 : -(c.y + c.h / 2);
    const textes = calcule.dessin.primitives.filter((p): p is TextePrimitive => p.type === 'texte');
    const autres = calcule.dessin.primitives.filter((p) => p.type !== 'texte' && p.droit === undefined);
    const groupes = new Map<number, Primitive[]>();
    for (const p of calcule.dessin.primitives)
      if (p.type !== 'texte' && p.droit !== undefined) groupes.set(p.droit, [...(groupes.get(p.droit) ?? []), p]);
    const droits = [...groupes.values()].map((primitives) => {
      const g = boiteEnglobante({ primitives, connexions: [] });
      return { cx: g.x + g.l / 2, cy: g.y + g.h / 2, svg: dessinVersGroupeSvg({ primitives, connexions: [] }) };
    });
    const traits = calcule.dessin.primitives.flatMap(pointsDuTrait);
    res = {
      svg: dessinVersGroupeSvg(calcule.dessin),
      svgSansTextes: dessinVersGroupeSvg({ ...calcule.dessin, primitives: autres }),
      textes,
      droits,
      traits,
      carre: estCarre(traits),
      x: b.x + dx,
      y: b.y + dy,
      l: b.l,
      h: b.h,
      dx,
      dy,
    };
    const rond = n.type === 'interrupteur' ? rondInterrupteur(calcule.dessin.primitives) : undefined;
    if (rond?.type === 'cercle') res.rond = { cx: rond.cx + dx, cy: rond.cy + dy, r: rond.r };
  }
  cache.set(n, res);
  return res;
}

export interface SymboleDessine {
  place: SymbolePlace;
  placable: Placable;
  /** Contour du symbole sur le plan (mm réels), pour le choisir au clic et l'entourer. */
  coins: Point[];
  /** Cadre du repère écrit (mm réels), s'il y en a un. */
  cadreRepere?: Cadre;
  svg: string;
  /** Point du plan autour duquel le dessin tourne sur lui-même (rond d'un interrupteur, sinon milieu). */
  pivot?: Point;
}

/** Rectangle droit (mm réels). */
export interface Cadre {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Places possibles d'un repère, dans l'ordre essayé par la place automatique. */
type PlaceReelle = 'bas' | 'droite' | 'haut' | 'gauche' | 'bas-droite' | 'haut-droite' | 'bas-gauche' | 'haut-gauche';
const ORDRE_AUTO: readonly PlaceReelle[] = ['bas', 'droite', 'haut', 'gauche', 'bas-droite', 'haut-droite', 'bas-gauche', 'haut-gauche'];

/** Largeur approchée d'un repère écrit (chiffres et majuscules de la police Inter). */
function largeurRepere(texte: string, taille: number): number {
  let l = 0;
  for (const c of texte) l += /[0-9]/.test(c) ? 0.58 : /[A-Z]/.test(c) ? 0.68 : 0.5;
  return l * taille;
}

/** Cadre du repère pour une place donnée autour du symbole. */
function cadreRepere(sym: Cadre, place: PlaceReelle, l: number, h: number, ecart: number): Cadre & { ancre: string } {
  const haut = place.startsWith('haut');
  const bas = place.startsWith('bas');
  const droite = place.endsWith('droite');
  const aGauche = place.endsWith('gauche');
  const y1 = haut ? sym.y1 - ecart - h : bas ? sym.y2 + ecart : (sym.y1 + sym.y2) / 2 - h / 2;
  const x1 = droite ? sym.x2 + ecart : aGauche ? sym.x1 - ecart - l : (sym.x1 + sym.x2) / 2 - l / 2;
  return { x1, y1, x2: x1 + l, y2: y1 + h, ancre: droite ? 'start' : aGauche ? 'end' : 'middle' };
}

const seChevauchent = (a: Cadre, b: Cadre) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/** Obstacles qu'un repère automatique évite. */
export interface Obstacles {
  /** Murs, portes, fenêtres, portes de garage (à éviter absolument). */
  murs: readonly ElementPlan[];
  /** Escaliers, objets, textes, cotes, lignes (à éviter si possible). */
  autres: readonly ElementPlan[];
  /** Symboles posés et repères déjà écrits. */
  cadres: Cadre[];
}

/** L'élément du plan passe-t-il dans le cadre ? (points répartis dans le cadre, tous les `pas`) */
function touche(c: Cadre, e: ElementPlan, pas: number): boolean {
  const nx = Math.max(2, Math.ceil((c.x2 - c.x1) / pas) + 1);
  const ny = Math.max(2, Math.ceil((c.y2 - c.y1) / pas) + 1);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const p = { x: c.x1 + ((c.x2 - c.x1) * i) / (nx - 1), y: c.y1 + ((c.y2 - c.y1) * j) / (ny - 1) };
      if (distanceElement(p, e) < pas / 2) return true;
    }
  return false;
}

/** Gêne d'un repère à cette place : 3 par mur ou symbole touché, 1 par autre élément. */
function gene(c: Cadre, o: Obstacles, pas: number): number {
  let n = 0;
  for (const e of o.murs) if (touche(c, e, pas)) n += 3;
  for (const x of o.cadres) if (seChevauchent(c, x)) n += 3;
  for (const e of o.autres) if (touche(c, e, pas)) n += 1;
  return n;
}

const n2 = (v: number) => String(Math.round(v * 100) / 100);

const AUTRE_ANCRE = { debut: 'fin', fin: 'debut', milieu: 'milieu' } as const;
const AUTRE_BASE = { haut: 'bas', bas: 'haut', milieu: 'milieu' } as const;

/**
 * Texte d'un symbole posé (ex. « 63A kWh » du compteur), redressé pour se lire de gauche à droite
 * (ou de bas en haut), quel que soit le sens du symbole : tourné à 180° ou en miroir, il serait à
 * l'envers. Il garde sa place dans le symbole.
 */
function texteLisible(t: TextePrimitive, d: DessinLocal, s: SymbolePlace, f: number, couleur: string, mural: boolean): string {
  const sx = s.miroirH ? -1 : 1;
  const sy = s.miroirV ? -1 : 1;
  // Symbole tourné à la main : le texte suit le dessin, qui tourne autour de son rond (sinon le « h »
  // restait à sa place et touchait le crochet ou le repère, essai-reperes-plan du 20/11/2026).
  const o = s.orientation ?? 0;
  const pivot = d.rond ? { x: d.rond.cx, y: d.rond.cy } : { x: d.x + d.l / 2, y: d.y + d.h / 2 };
  const versPlan = (x: number, y: number) => {
    const q = o ? tourner({ x: x + d.dx, y: y + d.dy }, pivot, o) : { x: x + d.dx, y: y + d.dy };
    return ajouter(s.position, tourner({ x: q.x * sx * f, y: q.y * sy * f }, { x: 0, y: 0 }, s.rotation));
  };
  // Lettre d'un interrupteur (« h » hermétique, « t », centrées par manettesVersLaPiece) : toujours droite
  // (demande du 20/11/2026 : couchée sur un mur vertical, elle se lisait mal). Textes d'un symbole
  // accroché au mur (« TV », « RJ45 », « USB », « h » d'une prise…) : droits aussi, à la même place
  // (sa demande du 2/12/2026 : tout poser et vérifier ; contre un mur du haut ou du bas, ils se
  // lisaient de bas en haut).
  if (typeof t.texte === 'string' && !t.angle && ((t.texte.length === 1 && t.ancre === 'milieu' && t.base === 'milieu') || mural)) {
    const b = boiteEnglobante({ primitives: [t], connexions: [] });
    const cx = b.x + b.l / 2;
    const cy = b.y + b.h / 2;
    const auMur = (q: Point): Point => {
      if (!mural) return q;
      const n = tourner({ x: sx, y: 0 }, { x: 0, y: 0 }, s.rotation);
      // Demi-épaisseur de la lettre (ou du texte droit) vers la pièce.
      const demi = ((Math.abs(n.x) * b.l + Math.abs(n.y) * b.h) / 2) * f;
      const recul = (q.x - s.position.x) * n.x + (q.y - s.position.y) * n.y - demi;
      const marge = 0.3 * f;
      return recul < marge ? ajouter(q, fois(n, marge - recul)) : q;
    };
    let point = auMur(versPlan(cx, cy));
    // Redressée, la lettre n'occupe plus la même place dans le dessin quand il est tourné d'un quart
    // de tour (plus haute que large), et l'écart avec le mur peut la pousser vers un trait : elle
    // s'écarte alors du trait le plus proche jusqu'à garder l'écart qu'elle a sans être tournée
    // (0,4 mm au plus) (double allumage tourné à la main, essai-reperes-plan du 20/11/2026).
    if (d.traits.length) {
      const ecartA = (x: number, y: number, traits: readonly Point[], demiL: number, demiH: number) => {
        let mieux = { g: Infinity, q: traits[0]! };
        for (const q of traits) {
          const g = Math.hypot(Math.max(Math.abs(q.x - x) - demiL, 0), Math.max(Math.abs(q.y - y) - demiH, 0));
          if (g < mieux.g) mieux = { g, q };
        }
        return mieux;
      };
      // Dessin tourné (ou en miroir) : la lettre redressée n'a plus la même place par rapport aux traits.
      // Au moins 0,35 mm alors : le « h » d'une prise, collé à son trait dans le schéma, le chevauchait
      // une fois redressé contre un mur du haut. Dessin droit : la lettre reste où le schéma la met (le
      // « M » dans son rond, les « V » et « E » dans la borne).
      const total = (((((s.rotation + o) % 360) + 360) % 360) + 360) % 360;
      const tourne = sx !== 1 || sy !== 1 || (total > 1e-6 && total < 360 - 1e-6);
      const ecart0 = Math.min(0.4, ecartA(cx, cy, d.traits, b.l / 2, b.h / 2).g);
      const voulu = (tourne ? Math.max(0.35, ecart0) : ecart0) * f;
      const traits = d.traits.map((q) => versPlan(q.x, q.y));
      for (let pas = 0; pas < 40; pas++) {
        const { g, q } = ecartA(point.x, point.y, traits, (b.l / 2) * f, (b.h / 2) * f);
        if (g >= voulu - 1e-9) break;
        const dist = Math.hypot(point.x - q.x, point.y - q.y);
        if (!dist) break;
        point = auMur(ajouter(point, fois({ x: (point.x - q.x) / dist, y: (point.y - q.y) / dist }, 0.05 * f)));
      }
      // Coincée entre le mur et le dessin (« h » d'une prise contre un mur du haut ou du bas : plus haute
      // que la place) : elle glisse le long du mur jusqu'à la première place libre.
      const ecart = (q: Point) => ecartA(q.x, q.y, traits, (b.l / 2) * f, (b.h / 2) * f).g;
      if (mural && tourne && ecart(point) < voulu - 1e-9) {
        const long = tourner({ x: 0, y: 1 }, { x: 0, y: 0 }, s.rotation);
        let trouve: Point | null = null;
        for (let i = 1; i <= 80 && !trouve; i++)
          for (const sens of [1, -1]) {
            const q = auMur(ajouter(point, fois(long, sens * i * 0.05 * f)));
            if (ecart(q) >= voulu - 1e-9) {
              trouve = q;
              break;
            }
          }
        if (trouve) point = trouve;
      }
    }
    const lettre: TextePrimitive = { ...t, x: 0, y: 0, angle: 0, ancre: 'milieu', base: 'milieu' };
    return `<g color="${couleur}" transform="translate(${n2(point.x)} ${n2(point.y)}) scale(${n2(f)})">${dessinVersGroupeSvg({ primitives: [lettre], connexions: [] })}</g>`;
  }
  let point = versPlan(t.x, t.y);
  const a = (((t.angle ?? 0) + o) * Math.PI) / 180;
  const sens = tourner({ x: sx * Math.cos(a), y: sy * Math.sin(a) }, { x: 0, y: 0 }, s.rotation);
  const avant = (Math.atan2(sens.y, sens.x) * 180) / Math.PI;
  // Lisible : vers la droite, ou vers le haut pour un texte vertical (−90° ≤ angle < 90°).
  const retourne = avant >= 89.5 || avant < -90.5;
  const angle = retourne ? avant - 180 * Math.sign(avant || 1) : avant;
  const miroir = sx * sy < 0;
  const ancre = retourne ? AUTRE_ANCRE[t.ancre ?? 'milieu'] : t.ancre;
  const base = retourne !== miroir ? AUTRE_BASE[t.base ?? 'bas'] : t.base;
  const texte: TextePrimitive = { ...t, x: 0, y: 0, angle, ...(ancre && { ancre }), ...(base && { base }) };
  if (mural) {
    // Redressé, un texte (le « h » d'une prise étanche…) peut passer derrière la face du mur :
    // on l'en écarte, perpendiculairement au mur.
    const n = tourner({ x: sx, y: 0 }, { x: 0, y: 0 }, s.rotation);
    const b = boiteEnglobante({ primitives: [texte], connexions: [] });
    const coins = [
      { x: b.x, y: b.y },
      { x: b.x + b.l, y: b.y },
      { x: b.x + b.l, y: b.y + b.h },
      { x: b.x, y: b.y + b.h },
    ];
    const recul = Math.min(...coins.map((c) => (point.x + c.x * f - s.position.x) * n.x + (point.y + c.y * f - s.position.y) * n.y));
    const marge = 0.3 * f;
    if (recul < marge) point = ajouter(point, fois(n, marge - recul));
  }
  return `<g color="${couleur}" transform="translate(${n2(point.x)} ${n2(point.y)}) scale(${n2(f)})">${dessinVersGroupeSvg({ primitives: [texte], connexions: [] })}</g>`;
}

/**
 * Petits dessins (flamme, éclair, horloge) redressés comme les textes : jamais en miroir ni la tête
 * en bas. Chacun tourne autour de son centre, qui garde sa place dans le symbole.
 */
function dessinsDroits(d: DessinLocal, s: SymbolePlace): string {
  if (!d.droits.length) return '';
  const sx = s.miroirH ? -1 : 1;
  const sy = s.miroirV ? -1 : 1;
  // Avec l'orientation choisie (ou celle qui redresse un symbole droit au mur) : l'aiguille d'une
  // horloge redressée restait sinon retournée.
  const a = ((((s.rotation + (s.orientation ?? 0)) % 360) + 540) % 360) - 180;
  const demiTour = a >= 89.5 || a < -90.5 ? ' rotate(180)' : '';
  return d.droits
    .map(
      (p) =>
        `<g transform="translate(${n2(p.cx)} ${n2(p.cy)}) scale(${sx} ${sy})${demiTour} translate(${n2(-p.cx)} ${n2(-p.cy)})">${p.svg}</g>`,
    )
    .join('');
}

/**
 * Symbole mural tourné à la main (poignée ronde) : le dessin tourne autour de son rond et pouvait
 * entrer dans le mur (levier et crochet d'un va-et-vient à tirette retourné, demande de l'utilisateur
 * du 3/11/2026). Il est alors reculé juste assez pour rester entièrement devant le mur.
 */
function selonOrientation(d: DessinLocal | null, s: SymbolePlace, mural: boolean): DessinLocal | null {
  const o = s.orientation ?? 0;
  if (!d || !o || !mural) return d;
  const pivot = d.rond ? { x: d.rond.cx, y: d.rond.cy } : { x: d.x + d.l / 2, y: d.y + d.h / 2 };
  const coins = [
    { x: d.x, y: d.y },
    { x: d.x + d.l, y: d.y },
    { x: d.x + d.l, y: d.y + d.h },
    { x: d.x, y: d.y + d.h },
  ].map((q) => tourner(q, pivot, o));
  const recul = d.x - Math.min(...coins.map((q) => q.x));
  if (recul <= 1e-6) return d;
  return {
    ...d,
    x: d.x + recul,
    dx: d.dx + recul,
    rond: d.rond && { ...d.rond, cx: d.rond.cx + recul },
  };
}

/**
 * Symboles à boîtier accrochés au mur (bouton-poussoir, borne de recharge, serrure, parlophone…) :
 * toujours droits sur le plan, comme dans la bibliothèque, collés au mur de leur côté (sa demande du
 * 2/12/2026 : contre un mur du haut ou du bas, ils étaient couchés, « complètement de travers »).
 * Les symboles qui regardent la pièce (prises, interrupteurs, sonnerie, haut-parleur, caméra…)
 * tournent toujours avec le mur, comme les contacts de sécurité, dont le petit trait touche le mur ou le
 * cadre de la porte (17/12/2026). Une orientation choisie à la main reste prioritaire.
 */
const DROITS_AU_MUR: ReadonlySet<string> = new Set([
  'bouton-poussoir',
  'borne-recharge',
  'serrure',
  'parlophone',
  'ecran-tactile',
  'horloge',
]);

/** La pose telle qu'elle se dessine : un symbole droit au mur reçoit l'orientation qui le redresse. */
function poseDessinee(s: SymbolePlace, p: Placable): SymbolePlace {
  if (!p.mural || s.orientation || !DROITS_AU_MUR.has(p.noeud.type)) return s;
  const sx = s.miroirH ? -1 : 1;
  const sy = s.miroirV ? -1 : 1;
  // Un seul retournement inverse le sens de la rotation : le symbole reste debout, retourné de gauche à droite.
  const brut = sx * sy < 0 ? (sy < 0 ? 180 : 0) + s.rotation : (sx < 0 ? 180 : 0) - s.rotation;
  const o = ((brut % 360) + 360) % 360;
  return o > 1e-6 && o < 360 - 1e-6 ? { ...s, orientation: o } : s;
}

/**
 * Dessin d'une pose (symbole + repère), en mm réels. Repère en place automatique : à la place la
 * moins gênée par les obstacles (dessous s'il n'y a pas d'obstacles).
 */
export function dessinerPose(
  pose: SymbolePlace,
  p: Placable,
  fPage: number,
  repere: string,
  obstacles?: Obstacles,
  prefere?: PlaceReelle,
  couleurForcee?: string,
): SymboleDessine | null {
  const s = poseDessinee(pose, p);
  const d = selonOrientation(dessinLocal(p.noeud, p.mural), s, p.mural);
  if (!d) return null;
  // Taille de la page, multipliée par celle du symbole s'il a été rétréci ou agrandi.
  const f = fPage * (s.taille ?? 1);
  const sx = s.miroirH ? -1 : 1;
  const sy = s.miroirV ? -1 : 1;
  const versPlan = (q: Point) => ajouter(s.position, tourner({ x: q.x * sx * f, y: q.y * sy * f }, { x: 0, y: 0 }, s.rotation));
  // Orientation choisie à la main : le dessin tourne sur lui-même, autour du rond d'un interrupteur
  // (sinon autour de son milieu), sans changer de mur.
  const o = s.orientation ?? 0;
  const pivot = d.rond ? { x: d.rond.cx, y: d.rond.cy } : { x: d.x + d.l / 2, y: d.y + d.h / 2 };
  const coins = [
    { x: d.x, y: d.y },
    { x: d.x + d.l, y: d.y },
    { x: d.x + d.l, y: d.y + d.h },
    { x: d.x, y: d.y + d.h },
  ]
    .map((q) => (o ? tourner(q, pivot, o) : q))
    .map(versPlan);
  const couleur = couleurForcee || s.couleur || '#111111';
  let svg =
    `<g color="${couleur}" transform="translate(${n2(s.position.x)} ${n2(s.position.y)}) rotate(${n2(s.rotation)}) scale(${n2(sx * f)} ${n2(sy * f)})` +
    `${d.dx || d.dy ? ` translate(${n2(d.dx)} ${n2(d.dy)})` : ''}` +
    `${o ? ` translate(${n2(pivot.x - d.dx)} ${n2(pivot.y - d.dy)}) rotate(${n2(o)}) translate(${n2(d.dx - pivot.x)} ${n2(d.dy - pivot.y)})` : ''}">${d.svgSansTextes}${dessinsDroits(d, s)}</g>`;
  for (const t of d.textes) svg += texteLisible(t, d, s, f, couleur, p.mural);
  const nom = p.noeud.type === 'tableau' ? nomDansLeCoffret(p) : '';
  if (nom) {
    // Nom du coffret dans son rectangle, le long de son grand côté, jamais la tête en bas.
    const [a, b, c] = coins as [Point, Point, Point, Point];
    const [d1, d2] = distance(a, b) >= distance(b, c) ? [a, b] : [b, c];
    const [grand, petit] = [distance(d1, d2), Math.min(distance(a, b), distance(b, c))];
    let angle = (Math.atan2(d2.y - d1.y, d2.x - d1.x) * 180) / Math.PI;
    if (angle >= 89.5) angle -= 180;
    else if (angle < -90.5) angle += 180;
    const taille = Math.min(TAILLE_REPERE * f, petit * 0.8, (grand * 0.9) / largeurRepere(nom, 1));
    const centre = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
    svg +=
      `<g transform="translate(${n2(centre.x)} ${n2(centre.y)}) rotate(${n2(angle)})"><text x="0" y="${n2(taille * MILIEU_LETTRES)}" font-size="${n2(taille)}"` +
      ` font-family="'Inter Variable', Inter, Arial, sans-serif" fill="${couleur}" text-anchor="middle">${echapper(nom)}</text></g>`;
  }
  let cadre: Cadre | undefined;
  if (repere && p.noeud.type !== 'tableau') {
    const xs = coins.map((c) => c.x);
    const ys = coins.map((c) => c.y);
    const sym = { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
    const ecart = ECART_REPERE * f;
    const taille = TAILLE_REPERE * f;
    // Circuit d'un tableau divisionnaire (« TD2/K4 ») : « K4 » à la taille normale et « TD2 » plus
    // petit dessous, au lieu d'une longue ligne qui chevauche les repères voisins.
    const barre = repere.lastIndexOf('/');
    const ligne1 = barre > 0 ? repere.slice(barre + 1) : repere;
    const ligne2 = barre > 0 ? repere.slice(0, barre) : '';
    const taille2 = taille * 0.7;
    const l = Math.max(largeurRepere(ligne1, taille), ligne2 ? largeurRepere(ligne2, taille2) : 0);
    const hauteur = ligne2 ? taille + taille2 : taille;
    let place: PlaceReelle = s.texte === 'auto' ? 'bas' : s.texte;
    if (s.texte === 'auto' && obstacles) {
      let mieux = Infinity;
      for (const essai of prefere ? [prefere, ...ORDRE_AUTO.filter((x) => x !== prefere)] : ORDRE_AUTO) {
        const g = gene(cadreRepere(sym, essai, l, hauteur, ecart), obstacles, taille / 2);
        if (g < mieux) [mieux, place] = [g, essai];
        if (g === 0) break;
      }
    }
    const c = cadreRepere(sym, place, l, hauteur, ecart);
    cadre = { x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2 };
    const x = c.ancre === 'start' ? c.x1 : c.ancre === 'end' ? c.x2 : (c.x1 + c.x2) / 2;
    const ecrire = (t: string, y: number, h: number) =>
      `<text x="${n2(x)}" y="${n2(y + h * MILIEU_LETTRES)}" font-size="${n2(h)}" font-family="'Inter Variable', Inter, Arial, sans-serif" fill="${couleur}" text-anchor="${c.ancre}">${echapper(t)}</text>`;
    svg += ecrire(ligne1, c.y1 + taille / 2, taille);
    if (ligne2) svg += ecrire(ligne2, c.y1 + taille + taille2 / 2, taille2);
  }
  return { place: pose, placable: p, coins, svg, pivot: versPlan(pivot), ...(cadre ? { cadreRepere: cadre } : {}) };
}

/**
 * Points pris le long des traits du symbole tel qu'il se dessine (mm réels), sans ses textes : ce que
 * le collage au mur (plan/coller.ts) fait toucher la face du mur.
 */
export function pointsEncre(pose: SymbolePlace, p: Placable, fPage: number): Point[] {
  const s = poseDessinee(pose, p);
  const d = selonOrientation(dessinLocal(p.noeud, p.mural), s, p.mural);
  if (!d) return [];
  const f = fPage * (s.taille ?? 1);
  const sx = s.miroirH ? -1 : 1;
  const sy = s.miroirV ? -1 : 1;
  const o = s.orientation ?? 0;
  const pivot = d.rond ? { x: d.rond.cx, y: d.rond.cy } : { x: d.x + d.l / 2, y: d.y + d.h / 2 };
  const coins = [
    { x: d.x - d.dx, y: d.y - d.dy },
    { x: d.x + d.l - d.dx, y: d.y - d.dy },
    { x: d.x + d.l - d.dx, y: d.y + d.h - d.dy },
    { x: d.x - d.dx, y: d.y + d.h - d.dy },
  ];
  return (d.traits.length ? d.traits : coins).map((q) => {
    const u = { x: q.x + d.dx, y: q.y + d.dy };
    const v = o ? tourner(u, pivot, o) : u;
    return ajouter(s.position, tourner({ x: v.x * sx * f, y: v.y * sy * f }, { x: 0, y: 0 }, s.rotation));
  });
}

/**
 * Couleurs des circuits (à l'écran seulement) : bien distinctes et lisibles sur fond blanc, dans
 * l'ordre des circuits ; au-delà de douze, elles recommencent (la lettre écrite à côté départage).
 */
const COULEURS_CIRCUITS = [
  '#1d4ed8',
  '#c2410c',
  '#15803d',
  '#a21caf',
  '#b91c1c',
  '#0e7490',
  '#a16207',
  '#6d28d9',
  '#be185d',
  '#4d7c0f',
  '#9a3412',
  '#1e3a8a',
];

/** Une couleur par lettre de circuit, dans l'ordre des circuits donnés. */
export function couleursDesCircuits(circuits: readonly string[]): Map<string, string> {
  const couleurs = new Map<string, string>();
  for (const c of circuits) if (c && !couleurs.has(c)) couleurs.set(c, COULEURS_CIRCUITS[couleurs.size % COULEURS_CIRCUITS.length]!);
  return couleurs;
}

/** Couleur d'une commande pas encore dans le schéma (« ?1 », « ?2 »…), à l'écran et sur le PDF. */
export const couleurCommande = (numero: number): string => COULEURS_CIRCUITS[(numero - 1) % COULEURS_CIRCUITS.length]!;

export function dessinerPoses(
  page: PagePlan,
  index: ReadonlyMap<string, Placable>,
  valides: ReadonlySet<string>,
  couleurs?: ReadonlyMap<string, string>,
): SymboleDessine[] {
  const f = facteurSymboles(page);
  const poses = page.symboles.flatMap((s) => {
    const p = index.get(s.noeudId);
    return p && valides.has(s.id) ? [{ s, p }] : [];
  });
  // Les symboles d'abord (sans repère) : leurs contours sont des obstacles pour les repères.
  const cadres: Cadre[] = [];
  for (const { s, p } of poses) {
    const d = dessinerPose(s, p, f, '');
    if (!d) continue;
    const xs = d.coins.map((c) => c.x);
    const ys = d.coins.map((c) => c.y);
    cadres.push({ x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) });
  }
  const obstacles: Obstacles = {
    murs: page.elements.filter((e) => e.type === 'mur' || e.type === 'porte' || e.type === 'fenetre' || e.type === 'garage'),
    autres: page.elements.filter((e) => ['escalier', 'escalier-tournant', 'clipart', 'texte', 'cote', 'ligne'].includes(e.type)),
    cadres,
  };
  // Bloc : comme dans Trikker, le repère va à l'extérieur (colonne de gauche à gauche, de droite à
  // droite ; un symbole seul au milieu, à droite).
  const prefere = new Map<string, PlaceReelle>();
  const blocs = new Map<string, SymbolePlace[]>();
  for (const { s } of poses) if (s.bloc) blocs.set(s.bloc, [...(blocs.get(s.bloc) ?? []), s]);
  for (const membres of blocs.values()) {
    if (membres.length < 2) continue;
    const a = (membres[0]!.rotation * Math.PI) / 180;
    const long = { x: -Math.sin(a), y: Math.cos(a) };
    const le = (q: Point) => q.x * long.x + q.y * long.y;
    const centre = membres.reduce((t, m) => t + le(m.position), 0) / membres.length;
    const horizontal = Math.abs(long.x) >= Math.abs(long.y);
    for (const m of membres) {
      const d = le(m.position) - centre;
      const cote = Math.abs(d) < 1 ? 1 : Math.sign(d * (horizontal ? long.x : long.y));
      prefere.set(m.id, horizontal ? (cote > 0 ? 'droite' : 'gauche') : cote > 0 ? 'bas' : 'haut');
    }
  }
  // Les repères à place choisie d'abord, puis les automatiques, qui évitent tous ceux déjà écrits.
  const dessins = new Map<string, SymboleDessine>();
  for (const auto of [false, true])
    for (const { s, p } of poses) {
      if ((s.texte === 'auto') !== auto) continue;
      // Couleur choisie à la main d'abord, puis celle de sa commande.
      const couleur = p.commande ? s.couleur || couleurCommande(p.commande) : couleurs?.get(p.circuit);
      const d = dessinerPose(s, p, f, repereTexte(p, page), obstacles, prefere.get(s.id), couleur);
      if (!d) continue;
      if (d.cadreRepere) cadres.push(d.cadreRepere);
      dessins.set(s.id, d);
    }
  return poses.flatMap(({ s }) => dessins.get(s.id) ?? []);
}

/**
 * Symbole posé sous le pointeur. Plusieurs symboles serrés (bloc d'interrupteurs) se recouvrent ou
 * sont dans la tolérance du doigt : on prend celui dont le milieu est le plus proche (à égalité, le
 * dernier posé).
 */
export function symboleSous(p: Point, dessines: readonly SymboleDessine[], tolerance: number): SymboleDessine | null {
  let mieux: SymboleDessine | null = null;
  let ecart = Infinity;
  for (let i = dessines.length - 1; i >= 0; i--) {
    const d = dessines[i]!;
    const touche =
      dansPolygone(p, d.coins) || d.coins.some((c, j) => projeterSurSegment(p, c, d.coins[(j + 1) % 4]!).distance <= tolerance);
    if (!touche) continue;
    const milieu = { x: d.coins.reduce((t, c) => t + c.x, 0) / 4, y: d.coins.reduce((t, c) => t + c.y, 0) / 4 };
    const e = distance(p, milieu);
    if (e < ecart) [mieux, ecart] = [d, e];
  }
  return mieux;
}

/**
 * Accroche simple, pour l'import de Trikker (sur le plan : collerAuMur, coller.ts) : point de pose à `recul` de la face du mur, symbole tourné vers
 * la pièce (son entrée contre le mur).
 */
export function accrocherAuMur(p: Point, murs: readonly Mur[], tolerance: number, recul = 0): { position: Point; rotation: number } | null {
  const proche = murProche(p, murs, tolerance);
  if (!proche) return null;
  const { mur, projection } = proche;
  const n = gauche(direction(mur.p1, mur.p2));
  const cote = (p.x - projection.point.x) * n.x + (p.y - projection.point.y) * n.y >= 0 ? 1 : -1;
  const vers = fois(n, cote);
  return {
    position: ajouter(projection.point, fois(vers, mur.epaisseur / 2 + recul)),
    rotation: Math.round((Math.atan2(vers.y, vers.x) * 180) / Math.PI),
  };
}

/** Deux contours à 4 coins (rectangles tournés) se recouvrent-ils, à moins de `ecart` près ? */
export function serecouvrent(a: readonly Point[], b: readonly Point[], ecart: number): boolean {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      if (l < 1e-9) continue;
      const axe = { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
      const proj = (c: readonly Point[]) => c.map((m) => m.x * axe.x + m.y * axe.y);
      const pa = proj(a);
      const pb = proj(b);
      if (Math.min(...pb) - Math.max(...pa) >= ecart || Math.min(...pa) - Math.max(...pb) >= ecart) return false;
    }
  return true;
}

/**
 * Symbole collé au mur qui en recouvre un autre (deux interrupteurs côte à côte, un interrupteur
 * à côté d'une prise…) : il glisse le long du mur jusqu'à la place libre la plus proche, avec un
 * petit écart. Sans place libre à moins de deux largeurs, il reste où il est.
 */
export function ecarterLeLongDuMur(
  s: SymbolePlace,
  p: Placable,
  f: number,
  autres: readonly (readonly Point[])[],
  /** `murs` : contours des murs ; il ne glisse jamais dans un autre mur, ni à travers. */
  { serrer = false, murs = [] }: { serrer?: boolean; murs?: readonly (readonly Point[])[] } = {},
): SymbolePlace {
  const d = dessinerPose(s, p, f, '');
  if (!d || !autres.length) return s;
  const ecart = 0.4 * f;
  const libre = (v: Point) => {
    const c = d.coins.map((m) => ajouter(m, v));
    return autres.every((o) => !serecouvrent(c, o, ecart));
  };
  const a = (s.rotation * Math.PI) / 180;
  const long = { x: -Math.sin(a), y: Math.cos(a) };
  // « serrer » (pose à la main) : posé près d'un voisin contre le même mur (ou dessus), il se colle
  // juste à côté de lui, comme plusieurs interrupteurs sur un même bloc.
  if (serrer) {
    const travers = { x: Math.cos(a), y: Math.sin(a) };
    const etendue = (c: readonly Point[], u: Point) => {
      const v = c.map((m) => m.x * u.x + m.y * u.y);
      return [Math.min(...v), Math.max(...v)] as const;
    };
    const [a0, a1] = etendue(d.coins, long);
    const [t0, t1] = etendue(d.coins, travers);
    let mieux: number | null = null;
    for (const o of autres) {
      const [u0, u1] = etendue(o, travers);
      if (u1 < t0 || u0 > t1) continue; // pas sur la même bande le long du mur
      const [b0, b1] = etendue(o, long);
      for (const v of [b1 + ecart - a0, b0 - ecart - a1])
        if (Math.abs(v) <= 0.75 * (a1 - a0) && (mieux === null || Math.abs(v) < Math.abs(mieux)) && libre(fois(long, v))) mieux = v;
    }
    if (mieux !== null) return { ...s, position: ajouter(s.position, fois(long, mieux)) };
  }
  if (libre({ x: 0, y: 0 })) return s;
  // Au plus deux largeurs de symbole : plus loin, il ne serait plus à sa place.
  const le = d.coins.map((m) => m.x * long.x + m.y * long.y);
  const pas = 0.25 * f;
  const limite = (3 * (Math.max(...le) - Math.min(...le))) / pas;
  // Le mur auquel il est collé (touché, jamais entamé) ne l'arrête pas ; y entrer de 3 mm, si.
  const obstacles = murs.filter((m) => !serecouvrent(d.coins, m, -3));
  const bloque = new Set<number>();
  for (let i = 1; i <= limite; i++)
    for (const sens of [1, -1]) {
      if (bloque.has(sens)) continue;
      const v = fois(long, sens * i * pas);
      const c = obstacles.length ? d.coins.map((m) => ajouter(m, v)) : [];
      if (obstacles.some((m) => serecouvrent(c, m, -3))) {
        bloque.add(sens);
        continue;
      }
      if (libre(v)) return { ...s, position: ajouter(s.position, v) };
    }
  return s;
}

/** Petite image d'un symbole (colonne de gauche). */
export function iconeNoeud(n: Noeud): string {
  const d = dessinLocal(n, false);
  if (!d) return '';
  const m = 0.6;
  // Interrupteurs : le dessin du schéma tel quel (levier qui monte vers la droite, « h », « t » et
  // lampe témoin à leur place du RGIE). Le dessin du plan retourné d'un quart de tour (22/11/2026)
  // décalait ces petites lettres et la lampe de signalisation (sa remarque du 30/11/2026).
  if (n.type === 'interrupteur') {
    const c = dessinerNoeud(n, 'gauche');
    if (c) {
      const b = boiteEnglobante({ primitives: c.dessin.primitives, connexions: [] });
      const mt = 0.4;
      const vbL = b.l + 2 * mt;
      const vbH = b.h + 2 * mt;
      const rond = c.dessin.primitives.find((p) => p.type === 'cercle');
      // Tous à la même échelle (même rond partout), entre celle des prises et l'ancienne (23/11/2026).
      const k = Math.min(rond?.type === 'cercle' ? 5.35 / rond.r : 44 / vbL, 50 / vbL, 60 / vbH);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(b.x - mt)} ${n2(b.y - mt)} ${n2(vbL)} ${n2(vbH)}" width="${n2(vbL * k)}" height="${n2(vbH * k)}" style="color:#111111" aria-hidden="true">${dessinVersGroupeSvg(c.dessin)}</svg>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(d.x - m)} ${n2(d.y - m)} ${n2(d.l + 2 * m)} ${n2(d.h + 2 * m)}" width="44" height="28" style="color:#111111" aria-hidden="true"><g transform="translate(${n2(d.dx)} ${n2(d.dy)})">${d.svg}</g></svg>`;
}

/** Centre et rayon (mm réels) du rond d'un interrupteur posé, s'il en a un. */
export function rondSurPlan(v: { place: SymbolePlace; placable: Placable }, f: number): { centre: Point; r: number } | null {
  const d = selonOrientation(dessinLocal(v.placable.noeud, v.placable.mural), v.place, v.placable.mural);
  if (!d?.rond) return null;
  const s = v.place;
  const g = f * (s.taille ?? 1);
  const q = { x: d.rond.cx * (s.miroirH ? -1 : 1) * g, y: d.rond.cy * (s.miroirV ? -1 : 1) * g };
  return { centre: ajouter(s.position, tourner(q, { x: 0, y: 0 }, s.rotation)), r: d.rond.r * g };
}

/** Distance (en largeurs de symbole, d'un milieu à l'autre) à laquelle un symbole amené rejoint un bloc. */
export const ATTIRANCE_BLOC = 2.5;

/** Même sens (contre le même mur), à un degré près et quel que soit le tour (-90° = 270°). */
export function memeSens(r1: number, r2: number): boolean {
  return Math.abs(((((r1 - r2) % 360) + 540) % 360) - 180) < 1;
}

/** Prise (de courant ou de communication) : sur un même bloc, elle reste contre le mur. */
export function estPrise(n: Noeud): boolean {
  return n.type === 'prise' || n.type === 'prise-data';
}

/**
 * Rangement d'un symbole posé à la main contre un mur, comme sur un vrai bloc :
 * - la prise reste contre le mur ; une prise posée sur des interrupteurs prend leur place et ceux-ci
 *   passent devant elle ;
 * - les interrupteurs (boutons, détecteurs…) du même bloc se serrent au maximum, deux par rangée
 *   (3 : deux côte à côte et un devant ; 4 : deux et deux…), devant la prise s'il y en a une ;
 *   deux interrupteurs seuls, sans prise : l'un au-dessus de l'autre ;
 * - loin de tout bloc, il ne fait qu'éviter de recouvrir un voisin (voir `ecarterLeLongDuMur`).
 * `pousses` : nouvelles places des symboles déjà posés que le rangement a déplacés (ou mis dans le
 * bloc). Tous les symboles du bloc reçoivent le même `bloc` : ensuite, ils se déplacent ensemble.
 */
export function rangerContreLeMur(
  s: SymbolePlace,
  p: Placable,
  f: number,
  voisins: readonly SymboleDessine[],
  /** Deux interrupteurs seuls côte à côte le long du mur (double 2D), au lieu de l'un au-dessus de l'autre. */
  coteACote = false,
  /** Contours des murs de la page (coller.ts) : le symbole écarté d'un voisin n'y entre pas. */
  murs: readonly (readonly Point[])[] = [],
): { place: SymbolePlace; pousses: SymbolePlace[] } {
  const d = dessinerPose(s, p, f, '');
  const { bloc: _ancienBloc, ...horsBloc } = s;
  const seul = () => ({
    place: ecarterLeLongDuMur(
      horsBloc,
      p,
      f,
      voisins.map((v) => v.coins),
      { murs },
    ),
    pousses: [],
  });
  // Plus de blocs d'interrupteurs (demande de l'utilisateur du 28/10/2026) : chaque symbole reste où
  // on le pose, en évitant seulement de recouvrir un voisin. Seule exception : les deux va-et-vient
  // d'un double 2D, posés côte à côte d'un seul toucher.
  if (!d || !p.mural || !coteACote) return seul();
  const a = (s.rotation * Math.PI) / 180;
  const long = { x: -Math.sin(a), y: Math.cos(a) };
  const travers = { x: Math.cos(a), y: Math.sin(a) }; // vers la pièce
  const etendue = (c: readonly Point[], u: Point) => {
    const v = c.map((m) => m.x * u.x + m.y * u.y);
    return [Math.min(...v), Math.max(...v)] as const;
  };
  const [a0, a1] = etendue(d.coins, long);
  const [t0, t1] = etendue(d.coins, travers);
  const largeur = a1 - a0;
  const profondeur = t1 - t0;
  // Bloc : symboles du même mur (même sens, à quelques rangées du mur au plus) proches du point visé,
  // de proche en proche.
  const memeMur = voisins.filter((v) => {
    if (!v.placable.mural || !memeSens(v.place.rotation, s.rotation)) return false;
    const [u0] = etendue(v.coins, travers);
    return u0 >= t0 - profondeur && u0 <= t0 + 4 * profondeur;
  });
  const milieu = (v: { coins: readonly Point[] }) => {
    const [b0, b1] = etendue(v.coins, long);
    return (b0 + b1) / 2;
  };
  const bloc: SymboleDessine[] = [];
  // Le symbole amené est attiré d'assez loin (deux largeurs et demie : on n'a pas besoin de viser
  // juste) ; ensuite, seuls les voisins qui touchent déjà le bloc en font partie.
  const centres = [{ c: (a0 + a1) / 2, r: ATTIRANCE_BLOC * largeur }];
  for (let ajoute = true; ajoute;) {
    ajoute = false;
    for (const v of memeMur)
      if (!bloc.includes(v) && centres.some(({ c, r }) => Math.abs(milieu(v) - c) <= r)) {
        bloc.push(v);
        centres.push({ c: milieu(v), r: 1.1 * largeur });
        ajoute = true;
      }
  }
  if (!bloc.length) return seul();
  const prises = bloc.filter((v) => estPrise(v.placable.noeud));
  const commandes = bloc.filter((v) => !estPrise(v.placable.noeud));
  if (estPrise(p.noeud) && prises.length) return seul();
  const jeu = 0.15 * f;
  // Rangées des interrupteurs : devant la prise (la nouvelle ou celle du bloc), sinon contre le mur.
  const prise = estPrise(p.noeud) ? { coins: d.coins } : prises[0];
  const ranges = estPrise(p.noeud) ? commandes : [...commandes, { place: s, placable: p, coins: d.coins }];
  if (!ranges.length) return seul();
  const tailles = ranges.map((v) => [etendue(v.coins, long), etendue(v.coins, travers)] as const);
  const w = Math.max(...tailles.map(([[b0, b1]]) => b1 - b0));
  const h = Math.max(...tailles.map(([, [u0, u1]]) => u1 - u0));
  const base = prise ? etendue(prise.coins, travers)[1] + jeu : Math.min(t0, ...tailles.map(([, [u0]]) => u0));
  // Les déjà posés gardent leur ordre (rangée puis long du mur) ; le nouveau vient en dernier.
  const anciens = estPrise(p.noeud) ? ranges : ranges.slice(0, -1);
  const premier = anciens[0] ?? ranges[0]!;
  const sens = (a0 + a1) / 2 >= milieu(premier) ? 1 : -1;
  const ordre = [...anciens].sort((x, y) => {
    const dx = etendue(x.coins, travers)[0] - etendue(y.coins, travers)[0];
    return Math.abs(dx) > h / 2 ? dx : sens * (milieu(x) - milieu(y));
  });
  if (!estPrise(p.noeud)) ordre.push(ranges.at(-1)!);
  // Interrupteurs : serrés comme dans Trikker, les ronds à deux diamètres l'un de l'autre (les
  // manettes, parallèles, se glissent l'une à côté de l'autre). Autres symboles : côte à côte.
  const ronds = ordre.map((v) => rondSurPlan(v, f));
  const serres = ronds.every((r) => !!r);
  const rayon = serres ? Math.max(...ronds.map((r) => r!.r)) : 0;
  // Un permutateur (dessiné en X) a des manettes des deux côtés : elles croiseraient celles du
  // voisin, ses colonnes restent donc côte à côte.
  const permutateur = ordre.some((v) => v.placable.noeud.type === 'interrupteur' && v.placable.noeud.proprietes.type === 'permutateur');
  const pas = serres && !permutateur ? Math.min(4 * rayon, w + jeu) : w + jeu;
  // Au-dessus d'une prise : un rond d'écart, pour que les ronds ne touchent pas la prise.
  const audessus = prise && serres ? 2 * rayon : 0;
  const axe = (v: (typeof ordre)[number], i: number) => {
    const r = serres ? ronds[i] : null;
    return r ? r.centre.x * long.x + r.centre.y * long.y : milieu(v);
  };
  // Colonnes : centrées sur la prise, sinon la première reste où est le premier interrupteur.
  const c0 = prise ? milieu(prise) - (sens * pas) / 2 : axe(ordre[0]!, 0);
  const colonnes = [c0, c0 + sens * pas];
  // Interrupteurs : chaque rangée calée sur ses ronds (un simple et un va-et-vient côte à côte ont
  // leurs ronds à la même hauteur), avec la place pour le levier du bas d'un va-et-vient.
  const surRond = ordre.map((v, i) => {
    const r = serres ? ronds[i] : null;
    if (!r) return null;
    const tc = r.centre.x * travers.x + r.centre.y * travers.y;
    const [u0, u1] = etendue(v.coins, travers);
    return { tc, dessous: tc - u0, dessus: u1 - tc };
  });
  // Deux interrupteurs seuls (sans prise) : l'un au-dessus de l'autre, une seule colonne (demande de
  // l'utilisateur du 23/10/2026). Avec une prise, ou à partir de trois : deux par rangée. Double 2D :
  // côte à côte, serrés (demande du 26/10/2026).
  const parRangee = !prise && ordre.length === 2 && !coteACote ? 1 : 2;
  const niveaux: number[] = [];
  if (surRond.every((x) => !!x)) {
    const nb = Math.ceil(ordre.length / parRangee);
    const rangee = (k: number) => surRond.slice(parRangee * k, parRangee * k + parRangee) as { dessous: number; dessus: number }[];
    for (let k = 0; k < nb; k++) {
      const dessous = Math.max(...rangee(k).map((x) => x.dessous));
      niveaux.push(k === 0 ? base + audessus + dessous : niveaux[k - 1]! + Math.max(...rangee(k - 1).map((x) => x.dessus)) + jeu + dessous);
    }
  }
  const places = ordre.map((v, i) => {
    const rang = Math.floor(i / parRangee);
    const seulSurSaRangee = parRangee === 2 && i % 2 === 0 && i === ordre.length - 1 && ordre.length > 1;
    const c =
      parRangee === 1
        ? colonnes[0]!
        : seulSurSaRangee || (prise && ordre.length === 1)
          ? (colonnes[0]! + colonnes[1]!) / 2
          : colonnes[i % 2]!;
    const dl = c - axe(v, i);
    const dt = niveaux.length ? niveaux[rang]! - surRond[i]!.tc : base + audessus + rang * (h + jeu) - etendue(v.coins, travers)[0];
    return { ...v.place, position: ajouter(v.place.position, ajouter(fois(long, dl), fois(travers, dt))) };
  });
  const bouge = (x: SymbolePlace, y: SymbolePlace) => Math.hypot(x.position.x - y.position.x, x.position.y - y.position.y) > 0.5;
  // Un seul numéro pour tout le bloc : celui d'un bloc déjà là, sinon un nouveau.
  const id = bloc.find((v) => v.place.bloc)?.place.bloc ?? nouvelId();
  const avant = new Map(bloc.map((v) => [v.place.id, v.place]));
  const pousses = [
    ...places.filter((x) => x.id !== s.id),
    ...bloc.filter((v) => !places.some((x) => x.id === v.place.id)).map((v) => v.place),
  ]
    .filter((x) => x.bloc !== id || bouge(x, avant.get(x.id)!))
    .map((x) => ({ ...x, bloc: id }));
  return { place: { ...(places.find((x) => x.id === s.id) ?? s), bloc: id }, pousses };
}

/**
 * Symbole mural lâché loin de tout mur (plan sans murs) mais tout près d'un autre symbole mural :
 * il prend le même sens et se met sur la même ligne que lui, pour former un bloc avec lui.
 */
export function contreUnVoisin(s: SymbolePlace, p: Placable, f: number, voisins: readonly SymboleDessine[]): SymbolePlace | null {
  let proche: SymboleDessine | null = null;
  let dmin = Infinity;
  for (const v of voisins) {
    if (!v.placable.mural) continue;
    const dv = Math.hypot(v.place.position.x - s.position.x, v.place.position.y - s.position.y);
    if (dv < dmin) [proche, dmin] = [v, dv];
  }
  if (!proche) return null;
  const base = { ...s, rotation: proche.place.rotation };
  const d = dessinerPose(base, p, f, '');
  if (!d) return null;
  const a = (base.rotation * Math.PI) / 180;
  const etendue = (c: readonly Point[], u: Point) => {
    const v = c.map((m) => m.x * u.x + m.y * u.y);
    return [Math.min(...v), Math.max(...v)] as const;
  };
  const long = { x: -Math.sin(a), y: Math.cos(a) };
  const travers = { x: Math.cos(a), y: Math.sin(a) };
  const [b0, b1] = etendue(proche.coins, long);
  if (dmin > 1.5 * (b1 - b0)) return null;
  const dt = etendue(proche.coins, travers)[0] - etendue(d.coins, travers)[0];
  return { ...base, position: ajouter(base.position, fois(travers, dt)) };
}
