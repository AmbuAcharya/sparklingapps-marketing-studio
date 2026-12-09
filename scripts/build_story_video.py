#!/usr/bin/env python3
"""Build the video-skills compliant 9:16 trailer: Eased Screenshot Push-In -> 3D Dive -> Grounded Combat & Portal -> Aligned Outro."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
IMG1 = Path(
    r"C:\Users\SparklingApps\.gemini\antigravity\brain\52d7fb2c-7323-49d4-b8d3-a42d1ce413d4\.user_uploaded\media_1796111033656_4a809874.jpg"
)
INTRO_DIVE = ROOT / "dist" / "clips" / "intro-dive-vs.mp4"
COMBAT_PORTAL = ROOT / "dist" / "clips" / "combat-plus-portal-vs.mp4"
RAW_VID = ROOT / "assets" / "demon-dungeon-raw.mp4"
OUTRO_CARD_V2 = ROOT / "assets" / "outro-card-v2.png"
INTRO_ZOOM_VID = ROOT / "assets" / "intro-zoom-vs.mp4"
OUTRO_ANIM_VID = ROOT / "assets" / "outro-anim-vs.mp4"
OUT_VIDEO = ROOT / "dist" / "clips" / "demon-dungeon-13-story-portal-20s.mp4"


def create_intro_zoom_clip(duration_sec: float = 1.60, fps: int = 30) -> None:
    """Render an eased push-in from IMG1 full promo card straight to the exact tight warrior crop."""
    src = Image.open(IMG1).convert("RGB")
    iw, ih = src.size

    bg_scale = 1280 / ih
    bg = src.resize((int(iw * bg_scale), 1280), Image.Resampling.LANCZOS)
    left = (bg.width - 720) // 2
    bg = bg.crop((left, 0, left + 720, 1280)).filter(ImageFilter.GaussianBlur(22))
    bg = Image.blend(bg, Image.new("RGB", (720, 1280), (10, 8, 18)), 0.35)

    total_frames = int(round(duration_sec * fps))
    hold_frames = 14

    cw1 = ih * (9 / 16) * 0.42
    ch1 = ih * 0.42
    sx0, sy0, sw0, sh0 = 0.0, 0.0, float(iw), float(ih)
    sx1, sy1, sw1, sh1 = iw / 2 - cw1 / 2, ih * 0.56 - ch1 / 2, cw1, ch1

    vx0, vy0, vw0, vh0 = 8.0, (1280 - 344) / 2, 704.0, 344.0
    vx1, vy1, vw1, vh1 = 0.0, 0.0, 720.0, 1280.0

    tmp_dir = Path(tempfile.mkdtemp(prefix="dd_vs_zoom_"))
    try:
        for idx in range(total_frames):
            if idx < hold_frames:
                p = 0.03 * (idx / max(1, hold_frames))
            else:
                t = (idx - hold_frames) / max(1, (total_frames - 1 - hold_frames))
                p = 4 * t * t * t if t < 0.5 else 1 - pow(-2 * t + 2, 3) / 2

            csx = sx0 + (sx1 - sx0) * p
            csy = sy0 + (sy1 - sy0) * p
            csw = sw0 + (sw1 - sw0) * p
            csh = sh0 + (sh1 - sh0) * p

            cvx = int(round(vx0 + (vx1 - vx0) * p))
            cvy = int(round(vy0 + (vy1 - vy0) * p))
            cvw = max(1, int(round(vw0 + (vw1 - vw0) * p)))
            cvh = max(1, int(round(vh0 + (vh1 - vh0) * p)))

            patch = src.transform(
                (cvw, cvh),
                Image.Transform.EXTENT,
                (csx, csy, csx + csw, csy + csh),
                resample=Image.Resampling.BICUBIC,
            )

            frame = bg.copy()
            frame.paste(patch, (cvx, cvy))
            frame.save(tmp_dir / f"f_{idx:04d}.jpg", quality=92)

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-framerate",
                str(fps),
                "-i",
                str(tmp_dir / "f_%04d.jpg"),
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "16",
                "-pix_fmt",
                "yuv420p",
                str(INTRO_ZOOM_VID),
            ],
            check=True,
        )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def create_animated_outro_clip(duration_sec: float = 3.20, fps: int = 30) -> None:
    """Create a subtle, clean 1.00 -> 1.03 push-in on the aligned V2 outro card."""
    frames = int(round(duration_sec * fps))
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(OUTRO_CARD_V2),
            "-vf",
            f"zoompan=z='1.0+0.03*(on/{frames})':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=720x1280:fps={fps},settb=1/{fps},setsar=1",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            str(OUTRO_ANIM_VID),
        ],
        check=True,
    )


def main() -> int:
    if not OUTRO_CARD_V2.exists():
        import build_story_video_v2 as v2
        v2.create_brand_cards()

    create_intro_zoom_clip(duration_sec=1.60, fps=30)
    create_animated_outro_clip(duration_sec=3.20, fps=30)
    OUT_VIDEO.parent.mkdir(parents=True, exist_ok=True)

    # Natural 1.0x pacing (no artificial speedup):
    # - Seg 0 (INTRO_ZOOM_VID): 1.60s -> seamless handoff into INTRO_DIVE
    # - Seg 1 (INTRO_DIVE):     0.04..2.84 = 2.80s (cut on motion straight into combat stride, zero ghosting)
    # - Seg 2 (COMBAT_PORTAL):  16.04s -> total action = 20.44s
    # - Seg 3 (OUTRO_ANIM_VID): 3.20s, clean 0.50s fade at offset 19.94s -> 23.14s total
    filter_complex = (
        "[0:v]setpts=PTS-STARTPTS,fps=30,settb=1/30,scale=720:1280,setsar=1[v0];"
        "[1:v]trim=start=0.04:end=2.84,setpts=PTS-STARTPTS,fps=30,settb=1/30,scale=720:1280,setsar=1[v1];"
        "[2:v]setpts=PTS-STARTPTS,fps=30,settb=1/30,scale=720:1280,setsar=1[v2];"
        "[v0][v1][v2]concat=n=3:v=1:a=0,fps=30,settb=1/30[v_main];"
        "[3:v]setpts=PTS-STARTPTS,fps=30,settb=1/30,scale=720:1280,setsar=1[v3];"

        "[v_main][v3]xfade=transition=fade:duration=0.50:offset=19.94[vout];"

        # Audio: real footsteps, breath, steel clangs, monster snarls, portal hum + trailer score
        "[1:a]atrim=start=0.04:end=2.84,asetpts=PTS-STARTPTS,volume=0.60[a_dive];"
        "[2:a]atrim=start=0,asetpts=PTS-STARTPTS,volume=0.68,afade=t=out:st=15.2:d=0.84[a_act];"
        "[a_dive][a_act]concat=n=2:v=0:a=1,adelay=1600|1600,apad=whole_dur=23.14[sfx];"
        "[4:a]atrim=start=0:duration=23.14,asetpts=PTS-STARTPTS,volume=0.78,afade=t=in:st=0:d=0.35,afade=t=out:st=21.7:d=1.44[bgm];"
        "[bgm][sfx]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]"
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-i", str(INTRO_ZOOM_VID),
        "-i", str(INTRO_DIVE),
        "-i", str(COMBAT_PORTAL),
        "-i", str(OUTRO_ANIM_VID),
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
        str(OUT_VIDEO),
    ]
    subprocess.run(cmd, check=True)
    print(f"Rendered video-skills compliant master cut: {OUT_VIDEO}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
