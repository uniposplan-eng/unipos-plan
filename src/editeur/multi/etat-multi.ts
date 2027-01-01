// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : la feuille affichée, ce qui est choisi, l'outil en main, et ce que fait chaque commande.
// Le dessin est dans le dossier (document.multiLibre) ; ici, rien qui soit enregistré.

import { useSyncExternalStore } from 'react';
import { t } from '../../langues';
import { nouvelId } from '../../modele/document';
import type { ElementLibre, FeuilleLibre, FormatLibre, MultiLibre, NoteLibre, PointLibre } from '../../modele/types';
import { continuerAilleurs } from '../../multi/ailleurs';
import { prendreSur, type Prise } from '../../multi/suites';
import { changement, coller, copier, deplacer, supprimer, tourner, type Copie, type Troncons } from '../../multi/actions';
import { accorderTableaux, branchee, enBas, estEnTete, peutSAccrocher, ramenerDeparts, tableauSous, type Pose } from '../../multi/accroche';
import { bornesDe } from '../../multi/reseau';
import { alimenterAutour, placerEtAlimenter, relierTout } from '../../multi/alimentation';
import { assezGrande, auFormat, etendue, formatDe, HAUT_UTILE, tailleDe } from '../../multi/format';
import { PAS } from '../../multi/grille';
import { changerBornes, deplacerSeul, detacher, estRelie } from '../../multi/changer';
import { placerPartout, poseIncertaine, poserSous, sait } from '../../multi/placer';
import { symboleLibre } from '../../multi/catalogue';
import { aRaccorder, enMain, raccorder } from '../../multi/raccord';
import type { Facon } from '../../multi/montage-dessin';
import { feuillesDuMontage, type Montage } from '../../multi/montages';
import { appareilNeuf, contactsDe, copieNeuve, lacherContacts, repereDe, tousElements } from '../../multi/reperes';
import { boiteChoix } from '../../multi/toucher';
import { tronconLa } from '../../multi/troncons';
import { afficherMessage, lireEtat, modifierDocument } from '../etat';

/** Copie, et les contacts que ses bobines ont ailleurs : une bobine coupée puis collée les retrouve. */
export type CopieMulti = Copie & { contacts?: ReadonlyMap<string, readonly string[]> };

export type OutilMulti =
  | { genre: 'choisir' }
  | { genre: 'fil' }
  | { genre: 'poser'; element: ElementLibre }
  /** Les fils d'un appareil déjà posé, jusqu'où on le raccorde ; `suite` : le symbole repris ensuite en main. */
  | { genre: 'raccorder'; id: string; suite?: ElementLibre }
  | { genre: 'coller'; copie: CopieMulti }
  | { genre: 'note'; note: NoteLibre['genre'] };

export interface EtatMulti {
  feuille: string | null;
  choix: ReadonlySet<string>;
  /** Fils dont un clic n'a pris qu'une partie, jusqu'aux prochains raccordements. */
  troncons: Troncons;
  outil: OutilMulti;
  /** Fils proposés entre les bornes qui se font face quand on pose un appareil. */
  relierSeul: boolean;
  copie: CopieMulti | null;
  /** Augmente quand la feuille doit se montrer en entier : on vient d'y être envoyé. */
  recadrer: number;
}

const RIEN: ReadonlySet<string> = new Set();
const AUCUN: Troncons = new Map();
const CHOISIR: OutilMulti = { genre: 'choisir' };
let etat: EtatMulti = { feuille: null, choix: RIEN, troncons: AUCUN, outil: CHOISIR, relierSeul: true, copie: null, recadrer: 0 };
const abonnes = new Set<() => void>();

export const lireMulti = (): EtatMulti => etat;
export function reglerMulti(r: Partial<EtatMulti>): void {
  etat = { ...etat, ...(r.choix ? { troncons: AUCUN } : {}), ...r };
  for (const f of abonnes) f();
}
export const useMulti = (): EtatMulti =>
  useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => void abonnes.delete(f);
    },
    () => etat,
  );

