// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// pas-traduire-fichier : noms des éléments Trikker (en néerlandais) ; les avertissements passent par t().
//
// Import des fichiers Trikker (.trik). Un fichier .trik est du XML lisible (voir
// recherche\Dossier_5_format_trik.md) : on lit seulement des données qui appartiennent à
// l'utilisateur, sans rien reprendre du logiciel Trikker.
//
// Les noms des éléments sont en néerlandais. Trikker n'enregistre que les valeurs
// différentes de la valeur par défaut : une valeur absente reprend donc le défaut de
// Trikker (ex. prise avec terre et protection enfant, disjoncteur bipolaire).
//
// Schéma unifilaire, renseignements du dossier, puis plan de position (étages, murs, portes,
// symboles placés) et symboles libres.

import { creerNoeud, infosVides, nouvelId } from '../modele/document';
import { lirePouvoirCoupure, lireValeur } from '../modele/format';
import type { Adresse, DocumentUnipos, InfosDocument, Noeud } from '../modele/types';
import { TENSIONS } from '../modele/valeurs';
import {
  nouvellePage,
  planVide,
  type ElementPlan,
  type PagePlan,
  type PlaceTexte,
  type Plan,
  type Point,
  type SymbolePlace,
} from '../modele/plan';
import { parcourir } from '../modele/arbre';
import { t } from '../langues';
import { echelleSymboles } from '../plan/rendu';
import {
  accrocherAuMur,
  dessinerPose,
  ecarterLeLongDuMur,
  estMural,
  facteurSymboles,
  rangerContreLeMur,
  serecouvrent,
  type Placable,
} from '../plan/symboles-plan';

export interface ResultatImport {
  document: DocumentUnipos;
  /** Remarques à montrer à l'utilisateur (éléments non repris, etc.). */
  avertissements: string[];
  /** Nombre d'éléments repris dans le schéma. */
  elements: number;
}

type Props = Record<string, unknown>;
type Conversion = { type: string; proprietes: Props } | 'ignorer' | 'aplatir';

const MOTS: Record<string, number> = { Een: 1, Twee: 2, Drie: 3, Vier: 4, Vijf: 5, Zes: 6, Zeven: 7, Acht: 8, Negen: 9, Tien: 10 };
const POLES: Record<string, number | ''> = {
  Eenpolig: 1,
  Enkelpolig: 1,
  Dubbelpolig: 2,
  Tweepolig: 2,
  Driepolig: 3,
  Vierpolig: 4,
  NietGespecifieerd: '',
};

function enfantsElements(el: Element, nom: string): Element[] {
  const conteneur = Array.from(el.children).find((c) => c.tagName === nom);
  return conteneur ? Array.from(conteneur.children) : [];
}

function texteEnfant(el: Element | undefined, nom: string): string {
  const e = el ? Array.from(el.children).find((c) => c.tagName === nom) : undefined;
  return e?.textContent?.trim() ?? '';
}

/** Nombre lu dans un attribut (« 2,5 », « 6² », « RN-F 4² ») ; texte d'origine s'il n'y en a pas. */
function nombre(v: string | null): number | string {
  if (v === null || v.trim() === '') return '';
  const m = /^[A-Za-z\- ]*?(\d+(?:[.,]\d+)?)\s*(?:²|mm²|A|mA)?\s*$/.exec(v.trim());
  if (m) return Number(m[1]!.replace(',', '.'));
  return lireValeur(v, true);
}

