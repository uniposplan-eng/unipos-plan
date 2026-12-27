// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : montages tout faits, posés sur une feuille puis modifiables comme le reste. Aucune valeur
// (calibre, puissance) n'est écrite : c'est à l'électricien de les donner.

import { nouvelId } from '../modele/document';
import { t } from '../langues';
import type { ElementLibre, FeuilleLibre, MultiLibre, PointLibre } from '../modele/types';
import { dessinDe } from './catalogue';
import { simplifier } from './grille';
import { copieNeuve } from './reperes';

type Contenu = Pick<FeuilleLibre, 'elements' | 'fils' | 'notes'>;

class Dessin {
  readonly elements: ElementLibre[] = [];
  readonly fils: { id: string; points: PointLibre[] }[] = [];

  pose(type: string, x: number, y: number, plus: Partial<ElementLibre> = {}): ElementLibre {
    const e: ElementLibre = { id: nouvelId(), type, x, y, ...plus };
    this.elements.push(e);
    return e;
  }

  fil(...points: PointLibre[]): void {
    this.fils.push({ id: nouvelId(), points: simplifier(points) });
  }

  /** Arrivée et sa barre, de x à fin. */
  barre(nom: string, x: number, y: number, fin: number): void {
    this.pose('potentiel', x, y, nom === 'L1' ? {} : { p: { nom } });
    this.fil([x, y], [fin, y]);
  }

  /** Appareils à une voie l'un sous l'autre, reliés, de `haut` à `bas`. */
  colonne(x: number, haut: number, bas: number, ...liste: [type: string, y: number, plus?: Partial<ElementLibre>][]): ElementLibre[] {
    let y = haut;
    const r = liste.map(([type, la, plus]) => {
      if (la > y) this.fil([x, y], [x, la]);
      const e = this.pose(type, x, la, plus);
      y = la + Math.max(...dessinDe(e)!.bornes.map((b) => b.y));
      return e;
    });
    if (bas > y) this.fil([x, y], [x, bas]);
    return r;
  }

  /** Trois phases, d'une hauteur à l'autre. */
  phases(x: number, haut: number | readonly [number, number, number], bas: number): void {
    for (const i of [0, 1, 2]) this.fil([x + 2 * i, typeof haut === 'number' ? haut : haut[i]!], [x + 2 * i, bas]);
  }

  contenu(): Contenu {
    return { elements: this.elements, fils: this.fils, notes: [] };
  }
}

const HAUT_L: readonly [number, number, number] = [6, 8, 10];

/** Barres L1 L2 L3 et terre de la partie puissance. */
function reseau(d: Dessin, fin: number): void {
  d.barre('L1', 5, 6, fin);
  d.barre('L2', 5, 8, fin);
  d.barre('L3', 5, 10, fin);
  d.barre('PE', 5, 12, fin);
}

/** Commande à droite : disjoncteur bipolaire, ligne de phase en haut (y 19), ligne de neutre en bas. */
function commande(d: Dessin, x: number, fin: number, bas: number): void {
  d.barre('L1', x - 4, 6, x + 6);
  d.barre('N', x - 4, 8, x + 6);
  // En miroir : la phase à droite, le neutre descend à gauche sans rien croiser.
  d.pose('disjoncteur', x + 2, 12, { repere: 'Q2', miroir: true, p: { poles: 2, neutre: true } });
  d.fil([x + 2, 6], [x + 2, 12]);
  d.fil([x, 8], [x, 12]);
  d.fil([x + 2, 16], [x + 2, 19], [fin, 19]);
  d.fil([x, 16], [x, bas], [fin, bas]);
}

function direct(): Contenu {
  const d = new Dessin();
  reseau(d, 34);
  d.pose('disjoncteur', 14, 17, { repere: 'Q1' });
  d.phases(14, HAUT_L, 17);
  d.phases(14, 21, 27);
  d.phases(14, 31, 36);
  d.phases(14, 40, 48);
  const f1 = d.pose('relais-thermique', 14, 36, { repere: 'F1' });
  d.pose('moteur-tri', 14, 48, { repere: 'M1' });
  d.fil([20, 12], [20, 48]);

  commande(d, 58, 82, 60);
  const [, , , km] = d.colonne(
    70,
    19,
    60,
    ['contact-o', 22, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 29, { repere: 'S1' }],
    ['poussoir-f', 37, { repere: 'S2' }],
    ['bobine', 50, { repere: 'KM1' }],
  );
  d.fil([70, 35], [80, 35], [80, 37]);
  d.pose('contact-f', 80, 37, { maitre: km!.id });
  d.fil([80, 41], [80, 44], [70, 44]);
  d.pose('contacteur-poles', 14, 27, { maitre: km!.id });
  return d.contenu();
}