const VIDE: MultiLibre = { feuilles: [] };
export const multiDuDossier = (): MultiLibre => lireEtat().document.multiLibre ?? VIDE;
export const feuilleVue = (m: MultiLibre, id: string | null): FeuilleLibre | undefined =>
  m.feuilles.find((f) => f.id === id) ?? m.feuilles[0];

export const choisir = (ids: Iterable<string>, troncons: Troncons = AUCUN): void => reglerMulti({ choix: new Set(ids), troncons });
/** Tronçons choisis encore dessinés ; le dessin a changé dessous : le fil entier est choisi. */
export const tronconsVus = (f: FeuilleLibre, troncons: Troncons): Map<string, readonly PointLibre[]> =>
  new Map([...troncons].filter(([, c]) => tronconLa(f, c)));
export const prendreOutil = (outil: OutilMulti): void => reglerMulti({ outil, choix: RIEN });
export const lacherOutil = (): void => reglerMulti({ outil: CHOISIR });

export function changerMulti(changer: (m: MultiLibre) => MultiLibre, cleFusion?: string): void {
  modifierDocument((d) => {
    const avant = d.multiLibre ?? VIDE;
    const change = changer(avant);
    if (change === avant) return d;
    const apres = lacherContacts(avant, change);
    if (apres.feuilles.length) return { ...d, multiLibre: apres };
    const { multiLibre: _vide, ...reste } = d;
    return reste;
  }, cleFusion);
}

const active = (): FeuilleLibre | undefined => feuilleVue(multiDuDossier(), etat.feuille);

/**
 * Remplace la feuille affichée. Un geste qui mettrait en contact deux conducteurs différents est refusé ; un
 * déplacement qui relie ou qui coupe autre chose est fait, mais il est dit.
 */
export function ecrireFeuille(
  apres: FeuilleLibre,
  o: { dire?: boolean; cle?: string; puis?: (m: MultiLibre) => MultiLibre } = {},
): boolean {
  const avant = active();
  if (!avant || avant === apres) return false;
  const c = changement(avant, apres);
  if (c.court) {
    afficherMessage(t('Refusé : {conducteurs} se toucheraient.', { conducteurs: c.court.join(' + ') }), 'erreur');
    return false;
  }
  const puis = o.puis ?? ((m: MultiLibre) => m);
  changerMulti((m) => accorderTableaux(puis({ ...m, feuilles: m.feuilles.map((f) => (f === avant ? apres : f)) })), o.cle);
  if (o.dire && c.relie) afficherMessage(t('Attention : ce geste a relié des bornes qui ne l’étaient pas.'));
  else if (o.dire && c.coupe) afficherMessage(t('Attention : ce geste a séparé des bornes qui étaient reliées.'));
  return true;
}

export const changerElement = (id: string, changer: (e: ElementLibre) => ElementLibre, cle?: string): void => {
  const f = active();
  if (f) ecrireFeuille({ ...f, elements: f.elements.map((e) => (e.id === id ? changer(e) : e)) }, { cle });
};

/** Va voir un appareil sur sa feuille, ou une feuille. */
export function allerA(id: string): void {
  if (multiDuDossier().feuilles.some((x) => x.id === id)) {
    reglerMulti({ feuille: id, choix: RIEN, outil: CHOISIR });
    return;
  }
  const f = multiDuDossier().feuilles.find((x) => x.elements.some((e) => e.id === id));
  if (f) reglerMulti({ feuille: f.id, choix: new Set([id]), outil: CHOISIR, recadrer: etat.recadrer + 1 });
}

// ----- Feuilles -----

/** Envoie les fils sous cet appareil sur une feuille neuve, et y emmène. */
export function continuerSurUneFeuille(id: string): void {
  const [m, f] = [multiDuDossier(), active()];
  const e = f?.elements.find((x) => x.id === id);
  if (!f || !e) return;
  const r = continuerAilleurs(m, f, e);
  if ('refus' in r) {
    afficherMessage(
      r.refus === 'relie'
        ? t('Ses bornes du bas sont déjà reliées : il n’y a pas de bout libre à envoyer ailleurs.')
        : r.refus === 'place'
          ? t('Pas assez de place sous cet appareil pour les flèches : écartez ce qui est dessous.')
          : t('On ne sait pas quels fils partent de cet appareil.'),
    );
    return;
  }
  changerMulti(() => r.m);
  reglerMulti({ feuille: r.feuille, choix: RIEN, outil: CHOISIR });
}

