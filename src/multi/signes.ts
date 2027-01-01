// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : le symbole officiel d'un appareil (RGIE, tableau 2.23 G), dessiné dans son bloc au-dessus de son
// nom. C'est le même dessin que dans l'unifilaire. L'interphone et la pompe viennent de l'IEC 60617. Les autres (climatisation,
// pompe à chaleur, chaudière, alarme, baie) gardent leur nom seul : le rectangle est le symbole général d'un objet (IEC 60617,
// S00059 à S00061), prévu quand il n'y en a pas d'autre (IEC TS 63064, 4.1). Jamais de dessin à nous ici.

import { appareil, borneRecharge, chauffage, chauffeEau, moteur } from '../symboles/catalogue/appareils';
import { interrupteur } from '../symboles/catalogue/commande';
import { boiteEnglobante } from '../symboles/geometrie';
import { dessinVersGroupeSvg } from '../symboles/rendu-svg';
import type { Dessin } from '../symboles/types';
import { cercle, ligne, nb, rect, trace, type TexteLibre } from './catalogue-base';
import { arc, continu, onde, titreDans } from './catalogue-recepteurs';

const { optionsParDefaut: APPAREIL } = appareil;
const officiel = (type: typeof APPAREIL.type) => () => appareil.dessiner({ ...APPAREIL, type });
const DESSINS: Readonly<Record<string, () => Dessin>> = {
  cuisiniere: officiel('cuisiniere'),
  four: officiel('four'),
  'micro-ondes': officiel('micro-ondes'),
  'lave-vaisselle': officiel('lave-vaisselle'),
  'lave-linge': officiel('lave-linge'),
  'seche-linge': officiel('seche-linge'),
  frigo: officiel('frigo'),
  congelateur: officiel('congelateur'),
  ventilateur: officiel('ventilateur'),
  chauffage: () => chauffage.dessiner(chauffage.optionsParDefaut),
  'chauffe-eau': () => chauffeEau.dessiner(chauffeEau.optionsParDefaut),
  'chauffe-eau-accumulation': () => chauffeEau.dessiner({ accumulation: true }),
  moteur: () => moteur.dessiner(moteur.optionsParDefaut),
  borne: () => borneRecharge.dessiner(borneRecharge.optionsParDefaut),
};

/** Place du symbole en haut du bloc (mm) ; le nom prend le reste. */
const [HAUT, GRAND] = [0.6, 6];

/** Redresseur, batterie, onduleur : une alimentation secourue. */
const secourue = (cx: number): string => {
  const [y, c] = [HAUT + 0.6, 4.6];
  const boite = (x: number, dessus: string, dessous: string) =>
    `<g transform="translate(${nb(x)} ${nb(y)})">${rect(0, 0, c, c)}${ligne(0, c, c, 0)}${dessus}${dessous}</g>`;
  const petit = (x: number, py: number) => `<g transform="translate(${x} ${py}) scale(0.62)">${continu(0, 0)}</g>`;
  const m = y + c / 2;
  return (
    boite(cx - 7, onde(1.3, 1.3, 1.7), petit(3.3, 3.5)) +
    boite(cx + 2.4, petit(1.3, 1.1), onde(3.3, 3.5, 1.7)) +
    ligne(cx - 2.4, m, cx - 0.35, m) +
    ligne(cx - 0.35, m - 1.5, cx - 0.35, m + 1.5) +
    ligne(cx + 0.35, m - 0.75, cx + 0.35, m + 0.75, 0.7) +
    ligne(cx + 0.35, m, cx + 2.4, m)
  );
};

