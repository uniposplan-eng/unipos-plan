// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Domotique créée dans le schéma, puis lampes et commandes posées et reliées au hasard comme sur le
// plan (essai de la nuit du 23/11/2026) : à chaque geste, rien ne se perd, ranger deux fois ne change
// rien, les numéros suivent l'ordre des liaisons et le télérupteur est là seulement s'il est choisi.
import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import type { DomotiquePrevue } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { basculerDansDossier } from '../src/editeur/commande-domotique';
import { construireDomotique, rangerLignesDomotique } from '../src/plan/domotique-plan';
import { attribuer, domotiqueDuSchema, entreeDomotique } from '../src/plan/raccorder';

const DEFAUTS = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' };

/** Hasard qui se rejoue toujours pareil (une graine par forme). */
function hasard(graine: number) {
  let x = graine;
  return (n: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
}

/** Le dessin du schéma sans les identifiants des relais (refaits à chaque rangement). */
function signature(n: Noeud): string {
  const p = { ...n.proprietes };
  return `${n.type}${n.type === 'relais' ? '' : ':' + n.id}${JSON.stringify(p)}[${n.enfants.map(signature).join(',')}]`;
}

function dump(n: Noeud, r: ReturnType<typeof numeroter>, ind = ''): string {
  const q = r.get(n.id);
  const ici =
    ['module', 'relais', 'point-lumineux', 'bouton-poussoir', 'unite-commande'].includes(n.type) ||
    n.enfants.some((e) => e.type === 'module');
  return (
    (ici ? '\n' + ind + n.type + ' ' + String(n.proprietes.adresse ?? '') + ' ' + (q?.circuit ?? '') + (q?.numero ?? '') : '') +
    n.enfants.map((e) => dump(e, r, ind + '  ')).join('')
  );
}
const FORMES: DomotiquePrevue[] = [];
for (const boutons of ['bus-apart', 'bus-module', 'sans-fil'] as const)
  for (const telerupteur of [false, true]) {
    FORMES.push({ alimentation: 'un', boutons, circuitsLampes: 1, telerupteur });
    for (const k of [1, 2, 3]) FORMES.push({ alimentation: 'separe', boutons, circuitsLampes: k, telerupteur });
  }
// Module « Alimentation » seul, télérupteur toujours (24/11/2026).
FORMES.push({ alimentation: 'un', boutons: 'alimentation', circuitsLampes: 1, telerupteur: true });

const PARTIES = 3;
/** Une forme sur trois par fichier (`-1` à `-3`), pour qu'ils tournent en même temps. */
export const domotiqueAuHasard = (partie: number) =>
  describe('domotique posée et reliée au hasard', () => {
    for (const [i, p] of FORMES.entries()) {
      if (i % PARTIES !== partie - 1) continue;
      it(
        `${p.boutons}, ${p.alimentation === 'un' ? 'une alimentation' : p.circuitsLampes + ' disjoncteur(s) de lampes'}${p.telerupteur ? ', télérupteur' : ''}`,
        { timeout: 20000 },
        () => {
          const tirer = hasard(1000 + i);
          const d0 = nouveauDocument({ differentiels30: 2 });
          let d: DocumentUnipos = construireDomotique({ ...d0, plan: { ...d0.plan, domotique: p } })!.doc;
          const ex = domotiqueDuSchema(d.schema);
          expect(ex.sorties.length).toBe(p.alimentation === 'un' ? 1 : p.circuitsLampes);
          const lampes: string[] = [];
          const commandes: string[] = [];
          const poser = (n: Noeud) => {
            d = { ...d, plan: { ...d.plan, libres: [...d.plan.libres, n] } };
            const c = entreeDomotique(n) ? (ex.bus[0] ?? ex.sorties[0])! : ex.sorties[tirer(ex.sorties.length)]!;
            const y = attribuer(d, [n.id], c.protectionId, DEFAUTS);
            d = { ...y, schema: rangerLignesDomotique(y.schema) };
          };
          for (let g = 0; g < 40; g++) {
            const geste = tirer(10);
            if (geste < 3 || !lampes.length) {
              const l = creerNoeud('point-lumineux', { aRaccorder: true });
              lampes.push(l.id);
              poser(l);
            } else if (geste < 6 || !commandes.length) {
              const b =
                p.boutons === 'sans-fil'
                  ? creerNoeud('unite-commande', { commandes: ['sans-fil'], base: 'aucune', aRaccorder: true })
                  : creerNoeud('bouton-poussoir', { aRaccorder: true });
              commandes.push(b.id);
              poser(b);
            } else {
              // Relier (ou délier, si c'était déjà relié) une commande et une lampe au hasard.
              const y = basculerDansDossier(d, commandes[tirer(commandes.length)]!, lampes[tirer(lampes.length)]!);
              d = { ...y, schema: rangerLignesDomotique(y.schema) };
            }
            // Rien ne se perd, rien n'est en double, rien ne reste à raccorder.
            const vus = new Map<string, number>();
            parcourir(d.schema, (n) => vus.set(n.id, (vus.get(n.id) ?? 0) + 1));
            for (const id of [...lampes, ...commandes]) expect(vus.get(id), `geste ${g}`).toBe(1);
            expect(d.plan.libres.length).toBe(0);
            // En lignes : une commande reliée est sur le module d'une lampe de sa (première) adresse.
            if (p.boutons === 'sans-fil' || p.boutons === 'alimentation' || (p.alimentation === 'un' && p.boutons === 'bus-module'))
              for (const id of commandes) {
                const pos = trouver(d.schema, id)!;
                const a = String(pos.noeud.proprietes.adresse ?? '')
                  .split(',')[0]!
                  .trim();
                if (!a) continue;
                const module = [...pos.ancetres].reverse().find((x) => x.type === 'module')!;
                const siennes = lampes.filter((l) => String(trouver(d.schema, l)!.noeud.proprietes.adresse ?? '') === a);
                if (!siennes.length) continue;
                const ou = siennes.map((l) => [...trouver(d.schema, l)!.ancetres].reverse().find((x) => x.type === 'module')!.id);
                expect(ou, `geste ${g} : commande ${a}`).toContain(module.id);
              }
            // Ranger encore ne change rien.
            expect(signature(rangerLignesDomotique(d.schema))).toBe(signature(d.schema));
            // Dans un même circuit, une adresse plus petite (reliée plus tôt) n'a jamais un numéro plus grand.
            const r = numeroter(d.schema);
            const points: { c: string; n: number; a: number }[] = [];
            parcourir(d.schema, (n) => {
              const m = /^X(\d+)/.exec(String(n.proprietes.adresse ?? ''));
              const q = r.get(n.id);
              if (!m || !q?.circuit || q.numero === undefined) return;
              if (n.type === 'point-lumineux' || entreeDomotique(n))
                points.push({ c: `${q.circuit}/${n.type === 'point-lumineux'}`, n: q.numero, a: Number(m[1]) });
            });
            for (const v of points)
              for (const w of points)
                if (v.c === w.c && v.a < w.a && v.n > w.n) expect.fail(`geste ${g} : ${JSON.stringify([v, w])} ${dump(d.schema, r)}`);
          }
          // Télérupteur : seulement s'il est choisi ; avec un bus, chaque lampe passe par le sien.
          const types = lampes.map((id) => {
            const a = trouver(d.schema, id)!.ancetres;
            const parent = a[a.length - 1]!;
            return parent.type === 'relais' ? String(parent.proprietes.type) : parent.type;
          });
          if (!p.telerupteur) expect(types).not.toContain('telerupteur');
          else if (p.boutons !== 'sans-fil' && p.boutons !== 'alimentation' && !(p.alimentation === 'un' && p.boutons === 'bus-module'))
            expect(types.every((x) => x === 'telerupteur')).toBe(true);
          // En lignes : un télérupteur à la place de chaque relais.
          else expect(types).not.toContain('relais');
        },
      );
    }
  });
