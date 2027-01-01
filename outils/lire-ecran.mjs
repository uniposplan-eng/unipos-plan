// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lecture de l'écran d'un appareil Android par ce qui y est écrit (uiautomator), pour les essais sur émulateur.

/** Éléments visibles à l'écran : texte, description, case cochée, centre. `s` : lance une commande adb. */
export function lireEcran(s) {
  s('shell', 'timeout 25 uiautomator dump /sdcard/ecran.xml >/dev/null 2>&1 || true');
  const xml = s('exec-out', 'cat /sdcard/ecran.xml');
  return [...xml.matchAll(/<node [^>]*?>/g)].map(([n]) => {
    const att = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '';
    const [x1, y1, x2, y2] = (att('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    const deco = (t) =>
      t
        .replace(/&amp;/g, '&')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"');
    return {
      texte: deco(att('text') || att('content-desc')),
      id: att('resource-id'),
      cochable: att('checkable') === 'true',
      coche: att('checked') === 'true',
      x: (x1 + x2) >> 1,
      y: (y1 + y2) >> 1,
    };
  });
}
