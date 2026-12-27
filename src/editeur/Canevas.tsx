// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Zone de dessin du schéma unifilaire : affiche la disposition calculée, avec zoom (molette),
// déplacement (glisser le fond), sélection des symboles, points d'insertion orange et
// valeurs modifiables en cliquant dessus.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as EvtSouris,
  type PointerEvent as EvtPointeur,
} from 'react';
import { dessinVersGroupeSvg } from '../symboles/rendu-svg';
import { EPAISSEUR_EPAISSE, EPAISSEUR_TRAIT } from '../symboles/constantes';
import type { Place } from '../modele/elements';
import { useReglages } from '../config/reglages';
import { afficherCoffret } from './etat';
import { emplacementAccepte, type Disposition, type Emplacement, type EtiquettePlacee } from '../schema/disposition';
import { cheminCordon, decalageBase } from '../schema/rendu-svg';
import { useGestesTactiles } from './gestesTactiles';
import { t } from '../langues';

export interface Vue {
  /** Pixels par millimètre. */
  echelle: number;
  x: number;
  y: number;
}

interface Props {
  disposition: Disposition;
  /** Identifiants des éléments sélectionnés (un seul, ou toute une branche). */
  selectionnes: ReadonlySet<string>;
  /** Endroits acceptés par l'outil choisi dans la bibliothèque (rien = mode sélection). */
  placesOutil: readonly Place[] | null;
  /** L'outil compte plusieurs éléments (circuit tout fait…). */
  outilCompose: boolean;
  /** Éléments où l'on ne peut rien mettre (la branche en cours de déplacement). */
  exclus: ReadonlySet<string>;
  brancheLibre: boolean;
  /** Change de valeur quand il faut recadrer tout le schéma (ex. dossier ouvert). */
  cleCadrage: unknown;
  surNoeud: (id: string) => void;
  surEmplacement: (e: Emplacement) => void;
  surValeur: (noeud: string, cle: string, x: number, y: number) => void;
  surFond: () => void;
  /** Clic droit sur un symbole (menu des réglages rapides). */
  surMenu: (id: string, x: number, y: number) => void;
  /** Prévient le parent quand l'échelle change (curseur de zoom). */
  surEchelle?: (echelle: number) => void;
  /** Donne au parent les commandes de zoom. */
  commandes?: (c: { ajuster: () => void; zoomer: (facteur: number) => void }) => void;
  /** Nom à afficher dans la bulle de survol d'un symbole (ex. « Télérupteur »). */
  nomDe?: (noeud: string) => string;
  /**
   * Symboles où cliquer, avec l'étiquette posée dessous (« Ajouter à C » : côte à côte, symboles
   * choisis sur le plan ; demande de l'utilisateur du 15/11/2026, rien ne disait où cliquer).
   */
  cibles?: ReadonlyMap<string, { texte: string; court: string }>;
  /**
   * Prendre un symbole et le glisser jusqu'à un point orange (stylet, doigt ou souris tenus ;
   * demande de l'utilisateur du 16/11/2026) : il y va avec tout ce qui le suit, comme « Déplacer ».
   */
  glissement?: {
    prendre: (noeud: string) => Prise | null;
    deposer: (noeud: string, e: Emplacement) => void;
    /** Vrai : l'appui long au doigt ne fait rien sur un symbole (pas de menu), on peut glisser après. */
    sansMenu?: boolean;
    /**
     * Symbole pris lâché sur un autre symbole (« sous ») : le point orange où il irait, parmi « points »
     * (sur un disjoncteur : au bout de son circuit ; sur un point d'une ligne : à sa place).
     */
    surSymbole?: (pris: string, sous: string, points: readonly Emplacement[]) => Emplacement | null;
  };
}

/** Ce qu'un symbole pris peut rejoindre : ses places, et sa branche (où il ne peut pas aller). */
export interface Prise {
  places: readonly Place[];
  compose: boolean;
  exclus: ReadonlySet<string>;
}

