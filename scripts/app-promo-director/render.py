#!/usr/bin/env python3
"""Render storyboard.json to MP4. Needs ffmpeg + Pillow.
Scene types: title | screen | hook | clip | end   (see references/storyboard.example.json)"""
import json, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

SANS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/System/Library/Fonts/Helvetica.ttc", "C:/Windows/Fonts/arialbd.ttf"]
SERIF = ["/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/System/Library/Fonts/Supplemental/Georgia Bold.ttf", "C:/Windows/Fonts/georgiab.ttf"]
SIZES = {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1080, 1080)}
CFG = {}

def font(px, serif=False):
    custom = CFG.get("title_font") if serif else CFG.get("body_font")
    for f in ([custom] if custom else []) + (SERIF if serif else SANS):
        if f and os.path.exists(f): return ImageFont.truetype(f, px)
    return ImageFont.load_default()

def hexrgb(h): h = h.lstrip("#"); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
def run(cmd): subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

def wrap(d, text, f, maxw):
    lines, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= maxw: cur = t
        else: lines.append(cur); cur = w
    return lines + ([cur] if cur else [])

def text_block(d, text, f, cx, y, maxw, fill, gap=1.25, shadow=True):
    for line in wrap(d, text, f, maxw):
        if shadow: d.text((cx+3, y+3), line, font=f, fill=(0, 0, 0), anchor="ma")
        d.text((cx, y), line, font=f, fill=fill, anchor="ma"); y += int(f.size * gap)
    return y

def gradient(w, h, c1, c2):
    return Image.composite(Image.new("RGB", (w, h), c2), Image.new("RGB", (w, h), c1), Image.linear_gradient("L").resize((w, h)))

def cover(img, W, H):
    r = max(W / img.width, H / img.height); img = img.resize((int(img.width*r)+1, int(img.height*r)+1), Image.LANCZOS)
    l, t = (img.width-W)//2, (img.height-H)//2; return img.crop((l, t, l+W, t+H))

def phone(shot, max_w, max_h, border=18, radius=70):
    s = Image.open(shot).convert("RGB")
    r = min((max_w - 2*border) / s.width, (max_h - 2*border) / s.height)
    s = s.resize((int(s.width*r), int(s.height*r)), Image.LANCZOS)
    W, H = s.width + 2*border, s.height + 2*border
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(out).rounded_rectangle((0, 0, W-1, H-1), radius, fill=(12, 12, 14, 255))
    m = Image.new("L", s.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, s.width-1, s.height-1), radius-border, fill=255)
    out.paste(s, (border, border), m); return out

def first_frame(video, start, tmp):
    p = f"{tmp}/ff_{abs(hash(video+str(start)))}.png"
    run(["ffmpeg", "-y", "-ss", str(start), "-i", video, "-frames:v", "1", p]); return p

def fit_logo(path, max_w, max_h):
    im = Image.open(path).convert("RGBA"); r = min(max_w / im.width, max_h / im.height)
    return im.resize((int(im.width*r), int(im.height*r)), Image.LANCZOS)

