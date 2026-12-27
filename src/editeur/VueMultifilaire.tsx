// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Schéma multifilaire à l'écran (onglet du schéma, languette « Multifilaire ») : les mêmes feuilles qu'à
// l'impression, tirées du schéma unifilaire. On y choisit la phase d'un circuit et ce que coupe un contact,
// d'un clic sur l'inscription, ou en glissant son fil d'une barre à l'autre (PrisesPhases.tsx) ; avec « Modifier à la main », on retouche le dessin (RetouchesMultifilaire.tsx).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Pencil, Printer, Slash, Square, Type, ZoomIn, ZoomOut } from 'lucide-react';
import { construirePages, OPTIONS_PAR_DEFAUT, zoneUtile } from '../impression/pages';
import { t, tn } from '../langues';
import { modifierProprietes, trouver } from '../modele/arbre';
import { estDehors, HORS_COFFRET } from '../multifilaire/commandes';
import { CHOIX_COUPURE, CHOIX_PHASES, ecrireFils, type Fil } from '../multifilaire/conducteurs';
import { schemaMultifilaire } from '../multifilaire/feuilles';
import { avecReglages, retouchesDe } from '../multifilaire/retouches';
import { BarreBoutons, GrosBouton, Groupe } from './BarreBoutons';
import { dansUnChamp } from './champs';
import { ApercuPage } from './OngletImprimer';
import { PrisesPhases } from './PrisesPhases';
import { changerOnglet, modifierDocument, modifierSchema, useEditeur } from './etat';
import { BandeRetouches, CalqueRetouches, effacer, pousser, type Choix, type OutilNote } from './RetouchesMultifilaire';

const SEULEMENT_MULTIFILAIRE = {
  ...OPTIONS_PAR_DEFAUT,
  schema: false,
  listeCircuits: false,
  legende: false,
  plan: false,
  journal: false,
  multifilaire: true,
  multiLibre: false,
};

const reglerSansCouleurs = (coche: boolean): void =>
  modifierDocument((d) => avecReglages(d, { ...d.multifilaire, sansCouleurs: coche ? true : undefined }));

const reglerBorniers = (coche: boolean): void =>
  modifierDocument((d) => avecReglages(d, { ...d.multifilaire, borniers: coche ? true : undefined }));

interface MenuPhases {
  noeud: string;
  x: number;
  y: number;
}

const LARGEUR_MENU = 230;

function ChoixPhases({
  ouvert,
  possibles,
  actuel,
  propose,
  cle,
  hors,
  fermer,
}: {
  ouvert: MenuPhases;
  possibles: Fil[][];
  actuel: Fil[];
  propose: boolean;
  cle: string;
  /** Télérupteur, horloge… : dit hors du coffret (true), dedans (false), pas encore dit (undefined) ; null : pas de choix. */
  hors: boolean | undefined | null;
  fermer: () => void;
}) {
  const boite = useRef<HTMLDivElement>(null);
  const [haut, setHaut] = useState(ouvert.y);
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [fermer]);
  useEffect(() => {
    const h = boite.current?.offsetHeight ?? 0;
    setHaut(Math.max(8, Math.min(ouvert.y, window.innerHeight - h - 8)));
    boite.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [ouvert]);
  const noter = (p: Record<string, string | boolean | undefined>) => {
    // Une étape d'annulation par choix (des clics rapprochés ne sont pas fondus en un seul).
    modifierSchema((r) => modifierProprietes(r, ouvert.noeud, p));
    fermer();
  };
  const choisir = (valeur: string | undefined) => noter({ [cle]: valeur });
  const titre = cle === CHOIX_PHASES ? t('Phase du circuit') : possibles.length ? t('Conducteurs coupés') : t('Où est l’appareil ?');
  return (
    <div className="voile-editeur" onPointerDown={fermer}>
      <div
        ref={boite}
        onPointerDown={(e) => e.stopPropagation()}
        className="menu-rapide choix-phases"
        role="dialog"
        aria-label={titre}
        style={{ left: Math.max(8, Math.min(ouvert.x, window.innerWidth - LARGEUR_MENU - 8)), top: haut, width: LARGEUR_MENU }}
      >
        {hors !== null && (
          <>
            <h3>{t('Où est l’appareil ?')}</h3>
            <div className="choix-phases-liste">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={(hors ?? false) === v}
                  className={(hors ?? false) === v ? 'choisie' : undefined}
                  onClick={() => noter({ [HORS_COFFRET]: v })}
                >
                  {v ? t('Dehors') : t('Dans le coffret')}
                </button>
              ))}
            </div>
          </>
        )}
        {possibles.length > 0 && <h3>{titre}</h3>}
        <div className="choix-phases-liste">
          {possibles.map((p) => {
            const texte = ecrireFils(p);
            const actif = texte === ecrireFils(actuel);
            return (
              <button
                key={texte}
                type="button"
                aria-pressed={actif}
                className={actif ? 'choisie' : undefined}
                onClick={() => choisir(texte)}
              >
                {texte}
              </button>
            );
          })}
        </div>
        {propose || !possibles.length ? (
          <p className="aide">{t('Proposé par le programme : cliquez sur le bon choix pour le confirmer.')}</p>
        ) : (
          <button type="button" className="bouton" onClick={() => choisir(undefined)}>
            {t('Laisser le programme proposer')}
          </button>
        )}
      </div>
    </div>
  );
}

