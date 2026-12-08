// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Domotique sur le plan (essai demandé par l'utilisateur le 22/11/2026) :
// - on choisit un bouton posé (« Choisir ce qu’il commande »), puis une bande demande « Ce bouton
//   commande quoi ? Touchez la ou les lampes » ; chaque toucher coche ou décoche une lampe ;
//   on pose d'abord autant de symboles qu'on veut, sans être interrompu ;
// - une petite fenêtre flottante montre le schéma unifilaire de la domotique, qui change à chaque
//   pose et à chaque liaison ;
// - en tenant une lampe, une bande demande sur quel disjoncteur de lampes elle va (ou hors domotique).

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, MousePointerClick, X } from 'lucide-react';
import { afficherMessage, useEditeur } from '../editeur/etat';
import { commandesDe, commandesDuPoint, noeudDuDossier } from '../editeur/commande-domotique';
import {
  choisirCibleLampes,
  choisisDomotique,
  commencerLiaison,
  finirLiaison,
  HORS_DOMOTIQUE,
  relierChoisisDomotique,
  relierDomotique,
  selectionnerPlan,
  sortieDomotiquePossible,
  useEtatPlan,
} from './etat-plan';
import { domotiqueDuSchema } from './raccorder';
import { domotiqueDuPlan, enAttenteDomotique } from './domotique-plan';
import { adressesDe } from '../schema/disposition';
import { trouver } from '../modele/arbre';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { ApercuDomotique } from './ApercuDomotique';
import { LettresDuSchema } from './LettresDomotique';
import { t, tn } from '../langues';

/** Disjoncteurs des lampes de la domotique déjà dans le schéma (vide : pas de domotique). */
function useLampesDuSchema() {
  const schema = useEditeur((e) => e.document.schema);
  return useMemo(() => domotiqueDuSchema(schema).sorties, [schema]);
}

/** En tenant une lampe : sur quel disjoncteur de la domotique elle va, ou hors domotique. */
export function BandeCibleDomotique() {
  const pose = useEtatPlan((e) => e.pose);
  const cible = useEtatPlan((e) => e.cibleLampes);
  const circuits = useLampesDuSchema();
  const prevue = useEditeur((e) => e.document.plan.domotique);
  if ((!circuits.length && !prevue) || pose?.genre !== 'libre' || pose.ensemble) return null;
  if (!prevue && !domotiqueDuPlan.visible) return null;
  const n = { id: '', type: pose.type, proprietes: pose.proprietes ?? {}, enfants: [] } as Noeud;
  if (!sortieDomotiquePossible(n) || n.proprietes.aRaccorder !== true) return null;
  // En préparation (pas encore de lettre, 26/11/2026) : « Lampes 1 », « Lampes 2 »… ou « Domotique ».
  if (prevue) {
    const nombre = prevue.boutons === 'alimentation' || prevue.alimentation === 'un' ? 1 : prevue.circuitsLampes;
    const k = cible === HORS_DOMOTIQUE ? 0 : Math.min(Math.max(1, Number(cible) || 1), nombre);
    return (
      <div className="bande-liaison" role="group" aria-label={t('Disjoncteur des lampes de la domotique')}>
        <span>
          <strong>{t('Domotique :')}</strong> {t('les lampes posées vont')}
        </span>
        {Array.from({ length: nombre }, (_, i) => (
          <button
            key={i}
            type="button"
            className={`bouton${k === i + 1 ? ' bouton-principal' : ''}`}
            aria-pressed={k === i + 1}
            onClick={() => choisirCibleLampes(String(i + 1))}
          >
            {nombre > 1 ? t('Lampes {n}', { n: i + 1 }) : t('Dans la domotique')}
          </button>
        ))}
        <button
          type="button"
          className={`bouton${k === 0 ? ' bouton-principal' : ''}`}
          aria-pressed={k === 0}
          onClick={() => choisirCibleLampes(HORS_DOMOTIQUE)}
        >
          {t('Hors domotique')}
        </button>
      </div>
    );
  }
  const actif = cible === HORS_DOMOTIQUE ? HORS_DOMOTIQUE : (circuits.find((c) => c.protectionId === cible) ?? circuits[0]!).protectionId;
  return (
    <div className="bande-liaison" role="group" aria-label={t('Disjoncteur des lampes de la domotique')}>
      <span>
        <strong>{t('Domotique :')}</strong> {t('les lampes posées vont sur le disjoncteur')}
      </span>
      {circuits.map((c) => (
        <button
          key={c.protectionId}
          type="button"
          className={`bouton${actif === c.protectionId ? ' bouton-principal' : ''}`}
          aria-pressed={actif === c.protectionId}
          onClick={() => choisirCibleLampes(c.protectionId)}
        >
          {c.lettre}
        </button>
      ))}
      <button
        type="button"
        className={`bouton${actif === HORS_DOMOTIQUE ? ' bouton-principal' : ''}`}
        aria-pressed={actif === HORS_DOMOTIQUE}
        onClick={() => choisirCibleLampes(HORS_DOMOTIQUE)}
      >
        {t('Hors domotique')}
      </button>
    </div>
  );
}

