// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Plan de position » (Ctrl + 3) : barre de boutons, colonne des outils à gauche,
// zone de dessin, panneau des propriétés à droite et barre d'état en bas (mesures).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoxSelect,
  ClipboardPaste,
  Columns2,
  Copy,
  Eraser,
  Link2,
  ListChecks,
  Magnet,
  Cpu,
  CopyCheck,
  Maximize,
  MousePointer2,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  RotateCw,
  SearchCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { Format } from '../impression/pages';
import { OngletsPages } from '../plan/PagesPlan';
import { choisirFormat, lireFormat } from './OngletImprimer';
import { BarreBoutons, GrosBouton, Groupe } from './BarreBoutons';
import { Consigne } from './Consigne';
import { ZoomCurseur } from './OngletSchema';
import { afficherMessage, changerOnglet, selectionner, useEditeur } from './etat';
import { nomPrecis } from './description';
import { creerNoeud, nouvelId } from '../modele/document';
import { numeroter } from '../modele/numerotation';
import type { ElementPlan, Point, SymbolePlace } from '../modele/plan';
import { type Mur } from '../plan/geometrie';
import { clipart } from '../plan/cliparts';
import { PalettePlan } from '../plan/PalettePlan';
import {
  rangerContreLeMur,
  contreUnVoisin,
  serecouvrent,
  type SymboleDessine,
  circuitsPlan,
  dessinerPose,
  dessinerPoses,
  couleursDesCircuits,
  estMural,
  etatPlacements,
  facteurSymboles,
  placables,
  memeSens,
  repereTexte,
  restant,
  type Placable,
} from '../plan/symboles-plan';
import { CanevasPlan, consigneOutil, ECHELLE_PLAN_MAX, ECHELLE_PLAN_MIN, type Mesures } from '../plan/CanevasPlan';
import {
  ajouterElements,
  commencerRelation,
  finirRelation,
  choisirCategorie,
  choisirOutilPlan,
  choisirPose,
  noterPoseDomotique,
  collerPlan,
  copierSelectionPlan,
  deplacerPointSelectionPlan,
  deplacerSelectionPlan,
  indexPage,
  lireEtatPlan,
  PAS_GRILLE,
  reglerPlan,
  poserSymbole,
  useEtatPlan,
  type OutilPlan,
  basculerMultiple,
  tournerAuClicDroit,
  toutSelectionnerPlan,
  finirPreparationDomotique,
  montrerInclusionDomotique,
} from '../plan/etat-plan';
import { ENSEMBLES_RACCORDER, symboleEtape, type PoseEnsemble } from '../plan/raccorder';
import { trouver } from '../modele/arbre';
import { supprimerSelectionPlanDemande } from '../plan/supprimer-plan';
import { MenuRapide } from './MenuRapide';
import { FenetreVerifierPlan } from '../plan/FenetreVerifierPlan';
import { FenetreDomotique } from '../plan/FenetreDomotique';
import { FenetreLiaisonCentrale } from '../plan/FenetreLiaisonCentrale';
import { systemeCentrale } from '../materiel/metre';
import { domotiqueDuPlan, reperesPrevus } from '../plan/domotique-plan';
import { BandeCibleDomotique, BandeLiaison, SchemaFlottantDomotique } from '../plan/LiaisonDomotique';
import { BandeRelation } from '../plan/RelierCommande';
import { recollerEtDire } from '../plan/recoller';
import { NOMS_OUTILS } from '../plan/outils';
import { FenetreCircuit, PanneauPlan, PlaceDansCircuit } from '../plan/PanneauPlan';
import { dansPolygone, distance } from '../plan/geometrie';
import { collerAuMur, contoursMur } from '../plan/coller';
import { SchemaACote } from '../plan/SchemaACote';
import { echellePage, elementsVersSvg } from '../plan/rendu';
import { t } from '../langues';
import { dansUnChamp } from './champs';

/** « 3D complet, le permutateur (2 sur 4) » : ce que pose le prochain clic d'une commande complète. */
function nomEtape(ens: PoseEnsemble): string {
  const m = ENSEMBLES_RACCORDER.find((x) => x.id === ens.id);
  const et = m?.etapes[ens.etape];
  return m && et
    ? t('{ensemble}, {etape} ({n} sur {total})', { ensemble: t(m.titre), etape: t(et.nom), n: ens.etape + 1, total: m.etapes.length })
    : '';
}

/**
 * Au doigt, le navigateur envoie le clic après le lever du doigt : le panneau qui vient de s'ouvrir juste
 * dessous le recevait (« Relier à… » appuyé tout seul, et ç'aurait pu être « Retirer » ; essai du
 * 22/12/2026 sur un petit écran). Ce clic-là est écarté ; le toucher suivant compte normalement.
 */
