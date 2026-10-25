; Saved as UTF-8 with a BOM so NSIS reads the accents correctly.
;
; The recordings do not fit in an NSIS installer (2 GB limit), so they travel
; as a folder beside Vea-Setup.exe and are copied in after the app. They live
; in %LOCALAPPDATA%\Vea\hymnal-audio, outside the install folder, because an
; update replaces that folder whole. Must match hymnAudioDir in src/main/paths.ts.

!define VEA_AUDIO "$LOCALAPPDATA\Vea\hymnal-audio"

; Per-user folders even when installing for all users: the app reads its own.
!macro veaUserContext
  SetShellVarContext current
!macroend
!macro veaRestoreContext
  ${If} $installMode == "all"
    SetShellVarContext all
  ${EndIf}
!macroend

; Before the old version is removed: an install from before the move keeps its
; recordings under resources\, where the update would delete them.
!macro customInit
  !insertmacro veaUserContext
  ${If} ${FileExists} "$INSTDIR\resources\hymnal-audio\instrumental\*.mp3"
  ${AndIfNot} ${FileExists} "${VEA_AUDIO}\instrumental\*.mp3"
    CreateDirectory "$LOCALAPPDATA\Vea"
    ClearErrors
    Rename "$INSTDIR\resources\hymnal-audio" "${VEA_AUDIO}"
    ${If} ${Errors}
      ; Another drive: copy instead.
      CreateDirectory "${VEA_AUDIO}"
      CopyFiles /SILENT "$INSTDIR\resources\hymnal-audio\*.*" "${VEA_AUDIO}"
    ${EndIf}
  ${EndIf}
  !insertmacro veaRestoreContext
!macroend

!macro customInstall
  !insertmacro veaUserContext
  IfFileExists "$EXEDIR\hymnal-audio\instrumental\*.mp3" 0 noAudio
    DetailPrint "Copiando las grabaciones de los himnos…"
    CreateDirectory "${VEA_AUDIO}"
    CopyFiles "$EXEDIR\hymnal-audio\*.*" "${VEA_AUDIO}"
    Goto audioDone
  noAudio:
    IfFileExists "${VEA_AUDIO}\instrumental\*.mp3" audioDone 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "No se encontró la carpeta hymnal-audio junto al instalador.$\r$\n$\r$\nVea se instalará, pero los himnos no tendrán música hasta que copie esa carpeta en:$\r$\n${VEA_AUDIO}" /SD IDOK
  audioDone:
  !insertmacro veaRestoreContext
!macroend
