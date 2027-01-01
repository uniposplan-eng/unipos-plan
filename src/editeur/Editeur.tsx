// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre principale : ligne d'onglets (avec Annuler / Rétablir à droite), contenu de l'onglet,
// raccourcis clavier. Chaque onglet a sa propre barre de gros boutons.

import { BulleNom } from './BulleNom';
import { BandeauMiseAJour } from './BandeauMiseAJour';
import { useEffect, useRef } from 'react';
import { Redo2, Undo2, X } from 'lucide-react';
import { NOM_PRODUIT } from '../config/produit';
import { commencerDeplacement, deplacerSelection, supprimerSelection } from './actions';
import { copierSelection } from './copies-favoris';
import { FenetreMonSymbole } from './FenetreMonSymbole';
import { oublierReprise, proposerReprise, repondreReprise, useReprisesProposees, type RepriseProposee } from './sauvegardes';
import {
  afficherMessage,
  annuler,
  changerOnglet,
  choisirOutil,
  effacerMessage,
  fermerExemple,
  lireEtat,
  travailNonEnregistre,
  modeDessiner,
  retablir,
  selectionner,
  useEditeur,
  type Onglet,
} from './etat';
import { demander, enregistrer, enTauri, messageOuverture, ouvrir, ouvrirContenu, ouvrirFichierRecu } from './commandes-fichier';
import { empreinteDe, type FichierLu } from './fichiers';
import { OngletDocument } from './OngletDocument';
import { OngletSchema } from './OngletSchema';
import { OngletPlan } from './OngletPlan';
import { OngletMultifilaire } from './multi/OngletMultifilaire';
import { aLEssai, useALEssai } from '../config/a-l-essai';
import { OngletImprimer } from './OngletImprimer';
import { OngletMateriel } from './OngletMateriel';
import { FenetreConfiguration } from './FenetreConfiguration';
import { OngletExtra } from './OngletExtra';
import { OngletRgie } from './OngletRgie';
import { OngletPersonnalisation } from './OngletPersonnalisation';
import { t, tx } from '../langues';
import { dansUnChamp } from './champs';

const ONGLETS: { id: Onglet | null; nom: string; touche?: string; etape?: string }[] = [
  { id: 'document', nom: 'Document', touche: '1' },
  { id: 'schema', nom: 'Schéma unifilaire', touche: '2' },
  // À l'essai chez l'auteur seulement (src/config/a-l-essai.ts).
  { id: 'multifilaire', nom: 'Schéma multifilaire', touche: '9' },
  { id: 'plan', nom: 'Plan de position', touche: '3' },
  { id: 'materiel', nom: 'Matériel', touche: '4' },
  { id: 'imprimer', nom: 'Imprimer', touche: '5' },
  { id: 'extra', nom: 'Extra', touche: '6' },
  // Livre 1 du RGIE à lire (demande de l'auteur du 13/12/2026).
  { id: 'rgie', nom: 'RGIE', touche: '7' },
  // Tout ce que le matériel met d'office, modifiable (point 17 de l'auteur du 15/12/2026).
  { id: 'personnalisation', nom: 'Personnalisation', touche: '8' },
];

/** Ctrl + chiffre : onglet (mêmes chiffres que Trikker ; 4 : Matériel, depuis le 10/12/2026). */
const ONGLETS_CLAVIER: Partial<Record<string, Onglet>> = {
  '1': 'document',
  '2': 'schema',
  '3': 'plan',
  '4': 'materiel',
  '5': 'imprimer',
  '6': 'extra',
  '7': 'rgie',
  '8': 'personnalisation',
  '9': 'multifilaire',
};

