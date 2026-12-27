// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Longueur des câbles estimée d'après le plan de position, pour le métré (onglet « Matériel »).
// Le câble part du symbole posé avant lui (le coffret pour un circuit, la boîte d'où il repart…),
// va de point en point dans l'ordre des numéros (ou au plus proche d'abord, au choix), sans jamais traverser un mur (trajets.ts), avec une montée au plafond et une descente vers chaque point posé au mur
// (ou par le sol, au choix : montees). Rien n'est
// écrit dans le schéma : une longueur tapée dans les propriétés du câble est toujours gardée telle
// quelle (metre.ts). Sans le départ ou sans aucun point posé sur le plan : pas d'estimation. Boîte de dérivation pas
// posée, à plusieurs départs : comptée à la place du point posé le plus proche, pour que le trajet depuis le coffret
// ne soit compté qu'une fois (24/12/2026).

import type { DocumentUnipos, Noeud } from '../modele/types';
import type { PagePlan, Point } from '../modele/plan';
import {
  ANGLE_DROIT,
  BOITE_SUPPOSEE,
  choixSurs,
  reglagesSurs,
  surfaceDonnee,
  SYSTEMES_CENTRALE,
  systemeCentrale,
  pointsFaiblesDesCircuits,
  systemeDuPoint,
  type DimensionsMaison,
  type PassageCable,
  type ReglagesMetre,
} from './metre';
import { echellesDesPieces } from '../plan/pieces';
import { numeroter } from '../modele/numerotation';
import { posesDuPlan, type Pose } from './poses';
import { trajetsDuPlan, type Repli, type SorteTrajet, type Trajet } from './trajets';

export { posesDuPlan };

/** Hauteur d'un symbole au-dessus du sol (m) : prise, interrupteur, applique… Plafond : null. */
function hauteur(n: Noeud, plafond: number): number {
  const q = n.proprietes;
  switch (n.type) {
    case 'prise':
      return q.dansTableau === true ? 1.5 : 0.3;
    case 'prise-data':
      return 0.3;
    case 'interrupteur':
    case 'bouton-poussoir':
    case 'parlophone':
      return 1.1;
    case 'point-lumineux':
      return q.applique === true ? 2 : plafond;
    case 'detecteur-mouvement':
    case 'detecteur-intrusion':
    case 'source-sonore':
      return plafond;
    case 'detecteur-incendie':
    case 'camera':
      return plafond;
    case 'contact-securite':
      // Contact de porte ou de fenêtre : en haut du châssis.
      return 2;
    case 'tableau':
    case 'compteur':
    case 'centrale':
      return 1.5;
    default:
      return 1;
  }
}

/**
 * Bouts de câble debout (m) d'un trajet entre deux points : ce qu'il faut à celui de départ, puis à celui
 * d'arrivée. Par le plafond : monter, puis redescendre. Par le sol (nouvelle construction, tubes posés avant la chape, sa
 * demande du 26/12/2026) : descendre au sol, puis remonter ; mais un point en hauteur (lampe, applique,
 * détecteur, contact en haut d'une porte) est toujours atteint par le plafond : d'un interrupteur, le câble
 * monte vers sa lampe.
 */
function montees(passage: PassageCable, plafond: number): (a: Noeud, b: Noeud) => { depart: number; arrivee: number } {
  return (a, b) => {
    const ha = hauteur(a, plafond);
    const hb = hauteur(b, plafond);
    const sol = passage === 'sol' && Math.max(ha, hb) < 2;
    return sol ? { depart: ha, arrivee: hb } : { depart: plafond - ha, arrivee: plafond - hb };
  };
}

/** Rectangle qui entoure des points (mm) : surface en m², ou 0 s'il est trop mince pour être une maison. */
function surfaceRectangle(points: readonly Point[]): number {
  if (points.length < 2) return 0;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const largeur = (Math.max(...xs) - Math.min(...xs)) / 1000;
  const hauteur = (Math.max(...ys) - Math.min(...ys)) / 1000;
  return largeur >= 0.5 && hauteur >= 0.5 && Number.isFinite(largeur * hauteur) ? largeur * hauteur : 0;
}

/**
 * Surface dessinée d'une page (m²) : le rectangle des murs s'il y en a, sinon celui des pièces
 * dessinées (zones, rectangles), sinon celui des symboles posés (plus petit que la maison : la
 * mise à l'échelle compte alors plus gros, ce qui va dans le bon sens).
 */
