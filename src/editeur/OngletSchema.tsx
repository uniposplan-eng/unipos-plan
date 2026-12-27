// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Schéma unifilaire » : barre de gros boutons, puis bibliothèque | zone de dessin |
// propriétés, et barre du bas.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  Maximize,
  MousePointer2,
  Move,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  ShieldCheck,
  BookPlus,
  ZoomIn,
  ZoomOut,
  ListChecks,
  Type,
} from 'lucide-react';
import { idsBranche, parcourir, trouver } from '../modele/arbre';
import { disposer, type Emplacement } from '../schema/disposition';
import { commencerDeplacement, depotSur, deplacerSelection, deplacerVers, inserer, priseDe, supprimerSelection } from './actions';
import { BarreBoutons, GrosBouton, Groupe, PetitsBoutons } from './BarreBoutons';
import { Canevas, ECHELLE_MAX, ECHELLE_MIN } from './Canevas';
import { EditeurValeur, type ValeurOuverte } from './EditeurValeur';
import { MenuRapide, type MenuOuvert } from './MenuRapide';
import { choisirOutil, lireEtat, modeDessiner, reglerAffichage, selectionner, useEditeur } from './etat';
import { Palette } from './Palette';
import { copierSelection } from './copies-favoris';
import { ouvrirFenetreSymbole } from './FenetreMonSymbole';
import { PanneauProprietes } from './PanneauProprietes';
import { TEXTE_LIBRE, nomEntree, placesDe } from './bibliotheque';
import { nomPrecis } from './description';
import { FenetreVerification, QuestionsVerification, VERIFICATION_VISIBLE } from './VerificationRgie';
import { BoutonInclureDomotique, FenetreInclureDomotique } from '../plan/InclureDomotique';

import { FenetreNouveauCoffret, OngletsCoffrets } from './Coffrets';
import { VueMultifilaire } from './VueMultifilaire';
import { FenetreAjoutGuide } from './FenetreAjoutGuide';
import { ENTREE_GUIDE } from './ajout-guide';
import type { Action } from '../schema/disposition';
import { listeCoffrets } from '../modele/coffrets';
import { t } from '../langues';
import { RGIE } from '../config/produit';
import { useALEssai } from '../config/a-l-essai';

/** Fenêtre de vérification gardée d'un passage à l'autre dans l'onglet (lien vers l'onglet RGIE et retour). */
let verificationGardee: 'non' | 'questions' | 'resultat' = 'non';

/** Vue multifilaire gardée d'un onglet à l'autre (on va imprimer, puis on revient). */
let multifilaireVu: number | null = null;

/** Schéma du dossier : l'unifilaire (où l'on dessine) ou le multifilaire qui en est tiré. */
export function OngletSchema() {
  const ouvertures = useEditeur((e) => e.ouvertures);
  // Un symbole choisi (depuis le plan, la vérification RGIE…), un outil pris ou un autre dossier ouvert :
  // c'est dans l'unifilaire que ça se passe.
  const ailleurs = useEditeur((e) => !!e.selection || !!e.outil);
  const [vu, setVu] = useState(multifilaireVu);
  const multifilaire = vu === ouvertures && !ailleurs;
  useEffect(() => {
    if (vu !== null && !multifilaire) {
      multifilaireVu = null;
      setVu(null);
    }
  }, [vu, multifilaire]);
  const voirMultifilaire = useCallback((vu: boolean) => {
    multifilaireVu = vu ? lireEtat().ouvertures : null;
    if (vu) {
      choisirOutil(null);
      selectionner(null);
    }
    setVu(multifilaireVu);
  }, []);
  if (multifilaire) return <VueMultifilaire fermer={() => voirMultifilaire(false)} />;
  return <SchemaUnifilaire voirMultifilaire={voirMultifilaire} />;
}

