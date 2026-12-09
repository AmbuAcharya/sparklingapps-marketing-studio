#!/usr/bin/env python3
"""Build Demon Dungeon V2 trailer: Logo Icon -> Dungeon Walk + Ambush killing monsters -> Combat + Finisher + Portal Walk -> Aligned Outro."""

from __future__ import annotations

import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RAW_VID = ROOT / "assets" / "demon-dungeon-raw.mp4"
ICON_IMG = ROOT / "assets" / "demon-dungeon-icon.jpg"
LOGO_FRAME = ROOT / "assets" / "logo-frame.jpg"
STORE_BADGES = Path(
    r"C:\Users\SparklingApps\.gemini\antigravity\brain\52d7fb2c-7323-49d4-b8d3-a42d1ce413d4\.user_uploaded\media_1796115855103_3e8f77c9.png"
)

INTRO_LOGO_CARD = ROOT / "assets" / "intro-logo-card.png"
INTRO_LOGO_ANIM = ROOT / "assets" / "intro-logo-anim.mp4"
WALK_AMBUSH_VID = ROOT / "dist" / "clips" / "dungeon-walk-ambush.mp4"
CRYPT_BRIDGE_VID = ROOT / "dist" / "clips" / "crypt-ambush-bridge.mp4"
ACTION_21S = ROOT / "dist" / "clips" / "action-21s.mp4"
OUTRO_CARD_V2 = ROOT / "assets" / "outro-card-v2.png"
OUTRO_ANIM_V2 = ROOT / "assets" / "outro-anim-v2.mp4"
OUT_VIDEO_V2 = ROOT / "dist" / "clips" / "demon-dungeon-14-logo-dungeon-walk-25s.mp4"


def _make_dark_backdrop(w: int = 720, h: int = 1280) -> Image.Image:
    """Create a rich vertical obsidian-violet dark gradient backdrop with center glow."""
    bg = Image.new("RGBA", (w, h), (9, 7, 16, 255))
    px = bg.load()
    for y in range(h):
        t = 1.0 - abs(y / h - 0.48) * 2.0
        t = max(0.0, t) ** 1.6
        r = int(9 + 14 * t)
        g = int(7 + 8 * t)
        b = int(16 + 26 * t)
        for x in range(w):
            px[x, y] = (r, g, b, 255)

    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse((40, 180, w - 40, h - 320), fill=(110, 50, 190, 48))
    glow = glow.filter(ImageFilter.GaussianBlur(100))
    return Image.alpha_composite(bg, glow)


def _extract_clean_logo(target_w: int = 620) -> Image.Image:
    """Extract DEMON DUNGEON sword + wordmark cleanly with seamless alpha backdrop removal."""
    if not LOGO_FRAME.exists():
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-ss",
                "00:00:28.0",
                "-i",
                str(RAW_VID),
                "-frames:v",
                "1",
                "-q:v",
                "2",
                str(LOGO_FRAME),
            ],
            check=True,
        )
    raw = Image.open(LOGO_FRAME).convert("RGBA")
    rw, rh = raw.size
    cropped = raw.crop((int(rw * 0.22), int(rh * 0.04), int(rw * 0.78), int(rh * 0.96)))
    cw, ch = cropped.size
    px = cropped.load()
    for y in range(ch):
        edge_y = min(y / 36.0, (ch - 1 - y) / 36.0, 1.0)
        for x in range(cw):
            r, g, b, _ = px[x, y]
            mx = max(r, g, b)
            if mx <= 14:
                a = 0
            elif mx < 46:
                a = int(255 * ((mx - 14) / 32.0) * min(x / 32.0, (cw - 1 - x) / 32.0, edge_y, 1.0))
            else:
                a = int(255 * min(x / 20.0, (cw - 1 - x) / 20.0, edge_y, 1.0))
            px[x, y] = (r, g, b, max(0, min(255, a)))

    bbox = cropped.getbbox()
    if bbox:
        cropped = cropped.crop(bbox)
    new_h = int(cropped.height * (target_w / cropped.width))
    return cropped.resize((target_w, new_h), Image.Resampling.LANCZOS)


