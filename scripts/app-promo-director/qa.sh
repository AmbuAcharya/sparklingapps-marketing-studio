#!/bin/sh
# Usage: sh scripts/qa.sh out/promo.mp4   -> duration, loudness, frozen frames, contact sheet (out/qa_sheet.png)
V="$1"; D=$(dirname "$V")
echo "== format"; ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of compact "$V"
echo "== loudness (target about -14 LUFS, true peak <= -1 dB)"; ffmpeg -nostats -i "$V" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|LRA|Peak):" | tail -3
echo "== frozen segments (>0.7s of no motion; the end card is expected)"; ffmpeg -nostats -i "$V" -vf freezedetect=n=-55dB:d=0.7 -an -f null - 2>&1 | grep -E "freeze_(start|duration)" || echo none
ffmpeg -y -v error -i "$V" -vf "fps=1.5,scale=240:-1,tile=10x3" -frames:v 1 "$D/qa_sheet.png" && echo "== contact sheet: $D/qa_sheet.png (view it: check text overflow, crops, character consistency)"
