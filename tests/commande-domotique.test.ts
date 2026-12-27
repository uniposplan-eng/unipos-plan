// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
import { describe, expect, it } from 'vitest';
import { creerNoeud } from '../src/modele/document';
import { insererDevantTous, insererEntre, supprimer, trouver } from '../src/modele/arbre';
import { commanderAvecRelais, commanderTelerupteurCoteBouton } from '../src/plan/domotique-plan';
import {
  ajouterAuModule,
  cableSepare,
  cablerModule,
  choixCables,
  choixPoint,
  formeCables,
  ponterDepuisAvant,
  pontsEnColonne,
} from '../src/editeur/cables-module';
import { numeroter } from '../src/modele/numerotation';
import type { Noeud } from '../src/modele/types';
import { adressesDe } from '../src/schema/disposition';
import { basculerCommande, ciblesDomotique, commandesDomotique, estCommande, sontLies } from '../src/editeur/commande-domotique';

const N = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []) => creerNoeud(type, p, enfants);

function schema() {
  const bp1 = N('bouton-poussoir', { nom: 'Hall' });
  const bp2 = N('bouton-poussoir', { nom: 'Escalier' });
  const ka1 = N('relais', { type: 'relais' }, [N('point-lumineux')]);
  const ka2 = N('relais', { type: 'relais' }, [N('point-lumineux')]);
  const lampeModule = N('point-lumineux');
  const lampeClassique = N('point-lumineux');
  const racine = N('origine', {}, [
    N('disjoncteur', { calibre: 16 }, [N('cable', {}, [N('module', { nom: 'Module domotique' }, [ka1, ka2, lampeModule])])]),
    N('disjoncteur', { calibre: 10 }, [
      N('cable', {}, [N('module', { nom: 'Alimentation', sorties: ['Bus'] }, [N('cable', { typeCable: 'TGGF 1×4×0,8' }, [bp1, bp2])])]),
    ]),
    N('disjoncteur', { calibre: 16 }, [N('cable', {}, [N('interrupteur', {}, [lampeClassique])])]),
  ]);
  return { racine, bp1, bp2, ka1, ka2, lampeModule, lampeClassique };
}
const n = (r: Noeud, id: string) => trouver(r, id)!.noeud;

describe('Ce bouton commande', () => {
  it('propose les relais et les lampes derrière le module, pas les lampes derrière un relais ni les classiques', () => {
    const s = schema();
    const ids = ciblesDomotique(s.racine, numeroter(s.racine)).map((c) => c.id);
    expect(ids).toEqual([s.ka1.id, s.ka2.id, s.lampeModule.id]);
    expect(ciblesDomotique(s.racine, numeroter(s.racine))[0]!.texte).toMatch(/^KA1 : /);
    expect(estCommande(s.bp1)).toBe(true);
    expect(estCommande(s.ka1)).toBe(false);
    expect(commandesDomotique(s.racine, numeroter(s.racine)).map((c) => c.id)).toEqual([s.bp1.id, s.bp2.id]);
  });

  it('cocher écrit les adresses : X1 vers KA1, X2 vers KA2', () => {
    const s = schema();
    let r = basculerCommande(s.racine, s.bp1, s.ka1);
    r = basculerCommande(r, n(r, s.bp2.id), n(r, s.ka2.id));
    expect(adressesDe(n(r, s.bp1.id))).toEqual(['X1']);
    expect(adressesDe(n(r, s.ka1.id))).toEqual(['X1']);
    expect(adressesDe(n(r, s.bp2.id))).toEqual(['X2']);
    expect(adressesDe(n(r, s.ka2.id))).toEqual(['X2']);
  });

  it('un bouton seul pour deux lampes : une seule adresse', () => {
    const s = schema();
    let r = basculerCommande(s.racine, s.bp1, s.ka1);
    r = basculerCommande(r, n(r, s.bp1.id), n(r, s.lampeModule.id));
    expect(adressesDe(n(r, s.bp1.id))).toEqual(['X1']);
    expect(adressesDe(n(r, s.lampeModule.id))).toEqual(['X1']);
  });

  it('deux boutons pour un relais, un bouton pour deux choses, et décocher', () => {
    const s = schema();
    let r = basculerCommande(s.racine, s.bp1, s.ka1);
    r = basculerCommande(r, n(r, s.bp2.id), n(r, s.ka1.id));
    expect(adressesDe(n(r, s.bp2.id))).toEqual(['X1']);
    r = basculerCommande(r, n(r, s.bp1.id), n(r, s.lampeModule.id));
    // X1 est partagé avec le 2e bouton : la lampe reçoit une nouvelle adresse.
    expect(adressesDe(n(r, s.bp1.id))).toEqual(['X1', 'X2']);
    // Le 2e bouton ne commande pas la lampe pour autant.
    expect(sontLies(n(r, s.bp2.id), n(r, s.lampeModule.id))).toBe(false);
    r = basculerCommande(r, n(r, s.bp1.id), n(r, s.ka1.id));
    expect(adressesDe(n(r, s.bp1.id))).toEqual(['X2']);
    expect(sontLies(n(r, s.bp2.id), n(r, s.ka1.id))).toBe(true);
  });
});

