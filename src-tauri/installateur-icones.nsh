; SPDX-License-Identifier: AGPL-3.0-or-later
; Copyright (C) 2026 Randy Billa
;
; Fin de l'installation : Windows garde en mémoire l'image des icônes (cache d'icônes). Après une
; mise à jour avec une nouvelle icône, le raccourci du bureau montrait encore l'ancienne alors que
; la barre des tâches montrait la nouvelle (signalé par l'utilisateur le 13/11/2026). On demande à
; Windows d'oublier les anciennes images. Sans effet si l'icône n'a pas changé.

!macro NSIS_HOOK_POSTINSTALL
  ; Programme et raccourcis mis à jour : Windows relit leur icône.
  System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x00005, w "$INSTDIR\${MAINBINARYNAME}.exe", p 0)'
  System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x00005, w "$DESKTOP\${PRODUCTNAME}.lnk", p 0)'
  ; Cache d'icônes de Windows vidé (ie4uinit -show, outil de Windows 10 et 11).
  ${If} ${FileExists} "$WINDIR\Sysnative\ie4uinit.exe"
    nsExec::Exec '"$WINDIR\Sysnative\ie4uinit.exe" -show'
    Pop $0
  ${ElseIf} ${FileExists} "$SYSDIR\ie4uinit.exe"
    nsExec::Exec '"$SYSDIR\ie4uinit.exe" -show'
    Pop $0
  ${EndIf}
  ; Toutes les associations et icônes : l'Explorateur et le bureau se redessinent.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)'
!macroend
