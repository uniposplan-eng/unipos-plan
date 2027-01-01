// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// pas-traduire-fichier : noms des éléments d'Eendraadschema (en néerlandais) ; les avertissements passent par t().
//
// Import des fichiers d'Eendraadschema (.eds), l'outil gratuit belge de schémas unifilaires
// (eendraadschema.goethals-jacobs.be). Écrit pour UniPos Plan d'après la forme des fichiers
// qu'enregistre cet outil ; aucun code n'en est repris. On lit seulement les données de
// l'utilisateur : le schéma unifilaire. Ce qui n'a pas d'équivalent est signalé, jamais deviné.
//
// Forme du fichier : « EDS0040000 » suivi du contenu compressé (zlib) en base 64, ou « TXT0040000 »
// suivi du contenu en clair (les chiffres 001 à 004 : version). Le contenu est un objet JSON :
// une liste d'éléments (data) avec leur parent ; les propriétés sont dans « props » à partir de la
// version 3, dans une liste « keys » numérotée avant (fichiers d'avant 2024).

import { creerNoeud, infosVides, nouvelId } from '../modele/document';
import { typeElement } from '../modele/elements';
import { lirePouvoirCoupure } from '../modele/format';
import { planVide } from '../modele/plan';
import type { Noeud } from '../modele/types';
import { t } from '../langues';
import { ErreurImport, type ResultatImport } from './trik';

type Props = Record<string, unknown>;
interface Element {
  id: number;
  parent: number;
  props: Props;
}

/** Le fichier est-il un fichier d'Eendraadschema ? */
export function estEds(nom: string, texte?: string): boolean {
  return /\.eds$/i.test(nom) || (texte !== undefined && /^(EDS|TXT)\d{3}0000/.test(texte.trimStart()));
}

async function decompresser(base64: string): Promise<string> {
  const binaire = atob(base64.replace(/\s+/g, ''));
  const octets = Uint8Array.from(binaire, (c) => c.charCodeAt(0));
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new TextDecoder('utf-8').decode(await new Response(flux).arrayBuffer());
}

/** Contenu JSON du fichier et sa version (1 à 4). */
export async function lireEds(texte: string): Promise<{ contenu: unknown; version: number }> {
  const s = texte.trim();
  let json = s;
  let version = 1;
  try {
    if (/^EDS/.test(s)) {
      version = Number(s.slice(3, 6)) || 1;
      json = await decompresser(s.slice(10));
    } else if (/^TXT/.test(s)) {
      version = Number(s.slice(3, 6)) || 3;
      json = s.slice(10);
    }
    return { contenu: JSON.parse(json), version };
  } catch {
    throw new ErreurImport(t('Ce fichier n’est pas un fichier Eendraadschema lisible.'));
  }
}

