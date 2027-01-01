// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Montages tout faits du multifilaire libre : tout est relié, rien ne se chevauche, et la commande marche vraiment
// (on appuie, on relâche, on arrête, et on regarde quelles bobines collent et quel moteur est alimenté).

import { describe, expect, it } from 'vitest';
import { nouveauDocument } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { ElementLibre, FeuilleLibre } from '../src/modele/types';
import { boiteDe, conducteurDuNom, dessinDe, proprietesDe, SYMBOLES, symboleLibre } from '../src/multi/catalogue';
import { supprimer } from '../src/multi/actions';
import { segments } from '../src/multi/grille';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { elementSvg, zonesTextes } from '../src/multi/rendu';
import { contactsDe, repereDe } from '../src/multi/reperes';
import { bornesDe, boutsLibres, cleBorne, jonctions, reseauDe } from '../src/multi/reseau';
import { tronconEn, tronconLa } from '../src/multi/troncons';

/** « simple, direct » : le même, avec le neutre et la terre tout droit aux appareils. */
const feuille = (nom: string): FeuilleLibre[] => {
  const [cle, facon] = nom.split(', ');
  return feuillesDuMontage(
    { feuilles: [] },
    MONTAGES.find((m) => m.cle === cle)!,
    facon === 'direct' ? 'direct' : 'boite',
    facon === '0V à la terre',
  );
};
it('d’office, le neutre et la terre vont tout droit aux appareils', () => {
  const m = MONTAGES.find((x) => x.cle === 'simple')!;
  expect(feuillesDuMontage({ feuilles: [] }, m)[0]!.elements.some((e) => e.type === 'connexion')).toBe(false);
});
const LES_DEUX = MONTAGES.flatMap((m) => [
  [m.cle],
  ...(m.deuxFacons ? [[`${m.cle}, direct`]] : []),
  ...(m.aideALaTerre ? [[`${m.cle}, 0V à la terre`]] : []),
]);

/** Fait marcher la feuille : `presse` : repères des boutons appuyés ; `colle` : bobines collées juste avant. */
function marcher(
  f: FeuilleLibre[],
  presse: string[],
  colle: Set<string>,
  retard: Set<string> = new Set(),
): { colle: Set<string>; bornes: (r: string) => string[] } {
  const m = { feuilles: f };
  const elements = f.flatMap((x) => x.elements);
  const r = reseauDe(f);
  const ferme = (e: ElementLibre): boolean => {
    const s = symboleLibre(e.type)!;
    const repos = /-o($|-)|arret/.test(e.type);
    if (s.role === 'contact') {
      const actif = colle.has(repereDe(m, e)) && (!/travail/.test(e.type) || retard.has(repereDe(m, e)));
      return actif !== repos;
    }
    if (s.groupe === 'Boutons et capteurs') return presse.includes(e.repere!) !== repos;
    return true;
  };
  const parent = new Map<string, string>();
  const trouver = (a: string): string => (parent.has(a) ? trouver(parent.get(a)!) : a);
  for (const e of elements)
    (dessinDe(e)?.passages ?? []).forEach((p, i) => {
      // Commutateur 1 - 0 - 2 : « S1:0 » et « S1:1 », une position à la fois.
      const passe = e.type === 'commutateur-3' ? presse.includes(`${e.repere}:${i}`) : ferme(e);
      if (!passe) return;
      const [a, b] = [trouver(r.potentiels.get(cleBorne(e, p.a))!), trouver(r.potentiels.get(cleBorne(e, p.b))!)];
      if (a !== b) parent.set(a, b);
    });
  const noms = new Map<string, Set<string>>();
  for (const e of elements) {
    // « Réseau L1 » devant le compteur, « 1L1 » derrière un différentiel : le même conducteur.
    const ecrit = symboleLibre(e.type)?.conducteur?.(proprietesDe(e));
    const nom = conducteurDuNom(ecrit) ?? ecrit;
    if (!nom) continue;
    const g = trouver(r.potentiels.get(cleBorne(e, 0))!);
    noms.set(g, (noms.get(g) ?? new Set()).add(nom));
  }
  const de = (e: ElementLibre) =>
    bornesDe(e).map((b) => [...(noms.get(trouver(r.potentiels.get(cleBorne(e, b.rang))!)) ?? [])].sort().join('+'));
  const neuf = new Set(
    elements
      .filter((e) => symboleLibre(e.type)!.role === 'maitre' && symboleLibre(e.type)!.groupe === 'Commande')
      .filter((e) => de(e).join() === 'L1,N')
      .map((e) => e.repere!),
  );
  for (const s of noms.values()) expect([...s]).toHaveLength(1);
  return { colle: neuf, bornes: (nom) => de(elements.find((e) => e.repere === nom && !e.maitre)!) };
}
/** Laisse les relais se stabiliser ; un relais qui bat sans fin est une erreur. */
function stable(f: FeuilleLibre[], presse: string[], depart: Set<string> = new Set(), retard: Set<string> = new Set()) {
  let c = depart;
  for (let i = 0; i < 10; i++) {
    const n = marcher(f, presse, c, retard);
    if ([...n.colle].sort().join() === [...c].sort().join()) return n;
    c = n.colle;
  }
  throw new Error('la commande ne se stabilise pas');
}
const liste = (s: Set<string>) => [...s].sort().join(',');

