#!/bin/bash
# Installs Blender in a Claude Code cloud environment (Ubuntu, x86-64), so that
# tools/art works there. Paste this whole file into the environment's "Setup
# script" field: docs/art-team.md says how. It runs as root, before the repo is
# there, and its result is kept for later sessions.
set -euo pipefail

version=5.1.2
sha256=aaccb355f50183979b698bcce7467103a76261b5fa59f4972295842662a285fb
url="https://download.blender.org/release/Blender${version%.*}/blender-$version-linux-x64.tar.xz"

if [ "$(uname -sm)" != "Linux x86_64" ]; then
  echo "This script is for Linux on x86-64, not $(uname -sm)." >&2
  exit 1
fi
if command -v blender >/dev/null && blender --version | grep -q "^Blender ${version%.*}\."; then
  echo "Blender ${version%.*} is already here."
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
# What Blender links to, also when it never opens a window.
apt-get install -y -qq --no-install-recommends ca-certificates curl xz-utils \
  libegl1 libgl1 libgomp1 libice6 libsm6 libx11-6 libxext6 libxfixes3 libxi6 \
  libxkbcommon0 libxrender1 libxxf86vm1

folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
curl -fsSL --retry 3 -o "$folder/blender.tar.xz" "$url"
echo "$sha256  $folder/blender.tar.xz" | sha256sum --check --quiet
rm -rf /opt/blender
mkdir -p /opt/blender
tar -xJf "$folder/blender.tar.xz" -C /opt/blender --strip-components=1
ln -sf /opt/blender/blender /usr/local/bin/blender

blender --background --factory-startup --python-exit-code 1 --python-expr 'import bpy; print("Blender", bpy.app.version_string, "works")'