describe('sa façon du 3/12/2026 : boutons sur A, lampes sur B, module à la main, clic droit « Ce bouton commande »', () => {
  function maison() {
    const bp1 = N('bouton-poussoir');
    const bp2 = N('bouton-poussoir', {}, [bp1]);
    const l2 = N('point-lumineux');
    const l1 = N('point-lumineux', {}, [l2]);
    const moteur = N('moteur');
    const cableB = N('cable', {}, [l1]);
    const racine = N('origine', {}, [
      N('disjoncteur', { calibre: 16 }, [N('cable', {}, [bp2])]),
      N('disjoncteur', { calibre: 10 }, [cableB]),
      N('disjoncteur', { calibre: 16 }, [N('cable', {}, [moteur])]),
    ]);
    return { racine, bp1, bp2, l1, l2, moteur, cableB };
  }

  it('les lampes et les moteurs sont proposés même sans module, et toute la ligne derrière un module', () => {
    const m = maison();
    expect(ciblesDomotique(m.racine, numeroter(m.racine)).map((c) => c.id)).toEqual([m.l1.id, m.l2.id, m.moteur.id]);
    const avecModule = insererEntre(m.racine, m.cableB.id, m.l1.id, N('module', { nom: 'Module domotique' }));
    expect(trouver(avecModule, m.l2.id)!.ancetres.some((a) => a.type === 'module')).toBe(true);
    expect(ciblesDomotique(avecModule, numeroter(avecModule)).map((c) => c.id)).toEqual([m.l1.id, m.l2.id, m.moteur.id]);
  });

  it('« Avec un relais » : le relais se met devant la lampe, c’est lui que le bouton commande', () => {
    const m = maison();
    const r = commanderAvecRelais(m.racine, m.bp2.id, m.l2.id);
    const relais = trouver(r, m.l2.id)!.ancetres.at(-1)!;
    expect(relais.type).toBe('relais');
    expect(trouver(r, relais.id)!.ancetres.at(-1)!.id).toBe(m.l1.id);
    expect(sontLies(n(r, m.bp2.id), relais)).toBe(true);
    expect(adressesDe(n(r, m.l2.id))).toEqual([]);
    // La lampe derrière le relais n'est plus proposée : c'est le relais.
    const ids = ciblesDomotique(r, numeroter(r)).map((c) => c.id);
    expect(ids).toContain(relais.id);
    expect(ids).not.toContain(m.l2.id);
  });

  it('lampe reliée sans relais, puis un relais devant elle pour un autre bouton : toujours proposée, pour la décocher', () => {
    const m = maison();
    let r = basculerCommande(m.racine, m.bp1, m.l2);
    r = commanderAvecRelais(r, m.bp2.id, m.l2.id);
    expect(sontLies(n(r, m.bp1.id), n(r, m.l2.id))).toBe(true);
    expect(ciblesDomotique(r, numeroter(r)).map((c) => c.id)).toContain(m.l2.id);
  });

  it('module posé par le point du bas (5/12/2026) : il prend toutes les lignes, un autre module reste à côté', () => {
    const m = maison();
    const l3 = N('point-lumineux');
    const autre = N('module', { nom: 'Alimentation' });
    const cable = N('cable', {}, [m.l1, autre, l3]);
    const racine = N('origine', {}, [N('disjoncteur', { calibre: 10 }, [cable])]);
    const module = N('module', { nom: 'Module domotique' });
    const r = insererDevantTous(racine, cable.id, module, 0, (x) => x.type !== 'module');
    const c = n(r, cable.id);
    expect(c.enfants.map((x) => x.id)).toEqual([module.id, autre.id]);
    expect(n(r, module.id).enfants.map((x) => x.id)).toEqual([m.l1.id, l3.id]);
    // Point du haut (après tout) : le module se met après l'autre, avec les mêmes lignes.
    const r2 = insererDevantTous(racine, cable.id, module, 3, (x) => x.type !== 'module');
    expect(n(r2, cable.id).enfants.map((x) => x.id)).toEqual([autre.id, module.id]);
  });

  it('« Sans relais » : le bouton et la lampe ont la même adresse', () => {
    const m = maison();
    const r = basculerCommande(m.racine, m.bp1, m.l1);
    expect(sontLies(n(r, m.bp1.id), n(r, m.l1.id))).toBe(true);
    expect(adressesDe(n(r, m.l1.id))).toEqual(['X1']);
  });
});