function convertir(el: Element): Conversion {
  const a = (nom: string) => el.getAttribute(nom);
  const oui = (nom: string) => a(nom) === 'Ja';
  const choix = <T>(table: Record<string, T>, nom: string, defaut: T): T => {
    const v = a(nom);
    return v !== null && v in table ? table[v]! : defaut;
  };
  const poles = (defaut: number | '') => choix(POLES, 'AantalPolen', defaut);

  switch (el.tagName) {
    case 'AutomatischeSchakelaar': {
      const type = a('Type');
      if (type === 'Contact') return { type: 'contact', proprietes: {} };
      if (type === 'Schemerschakelaar') return { type: 'relais', proprietes: { type: 'crepusculaire' } };
      if (type === 'Draaischakelaar') return { type: 'interrupteur-rotatif', proprietes: {} };
      if (type === 'Zekeringscheider') return { type: 'sectionneur-fusible', proprietes: {} };
      const sensibilite = nombre(a('VerliesStroomsterkte'));
      if (typeof sensibilite === 'number' && sensibilite > 0) {
        return {
          type: 'differentiel',
          proprietes: {
            sensibilite,
            typeDiff: (a('VerliesstroomschakelaarType') ?? '').replace(/^Type\s*/, ''),
            calibre: nombre(a('NominaleStroomsterkte')),
            poles: poles(2),
            courbe: a('Uitschakelcurve') ?? '',
            pouvoirCoupure: a('Kortsluitstroom') ? lirePouvoirCoupure(a('Kortsluitstroom')!) : '',
            marquer: oui('VerliesstroomschakelaarNummeren'),
          },
        };
      }
      return {
        type: 'disjoncteur',
        proprietes: {
          calibre: nombre(a('NominaleStroomsterkte')),
          courbe: a('Uitschakelcurve') ?? '',
          poles: poles(2),
          pouvoirCoupure: a('Kortsluitstroom') ? lirePouvoirCoupure(a('Kortsluitstroom')!) : '',
        },
      };
    }
    case 'Smeltveiligheid':
      return {
        type: 'fusible',
        proprietes: { calibre: nombre(a('NominaleStroomsterkte')), typeFusible: a('Type') ?? '', poles: poles(1) },
      };
    case 'Leiding':
      return {
        type: 'cable',
        proprietes: {
          typeCable: (a('GeleiderType') ?? '').trim(),
          section: nombre(a('GeleiderDoorsnede')),
          nbConducteurs: nombre(a('AantalGeleiders')),
          terre: a('Beschermingsgeleider') !== 'Nee',
          pose: choix(
            { InWand: 'encastree', OpWand: 'apparente', Ondergronds: 'souterraine', Luchtleiding: 'aerienne' },
            'Plaatsing',
            'indeterminee',
          ),
          conduit: oui('InBuis'),
          classeFeu: a('Brandklasse') ?? '',
        },
      };
    case 'Teller':
      return { type: 'compteur', proprietes: {} };
    case 'Verdeelbord':
      return { type: 'tableau', proprietes: {} };
    case 'Aardingsstrip':
      return { type: 'barrette-terre', proprietes: {} };
    case 'Aarding':
      return { type: 'terre', proprietes: {} };
    case 'Beveiliging':
      return { type: 'protection', proprietes: { type: a('Type') === 'Elektromagnetisch' ? 'electromagnetique' : 'thermique' } };
    case 'Overspanningsbeveiliging':
      return { type: 'parafoudre', proprietes: {} };
    case 'Transformator':
      return { type: 'transformateur', proprietes: {} };
    case 'Aansluitklem':
      return { type: 'borne', proprietes: {} };
    case 'Aansluitpunt':
      return { type: 'borne', proprietes: { pleine: true } };
    case 'Aftakkast':
      return { type: 'boite', proprietes: { derivation: true } };
    case 'Contactdoos':
      return {
        type: 'prise',
        proprietes: {
          terre: a('Beschermingsgeleider') !== 'Nee',
          enfant: a('Kinderbescherming') !== 'Nee',
          nombre: choix(MOTS, 'Aantal', 1),
          semiEtanche: oui('HalfWaterdicht'),
          phases: a('AantalFasen') === 'Drie' ? 3 : 1,
          neutre: a('Nulgeleider') === 'Ja',
          transformateur: oui('IngebouwdeTransformator'),
          interrupteur: choix(POLES, 'IngebouwdeSchakelaar', 0) || 0,
          dansTableau: oui('InVerdeelbord'),
          texte: a('Tekst') ?? '',
        },
      };
    case 'ContactdoosCommunicatie':
      return { type: 'prise-data', proprietes: { texte: a('Tekst') ?? '' } };
    case 'Schakelaar':
      return {
        type: 'interrupteur',
        proprietes: {
          type: choix(
            { Wissel: 'va-et-vient', Kruis: 'permutateur', DubbeleAansteking: 'double-allumage', DubbeleWissel: 'double-va-et-vient' },
            'Type',
            'simple',
          ),
          poles: poles(0) || 0,
          lampeTemoin: oui('Verklikkerlamp'),
          lampeSignalisation: oui('Signalisatielamp'),
          volets: oui('Rolluikschakelaar'),
          semiEtanche: oui('HalfWaterdicht'),
          gradateur: oui('Dimmer'),
          tirette: oui('Trekschakelaar'),
          dansTableau: oui('InVerdeelbord'),
        },
      };
    case 'Drukknop':
      return {
        type: 'bouton-poussoir',
        proprietes: {
          contacts: nombre(a('AantalKnoppen')) || 1,
          reduit: oui('CompactSymbool'),
          lampeTemoin: oui('Verklikkerlamp'),
          accesProtege: oui('Afgeschermd'),
          variateur: oui('Dimmer'),
          volets: oui('Rolluikdrukknop'),
          semiEtanche: oui('HalfWaterdicht'),
        },
      };
    case 'Lichtpunt':
      return {
        type: 'point-lumineux',
        proprietes: {
          type: choix({ TL: 'tl', Spot: 'spot', LED: 'led', Signalisatielamp: 'signalisation', LEDStrip: 'ruban-led' }, 'Type', 'standard'),
          applique: oui('Wandverlichting'),
          nombre: nombre(a('Aantal')) || 1,
          semiEtanche: oui('HalfWaterdicht'),
          detecteur: a('IngebouwdeSensor') === 'Infrarood',
          tubes: choix(MOTS, 'AantalBuislampen', 1),
          // Trikker écrit « Noodverlivhting » (faute d'orthographe d'origine) ; on accepte les deux.
          secours:
            ({ Centraal: 'central', Decentraal: 'autonome' } as Record<string, string>)[
              a('NoodverlivhtingType') ?? a('NoodverlichtingType') ?? ''
            ] ?? 'non',
          interrupteur: oui('IngebouwdeSchakelaar'),
        },
      };
    case 'Relais':
      return {
        type: 'relais',
        proprietes: {
          type: choix(
            {
              Impulsschakelaar: 'telerupteur',
              Relais: 'relais',
              Dimmer: 'variateur',
              Thermostaat: 'thermostat',
              Minuterie: 'minuterie',
              Tijdschakelaar: 'horaire',
            },
            'Type',
            'indetermine',
          ),
        },
      };
    case 'Bewegingsdetector': {
      const techno = [a('Infrarood') !== 'Nee' ? 'IR' : '', oui('Radar') ? 'R' : '', oui('Ultrasoon') ? 'US' : '']
        .filter(Boolean)
        .join('+');
      return {
        type: 'detecteur-mouvement',
        proprietes: {
          zone: choix({ Algemeen: 'general', Gericht: 'peu-divergent', Divergerend: 'divergent', Rondom: 'autour' }, 'Type', 'general'),
          technologie: techno,
        },
      };
    }
    case 'BewegingsdetectorActief':
      return { type: 'detecteur-mouvement', proprietes: { technologie: 'actif' } };
    case 'Toestel':
      if (a('Type') === 'LaadpuntAuto') return { type: 'borne-recharge', proprietes: {} };
      return {
        type: 'appareil',
        proprietes: {
          type: choix(
            {
              Ventilator: 'ventilateur',
              Kookfornuis: 'cuisiniere',
              Wasmachine: 'lave-linge',
              Droogkast: 'seche-linge',
              Vaatwasmachine: 'lave-vaisselle',
              Koelkast: 'frigo',
              Diepvriezer: 'congelateur',
              ElektrischeOven: 'four',
              Microgolfoven: 'micro-ondes',
              Stoomoven: 'four-vapeur',
            },
            'Type',
            'general',
          ),
        },
      };
    case 'Verwarmingstoestel':
      return { type: 'chauffage', proprietes: { accumulation: oui('Accumulatie'), ventilateur: oui('Ventilator') } };
    case 'Boiler':
      return { type: 'chauffe-eau', proprietes: { accumulation: oui('Accumulatie') } };
    case 'Motor':
      return { type: 'moteur', proprietes: { texte: a('Tekst') || 'M' } };
    case 'Pomp':
      return { type: 'pompe', proprietes: {} };
    case 'Ventiel':
      return { type: 'vanne', proprietes: { texte: a('Tekst') || 'M' } };
    case 'Ketel':
      return {
        type: 'chaudiere',
        proprietes: {
          energie: choix(
            {
              GasVentilator: 'gaz-ventilateur',
              GasAtmosferisch: 'gaz-atmospherique',
              VloeibareBrandstof: 'liquide',
              VasteBrandstof: 'solide',
              Elektriciteit: 'electricite',
            },
            'Energiebron',
            'indetermine',
          ),
        },
      };
    case 'Geluidsbron':
      return {
        type: 'source-sonore',
        proprietes: {
          type: choix({ Sirene: 'sirene', Hoorn: 'trompe', Zoemer: 'vibreur' }, 'Type', 'sonnette'),
          autonome: oui('Autonoom'),
        },
      };
    case 'Deurslot':
      return { type: 'gache', proprietes: {} };
    case 'Slot':
      return { type: 'serrure', proprietes: { type: choix({ Inschakelslot: 'cle', Tijdslot: 'temps' }, 'Type', 'code') } };
    case 'Intercom':
      return { type: 'parlophone', proprietes: {} };
    case 'Monitor':
      return { type: 'parlophone', proprietes: { type: 'moniteur' } };
    case 'Kiezer':
      return { type: 'parlophone', proprietes: { type: 'numeroteur' } };
    case 'Luidspreker':
      return { type: 'haut-parleur', proprietes: {} };
    case 'Microfoon':
      return { type: 'microphone', proprietes: {} };
    case 'Branddetector':
      return {
        type: 'detecteur-incendie',
        proprietes: {
          type: choix(
            { Gasdetector: 'gaz', Manueel: 'manuel', Straaldetector: 'rayon', Vlamdetector: 'flamme', Warmtedetector: 'chaleur' },
            'Type',
            'fumee',
          ),
        },
      };
    case 'Beveiligingscontact':
      return {
        type: 'contact-securite',
        proprietes: {
          type: choix(
            {
              Schootcontact: 'sabotage',
              MechanischContact: 'mecanique',
              Trilcontact: 'vibrant',
              Drukmat: 'tapis',
              Afneemcontact: 'decrochage',
            },
            'Type',
            'magnetique',
          ),
        },
      };
    case 'Trillingsdetector':
      return {
        type: 'detecteur-vibrations',
        proprietes: { type: a('Type') === 'Mechanisch' ? 'mecanique' : 'bris-de-verre', actif: oui('Actief') },
      };
    case 'Camera':
      return {
        type: 'camera',
        proprietes: { type: choix({ DomeCamera: 'dome', InBehuizing: 'exterieur' }, 'Type', 'indetermine'), pivotante: oui('Beweegbaar') },
      };
    case 'DomoticaModule':
      return {
        type: 'module',
        proprietes: {
          nom: a('NaamModule') ?? '',
          sorties: (a('NamenUitgangen') ?? '').split(/\s+/).filter(Boolean),
          symboleEntree: a('SymboolIngang') ?? 'aucun',
          symboleSorties: a('SymboolUitgangen') ?? 'aucun',
        },
      };
    case 'DomoticaSturing':
      return { type: 'unite-commande', proprietes: { commandes: commandesDomotique(el), base: 'aucune' } };
    case 'Touchscreen':
      return { type: 'ecran-tactile', proprietes: {} };
    case 'Zonnepaneel':
      return { type: 'panneau-solaire', proprietes: { inscription: a('Aantal') ? `${a('Aantal')} ×` : '' } };
    case 'Omvormer':
      return { type: 'onduleur', proprietes: {} };
    case 'Batterij':
      return { type: 'batterie', proprietes: {} };
    case 'ToestelKlein':
      return { type: 'petit-appareil', proprietes: { texte: a('Tekst') ?? '' } };
    case 'Voorschakelapparaat':
      return { type: 'ballast', proprietes: {} };
    case 'NullNode':
      return 'aplatir';
    case 'Nota': {
      const g = Number(a('TekstGrootte'));
      return {
        type: 'texte-libre',
        proprietes: { texte: a('Tekst') ?? '', taille: !g || g <= 3 ? 2.5 : g === 4 ? 3.5 : 5 },
      };
    }
    case 'VerdeelbordGrondplan':
      return 'ignorer';
    default:
      return { type: 'petit-appareil', proprietes: { texte: '?', inconnu: el.tagName } };
  }
}

