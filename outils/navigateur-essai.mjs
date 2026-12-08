// Navigateur des essais du programme, choisi par MOTEUR :
//   chromium (par défaut), webkit (moteur de Safari), firefox (moteur de Firefox),
//   chrome, brave (vrais navigateurs, copies d'essai sans installation dans
//   %LOCALAPPDATA%\navigateurs-essai, voir RAPPORTS.md du 8/12/2026).
import path from 'node:path';
import { chromium, firefox, webkit } from 'playwright';

const copies = 'C:/navigateurs-essai';
export const MOTEUR = process.env.MOTEUR ?? 'chromium';

export function lancerNavigateur(options = {}) {
  if (MOTEUR === 'webkit') return webkit.launch(options);
  if (MOTEUR === 'firefox') return firefox.launch({ ...options, executablePath: path.join(copies, 'firefox', 'firefox.exe') });
  if (MOTEUR === 'chrome')
    return chromium.launch({ ...options, executablePath: path.join(copies, 'chrome', 'chrome-win64', 'chrome.exe') });
  if (MOTEUR === 'brave') return chromium.launch({ ...options, executablePath: path.join(copies, 'brave', 'brave.exe') });
  return chromium.launch(options);
}