/** Propriétés des fichiers d'avant la version 3 : place de chaque propriété dans la liste « keys ». */
const ANCIENNES_CLES: Record<string, Record<string, number>> = {
  Aansluiting: {
    aantal_polen: 4,
    bescherming: 7,
    amperage: 8,
    type_kabel_na_teller: 9,
    differentieel_delta_amperage: 11,
    kortsluitvermogen: 22,
    type_kabel_voor_teller: 24,
  },
  Kring: {
    aantal_polen: 4,
    bescherming: 7,
    amperage: 8,
    type_kabel: 9,
    naam: 10,
    differentieel_delta_amperage: 11,
    kabel_is_aanwezig: 12,
    tekst: 15,
    kabel_locatie: 16,
    kabel_is_in_buis: 19,
    kortsluitvermogen: 22,
  },
  Bord: { is_geaard: 1 },
  Contactdoos: {
    is_geaard: 1,
    is_kinderveilig: 2,
    aantal: 4,
    aantal_fases_indien_meerfasig: 16,
    heeft_ingebouwde_schakelaar: 19,
    is_halfwaterdicht: 20,
    is_meerfasig: 21,
    heeft_nul_indien_meerfasig: 25,
    in_verdeelbord: 26,
  },
  Lichtpunt: {
    aantal: 4,
    aantal_buizen_indien_TL: 13,
    type_lamp: 16,
    type_noodverlichting: 17,
    is_wandlamp: 19,
    is_halfwaterdicht: 20,
    heeft_ingebouwde_schakelaar: 21,
  },
  Schakelaars: {
    aantal_schakelaars: 4,
    type_schakelaar: 5,
    heeft_signalisatielampje: 19,
    is_halfwaterdicht: 20,
    heeft_verklikkerlampje: 21,
    is_trekschakelaar: 25,
  },
  Drukknop: {
    aantal: 4,
    aantal_knoppen_per_armatuur: 13,
    type_knop: 16,
    is_afgeschermd: 19,
    is_halfwaterdicht: 20,
    heeft_verklikkerlampje: 21,
  },
  Verbruiker: { tekst: 15 },
  'Vrije tekst': { tekst: 15, vrije_tekst_type: 16 },
  Boiler: { heeft_accumulatie: 3 },
  Verwarmingstoestel: { heeft_accumulatie: 3, heeft_ventilator: 6 },
  Ketel: { energiebron: 17 },
  'Zeldzame symbolen': { symbool: 16 },
};
ANCIENNES_CLES.Lichtcircuit = { ...ANCIENNES_CLES.Schakelaars, aantal_lichtpunten: 13 };

function anciennesProprietes(cles: unknown[]): Props {
  const valeur = (i: number) => (Array.isArray(cles[i]) ? (cles[i] as unknown[])[2] : undefined);
  let type = String(valeur(0) ?? '');
  if (type === 'Stopcontact') type = 'Contactdoos';
  if (type === 'Leeg') type = 'Aansluitpunt';
  const props: Props = { type };
  for (const [nom, i] of Object.entries(ANCIENNES_CLES[type] ?? {})) props[nom] = valeur(i);
  // Courbe et type de différentiel à la même place selon la protection.
  // Texte tapé à côté du symbole (« Adres/tekst ») ; ces types ont leur propre texte à la place 15.
  if (type !== 'Kring') props.adres = valeur(['Verbruiker', 'Vrije tekst', 'Verlenging', 'Domotica'].includes(type) ? 23 : 15);
  if (type === 'Kring' || type === 'Aansluiting') {
    const b = props.bescherming;
    if (b === 'differentieel') props.type_differentieel = valeur(17);
    if (b === 'automatisch') props.curve_automaat = valeur(17);
    if (b === 'differentieelautomaat') [props.type_differentieel, props.curve_automaat] = [valeur(17), valeur(18)];
  }
  return props;
}

const oui = (v: unknown) => v === true || v === 'true';
const texte = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
/** Nombre écrit « 2,5 » ou « 20 » ; vide si ce n'en est pas un. */
function nombre(v: unknown): number | '' {
  const m = /^(\d+(?:[.,]\d+)?)/.exec(texte(v));
  return m ? Number(m[1]!.replace(',', '.')) : '';
}
const POLES: Record<string, number> = { '1': 1, '2': 2, '3': 3, '4': 4 };

/** « XVB Cca 3G2,5 », « 2x16 », « EXVB 4G10 » : type, classe de feu, conducteurs, terre, section. */
export function lireCable(valeur: string, p: Props): Props {
  const pose =
    ({ 'In wand': 'encastree', 'Op wand': 'apparente', Ondergronds: 'souterraine', Luchtleiding: 'aerienne' } as Record<string, string>)[
      texte(p.kabel_locatie)
    ] ?? 'indeterminee';
  const res: Props = { pose, conduit: oui(p.kabel_is_in_buis) };
  const m = /^(.*?)\s*(\d+)\s*([GgXx×*])\s*(\d+(?:[.,]\d+)?)\s*(?:mm²|mm2|²)?$/.exec(valeur.trim());
  if (!m) return { ...res, typeCable: valeur.trim() };
  const mots = m[1]!.split(/\s+/).filter(Boolean);
  const feu = mots.filter((x) => /^[A-F]\d*ca\b/i.test(x));
  return {
    ...res,
    typeCable: mots.filter((x) => !feu.includes(x)).join(' '),
    classeFeu: feu.join(' '),
    nbConducteurs: Number(m[2]),
    terre: /g/i.test(m[3]!),
    section: Number(m[4]!.replace(',', '.')),
  };
}

