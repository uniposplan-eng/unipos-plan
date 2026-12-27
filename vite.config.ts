// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Configuration de Vite (serveur de développement et fabrication de l'application web)
// et de Vitest (tests automatiques).
export default defineConfig({
  plugins: [react()],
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
