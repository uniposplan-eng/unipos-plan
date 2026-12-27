// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plusieurs coffrets dans un même dossier. Le schéma reste UN seul arbre : un sous-tableau
// coché « Coffret à part » a son propre onglet au-dessus du schéma, et le coffret d'amont ne
// montre plus qu'un renvoi (« → Coffret 2 »). La vérification RGIE voit donc toute
// l'installation : la protection qui alimente chaque coffret, le différentiel général, la terre.

import { avecNouveauxIds, parcourir, rangerCoffret, trouver } from './arbre';
import { nouvelId } from './document';
import type { Plan } from './plan';
import { estProtection, typeElement } from './elements';
import type { InfosDocument, Noeud } from './types';
import { t } from '../langues';

/** Tableau coché « Coffret à part ». */
export const estCoffretSepare = (n: Noeud): boolean => n.type === 'tableau' && n.proprietes.coffretSepare === true;

export interface Coffret {
  /** Tableau du coffret ; null pour le coffret principal (tout ce qui n'est pas à part). */
  id: string | null;
  nom: string;
}

// liste-a-traduire (affichée avec t())
export const NOM_PRINCIPAL = 'Coffret principal';

/**
 * Nom d'un tableau divisionnaire (coffret secondaire) : « TD2 – garage » (sa marque, puis le nom
 * donné). Un nom qui contient déjà « TD2 » n'est pas répété : « Maison TD2 » → « TD2 – Maison ».
 */
export function nomCoffret(tableau: Noeud): string {
  const marque = String(tableau.proprietes.marque ?? '')
    .trim()
    .replace(/\/$/, '');
  const titre = marque ? `TD${marque}` : t('Tableau divisionnaire');
  const nom = String(tableau.proprietes.nomCoffret ?? '')
    .split(/\s+/)
    .filter((mot) => mot !== '' && mot.toUpperCase() !== titre.toUpperCase())
    .join(' ');
  return nom ? `${titre} – ${nom}` : titre;
}

/**
 * Coffrets à part, dans l'ordre du schéma. Un tableau posé directement au départ d'une
 * alimentation (ni protection ni tableau en amont) n'en est pas un : c'est le coffret principal.
 * Derrière un autre tableau, il en est un, même sans disjoncteur (câble « Alimentation TD2 » qui
 * part directement du différentiel 300 mA).
 */
export function coffretsSepares(racine: Noeud): Noeud[] {
  const liste: Noeud[] = [];
  const aller = (n: Noeud, protege: boolean) => {
    if (protege && estCoffretSepare(n)) liste.push(n);
    const p = protege || n.type === 'tableau' || estProtection(typeElement(n.type), n.proprietes);
    n.enfants.forEach((e) => aller(e, p));
  };
  aller(racine, false);
  return liste;
}

export function listeCoffrets(racine: Noeud): Coffret[] {
  return [{ id: null, nom: t(NOM_PRINCIPAL) }, ...coffretsSepares(racine).map((t) => ({ id: t.id, nom: nomCoffret(t) }))];
}

/** Coffret où est dessiné un élément (le coffret à part le plus proche en amont, ou le principal). */
export function coffretDe(racine: Noeud, id: string): string | null {
  const pos = trouver(racine, id);
  if (!pos) return null;
  const separes = new Set(coffretsSepares(racine).map((t) => t.id));
  for (const n of [pos.noeud, ...[...pos.ancetres].reverse()]) if (separes.has(n.id)) return n.id;
  return null;
}

/** Ce qui alimente un coffret à part : la protection (avec sa lettre) et le coffret d'amont. */
export function alimentationCoffret(racine: Noeud, id: string): { protection: Noeud | null; coffret: string; id: string | null } {
  const pos = trouver(racine, id);
  const ancetres = pos ? [...pos.ancetres].reverse() : [];
  const protection = ancetres.find((n) => estProtection(typeElement(n.type), n.proprietes)) ?? null;
  // Sans protection (câble direct derrière le différentiel) : le coffret de l'élément juste en amont.
  const amont = protection ? coffretDe(racine, protection.id) : pos?.parent ? coffretDe(racine, pos.parent.id) : null;
  const tab = amont ? trouver(racine, amont)?.noeud : null;
  return { protection, coffret: tab ? nomCoffret(tab) : t(NOM_PRINCIPAL), id: tab ? tab.id : null };
}

/** Marque libre pour un nouveau coffret : « 2/ », « 3/ »… (le principal est le n° 1). */
export function prochaineMarque(racine: Noeud): string {
  return marqueLibre(marquesDe(racine));
}

const marqueDe = (n: Noeud): string => (n.type === 'tableau' ? String(n.proprietes.marque ?? '').trim() : '');

/** Marques des coffrets d'une branche. */
export function marquesDe(racine: Noeud): Set<string> {
  const marques = new Set<string>();
  parcourir(racine, (n) => marqueDe(n) && marques.add(marqueDe(n)));
  return marques;
}

function marqueLibre(...prises: ReadonlySet<string>[]): string {
  for (let i = 2; ; i++) if (!prises.some((p) => p.has(`${i}/`))) return `${i}/`;
}

