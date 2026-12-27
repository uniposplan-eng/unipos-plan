// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bibliothèque des éléments (à gauche du schéma) : colonne d'icônes des catégories, puis la liste
// des symboles en grands dessins sans texte (le nom s'affiche au survol, la fiche détaillée au
// survol prolongé). La flèche ▸ d'une ligne ouvre une 2e colonne avec ses variantes.
// Un clic choisit l'élément : les points d'insertion orange apparaissent sur le schéma.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ChevronRight, ClipboardCopy, Folder, Image, LayoutList, PanelLeftClose, Search } from 'lucide-react';
import { optionsCompletes, trouverSymbole } from '../symboles/catalogue';
import { dessinVersSvg } from '../symboles/rendu-svg';
import { proprietesCompletes, typeElement } from '../modele/elements';
import { disposerEnLigne } from '../schema/disposition';
import { dispositionsVersSvg, dispositionVersSvg } from '../schema/rendu-svg';
import {
  type NiveauCascade,
  CATEGORIES,
  CATEGORIE_DE_DEPART,
  ENTREES,
  type GenreReglage,
  type GroupePalette,
  descriptionEntree,
  instancier,
  legendeEntree,
  lignesDe,
  nomEntree,
  origineEntree,
  type ElementPalette,
  type LignePalette,
} from './bibliotheque';
import { MAX_COPIES } from './copies-favoris';
import { entreesAvecPerso, groupesAvecPerso, nomDossier, useMaBibliotheque } from './bibliotheque-perso';
import { ouvrirFenetreSymbole } from './FenetreMonSymbole';
import { useEditeur } from './etat';
import { numeroterNouveaux } from '../modele/numerotation';
import { langueCourante, t, tn } from '../langues';
import { CHAMPS, entreeReglee, garderReglagesTiroirs, lireReglagesTiroirs, corriger } from './reglages-bibliotheque';
import { useTexteListeAjuste } from './liste-empilee';

/**
 * Affichage de la liste (essai du 11/11/2026, comme Visio) : dessins et noms, ou dessins seuls (comme
 * Trikker, l'ancien affichage). « Noms seuls » retiré à sa demande : le nom s'affiche au survol.
 */
export type Affichage = 'complet' | 'dessins';
const CLE_AFFICHAGE = 'unipos-plan.affichage-bibliotheque';
const lireAffichage = (): Affichage => {
  try {
    const v = localStorage.getItem(CLE_AFFICHAGE);
    return v === 'dessins' ? v : 'complet';
  } catch {
    return 'complet';
  }
};
const AFFICHAGES: { id: Affichage; nom: string; Icone: typeof Image }[] = [
  { id: 'complet', nom: 'Dessins et noms', Icone: LayoutList },
  { id: 'dessins', nom: 'Dessins seuls', Icone: Image },
];

const apercus = new Map<string, string>();

/**
 * Dessin d'une entrée (mis en cache) : petit (icônes, recherche), moyen (liste des symboles) ou
 * grand (fiche au survol). Un circuit tout
 * fait est dessiné en entier sur une ligne, avec ses valeurs (disjoncteur, câble, appareil).
 */
export function apercu(entree: ElementPalette, taille: 'petit' | 'moyen' | 'grand' = 'petit'): string {
  // Mon symbole modifié garde son identifiant : son contenu fait partie de la clé.
  const cle = `${langueCourante()}:${entree.id}:${taille}${entree.perso ? JSON.stringify([entree.modele, entree.freres]) : ''}`;
  const deja = apercus.get(cle);
  if (deja) return deja;
  let svg = '';
  if (entree.freres?.length) {
    // Plusieurs lignes (double 2D) : dessinées l'une sous l'autre.
    const noeuds = [entree.modele, ...entree.freres].map(instancier);
    numeroterNouveaux(null, noeuds);
    const lignes = noeuds.map(disposerEnLigne);
    svg = dispositionsVersSvg(lignes, taille === 'grand' ? 6 : 4, 1);
  } else if (entree.modele.enfants?.length) {
    svg = dispositionVersSvg(disposerEnLigne(instancier(entree.modele)), taille === 'grand' ? 6 : 4, 1);
  } else {
    const type = typeElement(entree.modele.type);
    const symbole = type && trouverSymbole(type.symbole);
    if (type && symbole) {
      // Propriétés textuelles dans la langue choisie (nom d'un module, texte…), comme une fois posé.
      const options = optionsCompletes(symbole, type.optionsSymbole(proprietesCompletes(type, instancier(entree.modele).proprietes)));
      svg = dessinVersSvg(symbole.dessiner(options), { pixelsParMm: { petit: 4, moyen: 7, grand: 9 }[taille], marge: 0.8 });
    }
  }
  apercus.set(cle, svg);
  return svg;
}

