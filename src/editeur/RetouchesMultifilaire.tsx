// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire modifié à la main : le calque posé sur chaque feuille (ce qu'on peut prendre, glisser,
// ajouter) et la bande de réglages de ce qui est choisi. Le dessin lui-même est refait par
// src/multifilaire au lâcher : rien ne se dessine ici qui ne soit gardé dans le dossier.

import { useEffect, useRef, useState } from 'react';
import { FilePlus2, MoveHorizontal, RotateCcw, Trash2 } from 'lucide-react';
import { zoneUtile } from '../impression/pages';
import { t, tn } from '../langues';
import { nouvelId } from '../modele/document';
import type { AjoutMultifilaire, RetouchesMultifilaire as Retouches } from '../modele/types';
import type { FeuilleMulti, Multifilaire } from '../multifilaire/feuilles';
import {
  ajouter,
  couperAvant,
  deplacerAppareil,
  ecarterDepart,
  nombreRetouches,
  retirerAjouts,
  retoucherTexte,
  sansRetouches,
} from '../multifilaire/retouches';
import type { ObjetToile, TexteToile } from '../multifilaire/toile';
import { demander } from './commandes-fichier';
import { modifierDocument } from './etat';

export type OutilNote = 'texte' | 'trait' | 'cadre';

/** Ce qui est choisi : une inscription, un appareil, un départ ou une note. */
export interface Choix {
  genre: 'texte' | 'appareil' | 'depart' | 'ajout';
  cle: string;
}

const ZONE = zoneUtile('A4');
/** Sous cette distance (mm), un geste est un clic. */
const SEUIL = 0.6;
/** Place prise sur les bords d'une inscription pour la toucher du doigt (mm). */
const MARGE = 0.5;

const borner = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const auDemi = (v: number) => Math.round(v * 2) / 2;

/** Ce qu'un choix désigne sur les feuilles, s'il y est encore. */
export function trouverChoix(
  feuilles: readonly FeuilleMulti[],
  choix: Choix | null,
): { objet?: ObjetToile; texte?: TexteToile; cache?: boolean } | null {
  if (!choix) return null;
  for (const f of feuilles) {
    if (choix.genre === 'texte') {
      const texte = f.textes.find((x) => x.cle === choix.cle);
      if (texte) return { texte };
      const cache = f.caches.find((x) => x.cle === choix.cle);
      if (cache) return { texte: cache, cache: true };
    } else {
      const objet = f.objets.find((o) => o.genre === choix.genre && o.cle === choix.cle);
      if (objet) return { objet };
    }
  }
  return null;
}

// ----- Changements, chacun une étape d'Annuler -----

const ecarter = (depart: ObjetToile, dx: number, fusion?: string) =>
  modifierDocument((d) => ecarterDepart(d, depart.cle, dx - depart.min), fusion);

function deplacer(f: FeuilleMulti, choix: Choix, dx: number, dy: number, r: Retouches, fusion?: string): void {
  if (choix.genre === 'texte') {
    const avant = r.textes?.[choix.cle];
    modifierDocument((d) => retoucherTexte(d, choix.cle, { dx: (avant?.dx ?? 0) + dx, dy: (avant?.dy ?? 0) + dy }), fusion);
    return;
  }
  const objet = f.objets.find((o) => o.genre === choix.genre && o.cle === choix.cle);
  if (!objet) return;
  if (choix.genre === 'ajout') {
    const note = r.ajouts?.find((a) => a.id === choix.cle);
    if (note) modifierDocument((d) => ajouter(d, { ...note, x: note.x + dx, y: note.y + dy }), fusion);
    return;
  }
  if (choix.genre === 'appareil' && dy) {
    // D'où il est vraiment : un voisin a pu l'arrêter avant la place gardée.
    modifierDocument((d) => deplacerAppareil(d, objet.cle, (objet.glisse ?? 0) + borner(dy, objet.min, objet.max)), fusion);
    return;
  }
  const depart = f.objets.find((o) => o.genre === 'depart' && o.cle === objet.depart);
  if (depart && dx) ecarter(depart, Math.max(dx, depart.min), fusion);
}