/** Protection d'un circuit ou du raccordement (disjoncteur, différentiel, fusible…), sans enfants. */
function protection(p: Props): Noeud | null {
  const calibre = nombre(p.amperage);
  const poles = POLES[texte(p.aantal_polen)] ?? '';
  const pdc = texte(p.kortsluitvermogen) ? lirePouvoirCoupure(texte(p.kortsluitvermogen)) : '';
  switch (texte(p.bescherming)) {
    case 'automatisch':
      return creerNoeud('disjoncteur', { calibre, courbe: texte(p.curve_automaat), poles, pouvoirCoupure: pdc });
    case 'differentieel':
      return creerNoeud('differentiel', {
        calibre,
        poles,
        sensibilite: nombre(p.differentieel_delta_amperage),
        typeDiff: texte(p.type_differentieel),
        pouvoirCoupure: pdc,
      });
    case 'differentieelautomaat':
      return creerNoeud('differentiel', {
        calibre,
        poles,
        sensibilite: nombre(p.differentieel_delta_amperage),
        typeDiff: texte(p.type_differentieel),
        disjoncteur: true,
        calibreDisjoncteur: calibre,
        pouvoirCoupure: pdc,
        courbe: texte(p.curve_automaat),
      });
    case 'smelt':
      return creerNoeud('fusible', { calibre, poles });
    case 'contact':
      return creerNoeud('contact', { normalementFerme: oui(p.normaalGesloten) });
    case 'zekeringscheider':
      return creerNoeud('sectionneur-fusible', {});
    case 'relais':
      return creerNoeud('relais', { type: 'relais' });
    case 'schemer':
      return creerNoeud('relais', { type: 'crepusculaire' });
    case 'overspanningsbeveiliging':
      return creerNoeud('parafoudre', {});
    default:
      return null; // « geen », « --- » : pas de protection
  }
}

const APPAREILS: Record<string, string> = {
  Wasmachine: 'lave-linge',
  Droogkast: 'seche-linge',
  Vaatwasmachine: 'lave-vaisselle',
  Koelkast: 'frigo',
  Diepvriezer: 'congelateur',
  'Elektrische oven': 'four',
  Microgolfoven: 'micro-ondes',
  Stoomoven: 'four-vapeur',
  Kookfornuis: 'cuisiniere',
  Ventilator: 'ventilateur',
  'Warmtepomp/airco': 'pompe-chaleur',
};
const ENERGIES: Record<string, string> = {
  Elektriciteit: 'electricite',
  'Gas (atmosferisch)': 'gaz-atmospherique',
  'Gas (ventilator)': 'gaz-ventilateur',
  'Vaste brandstof': 'solide',
  'Vloeibare brandstof': 'liquide',
};