describe('montages tout faits', () => {
  it.each(LES_DEUX)('%s : tout relié, dans la feuille, rien ne se chevauche', (cle) => {
    const m = { feuilles: feuille(cle) };
    expect(reseauDe(m.feuilles).courts.size).toBe(0);
    for (const f of m.feuilles) {
      // Le contact de repos d'un module peut rester libre.
      const libre = (b: { element: ElementLibre; nom: string }) =>
        /^(horloge|crepusculaire|thermostat)-module|^(horloge-astro|lecteur-badge)$|^(relais|automate)-/.test(b.element.type);
      expect(
        boutsLibres(f)
          .bornes.filter((b) => !libre(b))
          .map((b) => `${b.element.type} ${b.element.repere ?? ''} ${b.nom}`),
      ).toEqual([]);
      for (const e of f.elements) {
        const b = boiteDe(e);
        expect(b.x >= 0 && b.y >= 9 && b.x + b.l <= 277 && b.y + b.h <= 160, `${e.type} dans la feuille`).toBe(true);
        if (symboleLibre(e.type)!.role === 'contact') expect(repereDe(m, e), e.type).not.toBe('');
        for (const autre of f.elements) {
          if (autre === e) continue;
          // Le verrouillage mécanique tient deux contacteurs : il les touche forcément.
          if (e.type === 'verrouillage' || autre.type === 'verrouillage') continue;
          const c = boiteDe(autre);
          const croise = b.x < c.x + c.l - 0.1 && c.x < b.x + b.l - 0.1 && b.y < c.y + c.h - 0.1 && c.y < b.y + b.h - 0.1;
          expect(croise, `${e.type} ${e.repere ?? ''} sur ${autre.type} ${autre.repere ?? ''}`).toBe(false);
        }
        // Aucun fil ne traverse un appareil (le pointillé d'un verrouillage n'est qu'un lien mécanique).
        for (const w of e.type === 'verrouillage' ? [] : f.fils)
          for (const [p, q] of segments(w.points)) {
            const [x1, x2] = [Math.min(p[0], q[0]) * 2.5, Math.max(p[0], q[0]) * 2.5];
            const [y1, y2] = [Math.min(p[1], q[1]) * 2.5, Math.max(p[1], q[1]) * 2.5];
            const dedans = x2 > b.x + 0.1 && x1 < b.x + b.l - 0.1 && y2 > b.y + 0.1 && y1 < b.y + b.h - 0.1;
            expect(dedans, `fil ${JSON.stringify(w.points)} dans ${e.type} ${e.repere ?? ''}`).toBe(false);
          }
      }
      // Pas deux contacts d'une bobine avec les mêmes numéros.
      for (const e of f.elements) {
        const n = contactsDe(m, e.id)
          .map((c) => c.bornes)
          .filter(Boolean);
        expect(new Set(n).size).toBe(n.length);
      }
    }
  });

  it.each(LES_DEUX)('%s : son explication est dans la feuille et ne touche rien', (cle) => {
    const [f] = feuille(cle);
    const n = f!.notes[0]!;
    const lignes = n.texte!.split('\n');
    const z = { x: n.x, y: n.y - 2.4, l: Math.max(...lignes.map((l) => l.length)) * 1.2, h: lignes.length * 3 };
    expect(z.x + z.l).toBeLessThan(277);
    expect(z.y + z.h).toBeLessThan(161);
    for (const e of f!.elements) {
      const b = boiteDe(e);
      expect(b.x < z.x + z.l && z.x < b.x + b.l && b.y < z.y + z.h && z.y < b.y + b.h, e.type).toBe(false);
    }
    for (const w of f!.fils)
      for (const [p, q] of segments(w.points)) {
        const [x1, x2] = [Math.min(p[0], q[0]) * 2.5, Math.max(p[0], q[0]) * 2.5];
        const [y1, y2] = [Math.min(p[1], q[1]) * 2.5, Math.max(p[1], q[1]) * 2.5];
        expect(x2 > z.x && x1 < z.x + z.l && y2 > z.y && y1 < z.y + z.h, JSON.stringify(w.points)).toBe(false);
      }
  });

  it.each(MONTAGES.map((m) => [m.cle]))('%s : ajouté deux fois, son explication parle des repères de sa feuille', (cle) => {
    const montage = MONTAGES.find((x) => x.cle === cle)!;
    const un = feuillesDuMontage({ feuilles: [] }, montage);
    const deux = feuillesDuMontage({ feuilles: un }, montage);
    const reperes = (f: FeuilleLibre[]) => new Set(f.flatMap((x) => x.elements.map((e) => e.repere)));
    const cites = (f: FeuilleLibre[]) => f[0]!.notes[0]!.texte!.match(/\b[A-Z]{1,2}\d+\b/g) ?? [];
    const [a, b] = [reperes(un), reperes(deux)];
    cites(un).forEach((x, i) => a.has(x) && expect(b.has(cites(deux)[i]), `${x} devient ${cites(deux)[i]}`).toBe(true));
  });

  it.each(MONTAGES.map((m) => [m.cle]))('%s : dans un grand dossier, un repère comme KM12 ne touche aucun fil', (cle) => {
    const montage = MONTAGES.find((x) => x.cle === cle)!;
    const un = feuillesDuMontage({ feuilles: [] }, montage);
    const lettres = new Set(un.flatMap((f) => f.elements.map((e) => /^([A-Z]+)\d+$/.exec(e.repere ?? '')?.[1])).filter(Boolean));
    const pris = [...lettres].flatMap((x, i) =>
      Array.from({ length: 11 }, (_, k): ElementLibre => ({
        id: `p${i}-${k}`,
        type: 'bobine',
        x: 4 * i,
        y: 9 + 5 * k,
        repere: `${x}${k + 1}`,
      })),
    );
    const avant: FeuilleLibre = { id: 'avant', titre: '', elements: pris, fils: [], notes: [] };
    const m = { feuilles: [avant, ...feuillesDuMontage({ feuilles: [avant] }, montage)] };
    const touches: string[] = [];
    for (const f of m.feuilles.slice(1))
      for (const e of f.elements) {
        // Son repère, et les renvois vers ses contacts (écrits en 1,6).
        const ecrits = elementSvg(m, e)
          .split('<text')
          .filter((x) => x.includes('font-size="1.6"') || (/font-weight/.test(x) && x.includes(`>${repereDe(m, e)}<`)));
        for (const z of zonesTextes(ecrits.map((x) => `<text${x}`).join('')))
          for (const w of f.fils)
            for (const [p, q] of segments(w.points)) {
              const [x1, x2] = [Math.min(p[0], q[0]) * 2.5, Math.max(p[0], q[0]) * 2.5];
              const [y1, y2] = [Math.min(p[1], q[1]) * 2.5, Math.max(p[1], q[1]) * 2.5];
              if (x2 > z.x && x1 < z.x + z.l && y2 > z.y && y1 < z.y + z.h) touches.push(`${repereDe(m, e)} ${e.x},${e.y} / ${p} ${q}`);
            }
      }
    expect(touches).toEqual([]);
  });

  it.each(MONTAGES.map((m) => [m.cle]))('%s : aucun fil couché sur un autre', (cle) => {
    const doubles: string[] = [];
    for (const f of feuille(cle)) {
      const vus = new Map<string, string>();
      for (const w of f.fils)
        for (const [p, q] of segments(w.points)) {
          const n = Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
          for (let i = 0; i < n; i++) {
            const c = [p[0] + Math.sign(q[0] - p[0]) * (i + 0.5), p[1] + Math.sign(q[1] - p[1]) * (i + 0.5)].join();
            if (vus.has(c)) doubles.push(c);
            vus.set(c, w.id);
          }
        }
    }
    expect(doubles).toEqual([]);
  });

  it('démarrage direct : marche, maintien, arrêt', () => {
    const f = feuille('direct');
    expect(liste(stable(f, []).colle)).toBe('');
    const appui = stable(f, ['S2']);
    expect(liste(appui.colle)).toBe('KM1');
    const lache = stable(f, [], appui.colle);
    expect(liste(lache.colle)).toBe('KM1');
    expect(lache.bornes('M1')).toEqual(['L1', 'L2', 'L3', 'PE']);
    expect(liste(stable(f, ['S1'], lache.colle).colle)).toBe('');
    expect(stable(f, []).bornes('M1')).toEqual(['', '', '', 'PE']);
  });

  it('deux sens : phases échangées, jamais les deux contacteurs ensemble', () => {
    const f = feuille('deux-sens');
    const avant = stable(f, [], stable(f, ['S2']).colle);
    expect(liste(avant.colle)).toBe('KM1');
    expect(avant.bornes('M1')).toEqual(['L1', 'L2', 'L3', 'PE']);
    // Appuyer sur l'autre sens en marche : verrouillé.
    expect(liste(stable(f, ['S3'], avant.colle).colle)).toBe('KM1');
    const arriere = stable(f, [], stable(f, ['S3']).colle);
    expect(liste(arriere.colle)).toBe('KM2');
    expect(arriere.bornes('M1')).toEqual(['L3', 'L2', 'L1', 'PE']);
    expect(liste(stable(f, ['S1'], arriere.colle).colle)).toBe('');
  });

  // Marche avant : U1 avec V2, V1 avec W2, W1 avec U2 (l'autre ordre donne une forte pointe de courant).
  it('étoile puis triangle : W2 U2 V2 ensemble, puis sur L2 L3 L1', () => {
    const f = feuille('etoile-triangle');
    const depart = stable(f, [], stable(f, ['S2']).colle);
    expect(liste(depart.colle)).toBe('KM1,KM3,KT1');
    expect(depart.bornes('M1')).toEqual(['L1', 'L2', 'L3', 'PE', '', '', '']);
    const fin = stable(f, [], depart.colle, new Set(['KT1']));
    expect(liste(fin.colle)).toBe('KM1,KM2,KT1');
    expect(fin.bornes('M1')).toEqual(['L1', 'L2', 'L3', 'PE', 'L2', 'L3', 'L1']);
    expect(liste(stable(f, ['S1'], fin.colle).colle)).toBe('');
  });

  it('télérupteur : chaque poussoir le commande, son contact allume les deux lampes', () => {
    const f = feuille('telerupteur');
    for (const s of ['S1', 'S2', 'S3']) expect(liste(stable(f, [s]).colle)).toBe('KA1');
    expect(stable(f, []).bornes('E1')).toEqual(['', 'N']);
    const m = marcher(f, [], new Set(['KA1']));
    expect([m.bornes('E1'), m.bornes('E2')]).toEqual([
      ['L1', 'N'],
      ['L1', 'N'],
    ]);
  });

  it('horloge : en manuel tout de suite, en automatique par l’horloge, rien à zéro', () => {
    const f = feuille('horloge');
    // L'horloge est toujours alimentée ; son contact suit ici sa bobine : alimentée, il est fermé.
    expect(liste(marcher(f, [], new Set()).colle)).toBe('KT1');
    expect(liste(marcher(f, ['S1:0'], new Set()).colle)).toBe('KM1,KT1');
    expect(liste(marcher(f, ['S1:1'], new Set()).colle)).toBe('KT1');
    const auto = marcher(f, ['S1:1'], new Set(['KT1', 'KM1']));
    expect(liste(auto.colle)).toBe('KM1,KT1');
    expect(auto.bornes('E2')).toEqual(['L1', 'N']);
  });

  it('trois contacteurs sur une horloge : les trois rangées ensemble, chacune répartie sur les trois phases', () => {
    const f = feuille('rangees');
    expect(f.map((x) => x.titre.split(', ').at(-1))).toEqual(['puissance', 'commande']);
    expect(liste(marcher(f, [], new Set()).colle)).toBe('KT1');
    expect(marcher(f, [], new Set()).bornes('E1')).toEqual(['', '']);
    const jour = stable(f, [], new Set(['KT1']));
    expect(liste(jour.colle)).toBe('KM1,KM2,KM3,KT1');
    for (const k of [0, 3, 6]) for (const i of [1, 2, 3]) expect(jour.bornes(`E${k + i}`), `E${k + i}`).toEqual([`L${i}`, 'N']);
  });

  it('départs : du compteur au différentiel, et de la cabine à chaque tableau, sur les bons conducteurs', () => {
    const c = marcher(feuille('depart-compteur'), [], new Set());
    expect(c.bornes('P1')).toEqual(['L1', 'L2', 'L3', 'N', 'L1', 'L2', 'L3', 'N']);
    expect(c.bornes('Q1')).toEqual(c.bornes('P1').flatMap((x, i) => (i < 4 ? [x, x] : [])));
    const f = feuille('depart-cabine');
    const r = reseauDe(f);
    for (const e of f[0]!.elements.filter((x) => x.type === 'tableau'))
      expect(
        bornesDe(e)
          .filter((b) => b.cote === 'haut')
          .map((b) => r.conducteurs.get(r.potentiels.get(cleBorne(e, b.rang))!)),
      ).toEqual(['L1', 'L2', 'L3', 'N', 'PE']);
  });

  it('variateur et alimentation 24 V : entrées et sorties au bon endroit', () => {
    const v = marcher(feuille('variateur'), [], new Set());
    expect(v.bornes('U1').slice(0, 4)).toEqual(['L1', 'L2', 'L3', 'PE']);
    expect(v.bornes('M1')).toEqual(['', '', '', 'PE']);
    expect(marcher(feuille('alimentation'), [], new Set()).bornes('T1')).toEqual(['L1', 'N', 'PE', '+24V', '0V']);
  });
});

