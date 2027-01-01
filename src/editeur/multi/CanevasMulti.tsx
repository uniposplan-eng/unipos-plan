// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : la feuille. Souris : clic choisit ou pose, glisser déplace (les fils suivent), cadre dans le
// vide, molette zoome, bouton droit ou du milieu glisse la vue. Doigt : pareil, deux doigts pour la vue.

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as Pointeur } from 'react';
import { t } from '../../langues';
import { nouvelId } from '../../modele/document';
import type { FeuilleLibre, MultiLibre, NoteLibre, PointLibre } from '../../modele/types';
import { bougerBout, coller, copier, deplacer, glisserTrait, propositions, relier, type Copie } from '../../multi/actions';
import { ecartDans, HAUT_UTILE, tailleDe } from '../../multi/format';
import { memes, PAS, simplifier } from '../../multi/grille';
import { repereDe } from '../../multi/reperes';
import { boiteDe, elementSvg, feuilleSvg, filsSvg, liensDe, notesSvg } from '../../multi/rendu';
import { filsLibres, raccorder } from '../../multi/raccord';
import { boutsLibres, reseauDe } from '../../multi/reseau';
import { accrocher, boiteChoix, boiteNote, borneSous, dansLeCadre, sousLePoint, trajet, type Accroche } from '../../multi/toucher';
import { titresCites } from '../../multi/suites';
import { tronconEn } from '../../multi/troncons';
import { useGestesTactiles } from '../gestesTactiles';
import {
  accrocherChoix,
  ailleurs,
  choisir,
  collerIci,
  dansLaFeuille,
  deplacerChoix,
  ecrireFeuille,
  lacherOutil,
  poseIci,
  poserAppareil,
  raccorderIci,
  tableauVise,
  tronconsVus,
  useMulti,
  allerA,
} from './etat-multi';
import { serrer, useVueFeuille, type CommandesMulti } from './vue-feuille';

/** Geste en cours, du bouton enfoncé au bouton relâché. */
type Geste =
  | { mode: 'vue'; cx: number; cy: number; vx: number; vy: number; bouge: boolean; droit: boolean }
  | { mode: 'poser' }
  | { mode: 'fil'; x: number; y: number; premier: boolean }
  | { mode: 'deplacer'; x: number; y: number; dx: number; dy: number }
  | { mode: 'trait'; id: string; trait: number; x: number; y: number; ecart: number }
  | { mode: 'bout'; id: string; debut: boolean }
  | { mode: 'note'; x: number; y: number }
  | { mode: 'taille'; id: string }
  | { mode: 'lien'; vers: string; x: number; y: number }
  | { mode: 'cadre'; x: number; y: number; ajout: ReadonlySet<string> };

const auDemi = (v: number) => Math.round(v * 2) / 2;

/** Coin haut gauche d'une copie : c'est lui qui suit la souris. */
function coinCopie(c: Copie): { x: number; y: number; l: number; h: number } {
  const f: FeuilleLibre = { id: '', titre: '', ...c };
  const tout = new Set([...c.elements, ...c.fils, ...c.notes].map((x) => x.id));
  return boiteChoix(f, tout) ?? { x: 0, y: 0, l: 0, h: 0 };
}

