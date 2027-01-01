// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Pages du dossier complet : journal des modifications et page de garde avec le sommaire. Les
// pages sont remplies de haut en bas par des « blocs » (titre, texte, tableau) ; un tableau coupé
// par la fin de la page reprend ses titres de colonnes sur la page suivante.

import { installateurEffectif } from '../modele/document';
import type { DocumentUnipos } from '../modele/types';
import { adresseEnLignes, dateBelge, GRIS, ligne, texte, tenir, TRAIT_CADRE, TRAIT_FIN, zoneUtile, type OptionsImpression } from './pages';
import { t } from '../langues';

export interface Colonne {
  titre: string;
  /** Part de la largeur de la page (0 à 1). */
  l: number;
}

export type Bloc =
  | { genre: 'titre'; t: string }
  | { genre: 'texte'; t: string; gras?: boolean; couleur?: string; taille?: number }
  | { genre: 'espace'; h: number }
  | { genre: 'entete'; colonnes: Colonne[] }
  | { genre: 'rangee'; colonnes: Colonne[]; valeurs: string[] };

const HAUTEURS = { titre: 8, texte: 4.2, entete: 6.5, rangee: 5.5 };

function hauteur(b: Bloc): number {
  return b.genre === 'espace' ? b.h : b.genre === 'texte' ? (b.taille ?? 2.5) * 1.65 : HAUTEURS[b.genre];
}

/** Range les blocs sur autant de pages qu'il faut. */
export function mettreEnPages(blocs: readonly Bloc[], o: OptionsImpression): string[] {
  const z = zoneUtile(o.format);
  const pages: string[] = [];
  let s = '';
  let y = z.y;
  let entete: Bloc | undefined;
  const dessiner = (b: Bloc) => {
    if (b.genre === 'titre') {
      s += texte(z.x, y + 5, b.t, { taille: 3.6, gras: true });
    } else if (b.genre === 'texte') {
      const taille = b.taille ?? 2.5;
      s += texte(z.x, y + taille * 1.2, tenir(b.t, z.largeur, taille), { taille, gras: b.gras, couleur: b.couleur });
    } else if (b.genre === 'entete') {
      let x = z.x;
      for (const c of b.colonnes) {
        s += texte(x + 1.5, y + 4.2, tenir(c.titre.toUpperCase(), c.l * z.largeur - 2.5, 1.9), { taille: 1.9, gras: true, couleur: GRIS });
        x += c.l * z.largeur;
      }
      s += ligne(z.x, y + HAUTEURS.entete - 0.5, z.x + z.largeur, y + HAUTEURS.entete - 0.5, TRAIT_CADRE);
    } else if (b.genre === 'rangee') {
      let x = z.x;
      b.colonnes.forEach((c, k) => {
        const v = b.valeurs[k] ?? '';
        s += texte(x + 1.5, y + 3.8, tenir(v, c.l * z.largeur - 3, 2.5), { taille: 2.5, gras: k === 0 });
        x += c.l * z.largeur;
      });
      s += ligne(z.x, y + HAUTEURS.rangee, z.x + z.largeur, y + HAUTEURS.rangee, TRAIT_FIN, '#d1d5db');
    }
    y += hauteur(b);
  };
  const nouvellePage = () => {
    pages.push(s);
    s = '';
    y = z.y;
  };
  blocs.forEach((b, i) => {
    if (b.genre === 'entete') entete = b;
    else if (b.genre !== 'rangee') entete = undefined;
    // Un titre ou des titres de colonnes ne restent jamais seuls en bas de page.
    const suivant = blocs[i + 1];
    const besoin = hauteur(b) + (b.genre === 'titre' || b.genre === 'entete' ? (suivant ? hauteur(suivant) : 0) : 0);
    if (y + besoin > z.y + z.hauteur && y > z.y) {
      nouvellePage();
      if (b.genre === 'rangee' && entete) dessiner(entete);
    }
    if (b.genre === 'espace' && y === z.y) return;
    dessiner(b);
  });
  if (s || pages.length === 0) pages.push(s);
  return pages;
}

// ----- Journal des modifications -----

/** Lignes vides laissées à la fin du journal, pour noter à la main les modifications suivantes. */
const LIGNES_A_LA_MAIN = 6;