/** Traits dessinés, en pas de grille : longueur totale. */
const longueur = (f: FeuilleLibre) =>
  f.fils.flatMap((w) => segments(w.points)).reduce((s, [a, b]) => s + Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), 0);
const sans = (f: FeuilleLibre, ...reperes: string[]) =>
  supprimer(f, new Set(f.elements.filter((e) => reperes.includes(e.repere!)).map((e) => e.id)));

describe('supprimer un appareil avec ses lignes', () => {
  // Trois poussoirs, dans tous les ordres : le dernier de la rangée, celui du milieu, ou le premier.
  it.each([['S1'], ['S2'], ['S3'], ['S3', 'S2'], ['S2', 'S3'], ['S1', 'S2'], ['S2', 'S1'], ['S1', 'S3']])(
    'télérupteur sans %s %s : aucune ligne en trop, les autres poussoirs commandent toujours',
    (...partis) => {
      const avant = feuille('telerupteur')[0]!;
      const libres = (f: FeuilleLibre) => boutsLibres(f).fils.map((x) => String(x.point));
      const unParUn = partis.filter(Boolean).reduce((f, r) => sans(f, r), avant);
      const ensemble = sans(avant, ...partis);
      expect(longueur(ensemble)).toBe(longueur(unParUn));
      for (const f of [unParUn, ensemble]) {
        expect(longueur(f)).toBeLessThan(longueur(avant));
        expect(boutsLibres(f).bornes).toEqual([]);
        expect(libres(f).filter((p) => !libres(avant).includes(p))).toEqual([]);
        for (const s of ['S1', 'S2', 'S3'].filter((x) => !partis.includes(x))) expect(liste(stable([f], [s]).colle)).toBe('KA1');
        expect(marcher([f], [], new Set(['KA1'])).bornes('E2')).toEqual(['L1', 'N']);
      }
    },
  );

  it.each(MONTAGES.flatMap((m) => feuillesDuMontage({ feuilles: [] }, m).map((_, i): [string, number] => [m.cle, i])))(
    'montage %s, feuille %i : enlever n’importe quel appareil ne laisse aucun bout de ligne neuf, et ne coupe rien d’autre',
    (cle, i) => {
      const f = feuille(cle)[i]!;
      const avant = new Set(boutsLibres(f).fils.map((x) => String(x.point)));
      const r1 = reseauDe([f]);
      for (const e of f.elements) {
        const g = supprimer(f, new Set([e.id]));
        const neufs = boutsLibres(g).fils.map((x) => String(x.point));
        expect(
          neufs.filter((p) => !avant.has(p)),
          `sans ${e.type} ${e.repere ?? ''}`,
        ).toEqual([]);
        // Les bornes des autres restent reliées entre elles comme avant (sauf si c'est leur arrivée qui part).
        // Une petite borne enlevée sépare vraiment ses fils.
        if (/^(potentiel|terre|connexion)$/.test(e.type)) continue;
        const r2 = reseauDe([g]);
        const groupes = new Map<string, Set<string>>();
        for (const x of g.elements)
          for (const b of bornesDe(x)) {
            const p = r1.potentiels.get(cleBorne(x, b.rang))!;
            groupes.set(p, (groupes.get(p) ?? new Set()).add(r2.potentiels.get(cleBorne(x, b.rang))!));
          }
        for (const s of groupes.values()) expect(s.size, `sans ${e.type} ${e.repere ?? ''}`).toBe(1);
      }
    },
  );

  it('une ligne : la partie jusqu’aux raccordements ; une barre garde le reste', () => {
    const f = feuille('telerupteur')[0]!;
    for (const w of f.fils)
      for (const [a, b] of segments(w.points)) {
        const chemin = tronconEn(f, w.id, ((a[0] + b[0]) / 2) * 2.5, ((a[1] + b[1]) / 2) * 2.5)!;
        expect(tronconLa(f, chemin)).toBe(true);
        const g = supprimer(f, new Set([w.id]), new Map([[w.id, chemin]]));
        const l = segments(chemin).reduce((s, [p, q]) => s + Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]), 0);
        expect(longueur(g)).toBe(longueur(f) - l);
        expect(tronconLa(g, chemin)).toBe(false);
        // Ses deux bouts : une borne, un raccordement ou un bout libre ; jamais un simple coin.
        const noeuds = [
          ...jonctions(f),
          ...f.elements.flatMap((e) => bornesDe(e).map((x) => x.point)),
          ...boutsLibres(f).fils.map((x) => x.point),
        ];
        for (const p of [chemin[0]!, chemin.at(-1)!]) expect(noeuds.map(String)).toContain(String(p));
      }
  });

  it('fils pontés de borne à borne : enlever un poussoir ne coupe pas les suivants', () => {
    const p = (id: string, x: number): ElementLibre => ({ id, type: 'poussoir-f', x, y: 20, repere: id });
    const f: FeuilleLibre = {
      id: 'f',
      titre: '',
      elements: [{ id: 'l', type: 'potentiel', x: 5, y: 20 }, p('A', 10), p('B', 20), p('C', 30)],
      fils: [
        {
          id: '1',
          points: [
            [5, 20],
            [10, 20],
          ],
        },
        {
          id: '2',
          points: [
            [10, 20],
            [20, 20],
          ],
        },
        {
          id: '3',
          points: [
            [20, 20],
            [30, 20],
          ],
        },
      ],
      notes: [],
    };
    expect(longueur(sans(f, 'B'))).toBe(25);
    expect(longueur(sans(f, 'C'))).toBe(15);
    expect(longueur(sans(f, 'B', 'C'))).toBe(5);
    expect(longueur(sans(f, 'A', 'B', 'C'))).toBe(0);
  });
});