function commandesDomotique(el: Element): string[] {
  const a = (nom: string) => el.getAttribute(nom);
  // Valeurs par défaut de Trikker déduites des fichiers : bouton-poussoir et détection
  // présents sauf « Nee », sans fil et programmée absents sauf « Ja ».
  return [
    a('Drukknop') !== 'Nee' ? 'bouton' : '',
    a('Draadloos') === 'Ja' ? 'sans-fil' : '',
    a('Geprogrammeerd') === 'Ja' ? 'programmee' : '',
    a('Detectie') !== 'Nee' ? 'detection' : '',
  ].filter(Boolean);
}

/** Symbole combiné de Trikker (grille de petits symboles) → unité de commande domotique. */
function convertirCombinaison(el: Element): Conversion {
  const cellules = enfantsElements(el, 'Cells').flatMap((c) => enfantsElements(c, 'Nodes'));
  const commande = cellules.find((c) => c.tagName === 'DomoticaSturing');
  const bases: Record<string, string> = {
    Schakelaar: 'interrupteur',
    Contactdoos: 'prise',
    Lichtpunt: 'point-lumineux',
    Drukknop: 'bouton-poussoir',
  };
  const base = cellules.map((c) => bases[c.tagName]).find(Boolean) ?? 'aucune';
  return { type: 'unite-commande', proprietes: { commandes: commande ? commandesDomotique(commande) : [], base } };
}

