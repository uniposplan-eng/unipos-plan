// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vérification RGIE (bouton « Vérifier la conformité ») : chaque règle lit le schéma (l'arbre des éléments) et renvoie
// des remarques, avec l'article du RGIE (Livre 1, version 2026) et la correction proposée.
//
// Les parties d'installation réalisées avant le 1/10/1981 (case « Partie ancienne » sur un
// tableau, un différentiel ou un circuit, transmise à tout ce qui suit) bénéficient des
// dérogations de l’article 8.2.1 ; les parties existantes « ancien RGIE » (case « Partie
// existante ancien RGIE »), celles de l’article 8.2.2. Chaque remarque cite le texte du RGIE.

import { CONSOMMATEURS, estPriseDAppareil, estProtection, proprietesCompletes, typeElement } from '../modele/elements';
import { formatNombre } from '../modele/format';
import { estPetitCable } from '../modele/valeurs';
import { numeroter } from '../modele/numerotation';
import type { EpoqueInstallation, NatureInstallation, Noeud } from '../modele/types';
import { t } from '../langues';

export type Gravite = 'erreur' | 'attention' | 'info';

export interface Remarque {
  /** Identifiant de la règle (sert aux tests et au tri). */
  regle: string;
  gravite: Gravite;
  /** Éléments concernés ; le premier est celui qu'on sélectionne en cliquant sur la remarque. */
  noeuds: string[];
  /** Lettre du circuit concerné, s'il y en a une. */
  circuit?: string;
  message: string;
  /** Article du RGIE, ex. « 4.4.1.4 (tableau 4.11) ». */
  article: string;
  correction?: string;
  /** Courte citation du texte du RGIE sur lequel repose la remarque. */
  citation?: string;
}

/** Nom de chaque règle, montré dans la fenêtre de vérification. */
// liste-a-traduire (affichée avec t())
export const NOMS_REGLES: Record<string, string> = {
  'calibre-section': 'Calibre de la protection selon la section du câble',
  'affichette-1mm2': 'Câble ancien de 1 mm²',
  'section-minimale': 'Section minimale des conducteurs',
  'prises-par-circuit': 'Nombre de prises par circuit',
  'differentiel-30ma': 'Différentiel 30 mA',
  'circuit-dedie': 'Circuit réservé à un appareil',
  'borne-prise': 'Borne de recharge raccordée en direct',
  'borne-dediee': 'Circuit réservé à la borne de recharge',
  'borne-differentiel': 'Différentiel de la borne de recharge',
  'differentiel-general': 'Différentiel général',
  'circuits-par-30ma': 'Nombre de circuits par différentiel 30 mA',
  'differentiel-type': 'Type du différentiel',
  'differentiel-tete-40a': 'Calibre du différentiel général',
  'transformateur-tension': 'Tension du transformateur',
  'disjoncteur-unipolaire': 'Disjoncteur bipolaire',
  'pouvoir-coupure': 'Pouvoir de coupure',
  'prise-terre': 'Terre des prises',
  'prise-enfant': 'Protection « enfant » des prises',
  'terre-absente': 'Prise de terre sur le schéma',
  'deux-circuits-eclairage': 'Deux circuits d’éclairage',
  'chauffage-noye': 'Chauffage noyé dans une paroi',
  'terre-30-ohms': 'Prise de terre de plus de 30 Ω',
  'terre-100-ohms': 'Résistance de la prise de terre',
  'section-pe': 'Section du conducteur de protection',
  'masse-terre': 'Appareil sans conducteur de protection',
  'fils-sans-conduit': 'Fils sans conduit',
  'schema-tn-c': 'Schéma TN-C',
  'sources-schema': 'Sources sur le schéma',
  'photovoltaique-mentions': 'Installation photovoltaïque : mesures sur place',
  'onduleur-differentiel': 'Différentiel de l’onduleur',
  'onduleur-section': 'Section du câble de l’onduleur',
};

/** Tableau 4.11 : calibre maximal [fusible, disjoncteur] selon la section des conducteurs (mm²). */
const TABLEAU_4_11: Record<number, [number, number]> = {
  0.5: [2, 4],
  0.75: [4, 6],
  1: [6, 10],
  1.5: [10, 16],
  2.5: [16, 20],
  4: [20, 25],
  6: [32, 40],
  10: [50, 63],
  16: [63, 80],
  25: [80, 100],
  35: [100, 125],
};
const SECTIONS_TABLEAU = Object.keys(TABLEAU_4_11)
  .map(Number)
  .sort((a, b) => a - b);

/** Appareils qui ont leur propre circuit (5.2.1.2). */
// liste-a-traduire (affichée avec t())
const APPAREILS_DEDIES: Record<string, string> = {
  'lave-linge': 'le lave-linge',
  'seche-linge': 'le sèche-linge',
  'lave-vaisselle': 'le lave-vaisselle',
  cuisiniere: 'la cuisinière (taque)',
  four: 'le four',
  'four-vapeur': 'le four à vapeur',
};
/** Appareils qui doivent être derrière un différentiel 30 mA (4.2.4.3 b, point 4). */
const APPAREILS_30MA = ['lave-linge', 'seche-linge', 'lave-vaisselle'];
/** Ce qui consomme, sans compter deux fois une prise et l'appareil qui y est branché. */
const pointsDUtilisation = (contenu: Noeud[]) => contenu.filter((n) => CONSOMMATEURS.has(n.type) && !estPriseDAppareil(n));
/** Appareils sûrement fixes ou à poste fixe : leur prise peut se passer du 30 mA (4.2.4.3 b, 5e et 8e alinéas). */
const TYPES_FIXES = new Set(['chauffage', 'chauffe-eau', 'chaudiere', 'borne-recharge', 'pompe']);
const APPAREILS_FIXES = new Set(['cuisiniere', 'four', 'four-vapeur', 'frigo', 'congelateur', 'pompe-chaleur']);
/** Ce qui commande une lampe ou un appareil : « appareil de manœuvre » (5.3.5.2 b) ; un câble qui n'aboutit qu'à lui peut être sans terre (5.4.3.6). */
const COMMANDES = new Set([
  'interrupteur',
  'bouton-poussoir',
  'interrupteur-rotatif',
  'detecteur-mouvement',
  'relais',
  'contact',
  'module',
]);
/** Au-delà de ces éléments, autre tension ou circuit de commande : pas de règle de section. */
const AUTRE_SOURCE = new Set(['transformateur', 'onduleur', 'module']);

const p = (n: Noeud): Record<string, unknown> => {
  const t = typeElement(n.type);
  return t ? proprietesCompletes(t, n.proprietes) : n.proprietes;
};
const nombre = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const mm2 = (s: number) => `${formatNombre(s)} mm²`;
const estProt = (n: Noeud) => estProtection(typeElement(n.type), n.proprietes);
const estDiff = (n: Noeud) => n.type === 'differentiel';
const sensibilite = (n: Noeud) => nombre(p(n).sensibilite) ?? Infinity;

/** Tout ce qui suit un élément. */
const sous = (n: Noeud): Noeud[] => n.enfants.flatMap((e) => [e, ...sous(e)]);
const sansPe = (cable: Noeud) => p(cable).terre === false && (p(cable).peSepare ?? '') === '';
/** Câble qui n'aboutit qu'à des interrupteurs : pas de conducteur de protection exigé (5.4.3.6). */
const versInterrupteur = (cable: Noeud) => {
  const suite = sous(cable);
  return suite.some((x) => COMMANDES.has(x.type)) && !suite.some((x) => CONSOMMATEURS.has(x.type));
};
/** Transformateur vers la très basse tension (« 230/24V ») ; tension non écrite : on ne peut pas dire le contraire. */
const versTbt = (n: Noeud) => {
  if (n.type !== 'transformateur') return false;
  // « 400/3x230V », « 400/3N400V » : le 3 est le nombre de phases, pas la tension.
  const m = /\/\s*(?:3\s*(?:[x×]|N)\s*)?(\d+)/i.exec(String(p(n).inscription ?? ''));
  return !m || Number(m[1]) <= 50;
};

interface Circuit {
  protection: Noeud;
  /** Ancêtres de la protection, de la racine au parent. */
  amont: Noeud[];
  /** Éléments du circuit (sans la protection), jusqu'aux protections suivantes exclues. */
  contenu: Noeud[];
  /** Câbles du circuit qui ne sont pas derrière un transformateur, un onduleur ou un module. */
  cables: Noeud[];
  /** Aucune autre protection en aval (2.6.1) ; un différentiel sans disjoncteur ne coupe pas le circuit. */
  terminal: boolean;
  /** Derrière un transformateur vers la très basse tension : ni section minimale ni conducteur de protection exigés. */
  tbt: boolean;
  /** Partie réalisée avant le 1/10/1981 (dérogations 8.2.1). */
  ancien: boolean;
  /** Partie existante « ancien RGIE » (dérogations 8.2.2) ; faux si `ancien`. */
  ancienRgie: boolean;
  lettre?: string;
}

/** Époque d'une partie existante, d'après les cases cochées sur elle ou en amont. */
function epoque(chemin: Noeud[]) {
  const ancien = chemin.some((n) => n.proprietes.partieAncienne === true);
  return { ancien, ancienRgie: !ancien && chemin.some((n) => n.proprietes.partieAncienRgie === true) };
}

