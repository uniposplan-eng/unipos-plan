// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Partir du plan : on pose d'abord prises, interrupteurs et points lumineux « à raccorder »
// (repère « ? », pas encore dans le schéma), puis on les attribue à un circuit. Le nœud garde
// son identifiant en passant dans le schéma : le symbole posé sur le plan reste lié tout seul.
// Un symbole déjà dans le schéma peut changer de circuit de la même façon (réattribuer).

import { creerNoeud } from '../modele/document';
import { estBoiteDAppareil, estPriseDAppareil, estProtection, typeElement } from '../modele/elements';
import { PAS_UN_POINT, parcourir, trouver } from '../modele/arbre';
import { ALIMENTATION_SEULE, numeroter, numerosDifferentiels } from '../modele/numerotation';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { ENTREES } from '../editeur/bibliotheque';
import { ajouterAuModule } from '../editeur/cables-module';
import { CABLE_FAIBLE, gardeSonCableFaible } from '../materiel/metre';
import { adressesDe } from '../schema/disposition';
import { relier } from './relier-adresse';
import { figerCommandes, LIGNE_ENSEMBLE, ligneDe, NUMERO_COMMANDE, relieeALaMain, sansMarque } from './relier-commande';

export { LIGNE_ENSEMBLE };

/** Marque d'un symbole libre posé « à raccorder » (retirée quand il entre dans le schéma). */
export const estARaccorder = (n: Noeud): boolean => n.proprietes.aRaccorder === true;

type Role = 'prise' | 'commande' | 'lumiere' | 'appareil';

export interface EntreeRaccorder {
  id: string;
  nom: string;
  type: string;
  proprietes: Record<string, unknown>;
}

const GROUPES: readonly {
  nom: string;
  role: Role;
  ids: readonly string[];
  noms?: readonly { id: string; nom: string }[];
  /** Appareils : posés seuls, sur une prise ou sur une boîte de connexion (choix au-dessus d'eux). */
  appareils?: boolean;
}[] = [
  {
    nom: 'Prises',
    role: 'prise',
    ids: [
      'prise',
      'prise-double',
      'prise-triple',
      'prise-quadruple',
      'prise-sans-terre',
      'prise-double-sans-terre',
      'prise-triple-sans-terre',
      'prise-quadruple-sans-terre',
      'prise-sans-enfant',
      'prise-sans-terre-sans-enfant',
      'prise-etanche',
      'prise-double-etanche',
      'prise-triple-etanche',
      'prise-quadruple-etanche',
      'prise-triphasee',
      'prise-usb',
      'prise-multiple-chiffre',
      'prise-triphasee-sans-neutre',
      'prise-interrupteur',
      'prise-verrouillage',
      'prise-rasoir',
    ],
  },
  {
    nom: 'Interrupteurs',
    role: 'commande',
    ids: [
      'interrupteur',
      'interrupteur-bipolaire',
      'interrupteur-tirette',
      'double-allumage',
      'va-et-vient',
      'va-et-vient-tirette',
      'permutateur',
      'double-va-et-vient',
      'interrupteur-etanche',
      'interrupteur-bipolaire-etanche',
      'va-et-vient-etanche',
      'gradateur',
      'interrupteur-volets',
      'interrupteur-tripolaire',
      'va-et-vient-bipolaire',
      'interrupteur-temoin',
      'interrupteur-signalisation',
      'interrupteur-retarde',
    ],
  },
  {
    nom: 'Éclairage',
    role: 'lumiere',
    ids: [
      'point-lumineux',
      'applique',
      'point-lumineux-etanche',
      'spot',
      'tube',
      'led',
      'ruban-led',
      'secours',
      'luminaire-interrupteur',
      'point-lumineux-detecteur',
      'spot-peu-divergent',
      'spot-divergent',
      'tube-2',
      'tube-3',
      'bloc-autonome',
      'signalisation',
    ],
  },
  {
    nom: 'Boutons-poussoirs',
    role: 'appareil',
    ids: [
      'bouton-poussoir',
      'bouton-poussoir-temoin',
      'bouton-poussoir-variateur',
      'bouton-poussoir-volets',
      'bouton-poussoir-4',
      'bouton-poussoir-etanche',
      'bouton-poussoir-protege',
    ],
  },
  // Tous les autres symboles du schéma qui ont leur place dans une pièce (demande de l'utilisateur du
  // 21/11/2026 : pouvoir faire tout le plan avant le schéma, domotique comprise). Seuls ceux que le
  // schéma numérote, plus l'onduleur et les panneaux (tiroir « Photovoltaïque »), qui restent sur le plan
  // depuis le 16/12/2026 : les autres (thermostat, interrupteur crépusculaire, batterie) quitteraient le plan une fois attribués. Un détecteur commande comme un interrupteur :
  // la lampe attribuée avec lui va derrière lui.
  {
    nom: 'Détecteurs',
    role: 'commande',
    ids: ['detecteur-mouvement', 'detecteur-general', 'detecteur-ir-radar', 'detecteur-actif'],
  },
  // Moteur de volet (demande de l'utilisateur du 21/11/2026 : l'interrupteur pour volets ne servait à
  // rien sans lui). Commandé comme une lampe : il se met derrière l'interrupteur attribué avec lui,
  // comme dans le circuit tout fait « Circuit volets électriques ».
  { nom: 'Volets', role: 'lumiere', ids: ['moteur'], noms: [{ id: 'moteur', nom: 'Moteur de volet' }] },
  // Appareils rangés par tiroir (sa demande du 2/12/2026 : tout était dans le même paquet ; les fours
  // et le frigo ensemble, le chauffage à part…). Posés seuls, sur une prise ou sur une boîte.
  {
    nom: 'Cuisine et électroménager',
    role: 'appareil',
    appareils: true,
    ids: [
      'cuisiniere',
      'four',
      'four-vapeur',
      'micro-ondes',
      'lave-vaisselle',
      'frigo',
      'congelateur',
      'hotte',
      'lave-linge',
      'seche-linge',
    ],
  },
  {
    nom: 'Chauffage et eau chaude',
    role: 'appareil',
    appareils: true,
    ids: [
      'chauffe-eau',
      'chauffe-eau-accumulation',
      'chauffage',
      'chauffage-ventilateur',
      'chauffage-noye',
      'accumulation',
      'accumulation-ventilateur',
      'pompe-chaleur',
      'chaudiere',
      'chaudiere-gaz',
      'chaudiere-gaz-ventilateur',
      'chaudiere-mazout',
      'chaudiere-solide',
      'chaudiere-electrique',
    ],
  },
  {
    nom: 'Autres appareils',
    role: 'appareil',
    appareils: true,
    ids: ['ventilateur', 'pompe', 'vanne', 'appareil', 'petit-appareil'],
  },
  {
    nom: 'Bornes de recharge',
    role: 'appareil',
    ids: ['borne-recharge', 'borne-recharge-7kw', 'borne-recharge-double', 'borne-recharge-22kw', 'borne-recharge-v2g'],
  },
  // Sa demande du 22/12/2026 : l'onduleur était introuvable tant qu'il n'était pas dans le schéma.
  { nom: 'Photovoltaïque', role: 'appareil', ids: ['onduleur', 'panneau-solaire'] },
  { nom: 'Alarme et sirènes', role: 'appareil', ids: ['sirene', 'sirene-autonome'] },
  {
    nom: 'Sonnerie et parlophone',
    role: 'appareil',
    ids: ['sonnerie', 'vibreur', 'trompe', 'parlophone', 'moniteur', 'numeroteur', 'haut-parleur', 'microphone', 'horloge', 'horloge-mere'],
  },
  { nom: 'Serrures', role: 'appareil', ids: ['gache', 'serrure', 'serrure-code', 'serrure-temps'] },
  // Domotique : chaque symbole est attribué au circuit choisi par l'utilisateur (bus des boutons,
  // sorties des lampes…), sans adresse ; les adresses se mettent ensuite dans le schéma, comme avant.
  {
    nom: 'Domotique',
    role: 'appareil',
    ids: [
      'domo-bouton',
      'ecran-tactile',
      'domo-interrupteur',
      'domo-gradateur',
      'domo-volets',
      'domo-prise',
      'domo-point-lumineux',
      'domo-moteur',
      'domo-extension',
      'domo-detection',
      'domo-programmee',
      'commande-sans-fil',
      'unite-commande',
    ],
  },
];

