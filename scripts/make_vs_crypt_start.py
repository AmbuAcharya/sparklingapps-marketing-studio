#!/usr/bin/env python3
import os
from pathlib import Path
from google import genai
from google.genai import types
from PIL import Image

ASSETS = Path(r"C:\Users\SparklingApps\.gemini\antigravity\scratch\sparkling-apps-marketing-engine\assets")
UPLOADS = Path(r"C:\Users\SparklingApps\.gemini\antigravity\brain\52d7fb2c-7323-49d4-b8d3-a42d1ce413d4\.user_uploaded")

client = genai.Client(api_key=os.environ["GEMINI_API_KEY"], http_options=types.HttpOptions(api_version="v1beta"))

warrior_back = Image.open(ASSETS / "part1-start.jpg")
m_plague = Image.open(UPLOADS / "media_1796116415048_e583f60f.png")
m_magma = Image.open(UPLOADS / "media_1796116415074_3278a40c.png")
m_red = Image.open(UPLOADS / "media_1796116415075_ab27eed1.png")
m_dark = Image.open(UPLOADS / "media_1796116415072_06e8ccb7.png")

prompt = (
    "Vertical 9:16 3D dark dungeon action frame with no text, no UI, no HUD, no glowing portal yet. "
    "Keep the EXACT female warrior in the foreground from the first image (seen from behind over-the-shoulder: crimson segmented ponytail with gold rings, teal and gold feathered helmet and armor, brown boots planted on the stone floor, holding two plain steel shortswords with gold crossguards). "
    "Ahead of her, keep the EXACT 4 monsters from the monster reference images with zero extra weapons added: "
    "1) the dark-coated Plague Doctor with top hat and gold beak mask on the left, "
    "2) the heavy dark charcoal Magma Brute with thin orange lava cracks behind-left, "
    "3) the lean reddish-brown Skull-Horned Demon with bare claws (NO axe, NO weapon) in center-right, "
    "4) the dark bark-textured Horned Demon on the right. "
    "In the back center wall behind the monsters, show a DORMANT unlit carved stone archway with short stone steps, a wall torch on the left, and a clay urn on the right (matching a dark dungeon shrine before a portal activates). "
    "Natural grounded torchlit lighting, realistic stone flagstones, zero glowing magic."
)

resp = client.models.generate_content(
    model="gemini-3.1-flash-image-preview",
    contents=[warrior_back, m_plague, m_magma, m_red, m_dark, prompt],
    config=types.GenerateContentConfig(
        response_modalities=["IMAGE"],
        image_config=types.ImageConfig(aspect_ratio="9:16"),
    ),
)

out_path = ASSETS / "vs-crypt-start.jpg"
for part in resp.candidates[0].content.parts:
    if part.inline_data is not None:
        with open(out_path, "wb") as f:
            f.write(part.inline_data.data)
        print("Saved:", out_path)
        break
