// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Panneau de droite de l'onglet « Plan de position » : réglages de l'outil choisi, ou
// propriétés de l'élément sélectionné. Chaque valeur se choisit dans une liste ou se tape.

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CopyPlus,
  ImagePlus,
  Link,
  Lock,
  LockOpen,
  PlugZap,
  Cpu,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Ungroup,
} from 'lucide-react';
import type { ElementPlan, ModelePorte, PagePlan, SymbolePlace } from '../modele/plan';
import type { Format } from '../impression/pages';
import { boitePage, echelleAutomatique, ECHELLES, feuilleDuPlan, remplirFeuille, ZONE_PLAN } from './rendu';
import { nomPrecis } from '../editeur/description';
import { typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';
import { clipart } from './cliparts';
import { couleurCommande, repereTexte, type SymboleDessine } from './symboles-plan';
import { EPAISSEURS_MUR } from '../modele/plan';
import { ajouter, angleDegres, arcDeMur, direction, distance, fois, tournerQuart } from './geometrie';
import {
  assemblerSelection,
  attribuerSelection,
  attribuerDomotiqueSelection,
  cadrerPlan,
  deplacerPage,
  dupliquerPage,
  modifierPage,
  remplacerElement,
  portesCommeModele,
  remplacerLibre,
  supprimerPage,
  remplacerSymbole,
  changerTailleSymboles,
  deplacerDansCircuit,
  tailleATous,
  reglerOutils,
  selectionnerPlan,
  useEtatPlan,
  type OutilPlan,
  type ReglagesOutils,
  colorerCommande,
} from './etat-plan';
import { supprimerSelectionPlanDemande } from './supprimer-plan';
import { NOMS_OUTILS } from './outils';
import { ImportImage, type SourceImport } from './ImportImage';
import {
  estDxf,
  estPdf,
  ajusterAFeuille,
  lireDxfFichier,
  imageFond,
  lireImage,
  nouvelleImageFond,
  ouvrirPdf,
  type ImageLue,
  type ImagePlan,
} from './fond';
import { nouvelId } from '../modele/document';
import {
  assemblage,
  circuitsExistants,
  placeDomotique,
  differentielsPossibles,
  estARaccorder,
  lignesCircuit,
  NOUVEAU_DIFFERENTIEL,
  parentNouveauCircuit,
  placeDansCircuit,
  reattribuable,
} from './raccorder';
import { parcourir } from '../modele/arbre';
import { numeroter } from '../modele/numerotation';
import { useEditeur } from '../editeur/etat';
import { choisirImageFond } from '../editeur/fichiers';
import { deuxPoints, t, tn, tx } from '../langues';
import { RelierAdresse } from './RelierAdresse';
import { RelierCommande } from './RelierCommande';
import { enAttenteDomotique } from './domotique-plan';
import { CircuitLampesDomotique } from './FenetreDomotique';

const arrondi = (v: number) => Math.round(v * 10) / 10;

function Ligne({ nom, children }: { nom: string; children: ReactNode }) {
  return (
    <label className="option ligne-plan">
      <span>{nom}</span>
      {children}
    </label>
  );
}

/** Nombre : liste de valeurs courantes, mais toute valeur peut être tapée. */
function Nombre(props: {
  nom: string;
  valeur: number;
  unite?: string;
  suggestions?: readonly number[];
  min?: number;
  /** Au-delà, la saisie est ignorée (1 km par défaut : un nombre énorme tapé par erreur bloquait le dessin). */
  max?: number;
  changer: (v: number) => void;
}) {
  const { nom, valeur, unite, suggestions, min = 0, max = 1_000_000, changer } = props;
  const liste = useId();
  const [texte, setTexte] = useState(String(arrondi(valeur)));
  const [actif, setActif] = useState(false);
  useEffect(() => {
    if (!actif) setTexte(String(arrondi(valeur)));
  }, [valeur, actif]);
  return (
    <Ligne nom={unite ? `${nom} (${unite})` : nom}>
      <input
        type="number"
        value={texte}
        list={suggestions ? liste : undefined}
        step="any"
        onFocus={() => setActif(true)}
        onBlur={() => setActif(false)}
        onChange={(e) => {
          setTexte(e.target.value);
          const v = Number(e.target.value.replace(',', '.'));
          if (e.target.value !== '' && Number.isFinite(v) && v >= min && v <= max) changer(v);
        }}
      />
      {suggestions && (
        <datalist id={liste}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </Ligne>
  );
}

function Choix<T extends string | number>(props: {
  nom: string;
  valeur: T;
  options: readonly (readonly [T, string])[];
  changer: (v: T) => void;
}) {
  return (
    <Ligne nom={props.nom}>
      <select value={String(props.valeur)} onChange={(e) => props.changer(props.options.find(([v]) => String(v) === e.target.value)![0])}>
        {props.options.map(([v, texte]) => (
          <option key={String(v)} value={String(v)}>
            {t(texte)}
          </option>
        ))}
      </select>
    </Ligne>
  );
}

/** Texte libre avec une liste de propositions (ex. RJ45, TV, TEL). */
function TexteListe({
  nom,
  valeur,
  suggestions,
  changer,
}: {
  nom: string;
  valeur: string;
  suggestions?: readonly unknown[];
  changer: (v: string) => void;
}) {
  const liste = useId();
  return (
    <Ligne nom={nom}>
      <input type="text" value={valeur} list={suggestions ? liste : undefined} onChange={(e) => changer(e.target.value)} />
      {suggestions && (
        <datalist id={liste}>
          {suggestions.map((x) => (
            <option key={String(x)} value={typeof x === 'string' ? t(x) : String(x)} />
          ))}
        </datalist>
      )}
    </Ligne>
  );
}

/**
 * Options d'un symbole libre (il n'est pas dans le schéma, on les règle donc ici) : textes
 * (ex. « RJ45 », « TV » pour une prise de communication) et choix (ex. parlophone ou moniteur).
 */
/** Réglages du schéma qui ne changent rien à un symbole posé seulement sur le plan. */
const SANS_EFFET_SUR_LE_PLAN = new Set(['prise.dansTableau', 'interrupteur.dansTableau', 'point-lumineux.nombre', 'tableau.coffretSepare']);

function OptionsLibre({ n }: { n: Noeud }) {
  const p = { ...typeElement(n.type)?.proprietesParDefaut, ...n.proprietes };
  const champs = (typeElement(n.type)?.champs ?? []).filter(
    // Cases et nombres aussi (22/12/2026) : terre, protection enfant et nombre d'une prise ne se
    // changeaient pas une fois la prise posée.
    (c) =>
      !SANS_EFFET_SUR_LE_PLAN.has(`${n.type}.${c.cle}`) &&
      (c.type === 'texte' || c.type === 'oui-non' || c.type === 'nombre' || (c.type === 'choix' && c.choix)) &&
      (!c.visible || c.visible(p) || c.cle === 'nomCoffret'),
  );
  const changer = (cle: string, v: unknown) => remplacerLibre({ ...n, proprietes: { ...n.proprietes, [cle]: v } }, `libre-${n.id}-${cle}`);
  return (
    <>
      {champs.map((c) =>
        c.type === 'texte' ? (
          <TexteListe
            key={c.cle}
            nom={c.cle === 'texte' ? t('Ce que c’est (texte écrit)') : t(c.nom)}
            valeur={String(p[c.cle] ?? '')}
            suggestions={c.cle === 'nomCoffret' ? ['TGBT', 'TD', 'TD2', ...(c.suggestions ?? [])] : c.suggestions}
            changer={(v) => changer(c.cle, v)}
          />
        ) : c.type === 'choix' ? (
          <Choix
            key={c.cle}
            nom={t(c.nom)}
            valeur={String(p[c.cle] ?? '')}
            options={c.choix.map((x) => [String(x.valeur), x.nom] as const)}
            changer={(v) => changer(c.cle, c.choix.find((x) => String(x.valeur) === v)?.valeur ?? v)}
          />
        ) : c.type === 'oui-non' ? (
          <Case key={c.cle} nom={t(c.nom)} valeur={p[c.cle] === true} changer={(v) => changer(c.cle, v)} />
        ) : c.type === 'nombre' ? (
          <Nombre key={c.cle} nom={t(c.nom)} valeur={Number(p[c.cle]) || 0} min={c.min} max={c.max} changer={(v) => changer(c.cle, v)} />
        ) : null,
      )}
    </>
  );
}

function Case({ nom, valeur, changer }: { nom: string; valeur: boolean; changer: (v: boolean) => void }) {
  return (
    <label className="option-case">
      <input type="checkbox" checked={valeur} onChange={(e) => changer(e.target.checked)} />
      {nom}
    </label>
  );
}

function Couleur({ nom, valeur, changer }: { nom: string; valeur: string; changer: (v: string) => void }) {
  return (
    <Ligne nom={nom}>
      <input type="color" value={valeur} onChange={(e) => changer(e.target.value)} />
    </Ligne>
  );
}

// liste-a-traduire (affichée avec t())
const MODELES_PORTE: readonly (readonly [ModelePorte, string])[] = [
  ['pivotante', 'Porte battante'],
  ['double', 'Porte double (deux battants)'],
  ['coulissante', 'Porte coulissante'],
  ['aucune', 'Ouverture sans porte'],
];
// liste-a-traduire (affichée avec t())
const SENS_PORTE = [
  ['droite', 'À droite'],
  ['gauche', 'À gauche'],
] as const;
// liste-a-traduire (affichée avec t())
const TAILLES = [
  [1, 'Petit'],
  [2, 'Moyen'],
  [3, 'Grand'],
] as const;
/** Styles de cote : nombre affiché pour 1 m. */
const STYLES_COTE = [
  ['mm', '1000'],
  ['cm', '100'],
  ['m', '1,00'],
  ['mm+', '1000mm'],
  ['cm+', '100cm'],
  ['m+', '1,00m'],
] as const;
type StyleCote = (typeof STYLES_COTE)[number][0];
const styleCote = (unite: 'mm' | 'cm' | 'm', avecUnite: boolean): StyleCote => (avecUnite ? `${unite}+` : unite) as StyleCote;
const lireStyle = (s: StyleCote) => ({ unite: s.replace('+', '') as 'mm' | 'cm' | 'm', avecUnite: s.endsWith('+') });
const EPAISSEURS_LIGNE = [0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4] as const;
const LARGEURS_ESCALIER = [700, 800, 900, 1000, 1200] as const;
const LARGEURS_PORTE = [630, 730, 780, 830, 930, 1000] as const;
/** Largeurs des portes standard en Belgique (feuille de porte), pour poser les portes toutes pareilles. */
// liste-a-traduire (affichée avec t())
const PORTES_STANDARD: readonly (readonly [number, string])[] = [
  [0, 'Libre (comme tracée)'],
  [630, '63 cm (WC, placard)'],
  [730, '73 cm'],
  [780, '78 cm'],
  [830, '83 cm (la plus courante)'],
  [930, '93 cm (porte d’entrée)'],
];

/** Réglages de l'outil choisi (valables pour les prochains éléments dessinés). */
function ReglagesOutil({ outil, r }: { outil: OutilPlan; r: ReglagesOutils }) {
  switch (outil) {
    case 'mur':
    case 'mur-rond':
      return (
        <Nombre
          nom={t('Épaisseur du mur')}
          unite="mm"
          valeur={r.epaisseurMur}
          suggestions={EPAISSEURS_MUR}
          min={1}
          changer={(v) => reglerOutils({ epaisseurMur: v })}
        />
      );
    case 'porte':
      return (
        <>
          <Choix
            nom={t('Largeur standard')}
            valeur={r.largeurPorte}
            options={
              PORTES_STANDARD.some(([v]) => v === r.largeurPorte)
                ? PORTES_STANDARD
                : [...PORTES_STANDARD, [r.largeurPorte, t('{v1} cm (porte modèle)', { v1: arrondi(r.largeurPorte / 10) })] as const]
            }
            changer={(v) => reglerOutils({ largeurPorte: v })}
          />
          <Choix nom={t('Type')} valeur={r.modelePorte} options={MODELES_PORTE} changer={(v) => reglerOutils({ modelePorte: v })} />
          <Choix
            nom={t('Charnières (ou coulissement)')}
            valeur={r.sensPorte}
            options={SENS_PORTE}
            changer={(v) => reglerOutils({ sensPorte: v })}
          />
        </>
      );
    case 'escalier':
      return (
        <Nombre
          nom={t('Largeur')}
          unite="mm"
          valeur={r.largeurEscalier}
          suggestions={LARGEURS_ESCALIER}
          min={1}
          changer={(v) => reglerOutils({ largeurEscalier: v })}
        />
      );
    case 'zone':
      return (
        <>
          <Couleur nom={t('Couleur')} valeur={r.couleurZone} changer={(v) => reglerOutils({ couleurZone: v })} />
          <Nombre
            nom={t('Transparence')}
            unite="%"
            valeur={r.transparenceZone}
            suggestions={[0, 25, 50, 75]}
            changer={(v) => reglerOutils({ transparenceZone: Math.min(100, v) })}
          />
        </>
      );
    case 'ligne':
      return (
        <>
          <Nombre
            nom={t('Épaisseur')}
            unite="mm"
            valeur={r.epaisseurLigne}
            suggestions={EPAISSEURS_LIGNE}
            changer={(v) => reglerOutils({ epaisseurLigne: v })}
          />
          <Couleur nom={t('Couleur')} valeur={r.couleurLigne} changer={(v) => reglerOutils({ couleurLigne: v })} />
        </>
      );
    case 'cote':
      return (
        <Choix
          nom={t('Style')}
          valeur={styleCote(r.uniteCote, r.avecUniteCote)}
          options={STYLES_COTE}
          changer={(v) => {
            const s = lireStyle(v);
            reglerOutils({ uniteCote: s.unite, avecUniteCote: s.avecUnite });
          }}
        />
      );
    case 'texte':
      return (
        <>
          <Choix nom={t('Taille')} valeur={r.tailleTexte} options={TAILLES} changer={(v) => reglerOutils({ tailleTexte: v })} />
          <Ligne nom={t('Texte posé')}>
            <input type="text" value={r.texte} onChange={(e) => reglerOutils({ texte: e.target.value })} />
          </Ligne>
        </>
      );
    default:
      return null;
  }
}

/** Change la longueur d'un élément à deux points (le premier point ne bouge pas). */
function avecLongueur<E extends { p1: { x: number; y: number }; p2: { x: number; y: number } }>(e: E, l: number): E {
  return { ...e, p2: ajouter(e.p1, fois(direction(e.p1, e.p2), l)) };
}

function avecAngle<E extends { p1: { x: number; y: number }; p2: { x: number; y: number } }>(e: E, degres: number): E {
  const l = distance(e.p1, e.p2);
  const a = (degres * Math.PI) / 180;
  return { ...e, p2: { x: e.p1.x + l * Math.cos(a), y: e.p1.y + l * Math.sin(a) } };
}

function ProprietesElement({ e }: { e: ElementPlan }) {
  const changer = (n: ElementPlan, champ: string) => remplacerElement(n, `plan-${e.id}-${champ}`);
  switch (e.type) {
    case 'mur': {
      const arc = arcDeMur(e.p1, e.p2, e.fleche);
      return (
        <>
          <Nombre
            nom={t('Épaisseur')}
            unite="mm"
            valeur={e.epaisseur}
            suggestions={EPAISSEURS_MUR}
            min={1}
            changer={(v) => changer({ ...e, epaisseur: v }, 'epaisseur')}
          />
          {arc ? (
            <>
              <Ligne nom={t('Diamètre (mm)')}>
                <output>{Math.round(arc.rayon * 2)}</output>
              </Ligne>
              <button type="button" className="lien" onClick={() => changer({ ...e, fleche: 0 }, 'fleche')}>
                {t('Rendre ce mur droit')}
              </button>
            </>
          ) : (
            <>
              <Nombre
                nom={t('Longueur')}
                unite="mm"
                valeur={distance(e.p1, e.p2)}
                min={1}
                changer={(v) => changer(avecLongueur(e, v), 'longueur')}
              />
              <Nombre
                nom={t('Angle')}
                unite="°"
                valeur={angleDegres(e.p1, e.p2)}
                min={-360}
                changer={(v) => changer(avecAngle(e, v), 'angle')}
              />
            </>
          )}
        </>
      );
    }
    case 'fenetre':
    case 'garage':
      return (
        <>
          <Nombre
            nom={t('Largeur')}
            unite="mm"
            valeur={distance(e.p1, e.p2)}
            min={1}
            changer={(v) => changer(avecLongueur(e, v), 'longueur')}
          />
          <Nombre
            nom={t('Épaisseur du mur')}
            unite="mm"
            valeur={e.epaisseur}
            suggestions={EPAISSEURS_MUR}
            min={1}
            changer={(v) => changer({ ...e, epaisseur: v }, 'epaisseur')}
          />
          {e.type === 'garage' && (
            <Case
              nom={t('Retournée (vers l’autre côté)')}
              valeur={e.retournee}
              changer={(v) => changer({ ...e, retournee: v }, 'retournee')}
            />
          )}
        </>
      );
    case 'porte':
      return (
        <>
          <Nombre
            nom={t('Largeur')}
            unite="mm"
            valeur={distance(e.p1, e.p2)}
            suggestions={LARGEURS_PORTE}
            min={1}
            changer={(v) => changer(avecLongueur(e, v), 'longueur')}
          />
          <button
            type="button"
            className="lien"
            title={t(
              'Toutes les portes de la maison (toutes les pages) et les prochaines portes posées prennent cette largeur ; on peut ensuite en changer une seule',
            )}
            onClick={() => portesCommeModele(distance(e.p1, e.p2))}
          >
            {t('Prendre cette porte comme modèle pour toutes les portes')}
          </button>
          <Choix nom={t('Type')} valeur={e.modele} options={MODELES_PORTE} changer={(v) => changer({ ...e, modele: v }, 'modele')} />
          <Choix
            nom={t('Charnières (ou coulissement)')}
            valeur={e.sens}
            options={SENS_PORTE}
            changer={(v) => changer({ ...e, sens: v }, 'sens')}
          />
          <Case
            nom={t('Retournée (ouvre de l’autre côté)')}
            valeur={e.retournee}
            changer={(v) => changer({ ...e, retournee: v }, 'retournee')}
          />
          <Nombre
            nom={t('Épaisseur du mur')}
            unite="mm"
            valeur={e.epaisseur}
            suggestions={EPAISSEURS_MUR}
            min={1}
            changer={(v) => changer({ ...e, epaisseur: v }, 'epaisseur')}
          />
        </>
      );
    case 'escalier':
      return (
        <>
          <Nombre
            nom={t('Largeur')}
            unite="mm"
            valeur={e.largeur}
            suggestions={LARGEURS_ESCALIER}
            min={1}
            changer={(v) => changer({ ...e, largeur: v }, 'largeur')}
          />
          <Nombre
            nom={t('Longueur')}
            unite="mm"
            valeur={distance(e.p1, e.p2)}
            min={1}
            changer={(v) => changer(avecLongueur(e, v), 'longueur')}
          />
          <button type="button" className="lien" onClick={() => changer({ ...e, p1: e.p2, p2: e.p1 }, 'sens')}>
            {t('Inverser le sens de montée')}
          </button>
        </>
      );
    case 'escalier-tournant':
      return (
        <>
          <Nombre nom={t('Diamètre')} unite="mm" valeur={e.rayon * 2} min={1} changer={(v) => changer({ ...e, rayon: v / 2 }, 'rayon')} />
          <Case
            nom={t('Monte dans le sens des aiguilles d’une montre')}
            valeur={e.sensHoraire}
            changer={(v) => changer({ ...e, sensHoraire: v }, 'sens')}
          />
        </>
      );
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image':
      return (
        <>
          <Nombre nom={t('Largeur')} unite="mm" valeur={e.largeur} min={1} changer={(v) => changer({ ...e, largeur: v }, 'largeur')} />
          <Nombre nom={t('Hauteur')} unite="mm" valeur={e.hauteur} min={1} changer={(v) => changer({ ...e, hauteur: v }, 'hauteur')} />
          <Nombre nom={t('Angle')} unite="°" valeur={e.angle} min={-360} changer={(v) => changer({ ...e, angle: v }, 'angle')} />
          {e.type === 'zone' && (
            <>
              <Couleur nom={t('Couleur')} valeur={e.couleur} changer={(v) => changer({ ...e, couleur: v }, 'couleur')} />
              <Nombre
                nom={t('Transparence')}
                unite="%"
                valeur={e.transparence}
                suggestions={[0, 25, 50, 75]}
                changer={(v) => changer({ ...e, transparence: Math.min(100, v) }, 'transparence')}
              />
            </>
          )}
          {e.type === 'image' && (
            <>
              <Nombre
                nom={t('Opacité')}
                unite="%"
                valeur={e.opacite * 100}
                suggestions={[25, 50, 75, 100]}
                changer={(v) => changer({ ...e, opacite: Math.min(100, v) / 100 }, 'opacite')}
              />
              <Case
                nom={t('Modèle seulement (sous le dessin, pas imprimé)')}
                valeur={e.fond}
                changer={(v) => changer({ ...e, fond: v }, 'fond')}
              />
              <p className="aide">
                {t(
                  'Glissez l’image pour la déplacer, tirez un coin pour l’agrandir ou la réduire, le rond du haut pour la tourner. Une fois bien placée, verrouillez-la pour dessiner dessus.',
                )}
              </p>
              <div className="proprietes-actions">
                <button type="button" onClick={() => changer(tournerQuart(e), 'angle')}>
                  <RotateCw size={16} /> {t('Quart de tour')}
                </button>
                {(['A4', 'A3'] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    title={t('L’image remplit la feuille {format} du plan, sans se déformer', { format })}
                    onClick={() =>
                      modifierPage((p) => {
                        const feuille = feuilleDuPlan(p, format);
                        return {
                          ...p,
                          // Feuilles fixées : elles ne bougent plus quand on dessine sur l'image.
                          feuille: p.feuille ?? { x: feuille.x, y: feuille.y },
                          elements: p.elements.map((x) => (x.id === e.id ? ajusterAFeuille(e, feuille) : x)),
                        };
                      })
                    }
                  >
                    <Maximize size={16} /> {t('Ajuster à la feuille {format}', { format })}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    changer({ ...e, bloquee: true }, 'bloquee');
                    selectionnerPlan([]);
                  }}
                >
                  <Lock size={16} /> {t('Verrouiller l’image')}
                </button>
              </div>
            </>
          )}
        </>
      );
    case 'ligne':
      return (
        <>
          <Nombre
            nom={t('Longueur')}
            unite="mm"
            valeur={distance(e.p1, e.p2)}
            min={1}
            changer={(v) => changer(avecLongueur(e, v), 'longueur')}
          />
          <Nombre
            nom={t('Angle')}
            unite="°"
            valeur={angleDegres(e.p1, e.p2)}
            min={-360}
            changer={(v) => changer(avecAngle(e, v), 'angle')}
          />
          <Nombre
            nom={t('Épaisseur')}
            unite="mm"
            valeur={e.epaisseur}
            suggestions={EPAISSEURS_LIGNE}
            changer={(v) => changer({ ...e, epaisseur: v }, 'epaisseur')}
          />
          <Couleur nom={t('Couleur')} valeur={e.couleur} changer={(v) => changer({ ...e, couleur: v }, 'couleur')} />
        </>
      );
    case 'cote':
      return (
        <>
          <Choix
            nom={t('Style')}
            valeur={styleCote(e.unite, e.avecUnite)}
            options={STYLES_COTE}
            changer={(v) => changer({ ...e, ...lireStyle(v) }, 'style')}
          />
          <Ligne nom={t('Valeur fixe (vide = longueur mesurée)')}>
            <input type="text" value={e.valeurFixe} onChange={(x) => changer({ ...e, valeurFixe: x.target.value }, 'valeur')} />
          </Ligne>
          <Nombre
            nom={t('Écart de la ligne de cote')}
            unite="mm"
            valeur={e.decalage}
            min={-1e9}
            changer={(v) => changer({ ...e, decalage: v }, 'decalage')}
          />
        </>
      );
    case 'texte':
      return (
        <>
          <Ligne nom={t('Texte')}>
            <textarea rows={2} value={e.texte} onChange={(x) => changer({ ...e, texte: x.target.value }, 'texte')} />
          </Ligne>
          <Choix nom={t('Taille')} valeur={e.taille} options={TAILLES} changer={(v) => changer({ ...e, taille: v }, 'taille')} />
          <Nombre nom={t('Angle')} unite="°" valeur={e.angle} min={-360} changer={(v) => changer({ ...e, angle: v }, 'angle')} />
        </>
      );
  }
}

// liste-a-traduire (affichée avec t())
const PLACES_TEXTE = [
  ['auto', 'Automatique'],
  ['haut', 'Au-dessus'],
  ['bas', 'En dessous'],
  ['gauche', 'À gauche'],
  ['droite', 'À droite'],
] as const;

/** Symboles sélectionnés qui peuvent entrer dans un circuit (à raccorder) ou en changer. */
export function attribuables(symboles: readonly SymboleDessine[]): { nouveaux: number; deplaces: number } {
  let nouveaux = 0;
  let deplaces = 0;
  for (const d of symboles) {
    // Bouton ou lampe de la domotique : seulement par la liaison (enAttenteDomotique, 30/11/2026).
    if (d.placable.libre) nouveaux += estARaccorder(d.placable.noeud) && !enAttenteDomotique(d.placable.noeud) ? 1 : 0;
    else deplaces += reattribuable(d.placable.noeud) ? 1 : 0;
  }
  return { nouveaux, deplaces };
}

/**
 * Symboles sélectionnés : faire entrer dans le schéma ceux « à raccorder », ou changer de circuit
 * ceux qui y sont déjà, dans un nouveau circuit ou derrière le câble d'un circuit existant (le
 * schéma se redessine seul).
 */
function AttribuerCircuit({ symboles, apres }: { symboles: readonly SymboleDessine[]; apres?: () => void }) {
  const racine = useEditeur((e) => e.document.schema);
  const circuits = useMemo(() => circuitsExistants(racine), [racine]);
  const [cible, setCible] = useState('');
  const [ligne, setLigne] = useState('');
  const [sous, setSous] = useState('');
  const differentiels = useMemo(() => differentielsPossibles(racine), [racine]);
  const { nouveaux, deplaces } = attribuables(symboles);
  const circuit = circuits.find((c) => c.protectionId === cible);
  const document = useEditeur((e) => e.document);
  const domotique = useMemo(
    () =>
      placeDomotique(
        document,
        symboles.map((d) => d.placable.noeud.id),
      ),
    [document, symboles],
  );
  // Lignes du circuit choisi où joindre des interrupteurs ou des points lumineux (pas celles qui
  // contiennent déjà un symbole sélectionné).
  const lignes = useMemo(() => {
    const choisis = new Set(symboles.map((d) => d.placable.noeud.id));
    const joignables = symboles.some((d) => ['interrupteur', 'point-lumineux'].includes(d.placable.noeud.type));
    if (!circuit || !joignables) return [];
    const reperes = numeroter(racine);
    return lignesCircuit(racine, circuit.protectionId).flatMap((tete) => {
      const noms: string[] = [];
      let dedans = false;
      parcourir(tete, (n) => {
        dedans ||= choisis.has(n.id);
        noms.push(nomPrecis(n));
      });
      const texte = noms.join(' → ');
      const nom = deuxPoints(
        `${circuit.lettre}${reperes.get(tete.id)?.numero ?? ''}`,
        texte.length > 48 ? texte.slice(0, 47) + '…' : texte,
      );
      return dedans ? [] : [[tete.id, nom] as const];
    });
  }, [circuit, racine, symboles]);
  const nombre = nouveaux + deplaces;
  if (nombre === 0) return null;
  const titre = nouveaux ? t('Attribuer à un circuit') : t('Changer de circuit');
  const ligneChoisie = ligne === 'nouvelle' || lignes.some(([id]) => id === ligne) ? ligne : '';
  // Nouveau circuit : sous quel différentiel (par défaut le dernier 30 mA, comme avant).
  const sousChoisi = sous === NOUVEAU_DIFFERENTIEL || differentiels.some((d) => d.id === sous) ? sous : parentNouveauCircuit(racine);
  return (
    <div className="grille-plan attribuer-circuit">
      <Choix
        nom={t('Attribuer à')}
        valeur={circuits.some((c) => c.protectionId === cible) ? cible : ''}
        options={[
          ['', t('Nouveau circuit')] as const,
          ...circuits.map((c) => [c.protectionId, t('Circuit {lettre}', { lettre: c.lettre })] as const),
        ]}
        changer={setCible}
      />
      {!circuit && differentiels.length > 0 && (
        <Choix
          nom={t('Sous le différentiel')}
          valeur={sousChoisi}
          options={[
            ...differentiels.map((d) => [d.id, deuxPoints(`${d.repere} (${d.sensibilite} mA)`, circuitsTexte(d.circuits))] as const),
            [NOUVEAU_DIFFERENTIEL, t('Nouveau différentiel 30 mA')] as const,
          ]}
          changer={setSous}
        />
      )}
      {lignes.length > 0 && (
        <Choix
          nom={t('Ligne')}
          valeur={ligneChoisie}
          options={[['', t('Automatique')] as const, ...lignes, ['nouvelle', t('Nouvelle ligne')] as const]}
          changer={setLigne}
        />
      )}
      <button
        type="button"
        onClick={() => {
          attribuerSelection(cible || null, (circuit && ligneChoisie) || undefined, circuit ? undefined : sousChoisi);
          // Un nouveau 30 mA n'est ajouté qu'une fois : le suivant propose ce dernier 30 mA.
          setSous('');
          apres?.();
        }}
        title={t('Mettre dans ce circuit du schéma unifilaire, dans l’ordre de pose (un symbole déjà raccordé quitte son ancien circuit)')}
      >
        <PlugZap size={16} /> {titre}
        {nombre > 1 ? ` (${nombre})` : ''}
      </button>
      {domotique && (
        <button
          type="button"
          onClick={() => {
            attribuerDomotiqueSelection();
            apres?.();
          }}
          title={t('Les boutons-poussoirs vont sur le bus, les points derrière les sorties du module')}
        >
          <Cpu size={16} />{' '}
          {t('Mettre dans la domotique (circuits {sorties} et {bus})', {
            sorties: domotique.circuits.sorties.lettre,
            bus: domotique.circuits.bus.lettre,
          })}
        </button>
      )}
      <p className="aide">
        {t(
          'Nouveau circuit : 16 A / 1,5 mm² s’il y a de l’éclairage, sinon 20 A / 2,5 mm², sous le différentiel choisi (un nouveau 30 mA reprend les valeurs du dernier). Les points lumineux vont derrière l’interrupteur sélectionné avec eux. Ligne : rejoindre une ligne du circuit (même numéro, ex. A1), ou en commencer une nouvelle.',
        )}
      </p>
      {domotique && (
        <p className="aide">
          {t(
            'Domotique : les boutons-poussoirs vont sur le bus (circuit {bus}), les points derrière les sorties du module (circuit {sorties}). Ensuite « Relier par l’adresse » dit quel bouton commande quels points.',
            { sorties: domotique.circuits.sorties.lettre, bus: domotique.circuits.bus.lettre },
          )}
        </p>
      )}
    </div>
  );
}

/**
 * Place du point dans son circuit : le passer avant ou après son voisin, D2 devient D1 ou D3
 * (demande de l'utilisateur du 15/11/2026). Rien pour ce qui ne change pas de place.
 */
export function PlaceDansCircuit({ noeudId }: { noeudId: string }) {
  const racine = useEditeur((e) => e.document.schema);
  const place = useMemo(() => placeDansCircuit(racine, noeudId), [racine, noeudId]);
  if (!place || (place.avant === null && place.apres === null)) return null;
  return (
    <div className="place-circuit">
      <span>{t('Place dans le circuit : {repere}', { repere: place.repere })}</span>
      <div className="proprietes-actions">
        <button
          type="button"
          disabled={place.avant === null}
          onClick={() => deplacerDansCircuit(noeudId, -1)}
          title={t('Changer de place avec le point d’avant dans le circuit')}
        >
          <ChevronUp size={16} /> {place.avant ? t('Avant {repere}', { repere: place.avant }) : t('Plus tôt')}
        </button>
        <button
          type="button"
          disabled={place.apres === null}
          onClick={() => deplacerDansCircuit(noeudId, 1)}
          title={t('Changer de place avec le point d’après dans le circuit')}
        >
          <ChevronDown size={16} /> {place.apres ? t('Après {repere}', { repere: place.apres }) : t('Plus tard')}
        </button>
      </div>
    </div>
  );
}

/** « A à H, 8 circuits », « A, B : 2 circuits », « aucun circuit ». */
function circuitsTexte(lettres: readonly string[]): string {
  if (lettres.length === 0) return t('aucun circuit');
  const noms = lettres.length > 3 ? t('{v1} à {v2}', { v1: lettres[0], v2: lettres[lettres.length - 1] }) : lettres.join(', ');
  return tn(lettres.length, '{noms}, {n} circuit', '{noms}, {n} circuits', { noms });
}

/**
 * Prise (ou boîte) et appareil choisis ensemble : bouton « Assembler », l'appareil se branche sur la
 * prise (cordon ondulé) et ne fait plus qu'un seul point avec elle (demande du 30/10/2026).
 */
function AssemblerPrise({ symboles, apres }: { symboles: readonly SymboleDessine[]; apres?: () => void }) {
  const possible = useEditeur(
    (e) =>
      !!assemblage(
        e.document,
        symboles.map((d) => d.placable.noeud.id),
      ),
  );
  if (!possible) return null;
  return (
    <div className="proprietes-actions">
      <button
        type="button"
        onClick={() => {
          assemblerSelection();
          apres?.();
        }}
        title={t('Brancher l’appareil sur la prise (cordon ondulé) : un seul point, un seul repère (ex. A1) sur le plan et le schéma')}
      >
        <Link size={16} /> {t('Assembler la prise et l’appareil')}
      </button>
    </div>
  );
}

/**
 * Petite fenêtre ouverte au double-clic sur un symbole (ou en relâchant Ctrl après en avoir
 * choisi plusieurs) : choix du circuit des symboles sélectionnés.
 */
export function FenetreCircuit({
  symboles,
  x,
  y,
  fermer,
}: {
  symboles: readonly SymboleDessine[];
  x: number;
  y: number;
  fermer: () => void;
}) {
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [fermer]);
  const { nouveaux, deplaces } = attribuables(symboles);
  if (nouveaux + deplaces === 0) return null;
  return (
    <div className="fenetre-circuit-fond" onPointerDown={fermer}>
      <div
        className="fenetre-circuit"
        role="dialog"
        aria-label={t('Choisir le circuit')}
        style={{ left: Math.min(x, window.innerWidth - 340), top: Math.min(y, window.innerHeight - 220) }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <h2>
          {symboles.length > 1 ? `${symboles.length} symboles` : nomPrecis(symboles[0]!.placable.noeud)}
          <button type="button" className="fermer" onClick={fermer} title={t('Fermer (Échap)')} aria-label={t('Fermer')}>
            {'×'}
          </button>
        </h2>
        <AssemblerPrise symboles={symboles} apres={fermer} />
        <RelierAdresse apres={fermer} />
        <RelierCommande apres={fermer} />
        <CircuitLampesDomotique />
        <AttribuerCircuit symboles={symboles} apres={fermer} />
      </div>
    </div>
  );
}

/**
 * Taille des symboles choisis : Rétrécir / Agrandir par pas de 10 %, taille normale, et la même
 * taille pour tous les symboles de la page (demande de l'utilisateur du 25/10/2026).
 */
function TailleSymboles({ ids, taille }: { ids: readonly string[]; taille: number }) {
  return (
    <div className="taille-symboles">
      <span>{tx('Taille : {taille}', { taille: <strong>{Math.round(taille * 100)} %</strong> })}</span>
      <div className="proprietes-actions">
        <button type="button" onClick={() => changerTailleSymboles(ids, -0.1)} title={t('10 % plus petit')} disabled={taille <= 0.3}>
          <Minus size={16} /> {t('Rétrécir')}
        </button>
        <button type="button" onClick={() => changerTailleSymboles(ids, 0.1)} title={t('10 % plus grand')} disabled={taille >= 3}>
          <Plus size={16} /> {t('Agrandir')}
        </button>
        {taille !== 1 && (
          <button type="button" onClick={() => changerTailleSymboles(ids, 0)} title={t('Revenir à la taille de la page')}>
            {t('Taille normale')}
          </button>
        )}
        <button type="button" onClick={() => tailleATous(taille)} title={t('Tous les symboles de cette page prennent cette taille')}>
          {t('Cette taille pour tous')}
        </button>
      </div>
    </div>
  );
}

/** Propriétés d'un symbole posé : place du repère, couleur, rotation, miroir, verrou. */
function ProprietesSymbole({ d }: { d: SymboleDessine }) {
  const s = d.place;
  const changer = (n: SymbolePlace, champ: string) => remplacerSymbole(n, `symbole-${s.id}-${champ}`);
  // Symbole relié à d'autres : toute sa commande prend la couleur.
  const colorer = (couleur: string) =>
    d.placable.commande ? colorerCommande(s.noeudId, couleur, `commande-${s.id}-couleur`) : changer({ ...s, couleur }, 'couleur');
  const tournerDe = (a: number) => remplacerSymbole({ ...s, rotation: (((s.rotation + a) % 360) + 360) % 360 });
  const repere = repereTexte(d.placable, { lettrer: true, numeroter: true });
  // Autres symboles du même bloc (ils bougent avec lui).
  const autresDuBloc = useEditeur(
    (e) => e.document.plan.pages.flatMap((p) => p.symboles).filter((x) => !!s.bloc && x.bloc === s.bloc && x.id !== s.id).length,
  );
  return (
    <aside className="proprietes">
      <h2>{nomPrecis(d.placable.noeud)}</h2>
      <p className="repere">
        {repere && <span className="badge-circuit">{repere}</span>}
        {d.placable.libre && (
          <span className="badge-branche">
            {estARaccorder(d.placable.noeud) ? t('À raccorder (pas encore dans le schéma)') : t('Symbole libre (pas dans le schéma)')}
          </span>
        )}
        {d.placable.nombre > 1 && <span className="badge-branche">{t('{n} luminaires à placer', { n: d.placable.nombre })}</span>}
      </p>
      <div className="proprietes-actions">
        <button type="button" onClick={() => tournerDe(-90)} title={t('Tourner d’un quart de tour vers la gauche')}>
          <RotateCcw size={16} /> {t('Tourner')}
        </button>
        <button type="button" onClick={() => tournerDe(90)} title={t('Tourner d’un quart de tour vers la droite')}>
          <RotateCw size={16} /> {t('Tourner')}
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => void supprimerSelectionPlanDemande()}
          title={t('Retirer du plan (touche Suppr) ; il redevient disponible dans la colonne de gauche')}
        >
          <Trash2 size={16} /> {t('Retirer')}
        </button>
        {autresDuBloc > 0 && (
          <button
            type="button"
            onClick={() => changer({ ...s, bloc: undefined }, 'bloc')}
            title={t('Il ne bouge plus avec les autres symboles du bloc : on peut le faire glisser seul ailleurs')}
          >
            <Ungroup size={16} /> {t('Sortir du bloc')}
          </button>
        )}
      </div>
      <TailleSymboles ids={[s.id]} taille={s.taille ?? 1} />
      <RelierCommande />
      <AttribuerCircuit symboles={[d]} />
      {!d.placable.libre && <PlaceDansCircuit noeudId={d.placable.noeud.id} />}
      <div className="grille-plan">
        {d.placable.libre && <OptionsLibre n={d.placable.noeud} />}
        <Choix nom={t('Place du repère')} valeur={s.texte} options={PLACES_TEXTE} changer={(v) => changer({ ...s, texte: v }, 'texte')} />
        <Nombre nom={t('Rotation')} unite="°" valeur={s.rotation} min={-360} changer={(v) => changer({ ...s, rotation: v }, 'rotation')} />
        <Case nom={t('Retourner horizontalement')} valeur={s.miroirH} changer={(v) => changer({ ...s, miroirH: v }, 'miroirH')} />
        <Case nom={t('Retourner verticalement')} valeur={s.miroirV} changer={(v) => changer({ ...s, miroirV: v }, 'miroirV')} />
        <Couleur
          nom={t('Couleur')}
          valeur={s.couleur || (d.placable.commande ? couleurCommande(d.placable.commande) : '#111111')}
          changer={(v) => colorer(v === '#111111' ? '' : v)}
        />
        {s.couleur && (
          <button type="button" className="lien" onClick={() => colorer('')}>
            {d.placable.commande ? t('Remettre la couleur de départ') : t('Remettre en noir')}
          </button>
        )}
        <Case
          nom={t('Verrouiller (ne bouge plus à la souris)')}
          valeur={s.verrouille}
          changer={(v) => changer({ ...s, verrouille: v }, 'verrou')}
        />
      </div>
    </aside>
  );
}

/** Réglages de la page affichée (quand rien n'est sélectionné) : nom, échelle, symboles, repères. */
/** Image de fond de la page : photo, image ou page de PDF (choisie, recoupée, placée), puis supprimée. */
function FondPage({ page }: { page: PagePlan }) {
  const fond = imageFond(page);
  const fichier = useRef<HTMLInputElement>(null);
  const [importe, setImporte] = useState<SourceImport | null>(null);
  const [attente, setAttente] = useState(false);
  const [erreur, setErreur] = useState('');

  /** Partie gardée de l'image posée sur le plan ; sur la feuille A4 ou A3 qu'elle remplit, ou telle quelle. */
  const placer = (lue: ImageLue, format: 'A4' | 'A3' | null) => {
    const b = boitePage(page);
    const centre = b ? { x: b.x + b.l / 2, y: b.y + b.h / 2 } : { x: lue.largeur / 2, y: lue.hauteur / 2 };
    const id = nouvelId();
    modifierPage((p) => {
      const feuille = format ? feuilleDuPlan(p, format) : null;
      const nouvelle = nouvelleImageFond(id, lue, centre);
      return {
        ...p,
        // Feuilles fixées : elles ne bougent plus quand on dessine sur l'image.
        feuille: feuille ? (p.feuille ?? { x: feuille.x, y: feuille.y }) : p.feuille,
        elements: [feuille ? ajusterAFeuille(nouvelle, feuille) : nouvelle, ...p.elements.filter((e) => e.id !== fond?.id)],
      };
    });
    setImporte(null);
    cadrerPlan();
    selectionnerPlan([id]); // prête à être glissée, agrandie, tournée (comme dans Trikker)
  };
  const charger = async (travail: () => Promise<void>) => {
    setErreur('');
    setAttente(true);
    try {
      await travail();
    } catch (e) {
      setErreur(
        e instanceof Error && e.name === 'ErreurDxf'
          ? e.message
          : t('Ce fichier ne s’ouvre pas : choisissez une photo (JPG, PNG), un PDF ou un plan DXF.'),
      );
    } finally {
      setAttente(false);
    }
  };
  const ouvrir = (f: File) =>
    charger(async () => {
      if (estDxf(f)) {
        const { dessin, lue } = await lireDxfFichier(f);
        setImporte({ genre: 'dxf', lue, unite: dessin.unite, uniteFichier: dessin.uniteFichier });
      } else setImporte(estPdf(f) ? { genre: 'pdf', doc: await ouvrirPdf(f) } : { genre: 'image', lue: await lireImage(f) });
    });
  const changer = (e: ImagePlan, champ: string) => remplacerElement(e, `fond-${e.id}-${champ}`);

  return (
    <div className="grille-plan">
      <h3>{t('Image de fond (photo, image, PDF ou plan DXF)')}</h3>
      <input
        ref={fichier}
        type="file"
        accept="image/*,.pdf,application/pdf,.dxf,image/vnd.dxf,application/dxf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void ouvrir(f);
        }}
      />
      <div className="proprietes-actions">
        <button
          type="button"
          disabled={attente}
          onClick={() =>
            void (async () => {
              let choisi: File | null | undefined;
              try {
                choisi = await choisirImageFond();
              } catch {
                setErreur(t('Ce fichier ne s’ouvre pas : choisissez une photo (JPG, PNG), un PDF ou un plan DXF.'));
                return;
              }
              if (choisi === undefined)
                fichier.current?.click(); // Android, navigateur
              else if (choisi) void ouvrir(choisi);
            })()
          }
        >
          <ImagePlus size={16} /> {attente ? t('Ouverture…') : fond ? t('Remplacer l’image…') : t('Choisir une photo, un PDF ou un DXF…')}
        </button>
      </div>
      {erreur && (
        <p className="alerte-plan" role="alert">
          {erreur}
        </p>
      )}
      {importe && <ImportImage source={importe} fermer={() => setImporte(null)} placer={placer} />}
      {fond && (
        <>
          <Nombre
            nom={t('Opacité')}
            unite="%"
            valeur={fond.opacite * 100}
            suggestions={[25, 50, 75, 100]}
            changer={(v) => changer({ ...fond, opacite: Math.min(100, v) / 100 }, 'opacite')}
          />
          <Nombre
            nom={t('Angle')}
            unite="°"
            valeur={fond.angle}
            min={-360}
            suggestions={[0, 90, 180, 270]}
            changer={(v) => changer({ ...fond, angle: v }, 'angle')}
          />
          <Case
            nom={t('Verrouillée (ne bouge pas, ne se prend pas au clic)')}
            valeur={fond.bloquee}
            changer={(v) => {
              changer({ ...fond, bloquee: v }, 'bloquee');
              // Déverrouillée : prise tout de suite, avec ses poignées (déplacer, agrandir, tourner).
              if (!v) selectionnerPlan([fond.id]);
            }}
          />
          <div className="proprietes-actions">
            <button
              type="button"
              className="danger"
              onClick={() => modifierPage((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== fond.id) }))}
              title={t('Retirer l’image (le dessin reste ; Ctrl + Z pour la rendre)')}
            >
              <Trash2 size={16} /> {t('Supprimer l’image')}
            </button>
          </div>
        </>
      )}
      {/* Une autre image verrouillée ne se prend plus au clic : on la libère d'ici. */}
      {page.elements
        .filter((e): e is ImagePlan => e.type === 'image' && e.bloquee && e.id !== fond?.id)
        .map((e, i) => (
          <button
            key={e.id}
            type="button"
            onClick={() => {
              changer({ ...e, bloquee: false }, 'bloquee');
              selectionnerPlan([e.id]);
            }}
          >
            <LockOpen size={16} /> {t('Déverrouiller l’image {n}', { n: i + (fond ? 2 : 1) })}
          </button>
        ))}
    </div>
  );
}

