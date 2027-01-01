// Mesure de la colonne d'icônes de la bibliothèque à plusieurs hauteurs de fenêtre (résultat en texte).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1436, strictPort: false } });
await serveur.listen();
const navigateur = await chromium.launch();
for (const [l, h] of [
  [1920, 1040],
  [1366, 680],
  [1280, 600],
]) {
  const page = await navigateur.newPage({ viewport: { width: l, height: h } });
  await page.goto(serveur.resolvedUrls.local[0]);
  await page.locator('.palette-rail').waitFor();
  const m = await page.locator('.palette-rail').evaluate((r) => ({
    hauteur: r.clientHeight,
    contenu: r.scrollHeight,
    largeur: r.clientWidth,
    barre: r.offsetWidth - r.clientWidth - 1,
    boutons: [...r.querySelectorAll('button')]
      .map(
        (b) => Math.round(b.getBoundingClientRect().height) + '/' + Math.round(b.querySelector('svg')?.getBoundingClientRect().height ?? 0),
      )
      .join(','),
  }));
  console.log(`${l}×${h}`, JSON.stringify(m));
  await page.close();
}
await navigateur.close();
await serveur.close();
