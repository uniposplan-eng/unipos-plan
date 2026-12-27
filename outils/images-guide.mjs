// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Captures d'écran des guides de l'onglet Extra (demande de l'utilisateur du 2/11/2026 : des
// exemples complets de maisons, avec de bonnes images). Playwright ouvre le vrai programme, fait
// les gestes et prend les images : un cadre rouge entoure l'endroit où cliquer, et le schéma est
// agrandi sur la partie expliquée. Les images vont dans public/guide (src/guides/guides.ts les
// cite). Refaire les images quand l'écran ou un exemple change.
//
//   npm run images-guide                (toutes)
//   npm run images-guide -- dupont      (seulement les séances dont le nom commence par « dupont »)
//   npm run images-guide -- --langue=nl (images du logiciel en néerlandais, dans public/guide/nl ;
//                                         idem --langue=de ; d'abord node outils/exemples-langues.mjs)
//   --sortie=dossier --pleines-couleurs --finesse=2 : images pour le site de présentation (ailleurs,
//                                         sans réduction à 256 couleurs, plus fines)

import path from 'node:path';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { racine } from './commun.mjs';
import { allegerPng } from './alleger-images.mjs';
import { empreinteTexte, textesATraduire } from './textes-commun.mjs';

// Langue des images : les boutons sont cherchés par leur nom traduit, l'exemple ouvert est sa
// version traduite (src/guides/exemples/nl ou de), et les images vont dans public/guide/nl ou de.
const LANGUE = process.argv.find((a) => a.startsWith('--langue='))?.slice(9) ?? 'fr';
const dico = LANGUE === 'fr' ? {} : JSON.parse(readFileSync(path.join(racine, 'src/langues', `${LANGUE}.json`), 'utf8'));
const francais = new Map();
const PROPRES = JSON.parse(readFileSync(path.join(racine, 'src/guides/exemples/traductions.json'), 'utf8'));
/** Nom d'un bouton, d'une case… dans la langue des images. */
function T(fr) {
  if (LANGUE === 'fr') return fr;
  const tr = dico[empreinteTexte(fr)];
  if (tr !== undefined) return tr;
  // « Variantes : Différentiel 30 mA » : les deux morceaux sont traduits.
  const m = /^(Variantes|Dossier|Choix) : (.+)$/.exec(fr);
  if (m) return T(`${m[1]} : {nom}`).replace('{nom}', T(m[2]));
  throw new Error(`Pas de traduction (${LANGUE}) pour « ${fr} »`);
}
/** Début d'un libellé (« Ce qu’il commande… ») : le libellé entier traduit qui commence ainsi. */
function Tdebut(fr) {
  if (LANGUE === 'fr') return fr;
  if (!francais.size) for (const fr2 of textesATraduire().keys()) francais.set(fr2, true);
  try {
    return T(fr);
  } catch {
    const cle = [...francais.keys()].find((k) => k.startsWith(fr));
    if (!cle) throw new Error(`Pas de libellé qui commence par « ${fr} »`);
    return T(cle);
  }
}
const echapper = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Texte écrit dans un dossier d'exemple (nom de circuit…), tel qu'il est dans sa version traduite. */
function Tdonnee(fr) {
  if (LANGUE === 'fr') return fr;
  const propre = PROPRES[fr]?.[LANGUE === 'nl' ? 0 : 1];
  if (propre !== undefined) return propre === '=' ? fr : propre;
  return dico[empreinteTexte(fr)] ?? fr;
}
/** Expression « commence par ce texte » dans la langue des images. */
const debutDe = (fr) => new RegExp('^' + echapper(T(fr)));

const option = (nom) => process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3);
const SORTIE = option('sortie');
const PLEINES_COULEURS = process.argv.includes('--pleines-couleurs');
const FINESSE = option('finesse') ? Number(option('finesse')) : undefined;
const dossierImages = SORTIE ? path.resolve(SORTIE, LANGUE) : path.join(racine, 'public', 'guide', ...(LANGUE === 'fr' ? [] : [LANGUE]));
const LARGEUR = 1280;
const HAUTEUR = 720;

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1441, strictPort: false } });
await serveur.listen();
const adresse = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch();
const demandees = process.argv.slice(2).filter((a) => !a.startsWith('--'));
await mkdir(dossierImages, { recursive: true });
let echecs = 0;

/** Pas de fenêtres de fichiers du navigateur pendant les gestes. */
function scriptPage() {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
}