/** Toute la feuille affichée prise sur d'autres barres du dossier. */
export function prendreLesBarres(prise: Pick<Prise, 'prefixe' | 'phase'>): void {
  const f = active();
  if (f) ecrireFeuille(prendreSur(f, prise));
}

export function ajouterFeuille(): void {
  const m = multiDuDossier();
  const f: FeuilleLibre = {
    id: nouvelId(),
    titre: t('Feuille {n}', { n: m.feuilles.length + 1 }),
    elements: [],
    fils: [],
    notes: [],
  };
  changerMulti((x) => ({ ...x, feuilles: [...x.feuilles, f] }));
  reglerMulti({ feuille: f.id, choix: RIEN, outil: CHOISIR });
}

/** Montage tout fait : dans la feuille affichée si elle est vide, sinon sur une nouvelle ; repères à la suite. */
export function ajouterMontage(montage: Montage, facon?: Facon, alaTerre?: boolean): void {
  const m = multiDuDossier();
  const f = active();
  const neuves = feuillesDuMontage(m, montage, facon, alaTerre);
  const vide = f && !f.elements.length && !f.fils.length && !f.notes.length;
  changerMulti((x) => ({ ...x, feuilles: vide ? x.feuilles.flatMap((y) => (y === f ? neuves : [y])) : [...x.feuilles, ...neuves] }));
  reglerMulti({ feuille: neuves[0]!.id, choix: RIEN, outil: CHOISIR });
}

export function dupliquerFeuille(): void {
  const f = active();
  if (!f) return;
  const m = multiDuDossier();
  const tout = new Set([...f.elements, ...f.fils, ...f.notes].map((x) => x.id));
  const neuve: FeuilleLibre = {
    ...f,
    id: nouvelId(),
    titre: t('{titre} (copie)', { titre: f.titre }),
    ...copieNeuve(m, copier(f, tout), 0, 0),
  };
  const i = m.feuilles.indexOf(f);
  changerMulti((x) => ({ ...x, feuilles: [...x.feuilles.slice(0, i + 1), neuve, ...x.feuilles.slice(i + 1)] }));
  reglerMulti({ feuille: neuve.id, choix: RIEN, outil: CHOISIR });
}

export function deplacerFeuille(sens: -1 | 1): void {
  const f = active();
  if (!f) return;
  changerMulti((m) => {
    const [i, feuilles] = [m.feuilles.indexOf(f), [...m.feuilles]];
    const autre = feuilles[i + sens];
    if (!autre) return m;
    [feuilles[i], feuilles[i + sens]] = [autre, f];
    return { ...m, feuilles };
  });
}

export function effacerFeuille(): void {
  const f = active();
  if (!f) return;
  const m = multiDuDossier();
  const i = m.feuilles.indexOf(f);
  reglerMulti({ feuille: (m.feuilles[i + 1] ?? m.feuilles[i - 1])?.id ?? null, choix: RIEN, outil: CHOISIR });
  changerMulti((x) => ({ ...x, feuilles: x.feuilles.filter((y) => y !== f) }));
}

// ----- Poser, effacer, copier -----

/** Prend un symbole en main ; `maitre` : contact d'une bobine déjà dessinée. */
export const prendre = (type: string, plus: Partial<ElementLibre> = {}): void =>
  prendreOutil({ genre: 'poser', element: { id: nouvelId(), type, x: 0, y: 0, ...plus } });

/** Où irait l'appareil en main, lâché ici (mm). */
export const poseIci = (f: FeuilleLibre, e: ElementLibre, x: number, y: number, large: boolean): Pose => {
  const m = multiDuDossier();
  return placerPartout(m, f, appareilNeuf(m, e), x, y, { relier: etat.relierSeul, large });
};

