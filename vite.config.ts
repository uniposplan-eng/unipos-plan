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
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
