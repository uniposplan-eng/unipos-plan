// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre, bouton « Vérifier » : ce que le courant ferait dans ce qui est dessiné, en suivant chaque fil
// jusqu'à sa source, à travers les disjoncteurs et les contacts. Deux sortes de remarques, jamais mélangées :
// - certaines (grave) : une loi physique (ce qui passe par un différentiel doit en revenir), ou une phrase du RGIE qui
//   le dit en toutes lettres (5.3.3.2 c, 5.4.3.5) ;
// - à regarder : ce que le dessin ne montre pas, et qui existe peut-être autrement.
// Pas de contrôle de la tension d'une bobine : le dessin ne la donne pas, et le programme ne devine pas.

import { t } from '../langues';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../modele/types';
import { TABLEAU_4_11 } from '../rgie/calibre';
import type { Controle } from './controles';
import { conducteurDuNom } from './catalogue-base';
import { boiteDe, dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { preparer } from './essai';
import { bornesDe, cleBorne } from './reseau';

// pas-traduire
const RECEPTEURS = new Set(['Récepteurs', 'Appareils', 'Commande']);
const DIFFERENTIEL = /^(disjoncteur-)?differentiel$/;
/** Ce qui coupe d'habitude un fil : jamais un conducteur de protection. */
const COUPE = /^(disjoncteur|differentiel|fusible|sectionneur|interrupteur|contact|poussoir|va-et-vient|permutateur|commutateur)/;
const MOTEURS = /^(moteur-tri|moteur-tri-6|moteur-deux-vitesses|moteur-bagues)$/;
const SURCHARGE = /^(relais-thermique|disjoncteur-moteur|disjoncteur-puissance|variateur|demarreur)$/;
/** Interrupteurs d'une lampe : la phase, jamais le neutre seul. */
const UNIPOLAIRE = /^(interrupteur|interrupteur-double|va-et-vient|permutateur|variateur-mural)$/;
const PHASE = /^L[123]$/;

interface Passage {
  a: string;
  b: string;
  e: ElementLibre;
}

/** Tout ce qu'on atteint depuis ces points, sans passer par ce que `sans` refuse. */
function atteints(
  voisins: ReadonlyMap<string, Passage[]>,
  depuis: Iterable<string>,
  sans: (p: Passage) => boolean = () => false,
): Set<string> {
  const vus = new Set(depuis);
  const suite = [...vus];
  for (let k = suite.pop(); k !== undefined; k = suite.pop())
    for (const p of voisins.get(k) ?? []) {
      const q = p.a === k ? p.b : p.a;
      if (vus.has(q) || sans(p)) continue;
      vus.add(q);
      suite.push(q);
    }
  return vus;
}

export function controlerLeCourant(m: MultiLibre, nom: (e: ElementLibre) => string): Controle[] {
  const { reseau, elements, parId, sources } = preparer(m.feuilles);
  const pot = (e: ElementLibre, i: number) => reseau.potentiels.get(cleBorne(e, i))!;
  const feuilleDe = new Map(m.feuilles.flatMap((f) => f.elements.map((e): [string, FeuilleLibre] => [e.id, f])));
  const tout: Controle[] = [];
  const dire = (ids: ElementLibre[], texte: string, grave: boolean) =>
    tout.push({ texte, grave, feuille: feuilleDe.get(ids[0]!.id)!.id, ids: ids.map((e) => e.id) });

  const passages = elements.flatMap((e): Passage[] => [
    ...(dessinDe(e)?.passages ?? []).map((p) => ({ a: pot(e, p.a), b: pot(e, p.b), e })),
    ...(e.type === 'demarreur' ? [0, 1, 2].map((i) => ({ a: pot(e, i), b: pot(e, i + 3), e })) : []),
  ]);
  const voisins = new Map<string, Passage[]>();
  for (const p of passages) for (const k of new Set([p.a, p.b])) voisins.set(k, [...(voisins.get(k) ?? []), p]);

  const nomSource = (etiquette: string) => etiquette.split('|')[1]!;
  /** Les points d'où vient chaque conducteur : L1, L2, L3, N, PE. */
  const venant = (quoi: (n: string) => boolean) => sources.filter((s) => quoi(nomSource(s.etiquette))).map((s) => s.cle);
  const actifs = venant((n) => PHASE.test(n) || n === 'N');
  const alimentes = atteints(voisins, actifs);

  // 1. Tout ce qui part par un différentiel doit en revenir (sinon il déclenche : c'est son travail).
  const recepteurs = elements.filter((e) => RECEPTEURS.has(symboleLibre(e.type)?.groupe ?? ''));
  for (const d of elements.filter((e) => DIFFERENTIEL.test(e.type))) {
    const autrement = atteints(voisins, actifs, (p) => p.e === d);
    for (const e of recepteurs) {
      const vives = bornesDe(e).filter((b) => b.nom !== 'PE' && alimentes.has(pot(e, b.rang)));
      const par = vives.filter((b) => !autrement.has(pot(e, b.rang)));
      const hors = vives.filter((b) => autrement.has(pot(e, b.rang)));
      if (!par.length || !hors.length) continue;
      dire(
        [e, d],
        t('{nom} : sa borne {a} passe par le différentiel {d}, sa borne {b} non. {d} déclenchera dès que {nom} marchera.', {
          nom: nom(e),
          a: par[0]!.nom || String(par[0]!.rang + 1),
          b: hors[0]!.nom || String(hors[0]!.rang + 1),
          d: nom(d),
        }),
        true,
      );
    }
  }

  // 2. Chaque fil de terre arrive à la terre, et rien ne peut le couper en route (5.4.3.5).
  const terres = [
    ...venant((n) => n === 'PE'),
    // Un onduleur ou un transformateur donne aussi « PE » : la terre écrite reste une terre.
    ...elements.filter((e) => conducteurDuNom(symboleLibre(e.type)?.conducteur?.(proprietesDe(e))) === 'PE').map((e) => pot(e, 0)),
  ];
  const relies = atteints(voisins, terres);
  const jamaisCoupes = atteints(voisins, terres, (p) => COUPE.test(p.e.type));
  const perdues = new Map<string, ElementLibre[]>();
  const branches = new Set(m.feuilles.flatMap((f) => f.fils.map((w) => reseau.potentiels.get(w.id)!)));
  for (const e of elements)
    for (const b of bornesDe(e)) {
      const k = pot(e, b.rang);
      if (b.nom !== 'PE' || !branches.has(k) || reseau.courts.has(k)) continue;
      // Sur un autre conducteur (le neutre, une phase) : déjà dit, en mieux.
      if (!relies.has(k) && (reseau.conducteurs.get(k) ?? 'PE') === 'PE') perdues.set(k, [...(perdues.get(k) ?? []), e]);
      else if (relies.has(k) && !jamaisCoupes.has(k)) {
        const ici = atteints(voisins, [k], (q) => COUPE.test(q.e.type));
        const coupant = passages.find((p) => COUPE.test(p.e.type) && ici.has(p.a) !== ici.has(p.b))?.e;
        if (coupant)
          dire(
            [e, coupant],
            t('{nom} : son fil de terre passe par {coupe}. Rien ne peut couper un fil de terre (RGIE 5.4.3.5).', {
              nom: nom(e),
              coupe: nom(coupant),
            }),
            true,
          );
      }
    }
  for (const l of perdues.values()) {
    const uns = [...new Set(l)];
    dire(uns, t('{noms} : le fil de terre n’arrive à aucune terre', { noms: uns.map(nom).join(', ') }), true);
  }

  // 3. Un interrupteur à un pôle sur le neutre (5.3.3.2 c) : la lampe éteinte resterait sous tension.
  const phases = atteints(
    voisins,
    venant((n) => PHASE.test(n)),
  );
  const neutres = atteints(
    voisins,
    venant((n) => n === 'N'),
  );
  for (const e of elements) {
    if (!UNIPOLAIRE.test(e.type)) continue;
    const l = dessinDe(e)?.passages ?? [];
    if (e.type === 'interrupteur' && l.length > 1) continue;
    const bornes = l.flatMap((p) => [pot(e, p.a), pot(e, p.b)]);
    if (bornes.some((k) => neutres.has(k)) && !bornes.some((k) => phases.has(k)))
      dire(
        [e],
        t('{nom} coupe le neutre. Un interrupteur à un pôle coupe la phase, jamais le neutre (RGIE 5.3.3.2 c).', { nom: nom(e) }),
        true,
      );
  }

  // 4. Deux contacteurs qui, fermés ensemble, mettent deux conducteurs en court-circuit : chacun doit bloquer l'autre.
  const poles = new Map<string, Passage[]>();
  for (const p of passages) if (p.e.type === 'contacteur-poles' && p.e.maitre) poles.set(p.e.maitre, [...(poles.get(p.e.maitre) ?? []), p]);
  const fermes = new Set(passages.filter((p) => !/^(contact|poussoir|arret-urgence)/.test(p.e.type) && !p.e.maitre));
  const etiquettes = sources.filter((s) => PHASE.test(nomSource(s.etiquette)) || nomSource(s.etiquette) === 'N');
  const court = (maitres: string[]): [string, string] | null => {
    const joints = new Set(maitres.flatMap((x) => poles.get(x)!));
    for (const s of etiquettes) {
      const la = atteints(voisins, [s.cle], (p) => !joints.has(p) && !fermes.has(p));
      const autre = etiquettes.find((x) => nomSource(x.etiquette) !== nomSource(s.etiquette) && la.has(x.cle));
      if (autre) return [nomSource(s.etiquette), nomSource(autre.etiquette)];
    }
    return null;
  };
  /** Un contact de `x` coupe-t-il la bobine `y` ? */
  const bloque = (x: string, y: string) => {
    const bobine = parId.get(y);
    if (!bobine) return true;
    return bornesDe(bobine).some((b) => {
      const k = pot(bobine, b.rang);
      const partout = venant((n) => n !== 'PE');
      const avec = atteints(voisins, partout).has(k);
      return avec && !atteints(voisins, partout, (p) => p.e.maitre === x && /-o($|-)|inverseur/.test(p.e.type)).has(k);
    });
  };
  /** Un triangle de verrouillage mécanique dessiné entre leurs pôles ; le repère du contacteur peut être entre les deux. */
  const mecanique = (x: string, y: string) =>
    m.feuilles.some((f) =>
      f.elements.some((v) => {
        if (v.type !== 'verrouillage') return false;
        const a = boiteDe(v);
        const touche = (id: string) =>
          f.elements.some((e) => {
            if (e.maitre !== id || e.type !== 'contacteur-poles') return false;
            const b = boiteDe(e);
            return a.x < b.x + b.l + 15 && b.x < a.x + a.l + 15 && a.y < b.y + b.h + 2.5 && b.y < a.y + a.h + 2.5;
          });
        return touche(x) && touche(y);
      }),
    );
  const ids = [...poles.keys()].filter((id) => parId.has(id));
  const seuls = new Set(ids.filter((x) => !court([x])));
  ids.forEach((x, i) => {
    for (const y of ids.slice(i + 1)) {
      if (!seuls.has(x) || !seuls.has(y) || mecanique(x, y)) continue;
      const c = court([x, y]);
      if (!c || (bloque(x, y) && bloque(y, x))) continue;
      const [a, b] = [parId.get(x)!, parId.get(y)!];
      dire(
        [a, b],
        t(
          '{a} et {b} fermés ensemble mettraient {l1} et {l2} en court-circuit : il manque un contact de l’un qui bloque l’autre, dans les deux sens',
          {
            a: nom(a),
            b: nom(b),
            l1: c[0],
            l2: c[1],
          },
        ),
        false,
      );
    }
  });

  // 5. Un moteur triphasé sans rien contre la surcharge devant lui : la protection est peut-être ailleurs.
  for (const e of elements) {
    if (!MOTEURS.test(e.type)) continue;
    // Étoile-triangle : le relais thermique est souvent dans les seuls fils U1, V1, W1.
    const siennes = e.type === 'moteur-tri-6' ? /^[UVW]1$/ : /^(?!PE$)/;
    const k = bornesDe(e).filter((b) => siennes.test(b.nom) && phases.has(pot(e, b.rang)));
    if (!k.length) continue;
    const devant = atteints(
      voisins,
      k.map((b) => pot(e, b.rang)),
      (p) => SURCHARGE.test(p.e.type),
    );
    if (etiquettes.some((s) => devant.has(s.cle)))
      dire(
        [e],
        t('{nom} : aucune protection contre la surcharge dessinée devant lui (relais thermique ou disjoncteur moteur)', { nom: nom(e) }),
        false,
      );
  }

  // 6. Le tableau 4.11 ne vaut que pour un logement ; ailleurs, le courant admissible se calcule.
  for (const e of elements) {
    if (!/^(disjoncteur|disjoncteur-differentiel|fusible)$/.test(e.type)) continue;
    const p = proprietesDe(e);
    const lire = (x: unknown) => Number(String(x ?? '').replace(',', '.'));
    const calibre = lire(/^\s*(\d+(?:[.,]\d+)?)\s*A?\s*$/.exec(String(p.calibre ?? ''))?.[1] ?? NaN);
    const section = lire(/^\s*(?:\d+\s*[Gx×]\s*)?(\d+(?:[.,]\d+)?)\s*(?:mm²)?\s*$/i.exec(String(p.section ?? ''))?.[1] ?? NaN);
    const ligne = TABLEAU_4_11.find((l) => l[0] === section);
    const max = ligne?.[e.type === 'fusible' ? 1 : 2];
    if (max !== undefined && calibre > max)
      dire(
        [e],
        t(
          '{nom} : {calibre} A pour un câble de {section} mm². Dans un logement, {max} A au maximum (RGIE 4.4.1.4, tableau 4.11) ; ailleurs, à calculer.',
          {
            nom: nom(e),
            calibre: String(calibre).replace('.', ','),
            section: String(section).replace('.', ','),
            max,
          },
        ),
        false,
      );
  }
  return tout;
}
