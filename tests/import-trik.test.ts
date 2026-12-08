// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tests de l'import des fichiers Trikker (.trik).
// Le fichier d'essai ci-dessous est inventé (aucune donnée de client). En plus, si les
// dossiers privés de l'utilisateur sont présents (C:\ProjetRGIE\exemples, jamais publiés),
// on vérifie qu'ils s'importent tous : ce test est simplement ignoré ailleurs.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { importerTrik, ErreurImport } from '../src/import/trik';
import { parcourir } from '../src/modele/arbre';
import type { Noeud } from '../src/modele/types';
import { disposer } from '../src/schema/disposition';

const ESSAI = `<?xml version="1.0"?>
<Document Version="1.5.88.0" Taal="fr" Stroomtype="3 x 400V + N ~ 50Hz">
  <RootNodes>
    <StartNode Id="s1">
      <Children>
        <Leiding Id="c0" GeleiderType="EXVB" GeleiderDoorsnede="10" AantalGeleiders="4" Beschermingsgeleider="Nee" Plaatsing="Ondergronds">
          <Children>
            <Teller Id="t1">
              <Children>
                <AutomatischeSchakelaar Id="d1" VerliesStroomsterkte="300" NominaleStroomsterkte="40" VerliesstroomschakelaarType="Type A">
                  <Children>
                    <Verdeelbord Id="v1">
                      <Children>
                        <AutomatischeSchakelaar Id="a1" NaamKring="Prises" NominaleStroomsterkte="20" Uitschakelcurve="C" Kortsluitstroom="4,5kA">
                          <Children>
                            <Leiding Id="c1" GeleiderType="XVB" GeleiderDoorsnede="2,5" AantalGeleiders="3" InBuis="Ja" Plaatsing="InWand">
                              <Children>
                                <Contactdoos Id="p1" Aantal="Twee" />
                                <Contactdoos Id="p2" HalfWaterdicht="Ja" Kinderbescherming="Nee" />
                                <Schakelaar Id="i1" Type="Wissel">
                                  <Children>
                                    <Lichtpunt Id="l1" Type="Spot" Aantal="3" />
                                  </Children>
                                </Schakelaar>
                              </Children>
                            </Leiding>
                          </Children>
                        </AutomatischeSchakelaar>
                        <AutomatischeSchakelaar Id="a2" VasteLetter="R" AantalPolen="Vierpolig" NominaleStroomsterkte="16" />
                        <Nota Id="n1" Tekst="Remarque" />
                        <Aardingsstrip Id="b1"><Children><Aarding Id="e1" /></Children></Aardingsstrip>
                      </Children>
                    </Verdeelbord>
                  </Children>
                </AutomatischeSchakelaar>
              </Children>
            </Teller>
          </Children>
        </Leiding>
      </Children>
    </StartNode>
    <StartNode Id="s2"><Children><ContactdoosCommunicatie Id="libre1" VasteLetter="RJ45" Tekst="" /><Nota Id="n2" Tekst="Rez-de-chaussée" TekstGrootte="5" /></Children></StartNode>
  </RootNodes>
  <Klant EAN="541448800000000001">
    <Adres><Straat>Rue de l'Essai</Straat><Nummer>1</Nummer><Postcode>4000</Postcode><Gemeente>Liège</Gemeente><Land>Belgique</Land></Adres>
    <Naam>Client inventé</Naam>
  </Klant>
  <Grondplan>
    <Pages>
      <GrondplanPage Id="g1">
        <Muren />
        <GrondplanElementen>
          <Muur Breedte="200"><P1 X="0" Y="0" /><P2 X="6000" Y="0" /></Muur>
          <Deur Type="LinksDraaiend" Gespiegeld="Ja"><P1 X="1000" Y="0" /><P2 X="1900" Y="0" /></Deur>
          <Raam><P1 X="3000" Y="0" /><P2 X="4200" Y="0" /></Raam>
          <Trap Breedte="900"><P1 X="500" Y="1000" /><P2 X="500" Y="3500" /></Trap>
          <Rechthoek Breedte="1400" Hoek="10" Hoogte="800"><Center X="3000" Y="2000" /></Rechthoek>
          <Vlak Breedte="3200" Hoek="0" Hoogte="1600" Transparantie="50"><Center X="4000" Y="3000" /><KleurAsInt>-8355712</KleurAsInt></Vlak>
        </GrondplanElementen>
        <GrondplanNodes>
          <GrondplanNode><NodeId>p1</NodeId><Position X="2000" Y="100" /><Rotation>1.57079637</Rotation><TekstPlaatsing>Rechts</TekstPlaatsing></GrondplanNode>
          <GrondplanNode><NodeId>libre1</NodeId><Position X="5000" Y="100" /><Rotation>0</Rotation></GrondplanNode>
          <GrondplanNode><NodeId>n2</NodeId><Position X="3000" Y="4000" /><Rotation>0</Rotation></GrondplanNode>
          <GrondplanNode><NodeId>disparu</NodeId><Position X="0" Y="0" /><Rotation>0</Rotation></GrondplanNode>
        </GrondplanNodes>
      </GrondplanPage>
    </Pages>
  </Grondplan>
</Document>`;

function trouverParId(racine: Noeud, id: string): Noeud | undefined {
  let res: Noeud | undefined;
  parcourir(racine, (n) => n.id === id && (res = n));
  return res;
}