describe('câbles derrière un module et télérupteur côté bouton (5/12/2026)', () => {
  function bus() {
    const bps = [1, 2, 3, 4].map(() => N('bouton-poussoir'));
    const lampes = [1, 2].map(() => N('point-lumineux'));
    const alim = N('module', { nom: 'Alimentation' }, bps);
    const mod = N('module', { nom: 'Module domotique' }, lampes);
    const racine = N('origine', {}, [
      N('disjoncteur', { calibre: 20 }, [N('cable', {}, [alim])]),
      N('disjoncteur', { calibre: 16 }, [N('cable', {}, [mod])]),
    ]);
    return { racine, bps, lampes, alim, mod };
  }
  const reperes = (r: Noeud, ids: string[]) => ids.map((id) => `${numeroter(r).get(id)?.circuit}${numeroter(r).get(id)?.numero}`);

  it('TGGF posé devant le 1er bouton : pontés sur ce seul câble, l’un au-dessus de l’autre ; puis un par bouton ; repères gardés', () => {
    const b = bus();
    const ids = b.bps.map((x) => x.id);
    const avant = reperes(b.racine, ids);
    const tggf = N('cable', { typeCable: 'TGGF 4×2×0,8' });
    const pris = insererDevantTous(b.racine, b.alim.id, tggf, 0, (x) => x.type !== 'module' && x.type !== 'cable');
    const ponte = cablerModule(pris, tggf.id, 'ponte');
    // Unifilaire (sa remarque du 6/12/2026) : alimentation → TGGF → BP1, BP2, BP3, BP4 (qui montent).
    let x = n(ponte, b.alim.id).enfants;
    expect(x.map((y) => y.id)).toEqual([tggf.id]);
    expect(x[0]!.enfants.map((y) => y.id)).toEqual(ids);
    expect(x[0]!.enfants.every((y) => y.enfants.length === 0)).toBe(true);
    expect(formeCables(n(ponte, b.alim.id))).toBe('ponte');
    expect(reperes(ponte, ids)).toEqual(avant);
    expect(choixCables(ponte, tggf.id)).toBe('ponte');
    // Clic droit : un câble par bouton, depuis l'alimentation.
    const parPoint = cablerModule(ponte, tggf.id, 'parPoint');
    x = n(parPoint, b.alim.id).enfants;
    expect(x.map((y) => [y.type, y.enfants.map((z) => z.id)])).toEqual(ids.map((id) => ['cable', [id]]));
    expect(x.every((c) => c.proprietes.typeCable === 'TGGF 4×2×0,8')).toBe(true);
    expect(new Set(x.map((c) => c.id)).size).toBe(4);
    expect(reperes(parPoint, ids)).toEqual(avant);
    // Et de nouveau pontés.
    const encore = cablerModule(parPoint, x[2]!.id, 'ponte');
    expect(formeCables(n(encore, b.alim.id))).toBe('ponte');
    expect(reperes(encore, ids)).toEqual(avant);
  });

  it('bouton attribué plus tard depuis le plan : au bout, câblé de la même façon', () => {
    const b = bus();
    const tggf = N('cable', { typeCable: 'TGGF 4×2×0,8' });
    const ponte = cablerModule(
      insererDevantTous(b.racine, b.alim.id, tggf, 0, (x) => x.type === 'bouton-poussoir'),
      tggf.id,
      'ponte',
    );
    const bp5 = N('bouton-poussoir');
    const r = ajouterAuModule(ponte, b.alim.id, [bp5])!;
    const pos = trouver(r, bp5.id)!;
    expect(pos.ancetres.at(-1)!.id).toBe(tggf.id);
    expect(n(r, tggf.id).enfants.at(-1)!.id).toBe(bp5.id);
    expect(reperes(r, [bp5.id])).toEqual(['undefined5']);
    const parPoint = cablerModule(ponte, tggf.id, 'parPoint');
    const r2 = ajouterAuModule(parPoint, b.alim.id, [bp5])!;
    expect(trouver(r2, bp5.id)!.ancetres.at(-2)!.id).toBe(b.alim.id);
    // Sans câble derrière le module : rien de changé ici (ajout habituel).
    expect(ajouterAuModule(b.racine, b.alim.id, [bp5])).toBeUndefined();
  });

  it('disjoncteur ou module parmi les points du module : son câble n’est pas un pont, il garde ses appareils', () => {
    for (const type of ['disjoncteur', 'differentiel', 'fusible', 'tableau', 'module']) {
      const prise = N('prise');
      const four = N('appareil');
      const sous = N('cable', { typeCable: 'XVB' }, [four, prise]);
      const protection = N(type, {}, [sous]);
      const [bp1, bp2, bp3] = [N('bouton-poussoir'), N('bouton-poussoir'), N('bouton-poussoir')];
      const bus = N('cable', { typeCable: 'TGGF 4×2×0,8' }, [bp1, protection, bp2]);
      const module = N('module', {}, [bus]);
      const racine = N('origine', {}, [N('disjoncteur', {}, [N('cable', {}, [module])])]);
      const intact = (r: Noeud) => {
        expect(trouver(r, sous.id)?.parent?.id).toBe(protection.id);
        expect(n(r, sous.id).enfants.map((x) => x.id)).toEqual([four.id, prise.id]);
      };
      // À l'ouverture d'un dossier, à l'ajout d'un bouton depuis le plan, au changement de câblage.
      expect(pontsEnColonne(racine)).toBe(racine);
      intact(ajouterAuModule(racine, module.id, [bp3])!);
      intact(cablerModule(racine, bus.id, 'parPoint'));
      intact(cablerModule(racine, bus.id, 'ponte'));
    }
  });

  it('télérupteur côté bouton sur des boutons pontés : juste derrière son bouton, les autres restent sur le câble', () => {
    const b = bus();
    const tggf = N('cable', { typeCable: 'TGGF 4×2×0,8' });
    const ponte = cablerModule(
      insererDevantTous(b.racine, b.alim.id, tggf, 0, (x) => x.type === 'bouton-poussoir'),
      tggf.id,
      'ponte',
    );
    const r = commanderTelerupteurCoteBouton(ponte, b.bps[0]!.id, b.lampes[0]!.id);
    expect(n(r, b.bps[0]!.id).enfants.map((x) => x.type)).toEqual(['relais']);
    expect(trouver(r, b.bps[1]!.id)!.parent!.id).toBe(tggf.id);
    // Repasser en un câble par bouton garde le télérupteur derrière son bouton.
    const parPoint = cablerModule(r, tggf.id, 'parPoint');
    expect(n(parPoint, b.bps[0]!.id).enfants.map((x) => x.type)).toEqual(['relais']);
    expect(formeCables(n(parPoint, b.alim.id))).toBe('parPoint');
  });

  it('télérupteur côté bouton : après le bouton, même adresse bouton et lampe, un seul pour deux lampes', () => {
    const b = bus();
    let r = commanderTelerupteurCoteBouton(b.racine, b.bps[0]!.id, b.lampes[0]!.id);
    const tele = n(r, b.bps[0]!.id).enfants[0]!;
    expect(tele.type).toBe('relais');
    expect(tele.proprietes.type).toBe('telerupteur');
    expect(sontLies(n(r, b.bps[0]!.id), n(r, b.lampes[0]!.id))).toBe(true);
    // Il n'est pas proposé aux autres boutons : c'est son bouton qui le commande.
    expect(ciblesDomotique(r, numeroter(r)).map((c) => c.id)).not.toContain(tele.id);
    r = commanderTelerupteurCoteBouton(r, b.bps[0]!.id, b.lampes[1]!.id);
    expect(n(r, b.bps[0]!.id).enfants.filter((x) => x.type === 'relais')).toHaveLength(1);
    expect(sontLies(n(r, b.bps[0]!.id), n(r, b.lampes[1]!.id))).toBe(true);
  });

  it('télérupteur côté lampe : devant la lampe, c’est lui que le bouton commande', () => {
    const b = bus();
    const r = commanderAvecRelais(b.racine, b.bps[1]!.id, b.lampes[1]!.id, 'telerupteur');
    const tele = trouver(r, b.lampes[1]!.id)!.ancetres.at(-1)!;
    expect(tele.proprietes.type).toBe('telerupteur');
    expect(sontLies(n(r, b.bps[1]!.id), tele)).toBe(true);
  });
});

