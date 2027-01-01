// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Morceaux communs à la fabrication Android (android.mjs : essai sur les appareils branchés ;
// android-publication.mjs : version à publier). Le projet Android (src-tauri\gen\android) n'est
// pas dans Git : il est recréé s'il manque, et nos réglages y sont remis à chaque fabrication.

import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const tauri = path.join(racine, 'src-tauri');
export const android = path.join(tauri, 'gen', 'android');
export const PAQUET = 'be.uniposplan.app';
export const env = {
  ...process.env,
  JAVA_HOME: process.env.JAVA_HOME || 'C:\\Android\\jdk17',
  ANDROID_HOME: process.env.ANDROID_HOME || 'C:\\Android\\sdk',
  NDK_HOME: process.env.NDK_HOME || 'C:\\Android\\sdk\\ndk\\29.0.14206865',
};
export const adb = path.join(env.ANDROID_HOME, 'platform-tools', 'adb.exe');
export const lancer = (cmd, cwd = racine, echecPermis = false) => {
  try {
    execSync(cmd, { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] });
  } catch (e) {
    if (!echecPermis) throw e;
  }
};

// Clé de signature de l'auteur (14/11/2026), hors du dépôt Git, jamais publiée. Absente (autre PC,
// contributeur) : la version d'essai garde la clé d'essai d'Android et la version à publier
// n'est pas signée.
export const PROPRIETES_CLE = path.resolve(racine, '..', 'cles-signature', 'unipos-plan.properties');
// UNIPOS_SANS_CLE=1 : fabriquer comme sans la clé (essai du passage à la clé de l'auteur).
export const cleDisponible = () => !process.env.UNIPOS_SANS_CLE && existsSync(PROPRIETES_CLE);

// Rust → dossier d'Android pour chaque sorte de processeur.
export const ABI = { aarch64: 'arm64-v8a', armv7: 'armeabi-v7a', x86_64: 'x86_64', i686: 'x86' };
const CIBLE_RUST = {
  aarch64: 'aarch64-linux-android',
  armv7: 'armv7-linux-androideabi',
  x86_64: 'x86_64-linux-android',
  i686: 'i686-linux-android',
};

/** Recrée le projet Android s'il manque et y remet nos réglages (fichiers reçus, signature). */
export function preparerProjet({ play = false } = {}) {
  if (!existsSync(android)) lancer('npx tauri android init --ci');
  declarerFichiersRecus();
  garderEcran();
  reglerSignature();
  reglerRetour(play);
  sansTelevision();
}

// Pas une appli de télévision (1/1/2027) : sans cette ligne mise d'office par Tauri, le Play Store ne demande ni
// image de télévision ni essai sur une télévision.
function sansTelevision() {
  const manifeste = path.join(android, 'app', 'src', 'main', 'AndroidManifest.xml');
  const texte = readFileSync(manifeste, 'utf8');
  const nouveau = texte.replace(
    /[ \t]*<!-- AndroidTV support -->\r?\n[ \t]*<category android:name="android\.intent\.category\.LEANBACK_LAUNCHER" \/>\r?\n/,
    '',
  );
  if (nouveau.includes('LEANBACK_LAUNCHER')) throw new Error('AndroidManifest.xml : ligne de la télévision pas retirée');
  if (nouveau !== texte) writeFileSync(manifeste, nouveau);
}

const PONT_GITHUB = `  // unipos-retour 3 : nouvelle version sur GitHub (24/11/2026) : la page ouvre son adresse dans le
  // navigateur, qui la télécharge ; Android demande ensuite un toucher pour l'installer. Seulement
  // une adresse de GitHub, jamais une autre.
  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(
      object {
        @JavascriptInterface
        fun ouvrirAdresse(adresse: String) {
          if (!adresse.startsWith("https://github.com/")) return
          runOnUiThread {
            // Aucun navigateur sur l'appareil : rien, plutôt qu'un plantage.
            try {
              startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(adresse)))
            } catch (e: android.content.ActivityNotFoundException) {}
          }
        }
      },
      "UniposAndroid",
    )
  }

`;