describe('enregistrer et relire', () => {
  const relu = (feuilles: FeuilleLibre[]) =>
    lireTexte(versTexte({ ...nouveauDocument(), multiLibre: { feuilles, numerosFils: true, sansCouleurs: true } })).document.multiLibre;

  it.each(MONTAGES.map((m) => [m.cle]))('montage %s : à l’identique', (cle) => {
    const f = feuille(cle);
    expect(relu(f)).toEqual({ feuilles: f, numerosFils: true, sansCouleurs: true });
  });

  it('chaque symbole, tourné, en miroir et avec toutes ses cases changées', () => {
    expect(new Set(SYMBOLES.map((s) => s.type)).size).toBe(SYMBOLES.length);
    const elements = SYMBOLES.map((s, i): ElementLibre => {
      const p: Record<string, string | number | boolean> = {};
      for (const c of s.champs)
        p[c.cle] = c.genre === 'oui-non' ? s.defauts[c.cle] !== true : c.genre === 'choix' ? c.choix!.at(-1)!.valeur : `x${i} é "&<`;
      return {
        id: `e${i}`,
        type: s.type,
        x: (i % 10) * 10,
        y: 10 + i,
        rot: 90,
        miroir: true,
        ...(s.lettre ? { repere: `${s.lettre}${i}` } : {}),
        ...(s.champs.length ? { p } : {}),
      };
    });
    const f: FeuilleLibre = {
      id: 'f',
      titre: 'Tout',
      elements,
      fils: [
        {
          id: 'w',
          points: [
            [0, 0],
            [5, 0],
            [5, 5],
          ],
          conducteur: '+',
          numero: '24V1',
        },
      ],
      notes: [],
    };
    expect(relu([f])!.feuilles).toEqual([f]);
    // Et le dessin tient avec ces réglages.
    for (const e of elements) expect(dessinDe(e)!.svg, e.type).not.toMatch(/NaN|undefined/);
  });
});