interface Traine extends Prise {
  noeud: string;
  /** Pointeur, en pixels de l'écran. */
  x: number;
  y: number;
  proche: Emplacement | null;
  /** Symbole sous le pointeur où le pris irait (disjoncteur, point d'une ligne). */
  sur: string | null;
}

const LARGEUR_LETTRE = 0.58; // largeur moyenne d'une lettre, en part de la taille du texte

export const ECHELLE_MIN = 0.8;
export const ECHELLE_MAX = 30;
/** « Tout voir » n'agrandit pas plus que ceci : un petit schéma reste lisible sans être énorme. */
const ECHELLE_AJUSTEE_MAX = 7;
/** Un clic à moins de cette distance (pixels) d'un point orange le choisit (« aimant »). */
const RAYON_AIMANT = 18;
/** Le symbole lâché à moins de cette distance (pixels) d'un point orange y va. */
const RAYON_DEPOT = 44;
/** Au-delà de ce trajet (pixels), un appui sur un symbole devient un glisser, plus un clic. */
const SEUIL_GLISSER = 8;
/** Près du bord (pixels), pendant un glisser, le schéma défile tout seul. */
const BORD_DEFILE = 36;

/** Points orange où peut aller ce qui est placé (outil de la bibliothèque, ou symbole glissé). */
function pointsPour(disposition: Disposition, p: Prise, brancheLibre: boolean): Emplacement[] {
  return disposition.emplacements.filter(
    (e) =>
      emplacementAccepte(e, p.places, p.compose, brancheLibre) &&
      !p.exclus.has(e.action.parent) &&
      !(e.action.type === 'entre' && p.exclus.has(e.action.enfant)),
  );
}

function Etiquette({ e, surValeur }: { e: EtiquettePlacee; surValeur: Props['surValeur'] }) {
  const ancre = e.ancre === 'debut' ? 'start' : e.ancre === 'fin' ? 'end' : 'middle';
  return (
    <text
      x={e.x}
      y={e.y + decalageBase(e)}
      fontSize={e.taille}
      textAnchor={ancre}
      fontWeight={e.gras ? 700 : undefined}
      transform={e.angle ? `rotate(${e.angle} ${e.x} ${e.y})` : undefined}
      className={`etiquette etiquette-${e.role}${e.lien !== undefined ? ' lien-coffret' : ''}`}
      {...(e.lien !== undefined
        ? {
            onPointerDown: (evt: React.PointerEvent) => evt.stopPropagation(),
            onClick: (evt: React.MouseEvent) => {
              evt.stopPropagation();
              afficherCoffret(e.lien!);
            },
          }
        : {})}
    >
      {e.morceaux.map((m, i) =>
        m.cle && e.noeud ? (
          <tspan
            key={i}
            className="valeur-modifiable"
            fontStyle={m.italique ? 'italic' : undefined}
            onPointerDown={(evt) => evt.stopPropagation()}
            onClick={(evt) => {
              evt.stopPropagation();
              surValeur(e.noeud!, m.cle!, evt.clientX, evt.clientY);
            }}
          >
            {m.texte}
          </tspan>
        ) : (
          <tspan key={i} fontStyle={m.italique ? 'italic' : undefined}>
            {m.texte}
          </tspan>
        ),
      )}
    </text>
  );
}

