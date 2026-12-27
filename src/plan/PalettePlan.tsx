// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Colonne de gauche de l'onglet « Plan de position » : outils de construction, textes, objets,
// symboles libres, puis un onglet par circuit (lettre noire, grise quand tout est placé).

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { lireEtat, useEditeur } from '../editeur/etat';
import { Armchair, ChevronRight, House, Plug, Shapes, Type, Zap } from 'lucide-react';
import { creerNoeud, nouvelId } from '../modele/document';
import { nomPrecis } from '../editeur/description';
import { traduireProprietes } from '../editeur/bibliotheque';
import { CLIPARTS } from './cliparts';
import { ComposerPrise } from './ComposerPrise';
import { ENSEMBLES_RACCORDER, GROUPES_RACCORDER, poseAppareil, symboleEtape, type RaccordAppareil } from './raccorder';
import { choisirCategorie, choisirOutilPlan, choisirPose, reglerOutils, useEtatPlan } from './etat-plan';
import { AIDES_OUTILS, GROUPES_OUTILS, iconeOutil, NOMS_OUTILS, NOMS_PIECES } from './outils';
import { elementsVersSvg } from './rendu';
import { iconeNoeud, restant, titreCircuit, type CircuitPlan, type EtatPlacements } from './symboles-plan';
import { deuxPoints, t } from '../langues';

/** Symboles posés sur le plan sans exister dans le schéma (comme les « symboles libres » de Trikker). */
export interface Libre {
  id: string;
  type: string;
  nom: string;
  proprietes?: Record<string, unknown>;
}

/**
 * Symboles libres rangés en tiroirs (sa demande du 16/12/2026 : tous les symboles d'alarme de Trikker,
 * prêts à poser ; la liste à plat devenait trop longue). Chaque variante se change ensuite dans les
 * propriétés du symbole posé.
 */
