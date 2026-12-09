#!/usr/bin/env python3
"""Create a 20-second 9:16 animated montage from screenshots + real gameplay."""

from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UPLOADS = ROOT / "dashboard" / "public" / "uploads"
RAW_VIDEO = ROOT / "assets" / "demon-dungeon-raw.mp4"
OUT_FILE = ROOT / "dist" / "clips" / "demon-dungeon-11-animated-montage.mp4"


def main() -> int:
    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)

    img1 = str(UPLOADS / "demon-dungeon-topdown.jpg")
    img2 = str(UPLOADS / "demon-dungeon-firetrap.jpg")
    img3 = str(UPLOADS / "demon-dungeon-gear.jpg")
    vid = str(RAW_VIDEO)

    # 4s img1 zoompan + 4s img2 zoompan + 8s real combat (00:07-00:15) + 4s img3 zoompan = 20s
    filter_complex = (
        # Segment 1: Top-down screenshot zoom-in (4s = 120 frames @ 30fps)
        "[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,"
        "zoompan=z='min(zoom+0.0022,1.25)':d=120:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x608:fps=30[fg0];"
        "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5,eq=brightness=-0.18,loop=119:1:0,setpts=N/(30*TB)[bg0];"
        "[bg0][fg0]overlay=(W-w)/2:(H-h)/2,"
        "drawtext=text='Enter the Demon Dungeon':fontcolor=white:fontsize=54:box=1:boxcolor=black@0.65:boxborderw=20:x=(w-text_w)/2:y=240,setsar=1[v0];"

        # Segment 2: Fire trap screenshot zoom-in (4s = 120 frames @ 30fps)
        "[1:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,"
        "zoompan=z='min(zoom+0.0025,1.28)':d=120:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x608:fps=30[fg1];"
        "[1:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5,eq=brightness=-0.18,loop=119:1:0,setpts=N/(30*TB)[bg1];"
        "[bg1][fg1]overlay=(W-w)/2:(H-h)/2,"
        "drawtext=text='Survive Deadly Traps...':fontcolor=white:fontsize=52:box=1:boxcolor=black@0.65:boxborderw=20:x=(w-text_w)/2:y=240,setsar=1[v1];"

        # Segment 3: Real over-the-shoulder demon combat (00:07 to 00:15 = 8s)
        "[2:v]trim=start=7:duration=8,setpts=PTS-STARTPTS,fps=30,split=2[cbg][cfg];"
        "[cbg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5,eq=brightness=-0.15[cbg_blur];"
        "[cfg]scale=1080:-2[cfg_s];"
        "[cbg_blur][cfg_s]overlay=(W-w)/2:(H-h)/2,"
        "drawtext=text='...and Fight Demons Up Close!':fontcolor=white:fontsize=52:box=1:boxcolor=black@0.65:boxborderw=20:x=(w-text_w)/2:y=240,setsar=1[v2];"

        # Segment 4: Gear & upgrades screenshot (4s = 120 frames @ 30fps)
        "[3:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,"
        "zoompan=z='min(zoom+0.0022,1.25)':d=120:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x608:fps=30[fg3];"
        "[3:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5,eq=brightness=-0.18,loop=119:1:0,setpts=N/(30*TB)[bg3];"
        "[bg3][fg3]overlay=(W-w)/2:(H-h)/2,"
        "drawtext=text='Forge Legendary Gear':fontcolor=white:fontsize=54:box=1:boxcolor=black@0.65:boxborderw=20:x=(w-text_w)/2:y=240,setsar=1[v3];"

        # Concatenate all 4 segments + add bottom CTA
        "[v0][v1][v2][v3]concat=n=4:v=1:a=0,"
        "drawtext=text='Available on iOS & Android — No Ads\\, Offline':fontcolor=white:fontsize=36:box=1:boxcolor=black@0.6:boxborderw=14:x=(w-text_w)/2:y=h-240[vout];"

        # Audio: first 20s of trailer with smooth fade out
        "[2:a]atrim=start=0:duration=20,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.5,afade=t=out:st=18.8:d=1.2[aout]"
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-i", img1,
        "-i", img2,
        "-i", vid,
        "-i", img3,
        "-filter_complex", filter_complex,
        "-map", "[vout]",
        "-map", "[aout]",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "20",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "128k",
        "-movflags", "+faststart",
        str(OUT_FILE),
    ]

    subprocess.run(cmd, check=True)
    print(f"Rendered 20s montage: {OUT_FILE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
