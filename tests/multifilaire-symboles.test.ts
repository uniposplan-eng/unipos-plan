// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire : chaque appareil a le signe de la norme au contact fixe (croix, rond, demi-rond) et rien
// d'autre. L'interrupteur différentiel coupe et sépare : barre et rond (étude du 23/12/2026, SYNTHESE.md, règle 10).

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import type { Noeud } from '../src/modele/types';
import { zoneUtile } from '../src/impression/pages';
import { schemaMultifilaire } from '../src/multifilaire/feuilles';

const n = (type: string, p: Noeud['proprietes'] = {}, enfants: Noeud[] = []): Noeud => ({ ...creerNoeud(type, p), enfants });
const lampe = () => n('point-lumineux');

/** Dessin des feuilles « Répartition » et « Commande » d'un coffret qui ne contient que cette chaîne. */
function dessins(...enfants: Noeud[]): { puissance: string; commande: string } {
  const d = nouveauDocument();
  const doc = {
    ...d,
    infos: { ...d.infos, reseau: { ...d.infos.reseau, tension: '1 × 230 V + N ~ 50 Hz' } },
    schema: { ...d.schema, enfants: [n('tableau', {}, enfants)] },
  };
  const { feuilles } = schemaMultifilaire(doc, zoneUtile('A4'));
  const de = (debut: string) => feuilles.find((f) => f.titre.startsWith(debut))?.svg ?? '';
  return { puissance: de('Tableau'), commande: de('Commande') };
}

const compter = (svg: string, r: RegExp) => svg.match(r)?.length ?? 0;
const RONDS = /<circle [^>]*r="0\.6"/g;
const DEMI_RONDS = /A0\.8 0\.8 0 0 0/g;
const TORE = /<ellipse [^>]*ry="1\.1"/g;
/** Croix du disjoncteur : deux traits en biais de même largeur que de hauteur (1,6 mm au plus). */
const croix = (svg: string): number =>
  [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].filter((m) => {
    const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
    return Math.abs(Math.abs(x2 - x1) - 1.6) < 0.02 && Math.abs(Math.abs(y2 - y1) - 1.6) < 0.02;
  }).length / 2;
/** Barre du sectionneur : petit trait couché, au plus 2 mm, posé sur le haut d'un contact. */
const barres = (svg: string): number =>
  [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"[^>]*stroke-width="0\.25"\/>/g)].filter((m) => {
    const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
    return y1 === y2 && x2 - x1 > 1.9 && x2 - x1 < 2.1;
  }).length;