function surfaceDessinee(page: PagePlan): number {
  const murs = page.elements.flatMap((e) => (e.type === 'mur' ? [e.p1, e.p2] : []));
  const pieces = page.elements.flatMap((e) =>
    e.type === 'zone' || e.type === 'rectangle'
      ? [
          { x: e.centre.x - e.largeur / 2, y: e.centre.y - e.hauteur / 2 },
          { x: e.centre.x + e.largeur / 2, y: e.centre.y + e.hauteur / 2 },
        ]
      : [],
  );
  return surfaceRectangle(murs) || surfaceRectangle(pieces) || surfaceRectangle(page.symboles.map((x) => x.position));
}

/** D'où vient l'échelle d'une page. */
export type SourceEchelle = 'cotes' | 'pieces' | 'pieces-maison' | 'portes' | 'portes-maison' | 'normale' | 'surface' | 'plan';

export interface EchellePlan {
  /** Échelle commune à toute la maison (surface ou pièces données) ; null : impossible à calculer. */
  facteur: number | null;
  /** Échelle de chaque page (étage), cotes comprises ; null : impossible à calculer (cases vides). */
  parPage: (number | null)[];
  /** D'où vient l'échelle de chaque page (null : aucune). */
  sources: (SourceEchelle | null)[];
  /** Surface dessinée (toutes les pages) et surface donnée, en m². */
  dessinee: number;
  donnee: number | null;
  /** Pages mises à l'échelle par leurs cotes à valeur fixe. */
  pagesCotees: number;
}

const borner = (f: number) => (Number.isFinite(f) && f >= 0.02 && f <= 50 ? f : null);

/** Longueur réelle (mm) écrite dans la « valeur fixe » d'une cote : « 4,20 », « 4.2 m », « 420 cm »… */
export function longueurEcrite(texte: string, unite: 'mm' | 'cm' | 'm'): number | null {
  const x = texte.trim().toLowerCase().replace(/\s+/g, '');
  // « 4m20 » : 4,20 m.
  const metresCentimetres = /^(\d+)m(\d{1,2})$/.exec(x);
  // Sinon tout le texte : un nombre et son unité, rien d'autre (« Pièce 2 », « L1 » : ignorés).
  const simple = /^(\d+(?:[.,]\d+)?)(mm|cm|m)?$/.exec(x);
  let mm: number;
  if (metresCentimetres) mm = Number(metresCentimetres[1]) * 1000 + Number(metresCentimetres[2]!.padEnd(2, '0')) * 10;
  else if (simple) {
    const u = (simple[2] ?? unite) as 'mm' | 'cm' | 'm';
    mm = Number(simple[1]!.replace(',', '.')) * (u === 'm' ? 1000 : u === 'cm' ? 10 : 1);
  } else return null;
  return Number.isFinite(mm) && mm > 0 ? mm : null;
}

/**
 * Échelle donnée par les cotes d'une page : une cote avec une « valeur fixe » dit la vraie longueur
 * de ce qu'elle mesure sur le dessin (demande de l'auteur du 11/12/2026 : ses plans ne sont pas à la
 * vraie échelle). Plusieurs cotes : la valeur du milieu (une cote mal posée ne fausse pas tout).
 */
function echelleDesCotes(page: PagePlan): number | null {
  const rapports: number[] = [];
  for (const e of page.elements) {
    if (e.type !== 'cote' || !e.valeurFixe.trim()) continue;
    const dessinee = Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y);
    const vraie = longueurEcrite(e.valeurFixe, e.unite);
    if (vraie && dessinee >= 1) rapports.push(vraie / dessinee);
  }
  if (!rapports.length) return null;
  rapports.sort((x, y) => x - y);
  return borner(rapports[Math.floor(rapports.length / 2)]!);
}

/** Largeurs dessinées des portes d'une page (mm), sans les portes de garage ni les doubles (> 1,5 m). */
function largeursPortes(page: PagePlan): number[] {
  return page.elements
    .filter((e) => e.type === 'porte')
    .map((e) => Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y))
    .filter((l) => l >= 300 && l <= 1500);
}
const milieu = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)]!;

/**
 * Échelle des distances du plan pour les câbles :
 * - une page avec des cotes à valeur fixe : leur échelle, quel que soit le choix ;
 * - « plan à l'échelle » : 1 ;
 * - « maison normale » (aucune mesure, demande du 11/12/2026) : chaque étage dessiné compte pour un étage
 *   de maison normale (réglage, 75 m² d'office) ;
 * - surface ou pièces données : prorata sur toute la maison (10/12/2026) ;
 * - automatique (d'office, 11/12/2026, demande de l'auteur) : les cotes, sinon les pièces mesurées de la
 *   page (nom de pièce avec longueur et largeur, 13/12/2026), sinon les portes de la page
 *   (une porte intérieure fait 83 cm d'office : ses plans ne sont pas à la vraie échelle, mais les portes
 *   sont tracées à la taille du dessin), sinon les pièces mesurées puis les portes de toute la maison,
 *   sinon la maison normale.
 */