/** Interrupteur d'Eendraadschema : symbole du logiciel (une commande = un symbole, comme dans l'outil). */
function commande(nom: string, p: Props): Noeud {
  const base = {
    semiEtanche: oui(p.is_halfwaterdicht),
    lampeTemoin: oui(p.heeft_verklikkerlampje),
    lampeSignalisation: oui(p.heeft_signalisatielampje),
    tirette: oui(p.is_trekschakelaar),
  };
  const inter = (type: string, poles: number, autres: Props = {}) => creerNoeud('interrupteur', { ...base, type, poles, ...autres });
  switch (nom) {
    case 'enkel':
      return inter('simple', 1);
    case 'dubbel':
      return inter('simple', 2);
    case 'driepolig':
      return inter('simple', 3);
    case 'dubbelaansteking':
      return inter('double-allumage', 1);
    case 'wissel_enkel':
      return inter('va-et-vient', 1);
    case 'wissel_dubbel':
      return inter('va-et-vient', 2);
    case 'kruis_enkel':
      return inter('permutateur', 1);
    case 'dimschakelaar':
      return inter('simple', 1, { gradateur: true });
    case 'dimschakelaar wissel':
      return inter('va-et-vient', 1, { gradateur: true });
    case 'rolluikschakelaar':
      return creerNoeud('interrupteur', { semiEtanche: base.semiEtanche, type: 'simple', volets: true });
    case 'contact':
    case 'magneetcontact':
      return creerNoeud('contact', { normalementFerme: oui(p.normaalGesloten) });
    case 'bewegingsschakelaar':
      return creerNoeud('detecteur-mouvement', {});
    case 'schemerschakelaar':
      return creerNoeud('relais', { type: 'crepusculaire' });
    case 'teleruptor':
      return creerNoeud('relais', { type: 'telerupteur' });
    case 'relais':
      return creerNoeud('relais', { type: 'relais' });
    case 'dimmer':
      return creerNoeud('relais', { type: 'variateur' });
    case 'minuterie':
      return creerNoeud('relais', { type: 'minuterie' });
    case 'thermostaat':
      return creerNoeud('relais', { type: 'thermostat' });
    case 'tijdschakelaar':
      return creerNoeud('relais', { type: 'horaire' });
    default:
      return creerNoeud('petit-appareil', { texte: '?', inconnu: `Schakelaar ${nom}` });
  }
}

/** Commandes dessinées par Eendraadschema pour « Schakelaars » ou « Lichtcircuit ». */
function chaineCommandes(p: Props): Noeud[] {
  const type = texte(p.type_schakelaar) || 'enkelpolig';
  const n = Math.max(0, Number(texte(p.aantal_schakelaars) || '1') || 0);
  if (type === 'enkelpolig') {
    if (n <= 0) return [];
    if (n === 1) return [commande('enkel', p)];
    return [commande('wissel_enkel', p), ...Array.from({ length: n - 2 }, () => commande('kruis_enkel', p)), commande('wissel_enkel', p)];
  }
  if (type === 'dubbelpolig') {
    if (n <= 0) return [];
    return n === 1 ? [commande('dubbel', p)] : [commande('wissel_dubbel', p), commande('wissel_dubbel', p)];
  }
  return n <= 0 && p.type === 'Lichtcircuit' ? [] : [commande(type, p)];
}

/** Relie des éléments l'un derrière l'autre sur la même ligne ; renvoie le premier. */
function enChaine(noeuds: Noeud[]): Noeud[] {
  if (!noeuds.length) return [];
  for (let i = noeuds.length - 2; i >= 0; i--) noeuds[i] = auBout(noeuds[i]!, [noeuds[i + 1]!]);
  return [noeuds[0]!];
}

/** Ajoute `suite` au bout de la chaîne qui commence par `tete` (dernier élément sans enfant). */
function auBout(tete: Noeud, suite: Noeud[]): Noeud {
  if (!suite.length) return tete;
  if (!tete.enfants.length) return { ...tete, enfants: suite };
  if (tete.enfants.length === 1) return { ...tete, enfants: [auBout(tete.enfants[0]!, suite)] };
  return { ...tete, enfants: [...tete.enfants, ...suite] };
}

interface Contexte {
  enfants: Map<number, Element[]>;
  avertissements: Map<string, number>;
  elements: number;
  /** Textes sans place sur le schéma, repris dans les remarques du dossier. */
  remarques: string[];
}

function signaler(ctx: Contexte, message: string): void {
  ctx.avertissements.set(message, (ctx.avertissements.get(message) ?? 0) + 1);
}

function convertirEnfants(id: number, ctx: Contexte): Noeud[] {
  return (ctx.enfants.get(id) ?? []).flatMap((e) => convertir(e, ctx));
}

/**
 * Texte tapé sous un symbole d'Eendraadschema (« Adres/tekst » : « Keuken ») : dans le texte du symbole s'il en
 * a un encore vide, sinon en texte libre juste après lui sur la ligne ; ce qui n'est pas un point d'une ligne
 * (câble, relais…) le garde dans les remarques du dossier.
 */
