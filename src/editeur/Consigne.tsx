// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
import { t } from '../langues';

/**
 * Ce que l'outil en main attend, en bas de l'écran, avec le bouton qui le rend. Sur une tablette il n'y a pas de
 * touche Échap : sans ce bouton, rien ne disait comment arrêter (sa question du 29/12/2026).
 */
export function Consigne({ texte, arreter }: { texte: string; arreter: () => void }) {
  return (
    <>
      <span className="mode-dessin" title={texte}>
        {texte}
      </span>
      <button type="button" className="arreter-outil" title={t('Rendre ce qui est en main — Échap')} onClick={arreter}>
        {t('Arrêter')}
        <kbd>{t('Échap')}</kbd>
      </button>
    </>
  );
}
