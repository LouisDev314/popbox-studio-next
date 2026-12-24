#!/bin/sh
# Render a cut into out/shuffle/<quality>/<variant>/{raw,post}/NNNN.png.
#   sh blender/render.sh desktop study
#   FRAMES=1,45,190,244 sh blender/render.sh mobile final
set -eu
cd "$(dirname "$0")/.."
VARIANT=${1:-desktop}
QUALITY=${2:-study}
FRAMES=${FRAMES:-1-363}
BLENDER=${BLENDER:-blender}
case "$VARIANT" in
  desktop|mobile) ;;
  *) echo "variant must be desktop or mobile" >&2; exit 1 ;;
esac
case "$QUALITY" in
  study) SCALE=50;  SAMPLES=32 ;;
  final) SCALE=100; SAMPLES=${SAMPLES:-64} ;;
  *) echo "quality must be study or final" >&2; exit 1 ;;
esac
OUT="out/shuffle/$QUALITY/$VARIANT"
mkdir -p "$OUT/raw" "$OUT/post"
"$BLENDER" -b --factory-startup --python-exit-code 1 -P blender/scene.py -- \
  --variant "$VARIANT" --samples "$SAMPLES" --scale "$SCALE" \
  --frames "$FRAMES" --out "$OUT/raw" --meta "$OUT/meta.json"
"$BLENDER" -b --factory-startup --python-exit-code 1 -P blender/post.py -- \
  --in "$OUT/raw" --out "$OUT/post" --meta "$OUT/meta.json" --frames "$FRAMES"
echo "done: $OUT/post"
