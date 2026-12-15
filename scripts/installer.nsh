!macro customInstall
  FileOpen $0 "$INSTDIR\void-installed.marker" w
  IfErrors +3
  FileWrite $0 "Void Browser"
  FileClose $0
!macroend
