// Refait toutes les icônes du programme à partir de ressources/icone.svg (npm run icone) :
// 1. `tauri icon` : Windows (.ico), tailles PNG, Android (dossier src-tauri/gen) ;
// 2. icône de la page (public/icone.svg) ;
// 3. Android « adaptative » : `tauri icon` met un fond BLANC derrière le dessin, que le téléphone
//    découpe en rond ou en carré arrondi : on voyait du blanc autour du rond bleu. On met ici un
//    fond bleu, et le premier plan est l'icône ronde réduite pour tenir dans la zone toujours
//    visible (66 dp sur 108 dp) : sur le téléphone, seulement un rond bleu avec le dessin blanc.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';
import { racine } from './commun.mjs';

const source = path.join(racine, 'ressources', 'icone.svg');
execSync(`npx tauri icon "${source}"`, { cwd: racine, stdio: 'ignore' });
fs.rmSync(path.join(racine, 'src-tauri', 'icons', 'ios'), { recursive: true, force: true });
fs.copyFileSync(source, path.join(racine, 'public', 'icone.svg'));

const res = path.join(racine, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res');
if (fs.existsSync(res)) {
  // Bleu du milieu du dégradé de l'icône.
  fs.writeFileSync(
    path.join(res, 'values', 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="ic_launcher_background">#1A3FA6</color>\n</resources>\n',
  );
  const svg = fs.readFileSync(source, 'utf8');
  // Rond de rayon 480 sur 1024 ramené à 66 dp de diamètre sur 108 dp : échelle 0,652.
  const premierPlan = svg
    .replace(/(<svg[^>]*>)/, '$1<g transform="translate(512 512) scale(0.652) translate(-512 -512)">')
    .replace(/<\/svg>\s*$/, '</g></svg>');
  const b64 = Buffer.from(premierPlan).toString('base64');
  const nav = await chromium.launch();
  for (const [dossier, taille] of [
    ['mdpi', 108],
    ['hdpi', 162],
    ['xhdpi', 216],
    ['xxhdpi', 324],
    ['xxxhdpi', 432],
  ]) {
    const page = await nav.newPage({ viewport: { width: taille, height: taille } });
    await page.setContent(
      `<body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${b64}" width="${taille}" height="${taille}" style="display:block"></body>`,
    );
    await page.screenshot({ path: path.join(res, `mipmap-${dossier}`, 'ic_launcher_foreground.png'), omitBackground: true });
    await page.close();
  }
  await nav.close();
  console.log('Android : fond bleu et premier plan refaits.');
}
// Sans ça, la reconstruction Windows garde l'ancienne icône dans unipos-plan.exe (11/11/2026) :
// on efface la construction du programme seul, l'icône est reprise à la prochaine construction.
execSync('cargo clean -p unipos-plan --release', { cwd: path.join(racine, 'src-tauri'), stdio: 'ignore' });
console.log('Icônes refaites à partir de ressources/icone.svg (reconstruire : npm run app:construire).');