/** Symboles proposés dans la catégorie « À raccorder » du plan, par groupe. */
export const GROUPES_RACCORDER: readonly { nom: string; appareils?: boolean; entrees: EntreeRaccorder[] }[] = GROUPES.map((g) => ({
  nom: g.nom,
  ...(g.appareils ? { appareils: true } : {}),
  entrees: g.ids.flatMap((id) => {
    const e = ENTREES.find((x) => x.id === id);
    return e
      ? [
          {
            id: `raccorder:${id}`,
            nom: g.noms?.find((x) => x.id === id)?.nom ?? e.nom,
            type: e.modele.type,
            proprietes: { ...e.modele.proprietes, aRaccorder: true },
          },
        ]
      : [];
  }),
}));

/** Prise composée dans le tiroir « Prises » : les mêmes choix que dans le schéma (sa demande du 22/12/2026). */
export interface PriseComposee {
  nombre: number;
  terre: boolean;
  enfant: boolean;
  semiEtanche: boolean;
}
export const PRISE_COMPOSEE_DEPART: PriseComposee = { nombre: 1, terre: true, enfant: true, semiEtanche: false };
/** Comme dans le schéma (symbole « prise », champ « Nombre de prises »). */
export const NOMBRE_PRISES_MAX = 10;
export function poseePrise(c: PriseComposee): { id: string; type: string; proprietes: Record<string, unknown> } {
  return {
    id: `prise-composee:${c.nombre}${c.terre ? 't' : ''}${c.enfant ? 'e' : ''}${c.semiEtanche ? 'h' : ''}`,
    type: 'prise',
    proprietes: { ...c, aRaccorder: true },
  };
}

/** Appareil posé seul, avec une prise ou avec une boîte de connexion (choix au-dessus des appareils). */
export type RaccordAppareil = 'rien' | 'prise' | 'boite';

/**
 * Ce que pose un appareil de « À raccorder » (demande de l'utilisateur du 21/11/2026 : four et
 * lave-vaisselle sur leur prise, cuisinière sur sa boîte de connexion) : l'appareil seul, ou la
 * prise (ou la boîte) avec l'appareil derrière elle, un seul point, comme « Assembler ».
 */
export function poseAppareil(
  l: EntreeRaccorder,
  avec: RaccordAppareil,
): { id: string; type: string; proprietes: Record<string, unknown>; enfants?: { type: string; proprietes: Record<string, unknown> }[] } {
  const raccord = avec === 'rien' ? undefined : ENTREES.find((x) => x.id === (avec === 'prise' ? 'prise' : 'boite-connexion'));
  if (!raccord) return { id: l.id, type: l.type, proprietes: l.proprietes };
  const { aRaccorder: _, ...proprietes } = l.proprietes;
  return {
    id: `${l.id}:${avec}`,
    type: raccord.modele.type,
    proprietes: { ...raccord.modele.proprietes, aRaccorder: true },
    enfants: [{ type: l.type, proprietes }],
  };
}

// ----- Commandes complètes posées d'un seul choix (2D, 3D, 4D, 2x2D) ---------------------------

/**
 * Une étape d'une commande complète : le symbole posé à ce clic. `ligne` : lampe commandée (2x2D :
 * 1 ou 2) ; `double` : deux va-et-vient côte à côte d'un seul clic (le premier pour la lampe 1).
 */
export interface EtapeEnsemble {
  entree: string;
  nom: string;
  ligne?: number;
  double?: boolean;
}

export interface EnsembleRaccorder {
  id: string;
  nom: string;
  /** Nom court dans la barre du bas pendant la pose (« 3D complet »). */
  titre: string;
  etapes: readonly EtapeEnsemble[];
}

const etape = (entree: string, nom: string, plus: Partial<EtapeEnsemble> = {}): EtapeEnsemble => ({ entree, nom, ...plus });

/**
 * Commandes complètes de la catégorie « À raccorder » (demande de l'utilisateur du 20/11/2026) :
 * chaque clic sur le plan pose le symbole suivant, et à la fin tous sont choisis, prêts pour
 * « Attribuer à un circuit ». Les va-et-vient et les permutateurs se rangent ensuite seuls en
 * chaîne (voir chainer) ; le 2x2D donne deux lignes, une par lampe, comme le double 2D de la
 * bibliothèque du schéma (le RGIE n'a pas de symbole « double va-et-vient »).
 */
export const ENSEMBLES_RACCORDER: readonly EnsembleRaccorder[] = [
  {
    id: '2d',
    nom: '2D complet (2 va-et-vient et la lampe)',
    titre: '2D complet',
    etapes: [etape('va-et-vient', '1er va-et-vient'), etape('va-et-vient', '2e va-et-vient'), etape('point-lumineux', 'la lampe')],
  },
  {
    id: '3d',
    nom: '3D complet (2 va-et-vient, 1 permutateur et la lampe)',
    titre: '3D complet',
    etapes: [
      etape('va-et-vient', '1er va-et-vient'),
      etape('permutateur', 'le permutateur'),
      etape('va-et-vient', '2e va-et-vient'),
      etape('point-lumineux', 'la lampe'),
    ],
  },
  {
    id: '4d',
    nom: '4D complet (2 va-et-vient, 2 permutateurs et la lampe)',
    titre: '4D complet',
    etapes: [
      etape('va-et-vient', '1er va-et-vient'),
      etape('permutateur', '1er permutateur'),
      etape('permutateur', '2e permutateur'),
      etape('va-et-vient', '2e va-et-vient'),
      etape('point-lumineux', 'la lampe'),
    ],
  },
  {
    id: '2x2d',
    nom: '2x2D complet (2 doubles va-et-vient et 2 lampes)',
    titre: '2x2D complet',
    etapes: [
      etape('va-et-vient', '1er endroit, les deux va-et-vient côte à côte', { double: true }),
      etape('va-et-vient', '2e endroit, les deux va-et-vient côte à côte', { double: true }),
      etape('point-lumineux', 'la lampe 1', { ligne: 1 }),
      etape('point-lumineux', 'la lampe 2', { ligne: 2 }),
    ],
  },
];