/** Efface une note, ou cache une inscription ; un appareil ne se retire que dans l'unifilaire. */
export function effacer(m: Multifilaire, choix: Choix): boolean {
  if (choix.genre === 'ajout') {
    modifierDocument((d) => retirerAjouts(d, [choix.cle]));
    return true;
  }
  const vu = trouverChoix(m.feuilles, choix);
  if (choix.genre !== 'texte' || !vu?.texte || vu.cache || vu.texte.verrou) return false;
  modifierDocument((d) => retoucherTexte(d, choix.cle, { de: vu.texte!.de, t: undefined, cache: true }));
  return true;
}

/** Flèches du clavier : un demi-millimètre, cinq avec Maj. Des appuis rapprochés font une seule étape d'Annuler. */
export function pousser(m: Multifilaire, choix: Choix, dx: number, dy: number, r: Retouches): void {
  const f = m.feuilles.find((x) =>
    choix.genre === 'texte'
      ? x.textes.some((k) => k.cle === choix.cle)
      : x.objets.some((o) => o.genre === choix.genre && o.cle === choix.cle),
  );
  if (f) deplacer(f, choix, dx, dy, r, `multifilaire ${choix.genre} ${choix.cle}`);
}

// ----- Calque d'une feuille -----

interface Geste {
  choix: Choix | null;
  /** Où le doigt s'est posé, et où il est (mm). */
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Où le doigt s'est posé à l'écran, et combien de mm fait un point : le geste ne dépend pas de la page qui bouge. */
  ecran: { x: number; y: number; mm: number };
}