interface Contexte {
  avertissements: Map<string, number>;
  elements: number;
}

function convertirBranche(el: Element, ctx: Contexte): Noeud[] {
  const conversion = el.tagName === 'CombiNode' ? convertirCombinaison(el) : convertir(el);
  // Les éléments d'un symbole combiné sont déjà repris dans l'unité de commande.
  const idsCellules = new Set(
    enfantsElements(el, 'Cells')
      .flatMap((c) => enfantsElements(c, 'Nodes'))
      .map((c) => c.getAttribute('Id'))
      .filter(Boolean),
  );
  const enfants = enfantsElements(el, 'Children')
    .filter((c) => !idsCellules.has(c.getAttribute('Id')))
    .flatMap((c) => convertirBranche(c, ctx));
  if (conversion === 'ignorer' || conversion === 'aplatir') {
    if (conversion === 'ignorer')
      ctx.avertissements.set(
        t('{nom} (annotation ou élément du plan)', { nom: el.tagName }),
        (ctx.avertissements.get(t('{nom} (annotation ou élément du plan)', { nom: el.tagName })) ?? 0) + 1,
      );
    return enfants;
  }
  const { type, proprietes } = conversion;
  if (proprietes.inconnu) {
    const cle = t('élément inconnu « {nom} », remplacé par un petit appareil « ? »', { nom: String(proprietes.inconnu) });
    ctx.avertissements.set(cle, (ctx.avertissements.get(cle) ?? 0) + 1);
    delete proprietes.inconnu;
  }
  const nomCircuit = el.getAttribute('NaamKring')?.trim();
  if (nomCircuit) proprietes.nomCircuit = nomCircuit;
  const lettreFixe = el.getAttribute('VasteLetter');
  if (lettreFixe) proprietes.lettreFixe = lettreFixe.trim() === '' ? ' ' : lettreFixe.trim();
  // Domotique : adresse qui relie une commande (Input) à ce qu'elle commande (Output).
  const adresse = el.getAttribute('Adres')?.trim();
  if (adresse) proprietes.adresse = adresse;
  const fonction = el.getAttribute('DomoticaFunctie');
  if (fonction === 'Input' || fonction === 'Output') proprietes.fonctionDomotique = fonction === 'Input' ? 'entree' : 'sortie';
  ctx.elements++;
  const noeud = creerNoeud(type, proprietes, enfants);
  // On garde l'identifiant Trikker : il relie les symboles du plan (NodeId) au schéma.
  const id = el.getAttribute('Id');
  return [id ? { ...noeud, id } : noeud];
}

