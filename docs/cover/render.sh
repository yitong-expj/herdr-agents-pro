#!/bin/sh
# docs/cover/render.sh: export cover.html to ../../preview.png at 2560x1600 (1280x800 at 2x).
# Needs Google Chrome and Herdr's icons in ~/.config/herdr-app/icons.
# Updated: 2026-12-08 21:20
# Version: 1.2
# 1.2: passes the home folder to cover.html.
# 1.1: first version.
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-"$here/../../preview.png"}
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
  --force-device-scale-factor=2 --window-size=1280,800 --virtual-time-budget=6000 \
  --screenshot="$out" "file://$here/cover.html?home=$HOME" 2>/dev/null
sips -g pixelWidth -g pixelHeight "$out" | tail -2
