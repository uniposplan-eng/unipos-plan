// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Créer une domotique » depuis le plan de position (demande de l'utilisateur du 21/11/2026 :
// « qu'on lui demande deux, trois infos avant […] tu peux pré-créer un petit schéma unifilaire qu'on
// ne voit pas […] et à la fin, voulez-vous l'ajouter »). Ses réponses (plan.domotique) disent comment
// la domotique est alimentée et où vont les boutons-poussoirs. Tant qu'elle est en préparation, ses
// symboles restent « à raccorder » sur le plan, mais portent déjà le repère qu'ils auront ; à la fin,
// « Ajouter au schéma » met le schéma préparé sous le différentiel choisi. Rien n'est inventé : les
// circuits sont ceux de la bibliothèque (Domotique › Circuits tout faits), sans leurs éléments
// d'exemple, et seuls les symboles posés par l'utilisateur y entrent.

import type { DocumentUnipos, Noeud } from '../modele/types';
import type { DomotiquePrevue } from '../modele/plan';
import { insererEnfant, insererEntre, parcourir, supprimer, trouver } from '../modele/arbre';
import { basculerCommande, sontLies } from '../editeur/commande-domotique';
import { ALIMENTATION_SEULE, fonctionDomotique, LIGNES_DOMOTIQUE, numeroter, RANGER_DOMOTIQUE, type Repere } from '../modele/numerotation';
import { ENTREES, instancier, type Modele } from '../editeur/bibliotheque';
import { adressesDe } from '../schema/disposition';
import {
  ajouterDifferentiel,
  ajouterSous,
  attribuer,
  circuitsExistants,
  domotiqueDuSchema,
  entreeDomotique,
  estARaccorder,
  NOUVEAU_DIFFERENTIEL,
  parentNouveauCircuit,
  type DefautsCircuit,
} from './raccorder';
import { LIGNE_ENSEMBLE, NUMERO_COMMANDE } from './relier-commande';
import { placables, type Placable } from './symboles-plan';
import { t } from '../langues';

export type RoleCircuitDomotique = 'tout' | 'carte' | 'lampes' | 'bus';

/** Les circuits qu'aura la domotique, dans l'ordre du schéma. */
export function rolesCircuits(p: DomotiquePrevue): RoleCircuitDomotique[] {
  if (p.boutons === 'alimentation') return ['tout'];
  const roles: RoleCircuitDomotique[] =
    p.alimentation === 'un' ? ['tout'] : ['carte', ...Array.from({ length: p.circuitsLampes }, () => 'lampes' as const)];
  return p.boutons === 'bus-apart' ? [...roles, 'bus'] : roles;
}

/** Symboles de la domotique : les commandes posées sur le plan, et ce qui a reçu une adresse. */
export function symbolesDomotique(d: DocumentUnipos): Noeud[] {
  return d.plan.libres.filter(
    (n) =>
      estARaccorder(n) &&
      n.type !== 'interrupteur' &&
      n.proprietes[CIBLE_DOMOTIQUE] !== HORS_DOMOTIQUE &&
      (entreeDomotique(n) || adressesDe(n).length > 0),
  );
}

/** Circuit de lampes choisi pour ce point (1 = le premier), dans les limites de la domotique. */
export function circuitDeLampe(n: Noeud, p: DomotiquePrevue): number {
  const k = Math.round(Number(n.proprietes.circuitDomotique));
  return Number.isFinite(k) && k >= 1 && k <= p.circuitsLampes ? k : 1;
}

/** Modèle sans ses éléments d'exemple (le bouton et la lampe « X1 » des circuits tout faits). */
const sansExemple = (m: Modele): Modele => ({
  ...m,
  enfants: (m.enfants ?? []).filter((e) => !e.proprietes?.adresse).map(sansExemple),
});
const modele = (id: string) => sansExemple(ENTREES.find((e) => e.id === id)!.modele as Modele);

/** Câble du bus des circuits tout faits (TGGF), pour un bus qui part du module. */
function cableBus(enfants: Noeud[]): Noeud {
  // Rangé par le programme, comme le bus d'un disjoncteur à part (dansBus).
  let cable: Modele | undefined;
  const chercher = (m: Modele) => {
    if (!cable && m.type === 'cable' && /^TGGF/.test(String(m.proprietes?.typeCable ?? ''))) cable = m;
    (m.enfants ?? []).forEach(chercher);
  };
  chercher(modele('circuit-domotique-bus'));
  const c = instancier({ ...cable!, enfants: [] });
  return { ...c, proprietes: { ...c.proprietes, [RANGER_DOMOTIQUE]: true }, enfants };
}