function lireAdresse(el: Element | undefined): Adresse {
  return {
    rue: texteEnfant(el, 'Straat'),
    numero: texteEnfant(el, 'Nummer'),
    boite: texteEnfant(el, 'Bus'),
    codePostal: texteEnfant(el, 'Postcode'),
    commune: texteEnfant(el, 'Gemeente'),
    pays: texteEnfant(el, 'Land') || 'Belgique',
  };
}

function enfant(el: Element | undefined, nom: string): Element | undefined {
  return el ? Array.from(el.children).find((c) => c.tagName === nom) : undefined;
}

/** « 3 x 400V + N ~ 50Hz » → la formulation de la liste du logiciel, si elle correspond. */
function normaliserTension(t: string): string {
  const cle = (s: string) => s.replace(/[\s×x]/gi, '').toLowerCase();
  return TENSIONS.find((v) => cle(v) === cle(t)) ?? t;
}

function lireInfos(racine: Element): InfosDocument {
  const infos = infosVides();
  const klant = enfant(racine, 'Klant');
  const installateur = enfant(racine, 'Installateur');
  const organisme = enfant(racine, 'Controleorganisme');
  const coord = (el: Element | undefined) => ({
    nom: texteEnfant(el, 'Naam'),
    adresse: lireAdresse(enfant(el, 'Adres')),
    telephone: texteEnfant(el, 'Telefoon'),
    gsm: texteEnfant(el, 'Gsm'),
    email: texteEnfant(el, 'Email'),
  });
  infos.client = { ...coord(klant), numeroEntreprise: texteEnfant(klant, 'Ondernemingsnummer') };
  const chantier = lireAdresse(enfant(klant, 'Werfadres'));
  const chantierRempli = chantier.rue !== '' || chantier.commune !== '';
  infos.installation = {
    memeAdresse: !chantierRempli,
    adresse: chantierRempli ? chantier : infos.installation.adresse,
    ean: klant?.getAttribute('EAN') ?? '',
    gestionnaireReseau: '',
    nature: '',
    epoque: '',
  };
  infos.installateur = { ...coord(installateur), qualite: '', tva: texteEnfant(installateur, 'Ondernemingsnummer'), client: false };
  infos.organisme = coord(organisme);
  const tension = racine.getAttribute('Stroomtype');
  if (tension) infos.reseau.tension = normaliserTension(tension);
  return infos;
}