def compose(sc, size, base, tmp):
    """Returns (PIL image, extra) for title/screen/hook/end."""
    W, H = size; t = sc["type"]
    bg, br = hexrgb(CFG["bg_color"]), hexrgb(CFG["brand_color"]); accent = hexrgb(CFG["accent"])
    img = gradient(W, H, bg, tuple(int(c*0.55 + b*0.45) for c, b in zip(bg, br))).convert("RGBA")
    cap_f, sub_f = font(int(W*0.065)), font(int(W*0.04))
    extra = None
    if t == "hook":
        src = sc.get("image") and os.path.join(base, sc["image"]) or first_frame(os.path.join(base, sc["video"]), sc.get("start", 0), tmp)
        s = Image.open(src).convert("RGB")
        blur = ImageEnhance.Brightness(cover(s, W, H).filter(ImageFilter.GaussianBlur(40))).enhance(0.4)
        img = blur.convert("RGBA"); d = ImageDraw.Draw(img)
        y = text_block(d, sc["caption"].upper(), font(int(W*0.075), True), W//2, int(H*0.2), int(W*0.9), accent)
        if sc.get("sub"): y = text_block(d, sc["sub"], font(int(W*0.04), True), W//2, y + 10, int(W*0.85), (235, 235, 245))
        fw = int(W*0.92); fh = int(s.height * fw / s.width); fh = min(fh, int(H*0.5)); fw = int(s.width * fh / s.height)
        fr = s.resize((fw, fh), Image.LANCZOS); fy = y + int(H*0.03)
        d.rounded_rectangle((W//2-fw//2-5, fy-5, W//2+fw//2+5, fy+fh+5), 18, outline=accent, width=4)
        img.paste(fr, (W//2-fw//2, fy)); extra = (W//2, fy + fh//2, fw)
        return img.convert("RGB"), extra
    d = ImageDraw.Draw(img)
    if t == "title":
        y = text_block(d, sc["caption"], font(int(W*0.09), True), W//2, int(H*0.35), int(W*0.84), "white")
        if sc.get("sub"): text_block(d, sc["sub"], sub_f, W//2, y + 30, int(W*0.8), (210, 215, 230))
    elif t == "end":
        y = int(H*0.12)
        if sc.get("logo"):
            lg = fit_logo(os.path.join(base, sc["logo"]), int(W*0.7), int(H*0.3))
            img.paste(lg, ((W-lg.width)//2, y), lg); y += lg.height + int(H*0.02)
        else:
            if sc.get("image"):
                ic = Image.open(os.path.join(base, sc["image"])).convert("RGBA").resize((int(W*0.3),)*2)
                m = Image.new("L", ic.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, *ic.size), ic.width//5, fill=255)
                img.paste(ic, ((W-ic.width)//2, y), m); y += ic.height + 50
            d = ImageDraw.Draw(img); d.text((W//2, y), CFG["app_name"], font=font(int(W*0.09), True), fill="white", anchor="ma"); y += int(W*0.14)
        d = ImageDraw.Draw(img)
        if sc.get("caption"): y = text_block(d, sc["caption"].upper(), font(int(W*0.035), True), W//2, y, int(W*0.9), (200, 195, 215), shadow=False) + int(H*0.03)
        for b in sc.get("badges", []):
            bi = fit_logo(os.path.join(base, b), int(W*0.45), int(H*0.07)); img.paste(bi, ((W-bi.width)//2, y), bi); y += bi.height + int(H*0.015)
        if sc.get("sub"): text_block(ImageDraw.Draw(img), sc["sub"], font(int(W*0.035)), W//2, y + int(H*0.01), int(W*0.9), accent, shadow=False)
    else:  # screen
        y = text_block(d, sc["caption"], cap_f, W//2, int(H*0.05), int(W*0.86), "white")
        p = phone(os.path.join(base, sc["image"]), int(W*0.78), H - y - int(H*0.05))
        img.paste(p, ((W-p.width)//2, y + int(H*0.02)), p)
    return img.convert("RGB"), extra

def caption_overlay(text, size, path):
    W, H = size; im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    f = font(int(W*0.065), True); lines = wrap(d, text, f, int(W*0.86)); y = int(H*0.82)
    for l in lines:
        d.text((W//2+3, y+3), l, font=f, fill=(0, 0, 0, 220), anchor="ma"); d.text((W//2, y), l, font=f, fill=hexrgb(CFG["accent"]) + (255,), anchor="ma"); y += int(f.size*1.25)
    im.save(path)

def make_clip(i, sc, size, fps, dur, base, tmp):
    W, H = size; clip = f"{tmp}/c{i}.mp4"; n = int(dur*fps); t = sc["type"]; enc = ["-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p"]
    if t == "clip":
        vf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={fps}"
        if sc.get("push"):
            vf = f"scale={W*2}:{H*2}:force_original_aspect_ratio=increase,crop={W*2}:{H*2},zoompan=z='min(zoom+{sc['push']/n:.5f},{1+sc['push']:.3f})':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={W}x{H}:fps={fps}"
        src = ["-stream_loop", "-1", "-ss", str(sc.get("start", 0)), "-i", os.path.join(base, sc["video"])]
        if sc.get("caption"):
            ov = f"{tmp}/ov{i}.png"; caption_overlay(sc["caption"], size, ov)
            run(["ffmpeg", "-y"] + src + ["-loop", "1", "-i", ov, "-filter_complex", f"[0:v]{vf}[b];[b][1:v]overlay=0:0:shortest=1,format=yuv420p", "-t", f"{dur}", "-an"] + enc + [clip])
        else:
            run(["ffmpeg", "-y"] + src + ["-vf", vf + ",format=yuv420p", "-t", f"{dur}", "-an"] + enc + [clip])
        return clip
    png = f"{tmp}/s{i}.png"; img, extra = compose(sc, size, base, tmp); img.save(png)
    if t == "hook":
        cx, cy, fw = extra; zm = max(W / fw, 1.5) * 1.02; hold = int(0.5*fps)
        z = f"if(lt(on,{hold}),1,1+({zm:.3f}-1)*pow((on-{hold})/({n}-{hold}),2))"
        x, y = f"{cx*2}-iw/zoom/2", f"{cy*2}-ih/zoom/2"
    else:
        z = "min(zoom+0.0006,1.06)"; x, y = "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"
    run(["ffmpeg", "-y", "-loop", "1", "-i", png, "-vf", f"scale={W*2}:{H*2},zoompan=z='{z}':d={n}:x='{x}':y='{y}':s={W}x{H}:fps={fps},format=yuv420p",
         "-frames:v", str(n)] + enc + [clip])
    return clip

def main(sb_path, out):
    global CFG
    base = os.path.dirname(os.path.abspath(sb_path)); cfg = json.load(open(sb_path))
    for k, v in {"bg_color": "#0F172A", "brand_color": "#4F46E5", "accent": "#F2C14E", "app_name": "App"}.items(): cfg.setdefault(k, v)
    CFG = cfg; size = SIZES[cfg.get("format", "9:16")]; fps = cfg.get("fps", 30); X = cfg.get("crossfade", 0.4)
    tmp = tempfile.mkdtemp(); clips = []; sc_all = cfg["scenes"]
    for i, sc in enumerate(sc_all):
        dur = sc["duration"] + (X if i < len(sc_all) - 1 else 0)
        clips.append((make_clip(i, sc, size, fps, dur, base, tmp), sc["duration"]))
    cmd = ["ffmpeg", "-y"]
    for c, _ in clips: cmd += ["-i", c]
    fc, last, off = [], "[0:v]", 0.0
    for i in range(1, len(clips)):
        off += clips[i-1][1]; lab = f"[v{i}]"; tr = sc_all[i].get("transition", "fade")
        fc.append(f"{last}[{i}:v]xfade=transition={tr}:duration={X}:offset={off:.2f}{lab}"); last = lab
    total = sum(d for _, d in clips); silent = f"{tmp}/silent.mp4"
    if fc: run(cmd + ["-filter_complex", ";".join(fc), "-map", last, "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", silent])
    else: silent = clips[0][0]
    # audio events: scene "vo_audio" at scene start; scene "sfx": [{file, at, vol}] at scene start + at
    ev, t = [], 0.0
    for sc in sc_all:
        p = sc.get("vo_audio")
        if p and os.path.exists(os.path.join(base, p)): ev.append((os.path.join(base, p), t + 0.2, 1.0, True))
        for s in sc.get("sfx", []):
            if os.path.exists(os.path.join(base, s["file"])): ev.append((os.path.join(base, s["file"]), t + s.get("at", 0), s.get("vol", 0.8), False))
        t += sc["duration"]
    music = cfg.get("music") and os.path.join(base, cfg["music"]); music = music if music and os.path.exists(music) else None
    os.makedirs(os.path.dirname(os.path.abspath(out)) or ".", exist_ok=True)
    if not ev and not music:
        run(["ffmpeg", "-y", "-i", silent, "-c", "copy", out]); print("Rendered (silent):", out); return
    ins, parts, vlabs, slabs = [], [], [], []
    for k, (p, st, vol, is_vo) in enumerate(ev, 1):
        ins += ["-i", p]; ms = int(st*1000)
        parts.append(f"[{k}:a]volume={vol},adelay={ms}|{ms}[a{k}]"); (vlabs if is_vo else slabs).append(f"[a{k}]")
    final = ["ffmpeg", "-y", "-i", silent] + ins; mix = []
    if vlabs: parts.append("".join(vlabs) + f"amix=inputs={len(vlabs)}:normalize=0[voice]"); mix.append("[voice]")
    if slabs: parts.append("".join(slabs) + f"amix=inputs={len(slabs)}:normalize=0[sfx]"); mix.append("[sfx]")
    if music:
        final += ["-stream_loop", "-1", "-i", music]; mi = len(ev) + 1
        fade = f"afade=t=in:d=1,afade=t=out:st={total-1.5:.2f}:d=1.5"
        if vlabs:
            parts.append(f"[{mi}:a]volume=0.3,{fade}[m0]"); parts.append("[voice]asplit[v1][v2]"); mix = [m for m in mix if m != "[voice]"] + ["[v2]"]
            parts.append("[m0][v1]sidechaincompress=threshold=0.05:ratio=8[m]")
        else: parts.append(f"[{mi}:a]volume=0.6,{fade}[m]")
        mix.append("[m]")
    parts.append("".join(mix) + f"amix=inputs={len(mix)}:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[final]")
    run(final + ["-filter_complex", ";".join(parts), "-map", "0:v", "-map", "[final]", "-t", f"{total:.2f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", out])
    print("Rendered:", out)

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "out/promo.mp4")
