// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bouton « Vérifier » du plan (demande de l'utilisateur du 21/11/2026 : « des fois, tu mets des
// symboles et tu ne sais pas si tu les as bien mis sur le schéma unifilaire »). Ce n'est pas la
// conformité RGIE : on compare le plan et le schéma, et on signale ce qui n'est visiblement pas
// fini. Rien n'est corrigé d'office.
//   - symboles posés sur le plan, pas encore attribués à un circuit (repère « ? ») ;
//   - points du schéma pas encore posés sur le plan ;
//   - à vérifier : interrupteur sans rien derrière lui, point lumineux que rien ne commande,
//     va-et-vient seul, permutateur sans ses deux va-et-vient.

import { numeroter } from '../modele/numerotation';
import { adressesDe, fonctionDomotique } from '../schema/disposition';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { nomPrecis } from '../editeur/description';
import { etatPlacements, placables, restant } from './symboles-plan';
import { t } from '../langues';

export type GenreRemarquePlan = 'pas-dans-schema' | 'pas-sur-plan' | 'a-verifier';

export interface RemarquePlan {
  genre: GenreRemarquePlan;
  texte: string;
  /** Page (étage) des symboles à montrer, et ces symboles posés. */
  page?: number;
  places: string[];
  /** Élément du schéma à montrer. */
  noeud?: string;
}

const typeInter = (n: Noeud) => (n.type === 'interrupteur' ? String(n.proprietes.type ?? '') : '');

/** Ce qui peut commander un point lumineux en amont de lui (interrupteur, domotique, relais…). */
const COMMANDES = new Set([
  'interrupteur',
  'bouton-poussoir',
  'detecteur-mouvement',
  'relais',
  'contact',
  'module',
  'unite-commande',
  'ecran-tactile',
  'prise',
]);

/** Commandes domotiques posées sur le bus. */
const ENTREES_DOMOTIQUE = new Set(['bouton-poussoir', 'unite-commande', 'detecteur-mouvement', 'ecran-tactile']);

/** Point lumineux qui se commande seul ou n'a pas besoin d'interrupteur (sécurité, signalisation). */
const lampeAutonome = (n: Noeud) =>
  n.proprietes.interrupteur === true ||
  n.proprietes.detecteur === true ||
  (!!n.proprietes.secours && n.proprietes.secours !== 'non') ||
  n.proprietes.type === 'signalisation' ||
  String(n.proprietes.adresse ?? '').trim() !== '';

