#!/bin/sh
# Encode both cuts and posters into public/, then regenerate the streaming worker manifest.
# Run after `sh blender/render.sh <variant> final` for both orientations.
set -eu
cd "$(dirname "$0")"
PUBLIC=../../public
OUT=out/shuffle/final
FRAMES=363

# Keep the existing films in place until both new cuts are complete.
for V in desktop mobile; do
  SRC="$OUT/$V/post"
  # Two passes spend the bits on the burst and save them on the quiet cream ending.
  bitrate=3300k
  if [ "$V" = mobile ]; then bitrate=3000k; fi
  for pass in 1 2; do
    dest=/dev/null
    if [ "$pass" = 2 ]; then dest="$OUT/kuji-reveal-$V.mp4"; fi
    ffmpeg -v error -xerror -y -framerate 60 -start_number 1 -i "$SRC/%04d.png" -frames:v "$FRAMES" \
      -vf 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p' \
      -c:v libx264 -preset veryslow -profile:v high -level:v 4.2 \
      -b:v "$bitrate" -pass "$pass" -passlogfile "$OUT/$V/encode" \
      -maxrate 7M -bufsize 10M -tune film -g 120 -bf 3 \
      -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
      -movflags +faststart -an -f mp4 "$dest"
  done
  frames=$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$OUT/kuji-reveal-$V.mp4")
  if [ "$frames" != "$FRAMES" ]; then
    echo "$V render is incomplete ($frames of $FRAMES frames)" >&2
    exit 1
  fi
  ffmpeg -v error -y -i "$SRC/0001.png" -c:v libwebp -quality 86 "$OUT/kuji-reveal-poster-$V.webp"
  echo "$V: $(wc -c < "$OUT/kuji-reveal-$V.mp4") bytes"
done

for V in desktop mobile; do
  cp "$OUT/kuji-reveal-$V.mp4" "$OUT/kuji-reveal-poster-$V.webp" "$PUBLIC/"
done
node write-manifest.mjs
