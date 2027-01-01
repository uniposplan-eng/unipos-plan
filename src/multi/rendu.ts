// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : le dessin d'une feuille, le même à l'écran et sur le papier (mm, dans la zone utile).

import { t } from '../langues';

import type { ConducteurLibre, ElementLibre, FeuilleLibre, MultiLibre, PointLibre } from '../modele/types';
import { suiteDe } from './accroche';
import { etendue, tailleDe } from './format';
import { boiteDe, dessinDe, proprietesDe, symboleLibre, type DessinLibre, type TexteLibre } from './catalogue';
import { lignesDe, lignesDuCable, sectionEcrite } from './catalogue-base';
import { coffretsDe, gaucheAvecTextes, type Coffret } from './coffrets';
import { PAS, placer, segments } from './grille';
import { bornesDe, cleBorne, conducteurDuFil, jonctions, type Reseau } from './reseau';
import { nomDuFil, reseauDuDossier, suitesDe } from './suites';
import { contactsDe, nomDevant, numerosDeFils, placeDe, placeParId, repereDe } from './reperes';

export const COULEURS_LIBRES: Record<ConducteurLibre, string> = {
  L1: '#8a4b1f',
  L2: '#111111',
  L3: '#8c939c',
  N: '#1f6fd6',
  PE: '#2f8f3a',
  '+': '#c0392b',
  '-': '#1c3f94',
};
const GRIS = '#6b7280';
const n = (v: number) => String(Math.round(v * 100) / 100);
const echapper = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function texteSvg(x: number, y: number, s: string, o: Partial<TexteLibre> & { couleur?: string } = {}): string {
  if (!s) return '';
  const ancre = o.ancre && o.ancre !== 'start' ? ` text-anchor="${o.ancre}"` : '';
  return `<text x="${n(x)}" y="${n(y)}" font-size="${o.taille ?? 2}"${o.gras ? ' font-weight="700"' : ''}${ancre} fill="${o.couleur ?? '#000'}">${echapper(s)}</text>`;
}

export const lignesTexte = (e: ElementLibre, cable = true): string[] => {
  const p = proprietesDe(e);
  // Une arrivée ou un renvoi porte déjà son nom dans son dessin.
  return lignesDe(symboleLibre(e.type)?.conducteur ? { ...p, nom: '' } : p, (classe) => t('type {classe}', { classe }), cable);
};

export const coffretsIci = (m: MultiLibre, f: FeuilleLibre): Coffret[] =>
  coffretsDe(f, (e) => gaucheAvecTextes(e, repereDe(m, e), lignesTexte(e)));

/** Le cadre de chaque coffret et de la cabine, en traits mixtes, son nom dedans (Synergrid C1/117, pages 9 et 16). */
export function coffretsSvg(m: MultiLibre, f: FeuilleLibre): string {
  return coffretsIci(m, f)
    .map(({ genre, id, contour }) => {
      const e = f.elements.find((x) => x.id === id)!;
      const [x, y] = [contour[0]![0] + 1.5, contour[0]![1] + 3.2];
      const cabine = genre === 'cabine';
      const nom = cabine ? t('Cabine haute tension') : repereDe(m, e);
      const titre = cabine ? '' : String(proprietesDe(e).titre ?? '').trim();
      return (
        `<path class="coffret" d="M${contour.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}Z" fill="none" stroke="#000" stroke-width="0.3" stroke-dasharray="3 0.8 0.6 0.8"/>` +
        (nom ? texteSvg(x, y, nom, { taille: 2.6, gras: true }) : '') +
        (titre ? texteSvg(x, y + (nom ? 3 : 0), titre, { taille: 2.2 }) : '') +
        (cabine ? [] : lignesTexte(e))
          .map((l, i) => texteSvg(x, y + (nom ? 3 : 0) + (titre ? 2.8 : 0) + i * 2.4, l, { taille: 1.8 }))
          .join('')
      );
    })
    .join('');
}