/** Point qui fait partie de la domotique : en attente sur le plan, relié, ou derrière une sortie du schéma. */
function pointDeLaDomotique(d: DocumentUnipos, id: string): boolean {
  const n = noeudDuDossier(d, id);
  if (!n) return false;
  if (enAttenteDomotique(n) || adressesDe(n).length) return true;
  const sorties = new Set(domotiqueDuSchema(d.schema).sorties.map((c) => c.protectionId));
  return !!trouver(d.schema, id)?.ancetres.some((a) => sorties.has(a.id));
}

/**
 * Boutons et points de la domotique choisis sur le plan, hors pose et hors liaison (sa demande du
 * 3/12/2026 : un bouton, plusieurs boutons, bouton et lampe ensemble, ou une lampe seule).
 */
function useChoisis(): { commandes: string[]; points: string[] } | null {
  const selection = useEtatPlan((e) => e.selection);
  const liaison = useEtatPlan((e) => e.liaison);
  const pose = useEtatPlan((e) => e.pose);
  const document = useEditeur((e) => e.document);
  return useMemo(() => {
    if (liaison || pose || selection.length < 1) return null;
    const c = choisisDomotique();
    // Sans bouton, seulement des points de la domotique (pas une lampe ordinaire choisie pour la déplacer).
    if (!c.commandes.length) c.points = c.points.filter((id) => pointDeLaDomotique(document, id));
    return c.commandes.length || c.points.length ? c : null;
  }, [selection, liaison, pose, document]);
}