export function verifierPlan(d: DocumentUnipos): RemarquePlan[] {
  const racine = d.schema;
  const reperes = numeroter(racine);
  const liste = placables(racine, d.plan.libres, reperes);
  const index = new Map(liste.map((p) => [p.noeud.id, p]));
  const etat = etatPlacements(d.plan, index);
  const res: RemarquePlan[] = [];
  const plusieursPages = d.plan.pages.length > 1;

  /** Symboles posés de ces nœuds, sur la première page qui en a. */
  const poses = (ids: readonly string[]): { page?: number; places: string[] } => {
    const voulus = new Set(ids);
    for (const [i, page] of d.plan.pages.entries()) {
      const places = page.symboles.filter((s) => voulus.has(s.noeudId) && etat.valides.has(s.id)).map((s) => s.id);
      if (places.length) return { page: i, places };
    }
    return { places: [] };
  };
  const repere = (n: Noeud) => {
    const r = reperes.get(n.id);
    return r?.numero !== undefined ? `${r.circuit ?? ''}${r.numero}` : '';
  };
  const avecRepere = (n: Noeud) => {
    const r = repere(n);
    // Plusieurs coffrets : leur marque (« 1/ ») ou leur nom les distingue.
    const coffret = n.type === 'tableau' ? String(n.proprietes.nomCoffret || n.proprietes.marque || '').trim() : '';
    const nom = coffret ? `${nomPrecis(n, true)} ${coffret}` : nomPrecis(n, true);
    return r ? `${r} ${nom}` : nom;
  };

  // 1. Posés sur le plan, pas encore dans le schéma : groupés par page et par nom (un clic les choisit
  //    tous, prêts pour « Attribuer à un circuit »).
  for (const [i, page] of d.plan.pages.entries()) {
    const groupes = new Map<string, string[]>();
    for (const s of page.symboles) {
      const p = index.get(s.noeudId);
      if (!p?.libre || p.noeud.proprietes.aRaccorder !== true || !etat.valides.has(s.id)) continue;
      const nom = nomPrecis(p.noeud);
      groupes.set(nom, [...(groupes.get(nom) ?? []), s.id]);
    }
    for (const [nom, places] of groupes) {
      const quoi = places.length > 1 ? t('{nombre} × {nom}', { nombre: places.length, nom }) : nom;
      res.push({
        genre: 'pas-dans-schema',
        texte: plusieursPages ? t('{quoi} ({page})', { quoi, page: page.titre }) : quoi,
        page: i,
        places,
      });
    }
  }

  // 2. Points du schéma pas encore (ou pas tous) posés sur le plan.
  for (const p of liste) {
    if (p.libre) continue;
    const reste = restant(p, etat);
    if (reste <= 0) continue;
    const nom = avecRepere(p.noeud);
    res.push({
      genre: 'pas-sur-plan',
      texte: p.nombre > 1 ? t('{nom} : {poses} posé(s) sur {nombre}', { nom, poses: p.nombre - reste, nombre: p.nombre }) : nom,
      noeud: p.noeud.id,
      ...poses([p.noeud.id]),
    });
  }

  // 3. À vérifier dans le schéma.
  const verifierLigne = (tete: Noeud) => {
    const chaine: Noeud[] = [];
    for (let n: Noeud | undefined = tete; n; n = n.enfants.find((e) => e.type === 'interrupteur')) chaine.push(n);
    const ids = chaine.map((n) => n.id);
    const reste = chaine.flatMap((n) => n.enfants.filter((e) => e.type !== 'interrupteur' || !chaine.includes(e)));
    const ajouter = (texte: string) => res.push({ genre: 'a-verifier', texte, noeud: tete.id, ...poses(ids) });
    const noms = chaine.map(avecRepere).join(', ');
    if (reste.length === 0) {
      ajouter(t('{noms} : rien derrière (ni lampe ni appareil)', { noms }));
      return;
    }
    const vaEtVient = chaine.filter((n) => typeInter(n) === 'va-et-vient').length;
    const permutateurs = chaine.filter((n) => typeInter(n) === 'permutateur').length;
    if (permutateurs > 0 && vaEtVient < 2) ajouter(t('{noms} : permutateur sans ses deux va-et-vient (un à chaque bout)', { noms }));
    else if (vaEtVient === 1) ajouter(t('{noms} : un seul va-et-vient (il en faut deux pour commander de deux endroits)', { noms }));
    else if (vaEtVient > 2 && permutateurs === 0) ajouter(t('{noms} : plus de deux va-et-vient sans permutateur entre eux', { noms }));
  };
  const parcourirAvec = (n: Noeud, ancetres: Noeud[]) => {
    const parent = ancetres[ancetres.length - 1];
    if (n.type === 'interrupteur' && parent?.type !== 'interrupteur') verifierLigne(n);
    if (n.type === 'point-lumineux' && !lampeAutonome(n) && !ancetres.some((a) => COMMANDES.has(a.type) || adresse(a))) {
      res.push({
        genre: 'a-verifier',
        texte: t('{nom} : aucun interrupteur devant lui', { nom: avecRepere(n) }),
        noeud: n.id,
        ...poses([n.id]),
      });
    }
    verifierDomotique(n, ancetres);
    for (const e of n.enfants) parcourirAvec(e, [...ancetres, n]);
  };
  const adresse = (n: Noeud) => String(n.proprietes.adresse ?? '').trim() !== '';

  // 4. Domotique (essai du 21/11/2026) : boutons sur le bus et points derrière le module se relient par
  //    une adresse (bouton « Relier par l'adresse »). Seulement lu : rien n'est changé.
  const entrees = new Map<string, Noeud[]>();
  const sorties = new Map<string, Noeud[]>();
  const ranger = (n: Noeud, derriereModule: boolean) => {
    // Contacts : leur repère (K3) relie la bobine et son contact, pas un bouton. Un relais ou un
    // télérupteur qui porte une adresse est la sortie du module que le bouton commande (6/12/2026 : sinon
    // chaque bouton relié était signalé « aucun point n'a cette adresse »), mais seulement derrière un
    // module (sa règle du 16/12/2026) : ailleurs, son repère relie sa bobine à son contact, commandés par
    // des boutons câblés (exemple Lambert : KA1 et KA3 signalés à tort).
    const compte = n.type !== 'module' && n.type !== 'contact' && (n.type !== 'relais' || derriereModule);
    if (compte)
      for (const a of adressesDe(n)) {
        const m = fonctionDomotique(n) === 'entree' ? entrees : sorties;
        m.set(a, [...(m.get(a) ?? []), n]);
      }
    for (const e of n.enfants) ranger(e, derriereModule || n.type === 'module');
  };
  ranger(racine, false);
  const domotique = (n: Noeud, texte: string) => res.push({ genre: 'a-verifier', texte, noeud: n.id, ...poses([n.id]) });
  function verifierDomotique(n: Noeud, ancetres: Noeud[]) {
    // Points pontés en câble de l'un au suivant (5/12/2026) : le câble vers le suivant ne compte pas,
    // et une lampe pontée derrière une autre est toujours « derrière le module ».
    const proche = [...ancetres].reverse().find((a) => a.type !== 'cable' && a.type !== n.type);
    const surModule = ancetres.some((a) => a.type === 'module');
    const auBout = n.enfants.every((e) => e.type === 'cable');
    if (!surModule || adresse(n) || n.type === 'cable' || n.type === 'module') return;
    if (ENTREES_DOMOTIQUE.has(n.type) && auBout)
      domotique(n, t('{nom} : sur le bus, sans adresse (il ne commande encore rien)', { nom: avecRepere(n) }));
    else if (proche?.type === 'module' && fonctionDomotique(n) === 'sortie' && auBout)
      domotique(n, t('{nom} : derrière le module, sans adresse (aucun bouton ne le commande)', { nom: avecRepere(n) }));
  }
  parcourirAvec(racine, []);
  for (const [a, liste] of entrees)
    if (!sorties.has(a))
      for (const n of liste)
        domotique(n, t('{nom} : adresse {adresse}, mais aucun point n’a cette adresse', { nom: avecRepere(n), adresse: a }));
  for (const [a, liste] of sorties)
    if (!entrees.has(a))
      for (const n of liste)
        domotique(n, t('{nom} : adresse {adresse}, mais aucun bouton n’a cette adresse', { nom: avecRepere(n), adresse: a }));
  return res;
}
