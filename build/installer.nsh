; Smite 2 Tracker installer additions.
; The finish page asks two things: open the app now, and add a desktop shortcut.
; Silent updates from inside the app skip this page and keep whatever shortcut exists.

!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function AddDesktopShortcut
    ; Build the paths here instead of trusting $appExe, and point the icon at
    ; the .ico shipped with the app so Explorer never falls back to a blank page.
    StrCpy $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    StrCpy $1 "$INSTDIR\resources\app\build\icon.ico"
    ${ifNot} ${FileExists} "$1"
      StrCpy $1 "$0"
    ${endIf}
    SetOutPath "$INSTDIR"
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$0" "" "$1" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
    System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Open Smite 2 Tracker now"
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_FINISHPAGE_SHOWREADME
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "Create a desktop shortcut"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION "AddDesktopShortcut"
  !insertmacro MUI_PAGE_FINISH
!macroend

; The app was called Smite 2 Lobby (Smite2Lobby.exe) until 1.17. The install
; folder and app id are unchanged, so this upgrades in place. The Start menu
; shortcut is recreated by electron-builder; this moves the rest over.
!macro customInstall
  StrCpy $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  StrCpy $1 "$INSTDIR\resources\app\build\icon.ico"
  ${ifNot} ${FileExists} "$1"
    StrCpy $1 "$0"
  ${endIf}
  SetOutPath "$INSTDIR"

  ; Desktop shortcut from before the rename: replace it with the new name.
  ${if} ${FileExists} "$DESKTOP\Smite 2 Lobby.lnk"
    WinShell::UninstShortcut "$DESKTOP\Smite 2 Lobby.lnk"
    Delete "$DESKTOP\Smite 2 Lobby.lnk"
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$0" "" "$1" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
  ${endIf}

  ; Taskbar pins keep their file but point at the new exe.
  StrCpy $2 "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"
  ${if} ${FileExists} "$2\Smite 2 Lobby.lnk"
    CreateShortCut "$2\Smite 2 Lobby.lnk" "$0" "" "$1" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$2\Smite 2 Lobby.lnk" "${APP_ID}"
  ${endIf}
  ${if} ${FileExists} "$2\Smite2Lobby.lnk"
    CreateShortCut "$2\Smite2Lobby.lnk" "$0" "" "$1" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$2\Smite2Lobby.lnk" "${APP_ID}"
  ${endIf}

  ; A leftover Start menu shortcut with the old name.
  ${if} ${FileExists} "$SMPROGRAMS\Smite 2 Lobby.lnk"
    WinShell::UninstShortcut "$SMPROGRAMS\Smite 2 Lobby.lnk"
    Delete "$SMPROGRAMS\Smite 2 Lobby.lnk"
  ${endIf}
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

; Remove the desktop shortcut on a real uninstall, not during an update.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    WinShell::UninstShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk"
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
    Delete "$DESKTOP\Smite 2 Lobby.lnk"
  ${endIf}
!macroend
