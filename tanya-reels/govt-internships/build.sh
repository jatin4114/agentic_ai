#!/bin/sh
# One command: Tanya — Government Internships (Pop Art, 1080x1920, 24 fps)
#   sh build.sh            guide voice (if missing) + speech check, events, picture, mix, masters, checks, poster
#   VOICE=1 sh build.sh    regenerate the guide voice
# Needs the Lemo-Opuscar library (deps core + voice + music; VCSL, VSCO 2 CE and Karoryfer samples) and ffmpeg 7+.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
LIB=${LIB:-$HOME/lemo-opuscar}
export LIB
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB to the library folder"; exit 1; }
PY="$LIB/.venv/bin/python"
SIZE=1080x1920
cd "$LIB"
mkdir -p "$HERE/out"
"$PY" core/audio/sampler.py --need "$HERE/mix.py"

# guide voice (Kokoro af_heart, speed 0.9) and its speech-to-text check
if [ "${VOICE:-0}" = "1" ] || [ ! -f "$HERE/vo/dur.json" ]; then "$PY" core/tts/tts.py "$HERE/vo/lines.json" "$HERE/vo"; fi
"$PY" core/tts/asr_check.py "$HERE/vo/lines.json" "$HERE/vo" --lang en

# picture
node core/render/events.mjs "$HERE" --size $SIZE
node core/render/readcheck.mjs "$HERE" --size $SIZE > "$HERE/out/readcheck.txt" && echo "readcheck ok" || { tail -20 "$HERE/out/readcheck.txt"; exit 1; }
node core/render/video.mjs "$HERE" --fps 24 --workers "${WORKERS:-4}" --size $SIZE --out "$HERE/out/video.mp4"

# sound: bed (no voice) and guide (with the guide voice)
"$PY" "$HERE/mix.py"
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix_guide.wav" "$HERE/out/guide_master.mp4" 24 0
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix_bed.wav" "$HERE/out/bed_master.mp4" 24 0

# delivery encodes: BT.709 limited range, 6 Mbps two-pass; the bed sits at about -22 LUFS so a voice goes on top
V="-c:v libx264 -preset slow -b:v 6M -maxrate 8M -bufsize 12M -profile:v high -pix_fmt yuv420p -vf scale=out_range=tv:out_color_matrix=bt709 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709"
cd "$HERE/out"
ffmpeg -v error -y -i guide_master.mp4 $V -pass 1 -passlogfile p -an -f null /dev/null
ffmpeg -v error -y -i guide_master.mp4 $V -pass 2 -passlogfile p -c:a copy -movflags +faststart guide6.mp4
ffmpeg -v error -y -i bed_master.mp4 -i guide6.mp4 -map 1:v -map 0:a -c:v copy -af volume=-8dB -c:a aac -b:a 192k -movflags +faststart "$HERE/tanya-govt-internships_music.mp4"
ffmpeg -v error -y -i guide6.mp4 -f lavfi -i anullsrc=r=48000:cl=stereo -map 0:v -map 1:a -c:v copy -c:a aac -b:a 128k -shortest -movflags +faststart "$HERE/tanya-govt-internships_silent.mp4"
ffmpeg -v error -y -i guide6.mp4 -c:v libx264 -preset slow -b:v 3M -maxrate 4M -bufsize 6M -pix_fmt yuv420p -c:a copy -movflags +faststart "$HERE/tanya-govt-internships_guide.mp4"
cd "$LIB"

# subtitles file and poster
"$PY" -c "import json;t=json.load(open('$HERE/timeline.json'));json.dump([{'t0':s['t0'],'t1':s['t1'],'text':s['text'].replace(chr(10),' ')} for s in t['subs']],open('$HERE/out/cues.json','w'))"
"$PY" core/render/srt.py "$HERE/out/cues.json" "$HERE/subtitles_en.srt"
node core/render/still.mjs "$HERE" 33.5 --size $SIZE --q nosubs=1 --out "$HERE/out/frame" --prefix p_
ffmpeg -v error -y -i "$HERE/out/frame/p_33.5.jpg" -q:v 3 "$HERE/poster.jpg"
echo "done: $HERE/tanya-govt-internships_music.mp4"
