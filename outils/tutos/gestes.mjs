// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Gestes propres à UniPos Plan pour les vidéos (bibliothèque, points orange, plan), repris de outils/images-guide.mjs.
const net = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function gestes(o) {
  const { page, clic, zone, attendre, mots } = o;
  const g = {
    onglet: (nom) => page.locator('.onglets-principaux').getByRole('button', { name: nom, exact: true }),
    rail: (nom) => page.locator(`.palette-rail button[aria-label="${nom}"]`).first(),
    lettre: (l) => page.locator('.palette-rail-circuit').filter({ hasText: new RegExp(`^${l}$`) }),
    /** Ouvre une catégorie de la bibliothèque. */
    async categorie(nom, opt) {
      const b = g.rail(nom);
      if ((await b.getAttribute('aria-pressed')) !== 'true') await clic(b, opt);
      await attendre(0.2);
    },
    dossier: (nom) => page.locator(`.palette-dossier[aria-label*="${nom}"], .palette-tous:has-text("${nom}")`).first(),
    /** Ouvre un dossier de la catégorie (« Circuits tout faits »…). */
    async ouvrirDossier(nom, opt) {
      const d = g.dossier(nom);
      if ((await d.getAttribute('aria-expanded')) !== 'true') await clic(d, opt);
      await attendre(0.2);
    },
    element: (nom) => page.locator(`.palette button[aria-label="${nom}"]`).filter({ visible: true }).first(),
    boutonPlan: (nom) =>
      page
        .locator('.palette-plan .palette-panneau button')
        .filter({ has: page.locator(`xpath=self::*[@aria-label="${nom}" or normalize-space(.)="${nom}"]`) })
        .first(),
    /** Point orange derrière un élément (« differentiel:30 », « cable », « disjoncteur »…). */
    async point(parents, { circuit, vide, enieme = -1, entre } = {}) {
      const chercher = () =>
        page.evaluate(
          async (q) => {
            const { lireEtat } = await import('/src/editeur/etat.ts');
            const parId = new Map();
            const mere = new Map();
            const ordre = [];
            const tour = (n, p) => {
              parId.set(n.id, n);
              ordre.push(n);
              if (p) mere.set(n.id, p);
              n.enfants.forEach((e) => tour(e, n));
            };
            tour(lireEtat().document.schema, null);
            const circuitDe = (n) => {
              for (let x = n; x; x = mere.get(x.id)) if (x.type === 'disjoncteur') return x;
              return null;
            };
            const dernier = ordre.filter((n) => n.type === 'disjoncteur').at(-1);
            const points = [...document.querySelectorAll('circle.emplacement:not(.emplacement-libre)')];
            for (const s of [q.parents].flat()) {
              const bons = points.filter((e) => {
                const n = parId.get(e.getAttribute('data-parent') ?? '');
                if (!n || !(s === n.type || s === `${n.type}:${n.proprietes.sensibilite}`)) return false;
                if (q.vide && n.enfants.length) return false;
                // `entre` : à la suite, entre cet élément et le suivant (pas une branche de plus).
                if (q.entre && e.dataset.action !== 'entre') return false;
                if (!q.circuit) return true;
                const d = circuitDe(n);
                return q.circuit === 'dernier' ? d === dernier : d?.proprietes.nomCircuit === q.circuit;
              });
              // L'énième élément de cette sorte, et son dernier point (à la suite de ce qu'il porte déjà).
              const enfants = bons.filter((x) => x.dataset.action === 'enfant');
              const l = enfants.length ? enfants : bons;
              const meres = ordre.map((n) => n.id).filter((id) => l.some((x) => x.dataset.parent === id));
              const e = l
                .filter((x) => x.dataset.parent === meres.at(q.enieme))
                .sort((a, b) => a.dataset.index - b.dataset.index)
                .at(-1);
              if (e) {
                const r = e.getBoundingClientRect();
                const d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return d === e || e.contains(d) ? [r.left, r.top, r.width, r.height] : 'caché';
              }
            }
            return `aucun point (${points.map((e) => parId.get(e.getAttribute('data-parent'))?.type).join(' ')})`;
          },
          { parents, circuit, vide, enieme, entre },
        );
      let p = await chercher();
      if (p === 'caché') {
        await g.toutVoir();
        p = await chercher();
      }
      if (typeof p === 'string') throw new Error(`${parents} : ${p}`);
      return p;
    },
    /** Symbole du schéma dont les propriétés correspondent (le énième). */
    async noeud(q, enieme = 0) {
      const id = await page.evaluate(
        async ([q, i]) => {
          const { lireEtat } = await import('/src/editeur/etat.ts');
          const bons = [];
          const tour = (n) => {
            if (Object.entries(q).every(([k, v]) => (k === 'type' ? n.type : n.proprietes[k === 'genre' ? 'type' : k]) === v))
              bons.push(n.id);
            n.enfants.forEach(tour);
          };
          tour(lireEtat().document.schema);
          return bons.at(i);
        },
        [q, enieme],
      );
      if (!id) throw new Error(`pas dans le schéma : ${JSON.stringify(q)}`);
      const r = await page.evaluate((id) => {
        const l = [...document.querySelectorAll(`[data-noeud="${id}"]`)].map((e) => e.getBoundingClientRect());
        const b = l.find((x) => x.width > 1 && x.height > 1) ?? l.find((x) => x.width > 1 || x.height > 1);
        return b && [b.x, b.y, b.width, b.height];
      }, id);
      if (!r) throw new Error(`pas dessiné : ${JSON.stringify(q)}`);
      return r;
    },
    /** La barre épaisse du coffret (l'énième). */
    barre: (i = 0) =>
      page.evaluate((i) => {
        const l = [...document.querySelectorAll('.canevas-svg path, .canevas-svg line, .canevas-svg rect')]
          .map((e) => [Number.parseFloat(getComputedStyle(e).strokeWidth), e.getBoundingClientRect()])
          .filter(([, r]) => r.width > 60 && r.height < 9)
          .sort((a, b) => b[0] - a[0] || b[1].width - a[1].width);
        const r = l[i]?.[1];
        return r && [r.x, r.y - 3, r.width, r.height + 6];
      }, i),
    /** Rectangle à l'écran d'une ou plusieurs branches entières (circuits par leur nom, ou identifiants de type). */
    async branche(...noms) {
      const r = await page.evaluate(async (noms) => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const ids = new Set();
        const tout = (n) => (ids.add(n.id), n.enfants.forEach(tout));
        const tour = (n) => {
          if (noms.includes(n.proprietes.nomCircuit)) tout(n);
          n.enfants.forEach(tour);
        };
        tour(lireEtat().document.schema);
        const b = [...document.querySelectorAll('[data-noeud]')]
          .filter((e) => ids.has(e.getAttribute('data-noeud')))
          .map((e) => e.getBoundingClientRect())
          .filter((x) => x.width || x.height);
        if (!b.length) return null;
        const [x, y] = [Math.min(...b.map((q) => q.left)), Math.min(...b.map((q) => q.top))];
        return [x, y, Math.max(...b.map((q) => q.right)) - x, Math.max(...b.map((q) => q.bottom)) - y];
      }, noms);
      if (!r) throw new Error(`branche absente : ${noms}`);
      return r;
    },
    /** Valeur écrite dans le schéma (« 16 A »…), cliquable. */
    valeur: (texte, i = 0) =>
      page
        .locator('.canevas .valeur-modifiable')
        .filter({ hasText: new RegExp(`^${net(texte)}$`) })
        .nth(i),
    /** Case du panneau de droite, par le début de son nom (sans les coupures de mots invisibles de l'allemand). */
    champ: (nom) =>
      page
        .locator('.option')
        .filter({
          has: page.locator(`xpath=./*[self::label or self::span][starts-with(translate(normalize-space(.), "\u00AD", ""), "${nom}")]`),
        })
        .filter({ visible: true })
        .first(),
    /** Change une case du panneau : liste ou texte. */
    async changer(nom, valeur) {
      const c = g.champ(nom);
      const liste = c.locator('select');
      if (await liste.count()) {
        const v = await liste.locator('option').evaluateAll((l, x) => l.find((e) => e.textContent.trim().startsWith(x))?.value, valeur);
        if (v === undefined) throw new Error(`« ${valeur} » absent de « ${nom} »`);
        return o.choisir(liste, v);
      }
      await o.remplir(c.locator('input').first(), valeur);
      await o.touche('Enter');
    },
    /** Point du plan (mm) à l'écran. */
    ecran: (x, y) =>
      page.evaluate(
        ([x, y]) => {
          const svg = document.querySelector('[data-testid="canevas-plan"] svg');
          const r = svg.getBoundingClientRect();
          const [, tx, ty, e] = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(
            svg.querySelector(':scope > g').getAttribute('transform'),
          );
          return [r.x + Number(tx) + x * Number(e), r.y + Number(ty) + y * Number(e)];
        },
        [x, y],
      ),
    /** Rapproche l'image d'un morceau du plan : coins en mm, la maison des vidéos commence en 700, 300. */
    async pres(x1, y1, x2, y2) {
      const [a, b] = await g.ecran(x1 + 700, y1 + 300);
      const [c, d] = await g.ecran(x2 + 700, y2 + 300);
      await o.zoom([a, b, c - a, d - b], Math.max((c - a) * 1.12, (d - b) * 1.12 * (16 / 9)));
    },
    async surPlan(x, y, opt = { apres: 0.12 }) {
      await clic(await g.ecran(x, y), opt);
    },
    /** Rectangle du plan (mm) à l'écran. */
    async partie(x1, y1, x2, y2) {
      const [a, b] = [await g.ecran(x1, y1), await g.ecran(x2, y2)];
      return [a[0], a[1], b[0] - a[0], b[1] - a[1]];
    },
    /** Symboles posés sur la page affichée : milieu (mm), type, repère. */
    symbolesPlan: () =>
      page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
        const { numeroter } = await import('/src/modele/numerotation.ts');
        const { placables, dessinerPoses } = await import('/src/plan/symboles-plan.ts');
        const d = lireEtat().document;
        const p = d.plan.pages[lireEtatPlan().page ?? 0] ?? d.plan.pages[0];
        const num = numeroter(d.schema);
        const index = new Map(placables(d.schema, d.plan.libres, num).map((x) => [x.noeud.id, x]));
        return dessinerPoses(p, index, new Set(p.symboles.map((s) => s.id))).map((x) => ({
          noeudId: x.place.noeudId,
          type: x.placable.noeud.type,
          appareil: x.placable.noeud.proprietes.type ?? '',
          repere: `${num.get(x.place.noeudId)?.circuit ?? ''}${num.get(x.place.noeudId)?.numero ?? ''}`,
          x: x.coins.reduce((t, q) => t + q.x, 0) / 4,
          y: x.coins.reduce((t, q) => t + q.y, 0) / 4,
        }));
      }),
    /** Onglet d'un tableau (« Coffret principal ») et bouton du nouveau tableau. */
    tableau: (nom) => page.getByRole('button', { name: nom, exact: true }).first(),
    plusTD: () => page.getByRole('button', { name: 'TD', exact: true }).first(),
    async fermerBibliotheque() {
      const b = page.getByRole('button', { name: mots.fermer }).first();
      if (await b.isVisible().catch(() => false)) await clic(b);
    },
    /** Rectangle qui entoure plusieurs éléments (du `de`-ième au `a`-ième) : juste dans toutes les langues. */
    async groupe(selecteur, de = 0, a = 99) {
      const r = await page.evaluate(
        ([s, de, a]) => {
          const b = [...document.querySelectorAll(s)]
            .map((e) => e.getBoundingClientRect())
            .filter((x) => x.width && x.height)
            .slice(de, a + 1);
          if (!b.length) return null;
          const [x, y] = [Math.min(...b.map((q) => q.left)), Math.max(2, Math.min(...b.map((q) => q.top)))];
          return [x, y, Math.max(...b.map((q) => q.right)) - x, Math.max(...b.map((q) => q.bottom)) - y];
        },
        [selecteur, de, a],
      );
      if (!r) throw new Error(`rien à entourer : ${selecteur}`);
      return r;
    },
    /** Les cases du haut du plan : dans une langue plus longue, elles sont derrière le bouton « Affichage ». */
    async casesDuPlan() {
      const b = page.locator('.bouton-affichage');
      if ((await b.isVisible()) && (await b.getAttribute('aria-expanded')) !== 'true') await clic(b);
    },
    toutVoir: async () => clic(o.bouton(mots.toutVoir)),
    /** Prend un élément ; `cat` et `dossier` : où il est (la bibliothèque se referme après chaque pose). */
    async prendre(nom, { cat, dossier } = {}) {
      if (
        !(await g
          .element(nom)
          .isVisible()
          .catch(() => false))
      ) {
        if (cat && (await g.rail(cat).getAttribute('aria-pressed')) !== 'true') await g.categorie(cat, { apres: 0.15 });
        if (dossier) await g.ouvrirDossier(dossier, { apres: 0.15 });
      }
      await clic(g.element(nom), { apres: 0.25 });
    },
    /** Prend un élément de la bibliothèque et le pose sur un point orange. */
    async poser(nom, parents, q = {}) {
      await g.prendre(nom, q);
      await clic(await g.point(parents, q), { apres: 0.4 });
    },
    /** Ce qui se suit, sans aucune branche, derrière l'énième disjoncteur (contrôle) : « telerupteur:contact > cable ». */
    enSerie: (enieme = -1) =>
      page.evaluate(async (i) => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const l = [];
        const tour = (x) => {
          if (x.type === 'disjoncteur') l.push(x);
          x.enfants.forEach(tour);
        };
        tour(lireEtat().document.schema);
        const suite = [];
        for (let x = l.at(i).enfants; x.length; x = x[0].enfants) {
          if (x.length > 1) return 'plusieurs branches';
          const p = x[0].proprietes;
          suite.push(x[0].type !== 'relais' ? x[0].type : p.partie && p.partie !== 'complet' ? `${p.type}:${p.partie}` : p.type);
        }
        return suite.join(' > ');
      }, enieme),
    /** Nombre d'éléments d'un type dans le schéma (contrôle). */
    combien: (q) =>
      page.evaluate(async (q) => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        let n = 0;
        const tour = (x) => {
          if (Object.entries(q).every(([k, v]) => (k === 'type' ? x.type : x.proprietes[k === 'genre' ? 'type' : k]) === v)) n++;
          x.enfants.forEach(tour);
        };
        tour(lireEtat().document.schema);
        return n;
      }, q),
  };
  void zone;
  return g;
}