/** Change les enfants du premier module du circuit. */
function dansModule(circuit: Noeud, enfants: (avant: Noeud[]) => Noeud[], proprietes: Record<string, unknown> = {}): Noeud {
  let fait = false;
  const aller = (n: Noeud): Noeud => {
    if (!fait && n.type === 'module') {
      fait = true;
      return { ...n, proprietes: { ...n.proprietes, ...proprietes }, enfants: enfants(n.enfants) };
    }
    return { ...n, enfants: n.enfants.map(aller) };
  };
  return aller(circuit);
}

/** Change les enfants du câble TGGF du circuit (bus des boutons). */
function dansBus(circuit: Noeud, enfants: Noeud[]): Noeud {
  const aller = (n: Noeud): Noeud =>
    n.type === 'cable' && /^TGGF/.test(String(n.proprietes.typeCable ?? ''))
      ? { ...n, proprietes: { ...n.proprietes, [RANGER_DOMOTIQUE]: true }, enfants: [...n.enfants, ...enfants] }
      : { ...n, enfants: n.enfants.map(aller) };
  return aller(circuit);
}

/**
 * Commandes dessinées sur les lignes de sortie du module, comme l'exemple « domotique complète » du
 * 30/10/2026 (méthode Trikker) et les « Lignes toutes faites » : une seule alimentation avec les
 * boutons sur le module (remarque du 21/11/2026 sur la vidéo 3 : « le BP, puis la lampe »), et
 * toujours sans fil (son accord du 21/11/2026 : commande sans fil → relais → lampe, sur la ligne
 * de la sortie, chaque disjoncteur de lampes avec les siennes). Avec un bus, les boutons restent
 * sur leur bus.
 */
export const enLignes = (p: DomotiquePrevue): boolean =>
  p.boutons === 'sans-fil' || p.boutons === 'alimentation' || (p.alimentation === 'un' && p.boutons === 'bus-module');

/**
 * « Alimentation seule » (sa demande du 24/11/2026) : un disjoncteur, le module Alimentation, puis
 * sur chaque ligne bouton-poussoir → télérupteur → lampe ; pas de carte de sorties.
 */
export const alimentationSeule = (p: DomotiquePrevue): DomotiquePrevue =>
  p.boutons === 'alimentation' ? { ...p, alimentation: 'un', circuitsLampes: 1, telerupteur: true } : p;

/** Relais des « Lignes toutes faites » de la bibliothèque (bouton-poussoir → relais → point lumineux). */
function relais(type: TypeRelais = 'relais'): Noeud {
  let r: Modele | undefined;
  const chercher = (m: Modele) => {
    if (!r && m.type === 'relais') r = m;
    (m.enfants ?? []).forEach(chercher);
  };
  chercher(ENTREES.find((e) => e.id === 'ligne-domotique-relais')!.modele as Modele);
  const n = instancier({ ...r!, enfants: [] });
  return type === 'relais' ? n : { ...n, proprietes: { ...n.proprietes, type } };
}

/** Entre la sortie du module et la lampe : un relais, ou un télérupteur (son choix du 23/11/2026). */
export type TypeRelais = 'relais' | 'telerupteur';

/**
 * Clic droit sur un bouton, « Ce bouton commande », « Avec un relais » (sa demande du 3/12/2026) : un
 * relais de la bibliothèque se met juste devant le point (ce qui le suit sur la ligne reste derrière
 * lui), et c'est le relais que le bouton commande (même adresse).
 */
export function commanderAvecRelais(racine: Noeud, commandeId: string, pointId: string, type: TypeRelais = 'relais'): Noeud {
  const pos = trouver(racine, pointId);
  if (!pos?.parent || !trouver(racine, commandeId)) return racine;
  const r = relais(type);
  const avec = insererEntre(racine, pos.parent.id, pointId, r);
  return basculerCommande(avec, trouver(avec, commandeId)!.noeud, trouver(avec, r.id)!.noeud);
}

/**
 * « Avec un télérupteur, côté bouton » (sa demande du 5/12/2026) : le télérupteur se met juste après le
 * bouton (après le dernier des boutons qui se suivent sur sa ligne), comme une ligne classique bouton →
 * télérupteur ; le bouton et la lampe gardent la même adresse. Un seul télérupteur par ligne de boutons.
 */
export function commanderTelerupteurCoteBouton(racine: Noeud, commandeId: string, pointId: string): Noeud {
  const bouton = trouver(racine, commandeId)?.noeud;
  const point = trouver(racine, pointId)?.noeud;
  if (!bouton || !point) return racine;
  let dernier = bouton;
  while (dernier.enfants.length === 1 && dernier.enfants[0]!.type === dernier.type) dernier = dernier.enfants[0]!;
  const lie = sontLies(bouton, point) ? racine : basculerCommande(racine, bouton, point);
  if (dernier.enfants.some((e) => e.type === 'relais')) return lie;
  const r = relais('telerupteur');
  const premier = dernier.enfants[0];
  // Bouton ponté vers le suivant (câble derrière lui) : le télérupteur se met en branche à côté, le pont reste.
  if (!premier || premier.type === 'cable') return insererEnfant(lie, dernier.id, r, dernier.enfants.length);
  return insererEntre(lie, dernier.id, premier.id, r);
}

