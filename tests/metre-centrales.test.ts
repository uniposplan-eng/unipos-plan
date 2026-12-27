// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Centrales d'alarme, d'incendie et RJ45 posées sur le plan, et les câbles de leurs points (décisions de
// l'auteur du 16/12/2026) : tout en étoile (l'incendie aussi, sa réponse du soir), caméras à
// l'enregistreur vidéo, liaison entre deux centrales seulement si elle est dite, alimentation des
// centrales depuis le coffret, coffret quand la centrale n'est pas posée, appareils comptés.
import { describe, expect, it } from 'vitest';
import { creerNoeud, infosVides } from '../src/modele/document';
import { planVide, type SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { metreEstime, systemeDuPoint } from '../src/materiel/metre';
import { longueursDuPlan, manquantsSurLePlan } from '../src/materiel/longueurs';
import { lireTexte } from '../src/modele/fichier';
import { legende, libresPoses } from '../src/impression/pages';

function preparer() {
  const contactSchema = creerNoeud('contact-securite');
  const tableau = creerNoeud('tableau', {}, [
    creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', { typeCable: 'SVV' }, [contactSchema])]),
  ]);
  const plan = planVide();
  const d: DocumentUnipos = {
    format: 'unipos-plan',
    versionFormat: 2,
    infos: infosVides(),
    schema: creerNoeud('origine', {}, [tableau]),
    plan,
  };
  const poser = (noeudId: string, x: number, y: number) =>
    d.plan.pages[0]!.symboles.push({ id: 's' + noeudId, noeudId, position: { x, y } } as SymbolePlace);
  const libre = (type: string, proprietes: Record<string, unknown>, x: number, y: number) => {
    const n = creerNoeud(type, proprietes);
    d.plan.libres.push(n);
    poser(n.id, x, y);
    return n;
  };
  const retirer = (n: Noeud) => {
    d.plan.libres.splice(d.plan.libres.indexOf(n), 1);
    d.plan.pages[0]!.symboles = d.plan.pages[0]!.symboles.filter((s) => s.noeudId !== n.id);
  };
  return { d, tableau, contactSchema, poser, libre, retirer };
}
const r = { margeCables: 0 };
const lignes = (d: DocumentUnipos) => metreEstime(d, r, longueursDuPlan(d, r));
const ligne = (d: DocumentUnipos, cle: string) => lignes(d).find((l) => l.cle === cle);

describe('centrales et câbles d’alarme, d’incendie et de réseau', () => {
  it('reconnaît les points de chaque système, pas la prise de télévision ni la sonnette', () => {
    const n = (type: string, p: Record<string, unknown> = {}) => creerNoeud(type, p);
    expect(systemeDuPoint(n('contact-securite'))).toBe('alarme');
    expect(systemeDuPoint(n('source-sonore', { type: 'sirene' }))).toBe('alarme');
    expect(systemeDuPoint(n('source-sonore', { type: 'sonnette' }))).toBeNull();
    expect(systemeDuPoint(n('detecteur-incendie', { type: 'fumee' }))).toBe('incendie');
    expect(systemeDuPoint(n('camera'))).toBe('reseau');
    expect(systemeDuPoint(n('prise-data', { texte: 'RJ45' }))).toBe('reseau');
    expect(systemeDuPoint(n('prise-data'))).toBeNull();
    expect(systemeDuPoint(n('codeur'))).toBe('alarme');
    expect(systemeDuPoint(n('prise-data', { texte: 'TV' }))).toBeNull();
    expect(systemeDuPoint(n('prise-data', { texte: 'Fibre' }))).toBeNull();
  });

  it('alarme en étoile : depuis le coffret sans centrale (rappelé), puis depuis la centrale posée', () => {
    const { d, tableau, contactSchema, poser, libre, retirer } = preparer();
    const contact = libre('contact-securite', {}, 3000, 0);
    libre('detecteur-mouvement', {}, 4000, 0);
    // Contact du schéma : déjà relié par son câble du schéma, jamais compté une 2e fois.
    poser(contactSchema.id, 20000, 0);
    // Rien pour partir (ni centrale ni coffret posés) : longueur vide.
    expect(ligne(d, 'cable-alarme')).toMatchObject({ quantite: null, unite: 'm' });
    poser(tableau.id, 0, 0);
    // Coffret à 1,5 m : 1 m de montée. Contact (à 2 m) : 1 + 3 + 0,5 ; détecteur (plafond) : 1 + 4.
    expect(longueursDuPlan(d, r).get('centrales:alarme')).toBe(9.5);
    expect(longueursDuPlan(d, r).get('centrales:alarme:coffret')).toBe(1);
    expect(ligne(d, 'cable-alarme')!.note).toContain('depuis le coffret');
    expect(manquantsSurLePlan(d)).toContain('centrales');
    const centrale = libre('centrale', { systeme: 'alarme' }, 1000, 0);
    expect(longueursDuPlan(d, r).get('centrales:alarme')).toBe(7.5);
    expect(longueursDuPlan(d, r).has('centrales:alarme:coffret')).toBe(false);
    expect(manquantsSurLePlan(d)).not.toContain('centrales');
    // Arrondi au-dessus par 5 m.
    expect(ligne(d, 'cable-alarme')).toMatchObject({ quantite: 10, unite: 'm', categorie: 'cables', estime: true });
    expect(ligne(d, 'cable-alarme')!.note).toBeUndefined();
    expect(ligne(d, 'centrale:alarme')).toMatchObject({ quantite: 1, categorie: 'securite' });
    retirer(contact);
    expect(longueursDuPlan(d, r).get('centrales:alarme')).toBe(4);
    retirer(centrale);
  });

  it('incendie en étoile, TGGF d’office ou câble alarme au choix', () => {
    const { d, tableau, poser, libre } = preparer();
    poser(tableau.id, 0, 0);
    libre('centrale', { systeme: 'incendie' }, 0, 2000);
    libre('detecteur-incendie', { type: 'fumee' }, 2000, 2000);
    libre('detecteur-incendie', { type: 'fumee' }, 4000, 2000);
    // Un câble par détecteur (au plafond) : 1 m de montée à la centrale, puis 2 m et 4 m.
    expect(longueursDuPlan(d, r).get('centrales:incendie')).toBe(8);
    expect(ligne(d, 'cable-incendie:tggf')).toMatchObject({ quantite: 10, unite: 'm' });
    d.metre = { choix: { cableIncendie: 'alarme' } };
    expect(ligne(d, 'cable-incendie:tggf')).toBeUndefined();
    expect(ligne(d, 'cable-alarme')).toMatchObject({ quantite: 10, unite: 'm' });
  });

  it('réseau : UTP catégorie 5 d’office, au plus proche de deux centrales, liaison si elle est dite', () => {
    const { d, tableau, poser, libre } = preparer();
    poser(tableau.id, 0, 0);
    libre('centrale', { systeme: 'reseau' }, 0, 5000);
    const seconde = libre('centrale', { systeme: 'reseau' }, 6000, 5000);
    libre('camera', {}, 5000, 5000);
    libre('prise-data', { texte: 'RJ45' }, 1000, 5000);
    libre('prise-data', { texte: 'TV' }, 500, 5000);
    // Caméra (plafond) à la 2e : 1 + 1 ; prise (0,3 m) à la 1re : 1 + 1 + 2,2. Liaison pas encore dite.
    expect(longueursDuPlan(d, r).get('centrales:reseau')).toBe(6.2);
    expect(ligne(d, 'cable-utp:5')).toMatchObject({ quantite: 10, unite: 'm' });
    expect(ligne(d, 'centrale:reseau')).toMatchObject({ quantite: 2 });
    expect(ligne(d, 'centrale:reseau')!.note).toContain('à préciser');
    // Liaison dite : 6 + 1 + 1 m de câble alarme et autant d'UTP.
    seconde.proprietes.liaison = 'alarme-utp';
    expect(ligne(d, 'centrale:reseau')!.note).toBeUndefined();
    expect(ligne(d, 'cable-utp:5')).toMatchObject({ quantite: 15, unite: 'm' });
    expect(ligne(d, 'cable-alarme')).toMatchObject({ quantite: 10, unite: 'm' });
    seconde.proprietes.liaison = 'aucune';
    expect(ligne(d, 'cable-alarme')).toBeUndefined();
    // Alimentation de chaque centrale en 3G1,5 d'office depuis le coffret : 1 + 5 + 1 et 1 + 11 + 1 m.
    expect(ligne(d, 'cable-alim-centrales:1,5')).toMatchObject({ quantite: 20, unite: 'm' });
    expect(ligne(d, 'cable-alim-centrales:1,5')!.designation).toContain('3G1,5');
    d.metre = { choix: { sectionAlimCentrales: '2,5' } };
    expect(ligne(d, 'cable-alim-centrales:2,5')!.designation).toContain('3G2,5');
    d.metre = undefined;
    // Appareils comptés ; la prise de télévision sous son nom.
    expect(lignes(d).find((l) => l.designation === 'Caméra')?.quantite).toBe(1);
    expect(lignes(d).find((l) => l.cle === 'data:tv')?.designation).toBe('Prise de télévision');
    d.metre = { choix: { categorieUtp: '6A' } };
    expect(ligne(d, 'cable-utp:6A')!.designation).toContain('6A');
    // Choix gardés à la réouverture du dossier ; une valeur inconnue est écartée.
    d.metre = { choix: { categorieUtp: '6', cableIncendie: 'alarme', sectionAlimCentrales: '1,5' } };
    expect(lireTexte(JSON.stringify(d)).document.metre?.choix).toMatchObject({
      categorieUtp: '6',
      cableIncendie: 'alarme',
      sectionAlimCentrales: '1,5',
    });
    d.metre = { choix: { categorieUtp: '8' as never } };
    expect(lireTexte(JSON.stringify(d)).document.metre?.choix?.categorieUtp).toBeUndefined();
  });

  it('caméras à l’enregistreur vidéo, relié par un UTP à la centrale RJ45', () => {
    const { d, tableau, poser, libre } = preparer();
    poser(tableau.id, 0, 0);
    libre('camera', {}, 9000, 0);
    libre('centrale', { systeme: 'video' }, 8000, 0);
    // Pas de centrale RJ45 : la caméra va à l'enregistreur (1 m), qui reste seul.
    expect(longueursDuPlan(d, r).get('centrales:reseau')).toBe(2);
    expect(manquantsSurLePlan(d)).not.toContain('centrales');
    libre('centrale', { systeme: 'reseau' }, 2000, 0);
    // Plus l'UTP de l'enregistreur à la centrale RJ45 : 6 + 1 + 1 m. Pas d'alimentation pour l'enregistreur.
    expect(longueursDuPlan(d, r).get('centrales:reseau')).toBe(10);
    expect(ligne(d, 'centrale:video')).toMatchObject({ quantite: 1, designation: 'Enregistreur vidéo' });
    expect(longueursDuPlan(d, r).get('centrales:alimentation')).toBe(4);
    // Comptées une seule fois, avec la sécurité, jamais une 2e fois dans « Divers ».
    expect(lignes(d).filter((l) => l.cle.startsWith('autre:centrale'))).toEqual([]);
  });

  it('tous les symboles posés seuls sur le plan sont définis dans la légende (RGIE 3.1.2.1)', () => {
    const { d, libre } = preparer();
    libre('centrale', { systeme: 'incendie' }, 0, 0);
    libre('codeur', {}, 0, 0);
    libre('camera', { type: 'exterieur' }, 1000, 0);
    libre('contact-securite', { type: 'magnetique' }, 2000, 0);
    libre('detecteur-vibrations', { type: 'bris-de-verre' }, 3000, 0);
    libre('source-sonore', { type: 'sirene' }, 4000, 0);
    libre('prise-data', { texte: 'RJ45' }, 5000, 0);
    // Un symbole libre qui n'est posé sur aucune page n'y est pas.
    d.plan.libres.push(creerNoeud('detecteur-incendie', { type: 'gaz' }));
    const noms = legende(d.schema, libresPoses(d)).map((e) => e.nom);
    for (const nom of [
      /Centrale incendie/,
      /Codeur/,
      /Caméra extérieure/,
      /Contact magnétique/,
      /Détecteur de bris de verre/,
      /Sirène/,
      /prise data/i,
    ])
      expect(noms.some((x) => nom.test(x))).toBe(true);
    expect(noms.some((x) => /gaz/.test(x))).toBe(false);
  });

  it('détecteur d’intrusion à part : alarme et légende ; celui du RGIE reste la commande d’éclairage', () => {
    const { d, tableau, libre } = preparer();
    expect(systemeDuPoint(creerNoeud('detecteur-intrusion'))).toBe('alarme');
    libre('detecteur-intrusion', {}, 1000, 0);
    libre('detecteur-intrusion', { zone: 'autour' }, 2000, 0);
    libre('detecteur-intrusion', { zone: 'barriere' }, 3000, 0);
    // Ancien fichier : détecteur du RGIE posé seul sur le plan, toujours compté avec l'alarme.
    libre('detecteur-mouvement', {}, 4000, 0);
    // Détecteur du schéma (230 V, il allume une lampe).
    const cable = tableau.enfants[0]!.enfants[0]!;
    cable.enfants.push(creerNoeud('detecteur-mouvement', { technologie: 'IR' }, [creerNoeud('point-lumineux')]));
    expect(ligne(d, 'appareil:detecteur-mouvement')).toMatchObject({ quantite: 3, categorie: 'securite' });
    expect(ligne(d, 'appareil:barriere')).toMatchObject({ quantite: 1, designation: 'Barrière infrarouge (alarme)' });
    expect(ligne(d, 'detecteur')).toMatchObject({ quantite: 1, categorie: 'commandes' });
    // Numéroteur téléphonique posé seul : transmetteur d'alarme, câble jusqu'à la centrale.
    const numeroteur = libre('parlophone', { type: 'numeroteur' }, 5000, 0);
    expect(systemeDuPoint(numeroteur)).toBe('alarme');
    expect(ligne(d, 'appareil:numeroteur')).toMatchObject({ quantite: 1, categorie: 'securite' });
    expect(systemeDuPoint(creerNoeud('parlophone'))).toBeNull();
    const entrees = legende(d.schema, libresPoses(d));
    const intrusion = entrees.filter((e) => /\(alarme\)/.test(e.nom));
    expect(intrusion.length).toBeGreaterThanOrEqual(3);
    expect(intrusion.every((e) => !e.rgie)).toBe(true);
    // Le rectangle du RGIE (schéma) garde son origine officielle.
    expect(entrees.some((e) => /^Détecteur de mouvement$/.test(e.nom) && e.rgie)).toBe(true);
  });

  it('détecteurs incendie sans centrale incendie : à la centrale d’alarme (17/12/2026)', () => {
    const { d, tableau, poser, libre } = preparer();
    poser(tableau.id, 0, 0);
    libre('centrale', { systeme: 'alarme' }, 1000, 0);
    libre('detecteur-incendie', { type: 'fumee' }, 4000, 0);
    // Centrale à 1,5 m : 1 m de montée, 3 m au plafond, le détecteur y est.
    expect(longueursDuPlan(d, r).get('centrales:incendie')).toBe(4);
    expect(ligne(d, 'cable-incendie:tggf')!.note).toContain('centrale d’alarme');
    expect(manquantsSurLePlan(d)).not.toContain('centrales');
    // Centrale incendie posée : les détecteurs vont à elle.
    libre('centrale', { systeme: 'incendie' }, 4000, 2000);
    expect(longueursDuPlan(d, r).get('centrales:incendie')).toBe(3);
    expect(longueursDuPlan(d, r).has('centrales:incendie:alarme')).toBe(false);
  });

  it('sonnette, boutons, parlophone et gâche posés seuls : 3G1,5 et UTP (17/12/2026)', () => {
    const { d, tableau, poser, libre } = preparer();
    poser(tableau.id, 0, 0);
    libre('interrupteur', {}, 2000, 0);
    libre('source-sonore', { type: 'sonnette' }, 2000, 3000);
    libre('bouton-poussoir', {}, 2000, 8000);
    libre('parlophone', { type: 'interphone' }, 5000, 0);
    libre('parlophone', { type: 'moniteur' }, 0, 4000);
    libre('gache', {}, 6000, 0);
    const l = longueursDuPlan(d, r);
    // Sonnette au plafond, interrupteur à 1,10 m : 1,4 m de montée, 3 m.
    expect(l.get('sonnerie:alimentation')).toBe(4.4);
    // Bouton : 5 m + 1,4 ; platine : 5 + 1 + 1,4 ; moniteur : 4 + 1 + 1,4 ; gâche (1 m) : 6 + 1 + 1,5.
    expect(l.get('sonnerie:utp')).toBe(28.7);
    const tout = lignes(d);
    expect(tout.find((x) => x.cle === 'cable-sonnette:1,5')).toMatchObject({ designation: 'Câble 3G1,5 (alimentation de la sonnette)' });
    expect(tout.find((x) => x.cle === 'cable-utp:5')!.quantite).toBeGreaterThanOrEqual(28.7);
    const noms = tout.filter((x) => x.categorie === 'sonnerie').map((x) => x.designation);
    expect(noms).toEqual(
      expect.arrayContaining(['Platine de rue de parlophone', 'Moniteur de parlophone (intérieur)', 'Gâche électrique']),
    );
    expect(noms.some((n) => /sonnette/i.test(n) && /bouton/i.test(n))).toBe(true);
  });
});