export function BandeLiaison() {
  const liaison = useEtatPlan((e) => e.liaison);
  const document = useEditeur((e) => e.document);
  const choisis = useChoisis();
  const circuits = useLampesDuSchema();
  // Ce qui était choisi juste avant (bouton, puis lampe d'un simple clic, sans « Plusieurs ») : on
  // propose de les relier d'un clic (sa demande du 3/12/2026 : sans désélectionner ni recommencer).
  const dernier = useRef<{ commandes: string[]; points: string[] } | null>(null);
  const [avant, setAvant] = useState<{ commandes: string[]; points: string[] } | null>(null);
  useEffect(() => {
    if (!choisis) return;
    setAvant(dernier.current);
    dernier.current = choisis;
  }, [choisis]);
  useEffect(() => {
    if (!liaison) return;
    // Avant Échap du plan (qui lâcherait le symbole qu'on avait en main avant la liaison).
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      finirLiaison();
    };
    addEventListener('keydown', touche, true);
    return () => removeEventListener('keydown', touche, true);
  }, [liaison]);
  if (!liaison && choisis && (circuits.length || document.plan.domotique)) {
    const { commandes, points } = choisis;
    const unBouton = commandes.length === 1;
    // Un bouton choisi juste avant une lampe (ou l'inverse) : « Relier au bouton choisi juste avant ».
    const existe = (id: string) => !!noeudDuDossier(document, id);
    const avecAvant =
      avant && !(commandes.length && points.length)
        ? commandes.length && !avant.commandes.length && avant.points.length && avant.points.every(existe)
          ? { commandes, points: avant.points }
          : points.length && !avant.points.length && avant.commandes.length && avant.commandes.every(existe)
            ? { commandes: avant.commandes, points }
            : null
        : null;
    const dejaAvant = !!avecAvant && avecAvant.commandes.every((c) => avecAvant.points.every((p) => commandesDe(document, c).includes(p)));
    const relierAvant = avecAvant && !dejaAvant && (
      <button
        type="button"
        className="bouton bouton-principal"
        onClick={() => {
          if (relierDomotique(avecAvant.commandes, avecAvant.points))
            afficherMessage(
              avecAvant.commandes.length === 1
                ? tn(avecAvant.points.length, 'Le bouton commande ce point.', 'Le bouton commande ces {n} points.')
                : tn(avecAvant.points.length, 'Les boutons commandent ce point.', 'Les boutons commandent ces {n} points.'),
            );
        }}
      >
        {commandes.length
          ? tn(avecAvant.points.length, 'Relier au point choisi juste avant', 'Relier aux {n} points choisis juste avant')
          : tn(avecAvant.commandes.length, 'Relier au bouton choisi juste avant', 'Relier aux {n} boutons choisis juste avant')}
      </button>
    );
    const choisirCeQuIls = commandes.length > 0 && (
      <button
        type="button"
        className={`bouton${points.length || relierAvant ? '' : ' bouton-principal'}`}
        onClick={() => commencerLiaison(commandes)}
      >
        {unBouton ? t('Choisir ce qu’il commande') : t('Choisir ce qu’ils commandent')}
      </button>
    );
    // Fermer la bande (sa remarque du 5/12/2026 au soir : sur son plan, ni clic gauche ni clic droit ne
    // la faisaient partir) : la sélection est vidée.
    const fermer = (
      <button type="button" className="bouton" onClick={() => selectionnerPlan([])}>
        <X size={16} aria-hidden="true" /> {t('Fermer')}
      </button>
    );
    // Bouton et lampe choisis ensemble : les relier d'un clic.
    if (commandes.length && points.length) {
      const deja = commandes.every((c) => points.every((p) => commandesDe(document, c).includes(p)));
      return (
        <div className="bande-liaison" role="status">
          <MousePointerClick size={18} aria-hidden="true" />
          <span>
            <strong>{t('Boutons choisis : {b}. Points choisis : {p}.', { b: commandes.length, p: points.length })}</strong>{' '}
            {deja && <em>{t('Ils sont déjà reliés.')}</em>}
          </span>
          {!deja && (
            <button
              type="button"
              className="bouton bouton-principal"
              title={t('Les boutons choisis commandent les points choisis')}
              onClick={() => {
                if (relierChoisisDomotique())
                  afficherMessage(
                    unBouton
                      ? tn(points.length, 'Le bouton commande ce point.', 'Le bouton commande ces {n} points.')
                      : tn(points.length, 'Les boutons commandent ce point.', 'Les boutons commandent ces {n} points.'),
                  );
              }}
            >
              {t('Relier ensemble')}
            </button>
          )}
          {choisirCeQuIls}
          {fermer}
        </div>
      );
    }
    if (commandes.length) {
      const n = unBouton ? commandesDe(document, commandes[0]!).length : 0;
      return (
        <div className="bande-liaison" role="status">
          <MousePointerClick size={18} aria-hidden="true" />
          <span>
            <strong>{unBouton ? t('Bouton choisi.') : t('{n} boutons choisis.', { n: commandes.length })}</strong>{' '}
            {unBouton && <em>{n ? tn(n, 'Il commande {n} point.', 'Il commande {n} points.') : t('Il ne commande encore rien.')}</em>}
          </span>
          {relierAvant}
          {choisirCeQuIls}
          {fermer}
        </div>
      );
    }
    // Une lampe d'abord : choisir les boutons qui la commandent.
    const n = points.length === 1 ? commandesDuPoint(document, points[0]!).length : 0;
    return (
      <div className="bande-liaison" role="status">
        <MousePointerClick size={18} aria-hidden="true" />
        <span>
          <strong>{points.length === 1 ? t('Point choisi.') : t('{n} points choisis.', { n: points.length })}</strong>{' '}
          {points.length === 1 && (
            <em>{n ? tn(n, 'Commandé par {n} bouton.', 'Commandé par {n} boutons.') : t('Aucun bouton ne le commande encore.')}</em>
          )}
        </span>
        {relierAvant}
        <button
          type="button"
          className={`bouton${relierAvant ? '' : ' bouton-principal'}`}
          onClick={() => commencerLiaison(points, 'point')}
        >
          {points.length === 1 ? t('Choisir les boutons qui le commandent') : t('Choisir les boutons qui les commandent')}
        </button>
        {fermer}
      </div>
    );
  }
  if (!liaison) return null;
  if (liaison.sens === 'point') {
    const n = liaison.ids.length === 1 ? commandesDuPoint(document, liaison.ids[0]!).length : 0;
    return (
      <div className="bande-liaison" role="status">
        <MousePointerClick size={18} aria-hidden="true" />
        <span>
          <strong>
            {liaison.ids.length === 1
              ? t('Quels boutons commandent ce point ?')
              : t('Quels boutons commandent ces {n} points ?', { n: liaison.ids.length })}
          </strong>{' '}
          {t('Touchez sur le plan le ou les boutons (touchez-le encore pour le retirer).')}{' '}
          {liaison.ids.length === 1 && (
            <em>{n ? tn(n, 'Commandé par {n} bouton.', 'Commandé par {n} boutons.') : t('Aucun bouton ne le commande encore.')}</em>
          )}
        </span>
        <button type="button" className="bouton bouton-principal" onClick={finirLiaison}>
          {t('Terminé')}
        </button>
      </div>
    );
  }
  const seul = liaison.ids.length === 1;
  // Plusieurs boutons : les points que tous commandent.
  const ensemble = liaison.ids.map((c) => commandesDe(document, c)).reduce((a, b) => a.filter((x) => b.includes(x)));
  const n = ensemble.length;
  return (
    <div className="bande-liaison" role="status">
      <MousePointerClick size={18} aria-hidden="true" />
      <span>
        <strong>{seul ? t('Ce bouton commande quoi ?') : t('Ces {n} boutons commandent quoi ?', { n: liaison.ids.length })}</strong>{' '}
        {seul
          ? t('Touchez sur le plan la ou les lampes qu’il commande (touchez-la encore pour la retirer).')
          : t('Touchez sur le plan la ou les lampes qu’ils commandent tous (touchez-la encore pour la retirer).')}{' '}
        <em>
          {seul
            ? n
              ? tn(n, 'Il commande {n} point.', 'Il commande {n} points.')
              : t('Il ne commande encore rien.')
            : n
              ? tn(n, 'Ensemble, ils commandent {n} point.', 'Ensemble, ils commandent {n} points.')
              : t('Ils ne commandent encore rien ensemble.')}
        </em>
      </span>
      <button type="button" className="bouton bouton-principal" onClick={finirLiaison}>
        {t('Terminé')}
      </button>
    </div>
  );
}