/**
 * Coffrets d'une branche ajoutée au dossier : une marque déjà prise (dans le dossier, ou par un autre
 * coffret de la branche) devient la suivante libre, sinon deux coffrets 2/ et des circuits 2/A en
 * double. Les marques données sont ajoutées à `prises`.
 */
export function avecMarquesLibres(branche: Noeud, prises: Set<string>): Noeud {
  const siennes = marquesDe(branche);
  const aller = (n: Noeud): Noeud => {
    const marque = marqueDe(n);
    const neuve = marque && prises.has(marque) ? marqueLibre(prises, siennes) : marque;
    if (neuve) prises.add(neuve);
    return { ...n, ...(neuve !== marque ? { proprietes: { ...n.proprietes, marque: neuve } } : {}), enfants: n.enfants.map(aller) };
  };
  return aller(branche);
}

/**
 * Nouveaux identifiants pour tout ce qui vient d'un autre fichier (schéma, symboles libres, pages
 * et symboles du plan, toujours reliés à leur élément). Indispensable quand ce fichier est une copie
 * d'un autre du même dossier (TD2 et TD3 faits à partir du TGBT dans Trikker) : sinon deux coffrets
 * portent le même identifiant, et supprimer ou afficher l'un agit sur l'autre.
 */
export function renouvelerIdentifiants(schema: Noeud, plan: Plan): { schema: Noeud; plan: Plan } {
  const nouveaux = new Map<string, string>();
  const neuf = avecNouveauxIds(schema, nouveaux);
  const libres = plan.libres.map((n) => avecNouveauxIds(n, nouveaux));
  const pages = plan.pages.map((p) => ({
    ...p,
    id: nouvelId(),
    symboles: p.symboles.map((x) => ({ ...x, id: nouvelId(), noeudId: nouveaux.get(x.noeudId) ?? x.noeudId })),
  }));
  return { schema: neuf, plan: { ...plan, pages, libres } };
}

/** Pages (non vides) et symboles libres d'un autre dossier ajoutés au plan ; le reste du plan ne change pas. */
export function ajouterPlan(plan: Plan, autre: Plan): Plan {
  const pages = autre.pages.filter((p) => p.elements.length || p.symboles.length);
  return { ...plan, pages: [...plan.pages, ...pages], libres: [...plan.libres, ...autre.libres] };
}

/** Textes sans place sur le schéma d'un fichier importé, à la suite des remarques du dossier. */
export function ajouterRemarques(infos: InfosDocument, remarques: string): InfosDocument {
  return remarques ? { ...infos, remarques: [infos.remarques, remarques].filter(Boolean).join('\n') } : infos;
}

/**
 * Coffret tiré d'un autre dossier (un fichier Trikker par coffret, comme « Maison 2.trik ») : ce qui suit
 * le compteur, jusqu'au premier tableau, qui devient le coffret à part. Les appareils de tête
 * (différentiel…) sont d'abord rangés dans le coffret. Null s'il n'y a pas de tableau.
 */
export function extraireCoffret(schema: Noeud, racineCible: Noeud, nom: string, aPart = false): Noeud | null {
  const depart = rangerCoffret(schema).enfants[0];
  const chaine: Noeud[] = [];
  let n = depart;
  while (n && n.type !== 'tableau' && n.enfants.length === 1) {
    chaine.push(n);
    n = n.enfants[0];
  }
  if (!n || n.type !== 'tableau') return null;
  const prises = marquesDe(racineCible);
  // La marque du fichier (« 2/ ») est gardée si elle est libre ; sinon la suivante (ses sous-coffrets aussi).
  const marque = marqueDe(n) || marqueLibre(prises, marquesDe(n));
  // Sous-coffret : pas de prise de terre à lui (elle vient du coffret qui l'alimente, par le câble).
  // Trikker en met une dans chaque fichier ; assemblée, elle « ressortait » sous chaque coffret.
  const enfants = n.enfants.filter((e) => e.type !== 'barrette-terre' && e.type !== 'terre');
  let tete: Noeud = {
    ...n,
    enfants,
    proprietes: { ...n.proprietes, coffretSepare: aPart, nomCoffret: nom, marque },
  };
  tete = avecMarquesLibres(tete, prises);
  const compteur = chaine.findLastIndex((x) => x.type === 'compteur');
  const amont = chaine.slice(compteur + 1);
  for (let i = amont.length - 1; i >= 0; i--) tete = { ...amont[i]!, enfants: [tete] };
  return tete;
}

/**
 * Coffrets d'une page du plan de position, d'après les symboles qui y sont posés (dans l'ordre
 * des onglets). Vide s'il n'y a qu'un coffret dans le dossier, ou aucun symbole du schéma sur la page.
 */
export function coffretsDePage(racine: Noeud, noeuds: readonly string[]): string[] {
  const coffrets = listeCoffrets(racine);
  if (coffrets.length < 2) return [];
  const ids = new Set<string | null>();
  for (const id of noeuds) if (trouver(racine, id)) ids.add(coffretDe(racine, id));
  return coffrets.filter((c) => ids.has(c.id)).map((c) => c.nom);
}
