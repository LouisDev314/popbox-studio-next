#!/bin/sh
# Encode the final frames into the shipped films and posters, then regenerate the worker manifest.
#   sh export.sh            (from motion/kuji-reveal/, after blender/render.sh <variant> final)
# Output:
#   public/kuji-reveal-{desktop,mobile}.mp4          H.264 High, yuv420p, 60 fps, +faststart, no audio
#   public/kuji-reveal-poster-{desktop,mobile}.webp  first frame, for the <video poster>
#   out/kuji-reveal-poster-{desktop,mobile}.png      lossless posters for design use
#   ../../worker-video-manifest.mjs                  byte sizes + sha256 for the streaming worker
set -e
cd "$(dirname "$0")"
PUBLIC=../../public
CRF=${CRF:-21}
for V in desktop mobile; do
  SRC="out/final/$V/post/%04d.png"
  # Quality-targeted encode with a bitrate ceiling so neither film balloons past ~3 MB.
  ffmpeg -v error -y -framerate 60 -start_number 1 -i "$SRC" \
    -c:v libx264 -preset veryslow -profile:v high -level:v 4.2 -pix_fmt yuv420p \
    -crf "$CRF" -maxrate 4.2M -bufsize 8.4M -tune film -g 120 -bf 3 \
    -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
    -movflags +faststart -an "$PUBLIC/kuji-reveal-$V.mp4"
  cp "out/final/$V/post/0001.png" "out/kuji-reveal-poster-$V.png"
  ffmpeg -v error -y -i "out/final/$V/post/0001.png" -c:v libwebp -quality 82 "$PUBLIC/kuji-reveal-poster-$V.webp"
  echo "$V: $(wc -c < "$PUBLIC/kuji-reveal-$V.mp4") bytes"
done
node write-manifest.mjs