export function Canevas(props: Props) {
  const { disposition, selectionnes, placesOutil, outilCompose, exclus, brancheLibre, cleCadrage } = props;
  const { taillePoints } = useReglages();
  const conteneur = useRef<HTMLDivElement>(null);
  const [vue, setVue] = useState<Vue>({ echelle: 3, x: 40, y: 400 });
  const glisse = useRef<{ x: number; y: number; vx: number; vy: number; bouge: boolean } | null>(null);
  const aimant = useRef<{ e: Emplacement; x: number; y: number; doigt: boolean } | null>(null);
  // Symbole pris : d'abord un simple appui (peut-être un clic), puis le glisser une fois parti.
  const [traine, setTraine] = useState<Traine | null>(null);
  const appui = useRef<{ noeud: string; x: number; y: number; pointeur: number; doigt: boolean } | null>(null);
  const traineRef = useRef<Traine | null>(null);
  traineRef.current = traine;
  const avaleClic = useRef(0);
  const finTraine = useRef<(() => void) | null>(null);
  const vueRef = useRef(vue);
  vueRef.current = vue;

  const ajuster = useCallback(() => {
    const el = conteneur.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const b = disposition.boite;
    const marge = 12;
    // Petit schéma : pas agrandi au-delà d'ECHELLE_AJUSTEE_MAX. Toujours centré (demande de
    // l'utilisateur du 15/11/2026 : calé en bas à gauche, il fallait le chercher sur la tablette).
    const ajustee = Math.max(ECHELLE_MIN, Math.min(ECHELLE_AJUSTEE_MAX, width / (b.l + 2 * marge), height / (b.h + 2 * marge)));
    setVue({ echelle: ajustee, x: (width - b.l * ajustee) / 2 - b.x * ajustee, y: (height - b.h * ajustee) / 2 - b.y * ajustee });
  }, [disposition.boite]);

  // Recadrage seulement à l'ouverture d'un dossier (et au premier affichage) : pendant le
  // travail, la vue ne bouge pas quand le schéma change.
  const ajusterRef = useRef(ajuster);
  ajusterRef.current = ajuster;
  useLayoutEffect(() => {
    ajusterRef.current();
  }, [cleCadrage]);

  const zoomer = useCallback((facteur: number, cx?: number, cy?: number) => {
    const el = conteneur.current;
    const r = el?.getBoundingClientRect();
    const px = cx ?? (r ? r.width / 2 : 0);
    const py = cy ?? (r ? r.height / 2 : 0);
    setVue((v) => {
      const echelle = Math.min(ECHELLE_MAX, Math.max(ECHELLE_MIN, v.echelle * facteur));
      const k = echelle / v.echelle;
      return { echelle, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });
  }, []);

  const { commandes, surEchelle } = props;
  // Sans attendre l'image suivante : le curseur de zoom bouge en même temps que le schéma.
  useLayoutEffect(() => {
    surEchelle?.(vue.echelle);
  }, [vue.echelle, surEchelle]);
  useEffect(() => {
    commandes?.({ ajuster, zoomer });
  }, [ajuster, zoomer, commandes]);

  // La molette zoome autour du pointeur (écouteur « non passif » pour bloquer le défilement).
  useEffect(() => {
    const el = conteneur.current;
    if (!el) return;
    const surMolette = (evt: WheelEvent) => {
      evt.preventDefault();
      const r = el.getBoundingClientRect();
      zoomer(Math.exp(-evt.deltaY * 0.0015), evt.clientX - r.left, evt.clientY - r.top);
    };
    el.addEventListener('wheel', surMolette, { passive: false });
    return () => el.removeEventListener('wheel', surMolette);
  }, [zoomer]);

  // Au doigt : deux doigts déplacent et zooment, un appui long sur un symbole ouvre son menu.
  useGestesTactiles(conteneur, {
    annuler: () => {
      glisse.current = null;
      aimant.current = null;
      finTraine.current?.();
      quitter();
    },
    accepteAppuiLong: () => !traineRef.current && !(appui.current && props.glissement?.sansMenu),
    deplacer: (dx, dy) => setVue((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
    zoomer,
    appuiLong: (x, y) => {
      const noeud = document.elementFromPoint(x, y)?.closest('[data-noeud]')?.getAttribute('data-noeud');
      if (noeud) props.surMenu(noeud, x, y);
    },
  });

  // Bulle au survol d'un symbole : ce que c'est, son circuit, ses caractéristiques.
  const [bulle, setBulle] = useState<{ noeud: string; x: number; y: number } | null>(null);
  const attente = useRef<number | undefined>(undefined);
  const survoler = (noeud: string, evt: EvtPointeur<SVGGElement>) => {
    window.clearTimeout(attente.current);
    const { clientX: x, clientY: y } = evt;
    if (glisse.current?.bouge) return;
    attente.current = window.setTimeout(() => setBulle({ noeud, x, y }), 350);
  };
  const quitter = () => {
    window.clearTimeout(attente.current);
    setBulle(null);
  };
  useEffect(() => () => window.clearTimeout(attente.current), []);

  const debutGlisser = (evt: EvtPointeur<SVGSVGElement>) => {
    quitter();
    if (evt.button !== 0 && evt.button !== 1) return; // le clic droit ouvre le menu
    glisse.current = { x: evt.clientX, y: evt.clientY, vx: vue.x, vy: vue.y, bouge: false };
    evt.currentTarget.setPointerCapture(evt.pointerId);
  };
  const glisser = (evt: EvtPointeur<SVGSVGElement>) => {
    const g = glisse.current;
    if (!g) return;
    const dx = evt.clientX - g.x;
    const dy = evt.clientY - g.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) g.bouge = true;
    if (g.bouge) setVue((v) => ({ ...v, x: g.vx + dx, y: g.vy + dy }));
  };
  const finGlisser = () => {
    const g = glisse.current;
    glisse.current = null;
    if (g && !g.bouge) props.surFond();
  };

  // Le dessin des symboles ne change qu'avec la disposition : on le prépare une seule fois.
  // Clé unique : un même élément peut avoir plusieurs dessins (jeu de barres : symbole, cadre, points).
  const groupes = useMemo(() => {
    const vus = new Map<string, number>();
    return disposition.symboles.map((s) => {
      const n = vus.get(s.noeud) ?? 0;
      vus.set(s.noeud, n + 1);
      return { ...s, cle: n ? `${s.noeud}:${n}` : s.noeud, svg: dessinVersGroupeSvg(s.dessin) };
    });
  }, [disposition]);

  const emplacements = traine
    ? pointsPour(disposition, traine, brancheLibre)
    : placesOutil
      ? pointsPour(disposition, { places: placesOutil, compose: outilCompose, exclus }, brancheLibre)
      : [];
  const rayon = Math.max(1.1, 7 / vue.echelle) * taillePoints;

  // Étiquettes des cibles : sous chaque symbole, sans mordre sur la colonne voisine. Texte entier
  // s'il reste lisible (11 px au moins), sinon le texte court (la lettre du circuit), plus gros.
  const cibles = props.cibles;
  const marques = useMemo(() => {
    if (!cibles?.size) return [];
    const vus = new Set<string>();
    const liste: { noeud: string; texte: string; court: string; x: number; y: number }[] = [];
    for (const s of disposition.symboles) {
      const c = cibles.get(s.noeud);
      if (c === undefined || vus.has(s.noeud)) continue;
      vus.add(s.noeud);
      liste.push({ noeud: s.noeud, ...c, x: s.boite.x + s.boite.l / 2, y: s.boite.y + s.boite.h });
    }
    return liste;
  }, [cibles, disposition]);
  let ecart = Infinity;
  for (const a of marques) for (const b of marques) if (a !== b && Math.abs(a.y - b.y) < 2) ecart = Math.min(ecart, Math.abs(a.x - b.x));
  const tailleQuiTient = (lettres: number) => Math.min(13 / vue.echelle, (0.94 * ecart) / (LARGEUR_LETTRE * lettres + 1.2));
  const tailleEntiere = tailleQuiTient(Math.max(1, ...marques.map((m) => m.texte.length)));
  const enCourt = tailleEntiere < 11 / vue.echelle;
  const taille = enCourt ? Math.max(9 / vue.echelle, tailleQuiTient(Math.max(1, ...marques.map((m) => m.court.length)))) : tailleEntiere;

  // ----- Glisser un symbole jusqu'à un point orange -----
  const dispositionRef = useRef(disposition);
  dispositionRef.current = disposition;
  const brancheLibreRef = useRef(brancheLibre);
  brancheLibreRef.current = brancheLibre;
  const glissementRef = useRef(props.glissement);
  glissementRef.current = props.glissement;

  /** Point orange le plus proche de (x, y) (pixels de l'écran) pour ce qui est pris, à portée du dépôt. */
  const pointProche = (p: Prise, x: number, y: number): Emplacement | null => {
    const r = conteneur.current?.getBoundingClientRect();
    if (!r) return null;
    const v = vueRef.current;
    let meilleur: Emplacement | null = null;
    let distance = RAYON_DEPOT;
    for (const e of pointsPour(dispositionRef.current, p, brancheLibreRef.current)) {
      const d = Math.hypot(r.left + v.x + e.x * v.echelle - x, r.top + v.y + e.y * v.echelle - y);
      if (d <= distance) {
        meilleur = e;
        distance = d;
      }
    }
    return meilleur;
  };

  /** Où irait ce qui est pris : sur le symbole sous le pointeur s'il l'accepte, sinon au point orange le plus proche. */
  const viser = (t: Traine, x: number, y: number): Pick<Traine, 'proche' | 'sur'> => {
    const el = document.elementFromPoint(x, y);
    const sous = el && conteneur.current?.contains(el) ? el.closest('[data-noeud]')?.getAttribute('data-noeud') : null;
    const surSymbole = glissementRef.current?.surSymbole;
    if (sous && surSymbole) {
      const e = surSymbole(t.noeud, sous, pointsPour(dispositionRef.current, t, brancheLibreRef.current));
      if (e) return { proche: e, sur: sous };
    }
    return { proche: pointProche(t, x, y), sur: null };
  };

  const prendreSymbole = (noeud: string, evt: EvtPointeur<SVGGElement>) => {
    const g = glissementRef.current;
    if (!g || placesOutil || evt.button !== 0 || !evt.isPrimary) return;
    appui.current = { noeud, x: evt.clientX, y: evt.clientY, pointeur: evt.pointerId, doigt: evt.pointerType === 'touch' };
    let defile: number | undefined;
    let dernier = { x: evt.clientX, y: evt.clientY };
    // Un symbole pris tout près du bord ne fait pas défiler tout de suite : seulement une fois sorti
    // de la bande du bord, puis revenu dedans (essai au doigt du 16/11/2026 : le schéma filait).
    let arme = false;
    const auBord = (x: number, y: number) => {
      const r = conteneur.current?.getBoundingClientRect();
      return !!r && (x - r.left < BORD_DEFILE || r.right - x < BORD_DEFILE || y - r.top < BORD_DEFILE || r.bottom - y < BORD_DEFILE);
    };
    const suivre = (x: number, y: number) => {
      const t = traineRef.current;
      if (!t) return;
      const suite = { ...t, x, y, ...viser(t, x, y) };
      traineRef.current = suite;
      setTraine(suite);
    };
    // Près du bord : le schéma défile, pour aller chercher un circuit hors de la vue.
    const defiler = () => {
      const r = conteneur.current?.getBoundingClientRect();
      if (!r || !traineRef.current || !arme) return;
      const pas = (d: number) => (d < BORD_DEFILE ? Math.ceil((BORD_DEFILE - Math.max(0, d)) / 4) : 0);
      const dx = pas(dernier.x - r.left) - pas(r.right - dernier.x);
      const dy = pas(dernier.y - r.top) - pas(r.bottom - dernier.y);
      if (!dx && !dy) return;
      const v = { ...vueRef.current, x: vueRef.current.x + dx, y: vueRef.current.y + dy };
      vueRef.current = v;
      setVue(v);
      suivre(dernier.x, dernier.y);
    };
    const bouge = (e: PointerEvent) => {
      const a = appui.current;
      if (!a || e.pointerId !== a.pointeur) return;
      dernier = { x: e.clientX, y: e.clientY };
      if (!auBord(e.clientX, e.clientY)) arme = true;
      if (!traineRef.current) {
        if (Math.hypot(e.clientX - a.x, e.clientY - a.y) <= SEUIL_GLISSER * (a.doigt ? 1.5 : 1)) return;
        const p = glissementRef.current?.prendre(a.noeud);
        if (!p) return fin();
        quitter();
        const t: Traine = { ...p, noeud: a.noeud, x: e.clientX, y: e.clientY, proche: null, sur: null };
        traineRef.current = t;
        setTraine(t);
        defile = window.setInterval(defiler, 30);
      }
      e.preventDefault();
      suivre(e.clientX, e.clientY);
    };
    const leve = (e: PointerEvent) => {
      const a = appui.current;
      if (!a || e.pointerId !== a.pointeur) return;
      const t = traineRef.current;
      if (t) {
        avaleClic.current = Date.now() + 120; // le clic qui suit aussitôt le lâcher ne compte pas
        // Le point grossi à l'écran : là où l'on voit que le symbole ira (la position du doigt levé
        // n'est pas toujours juste).
        const proche = e.type === 'pointerup' ? t.proche : null;
        fin();
        if (proche) glissementRef.current?.deposer(t.noeud, proche);
      } else fin();
    };
    const fin = () => {
      window.clearInterval(defile);
      appui.current = null;
      traineRef.current = null;
      setTraine(null);
      finTraine.current = null;
      window.removeEventListener('pointermove', bouge);
      window.removeEventListener('pointerup', leve);
      window.removeEventListener('pointercancel', leve);
      window.removeEventListener('keydown', echap);
      window.removeEventListener('resize', coupe);
      document.removeEventListener('visibilitychange', coupe);
    };
    // Écran tourné ou redimensionné, programme passé en arrière-plan en plein glisser (essai de la nuit
    // du 16/11/2026) : le dessin a bougé sous le doigt, et le doigt levé pendant ce temps pouvait se
    // perdre ; le symbole restait pris et partait au toucher suivant, ailleurs. Le glisser s'arrête net.
    const coupe = () => {
      if (!appui.current) return;
      if (traineRef.current) avaleClic.current = Date.now() + 120;
      fin();
    };
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && traineRef.current) {
        avaleClic.current = Date.now() + 120;
        fin();
      }
    };
    finTraine.current?.();
    finTraine.current = fin;
    window.addEventListener('pointermove', bouge);
    window.addEventListener('pointerup', leve);
    window.addEventListener('pointercancel', leve);
    window.addEventListener('keydown', echap);
    window.addEventListener('resize', coupe);
    document.addEventListener('visibilitychange', coupe);
  };
  useEffect(() => () => finTraine.current?.(), []);

  /** Point orange le plus proche du pointeur, s'il est à portée de l'aimant. */
  const plusProche = (evt: EvtSouris<SVGSVGElement>): Emplacement | null => {
    const r = evt.currentTarget.getBoundingClientRect();
    let meilleur: Emplacement | null = null;
    let distance = RAYON_AIMANT;
    for (const e of emplacements) {
      const d = Math.hypot(r.left + vue.x + e.x * vue.echelle - evt.clientX, r.top + vue.y + e.y * vue.echelle - evt.clientY);
      if (d <= distance) {
        meilleur = e;
        distance = d;
      }
    }
    return meilleur;
  };
  // Pendant un placement, un clic près d'un point orange le choisit, même posé sur un symbole
  // (sinon le clic sélectionnerait le symbole, ou arrêterait le placement).
  const aimanterDebut = (evt: EvtPointeur<SVGSVGElement>) => {
    aimant.current = null;
    if (evt.button !== 0 || emplacements.length === 0) return;
    const e = plusProche(evt);
    if (!e) return;
    evt.stopPropagation();
    aimant.current = { e, x: evt.clientX, y: evt.clientY, doigt: evt.pointerType === 'touch' };
  };
  const aimanterClic = (evt: EvtSouris<SVGSVGElement>) => {
    if (Date.now() < avaleClic.current) {
      evt.stopPropagation();
      return;
    }
    const a = aimant.current;
    aimant.current = null;
    if (!a) return;
    evt.stopPropagation();
    // Au doigt, un peu plus de jeu : le doigt bouge un peu en touchant (relecture du 9/11/2026).
    if (Math.abs(evt.clientX - a.x) + Math.abs(evt.clientY - a.y) <= (a.doigt ? 14 : 6)) props.surEmplacement(a.e);
  };

  return (
    <div ref={conteneur} className={`canevas${placesOutil ? ' canevas-dessin' : ''}${traine ? ' canevas-traine' : ''}`}>
      <svg
        className="canevas-svg"
        onPointerDownCapture={aimanterDebut}
        onClickCapture={aimanterClic}
        onPointerDown={debutGlisser}
        onPointerMove={glisser}
        onPointerUp={finGlisser}
        // Doigt annulé par le système : sans ceci, la vue suivait ensuite la souris ou le stylet sans appui.
        onPointerCancel={() => {
          glisse.current = null;
          aimant.current = null;
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <g transform={`translate(${vue.x} ${vue.y}) scale(${vue.echelle})`}>
          <g className="traits" fill="none" stroke="currentColor" strokeWidth={EPAISSEUR_TRAIT} strokeLinecap="round">
            {disposition.traits.map((t, i) =>
              t.cordon !== undefined ? (
                <path key={i} d={cheminCordon(t)} />
              ) : (
                <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth={t.epais ? EPAISSEUR_EPAISSE : undefined} />
              ),
            )}
          </g>
          {groupes.map((s) => {
            const choisi = selectionnes.has(s.noeud);
            return (
              <g
                key={s.cle}
                data-noeud={s.noeud}
                className={`symbole-schema${choisi ? ' selectionne' : ''}${cibles?.has(s.noeud) ? ' cible-ajout' : ''}${traine?.exclus.has(s.noeud) ? ' symbole-pris' : ''}${traine?.sur === s.noeud ? ' cible-depot' : ''}`}
                onPointerDown={(evt) => {
                  evt.stopPropagation();
                  quitter();
                  prendreSymbole(s.noeud, evt);
                }}
                onPointerEnter={(evt) => survoler(s.noeud, evt)}
                onPointerLeave={quitter}
                onClick={(evt) => {
                  evt.stopPropagation();
                  props.surNoeud(s.noeud);
                }}
                onContextMenu={(evt) => {
                  evt.preventDefault();
                  evt.stopPropagation();
                  props.surMenu(s.noeud, evt.clientX, evt.clientY);
                }}
              >
                <rect
                  className="zone-clic"
                  x={s.boite.x - 0.8}
                  y={s.boite.y - 0.8}
                  width={s.boite.l + 1.6}
                  height={s.boite.h + 1.6}
                  rx={0.6}
                />
                <g dangerouslySetInnerHTML={{ __html: s.svg }} />
              </g>
            );
          })}
          <g className="etiquettes">
            {disposition.etiquettes.map((e, i) => (
              <Etiquette key={i} e={e} surValeur={props.surValeur} />
            ))}
          </g>
          {marques.map((m) => {
            const texte = enCourt ? m.court : m.texte;
            const l = Math.max(taille * (LARGEUR_LETTRE * texte.length + 1.2), taille * 1.6);
            const h = taille * 1.6;
            return (
              <g
                key={m.noeud}
                className="marque-ajout"
                data-noeud={m.noeud}
                aria-label={m.texte}
                transform={`translate(${m.x - l / 2} ${m.y + taille * 0.4})`}
                onPointerDown={(evt) => evt.stopPropagation()}
                onClick={(evt) => {
                  evt.stopPropagation();
                  props.surNoeud(m.noeud);
                }}
              >
                <rect width={l} height={h} rx={h / 2} />
                <title>{m.texte}</title>
                <text x={l / 2} y={h / 2} fontSize={taille} textAnchor="middle" dominantBaseline="central">
                  {texte}
                </text>
              </g>
            );
          })}
          {emplacements.map((e, i) => (
            <circle
              key={i}
              className={`emplacement${e.libre ? ' emplacement-libre' : ''}${traine?.proche === e ? ' emplacement-proche' : ''}`}
              data-parent={e.action.parent}
              data-action={e.action.type}
              data-enfant={e.action.type === 'entre' ? e.action.enfant : undefined}
              data-index={e.action.type === 'enfant' ? e.action.index : undefined}
              cx={e.x}
              cy={e.y}
              r={traine?.proche === e ? rayon * 1.8 : rayon}
              onPointerDown={(evt) => evt.stopPropagation()}
              onClick={(evt) => {
                evt.stopPropagation();
                props.surEmplacement(e);
              }}
            >
              <title>{t('Placer ici')}</title>
            </circle>
          ))}
          {traine && <Fantome traine={traine} groupes={groupes} vue={vue} conteneur={conteneur.current} />}
        </g>
      </svg>
      {bulle && props.nomDe && <BulleSymbole bulle={bulle} disposition={disposition} nom={props.nomDe(bulle.noeud)} />}
    </div>
  );
}

/** Dessin du symbole pris, qui suit le pointeur (un peu au-dessus, pour rester visible sous le doigt). */
function Fantome({
  traine,
  groupes,
  vue,
  conteneur,
}: {
  traine: Traine;
  groupes: readonly { noeud: string; boite: { x: number; y: number; l: number; h: number }; svg: string }[];
  vue: Vue;
  conteneur: HTMLDivElement | null;
}) {
  const s = groupes.find((g) => g.noeud === traine.noeud);
  const r = conteneur?.getBoundingClientRect();
  if (!s || !r) return null;
  const x = (traine.x - r.left - vue.x) / vue.echelle;
  const y = (traine.y - r.top - vue.y) / vue.echelle - s.boite.h / 2 - 12 / vue.echelle;
  return (
    <g
      className="symbole-fantome"
      transform={`translate(${x - s.boite.x - s.boite.l / 2} ${y - s.boite.y - s.boite.h / 2})`}
      dangerouslySetInnerHTML={{ __html: s.svg }}
    />
  );
}

function BulleSymbole({
  bulle,
  disposition,
  nom,
}: {
  bulle: { noeud: string; x: number; y: number };
  disposition: Disposition;
  nom: string;
}) {
  const repere = disposition.reperes.get(bulle.noeud);
  const caracteristiques = disposition.etiquettes
    .filter((e) => e.noeud === bulle.noeud && e.role === 'caracteristiques')
    .map((e) => e.morceaux.map((m) => m.texte).join(''))
    .filter((t) => t.trim() !== '');
  const largeur = 260;
  return (
    <div
      className="bulle-symbole"
      role="tooltip"
      style={{
        left: Math.min(bulle.x + 14, window.innerWidth - largeur - 8),
        top: Math.min(bulle.y + 18, window.innerHeight - 90),
        maxWidth: largeur,
      }}
    >
      <strong>{nom}</strong>
      {repere?.circuit && (
        <span>
          {repere.numero
            ? t('Circuit {circuit}, point {numero}', { circuit: repere.circuit, numero: repere.numero })
            : t('Circuit {circuit}', { circuit: repere.circuit })}
        </span>
      )}
      {caracteristiques.map((t, i) => (
        <span key={i} className="bulle-symbole-valeurs">
          {t}
        </span>
      ))}
    </div>
  );
}
