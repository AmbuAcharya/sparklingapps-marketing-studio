#!/usr/bin/env python3
"""Generate per-scene voiceover with Azure TTS; writes vo_audio into storyboard.json.
Env: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION. Optional storyboard field: "voice" (default en-US-AriaNeural)."""
import json, os, sys, urllib.request
from xml.sax.saxutils import escape

sb = sys.argv[1]; base = os.path.dirname(os.path.abspath(sb))
cfg = json.load(open(sb)); key, region = os.environ["AZURE_SPEECH_KEY"], os.environ["AZURE_SPEECH_REGION"]
voice = cfg.get("voice", "en-US-AriaNeural"); os.makedirs(f"{base}/vo", exist_ok=True)
for i, sc in enumerate(cfg["scenes"]):
    if not sc.get("vo"): continue
    ssml = f"<speak version='1.0' xml:lang='en-US'><voice name='{voice}'>{escape(sc['vo'])}</voice></speak>"
    req = urllib.request.Request(f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1",
        data=ssml.encode(), headers={"Ocp-Apim-Subscription-Key": key, "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3", "User-Agent": "promo-director"})
    path = f"vo/s{i}.mp3"; open(f"{base}/{path}", "wb").write(urllib.request.urlopen(req).read())
    sc["vo_audio"] = path
json.dump(cfg, open(sb, "w"), indent=2); print("VO done")