/** Le tableau n'a pas de neutre à donner à cet appareil. */
const neutreAbsent = (p: Pose): boolean =>
  bornesDe(p.element).some((b) => b.cote === 'haut' && b.nom === 'N' && !branchee(p.feuille, b)) &&
  !bornesDe(p.tableau!).some((b) => b.nom === 'N');

/** Écrit la pose, sur la feuille affichée ou sur celle du tableau, et y emmène. */
function ecrirePose(p: Pose, avant: FeuilleLibre): boolean {
  const repere = p.tableau ? repereDe(multiDuDossier(), p.tableau) || t('TD') : '';
  if (p.feuille.id === avant.id) {
    if (p.partie) {
      changerMulti((m) => ({
        ...m,
        feuilles: m.feuilles.filter((f) => f.id !== p.partie).map((f) => (f.id === p.feuille.id ? p.feuille : f)),
      }));
      reglerMulti({ recadrer: etat.recadrer + 1 });
      afficherMessage(t('Les départs de {repere} sont revenus sur cette feuille. « Annuler » remet comme avant.', { repere }));
    } else if (!ecrireFeuille(p.feuille)) return false;
    if (!p.partie && formatDe(p.feuille) !== formatDe(avant))
      afficherMessage(t('La feuille passe en {format} : il fallait plus de place.', { format: formatDe(p.feuille) }));
    const manque = p.tableau && neutreAbsent(p);
    if (p.doute) afficherMessage(t('Raccordement pas certain : l’appareil est posé sans ses lignes, reliez vous-même ses bornes.'));
    else if (p.refus)
      afficherMessage(
        t('{repere} n’a pas les conducteurs qu’il faut, ou plus la place : l’appareil est posé sans ses lignes.', {
          repere: repereDe(multiDuDossier(), p.refus) || t(symboleLibre(p.refus.type)!.nom),
        }),
      );
    else if (p.sansTerre) afficherMessage(t('Pas de ligne de terre à portée : la borne PE reste libre.'));
    else if (manque)
      afficherMessage(
        t(
          '{repere} n’a pas de neutre : la borne N reste libre. Pour l’ajouter, choisissez {repere}, puis à droite « Réseau » : triphasé avec neutre.',
          { repere },
        ),
      );
    else if (p.plein)
      afficherMessage(t('Pas assez de place à la suite de {repere} : l’appareil est posé à côté, sans y être accroché.', { repere }));
    else if (p.tableau && estEnTete(p.element)) reglerMulti({ outil: CHOISIR, choix: new Set([p.element.id]) });
    return true;
  }
  changerMulti((m) => ({
    ...m,
    feuilles: m.feuilles.some((f) => f.id === p.feuille.id)
      ? m.feuilles.map((f) => (f.id === p.feuille.id ? p.feuille : f.id === avant.id ? avant : f))
      : m.feuilles.flatMap((f) => (f.id === avant.id ? [avant, p.feuille] : [f])),
  }));
  reglerMulti({ feuille: p.feuille.id, outil: CHOISIR, choix: new Set([p.element.id]), recadrer: etat.recadrer + 1 });
  afficherMessage(t('{repere} continue sur cette feuille : l’appareil y est accroché. « Annuler » enlève tout.', { repere }));
  return true;
}

export function changerFormat(format: FormatLibre): void {
  const f = active();
  if (f) ecrireFeuille(auFormat(f, format));
}

/** Les départs d'un tableau dessinés sur une autre feuille reviennent sous lui. */
export function ramener(id: string): void {
  const m = ramenerDeparts(multiDuDossier(), id);
  const f = m?.feuilles.find((x) => x.elements.some((e) => e.id === id));
  if (!m || !f) return afficherMessage(t('Pas possible ici : ce tableau est tourné, ou la place manque.'), 'erreur');
  changerMulti(() => m);
  reglerMulti({ feuille: f.id, outil: CHOISIR, choix: new Set([id]), recadrer: etat.recadrer + 1 });
}

