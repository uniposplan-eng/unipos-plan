// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Création d'un nouveau dossier, et création des nœuds du schéma.

import { proprietesCompletes, typeElement } from './elements';
import { planVide } from './plan';
import type { Adresse, Coordonnees, DocumentUnipos, InfosDocument, Noeud } from './types';
import { t } from '../langues';

export function nouvelId(): string {
  return crypto.randomUUID();
}

/** Nouveau nœud d'un type donné, avec ses propriétés par défaut (modifiables). */
export function creerNoeud(type: string, proprietes: Record<string, unknown> = {}, enfants: Noeud[] = []): Noeud {
  const t = typeElement(type);
  if (!t && type !== 'origine') throw new Error(`Type d'élément inconnu : ${type}`);
  return { id: nouvelId(), type, proprietes: t ? proprietesCompletes(t, proprietes) : { ...proprietes }, enfants };
}

function adresseVide(): Adresse {
  return { rue: '', numero: '', boite: '', codePostal: '', commune: '', pays: t('Belgique') };
}

function coordonneesVides(): Coordonnees {
  return { nom: '', adresse: adresseVide(), telephone: '', gsm: '', email: '' };
}

/**
 * Installateur à imprimer : le client lui-même quand la case « Le client lui-même » est cochée
 * (demande de l'utilisateur du 30/10/2026 : plutôt que tout réécrire).
 */
export function installateurEffectif(infos: InfosDocument): InfosDocument['installateur'] {
  const i = infos.installateur;
  if (!i.client) return i;
  const { nom, adresse, telephone, gsm, email } = infos.client;
  return { ...i, nom, adresse, telephone, gsm, email };
}

export function infosVides(): InfosDocument {
  return {
    client: { ...coordonneesVides(), numeroEntreprise: '' },
    installation: { memeAdresse: true, adresse: adresseVide(), ean: '', gestionnaireReseau: '', nature: '', epoque: '' },
    installateur: { ...coordonneesVides(), qualite: '', tva: '', client: false },
    organisme: coordonneesVides(),
    reseau: { tension: '2 × 230 V ~ 50 Hz', schemaTerre: 'TT', priseTerre: '' },
    version: { numero: '1', date: dateLocale(new Date()) },
    journal: [],
    remarques: '',
  };
}

/** Ce que la configuration peut changer dans un nouveau dossier. */
export interface DepartDossier {
  calibrePrincipal?: number;
  polesPrincipal?: number;
  /** Différentiels 30 mA déjà posés dans le tableau. */
  differentiels30?: number;
  installateur?: InfosDocument['installateur'];
  organisme?: Coordonnees;
}

/** Date du calendrier d'ici (AAAA-MM-JJ) : l'heure universelle donnait la veille juste après minuit. */
export function dateLocale(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Nouveau dossier, avec ce qui est toujours présent : câble de raccordement, compteur, câble vers le coffret,
 * différentiel principal 300 mA type A (40 A bipolaire par défaut), tableau, barrette de terre
 * et terre ; puis, selon la configuration, des différentiels 30 mA et les coordonnées de
 * l'installateur et de l'organisme agréé.
 */
export function nouveauDocument(depart: DepartDossier = {}): DocumentUnipos {
  const differentiels30 = Array.from({ length: Math.max(0, Math.min(10, depart.differentiels30 ?? 0)) }, () =>
    creerNoeud('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: depart.polesPrincipal ?? 2 }),
  );
  const differentiel = creerNoeud(
    'differentiel',
    { sensibilite: 300, typeDiff: 'A', calibre: depart.calibrePrincipal ?? 40, poles: depart.polesPrincipal ?? 2 },
    differentiels30,
  );
  // Le différentiel principal est DANS le coffret (tableau) ; la terre est raccordée avant.
  const tableau = creerNoeud('tableau', {}, [creerNoeud('barrette-terre', {}, [creerNoeud('terre')]), differentiel]);
  // Câble du compteur au coffret : réglable comme tout câble (type, section, pose encastrée,
  // apparente, sous tube…). La pose reste à choisir ; la terre vient de la barrette du coffret.
  const calibre = depart.calibrePrincipal ?? 40;
  const cableCoffret = creerNoeud(
    'cable',
    {
      typeCable: 'XVB',
      classeFeu: 'Cca',
      // Pont de colonne : toujours quatre conducteurs, même en monophasé (sa règle du 20/12/2026).
      nbConducteurs: 4,
      terre: false,
      section: calibre > 63 ? 25 : calibre > 40 ? 16 : 10,
      pose: 'indeterminee',
    },
    [tableau],
  );
  const compteur = creerNoeud('compteur', {}, [cableCoffret]);
  // De la rue au compteur : câble enterré, donc EXVB et pas XVB (sa correction du 27/12/2026).
  const raccordement = creerNoeud(
    'cable',
    { typeCable: 'EXVB', classeFeu: '', nbConducteurs: 4, terre: false, section: 10, pose: 'souterraine' },
    [compteur],
  );
  return {
    format: 'unipos-plan',
    versionFormat: 2,
    infos: {
      ...infosVides(),
      ...(depart.installateur ? { installateur: { ...structuredClone(depart.installateur), client: false } } : {}),
      ...(depart.organisme ? { organisme: structuredClone(depart.organisme) } : {}),
    },
    schema: { id: nouvelId(), type: 'origine', proprietes: {}, enfants: [raccordement] },
    plan: planVide(),
  };
}

/**
 * « Nouvelle version » : numéro suivant (2 après 1, 1.3 après 1.2 ; sinon le même numéro suivi
 * de « b »), date du jour, et une ligne au journal des modifications à décrire.
 */
export function nouvelleVersion(infos: InfosDocument, aujourdhui = new Date()): InfosDocument {
  const actuel = infos.version.numero.trim() || '1';
  const m = /^(.*?)(\d+)$/.exec(actuel);
  const numero = m ? `${m[1]}${Number(m[2]) + 1}` : `${actuel}b`;
  const date = dateLocale(aujourdhui);
  const journal = [...infos.journal];
  // La première version entre aussi au journal, pour qu'il commence au début du dossier.
  if (journal.length === 0) journal.push({ version: actuel, date: infos.version.date, description: t('Première version du dossier') });
  journal.push({ version: numero, date, description: '' });
  return { ...infos, version: { numero, date }, journal };
}