describe('multifilaire : symboles', () => {
  const circuit = (...lignes: Noeud[]) => n('disjoncteur', { poles: 2 }, [n('cable', {}, lignes)]);

  it('interrupteur différentiel : la barre et le rond sur chaque pôle, et le tore, pas de croix', () => {
    const { puissance } = dessins(n('differentiel', { poles: 2 }, [n('cable', {}, [n('prise')])]));
    expect([compter(puissance, RONDS), compter(puissance, TORE), croix(puissance), barres(puissance)]).toEqual([2, 1, 0, 2]);
  });

  it('disjoncteur différentiel : une croix par pôle et le tore, pas de rond', () => {
    const { puissance } = dessins(n('differentiel', { poles: 2, disjoncteur: true }, [n('cable', {}, [n('prise')])]));
    expect([compter(puissance, RONDS), compter(puissance, TORE), croix(puissance), barres(puissance)]).toEqual([0, 1, 2, 0]);
  });

  it('disjoncteur : une croix par pôle, sans rond ni tore', () => {
    const { puissance } = dessins(circuit(lampe()));
    expect([compter(puissance, RONDS), compter(puissance, TORE), croix(puissance), barres(puissance)]).toEqual([0, 0, 2, 0]);
  });

  it('contacteur : demi-rond ; télérupteur : contact nu et marche dans la bobine', () => {
    const km = (partie: string, enfants: Noeud[] = []) => n('relais', { type: 'contacteur', partie, repere: 'KM1' }, enfants);
    const c = dessins(
      n('disjoncteur', { poles: 2 }, [km('contact', [n('cable', {}, [lampe()])])]),
      n('disjoncteur', { poles: 2 }, [n('relais', { type: 'horaire' }, [km('bobine')])]),
    );
    expect(compter(c.puissance, DEMI_RONDS)).toBeGreaterThan(0);
    // L'horloge est dessinée à côté de son contact ; la bobine du contacteur est un rectangle vide.
    expect(compter(c.commande, /<circle [^>]*r="1\.3"/g)).toBe(1);

    const bobine = (svg: string) =>
      /<rect x="([\d.]+)" y="([\d.]+)" width="6" height="4"/.exec(svg)!.slice(1).map(Number) as [number, number];
    const marche = (svg: string) => {
      const [x, y] = bobine(svg);
      return svg.includes(
        `<line x1="${Math.round((x + 3) * 100) / 100}" y1="${y + 3}" x2="${Math.round((x + 3) * 100) / 100}" y2="${y + 1}"`,
      );
    };
    expect(marche(c.commande)).toBe(false);
    const tl = dessins(circuit(n('bouton-poussoir', {}, [n('relais', { type: 'telerupteur' }, [lampe()])])));
    expect(compter(tl.puissance, DEMI_RONDS)).toBe(0);
    expect(marche(tl.commande)).toBe(true);
  });

  it('horloge et thermostat en puissance : leur signe, et « dans le coffret » en entier', () => {
    const { puissance } = dessins(
      circuit(n('relais', { type: 'horaire' }, [lampe()])),
      n('disjoncteur', { poles: 2 }, [n('relais', { type: 'thermostat' }, [n('cable', {}, [n('chauffe-eau')])])]),
    );
    expect(compter(puissance, /<circle [^>]*r="1\.3"/g)).toBe(1);
    expect(compter(puissance, /<ellipse [^>]*rx="0\.75" ry="1\.2"/g)).toBe(1);
    expect(puissance).toContain('dans le coffret<');
  });

  it('compteur : bande en haut du rectangle (RGIE, tableau 2.23 G)', () => {
    const d = nouveauDocument();
    const [arrivee] = schemaMultifilaire(d, zoneUtile('A4')).feuilles;
    const r = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="9"/.exec(arrivee!.svg)!.slice(1).map(Number) as [
      number,
      number,
      number,
    ];
    expect(arrivee!.svg).toContain(
      `<line x1="${r[0]}" y1="${Math.round((r[1] + 1.98) * 100) / 100}" x2="${Math.round((r[0] + r[2]) * 100) / 100}"`,
    );
  });

  it('thermostat : θ à côté du contact', () => {
    const km = n('relais', { type: 'contacteur', partie: 'bobine', repere: 'KM1' });
    const { commande } = dessins(circuit(n('relais', { type: 'thermostat' }, [km])));
    expect(compter(commande, /<ellipse [^>]*rx="0\.75" ry="1\.2"/g)).toBe(1);
  });

  const km1 = () => n('relais', { type: 'contacteur', partie: 'bobine', repere: 'KM1' });
  /** Cadre en tirets d'une minuterie : autour de son contact, et entre ses boutons et le neutre. */
  const CADRE_CONTACT = /<rect [^>]*height="8\.4"[^>]*stroke-dasharray/g;
  const CADRE_COMMANDE = /<rect [^>]*width="6" height="4"[^>]*stroke-dasharray/g;

  it('interrupteur simple qui commande une bobine : un petit rond, sans poignée', () => {
    const { commande } = dessins(circuit(n('interrupteur', { type: 'simple' }, [km1()])));
    expect(compter(commande, RONDS)).toBe(1);
    expect(compter(commande, /stroke-dasharray="0\.8 0\.5"/g)).toBe(0);
    // Un bouton-poussoir garde son poussoir et n'a pas de rond.
    const bp = dessins(circuit(n('bouton-poussoir', {}, [n('relais', { type: 'telerupteur' }, [lampe()])]))).commande;
    expect([compter(bp, RONDS), compter(bp, /stroke-dasharray="0\.8 0\.5"/g)]).toEqual([0, 1]);
  });

  it('va-et-vient : deux ronds vers les navettes, aucun au commun', () => {
    const vv = (enfants: Noeud[]) => n('interrupteur', { type: 'va-et-vient' }, enfants);
    const { commande } = dessins(circuit(vv([vv([km1()])])));
    expect(compter(commande, /<circle [^>]*r="0\.45"/g)).toBe(4);
  });

  it('câble : un trait en travers, une barre oblique par conducteur, pas d’ovale (il ressemble au tore d’un différentiel)', () => {
    const { puissance } = dessins(circuit(lampe()));
    const obliques = [...puissance.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].filter((m) => {
      const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
      return Math.abs(x2 - x1 - 1.4) < 0.02 && Math.abs(y2 - y1 - 1.4) < 0.02;
    });
    // Phase, neutre et terre.
    expect(obliques).toHaveLength(3);
    expect(puissance).not.toContain('<ellipse');
    expect(schemaMultifilaire(nouveauDocument(), zoneUtile('A4')).feuilles[0]!.svg).not.toContain('<ellipse');
  });

  it('minuterie : un cadre en tirets des deux côtés, sans bobine ni numéro de borne', () => {
    const bp = (enfants: Noeud[]) => circuit(n('bouton-poussoir', {}, [n('relais', { type: 'minuterie' }, enfants)]));
    const { puissance, commande } = dessins(bp([lampe()]));
    expect([compter(puissance, CADRE_CONTACT), compter(commande, CADRE_COMMANDE)]).toEqual([1, 1]);
    expect(compter(commande, /width="6" height="4"/g)).toBe(1);
    expect(commande).toContain('>boutons<');
    expect(commande).not.toContain('>A2<');
    // Elle ferme le circuit d'un contacteur : son contact et sa commande sont tous les deux en commande.
    const c = dessins(bp([km1()])).commande;
    expect([compter(c, CADRE_CONTACT), compter(c, CADRE_COMMANDE)]).toEqual([1, 1]);
    // Le deuxième rectangle est la vraie bobine du contacteur.
    expect(compter(c, /width="6" height="4"/g)).toBe(2);
  });
});
