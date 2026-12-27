// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relevé de la mise en page (partagé par essai-ecrans et essai-appareil) : passé tel quel à
// page.evaluate, il ne dépend de rien d'autre.

/** Relevé de la mise en page, dans la page. */
export function releverPage(tactile) {
  const W = innerWidth;
  const H = innerHeight;
  const sortie = [];
  const couche = (e) => {
    for (let x = e.parentElement; x; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.position === 'fixed' || s.position === 'absolute' || x.tagName === 'DIALOG' || x.getAttribute('role') === 'dialog') return x;
    }
    return null;
  };
  const nom = (e) =>
    (
      e.getAttribute('aria-label') ||
      e.getAttribute('title') ||
      e.textContent ||
      e.getAttribute('placeholder') ||
      (e.labels?.[0]?.textContent ?? '') ||
      e.closest('label')?.textContent ||
      `${e.tagName} ${e.getAttribute('type') ?? ''} ${e.value ?? ''}`
    )
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 60);
  const ou = (e) => {
    const c = e.closest('[class]:not(button):not(label):not(span)');
    return c ? String(c.className).split(' ')[0] : '';
  };
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    // Dans un <details> fermé (hors de son titre) : pas affiché. La WebView récente de la tablette lui
    // garde pourtant une place (::details-content), ce qui donnait de faux « caché sous un autre
    // bouton » (essai sur la tablette du 19/11/2026).
    const ferme = e.closest('details:not([open])');
    if (ferme && !e.closest('summary')) return false;
    for (let x = e; x; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const defile = (x) => {
    const s = getComputedStyle(x);
    return (
      (/(auto|scroll)/.test(s.overflowY) && x.scrollHeight > x.clientHeight + 1) ||
      (/(auto|scroll)/.test(s.overflowX) && x.scrollWidth > x.clientWidth + 1)
    );
  };
  if (document.documentElement.scrollWidth > W + 1)
    sortie.push(['page plus large que l’écran', `${document.documentElement.scrollWidth} pour ${W}`, '']);
  const commandes = [...document.querySelectorAll('button, input, select, textarea, [role="tab"], a[href]')].filter(visible);
  for (const e of commandes) {
    const r = e.getBoundingClientRect();
    // Sorti de l'écran (ou d'une case qui le coupe) sans défilement possible pour y aller.
    let coupe = r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1;
    let p = e.parentElement;
    for (; p && p !== document.body; p = p.parentElement) {
      if (defile(p)) {
        coupe = false;
        break;
      }
      const s = getComputedStyle(p);
      if (s.overflow !== 'visible' && s.overflowX !== 'visible') {
        const q = p.getBoundingClientRect();
        if (r.right > q.right + 2 || r.bottom > q.bottom + 2 || r.left < q.left - 2 || r.top < q.top - 2) coupe = true;
      }
      // Menu ou fenêtre posé « fixe » : les cases qui l'entourent ne le coupent pas (menu de l'appui long
      // donné pour caché sur la tablette, alors qu'il s'affiche en entier, 19/11/2026).
      if (s.position === 'fixed') {
        p = null;
        break;
      }
    }
    if (coupe && !(p && p !== document.body && defile(p))) sortie.push(['sorti de l’écran ou caché par sa case', nom(e), ou(e)]);
    // Caché sous un autre bouton ou champ (le centre ne répond pas).
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    // Centre passé hors de la partie visible de sa zone qui défile (défilement) : rien à dire.
    // Toutes les zones qui défilent, pas seulement la plus proche : une liste qui glisse de côté
    // (tiroirs du Matériel, 13/12/2026) est elle-même dans la page qui défile de haut en bas.
    let horsZone = false;
    for (let z = e.parentElement; z && z !== document.body && !horsZone; z = z.parentElement)
      if (defile(z)) {
        const q = z.getBoundingClientRect();
        horsZone = cx < q.left || cx > q.right || cy < q.top || cy > q.bottom;
      }
    const dessus = !horsZone && cx >= 0 && cy >= 0 && cx < W && cy < H ? document.elementFromPoint(cx, cy) : null;
    if (dessus && !e.contains(dessus) && !dessus.contains(e)) {
      const autre = dessus.closest('button, input, select, textarea, label, [role="tab"], a[href]');
      // Une fenêtre, un menu ou une bulle posés par-dessus exprès (autre couche) : normal.
      if (autre && autre !== e && !autre.contains(e) && !e.contains(autre) && couche(autre) === couche(e))
        sortie.push(['caché sous un autre bouton', `${nom(e)} sous ${nom(autre)}`, ou(e)]);
    }
    // Bouton sans nom (icône seule, sans bulle ni nom pour les lecteurs d'écran).
    const sansNom =
      (e.tagName === 'BUTTON' || e.getAttribute('role') === 'tab') &&
      !(e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent?.trim() || e.getAttribute('aria-labelledby'));
    if (sansNom) sortie.push(['bouton sans nom', e.outerHTML.slice(0, 80), ou(e)]);
    if ((e.tagName === 'INPUT' || e.tagName === 'SELECT' || e.tagName === 'TEXTAREA') && e.type !== 'hidden') {
      const n =
        e.getAttribute('aria-label') ||
        e.getAttribute('title') ||
        e.labels?.[0]?.textContent?.trim() ||
        e.closest('label')?.textContent?.trim() ||
        e.getAttribute('placeholder');
      if (!n) sortie.push(['champ sans nom', e.outerHTML.slice(0, 80), ou(e)]);
    }
    if (tactile && e.tagName !== 'INPUT' && !e.closest('.canevas, svg') && (r.width < 24 || r.height < 24))
      sortie.push(['trop petit pour le doigt', `${nom(e)} (${Math.round(r.width)} × ${Math.round(r.height)})`, ou(e)]);
  }
  // Liste déroulante : le texte du choix affiché tient dans sa case (sinon il est coupé net, sans « … »).
  const toile = document.createElement('canvas').getContext('2d');
  for (const e of document.querySelectorAll('select')) {
    if (!visible(e) || e.selectedIndex < 0) continue;
    const s = getComputedStyle(e);
    toile.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const texte = e.options[e.selectedIndex].text;
    const place = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 18; // flèche
    if (toile.measureText(texte).width > place + 1) sortie.push(['choix coupé dans une liste', texte.slice(0, 60), ou(e)]);
  }
  // Bulle d'aide et menu du clic droit : entièrement dans l'écran.
  for (const e of document.querySelectorAll('.palette-bulle, .bulle-symbole, .menu-rapide, .message, [role="tooltip"], [role="menu"]')) {
    if (!visible(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)
      sortie.push(['bulle ou menu sorti de l’écran', nom(e).slice(0, 50), String(e.className).split(' ')[0]]);
  }
  // Texte cassé à l'écran : valeur {…} non remplacée, « undefined », « NaN », « [object Object] ».
  const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
    const t = n.textContent ?? '';
    if (
      /\{[a-zA-Z0-9]+\}|\bundefined\b|\bNaN\b|\[object Object\]/.test(t) &&
      !n.parentElement?.closest('textarea, [contenteditable], script, style')
    )
      sortie.push(['texte cassé à l’écran', t.trim().slice(0, 80), ou(n.parentElement)]);
  }
  for (const e of document.querySelectorAll('[title], [aria-label], [placeholder]'))
    for (const a of ['title', 'aria-label', 'placeholder'])
      if (/\{[a-zA-Z0-9]+\}|\bundefined\b|\bNaN\b|\[object Object\]/.test(e.getAttribute(a) ?? ''))
        sortie.push(['texte cassé à l’écran', `[${a}] ${e.getAttribute(a).slice(0, 80)}`, ou(e)]);
  // Textes coupés ou qui dépassent de leur case.
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('svg, .canevas, textarea, [contenteditable]')) continue;
    const texte = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).length;
    if (!texte || !visible(e)) continue;
    const s = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 1 && s.overflowX !== 'visible' && e.clientWidth > 0)
      sortie.push([s.textOverflow === 'ellipsis' ? 'texte raccourci par …' : 'texte coupé', nom(e), ou(e)]);
    else if (s.display !== 'inline') {
      const plage = document.createRange();
      plage.selectNodeContents(e);
      const t = plage.getBoundingClientRect();
      const r = e.getBoundingClientRect();
      if (t.right > r.right + 3 || t.left < r.left - 3) sortie.push(['texte qui dépasse de sa case', nom(e), ou(e)]);
    }
    if (e.tagName === 'INPUT' && e.value && e.scrollWidth > e.clientWidth + 1)
      sortie.push(['valeur coupée dans son champ', e.value, ou(e)]);
  }
  return sortie;
}