function deuxSens(): Contenu {
  const d = new Dessin();
  reseau(d, 40);
  d.pose('disjoncteur', 14, 15, { repere: 'Q1' });
  d.phases(14, HAUT_L, 15);
  d.phases(14, 19, 26);
  // Le deuxième contacteur prend les mêmes phases, et rend L1 et L3 échangées.
  for (const i of [0, 1, 2]) {
    d.fil([14 + 2 * i, 21 + i], [28 + 2 * i, 21 + i], [28 + 2 * i, 26]);
    d.fil([28 + 2 * i, 30], [28 + 2 * i, 32 + i], [18 - 2 * i, 32 + i]);
  }
  d.phases(14, 30, 38);
  d.phases(14, 42, 49);
  const f1 = d.pose('relais-thermique', 14, 38, { repere: 'F1' });
  d.pose('moteur-tri', 14, 49, { repere: 'M1' });
  d.fil([20, 12], [20, 49]);

  commande(d, 54, 96, 61);
  const [, , , , km1] = d.colonne(
    64,
    19,
    61,
    ['contact-o', 21, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 27, { repere: 'S1' }],
    ['poussoir-f', 35, { repere: 'S2' }],
    ['contact-o', 45, { p: { bornes: '21-22' } }],
    ['bobine', 53, { repere: 'KM1' }],
  );
  const [, , km2] = d.colonne(
    84,
    33,
    61,
    ['poussoir-f', 35, { repere: 'S3' }],
    ['contact-o', 45, { maitre: km1!.id, p: { bornes: '21-22' } }],
    ['bobine', 53, { repere: 'KM2' }],
  );
  d.fil([64, 33], [94, 33]);
  for (const [x, km] of [
    [64, km1!],
    [84, km2!],
  ] as const) {
    d.pose('contact-f', x + 10, 35, { maitre: km.id, p: { bornes: '13-14' } });
    d.fil([x + 10, 33], [x + 10, 35]);
    d.fil([x + 10, 39], [x + 10, 42], [x, 42]);
  }
  // Verrouillage : chaque bobine passe par le contact de repos de l'autre.
  const i = d.elements.findIndex((e) => e.type === 'contact-o' && !e.maitre);
  d.elements[i] = { ...d.elements[i]!, maitre: km2!.id };
  d.pose('contacteur-poles', 14, 26, { maitre: km1!.id });
  d.pose('contacteur-poles', 28, 26, { maitre: km2!.id });
  return d.contenu();
}

