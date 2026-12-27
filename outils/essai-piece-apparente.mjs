// Essai du point 7 du 15/12/2026 : clic droit sur le nom d'une pièce du plan, choix « Apparente »,
// tubes comptés au Matériel, choix gardé à l'enregistrement ; puis « Encastrée » les retire.
//   node outils/essai-piece-apparente.mjs [--langue fr]
import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1463, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1366, height: 800 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), options.langue ?? 'fr');
await page.addInitScript(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });

let bons = 0;
const ratés = [];
const verifier = (nom, ok, detail = '') => {
  if (ok) bons++;
  else ratés.push(`${nom}${detail ? ` : ${detail}` : ''}`);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${detail})` : ''}`);
};
const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);

// Exemple ouvert sur le plan ; pièce choisie : le premier nom entouré de murs.
const piece = await page.evaluate(async () => {
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const etat = await import('/src/editeur/etat.ts');
  const { tailleDessinee } = await import('/src/plan/pieces.ts');
  const doc = lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document;
  etat.ouvrirDocument(doc, null);
  etat.changerOnglet('plan');
  const p = doc.plan.pages[0];
  return p.elements.find((e) => e.type === 'texte' && e.texte.trim() && tailleDessinee(p, e.position))?.texte;
});
verifier('une pièce fermée dans l’exemple', !!piece, piece);
await page.waitForTimeout(800);
const tubes = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    return metreDuDossier(lireEtat().document).lignes.filter((l) => l.categorie === 'tubes').length;
  });
const avant = await tubes();
const nom = page.locator('svg text', { hasText: piece }).first();
const b = await nom.boundingBox();
verifier('nom de la pièce visible', !!b);
if (b) {
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  const cadre = page.locator('.mesure-piece-pose');
  await cadre.waitFor({ timeout: 5000 }).catch(() => {});
  verifier('clic droit : la fenêtre de la pièce s’ouvre avec la pose', await cadre.isVisible());
  const enc = await T('Encastrée');
  const app = await T('Apparente');
  verifier('encastrée d’office', (await cadre.locator('button.choisie').textContent())?.trim() === enc);
  await cadre.locator('button', { hasText: app }).click();
  const garde = await page.evaluate(async (piece) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
    const relu = lireTexte(versTexte(lireEtat().document)).document;
    return relu.plan.pages[0].elements.find((e) => e.type === 'texte' && e.texte === piece)?.apparent === true;
  }, piece);
  verifier('« Apparente » gardée à l’enregistrement', garde);
  const apres = await tubes();
  verifier('tubes comptés au Matériel pour la pièce apparente', apres > avant, `${avant} lignes de tubes avant, ${apres} après`);
  await cadre.locator('button', { hasText: enc }).click();
  verifier('« Encastrée » remet comme avant', (await tubes()) === avant);
}
verifier('aucune erreur de page', !erreurs.length, erreurs.join(' | '));
console.log(`\n${bons} bons, ${ratés.length} ratés`);
ratés.forEach((r) => console.log(`  ${r}`));
await nav.close();
await serveur.close();
process.exit(ratés.length ? 1 : 0);