function ProprietesPage({
  page,
  symboles,
  format,
  k,
  nombrePages,
  choisirFeuille,
}: {
  page: PagePlan;
  symboles: readonly SymboleDessine[];
  format: Format;
  k: number;
  nombrePages: number;
  choisirFeuille?: (f: Format) => void;
}) {
  const changer = (p: PagePlan, champ: string) => modifierPage(() => p, `page-${page.id}-${champ}`);
  const e = page.echelle;
  const boite = boitePage(page, false, symboles);
  const zone = ZONE_PLAN[format];
  const trop: string[] = [];
  if (!e.automatique && boite) {
    if (boite.l / k > zone.l) trop.push(t('trop large'));
    if (boite.h / k > zone.h) trop.push(t('trop haut'));
  }
  const conseil = boite ? echelleAutomatique(boite, format) : 50;
  return (
    <aside className="proprietes">
      <h2>{t('Page : {titre}', { titre: page.titre })}</h2>
      <div className="proprietes-actions">
        <button type="button" onClick={() => deplacerPage(-1)} title={t('Mettre cette page avant la précédente')}>
          <ArrowLeft size={16} /> {t('Avant')}
        </button>
        <button type="button" onClick={() => deplacerPage(1)} title={t('Mettre cette page après la suivante')}>
          <ArrowRight size={16} /> {t('Après')}
        </button>
        <button
          type="button"
          onClick={dupliquerPage}
          title={t('Copier cette page (murs, portes, textes…) pour l’étage suivant ; les symboles ne sont pas copiés')}
        >
          <CopyPlus size={16} /> {t('Dupliquer')}
        </button>
        <button
          type="button"
          className="danger"
          disabled={nombrePages <= 1}
          onClick={supprimerPage}
          title={nombrePages <= 1 ? t('La dernière page ne se supprime pas') : t('Supprimer cette page (Ctrl + Z pour la rendre)')}
        >
          <Trash2 size={16} /> {t('Supprimer')}
        </button>
      </div>
      <div className="grille-plan">
        <TexteListe
          nom={t('Nom de la page')}
          valeur={page.titre}
          suggestions={NOMS_PAGES}
          changer={(v) => changer({ ...page, titre: v }, 'titre')}
        />
        <Case
          nom={t('Échelle automatique (ici 1:{conseil} sur {format})', { conseil, format })}
          valeur={e.automatique}
          changer={(v) => changer({ ...page, echelle: { ...e, automatique: v, valeur: v ? e.valeur : k } }, 'echelle-auto')}
        />
        {!e.automatique && (
          <Nombre
            nom={t('Échelle 1:')}
            valeur={e.valeur}
            min={1}
            suggestions={ECHELLES}
            changer={(v) => changer({ ...page, echelle: { ...e, valeur: v } }, 'echelle')}
          />
        )}
        {trop.length > 0 && (
          <p className="alerte-plan" role="alert">
            {t(
              trop.length > 1
                ? 'À 1:{echelle}, le plan est trop large et trop haut pour une feuille {format} : choisissez 1:{conseil} ou plus, ou une feuille A3.'
                : trop[0] === t('trop large')
                  ? 'À 1:{echelle}, le plan est trop large pour une feuille {format} : choisissez 1:{conseil} ou plus, ou une feuille A3.'
                  : 'À 1:{echelle}, le plan est trop haut pour une feuille {format} : choisissez 1:{conseil} ou plus, ou une feuille A3.',
              { echelle: e.valeur, format, conseil },
            )}
          </p>
        )}
        {boite && (!page.feuille || page.feuille.x !== boite.x || page.feuille.y !== boite.y) && (
          <button
            type="button"
            title={t('Les cadres A4 et A3 partent du coin en haut à gauche du dessin, puis restent fixes')}
            onClick={() => changer({ ...page, feuille: { x: boite.x, y: boite.y } }, 'feuille')}
          >
            {t('Placer les feuilles A4 / A3 sur le dessin')}
          </button>
        )}
        {boite && (
          <div className="proprietes-actions">
            {(['A4', 'A3'] as const).map((f) => (
              <button
                key={f}
                type="button"
                title={t(
                  'Tout le plan (murs, textes et symboles) est agrandi ou réduit pour remplir au mieux une feuille {format} ; l’impression passe en {format}',
                  { format: f },
                )}
                onClick={() => {
                  changer(remplirFeuille(page, f, symboles), 'remplir');
                  choisirFeuille?.(f);
                }}
              >
                <Maximize size={16} /> {t('Remplir une feuille {format}', { format: f })}
              </button>
            ))}
          </div>
        )}
        <Nombre
          nom={t('Hauteur des symboles à l’impression')}
          unite="mm"
          valeur={e.hauteurSymboles}
          min={1}
          suggestions={[3, 4, 5, 6, 8]}
          changer={(v) => changer({ ...page, echelle: { ...e, hauteurSymboles: v } }, 'hauteur')}
        />
        <Case
          nom={t('Repères : écrire la lettre du circuit (A…)')}
          valeur={page.lettrer}
          changer={(v) => changer({ ...page, lettrer: v }, 'lettrer')}
        />
        <Case
          nom={t('Repères : écrire le numéro (…1, 2, 3)')}
          valeur={page.numeroter}
          changer={(v) => changer({ ...page, numeroter: v }, 'numeroter')}
        />
      </div>
      <FondPage page={page} />
      <p className="aide">
        {tx(
          'Choisissez un outil dans la colonne de gauche (mur, porte, fenêtre…), puis cliquez sur le plan. Tenez {ctrl} pour un trait parfaitement horizontal ou vertical. Clic droit sur un objet ou un symbole : le tourner.',
          { ctrl: <kbd>{t('Ctrl')}</kbd> },
        )}
      </p>
    </aside>
  );
}

