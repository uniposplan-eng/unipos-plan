// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire : les feuilles du coffret. Chaque élément de l'unifilaire une seule fois, rien en plus,
// aucun texte sur un autre ni hors de la feuille.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parcourir } from '../src/modele/arbre';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { zoneUtile } from '../src/impression/pages';
import { schemaMultifilaire, type FeuilleMulti } from '../src/multifilaire/feuilles';
import { controlerBornes as controler, dossier, fichiersEssai, n } from './multifilaire-controles';

describe('feuilles des dossiers', () => {
  it.each(fichiersEssai.map((f, i) => [f.startsWith('src') ? f : `copie ${i}`, f]))('%s', (_, f) => {
    const doc = lireTexte(readFileSync(f, 'utf8')).document;
    controler(doc);
    controler({ ...doc, multifilaire: { sansCouleurs: true } }, 'A3');
  });
});

// Sa remarque du 28/12/2026 : le repère d'un circuit était décalé de son disjoncteur, en haut (colonnes) comme en bas (nom).
describe('chaque départ au milieu de sa colonne, son nom sous ses fils', () => {
  it.each(
    fichiersEssai.flatMap((f, i) => (['A4', 'A3'] as const).map((format) => [f.startsWith('src') ? f : `copie ${i}`, format, f] as const)),
  )('%s, %s', (_, format, f) => {
    const doc: DocumentUnipos = { ...lireTexte(readFileSync(f, 'utf8')).document, multifilaire: undefined };
    const z = zoneUtile(format);
    const pas = z.largeur / (format === 'A3' ? 14 : 10);
    for (const feuille of schemaMultifilaire(doc, z).feuilles) {
      const prises = new Set<number>();
      for (const o of feuille.objets.filter((x) => x.genre === 'depart' && x.cle.startsWith('d:'))) {
        const colonne = (o.x + pas / 2) / pas - 0.5;
        expect(Math.abs(colonne - Math.round(colonne)), `${feuille.titre} ${o.nom}`).toBeLessThan(0.01);
        expect(prises.has(Math.round(colonne)), o.nom).toBe(false);
        prises.add(Math.round(colonne));
        expect(Math.round(colonne)).toBeLessThan(format === 'A3' ? 14 : 10);
        // Le nom, sur toutes ses lignes, est centré sur ce même milieu.
        const [nom] = feuille.textes.filter((x) => x.cle?.startsWith(`${o.cle}|`) && x.t.length > 2 && o.nom.startsWith(x.t));
        if (nom) expect(Math.abs(nom.x + nom.l / 2 - (o.x + pas / 2)), `${feuille.titre} ${o.nom}`).toBeLessThan(0.05);
      }
    }
  });
});

