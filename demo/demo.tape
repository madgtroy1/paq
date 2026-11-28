# Renders demo/demo.gif: run `vhs demo/demo.tape` from the repo root.
Output demo/demo.gif

Set Shell "bash"
Set FontSize 18
Set Width 1100
Set Height 480
Set Padding 24
Set Theme "Catppuccin Mocha"
Set TypingSpeed 45ms

Hide
Type "source demo/setup.sh" Enter
Sleep 4s
Type "clear" Enter
Sleep 500ms
Show

Type "paq list" Sleep 300ms Enter Sleep 2.5s
Type "paq on design dev" Sleep 300ms Enter Sleep 2.5s
Type "paq skill add mattpocock/skills --skill grill-me --pack dev" Sleep 300ms Enter
Wait+Screen@30s /packs\/dev\/skills/
Sleep 2s
Type "paq on video --scope project" Sleep 300ms Enter Sleep 2.5s
Type "paq doctor" Sleep 300ms Enter Sleep 3s
