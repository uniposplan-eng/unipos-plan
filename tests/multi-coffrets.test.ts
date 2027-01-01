// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : le coffret autour des appareils d'un tableau, la cabine autour de son TGBT, et la fiche du câble
// (section, longueur, pose), demandés le 28/12/2026.

import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../src/modele/types';
import { cableDuFil, cableDuTableau } from '../src/multi/cables';
import { boiteDe, dessinDe } from '../src/multi/catalogue';
import { bornesDe } from '../src/multi/reseau';
import { lignesDuCable } from '../src/multi/catalogue-base';
import { apresLaCabine, coffretsDe, type Coffret } from '../src/multi/coffrets';
import { demarrer, mettre, preparer } from '../src/multi/essai';
import { essaiSvg } from '../src/multi/essai-rendu';
import { lireMultiLibre } from '../src/multi/fichier';
import { MONTAGES } from '../src/multi/montages';
import { placerPartout } from '../src/multi/placer';
import { feuilleSvg, zonesTextes } from '../src/multi/rendu';

type P = NonNullable<ElementLibre['p']>;
const QUATRE: P = { poles: 4, neutre: true };
const TD: P = { entree: 'tri', terre: true };

class Feuille {
  f: FeuilleLibre = { id: 'f', titre: '', elements: [], fils: [], notes: [] };
  e = (id: string) => this.f.elements.find((x) => x.id === id)!;
  /** Lâché sur cet appareil, ou `dy` mm sous lui. */
  poser(id: string, type: string, p: P, sur?: string, dy = 0): this {
    const b = sur ? boiteDe(this.e(sur)) : { x: 60, y: 22, l: 0, h: 0 };
    const [x, y] = [b.x + b.l / 2, dy ? b.y + b.h + dy : b.y + b.h / 2];
    const m: MultiLibre = { feuilles: [this.f] };
    this.f = placerPartout(m, this.f, { id, type, x: 0, y: 0, repere: id, p }, x, y, { relier: true, large: false }).feuille;
    return this;
  }
  regler(id: string, p: P): this {
    this.f = { ...this.f, elements: this.f.elements.map((x) => (x.id === id ? { ...x, p: { ...x.p, ...p } } : x)) };
    return this;
  }
  coffrets = (): Coffret[] => coffretsDe(this.f, (e) => boiteDe(e).x - 12);
  svg = () => feuilleSvg({ feuilles: [this.f] }, this.f);
}
/** Un point est dans un cadre (coins à angle droit). */
const dans = (c: Coffret, x: number, y: number): boolean => {
  let n = 0;
  c.contour.forEach(([x1, y1], i) => {
    const [x2, y2] = c.contour[(i + 1) % c.contour.length]!;
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) n++;
  });
  return n % 2 === 1;
};
const contient = (c: Coffret, e: ElementLibre): boolean => {
  const b = boiteDe(e);
  return [0.1, b.l / 2, b.l - 0.1].every((dx) => [0.1, b.h - 0.1].every((dy) => dans(c, b.x + dx, b.y + dy)));
};
const horsDe = (c: Coffret, e: ElementLibre): boolean => {
  const b = boiteDe(e);
  return [0.1, b.l / 2, b.l - 0.1].every((dx) => [0.1, b.h / 2, b.h - 0.1].every((dy) => !dans(c, b.x + dx, b.y + dy)));
};

const unDepart = () =>
  new Feuille()
    .poser('T1', 'cabine-ht', { neutre: true, terre: true })
    .poser('TGBT', 'tableau', TD, 'T1', 12)
    .poser('Q1', 'interrupteur-sectionneur', QUATRE, 'TGBT')
    .poser('Q2', 'disjoncteur', QUATRE, 'Q1')
    .poser('TDP', 'tableau', TD, 'Q2', 12);
const cabine = () => unDepart().poser('Q3', 'disjoncteur', QUATRE, 'Q1').poser('TD2', 'tableau', TD, 'Q3', 12);