describe('cas particuliers', () => {
  const circuit = (nb = 1) =>
    n('disjoncteur', {}, [
      n(
        'cable',
        {},
        Array.from({ length: nb }, () => n('prise')),
      ),
    ]);

  it('schéma vide, un seul appareil, tension inconnue', () => {
    controler(dossier([]));
    controler(dossier([n('disjoncteur')]));
    controler(dossier([n('tableau')]));
    expect(schemaMultifilaire(dossier([circuit()], '24 V DC'), zoneUtile('A4'))).toMatchObject({ reseau: null, feuilles: [] });
  });

  it('un groupe trop long continue sur la feuille suivante, avec un renvoi des deux côtés', () => {
    const m = controler(
      dossier([
        n('tableau', {}, [
          n(
            'differentiel',
            { poles: 4 },
            Array.from({ length: 20 }, () => circuit()),
          ),
          circuit(),
        ]),
      ]),
    );
    expect(m.feuilles.map((f) => f.titre)).toHaveLength(5);
    expect(m.feuilles[1]!.svg).toContain('suite à la feuille 3');
    expect(m.feuilles[2]!.svg).toContain('suite de D1, feuille 2');
  });

  it('coffret à part : sa propre feuille, et le renvoi depuis son départ', () => {
    const td = n('tableau', { marque: '2', coffretSepare: true, nomCoffret: 'Garage' }, [circuit(), circuit()]);
    const m = controler(dossier([n('tableau', {}, [circuit(), n('disjoncteur', { poles: 4 }, [n('cable', { nbConducteurs: 5 }, [td])])])]));
    expect(m.feuilles[2]!.titre).toContain('Garage');
    // Un plan des bornes par coffret : chacun numérote les siennes à partir de 1.
    expect(m.feuilles.slice(3).map((f) => f.titre)).toEqual(['Plan des bornes : Tableau', expect.stringContaining('Garage')]);
    expect(m.feuilles[1]!.svg).toContain('voir 3.0');
  });

  const bp = (...e: Noeud[]) => n('bouton-poussoir', {}, [n('bouton-poussoir', {}, e)]);
  const lampes = (k: number) => Array.from({ length: k }, () => n('point-lumineux'));
  const eclairage = (...lignes: Noeud[]) =>
    dossier([n('tableau', {}, [n('disjoncteur', { poles: 2, nomCircuit: 'Étage' }, [n('cable', {}, lignes)])])]);
  const textes = (f: FeuilleMulti | undefined) => f?.textes.map((x) => x.t) ?? [];

  it('interrupteurs des pièces : ni dessinés ni cités sous un circuit qui a un nom ; pas de feuille de commande', () => {
    const m = controler(
      eclairage(
        n('interrupteur', { type: 'simple' }, lampes(1)),
        n('interrupteur', { type: 'va-et-vient' }, [n('interrupteur', { type: 'va-et-vient' }, lampes(2))]),
        n('detecteur-mouvement', {}, lampes(1)),
      ),
    );
    expect(m.feuilles.map((f) => f.titre)).toEqual(['Arrivée', 'Tableau', 'Plan des bornes : Tableau']);
    expect(m.commandes).toEqual([]);
    expect(m.feuilles[1]!.bornes.map((b) => b.nom)).toEqual(['X1:1', 'X1:2']);
    // Le nom du circuit suffit (sa demande du 28/12/2026) ; sans nom, ce qui y est raccordé.
    expect(textes(m.feuilles[1])).toContain('A : Étage');
    expect(textes(m.feuilles[1])).not.toContain("Point d'éclairage");
    const sansNom = controler(dossier([n('tableau', {}, [n('disjoncteur', { poles: 2 }, [n('cable', {}, lampes(2))])])]));
    expect(textes(sansNom.feuilles[1])).toContain("2 × Point d'éclairage");
  });

  it('télérupteur : contact en puissance, bobine en commande, boutons entre deux bornes X2', () => {
    const d = eclairage(bp(n('relais', { type: 'telerupteur' }, lampes(4))), n('interrupteur', { type: 'simple' }, lampes(1)));
    const m = controler(d);
    expect(m.feuilles.map((f) => f.titre)).toEqual(['Arrivée', 'Tableau', 'Commande : Tableau', 'Plan des bornes : Tableau']);
    const [, puissance, commande, plan] = m.feuilles;
    // Le circuit tel quel (interrupteur), puis le retour des lampes du télérupteur.
    expect(puissance!.bornes.map((b) => b.nom)).toEqual(['X1:1', 'X1:2', 'X1:3', 'X1:4']);
    expect(textes(puissance)).toEqual(
      expect.arrayContaining(['bobine en 3.1', 'dans le coffret', 'commande : voir 3.0', "4 × Point d'éclairage"]),
    );
    expect(commande!.bobines).toHaveLength(1);
    expect(commande!.bornes.map((b) => b.nom)).toEqual(['X2:1', 'X2:2']);
    expect(textes(commande)).toEqual(expect.arrayContaining(['A1', 'A2', 'X2', 'contact en 2.2']));
    expect(commande!.contactsDeBobine).toContain('2.2');
    expect(textes(plan)).toEqual(
      expect.arrayContaining([
        'A, borne 2',
        'Télérupteur A1, borne 2',
        'Télérupteur A1, borne A1',
        'A1 : 2 × Bouton-poussoir',
        'retour de A1 : 2 × Bouton-poussoir',
      ]),
    );
    // Dit dehors : plus rien à dessiner dans le coffret.
    parcourir(d.schema, (x) => {
      if (x.type === 'relais') x.proprietes.horsCoffret = true;
    });
    const dehors = controler(d);
    expect(dehors.feuilles.map((f) => f.titre)).toEqual(['Arrivée', 'Tableau', 'Plan des bornes : Tableau']);
    expect(textes(dehors.feuilles[1])).toContain('Télérupteur : hors du coffret');
  });

  it('plan des bornes : phase puis neutre, circuit après circuit, et la terre dite sans numéro', () => {
    const c = () => n('disjoncteur', { poles: 2 }, [n('cable', {}, [n('prise')])]);
    const plan = controler(dossier([n('tableau', {}, [c(), c()])], '3 × 400 V + N ~ 50 Hz')).feuilles.at(-1);
    const t = textes(plan);
    const suite = t.slice(t.indexOf('feuille') + 1).filter((x) => /^(\d|L\d|N|PE|barre de terre|[AB], borne .)$/.test(x));
    expect(suite.join(' ')).toBe('1 A, borne 2 L1 2 A, borne N N barre de terre PE 3 B, borne 2 L2 4 B, borne N N barre de terre PE');
  });

  it('plan des bornes : un circuit n’est jamais coupé entre deux colonnes', () => {
    const c = (poles: number) => n('disjoncteur', { poles }, [n('cable', { nbConducteurs: poles + 1 }, [n('prise')])]);
    for (let debut = 0; debut < 5; debut++) {
      const departs = Array.from({ length: 40 }, (_, i) => c(i < debut || i % 3 === 0 ? 4 : 2));
      const m = controler(dossier([n('tableau', {}, departs)], '3 × 400 V + N ~ 50 Hz'));
      for (const plan of m.feuilles.filter((f) => f.titre.startsWith('Plan des bornes'))) {
        const colonnes = new Map<number, string[]>();
        for (const x of plan.textes.filter((x) => /^(L[123]|N|PE)$/.test(x.t))) colonnes.set(x.x, [...(colonnes.get(x.x) ?? []), x.t]);
        // Chaque colonne commence par une phase, en haut d'un circuit, et finit par une terre.
        for (const fils of colonnes.values()) {
          expect(fils.at(-1)).toBe('PE');
          expect(fils.join(' ')).toMatch(/^((L1 L2 L3|L[123]) N PE ?)+$/);
        }
      }
    }
  });

  it('phases à glisser : le fil part de sa barre, seulement vers les autres phases, et le dessin suit', () => {
    const c = (poles = 2) => n('disjoncteur', { poles }, [n('cable', {}, [n('prise')])]);
    const [diff, seul, tri] = [n('differentiel', { poles: 2 }, [c(), c()]), c(), c(4)];
    const d = dossier([n('tableau', {}, [diff, seul, tri])], '3 × 400 V + N ~ 50 Hz');
    const toutes = () => schemaMultifilaire(d, zoneUtile('A4')).feuilles.flatMap((f) => f.prises.map((p) => ({ ...p, f })));
    const prises = () => toutes().filter((p) => p.barres.length);
    // Le différentiel et le circuit d'à côté se prennent ; pas les circuits derrière un différentiel 2P, ni le 4P.
    expect(prises().map((p) => [p.id, p.fil, p.barres.map((b) => b.choix)])).toEqual([
      [diff.id, 'L1', ['L2+N', 'L3+N']],
      [seul.id, 'L2', ['L1+N', 'L3+N']],
    ]);
    for (const p of prises()) {
      expect(p.bas).toBeGreaterThan(p.y);
      expect(p.corps).toBeDefined();
      expect(p.f.points.some((q) => q.c === p.fil && q.x === p.x && q.y === p.y)).toBe(true);
      for (const b of p.barres) expect(p.f.segments.some((s) => s.c === b.fil && s.y1 === b.y && s.y2 === b.y)).toBe(true);
    }
    diff.proprietes.phaseChoisie = 'L3+N';
    controler(d);
    expect(prises().map((p) => [p.id, p.fil])).toEqual([
      [diff.id, 'L3'],
      [seul.id, 'L2'],
    ]);
    // Même sur deux phases, chaque fil et l'appareil restent cliquables (retour du 23/12/2026).
    seul.proprietes.phaseChoisie = 'L1+L2';
    const deux = toutes().filter((p) => p.id === seul.id);
    expect(deux.map((p) => [p.fil, p.barres.map((b) => b.choix), !!p.corps])).toEqual([
      ['L1', ['L2+L3', 'L2+N'], false],
      ['liste', [], true],
      ['L2', ['L1+L3', 'L1+N'], false],
    ]);
  });

  it('contacteur : pôles en puissance avec leur demi-rond, horloge et bobine en commande, sans borne', () => {
    const km = (partie: string, enfants: Noeud[] = []) => n('relais', { type: 'contacteur', partie, repere: 'KM1' }, enfants);
    const m = controler(
      dossier([
        n('tableau', {}, [
          n('disjoncteur', { poles: 2 }, [n('relais', { type: 'horaire' }, [km('bobine')])]),
          n('disjoncteur', { poles: 4, nomCircuit: 'Boiler' }, [km('contact', [n('cable', { nbConducteurs: 5 }, [n('chauffe-eau')])])]),
        ]),
      ]),
    );
    const [, puissance, commande] = m.feuilles;
    expect(puissance!.svg.match(/A0\.8 0\.8 0 0 0/g)).toHaveLength(3);
    expect(puissance!.bobines).toEqual([]);
    expect(puissance!.bornes).toHaveLength(4);
    expect(textes(puissance)).toEqual(expect.arrayContaining(['commande : voir 3.0', 'bobine en 3.1']));
    expect(commande!.bobines).toHaveLength(1);
    expect(commande!.bornes).toEqual([]);
    expect(textes(commande)).toEqual(expect.arrayContaining(['KM1', 'A1', 'A2', 'B : Boiler']));
  });

  it('ce qui commande une bobine de la pièce passe par les bornes, l’horloge du coffret non', () => {
    const bobine = (repere: string) => n('relais', { type: 'contacteur', partie: 'bobine', repere });
    const m = controler(
      eclairage(
        n('interrupteur', { type: 'va-et-vient' }, [n('interrupteur', { type: 'va-et-vient' }, [bobine('KM1')])]),
        n('relais', { type: 'horaire' }, [n('detecteur-mouvement', {}, [bobine('KM2')])]),
      ),
    );
    const commande = m.feuilles.find((f) => f.titre.startsWith('Commande'))!;
    expect(commande.bornes.map((b) => b.nom)).toEqual(['X2:1', 'X2:2', 'X2:3', 'X2:4']);
    // Le circuit ne sert qu'à la commande : aucun départ de puissance.
    expect(m.feuilles[1]!.bornes).toEqual([]);
  });

  it('boutons, minuterie puis contacteur : deux colonnes, la minuterie ferme le circuit du contacteur', () => {
    const d = eclairage(bp(n('relais', { type: 'minuterie' }, [n('relais', { type: 'contacteur', partie: 'bobine', repere: 'KM1' })])));
    const m = controler(d);
    const commande = m.feuilles.find((f) => f.titre.startsWith('Commande'))!;
    expect(commande.bobines).toHaveLength(2);
    // Bornes d'une minuterie : différentes selon la marque, donc jamais écrites ; seulement celles de KM1.
    expect(textes(commande).filter((x) => x === 'A2')).toHaveLength(1);
    expect(textes(m.feuilles.at(-1))).toContain('Minuterie A1');
    expect(commande.bornes.map((b) => b.nom)).toEqual(['X2:1', 'X2:2']);
    expect(textes(commande)).toEqual(expect.arrayContaining(['KM1', 'contact en 3.2', 'bobine en 3.1', 'A2']));
  });

  it.each([true, false])('dans le coffret ou dehors (%s) : gardé dans le fichier', (hors) => {
    const d = eclairage(bp(n('relais', { type: 'telerupteur', horsCoffret: hors }, lampes(1))));
    const relu: unknown[] = [];
    parcourir(lireTexte(versTexte(d)).document.schema, (x) => {
      if (x.type === 'relais') relu.push(x.proprietes.horsCoffret);
    });
    expect(relu).toEqual([hors]);
  });

  it('beaucoup de télérupteurs sur un circuit : les derniers sont cités et signalés', () => {
    const m = controler(eclairage(...Array.from({ length: 12 }, () => bp(n('relais', { type: 'telerupteur' }, lampes(1))))));
    expect(m.alertes.join()).toContain('départs commandés en trop pour la feuille (3)');
  });

  it('réglages et phases choisies gardés dans le fichier', () => {
    const c = circuit();
    c.proprietes.phaseChoisie = 'L3+N';
    c.enfants[0]!.enfants[0] = n('relais', { type: 'contacteur', partie: 'contact', coupureChoisie: 'L3+N' });
    const d: DocumentUnipos = { ...dossier([n('tableau', {}, [c])]), multifilaire: { sansCouleurs: true } };
    const relu = lireTexte(versTexte(d)).document;
    expect(relu.multifilaire).toEqual({ sansCouleurs: true });
    // Ancien réglage « Bornier de départ » : relu sans erreur, oublié ; « Borniers » est gardé.
    expect('multifilaire' in lireTexte(versTexte(d).replace('"sansCouleurs"', '"bornier"')).document).toBe(false);
    const avec = lireTexte(versTexte({ ...d, multifilaire: { borniers: true } })).document;
    expect(avec.multifilaire).toEqual({ borniers: true });
    expect(relu.schema.enfants[0]!.enfants[0]!.proprietes.phaseChoisie).toBe('L3+N');
    expect(relu.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.proprietes.coupureChoisie).toBe('L3+N');
    expect('multifilaire' in lireTexte(versTexte(dossier([]))).document).toBe(false);
  });
});

