import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { readDb } from "@/lib/store";

export interface StoreAssetItem {
  id: string;
  source: "playstore" | "appstore";
  kind: "icon" | "screenshot";
  url: string;
  localUrl: string;
}

function getCacheDir(appId: string) {
  const safe = appId.replace(/[^a-z0-9-_]/gi, "") || "app";
  return {
    safe,
    dir: path.join(process.cwd(), "public", "uploads", "store", safe),
    makeLocalUrl: (file: string) =>
      `/api/media/file?upload=${encodeURIComponent(`store/${safe}/${file}`)}`
  };
}

async function downloadToLocal(url: string, destPath: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36"
      }
    });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024) return false;
    fs.writeFileSync(destPath, buf);
    return true;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("app_id") || "demon-dungeon";
  const { dir, makeLocalUrl } = getCacheDir(appId);
  if (!fs.existsSync(dir)) {
    return NextResponse.json({ assets: [] });
  }
  const files = fs
    .readdirSync(dir)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    .map((f) => ({
      id: f,
      source: f.startsWith("ios") ? ("appstore" as const) : ("playstore" as const),
      kind: f.includes("icon") ? ("icon" as const) : ("screenshot" as const),
      url: makeLocalUrl(f),
      localUrl: makeLocalUrl(f)
    }));

  return NextResponse.json({ assets: files });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    app_id?: string;
    ios_url?: string;
    android_url?: string;
  };

  const appId = body.app_id || "demon-dungeon";
  const db = readDb();
  const app = db.apps.find((a) => a.id === appId);

  const iosUrl = body.ios_url?.trim() || app?.links.ios?.trim() || "";
  const androidUrl = body.android_url?.trim() || app?.links.android?.trim() || "";

  if (!iosUrl && !androidUrl) {
    return NextResponse.json(
      { error: "No Play Store or App Store URL configured for this game." },
      { status: 400 }
    );
  }

  const { dir, makeLocalUrl } = getCacheDir(appId);
  fs.mkdirSync(dir, { recursive: true });

  const collected: StoreAssetItem[] = [];
  const errors: string[] = [];

  // 1. Apple App Store via official public iTunes Lookup API
  if (iosUrl) {
    const idMatch = iosUrl.match(/id(\d+)/i);
    if (idMatch?.[1]) {
      try {
        const lookupRes = await fetch(
          `https://itunes.apple.com/lookup?id=${encodeURIComponent(idMatch[1])}&country=us`,
          { cache: "no-store" }
        );
        if (lookupRes.ok) {
          const json = await lookupRes.json();
          const info = json?.results?.[0];
          if (info) {
            if (info.artworkUrl512 || info.artworkUrl100) {
              const iconUrl = String(info.artworkUrl512 || info.artworkUrl100);
              const file = "ios-icon.jpg";
              if (await downloadToLocal(iconUrl, path.join(dir, file))) {
                collected.push({
                  id: file,
                  source: "appstore",
                  kind: "icon",
                  url: iconUrl,
                  localUrl: makeLocalUrl(file)
                });
              }
            }
            const shots: string[] = [
              ...(Array.isArray(info.screenshotUrls) ? info.screenshotUrls : []),
              ...(Array.isArray(info.ipadScreenshotUrls) ? info.ipadScreenshotUrls : [])
            ].slice(0, 8);
            for (let i = 0; i < shots.length; i++) {
              const file = `ios-shot-${i + 1}.jpg`;
              if (await downloadToLocal(shots[i], path.join(dir, file))) {
                collected.push({
                  id: file,
                  source: "appstore",
                  kind: "screenshot",
                  url: shots[i],
                  localUrl: makeLocalUrl(file)
                });
              }
            }
          }
        }
      } catch (err) {
        errors.push(`App Store fetch error: ${err instanceof Error ? err.message : "unknown"}`);
      }
    }
  }

  // 2. Google Play Store HTML extraction (play-lh.googleusercontent.com)
  if (androidUrl) {
    try {
      const playRes = await fetch(androidUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9"
        },
        cache: "no-store"
      });
      if (playRes.ok) {
        const html = await playRes.text();
        const matches = Array.from(
          html.matchAll(/https:\/\/play-lh\.googleusercontent\.com\/[a-zA-Z0-9_-]+(?:=[^"'\s<>)]*)?/g)
        ).map((m) => m[0]);

        const unique = Array.from(new Set(matches))
          .map((u) => u.replace(/=w\d+-h\d+.*$/, "=w1280-h720"))
          .filter((u) => !u.includes("=s32") && !u.includes("=s48"))
          .slice(0, 9);

        for (let i = 0; i < unique.length; i++) {
          const isIcon = i === 0;
          const file = isIcon ? "play-icon.png" : `play-shot-${i}.png`;
          if (await downloadToLocal(unique[i], path.join(dir, file))) {
            collected.push({
              id: file,
              source: "playstore",
              kind: isIcon ? "icon" : "screenshot",
              url: unique[i],
              localUrl: makeLocalUrl(file)
            });
          }
        }
      }
    } catch (err) {
      errors.push(`Play Store fetch error: ${err instanceof Error ? err.message : "unknown"}`);
    }
  }

  return NextResponse.json({
    ok: collected.length > 0,
    count: collected.length,
    assets: collected,
    errors
  });
}
