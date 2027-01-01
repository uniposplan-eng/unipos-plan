// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
// pas-traduire-fichier (aucun texte de l'interface : modèles, mots du RGIE)
//
// Texte du Livre 1 remis en paragraphes (22/12/2026) : le PDF coupe chaque phrase en lignes ; ici les lignes
// d'une même phrase sont recollées, puis groupées en blocs qui se comprennent seuls (une liste garde sa phrase
// d'annonce). Sert à montrer la phrase exacte qui répond à une question, et à chercher dedans.

import type { IndexRgie } from './livre';

export interface Paragraphe {
  /** Rang du titre (ix.titres) sous lequel il se trouve. */
  titre: number;
  /** Page du PDF et position dans le texte de cette page, où il commence. */
  page: number;
  debut: number;
  texte: string;
}

export interface Bloc {
  titre: number;
  page: number;
  debut: number;
  /** Paragraphes du bloc, dans l'ordre (la phrase d'annonce d'une liste est répétée en tête). */
  lignes: string[];
}

const PUCE = /^[−–•-]\s|^\d{1,2}[.)]\s|^[a-z]\)\s/;
/** Fin de phrase, de point de liste ou d'annonce : la ligne suivante est un autre paragraphe. */
const FINIE = /[.;:!?»"]$/;

/** Une phrase ne finit pas par ces petits mots : la ligne suivante la continue, même si elle est courte. */
const SUITE =
  /(?:,|(?:^|\s)(?:in|ohne|sans|zonder|de|du|des|la|le|les|un|une|et|ou|à|en|par|pour|avec|sur|dans|van|het|een|of|met|op|voor|der|die|das|den|dem|von|mit|und|oder|zu|für|bei|ein|eine|einem|einer|eines|einen|einzelnen|im|am|zum|zur|octobre|oktober|S))$/;

/** Pied de page de la partie 9, resté dans le texte en français et en néerlandais. */
const PIED = /^INSTALLATI(?:ONS|ES)\s.*(?:PARTIE|DEEL)\s+\d.*\|\s*\d+$/;

/** Une ligne coupée continue-t-elle la précédente ? */
function continue_(avant: string, ligne: string): boolean {
  if (PUCE.test(ligne) || /^(Tableau|Figure|Tabel|Figuur|Tabelle|Abbildung|Bild)\s/.test(ligne)) return false;
  if (/^[a-zà-öø-ÿ(≤×]/.test(ligne)) return true;
  // Ligne pleine sans point à la fin : la phrase continue, même par un chiffre ou une majuscule.
  return (avant.length > 62 && !FINIE.test(avant)) || SUITE.test(avant);
}

/** Colle deux morceaux de ligne ; un mot coupé par un tiret est refait (le français garde ses tirets vrais). */
function coller(avant: string, ligne: string, langue: string): string {
  if (/[\p{L}]-$/u.test(avant) && /^\p{Ll}/u.test(ligne)) {
    if (langue === 'fr') return avant + ligne;
    if (!/^(en|of|und|oder|bzw)\b/.test(ligne)) return avant.slice(0, -1) + ligne;
  }
  return `${avant} ${ligne}`;
}

const lettres = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Tout le Livre 1 en paragraphes, chacun sous son titre le plus précis (a., b. compris). */
export function paragraphesRgie(ix: IndexRgie): Paragraphe[] {
  const r: Paragraphe[] = [];
  let suivant = 0; // prochain titre à atteindre
  const positions = ix.titres.map((x) => ({ page: x.p, pos: Math.max(0, (ix.textes[x.p - 1] ?? '').indexOf(x.d)) }));
  // Un titre cité plus haut sur sa page (rare) : jamais avant le précédent.
  for (let i = 1; i < positions.length; i++) {
    const a = positions[i - 1]!;
    const b = positions[i]!;
    if (a.page === b.page && b.pos < a.pos) {
      const autre = (ix.textes[b.page - 1] ?? '').indexOf(ix.titres[i]!.d, a.pos + 1);
      b.pos = autre < 0 ? a.pos : autre;
    }
  }
  let titre = -1;
  let ouvert: Paragraphe | null = null;
  let derniere = ''; // dernière ligne lue, telle quelle
  /** Le texte est-il le titre de l'article, et rien d'autre ? */
  const finTitre = (texte: string, i: number): boolean => {
    const t = ix.titres[i];
    if (!t) return false;
    const l = lettres(texte);
    const fin = lettres(t.t);
    return l.endsWith(fin) && l.length < fin.length + lettres(t.n).length + 20;
  };
  const fermer = () => {
    if (ouvert && ouvert.titre >= 0) {
      ouvert.texte = ouvert.texte.replace(/\s+/g, ' ').trim();
      // Le titre lui-même n'est pas un paragraphe.
      if (lettres(ouvert.texte) && !finTitre(ouvert.texte, ouvert.titre)) r.push(ouvert);
    }
    ouvert = null;
  };
  ix.textes.forEach((tx, p) => {
    let o = 0;
    for (const brute of tx.split('\n')) {
      const debut = o;
      o += brute.length + 1;
      while (
        suivant < positions.length &&
        (positions[suivant]!.page < p + 1 || (positions[suivant]!.page === p + 1 && positions[suivant]!.pos <= debut))
      ) {
        fermer();
        titre = suivant++;
      }
      const ligne = brute.trim();
      if (!ligne || PIED.test(ligne)) continue;
      if (ouvert && continue_(derniere, ligne)) (ouvert as Paragraphe).texte = coller((ouvert as Paragraphe).texte, ligne, ix.langue);
      else {
        fermer();
        ouvert = { titre, page: p + 1, debut, texte: ligne };
      }
      derniere = ligne;
      // Titre lu en entier (même long, sans point) : ce qui suit est déjà le texte de l'article.
      if (ouvert && finTitre((ouvert as Paragraphe).texte, titre)) derniere = '.';
    }
  });
  fermer();
  return r;
}

/** Longueur visée d'un bloc, en lettres : assez pour se comprendre, assez court pour être montré. */
const BLOC = 650;

export function blocsRgie(paragraphes: readonly Paragraphe[]): Bloc[] {
  const r: Bloc[] = [];
  let i = 0;
  while (i < paragraphes.length) {
    const premier = paragraphes[i]!;
    const bloc: Bloc = { titre: premier.titre, page: premier.page, debut: premier.debut, lignes: [premier.texte] };
    let taille = premier.texte.length;
    let annonce = premier.texte.endsWith(':') ? premier.texte : '';
    i++;
    while (i < paragraphes.length && paragraphes[i]!.titre === premier.titre) {
      const x = paragraphes[i]!;
      const puce = PUCE.test(x.texte);
      if (taille + x.texte.length > BLOC && taille > 120) {
        // Une liste trop longue continue dans un autre bloc, avec sa phrase d'annonce.
        if (puce && annonce) {
          r.push({ ...bloc, lignes: [...bloc.lignes] });
          bloc.page = x.page;
          bloc.debut = x.debut;
          bloc.lignes = [annonce.length > 300 ? '… ' + annonce.slice(-300).replace(/^\S*\s/, '') : annonce];
          taille = bloc.lignes[0]!.length;
        } else break;
      }
      if (x.texte.endsWith(':') && !puce) annonce = x.texte;
      else if (!puce && annonce && !/^[^\p{L}]/u.test(x.texte)) annonce = '';
      bloc.lignes.push(x.texte);
      taille += x.texte.length;
      i++;
    }
    r.push(bloc);
  }
  return r;
}