/** Ce que les gestes peuvent faire dans la page. */
function outils(page) {
  const c = {
    page,
    /** Capture de l'étape (prise juste avant son geste), sinon capture à la fin de l'étape. */
    image: null,
    dernierPose: [0, 0],
    attendre: (ms) => page.waitForTimeout(ms),
    onglet: (nom) => page.locator('.onglets-principaux').getByRole('button', { name: T(nom), exact: true }),
    // Déjà ouverte : refermée d'abord (sinon le clic la refermerait).
    categorie: (nom) => async () => {
      const b = page.locator(`.palette-rail button[aria-label="${T(nom)}"]`).first();
      if ((await b.getAttribute('aria-pressed')) === 'true') {
        await b.click();
        await page.waitForTimeout(200);
      }
      return b;
    },
    // Un circuit tout fait est rangé dans un dossier de sa catégorie : il est ouvert s'il le faut.
    element: (nom) => async () => {
      const cible = page.locator(`.palette button[aria-label="${T(nom)}"]`).first();
      if (await cible.isVisible()) return cible;
      // Repérés par leur nom (un repère « fermé » changerait de cible dès qu'un dossier s'ouvre).
      const noms = await page
        .locator('.palette-dossier[aria-label]')
        .evaluateAll((l) => l.filter((b) => b.offsetParent).map((b) => b.getAttribute('aria-label')));
      for (const n of noms) {
        const d = page.locator(`.palette-dossier[aria-label="${n}"]`).first();
        // Le panneau des variantes ouvert peut couvrir le dossier : clic direct dans la page.
        if ((await d.getAttribute('aria-expanded')) !== 'true') await d.evaluate((b) => b.click());
        await page.waitForTimeout(250);
        if (await cible.isVisible()) return cible;
      }
      // Bibliothèque du 11/11 : modèles courants derrière « Tous les disjoncteurs » (différentiels…).
      const tous = await page.locator('.palette-tous').evaluateAll((l) => l.filter((b) => b.offsetParent).map((b) => b.textContent));
      for (const n of tous) {
        const d = page.locator('.palette-tous', { hasText: n }).first();
        if ((await d.getAttribute('aria-expanded')) !== 'true') await d.evaluate((b) => b.click());
        await page.waitForTimeout(250);
        if (await cible.isVisible()) return cible;
      }
      return cible;
    },
    boutonPlan: (fr) => {
      const nom = T(fr);
      return page
        .locator('.palette-plan .palette-panneau button')
        .filter({ has: page.locator(`xpath=self::*[@aria-label="${nom}" or normalize-space(.)="${nom}"]`) })
        .first();
    },
    async aller(x, y) {
      await page.mouse.move(x, y);
    },
    /** Capture avec un cadre rouge autour de la cible (un rond pour un point du schéma ou du plan). */
    async capturer(p) {
      // Souris hors des boutons : sinon la bulle d'aide du clic précédent cache la cible.
      await page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
      await page.waitForTimeout(250);
      await page.evaluate((p) => {
        const b = p.boite ?? { x: p.x - 14, y: p.y - 14, width: 28, height: 28 };
        const d = document.createElement('div');
        d.id = 'cadre-guide';
        d.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;left:${b.x - 5}px;top:${b.y - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:3px solid #e03131;border-radius:${p.boite ? '6px' : '50%'}`;
        document.body.appendChild(d);
      }, p);
      c.image = await page.screenshot();
      await page.evaluate(() => document.getElementById('cadre-guide')?.remove());
    },
    async centre(cible) {
      if (typeof cible === 'function') cible = await cible();
      if (!cible) throw new Error('cible introuvable');
      if (cible.erreur) throw new Error(cible.erreur);
      if ('x' in cible && 'y' in cible && !('locator' in cible)) return cible;
      await cible.waitFor({ state: 'visible', timeout: 4000 });
      await cible.scrollIntoViewIfNeeded();
      const b = await cible.boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, boite: b };
    },
    async survoler(cible) {
      const p = await c.centre(cible);
      await c.capturer(p);
      await c.aller(p.x, p.y);
    },
    async cliquer(cible, bouton = 'left') {
      const p = await c.centre(cible);
      await c.capturer(p);
      await c.aller(p.x, p.y);
      await page.waitForTimeout(150);
      await page.mouse.click(p.x, p.y, { button: bouton });
      await page.waitForTimeout(450);
    },
    async touche(t) {
      await page.keyboard.press(t);
      await page.waitForTimeout(300);
    },
    /** Point du plan (mm) vers l'écran. */
    ecranPlan: (x, y) =>
      page.evaluate(
        (p) => {
          const svg = document.querySelector('[data-testid="canevas-plan"] svg');
          const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(
            svg.querySelector(':scope > g').getAttribute('transform'),
          );
          const r = svg.getBoundingClientRect();
          return { x: r.left + Number(m[1]) + p.x * Number(m[3]), y: r.top + Number(m[2]) + p.y * Number(m[3]) };
        },
        { x, y },
      ),
    async cliquerPlan(x, y, bouton = 'left') {
      await c.cliquer(await c.ecranPlan(x, y), bouton);
    },
    /** Milieu (mm) du dessin de chaque symbole de la page affichée, par noeudId, dans l'ordre de pose. */
    symbolesPlan: () =>
      page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
        const { numeroter } = await import('/src/modele/numerotation.ts');
        const { placables, dessinerPoses } = await import('/src/plan/symboles-plan.ts');
        const d = lireEtat().document;
        const page = d.plan.pages[lireEtatPlan().page ?? 0] ?? d.plan.pages[0];
        const index = new Map(placables(d.schema, d.plan.libres, numeroter(d.schema)).map((p) => [p.noeud.id, p]));
        return dessinerPoses(page, index, new Set(page.symboles.map((s) => s.id))).map((x) => ({
          noeudId: x.place.noeudId,
          type: x.placable.noeud.type,
          appareil: x.placable.noeud.proprietes.type ?? '',
          x: x.coins.reduce((t, p) => t + p.x, 0) / 4,
          y: x.coins.reduce((t, p) => t + p.y, 0) / 4,
        }));
      }),
    /** Capture d'une partie du plan (mm), sans les barres du programme. */
    async cadrePlan(x1, y1, x2, y2) {
      await page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
      await page.waitForTimeout(300);
      const a = await c.ecranPlan(x1, y1);
      const b = await c.ecranPlan(x2, y2);
      c.image = await page.screenshot({ clip: { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y } });
    },
    /** Point orange : derrière un élément de ces types (« differentiel:30 »…), dans un circuit donné. */
    point: (q) => async () => {
      const chercher = () =>
        page.evaluate(async (q) => {
          const { lireEtat } = await import('/src/editeur/etat.ts');
          const parents = new Map();
          const parId = new Map();
          const tour = (n, p) => {
            parId.set(n.id, n);
            if (p) parents.set(n.id, p);
            n.enfants.forEach((e) => tour(e, n));
          };
          tour(lireEtat().document.schema, null);
          const circuitDe = (n) => {
            for (let x = n; x; x = parents.get(x.id)) if (x.type === 'disjoncteur') return x;
            return null;
          };
          const disjoncteurs = [];
          parId.forEach((n) => n.type === 'disjoncteur' && disjoncteurs.push(n));
          const touchable = (e) => {
            const r = e.getBoundingClientRect();
            if (!r.width) return false;
            const d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return !!d && (d === e || e.contains(d));
          };
          const points = [...document.querySelectorAll('circle.emplacement:not(.emplacement-libre)')].filter(touchable);
          const bon = (p, souhait) => {
            const n = parId.get(p.getAttribute('data-parent') ?? '');
            if (!n || !(souhait === n.type || souhait === `${n.type}:${n.proprietes.sensibilite}`)) return false;
            if (q.vide && n.enfants.length) return false;
            if (!q.circuit) return true;
            const d = circuitDe(n);
            if (q.circuit === 'dernier') return !!d && d === disjoncteurs.at(-1);
            return !!d && String(d.proprietes.nomCircuit ?? '').startsWith(q.circuitTraduit ?? q.circuit);
          };
          for (const s of q.parents) {
            const p = points.filter((x) => bon(x, s)).at(-1);
            if (p) {
              const r = p.getBoundingClientRect();
              return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            }
          }
          const tous = [...document.querySelectorAll('circle.emplacement:not(.emplacement-libre)')];
          const dessus = (e) => {
            const r = e.getBoundingClientRect();
            const d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return `${parId.get(e.getAttribute('data-parent'))?.type}/${d?.closest('[class]')?.getAttribute('class')}`;
          };
          return { erreur: `aucun point (${tous.length} : ${tous.map(dessus).join(' ')})` };
        }, q);
      let p = await chercher();
      if (p?.erreur) {
        await c.cliquer(page.getByRole('button', { name: T('Tout voir') }).first());
        p = await chercher();
      }
      return p;
    },
    /** Symbole du schéma d'un élément du dossier (« Tout voir » d'abord s'il est caché). */
    symbole: (q) => async () => {
      const chercher = () =>
        page.evaluate(async (q) => {
          const { lireEtat } = await import('/src/editeur/etat.ts');
          let t;
          const tour = (n, p) => {
            if (
              !t &&
              n.type === q.type &&
              (!q.sousDisjoncteur || p?.type === 'disjoncteur') &&
              (!q.avecAdresse || String(n.proprietes.adresse ?? '').trim())
            )
              t = n;
            n.enfants.forEach((e) => tour(e, n));
          };
          tour(lireEtat().document.schema, null);
          const e = t && document.querySelector(`[data-noeud="${t.id}"]`);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          const d = document.elementFromPoint(x, y);
          return d && e.contains(d) ? { x, y } : 'cache';
        }, q);
      let p = await chercher();
      if (p === 'cache') {
        await c.cliquer(page.getByRole('button', { name: T('Tout voir') }).first());
        p = await chercher();
      }
      return p === 'cache' ? null : p;
    },
    async champCase(fr, groupeFr) {
      const nom = Tdebut(fr);
      const groupe = groupeFr && T(groupeFr);
      const option = page
        .locator('.option')
        .filter({ has: page.locator(`xpath=./*[self::label or self::span][starts-with(normalize-space(.), "${nom}")]`) })
        .first();
      if (!(await option.isVisible()) && groupe) await c.cliquer(page.locator('.grille-titre', { hasText: groupe }).first());
      return option;
    },
    async montrerChamp(nom, groupe) {
      const b = await (await c.champCase(nom, groupe)).boundingBox();
      await c.aller(b.x + 30, b.y + b.height / 2);
    },
    async changerChamp(nom, groupe, valeurFr) {
      // Valeur écrite (nom d'un circuit…) : traduite si le logiciel la connaît.
      let valeur = valeurFr;
      try {
        valeur = T(valeurFr);
      } catch {
        // nombre ou texte propre : gardé tel quel
      }
      const option = await c.champCase(nom, groupe);
      const select = option.locator('select');
      if (await select.count()) {
        await c.cliquer(select);
        await page.waitForTimeout(400);
        const choix = await select
          .locator('option')
          .evaluateAll((o, v) => o.find((x) => x.textContent.trim().startsWith(v))?.value, valeur);
        await select.selectOption(choix);
      } else {
        // Une valeur proposée (petit bouton sous la case) : on clique dessus ; sinon on la tape.
        const propose = option.getByRole('button', { name: valeur, exact: true });
        if (await propose.count()) await c.cliquer(propose.first());
        else {
          const champ = option.locator('input').first();
          await c.cliquer(champ);
          await champ.fill('');
          await page.keyboard.type(valeur, { delay: 90 });
          await page.keyboard.press('Enter');
        }
      }
      await page.waitForTimeout(400);
    },
    /** Pose le symbole tenu en main à la place qu'il avait dans l'exemple ; faux s'il n'y a plus rien. */
    async poserSuivant() {
      const p = await page.evaluate(async () => {
        const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
        const pose = lireEtatPlan().pose;
        return pose?.genre === 'schema' ? window.__placesExemple?.[pose.noeudId] : null;
      });
      if (!p) return false;
      c.dernierPose = [p.x, p.y];
      await c.cliquerPlan(p.x, p.y);
      return true;
    },
    /** Capture sans clic : avec un cadre autour de la cible, ou de tout l'écran sans cadre. */
    async encadrer(cible) {
      if (cible) return c.capturer(await c.centre(cible));
      await page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
      await page.waitForTimeout(400);
      c.image = await page.screenshot();
    },
    /** Écrit la dernière capture dans public/guide. */
    async garder(nom) {
      const sortie = path.join(dossierImages, nom);
      const interdit = page.getByText(/multifil|meerdraad|mehrstrich/i).filter({ visible: true });
      if (await interdit.count()) throw new Error('le multifilaire se voit');
      await writeFile(sortie, c.image ?? (await page.screenshot()));
      if (!PLEINES_COULEURS) allegerPng(sortie); // 256 couleurs, sans différence visible (14/11/2026 : appli Android trop lourde)
      c.images.push(nom);
      c.poids += (await stat(sortie)).size;
      c.image = null;
    },
    images: [],
    poids: 0,
    toutVoir: () => page.getByRole('button', { name: T('Tout voir') }).first(),
    /** Symbole du schéma : le premier nœud qui a ces propriétés ({ type, sensibilite… }). */
    noeud: (q) => async () => {
      const id = await page.evaluate(async (q) => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        let t;
        const tour = (n) => {
          if (!t && Object.entries(q).every(([k, v]) => (k === 'type' ? n.type : n.proprietes[k]) === v)) t = n;
          n.enfants.forEach(tour);
        };
        tour(lireEtat().document.schema);
        return t?.id;
      }, q);
      return id ? page.locator(`[data-noeud="${id}"]`).first() : null;
    },
    /**
     * Agrandit le schéma sur des circuits (par leur nom ; « parent:Nom » prend aussi le
     * différentiel au-dessus) : la molette zoome autour du pointeur, quelques coups suffisent.
     */
    async agrandir(nomsFr) {
      // Noms des circuits tels qu'ils sont écrits dans l'exemple traduit.
      const noms = nomsFr.map((n) => (n.startsWith('parent:') ? 'parent:' + Tdonnee(n.slice(7)) : Tdonnee(n)));
      const boite = () =>
        page.evaluate(async (noms) => {
          const { lireEtat } = await import('/src/editeur/etat.ts');
          const ids = new Set();
          const parents = new Map();
          const tout = (n) => {
            ids.add(n.id);
            n.enfants.forEach(tout);
          };
          const tour = (n, p) => {
            if (p) parents.set(n.id, p);
            for (const nom of noms) {
              const [avecParent, cherche] = nom.startsWith('parent:') ? [true, nom.slice(7)] : [false, nom];
              if (n.type === 'disjoncteur' && n.proprietes.nomCircuit === cherche) tout(avecParent ? p : n);
            }
            n.enfants.forEach((e) => tour(e, n));
          };
          tour(lireEtat().document.schema, null);
          const r = [...document.querySelectorAll('[data-noeud]')]
            .filter((e) => ids.has(e.getAttribute('data-noeud')))
            .map((e) => e.getBoundingClientRect())
            .filter((b) => b.width || b.height);
          if (!r.length) return null;
          const x = Math.min(...r.map((b) => b.left));
          const y = Math.min(...r.map((b) => b.top));
          const toile = document.querySelector('[data-noeud]').closest('svg').parentElement.getBoundingClientRect();
          return {
            b: { x: x - 30, y: y - 70, l: Math.max(...r.map((b) => b.right)) - x + 60, h: Math.max(...r.map((b) => b.bottom)) - y + 100 },
            t: { x: toile.left, y: toile.top, l: toile.width, h: toile.height },
          };
        }, noms);
      // Événement de molette envoyé dans la page : celui de Playwright arrive par morceaux, en retard.
      const molette = async (x, y, f) => {
        await page.evaluate(
          ({ x, y, f }) =>
            document
              .elementFromPoint(x, y)
              ?.dispatchEvent(
                new WheelEvent('wheel', { deltaY: -Math.log(f) / 0.0015, clientX: x, clientY: y, bubbles: true, cancelable: true }),
              ),
          { x, y, f },
        );
        await page.waitForTimeout(150);
      };
      const dedans = (t, x, y) => [Math.min(t.x + t.l - 8, Math.max(t.x + 8, x)), Math.min(t.y + t.h - 8, Math.max(t.y + 8, y))];
      let z;
      for (let i = 0; i < 24; i++) {
        z = await boite();
        if (!z) throw new Error(`circuits introuvables : ${noms.join(', ')}`);
        const { b, t } = z;
        const besoin = Math.min(t.l / b.l, t.h / b.h);
        const c0 = { x: b.x + b.l / 2, y: b.y + b.h / 2 };
        const m = { x: t.x + t.l / 2, y: t.y + t.h / 2 };
        if (Math.abs(besoin - 1) > 0.04) {
          const f = Math.min(2.5, Math.max(0.4, besoin));
          await molette(...dedans(t, c0.x + (c0.x - m.x) / (f - 1), c0.y + (c0.y - m.y) / (f - 1)), f);
        } else {
          const d = { x: m.x - c0.x, y: m.y - c0.y };
          if (Math.hypot(d.x, d.y) < 8) break;
          // Glisser sans clic : zoomer ×1,5 en un point puis ×1/1,5 en un autre déplace la vue.
          await molette(...dedans(t, m.x - 1.5 * d.x, m.y - 1.5 * d.y), 1.5);
          await molette(...dedans(t, m.x + 1.5 * d.x, m.y + 1.5 * d.y), 1 / 1.5);
        }
      }
      await page.waitForTimeout(300);
      // La partie agrandie seulement (sans les barres du programme), pour la montrer en grand.
      const { b, t } = (await boite()) ?? z;
      const x = Math.max(t.x, b.x);
      const y = Math.max(t.y, b.y);
      c.image = await page.screenshot({
        clip: { x, y, width: Math.min(t.x + t.l, b.x + b.l) - x, height: Math.min(t.y + t.h, b.y + b.h) - y },
      });
    },
  };
  return c;
}