export const GROUPES_LIBRES: readonly { nom: string; entrees: readonly Libre[] }[] = [
  {
    nom: 'Alarme (intrusion)',
    entrees: [
      // Centrales (16/12/2026) : les câbles d'alarme, d'incendie et UTP sont mesurés depuis elles.
      { id: 'centrale-alarme', type: 'centrale', nom: 'Centrale d’alarme', proprietes: { systeme: 'alarme' } },
      // Codeur, détecteurs, contacts, sirènes : un câble alarme chacun jusqu'à la centrale (16/12/2026).
      { id: 'codeur', type: 'codeur', nom: 'Codeur (clavier d’alarme)' },
      // Détecteur d'intrusion (16/12/2026) : le « Détecteur de mouvement » du RGIE est celui de l'éclairage
      // (230 V, il se pose depuis le schéma) ; celui de l'alarme a son propre dessin.
      {
        id: 'detecteur-intrusion',
        type: 'detecteur-intrusion',
        nom: 'Détecteur de mouvement, coin de pièce',
        proprietes: { zone: 'divergent' },
      },
      {
        id: 'detecteur-couloir',
        type: 'detecteur-intrusion',
        nom: 'Détecteur de mouvement, couloir',
        proprietes: { zone: 'peu-divergent' },
      },
      {
        id: 'detecteur-plafond',
        type: 'detecteur-intrusion',
        nom: 'Détecteur de mouvement au plafond (tout autour)',
        proprietes: { zone: 'autour' },
      },
      {
        id: 'detecteur-double',
        type: 'detecteur-intrusion',
        nom: 'Détecteur infrarouge et radar',
        proprietes: { technologie: 'ir-radar' },
      },
      { id: 'barriere', type: 'detecteur-intrusion', nom: 'Barrière infrarouge', proprietes: { zone: 'barriere' } },
      { id: 'contact-securite', type: 'contact-securite', nom: 'Contact magnétique (porte, fenêtre)', proprietes: { type: 'magnetique' } },
      { id: 'contact-mecanique', type: 'contact-securite', nom: 'Contact mécanique', proprietes: { type: 'mecanique' } },
      { id: 'contact-sabotage', type: 'contact-securite', nom: 'Contact de sabotage', proprietes: { type: 'sabotage' } },
      { id: 'contact-vibrant', type: 'contact-securite', nom: 'Contact vibrant', proprietes: { type: 'vibrant' } },
      { id: 'tapis-pression', type: 'contact-securite', nom: 'Tapis de pression', proprietes: { type: 'tapis' } },
      { id: 'contact-decrochage', type: 'contact-securite', nom: 'Contact de décrochage', proprietes: { type: 'decrochage' } },
      { id: 'bris-de-verre', type: 'detecteur-vibrations', nom: 'Détecteur de bris de verre', proprietes: { type: 'bris-de-verre' } },
      { id: 'vibrations', type: 'detecteur-vibrations', nom: 'Détecteur de vibrations', proprietes: { type: 'mecanique' } },
      { id: 'sirene', type: 'source-sonore', nom: 'Sirène intérieure', proprietes: { type: 'sirene' } },
      {
        id: 'sirene-autonome',
        type: 'source-sonore',
        nom: 'Sirène extérieure autonome (avec batterie)',
        proprietes: { type: 'sirene', autonome: true },
      },
      { id: 'numeroteur', type: 'parlophone', nom: 'Numéroteur téléphonique (transmetteur)', proprietes: { type: 'numeroteur' } },
    ],
  },
  {
    nom: 'Incendie',
    entrees: [
      { id: 'centrale-incendie', type: 'centrale', nom: 'Centrale incendie', proprietes: { systeme: 'incendie' } },
      { id: 'detecteur-fumee', type: 'detecteur-incendie', nom: 'Détecteur de fumée', proprietes: { type: 'fumee' } },
      { id: 'detecteur-chaleur', type: 'detecteur-incendie', nom: 'Détecteur de chaleur', proprietes: { type: 'chaleur' } },
      { id: 'detecteur-flamme', type: 'detecteur-incendie', nom: 'Détecteur de flamme', proprietes: { type: 'flamme' } },
      { id: 'detecteur-gaz', type: 'detecteur-incendie', nom: 'Détecteur de gaz', proprietes: { type: 'gaz' } },
      { id: 'detecteur-rayon', type: 'detecteur-incendie', nom: 'Détecteur par rayon (barrière)', proprietes: { type: 'rayon' } },
      { id: 'declencheur-manuel', type: 'detecteur-incendie', nom: "Déclencheur manuel d'alarme incendie", proprietes: { type: 'manuel' } },
      { id: 'detecteur-incendie', type: 'detecteur-incendie', nom: 'Détecteur d’incendie' },
    ],
  },
  {
    nom: 'Caméras',
    entrees: [
      // Enregistreur vidéo (16/12/2026) : les caméras y vont, un UTP le relie à la centrale RJ45.
      { id: 'enregistreur-video', type: 'centrale', nom: 'Enregistreur vidéo', proprietes: { systeme: 'video' } },
      { id: 'camera', type: 'camera', nom: 'Caméra' },
      { id: 'camera-exterieure', type: 'camera', nom: 'Caméra extérieure', proprietes: { type: 'exterieur' } },
      { id: 'camera-dome', type: 'camera', nom: 'Caméra dôme', proprietes: { type: 'dome' } },
      { id: 'camera-pivotante', type: 'camera', nom: 'Caméra pivotante', proprietes: { pivotante: true } },
      { id: 'camera-discrete', type: 'camera', nom: 'Caméra discrète', proprietes: { discrete: true } },
    ],
  },
  {
    nom: 'Réseau et communication',
    entrees: [
      { id: 'centrale-rj45', type: 'centrale', nom: 'Centrale RJ45', proprietes: { systeme: 'reseau' } },
      { id: 'prise-rj45', type: 'prise-data', nom: 'Prise de communication RJ45', proprietes: { texte: 'RJ45' } },
      { id: 'prise-utp', type: 'prise-data', nom: 'Prise de communication UTP', proprietes: { texte: 'UTP' } },
      { id: 'prise-data', type: 'prise-data', nom: 'Prise data' },
      { id: 'prise-tv', type: 'prise-data', nom: 'Prise de télévision', proprietes: { texte: 'TV' } },
      { id: 'prise-tel', type: 'prise-data', nom: 'Prise de téléphone', proprietes: { texte: 'TEL' } },
      { id: 'prise-fibre', type: 'prise-data', nom: 'Prise fibre optique', proprietes: { texte: 'Fibre' } },
    ],
  },
  {
    nom: 'Sonnette et parlophone',
    entrees: [
      { id: 'sonnette', type: 'source-sonore', nom: 'Sonnette' },
      { id: 'bouton-sonnette', type: 'bouton-poussoir', nom: 'Bouton de sonnette' },
      { id: 'parlophone', type: 'parlophone', nom: 'Parlophone (extérieur)' },
      { id: 'videophone', type: 'parlophone', nom: 'Moniteur (intérieur)', proprietes: { type: 'moniteur' } },
      { id: 'gache', type: 'gache', nom: 'Gâche électrique' },
      { id: 'haut-parleur', type: 'haut-parleur', nom: 'Haut-parleur' },
    ],
  },
  { nom: 'Divers', entrees: [{ id: 'boite', type: 'boite', nom: 'Point de connexion (boîte)' }] },
];

