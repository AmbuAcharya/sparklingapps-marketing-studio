#!/usr/bin/env python3
"""Batch-generate vertical 9:16 social clips from raw gameplay footage via FFmpeg.

Designed for YouTube Shorts, TikTok, Instagram Reels, and Facebook Reels.
Uses only the Python standard library; requires `ffmpeg` on PATH when not
running with `--dry-run`.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any


def escape_drawtext(text: str) -> str:
    """Escape characters that have special meaning in FFmpeg drawtext."""
    return (
        text.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def load_app(apps_path: Path, app_id: str) -> dict[str, Any]:
    """Load the target app configuration from apps.json."""
    data = json.loads(apps_path.read_text(encoding="utf-8"))
    for app in data.get("apps", []):
        if app.get("id") == app_id:
            return app
    raise ValueError(f"App '{app_id}' not found in {apps_path}")


def build_filter_complex(hook: str, cta: str) -> str:
    """Build a 9:16 vertical layout with blurred backdrop and hook/CTA overlays."""
    safe_hook = escape_drawtext(hook)
    safe_cta = escape_drawtext(cta)

    # 1. Blurred 1080x1920 background from source gameplay
    # 2. Sharp foreground gameplay scaled to 1080px wide, centered vertically
    # 3. Opening hook banner at top + subtle CTA at bottom
    return (
        "[0:v]split=2[bg][fg];"
        "[bg]scale=1080:1920:force_original_aspect_ratio=increase,"
        "crop=1080:1920,boxblur=20:5,eq=brightness=-0.12[bg_blur];"
        "[fg]scale=1080:-2[fg_scaled];"
        "[bg_blur][fg_scaled]overlay=(W-w)/2:(H-h)/2,"
        f"drawtext=text='{safe_hook}':fontcolor=white:fontsize=54:"
        "box=1:boxcolor=black@0.65:boxborderw=20:"
        "x=(w-text_w)/2:y=220:enable='between(t,0,4.5)',"
        f"drawtext=text='{safe_cta}':fontcolor=white:fontsize=36:"
        "box=1:boxcolor=black@0.55:boxborderw=14:"
        "x=(w-text_w)/2:y=h-240"
        "[vout]"
    )


def build_ffmpeg_command(
    input_video: Path,
    output_video: Path,
    start: str,
    duration: int,
    hook: str,
    cta: str,
) -> list[str]:
    """Construct the FFmpeg CLI command for a single clip."""
    filter_complex = build_filter_complex(hook, cta)
    return [
        "ffmpeg",
        "-y",
        "-ss",
        start,
        "-t",
        str(duration),
        "-i",
        str(input_video),
        "-filter_complex",
        filter_complex,
        "-map",
        "[vout]",
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        str(output_video),
    ]


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Render 9:16 vertical social clips from gameplay footage."
    )
    parser.add_argument("--app", required=True, type=Path, help="Path to apps.json")
    parser.add_argument("--app-id", required=True, help="App ID inside apps.json")
    parser.add_argument("--clips", required=True, type=Path, help="Path to clips JSON")
    parser.add_argument("--input", required=True, type=Path, help="Raw gameplay video")
    parser.add_argument("--output", required=True, type=Path, help="Output directory")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print FFmpeg commands and write manifest without rendering video.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    app = load_app(args.app, args.app_id)
    clips_data = json.loads(args.clips.read_text(encoding="utf-8"))
    clips = clips_data.get("clips", [])
    if not clips:
        print("No clips defined in manifest.", file=sys.stderr)
        return 1

    if not args.dry_run:
        if shutil.which("ffmpeg") is None:
            print("Error: ffmpeg not found on PATH.", file=sys.stderr)
            return 1
        if not args.input.exists():
            print(f"Error: input video not found: {args.input}", file=sys.stderr)
            return 1

    args.output.mkdir(parents=True, exist_ok=True)
    cta = app.get("cta_short") or f"{app['name']} — iOS & Android"
    hashtags = " ".join(app.get("hashtags", []))
    manifest_entries: list[dict[str, Any]] = []

    for clip in clips:
        clip_id = clip["id"]
        out_file = args.output / f"{args.app_id}-{clip_id}.mp4"
        cmd = build_ffmpeg_command(
            input_video=args.input,
            output_video=out_file,
            start=clip["start"],
            duration=int(clip["duration"]),
            hook=clip["hook"],
            cta=cta,
        )

        if args.dry_run:
            print(f"[DRY-RUN] {clip_id}: {' '.join(cmd)}")
        else:
            print(f"[RENDER] {clip_id} -> {out_file}")
            subprocess.run(cmd, check=True)

        manifest_entries.append(
            {
                "id": clip_id,
                "file": str(out_file),
                "hook": clip["hook"],
                "caption": f"{clip['caption']}\n\n{hashtags}".strip(),
                "focus": clip.get("focus", ""),
            }
        )

    manifest_path = args.output / "manifest.json"
    manifest_path.write_text(json.dumps(manifest_entries, indent=2), encoding="utf-8")
    print(f"Wrote {len(manifest_entries)} clip entries to {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
