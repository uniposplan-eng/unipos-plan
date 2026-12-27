// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles/base.css';
import './styles/editeur.css';
import { App } from './app/App';
import { preparerLangue } from './langues';
import { refaireDossierDeDepart } from './editeur/etat';
import { relireReglages } from './config/reglages';
import { chercherALEssai } from './config/a-l-essai';

/**
 * Texte agrandi dans les réglages d'Android : les lettres grossissent, mais pas les longueurs
 * écrites en « em » ou en « rem » (mesuré sur la tablette le 9/11/2026). Le taux est donné aux
 * styles (--zoom-texte) pour que les grilles serrées laissent plus de place au texte.
 */
function mesurerZoomTexte(): void {
  const essai = document.createElement('div');
  essai.style.cssText = 'position:absolute;visibility:hidden;font-size:100px';
  document.body.append(essai);
  const zoom = parseFloat(getComputedStyle(essai).fontSize) / 100;
  essai.remove();
  document.documentElement.style.setProperty('--zoom-texte', String(zoom > 0 ? zoom : 1));
}

// WebView d'Android trop ancienne (index.html) : son message reste affiché, le programme ne démarre pas.
const tropAncienne = (window as unknown as { uniposWebviewTropAncienne?: boolean }).uniposWebviewTropAncienne;
if (!tropAncienne) {
  mesurerZoomTexte();
  await preparerLangue();
  relireReglages(); // lus et faits avant que la langue soit connue
  refaireDossierDeDepart();
  void chercherALEssai();
  createRoot(document.getElementById('racine')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