def _extract_individual_badges(badge_w: int = 340) -> tuple[Image.Image, Image.Image]:
    """Flood-fill outer light gray, split Google Play & App Store badges, and trim each tightly."""
    src = Image.open(STORE_BADGES).convert("RGBA")
    sw, sh = src.size
    crop = src.crop((int(sw * 0.11), int(sh * 0.20), int(sw * 0.90), int(sh * 0.72)))
    px = crop.load()
    cw, ch = crop.size
    visited = set()
    stack = [(0, 0), (cw - 1, 0), (0, ch - 1), (cw - 1, ch - 1)]
    while stack:
        cx, cy = stack.pop()
        if (cx, cy) in visited or cx < 0 or cy < 0 or cx >= cw or cy >= ch:
            continue
        r, g, b, _ = px[cx, cy]
        if r > 170 and g > 170 and b > 170:
            visited.add((cx, cy))
            px[cx, cy] = (r, g, b, 0)
            stack.extend([(cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx - 1, cy), (cx, cy - 1)])

    mid = ch // 2
    play_raw = crop.crop((0, 0, cw, mid))
    apple_raw = crop.crop((0, mid, cw, ch))
    if play_raw.getbbox():
        play_raw = play_raw.crop(play_raw.getbbox())
    if apple_raw.getbbox():
        apple_raw = apple_raw.crop(apple_raw.getbbox())

    play_h = int(round(play_raw.height * (badge_w / play_raw.width)))
    apple_h = int(round(apple_raw.height * (badge_w / apple_raw.width)))
    return (
        play_raw.resize((badge_w, play_h), Image.Resampling.LANCZOS),
        apple_raw.resize((badge_w, apple_h), Image.Resampling.LANCZOS),
    )