// Touche Retour d'Android (singe de la nuit du 16/11/2026 sur la tablette) : elle fermait tout le
// programme, et cette fermeture plantait parfois en route (« FORTIFY: pthread_mutex_lock called on a
// destroyed mutex », côté Rust). Retour met maintenant le programme en arrière-plan, comme la touche
// Accueil : rien n'est fermé, le dossier ouvert est là au retour (sauvegardé dès l'arrière-plan).
// Version du Play Store : sans l'ouverture du fichier de GitHub (Google interdit toute autre mise à jour que la sienne).
function reglerRetour(play) {
  const fichier = path.join(android, 'app', 'src', 'main', 'java', ...PAQUET.split('.'), 'MainActivity.kt');
  const texte = readFileSync(fichier, 'utf8');
  if (
    !texte.includes('class MainActivity : TauriActivity()') ||
    (texte.includes('OnBackPressedCallback') && !/unipos-retour [123]/.test(texte))
  )
    throw new Error('MainActivity.kt : contenu inattendu, Retour pas réglé');
  const importer = (...noms) => (play ? '' : noms.map((n) => `import android.${n}\n`).join(''));
  const nouveau = `package ${PAQUET}

${importer('content.Intent', 'net.Uri')}import android.os.Bundle
${importer('webkit.JavascriptInterface', 'webkit.WebView')}import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
${play ? '' : PONT_GITHUB}  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // unipos-retour 1 : Retour met le programme en arrière-plan au lieu de le fermer (outils/android-projet.mjs).
    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          moveTaskToBack(true)
        }
      },
    )
  }
}
`;
  if (nouveau !== texte) writeFileSync(fichier, nouveau);
}

// Changements d'Android que le programme supporte sans être refait (25/12/2026) : taille des caractères ou de
// l'affichage, souris ou clavier branché… Avant, Android refermait l'écran et le rouvrait : dossier ouvert disparu,
// ancienne page gardée en mémoire (essai-appareil-reglages-android.mjs).
const CHANGEMENTS_SUPPORTES =
  'orientation|keyboardHidden|keyboard|navigation|touchscreen|screenSize|locale|layoutDirection|smallestScreenSize|screenLayout|uiMode|density|fontScale|fontWeightAdjustment|colorMode|mcc|mnc';
function garderEcran() {
  const manifeste = path.join(android, 'app', 'src', 'main', 'AndroidManifest.xml');
  const texte = readFileSync(manifeste, 'utf8');
  if (!/android:configChanges="[^"]*"/.test(texte)) throw new Error('AndroidManifest.xml : configChanges introuvable');
  const nouveau = texte.replace(/android:configChanges="[^"]*"/, `android:configChanges="${CHANGEMENTS_SUPPORTES}"`);
  if (nouveau !== texte) writeFileSync(manifeste, nouveau);
}

// « Ouvrir avec » (13/11/2026) : un .unipos ou un .trik touché dans « Mes fichiers » ou reçu en
// pièce jointe arrive sans type connu (application/octet-stream, parfois application/json) ; on le
// déclare à Android pour qu'il propose UniPos Plan (la page vérifie ensuite le contenu).
// « Partager » a sa propre déclaration, sans adresse de fichier : le fichier partagé n'est pas dans
// l'adresse mais à côté, et avec « content » exigé, Android ne proposait jamais UniPos Plan dans
// « Partager » (essai sur la tablette du 13/11/2026).
function declarerFichiersRecus() {
  const manifeste = path.join(android, 'app', 'src', 'main', 'AndroidManifest.xml');
  const texte = readFileSync(manifeste, 'utf8');
  const repere = '<!-- tauri-file-associations. AUTO-GENERATED. DO NOT REMOVE. -->';
  if (!texte.includes(repere)) throw new Error('AndroidManifest.xml : repère des associations de fichiers introuvable');
  const types = `<data android:mimeType="application/octet-stream" />
                <data android:mimeType="application/json" />`;
  const declaration = `<!-- unipos-ouvrir-avec 2 -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:scheme="content" />
                ${types}
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                ${types}
            </intent-filter>
            `;
  const sansAncienne = texte.replace(/<!-- unipos-ouvrir-avec[^>]*-->[\s\S]*?(?=<!-- tauri-file-associations)/, '');
  const nouveau = sansAncienne.replace(repere, declaration + repere);
  if (nouveau !== texte) writeFileSync(manifeste, nouveau);
}