/** Délai du survol avant d'afficher la fiche détaillée (le nom s'affiche tout de suite). */
const DELAI_FICHE = 700;

/** Fiche affichée au survol prolongé d'une entrée : dessin en grand, ce que c'est, ses caractéristiques. */
function FicheSurvol({ entree, haut, gauche }: { entree: ElementPalette; haut: number; gauche: number }) {
  const origine = origineEntree(entree);
  // Fiche gardée dans l'écran d'après sa vraie hauteur (avant : 300 px supposés, la fiche de la
  // prise hermétique sortait par le bas d'une demi-tablette debout, essai du 23/11/2026).
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ top: Math.max(8, Math.min(haut, window.innerHeight - 300)), left: gauche });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const top = Math.max(8, Math.min(haut, window.innerHeight - el.offsetHeight - 8));
    const left = Math.max(8, Math.min(gauche, window.innerWidth - el.offsetWidth - 8));
    setPlace((p) => (p.top === top && p.left === left ? p : { top, left }));
  }, [haut, gauche, entree]);
  return (
    <div ref={ref} className="carte-survol" style={place} role="tooltip">
      <h3>{nomEntree(entree)}</h3>
      {entree.aussi && <p className="carte-survol-aide">{t('Aussi appelé : {aussi}', { aussi: t(entree.aussi) })}</p>}
      <div className="carte-survol-dessin" dangerouslySetInnerHTML={{ __html: apercu(entree, 'grand') }} />
      <ul>
        {descriptionEntree(entree).map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      {origine && (
        <span className={`badge badge-${origine}`}>
          {origine === 'rgie' ? t('Symbole du tableau 2.23 du RGIE') : t('Symbole expliqué dans la légende')}
        </span>
      )}
      <p className="carte-survol-aide">{t('Cliquez pour le choisir, puis cliquez sur un point orange du schéma.')}</p>
    </div>
  );
}

/** Liste d'un réglage de la bibliothèque : texte réduit si son choix n'y tient pas (texte d'Android agrandi). */
function ListeReglage({
  valeur,
  choix,
  changer,
}: {
  valeur: string;
  choix: readonly { valeur: string; texte: string }[];
  changer: (v: string) => void;
}) {
  const liste = useRef<HTMLSelectElement>(null);
  useTexteListeAjuste(liste, choix.find((o) => o.valeur === valeur)?.texte ?? choix[0]?.texte ?? '');
  return (
    <select ref={liste} value={valeur} onChange={(e) => changer(e.target.value)}>
      {choix.map((o) => (
        <option key={o.valeur} value={o.valeur}>
          {o.texte}
        </option>
      ))}
    </select>
  );
}

function normaliser(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
}

type Survol = (entree: ElementPalette | null, evt?: MouseEvent<HTMLElement>) => void;

/** Clic droit ou appui long sur un symbole de la bibliothèque : le mien (renommer, déplacer…) ou un prévu (modifier, cacher). */
const gerer = (e: ElementPalette) => ouvrirFenetreSymbole(e.perso ? { genre: 'mien', id: e.id } : { genre: 'prevu', entree: e });

