// Import des fichiers Eendraadschema (src/import/eds.ts), sur des contenus écrits ici.
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { convertirEds, estEds, importerEds, lireCable } from '../src/import/eds';
import { ErreurImport } from '../src/import/trik';
import type { Noeud } from '../src/modele/types';

type El = [number, number, Record<string, unknown>];
const fichier = (...elements: El[]) => ({
  length: elements.length,
  data: elements.map(([id, parent, props]) => ({ id, parent, indent: 0, collapsed: false, props })),
  active: elements.map(() => true),
  id: elements.map(([id]) => id),
});
/** Types de l'arbre, en texte : « tableau(differentiel(disjoncteur(cable(prise prise)))) ». */
const arbre = (n: Noeud): string => (n.enfants.length ? `${n.type}(${n.enfants.map(arbre).join(' ')})` : n.type);
const sous = (n: Noeud, type: string): Noeud => {
  const trouve = (x: Noeud): Noeud | undefined => (x.type === type ? x : x.enfants.map(trouve).find(Boolean));
  return trouve(n)!;
};

const maison = fichier(
  [
    1,
    0,
    {
      type: 'Aansluiting',
      bescherming: 'differentieel',
      amperage: '40',
      differentieel_delta_amperage: '300',
      type_differentieel: 'A',
      aantal_polen: '2',
      type_kabel_na_teller: '2x16',
    },
  ],
  [2, 1, { type: 'Bord', is_geaard: true }],
  [
    3,
    2,
    {
      type: 'Kring',
      bescherming: 'differentieel',
      amperage: '40',
      differentieel_delta_amperage: '30',
      type_differentieel: 'A',
      kabel_is_aanwezig: false,
    },
  ],
  [4, 3, { type: 'Bord' }],
  [
    5,
    4,
    {
      type: 'Kring',
      bescherming: 'automatisch',
      amperage: '20',
      curve_automaat: 'C',
      kortsluitvermogen: '3',
      type_kabel: 'XVB Cca 3G2,5',
      kabel_locatie: 'In wand',
      tekst: 'Séjour',
      naam: 'A',
      autoKringNaam: 'manueel',
      kabel_is_aanwezig: true,
    },
  ],
  [6, 5, { type: 'Contactdoos', is_geaard: true, is_kinderveilig: true, aantal: '2' }],
  [7, 5, { type: 'Contactdoos', is_geaard: true, is_kinderveilig: false, aantal: '1' }],
  [8, 7, { type: 'Wasmachine' }],
  [9, 4, { type: 'Kring', bescherming: 'automatisch', amperage: '16', type_kabel: 'XVB 3G1,5', kabel_is_aanwezig: true }],
  [10, 9, { type: 'Lichtcircuit', type_schakelaar: 'enkelpolig', aantal_schakelaars: '3', aantal_lichtpunten: '2' }],
  [11, 9, { type: 'Meerdere verbruikers' }],
  [12, 11, { type: 'Schakelaars', type_schakelaar: 'dubbelpolig', aantal_schakelaars: '1' }],
  [13, 11, { type: 'Lichtpunt', type_lamp: 'TL', aantal_buizen_indien_TL: '2', type_noodverlichting: 'Decentraal' }],
  [14, 9, { type: 'Drukknop', aantal: '2', aantal_knoppen_per_armatuur: '3' }],
  [15, 9, { type: 'Schakelaars', type_schakelaar: 'teleruptor' }],
  [16, 9, { type: 'Raketlanceerder' }],
);