describe('multifilaire libre : coffrets', () => {
  it('le TGBT entoure sa coupure et ses départs ; la cabine entoure le transformateur et le TGBT ; les autres tableaux sont dehors', () => {
    const d = cabine();
    const [tgbt, ht] = [d.coffrets().find((c) => c.id === 'TGBT')!, d.coffrets().find((c) => c.id === 'T1')!];
    expect(d.coffrets()).toHaveLength(2);
    for (const id of ['Q1', 'Q2', 'Q3']) expect(contient(tgbt, d.e(id)), id).toBe(true);
    for (const id of ['T1', 'Q1', 'Q2', 'Q3']) expect(contient(ht, d.e(id)) || id === 'T1', id).toBe(true);
    for (const id of ['TDP', 'TD2']) for (const c of [tgbt, ht]) expect(horsDe(c, d.e(id)), id).toBe(true);
    expect([...tgbt.sorties.keys()].sort()).toEqual(['Q2', 'Q3']);
    expect(d.svg()).toContain('>Cabine haute tension<');
    expect(d.f.format).toBeUndefined();
  });

  it('« Terres de la cabine » : dessinées au-dessus de la coupure, dans la cabine, sans changer un seul fil', () => {
    const [sans, avec] = [cabine(), cabine().regler('T1', { terres: 'separees' })];
    expect(avec.f.fils.length).toBe(sans.f.fils.length);
    expect(bornesDe(avec.e('T1')).map((b) => [b.nom, b.point])).toEqual(bornesDe(sans.e('T1')).map((b) => [b.nom, b.point]));
    const ht = avec.coffrets().find((c) => c.id === 'T1')!;
    expect(contient(ht, avec.e('T1'))).toBe(true);
    // Deux points pleins (neutre et fil de terre), et le fil de terre part de là : une patte de moins vers le transformateur.
    const pleins = (d: Feuille) => dessinDe(d.e('T1'))!.svg.split('r="0.5"').length - 1;
    expect([pleins(sans), pleins(avec)]).toEqual([0, 2]);
    for (const p of [{ terre: false }, { neutre: false }, { terre: false, neutre: false }] as P[]) {
      const e: ElementLibre = { id: 'x', type: 'cabine-ht', x: 0, y: 0, p: { neutre: true, terre: true, terres: 'separees', ...p } };
      expect(dessinDe(e)!.svg).not.toContain('NaN');
      expect(pleins({ e: () => e } as unknown as Feuille)).toBe(p.terre === false && p.neutre === false ? 0 : 1);
    }
  });

  it('les barres qui attendent leurs départs sont déjà dans le coffret', () => {
    const f = new Feuille().poser('T1', 'cabine-ht', { terre: true }).poser('TGBT', 'tableau', TD, 'T1', 12);
    f.poser('Q1', 'interrupteur-sectionneur', QUATRE, 'TGBT');
    const c = f.coffrets().find((k) => k.id === 'TGBT')!;
    const barres = f.f.fils.filter((w) => w.points.length === 2 && w.points[0]![1] === w.points[1]![1]);
    expect(barres).toHaveLength(5);
    for (const w of barres) for (const p of w.points) expect(dans(c, p[0] * 2.5, p[1] * 2.5)).toBe(true);
  });
  it('pendant l’essai, le courant se voit aussi là où les fils entrent dans le coffret', () => {
    const f = cabine().f;
    const m = { feuilles: [f] };
    const x = preparer([f]);
    const b = boiteDe(f.elements.find((e) => e.id === 'TGBT')!);
    // Les trois phases du bout de fil dessiné dans le coffret du TGBT.
    const entree = (v: ReturnType<typeof demarrer>) =>
      essaiSvg(m, f, v, () => 0).split(`V${Math.round(b.h * 100) / 100}" fill="none" stroke="#e8590c"`).length - 1;
    expect(entree(demarrer(x))).toBe(3);
    // Q1 ouvert : ce qui est au-dessus de lui reste sous tension.
    expect(entree(mettre(x, demarrer(x).etat, 'Q1', 1))).toBe(3);
  });
  it('« Hors de la cabine » ne concerne que le tableau nourri par la cabine', () => {
    const d = cabine();
    expect(['TGBT', 'TDP', 'TD2', 'Q1'].map((id) => apresLaCabine(d.f, d.e(id)))).toEqual([true, false, false, false]);
  });
  it('à l’essai, un tableau ouvert dont rien ne dit d’où il vient est la source, bout de fil compris', () => {
    const f = new Feuille().poser('TGBT', 'tableau', TD).poser('Q1', 'interrupteur-sectionneur', QUATRE, 'TGBT').f;
    const svg = essaiSvg({ feuilles: [f] }, f, demarrer(preparer([f])), () => 0);
    expect(svg).toContain('class="coffret"');
    expect(svg.split('0V').filter((x) => /^[\d.]+" fill="none" stroke="#e8590c"/.test(x))).toHaveLength(3);
  });
  it('un TGBT hors de la cabine garde son coffret, la cabine le sien', () => {
    const d = cabine().regler('TGBT', { horsCabine: true });
    expect(d.coffrets().map((c) => c.id)).toEqual(['TGBT']);
  });

  it('un tableau alimenté par le TGBT s’ouvre à son tour : sa coupure, ses barres et ses départs dans son coffret', () => {
    const d = unDepart()
      .poser('Q10', 'interrupteur-sectionneur', QUATRE, 'TDP')
      .poser('Q11', 'disjoncteur', QUATRE, 'Q10')
      .poser('Q12', 'disjoncteur', QUATRE, 'Q10');
    const td = d.coffrets().find((c) => c.id === 'TDP')!;
    for (const id of ['Q10', 'Q11', 'Q12']) expect(contient(td, d.e(id)), id).toBe(true);
    expect(horsDe(td, d.e('Q2'))).toBe(true);
  });

  it('une lampe ou une prise n’est jamais dans le coffret, même à côté d’un appareil plus bas', () => {
    const d = new Feuille()
      .poser('TD', 'tableau', TD)
      .poser('Q1', 'differentiel', QUATRE, 'TD')
      .poser('Q2', 'disjoncteur', { poles: 2, neutre: true }, 'Q1')
      .poser('Q3', 'disjoncteur', { poles: 2, neutre: true }, 'Q1')
      .poser('E1', 'lampe', {}, 'Q2', 8)
      .poser('KM', 'contact-f', {}, 'Q3', 8);
    const [c] = d.coffrets();
    for (const id of ['Q1', 'Q2', 'Q3', 'KM']) expect(contient(c!, d.e(id)), id).toBe(true);
    expect(horsDe(c!, d.e('E1'))).toBe(true);
  });

  it('dans les montages tout faits, aucun récepteur n’est dans un coffret', () => {
    for (const x of MONTAGES) {
      for (const facon of ['direct', 'boite'] as const)
        for (const k of [x.faire(facon)].flat()) {
          const f: FeuilleLibre = { id: 'f', titre: '', elements: k.elements, fils: k.fils, notes: [] };
          for (const c of coffretsDe(f, (e) => boiteDe(e).x - 12))
            for (const e of f.elements.filter((v) => ['lampe', 'prise', 'moteur', 'appareil'].includes(v.type)))
              expect(horsDe(c, e), `${x.cle} ${e.repere}`).toBe(true);
        }
    }
  });
});

describe('multifilaire libre : la fiche du câble', () => {
  it('écrit seulement ce qui est rempli', () => {
    expect(lignesDuCable({})).toEqual([]);
    expect(lignesDuCable({ cable: 'XVB 3G2,5' })).toEqual(['XVB 3G2,5']);
    expect(lignesDuCable({ cable: 'EXVB', section: '5G70', longueur: '60', pose: 'souterrain' })).toEqual([
      'EXVB 5G70',
      '60 m',
      'souterrain',
    ]);
    expect(lignesDuCable({ longueur: '12.5' })).toEqual(['12,5 m']);
  });

  it('entre deux tableaux : une seule fiche, celle du départ, écrite sous les cadres et lisible', () => {
    const d = cabine()
      .regler('Q2', { cable: 'EXVB', section: '5G70', longueur: '60', pose: 'souterrain' })
      .regler('Q3', { cable: 'EXVB', section: '5G16', longueur: '40', pose: 'souterrain' });
    expect(cableDuTableau(d.f, d.e('TDP'))?.id).toBe('Q2');
    expect(cableDuTableau(d.f, d.e('TGBT'))?.id).toBe('T1');
    const [bas, tete] = [boiteDe(d.e('Q2')), boiteDe(d.e('TDP'))];
    const fil = d.f.fils.find(
      (w) => w.points.some((p) => p[1] * 2.5 === bas.y + bas.h) && w.points.every((p) => p[1] * 2.5 >= bas.y + bas.h),
    )!;
    expect(cableDuFil(d.f, fil.id)?.id).toBe('Q2');
    const svg = d.svg();
    for (const s of ['EXVB 5G70', '60 m', '40 m', 'EXVB 5G16']) expect(svg.split(`>${s}<`), s).toHaveLength(2);
    const zones = zonesTextes(svg);
    const cable = zones[[...svg.matchAll(/<text [^>]*>([^<]*)</g)].findIndex((x) => x[1] === '60 m')]!;
    const cadres = d.coffrets().map((c) => Math.max(...c.contour.map((p) => p[1])));
    expect(cable.y).toBeGreaterThan(Math.max(...cadres) + 1);
    expect(cable.y + cable.h).toBeLessThan(tete.y);
  });

  it('les barres d’un tableau ne sont pas un câble', () => {
    const d = cabine();
    const barre = d.f.fils.find((w) => w.points.length === 2 && w.points[0]![1] === w.points[1]![1])!;
    expect(cableDuFil(d.f, barre.id)).toBeUndefined();
  });

  it('se relit du fichier comme elle a été écrite', () => {
    const d = cabine().regler('Q2', { cable: 'EXVB', section: '5G70', longueur: '60', pose: 'souterrain' });
    const relu = lireMultiLibre(JSON.parse(JSON.stringify({ feuilles: [d.f] }))).multiLibre!;
    expect(relu.feuilles[0]!.elements.find((e) => e.id === 'Q2')!.p).toMatchObject({
      cable: 'EXVB',
      section: '5G70',
      longueur: '60',
      pose: 'souterrain',
    });
  });
});
