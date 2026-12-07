// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Largeur réelle de chaque caractère (en centièmes de la taille du texte), mesurée dans les deux
// polices du programme : Inter (écran) et Liberation Sans (PDF) ; la plus large des deux est gardée.
// Format : le caractère, puis sa largeur sur 3 chiffres. Mesure refaite par outils/mesure-lettres.mjs.

// pas-traduire
const NORMAL =
  ' 028!029"047#063$064%098&067\'030(036)036*050+066,029-046.029/0360063105620613062406550596062705780629062:029;030<066=066>066?056@102A069B067C073D072E067F061G078H074I028J057K067L057M090N075O078P067Q078R072S067T065U074V069W099X068Y068Z063[036\\036]036^047_056`033a056b061c057d061e058f037g061h059i024j024k055l024m088n059o060p061q061r038s053t033u059v056w082x055y056z055{043|033}043~066é058è058ê058ë058à056â056ä056ç057ù059û059ü059ô060ö060î028ï028É067È067À069Ç073°046²044³045µ059Δ068Ω077→100←100↑083↓083~066½085×066±066≤055≥055·029–056—100’026';
// pas-traduire
const GRAS =
  ' 028!034"055#065$065%102&072\'034(038)038*056+068,033-047.033/0390067105620633065406850626065705880659065:033;034<068=068>068?061@102A075B072C074D072E067F061G078H075I028J058K072L061M093N076O078P067Q078R072S067T067U073V075W104X074Y073Z066[038\\039]038^058_056`037a058b063c059d063e060f040g063h062i028j028k058l028m091n062o061p063q063r041s056t037u062v060w085x058y060z057{047|037}047~068é060è060ê060ë060à058â058ä058ç059ù062û062ü062ô061ö061î028ï028É067È067À075Ç074°046²046³047µ063Δ074Ω080→100←100↑091↓091~068½088×068±068≤055≥055·033–056—100’031';

function lire(table: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i + 3 < table.length; i += 4) m.set(table[i]!, Number(table.slice(i + 1, i + 4)) / 100);
  return m;
}
const LARGEURS = { normal: lire(NORMAL), gras: lire(GRAS) };

/** Largeur d'un texte, en fraction de sa taille (caractère inconnu : celle d'une majuscule moyenne). */
export function largeurEm(texte: string, gras = false): number {
  const table = gras ? LARGEURS.gras : LARGEURS.normal;
  let l = 0;
  for (const c of texte) l += table.get(c) ?? (gras ? 0.75 : 0.7);
  return l;
}
