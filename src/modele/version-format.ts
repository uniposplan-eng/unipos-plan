// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// pas-traduire-fichier : noms de types d'éléments, jamais affichés.
//
// Numéro de format écrit dans un dossier. La 1.0.37, première version publiée, lit les formats 1 et 2
// et refuse poliment (« mettez le logiciel à jour ») tout ce qui est au-dessus. Un dossier simple garde
// donc le format 2, qu'elle ouvre comme avant ; dès qu'il contient une chose qu'elle perdrait ou ne
// dessinerait pas, il s'écrit en format 3 : elle le refuse au lieu de l'abîmer.
//
// En ajoutant quelque chose au dossier, le décider ici (tests/fichiers-relecture.test.ts le rappelle) :
// - type d'élément : dans TYPES_FORMAT_3 (jamais dans TYPES_1_0_37, liste figée) ;
// - champ de premier niveau du dossier : dans CHAMPS_DOSSIER ;
// - option d'un élément écrite sur le schéma : dans OPTIONS_FORMAT_3 (les options du matériel n'ont pas à
//   y être : la 1.0.37 ne s'en sert pas, mais les garde telles quelles) ;
// - réglage du plan : dans planNouveau.
// Une fois une version publiée qui lit le format 3, une nouveauté qu'elle perdrait demandera un format 4.

import { lireMetre } from '../materiel/metre';
import type { Plan } from './plan';
import type { DocumentUnipos, Noeud } from './types';

/** Plus grand format que ce programme sait lire. */
export const FORMAT_MAX = 3;

/** Types d'éléments connus de la 1.0.37 : liste figée. */
export const TYPES_1_0_37: ReadonlySet<string> = new Set(
  (
    'origine disjoncteur differentiel fusible cable tableau terre barrette-terre jeu-de-barres bornier compteur contact ' +
    'sectionneur-fusible interrupteur-rotatif protection transformateur relais parafoudre coffret-branchement courant prise ' +
    'prise-data interrupteur bouton-poussoir detecteur-mouvement point-lumineux ballast appareil chauffage chauffe-eau moteur ' +
    'borne-recharge pompe vanne chaudiere boite petit-appareil texte-libre borne source-sonore horloge gache serrure parlophone ' +
    'haut-parleur microphone detecteur-incendie contact-securite detecteur-vibrations camera unite-commande module ecran-tactile ' +
    'panneau-solaire onduleur batterie'
  ).split(' '),
);

/** Types ajoutés depuis : la 1.0.37 en ferait un petit appareil « ? ». */
export const TYPES_FORMAT_3: ReadonlySet<string> = new Set([
  'couteau-terre',
  'liaison-equipotentielle',
  'centrale',
  'codeur',
  'detecteur-intrusion',
]);

/** Options ajoutées depuis et écrites sur le schéma : la 1.0.37 l'imprimerait sans elles. */
const OPTIONS_FORMAT_3: Record<string, readonly string[]> = {
  compteur: ['sens', 'inscription'],
  relais: ['calibre', 'bobine'],
  cable: ['ecrireLongueur'],
};

/** Un type absent de la liste figée demande toujours le format 3, même si on a oublié de le décider. */
function noeudNouveau(n: Noeud): boolean {
  return (
    !TYPES_1_0_37.has(n.type) ||
    (OPTIONS_FORMAT_3[n.type] ?? []).some((cle) => String(n.proprietes[cle] || '').trim() !== '') ||
    n.enfants.some(noeudNouveau)
  );
}

/** Pièces mesurées ou posées en apparent (décembre 2026) : la 1.0.37 perdrait ces mesures. */
function planNouveau(plan: Plan): boolean {
  return (
    plan.libres.some(noeudNouveau) ||
    plan.pages.some((p) =>
      p.elements.some((e) => e.type === 'texte' && (e.longueur !== undefined || e.largeur !== undefined || e.apparent === true)),
    )
  );
}

const ancien = () => false;

/** Chaque champ de premier niveau du dossier : son contenu demande-t-il le format 3 ? */
export const CHAMPS_DOSSIER: Record<keyof DocumentUnipos, (d: DocumentUnipos) => boolean> = {
  format: ancien,
  versionFormat: ancien,
  infos: ancien,
  schema: (d) => noeudNouveau(d.schema),
  plan: (d) => planNouveau(d.plan),
  bandesEtiquettes: ancien,
  metre: (d) => lireMetre(d.metre) !== undefined,
  multifilaire: (d) => Object.keys(d.multifilaire ?? {}).length > 0,
  multiLibre: (d) => !!d.multiLibre?.feuilles.length,
};

/** Champs abandonnés exprès : étiquettes en cases entières (converties), relevé de mesures retiré en octobre 2026. */
const CHAMPS_ABANDONNES: ReadonlySet<string> = new Set(['etiquettes', 'mesures']);

/** Numéro de format à écrire pour ce dossier. */
export function formatAEcrire(d: DocumentUnipos): 2 | 3 {
  return Object.values(CHAMPS_DOSSIER).some((nouveau) => nouveau(d)) ? 3 : 2;
}

/** Champ de premier niveau que ce programme ne connaît pas (dossier d'une version plus récente) ? */
export const champInconnu = (cle: string): boolean => !(cle in CHAMPS_DOSSIER) && !CHAMPS_ABANDONNES.has(cle);
