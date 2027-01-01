// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture de la nuit du 25/12/2026, fichiers et sauvegardes : travail à reprendre après un arrêt brutal,
// page « Légende », sauvegarde automatique ratée. Le vrai logiciel est affiché, avec une fausse partie Rust.

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nouveauDocument } from '../src/modele/document';
import { versTexte } from '../src/modele/fichier';

type Args = Record<string, unknown>;
interface Sauvegarde {
  fichier: string;
  dossier: string;
  horodatage: string;
  cle: string;
  texte: string;
}

const CHEMIN = 'C:\\Plans\\Maison.unipos';
const NOTE = 'unipos-plan.reprise';
const MINUTE = 60_000;

let racine: Root | null = null;
/** Fausse partie Rust : mêmes règles que sauvegardes.rs (une sauvegarde par clé). */
let sauvegardes: Sauvegarde[] = [];
let demarrage: { nom: string; chemin: string; texte: string } | null = null;
let ecoutes: { id: number; evenement: string }[] = [];
let ecritureEnPanne = false;
let essaisEcriture = 0;
/** Android refait l'écran du programme : la sauvegarde est écrite, la page n'a jamais la réponse. */
let sansReponse = false;
/** Programme tué avant même que la sauvegarde soit écrite. */
let jamaisEcrite = false;
/** Une autre fenêtre du programme est ouverte. */
let autreOuverte = false;

const avecRemarque = (remarques: string) => {
  const d = nouveauDocument();
  return { ...d, infos: { ...d.infos, remarques } };
};

async function invoke(commande: string, args: Args = {}): Promise<unknown> {
  switch (commande) {
    case 'fichier_demarrage':
      return demarrage;
    case 'fichiers_ouverts':
    case 'a_l_essai':
      return [];
    case 'sauvegarde_ecrire': {
      essaisEcriture++;
      if (jamaisEcrite) await new Promise(() => undefined);
      if (ecritureEnPanne) throw 'os error 112';
      const { nom, cle, horodatage, texte } = args as { nom: string; cle: string; horodatage: string; texte: string };
      const fichier = `Sauvegarde - ${horodatage} - ${nom} [${cle}].unipos`;
      sauvegardes = [{ fichier, dossier: nom, horodatage, cle, texte }, ...sauvegardes.filter((s) => s.cle !== cle)];
      if (sansReponse) await new Promise(() => undefined);
      return fichier;
    }
    case 'sauvegarde_effacer':
      sauvegardes = sauvegardes.filter((s) => !(args.cles as string[]).includes(s.cle));
      return null;
    case 'fenetre_seule':
      return !autreOuverte;
    case 'sauvegarde_lire':
      return sauvegardes.find((s) => s.fichier === args.fichier)!.texte;
    case 'sauvegarde_lister':
      return sauvegardes.map(({ texte: _, ...s }) => s);
    case 'plugin:event|listen': {
      const id = ecoutes.length + 1;
      ecoutes.push({ id, evenement: String(args.event) });
      return id;
    }
    case 'plugin:event|unlisten':
      ecoutes = ecoutes.filter((e) => e.id !== args.eventId);
      return null;
    case 'plugin:fs|stat':
      return { isFile: true, size: 1, mtime: 1 };
    default:
      return null;
  }
}

const avancer = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Laisse passer les import() du démarrage (vrais modules lus sur le disque, lents quand le PC est chargé). */
vi.setConfig({ testTimeout: 60_000 });
async function attendre(vrai: () => boolean, limite = 20_000): Promise<void> {
  for (const debut = performance.now(); performance.now() - debut < limite && !vrai();) {
    await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
    await new Promise((r) => setImmediate(r));
  }
}

/** Démarre le logiciel comme un nouveau lancement : modules neufs, même mémoire. */
async function lancer() {
  vi.resetModules();
  const { App } = await import('../src/app/App');
  const etat = await import('../src/editeur/etat');
  const hote = document.body.appendChild(document.createElement('div'));
  racine = createRoot(hote);
  await act(async () => racine!.render(createElement(App)));
  await attendre(() => ecoutes.some((e) => e.evenement === 'tauri://close-requested'));
  const modifier = (remarques: string) => act(async () => etat.modifierDocument((d) => ({ ...d, infos: { ...d.infos, remarques } })));
  return { etat, modifier };
}