describe('schémas au hasard', () => {
  // Suite toujours pareille (graine fixe) : arbres bizarres mais possibles, sur chaque sorte de réseau.
  const types = {
    colonne: [
      'disjoncteur',
      'differentiel',
      'fusible',
      'cable',
      'tableau',
      'relais',
      'protection',
      'jeu-de-barres',
      'bornier',
      'compteur',
      'onduleur',
      'parafoudre',
    ],
    ligne: [
      'interrupteur',
      'bouton-poussoir',
      'relais',
      'point-lumineux',
      'prise',
      'moteur',
      'cable',
      'detecteur-mouvement',
      'module',
      'transformateur',
      'appareil',
    ],
  };
  const tensions = ['3 × 400 V + N ~ 50 Hz', '3 × 230 V ~ 50 Hz', '2 × 230 V ~ 50 Hz', '230 V + N ~ 50 Hz'];
  it.each([1, 2, 6, 14])('série %i', (serie) => {
    let g = serie * 7919;
    const hasard = (k: number) => (g = (g * 48271) % 2147483647) % k;
    const pris = <T>(l: readonly T[]): T => l[hasard(l.length)]!;
    const arbre = (profondeur: number, ligne: boolean): Noeud => {
      const type = pris(ligne ? types.ligne : types.colonne);
      const p: Record<string, unknown> = {};
      if (['disjoncteur', 'differentiel', 'fusible'].includes(type)) p.poles = pris([1, 2, 3, 4]);
      if (type === 'cable') Object.assign(p, { nbConducteurs: pris([1, 2, 3, 4, 5, '']), terre: hasard(3) > 0 });
      if (type === 'relais')
        Object.assign(p, {
          type: pris(['contacteur', 'telerupteur', 'horaire', 'variateur']),
          partie: pris(['complet', 'bobine', 'contact']),
          repere: pris(['', 'KM1', 'K2']),
        });
      if (type === 'interrupteur')
        Object.assign(p, {
          type: pris(['simple', 'va-et-vient', 'permutateur', 'double-allumage']),
          poles: pris([0, 1, 2]),
          volets: hasard(6) === 0,
        });
      if (type === 'tableau') Object.assign(p, { marque: pris(['', '2', '3']), coffretSepare: hasard(2) === 0 });
      if (hasard(4) === 0) p.nomCircuit = 'Éclairage et prises du rez-de-chaussée, côté jardin';
      const enLigne = ligne || (type === 'cable' && hasard(3) > 0);
      const nb = profondeur <= 0 ? 0 : hasard(enLigne ? 4 : 5);
      return n(
        type,
        p,
        Array.from({ length: nb }, () => arbre(profondeur - 1, enLigne)),
      );
    };
    for (let i = 0; i < 40; i++)
      controler(
        dossier(
          Array.from({ length: 1 + hasard(2) }, () => arbre(6, false)),
          pris(tensions),
        ),
        pris(['A4', 'A3'] as const),
      );
  });
});