describe('points pontés : supprimer, réattribuer, lampes pontées avec télérupteur (5/12/2026)', () => {
  function pontes(type = 'bouton-poussoir') {
    const pts = [1, 2, 3, 4].map(() => N(type));
    const m = N('module', { nom: 'Alimentation' }, pts);
    const racine = N('origine', {}, [N('disjoncteur', { calibre: 20 }, [N('cable', {}, [m])])]);
    const tggf = N('cable', { typeCable: 'TGGF 4×2×0,8' });
    const r = cablerModule(
      insererDevantTous(racine, m.id, tggf, 0, (x) => x.type === type),
      tggf.id,
      'ponte',
    );
    return { r, pts, m, tggf };
  }
  /** Le module : chaque câble avec ses points (C:id,id). */
  const suite = (r: Noeud, m: string) =>
    n(r, m).enfants.map((c) => `${c.type === 'cable' ? 'C' : '?'}:${c.enfants.map((x) => x.id).join(',')}`);

  it('supprimer un bouton ponté : les autres restent sur le même câble ; le dernier : le câble part aussi', () => {
    const p = pontes();
    let r = supprimer(p.r, p.pts[1]!.id, false);
    expect(suite(r, p.m.id)).toEqual([`C:${[p.pts[0]!, p.pts[2]!, p.pts[3]!].map((x) => x.id).join(',')}`]);
    r = supprimer(r, p.pts[3]!.id, false);
    r = supprimer(r, p.pts[0]!.id, false);
    expect(suite(r, p.m.id)).toEqual([`C:${p.pts[2]!.id}`]);
    r = supprimer(r, p.pts[2]!.id, false);
    expect(n(r, p.m.id).enfants).toEqual([]);
  });

  it('lampes pontées, télérupteur côté lampe sur la 1re : les suivantes restent proposées', () => {
    const p = pontes('point-lumineux');
    const bp = N('bouton-poussoir');
    const racine = { ...p.r, enfants: [...p.r.enfants, N('disjoncteur', {}, [N('cable', {}, [bp])])] };
    const r = commanderAvecRelais(racine, bp.id, p.pts[0]!.id, 'telerupteur');
    const ids = ciblesDomotique(r, numeroter(r)).map((c) => c.id);
    for (const l of p.pts.slice(1)) expect(ids).toContain(l.id);
    expect(ids).not.toContain(p.pts[0]!.id);
  });

  it('un câble devant le 2e point seulement : pas « pontés », l’ajout depuis le plan reste comme avant', () => {
    const bp1 = N('bouton-poussoir');
    const bp2 = N('bouton-poussoir');
    const m = N('module', {}, [bp1, N('cable', { typeCable: 'TGGF 4×2×0,8' }, [bp2])]);
    expect(formeCables(m)).toBeUndefined();
  });
});

