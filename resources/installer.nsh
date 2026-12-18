; Starts KiriXshell as soon as the installer has copied it, without a "Run KiriXshell" checkbox on the last page.
; Silent installs (/S) don't launch it unless asked with --force-run.
!macro customInstall
  ${ifNot} ${Silent}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
  ${endIf}
!macroend
