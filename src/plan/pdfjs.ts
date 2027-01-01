// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lecture d'un PDF (pdf.js, chargé seulement quand on en a besoin). Version « legacy » de pdf.js : la
// normale demande une WebView 128 ou plus (Promise.try), qu'une tablette sous Android 7 ne peut
// jamais avoir (119 au plus) ; essai sur émulateur du 14/11/2026.
//
// Les scanners et photocopieurs rangent leurs pages en fax, JBIG2 ou JPEG 2000 : pdf.js les lit avec des
// décodeurs à part (dossier pdfjs/ du programme, voir vite.config.ts). Sans eux, la page s'ouvre blanche.

export type DocumentPdf = Awaited<ReturnType<(typeof import('pdfjs-dist'))['getDocument']>['promise']>;
type PageDePdf = Awaited<ReturnType<DocumentPdf['getPage']>>;

export async function chargerPdf(octets: Uint8Array): Promise<DocumentPdf> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const travailleur = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
  // Adresse entière : le « worker » n'est pas dans le même dossier que la page.
  const wasmUrl = new URL(`${import.meta.env.BASE_URL}pdfjs/`, document.baseURI).href;
  return pdfjs.getDocument({ data: octets, wasmUrl }).promise;
}

/** Images de la page, déjà dessinée, que pdf.js n'a pas su lire (il les laisse blanches sans rien dire). */
export function imagesPerdues(page: PageDePdf): number {
  const objets = [page.objs, page.commonObjs] as unknown as Iterable<[string, unknown]>[];
  return objets.reduce((n, o) => n + [...o].filter(([, image]) => image === null).length, 0);
}