export function SchemaFlottantDomotique({ dansCote = false }: { dansCote?: boolean }) {
  const document = useEditeur((e) => e.document);
  const circuits = useLampesDuSchema();
  const [ouvert, setOuvert] = useState(true);
  // Glissée par son titre, pour ne pas cacher la partie du plan où l'on travaille.
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  const glisse = useRef<{ dx: number; dy: number } | null>(null);
  const boite = useRef<HTMLElement>(null);
  // Côte à côte : le schéma est déjà à côté du plan, la petite fenêtre ferait double (23/11/2026).
  const coteACote = useEtatPlan((e) => e.coteACote);
  // En préparation, la domotique n'est pas encore dans le schéma d'à côté : la petite fenêtre la montre,
  // posée sur le schéma d'à côté (dansCote) pour ne pas cacher le plan où l'on pose et relie.
  if ((coteACote && !document.plan.domotique) || (!document.plan.domotique && !circuits.length)) return null;
  if (coteACote !== dansCote) return null;
  return (
    <aside
      ref={boite}
      className={`schema-flottant-domotique${ouvert ? '' : ' replie'}`}
      aria-label={t('Schéma de la domotique')}
      style={place ? { left: place.x, top: place.y, right: 'auto', bottom: 'auto' } : undefined}
    >
      <header
        title={t('Glisser pour déplacer')}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          const r = boite.current?.getBoundingClientRect();
          const parent = boite.current?.offsetParent?.getBoundingClientRect();
          if (!r || !parent) return;
          glisse.current = { dx: e.clientX - r.left + parent.left, dy: e.clientY - r.top + parent.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = glisse.current;
          if (g) setPlace({ x: Math.max(0, e.clientX - g.dx), y: Math.max(0, e.clientY - g.dy) });
        }}
        onPointerUp={() => (glisse.current = null)}
      >
        <strong>{t('Schéma de la domotique')}</strong>
        <button
          type="button"
          className="icone"
          aria-label={ouvert ? t('Réduire') : t('Agrandir')}
          title={ouvert ? t('Réduire') : t('Agrandir')}
          onClick={() => setOuvert(!ouvert)}
        >
          {ouvert ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </header>
      {ouvert && <ApercuDomotique doc={document} titre="" schema={!document.plan.domotique} sansLettres={!!document.plan.domotique} />}
      {ouvert && !document.plan.domotique && <LettresDuSchema />}
    </aside>
  );
}