const ZOOMS = [0.6, 0.8, 1, 1.25, 1.6, 2, 2.5, 3];

export function VueMultifilaire({ fermer }: { fermer: () => void }) {
  const document = useEditeur((e) => e.document);
  const [menu, setMenu] = useState<MenuPhases | null>(null);
  const [zoom, setZoom] = useState(2);
  const m = useMemo(() => schemaMultifilaire(document, zoneUtile('A4')), [document]);
  const pages = useMemo(() => (m.reseau ? construirePages(document, SEULEMENT_MULTIFILAIRE) : []), [document, m.reseau]);
  const [modifie, setModifie] = useState(false);
  const [choix, setChoix] = useState<Choix | null>(null);
  const [outil, setOutil] = useState<OutilNote | null>(null);
  const retouches = retouchesDe(document);
  const modifier = (oui: boolean) => {
    setModifie(oui);
    setChoix(null);
    setOutil(null);
  };
  const posee = useCallback((id: string) => {
    setOutil(null);
    setChoix({ genre: 'ajout', cle: id });
  }, []);
  // Avant les raccourcis de l'unifilaire : ici, Suppr et les flèches ne touchent jamais au schéma d'à côté.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (dansUnChamp(e.target)) return;
      const fleche = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      const suppr = e.key === 'Delete' || e.key === 'Backspace';
      if (suppr || (fleche && (e.ctrlKey || choix))) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      if (e.key === 'Escape' && (outil || choix)) {
        setOutil(null);
        setChoix(null);
      }
      if (!modifie || !choix || e.ctrlKey || e.altKey) return;
      const pas = e.shiftKey ? 5 : 0.5;
      if (suppr && effacer(m, choix)) setChoix(choix.genre === 'ajout' ? null : choix);
      else if (fleche) pousser(m, choix, fleche[0]! * pas, fleche[1]! * pas, retouches);
    };
    window.addEventListener('keydown', surTouche, true);
    return () => window.removeEventListener('keydown', surTouche, true);
  }, [modifie, choix, outil, m, retouches]);
  const outils: [OutilNote, typeof Type, string][] = [
    ['texte', Type, t('Texte')],
    ['trait', Slash, t('Trait')],
    ['cadre', Square, t('Cadre')],
  ];
  const ouvrirPhases = useCallback((noeud: string, x: number, y: number) => setMenu({ noeud, x, y }), []);
  const passage = menu ? m.passages.get(menu.noeud) : undefined;
  const contact = !!passage && passage.choixCoupure.length > 1;
  const vise = menu ? trouver(document.schema, menu.noeud)?.noeud : undefined;
  const existe = !!vise;
  const aPlacer = !!vise && m.aPlacer.has(vise.id);
  // Appareil dit dehors : il n'est plus dessiné, donc rien à dire sur ce qu'il coupe.
  const possibles = passage ? (contact ? (aPlacer && estDehors(vise) ? [] : passage.choixCoupure) : passage.choix) : [];

  return (
    <div className="onglet-avec-barre">
      <BarreBoutons nom={t('Schéma multifilaire')} className="barre-schema">
        <Groupe>
          <GrosBouton icone={ArrowLeft} texte={t('Unifilaire')} titre={t('Revenir au schéma unifilaire')} onClick={fermer} />
        </Groupe>
        <Groupe>
          <label className="case" title={t('Bleu pour le neutre et vert-jaune pour la terre (RGIE) ; brun, noir et gris pour les phases')}>
            <input
              type="checkbox"
              checked={document.multifilaire?.sansCouleurs !== true}
              onChange={(e) => reglerSansCouleurs(!e.target.checked)}
            />
            {t('Fils en couleur')}
          </label>
          <label
            className="case"
            title={t(
              'À cocher si le coffret a des borniers : chaque fil qui en sort passe par une borne numérotée, avec le plan des bornes',
            )}
          >
            <input type="checkbox" checked={document.multifilaire?.borniers === true} onChange={(e) => reglerBorniers(e.target.checked)} />
            {t('Borniers')}
          </label>
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={Pencil}
            texte={t('Modifier à la main')}
            titre={t('Déplacer, réécrire, ajouter des notes : vos changements restent quand l’unifilaire change')}
            actif={modifie}
            desactive={!m.reseau}
            onClick={() => modifier(!modifie)}
          />
          {modifie &&
            outils.map(([quoi, icone, texte]) => (
              <GrosBouton
                key={quoi}
                icone={icone}
                texte={texte}
                actif={outil === quoi}
                onClick={() => {
                  setChoix(null);
                  setOutil(outil === quoi ? null : quoi);
                }}
              />
            ))}
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={Printer}
            texte={t('Imprimer')}
            titre={t('Aller à l’onglet Imprimer : cocher « Schéma multifilaire »')}
            onClick={() => changerOnglet('imprimer')}
          />
        </Groupe>
        <Groupe droite>
          <GrosBouton icone={ZoomOut} texte={t('Zoom arrière')} desactive={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))} />
          <GrosBouton
            icone={ZoomIn}
            texte={t('Zoom avant')}
            desactive={zoom === ZOOMS.length - 1}
            onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}
          />
        </Groupe>
      </BarreBoutons>
      {modifie && m.reseau && <BandeRetouches m={m} choix={choix} choisir={setChoix} outil={outil} retouches={retouches} />}
      <section
        className="imprimer-apercu vue-multifilaire"
        aria-label={t('Schéma multifilaire')}
        style={{ '--zoom-multifilaire': ZOOMS[zoom] } as React.CSSProperties}
        onClick={(e) => {
          if (modifie) return;
          const zone = (e.target as Element).closest?.('[data-phases]');
          if (zone) setMenu({ noeud: zone.getAttribute('data-phases')!, x: e.clientX + 8, y: e.clientY + 8 });
        }}
      >
        {m.reseau ? (
          <p className="imprimer-nombre">
            {tn(pages.length, '{n} feuille, tirée du schéma unifilaire', '{n} feuilles, tirées du schéma unifilaire')}
          </p>
        ) : (
          <p className="aide vue-multifilaire-vide">
            {t(
              'La tension du dossier (« {tension} ») ne dit pas quels conducteurs arrivent. Choisissez-la dans l’onglet Document, par exemple « 3 × 400 V + N ~ 50 Hz ».',
              { tension: document.infos.reseau.tension },
            )}
          </p>
        )}
        {pages.map((p, i) => (
          <div key={i} className="feuille-multifilaire">
            <ApercuPage page={p} immediat={i < 2} />
            {modifie && m.feuilles[i] && (
              <CalqueRetouches feuille={m.feuilles[i]} choix={choix} choisir={setChoix} outil={outil} fini={posee} retouches={retouches} />
            )}
            {!outil && !!m.feuilles[i]?.prises.length && (
              <PrisesPhases prises={m.feuilles[i].prises} avecCorps={!modifie} cliquer={ouvrirPhases} />
            )}
          </div>
        ))}
      </section>
      <footer className="barre-bas">
        <span className="aide-bas">
          {modifie
            ? t('Le dessin reste tiré de l’unifilaire : un appareil s’ajoute ou se retire là-bas. Annuler défait chaque changement.')
            : t(
                'Glissez un disjoncteur ou son fil de L1 vers L2 ou L3 pour changer sa phase, ou cliquez dessus pour choisir. Le reste vient de l’unifilaire.',
              )}
        </span>
      </footer>
      {menu && passage && existe && (
        <ChoixPhases
          ouvert={menu}
          possibles={possibles}
          actuel={contact ? passage.coupes : passage.sortie}
          propose={passage.propose}
          cle={contact || aPlacer ? CHOIX_COUPURE : CHOIX_PHASES}
          hors={aPlacer ? (vise!.proprietes[HORS_COFFRET] as boolean | undefined) : null}
          fermer={() => setMenu(null)}
        />
      )}
    </div>
  );
}