// ----- Plan de position (Grondplan) ----------------------------------------------------------
// Coordonnées en mm (y vers le bas), angles des objets en degrés, rotation des symboles en
// radians. Les symboles du plan sont reliés au schéma par l'identifiant Trikker (NodeId).

const PLACES_TEXTE: Record<string, PlaceTexte> = { Boven: 'haut', Onder: 'bas', Links: 'gauche', Rechts: 'droite' };
/** Taille réelle d'un symbole sur un plan Trikker (mm), mesurée sur un plan imprimé. */
const TAILLE_SYMBOLE_TRIKKER = 280;
/** Distance (mm, depuis l'axe du mur) en dessous de laquelle un symbole mural importé est recollé au mur. */
const DISTANCE_MUR = 500;
const NOMS_ETAGES = /rez|étage|etage|cave|grenier|sous-sol|combles|mezzanine/i;

function decimal(v: string | null | undefined, defaut = 0): number {
  const x = Number(String(v ?? '').replace(',', '.'));
  return v != null && v !== '' && Number.isFinite(x) ? x : defaut;
}

function pointDe(el: Element, nom: string): Point {
  const p = enfant(el, nom);
  return { x: decimal(p?.getAttribute('X')), y: decimal(p?.getAttribute('Y')) };
}

/** Couleur Trikker (entier ARGB signé) → « #rrggbb ». */
function couleurDe(v: string): string {
  const x = Number(v) >>> 0;
  return `#${(x & 0xffffff).toString(16).padStart(6, '0')}`;
}

function elementPlan(el: Element): ElementPlan | null {
  const a = (nom: string) => el.getAttribute(nom);
  const id = nouvelId();
  const epaisseur = decimal(a('Breedte'), 100);
  const cadre = {
    centre: pointDe(el, 'Center'),
    largeur: decimal(a('Breedte'), 1000),
    hauteur: decimal(a('Hoogte'), 1000),
    angle: decimal(a('Hoek')),
  };
  switch (el.tagName) {
    case 'Muur':
      return { id, type: 'mur', p1: pointDe(el, 'P1'), p2: pointDe(el, 'P2'), epaisseur, fleche: 0 };
    case 'Raam':
      return { id, type: 'fenetre', p1: pointDe(el, 'P1'), p2: pointDe(el, 'P2'), epaisseur };
    // Porte Trikker « RechtsDraaiend » : charnière au bout P2, battant à droite de P1 → P2 ;
    // « Gespiegeld » le passe de l'autre côté du mur (vérifié sur un plan imprimé par Trikker).
    case 'Deur':
      return {
        id,
        type: 'porte',
        p1: pointDe(el, 'P1'),
        p2: pointDe(el, 'P2'),
        epaisseur,
        modele: 'pivotante',
        sens: a('Type') === 'LinksDraaiend' ? 'gauche' : 'droite',
        retournee: a('Gespiegeld') !== 'Ja',
      };
    case 'Garagepoort':
      return { id, type: 'garage', p1: pointDe(el, 'P1'), p2: pointDe(el, 'P2'), epaisseur, retournee: a('Gespiegeld') !== 'Ja' };
    case 'Trap':
      return { id, type: 'escalier', p1: pointDe(el, 'P1'), p2: pointDe(el, 'P2'), largeur: decimal(a('Breedte'), 900) };
    case 'Rechthoek':
      return { id, type: 'rectangle', ...cadre };
    case 'Vlak': {
      const couleur = texteEnfant(el, 'KleurAsInt');
      return {
        id,
        type: 'zone',
        ...cadre,
        couleur: couleur ? couleurDe(couleur) : '#c0c0c0',
        transparence: decimal(a('Transparantie'), 50),
      };
    }
    case 'Figuur': {
      const base64 = a('ImageAsBase64') ?? '';
      if (!base64) return null;
      const mime = base64.startsWith('/9j/') ? 'image/jpeg' : 'image/png';
      return { id, type: 'image', ...cadre, source: `data:${mime};base64,${base64}`, fond: false, bloquee: false, opacite: 1 };
    }
    default:
      return null;
  }
}