function analyser(racine: Noeud) {
  /** Ancêtres de chaque élément, de la racine au parent. */
  const amontDe = new Map<Noeud, Noeud[]>();
  const reperes = numeroter(racine);
  const circuits: Circuit[] = [];
  const differentiels: { noeud: Noeud; amont: Noeud[]; ancien: boolean; ancienRgie: boolean }[] = [];

  const visiter = (n: Noeud, amont: Noeud[]) => {
    const chemin = [...amont, n];
    amontDe.set(n, amont);
    if (estDiff(n)) differentiels.push({ noeud: n, amont, ...epoque(chemin) });
    if (estProt(n)) {
      const contenu: Noeud[] = [];
      const cables: Noeud[] = [];
      let terminal = true;
      const descendre = (x: Noeud, autreSource: boolean) => {
        for (const e of x.enfants) {
          if (estProt(e)) {
            terminal = false;
            continue;
          }
          contenu.push(e);
          if (e.type === 'cable' && !autreSource) cables.push(e);
          descendre(e, autreSource || AUTRE_SOURCE.has(e.type));
        }
      };
      descendre(n, false);
      circuits.push({
        protection: n,
        amont,
        contenu,
        cables,
        terminal,
        tbt: amont.some(versTbt),
        ...epoque(chemin),
        lettre: reperes.get(n.id)?.circuit,
      });
    }
    for (const e of n.enfants) visiter(e, chemin);
  };
  visiter(racine, []);
  return { circuits, differentiels, amontDe };
}

/** Calibre de surintensité d'une protection (A) et colonne du tableau 4.11 (0 = fusible, 1 = disjoncteur). */
function calibreDe(n: Noeud): { calibre: number; colonne: 0 | 1 } | null {
  const v = p(n);
  if (n.type === 'fusible') return nombre(v.calibre) ? { calibre: v.calibre as number, colonne: 0 } : null;
  if (n.type === 'disjoncteur') return nombre(v.calibre) ? { calibre: v.calibre as number, colonne: 1 } : null;
  if (n.type === 'differentiel' && v.disjoncteur === true) {
    const c = nombre(v.calibreDisjoncteur) ?? nombre(v.calibre);
    return c ? { calibre: c, colonne: 1 } : null;
  }
  return null;
}

const nomCircuit = (c: Circuit) => (c.lettre ? t('Circuit {lettre}', { lettre: c.lettre }) : t('Circuit sans lettre'));
const compter = (c: Circuit, type: string) => c.contenu.filter((n) => n.type === type);

/** Citations du RGIE (Livre 1, version 2026), recopiées de sources\rgie\. */
// liste-a-traduire (affichée avec t())
const CITATIONS = {
  tableau411:
    'Pour les installations domestiques, l’intensité nominale maximale des coupe-circuit à fusibles ou l’intensité maximale du disjoncteur qui protègent une canalisation électrique est donnée au tableau 4.11.',
  affichette: 'La présence d’un circuit d’une section inférieure à 1,5 mm² est signalée au moyen d’une affichette rectangulaire.',
  section25: 'L’emploi de conducteurs isolés d’une section inférieure à 2,5 mm² est interdite. (Exceptions : tableau 5.1.)',
  section15: 'Tableau 5.1 : 1,5 mm² pour les canalisations appartenant à des circuits ne comportant pas de socle de prise de courant.',
  commande:
    'Tableau 5.1 : 0,75 et 0,5 mm² pour les canalisations appartenant à des circuits de commande, contrôle, signalisation et mesure.',
  section1mm:
    'Laisser en service les canalisations électriques dont les conducteurs isolés ont une section inférieure à 2,5 mm², mais au moins égale à 1 mm².',
  emcb: 'Laisser en service les canalisations électriques EMCB et EMCVB d’une section de 1 mm² et les canalisations électriques CTLB et VTLB d’une section de 0,75 mm² à condition qu’elles font partie de circuits sans socles de prise de courant […] entamée avant le 17 mai 1986.',
  huitPrises: 'Le nombre de socles de prise de courant simples ou multiples est limité à huit par circuit terminal.',
  trenteMa:
    'Au moins un dispositif de protection à courant différentiel-résiduel à haute ou très haute sensibilité est placé auquel sont raccordés au moins les circuits suivants : les socles de prise de courant […] ; l’éclairage ; […] les lave-linges, les sèche-linges et les lave-vaisselles.',
  dedie:
    'Le lave-linge, le lave-vaisselle, le sèche-linge, la cuisinière électrique, la taque de cuisson électrique et le four électrique sont aussi alimentés séparément par un circuit dédié.',
  chauffage: 'Les appareils d’un chauffage électrique à poste fixe sont alimentés par un ou plusieurs circuits dédiés.',
  bornePrise: 'Il est interdit de connecter une borne de charge sur une installation électrique fixe au moyen d’une prise de courant.',
  borneDediee: 'Un circuit dédié est prévu pour chaque point de connexion.',
  bornesProtegees:
    'L’exigence de l’alinéa précédent est satisfaite par la mise en œuvre des dispositifs de protection adéquats soit dans l’installation électrique fixe en amont soit dans la borne de charge (ou une combinaison des deux).',
  borneDiff:
    'Chaque circuit dédié en courant alternatif est protégé individuellement par un dispositif de protection à courant différentiel-résiduel avec un courant différentiel de fonctionnement de maximum 30mA.',
  general:
    'Au moins un dispositif de protection à courant différentiel-résiduel, dont le courant différentiel de fonctionnement est au maximum 300 mA, est placé à l’origine de l’installation électrique.',
  assimiles:
    'Les prescriptions applicables à ce circuit sont celles relatives aux circuits alimentant des socles de prise de courant, un appareil fixe ou un ensemble d’appareils fixes commandé par un appareil de manœuvre commun étant assimilé à un socle de prise de courant.',
  huitCircuits:
    'Il est autorisé de placer au maximum 8 circuits terminaux par dispositif de protection à courant différentiel-résiduel mentionné ci-avant.',
  typeA: 'Les dispositifs de protection à courant différentiel-résiduel placés dans les installations domestiques sont au moins du type A.',
  tete40: 'Ceux qui sont placés en tête de l’installation électrique ont une intensité nominale au moins égale à 40 A.',
  tete40AncienRgie:
    'Laisser en service les dispositifs de protection à courant différentiel-résiduel d’une intensité nominale inférieure à 40 A pour les installations électriques dont l’exécution sur place a été entamée avant le 16 septembre 1991.',
  deuxConducteurs:
    'Dans les circuits monophasés ou biphasés des installations domestiques, une détection de surintensité est réalisée sur les deux conducteurs actifs.',
  pdc: 'Les dispositifs de protection contre les surintensités ont un pouvoir de coupure minimal de 3000 A.',
  pdcAval:
    'Les fusibles et disjoncteurs ont le pouvoir de coupure correspondant à la puissance de court-circuit présumée à l’endroit de leur installation.',
  terre:
    'Les socles de prise de courant, à l’exception de ceux à TBTS, comportent tous un contact de terre relié au conducteur de protection de la canalisation électrique.',
  enfant:
    'Les socles de prise de courant dont le courant assigné ne dépasse 16A et la tension assignée ne dépasse pas 250V ont un degré de protection d’au moins IPXX-D.',
  terreAncien:
    'Les socles de prise de courant qui ne comportent pas de contact de terre […] à condition que ces socles de prise de courant soient protégés par un dispositif de protection à courant différentiel-résiduel à haute ou très haute sensibilité.',
  brocheTerre:
    'Les socles de prise de courant disposant d’une broche de terre qui n’est pas effectivement en liaison galvanique avec la prise de terre de l’installation électrique sont interdits.',
  chauffageNoye:
    'Si le chauffage électrique est réalisé au moyen de résistances noyées dans une paroi […], ce dernier est protégé séparément par un dispositif de protection à courant différentiel-résiduel d’un courant différentiel de fonctionnement de maximum 100 mA.',
  trenteOhms:
    'Si la résistance de dispersion de la prise de terre est supérieure à 30 ohms, le nombre de dispositifs de protection à courant différentiel-résiduel à haute ou très haute sensibilité […] est au moins de deux. Chaque dispositif […] reprend au maximum seize socles de prise de courant simples ou multiples.',
  trenteOhms100:
    'Les dispositifs de protection à courant différentiel-résiduel placés à l’origine de l’installation électrique sont aussi complétés par au moins un dispositif de protection à courant différentiel-résiduel d’un courant différentiel de fonctionnement de maximum 100 mA par circuit ou groupe de circuits.',
  centOhms:
    'Pour les installations domestiques […], la prise de terre est réalisée conformément aux dispositions de la sous-section 5.4.2.1. et sa résistance de dispersion est inférieure à 100 Ω.',
  sectionPe:
    'Tableau 5.10 : S ≤ 16 → Sp = S ; 16 < S ≤ 35 → 16 ; S > 35 → 0,5 S. Lorsque le conducteur de protection ne fait pas partie de la canalisation électrique d’alimentation, il a au moins une section de 2,5 mm² s’il comporte une protection mécanique, 4 mm² sinon.',
  peCanalisations:
    'Dans les installations domestiques, les canalisations électriques comportent un conducteur de protection, à l’exception de celles aboutissant aux interrupteurs, de celles à très basse tension de sécurité et de celles en amont du ou des différentiels généraux.',
  filsEncastres:
    'Il est interdit de placer des conducteurs uniquement pourvus d’une isolation principale noyés dans les parois, planchers et plafonds.',
  filsApparents:
    'A l’exception des conducteurs de protection ou d’équipotentialité indépendants […], seul le placement de câbles est admis pour la pose à l’air libre et le montage en apparent.',
  tnc: 'Le schéma TN-C est interdit: […] 2. dans les installations domestiques, les parties communes d’un ensemble résidentiel […].',
  pv: 'Le repérage des conducteurs en courant continu et des conducteurs actifs en courant alternatif ; la présence des panneaux d’avertissement […] « Ne pas déconnecter en charge » et « Installation électrique toujours sous tension » ; la mise à la terre, sauf si interdit par le fabricant, des cadres métalliques des modules […] au minimum 2.5 mm² si il comporte une protection mécanique ; 4 mm² si il ne comporte pas de protection mécanique.',
  sources: 'Les schémas unifilaires reprennent au moins: […] les sources (transformateur, panneau solaire, onduleur, batterie, …).',
  eclairage:
    'Les circuits alimentant les appareils d’éclairage sont au moins au nombre de deux circuits distincts pour les unités d’habitation qui comprennent plus de deux locaux et/ou emplacements.',
};