function avecAdresse(noeud: Noeud, p: Props, ctx: Contexte): Noeud {
  const adresse = texte(p.adres);
  if (!adresse) return noeud;
  const type = typeElement(noeud.type);
  const vide = (cle: string) =>
    !!type?.champs.some((c) => c.cle === cle && (c.visible?.(noeud.proprietes) ?? true)) && !String(noeud.proprietes[cle] ?? '').trim();
  const cle = ['texte', 'inscription', 'nomCoffret'].find(vide);
  if (!cle && (type?.places.join() !== 'ligne' || noeud.type === 'texte-libre')) {
    noterRemarque(p, ctx);
    return noeud;
  }
  signaler(ctx, t('texte écrit à côté d’un symbole, repris sur le schéma : à vérifier'));
  if (cle) return { ...noeud, proprietes: { ...noeud.proprietes, [cle]: adresse } };
  return auBout(noeud, [creerNoeud('texte-libre', { texte: adresse })]);
}

/** Texte d'un élément qui n'a pas de place à lui sur le schéma. */
function noterRemarque(p: Props, ctx: Contexte): void {
  const adresse = texte(p.adres);
  if (!adresse) return;
  ctx.remarques.push(`Eendraadschema, ${texte(p.type)} : ${adresse}`);
  signaler(ctx, t('texte sans place sur le schéma, repris dans les remarques de l’onglet Document'));
}