// liste-a-traduire (affichée avec t())
const NOMS_PAGES = ['Rez-de-chaussée', '1er étage', '2e étage', 'Cave', 'Grenier', 'Garage', 'Annexe', 'Extérieur'];

export function PanneauPlan({
  elements,
  symboles,
  page,
  format,
  k,
  nombrePages,
  choisirFeuille,
}: {
  elements: readonly ElementPlan[];
  symboles: readonly SymboleDessine[];
  page: PagePlan;
  format: Format;
  k: number;
  nombrePages: number;
  /** Change la feuille d'impression (A4 ou A3), comme le choix « Feuille » en bas du plan. */
  choisirFeuille?: (f: Format) => void;
}) {
  const outil = useEtatPlan((e) => e.outil);
  const reglages = useEtatPlan((e) => e.reglages);
  const selection = useEtatPlan((e) => e.selection);
  const choisis = elements.filter((e) => selection.includes(e.id));
  const symbolesChoisis = symboles.filter((d) => selection.includes(d.place.id));
  if (!outil && symbolesChoisis.length === 1 && choisis.length === 0)
    return <ProprietesSymbole key={symbolesChoisis[0]!.place.id} d={symbolesChoisis[0]!} />;
  if (!outil && symbolesChoisis.length + choisis.length > 1) {
    return (
      <aside className="proprietes">
        <h2>{t('{n} éléments sélectionnés', { n: symbolesChoisis.length + choisis.length })}</h2>
        <div className="proprietes-actions">
          <button
            type="button"
            className="danger"
            onClick={() => void supprimerSelectionPlanDemande()}
            title={t('Supprimer (touche Suppr)')}
          >
            <Trash2 size={16} /> {t('Supprimer')}
          </button>
        </div>
        {symbolesChoisis.length > 0 && (
          <TailleSymboles ids={symbolesChoisis.map((d) => d.place.id)} taille={symbolesChoisis[0]!.place.taille ?? 1} />
        )}
        <AssemblerPrise symboles={symbolesChoisis} />
        <RelierAdresse />
        <RelierCommande />
        <CircuitLampesDomotique />
        <AttribuerCircuit symboles={symbolesChoisis} />
        <p className="aide">{t('Tirez la sélection pour la déplacer, ou utilisez les flèches du clavier.')}</p>
      </aside>
    );
  }

  if (outil) {
    return (
      <aside className="proprietes">
        <h2>{t('Dessiner : {outil}', { outil: t(NOMS_OUTILS[outil]) })}</h2>
        <p className="aide">{t('Réglages des prochains éléments dessinés.')}</p>
        <div className="grille-plan">
          <ReglagesOutil outil={outil} r={reglages} />
        </div>
      </aside>
    );
  }
  if (choisis.length === 0)
    return (
      <ProprietesPage page={page} symboles={symboles} format={format} k={k} nombrePages={nombrePages} choisirFeuille={choisirFeuille} />
    );
  const e = choisis[0]!;
  return (
    <aside className="proprietes">
      <h2>
        {choisis.length > 1
          ? t('{length} éléments sélectionnés', { length: choisis.length })
          : e.type === 'clipart'
            ? (clipart(e.modele)?.nom ?? t('Objet'))
            : t(NOMS_OUTILS[e.type === 'mur' && e.fleche ? 'mur-rond' : (e.type as OutilPlan)] ?? 'Image')}
      </h2>
      <div className="proprietes-actions">
        {choisis.length === 1 && e.type !== 'escalier-tournant' && (
          <button type="button" onClick={() => remplacerElement(tournerQuart(e))} title={t('Tourner d’un quart de tour')}>
            <RotateCw size={16} /> {t('Tourner')}
          </button>
        )}
        <button type="button" className="danger" onClick={() => void supprimerSelectionPlanDemande()} title={t('Supprimer (touche Suppr)')}>
          <Trash2 size={16} /> {t('Supprimer')}
        </button>
      </div>
      {choisis.length === 1 && (
        <div className="grille-plan">
          <ProprietesElement key={e.id} e={e} />
        </div>
      )}
    </aside>
  );
}