/**
 * Toutes les remarques RGIE. `nature` (onglet Document) : '' quand ce n'est pas précisé (fichier
 * Trikker…). Les règles qui ont une dérogation pour les parties existantes (8.2.1, 8.2.2) ne
 * donnent « non conforme » que pour une installation nouvelle ; sinon « à vérifier ».
 * Remarques triées : non conformes, puis à vérifier, puis à faire sur place.
 */
export function verifier(
  racine: Noeud,
  nature: NatureInstallation = '',
  epoque: EpoqueInstallation = '',
  reseau: { schemaTerre?: string } = {},
): Remarque[] {
  const { circuits, differentiels, amontDe } = analyser(racine);
  // Installation existante d'une seule époque (question posée avant la vérification) : comme si
  // chaque partie portait la case « Partie ancienne » ou « ancien RGIE ».
  if (nature === 'existante' && (epoque === 'avant-1981' || epoque === 'ancien-rgie')) {
    for (const x of [...circuits, ...differentiels]) {
      if (epoque === 'avant-1981') [x.ancien, x.ancienRgie] = [true, false];
      else if (!x.ancien) x.ancienRgie = true;
    }
  }
  const res: Remarque[] = [];
  const terminaux = circuits.filter((c) => c.terminal);
  const diffsAuDessus = (c: Circuit) => [...c.amont, c.protection].filter(estDiff);
  /** Élément protégé par un différentiel de `max` mA au plus, où qu'il soit sur son chemin (aussi après le disjoncteur). */
  const protege = (x: Noeud, max: number) => amontDe.get(x)!.some((d) => estDiff(d) && sensibilite(d) <= max);
  const sous30 = (x: Noeud) => protege(x, 30);
  /** Rien à alimenter hors d'un tel différentiel placé dans le circuit, après sa protection. */
  const protegeApres = (c: Circuit, max: number) =>
    c.contenu.some((d) => estDiff(d) && sensibilite(d) <= max) && c.contenu.every((x) => !CONSOMMATEURS.has(x.type) || protege(x, max));
  /** Prises du circuit, sans celles en très basse tension derrière un transformateur (autre circuit, 5.3.5.2 b). */
  const prisesDe = (c: Circuit) => c.contenu.filter((x) => x.type === 'prise' && !amontDe.get(x)!.some(versTbt));
  /** Partie neuve, existante (case cochée, ou installation existante), ou on ne sait pas. */
  const statut = (x: { ancien: boolean; ancienRgie: boolean }) =>
    x.ancien || x.ancienRgie || (nature === 'existante' && epoque !== 'actuel' && epoque !== '2020-2023')
      ? 'existant'
      : nature === 'nouvelle' || epoque === 'actuel' || epoque === '2020-2023'
        ? 'neuf'
        : 'inconnu';
  /** Partie existante (8.2.1 ou 8.2.2) : dérogations communes aux deux. */
  const existant = (x: { ancien: boolean; ancienRgie: boolean }) => statut(x) === 'existant';
  const neuf = (x: { ancien: boolean; ancienRgie: boolean }) => statut(x) === 'neuf';
  /**
   * Commencée du 1/6/2020 au 31/5/2023 : RGIE actuel, sauf ce qu'a ajouté l'arrêté royal du 5/3/2023, en vigueur le 1/6/2023 (30 mA
   * pour toutes les prises et l'éclairage, 8 circuits par 30 mA, prise de terre de plus de 30 Ω) : admis (6.5.8.1, 1).
   */
  const avant2023 = nature === 'existante' && epoque === '2020-2023';
  /** Une remarque qui a une dérogation pour l'existant devient « à vérifier » quand on ne sait pas si la partie est neuve. */
  const ajouter = (r: Remarque, x?: { ancien: boolean; ancienRgie: boolean }, derogation?: string) =>
    res.push(
      x && derogation && !neuf(x) && r.gravite === 'erreur'
        ? {
            ...r,
            gravite: 'attention',
            message: t('{message} Admis dans une partie existante ({derogation}) ; non conforme si l’installation est nouvelle.', {
              message: r.message,
              derogation,
            }),
            article: `${r.article} ; ${derogation}`,
          }
        : r,
    );

  for (const c of circuits) {
    const nom = nomCircuit(c);
    const protection = c.protection;
    const cal = calibreDe(protection);

    // 1. Calibre maximal selon la section (4.4.1.4, tableau 4.11 ; 8.2.1, 5 pour le 1 mm² ancien).
    if (cal) {
      for (const cable of c.cables) {
        const s = nombre(p(cable).section);
        const ligne = s !== undefined ? TABLEAU_4_11[s] : undefined;
        if (!s || !ligne || cal.calibre <= ligne[cal.colonne]) continue;
        const max = ligne[cal.colonne];
        const sectionMin = SECTIONS_TABLEAU.find((x) => TABLEAU_4_11[x]![cal.colonne] >= cal.calibre);
        // Phrases entières pour chaque appareil (en allemand, l'article change avec le nom).
        const fusible = cal.colonne === 0;
        const appareil = fusible ? t('fusible') : t('disjoncteur');
        ajouter({
          regle: 'calibre-section',
          gravite: 'erreur',
          noeuds: [protection.id, cable.id],
          circuit: c.lettre,
          message: t('{nom} : {appareil} de {calibre} A sur un câble de {v4}. Au maximum {max} A pour {v6}.', {
            nom,
            appareil,
            calibre: cal.calibre,
            v4: mm2(s),
            max,
            v6: mm2(s),
          }),
          article: '4.4.1.4 (tableau 4.11)',
          correction: sectionMin
            ? fusible
              ? t('Mettre un fusible de {max} A au plus, ou un câble d’au moins {section}.', { max, section: mm2(sectionMin) })
              : t('Mettre un disjoncteur de {max} A au plus, ou un câble d’au moins {section}.', { max, section: mm2(sectionMin) })
            : fusible
              ? t('Mettre un fusible de {max} A au plus.', { max })
              : t('Mettre un disjoncteur de {max} A au plus.', { max }),
          citation: CITATIONS.tableau411,
        });
      }
    }

    // 2. Section minimale (5.2.1.2, tableau 5.1) ; avant 1981 : 1 mm² admis (8.2.1, 5) ;
    // ancien RGIE : 1 ou 0,75 mm² admis pour certains câbles posés avant le 17/5/1986 (8.2.2, 5).
    const prises = prisesDe(c);
    const prisesHorsTableau = prises.filter((x) => !(p(x).dansTableau === true && (nombre(p(x).nombre) ?? 1) <= 1));
    const consommateurs = pointsDUtilisation(c.contenu);
    for (const cable of c.tbt ? [] : c.cables) {
      const s = nombre(p(cable).section);
      if (s === undefined) continue;
      const min = prisesHorsTableau.length ? 2.5 : 1.5;
      if (s >= min) continue;
      if (c.ancien && s >= 1) {
        if (s < 1.5)
          ajouter({
            regle: 'affichette-1mm2',
            gravite: 'info',
            noeuds: [cable.id, protection.id],
            circuit: c.lettre,
            message: t('{nom} : câble ancien de {v2} (partie ancienne, admis).', { nom, v2: mm2(s) }),
            article: '8.2.1, 3 et 5',
            correction: t(
              'À faire sur place : affichette « 1 mm² 10 A 6 A » (rouge sur fond blanc, 8 × 5 cm) sur la porte du tableau ; 6 A (fusible) ou 10 A (disjoncteur) au plus.',
            ),
            citation: CITATIONS.affichette,
          });
        continue;
      }
      // Rien à alimenter sur ce circuit : c'est peut-être un circuit de commande ou de signalisation (0,5 mm² admis).
      const commande = !consommateurs.length && s >= 0.5;
      // Ancien RGIE : EMCB/EMCVB 1 mm² ou CTLB/VTLB 0,75 mm² sans prises, posés avant le 17/5/1986.
      const ancienAdmis = c.ancienRgie && !prisesHorsTableau.length && s >= 0.75;
      if (commande || ancienAdmis) {
        ajouter({
          regle: 'section-minimale',
          gravite: 'attention',
          noeuds: [cable.id, protection.id],
          circuit: c.lettre,
          message: commande
            ? t(
                '{nom} : câble de {v2}. Admis seulement pour un circuit de commande, contrôle, signalisation ou mesure ; sinon 1,5 mm² au moins.',
                { nom, v2: mm2(s) },
              )
            : t(
                '{nom} : câble de {v2} en partie « ancien RGIE ». Admis seulement pour un câble EMCB ou EMCVB de 1 mm², ou CTLB ou VTLB de 0,75 mm², posé avant le 17/5/1986.',
                { nom, v2: mm2(s) },
              ),
          article: commande ? '5.2.1.2 (tableau 5.1)' : '8.2.2, 5',
          correction: t('Sinon, mettre un câble d’au moins {v1}.', { v1: mm2(min) }),
          citation: commande ? CITATIONS.commande : CITATIONS.emcb,
        });
        continue;
      }
      ajouter(
        {
          regle: 'section-minimale',
          gravite: 'erreur',
          noeuds: [cable.id, protection.id],
          circuit: c.lettre,
          message: prisesHorsTableau.length
            ? t('{nom} : câble de {v2} sur un circuit avec prises. Au moins 2,5 mm².', { nom, v2: mm2(s) })
            : t('{nom} : câble de {v2}. Au moins 1,5 mm² (sauf circuit de commande ou de signalisation).', { nom, v2: mm2(s) }),
          article: c.ancien ? t('5.2.1.2 (tableau 5.1) ; 8.2.1, 5 : 1 mm² au moins en partie ancienne') : '5.2.1.2 (tableau 5.1)',
          correction: t('Mettre un câble d’au moins {v1}.', { v1: mm2(c.ancien ? 1 : min) }),
          citation: c.ancien ? CITATIONS.section1mm : prisesHorsTableau.length ? CITATIONS.section25 : CITATIONS.section15,
        },
        // 1 mm² au moins : admis avant le 1/10/1981 (8.2.1, 5) ; pas en partie « ancien RGIE » (déjà vue plus haut).
        !c.ancien && !c.ancienRgie && s >= 1 ? c : undefined,
        t('8.2.1, 5 : 1 mm² au moins avant le 1/10/1981'),
      );
    }

    // 3. Huit socles de prise au plus par circuit terminal (5.3.5.2 b) ; partie existante : admis (8.2.1, 6 b ; 8.2.2, 6).
    // Dernier alinéa : un appareil fixe, ou un ensemble d'appareils fixes à commande commune, compte pour un socle.
    if (c.terminal && prises.length && !existant(c)) {
      const { surs, possibles } = assimiles(c.contenu, amontDe);
      const n = prises.length + surs;
      const total = n + possibles;
      if (total > 8)
        ajouter(
          {
            regle: 'prises-par-circuit',
            // Lampes et appareils commandés : le schéma ne dit pas sûrement lesquels ont une commande commune.
            gravite: n > 8 ? 'erreur' : 'attention',
            noeuds: [protection.id],
            circuit: c.lettre,
            message:
              prises.length > 8
                ? t('{nom} : {length} socles de prise. Au maximum 8 par circuit (une prise double compte pour un).', {
                    nom,
                    length: prises.length,
                  })
                : n > 8
                  ? t(
                      '{nom} : {length} socles de prise et {surs} appareil(s) fixe(s), soit {n}. Au maximum 8 par circuit : un appareil fixe compte comme une prise.',
                      { nom, length: prises.length, surs, n },
                    )
                  : t(
                      '{nom} : {length} socles de prise, et {total} en comptant les lampes et les appareils fixes. Au maximum 8 par circuit : des lampes ou des appareils fixes avec la même commande comptent ensemble pour une prise.',
                      { nom, length: prises.length, total },
                    ),
            article: '5.3.5.2 b',
            correction:
              prises.length > 8
                ? t('Répartir les prises sur un circuit de plus.')
                : t('Répartir les prises, les lampes et les appareils sur un circuit de plus.'),
            citation: prises.length > 8 ? CITATIONS.huitPrises : CITATIONS.assimiles,
          },
          c,
          '8.2.1, 6 b ; 8.2.2, 6',
        );
    }

    // 4. Différentiel 30 mA pour les prises, l'éclairage, lave-linge, sèche-linge, lave-vaisselle (4.2.4.3 b), aussi quand
    // le circuit continue vers une autre protection. Prise d'un appareil fixe (frigo, chaudière) : pas exigé.
    const sans30 = prises.filter((x) => p(x).transformateur !== true && !sous30(x));
    const prisesNormales = sans30.filter((x) => !estPriseDAppareil(x));
    const prisesDouteuses = sans30.filter((x) => estPriseDAppareil(x) && !estFixe(x.enfants[0]!));
    const lampes = compter(c, 'point-lumineux').filter((x) => !sous30(x));
    const appareils30 = c.contenu.filter((n) => n.type === 'appareil' && APPAREILS_30MA.includes(String(p(n).type)) && !sous30(n));
    const ancienDispense = (existant(c) || avant2023) && !appareils30.length; // 6.5.8.1, 1 ; 8.2.1, 16 ; 8.2.2, 10 : prises et éclairage seulement
    if ((prisesNormales.length || prisesDouteuses.length || lampes.length || appareils30.length) && !ancienDispense) {
      const seulePrise =
        !lampes.length &&
        !appareils30.length &&
        (!prisesNormales.length || (c.terminal && prisesNormales.length === 1 && consommateurs.length === 1));
      const quoi = [
        prisesNormales.length && t('des prises'),
        lampes.length && t('de l’éclairage'),
        appareils30.length && t('un lave-linge, sèche-linge ou lave-vaisselle'),
      ]
        .filter(Boolean)
        .join(', ');
      ajouter(
        {
          regle: 'differentiel-30ma',
          gravite: seulePrise ? 'attention' : 'erreur',
          noeuds: [protection.id],
          circuit: c.lettre,
          message: seulePrise
            ? t('{nom} : prise sans différentiel 30 mA (admis seulement si elle sert à un appareil fixe, ex. frigo, chaudière).', { nom })
            : t('{nom} : {quoi} sans différentiel 30 mA.', { nom, quoi }),
          article: '4.2.4.3 b',
          correction: t(
            'Placer ce circuit sous un différentiel 30 mA (ou cocher « Partie ancienne » ou « ancien RGIE » s’il s’agit d’une partie existante).',
          ),
          citation: CITATIONS.trenteMa,
        },
        appareils30.length ? undefined : c,
        '6.5.8.1, 1 ; 8.2.1, 16 ; 8.2.2, 10',
      );
    }

    if (!c.terminal) continue;

    // 5. Circuits dédiés (5.2.1.2) ; partie existante : admis (8.2.1, 5 ; 8.2.2, 5).
    if (!existant(c) && consommateurs.length > 1) {
      const dedie = consommateurs.find((n) => n.type === 'appareil' && APPAREILS_DEDIES[String(p(n).type)]);
      const chauffage = consommateurs.some((n) => n.type === 'chauffage') && consommateurs.some((n) => n.type !== 'chauffage');
      if (dedie || chauffage)
        ajouter(
          {
            regle: 'circuit-dedie',
            gravite: 'erreur',
            noeuds: [protection.id, ...(dedie ? [dedie.id] : [])],
            circuit: c.lettre,
            message: dedie
              ? t('{nom} : {v2} doit être seul sur son circuit.', { nom, v2: t(APPAREILS_DEDIES[String(p(dedie).type)] ?? '') })
              : t('{nom} : le chauffage électrique doit avoir son propre circuit (sans prises ni éclairage).', { nom }),
            article: '5.2.1.2',
            correction: t('Lui donner un circuit à part.'),
            citation: dedie ? CITATIONS.dedie : CITATIONS.chauffage,
          },
          c,
          '8.2.1, 5 ; 8.2.2, 5',
        );
    }

    // 6. Borne de recharge (7.22) ; plusieurs bornes sur un circuit : chaque remarque une seule fois.
    const bornes = compter(c, 'borne-recharge');
    if (!bornes.length) continue;
    if (c.contenu.some((n) => n.type === 'prise'))
      ajouter({
        regle: 'borne-prise',
        gravite: 'erreur',
        noeuds: [bornes[0]!.id],
        circuit: c.lettre,
        message: t('{nom} : une borne de recharge ne se raccorde jamais par une prise, et son circuit ne sert qu’à elle.', { nom }),
        article: '7.22.3',
        correction: t('Raccorder la borne en direct, sur un circuit qui lui est réservé.'),
        citation: CITATIONS.bornePrise,
      });
    else if (consommateurs.length > bornes.length)
      ajouter({
        regle: 'borne-dediee',
        gravite: 'erreur',
        noeuds: [bornes[0]!.id, protection.id],
        circuit: c.lettre,
        message: t('{nom} : le circuit d’une borne de recharge ne sert qu’à elle.', { nom }),
        article: '7.22.3',
        correction: t('Mettre les autres appareils sur un autre circuit.'),
        citation: CITATIONS.borneDediee,
      });
    else if (bornes.length > 1)
      // La protection de chaque point de connexion peut être dans la borne (7.22.3, 3e alinéa) : le schéma ne le dit pas.
      ajouter({
        regle: 'borne-dediee',
        gravite: 'attention',
        noeuds: bornes.map((x) => x.id),
        circuit: c.lettre,
        message: t(
          '{nom} : {length} bornes de recharge sur le même circuit. Admis seulement si les protections de chaque point de connexion sont dans les bornes.',
          { nom, length: bornes.length },
        ),
        article: '7.22.3',
        correction: t('Sinon, un circuit pour chaque borne.'),
        citation: CITATIONS.bornesProtegees,
      });
    const dites = new Set<string>();
    for (const borne of bornes) {
      const diff = [...amontDe.get(borne)!].reverse().find(estDiff);
      const typeDiff = diff ? String(p(diff).typeDiff ?? '').trim() : '';
      const bon30 = diff && sensibilite(diff) <= 30;
      // Seul circuit derrière ce différentiel ; une réserve (rien, ou un câble seul) n'est pas un autre circuit.
      const derriere = new Set(diff ? sous(diff) : []);
      const individuel = !terminaux.some((x) => x !== c && x.contenu.some((e) => e.type !== 'cable' && derriere.has(e)));
      // Type AC avec RDC-DD : déjà dit par la règle 9 (type A au moins).
      const bonType = typeDiff === 'B' || (typeDiff !== '' && p(borne).rdcdd === true);
      if (bon30 && individuel && bonType) continue;
      const message = !bon30
        ? t('{nom} : pas de différentiel 30 mA propre à la borne dans le tableau.', { nom })
        : !individuel
          ? t('{nom} : le différentiel 30 mA de la borne protège aussi d’autres circuits.', { nom })
          : !typeDiff
            ? t('{nom} : type du différentiel de la borne non précisé.', { nom })
            : t('{nom} : différentiel de type {typeDiff} sans détection du courant continu (RDC-DD 6 mA) dans la borne.', {
                nom,
                typeDiff,
              });
      if (dites.has(message)) continue;
      dites.add(message);
      ajouter({
        regle: 'borne-differentiel',
        gravite: 'attention',
        noeuds: [borne.id, ...(diff ? [diff.id] : [])],
        circuit: c.lettre,
        message,
        article: '7.22.4.1',
        correction: t(
          'Un différentiel 30 mA pour ce seul circuit, de type B, ou de type A avec RDC-DD 6 mA dans la borne. Sans objet si cette protection est intégrée dans la borne.',
        ),
        citation: CITATIONS.borneDiff,
      });
    }
  }

  // 7. Différentiel général 300 mA au plus pour tous les circuits (4.2.4.3 b) ; aucune dérogation (8.2).
  // Aussi un circuit qui alimente lui-même des points et une autre protection (même de réserve) : l'erreur se cachait.
  for (const c of circuits.filter((x) => x.terminal || x.contenu.some((n) => CONSOMMATEURS.has(n.type)))) {
    if (diffsAuDessus(c).some((d) => sensibilite(d) <= 300)) continue;
    // Différentiel après la protection : à l'origine si toute l'installation passe par lui ; sinon, à vérifier.
    const apres = protegeApres(c, 300);
    if (apres && (terminaux.length === 1 || !c.terminal)) continue;
    ajouter({
      regle: 'differentiel-general',
      gravite: apres ? 'attention' : 'erreur',
      noeuds: [c.protection.id],
      circuit: c.lettre,
      message: apres
        ? t('{v1} : le différentiel est placé après la protection du circuit, et aucun différentiel de 300 mA au plus n’est en amont.', {
            v1: nomCircuit(c),
          })
        : t('{v1} : aucun différentiel de 300 mA au plus en amont.', { v1: nomCircuit(c) }),
      article: '4.2.4.3 b',
      correction: t('Placer un différentiel général de 300 mA au plus à l’origine de l’installation.'),
      citation: CITATIONS.general,
    });
  }

  for (const d of differentiels) {
    const v = p(d.noeud);
    // Circuits raccordés à ce différentiel (le plus proche au-dessus d'eux), sans les disjoncteurs de réserve (rien derrière).
    const nb = terminaux.filter(
      (c) => c.contenu.some((x) => !estDiff(x)) && [...diffsAuDessus(c)].reverse().find((x) => sensibilite(x) <= 30) === d.noeud,
    ).length;
    // 8. Huit circuits au plus par différentiel 30 mA (4.2.4.3 b), depuis l'arrêté royal du 5/3/2023 (en vigueur le 1/6/2023) ;
    // installation commencée avant : admis (6.5.8.1, 1 ; 8.2.1, 16 ; 8.2.2, 10).
    if (sensibilite(d.noeud) <= 30 && nb > 8 && !existant(d) && !avant2023)
      ajouter(
        {
          regle: 'circuits-par-30ma',
          gravite: 'erreur',
          noeuds: [d.noeud.id],
          message: t(
            'Différentiel {v1} mA : {nb} circuits. Au maximum 8 par différentiel 30 mA, pour une installation commencée à partir du 1/6/2023.',
            {
              v1: formatNombre(sensibilite(d.noeud)),
              nb,
            },
          ),
          article: '4.2.4.3 b',
          correction: t('Ajouter un différentiel 30 mA et y déplacer une partie des circuits.'),
          citation: CITATIONS.huitCircuits,
        },
        d,
        '6.5.8.1, 1 ; 8.2.1, 16 ; 8.2.2, 10',
      );
    // 9. Type A au moins (5.3.5.3 a) ; partie existante : pas de dérogation écrite, mais le matériel
    // posé selon les règles de l'époque peut rester sous conditions (8.2.1, 1 ; 8.2.2, 1) : à vérifier.
    if (v.typeDiff === 'AC')
      ajouter({
        regle: 'differentiel-type',
        gravite: neuf(d) ? 'erreur' : 'attention',
        noeuds: [d.noeud.id],
        message: !neuf(d)
          ? t(
              'Différentiel {v1} mA de type AC : le RGIE demande le type A au moins. Aucune dérogation écrite pour une partie existante, mais à confirmer par l’organisme de contrôle si cette partie l’est.',
              { v1: formatNombre(sensibilite(d.noeud)) },
            )
          : t('Différentiel {v1} mA de type AC : en domestique, type A au moins.', { v1: formatNombre(sensibilite(d.noeud)) }),
        article: '5.3.5.3 a',
        correction: t('Mettre un différentiel de type A (ou F, ou B).'),
        citation: CITATIONS.typeA,
      });
  }

  // Tension du transformateur pas écrite : traité comme très basse tension, mais des prises derrière lui sont à vérifier.
  for (const n of amontDe.keys())
    if (n.type === 'transformateur' && !/\/\s*\d/.test(String(p(n).inscription ?? '')) && sous(n).some((x) => x.type === 'prise'))
      ajouter({
        regle: 'transformateur-tension',
        gravite: 'attention',
        noeuds: [n.id],
        message: t('Prises derrière un transformateur dont la tension n’est pas écrite : les règles des prises ne sont pas vérifiées.'),
        article: '5.3.5.2 b',
        correction: t('Écrire les tensions du transformateur, par exemple 230/24V.'),
        citation: CITATIONS.terre,
      });

  // 10. Différentiel en tête de l'installation : 40 A au moins (5.3.5.3 a) ; avant 1981 : admis (8.2.1, 2) ;
  // ancien RGIE : admis si commencé avant le 16/9/1991 (8.2.2, 2), date que le schéma ne donne pas.
  const points = [...amontDe.keys()].filter((x) => CONSOMMATEURS.has(x.type));
  /** Toute l'installation passe-t-elle par les premiers différentiels placés derrière ces protections ? */
  const toutDerriere = (protections: Noeud[]) => {
    const tetes = differentiels.filter((x) => {
      const dessus = x.amont.filter((n) => estDiff(n) || estProt(n));
      return dessus.length === protections.length && dessus.every((n, i) => n === protections[i]);
    });
    return points.length > 0 && points.every((x) => tetes.some((y) => amontDe.get(x)!.includes(y.noeud)));
  };
  for (const d of differentiels) {
    // Le coffret (tableau principal) ne compte pas : le différentiel principal est dedans. Derrière un disjoncteur de
    // branchement, il est encore en tête si toute l'installation passe par lui (ou par ses voisins directs).
    const enTete = !d.amont.some(estDiff) && (!d.amont.some(estProt) || toutDerriere(d.amont.filter(estProt)));
    const cal = nombre(p(d.noeud).calibre);
    if (enTete && cal !== undefined && cal < 40 && !d.ancien)
      ajouter({
        regle: 'differentiel-tete-40a',
        gravite: neuf(d) ? 'erreur' : 'attention',
        noeuds: [d.noeud.id],
        message: d.ancienRgie
          ? t(
              'Différentiel général de {cal} A en partie « ancien RGIE » : admis seulement si l’installation a été commencée avant le 16/9/1991.',
              { cal },
            )
          : !neuf(d)
            ? t(
                'Différentiel général de {cal} A : au moins 40 A en tête d’une installation nouvelle ; admis dans une partie réalisée avant le 1/10/1981 (8.2.1, 2) ou commencée avant le 16/9/1991 (8.2.2, 2).',
                { cal },
              )
            : t('Différentiel général de {cal} A : au moins 40 A en tête de l’installation.', { cal }),
        article: d.ancienRgie ? '5.3.5.3 a ; 8.2.2, 2' : neuf(d) ? '5.3.5.3 a' : '5.3.5.3 a ; 8.2.1, 2 ; 8.2.2, 2',
        correction: t('Mettre un différentiel général de 40 A au moins (ou cocher « Partie ancienne » s’il date d’avant le 1/10/1981).'),
        citation: d.ancienRgie ? CITATIONS.tete40AncienRgie : CITATIONS.tete40,
      });
  }

  for (const c of circuits) {
    const v = p(c.protection);
    const disjoncteur = c.protection.type === 'disjoncteur';
    if (!disjoncteur && !(estDiff(c.protection) && v.disjoncteur === true)) continue;
    // 11. Détection de surintensité sur les deux conducteurs (4.4.4.2) ; aucune dérogation (8.2).
    if (disjoncteur && nombre(v.poles) === 1)
      ajouter({
        regle: 'disjoncteur-unipolaire',
        // Derrière un transformateur de très basse tension : l'article ne parle pas de ce cas, à vérifier (27/12/2026).
        gravite: c.tbt ? 'attention' : 'erreur',
        noeuds: [c.protection.id],
        circuit: c.lettre,
        message: t('{v1} : disjoncteur unipolaire. En domestique, la surintensité est détectée sur les deux conducteurs.', {
          v1: nomCircuit(c),
        }),
        article: '4.4.4.2',
        correction: t('Mettre un disjoncteur bipolaire (2P).'),
        citation: CITATIONS.deuxConducteurs,
      });
    // 12. Pouvoir de coupure de 3000 A au moins jusqu'aux premières protections après le différentiel
    // général (5.3.5.5 e) ; plus loin (sous-tableau), il dépend du courant de court-circuit à cet endroit.
    const pdc = nombre(v.pouvoirCoupure);
    if (pdc !== undefined && pdc < 3) {
      // Première ligne : aucune protection contre les surintensités entre le différentiel général et lui.
      const general = c.amont.findIndex(estDiff);
      const premiereLigne = !c.amont.slice(general + 1).some((n) => calibreDe(n));
      ajouter({
        regle: 'pouvoir-coupure',
        gravite: premiereLigne ? 'erreur' : 'attention',
        noeuds: [c.protection.id],
        circuit: c.lettre,
        message: premiereLigne
          ? t('{v1} : pouvoir de coupure de {v2} kA. Au moins 3 kA.', { v1: nomCircuit(c), v2: formatNombre(pdc) })
          : t(
              '{v1} : pouvoir de coupure de {v2} kA, derrière une autre protection : il doit couvrir le courant de court-circuit à cet endroit.',
              { v1: nomCircuit(c), v2: formatNombre(pdc) },
            ),
        article: '5.3.5.5 e',
        correction: t('Mettre un disjoncteur de 3 kA (3000 A) au moins.'),
        citation: premiereLigne ? CITATIONS.pdc : CITATIONS.pdcAval,
      });
    }
  }

  // 13. Prises avec contact de terre relié au conducteur de protection (5.3.5.2 b) ;
  // avant 1981 : admis sans terre si protégé par un 30 mA (8.2.1, 6 b) ; ancien RGIE : aucune dérogation.
  for (const c of circuits) {
    const prises = prisesDe(c).filter((n) => p(n).transformateur !== true);
    if (!prises.length) continue;
    const cablesSansPe = c.cables.filter((x) => sansPe(x) && !versInterrupteur(x));
    const sansTerre = [...cablesSansPe, ...prises.filter((x) => p(x).terre === false)];
    if (!sansTerre.length) continue;
    const toutes30 = prises.every(sous30);
    if (c.ancien && toutes30) {
      // Une broche de terre reliée à rien reste interdite (8.2.1, 6 b, fin) ; le programme met la terre d'office sur une
      // prise : à vérifier seulement.
      const broche = prises.find((x) => p(x).terre !== false && amontDe.get(x)!.some((y) => cablesSansPe.includes(y)));
      if (broche)
        ajouter({
          regle: 'prise-terre',
          gravite: 'attention',
          noeuds: [broche.id, c.protection.id],
          circuit: c.lettre,
          message: t(
            '{v1} : prise avec broche de terre sur un câble sans conducteur de protection. En partie ancienne, une prise sans terre est admise, mais pas une broche de terre reliée à rien.',
            { v1: nomCircuit(c) },
          ),
          article: '8.2.1, 6 b',
          correction: t(
            'Décocher « Terre » sur la prise si elle n’a pas de broche ; sinon, relier la broche à la terre ou changer la prise.',
          ),
          citation: CITATIONS.brocheTerre,
        });
      continue;
    }
    const peutEtreAncien = !c.ancienRgie && !neuf(c) && toutes30;
    ajouter(
      {
        regle: 'prise-terre',
        gravite: 'erreur',
        noeuds: [sansTerre[0]!.id, c.protection.id],
        circuit: c.lettre,
        message: c.ancien
          ? t('{v1} : prises sans terre en partie ancienne, admis seulement derrière un différentiel 30 mA.', { v1: nomCircuit(c) })
          : t('{v1} : prise ou câble sans conducteur de protection (terre).', { v1: nomCircuit(c) }),
        article: c.ancien ? '8.2.1, 6 b' : '5.3.5.2 b',
        correction: c.ancien
          ? t('Placer ce circuit sous un différentiel 30 mA.')
          : t('Câble avec conducteur de protection (G) et prises avec terre.'),
        citation: c.ancien ? CITATIONS.terreAncien : CITATIONS.terre,
      },
      peutEtreAncien ? c : undefined,
      t('8.2.1, 6 b : sans terre derrière un 30 mA, avant le 1/10/1981'),
    );
  }

  // 13 b. Prises avec protection « enfant » (IPXX-D, 5.3.5.2 a) : prises jusqu'à 16 A et 250 V, sauf celles réservées à
  // un appareil précis, à verrouillage ou placées dans le tableau (dérogations du même point). Erreur pour une partie neuve ; à vérifier
  // si on ne sait pas ; rien pour une partie existante (8.2.1, 6 a et 8.2.2, 6 : prises laissées en service).
  for (const c of circuits) {
    if (existant(c)) continue;
    const sans = prisesDe(c).filter(
      (n) =>
        p(n).transformateur !== true &&
        p(n).enfant !== true &&
        p(n).dansTableau !== true &&
        p(n).verrouillage !== true &&
        (nombre(p(n).phases) ?? 1) <= 1 &&
        !estPriseDAppareil(n),
    );
    if (!sans.length) continue;
    ajouter({
      regle: 'prise-enfant',
      gravite: neuf(c) ? 'erreur' : 'attention',
      noeuds: [sans[0]!.id, c.protection.id],
      circuit: c.lettre,
      message: t('{v1} : prise sans protection « enfant » (obturateurs, IPXX-D).', { v1: nomCircuit(c) }),
      article: '5.3.5.2 a',
      correction: t('Cocher « Protection enfant » sur la prise, ou la réserver à un appareil précis.'),
      citation: CITATIONS.enfant,
    });
  }

  // 14. Deux circuits d'éclairage au moins (5.3.5.2 b) ; avant 1981 : un seul admis (8.2.1, 14).
  // Le nombre de pièces n'est pas connu : à vérifier.
  const eclairage = circuits.filter((c) => c.contenu.some((n) => n.type === 'point-lumineux'));
  if (eclairage.length === 1 && !eclairage[0]!.ancien)
    ajouter({
      regle: 'deux-circuits-eclairage',
      gravite: 'attention',
      noeuds: [eclairage[0]!.protection.id],
      circuit: eclairage[0]!.lettre,
      message: t('{v1} : seul circuit d’éclairage. Il en faut deux si le logement a plus de deux pièces.', {
        v1: nomCircuit(eclairage[0]!),
      }),
      article: '5.3.5.2 b',
      correction: t('Répartir l’éclairage sur deux circuits.'),
      citation: CITATIONS.eclairage,
    });

  reglesLotC(racine, circuits, differentiels, reseau, ajouter, neuf, protegeApres, avant2023);

  const ordre: Record<Gravite, number> = { erreur: 0, attention: 1, info: 2 };
  return res.sort((a, b) => ordre[a.gravite] - ordre[b.gravite]);
}

