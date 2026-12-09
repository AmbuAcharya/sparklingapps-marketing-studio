#!/usr/bin/env python3
"""Export storyboard.json to a HyperFrames project (HTML compositions -> MP4).
Usage: python scripts/to_hyperframes.py storyboard.json hf_project [--init]
Then:  cd hf_project && npx hyperframes check && npx hyperframes preview   (edit in the HyperFrames app)
       npx hyperframes render
Same storyboard fields as render.py. Extra scene fields: clip scenes accept "clip_audio": true to keep the clip's own sound."""
import html, json, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageFilter, ImageEnhance
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render as R  # reuse cover() and phone()

SIZES = R.SIZES
esc = lambda s: html.escape(str(s), quote=True)

def cp(base, rel, out):
    dst = os.path.join(out, "assets", rel); os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(os.path.join(base, rel), dst); return "assets/" + rel.replace(os.sep, "/")

def first_frame(video, start, out_png):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(start), "-i", video, "-frames:v", "1", out_png], check=True)

def dur_of(path, want):
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True)
        return min(want, float(r.stdout.strip()))
    except Exception: return want

def comp(W, H, cid, body, js, css=""):
    return f"""<template>
  <style>
    #root {{ position: absolute; inset: 0; overflow: hidden; font-family: 'Inter', sans-serif; color: #fff; }}
    #root .abs {{ position: absolute; }}
    #root .cap {{ position: absolute; text-align: center; font-weight: 900; line-height: 1.15; text-shadow: 0 4px 18px rgba(0,0,0,.85); }}
    #root .serif {{ font-family: 'Playfair Display', serif; font-weight: 900; }}
    {css}
  </style>
  <div id="root" data-composition-id="{cid}" data-width="{W}" data-height="{H}">
{body}
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
{js}
    window.__timelines["{cid}"] = tl;
  </script>
</template>
"""