/** Commande complète en cours de pose : son étape, sa marque commune et les symboles déjà posés. */
export interface PoseEnsemble {
  id: string;
  etape: number;
  cle: string;
  poses: readonly string[];
}

/** Symbole « à raccorder » de l'étape `pose.etape` (proprietes : celles du nœud à poser). */
export function symboleEtape(pose: PoseEnsemble, ligne?: number): { type: string; proprietes: Record<string, unknown> } | null {
  const ens = ENSEMBLES_RACCORDER.find((x) => x.id === pose.id);
  const et = ens?.etapes[pose.etape];
  const entree = et && ENTREES.find((x) => x.id === et.entree);
  if (!et || !entree) return null;
  const l = ligne ?? et.ligne ?? 1;
  return {
    type: entree.modele.type,
    proprietes: { ...entree.modele.proprietes, aRaccorder: true, [LIGNE_ENSEMBLE]: `${pose.cle}:${l}` },
  };
}

const commandeDe = (n: Noeud): string => ligneDe(n).split(':')[0] ?? '';

function sansLigneEnsemble(n: Noeud, parent?: Noeud): Noeud {
  if (parent && role(parent) !== 'commande') {
    // Ligne pas encore complète (interrupteurs sans lampe, ou lampe seule) : marque gardée.
    if (role(n) === 'commande' && !deplierChaine(n).bout.some(estAuBout)) return n;
    if (estLumiere(n) && n.enfants.length === 0) return n;
  }
  const enfants = n.enfants.map((e) => sansLigneEnsemble(e, n));
  if (!(LIGNE_ENSEMBLE in n.proprietes) && enfants.every((e, i) => e === n.enfants[i])) return n;
  const { [LIGNE_ENSEMBLE]: _, [NUMERO_COMMANDE]: _n, ...proprietes } = n.proprietes;
  return { ...n, proprietes, enfants };
}

/** Rôle de chaque type, retenu : chercher dans toute la bibliothèque pour chaque nœud prenait 80 ms par attribution. */
const roles = new Map<string, Role>();

/** Rôle d'un nœud dans un circuit : les commandes reçoivent les points lumineux. */
function role(n: Noeud): Role {
  if (n.type === 'interrupteur') return 'commande';
  let r = roles.get(n.type);
  if (!r) {
    const g = GROUPES.find((x) => x.ids.some((id) => ENTREES.find((e) => e.id === id)?.modele.type === n.type));
    roles.set(n.type, (r = g?.role ?? 'appareil'));
  }
  return r;
}
const estLumiere = (n: Noeud) => role(n) === 'lumiere';
/** Ce qui peut être au bout d'une ligne : un point lumineux, un volet, ou l'appareil relié à la main. */
const estAuBout = (n: Noeud) => n.type !== 'cable' && role(n) !== 'commande';

export interface CircuitExistant {
  lettre: string;
  protectionId: string;
}

/** Circuits du schéma qui portent une lettre (A, B, 1/C…), dans l'ordre du schéma. */
export function circuitsExistants(racine: Noeud): CircuitExistant[] {
  const reperes = numeroter(racine);
  const liste: CircuitExistant[] = [];
  parcourir(racine, (n) => {
    const r = reperes.get(n.id);
    // Chaque disjoncteur, même si deux portent la même lettre (lettres imposées en double, 23/11/2026).
    if (r?.porteLettre && r.circuit) liste.push({ lettre: r.circuit, protectionId: n.id });
  });
  return liste;
}

export interface DefautsCircuit {
  calibrePrises: number;
  calibreEclairage: number;
  typeCable: string;
}

const typeInter = (n: Noeud) => (n.type === 'interrupteur' ? String(n.proprietes.type ?? '') : '');
const estVaEtVient = (n: Noeud) => typeInter(n) === 'va-et-vient';
const estPermutateur = (n: Noeud) => typeInter(n) === 'permutateur';

/** Ordre de la chaîne : les permutateurs toujours entre deux va-et-vient (3 directions et plus). */
function ordonner(commandes: Noeud[]): Noeud[] {
  const permutateurs = commandes.filter(estPermutateur);
  const autres = commandes.filter((n) => !estPermutateur(n));
  if (permutateurs.length === 0 || autres.length === 0) return commandes;
  return [autres[0]!, ...permutateurs, ...autres.slice(1)];
}

/** Interrupteurs en chaîne, les points lumineux derrière le dernier. */
function chainer(commandes: Noeud[], lumieres: Noeud[]): Noeud {
  const [dernier, ...avant] = [...ordonner(commandes)].reverse();
  let chaine: Noeud = { ...dernier!, enfants: [...dernier!.enfants, ...lumieres] };
  for (const c of avant) chaine = { ...c, enfants: [...c.enfants, chaine] };
  return chaine;
}

/**
 * Relié à la main (22/12/2026) : la prise ou le ventilateur que l'interrupteur commande va derrière lui,
 * comme une lampe, quel que soit l'endroit du circuit où il arrive.
 */
const commandeParRelation = (n: Noeud, noeuds: readonly Noeud[]): boolean =>
  role(n) !== 'commande' &&
  n.type !== 'bouton-poussoir' &&
  relieeALaMain(ligneDe(n)) &&
  noeuds.some((c) => role(c) === 'commande' && ligneDe(c) === ligneDe(n));

/** Appareils dans l'ordre de pose ; interrupteurs en chaîne, les points lumineux derrière le dernier. */
function brancher(noeuds: Noeud[]): Noeud[] {
  // 2x2D : une ligne par lampe, chacune avec ses va-et-vient.
  const lignes = [...new Set(noeuds.map(ligneDe).filter(Boolean))];
  if (lignes.length > 1) {
    const seuls = noeuds.filter((n) => !ligneDe(n));
    return [...(seuls.length ? brancher(seuls) : []), ...lignes.flatMap((l) => brancher(noeuds.filter((n) => ligneDe(n) === l)))];
  }
  // Une commande et des interrupteurs qui n'en font pas partie : chacun sa ligne, sauf le permutateur ou
  // le va-et-vient qui la complète (comme attribué plus tard, voir chaineQuiAccueille).
  const etrangers = noeuds.filter((n) => role(n) === 'commande' && !ligneDe(n));
  if (etrangers.length && noeuds.some((n) => role(n) === 'commande' && ligneDe(n))) {
    const ensemble = brancher(noeuds.filter((n) => ligneDe(n)));
    if (chaineQuiAccueille(ensemble, etrangers) < 0) return [...brancher(noeuds.filter((n) => !ligneDe(n))), ...ensemble];
  }
  const commandes = noeuds.filter((n) => role(n) === 'commande');
  const derriere = (n: Noeud) =>
    commandes.length > 0 && role(n) !== 'commande' && relieeALaMain(ligneDe(n)) && n.type !== 'bouton-poussoir';
  const autres = noeuds.filter((n) => (role(n) === 'prise' || role(n) === 'appareil') && !derriere(n));
  const lumieres = noeuds.filter((n) => role(n) === 'lumiere' || derriere(n));
  // Onduleur et panneaux attribués ensemble : les panneaux derrière lui, comme dans la bibliothèque.
  const onduleur = autres.find((n) => n.type === 'onduleur');
  const panneaux = autres.filter((n) => n.type === 'panneau-solaire');
  if (onduleur && panneaux.length) {
    const suite = autres.filter((n) => !panneaux.includes(n));
    return brancher([
      ...suite.map((n) => (n === onduleur ? { ...n, enfants: [...n.enfants, ...panneaux] } : n)),
      ...commandes,
      ...lumieres,
    ]);
  }
  if (commandes.length === 0) return [...autres, ...lumieres];
  return [...autres, chainer(commandes, lumieres)];
}