export function CalqueRetouches({
  feuille,
  choix,
  choisir,
  outil,
  fini,
  retouches,
}: {
  feuille: FeuilleMulti;
  choix: Choix | null;
  choisir: (c: Choix | null) => void;
  outil: OutilNote | null;
  /** Note posée : l'outil se range et la note est choisie. */
  fini: (id: string) => void;
  retouches: Retouches;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [geste, setGeste] = useState<Geste | null>(null);
  // Au doigt, ce qu'on prend ne fait pas défiler la feuille (touch-action ne vaut pas pour les formes d'un
  // dessin SVG). Un départ couvre presque toute la feuille : il défile tant qu'il n'est pas choisi.
  useEffect(() => {
    const el = svg.current!;
    const retenir = (e: TouchEvent) => {
      const vise = (e.target as Element).closest('[data-cle]');
      const libre = !vise || (vise.classList.contains('calque-depart') && !vise.classList.contains('choisi'));
      if (e.touches.length === 1 && (outil || !libre)) e.preventDefault();
    };
    el.addEventListener('touchstart', retenir, { passive: false });
    return () => el.removeEventListener('touchstart', retenir);
  }, [outil]);
  /** Place du doigt, en mm depuis le coin de la zone de dessin. */
  const place = (e: React.PointerEvent): Pick<Geste, 'x' | 'y' | 'ecran'> => {
    const m = svg.current!.getScreenCTM()!.inverse();
    return {
      x: e.clientX * m.a + m.e - ZONE.x,
      y: e.clientY * m.d + m.f - ZONE.y,
      ecran: { x: e.clientX, y: e.clientY, mm: m.a },
    };
  };
  const debut = (e: React.PointerEvent, c: Choix | null) => {
    if (e.button !== 0 || geste) return;
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    // Un texte en cours d'écriture est gardé avant de passer à autre chose.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (!outil && e.pointerType === 'mouse') choisir(c);
    setGeste({ choix: outil ? null : c, ...place(e), dx: 0, dy: 0 });
  };
  const suivre = (e: React.PointerEvent) => {
    if (!geste) return;
    const { x, y, mm } = geste.ecran;
    setGeste({ ...geste, dx: (e.clientX - x) * mm, dy: (e.clientY - y) * mm });
  };

  const objetDe = (c: Choix) => feuille.objets.find((o) => o.genre === c.genre && o.cle === c.cle);
  const departDe = (o: ObjetToile | undefined) => feuille.objets.find((d) => d.genre === 'depart' && d.cle === o?.depart);
  /** Déplacement permis d'un geste : un appareil suit son fil, ou emmène tout son départ de côté. */
  const permis = (g: Geste): { dx: number; dy: number } => {
    if (!g.choix || Math.hypot(g.dx, g.dy) < SEUIL) return { dx: 0, dy: 0 };
    const [dx, dy] = [auDemi(g.dx), auDemi(g.dy)];
    if (g.choix.genre === 'texte' || g.choix.genre === 'ajout') return { dx, dy };
    const objet = objetDe(g.choix);
    if (!objet) return { dx: 0, dy: 0 };
    if (g.choix.genre === 'appareil' && Math.abs(dy) >= Math.abs(dx)) return { dx: 0, dy: borner(dy, objet.min, objet.max) };
    const depart = departDe(objet);
    return { dx: depart ? borner(dx, depart.min, depart.max) : 0, dy: 0 };
  };

  /** Note posée : accrochée au départ sous le doigt, sinon à la feuille ; en bas de page, comptée depuis le bas. */
  const poser = (g: Geste) => {
    const sous = feuille.objets.find((o) => o.genre === 'depart' && g.x >= o.x && g.x <= o.x + o.l && g.y >= o.y);
    const ancre = sous ?? feuille.objets.find((o) => o.genre === 'feuille');
    if (!ancre || !outil) return;
    const bas = g.y > ZONE.hauteur - 50;
    const commun = {
      id: nouvelId(),
      ancre: ancre.cle,
      x: auDemi(g.x - ancre.x),
      y: auDemi(bas ? g.y - ZONE.hauteur : g.y),
      ...(bas ? { bas: true as const } : {}),
    };
    let note: AjoutMultifilaire;
    if (outil === 'texte') note = { ...commun, genre: 'texte', texte: t('Texte') };
    else {
      let [dx, dy] = [auDemi(g.dx), auDemi(g.dy)];
      // Un simple clic pose une taille ordinaire ; un trait presque droit devient droit.
      if (Math.hypot(dx, dy) < 2) [dx, dy] = outil === 'trait' ? [20, 0] : [20, 12];
      else if (outil === 'trait' && Math.abs(dy) < Math.abs(dx) * 0.1) dy = 0;
      else if (outil === 'trait' && Math.abs(dx) < Math.abs(dy) * 0.1) dx = 0;
      if (outil === 'cadre' && (!dx || !dy)) return;
      note = { ...commun, genre: outil, dx, dy };
    }
    modifierDocument((d) => ajouter(d, note));
    fini(note.id);
  };
  const lacher = () => {
    if (!geste) return;
    if (outil) poser(geste);
    else choisir(geste.choix);
    if (!outil && geste.choix) {
      const { dx, dy } = permis(geste);
      if (dx || dy) deplacer(feuille, geste.choix, dx, dy, retouches);
    }
    setGeste(null);
  };

  const [g, bouge] = [geste, geste ? permis(geste) : { dx: 0, dy: 0 }];
  const objetPris = g?.choix && g.choix.genre !== 'texte' ? objetDe(g.choix) : undefined;
  // De côté, c'est tout le départ qui s'en va.
  const fantome = objetPris && bouge.dx && objetPris.genre !== 'ajout' ? departDe(objetPris) : objetPris;
  const textePris = g?.choix?.genre === 'texte' ? feuille.textes.find((x) => x.cle === g.choix!.cle) : undefined;
  const estChoisi = (genre: Choix['genre'], cle: string) => (choix?.genre === genre && choix.cle === cle ? ' choisi' : '');
  const boite = (genre: Choix['genre'], cle: string, nom: string, r: { x: number; y: number; l: number; h: number }, m = 0, plus = '') => (
    <rect
      key={`${genre}${cle}`}
      className={`calque-${genre}${plus}${estChoisi(genre, cle)}`}
      data-cle={cle}
      x={r.x - m}
      y={r.y - m}
      width={r.l + 2 * m}
      height={r.h + 2 * m}
      onPointerDown={(e) => debut(e, { genre, cle })}
    >
      {nom && <title>{nom}</title>}
    </rect>
  );
  const { objets } = feuille;
  return (
    <svg
      ref={svg}
      className={`calque-retouches${outil ? ' calque-outil' : ''}`}
      viewBox="0 0 297 210"
      onPointerDown={(e) => debut(e, null)}
      onPointerMove={suivre}
      onPointerUp={lacher}
      onPointerCancel={() => setGeste(null)}
    >
      <Repere>
        {objets.filter((o) => o.genre === 'depart').map((o) => boite('depart', o.cle, o.nom, o))}
        {objets.filter((o) => o.genre === 'appareil').map((o) => boite('appareil', o.cle, o.nom, o))}
        {feuille.textes.map((x) => x.cle && boite('texte', x.cle, '', x, MARGE))}
        {feuille.caches.map((x) => x.cle && boite('texte', x.cle, t('Caché : {texte}', { texte: x.de ?? x.t }), x, 0, ' cache'))}
        {objets.filter((o) => o.genre === 'ajout').map((o) => boite('ajout', o.cle, o.nom, o, 1))}
        {fantome && (bouge.dx || bouge.dy) ? (
          <rect className="calque-fantome" x={fantome.x + bouge.dx} y={fantome.y + bouge.dy} width={fantome.l} height={fantome.h} />
        ) : null}
        {textePris && (bouge.dx || bouge.dy) ? (
          <text
            className="calque-texte-pris"
            x={textePris.x + bouge.dx}
            y={textePris.y + textePris.h * 0.78 + bouge.dy}
            fontSize={textePris.h / 0.95}
          >
            {textePris.t}
          </text>
        ) : null}
        {g && outil === 'trait' && <line className="calque-fantome" x1={g.x} y1={g.y} x2={g.x + g.dx} y2={g.y + g.dy} />}
        {g && outil === 'cadre' && (
          <rect
            className="calque-fantome"
            x={Math.min(g.x, g.x + g.dx)}
            y={Math.min(g.y, g.y + g.dy)}
            width={Math.abs(g.dx)}
            height={Math.abs(g.dy)}
          />
        )}
      </Repere>
    </svg>
  );
}

/** Le dessin commence dans la zone utile de la page. */
const Repere = ({ children }: { children: React.ReactNode }) => <g transform={`translate(${ZONE.x} ${ZONE.y})`}>{children}</g>;

// ----- Bande de réglages -----

/** Champ de texte écrit dans le dossier quand on le quitte ou avec Entrée : une seule étape d'Annuler. */
function ChampTexte({ valeur, nom, changer }: { valeur: string; nom: string; changer: (v: string) => void }) {
  const [v, setV] = useState(valeur);
  const [ancienne, setAncienne] = useState(valeur);
  if (ancienne !== valeur) {
    setAncienne(valeur);
    setV(valeur);
  }
  const champ = useRef<HTMLInputElement>(null);
  const ecrire = () => {
    const net = v.trim();
    if (net && net !== valeur) changer(net);
    else setV(valeur);
  };
  return (
    <input
      ref={champ}
      type="text"
      aria-label={nom}
      maxLength={200}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={ecrire}
      onKeyDown={(e) => {
        if (e.key === 'Enter') champ.current?.blur();
        if (e.key === 'Escape') setV(valeur);
      }}
    />
  );
}

export function BandeRetouches({
  m,
  choix,
  choisir,
  outil,
  retouches,
}: {
  m: Multifilaire;
  choix: Choix | null;
  choisir: (c: Choix | null) => void;
  outil: OutilNote | null;
  retouches: Retouches;
}) {
  const vu = trouverChoix(m.feuilles, choix);
  const nb = nombreRetouches(retouches);
  // Une chose choisie qui n'est plus sur les feuilles (Annuler, unifilaire changé) n'est plus choisie.
  const perdu = !!choix && !vu;
  useEffect(() => {
    if (perdu) choisir(null);
  }, [perdu, choisir]);

  const { objet, texte, cache } = vu ?? {};
  const cleDepart = objet?.depart;
  const depart = cleDepart ? m.feuilles.flatMap((f) => f.objets).find((o) => o.genre === 'depart' && o.cle === cleDepart) : undefined;
  const note = choix?.genre === 'ajout' ? retouches.ajouts?.find((a) => a.id === choix.cle) : undefined;
  const coupe = !!cleDepart && !!retouches.coupures?.includes(cleDepart);
  const change =
    choix?.genre === 'texte' ? !!retouches.textes?.[choix.cle] : choix?.genre === 'appareil' ? !!retouches.appareils?.[choix.cle] : false;
  const consigne =
    outil === 'texte'
      ? t('Touchez la feuille à l’endroit du texte.')
      : outil
        ? t('Glissez sur la feuille pour le tracer.')
        : t('Glissez un appareil, un départ ou une inscription. Touchez-le pour voir ce qu’on peut y changer.');
  return (
    <div className="bande-retouches" role="group" aria-label={t('Modifier à la main')}>
      {!vu && <span className="aide">{consigne}</span>}
      {texte && choix && (
        <>
          {cache ? (
            <span>{t('Caché : {texte}', { texte: texte.de ?? texte.t })}</span>
          ) : texte.verrou ? (
            <span>
              <strong>{texte.t}</strong> <span className="aide">{t('Se déplace, mais ne se réécrit pas ici.')}</span>
            </span>
          ) : (
            <ChampTexte
              key={choix.cle}
              nom={t('Texte')}
              valeur={texte.t}
              changer={(v) => modifierDocument((d) => retoucherTexte(d, choix.cle, { de: texte.de, t: v, cache: undefined }))}
            />
          )}
          {!cache && !texte.verrou && (
            <button type="button" className="bouton" onClick={() => effacer(m, choix)}>
              <Trash2 size={16} aria-hidden /> <span>{t('Cacher')}</span>
            </button>
          )}
        </>
      )}
      {note && choix && (
        <>
          {note.genre === 'texte' ? (
            <ChampTexte
              key={note.id}
              nom={t('Texte')}
              valeur={note.texte}
              changer={(v) => modifierDocument((d) => ajouter(d, { ...note, texte: v }))}
            />
          ) : (
            <label className="case">
              <input
                type="checkbox"
                checked={note.tirets === true}
                onChange={(e) =>
                  modifierDocument((d) => ajouter(d, { ...note, tirets: e.target.checked ? true : undefined } as AjoutMultifilaire))
                }
              />
              {t('En pointillés')}
            </label>
          )}
          <button type="button" className="bouton" onClick={() => effacer(m, choix)}>
            <Trash2 size={16} aria-hidden /> <span>{t('Effacer')}</span>
          </button>
        </>
      )}
      {objet && choix?.genre !== 'ajout' && <strong>{objet.nom}</strong>}
      {change && choix && (
        <button
          type="button"
          className="bouton"
          onClick={() =>
            modifierDocument((d) => (choix.genre === 'texte' ? retoucherTexte(d, choix.cle, null) : deplacerAppareil(d, choix.cle, 0)))
          }
        >
          <RotateCcw size={16} aria-hidden /> <span>{t('Comme le programme')}</span>
        </button>
      )}
      {depart && (
        <>
          <button type="button" className="bouton" title={t('Laisse plus de place devant ce départ')} onClick={() => ecarter(depart, 5)}>
            <MoveHorizontal size={16} aria-hidden /> <span>{t('Écarter')}</span>
          </button>
          {depart.min < 0 && (
            <button type="button" className="bouton" onClick={() => ecarter(depart, depart.min)}>
              <RotateCcw size={16} aria-hidden /> <span>{t('Resserrer')}</span>
            </button>
          )}
          <button
            type="button"
            className="bouton"
            aria-pressed={coupe}
            title={t('Ce départ et les suivants passent sur une nouvelle feuille')}
            onClick={() => modifierDocument((d) => couperAvant(d, depart.cle, !coupe))}
          >
            <FilePlus2 size={16} aria-hidden /> <span>{coupe ? t('Plus de nouvelle feuille ici') : t('Nouvelle feuille ici')}</span>
          </button>
        </>
      )}
      <span className="bande-fin">
        {m.sansPlace.length > 0 && (
          <button
            type="button"
            className="bouton"
            title={m.sansPlace.map((a) => (a.genre === 'texte' ? a.texte : t('Trait ou cadre'))).join('\n')}
            onClick={async () => {
              const ids = m.sansPlace.map((a) => a.id);
              const liste = m.sansPlace.map((a) => (a.genre === 'texte' ? a.texte : t('Trait ou cadre'))).join(', ');
              if (await demander(t('Effacer ces notes ? Leur départ n’existe plus : {liste}', { liste }), t('Effacer')))
                modifierDocument((d) => retirerAjouts(d, ids));
            }}
          >
            <span>{tn(m.sansPlace.length, '{n} note sans départ', '{n} notes sans départ')}</span>
          </button>
        )}
        {nb > 0 && (
          <button
            type="button"
            className="bouton"
            onClick={async () => {
              if (await demander(t('Enlever tout ce qui a été changé à la main sur le multifilaire ?'), t('Tout enlever'))) {
                choisir(null);
                modifierDocument(sansRetouches);
              }
            }}
          >
            <RotateCcw size={16} aria-hidden /> <span>{t('Revenir au dessin automatique')}</span>
          </button>
        )}
      </span>
    </div>
  );
}
