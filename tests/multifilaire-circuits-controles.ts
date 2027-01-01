// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Contrôle des feuilles « Circuits » : on suit chaque fil. Rend ce qui ne va pas, en toutes lettres.

import type { ElementLibre, Noeud } from '../src/modele/types';
import { dessinDe } from '../src/multi/catalogue';
import { bornesDe, cleBorne, reseauDe } from '../src/multi/reseau';
import type { Circuits } from '../src/multifilaire/circuits';

const RECEPTEUR = /^(luminaire|prise|appareil|moteur)/;

/** Éléments commandés par un interrupteur ou un détecteur dessiné sur ces feuilles ; et ceux que rien ne commande. */
function commandes(c: Circuits, schema: Noeud): { oui: Set<string>; non: Set<string> } {
  const r = { oui: new Set<string>(), non: new Set<string>() };
  const dessines = new Set(c.dessines);
  const voir = (n: Noeud, par: '' | 'inter' | 'autre'): void => {
    if (par !== 'autre') (par ? r.oui : r.non).add(n.id);
    const la = !dessines.has(n.id)
      ? n.type === 'relais' || n.type === 'bouton-poussoir'
        ? 'autre'
        : par
      : n.type === 'interrupteur' || n.type === 'detecteur-mouvement'
        ? 'inter'
        : par || (n.type === 'relais' || n.type === 'bouton-poussoir' ? 'autre' : '');
    for (const e of n.enfants) voir(e, la);
  };
  voir(schema, '');
  return r;
}

export function fautesDesCircuits(c: Circuits, schema: Noeud): string[] {
  const fautes: string[] = [];
  const { oui, non } = commandes(c, schema);
  c.feuilles.forEach((f, i) => {
    const dire = (e: ElementLibre, s: string) => fautes.push(`feuille ${i + 1}, ${e.type} ${e.repere ?? ''} : ${s}`);
    const r = reseauDe([f.feuille]);
    const pot = (e: ElementLibre, k: number) => r.potentiels.get(cleBorne(e, k))!;
    const { elements } = f.feuille;
    if (r.courts.size) fautes.push(`feuille ${i + 1} : court-circuit`);
    const barre = new Map(elements.filter((e) => e.type === 'potentiel').map((e) => [String(e.p!.nom), pot(e, 0)]));
    // Tous les contacts fermés : ce que chaque borne peut toucher.
    const groupe = new Map<string, string>();
    const chef = (p: string): string => (groupe.has(p) ? chef(groupe.get(p)!) : p);
    const nombre = new Map<string, number>();
    for (const e of elements) {
      for (const b of bornesDe(e)) nombre.set(pot(e, b.rang), (nombre.get(pot(e, b.rang)) ?? 0) + 1);
      for (const { a, b } of dessinDe(e)!.passages) {
        const [x, y] = [chef(pot(e, a)), chef(pot(e, b))];
        if (x !== y) groupe.set(x, y);
      }
    }
    // Tous les contacts ouverts : ce qui est commandé n'a plus de phase, le reste est toujours alimenté.
    const phases = new Set([...barre].filter(([nom]) => nom !== 'N' && nom !== 'PE').map(([, p]) => p));
    for (const e of elements) {
      if (!RECEPTEUR.test(e.type)) continue;
      const vif = phases.has(pot(e, 0));
      if (vif && oui.has(e.id)) dire(e, 'commandé, mais toujours sous tension');
      if (!vif && non.has(e.id)) dire(e, 'sans commande, mais pas alimenté');
    }
    const barreDe = (p: string) => [...barre].filter(([, q]) => chef(q) === chef(p)).map(([nom]) => nom);
    for (const e of elements) {
      for (const b of bornesDe(e)) if (nombre.get(pot(e, b.rang)) === 1) dire(e, `borne ${b.nom} reliée à rien`);
      if (!RECEPTEUR.test(e.type)) continue;
      const vues = bornesDe(e).map((b) => ({ nom: b.nom, la: barreDe(pot(e, b.rang)) }));
      for (const { nom, la } of vues) {
        if (la.length !== 1) dire(e, `borne ${nom} touche ${la.length} barres (${la.join(', ')})`);
        if ((nom === 'PE') !== (la[0] === 'PE')) dire(e, `borne ${nom} sur ${la[0]}`);
        if (nom === 'N' && barre.has('N') && la[0] !== 'N') dire(e, `borne N sur ${la[0]}`);
      }
      // Entre ses deux fils, jamais deux fois le même conducteur (un volet a deux arrivées de phase).
      const actifs = vues.filter((v) => v.nom !== 'PE').map((v) => v.la[0]);
      if (new Set(actifs).size !== actifs.length - (e.type === 'moteur-volet' ? 1 : 0)) dire(e, `bornes sur ${actifs.join(', ')}`);
    }
  });
  return fautes;
}