def _draw_gold_title(width: int = 640) -> Image.Image:
    """Render 'DEMON / DUNGEON' + divider + 'THE DESCENT AWAITS' in metallic gold serif without a second sword icon."""
    ss = 2
    cw, ch = width * ss, 300 * ss
    layer = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    try:
        font_title = ImageFont.truetype("C:/Windows/Fonts/palab.ttf", 64 * ss)
        font_sub = ImageFont.truetype("C:/Windows/Fonts/palab.ttf", 22 * ss)
    except OSError:
        font_title = ImageFont.load_default()
        font_sub = ImageFont.load_default()

    cx = cw // 2
    # Drop shadow
    for ox, oy in [(0, 4 * ss), (2 * ss, 5 * ss)]:
        draw.text((cx + ox, 20 * ss + oy), "DEMON", fill=(10, 6, 18, 200), font=font_title, anchor="mt")
        draw.text((cx + ox, 92 * ss + oy), "DUNGEON", fill=(10, 6, 18, 200), font=font_title, anchor="mt")

    # Warm gold gradient mask for title text
    text_mask = Image.new("L", (cw, ch), 0)
    mdraw = ImageDraw.Draw(text_mask)
    mdraw.text((cx, 20 * ss), "DEMON", fill=255, font=font_title, anchor="mt")
    mdraw.text((cx, 92 * ss), "DUNGEON", fill=255, font=font_title, anchor="mt")

    grad = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    gpx = grad.load()
    mpx = text_mask.load()
    for y in range(20 * ss, 175 * ss):
        t = (y - 20 * ss) / (155.0 * ss)
        r = int(255 - 28 * t)
        g = int(230 - 78 * t)
        b = int(128 - 88 * t)
        for x in range(cw):
            a = mpx[x, y]
            if a > 0:
                gpx[x, y] = (r, g, b, a)
    layer = Image.alpha_composite(layer, grad)

    # Thin gold horizontal rule + center diamond
    draw = ImageDraw.Draw(layer)
    line_y = 188 * ss
    draw.line((cx - 190 * ss, line_y, cx + 190 * ss, line_y), fill=(224, 178, 82, 220), width=2 * ss)
    d = 7 * ss
    draw.polygon([(cx, line_y - d), (cx + d, line_y), (cx, line_y + d), (cx - d, line_y)], fill=(250, 204, 100, 255))

    draw.text((cx, 214 * ss), "T H E   D E S C E N T   A W A I T S", fill=(215, 210, 228, 235), font=font_sub, anchor="mt")

    bbox = layer.getbbox()
    if bbox:
        layer = layer.crop(bbox)
    return layer.resize((layer.width // ss, layer.height // ss), Image.Resampling.LANCZOS)


def create_brand_cards() -> None:
    """Create clean Single-App-Logo Intro Card and perfectly aligned Outro Card V2."""
    # --- 1. Intro Card: Single App Logo Icon + Game Name (NO duplicate sword logo!) ---
    intro = _make_dark_backdrop(720, 1280)
    icon_size = 260
    icon = Image.open(ICON_IMG).convert("RGBA").resize((icon_size, icon_size), Image.Resampling.LANCZOS)

    ss = 4
    rim_canvas = Image.new("RGBA", ((icon_size + 14) * ss, (icon_size + 14) * ss), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rim_canvas)
    rdraw.rounded_rectangle(
        (0, 0, (icon_size + 14) * ss - 1, (icon_size + 14) * ss - 1),
        radius=56 * ss,
        fill=(224, 178, 82, 240),
    )
    rdraw.rounded_rectangle(
        (4 * ss, 4 * ss, (icon_size + 10) * ss - 1, (icon_size + 10) * ss - 1),
        radius=52 * ss,
        fill=(18, 12, 32, 255),
    )
    icon_framed = rim_canvas.resize((icon_size + 14, icon_size + 14), Image.Resampling.LANCZOS)

    rmask_ss = Image.new("L", (icon_size * ss, icon_size * ss), 0)
    ImageDraw.Draw(rmask_ss).rounded_rectangle(
        (0, 0, icon_size * ss - 1, icon_size * ss - 1), radius=50 * ss, fill=255
    )
    rmask = rmask_ss.resize((icon_size, icon_size), Image.Resampling.LANCZOS)
    icon_framed.paste(icon, (7, 7), rmask)

    title_block = _draw_gold_title(width=620)
    intro_gap = 44
    total_intro_h = icon_framed.height + intro_gap + title_block.height
    intro_top = (1280 - total_intro_h) // 2 - 20
    intro.paste(icon_framed, ((720 - icon_framed.width) // 2, intro_top), icon_framed)
    intro.paste(title_block, ((720 - title_block.width) // 2, intro_top + icon_framed.height + intro_gap), title_block)
    intro.convert("RGB").save(INTRO_LOGO_CARD)

    # --- 2. Aligned Outro Card V2 ---
    outro = _make_dark_backdrop(720, 1280)
    logo_out = _extract_clean_logo(target_w=560)
    play_badge, apple_badge = _extract_individual_badges(badge_w=340)

    try:
        font_tag = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 25)
    except OSError:
        font_tag = ImageFont.load_default()
    tagline = "No Ads  ·  100% Offline"
    tdraw = ImageDraw.Draw(outro)
    tb = tdraw.textbbox((0, 0), tagline, font=font_tag)
    tag_h = tb[3] - tb[1]

    gap_logo_badges = 48
    gap_between_badges = 20
    gap_badges_tag = 34
    total_outro_h = (
        logo_out.height
        + gap_logo_badges
        + play_badge.height
        + gap_between_badges
        + apple_badge.height
        + gap_badges_tag
        + tag_h
    )
    y = (1280 - total_outro_h) // 2 - 16

    outro.paste(logo_out, ((720 - logo_out.width) // 2, y), logo_out)
    y += logo_out.height + gap_logo_badges

    outro.paste(play_badge, ((720 - play_badge.width) // 2, y), play_badge)
    y += play_badge.height + gap_between_badges

    outro.paste(apple_badge, ((720 - apple_badge.width) // 2, y), apple_badge)
    y += apple_badge.height + gap_badges_tag

    tdraw.text((360, y), tagline, fill=(251, 191, 36, 255), font=font_tag, anchor="mt")
    outro.convert("RGB").save(OUTRO_CARD_V2)


def _animate_card(src_img: Path, out_mp4: Path, duration_sec: float, zoom_start: float, zoom_end: float, fps: int = 30) -> None:
    """Create a smooth zoom-animated MP4 clip from a still card."""
    frames = int(round(duration_sec * fps))
    dz = zoom_end - zoom_start
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(src_img),
            "-vf",
            f"zoompan=z='{zoom_start:.4f}+({dz:.4f})*(on/{frames})':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=720x1280:fps={fps},settb=1/{fps},setsar=1",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            str(out_mp4),
        ],
        check=True,
    )


def main() -> int:
    create_brand_cards()
    OUT_VIDEO_V2.parent.mkdir(parents=True, exist_ok=True)

    # Exact timing breakdown (~25.8s total):
    # - Seg 0 (INTRO_LOGO_ANIM): 1.60s -> 0.35s smooth fade at offset 1.25s
    # - Seg 1 (WALK_AMBUSH_VID): 0:00..3.75s @ 1.25x = 3.00s (corridor walk + slash 2 hallway monsters)
    # - Seg 2 (CRYPT_BRIDGE_VID): 0.04..4.03s @ 1.25x = 3.19s (steps through archway into barred crypt as ambushers emerge)
    #   [1]+[2] seamless concat = 6.19s -> ends at 1.25 + 6.19 = 7.44s (ZERO cut!)
    # - Seg 3 (ACTION_21S): 0.04..21.03s @ 1.28x = 16.40s (same barred crypt fight -> block -> spin -> portal walk)
    #   blended invisibly at 0.15s @ offset 7.29s -> ends at 23.69s
    # - Seg 4 (OUTRO_ANIM_V2): 2.60s -> 0.45s smooth dissolve at offset 23.24s -> 25.84s total
    _animate_card(INTRO_LOGO_CARD, INTRO_LOGO_ANIM, duration_sec=1.60, zoom_start=1.00, zoom_end=1.04)
    _animate_card(OUTRO_CARD_V2, OUTRO_ANIM_V2, duration_sec=2.60, zoom_start=1.00, zoom_end=1.035)

    filter_complex = (
        "[0:v]setpts=PTS-STARTPTS,fps=30,settb=1/30,scale=720:1280,setsar=1[v0];"
        "[1:v]trim=start=0:end=3.75,setpts=(PTS-STARTPTS)/1.25,fps=30,settb=1/30,scale=720:1280,setsar=1[v1];"
        "[2:v]trim=start=0.04,setpts=(PTS-STARTPTS)/1.25,fps=30,settb=1/30,scale=720:1280,setsar=1[v2];"
        "[v1][v2]concat=n=2:v=1:a=0,fps=30,settb=1/30[v_enter];"
        "[3:v]trim=start=0.04,setpts=(PTS-STARTPTS)/1.28,fps=30,settb=1/30,scale=720:1280,setsar=1[v3];"
        "[4:v]setpts=PTS-STARTPTS,fps=30,settb=1/30,scale=720:1280,setsar=1[v4];"

        "[v0][v_enter]xfade=transition=fade:duration=0.35:offset=1.25[x01];"
        "[x01][v3]xfade=transition=fade:duration=0.15:offset=7.29[x012];"
        "[x012][v4]xfade=transition=fade:duration=0.45:offset=23.24[vout];"

        # Mixed audio: walk + ambush + fight back + finisher + portal SFX under trailer music
        "[1:a]atrim=start=0:end=3.75,asetpts=PTS-STARTPTS,atempo=1.25,volume=0.55[a_walk];"
        "[2:a]atrim=start=0.04,asetpts=PTS-STARTPTS,atempo=1.25,volume=0.55[a_bridge];"
        "[3:a]atrim=start=0.04,asetpts=PTS-STARTPTS,atempo=1.28,volume=0.60,afade=t=out:st=15.7:d=0.7[a_act];"
        "[a_walk][a_bridge][a_act]concat=n=3:v=0:a=1,adelay=1250|1250,apad=whole_dur=25.84[sfx];"
        "[5:a]atrim=start=0:duration=25.84,asetpts=PTS-STARTPTS,volume=0.82,afade=t=in:st=0:d=0.35,afade=t=out:st=24.38:d=1.46[bgm];"
        "[bgm][sfx]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]"
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-i", str(INTRO_LOGO_ANIM),
        "-i", str(WALK_AMBUSH_VID),
        "-i", str(CRYPT_BRIDGE_VID),
        "-i", str(ACTION_21S),
        "-i", str(OUTRO_ANIM_V2),
        "-i", str(RAW_VID),
        "-filter_complex", filter_complex,
        "-map", "[vout]",
        "-map", "[aout]",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "19",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "160k",
        "-movflags", "+faststart",
        str(OUT_VIDEO_V2),
    ]
    subprocess.run(cmd, check=True)
    print(f"Rendered V2 seamless master cut: {OUT_VIDEO_V2}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