/** Un élément d'Eendraadschema et ce qui le suit : nœuds du logiciel (aucun, un ou plusieurs). */
function convertir(e: Element, ctx: Contexte): Noeud[] {
  const p = e.props;
  const type = texte(p.type);
  const enfants = () => convertirEnfants(e.id, ctx);
  const seul = (noeud: Noeud): Noeud[] => {
    ctx.elements++;
    return [auBout(avecAdresse(noeud, p, ctx), enfants())];
  };
  switch (type) {
    case 'Kring':
    case 'Zekering/differentieel': {
      const prot = protection(p);
      const avecCable = type === 'Kring' && p.kabel_is_aanwezig !== false && texte(p.type_kabel) !== '';
      // Sans câble, un « Bord » juste dessous est la barre de répartition du même coffret (ex. les
      // circuits derrière un différentiel), pas un autre coffret : ses circuits suivent directement.
      const suite = (ctx.enfants.get(e.id) ?? []).flatMap((x) =>
        !avecCable && texte(x.props.type) === 'Bord' ? convertirEnfants(x.id, ctx) : convertir(x, ctx),
      );
      const cable = avecCable ? creerNoeud('cable', lireCable(texte(p.type_kabel), p), suite) : null;
      if (cable) ctx.elements++;
      const dessous = cable ? [cable] : suite;
      const lettre = p.autoKringNaam === 'manueel' && /^[A-Za-z]{1,2}\d{0,2}$/.test(texte(p.naam));
      // Nom tapé à la main qui n'est pas une lettre (« 12 ») : gardé dans le nom du circuit, avec ses textes.
      const nomTape = p.autoKringNaam === 'manueel' && !lettre ? texte(p.naam).replace(/^-+$/, '') : '';
      if (!prot) {
        if (nomTape) noterRemarque({ type, adres: nomTape }, ctx);
        noterRemarque(p, ctx);
        return dessous;
      }
      ctx.elements++;
      const props: Props = { ...prot.proprietes };
      const nom = [nomTape, texte(p.tekst), texte(p.adres)].filter(Boolean).join(' – ');
      if (nom) props.nomCircuit = nom;
      if (lettre) props.lettreFixe = texte(p.naam);
      if (nomTape)
        signaler(ctx, t('nom de circuit qui n’est pas une lettre, repris dans le nom du circuit : le programme donne sa propre lettre'));
      if (texte(p.adres)) signaler(ctx, t('texte écrit à côté d’un symbole, repris sur le schéma : à vérifier'));
      return [{ ...prot, proprietes: props, enfants: dessous }];
    }
    case 'Leiding':
      return seul(creerNoeud('cable', lireCable(texte(p.type_kabel), p)));
    case 'Bord':
      return seul(creerNoeud('tableau', {}));
    case 'Elektriciteitsmeter':
      return seul(creerNoeud('compteur', {}));
    case 'Aardingsonderbreker':
      return seul(creerNoeud('barrette-terre', {}));
    case 'Aftakdoos':
      return seul(creerNoeud('boite', { derivation: true }));
    case 'Aansluitpunt':
      return seul(creerNoeud('borne', { pleine: true }));
    case 'Splitsing':
    case 'Verlenging':
    case 'Container':
      noterRemarque(p, ctx);
      return enfants(); // simple embranchement ou prolongement du dessin : pas de symbole
    case 'Vrije ruimte':
      return enfants();
    case 'Meerdere verbruikers': {
      // Plusieurs éléments sur une même ligne (ex. interrupteur puis lampes).
      ctx.elements++;
      noterRemarque(p, ctx);
      return enChaine(enfants());
    }
    case 'Contactdoos': {
      const meerfasig = oui(p.is_meerfasig);
      return seul(
        creerNoeud('prise', {
          terre: p.is_geaard !== false,
          enfant: p.is_kinderveilig !== false,
          nombre: Number(texte(p.aantal)) || 1,
          semiEtanche: oui(p.is_halfwaterdicht),
          phases: meerfasig ? Number(texte(p.aantal_fases_indien_meerfasig)) || 3 : 1,
          neutre: meerfasig && oui(p.heeft_nul_indien_meerfasig),
          interrupteur: oui(p.heeft_ingebouwde_schakelaar) ? 1 : 0,
          dansTableau: oui(p.in_verdeelbord),
        }),
      );
    }
    case 'Lichtpunt':
      return seul(
        creerNoeud('point-lumineux', {
          type: ({ TL: 'tl', spot: 'spot', led: 'led' } as Record<string, string>)[texte(p.type_lamp)] ?? 'standard',
          nombre: Number(texte(p.aantal)) || 1,
          tubes: Number(texte(p.aantal_buizen_indien_TL)) || 1,
          secours: ({ Centraal: 'central', Decentraal: 'autonome' } as Record<string, string>)[texte(p.type_noodverlichting)] ?? 'non',
          applique: oui(p.is_wandlamp),
          semiEtanche: oui(p.is_halfwaterdicht),
          interrupteur: oui(p.heeft_ingebouwde_schakelaar),
        }),
      );
    case 'Schakelaars':
    case 'Lichtcircuit': {
      const lampes = type === 'Lichtcircuit' ? Number(texte(p.aantal_lichtpunten) || '1') || 0 : 0;
      const chaine = [...chaineCommandes(p), ...Array.from({ length: lampes }, () => creerNoeud('point-lumineux', {}))];
      for (const n of chaine) if (n.proprietes.inconnu) signalerInconnu(n, ctx);
      ctx.elements += chaine.length;
      // Le texte va avec le dernier symbole de la chaîne.
      if (chaine.length) chaine.push(avecAdresse(chaine.pop()!, p, ctx));
      else noterRemarque(p, ctx);
      const tete = enChaine(chaine)[0];
      return tete ? [auBout(tete, enfants())] : enfants();
    }
    case 'Drukknop': {
      const n = Math.max(1, Number(texte(p.aantal)) || 1);
      const bouton = () =>
        creerNoeud('bouton-poussoir', {
          contacts: Number(texte(p.aantal_knoppen_per_armatuur)) || 1,
          lampeTemoin: oui(p.heeft_verklikkerlampje),
          accesProtege: oui(p.is_afgeschermd),
          semiEtanche: oui(p.is_halfwaterdicht),
          variateur: texte(p.type_knop) === 'dimmer',
          volets: texte(p.type_knop) === 'rolluik',
        });
      ctx.elements += n;
      const boutons = Array.from({ length: n }, bouton);
      boutons.push(avecAdresse(boutons.pop()!, p, ctx));
      return [auBout(enChaine(boutons)[0]!, enfants())];
    }
    case 'Boiler':
      return seul(creerNoeud('chauffe-eau', { accumulation: oui(p.heeft_accumulatie) }));
    case 'Verwarmingstoestel':
      return seul(creerNoeud('chauffage', { accumulation: oui(p.heeft_accumulatie), ventilateur: oui(p.heeft_ventilator) }));
    case 'Ketel':
      return seul(creerNoeud('chaudiere', { energie: ENERGIES[texte(p.energiebron)] ?? 'indetermine' }));
    case 'Motor':
      return seul(creerNoeud('moteur', { texte: 'M' }));
    case 'EV lader':
      return seul(creerNoeud('borne-recharge', {}));
    case 'Zonnepaneel':
      return seul(creerNoeud('panneau-solaire', {}));
    case 'Omvormer':
      return seul(creerNoeud('onduleur', {}));
    case 'Batterij':
      return seul(creerNoeud('batterie', {}));
    case 'Transformator':
      return seul(creerNoeud('transformateur', {}));
    case 'Overspanningsbeveiliging':
      return seul(creerNoeud('parafoudre', {}));
    case 'Bel':
      return seul(creerNoeud('source-sonore', { type: 'sonnette' }));
    case 'Domotica':
    case 'Domotica module (verticaal)':
      return seul(creerNoeud('module', {}));
    case 'Verbruiker':
      return seul(creerNoeud('appareil', { type: 'general', texte: texte(p.tekst) }));
    case 'Vrije tekst':
      if (texte(p.vrije_tekst_type) === 'verbruiker') return seul(creerNoeud('appareil', { type: 'general', texte: texte(p.tekst) }));
      if (!texte(p.tekst)) {
        noterRemarque(p, ctx);
        return enfants();
      }
      return seul(creerNoeud('texte-libre', { texte: texte(p.tekst) }));
    case 'Media':
      if (texte(p.symbool) === 'luidspreker') return seul(creerNoeud('haut-parleur', {}));
      if (texte(p.symbool) === 'intercom') return seul(creerNoeud('parlophone', { type: 'interphone' }));
      break;
    case 'Zeldzame symbolen':
      if (texte(p.symbool) === 'aarding') return seul(creerNoeud('terre', {}));
      if (texte(p.symbool) === 'deurslot') return seul(creerNoeud('gache', {}));
      break;
    case 'Domotica gestuurde verbruiker':
      // Appareil commandé par la domotique : on garde ce qui est commandé, la commande est signalée.
      noterRemarque(p, ctx);
      signaler(ctx, t('commande domotique (« Domotica gestuurde verbruiker ») non reprise : à dessiner à la main'));
      return enfants();
    default:
      if (APPAREILS[type]) return seul(creerNoeud('appareil', { type: APPAREILS[type] }));
  }
  const inconnu = creerNoeud('petit-appareil', { texte: '?', inconnu: type || '?' });
  signalerInconnu(inconnu, ctx);
  return seul(inconnu);
}

