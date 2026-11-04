#!/bin/sh
# Installs the paq command. Then: paq init <packs folder> && paq install
set -eu

repo=$(cd "$(dirname "$0")" && pwd)

if ! command -v bun >/dev/null 2>&1; then
  curl -fsSL https://bun.sh/install | bash
  PATH="$HOME/.bun/bin:$PATH"
fi

cd "$repo"
bun install
bun link
echo "paq is installed. Next: paq init <packs folder>, then paq install."