/**
 * Taille Trikker d'une note (« TekstGrootte », 3 par défaut) → petit, moyen ou grand. Dans Trikker,
 * une note de taille 3 est à peu près de la hauteur des repères (AG1…) : chez nous, « petit ».
 */
function tailleNote(v: string | null): 1 | 2 | 3 {
  const g = decimal(v, 3);
  return g <= 3 ? 1 : g <= 5 ? 2 : 3;
}

/**
 * Pages du plan, symboles libres (prises RJ45, terre, tableau…) et notes (noms des pièces),
 * qui deviennent des textes du plan.
 */
function lirePlan(racine: Element, schema: Noeud, depart: Element | undefined, ctx: Contexte): Plan {
  const grondplan = enfant(racine, 'Grondplan');
  const noeuds = new Map<string, Noeud>();
  parcourir(schema, (n) => noeuds.set(n.id, n));
  const libres: Noeud[] = [];
  const notes = new Map<string, { texte: string; taille: 1 | 2 | 3 }>();
  for (const el of depart ? enfantsElements(depart, 'Children') : []) {
    const id = el.getAttribute('Id');
    if (!id) continue;
    if (el.tagName === 'Nota') {
      notes.set(id, { texte: el.getAttribute('Tekst') ?? '', taille: tailleNote(el.getAttribute('TekstGrootte')) });
      continue;
    }
    const c = el.tagName === 'VerdeelbordGrondplan' ? { type: 'tableau', proprietes: {} } : convertir(el);
    if (typeof c === 'string') continue;
    const proprietes: Props = { ...c.proprietes };
    delete proprietes.inconnu;
    // Prise RJ45 de Trikker : le texte est dans la « lettre fixe ».
    if (c.type === 'prise-data' && !proprietes.texte) proprietes.texte = el.getAttribute('VasteLetter')?.trim() ?? '';
    const libre = { ...creerNoeud(c.type, proprietes), id };
    libres.push(libre);
    noeuds.set(id, libre);
  }
  const pages: PagePlan[] = [];
  let perdus = 0;
  for (const p of grondplan ? enfantsElements(grondplan, 'Pages') : []) {
    // Nom de page provisoire dans la langue choisie (« Seite 1 »), remplacé par le nom d'étage s'il y en a un.
    const provisoire = t('Page {numero}', { numero: pages.length + 1 });
    const page = nouvellePage(provisoire);
    page.elements = enfantsElements(p, 'GrondplanElementen').flatMap((e) => elementPlan(e) ?? []);
    for (const g of enfantsElements(p, 'GrondplanNodes')) {
      const noeudId = texteEnfant(g, 'NodeId');
      const position = pointDe(g, 'Position');
      const degres = Math.round(((decimal(texteEnfant(g, 'Rotation')) * 180) / Math.PI) * 100) / 100;
      const rotation = ((degres % 360) + 360) % 360;
      const note = notes.get(noeudId);
      if (note) {
        page.elements.push({ id: nouvelId(), type: 'texte', position, texte: note.texte, taille: note.taille, angle: rotation });
        if (page.titre === provisoire && NOMS_ETAGES.test(note.texte)) page.titre = note.texte;
        continue;
      }
      if (!noeuds.has(noeudId)) {
        perdus++;
        continue;
      }
      const couleur = texteEnfant(g, 'KleurAsInt');
      page.symboles.push({
        id: nouvelId(),
        noeudId,
        position,
        rotation,
        texte: PLACES_TEXTE[texteEnfant(g, 'TekstPlaatsing')] ?? 'auto',
        miroirH: false,
        miroirV: false,
        couleur: couleur && couleurDe(couleur) !== '#000000' ? couleurDe(couleur) : '',
        verrouille: false,
      });
    }
    // Trikker ne note pas le symbole au même point que nous : un symbole mural (prise,
    // interrupteur, applique…) est recollé sur la face du mur le plus proche, tourné vers la pièce.
    const murs = page.elements.filter((e) => e.type === 'mur');
    for (const sp of page.symboles) {
      const n = noeuds.get(sp.noeudId);
      const accroche = n && estMural(n) ? accrocherAuMur(sp.position, murs, DISTANCE_MUR) : null;
      if (accroche) Object.assign(sp, accroche);
    }
    // Symboles à la taille de Trikker (environ 28 cm en vrai) : posés serrés, ils ne se chevauchent pas.
    page.echelle.hauteurSymboles = Math.max(3, Math.round((TAILLE_SYMBOLE_TRIKKER / echelleSymboles(page)) * 2) / 2);
    // Deux symboles muraux proches (interrupteurs, prise) peuvent se recouvrir : on les écarte le long du mur.
    const f = facteurSymboles(page);
    const placable = (sp: SymbolePlace): Placable => {
      const noeud = noeuds.get(sp.noeudId)!;
      return { noeud, circuit: '', nombre: 1, mural: estMural(noeud), libre: false };
    };
    const tous = page.symboles;
    tous.forEach((sp, i) => {
      const p = placable(sp);
      if (!p.mural) return;
      const autres = tous.flatMap((o) => (o === sp ? [] : [dessinerPose(o, placable(o), f, '')?.coins ?? []]));
      tous[i] = ecarterLeLongDuMur(
        sp,
        p,
        f,
        autres.filter((c) => c.length),
      );
    });
    // Sans place libre le long du mur (plusieurs interrupteurs au même endroit), ils sont rangés
    // en bloc, comme posés un par un à la main (deux par rangée, devant le mur).
    const dessin = (o: SymbolePlace) => dessinerPose(o, placable(o), f, '');
    tous.forEach((sp, i) => {
      const p = placable(sp);
      const d = dessin(sp);
      if (!p.mural || !d) return;
      const voisins = tous.flatMap((o) => (o === sp ? [] : [dessin(o)!].filter(Boolean)));
      if (!voisins.some((v) => v.placable.mural && serecouvrent(d.coins, v.coins, 0))) return;
      const { place, pousses } = rangerContreLeMur(sp, p, f, voisins);
      tous[i] = place;
      for (const q of pousses) {
        const j = tous.findIndex((o) => o.id === q.id);
        if (j >= 0) tous[j] = q;
      }
    });
    pages.push(page);
  }
  if (perdus) ctx.avertissements.set(t('symbole(s) du plan sans élément dans le schéma, non repris'), perdus);
  return pages.length ? { pages, libres } : { ...planVide(), libres };
}

