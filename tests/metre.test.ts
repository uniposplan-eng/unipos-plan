// Métré estimé (src/materiel/metre.ts et longueurs.ts) : un essai par demande de l'auteur du 10/12/2026.
import { describe, expect, it } from 'vitest';
import { repereTexte, type Placable } from '../src/plan/symboles-plan';
import { creerNoeud, infosVides, nouveauDocument } from '../src/modele/document';
import { pageVierge, planVide, type SymbolePlace } from '../src/modele/plan';
import { legende } from '../src/impression/pages';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { coffretsSansGoulotte, CATEGORIES_METRE, metreEstime, metreFinal, type LigneMetre } from '../src/materiel/metre';
import {
  coffretsNonPoses,
  echelleDuPlan,
  posesDuPlan,
  longueurEcrite,
  longueursDuPlan,
  manquantsSurLePlan,
} from '../src/materiel/longueurs';
import { metreDuDossier } from '../src/materiel/dossier';
import { mesurePiece, tailleDessinee } from '../src/plan/pieces';
import { lireTexte } from '../src/modele/fichier';
import { reglerLangueEssai } from '../src/langues';
import nl from '../src/langues/nl.json';

const dossier = (enfants: Noeud[], symboles: SymbolePlace[] = []): DocumentUnipos => {
  const plan = planVide();
  plan.pages[0]!.symboles = symboles;
  return { format: 'unipos-plan', versionFormat: 2, infos: infosVides(), schema: creerNoeud('origine', {}, enfants), plan };
};
const circuit = (...points: Noeud[]) =>
  creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20, courbe: 'C', poles: 2 }, [creerNoeud('cable', {}, points)])]);
const qte = (lignes: LigneMetre[], cle: string) => lignes.find((l) => l.cle === cle)?.quantite;
const pose = (noeudId: string, x: number, y: number): SymbolePlace => ({
  id: `s-${noeudId}-${x}`,
  noeudId,
  position: { x, y },
  rotation: 0,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});

