// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan scanné fabriqué pour les essais (essai-pdf-scanne.mjs, essai-programme-installe.mjs).

/** Une page de fax (CCITT, groupe 4) de 64 points sur 64 : bande noire au milieu, la moitié de la page. */
export function pdfFax() {
  const lignes = ['001' + '101010' + '000001101010' + '1', ...Array(63).fill('111')].join('') + '000000000001'.repeat(2);
  const bits = lignes.padEnd(Math.ceil(lignes.length / 8) * 8, '0');
  const image = Buffer.from(bits.match(/.{8}/g).map((o) => parseInt(o, 2)));
  const dessin = 'q 200 0 0 200 0 0 cm /I Do Q';
  const objets = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>',
    `<</Length ${dessin.length}>>stream\n${dessin}\nendstream`,
    `<</Type/XObject/Subtype/Image/Width 64/Height 64/BitsPerComponent 1/ColorSpace/DeviceGray/Filter/CCITTFaxDecode/DecodeParms<</K -1/Columns 64/Rows 64>>/Length ${image.length}>>stream\n${image.toString('latin1')}\nendstream`,
  ];
  let texte = '%PDF-1.4\n';
  const places = objets.map((o, i) => {
    const place = texte.length;
    texte += `${i + 1} 0 obj${o}\nendobj\n`;
    return place;
  });
  const table = texte.length;
  texte += `xref\n0 6\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(texte, 'latin1');
}

/** Dans la page : part de points foncés d’une <image> du dessin (0 = blanche). */
export async function partFoncee(e) {
  const img = new Image();
  img.src = e.getAttribute('href');
  await img.decode();
  const c = document.createElement('canvas');
  [c.width, c.height] = [400, 400];
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0, 400, 400);
  const d = x.getImageData(0, 0, 400, 400).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 384) n++;
  return n / 160_000;
}