export interface Lien {
  svg: string;
  zone: Zone;
  /** Là où mène ce texte. */
  vers: string;
}
const COULEUR_LIEN = '#1f4f9e';
/** « depuis 2.9 » au début d'une barre, « vers 4.0 » et sa flèche à son bout ; à côté du nom d'un renvoi. */
export function liensDe(m: MultiLibre, e: ElementLibre): Lien[] {
  const s = nomDuFil(e) ? suitesDe(m).get(e.id) : undefined;
  if (!s) return [];
  const [x, y] = [e.x * PAS, e.y * PAS];
  const r: Lien[] = [];
  const ecrire = (px: number, py: number, texte: string, vers: ElementLibre, ancre: TexteLibre['ancre'], fleche = '') => {
    const svg = texteSvg(px, py, texte, { taille: 2.2, couleur: COULEUR_LIEN, ancre });
    r.push({ svg: svg + fleche, zone: zonesTextes(svg)[0]!, vers: vers.id });
  };
  const venir = s.avant && t('depuis {place}', { place: s.avant.fin }) + (s.derriere ? ` (${s.derriere.repere})` : '');
  const partir = s.apres && t('vers {place}', { place: s.apres.debut });
  if (e.type === 'renvoi' || e.rot || e.miroir) {
    // À côté du nom, là où il est écrit une fois l'appareil tourné.
    const nom = zonesTextes(texteDuNom(e))[0];
    if (!nom) return [];
    const gauche = e.miroir ? !(e.rot === 180) : e.rot === 180;
    const px = gauche ? nom.x - 1.2 : nom.x + nom.l + 1.2;
    const ancre = gauche ? 'end' : undefined;
    // Tout au bord de la feuille : au-dessus de la flèche, pour ne pas sortir du cadre.
    const bord = tailleDe(s.feuille).l - 1;
    const long = Math.max(0, ...[partir, venir].map((x) => (x ? zonesTextes(texteSvg(0, 0, x, { taille: 2.2 }))[0]!.l : 0)));
    if (!gauche && px + long > bord) {
      const haut = nom.y - 0.3;
      if (partir) ecrire(bord, haut, partir, s.apres!.element, 'end');
      if (venir) ecrire(r[0] ? r[0].zone.x - 1.2 : bord, haut, venir, s.avant!.element, 'end');
      return r;
    }
    if (partir) ecrire(px, nom.y + 1.7, partir, s.apres!.element, ancre);
    if (venir) ecrire(px, nom.y + 1.7 + (partir ? 2.4 : 0), venir, s.avant!.element, ancre);
    return r;
  }
  if (venir) {
    ecrire(x + 0.8, y - 0.7, venir, s.avant!.element, undefined);
    // Un fil descend juste là : le texte court, sans la protection (elle reste dite à droite).
    const z = r[0]!.zone;
    const touche = s.feuille.fils.some((w) =>
      segments(w.points).some(
        ([a, b]) =>
          a[0] === b[0] &&
          a[0] * PAS > z.x &&
          a[0] * PAS < z.x + z.l - 1 &&
          Math.min(a[1], b[1]) * PAS <= y &&
          Math.max(a[1], b[1]) * PAS > z.y,
      ),
    );
    if (touche && s.derriere) {
      r.length = 0;
      ecrire(x + 0.8, y - 0.7, t('depuis {place}', { place: s.avant!.fin }), s.avant!.element, undefined);
    }
  }
  if (partir && s.bout) {
    const [bx, by] = [s.bout[0] * PAS, s.bout[1] * PAS];
    ecrire(
      bx,
      by - 0.8,
      partir,
      s.apres!.element,
      'end',
      `<path d="M${n(bx)} ${n(by - 0.9)}L${n(bx + 2)} ${n(by)}L${n(bx)} ${n(by + 0.9)}Z" fill="${COULEUR_LIEN}"/>`,
    );
  } else if (partir) ecrire(x + 0.8, y + 2.2, partir, s.apres!.element, undefined);
  return r;
}

/** Nom d'une arrivée ou d'un renvoi, à sa place sur la feuille. */
const texteDuNom = (e: ElementLibre): string => {
  const x = dessinDe(e)?.textes[0];
  if (!x) return '';
  const [px, py] = placer(e, x.x, x.y, PAS);
  const ancre = x.ancre === 'middle' || !e.miroir ? x.ancre : x.ancre === 'end' ? 'start' : 'end';
  return texteSvg(px, py, x.t, { ...x, ancre });
};

/** Le trait d'un fil, d'après sa borne ou lui-même (essai : sous tension ou non). */
export type Tracer = (cle: string, d: string) => string;
/** Dans son coffret dessiné, les fils d'un tableau entrent tout droit, chacun de sa couleur. */
const traverses = (m: MultiLibre, e: ElementLibre, d: DessinLibre, tracer?: Tracer): string =>
  d.bornes
    .map((b, i) => {
      if (b.cote !== 'haut') return '';
      const trait = `M${n(b.x * PAS)} 0V${n(d.boite.h)}`;
      return (
        tracer?.(cleBorne(e, i), trait) ??
        filSvg(m, trait, COULEURS_LIBRES[b.nom as ConducteurLibre] ? (b.nom as ConducteurLibre) : undefined)
      );
    })
    .join('');