const protegeeALaFermeture = () => ecoutes.some((e) => e.evenement === 'tauri://close-requested');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  window.location.hash = '#/';
  sauvegardes = [];
  demarrage = null;
  ecoutes = [];
  ecritureEnPanne = false;
  essaisEcriture = 0;
  sansReponse = false;
  jamaisEcrite = false;
  autreOuverte = false;
  let rappel = 0;
  Object.assign(window, {
    __TAURI_INTERNALS__: {
      invoke,
      transformCallback: () => ++rappel,
      unregisterCallback: () => undefined,
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
  });
});

afterEach(async () => {
  await act(async () => racine?.unmount());
  racine = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('arrêt brutal, puis double-clic sur le dossier', () => {
  const perdu = {
    fichier: 'Sauvegarde - 2026-12-25 10.00.00 - Maison [x].unipos',
    dossier: 'Maison',
    horodatage: '2026-12-25 10.00.00',
    texte: versTexte(avecRemarque('travail perdu')),
  };
  /** Clé de sauvegarde de ce fichier, calculée par le logiciel lui-même. */
  async function apresArretBrutal() {
    vi.resetModules();
    const etat = await import('../src/editeur/etat');
    etat.ouvrirDocument(nouveauDocument(), { nom: 'Maison.unipos', chemin: CHEMIN });
    const cle = (await import('../src/editeur/sauvegardes')).cleSauvegarde();
    sauvegardes = [{ ...perdu, cle }];
    window.localStorage.setItem(NOTE, JSON.stringify({ cle, dossier: 'Maison', nom: 'Maison.unipos' }));
    demarrage = { nom: 'Maison.unipos', chemin: CHEMIN, texte: versTexte(avecRemarque('ancien')) };
  }

  it('témoin : sans fichier au démarrage, la reprise est proposée', async () => {
    await apresArretBrutal();
    demarrage = null;
    await lancer();
    await attendre(() => !!document.querySelector('.fenetre-reprise'));
    expect(document.querySelector('.fenetre-reprise')).not.toBeNull();
  });

  it('la reprise du travail est proposée aussi', async () => {
    await apresArretBrutal();
    const { etat } = await lancer();
    await attendre(() => etat.lireEtat().fichier !== null);
    expect(etat.lireEtat().fichier?.chemin).toBe(CHEMIN);
    await attendre(() => !!document.querySelector('.fenetre-reprise'));
    expect(document.querySelector('.fenetre-reprise')).not.toBeNull();
  });

  it('la sauvegarde du travail perdu n’est pas remplacée sans que rien n’ait été dit', async () => {
    await apresArretBrutal();
    const { etat, modifier } = await lancer();
    await attendre(() => etat.lireEtat().fichier !== null);
    await avancer(MINUTE);
    const proposee = !!document.querySelector('.fenetre-reprise');
    await modifier('autre chose');
    await avancer(6 * MINUTE);
    expect(proposee || sauvegardes.some((s) => s.texte.includes('travail perdu'))).toBe(true);
  });
});

describe('reprise après des arrêts brutaux (essais sous Linux du 25/12/2026)', () => {
  /** Arrêt brutal : l'écran disparaît, la mémoire et les sauvegardes restent. */
  async function tuer() {
    await act(async () => racine?.unmount());
    racine = null;
    document.body.innerHTML = '';
    ecoutes = [];
  }
  const fenetre = () => document.querySelector<HTMLElement>('.fenetre-reprise');
  const repondre = async (texte: string, rang = 0) => {
    const boutons = [...fenetre()!.querySelectorAll('button')].filter((b) => b.textContent === texte);
    await act(async () => boutons[rang]!.click());
    await avancer(1);
  };
  const remarques = (etat: typeof import('../src/editeur/etat')) => etat.lireEtat().document.infos.remarques;

  /** Deux fenêtres, chacune son travail sauvegardé, arrêtées ensemble (l'écran de la première n'est plus utilisé). */
  async function deuxFenetresTuees() {
    for (const texte of ['travail un', 'travail deux']) {
      const { modifier } = await lancer();
      await modifier(texte);
      await avancer(6 * MINUTE);
      autreOuverte = true;
      await tuer();
    }
    autreOuverte = false;
    expect(sauvegardes).toHaveLength(2);
  }

  it('deux fenêtres arrêtées ensemble : les deux travaux sont proposés, le second au démarrage suivant', async () => {
    await deuxFenetresTuees();
    const un = await lancer();
    await attendre(() => !!fenetre());
    expect(fenetre()!.querySelectorAll('li')).toHaveLength(2);
    // Le plus récent d'abord.
    await repondre('Reprendre');
    expect(remarques(un.etat)).toBe('travail deux');
    await tuer();
    // Le travail repris n'est pas enregistré : les deux sont encore là.
    const deux = await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre', 1);
    expect(remarques(deux.etat)).toBe('travail un');
  });

  it('« Ne rien reprendre » : plus rien de proposé, les sauvegardes restent', async () => {
    await deuxFenetresTuees();
    await lancer();
    await attendre(() => !!fenetre());
    await repondre('Ne rien reprendre');
    expect(fenetre()).toBeNull();
    await tuer();
    const { etat } = await lancer();
    await attendre(() => etat.lireEtat().fichier !== null || !!fenetre(), 1500);
    expect(fenetre()).toBeNull();
    expect(sauvegardes).toHaveLength(2);
  });

  it('arrêté de nouveau juste après « Reprendre » : la reprise est reproposée', async () => {
    const { modifier } = await lancer();
    await modifier('deux fois perdu');
    await avancer(6 * MINUTE);
    await tuer();
    await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    await tuer();
    const { etat } = await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    expect(remarques(etat)).toBe('deux fois perdu');
  });

  it('repris, modifié, sauvegardé, arrêté : un seul travail proposé, le dernier', async () => {
    const { modifier } = await lancer();
    await modifier('avant');
    await avancer(6 * MINUTE);
    await tuer();
    const suite = await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    await suite.modifier('après');
    await avancer(6 * MINUTE);
    await tuer();
    const { etat } = await lancer();
    await attendre(() => !!fenetre());
    expect(fenetre()!.querySelectorAll('li')).toHaveLength(0);
    await repondre('Reprendre');
    expect(remarques(etat)).toBe('après');
  });

  it('arrêté pendant la sauvegarde qui suit une reprise (jamais écrite) : l’ancienne reste proposée', async () => {
    const { modifier } = await lancer();
    await modifier('avant');
    await avancer(6 * MINUTE);
    await tuer();
    const suite = await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    await suite.modifier('après');
    jamaisEcrite = true;
    await avancer(6 * MINUTE);
    jamaisEcrite = false;
    await tuer();
    const { etat } = await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    expect(remarques(etat)).toBe('avant');
  });

  it('repris puis fermé en acceptant de perdre le travail : plus rien de proposé', async () => {
    const { modifier } = await lancer();
    await modifier('à oublier');
    await avancer(6 * MINUTE);
    await tuer();
    await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    (await import('../src/editeur/sauvegardes')).oublierReprise();
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith(NOTE))).toEqual([]);
  });

  it('fichier rouvert et modifié sans reprendre son travail perdu : la sauvegarde du travail perdu reste', async () => {
    vi.resetModules();
    let etat = await import('../src/editeur/etat');
    etat.ouvrirDocument(nouveauDocument(), { nom: 'Maison.unipos', chemin: CHEMIN });
    const cle = (await import('../src/editeur/sauvegardes')).cleSauvegarde();
    const s = (c: string, texte: string, h: string) => ({
      fichier: `Sauvegarde - ${h} - ${texte} [${c}].unipos`,
      dossier: texte,
      horodatage: h,
      cle: c,
      texte: versTexte(avecRemarque(texte)),
    });
    sauvegardes = [s('b2-1', 'Chantier', '2026-12-25 11.00.00'), s(cle, 'Maison', '2026-12-25 10.00.00')];
    for (const x of sauvegardes)
      window.localStorage.setItem(`${NOTE}.${x.cle}`, JSON.stringify({ cle: x.cle, dossier: x.dossier, nom: `${x.dossier}.unipos` }));
    const lance = await lancer();
    etat = lance.etat;
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    await act(async () => etat.ouvrirDocument(nouveauDocument(), { nom: 'Maison.unipos', chemin: CHEMIN }));
    await lance.modifier('autre chose');
    await avancer(6 * MINUTE);
    expect(sauvegardes.some((x) => x.texte.includes('autre chose'))).toBe(true);
    expect(sauvegardes.find((x) => x.cle === cle)?.dossier).toBe('Maison');
    expect(window.localStorage.getItem(`${NOTE}.${cle}`)).not.toBeNull();
  });

  it('même fichier ouvert dans deux fenêtres qui ne voient pas les notes l’une de l’autre : les deux travaux rendus', async () => {
    const notes: [string, string][] = [];
    for (const texte of ['fenêtre un', 'fenêtre deux']) {
      const { etat, modifier } = await lancer();
      await act(async () => etat.ouvrirDocument(nouveauDocument(), { nom: 'Maison.unipos', chemin: CHEMIN }));
      await modifier(texte);
      await avancer(6 * MINUTE);
      await tuer();
      // Sous Linux, chaque programme garde sa copie de la mémoire, lue au démarrage.
      for (const k of Object.keys(window.localStorage).filter((x) => x.startsWith(NOTE))) {
        notes.push([k, window.localStorage.getItem(k)!]);
        window.localStorage.removeItem(k);
      }
      autreOuverte = true;
    }
    autreOuverte = false;
    notes.forEach(([k, v]) => window.localStorage.setItem(k, v));
    expect(sauvegardes).toHaveLength(2);
    await lancer();
    await attendre(() => !!fenetre());
    expect(fenetre()!.querySelectorAll('li')).toHaveLength(2);
    const rendus = [];
    for (const rang of [0, 1]) {
      if (rang) await lancer();
      await attendre(() => !!fenetre());
      await repondre('Reprendre', rang);
      rendus.push(remarques(await import('../src/editeur/etat')));
      await tuer();
    }
    expect(rendus.sort()).toEqual(['fenêtre deux', 'fenêtre un']);
  });

  it('même fichier, travail d’avant pas repris (« Non ») : une seule sauvegarde reste, la nouvelle', async () => {
    const ouvrir = async (texte: string) => {
      const { etat, modifier } = await lancer();
      await act(async () => etat.ouvrirDocument(nouveauDocument(), { nom: 'Maison.unipos', chemin: CHEMIN }));
      await modifier(texte);
    };
    await ouvrir('avant');
    await avancer(6 * MINUTE);
    await tuer();
    await lancer();
    await attendre(() => !!fenetre());
    await repondre('Non');
    await tuer();
    // Le temps du programme est compté en secondes.
    await avancer(MINUTE);
    await ouvrir('maintenant');
    // Une autre fenêtre ouverte : c'est peut-être sa sauvegarde, rien n'est effacé.
    autreOuverte = true;
    await avancer(6 * MINUTE);
    expect(sauvegardes).toHaveLength(2);
    autreOuverte = false;
    await (await import('../src/editeur/etat')).modifierDocument((d) => ({ ...d, infos: { ...d.infos, remarques: 'encore' } }));
    await avancer(6 * MINUTE);
    expect(sauvegardes).toHaveLength(1);
    expect(sauvegardes[0]!.texte).toContain('encore');
  });

  it('note de la 1.0.110 (une seule pour tout le programme) : toujours reprise', async () => {
    sauvegardes = [
      {
        fichier: 'S [v1-1].unipos',
        dossier: 'Vieux',
        horodatage: '2026-12-25 10.00.00',
        cle: 'v1-1',
        texte: versTexte(avecRemarque('vieux')),
      },
    ];
    window.localStorage.setItem(NOTE, JSON.stringify({ cle: 'v1-1', dossier: 'Vieux', nom: 'Vieux.unipos' }));
    const { etat } = await lancer();
    await attendre(() => !!fenetre());
    await repondre('Reprendre');
    expect(remarques(etat)).toBe('vieux');
    expect(etat.lireEtat().fichier?.nom).toBe('Vieux.unipos');
  });
});