/** Propriété d'un module (ou d'un câble du bus) créé par « Créer une domotique » : le programme le range. */
export { RANGER_DOMOTIQUE } from '../modele/numerotation';
/** Propriété du module : type du relais de ses lignes, ou télérupteur devant ses lampes (bus). */
export const RELAIS_DOMOTIQUE = 'relaisDomotique';

const typeRelaisDe = (m: Noeud): TypeRelais => (m.proprietes[RELAIS_DOMOTIQUE] === 'telerupteur' ? 'telerupteur' : 'relais');

/**
 * Lampes derrière la sortie du module, chacune par son télérupteur ; les lampes d'une même adresse
 * (commandées ensemble) partagent le leur. Le câble du bus et les commandes restent comme ils sont.
 */
function parTelerupteurs(enfants: readonly Noeud[]): Noeud[] {
  const plats: Noeud[] = [];
  const aplatir = (n: Noeud) => (n.type === 'relais' ? n.enfants.forEach(aplatir) : plats.push(n));
  enfants.forEach(aplatir);
  const res: Noeud[] = [];
  for (const n of plats) {
    if (n.type === 'cable' || entreeDomotique(n)) {
      res.push(n);
      continue;
    }
    const a = adressesDe(n)[0];
    const deja = a ? res.find((x) => x.type === 'relais' && x.enfants.some((e) => adressesDe(e)[0] === a)) : undefined;
    if (deja) deja.enfants.push(n);
    else res.push({ ...relais('telerupteur'), enfants: [n] });
  }
  return res;
}

/** Numéro de la première adresse « X… » du nœud, sinon de sa suite (pas à travers un câble). */
function numeroAdresse(n: Noeud): number {
  if (n.type === 'cable') return Infinity;
  const propres = adressesDe(n)
    .map((a) => /^X(\d+)$/i.exec(a))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => Number(m[1]));
  // La première adresse : celle que porte la ligne de la commande (lignes()).
  if (propres.length) return propres[0]!;
  for (const e of n.enfants) {
    const k = numeroAdresse(e);
    if (k < Infinity) return k;
  }
  return Infinity;
}

/**
 * Ordre des liaisons (sa demande du 23/11/2026) : le premier bouton relié à sa lampe devient la
 * ligne 1 (A1, B1…), le deuxième la ligne 2, quel que soit l'ordre de pose sur le plan. Les adresses
 * sont données dans l'ordre des liaisons (X1, X2…) : on range par adresse ; ce qui n'est pas encore
 * relié suit, dans l'ordre de pose.
 */
