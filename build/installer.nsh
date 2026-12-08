; Smite 2 Lobby installer additions.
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
  !define MUI_FINISHPAGE_RUN_TEXT "Open Smite 2 Lobby now"
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_FINISHPAGE_SHOWREADME
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "Create a desktop shortcut"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION "AddDesktopShortcut"
  !insertmacro MUI_PAGE_FINISH
!macroend

; Remove the desktop shortcut on a real uninstall, not during an update.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    WinShell::UninstShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk"
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${endIf}
!macroend
