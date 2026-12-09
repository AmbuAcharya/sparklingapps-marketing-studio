#!/usr/bin/env python3
"""Generate missing `clip` scenes with Gemini Omni Flash (Gemini API, Interactions endpoint).
Usage: GEMINI_API_KEY=... python scripts/omni_generate.py storyboard.json [--only 3] [--dry-run] [--force]
A clip scene is generated when it has an "omni" block and its video file does not exist yet:
  "omni": {"prompt": "...", "refs": ["shots/hero.png"], "first_frame": false, "resolution": "720p", "model": "gemini-omni-1.1-flash"}
The key is read from the environment only and never written to disk. Every call is logged to clips/ledger.jsonl."""
import base64, json, mimetypes, os, sys, time, urllib.request, urllib.error

API = "https://generativelanguage.googleapis.com/v1beta"
SUFFIX = " Continuous unbroken single shot, no scene cuts. No on-screen text, no UI, no logos, no watermark. No dialogue."

def post(url, body, key):
    req = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json", "x-goog-api-key": key})
    try: return json.load(urllib.request.urlopen(req, timeout=600))
    except urllib.error.HTTPError as e: sys.exit(f"API error {e.code}: {e.read().decode()[:500]}")

def build(sc, base, aspect):
    o = sc["omni"]; refs = o.get("refs", []); inp = []
    for r in refs:
        p = os.path.join(base, r); mt = mimetypes.guess_type(p)[0] or "image/png"
        inp.append({"type": "image", "data": base64.b64encode(open(p, "rb").read()).decode(), "mime_type": mt})
    prompt = o["prompt"].strip()
    if o.get("first_frame") and refs: prompt = "<FIRST_FRAME> " + prompt
    elif refs and "<IMAGE_REF_" not in prompt:
        prompt += " " + " ".join(f"Subject reference: <IMAGE_REF_{i}>." for i in range(len(refs))) + " Use the images as references, not as literal first frames."
    prompt += f" The clip is about {sc['duration']:.0f} seconds." + SUFFIX
    inp.append({"type": "text", "text": prompt})
    body = {"model": o.get("model", "gemini-omni-1.2-flash"), "input": inp,
            "response_format": {"type": "video", "aspect_ratio": aspect, "resolution": o.get("resolution", "720p"), "delivery": "uri"}}
    return body, prompt

def extract(resp):
    for step in resp.get("steps", []):
        if step.get("type") == "model_output":
            for c in step.get("content", []):
                if c.get("type") == "video": return c
    ov = resp.get("output_video")
    if ov: return ov
    sys.exit("No video in response: " + json.dumps(resp)[:400])

def save(vid, out, key):
    if vid.get("data"): open(out, "wb").write(base64.b64decode(vid["data"])); return
    for _ in range(60):  # poll until the hosted file is ACTIVE
        req = urllib.request.Request(vid["uri"], headers={"x-goog-api-key": key})
        try: open(out, "wb").write(urllib.request.urlopen(req, timeout=300).read()); return
        except urllib.error.HTTPError: time.sleep(5)
    sys.exit("Timed out downloading " + vid["uri"])

def main():
    a = sys.argv[1:]; sb = a[0]; dry = "--dry-run" in a; force = "--force" in a
    only = int(a[a.index("--only")+1]) if "--only" in a else None
    base = os.path.dirname(os.path.abspath(sb)); cfg = json.load(open(sb))
    aspect = {"9:16": "9:16", "16:9": "16:9"}.get(cfg.get("format", "9:16"))
    if not aspect: sys.exit("Omni supports 9:16 and 16:9 only")
    key = os.environ.get("GEMINI_API_KEY") or ("" if dry else sys.exit("Set GEMINI_API_KEY in your terminal environment"))
    for i, sc in enumerate(cfg["scenes"]):
        if sc.get("type") != "clip" or "omni" not in sc or (only is not None and i != only): continue
        out = os.path.join(base, sc["video"])
        if os.path.exists(out) and not force: print(f"scene {i}: exists, skipped"); continue
        body, prompt = build(sc, base, aspect)
        if dry:
            show = json.loads(json.dumps(body))
            for x in show["input"]:
                if x["type"] == "image": x["data"] = "<base64>"
            print(f"--- scene {i} -> {sc['video']}\n{json.dumps(show, indent=1)}"); continue
        print(f"scene {i}: generating {sc['video']} ..."); os.makedirs(os.path.dirname(out), exist_ok=True)
        resp = post(f"{API}/interactions", body, key); save(extract(resp), out, key)
        with open(os.path.join(base, "clips", "ledger.jsonl"), "a") as L:
            L.write(json.dumps({"scene": i, "file": sc["video"], "model": body["model"], "id": resp.get("id"), "prompt": prompt, "refs": sc["omni"].get("refs", []), "ts": time.time()}) + "\n")
        print(f"scene {i}: saved")
main()