/** Chaîne d'interrupteurs qui part de `tete` : ses interrupteurs et ce qui pend au bout. */
function deplierChaine(tete: Noeud): { commandes: Noeud[]; bout: Noeud[] } {
  const commandes: Noeud[] = [];
  const bout: Noeud[] = [];
  let n: Noeud | undefined = tete;
  while (n) {
    const suite: Noeud | undefined = n.enfants.find((e) => role(e) === 'commande');
    commandes.push({ ...n, enfants: [] });
    bout.push(...n.enfants.filter((e) => e !== suite));
    n = suite;
  }
  return { commandes, bout };
}

/**
 * Ajoute les symboles derrière le câble d'un circuit existant. Un va-et-vient (ou un permutateur)
 * attribué seul rejoint le va-et-vient resté seul dans ce circuit, et un permutateur seul se glisse
 * entre deux va-et-vient : la chaîne se complète (va-et-vient → permutateurs → va-et-vient →
 * points lumineux), même en plusieurs fois.
 */
function brancherDans(existants: readonly Noeud[], noeuds: Noeud[]): Noeud[] {
  // Panneaux attribués après leur onduleur : derrière lui, s'il n'en a pas encore.
  const panneaux = noeuds.filter((n) => n.type === 'panneau-solaire');
  const libre = existants.findIndex((n) => n.type === 'onduleur' && !contientType(n, 'panneau-solaire'));
  if (panneaux.length && libre >= 0 && !noeuds.some((n) => n.type === 'onduleur')) {
    const suite = existants.map((n, i) => (i === libre ? { ...n, enfants: [...n.enfants, ...panneaux] } : n));
    const reste = noeuds.filter((n) => !panneaux.includes(n));
    return reste.length ? brancherDans(suite, reste) : suite;
  }
  const nouvelles = noeuds.filter((n) => role(n) === 'commande');
  const i = chaineQuiAccueille(existants, nouvelles);
  if (i < 0) return [...existants, ...brancher(noeuds)];
  const { commandes, bout } = deplierChaine(existants[i]!);
  const ajout = nouvelles.map(deplierChaine);
  const lumieres = noeuds.filter((n) => role(n) === 'lumiere' || commandeParRelation(n, noeuds));
  const autres = noeuds.filter((n) => role(n) !== 'commande' && !lumieres.includes(n));
  const enfants = existants.slice();
  enfants[i] = chainer([...commandes, ...ajout.flatMap((a) => a.commandes)], [...bout, ...ajout.flatMap((a) => a.bout), ...lumieres]);
  return [...enfants, ...autres];
}

/**
 * Lampes et interrupteurs attribués en plusieurs fois (retour de l'utilisateur du 21/11/2026 : les
 * lampes attribuées après leurs interrupteurs se mettaient sur une ligne à part). Une chaîne
 * d'interrupteurs encore sans lampe reçoit la lampe de la même commande complète (même marque),
 * puis, à défaut, les lampes sans marque qui arrivent maintenant (`arrivees`) : toutes s'il n'y a
 * qu'une chaîne sans lampe, sinon une par chaîne, dans l'ordre.
 */
function apparier(lignes: readonly Noeud[], arrivees: ReadonlySet<string>): Noeud[] {
  let liste = lignes.slice();
  const sansLampe = (e: Noeud) => role(e) === 'commande' && !deplierChaine(e).bout.some(estAuBout);
  const seules = () => liste.filter((x) => estLumiere(x) && x.enfants.length === 0);
  const donner = (c: Noeud, lampes: Noeud[]) => {
    const { commandes, bout } = deplierChaine(c);
    const complete = chainer(commandes, [...bout, ...lampes]);
    liste = liste.filter((x) => !lampes.includes(x)).map((x) => (x === c ? complete : x));
  };
  for (const c of liste.filter(sansLampe)) {
    const marques = new Set(deplierChaine(c).commandes.map(ligneDe).filter(Boolean));
    const lampes = seules().filter((x) => marques.has(ligneDe(x)));
    if (lampes.length) donner(c, lampes);
  }
  const chaines = liste.filter(sansLampe);
  const lampes = seules().filter((x) => !ligneDe(x) && arrivees.has(x.id));
  if (chaines.length === 1 && lampes.length) donner(chaines[0]!, lampes);
  else chaines.forEach((c, i) => lampes[i] && donner(c, [lampes[i]!]));
  return liste;
}

/** Ligne de `existants` dont la chaîne de va-et-vient attend `nouvelles` (−1 s'il n'y en a pas). */
function chaineQuiAccueille(existants: readonly Noeud[], nouvelles: readonly Noeud[]): number {
  if (nouvelles.length === 0 || !nouvelles.every((n) => estVaEtVient(n) || estPermutateur(n))) return -1;
  const vaEtVient = nouvelles.filter(estVaEtVient).length;
  return existants.findIndex((e) => {
    if (role(e) !== 'commande' || nouvelles.some((n) => contient(e, n.id))) return false;
    const present = deplierChaine(e).commandes.filter(estVaEtVient).length;
    return (present === 1 && vaEtVient <= 1) || (present === 2 && vaEtVient === 0);
  });
}

/**
 * Lignes d'un circuit qu'on peut choisir pour y joindre des interrupteurs ou des points lumineux
 * (têtes des lignes derrière son câble : chaîne d'interrupteurs ou point lumineux).
 */
export function lignesCircuit(racine: Noeud, protection: string): Noeud[] {
  return (cableDe(racine, protection)?.enfants ?? []).filter((e) => role(e) === 'commande' || role(e) === 'lumiere');
}

/** Joint des interrupteurs et ce qu'ils commandent (points lumineux, prise reliée) à la ligne `tete` (même numéro). */
function joindre(tete: Noeud, noeuds: Noeud[]): Noeud {
  const ajout = noeuds.filter((n) => role(n) === 'commande').map(deplierChaine);
  const nouvelles = ajout.flatMap((a) => a.commandes);
  const bouts = [...ajout.flatMap((a) => a.bout), ...noeuds.filter((n) => role(n) !== 'commande')];
  if (role(tete) === 'commande') {
    const { commandes, bout } = deplierChaine(tete);
    return chainer([...commandes, ...nouvelles], [...bout, ...bouts]);
  }
  return nouvelles.length ? chainer(nouvelles, [tete, ...bouts]) : { ...tete, enfants: [...tete.enfants, ...bouts] };
}