function SchemaUnifilaire({ voirMultifilaire }: { voirMultifilaire: (vu: boolean) => void }) {
  const avecMultifilaire = useALEssai('multifilaire');
  const racine = useEditeur((e) => e.document.schema);
  const selection = useEditeur((e) => e.selection);
  const outil = useEditeur((e) => e.outil);
  const brancheLibre = useEditeur((e) => e.brancheLibre);
  const nomsCircuits = useEditeur((e) => e.nomsCircuits);
  const ouvertures = useEditeur((e) => e.ouvertures);
  const [valeur, setValeur] = useState<ValeurOuverte | null>(null);
  const [menu, setMenu] = useState<MenuOuvert | null>(null);
  // Symbole du menu effacé (Suppr) : le menu se ferme, et « Annuler » ne le fait pas revenir.
  useEffect(() => {
    if (menu && !trouver(racine, menu.noeud)) setMenu(null);
  }, [menu, racine]);
  // Panneau des propriétés : fermé au départ (le schéma prend toute la place) ; il s'ouvre quand on
  // clique sur un symbole (pas quand on vient d'en poser un) et se referme au clic dans le vide.
  // Ses boutons permettent aussi de l'ouvrir ou de le fermer à la main.
  const [proprietes, setProprietes] = useState(false);
  useEffect(() => {
    if (!selection) setProprietes(false);
  }, [selection]);
  const basculerProprietes = useCallback(() => setProprietes((ouvert) => !ouvert), []);
  // Clic dans le vide : la bibliothèque de gauche se referme aussi (compteur suivi par la palette).
  const [fermerBibliotheque, setFermerBibliotheque] = useState(0);
  const commandes = useRef<{ ajuster: () => void; zoomer: (f: number) => void } | null>(null);

  // Le curseur de zoom suit l'échelle du schéma sans refaire tout l'onglet à chaque cran de molette.
  const echelle = useRef({ valeur: 1, suivre: null as ((e: number) => void) | null });
  const surEchelle = useCallback((e: number) => {
    echelle.current.valeur = e;
    echelle.current.suivre?.(e);
  }, []);
  const abonnerEchelle = useCallback((suivre: (e: number) => void) => {
    echelle.current.suivre = suivre;
    suivre(echelle.current.valeur);
  }, []);

  // Coffret affiché (onglets au-dessus du schéma) ; le principal si celui choisi n'existe plus.
  const coffretChoisi = useEditeur((e) => e.coffret);
  const coffrets = useMemo(() => listeCoffrets(racine), [racine]);
  const coffret = coffrets.some((c) => c.id === coffretChoisi) ? coffretChoisi : null;
  const [nouveauCoffret, setNouveauCoffret] = useState(false);
  // Ajout guidé : le point orange choisi, puis les questions.
  const [guide, setGuide] = useState<Action | null>(null);
  const disposition = useMemo(() => disposer(racine, { nomsCircuits, coffret }), [racine, nomsCircuits, coffret]);
  // Vérification RGIE seulement sur demande (bouton « Vérifier la conformité »).
  // Le bouton pose d'abord les questions (nouvelle / existante, époque), puis montre le résultat.
  // Gardée quand on change d'onglet : on revient à la vérification après avoir lu un article dans l'onglet RGIE.
  const [verification, choisirVerification] = useState<'non' | 'questions' | 'resultat'>(() => verificationGardee);
  const setVerification = useCallback((v: 'non' | 'questions' | 'resultat') => {
    verificationGardee = v;
    choisirVerification(v);
  }, []);
  const fermerVerification = useCallback(() => setVerification('non'), [setVerification]);
  const lancerVerification = useCallback(() => setVerification('resultat'), [setVerification]);

  // Pendant « Déplacer » : la branche déplacée (surlignée, et sans point orange pour s'y mettre).
  const deplacee = useMemo(() => {
    const pos = outil?.deplace ? trouver(racine, outil.deplace) : null;
    return pos ? idsBranche(pos.noeud) : new Set<string>();
  }, [racine, outil]);

  const selectionnes = useMemo(() => {
    const ids = new Set<string>();
    if (deplacee.size) return deplacee;
    if (!selection) return ids;
    const pos = trouver(racine, selection.id);
    if (!pos) return ids;
    if (selection.branche) parcourir(pos.noeud, (n) => ids.add(n.id));
    else ids.add(selection.id);
    return ids;
  }, [racine, selection, deplacee]);

  const surNoeud = (id: string) => {
    // Pendant un placement, un clic sur un symbole arrête le placement et le sélectionne.
    if (outil) {
      choisirOutil(null);
      selectionner({ id, branche: false });
      setProprietes(true);
      return;
    }
    // 1er clic : l'élément ; 2e clic sur le même : toute la branche qui suit.
    if (selection?.id === id) selectionner({ id, branche: !selection.branche });
    else selectionner({ id, branche: false });
    setProprietes(true);
  };

  const surMenu = (id: string, x: number, y: number) => {
    if (outil) choisirOutil(null);
    if (selection?.id !== id) selectionner({ id, branche: false });
    setMenu({ noeud: id, x, y });
  };

  // Clic dans le vide : arrête le placement (les points orange disparaissent) ou désélectionne.
  const surFond = () => {
    if (outil) choisirOutil(null);
    else selectionner(null);
    setProprietes(false);
    setFermerBibliotheque((n) => n + 1);
  };

  const surEmplacement = (e: Emplacement) => {
    if (outil?.guide) {
      choisirOutil(null);
      setGuide(e.action);
    } else if (outil) inserer(e.action, outil);
  };

  return (
    <div className="onglet-avec-barre">
      <BarreBoutons nom={t('Schéma')} className="barre-schema">
        <Groupe>
          <GrosBouton
            icone={Pencil}
            texte={t('Dessiner')}
            actif={!!outil && !outil.deplace && !outil.guide}
            titre={t('Placer l’élément choisi dans la bibliothèque, autant de fois que voulu — Ctrl + D')}
            onClick={modeDessiner}
          />
          <GrosBouton
            icone={MousePointer2}
            texte={t('Sélectionner')}
            actif={!outil}
            titre={t('Cliquer sur un symbole pour le modifier — Ctrl + E ou Échap')}
            onClick={() => choisirOutil(null)}
          />
          <GrosBouton
            icone={ListChecks}
            texte={t('Ajout guidé')}
            actif={!!outil?.guide}
            titre={t('Construire toute une ligne question par question : disjoncteur, câble, puis ce qu’il y a au bout')}
            onClick={() => (outil?.guide ? choisirOutil(null) : choisirOutil(ENTREE_GUIDE))}
          />
          <GrosBouton
            icone={Type}
            texte={t('Texte')}
            actif={outil?.id === TEXTE_LIBRE.id}
            titre={t('Ajouter un texte libre sur le schéma : cliquez ensuite sur un point orange')}
            onClick={() => choisirOutil(outil?.id === TEXTE_LIBRE.id ? null : TEXTE_LIBRE)}
          />
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={Eraser}
            texte={t('Effacer')}
            nom={t('Effacer {v1}', { v1: selection?.branche ? t('la branche') : t('le symbole') })}
            titre={t('Effacer {v1} — touche Suppr', {
              v1: selection?.branche ? t('la branche sélectionnée') : t('le symbole sélectionné'),
            })}
            desactive={!selection}
            onClick={supprimerSelection}
          />
          <GrosBouton
            icone={Copy}
            texte={t('Copier')}
            titre={t('Copier le symbole sélectionné (2e clic : toute sa branche) dans « Symboles copiés » — Ctrl + C')}
            desactive={!selection}
            onClick={copierSelection}
          />
          <GrosBouton
            icone={Move}
            texte={t('Déplacer')}
            actif={!!outil?.deplace}
            titre={t('Déplacer l’élément sélectionné et tout ce qui le suit — Ctrl + X')}
            desactive={!selection && !outil?.deplace}
            onClick={commencerDeplacement}
          />
          <GrosBouton
            icone={BookPlus}
            texte={t('Ranger')}
            titre={t(
              'Ajouter le symbole sélectionné à la bibliothèque, dans le dossier de votre choix (2e clic : avec tout ce qui le suit)',
            )}
            desactive={!selection}
            onClick={() => ouvrirFenetreSymbole({ genre: 'ajouter' })}
          />
          <PetitsBoutons>
            <button
              type="button"
              className="icone"
              aria-label={t('Monter')}
              title={t('Mettre avant l’élément précédent — Ctrl + ←')}
              disabled={!selection}
              onClick={() => deplacerSelection(-1)}
            >
              <ChevronUp size={16} />
            </button>
            <button
              type="button"
              className="icone"
              aria-label={t('Descendre')}
              title={t('Mettre après l’élément suivant — Ctrl + →')}
              disabled={!selection}
              onClick={() => deplacerSelection(1)}
            >
              <ChevronDown size={16} />
            </button>
          </PetitsBoutons>
        </Groupe>
        <Groupe>
          <label className="case" title={t('Montrer aussi les points orange pour commencer une 2e branche')}>
            <input type="checkbox" checked={brancheLibre} onChange={(e) => reglerAffichage({ brancheLibre: e.target.checked })} />
            {t('Dessiner librement')}
          </label>
        </Groupe>
        <Groupe>
          <BoutonInclureDomotique />
        </Groupe>
        {VERIFICATION_VISIBLE && (
          <Groupe>
            <GrosBouton
              icone={ShieldCheck}
              texte={t('Vérifier la conformité')}
              titre={t('Vérifier le schéma selon le RGIE (Livre 1, version {version})', { version: RGIE.version })}
              actif={verification !== 'non'}
              onClick={() => setVerification(verification === 'non' ? 'questions' : 'non')}
            />
          </Groupe>
        )}
        <Groupe droite>
          <GrosBouton
            icone={Maximize}
            texte={t('Tout voir')}
            titre={t('Voir tout le schéma')}
            onClick={() => commandes.current?.ajuster()}
          />
          <ZoomCurseur abonner={abonnerEchelle} zoomer={(f) => commandes.current?.zoomer(f)} />
        </Groupe>
      </BarreBoutons>
      <div className="onglet-schema">
        <Palette outil={outil} choisir={choisirOutil} fermer={fermerBibliotheque} />
        <section className="zone-schema">
          <OngletsCoffrets
            coffrets={coffrets}
            actif={coffret}
            ajouter={() => setNouveauCoffret(true)}
            multifilaire={avecMultifilaire ? () => voirMultifilaire(true) : undefined}
          />
          <Canevas
            disposition={disposition}
            selectionnes={selectionnes}
            placesOutil={outil ? placesDe(outil) : null}
            outilCompose={!!outil?.guide || !!outil?.modele.enfants?.length}
            exclus={deplacee}
            nomDe={(id) => {
              const pos = trouver(racine, id);
              return pos ? nomPrecis(pos.noeud) : '';
            }}
            brancheLibre={brancheLibre}
            cleCadrage={`${ouvertures}/${coffret}`}
            surNoeud={surNoeud}
            surEmplacement={surEmplacement}
            surValeur={(noeud, cle, x, y) => setValeur({ noeud, cle, x, y })}
            surFond={surFond}
            surMenu={surMenu}
            surEchelle={surEchelle}
            glissement={{
              prendre: (id) => priseDe(racine, id),
              surSymbole: (id, sous, points) => depotSur(racine, id, sous, points),
              deposer: (id, e) => {
                if (deplacerVers(id, e.action)) selectionner({ id, branche: true });
              },
            }}
            commandes={(c) => {
              commandes.current = c;
            }}
          />
          <FenetreInclureDomotique />
        </section>
        {proprietes ? (
          <div className="proprietes-cadre">
            <button
              type="button"
              className="icone proprietes-fermer"
              aria-label={t('Fermer les propriétés')}
              title={t('Fermer les propriétés')}
              onClick={basculerProprietes}
            >
              <PanelRightClose size={18} />
            </button>
            <PanneauProprietes racine={racine} selection={selection} reperes={disposition.reperes} outil={outil} />
          </div>
        ) : (
          <nav className="proprietes-rail">
            <button
              type="button"
              className="icone"
              aria-label={t('Ouvrir les propriétés')}
              title={t('Ouvrir les propriétés')}
              onClick={basculerProprietes}
            >
              <PanelRightOpen size={18} />
            </button>
          </nav>
        )}
      </div>
      <footer className="barre-bas">
        {outil?.guide ? (
          <span className="mode-dessin">{t('Ajout guidé : cliquez sur le point orange où la ligne commence (Échap pour arrêter)')}</span>
        ) : outil ? (
          <span
            className="mode-dessin"
            title={t(
              outil.deplace ? 'Déplacer « {nom} » : cliquez sur un point orange' : 'Placer « {nom} » : cliquez sur un point orange',
              { nom: nomEntree(outil) },
            )}
          >
            {t(
              outil.deplace
                ? 'Déplacer « {nom} » : cliquez sur un point orange (Échap pour arrêter)'
                : 'Placer « {nom} » : cliquez sur un point orange (Échap pour arrêter)',
              { nom: nomEntree(outil) },
            )}
          </span>
        ) : (
          <span className="aide-bas">
            {selection
              ? t('Cliquez sur une valeur du schéma pour la changer ; clic droit ou appui long sur un symbole pour les réglages rapides.')
              : t('Choisissez un élément dans la bibliothèque, puis cliquez sur un point orange du schéma.')}
          </span>
        )}
        <label className="case">
          <input type="checkbox" checked={nomsCircuits} onChange={(e) => reglerAffichage({ nomsCircuits: e.target.checked })} />
          {t('Nom du circuit sur schéma')}
        </label>
      </footer>
      {verification === 'questions' && <QuestionsVerification lancer={lancerVerification} fermer={fermerVerification} />}
      {verification === 'resultat' && <FenetreVerification racine={racine} fermer={fermerVerification} />}
      {guide && <FenetreAjoutGuide action={guide} fermer={() => setGuide(null)} />}
      {nouveauCoffret && <FenetreNouveauCoffret racine={racine} fermer={() => setNouveauCoffret(false)} />}
      {menu && <MenuRapide key={menu.noeud} ouvert={menu} racine={racine} fermer={() => setMenu(null)} />}
      {valeur && <EditeurValeur key={`${valeur.noeud}.${valeur.cle}`} ouverte={valeur} racine={racine} fermer={() => setValeur(null)} />}
    </div>
  );
}

