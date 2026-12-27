// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Machine à combinaisons du glisser (essais de la nuit du 16/11/2026) : des centaines de schémas
// construits au hasard comme le ferait l'électricien (chaque élément posé sur un point orange qui
// l'accepte), puis des milliers de glisser : un symbole sur un point, sur un autre symbole
// (disjoncteur, câble, point d'une ligne), ou plusieurs points d'un bloc (« Plusieurs »).
// Après chaque geste : rien de perdu ni de doublé, la branche glissée intacte, au bon endroit,
// un seul Ctrl + Z remet exactement tout, Ctrl + Y refait, le dessin et la vérification ne plantent pas.

import { describe, expect, it } from 'vitest';
import {
  deplacerBranche,
  idsBranche,
  insererEnfant,
  insererEntre,
  parcourir,
  rangerCoffret,
  reprendre,
  supprimer,
  trouver,
} from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { ELEMENTS } from '../src/modele/elements';
import { numeroter } from '../src/modele/numerotation';
import type { Noeud } from '../src/modele/types';
import { deplacerGroupeVers, deplacerVers, depotSur, priseDe, priseGroupe, racinesGroupe } from '../src/editeur/actions';
import { annuler, lireEtat, ouvrirDocument, retablir } from '../src/editeur/etat';
import { disposer, emplacementAccepte, type Emplacement } from '../src/schema/disposition';
import { verifier } from '../src/verification/regles';
import { estCoffretSepare } from '../src/modele/coffrets';
import type { Prise } from '../src/editeur/Canevas';

/** Hasard reproductible (même graine, mêmes schémas) : une erreur trouvée se retrouve. */
function hasard(graine: number) {
  let s = graine >>> 0 || 1;
  const r = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  return { r, un: <T>(l: readonly T[]) => l[Math.floor(r() * l.length)]! };
}

const POSABLES = ELEMENTS.filter((t) => (t.places ?? []).length > 0);
// Les éléments courants plus souvent (un schéma réel : surtout disjoncteurs, câbles, prises, lampes).
const COURANTS = ['disjoncteur', 'cable', 'prise', 'point-lumineux', 'interrupteur', 'differentiel'];

function points(racine: Noeud, p: Prise, brancheLibre: boolean, coffret: string | null = null): Emplacement[] {
  return disposer(racine, { coffret }).emplacements.filter(
    (e) =>
      emplacementAccepte(e, p.places, p.compose, brancheLibre) &&
      !p.exclus.has(e.action.parent) &&
      !(e.action.type === 'entre' && p.exclus.has(e.action.enfant)),
  );
}

/** Schéma construit au hasard : chaque élément posé là où un point orange l'accepte. */
function construire(h: ReturnType<typeof hasard>, nombre: number): Noeud {
  let racine = nouveauDocument().schema;
  for (let i = 0; i < nombre; i++) {
    const courant = h.r() < 0.7;
    const type = courant ? (POSABLES.find((t) => t.id === h.un(COURANTS)) ?? h.un(POSABLES)) : h.un(POSABLES);
    const lieux = disposer(racine).emplacements.filter((e) => emplacementAccepte(e, type.places ?? [], false, h.r() < 0.3));
    if (!lieux.length) continue;
    const e = h.un(lieux);
    // Un tableau posé plus bas : souvent un coffret à part (divisionnaire), avec son propre onglet.
    const n = creerNoeud(type.id, type.id === 'tableau' && h.r() < 0.7 ? { coffretSepare: true } : {});
    const a = e.action;
    const r =
      a.type === 'enfant'
        ? insererEnfant(racine, a.parent, n, a.index)
        : a.type === 'entre'
          ? insererEntre(racine, a.parent, a.enfant, n)
          : reprendre(racine, a.parent, n);
    if (trouver(r, n.id)) racine = r;
  }
  return racine;
}

function ids(racine: Noeud): string[] {
  const l: string[] = [];
  parcourir(racine, (n) => l.push(n.id));
  return l;
}
/** Branche écrite en texte (types et liens) : elle doit arriver intacte. */
function empreinte(n: Noeud): string {
  return `${n.id}:${n.type}(${n.enfants.map(empreinte).join(',')})`;
}

function controler(avant: Noeud, apres: Noeud, deplaces: readonly string[], probleme: (m: string) => void) {
  const a = ids(avant);
  const b = ids(apres);
  if (new Set(b).size !== b.length) probleme('identifiant en double');
  if (a.length !== b.length || [...a].sort().join() !== [...b].sort().join())
    probleme(`éléments perdus ou ajoutés (${a.length} → ${b.length})`);
  for (const id of deplaces) {
    const x = trouver(avant, id);
    const y = trouver(apres, id);
    if (!x || !y) {
      probleme(`${id} perdu`);
      continue;
    }
  }
  try {
    disposer(apres);
    verifier(apres);
  } catch (e) {
    probleme(`dessin ou vérification plante : ${(e as Error).message}`);
  }
}