/** Les deux enroulements d'un transformateur, primaire en haut. */
const transformateur = (cx: number): string => {
  const bobinage = (y: number, sens: 0 | 1) =>
    [0, 1, 2].map((i) => arc(cx - 2.25 + i * 1.5, y, 0.75, cx - 0.75 + i * 1.5, y, sens)).join('');
  const m = HAUT + GRAND / 2;
  return (
    trace(`M${nb(cx - 2.25)} ${HAUT + 0.4}V${nb(m - 1.4)}M${nb(cx + 2.25)} ${HAUT + 0.4}V${nb(m - 1.4)}`) +
    bobinage(m - 1.4, 0) +
    ligne(cx - 2.5, m, cx + 2.5, m) +
    bobinage(m + 1.4, 1) +
    trace(`M${nb(cx - 2.25)} ${nb(m + 1.4)}V${nb(HAUT + GRAND - 0.4)}M${nb(cx + 2.25)} ${nb(m + 1.4)}V${nb(HAUT + GRAND - 0.4)}`)
  );
};
/** Interphone (IEC 60617, S00497) : un rectangle, le haut-parleur et la double flèche de la parole dans les deux sens. */
const interphone = (cx: number): string => {
  const [x, y, l, h] = [cx - 4, HAUT, 8, GRAND];
  const [d, m] = [x + l, y + h / 2];
  const pointe = (bout: number, sens: 1 | -1) => trace(`M${nb(bout)} ${nb(m)}l${-0.9 * sens} -0.45v0.9Z`, '#000');
  return (
    rect(x, y, l, h) +
    rect(d - 4.2, m - 1, 1.1, 2) +
    trace(`M${nb(d - 3.1)} ${nb(m - 1)}L${nb(d)} ${nb(y)}M${nb(d - 3.1)} ${nb(m + 1)}L${nb(d)} ${nb(y + h)}`) +
    ligne(d - 1.1, m, d + 1.1, m) +
    pointe(d + 1.7, 1) +
    pointe(d - 1.7, -1)
  );
};
/** Pompe (IEC 60617, S01422 ; ISO 14617, 2301) : un rond et deux traits qui se rejoignent du côté de la sortie. */
const pompe = (cx: number): string => {
  const [r, m] = [GRAND / 2, HAUT + GRAND / 2];
  return cercle(cx, m, r) + trace(`M${nb(cx)} ${nb(m - r)}L${nb(cx + r)} ${nb(m)}L${nb(cx)} ${nb(m + r)}`);
};
const COMPOSES: Readonly<Record<string, (cx: number) => string>> = { asi: secourue, transfo: transformateur, interphone, pompe };

/** Un dessin de l'unifilaire, sans son bout de fil : ici, les fils arrivent sur les bornes du bloc. */
function reprendre(dessin: Dessin, cx: number, haut: number, grand: number): string {
  const primitives = dessin.primitives.filter((p) => !(p.type === 'ligne' && p.x1 === 0 && p.y1 === 0 && p.y2 === 0));
  const b = boiteEnglobante({ ...dessin, primitives, connexions: [] });
  const k = grand / b.h;
  const svg = dessinVersGroupeSvg({ ...dessin, primitives })
    .replaceAll('currentColor', '#000')
    .replaceAll('style="fill:var(--fond-symbole,#fff)"', 'fill="#fff"');
  return `<g transform="translate(${nb(cx - (b.x + b.l / 2) * k)} ${nb(haut - b.y * k)}) scale(${nb(k)})">${svg}</g>`;
}

/** Gradateur du RGIE (tableau 2.23 E). */
export const gradateur = (cx: number, haut: number, grand: number): string =>
  reprendre(interrupteur.dessiner({ ...interrupteur.optionsParDefaut, gradateur: true }), cx, haut, grand);

/** Dedans d'un bloc : son symbole et son nom dessous, ou son nom seul au milieu. */
export function dedansDuBloc(signe: unknown, titre: unknown, l: number, h: number): { svg: string; textes: TexteLibre[] } {
  const nom = String(titre ?? '');
  const dessin = DESSINS[String(signe ?? '')]?.();
  const compose = COMPOSES[String(signe ?? '')];
  if (!dessin && !compose) return { svg: '', textes: titreDans(nom, l, h) };
  // Le nom : la hauteur qui reste sous le symbole.
  const bas = HAUT + GRAND;
  const textes = titreDans(nom, l, h - bas + 0.6).map((x) => ({ ...x, y: x.y + bas - 0.3 }));
  if (!dessin) return { svg: compose!(l / 2), textes };
  return { svg: reprendre(dessin, l / 2, HAUT, GRAND), textes };
}