const contientType = (n: Noeud, type: string): boolean => n.type === type || n.enfants.some((e) => contientType(e, type));

/** Câble d'un circuit (sous sa protection), s'il en a un. */
const cableDe = (racine: Noeud, protection: string) => trouver(racine, protection)?.noeud.enfants.find((e) => e.type === 'cable');

/** Où accrocher un nouveau circuit : le dernier différentiel 30 mA, sinon le différentiel général. */
export function parentNouveauCircuit(racine: Noeud): string {
  let d30: string | undefined;
  let general: string | undefined;
  let tableau: string | undefined;
  parcourir(racine, (n) => {
    if (n.type === 'differentiel' && n.proprietes.disjoncteur !== true) {
      if (Number(n.proprietes.sensibilite) <= 30) d30 = n.id;
      else general ??= n.id;
    }
    if (n.type === 'tableau') tableau ??= n.id;
  });
  return d30 ?? general ?? tableau ?? racine.id;
}

/** Choix « Sous le différentiel » d'un nouveau circuit : un nouveau 30 mA, pareil au dernier. */
export const NOUVEAU_DIFFERENTIEL = 'nouveau-differentiel';

export interface DifferentielPossible {
  id: string;
  /** « D2 ». */
  repere: string;
  sensibilite: number;
  /** Lettres des circuits juste derrière lui (pas ceux d'un autre différentiel plus bas). */
  circuits: string[];
}

/**
 * Différentiels sous lesquels un nouveau circuit fait depuis le plan peut aller (demande de
 * l'utilisateur du 2/11/2026 : avec deux 30 mA, savoir et choisir lequel reçoit le circuit), dans
 * l'ordre du schéma, avec les circuits qu'ils portent déjà.
 */
export function differentielsPossibles(racine: Noeud): DifferentielPossible[] {
  const reperes = numeroter(racine);
  const numeros = numerosDifferentiels(racine);
  const liste: DifferentielPossible[] = [];
  const aller = (n: Noeud, d: DifferentielPossible | undefined) => {
    let ici = d;
    if (n.type === 'differentiel' && n.proprietes.disjoncteur !== true) {
      ici = { id: n.id, repere: numeros.get(n.id) ?? '', sensibilite: Number(n.proprietes.sensibilite), circuits: [] };
      liste.push(ici);
    }
    const r = reperes.get(n.id);
    if (ici && r?.porteLettre && r.circuit && !ici.circuits.includes(r.circuit)) ici.circuits.push(r.circuit);
    n.enfants.forEach((e) => aller(e, ici));
  };
  aller(racine, undefined);
  return liste;
}

/**
 * Ajoute un 30 mA juste après le dernier 30 mA du schéma, avec ses valeurs (pôles, calibre, type) :
 * l'électricien le demande en choisissant « Nouveau différentiel 30 mA ». Sans 30 mA, celui de la
 * bibliothèque, sous le différentiel général (ou le coffret). Renvoie le schéma et son identifiant.
 */
export function ajouterDifferentiel(racine: Noeud): { schema: Noeud; id: string } {
  let dernier: Noeud | undefined;
  parcourir(racine, (n) => {
    if (n.type === 'differentiel' && n.proprietes.disjoncteur !== true && Number(n.proprietes.sensibilite) <= 30) dernier = n;
  });
  const { repere: _, ...valeurs } = dernier?.proprietes ?? {};
  const nouveau = creerNoeud('differentiel', dernier ? valeurs : { sensibilite: 30, calibre: 40 });
  const place = dernier ? trouver(racine, dernier.id) : null;
  const schema = place?.parent
    ? ajouterSous(racine, place.parent.id, (p) => ({
        ...p,
        enfants: [...p.enfants.slice(0, place.index + 1), nouveau, ...p.enfants.slice(place.index + 1)],
      }))
    : ajouterSous(racine, parentNouveauCircuit(racine), (p) => ({ ...p, enfants: [...p.enfants, nouveau] }));
  return { schema, id: nouveau.id };
}

export function ajouterSous(n: Noeud, parentId: string, ajout: (p: Noeud) => Noeud): Noeud {
  if (n.id === parentId) return ajout(n);
  return { ...n, enfants: n.enfants.map((e) => ajouterSous(e, parentId, ajout)) };
}

/** Ce qui ne change jamais de circuit : protections, câbles, tableau, compteur, terre. */
const FIXES: ReadonlySet<string> = new Set([
  'origine',
  'cable',
  'tableau',
  'compteur',
  'terre',
  'barrette-terre',
  'borne',
  'jeu-de-barres',
  'bornier',
]);

/** Un symbole du schéma posé sur le plan peut-il être réattribué à un autre circuit ? */
export function reattribuable(n: Noeud): boolean {
  return !FIXES.has(n.type) && !estProtection(typeElement(n.type), n.proprietes);
}

const contient = (n: Noeud, id: string): boolean => n.id === id || n.enfants.some((e) => contient(e, id));

/**
 * Retire du schéma les nœuds `ids` (rangés dans `sortis`). Un interrupteur seul sur sa ligne
 * emporte ce qu'il commande ; les autres (dont un va-et-vient pris dans une chaîne) laissent leur
 * suite à leur place (le circuit n'est pas coupé, la lampe reste avec l'autre va-et-vient).
 */
function retirer(n: Noeud, ids: ReadonlySet<string>, sortis: Map<string, Noeud>): Noeud {
  const enfants: Noeud[] = [];
  let retire = false;
  for (const e of n.enfants) {
    const traite = retirer(e, ids, sortis);
    // Câble ponté vers le point suivant (5/12/2026), ou câble à lui seul depuis un module, dont tous
    // les points sont partis : il part aussi.
    if (
      !ids.has(e.id) &&
      e.type === 'cable' &&
      e.enfants.length > 0 &&
      traite.enfants.length === 0 &&
      (!PAS_UN_POINT.has(n.type) || n.type === 'module')
    )
      continue;
    if (!ids.has(e.id)) enfants.push(traite);
    else if (role(e) === 'commande' && role(n) !== 'commande' && !traite.enfants.some((c) => role(c) === 'commande')) {
      // Le bouton part seul : le câble ponté vers le suivant reste dans le circuit.
      retire = true;
      sortis.set(e.id, { ...traite, enfants: traite.enfants.filter((c) => c.type !== 'cable') });
      enfants.push(...traite.enfants.filter((c) => c.type === 'cable'));
    } else {
      retire = true;
      sortis.set(e.id, { ...traite, enfants: [] });
      enfants.push(...traite.enfants);
    }
  }
  // Point ponté parti (seul point de ce câble, sa seule suite était son câble ponté) : le câble qui y
  // menait rejoint directement le suivant.
  const seul = n.enfants[0];
  const pont =
    !!seul &&
    n.enfants.length === 1 &&
    ids.has(seul.id) &&
    !PAS_UN_POINT.has(seul.type) &&
    seul.enfants.length === 1 &&
    seul.enfants[0]!.type === 'cable';
  if (retire && pont && n.type === 'cable' && enfants.length === 1 && enfants[0]!.type === 'cable')
    return { ...n, enfants: enfants[0]!.enfants };
  return { ...n, enfants };
}