/** Un appareil : son dessin tourné, ses textes toujours droits. `traits` : son dessin dans une autre position (essai). */
export function elementSvg(m: MultiLibre, e: ElementLibre, traits?: string, tracer?: Tracer): string {
  const feuille = m.feuilles.find((f) => f.elements.includes(e));
  const coffrets = feuille ? coffretsIci(m, feuille) : [];
  const encadre = coffrets.some((c) => c.id === e.id);
  const sortie = coffrets.map((c) => c.sorties.get(e.id)).find((y) => y !== undefined);
  const d = dessinDe(encadre ? { ...e, p: { ...e.p, sansCadre: true } } : e);
  if (!d) return '';
  const forme = `<g transform="translate(${n(e.x * PAS)} ${n(e.y * PAS)}) rotate(${e.rot ?? 0})${e.miroir ? ' scale(-1 1)' : ''}">${encadre && e.type === 'tableau' ? traverses(m, e, d, tracer) : encadre ? d.svg : (traits ?? d.svg)}</g>`;
  const b = boiteDe(e);
  const couche = (e.rot ?? 0) % 180 !== 0;
  const textes: string[] = [];
  for (const x of d.textes) {
    const [px, py] = placer(e, x.x, x.y, PAS);
    const ancre = x.ancre === 'middle' || !e.miroir ? x.ancre : x.ancre === 'end' ? 'start' : 'end';
    textes.push(texteSvg(px, py, x.t, { ...x, ancre }));
  }
  textes.push(...liensDe(m, e).map((k) => k.svg));
  // Numéros des bornes, à côté de chacune.
  for (const x of bornesDe(e)) {
    const [px, py] = [x.point[0] * PAS, x.point[1] * PAS];
    const o = { taille: 1.5, couleur: GRIS };
    if (x.cote === 'haut') textes.push(texteSvg(px + 1.1, py + 1.5, x.nom, o));
    else if (x.cote === 'bas') textes.push(texteSvg(px + 0.6, py - 0.5, x.nom, o));
    else if (x.cote === 'gauche') textes.push(texteSvg(px - 0.3, py - 0.6, x.nom, { ...o, ancre: 'end' }));
    else textes.push(texteSvg(px + 0.3, py - 0.6, x.nom, o));
  }
  // Repère et caractéristiques : à gauche d'un appareil debout, au-dessus d'un appareil couché.
  const lignes: TexteLibre[] = [
    {
      x: 0,
      y: 0,
      t: encadre && e.type === 'tableau' ? '' : repereDe(m, e) || (e.type === 'borne' ? nomDevant(m, e) : ''),
      taille: 2.4,
      gras: true,
    },
    ...(encadre && e.type === 'tableau' ? [] : lignesTexte(e, sortie === undefined)).map((s) => ({ x: 0, y: 0, t: s, taille: 1.8 })),
  ].filter((l) => l.t);
  const role = symboleLibre(e.type)?.role;
  if ((role === 'contact' || e.type === 'tableau-depart') && e.maitre) {
    const place = placeParId(m, e.maitre);
    if (place) lignes.push({ x: 0, y: 0, t: `(${place})`, taille: 1.6 });
  }
  const suite = e.type === 'tableau' ? suiteDe(m, e.id) : undefined;
  if (suite) lignes.push({ x: 0, y: 0, t: `(${placeDe(m, suite.feuille, suite.element)})`, taille: 1.6 });
  // Un thermique a ses fils des deux côtés de son cadre : ses contacts se lisent à gauche, sous son repère.
  const contacts = role === 'maitre' ? contactsDe(m, e.id) : [];
  const enLigne = contacts.length > 0 && (dessinDe(e)?.passages.length ?? 0) > 0;
  if (enLigne) for (const c of contacts) lignes.push({ x: 0, y: 0, t: `${c.bornes}  ${c.place}`, taille: 1.6 });
  const pas = 2.4;
  const debut = couche ? b.y - 1 - (lignes.length - 1) * pas : b.y + b.h / 2 - ((lignes.length - 1) * pas) / 2 + 0.8;
  lignes.forEach((l, i) =>
    textes.push(
      texteSvg(couche ? b.x + b.l / 2 : b.x - 1, debut + i * pas, l.t, {
        ...l,
        ancre: couche ? 'middle' : 'end',
        couleur: l.taille === 1.6 ? GRIS : undefined,
      }),
    ),
  );
  // Le câble qui sort du coffret s'écrit dehors, le long de ses fils.
  if (sortie !== undefined)
    lignesDuCable(proprietesDe(e)).forEach((s, i) =>
      textes.push(texteSvg(b.x - 1, sortie + 3 + i * 2.4, s, { taille: 1.8, ancre: 'end' })),
    );
  // Sous une bobine ou un thermique : ses contacts et où ils sont dessinés.
  if (!enLigne)
    contacts.forEach((c, i) => {
      const y = couche ? b.y + b.h + 2.4 + i * 2.1 : b.y + b.h / 2 - 1 + i * 2.1;
      const x = couche ? b.x : b.x + b.l + 1.2;
      const o = symboleLibre(c.element.type);
      const quoi = c.bornes || (o ? t('puissance') : '');
      textes.push(texteSvg(x, y, `${quoi}  ${c.place}`, { taille: 1.6, couleur: GRIS }));
    });
  return `${forme}${textes.join('')}`;
}