/**
 * Dossier de départ : « nouveau », un exemple des guides (« dupont »), ou un exemple dont on a
 * retiré du plan les symboles d'un circuit (« dupont-sans-I »), pour les reposer devant la caméra.
 */
async function preparer(page, depart) {
  if (depart === 'nouveau') return;
  await page.evaluate(
    async ([depart, langue]) => {
      const [nom, , circuit] = depart.startsWith('dupont2') ? ['dupont2'] : depart.split('-');
      const fichiers = {
        dupont: 'maison-dupont',
        dupont2: 'maison-dupont-2',
        'dupont2-avant': 'maison-dupont-2-avant',
        'dupont2-huit': 'maison-dupont-2-huit',
        lambert: 'immeuble-lambert',
      };
      const sous = langue === 'fr' ? '' : `${langue}/`;
      const { default: texte } = await import(`/src/guides/exemples/${sous}${fichiers[depart] ?? fichiers[nom]}.unipos?raw`);
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const { ouvrirDocument } = await import('/src/editeur/etat.ts');
      const { numeroter } = await import('/src/modele/numerotation.ts');
      const doc = lireTexte(texte).document;
      if (circuit) {
        const reperes = numeroter(doc.schema);
        const page = doc.plan.pages[0];
        const places = {};
        page.symboles = page.symboles.filter((s) => {
          const retire = reperes.get(s.noeudId)?.circuit === circuit;
          if (retire) places[s.noeudId] = s.position;
          return !retire;
        });
        window.__placesExemple = places;
      }
      ouvrirDocument(doc, { nom: `${nom}.unipos` });
    },
    [depart, LANGUE],
  );
  await page.waitForTimeout(500);
}