def build(sb_path, out, init):
    base = os.path.dirname(os.path.abspath(sb_path)); cfg = json.load(open(sb_path))
    for k, v in {"bg_color": "#0F172A", "brand_color": "#4F46E5", "accent": "#F2C14E", "app_name": "App"}.items(): cfg.setdefault(k, v)
    W, H = SIZES[cfg.get("format", "9:16")]; X = cfg.get("crossfade", 0.4); acc = cfg["accent"]
    vertical = H > W; sz = 'left:11.5%;width:71%;' if vertical else 'left:6%;width:88%;'
    top, bot = (int(H*0.15), int(H*0.65)) if vertical else (int(H*0.08), int(H*0.92))
    if init and not os.path.exists(os.path.join(out, "index.html")):
        os.makedirs(out, exist_ok=True)
        subprocess.run(["npx", "-y", "hyperframes", "init", out, "--skip-skills", "--skill=hyperframes"], check=True, shell=(os.name == "nt"))
    os.makedirs(f"{out}/compositions", exist_ok=True); tmp = tempfile.mkdtemp()
    scenes = cfg["scenes"]; hosts, audio = [], []; t = 0.0
    grad = f"linear-gradient(180deg,{cfg['bg_color']} 0%,{cfg['brand_color']} 140%)"
    for i, sc in enumerate(scenes):
        d = sc["duration"]; cid = f"s{i}"; ty = sc["type"]; slot = d + (X if i < len(scenes)-1 else 0)
        body, js = "", ""
        fade = f'    tl.fromTo("#{cid}-all", {{ opacity: 0 }}, {{ opacity: 1, duration: {X}, ease: "none" }}, 0);\n' if i else ""
        def wrapall(inner, bg=f"background:{grad};"):
            return f'    <div id="{cid}-all" class="abs" style="inset:0;{bg}">\n{inner}\n    </div>'
        def caption(text, y, size, extra_cls="", color="#fff", delay=0.2):
            nonlocal js
            js += f'    tl.fromTo("#{cid}-cap", {{ opacity: 0, y: 40 }}, {{ opacity: 1, y: 0, duration: 0.35, ease: "power3.out" }}, {delay});\n'
            return f'      <div id="{cid}-cap" class="cap {extra_cls}" style="{sz}top:{y}px;font-size:{size}px;color:{color}">{esc(text)}</div>'
        if ty == "clip":
            src = cp(base, sc["video"], out); audio_attr = 'data-has-audio="true"' if sc.get("clip_audio") else "muted"
            vid = f'      <div id="{cid}-wrap" class="abs" style="inset:0"><video id="{cid}-vid" class="clip" src="{src}" data-start="0" data-duration="{d+X}" data-media-start="{sc.get("start", 0)}" {audio_attr} playsinline style="position:absolute;left:0;top:0;width:{W}px;height:{H}px;object-fit:cover"></video></div>'
            if sc.get("push"): js += f'    tl.fromTo("#{cid}-wrap", {{ scale: 1 }}, {{ scale: {1+sc["push"]:.3f}, duration: {d+X}, ease: "none" }}, 0);\n'
            cap = caption(sc["caption"], int(bot - H*0.12) if vertical else int(H*0.8), int(W*0.06), "serif", acc, 0.3) if sc.get("caption") else ""
            body = wrapall(vid + "\n" + cap, "")
        elif ty == "hook":
            if sc.get("image"): srcp = os.path.join(base, sc["image"])
            else: srcp = f"{tmp}/hook{i}.png"; first_frame(os.path.join(base, sc["video"]), sc.get("start", 0), srcp)
            s = Image.open(srcp).convert("RGB")
            bgp = f"{tmp}/hookbg{i}.png"; ImageEnhance.Brightness(R.cover(s, W, H).filter(ImageFilter.GaussianBlur(40))).enhance(0.4).save(bgp)
            os.makedirs(f"{out}/assets/gen", exist_ok=True); shutil.copyfile(bgp, f"{out}/assets/gen/hookbg{i}.png"); shutil.copyfile(srcp, f"{out}/assets/gen/hookfr{i}.png")
            fw = int(W*0.92); fh = min(int(s.height*fw/s.width), int(H*0.5)); fw = int(s.width*fh/s.height)
            ty0 = max(top, int(H*0.2)); fy = ty0 + int(W*0.075*2.6) + (int(W*0.05) if sc.get("sub") else 0); cx, cy = W//2, fy + fh//2
            zm = max(W/fw, 1.5)*1.02
            inner = f'''      <img id="{cid}-bg" class="abs" src="assets/gen/hookbg{i}.png" style="left:0;top:0;width:{W}px;height:{H}px">
      <div id="{cid}-title" class="cap serif" style="{sz}top:{ty0}px;font-size:{int(W*0.075)}px;color:{acc};text-transform:uppercase">{esc(sc["caption"])}<div style="font-size:{int(W*0.04)}px;color:#ebebf5;text-transform:none;font-weight:700;margin-top:12px">{esc(sc.get("sub",""))}</div></div>
      <div id="{cid}-frame" class="abs" data-layout-allow-overflow style="left:{cx-fw//2}px;top:{fy}px;width:{fw}px;height:{fh}px;border:5px solid {acc};border-radius:18px;overflow:hidden;box-sizing:content-box;margin:-5px 0 0 -5px"><img src="assets/gen/hookfr{i}.png" style="width:100%;height:100%;object-fit:cover"></div>'''
            body = wrapall(inner, "")
            js += f'    tl.fromTo("#{cid}-title", {{ opacity: 0, y: 30 }}, {{ opacity: 1, y: 0, duration: 0.3, ease: "power3.out" }}, 0.05);\n'
            js += f'    tl.to("#{cid}-title", {{ opacity: 0, duration: 0.3, ease: "none" }}, {d*0.8:.2f});\n'
            js += f'    tl.fromTo("#{cid}-frame", {{ scale: 1, x: 0, y: 0 }}, {{ scale: {zm:.3f}, x: {W//2-cx}, y: {H//2-cy}, duration: {max(d-0.5,0.5):.2f}, ease: "power2.in" }}, 0.5);\n'
        elif ty == "screen":
            p = R.phone(os.path.join(base, sc["image"]), int(W*0.78), int(H*0.62)); os.makedirs(f"{out}/assets/gen", exist_ok=True); p.save(f"{out}/assets/gen/phone{i}.png")
            cap = caption(sc["caption"], top, int(W*0.065), "", "#fff")
            ph = f'      <img id="{cid}-phone" class="abs" src="assets/gen/phone{i}.png" style="left:{(W-p.width)//2}px;top:{top+int(W*0.2)}px;width:{p.width}px;height:{p.height}px">'
            body = wrapall(cap + "\n" + ph)
            js += f'    tl.fromTo("#{cid}-phone", {{ scale: 1 }}, {{ scale: 1.05, duration: {d+X}, ease: "none" }}, 0);\n'
        elif ty == "title":
            body = wrapall(f'      <div id="{cid}-cap" class="cap serif" style="{sz}top:{int(H*0.35)}px;font-size:{int(W*0.09)}px">{esc(sc["caption"])}<div style="font-size:{int(W*0.04)}px;font-weight:700;color:#d2d7e6;margin-top:24px">{esc(sc.get("sub",""))}</div></div>')
            js += f'    tl.fromTo("#{cid}-cap", {{ opacity: 0, y: 40 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }}, 0.1);\n'
        elif ty == "end":
            parts = []; y = top + int(H*0.02); k = 0
            def stage(id_, delay):
                nonlocal js
                js += f'    tl.fromTo("#{id_}", {{ opacity: 0, y: 30 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }}, {delay});\n'
            if sc.get("logo"):
                lg = R.fit_logo(os.path.join(base, sc["logo"]), int(W*0.7), int(H*0.2)); cp(base, sc["logo"], out)
                parts.append(f'      <img id="{cid}-logo" class="abs" src="assets/{sc["logo"]}" style="left:{(W-lg.width)//2}px;top:{y}px;width:{lg.width}px;height:{lg.height}px">'); stage(f"{cid}-logo", 0.15); y += lg.height + int(H*0.02)
            else:
                parts.append(f'      <div id="{cid}-logo" class="cap serif" style="{sz}top:{y}px;font-size:{int(W*0.09)}px">{esc(cfg["app_name"])}</div>'); stage(f"{cid}-logo", 0.15); y += int(W*0.14)
            if sc.get("caption"):
                parts.append(f'      <div id="{cid}-tag" class="cap" style="{sz}top:{y}px;font-size:{int(W*0.035)}px;letter-spacing:.12em;color:#c8c3d7;text-transform:uppercase;font-weight:700">{esc(sc["caption"])}</div>'); stage(f"{cid}-tag", 0.45); y += int(W*0.07)
            for bi, b in enumerate(sc.get("badges", [])):
                im = R.fit_logo(os.path.join(base, b), int(W*0.45), int(H*0.07)); cp(base, b, out)
                parts.append(f'      <img id="{cid}-b{bi}" class="abs" src="assets/{b}" style="left:{(W-im.width)//2}px;top:{y}px;width:{im.width}px;height:{im.height}px">'); stage(f"{cid}-b{bi}", 0.75 + 0.2*bi); y += im.height + int(H*0.015)
            if sc.get("sub"):
                parts.append(f'      <div id="{cid}-chip" class="cap" style="{sz}top:{y+int(H*0.01)}px;font-size:{int(W*0.035)}px;color:{acc};font-weight:700">{esc(sc["sub"])}</div>'); stage(f"{cid}-chip", 0.9)
            body = wrapall("\n".join(parts))
        open(f"{out}/compositions/{cid}.html", "w").write(comp(W, H, cid, body, fade + js))
        hosts.append(f'      <div id="{cid}" data-composition-id="{cid}" data-composition-src="compositions/{cid}.html" data-start="{t:.2f}" data-duration="{slot:.2f}" data-track-index="1" data-track-kind="graphics" data-width="{W}" data-height="{H}" style="z-index:{i+1}"></div>')
        for s in sc.get("sfx", []):
            if os.path.exists(os.path.join(base, s["file"])):
                audio.append(f'      <audio id="{cid}-sfx{len(audio)}" class="clip" src="{cp(base, s["file"], out)}" data-start="{t+s.get("at",0):.2f}" data-duration="{dur_of(os.path.join(base, s["file"]), 3):.2f}" data-volume="{s.get("vol",0.8)}" data-track-index="3"></audio>')
        if sc.get("vo_audio") and os.path.exists(os.path.join(base, sc["vo_audio"])):
            audio.append(f'      <audio id="{cid}-vo" class="clip" src="{cp(base, sc["vo_audio"], out)}" data-start="{t+0.2:.2f}" data-duration="{d}" data-volume="1" data-track-index="4"></audio>')
        t += d
    total = t
    if cfg.get("music") and os.path.exists(os.path.join(base, cfg["music"])):
        audio.append(f'      <audio id="music" class="clip" src="{cp(base, cfg["music"], out)}" data-start="0" data-duration="{dur_of(os.path.join(base, cfg["music"]), total):.2f}" data-volume="0.5" data-fade-in="1" data-fade-out="1.5" data-track-index="2"></audio>')
    root = f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={W}, height={H}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ margin: 0; width: {W}px; height: {H}px; overflow: hidden; background: {cfg['bg_color']}; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{total:.2f}" data-width="{W}" data-height="{H}">
{chr(10).join(hosts)}
{chr(10).join(audio)}
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      const tl = gsap.timeline({{ paused: true }});
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
"""
    open(f"{out}/index.html", "w").write(root)
    print(f"HyperFrames project written to {out} ({len(scenes)} scenes, {total:.1f}s, {W}x{H})")

if __name__ == "__main__":
    a = sys.argv[1:]; build(a[0], a[1], "--init" in a)