interface Zone {
  x: number;
  y: number;
  l: number;
  h: number;
}
const seTouchent = (a: Zone, b: Zone) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;

/** Place prise par chaque texte d'un dessin (largeur estimée : 0,58 de la taille par lettre). */
export function zonesTextes(svg: string): Zone[] {
  return [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"([^>]*)>([^<]*)</g)].map(([, x, y, taille, plus, s]) => {
    const l = s!.length * Number(taille) * 0.58;
    const gauche = plus!.includes('"end"') ? l : plus!.includes('"middle"') ? l / 2 : 0;
    return { x: Number(x) - gauche, y: Number(y) - Number(taille) * 0.75, l, h: Number(taille) * 0.8 };
  });
}

/** Numéros ou sections des fils : le long de leur plus long trait, là où ils ne touchent ni un fil, ni un appareil, ni un texte. */
function numerosSvg(f: FeuilleLibre, numeros: ReadonlyMap<string, string>, appareils: string): string {
  const pris: Zone[] = [
    ...f.elements.map((e) => boiteDe(e)),
    ...zonesTextes(appareils),
    ...jonctions(f).map((p) => ({ x: p[0] * PAS - 0.7, y: p[1] * PAS - 0.7, l: 1.4, h: 1.4 })),
    ...f.fils.flatMap((w) =>
      segments(w.points).map(([a, b]) => ({
        x: Math.min(a[0], b[0]) * PAS - 0.15,
        y: Math.min(a[1], b[1]) * PAS - 0.15,
        l: Math.abs(a[0] - b[0]) * PAS + 0.3,
        h: Math.abs(a[1] - b[1]) * PAS + 0.3,
      })),
    ),
  ];
  const long = ([a, b]: [PointLibre, PointLibre]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const poses: { no: string; zone: Zone }[] = [];
  let svg = '';
  const fils = f.fils
    .filter((w) => numeros.has(w.id))
    .map((w) => ({ no: numeros.get(w.id)!, traits: segments(w.points).sort((a, b) => long(b) - long(a)) }))
    .sort((a, b) => long(b.traits[0]!) - long(a.traits[0]!));
  for (const { no, traits } of fils) {
    // Le même numéro tout près suffit : pas la peine de le répéter.
    const proche = (z: Zone) => poses.some((q) => q.no === no && Math.hypot(q.zone.x - z.x, q.zone.y - z.y) < 14);
    const places = traits.flatMap(([a, b]) =>
      [0.5, 0.35, 0.65, 0.2, 0.8].map((k) => {
        const [x, y] = [(a[0] + (b[0] - a[0]) * k) * PAS, (a[1] + (b[1] - a[1]) * k) * PAS];
        const debout = a[0] === b[0];
        const texte = debout
          ? texteSvg(x - 0.6, y + 0.6, no, { taille: 1.7, ancre: 'end' })
          : texteSvg(x, y - 0.7, no, { taille: 1.7, ancre: 'middle' });
        return { texte, zone: zonesTextes(texte)[0]! };
      }),
    );
    const libre = places.find((p) => !pris.some((z) => seTouchent(z, p.zone)));
    if (!libre && poses.some((q) => q.no === no)) continue;
    const place = libre ?? places[0];
    if (!place || proche(place.zone)) continue;
    svg += place.texte;
    pris.push(place.zone);
    poses.push({ no, zone: place.zone });
  }
  return svg;
}

const filSvg = (m: MultiLibre, d: string, c?: ConducteurLibre): string => {
  const base = `<path d="${d}" fill="none" stroke="${c && !m.sansCouleurs ? COULEURS_LIBRES[c] : '#000'}" stroke-width="0.35" stroke-linejoin="round"${c === 'N' ? ' stroke-dasharray="2.2 0.8"' : ''}/>`;
  return c === 'PE' && !m.sansCouleurs
    ? `${base}<path d="${d}" fill="none" stroke="#e8c500" stroke-width="0.35" stroke-dasharray="1.2 1.2"/>`
    : base;
};

export function filsSvg(m: MultiLibre, f: FeuilleLibre, r: Reseau): string {
  const traits = f.fils.map((w) => {
    const d = `M${w.points.map((p) => `${n(p[0] * PAS)} ${n(p[1] * PAS)}`).join('L')}`;
    const c = conducteurDuFil(r, w);
    // Un court-circuit se voit tout de suite, au lieu de prendre une des couleurs.
    if (r.courts.has(r.potentiels.get(w.id) ?? ''))
      return `<path d="${d}" fill="none" stroke="#e11d1d" stroke-width="0.7" stroke-linejoin="round"/>`;
    return filSvg(m, d, c);
  });
  const points = jonctions(f).map((p) => `<circle cx="${n(p[0] * PAS)}" cy="${n(p[1] * PAS)}" r="0.65" fill="#000"/>`);
  return [...traits, ...points].join('');
}

export function notesSvg(f: FeuilleLibre): string {
  return f.notes
    .map((x) => {
      if (x.genre === 'texte')
        return (x.texte ?? '')
          .split('\n')
          .map((l, i) => texteSvg(x.x, x.y + i * 3, l, { taille: 2.4, gras: x.gras }))
          .join('');
      const [dx, dy] = [x.dx ?? 0, x.dy ?? 0];
      if (x.genre === 'trait')
        return `<line x1="${n(x.x)}" y1="${n(x.y)}" x2="${n(x.x + dx)}" y2="${n(x.y + dy)}" stroke="#000" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>`;
      return `<rect x="${n(Math.min(x.x, x.x + dx))}" y="${n(Math.min(x.y, x.y + dy))}" width="${n(Math.abs(dx))}" height="${n(Math.abs(dy))}" fill="none" stroke="#000" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>`;
    })
    .join('');
}

/** Haut de la feuille : son titre, son numéro et les dix colonnes. */
export function enteteSvg(m: MultiLibre, f: FeuilleLibre): string {
  const { l } = tailleDe(f);
  const trait = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="#000" stroke-width="0.15"/>`;
  let s = texteSvg(0, 3.4, f.titre, { taille: 3.2, gras: true });
  s += texteSvg(l, 3.4, t('Multifilaire, feuille {n} / {total}', { n: m.feuilles.indexOf(f) + 1, total: m.feuilles.length }), {
    taille: 2.4,
    ancre: 'end',
  });
  s += trait(0, 5, l, 5) + trait(0, 8.4, l, 8.4);
  for (let i = 0; i < 10; i++) {
    s += texteSvg((i + 0.5) * (l / 10), 7.5, String(i), { taille: 2.1, ancre: 'middle' });
    if (i) s += trait((i * l) / 10, 5, (i * l) / 10, 8.4);
  }
  return s;
}

export interface OptionsFeuille {
  reseau?: Reseau;
}

export function feuilleSvg(m: MultiLibre, f: FeuilleLibre, o: OptionsFeuille = {}): string {
  const r = o.reseau ?? reseauDuDossier(m);
  const appareils = f.elements.map((e) => elementSvg(m, e)).join('');
  const sections = numerosSvg(f, new Map(f.fils.flatMap((w) => (w.section ? [[w.id, sectionEcrite(w.section)]] : []))), appareils);
  const numeros = m.numerosFils ? numerosSvg(f, numerosDeFils(m), appareils + sections) : '';
  return enteteSvg(m, f) + coffretsSvg(m, f) + filsSvg(m, f, r) + sections + numeros + appareils + notesSvg(f);
}

/** Le dessin seul, cadré au plus près : une vignette. */
export function apercuSvg(m: MultiLibre, f: FeuilleLibre): string {
  const corps = coffretsSvg(m, f) + filsSvg(m, f, reseauDuDossier(m)) + f.elements.map((e) => elementSvg(m, e)).join('');
  const boites = [...f.elements.map((e) => boiteDe(e)), ...zonesTextes(corps)];
  const [x, y] = [Math.min(...boites.map((b) => b.x)) - 2, Math.min(...boites.map((b) => b.y)) - 2];
  const { l, h } = etendue({ ...f, notes: [] });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x)} ${n(y)} ${n(l - x + 4)} ${n(h - y + 2)}" font-family="Arial, Helvetica, sans-serif" aria-hidden="true">${corps}</svg>`;
}

export { boiteDe };
