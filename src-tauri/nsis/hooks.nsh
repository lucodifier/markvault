!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\Directory\shell\Senecal" "" "Abrir essa pasta no Senecal"
  WriteRegStr SHCTX "Software\Classes\Directory\shell\Senecal" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\Directory\shell\Senecal\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr SHCTX "Software\Classes\Directory\Background\shell\Senecal" "" "Abrir essa pasta no Senecal"
  WriteRegStr SHCTX "Software\Classes\Directory\Background\shell\Senecal" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\Directory\Background\shell\Senecal\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%V"'

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey SHCTX "Software\Classes\Directory\shell\Senecal"
  DeleteRegKey SHCTX "Software\Classes\Directory\Background\shell\Senecal"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend