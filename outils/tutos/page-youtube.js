// Envoi des vidéos sur YouTube par le navigateur intégré : à coller dans la page Studio (javascript_tool).
// 1. Page https://studio.youtube.com/channel/UCHZigcLfmLk_K-l6n_ixPyA/videos/upload, taille 1400x1100.
// 2. Créer dans la page un champ de fichier « mes-textes » et y mettre publication/videos/.envoi/textes.json.
// 3. Coller tout ce fichier : il crée deux champs, « ma-video » et « mon-srt » (références par find type="file").
// 4. Par vidéo : file_upload du mp4 léger et du .srt de la même langue, puis lancer('fr', 11), puis attendre('fr', 11).
// Tout reste privé : la page s'arrête si « Privée » n'est pas coché. Limite : 10 vidéos par 24 h.
window.T = JSON.parse(await document.querySelector('#mes-textes').files[0].text());
window.pause = (ms) => new Promise((r) => setTimeout(r, ms));
window.voir = (e) => e && e.getClientRects().length > 0;
window.att = async (f, quoi, ms = 20000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const x = f();
    if (x) return x;
    await pause(250);
  }
  throw new Error('pas trouvé : ' + quoi);
};
window.D = () => document.querySelector('ytcp-uploads-dialog');
window.bouton = (racine, mot) =>
  [...racine.querySelectorAll('button')].filter(voir).find((b) => (b.innerText.trim() || b.getAttribute('aria-label') || '') === mot);
window.ouvrir = async () => {
  document.querySelector('#mes-textes')?.remove();
  bouton(document, 'Créer').click();
  const m = await att(
    () => [...document.querySelectorAll('tp-yt-paper-item')].filter(voir).find((e) => /Importer des vidéos/.test(e.innerText)),
    'menu',
  );
  m.click();
  await att(() => document.querySelector('ytcp-uploads-file-picker input[type=file]'), 'fenêtre');
  await pause(800);
  return 'ouvert';
};
window.ecrire = async (id, texte) => {
  const b = D().querySelector(id + ' #textbox');
  b.focus();
  document.execCommand('selectAll');
  document.execCommand('insertText', false, texte);
  await pause(400);
};
window.etat = () => {
  const d = D();
  return {
    titre: d.querySelector('#title-textarea #textbox').innerText,
    desc: d.querySelector('#description-textarea #textbox').innerText.length,
    liste: d.querySelector('ytcp-video-metadata-playlists').innerText.trim().split('\n').pop(),
    enfants: d.querySelector('[name=VIDEO_MADE_FOR_KIDS_NOT_MFK]').getAttribute('aria-checked'),
    ia: d.querySelector('[name=VIDEO_HAS_ALTERED_CONTENT_NO]').getAttribute('aria-checked'),
    langue: d.querySelector('#language-input').innerText.split('\n').pop(),
    envoi: (d.querySelector('ytcp-video-upload-progress') || {}).innerText,
  };
};
window.remplir = async (l, n) => {
  const v = T.find((x) => x.l === l && x.n === n);
  const d = D();
  await att(() => voir(d.querySelector('#title-textarea #textbox')), 'titre', 60000);
  await pause(1500);
  await ecrire('#title-textarea', v.t);
  await ecrire('#description-textarea', v.d);
  document.activeElement.blur();
  await pause(300);
  d.querySelector('ytcp-video-metadata-playlists ytcp-dropdown-trigger, ytcp-video-metadata-playlists ytcp-text-dropdown-trigger').click();
  await att(() => [...document.querySelectorAll('ytcp-playlist-dialog, ytcp-checkbox-group')].find(voir), 'listes');
  await pause(700);
  const ligne = await att(
    () =>
      [...document.querySelectorAll('ytcp-checkbox-group li, ytcp-checkbox-group ytcp-ve, ytcp-checkbox-group label')]
        .filter(voir)
        .find((e) => e.innerText.trim() === v.p),
    'liste ' + v.p,
  );
  (ligne.querySelector('ytcp-checkbox-lit, #checkbox') || ligne).click();
  await pause(500);
  bouton(document, 'OK').click();
  await pause(700);
  if (!voir(d.querySelector('#language-input'))) {
    [...d.querySelectorAll('button')]
      .filter(voir)
      .find((b) => b.innerText.trim() === 'Plus')
      .click();
    await att(() => voir(d.querySelector('#language-input')), 'plus');
  }
  d.querySelector('[name=VIDEO_MADE_FOR_KIDS_NOT_MFK]').click();
  d.querySelector('[name=VIDEO_HAS_ALTERED_CONTENT_NO]').click();
  await pause(300);
  d.querySelector('#language-input ytcp-dropdown-trigger').click();
  (await att(() => [...document.querySelectorAll('tp-yt-paper-item[test-id="' + l + '"]')].find(voir), 'langue')).click();
  await pause(800);
  return etat();
};
window.versSousTitres = async () => {
  const d = D();
  if (!voir(document.querySelector('#choose-upload-file'))) {
    bouton(d, 'Suivant').click();
    const b = await att(() => [...d.querySelectorAll('#subtitles-button, #subtitles-row button')].filter(voir)[0], 'bouton sous-titres');
    await pause(800);
    b.click();
  }
  const i = await att(
    () => {
      const x = document.querySelector('#choose-upload-file');
      return voir(x) && !x.disabled && x;
    },
    'importer',
    60000,
  );
  await pause(1500);
  i.click();
  await att(() => document.querySelector('#captions-file-loader'), 'champ');
  await pause(500);
  return 'sous-titres prêts';
};
window.suite = async (l, n) => {
  const e = await remplir(l, n);
  const v = T.find((x) => x.l === l && x.n === n);
  const nomFichier = D().innerText.match(/\d\d-[\w-]+\.mp4/)?.[0];
  if (
    e.titre !== v.t ||
    e.liste !== v.p ||
    e.enfants !== 'true' ||
    e.ia !== 'true' ||
    Math.abs(e.desc - v.d.length) > 30 ||
    +nomFichier.slice(0, 2) !== n
  )
    throw new Error('mal rempli ' + JSON.stringify(e) + nomFichier + v.d.length);
  return [nomFichier, e.titre, e.liste, e.langue, e.desc + '/' + v.d.length, await versSousTitres()].join(' | ');
};
window.fermer = async () => {
  const tous = () => [...document.querySelectorAll('button')].filter(voir);
  for (let k = 0; k < 40; k++) {
    await pause(500);
    const f = tous().find((x) => x.innerText.trim() === 'Fermer');
    if (f) {
      f.click();
      await pause(1500);
    }
    const p = D() && D().querySelector('[name=PRIVATE]');
    if (k > 3 && !voir(p) && !tous().some((x) => x.innerText.trim() === 'Fermer')) return 'fermé';
  }
  throw new Error('toujours ouvert');
};
window.finir = async () => {
  const tous = () => [...document.querySelectorAll('button')].filter(voir);
  const h = await att(() => {
    const b = tous().find((x) => x.innerText.trim() === 'OK');
    return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b;
  }, 'OK des sous-titres');
  const zones = [...document.querySelectorAll('textarea')].filter(voir),
    premiere = ((zones[0] || {}).value || '').slice(0, 60);
  h.click();
  await att(() => !tous().some((x) => x.innerText.trim() === 'Enregistrer le brouillon'), 'fermeture des sous-titres', 30000);
  await pause(1200);
  const d = D();
  for (let k = 0; k < 4 && !voir(d.querySelector('[name=PRIVATE]')); k++) {
    bouton(d, 'Suivant').click();
    await pause(1500);
  }
  const r = (n) => d.querySelector('[name=' + n + ']').getAttribute('aria-checked');
  if (r('PRIVATE') !== 'true' || r('PUBLIC') === 'true') throw new Error('PAS PRIVE, arret');
  const lien = d.querySelector('a[href*="youtu.be"]').href,
    suivi = (d.querySelector('ytcp-video-upload-progress') || {}).innerText;
  bouton(d, 'Enregistrer').click();
  await fermer();
  return { lien, premiere, suivi, prive: true };
};
T.length;
for (const id of ['ma-video', 'mon-srt']) {
  const i = document.createElement('input');
  i.type = 'file';
  i.id = id;
  i.setAttribute('aria-label', id);
  document.body.prepend(i);
}
window.passer = (de, vers) => {
  const f = document.querySelector(de).files[0];
  const dt = new DataTransfer();
  dt.items.add(f);
  vers.files = dt.files;
  vers.dispatchEvent(new Event('input', { bubbles: true }));
  vers.dispatchEvent(new Event('change', { bubbles: true }));
  return f.name;
};
window.R = {};
window.tout = async (l, n) => {
  const cle = l + n;
  const nn = String(n).padStart(2, '0');
  const v = document.querySelector('#ma-video').files[0],
    s = document.querySelector('#mon-srt').files[0];
  if (!v.name.startsWith(nn + '-') || s.name.replace('.srt', '') !== v.name.replace('.mp4', ''))
    throw new Error('fichiers ' + v.name + ' ' + s.name);
  if (!document.querySelector('ytcp-uploads-file-picker input[type=file]')) await ouvrir();
  passer('#ma-video', document.querySelector('ytcp-uploads-file-picker input[type=file]'));
  const a = await suite(l, n);
  passer('#mon-srt', document.querySelector('#captions-file-loader'));
  await pause(1500);
  const b = await finir();
  return a + ' || ' + JSON.stringify(b);
};
window.lancer = (l, n) => {
  R[l + n] = 'en cours';
  tout(l, n).then(
    (x) => (R[l + n] = x),
    (e) => (R[l + n] = 'ERREUR ' + e.message),
  );
  return 'lancé';
};
window.attendre = async (l, n, ms = 25000) => {
  const t = Date.now();
  while (Date.now() - t < ms && R[l + n] === 'en cours') await pause(300);
  return R[l + n];
};
('ok');
