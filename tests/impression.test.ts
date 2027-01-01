// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Impression : découpe du schéma en pages sans couper de symbole, liste des circuits, légende,
// cartouche sur chaque page (RGIE Livre 1, 3.1.2).

import { describe, expect, it } from 'vitest';
import { ENTREES, instancier } from '../src/editeur/bibliotheque';
import { nouveauDocument } from '../src/modele/document';
import { nouvellePage } from '../src/modele/plan';
import { placables } from '../src/plan/symboles-plan';
import { parcourir } from '../src/modele/arbre';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { disposer } from '../src/schema/disposition';
import { numeroter } from '../src/modele/numerotation';
import { PRISES_TERRE } from '../src/modele/valeurs';
import {
  OPTIONS_PAR_DEFAUT,
  comparerLettres,
  construirePages,
  coupures,
  etenduesCircuits,
  legende,
  listeCircuits,
} from '../src/impression/pages';

function tableauDe(doc: DocumentUnipos): Noeud {
  let t: Noeud | undefined;
  parcourir(doc.schema, (n) => {
    if (n.type === 'tableau' && !t) t = n.enfants.find((e) => e.type === 'differentiel') ?? n; // le 300 mA, dans le coffret
  });
  return t!;
}

/** Dossier avec `nombre` circuits de prises (assez pour remplir plusieurs pages). */
function dossier(nombre: number): DocumentUnipos {
  const doc = nouveauDocument();
  const modele = ENTREES.find((e) => e.id === 'circuit-prises')!.modele;
  const tableau = tableauDe(doc);
  for (let i = 0; i < nombre; i++) tableau.enfants.push(instancier(modele));
  doc.infos.client.nom = 'Client d’essai';
  doc.infos.installateur.nom = 'Électricité Exemple';
  doc.infos.installateur.tva = 'BE 0123.456.789';
  return doc;
}