export function echelleDuPlan(
  doc: DocumentUnipos,
  dimensions: DimensionsMaison | undefined,
  reglagesDossier: Partial<ReglagesMetre> = {},
): EchellePlan {
  const r = reglagesSurs(reglagesDossier);
  const surfaces = doc.plan.pages.map(surfaceDessinee);
  const dessinee = surfaces.reduce((total, x) => total + x, 0);
  const mode = dimensions?.mode ?? 'auto';
  const donnee = surfaceDonnee(dimensions);
  let facteur: number | null = 1;
  if (mode === 'surface' || mode === 'pieces') facteur = donnee === null || dessinee < 1 ? null : borner(Math.sqrt(donnee / dessinee));
  const cotes = doc.plan.pages.map(echelleDesCotes);
  const normale = (i: number) => (surfaces[i]! >= 1 ? borner(Math.sqrt(r.surfaceEtageNormal / surfaces[i]!)) : null);
  const portes = doc.plan.pages.map(largeursPortes);
  const toutes = portes.flat();
  const parPorte = (x: number[]) => borner((r.largeurPorte * 10) / milieu(x));
  const pieces = doc.plan.pages.map(echellesDesPieces);
  const toutesPieces = pieces.flat();
  const sources: (SourceEchelle | null)[] = [];
  const parPage = doc.plan.pages.map((_, i) => {
    const choisir = (f: number | null, source: SourceEchelle) => {
      sources[i] = f === null ? null : source;
      return f;
    };
    if (cotes[i] != null) return choisir(cotes[i]!, 'cotes');
    if (mode === 'auto') {
      if (pieces[i]!.length) return choisir(borner(milieu(pieces[i]!)), 'pieces');
      if (portes[i]!.length >= 2) return choisir(parPorte(portes[i]!), 'portes');
      if (toutesPieces.length) return choisir(borner(milieu(toutesPieces)), 'pieces-maison');
      if (toutes.length >= 2) return choisir(parPorte(toutes), 'portes-maison');
      return choisir(normale(i), 'normale');
    }
    if (mode === 'normale') return choisir(normale(i), 'normale');
    return choisir(facteur, mode === 'plan' ? 'plan' : 'surface');
  });
  return { facteur, parPage, sources, dessinee, donnee, pagesCotees: cotes.filter((x) => x != null).length };
}

/**
 * Longueurs estimées (m, sans la marge), par identifiant de câble. `echelle` : échelle des distances
 * horizontales, une pour tout le plan ou une par page (echelleDuPlan) ; les hauteurs restent celles des
 * réglages. null : longueur inconnue (le câble reste vide).
 */
/**
 * Part de chaque câble posée dans une pièce marquée « apparent » (m), mesurée sur le plan comme sa
 * longueur (sa remarque du 17/12/2026) : le câble part du coffret encastré dans les murs et les
 * planchers, et n'est fixé par des attaches qu'une fois arrivé dans la pièce en apparent (cave,
 * grenier…). Seulement la part du trajet qui tombe dans ces pièces, et les descentes
 * vers les points qui y sont.
 */
export function apparentsDuPlan(
  doc: DocumentUnipos,
  reglagesDossier: Partial<ReglagesMetre> = {},
  echelle: number | null | readonly (number | null)[] = 1,
): Map<string, number> {
  return mesurerCables(doc, reglagesSurs(reglagesDossier), echelle).apparents;
}