export function poserAppareil(x: number, y: number, large: boolean): void {
  const [f, o] = [active(), etat.outil];
  if (!f || o.genre !== 'poser') return;
  const p = poseIci(f, o.element, x, y, large);
  if (!ecrirePose(p, f) || etat.outil.genre !== 'poser') return;
  const suite = { ...o.element, id: nouvelId() };
  // Rien ne l'a relié tout seul : ses fils suivent la souris jusqu'où il veut le raccorder.
  const la = active();
  const e = !p.tableau && etat.relierSeul ? la?.elements.find((v) => v.id === p.element.id) : undefined;
  if (la && e && aRaccorder(la, e)) return prendreOutil({ genre: 'raccorder', id: e.id, suite });
  reglerMulti({ outil: { ...o, element: suite } });
}

/** Pose un récepteur sous une protection déjà dessinée, avec ses lignes, et le choisit pour remplir ses cases. */
export function alimenterAvec(id: string, e: ElementLibre): void {
  const f = active();
  const h = f?.elements.find((v) => v.id === id);
  if (!f || !h) return;
  const neuf = appareilNeuf(multiDuDossier(), e);
  const p = sait(neuf) ? poserSous(f, h, neuf) : poseIncertaine(f, h, neuf);
  if (!p) return afficherMessage(t('Pas assez de place sous {repere}.', { repere: repereDe(multiDuDossier(), h) }), 'erreur');
  if (ecrirePose(p, f)) reglerMulti({ outil: CHOISIR, choix: new Set([p.element.id]) });
}

/** Réglage de l'appareil en main : il vaut pour tous ceux qu'on pose ensuite. */
export function reglerEnMain(p: ElementLibre['p']): void {
  const o = etat.outil;
  if (o.genre === 'poser') reglerMulti({ outil: { ...o, element: { ...o.element, p: { ...o.element.p, ...p } } } });
}

/** La bobine du contact en main : chacun de ceux qu'on pose ensuite est à elle. */
export function commanderEnMain(maitre?: string): void {
  const o = etat.outil;
  if (o.genre !== 'poser') return;
  const { maitre: _m, ...reste } = o.element;
  reglerMulti({ outil: { ...o, element: { ...reste, ...(maitre ? { maitre } : {}) } } });
}

/** Défait l'appareil choisi de ses lignes ; ses fils sont en main pour le raccorder ailleurs. */
export function detacherChoix(): void {
  const f = active();
  const e = f?.elements.find((v) => etat.choix.has(v.id));
  if (!f || !e || !ecrireFeuille(detacher(f, e.id))) return;
  const la = active();
  if (la && aRaccorder(la, e)) prendreOutil({ genre: 'raccorder', id: e.id });
}

export const estRelieIci = (f: FeuilleLibre, id: string | undefined): boolean => {
  const e = f.elements.find((v) => v.id === id);
  return !!e && estRelie(f, e);
};

/** Réglage d'un appareil ; si ses bornes changent, chaque fil reste à la borne de son nom. */
export function reglerElement(id: string, p: ElementLibre['p'], cle?: string): void {
  const f = active();
  if (!f) return;
  const g = changerBornes(f, id, p);
  if (ecrireFeuille(g, { cle }) && formatDe(g) !== formatDe(f)) reglerMulti({ recadrer: etat.recadrer + 1 });
}

/** Prend en main les fils de l'appareil choisi. */
export function prendreFils(): void {
  const f = active();
  const e = f?.elements.find((v) => etat.choix.has(v.id));
  if (!f || !e) return;
  if (!enMain(f, e).length) return afficherMessage(t('Toutes ses bornes sont déjà reliées : effacez d’abord une de ses lignes.'));
  prendreOutil({ genre: 'raccorder', id: e.id });
}

/** Clic avec les fils en main : sur un appareil ou une ligne, il s'y raccorde ; dans le vide, il reste sans fils. */
export function raccorderIci(x: number, y: number, tolerance: number): void {
  const [f, o] = [active(), etat.outil];
  if (!f || o.genre !== 'raccorder') return;
  const r = raccorder(f, o.id, x, y, tolerance);
  if (r.vise && !r.feuille)
    return afficherMessage(t('Pas de raccordement possible ici : pas les mêmes bornes, ou pas de passage pour les fils.'), 'erreur');
  if (r.vise && r.feuille && !ecrireFeuille(r.feuille)) return;
  if (o.suite) prendreOutil({ genre: 'poser', element: o.suite });
  else reglerMulti({ outil: CHOISIR, choix: new Set([o.id]) });
}