/** Loupe −, curseur de zoom, loupe + (le curseur suit aussi la molette). */
export function ZoomCurseur({
  abonner,
  zoomer,
  min = ECHELLE_MIN,
  max = ECHELLE_MAX,
}: {
  abonner: (suivre: (echelle: number) => void) => void;
  zoomer: (facteur: number) => void;
  min?: number;
  max?: number;
}) {
  const etendue = Math.log(max / min);
  const [echelle, setEchelle] = useState(1);
  useEffect(() => abonner(setEchelle), [abonner]);
  const position = Math.round((100 * Math.log(echelle / min)) / etendue);
  return (
    <div className="zoom">
      <button type="button" className="icone" aria-label={t('Zoom arrière')} title={t('Zoom arrière')} onClick={() => zoomer(1 / 1.25)}>
        <ZoomOut size={18} />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={position}
        aria-label={t('Zoom')}
        title={t('Zoom (ou molette de la souris)')}
        onChange={(e) => zoomer((min * Math.exp((Number(e.target.value) / 100) * etendue)) / echelle)}
      />
      <button type="button" className="icone" aria-label={t('Zoom avant')} title={t('Zoom avant')} onClick={() => zoomer(1.25)}>
        <ZoomIn size={18} />
      </button>
    </div>
  );
}