export const LIBRES: readonly Libre[] = GROUPES_LIBRES.flatMap((g) => g.entrees);

/**
 * Posés depuis l'onglet « Tableau, compteur et terre » (sa demande du 14/12/2026 : tout ce qui sert au
 * métré de la terre au même endroit), autant de fois qu'il faut, sans lien avec le schéma.
 */
export const LIBRES_TERRE: readonly Libre[] = [
  { id: 'tableau', type: 'tableau', nom: 'Autre coffret (pas dans le schéma)' },
  { id: 'terre', type: 'terre', nom: 'Piquet de terre en plus' },
  { id: 'couteau-terre', type: 'couteau-terre', nom: 'Couteau de terre hors du coffret' },
  // Liaisons équipotentielles : leur fil vert-jaune est mesuré depuis le sectionneur de terre (14/12/2026).
  { id: 'equipotentielle-eau', type: 'liaison-equipotentielle', nom: 'Liaison équipotentielle : eau', proprietes: { element: 'eau' } },
  { id: 'equipotentielle-gaz', type: 'liaison-equipotentielle', nom: 'Liaison équipotentielle : gaz', proprietes: { element: 'gaz' } },
  {
    id: 'equipotentielle-chauffage',
    type: 'liaison-equipotentielle',
    nom: 'Liaison équipotentielle : chauffage',
    proprietes: { element: 'chauffage' },
  },
  {
    id: 'equipotentielle-autre',
    type: 'liaison-equipotentielle',
    nom: 'Liaison équipotentielle : autre (structure, escalier…)',
    proprietes: { element: 'autre' },
  },
];

/** Mémoire des tiroirs ouverts de « À raccorder ». */
const CLE_TIROIRS = 'unipos-plan.tiroirs-raccorder';

function iconeClipart(id: string): string {
  const c = CLIPARTS.find((x) => x.id === id)!;
  const m = Math.max(c.largeur, c.hauteur) * 0.08;
  const svg = elementsVersSvg(
    [{ id: 'x', type: 'clipart', modele: id, centre: { x: 0, y: 0 }, largeur: c.largeur, hauteur: c.hauteur, angle: 0 }],
    { k: Math.max(c.largeur, c.hauteur) / 60 },
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-c.largeur / 2 - m} ${-c.hauteur / 2 - m} ${c.largeur + 2 * m} ${c.hauteur + 2 * m}" width="44" height="28" aria-hidden="true">${svg}</svg>`;
}

