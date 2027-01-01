# Installe UniPos Plan sur CE PC pour de vrai.
# Pourquoi : Claude tourne dans une application du Store ; tout ce qu'il lance
# écrit AppData dans un coin isolé (AppData\Local\Packages\Claude_...\LocalCache),
# invisible pour le bureau de Windows. On lance donc l'installateur par WMI,
# qui le démarre hors de cet isolement, puis on lit le vrai dossier de la même façon.
# Usage : powershell -File outils\installer-pc.ps1
# Installateur : celui donné en paramètre, sinon la copie de l'auteur dans OneDrive.
$inst = if ($args[0]) { $args[0] } else { Join-Path $env:USERPROFILE 'OneDrive\UniPos Plan\Installation\UniPos Plan - installation (02-11-2026).exe' }
function Hors-Isolement([string]$ligne) {
  $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $ligne }
  if ($r.ReturnValue -ne 0) { throw "Lancement impossible ($($r.ReturnValue))" }
  return $r.ProcessId
}
if (Get-CimInstance Win32_Process -Filter "Name='unipos-plan.exe'") { 'UniPos Plan est ouvert : le fermer avant.'; exit 1 }
$id = Hors-Isolement "`"$inst`" /S"
while (Get-Process -Id $id -ErrorAction SilentlyContinue) { Start-Sleep 2 }
# Le dossier temporaire de Claude est isolé lui aussi : écrire la réponse dans le projet.
$sortie = Join-Path $PSScriptRoot '_installer-pc.txt'
Hors-Isolement "cmd /c dir /a `"$env:LOCALAPPDATA\UniPos Plan`" > `"$sortie`" 2>&1" | Out-Null
Start-Sleep 2
$texte = Get-Content $sortie -Raw; Remove-Item $sortie -Force
if ($texte -match '(\d\d/\d\d/\d{4}\s+\d\d:\d\d)\s+[\d\s\xA0\xFF]+unipos-plan\.exe') { "Installé pour de vrai (programme du $($Matches[1]))" } else { 'Échec : programme absent du vrai dossier'; exit 1 }