function etoileTriangle(): Contenu {
  const d = new Dessin();
  reseau(d, 44);
  d.pose('disjoncteur', 10, 14, { repere: 'Q1' });
  d.phases(10, HAUT_L, 14);
  d.phases(10, 18, 25);
  d.phases(10, 29, 34);
  const f1 = d.pose('relais-thermique', 10, 34, { repere: 'F1' });
  d.phases(10, 38, 46);
  d.pose('moteur-tri-6', 10, 46, { repere: 'M1' });
  d.fil([16, 12], [16, 46]);
  for (const i of [0, 1, 2]) {
    // Triangle : L1 sur W2, L2 sur U2, L3 sur V2.
    d.fil([10 + 2 * i, 20 + i], [24 + 2 * i, 20 + i], [24 + 2 * i, 25]);
    d.fil([24 + 2 * i, 29], [24 + 2 * i, 55 + i], [10 + 2 * i, 55 + i], [10 + 2 * i, 52]);
    // Étoile : W2, U2 et V2 ensemble.
    d.fil([24 + 2 * i, 32 + i], [36 + 2 * i, 32 + i], [36 + 2 * i, 37]);
  }
  d.fil([36, 41], [36, 43], [40, 43], [40, 41]);
  d.fil([38, 41], [38, 43]);

  commande(d, 54, 104, 61);
  const [, , , km1] = d.colonne(
    64,
    19,
    61,
    ['contact-o', 21, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 27, { repere: 'S1' }],
    ['poussoir-f', 34, { repere: 'S2' }],
    ['bobine', 54, { repere: 'KM1' }],
  );
  d.fil([64, 32], [73, 32], [73, 34]);
  d.pose('contact-f', 73, 34, { maitre: km1!.id, p: { bornes: '13-14' } });
  d.fil([73, 38], [73, 40]);
  d.fil([64, 40], [103, 40]);
  const [kt] = d.colonne(82, 40, 61, ['bobine-travail', 54, { repere: 'KT1' }]);
  const [, verrouEtoile, etoile] = d.colonne(
    92,
    40,
    61,
    ['contact-o-travail', 42, { maitre: kt!.id, p: { bornes: '15-16' } }],
    ['contact-o', 48, { p: { bornes: '21-22' } }],
    ['bobine', 54, { repere: 'KM3' }],
  );
  const [, , triangle] = d.colonne(
    103,
    40,
    61,
    ['contact-f-travail', 42, { maitre: kt!.id, p: { bornes: '27-28' } }],
    ['contact-o', 48, { maitre: etoile!.id, p: { bornes: '21-22' } }],
    ['bobine', 54, { repere: 'KM2' }],
  );
  d.elements[d.elements.indexOf(verrouEtoile!)] = { ...verrouEtoile!, maitre: triangle!.id };
  d.pose('contacteur-poles', 10, 25, { maitre: km1!.id });
  d.pose('contacteur-poles', 24, 25, { maitre: triangle!.id });
  d.pose('contacteur-poles', 36, 37, { maitre: etoile!.id });
  return d.contenu();
}

function variateur(): Contenu {
  const d = new Dessin();
  reseau(d, 40);
  d.pose('disjoncteur', 14, 17, { repere: 'Q1' });
  d.phases(14, HAUT_L, 17);
  d.phases(14, 21, 28);
  d.fil([20, 12], [20, 28]);
  d.pose('variateur', 14, 28, { repere: 'U1' });
  d.phases(14, 36, 46);
  d.fil([20, 36], [20, 46]);
  d.pose('moteur-tri', 14, 46, { repere: 'M1' });
  return d.contenu();
}

/** Deux barres L1 et N, un disjoncteur bipolaire, la phase en haut et le neutre en bas. */
function eclairage(fin: number): Dessin {
  const d = new Dessin();
  commande(d, 10, fin, 58);
  const i = d.elements.findIndex((e) => e.type === 'disjoncteur');
  d.elements[i] = { ...d.elements[i]!, repere: 'Q1' };
  return d;
}

function telerupteur(): Contenu {
  const d = eclairage(68);
  const [, k] = d.colonne(24, 19, 58, ['poussoir-f', 28, { repere: 'S1', p: { bornes: '' } }], ['telerupteur', 46, { repere: 'KA1' }]);
  for (const [x, s] of [
    [34, 'S2'],
    [44, 'S3'],
  ] as const) {
    d.pose('poussoir-f', x, 28, { repere: s, p: { bornes: '' } });
    d.fil([x, 25], [x, 28]);
    d.fil([x, 32], [x, 36]);
  }
  d.fil([24, 25], [44, 25]);
  d.fil([24, 36], [44, 36]);
  d.colonne(58, 19, 58, ['contact-f', 28, { maitre: k!.id, p: { bornes: '1-2' } }], ['lampe', 46, { repere: 'E1' }]);
  d.fil([58, 40], [67, 40], [67, 46]);
  d.pose('lampe', 67, 46, { repere: 'E2' });
  d.fil([67, 50], [67, 58]);
  return d.contenu();
}

function horloge(): Contenu {
  const d = eclairage(80);
  const [kt] = d.colonne(22, 19, 58, ['horloge', 46, { repere: 'KT1' }]);
  d.pose('commutateur-3', 36, 24, { repere: 'S1', p: { un: 'MAN', deux: 'AUTO' } });
  d.fil([36, 19], [36, 24]);
  d.fil([40, 19], [40, 24]);
  d.fil([40, 28], [40, 30], [46, 30], [46, 33]);
  d.pose('contact-horloge', 46, 33, { maitre: kt!.id });
  d.fil([46, 37], [46, 41], [36, 41]);
  d.fil([36, 28], [36, 46]);
  const km = d.pose('bobine', 36, 46, { repere: 'KM1' });
  d.fil([36, 50], [36, 58]);
  d.colonne(64, 19, 58, ['contacteur-poles', 28, { maitre: km.id, p: { poles: 1 } }], ['lampe', 46, { repere: 'E1' }]);
  d.fil([64, 40], [73, 40], [73, 46]);
  d.pose('lampe', 73, 46, { repere: 'E2' });
  d.fil([73, 50], [73, 58]);
  return d.contenu();
}