// Même clé pour la version d'essai et la version publiée : Android accepte alors de passer de
// l'une à l'autre en gardant les dossiers et réglages de l'appareil.
function reglerSignature() {
  const fichier = path.join(android, 'app', 'build.gradle.kts');
  const brut = readFileSync(fichier, 'utf8');
  const crlf = brut.includes('\r\n');
  const texte = brut.replace(/\r\n/g, '\n');
  let nouveau = texte
    .replace(/[ \t]*\/\/ unipos-signature début[\s\S]*?\/\/ unipos-signature fin\n/g, '')
    .replace(/[ \t]*signingConfig = signingConfigs\.getByName\("unipos"\) \/\/ unipos-signature\n/g, '');
  // Android 8 au moins (14/11/2026) : sous Android 7, l'appli plantait au démarrage (Jackson, utilisé
  // par Tauri, demande java.lang.BootstrapMethodError, absent avant Android 8). Ainsi Android 7
  // refuse l'installation au lieu d'installer une appli qui plante. Aussi dans tauri.conf.json.
  nouveau = nouveau.replace(/minSdk = \d+/, 'minSdk = 26');
  if (cleDisponible()) {
    const proprietes = PROPRIETES_CLE.replace(/\\/g, '/');
    const bloc = `    // unipos-signature début
    signingConfigs {
        create("unipos") {
            val cle = Properties().apply { file("${proprietes}").inputStream().use { load(it) } }
            storeFile = file(cle.getProperty("storeFile"))
            storePassword = cle.getProperty("password")
            keyAlias = cle.getProperty("keyAlias")
            keyPassword = cle.getProperty("password")
        }
    }
    // unipos-signature fin
`;
    const ligne = '            signingConfig = signingConfigs.getByName("unipos") // unipos-signature\n';
    if (!/\n {4}buildTypes \{\n/.test(nouveau)) throw new Error('build.gradle.kts : bloc buildTypes introuvable');
    nouveau = nouveau
      .replace(/\n {4}buildTypes \{\n/, `\n${bloc}    buildTypes {\n`)
      .replace(/(getByName\("(?:debug|release)"\) \{\n)/g, `$1${ligne}`);
  }
  if (nouveau !== texte) writeFileSync(fichier, crlf ? nouveau.replace(/\n/g, '\r\n') : nouveau);
}

/**
 * Compile la partie Rust puis la page pour les processeurs voulus, et place les bibliothèques là
 * où Gradle les prend. Sans le « mode développeur » de Windows, Tauri ne peut pas créer son lien
 * vers la bibliothèque compilée : la commande finit en erreur, on copie nous-mêmes et Gradle
 * termine sans refaire la compilation Rust.
 */
export function compilerRust({ debug, cibles, version, play = false }) {
  // version : seulement pour un essai de mise à jour (numéro plus haut, sans toucher tauri.conf.json).
  const change = { ...(version && { version }), ...(play && { app: { security: { csp: cspSansGithub() } } }) };
  const fichierConfig = path.join(tauri, 'gen', 'config-fabrication.json');
  const config = Object.keys(change).length ? ` --config "${fichierConfig}"` : '';
  if (config) writeFileSync(fichierConfig, JSON.stringify(change));
  const debut = Date.now();
  // Un processeur à la fois : Tauri s'arrête à l'échec du lien du premier, sans compiler les suivants.
  for (const c of cibles) {
    try {
      execSync(`npx tauri android build ${debug ? '--debug ' : ''}--target ${c}${config} --apk`, {
        cwd: racine,
        env: { ...env, VITE_MAGASIN: play ? 'play' : '' },
        stdio: 'pipe',
        maxBuffer: 2 ** 28,
      });
    } catch (e) {
      // Seul échec permis : le lien final (voir plus haut). Toute autre erreur arrête tout.
      const message = `${e.stdout ?? ''}${e.stderr ?? ''}`;
      if (!/symbolic link/i.test(message))
        throw new Error(`compilation ${c} ratée :
${message.slice(-3000)}`);
    }
    const source = path.join(tauri, 'target', CIBLE_RUST[c], debug ? 'debug' : 'release', 'libunipos_plan_lib.so');
    if (!existsSync(source)) throw new Error(`bibliothèque introuvable pour ${c} : ${source}`);
    if (play && statSync(source).mtimeMs < debut) throw new Error(`bibliothèque pas refaite pour ${c} : ${source}`);
    const dossier = path.join(android, 'app', 'src', 'main', 'jniLibs', ABI[c]);
    mkdirSync(dossier, { recursive: true });
    copyFileSync(source, path.join(dossier, 'libunipos_plan_lib.so'));
  }
}

/** Version du Play Store : la page n'a plus le droit de parler à GitHub. */
function cspSansGithub() {
  const csp = JSON.parse(readFileSync(path.join(tauri, 'tauri.conf.json'), 'utf8')).app.security.csp;
  const sans = csp.replace(' https://api.github.com', '');
  if (sans === csp) throw new Error('tauri.conf.json : adresse de GitHub introuvable dans csp');
  return sans;
}

/** Fabrique l'APK « universel » limité aux processeurs voulus ; rend son chemin. */
export function assembler({ debug, cibles }) {
  const genre = debug ? 'Debug' : 'Release';
  const abis = cibles.map((c) => ABI[c]).join(',');
  const listeRust = cibles.join(',');
  lancer(
    `"${path.join(android, 'gradlew.bat')}" assembleUniversal${genre} -x rustBuildUniversal${genre} -PabiList=${abis} -PtargetList=${listeRust} -q`,
    android,
  );
  // Gradle reste sinon ouvert en arrière-plan avec plus de 2 Go de mémoire (gênant pour les émulateurs).
  lancer(`"${path.join(android, 'gradlew.bat')}" --stop -q`, android, true);
  const sortie = path.join(android, 'app', 'build', 'outputs', 'apk', 'universal', genre.toLowerCase());
  const nom = debug ? 'app-universal-debug.apk' : cleDisponible() ? 'app-universal-release.apk' : 'app-universal-release-unsigned.apk';
  const apk = path.join(sortie, nom);
  if (!existsSync(apk)) throw new Error(`APK introuvable : ${apk}`);
  return apk;
}

/** Fabrique le fichier .aab du Play Store (Google en tire lui-même l'appli de chaque appareil) ; rend son chemin. */
export function assemblerPlay({ cibles }) {
  const abis = cibles.map((c) => ABI[c]).join(',');
  lancer(
    `"${path.join(android, 'gradlew.bat')}" bundleUniversalRelease -x rustBuildUniversalRelease -PabiList=${abis} -PtargetList=${cibles.join(',')} -q`,
    android,
  );
  lancer(`"${path.join(android, 'gradlew.bat')}" --stop -q`, android, true);
  const aab = path.join(android, 'app', 'build', 'outputs', 'bundle', 'universalRelease', 'app-universal-release.aab');
  if (!existsSync(aab)) throw new Error(`AAB introuvable : ${aab}`);
  return aab;
}

/** Appareils branchés et autorisés, avec la sorte de processeur de chacun. */
export function appareilsBranches() {
  return execSync(`"${adb}" devices`, { encoding: 'utf8' })
    .split('\n')
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter(([id, etat]) => id && etat === 'device')
    .map(([id]) => {
      const abi = execSync(`"${adb}" -s ${id} shell getprop ro.product.cpu.abi`, { encoding: 'utf8' }).trim();
      const cible = Object.keys(ABI).find((c) => ABI[c] === abi) ?? 'aarch64';
      return { id, cible };
    });
}
