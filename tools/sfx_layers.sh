#!/bin/sh
# Effects built from two ElevenLabs takes (tools/sfx.mjs, kept in art/sfx-takes): the takes that come back heavy are nearly all sub bass,
# which a phone or laptop doesn't play, and the crisp ones have no weight. So each is a deep take for the weight and a crisp one for the
# attack, the low mids pushed (where "heavy" is heard on small speakers), squeezed dense and limited under -1 dB (sound.test.mjs).
#   sh tools/sfx_layers.sh
set -e
cd "$(dirname "$0")/.."
T=art/sfx-takes
layer() { # out, crisp take, deep take, the deep one's level (dB), the low-mid push (dB), fade-out start (s), loudness into the limiter (dB)
  ffmpeg -hide_banner -loglevel error -y -i "$T/$2" -i "$T/$3" -filter_complex \
    "[1:a]volume=$4dB,highpass=f=40[b];[0:a][b]amix=inputs=2:duration=longest:normalize=0,equalizer=f=110:t=q:w=1:g=3,equalizer=f=320:t=q:w=1.2:g=$5,acompressor=threshold=-20dB:ratio=4:attack=2:release=80:makeup=4dB,volume=$7dB,alimiter=limit=0.8:level=disabled,afade=t=out:st=$6:d=0.08" \
    -ac 1 -ar 44100 -c:a libmp3lame -q:a 2 "public/audio/sfx/$1.mp3"
}
# a reel coming down: the clack of take 5 on the kick-drum thump of take 1
layer reel_stop reel_stop_5.mp3 reel_stop_1.mp3 -4 7 0.38 7
# the anticipation's beat: the trailer drum of take 1, the reel's clack a long way under it for its beater
layer thump reel_stop_5.mp3 thump_1.mp3 2 5 0.4 7
for f in reel_stop thump; do
  printf '%s: ' $f; ffmpeg -hide_banner -i public/audio/sfx/$f.mp3 -af volumedetect -f null - 2>&1 | grep -oE '(mean|max)_volume: [-0-9.]+' | tr '\n' ' '; echo
done
