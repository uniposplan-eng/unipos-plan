// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Barre de gros boutons sous la ligne d'onglets : icône au-dessus, texte dessous, boutons
// rangés par groupes séparés d'un trait. Chaque onglet a la sienne.

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function BarreBoutons({ children, nom, className }: { children: ReactNode; nom: string; className?: string }) {
  return (
    <div className={`barre-boutons${className ? ` ${className}` : ''}`} role="toolbar" aria-label={nom}>
      {children}
    </div>
  );
}

/** Groupe de boutons ; `droite` le pousse au bout de la barre. */
export function Groupe({ children, droite }: { children: ReactNode; droite?: boolean }) {
  return <div className={`groupe-boutons${droite ? ' groupe-droite' : ''}`}>{children}</div>;
}

interface PropsBouton {
  icone: LucideIcon;
  texte: string;
  /** Nom lu par les lecteurs d'écran, s'il diffère du texte (ex. « Effacer la branche »). */
  nom?: string;
  titre?: string;
  actif?: boolean;
  desactive?: boolean;
  onClick?: () => void;
}

export function GrosBouton({ icone: Icone, texte, nom, titre, actif, desactive, onClick }: PropsBouton) {
  return (
    <button
      type="button"
      className="gros-bouton"
      aria-label={nom ?? texte}
      aria-pressed={actif === undefined ? undefined : actif}
      title={titre}
      disabled={desactive}
      onClick={onClick}
    >
      <Icone size={22} strokeWidth={1.7} aria-hidden />
      <span>{texte}</span>
    </button>
  );
}

/** Deux petits boutons l'un au-dessus de l'autre (ex. monter / descendre). */
export function PetitsBoutons({ children }: { children: ReactNode }) {
  return <div className="petits-boutons">{children}</div>;
}