export function pagesJournal(doc: DocumentUnipos, o: OptionsImpression): string[] {
  const colonnes: Colonne[] = [
    { titre: t('Version'), l: 0.1 },
    { titre: t('Date'), l: 0.13 },
    { titre: t('Ce qui a été modifié'), l: 0.77 },
  ];
  const blocs: Bloc[] = [
    {
      genre: 'texte',
      t: t('Toute modification de l’installation électrique est notée dans le dossier de l’installation (RGIE Livre 1, 6.4.6.4 b.7).'),
      couleur: GRIS,
    },
    { genre: 'espace', h: 2 },
    { genre: 'entete', colonnes },
  ];
  for (const l of doc.infos.journal)
    blocs.push({ genre: 'rangee', colonnes, valeurs: [l.version || '—', l.date ? dateBelge(l.date) : '—', l.description || '—'] });
  for (let i = 0; i < LIGNES_A_LA_MAIN; i++) blocs.push({ genre: 'rangee', colonnes, valeurs: ['', '', ''] });
  return mettreEnPages(blocs, o);
}

// ----- Page de garde et sommaire -----

export interface EntreeSommaire {
  titre: string;
  debut: number;
  fin: number;
}

export function pageGarde(doc: DocumentUnipos, o: OptionsImpression, sommaire: readonly EntreeSommaire[]): string {
  const z = zoneUtile(o.format);
  const { infos } = doc;
  const milieu = z.x + z.largeur / 2;
  let s = texte(milieu, z.y + 18, t('DOSSIER DE L’INSTALLATION ÉLECTRIQUE'), { taille: 7, gras: true, ancre: 'middle' });
  // Un dossier fait seulement de multifilaire dessiné à la main : atelier, magasin… Le programme ne dit pas « domestique ».
  const autre = doc.multiLibre && o.multiLibre !== false && !o.schema;
  const quoi = autre
    ? t('Installation électrique à basse tension · RGIE Livre 1')
    : t('Installation domestique à basse tension · RGIE Livre 1');
  s += texte(milieu, z.y + 26, quoi, {
    taille: 3.2,
    couleur: GRIS,
    ancre: 'middle',
  });
  const lieu = infos.installation.memeAdresse ? infos.client.adresse : infos.installation.adresse;
  const lignes: [string, string][] = [
    [t('Propriétaire'), infos.client.nom],
    [t('Adresse de l’installation'), adresseEnLignes(lieu).join(', ')],
    [t('Code EAN'), infos.installation.ean],
    [
      t('Installateur'),
      [installateurEffectif(infos).nom, infos.installateur.tva ? `TVA ${infos.installateur.tva}` : ''].filter(Boolean).join(', '),
    ],
    [t('Version'), t('{numero} du {date}', { numero: infos.version.numero || '1', date: dateBelge(infos.version.date) })],
  ];
  const gauche = z.x + z.largeur * 0.18;
  let y = z.y + 40;
  for (const [nom, valeur] of lignes) {
    s += texte(gauche, y, nom, { taille: 3, couleur: GRIS });
    s += texte(gauche + 55, y, tenir(valeur || '—', z.largeur * 0.64 - 55, 3.4), { taille: 3.4, gras: nom === t('Propriétaire') });
    y += 6;
  }
  y += 6;
  s += texte(gauche, y, t('Sommaire'), { taille: 4, gras: true });
  s += ligne(gauche, y + 2, z.x + z.largeur * 0.82, y + 2, TRAIT_CADRE);
  y += 8;
  for (const e of sommaire) {
    if (y > z.y + z.hauteur - 2) break;
    s += texte(gauche, y, e.titre, { taille: 3.2 });
    s += texte(
      z.x + z.largeur * 0.82,
      y,
      e.debut === e.fin ? t('page {n}', { n: e.debut }) : t('pages {debut} à {fin}', { debut: e.debut, fin: e.fin }),
      {
        taille: 3.2,
        ancre: 'end',
      },
    );
    s += ligne(gauche, y + 1.8, z.x + z.largeur * 0.82, y + 1.8, TRAIT_FIN, '#e5e7eb');
    y += 6;
  }
  return s;
}
