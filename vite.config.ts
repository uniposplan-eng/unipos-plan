// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

/**
 * Les décodeurs de pdf.js pour les plans scannés (fax, JBIG2, JPEG 2000) et les profils de couleur, servis sous
 * pdfjs/ : pris dans le paquet installé, ils ont toujours la même version que lui (src/plan/pdfjs.ts).
 */
function decodeursPdf(): Plugin {
  const dossier = new URL('./node_modules/pdfjs-dist/wasm/', import.meta.url);
  const noms = fs.readdirSync(dossier).filter((n) => /^(jbig2|openjpeg|qcms)/.test(n) || n.startsWith('LICENSE'));
  return {
    name: 'decodeurs-pdf',
    configureServer(serveur) {
      serveur.middlewares.use('/pdfjs/', (req, rep, suite) => {
        const nom = (req.url ?? '').slice(1).split('?')[0]!;
        if (!noms.includes(nom)) return suite();
        rep.setHeader('Content-Type', nom.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        rep.end(fs.readFileSync(new URL(nom, dossier)));
      });
    },
    generateBundle() {
      for (const nom of noms) this.emitFile({ type: 'asset', fileName: `pdfjs/${nom}`, source: fs.readFileSync(new URL(nom, dossier)) });
    },
  };
}

// Configuration de Vite (serveur de développement et fabrication de l'application web)
// et de Vitest (tests automatiques).
export default defineConfig({
  plugins: [react(), decodeursPdf()],
  // Tauri affiche ses propres messages : on ne vide pas l'écran.
  clearScreen: false,
  server: {
    // Port fixe attendu par Tauri (voir src-tauri/tauri.conf.json).
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'es2022',
  },
  // L'IA du RGIE tourne dans un « worker » qui charge son moteur à la demande (src/rgie/ia-ouvrier.ts).
  worker: { format: 'es' },
  test: {
    include: ['tests/**/*.test.ts'],
    // Le PC fabrique parfois des vidéos en même temps : 5 s (par défaut) refusait des essais bons (26/12/2026).
    testTimeout: 20_000,
  },
});