function alimentation24(): Contenu {
  const d = new Dessin();
  d.barre('L1', 5, 6, 30);
  d.barre('N', 5, 8, 30);
  d.barre('PE', 5, 10, 30);
  d.pose('disjoncteur', 14, 14, { repere: 'Q1', p: { poles: 2, neutre: true } });
  d.fil([14, 6], [14, 14]);
  d.fil([16, 8], [16, 14]);
  d.fil([14, 18], [14, 25]);
  d.fil([16, 18], [16, 25]);
  d.fil([18, 10], [18, 25]);
  d.pose('alimentation', 14, 25, { repere: 'T1' });
  d.fil([14, 31], [14, 36]);
  d.pose('fusible', 14, 36, { repere: 'F1' });
  d.fil([14, 40], [14, 44], [26, 44]);
  d.pose('renvoi', 26, 44, { p: { nom: '+24V' } });
  d.fil([16, 31], [16, 48], [26, 48]);
  d.pose('renvoi', 26, 48, { p: { nom: '0V' } });
  return d.contenu();
}

/**
 * Une horloge, trois contacteurs 4P, chacun pour une rangée d'éclairage répartie sur les trois phases (d'après la
 * façon de faire d'un plan de l'utilisateur, 23/12/2026) : la puissance sur une feuille, la commande sur la suivante.
 */
function rangees(): Contenu[] {
  const [puissance, comm] = [new Dessin(), new Dessin()];
  commande(comm, 12, 84, 58);
  const [kt] = comm.colonne(28, 19, 58, ['horloge', 46, { repere: 'KT1' }]);
  comm.colonne(46, 19, 38, ['contact-horloge', 26, { maitre: kt!.id }]);
  comm.fil([46, 38], [78, 38]);
  const bobines = [46, 62, 78].map((x, i) => comm.colonne(x, 38, 58, ['bobine', 46, { repere: `KM${i + 1}` }])[0]!);

  const d = puissance;
  d.barre('L1', 5, 6, 98);
  d.barre('L2', 5, 8, 98);
  d.barre('L3', 5, 10, 98);
  d.barre('N', 5, 12, 98);
  for (const [k, km] of bobines.entries()) {
    const x = 14 + 30 * k;
    for (const i of [0, 1, 2, 3]) d.fil([x + 2 * i, 6 + 2 * i], [x + 2 * i, 18]);
    d.pose('contacteur-poles', x, 18, { maitre: km.id, p: { poles: 4 } });
    // Sous le contacteur : L1, L2 et L3 vont chacune à un disjoncteur, le neutre aux trois.
    d.fil([x, 22], [x, 38]);
    d.fil([x + 2, 22], [x + 2, 27], [x + 8, 27], [x + 8, 38]);
    d.fil([x + 4, 22], [x + 4, 29], [x + 16, 29], [x + 16, 38]);
    d.fil([x + 6, 22], [x + 6, 32]);
    d.fil([x + 2, 38], [x + 2, 32], [x + 18, 32], [x + 18, 38]);
    d.fil([x + 10, 32], [x + 10, 38]);
    for (const i of [0, 1, 2]) {
      const xd = x + 8 * i;
      const rang = 3 * k + i + 1;
      d.pose('disjoncteur', xd, 38, { repere: `Q${rang}`, p: { poles: 2, neutre: true } });
      d.fil([xd, 42], [xd, 47]);
      d.pose('lampe', xd, 47, { repere: `E${rang}` });
      d.fil([xd, 51], [xd, 54], [xd + 2, 54], [xd + 2, 42]);
    }
  }
  const q = comm.elements.findIndex((e) => e.type === 'disjoncteur');
  comm.elements[q] = { ...comm.elements[q]!, repere: 'Q10' };
  return [puissance.contenu(), comm.contenu()];
}

const TETE: readonly string[] = ['L1', 'L2', 'L3', 'N'];

