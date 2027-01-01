// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Nouvelle version prête (mises à jour automatiques, 24/11/2026) : un petit bandeau le dit. Sur
// l'ordinateur, elle s'installe seule à la fermeture du programme ; « Installer maintenant » le fait
// tout de suite. Sur Android, « Télécharger » ouvre le fichier dans le navigateur.

import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { ATTENTE_PREMIERE, ATTENTE_SUIVANTES, chercherMiseAJour, installerMiseAJour, type MiseAJour } from '../config/mises-a-jour';
import { demander } from './commandes-fichier';
import { afficherMessage, travailNonEnregistre } from './etat';
import { autreFenetreOuverte, oublierReprise } from './sauvegardes';
import { t } from '../langues';

export function BandeauMiseAJour() {
  const [trouvee, setTrouvee] = useState<MiseAJour | null>(null);
  const [cache, setCache] = useState(false);
  useEffect(() => {
    if (trouvee) return;
    let fini = false;
    const chercher = async () => {
      const m = await chercherMiseAJour();
      if (m && !fini) setTrouvee(m);
    };
    const premier = window.setTimeout(() => void chercher(), ATTENTE_PREMIERE);
    const suivants = window.setInterval(() => void chercher(), ATTENTE_SUIVANTES);
    return () => {
      fini = true;
      window.clearTimeout(premier);
      window.clearInterval(suivants);
    };
  }, [trouvee]);
  if (!trouvee || cache) return null;
  const android = trouvee.source === 'android';
  const installer = async () => {
    if (!android) {
      if (await autreFenetreOuverte()) {
        afficherMessage(t('Fermez d’abord les autres fenêtres d’UniPos Plan : la mise à jour les fermerait.'), 'erreur');
        return;
      }
      if (travailNonEnregistre() && !(await demander(t('Le dossier n’est pas enregistré. Fermer quand même ?'), t('Fermer')))) return;
      oublierReprise();
    }
    try {
      await installerMiseAJour(trouvee);
    } catch {
      afficherMessage(t('La mise à jour n’a pas pu être lancée. Elle sera de nouveau préparée au prochain démarrage.'), 'erreur');
    }
  };
  return (
    <div className="bandeau-mise-a-jour" role="status">
      <p>
        {android
          ? t('Une nouvelle version d’UniPos Plan ({version}) est disponible.', { version: trouvee.version })
          : t('Une nouvelle version d’UniPos Plan ({version}) est prête. Elle s’installe seule quand vous fermez le programme.', {
              version: trouvee.version,
            })}
      </p>
      <button type="button" className="bouton-principal" onClick={() => void installer()}>
        <Download size={16} />
        {android ? t('Télécharger') : t('Installer maintenant')}
      </button>
      <button type="button" className="icone" onClick={() => setCache(true)} aria-label={t('Fermer le message')}>
        <X size={16} />
      </button>
    </div>
  );
}
