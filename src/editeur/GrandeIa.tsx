// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet RGIE : ajouter l'IA plus complète (569 Mo), téléchargée une seule fois, seulement sur un clic
// (22/12/2026). Une ligne repliée, jamais une question ; pas montrée là où elle est déjà (ordinateurs de
// l'auteur, par OneDrive), ni sur un appareil sans assez de mémoire, ni sous Android ou Linux.
// Téléchargement : src-tauri/src/ia_grande.rs.

import { useCallback, useEffect, useState } from 'react';
import { enTauri } from './commandes-fichier';
import { assezDeMemoire } from '../rgie/ia-grande';
import { t } from '../langues';

export interface SuiviIa {
  etat: 'prete' | 'copie' | 'telechargement' | 'absente' | 'non';
  recus: number;
  total: number;
  erreur: 'internet' | 'indisponible' | 'disque' | 'abime' | null;
  effacable: boolean;
}

// liste-a-traduire (affichée avec t())
const ERREURS: Record<NonNullable<SuiviIa['erreur']>, string> = {
  internet: 'Le téléchargement s’est arrêté. Vérifiez Internet, puis reprenez : ce qui est déjà reçu est gardé.',
  indisponible: 'L’IA plus complète n’est pas disponible pour le moment. Réessayez plus tard.',
  disque: 'Impossible d’écrire sur le disque. Vérifiez la place libre, puis reprenez.',
  abime: 'Un morceau reçu était abîmé, il n’a pas été gardé. Reprenez le téléchargement.',
};

const appeler = async <T,>(commande: string): Promise<T> => (await import('@tauri-apps/api/core')).invoke<T>(commande);
const mo = (octets: number) => Math.round(octets / 1e6);

export function GrandeIa() {
  const [suivi, setSuivi] = useState<SuiviIa | null>(null);
  const lire = useCallback(
    () =>
      appeler<SuiviIa | null>('ia_grande_suivi')
        .then(setSuivi)
        .catch(() => setSuivi(null)),
    [],
  );
  const possible = enTauri() && assezDeMemoire();
  useEffect(() => {
    if (possible) void lire();
  }, [possible, lire]);
  const enCours = suivi?.etat === 'telechargement';
  useEffect(() => {
    if (!enCours) return;
    const minuterie = setInterval(() => void lire(), 1000);
    return () => clearInterval(minuterie);
  }, [enCours, lire]);

  if (!possible || !suivi || suivi.etat === 'non' || suivi.etat === 'copie') return null;
  if (suivi.etat === 'prete' && !suivi.effacable) return null;
  const faire = (commande: string) => void appeler(commande).then(lire, lire);
  const { recus, total } = suivi;
  const avancement = t('{recus} sur {total} Mo', { recus: mo(recus), total: mo(total) });
  return (
    <details className="grande-ia">
      <summary>
        {suivi.etat === 'prete' ? t('IA plus complète : installée') : t('IA plus complète, à télécharger')}
        {enCours && ` (${avancement})`}
      </summary>
      {suivi.etat === 'prete' ? (
        <>
          <p className="aide">{t('Elle répond à vos questions sur cet ordinateur, sans Internet.')}</p>
          <button type="button" className="bouton" onClick={() => faire('ia_grande_effacer')}>
            {t('L’effacer de cet ordinateur ({total} Mo)', { total: mo(total) })}
          </button>
        </>
      ) : (
        <>
          <p className="aide">
            {t(
              'Elle comprend mieux les questions que l’IA fournie avec le programme. Téléchargement de {total} Mo, une seule fois ; ensuite elle marche sans Internet et vos questions restent sur cet ordinateur. Pendant une question, elle utilise environ 2,6 Go de mémoire.',
              { total: mo(total) },
            )}
          </p>
          {suivi.erreur && !enCours && (
            <p className="message-erreur" role="alert">
              {t(ERREURS[suivi.erreur])}
            </p>
          )}
          {enCours ? (
            <>
              <progress value={recus} max={total} aria-label={avancement} />
              <button type="button" className="bouton" onClick={() => faire('ia_grande_arreter')}>
                {t('Arrêter')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="bouton" onClick={() => faire('ia_grande_telecharger')}>
                {recus > 0 ? t('Reprendre ({x})', { x: avancement }) : t('Télécharger ({total} Mo)', { total: mo(total) })}
              </button>
              {recus > 0 && (
                <button type="button" className="lien" onClick={() => faire('ia_grande_effacer')}>
                  {t('Effacer ce qui est déjà reçu')}
                </button>
              )}
            </>
          )}
        </>
      )}
    </details>
  );
}