describe('bouton ponté réattribué depuis le plan (5/12/2026)', () => {
  it('le 1er bouton part sur un autre circuit : les autres restent pontés sur le même câble', async () => {
    const { nouveauDocument } = await import('../src/modele/document');
    const { attribuer } = await import('../src/plan/raccorder');
    const { parcourir } = await import('../src/modele/arbre');
    const d0 = nouveauDocument({ differentiels30: 1 });
    let diff = '';
    parcourir(d0.schema, (x) => {
      if (x.type === 'differentiel' && Number(x.proprietes.sensibilite) === 30) diff = x.id;
    });
    const pts = [1, 2, 3].map(() => N('bouton-poussoir'));
    const m = N('module', { nom: 'Alimentation' }, pts);
    const autre = N('disjoncteur', { calibre: 16 }, [N('cable', {}, [N('prise')])]);
    const tggf = N('cable', { typeCable: 'TGGF 4×2×0,8' });
    const ajout = (x: Noeud): Noeud =>
      x.id === diff
        ? { ...x, enfants: [...x.enfants, N('disjoncteur', { calibre: 10 }, [N('cable', {}, [m])]), autre] }
        : { ...x, enfants: x.enfants.map(ajout) };
    let schema = ajout(d0.schema);
    schema = cablerModule(
      insererDevantTous(schema, m.id, tggf, 0, (x) => x.type === 'bouton-poussoir'),
      tggf.id,
      'ponte',
    );
    const d = attribuer({ ...d0, schema }, [pts[0]!.id], autre.id, { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' });
    expect(n(d.schema, m.id).enfants.map((c) => [c.id, c.enfants.map((x) => x.id)])).toEqual([[tggf.id, [pts[1]!.id, pts[2]!.id]]]);
    expect(trouver(d.schema, pts[0]!.id)!.ancetres.some((a) => a.id === autre.id)).toBe(true);
    expect(n(d.schema, pts[0]!.id).enfants).toEqual([]);
  });
});

describe('fusion des câbles : seulement pour un point ponté (5/12/2026)', () => {
  it('supprimer le module Alimentation seul garde son TGGF', () => {
    const bp = N('bouton-poussoir');
    const tggf = N('cable', { typeCable: 'TGGF 4×2×0,8' }, [bp]);
    const m = N('module', { nom: 'Alimentation' }, [tggf]);
    const c = N('cable', {}, [m]);
    const r = supprimer(N('origine', {}, [N('disjoncteur', {}, [c])]), m.id, false);
    expect(n(r, c.id).enfants.map((x) => x.id)).toEqual([tggf.id]);
  });
  it('supprimer un bouton à côté d’un autre qui a son câble : ce câble reste', () => {
    const bp1 = N('bouton-poussoir');
    const bp2 = N('bouton-poussoir');
    const c2 = N('cable', { typeCable: 'TGGF 4×2×0,8' }, [bp2]);
    const c = N('cable', {}, [bp1, c2]);
    const r = supprimer(N('origine', {}, [N('disjoncteur', {}, [c])]), bp1.id, false);
    expect(n(r, c.id).enfants.map((x) => x.id)).toEqual([c2.id]);
  });
});

describe('Câbles depuis le module, point par point (5/12/2026 au soir)', () => {
  const tggf = () => N('cable', { typeCable: 'TGGF 4×2×0,8' });
  function bus(commun: boolean) {
    const bps = [1, 2, 3, 4].map(() => N('bouton-poussoir'));
    const alim = N('module', { nom: 'Alimentation' }, commun ? [tggf()] : []);
    if (commun) alim.enfants[0]!.enfants.push(...bps);
    else alim.enfants.push(...bps);
    const racine = N('origine', {}, [N('disjoncteur', { calibre: 20 }, [N('cable', {}, [alim])])]);
    return { racine, bps, alim };
  }
  /** Lignes du module : chaque câble du module, avec les points de sa chaîne. */
  function chaines(r: Noeud, moduleId: string): string[][] {
    return n(r, moduleId).enfants.map((l) => {
      const ids: string[] = [];
      const suivre = (x: Noeud) => {
        if (x.type !== 'cable') ids.push(x.id);
        x.enfants.forEach(suivre);
      };
      suivre(l);
      return ids;
    });
  }

  it('lampes posées depuis le plan : un câble séparé posé devant chacune part du module vers elle seule', () => {
    const lampes = [1, 2, 3].map(() => N('point-lumineux'));
    const mod = N('module', { nom: 'Module domotique' }, lampes);
    let r: Noeud = N('origine', {}, [N('disjoncteur', {}, [N('cable', {}, [mod])])]);
    for (const l of lampes) r = cableSepare(r, l.id, N('cable', { typeCable: 'XVB 3G1,5' })).racine;
    expect(n(r, mod.id).enfants.map((c) => [c.type, c.proprietes.typeCable, c.enfants.map((x) => x.id)])).toEqual(
      lampes.map((l) => ['cable', 'XVB 3G1,5', [l.id]]),
    );
    expect(formeCables(n(r, mod.id))).toBe('parPoint');
  });

  it('boutons pontés sur un câble : un TGGF posé devant un bouton coupe la boucle, il part avec ceux d’après', () => {
    const b = bus(true);
    const nouveau = tggf();
    const r = cableSepare(b.racine, b.bps[1]!.id, nouveau);
    expect(r.cable).toBe(nouveau.id);
    const [x, y] = [b.bps[0]!.id, b.bps[1]!.id];
    expect(chaines(r.racine, b.alim.id)).toEqual([[x], [y, b.bps[2]!.id, b.bps[3]!.id]]);
    // Posés dans l'ordre devant chaque bouton : un câble chacun, ordre et numéros gardés.
    const avant = numeroter(b.racine);
    let s = b.racine;
    for (const bp of b.bps) s = cableSepare(s, bp.id, tggf()).racine;
    expect(chaines(s, b.alim.id)).toEqual(b.bps.map((bp) => [bp.id]));
    expect(b.bps.map((bp) => numeroter(s).get(bp.id)?.numero)).toEqual(b.bps.map((bp) => avant.get(bp.id)?.numero));
    expect(trouver(r.racine, y)!.parent!.id).toBe(nouveau.id);
  });

  it('rez-de-chaussée et étage : deux TGGF depuis l’alimentation, chacun ponté vers ses boutons', () => {
    const b = bus(false);
    const ids = b.bps.map((x) => x.id);
    let r = cablerModule(b.racine, b.alim.id, 'parPoint');
    expect(choixPoint(r, ids[0]!)).toEqual({ ponter: false, separer: false });
    expect(choixPoint(r, ids[1]!)).toEqual({ ponter: true, separer: false });
    r = ponterDepuisAvant(r, ids[1]!);
    r = ponterDepuisAvant(r, ids[3]!);
    expect(chaines(r, b.alim.id)).toEqual([ids.slice(0, 2), ids.slice(2)]);
    expect(choixPoint(r, ids[1]!)).toEqual({ ponter: false, separer: true });
    expect(formeCables(n(r, b.alim.id))).toBeUndefined();
    expect(choixCables(r, ids[0]!)).toBe('aucune');
    // Chaque bouton garde son propre numéro.
    const num = numeroter(r);
    expect(new Set(ids.map((id) => num.get(id)?.numero)).size).toBe(4);
    // Un bouton ajouté depuis le plan reçoit son câble depuis le module ; les deux chaînes restent.
    const bp5 = N('bouton-poussoir');
    const avec5 = ajouterAuModule(r, b.alim.id, [bp5])!;
    expect(chaines(avec5, b.alim.id)).toEqual([ids.slice(0, 2), ids.slice(2), [bp5.id]]);
    // Suppr sur le dernier bouton du rez : la chaîne de l'étage ne bouge pas.
    const sans = supprimer(r, ids[1]!, false);
    expect(chaines(sans, b.alim.id)).toEqual([[ids[0]!], ids.slice(2)]);
  });

  it('tous pontés : un TGGF posé devant le 3e bouton coupe la chaîne en deux', () => {
    const b = bus(false);
    const ids = b.bps.map((x) => x.id);
    const debut = cableSepare(b.racine, ids[0]!, tggf()).racine;
    const ponte = cablerModule(cablerModule(debut, b.alim.id, 'parPoint'), b.alim.id, 'ponte');
    expect(chaines(ponte, b.alim.id)).toEqual([ids]);
    const nouveau = N('cable', { typeCable: 'TGGF 2×2×0,8' });
    const r = cableSepare(ponte, ids[2]!, nouveau).racine;
    expect(chaines(r, b.alim.id)).toEqual([ids.slice(0, 2), ids.slice(2)]);
    expect(n(r, b.alim.id).enfants[1]!.proprietes.typeCable).toBe('TGGF 2×2×0,8');
    // Et sans câble posé (clic droit « câble séparé ») : il garde son câble.
    const r2 = cableSepare(ponte, ids[2]!).racine;
    expect(chaines(r2, b.alim.id)).toEqual([ids.slice(0, 2), ids.slice(2)]);
    expect(n(r2, b.alim.id).enfants[1]!.proprietes.typeCable).toBe('TGGF 4×2×0,8');
  });

  it('lampes derrière un relais sur un câble partagé : un câble par lampe garde les relais', () => {
    const l1 = N('point-lumineux');
    const ka = N('relais', { type: 'relais', adresse: 'X1' }, [l1]);
    const l2 = N('point-lumineux');
    const partage = N('cable', { typeCable: 'XGB 3G1,5' }, [ka, l2]);
    const mod = N('module', { nom: 'Module domotique' }, [partage]);
    const racine = N('origine', {}, [N('disjoncteur', {}, [N('cable', {}, [mod])])]);
    // Clic droit sur la lampe derrière le relais : les choix de la ligne du relais.
    expect(choixPoint(racine, l1.id)).toEqual({ ponter: false, separer: true });
    const pose = cableSepare(racine, l1.id, N('cable', { typeCable: 'XVB 3G1,5' })).racine;
    expect(n(pose, mod.id).enfants.map((c) => [c.proprietes.typeCable, c.enfants.map((x) => x.type)])).toEqual([
      ['XVB 3G1,5', ['relais']],
      ['XGB 3G1,5', ['point-lumineux']],
    ]);
    const r = cablerModule(racine, mod.id, 'parPoint');
    expect(n(r, mod.id).enfants.map((c) => c.enfants.map((x) => x.type))).toEqual([['relais'], ['point-lumineux']]);
    expect(n(r, ka.id).enfants.map((x) => x.id)).toEqual([l1.id]);
  });

  it('boutons pontés : TGGF devant le 3e, il part avec le 4e ; « ponté » ne change plus le 4e (ordre et numéros gardés)', () => {
    const b = bus(true);
    const ids = b.bps.map((x) => x.id);
    const avant = numeroter(b.racine);
    let r = cableSepare(b.racine, ids[2]!, tggf()).racine;
    expect(chaines(r, b.alim.id)).toEqual([ids.slice(0, 2), ids.slice(2)]);
    expect(choixPoint(r, ids[3]!)).toEqual({ ponter: false, separer: true });
    r = ponterDepuisAvant(r, ids[3]!);
    expect(chaines(r, b.alim.id)).toEqual([ids.slice(0, 2), ids.slice(2)]);
    expect(ids.map((id) => numeroter(r).get(id)?.numero)).toEqual(ids.map((id) => avant.get(id)?.numero));
  });

  it('ponté depuis le point d’avant : sur le même câble que lui, au-dessus, jamais en chaîne (6/12/2026)', () => {
    const b = bus(false);
    const ids = b.bps.map((x) => x.id);
    let r = cableSepare(b.racine, ids[0]!, tggf()).racine;
    for (const id of ids.slice(1)) r = ponterDepuisAvant(r, id);
    const [cable] = n(r, b.alim.id).enfants;
    expect(n(r, b.alim.id).enfants).toHaveLength(1);
    expect(cable!.enfants.map((x) => [x.id, x.enfants.length])).toEqual(ids.map((id) => [id, 0]));
    expect(formeCables(n(r, b.alim.id))).toBe('ponte');
    expect(new Set(ids.map((id) => numeroter(r).get(id)?.numero)).size).toBe(4);
    // Le point d'avant sans câble : un câble du module pour les deux.
    const s = ponterDepuisAvant(b.racine, ids[1]!);
    expect(n(s, b.alim.id).enfants.map((x) => [x.type, x.enfants.map((y) => y.id)])).toEqual([
      ['cable', ids.slice(0, 2)],
      ['bouton-poussoir', []],
      ['bouton-poussoir', []],
    ]);
  });

  it('dossier d’avant le 6/12/2026 : la chaîne vers la droite passe sur un seul câble, dans le même ordre', () => {
    const b = bus(false);
    const ids = b.bps.map((x) => x.id);
    const lampe = N('point-lumineux');
    const tele = N('relais', { type: 'telerupteur' }, [lampe]);
    // alimentation → TGGF → BP1 (télérupteur côté bouton) → TGGF → BP2 → TGGF → BP3 ; BP4 par son câble.
    const [b1, b2, b3, b4] = b.bps.map((x) => ({ ...x }));
    const chaine = N('cable', { typeCable: 'TGGF 4×2×0,8' }, [
      { ...b1!, enfants: [N('cable', { typeCable: 'TGGF 4×2×0,8' }, [{ ...b2!, enfants: [N('cable', {}, [b3!])] }]), tele] },
    ]);
    const alim = { ...b.alim, enfants: [chaine, N('cable', { typeCable: 'TGGF 4×2×0,8' }, [b4!])] };
    const racine = N('origine', {}, [N('disjoncteur', {}, [N('cable', {}, [alim])])]);
    const r = pontsEnColonne(racine);
    expect(n(r, alim.id).enfants.map((c) => [c.id, c.enfants.map((x) => x.id)])).toEqual([
      [chaine.id, ids.slice(0, 3)],
      [alim.enfants[1]!.id, [ids[3]!]],
    ]);
    expect(n(r, ids[0]!).enfants.map((x) => x.id)).toEqual([tele.id]);
    // Les boutons à la suite : A1 à A4 (le télérupteur côté bouton n'est plus une branche à côté d'un pont).
    expect(ids.map((id) => numeroter(r).get(id)?.numero)).toEqual([1, 2, 3, 4]);
    // Rien à changer : le même schéma revient.
    expect(pontsEnColonne(r)).toBe(r);
  });

  it('Suppr sur un point qui a son câble à lui : le câble part avec lui', () => {
    const b = bus(false);
    const r = cablerModule(b.racine, b.alim.id, 'parPoint');
    const sans = supprimer(r, b.bps[1]!.id, false);
    expect(n(sans, b.alim.id).enfants).toHaveLength(3);
    expect(n(sans, b.alim.id).enfants.every((c) => c.enfants.length === 1)).toBe(true);
  });
});