/** Résultats de la recherche : dessin et nom de chaque entrée. */
function ListeEntrees({
  elements,
  outil,
  prendre,
  survoler,
}: {
  elements: readonly ElementPalette[];
  outil: ElementPalette | null;
  prendre: (e: ElementPalette) => void;
  survoler: Survol;
}) {
  return (
    <ul className="palette-elements">
      {elements.map((e) => (
        <li key={e.id}>
          <button
            type="button"
            className={outil?.id === e.id ? 'choisi' : undefined}
            onClick={() => prendre(e)}
            onMouseEnter={(evt) => survoler(e, evt)}
            onMouseLeave={() => survoler(null)}
          >
            <span className="palette-apercu" dangerouslySetInnerHTML={{ __html: apercu(e) }} />
            <span>{nomEntree(e)}</span>
          </button>
        </li>
      ))}
      {elements.length === 0 && <li className="palette-vide">{t('Aucun élément trouvé.')}</li>}
    </ul>
  );
}

/**
 * Grand dessin d'une entrée (son nom sert d'étiquette pour le lecteur d'écran) ; sous un
 * disjoncteur ou un différentiel, un petit texte dit lequel c'est.
 */
function BoutonDessin({
  entree,
  choisi,
  prendre,
  survoler,
  clicDroit,
  legende: texte,
  affichage = 'dessins',
}: {
  entree: ElementPalette;
  choisi: boolean;
  prendre: (e: ElementPalette) => void;
  survoler: Survol;
  clicDroit?: (e: ElementPalette) => void;
  /** Texte sous le dessin (menu en cascade) ; sinon le nom, ou celui des disjoncteurs et différentiels. */
  legende?: string;
  affichage?: Affichage;
}) {
  const legende = texte ?? (affichage === 'dessins' ? legendeEntree(entree) : nomEntree(entree));
  return (
    <button
      type="button"
      className={`palette-dessin${choisi ? ' choisi' : ''}${entree.perso ? ' palette-perso' : ''}`}
      onContextMenu={
        clicDroit &&
        ((evt) => {
          evt.preventDefault();
          survoler(null);
          clicDroit(entree);
        })
      }
      aria-label={nomEntree(entree)}
      aria-pressed={choisi}
      onClick={() => prendre(entree)}
      onMouseEnter={(evt) => survoler(entree, evt)}
      onMouseLeave={() => survoler(null)}
    >
      <span className="palette-dessin-svg" dangerouslySetInnerHTML={{ __html: apercu(entree, 'moyen') }} />
      {legende && <small className="palette-legende">{legende}</small>}
    </button>
  );
}

/**
 * Bibliothèque : une colonne d'icônes (une par catégorie, son nom au survol) ; un clic ouvre la
 * liste des symboles de la catégorie, un 2e clic sur la même icône la referme pour laisser plus
 * de place au schéma.
 */
/** Case du haut de chaque tiroir réglable, qui ouvre tous ses modèles. */
// liste-a-traduire (affichée avec t())
const TOUS_LES_MODELES: Readonly<Record<GenreReglage, string>> = {
  disjoncteur: 'Tous les disjoncteurs',
  differentiel: 'Tous les différentiels',
  cable: 'Tous les câbles',
};

/** Titre du bloc où l'on règle soi-même son disjoncteur, son différentiel ou son câble. */
// liste-a-traduire (affichée avec t())
const A_REGLER: Readonly<Record<GenreReglage, string>> = {
  disjoncteur: 'Régler son disjoncteur',
  differentiel: 'Régler son différentiel',
  cable: 'Choisir son câble',
};