function useRaccourcis(): void {
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      // Sans nom de touche (appui envoyé par Android, le remplissage automatique…) : rien, au lieu d’une erreur (singe du 16/11/2026).
      const touche = (e.key ?? '').toLowerCase();
      if (ctrl && touche === 's') {
        e.preventDefault();
        if (!e.repeat) void enregistrer(e.shiftKey);
        return;
      }
      if (ctrl && touche === 'o') {
        e.preventDefault();
        void ouvrir();
        return;
      }
      // Chiffre lu par la place de la touche (e.code) : sur un clavier AZERTY, Ctrl + « 1 » sans
      // Maj donne e.key « & », « é »… (essai Linux du 8/11/2026, vrai aussi sous Windows).
      const chiffre = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
      const ongletClavier = ctrl && chiffre ? ONGLETS_CLAVIER[chiffre] : undefined;
      if (ongletClavier && (ongletClavier !== 'multifilaire' || aLEssai('multifilaire'))) {
        e.preventDefault();
        changerOnglet(ongletClavier);
        return;
      }
      if (ctrl && touche === 'p') {
        e.preventDefault();
        changerOnglet('imprimer');
        return;
      }
      // Modes du schéma : Dessiner (Ctrl+D) et Sélectionner (Ctrl+E).
      if (ctrl && (touche === 'd' || touche === 'e') && lireEtat().onglet === 'schema') {
        e.preventDefault();
        if (touche === 'd') modeDessiner();
        else choisirOutil(null);
        return;
      }
      // Échap arrête toujours un placement, même depuis un champ (le texte saisi est gardé).
      if (e.key === 'Escape' && lireEtat().outil) {
        choisirOutil(null);
        selectionner(null);
        return;
      }
      if (dansUnChamp(e.target)) return;
      if (ctrl && touche === 'z' && !e.shiftKey) {
        e.preventDefault();
        annuler();
      } else if (ctrl && (touche === 'y' || (touche === 'z' && e.shiftKey))) {
        e.preventDefault();
        retablir();
      } else if (e.key === 'Escape') {
        choisirOutil(null);
        selectionner(null);
      } else if (ctrl && touche === 'c' && lireEtat().onglet === 'schema' && lireEtat().selection) {
        e.preventDefault();
        copierSelection();
      } else if (ctrl && touche === 'x' && lireEtat().onglet === 'schema') {
        e.preventDefault();
        commencerDeplacement();
      } else if (lireEtat().onglet === 'schema' && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        supprimerSelection();
      } else if (lireEtat().onglet !== 'schema') {
        return;
      } else if (ctrl && (e.key === 'ArrowLeft' || e.key === 'ArrowUp')) {
        e.preventDefault();
        deplacerSelection(-1);
      } else if (ctrl && (e.key === 'ArrowRight' || e.key === 'ArrowDown')) {
        e.preventDefault();
        deplacerSelection(1);
      }
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, []);
}

/**
 * Dossier ouvert par double-clic dans l'Explorateur Windows (ou « Ouvrir avec ») : on le charge.
 * Ensuite, si le programme s'était arrêté sans prévenir avec un dossier pas enregistré, on propose
 * de reprendre sa dernière sauvegarde.
 */
let demarrageFait = false;
function useOuvertureAuDemarrage(): void {
  useEffect(() => {
    // Une seule fois : changer de langue redessine l'éditeur sans rouvrir le fichier.
    if (demarrageFait) return;
    demarrageFait = true;
    if (!enTauri()) {
      void proposerReprise();
      return;
    }
    void import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<FichierLu | null>('fichier_demarrage'))
      .then(async (f) => {
        if (f) await ouvrirContenu({ ...f, empreinte: await empreinteDe(f.chemin) });
        else await ouvrirFichierRecu();
      })
      .catch((e: unknown) => afficherMessage(messageOuverture(e), 'erreur'))
      // Aussi après un double-clic : sinon la sauvegarde du travail perdu était remplacée sans un mot (25/12/2026).
      .then(proposerReprise);
  }, []);
}

/** Fichier envoyé par une autre appli pendant que le programme est ouvert (src-tauri/src/lib.rs). */
export function useFichiersRecus(): void {
  useEffect(() => {
    const recu = () => void ouvrirFichierRecu();
    window.addEventListener('unipos-ouvrir-avec', recu);
    return () => window.removeEventListener('unipos-ouvrir-avec', recu);
  }, []);
}

