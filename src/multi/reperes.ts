// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : repères (KM1, Q2…), place des appareils (feuille.colonne), lien entre une bobine et ses
// contacts, numéros des contacts, des bornes et des fils.

import type { ElementLibre, FeuilleLibre, MultiLibre } from '../modele/types';
import { refaire, type Copie } from './actions';
import { dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { milieuDe } from './colonnes';
import { tailleDe } from './format';
import { cleBorne, conducteurDuFil, reseauDe } from './reseau';

export const tousElements = (m: MultiLibre): ElementLibre[] => m.feuilles.flatMap((f) => f.elements);

/** Repère écrit : le sien, ou celui de l'appareil dont ce contact fait partie. */
export function repereDe(m: MultiLibre, e: ElementLibre): string {
  if (e.maitre) return tousElements(m).find((x) => x.id === e.maitre)?.repere ?? e.repere ?? '';
  return e.repere ?? '';
}

/** Premier repère libre : KM1, KM2… ; `pris` : ceux donnés dans le même geste. */
export function repereLibre(m: MultiLibre, lettre: string, pris: readonly string[] = []): string {
  const occupes = new Set([...tousElements(m).map((e) => e.repere?.toUpperCase()), ...pris.map((r) => r.toUpperCase())]);
  let i = 1;
  while (occupes.has(`${lettre}${i}`.toUpperCase())) i++;
  return `${lettre}${i}`;
}

/** Repère d'un appareil qu'on pose ; un contact n'en a pas avant d'être lié, une borne porte celui de son bornier. */
export function repereNeuf(m: MultiLibre, e: ElementLibre, pris: readonly string[] = []): string | undefined {
  const s = symboleLibre(e.type);
  if (!s?.lettre || s.role === 'contact' || e.type === 'borne') return undefined;
  const lettre = /^[A-Za-z]+/.exec(e.repere ?? '')?.[0] ?? s.lettre;
  return repereLibre(m, lettre, pris);
}

/** « 2.4 » : feuille 2, colonne 4, celle où se trouve le milieu de l'appareil. */
export const placeDe = (m: MultiLibre, f: FeuilleLibre, e: ElementLibre): string =>
  `${m.feuilles.indexOf(f) + 1}.${Math.max(0, Math.min(9, Math.floor(milieuDe(e) / (tailleDe(f).l / 10))))}`;

export function placeParId(m: MultiLibre, id: string | undefined): string {
  for (const f of m.feuilles) {
    const e = f.elements.find((x) => x.id === id);
    if (e) return placeDe(m, f, e);
  }
  return '';
}

/** Contacts d'une bobine (ou d'un relais thermique), dans l'ordre des feuilles, avec leurs bornes et leur place. */
export const contactsDe = (m: MultiLibre, maitre: string): { element: ElementLibre; bornes: string; place: string }[] =>
  m.feuilles.flatMap((f) =>
    f.elements
      .filter((e) => e.maitre === maitre)
      .map((e) => ({ element: e, bornes: String(proprietesDe(e).bornes ?? ''), place: placeDe(m, f, e) })),
  );

/** Fin des numéros d'un contact auxiliaire, derrière sa dizaine (13-14, 21-22, 15-16-18…). */
const FINS: Record<string, readonly number[]> = {
  'contact-f': [3, 4],
  'contact-o': [1, 2],
  'contact-inverseur': [1, 2, 4],
  'contact-f-travail': [7, 8],
  'contact-f-repos': [7, 8],
  'contact-o-travail': [5, 6],
  'contact-o-repos': [5, 6],
  'contact-inverseur-travail': [5, 6, 8],
};

/** Numéros libres d'un contact chez ce maître : une dizaine par contact (13-14, puis 23-24 ou 21-22…). */
export function numerosLibres(m: MultiLibre, maitre: string, type: string, sauf?: string): string {
  const pris = contactsDe(m, maitre)
    .filter((c) => c.element.id !== sauf)
    .map((c) => c.bornes);
  const chef = tousElements(m).find((e) => e.id === maitre);
  // Relais thermique : 95-96 à ouverture, 97-98 à fermeture.
  if (chef?.type === 'relais-thermique') return type === 'contact-o' ? '95-96' : '97-98';
  const fins = FINS[type];
  // Télérupteur, horloge… : une borne après l'autre (1-2, 3-4).
  if (!fins || chef?.type === 'telerupteur') {
    const max = Math.max(0, ...pris.flatMap((b) => b.split('-').map(Number)).filter(Number.isFinite));
    return `${max + 1}-${max + 2}`;
  }
  const dizaines = new Set(pris.map((b) => /^(\d+)\d/.exec(b)?.[1]));
  let i = 1;
  while (dizaines.has(String(i))) i++;
  return fins.map((k) => `${i}${k}`).join('-');
}

/** Donne à un contact l'appareil qui le commande, et des numéros de bornes libres chez lui. */
export function lierContact(m: MultiLibre, contact: string, maitre: string | undefined): MultiLibre {
  return {
    ...m,
    feuilles: m.feuilles.map((f) => ({
      ...f,
      elements: f.elements.map((e): ElementLibre => {
        if (e.id !== contact) return e;
        const { maitre: _m, repere: _r, ...reste } = e;
        if (!maitre) return reste;
        const numeros = 'bornes' in proprietesDe(e) ? { p: { ...e.p, bornes: numerosLibres(m, maitre, e.type, e.id) } } : {};
        return { ...reste, maitre, ...numeros };
      }),
    })),
  };
}

export const estBorne = (e: ElementLibre): boolean => e.type === 'borne';
export const nomDuBornier = (e: ElementLibre): string => String(proprietesDe(e).bornier ?? '').trim();

/** Le nom du bornier s'écrit à gauche de sa première borne ; une borne juste à droite d'une autre ne le répète pas. */
export function nomDevant(m: MultiLibre, e: ElementLibre): string {
  const f = m.feuilles.find((x) => x.elements.includes(e));
  const voisine = f?.elements.some(
    (x) => x !== e && estBorne(x) && x.y === e.y && x.x < e.x && e.x - x.x <= 3 && nomDuBornier(x) === nomDuBornier(e),
  );
  return voisine ? '' : nomDuBornier(e);
}

/** Prochain numéro libre d'un bornier (X1 : 1, 2, 3…). */
export function numeroBorne(m: MultiLibre, bornier: string): string {
  const pris = tousElements(m)
    .filter((e) => e.type === 'borne')
    .map(proprietesDe)
    .filter((p) => p.bornier === bornier)
    .map((p) => Number(p.numero))
    .filter(Number.isFinite);
  return String(Math.max(0, ...pris) + 1);
}

/** Un contact dont la bobine n'existe plus (ou est dans un autre dossier) n'a plus de maître : il le dit au lieu de le taire. */
const sansMaitre = ({ maitre: _parti, ...e }: ElementLibre): ElementLibre => e;

/** Ce geste a effacé une bobine, un thermique, un tableau : ce qui en dépendait reste, sans maître, sur toutes les feuilles. */
export function lacherContacts(avant: MultiLibre, apres: MultiLibre): MultiLibre {
  const la = new Set(tousElements(apres).map((e) => e.id));
  const partis = new Set(tousElements(avant).flatMap((e) => (la.has(e.id) ? [] : [e.id])));
  const perdu = (e: ElementLibre) => !!e.maitre && partis.has(e.maitre);
  if (!partis.size || !tousElements(apres).some(perdu)) return apres;
  return {
    ...apres,
    feuilles: apres.feuilles.map((f) =>
      f.elements.some(perdu) ? { ...f, elements: f.elements.map((e) => (perdu(e) ? sansMaitre(e) : e)) } : f,
    ),
  };
}

/** Appareil prêt à poser : son repère, ou les numéros de bornes libres chez sa bobine, ou le numéro suivant du bornier. */
export function appareilNeuf(m: MultiLibre, e: ElementLibre): ElementLibre {
  if (e.maitre) return 'bornes' in proprietesDe(e) ? { ...e, p: { ...e.p, bornes: numerosLibres(m, e.maitre, e.type, e.id) } } : e;
  if (e.type === 'borne') return { ...e, p: { ...e.p, numero: numeroBorne(m, String(proprietesDe(e).bornier ?? '')) } };
  const repere = repereNeuf(m, e);
  return repere ? { ...e, repere } : e;
}

/** Copie prête à coller : repères suivants, et numéros libres pour ce qui reste lié à un appareil de l'original. */
export function copieNeuve(m: MultiLibre, c: Copie, dx: number, dy: number): Copie {
  const pris: string[] = [];
  // Dans l'ordre des repères de l'original : KM2 et KM3 gardent leur rôle, quel que soit l'ordre où ils sont posés.
  const reperes = new Map<string, string | undefined>();
  // Deux appareils du même repère (un bouton à deux contacts) le gardent en commun.
  const suivants = new Map<string, string>();
  const cle = (e: ElementLibre) => e.repere?.toUpperCase() ?? '';
  for (const e of [...c.elements].sort((a, b) => (a.repere ?? '').localeCompare(b.repere ?? '', 'fr', { numeric: true }))) {
    const r = suivants.get(cle(e)) ?? repereNeuf(m, e, pris);
    if (r) pris.push(r);
    if (r && cle(e)) suivants.set(cle(e), r);
    reperes.set(e.id, r);
  }
  // Un contact sans bobine garde le repère tapé à la main.
  const copiee = refaire(c, dx, dy, (e) => reperes.get(e.id) ?? suivants.get(cle(e)) ?? e.repere);
  const connus = new Set([...tousElements(m), ...copiee.elements].map((e) => e.id));
  const neuve = { ...copiee, elements: copiee.elements.map((e) => (e.maitre && !connus.has(e.maitre) ? sansMaitre(e) : e)) };
  const elements: ElementLibre[] = [];
  for (const e of neuve.elements) {
    const dedans = neuve.elements.some((x) => x.id === e.maitre);
    if (dedans || (!e.maitre && e.type !== 'borne')) elements.push(e);
    else {
      const suite: MultiLibre = { feuilles: [...m.feuilles, { id: '', titre: '', elements, fils: [], notes: [] }] };
      elements.push(appareilNeuf(suite, e));
    }
  }
  return { ...neuve, elements };
}

/**
 * Numéro de chaque fil : un par potentiel, donné à la suite, feuille après feuille, de gauche à droite. Un numéro
 * tapé à la main vaut pour tout son potentiel et n'est donné à aucun autre. Il reste le même des deux côtés d'une borne de bornier, et au bord d'un tableau dessiné avec ses départs. Ce qui porte un nom (L1, N, terre) n'en a pas.
 */
export function numerosDeFils(m: MultiLibre): Map<string, string> {
  const r = reseauDe(m.feuilles);
  const ponts = new Map<string, string>();
  const bout = (p: string): string => {
    let q = p;
    while (ponts.has(q)) q = ponts.get(q)!;
    return q;
  };
  // Deux numéros tapés, un de chaque côté : chacun garde le sien.
  const tapes = new Map<string, string>();
  for (const f of m.feuilles) for (const w of f.fils) if (w.numero) tapes.set(r.potentiels.get(w.id)!, w.numero);
  const traverses = tousElements(m).flatMap((e) =>
    estBorne(e) ? [{ e, de: 0, a: 1 }] : e.type === 'tableau' ? (dessinDe(e)?.passages ?? []).map((p) => ({ e, de: p.a, a: p.b })) : [],
  );
  for (const { e, de, a: sortie } of traverses) {
    const [a, b] = [bout(r.potentiels.get(cleBorne(e, de))!), bout(r.potentiels.get(cleBorne(e, sortie))!)];
    const [na, nb] = [tapes.get(a), tapes.get(b)];
    if (a === b || (na && nb && na !== nb)) continue;
    ponts.set(b, a);
    if (nb) tapes.set(a, nb);
  }
  const potentiel = (cle: string): string => bout(r.potentiels.get(cle)!);
  const fils = m.feuilles.flatMap((f) =>
    [...f.fils].sort(
      (a, b) => Math.min(...a.points.map((p) => p[0])) - Math.min(...b.points.map((p) => p[0])) || a.points[0]![1] - b.points[0]![1],
    ),
  );
  const nommes = new Set(
    tousElements(m)
      .filter((e) => symboleLibre(e.type)?.conducteur)
      .map((e) => potentiel(cleBorne(e, 0))),
  );
  const parPotentiel = new Map<string, string>();
  for (const w of fils) if (w.numero) parPotentiel.set(potentiel(w.id), w.numero);
  const pris = new Set(parPotentiel.values());
  let k = 1;
  const resultat = new Map<string, string>();
  for (const w of fils) {
    const p = potentiel(w.id);
    // Une arrivée porte déjà son nom, et la terre ne se numérote pas.
    if ((nommes.has(p) || conducteurDuFil(r, w) === 'PE') && !w.numero) continue;
    let no = parPotentiel.get(p);
    if (!no) {
      while (pris.has(String(k))) k++;
      no = String(k++);
      parPotentiel.set(p, no);
    }
    resultat.set(w.id, no);
  }
  return resultat;
}