describe('import Trikker', () => {
  const r = importerTrik(ESSAI);
  const s = r.document.schema;

  it('reprend l’arbre du schéma, avec les textes libres (Nota)', () => {
    const types: string[] = [];
    parcourir(s, (n) => types.push(n.type));
    expect(types).toEqual([
      'origine',
      'cable',
      'compteur',
      'differentiel',
      'tableau',
      'disjoncteur',
      'cable',
      'prise',
      'prise',
      'interrupteur',
      'point-lumineux',
      'disjoncteur',
      'texte-libre',
      'barrette-terre',
      'terre',
    ]);
    expect(r.elements).toBe(14);
  });

  it('convertit les propriétés et applique les valeurs par défaut de Trikker', () => {
    expect(trouverParId(s, 'c0')!.proprietes).toMatchObject({
      typeCable: 'EXVB',
      section: 10,
      nbConducteurs: 4,
      terre: false,
      pose: 'souterraine',
    });
    expect(trouverParId(s, 'd1')!.proprietes).toMatchObject({ sensibilite: 300, calibre: 40, typeDiff: 'A' });
    expect(trouverParId(s, 'a1')!.proprietes).toMatchObject({
      calibre: 20,
      courbe: 'C',
      pouvoirCoupure: 4.5,
      poles: 2,
      nomCircuit: 'Prises',
    });
    expect(trouverParId(s, 'a2')!.proprietes).toMatchObject({ poles: 4, lettreFixe: 'R', courbe: '' });
    expect(trouverParId(s, 'c1')!.proprietes).toMatchObject({ section: 2.5, conduit: true, pose: 'encastree' });
    expect(trouverParId(s, 'p1')!.proprietes).toMatchObject({ nombre: 2, terre: true, enfant: true });
    expect(trouverParId(s, 'p2')!.proprietes).toMatchObject({ semiEtanche: true, enfant: false });
    expect(trouverParId(s, 'i1')!.proprietes).toMatchObject({ type: 'va-et-vient' });
    expect(trouverParId(s, 'l1')!.proprietes).toMatchObject({ type: 'spot', nombre: 3 });
  });

  it('reprend les renseignements du dossier', () => {
    const i = r.document.infos;
    expect(i.client.nom).toBe('Client inventé');
    expect(i.client.adresse).toMatchObject({ rue: "Rue de l'Essai", commune: 'Liège' });
    expect(i.installation.ean).toBe('541448800000000001');
    expect(i.reseau.tension).toBe('3 × 400 V + N ~ 50 Hz');
  });

  it('reprend le plan de position : murs, portes, symboles placés, symboles libres et notes', () => {
    const { pages, libres } = r.document.plan;
    expect(pages).toHaveLength(1);
    const page = pages[0]!;
    expect(page.titre).toBe('Rez-de-chaussée');
    expect(page.elements.map((e) => e.type)).toEqual(['mur', 'porte', 'fenetre', 'escalier', 'rectangle', 'zone', 'texte']);
    expect(page.elements[0]).toMatchObject({ epaisseur: 200, p2: { x: 6000, y: 0 } });
    expect(page.elements[1]).toMatchObject({ sens: 'gauche', retournee: false });
    expect(page.elements[4]).toMatchObject({ largeur: 1400, hauteur: 800, angle: 10 });
    expect(page.elements[5]).toMatchObject({ couleur: '#808080', transparence: 50 });
    expect(page.elements[6]).toMatchObject({ texte: 'Rez-de-chaussée', taille: 2 });
    expect(libres).toEqual([
      expect.objectContaining({ id: 'libre1', type: 'prise-data', proprietes: expect.objectContaining({ texte: 'RJ45' }) }),
    ]);
    expect(page.symboles.map((x) => [x.noeudId, x.rotation, x.texte])).toEqual([
      ['p1', 90, 'droite'],
      ['libre1', 90, 'auto'],
    ]);
    // Prise et RJ45 murales : recollées sur la face du mur (épaisseur 200 mm), tournées vers la pièce.
    expect(page.symboles.map((x) => x.position.y)).toEqual([100, 100]);
    expect(r.avertissements.join(' ')).toContain('1 × symbole(s) du plan sans élément');
  });

  it('dessine le schéma importé', () => {
    const d = disposer(s);
    expect(d.etiquettes.filter((e) => e.role === 'lettre').map((e) => e.morceaux[0]!.texte)).toEqual(['A', 'R']);
  });

  it('refuse un fichier qui n’est pas un fichier Trikker', () => {
    expect(() => importerTrik('<html></html>')).toThrow(ErreurImport);
  });
});

// ----- Dossiers privés de l'utilisateur (seulement sur son ordinateur) -----

const DOSSIER_PRIVE = path.resolve(__dirname, '../../exemples');
const fichiersPrives = fs.existsSync(DOSSIER_PRIVE) ? fs.readdirSync(DOSSIER_PRIVE).filter((f) => f.endsWith('.trik')) : [];

describe.skipIf(fichiersPrives.length === 0)('import des dossiers réels (privés)', () => {
  it.each(fichiersPrives)('%s', (fichier) => {
    const r = importerTrik(fs.readFileSync(path.join(DOSSIER_PRIVE, fichier), 'utf8'));
    expect(r.elements).toBeGreaterThan(0);
    expect(r.avertissements.filter((a) => a.includes('inconnu'))).toEqual([]);
    const d = disposer(r.document.schema);
    expect(d.symboles.length).toBeGreaterThan(0);
    // Plan : au plus un symbole perdu (lié à un élément du schéma non repris).
    const plan = r.document.plan;
    expect(plan.pages.some((p) => p.elements.length > 0)).toBe(true);
    expect(r.avertissements.filter((a) => /sans élément/.test(a)).every((a) => a.startsWith('1 ×'))).toBe(true);
  });
});