type Epoque = { ancien: boolean; ancienRgie: boolean };

/** Fils (conducteurs à isolation principale seule), et non câbles. */
const FILS = /^(VOB|H0[57]V(?!V))/i;
/** Appareils alimentés par un câble qui doit avoir un conducteur de protection (5.4.3.6). */
const APPAREILS_A_TERRE = new Set(['appareil', 'chauffage', 'chauffe-eau', 'moteur', 'pompe', 'borne-recharge', 'chaudiere']);

/**
 * Valeur sûre au moins atteinte par une résistance notée sur le schéma (« 59,1 », « > 30 ») ;
 * rien si elle n'est qu'un maximum (« < 30 ») ou illisible.
 */
export function resistanceMinimale(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const m = /^\s*([<>≤≥]=?)?\s*(\d+(?:[.,]\d+)?)\s*(Ω|ohms?)?\s*$/i.exec(String(v ?? ''));
  if (!m) return undefined;
  if (m[1] && !m[1].startsWith('>') && m[1] !== '≥') return undefined;
  return Number(m[2]!.replace(',', '.'));
}

/** Section écrite librement (« 4 », « 2,5 mm² ») ; rien si illisible. */
const sectionNombre = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const m = /^\s*(\d+(?:[.,]\d+)?)/.exec(String(v ?? ''));
  return m ? Number(m[1]!.replace(',', '.')) : undefined;
};