const SCHEMA = 'Schéma unifilaire';
const PLAN = 'Plan de position';

/** Séances de prises de vue : un dossier de départ, des gestes, des images gardées en chemin. */
/** Repère de chaque symbole (« ? » s'il est encore à raccorder) : contrôle en texte d'un geste. */
async function verifierReperes(c, syms, attendu, quoi) {
  const vu = await c.page.evaluate(
    async (ids) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { numeroter } = await import('/src/modele/numerotation.ts');
      const d = lireEtat().document;
      const r = numeroter(d.schema);
      const libres = new Set(d.plan.libres.filter((n) => n.proprietes.aRaccorder === true).map((n) => n.id));
      return ids.map((id) => (libres.has(id) ? '?' : `${r.get(id)?.circuit ?? ''}${r.get(id)?.numero ?? ''}`)).join(' ');
    },
    syms.map((x) => x.noeudId),
  );
  if (vu !== attendu) throw new Error(`${quoi} : « ${vu} » au lieu de « ${attendu} »`);
}

const SEANCES = {
  'dupont-document': {
    depart: 'dupont',
    gestes: async (c) => {
      await c.cliquer(c.onglet('Document'));
      await c.encadrer();
      await c.garder('dupont-document.png');
      await c.encadrer(c.page.getByText(T('Tension et nature du courant')).first());
      await c.garder('dupont-reseau.png');
    },
  },
  'dupont-schema-gestes': {
    depart: 'nouveau',
    gestes: async (c) => {
      await c.cliquer(c.onglet(SCHEMA));
      await c.encadrer(c.noeud({ type: 'differentiel', sensibilite: 300 }));
      await c.garder('dupont-depart.png');
      await c.cliquer(c.categorie('Disjoncteurs et différentiels'));
      await c.encadrer(c.element('Différentiel 30 mA'));
      await c.garder('dupont-choisir-30ma.png');
      await c.cliquer(c.element('Différentiel 30 mA'));
      await c.cliquer(c.point({ parents: ['differentiel:300'] }));
      await c.garder('dupont-poser-30ma.png');
      await c.cliquer(c.categorie('Disjoncteurs et différentiels'));
      await c.cliquer(c.element('Circuit de prises (20 A)'));
      await c.cliquer(c.point({ parents: ['differentiel:30'] }));
      await c.garder('dupont-poser-circuit.png');
      await c.touche('Escape');
      // « Tout voir » d'abord : sinon le disjoncteur peut être sous la barre d'outils et le clic ne le choisit pas.
      await c.cliquer(c.toutVoir());
      await c.cliquer(c.noeud({ type: 'disjoncteur' }));
      await c.encadrer(await c.champCase('Nom du circuit'));
      await c.garder('dupont-nom-circuit.png');
    },
  },
  'dupont-schema-fini': {
    depart: 'dupont',
    // Images en double finesse : le schéma agrandi reste net quand on le montre en grand.
    finesse: 2,
    gestes: async (c) => {
      await c.cliquer(c.onglet(SCHEMA));
      const zone = async (noms, image) => {
        await c.page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
        await c.toutVoir().click();
        await c.attendre(300);
        await c.agrandir(noms);
        await c.garder(image);
      };
      await zone(['parent:Salle de bain'], 'dupont-30ma.png');
      await zone(['Prises séjour', 'Prises bureau et palier'], 'dupont-circuits.png');
      await zone(['Éclairage étage'], 'dupont-eclairage-etage.png');
      await zone(['Carte domotique', 'Bus des boutons-poussoirs'], 'dupont-domotique.png');
      await zone(['Éclairage rez (domotique)'], 'dupont-domotique-sorties.png');
      await zone(['Taque de cuisson', 'parent:Borne de recharge', 'Photovoltaïque'], 'dupont-borne-pv.png');
      await c.cliquer(c.toutVoir());
      await c.encadrer(c.toutVoir());
      await c.garder('dupont-schema.png');
    },
  },
  'dupont-plan-gestes': {
    depart: 'nouveau',
    gestes: async (c) => {
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.categorie('Construction (murs, portes, fenêtres…)'));
      await c.encadrer(c.boutonPlan('Mur'));
      await c.garder('dupont-mur.png');
      await c.cliquer(c.boutonPlan('Mur'));
      for (const [x, y] of [
        [0, 0],
        [8000, 0],
        [8000, 5000],
        [0, 5000],
        [0, 0],
      ])
        await c.cliquerPlan(x, y);
      await c.cliquerPlan(4000, 2500, 'right');
      await c.cliquer(c.toutVoir());
      await c.cliquer(c.categorie('Textes et noms des pièces'));
      await c.encadrer(c.boutonPlan('Cuisine'));
      await c.garder('dupont-pieces.png');
    },
  },
  'dupont-plan-poser': {
    depart: 'dupont-sans-M',
    gestes: async (c) => {
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.toutVoir());
      await c.encadrer(c.page.locator('.palette-rail-circuit').filter({ hasText: /^M$/ }));
      await c.garder('dupont-lettre.png');
      await c.cliquer(c.page.locator('.palette-rail-circuit').filter({ hasText: /^M$/ }));
      await c.cliquer(c.page.locator('.palette-plan .palette-panneau .palette-elements button').first());
      await c.poserSuivant();
      await c.garder('dupont-poser.png');
    },
  },
  'dupont-plan-fini': {
    depart: 'dupont',
    gestes: async (c) => {
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('dupont-plan-rez.png');
      const etage = c.page.locator('button', { hasText: debutDe('Étage') }).first();
      await c.cliquer(etage);
      await c.cliquer(c.toutVoir());
      await c.encadrer(etage);
      await c.garder('dupont-plan-etage.png');
    },
  },
  'dupont-imprimer': {
    depart: 'dupont',
    gestes: async (c) => {
      await c.cliquer(c.onglet('Imprimer'));
      await c.encadrer(c.page.getByRole('button', { name: T('Dossier complet') }).first());
      await c.garder('dupont-imprimer.png');
    },
  },
  // Maison Dupont, deuxième exemple : tétra, le plan d'abord (symboles « à raccorder », puis « Attribuer à »).
  'dupont2-document': {
    depart: 'dupont2',
    gestes: async (c) => {
      await c.cliquer(c.onglet('Document'));
      await c.encadrer(c.page.getByText(T('Tension et nature du courant')).first());
      await c.garder('dupont2-reseau.png');
    },
  },
  'dupont2-depart': {
    depart: 'nouveau',
    gestes: async (c) => {
      await c.cliquer(c.onglet(SCHEMA));
      await c.cliquer(c.noeud({ type: 'differentiel', sensibilite: 300 }));
      await c.encadrer(await c.champCase('Nombre de pôles'));
      await c.garder('dupont2-poles.png');
      await c.changerChamp('Nombre de pôles', undefined, '4');
      // Le câble du compteur au coffret : déjà 4 conducteurs dans un nouveau dossier.
      await c.cliquer(c.noeud({ type: 'cable', pose: 'indeterminee' }));
      await c.encadrer(await c.champCase('Nombre de conducteurs'));
      await c.garder('dupont2-cable.png');
      await c.cliquer(c.categorie('Disjoncteurs et différentiels'));
      await c.cliquer(async () => c.page.locator('.palette-tous', { hasText: T('Tous les différentiels') }).first());
      await c.encadrer(c.element('Différentiel 30 mA tétrapolaire'));
      await c.garder('dupont2-choisir-30ma.png');
      await c.cliquer(c.element('Différentiel 30 mA tétrapolaire'));
      await c.cliquer(c.point({ parents: ['differentiel:300'] }));
      await c.touche('Escape');
      await c.cliquer(c.toutVoir());
      await c.encadrer(c.noeud({ type: 'differentiel', sensibilite: 30 }));
      await c.garder('dupont2-30ma.png');
    },
  },
  // Immeuble Lambert, troisième exemple : circuits de commande (bobine et contact, KM1, KA1…).
  'lambert-gestes': {
    depart: 'nouveau',
    finesse: 2,
    gestes: async (c) => {
      const TOUT_FAIT = 'Thermostat → relais → chaudière (2 circuits)';
      await c.cliquer(c.onglet(SCHEMA));
      await c.cliquer(c.categorie('Relais, télérupteurs et détecteurs'));
      await c.encadrer(c.element(TOUT_FAIT));
      await c.garder('lambert-bibliotheque.png');
      await c.cliquer(c.element(TOUT_FAIT));
      await c.cliquer(c.point({ parents: ['differentiel:300'] }));
      await c.touche('Escape');
      // Contrôle en texte : deux circuits, la bobine dans le premier, le contact dans le second.
      const vu = await c.page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const t = [];
        const tour = (n) => {
          if (n.type === 'disjoncteur') t.push('|');
          if (n.type === 'relais') t.push(`${n.proprietes.type}:${n.proprietes.partie ?? 'complet'}:${n.proprietes.repere ?? ''}`);
          n.enfants.forEach(tour);
        };
        tour(lireEtat().document.schema);
        return t.join(' ');
      });
      if (vu !== '| thermostat:complet: relais:bobine:KA1 | relais:contact:KA1') throw new Error(`circuit tout fait : « ${vu} »`);
      await c.page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
      await c.toutVoir().click();
      await c.attendre(300);
      await c.encadrer();
      await c.garder('lambert-tout-fait.png');
      await c.cliquer(c.noeud({ type: 'relais', partie: 'bobine' }));
      await c.cliquer(c.toutVoir());
      await c.encadrer(await c.champCase('Partie dessinée'));
      await c.garder('lambert-bobine.png');
    },
  },
  'lambert-schema': {
    depart: 'lambert',
    finesse: 2,
    gestes: async (c) => {
      await c.cliquer(c.onglet(SCHEMA));
      const zone = async (noms, image) => {
        await c.page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
        await c.toutVoir().click();
        await c.attendre(300);
        await c.agrandir(noms);
        await c.garder(image);
      };
      await zone(['Cage d’escalier : boutons et minuterie', 'Cage d’escalier : 10 lampes'], 'lambert-escalier.png');
      await zone(['Éclairage extérieur : crépusculaire', 'Éclairage extérieur'], 'lambert-exterieur.png');
      await zone(['Couloir des caves : boutons', 'Couloir des caves : 3 lampes'], 'lambert-caves.png');
      await zone(['Chaufferie et local compteurs'], 'lambert-locaux.png');
      await zone(['Local vélos et poubelles'], 'lambert-velos.png');
      await zone(['Éclairage de sécurité'], 'lambert-securite.png');
      await zone(['Chaudière : thermostat', 'Chaudière et circulateur'], 'lambert-chaudiere.png');
      await zone(['Boiler : horloge', 'Boiler', 'Ventilation des caves'], 'lambert-boiler.png');
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('lambert-schema.png');
    },
  },
  'dupont2-domotique-gestes': {
    depart: 'nouveau',
    finesse: 2,
    gestes: async (c) => {
      await c.cliquer(c.onglet(SCHEMA));
      await c.cliquer(c.categorie('Disjoncteurs et différentiels'));
      await c.cliquer(c.element('Différentiel 30 mA'));
      await c.cliquer(c.point({ parents: ['differentiel:300'] }));
      await c.cliquer(c.categorie('Domotique'));
      await c.cliquer(c.element('Circuit des sorties domotiques (16 A)'));
      await c.cliquer(c.point({ parents: ['differentiel:30'] }));
      await c.touche('Escape');
      await c.cliquer(c.toutVoir());
      // La lampe X1 proposée (façon « bus ») : effacée.
      await c.cliquer(c.noeud({ type: 'point-lumineux', adresse: 'X1' }));
      await c.garder('dupont2-effacer-x1.png');
      await c.touche('Delete');
      // Un seul module pour toute la maison : rien à écrire au-dessus (« Sorties 1 à 12 » effacé).
      await c.cliquer(c.noeud({ type: 'module' }));
      const commande = (await c.champCase('Ce qu’il commande')).locator('input').first();
      await c.cliquer(commande);
      await commande.fill('');
      await c.touche('Enter');
      await c.attendre(400);
      await c.encadrer(await c.champCase('Ce qu’il commande'));
      await c.garder('dupont2-module.png');
      await c.cliquer(c.categorie('Domotique'));
      await c.cliquer(c.element('Ligne : 2 boutons-poussoirs → relais → point lumineux'));
      await c.cliquer(c.point({ parents: ['module'] }));
      await c.garder('dupont2-ligne.png');
      await c.cliquer(c.categorie('Domotique'));
      await c.cliquer(c.element('Ligne : bouton-poussoir → relais → point lumineux'));
      await c.cliquer(c.point({ parents: ['module'] }));
      await c.touche('Escape');
      await c.page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
      await c.toutVoir().click();
      await c.attendre(300);
      await c.agrandir(['Éclairage domotique']);
      await c.garder('dupont2-lignes.png');
    },
  },
  'dupont2-plan-raccorder': {
    depart: 'dupont2-avant',
    gestes: async (c) => {
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('dupont2-a-raccorder.png');
      await c.cliquer(c.categorie('À raccorder : poser prises, interrupteurs et lampes avant de faire le schéma'));
      // Les tiroirs (2/12/2026) : tous fermés, on voit leurs titres.
      while (await c.page.locator('.tiroir-raccorder-titre[aria-expanded="true"]').count())
        await c.page.locator('.tiroir-raccorder-titre[aria-expanded="true"]').first().click();
      await c.encadrer(c.page.locator('.palette-plan .palette-panneau').first());
      await c.garder('dupont2-raccorder.png');
    },
  },
  'dupont2-grouper': {
    depart: 'dupont2-avant',
    finesse: 2,
    gestes: async (c) => {
      const plusieurs = c.page.locator('button', { hasText: T('Plusieurs') }).first();
      const attribuer = c.page.getByRole('button', { name: debutDe('Attribuer à un circuit') }).first();
      const choix = c.page.locator('.attribuer-circuit select').first();
      const verifier = (syms, attendu, quoi) => verifierReperes(c, syms, attendu, quoi);
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.toutVoir());
      await c.cliquer(plusieurs);
      await c.garder('dupont2-plusieurs.png');
      // Le 3D du hall et ses deux lampes : les cinq premiers symboles posés.
      let syms = await c.symbolesPlan();
      const troisD = syms.slice(0, 5);
      for (const x of troisD) await c.cliquerPlan(x.x, x.y);
      await c.encadrer(attribuer);
      await c.garder('dupont2-attribuer.png');
      await c.cliquer(attribuer);
      await verifier(troisD, 'A1 A1 A1 A1 A1', '3D');
      await c.cadrePlan(2200, 3500, 5400, 7700);
      await c.garder('dupont2-3d.png');
      // Le 2D du séjour et ses lampes : dans le circuit A, sur une nouvelle ligne (A2).
      const sejour = syms.slice(5, 9);
      for (const x of sejour) await c.cliquerPlan(x.x, x.y);
      await choix.selectOption({ label: T('Circuit {lettre}').replace('{lettre}', 'A') });
      await c.encadrer(choix);
      await c.garder('dupont2-joindre.png');
      await c.cliquer(attribuer);
      await verifier(sejour, 'A2 A2 A2 A2', '2D du séjour');
      await c.cadrePlan(4700, 3500, 10300, 7700);
      await c.garder('dupont2-a2.png');
      // Les prises du séjour : quatre ensemble dans un nouveau circuit (B1 à B4)…
      const prises = syms.slice(22, 26);
      for (const x of prises) await c.cliquerPlan(x.x, x.y);
      await c.encadrer(choix);
      await c.garder('dupont2-prises-choisir.png');
      await c.encadrer(c.page.locator('.attribuer-circuit select').nth(1));
      await c.garder('dupont2-sous.png');
      await c.cliquer(attribuer);
      await verifier(prises, 'B1 B2 B3 B4', 'prises du séjour');
      await c.cadrePlan(4700, 3500, 10300, 7700);
      await c.garder('dupont2-prises.png');
      // … puis la cinquième, oubliée : « Plusieurs » éteint, un simple clic, « Circuit B » (B5).
      await c.cliquer(plusieurs);
      const oubliee = syms[26];
      await c.cliquerPlan(oubliee.x, oubliee.y);
      await choix.selectOption({ label: T('Circuit {lettre}').replace('{lettre}', 'B') });
      await c.encadrer(choix);
      await c.garder('dupont2-prise-oubliee.png');
      await c.cliquer(attribuer);
      await verifier([oubliee], 'B5', 'prise oubliée');
      // Le lave-vaisselle : sa prise (posée juste avant lui) et l'appareil, puis « Assembler ».
      await c.touche('Escape');
      await c.cliquer(plusieurs);
      syms = await c.symbolesPlan();
      const i = syms.findIndex((x) => x.appareil === 'lave-vaisselle');
      for (const x of [syms[i - 1], syms[i]]) await c.cliquerPlan(x.x, x.y);
      await c.encadrer(c.page.getByRole('button', { name: T('Assembler la prise et l’appareil') }).first());
      await c.garder('dupont2-assembler.png');
      await c.cliquer(c.page.getByRole('button', { name: T('Assembler la prise et l’appareil') }).first());
      // Le point qui reste (prise + appareil) : seul, dans un nouveau circuit (C1).
      await c.touche('Escape');
      await c.cliquer(plusieurs);
      syms = await c.symbolesPlan();
      const lv = syms.reduce((m, x) => (Math.hypot(x.x - 9700, x.y - 3000) < Math.hypot(m.x - 9700, m.y - 3000) ? x : m));
      await c.cliquerPlan(lv.x, lv.y);
      await c.cliquer(attribuer);
      await verifier([lv], 'C1', 'lave-vaisselle');
      await c.cadrePlan(7000, 1800, 10300, 4200);
      await c.garder('dupont2-appareil.png');
      // Le schéma s'est dessiné ; on nomme le circuit des prises.
      await c.cliquer(c.onglet(SCHEMA));
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('dupont2-schema-debut.png');
      await c.cliquer(c.noeud({ type: 'disjoncteur', calibre: 20 }));
      await c.changerChamp('Nom du circuit', null, 'Prises séjour');
      await c.encadrer(await c.champCase('Nom du circuit'));
      await c.garder('dupont2-nommer.png');
    },
  },
  'dupont2-nouveau-30': {
    depart: 'dupont2-huit',
    finesse: 2,
    gestes: async (c) => {
      const plusieurs = c.page.locator('button', { hasText: T('Plusieurs') }).first();
      const attribuer = c.page.getByRole('button', { name: debutDe('Attribuer à un circuit') }).first();
      const sous = c.page.locator('.attribuer-circuit select').nth(1);
      const proche = (syms, x, y) => syms.reduce((m, p) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(m.x - x, m.y - y) ? p : m));
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.toutVoir());
      // Le premier 30 mA a huit circuits : le sèche-linge va sous un nouveau 30 mA (D3, circuit I).
      let syms = await c.symbolesPlan();
      const seche = proche(syms, 1900, 7250);
      await c.cliquerPlan(seche.x, seche.y);
      await sous.selectOption({ label: T('Nouveau différentiel 30 mA') });
      await c.encadrer(sous);
      await c.garder('dupont2-nouveau-30.png');
      await c.cliquer(attribuer);
      await verifierReperes(c, [seche], 'I1', 'sèche-linge');
      // Les prises extérieures : le dernier 30 mA (D3) est proposé tout seul.
      await c.touche('Escape');
      await c.cliquer(plusieurs);
      syms = (await c.symbolesPlan()).filter((x) => x.type === 'prise');
      const ext = [proche(syms, 10000, 7000), proche(syms, 10000, 2600)];
      for (const x of ext) await c.cliquerPlan(x.x, x.y);
      await c.encadrer(sous);
      await c.garder('dupont2-sous-d3.png');
      await c.cliquer(attribuer);
      await verifierReperes(c, ext, 'J1 J2', 'prises extérieures');
      await c.cliquer(c.onglet(SCHEMA));
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('dupont2-schema-d3.png');
    },
  },
  'dupont2-schema-fini': {
    depart: 'dupont2',
    finesse: 2,
    gestes: async (c) => {
      await c.cliquer(c.onglet(SCHEMA));
      const zone = async (noms, image) => {
        await c.page.mouse.move(LARGEUR - 300, HAUTEUR - 120);
        await c.toutVoir().click();
        await c.attendre(300);
        await c.agrandir(noms);
        await c.garder(image);
      };
      await zone(['Éclairage rez'], 'dupont2-eclairage.png');
      await zone(['parent:Éclairage rez'], 'dupont2-d2.png');
      await zone(['parent:Sèche-linge'], 'dupont2-d3.png');
      await zone(['Éclairage étage (domotique)'], 'dupont2-domotique.png');
      await zone(['Taque de cuisson', 'parent:Borne de recharge', 'parent:Photovoltaïque'], 'dupont2-fin.png');
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('dupont2-schema.png');
    },
  },
  'lambert-plan': {
    depart: 'lambert',
    finesse: 2,
    gestes: async (c) => {
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('lambert-plan-sous-sol.png');
      await c.cadrePlan(2600, 300, 10300, 3900);
      await c.garder('lambert-plan-caves.png');
      await c.cadrePlan(300, 3700, 10300, 6900);
      await c.garder('lambert-plan-locaux.png');
      for (const [titre, image] of [
        [debutDe('Rez-de-chaussée'), 'lambert-plan-rez.png'],
        [
          new RegExp('^' + echapper(LANGUE === 'fr' ? '1er, 2e et 3e' : PROPRES['1er, 2e et 3e étages'][LANGUE === 'nl' ? 0 : 1])),
          'lambert-plan-etages.png',
        ],
      ]) {
        const onglet = c.page.locator('button', { hasText: titre }).first();
        await c.cliquer(onglet);
        await c.cliquer(c.toutVoir());
        await c.encadrer();
        await c.garder(image);
        if (image === 'lambert-plan-rez.png') {
          await c.cadrePlan(6600, 300, 13200, 6900);
          await c.garder('lambert-plan-entree.png');
        }
      }
    },
  },
  'dupont2-plan-fini': {
    depart: 'dupont2',
    gestes: async (c) => {
      await c.cliquer(c.onglet(PLAN));
      await c.cliquer(c.toutVoir());
      await c.encadrer();
      await c.garder('dupont2-plan-rez.png');
      const etage = c.page.locator('button', { hasText: debutDe('Étage') }).first();
      await c.cliquer(etage);
      await c.cliquer(c.toutVoir());
      await c.encadrer(etage);
      await c.garder('dupont2-plan-etage.png');
    },
  },
};