export function PalettePlan({ circuits, etat }: { circuits: readonly CircuitPlan[]; etat: EtatPlacements }) {
  const categorie = useEtatPlan((e) => e.categorie);
  const outil = useEtatPlan((e) => e.outil);
  const pose = useEtatPlan((e) => e.pose);
  const texte = useEtatPlan((e) => e.reglages.texte);
  const [raccord, setRaccord] = useState<RaccordAppareil>('rien');
  const premierAppareils = GROUPES_RACCORDER.find((g) => g.appareils);
  // Tiroirs ouverts de « À raccorder » : gardés tant que le programme est ouvert (et d'une fois à
  // l'autre sur cet appareil, si le navigateur le permet).
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CLE_TIROIRS) ?? '[]');
      return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  });
  const changerTiroir = (nom: string, ouvert: boolean) =>
    setOuverts((avant) => {
      const s = new Set(avant);
      if (ouvert) s.add(nom);
      else s.delete(nom);
      try {
        localStorage.setItem(CLE_TIROIRS, JSON.stringify([...s]));
      } catch {
        // Stockage refusé : les tiroirs se rouvriront fermés.
      }
      return s;
    });
  const basculerTiroir = (nom: string) => changerTiroir(nom, !ouverts.has(nom));
  // Le tiroir d'où vient le symbole en main se referme dès qu'il est posé sur le plan (sa demande du
  // 3/12/2026 : en prenant plusieurs symboles, il devait refermer chaque tiroir à la main).
  // Tous les tiroirs où l'on a pris quelque chose se referment (un choix dans l'un, puis dans un autre).
  const tiroirPose = useRef<{ noms: Set<string>; libres: number } | null>(null);
  const nbLibres = useEditeur((e) => e.document.plan.libres.length);
  const prendreDansTiroir = (nom: string) =>
    (tiroirPose.current = {
      noms: new Set([...(tiroirPose.current?.noms ?? []), nom]),
      libres: lireEtat().document.plan.libres.length,
    });
  useEffect(() => {
    const x = tiroirPose.current;
    if (!x || nbLibres <= x.libres) return;
    tiroirPose.current = null;
    for (const nom of x.noms) changerTiroir(nom, false);
  }, [nbLibres]);
  useEffect(() => {
    // Symbole lâché (Échap, autre outil) sans être posé : le tiroir reste comme il est.
    if (pose?.genre !== 'libre') tiroirPose.current = null;
  }, [pose]);
  const poserAppareil = (l: (typeof GROUPES_RACCORDER)[number]['entrees'][number], avec: RaccordAppareil) => {
    const p = poseAppareil(l, avec);
    choisirPose({ genre: 'libre', ...p, proprietes: traduireProprietes({ ...p.proprietes }) });
  };
  const exemplesLibres = useMemo(
    () =>
      new Map([
        // Textes dessinés (« Fibre »…) dans la langue choisie, comme une fois posés.
        ...[...LIBRES, ...LIBRES_TERRE].map((l) => [l.id, creerNoeud(l.type, traduireProprietes({ ...l.proprietes }))] as const),
        ...GROUPES_RACCORDER.flatMap((g) =>
          g.entrees.map((l) => [l.id, creerNoeud(l.type, traduireProprietes({ ...l.proprietes }))] as const),
        ),
        // Commandes complètes : le dessin de leur 2e étape (va-et-vient ou permutateur).
        ...ENSEMBLES_RACCORDER.flatMap((x) => {
          const s = symboleEtape({ id: x.id, etape: 1, cle: '', poses: [] });
          return s ? [[`ensemble:${x.id}`, creerNoeud(s.type, s.proprietes)] as const] : [];
        }),
      ]),
    [],
  );
  const rail: { id: string; nom: string; icone: typeof House }[] = [
    { id: 'construction', nom: 'Construction (murs, portes, fenêtres…)', icone: House },
    { id: 'textes', nom: 'Textes et noms des pièces', icone: Type },
    { id: 'objets', nom: 'Objets (sanitaires, cuisine, lit, voiture)', icone: Armchair },
    { id: 'raccorder', nom: 'À raccorder : poser prises, interrupteurs et lampes avant de faire le schéma', icone: Plug },
    { id: 'libres', nom: 'Symboles libres (sans lien avec le schéma)', icone: Shapes },
  ];
  const choisirTexte = (t: string) => {
    reglerOutils({ texte: t });
    choisirOutilPlan('texte');
  };
  const boutonLibre = (l: Libre, tiroir?: string) => (
    <li key={l.id}>
      <button
        type="button"
        className={pose?.genre === 'libre' && pose.id === l.id ? 'choisi' : undefined}
        onClick={() => {
          if (tiroir) prendreDansTiroir(tiroir);
          choisirPose({
            genre: 'libre',
            id: l.id,
            type: l.type,
            proprietes: l.proprietes && traduireProprietes({ ...l.proprietes }),
          });
        }}
      >
        <span className="palette-apercu" dangerouslySetInnerHTML={{ __html: iconeNoeud(exemplesLibres.get(l.id)!) }} />
        {t(l.nom)}
      </button>
    </li>
  );
  // Onglet « Tableau, compteur et terre » : toujours là, même sans compteur ni tableau dans le schéma (dossier importé).
  const tableauEtTerre: CircuitPlan = circuits.find((c) => c.lettre === '') ?? { lettre: '', elements: [] };
  const circuitAffiche =
    categorie === 'circuit:'
      ? tableauEtTerre
      : categorie.startsWith('circuit:')
        ? circuits.find((c) => `circuit:${c.lettre}` === categorie)
        : undefined;
  const complet = (c: CircuitPlan) => c.elements.every((p) => restant(p, etat) <= 0);

  return (
    <nav className="palette palette-plan" aria-label={t('Outils du plan')}>
      <div className="palette-rail">
        {rail.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={categorie === r.id}
            aria-label={t(r.nom)}
            title={t(r.nom)}
            onClick={() => choisirCategorie(categorie === r.id ? '' : r.id)}
          >
            <r.icone size={20} />
          </button>
        ))}
        <span className="palette-rail-separation" />
        {[tableauEtTerre, ...circuits.filter((c) => c.lettre)].map((c) => {
          const nom = titreCircuit(c);
          const reste = c.elements.reduce((s, p) => s + Math.max(0, restant(p, etat)), 0);
          return (
            <button
              key={c.lettre || '-'}
              type="button"
              className={`palette-rail-circuit${complet(c) ? ' complet' : ''}${c.lettre.length >= 4 ? ' tres-long' : c.lettre.length === 3 ? ' long' : ''}`}
              aria-pressed={categorie === `circuit:${c.lettre}`}
              aria-label={nom}
              title={deuxPoints(nom, reste ? t('{reste} symbole(s) à placer', { reste }) : t('tout est placé'))}
              onClick={() => choisirCategorie(categorie === `circuit:${c.lettre}` ? '' : `circuit:${c.lettre}`)}
            >
              {c.lettre ? c.lettre : <Zap size={18} />}
            </button>
          );
        })}
      </div>
      {categorie && (
        // Un outil ou un symbole choisi : la colonne se replie (seules les icônes restent).
        <div
          className="palette-panneau"
          onClick={(e) => {
            if ((e.target as Element).closest('.palette-elements button')) choisirCategorie('');
          }}
        >
          <div className="palette-defilement">
            {categorie === 'construction' &&
              GROUPES_OUTILS.map((groupe, i) => (
                <ul key={i} className="palette-elements palette-outils-plan">
                  {groupe.map((o) => (
                    <li key={o}>
                      <button
                        type="button"
                        className={outil === o ? 'choisi' : undefined}
                        title={t(AIDES_OUTILS[o])}
                        onClick={() => {
                          if (o === 'texte') reglerOutils({ texte: t('Texte') });
                          choisirOutilPlan(o);
                        }}
                      >
                        <span className="palette-apercu" dangerouslySetInnerHTML={{ __html: iconeOutil(o) }} />
                        {t(NOMS_OUTILS[o])}
                      </button>
                    </li>
                  ))}
                </ul>
              ))}
            {categorie === 'textes' && (
              <>
                <ul className="palette-elements palette-outils-plan">
                  <li>
                    <button
                      type="button"
                      className={outil === 'texte' && (texte === 'Texte' || texte === t('Texte')) ? 'choisi' : undefined}
                      title={t(AIDES_OUTILS.texte)}
                      onClick={() => choisirTexte(t('Texte'))}
                    >
                      <span className="palette-apercu" dangerouslySetInnerHTML={{ __html: iconeOutil('texte') }} />
                      {t('Texte libre')}
                    </button>
                  </li>
                </ul>
                {NOMS_PIECES.map((groupe, i) => (
                  <ul key={i} className="palette-elements palette-pieces">
                    {groupe.map((mot) => (
                      <li key={mot}>
                        <button
                          type="button"
                          className={outil === 'texte' && texte === mot ? 'choisi' : undefined}
                          title={t('Cliquez sur le plan pour écrire « {mot} »', { mot: t(mot) })}
                          onClick={() => choisirTexte(t(mot))}
                        >
                          {t(mot)}
                        </button>
                      </li>
                    ))}
                  </ul>
                ))}
              </>
            )}
            {categorie === 'objets' && (
              <ul className="palette-elements palette-outils-plan">
                {CLIPARTS.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={pose?.genre === 'clipart' && pose.modele === c.id ? 'choisi' : undefined}
                      title={t('Cliquez sur le plan pour poser : {v1} (taille modifiable ensuite)', { v1: t(c.nom).toLowerCase() })}
                      onClick={() => choisirPose({ genre: 'clipart', modele: c.id })}
                    >
                      <span className="palette-apercu" dangerouslySetInnerHTML={{ __html: iconeClipart(c.id) }} />
                      {t(c.nom)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {categorie === 'raccorder' && (
              <>
                <p className="palette-note">
                  {t(
                    'Posez les symboles sur le plan (repère « ? »), sélectionnez-les, puis « Attribuer à un circuit » : le schéma se dessine seul.',
                  )}
                </p>
                {GROUPES_RACCORDER.map((g) => (
                  <Fragment key={g.nom}>
                    {g === premierAppareils && (
                      // Prise ou boîte de connexion posée avec l'appareil (demande du 21/11/2026) : une seule fois,
                      // au-dessus des tiroirs d'appareils (2/12/2026).
                      <div className="raccord-appareil" role="group" aria-label={t('Appareils raccordés par')}>
                        <span>{t('Raccordé par :')}</span>
                        {(
                          [
                            ['rien', t('Rien ¦ raccord')],
                            ['prise', t('Une prise')],
                            ['boite', t('Une boîte de connexion')],
                          ] as const
                        ).map(([v, nom]) => (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={raccord === v}
                            className={raccord === v ? 'choisi' : undefined}
                            onClick={() => {
                              setRaccord(v);
                              const l = GROUPES_RACCORDER.flatMap((x) => (x.appareils ? x.entrees : [])).find(
                                (x) => pose?.genre === 'libre' && (pose.id === x.id || pose.id.startsWith(`${x.id}:`)),
                              );
                              if (l) poserAppareil(l, v);
                            }}
                          >
                            {nom}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className={`tiroir-raccorder${ouverts.has(g.nom) ? ' ouvert' : ''}`}>
                      {/* Tiroirs (sa demande du 2/12/2026 : tout était dans le même paquet). */}
                      <button
                        type="button"
                        className="tiroir-raccorder-titre"
                        aria-expanded={ouverts.has(g.nom)}
                        onClick={() => basculerTiroir(g.nom)}
                      >
                        <ChevronRight size={16} className="tiroir-raccorder-fleche" />
                        <span>{t(g.nom)}</span>
                        <small>{g.entrees.length + (g.nom === 'Interrupteurs' ? ENSEMBLES_RACCORDER.length : 0)}</small>
                      </button>
                      {ouverts.has(g.nom) && (
                        <Fragment>
                          {g.nom === 'Prises' && <ComposerPrise prendre={() => prendreDansTiroir(g.nom)} />}
                          <ul className="palette-elements palette-outils-plan" aria-label={t(g.nom)}>
                            {g.entrees.map((l) => (
                              <li key={l.id}>
                                <button
                                  type="button"
                                  className={
                                    pose?.genre === 'libre' && (pose.id === l.id || pose.id.startsWith(`${l.id}:`)) ? 'choisi' : undefined
                                  }
                                  onClick={() => {
                                    prendreDansTiroir(g.nom);
                                    if (g.appareils) poserAppareil(l, raccord);
                                    else
                                      choisirPose({
                                        genre: 'libre',
                                        id: l.id,
                                        type: l.type,
                                        proprietes: l.proprietes && traduireProprietes({ ...l.proprietes }),
                                      });
                                  }}
                                >
                                  <span
                                    className="palette-apercu"
                                    dangerouslySetInnerHTML={{ __html: iconeNoeud(exemplesLibres.get(l.id)!) }}
                                  />
                                  {t(l.nom)}
                                </button>
                              </li>
                            ))}
                          </ul>
                          {g.nom === 'Interrupteurs' && (
                            // Un seul choix, puis un clic par symbole : va-et-vient, permutateurs et lampe (20/11/2026).
                            <ul className="palette-elements palette-outils-plan" aria-label={t('Commandes complètes')}>
                              {ENSEMBLES_RACCORDER.map((x) => (
                                <li key={x.id}>
                                  <button
                                    type="button"
                                    className={pose?.genre === 'libre' && pose.ensemble?.id === x.id ? 'choisi' : undefined}
                                    title={t('Un clic sur le plan pour chaque symbole ; à attribuer ensuite, quand vous voulez.')}
                                    onClick={() => {
                                      prendreDansTiroir(g.nom);
                                      const ensemble = { id: x.id, etape: 0, cle: nouvelId(), poses: [] };
                                      const s = symboleEtape(ensemble);
                                      if (s) choisirPose({ genre: 'libre', id: `ensemble:${x.id}:0:${ensemble.cle}`, ...s, ensemble });
                                    }}
                                  >
                                    <span
                                      className="palette-apercu"
                                      dangerouslySetInnerHTML={{ __html: iconeNoeud(exemplesLibres.get(`ensemble:${x.id}`)!) }}
                                    />
                                    {t(x.nom)}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </Fragment>
                      )}
                    </div>
                  </Fragment>
                ))}
              </>
            )}
            {categorie === 'libres' && (
              <>
                <p className="palette-note">{t('Posés sur le plan seulement, sans lien avec le schéma.')}</p>
                {GROUPES_LIBRES.map((g) => {
                  // Clé à part : un tiroir « Divers » des symboles libres n'ouvre pas celui de « À raccorder ».
                  const cle = `libres:${g.nom}`;
                  return (
                    <div key={cle} className={`tiroir-raccorder${ouverts.has(cle) ? ' ouvert' : ''}`}>
                      <button
                        type="button"
                        className="tiroir-raccorder-titre"
                        aria-expanded={ouverts.has(cle)}
                        onClick={() => basculerTiroir(cle)}
                      >
                        <ChevronRight size={16} className="tiroir-raccorder-fleche" />
                        <span>{t(g.nom)}</span>
                        <small>{g.entrees.length}</small>
                      </button>
                      {ouverts.has(cle) && (
                        <ul className="palette-elements palette-outils-plan" aria-label={t(g.nom)}>
                          {g.entrees.map((l) => boutonLibre(l, cle))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </>
            )}
            {circuitAffiche && (
              <>
                <p className="palette-note">
                  {t('{circuit} : choisissez un symbole, puis cliquez sur le plan.', { circuit: titreCircuit(circuitAffiche) })}
                </p>
                <ul className="palette-elements palette-outils-plan">
                  {circuitAffiche.elements.map((p) => {
                    const r = restant(p, etat);
                    const repere = `${p.circuit}${p.numero ?? ''}`;
                    return (
                      <li key={p.noeud.id}>
                        <button
                          type="button"
                          className={pose?.genre === 'schema' && pose.noeudId === p.noeud.id ? 'choisi' : undefined}
                          disabled={r <= 0}
                          title={r <= 0 ? t('Déjà placé') : t('Encore {r} à placer', { r })}
                          onClick={() => choisirPose({ genre: 'schema', noeudId: p.noeud.id })}
                        >
                          <span className="palette-apercu" dangerouslySetInnerHTML={{ __html: iconeNoeud(p.noeud) }} />
                          <span className="palette-symbole-plan">
                            {repere && <b>{repere}</b>}{' '}
                            {p.noeud.type === 'terre' ? t('Prise de terre (premier piquet ou boucle)') : nomPrecis(p.noeud)}
                            <small>
                              {r <= 0
                                ? t('placé')
                                : p.nombre > 1
                                  ? t('{v1} / {nombre} placés', { v1: p.nombre - r, nombre: p.nombre })
                                  : t('à placer')}
                            </small>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!circuitAffiche.lettre && (
                  <>
                    <p className="palette-note">
                      {t(
                        'Pour mesurer la terre : piquets en plus et liaisons équipotentielles, à poser autant de fois qu’il faut. Couteau de terre (sectionneur de terre) hors du coffret : posez-le à sa place, les fils de terre partent de lui ; sinon, ils partent du coffret.',
                      )}
                    </p>
                    <ul className="palette-elements palette-outils-plan">{LIBRES_TERRE.map((l) => boutonLibre(l))}</ul>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