export function Palette({
  outil,
  choisir,
  fermer = 0,
}: {
  outil: ElementPalette | null;
  choisir: (e: ElementPalette | null) => void;
  /** Change à chaque clic dans le vide du schéma : la liste se referme (icônes seules). */
  fermer?: number;
}) {
  const [categorie, setCategorie] = useState<string | null>(null);
  const [variantes, setVariantesSeules] = useState<LignePalette | null>(null);
  // Menu en cascade (câbles) : cases ouvertes, de la colonne principale à la plus à droite.
  const [cascade, setCascade] = useState<NiveauCascade[]>([]);
  const setVariantes = (l: LignePalette | null) => {
    setVariantesSeules(l);
    setCascade([]);
  };
  const [recherche, setRecherche] = useState('');
  const [fiche, setFiche] = useState<{ entree: ElementPalette; haut: number; gauche: number } | null>(null);
  const [bulle, setBulle] = useState<{ nom: string; haut: number; gauche: number } | null>(null);
  const champRecherche = useRef<HTMLInputElement>(null);
  const bibliotheque = useRef<HTMLElement>(null);
  const minuterie = useRef<number | undefined>(undefined);
  const maBibliotheque = useMaBibliotheque();
  const [affichage, setAffichageSeul] = useState<Affichage>(lireAffichage);
  const setAffichage = (a: Affichage) => {
    setAffichageSeul(a);
    try {
      localStorage.setItem(CLE_AFFICHAGE, a);
    } catch {
      // Mémoire indisponible : l'affichage vaut pour cette séance.
    }
  };
  const [reglages, setReglages] = useState(lireReglagesTiroirs);
  const resultats = useMemo(() => {
    if (!recherche.trim()) return [];
    const mots = normaliser(recherche).split(/\s+/);
    return entreesAvecPerso(maBibliotheque).filter((e) =>
      mots.every((m) => normaliser(`${e.nom} ${e.aussi ?? ''} ${nomEntree(e)} ${e.aussi ? t(e.aussi) : ''}`).includes(m)),
    );
  }, [recherche, maBibliotheque]);
  const cat = CATEGORIES.find((c) => c.id === categorie);
  const copies = useEditeur((e) => e.copies);
  const recueil = categorie === 'copies' ? categorie : null;
  // Dossiers de la catégorie avec mes symboles (et sans les symboles prévus que j'ai cachés).
  const groupes: GroupePalette[] = useMemo(() => (cat ? groupesAvecPerso(cat, maBibliotheque) : []), [cat, maBibliotheque]);
  const lignes = useMemo(() => groupes.map(lignesDe), [groupes]);
  // Colonne ouverte relue dans la bibliothèque du moment : un symbole ajouté, supprimé ou remis
  // pendant qu'elle est ouverte y apparaît ou en disparaît tout de suite.
  const variantesAJour = useMemo(() => {
    if (!variantes) return null;
    if (variantes.tete.id.startsWith('modeles-')) {
      // Modèles courants d'un tiroir réglable (disjoncteurs, différentiels).
      const g = groupes.find((x) => `modeles-${x.reglage}` === variantes.tete.id);
      return g ? { ...variantes, variantes: g.elements } : null;
    }
    if (variantes.tete.id.startsWith('dossier-')) {
      const g = groupes.find((x) => `dossier-${x.nom}` === variantes.tete.id);
      return g ? { ...variantes, variantes: g.elements } : null;
    }
    return lignes.flat().find((l) => l.tete.id === variantes.tete.id) ?? null;
  }, [variantes, groupes, lignes]);

  useEffect(() => {
    if (!fermer) return;
    setCategorie(null);
    setRecherche('');
    setVariantesSeules(null);
    setCascade([]);
  }, [fermer]);

  // Échap referme la colonne des variantes (ou la dernière colonne de la cascade).
  useEffect(() => {
    if (!variantes && cascade.length === 0) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setVariantesSeules(null);
      setCascade((c) => c.slice(0, -1));
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [variantes, cascade]);

  /** Une case de cascade : son dessin et, s'il y a une suite, la flèche qui ouvre la colonne suivante. */
  const caseCascade = (n: NiveauCascade, niveau: number) => {
    const ouverte = cascade[niveau] === n;
    return (
      <li key={n.nom} className={`palette-ligne${ouverte ? ' ouverte' : ''}`}>
        <BoutonDessin
          entree={n.entree}
          choisi={outil?.id === n.entree.id}
          prendre={prendre}
          survoler={survoler}
          legende={t(n.nom)}
          affichage={AFFICHAGES[0]!.id}
        />
        {n.suite && (
          <button
            type="button"
            className="palette-fleche"
            aria-label={t('Suite : {nom}', { nom: t(n.nom) })}
            aria-expanded={ouverte}
            onClick={() => {
              setBulle(null);
              setVariantesSeules(null);
              setCascade(ouverte ? cascade.slice(0, niveau) : [...cascade.slice(0, niveau), n]);
            }}
            onMouseEnter={bulleSur(tn(n.suite.length, '{n} choix', '{n} choix'))}
            onMouseLeave={() => setBulle(null)}
          >
            <ChevronRight size={16} />
          </button>
        )}
      </li>
    );
  };
  // Colonnes de la cascade côte à côte ; sur un écran étroit (Fold), elles se chevauchent pour que
  // la dernière (celle où l'on choisit) reste entière à l'écran.
  const pasCascade = (() => {
    if (cascade.length < 2) return 210;
    const place = window.innerWidth - (bibliotheque.current?.getBoundingClientRect().right ?? 0);
    return Math.max(0, Math.min(210, (place - 210) / (cascade.length - 1)));
  })();
  useEffect(() => () => window.clearTimeout(minuterie.current), []);
  // Colonne changée ou refermée : le symbole survolé n'est plus là pour dire que la souris l'a
  // quitté, sa bulle et sa fiche restaient affichées sur le schéma (trouvé le 24/12/2026).
  useEffect(() => {
    window.clearTimeout(minuterie.current);
    setFiche(null);
    setBulle(null);
  }, [categorie, variantes]);

  const bulleSur = (nom: string) => (evt: MouseEvent<HTMLElement>) => {
    const r = evt.currentTarget.getBoundingClientRect();
    setBulle({ nom, haut: r.top + r.height / 2, gauche: r.right + 8 });
  };

  /** Survol d'un symbole : son nom tout de suite, sa fiche détaillée après un moment. */
  const survoler: Survol = (entree, evt) => {
    window.clearTimeout(minuterie.current);
    setFiche(null);
    if (!entree || !evt) {
      setBulle(null);
      return;
    }
    const r = evt.currentTarget.getBoundingClientRect();
    setBulle({ nom: nomEntree(entree), haut: r.top + r.height / 2, gauche: r.right + 8 });
    minuterie.current = window.setTimeout(() => {
      setBulle(null);
      setFiche({ entree, haut: r.top, gauche: r.right + 10 });
    }, DELAI_FICHE);
  };

  const prendre = (e: ElementPalette) => {
    survoler(null);
    setVariantes(null);
    // L'élément choisi, la bibliothèque se replie (seules les icônes restent) : le schéma garde
    // toute la place pour le poser, autant de fois que voulu.
    if (outil?.id !== e.id) {
      setCategorie(null);
      setRecherche('');
      setCascade([]);
    }
    choisir(outil?.id === e.id ? null : e);
  };

  /**
   * Tiroir réglable (disjoncteur, différentiel, câble) : en haut, une case bien visible « Tous les
   * disjoncteurs » (ou différentiels, câbles) qui ouvre tous les modèles ; en dessous, un seul dessin,
   * celui des réglages choisis juste sous lui (demande du 11/11 soir : la petite flèche ne se voyait pas).
   */
  const tiroirRegle = (g: GroupePalette) => {
    const genre = g.reglage!;
    const valeurs = reglages[genre];
    const entree = entreeReglee(genre, valeurs);
    const tous = TOUS_LES_MODELES[genre];
    const racineCables: NiveauCascade | null = g.cascade ? { nom: tous, entree, suite: g.cascade } : null;
    const ouverte = racineCables ? cascade[0]?.nom === racineCables.nom : variantes?.tete.id === `modeles-${genre}`;
    const regler = (cle: string, brut: string) => {
      const x = CHAMPS[genre]
        .find((c) => c.cle === cle)!
        .choix(valeurs)
        .find((v) => String(v) === brut);
      if (x === undefined) return;
      const suite = { ...reglages, [genre]: corriger(genre, { ...valeurs, [cle]: x }) };
      setReglages(suite);
      garderReglagesTiroirs(suite);
      // Élément déjà choisi avec ce tiroir : il suit le nouveau réglage, sans repasser par la liste.
      if (outil?.reglage?.genre === genre) choisir(entreeReglee(genre, suite[genre]));
    };
    return (
      <ul key={g.nom} className="palette-groupe palette-regle" aria-label={t(g.nom)}>
        <li className={`palette-ligne${g.elements.some((v) => v.id === outil?.id) ? ' choisie' : ''}${ouverte ? ' ouverte' : ''}`}>
          <button
            type="button"
            className="palette-dessin palette-dossier palette-tous"
            aria-expanded={ouverte}
            onClick={() => {
              setBulle(null);
              if (racineCables) {
                setVariantesSeules(null);
                setCascade(ouverte ? [] : [racineCables]);
              } else setVariantes(ouverte ? null : { tete: { ...entree, id: `modeles-${genre}`, nom: t(tous) }, variantes: g.elements });
            }}
          >
            <Folder size={22} strokeWidth={1.5} />
            <span className="palette-legende">{t(tous)}</span>
          </button>
          <ChevronRight size={16} className="palette-fleche-dossier" />
        </li>
        {/* Le bloc « à régler soi-même », bien séparé de « Tous les… » (demande du 11/11 soir). */}
        <li className="palette-bloc palette-bloc-titre">{t(A_REGLER[genre])}</li>
        <li className={`palette-ligne palette-bloc${outil?.reglage?.genre === genre ? ' choisie' : ''}`}>
          <BoutonDessin entree={entree} choisi={outil?.id === entree.id} prendre={prendre} survoler={survoler} affichage={affichage} />
        </li>
        <li className="palette-reglages palette-bloc palette-bloc-bas">
          {CHAMPS[genre]
            .filter((c) => !c.visible || c.visible(valeurs))
            .map((c) => {
              const choix = c.choix(valeurs).map((x) => ({ x, texte: c.texte(x) }));
              // Un choix au nom long (« Interrupteur différentiel », « Encastré sous tube ») prend
              // toute la largeur, sinon il est coupé net dans sa demi-case.
              const large = choix.some((o) => o.texte.length > 14);
              return (
                <label key={c.cle} className={large ? 'large' : undefined}>
                  <span>{t(c.nom)}</span>
                  <ListeReglage
                    valeur={String(valeurs[c.cle])}
                    choix={choix.map((o) => ({ valeur: String(o.x), texte: o.texte }))}
                    changer={(v) => regler(c.cle, v)}
                  />
                </label>
              );
            })}
        </li>
      </ul>
    );
  };

  return (
    <aside ref={bibliotheque} className="palette" aria-label={t('Bibliothèque des éléments')}>
      <nav className="palette-rail" aria-label={t('Catégories')}>
        <button
          type="button"
          aria-label={t('Rechercher un élément')}
          onClick={() => {
            if (!categorie) setCategorie(CATEGORIE_DE_DEPART);
            setTimeout(() => champRecherche.current?.focus());
          }}
          onMouseEnter={bulleSur(t('Rechercher un élément'))}
          onMouseLeave={() => setBulle(null)}
        >
          <Search size={20} />
        </button>
        {CATEGORIES.map((c) => {
          const icone = ENTREES.find((x) => x.id === c.icone);
          return (
            <button
              key={c.id}
              type="button"
              aria-label={t(c.nom)}
              aria-pressed={c.id === categorie && !recherche.trim()}
              onClick={() => {
                setRecherche('');
                setVariantes(null);
                setCategorie(c.id === categorie && !recherche.trim() ? null : c.id);
              }}
              onMouseEnter={bulleSur(t(c.nom))}
              onMouseLeave={() => setBulle(null)}
            >
              <span className="palette-rail-icone" dangerouslySetInnerHTML={{ __html: icone ? apercu(icone) : '' }} />
            </button>
          );
        })}
        {(
          [
            { id: 'copies', nom: t('Symboles copiés ({n} derniers)', { n: MAX_COPIES }), Icone: ClipboardCopy, nombre: copies.length },
          ] as const
        ).map(({ id, nom, Icone, nombre }) => (
          <button
            key={id}
            type="button"
            className="palette-rail-recueil"
            aria-label={t('Symboles copiés')}
            aria-pressed={categorie === id && !recherche.trim()}
            onClick={() => {
              setRecherche('');
              setVariantes(null);
              setCategorie(categorie === id && !recherche.trim() ? null : id);
            }}
            onMouseEnter={bulleSur(nom)}
            onMouseLeave={() => setBulle(null)}
          >
            <Icone size={20} />
            {nombre > 0 && <span className="palette-rail-nombre">{nombre}</span>}
          </button>
        ))}
      </nav>
      {(cat || recueil) && (
        <div className="palette-panneau">
          <div className="palette-entete">
            <input
              ref={champRecherche}
              type="search"
              className="palette-recherche"
              placeholder={t('Rechercher un élément')}
              value={recherche}
              onChange={(e) => {
                setVariantes(null);
                setRecherche(e.target.value);
              }}
            />
            <button
              type="button"
              className="icone"
              aria-label={t('Fermer la bibliothèque')}
              title={t('Fermer la bibliothèque (seules les icônes restent)')}
              onClick={() => {
                setRecherche('');
                setVariantes(null);
                setCategorie(null);
              }}
            >
              <PanelLeftClose size={18} />
            </button>
          </div>
          <div className="palette-affichage" role="group" aria-label={t('Affichage de la bibliothèque')}>
            {AFFICHAGES.map(({ id, nom, Icone }) => (
              <button
                key={id}
                type="button"
                className="icone"
                aria-label={t(nom)}
                title={t(nom)}
                aria-pressed={affichage === id}
                onClick={() => setAffichage(id)}
              >
                <Icone size={16} />
              </button>
            ))}
          </div>
          {recherche.trim() ? (
            <div className="palette-defilement">
              <ListeEntrees elements={resultats} outil={outil} prendre={prendre} survoler={survoler} />
            </div>
          ) : recueil ? (
            <div className="palette-defilement palette-symboles" aria-label={t('Symboles copiés')}>
              <ul className="palette-groupe">
                {copies.map((x) => (
                  <li key={x.id} className="palette-ligne">
                    <BoutonDessin entree={x} choisi={outil?.id === x.id} prendre={prendre} survoler={survoler} affichage={affichage} />
                  </li>
                ))}
              </ul>
              <p className="palette-vide">
                {copies.length
                  ? t('Les dernières copies de cette séance.')
                  : t(
                      'Aucun symbole copié : sélectionnez un symbole sur le schéma, puis « Copier » (Ctrl + C). Un 2e clic sur le symbole copie toute sa branche.',
                    )}
              </p>
            </div>
          ) : (
            cat && (
              <div className={`palette-defilement palette-symboles palette-${affichage}`} aria-label={t(cat.nom)}>
                {affichage !== 'dessins' && <h2 className="palette-titre">{t(cat.nom)}</h2>}
                {lignes.map((groupe, i) => [
                  affichage !== 'dessins' && !groupes[i]!.dossier && (
                    <h3 key={`titre-${groupes[i]!.nom}`} className="palette-titre-groupe">
                      {groupes[i]!.perso ? groupes[i]!.nom : t(groupes[i]!.nom)}
                    </h3>
                  ),
                  groupes[i]!.reglage ? (
                    tiroirRegle(groupes[i]!)
                  ) : groupes[i]!.dossier ? (
                    <ul key={groupes[i]!.nom} className="palette-groupe" aria-label={t(groupes[i]!.nom)}>
                      {(() => {
                        // Dossier : une seule case ; un clic montre tous ses symboles à droite.
                        const g = groupes[i]!;
                        const ouvert = variantes?.tete.id === `dossier-${g.nom}`;
                        const dedans = g.elements.some((v) => v.id === outil?.id);
                        return (
                          <li className={`palette-ligne${dedans ? ' choisie' : ''}${ouvert ? ' ouverte' : ''}`}>
                            <button
                              type="button"
                              className="palette-dessin palette-dossier"
                              aria-label={t('Dossier : {nom}', { nom: nomDossier(g.nom) })}
                              aria-expanded={ouvert}
                              onClick={() => {
                                setBulle(null);
                                setVariantes(
                                  ouvert
                                    ? null
                                    : {
                                        tete: { ...g.elements[0]!, id: `dossier-${g.nom}`, nom: nomDossier(g.nom) },
                                        variantes: g.elements,
                                      },
                                );
                              }}
                              onMouseEnter={bulleSur(tn(g.elements.length, '{n} symbole', '{n} symboles'))}
                              onMouseLeave={() => setBulle(null)}
                            >
                              <Folder size={30} strokeWidth={1.5} />
                              <small className="palette-legende">{nomDossier(g.nom)}</small>
                            </button>
                            <ChevronRight size={16} className="palette-fleche-dossier" />
                          </li>
                        );
                      })()}
                    </ul>
                  ) : groupes[i]!.cascade ? (
                    <ul key={groupes[i]!.nom} className="palette-groupe" aria-label={t(groupes[i]!.nom)}>
                      {groupes[i]!.cascade!.map((n) => caseCascade(n, 0))}
                    </ul>
                  ) : (
                    <ul key={groupes[i]!.nom} className="palette-groupe" aria-label={t(groupes[i]!.nom)}>
                      {groupe.map((l) => {
                        const ouverte = variantes?.tete.id === l.tete.id;
                        const dedans = l.variantes.some((v) => v.id === outil?.id);
                        return (
                          <li key={l.tete.id} className={`palette-ligne${dedans ? ' choisie' : ''}${ouverte ? ' ouverte' : ''}`}>
                            <BoutonDessin
                              entree={l.tete}
                              choisi={outil?.id === l.tete.id}
                              prendre={prendre}
                              survoler={survoler}
                              clicDroit={gerer}
                              affichage={affichage}
                            />
                            {l.variantes.length > 1 && (
                              <button
                                type="button"
                                className="palette-fleche"
                                aria-label={t('Variantes : {nom}', { nom: nomEntree(l.tete) })}
                                aria-expanded={ouverte}
                                onClick={() => {
                                  setBulle(null);
                                  setVariantes(ouverte ? null : l);
                                }}
                                onMouseEnter={bulleSur(tn(l.variantes.length, '{n} variante', '{n} variantes'))}
                                onMouseLeave={() => setBulle(null)}
                              >
                                <ChevronRight size={16} />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ),
                ])}
              </div>
            )
          )}
        </div>
      )}
      {variantesAJour && cat && !recherche.trim() && (
        <div
          className="palette-variantes"
          role="group"
          aria-label={t('Variantes : {nom}', {
            nom: /^(dossier|modeles)-/.test(variantesAJour.tete.id) ? variantesAJour.tete.nom : nomEntree(variantesAJour.tete),
          })}
        >
          <ul>
            {variantesAJour.variantes.map((v) => (
              <li key={v.id}>
                <BoutonDessin
                  entree={v}
                  choisi={outil?.id === v.id}
                  prendre={prendre}
                  survoler={survoler}
                  clicDroit={gerer}
                  affichage={affichage}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {cat &&
        !recherche.trim() &&
        cascade.map((n, i) => (
          <div
            key={n.nom + i}
            className="palette-variantes"
            style={{ left: `calc(100% + ${i * pasCascade}px)` }}
            role="group"
            aria-label={t('Choix : {nom}', { nom: t(n.nom) })}
          >
            <ul>{n.suite!.map((x) => caseCascade(x, i + 1))}</ul>
          </div>
        ))}
      {bulle && (
        <div
          className="palette-bulle"
          role="tooltip"
          style={{ top: bulle.haut, left: bulle.gauche, maxWidth: `calc(100vw - ${Math.round(bulle.gauche) + 8}px)` }}
        >
          {bulle.nom}
        </div>
      )}
      {fiche && <FicheSurvol entree={fiche.entree} haut={fiche.haut} gauche={fiche.gauche} />}
    </aside>
  );
}