export class ErreurImport extends Error {}

/**
 * Arrondit tous les nombres du plan importé à 12 chiffres significatifs : les fonctions d'angle de
 * JavaScript diffèrent au dernier chiffre selon le système (468.64589013917 sous Windows,
 * 468.64589013917004 sous Linux, essai du 7/11/2026) ; ainsi le fichier est le même partout.
 */
function arrondirNombres<T>(v: T): T {
  if (typeof v === 'number') return (Number.isFinite(v) ? Number(v.toPrecision(12)) : v) as T;
  if (Array.isArray(v)) return v.map(arrondirNombres) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, arrondirNombres(x)])) as T;
  }
  return v;
}

export function importerTrik(texte: string): ResultatImport {
  const xml = new DOMParser().parseFromString(texte.replace(/^\uFEFF/, ''), 'application/xml');
  const racine = xml.documentElement;
  if (!racine || racine.tagName !== 'Document' || xml.getElementsByTagName('parsererror').length) {
    throw new ErreurImport(t('Ce fichier n’est pas un fichier Trikker lisible.'));
  }
  const departs = enfantsElements(racine, 'RootNodes').filter((e) => e.tagName === 'StartNode');
  const ctx: Contexte = { avertissements: new Map(), elements: 0 };
  const alimentations = departs[0] ? enfantsElements(departs[0], 'Children').flatMap((c) => convertirBranche(c, ctx)) : [];
  const schema: Noeud = { id: nouvelId(), type: 'origine', proprietes: {}, enfants: alimentations };
  const plan = arrondirNombres(lirePlan(racine, schema, departs[1], ctx));
  const avertissements = [...ctx.avertissements].map(([texte, n]) => `${n} × ${texte}`);
  const version = racine.getAttribute('Version');
  if (version && !version.startsWith('1.'))
    avertissements.push(t('Fichier de Trikker {version} : ce format n’a pas encore été vérifié.', { version }));
  return {
    document: {
      format: 'unipos-plan',
      versionFormat: 2,
      infos: lireInfos(racine),
      schema,
      plan,
    },
    avertissements,
    elements: ctx.elements,
  };
}