export function collerIci(dx: number, dy: number): void {
  const [f, o] = [active(), etat.outil];
  if (!f || o.genre !== 'coller') return;
  const m = multiDuDossier();
  const c = copieNeuve(m, o.copie, dx, dy);
  // Une copie plus grande que la feuille l'agrandit : ce qui en sort ne serait pas imprimé.
  const { l, h } = etendue({ id: '', titre: '', ...c });
  const grande = assezGrande(f, l / PAS, h / PAS);
  if (!grande) return afficherMessage(t('Trop grand, même pour une feuille A1 : rien n’est collé.'), 'erreur');
  // Avant d'écrire : un refus, ou des bornes reliées, est plus important à lire.
  if (grande !== f) afficherMessage(t('La feuille passe en {format} : il fallait plus de place.', { format: formatDe(grande) }));
  const la = new Set(tousElements(m).map((e) => e.id));
  const maitres = new Map(
    o.copie.elements.flatMap((e, i) =>
      la.has(e.id) ? [] : (o.copie.contacts?.get(e.id) ?? []).map((k): [string, string] => [k, c.elements[i]!.id]),
    ),
  );
  const rendre = (e: ElementLibre): ElementLibre =>
    maitres.has(e.id) && !e.maitre && !e.repere ? { ...e, maitre: maitres.get(e.id)! } : e;
  const puis = (x: MultiLibre): MultiLibre =>
    maitres.size ? { ...x, feuilles: x.feuilles.map((y) => ({ ...y, elements: y.elements.map(rendre) })) } : x;
  if (!ecrireFeuille(coller(grande, c), { dire: true, puis })) return;
  reglerMulti({
    outil: CHOISIR,
    choix: new Set([...c.elements, ...c.fils, ...c.notes].map((z) => z.id)),
    ...(grande !== f ? { recadrer: etat.recadrer + 1 } : {}),
  });
}

/** Tableau sous la souris où s'accrocherait le seul appareil choisi, glissé jusque là. */
export function tableauVise(f: FeuilleLibre, x: number, y: number): ElementLibre | undefined {
  const [id] = etat.choix;
  const e = etat.relierSeul && etat.choix.size === 1 ? f.elements.find((v) => v.id === id) : undefined;
  return e && (peutSAccrocher(e) || (e.type === 'tableau' && !e.rot && !enBas(e).length)) ? tableauSous(f, x, y, e.id) : undefined;
}

/** Appareil déjà dessiné, lâché sur un tableau : il quitte ses anciennes lignes et s'y accroche. */
export function accrocherChoix(x: number, y: number): boolean {
  const f = active();
  const e = f && tableauVise(f, x, y) && f.elements.find((v) => etat.choix.has(v.id));
  if (!f || !e) return false;
  const sans = supprimer(f, etat.choix);
  const p = placerEtAlimenter(multiDuDossier(), sans, e, x, y, { relier: true, large: false });
  return !p.plein && ecrirePose(p, p.feuille.id === f.id ? f : sans);
}

export function effacerChoix(): void {
  const f = active();
  if (!f || !etat.choix.size) return;
  ecrireFeuille(supprimer(f, etat.choix, tronconsVus(f, etat.troncons)));
  choisir([]);
}

export function copierChoix(): boolean {
  const f = active();
  if (!f || !etat.choix.size) return false;
  const m = multiDuDossier();
  const copie = copier(f, etat.choix, tronconsVus(f, etat.troncons));
  const contacts = new Map(copie.elements.map((e) => [e.id, contactsDe(m, e.id).map((k) => k.element.id)]));
  reglerMulti({ copie: { ...copie, contacts } });
  return true;
}

export function collerCopie(): void {
  if (etat.copie) prendreOutil({ genre: 'coller', copie: etat.copie });
}