/** Barres de répartition sous un appareil de tête à quatre pôles, en x ; la terre dessous, avec sa prise à gauche. */
function repartition(d: Dessin, x: number, sort: number, haut: number): void {
  for (const i of [0, 1, 2, 3]) {
    d.fil([x + 2 * i, sort], [x + 2 * i, haut + 2 * i]);
    d.fil([10, haut + 2 * i], [100, haut + 2 * i]);
  }
  d.fil([100, haut + 8], [8, haut + 8], [8, haut + 11]);
  d.pose('terre', 8, haut + 11);
}

function departCompteur(): Contenu {
  const d = new Dessin();
  const x = 52;
  TETE.forEach((nom, i) => {
    d.barre(nom, x - 6, 6 + 2 * i, x + 10);
    d.fil([x + 2 * i, 6 + 2 * i], [x + 2 * i, 15]);
    d.fil([x + 2 * i, 21], [x + 2 * i, 25]);
  });
  d.pose('compteur-energie', x, 15, { repere: 'P1' });
  d.pose('differentiel', x, 25, { repere: 'Q1' });
  repartition(d, x, 31, 35);
  return d.contenu();
}

function departCabine(): Contenu {
  const d = new Dessin();
  const x = 52;
  d.pose('cabine-ht', x, 5, { repere: 'T1' });
  d.pose('disjoncteur-puissance', x, 18, { repere: 'Q1' });
  for (const i of [0, 1, 2, 3]) d.fil([x + 2 * i, 15], [x + 2 * i, 18]);
  repartition(d, x, 22, 25);
  for (const k of [0, 1, 2]) {
    const xd = 18 + 30 * k;
    d.pose('disjoncteur', xd, 40, { repere: `Q${k + 2}`, p: { poles: 4, neutre: true } });
    d.pose('tableau', xd, 50, { repere: `TD${k + 1}` });
    for (const i of [0, 1, 2, 3]) {
      d.fil([xd + 2 * i, 25 + 2 * i], [xd + 2 * i, 40]);
      d.fil([xd + 2 * i, 44], [xd + 2 * i, 50]);
    }
    d.fil([xd + 8, 33], [xd + 8, 50]);
  }
  return d.contenu();
}

export interface Montage {
  cle: string;
  nom: string;
  /** Une feuille, ou deux : la puissance, puis la commande. */
  faire: () => Contenu | Contenu[];
}

/** Feuilles du montage prêtes à ajouter au dossier : repères à la suite des siens, contacts liés d'une feuille à l'autre. */
export function feuillesDuMontage(m: MultiLibre, montage: Montage): FeuilleLibre[] {
  const fait = montage.faire();
  const pages = Array.isArray(fait) ? fait : [fait];
  const tout = copieNeuve(m, { elements: pages.flatMap((p) => p.elements), fils: pages.flatMap((p) => p.fils), notes: [] }, 0, 0);
  const nom = t(montage.nom);
  let [e, w] = [0, 0];
  return pages.map((p, i) => ({
    id: nouvelId(),
    titre: pages.length < 2 ? nom : i ? t('{nom}, commande', { nom }) : t('{nom}, puissance', { nom }),
    elements: tout.elements.slice(e, (e += p.elements.length)),
    fils: tout.fils.slice(w, (w += p.fils.length)),
    notes: [],
  }));
}

// liste-a-traduire (affichée avec t())
export const MONTAGES: readonly Montage[] = [
  { cle: 'depart-compteur', nom: 'Départ : compteur et différentiel général', faire: departCompteur },
  { cle: 'depart-cabine', nom: 'Départ : cabine haute tension vers trois tableaux', faire: departCabine },
  { cle: 'direct', nom: 'Moteur : démarrage direct', faire: direct },
  { cle: 'deux-sens', nom: 'Moteur : deux sens de marche', faire: deuxSens },
  { cle: 'etoile-triangle', nom: 'Moteur : étoile-triangle', faire: etoileTriangle },
  { cle: 'variateur', nom: 'Moteur : variateur de fréquence', faire: variateur },
  { cle: 'telerupteur', nom: 'Éclairage : télérupteur', faire: telerupteur },
  { cle: 'horloge', nom: 'Éclairage : horloge et contacteur', faire: horloge },
  { cle: 'rangees', nom: 'Éclairage : une horloge, trois contacteurs 4P', faire: rangees },
  { cle: 'alimentation', nom: 'Alimentation 24 V', faire: alimentation24 },
];
