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
  'disjoncteur-unipolaire': 'Disjoncteur bipolaire',
  'pouvoir-coupure': 'Pouvoir de coupure',
  'prise-terre': 'Terre des prises',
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

interface Circuit {
  protection: Noeud;
  /** Ancêtres de la protection, de la racine au parent. */
  amont: Noeud[];
  /** Éléments du circuit (sans la protection), jusqu'aux protections suivantes exclues. */
  contenu: Noeud[];
  /** Câbles du circuit qui ne sont pas derrière un transformateur, un onduleur ou un module. */
  cables: Noeud[];
  /** Aucun autre circuit en aval. */
  terminal: boolean;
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
  const reperes = numeroter(racine);
  const circuits: Circuit[] = [];
  const differentiels: { noeud: Noeud; amont: Noeud[]; ancien: boolean; ancienRgie: boolean }[] = [];

  const visiter = (n: Noeud, amont: Noeud[]) => {
    const chemin = [...amont, n];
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
      // Un différentiel non marqué entre deux protections ne coupe pas le circuit : on regarde aussi sous lui.
      if (n.enfants.some((e) => estDiff(e) || estProt(e))) terminal = false;
      circuits.push({ protection: n, amont, contenu, cables, terminal, ...epoque(chemin), lettre: reperes.get(n.id)?.circuit });
    }
    for (const e of n.enfants) visiter(e, chemin);
  };
  visiter(racine, []);
  return { circuits, differentiels };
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
  borneDiff:
    'Chaque circuit dédié en courant alternatif est protégé individuellement par un dispositif de protection à courant différentiel-résiduel avec un courant différentiel de fonctionnement de maximum 30mA.',
  general:
    'Au moins un dispositif de protection à courant différentiel-résiduel, dont le courant différentiel de fonctionnement est au maximum 300 mA, est placé à l’origine de l’installation électrique.',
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
  terreAncien:
    'Les socles de prise de courant qui ne comportent pas de contact de terre […] à condition que ces socles de prise de courant soient protégés par un dispositif de protection à courant différentiel-résiduel à haute ou très haute sensibilité.',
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
  masse:
    'Les masses du matériel électrique à basse tension de la classe I sont reliées au conducteur de protection des canalisations électriques qui les alimentent.',
  filsEncastres:
    'Il est interdit de placer des conducteurs uniquement pourvus d’une isolation principale noyés dans les parois, planchers et plafonds.',
  filsApparents:
    'A l’exception des conducteurs de protection ou d’équipotentialité indépendants […], seul le placement de câbles est admis pour la pose à l’air libre et le montage en apparent.',
  tnc: 'Le schéma TN-C est interdit: […] 2. dans les installations domestiques, les parties communes d’un ensemble résidentiel […].',
  pv: 'Le repérage des conducteurs en courant continu et des conducteurs actifs en courant alternatif ; la présence des panneaux d’avertissement […] « Ne pas déconnecter en charge » et « Installation électrique toujours sous tension » ; la mise à la terre […] des cadres métalliques des modules […] au minimum 2.5 mm² si il comporte une protection mécanique ; 4 mm² si il ne comporte pas de protection mécanique.',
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
  const { circuits, differentiels } = analyser(racine);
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
  const sous30 = (c: Circuit) => diffsAuDessus(c).some((d) => sensibilite(d) <= 30);
  /** Partie neuve, existante (case cochée, ou installation existante), ou on ne sait pas. */
  const statut = (x: { ancien: boolean; ancienRgie: boolean }) =>
    x.ancien || x.ancienRgie || (nature === 'existante' && epoque !== 'actuel')
      ? 'existant'
      : nature === 'nouvelle' || epoque === 'actuel'
        ? 'neuf'
        : 'inconnu';
  /** Partie existante (8.2.1 ou 8.2.2) : dérogations communes aux deux. */
  const existant = (x: { ancien: boolean; ancienRgie: boolean }) => statut(x) === 'existant';
  const neuf = (x: { ancien: boolean; ancienRgie: boolean }) => statut(x) === 'neuf';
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
    const prises = compter(c, 'prise');
    const prisesHorsTableau = prises.filter((x) => !(p(x).dansTableau === true && (nombre(p(x).nombre) ?? 1) <= 1));
    const consommateurs = pointsDUtilisation(c.contenu);
    for (const cable of c.cables) {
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

    if (!c.terminal) continue;

    // 3. Huit socles de prise au plus par circuit (5.3.5.2 b) ; partie existante : admis (8.2.1, 6 b ; 8.2.2, 6).
    if (prises.length > 8 && !existant(c))
      ajouter(
        {
          regle: 'prises-par-circuit',
          gravite: 'erreur',
          noeuds: [protection.id],
          circuit: c.lettre,
          message: t('{nom} : {length} socles de prise. Au maximum 8 par circuit (une prise double compte pour un).', {
            nom,
            length: prises.length,
          }),
          article: '5.3.5.2 b',
          correction: t('Répartir les prises sur un circuit de plus.'),
          citation: CITATIONS.huitPrises,
        },
        c,
        '8.2.1, 6 b ; 8.2.2, 6',
      );

    // 4. Différentiel 30 mA pour les prises, l'éclairage, lave-linge, sèche-linge, lave-vaisselle (4.2.4.3 b).
    const prisesNormales = prises.filter((x) => p(x).transformateur !== true);
    const lampes = compter(c, 'point-lumineux');
    const appareils30 = c.contenu.filter((n) => n.type === 'appareil' && APPAREILS_30MA.includes(String(p(n).type)));
    const ancienDispense = existant(c) && !appareils30.length; // 8.2.1, 16 et 8.2.2, 10 : prises et éclairage seulement
    if ((prisesNormales.length || lampes.length || appareils30.length) && !sous30(c) && !ancienDispense) {
      const seulePrise = prisesNormales.length === 1 && !lampes.length && !appareils30.length && consommateurs.length === 1;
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
        '8.2.1, 16 ; 8.2.2, 10',
      );
    }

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

    // 6. Borne de recharge (7.22).
    for (const borne of compter(c, 'borne-recharge')) {
      const chemin = [...c.amont, protection, ...c.contenu];
      if (c.contenu.some((n) => n.type === 'prise'))
        ajouter({
          regle: 'borne-prise',
          gravite: 'erreur',
          noeuds: [borne.id],
          circuit: c.lettre,
          message: t('{nom} : une borne de recharge ne se raccorde jamais par une prise, et son circuit ne sert qu’à elle.', { nom }),
          article: '7.22.3',
          correction: t('Raccorder la borne en direct, sur un circuit qui lui est réservé.'),
          citation: CITATIONS.bornePrise,
        });
      else if (consommateurs.length > 1)
        ajouter({
          regle: 'borne-dediee',
          gravite: 'erreur',
          noeuds: [borne.id, protection.id],
          circuit: c.lettre,
          message: t('{nom} : le circuit d’une borne de recharge ne sert qu’à elle.', { nom }),
          article: '7.22.3',
          correction: t('Mettre les autres appareils sur un autre circuit.'),
          citation: CITATIONS.borneDediee,
        });
      const diff = [...chemin].reverse().find(estDiff);
      const vb = p(borne);
      const typeDiff = diff ? String(p(diff).typeDiff) : '';
      const bon30 = diff && sensibilite(diff) <= 30;
      const individuel = diff && terminaux.filter((t) => [...t.amont, t.protection].includes(diff)).length === 1;
      const bonType = typeDiff === 'B' || (['A', 'F'].includes(typeDiff) && vb.rdcdd === true);
      if (!(bon30 && individuel && bonType))
        ajouter({
          regle: 'borne-differentiel',
          gravite: 'attention',
          noeuds: [borne.id, ...(diff ? [diff.id] : [])],
          circuit: c.lettre,
          message: !bon30
            ? t('{nom} : pas de différentiel 30 mA propre à la borne dans le tableau.', { nom })
            : !individuel
              ? t('{nom} : le différentiel 30 mA de la borne protège aussi d’autres circuits.', { nom })
              : t('{nom} : différentiel de type {typeDiff} sans détection du courant continu (RDC-DD 6 mA) dans la borne.', {
                  nom,
                  typeDiff,
                }),
          article: '7.22.4.1',
          correction: t(
            'Un différentiel 30 mA pour ce seul circuit, de type B, ou de type A avec RDC-DD 6 mA dans la borne. Sans objet si cette protection est intégrée dans la borne.',
          ),
          citation: CITATIONS.borneDiff,
        });
    }
  }

  // 7. Différentiel général 300 mA au plus pour tous les circuits (4.2.4.3 b) ; aucune dérogation (8.2).
  for (const c of terminaux) {
    if (diffsAuDessus(c).some((d) => sensibilite(d) <= 300)) continue;
    ajouter({
      regle: 'differentiel-general',
      gravite: 'erreur',
      noeuds: [c.protection.id],
      circuit: c.lettre,
      message: t('{v1} : aucun différentiel de 300 mA au plus en amont.', { v1: nomCircuit(c) }),
      article: '4.2.4.3 b',
      correction: t('Placer un différentiel général de 300 mA au plus à l’origine de l’installation.'),
      citation: CITATIONS.general,
    });
  }

  for (const d of differentiels) {
    const v = p(d.noeud);
    // Circuits raccordés à ce différentiel (le plus proche au-dessus d'eux), sans les disjoncteurs de réserve (rien derrière).
    const nb = terminaux.filter(
      (c) => c.contenu.length && [...diffsAuDessus(c)].reverse().find((x) => sensibilite(x) <= 30) === d.noeud,
    ).length;
    // 8. Huit circuits au plus par différentiel 30 mA (4.2.4.3 b) ; partie existante : admis (8.2.1, 16 ; 8.2.2, 10).
    if (sensibilite(d.noeud) <= 30 && nb > 8 && !existant(d))
      ajouter(
        {
          regle: 'circuits-par-30ma',
          gravite: 'erreur',
          noeuds: [d.noeud.id],
          message: t('Différentiel {v1} mA : {nb} circuits. Au maximum 8 par différentiel 30 mA.', {
            v1: formatNombre(sensibilite(d.noeud)),
            nb,
          }),
          article: '4.2.4.3 b',
          correction: t('Ajouter un différentiel 30 mA et y déplacer une partie des circuits.'),
          citation: CITATIONS.huitCircuits,
        },
        d,
        '8.2.1, 16 ; 8.2.2, 10',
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

  // 10. Différentiel en tête de l'installation : 40 A au moins (5.3.5.3 a) ; avant 1981 : admis (8.2.1, 2) ;
  // ancien RGIE : admis si commencé avant le 16/9/1991 (8.2.2, 2), date que le schéma ne donne pas.
  for (const d of differentiels) {
    // Le coffret (tableau principal) ne compte pas : le différentiel principal est dedans.
    const enTete = !d.amont.some((n) => estDiff(n) || estProt(n));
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
    if (c.protection.type !== 'disjoncteur') continue;
    const v = p(c.protection);
    // 11. Détection de surintensité sur les deux conducteurs (4.4.4.2) ; aucune dérogation (8.2).
    if (nombre(v.poles) === 1)
      ajouter({
        regle: 'disjoncteur-unipolaire',
        gravite: 'erreur',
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
    const prises = c.contenu.filter((n) => n.type === 'prise' && p(n).transformateur !== true);
    if (!prises.length) continue;
    const sansTerre = [
      ...c.cables.filter((x) => p(x).terre === false && (p(x).peSepare ?? '') === ''),
      ...prises.filter((x) => p(x).terre === false),
    ];
    if (!sansTerre.length || (c.ancien && sous30(c))) continue;
    const peutEtreAncien = !c.ancienRgie && !neuf(c) && sous30(c);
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

  // 14. Deux circuits d'éclairage au moins (5.3.5.2 b) ; avant 1981 : un seul admis (8.2.1, 14).
  // Le nombre de pièces n'est pas connu : à vérifier.
  const eclairage = terminaux.filter((c) => c.contenu.some((n) => n.type === 'point-lumineux'));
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

  reglesLotC(racine, circuits, differentiels, reseau, ajouter, neuf);

  const ordre: Record<Gravite, number> = { erreur: 0, attention: 1, info: 2 };
  return res.sort((a, b) => ordre[a.gravite] - ordre[b.gravite]);
}

type Epoque = { ancien: boolean; ancienRgie: boolean };

/** Fils (conducteurs à isolation principale seule), et non câbles. */
const FILS = /^(VOB|H07V|H05V)/i;
/** Appareils presque toujours de classe I (masse métallique à relier à la terre). */
const APPAREILS_CLASSE_I = new Set(['appareil', 'chauffage', 'chauffe-eau', 'moteur', 'pompe', 'borne-recharge', 'chaudiere']);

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

/** Règles du lot C (relues dans le RGIE, avec citation) : chauffage noyé, terre, PE, fils, TN-C, sources. */
function reglesLotC(
  racine: Noeud,
  circuits: Circuit[],
  differentiels: { noeud: Noeud; amont: Noeud[]; ancien: boolean; ancienRgie: boolean }[],
  reseau: { schemaTerre?: string },
  ajouter: (r: Remarque, x?: Epoque, derogation?: string) => void,
  neuf: (x: Epoque) => boolean,
) {
  const tous: { n: Noeud; amont: Noeud[] }[] = [];
  const parcourirTout = (n: Noeud, amont: Noeud[]) => {
    tous.push({ n, amont });
    for (const e of n.enfants) parcourirTout(e, [...amont, n]);
  };
  parcourirTout(racine, []);
  const amontDe = new Map(tous.map((t) => [t.n, t.amont]));
  const sous = (n: Noeud): Noeud[] => n.enfants.flatMap((e) => [e, ...sous(e)]);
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
  let terre: { n: Noeud; r: number } | undefined;
  for (const { n } of terres) {
    const r = resistanceMinimale(p(n).resistance);
    if (r !== undefined && (!terre || r > terre.r)) terre = { n, r };
  }

  // 16. Domestique : résistance de dispersion inférieure à 100 Ω (4.2.3.2) ; aucune dérogation (8.2).
  if (terre && terre.r >= 100)
    ajouter({
      regle: 'terre-100-ohms',
      gravite: 'erreur',
      noeuds: [terre.n.id],
      message: t('Prise de terre de {v1} Ω : elle doit être inférieure à 100 Ω.', { v1: formatNombre(terre.r) }),
      article: '4.2.3.2',
      correction: t('Améliorer la prise de terre (piquets supplémentaires…) et la mesurer à nouveau.'),
      citation: CITATIONS.centOhms,
    });

  // 17. Prise de terre de plus de 30 Ω (4.2.4.3 b, 10e alinéa) : deux 30 mA au moins, 16 socles
  // de prise au plus par 30 mA, et 100 mA au plus pour les autres circuits. Existant : un 30 mA
  // pour l'éclairage et un par groupe de 16 prises au plus (8.2.1, 16 ; 8.2.2, 10).
  if (terre && terre.r > 30) {
    const r = formatNombre(terre.r);
    const trente = differentiels.filter((d) => sensibilite(d.noeud) <= 30);
    const terminaux = circuits.filter((c) => c.terminal);
    // Partie existante : un 30 mA pour tout l'éclairage et un par groupe de 16 prises au plus.
    const existante = (x: Epoque) =>
      neuf(x)
        ? ''
        : t(
            ' Partie existante : 8.2.1, 16 et 8.2.2, 10 admettent un 30 mA pour tout l’éclairage et un 30 mA par circuit ou groupe de 16 prises au plus.',
          );
    const premier = trente[0] ?? terminaux[0];
    if (trente.length < 2 && terminaux.length > 1 && premier)
      ajouter({
        regle: 'terre-30-ohms',
        gravite: neuf(premier) ? 'erreur' : 'attention',
        noeuds: [trente[0]?.noeud.id ?? terre.n.id, terre.n.id],
        message: t('Prise de terre de {r} Ω (plus de 30 Ω) : il faut au moins deux différentiels 30 mA ; le schéma en a {length}.{v3}', {
          r,
          length: trente.length,
          v3: existante(premier),
        }),
        article: neuf(premier) ? '4.2.4.3 b' : '4.2.4.3 b ; 8.2.1, 16 ; 8.2.2, 10',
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
    }
    const sans100 = terminaux.filter((c) => {
      const diffs = [...c.amont, c.protection].filter(estDiff);
      return diffs.length > 0 && !diffs.some((x) => sensibilite(x) <= 100);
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
      if (pe >= min) continue;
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

    // 19. Masse d'un appareil de classe I reliée au conducteur de protection (4.2.4.3 a) : la classe
    // de l'appareil n'est pas connue, d'où « à vérifier ». Les prises sont vues par la règle 13.
    const appareils = c.contenu.filter((n) => APPAREILS_CLASSE_I.has(n.type));
    const sansPe = c.cables.filter((x) => p(x).terre === false && (p(x).peSepare ?? '') === '');
    if (appareils.length && sansPe.length && !c.contenu.some((n) => n.type === 'prise'))
      ajouter({
        regle: 'masse-terre',
        gravite: 'attention',
        noeuds: [sansPe[0]!.id, c.protection.id],
        circuit: c.lettre,
        message: t(
          '{v1} : câble sans conducteur de protection vers un appareil. S’il est de classe I (masse métallique, borne de terre), il doit être relié à la terre.',
          { v1: nomCircuit(c) },
        ),
        article: '4.2.4.3 a',
        correction: t('Câble avec conducteur de protection (G), sauf appareil de classe II.'),
        citation: CITATIONS.masse,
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
      'Installation photovoltaïque : conducteurs DC et AC repérés ; panneaux d’avertissement « Ne pas déconnecter en charge » et « Installation électrique toujours sous tension » ; cadres des modules mis à la terre.',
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
