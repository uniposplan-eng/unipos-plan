// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Navigation entre l'éditeur et l'atelier des symboles, par l'adresse (#/atelier…).

import { useEffect, useState } from 'react';
import { NOM_PRODUIT } from '../config/produit';
import { Atelier } from '../atelier/Atelier';
import { Legende } from '../atelier/Legende';
import { Editeur, useFichiersRecus, useProtectionFermeture } from '../editeur/Editeur';
import { demarrerSauvegardesAuto } from '../editeur/sauvegardes';
import { t, useLangue } from '../langues';

function useAdresse(): string {
  const [adresse, setAdresse] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const suivre = () => setAdresse(window.location.hash || '#/');
    window.addEventListener('hashchange', suivre);
    return () => window.removeEventListener('hashchange', suivre);
  }, []);
  return adresse;
}

export function App() {
  const adresse = useAdresse();
  // Ici et pas dans l'éditeur : le dossier en cours reste protégé pendant qu'on regarde la légende ou l'atelier.
  useProtectionFermeture();
  useFichiersRecus();
  useEffect(demarrerSauvegardesAuto, []);
  // Changer de langue redessine tout le logiciel (le dossier en cours, gardé à part, ne bouge pas).
  const langue = useLangue();
  if (adresse === '#/legende') {
    document.title = `${t('Légende des symboles')} – ${NOM_PRODUIT}`;
    return <Legende key={langue} />;
  }
  if (adresse.startsWith('#/atelier')) {
    document.title = t('Atelier des symboles – {NOM_PRODUIT}', { NOM_PRODUIT });
    return <Atelier vue={adresse === '#/atelier/tableau' ? 'tableau' : 'catalogue'} />;
  }
  // L'éditeur reste monté hors de l'atelier : le dossier en cours est gardé en mémoire.
  return <Editeur key={langue} />;
}