function selonLiaisons(enfants: readonly Noeud[]): Noeud[] {
  return enfants
    .map((n, i) => ({ n, i, k: numeroAdresse(n) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.n);
}

/**
 * Lignes sous le module : les commandes d'une même adresse à la suite (2 boutons pour une lampe :
 * bouton → bouton → relais → lampe), puis le relais de la ligne et les lampes de cette adresse. Une
 * commande sans adresse est seule sur sa ligne. Une lampe dont la commande est sur un autre
 * disjoncteur (`ailleurs`) a sa ligne relais → lampe ; une lampe qu'aucune commande n'a reste seule.
 */
function lignes(entrees: Noeud[], lampes: Noeud[], ailleurs: ReadonlySet<string> = new Set(), type: TypeRelais = 'relais'): Noeud[] {
  const res: Noeud[] = [];
  const restantes = [...lampes];
  const faites = new Set<string>();
  // Adresses commandées par une commande, ici ou ailleurs : leurs lampes ont un relais même quand
  // la commande porte une autre adresse sur sa ligne (bouton « X2, X1 » : essai de la nuit du 23/11/2026).
  const commandees = new Set([...ailleurs, ...entrees.flatMap(adressesDe)]);
  for (const b of entrees) {
    if (faites.has(b.id)) continue;
    const a = adressesDe(b)[0];
    const groupe = a ? entrees.filter((x) => !faites.has(x.id) && adressesDe(x)[0] === a) : [b];
    for (const x of groupe) faites.add(x.id);
    const siennes = a ? restantes.filter((l) => adressesDe(l).includes(a)) : [];
    for (const l of siennes) restantes.splice(restantes.indexOf(l), 1);
    // Le relais de la ligne, entre les commandes et leurs lampes (sa demande du 21/11/2026 : « avec relais »).
    const suite = siennes.length ? [{ ...relais(type), enfants: siennes }] : [];
    res.push(groupe.reduceRight<Noeud[]>((apres, x) => [{ ...x, enfants: [...x.enfants, ...apres] }], suite)[0]!);
  }
  for (const l of restantes) {
    const a = adressesDe(l)[0];
    if (!a || !commandees.has(a)) {
      res.push(l);
      continue;
    }
    const deja = res.find((x) => x.type === 'relais' && x.enfants.some((e) => adressesDe(e)[0] === a));
    if (deja) deja.enfants.push(l);
    else res.push({ ...relais(type), enfants: [l] });
  }
  return res;
}

/** Propriété du module dont le programme range les lignes (commande → relais → lampe). */
export { LIGNES_DOMOTIQUE } from '../modele/numerotation';

/** Sorties d'un disjoncteur de lampes sur une carte de 12 sorties (1 à 12 ; 1 à 6 et 7 à 12…). */
export function sortiesDuCircuit(k: number, n: number, total = 12): string {
  const pas = Math.floor(total / Math.max(1, n));
  const debut = (k - 1) * pas + 1;
  const fin = k >= n ? total : k * pas;
  return t('Sorties {debut} à {fin}', { debut, fin });
}

/**
 * Range de nouveau les lignes des modules marqués LIGNES_DOMOTIQUE, après une pose ou une liaison sur
 * le plan : chaque commande rejoint la ligne de sa lampe (commande → relais → lampe), sur le
 * disjoncteur de cette lampe ; une commande pas encore reliée reste seule sur sa ligne.
 */
export function rangerLignesDomotique(racine: Noeud): Noeud {
  const modules: Noeud[] = [];
  parcourir(racine, (n) => {
    if (n.type === 'module' && n.proprietes[LIGNES_DOMOTIQUE] === true) modules.push(n);
  });
  const contenu = modules.map((m) => {
    const commandes: Noeud[] = [];
    const sorties: Noeud[] = [];
    const aplatir = (n: Noeud) => {
      if (n.type === 'relais') n.enfants.forEach(aplatir);
      else if (entreeDomotique(n)) {
        commandes.push({ ...n, enfants: [] });
        n.enfants.forEach(aplatir);
      } else sorties.push(n);
    };
    m.enfants.forEach(aplatir);
    return { commandes, sorties };
  });
  const toutes = contenu.flatMap((c) => c.commandes);
  const moduleDe = (b: Noeud, ici: number): number => {
    const a = adressesDe(b)[0];
    const k = a ? contenu.findIndex((c) => c.sorties.some((l) => adressesDe(l).includes(a))) : -1;
    return k >= 0 ? k : ici;
  };
  const places = contenu.map((c, i) => c.commandes.map((b) => ({ b, k: moduleDe(b, i) })));
  const nouveaux = new Map(
    modules.map((m, k) => {
      const ici = places
        .flat()
        .filter((x) => x.k === k)
        .map((x) => x.b);
      const ailleurs = new Set(toutes.filter((b) => !ici.includes(b)).flatMap(adressesDe));
      return [m.id, lignes(ici, contenu[k]!.sorties, ailleurs, typeRelaisDe(m))];
    }),
  );
  const aller = (n: Noeud): Noeud => {
    let enfants = nouveaux.get(n.id) ?? n.enfants.map(aller);
    const marque = n.proprietes[RANGER_DOMOTIQUE] === true || n.proprietes[LIGNES_DOMOTIQUE] === true;
    // Avec un bus : les lampes derrière la sortie, par leur télérupteur si on l'a choisi.
    if (n.type === 'module' && marque && !nouveaux.has(n.id) && typeRelaisDe(n) === 'telerupteur') enfants = parTelerupteurs(enfants);
    if (marque) enfants = selonLiaisons(enfants);
    return enfants.length === n.enfants.length && enfants.every((x, i) => x === n.enfants[i]) ? n : { ...n, enfants };
  };
  return aller(racine);
}

/**
 * Circuits de la domotique déjà dans le schéma : ceux dont le câble mène à un module (la carte, ses
 * sorties, l'alimentation du bus).
 */
export function circuitsDomotiqueSchema(racine: Noeud): string[] {
  const ids: string[] = [];
  for (const c of circuitsExistants(racine)) {
    const cable = trouver(racine, c.protectionId)?.noeud.enfants.find((e) => e.type === 'cable');
    if (cable?.enfants.some((e) => e.type === 'module')) ids.push(c.protectionId);
  }
  return ids;
}

/**
 * Différentiel qui reçoit d'office la domotique : le premier différentiel de plus de 30 mA (le général,
 * 300 mA) si on a répondu « 300 mA » (sa demande du 3/12/2026), sinon le dernier 30 mA, comme tout
 * nouveau circuit fait depuis le plan.
 */
export function parentDomotique(schema: Noeud, p: Pick<DomotiquePrevue, 'differentiel'>): string {
  if (p.differentiel === 300) {
    let general: string | undefined;
    parcourir(schema, (n) => {
      if (!general && n.type === 'differentiel' && n.proprietes.disjoncteur !== true && Number(n.proprietes.sensibilite) > 30)
        general = n.id;
    });
    if (general) return general;
  }
  return parentNouveauCircuit(schema);
}

export interface DomotiqueConstruite {
  doc: DocumentUnipos;
  /** Disjoncteur de chaque circuit, dans l'ordre de rolesCircuits. */
  circuits: { role: RoleCircuitDomotique; id: string }[];
}

/**
 * Le schéma de la domotique, avec les symboles posés : sous `sous` (un différentiel, ou
 * NOUVEAU_DIFFERENTIEL), sinon sous celui de parentDomotique (le 300 mA ou le dernier 30 mA).
 * Les symboles quittent la liste « à raccorder » et gardent leur identifiant (le plan reste lié).
 */
export function construireDomotique(d: DocumentUnipos, sous?: string): DomotiqueConstruite | null {
  const p = d.plan.domotique && alimentationSeule(d.plan.domotique);
  if (!p) return null;
  // Seulement ce qui est déjà relié (sa règle du 26/11/2026) : le reste attend sur le plan, avec « ? ».
  const reliees = adressesReliees(d);
  const symboles = symbolesDomotique(d)
    .filter((n) => estRelie(n, reliees))
    .map((n) => {
      const { aRaccorder: _, circuitDomotique: __, [LIGNE_ENSEMBLE]: _l, [NUMERO_COMMANDE]: _n, ...proprietes } = n.proprietes;
      return { avant: n, noeud: { ...n, proprietes } };
    });
  const entrees = symboles.filter((s) => entreeDomotique(s.avant)).map((s) => s.noeud);
  const lampes = (k: number) => symboles.filter((s) => !entreeDomotique(s.avant) && circuitDeLampe(s.avant, p) === k).map((s) => s.noeud);
  const typeRelais: TypeRelais = p.telerupteur ? 'telerupteur' : 'relais';
  // Avec un bus, les lampes derrière la sortie (par un télérupteur si on l'a choisi).
  const sortiesBus = (l: Noeud[]) => (p.telerupteur ? parTelerupteurs(l) : l);
  const surModule = (c: Noeud, sorties: Noeud[]) =>
    dansModule(c, (avant) => [...avant, ...sortiesBus(sorties), ...(p.boutons === 'bus-module' ? [cableBus(entrees)] : [])], marque);
  // En lignes avec plusieurs disjoncteurs de lampes : chaque commande va sur le circuit de sa
  // première lampe (le premier si elle n'en a pas).
  const circuitDeCommande = (b: Noeud): number => {
    const a = adressesDe(b)[0];
    const l = a ? symboles.find((s) => !entreeDomotique(s.avant) && adressesDe(s.avant).includes(a)) : undefined;
    return l ? circuitDeLampe(l.avant, p) : 1;
  };
  const commandesDe = (k: number) => entrees.filter((b) => circuitDeCommande(b) === k);
  const ailleurs = (k: number) => new Set(entrees.filter((b) => circuitDeCommande(b) !== k).flatMap(adressesDe));
  const roles = rolesCircuits(p);
  // Module dont les lignes portent commande → relais → lampe : le programme les range lui-même
  // quand on relie un bouton à sa lampe sur le plan (rangerLignesDomotique).
  const marque = {
    [RANGER_DOMOTIQUE]: true,
    ...(enLignes(p) ? { [LIGNES_DOMOTIQUE]: true } : {}),
    ...(p.telerupteur ? { [RELAIS_DOMOTIQUE]: 'telerupteur' } : {}),
  };
  let lampe = 0;
  const voulues = p.lettres ?? [];
  const avecLettre = (c: Noeud, i: number): Noeud => (voulues[i] ? { ...c, proprietes: { ...c.proprietes, lettreFixe: voulues[i] } } : c);
  const circuits = roles
    .map((role) => {
      // Module Alimentation seul (celui du bus, sans son câble TGGF), lignes bouton → télérupteur → lampe.
      if (role === 'tout' && p.boutons === 'alimentation') {
        const c = dansModule(instancier(modele('circuit-domotique-bus')), () => lignes(entrees, lampes(1), undefined, 'telerupteur'), {
          ...marque,
          [ALIMENTATION_SEULE]: true,
          sorties: [],
        });
        return { ...c, proprietes: { ...c.proprietes, nomCircuit: 'Éclairage domotique' } };
      }
      if (role === 'tout' && enLignes(p))
        return dansModule(
          instancier(modele('circuit-domotique-sorties')),
          (avant) => [...avant, ...lignes(entrees, lampes(1), undefined, typeRelais)],
          marque,
        );
      if (role === 'tout') return surModule(instancier(modele('circuit-domotique-sorties')), lampes(1));
      if (role === 'carte') return surModule(instancier(modele('circuit-domotique-carte')), []);
      if (role === 'bus') return dansBus(instancier(modele('circuit-domotique-bus')), entrees);
      lampe++;
      const k = lampe;
      // Une seule carte de 12 sorties partagée entre les disjoncteurs des lampes : chacun porte les
      // siennes (« Sorties 1 à 6 », « 7 à 12 »), au lieu de « Sorties 1 à 12 » sur chacun (recherche du
      // 22/11/2026 : Domestia, Niko, Nikobus répartissent les sorties d'une carte sur plusieurs départs).
      return dansModule(
        instancier(modele('circuit-domotique-sorties')),
        (avant) => [...avant, ...(enLignes(p) ? lignes(commandesDe(k), lampes(k), ailleurs(k), typeRelais) : sortiesBus(lampes(k)))],
        { ...marque, commande: sortiesDuCircuit(k, p.circuitsLampes) },
      );
    })
    .map(avecLettre);
  let schema = d.schema;
  let parent = sous && sous !== NOUVEAU_DIFFERENTIEL && trouver(schema, sous) ? sous : parentDomotique(schema, p);
  if (sous === NOUVEAU_DIFFERENTIEL) ({ schema, id: parent } = ajouterDifferentiel(schema));
  // Une lettre choisie range le circuit parmi ses voisins dans l'ordre des lettres (« au bon endroit »,
  // sa demande du 26/11/2026) ; sans lettre choisie, il va à la fin.
  const lettresAvant = numeroter(schema);
  // Avant le premier voisin dont la lettre est la même ou plus loin (C parmi A à E : avant l'ancien C).
  const avantLettre = (l1: string, l2: string) => l2 !== '' && (l1.length < l2.length || (l1.length === l2.length && l1 <= l2));
  schema = ajouterSous(schema, parent, (x) => {
    const enfants = [...x.enfants];
    for (const c of circuits) {
      const l = String(c.proprietes.lettreFixe ?? '').trim();
      const i = l ? enfants.findIndex((e) => !circuits.includes(e) && avantLettre(l, lettresAvant.get(e.id)?.circuit ?? '')) : -1;
      if (i >= 0) enfants.splice(i, 0, c);
      else enfants.push(c);
    }
    return { ...x, enfants };
  });
  // Lignes dans l'ordre des liaisons (le premier relié est le 1), comme après chaque liaison.
  schema = rangerLignesDomotique(schema);
  const pris = new Set(symboles.map((s) => s.avant.id));
  const { domotique: _, ...plan } = d.plan;
  return {
    doc: { ...d, schema, plan: { ...plan, libres: d.plan.libres.filter((n) => !pris.has(n.id)) } },
    circuits: circuits.map((c, i) => ({ role: roles[i]!, id: c.id })),
  };
}

/** Lettre qu'aura chaque circuit de la domotique (avec le différentiel d'office). */
export function lettresDomotique(d: DocumentUnipos, sous?: string): { role: RoleCircuitDomotique; lettre: string }[] {
  const c = construireDomotique(d, sous);
  if (!c) return [];
  const reperes = numeroter(c.doc.schema);
  return c.circuits.map((x) => ({ role: x.role, lettre: reperes.get(x.id)?.circuit ?? '' }));
}

/**
 * Repères prévus des symboles de la domotique en préparation : ceux qu'ils auront dans le schéma
 * préparé. Le plan les écrit à la place du « ? ».
 */
export function reperesPrevus(d: DocumentUnipos): Map<string, Placable> | undefined {
  const c = construireDomotique(d);
  if (!c) return undefined;
  const ids = new Set(symbolesDomotique(d).map((n) => n.id));
  const res = new Map<string, Placable>();
  // Pendant la préparation, pas de lettre (sa demande du 26/11/2026 : la lettre se choisit à la fin) :
  // seulement le numéro, dans l'ordre des liaisons.
  const sansLettre = (r: Repere): Repere => ({ ...r, circuit: '' });
  for (const p of placables(c.doc.schema, c.doc.plan.libres, numeroter(c.doc.schema)))
    if (ids.has(p.noeud.id)) res.set(p.noeud.id, { ...p, circuit: '', commandes: p.commandes?.map(sansLettre) });
  return res;
}

/** Nombre de commandes et de points de chaque circuit de lampes, pour le résumé de la fin. */
export function comptesDomotique(d: DocumentUnipos): { entrees: number; lampes: number[]; seules: number } {
  const p = d.plan.domotique;
  if (!p) return { entrees: 0, lampes: [], seules: 0 };
  const s = symbolesDomotique(d);
  const entrees = s.filter(entreeDomotique);
  const lampes = Array.from(
    { length: p.circuitsLampes },
    (_, i) => s.filter((n) => !entreeDomotique(n) && circuitDeLampe(n, p) === i + 1).length,
  );
  return { entrees: entrees.length, lampes, seules: entrees.filter((n) => adressesDe(n).length === 0).length };
}

// ----- Entrée dans le schéma à la liaison (sa règle du 26/11/2026, pour toutes les façons de faire la
// domotique) : les boutons et les lampes posés sur le plan y restent « à raccorder », avec « ? » ;
// au moment où un bouton est relié à ce qu'il commande, les deux entrent dans le schéma (bouton →
// relais ou télérupteur → lampe sur une ligne, ou bouton sur le bus et lampe derrière la sortie). Un
// point délié ressort du schéma et reprend son « ? ». Cela remplace l'entrée dès la pose (22/11/2026).

/** Propriété d'un point posé sur le plan : le disjoncteur des lampes montré par la bande à sa pose. */
export const CIBLE_DOMOTIQUE = 'disjoncteurDomotique';
/** Lampe posée hors de la domotique (choix « Hors domotique » de la bande du plan). */
export const HORS_DOMOTIQUE = 'hors-domotique';
/** Propriété d'une commande (bouton-poussoir…) posée sur le plan quand une domotique existe. */
export const POSE_DOMOTIQUE = 'poseDomotique';

/**
 * « Créer une domotique » depuis le plan : caché le 30/11/2026 (façon Trikker), remis le 2/12/2026 à sa
 * demande (« remets la domotique comme elle était »). Mis à false : le bouton du plan ne sert plus
 * qu'à finir une domotique déjà en préparation, et les boutons et lampes posés à côté d'une domotique
 * du schéma restent des points ordinaires (« Attribuer à » permis).
 * Caché de nouveau le 3/12/2026 (sa façon, « c'est moi qui gère ») : boutons et lampes attribués à
 * des disjoncteurs comme des prises, module ajouté à la main dans le schéma, puis clic droit sur un
 * bouton, « Ce bouton commande », avec ou sans relais (MenuRapide.tsx).
 */
export const domotiqueDuPlan = { visible: false };

/**
 * Bouton ou lampe posé pour la domotique, qui attend sur le plan d'être relié : il n'entre dans le
 * schéma que par la liaison (choisir le bouton, « Choisir ce qu'il commande », toucher la lampe) ;
 * « Attribuer à » et « Relier par l'adresse » ne lui sont pas proposés (sa remarque du 30/11/2026 :
 * les deux façons portaient à confusion).
 */
export function enAttenteDomotique(n: Noeud): boolean {
  if (!estARaccorder(n)) return false;
  const cible = n.proprietes[CIBLE_DOMOTIQUE];
  return n.proprietes[POSE_DOMOTIQUE] === true || 'circuitDomotique' in n.proprietes || (cible !== undefined && cible !== HORS_DOMOTIQUE);
}

/** Peut aller derrière une sortie du module : lampe, moteur de volet, unité qui commande un appareil. */
export function sortieDomotiquePossible(n: Noeud): boolean {
  return !entreeDomotique(n) && (n.type === 'point-lumineux' || n.type === 'moteur' || n.type === 'unite-commande');
}

/** Adresses qui relient vraiment : portées par une commande et par un point commandé (schéma et plan). */
export function adressesReliees(d: DocumentUnipos): Set<string> {
  const entrees = new Set<string>();
  const sorties = new Set<string>();
  const voir = (n: Noeud) => {
    for (const a of adressesDe(n)) (fonctionDomotique(n) === 'entree' ? entrees : sorties).add(a);
  };
  parcourir(d.schema, voir);
  for (const n of d.plan.libres) parcourir(n, voir);
  return new Set([...entrees].filter((a) => sorties.has(a)));
}

const estRelie = (n: Noeud, reliees: ReadonlySet<string>): boolean => adressesDe(n).some((a) => reliees.has(a));
const pointDomotique = (n: Noeud): boolean => n.type !== 'interrupteur' && (entreeDomotique(n) || sortieDomotiquePossible(n));

/**
 * Délier sur le plan (toucher encore la lampe pendant la liaison) : les points dessinés sur le plan
 * qui étaient reliés et ne le sont plus ressortent du schéma et reprennent leur « ? ». Seulement ce
 * geste-là : dans l'onglet Schéma (cases, adresse tapée), rien ne sort.
 */
export function sortirDelies(avant: DocumentUnipos, d: DocumentUnipos): DocumentUnipos {
  const ex = domotiqueDuSchema(d.schema);
  const ids = new Set([...ex.sorties, ...ex.bus].map((c) => c.protectionId));
  const surPlan = new Set(d.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
  const reliees = adressesReliees(d);
  const avantReliees = adressesReliees(avant);
  const sortir: { n: Noeud; circuit: string }[] = [];
  parcourir(d.schema, (n) => {
    if (!surPlan.has(n.id) || !pointDomotique(n) || estRelie(n, reliees)) return;
    const ancien = trouver(avant.schema, n.id)?.noeud;
    if (!ancien || !estRelie(ancien, avantReliees)) return;
    const circuit = trouver(d.schema, n.id)!.ancetres.find((a) => ids.has(a.id));
    if (circuit) sortir.push({ n, circuit: circuit.id });
  });
  if (!sortir.length) return d;
  let schema = d.schema;
  for (const { n } of sortir) schema = supprimer(schema, n.id, false);
  const libres = sortir.map(({ n, circuit }) => ({
    ...n,
    enfants: [],
    proprietes: { ...n.proprietes, aRaccorder: true, ...(sortieDomotiquePossible(n) ? { [CIBLE_DOMOTIQUE]: circuit } : {}) },
  }));
  return { ...d, schema, plan: { ...d.plan, libres: [...d.plan.libres, ...libres] } };
}

/**
 * Après un changement de liaison, de quelque façon que ce soit : les points reliés encore sur le plan
 * entrent dans le schéma. Le rangement des lignes vient après.
 */
export function entrerLies(d: DocumentUnipos, defauts: DefautsCircuit): DocumentUnipos {
  // Domotique en préparation : tout attend sur le plan jusqu'à « J'ai fini ma domotique ».
  if (d.plan.domotique) return d;
  const ex = domotiqueDuSchema(d.schema);
  if (!ex.sorties.length) return d;
  const reliees = adressesReliees(d);
  let doc = d;
  // 2. Les points reliés encore sur le plan entrent : les lampes sur le disjoncteur noté à leur pose
  // (le seul s'il n'y en a qu'un ; sinon elles attendent), les commandes sur le bus ou le module.
  const parCircuit = new Map<string, string[]>();
  const commandes: string[] = [];
  for (const n of doc.plan.libres) {
    if (!estARaccorder(n) || !pointDomotique(n) || !estRelie(n, reliees)) continue;
    if (entreeDomotique(n)) {
      commandes.push(n.id);
      continue;
    }
    const voulu = n.proprietes[CIBLE_DOMOTIQUE];
    if (voulu === HORS_DOMOTIQUE) continue;
    const c = ex.sorties.find((x) => x.protectionId === voulu) ?? (ex.sorties.length === 1 ? ex.sorties[0] : undefined);
    if (c) parCircuit.set(c.protectionId, [...(parCircuit.get(c.protectionId) ?? []), n.id]);
  }
  const entrants = new Set([...commandes, ...[...parCircuit.values()].flat()]);
  if (!entrants.size) return doc;
  doc = {
    ...doc,
    plan: {
      ...doc.plan,
      libres: doc.plan.libres.map((n) => {
        if (!entrants.has(n.id) || !(CIBLE_DOMOTIQUE in n.proprietes)) return n;
        const { [CIBLE_DOMOTIQUE]: _, ...proprietes } = n.proprietes;
        return { ...n, proprietes };
      }),
    },
  };
  for (const [c, l] of parCircuit) doc = attribuer(doc, l, c, defauts);
  if (commandes.length) doc = attribuer(doc, commandes, (ex.bus[0] ?? ex.sorties[0])!.protectionId, defauts);
  return doc;
}

/**
 * « J'ai fini ma domotique » (sa demande du 26/11/2026) : la domotique préparée sur le plan entre
 * dans le schéma, sous le différentiel choisi, avec les lettres choisies à ce moment-là. Ce qui est
 * relié y entre ; ce qui ne l'est pas reste sur le plan avec « ? » (une lampe garde son disjoncteur,
 * et y entrera quand on la reliera).
 */
export function finirDomotique(d: DocumentUnipos, sous?: string): DomotiqueConstruite | null {
  const p = d.plan.domotique && alimentationSeule(d.plan.domotique);
  const c = construireDomotique(d, sous);
  if (!p || !c) return null;
  const lampes = c.circuits.filter((x) => x.role === 'lampes' || x.role === 'tout').map((x) => x.id);
  const libres = c.doc.plan.libres.map((n) => {
    if (!('circuitDomotique' in n.proprietes) || !estARaccorder(n)) return n;
    const { circuitDomotique: _, ...proprietes } = n.proprietes;
    const cible = n.proprietes[CIBLE_DOMOTIQUE] === HORS_DOMOTIQUE ? HORS_DOMOTIQUE : lampes[circuitDeLampe(n, p) - 1];
    return { ...n, proprietes: cible ? { ...proprietes, [CIBLE_DOMOTIQUE]: cible } : proprietes };
  });
  return { ...c, doc: { ...c.doc, plan: { ...c.doc.plan, libres } } };
}

/**
 * Circuits déjà dans le schéma qui changeraient de lettre si la domotique y entrait ainsi (lettre
 * choisie déjà prise) : « C → D ». Le programme ne change rien en silence (26/11/2026).
 */
export function lettresDecalees(d: DocumentUnipos, sous?: string): string[] {
  const c = construireDomotique(d, sous);
  if (!c) return [];
  const avant = numeroter(d.schema);
  const apres = numeroter(c.doc.schema);
  const res: string[] = [];
  for (const [id, r0] of avant) {
    const r1 = apres.get(id);
    if (r0.porteLettre && r0.circuit && r1?.circuit && r1.circuit !== r0.circuit) res.push(`${r0.circuit} → ${r1.circuit}`);
  }
  return res;
}