function signalerInconnu(n: Noeud, ctx: Contexte): void {
  signaler(ctx, t('élément inconnu « {nom} », remplacé par un petit appareil « ? »', { nom: String(n.proprietes.inconnu) }));
  delete n.proprietes.inconnu;
}

/** Raccordement : câble avant le compteur, compteur, câble après, coffret avec sa protection générale. */
function convertirRaccordement(e: Element, ctx: Contexte): Noeud[] {
  const p = e.props;
  const fils = ctx.enfants.get(e.id) ?? [];
  noterRemarque(p, ctx);
  const prot = protection(p);
  if (prot) ctx.elements++;
  let dessous: Noeud[];
  const bord = fils.length === 1 && texte(fils[0]!.props.type) === 'Bord' ? fils[0]! : null;
  if (bord) {
    // Comme dans le logiciel : la protection générale est dans le coffret, à côté de la terre.
    ctx.elements++;
    const terre = oui(bord.props.is_geaard) ? [creerNoeud('barrette-terre', {}, [creerNoeud('terre', {})])] : [];
    const contenu = convertirEnfants(bord.id, ctx);
    dessous = [avecAdresse(creerNoeud('tableau', {}, []), bord.props, ctx)].map((x) => ({
      ...x,
      enfants: [...terre, ...(prot ? [{ ...prot, enfants: contenu }] : contenu)],
    }));
  } else {
    const contenu = fils.flatMap((f) => convertir(f, ctx));
    dessous = prot ? [{ ...prot, enfants: contenu }] : contenu;
  }
  const apres = texte(p.type_kabel_na_teller);
  if (apres) dessous = [creerNoeud('cable', lireCable(apres, p), dessous)];
  if (p.met_teller !== false) dessous = [creerNoeud('compteur', {}, dessous)];
  const avant = texte(p.type_kabel_voor_teller);
  if (avant) dessous = [creerNoeud('cable', lireCable(avant, p), dessous)];
  return dessous;
}

