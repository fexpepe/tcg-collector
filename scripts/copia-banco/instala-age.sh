#!/usr/bin/env bash
# Instala o age (a ferramenta que tranca a cópia) na máquina do Actions, preso
# pela versão e pelo sha256 do arquivo publicado.
set -euo pipefail
: "${AGE_VERSAO:?}" "${AGE_SHA256:?}"
cd "$(mktemp -d)"
curl -fsSL --retry 3 -o age.tar.gz "https://github.com/FiloSottile/age/releases/download/$AGE_VERSAO/age-$AGE_VERSAO-linux-amd64.tar.gz"
echo "$AGE_SHA256  age.tar.gz" | sha256sum -c - >/dev/null
tar -xzf age.tar.gz
sudo install -m 755 age/age age/age-keygen /usr/local/bin/
age --version