function mesurerCables(
  doc: DocumentUnipos,
  r: ReglagesMetre,
  echelle: number | null | readonly (number | null)[],
): { longueurs: Map<string, number>; apparents: Map<string, number> } {
  const facteurDe = (page: number): number | null => (typeof echelle === 'number' || echelle === null ? echelle : (echelle[page] ?? null));
  const etage = r.hauteurPlafond + r.epaisseurPlancher;
  const poses = posesDuPlan(doc).poses;
  const resultat = new Map<string, number>();
  const apparents = new Map<string, number>();
  const choix = choixSurs(doc.metre?.choix);
  const trajets = trajetsDuPlan(doc.plan.pages, facteurDe, etage, choix.cheminCables);
  const dedans = trajets.enApparent;
  const debout = montees(choix.passageCables, r.hauteurPlafond);
  // Dans l'ordre des numéros (A1, A2, A3…) : les vrais repères, pas l'ordre du dessin (domotique).
  const reperes = choix.ordreCables === 'numeros' ? numeroter(doc.schema) : null;
  const numero = (n: Noeud) => reperes?.get(n.id)?.numero ?? Number.MAX_SAFE_INTEGER;

  // Premiers points posés derrière un nœud (lui-même s'il l'est).
  const premiersPoses = (x: Noeud): readonly Pose[] =>
    poses.get(x.id) ?? (x.type === 'tableau' ? [] : x.enfants.flatMap((e) => premiersPoses(e)));
  /** Donne une place à une boîte pas posée qui a plusieurs départs : celle du point posé le plus proche. */
  const supposerBoite = (b: Noeud, depuis: Pose): boolean => {
    // Tout au bout du même câble : rien n'est compté deux fois.
    if (b.type !== 'boite' || poses.has(b.id) || !b.enfants.some((e) => e.type === 'cable')) return false;
    const departs = b.enfants.map(premiersPoses).filter((x) => x.length);
    if (departs.length < 2) return false;
    const distances = departs.flat().map((pose) => ({ pose, d: trajets.entre(depuis, pose).metres }));
    const connues = distances.filter((x) => Number.isFinite(x.d));
    if (!connues.length) return false;
    poses.set(b.id, [connues.reduce((a, x) => (x.d < a.d ? x : a)).pose]);
    return true;
  };

  const visiter = (n: Noeud, depart: { pose: Pose; noeud: Noeud } | null) => {
    const ici = poses.get(n.id)?.[0];
    // Tableau divisionnaire pas posé sur le plan : ses circuits partent de lui, pas du TGBT ; leurs
    // longueurs restent vides plutôt que fausses (17/12/2026).
    const suivant = ici ? { pose: ici, noeud: n } : n.type === 'tableau' ? null : depart;
    if (n.type === 'cable' && depart) {
      // Points desservis par ce câble : ses descendants jusqu'au câble ou au coffret suivant.
      const cibles: { pose: Pose; noeud: Noeud }[] = [];
      let supposees = 0;
      const ramasser = (x: Noeud) => {
        for (const e of x.enfants) {
          if (e.type === 'cable') continue;
          if (supposerBoite(e, depart.pose)) supposees++;
          for (const pose of poses.get(e.id) ?? []) cibles.push({ pose, noeud: e });
          if (e.type !== 'tableau') ramasser(e);
        }
      };
      ramasser(n);
      // Même numéro (un interrupteur et sa lampe) : l'ordre du schéma est gardé (tri stable).
      if (reperes) cibles.sort((a, b) => numero(a.noeud) - numero(b.noeud));
      if (cibles.length) {
        let total = 0;
        let apparent = 0;
        let ici: { pose: Pose; noeud: Noeud } = depart;
        const reste = [...cibles];
        const droit = n.proprietes.pose === 'souterraine' || n.proprietes.pose === 'aerienne';
        // Du coffret, du compteur ou d'une boîte au premier point : alimentation ; de point en point : pontage.
        let sorte: SorteTrajet = droit
          ? 'droit'
          : depart.noeud.type === 'tableau' || depart.noeud.type === 'compteur' || depart.noeud.type === 'boite'
            ? 'alimentation'
            : 'pontage';
        let repli: Repli | undefined;
        while (reste.length) {
          // Dans l'ordre des numéros : toujours le premier qui reste.
          const vers = (reperes ? reste.slice(0, 1) : reste).map((x) => trajets.entre(ici.pose, x.pose, sorte));
          let k = 0;
          for (let i = 1; i < vers.length; i++) if (vers[i]!.metres < vers[k]!.metres) k = i;
          const c = reste.splice(k, 1)[0]!;
          const trajet = vers[k]!;
          // Au plafond (ou au sol) en partant de chaque point, puis de là au suivant.
          const m = debout(ici.noeud, c.noeud);
          total += m.depart + trajet.metres + m.arrivee;
          apparent += (dedans(ici.pose) ? m.depart : 0) + trajet.apparent + (dedans(c.pose) ? m.arrivee : 0);
          if (trajet.repli) repli = trajet.repli;
          if (!droit) sorte = 'pontage';
          ici = c;
        }
        if (Number.isFinite(total)) {
          resultat.set(n.id, Math.round(total * 10) / 10);
          apparents.set(n.id, Math.round(apparent * 10) / 10);
          if (repli) resultat.set(`${ANGLE_DROIT}${repli}:${n.id}`, 1);
          if (supposees) resultat.set(`${BOITE_SUPPOSEE}${n.id}`, supposees);
        }
      }
    }
    n.enfants.forEach((e) => visiter(e, suivant));
  };
  visiter(doc.schema, null);
  return { longueurs: resultat, apparents };
}