describe('impression', () => {
  it('ordonne les lettres comme Trikker : Z avant AA, 1/B avant 2/A', () => {
    expect(['AA', 'B', 'Z', 'A', '2/A', '1/B'].sort(comparerLettres)).toEqual(['A', 'B', 'Z', 'AA', '1/B', '2/A']);
  });

  it('coupe un long schéma en plusieurs pages, jamais au travers d’un symbole', () => {
    const doc = dossier(40);
    const d = disposer(doc.schema);
    const lim = coupures(d, 250);
    expect(lim.length).toBeGreaterThan(2);
    for (const c of lim.slice(1, -1)) {
      for (const s of d.symboles) expect(s.boite.x < c - 0.4 && c + 0.4 < s.boite.x + s.boite.l).toBe(false);
    }
    // Chaque page tient dans la largeur demandée.
    for (let i = 0; i < lim.length - 1; i++) expect(lim[i + 1]! - lim[i]!).toBeLessThanOrEqual(250 + 0.01);
  });

  it('coupe les pages entre deux circuits, jamais au milieu d’un circuit', () => {
    const doc = dossier(40);
    const d = disposer(doc.schema);
    const circuits = etenduesCircuits(d, numeroter(doc.schema));
    expect(circuits.length).toBe(40);
    const lim = coupures(d, 250, [], circuits);
    expect(lim.length).toBeGreaterThan(2);
    for (const c of lim.slice(1, -1)) for (const [a, b] of circuits) expect(a < c - 0.4 && c + 0.4 < b).toBe(false);
    for (let i = 0; i < lim.length - 1; i++) expect(lim[i + 1]! - lim[i]!).toBeLessThanOrEqual(250 + 0.01);
  });

  it('« Démarrer sur une nouvelle page » force une coupure devant le circuit', () => {
    const doc = dossier(3);
    const disj = tableauDe(doc).enfants.filter((n) => n.type === 'disjoncteur')[1]!;
    disj.proprietes.nouvellePage = true;
    const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, listeCircuits: false, legende: false });
    expect(pages.filter((p) => p.genre === 'schema')).toHaveLength(2);
  });

  it('chaque page porte le cartouche : installateur, TVA, numéro de page, signatures', () => {
    const pages = construirePages(dossier(2), OPTIONS_PAR_DEFAUT, { aujourdhui: new Date(2026, 9, 6) });
    expect(pages.map((p) => p.genre)).toEqual(['schema', 'circuits', 'legende']);
    pages.forEach((p, i) => {
      expect(p.svg).toContain('Électricité Exemple');
      expect(p.svg).toContain('TVA BE 0123.456.789');
      expect(p.svg).toContain(`${i + 1} / 3`);
      expect(p.svg).toContain('ORGANISME AGRÉÉ');
      expect(p.svg).toContain('Organisme agréé');
      expect(p.svg).toContain('Imprimé le 06/10/2026');
      expect(p.svg).toContain('Tension : 2 × 230 V ~ 50 Hz');
    });
    // Le client qui fait lui-même les travaux : son nom à la place de l'installateur, sans le logo.
    const d = dossier(1);
    d.infos.client.nom = 'Jean Client';
    d.infos.installateur.client = true;
    const svg = construirePages(d, OPTIONS_PAR_DEFAUT, { logo: 'data:image/png;base64,AA==' })[0]!.svg;
    expect(svg.split('Jean Client').length - 1).toBe(2);
    expect(svg).not.toContain('Électricité Exemple');
    expect(svg).not.toContain('<image');
    expect(construirePages(dossier(1), { ...OPTIONS_PAR_DEFAUT, format: 'A3' })[0]!.largeur).toBe(420);
  });

  it('schéma en A3 : la page A4 agrandie (symboles plus grands, autant de pages)', () => {
    const schema = (format: 'A4' | 'A3') =>
      construirePages(dossier(30), { ...OPTIONS_PAR_DEFAUT, format }).filter((p) => p.genre === 'schema');
    const [a4, a3] = [schema('A4'), schema('A3')];
    expect(a3).toHaveLength(a4.length);
    expect(a4[0]!.svg).toContain('scale(1)');
    expect(a3[0]!.svg).toMatch(/scale\(1\.444\d*\)/);
  });

  it('cartouche : chaque type de prise de terre s’écrit en entier, sur deux lignes s’il le faut', () => {
    const textes = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);
    const valeurs = [...PRISES_TERRE, 'Boucle de terre à fond de fouille et piquet(s) de terre complémentaires'];
    for (const v of valeurs) {
      const doc = dossier(2);
      doc.infos.reseau.priseTerre = v;
      for (const format of ['A4', 'A3'] as const) {
        const t = textes(construirePages(doc, { ...OPTIONS_PAR_DEFAUT, format })[0]!.svg);
        const debut = t.findIndex((x) => x.startsWith('Prise de terre :'));
        expect(debut, v).toBeGreaterThan(-1);
        // La ligne et ses suites, jusqu'à la version : le texte complet, sans « … ».
        const fin = t.findIndex((x, i) => i > debut && x.startsWith('Version '));
        expect(t.slice(debut, fin).join(' '), `${v} (${format})`).toBe(`Prise de terre : ${v}`);
        expect(t.slice(debut, fin + 2).join(' ')).not.toContain('…');
      }
    }
  });

  it('liste les circuits avec leur protection, leur câble et leur différentiel', () => {
    const doc = dossier(3);
    tableauDe(doc).enfants.filter((n) => n.type === 'disjoncteur')[0]!.proprietes.nomCircuit = 'Cuisine';
    const lignes = listeCircuits(doc.schema, disposer(doc.schema).reperes, 'schema');
    expect(lignes.map((l) => l.lettre)).toEqual(['A', 'B', 'C']);
    expect(lignes[0]).toMatchObject({ nom: 'Cuisine' });
    expect(lignes[0]!.protection).toContain('C20A');
    expect(lignes[0]!.cable).toContain('3G2,5');
    expect(lignes[0]!.differentiel).toContain('300');
  });

  it('la légende reprend chaque symbole employé une fois, en marquant ceux hors tableau 2.23', () => {
    const doc = dossier(3);
    const l = legende(doc.schema);
    expect(new Set(l.map((e) => e.nom)).size).toBe(l.length);
    expect(l.some((e) => /Prise/.test(e.nom))).toBe(true);
    expect(l.some((e) => /Disjoncteur/.test(e.nom))).toBe(true);
  });
  it('la légende ne répète pas un même dessin : disjoncteurs 16 et 20 A, différentiel, en une seule ligne', () => {
    const doc = dossier(2);
    const disj = tableauDe(doc).enfants.filter((n) => n.type === 'disjoncteur');
    disj[0]!.proprietes.calibre = 16;
    disj[1]!.proprietes.calibre = 20;
    const l = legende(doc.schema);
    expect(new Set(l.map((e) => e.dessin)).size).toBe(l.length);
    expect(l.filter((e) => /isjoncteur/.test(e.nom))).toHaveLength(1);
    expect(l.some((e) => /A$/.test(e.nom) && /isjoncteur/.test(e.nom))).toBe(false);
  });
  it('la légende nomme la bobine et le contact seuls, même partagés par plusieurs appareils (RGIE 3.1.2.1)', () => {
    const doc = dossier(1);
    const poser = (type: string, partie: string) => {
      const n = instancier(ENTREES.find((e) => e.id === 'bobine-telerupteur')!.modele);
      Object.assign(n.proprietes, { type, partie, repere: 'K1' });
      tableauDe(doc).enfants.push(n);
    };
    poser('telerupteur', 'bobine');
    expect(legende(doc.schema).map((e) => e.nom)).toContain('Bobine de télérupteur (circuit de commande)');
    for (const type of ['contacteur', 'relais']) poser(type, 'bobine');
    for (const type of ['telerupteur', 'relais']) poser(type, 'contact');
    const noms = legende(doc.schema).map((e) => e.nom);
    expect(noms).toContain('Bobine (circuit de commande)');
    expect(noms).toContain('Contact (circuit de puissance)');
  });
  it('imprime le plan : une page par étage dessiné, à l’échelle, sans l’image de fond verrouillée', () => {
    const doc = dossier(1);
    const page = doc.plan.pages[0]!;
    page.elements.push(
      { id: 'm', type: 'mur', p1: { x: 0, y: 0 }, p2: { x: 8000, y: 0 }, epaisseur: 200, fleche: 0 },
      {
        id: 'f',
        type: 'image',
        centre: { x: 0, y: 0 },
        largeur: 50000,
        hauteur: 30000,
        angle: 0,
        source: 'data:image/jpeg;base64,AA',
        fond: true,
        bloquee: true,
        opacite: 0.5,
      },
    );
    const p = placables(doc.schema, doc.plan.libres, numeroter(doc.schema))[0]!;
    page.symboles.push({
      id: 's',
      noeudId: p.noeud.id,
      position: { x: 4000, y: 1000 },
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    });
    doc.plan.pages.push(nouvellePage('1er étage')); // vide : pas imprimée
    const pages = construirePages(doc, OPTIONS_PAR_DEFAUT);
    const plans = pages.filter((x) => x.genre === 'plan');
    expect(plans).toHaveLength(1);
    expect(plans[0]!.svg).toContain(`Plan de position : ${page.titre}`);
    // Le mur de 8 m, épaisseur comprise (8 240 mm), remplit la largeur de l’A4 (277 mm) :
    // 8240 / 277 × 1,02 ≈ 30,3 → 1:31.
    expect(plans[0]!.svg).toContain('Échelle 1:31');
    expect(plans[0]!.svg).toContain('PLAN DE POSITION');
    expect(plans[0]!.svg).not.toContain('<image');
    expect(plans[0]!.svg).toContain(`${pages.length} / ${pages.length}`);
    expect(construirePages(doc, { ...OPTIONS_PAR_DEFAUT, plan: false }).some((x) => x.genre === 'plan')).toBe(false);
    // Nom de page très long : raccourci (« … »), il ne passe pas sur l'échelle (essai de la nuit du 2/11/2026).
    page.titre =
      'Rez-de-chaussée, cuisine, salon, salle à manger, bureau, buanderie, cellier, chaufferie, local vélos, garage et terrasse couverte'.repeat(
        2,
      );
    const long = construirePages(doc, OPTIONS_PAR_DEFAUT).find((x) => x.genre === 'plan')!.svg;
    expect(long).toContain('Plan de position : Rez-de-chaussée, cuisine');
    expect(long).toContain('…');
    expect(long).not.toContain('terrasse couverteRez-de-chaussée, cuisine');
  });
});