export function CanevasMulti({
  m,
  f,
  commandes,
  surEchelle,
}: {
  m: MultiLibre;
  f: FeuilleLibre;
  commandes: (c: CommandesMulti) => void;
  surEchelle: (k: number) => void;
}) {
  const { choix, troncons, outil, relierSeul, recadrer } = useMulti();
  const { l: large, h: haute } = tailleDe(f);
  const conteneur = useRef<HTMLDivElement>(null);
  const geste = useRef<Geste | null>(null);
  const [apercu, setApercu] = useState<FeuilleLibre | null>(null);
  const [cadre, setCadre] = useState<[number, number, number, number] | null>(null);
  const [souris, setSouris] = useState<{ x: number; y: number; doigt: boolean } | null>(null);
  const [trace, setTrace] = useState<{ points: PointLibre[]; depart: Accroche } | null>(null);
  const espace = useRef(false);

  const { vue, setVue, vueChoisie, zoomer, enMm } = useVueFeuille(conteneur, { large, haute, recadrer }, commandes, surEchelle);

  const annulerGeste = useCallback(() => {
    geste.current = null;
    setApercu(null);
    setCadre(null);
  }, []);
  useGestesTactiles(conteneur, {
    annuler: annulerGeste,
    deplacer: (dx, dy) => setVue((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
    zoomer,
    appuiLong: () => {},
    accepteAppuiLong: () => false,
  });

  // Autre outil ou autre feuille : le fil commencé est abandonné.
  useEffect(() => {
    setTrace(null);
    annulerGeste();
  }, [outil.genre, f.id, annulerGeste]);

  // ----- Fil tiré -----

  const finirFil = useCallback(
    (points: readonly PointLibre[]) => {
      setTrace(null);
      ecrireFeuille(relier(f, points));
    },
    [f],
  );
  useEffect(() => {
    const bas = (e: KeyboardEvent) => {
      if (e.key === ' ') espace.current = true;
      if (!trace) return;
      if (e.key === 'Escape') {
        // Échap lâche d'abord le fil commencé, puis (deuxième appui) l'outil.
        e.stopImmediatePropagation();
        setTrace(null);
      } else if (e.key === 'Enter') finirFil(trace.points);
      else if (e.key === 'Backspace' && trace.points.length > 1) {
        e.stopImmediatePropagation();
        const points = trace.points.slice(0, -1);
        setTrace({ points, depart: { point: points[points.length - 1]!, tenu: false } });
      }
    };
    const haut = (e: KeyboardEvent) => {
      if (e.key === ' ') espace.current = false;
    };
    window.addEventListener('keydown', bas, true);
    window.addEventListener('keyup', haut);
    return () => {
      window.removeEventListener('keydown', bas, true);
      window.removeEventListener('keyup', haut);
    };
  }, [trace, finirFil]);

  const tolerance = (doigt: boolean) => serrer((doigt ? 22 : 8) / vue.k, 0.8, 2.4);

  const avancerFil = (x: number, y: number, doigt: boolean) => {
    const ici = accrocher(f, x, y, tolerance(doigt));
    if (!trace) {
      setTrace({ points: [ici.point], depart: ici });
      return;
    }
    const dernier = trace.points[trace.points.length - 1]!;
    if (memes(dernier, ici.point)) {
      // Deuxième clic au même endroit : le fil finit là.
      if (trace.points.length > 1) finirFil(trace.points);
      return;
    }
    const morceau = trajet(trace.depart, ici);
    const points = simplifier([...trace.points, ...morceau.slice(1)]);
    if (ici.tenu) finirFil(points);
    else {
      const avant = morceau[morceau.length - 2]!;
      setTrace({ points, depart: { point: ici.point, tenu: false, sens: avant[0] === ici.point[0] ? 'couche' : 'debout' } });
    }
  };

  // ----- Souris et doigt -----

  /** « depuis 2.9 », « vers 4.0 », une ligne du sommaire : où mène le texte qui est sous la souris. */
  const liens = useMemo(() => {
    const titres = titresCites(m, f);
    return [
      ...f.elements.flatMap((e) => liensDe(m, e).map(({ zone, vers }) => ({ zone, vers, sommaire: false }))),
      ...f.notes.flatMap((n) => (titres.has(n.id) ? [{ zone: boiteNote(n), vers: titres.get(n.id)!, sommaire: true }] : [])),
    ];
  }, [m, f]);
  const lienSous = (x: number, y: number) =>
    liens.find(({ zone: z }) => x >= z.x - 0.5 && x <= z.x + z.l + 0.5 && y >= z.y - 0.6 && y <= z.y + z.h + 0.3)?.vers;

  const bas = (evt: Pointeur) => {
    if (evt.button > 2) return;
    conteneur.current?.setPointerCapture(evt.pointerId);
    const doigt = evt.pointerType === 'touch';
    const { x, y } = enMm(evt.clientX, evt.clientY);
    setSouris({ x, y, doigt });
    if (evt.button !== 0 || espace.current) {
      geste.current = { mode: 'vue', cx: evt.clientX, cy: evt.clientY, vx: vue.x, vy: vue.y, bouge: false, droit: evt.button === 2 };
      return;
    }
    if (outil.genre === 'poser' || outil.genre === 'coller' || outil.genre === 'raccorder') {
      geste.current = { mode: 'poser' };
      return;
    }
    if (outil.genre === 'fil') {
      geste.current = { mode: 'fil', x, y, premier: !trace };
      avancerFil(x, y, doigt);
      return;
    }
    if (outil.genre === 'note') {
      geste.current = { mode: 'note', x: auDemi(x), y: auDemi(y) };
      return;
    }
    const tol = tolerance(doigt);
    // Poignées de ce qui est choisi seul : bouts d'un fil, coin d'un cadre ou d'un trait.
    if (choix.size === 1) {
      const [id] = [...choix];
      const w = f.fils.find((v) => v.id === id);
      if (w)
        for (const debut of [true, false]) {
          const p = debut ? w.points[0]! : w.points[w.points.length - 1]!;
          if (Math.hypot(p[0] * PAS - x, p[1] * PAS - y) <= tol) {
            geste.current = { mode: 'bout', id: w.id, debut };
            return;
          }
        }
      const n = f.notes.find((v) => v.id === id && v.genre !== 'texte');
      if (n && Math.hypot(n.x + (n.dx ?? 0) - x, n.y + (n.dy ?? 0) - y) <= tol) {
        geste.current = { mode: 'taille', id: n.id };
        return;
      }
    }
    const plus = evt.shiftKey || evt.ctrlKey || evt.metaKey;
    // À la souris, tirer depuis une borne commence un fil, sans changer d'outil.
    if (!doigt && !plus && borneSous(f, x, y, Math.min(tol, 1))) {
      geste.current = { mode: 'fil', x, y, premier: true };
      avancerFil(x, y, false);
      return;
    }
    // « vers 4.0 », une ligne du sommaire : un clic y emmène ; avec Maj, on la choisit.
    const lien = plus ? undefined : lienSous(x, y);
    if (lien) {
      geste.current = { mode: 'lien', vers: lien, x, y };
      return;
    }
    const quoi = sousLePoint(f, x, y, tol);
    if (!quoi) {
      geste.current = { mode: 'cadre', x, y, ajout: plus ? choix : new Set() };
      if (!plus) choisir([]);
      return;
    }
    if (plus) {
      const suite = new Set(choix);
      const parties = new Map(troncons);
      if (suite.delete(quoi.id)) parties.delete(quoi.id);
      else {
        suite.add(quoi.id);
        const la = quoi.genre === 'fil' && tronconEn(f, quoi.id, x, y);
        if (la) parties.set(quoi.id, la);
      }
      choisir(suite, parties);
      return;
    }
    if (!choix.has(quoi.id) || (quoi.genre === 'fil' && choix.size === 1)) prendreIci(f, quoi, x, y);
    if (quoi.genre === 'fil' && (choix.size < 2 || !choix.has(quoi.id)))
      geste.current = { mode: 'trait', id: quoi.id, trait: quoi.trait, x, y, ecart: 0 };
    else geste.current = { mode: 'deplacer', x, y, dx: 0, dy: 0 };
  };

  const glisse = (evt: Pointeur) => {
    const doigt = evt.pointerType === 'touch';
    const { x, y } = enMm(evt.clientX, evt.clientY);
    const g = geste.current;
    if (outil.genre !== 'choisir' || trace || g || !doigt) setSouris({ x, y, doigt });
    if (!g) return;
    if (g.mode === 'vue') {
      const [dx, dy] = [evt.clientX - g.cx, evt.clientY - g.cy];
      if (Math.hypot(dx, dy) > 4) g.bouge = true;
      if (g.bouge) vueChoisie.current = true;
      if (g.bouge) setVue((v) => ({ ...v, x: g.vx + dx, y: g.vy + dy }));
    } else if (g.mode === 'deplacer') {
      const [dx, dy] = dansLaFeuille(f, choix, Math.round((x - g.x) / PAS), Math.round((y - g.y) / PAS));
      if (dx === g.dx && dy === g.dy) return;
      Object.assign(g, { dx, dy });
      setApercu(ailleurs(f, dx, dy)?.feuille ?? deplacer(f, choix, dx, dy));
    } else if (g.mode === 'trait') {
      const w = f.fils.find((v) => v.id === g.id);
      const [a, b] = [w?.points[g.trait], w?.points[g.trait + 1]];
      if (!a || !b) return;
      const debout = a[0] === b[0];
      const [min, max, la] = debout ? [0, large / PAS, a[0]] : [HAUT_UTILE / PAS, haute / PAS, a[1]];
      const ecart = serrer(Math.round((debout ? x - g.x : y - g.y) / PAS), Math.ceil(min - la), Math.floor(max - la));
      if (ecart === g.ecart) return;
      g.ecart = ecart;
      setApercu(glisserTrait(f, g.id, g.trait, ecart));
    } else if (g.mode === 'bout') setApercu(bougerBout(f, g.id, g.debut, accrocher(sansFil(f, g.id), x, y, tolerance(doigt)).point));
    else if (g.mode === 'taille') setApercu(tailler(f, g.id, x, y));
    else if (g.mode === 'cadre' || g.mode === 'note') setCadre([g.x, g.y, x, y]);
  };

  const haut = (evt: Pointeur) => {
    const g = geste.current;
    geste.current = null;
    const doigt = evt.pointerType === 'touch';
    const { x, y } = enMm(evt.clientX, evt.clientY);
    const vu = apercu;
    setApercu(null);
    setCadre(null);
    if (!g) return;
    if (g.mode === 'vue') {
      if (g.droit && !g.bouge) {
        if (trace) setTrace(null);
        else lacherOutil();
      }
    } else if (g.mode === 'lien') {
      if (Math.hypot(x - g.x, y - g.y) < 2) allerA(g.vers);
    } else if (g.mode === 'poser') {
      if (outil.genre === 'poser') {
        poserAppareil(x, y, doigt);
      } else if (outil.genre === 'coller') collerIci(...ecartCopie(f, outil.copie, x, y));
      else if (outil.genre === 'raccorder') raccorderIci(x, y, tolerance(doigt));
      if (doigt) setSouris(null);
    } else if (g.mode === 'fil') {
      // Tiré sans relâcher : le bout est là où on lâche.
      if (trace && Math.hypot(x - g.x, y - g.y) > PAS) {
        const ici = accrocher(f, x, y, tolerance(doigt), trace.points[0]);
        const points = simplifier([...trace.points, ...trajet(trace.depart, ici).slice(1)]);
        if (ici.tenu || (g.premier && outil.genre !== 'fil')) finirFil(points);
        else avancerFil(x, y, doigt);
      } else if (outil.genre !== 'fil') {
        // Simple clic sur une borne : c'est l'appareil qu'on choisit.
        setTrace(null);
        const quoi = sousLePoint(f, x, y, tolerance(doigt));
        if (quoi) prendreIci(f, quoi, x, y);
        else choisir([]);
      }
    } else if (g.mode === 'note' && outil.genre === 'note') {
      const [dx, dy] = [auDemi(x - g.x), auDemi(y - g.y)];
      if (outil.note !== 'texte' && Math.hypot(dx, dy) < 2) return;
      const n: NoteLibre =
        outil.note === 'texte'
          ? { id: nouvelId(), genre: 'texte', x: g.x, y: g.y, texte: t('Texte') }
          : outil.note === 'trait' && Math.abs(dx) > Math.abs(dy) * 6
            ? { id: nouvelId(), genre: 'trait', x: g.x, y: g.y, dx, dy: 0 }
            : outil.note === 'trait' && Math.abs(dy) > Math.abs(dx) * 6
              ? { id: nouvelId(), genre: 'trait', x: g.x, y: g.y, dx: 0, dy }
              : { id: nouvelId(), genre: outil.note, x: g.x, y: g.y, dx, dy };
      ecrireFeuille({ ...f, notes: [...f.notes, n] });
      lacherOutil();
      choisir([n.id]);
    } else if (g.mode === 'cadre') {
      if (Math.hypot(x - g.x, y - g.y) > 1) choisir([...g.ajout, ...dansLeCadre(f, g.x, g.y, x, y)]);
    } else if (g.mode === 'deplacer') {
      if ((g.dx || g.dy) && !accrocherChoix(x, y)) deplacerChoix(g.dx, g.dy);
      // Simple clic dans un groupe : on ne garde que ce qui est sous la souris, sinon « Effacer » enlèverait tout.
      else if (!g.dx && !g.dy && choix.size > 1 && Math.hypot(x - g.x, y - g.y) < 1) {
        const quoi = sousLePoint(f, x, y, tolerance(doigt));
        if (quoi) prendreIci(f, quoi, x, y);
      }
    } else if ((g.mode === 'trait' || g.mode === 'bout' || g.mode === 'taille') && vu) {
      if (!ecrireFeuille(vu, { dire: g.mode !== 'bout' })) return;
      if (g.mode !== 'taille') prendreIci(vu, { genre: 'fil', id: g.id }, x, y);
    }
  };

  /** Double clic sur une ligne : toute la ligne, au lieu de la partie sous la souris. */
  const deuxClics = (evt: { clientX: number; clientY: number }) => {
    const { x, y } = enMm(evt.clientX, evt.clientY);
    const quoi = outil.genre === 'choisir' ? sousLePoint(f, x, y, tolerance(false)) : null;
    if (quoi?.genre === 'fil') choisir([quoi.id]);
  };

  // ----- Dessin -----

  const vue2 = apercu ?? f;
  const dessin = useMemo(() => {
    const m2: MultiLibre = vue2 === f ? m : { ...m, feuilles: m.feuilles.map((x) => (x === f ? vue2 : x)) };
    return feuilleSvg(m2, vue2);
  }, [m, f, vue2]);
  const libres = useMemo(() => boutsLibres(vue2).bornes, [vue2]);

  const fantome = useMemo(() => {
    if (!souris) return null;
    if (outil.genre === 'poser') {
      const { feuille, element, tableau, plein, relie } = poseIci(f, outil.element, souris.x, souris.y, souris.doigt);
      // Il ira sur la feuille du tableau : ici, seul le tableau visé est montré.
      if (feuille.id !== f.id) return { svg: '', fils: [], court: false, tableau };
      const m2: MultiLibre = { ...m, feuilles: m.feuilles.map((x) => (x === f ? feuille : x)) };
      const court = reseauDe([feuille]).courts.size > reseauDe([f]).courts.size;
      const fils =
        (tableau && !plein) || relie
          ? feuille.fils.filter((w) => !f.fils.some((v) => v.id === w.id && `${v.points}` === `${w.points}`)).map((w) => w.points)
          : relierSeul
            ? propositions(f, element)
            : [];
      return { svg: elementSvg(m2, element), fils, court, tableau: plein ? undefined : tableau };
    }
    if (outil.genre === 'coller') {
      const [dx, dy] = ecartCopie(f, outil.copie, souris.x, souris.y);
      const seul: FeuilleLibre = { id: 'copie', titre: '', ...outil.copie };
      const tout = new Set([...seul.elements, ...seul.fils, ...seul.notes].map((x) => x.id));
      const la = deplacer(seul, tout, dx, dy);
      const mCopie: MultiLibre = { ...m, feuilles: [la] };
      const court = reseauDe([coller(f, copier(la, tout))]).courts.size > reseauDe([f]).courts.size;
      return {
        svg: filsSvg(mCopie, la, reseauDe([la])) + la.elements.map((e) => elementSvg(m, e)).join('') + notesSvg(la),
        fils: [],
        court,
        tableau: undefined,
      };
    }
    return null;
  }, [souris, outil, f, m, relierSeul]);

  const filEnCours = useMemo(() => {
    if (!trace) return null;
    if (!souris) return { points: trace.points, bout: null };
    const ici = accrocher(f, souris.x, souris.y, serrer(8 / vue.k, 0.8, 2.4), geste.current?.mode === 'fil' ? trace.points[0] : undefined);
    return { points: simplifier([...trace.points, ...trajet(trace.depart, ici).slice(1)]), bout: ici };
  }, [trace, souris, f, vue.k]);

  const survol = useMemo(() => {
    if (!souris || souris.doigt || geste.current) return null;
    if (outil.genre === 'fil') return accrocher(f, souris.x, souris.y, serrer(8 / vue.k, 0.8, 2.4)).point;
    return outil.genre === 'choisir' ? (borneSous(f, souris.x, souris.y, 1)?.point ?? null) : null;
  }, [souris, outil.genre, f, vue.k]);

  // Fils en main : de l'appareil à la souris, ou leur vrai trajet quand elle est sur ce qu'on peut raccorder.
  const enMainId = outil.genre === 'raccorder' ? outil.id : null;
  const fils = useMemo(() => {
    const e = enMainId ? f.elements.find((v) => v.id === enMainId) : undefined;
    if (!e || !souris) return null;
    const r = raccorder(f, e.id, souris.x, souris.y, serrer(8 / vue.k, 0.8, 2.4));
    if (!r.vise || !r.feuille) return { traits: filsLibres(f, e, souris.x, souris.y), refuse: r.vise, tenu: false };
    const neufs = r.feuille.fils.filter((w) => !f.fils.some((v) => v.id === w.id && `${v.points}` === `${w.points}`));
    return { traits: neufs.map((w) => w.points), refuse: false, tenu: true };
  }, [enMainId, f, souris, vue.k]);
  // L'appareil n'est plus là (Annuler) : plus de fils en main.
  useEffect(() => {
    if (enMainId && !f.elements.some((v) => v.id === enMainId)) lacherOutil();
  }, [enMainId, f]);

  // Tableau où l'appareil en main, ou glissé, va s'accrocher.
  const vise =
    fantome?.tableau ?? (souris && geste.current?.mode === 'deplacer' && apercu ? tableauVise(f, souris.x, souris.y) : undefined);
  const cible = vise && vue2.elements.find((e) => e.id === vise.id || e.id === vise.maitre);
  const k = cible && boiteDe(cible);

  const enD = (p: readonly PointLibre[]) => `M${p.map((q) => `${q[0] * PAS} ${q[1] * PAS}`).join('L')}`;
  const parties = useMemo(() => tronconsVus(vue2, troncons), [vue2, troncons]);
  const seul = choix.size === 1 ? vue2.fils.find((w) => choix.has(w.id)) : undefined;
  // Une bobine choisie montre ses contacts ; un contact, sa bobine et les autres.
  const lies = useMemo(() => {
    const e = choix.size === 1 ? f.elements.find((x) => choix.has(x.id)) : undefined;
    const chef = e?.maitre ?? e?.id;
    return new Set(chef ? f.elements.filter((x) => x !== e && (x.maitre === chef || x.id === chef)).map((x) => x.id) : []);
  }, [f, choix]);
  const noteSeule = choix.size === 1 ? vue2.notes.find((n) => choix.has(n.id) && n.genre !== 'texte') : undefined;
  const trait = 1.4 / vue.k;

  return (
    <div
      ref={conteneur}
      className={`canevas canevas-multi outil-${outil.genre}`}
      onPointerDown={bas}
      onPointerMove={glisse}
      onPointerUp={haut}
      onPointerCancel={annulerGeste}
      onDoubleClick={deuxClics}
      onPointerLeave={() => !geste.current && setSouris(null)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg className="canevas-svg" role="img" aria-label={t('Feuille multifilaire : {titre}', { titre: f.titre })}>
        <defs>
          <pattern id="grille-multi" width={PAS * 2} height={PAS * 2} patternUnits="userSpaceOnUse">
            <circle cx="0" cy="0" r="0.22" fill="#b9c2cf" />
            <circle cx={PAS * 2} cy="0" r="0.22" fill="#b9c2cf" />
            <circle cx="0" cy={PAS * 2} r="0.22" fill="#b9c2cf" />
            <circle cx={PAS * 2} cy={PAS * 2} r="0.22" fill="#b9c2cf" />
          </pattern>
        </defs>
        <g transform={`translate(${vue.x} ${vue.y}) scale(${vue.k})`}>
          <rect x={-3} y={-3} width={large + 6} height={haute + 6} fill="#fff" stroke="#c7ced8" strokeWidth={trait / 1.4} />
          <rect x={0} y={PAS * 4} width={large} height={haute - PAS * 4} fill="url(#grille-multi)" />
          <g className="multi-dessin" dangerouslySetInnerHTML={{ __html: dessin }} />
          {outil.genre === 'choisir' &&
            liens.map(({ zone: z, vers, sommaire }) => (
              <rect
                key={`${vers} ${z.x} ${z.y}`}
                className={sommaire ? 'multi-lien multi-lien-sommaire' : 'multi-lien'}
                data-vers={vers}
                x={z.x - 0.5}
                y={z.y - 0.6}
                width={z.l + 1}
                height={z.h + 0.9}
              >
                <title>{t('Cliquer pour y aller')}</title>
              </rect>
            ))}
          {libres.map((b) => (
            <circle
              key={`${b.element.id}:${b.rang}`}
              className="multi-libre"
              cx={b.point[0] * PAS}
              cy={b.point[1] * PAS}
              r={0.7}
              strokeWidth={0.25}
              data-borne={`${b.element.id}:${b.rang}`}
            />
          ))}
          {vue2.elements
            .filter((e) => lies.has(e.id))
            .map((e) => {
              const b = boiteDe(e);
              return (
                <rect
                  key={e.id}
                  className="multi-lie"
                  x={b.x - 1}
                  y={b.y - 0.5}
                  width={b.l + 2}
                  height={b.h + 1}
                  strokeWidth={trait}
                  rx={0.8}
                />
              );
            })}
          {vue2.elements
            .filter((e) => choix.has(e.id))
            .map((e) => {
              const b = boiteDe(e);
              return (
                <rect
                  key={e.id}
                  className="multi-choix"
                  x={b.x - 1}
                  y={b.y - 0.5}
                  width={b.l + 2}
                  height={b.h + 1}
                  strokeWidth={trait}
                  rx={0.8}
                />
              );
            })}
          {vue2.fils
            .filter((w) => choix.has(w.id))
            .map((w) => (
              <path key={w.id} className="multi-choix multi-choix-fil" d={enD(parties.get(w.id) ?? w.points)} strokeWidth={1.2} />
            ))}
          {vue2.notes
            .filter((n) => choix.has(n.id))
            .map((n) => {
              const b = boiteNote(n);
              return (
                <rect
                  key={n.id}
                  className="multi-choix"
                  x={b.x - 0.8}
                  y={b.y - 0.8}
                  width={b.l + 1.6}
                  height={b.h + 1.6}
                  strokeWidth={trait}
                  rx={0.6}
                />
              );
            })}
          {seul &&
            [seul.points[0]!, seul.points[seul.points.length - 1]!].map((p, i) => (
              <circle key={i} className="multi-poignee" cx={p[0] * PAS} cy={p[1] * PAS} r={5 / vue.k} strokeWidth={trait} />
            ))}
          {noteSeule && (
            <circle
              className="multi-poignee"
              cx={noteSeule.x + (noteSeule.dx ?? 0)}
              cy={noteSeule.y + (noteSeule.dy ?? 0)}
              r={5 / vue.k}
              strokeWidth={trait}
            />
          )}
          {k && cible && (
            <g className="multi-cible">
              <rect x={k.x - 1.2} y={k.y - 0.6} width={k.l + 2.4} height={k.h + 1.2} rx={1} strokeWidth={trait * 1.6} />
              <text x={k.x + k.l + 2.4} y={k.y + k.h / 2 + 1} fontSize={3}>
                {t('Accrocher à {repere}', { repere: repereDe(m, cible) || t('TD') })}
              </text>
            </g>
          )}
          {fantome && (
            <g className={fantome.court ? 'multi-fantome multi-refuse' : 'multi-fantome'}>
              {fantome.fils.map((p, i) => (
                <path key={i} className="multi-propose" d={enD(p)} strokeWidth={0.4} strokeDasharray="1.4 1" />
              ))}
              <g dangerouslySetInnerHTML={{ __html: fantome.svg }} />
            </g>
          )}
          {fils && (
            <g className={fils.refuse ? 'multi-fils multi-refuse' : fils.tenu ? 'multi-fils multi-tenu' : 'multi-fils'}>
              {fils.traits.map((p, i) => (
                <path key={i} className="multi-propose" d={enD(p)} strokeWidth={fils.tenu ? 0.6 : 0.4} />
              ))}
            </g>
          )}
          {filEnCours && <path className="multi-propose" d={enD(filEnCours.points)} strokeWidth={0.5} />}
          {(filEnCours?.bout?.tenu || survol) && (
            <circle
              className="multi-accroche"
              cx={(filEnCours?.bout?.point ?? survol!)[0] * PAS}
              cy={(filEnCours?.bout?.point ?? survol!)[1] * PAS}
              r={1}
              strokeWidth={0.3}
            />
          )}
          {cadre &&
            (outil.genre === 'note' && outil.note === 'trait' ? (
              <line className="multi-cadre" x1={cadre[0]} y1={cadre[1]} x2={cadre[2]} y2={cadre[3]} strokeWidth={trait} />
            ) : (
              !(outil.genre === 'note' && outil.note === 'texte') && (
                <rect
                  className="multi-cadre"
                  x={Math.min(cadre[0], cadre[2])}
                  y={Math.min(cadre[1], cadre[3])}
                  width={Math.abs(cadre[2] - cadre[0])}
                  height={Math.abs(cadre[3] - cadre[1])}
                  strokeWidth={trait}
                />
              )
            ))}
        </g>
      </svg>
    </div>
  );
}

/** Un clic choisit un appareil, une note, ou la partie de ligne sous la souris. */
function prendreIci(f: FeuilleLibre, quoi: { genre: string; id: string }, x: number, y: number): void {
  const la = quoi.genre === 'fil' ? tronconEn(f, quoi.id, x, y) : undefined;
  choisir([quoi.id], la && new Map([[quoi.id, la]]));
}

const sansFil = (f: FeuilleLibre, id: string): FeuilleLibre => ({ ...f, fils: f.fils.filter((w) => w.id !== id) });

/** Le coin d'un cadre ou le bout d'un trait suit la souris ; un trait presque droit se redresse. */
function tailler(f: FeuilleLibre, id: string, x: number, y: number): FeuilleLibre {
  return {
    ...f,
    notes: f.notes.map((n) => {
      if (n.id !== id) return n;
      let [dx, dy] = [auDemi(x - n.x), auDemi(y - n.y)];
      if (n.genre === 'trait' && Math.abs(dx) < 1) dx = 0;
      if (n.genre === 'trait' && Math.abs(dy) < 1) dy = 0;
      return { ...n, dx, dy };
    }),
  };
}

/** De combien une copie se déplace pour que son milieu soit sous la souris, sans sortir de la feuille. */
function ecartCopie(f: FeuilleLibre, c: Copie, x: number, y: number): [number, number] {
  const b = coinCopie(c);
  return ecartDans(f, b, x - b.x - b.l / 2, y - b.y - b.h / 2);
}
