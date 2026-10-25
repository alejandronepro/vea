; Saved as UTF-8 with a BOM so NSIS reads the accents correctly.
; The recordings do not fit in an NSIS installer (2 GB limit), so they travel
; as a folder beside Vea-Setup.exe and are copied in after the app.
!macro customInstall
  IfFileExists "$EXEDIR\hymnal-audio\instrumental\*.mp3" 0 noAudio
    DetailPrint "Copiando las grabaciones de los himnos…"
    CreateDirectory "$INSTDIR\resources\hymnal-audio"
    CopyFiles "$EXEDIR\hymnal-audio\*.*" "$INSTDIR\resources\hymnal-audio"
    Goto audioDone
  noAudio:
    IfFileExists "$INSTDIR\resources\hymnal-audio\instrumental\*.mp3" audioDone 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "No se encontró la carpeta hymnal-audio junto al instalador.$\r$\n$\r$\nVea se instalará, pero los himnos no tendrán música hasta que copie esa carpeta en:$\r$\n$INSTDIR\resources\hymnal-audio" /SD IDOK
  audioDone:
!macroend