/** Copie en main, à poser où on veut. */
export function dupliquerChoix(): void {
  const f = active();
  if (f && etat.choix.size) prendreOutil({ genre: 'coller', copie: copier(f, etat.choix, tronconsVus(f, etat.troncons)) });
}

/** Quart de tour ou miroir : de l'appareil en main, sinon de ce qui est choisi. */
export function tournerChoix(geste: 'tour' | 'miroir'): void {
  const [f, o] = [active(), etat.outil];
  if (o.genre === 'poser') {
    const seul: FeuilleLibre = { id: '', titre: '', elements: [o.element], fils: [], notes: [] };
    reglerMulti({ outil: { ...o, element: tourner(seul, new Set([o.element.id]), geste).elements[0]! } });
  } else if (f && etat.choix.size) {
    const g = tourner(f, etat.choix, geste);
    const [dx, dy] = dansLaFeuille(g, etat.choix, 0, 0);
    ecrireFeuille(dx || dy ? deplacer(g, etat.choix, dx, dy) : g, { dire: true });
  }
}

/** Déplacement ramené dans la feuille : ce qui en sort ne serait pas imprimé. */
export function dansLaFeuille(f: FeuilleLibre, choix: ReadonlySet<string>, dx: number, dy: number): [number, number] {
  const b = boiteChoix(f, choix);
  if (!b) return [dx, dy];
  const entre = (d: number, min: number, max: number) => Math.max(Math.ceil(min / PAS), Math.min(Math.floor(max / PAS), d));
  const { l, h } = tailleDe(f);
  return [entre(dx, -b.x, l - b.x - b.l), entre(dy, HAUT_UTILE - b.y, h - b.y - b.h)];
}

/** Le seul appareil choisi, déplacé assez loin pour quitter ses lignes. */
export function ailleurs(f: FeuilleLibre, dx: number, dy: number): Pose | null {
  const [id] = etat.choix;
  return etat.relierSeul && etat.choix.size === 1 && id
    ? deplacerSeul(multiDuDossier(), f, id, ...dansLaFeuille(f, etat.choix, dx, dy))
    : null;
}

export function deplacerChoix(dx: number, dy: number, cle?: string): void {
  const f = active();
  if (!f || !etat.choix.size) return;
  const p = cle ? null : ailleurs(f, dx, dy);
  if (p) {
    if (!ecrirePose(p, f)) return;
    const la = active();
    const e = la?.elements.find((v) => v.id === p.element.id);
    // Rien ne l'a relié là où il arrive : ses fils sont en main.
    if (la && e && !p.tableau && aRaccorder(la, e)) prendreOutil({ genre: 'raccorder', id: e.id });
    return;
  }
  const g = deplacer(f, etat.choix, ...dansLaFeuille(f, etat.choix, dx, dy));
  // Glissé à la souris sous ce qui l'alimente : ses lignes viennent, comme quand on le pose.
  const [id] = etat.choix;
  const relie = !cle && etat.relierSeul && etat.choix.size === 1 && id ? alimenterAutour(multiDuDossier(), g, id) : g;
  if (relie !== g && !changement(f, g).court) ecrireFeuille(relie);
  else ecrireFeuille(g, { dire: true, cle });
}

/** Relie ce qui est déjà posé et attend encore ses lignes : ce qui est choisi, sinon toute la feuille. */
export function toutRelier(): void {
  const f = active();
  if (!f) return;
  const { feuille, relies } = relierTout(multiDuDossier(), f, etat.choix.size ? etat.choix : undefined);
  if (!relies) return afficherMessage(t('Rien à relier : placez chaque appareil sous celui qui l’alimente.'));
  if (!ecrireFeuille(feuille)) return;
  if (formatDe(feuille) !== formatDe(f)) reglerMulti({ recadrer: etat.recadrer + 1 });
  afficherMessage(
    relies === 1
      ? t('Un appareil relié. « Annuler » enlève ses lignes.')
      : t('{n} appareils reliés. « Annuler » enlève leurs lignes.', { n: relies }),
  );
}