describe('métré estimé', () => {
  it('prise double : 2 boîtiers et une plaque double', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise', { nombre: 2 }))]));
    expect(qte(l, 'prise:terre-enfant')).toBe(2);
    expect(qte(l, 'boitier-prise')).toBe(2);
    expect(qte(l, 'plaque:2')).toBe(1);
    expect(qte(l, 'plaque:1')).toBeUndefined();
  });

  it('points qui se touchent sur le plan : une seule plaque pour tous (interrupteur + prise = plaque double)', () => {
    const inter = creerNoeud('interrupteur');
    const prise = creerNoeud('prise');
    const l = metreEstime(dossier([circuit(inter, prise)], [pose(inter.id, 0, 0), pose(prise.id, 0, 80)]));
    // Prise et interrupteur ensemble : plaque verticale d'office (sa décision du 15/12/2026).
    expect(qte(l, 'plaque:2:v')).toBe(1);
    // Boîtiers des interrupteurs comptés à part de ceux des prises (souvent plus grands).
    expect(qte(l, 'boitier-prise')).toBe(1);
    expect(qte(l, 'boitier-commande')).toBe(1);
  });

  it('hermétique : prise et boîtier hermétiques, sans plaque ni boîtier d’encastrement', () => {
    const l = metreEstime(
      dossier([circuit(creerNoeud('prise', { semiEtanche: true }), creerNoeud('interrupteur', { semiEtanche: true }))]),
    );
    expect(l.find((x) => x.cle.startsWith('prise-herm'))?.quantite).toBe(1);
    expect(qte(l, 'boitier-herm:1:2')).toBe(2);
    expect(l.some((x) => x.cle.startsWith('plaque') || x.cle === 'boitier-prise' || x.cle === 'boitier-commande')).toBe(false);
    expect(l.find((x) => x.cle.startsWith('inter:'))!.designation).toMatch(/hermétique/);
  });

  it('éclairage : luminaires comptés, hermétique, avec détecteur, spots, applique', () => {
    const l = metreEstime(
      dossier([
        circuit(
          creerNoeud('point-lumineux', { nombre: 3 }),
          creerNoeud('point-lumineux', { semiEtanche: true, detecteur: true }),
          creerNoeud('point-lumineux', { type: 'spot', nombre: 4 }),
          creerNoeud('point-lumineux', { applique: true }),
        ),
      ]),
    );
    expect(l.find((x) => /Luminaire \(plafonnier\)$/.test(x.designation))?.quantite).toBe(3);
    expect(l.find((x) => /hermétique, avec détecteur/.test(x.designation))?.quantite).toBe(1);
    expect(l.find((x) => x.cle.startsWith('spot:'))?.quantite).toBe(4);
    // Pas de boîtier ni de boîte pour les luminaires, spots et appliques ; les bornes sont comptées en
    // boîtes dans les fournitures (15/12/2026), plus par luminaire.
    expect(l.some((x) => x.categorie === 'boitiers' || /^boite/.test(x.cle))).toBe(false);
    expect(qte(l, 'bornes')).toBeUndefined();
    expect(qte(l, 'fourniture:wago-3')).toBe(1);
  });

  it('cuisinière : boîte de jonction pour cuisinière dans son boîtier d’encastrement', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('appareil', { type: 'cuisiniere' }))]));
    expect(l.find((x) => x.cle === 'boite-cuisiniere')).toMatchObject({ quantite: 1, designation: 'Boîte de jonction pour cuisinière' });
    expect(qte(l, 'boitier-cuisiniere')).toBe(1);
    // Boîte de dérivation dessinée devant la cuisinière : c'est son boîtier, pas une boîte de plus.
    const avecBoite = metreEstime(
      dossier([
        circuit(
          creerNoeud('boite', { derivation: true }, [creerNoeud('appareil', { type: 'cuisiniere' })]),
          creerNoeud('boite', { derivation: true }),
        ),
      ]),
    );
    expect(qte(avecBoite, 'boite-derivation')).toBe(1);
    expect(qte(avecBoite, 'boite-cuisiniere')).toBe(1);
  });

  it('appareils en direct, à sa façon (17/12/2026)', () => {
    // Moteur derrière un interrupteur (volet) : raccordé dans le boîtier de l'interrupteur, rien en plus.
    // Moteur en direct : boîtier d'encastrement et obturateur encastré.
    // Extracteur (ventilateur hors cuisine) : raccordé directement, rien. Autre appareil : boîte de raccordement.
    const volet = creerNoeud('interrupteur', { type: 'double-allumage' }, [creerNoeud('moteur')]);
    const l = metreEstime(
      dossier([circuit(volet, creerNoeud('moteur'), creerNoeud('appareil', { type: 'ventilateur' }), creerNoeud('pompe'))]),
    );
    expect(qte(l, 'boitier-direct')).toBe(1);
    expect(qte(l, 'obturateur-encastre')).toBe(1);
    expect(l.filter((x) => x.cle.startsWith('raccordement:')).map((x) => x.cle)).toEqual(['raccordement:pompe:']);
    expect(qte(l, 'sortie-cable')).toBeUndefined();
  });

  it('hotte sur une prise, ou derrière une boîte de dérivation (20/12/2026)', () => {
    const hotte = () => creerNoeud('appareil', { type: 'ventilateur', texte: 'Hotte' });
    const surPrise = metreEstime(dossier([circuit(creerNoeud('prise', {}, [hotte()]))]));
    expect([qte(surPrise, 'boitier-prise'), qte(surPrise, 'plaque:1')]).toEqual([1, 1]);
    expect(surPrise.some((x) => x.cle === 'sortie-cable')).toBe(false);
    for (const enfant of [hotte(), creerNoeud('cable', {}, [hotte()])]) {
      const l = metreEstime(dossier([circuit(creerNoeud('boite', { derivation: true }, [enfant]))]));
      expect([qte(l, 'sortie-cable'), qte(l, 'boitier-sortie-cable'), qte(l, 'plaque:1')]).toEqual([1, 1, 1]);
      expect(l.some((x) => x.cle === 'boite-derivation' || x.cle === 'boite')).toBe(false);
    }
  });

  it('cuisinière derrière une boîte : son boîtier et sa boîte de jonction, sans plaque (20/12/2026)', () => {
    const cuisiniere = () => creerNoeud('appareil', { type: 'cuisiniere' });
    for (const enfant of [cuisiniere(), creerNoeud('cable', {}, [cuisiniere()])]) {
      const l = metreEstime(dossier([circuit(creerNoeud('boite', { derivation: true }, [enfant]))]));
      expect([qte(l, 'boite-cuisiniere'), qte(l, 'boitier-cuisiniere')]).toEqual([1, 1]);
      expect(l.some((x) => x.cle === 'boite-derivation' || x.cle.startsWith('plaque'))).toBe(false);
    }
  });

  it('moteur de volet sans interrupteur derrière une boîte : boîtier, obturateur, plaque simple (20/12/2026)', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('boite', { derivation: true }, [creerNoeud('moteur')]))]));
    expect([qte(l, 'boitier-direct'), qte(l, 'obturateur-encastre'), qte(l, 'plaque:1')]).toEqual([1, 1, 1]);
    expect(l.some((x) => x.cle === 'boite-derivation')).toBe(false);
    // Avec un interrupteur avant la boîte : la boîte reste une boîte de dérivation, rien de plus.
    const boite = creerNoeud('boite', { derivation: true }, [creerNoeud('moteur')]);
    const i = metreEstime(dossier([circuit(creerNoeud('interrupteur', { volets: true }, [boite]))]));
    expect(qte(i, 'boite-derivation')).toBe(1);
    expect(i.some((x) => x.cle === 'obturateur-encastre')).toBe(false);
  });

  it('hotte en direct : sortie de câble, d’après la pièce ou son nom', () => {
    const hotte = creerNoeud('appareil', { type: 'ventilateur' });
    const nommee = creerNoeud('appareil', { type: 'ventilateur', texte: 'Hotte' });
    const tableau = circuit(hotte, nommee);
    const d = dossier([tableau], [pose(tableau.id, 0, 0), pose(hotte.id, 1000, 1000), pose(nommee.id, 5000, 5000)]);
    const mur = (id: string, x1: number, y1: number, x2: number, y2: number) =>
      ({ id, type: 'mur', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, epaisseur: 100, fleche: 0 }) as never;
    d.plan.pages[0]!.elements = [
      mur('a', -50, -50, 2050, -50),
      mur('b', 2050, -50, 2050, 3050),
      mur('c', 2050, 3050, -50, 3050),
      mur('d', -50, 3050, -50, -50),
      { id: 't', type: 'texte', position: { x: 1000, y: 500 }, texte: 'Cuisine', taille: 2, angle: 0 } as never,
    ];
    const l = metreEstime(d);
    expect(qte(l, 'sortie-cable')).toBe(2);
    expect(qte(l, 'boitier-sortie-cable')).toBe(2);
    // Sans la pièce « Cuisine », seule la hotte nommée garde sa sortie de câble.
    d.plan.pages[0]!.elements.pop();
    expect(qte(metreEstime(d), 'sortie-cable')).toBe(1);
  });

  it('interrupteur permutateur : « (inverseur) »', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('interrupteur', { type: 'permutateur' }))]));
    expect(l.find((x) => x.cle.startsWith('inter:'))!.designation).toBe('Interrupteur permutateur (inverseur)');
  });

  it('câble du réseau avant le compteur : pas compté ; pontages H07V-K à la section du câble d’alimentation', () => {
    const tableau = creerNoeud('tableau', {}, [
      creerNoeud('differentiel', { poles: 2 }, [creerNoeud('disjoncteur', { poles: 2 })]),
      creerNoeud('differentiel', { poles: 4 }, [creerNoeud('disjoncteur', { poles: 2 })]),
    ]);
    const d = dossier([
      creerNoeud('cable', {}, [
        creerNoeud('compteur', {}, [creerNoeud('cable', { typeCable: 'XVB', section: 16, nbConducteurs: 4, longueur: 3 }, [tableau])]),
      ]),
    ]);
    const l = metreEstime(d);
    expect(l.filter((x) => x.categorie === 'cables')).toEqual([]);
    expect(l.find((x) => x.cle === 'pontage:16')).toMatchObject({
      designation: 'Fil de pontage H07V-K (VOBST)',
      quantite: 5,
      unite: 'm',
    });
    // Section à déterminer par l'installateur (15/12/2026), celle de la colonne pour repère.
    expect(l.find((x) => x.cle === 'pontage:16')!.note).toContain('section à déterminer par l’installateur (colonne en 16 mm²)');
  });

  it('appareil branché sur une prise : seule la prise est comptée', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise', {}, [creerNoeud('appareil', { type: 'four' })]))]));
    expect(l.some((x) => x.categorie === 'appareils')).toBe(false);
  });

  it('sonnette, bouton de sonnette, transformateur et parlophone', () => {
    const l = metreEstime(
      dossier([
        circuit(creerNoeud('transformateur', {}, [creerNoeud('bouton-poussoir', {}, [creerNoeud('source-sonore', { type: 'sonnette' })])])),
        circuit(creerNoeud('parlophone', { type: 'moniteur' })),
      ]),
    );
    expect(l.find((x) => x.categorie === 'sonnerie' && /Bouton de sonnette/.test(x.designation))?.quantite).toBe(1);
    expect(qte(l, 'sonore:sonnette')).toBe(1);
    expect(qte(l, 'transfo')).toBe(1);
    expect(qte(l, 'parlophone:moniteur')).toBe(1);
  });

  it('goulotte du coffret : demandée, comptée du sol au plafond seulement si elle est choisie (20/12/2026)', () => {
    const coffret = (goulotte?: string) => {
      const c = circuit(creerNoeud('prise'));
      return dossier([goulotte === undefined ? c : { ...c, proprietes: { ...c.proprietes, goulotte } }]);
    };
    expect(coffretsSansGoulotte(coffret())).toHaveLength(1);
    expect(metreEstime(coffret()).some((x) => x.categorie === 'goulottes')).toBe(false);
    expect(qte(metreEstime(coffret('normale')), 'goulotte-coffret:normale')).toBe(2.5);
    expect(qte(metreEstime(coffret('profonde'), { hauteurPlafond: 3 }), 'goulotte-coffret:profonde')).toBe(3);
    expect(coffretsSansGoulotte(coffret('sans'))).toEqual([]);
    expect(metreEstime(coffret('sans')).some((x) => x.categorie === 'goulottes')).toBe(false);
  });

  it('pont de colonne : ligne vide sans longueur connue, longueur tapée sinon', () => {
    const sans = metreEstime(dossier([creerNoeud('compteur', {}, [creerNoeud('cable', { typeCable: 'XVB', section: 10 }, [circuit()])])]));
    expect(sans.find((x) => x.cle === 'pont-colonne')).toMatchObject({ quantite: null, unite: 'm' });
    const avec = metreEstime(dossier([creerNoeud('compteur', {}, [creerNoeud('cable', { longueur: 7 }, [circuit()])])]));
    expect(qte(avec, 'pont-colonne')).toBe(7);
    // Toujours quatre conducteurs, même si un ancien schéma en dessine deux (20/12/2026).
    const deux = creerNoeud('cable', { typeCable: 'XVB', classeFeu: 'Cca', section: 10, nbConducteurs: 2, terre: false }, [circuit()]);
    expect(metreEstime(dossier([creerNoeud('compteur', {}, [deux])])).find((x) => x.cle === 'pont-colonne')).toMatchObject({
      designation: 'Pont de colonne (compteur → coffret) : XVB Cca 4×10',
      note: 'toujours quatre conducteurs : le schéma en indique 2',
    });
  });

  it('conducteur de terre : d’après le plan quand le coffret et la prise de terre y sont posés (14/12/2026)', () => {
    const d = nouveauDocument();
    const id = (type: string) => {
      let r = '';
      const voir = (n: Noeud) => {
        if (n.type === type && !r) r = n.id;
        n.enfants.forEach(voir);
      };
      voir(d.schema);
      return r;
    };
    const ligne = () =>
      metreEstime(d, { margeCables: 0 }, longueursDuPlan(d, { margeCables: 0 })).find((x) => x.cle === 'conducteur-terre');
    expect(ligne()).toMatchObject({ quantite: null, unite: 'm' });
    const poser = (noeudId: string, x: number, y: number) =>
      d.plan.pages[0]!.symboles.push({ id: 's' + noeudId, noeudId, position: { x, y } } as SymbolePlace);
    poser(id('terre'), 9000, 3000);
    expect(ligne()?.quantite).toBeNull(); // coffret pas posé : rien à mesurer
    poser(id('tableau'), 4000, 3000);
    expect(longueursDuPlan(d).get(id('terre'))).toBe(6.5); // 5 m le long des murs + 1,5 m du coffret au sol
    expect(ligne()).toMatchObject({ unite: 'm', estime: true });
    expect(ligne()!.quantite).toBeGreaterThanOrEqual(6.5);
  });

  it('terre comme il la pose : piquets pontés, puis un fil séparé par liaison équipotentielle (14/12/2026)', () => {
    const d = nouveauDocument();
    d.plan.pages.push(pageVierge('Étage'));
    const id = (type: string) => {
      let r = '';
      const voir = (n: Noeud) => {
        if (n.type === type && !r) r = n.id;
        n.enfants.forEach(voir);
      };
      voir(d.schema);
      return r;
    };
    const poser = (noeudId: string, x: number, y: number, page = 0) =>
      d.plan.pages[page]!.symboles.push({ id: 's' + noeudId, noeudId, position: { x, y } } as SymbolePlace);
    const libre = (type: string, proprietes: Record<string, unknown>, x: number, y: number, page = 0) => {
      const n = creerNoeud(type, proprietes);
      d.plan.libres.push(n);
      poser(n.id, x, y, page);
      return n;
    };
    const r = { margeCables: 0 };
    const ligne = (doc: DocumentUnipos, cle: string) => metreEstime(doc, r, longueursDuPlan(doc, r)).find((x) => x.cle === cle);
    poser(id('terre'), 9000, 3000);
    const piquet = libre('terre', {}, 9000, 6000);
    const eau = libre('liaison-equipotentielle', { element: 'eau' }, 4000, 1000);
    const gaz = libre('liaison-equipotentielle', { element: 'gaz' }, 8000, 3000);
    const escalier = libre('liaison-equipotentielle', { element: 'autre', autre: 'Escalier' }, 4000, 3000, 1);
    // Coffret pas posé : lignes vides, à compléter ; un collier équipotentiel par liaison quand même.
    expect(ligne(d, 'equipotentielles')).toMatchObject({ quantite: null, unite: 'm' });
    expect(ligne(d, 'colliers-equipotentiels')).toMatchObject({ quantite: 3, unite: 'piece', categorie: 'terre' });
    expect(ligne(d, 'conducteur-terre')?.quantite).toBeNull();
    poser(id('tableau'), 4000, 3000);
    const L = longueursDuPlan(d, r);
    // Coffret → piquet le plus proche (5 m) → second piquet (3 m), plus 1,5 m de descente du coffret.
    expect(L.get(id('terre'))).toBe(9.5);
    expect(L.has(piquet.id)).toBe(false);
    // Une liaison : 2 m ; l'autre : 4 m ; plus 0,5 m (coffret à 1,5 m, liaison à 1 m).
    expect(L.get(eau.id)).toBe(2.5);
    expect(L.get(gaz.id)).toBe(4.5);
    // À l'étage, juste au-dessus du coffret : un étage (2,5 + 0,3 m) plus 0,5 m.
    expect(L.get(escalier.id)).toBe(3.3);
    expect(ligne(d, 'equipotentielles')).toMatchObject({ unite: 'm', estime: true, categorie: 'terre' });
    expect(ligne(d, 'equipotentielles')!.quantite).toBeGreaterThanOrEqual(10.3);
    expect(ligne(d, 'conducteur-terre')!.designation).toContain('16 mm²');
    // Le piquet posé en plus est à part de la prise de terre du schéma (15/12/2026).
    expect(ligne(d, 'prise-terre')!.quantite).toBe(1);
    expect(ligne(d, 'piquets-terre')).toMatchObject({ quantite: 1, categorie: 'terre' });
    // Deux liaisons à l'eau (deux tuyaux) : deux fils et deux colliers, jamais réunis (sa demande du 14/12/2026).
    const eau2 = libre('liaison-equipotentielle', { element: 'eau' }, 4000, 5000);
    expect(longueursDuPlan(d, r).get(eau2.id)).toBe(2.5);
    expect(longueursDuPlan(d, r).get(eau.id)).toBe(2.5);
    // 2,5 + 2,5 + 4,5 + 3,3 m, arrondi au-dessus.
    expect(ligne(d, 'equipotentielles')!.quantite!).toBeGreaterThanOrEqual(12.8);
    expect(ligne(d, 'colliers-equipotentiels')!.quantite).toBe(4);
    d.plan.libres.splice(d.plan.libres.indexOf(eau2), 1);
    d.plan.pages[0]!.symboles = d.plan.pages[0]!.symboles.filter((x) => x.noeudId !== eau2.id);
    // Gardé à la réouverture du dossier.
    const relu = lireTexte(JSON.stringify(d)).document;
    expect(longueursDuPlan(relu, r).get(escalier.id)).toBe(3.3);
    expect(relu.plan.libres.find((n) => n.id === escalier.id)?.proprietes).toMatchObject({ element: 'autre', autre: 'Escalier' });
    // Définie dans la légende (pas dans le tableau 2.23 : RGIE 3.1.2.1).
    const entrees = legende(
      d.schema,
      d.plan.libres.filter((n) => n.type === 'liaison-equipotentielle'),
    );
    const liaisons = entrees.filter((e) => e.nom === 'Liaison équipotentielle');
    // Un seul dessin (terre dans un rond) : le nom de l'élément relié est écrit sur le plan comme un repère.
    expect(liaisons.length).toBe(1);
    expect(liaisons.every((e) => !e.rgie)).toBe(true);
    expect(liaisons[0]!.dessin).not.toContain('Escalier');
    const repere = (n: Noeud) => repereTexte({ libre: true, noeud: n } as Placable, { lettrer: true, numeroter: true });
    expect(repere(escalier)).toBe('Escalier');
    expect(repere(eau)).toBe('Eau');
    // Un « / » couperait le repère en deux lignes.
    expect(repere(creerNoeud('liaison-equipotentielle', { element: 'autre', autre: 'Eau/Gaz' }))).toBe('Eau-Gaz');

    // Couteau de terre posé hors du coffret, 2 m sous lui (14/12/2026) : tout part du couteau (à 1 m).
    const couteau = libre('couteau-terre', {}, 4000, 5000);
    const C = longueursDuPlan(d, r);
    // 1 m de descente + couteau → coffret (2 m + 0,5 m de hauteur) + piquets (6 m puis 3 m).
    expect(C.get(id('terre'))).toBe(12.5);
    // Liaisons depuis le couteau : eau 4 m, gaz 4 + 2 m.
    expect(C.get(eau.id)).toBe(4);
    expect(C.get(gaz.id)).toBe(6);
    // Le sectionneur n'est compté qu'une fois (barrette de terre du schéma).
    expect(metreEstime(d, r, C).filter((l) => l.designation.includes('outeau'))).toEqual([]);
    expect(ligne(d, 'barrette')!.quantite).toBe(1);
    expect(ligne(d, 'conducteur-terre')!.designation).toContain('sectionneur de terre → coffret');
    // Défini dans la légende avec le symbole du RGIE (sectionneur de terre).
    expect(legende(d.schema, [couteau]).some((e) => e.rgie)).toBe(true);
    // Coffret retiré du plan : du couteau au coffret inconnu, mais les liaisons partent toujours du couteau.
    d.plan.pages[0]!.symboles = d.plan.pages[0]!.symboles.filter((x) => x.noeudId !== id('tableau'));
    expect(longueursDuPlan(d, r).has(id('terre'))).toBe(false);
    expect(longueursDuPlan(d, r).get(eau.id)).toBe(4);
  });

  it('rappel du Matériel : ce qui manque sur le plan pour mesurer les câbles (14/12/2026)', () => {
    const d = nouveauDocument();
    const id = (type: string) => {
      let r = '';
      const voir = (n: Noeud) => {
        if (n.type === type && !r) r = n.id;
        n.enfants.forEach(voir);
      };
      voir(d.schema);
      return r;
    };
    const poser = (noeudId: string) =>
      d.plan.pages[0]!.symboles.push({ id: 's' + noeudId, noeudId, position: { x: 0, y: 0 } } as SymbolePlace);
    expect(manquantsSurLePlan(d)).toEqual(['compteur', 'coffret', 'terre', 'equipotentielles']);
    poser(id('compteur'));
    poser(id('tableau'));
    // Un piquet libre suffit pour la terre.
    const piquet = creerNoeud('terre');
    d.plan.libres.push(piquet);
    poser(piquet.id);
    expect(manquantsSurLePlan(d)).toEqual(['equipotentielles']);
    // Coffret du schéma retiré du plan, mais un « Tableau de distribution » libre posé : il compte.
    d.plan.pages[0]!.symboles = d.plan.pages[0]!.symboles.filter((x) => x.noeudId !== id('tableau'));
    expect(manquantsSurLePlan(d)).toEqual(['coffret', 'equipotentielles']);
    const coffretLibre = creerNoeud('tableau');
    d.plan.libres.push(coffretLibre);
    poser(coffretLibre.id);
    expect(manquantsSurLePlan(d)).toEqual(['equipotentielles']);
    const eau = creerNoeud('liaison-equipotentielle', { element: 'eau' });
    d.plan.libres.push(eau);
    poser(eau.id);
    expect(manquantsSurLePlan(d)).toEqual([]);
  });

  it('tube rigide apparent : manchons, bouchons et attaches selon la longueur, jamais de coude', () => {
    const l = metreEstime(
      dossier([
        creerNoeud('tableau', {}, [
          creerNoeud('disjoncteur', {}, [
            creerNoeud('cable', { pose: 'apparente', conduit: true, section: 2.5, nbConducteurs: 3, longueur: 10 }, [creerNoeud('prise')]),
          ]),
        ]),
      ]),
    );
    expect(qte(l, 'tube-rigide:20')).toBe(10);
    expect(qte(l, 'manchon:20')).toBe(3); // barres de 2,50 m : 4 barres, 3 raccords
    expect(qte(l, 'attache-tube:20')).toBe(20); // une attache tous les 50 cm
    expect(qte(l, 'bouchon:20')).toBe(3); // deux embouts, plus 15 % (17/12/2026)
    expect(l.some((x) => x.cle.startsWith('coude'))).toBe(false);
  });

  it('tout câble apparent en tube PVC rigide (XVB compris), gaine enterrée jamais comptée', () => {
    const l = metreEstime(
      dossier([
        creerNoeud('tableau', {}, [
          creerNoeud('disjoncteur', {}, [
            creerNoeud('cable', { pose: 'apparente', typeCable: 'XVB', section: 2.5, nbConducteurs: 3, longueur: 10 }, [
              creerNoeud('prise'),
            ]),
            creerNoeud('cable', { pose: 'souterraine', typeCable: 'VOB', section: 2.5, nbConducteurs: 3, longueur: 10 }, [
              creerNoeud('prise'),
            ]),
          ]),
        ]),
      ]),
    );
    expect(qte(l, 'tube-rigide:20')).toBe(10);
    expect(qte(l, 'attache-tube:20')).toBe(20);
    expect(l.some((x) => x.cle === 'attache-cable' || x.cle.startsWith('gaine-enterree') || x.cle.startsWith('tube-flexible'))).toBe(false);
  });

  it('coffret : rangées d’après la largeur des appareils et la réserve', () => {
    const disj = () => creerNoeud('disjoncteur', { poles: 2 });
    const huit = creerNoeud('tableau', {}, [creerNoeud('differentiel', { poles: 2 }, Array.from({ length: 8 }, disj))]);
    const coffret = (r = {}) => metreEstime(dossier([huit]), r).find((l) => l.cle === `coffret:${huit.id}`)?.designation;
    expect(coffret()).toBe('Coffret de 2 rangée(s) de 18 modules'); // 18 modules + 20 % > 18 : 2 rangées
    expect(coffret({ modulesParRangee: 24 })).toBe('Coffret de 1 rangée(s) de 24 modules');
  });

  it('coffret : une quantité tapée reste quand le nombre de rangées change', () => {
    const tableau = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { poles: 2 })]);
    const d = dossier([tableau]);
    const metre = { quantites: { [`coffret:${tableau.id}`]: 2 } };
    const avant = metreFinal(metreEstime(d), metre).lignes.find((l) => l.cle.startsWith('coffret:'))!;
    tableau.enfants.push(...Array.from({ length: 12 }, () => creerNoeud('disjoncteur', { poles: 2 })));
    const apres = metreFinal(metreEstime(d), metre).lignes.find((l) => l.cle.startsWith('coffret:'))!;
    expect(apres.designation).not.toBe(avant.designation);
    expect(apres).toMatchObject({ quantite: 2, main: true });
  });

  it('réglages à 0 ou absurdes : aucune division par zéro, aucune quantité infinie', () => {
    const d = dossier([
      creerNoeud('tableau', {}, [
        creerNoeud('disjoncteur', {}, [creerNoeud('cable', { pose: 'apparente', conduit: true, longueur: 10 }, [creerNoeud('prise')])]),
        creerNoeud('disjoncteur', {}, [creerNoeud('cable', { pose: 'apparente', longueur: 10 }, [creerNoeud('point-lumineux')])]),
      ]),
    ]);
    for (const r of [
      { modulesParRangee: 0, longueurTube: 0, ecartAttaches: 0, hauteurPlafond: 0, bornesParBoite: 0 },
      { modulesParRangee: -3, longueurTube: Number.NaN, ecartAttaches: 1e9, margeCables: 1e9 },
    ]) {
      const l = metreEstime(d, r, longueursDuPlan(d, r));
      expect(
        l.every((x) => x.quantite === null || (Number.isFinite(x.quantite) && x.quantite < 1e6)),
        JSON.stringify(r),
      ).toBe(true);
      expect(l.every((x) => !/Infinity|NaN/.test(x.designation + (x.note ?? '')))).toBe(true);
    }
  });

  it('câble : longueur d’après le plan, avec la marge ; longueur tapée gardée ; sans plan, vide', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    const cable = tableau.enfants[0]!.enfants[0]!;
    const d = dossier([tableau], [pose(tableau.id, 0, 0), pose(prise.id, 4000, 3000)]);
    const longueurs = longueursDuPlan(d);
    // 1 m du coffret au plafond, 7 m en équerre, 2,2 m de descente vers la prise.
    expect(longueurs.get(cable.id)).toBeCloseTo(10.2);
    const l = metreEstime(d, {}, longueurs);
    expect(l.find((x) => x.categorie === 'cables')).toMatchObject({ quantite: 15, estime: true }); // + 15 % = 11,7 m, arrondi au-dessus par 5 m
    cable.proprietes.longueur = 25;
    expect(metreEstime(d, {}, longueurs).find((x) => x.categorie === 'cables')?.quantite).toBe(25);
    delete cable.proprietes.longueur;
    expect(metreEstime(d).find((x) => x.categorie === 'cables')?.quantite).toBeNull();
  });

  it('toujours plus gros : seule la part estimée est arrondie au-dessus ; une longueur tapée reste exacte', () => {
    const p1 = creerNoeud('prise');
    const p2 = creerNoeud('prise');
    const tableau = creerNoeud('tableau', {}, [
      creerNoeud('disjoncteur', {}, [creerNoeud('cable', { typeCable: 'XVB', section: 2.5, nbConducteurs: 3, longueur: 12.3 }, [p1])]),
      creerNoeud('disjoncteur', {}, [creerNoeud('cable', { typeCable: 'XVB', section: 2.5, nbConducteurs: 3 }, [p2])]),
    ]);
    const d = dossier([tableau], [pose(tableau.id, 0, 0), pose(p2.id, 4000, 3000)]);
    const cable = (r = {}) => metreEstime(d, r, longueursDuPlan(d, r)).find((x) => x.categorie === 'cables')?.quantite;
    expect(cable()).toBeCloseTo(12.3 + 15); // 12,3 tapés + 11,7 estimés arrondis à 15
    expect(cable({ arrondiMetres: 1 })).toBeCloseTo(12.3 + 12);
    // Tube rigide : barres entières.
    const tube = creerNoeud('cable', { pose: 'apparente', conduit: true, section: 2.5, nbConducteurs: 3, longueur: 7 }, [
      creerNoeud('prise'),
    ]);
    const l = metreEstime(dossier([creerNoeud('tableau', {}, [creerNoeud('disjoncteur', {}, [tube])])]));
    expect(qte(l, 'tube-rigide:20')).toBe(7.5);
  });

  it('chemin des câbles dans un vrai dossier : alimentation par la porte, prises le long du mur, enterré, pièce sans porte', () => {
    // Deux pièces de 6 m sur 4 m, une porte entre elles ; un local fermé à droite, sans porte.
    const mur = (id: string, x1: number, y1: number, x2: number, y2: number) =>
      ({ id, type: 'mur', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, epaisseur: 100, fleche: 0 }) as const;
    const prises = [creerNoeud('prise'), creerNoeud('prise'), creerNoeud('prise')];
    const cave = creerNoeud('prise');
    const jardin = creerNoeud('prise');
    const cable = (type: string, enfants: Noeud[], q = {}) =>
      creerNoeud('cable', { typeCable: type, section: 2.5, nbConducteurs: 3, ...q }, enfants);
    const suite = { ...prises[0]!, enfants: [{ ...prises[1]!, enfants: [prises[2]!] }] };
    const c1 = cable('XVB', [suite]);
    const c2 = cable('XGB', [cave]);
    const c3 = cable('EXVB', [jardin], { pose: 'souterraine' });
    const tableau = creerNoeud(
      'tableau',
      {},
      [c1, c2, c3].map((c) => creerNoeud('disjoncteur', {}, [c])),
    );
    const d = dossier(
      [tableau],
      [
        pose(tableau.id, 1000, 2000),
        // Son exemple : un mur de 6 m, trois prises tous les 2 m, dans la pièce d'à côté.
        pose(prises[0]!.id, 7000, 50),
        pose(prises[1]!.id, 9000, 50),
        pose(prises[2]!.id, 11000, 50),
        pose(cave.id, 14000, 2000),
        pose(jardin.id, 1000, 9000),
      ],
    );
    d.plan.pages[0]!.elements = [
      mur('a', 0, 0, 16000, 0),
      mur('b', 16000, 0, 16000, 4000),
      mur('c', 16000, 4000, 0, 4000),
      mur('d', 0, 4000, 0, 0),
      mur('e', 6000, 0, 6000, 4000),
      mur('f', 12000, 0, 12000, 4000),
      {
        id: 'p',
        type: 'porte',
        p1: { x: 6000, y: 2500 },
        p2: { x: 6000, y: 3500 },
        epaisseur: 100,
        modele: 'pivotante',
        sens: 'droite',
        retournee: false,
      },
    ];
    const l = longueursDuPlan(d);
    // Montée du coffret 1 m ; jusqu'au bord de la porte et retour ; descentes 2,2 m, cinq fois.
    const alimentation = Math.hypot(5, 0.5) + Math.hypot(1, 2.45);
    expect(l.get(c1.id)! - (1 + alimentation + 5 * 2.2)).toBeGreaterThan(4.1);
    expect(l.get(c1.id)! - (1 + alimentation + 5 * 2.2)).toBeLessThan(4.4);
    // Prises d'un même mur : pareil le long des murs, seule l'alimentation s'allonge.
    d.metre = { choix: { cheminCables: 'murs' } };
    expect(longueursDuPlan(d).get(c1.id)!).toBeGreaterThan(l.get(c1.id)! + 2);
    d.metre = {};
    // Enterré : 7 m tout droit, à travers tout.
    expect(l.get(c3.id)).toBeCloseTo(1 + 7 + 2.2, 1);
    // Local sans porte : 13 m à angle droit, dit sur sa ligne et en tête de la liste.
    expect(l.get(c2.id)).toBeCloseTo(1 + 13 + 2.2, 1);
    const { lignes, angleDroit } = metreDuDossier(d);
    expect(angleDroit).toEqual({ murs: 0, porte: 1 });
    const cables = lignes.filter((x) => x.categorie === 'cables');
    expect(cables.find((x) => x.designation.includes('XGB'))?.note).toContain('aucune porte');
    expect(cables.find((x) => x.designation.includes(' XVB'))?.note ?? '').not.toContain('porte');
  });

  it('plan dessiné sans mesures : distances mises à l’échelle de la surface donnée (ou des pièces)', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    const cable = tableau.enfants[0]!.enfants[0]!;
    // Maison dessinée 10 m × 10 m (100 m²) avec des murs ; le coffret et la prise à 7 m l’un de l’autre.
    const d = dossier([tableau], [pose(tableau.id, 0, 0), pose(prise.id, 4000, 3000)]);
    d.plan.pages[0]!.elements = [
      { id: 'm1', type: 'mur', p1: { x: -1000, y: -1000 }, p2: { x: 9000, y: -1000 }, epaisseur: 200, fleche: 0 },
      { id: 'm2', type: 'mur', p1: { x: 9000, y: -1000 }, p2: { x: 9000, y: 9000 }, epaisseur: 200, fleche: 0 },
    ];
    expect(echelleDuPlan(d, undefined).facteur).toBe(1);
    expect(echelleDuPlan(d, { mode: 'surface', surface: 400 })).toMatchObject({ facteur: 2, dessinee: 100, donnee: 400 });
    const pieces = {
      mode: 'pieces' as const,
      pieces: [
        { id: 'a', nom: 'Salon', longueur: 10, largeur: 20 },
        { id: 'b', nom: 'Cuisine', longueur: 10, largeur: 20 },
      ],
    };
    expect(echelleDuPlan(d, pieces).facteur).toBe(2);
    // 1 m de montée + 7 m × 2 + 2,2 m de descente (deux murs seulement, aucune pièce fermée : à angle droit).
    expect(longueursDuPlan(d, {}, 2).get(cable.id)).toBeCloseTo(17.2);
    d.metre = { dimensions: { mode: 'surface', surface: 400 } };
    expect(metreDuDossier(d).lignes.find((x) => x.categorie === 'cables')?.quantite).toBe(20); // 17,2 + 15 % = 19,8 → 20
    // Gardé dans le dossier.
    expect(lireTexte(JSON.stringify({ ...d, metre: { dimensions: pieces } })).document.metre?.dimensions).toEqual(pieces);
  });

  it('maison normale sans mesure, et cotes à valeur fixe qui donnent la vraie échelle de leur étage', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    const cable = tableau.enfants[0]!.enfants[0]!;
    // Étage dessiné 10 m × 10 m (100 m²) ; maison normale : 75 m² par étage d’office.
    const d = dossier([tableau], [pose(tableau.id, 0, 0), pose(prise.id, 4000, 3000)]);
    d.plan.pages[0]!.elements = [
      { id: 'm1', type: 'mur', p1: { x: -1000, y: -1000 }, p2: { x: 9000, y: -1000 }, epaisseur: 200, fleche: 0 },
      { id: 'm2', type: 'mur', p1: { x: 9000, y: -1000 }, p2: { x: 9000, y: 9000 }, epaisseur: 200, fleche: 0 },
    ];
    expect(echelleDuPlan(d, { mode: 'normale' }).parPage[0]).toBeCloseTo(Math.sqrt(0.75));
    expect(echelleDuPlan(d, { mode: 'normale' }, { surfaceEtageNormal: 400 }).parPage[0]).toBeCloseTo(2);
    // Une cote de 5 m dessinée sur 2,5 m : échelle 2, quel que soit le choix.
    const cote = (valeurFixe: string, unite: 'mm' | 'cm' | 'm' = 'm') => ({
      id: 'c1',
      type: 'cote' as const,
      p1: { x: 0, y: 0 },
      p2: { x: 2500, y: 0 },
      decalage: 500,
      unite,
      avecUnite: true,
      valeurFixe,
    });
    d.plan.pages[0]!.elements.push(cote('5,00'));
    for (const dim of [undefined, { mode: 'normale' as const }, { mode: 'surface' as const, surface: 400 }])
      expect(echelleDuPlan(d, dim)).toMatchObject({ parPage: [2], pagesCotees: 1 });
    d.metre = { dimensions: { mode: 'normale' } };
    expect(metreDuDossier(d).lignes.find((x) => x.categorie === 'cables')?.quantite).toBe(20); // comme 400 m²
    expect(longueursDuPlan(d, {}, [2]).get(cable.id)).toBeCloseTo(17.2);
    expect(longueursDuPlan(d, {}, [null]).size).toBe(0);
    // Lecture de la valeur fixe.
    expect(longueurEcrite('4,20', 'm')).toBe(4200);
    expect(longueurEcrite('420 cm', 'm')).toBe(4200);
    expect(longueurEcrite('420', 'cm')).toBe(4200);
    expect(longueurEcrite('Salon', 'm')).toBeNull();
    expect(longueurEcrite('4m20', 'cm')).toBe(4200);
    expect(longueurEcrite('4m5', 'cm')).toBe(4500);
    expect(longueurEcrite(' 4,2 m ', 'mm')).toBe(4200);
    for (const texte of ['Pièce 2', 'L1', '4 x 3', '0', '']) expect(longueurEcrite(texte, 'm'), texte).toBeNull();
    // Gardé dans le dossier : maison normale et sa surface réglée.
    const metre = { dimensions: { mode: 'normale' as const }, reglages: { surfaceEtageNormal: 120 } };
    expect(lireTexte(JSON.stringify({ ...d, metre })).document.metre).toMatchObject(metre);
  });

  it('terre, pontages, hermétiques, presse-étoupes et fournitures (demandes du 10/12/2026)', () => {
    const l = metreEstime(
      dossier([
        creerNoeud('barrette-terre'),
        circuit(creerNoeud('prise'), creerNoeud('prise', { semiEtanche: true }), creerNoeud('interrupteur', { semiEtanche: true })),
      ]),
    );
    expect(l.find((x) => x.cle === 'barrette')?.designation).toBe('Sectionneur de terre');
    expect(l.some((x) => x.cle === 'bornier-terre')).toBe(false); // comprise dans le coffret
    expect(l.find((x) => x.cle === 'peigne')?.designation).toBe('Barrette de pontage (une par rangée)');
    expect(l.find((x) => x.cle === 'boitier-herm:1:2')?.designation).toBe('Boîtier hermétique simple, 2 entrées lisses');
    // Prise au milieu du circuit : deux entrées ; interrupteur qui finit le circuit : deux (20/12/2026).
    expect(qte(l, 'presse-etoupe')).toBe(4);
    const herm = (p: Record<string, unknown> = {}) => creerNoeud('prise', { semiEtanche: true, ...p });
    // A1 à A4 : deux entrées chacune, une seule pour la dernière ; nombre choisi au clic droit respecté.
    expect(qte(metreEstime(dossier([circuit(herm(), herm(), herm(), herm())])), 'presse-etoupe')).toBe(7);
    expect(qte(metreEstime(dossier([circuit(herm({ entrees: '1' }), herm(), herm(), herm({ entrees: '3' }))])), 'presse-etoupe')).toBe(8);
    expect(l.find((x) => x.cle === 'platre')).toMatchObject({ quantite: null });
    expect(l.find((x) => x.cle === 'mortier')).toMatchObject({ quantite: null });
    expect(l.find((x) => x.cle === 'vis')).toMatchObject({ quantite: 1, unite: 'boite' });
    expect(qte(l, 'chevilles')).toBe(1);
  });

  it('surface impossible à calculer : cases vides, jamais de longueur absurde', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    const seul = dossier([tableau], [pose(tableau.id, 0, 0)]); // un seul symbole : pas de surface dessinée
    const aligne = dossier([tableau], [pose(tableau.id, 0, 0), pose(prise.id, 8000, 0)]); // symboles alignés
    const vide = dossier([tableau]);
    for (const d of [seul, aligne, vide]) expect(echelleDuPlan(d, { mode: 'surface', surface: 150 }).facteur).toBeNull();
    const normal = dossier([tableau], [pose(tableau.id, 0, 0), pose(prise.id, 4000, 3000)]); // 12 m² dessinés
    for (const dim of [
      { mode: 'surface' as const, surface: 0 },
      { mode: 'surface' as const, surface: null },
      { mode: 'pieces' as const, pieces: [] },
      { mode: 'pieces' as const, pieces: [{ id: 'a', nom: '', longueur: null, largeur: 4 }] },
      { mode: 'surface' as const, surface: 1e9 }, // incohérent avec le dessin
    ]) {
      expect(echelleDuPlan(normal, dim).facteur, JSON.stringify(dim)).toBeNull();
      normal.metre = { dimensions: dim };
      expect(metreDuDossier(normal).lignes.find((x) => x.categorie === 'cables')?.quantite).toBeNull();
    }
  });

  it('tout se change à la main : désignation et unité d’une ligne estimée, gardées et relues ; vis et chevilles en boîtes', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise'))]));
    expect(l.find((x) => x.cle === 'vis')).toMatchObject({ designation: 'Vis', quantite: 1, unite: 'boite' });
    expect(l.find((x) => x.cle === 'chevilles')).toMatchObject({ designation: 'Chevilles', unite: 'boite' });
    const cle = l.find((x) => x.categorie === 'cables')!.cle;
    const metre = { designations: { [cle]: 'Câble XVB 5G6 (3 fils utilisés)' }, unites: { vis: 'piece' as const } };
    const f = metreFinal(l, metre).lignes;
    expect(f.find((x) => x.cle === cle)).toMatchObject({ designation: 'Câble XVB 5G6 (3 fils utilisés)', main: true });
    expect(f.find((x) => x.cle === cle)?.designationEstimee).toMatch(/^Câble/);
    expect(f.find((x) => x.cle === 'vis')).toMatchObject({ unite: 'piece', uniteEstimee: 'boite', main: true });
    // Même valeur que l'estimation : pas un changement.
    expect(metreFinal(l, { unites: { vis: 'boite' } }).lignes.find((x) => x.cle === 'vis')?.main).toBeUndefined();
    const d = dossier([circuit(creerNoeud('prise'))]);
    expect(
      lireTexte(JSON.stringify({ ...d, metre: { ...metre, unites: { vis: 'piece', x: 'n’importe quoi' } } })).document.metre,
    ).toMatchObject({
      designations: metre.designations,
      unites: { vis: 'piece', x: 'piece' },
    });
  });

  it('automatique : échelle d’après les portes de la page, sinon de la maison, sinon maison normale ; réglage gardé', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    const d = dossier([tableau], [pose(tableau.id, 0, 0), pose(prise.id, 4000, 3000)]);
    const porte = (id: string, largeur: number) => ({
      id,
      type: 'porte' as const,
      p1: { x: 0, y: 0 },
      p2: { x: largeur, y: 0 },
      epaisseur: 100,
      modele: 'pivotante',
      sens: 'droite',
      retournee: false,
    });
    // Portes tracées à 415 mm (le dessin est à moitié de la vraie taille) ; une porte de garage ignorée.
    d.plan.pages[0]!.elements = [porte('p1', 415), porte('p2', 415), porte('p3', 400), porte('g', 2500)] as never;
    expect(echelleDuPlan(d, undefined)).toMatchObject({ parPage: [2], sources: ['portes'] });
    expect(echelleDuPlan(d, undefined, { largeurPorte: 93 }).parPage[0]).toBeCloseTo(930 / 415);
    expect(echelleDuPlan(d, { mode: 'plan' })).toMatchObject({ parPage: [1], sources: ['plan'] });
    // Une 2e page sans porte prend les portes de la maison.
    d.plan.pages.push({ ...d.plan.pages[0]!, id: 'p2', elements: [], symboles: [pose(prise.id, 0, 0)] });
    expect(echelleDuPlan(d, undefined)).toMatchObject({ parPage: [2, 2], sources: ['portes', 'portes-maison'] });
    // Une seule porte dans toute la maison : pas assez sûr, maison normale.
    d.plan.pages = [d.plan.pages[0]!];
    d.plan.pages[0]!.elements = [porte('p1', 415)] as never;
    expect(echelleDuPlan(d, undefined).sources).toEqual(['normale']);
    const metre = { dimensions: { mode: 'auto' as const }, reglages: { largeurPorte: 78 } };
    expect(lireTexte(JSON.stringify({ ...d, metre })).document.metre).toMatchObject(metre);
  });

  it('pièce mesurée (nom entre des murs, longueur et largeur) : échelle de l’étage avant les portes, gardée à l’ouverture', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    const d = dossier([tableau], [pose(tableau.id, 0, 0), pose(prise.id, 4000, 3000)]);
    const mur = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
      id,
      type: 'mur' as const,
      p1: { x: x1, y: y1 },
      p2: { x: x2, y: y2 },
      epaisseur: 100,
      fleche: 0,
    });
    // Garage dessiné 2 m × 3 m à l'intérieur (axes des murs à 2,1 m × 3,1 m, murs de 10 cm), mesuré 6 m × 4 m.
    const nom = { id: 't', type: 'texte' as const, position: { x: 1000, y: 1000 }, texte: 'Garage', taille: 2 as const, angle: 0 };
    const page = d.plan.pages[0]!;
    page.elements = [
      mur('a', -50, -50, 2050, -50),
      mur('b', 2050, -50, 2050, 3050),
      mur('c', 2050, 3050, -50, 3050),
      mur('d', -50, 3050, -50, -50),
      nom,
    ] as never;
    expect(tailleDessinee(page, nom.position)).toEqual({ largeur: 2000, hauteur: 3000 });
    expect(echelleDuPlan(d, undefined).sources).toEqual(['normale']);
    page.elements[4] = { ...nom, longueur: 6, largeur: 4 } as never;
    expect(echelleDuPlan(d, undefined)).toMatchObject({ parPage: [2], sources: ['pieces'] });
    // Un étage sans mesure ni porte prend les pièces mesurées de la maison.
    d.plan.pages.push({ ...page, id: 'p2', elements: [], symboles: [pose(prise.id, 0, 0)] });
    expect(echelleDuPlan(d, undefined)).toMatchObject({ parPage: [2, 2], sources: ['pieces', 'pieces-maison'] });
    // Côtés qui ne collent pas (6 m × 1 m pour 3 × 2 dessinés) : à vérifier, pas pris.
    page.elements[4] = { ...nom, longueur: 6, largeur: 1 } as never;
    expect(mesurePiece(page, page.elements[4] as never)?.aVerifier).toBe(true);
    expect(echelleDuPlan(d, undefined).sources[0]).toBe('normale');
    // Nom hors des murs (pièce ouverte) : pas de taille.
    expect(tailleDessinee(page, { x: 5000, y: 1000 })).toBeNull();
    // Gardé à l'ouverture ; une mesure absurde est oubliée.
    page.elements[4] = { ...nom, longueur: 6, largeur: 4 } as never;
    const relu = lireTexte(JSON.stringify(d)).document.plan.pages[0]!.elements[4];
    expect(relu).toMatchObject({ longueur: 6, largeur: 4 });
    page.elements[4] = { ...nom, longueur: 'x', largeur: 1e9 } as never;
    const abime = lireTexte(JSON.stringify(d)).document.plan.pages[0]!.elements[4];
    expect(abime).not.toHaveProperty('longueur');
    expect(abime).not.toHaveProperty('largeur');
  });

  it('coffret pris dans la bibliothèque du plan (pas relié au schéma) : départ des câbles s’il n’y a aucun doute', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    const cable = tableau.enfants[0]!.enfants[0]!;
    const libre = creerNoeud('tableau');
    const d = dossier([tableau], [pose(prise.id, 4000, 3000), pose(libre.id, 0, 0)]);
    d.plan.libres = [libre];
    expect(posesDuPlan(d)).toMatchObject({ nonPoses: 0, libreUtilise: true });
    expect(coffretsNonPoses(d)).toBe(0);
    expect(longueursDuPlan(d).get(cable.id)).toBeCloseTo(1 + 7 + 2.2);
    // Deux coffrets libres : on ne devine pas lequel.
    const autre = creerNoeud('tableau');
    d.plan.libres.push(autre);
    d.plan.pages[0]!.symboles.push(pose(autre.id, 9000, 0));
    expect(posesDuPlan(d)).toMatchObject({ nonPoses: 1, libreUtilise: false });
    expect(longueursDuPlan(d).size).toBe(0);
  });

  it('petit matériel coché dans le catalogue : dans sa famille, sans quantité, nom qui suit la langue, gardé et relu', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise'))]));
    const metre = { catalogue: { 'goulotte-dlp': { designation: 'Goulotte DLP 105 x 50', quantite: 12 }, colson: {}, inconnu: {} } };
    const f = metreFinal(l, metre).lignes;
    expect(f.find((x) => x.catalogue === 'goulotte-dlp')).toMatchObject({
      categorie: 'goulottes',
      designation: 'Goulotte DLP 105 x 50',
      quantite: 12,
      unite: 'm',
    });
    expect(f.find((x) => x.catalogue === 'colson')).toMatchObject({
      categorie: 'fixations',
      designation: 'Colliers de serrage',
      quantite: null,
      unite: 'boite',
    });
    expect(f.some((x) => x.catalogue === 'inconnu')).toBe(false);
    // Rangé avec sa famille : les familles se suivent dans l'ordre de la liste.
    const ordre = Object.keys(CATEGORIES_METRE);
    const rangs = f.map((x) => ordre.indexOf(x.categorie));
    expect(rangs).toEqual([...rangs].sort((x, y) => x - y));
    // Rien de coché d'office.
    expect(metreFinal(l).lignes.some((x) => x.catalogue)).toBe(false);
    // Le nom pas changé suit la langue.
    reglerLangueEssai('nl', nl as Record<string, string>);
    expect(metreFinal(l, metre).lignes.find((x) => x.catalogue === 'colson')?.designation).toBe('Kabelbinders');
    reglerLangueEssai('fr');
    const d = dossier([circuit(creerNoeud('prise'))]);
    expect(lireTexte(JSON.stringify({ ...d, metre })).document.metre?.catalogue).toEqual({
      'goulotte-dlp': { designation: 'Goulotte DLP 105 x 50', quantite: 12 },
      colson: {},
    });
  });

  it('coffret pas posé sur le plan alors que ses points le sont : signalé (câbles impossibles à mesurer)', () => {
    const prise = creerNoeud('prise');
    const tableau = circuit(prise);
    expect(coffretsNonPoses(dossier([tableau], [pose(prise.id, 0, 0)]))).toBe(1);
    expect(coffretsNonPoses(dossier([tableau], [pose(prise.id, 0, 0), pose(tableau.id, 3000, 0)]))).toBe(0);
    expect(coffretsNonPoses(dossier([tableau]))).toBe(0); // rien sur le plan : rien à dire
  });

  it('changements à la main : quantité, ligne retirée, ligne ajoutée, attachés à la clé', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise', { nombre: 2 }))]));
    const f = metreFinal(l, {
      quantites: { 'prise:terre-enfant': 5 },
      retirees: ['plaque:2'],
      ajouts: [{ id: 'x', designation: 'Rouleau de gaine', quantite: 1, unite: 'piece' }],
    });
    expect(f.lignes.find((x) => x.cle === 'prise:terre-enfant')).toMatchObject({ quantite: 5, main: true });
    expect(f.lignes.some((x) => x.cle === 'plaque:2')).toBe(false);
    expect(f.retirees.map((x) => x.cle)).toEqual(['plaque:2']);
    expect(f.lignes.at(-1)).toMatchObject({ categorie: 'ajouts', designation: 'Rouleau de gaine' });
  });

  it('les clés ne changent pas avec la langue (les changements à la main restent attachés)', () => {
    const d = dossier([circuit(creerNoeud('prise', { nombre: 2 }), creerNoeud('point-lumineux', { semiEtanche: true }))]);
    const fr = metreEstime(d);
    try {
      reglerLangueEssai('nl', nl);
      const enNl = metreEstime(d);
      expect(enNl.map((x) => x.cle).sort()).toEqual(fr.map((x) => x.cle).sort());
      expect(enNl.find((x) => x.cle === 'prise:terre-enfant')!.designation).not.toBe(
        fr.find((x) => x.cle === 'prise:terre-enfant')!.designation,
      );
    } finally {
      reglerLangueEssai('fr');
    }
  });

  it('les exemples des guides donnent un métré sans ligne vide de nom', async () => {
    const fs = await import('node:fs');
    for (const f of fs.readdirSync('src/guides/exemples').filter((x: string) => x.endsWith('.unipos'))) {
      const d = JSON.parse(fs.readFileSync(`src/guides/exemples/${f}`, 'utf8')) as DocumentUnipos;
      const l = metreEstime(d, {}, longueursDuPlan(d));
      expect(l.length, f).toBeGreaterThan(5);
      expect(
        l.every((x) => x.designation.trim() && x.cle),
        f,
      ).toBe(true);
      expect(new Set(l.map((x) => x.cle)).size, f).toBe(l.length);
    }
  });
});
