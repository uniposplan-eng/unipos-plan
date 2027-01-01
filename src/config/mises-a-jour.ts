// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mises à jour automatiques (décision du 20/11/2026, mises en place le 24/11/2026).
// - Ordinateur : la partie Rust (src-tauri/src/mises_a_jour.rs) cherche la nouvelle version dans le
//   OneDrive de l'auteur, puis sur GitHub, vérifie sa signature et la prépare ; elle s'installe
//   seule à la fermeture du programme, ou tout de suite par « Installer maintenant ».
// - Android : la page demande à GitHub la dernière version publiée ; si elle est plus récente, le
//   bouton ouvre son adresse dans le navigateur, qui la télécharge, et Android demande un toucher
//   pour l'installer (règle d'Android hors Play Store). Avant la publication, GitHub ne répond rien :
//   la tablette et le Fold se mettent à jour par le câble (npm run android).
// - Play Store : Google interdit toute autre mise à jour que la sienne ; la version faite pour lui
//   (node outils/android-publication.mjs --play) est fabriquée sans cette recherche.

import { VERSION } from './produit';

export interface MiseAJour {
  version: string;
  notes: string;
  /** « onedrive », « github » (ordinateur) ou « android ». */
  source: string;
  /** Android : adresse du fichier à télécharger. */
  adresse?: string;
}

/** Dépôt GitHub de la publication (compte de l'auteur). */
export const DEPOT_GITHUB = 'uniposplan-eng/unipos-plan';
/** Première recherche peu après le démarrage, puis toutes les deux heures. */
export const ATTENTE_PREMIERE = 8_000;
export const ATTENTE_SUIVANTES = 2 * 60 * 60 * 1000;

/** Version fabriquée pour le Play Store (fixé à la fabrication). */
const POUR_PLAY_STORE = import.meta.env.VITE_MAGASIN === 'play';

const enTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const surAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

/** « 1.2.3 » plus récente que « 1.2.0 » ? (chiffres seulement ; autre chose : non). */
export function plusRecente(version: string, actuelle: string): boolean {
  const lire = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim())?.slice(1).map(Number);
  const a = lire(version);
  const b = lire(actuelle);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

interface Publication {
  tag_name?: unknown;
  body?: unknown;
  assets?: { name?: unknown; browser_download_url?: unknown }[];
}

/** Android : dernière version publiée sur GitHub, si elle est plus récente et a son fichier .apk. */
export function lirePublication(p: Publication, actuelle: string): MiseAJour | null {
  const version = typeof p.tag_name === 'string' ? p.tag_name.replace(/^v/, '') : '';
  if (!plusRecente(version, actuelle)) return null;
  const apk = (p.assets ?? []).find(
    (a) =>
      typeof a.name === 'string' && a.name.endsWith('.apk') && !a.name.includes('emulateur') && typeof a.browser_download_url === 'string',
  );
  const adresse = apk?.browser_download_url as string | undefined;
  if (!adresse?.startsWith('https://github.com/')) return null;
  return { version, notes: typeof p.body === 'string' ? p.body : '', source: 'android', adresse };
}

/** Cherche une nouvelle version. Rien trouvé, pas d'Internet, pas publié : null, sans message. */
export async function chercherMiseAJour(): Promise<MiseAJour | null> {
  if (!enTauri()) return null;
  try {
    if (surAndroid()) {
      if (POUR_PLAY_STORE) return null;
      const r = await fetch(`https://api.github.com/repos/${DEPOT_GITHUB}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      return r.ok ? lirePublication((await r.json()) as Publication, VERSION) : null;
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return (await invoke<MiseAJour | null>('mise_a_jour_chercher')) ?? null;
  } catch {
    return null;
  }
}

/** Ordinateur : ferme, installe et rouvre le programme. Android : télécharge par le navigateur. */
export async function installerMiseAJour(m: MiseAJour): Promise<void> {
  if (m.source === 'android') {
    const pont = (window as unknown as { UniposAndroid?: { ouvrirAdresse(a: string): void } }).UniposAndroid;
    if (m.adresse) pont?.ouvrirAdresse(m.adresse);
    return;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('mise_a_jour_installer');
}