function ecarterClicDuDoigt(): void {
  const ecarter = (e: Event) => {
    if ((e.target as Element | null)?.closest?.('.proprietes-cadre')) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const evenements = ['mousedown', 'mouseup', 'click'] as const;
  const finir = () => {
    clearTimeout(limite);
    evenements.forEach((n) => removeEventListener(n, ecarter, true));
    removeEventListener('pointerdown', finir, true);
  };
  const limite = setTimeout(finir, 700);
  evenements.forEach((n) => addEventListener(n, ecarter, true));
  addEventListener('pointerdown', finir, true);
}

function useRaccourcisPlan(): void {
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (dansUnChamp(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const touche = (e.key ?? '').toLowerCase(); // parfois sans nom de touche sur Android (singe du 16/11/2026)
      if (ctrl && touche === 'd') {
        e.preventDefault();
        choisirOutilPlan(lireEtatPlan().dernierOutil);
      } else if (ctrl && touche === 'e') {
        e.preventDefault();
        choisirOutilPlan(null);
      } else if (ctrl && touche === 'a') {
        e.preventDefault();
        choisirOutilPlan(null);
        toutSelectionnerPlan();
      } else if (ctrl && touche === 'c') {
        e.preventDefault();
        copierSelectionPlan();
      } else if (ctrl && touche === 'v') {
        e.preventDefault();
        collerPlan();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        void supprimerSelectionPlanDemande();
      } else if (touche.startsWith('arrow') && lireEtatPlan().selection.length) {
        // Flèche : un pas de grille (10 cm) ; Alt + flèche : un dixième.
        e.preventDefault();
        const pas = e.altKey ? PAS_GRILLE / 10 : PAS_GRILLE;
        const v = { ArrowLeft: { x: -pas, y: 0 }, ArrowRight: { x: pas, y: 0 }, ArrowUp: { x: 0, y: -pas }, ArrowDown: { x: 0, y: pas } }[
          e.key
        ];
        // Maj : seulement le début de l'élément ; Ctrl : seulement sa fin (comme dans Trikker).
        if (v && e.shiftKey) deplacerPointSelectionPlan(v, 'p1');
        else if (v && ctrl) deplacerPointSelectionPlan(v, 'p2');
        else if (v) deplacerSelectionPlan(v, 'plan-fleches');
      }
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, []);
}

const mm = (v: number) => `${Math.round(v).toLocaleString('fr-BE')} mm`;

function TexteMesures({ m }: { m: Mesures | null }) {
  if (!m) return <span className="mesures-plan">—</span>;
  const morceaux = [
    m.largeur !== undefined && t('Largeur : {v1}', { v1: mm(m.largeur) }),
    m.longueur !== undefined && t('Longueur : {v1}', { v1: mm(m.longueur) }),
    m.angle !== undefined && t('Angle : {v1}°', { v1: Math.round(m.angle * 10) / 10 }),
    m.diametre !== undefined && t('Diamètre : {v1}', { v1: mm(m.diametre) }),
  ].filter(Boolean);
  return <span className="mesures-plan">{morceaux.join('   ')}</span>;
}

export function OngletPlan() {
  const plan = useEditeur((e) => e.document.plan);
  const ouvertures = useEditeur((e) => e.ouvertures);
  const cadrage = useEtatPlan((e) => e.cadrage);
  const outil = useEtatPlan((e) => e.outil);
  const selection = useEtatPlan((e) => e.selection);
  const multiple = useEtatPlan((e) => e.multiple);
  const pressePapiers = useEtatPlan((e) => e.pressePapiers.length);
  const coteACote = useEtatPlan((e) => e.coteACote);
  const racine = useEditeur((e) => e.document.schema);
  const pose = useEtatPlan((e) => e.pose);
  const page = plan.pages[indexPage(plan)]!;
  const [format, setFormat] = useState(lireFormat);

  // Symboles du schéma à poser, où ils en sont, et leur dessin sur cette page.
  const reperes = useMemo(() => numeroter(racine), [racine]);
  // Domotique en préparation : ses symboles portent déjà le repère qu'ils auront (domotique-plan.ts).
  const dossier = useEditeur((e) => e.document);
  const prevus = useMemo(() => reperesPrevus(dossier), [dossier]);
  const liste = useMemo(() => placables(racine, plan.libres, reperes, prevus), [racine, plan.libres, reperes, prevus]);
  const index = useMemo(() => new Map(liste.map((p) => [p.noeud.id, p])), [liste]);
  const etat = useMemo(() => etatPlacements(plan, index), [plan, index]);
  const circuits = useMemo(() => circuitsPlan(liste, racine, reperes), [liste, racine, reperes]);
  // Une couleur par circuit : à l'écran seulement, le PDF reste en noir (impression/pages.ts).
  const couleursCircuits = useEtatPlan((e) => e.couleursCircuits);
  const couleurs = useMemo(
    () => (couleursCircuits ? couleursDesCircuits(circuits.map((c) => c.lettre)) : undefined),
    [couleursCircuits, circuits],
  );
  const dessines = useMemo(() => dessinerPoses(page, index, etat.valides, couleurs), [page, index, etat, couleurs]);
  const k = echellePage(page, format, dessines);
  const exemplesLibres = useRef(new Map<string, Placable>());

  /** Ce que donnerait une pose au point visé : symbole accroché au mur, ou posé sur la grille. */
  const calculerPose = (
    brut: Point,
    mmParPixel: number,
    /** Pointeur sans grille ni lignes vertes : c'est lui qui dit de quel côté du mur on est. */
    pointeur: Point,
  ): { place?: SymbolePlace; placable?: Placable; objet?: ElementPlan; pousses?: SymbolePlace[] } | null => {
    const p = lireEtatPlan().pose;
    if (!p) return null;
    const { collerMurs } = lireEtatPlan();
    // Le point visé est déjà mis sur la grille et calé sur les lignes vertes (CanevasPlan).
    const surGrille = brut;
    if (p.genre === 'clipart') {
      const c = clipart(p.modele);
      return c
        ? {
            objet: {
              id: nouvelId(),
              type: 'clipart',
              modele: c.id,
              centre: surGrille,
              largeur: c.largeur,
              hauteur: c.hauteur,
              angle: lireEtatPlan().rotationPose,
            },
          }
        : null;
    }
    let placable = p.genre === 'schema' ? index.get(p.noeudId) : exemplesLibres.current.get(p.id);
    if (!placable && p.genre === 'libre') {
      const enfants = (p.enfants ?? []).map((x) => creerNoeud(x.type, x.proprietes));
      const noeud = creerNoeud(p.type, p.proprietes ?? {}, enfants);
      placable = { noeud, circuit: '', nombre: 1, mural: estMural(noeud), libre: true };
      exemplesLibres.current.set(p.id, placable);
    }
    if (!placable) return null;
    const murs = page.elements.filter((e): e is Mur => e.type === 'mur');
    const f = facteurSymboles(page);
    let place: SymbolePlace = {
      id: nouvelId(),
      noeudId: placable.noeud.id,
      position: surGrille,
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    };
    // Toucher (ou cliquer) un symbole mural déjà posé : le nouveau rejoint son bloc, même si l'on vise
    // loin du mur (on tape tout au même endroit pour faire un bloc).
    // Le point visé a déjà été mis sur la grille : on tient compte de ce petit saut.
    const m = 8 * mmParPixel + (lireEtatPlan().collerGrille ? PAS_GRILLE / 2 : 0);
    const vise = [
      { x: brut.x - m, y: brut.y - m },
      { x: brut.x + m, y: brut.y - m },
      { x: brut.x + m, y: brut.y + m },
      { x: brut.x - m, y: brut.y + m },
    ];
    const interrupteur = placable.noeud.type === 'interrupteur' && placable.mural;
    const tours = lireEtatPlan().rotationPose;
    const coller = (vers: Point, long: Point, tolerance: number): SymbolePlace | null => {
      const demande = { placable: placable!, f, murs, vise: vers, long, tolerance, tourner: interrupteur ? 0 : tours };
      const essai = collerAuMur({ ...demande, place });
      if (!essai || !interrupteur) return essai;
      // Interrupteur : toujours debout comme dans la palette et le schéma (rond en bas, levier vers
      // 14 heures), quel que soit le mur, comme Trikker (vu dans Trikker le 22/11/2026 : un va-et-vient
      // glissé contre un mur de droite garde son angle 0) ; c'est l'utilisateur qui le tourne s'il veut
      // (clic droit pendant la pose, ou ensuite). Le mur garde son rôle pour la place ; seul le dessin
      // tourne sur lui-même autour du rond (orientation), et c'est ce dessin tourné qui touche le mur.
      const o = (((270 + tours - essai.rotation) % 360) + 360) % 360;
      return o ? collerAuMur({ ...demande, place: { ...place, orientation: o } }) : essai;
    };
    const direct = collerMurs ? coller(pointeur, brut, 30 * mmParPixel) : null;
    // Voisin touché, sauf s'il est de l'autre côté du mur (ou sur un autre mur) et seulement frôlé.
    const touche =
      collerMurs && placable.mural
        ? dessines.find(
            (d) =>
              d.placable.mural &&
              serecouvrent(d.coins, vise, 0) &&
              (!direct || memeSens(d.place.rotation, direct.rotation) || dansPolygone(pointeur, d.coins)),
          )
        : undefined;
    const milieuVoisin = touche && {
      x: touche.coins.reduce((x, q) => x + q.x, 0) / 4,
      y: touche.coins.reduce((y, q) => y + q.y, 0) / 4,
    };
    const surVoisin =
      touche &&
      (coller(milieuVoisin!, touche.place.position, 250) ??
        contreUnVoisin({ ...place, position: touche.place.position }, placable, f, [touche]));
    const accroche = surVoisin ?? direct;
    if (accroche) place = accroche;
    else {
      place = {
        ...place,
        position: surGrille,
        // Clic droit pendant la pose : quarts de tour en plus (contre le mur ou sur la grille). Loin
        // d'un mur, un interrupteur est tenu comme dans la palette et le schéma, rond en bas, levier qui
        // monte vers la droite (comme contre un mur en bas ; demande de l'utilisateur du 22/11/2026 :
        // il était couché, « de travers »).
        rotation: ((interrupteur ? 270 : 0) + tours) % 360,
      };
    }
    // Contre le mur, rangé comme sur un vrai bloc : à côté de ses voisins, interrupteurs devant la prise.
    let pousses: SymbolePlace[] = [];
    if (accroche) ({ place, pousses } = rangerContreLeMur(place, placable, f, dessines, false, murs.flatMap(contoursMur)));
    return { place, placable, pousses };
  };

  const apercuPose = (brut: Point, mmParPixel: number, _ctrl: boolean, pointeur: Point) => {
    const c = calculerPose(brut, mmParPixel, pointeur);
    if (c?.objet) return elementsVersSvg([c.objet], { k });
    if (!c?.place || !c.placable) return null;
    // Double 2D : les deux va-et-vient suivent le curseur, déjà rangés en bloc.
    const pose = lireEtatPlan().pose;
    const second = pose?.genre === 'libre' ? secondLibre(pose) : undefined;
    const j =
      pose?.genre === 'schema'
        ? poseJumeau(c.place, c.placable, c.pousses ?? [])
        : second
          ? rangerPaire(c.place, c.placable, second, c.pousses ?? [])
          : null;
    const f = facteurSymboles(page);
    const svg = (s: SymbolePlace, p: Placable) => dessinerPose(s, p, f, repereTexte(p, page))?.svg ?? '';
    if (j) return svg(j.premier, c.placable) + svg(j.jumeau, second ?? index.get(j.jumeau.noeudId)!);
    return dessinerPose(c.place, c.placable, f, repereTexte(c.placable, page))?.svg ?? null;
  };

  /**
   * Double 2D : le va-et-vient jumeau (même rang dans l'autre ligne, propriété `jumeau`) se pose en
   * même temps, serré en bloc à côté du premier (demande de l'utilisateur du 26/10/2026).
   */
  const poseJumeau = (premier: SymbolePlace, p: Placable, pousses: SymbolePlace[]) => {
    const jp = typeof p.noeud.proprietes.jumeau === 'string' ? index.get(p.noeud.proprietes.jumeau) : undefined;
    if (!jp || restant(jp, etat) <= 0) return null;
    return rangerPaire(premier, p, jp, pousses);
  };

  /** Deux symboles serrés en bloc : `jp` à côté de `premier` (double 2D). */
  const rangerPaire = (premier: SymbolePlace, p: Placable, jp: Placable, pousses: SymbolePlace[]) => {
    const f = facteurSymboles(page);
    const dessiner = (place: SymbolePlace, q: Placable): SymboleDessine | null => {
      const d = dessinerPose(place, q, f, repereTexte(q, page));
      return d ? { place, placable: q, coins: d.coins, svg: d.svg } : null;
    };
    const moi = dessiner(premier, p);
    let jumeau: SymbolePlace = { ...premier, id: nouvelId(), noeudId: jp.noeud.id };
    const base = moi && contreUnVoisin(jumeau, jp, f, [moi]);
    if (!base || !moi) return { premier, jumeau, pousses };
    // Rangés côte à côte avec le premier seulement ; ils restent ensuite deux symboles indépendants.
    const r = rangerContreLeMur(base, jp, f, [moi], true);
    const sansBloc = ({ bloc: _b, ...x }: SymbolePlace): SymbolePlace => x;
    jumeau = sansBloc(r.place);
    const premierRange = sansBloc(r.pousses.find((x) => x.id === premier.id) ?? premier);
    return { premier: premierRange, jumeau, pousses };
  };

  /**
   * Commande complète (2x2D) : le second va-et-vient posé du même clic, à côté du premier, pour la
   * lampe 2 (le premier est pour la lampe 1).
   */
  const secondLibre = (p: { id: string; ensemble?: PoseEnsemble }): Placable | undefined => {
    const ens = p.ensemble;
    if (!ens || !ENSEMBLES_RACCORDER.find((x) => x.id === ens.id)?.etapes[ens.etape]?.double) return undefined;
    const cle = `${p.id}+`;
    let q = exemplesLibres.current.get(cle);
    const s = symboleEtape(ens, 2);
    if (!q && s) {
      const noeud = creerNoeud(s.type, s.proprietes);
      q = { noeud, circuit: '', nombre: 1, mural: estMural(noeud), libre: true };
      exemplesLibres.current.set(cle, q);
    }
    return q;
  };

  /**
   * Étape suivante d'une commande complète. À la fin, rien n'est choisi ni demandé : on l'attribue
   * quand on veut, en choisissant un seul de ses symboles (demande de l'utilisateur du 21/11/2026).
   */
  const suiteEnsemble = (ens: PoseEnsemble, poses: readonly string[]) => {
    const modele = ENSEMBLES_RACCORDER.find((x) => x.id === ens.id);
    const suivante = { ...ens, etape: ens.etape + 1, poses };
    const s = symboleEtape(suivante);
    if (modele && s) {
      choisirPose({ genre: 'libre', id: `ensemble:${ens.id}:${suivante.etape}:${ens.cle}`, ...s, ensemble: suivante });
      return;
    }
    choisirPose(null);
    afficherMessage(
      t(
        '{nom} posé. Pour l’attribuer, maintenant ou plus tard : choisissez un de ses symboles, puis « Attribuer à un circuit » ; tous suivent.',
        {
          nom: t(modele?.titre ?? ''),
        },
      ),
    );
  };

  const surPose = (brut: Point, mmParPixel: number, _ctrl: boolean, pointeur: Point) => {
    const p = lireEtatPlan().pose;
    const c = calculerPose(brut, mmParPixel, pointeur);
    if (!p || !c) return;
    if (c.objet) return ajouterElements([c.objet]);
    if (!c.place || !c.placable) return;
    if (p.genre === 'libre') {
      // Chaque symbole libre posé est un nouvel élément du dossier.
      const second = secondLibre(p);
      exemplesLibres.current.delete(p.id);
      exemplesLibres.current.delete(`${p.id}+`);
      let poses = [c.place.id];
      if (second) {
        const j = rangerPaire(c.place, c.placable, second, c.pousses ?? []);
        poserSymbole(j.premier, c.placable.noeud, j.pousses, [j.jumeau], [second.noeud]);
        poses = [j.premier.id, j.jumeau.id];
      } else poserSymbole(c.place, c.placable.noeud, c.pousses);
      // Deuxième centrale d'un même système : liaison avec l'autre ? (demande du 16/12/2026)
      const posee = c.placable.noeud;
      if (posee.type === 'centrale' && systemeCentrale(posee) !== 'video') {
        const sur = new Set(plan.pages.flatMap((pg) => pg.symboles.map((x) => x.noeudId)));
        if (
          plan.libres.some(
            (n) => n.id !== posee.id && n.type === 'centrale' && systemeCentrale(n) === systemeCentrale(posee) && sur.has(n.id),
          )
        )
          setLiaisonCentrale(posee.id);
      }
      // Le symbole reste en main : on le pose autant de fois qu'on veut (demande de l'utilisateur du
      // 22/11/2026). En domotique, on choisit ensuite un bouton posé pour dire ce qu'il commande.
      if (p.ensemble) suiteEnsemble(p.ensemble, [...p.ensemble.poses, ...poses]);
      // Domotique déjà dans le schéma : la lampe ou le bouton attend sur le plan (« ? ») qu'on le relie.
      else if (!second) noterPoseDomotique(c.placable.noeud.id);
      return;
    }
    if (restant(c.placable, etat) <= 0) return;
    const j = poseJumeau(c.place, c.placable, c.pousses ?? []);
    if (j) poserSymbole(j.premier, undefined, j.pousses, [j.jumeau]);
    else poserSymbole(c.place, undefined, c.pousses);
    if (restant(c.placable, etat) > 1) return;
    // Symbole entièrement placé : on passe au suivant du circuit, puis au circuit suivant.
    const ordre = circuits.flatMap((ci) => ci.elements);
    const depart = ordre.findIndex((x) => x.noeud.id === c.placable!.noeud.id);
    const suivant = [...ordre.slice(depart + 1), ...ordre.slice(0, depart)].find(
      // Le jumeau d'un double 2D vient d'être posé avec lui (`etat` date d'avant la pose).
      (x) => x.noeud.id !== c.placable!.noeud.id && x.noeud.id !== j?.jumeau.noeudId && restant(x, etat) > 0,
    );
    if (!suivant) {
      choisirPose(null);
      afficherMessage(t('Tous les symboles du schéma sont placés sur le plan.'));
      return;
    }
    // La colonne de gauche suit le circuit du symbole suivant, sans se rouvrir si elle est repliée.
    if (lireEtatPlan().categorie) choisirCategorie(`circuit:${suivant.circuit}`);
    choisirPose({ genre: 'schema', noeudId: suivant.noeud.id });
  };

  /**
   * Symbole (ou bloc) qu'on fait glisser, à sa place provisoire : raccroché au mur et rangé avec
   * ses voisins (un interrupteur amené contre un autre forme un bloc serré avec lui). Renvoie les
   * symboles changés, déjà dessinés (vide : il reste simplement où on le lâche).
   */
  const raccrocher = (deplaces: SymbolePlace[], glisse: { vecteur: Point; pointeur: Point; saisi?: string }): SymboleDessine[] => {
    const { saisi } = glisse;
    if (!lireEtatPlan().collerMurs || !deplaces.length) return [];
    const f = facteurSymboles(page);
    const murs = page.elements.filter((e): e is Mur => e.type === 'mur');
    const placable = (s: SymbolePlace) => dessines.find((d) => d.place.id === s.id)?.placable ?? index.get(s.noeudId);
    const dessiner = (place: SymbolePlace): SymboleDessine[] => {
      const p = placable(place);
      const d = p && dessinerPose(place, p, f, repereTexte(p, page));
      return p && d ? [{ place, placable: p, coins: d.coins, svg: d.svg }] : [];
    };
    const ids = new Set(deplaces.map((s) => s.id));
    const voisins = dessines.filter((d) => !ids.has(d.place.id));
    const tour = (r: number) => ((Math.round(r) % 360) + 360) % 360;
    // Le symbole avant de bouger ; le mur et son côté viennent du pointeur, la place le long du mur de
    // la grille et des lignes vertes.
    const coller = (s: SymbolePlace, p: Placable, tolerance: number): SymbolePlace | null => {
      const avant = dessines.find((d) => d.place.id === s.id)?.place;
      return collerAuMur({
        place: s,
        placable: p,
        f,
        murs,
        vise: glisse.pointeur,
        long: s.position,
        tolerance,
        ...(avant ? { avant: { place: avant, vecteur: glisse.vecteur } } : {}),
      });
    };
    // Symbole pas mural (coffret, lampe, appareil) : seulement quand son bord arrive au mur.
    const toleranceLibre = (s: SymbolePlace) => {
      const c = dessines.find((d) => d.place.id === s.id)?.coins;
      return c ? Math.min(distance(c[0]!, c[1]!), distance(c[1]!, c[2]!)) / 2 + 60 : 150;
    };
    if (deplaces.length === 1) {
      const s = deplaces[0]!;
      const p = placable(s);
      if (!p) return [];
      let base = coller(s, p, p.mural ? 250 : toleranceLibre(s));
      if (!base && p.mural) base = contreUnVoisin(s, p, f, voisins);
      if (!base) return [];
      const r = rangerContreLeMur(base, p, f, voisins, false, murs.flatMap(contoursMur));
      return [r.place, ...r.pousses].flatMap(dessiner);
    }
    // Bloc entier : il bouge d'un seul tenant ; le symbole le plus près du mur se raccroche au mur
    // (même autre mur, tourné) et les autres gardent leur place autour de lui.
    const premier = deplaces.find((s) => s.id === saisi) ?? deplaces[0]!;
    const angle = (premier.rotation * Math.PI) / 180;
    const travers = { x: Math.cos(angle), y: Math.sin(angle) };
    const fond = (s: SymbolePlace) => {
      const d = dessines.find((x) => x.place.id === s.id);
      return d ? Math.min(...d.coins.map((q) => q.x * travers.x + q.y * travers.y)) : Infinity;
    };
    const ancre = deplaces.reduce((m, s) => (fond(s) < fond(m) ? s : m));
    const pa = placable(ancre);
    const a = pa && coller(ancre, pa, 250);
    if (!a) return [];
    const dr = tour(a.rotation) - ancre.rotation;
    const c = Math.cos((dr * Math.PI) / 180);
    const sn = Math.sin((dr * Math.PI) / 180);
    return deplaces
      .map((s) => {
        const o = { x: s.position.x - ancre.position.x, y: s.position.y - ancre.position.y };
        const position = { x: a.position.x + o.x * c - o.y * sn, y: a.position.y + o.x * sn + o.y * c };
        return { ...s, position, rotation: tour(s.rotation + dr) };
      })
      .flatMap(dessiner);
  };

  const symboleChoisi = selection.length === 1 ? dessines.find((d) => d.place.id === selection[0]) : undefined;
  const voirSurSchema = () => {
    if (!symboleChoisi || symboleChoisi.placable.libre) return;
    changerOnglet('schema');
    selectionner({ id: symboleChoisi.place.noeudId, branche: false });
  };
  // Symbole tenu en main qui se posera contre un mur : seuls ses voisins proches le calent.
  const poseMurale =
    pose?.genre === 'schema'
      ? !!index.get(pose.noeudId)?.mural
      : pose?.genre === 'libre'
        ? estMural(creerNoeud(pose.type, pose.proprietes ?? {}))
        : false;
  const nomPose =
    pose?.genre === 'schema'
      ? nomPrecis(index.get(pose.noeudId)?.noeud ?? racine)
      : pose?.genre === 'clipart'
        ? (clipart(pose.modele)?.nom ?? '')
        : pose?.genre === 'libre' && pose.ensemble
          ? nomEtape(pose.ensemble)
          : pose
            ? nomPrecis(creerNoeud(pose.type, pose.proprietes ?? {}))
            : '';
  const [mesures, setMesures] = useState<Mesures | null>(null);
  const [clics, setClics] = useState(0);
  const [menuCircuit, setMenuCircuit] = useState<{ x: number; y: number } | null>(null);
  const [verifier, setVerifier] = useState(false);
  const relation = useEtatPlan((e) => !!e.relation);
  const [domotique, setDomotique] = useState(false);
  const [liaisonCentrale, setLiaisonCentrale] = useState<string | null>(null);
  const domotiquePrevue = useEditeur((e) => !!e.document.plan.domotique);
  const domotiqueFinie = useEditeur((e) => !!e.document.plan.domotique?.finie);
  const fermerMenuCircuit = useCallback(() => setMenuCircuit(null), []);
  // Clic droit sur un appareil du schéma posé sur le plan : même menu que dans le schéma.
  const [menuSymbole, setMenuSymbole] = useState<{ noeud: string; place: string; x: number; y: number } | null>(null);
  // Panneau de droite : fermé au départ (le plan prend toute la place) ; il s'ouvre quand on touche
  // un élément sans le faire glisser (le doigt maintenu le déplace) et se referme quand plus rien
  // n'est sélectionné. Ses boutons permettent aussi de l'ouvrir ou de le fermer à la main
  // (réglages des outils, de la page…).
  const [proprietes, setProprietes] = useState(false);
  const choisi = selection.length > 0;
  useEffect(() => {
    if (!choisi) setProprietes(false);
  }, [choisi]);
  useRaccourcisPlan();

  const commandes = useRef<{ ajuster: () => void; zoomer: (f: number) => void } | null>(null);
  const echelle = useRef({ valeur: 1, suivre: null as ((e: number) => void) | null });
  const surEchelle = useCallback((e: number) => {
    echelle.current.valeur = e;
    echelle.current.suivre?.(e);
  }, []);
  const abonnerEchelle = useCallback((suivre: (e: number) => void) => {
    echelle.current.suivre = suivre;
    suivre(echelle.current.valeur);
  }, []);

  return (
    <div className="onglet-avec-barre">
      {/* Côte à côte : barre resserrée (icônes seules, cases sur deux lignes ou dans « Affichage »), pour
          laisser le plus de place aux deux dessins (demande du 16/11/2026). */}
      <BarreBoutons nom={t('Plan de position')} className={`barre-plan${coteACote ? ' barre-compacte' : ''}`}>
        <Groupe>
          <GrosBouton
            icone={Pencil}
            texte={t('Dessiner')}
            actif={!!outil}
            titre={t('Reprendre le dernier outil de dessin — Ctrl + D')}
            onClick={() => choisirOutilPlan(lireEtatPlan().dernierOutil)}
          />
          <GrosBouton
            icone={MousePointer2}
            texte={t('Sélectionner')}
            actif={!outil && !pose}
            titre={t('Cliquer sur un élément pour le modifier ou le déplacer — Ctrl + E ou Échap')}
            onClick={() => choisirOutilPlan(null)}
          />
          <GrosBouton
            icone={CopyCheck}
            texte={t('Plusieurs')}
            actif={multiple}
            titre={t('Choisir plusieurs éléments : chaque clic (ou toucher) en ajoute ou en retire un, comme avec Ctrl')}
            onClick={() => {
              choisirOutilPlan(null);
              basculerMultiple();
            }}
          />
          <GrosBouton
            icone={BoxSelect}
            texte={t('Tout')}
            titre={t('Tout sélectionner sur cet étage (puis la poignée ronde le fait tourner d’un bloc) — Ctrl + A')}
            onClick={() => {
              choisirOutilPlan(null);
              toutSelectionnerPlan();
            }}
          />
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={Eraser}
            texte={t('Effacer')}
            titre={t('Effacer la sélection — touche Suppr')}
            desactive={!selection.length}
            onClick={() => void supprimerSelectionPlanDemande()}
          />
          <GrosBouton
            icone={Copy}
            texte={t('Copier')}
            titre={t('Copier la sélection — Ctrl + C')}
            desactive={!selection.length}
            onClick={copierSelectionPlan}
          />
          <GrosBouton
            icone={ClipboardPaste}
            texte={t('Coller')}
            titre={t('Coller la copie — Ctrl + V')}
            desactive={!pressePapiers}
            onClick={collerPlan}
          />
          <GrosBouton
            icone={SearchCheck}
            texte={t('Sur le schéma')}
            titre={t('Montrer dans le schéma unifilaire le symbole sélectionné')}
            desactive={!symboleChoisi || symboleChoisi.placable.libre}
            onClick={voirSurSchema}
          />
          <GrosBouton
            icone={Columns2}
            texte={t('Côte à côte')}
            actif={coteACote}
            titre={t(
              'Afficher le schéma unifilaire à côté du plan : choisir des symboles sur le plan, puis cliquer sur le disjoncteur de leur circuit',
            )}
            onClick={() => reglerPlan({ coteACote: !coteACote })}
          />
          <GrosBouton
            icone={ListChecks}
            texte={t('Vérifier')}
            actif={verifier}
            titre={t('Voir ce qui n’est pas encore dans le schéma unifilaire, pas encore sur le plan, ou à vérifier')}
            onClick={() => setVerifier(!verifier)}
          />
          <GrosBouton
            icone={Link2}
            texte={t('Relier')}
            actif={relation}
            titre={t('Dire quel interrupteur commande quelle lampe, avant de connaître le circuit : chaque commande prend sa couleur')}
            onClick={() => (relation ? finirRelation() : commencerRelation())}
          />
          <GrosBouton
            icone={Magnet}
            texte={t('Recoller')}
            nom={t('Recoller aux murs')}
            titre={t('Remettre bien contre leur mur tous les symboles posés un peu devant ou un peu dedans, sur toutes les pages')}
            onClick={recollerEtDire}
          />
          {(domotiqueDuPlan.visible || domotiquePrevue) && (
            <GrosBouton
              icone={Cpu}
              texte={domotiqueFinie ? t('Inclure ma domotique') : domotiquePrevue ? t('J’ai fini ma domotique') : t('Créer une domotique')}
              actif={domotiquePrevue}
              titre={
                domotiqueFinie
                  ? t('Aller au schéma unifilaire et y mettre la domotique préparée : la glisser sur un différentiel, ou taper ses lettres')
                  : domotiquePrevue
                    ? t(
                        'La domotique préparée attend, sans lettre ni ampérage ; « Inclure ma domotique » de l’onglet Schéma la met dans le schéma unifilaire',
                      )
                    : t(
                        'Quelques questions, puis on pose et on relie ses boutons et ses lampes sur le plan ; la domotique entre dans le schéma unifilaire à la fin, avec les lettres choisies à ce moment-là',
                      )
              }
              onClick={() => {
                if (domotiqueFinie) {
                  changerOnglet('schema');
                  montrerInclusionDomotique(true);
                } else if (domotiquePrevue) {
                  finirPreparationDomotique();
                  afficherMessage(t('Domotique prête. Dans l’onglet Schéma, « Inclure ma domotique » la met dans le schéma unifilaire.'));
                } else setDomotique(true);
              }}
            />
          )}
        </Groupe>
        <Groupe>
          <CasesPlan />
        </Groupe>
        <Groupe droite>
          <GrosBouton
            icone={Maximize}
            texte={t('Tout voir')}
            titre={t('Voir tout le plan de la page')}
            onClick={() => commandes.current?.ajuster()}
          />
          <ZoomCurseur
            abonner={abonnerEchelle}
            zoomer={(f) => commandes.current?.zoomer(f)}
            min={ECHELLE_PLAN_MIN}
            max={ECHELLE_PLAN_MAX}
          />
        </Groupe>
      </BarreBoutons>
      <div className="onglet-schema onglet-plan">
        <PalettePlan circuits={circuits} etat={etat} />
        <div className={`plan-et-schema${coteACote ? ' cote-a-cote' : ''}`}>
          <section className="zone-schema">
            <CanevasPlan
              page={page}
              k={k}
              cleCadrage={`${ouvertures}-${page.id}-${cadrage}`}
              surEchelle={surEchelle}
              surMesures={setMesures}
              surClics={setClics}
              symboles={dessines}
              apercuPose={apercuPose}
              surPose={surPose}
              raccrocher={raccrocher}
              // Côte à côte : le panneau qui s'ouvrait au clic recouvrait la droite du plan, qui glissait
              // alors (le symbole cliqué n'était plus sous la souris, essai Linux du 20/11/2026). On y
              // choisit les symboles puis un disjoncteur du schéma ; « Ouvrir les propriétés » reste là.
              surChoix={() => {
                if (coteACote) return;
                if (!proprietes) ecarterClicDuDoigt();
                setProprietes(true);
              }}
              poseMurale={poseMurale}
              surMenuCircuit={(x, y) => setMenuCircuit({ x, y })}
              surMenuSymbole={(s, x, y) => {
                if (!trouver(racine, s.noeudId)) return false;
                setMenuSymbole({ noeud: s.noeudId, place: s.id, x, y });
                return true;
              }}
              commandes={(c) => {
                commandes.current = c;
              }}
            />
            <BandeLiaison />
            <BandeRelation />
            <BandeCibleDomotique />
            <SchemaFlottantDomotique />
            <OngletsPages pages={plan.pages} active={indexPage(plan)} racine={racine} />
          </section>
          {coteACote && <SchemaACote symboles={dessines} />}
        </div>
        {verifier && <FenetreVerifierPlan fermer={() => setVerifier(false)} />}
        {domotique && <FenetreDomotique fermer={() => setDomotique(false)} />}
        {liaisonCentrale && <FenetreLiaisonCentrale id={liaisonCentrale} fermer={() => setLiaisonCentrale(null)} />}
        {menuSymbole && (
          <MenuRapide
            key={menuSymbole.place}
            ouvert={menuSymbole}
            racine={racine}
            fermer={() => setMenuSymbole(null)}
            actions={
              <>
                <div className="menu-actions">
                  <button
                    type="button"
                    onClick={() => {
                      tournerAuClicDroit(menuSymbole.place);
                      setMenuSymbole(null);
                    }}
                  >
                    <RotateCw size={15} /> {t('Tourner d’un quart de tour')}
                  </button>
                </div>
                <PlaceDansCircuit noeudId={menuSymbole.noeud} />
              </>
            }
          />
        )}
        {menuCircuit && (
          <FenetreCircuit
            symboles={dessines.filter((d) => selection.includes(d.place.id))}
            x={menuCircuit.x}
            y={menuCircuit.y}
            fermer={fermerMenuCircuit}
          />
        )}
        {proprietes ? (
          <div className="proprietes-cadre">
            <button
              type="button"
              className="icone proprietes-fermer"
              aria-label={t('Fermer les propriétés')}
              title={t('Fermer les propriétés')}
              onClick={() => setProprietes(false)}
            >
              <PanelRightClose size={18} />
            </button>
            <PanneauPlan
              elements={page.elements}
              symboles={dessines}
              page={page}
              format={format}
              k={k}
              nombrePages={plan.pages.length}
              choisirFeuille={(f) => {
                choisirFormat(f);
                setFormat(f);
              }}
            />
          </div>
        ) : (
          <nav className="proprietes-rail">
            <button
              type="button"
              className="icone"
              aria-label={t('Ouvrir les propriétés')}
              title={t('Ouvrir les propriétés')}
              onClick={() => setProprietes(true)}
            >
              <PanelRightOpen size={18} />
            </button>
          </nav>
        )}
      </div>
      <footer className="barre-bas">
        {pose ? (
          <Consigne
            texte={
              pose.genre !== 'clipart'
                ? t('Poser « {nom} » : cliquez sur le plan (tout symbole posé près d’un mur s’y accroche)', { nom: nomPose })
                : t('Poser « {nom} » : cliquez sur le plan', { nom: nomPose })
            }
            arreter={() => choisirOutilPlan(null)}
          />
        ) : outil ? (
          <Consigne
            texte={`${t(NOMS_OUTILS[outil as OutilPlan])} : ${consigneOutil(outil, clics)}`}
            arreter={() => choisirOutilPlan(null)}
          />
        ) : (
          <span className="aide-bas">
            {multiple
              ? t('Plusieurs : chaque clic ajoute ou retire un élément ; à droite, « Attribuer à » règle le circuit de tous.')
              : selection.length
                ? t(
                    'Tirez l’élément pour le déplacer, ou ses poignées pour le modifier ; flèches du clavier : un pas de 10 cm (Alt : 1 cm).',
                  )
                : t('Choisissez un outil à gauche, ou cliquez sur un élément du plan.')}
          </span>
        )}
        <TexteMesures m={mesures} />
        <label className="echelle-plan" title={t('Format de la feuille à l’impression (le même que dans l’onglet Imprimer)')}>
          {t('Feuille')}
          <select
            value={format}
            onChange={(e) => {
              const f = e.target.value as Format;
              choisirFormat(f);
              setFormat(f);
            }}
          >
            <option value="A4">{t('{f} paysage', { f: 'A4' })}</option>
            <option value="A3">{t('{f} paysage', { f: 'A3' })}</option>
          </select>
        </label>
        <span className="echelle-plan" title={t('Échelle de la page à l’impression ({format})', { format })}>
          {t('Échelle 1:{k}', { k })}
        </span>
      </footer>
    </div>
  );
}

/**
 * Cases d'affichage du plan (grille, feuilles, coller, transparent). En côte à côte sur un écran
 * étroit, elles passent dans le menu du bouton « Affichage » pour que la barre tienne sur une ligne.
 */
function CasesPlan() {
  const grille = useEtatPlan((e) => e.grille);
  const feuilles = useEtatPlan((e) => e.feuilles);
  const collerGrille = useEtatPlan((e) => e.collerGrille);
  const collerMurs = useEtatPlan((e) => e.collerMurs);
  const transparent = useEtatPlan((e) => e.transparent);
  const couleursCircuits = useEtatPlan((e) => e.couleursCircuits);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const cadre = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const dehors = (e: PointerEvent) => {
      const cible = e.target as Node;
      if (!cadre.current?.contains(cible) && !bouton.current?.contains(cible)) setMenu(null);
    };
    const echap = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    window.addEventListener('pointerdown', dehors, true);
    window.addEventListener('keydown', echap);
    return () => {
      window.removeEventListener('pointerdown', dehors, true);
      window.removeEventListener('keydown', echap);
    };
  }, [menu]);
  const cases = (
    <>
      <label className="case">
        <input type="checkbox" checked={grille} onChange={(e) => reglerPlan({ grille: e.target.checked })} />
        {t('Afficher la grille')}
      </label>
      <label className="case" title={t('Montrer ou cacher les cadres des feuilles A4 et A3 (jamais imprimés)')}>
        <input type="checkbox" checked={feuilles} onChange={(e) => reglerPlan({ feuilles: e.target.checked })} />
        {t('Afficher les feuilles A4 / A3')}
      </label>
      <label className="case">
        <input type="checkbox" checked={collerGrille} onChange={(e) => reglerPlan({ collerGrille: e.target.checked })} />
        {t('Coller à la grille')}
      </label>
      <label className="case">
        <input type="checkbox" checked={collerMurs} onChange={(e) => reglerPlan({ collerMurs: e.target.checked })} />
        {t('Coller aux murs')}
      </label>
      <label className="case" title={t('Rendre les murs et le reste translucides, pour décalquer un plan importé')}>
        <input type="checkbox" checked={transparent} onChange={(e) => reglerPlan({ transparent: e.target.checked })} />
        {t('Transparent')}
      </label>
      <label
        className="case"
        title={t('Chaque circuit dans sa couleur, pour voir d’un coup d’œil ce qui va ensemble. Le PDF reste en noir.')}
      >
        <input type="checkbox" checked={couleursCircuits} onChange={(e) => reglerPlan({ couleursCircuits: e.target.checked })} />
        {t('Une couleur par circuit')}
      </label>
    </>
  );
  return (
    <>
      <div className="cases-plan">{!menu && cases}</div>
      <button
        ref={bouton}
        type="button"
        className="gros-bouton bouton-affichage"
        aria-label={t('Affichage')}
        aria-expanded={!!menu}
        title={t('Grille, feuilles A4 / A3, coller à la grille ou aux murs, transparent, une couleur par circuit')}
        onClick={() => {
          const r = bouton.current?.getBoundingClientRect();
          setMenu(menu || !r ? null : { x: r.left, y: r.bottom + 4 });
        }}
      >
        <SlidersHorizontal size={22} strokeWidth={1.7} aria-hidden />
        <span>{t('Affichage')}</span>
      </button>
      {menu && (
        <div
          ref={cadre}
          className="menu-affichage"
          role="group"
          aria-label={t('Affichage')}
          style={{ left: Math.min(menu.x, window.innerWidth - 260), top: menu.y }}
        >
          {cases}
        </div>
      )}
    </>
  );
}
