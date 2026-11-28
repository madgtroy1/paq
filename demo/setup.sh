# Sourced by demo.tape: a throwaway home with the demo packs and an empty project.
export HOME="$(mktemp -d /tmp/paq.XXXX)" PS1="$ "
alias paq="bun $PWD/cli/paq.ts"
cp -R demo/packs "$HOME/packs"
mkdir -p "$HOME/my-app" && cd "$HOME/my-app" && git init -q
paq init "$HOME/packs" >/dev/null
paq install --packs core >/dev/null 2>&1
