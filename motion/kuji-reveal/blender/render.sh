#!/bin/sh
# Render one variant end to end: Blender frames → post → (optional) encode.
#   sh blender/render.sh desktop study     # half-res, 32 samples: motion study
#   sh blender/render.sh mobile final      # full-res, 160 samples: shipping quality
# Output: out/<quality>/<variant>/{raw,post}/NNNN.png and out/<quality>/meta-<variant>.json
set -e
cd "$(dirname "$0")/.."
VARIANT=${1:-desktop}
QUALITY=${2:-study}
FRAMES=${FRAMES:-1-360}
BLENDER=${BLENDER:-blender}
case "$QUALITY" in
  study) SCALE=50;  SAMPLES=32 ;;
  final) SCALE=100; SAMPLES=${SAMPLES:-160} ;;
  *) echo "quality must be study or final"; exit 1 ;;
esac
OUT="out/$QUALITY/$VARIANT"
mkdir -p "$OUT/raw" "$OUT/post"
"$BLENDER" -b --factory-startup -P blender/scene.py -- --variant "$VARIANT" --samples "$SAMPLES" --scale "$SCALE" \
  --frames "$FRAMES" --out "$OUT/raw" --meta "out/$QUALITY/meta-$VARIANT.json" 2>&1 | grep -E "RENDERED|Error|Traceback" || true
"$BLENDER" -b --factory-startup -P blender/post.py -- --in "$OUT/raw" --out "$OUT/post" \
  --meta "out/$QUALITY/meta-$VARIANT.json" --frames "$FRAMES" 2>&1 | grep -E "Error|Traceback" || true
echo "done: $OUT/post"