/**
 * Fait entrer dans le schéma les symboles « à raccorder » (identifiants des nœuds, dans l'ordre
 * de pose) : dans un circuit existant (derrière son câble), ou dans un nouveau circuit
 * (disjoncteur + câble, 16 A / 1,5 mm² s'il y a de l'éclairage, sinon 20 A / 2,5 mm²). Les
 * symboles déjà dans le schéma quittent leur circuit pour celui-là. `ligne` (circuit existant) :
 * tête de la ligne à rejoindre (même numéro, ex. A2), « nouvelle » pour une ligne à part, rien
 * pour le choix automatique.
 */
export function attribuer(
  d: DocumentUnipos,
  ids: readonly string[],
  cible: string | null,
  defauts: DefautsCircuit,
  ligne?: string,
  /** Nouveau circuit : le différentiel qui le reçoit (sinon le dernier 30 mA), ou NOUVEAU_DIFFERENTIEL. */
  sous?: string,
): DocumentUnipos {
  // Les commandes qui restent sur le plan gardent leur numéro et leur couleur.
  const libres = figerCommandes(d.plan.libres);
  // Un symbole d'une commande complète (2D… 2x2D) pas encore attribuée emmène les autres : on peut
  // l'attribuer plus tard en choisissant un seul de ses symboles (demande du 21/11/2026).
  const demandes = new Set(ids);
  const cles = new Set(
    d.plan.libres
      .filter((n) => demandes.has(n.id) && estARaccorder(n))
      .map(commandeDe)
      .filter(Boolean),
  );
  const freres = d.plan.libres.filter((n) => estARaccorder(n) && cles.has(commandeDe(n)) && !demandes.has(n.id)).map((n) => n.id);
  const uniques = [...demandes, ...freres];
  // Alimentation du bus et module domotique sur le même disjoncteur (sa remarque du 5/12/2026 au
  // soir) : les boutons vont au bus, les lampes derrière le module ; jamais mélangés.
  const deux = cible && !ligne ? modulesDomotique(cableDe(d.schema, cible)) : undefined;
  if (deux) {
    const noeudDe = (id: string) => trouver(d.schema, id)?.noeud ?? d.plan.libres.find((n) => n.id === id);
    const entrees = uniques.filter((id) => {
      const n = noeudDe(id);
      return !!n && entreeDomotique(n);
    });
    if (entrees.length > 0 && entrees.length < uniques.length) {
      const reste = uniques.filter((id) => !entrees.includes(id));
      // Reliés à la main de part et d'autre (un bouton et sa lampe) : chacun va de son côté comme sans
      // liaison ; elle devient l'adresse commune, celle qui dit dans la domotique quel bouton commande quoi.
      const lignes = new Map<string, string[]>();
      for (const n of libres) {
        const l = uniques.includes(n.id) && estARaccorder(n) ? ligneDe(n) : '';
        if (l) lignes.set(l, [...(lignes.get(l) ?? []), n.id]);
      }
      const partagees = [...lignes].filter(([, m]) => m.some((id) => entrees.includes(id)) && m.some((id) => reste.includes(id)));
      const avecInterrupteur = (m: readonly string[]) =>
        m.some((id) => reste.includes(id) && libres.some((n) => n.id === id && role(n) === 'commande'));
      const delies = new Set(partagees.flatMap(([, m]) => m.filter((id) => entrees.includes(id) || !avecInterrupteur(m))));
      const sansLien = { ...d, plan: { ...d.plan, libres: libres.map((n) => (delies.has(n.id) ? sansMarque(n) : n)) } };
      const range = attribuer(attribuer(sansLien, entrees, cible, defauts), reste, cible, defauts);
      return partagees.reduce((x, [l, m]) => (relieeALaMain(l) ? relier(x, m) : x), range);
    }
  }
  const reperes = numeroter(d.schema);
  const lettreCible = cible ? reperes.get(cible)?.circuit : undefined;
  const aDeplacer = new Set<string>();
  parcourir(d.schema, (n) => {
    if (!uniques.includes(n.id) || !reattribuable(n) || (cible && contient(n, cible))) return;
    // Déjà dans ce circuit : rien à faire, sauf pour un va-et-vient (ou un permutateur) sur sa
    // propre ligne, qui rejoint alors la chaîne restée incomplète du circuit (même numéro).
    if (ligne) {
      const tete = ligne !== 'nouvelle' ? trouver(d.schema, ligne)?.noeud : undefined;
      if (tete && contient(tete, n.id)) return; // déjà dans cette ligne
    } else if (lettreCible && reperes.get(n.id)?.circuit === lettreCible) {
      const cable = cableDe(d.schema, cible!);
      if (!cable || chaineQuiAccueille(cable.enfants, [n]) < 0) return;
    }
    aDeplacer.add(n.id);
  });
  const sortis = new Map<string, Noeud>();
  let schema = aDeplacer.size ? retirer(d.schema, aDeplacer, sortis) : d.schema;
  const choisis = uniques.flatMap((id): Noeud[] => {
    const deplace = sortis.get(id);
    if (deplace) return [deplace];
    const libre = libres.find((n) => n.id === id);
    if (!libre || !estARaccorder(libre)) return [];
    const { aRaccorder: _, ...proprietes } = libre.proprietes;
    return [{ ...libre, proprietes: gardeSonCableFaible(libre) ? { ...proprietes, [CABLE_FAIBLE]: true } : proprietes }];
  });
  if (choisis.length === 0) return d;

  const eclairage = choisis.some((n) => role(n) !== 'prise' && role(n) !== 'appareil');
  const section = eclairage ? 1.5 : 2.5;
  const nouveauCable = (enfants: Noeud[]) => creerNoeud('cable', { typeCable: defauts.typeCable, section, conduit: true }, enfants);
  const domotique = cible && !ligne ? arriveeDomotique(cableDe(schema, cible), choisis) : undefined;
  // Module dont les points sont pontés en câble, ou un câble par point (5/12/2026) : les nouveaux
  // arrivent au bout, câblés de la même façon.
  const moduleCable = domotique?.type === 'module' ? domotique : domotique && trouver(schema, domotique.id)?.parent;
  const cables = moduleCable?.type === 'module' ? ajouterAuModule(schema, moduleCable.id, brancher(choisis)) : undefined;
  if (cables) schema = cables;
  else if (domotique) {
    // Circuit domotique : derrière les sorties du module, ou sur le bus de l'alimentation.
    schema = ajouterSous(schema, domotique.id, (x) => ({
      ...x,
      enfants: apparier(brancherDans(x.enfants, choisis), new Set(choisis.map((n) => n.id))),
    }));
  } else if (cible) {
    schema = ajouterSous(schema, cible, (p) => {
      const i = p.enfants.findIndex((e) => e.type === 'cable');
      if (i < 0) return { ...p, enfants: [...p.enfants, nouveauCable(brancher(choisis))] };
      const enfants = p.enfants.slice();
      const existants = enfants[i]!.enfants;
      const j = ligne ? existants.findIndex((e) => e.id === ligne) : -1;
      let nouveaux: Noeud[];
      if (j >= 0) {
        const joints = choisis.filter((n) => role(n) === 'commande' || role(n) === 'lumiere' || commandeParRelation(n, choisis));
        nouveaux = existants.slice();
        nouveaux[j] = joindre(existants[j]!, joints);
        nouveaux.push(...brancher(choisis.filter((n) => !joints.includes(n))));
      } else if (ligne === 'nouvelle') nouveaux = [...existants, ...brancher(choisis)];
      else nouveaux = apparier(brancherDans(existants, choisis), new Set(choisis.map((n) => n.id)));
      enfants[i] = { ...enfants[i]!, enfants: nouveaux };
      return { ...p, enfants };
    });
  } else {
    const calibre = eclairage ? defauts.calibreEclairage : defauts.calibrePrises;
    const disjoncteur = creerNoeud('disjoncteur', { calibre }, [nouveauCable(brancher(choisis))]);
    let parent = sous && sous !== NOUVEAU_DIFFERENTIEL && trouver(schema, sous) ? sous : parentNouveauCircuit(schema);
    if (sous === NOUVEAU_DIFFERENTIEL) ({ schema, id: parent } = ajouterDifferentiel(schema));
    schema = ajouterSous(schema, parent, (p) => ({ ...p, enfants: [...p.enfants, disjoncteur] }));
  }
  const pris = new Set(choisis.map((n) => n.id));
  schema = sansLigneEnsemble(schema);
  return { ...d, schema, plan: { ...d.plan, libres: libres.filter((n) => !pris.has(n.id)) } };
}