try {
  for (const [nom, seance] of Object.entries(SEANCES)) {
    if (demandees.length && !demandees.some((d) => nom.startsWith(d))) continue;
    const contexte = await navigateur.newContext({
      viewport: { width: LARGEUR, height: HAUTEUR },
      deviceScaleFactor: FINESSE ?? seance.finesse ?? 1,
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    await page.addInitScript(scriptPage);
    await page.addInitScript((l) => {
      localStorage.setItem('unipos-plan.langue', l);
      // Le multifilaire est encore à l'essai chez l'auteur : jamais dans une image publiée.
      localStorage.setItem('unipos-plan.a-l-essai', 'rien');
    }, LANGUE);
    await page.goto(adresse, { waitUntil: 'networkidle' });
    await preparer(page, seance.depart);
    const c = outils(page);
    let rate = '';
    try {
      await seance.gestes(c);
    } catch (e) {
      rate = `après ${c.images.length} images : ${e.message.split('\n')[0]}`;
    }
    await contexte.close();
    const probleme = rate || erreurs[0];
    if (probleme) echecs++;
    console.log(
      `${probleme ? 'ÉCHEC' : 'OK   '} ${nom} : ${c.images.length} images, ${(c.poids / 1e6).toFixed(2)} Mo${probleme ? ` (${probleme})` : ''}`,
    );
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
process.exit(echecs ? 1 : 0);