describe('page « Légende des symboles »', () => {
  it('fermer la fenêtre avec un dossier pas enregistré pose toujours la question', async () => {
    const { modifier } = await lancer();
    await modifier('pas enregistré');
    expect(protegeeALaFermeture()).toBe(true);
    await act(async () => {
      window.location.hash = '#/legende';
      window.dispatchEvent(new Event('hashchange'));
    });
    await attendre(() => !protegeeALaFermeture(), 1000);
    expect(document.title).toContain('Légende');
    expect(protegeeALaFermeture()).toBe(true);
  });

  it('un passage par la légende n’arrête pas la sauvegarde automatique du travail en cours', async () => {
    const { modifier } = await lancer();
    await modifier('à sauvegarder');
    for (const h of ['#/legende', '#/'])
      await act(async () => {
        window.location.hash = h;
        window.dispatchEvent(new Event('hashchange'));
      });
    await avancer(30 * MINUTE);
    expect(sauvegardes.some((s) => s.texte.includes('à sauvegarder'))).toBe(true);
  });
});

describe('sauvegarde automatique', () => {
  it('témoin : écrite après l’intervalle choisi', async () => {
    const { modifier } = await lancer();
    await modifier('à sauvegarder');
    await avancer(6 * MINUTE);
    expect(sauvegardes.some((s) => s.texte.includes('à sauvegarder'))).toBe(true);
  });

  it('ratée une fois (disque plein un moment), elle est refaite sans attendre une autre modification', async () => {
    const { modifier } = await lancer();
    await modifier('à sauvegarder');
    ecritureEnPanne = true;
    await avancer(6 * MINUTE);
    expect(essaisEcriture).toBeGreaterThan(0);
    ecritureEnPanne = false;
    await avancer(30 * MINUTE);
    expect(sauvegardes.some((s) => s.texte.includes('à sauvegarder'))).toBe(true);
  });

  it('Android refait l’écran avant la réponse du disque : la reprise est proposée', async () => {
    const { modifier } = await lancer();
    await modifier('pas perdu');
    sansReponse = true;
    await act(async () => void window.dispatchEvent(new Event('unipos-arriere-plan')));
    sansReponse = false;
    await act(async () => racine?.unmount());
    document.body.innerHTML = '';
    await lancer();
    await attendre(() => !!document.querySelector('.fenetre-reprise'));
    expect(document.querySelector('.fenetre-reprise')).not.toBeNull();
  });

  it('sauvegarde impossible : aucune note laissée, celle d’une autre fenêtre remise', async () => {
    const { modifier } = await lancer();
    const note = JSON.stringify({ cle: 'autre1-1', dossier: 'Chantier', nom: 'Chantier.unipos' });
    window.localStorage.setItem(NOTE, note);
    await modifier('disque plein');
    ecritureEnPanne = true;
    await avancer(6 * MINUTE);
    expect(essaisEcriture).toBeGreaterThan(0);
    expect(window.localStorage.getItem(NOTE)).toBe(note);
  });

  it('une autre fenêtre du programme, sans rien à enregistrer, n’efface pas la note de reprise de la première', async () => {
    const { modifier } = await lancer();
    // La première fenêtre note son travail pas enregistré (mémoire commune aux deux fenêtres).
    const note = JSON.stringify({ cle: 'autre1-1', dossier: 'Chantier', nom: 'Chantier.unipos' });
    window.localStorage.setItem(NOTE, note);
    await avancer(MINUTE);
    expect(window.localStorage.getItem(NOTE)).toBe(note);
    await modifier('fin');
  });
});