/** Convertit le contenu d'un fichier Eendraadschema (déjà lu) en dossier du logiciel. */
export function convertirEds(contenu: unknown, version: number): ResultatImport {
  const c = contenu as { data?: unknown[]; active?: unknown[]; length?: number; sitplanjson?: { elements?: unknown[] } };
  if (!c || !Array.isArray(c.data)) throw new ErreurImport(t('Ce fichier n’est pas un fichier Eendraadschema lisible.'));
  const brut = c.data as { id?: unknown; parent?: unknown; props?: Props; keys?: unknown[] }[];
  // Des fichiers de 2023 portent la version 1 avec des « props » : ce sont des fichiers de version 3.
  const anciennes = version < 3 && brut.some((d) => Array.isArray(d.keys)) && !brut.some((d) => d.props);
  const elements: Element[] = brut
    .map((d, i) => ({ d, i }))
    .filter(({ i }) => !Array.isArray(c.active) || c.active[i] !== false)
    .map(({ d }) => ({
      id: Number(d.id),
      parent: Number(d.parent) || 0,
      props: anciennes ? anciennesProprietes(d.keys ?? []) : { ...(d.props ?? {}) },
    }));
  const ctx: Contexte = { enfants: new Map(), avertissements: new Map(), elements: 0, remarques: [] };
  const ids = new Set(elements.map((e) => e.id));
  for (const e of elements) {
    const parent = ids.has(e.parent) ? e.parent : 0;
    ctx.enfants.set(parent, [...(ctx.enfants.get(parent) ?? []), e]);
  }
  const alimentations = (ctx.enfants.get(0) ?? []).flatMap((e) =>
    texte(e.props.type) === 'Aansluiting' ? convertirRaccordement(e, ctx) : convertir(e, ctx),
  );
  const symboles = c.sitplanjson?.elements?.length ?? 0;
  const avertissements = [...ctx.avertissements].map(([texteAvert, n]) => `${n} × ${texteAvert}`);
  if (symboles)
    avertissements.push(`${symboles} × ${t('symbole(s) du plan de situation non repris : dessinez le plan dans l’onglet Plan')}`);
  if (version > 4)
    avertissements.push(t('Fichier Eendraadschema de version {version} : ce format n’a pas encore été vérifié.', { version }));
  const schema: Noeud = { id: nouvelId(), type: 'origine', proprietes: {}, enfants: alimentations };
  const compter = (n: Noeud): number => n.enfants.reduce((x, e) => x + 1 + compter(e), 0);
  return {
    document: {
      format: 'unipos-plan',
      versionFormat: 2,
      infos: { ...infosVides(), remarques: ctx.remarques.join('\n') },
      schema,
      plan: planVide(),
    },
    avertissements,
    elements: compter(schema),
  };
}

/** Importe un fichier d'Eendraadschema (.eds). */
export async function importerEds(texteFichier: string): Promise<ResultatImport> {
  const { contenu, version } = await lireEds(texteFichier);
  return convertirEds(contenu, version);
}