/**
 * Circuit domotique (essai demandé par l'utilisateur le 21/11/2026 : les boutons-poussoirs attribués
 * au circuit du bus se mettaient sur le câble 230 V, à côté de l'alimentation, et les lampes à côté
 * du module au lieu de derrière ses sorties). Quand le câble du circuit mène à un seul module, ce
 * qu'on attribue va derrière lui ; s'il en part un câble (le bus des boutons-poussoirs, TGGF), sur
 * ce câble. Pas dans l'alimentation de la carte (entrée AC, rien derrière elle).
 */
function arriveeDomotique(cable: Noeud | undefined, choisis?: readonly Noeud[]): Noeud | undefined {
  const deux = modulesDomotique(cable);
  if (deux && choisis?.length) {
    // Les boutons (commandes) à l'alimentation du bus, le reste derrière le module domotique.
    if (choisis.every(entreeDomotique)) return arriveeModule(deux.bus);
    if (!choisis.some(entreeDomotique)) return arriveeModule(deux.sorties);
    return undefined;
  }
  const modules = cable?.enfants.filter((e) => e.type === 'module') ?? [];
  if (modules.length !== 1) return undefined;
  return arriveeModule(modules[0]!);
}

/** Où arrive ce qu'on attribue à ce module : son seul câble (le bus), sinon lui-même. */
function arriveeModule(m: Noeud): Noeud | undefined {
  const bus = m.enfants.filter((e) => e.type === 'cable');
  if (bus.length === 1) return bus[0];
  // Module « Alimentation » seul (24/11/2026) : ses lignes bouton → télérupteur → lampe reçoivent
  // tout, même encore vides.
  if (m.proprietes[ALIMENTATION_SEULE] === true) return m;
  return m.enfants.length > 0 || m.proprietes.symboleEntree !== 'AC' ? m : undefined;
}

/**
 * Alimentation du bus et module domotique sur le même câble d'un disjoncteur : l'alimentation est
 * le module qui sort en « Bus » (DC), sinon celui qui a déjà des boutons ; l'autre reçoit les
 * lampes. undefined s'il n'y a pas exactement ces deux modules-là.
 */
function modulesDomotique(cable: Noeud | undefined): { bus: Noeud; sorties: Noeud } | undefined {
  const modules = cable?.enfants.filter((e) => e.type === 'module') ?? [];
  if (modules.length !== 2 || modules.some((m) => m.proprietes[ALIMENTATION_SEULE] === true)) return undefined;
  const sortBus = (m: Noeud) => {
    const s = m.proprietes.sorties;
    return m.proprietes.symboleSorties === 'DC' || (Array.isArray(s) && s.includes('Bus'));
  };
  const aDesBoutons = (m: Noeud) => {
    let oui = false;
    parcourir(m, (n) => {
      if (n.id !== m.id && entreeDomotique(n)) oui = true;
    });
    return oui;
  };
  const bus =
    modules.filter(sortBus).length === 1
      ? modules.find(sortBus)
      : modules.filter(aDesBoutons).length === 1
        ? modules.find(aDesBoutons)
        : undefined;
  if (!bus) return undefined;
  return { bus, sorties: modules.find((m) => m.id !== bus.id)! };
}

/**
 * Commande domotique (va sur le bus ou sur les entrées du module): bouton-poussoir, écran tactile,
 * détecteur, ou unité de commande qui ne commande rien elle-même (commande sans fil, bouton
 * domotique). Une unité qui commande un appareil (« Prise commandée »…) est une sortie.
 */
export function entreeDomotique(n: Noeud): boolean {
  const f = n.proprietes.fonctionDomotique;
  if (f === 'entree' || f === 'sortie') return f === 'entree';
  if (n.type === 'unite-commande') {
    const base = n.proprietes.base;
    return base === undefined || base === 'aucune' || base === 'bouton-poussoir';
  }
  return n.type === 'bouton-poussoir' || n.type === 'ecran-tactile' || n.type === 'detecteur-mouvement';
}

/** Circuits domotiques du schéma : ceux dont le câble mène aux sorties d'un module, ou au bus. */
export function domotiqueDuSchema(racine: Noeud): { sorties: CircuitExistant[]; bus: CircuitExistant[] } {
  const res = { sorties: [] as CircuitExistant[], bus: [] as CircuitExistant[] };
  for (const c of circuitsExistants(racine)) {
    const a = arriveeDomotique(cableDe(racine, c.protectionId));
    if (a?.type === 'cable') res.bus.push(c);
    else if (a) res.sorties.push(c);
  }
  return res;
}

export interface PlaceDomotique {
  /** Vont sur le bus (boutons-poussoirs…). */
  entrees: string[];
  /** Vont derrière les sorties du module (lampes, prises…). */
  sorties: string[];
  circuits: { sorties: CircuitExistant; bus: CircuitExistant };
}

/**
 * « Mettre dans la domotique (circuits B et C) » (21/11/2026) : la domotique est déjà dans le schéma,
 * avec un seul circuit des sorties et un seul bus. Proposé seulement si les symboles choisis sont
 * de la domotique (une commande, ou une adresse déjà donnée par « Relier ») et aucun interrupteur
 * ordinaire. Sans domotique dans le schéma, c'est « Créer une domotique » (domotique-plan.ts).
 */
