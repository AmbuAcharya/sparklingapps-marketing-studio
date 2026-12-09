#!/usr/bin/env python3
"""
Wrapper for generate_video.py that ensures google-genai Client uses api_version='v1beta'
so models/gemini-omni-1.2-flash works with Gemini Developer API keys.
"""
import os
import sys

SKILL_VIDEO_DIR = r"C:\Users\SparklingApps\.gemini\config\plugins\gemini-api\skills\gemini-omni-flash-api\scripts\video"
SKILL_SCRIPTS_DIR = r"C:\Users\SparklingApps\.gemini\config\plugins\gemini-api\skills\gemini-omni-flash-api\scripts"

sys.path.insert(0, SKILL_VIDEO_DIR)
sys.path.insert(0, SKILL_SCRIPTS_DIR)

from google import genai
from google.genai import types

_orig_client = genai.Client


class V1BetaClient(_orig_client):
    def __init__(self, *args, **kwargs):
        http_opts = kwargs.get("http_options")
        if http_opts is None:
            kwargs["http_options"] = types.HttpOptions(api_version="v1beta")
        elif isinstance(http_opts, types.HttpOptions):
            if not getattr(http_opts, "api_version", None):
                http_opts.api_version = "v1beta"
        elif isinstance(http_opts, dict):
            http_opts.setdefault("api_version", "v1beta")
        super().__init__(*args, **kwargs)


genai.Client = V1BetaClient

import generate_video  # noqa: E402

if __name__ == "__main__":
    generate_video.main()
