import { chromium } from 'playwright';
const nav = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = nav.contexts()[0].pages()[0];
const r = await page.evaluate(async () => {
  const liste = await window.__TAURI_INTERNALS__.invoke('sauvegarde_lister');
  return liste;
});
console.log(JSON.stringify(r).slice(0, 1500));
await nav.close();