export function placeDomotique(d: DocumentUnipos, ids: readonly string[]): PlaceDomotique | null {
  const voulus = new Set(ids);
  const noeuds: Noeud[] = [];
  parcourir(d.schema, (n) => {
    if (voulus.has(n.id) && reattribuable(n)) noeuds.push(n);
  });
  for (const n of d.plan.libres) if (voulus.has(n.id) && estARaccorder(n)) noeuds.push(n);
  if (!noeuds.length || noeuds.some((n) => n.type === 'interrupteur' || n.type === 'module')) return null;
  if (!noeuds.some((n) => entreeDomotique(n) || adressesDe(n).length > 0)) return null;
  const ex = domotiqueDuSchema(d.schema);
  if (ex.sorties.length !== 1 || ex.bus.length !== 1) return null;
  return {
    entrees: noeuds.filter(entreeDomotique).map((n) => n.id),
    sorties: noeuds.filter((n) => !entreeDomotique(n)).map((n) => n.id),
    circuits: { sorties: ex.sorties[0]!, bus: ex.bus[0]! },
  };
}

/** Les boutons sur le bus, le reste derrière les sorties du module (voir placeDomotique). */
export function attribuerDomotique(d: DocumentUnipos, ids: readonly string[], defauts: DefautsCircuit): DocumentUnipos {
  const p = placeDomotique(d, ids);
  if (!p) return d;
  let doc = d;
  if (p.entrees.length) doc = attribuer(doc, p.entrees, p.circuits.bus.protectionId, defauts);
  if (p.sorties.length) doc = attribuer(doc, p.sorties, p.circuits.sorties.protectionId, defauts);
  return doc;
}

/**
 * Prise (ou boîte) et appareil sélectionnés ensemble qui peuvent n'en faire qu'un : l'appareil
 * branché sur la prise (cordon ondulé), un seul point (A1) comme « Prise + appareil » de la
 * bibliothèque (demande de l'utilisateur du 30/10/2026 : posés séparément sur le plan, ils
 * devenaient A1 et A2). La prise doit être seule (rien derrière elle).
 */
export function assemblage(d: DocumentUnipos, ids: readonly string[]): { prise: string; appareil: string } | null {
  const uniques = [...new Set(ids)];
  if (uniques.length !== 2) return null;
  const noeuds = uniques.map((id) => trouver(d.schema, id)?.noeud ?? d.plan.libres.find((n) => n.id === id && estARaccorder(n)));
  const prise = noeuds.find((n) => (n?.type === 'prise' || n?.type === 'boite') && n.enfants.length === 0);
  const appareil = noeuds.find((n) => n !== prise);
  if (!prise || !appareil || contient(appareil, prise.id)) return null;
  const ensemble = { ...prise, enfants: [appareil] };
  return estPriseDAppareil(ensemble) || estBoiteDAppareil(ensemble) ? { prise: prise.id, appareil: appareil.id } : null;
}

/**
 * Branche l'appareil sur sa prise (voir `assemblage`) : il quitte sa place (schéma ou « à
 * raccorder ») pour se mettre derrière la prise, et son symbole posé sur le plan disparaît (la
 * prise se dessine désormais avec lui).
 */
export function assembler(d: DocumentUnipos, ids: readonly string[]): DocumentUnipos {
  const a = assemblage(d, ids);
  if (!a) return d;
  const sortis = new Map<string, Noeud>();
  let schema = trouver(d.schema, a.appareil) ? retirer(d.schema, new Set([a.appareil]), sortis) : d.schema;
  const source = sortis.get(a.appareil) ?? d.plan.libres.find((n) => n.id === a.appareil)!;
  const { aRaccorder: _, [LIGNE_ENSEMBLE]: _l, [NUMERO_COMMANDE]: _n, ...proprietes } = source.proprietes;
  const appareil = { ...source, proprietes };
  let libres = d.plan.libres.filter((n) => n.id !== a.appareil);
  if (trouver(schema, a.prise)) schema = ajouterSous(schema, a.prise, (p) => ({ ...p, enfants: [appareil] }));
  else libres = libres.map((n) => (n.id === a.prise ? { ...n, enfants: [appareil] } : n));
  const pages = d.plan.pages.map((p) => ({ ...p, symboles: p.symboles.filter((s) => s.noeudId !== a.appareil) }));
  return { ...d, schema, plan: { ...d.plan, libres, pages } };
}

/**
 * Clic dans le schéma unifilaire affiché à côté du plan (demande de l'utilisateur du 15/11/2026,
 * comme dans Electricad) : le circuit visé, par sa protection (celle qui porte la lettre), et la
 * ligne visée quand on a cliqué sur un interrupteur ou un point lumineux du circuit (les
 * interrupteurs et points lumineux choisis sur le plan la rejoignent, même numéro). Null hors
 * d'un circuit (différentiel, tableau…).
 */
export function cibleDuClic(racine: Noeud, id: string): { protection: string; lettre: string; ligne?: string } | null {
  const lettre = numeroter(racine).get(id)?.circuit;
  const circuit = lettre ? circuitsExistants(racine).find((c) => c.lettre === lettre) : undefined;
  if (!circuit) return null;
  const tete = cableDe(racine, circuit.protectionId)?.enfants.find((e) => contient(e, id));
  const ligne = tete && (role(tete) === 'commande' || role(tete) === 'lumiere') ? tete.id : undefined;
  return { protection: circuit.protectionId, lettre: circuit.lettre, ligne };
}

/** Repère écrit d'un nœud du schéma (« D2 »), vide s'il n'en a pas. */
function repereDe(reperes: ReturnType<typeof numeroter>, n: Noeud): string {
  const r = reperes.get(n.id);
  return r?.circuit ? `${r.circuit}${r.numero ?? ''}` : '';
}

/**
 * Place d'un point dans son circuit (demande du 15/11/2026 : passer D2 en D1 ou en D3) : le
 * repère est celui de sa ligne, la branche posée sous le câble du circuit (une prise, ou un
 * interrupteur avec ses lampes, qui portent tous le même numéro). C'est donc cette ligne entière
 * (`tete`) qui change de place avec ses voisines (null au bout, vide pour une voisine sans
 * repère). Essai sur la tablette du 15/11 : une lampe seule ne changeait de place qu'avec les
 * autres lampes de son interrupteur, au même numéro, et « Avant » semblait ne rien faire.
 * Null pour ce qui ne change jamais de place (protections, câbles…) ou hors du schéma.
 */
export function placeDansCircuit(
  racine: Noeud,
  id: string,
): { tete: string; repere: string; avant: string | null; apres: string | null } | null {
  const pos = trouver(racine, id);
  if (!pos?.parent || !reattribuable(pos.noeud)) return null;
  const reperes = numeroter(racine);
  const lettre = reperes.get(id)?.circuit;
  if (!lettre) return null;
  const circuit = circuitsExistants(racine).find((c) => c.lettre === lettre);
  const sousCable = circuit ? cableDe(racine, circuit.protectionId)?.enfants : undefined;
  const i = sousCable ? sousCable.findIndex((e) => contient(e, id)) : -1;
  // Hors d'une ligne sous le câble (cas rare) : le point change de place avec ses voisins directs.
  const freres = sousCable && i >= 0 ? sousCable : pos.parent.enfants;
  const index = sousCable && i >= 0 ? i : pos.index;
  const voisin = (k: number) => (freres[k] ? repereDe(reperes, freres[k]) : null);
  return { tete: freres[index]!.id, repere: repereDe(reperes, freres[index]!), avant: voisin(index - 1), apres: voisin(index + 1) };
}