describe('import Eendraadschema', () => {
  it('reconnaît les fichiers .eds', () => {
    expect(estEds('maison.eds')).toBe(true);
    expect(estEds('x', 'EDS0040000eJzt')).toBe(true);
    expect(estEds('x', 'TXT0040000{}')).toBe(true);
    expect(estEds('maison.trik', '<Document>')).toBe(false);
  });

  it('raccordement, coffret, différentiels, circuits, prises et appareil branché', () => {
    const { document: d, avertissements } = convertirEds(maison, 4);
    const tableau = sous(d.schema, 'tableau');
    expect(
      arbre(d.schema).startsWith(
        'origine(compteur(cable(tableau(barrette-terre(terre) differentiel(differentiel(disjoncteur(cable(prise prise(appareil)))',
      ),
    ).toBe(true);
    expect(sous(d.schema, 'cable').proprietes).toMatchObject({ nbConducteurs: 2, section: 16, terre: false });
    const [d300, d30] = [tableau.enfants[1]!, tableau.enfants[1]!.enfants[0]!];
    expect([d300.proprietes.sensibilite, d30.proprietes.sensibilite, d30.proprietes.typeDiff]).toEqual([300, 30, 'A']);
    const a = d30.enfants[0]!;
    expect(a.proprietes).toMatchObject({ calibre: 20, courbe: 'C', poles: '', pouvoirCoupure: 3, nomCircuit: 'Séjour', lettreFixe: 'A' });
    expect(a.enfants[0]!.proprietes).toMatchObject({
      typeCable: 'XVB',
      classeFeu: 'Cca',
      nbConducteurs: 3,
      terre: true,
      section: 2.5,
      pose: 'encastree',
    });
    const [p1, p2] = a.enfants[0]!.enfants;
    expect([p1!.proprietes.nombre, p1!.proprietes.enfant, p2!.proprietes.enfant]).toEqual([2, true, false]);
    expect(p2!.enfants[0]!.proprietes.type).toBe('lave-linge');
    expect(avertissements).toEqual(['1 × élément inconnu « Raketlanceerder », remplacé par un petit appareil « ? »']);
  });

  it('commandes : va-et-vient et permutateur, bipolaire, TL, boutons-poussoirs, télérupteur', () => {
    const b = sous(convertirEds(maison, 4).document.schema, 'disjoncteur');
    const eclairage = sous(convertirEds(maison, 4).document.schema, 'differentiel').enfants[0]!.enfants[1]!.enfants[0]!;
    expect(b.proprietes.calibre).toBe(20);
    const lignes = eclairage.enfants;
    expect(arbre(lignes[0]!)).toBe('interrupteur(interrupteur(interrupteur(point-lumineux(point-lumineux))))');
    expect([lignes[0]!, lignes[0]!.enfants[0]!, lignes[0]!.enfants[0]!.enfants[0]!].map((n) => n.proprietes.type)).toEqual([
      'va-et-vient',
      'permutateur',
      'va-et-vient',
    ]);
    expect(lignes[1]!.proprietes).toMatchObject({ type: 'simple', poles: 2 });
    expect(lignes[1]!.enfants[0]!.proprietes).toMatchObject({ type: 'tl', tubes: 2, secours: 'autonome' });
    expect(arbre(lignes[2]!)).toBe('bouton-poussoir(bouton-poussoir)');
    expect(lignes[2]!.proprietes.contacts).toBe(3);
    expect(lignes[3]!.proprietes.type).toBe('telerupteur');
  });

  it('fichier compressé (EDS) ou en clair (TXT) : même résultat', async () => {
    const json = JSON.stringify(maison);
    const compresse = await importerEds('EDS0040000' + deflateSync(Buffer.from(json)).toString('base64'));
    const clair = await importerEds('TXT0040000' + json);
    expect(arbre(compresse.document.schema)).toBe(arbre(clair.document.schema));
    expect(compresse.elements).toBeGreaterThan(20);
  });

  it('anciens fichiers (avant 2024) : propriétés numérotées, « Stopcontact »', () => {
    const cles = (type: string, valeurs: Record<number, unknown>) =>
      Array.from({ length: 27 }, (_, i) => ['k' + i, 'STRING', i === 0 ? type : (valeurs[i] ?? '')]);
    const ancien = {
      length: 2,
      data: [
        { id: 1, parent: 0, keys: cles('Kring', { 7: 'automatisch', 8: '20', 9: 'XVB 3G2,5', 12: true, 17: 'B' }) },
        { id: 2, parent: 1, keys: cles('Stopcontact', { 1: true, 2: true, 4: '3' }) },
      ],
      active: [true, true],
    };
    const s = convertirEds(ancien, 1).document.schema;
    expect(arbre(s)).toBe('origine(disjoncteur(cable(prise)))');
    expect(s.enfants[0]!.proprietes).toMatchObject({ calibre: 20, courbe: 'B' });
    expect(sous(s, 'prise').proprietes.nombre).toBe(3);
  });

  it('commande domotique et plan de situation signalés ; éléments effacés ignorés', () => {
    const f = fichier(
      [1, 0, { type: 'Kring', bescherming: 'automatisch', amperage: '16' }],
      [2, 1, { type: 'Domotica gestuurde verbruiker' }],
      [3, 2, { type: 'Lichtpunt' }],
      [4, 1, { type: 'Contactdoos' }],
    );
    f.active[3] = false;
    const r = convertirEds({ ...f, sitplanjson: { elements: [{}, {}] } }, 4);
    expect(arbre(r.document.schema)).toBe('origine(disjoncteur(point-lumineux))');
    expect(r.avertissements).toHaveLength(2);
    expect(r.avertissements[1]).toMatch(/^2 × /);
  });

  it('câbles : écritures courantes', () => {
    expect(lireCable('EXVB 4G10', {})).toMatchObject({ typeCable: 'EXVB', nbConducteurs: 4, terre: true, section: 10 });
    expect(lireCable('VOB 3x2.5 mm²', {})).toMatchObject({ typeCable: 'VOB', nbConducteurs: 3, terre: false, section: 2.5 });
    expect(lireCable('câble spécial', { kabel_locatie: 'Ondergronds' })).toMatchObject({ typeCable: 'câble spécial', pose: 'souterraine' });
  });

  it('fichiers illisibles : message clair', async () => {
    await expect(importerEds('EDS0040000pas-du-zlib')).rejects.toThrow(ErreurImport);
    await expect(importerEds('TXT0040000{pas du json')).rejects.toThrow(ErreurImport);
    expect(() => convertirEds({ rien: 1 }, 4)).toThrow(ErreurImport);
  });
});