/** Ctrl + Z remet exactement l'avant, Ctrl + Y l'après ; un geste refusé ne laisse rien dans l'historique. */
function annulation(avant: Noeud, bouge: boolean, passeAvant: number, probleme: (m: string) => void) {
  const etat = lireEtat();
  const apres = etat.document.schema;
  if (!bouge) {
    if (apres !== avant) probleme('refusé mais le schéma a changé');
    if (etat.passe.length !== passeAvant) probleme('refusé mais une étape d’annulation ajoutée');
    return;
  }
  if (etat.passe.length !== passeAvant + 1) probleme(`${etat.passe.length - passeAvant} étapes d’annulation au lieu d’une`);
  annuler();
  if (lireEtat().document.schema !== avant && empreinte(lireEtat().document.schema) !== empreinte(avant))
    probleme('Ctrl + Z ne remet pas tout');
  retablir();
  if (empreinte(lireEtat().document.schema) !== empreinte(apres)) probleme('Ctrl + Y ne refait pas le geste');
}

/** Un essai par fichier (`-1` à `-4`), pour qu'ils tournent en même temps. */
export const machineGlisser = (partie: number) =>
  describe('machine à combinaisons du glisser', () => {
    if (partie === 1)
      it('un symbole glissé sur un point orange, des milliers de fois', { timeout: 300000 }, () => {
        const problemes: string[] = [];
        let gestes = 0;
        let coffretsVus = 0;
        for (let graine = 1; graine <= 160; graine++) {
          const h = hasard(graine * 7919);
          ouvrirDocument({ ...nouveauDocument(), schema: construire(h, 8 + Math.floor(h.r() * 30)) }, null);
          for (let k = 0; k < 25; k++) {
            const avant = lireEtat().document.schema;
            const tous = ids(avant);
            const id = h.un(tous);
            const prise = priseDe(avant, id);
            const note = (m: string) => problemes.push(`graine ${graine}, geste ${k}, ${trouver(avant, id)?.noeud.type} : ${m}`);
            if (!prise) {
              if (deplacerVers(id, { type: 'enfant', parent: avant.id, index: 0 }) && !trouver(avant, id)?.parent) note('origine déplacée');
              continue;
            }
            // Parfois un coffret à part affiché seul (son onglet) : les points orange de ce coffret.
            const apart = ids(avant).filter(
              (x) => trouver(avant, x)?.noeud.type === 'tableau' && estCoffretSepare(trouver(avant, x)!.noeud),
            );
            if (apart.length) coffretsVus++;
            const lieux = points(avant, prise, h.r() < 0.3, apart.length && h.r() < 0.5 ? h.un(apart) : null);
            if (!lieux.length) continue;
            const e = h.un(lieux);
            const passe = lireEtat().passe.length;
            const bouge = deplacerVers(id, e.action);
            gestes++;
            const apres = lireEtat().document.schema;
            controler(avant, apres, [id], note);
            if (bouge) {
              // La branche arrive intacte, accrochée au parent visé.
              const posAvant = trouver(avant, id)!;
              const posApres = trouver(apres, id)!;
              if (empreinte(posAvant.noeud).split('(')[0] !== empreinte(posApres.noeud).split('(')[0]) note('symbole changé');
              // Mis entre le câble d'arrivée et le tableau : rangé d'office dans le coffret (rangerCoffret, voulu).
              // Le geste seul l'accroche au point visé ; puis, comme à chaque changement, le coffret est rangé
              // d'office (rangerCoffret : ce qui est mis entre le compteur et le tableau va dans le coffret).
              const brut = deplacerBranche(avant, id, e.action);
              if (trouver(brut, id)?.parent?.id !== e.action.parent) note(`pas accroché au point visé (${e.action.type})`);
              if (empreinte(rangerCoffret(brut)) !== empreinte(apres)) note('résultat autre que le geste puis le coffret rangé');
              if (e.action.type === 'enfant') {
                if (empreinte(posAvant.noeud) !== empreinte(posApres.noeud)) note('branche abîmée');
              } else {
                // Entre deux éléments ou en reprenant la suite : sa propre suite garde l'ordre, l'autre s'accroche dessous.
                const suite = idsBranche(posAvant.noeud);
                for (const s of suite) if (!idsBranche(posApres.noeud).has(s)) note('sa suite est partie');
              }
            } else if (empreinte(apres) !== empreinte(avant)) note('refusé mais changé');
            annulation(avant, bouge, passe, note);
            if (problemes.length > 20) break;
          }
        }
        expect(problemes.slice(0, 20)).toEqual([]);
        expect(gestes).toBeGreaterThan(2000);
        console.log(`${gestes} glisser, dont ${coffretsVus} dans des schémas avec un coffret à part`);
      });

    if (partie === 2)
      it('un symbole lâché sur un autre symbole (disjoncteur, câble, point d’une ligne)', { timeout: 300000 }, () => {
        const problemes: string[] = [];
        let poses = 0;
        for (let graine = 1; graine <= 160; graine++) {
          const h = hasard(graine * 104729);
          ouvrirDocument({ ...nouveauDocument(), schema: construire(h, 10 + Math.floor(h.r() * 30)) }, null);
          for (let k = 0; k < 120; k++) {
            const avant = lireEtat().document.schema;
            const tous = ids(avant);
            const rep = numeroter(avant);
            const vises = tous.filter((id) => rep.get(id)?.circuit);
            const pris = h.un(vises.length ? vises : tous);
            const sous = h.un(vises.length && h.r() < 0.9 ? vises : tous);
            const prise = priseDe(avant, pris);
            if (!prise) continue;
            const note = (m: string) =>
              problemes.push(
                `graine ${graine}, geste ${k}, ${trouver(avant, pris)?.noeud.type} sur ${trouver(avant, sous)?.noeud.type} : ${m}`,
              );
            const lieux = points(avant, prise, false);
            let e: Emplacement | null = null;
            try {
              e = depotSur(avant, pris, sous, lieux);
            } catch (x) {
              note(`depotSur plante : ${(x as Error).message}`);
              continue;
            }
            if (!e) continue;
            if (!lieux.includes(e)) note('place hors des points orange');
            if (idsBranche(trouver(avant, pris)!.noeud).has(sous)) note('lâché sur lui-même accepté');
            const reperes = numeroter(avant);
            const cible = reperes.get(sous);
            const passe = lireEtat().passe.length;
            const bouge = deplacerVers(pris, e.action);
            poses++;
            const apres = lireEtat().document.schema;
            controler(avant, apres, [pris], note);
            if (bouge) {
              const r = numeroter(apres).get(pris);
              // Il va dans le circuit visé ; lâché sur un point d'une ligne, il prend son numéro.
              // Les lettres peuvent glisser (un disjoncteur parti plus haut) : comparer à la lettre du point visé après le geste.
              const visee = numeroter(apres).get(sous)?.circuit;
              if (cible?.circuit && r?.circuit !== visee) note(`circuit ${r?.circuit} au lieu de ${visee}`);
              if (cible?.numero && !cible.porteLettre && trouver(avant, sous)!.noeud.type !== 'cable') {
                const ligneVisee = cible.numero;
                // Ou le numéro du point visé une fois la branche glissée retirée (elle part avec sa suite) : une
                // branche numérotée avant lui dans la même ligne décale son numéro (graine 50, 16/12/2026).
                if (r?.numero !== ligneVisee && r?.numero !== numeroter(supprimer(avant, pris, true)).get(sous)?.numero)
                  note(`numéro ${r?.numero} au lieu de ${ligneVisee}`);
              }
            }
            annulation(avant, bouge, passe, note);
            if (problemes.length > 20) break;
          }
        }
        expect(problemes.slice(0, 20)).toEqual([]);
        expect(poses).toBeGreaterThan(150);
      });

    if (partie === 3)
      it('plusieurs points glissés d’un bloc (« Plusieurs »)', { timeout: 300000 }, () => {
        const problemes: string[] = [];
        let gestes = 0;
        for (let graine = 1; graine <= 160; graine++) {
          const h = hasard(graine * 15485863);
          ouvrirDocument({ ...nouveauDocument(), schema: construire(h, 12 + Math.floor(h.r() * 30)) }, null);
          for (let k = 0; k < 20; k++) {
            const avant = lireEtat().document.schema;
            const reperes = numeroter(avant);
            // Comme dans le schéma du côte à côte : seuls les points d'une ligne (numérotés) se choisissent.
            const lignes = ids(avant).filter((id) => reperes.get(id)?.numero && !reperes.get(id)?.porteLettre);
            if (lignes.length < 2) break;
            const groupe = [...new Set(Array.from({ length: 2 + Math.floor(h.r() * 4) }, () => h.un(lignes)))];
            const note = (m: string) => problemes.push(`graine ${graine}, geste ${k}, groupe de ${groupe.length} : ${m}`);
            const prise = priseGroupe(avant, groupe);
            const racines = racinesGroupe(avant, groupe);
            if (!prise) continue;
            const lieux = points(avant, prise, false);
            if (!lieux.length) continue;
            const e = h.un(lieux);
            const passe = lireEtat().passe.length;
            const bouge = deplacerGroupeVers(groupe, e.action);
            gestes++;
            const apres = lireEtat().document.schema;
            controler(avant, apres, groupe, note);
            if (bouge) {
              // Tous partis, l'un derrière l'autre dans l'ordre du schéma, branches intactes.
              const parents = racines.map((id) => trouver(apres, id)?.parent?.id);
              if (racines.length > 1 && parents.some((p) => p !== e.action.parent))
                note(`pas tous au point visé : ${racines.length} racines, ${parents.filter((p) => p === e.action.parent).length} arrivées`);
              const places = racines.map((id) => trouver(apres, id)?.index ?? -1);
              if (racines.length > 1 && places.some((p, i) => i > 0 && p !== places[i - 1]! + 1))
                note(`pas à la suite : ${places.join(' ')}`);
              if (e.action.type === 'enfant')
                for (const id of racines)
                  if (empreinte(trouver(avant, id)!.noeud) !== empreinte(trouver(apres, id)!.noeud)) note('branche abîmée');
            }
            annulation(avant, bouge, passe, note);
            if (problemes.length > 20) break;
          }
        }
        expect(problemes.slice(0, 20)).toEqual([]);
        expect(gestes).toBeGreaterThan(300);
      });

    if (partie === 4)
      it('plusieurs points lâchés sur un autre symbole (disjoncteur, prise, l’un d’eux)', { timeout: 300000 }, () => {
        const problemes: string[] = [];
        let poses = 0;
        for (let graine = 1; graine <= 160; graine++) {
          const h = hasard(graine * 2750159);
          ouvrirDocument({ ...nouveauDocument(), schema: construire(h, 14 + Math.floor(h.r() * 30)) }, null);
          for (let k = 0; k < 60; k++) {
            const avant = lireEtat().document.schema;
            const reperes = numeroter(avant);
            const lignes = ids(avant).filter((id) => reperes.get(id)?.numero && !reperes.get(id)?.porteLettre);
            const vises = ids(avant).filter((id) => reperes.get(id)?.circuit);
            if (lignes.length < 2) break;
            const groupe = [...new Set(Array.from({ length: 2 + Math.floor(h.r() * 3) }, () => h.un(lignes)))];
            const racines = racinesGroupe(avant, groupe);
            if (racines.length < 2) continue;
            const prise = priseGroupe(avant, groupe);
            if (!prise) continue;
            const pris = h.un(groupe);
            // Lâché sur un symbole : souvent l'un du groupe lui-même, sinon n'importe quel point d'un circuit.
            const sous = h.r() < 0.2 ? h.un(groupe) : h.un(vises);
            const note = (m: string) =>
              problemes.push(`graine ${graine}, geste ${k}, groupe de ${racines.length} sur ${trouver(avant, sous)?.noeud.type} : ${m}`);
            const lieux = points(avant, prise, false);
            let e: Emplacement | null = null;
            try {
              e = depotSur(avant, pris, sous, lieux);
            } catch (x) {
              note(`depotSur plante : ${(x as Error).message}`);
              continue;
            }
            if (!e) continue;
            if (!lieux.includes(e)) note('place hors des points orange');
            const passe = lireEtat().passe.length;
            const bouge = deplacerGroupeVers(groupe, e.action);
            poses++;
            const apres = lireEtat().document.schema;
            controler(avant, apres, groupe, note);
            if (bouge) {
              const parents = racines.map((id) => trouver(apres, id)?.parent?.id);
              if (parents.some((p) => p !== e!.action.parent)) note('pas tous au point visé');
              const places = racines.map((id) => trouver(apres, id)?.index ?? -1);
              if (places.some((p, i) => i > 0 && p !== places[i - 1]! + 1)) note(`pas à la suite : ${places.join(' ')}`);
              for (const id of racines)
                if (empreinte(trouver(avant, id)!.noeud) !== empreinte(trouver(apres, id)!.noeud)) note('branche abîmée');
              const visee = numeroter(apres).get(racines[0]!)?.circuit;
              const circuitSous = numeroter(apres).get(sous)?.circuit;
              if (!groupe.includes(sous) && visee !== circuitSous) note(`circuit ${visee} au lieu de ${circuitSous}`);
            }
            annulation(avant, bouge, passe, note);
            if (problemes.length > 20) break;
          }
        }
        expect(problemes.slice(0, 20)).toEqual([]);
        expect(poses).toBeGreaterThan(100);
      });
  });
