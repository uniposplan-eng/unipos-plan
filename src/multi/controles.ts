// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : ce qu'on a peut-être oublié dans le dessin (une borne en l'air, un contact sans bobine…).
// Ce que le courant ferait dans le dessin, et les rares règles du RGIE, sont dans controles-surs.ts.

import { t } from '../langues';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../modele/types';
import { attendu } from './actions';
import { boiteDe, dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { controlerLeCourant } from './controles-surs';
import { contactsDe, repereDe, tousElements } from './reperes';
import { bornesDe, boutsLibres, cleBorne, reseauDe } from './reseau';

export interface Controle {
  texte: string;
  /** Vrai : le montage ne peut pas marcher ainsi. */
  grave: boolean;
  feuille: string;
  /** Ce qui sera choisi en cliquant. */
  ids: string[];
}

/** Bornes laissées libres exprès le plus souvent : automates, blocs, sélecteurs, contacts à deux directions. */
const LIBRES_PERMIS =
  /^(automate|bloc$|commutateur-n|contact-inverseur|variateur|demarreur|relais-mesure|repartiteur|connexion|inverseur-source|horloge-module|horloge-astro|lecteur-badge|crepusculaire-module|thermostat-module|relais-niveau|relais-securite)/;
const SANS_REPERE_UNIQUE = new Set(['borne', 'tableau-depart', 'tableau', 'automate-entrees', 'automate-sorties']);

export function controler(m: MultiLibre, nom: (e: ElementLibre) => string): Controle[] {
  const r = reseauDe(m.feuilles);
  const tout: Controle[] = [];
  const dire = (f: FeuilleLibre, ids: string[], texte: string, grave = false) => tout.push({ texte, grave, feuille: f.id, ids });
  const pot = (e: ElementLibre, i: number) => r.potentiels.get(cleBorne(e, i))!;
  const nombre = new Map<string, number>();
  for (const e of tousElements(m)) for (const b of bornesDe(e)) nombre.set(pot(e, b.rang), (nombre.get(pot(e, b.rang)) ?? 0) + 1);

  // Court-circuit : une fois par endroit, d'abord sur une feuille où il se voit déjà toute seule (une barre passe
  // sur beaucoup de feuilles ; la faute, elle, est sur une seule).
  const vus = new Set<string>();
  const ici = r.courts.size ? m.feuilles.filter((f) => reseauDe([f]).courts.size) : [];
  for (const f of r.courts.size ? [...ici, ...m.feuilles] : [])
    for (const w of f.fils) {
      const p = r.potentiels.get(w.id)!;
      const c = r.courts.get(p);
      const g = r.groupes.get(p) ?? p;
      if (!c || vus.has(g)) continue;
      vus.add(g);
      const ids = f.fils.filter((x) => (r.groupes.get(r.potentiels.get(x.id)!) ?? '') === g).map((x) => x.id);
      dire(f, ids, t('Court-circuit : {conducteurs} se touchent', { conducteurs: c.join(' + ') }), true);
    }
  for (const f of m.feuilles) {
    const attente: { nom: string; id: string }[] = [];
    const { bornes, fils } = boutsLibres(f);
    // Une barre alimentée en attente (rien n'y est encore pris) n'est pas un oubli.
    for (const { fil } of fils)
      if (
        !r.conducteurs.has(r.potentiels.get(fil.id)!) &&
        (nombre.get(r.potentiels.get(fil.id)!) ?? 0) < 2 &&
        !tout.some((c) => c.ids.includes(fil.id))
      )
        dire(f, [fil.id], t('Un fil ne va nulle part'));
    const libres = new Map<string, number[]>();
    for (const b of bornes) libres.set(b.element.id, [...(libres.get(b.element.id) ?? []), b.rang]);
    for (const e of f.elements) {
      const s = symboleLibre(e.type);
      if (!s) continue;
      const l = libres.get(e.id) ?? [];
      const toutes = bornesDe(e);
      if (l.length && l.length === toutes.length) dire(f, [e.id], t('{nom} n’est relié à rien', { nom: nom(e) }));
      else if (l.length && !LIBRES_PERMIS.test(e.type)) {
        const noms = l.map((i) => toutes[i]!.nom).filter(Boolean);
        if (noms.length) dire(f, [e.id], t('{nom} : borne {bornes} pas reliée', { nom: nom(e), bornes: noms.join(', ') }));
        else dire(f, [e.id], t('{nom} : une borne n’est pas reliée', { nom: nom(e) }));
      }
      if (s.role === 'contact' && !e.maitre) dire(f, [e.id], t('{nom} : aucune bobine ne le commande', { nom: nom(e) }), true);
      if (s.role === 'maitre' && s.groupe === 'Commande' && !contactsDe(m, e.id).length)
        dire(f, [e.id], t('{nom} : cette bobine n’a aucun contact', { nom: nom(e) }));
      // La terre et les autres conducteurs ne se mélangent jamais. Un neutre sur une phase, lui, est normal en 3 x 230 V.
      for (const b of toutes) {
        const c = r.conducteurs.get(pot(e, b.rang));
        if (!c || r.courts.has(pot(e, b.rang))) continue;
        const voulu = attendu(b, toutes);
        if (b.nom === 'PE' && c !== 'PE')
          dire(f, [e.id], t('{nom} : sa borne de terre est sur {conducteur}, pas sur la terre', { nom: nom(e), conducteur: c }), true);
        // Un neutre ou un 0 V mis à la terre exprès à la source n'est pas une faute ; une phase, oui.
        else if (voulu && /^(L[123]|\+)$/.test(voulu) && c === 'PE' && !(e.type === 'transformateur' && b.rang >= 2))
          dire(f, [e.id], t('{nom} : sa borne {borne} est sur la terre', { nom: nom(e), borne: b.nom || voulu }), true);
      }
      // Un contact dont les deux bornes sont déjà ensemble ne coupe rien.
      const pontes = (dessinDe(e)?.passages ?? []).filter((q) => q.genre === 'contact' && pot(e, q.a) === pot(e, q.b));
      if (pontes.length && e.type !== 'permutateur')
        dire(f, [e.id], t('{nom} : ses deux bornes sont déjà reliées ensemble, il ne coupe rien', { nom: nom(e) }), true);
      // pas-traduire
      const vives = ['Récepteurs', 'Commande'].includes(s.groupe) ? toutes.filter((b) => b.nom !== 'PE') : [];
      if (vives.length === 2 && pot(e, vives[0]!.rang) === pot(e, vives[1]!.rang))
        dire(f, [e.id], t('{nom} : ses deux bornes sont sur le même fil, il ne marchera pas', { nom: nom(e) }), true);
      // Un renvoi tout seul ne mène nulle part.
      const suite = e.type === 'renvoi' ? String(proprietesDe(e).nom ?? '').trim() : '';
      if (suite && tousElements(m).filter((x) => symboleLibre(x.type)?.conducteur?.(proprietesDe(x)) === suite).length < 2)
        attente.push({ nom: suite, id: e.id });
      if (e.type === 'renvoi' && !suite) dire(f, [e.id], t('Un renvoi n’a pas de nom'));
    }
    if (attente.length)
      dire(
        f,
        attente.map((x) => x.id),
        t('À continuer sur une autre feuille : {noms}. Ces noms ne sont nulle part ailleurs.', {
          noms: attente.map((x) => x.nom).join(', '),
        }),
      );
    // Deux appareils posés l'un sur l'autre.
    f.elements.forEach((e, i) => {
      const a = boiteDe(e);
      for (const x of f.elements.slice(i + 1)) {
        const b = boiteDe(x);
        const l = Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x);
        const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (l > 0 && h > 0 && l * h > 0.4 * Math.min(a.l * a.h, b.l * b.h))
          dire(f, [e.id, x.id], t('{nom} et {autre} sont l’un sur l’autre', { nom: nom(e), autre: nom(x) }));
      }
    });
  }
  // Le même repère pour deux appareils différents, ou les mêmes bornes pour deux contacts d'une bobine.
  const parRepere = new Map<string, { f: FeuilleLibre; e: ElementLibre }[]>();
  const parBornes = new Map<string, { f: FeuilleLibre; e: ElementLibre }[]>();
  for (const f of m.feuilles)
    for (const e of f.elements) {
      const repere = repereDe(m, e).toUpperCase();
      if (repere && !e.maitre && !SANS_REPERE_UNIQUE.has(e.type)) parRepere.set(repere, [...(parRepere.get(repere) ?? []), { f, e }]);
      const n = String(proprietesDe(e).bornes ?? '');
      if (e.maitre && n) parBornes.set(`${e.maitre} ${n}`, [...(parBornes.get(`${e.maitre} ${n}`) ?? []), { f, e }]);
    }
  for (const [repere, l] of parRepere)
    if (l.length > 1)
      dire(l[1]!.f, [l[1]!.e.id], t('Le repère {repere} est donné à {n} appareils différents', { repere, n: String(l.length) }), true);
  for (const l of parBornes.values())
    if (l.length > 1)
      dire(
        l[1]!.f,
        [l[1]!.e.id],
        t('{nom} : deux contacts portent les mêmes numéros {bornes}', {
          nom: nom(l[1]!.e),
          bornes: String(proprietesDe(l[1]!.e).bornes),
        }),
      );
  tout.push(...controlerLeCourant(m, nom));
  return tout.sort((a, b) => Number(b.grave) - Number(a.grave));
}
