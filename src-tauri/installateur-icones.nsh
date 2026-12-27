; SPDX-License-Identifier: AGPL-3.0-or-later
; Copyright (C) 2026 Randy Billa
;
; Fin de l'installation : Windows garde en mémoire l'image des icônes (cache d'icônes). Après une
; mise à jour avec une nouvelle icône, le raccourci du bureau montrait encore l'ancienne alors que
; la barre des tâches montrait la nouvelle (signalé par l'utilisateur le 13/11/2026). On demande à
; Windows d'oublier les anciennes images. Sans effet si l'icône n'a pas changé.

; Début d'une mise à jour (/UPDATE) : l'ancien programme lance cet installateur en se fermant. L'installateur
; cherche alors qui tient encore le programme et le ferme de force ; si ça rate (programme en train de se
; fermer, antivirus qui contrôle le fichier), il abandonne : « Failed to kill UniPos Plan », vu une fois
; sur deux passages de la 1.0.37 à la 1.0.118 le 27/12/2026. On attend donc ici, 30 secondes au plus, que
; plus personne ne tienne le fichier (même question à Windows que l'installateur, juste après). Au bout des
; 30 secondes, programme toujours ouvert : une autre fenêtre, peut-être avec un travail pas enregistré ;
; rien n'est fermé, la mise à jour se fera plus tard.
!macro NSIS_HOOK_PREINSTALL
  ${If} $UpdateMode = 1
  ${AndIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    StrCpy $9 0
    ${Do}
      StrCpy $8 "libre"
      !insertmacro RestartManager_StartSession $R0
      ${If} $R0 != ""
        !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\${MAINBINARYNAME}.exe"
        ${If} $0 = 0
          System::Call 'RSTRTMGR::RmGetList(p R0, *i .r1, *i .r2, p 0, *i .r3) i .r0'
          ${If} $0 = ${ERROR_MORE_DATA}
            StrCpy $8 "lu"
          ${EndIf}
        ${EndIf}
        !insertmacro RestartManager_EndSession $R0
      ${EndIf}
      ClearErrors
      FileOpen $0 "$INSTDIR\${MAINBINARYNAME}.exe" a
      ${If} ${Errors}
        StrCpy $8 "ouvert"
      ${Else}
        FileClose $0
      ${EndIf}
      ${If} $8 == "libre"
        ${ExitDo}
      ${EndIf}
      IntOp $9 $9 + 1
      ${If} $9 >= 120
        ${If} $8 == "ouvert"
          SetErrorLevel 1
          Quit
        ${EndIf}
        ${ExitDo}
      ${EndIf}
      Sleep 250
    ${Loop}
    ClearErrors
  ${EndIf}
!macroend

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