export function longueursDuPlan(
  doc: DocumentUnipos,
  reglagesDossier: Partial<ReglagesMetre> = {},
  echelle: number | null | readonly (number | null)[] = 1,
): Map<string, number> {
  const r = reglagesSurs(reglagesDossier);
  const facteurDe = (page: number): number | null => (typeof echelle === 'number' || echelle === null ? echelle : (echelle[page] ?? null));
  const etage = r.hauteurPlafond + r.epaisseurPlancher;
  const poses = posesDuPlan(doc).poses;
  const resultat = mesurerCables(doc, r, echelle).longueurs;
  const choix = choixSurs(doc.metre?.choix);
  const trajets = trajetsDuPlan(doc.plan.pages, facteurDe, etage, choix.cheminCables);
  // Trajets mesurés à angle droit (pas de porte vers le point), par ligne du métré : dits dans la liste.
  const noter = (cle: string, t: Trajet): number => {
    if (t.repli && Number.isFinite(t.metres)) resultat.set(`${ANGLE_DROIT}${t.repli}:${cle}`, 1);
    return t.metres;
  };
  const distance = (a: Pose, b: Pose) => trajets.entre(a, b).metres;
  const distanceTerre = (a: Pose, b: Pose) => trajets.terre(a, b).metres;

  // Terre, telle qu'il la pose (14/12/2026) : les piquets (prise de terre du schéma et prises de terre
  // libres du plan) sont pontés entre eux, le plus proche va au sectionneur de terre (conducteur de terre,
  // 16 mm²) ; du sectionneur, un fil séparé (6 mm²) va à chaque liaison équipotentielle posée. Mesures en
  // suivant les murs, plus la descente du coffret. Rangées sous l'identifiant de la prise de terre du
  // schéma et de chaque liaison équipotentielle.
  let coffretTerre: Noeud | null = null;
  let terreSchema: Noeud | null = null;
  const chercher = (n: Noeud, coffret: Noeud | null) => {
    const ici = n.type === 'tableau' ? n : coffret;
    if (n.type === 'barrette-terre' && ici && !coffretTerre) {
      coffretTerre = ici;
      terreSchema = n.enfants.find((e) => e.type === 'terre') ?? null;
    }
    n.enfants.forEach((e) => chercher(e, ici));
  };
  chercher(doc.schema, null);
  const coffret = coffretTerre as Noeud | null;
  // Coffret du schéma pas posé, mais un seul « Tableau de distribution » libre posé : c'est lui.
  const tableauxLibres = doc.plan.libres.filter((n) => n.type === 'tableau' && poses.has(n.id));
  const depart = coffret
    ? (poses.get(coffret.id)?.[0] ?? (tableauxLibres.length === 1 ? poses.get(tableauxLibres[0]!.id)?.[0] : undefined))
    : undefined;
  // Couteau de terre posé hors du coffret (14/12/2026) : les fils de terre partent de lui ; le
  // conducteur de terre va du dernier piquet au couteau, puis du couteau au coffret (16 mm² tous deux).
  const couteau = doc.plan.libres.find((n) => n.type === 'couteau-terre' && poses.has(n.id)) ?? null;
  const posCouteau = couteau ? poses.get(couteau.id)![0] : undefined;
  const origine = posCouteau ?? depart;
  const hOrigine = couteau ? hauteur(couteau, r.hauteurPlafond) : coffret ? hauteur(coffret, r.hauteurPlafond) : 0;
  // Du couteau au coffret : inconnu si le coffret n'est pas posé.
  const versCoffret = !couteau
    ? 0
    : depart && coffret && posCouteau
      ? noter(terreSchema ? (terreSchema as Noeud).id : 'terre', trajets.entre(posCouteau, depart)) +
        Math.abs(hauteur(coffret, r.hauteurPlafond) - hOrigine)
      : Number.NaN;
  if (coffret && origine) {
    const terre = terreSchema as Noeud | null;
    const piquets = [
      ...(terre ? (poses.get(terre.id) ?? []) : []),
      ...doc.plan.libres.filter((n) => n.type === 'terre').flatMap((n) => poses.get(n.id) ?? []),
    ];
    if (terre && piquets.length) {
      // Descente jusqu'au sol, puis de piquet en piquet (le plus proche d'abord).
      let total = hOrigine + versCoffret;
      let position = origine;
      while (piquets.length) {
        let k = 0;
        for (let i = 1; i < piquets.length; i++) if (distanceTerre(position, piquets[i]!) < distanceTerre(position, piquets[k]!)) k = i;
        const p = piquets.splice(k, 1)[0]!;
        total += noter(terre.id, trajets.terre(position, p));
        position = p;
      }
      if (Number.isFinite(total)) resultat.set(terre.id, Math.round(total * 10) / 10);
    }
    for (const n of doc.plan.libres) {
      const b = n.type === 'liaison-equipotentielle' ? poses.get(n.id)?.[0] : undefined;
      const total = b ? noter(n.id, trajets.terre(origine, b)) + Math.abs(hOrigine - hauteur(n, r.hauteurPlafond)) : Number.NaN;
      if (Number.isFinite(total)) resultat.set(n.id, Math.round(total * 10) / 10);
    }
  }

  // Alarme, incendie, réseau (décisions de l'auteur du 16/12/2026) : seulement les points posés
  // sur le plan sans lien avec le schéma (un point du schéma a déjà son câble depuis le coffret). Chaque
  // point a son câble jusqu'à la centrale de son système la plus proche (en étoile, l'incendie aussi
  // depuis le 16/12 au soir). Caméras : à l'enregistreur vidéo le plus proche s'il y en a un, relié lui-même à
  // la centrale RJ45 la plus proche par un UTP. Sans centrale posée : depuis le coffret, retenu sous
  // « centrales:<système>:coffret ». Deux centrales d'un même système : liaison seulement si elle est
  // dite (réglage « liaison » de la centrale, demandé à la pose), vers la plus proche ; rien de dit :
  // « centrales:<système>:liaison-a-preciser ». Chaque centrale est alimentée depuis le coffret
  // (« centrales:alimentation »). Montée au plafond et descente à chaque bout (ou par le sol, au choix).
  const debout = montees(choix.passageCables, r.hauteurPlafond);
  const tableauPose = (() => {
    let trouve: Noeud | null = null;
    const voir = (n: Noeud) => {
      if (!trouve && n.type === 'tableau' && poses.has(n.id)) trouve = n;
      n.enfants.forEach(voir);
    };
    voir(doc.schema);
    return (trouve as Noeud | null) ?? (tableauxLibres.length === 1 ? tableauxLibres[0]! : null);
  })();
  type Pose2 = { n: Noeud; pose: Pose };
  const avecPose = (n: Noeud): Pose2[] => (poses.get(n.id) ?? []).map((pose) => ({ n, pose }));
  const centralesDe = (s: string) => doc.plan.libres.filter((n) => n.type === 'centrale' && systemeCentrale(n) === s).flatMap(avecPose);
  const plusProche = (liste: readonly Pose2[], p: Pose2) =>
    liste.reduce((a, b) => (distance(b.pose, p.pose) < distance(a.pose, p.pose) ? b : a));
  const relier = (cle: string, a: Pose2, b: Pose2) => {
    const m = debout(a.n, b.n);
    return noter(cle, trajets.entre(a.pose, b.pose)) + m.depart + m.arrivee;
  };
  const coffretPose = tableauPose ? avecPose(tableauPose) : [];
  // Caméra, détecteur incendie, parlophone du plan mis dans un circuit : leur UTP ou câble d'alarme reste (27/12/2026).
  const desCircuits = pointsFaiblesDesCircuits(doc);
  let liaisonAlarme = 0;
  let liaisonUtp = 0;
  for (const systeme of SYSTEMES_CENTRALE) {
    const points = [...doc.plan.libres, ...desCircuits].filter((n) => systemeDuPoint(n) === systeme).flatMap(avecPose);
    // Détecteurs incendie sans centrale incendie posée : à la centrale d'alarme (sa règle du 17/12/2026).
    const versAlarme = systeme === 'incendie' && !centralesDe('incendie').length && centralesDe('alarme').length > 0;
    if (versAlarme && points.length) resultat.set('centrales:incendie:alarme', 1);
    const departs = versAlarme ? centralesDe('alarme') : centralesDe(systeme);
    if (departs.length >= 2 && !versAlarme) {
      let dite = false;
      for (const d of departs) {
        const l = String(d.n.proprietes.liaison ?? '');
        if (!l) continue;
        dite = true;
        if (l === 'aucune') continue;
        const m = relier(
          `centrales:liaison:${l.includes('alarme') ? 'alarme' : 'utp'}`,
          d,
          plusProche(
            departs.filter((x) => x !== d),
            d,
          ),
        );
        if (l.includes('alarme')) liaisonAlarme += m;
        if (l.includes('utp')) liaisonUtp += m;
      }
      if (!dite) resultat.set(`centrales:${systeme}:liaison-a-preciser`, 1);
    }
    const enregistreurs = systeme === 'reseau' ? centralesDe('video') : [];
    if (!points.length && !(enregistreurs.length && departs.length)) continue;
    let duCoffret = false;
    const versCentrale = (p: Pose2): number => {
      if (departs.length) return relier(`centrales:${systeme}`, plusProche(departs, p), p);
      duCoffret = true;
      return coffretPose.length ? relier(`centrales:${systeme}`, plusProche(coffretPose, p), p) : Number.NaN;
    };
    let total = 0;
    for (const p of points)
      total +=
        p.n.type === 'camera' && enregistreurs.length ? relier(`centrales:${systeme}`, plusProche(enregistreurs, p), p) : versCentrale(p);
    // Enregistreur relié à la centrale RJ45 par un UTP (pas de centrale RJ45 posée : il est seul).
    if (departs.length) for (const e of enregistreurs) total += versCentrale(e);
    if (!Number.isFinite(total)) continue;
    resultat.set(`centrales:${systeme}`, Math.round(total * 10) / 10);
    if (duCoffret) resultat.set(`centrales:${systeme}:coffret`, 1);
  }
  if (liaisonAlarme) resultat.set('centrales:liaison:alarme', Math.round(liaisonAlarme * 10) / 10);
  if (liaisonUtp) resultat.set('centrales:liaison:utp', Math.round(liaisonUtp * 10) / 10);
  // Alimentation de chaque centrale (pas de l'enregistreur) depuis le coffret, en 3G (16/12/2026).
  const alimentees = SYSTEMES_CENTRALE.flatMap(centralesDe);
  if (alimentees.length && coffretPose.length) {
    const total = alimentees.reduce((somme, c) => somme + relier('centrales:alimentation', plusProche(coffretPose, c), c), 0);
    if (Number.isFinite(total)) resultat.set('centrales:alimentation', Math.round(total * 10) / 10);
  }

  // Sonnette, parlophone et gâche posés seuls sur le plan (ses règles du 17/12/2026) : la sonnette
  // alimentée en 3G1,5 depuis l'interrupteur posé le plus proche (« sonnerie:alimentation »), chaque
  // bouton de sonnette relié à la sonnette la plus proche par un UTP, chaque appareil de parlophone
  // (platine de rue, moniteur) et chaque gâche électrique relié au coffret par un UTP (les
  // raccordements se font dans le coffret) : « sonnerie:utp ». Sans départ posé : pas de longueur.
  const posesDe = (filtre: (n: Noeud) => boolean) => doc.plan.libres.filter(filtre).flatMap(avecPose);
  const sonnettes = posesDe((n) => n.type === 'source-sonore' && n.proprietes.type !== 'sirene');
  const interrupteurs: Pose2[] = [];
  const voirInter = (n: Noeud) => {
    if (n.type === 'interrupteur') interrupteurs.push(...avecPose(n));
    n.enfants.forEach(voirInter);
  };
  voirInter(doc.schema);
  doc.plan.libres.forEach(voirInter);
  if (sonnettes.length && interrupteurs.length) {
    const total = sonnettes.reduce((somme, s) => somme + relier('sonnerie:alimentation', plusProche(interrupteurs, s), s), 0);
    if (Number.isFinite(total)) resultat.set('sonnerie:alimentation', Math.round(total * 10) / 10);
  } else if (sonnettes.length) resultat.set('sonnerie:sans-interrupteur', 1);
  let utpSonnerie = 0;
  // Un bouton « à raccorder » ira dans un circuit (télérupteur, domotique) : pas un bouton de sonnette (24/12/2026).
  const boutons = posesDe((n) => n.type === 'bouton-poussoir' && n.proprietes.aRaccorder !== true);
  if (sonnettes.length) for (const b of boutons) utpSonnerie += relier('sonnerie:utp', plusProche(sonnettes, b), b);
  const auCoffret = [
    ...posesDe((n) => (n.type === 'parlophone' && n.proprietes.type !== 'numeroteur') || n.type === 'gache'),
    ...desCircuits.filter((n) => n.type === 'parlophone').flatMap(avecPose),
  ];
  if (auCoffret.length && coffretPose.length)
    for (const p of auCoffret) utpSonnerie += relier('sonnerie:utp', plusProche(coffretPose, p), p);
  else if (auCoffret.length) resultat.set('sonnerie:sans-coffret', 1);
  if (utpSonnerie && Number.isFinite(utpSonnerie)) resultat.set('sonnerie:utp', Math.round(utpSonnerie * 10) / 10);
  return resultat;
}