/** « > 30 » : plus que le nombre écrit. */
const auDela = (v: unknown) => /^\s*>(?!=)/.test(String(v ?? ''));

/** Appareil sûrement fixe ou à poste fixe. */
const estFixe = (n: Noeud) => TYPES_FIXES.has(n.type) || (n.type === 'appareil' && APPAREILS_FIXES.has(String(p(n).type)));

/**
 * Ce qui compte comme un socle de prise en plus des prises (5.3.5.2 b, dernier alinéa) : `surs`, chaque appareil fixe sans
 * commande dessinée ; `possibles`, chaque commande de lampes ou d'appareils (et ce qui n'a pas de commande dessinée, compté
 * une seule fois). Sans les appareils branchés sur une prise (déjà comptée) ni ceux d'un circuit dédié (5.2.1.2).
 */
function assimiles(contenu: Noeud[], amontDe: Map<Noeud, Noeud[]>, lampes = true): { surs: number; possibles: number } {
  let surs = 0;
  const groupes = new Set<Noeud | null>();
  for (const n of contenu) {
    if (!CONSOMMATEURS.has(n.type) || n.type === 'prise' || n.type === 'chauffage' || n.type === 'borne-recharge') continue;
    if (n.type === 'point-lumineux' && !lampes) continue;
    if (n.type === 'appareil' && APPAREILS_DEDIES[String(p(n).type)]) continue;
    const amont = amontDe.get(n)!;
    if (amont.length && estPriseDAppareil(amont[amont.length - 1]!)) continue;
    const commande = [...amont].reverse().find((x) => COMMANDES.has(x.type));
    if (!commande && estFixe(n)) surs++;
    else groupes.add(commande ?? null);
  }
  return { surs, possibles: groupes.size };
}