/** Avertit avant de fermer la fenêtre si le dossier n'est pas enregistré. */
export function useProtectionFermeture(): void {
  useEffect(() => {
    const surDepart = (e: BeforeUnloadEvent) => {
      if (travailNonEnregistre()) e.preventDefault();
    };
    window.addEventListener('beforeunload', surDepart);
    let arreter: (() => void) | undefined;
    if (enTauri()) {
      void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
        arreter = await getCurrentWindow().onCloseRequested(async (evt) => {
          if (travailNonEnregistre() && !(await demander(t('Le dossier n’est pas enregistré. Fermer quand même ?'), t('Fermer'))))
            evt.preventDefault();
          else oublierReprise();
        });
      });
    }
    return () => {
      window.removeEventListener('beforeunload', surDepart);
      arreter?.();
    };
  }, []);
}

/**
 * Au démarrage, après un arrêt sans prévenir (batterie, Android, plantage) avec un dossier pas
 * enregistré : reprendre sa dernière sauvegarde ? (demande du 13/11/2026)
 */
function FenetreReprise() {
  const reprises = useReprisesProposees();
  if (!reprises.length) return null;
  const quand = ({ horodatage: h }: RepriseProposee) => ({
    date: `${h.slice(8, 10)}/${h.slice(5, 7)}/${h.slice(0, 4)}`,
    heure: h.slice(11).replace(/\./g, ':'),
  });
  const seule = reprises.length === 1 ? reprises[0] : undefined;
  return (
    <div className="fenetre-fond">
      <div className="fenetre fenetre-questions fenetre-reprise" role="dialog" aria-modal="true" aria-label={t('Reprendre le travail')}>
        <header>
          <h2>{t('Reprendre le travail')}</h2>
        </header>
        {seule ? (
          <p className="reprise-texte">
            {t('Le programme s’est arrêté avant que « {dossier} » soit enregistré. Reprendre le travail sauvegardé le {date} à {heure} ?', {
              dossier: seule.dossier,
              ...quand(seule),
            })}
          </p>
        ) : (
          <>
            <p className="reprise-texte">
              {t('Le programme s’est arrêté avant que ces dossiers soient enregistrés. Lequel reprendre maintenant ?')}
            </p>
            <ul className="reprise-liste">
              {reprises.map((s) => (
                <li key={s.fichier}>
                  <span>
                    <strong>{s.dossier}</strong>
                    {t('sauvegardé le {date} à {heure}', quand(s))}
                  </span>
                  <button type="button" className="bouton bouton-principal" onClick={() => void repondreReprise(s)}>
                    {t('Reprendre')}
                  </button>
                </li>
              ))}
            </ul>
            <p className="reprise-texte">
              {t('Les autres seront proposés de nouveau au prochain démarrage. Ils sont aussi dans Configuration, onglet Sauvegardes.')}
            </p>
          </>
        )}
        <footer>
          <button type="button" className="bouton" onClick={() => void repondreReprise(null)}>
            {seule ? t('Non') : t('Ne rien reprendre')}
          </button>
          {seule && (
            <button type="button" className="bouton bouton-principal" onClick={() => void repondreReprise(seule)}>
              {t('Reprendre')}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

export function Editeur() {
  const avecMultifilaire = useALEssai('multifilaire');
  const onglet = useEditeur((e) => e.onglet);
  const fichier = useEditeur((e) => e.fichier);
  const modifie = useEditeur((e) => e.modifie);
  const peutAnnuler = useEditeur((e) => e.passe.length > 0);
  const peutRetablir = useEditeur((e) => e.futur.length > 0);
  const message = useEditeur((e) => e.message);
  const configuration = useEditeur((e) => e.configuration);
  const exemple = useEditeur((e) => e.exemple);
  // L'exemple porte son propre nom tant qu'il n'est pas enregistré ailleurs (ouvrirExemple).
  const copieExemple = !!exemple && !!fichier && (!!fichier.chemin || !!fichier.poignee || fichier.nom !== `${exemple.nom}.unipos`);
  useRaccourcis();
  useOuvertureAuDemarrage();

  // Écran étroit : l'onglet ouvert reste visible dans la ligne qui défile.
  const listeOnglets = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listeOnglets.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [onglet]);

  const titre = fichier?.nom ?? t('Nouveau dossier');
  useEffect(() => {
    const complet = `${titre}${modifie ? ' •' : ''} – ${NOM_PRODUIT}`;
    document.title = complet;
    // Dans le programme Windows, le titre de la fenêtre suit aussi.
    if (enTauri()) void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().setTitle(complet));
  }, [titre, modifie]);

  useEffect(() => {
    if (message?.type !== 'info') return;
    const minuterie = window.setTimeout(effacerMessage, 8000);
    return () => window.clearTimeout(minuterie);
  }, [message]);

  return (
    <div className="editeur">
      {/* Téléphone pliant replié (écran trop étroit) : le travail reste en place derrière. */}
      <div className="depliez" role="alert">
        {t('Dépliez votre téléphone ou agrandissez la fenêtre pour continuer.')}
      </div>
      <nav className="onglets-principaux" aria-label={t('Onglets')}>
        <div className="onglets-liste" ref={listeOnglets}>
          {ONGLETS.filter((o) => o.id !== 'multifilaire' || avecMultifilaire).map((o) => (
            <button
              key={o.nom}
              type="button"
              disabled={!o.id}
              aria-current={o.id === onglet ? 'page' : undefined}
              onClick={() => o.id && changerOnglet(o.id)}
              title={o.etape ? t('Arrive à l’{etape}', { etape: o.etape }) : t('Ctrl + {touche}', { touche: o.touche })}
            >
              {t(o.nom)}
              {o.etape && <small>{o.etape}</small>}
            </button>
          ))}
        </div>
        <span className="onglets-annuler">
          <button
            type="button"
            className="icone"
            onClick={annuler}
            disabled={!peutAnnuler}
            aria-label={t('Annuler ¦ défaire la dernière action')}
            title={t('Revenir en arrière d’une action (cliquer plusieurs fois pour revenir plus loin) — Ctrl + Z')}
          >
            <Undo2 size={18} /> <span>{t('Annuler ¦ défaire la dernière action')}</span>
          </button>
          <button
            type="button"
            onClick={retablir}
            disabled={!peutRetablir}
            aria-label={t('Rétablir ¦ refaire l’action défaite')}
            title={t('Refaire l’action annulée (marche avant) — Ctrl + Y')}
          >
            <Redo2 size={18} /> <span>{t('Rétablir ¦ refaire l’action défaite')}</span>
          </button>
        </span>
      </nav>
      {exemple && (
        <div className="bande-exemple" role="status">
          {/* Exemple enregistré sous un nom (essai sous Linux du 6/12/2026) : c'est désormais une copie à
              lui, le titre porte son nom ; le dossier mis de côté revient toujours à la fermeture. */}
          <span>
            {copieExemple
              ? t('Copie de l’exemple enregistrée. Votre dossier est mis de côté, il revient quand vous fermez cette copie.')
              : tx('Exemple ouvert : {nom}. Votre dossier est mis de côté, il revient quand vous fermez l’exemple.', {
                  nom: <strong>{t(exemple.nom)}</strong>,
                })}
          </span>
          <button type="button" className="bouton bouton-principal" onClick={fermerExemple}>
            {copieExemple ? t('Fermer cette copie') : t('Fermer l’exemple')}
          </button>
        </div>
      )}
      <main className="contenu-onglet">
        {onglet === 'document' && <OngletDocument />}
        {onglet === 'schema' && <OngletSchema />}
        {onglet === 'multifilaire' && avecMultifilaire && <OngletMultifilaire />}
        {onglet === 'plan' && <OngletPlan />}
        {onglet === 'materiel' && <OngletMateriel />}
        {onglet === 'imprimer' && <OngletImprimer />}
        {onglet === 'extra' && <OngletExtra />}
        {onglet === 'rgie' && <OngletRgie />}
        {onglet === 'personnalisation' && <OngletPersonnalisation />}
      </main>
      {configuration && <FenetreConfiguration />}
      <FenetreReprise />
      <FenetreMonSymbole />
      <BulleNom />
      <BandeauMiseAJour />
      {message && (
        <div className={`message message-${message.type}`} role="status">
          <div>
            {message.texte.split('\n').map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </div>
          <button type="button" className="icone" onClick={effacerMessage} aria-label={t('Fermer le message')}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