/**
 * Coffrets pas posés sur le plan alors que des points de leurs câbles le sont : les câbles partent du
 * coffret, ils ne peuvent pas être mesurés (11/12/2026 : plan d’un client sans coffret).
 */
export function coffretsNonPoses(doc: DocumentUnipos): number {
  return posesDuPlan(doc).nonPoses;
}

/** Ce qui manque sur le plan pour bien mesurer les câbles (rappel de l'onglet Matériel, 14/12/2026). */
export type ManquantPlan = 'compteur' | 'coffret' | 'divisionnaire' | 'terre' | 'equipotentielles' | 'centrales';

/**
 * Éléments du dossier pas encore posés sur le plan alors que le métré mesure ses câbles à partir d'eux :
 * compteur (pont de colonne), coffret (tous les câbles), prise de terre (conducteur de terre) et au moins
 * une liaison équipotentielle (obligatoire dans une installation domestique, RGIE Livre 1, 4.2.3.4 a.4).
 */
export function manquantsSurLePlan(doc: DocumentUnipos): ManquantPlan[] {
  const { poses, nonPoses } = posesDuPlan(doc);
  const posee = (n: Noeud) => poses.has(n.id);
  let compteur: Noeud | null = null;
  let coffret: Noeud | null = null;
  let coffretTerre: Noeud | null = null;
  let terre: Noeud | null = null;
  const voir = (n: Noeud, dans: Noeud | null) => {
    const ici = n.type === 'tableau' ? n : dans;
    // Celui du réseau, avant le tableau ; un compteur vert ne sert pas au pont de colonne.
    if (n.type === 'compteur' && !compteur && !ici) compteur = n;
    if (n.type === 'tableau' && !coffret) coffret = n;
    if (n.type === 'barrette-terre' && ici && !coffretTerre) {
      coffretTerre = ici;
      terre = n.enfants.find((e) => e.type === 'terre') ?? null;
    }
    n.enfants.forEach((e) => voir(e, ici));
  };
  voir(doc.schema, null);
  const res: ManquantPlan[] = [];
  const c = compteur as Noeud | null;
  const depart = (coffretTerre ?? coffret) as Noeud | null;
  const pt = terre as Noeud | null;
  if (c && !posee(c)) res.push('compteur');
  if (depart && !posee(depart) && !doc.plan.libres.some((n) => n.type === 'tableau' && posee(n))) res.push('coffret');
  // Coffret principal posé, mais un tableau divisionnaire dont des points sont posés ne l'est pas (17/12/2026).
  else if (nonPoses > 0) res.push('divisionnaire');
  if (pt && !posee(pt) && !doc.plan.libres.some((n) => n.type === 'terre' && posee(n))) res.push('terre');
  if (!doc.plan.libres.some((n) => n.type === 'liaison-equipotentielle' && posee(n))) res.push('equipotentielles');
  // Points d'alarme, d'incendie ou de réseau posés sans leur centrale (16/12/2026) : mesurés depuis le coffret.
  // Une caméra va à l'enregistreur vidéo s'il y en a un de posé (16/12/2026).
  const enregistreur = doc.plan.libres.some((n) => n.type === 'centrale' && systemeCentrale(n) === 'video' && posee(n));
  const centralePosee = (s: string) => doc.plan.libres.some((n) => n.type === 'centrale' && systemeCentrale(n) === s && posee(n));
  const points = [...doc.plan.libres, ...pointsFaiblesDesCircuits(doc)];
  const sansCentrale = (s: string) =>
    points.some((n) => systemeDuPoint(n) === s && posee(n) && !(n.type === 'camera' && enregistreur)) &&
    !centralePosee(s) &&
    // Détecteurs incendie : à la centrale d'alarme s'il n'y a pas de centrale incendie (17/12/2026).
    !(s === 'incendie' && centralePosee('alarme'));
  if (SYSTEMES_CENTRALE.some(sansCentrale)) res.push('centrales');
  return res;
}

/** Prises RJ45 ou caméras posées sur le plan sans centrale RJ45 : d'où mesurer leurs UTP ? (question du 20/12/2026) */
export function utpSansDepart(doc: DocumentUnipos): boolean {
  if (![...doc.plan.libres, ...pointsFaiblesDesCircuits(doc)].some((n) => systemeDuPoint(n) === 'reseau')) return false;
  return longueursDuPlan(doc, doc.metre?.reglages).has('centrales:reseau:coffret');
}