/** Règles du lot C (relues dans le RGIE, avec citation) : chauffage noyé, terre, PE, fils, TN-C, sources. */
function reglesLotC(
  racine: Noeud,
  circuits: Circuit[],
  differentiels: { noeud: Noeud; amont: Noeud[]; ancien: boolean; ancienRgie: boolean }[],
  reseau: { schemaTerre?: string },
  ajouter: (r: Remarque, x?: Epoque, derogation?: string) => void,
  neuf: (x: Epoque) => boolean,
  protegeApres: (c: Circuit, max: number) => boolean,
  avant2023: boolean,
) {
  const tous: { n: Noeud; amont: Noeud[] }[] = [];
  const parcourirTout = (n: Noeud, amont: Noeud[]) => {
    tous.push({ n, amont });
    for (const e of n.enfants) parcourirTout(e, [...amont, n]);
  };
  parcourirTout(racine, []);
  const amontDe = new Map(tous.map((t) => [t.n, t.amont]));
  const circuitDe = (amont: Noeud[]) => {
    const prot = [...amont].reverse().find(estProt);
    return prot ? circuits.find((c) => c.protection === prot) : undefined;
  };
  const lettres = (liste: Circuit[]) => liste.map((c) => c.lettre ?? '?').join(', ');

  // 15. Chauffage à résistances noyées dans une paroi : protégé séparément par un différentiel de
  // 100 mA au plus (4.2.4.3 b, 9e alinéa) ; aucune dérogation pour l'existant (8.2).
  const vus = new Set<string>();
  for (const { n, amont } of tous) {
    if (n.type !== 'chauffage' || p(n).noye !== true) continue;
    const c = circuitDe(amont);
    const nom = c ? nomCircuit(c) : t('Chauffage');
    const d = [...amont].reverse().find((x) => estDiff(x) && sensibilite(x) <= 100);
    if (!d) {
      ajouter({
        regle: 'chauffage-noye',
        gravite: 'erreur',
        noeuds: [n.id, ...(c ? [c.protection.id] : [])],
        circuit: c?.lettre,
        message: t('{nom} : chauffage à résistances noyées dans une paroi sans différentiel de 100 mA au plus.', { nom }),
        article: '4.2.4.3 b',
        correction: t('Le protéger séparément par un différentiel de 100 mA au plus.'),
        citation: CITATIONS.chauffageNoye,
      });
      continue;
    }
    if (vus.has(d.id)) continue;
    vus.add(d.id);
    const autres = pointsDUtilisation(sous(d)).filter((x) => !(x.type === 'chauffage' && p(x).noye === true));
    if (autres.length)
      ajouter({
        regle: 'chauffage-noye',
        gravite: 'attention',
        noeuds: [d.id, n.id],
        circuit: c?.lettre,
        message: t(
          '{nom} : le différentiel de {v2} mA de ce chauffage noyé dans une paroi protège aussi {length} autre(s) point(s) d’utilisation. Le RGIE demande un différentiel séparé pour ce chauffage.',
          { nom, v2: formatNombre(sensibilite(d)), length: autres.length },
        ),
        article: '4.2.4.3 b',
        correction: t('Mettre un différentiel de 100 mA au plus réservé au chauffage noyé.'),
        citation: CITATIONS.chauffageNoye,
      });
  }

  // Résistance de la prise de terre notée sur le schéma (la plus grande valeur sûre).
  const terres = tous.filter((x) => x.n.type === 'terre');
  let terre: { n: Noeud; r: number; plus: boolean } | undefined;
  for (const { n } of terres) {
    const r = resistanceMinimale(p(n).resistance);
    const plus = auDela(p(n).resistance);
    if (r !== undefined && (!terre || r > terre.r || (r === terre.r && plus))) terre = { n, r, plus };
  }
  const ohms = terre ? (terre.plus ? '> ' : '') + formatNombre(terre.r) : '';

  // 15 b. Aucune prise de terre sur le schéma : le RGIE exige une prise de terre (4.2.3.2) mais ne dit pas qu'elle doit
  // être dessinée : seulement « à vérifier ».
  if (!terres.length && circuits.length)
    ajouter({
      regle: 'terre-absente',
      gravite: 'attention',
      noeuds: [circuits[0]!.protection.id],
      message: t('Aucune prise de terre n’est dessinée sur le schéma.'),
      article: '4.2.3.2',
      correction: t('Ajouter la barrette et la prise de terre au tableau, si elles existent.'),
      citation: CITATIONS.centOhms,
    });

  // 16. Domestique : résistance de dispersion inférieure à 100 Ω (4.2.3.2) ; aucune dérogation (8.2).
  if (terre && terre.r >= 100)
    ajouter({
      regle: 'terre-100-ohms',
      gravite: 'erreur',
      noeuds: [terre.n.id],
      message: t('Prise de terre de {v1} Ω : elle doit être inférieure à 100 Ω.', { v1: ohms }),
      article: '4.2.3.2',
      correction: t('Améliorer la prise de terre (piquets supplémentaires…) et la mesurer à nouveau.'),
      citation: CITATIONS.centOhms,
    });

  // 17. Prise de terre de plus de 30 Ω (4.2.4.3 b, 10e alinéa) : deux 30 mA au moins, 16 socles
  // de prise au plus par 30 mA, et 100 mA au plus pour les autres circuits. Existant : un 30 mA
  // pour l'éclairage et un par groupe de 16 prises au plus (6.5.8.1, 1 ; 8.2.1, 16 ; 8.2.2, 10).
  if (terre && (terre.r > 30 || (terre.r === 30 && terre.plus))) {
    const r = ohms;
    const trente = differentiels.filter((d) => sensibilite(d.noeud) <= 30);
    const terminaux = circuits.filter((c) => c.terminal);
    // Partie existante : un 30 mA pour tout l'éclairage et un par groupe de 16 prises au plus.
    const strict = (x: Epoque) => neuf(x) && !avant2023;
    const existante = (x: Epoque) =>
      strict(x)
        ? ''
        : t(
            ' Partie existante : 6.5.8.1, 1, 8.2.1, 16 et 8.2.2, 10 admettent un 30 mA pour tout l’éclairage et un 30 mA par circuit ou groupe de 16 prises au plus.',
          );
    const premier = trente[0] ?? terminaux[0];
    if (trente.length < 2 && terminaux.length > 1 && premier)
      ajouter({
        regle: 'terre-30-ohms',
        gravite: strict(premier) ? 'erreur' : 'attention',
        noeuds: [trente[0]?.noeud.id ?? terre.n.id, terre.n.id],
        message: t('Prise de terre de {r} Ω (plus de 30 Ω) : il faut au moins deux différentiels 30 mA ; le schéma en a {length}.{v3}', {
          r,
          length: trente.length,
          v3: existante(premier),
        }),
        article: strict(premier) ? '4.2.4.3 b' : '4.2.4.3 b ; 6.5.8.1, 1 ; 8.2.1, 16 ; 8.2.2, 10',
        correction: t('Répartir les circuits sur deux différentiels 30 mA au moins (ou améliorer la prise de terre).'),
        citation: CITATIONS.trenteOhms,
      });
    for (const d of trente) {
      // Socles de prise dont ce 30 mA est le plus proche.
      const prises = sous(d.noeud).filter(
        (x) =>
          x.type === 'prise' &&
          p(x).transformateur !== true &&
          [...amontDe.get(x)!].reverse().find((y) => estDiff(y) && sensibilite(y) <= 30) === d.noeud,
      );
      if (prises.length > 16)
        ajouter({
          regle: 'terre-30-ohms',
          gravite: 'erreur',
          noeuds: [d.noeud.id],
          message: t('Prise de terre de {r} Ω : ce différentiel 30 mA reprend {length} socles de prise. Au maximum 16.', {
            r,
            length: prises.length,
          }),
          article: '4.2.4.3 b',
          correction: t('Répartir les prises sur un différentiel 30 mA de plus.'),
          citation: CITATIONS.trenteOhms,
        });
      else {
        // « Un appareil fixe […] est assimilable à un socle » : à vérifier. Les lampes ne sont pas comptées.
        const dessous = sous(d.noeud).filter(
          (x) => [...amontDe.get(x)!].reverse().find((y) => estDiff(y) && sensibilite(y) <= 30) === d.noeud,
        );
        const { surs, possibles } = assimiles(dessous, amontDe, false);
        const total = prises.length + surs + possibles;
        if (prises.length && total > 16)
          ajouter({
            regle: 'terre-30-ohms',
            gravite: 'attention',
            noeuds: [d.noeud.id],
            message: t(
              'Prise de terre de {r} Ω : ce différentiel 30 mA reprend {length} socles de prise, et {total} en comptant les appareils fixes. Au maximum 16.',
              { r, length: prises.length, total },
            ),
            article: '4.2.4.3 b',
            correction: t('Répartir les prises sur un différentiel 30 mA de plus.'),
            citation: CITATIONS.trenteOhms,
          });
      }
    }
    const sans100 = terminaux.filter((c) => {
      const diffs = [...c.amont, c.protection].filter(estDiff);
      return diffs.length > 0 && !diffs.some((x) => sensibilite(x) <= 100) && !protegeApres(c, 100);
    });
    for (const ancien of [false, true]) {
      const liste = sans100.filter((c) => !neuf(c) === ancien);
      if (!liste.length) continue;
      ajouter({
        regle: 'terre-30-ohms',
        gravite: ancien ? 'attention' : 'erreur',
        noeuds: liste.map((c) => c.protection.id),
        circuit: liste.length === 1 ? liste[0]!.lettre : undefined,
        message:
          t(
            'Prise de terre de {r} Ω : {v2} que par le différentiel général. Il faut en plus un différentiel de 100 mA au plus par circuit ou groupe de circuits.',
            {
              r,
              v2:
                liste.length > 1
                  ? t('les circuits {v1} ne sont protégés', { v1: lettres(liste) })
                  : t('le circuit {v1} n’est protégé', { v1: lettres(liste) }),
            },
          ) + (ancien ? t(' Partie existante : à vérifier (les dérogations 8.2.1, 16 et 8.2.2, 10 ne parlent que des 30 mA).') : ''),
        article: ancien ? '4.2.4.3 b ; 8.2.1, 16 ; 8.2.2, 10' : '4.2.4.3 b',
        correction: t('Ajouter un différentiel de 100 mA (ou 30 mA) au plus devant ces circuits.'),
        citation: CITATIONS.trenteOhms100,
      });
    }
  }

  for (const c of circuits) {
    // 18. Section du conducteur de protection séparé (5.4.3.2, tableau 5.10) : un calcul peut
    // justifier moins, d'où « à vérifier ».
    for (const cable of c.cables) {
      const s = nombre(p(cable).section);
      const pe = sectionNombre(p(cable).peSepare);
      if (s === undefined || pe === undefined) continue;
      const min = s <= 16 ? s : s <= 35 ? 16 : s / 2;
      if (pe >= min) {
        // Fil de terre à côté d'un câble (pas des fils dans un tube) : hors de la canalisation, 2,5 mm² au moins (27/12/2026).
        if (pe < 2.5 && !FILS.test(String(p(cable).typeCable ?? '').trim()))
          ajouter({
            regle: 'section-pe',
            gravite: 'attention',
            noeuds: [cable.id, c.protection.id],
            circuit: c.lettre,
            message: t(
              '{v1} : conducteur de protection séparé de {v2}. S’il ne fait pas partie de la canalisation, il faut 2,5 mm² au moins avec une protection mécanique, 4 mm² sans.',
              { v1: nomCircuit(c), v2: mm2(pe) },
            ),
            article: '5.4.3.2',
            correction: t('Conducteur de protection de 2,5 mm² (protégé) ou 4 mm², ou câble avec conducteur de protection (G).'),
            citation: CITATIONS.sectionPe,
          });
        continue;
      }
      ajouter({
        regle: 'section-pe',
        gravite: 'attention',
        noeuds: [cable.id, c.protection.id],
        circuit: c.lettre,
        message: t(
          '{v1} : conducteur de protection de {v2} pour des conducteurs de {v3}. Le tableau 5.10 demande {v4}, sauf si un calcul (formule de 5.4.3.2) justifie moins.',
          { v1: nomCircuit(c), v2: mm2(pe), v3: mm2(s), v4: mm2(min) },
        ),
        article: '5.4.3.2 (tableau 5.10)',
        correction: t('Conducteur de protection de {v1} (ou joindre le calcul).', { v1: mm2(min) }),
        citation: CITATIONS.sectionPe,
      });
    }

    // 19. Domestique : une canalisation vers une lampe ou un appareil a un conducteur de protection (5.4.3.6), sauf vers les
    // interrupteurs, en très basse tension et avant les différentiels généraux. 8.2.1 et 8.2.2 n'ont pas de dérogation
    // écrite, mais laissent en service du matériel d'époque : à vérifier si l'installation n'est pas déclarée nouvelle.
    // Les prises sont vues par la règle 13.
    const sansPeVers = c.cables.find(
      (x) =>
        sansPe(x) &&
        !versInterrupteur(x) &&
        !estPetitCable(String(p(x).typeCable ?? '')) &&
        !sous(x).some(estDiff) &&
        c.contenu.some((n) => (n.type === 'point-lumineux' || APPAREILS_A_TERRE.has(n.type)) && amontDe.get(n)!.includes(x)),
    );
    if (!c.tbt && sansPeVers && !c.contenu.some((n) => n.type === 'prise'))
      ajouter({
        regle: 'masse-terre',
        gravite: neuf(c) ? 'erreur' : 'attention',
        noeuds: [sansPeVers.id, c.protection.id],
        circuit: c.lettre,
        message: t(
          '{v1} : câble sans conducteur de protection (terre) vers une lampe ou un appareil. En domestique, seuls les câbles vers les interrupteurs peuvent s’en passer.',
          { v1: nomCircuit(c) },
        ),
        article: '5.4.3.6',
        correction: t('Câble avec conducteur de protection (G).'),
        citation: CITATIONS.peCanalisations,
      });

    // 20. Fils (isolation principale seule) : interdits encastrés sans conduit (5.2.9.10) ; en
    // apparent, seuls les câbles sont admis (5.2.9.5) ; une goulotte n'est pas notée sur le schéma.
    for (const cable of c.cables) {
      const v = p(cable);
      const type = String(v.typeCable ?? '').trim();
      if (!FILS.test(type) || v.conduit === true) continue;
      const encastre = v.pose === 'encastree';
      if (!encastre && v.pose !== 'apparente') continue;
      ajouter({
        regle: 'fils-sans-conduit',
        gravite: encastre ? 'erreur' : 'attention',
        noeuds: [cable.id, c.protection.id],
        circuit: c.lettre,
        message: encastre
          ? t('{v1} : fils {type} encastrés sans conduit.', { v1: nomCircuit(c), type })
          : t(
              '{v1} : fils {type} en apparent sans conduit. Seuls les câbles sont admis en apparent ; à vérifier s’ils sont dans un tube ou une goulotte.',
              { v1: nomCircuit(c), type },
            ),
        article: encastre ? '5.2.9.10' : '5.2.9.5',
        correction: t('Mettre les fils sous conduit (cocher « Dans un conduit »), ou utiliser un câble (XVB…).'),
        citation: encastre ? CITATIONS.filsEncastres : CITATIONS.filsApparents,
      });
    }
  }

  // 21. Schéma TN-C interdit en domestique (4.2.3.4, 2) ; onglet Document.
  if ((reseau.schemaTerre ?? '').trim().toUpperCase() === 'TN-C')
    ajouter({
      regle: 'schema-tn-c',
      gravite: 'erreur',
      noeuds: terres.length ? [terres[0]!.n.id] : [],
      message: t('Schéma de mise à la terre TN-C (onglet Document) : interdit dans une installation domestique.'),
      article: '4.2.3.4',
      correction: t('Vérifier le schéma de terre (en Belgique, le plus souvent TT).'),
      citation: CITATIONS.tnc,
    });

  // 22. Les sources figurent sur le schéma (3.1.2.2 a) : un onduleur sans panneau ni batterie dessiné.
  for (const { n, amont } of tous) {
    if (n.type !== 'onduleur' || sous(n).some((x) => x.type === 'panneau-solaire' || x.type === 'batterie')) continue;
    const c = circuitDe(amont);
    ajouter({
      regle: 'sources-schema',
      gravite: 'attention',
      noeuds: [n.id],
      circuit: c?.lettre,
      message: t('{v1} : onduleur sans panneau solaire ni batterie dessiné. Les sources figurent sur le schéma.', {
        v1: c ? nomCircuit(c) : t('Onduleur'),
      }),
      article: '3.1.2.2 a',
      correction: t('Dessiner les panneaux (ou la batterie) au-dessus de l’onduleur, avec leurs caractéristiques.'),
      citation: CITATIONS.sources,
    });
  }

  // Lot D : photovoltaïque (onduleur sur le schéma).
  const onduleurs = tous.filter((x) => x.n.type === 'onduleur');
  if (!onduleurs.length && !tous.some((x) => x.n.type === 'panneau-solaire')) return;

  // 23. Mesures spécifiques (7.112.2) : ce que le schéma ne montre pas, à faire sur place.
  ajouter({
    regle: 'photovoltaique-mentions',
    gravite: 'info',
    noeuds: [(onduleurs[0] ?? tous.find((x) => x.n.type === 'panneau-solaire')!).n.id],
    message: t(
      'Installation photovoltaïque : conducteurs DC et AC repérés ; panneaux d’avertissement « Ne pas déconnecter en charge » et « Installation électrique toujours sous tension » ; cadres des modules mis à la terre, sauf si le fabricant l’interdit.',
    ),
    article: '7.112.2',
    correction: t(
      'À faire sur place. Conducteur de terre des cadres : au moins celui de l’alimentation AC, et au moins 2,5 mm² (avec protection mécanique) ou 4 mm².',
    ),
    citation: CITATIONS.pv,
  });

  for (const { n, amont } of onduleurs) {
    const c = circuitDe(amont);
    const nom = c ? nomCircuit(c) : t('Onduleur');
    // 24. Type A au moins (5.3.5.3 a) : la règle 9 voit le type AC ; ici, type non précisé.
    const diffs = amont.filter(estDiff);
    if (diffs.length && diffs.every((d) => (p(d).typeDiff ?? '') === ''))
      ajouter({
        regle: 'onduleur-differentiel',
        gravite: 'attention',
        noeuds: [diffs[diffs.length - 1]!.id, n.id],
        circuit: c?.lettre,
        message: t(
          '{nom} : type du différentiel qui protège l’onduleur non précisé. Au moins de type A (ou celui demandé par le fabricant de l’onduleur).',
          { nom },
        ),
        article: '5.3.5.3 a',
        correction: t('Préciser le type du différentiel (A, F ou B).'),
        citation: CITATIONS.typeA,
      });
    // 25. Section du câble de l'onduleur selon son courant AC maximal (4.4.1.4, tableau 4.11) : à vérifier.
    const courant = nombre(p(n).courantAc);
    if (!c || courant === undefined) continue;
    for (const cable of c.cables) {
      const sec = nombre(p(cable).section);
      const ligne = sec !== undefined ? TABLEAU_4_11[sec] : undefined;
      if (!sec || !ligne || courant <= ligne[1]) continue;
      ajouter({
        regle: 'onduleur-section',
        gravite: 'attention',
        noeuds: [cable.id, n.id],
        circuit: c.lettre,
        message: t('{nom} : onduleur de {v2} A (courant AC maximal) sur un câble de {v3} : au plus {v4} A pour {v5}.', {
          nom,
          v2: formatNombre(courant),
          v3: mm2(sec),
          v4: ligne[1],
          v5: mm2(sec),
        }),
        article: '4.4.1.4 (tableau 4.11)',
        correction: t('Câble d’au moins {v1}.', { v1: mm2(SECTIONS_TABLEAU.find((x) => TABLEAU_4_11[x]![1] >= courant) ?? sec) }),
        citation: CITATIONS.tableau411,
      });
    }
  }
}
