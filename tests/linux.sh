#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
lab=$(mktemp -d /tmp/rivu-XXXXXXXX)
trap 'rm -rf -- "$lab"' EXIT
mkdir -m700 "$lab"/{home,run,cache}
cp -r extension native tests "$lab/"
cd "$lab"
node=$(command -v node)
env -i PATH=/usr/bin:/bin HOME="$lab/home" USER="$(id -un)" LANG=C.UTF-8 \
  XDG_CURRENT_DESKTOP=GNOME XDG_CONFIG_HOME="$lab/home/.config" XDG_CACHE_HOME="$lab/cache" \
  XDG_RUNTIME_DIR="$lab/run" GSETTINGS_BACKEND=dconf EDGE_PATH=/usr/bin/microsoft-edge \
  /usr/bin/dbus-run-session -- /bin/bash -ec '
    /usr/bin/python3 -I tests/linux.py
    "$1" tests/edge-manual.mjs
    if [[ $2 == --enhanced ]]; then "$1" tests/edge-linux.mjs; fi
  ' lab "$node" "${1:-}"
